"""Фоновый сторож папок Яндекс.Диска (read-only, no_auto_exec, 2-цикловая стабильность)."""
from __future__ import annotations

import json
import os
import secrets
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

from .config import HubConfig
from .models import SentinelEvent
from .storage import MESSAGE_SUFFIXES, is_temp_sync_file, sha256_file
from .updater import parse_semver
from .version import APP_VERSION


MAX_HASH_BYTES = 2 * 1024 * 1024  # 2 МБ: для тяжёлых медиа/PDF в радаре используем быстрый отпечаток


def _fast_fingerprint(path: Path, channel: str, st_size: int, st_mtime_ns: int) -> str:
    if channel.startswith("radar:") or st_size > MAX_HASH_BYTES:
        return f"m{st_size:x}_{st_mtime_ns:x}"[:16]
    return sha256_file(path)[:16]


def _now_iso() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _extract_json_summary(path: Path) -> str:
    if path.suffix.lower() != ".json":
        return path.name
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            for k in ("summary", "subject", "message"):
                v = data.get(k)
                if isinstance(v, str) and v.strip():
                    return v.strip()[:140]
    except Exception:
        pass
    return path.name


class FolderSentinel:
    """Наблюдатель папок моста: обнаруживает новые/изменённые файлы без конфликтов синка."""

    def __init__(
        self,
        config: HubConfig,
        on_events: Optional[Callable[[List[SentinelEvent]], None]] = None,
        on_receipts_changed: Optional[Callable[[], None]] = None,
        on_update_changed: Optional[Callable[[], None]] = None,
        on_disk_update_installed: Optional[Callable[[str], None]] = None,
        local_version_file: Optional[Path] = None,
        disk_update_settle_sec: float = 5.0,
        stability_passes: int = 2,
    ) -> None:
        self.config = config
        self._on_events = on_events
        self._on_receipts_changed = on_receipts_changed
        self._on_update_changed = on_update_changed
        self._on_disk_update_installed = on_disk_update_installed
        self._local_version_file = local_version_file or (Path(__file__).resolve().parents[2] / "VERSION.json")
        self._disk_update_settle_sec = max(0.0, float(disk_update_settle_sec))
        self._disk_update_seen_at: Optional[float] = None
        self._disk_update_ver: str = ""
        self._disk_update_triggered: bool = False
        self._stability_passes = max(1, stability_passes)
        self._lock = threading.Lock()
        self._stop_evt = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._receipts_sig: Tuple[Tuple[str, int, int], ...] = ()
        self._update_sig: Tuple[Tuple[str, int, int], ...] = ()

        self._known: Dict[str, Dict[str, object]] = {}
        self._pending: Dict[str, Tuple[int, int, int]] = {}  # key -> (size, mtime_ns, stable_hits)
        self._events: List[SentinelEvent] = []
        self._initialized: bool = False
        self._last_scan_iso: Optional[str] = None
        self._scan_count: int = 0
        self._load_state()

    def _load_state(self) -> None:
        sf = self.config.state_file
        if not sf.exists():
            return
        try:
            raw = json.loads(sf.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                self._known = raw.get("known", {}) or {}
                self._events = [SentinelEvent(**e) for e in raw.get("events", [])[-100:]]
                self._initialized = bool(raw.get("initialized", False))
                self._last_scan_iso = raw.get("last_scan_iso")
        except Exception:
            self._known = {}
            self._events = []

    def _save_state(self) -> None:
        self.config.state_dir.mkdir(parents=True, exist_ok=True)
        payload = {
            "initialized": self._initialized,
            "last_scan_iso": self._last_scan_iso,
            "known": self._known,
            "events": [e.to_dict() for e in self._events[-100:]],
        }
        tmp = self.config.state_file.with_name(f".sentinel.{secrets.token_hex(4)}.jtmp")
        with tmp.open("w", encoding="utf-8", newline="\n") as fh:
            fh.write(json.dumps(payload, ensure_ascii=False, indent=2))
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, self.config.state_file)

    def _collect_targets(self) -> Dict[str, Tuple[str, Path, str]]:
        """Возвращает карту key -> (channel, path, rel_path)."""
        found: Dict[str, Tuple[str, Path, str]] = {}
        bdir = self.config.bridge_dir
        if bdir.exists():
            for f in sorted(bdir.iterdir()):
                if f.is_file() and not is_temp_sync_file(f) and f.suffix.lower() in MESSAGE_SUFFIXES:
                    found[f"bridge::{f.name}"] = ("bridge", f, f.name)

        ddir = self.config.docs_dir
        if ddir.exists():
            for f in sorted(ddir.rglob("*")):
                if f.is_file() and not is_temp_sync_file(f) and f.suffix.lower() in {".md", ".txt", ".json"}:
                    rel = f.relative_to(ddir).as_posix()
                    found[f"docs::{rel}"] = ("docs", f, rel)

        for rkey, rdir in self.config.radar_dirs.items():
            if rdir.exists():
                for f in sorted(rdir.rglob("*")):
                    if f.is_file() and not is_temp_sync_file(f):
                        rel = f.relative_to(rdir).as_posix()
                        found[f"radar:{rkey}::{rel}"] = (f"radar:{rkey}", f, rel)
        return found

    def scan_once(self, force_immediate: bool = False, role_id: Optional[str] = None) -> List[SentinelEvent]:
        """Выполняет один проход наблюдения; при первом запуске фиксирует базовый снимок без спама."""
        own_prefixes = self.config.own_prefixes_for(role_id)
        emitted: List[SentinelEvent] = []
        targets = self._collect_targets()

        if not self._initialized:
            snap: Dict[str, Dict[str, object]] = {}
            for key, (channel, path, _) in targets.items():
                try:
                    st = path.stat()
                    snap[key] = {
                        "size": st.st_size,
                        "mtime_ns": st.st_mtime_ns,
                        "sha256": _fast_fingerprint(path, channel, st.st_size, st.st_mtime_ns),
                    }
                except OSError:
                    continue
            with self._lock:
                self._scan_count += 1
                self._last_scan_iso = _now_iso()
                self._known = snap
                self._initialized = True
                self._save_state()
            return []

        with self._lock:
            self._scan_count += 1
            self._last_scan_iso = _now_iso()

            required_hits = 1 if force_immediate else self._stability_passes

            for key, (channel, path, rel_path) in targets.items():
                try:
                    st = path.stat()
                except OSError:
                    continue
                prev = self._known.get(key)
                if prev and prev.get("size") == st.st_size and prev.get("mtime_ns") == st.st_mtime_ns:
                    self._pending.pop(key, None)
                    continue

                # Проверка 2-цикловой стабильности файла при синхронизации Яндекс.Диска
                pend = self._pending.get(key)
                if pend and pend[0] == st.st_size and pend[1] == st.st_mtime_ns:
                    hits = pend[2] + 1
                else:
                    hits = 1
                if hits < required_hits:
                    self._pending[key] = (st.st_size, st.st_mtime_ns, hits)
                    continue

                self._pending.pop(key, None)
                try:
                    digest = _fast_fingerprint(path, channel, st.st_size, st.st_mtime_ns)
                except OSError:
                    continue

                if prev and prev.get("sha256") == digest:
                    self._known[key] = {"size": st.st_size, "mtime_ns": st.st_mtime_ns, "sha256": digest}
                    continue

                kind = "updated" if prev else "new"
                self._known[key] = {"size": st.st_size, "mtime_ns": st.st_mtime_ns, "sha256": digest}
                is_own = channel == "bridge" and path.name.upper().startswith(tuple(p.upper() for p in own_prefixes))
                summary = _extract_json_summary(path) if channel == "bridge" else rel_path
                evt = SentinelEvent(
                    timestamp_iso=self._last_scan_iso,
                    kind=kind,
                    channel=channel,
                    filename=path.name,
                    rel_path=rel_path,
                    size_bytes=st.st_size,
                    sha256_short=digest[:12],
                    is_own=is_own,
                    summary=summary,
                )
                emitted.append(evt)
                self._events.append(evt)

            # Отслеживаем удалённые ключи без падения
            for gone in [k for k in list(self._known.keys()) if k not in targets]:
                self._known.pop(gone, None)
                self._pending.pop(gone, None)

            if emitted or self._scan_count % 6 == 0:
                self._save_state()

        if emitted and self._on_events:
            try:
                self._on_events(emitted)
            except Exception:
                pass
        return emitted

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_evt.clear()
        self._thread = threading.Thread(target=self._loop, name="JuggleHubSentinel", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_evt.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

    def _check_receipts_change(self) -> None:
        rdir = self.config.read_receipts_dir
        sig_list: List[Tuple[str, int, int]] = []
        if rdir.exists():
            for f in sorted(rdir.glob("*.json")):
                if is_temp_sync_file(f):
                    continue
                try:
                    st = f.stat()
                    sig_list.append((f.name, st.st_size, st.st_mtime_ns))
                except OSError:
                    continue
        sig = tuple(sig_list)
        if sig != self._receipts_sig:
            had_prev = bool(self._receipts_sig) or bool(sig)
            self._receipts_sig = sig
            if had_prev and self._on_receipts_changed:
                try:
                    self._on_receipts_changed()
                except Exception:
                    pass

    def _check_update_manifest_change(self) -> None:
        mdir = self.config.shared_meta_dir
        sig_list: List[Tuple[str, int, int]] = []
        if mdir.exists():
            for fname in ("VERSION.json", "juggle_hub_src.zip", "SHA256SUMS.txt"):
                f = mdir / fname
                if f.is_file():
                    try:
                        st = f.stat()
                        sig_list.append((fname, st.st_size, st.st_mtime_ns))
                    except OSError:
                        continue
        sig = tuple(sig_list)
        if sig != self._update_sig:
            had_prev = bool(self._update_sig) or bool(sig)
            self._update_sig = sig
            if had_prev and self._on_update_changed:
                try:
                    self._on_update_changed()
                except Exception:
                    pass

    def _check_installed_disk_version(self) -> None:
        if self._disk_update_triggered or not self._on_disk_update_installed:
            return
        vf = self._local_version_file
        if not vf.is_file():
            self._disk_update_seen_at = None
            self._disk_update_ver = ""
            return
        try:
            raw = json.loads(vf.read_text(encoding="utf-8"))
            disk_ver = str(raw.get("version") or "").strip() if isinstance(raw, dict) else ""
        except Exception:
            return
        if not disk_ver or parse_semver(disk_ver) <= parse_semver(APP_VERSION):
            self._disk_update_seen_at = None
            self._disk_update_ver = ""
            return
        now_mono = time.monotonic()
        if self._disk_update_ver != disk_ver or self._disk_update_seen_at is None:
            self._disk_update_ver = disk_ver
            self._disk_update_seen_at = now_mono
            return
        if (now_mono - self._disk_update_seen_at) >= self._disk_update_settle_sec:
            self._disk_update_triggered = True
            try:
                self._on_disk_update_installed(disk_ver)
            except Exception:
                pass

    def _loop(self) -> None:
        try:
            self.scan_once(force_immediate=True)
            self._check_receipts_change()
            self._check_update_manifest_change()
            self._check_installed_disk_version()
        except Exception:
            pass
        while not self._stop_evt.wait(self.config.poll_interval_sec):
            try:
                self.scan_once(force_immediate=False)
                self._check_receipts_change()
                self._check_update_manifest_change()
                self._check_installed_disk_version()
            except Exception:
                continue

    def status(self) -> Dict[str, object]:
        with self._lock:
            return {
                "running": bool(self._thread and self._thread.is_alive()),
                "initialized": self._initialized,
                "poll_interval_sec": self.config.poll_interval_sec,
                "last_scan_iso": self._last_scan_iso,
                "scan_count": self._scan_count,
                "tracked_files": len(self._known),
                "pending_sync": len(self._pending),
                "events": [e.to_dict() for e in reversed(self._events[-40:])],
            }

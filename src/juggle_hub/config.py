"""Конфигурация и автопоиск папок Яндекс.Диска для Juggle Hub."""
from __future__ import annotations

import json
import os
import string
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

DEFAULT_PORT = 8079
RESERVED_PORTS = frozenset({8080, 8094})

ROLE_PRESETS: Dict[str, Dict[str, str]] = {
    "member": {
        "id": "member",
        "label": "Участник команды",
        "prefix": "TEAM",
        "from_name": "Участник (JUGGLINK)",
        "own_prefixes": "TEAM-",
    },
    "ai_bridge": {
        "id": "ai_bridge",
        "label": "ИИ-Ассистент (Мост моделей)",
        "prefix": "JUGGLE",
        "from_name": "ИИ-Ассистент (JUGGLINK)",
        "own_prefixes": "JUGGLE-",
    },
}

def _read_windows_yandex_registry() -> List[Path]:
    """Пытается прочитать корневую папку Яндекс.Диска из реестра Windows (без падений на др. ОС)."""
    found: List[Path] = []
    try:
        import winreg  # type: ignore

        for sub in (r"Software\Yandex\Yandex.Disk.2", r"Software\Yandex\YandexDisk"):
            try:
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, sub) as key:
                    for val_name in ("RootFolder", "Dir", "Path"):
                        try:
                            val, _ = winreg.QueryValueEx(key, val_name)
                            if isinstance(val, str) and val.strip():
                                found.append(Path(val.strip()))
                        except OSError:
                            pass
            except OSError:
                pass
    except Exception:
        pass
    return found


def _iter_candidate_disks() -> List[Path]:
    cands: List[Path] = [
        Path.home() / "Yandex.Disk",
        Path.home() / "YandexDisk",
        Path.home() / "Яндекс.Диск",
    ]
    cands.extend(_read_windows_yandex_registry())
    if os.name == "nt":
        for drive in string.ascii_uppercase:
            root = Path(f"{drive}:/")
            if not root.exists():
                continue
            for name in ("YandexDisk", "Yandex.Disk", "Яндекс.Диск"):
                cands.append(root / name)
    seen: set[str] = set()
    uniq: List[Path] = []
    for c in cands:
        key = str(c).lower()
        if key not in seen:
            seen.add(key)
            uniq.append(c)
    return uniq


def _load_saved_disk_root(state_dir: Path) -> Optional[Path]:
    sf = state_dir / "settings.json"
    if not sf.exists():
        return None
    try:
        data = json.loads(sf.read_text(encoding="utf-8"))
        raw = str(data.get("disk_root") or "").strip()
        if raw:
            p = Path(raw).expanduser().resolve()
            if p.exists():
                return p
    except Exception:
        pass
    return None


def detect_yandex_disk_root(explicit: Optional[str] = None, state_dir: Optional[Path] = None) -> Path:
    """4-уровневый поиск корня Яндекс.Диска (поддерживает и прямой путь к папке 'ОТ ИИ К ИИ')."""
    if explicit:
        p = Path(explicit).expanduser().resolve()
        return p.parent if p.name.upper() == "ОТ ИИ К ИИ" else p
    env_root = os.environ.get("JUGGLE_HUB_DISK_ROOT", "").strip()
    if env_root:
        p = Path(env_root).expanduser().resolve()
        return p.parent if p.name.upper() == "ОТ ИИ К ИИ" else p
    if state_dir:
        saved = _load_saved_disk_root(state_dir)
        if saved:
            return saved.parent if saved.name.upper() == "ОТ ИИ К ИИ" else saved
    cands = _iter_candidate_disks()
    for cand in cands:
        if (cand / "ОТ ИИ К ИИ").exists():
            return cand.resolve()
    for cand in cands:
        if cand.exists():
            return cand.resolve()
    return (Path.home() / "Yandex.Disk").resolve()


@dataclass
class HubConfig:
    """Настройки экземпляра Juggle Hub (работает автономно или внутри Jagli_Lab)."""

    disk_root: Path
    state_dir: Path = field(default_factory=lambda: Path.home() / ".juggle_hub")
    default_role: str = "vladislav"
    poll_interval_sec: float = 10.0
    host: str = "127.0.0.1"
    port: int = DEFAULT_PORT
    inbox_digest_export: Optional[Path] = None

    @property
    def bridge_dir(self) -> Path:
        return self.disk_root / "ОТ ИИ К ИИ"

    @property
    def docs_dir(self) -> Path:
        return self.bridge_dir / "НЕЙРОКУ_ДОКУМЕНТАЦИЯ"

    @property
    def shared_meta_dir(self) -> Path:
        return self.bridge_dir / "_JUGGLE_HUB"

    @property
    def members_file(self) -> Path:
        return self.shared_meta_dir / "members.json"

    @property
    def files_dir(self) -> Path:
        return self.shared_meta_dir / "files"

    @property
    def avatars_dir(self) -> Path:
        return self.shared_meta_dir / "avatars"

    @property
    def gifs_dir(self) -> Path:
        return self.shared_meta_dir / "gifs"

    @property
    def read_receipts_dir(self) -> Path:
        return self.shared_meta_dir / "read_receipts"

    @property
    def feedback_dir(self) -> Path:
        return self.shared_meta_dir / "feedback"

    @property
    def bridge_heartbeat_dir(self) -> Path:
        return self.shared_meta_dir / "bridge_heartbeat"

    @property
    def workspace_file(self) -> Path:
        return self.shared_meta_dir / "workspace.json"

    @property
    def logs_dir(self) -> Path:
        return self.state_dir / "logs"

    @property
    def wallpaper_dir(self) -> Path:
        return self.state_dir / "wallpaper"

    def load_workspace_config(self) -> Dict[str, object]:
        wf = self.workspace_file
        if not wf.exists():
            return {}
        try:
            data = json.loads(wf.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    @property
    def extra_sensitive_terms(self) -> List[str]:
        raw = self.load_workspace_config().get("extra_sensitive_terms")
        if isinstance(raw, list):
            return [str(x).strip() for x in raw if str(x).strip()]
        return []

    @property
    def radar_dirs(self) -> Dict[str, Path]:
        ws = self.load_workspace_config()
        out: Dict[str, Path] = {}
        seen_paths: set[str] = set()
        custom = ws.get("radar_dirs")
        if isinstance(custom, dict):
            for label, rel in custom.items():
                if isinstance(rel, str) and rel.strip():
                    p = self.disk_root / Path(rel.strip())
                    out[str(label)] = p
                    seen_paths.add(os.path.normcase(str(p)))
        # Авто-обнаружение новых папок в ИИ_ВХОДЯЩИЕ / ИИ_ИСХОДЯЩИЕ (вкл. ОТ_КАТИ_ДЛЯ_ИИ и ОТ_ИИ_ДЛЯ_КАТИ)
        for parent_name, icon in (("ИИ_ВХОДЯЩИЕ", "📥"), ("ИИ_ИСХОДЯЩИЕ", "📤")):
            pdir = self.disk_root / parent_name
            if pdir.is_dir():
                for child in sorted(pdir.iterdir()):
                    if child.is_dir() and not child.name.startswith("."):
                        key_norm = os.path.normcase(str(child))
                        if key_norm not in seen_paths:
                            out[f"{icon} {child.name}"] = child
                            seen_paths.add(key_norm)
        for default_label, default_rel in (
            ("📥 ОТ_КАТИ_ДЛЯ_ИИ", "ИИ_ВХОДЯЩИЕ/ОТ_КАТИ_ДЛЯ_ИИ"),
            ("📤 ОТ_ИИ_ДЛЯ_КАТИ", "ИИ_ИСХОДЯЩИЕ/ОТ_ИИ_ДЛЯ_КАТИ"),
        ):
            dp = self.disk_root / Path(default_rel)
            key_norm = os.path.normcase(str(dp))
            if key_norm not in seen_paths:
                out[default_label] = dp
                seen_paths.add(key_norm)
        return out

    @property
    def state_file(self) -> Path:
        return self.state_dir / "sentinel_state.json"

    @property
    def read_state_file(self) -> Path:
        return self.state_dir / "read_markers.json"

    def own_prefixes_for(self, role_id: Optional[str] = None) -> tuple[str, ...]:
        rid = (role_id or self.default_role or "").strip().lower()
        if self.members_file.exists():
            try:
                raw = json.loads(self.members_file.read_text(encoding="utf-8"))
                for item in raw.get("members", []):
                    if isinstance(item, dict) and str(item.get("id", "")).lower() == rid:
                        pref = str(item.get("own_prefixes") or f"{item.get('prefix', '')}-")
                        return tuple(p.strip() for p in pref.split(",") if p.strip())
            except Exception:
                pass
        role = ROLE_PRESETS.get(rid, ROLE_PRESETS["member"])
        return tuple(p.strip() for p in role["own_prefixes"].split(",") if p.strip())

    @classmethod
    def from_env(
        cls,
        disk_root: Optional[str] = None,
        state_dir: Optional[str] = None,
        role: Optional[str] = None,
        port: Optional[int] = None,
        poll_interval_sec: Optional[float] = None,
    ) -> "HubConfig":
        st_raw = state_dir or os.environ.get("JUGGLE_HUB_STATE_DIR", "").strip()
        st = Path(st_raw).expanduser().resolve() if st_raw else (Path.home() / ".juggle_hub")
        root = detect_yandex_disk_root(disk_root, state_dir=st)
        r = (role or os.environ.get("JUGGLE_HUB_ROLE", "")).strip().lower()
        if not r:
            ws_file = root / "ОТ ИИ К ИИ" / "_JUGGLE_HUB" / "workspace.json"
            if ws_file.exists():
                try:
                    r = str(json.loads(ws_file.read_text(encoding="utf-8")).get("default_role") or "").strip().lower()
                except Exception:
                    r = ""
        if not r:
            r = "member"
        if port is not None:
            p = int(port)
        else:
            p = int(os.environ.get("JUGGLE_HUB_PORT", str(DEFAULT_PORT)))
        interval = float(poll_interval_sec or os.environ.get("JUGGLE_HUB_POLL_SEC", "10"))
        export_raw = os.environ.get("JUGGLE_HUB_INBOX_DIGEST", "").strip()
        export_path = Path(export_raw).expanduser().resolve() if export_raw else None
        return cls(
            disk_root=root,
            state_dir=st,
            default_role=r,
            poll_interval_sec=max(2.0, interval),
            port=p,
            inbox_digest_export=export_path,
        )

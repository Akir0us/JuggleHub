"""Обезличенная диагностика, ротация краш-логов и обратная связь (152-ФЗ clean)."""
from __future__ import annotations

import json
import os
import platform
import re
import secrets
import sys
import threading
import traceback
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional

from .config import HubConfig
from .version import APP_VERSION, get_github_repo

MAX_LOG_BYTES = 512 * 1024  # 512 КБ на локальный лог-файл

# Жёсткий санитайзер логов перед отправкой: вырезает личные пути, токены, пароли и ПДн
_REDACT_RULES = [
    (re.compile(r"[A-Za-z]:\\Users\\[^\\/\s\"']+", re.I), r"<USER_HOME>"),
    (re.compile(r"/Users/[^/\s\"']+"), "/Users/<USER>"),
    (re.compile(r"/home/[^/\s\"']+"), "/home/<USER>"),
    (re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"), "<REDACTED_KEY>"),
    (re.compile(r"\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b"), "<REDACTED_TOKEN>"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"), "<REDACTED_KEY>"),
    (re.compile(r"\bbot\d{8,}:[A-Za-z0-9_-]{20,}\b"), "<REDACTED_BOT>"),
    (re.compile(r"(?i)(password|passwd|token|secret|пароль)\s*[:=]\s*[^\s,;\"']+"), r"\1=<REDACTED>"),
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "<EMAIL>"),
    (re.compile(r"(?i)паспорт\s+РФ.{0,20}\d{4}\s*\d{6}|серия\s+\d{4}\s+номер\s+\d{6}"), "<REDACTED_ID>"),
    (re.compile(r"(?i)СНИЛС\s*[:№]?\s*\d{3}-\d{3}-\d{3}"), "<REDACTED_SNILS>"),
]


def sanitize_log_text(text: str) -> str:
    """Удаляет персональные пути, ключи, email и маркеры 152-ФЗ из логов и отчётов."""
    out = str(text or "")
    for pat, repl in _REDACT_RULES:
        out = pat.sub(repl, out)
    return out


class DiagnosticsManager:
    """Ведёт локальный лог, фиксирует краши и формирует обезличенные отчёты для дебаггинга."""

    def __init__(self, config: HubConfig) -> None:
        self.config = config
        self._lock = threading.Lock()
        self.log_file = config.logs_dir / "juggle_hub.log"
        self.crash_file = config.logs_dir / "last_crash.json"

    def log(self, level: str, message: str, detail: str = "") -> None:
        ts = datetime.now().astimezone().isoformat(timespec="seconds")
        line = f"[{ts}] [{level.upper()}] {sanitize_log_text(message)}"
        if detail:
            line += "\n" + sanitize_log_text(detail).rstrip()
        line += "\n"
        with self._lock:
            try:
                self.config.logs_dir.mkdir(parents=True, exist_ok=True)
                if self.log_file.exists() and self.log_file.stat().st_size > MAX_LOG_BYTES:
                    prev = self.log_file.with_suffix(".prev.log")
                    os.replace(self.log_file, prev)
                with self.log_file.open("a", encoding="utf-8", newline="\n") as fh:
                    fh.write(line)
            except OSError:
                pass

    def record_crash(self, source: str, exc_text: str) -> Dict[str, Any]:
        clean = sanitize_log_text(exc_text)[-4000:]
        payload = {
            "timestamp": datetime.now().astimezone().isoformat(timespec="seconds"),
            "app_version": APP_VERSION,
            "source": source,
            "os": f"{platform.system()} {platform.release()}",
            "python": platform.python_version(),
            "traceback": clean,
        }
        self.log("CRASH", f"Необработанное исключение ({source})", clean)
        with self._lock:
            try:
                self.config.logs_dir.mkdir(parents=True, exist_ok=True)
                self.crash_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            except OSError:
                pass
        return payload

    def install_hooks(self) -> None:
        """Перехватывает падения главного потока и фоновых потоков Python."""
        orig_sys = sys.excepthook

        def _sys_hook(exc_type, exc_value, exc_tb):
            tb = "".join(traceback.format_exception(exc_type, exc_value, exc_tb))
            self.record_crash("python_main", tb)
            orig_sys(exc_type, exc_value, exc_tb)

        sys.excepthook = _sys_hook

        def _thr_hook(args):
            tb = "".join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback))
            self.record_crash(f"thread:{getattr(args.thread, 'name', 'bg')}", tb)

        threading.excepthook = _thr_hook

    def get_pending_crash(self) -> Optional[Dict[str, Any]]:
        if not self.crash_file.exists():
            return None
        try:
            return json.loads(self.crash_file.read_text(encoding="utf-8"))
        except Exception:
            return None

    def clear_pending_crash(self) -> None:
        try:
            if self.crash_file.exists():
                self.crash_file.unlink()
        except OSError:
            pass

    def tail_log(self, max_lines: int = 80) -> str:
        if not self.log_file.exists():
            return "(лог пуст)"
        try:
            lines = self.log_file.read_text(encoding="utf-8", errors="ignore").splitlines()
            return sanitize_log_text("\n".join(lines[-max_lines:]))
        except OSError:
            return "(не удалось прочитать лог)"

    def save_feedback(
        self,
        kind: str,
        title: str,
        description: str,
        role_id: str = "member",
        include_logs: bool = True,
        sentinel_stats: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Сохраняет обезличенный баг-репорт / идею в _JUGGLE_HUB/feedback/ (синхронизируется через Диск)."""
        k = (kind or "idea").strip().lower()
        if k not in {"bug", "crash", "idea", "question"}:
            k = "idea"
        t_clean = sanitize_log_text(title).strip()[:140]
        d_clean = sanitize_log_text(description).strip()[:4000]
        if not t_clean and not d_clean:
            raise ValueError("Опишите ошибку или идею улучшения.")

        now = datetime.now().astimezone()
        rid = re.sub(r"[^a-z0-9_]", "", (role_id or "member").lower()) or "member"
        fb_id = f"{'CRASH' if k == 'crash' else 'FB'}-{now.strftime('%Y%m%d-%H%M%S')}-{secrets.token_hex(2)}"
        report: Dict[str, Any] = {
            "id": fb_id,
            "created_at": now.isoformat(timespec="seconds"),
            "kind": k,
            "role_id": rid,
            "app_version": APP_VERSION,
            "github_repo": get_github_repo(),
            "env": {
                "os": f"{platform.system()} {platform.release()}",
                "python": platform.python_version(),
                "frozen": bool(getattr(sys, "frozen", False)),
                "tracked_files": (sentinel_stats or {}).get("tracked_files", 0),
                "sentinel_running": (sentinel_stats or {}).get("running", False),
            },
            "title": t_clean or f"[{k}] Обратная связь",
            "description": d_clean,
            "sanitized_log_tail": self.tail_log(70) if include_logs else "",
            "mode": "data_only",
            "no_auto_exec": True,
        }
        saved_to = "local"
        target_dir = self.config.feedback_dir if self.config.bridge_dir.exists() else (self.config.logs_dir / "feedback")
        target_dir.mkdir(parents=True, exist_ok=True)
        target = target_dir / f"{fb_id}.json"
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if self.config.bridge_dir.exists():
            saved_to = f"_JUGGLE_HUB/feedback/{target.name}"
        if k in {"crash", "bug"}:
            self.clear_pending_crash()
        return {"ok": True, "id": fb_id, "saved_to": saved_to, "report": report}

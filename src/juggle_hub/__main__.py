"""Точка входа для автономного запуска Juggle Hub (python -m src.juggle_hub или JuggleHub.exe)."""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Optional
from urllib.request import urlopen

from .config import HubConfig
from .http_server import create_http_server
from .service import JuggleHubService


def _is_already_running(url: str) -> bool:
    try:
        with urlopen(url + "api/hub/health", timeout=1.5) as r:
            return r.status == 200
    except Exception:
        return False


def _find_app_browser() -> Optional[Path]:
    """Ищет Microsoft Edge или Google Chrome для открытия отдельного окна без вкладок."""
    for cmd in ("msedge", "chrome"):
        found = shutil.which(cmd)
        if found:
            return Path(found)
    local_app = os.environ.get("LOCALAPPDATA", "")
    candidates = [
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
    ]
    if local_app:
        candidates.extend([
            Path(local_app) / r"Microsoft\Edge\Application\msedge.exe",
            Path(local_app) / r"Google\Chrome\Application\chrome.exe",
        ])
    for path in candidates:
        if path.is_file():
            return path
    return None


def open_desktop_window(url: str, state_dir: Path, force_browser: bool = False) -> Optional[subprocess.Popen]:
    """Открывает Juggle Hub отдельным десктопным окном (--app) или в обычном браузере."""
    if not force_browser:
        browser = _find_app_browser()
        if browser:
            profile_dir = state_dir / "app_profile"
            profile_dir.mkdir(parents=True, exist_ok=True)
            cmd = [
                str(browser),
                f"--app={url}",
                f"--user-data-dir={profile_dir}",
                "--window-size=1280,820",
                "--no-first-run",
                "--no-default-browser-check",
            ]
            try:
                return subprocess.Popen(cmd, close_fds=True)
            except OSError:
                pass
    webbrowser.open(url)
    return None


def main() -> None:
    is_frozen = bool(getattr(sys, "frozen", False))
    parser = argparse.ArgumentParser(description="Juggle Hub — мессенджер, почта и сторож поверх Яндекс.Диска")
    parser.add_argument("--disk-root", default=None, help="Путь к папке Яндекс.Диска (автоопределение по умолчанию)")
    parser.add_argument("--state-dir", default=None, help="Локальная папка состояния сторожа (вне Яндекс.Диска)")
    parser.add_argument("--role", default=None, help="Роль по умолчанию (id из _JUGGLE_HUB/members.json)")
    parser.add_argument("--port", type=int, default=8787, help="Локальный порт (по умолчанию 8787)")
    parser.add_argument("--poll", type=float, default=10.0, help="Интервал сторожа в секундах (по умолчанию 10)")
    parser.add_argument("--open", action="store_true", dest="open_window", help="Открыть отдельное окно приложения")
    parser.add_argument("--browser", action="store_true", help="Открыть в обычной вкладке браузера вместо отдельного окна")
    parser.add_argument("--no-open", action="store_true", help="Не открывать окно автоматически (режим демона)")
    args = parser.parse_args()

    cfg = HubConfig.from_env(
        disk_root=args.disk_root,
        state_dir=args.state_dir,
        role=args.role,
        port=args.port,
        poll_interval_sec=args.poll,
    )
    should_open = (args.open_window or is_frozen) and not args.no_open
    target_url = f"http://{cfg.host}:{cfg.port}/"

    if _is_already_running(target_url):
        print(f"[Juggle Hub] Уже запущен на {target_url} — открываю окно...")
        if should_open:
            open_desktop_window(target_url, cfg.state_dir, force_browser=args.browser)
        return

    svc = JuggleHubService(cfg, auto_start_sentinel=True)
    svc.diagnostics.install_hooks()
    svc.diagnostics.log("INFO", f"Запуск Juggle Hub (порт {cfg.port}, frozen={is_frozen})")
    server, url = create_http_server(svc)

    print(f"[Juggle Hub] Адрес: {url}")
    print(f"[Juggle Hub] Яндекс.Диск: {cfg.disk_root}")
    print(f"[Juggle Hub] Роль: {cfg.default_role} | Сторож: каждые {cfg.poll_interval_sec:.0f} с")

    if should_open:
        threading.Timer(
            0.35,
            lambda: open_desktop_window(url, cfg.state_dir, force_browser=args.browser),
        ).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[Juggle Hub] Остановка...")
    finally:
        server.server_close()
        svc.stop()


if __name__ == "__main__":
    main()

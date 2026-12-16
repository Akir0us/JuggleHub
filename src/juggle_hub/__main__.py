"""Точка входа для автономного запуска Juggle Hub (python -m src.juggle_hub или JuggleHub.exe)."""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path
from typing import Optional
from urllib.request import ProxyHandler, build_opener

from .config import DEFAULT_PORT, HubConfig
from .http_server import bind_http_server_with_fallback
from .service import JuggleHubService

_DIRECT_OPENER = build_opener(ProxyHandler({}))


def _is_already_running(url: str) -> bool:
    try:
        health_url = url.rstrip("/") + "/api/hub/health"
        with _DIRECT_OPENER.open(health_url, timeout=1.5) as r:
            if r.status != 200:
                return False
            data = json.loads(r.read().decode("utf-8"))
            return isinstance(data, dict) and data.get("ok") is True and (
                data.get("service") == "juggle_hub" or "bridge_root" in data
            )
    except Exception:
        return False


def _active_server_path(state_dir: Path) -> Path:
    return state_dir / "active_server.json"


def _load_active_server_url(state_dir: Path) -> Optional[str]:
    sf = _active_server_path(state_dir)
    if not sf.is_file():
        return None
    try:
        data = json.loads(sf.read_text(encoding="utf-8"))
        url = str(data.get("url") or "").strip()
        if url.startswith("http://") or url.startswith("https://"):
            return url
    except Exception:
        pass
    return None


def _save_active_server(state_dir: Path, url: str, port: int) -> None:
    try:
        state_dir.mkdir(parents=True, exist_ok=True)
        payload = {"url": url, "port": int(port), "pid": os.getpid()}
        _active_server_path(state_dir).write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    except OSError:
        pass


def _clear_active_server(state_dir: Path) -> None:
    sf = _active_server_path(state_dir)
    try:
        if not sf.is_file():
            return
        data = json.loads(sf.read_text(encoding="utf-8"))
        if int(data.get("pid") or -1) == os.getpid():
            sf.unlink(missing_ok=True)
    except Exception:
        pass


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
    parser = argparse.ArgumentParser(description="JUGGLINK — мессенджер, почта и сторож поверх Яндекс.Диска")
    parser.add_argument("--disk-root", default=None, help="Путь к папке Яндекс.Диска (автоопределение по умолчанию)")
    parser.add_argument("--state-dir", default=None, help="Локальная папка состояния сторожа (вне Яндекс.Диска)")
    parser.add_argument("--role", default=None, help="Роль по умолчанию (id из _JUGGLE_HUB/members.json)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Локальный порт (по умолчанию {DEFAULT_PORT})")
    parser.add_argument("--poll", type=float, default=10.0, help="Интервал сторожа в секундах (по умолчанию 10)")
    parser.add_argument("--open", action="store_true", dest="open_window", help="Открыть отдельное окно приложения")
    parser.add_argument("--browser", action="store_true", help="Открыть в обычной вкладке браузера вместо отдельного окна")
    parser.add_argument("--no-open", action="store_true", help="Не открывать окно автоматически (режим демона)")
    parser.add_argument("--restart-wait", action="store_true", help=argparse.SUPPRESS)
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

    if not args.restart_wait:
        running_url: Optional[str] = None
        if _is_already_running(target_url):
            running_url = target_url
        else:
            saved_url = _load_active_server_url(cfg.state_dir)
            if saved_url and saved_url != target_url and _is_already_running(saved_url):
                running_url = saved_url
        if running_url:
            print(f"[JUGGLINK] Уже запущен на {running_url} — открываю окно...")
            if should_open:
                open_desktop_window(running_url, cfg.state_dir, force_browser=args.browser)
            return

    svc = JuggleHubService(cfg, auto_start_sentinel=True)
    svc.diagnostics.install_hooks()
    svc.diagnostics.log("INFO", f"Запуск JUGGLINK (порт {cfg.port}, frozen={is_frozen})")
    server, url = bind_http_server_with_fallback(svc, allow_fallback=True, restart_wait=args.restart_wait)
    _save_active_server(cfg.state_dir, url, svc.config.port)

    print(f"[JUGGLINK] Адрес: {url}")
    print(f"[JUGGLINK] Яндекс.Диск: {cfg.disk_root}")
    print(f"[JUGGLINK] Роль: {cfg.default_role} | Сторож: каждые {cfg.poll_interval_sec:.0f} с")

    if should_open:
        threading.Timer(
            0.35,
            lambda: open_desktop_window(url, cfg.state_dir, force_browser=args.browser),
        ).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[JUGGLINK] Остановка...")
    finally:
        _clear_active_server(cfg.state_dir)
        server.server_close()
        svc.stop()


if __name__ == "__main__":
    main()

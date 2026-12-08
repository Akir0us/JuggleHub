"""Брендированный веб-установщик JUGGLINK (JuggleHub_Setup.exe) с выбором папки и анимированным логотипом."""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import webbrowser
import zipfile
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.request import Request, urlopen

GITHUB_REPO = "Akir0us/JuggleHub"
DEFAULT_INSTALL_DIR = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "JuggleHub"


def _asset(name: str) -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        p = Path(getattr(sys, "_MEIPASS")) / "setup_assets" / name
        if p.is_file():
            return p
    here = Path(__file__).resolve().parent
    for cand in (here / name, here.parent / "src" / "juggle_hub" / "ui" / name):
        if cand.is_file():
            return cand
    return here / name


def _http_get(url: str, timeout: float = 15.0) -> bytes:
    req = Request(url, headers={"User-Agent": "JuggleHub-Setup/2.3", "Accept": "application/vnd.github+json"})
    with urlopen(req, timeout=timeout) as r:
        return r.read()


def _parse_sums(text: str) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for line in text.splitlines():
        parts = line.strip().split()
        if len(parts) >= 2 and re.fullmatch(r"[0-9a-fA-F]{64}", parts[0]):
            out[parts[-1].lower()] = parts[0].lower()
    return out


def _parse_semver(raw: str) -> tuple[int, int, int]:
    m = re.search(r"(\d+)\.(\d+)\.(\d+)", str(raw or ""))
    if not m:
        return (0, 0, 0)
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)))


def _resolve_local_release_tag(local_dir: Optional[Path] = None) -> tuple[str, bool]:
    base = local_dir or (Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else Path.cwd())
    ver_file = base / "VERSION.json"
    if not ver_file.is_file():
        return ("", False)
    try:
        meta = json.loads(ver_file.read_text(encoding="utf-8"))
        if not isinstance(meta, dict):
            return ("", False)
        ver = str(meta.get("version") or "").strip().lstrip("vV")
        if _parse_semver(ver) == (0, 0, 0):
            return ("", False)
        has_bundle = (base / "juggle_hub_src.zip").is_file() and (base / "JuggleHub.exe").is_file()
        return (f"v{ver}", has_bundle)
    except Exception:
        return ("", False)


def _browse_folder_windows(current: str) -> str:
    cur = str(current or DEFAULT_INSTALL_DIR).replace("'", "''")
    ps = (
        "Add-Type -AssemblyName System.Windows.Forms;"
        "$d = New-Object System.Windows.Forms.FolderBrowserDialog;"
        "$d.Description = 'Выберите папку для установки JUGGLINK';"
        f"if (Test-Path '{cur}') {{ $d.SelectedPath = '{cur}' }};"
        "if ($d.ShowDialog() -eq 'OK') { Write-Output $d.SelectedPath }"
    )
    res = subprocess.run(
        ["powershell", "-NoProfile", "-STA", "-WindowStyle", "Hidden", "-Command", ps],
        capture_output=True, text=True, encoding="utf-8", errors="ignore",
    )
    chosen = res.stdout.strip()
    if chosen and Path(chosen).name.lower() != "jugglehub":
        return str(Path(chosen) / "JuggleHub")
    return chosen


def _create_shortcut(lnk_path: Path, exe_path: Path) -> None:
    lnk_path.parent.mkdir(parents=True, exist_ok=True)
    lnk_s = str(lnk_path).replace("'", "''")
    exe_s = str(exe_path).replace("'", "''")
    dir_s = str(exe_path.parent).replace("'", "''")
    ps = (
        f"$s=(New-Object -COM WScript.Shell).CreateShortcut('{lnk_s}');"
        f"$s.TargetPath='{exe_s}';"
        f"$s.WorkingDirectory='{dir_s}';"
        f"$s.Description='JUGGLINK — мессенджер и ИИ-мост поверх Яндекс.Диска';"
        f"$s.Save()"
    )
    subprocess.run(["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps], check=False)


def _find_edge_or_chrome() -> Optional[Path]:
    for cmd in ("msedge", "chrome"):
        hit = shutil.which(cmd)
        if hit:
            return Path(hit)
    local_app = os.environ.get("LOCALAPPDATA", "")
    for cand in (
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(local_app) / r"Google\Chrome\Application\chrome.exe" if local_app else Path("."),
    ):
        if cand.is_file():
            return cand
    return None


class InstallerState:
    def __init__(self, local_dir: Optional[Path] = None) -> None:
        self.local_dir = local_dir or (
            Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else Path.cwd()
        )
        local_tag, has_bundle = _resolve_local_release_tag(self.local_dir)
        self.state = "idle"
        self.percent = 0
        self.message = "Готов к установке"
        self.error = ""
        self.local_tag = local_tag
        self.has_local_bundle = has_bundle
        self.source = "local" if local_tag else "github"
        self.latest_tag = local_tag or "v2.4.2"
        self.installed_exe: Optional[Path] = None

    def set(self, state: str, percent: int, message: str, error: str = "") -> None:
        self.state, self.percent, self.message, self.error = state, percent, message, error

    def apply_github_tag(self, gh_tag: str) -> None:
        clean_gh = str(gh_tag or "").strip()
        if _parse_semver(clean_gh) == (0, 0, 0):
            return
        local_tag, has_bundle = _resolve_local_release_tag(self.local_dir)
        if local_tag:
            self.local_tag = local_tag
            self.has_local_bundle = has_bundle
            if has_bundle or _parse_semver(local_tag) >= _parse_semver(clean_gh):
                self.latest_tag = local_tag
                self.source = "local"
                return
        self.latest_tag = clean_gh
        self.source = "github"

    def info_payload(self) -> Dict[str, Any]:
        local_tag, has_bundle = _resolve_local_release_tag(self.local_dir)
        if local_tag:
            self.local_tag = local_tag
            self.has_local_bundle = has_bundle
            if has_bundle or _parse_semver(local_tag) >= _parse_semver(self.latest_tag):
                self.latest_tag = local_tag
                self.source = "local"
        return {
            "repo": GITHUB_REPO,
            "default_dir": str(DEFAULT_INSTALL_DIR),
            "latest_tag": self.latest_tag,
            "source": self.source,
        }


def _verify_local_bundle(local_dir: Path) -> tuple[Optional[bytes], Optional[bytes], str]:
    """Read and verify local _JUGGLE_HUB bundle (VERSION.json / SHA256SUMS.txt). Raises ValueError on partial sync / SHA mismatch."""
    local_zip = local_dir / "juggle_hub_src.zip"
    local_exe = local_dir / "JuggleHub.exe"
    local_ver_file = local_dir / "VERSION.json"
    sums_file = local_dir / "SHA256SUMS.txt"
    has_local_manifest = local_ver_file.is_file() or sums_file.is_file()
    if not (local_zip.is_file() and local_exe.is_file()):
        return (None, None, "")

    exp_zip_sha = ""
    exp_exe_sha = ""
    tag = "v2.4.2"
    if local_ver_file.is_file():
        try:
            lmeta = json.loads(local_ver_file.read_text(encoding="utf-8"))
            if not isinstance(lmeta, dict):
                raise ValueError("Локальный VERSION.json повреждён (дождитесь завершения синхронизации Яндекс.Диска).")
            raw_ver = str(lmeta.get("version") or "").strip().lstrip("vV")
            if _parse_semver(raw_ver) != (0, 0, 0):
                tag = f"v{raw_ver}"
            exp_zip_sha = str(lmeta.get("sha256") or lmeta.get("zip_sha256") or "").strip().lower()
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError(f"Локальный VERSION.json ещё докачивается Яндекс.Диском: {exc}") from exc

    if sums_file.is_file():
        sums = _parse_sums(sums_file.read_text(encoding="utf-8", errors="ignore"))
        if not exp_zip_sha:
            exp_zip_sha = sums.get("juggle_hub_src.zip", "")
        exp_exe_sha = sums.get("jugglehub.exe", "")

    zb = local_zip.read_bytes()
    eb = local_exe.read_bytes()
    if exp_zip_sha:
        if not re.fullmatch(r"[0-9a-f]{64}", exp_zip_sha) or hashlib.sha256(zb).hexdigest().lower() != exp_zip_sha:
            raise ValueError(
                "Контрольная сумма SHA-256 локального архива juggle_hub_src.zip не совпала "
                "(Яндекс.Диск ещё докачивает обновление). Подождите 10–20 секунд и повторите установку."
            )
    elif has_local_manifest:
        raise ValueError("В локальном манифесте отсутствует контрольная сумма SHA-256 архива.")
    if exp_exe_sha and hashlib.sha256(eb).hexdigest().lower() != exp_exe_sha:
        raise ValueError(
            "Контрольная сумма SHA-256 локального JuggleHub.exe не совпала "
            "(Яндекс.Диск ещё докачивает файл). Подождите 10–20 секунд и повторите установку."
        )
    if not zipfile.is_zipfile(io.BytesIO(zb)):
        raise ValueError("Локальный архив juggle_hub_src.zip повреждён или ещё синхронизируется.")
    return (zb, eb, tag)


def _run_install(st: InstallerState, opts: Dict[str, Any]) -> None:
    try:
        target = Path(str(opts.get("install_dir") or DEFAULT_INSTALL_DIR)).expanduser().resolve()
        local_dir = st.local_dir
        zip_bytes: Optional[bytes] = None
        exe_bytes: Optional[bytes] = None

        zb, eb, local_tag = _verify_local_bundle(local_dir)
        if zb is not None and eb is not None:
            st.latest_tag = local_tag or st.latest_tag
            st.source = "local"
            st.set("running", 55, f"Локальный пакет Яндекс.Диска ({st.latest_tag})...")
            zip_bytes, exe_bytes = zb, eb

        if not zip_bytes:
            st.set("running", 12, f"Подключение к GitHub ({GITHUB_REPO})...")
            try:
                rel = json.loads(_http_get(f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest", timeout=15.0).decode("utf-8"))
                st.latest_tag = str(rel.get("tag_name") or st.latest_tag)
                assets = {str(a.get("name") or "").lower(): str(a.get("browser_download_url") or "") for a in (rel.get("assets") or [])}
                sums = _parse_sums(_http_get(assets["sha256sums.txt"], timeout=15.0).decode("utf-8", errors="ignore")) if "sha256sums.txt" in assets else {}
                st.set("running", 36, f"Скачивание релиза {st.latest_tag} с GitHub...")
                if "juggle_hub_src.zip" in assets:
                    zip_bytes = _http_get(assets["juggle_hub_src.zip"], timeout=45.0)
                st.set("running", 60, "Скачивание тонкого лаунчера JuggleHub.exe...")
                if "jugglehub.exe" in assets:
                    exe_bytes = _http_get(assets["jugglehub.exe"], timeout=60.0)
                st.set("running", 76, "Проверка контрольных сумм SHA-256...")
                if zip_bytes and "juggle_hub_src.zip" in sums and hashlib.sha256(zip_bytes).hexdigest().lower() != sums["juggle_hub_src.zip"]:
                    raise ValueError("Контрольная сумма SHA-256 для juggle_hub_src.zip не совпала!")
                if exe_bytes and "jugglehub.exe" in sums and hashlib.sha256(exe_bytes).hexdigest().lower() != sums["jugglehub.exe"]:
                    raise ValueError("Контрольная сумма SHA-256 для JuggleHub.exe не совпала!")
            except Exception as net_exc:
                raise RuntimeError(f"Не удалось скачать релиз с GitHub: {net_exc}") from net_exc

        if not zip_bytes:
            raise RuntimeError("В релизе на GitHub отсутствует juggle_hub_src.zip")
        st.set("running", 86, f"Распаковка в {target}...")
        target.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
            for m in zf.infolist():
                dest = (target / m.filename).resolve()
                if not dest.is_relative_to(target.resolve()):
                    raise ValueError("Небезопасный путь в архиве.")
            zf.extractall(target)
        if exe_bytes:
            (target / "JuggleHub.exe").write_bytes(exe_bytes)
        exe_final = target / "JuggleHub.exe"
        st.installed_exe = exe_final

        st.set("running", 95, "Создание ярлыков...")
        if exe_final.is_file() and opts.get("start_menu", True):
            prog = Path(os.environ.get("APPDATA") or Path.home()) / r"Microsoft\Windows\Start Menu\Programs"
            _create_shortcut(prog / "JUGGLINK.lnk", exe_final)
        if exe_final.is_file() and opts.get("desktop", False):
            _create_shortcut(Path.home() / "Desktop" / "JUGGLINK.lnk", exe_final)

        st.set("done", 100, f"✅ JUGGLINK {st.latest_tag} установлен!")
        if exe_final.is_file() and opts.get("auto_launch", True):
            subprocess.Popen([str(exe_final)], cwd=str(target), close_fds=True)
    except Exception as exc:
        st.set("error", 0, "Ошибка установки", str(exc))


def main() -> None:
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")

    ap = argparse.ArgumentParser()
    ap.add_argument("--preview-port", type=int, default=0)
    args = ap.parse_args()

    st = InstallerState()
    srv_box: Dict[str, Any] = {}

    def _bg_fetch_tag() -> None:
        try:
            rel = json.loads(_http_get(f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest", timeout=10.0).decode("utf-8"))
            if rel.get("tag_name"):
                st.apply_github_tag(str(rel["tag_name"]))
        except Exception:
            pass

    threading.Thread(target=_bg_fetch_tag, daemon=True).start()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *a: Any) -> None:
            return

        def _json(self, code: int, data: Dict[str, Any]) -> None:
            raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:
            if self.path in ("/", "/index.html"):
                raw = _asset("setup_wizard.html").read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            elif self.path == "/juggle_logo.png":
                raw = _asset("juggle_logo.png").read_bytes()
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "image/png")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            elif self.path == "/api/info":
                self._json(200, st.info_payload())
            elif self.path == "/api/status":
                self._json(200, {"state": st.state, "percent": st.percent, "message": st.message, "error": st.error})
            else:
                self._json(404, {"error": "not found"})

        def do_POST(self) -> None:
            n = int(self.headers.get("Content-Length") or "0")
            body = json.loads(self.rfile.read(n).decode("utf-8")) if n > 0 else {}
            if self.path == "/api/browse":
                self._json(200, {"path": _browse_folder_windows(str(body.get("current") or ""))})
            elif self.path == "/api/install":
                if st.state != "running":
                    threading.Thread(target=_run_install, args=(st, body), daemon=True).start()
                self._json(200, {"ok": True})
            elif self.path == "/api/launch":
                if st.installed_exe and st.installed_exe.is_file():
                    subprocess.Popen([str(st.installed_exe)], cwd=str(st.installed_exe.parent), close_fds=True)
                self._json(200, {"ok": True})
                threading.Timer(0.4, lambda: srv_box["srv"].shutdown()).start()
            elif self.path == "/api/quit":
                self._json(200, {"ok": True})
                threading.Timer(0.2, lambda: srv_box["srv"].shutdown()).start()
            else:
                self._json(404, {"error": "not found"})

    srv = ThreadingHTTPServer(("127.0.0.1", args.preview_port), Handler)
    srv.daemon_threads = True
    srv_box["srv"] = srv
    url = f"http://127.0.0.1:{srv.server_address[1]}/"
    if not args.preview_port:
        browser = _find_edge_or_chrome()
        if browser:
            prof = Path.home() / ".juggle_hub" / "setup_profile"
            prof.mkdir(parents=True, exist_ok=True)
            subprocess.Popen([str(browser), f"--app={url}", f"--user-data-dir={prof}", "--window-size=560,670", "--no-first-run"], close_fds=True)
        else:
            webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()

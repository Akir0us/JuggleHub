"""Сборка полного GitHub Release Juggle Hub: juggle_hub_src.zip + JuggleHub.exe + JuggleHub_Setup.exe + SHA256SUMS.txt."""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

from build_juggle_hub_exe import ICON_ICO, ROOT, build as build_launcher

RELEASE_DIR = ROOT / "release"
BUILD_TMP = ROOT / "tmp" / "juggle_hub_build"
SETUP_PY = BUILD_TMP / "juggle_hub_setup.py"

SETUP_CODE = '''"""Лёгкий веб-установщик JuggleHub_Setup.exe — скачивает свежий релиз с GitHub в %LOCALAPPDATA%\\JuggleHub."""
from __future__ import annotations

import ctypes
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen

GITHUB_REPO = "Akir0us/JuggleHub"
INSTALL_DIR = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "JuggleHub"


def _msg(title: str, text: str, flags: int = 0x40) -> int:
    return ctypes.windll.user32.MessageBoxW(0, text, title, flags)


def _get(url: str, timeout: float = 20.0) -> bytes:
    req = Request(url, headers={"User-Agent": "JuggleHub-Setup/2.2", "Accept": "application/vnd.github+json"})
    with urlopen(req, timeout=timeout) as r:
        return r.read()


def _create_start_menu_shortcut(exe_path: Path) -> None:
    programs = Path(os.environ.get("APPDATA") or Path.home()) / r"Microsoft\\Windows\\Start Menu\\Programs"
    lnk = programs / "Juggle Hub.lnk"
    ps = (
        f"$s=(New-Object -COM WScript.Shell).CreateShortcut('{lnk}');"
        f"$s.TargetPath='{exe_path}';"
        f"$s.WorkingDirectory='{exe_path.parent}';"
        f"$s.Description='Juggle Hub — мессенджер и ИИ-мост поверх Яндекс.Диска';"
        f"$s.Save()"
    )
    subprocess.run(["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps], check=False)


def _parse_sums(text: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in text.splitlines():
        parts = line.strip().split()
        if len(parts) >= 2 and re.fullmatch(r"[0-9a-fA-F]{64}", parts[0]):
            out[parts[-1].lower()] = parts[0].lower()
    return out


def _safe_extract_zip(data: bytes, target: Path) -> None:
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        for m in zf.infolist():
            dest = (target / m.filename).resolve()
            if not dest.is_relative_to(target.resolve()):
                raise ValueError("Небезопасный путь в архиве релиза.")
        zf.extractall(target)


def main() -> None:
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")

    ok = _msg(
        "Установка Juggle Hub",
        f"Установить Juggle Hub из GitHub ({GITHUB_REPO})?\\n\\n"
        f"Папка установки: {INSTALL_DIR}\\n"
        "(Права администратора не требуются. Ярлык появится в меню «Пуск».)",
        0x21,  # MB_OKCANCEL | MB_ICONQUESTION
    )
    if ok != 1:
        return

    try:
        INSTALL_DIR.mkdir(parents=True, exist_ok=True)
        local_dir = Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else Path.cwd()
        local_zip = local_dir / "juggle_hub_src.zip"
        local_exe = local_dir / "JuggleHub.exe"

        tag = "local"
        zip_bytes = None
        exe_bytes = None

        try:
            rel = json.loads(_get(f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest", timeout=8.0).decode("utf-8"))
            tag = str(rel.get("tag_name") or "latest")
            assets = {str(a.get("name") or "").lower(): str(a.get("browser_download_url") or "") for a in (rel.get("assets") or [])}
            sums = _parse_sums(_get(assets["sha256sums.txt"], timeout=8.0).decode("utf-8", errors="ignore")) if "sha256sums.txt" in assets else {}
            if "juggle_hub_src.zip" in assets:
                zip_bytes = _get(assets["juggle_hub_src.zip"], timeout=30.0)
                if "juggle_hub_src.zip" in sums and hashlib.sha256(zip_bytes).hexdigest().lower() != sums["juggle_hub_src.zip"]:
                    raise ValueError("Ошибка SHA-256 для juggle_hub_src.zip!")
            if "jugglehub.exe" in assets:
                exe_bytes = _get(assets["jugglehub.exe"], timeout=30.0)
                if "jugglehub.exe" in sums and hashlib.sha256(exe_bytes).hexdigest().lower() != sums["jugglehub.exe"]:
                    raise ValueError("Ошибка SHA-256 для JuggleHub.exe!")
        except Exception as net_exc:
            if local_zip.is_file() and local_exe.is_file():
                zip_bytes = local_zip.read_bytes()
                exe_bytes = local_exe.read_bytes()
            else:
                raise RuntimeError(f"Не удалось скачать релиз с GitHub ({GITHUB_REPO}): {net_exc}")

        if not zip_bytes:
            raise RuntimeError("В релизе отсутствует juggle_hub_src.zip")
        _safe_extract_zip(zip_bytes, INSTALL_DIR)
        if exe_bytes:
            (INSTALL_DIR / "JuggleHub.exe").write_bytes(exe_bytes)
        exe_final = INSTALL_DIR / "JuggleHub.exe"
        if exe_final.is_file():
            _create_start_menu_shortcut(exe_final)
            subprocess.Popen([str(exe_final)], cwd=str(INSTALL_DIR), close_fds=True)
        _msg("Juggle Hub установлен!", f"Версия {tag} успешно установлена в:\\n{INSTALL_DIR}\\n\\nОкно Juggle Hub уже запускается!", 0x40)
    except Exception as exc:
        _msg("Ошибка установки Juggle Hub", str(exc), 0x10)
        sys.exit(1)


if __name__ == "__main__":
    main()
'''


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def build_src_zip() -> Path:
    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    out = RELEASE_DIR / "juggle_hub_src.zip"
    pkg = ROOT / "src" / "juggle_hub"
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.writestr("src/__init__.py", "")
        for f in sorted(pkg.rglob("*")):
            if not f.is_file() or "__pycache__" in f.parts or f.suffix == ".pyc":
                continue
            zf.write(f, f.relative_to(ROOT).as_posix())
        for extra in ("VERSION.json", "start_juggle_hub.bat", "README.md", "LICENSE"):
            p = ROOT / extra
            if p.is_file():
                zf.write(p, extra)
    print(f"ZIP OK: {out} ({out.stat().st_size / 1024:.1f} KB)")
    return out


def build_setup_exe() -> Path:
    BUILD_TMP.mkdir(parents=True, exist_ok=True)
    SETUP_PY.write_text(SETUP_CODE, encoding="utf-8")
    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm", "--clean", "--onefile", "--noconsole",
        "--name", "JuggleHub_Setup",
        "--icon", str(ICON_ICO),
        "--distpath", str(RELEASE_DIR),
        "--workpath", str(BUILD_TMP / "work_setup"),
        "--specpath", str(BUILD_TMP),
        "--exclude-module", "src",
        "--exclude-module", "PIL",
        "--exclude-module", "tkinter",
        "--exclude-module", "numpy",
        str(SETUP_PY),
    ]
    subprocess.run(cmd, check=True)
    out = RELEASE_DIR / "JuggleHub_Setup.exe"
    if not out.exists():
        raise FileNotFoundError(out)
    print(f"SETUP EXE OK: {out} ({out.stat().st_size / (1024 * 1024):.2f} MB)")
    return out


def main() -> None:
    exe_path = build_launcher()
    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    rel_exe = RELEASE_DIR / "JuggleHub.exe"
    shutil.copy2(exe_path, rel_exe)
    zip_path = build_src_zip()
    setup_path = build_setup_exe()

    ver = json.loads((ROOT / "VERSION.json").read_text(encoding="utf-8")).get("version", "2.2.0")
    sums = [f"{sha256_of(p)}  {p.name}" for p in (zip_path, rel_exe, setup_path)]
    (RELEASE_DIR / "SHA256SUMS.txt").write_text("\n".join(sums) + "\n", encoding="utf-8")
    print(f"\nRELEASE v{ver} READY in {RELEASE_DIR}:")
    for line in sums:
        print(" ", line)


if __name__ == "__main__":
    main()

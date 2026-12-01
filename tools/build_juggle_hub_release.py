"""Сборка полного GitHub Release Juggle Hub: juggle_hub_src.zip + JuggleHub.exe + брендированный JuggleHub_Setup.exe + SHA256SUMS.txt."""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

from build_juggle_hub_exe import ICON_ICO, LOGO_PNG, ROOT, build as build_launcher

RELEASE_DIR = ROOT / "release"
BUILD_TMP = ROOT / "tmp" / "juggle_hub_build"
SETUP_APP = ROOT / "tools" / "juggle_hub_setup_app.py"
SETUP_HTML = ROOT / "tools" / "setup_wizard.html"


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
    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm", "--clean", "--onefile", "--noconsole",
        "--name", "JuggleHub_Setup",
        "--icon", str(ICON_ICO),
        "--add-data", f"{SETUP_HTML};setup_assets",
        "--add-data", f"{LOGO_PNG};setup_assets",
        "--distpath", str(RELEASE_DIR),
        "--workpath", str(BUILD_TMP / "work_setup"),
        "--specpath", str(BUILD_TMP),
        "--exclude-module", "src",
        "--exclude-module", "PIL",
        "--exclude-module", "tkinter",
        "--exclude-module", "numpy",
        str(SETUP_APP),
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

    ver = json.loads((ROOT / "VERSION.json").read_text(encoding="utf-8")).get("version", "2.2.1")
    sums = [f"{sha256_of(p)}  {p.name}" for p in (zip_path, rel_exe, setup_path)]
    (RELEASE_DIR / "SHA256SUMS.txt").write_text("\n".join(sums) + "\n", encoding="utf-8")
    print(f"\nRELEASE v{ver} READY in {RELEASE_DIR}:")
    for line in sums:
        print(" ", line)


if __name__ == "__main__":
    main()

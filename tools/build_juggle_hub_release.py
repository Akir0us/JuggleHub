"""Сборка полного GitHub Release Juggle Hub: juggle_hub_src.zip + JuggleHub.exe + брендированный JuggleHub_Setup.exe + SHA256SUMS.txt."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import secrets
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


def _verify_version_sync() -> str:
    manifest_ver = str(json.loads((ROOT / "VERSION.json").read_text(encoding="utf-8")).get("version") or "").strip()
    ver_py_txt = (ROOT / "src" / "juggle_hub" / "version.py").read_text(encoding="utf-8")
    import re
    m = re.search(r'APP_VERSION\s*=\s*["\']([^"\']+)["\']', ver_py_txt)
    code_ver = m.group(1).strip() if m else ""
    if not manifest_ver or manifest_ver != code_ver:
        raise RuntimeError(
            f"Рассинхрон версий! VERSION.json='{manifest_ver}', src/juggle_hub/version.py APP_VERSION='{code_ver}'. "
            "Сборка остановлена для защиты от бесконечного цикла авто-перезапуска FolderSentinel."
        )
    return manifest_ver


def build_src_zip() -> Path:
    _verify_version_sync()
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


def _atomic_write_text(target: Path, text: str) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f".{target.name}.{secrets.token_hex(4)}.jtmp")
    tmp.write_text(text, encoding="utf-8", newline="\n")
    os.replace(tmp, target)


def _atomic_copy(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(f".{dst.name}.{secrets.token_hex(4)}.jtmp")
    shutil.copy2(src, tmp)
    os.replace(tmp, dst)


def publish_to_shared_dir(
    publish_dir: Path,
    rel_exe: Path,
    zip_path: Path,
    sums_text: str,
    release_notes: str = "",
    setup_exe: Path | None = None,
) -> None:
    """Публикует JuggleHub.exe, JuggleHub_Setup.exe, juggle_hub_src.zip, SHA256SUMS.txt и VERSION.json в _JUGGLE_HUB."""
    publish_dir.mkdir(parents=True, exist_ok=True)
    _atomic_copy(rel_exe, publish_dir / "JuggleHub.exe")
    if setup_exe and setup_exe.is_file():
        _atomic_copy(setup_exe, publish_dir / "JuggleHub_Setup.exe")
    _atomic_copy(zip_path, publish_dir / zip_path.name)
    _atomic_write_text(publish_dir / "SHA256SUMS.txt", sums_text)
    meta = json.loads((ROOT / "VERSION.json").read_text(encoding="utf-8"))
    meta["zip_file"] = zip_path.name
    meta["sha256"] = sha256_of(zip_path)
    if release_notes:
        meta["release_notes"] = release_notes
    _atomic_write_text(publish_dir / "VERSION.json", json.dumps(meta, ensure_ascii=False, indent=2) + "\n")
    print(f"PUBLISHED TO SHARED DIR OK: {publish_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Сборка релиза Juggle Hub")
    parser.add_argument("--publish-dir", default="", help="Опциональная папка _JUGGLE_HUB для публикации обновления")
    parser.add_argument("--notes", default="", help="Краткое описание релиза для _JUGGLE_HUB/VERSION.json")
    parser.add_argument("--skip-setup", action="store_true", help="Не пересобирать JuggleHub_Setup.exe")
    args = parser.parse_args()

    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    exe_path = build_launcher(dist_dir=RELEASE_DIR)
    rel_exe = RELEASE_DIR / "JuggleHub.exe"
    if exe_path.resolve() != rel_exe.resolve():
        shutil.copy2(exe_path, rel_exe)
    try:
        shutil.copy2(rel_exe, ROOT / "JuggleHub.exe")
    except PermissionError:
        print("NOTE: root JuggleHub.exe is currently running (skipped overwriting root copy; release copy is fresh).")

    zip_path = build_src_zip()
    artifacts = [zip_path, rel_exe]
    if not args.skip_setup:
        artifacts.append(build_setup_exe())
    elif (RELEASE_DIR / "JuggleHub_Setup.exe").is_file():
        artifacts.append(RELEASE_DIR / "JuggleHub_Setup.exe")

    ver = json.loads((ROOT / "VERSION.json").read_text(encoding="utf-8")).get("version", "2.3.1")
    sums = [f"{sha256_of(p)}  {p.name}" for p in artifacts]
    sums_text = "\n".join(sums) + "\n"
    (RELEASE_DIR / "SHA256SUMS.txt").write_text(sums_text, encoding="utf-8")
    print(f"\nRELEASE v{ver} READY in {RELEASE_DIR}:")
    for line in sums:
        print(" ", line)

    if args.publish_dir:
        setup_cand = RELEASE_DIR / "JuggleHub_Setup.exe"
        publish_to_shared_dir(
            Path(args.publish_dir),
            rel_exe,
            zip_path,
            sums_text,
            release_notes=args.notes,
            setup_exe=setup_cand if setup_cand.is_file() else None,
        )


if __name__ == "__main__":
    main()

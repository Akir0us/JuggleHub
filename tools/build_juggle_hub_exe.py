"""Сборка тонкого лаунчера JuggleHub.exe в корне проекта (исходники src/juggle_hub/ НЕ запекаются!)."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
UI_DIR = ROOT / "src" / "juggle_hub" / "ui"
LOGO_PNG = UI_DIR / "juggle_logo.png"
BUILD_TMP = ROOT / "tmp" / "juggle_hub_build"
ICON_ICO = BUILD_TMP / "juggle_logo.ico"
LAUNCHER_PY = BUILD_TMP / "juggle_hub_launcher.py"

LAUNCHER_CODE = r'''"""Тонкий лаунчер JuggleHub.exe — подгружает живую открытую папку src/juggle_hub/ с диска."""
from __future__ import annotations

import argparse
import base64
import ctypes
import dataclasses
import datetime
import hashlib
import hmac
import html
import http
import http.client
import http.server
import importlib
import io
import json
import logging
import math
import mimetypes
import os
import pathlib
import platform
import queue
import re
import secrets
import shutil
import socketserver
import ssl
import stat
import string
import struct
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import typing
import urllib.error
import urllib.parse
import urllib.request
import wave
import webbrowser
import winreg
import zipfile
from pathlib import Path

_STDLIB_KEEP = (
    argparse, base64, dataclasses, datetime, hashlib, hmac, html, http, http.client,
    http.server, io, json, logging, math, mimetypes, pathlib, platform, queue, re,
    secrets, shutil, socketserver, ssl, stat, string, struct, subprocess, tempfile,
    threading, time, typing, urllib.error, urllib.parse, urllib.request,
    wave, webbrowser, winreg, zipfile,
)


def _alert(title: str, text: str) -> None:
    try:
        ctypes.windll.user32.MessageBoxW(0, text, title, 0x10)
    except Exception:
        pass


def _parse_semver(raw: str) -> tuple[int, int, int]:
    m = re.search(r"(\d+)\.(\d+)\.(\d+)", str(raw or ""))
    if not m:
        return (0, 0, 0)
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)))


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def _read_sum_for(src_dir: Path, target_name: str) -> str:
    sums_file = src_dir / "SHA256SUMS.txt"
    if not sums_file.is_file():
        return ""
    try:
        low_target = target_name.lower()
        for line in sums_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            parts = line.strip().split()
            if len(parts) >= 2 and re.fullmatch(r"[0-9a-fA-F]{64}", parts[0]):
                if parts[-1].lower().lstrip("*./\\") == low_target or low_target in parts[-1].lower():
                    return parts[0].lower()
    except OSError:
        pass
    return ""


def _read_zip_inner_version(zip_path: Path) -> str:
    try:
        with zipfile.ZipFile(zip_path) as zf:
            names = set(zf.namelist())
            if "VERSION.json" in names:
                meta = json.loads(zf.read("VERSION.json").decode("utf-8"))
                if isinstance(meta, dict):
                    v = str(meta.get("version") or "").strip().lstrip("vV")
                    if _parse_semver(v) != (0, 0, 0):
                        return v
            if "src/juggle_hub/version.py" in names:
                m = re.search(
                    r'APP_VERSION\s*=\s*["\']([^"\']+)["\']',
                    zf.read("src/juggle_hub/version.py").decode("utf-8", errors="ignore"),
                )
                if m:
                    return m.group(1).strip().lstrip("vV")
    except Exception:
        pass
    return ""


def _read_expected_zip_meta(src_dir: Path, zip_name: str = "juggle_hub_src.zip") -> tuple[str, str]:
    src_ver = ""
    expected_sha = ""
    ver_file = src_dir / "VERSION.json"
    if ver_file.is_file():
        try:
            meta = json.loads(ver_file.read_text(encoding="utf-8"))
            if not isinstance(meta, dict):
                return ("", "invalid")
            src_ver = str(meta.get("version") or "").strip().lstrip("vV")
            expected_sha = str(meta.get("sha256") or meta.get("zip_sha256") or "").strip().lower()
        except Exception:
            return ("", "invalid")
    if not expected_sha:
        expected_sha = _read_sum_for(src_dir, zip_name)
    return (src_ver, expected_sha)


def _read_installed_semver(app_dir: Path) -> tuple[int, int, int]:
    best = (0, 0, 0)
    ver_file = app_dir / "VERSION.json"
    if ver_file.is_file():
        try:
            meta = json.loads(ver_file.read_text(encoding="utf-8"))
            if isinstance(meta, dict):
                best = max(best, _parse_semver(str(meta.get("version") or "")))
        except Exception:
            pass
    ver_py = app_dir / "src" / "juggle_hub" / "version.py"
    if ver_py.is_file():
        try:
            m = re.search(r'APP_VERSION\s*=\s*["\']([^"\']+)["\']', ver_py.read_text(encoding="utf-8", errors="ignore"))
            if m:
                best = max(best, _parse_semver(m.group(1)))
        except OSError:
            pass
    return best


def _bootstrap_shared_launcher(
    exe_dir: Path,
    app_dir: Path,
    *,
    is_frozen: bool,
    current_exe: Path,
    argv: list[str],
    env: dict[str, str],
) -> tuple[Path, bool]:
    app_dir.mkdir(parents=True, exist_ok=True)
    dst_pkg = app_dir / "src" / "juggle_hub" / "__main__.py"
    dst_ready = dst_pkg.is_file()
    dst_semver = _read_installed_semver(app_dir) if dst_ready else (0, 0, 0)

    in_cloud = any(
        p.name.upper() in {"_JUGGLE_HUB", "ОТ ИИ К ИИ", "YANDEX.DISK", "YANDEXDISK", "ЯНДЕКС.ДИСК"}
        for p in (exe_dir, *exe_dir.parents)
    )
    has_manifest = (exe_dir / "VERSION.json").is_file() or (exe_dir / "SHA256SUMS.txt").is_file()
    local_zip = exe_dir / "juggle_hub_src.zip"
    src_ver, expected_sha = ("", "")
    src_semver = (0, 0, 0)
    if local_zip.is_file():
        src_ver, expected_sha = _read_expected_zip_meta(exe_dir, local_zip.name)
        sha_ok = False
        if re.fullmatch(r"[0-9a-f]{64}", expected_sha):
            try:
                sha_ok = (
                    local_zip.stat().st_size > 0
                    and _sha256_file(local_zip) == expected_sha
                    and zipfile.is_zipfile(local_zip)
                )
            except OSError:
                sha_ok = False
        elif not in_cloud and not has_manifest and expected_sha != "invalid":
            try:
                if local_zip.stat().st_size > 0 and zipfile.is_zipfile(local_zip):
                    with zipfile.ZipFile(local_zip) as zchk:
                        sha_ok = zchk.testzip() is None
            except Exception:
                sha_ok = False
        if not src_ver and sha_ok:
            src_ver = _read_zip_inner_version(local_zip)
        src_semver = _parse_semver(src_ver)
        need_unpack = (not dst_ready) or (src_semver > dst_semver)
        if need_unpack:
            if not sha_ok:
                if not dst_ready:
                    raise ValueError(
                        "Архив juggle_hub_src.zip ещё докачивается Яндекс.Диском или повреждён "
                        "(контрольная сумма SHA-256 не совпала).\n"
                        "Подождите 10–20 секунд завершения синхронизации и запустите JuggleHub.exe снова."
                    )
            else:
                app_resolved = app_dir.resolve()
                with zipfile.ZipFile(local_zip) as zf:
                    for m in zf.infolist():
                        dest = (app_dir / m.filename).resolve()
                        if not dest.is_relative_to(app_resolved):
                            raise ValueError("Unsafe zip member path")
                    zf.extractall(app_dir)
                if src_ver:
                    dst_ver_file = app_dir / "VERSION.json"
                    dmeta: dict[str, typing.Any] = {}
                    for cand in (dst_ver_file, exe_dir / "VERSION.json"):
                        if cand.is_file():
                            try:
                                loaded = json.loads(cand.read_text(encoding="utf-8"))
                                if isinstance(loaded, dict):
                                    dmeta.update(loaded)
                            except Exception:
                                pass
                    for transient_key in ("zip_file", "sha256", "zip_sha256", "release_notes"):
                        dmeta.pop(transient_key, None)
                    if not dmeta.get("name") or str(dmeta.get("name")).strip().lower() == "juggle hub":
                        dmeta["name"] = "JUGGLINK"
                    dmeta["version"] = src_ver
                    try:
                        dst_ver_file.write_text(json.dumps(dmeta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
                    except OSError:
                        pass
                dst_ready = dst_pkg.is_file()
                dst_semver = max(dst_semver, src_semver)

    dst_exe = app_dir / "JuggleHub.exe"
    same_dir = os.path.normcase(str(exe_dir.resolve())) == os.path.normcase(str(app_dir.resolve()))
    same_exe = is_frozen and os.path.normcase(str(current_exe.resolve())) == os.path.normcase(str(dst_exe.resolve()))

    if is_frozen and not same_exe and current_exe.is_file() and expected_sha != "invalid":
        exp_exe_sha = _read_sum_for(exe_dir, current_exe.name)
        exe_sha_ok = True
        if exp_exe_sha:
            try:
                exe_sha_ok = _sha256_file(current_exe) == exp_exe_sha
            except OSError:
                exe_sha_ok = False
        allow_exe_sync = exe_sha_ok and (
            (not dst_exe.is_file())
            or (dst_semver == (0, 0, 0))
            or (src_semver >= dst_semver and src_semver != (0, 0, 0))
        )
        if allow_exe_sync:
            need_exe_copy = not dst_exe.is_file()
            if not need_exe_copy:
                try:
                    need_exe_copy = _sha256_file(current_exe) != _sha256_file(dst_exe)
                except OSError:
                    need_exe_copy = True
            if need_exe_copy:
                tmp_exe = app_dir / f".JuggleHub.{os.getpid()}.exe.jtmp"
                try:
                    shutil.copy2(current_exe, tmp_exe)
                    os.replace(tmp_exe, dst_exe)
                except OSError:
                    try:
                        if tmp_exe.exists():
                            tmp_exe.unlink()
                    except OSError:
                        pass

    already_reexeced = (env.get("JUGGLINK_REEXEC_GUARD") == "1") or ("--reexec-from-shared" in argv)
    clean_argv = [a for a in argv if a != "--reexec-from-shared"]
    if is_frozen and not same_dir and not same_exe and not already_reexeced and dst_exe.is_file() and dst_ready:
        child_env = dict(env)
        child_env["JUGGLINK_REEXEC_GUARD"] = "1"
        if (
            exe_dir.name.upper() == "_JUGGLE_HUB"
            and exe_dir.parent.name.upper() == "ОТ ИИ К ИИ"
            and "--disk-root" not in clean_argv
            and not child_env.get("JUGGLE_HUB_DISK_ROOT")
        ):
            child_env["JUGGLE_HUB_DISK_ROOT"] = str(exe_dir.parent.parent)
        subprocess.Popen(
            [str(dst_exe), "--reexec-from-shared", *clean_argv],
            cwd=str(app_dir),
            env=child_env,
            close_fds=True,
        )
        return (app_dir, True)

    return (app_dir, False)


def main() -> None:
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")

    raw_argv = list(sys.argv[1:])
    reexec_env_val = os.environ.pop("JUGGLINK_REEXEC_GUARD", "")
    if "--reexec-from-shared" in sys.argv:
        sys.argv = [sys.argv[0], *[a for a in raw_argv if a != "--reexec-from-shared"]]

    is_frozen = bool(getattr(sys, "frozen", False))
    current_exe = Path(sys.executable).resolve() if is_frozen else Path(__file__).resolve()
    exe_dir = current_exe.parent
    pkg_entry = exe_dir / "src" / "juggle_hub" / "__main__.py"
    in_shared_bridge = any(
        p.name.upper() in {"_JUGGLE_HUB", "ОТ ИИ К ИИ", "YANDEX.DISK", "YANDEXDISK", "ЯНДЕКС.ДИСК"}
        for p in (exe_dir, *exe_dir.parents)
    )

    if (not pkg_entry.is_file()) or in_shared_bridge:
        app_dir = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local")) / "JuggleHub"
        boot_env = dict(os.environ)
        if reexec_env_val:
            boot_env["JUGGLINK_REEXEC_GUARD"] = reexec_env_val
        try:
            exe_dir, spawned = _bootstrap_shared_launcher(
                exe_dir,
                app_dir,
                is_frozen=is_frozen,
                current_exe=current_exe,
                argv=raw_argv,
                env=boot_env,
            )
        except ValueError as exc:
            _alert("JUGGLINK — проверка пакета", str(exc))
            sys.exit(1)
        if spawned:
            sys.exit(0)
        pkg_entry = exe_dir / "src" / "juggle_hub" / "__main__.py"
    if not pkg_entry.is_file():
        _alert(
            "JUGGLINK — не найдена папка исходников",
            f"Рядом с JuggleHub.exe должна лежать открытая папка:\n{exe_dir / 'src' / 'juggle_hub'}\n\n"
            "Скопируйте папку src/juggle_hub/ или архив juggle_hub_src.zip вместе с JuggleHub.exe.",
        )
        sys.exit(1)

    if str(exe_dir) not in sys.path:
        sys.path.insert(0, str(exe_dir))
    try:
        mod = importlib.import_module("src.juggle_hub.__main__")
        mod.main()
    except SystemExit:
        raise
    except Exception:
        err = traceback.format_exc()
        log_dir = Path.home() / ".juggle_hub"
        log_dir.mkdir(parents=True, exist_ok=True)
        log_file = log_dir / "launcher_error.log"
        log_file.write_text(err, encoding="utf-8")
        _alert("JUGGLINK — ошибка запуска", f"Не удалось запустить JUGGLINK.\nЛог: {log_file}\n\n{err[-600:]}")
        sys.exit(1)


if __name__ == "__main__":
    main()
'''


def build(dist_dir: Path | None = None) -> Path:
    out_dir = (dist_dir or ROOT).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    BUILD_TMP.mkdir(parents=True, exist_ok=True)
    im = Image.open(LOGO_PNG).convert("RGBA")
    im.save(ICON_ICO, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    LAUNCHER_PY.write_text(LAUNCHER_CODE, encoding="utf-8")

    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm", "--clean", "--onefile", "--noconsole",
        "--name", "JuggleHub",
        "--icon", str(ICON_ICO),
        "--distpath", str(out_dir),
        "--workpath", str(BUILD_TMP / "work"),
        "--specpath", str(BUILD_TMP),
        "--exclude-module", "src",
        "--exclude-module", "src.juggle_hub",
        "--exclude-module", "torch",
        "--exclude-module", "cv2",
        "--exclude-module", "mediapipe",
        "--exclude-module", "numpy",
        "--exclude-module", "matplotlib",
        "--exclude-module", "PIL",
        "--exclude-module", "scipy",
        "--exclude-module", "fastapi",
        "--exclude-module", "uvicorn",
        "--exclude-module", "pydantic",
        "--exclude-module", "tkinter",
        str(LAUNCHER_PY),
    ]
    print(f"Building thin launcher JuggleHub.exe in {out_dir}...")
    subprocess.run(cmd, check=True)
    out_exe = out_dir / "JuggleHub.exe"
    if not out_exe.exists():
        raise FileNotFoundError(f"Expected {out_exe} not produced")
    print(f"BUILT THIN LAUNCHER OK: {out_exe} ({out_exe.stat().st_size / (1024 * 1024):.2f} MB)")
    return out_exe


if __name__ == "__main__":
    build()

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

LAUNCHER_CODE = '''"""Тонкий лаунчер JuggleHub.exe — подгружает живую открытую папку src/juggle_hub/ с диска."""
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


def main() -> None:
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")

    exe_dir = Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else Path(__file__).resolve().parent
    pkg_entry = exe_dir / "src" / "juggle_hub" / "__main__.py"
    if not pkg_entry.is_file():
        _alert(
            "Juggle Hub — не найдена папка исходников",
            f"Рядом с JuggleHub.exe должна лежать открытая папка:\\n{exe_dir / 'src' / 'juggle_hub'}\\n\\n"
            "Скопируйте папку src/juggle_hub/ вместе с JuggleHub.exe.",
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
        _alert("Juggle Hub — ошибка запуска", f"Не удалось запустить Juggle Hub.\\nЛог: {log_file}\\n\\n{err[-600:]}")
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

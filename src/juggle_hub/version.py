"""Версия и метаданные публичного репозитория Juggle Hub."""
from __future__ import annotations

import os

APP_NAME = "Juggle Hub"
APP_VERSION = "2.3.5"
DEFAULT_GITHUB_REPO = "Akir0us/JuggleHub"


def get_github_repo() -> str:
    raw = os.environ.get("JUGGLE_HUB_REPO", "").strip()
    return raw if "/" in raw else DEFAULT_GITHUB_REPO

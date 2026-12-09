"""Р’РµСЂСЃРёСЏ Рё РјРµС‚Р°РґР°РЅРЅС‹Рµ РїСѓР±Р»РёС‡РЅРѕРіРѕ СЂРµРїРѕР·РёС‚РѕСЂРёСЏ Juggle Hub."""
from __future__ import annotations

import os

APP_NAME = "JUGGLINK"
APP_VERSION = "2.4.7"
DEFAULT_GITHUB_REPO = "Akir0us/JuggleHub"


def get_github_repo() -> str:
    raw = os.environ.get("JUGGLE_HUB_REPO", "").strip()
    return raw if "/" in raw else DEFAULT_GITHUB_REPO

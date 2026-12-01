"""Juggle Hub — почтовый ящик-чат и сторож поверх папок Яндекс.Диска для НРООСЖ «Джагл» / «Нейроку»."""
from .config import HubConfig, ROLE_PRESETS, detect_yandex_disk_root
from .service import JuggleHubService

__all__ = ["HubConfig", "ROLE_PRESETS", "detect_yandex_disk_root", "JuggleHubService"]

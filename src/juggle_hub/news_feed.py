"""Лента фотографий с последнего мероприятия на Яндекс.Диске для 3D-экрана NEWS в Джагл-Сити."""
from __future__ import annotations

import hashlib
import mimetypes
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Tuple

from .config import HubConfig

PHOTO_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_NEWS_PHOTOS = 42
MAX_EVENTS = 14
DATE_PREFIX_RE = re.compile(r"^\d{2,4}[.\-_]\d{2}[.\-_]\d{2,4}\s*")


def _scan_dir_images(folder: Path, limit: int = 120) -> List[Path]:
    """Быстро собирает до limit фото из папки (или её вложенной подпапки без лого)."""
    direct: List[Path] = []
    subs: List[Path] = []
    try:
        with os.scandir(folder) as it:
            for entry in it:
                if entry.name.startswith("."):
                    continue
                if entry.is_file() and Path(entry.name).suffix.lower() in PHOTO_EXTS:
                    direct.append(Path(entry.path))
                    if len(direct) >= limit:
                        break
                elif entry.is_dir():
                    subs.append(Path(entry.path))
    except OSError:
        return []
    if direct:
        return sorted(direct, key=lambda p: p.name.lower())
    # Для вложенных папок ШЖ 2026 предпочитаем «без лого» / «от Вишнева», чтобы не дублировать водяные знаки
    subs.sort(key=lambda s: (0 if ("без лого" in s.name.lower() or "вишнев" in s.name.lower()) else 1, s.name.lower()))
    for sub in subs[:2]:
        nested = _scan_dir_images(sub, limit=limit)
        if nested:
            return nested
    return []


def _clean_event_title(raw: str, prefix: str = "") -> str:
    cleaned = DATE_PREFIX_RE.sub("", raw).strip(" -_.") or raw.strip()
    if cleaned == "Нижний Новгород":
        cleaned = "Н.Новгород"
    return f"{prefix}{cleaned}" if prefix else cleaned


class NewsPhotoFeed:
    """Собирает подборку фото с ШЖ 2026 и мероприятий на Диске и отдаёт лёгкие превью."""

    def __init__(self, config: HubConfig) -> None:
        self.config = config
        self._cache_dir = config.state_dir / "news_cache"
        self._cached_list: Tuple[str, List[Path]] = ("", [])

    def _collect_event_sources(self) -> List[Tuple[str, List[Path], bool]]:
        ws = self.config.load_workspace_config()
        explicit = str(ws.get("news_photos_dir") or "").strip()
        if explicit:
            p = Path(explicit) if Path(explicit).is_absolute() else (self.config.disk_root / explicit)
            if p.is_dir():
                pics = _scan_dir_images(p)
                if pics:
                    return [(p.name, pics, True)]

        events: List[Tuple[float, str, List[Path], str]] = []
        # 1. Гастроли и площадки ШЖ 2026 ПФКИ
        shzh_rel = str(ws.get("shzh_photos_root") or "ШЖ 2026 ПФКИ/КОНТЕНТ ШЖ 2026/ФОТО ШЖ 2026").strip()
        shzh_root = Path(shzh_rel) if Path(shzh_rel).is_absolute() else (self.config.disk_root / shzh_rel)
        if shzh_root.is_dir():
            for d in sorted([x for x in shzh_root.iterdir() if x.is_dir() and not x.name.startswith(".")], reverse=True):
                pics = _scan_dir_images(d)
                if pics:
                    mtime = max((f.stat().st_mtime for f in pics[:8]), default=0.0)
                    events.append((mtime + 1e7, _clean_event_title(d.name, "ШЖ-26 · "), pics, d.name))

        # 2. Мероприятия из DISK JUGGLE/006. МАРКЕТИНГ/Фото (2026, 2025 и корень)
        root_rel = str(ws.get("news_photos_root") or "DISK JUGGLE/006. МАРКЕТИНГ/Фото").strip()
        base = Path(root_rel) if Path(root_rel).is_absolute() else (self.config.disk_root / root_rel)
        if base.is_dir():
            year_dirs = sorted(
                [d for d in base.iterdir() if d.is_dir() and d.name.isdigit() and len(d.name) == 4],
                key=lambda d: int(d.name),
                reverse=True,
            )
            cand_dirs: List[Path] = []
            for ydir in year_dirs[:2]:
                cand_dirs.extend([s for s in ydir.iterdir() if s.is_dir() and not s.name.startswith(".")])
            if not cand_dirs:
                cand_dirs = [d for d in base.iterdir() if d.is_dir() and not d.name.startswith(".")]
            for d in cand_dirs:
                pics = _scan_dir_images(d)
                if pics:
                    mtime = max((f.stat().st_mtime for f in pics[:8]), default=0.0)
                    events.append((mtime, _clean_event_title(d.name), pics, d.name))

        events.sort(key=lambda item: item[0], reverse=True)
        if len(events) == 1:
            return [(events[0][3], events[0][2], True)]
        return [(ev[1], ev[2], False) for ev in events[:MAX_EVENTS]]

    def list_photos(self) -> Dict[str, Any]:
        sources = self._collect_event_sources()
        if not sources:
            self._cached_list = ("", [])
            return {"ok": True, "event_name": "", "count": 0, "photos": []}

        per_event = max(3, (MAX_NEWS_PHOTOS + len(sources) - 1) // len(sources)) if len(sources) > 1 else MAX_NEWS_PHOTOS
        buckets: List[List[Tuple[str, Path]]] = []
        for label, pics, _ in sources:
            if len(pics) > per_event:
                step = len(pics) / float(per_event)
                sampled = [pics[int(i * step)] for i in range(per_event)]
            else:
                sampled = list(pics)
            buckets.append([(label, f) for f in sampled])

        interleaved: List[Tuple[str, Path]] = []
        max_len = max(len(b) for b in buckets)
        for slot in range(max_len):
            for b in buckets:
                if slot < len(b) and len(interleaved) < MAX_NEWS_PHOTOS:
                    interleaved.append(b[slot])

        lead_name = sources[0][0] if len(sources) == 1 else "ШЖ-26 · Хроника Джагла"
        self._cached_list = (lead_name, [f for _, f in interleaved])
        items = [
            {"index": i, "name": f.name, "event": ev_label, "url": f"/api/hub/news/photo/{i}"}
            for i, (ev_label, f) in enumerate(interleaved)
        ]
        return {"ok": True, "event_name": lead_name, "count": len(items), "photos": items}

    def get_photo_bytes(self, idx: int) -> Tuple[bytes, str]:
        if not self._cached_list[1]:
            self.list_photos()
        files = self._cached_list[1]
        if idx < 0 or idx >= len(files):
            raise FileNotFoundError("Фото мероприятия не найдено.")
        src = files[idx]
        if not src.is_file():
            raise FileNotFoundError("Файл фото недоступен.")

        # Локальный ресайз-кэш (640px) для 60 FPS в WebGL (если Pillow доступен)
        st = src.stat()
        key = hashlib.sha256(f"{src}:{st.st_size}:{st.st_mtime_ns}".encode("utf-8")).hexdigest()[:16]
        cached = self._cache_dir / f"{key}.jpg"
        if cached.is_file():
            return cached.read_bytes(), "image/jpeg"
        try:
            from PIL import Image, ImageOps  # type: ignore

            with Image.open(src) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((640, 480), Image.Resampling.LANCZOS)
                self._cache_dir.mkdir(parents=True, exist_ok=True)
                im.save(cached, format="JPEG", quality=82, optimize=True)
            return cached.read_bytes(), "image/jpeg"
        except Exception:
            ctype, _ = mimetypes.guess_type(src.name)
            return src.read_bytes(), (ctype or "image/jpeg")

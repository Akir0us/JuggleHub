"""Лента фотографий с последнего мероприятия на Яндекс.Диске для 3D-экрана NEWS в Джагл-Сити."""
from __future__ import annotations

import hashlib
import mimetypes
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .config import HubConfig

PHOTO_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_NEWS_PHOTOS = 14


class NewsPhotoFeed:
    """Находит самую свежую папку мероприятия с фото на Диске и отдаёт лёгкие превью для WebGL."""

    def __init__(self, config: HubConfig) -> None:
        self.config = config
        self._cache_dir = config.state_dir / "news_cache"
        self._cached_list: Tuple[str, List[Path]] = ("", [])

    def _find_latest_event_dir(self) -> Tuple[str, Optional[Path]]:
        ws = self.config.load_workspace_config()
        explicit = str(ws.get("news_photos_dir") or "").strip()
        if explicit:
            p = Path(explicit)
            if not p.is_absolute():
                p = self.config.disk_root / p
            if p.is_dir():
                return p.name, p

        root_rel = str(ws.get("news_photos_root") or "DISK JUGGLE/006. МАРКЕТИНГ/Фото").strip()
        base = Path(root_rel) if Path(root_rel).is_absolute() else (self.config.disk_root / root_rel)
        if not base.is_dir():
            return "", None

        # Ищем самый свежий год (2026, 2027, ...), затем самую свежую папку мероприятия внутри
        year_dirs = sorted(
            [d for d in base.iterdir() if d.is_dir() and d.name.isdigit() and len(d.name) == 4],
            key=lambda d: int(d.name),
            reverse=True,
        )
        candidates: List[Path] = []
        for ydir in year_dirs[:2]:
            subs = [s for s in ydir.iterdir() if s.is_dir() and not s.name.startswith(".")]
            candidates.extend(subs)
        if not candidates:
            candidates = [d for d in base.iterdir() if d.is_dir() and not d.name.startswith(".")]

        def _dir_score(d: Path) -> float:
            try:
                pics = [f for f in d.iterdir() if f.is_file() and f.suffix.lower() in PHOTO_EXTS]
                if not pics:
                    return -1.0
                return max(f.stat().st_mtime for f in pics[:30])
            except OSError:
                return -1.0

        best = max(candidates, key=_dir_score, default=None)
        if best and _dir_score(best) > 0:
            return best.name, best
        return "", None

    def list_photos(self) -> Dict[str, Any]:
        event_name, folder = self._find_latest_event_dir()
        if not folder:
            self._cached_list = ("", [])
            return {"ok": True, "event_name": "", "count": 0, "photos": []}
        try:
            files = sorted(
                [f for f in folder.iterdir() if f.is_file() and f.suffix.lower() in PHOTO_EXTS],
                key=lambda f: f.name.lower(),
            )
        except OSError:
            files = []
        # Берём равномерную выборку до MAX_NEWS_PHOTOS, чтобы показать разнообразие всего мероприятия
        if len(files) > MAX_NEWS_PHOTOS:
            step = len(files) / float(MAX_NEWS_PHOTOS)
            files = [files[int(i * step)] for i in range(MAX_NEWS_PHOTOS)]
        self._cached_list = (event_name, files)
        items = [
            {"index": i, "name": f.name, "url": f"/api/hub/news/photo/{i}"}
            for i, f in enumerate(files)
        ]
        return {"ok": True, "event_name": event_name, "count": len(items), "photos": items}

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

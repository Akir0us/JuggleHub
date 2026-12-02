"""Безопасная работа с медиа и файлами чата (файлы, аватарки, GIF, локальные обои)."""
from __future__ import annotations

import mimetypes
import os
import re
import secrets
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .config import HubConfig

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 МБ для файлов чата
MAX_IMAGE_BYTES = 5 * 1024 * 1024    # 5 МБ для аватарок, GIF и обоев

# Запрещаем исполняемые и потенциально опасные веб-файлы в чате (no_auto_exec / anti-XSS)
BLOCKED_EXTENSIONS = {
    ".exe", ".bat", ".cmd", ".ps1", ".vbs", ".vbe", ".js", ".jse",
    ".msi", ".msp", ".scr", ".com", ".pif", ".reg", ".hta", ".dll", ".sh",
    ".py", ".pyw", ".lnk", ".svg", ".html", ".htm", ".xhtml",
}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
AVATAR_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


def sanitize_filename(raw_name: str, fallback: str = "file") -> str:
    base = Path(raw_name or fallback).name
    stem = re.sub(r"[^\w\-.() \u0400-\u04FF]+", "_", Path(base).stem).strip(" ._") or fallback
    ext = Path(base).suffix.lower()
    if not re.fullmatch(r"\.[a-z0-9]{1,8}", ext or ""):
        ext = ""
    return f"{stem[:60]}{ext}"


def _atomic_write_bytes(target: Path, data: bytes) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(f".{target.name}.{secrets.token_hex(4)}.jtmp")
    with tmp.open("wb") as fh:
        fh.write(data)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, target)


class MediaStore:
    """Хранение и выдача вложений чата, аватарок, гифок и локальных обоев."""

    def __init__(self, config: HubConfig) -> None:
        self.config = config

    def save_chat_file(self, raw_name: str, data: bytes) -> Dict[str, Any]:
        if not data:
            raise ValueError("Пустой файл.")
        if len(data) > MAX_UPLOAD_BYTES:
            raise ValueError("Файл больше 25 МБ — отправьте ссылкой на папку Яндекс.Диска.")
        clean = sanitize_filename(raw_name, "attachment")
        ext = Path(clean).suffix.lower()
        if ext in BLOCKED_EXTENSIONS:
            raise ValueError(f"Файлы типа «{ext}» запрещены правилами безопасности (no_auto_exec).")
        ym = datetime.now().strftime("%Y-%m")
        uniq = f"{datetime.now().strftime('%d_%H%M%S')}_{secrets.token_hex(2)}_{clean}"
        target = self.config.files_dir / ym / uniq
        _atomic_write_bytes(target, data)
        rel = f"files/{ym}/{uniq}"
        mime, _ = mimetypes.guess_type(clean)
        return {
            "name": clean,
            "rel_path": rel,
            "url": f"/api/hub/media/{rel}",
            "size_bytes": len(data),
            "mime": mime or "application/octet-stream",
            "is_image": ext in IMAGE_EXTENSIONS,
        }

    def save_avatar(self, role_id: str, raw_name: str, data: bytes) -> Dict[str, Any]:
        rid = re.sub(r"[^a-z0-9_]", "", (role_id or "").lower())
        if not rid:
            raise ValueError("Не указана роль для аватарки.")
        if not data or len(data) > MAX_IMAGE_BYTES:
            raise ValueError("Аватарка должна быть от 1 Б до 5 МБ.")
        ext = Path(sanitize_filename(raw_name, "avatar.png")).suffix.lower()
        if ext not in AVATAR_EXTENSIONS:
            raise ValueError("Поддерживаются только PNG, JPG, WEBP.")
        # Удаляем старую аватарку этой роли другого формата
        if self.config.avatars_dir.exists():
            for old in self.config.avatars_dir.glob(f"{rid}.*"):
                try:
                    old.unlink()
                except OSError:
                    pass
        target = self.config.avatars_dir / f"{rid}{ext}"
        _atomic_write_bytes(target, data)
        rel = f"avatars/{target.name}"
        return {"ok": True, "role_id": rid, "url": f"/api/hub/media/{rel}?v={int(target.stat().st_mtime)}"}

    def avatar_map(self) -> Dict[str, str]:
        out: Dict[str, str] = {}
        adir = self.config.avatars_dir
        if not adir.exists():
            return out
        for f in sorted(adir.iterdir()):
            if f.is_file() and f.suffix.lower() in AVATAR_EXTENSIONS:
                out[f.stem.lower()] = f"/api/hub/media/avatars/{f.name}?v={int(f.stat().st_mtime)}"
        return out

    def save_gif(self, raw_name: str, data: bytes) -> Dict[str, Any]:
        if not data or len(data) > MAX_IMAGE_BYTES:
            raise ValueError("GIF должна быть до 5 МБ.")
        clean = sanitize_filename(raw_name, "anim.gif")
        if Path(clean).suffix.lower() not in {".gif", ".webp"}:
            raise ValueError("В коллекцию гифок загружаются файлы .gif или .webp.")
        target = self.config.gifs_dir / f"{secrets.token_hex(2)}_{clean}"
        _atomic_write_bytes(target, data)
        rel = f"gifs/{target.name}"
        return {"ok": True, "name": clean, "rel_path": rel, "url": f"/api/hub/media/{rel}", "is_image": True}

    def list_gifs(self) -> List[Dict[str, Any]]:
        gdir = self.config.gifs_dir
        if not gdir.exists():
            return []
        items: List[Dict[str, Any]] = []
        for f in sorted(gdir.iterdir()):
            if f.is_file() and f.suffix.lower() in {".gif", ".webp"}:
                rel = f"gifs/{f.name}"
                items.append({"name": f.name, "rel_path": rel, "url": f"/api/hub/media/{rel}", "size_bytes": f.stat().st_size})
        return items

    def save_local_wallpaper(self, raw_name: str, data: bytes) -> Dict[str, Any]:
        if not data or len(data) > MAX_IMAGE_BYTES:
            raise ValueError("Обои должны быть до 5 МБ.")
        ext = Path(sanitize_filename(raw_name, "wall.jpg")).suffix.lower()
        if ext not in AVATAR_EXTENSIONS:
            raise ValueError("Для обоев поддерживаются PNG, JPG, WEBP.")
        wdir = self.config.wallpaper_dir
        if wdir.exists():
            for old in wdir.glob("custom.*"):
                try:
                    old.unlink()
                except OSError:
                    pass
        target = wdir / f"custom{ext}"
        _atomic_write_bytes(target, data)
        return {"ok": True, "url": f"/api/hub/wallpaper?v={int(target.stat().st_mtime)}"}

    def get_local_wallpaper(self) -> Optional[Path]:
        wdir = self.config.wallpaper_dir
        if not wdir.exists():
            return None
        for f in sorted(wdir.glob("custom.*")):
            if f.is_file() and f.suffix.lower() in AVATAR_EXTENSIONS:
                return f
        return None

    def resolve_shared_media(self, rel_path: str) -> Tuple[Path, str]:
        """Безопасно отдаёт файл только из _JUGGLE_HUB/{files,avatars,gifs}/."""
        rel = (rel_path or "").lstrip("/")
        if not any(rel.startswith(p) for p in ("files/", "avatars/", "gifs/")):
            raise FileNotFoundError("Путь вне разрешённых медиа-каталогов.")
        base = self.config.shared_meta_dir.resolve()
        target = (base / rel).resolve()
        if not target.is_relative_to(base) or not target.is_file():
            raise FileNotFoundError("Файл не найден.")
        mime, _ = mimetypes.guess_type(target.name)
        return target, (mime or "application/octet-stream")

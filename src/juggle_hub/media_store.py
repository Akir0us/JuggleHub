"""Безопасная работа с медиа и файлами чата (файлы, аватарки, GIF, локальные обои)."""
from __future__ import annotations

import mimetypes
import os
import re
import secrets
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import quote

from .config import HubConfig

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 МБ для файлов чата
MAX_IMAGE_BYTES = 5 * 1024 * 1024    # 5 МБ для аватарок, GIF и обоев

# Запрещаем исполняемые и потенциально опасные веб-файлы в чате (no_auto_exec / anti-XSS)
BLOCKED_EXTENSIONS = {
    ".exe", ".bat", ".cmd", ".ps1", ".vbs", ".vbe", ".js", ".jse",
    ".msi", ".msp", ".scr", ".com", ".pif", ".reg", ".hta", ".dll", ".sh",
    ".py", ".pyw", ".lnk", ".svg", ".html", ".htm", ".xhtml", ".jar", ".wsf",
}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
AVATAR_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".ogg", ".m4a"}
INLINE_VIDEO_EXTENSIONS = {".mp4", ".webm"}
EXTERNAL_VIDEO_EXTENSIONS = {".mov", ".mkv", ".avi"}
DOCUMENT_EXTENSIONS = {
    ".pdf", ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt",
    ".txt", ".md", ".csv", ".rtf", ".odt", ".ods",
}
SAFE_BRIDGE_EXTENSIONS = (
    IMAGE_EXTENSIONS
    | AUDIO_EXTENSIONS
    | INLINE_VIDEO_EXTENSIONS
    | EXTERNAL_VIDEO_EXTENSIONS
    | DOCUMENT_EXTENSIONS
)

EXTRA_MIME_TYPES: Dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".m4a": "audio/mp4",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".avi": "video/x-msvideo",
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".doc": "application/msword",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xls": "application/vnd.ms-excel",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".ppt": "application/vnd.ms-powerpoint",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
    ".rtf": "application/rtf",
    ".odt": "application/vnd.oasis.opendocument.text",
    ".ods": "application/vnd.oasis.opendocument.spreadsheet",
}

_EXT_PATTERN = "|".join(sorted((e.lstrip(".") for e in SAFE_BRIDGE_EXTENSIONS), key=len, reverse=True))
_RE_HTTP_URL = re.compile(r"https?://\S+", re.I)
_RE_MD_LINK = re.compile(r"\[[^\]]*\]\(([^)\r\n]+)\)")
_RE_QUOTED = re.compile(r"`([^`\r\n]+)`|\"([^\"\r\n]+)\"|«([^»\r\n]+)»")
_RE_BRIDGE_PREFIX_PATH = re.compile(
    rf"(?:ОТ ИИ К ИИ|НЕЙРОКУ_ДОКУМЕНТАЦИЯ)[/\\][^\r\n<>|*?:\"'`]+?\.(?:{_EXT_PATTERN})(?=$|[\s,;!?)\]}}'\"»])",
    re.I,
)
_RE_BARE_PATH = re.compile(
    rf"(?<![A-Za-z0-9_/:\\])((?:[\w.\-()\u0400-\u04FF]+[/\\])*[\w.\-()\u0400-\u04FF]+\.(?:{_EXT_PATTERN}))(?=$|[\s,;!?)\]}}'\"»])",
    re.I,
)


def guess_media_mime(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in EXTRA_MIME_TYPES:
        return EXTRA_MIME_TYPES[ext]
    mime, _ = mimetypes.guess_type(path.name)
    return mime or "application/octet-stream"


def classify_media_kind(ext: str) -> str:
    e = (ext or "").lower()
    if e in IMAGE_EXTENSIONS:
        return "image"
    if e in AUDIO_EXTENSIONS:
        return "audio"
    if e in INLINE_VIDEO_EXTENSIONS:
        return "video"
    if e in EXTERNAL_VIDEO_EXTENSIONS:
        return "external_video"
    if e == ".md":
        return "markdown"
    if e in DOCUMENT_EXTENSIONS:
        return "doc"
    return "file"


def is_inline_media_mime(ctype: str) -> bool:
    low = (ctype or "").split(";")[0].strip().lower()
    if low.startswith("image/") and "svg" not in low:
        return True
    if low.startswith("audio/"):
        return True
    return low in {"video/mp4", "video/webm"}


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
        mime = guess_media_mime(target)
        return {
            "name": clean,
            "rel_path": rel,
            "url": f"/api/hub/media/{rel}",
            "size_bytes": len(data),
            "mime": mime,
            "ext": ext,
            "media_kind": classify_media_kind(ext),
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
        if target.suffix.lower() in BLOCKED_EXTENSIONS:
            raise ValueError("Исполняемые и опасные файлы запрещены (no_auto_exec).")
        return target, guess_media_mime(target)

    def _normalize_relative_bridge_path(self, rel_path: str) -> str:
        raw = str(rel_path or "").strip().strip("`\"'«»")
        if not raw or "\x00" in raw:
            raise FileNotFoundError("Пустой или некорректный путь.")
        if raw.startswith(("/", "\\", "~")) or re.match(r"^[a-zA-Z]:", raw) or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", raw):
            raise FileNotFoundError("Разрешены только относительные пути внутри папки моста.")
        norm = raw.replace("\\", "/")
        while norm.startswith("./"):
            norm = norm[2:]
        segments = [seg for seg in norm.split("/") if seg != ""]
        if not segments or any(seg in ("..", ".") for seg in segments):
            raise FileNotFoundError("Обход каталогов запрещён.")
        norm = "/".join(segments)
        low = norm.lower()
        for prefix in ("от ии к ии/",):
            if low.startswith(prefix):
                norm = norm[len(prefix):]
                break
        if not norm:
            raise FileNotFoundError("Не указано имя файла.")
        return norm

    def resolve_bridge_file(self, rel_path: str) -> Tuple[Path, str, str]:
        """Строго относительное разрешение файла внутри ОТ ИИ К ИИ/ (и НЕЙРОКУ_ДОКУМЕНТАЦИЯ/)."""
        norm = self._normalize_relative_bridge_path(rel_path)
        bridge_base = self.config.bridge_dir.resolve()
        docs_base = self.config.docs_dir.resolve()
        meta_base = self.config.shared_meta_dir.resolve()

        candidates: List[Tuple[Path, Path]] = [(bridge_base, bridge_base / norm)]
        if not norm.lower().startswith("нейроку_документация/"):
            candidates.append((docs_base, docs_base / norm))
        if norm.startswith(("files/", "avatars/", "gifs/")):
            candidates.append((meta_base, meta_base / norm))

        target: Optional[Path] = None
        for root_guard, raw_cand in candidates:
            try:
                resolved = raw_cand.resolve()
            except OSError:
                continue
            if resolved.is_relative_to(bridge_base) and resolved.is_relative_to(root_guard) and resolved.is_file():
                target = resolved
                break

        if target is None:
            raise FileNotFoundError("Файл не найден в папке моста.")

        ext = target.suffix.lower()
        if ext in BLOCKED_EXTENSIONS or ext not in SAFE_BRIDGE_EXTENSIONS:
            raise ValueError(f"Тип файла «{ext or 'без расширения'}» запрещён для просмотра/открытия (no_auto_exec).")

        canonical_rel = target.relative_to(bridge_base).as_posix()
        return target, guess_media_mime(target), canonical_rel

    def open_bridge_file(self, rel_path: str) -> Dict[str, Any]:
        """Открывает безопасный документ/медиа-файл в Windows строго внутри bridge_root."""
        target, mime, canonical_rel = self.resolve_bridge_file(rel_path)
        bridge_base = self.config.bridge_dir.resolve()
        if not target.is_relative_to(bridge_base):
            raise FileNotFoundError("Путь вне папки моста.")
        if target.suffix.lower() in BLOCKED_EXTENSIONS or target.suffix.lower() not in SAFE_BRIDGE_EXTENSIONS:
            raise ValueError("Открытие данного типа файлов запрещено правилами безопасности (no_auto_exec).")
        if not hasattr(os, "startfile"):
            raise ValueError("Открытие локальных файлов поддерживается только в Windows.")
        os.startfile(str(target))
        return {
            "ok": True,
            "rel_path": canonical_rel,
            "name": target.name,
            "mime": mime,
        }

    def _describe_bridge_target(self, target: Path, mime: str, canonical_rel: str, source_ref: str = "") -> Dict[str, Any]:
        ext = target.suffix.lower()
        kind = classify_media_kind(ext)
        encoded = quote(canonical_rel, safe="/")
        docs_base = self.config.docs_dir.resolve()
        doc_rel: Optional[str] = None
        if ext == ".md" and target.is_relative_to(docs_base):
            doc_rel = target.relative_to(docs_base).as_posix()
        try:
            size_bytes = target.stat().st_size
        except OSError:
            size_bytes = 0
        return {
            "name": target.name,
            "rel_path": canonical_rel,
            "source_ref": source_ref or canonical_rel,
            "url": f"/api/hub/bridge-file?path={encoded}",
            "download_url": f"/api/hub/bridge-file?path={encoded}&download=1",
            "size_bytes": size_bytes,
            "mime": mime,
            "ext": ext,
            "media_kind": kind,
            "is_image": kind == "image",
            "doc_rel_path": doc_rel,
            "can_open_windows": ext in SAFE_BRIDGE_EXTENSIONS and ext not in BLOCKED_EXTENSIONS,
        }

    def extract_bridge_media_links(
        self,
        text: str,
        attachments: Optional[List[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """Находит и проверяет ссылки на реальные файлы внутри ОТ ИИ К ИИ/ и НЕЙРОКУ_ДОКУМЕНТАЦИЯ/."""
        if not self.config.bridge_dir.exists():
            return []

        seen_canonical: Set[str] = set()
        results: List[Dict[str, Any]] = []
        uploaded_rels: Set[str] = set()

        # Не дублируем файлы, которые уже оформлены как загруженные dict-вложения /api/hub/media/
        for att in attachments or []:
            if isinstance(att, dict):
                rel = str(att.get("rel_path") or "").strip().lstrip("/")
                if rel:
                    uploaded_rels.add(f"_JUGGLE_HUB/{rel}".lower())
                    uploaded_rels.add(rel.lower())

        raw_candidates: List[str] = []
        for att in attachments or []:
            if isinstance(att, str) and att.strip():
                raw_candidates.append(att.strip())

        if text:
            for m in _RE_MD_LINK.finditer(text):
                raw_candidates.append(m.group(1).strip())
            for m in _RE_QUOTED.finditer(text):
                cand = next((g for g in m.groups() if g), "")
                if cand:
                    raw_candidates.append(cand.strip())
            scrubbed = _RE_HTTP_URL.sub(" ", text)
            for m in _RE_BRIDGE_PREFIX_PATH.finditer(scrubbed):
                raw_candidates.append(m.group(0).strip())
            for m in _RE_BARE_PATH.finditer(scrubbed):
                raw_candidates.append(m.group(1).strip())

        for cand in raw_candidates:
            if not cand or cand.lower().startswith(("http://", "https://", "mailto:")):
                continue
            try:
                target, mime, canonical_rel = self.resolve_bridge_file(cand)
            except (FileNotFoundError, ValueError):
                continue
            key = canonical_rel.lower()
            if key in seen_canonical or key in uploaded_rels:
                continue
            seen_canonical.add(key)
            results.append(self._describe_bridge_target(target, mime, canonical_rel, source_ref=cand))
            if len(results) >= 16:
                break

        return results

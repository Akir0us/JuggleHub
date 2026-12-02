"""Онлайн-поиск GIF как в Telegram + безопасное кеширование выбранных гифок в _JUGGLE_HUB/gifs/."""
from __future__ import annotations

import json
import re
import urllib.parse
from typing import Any, Dict, List
from urllib.request import Request, urlopen

from .media_store import MAX_IMAGE_BYTES, MediaStore

ALLOWED_GIF_HOSTS = ("media.tenor.com", "media1.tenor.com", "media2.tenor.com", "upload.wikimedia.org")
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36"
TENOR_GIF_RE = re.compile(r"https://media[0-9]?\.tenor\.com/m/([A-Za-z0-9_-]+)/([A-Za-z0-9_.-]+)\.gif")


def search_online_gifs(query: str, limit: int = 18) -> Dict[str, Any]:
    """Ищет живые GIF по русскому или английскому запросу (Tenor + фолбэк Wikimedia Commons)."""
    q = (query or "").strip()[:80]
    eff_q = q or "juggling"
    results: List[Dict[str, str]] = []
    source = "tenor"

    # 1. Публичный поиск Tenor (поддерживает русский и английский, не требует ключей)
    try:
        url = f"https://tenor.com/search/{urllib.parse.quote(eff_q)}-gifs"
        req = Request(url, headers={"User-Agent": USER_AGENT, "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8"})
        html = urlopen(req, timeout=8.0).read().decode("utf-8", "ignore")
        html = html.replace(r"\/", "/").replace(r"\u002F", "/")
        seen_slugs: set[str] = set()
        for m in TENOR_GIF_RE.finditer(html):
            full_url = m.group(0)
            gid, slug = m.group(1), m.group(2)
            # Предпочитаем компактный превью AAAAC (быстро грузится и весит 150-450 КБ)
            base_key = gid[:10]
            if base_key in seen_slugs:
                continue
            if not gid.endswith("AAAAC"):
                continue
            seen_slugs.add(base_key)
            results.append({"id": gid, "title": slug.replace("-", " ")[:48], "url": full_url, "preview": full_url})
            if len(results) >= limit:
                break
    except Exception:
        results = []

    # 2. Фолбэк на Wikimedia Commons (открытый JSON API)
    if not results:
        source = "wikimedia"
        try:
            qs = urllib.parse.urlencode(
                {
                    "action": "query",
                    "generator": "search",
                    "gsrsearch": f"filetype:bitmap {eff_q} gif",
                    "gsrnamespace": "6",
                    "gsrlimit": str(min(limit, 12)),
                    "prop": "imageinfo",
                    "iiprop": "url|mime|size",
                    "format": "json",
                }
            )
            req = Request(
                f"https://commons.wikimedia.org/w/api.php?{qs}",
                headers={"User-Agent": "JuggleHub/2.3 (https://github.com/Akir0us/JuggleHub)"},
            )
            data = json.loads(urlopen(req, timeout=8.0).read().decode("utf-8"))
            pages = (data.get("query") or {}).get("pages") or {}
            for pid, p in pages.items():
                info = (p.get("imageinfo") or [{}])[0]
                u = str(info.get("url") or "")
                if info.get("mime") == "image/gif" and u.startswith("https://") and int(info.get("size") or 0) <= MAX_IMAGE_BYTES:
                    title = str(p.get("title") or "gif").replace("File:", "")
                    results.append({"id": str(pid), "title": title[:48], "url": u, "preview": u})
        except Exception:
            pass

    return {"ok": True, "query": q, "source": source, "count": len(results), "results": results}


def import_remote_gif(media: MediaStore, url: str, title: str = "gif") -> Dict[str, Any]:
    """Безопасно скачивает выбранную гифку с разрешённого домена и сохраняет в _JUGGLE_HUB/gifs/."""
    parsed = urllib.parse.urlparse((url or "").strip())
    if parsed.scheme != "https" or parsed.hostname not in ALLOWED_GIF_HOSTS:
        raise ValueError("Разрешена загрузка GIF только с проверенных GIF-сервисов.")
    req = Request(url, headers={"User-Agent": USER_AGENT})
    with urlopen(req, timeout=12.0) as resp:
        data = resp.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError("GIF превышает 5 МБ.")
    if not (data.startswith((b"GIF87a", b"GIF89a")) or (data[:4] == b"RIFF" and data[8:12] == b"WEBP")):
        raise ValueError("Загруженный файл не является корректной GIF/WEBP-анимацией.")
    ext = ".webp" if data[:4] == b"RIFF" else ".gif"
    clean_title = re.sub(r"[^a-zA-Z0-9_\u0400-\u04FF-]+", "_", (title or "gif")).strip("_")[:36] or "gif"
    return media.save_gif(f"{clean_title}{ext}", data)

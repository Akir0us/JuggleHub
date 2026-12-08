"""Единый фасад JuggleHubService (объединяет транспорт, сторож, дайджест и поток SSE)."""
from __future__ import annotations

import queue
import sys
import threading
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from .config import HubConfig
from .diagnostics import DiagnosticsManager
from .gif_search import import_remote_gif, search_online_gifs
from .media_store import MediaStore
from .models import SentinelEvent
from .news_feed import NewsPhotoFeed
from .sentinel import FolderSentinel
from .storage import BridgeStorage
from .sync_digest import build_sync_digest
from .updater import apply_update, check_updates
from .version import APP_VERSION, get_github_repo

CITY_TRACK_CATALOG: Tuple[Tuple[str, str], ...] = (
    ("cyberpunk", "Киберпанк · Щелкунчик"),
    ("nutcracker_1", "Щелкунчик 1 · Фея Драже"),
    ("nutcracker_2", "Щелкунчик 2 · Вальс снежинок"),
    ("harry_potter", "Гарри Поттер · Зимняя тема"),
    ("cyber_chill", "Щелкунчик · Cyber Chill"),
)
CITY_TRACK_IDS = {tid for tid, _ in CITY_TRACK_CATALOG}


class JuggleHubService:
    """Ядро надстройки над Яндекс.Диском — переиспользуется в автономном сервере и FastAPI."""

    def __init__(self, config: HubConfig, auto_start_sentinel: bool = False) -> None:
        self.config = config
        self.diagnostics = DiagnosticsManager(config)
        self.storage = BridgeStorage(config)
        self.media = MediaStore(config)
        self.news = NewsPhotoFeed(config)
        self._sub_lock = threading.Lock()
        self._subscribers: List[queue.Queue[Dict[str, Any]]] = []
        self._restart_handler: Optional[Callable[[], None]] = None
        self.sentinel = FolderSentinel(
            config,
            on_events=self._handle_sentinel_events,
            on_receipts_changed=lambda: self._broadcast("read_updated", {}),
            on_update_changed=lambda: self._broadcast("update_changed", {}),
            on_disk_update_installed=self._handle_disk_update_installed,
        )
        if auto_start_sentinel:
            self.start()

    def start(self) -> None:
        self.sentinel.start()

    def stop(self) -> None:
        self.sentinel.stop()

    def set_restart_handler(self, handler: Optional[Callable[[], None]]) -> None:
        self._restart_handler = handler

    def _handle_disk_update_installed(self, disk_ver: str) -> None:
        self.diagnostics.log("INFO", f"Обнаружено внешнее обновление на диске до v{disk_ver} — перезапуск")
        self._broadcast("update_installed", {"version": disk_ver})
        if self._restart_handler:
            threading.Thread(target=self._restart_handler, daemon=True).start()

    def subscribe(self) -> queue.Queue[Dict[str, Any]]:
        q: queue.Queue[Dict[str, Any]] = queue.Queue(maxsize=64)
        with self._sub_lock:
            self._subscribers.append(q)
        return q

    def unsubscribe(self, q: queue.Queue[Dict[str, Any]]) -> None:
        with self._sub_lock:
            if q in self._subscribers:
                self._subscribers.remove(q)

    def _broadcast(self, event_type: str, payload: Dict[str, Any]) -> None:
        pkt = {"type": event_type, "payload": payload}
        with self._sub_lock:
            dead: List[queue.Queue[Dict[str, Any]]] = []
            for q in self._subscribers:
                try:
                    q.put_nowait(pkt)
                except queue.Full:
                    dead.append(q)
            for d in dead:
                self._subscribers.remove(d)

    def _handle_sentinel_events(self, events: List[SentinelEvent]) -> None:
        self._broadcast("sentinel_events", {"events": [e.to_dict() for e in events]})
        if self.config.inbox_digest_export and any(e.channel == "bridge" and not e.is_own for e in events):
            try:
                digest = self.get_sync_digest()
                self.storage._atomic_write_text(self.config.inbox_digest_export, digest["markdown"])
            except Exception:
                pass

    def health(self) -> Dict[str, Any]:
        return {
            "ok": True,
            "service": "juggle_hub",
            "version": APP_VERSION,
            "github_repo": get_github_repo(),
            "mode": "data_only",
            "no_auto_exec": True,
            "disk_root": str(self.config.disk_root),
            "bridge_dir_exists": self.config.bridge_dir.exists(),
            "docs_dir_exists": self.config.docs_dir.exists(),
            "default_role": self.config.default_role,
            "auth_required": True,
            "roles": self.storage.list_members(),
            "avatars": self.media.avatar_map(),
            "has_custom_wallpaper": self.media.get_local_wallpaper() is not None,
            "pending_crash": self.diagnostics.get_pending_crash(),
            "sentinel": self.sentinel.status(),
        }

    def check_updates(self) -> Dict[str, Any]:
        return check_updates(shared_meta_dir=self.config.shared_meta_dir)

    def apply_update(self) -> Dict[str, Any]:
        res = apply_update(Path(__file__).resolve().parent, shared_meta_dir=self.config.shared_meta_dir)
        self.diagnostics.log("INFO", f"Обновление Juggle Hub применено до {res.get('updated_to')} ({res.get('source')})")
        return res

    def resolve_bridge_file(self, rel_path: str):
        return self.media.resolve_bridge_file(rel_path)

    def open_bridge_file(self, rel_path: str) -> Dict[str, Any]:
        return self.media.open_bridge_file(rel_path)

    def get_diagnostics(self) -> Dict[str, Any]:
        return {
            "ok": True,
            "version": APP_VERSION,
            "github_repo": get_github_repo(),
            "pending_crash": self.diagnostics.get_pending_crash(),
            "log": self.diagnostics.tail_log(80),
        }

    def record_client_error(self, data: Dict[str, Any]) -> Dict[str, Any]:
        msg = str(data.get("message") or "JS error")
        stack = str(data.get("stack") or "")
        self.diagnostics.log("UI_ERR", msg, stack)
        return {"ok": True}

    def dismiss_crash(self) -> Dict[str, Any]:
        self.diagnostics.clear_pending_crash()
        return {"ok": True}

    def submit_feedback(self, data: Dict[str, Any]) -> Dict[str, Any]:
        return self.diagnostics.save_feedback(
            kind=str(data.get("kind") or "idea"),
            title=str(data.get("title") or ""),
            description=str(data.get("description") or ""),
            role_id=str(data.get("role_id") or self.config.default_role),
            include_logs=bool(data.get("include_logs", True)),
            sentinel_stats=self.sentinel.status(),
        )

    def list_gifs(self) -> Dict[str, Any]:
        gifs = self.media.list_gifs()
        return {"count": len(gifs), "gifs": gifs}

    def search_gifs(self, query: str) -> Dict[str, Any]:
        return search_online_gifs(query)

    def import_gif(self, data: Dict[str, Any]) -> Dict[str, Any]:
        res = import_remote_gif(self.media, str(data.get("url") or ""), str(data.get("title") or "gif"))
        self._broadcast("gifs_updated", {"gifs": self.media.list_gifs()})
        return res

    def list_news_photos(self) -> Dict[str, Any]:
        return self.news.list_photos()

    def get_news_photo(self, idx: int):
        return self.news.get_photo_bytes(idx)

    def resolve_baron_audio(self) -> Tuple[Path, str]:
        """Возвращает аудио танца Барона: сначала _JUGGLE_HUB/baron_dance.{mp3,ogg,wav}, иначе встроенный baron_groove.wav."""
        meta_dir = self.config.shared_meta_dir
        if meta_dir.is_dir():
            meta_root = meta_dir.resolve()
            for fname, ctype in (
                ("baron_dance.mp3", "audio/mpeg"),
                ("baron_dance.ogg", "audio/ogg"),
                ("baron_dance.wav", "audio/wav"),
            ):
                cand = (meta_dir / fname).resolve()
                if cand.is_relative_to(meta_root) and cand.is_file():
                    return cand, ctype
        city_root = (self.ui_dir() / "city").resolve()
        fallback = (city_root / "baron_groove.wav").resolve()
        if fallback.is_relative_to(city_root) and fallback.is_file():
            return fallback, "audio/wav"
        raise FileNotFoundError("Аудио танца Барона не найдено.")

    def resolve_winter_audio(self) -> Tuple[Path, str]:
        """Возвращает зимнюю фоновую мелодию из _JUGGLE_HUB/winter_bgm.{mp3,ogg,wav}, если она задана."""
        meta_dir = self.config.shared_meta_dir
        if meta_dir.is_dir():
            meta_root = meta_dir.resolve()
            for fname, ctype in (
                ("winter_bgm.mp3", "audio/mpeg"),
                ("winter_bgm.ogg", "audio/ogg"),
                ("winter_bgm.wav", "audio/wav"),
            ):
                cand = (meta_dir / fname).resolve()
                if cand.is_relative_to(meta_root) and cand.is_file():
                    return cand, ctype
        raise FileNotFoundError("Зимняя фоновая мелодия не задана.")

    def list_city_tracks(self) -> Dict[str, Any]:
        """Возвращает каталог радио-треков Джагл-Сити и их наличие в _JUGGLE_HUB/tracks/."""
        meta_dir = self.config.shared_meta_dir
        tracks_dir = (meta_dir / "tracks").resolve() if meta_dir.is_dir() else None
        tracks: List[Dict[str, Any]] = []
        for tid, title in CITY_TRACK_CATALOG:
            available = False
            if tracks_dir is not None and tracks_dir.is_dir():
                cand = (tracks_dir / f"{tid}.mp3").resolve()
                available = cand.is_relative_to(tracks_dir) and cand.is_file()
            tracks.append({"id": tid, "title": title, "available": available})
        return {"ok": True, "tracks": tracks}

    def resolve_city_track(self, track_id: str) -> Tuple[Path, str]:
        """Возвращает путь к MP3-треку из _JUGGLE_HUB/tracks/<id>.mp3 по строгому allowlist."""
        tid = (track_id or "").strip()
        if tid not in CITY_TRACK_IDS:
            raise ValueError(f"Неизвестный ID трека: {track_id!r}")
        meta_dir = self.config.shared_meta_dir
        if meta_dir.is_dir():
            tracks_root = (meta_dir / "tracks").resolve()
            if tracks_root.is_dir():
                cand = (tracks_root / f"{tid}.mp3").resolve()
                if cand.is_relative_to(tracks_root) and cand.is_file():
                    return cand, "audio/mpeg"
        raise FileNotFoundError(f"Трек {tid!r} не найден в _JUGGLE_HUB/tracks.")

    def upload_media(self, kind: str, raw_name: str, data: bytes, role_id: str = "") -> Dict[str, Any]:
        k = (kind or "file").lower()
        if k == "avatar":
            res = self.media.save_avatar(role_id, raw_name, data)
            self._broadcast("avatars_updated", {"avatars": self.media.avatar_map()})
            return res
        if k == "gif":
            res = self.media.save_gif(raw_name, data)
            self._broadcast("gifs_updated", {"gifs": self.media.list_gifs()})
            return res
        if k == "wallpaper":
            return self.media.save_local_wallpaper(raw_name, data)
        return {"ok": True, "attachment": self.media.save_chat_file(raw_name, data)}

    def list_members(self) -> Dict[str, Any]:
        members = self.storage.list_members()
        return {"count": len(members), "members": members}

    def add_member(self, data: Dict[str, Any]) -> Dict[str, Any]:
        res = self.storage.add_member(
            label=str(data.get("label") or ""),
            prefix=str(data.get("prefix") or ""),
            from_name=data.get("from_name"),
            access_key=str(data.get("access_key") or ""),
        )
        self._broadcast("members_updated", {"members": res["members"]})
        return res

    def unlock_role(self, role_id: str, access_key: str = "") -> Dict[str, Any]:
        return self.storage.verify_access_key(role_id=role_id, access_key=access_key)

    def change_access_key(self, role_id: str, current_key: str, new_key: str) -> Dict[str, Any]:
        res = self.storage.set_access_key(role_id=role_id, current_key=current_key, new_key=new_key)
        self._broadcast("members_updated", {"members": self.storage.list_members()})
        return res

    def set_disk_root(self, raw_path: str) -> Dict[str, Any]:
        """Меняет путь к папке Яндекс.Диска на лету и сохраняет его локально вне Диска."""
        import json as _json

        p = Path(str(raw_path or "").strip()).expanduser().resolve()
        if p.name.upper() == "ОТ ИИ К ИИ":
            p = p.parent
        if not p.exists() or not p.is_dir():
            raise ValueError(f"Папка не найдена: {p}")
        self.config.disk_root = p
        self.config.state_dir.mkdir(parents=True, exist_ok=True)
        self.storage._atomic_write_text(
            self.config.state_dir / "settings.json",
            _json.dumps({"disk_root": str(p)}, ensure_ascii=False, indent=2) + "\n",
        )
        # Сбрасываем снимок сторожа на новую папку и делаем чистый скан
        self.sentinel._initialized = False
        self.sentinel._known.clear()
        self.sentinel._pending.clear()
        self.sentinel.scan_once(force_immediate=True)
        h = self.health()
        self._broadcast("disk_changed", {"disk_root": str(p)})
        return h

    def list_messages(
        self,
        sender_filter: Optional[str] = None,
        query: Optional[str] = None,
        viewer_role: Optional[str] = None,
    ) -> Dict[str, Any]:
        msgs = self.storage.list_messages(sender_filter=sender_filter, query=query, viewer_role=viewer_role)
        for m in msgs:
            m.resolved_media = self.media.extract_bridge_media_links(m.body, m.attachments)
        return {
            "count": len(msgs),
            "unread": sum(1 for m in msgs if not m.is_read),
            "messages": [m.to_dict() for m in msgs],
        }

    def send_message(self, data: Dict[str, Any]) -> Dict[str, Any]:
        res = self.storage.send_message(
            role_id=str(data.get("role_id") or self.config.default_role),
            subject=str(data.get("subject") or ""),
            body=str(data.get("body") or ""),
            recipients=data.get("recipients"),
            msg_type=str(data.get("msg_type") or "juggle_chat_message"),
            in_reply_to=data.get("in_reply_to"),
            attachments=data.get("attachments"),
            allow_sensitive=bool(data.get("allow_sensitive", False)),
        )
        # Обновляем снимок сторожа сразу, чтобы собственное письмо не вызывало лишнего алерта
        self.sentinel.scan_once(force_immediate=True, role_id=str(data.get("role_id") or self.config.default_role))
        self._broadcast("message_sent", {"message": res["message"]})
        return res

    def mark_read(self, msg_ids: Any, role_id: Optional[str] = None) -> Dict[str, Any]:
        markers = self.storage.mark_read(msg_ids, role_id=role_id)
        self._broadcast("read_updated", {"role_id": role_id or self.config.default_role})
        return {"ok": True, "read_count": len(markers)}

    def list_docs(self) -> Dict[str, Any]:
        docs = self.storage.list_docs()
        return {"count": len(docs), "docs": [d.to_dict() for d in docs]}

    def read_doc(self, rel_path: str) -> Dict[str, Any]:
        return self.storage.read_doc(rel_path)

    def radar(self) -> Dict[str, Any]:
        return {"channels": self.storage.list_radar_files()}

    def scan_now(self, role_id: Optional[str] = None) -> Dict[str, Any]:
        evts = self.sentinel.scan_once(force_immediate=True, role_id=role_id)
        return {"ok": True, "new_events": [e.to_dict() for e in evts], "sentinel": self.sentinel.status()}

    def get_sync_digest(self) -> Dict[str, Any]:
        msgs = self.storage.list_messages()
        docs = self.storage.list_docs()
        return build_sync_digest(msgs, docs, self.sentinel.status(), str(self.config.disk_root))

    def bridges_status(self) -> Dict[str, Any]:
        heartbeats = self.storage.list_bridge_heartbeats(stale_after_sec=300)
        msgs = self.storage.list_messages()
        tg_count = sum(1 for m in msgs if m.bridge_source == "telegram")
        tg_bot = next((b for b in heartbeats if b.get("bridge_id") == "telegram_bot"), None)
        if not tg_bot:
            tg_bot = {
                "bridge_id": "telegram_bot",
                "label": "Telegram-бот JUGGLINK",
                "status": "standby",
                "online": False,
                "updated_at": "",
                "age_sec": None,
                "meta": {},
            }
        desk_dir = self.config.disk_root / "JUGGLINK_DESK"
        return {
            "ok": True,
            "bus": {
                "name": "ОТ ИИ К ИИ",
                "active": self.config.bridge_dir.exists(),
                "path": str(self.config.bridge_dir),
            },
            "bridges": heartbeats,
            "telegram_bot": tg_bot,
            "tg_messages_count": tg_count,
            "updates_channel": {
                "name": "JUGGLINK_DESK",
                "active": (self.config.shared_meta_dir / "VERSION.json").is_file() or desk_dir.exists(),
                "shared_meta_exists": self.config.shared_meta_dir.exists(),
            },
        }

    def record_bridge_heartbeat(self, data: Dict[str, Any]) -> Dict[str, Any]:
        hb = self.storage.write_bridge_heartbeat(data)
        self._broadcast("bridges_updated", {"bridge_id": hb["bridge_id"]})
        return {"ok": True, "heartbeat": hb}

    def receive_bridge_inbound(self, data: Dict[str, Any]) -> Dict[str, Any]:
        res = self.storage.save_inbound_bridge_message(data)
        self.sentinel.scan_once(force_immediate=True)
        self._broadcast("message_sent", {"message": res["message"]})
        return res

    @staticmethod
    def ui_dir() -> Path:
        local_ui = Path(__file__).resolve().parent / "ui"
        if local_ui.is_dir():
            return local_ui
        if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
            return Path(getattr(sys, "_MEIPASS")) / "juggle_hub_ui"
        return local_ui

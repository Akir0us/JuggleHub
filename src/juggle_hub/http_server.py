"""Автономный HTTP-сервер Juggle Hub (только stdlib Python, 127.0.0.1 + SSE)."""
from __future__ import annotations

import json
import mimetypes
import queue
import re
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, Optional, Tuple
from urllib.parse import parse_qs, quote, unquote, urlparse

from .media_store import MAX_UPLOAD_BYTES, is_inline_media_mime
from .service import JuggleHubService

_RE_RANGE = re.compile(r"bytes=(\d*)-(\d*)", re.I)


def _content_disposition_attachment(filename: str) -> str:
    ascii_fallback = re.sub(r"[^A-Za-z0-9._-]+", "_", filename).strip("._") or "file"
    utf8_name = quote(filename, safe="")
    return f"attachment; filename=\"{ascii_fallback}\"; filename*=UTF-8''{utf8_name}"

STATIC_FILES = {
    "/": "index.html",
    "/hub": "index.html",
    "/hub/": "index.html",
    "/hub/hub.css": "hub.css",
    "/hub/hub.js": "hub.js",
    "/hub/city3d.js": "city3d.js",
    "/hub/juggle_logo.png": "juggle_logo.png",
    "/hub/juggle_wallpaper.svg": "juggle_wallpaper.svg",
    "/hub/icq_uhoh.wav": "icq_uhoh.wav",
    "/index.html": "index.html",
    "/hub.css": "hub.css",
    "/hub.js": "hub.js",
    "/city3d.js": "city3d.js",
    "/juggle_logo.png": "juggle_logo.png",
    "/juggle_wallpaper.svg": "juggle_wallpaper.svg",
    "/icq_uhoh.wav": "icq_uhoh.wav",
    "/favicon.ico": "juggle_logo.png",
}


def make_handler(service: JuggleHubService):
    ui_dir = service.ui_dir()

    class HubRequestHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:
            # Тихий лог в консоли без шума на каждый опрос
            return

        def _send_json(self, code: int, payload: Dict[str, Any]) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def _send_static(self, filename: str) -> None:
            target = (ui_dir / filename).resolve()
            if not target.is_relative_to(ui_dir.resolve()) or not target.is_file():
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "UI asset not found"})
                return
            data = target.read_bytes()
            if target.suffix.lower() == ".svg":
                ctype = "image/svg+xml"
            elif target.suffix.lower() == ".wav":
                ctype = "audio/wav"
            else:
                ctype, _ = mimetypes.guess_type(target.name)
            if not ctype:
                ctype = "application/octet-stream"
            if ctype.startswith("text/") or ctype == "application/javascript":
                ctype = f"{ctype}; charset=utf-8"
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass

        def _send_file(
            self,
            path_obj,
            ctype: str,
            download_name: Optional[str] = None,
            force_download: bool = False,
        ) -> None:
            total = path_obj.stat().st_size
            range_hdr = (self.headers.get("Range") or "").strip()
            start, end, status = 0, max(0, total - 1), HTTPStatus.OK

            if range_hdr and total > 0:
                m = _RE_RANGE.match(range_hdr)
                if m:
                    s_raw, e_raw = m.group(1), m.group(2)
                    if s_raw == "" and e_raw != "":
                        suffix = int(e_raw)
                        start = max(0, total - suffix)
                        end = total - 1
                    else:
                        start = int(s_raw) if s_raw else 0
                        end = int(e_raw) if e_raw else total - 1
                    if start >= total or start > end:
                        self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                        self.send_header("Content-Range", f"bytes */{total}")
                        self.send_header("Content-Length", "0")
                        self.end_headers()
                        return
                    end = min(end, total - 1)
                    status = HTTPStatus.PARTIAL_CONTENT

            length = (end - start + 1) if total > 0 else 0
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(length))
            self.send_header("Accept-Ranges", "bytes")
            if status == HTTPStatus.PARTIAL_CONTENT:
                self.send_header("Content-Range", f"bytes {start}-{end}/{total}")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("X-Content-Type-Options", "nosniff")
            if download_name and (force_download or not is_inline_media_mime(ctype)):
                self.send_header("Content-Disposition", _content_disposition_attachment(download_name))
            self.end_headers()
            if length <= 0:
                return
            try:
                with path_obj.open("rb") as fh:
                    fh.seek(start)
                    remaining = length
                    while remaining > 0:
                        chunk = fh.read(min(65536, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass

        def _is_origin_allowed(self) -> bool:
            origin = (self.headers.get("Origin") or "").strip().lower()
            if not origin:
                return True
            return (
                origin.startswith("http://127.0.0.1")
                or origin.startswith("http://localhost")
                or origin.startswith("https://127.0.0.1")
                or origin.startswith("https://localhost")
            )

        def _read_json_body(self) -> Dict[str, Any]:
            length = int(self.headers.get("Content-Length") or "0")
            if length <= 0 or length > 2_000_000:
                return {}
            raw = self.rfile.read(length)
            return json.loads(raw.decode("utf-8"))

        def _handle_sse(self) -> None:
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.end_headers()
            q = service.subscribe()
            try:
                hello = json.dumps({"ok": True, "sentinel": service.sentinel.status()}, ensure_ascii=False)
                self.wfile.write(f"event: hello\ndata: {hello}\n\n".encode("utf-8"))
                self.wfile.flush()
                while True:
                    try:
                        pkt = q.get(timeout=15.0)
                        etype = pkt.get("type", "message")
                        data = json.dumps(pkt.get("payload", {}), ensure_ascii=False)
                        self.wfile.write(f"event: {etype}\ndata: {data}\n\n".encode("utf-8"))
                        self.wfile.flush()
                    except queue.Empty:
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                pass
            finally:
                service.unsubscribe(q)

        def do_GET(self) -> None:
            parsed = urlparse(self.path)
            path = parsed.path
            qs = parse_qs(parsed.query)

            if path in STATIC_FILES:
                self._send_static(STATIC_FILES[path])
                return
            for pref in ("/city/", "/vendor/", "/hub/city/", "/hub/vendor/"):
                if path.startswith(pref):
                    sub = path[len("/hub/"):] if path.startswith("/hub/") else path[1:]
                    self._send_static(sub)
                    return

            try:
                if path == "/api/hub/health":
                    self._send_json(HTTPStatus.OK, service.health())
                elif path == "/api/hub/members":
                    self._send_json(HTTPStatus.OK, service.list_members())
                elif path == "/api/hub/messages":
                    sender = (qs.get("sender") or [None])[0]
                    q = (qs.get("q") or [None])[0]
                    role = (qs.get("role") or [None])[0]
                    self._send_json(
                        HTTPStatus.OK,
                        service.list_messages(sender_filter=sender, query=q, viewer_role=role),
                    )
                elif path == "/api/hub/docs":
                    self._send_json(HTTPStatus.OK, service.list_docs())
                elif path == "/api/hub/docs/content":
                    rel = (qs.get("path") or [""])[0]
                    self._send_json(HTTPStatus.OK, service.read_doc(rel))
                elif path == "/api/hub/radar":
                    self._send_json(HTTPStatus.OK, service.radar())
                elif path == "/api/hub/sentinel":
                    self._send_json(HTTPStatus.OK, service.sentinel.status())
                elif path == "/api/hub/sync-digest":
                    self._send_json(HTTPStatus.OK, service.get_sync_digest())
                elif path == "/api/hub/updates/check":
                    self._send_json(HTTPStatus.OK, service.check_updates())
                elif path == "/api/hub/diagnostics":
                    self._send_json(HTTPStatus.OK, service.get_diagnostics())
                elif path == "/api/hub/gifs":
                    self._send_json(HTTPStatus.OK, service.list_gifs())
                elif path == "/api/hub/gifs/search":
                    q = (qs.get("q") or [""])[0]
                    self._send_json(HTTPStatus.OK, service.search_gifs(q))
                elif path == "/api/hub/news/photos":
                    self._send_json(HTTPStatus.OK, service.list_news_photos())
                elif path.startswith("/api/hub/news/photo/"):
                    idx = int(path[len("/api/hub/news/photo/"):])
                    raw_img, ctype = service.get_news_photo(idx)
                    self.send_response(HTTPStatus.OK)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Content-Length", str(len(raw_img)))
                    self.send_header("Cache-Control", "public, max-age=300")
                    self.end_headers()
                    try:
                        self.wfile.write(raw_img)
                    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                        pass
                elif path == "/api/hub/wallpaper":
                    wp = service.media.get_local_wallpaper()
                    if not wp:
                        self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Обои не заданы"})
                    else:
                        ct, _ = mimetypes.guess_type(wp.name)
                        self._send_file(wp, ct or "image/jpeg")
                elif path == "/api/hub/bridge-file":
                    rel = (qs.get("path") or [""])[0]
                    force_dl = (qs.get("download") or ["0"])[0] in {"1", "true", "yes"}
                    fpath, ct, _ = service.resolve_bridge_file(rel)
                    self._send_file(fpath, ct, download_name=fpath.name, force_download=force_dl)
                elif path.startswith("/api/hub/media/"):
                    rel = unquote(path[len("/api/hub/media/"):])
                    force_dl = (qs.get("download") or ["0"])[0] in {"1", "true", "yes"}
                    fpath, ct = service.media.resolve_shared_media(rel)
                    self._send_file(fpath, ct, download_name=fpath.name, force_download=force_dl)
                elif path == "/api/hub/events":
                    self._handle_sse()
                else:
                    self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})
            except FileNotFoundError as exc:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": str(exc)})
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})

        def do_POST(self) -> None:
            if not self._is_origin_allowed():
                self._send_json(HTTPStatus.FORBIDDEN, {"ok": False, "error": "Forbidden cross-origin request"})
                return
            parsed = urlparse(self.path)
            path = parsed.path
            qs = parse_qs(parsed.query)
            try:
                if path == "/api/hub/upload":
                    length = int(self.headers.get("Content-Length") or "0")
                    if length <= 0 or length > MAX_UPLOAD_BYTES + 1024:
                        raise ValueError("Размер файла должен быть от 1 Б до 25 МБ.")
                    raw = self.rfile.read(length)
                    kind = (qs.get("kind") or ["file"])[0]
                    name = unquote((qs.get("name") or ["file.bin"])[0])
                    role_id = (qs.get("role_id") or [""])[0]
                    res = service.upload_media(kind, name, raw, role_id=role_id)
                    self._send_json(HTTPStatus.CREATED, res)
                    return
                body = self._read_json_body()
                if path == "/api/hub/messages":
                    res = service.send_message(body)
                    self._send_json(HTTPStatus.CREATED, res)
                elif path == "/api/hub/members":
                    res = service.add_member(body)
                    self._send_json(HTTPStatus.CREATED, res)
                elif path == "/api/hub/messages/read":
                    ids = body.get("ids")
                    msg_id = str(body.get("id") or "").strip()
                    role_id = str(body.get("role_id") or "").strip() or None
                    target_ids = ids if isinstance(ids, list) and ids else ([msg_id] if msg_id else [])
                    if not target_ids:
                        raise ValueError("Не указан id или список ids писем.")
                    self._send_json(HTTPStatus.OK, service.mark_read(target_ids, role_id=role_id))
                elif path == "/api/hub/sentinel/scan":
                    role_id = body.get("role_id")
                    self._send_json(HTTPStatus.OK, service.scan_now(role_id=role_id))
                elif path == "/api/hub/settings/disk-root":
                    res = service.set_disk_root(str(body.get("disk_root") or ""))
                    self._send_json(HTTPStatus.OK, res)
                elif path == "/api/hub/bridge-file/open":
                    rel = str(body.get("path") or "")
                    self._send_json(HTTPStatus.OK, service.open_bridge_file(rel))
                elif path == "/api/hub/updates/apply":
                    self._send_json(HTTPStatus.OK, service.apply_update())
                elif path == "/api/hub/feedback":
                    self._send_json(HTTPStatus.CREATED, service.submit_feedback(body))
                elif path == "/api/hub/gifs/import":
                    self._send_json(HTTPStatus.CREATED, service.import_gif(body))
                elif path == "/api/hub/diagnostics/client-error":
                    self._send_json(HTTPStatus.OK, service.record_client_error(body))
                elif path == "/api/hub/diagnostics/dismiss-crash":
                    self._send_json(HTTPStatus.OK, service.dismiss_crash())
                else:
                    self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Not found"})
            except FileNotFoundError as exc:
                self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": str(exc)})
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            except Exception as exc:
                service.diagnostics.log("HTTP_ERR", f"POST {path}: {exc}")
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"ok": False, "error": str(exc)})

    return HubRequestHandler


def create_http_server(service: JuggleHubService) -> Tuple[ThreadingHTTPServer, str]:
    """Создаёт локальный ThreadingHTTPServer на 127.0.0.1 и возвращает (server, url)."""
    handler = make_handler(service)
    server = ThreadingHTTPServer((service.config.host, service.config.port), handler)
    server.daemon_threads = True
    host, port = server.server_address[:2]
    return server, f"http://{host}:{port}/"

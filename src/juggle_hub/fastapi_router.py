"""FastAPI-адаптер для бесшовной встройки Juggle Hub в основной сервер Jagli_Lab."""
from __future__ import annotations

import asyncio
import json
import queue
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from .media_store import MAX_UPLOAD_BYTES, is_inline_media_mime
from .service import JuggleHubService
from .version import APP_VERSION


class SendMessagePayload(BaseModel):
    role_id: str = Field(default="member", max_length=32)
    subject: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=20000)
    recipients: Optional[List[str]] = None
    msg_type: str = Field(default="juggle_chat_message", max_length=64)
    in_reply_to: Optional[List[str]] = None
    attachments: Optional[List[Any]] = None
    allow_sensitive: bool = False


class MarkReadPayload(BaseModel):
    id: Optional[str] = Field(default=None, max_length=160)
    ids: Optional[List[str]] = None
    role_id: Optional[str] = Field(default=None, max_length=32)


class ScanPayload(BaseModel):
    role_id: Optional[str] = None


class AddMemberPayload(BaseModel):
    label: str = Field(..., min_length=2, max_length=80)
    prefix: str = Field(..., min_length=2, max_length=12)
    from_name: Optional[str] = Field(default=None, max_length=100)
    access_key: str = Field(default="", max_length=64)


class UnlockRolePayload(BaseModel):
    role_id: str = Field(..., min_length=1, max_length=32)
    access_key: str = Field(default="", max_length=64)


class ChangeAccessKeyPayload(BaseModel):
    role_id: str = Field(..., min_length=1, max_length=32)
    current_key: str = Field(default="", max_length=64)
    new_key: str = Field(..., min_length=2, max_length=64)


class DiskRootPayload(BaseModel):
    disk_root: str = Field(..., min_length=2, max_length=500)


class BridgeFileOpenPayload(BaseModel):
    path: str = Field(..., min_length=1, max_length=500)


def build_juggle_hub_router(service: JuggleHubService) -> APIRouter:
    """Возвращает готовый APIRouter, который подключается через app.include_router(...)."""
    router = APIRouter(tags=["juggle_hub"])
    ui_dir = service.ui_dir()

    @router.get("/hub")
    def hub_redirect() -> RedirectResponse:
        return RedirectResponse(url="/hub/", status_code=307)

    @router.get("/hub/")
    def hub_index() -> FileResponse:
        return FileResponse(ui_dir / "index.html")

    @router.get("/hub/hub.css")
    def hub_css() -> FileResponse:
        return FileResponse(ui_dir / "hub.css", media_type="text/css; charset=utf-8")

    @router.get("/hub/hub.js")
    def hub_js() -> FileResponse:
        return FileResponse(ui_dir / "hub.js", media_type="application/javascript; charset=utf-8")

    @router.get("/hub/city3d.js")
    def hub_city3d_js() -> FileResponse:
        return FileResponse(ui_dir / "city3d.js", media_type="application/javascript; charset=utf-8")

    @router.get("/hub/city_audio.js")
    def hub_city_audio_js() -> FileResponse:
        return FileResponse(ui_dir / "city_audio.js", media_type="application/javascript; charset=utf-8")

    @router.get("/hub/city/{fname}")
    def hub_city_asset(fname: str) -> FileResponse:
        target = (ui_dir / "city" / fname).resolve()
        if not target.is_relative_to((ui_dir / "city").resolve()) or not target.is_file():
            raise HTTPException(status_code=404, detail="City asset not found")
        return FileResponse(target)

    @router.get("/hub/vendor/{fname}")
    def hub_vendor_asset(fname: str) -> FileResponse:
        target = (ui_dir / "vendor" / fname).resolve()
        if not target.is_relative_to((ui_dir / "vendor").resolve()) or not target.is_file():
            raise HTTPException(status_code=404, detail="Vendor asset not found")
        return FileResponse(target)

    @router.get("/hub/school/{fname}")
    def hub_school_asset(fname: str) -> FileResponse:
        target = (ui_dir / "school" / fname).resolve()
        if not target.is_relative_to((ui_dir / "school").resolve()) or not target.is_file():
            raise HTTPException(status_code=404, detail="School asset not found")
        return FileResponse(target)

    @router.get("/hub/lab/{fname:path}")
    def hub_lab_asset(fname: str) -> FileResponse:
        target = (ui_dir / "lab" / fname).resolve()
        if not target.is_relative_to((ui_dir / "lab").resolve()) or not target.is_file():
            raise HTTPException(status_code=404, detail="Lab asset not found")
        return FileResponse(target)

    @router.get("/hub/juggle_logo.png")
    def hub_logo() -> FileResponse:
        return FileResponse(ui_dir / "juggle_logo.png", media_type="image/png")

    @router.get("/hub/juggle_wallpaper.svg")
    def hub_wallpaper_svg() -> FileResponse:
        return FileResponse(ui_dir / "juggle_wallpaper.svg", media_type="image/svg+xml")

    @router.get("/hub/icq_uhoh.wav")
    def hub_icq_sound() -> FileResponse:
        return FileResponse(ui_dir / "icq_uhoh.wav", media_type="audio/wav")

    @router.get("/hub/file_ping.wav")
    def hub_file_ping_sound() -> FileResponse:
        return FileResponse(ui_dir / "file_ping.wav", media_type="audio/wav")

    @router.get("/api/hub/health")
    def hub_health() -> Dict[str, Any]:
        return service.health()

    @router.get("/api/hub/members")
    def hub_members() -> Dict[str, Any]:
        return service.list_members()

    @router.post("/api/hub/members", status_code=201)
    def hub_add_member(payload: AddMemberPayload) -> Dict[str, Any]:
        try:
            return service.add_member(payload.model_dump())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.post("/api/hub/auth/unlock")
    def hub_auth_unlock(payload: UnlockRolePayload) -> JSONResponse:
        try:
            res = service.unlock_role(role_id=payload.role_id, access_key=payload.access_key)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        status_code = 200 if res.get("ok") else 403
        return JSONResponse(status_code=status_code, content=res)

    @router.post("/api/hub/auth/change-key")
    def hub_auth_change_key(payload: ChangeAccessKeyPayload) -> Dict[str, Any]:
        try:
            return service.change_access_key(
                role_id=payload.role_id,
                current_key=payload.current_key,
                new_key=payload.new_key,
            )
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/api/hub/messages")
    def hub_messages(
        sender: Optional[str] = Query(default=None),
        q: Optional[str] = Query(default=None),
        role: Optional[str] = Query(default=None),
    ) -> Dict[str, Any]:
        return service.list_messages(sender_filter=sender, query=q, viewer_role=role)

    @router.post("/api/hub/messages", status_code=201)
    def hub_send(payload: SendMessagePayload) -> Dict[str, Any]:
        try:
            return service.send_message(payload.model_dump())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.post("/api/hub/messages/read")
    def hub_mark_read(payload: MarkReadPayload) -> Dict[str, Any]:
        target_ids = payload.ids if payload.ids else ([payload.id] if payload.id else [])
        if not target_ids:
            raise HTTPException(status_code=400, detail="Не указан id или список ids писем.")
        return service.mark_read(target_ids, role_id=payload.role_id)

    @router.get("/api/hub/docs")
    def hub_docs() -> Dict[str, Any]:
        return service.list_docs()

    @router.get("/api/hub/docs/content")
    def hub_doc_content(path: str = Query(...)) -> Dict[str, Any]:
        try:
            return service.read_doc(path)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @router.get("/api/hub/radar")
    def hub_radar() -> Dict[str, Any]:
        return service.radar()

    @router.get("/api/hub/sentinel")
    def hub_sentinel() -> Dict[str, Any]:
        return service.sentinel.status()

    @router.post("/api/hub/sentinel/scan")
    def hub_scan(payload: Optional[ScanPayload] = None) -> Dict[str, Any]:
        return service.scan_now(role_id=payload.role_id if payload else None)

    @router.post("/api/hub/settings/disk-root")
    def hub_set_disk_root(payload: DiskRootPayload) -> Dict[str, Any]:
        try:
            return service.set_disk_root(payload.disk_root)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/api/hub/sync-digest")
    def hub_sync_digest() -> Dict[str, Any]:
        return service.get_sync_digest()

    @router.get("/api/hub/updates/check")
    def hub_updates_check() -> Dict[str, Any]:
        return service.check_updates()

    @router.post("/api/hub/updates/apply")
    def hub_updates_apply() -> Dict[str, Any]:
        try:
            return service.apply_update()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/api/hub/diagnostics")
    def hub_diagnostics() -> Dict[str, Any]:
        return service.get_diagnostics()

    @router.post("/api/hub/diagnostics/client-error")
    async def hub_client_error(request: Request) -> Dict[str, Any]:
        return service.record_client_error(await request.json())

    @router.post("/api/hub/diagnostics/dismiss-crash")
    def hub_dismiss_crash() -> Dict[str, Any]:
        return service.dismiss_crash()

    @router.get("/api/hub/bridges/status")
    def hub_bridges_status() -> Dict[str, Any]:
        return service.bridges_status()

    @router.post("/api/hub/bridges/heartbeat")
    async def hub_bridges_heartbeat(request: Request) -> Dict[str, Any]:
        try:
            return service.record_bridge_heartbeat(await request.json())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.post("/api/hub/bridges/inbound", status_code=201)
    async def hub_bridges_inbound(request: Request) -> Dict[str, Any]:
        try:
            return service.receive_bridge_inbound(await request.json())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.post("/api/hub/feedback", status_code=201)
    async def hub_feedback(request: Request) -> Dict[str, Any]:
        try:
            return service.submit_feedback(await request.json())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/api/hub/gifs")
    def hub_gifs() -> Dict[str, Any]:
        return service.list_gifs()

    @router.get("/api/hub/gifs/search")
    def hub_gifs_search(q: str = Query(default="")) -> Dict[str, Any]:
        return service.search_gifs(q)

    @router.post("/api/hub/gifs/import", status_code=201)
    async def hub_gifs_import(request: Request) -> Dict[str, Any]:
        try:
            return service.import_gif(await request.json())
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/api/hub/city/baron-audio")
    def hub_city_baron_audio() -> FileResponse:
        try:
            fpath, ctype = service.resolve_baron_audio()
            return FileResponse(fpath, media_type=ctype, headers={"X-Content-Type-Options": "nosniff"})
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @router.get("/api/hub/city/winter-audio")
    def hub_city_winter_audio() -> FileResponse:
        try:
            fpath, ctype = service.resolve_winter_audio()
            return FileResponse(fpath, media_type=ctype, headers={"X-Content-Type-Options": "nosniff"})
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @router.get("/api/hub/city/tracks")
    def hub_city_tracks() -> Dict[str, Any]:
        return service.list_city_tracks()

    @router.get("/api/hub/city/track")
    def hub_city_track(id: str = Query(default="")) -> FileResponse:
        try:
            fpath, ctype = service.resolve_city_track(id)
            return FileResponse(fpath, media_type=ctype, headers={"X-Content-Type-Options": "nosniff"})
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/api/hub/news/photos")
    def hub_news_photos() -> Dict[str, Any]:
        return service.list_news_photos()

    @router.get("/api/hub/news/photo/{idx}")
    def hub_news_photo(idx: int) -> Response:
        try:
            raw_img, ctype = service.get_news_photo(idx)
            return Response(content=raw_img, media_type=ctype)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @router.get("/api/hub/wallpaper")
    def hub_wallpaper() -> FileResponse:
        wp = service.media.get_local_wallpaper()
        if not wp:
            raise HTTPException(status_code=404, detail="Обои не заданы")
        return FileResponse(wp)

    @router.get("/api/hub/bridge-file")
    def hub_bridge_file(path: str = Query(...), download: int = Query(default=0)) -> FileResponse:
        try:
            fpath, ct, _ = service.resolve_bridge_file(path)
            headers = {"X-Content-Type-Options": "nosniff"}
            if download or not is_inline_media_mime(ct):
                return FileResponse(fpath, media_type=ct, filename=fpath.name, headers=headers)
            return FileResponse(fpath, media_type=ct, headers=headers)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.post("/api/hub/bridge-file/open")
    def hub_bridge_file_open(payload: BridgeFileOpenPayload) -> Dict[str, Any]:
        try:
            return service.open_bridge_file(payload.path)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/api/hub/media/{rel_path:path}")
    def hub_media(rel_path: str, download: int = Query(default=0)) -> FileResponse:
        try:
            fpath, ct = service.media.resolve_shared_media(rel_path)
            headers = {"X-Content-Type-Options": "nosniff"}
            if download or not is_inline_media_mime(ct):
                return FileResponse(fpath, media_type=ct, filename=fpath.name, headers=headers)
            return FileResponse(fpath, media_type=ct, headers=headers)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.post("/api/hub/upload", status_code=201)
    async def hub_upload(
        request: Request,
        kind: str = Query(default="file"),
        name: str = Query(default="file.bin"),
        role_id: str = Query(default=""),
    ) -> Dict[str, Any]:
        raw = await request.body()
        if len(raw) > MAX_UPLOAD_BYTES + 1024:
            raise HTTPException(status_code=400, detail="Файл больше 25 МБ")
        try:
            return service.upload_media(kind, name, raw, role_id=role_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/api/hub/events")
    async def hub_events() -> StreamingResponse:
        async def gen():
            q = service.subscribe()
            try:
                hello = json.dumps({"ok": True, "version": APP_VERSION, "sentinel": service.sentinel.status()}, ensure_ascii=False)
                yield f"event: hello\ndata: {hello}\n\n"
                while True:
                    try:
                        pkt = await asyncio.to_thread(q.get, True, 15.0)
                        etype = pkt.get("type", "message")
                        data = json.dumps(pkt.get("payload", {}), ensure_ascii=False)
                        yield f"event: {etype}\ndata: {data}\n\n"
                    except queue.Empty:
                        yield ": keepalive\n\n"
            finally:
                service.unsubscribe(q)

        return StreamingResponse(gen(), media_type="text/event-stream")

    return router

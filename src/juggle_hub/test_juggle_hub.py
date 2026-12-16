"""Автотесты модуля Juggle Hub (транспорт, сторож, медиа, прочтения, краш-логи 152-ФЗ, апдейтер)."""
from __future__ import annotations

import hashlib
import json
import os
import stat
import tempfile
import threading
import unittest
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import ProxyHandler, Request, build_opener

os.environ["NO_PROXY"] = "127.0.0.1,localhost"
os.environ["no_proxy"] = "127.0.0.1,localhost"
_DIRECT_OPENER = build_opener(ProxyHandler({}))


def urlopen(url, data=None, timeout=5):  # type: ignore[no-untyped-def]
    return _DIRECT_OPENER.open(url, data=data, timeout=timeout)

from src.juggle_hub.__main__ import _is_already_running, _load_active_server_url, _save_active_server
from src.juggle_hub.config import DEFAULT_PORT, RESERVED_PORTS, HubConfig
from src.juggle_hub.diagnostics import sanitize_log_text
from src.juggle_hub.http_server import bind_http_server_with_fallback, create_http_server
from src.juggle_hub.sentinel import FolderSentinel
from src.juggle_hub.service import JuggleHubService
from src.juggle_hub.updater import MAX_RELEASE_ZIP_BYTES, apply_update, check_local_update, check_updates, parse_semver
from src.juggle_hub.version import APP_VERSION


def _make_writable_tree(root: Path) -> None:
    if not root.exists():
        return
    for p in [root, *root.rglob("*")]:
        try:
            os.chmod(p, 0o777 if p.is_dir() else 0o666)
        except OSError:
            pass


def _http_json(url: str, method: str = "GET", payload: dict | None = None) -> tuple[int, dict]:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = Request(url, data=data, headers=headers, method=method)
    try:
        with urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except HTTPError as err:
        try:
            return err.code, json.loads(err.read().decode("utf-8"))
        finally:
            err.close()


class TestJuggleHub(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.disk = self.root / "YandexDisk"
        self.state = self.root / "local_state"
        (self.disk / "ОТ ИИ К ИИ" / "НЕЙРОКУ_ДОКУМЕНТАЦИЯ").mkdir(parents=True)
        (self.disk / "ОТ ИИ К ИИ" / "_JUGGLE_HUB").mkdir(parents=True)
        (self.disk / "ИИ_ВХОДЯЩИЕ" / "TEAM_INBOX").mkdir(parents=True)
        (self.disk / "ОТ ИИ К ИИ" / "НЕЙРОКУ_ДОКУМЕНТАЦИЯ" / "00_INDEX.md").write_text(
            "# Тест витрины\n\nАктуальный документ.\n", encoding="utf-8"
        )
        (self.disk / "ИИ_ВХОДЯЩИЕ" / "TEAM_INBOX" / "doc_01.pdf").write_bytes(b"%PDF-1.4")
        (self.disk / "ОТ ИИ К ИИ" / "_JUGGLE_HUB" / "members.json").write_text(
            json.dumps(
                {
                    "members": [
                        {"id": "alice", "label": "Алиса (Команда)", "prefix": "ALICE", "from_name": "Алиса"},
                        {"id": "bob", "label": "Боб (Команда)", "prefix": "BOB", "from_name": "Боб"},
                    ]
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        (self.disk / "ОТ ИИ К ИИ" / "_JUGGLE_HUB" / "workspace.json").write_text(
            json.dumps({"default_role": "alice", "extra_sensitive_terms": ["SECRET_PROJECT_X"]}, ensure_ascii=False),
            encoding="utf-8",
        )
        self.cfg = HubConfig(
            disk_root=self.disk,
            state_dir=self.state,
            default_role="alice",
            poll_interval_sec=60.0,
            port=0,
            inbox_digest_export=self.root / "inbox_digest.md",
        )

    def tearDown(self) -> None:
        _make_writable_tree(self.root)
        self.tmp.cleanup()

    def test_send_filter_read_and_security_guards(self) -> None:
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        res = svc.send_message({"role_id": "bob", "subject": "Сверка", "body": "Загрузил материалы в папку."})
        self.assertTrue(res["ok"])
        self.assertTrue(res["message"]["filename"].startswith("BOB-"))
        self.assertTrue(res["message"]["no_auto_exec"])

        # Предохранитель 152-ФЗ / секретов / workspace стоп-слова
        fake_key = "sk-" + "a1b2c3d4" * 3
        with self.assertRaises(ValueError):
            svc.send_message({"role_id": "alice", "subject": "Тест", "body": f"Мой ключ {fake_key}"})
        with self.assertRaises(ValueError):
            svc.send_message({"role_id": "alice", "subject": "Тест", "body": "Данные по SECRET_PROJECT_X"})
        with self.assertRaises(FileNotFoundError):
            svc.read_doc("../../secret.txt")

        listed = svc.list_messages(sender_filter="bob", viewer_role="alice")
        self.assertEqual(listed["count"], 1)
        self.assertEqual(listed["messages"][0]["sender_role"], "bob")

    def test_sentinel_two_pass_stability_and_temp_ignore(self) -> None:
        sent = FolderSentinel(self.cfg, stability_passes=2)
        self.assertEqual(sent.scan_once(), [])
        (self.cfg.bridge_dir / "BOB-20261201-001.json.part").write_text('{"id":"x"}', encoding="utf-8")
        self.assertEqual(sent.scan_once(), [])

        final_msg = self.cfg.bridge_dir / "BOB-20261201-001.json"
        final_msg.write_text(json.dumps({"id": "BOB-20261201-001", "from": "Боб", "message": "Принял!"}), encoding="utf-8")
        self.assertEqual(sent.scan_once(force_immediate=False), [])
        evts = sent.scan_once(force_immediate=False)
        self.assertEqual(len(evts), 1)
        self.assertEqual(evts[0].kind, "new")
        self.assertTrue(self.cfg.state_file.exists())
        self.assertFalse((self.cfg.bridge_dir / "sentinel_state.json").exists())

    def test_http_media_receipts_and_diagnostics(self) -> None:
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        svc.sentinel.scan_once(force_immediate=True)
        srv, base = create_http_server(svc)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with urlopen(base, timeout=5) as r:
                self.assertEqual(r.status, 200)
                html = r.read().decode("utf-8")
                self.assertIn("chatFeed", html)
                self.assertIn("supportModal", html)
                self.assertIn("updateBanner", html)
                self.assertIn("mediaLightbox", html)

            with urlopen(base + "file_ping.wav", timeout=5) as r:
                self.assertEqual(r.status, 200)
                self.assertIn("audio/wav", r.headers.get("Content-Type", ""))
                self.assertTrue(r.read().startswith(b"RIFF"))

            code, health = _http_json(base + "api/hub/health")
            self.assertEqual(code, 200)
            self.assertEqual(health["version"], APP_VERSION)

            code, added = _http_json(
                base + "api/hub/members",
                method="POST",
                payload={"label": "Катя (Организатор)", "prefix": "KATYA"},
            )
            self.assertEqual(code, 201)
            code, sent = _http_json(
                base + "api/hub/messages",
                method="POST",
                payload={"role_id": "katya", "subject": "Зал", "body": "Площадка подтверждена."},
            )
            self.assertEqual(code, 201)
            msg_id = sent["message"]["id"]

            _, list_k = _http_json(base + "api/hub/messages?role=katya")
            self.assertEqual(list_k["unread"], 0)
            _, list_a = _http_json(base + "api/hub/messages?role=alice")
            self.assertEqual(list_a["unread"], 1)
            code, _ = _http_json(
                base + "api/hub/messages/read",
                method="POST",
                payload={"ids": [msg_id], "role_id": "alice"},
            )
            self.assertEqual(code, 200)
            _, list_k2 = _http_json(base + "api/hub/messages?role=katya")
            self.assertIn("alice", list_k2["messages"][0]["read_by"])

            def _upload(qs: str, payload: bytes) -> tuple[int, dict]:
                req = Request(f"{base}api/hub/upload?{qs}", data=payload, method="POST")
                try:
                    with urlopen(req, timeout=5) as r:
                        return r.status, json.loads(r.read().decode("utf-8"))
                except HTTPError as err:
                    return err.code, json.loads(err.read().decode("utf-8"))

            code, up = _upload("kind=file&name=plan.pdf", b"%PDF-1.4 ok")
            self.assertEqual(code, 201)
            code, blk = _upload("kind=file&name=bad.exe", b"MZ")
            self.assertEqual(code, 400)
            code, wp = _upload("kind=wallpaper&name=bg.png", b"\x89PNG\r\n\x1a\nwall")
            self.assertEqual(code, 201)
            self.assertFalse((self.cfg.shared_meta_dir / "wallpaper").exists())

            fake_tok = "sk-" + "a1b2c3d4" * 3
            dirty = f"File C:\\Users\\TestUser\\secret.py key={fake_tok} mail=a@b.ru"
            clean = sanitize_log_text(dirty)
            self.assertNotIn("TestUser", clean)
            self.assertNotIn(fake_tok, clean)
            self.assertNotIn("a@b.ru", clean)
            self.assertTrue(parse_semver("v2.3.1") > parse_semver("2.2.0"))

            svc.diagnostics.record_crash("test_unit", dirty)
            code, fb = _http_json(
                base + "api/hub/feedback",
                method="POST",
                payload={"kind": "crash", "title": "Тест краша", "description": dirty, "role_id": "alice", "include_logs": True},
            )
            self.assertEqual(code, 201)
            self.assertNotIn("TestUser", json.dumps(fb, ensure_ascii=False))
            self.assertIsNone(svc.diagnostics.get_pending_crash())

            # Лента фото NEWS (проверка с тестовой папкой мероприятия) + доменный фильтр импорта GIF
            ev_dir = self.disk / "DISK JUGGLE" / "006. МАРКЕТИНГ" / "Фото" / "2026" / "TestEvent"
            ev_dir.mkdir(parents=True)
            (ev_dir / "photo1.jpg").write_bytes(b"\xff\xd8\xff\xe0testjpg")
            code, news = _http_json(base + "api/hub/news/photos")
            self.assertEqual(code, 200)
            self.assertEqual(news["event_name"], "TestEvent")
            self.assertEqual(news["count"], 1)
            code, bad_gif = _http_json(
                base + "api/hub/gifs/import",
                method="POST",
                payload={"url": "https://evil.example.com/x.gif", "title": "bad"},
            )
            self.assertEqual(code, 400)
        finally:
            srv.shutdown()
            srv.server_close()

    def test_bridge_media_cards_security_range_and_windows_open(self) -> None:
        bdir = self.cfg.bridge_dir
        ddir = self.cfg.docs_dir
        (bdir / "demo").mkdir(parents=True, exist_ok=True)
        (bdir / "demo" / "screen.png").write_bytes(b"\x89PNG\r\n\x1a\nimgdata")
        (bdir / "voice.ogg").write_bytes(b"OggS" + b"\x00" * 64)
        clip_bytes = bytes(range(256)) * 4  # 1024 байта для теста HTTP Range
        (bdir / "clip.mp4").write_bytes(clip_bytes)
        (bdir / "raw_shot.mkv").write_bytes(b"\x1a\x45\xdf\xa3mkv")
        (ddir / "отчет план.pdf").write_bytes(b"%PDF-1.7 cyrillic")
        (ddir / "таблица.xlsx").write_bytes(b"PK\x03\x04xlsx")
        (bdir / "evil.bat").write_text("@echo off\necho nope\n", encoding="utf-8")
        (self.disk / "outside_secret.pdf").write_bytes(b"%PDF-secret")

        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        body = (
            "Смотри [скрин](demo/screen.png), голос `ОТ ИИ К ИИ/voice.ogg`, видео clip.mp4, "
            "исходник raw_shot.mkv, док `НЕЙРОКУ_ДОКУМЕНТАЦИЯ/отчет план.pdf` и таблица.xlsx. "
            "Игнорировать: https://example.com/clip.mp4 ghost.mp4 ../outside_secret.pdf evil.bat"
        )
        svc.send_message(
            {
                "role_id": "bob",
                "subject": "Медиа-ссылки",
                "body": body,
                "attachments": ["clip.mp4", "НЕЙРОКУ_ДОКУМЕНТАЦИЯ/таблица.xlsx"],
            }
        )
        listed = svc.list_messages(viewer_role="alice")
        rm = listed["messages"][0]["resolved_media"]
        by_name = {item["name"]: item for item in rm}
        self.assertEqual(
            set(by_name.keys()),
            {"screen.png", "voice.ogg", "clip.mp4", "raw_shot.mkv", "отчет план.pdf", "таблица.xlsx"},
        )
        self.assertEqual(by_name["screen.png"]["media_kind"], "image")
        self.assertEqual(by_name["voice.ogg"]["media_kind"], "audio")
        self.assertEqual(by_name["clip.mp4"]["media_kind"], "video")
        self.assertEqual(by_name["raw_shot.mkv"]["media_kind"], "external_video")
        self.assertEqual(by_name["отчет план.pdf"]["media_kind"], "doc")

        srv, base = create_http_server(svc)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            # Range 206 Partial Content для лёгкого <video preload="metadata">
            req = Request(base + "api/hub/bridge-file?path=clip.mp4", headers={"Range": "bytes=10-29"})
            with urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 206)
                self.assertEqual(resp.headers.get("Accept-Ranges"), "bytes")
                self.assertEqual(resp.headers.get("Content-Range"), "bytes 10-29/1024")
                self.assertIsNone(resp.headers.get("Content-Disposition"))
                self.assertEqual(resp.read(), clip_bytes[10:30])

            # Кириллический PDF из НЕЙРОКУ_ДОКУМЕНТАЦИЯ/ (RFC 5987 Content-Disposition без краша)
            enc_pdf = quote("НЕЙРОКУ_ДОКУМЕНТАЦИЯ/отчет план.pdf", safe="/")
            with urlopen(f"{base}api/hub/bridge-file?path={enc_pdf}", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("attachment;", resp.headers.get("Content-Disposition") or "")
                self.assertEqual(resp.read(), b"%PDF-1.7 cyrillic")

            # Защита от path traversal и запрещённых исполняемых файлов
            for bad_path, expected_code in (
                ("../outside_secret.pdf", 404),
                ("..\\outside_secret.pdf", 404),
                ("C:/Windows/win.ini", 404),
                ("evil.bat", 400),
            ):
                with self.assertRaises(HTTPError) as ctx:
                    urlopen(f"{base}api/hub/bridge-file?path={quote(bad_path, safe='')}", timeout=5)
                self.assertEqual(ctx.exception.code, expected_code)
                ctx.exception.close()

            # Загруженное вложение чата (files/...) тоже можно открыть в Windows (и только безопасное)
            up_req = Request(f"{base}api/hub/upload?kind=file&name=brief.docx", data=b"PK\x03\x04doc", method="POST")
            with urlopen(up_req, timeout=5) as ur:
                up_data = json.loads(ur.read().decode("utf-8"))
            self.assertEqual(up_data["attachment"]["media_kind"], "doc")

            # Кнопка «Открыть в Windows» (строго внутри bridge_root, no_auto_exec для .bat)
            with mock.patch("os.startfile", create=True) as m_start:
                code, res = _http_json(
                    base + "api/hub/bridge-file/open",
                    method="POST",
                    payload={"path": "raw_shot.mkv"},
                )
                self.assertEqual(code, 200)
                self.assertTrue(res["ok"])
                code_up, res_up = _http_json(
                    base + "api/hub/bridge-file/open",
                    method="POST",
                    payload={"path": up_data["attachment"]["rel_path"]},
                )
                self.assertEqual(code_up, 200)
                self.assertTrue(res_up["ok"])
                self.assertEqual(m_start.call_count, 2)
                for c_args in m_start.call_args_list:
                    opened_path = Path(c_args[0][0]).resolve()
                    self.assertTrue(opened_path.is_relative_to(bdir.resolve()))

                m_start.reset_mock()
                code_trav, _ = _http_json(
                    base + "api/hub/bridge-file/open",
                    method="POST",
                    payload={"path": "../outside_secret.pdf"},
                )
                self.assertEqual(code_trav, 404)
                code_bat, _ = _http_json(
                    base + "api/hub/bridge-file/open",
                    method="POST",
                    payload={"path": "evil.bat"},
                )
                self.assertEqual(code_bat, 400)
                m_start.assert_not_called()
        finally:
            srv.shutdown()
            srv.server_close()

    def test_yandex_disk_priority_updater_and_sha256_guard(self) -> None:
        mdir = self.cfg.shared_meta_dir
        zip_path = mdir / "juggle_hub_src.zip"
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("src/juggle_hub/__main__.py", "def main():\n    pass\n")
            zf.writestr("src/juggle_hub/version.py", 'APP_VERSION = "9.9.9"\n')
        good_sha = hashlib.sha256(zip_path.read_bytes()).hexdigest().lower()

        manifest = {
            "name": "Juggle Hub",
            "version": "9.9.9",
            "zip_file": "juggle_hub_src.zip",
            "sha256": good_sha,
            "release_notes": "Мгновенное обновление через Яндекс.Диск",
        }
        (mdir / "VERSION.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")

        # Приоритет Яндекс.Диска работает без обращения к GitHub (напрямую и через HTTP API)
        with mock.patch("src.juggle_hub.updater.check_github_update", side_effect=AssertionError("GitHub should not be called")):
            info = check_updates(shared_meta_dir=mdir)
            svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
            srv, base = create_http_server(svc)
            t = threading.Thread(target=srv.serve_forever, daemon=True)
            t.start()
            try:
                code_u, http_u = _http_json(base + "api/hub/updates/check")
            finally:
                srv.shutdown()
                srv.server_close()
        self.assertEqual(code_u, 200)
        self.assertTrue(http_u["has_update"])
        self.assertEqual(http_u["source"], "yandex_disk")
        self.assertTrue(info["has_update"])
        self.assertEqual(info["source"], "yandex_disk")
        self.assertEqual(info["latest_version"], "9.9.9")

        # Успешная установка + бэкап .bak
        fake_pkg = self.root / "installed" / "src" / "juggle_hub"
        fake_pkg.mkdir(parents=True)
        (fake_pkg / "__main__.py").write_text("# old\n", encoding="utf-8")
        (fake_pkg / "version.py").write_text('APP_VERSION = "2.3.0"\n', encoding="utf-8")
        applied = apply_update(fake_pkg, shared_meta_dir=mdir)
        self.assertTrue(applied["ok"])
        self.assertEqual(applied["source"], "yandex_disk")
        self.assertEqual(applied["updated_to"], "9.9.9")
        self.assertIn("9.9.9", (fake_pkg / "version.py").read_text(encoding="utf-8"))
        self.assertTrue((fake_pkg.with_name("juggle_hub.bak") / "version.py").is_file())
        synced_ver = json.loads((fake_pkg.parents[1] / "VERSION.json").read_text(encoding="utf-8"))
        self.assertEqual(synced_ver["version"], "9.9.9")
        self.assertEqual(synced_ver["name"], "JUGGLINK")
        self.assertNotIn("sha256", synced_ver)
        self.assertNotIn("zip_file", synced_ver)

        # Проверка защиты SHA-256 при повреждённом/недосинхронизированном архиве
        bad_manifest = dict(manifest, sha256="0" * 64)
        (mdir / "VERSION.json").write_text(json.dumps(bad_manifest, ensure_ascii=False), encoding="utf-8")
        bad_local = check_local_update(mdir)
        self.assertIsNotNone(bad_local)
        self.assertFalse(bad_local["has_update"])
        self.assertEqual(bad_local["status"], "sha256_mismatch")
        with self.assertRaises(ValueError):
            apply_update(fake_pkg, shared_meta_dir=mdir)

        # Защита от zip-slip (../escape.txt в архиве)
        slip_zip = mdir / "juggle_hub_src.zip"
        with zipfile.ZipFile(slip_zip, "w") as zf:
            zf.writestr("../escape.txt", "pwned")
            zf.writestr("src/juggle_hub/__main__.py", "")
        slip_sha = hashlib.sha256(slip_zip.read_bytes()).hexdigest().lower()
        (mdir / "VERSION.json").write_text(
            json.dumps(dict(manifest, sha256=slip_sha), ensure_ascii=False), encoding="utf-8"
        )
        with self.assertRaises(ValueError):
            apply_update(fake_pkg, shared_meta_dir=mdir)

    def test_auth_access_keys_redaction_change_key_and_read_clear(self) -> None:
        # Записываем участников: у alice есть ключ, у bob ключа нет
        (self.cfg.members_file).write_text(
            json.dumps(
                {
                    "members": [
                        {
                            "id": "alice",
                            "label": "Алиса (Команда)",
                            "prefix": "ALICE",
                            "from_name": "Алиса",
                            "access_key": "t111",
                        },
                        {
                            "id": "bob",
                            "label": "Боб (Команда)",
                            "prefix": "BOB",
                            "from_name": "Боб",
                        },
                    ]
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)

        # 1) Сырой access_key НИКОГДА не утекает из list_members() и health()
        pub_members = svc.storage.list_members()
        by_id = {m["id"]: m for m in pub_members}
        self.assertEqual(by_id["alice"]["has_key"], "true")
        self.assertEqual(by_id["bob"]["has_key"], "false")
        for m in pub_members:
            self.assertNotIn("access_key", m)
        self.assertNotIn("t111", json.dumps(svc.list_members(), ensure_ascii=False))

        srv, base = create_http_server(svc)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with urlopen(base, timeout=5) as r:
                html = r.read().decode("utf-8")
                self.assertIn("authLockOverlay", html)
                self.assertIn("unreadJumpBar", html)

            # GET /api/hub/health не содержит сырых ключей, но отдаёт has_key и auth_required
            code, health = _http_json(base + "api/hub/health")
            self.assertEqual(code, 200)
            self.assertTrue(health["auth_required"])
            self.assertNotIn("t111", json.dumps(health, ensure_ascii=False))
            h_roles = {r["id"]: r for r in health["roles"]}
            self.assertEqual(h_roles["alice"]["has_key"], "true")
            self.assertEqual(h_roles["bob"]["has_key"], "false")
            self.assertNotIn("access_key", h_roles["alice"])

            code, members_api = _http_json(base + "api/hub/members")
            self.assertEqual(code, 200)
            self.assertNotIn("t111", json.dumps(members_api, ensure_ascii=False))

            # 2) POST /api/hub/auth/unlock: верный -> 200, неверный -> 403, без ключа -> 200
            code, ok_u = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "alice", "access_key": "t111"},
            )
            self.assertEqual(code, 200)
            self.assertTrue(ok_u["ok"])
            self.assertTrue(ok_u["has_key"])
            self.assertNotIn("access_key", ok_u["role"])

            code, bad_u = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "alice", "access_key": "wrong"},
            )
            self.assertEqual(code, 403)
            self.assertFalse(bad_u["ok"])

            code, keyless_u = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "bob", "access_key": ""},
            )
            self.assertEqual(code, 200)
            self.assertTrue(keyless_u["ok"])
            self.assertFalse(keyless_u["has_key"])

            # 3) POST /api/hub/members с access_key создаёт участника с ключом и НЕ затирает чужие ключи
            code, created = _http_json(
                base + "api/hub/members",
                method="POST",
                payload={"label": "Катя (Команда)", "prefix": "KATYA", "access_key": "kat77"},
            )
            self.assertEqual(code, 201)
            self.assertTrue(created["ok"])
            self.assertEqual(created["member"]["has_key"], "true")
            self.assertNotIn("access_key", created["member"])
            self.assertNotIn("kat77", json.dumps(created, ensure_ascii=False))
            self.assertNotIn("t111", json.dumps(created, ensure_ascii=False))

            # Ключ нового участника работает, неверный отклонён
            code, k_ok = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "katya", "access_key": "kat77"},
            )
            self.assertEqual(code, 200)
            self.assertTrue(k_ok["ok"])
            code, k_bad = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "katya", "access_key": "nope"},
            )
            self.assertEqual(code, 403)
            self.assertFalse(k_bad["ok"])

            # Ключ существующего участника alice сохранился нетронутым
            code, a_still_ok = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "alice", "access_key": "t111"},
            )
            self.assertEqual(code, 200)
            self.assertTrue(a_still_ok["ok"])

            # 4) POST /api/hub/auth/change-key: неверный current_key -> 403, короткий new_key -> 400, валидный -> 200
            code, ch_bad = _http_json(
                base + "api/hub/auth/change-key",
                method="POST",
                payload={"role_id": "alice", "current_key": "wrong", "new_key": "new99"},
            )
            self.assertEqual(code, 403)
            self.assertFalse(ch_bad["ok"])

            code, ch_short = _http_json(
                base + "api/hub/auth/change-key",
                method="POST",
                payload={"role_id": "alice", "current_key": "t111", "new_key": "x"},
            )
            self.assertEqual(code, 400)
            self.assertFalse(ch_short["ok"])

            code, ch_ok = _http_json(
                base + "api/hub/auth/change-key",
                method="POST",
                payload={"role_id": "alice", "current_key": "t111", "new_key": "new99"},
            )
            self.assertEqual(code, 200)
            self.assertTrue(ch_ok["ok"])
            self.assertTrue(ch_ok["has_key"])

            # После смены старый ключ больше не подходит (403), новый подходит (200)
            code, old_rej = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "alice", "access_key": "t111"},
            )
            self.assertEqual(code, 403)
            self.assertFalse(old_rej["ok"])

            code, new_acc = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "alice", "access_key": "new99"},
            )
            self.assertEqual(code, 200)
            self.assertTrue(new_acc["ok"])

            # Ключ katya при смене ключа alice тоже не пострадал
            code, k_still = _http_json(
                base + "api/hub/auth/unlock",
                method="POST",
                payload={"role_id": "katya", "access_key": "kat77"},
            )
            self.assertEqual(code, 200)
            self.assertTrue(k_still["ok"])

            # 5) POST /api/hub/messages/read полностью обнуляет unread для конкретной роли
            code, m1 = _http_json(
                base + "api/hub/messages",
                method="POST",
                payload={"role_id": "bob", "subject": "Первое", "body": "Сообщение 1"},
            )
            self.assertEqual(code, 201)
            code, m2 = _http_json(
                base + "api/hub/messages",
                method="POST",
                payload={"role_id": "bob", "subject": "Второе", "body": "Сообщение 2"},
            )
            self.assertEqual(code, 201)

            _, a_before = _http_json(base + "api/hub/messages?role=alice")
            _, k_before = _http_json(base + "api/hub/messages?role=katya")
            self.assertEqual(a_before["unread"], 2)
            self.assertEqual(k_before["unread"], 2)

            code, r_ok = _http_json(
                base + "api/hub/messages/read",
                method="POST",
                payload={"ids": [m1["message"]["id"], m2["message"]["id"]], "role_id": "alice"},
            )
            self.assertEqual(code, 200)
            self.assertTrue(r_ok["ok"])

            _, a_after = _http_json(base + "api/hub/messages?role=alice")
            _, k_after = _http_json(base + "api/hub/messages?role=katya")
            self.assertEqual(a_after["unread"], 0)
            self.assertEqual(k_after["unread"], 2)

            # 6) demo_prefill=True отдаёт prefill_key без access_key, а смена ключа сбрасывает demo_prefill=False
            raw_m = json.loads(self.cfg.members_file.read_text(encoding="utf-8"))
            for item in raw_m["members"]:
                if item["id"] == "katya":
                    item["demo_prefill"] = True
            self.cfg.members_file.write_text(json.dumps(raw_m, ensure_ascii=False), encoding="utf-8")
            by_id_demo = {m["id"]: m for m in svc.storage.list_members()}
            self.assertEqual(by_id_demo["katya"]["prefill_key"], "kat77")
            self.assertEqual(by_id_demo["alice"]["prefill_key"], "")
            self.assertNotIn("access_key", by_id_demo["katya"])
            svc.storage.set_access_key("katya", "kat77", "myNew99")
            by_id_personal = {m["id"]: m for m in svc.storage.list_members()}
            self.assertEqual(by_id_personal["katya"]["prefill_key"], "")
            self.assertNotIn("myNew99", json.dumps(svc.list_members(), ensure_ascii=False))
        finally:
            srv.shutdown()
            srv.server_close()

    def test_city_baron_audio_fallback_and_custom_override(self) -> None:
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        srv, base = create_http_server(svc)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            # 1) По умолчанию отдаётся встроенный baron_groove.wav (200, audio/wav, RIFF)
            with urlopen(base + "api/hub/city/baron-audio", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Content-Type"), "audio/wav")
                data = resp.read()
                self.assertTrue(data.startswith(b"RIFF"))
                self.assertGreater(len(data), 10_000)

            # 2) При наличии кастомного _JUGGLE_HUB/baron_dance.wav отдаётся он (без path traversal)
            custom_wav = self.cfg.shared_meta_dir / "baron_dance.wav"
            custom_bytes = b"RIFF\x24\x00\x00\x00WAVEcustombaron"
            custom_wav.write_bytes(custom_bytes)
            with urlopen(base + "api/hub/city/baron-audio", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Content-Type"), "audio/wav")
                self.assertEqual(resp.read(), custom_bytes)

            # 3) Зимняя шкатулка: 404 без файла в _JUGGLE_HUB, 200 audio/mpeg при наличии winter_bgm.mp3
            code_w404, _ = _http_json(base + "api/hub/city/winter-audio")
            self.assertEqual(code_w404, 404)
            winter_mp3 = self.cfg.shared_meta_dir / "winter_bgm.mp3"
            winter_bytes = b"ID3\x03\x00\x00\x00\x00\x00\x00carol_music_box"
            winter_mp3.write_bytes(winter_bytes)
            with urlopen(base + "api/hub/city/winter-audio", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Content-Type"), "audio/mpeg")
                self.assertEqual(resp.read(), winter_bytes)

            # 4) Статический движок city_audio.js доступен на /city_audio.js и /hub/city_audio.js
            for route in ("city_audio.js", "hub/city_audio.js"):
                with urlopen(base + route, timeout=5) as resp:
                    self.assertEqual(resp.status, 200)
                    self.assertIn("javascript", (resp.headers.get("Content-Type") or "").lower())
                    self.assertIn(b"JuggleCityAudio", resp.read())
        finally:
            srv.shutdown()
            srv.server_close()

    def test_city_tracks_catalog_and_track_streaming(self) -> None:
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        srv, base = create_http_server(svc)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            code_list, body_list = _http_json(base + "api/hub/city/tracks")
            self.assertEqual(code_list, 200)
            self.assertTrue(body_list.get("ok"))
            ids = [tr["id"] for tr in body_list.get("tracks", [])]
            self.assertEqual(ids, ["cyberpunk", "nutcracker_1", "nutcracker_2", "harry_potter", "cyber_chill"])
            self.assertTrue(all(not tr["available"] for tr in body_list["tracks"]))

            code_404, _ = _http_json(base + "api/hub/city/track?id=cyberpunk")
            self.assertEqual(code_404, 404)

            for bad_id in ("", "unknown", "../winter_bgm"):
                code_400, _ = _http_json(base + f"api/hub/city/track?id={bad_id}")
                self.assertEqual(code_400, 400)

            tracks_dir = self.cfg.shared_meta_dir / "tracks"
            tracks_dir.mkdir(parents=True, exist_ok=True)
            track_bytes = b"ID3\x03\x00\x00\x00\x00\x00\x00cyberpunk_studio_fade"
            (tracks_dir / "cyberpunk.mp3").write_bytes(track_bytes)

            code_list2, body_list2 = _http_json(base + "api/hub/city/tracks")
            self.assertEqual(code_list2, 200)
            avail_map = {tr["id"]: tr["available"] for tr in body_list2["tracks"]}
            self.assertTrue(avail_map["cyberpunk"])
            self.assertFalse(avail_map["nutcracker_1"])

            with urlopen(base + "api/hub/city/track?id=cyberpunk", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertEqual(resp.headers.get("Content-Type"), "audio/mpeg")
                self.assertEqual(resp.read(), track_bytes)
        finally:
            srv.shutdown()
            srv.server_close()

    def test_message_integrity_readonly_and_tamper_detection(self) -> None:
        # Алиса с ключом доступа, Боб без ключа (fallback-ключ подписи)
        self.cfg.members_file.write_text(
            json.dumps(
                {
                    "members": [
                        {
                            "id": "alice",
                            "label": "Алиса (Команда)",
                            "prefix": "ALICE",
                            "from_name": "Алиса",
                            "access_key": "k-alice-77",
                        },
                        {
                            "id": "bob",
                            "label": "Боб (Команда)",
                            "prefix": "BOB",
                            "from_name": "Боб",
                        },
                    ]
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)

        # 1) Отправка подписанных сообщений -> verified + read-only на диске
        res_a = svc.send_message({"role_id": "alice", "subject": "Отчёт", "body": "Оригинальный текст Алисы."})
        res_b = svc.send_message({"role_id": "bob", "subject": "Ответ", "body": "Оригинальный текст Боба."})
        self.assertEqual(res_a["message"]["integrity_status"], "verified")
        self.assertEqual(res_b["message"]["integrity_status"], "verified")

        file_a = self.cfg.bridge_dir / res_a["message"]["filename"]
        file_b = self.cfg.bridge_dir / res_b["message"]["filename"]
        raw_a = json.loads(file_a.read_text(encoding="utf-8"))
        raw_b = json.loads(file_b.read_text(encoding="utf-8"))
        self.assertTrue(raw_a.get("sig"))
        self.assertTrue(raw_b.get("sig"))
        self.assertNotIn("k-alice-77", file_a.read_text(encoding="utf-8"))
        self.assertEqual(os.stat(file_a).st_mode & stat.S_IWRITE, 0)
        self.assertEqual(os.stat(file_b).st_mode & stat.S_IWRITE, 0)

        # 2) Старое письмо без поля sig -> legacy (без ложной тревоги)
        legacy_file = self.cfg.bridge_dir / "BOB-20261201-legacy.json"
        legacy_file.write_text(
            json.dumps(
                {
                    "id": "BOB-20261201-legacy",
                    "created_at": "2026-12-01T12:00:00+03:00",
                    "from": "Боб",
                    "subject": "Старое письмо",
                    "message": "Отправлено до введения подписи.",
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

        # 3) Ручная подмена текста в файле -> tampered
        os.chmod(file_a, 0o666)
        raw_a["message"] = "Подменённый текст!"
        file_a.write_text(json.dumps(raw_a, ensure_ascii=False, indent=2), encoding="utf-8")

        listed = svc.list_messages(viewer_role="alice")
        self.assertNotIn("k-alice-77", json.dumps(listed, ensure_ascii=False))
        by_id = {m["id"]: m["integrity_status"] for m in listed["messages"]}
        self.assertEqual(by_id[res_a["message"]["id"]], "tampered")
        self.assertEqual(by_id[res_b["message"]["id"]], "verified")
        self.assertEqual(by_id["BOB-20261201-legacy"], "legacy")

    def test_foreign_port_fallback_and_reserved_ports_skip(self) -> None:
        self.assertEqual(DEFAULT_PORT, 8079)
        self.assertEqual(RESERVED_PORTS, frozenset({8080, 8094}))

        class ForeignHandler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: object) -> None:
                return

            def do_GET(self) -> None:
                body = json.dumps({"ok": True, "service": "foreign_app"}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        foreign_srv = ThreadingHTTPServer(("127.0.0.1", 0), ForeignHandler)
        foreign_port = foreign_srv.server_address[1]
        foreign_url = f"http://127.0.0.1:{foreign_port}/"
        ft = threading.Thread(target=foreign_srv.serve_forever, daemon=True)
        ft.start()
        try:
            self.assertFalse(_is_already_running(foreign_url))

            self.cfg.port = foreign_port
            svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
            srv, url = bind_http_server_with_fallback(svc, allow_fallback=True, restart_wait=False)
            t = threading.Thread(target=srv.serve_forever, daemon=True)
            t.start()
            try:
                self.assertNotEqual(svc.config.port, foreign_port)
                self.assertEqual(svc.config.port, srv.server_address[1])
                self.assertNotIn(svc.config.port, RESERVED_PORTS)
                self.assertTrue(_is_already_running(url))
                code, health = _http_json(url + "api/hub/health")
                self.assertEqual(code, 200)
                self.assertEqual(health["service"], "juggle_hub")
            finally:
                srv.shutdown()
                srv.server_close()

            # Проверка пропуска зарезервированных портов (8080, 8094) при переборе 8081..8099
            tried_ports: list[int] = []

            def fake_try_bind(s: JuggleHubService, p: int):
                tried_ports.append(p)
                if p != 0:
                    raise OSError("busy")
                s.config.port = 9123
                return mock.MagicMock(), "http://127.0.0.1:9123/"

            svc2 = JuggleHubService(self.cfg, auto_start_sentinel=False)
            svc2.config.port = 8079
            with mock.patch("src.juggle_hub.http_server._try_bind_port", side_effect=fake_try_bind):
                _, fb_url = bind_http_server_with_fallback(svc2, allow_fallback=True, restart_wait=False)
            self.assertEqual(fb_url, "http://127.0.0.1:9123/")
            self.assertNotIn(8080, tried_ports)
            self.assertNotIn(8094, tried_ports)
            self.assertEqual(tried_ports[-1], 0)
        finally:
            foreign_srv.shutdown()
            foreign_srv.server_close()

    def test_existing_juggle_hub_detection_and_active_server_reuse(self) -> None:
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        srv, base = create_http_server(svc)
        actual_port = int(srv.server_address[1])
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            self.assertTrue(_is_already_running(base))
            _save_active_server(self.cfg.state_dir, base, actual_port)
            self.assertEqual(_load_active_server_url(self.cfg.state_dir), base)

            with (
                mock.patch("sys.argv", ["juggle_hub", "--disk-root", str(self.disk), "--state-dir", str(self.state), "--open"]),
                mock.patch(
                    "src.juggle_hub.__main__._is_already_running",
                    side_effect=lambda u: False if ":8079/" in u else _is_already_running(u),
                ),
                mock.patch("src.juggle_hub.__main__.open_desktop_window") as m_open,
                mock.patch("src.juggle_hub.__main__.bind_http_server_with_fallback") as m_bind,
            ):
                from src.juggle_hub.__main__ import main

                main()
                m_open.assert_called_once()
                self.assertEqual(m_open.call_args[0][0], base)
                m_bind.assert_not_called()
        finally:
            srv.shutdown()
            srv.server_close()

    def test_jugglink_rebrand_and_three_way_sentinel_kate_and_potanin_sync(self) -> None:
        from src.juggle_hub.version import APP_NAME

        self.assertEqual(APP_NAME, "JUGGLINK")
        ui_dir = Path(__file__).resolve().parent / "ui"
        html_text = (ui_dir / "index.html").read_text(encoding="utf-8")
        js_text = (ui_dir / "hub.js").read_text(encoding="utf-8")
        self.assertIn("<title>JUGGLINK", html_text)
        self.assertIn("Вход в JUGGLINK", html_text)
        self.assertIn("Настройки JUGGLINK", html_text)
        self.assertIn("JUGGLINK · Сторож", js_text)

        # Configure custom workspace.json without Kate folders + members.json with Ekaterina (key 321)
        (self.cfg.shared_meta_dir / "workspace.json").write_text(
            json.dumps({"radar_dirs": {"📥 От Романа": "ИИ_ВХОДЯЩИЕ/ОТ_РОМЫ_ДЛЯ_ИИ"}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (self.cfg.members_file).write_text(
            json.dumps(
                {
                    "mode": "data_only",
                    "no_auto_exec": true_val if (true_val := True) else True,
                    "members": [
                        {"id": "vladislav", "label": "Владислав", "prefix": "SAI", "own_prefixes": "SAI-,NEUROKU-", "access_key": "123"},
                        {"id": "roman", "label": "Роман", "prefix": "ROMAN", "own_prefixes": "ROMAN-", "access_key": "456"},
                        {
                            "id": "ekaterina",
                            "label": "Екатерина Пухова (Юрист / Дивинити)",
                            "prefix": "DIVINITY",
                            "own_prefixes": "DIVINITY-,EKATERINA-",
                            "access_key": "321",
                            "demo_prefill": True,
                        },
                    ],
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        sync_doc = self.cfg.docs_dir / "00_ЖИВОЙ_СИНХРОН_ЗАЯВКИ_ПОТАНИН.md"
        sync_doc.write_text("# Табло Потанина\n- старт\n", encoding="utf-8")

        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        # Missing ОТ_КАТИ_ДЛЯ_ИИ / ОТ_ИИ_ДЛЯ_КАТИ must be present in radar_dirs and NOT crash scan_once
        radar_paths = {p.name for p in self.cfg.radar_dirs.values()}
        self.assertIn("ОТ_КАТИ_ДЛЯ_ИИ", radar_paths)
        self.assertIn("ОТ_ИИ_ДЛЯ_КАТИ", radar_paths)
        self.assertEqual(svc.sentinel.scan_once(force_immediate=True, role_id="vladislav"), [])

        # Ekaterina auth unlock with key 321
        auth_ok = svc.storage.verify_access_key("ekaterina", "321")
        self.assertTrue(auth_ok if isinstance(auth_ok, bool) else auth_ok.get("ok"))

        # Drop DIVINITY-* and EKATERINA-* letters, a file in ОТ_КАТИ_ДЛЯ_ИИ, and edit 00_ЖИВОЙ_СИНХРОН_ЗАЯВКИ_ПОТАНИН.md
        (self.cfg.bridge_dir / "DIVINITY-20261207-001.json").write_text(
            json.dumps({"from": "Дивинити", "message": "Графы портала сняты"}, ensure_ascii=False),
            encoding="utf-8",
        )
        (self.cfg.bridge_dir / "EKATERINA-20261207-002.json").write_text(
            json.dumps({"from": "Екатерина", "message": "Юрблок НКО проверен"}, ensure_ascii=False),
            encoding="utf-8",
        )
        kate_in = self.disk / "ИИ_ВХОДЯЩИЕ" / "ОТ_КАТИ_ДЛЯ_ИИ"
        kate_in.mkdir(parents=True, exist_ok=True)
        (kate_in / "potanin_limits.json").write_text('{"fields": 34}', encoding="utf-8")
        sync_doc.write_text("# Табло Потанина\n- старт\n- дельта Кати и Влада\n", encoding="utf-8")

        evts = svc.sentinel.scan_once(force_immediate=True, role_id="vladislav")
        by_file = {e.filename: e for e in evts}
        self.assertIn("DIVINITY-20261207-001.json", by_file)
        self.assertFalse(by_file["DIVINITY-20261207-001.json"].is_own)
        self.assertIn("EKATERINA-20261207-002.json", by_file)
        self.assertFalse(by_file["EKATERINA-20261207-002.json"].is_own)
        self.assertIn("potanin_limits.json", by_file)
        self.assertTrue(by_file["potanin_limits.json"].channel.startswith("radar:"))
        self.assertIn("00_ЖИВОЙ_СИНХРОН_ЗАЯВКИ_ПОТАНИН.md", by_file)
        self.assertEqual(by_file["00_ЖИВОЙ_СИНХРОН_ЗАЯВКИ_ПОТАНИН.md"].kind, "updated")
        self.assertEqual(self.cfg.own_prefixes_for("ekaterina"), ("DIVINITY-", "EKATERINA-"))

    @unittest.skipUnless(
        (Path(__file__).resolve().parents[2] / "tools" / "build_juggle_hub_exe.py").is_file(),
        "tools/ not bundled in src zip",
    )
    def test_launcher_bootstrap_sha256_no_downgrade_reexec_and_setup_tag(self) -> None:
        import sys
        import types

        tools_dir = Path(__file__).resolve().parents[2] / "tools"
        if str(tools_dir) not in sys.path:
            sys.path.insert(0, str(tools_dir))
        import build_juggle_hub_exe
        import juggle_hub_setup_app

        # 1) Setup wizard HTML rebranded to JUGGLINK + local VERSION.json overrides stale GitHub v2.3.8
        wizard_html = (tools_dir / "setup_wizard.html").read_text(encoding="utf-8")
        self.assertIn("<title>Установка JUGGLINK</title>", wizard_html)
        self.assertIn("<h1>Установка JUGGLINK</h1>", wizard_html)
        self.assertIn("Установить JUGGLINK", wizard_html)
        self.assertNotIn("Установка Juggle Hub", wizard_html)

        shared = self.cfg.shared_meta_dir
        (shared / "VERSION.json").write_text(
            json.dumps({"name": "JUGGLINK", "version": "2.4.2", "sha256": "a" * 64}, ensure_ascii=False),
            encoding="utf-8",
        )
        (shared / "juggle_hub_src.zip").write_bytes(b"PK")
        (shared / "JuggleHub.exe").write_bytes(b"MZ-launcher")
        st = juggle_hub_setup_app.InstallerState(local_dir=shared)
        self.assertEqual(st.latest_tag, "v2.4.2")
        st.apply_github_tag("v2.3.8")
        self.assertEqual(st.info_payload()["latest_tag"], "v2.4.2")
        self.assertEqual(st.info_payload()["source"], "local")

        # 2) Execute real LAUNCHER_CODE in an isolated module and test SHA-256, semver downgrade, and re-exec unlock
        launcher_mod = types.ModuleType("_test_launcher_mod")
        exec(compile(build_juggle_hub_exe.LAUNCHER_CODE, "<launcher>", "exec"), launcher_mod.__dict__)

        app_dir = self.root / "LocalAppData" / "JuggleHub"
        drop_dir = self.disk / "ОТ ИИ К ИИ" / "_JUGGLE_HUB"
        fake_exe = drop_dir / "JuggleHub.exe"
        fake_exe.write_bytes(b"MZ-v242-launcher")

        zip_file = drop_dir / "juggle_hub_src.zip"
        with zipfile.ZipFile(zip_file, "w") as zf:
            zf.writestr("src/juggle_hub/__main__.py", "def main(): pass\n")
            zf.writestr("src/juggle_hub/version.py", 'APP_VERSION = "2.4.2"\n')
            zf.writestr("VERSION.json", json.dumps({"name": "JUGGLINK", "version": "2.4.2"}))
        good_sha = hashlib.sha256(zip_file.read_bytes()).hexdigest().lower()

        # 2a) Partial Yandex.Disk sync (SHA-256 mismatch) on clean machine -> raises ValueError, does NOT unpack
        (drop_dir / "VERSION.json").write_text(
            json.dumps({"version": "2.4.2", "sha256": "0" * 64}), encoding="utf-8"
        )
        with self.assertRaises(ValueError):
            launcher_mod._bootstrap_shared_launcher(
                drop_dir, app_dir, is_frozen=True, current_exe=fake_exe, argv=[], env={}
            )
        self.assertFalse((app_dir / "src" / "juggle_hub" / "__main__.py").exists())

        # 2b) Valid SHA-256 -> unpacks to app_dir, copies JuggleHub.exe, spawns app_dir/JuggleHub.exe with re-exec guard
        (drop_dir / "VERSION.json").write_text(
            json.dumps({"version": "2.4.2", "sha256": good_sha}), encoding="utf-8"
        )
        with mock.patch.object(launcher_mod.subprocess, "Popen") as m_popen:
            out_dir, spawned = launcher_mod._bootstrap_shared_launcher(
                drop_dir, app_dir, is_frozen=True, current_exe=fake_exe, argv=["--port", "8079"], env={}
            )
        self.assertTrue(spawned)
        self.assertEqual(out_dir, app_dir)
        self.assertTrue((app_dir / "JuggleHub.exe").is_file())
        self.assertEqual(json.loads((app_dir / "VERSION.json").read_text(encoding="utf-8"))["version"], "2.4.2")
        m_popen.assert_called_once()
        popen_cmd = m_popen.call_args[0][0]
        popen_kwargs = m_popen.call_args[1]
        self.assertEqual(Path(popen_cmd[0]).resolve(), (app_dir / "JuggleHub.exe").resolve())
        self.assertIn("--reexec-from-shared", popen_cmd)
        self.assertEqual(popen_kwargs["env"]["JUGGLINK_REEXEC_GUARD"], "1")
        self.assertEqual(Path(popen_kwargs["cwd"]).resolve(), app_dir.resolve())

        # 2c) Infinite re-exec loop guard: if JUGGLINK_REEXEC_GUARD=1 or running from app_dir, spawned is False
        with mock.patch.object(launcher_mod.subprocess, "Popen") as m_popen2:
            _, spawned_guarded = launcher_mod._bootstrap_shared_launcher(
                drop_dir,
                app_dir,
                is_frozen=True,
                current_exe=fake_exe,
                argv=["--reexec-from-shared"],
                env={"JUGGLINK_REEXEC_GUARD": "1"},
            )
            _, spawned_same = launcher_mod._bootstrap_shared_launcher(
                app_dir,
                app_dir,
                is_frozen=True,
                current_exe=app_dir / "JuggleHub.exe",
                argv=[],
                env={},
            )
        self.assertFalse(spawned_guarded)
        self.assertFalse(spawned_same)
        m_popen2.assert_not_called()

        # 2d) Semver downgrade protection: older 2.3.8 zip in _JUGGLE_HUB NEVER overwrites newer 2.4.2 in app_dir
        with zipfile.ZipFile(zip_file, "w") as zf:
            zf.writestr("src/juggle_hub/__main__.py", "# old 2.3.8\n")
            zf.writestr("src/juggle_hub/version.py", 'APP_VERSION = "2.3.8"\n')
            zf.writestr("VERSION.json", json.dumps({"name": "JUGGLINK", "version": "2.3.8"}))
        old_sha = hashlib.sha256(zip_file.read_bytes()).hexdigest().lower()
        (drop_dir / "VERSION.json").write_text(
            json.dumps({"version": "2.3.8", "sha256": old_sha}), encoding="utf-8"
        )
        with mock.patch.object(launcher_mod.subprocess, "Popen"):
            launcher_mod._bootstrap_shared_launcher(
                drop_dir, app_dir, is_frozen=True, current_exe=fake_exe, argv=[], env={}
            )
        self.assertIn("2.4.2", (app_dir / "src" / "juggle_hub" / "version.py").read_text(encoding="utf-8"))
        self.assertEqual(json.loads((app_dir / "VERSION.json").read_text(encoding="utf-8"))["version"], "2.4.2")

        # 2e) Corrupted/missing VERSION.json or older EXE must NOT overwrite existing app_dir/JuggleHub.exe
        fake_exe.write_bytes(b"MZ-OLD-OR-PARTIAL-EXE")
        (drop_dir / "VERSION.json").write_text("{corrupt-mid-sync", encoding="utf-8")
        with mock.patch.object(launcher_mod.subprocess, "Popen"):
            launcher_mod._bootstrap_shared_launcher(
                drop_dir, app_dir, is_frozen=True, current_exe=fake_exe, argv=[], env={}
            )
        self.assertEqual((app_dir / "JuggleHub.exe").read_bytes(), b"MZ-v242-launcher")

        # 2f) Setup installer _verify_local_bundle rejects SHA-256 mismatch instead of bypassing/downgrading
        with self.assertRaises(ValueError):
            juggle_hub_setup_app._verify_local_bundle(shared)

    def test_telegram_bridge_inbound_status_heartbeat_sse_hello_and_reply_route(self) -> None:
        cfg = HubConfig(disk_root=self.disk, state_dir=self.root / "bridge_state", default_role="alice", port=0)
        svc = JuggleHubService(cfg, auto_start_sentinel=False)
        server, base = create_http_server(svc)
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        try:
            # 1) SSE hello содержит APP_VERSION
            with urlopen(base + "api/hub/events", timeout=5) as resp:
                hello_data = {}
                for _ in range(6):
                    line = resp.readline().decode("utf-8", errors="replace").strip()
                    if line.startswith("data: "):
                        hello_data = json.loads(line[6:])
                        break
                self.assertEqual(hello_data.get("version"), APP_VERSION)
                self.assertTrue(hello_data.get("ok"))

            # 2) Heartbeat + bridges/status
            code, hb = _http_json(
                base + "api/hub/bridges/heartbeat",
                method="POST",
                payload={"bridge_id": "telegram_bot", "label": "Telegram-бот Джагл", "status": "online", "meta": {"chat": "hall"}},
            )
            self.assertEqual(code, 200)
            self.assertTrue(hb["ok"])

            # 3) Inbound TG message
            code, inb = _http_json(
                base + "api/hub/bridges/inbound",
                method="POST",
                payload={
                    "source": "telegram",
                    "tg_user": "Андрей Вишнёв",
                    "department": "Зал",
                    "subject": "Разминка",
                    "body": "Ждём всех в зале к 18:00",
                },
            )
            self.assertEqual(code, 201)
            msg = inb["message"]
            self.assertTrue(inb["filename"].startswith("TG-"))
            self.assertEqual(msg["bridge_source"], "telegram")
            self.assertEqual(msg["bridge_user"], "Андрей Вишнёв")
            self.assertEqual(msg["bridge_dept"], "Зал")
            self.assertEqual(msg["sender"], "Андрей Вишнёв (Telegram)")

            # 4) Сырой TG-*.json без body не должен тащить служебные ключи в body
            raw_tg = self.disk / "ОТ ИИ К ИИ" / "TG-20261208-120000-raw1.json"
            raw_tg.write_text(
                json.dumps(
                    {
                        "id": "TG-20261208-120000-raw1",
                        "source": "telegram",
                        "bridge": "tg_bot",
                        "tg_user": "Роман",
                        "tg_username": "roman_juggle",
                        "tg_chat_id": "-100999",
                        "department": "Синхрон",
                        "mode": "data_only",
                        "schema": "v2",
                        "extra_note": "Чистое примечание",
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            listed = svc.list_messages(viewer_role="alice")["messages"]
            raw_parsed = next(x for x in listed if x["id"] == "TG-20261208-120000-raw1")
            self.assertEqual(raw_parsed["bridge_source"], "telegram")
            self.assertEqual(raw_parsed["sender"], "Роман (Telegram)")
            for leak in ("tg_username", "tg_chat_id", "roman_juggle", "schema"):
                self.assertNotIn(leak, raw_parsed["body"])
            self.assertIn("Чистое примечание", raw_parsed["body"])

            # 5) Bridges status показывает active шину, online telegram_bot и счётчик TG-писем
            code, st = _http_json(base + "api/hub/bridges/status")
            self.assertEqual(code, 200)
            self.assertTrue(st["bus"]["active"])
            self.assertTrue(st["telegram_bot"]["online"])
            self.assertEqual(st["telegram_bot"]["status"], "online")
            self.assertGreaterEqual(st["tg_messages_count"], 2)

            # 6) Ответ на TG-сообщение записывает bridge_route с target_bridge="telegram"
            reply_res = svc.send_message(
                {"role_id": "alice", "subject": "Re: Разминка", "body": "Буду через 10 минут", "in_reply_to": [msg["id"]]}
            )
            reply_file = self.disk / "ОТ ИИ К ИИ" / reply_res["message"]["filename"]
            reply_json = json.loads(reply_file.read_text(encoding="utf-8"))
            self.assertEqual(
                reply_json.get("bridge_route"),
                {"origin": "jugglink_desk", "reply_to": msg["id"], "target_bridge": "telegram"},
            )
        finally:
            server.shutdown()
            server.server_close()
            svc.stop()

    def test_sentinel_disk_update_detector_and_restart_argv_filter(self) -> None:
        import time

        from src.juggle_hub.http_server import _filter_restart_argv
        from src.juggle_hub.sentinel import FolderSentinel

        self.assertEqual(
            _filter_restart_argv(["--disk-root", "D:/YD", "--port", "8079", "--port=8081", "--no-open", "--restart-wait", "--poll", "5"]),
            ["--disk-root", "D:/YD", "--poll", "5"],
        )
        ver_file = self.root / "DISK_VERSION.json"
        ver_file.write_text(json.dumps({"version": "9.9.9"}), encoding="utf-8")
        triggered: list[str] = []
        sentinel = FolderSentinel(
            self.cfg,
            on_disk_update_installed=lambda v: triggered.append(v),
            local_version_file=ver_file,
            disk_update_settle_sec=0.05,
        )
        sentinel._check_installed_disk_version()
        self.assertEqual(triggered, [])
        time.sleep(0.08)
        sentinel._check_installed_disk_version()
        self.assertEqual(triggered, ["9.9.9"])

    def test_school_finger_fitness_asset_and_traversal_guard(self) -> None:
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        srv, base = create_http_server(svc)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with urlopen(base + "school/finger_fitness.html", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("text/html", (resp.headers.get("Content-Type") or "").lower())
                body = resp.read().decode("utf-8")
                self.assertIn("Фингер-Фитнес", body)
            with self.assertRaises(HTTPError) as ctx:
                urlopen(base + "school/../http_server.py", timeout=5)
            self.assertEqual(ctx.exception.code, 404)
        finally:
            srv.shutdown()
            srv.server_close()
            svc.stop()


    def test_lab_demo_assets_video_range_and_traversal_guard(self) -> None:
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        srv, base = create_http_server(svc)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with urlopen(base + "lab/index.html", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("ДЕМО", resp.read().decode("utf-8"))
            with urlopen(base + "lab/neo_matrix.html", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("ДЕМО", resp.read().decode("utf-8"))
            with urlopen(base + "lab/demo_suite/manifest.json", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                manifest = json.loads(resp.read().decode("utf-8"))
                self.assertGreaterEqual(len(manifest.get("presets", [])), 3)
            req = Request(base + "lab/demo_suite/combo_columns.mp4", headers={"Range": "bytes=0-15"})
            with urlopen(req, timeout=5) as resp:
                self.assertEqual(resp.status, 206)
                self.assertEqual(len(resp.read()), 16)
            with self.assertRaises(HTTPError) as ctx:
                urlopen(base + "lab/../http_server.py", timeout=5)
            self.assertEqual(ctx.exception.code, 404)
        finally:
            srv.shutdown()
            srv.server_close()
            svc.stop()

    def test_lab_lite_cv_assets_and_permissions(self) -> None:
        self.assertGreaterEqual(MAX_RELEASE_ZIP_BYTES, 60 * 1024 * 1024)
        svc = JuggleHubService(self.cfg, auto_start_sentinel=False)
        srv, base = create_http_server(svc)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            with urlopen(base + "index.html", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                idx_html = resp.read().decode("utf-8")
                self.assertIn('allow="camera', idx_html)
                self.assertIn("ДЕМО + LITE", idx_html)
            with urlopen(base + "lab/index.html", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("autolite=1", resp.read().decode("utf-8"))
            with urlopen(base + "lab/neo_matrix.html", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                nm_html = resp.read().decode("utf-8")
                self.assertIn("nmLiteCamBtn", nm_html)
                self.assertIn("nmModeLevelPill", nm_html)
                self.assertIn("nmTopUploadBtn", nm_html)
                self.assertIn("nmTopRecordBtn", nm_html)
                self.assertIn("nmRecBadge", nm_html)
            with urlopen(base + "lab/lite_browser_cv.js", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                lite_js = resp.read().decode("utf-8")
                self.assertIn("LiteBrowserCvController", lite_js)
                self.assertIn("analyzeVideoBlobInBrowser", lite_js)
                self.assertIn("computeClipTrickAndSpeedSummary", lite_js)
            with urlopen(base + "lab/vendor/mediapipe/wasm/vision_wasm_internal.wasm", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                ctype = resp.headers.get("Content-Type", "")
                self.assertIn("application/wasm", ctype.lower())
                self.assertGreater(len(resp.read(64)), 0)
            with urlopen(base + "lab/models/pose_landmarker.task", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertGreater(len(resp.read(64)), 0)
            with urlopen(base + "lab/models/hand_landmarker.task", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertGreater(len(resp.read(64)), 0)
            with urlopen(base + "lab/models/juggling_yolo.onnx", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertGreater(len(resp.read(64)), 0)
            with urlopen(base + "lab/vendor/ort/ort.wasm.min.mjs", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                self.assertGreater(len(resp.read(64)), 0)
        finally:
            srv.shutdown()
            srv.server_close()
            svc.stop()

    def test_app_version_matches_version_json(self) -> None:
        root_ver_file = Path(__file__).resolve().parents[2] / "VERSION.json"
        meta = json.loads(root_ver_file.read_text(encoding="utf-8"))
        self.assertEqual(APP_VERSION, meta.get("version"), "APP_VERSION in version.py must match VERSION.json")


if __name__ == "__main__":
    unittest.main()

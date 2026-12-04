"""Автотесты модуля Juggle Hub (транспорт, сторож, медиа, прочтения, краш-логи 152-ФЗ, апдейтер)."""
from __future__ import annotations

import hashlib
import json
import tempfile
import threading
import unittest
import zipfile
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

from src.juggle_hub.config import HubConfig
from src.juggle_hub.diagnostics import sanitize_log_text
from src.juggle_hub.http_server import create_http_server
from src.juggle_hub.sentinel import FolderSentinel
from src.juggle_hub.service import JuggleHubService
from src.juggle_hub.updater import apply_update, check_local_update, check_updates, parse_semver
from src.juggle_hub.version import APP_VERSION


def _http_json(url: str, method: str = "GET", payload: dict | None = None) -> tuple[int, dict]:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = Request(url, data=data, headers=headers, method=method)
    try:
        with urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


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


if __name__ == "__main__":
    unittest.main()

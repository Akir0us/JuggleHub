"""Автотесты модуля Juggle Hub (транспорт, сторож, медиа, прочтения, краш-логи 152-ФЗ, апдейтер)."""
from __future__ import annotations

import json
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from src.juggle_hub.config import HubConfig
from src.juggle_hub.diagnostics import sanitize_log_text
from src.juggle_hub.http_server import create_http_server
from src.juggle_hub.sentinel import FolderSentinel
from src.juggle_hub.service import JuggleHubService
from src.juggle_hub.updater import parse_semver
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


if __name__ == "__main__":
    unittest.main()

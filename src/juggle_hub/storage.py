"""Файловый транспорт поверх папок Яндекс.Диска (строго data-only, атомарная запись)."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

from .config import HubConfig, ROLE_PRESETS
from .models import BridgeMessage, DocItem, scan_sensitive_text

TEMP_SUFFIXES = (".tmp", ".part", ".crdownload", ".jtmp", ".bak")
MESSAGE_SUFFIXES = (".json", ".md")


def is_temp_sync_file(path: Path) -> bool:
    name = path.name.lower()
    return (
        name.startswith(".")
        or name.startswith("~$")
        or any(name.endswith(sfx) for sfx in TEMP_SUFFIXES)
        or name.endswith(".draft.json")
    )


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _infer_role_from_name(filename: str, sender: str, members: Optional[List[Dict[str, str]]] = None) -> str:
    up = filename.upper()
    s_low = sender.lower()
    if members:
        for m in members:
            own = [p.strip().upper() for p in str(m.get("own_prefixes") or "").split(",") if p.strip()]
            pref = str(m.get("prefix") or "").upper()
            if pref:
                own.append(f"{pref}-")
            if any(up.startswith(p) for p in own):
                return str(m["id"])
        for m in members:
            if m.get("id") == "ai_bridge":
                continue
            first_word = str(m.get("label") or "").split(" ")[0].lower()
            if len(first_word) >= 3 and first_word in s_low:
                return str(m["id"])
    return "ai_bridge"


def _extract_body(payload: Dict[str, Any]) -> str:
    parts: List[str] = []
    for key in ("message", "summary", "body", "text", "note"):
        val = payload.get(key)
        if isinstance(val, str) and val.strip():
            parts.append(val.strip())
    if not parts:
        # Компактное человекочитаемое резюме остальных верхнеуровневых ключей
        skip = {
            "id", "date", "created_at", "from", "to", "type", "status", "mode",
            "no_auto_exec", "in_reply_to", "subject", "attachments", "sig",
            "source", "bridge", "tg_user", "tg_author", "telegram_user",
            "tg_username", "tg_chat_id", "department", "tg_topic",
            "channel_title", "schema", "bridge_route",
        }
        for k, v in payload.items():
            if k in skip:
                continue
            if isinstance(v, str) and v.strip():
                parts.append(f"{k}: {v.strip()}")
            elif isinstance(v, list) and v:
                items = "; ".join(str(x) for x in v[:4])
                parts.append(f"{k}: {items}")
    return "\n\n".join(parts) if parts else "(структурированный JSON — см. подробности)"


def _extract_title(md_path: Path) -> str:
    try:
        for line in md_path.read_text(encoding="utf-8", errors="ignore").splitlines()[:25]:
            s = line.strip()
            if s.startswith("# "):
                return s[2:].strip()
    except OSError:
        pass
    return md_path.stem


def _compute_msg_sig(payload: Dict[str, Any], secret_key: str) -> str:
    canonical = (
        f"{payload.get('id', '')}|{payload.get('created_at', '')}|"
        f"{payload.get('from', '')}|{payload.get('subject', '')}|{payload.get('message', '')}"
    )
    return hmac.new(secret_key.encode("utf-8"), canonical.encode("utf-8"), hashlib.sha256).hexdigest()[:24]


def _signing_key_for_role(role_id: str, raw_members: Optional[List[Dict[str, str]]]) -> str:
    if raw_members:
        for m in raw_members:
            if m.get("id") == role_id:
                ak = str(m.get("access_key") or "").strip()
                if ak:
                    return ak
                break
    return f"juggle-msg:{role_id}"


class BridgeStorage:
    """Чтение и безопасная атомарная запись писем моста, реестра участников и витрины документов."""

    def __init__(self, config: HubConfig) -> None:
        self.config = config

    def _load_members_raw(self) -> List[Dict[str, Any]]:
        """Загружает сырых участников из _JUGGLE_HUB/members.json (включая access_key) или базовые пресеты."""
        merged: Dict[str, Dict[str, Any]] = {}
        mf = self.config.members_file
        if mf.exists():
            try:
                raw = json.loads(mf.read_text(encoding="utf-8"))
                items = raw.get("members", []) if isinstance(raw, dict) else []
                for item in items:
                    if isinstance(item, dict) and item.get("id") and item.get("prefix") and item.get("label"):
                        mid = str(item["id"]).strip().lower()
                        merged[mid] = {
                            "id": mid,
                            "label": str(item["label"]).strip(),
                            "prefix": str(item["prefix"]).strip().upper(),
                            "from_name": str(item.get("from_name") or item["label"]).strip(),
                            "own_prefixes": str(item.get("own_prefixes") or f"{str(item['prefix']).strip().upper()}-"),
                            "access_key": str(item.get("access_key") or "").strip(),
                            "demo_prefill": bool(item.get("demo_prefill")),
                            "custom": "true",
                        }
            except Exception:
                pass
        if not merged:
            return [{**v, "access_key": "", "demo_prefill": False, "custom": "false"} for v in ROLE_PRESETS.values()]
        if "ai_bridge" not in merged:
            merged["ai_bridge"] = {**ROLE_PRESETS["ai_bridge"], "access_key": "", "demo_prefill": False, "custom": "false"}
        return list(merged.values())

    @staticmethod
    def _to_public_member(member: Dict[str, Any]) -> Dict[str, str]:
        """Возвращает публичную карточку участника без сырого ключа доступа (кроме стартового demo_prefill)."""
        ak = str(member.get("access_key") or "").strip()
        has_key = "true" if ak else "false"
        prefill_key = ak if (bool(member.get("demo_prefill")) and ak) else ""
        return {
            "id": str(member["id"]),
            "label": str(member["label"]),
            "prefix": str(member["prefix"]),
            "from_name": str(member["from_name"]),
            "own_prefixes": str(member["own_prefixes"]),
            "custom": str(member.get("custom", "true")),
            "has_key": has_key,
            "prefill_key": prefill_key,
        }

    def _write_members_file(self, raw_members: List[Dict[str, Any]]) -> None:
        """Атомарно сохраняет пользовательских участников (вместе с ключами доступа) в members.json."""
        payload_members: List[Dict[str, Any]] = []
        for m in raw_members:
            if m.get("custom") != "true":
                continue
            entry: Dict[str, Any] = {
                "id": m["id"],
                "label": m["label"],
                "prefix": m["prefix"],
                "from_name": m["from_name"],
                "own_prefixes": m["own_prefixes"],
            }
            ak = str(m.get("access_key") or "").strip()
            if ak:
                entry["access_key"] = ak
            if bool(m.get("demo_prefill")):
                entry["demo_prefill"] = True
            payload_members.append(entry)
        self._atomic_write_text(
            self.config.members_file,
            json.dumps(
                {
                    "mode": "data_only",
                    "no_auto_exec": True,
                    "updated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
                    "members": payload_members,
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
        )

    def _validate_access_key(self, raw_key: str, *, required: bool = False, strip_ok: bool = False) -> str:
        val = "" if raw_key is None else str(raw_key)
        if not strip_ok and val and val != val.strip():
            raise ValueError("Ключ доступа не должен начинаться или заканчиваться пробелом.")
        clean = val.strip()
        if not clean:
            if required:
                raise ValueError("Ключ доступа должен содержать от 2 до 32 символов.")
            return ""
        if len(clean) < 2 or len(clean) > 32:
            raise ValueError("Ключ доступа должен содержать от 2 до 32 символов.")
        if scan_sensitive_text(clean, extra_terms=self.config.extra_sensitive_terms):
            raise ValueError("Предохранитель 152-ФЗ: не указывайте секреты или паспортные данные в ключе доступа.")
        return clean

    def list_members(self) -> List[Dict[str, str]]:
        """Возвращает публичный список участников из _JUGGLE_HUB/members.json (без access_key)."""
        return [self._to_public_member(m) for m in self._load_members_raw()]

    def add_member(
        self,
        label: str,
        prefix: str,
        from_name: Optional[str] = None,
        access_key: str = "",
    ) -> Dict[str, Any]:
        """Добавляет нового участника в общий файл _JUGGLE_HUB/members.json (сохраняя ключи всех участников)."""
        lbl = label.strip()
        pref = re.sub(r"[^A-Za-z0-9_]", "", prefix.strip().upper())
        if len(lbl) < 2 or len(lbl) > 80:
            raise ValueError("Укажите имя и роль участника (от 2 до 80 символов).")
        if not re.fullmatch(r"[A-Z][A-Z0-9_]{1,11}", pref):
            raise ValueError("Префикс должен начинаться с латинской буквы и содержать 2–12 символов (A-Z, 0-9, _).")
        if scan_sensitive_text(lbl, extra_terms=self.config.extra_sensitive_terms):
            raise ValueError("Предохранитель 152-ФЗ: не указывайте секреты или паспортные данные в имени.")
        clean_key = self._validate_access_key(access_key, required=False, strip_ok=False)

        current_raw = self._load_members_raw()
        if any(m["prefix"].upper() == pref or m["id"] == pref.lower() for m in current_raw):
            raise ValueError(f"Участник с префиксом «{pref}» уже существует.")

        new_item = {
            "id": pref.lower(),
            "label": lbl,
            "prefix": pref,
            "from_name": (from_name or lbl).strip(),
            "own_prefixes": f"{pref}-",
            "access_key": clean_key,
            "custom": "true",
        }
        current_raw.append(new_item)
        self._write_members_file(current_raw)
        return {"ok": True, "member": self._to_public_member(new_item), "members": self.list_members()}

    def verify_access_key(self, role_id: str, access_key: str = "") -> Dict[str, Any]:
        """Проверяет ключ доступа профиля (Замок и ключик)."""
        rid = re.sub(r"[^a-z0-9_]", "", str(role_id or "").strip().lower())
        if not rid:
            raise ValueError("Участник не найден.")
        target = next((m for m in self._load_members_raw() if m["id"] == rid), None)
        if not target:
            raise ValueError("Участник не найден.")
        expected = str(target.get("access_key") or "").strip()
        if expected:
            provided = str(access_key or "").strip()
            if not hmac.compare_digest(expected, provided):
                return {"ok": False, "error": "Неверный ключ доступа 🔑"}
        return {"ok": True, "role": self._to_public_member(target), "has_key": bool(expected)}

    def set_access_key(self, role_id: str, current_key: str, new_key: str) -> Dict[str, Any]:
        """Устанавливает или меняет ключ доступа участника в _JUGGLE_HUB/members.json."""
        rid = re.sub(r"[^a-z0-9_]", "", str(role_id or "").strip().lower())
        if not rid:
            raise ValueError("Участник не найден.")
        raw_members = self._load_members_raw()
        target = next((m for m in raw_members if m["id"] == rid), None)
        if not target:
            raise ValueError("Участник не найден.")
        expected = str(target.get("access_key") or "").strip()
        if expected and not hmac.compare_digest(expected, str(current_key or "").strip()):
            raise PermissionError("Текущий ключ доступа неверный.")
        clean_new = self._validate_access_key(new_key, required=True, strip_ok=True)
        target["access_key"] = clean_new
        target["demo_prefill"] = False
        target["custom"] = "true"
        self._write_members_file(raw_members)
        return {"ok": True, "role_id": rid, "has_key": True}

    def _norm_role(self, role_id: Optional[str]) -> str:
        raw = (role_id or self.config.default_role or "member").strip().lower()
        return re.sub(r"[^a-z0-9_]", "", raw) or "member"

    def load_all_read_receipts(self) -> Dict[str, Set[str]]:
        """Загружает персональные отметки прочтения (локальный кеш + общий _JUGGLE_HUB/read_receipts/<role>.json)."""
        out: Dict[str, Set[str]] = {}
        f = self.config.read_state_file
        if f.exists():
            try:
                data = json.loads(f.read_text(encoding="utf-8"))
                by_role = data.get("by_role")
                if isinstance(by_role, dict):
                    for rid, ids in by_role.items():
                        if isinstance(ids, list):
                            out.setdefault(self._norm_role(rid), set()).update(str(x) for x in ids)
                elif isinstance(data.get("read_ids"), list):
                    out.setdefault(self._norm_role(self.config.default_role), set()).update(
                        str(x) for x in data["read_ids"]
                    )
            except Exception:
                pass
        rdir = self.config.read_receipts_dir
        if rdir.exists():
            for rf in sorted(rdir.glob("*.json")):
                if is_temp_sync_file(rf):
                    continue
                try:
                    rdata = json.loads(rf.read_text(encoding="utf-8"))
                    rid = self._norm_role(str(rdata.get("role_id") or rf.stem))
                    ids = rdata.get("read_ids") or []
                    if isinstance(ids, list):
                        out.setdefault(rid, set()).update(str(x) for x in ids)
                except Exception:
                    continue
        return out

    def load_read_markers(self, role_id: Optional[str] = None) -> Set[str]:
        return set(self.load_all_read_receipts().get(self._norm_role(role_id), set()))

    def mark_read(self, msg_ids: Any, role_id: Optional[str] = None) -> Set[str]:
        """Помечает одно или несколько сообщений прочитанными для конкретной роли (локально + в Яндекс.Диске)."""
        rid = self._norm_role(role_id)
        items = [msg_ids] if isinstance(msg_ids, str) else list(msg_ids or [])
        clean = [str(x).strip() for x in items if str(x).strip()]
        all_rec = self.load_all_read_receipts()
        role_set = all_rec.setdefault(rid, set())
        before = len(role_set)
        role_set.update(clean)
        if len(role_set) == before and (self.config.read_receipts_dir / f"{rid}.json").exists():
            return role_set

        now_iso = datetime.now().astimezone().isoformat(timespec="seconds")
        self.config.state_dir.mkdir(parents=True, exist_ok=True)
        self._atomic_write_text(
            self.config.read_state_file,
            json.dumps(
                {
                    "by_role": {k: sorted(v) for k, v in all_rec.items()},
                    "read_ids": sorted(role_set),
                    "updated_at": now_iso,
                },
                ensure_ascii=False,
                indent=2,
            ),
        )
        if self.config.bridge_dir.exists():
            rdir = self.config.read_receipts_dir
            rdir.mkdir(parents=True, exist_ok=True)
            self._atomic_write_text(
                rdir / f"{rid}.json",
                json.dumps(
                    {
                        "role_id": rid,
                        "mode": "data_only",
                        "no_auto_exec": True,
                        "updated_at": now_iso,
                        "read_ids": sorted(role_set),
                    },
                    ensure_ascii=False,
                    indent=2,
                )
                + "\n",
            )
        return role_set

    def list_messages(
        self,
        sender_filter: Optional[str] = None,
        query: Optional[str] = None,
        viewer_role: Optional[str] = None,
    ) -> List[BridgeMessage]:
        bdir = self.config.bridge_dir
        if not bdir.exists():
            return []
        viewer = self._norm_role(viewer_role)
        receipts = self.load_all_read_receipts()
        viewer_read = receipts.get(viewer, set())
        raw_members = self._load_members_raw()
        messages: List[BridgeMessage] = []
        for f in sorted(bdir.iterdir()):
            if not f.is_file() or is_temp_sync_file(f):
                continue
            if f.suffix.lower() not in MESSAGE_SUFFIXES:
                continue
            msg = self._parse_message_file(f, viewer_read, raw_members)
            if not msg:
                continue
            msg.read_by = sorted(r for r, ids in receipts.items() if msg.id in ids and r != msg.sender_role)
            msg.is_read = (msg.sender_role == viewer) or (msg.id in viewer_read)
            if sender_filter and sender_filter != "all" and msg.sender_role != sender_filter:
                continue
            if query:
                q = query.strip().lower()
                hay = f"{msg.id} {msg.sender} {msg.subject} {msg.body} {msg.filename}".lower()
                if q not in hay:
                    continue
            messages.append(msg)
        messages.sort(key=lambda m: (m.timestamp_iso, m.filename), reverse=True)
        return messages

    def _parse_message_file(
        self, f: Path, read_ids: Set[str], members: Optional[List[Dict[str, str]]] = None
    ) -> Optional[BridgeMessage]:
        try:
            st = f.stat()
            mtime_iso = datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).astimezone().isoformat(timespec="seconds")
            h_short = sha256_file(f)[:12]
        except OSError:
            return None

        if f.suffix.lower() == ".json":
            try:
                raw = json.loads(f.read_text(encoding="utf-8"))
                if not isinstance(raw, dict):
                    raw = {"message": str(raw)}
            except Exception as exc:
                raw = {"message": f"Ошибка чтения JSON: {exc}"}
            msg_id = str(raw.get("id") or f.stem)
            raw_src = str(raw.get("source") or raw.get("bridge") or "").strip().lower()
            fname_up = f.name.upper()
            is_tg = raw_src in {"telegram", "tg", "tg_bot", "jugglink_tg"} or fname_up.startswith(
                ("TG-", "BOT_OUT_", "TG_IN_", "JUGGLINK_TG-")
            )
            bridge_user = str(raw.get("tg_user") or raw.get("tg_author") or raw.get("telegram_user") or "").strip()
            bridge_dept = str(raw.get("department") or raw.get("tg_topic") or raw.get("channel_title") or "").strip()
            raw_from = str(raw.get("from") or "").strip()
            if is_tg:
                bridge_source = "telegram"
                if bridge_user:
                    sender = raw_from if ("(telegram)" in raw_from.lower() and bridge_user.lower() in raw_from.lower()) else f"{bridge_user} (Telegram)"
                else:
                    sender = raw_from or "Telegram-мост"
            else:
                bridge_source = raw_src
                sender = raw_from or bridge_user or "Неизвестный отправитель"
            to_val = raw.get("to") or []
            recipients = [str(x) for x in to_val] if isinstance(to_val, list) else [str(to_val)]
            reply_val = raw.get("in_reply_to") or []
            in_reply = [str(x) for x in reply_val] if isinstance(reply_val, list) else [str(reply_val)]
            att_val = raw.get("attachments") or []
            attachments = [x if isinstance(x, dict) else str(x) for x in att_val] if isinstance(att_val, list) else [str(att_val)]
            subject = str(raw.get("subject") or raw.get("type") or msg_id)
            created_at = str(raw.get("created_at") or "")
            ts_iso = created_at if len(created_at) >= 19 else mtime_iso
            sender_role = _infer_role_from_name(f.name, "" if is_tg else sender, members)
            if not bridge_source and sender_role == "ai_bridge":
                bridge_source = "ai_bridge"
            sig_val = str(raw.get("sig") or "").strip()
            if not sig_val:
                integrity_status = "legacy"
            else:
                expected_sig = _compute_msg_sig(raw, _signing_key_for_role(sender_role, members))
                integrity_status = "verified" if hmac.compare_digest(sig_val, expected_sig) else "tampered"
            return BridgeMessage(
                id=msg_id,
                filename=f.name,
                date=str(raw.get("date") or ts_iso[:10]),
                timestamp_iso=ts_iso,
                sender=sender,
                sender_role=sender_role,
                recipients=recipients,
                msg_type=str(raw.get("type") or "message"),
                subject=subject,
                body=_extract_body(raw),
                status=str(raw.get("status") or "received"),
                in_reply_to=in_reply,
                attachments=attachments,
                mode=str(raw.get("mode") or "data_only"),
                no_auto_exec=bool(raw.get("no_auto_exec", True)),
                size_bytes=st.st_size,
                sha256_short=h_short,
                is_read=(msg_id in read_ids),
                integrity_status=integrity_status,
                bridge_source=bridge_source,
                bridge_user=bridge_user,
                bridge_dept=bridge_dept,
                raw_preview=raw,
            )

        # Markdown-письмо в корне моста
        txt = f.read_text(encoding="utf-8", errors="ignore")
        title = _extract_title(f)
        return BridgeMessage(
            id=f.stem,
            filename=f.name,
            date=mtime_iso[:10],
            timestamp_iso=mtime_iso,
            sender="Участник моста (Markdown)",
            sender_role=_infer_role_from_name(f.name, "", members),
            recipients=["Команда Джагл / Нейроку"],
            msg_type="markdown_note",
            subject=title,
            body=txt[:4000],
            status="received",
            size_bytes=st.st_size,
            sha256_short=h_short,
            is_read=(f.stem in read_ids),
            raw_preview={"markdown": txt[:8000]},
        )

    def send_message(
        self,
        role_id: str,
        subject: str,
        body: str,
        recipients: Optional[List[str]] = None,
        msg_type: str = "juggle_chat_message",
        in_reply_to: Optional[List[str]] = None,
        attachments: Optional[List[str]] = None,
        allow_sensitive: bool = False,
    ) -> Dict[str, Any]:
        """Атомарно записывает новое письмо в корень ОТ ИИ К ИИ (data-only JSON)."""
        subject_clean = subject.strip()
        body_clean = body.strip()
        atts = list(attachments or [])
        if not body_clean and not atts:
            raise ValueError("Текст сообщения не может быть пустым.")
        if not subject_clean:
            if body_clean:
                subject_clean = body_clean.splitlines()[0][:80]
            else:
                first = atts[0]
                fname = first.get("name", "файл") if isinstance(first, dict) else str(first)
                subject_clean = f"📎 {fname[:70]}"

        warnings = scan_sensitive_text(
            f"{subject_clean}\n{body_clean}",
            extra_terms=self.config.extra_sensitive_terms,
        )
        if warnings and not allow_sensitive:
            raise ValueError(f"Предохранитель 152-ФЗ/секретов: обнаружено ({', '.join(warnings)}). Очистите текст или подтвердите отправку.")

        raw_members = self._load_members_raw()
        members_map = {m["id"]: m for m in raw_members}
        role = members_map.get(role_id) or (raw_members[0] if raw_members else ROLE_PRESETS["member"])
        now = datetime.now().astimezone()
        stamp = now.strftime("%Y%m%d-%H%M%S")
        suffix = secrets.token_hex(2)
        msg_id = f"{role['prefix']}-{stamp}-{suffix}"
        filename = f"{msg_id}.json"

        bdir = self.config.bridge_dir
        bdir.mkdir(parents=True, exist_ok=True)
        target = bdir / filename

        reply_list = [str(x).strip() for x in (in_reply_to or []) if str(x).strip()]
        reply_to_val = reply_list[0] if reply_list else ""
        target_bridge = ""
        if reply_list:
            if any(r.upper().startswith(("TG-", "BOT_OUT_", "TG_IN_", "JUGGLINK_TG-")) for r in reply_list):
                target_bridge = "telegram"
            else:
                for existing in self.list_messages():
                    if existing.id in reply_list and existing.bridge_source:
                        target_bridge = existing.bridge_source
                        break
        if not target_bridge:
            if any("telegram" in str(r).lower() for r in (recipients or [])):
                target_bridge = "telegram"
            else:
                target_bridge = "ai_bridge"

        payload: Dict[str, Any] = {
            "id": msg_id,
            "date": now.strftime("%Y-%m-%d"),
            "created_at": now.isoformat(timespec="seconds"),
            "from": role["from_name"],
            "to": recipients or ["Команда Джагл / Нейроку", "ИИ-мост"],
            "type": msg_type,
            "subject": subject_clean,
            "message": body_clean,
            "in_reply_to": reply_list,
            "attachments": attachments or [],
            "bridge_route": {
                "origin": "jugglink_desk",
                "reply_to": reply_to_val,
                "target_bridge": target_bridge,
            },
            "mode": "data_only",
            "no_auto_exec": True,
            "status": "sent",
        }
        payload["sig"] = _compute_msg_sig(payload, _signing_key_for_role(str(role["id"]), raw_members))
        self._atomic_write_text(target, json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
        try:
            os.chmod(target, 0o444)
        except OSError:
            pass
        self.mark_read(msg_id, role_id=role_id)
        parsed = self._parse_message_file(target, self.load_read_markers(role_id), raw_members)
        if parsed:
            parsed.is_read = True
            parsed.read_by = []
        return {"ok": True, "message": parsed.to_dict() if parsed else payload, "warnings": warnings}

    def list_docs(self) -> List[DocItem]:
        ddir = self.config.docs_dir
        if not ddir.exists():
            return []
        items: List[DocItem] = []
        for f in sorted(ddir.rglob("*")):
            if not f.is_file() or is_temp_sync_file(f):
                continue
            if f.suffix.lower() not in {".md", ".txt", ".json"}:
                continue
            rel = f.relative_to(ddir).as_posix()
            section = "reference" if "_справочно" in rel.lower() or "_archive" in rel.lower() else "active"
            st = f.stat()
            items.append(
                DocItem(
                    rel_path=rel,
                    name=f.name,
                    section=section,
                    size_bytes=st.st_size,
                    modified_iso=datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).astimezone().isoformat(timespec="seconds"),
                    sha256_short=sha256_file(f)[:12],
                    title=_extract_title(f) if f.suffix.lower() == ".md" else f.name,
                )
            )
        items.sort(key=lambda d: (0 if d.section == "active" else 1, d.rel_path))
        return items

    def read_doc(self, rel_path: str) -> Dict[str, Any]:
        ddir = self.config.docs_dir.resolve()
        candidate = (ddir / rel_path).resolve()
        if not candidate.is_relative_to(ddir) or not candidate.is_file():
            raise FileNotFoundError("Документ не найден или путь вне витрины.")
        text = candidate.read_text(encoding="utf-8", errors="replace")
        st = candidate.stat()
        return {
            "rel_path": candidate.relative_to(ddir).as_posix(),
            "name": candidate.name,
            "title": _extract_title(candidate) if candidate.suffix.lower() == ".md" else candidate.name,
            "size_bytes": st.st_size,
            "modified_iso": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).astimezone().isoformat(timespec="seconds"),
            "sha256_short": sha256_file(candidate)[:12],
            "content": text,
        }

    def list_radar_files(self, limit_per_dir: int = 12) -> Dict[str, List[Dict[str, Any]]]:
        result: Dict[str, List[Dict[str, Any]]] = {}
        for key, folder in self.config.radar_dirs.items():
            entries: List[Dict[str, Any]] = []
            if folder.exists():
                files = [f for f in folder.rglob("*") if f.is_file() and not is_temp_sync_file(f)]
                files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
                for f in files[:limit_per_dir]:
                    st = f.stat()
                    entries.append(
                        {
                            "rel_path": f.relative_to(folder).as_posix(),
                            "name": f.name,
                            "size_bytes": st.st_size,
                            "modified_iso": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).astimezone().isoformat(timespec="seconds"),
                        }
                    )
            result[key] = entries
        return result

    def write_bridge_heartbeat(self, data: Dict[str, Any]) -> Dict[str, Any]:
        raw_id = str(data.get("bridge_id") or "telegram_bot").strip()
        bridge_id = re.sub(r"[^A-Za-z0-9_-]+", "_", raw_id).strip("_") or "telegram_bot"
        now_iso = datetime.now().astimezone().isoformat(timespec="seconds")
        payload: Dict[str, Any] = {
            "bridge_id": bridge_id,
            "label": str(data.get("label") or ("Telegram-бот JUGGLINK" if bridge_id == "telegram_bot" else bridge_id)).strip(),
            "status": str(data.get("status") or "online").strip() or "online",
            "updated_at": str(data.get("updated_at") or now_iso).strip(),
            "meta": data.get("meta") if isinstance(data.get("meta"), dict) else {},
        }
        target = self.config.bridge_heartbeat_dir / f"{bridge_id}.json"
        self._atomic_write_text(target, json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
        return payload

    def list_bridge_heartbeats(self, stale_after_sec: int = 300) -> List[Dict[str, Any]]:
        hb_dir = self.config.bridge_heartbeat_dir
        if not hb_dir.exists():
            return []
        now_ts = datetime.now(timezone.utc).timestamp()
        items: List[Dict[str, Any]] = []
        for f in sorted(hb_dir.glob("*.json")):
            if is_temp_sync_file(f):
                continue
            try:
                st = f.stat()
                raw = json.loads(f.read_text(encoding="utf-8"))
                if not isinstance(raw, dict):
                    continue
            except Exception:
                continue
            ref_ts = st.st_mtime
            updated_at = str(raw.get("updated_at") or "").strip()
            if updated_at:
                try:
                    dt = datetime.fromisoformat(updated_at)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    ref_ts = dt.timestamp()
                except ValueError:
                    pass
            age_sec = max(0, int(now_ts - ref_ts))
            is_online = age_sec <= stale_after_sec
            items.append({
                "bridge_id": str(raw.get("bridge_id") or f.stem),
                "label": str(raw.get("label") or f.stem),
                "status": "online" if is_online else "standby",
                "online": is_online,
                "reported_status": str(raw.get("status") or ""),
                "updated_at": updated_at or datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).astimezone().isoformat(timespec="seconds"),
                "age_sec": age_sec,
                "meta": raw.get("meta") if isinstance(raw.get("meta"), dict) else {},
            })
        return items

    def save_inbound_bridge_message(self, data: Dict[str, Any]) -> Dict[str, Any]:
        body_clean = str(data.get("body") or data.get("message") or data.get("text") or "").strip()
        atts = list(data.get("attachments") or [])
        if not body_clean and not atts:
            raise ValueError("Текст входящего мостового сообщения не может быть пустым.")
        subject_clean = str(data.get("subject") or "").strip() or (body_clean.splitlines()[0][:80] if body_clean else "Вложение Telegram")
        warnings = scan_sensitive_text(f"{subject_clean}\n{body_clean}", extra_terms=self.config.extra_sensitive_terms)
        if warnings and not bool(data.get("allow_sensitive", False)):
            raise ValueError(f"Предохранитель 152-ФЗ/секретов: обнаружено ({', '.join(warnings)}).")
        now = datetime.now().astimezone()
        msg_id = f"TG-{now.strftime('%Y%m%d-%H%M%S')}-{secrets.token_hex(2)}"
        tg_user = str(data.get("tg_user") or data.get("tg_author") or data.get("telegram_user") or "").strip()
        dept = str(data.get("department") or data.get("tg_topic") or data.get("channel_title") or "").strip()
        reply_raw = data.get("reply_to") if data.get("reply_to") is not None else data.get("in_reply_to")
        if isinstance(reply_raw, list):
            in_reply = [str(x).strip() for x in reply_raw if str(x).strip()]
        elif isinstance(reply_raw, str) and reply_raw.strip():
            in_reply = [reply_raw.strip()]
        else:
            in_reply = []
        payload: Dict[str, Any] = {
            "id": msg_id,
            "date": now.strftime("%Y-%m-%d"),
            "created_at": now.isoformat(timespec="seconds"),
            "source": str(data.get("source") or "telegram").strip() or "telegram",
            "tg_user": tg_user,
            "department": dept,
            "from": f"{tg_user} (Telegram)" if tg_user else "Telegram-мост",
            "to": data.get("to") or data.get("recipients") or ["Команда Джагл / Нейроку"],
            "type": str(data.get("type") or "telegram_bridge_message"),
            "subject": subject_clean,
            "message": body_clean,
            "in_reply_to": in_reply,
            "attachments": atts,
            "mode": "data_only",
            "no_auto_exec": True,
            "status": "received",
        }
        target = self.config.bridge_dir / f"{msg_id}.json"
        self._atomic_write_text(target, json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
        parsed = self._parse_message_file(target, set(), self._load_members_raw())
        return {"ok": True, "message": parsed.to_dict() if parsed else payload, "filename": target.name}

    @staticmethod
    def _atomic_write_text(target: Path, content: str) -> None:
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f".{target.name}.{secrets.token_hex(4)}.jtmp")
        with tmp.open("w", encoding="utf-8", newline="\n") as fh:
            fh.write(content)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, target)

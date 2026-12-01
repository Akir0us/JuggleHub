"""Сборка компактного пакета синхронизации между ИИ-моделями (JIT STATE_PASSPORT)."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List

from .models import BridgeMessage, DocItem


def build_sync_digest(
    messages: List[BridgeMessage],
    docs: List[DocItem],
    sentinel_status: Dict[str, Any],
    disk_root: str,
) -> Dict[str, Any]:
    """Генерирует структурированный JSON + Markdown-дайджест для мгновенного входа любой модели."""
    now_iso = datetime.now().astimezone().isoformat(timespec="seconds")
    latest_msgs = messages[:8]
    unread_count = sum(1 for m in messages if not m.is_read)
    active_docs = [d for d in docs if d.section == "active"]

    # Определяем последнее сообщение каждой стороны (модели/участника)
    last_by_role: Dict[str, Dict[str, str]] = {}
    for m in messages:
        if m.sender_role not in last_by_role:
            last_by_role[m.sender_role] = {
                "id": m.id,
                "date": m.date,
                "sender": m.sender,
                "subject": m.subject,
                "filename": m.filename,
            }

    lines = [
        "<!-- STATE_PASSPORT",
        "СИСТЕМА: Juggle Hub — Синхрон моделей НРООСЖ «Джагл» / «Нейроку»",
        f"ОБНОВЛЕНО: {now_iso}",
        f"ПИСЕМ В МОСТЕ: {len(messages)} (непрочитано локально: {unread_count})",
        f"АКТУАЛЬНЫХ ДОКУМЕНТОВ: {len(active_docs)}",
        f"СТОРОЖ ПАПОК: {'активен' if sentinel_status.get('running') else 'ручной режим'} (отслеживается файлов: {sentinel_status.get('tracked_files', 0)})",
        "-->",
        "",
        "# Дайджест синхронизации моделей (Juggle Hub)",
        "",
        "## Последние сигналы по сторонам",
    ]
    for role_key, info in last_by_role.items():
        lines.append(f"- **{role_key}** ({info['date']}): `{info['filename']}` — {info['subject']}")

    lines.append("")
    lines.append("## Свежие письма моста (`ОТ ИИ К ИИ`)")
    for m in latest_msgs:
        snippet = m.body.replace("\n", " ")[:180]
        lines.append(f"- `{m.filename}` [{m.date}] **{m.sender}**: {m.subject} — {snippet}")

    lines.append("")
    lines.append("## Актуальная витрина документов (`НЕЙРОКУ_ДОКУМЕНТАЦИЯ`)")
    for d in active_docs:
        lines.append(f"- `{d.rel_path}` (`sha:{d.sha256_short}`) — {d.title}")

    md_text = "\n".join(lines) + "\n"
    return {
        "generated_at": now_iso,
        "disk_root": disk_root,
        "mode": "data_only",
        "no_auto_exec": True,
        "stats": {
            "total_messages": len(messages),
            "unread_messages": unread_count,
            "active_docs": len(active_docs),
            "reference_docs": len(docs) - len(active_docs),
        },
        "last_by_role": last_by_role,
        "latest_messages": [
            {
                "id": m.id,
                "filename": m.filename,
                "date": m.date,
                "sender": m.sender,
                "sender_role": m.sender_role,
                "subject": m.subject,
                "status": m.status,
                "sha256_short": m.sha256_short,
            }
            for m in latest_msgs
        ],
        "active_docs": [d.to_dict() for d in active_docs],
        "markdown": md_text,
    }

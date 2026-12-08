"""Модели данных и предохранитель 152-ФЗ / секретов для Juggle Hub."""
from __future__ import annotations

import re
from dataclasses import dataclass, field, asdict
from typing import Any, Dict, List, Optional

# Мягкий предохранитель перед отправкой в общую папку Яндекс.Диска
SENSITIVE_PATTERNS: List[tuple[str, re.Pattern[str]]] = [
    ("API-ключ / токен", re.compile(r"(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|bot\d{8,}:[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,})")),
    ("Приватный ключ", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("Пароль в открытом виде", re.compile(r"(password|пароль)\s*[:=]\s*\S{4,}", re.I)),
    ("Паспортные данные / СНИЛС", re.compile(r"(паспорт\s+РФ|серия\s+\d{4}\s+номер\s+\d{6}|СНИЛС\s*[:№]?\s*\d{3}-\d{3}-\d{3})", re.I)),
]


def scan_sensitive_text(text: str, extra_terms: Optional[List[str]] = None) -> List[str]:
    """Возвращает список сработавших предупреждений (пустой список = чисто)."""
    warnings: List[str] = []
    if not text:
        return warnings
    for label, pat in SENSITIVE_PATTERNS:
        if pat.search(text):
            warnings.append(label)
    if extra_terms:
        low = text.lower()
        for term in extra_terms:
            if term and term.lower() in low:
                warnings.append("Защищённый термин рабочего пространства")
                break
    return warnings


@dataclass
class BridgeMessage:
    """Нормализованное представление письма из корня ОТ ИИ К ИИ."""

    id: str
    filename: str
    date: str
    timestamp_iso: str
    sender: str
    sender_role: str
    recipients: List[str]
    msg_type: str
    subject: str
    body: str
    status: str = "received"
    in_reply_to: List[str] = field(default_factory=list)
    attachments: List[Any] = field(default_factory=list)
    resolved_media: List[Dict[str, Any]] = field(default_factory=list)
    mode: str = "data_only"
    no_auto_exec: bool = True
    size_bytes: int = 0
    sha256_short: str = ""
    is_read: bool = False
    read_by: List[str] = field(default_factory=list)
    integrity_status: str = "legacy"
    bridge_source: str = ""
    bridge_user: str = ""
    bridge_dept: str = ""
    raw_preview: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class DocItem:
    """Карточка документа из витрины НЕЙРОКУ_ДОКУМЕНТАЦИЯ."""

    rel_path: str
    name: str
    section: str  # "active" | "reference"
    size_bytes: int
    modified_iso: str
    sha256_short: str
    title: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class SentinelEvent:
    """Событие фонового сторожа папок Яндекс.Диска."""

    timestamp_iso: str
    kind: str  # "new" | "updated" | "removed"
    channel: str  # "bridge" | "docs" | "radar:<key>"
    filename: str
    rel_path: str
    size_bytes: int
    sha256_short: str
    is_own: bool = False
    summary: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

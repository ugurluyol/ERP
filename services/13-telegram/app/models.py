from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import BigInteger, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TelegramDriver(Base):
    """Company driver connected to the shared U YOL Telegram Bot (strictly tenant-isolated)."""

    __tablename__ = "telegram_drivers"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), default="")
    truck_plate: Mapped[str] = mapped_column(String(40), default="")
    chat_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    telegram_username: Mapped[str] = mapped_column(String(80), default="")
    language: Mapped[str] = mapped_column(String(8), default="az")  # az | ru
    status: Mapped[str] = mapped_column(String(24), index=True, default="unlinked")  # unlinked | pending_phone | linked | blocked | disconnected
    unread_count: Mapped[int] = mapped_column(Integer, default=0)
    assigned_to_name: Mapped[str] = mapped_column(String(140), default="")
    last_message_preview: Mapped[str] = mapped_column(String(240), default="")
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    linked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TelegramLinkToken(Base):
    """One-time cryptographic 7-day driver onboarding token (`https://t.me/<bot>?start=<code>`)."""

    __tablename__ = "telegram_link_tokens"
    __table_args__ = schema_args()

    code: Mapped[str] = mapped_column(String(64), primary_key=True)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    driver_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("telegram_drivers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    pending_chat_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_name: Mapped[str] = mapped_column(String(140), default="Ofis")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TelegramMessage(Base):
    """Two-way chat history between driver (Telegram) and ERP office; media lives in 12-documents."""

    __tablename__ = "telegram_messages"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    driver_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("telegram_drivers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    direction: Mapped[str] = mapped_column(String(8), nullable=False)  # in | out
    sender_name: Mapped[str] = mapped_column(String(140), default="")
    sender_role: Mapped[str] = mapped_column(String(64), default="")
    message_type: Mapped[str] = mapped_column(String(24), default="text")  # text | photo | document | voice | audio | location
    body: Mapped[str] = mapped_column(Text, default="")

    # Media / Document reference stored in 12-documents (NEVER raw Telegram CDN links)
    document_id: Mapped[str] = mapped_column(String(64), default="")
    document_name: Mapped[str] = mapped_column(String(240), default="")
    document_mime: Mapped[str] = mapped_column(String(120), default="")
    document_url: Mapped[str] = mapped_column(String(320), default="")
    document_preview_url: Mapped[str] = mapped_column(String(320), default="")
    voice_duration_sec: Mapped[int] = mapped_column(Integer, default=0)

    location_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    location_lng: Mapped[float | None] = mapped_column(Float, nullable=True)

    telegram_message_id: Mapped[str] = mapped_column(String(64), default="")
    telegram_update_id: Mapped[str] = mapped_column(String(64), default="")
    forwarded_to_json: Mapped[list] = mapped_column(JSON, default=list)
    linked_tables_json: Mapped[list] = mapped_column(JSON, default=list)
    delivery_status: Mapped[str] = mapped_column(String(24), default="sent")  # received | sent | simulated | failed
    delivery_error: Mapped[str] = mapped_column(String(280), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)


class TelegramProcessedUpdate(Base):
    """Idempotency ledger for Telegram webhook update_id deduplication."""

    __tablename__ = "telegram_processed_updates"
    __table_args__ = schema_args()

    update_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    processed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TrackingCompanyProfile(Base):
    """Customer-facing support contact card displayed on track.uyol.app for each company."""

    __tablename__ = "tracking_company_profiles"

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    company_name: Mapped[str] = mapped_column(String(160), default="UYOL Logistics")
    support_phone: Mapped[str] = mapped_column(String(48), default="")
    whatsapp_number: Mapped[str] = mapped_column(String(48), default="")
    support_email: Mapped[str] = mapped_column(String(180), default="")
    website_url: Mapped[str] = mapped_column(String(240), default="")
    support_hours: Mapped[str] = mapped_column(String(120), default="B.e. – Şənbə, 09:00 – 19:00")
    welcome_note: Mapped[str] = mapped_column(
        String(300),
        default="Yükünüzlə bağlı hər hansı sualınız varsa, bir kliklə WhatsApp və ya telefon vasitəsilə əlaqə saxlayın.",
    )
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class TrackedCargo(Base):
    """
    Customer-safe cargo tracking record.
    NEVER stores internal freight prices, expenses, profit margins, or private notes.
    """

    __tablename__ = "tracked_cargos"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    tracking_code: Mapped[str] = mapped_column(String(48), unique=True, index=True, nullable=False)

    # Link back to Road trip or Logistics shipment for 1-click refresh/sync
    source_type: Mapped[str] = mapped_column(String(24), default="manual")  # manual | road | logistics
    source_ref_id: Mapped[str] = mapped_column(String(120), index=True, default="")

    customer_name: Mapped[str] = mapped_column(String(180), default="")
    customer_phone: Mapped[str] = mapped_column(String(48), default="")
    customer_email: Mapped[str] = mapped_column(String(180), default="")
    cargo_name: Mapped[str] = mapped_column(String(220), default="Kommersiya yükü")
    weight_kg: Mapped[float] = mapped_column(Float, default=0.0)
    packages_count: Mapped[int] = mapped_column(Integer, default=0)

    origin_city: Mapped[str] = mapped_column(String(140), default="")
    destination_city: Mapped[str] = mapped_column(String(140), default="")
    current_location: Mapped[str] = mapped_column(String(200), default="")

    # Ultra-simple 5-step customer journey:
    # 0 = Sifariş qəbul edildi
    # 1 = Yükləndi
    # 2 = Yoldadır
    # 3 = Gömrük / Təhvil hazırlığı
    # 4 = Təhvil verildi
    stage_index: Mapped[int] = mapped_column(Integer, default=0, index=True)
    status_note: Mapped[str] = mapped_column(Text, default="")
    is_delayed: Mapped[bool] = mapped_column(Boolean, default=False)
    delay_note: Mapped[str] = mapped_column(String(300), default="")

    loaded_date: Mapped[str] = mapped_column(String(32), default="")
    eta_date: Mapped[str] = mapped_column(String(32), default="")
    eta_window: Mapped[str] = mapped_column(String(64), default="")

    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    show_vehicle_to_customer: Mapped[bool] = mapped_column(Boolean, default=True)
    driver_name: Mapped[str] = mapped_column(String(120), default="")
    driver_phone: Mapped[str] = mapped_column(String(48), default="")
    show_driver_to_customer: Mapped[bool] = mapped_column(Boolean, default=False)

    public_documents_json: Mapped[list] = mapped_column(JSON, default=list)

    view_count: Mapped[int] = mapped_column(Integer, default=0)
    last_viewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    email_sent_count: Mapped[int] = mapped_column(Integer, default=0)
    last_emailed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by_name: Mapped[str] = mapped_column(String(140), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class CargoTrackingEvent(Base):
    """Plain-language chronological milestone visible on the customer's tracking page."""

    __tablename__ = "cargo_tracking_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    cargo_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tracked_cargos.id", ondelete="CASCADE"), index=True, nullable=False
    )
    stage_index: Mapped[int] = mapped_column(Integer, default=0)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    location: Mapped[str] = mapped_column(String(180), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    event_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    created_by_name: Mapped[str] = mapped_column(String(140), default="")


class CargoEmailLog(Base):
    """History of every tracking code & link email sent to the cargo owner."""

    __tablename__ = "cargo_email_logs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    cargo_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tracked_cargos.id", ondelete="CASCADE"), index=True, nullable=False
    )
    recipient_email: Mapped[str] = mapped_column(String(240), nullable=False)
    subject: Mapped[str] = mapped_column(String(260), nullable=False)
    custom_note: Mapped[str] = mapped_column(Text, default="")
    delivery_channel: Mapped[str] = mapped_column(String(32), default="smtp")  # mailbox | smtp | outbox
    delivery_status: Mapped[str] = mapped_column(String(32), default="sent")  # sent | failed | outbox_ready
    delivery_error: Mapped[str] = mapped_column(Text, default="")
    sent_by_name: Mapped[str] = mapped_column(String(140), default="")
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)

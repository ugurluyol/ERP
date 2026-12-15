from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import DateTime, Float, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.kernel.database import Base, module_table_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class MapMarkerProjection(Base):
    """
    CQRS Read-Model for the World Map inside the Visibility bounded context.
    Synced asynchronously via EVENT_DRIVER_TELEMETRY — zero direct imports from Fleet!
    """

    __tablename__ = "visibility_map_markers"
    __table_args__ = module_table_args("visibility")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    unit_code: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    driver_name: Mapped[str] = mapped_column(String(120), nullable=False)
    driver_phone: Mapped[str] = mapped_column(String(40), default="")
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    vehicle_type: Mapped[str] = mapped_column(String(24), default="tir")
    status: Mapped[str] = mapped_column(String(24), default="en_route")
    active_trip_code: Mapped[str] = mapped_column(String(40), default="")
    active_shipment_code: Mapped[str] = mapped_column(String(40), default="")
    origin_name: Mapped[str] = mapped_column(String(100), default="")
    destination_name: Mapped[str] = mapped_column(String(100), default="")
    eta: Mapped[str] = mapped_column(String(32), default="")
    lat: Mapped[float] = mapped_column(Float, default=40.4093)
    lng: Mapped[float] = mapped_column(Float, default=49.8671)
    speed_kmh: Mapped[float] = mapped_column(Float, default=0.0)
    route_points: Mapped[list] = mapped_column(JSON, default=list)
    route_progress: Mapped[float] = mapped_column(Float, default=0.0)
    last_ping_at: Mapped[str] = mapped_column(String(40), default="")


class PublicTrackingProjection(Base):
    """
    CQRS Read-Model for Public Tracking (/track/[code]) & Customer Self-Service Portal.
    Synced via EVENT_SHIPMENT_CREATED / EVENT_SHIPMENT_STATUS_CHANGED / EVENT_EPOD_CAPTURED.
    """

    __tablename__ = "visibility_tracking_records"
    __table_args__ = module_table_args("visibility")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    tracking_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    customer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    mode: Mapped[str] = mapped_column(String(24), default="road")
    origin: Mapped[str] = mapped_column(String(120), default="")
    destination: Mapped[str] = mapped_column(String(120), default="")
    status: Mapped[str] = mapped_column(String(32), default="in_transit")
    progress_percent: Mapped[int] = mapped_column(Integer, default=50)
    eta: Mapped[str] = mapped_column(String(32), default="")
    last_free_day: Mapped[str] = mapped_column(String(32), default="")
    milestones: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class NotificationLog(Base):
    __tablename__ = "visibility_notifications"
    __table_args__ = module_table_args("visibility")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    channel: Mapped[str] = mapped_column(String(24), default="WhatsApp")  # WhatsApp|Email|SMS
    recipient: Mapped[str] = mapped_column(String(160), nullable=False)
    reference_code: Mapped[str] = mapped_column(String(40), default="")
    message: Mapped[str] = mapped_column(String(400), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="sent")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

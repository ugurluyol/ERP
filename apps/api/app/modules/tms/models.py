from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.kernel.database import Base, module_table_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Shipment(Base):
    __tablename__ = "tms_shipments"
    __table_args__ = module_table_args("tms")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    tracking_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    # Master / House hierarchy (MBL/HBL, MAWB/HAWB)
    hierarchy_type: Mapped[str] = mapped_column(String(20), default="house")  # master|house|direct
    master_ref: Mapped[str] = mapped_column(String(64), default="")
    quote_ref: Mapped[str] = mapped_column(String(40), default="")

    customer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    carrier_name: Mapped[str] = mapped_column(String(140), default="U YOL Fleet")
    mode: Mapped[str] = mapped_column(String(24), default="road")  # sea_fcl|sea_lcl|air|road|rail|parcel
    incoterms: Mapped[str] = mapped_column(String(16), default="DAP")

    origin: Mapped[str] = mapped_column(String(120), nullable=False)
    destination: Mapped[str] = mapped_column(String(120), nullable=False)
    origin_lat: Mapped[float] = mapped_column(Float, default=40.4093)
    origin_lng: Mapped[float] = mapped_column(Float, default=49.8671)
    dest_lat: Mapped[float] = mapped_column(Float, default=41.0082)
    dest_lng: Mapped[float] = mapped_column(Float, default=28.9784)

    cargo_description: Mapped[str] = mapped_column(String(220), default="Ümumi kommersiya yükü")
    container_or_plate: Mapped[str] = mapped_column(String(64), default="")
    weight_kg: Mapped[float] = mapped_column(Float, default=0.0)
    volume_cbm: Mapped[float] = mapped_column(Float, default=0.0)
    capacity_cbm: Mapped[float] = mapped_column(Float, default=68.0)  # 40'HC / TIR capacity
    packages: Mapped[int] = mapped_column(Integer, default=1)

    status: Mapped[str] = mapped_column(String(32), default="booked")  # booked|picked_up|in_transit|customs_hold|arrived|delivered|delayed
    progress_percent: Mapped[int] = mapped_column(Integer, default=15)
    etd: Mapped[str] = mapped_column(String(32), default="")
    eta: Mapped[str] = mapped_column(String(32), default="")
    last_free_day: Mapped[str] = mapped_column(String(32), default="")  # LFD guard
    pod_status: Mapped[str] = mapped_column(String(24), default="pending")  # pending|signed|missing_overdue

    assigned_driver: Mapped[str] = mapped_column(String(120), default="")
    buy_cost: Mapped[float] = mapped_column(Float, default=0.0)
    sell_price: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(10), default="USD")

    milestones: Mapped[list] = mapped_column(JSON, default=list)
    notes: Mapped[str] = mapped_column(Text, default="")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

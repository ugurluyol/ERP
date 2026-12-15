from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Float, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.kernel.database import Base, module_table_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class WarehouseItem(Base):
    __tablename__ = "wms_inventory"
    __table_args__ = module_table_args("wms")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    sku_code: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    barcode: Mapped[str] = mapped_column(String(64), default="")
    item_name: Mapped[str] = mapped_column(String(180), nullable=False)
    customer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(40), default="")

    zone: Mapped[str] = mapped_column(String(32), default="ZONA-A")  # ZONA-A|ZONA-B|SOYUQ|CROSS-DOCK
    bin_location: Mapped[str] = mapped_column(String(32), default="A-01-01")
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    unit: Mapped[str] = mapped_column(String(24), default="palet")
    weight_kg: Mapped[float] = mapped_column(Float, default=0.0)
    volume_cbm: Mapped[float] = mapped_column(Float, default=0.0)

    lot_number: Mapped[str] = mapped_column(String(48), default="")
    expiry_date: Mapped[str] = mapped_column(String(32), default="")  # FEFO control
    is_cross_dock: Mapped[bool] = mapped_column(Boolean, default=False)
    damage_noted: Mapped[bool] = mapped_column(Boolean, default=False)
    daily_storage_fee_azn: Mapped[float] = mapped_column(Float, default=12.0)
    days_stored: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(24), default="in_stock")  # receiving|in_stock|cross_dock|dispatched
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

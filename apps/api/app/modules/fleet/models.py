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


class FleetUnit(Base):
    """Vehicles, Drivers & Live Global Telemetry (supports World Map + future Mobile App)."""

    __tablename__ = "fleet_units"
    __table_args__ = module_table_args("fleet")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    unit_code: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    driver_name: Mapped[str] = mapped_column(String(120), nullable=False)
    driver_phone: Mapped[str] = mapped_column(String(40), default="")
    vehicle_plate: Mapped[str] = mapped_column(String(48), nullable=False)
    vehicle_type: Mapped[str] = mapped_column(String(24), default="tir")  # tir|truck|van|vessel|aircraft|rail
    status: Mapped[str] = mapped_column(String(24), default="en_route")  # en_route|delayed|customs_hold|idle|maintenance

    # Current "gediş" (driver-side trip terminology per U YOL Brand Book)
    active_trip_code: Mapped[str] = mapped_column(String(40), default="")
    active_shipment_code: Mapped[str] = mapped_column(String(40), default="")
    origin_name: Mapped[str] = mapped_column(String(100), default="Bakı, AZ")
    destination_name: Mapped[str] = mapped_column(String(100), default="İstanbul, TR")
    eta: Mapped[str] = mapped_column(String(32), default="")

    # Live Global Coordinates
    current_lat: Mapped[float] = mapped_column(Float, default=40.4093)
    current_lng: Mapped[float] = mapped_column(Float, default=49.8671)
    speed_kmh: Mapped[float] = mapped_column(Float, default=72.0)
    heading: Mapped[int] = mapped_column(Integer, default=270)
    route_points: Mapped[list] = mapped_column(JSON, default=list)  # [[lat, lng], ...]
    route_progress: Mapped[float] = mapped_column(Float, default=0.35)  # 0.0 -> 1.0
    last_ping_at: Mapped[str] = mapped_column(String(40), default="")

    # Maintenance, Fuel & CO2
    next_service_date: Mapped[str] = mapped_column(String(32), default="2027-02-15")
    insurance_expiry: Mapped[str] = mapped_column(String(32), default="2027-06-01")
    fuel_l_per_100km: Mapped[float] = mapped_column(Float, default=29.5)
    co2_kg_month: Mapped[float] = mapped_column(Float, default=1420.0)
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

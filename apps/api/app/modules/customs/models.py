from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Float, JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.kernel.database import Base, module_table_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CustomsDeclaration(Base):
    __tablename__ = "customs_declarations"
    __table_args__ = module_table_args("customs")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    declaration_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(40), index=True, default="")
    customer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    direction: Mapped[str] = mapped_column(String(20), default="import")  # import|export|transit
    customs_post: Mapped[str] = mapped_column(String(120), default="Bakı Baş Gömrük İdarəsi")
    hs_code: Mapped[str] = mapped_column(String(24), default="8471.30.00")
    goods_description: Mapped[str] = mapped_column(String(220), default="")
    customs_value_usd: Mapped[float] = mapped_column(Float, default=0.0)
    duty_rate_pct: Mapped[float] = mapped_column(Float, default=5.0)
    vat_rate_pct: Mapped[float] = mapped_column(Float, default=18.0)

    # Compliance, Sanctions & Anti-Fraud (Double Brokering check)
    sanctions_status: Mapped[str] = mapped_column(String(24), default="clear")  # clear|review|flagged
    carrier_fraud_check: Mapped[str] = mapped_column(String(24), default="verified")  # verified|review|blocked
    is_hazmat_adr: Mapped[bool] = mapped_column(Boolean, default=False)
    un_number: Mapped[str] = mapped_column(String(20), default="")

    broker_name: Mapped[str] = mapped_column(String(120), default="Tural Qasımov")
    status: Mapped[str] = mapped_column(String(24), default="submitted")  # draft|submitted|inspection|cleared|held
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

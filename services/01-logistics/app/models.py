from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class LogisticsSettings(Base):
    """Company-wide settings for Service 1 (Logistics): base currency, daily delay fee, HR integration mode."""

    __tablename__ = "logistics_settings"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    company_name: Mapped[str] = mapped_column(String(160), default="U YOL Logistics MMC")
    base_currency: Mapped[str] = mapped_column(String(10), default="AZN")
    default_daily_delay_fee: Mapped[float] = mapped_column(Float, default=150.0)
    default_delay_fee_currency: Mapped[str] = mapped_column(String(10), default="USD")
    default_loading_free_hours: Mapped[int] = mapped_column(Integer, default=24)
    default_unloading_free_hours: Mapped[int] = mapped_column(Integer, default=24)
    # Conditional companion services:
    # - If finance_service_enabled=False -> "Valyuta" section is shown in Logistics; if True -> hidden (handled by Finance)
    # - If hr_service_enabled=False -> "Sürücülər" section is shown in Logistics; if True -> hidden (handled by HR)
    finance_service_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    hr_service_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class EnabledCurrency(Base):
    """Managed currencies inside Logistics when Finance service is NOT purchased."""

    __tablename__ = "logistics_currencies"
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="uq_log_tenant_currency"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(10), nullable=False)
    symbol: Mapped[str] = mapped_column(String(12), default="")
    name: Mapped[str] = mapped_column(String(80), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LogisticsDriver(Base):
    """Managed drivers inside Logistics when HR (İnsan Resursları) service is NOT purchased."""

    __tablename__ = "logistics_drivers"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    first_name: Mapped[str] = mapped_column(String(80), nullable=False)
    last_name: Mapped[str] = mapped_column(String(80), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False)
    license_number: Mapped[str] = mapped_column(String(64), default="")
    status: Mapped[str] = mapped_column(String(24), default="active")  # active|on_trip|off_duty
    notes: Mapped[str] = mapped_column(Text, default="")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AuditLog(Base):
    """
    Immutable Service-Level Audit Log (Owner-Only Visibility in Production RBAC).
    Every user action in the service is recorded here. Deletion is strictly forbidden.
    """

    __tablename__ = "logistics_audit_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor_name: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    actor_role: Mapped[str] = mapped_column(String(40), default="owner")
    action: Mapped[str] = mapped_column(String(32), nullable=False)  # CREATE|UPDATE|DELETE|IMPORT|EXPORT|SETTINGS
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_ref: Mapped[str] = mapped_column(String(120), default="")
    summary: Mapped[str] = mapped_column(String(400), nullable=False)
    http_method: Mapped[str] = mapped_column(String(12), default="POST")
    path: Mapped[str] = mapped_column(String(240), default="")
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    ip_address: Mapped[str] = mapped_column(String(64), default="127.0.0.1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Vehicle(Base):
    """Nəqliyyat Vasitələri (TIR & yük maşınları): Marka, Model, Yük Həcmi + HR-sız sürücü məlumatı."""

    __tablename__ = "logistics_vehicles"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    plate_number: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    vehicle_type: Mapped[str] = mapped_column(String(40), default="TIR")  # TIR|Refrijerator|Yük maşını|Konteyner daşıyan|Furqon|Qoşqu
    brand: Mapped[str] = mapped_column(String(80), nullable=False)  # Mercedes-Benz, Volvo, MAN, Scania, DAF
    model: Mapped[str] = mapped_column(String(80), nullable=False)  # Actros 1845, FH16 540, TGX 18.510
    year: Mapped[int] = mapped_column(Integer, default=2023)
    max_volume_cbm: Mapped[float] = mapped_column(Float, default=90.0)  # Daşıdığı yük həcmi (m³ / CBM)
    max_weight_kg: Mapped[float] = mapped_column(Float, default=22000.0)  # Maksimum yük çəkisi (kq)

    # HR-optional driver binding (local LogisticsDriver when HR=OFF, HR service ID when HR=ON):
    local_driver_id: Mapped[str] = mapped_column(String(64), default="")
    hr_driver_id: Mapped[str] = mapped_column(String(64), default="")
    driver_first_name: Mapped[str] = mapped_column(String(80), default="")
    driver_last_name: Mapped[str] = mapped_column(String(80), default="")
    driver_phone: Mapped[str] = mapped_column(String(40), default="")

    status: Mapped[str] = mapped_column(String(24), default="available")  # available|on_trip|loading|unloading|maintenance
    current_location: Mapped[str] = mapped_column(String(120), default="Bakı Terminal")
    next_service_date: Mapped[str] = mapped_column(String(32), default="2027-02-20")
    insurance_expiry: Mapped[str] = mapped_column(String(32), default="2027-06-15")
    permit_expiry: Mapped[str] = mapped_column(String(32), default="2027-04-30")
    fuel_l_per_100km: Mapped[float] = mapped_column(Float, default=29.5)
    notes: Mapped[str] = mapped_column(Text, default="")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Shipment(Base):
    """Daşımalar: Multimodal sifariş + Yükləmə/Boşaltma Deadline + Günlük Gecikmə Ödənişi."""

    __tablename__ = "logistics_shipments"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    tracking_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)

    customer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    mode: Mapped[str] = mapped_column(String(24), default="road")  # road|sea_fcl|sea_lcl|air|rail|parcel
    hierarchy_type: Mapped[str] = mapped_column(String(20), default="direct")  # direct|master|house
    master_ref: Mapped[str] = mapped_column(String(64), default="")

    origin: Mapped[str] = mapped_column(String(120), nullable=False)
    destination: Mapped[str] = mapped_column(String(120), nullable=False)
    cargo_description: Mapped[str] = mapped_column(String(220), default="Ümumi kommersiya yükü")
    weight_kg: Mapped[float] = mapped_column(Float, default=0.0)
    volume_cbm: Mapped[float] = mapped_column(Float, default=0.0)
    capacity_cbm: Mapped[float] = mapped_column(Float, default=90.0)
    packages: Mapped[int] = mapped_column(Integer, default=1)

    vehicle_id: Mapped[str] = mapped_column(String(64), default="")
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    driver_display: Mapped[str] = mapped_column(String(140), default="")
    carrier_name: Mapped[str] = mapped_column(String(120), default="U YOL Parkı")

    # Freight Price with Currency selector
    freight_price: Mapped[float] = mapped_column(Float, default=0.0)
    freight_currency: Mapped[str] = mapped_column(String(10), default="USD")

    # Loading & Unloading Deadlines + Company-defined Daily Overtime Fee
    daily_delay_fee: Mapped[float] = mapped_column(Float, default=150.0)
    delay_fee_currency: Mapped[str] = mapped_column(String(10), default="USD")

    loading_arrived_at: Mapped[str] = mapped_column(String(32), default="")     # YYYY-MM-DD
    loading_deadline: Mapped[str] = mapped_column(String(32), default="")       # YYYY-MM-DD
    loading_completed_at: Mapped[str] = mapped_column(String(32), default="")   # YYYY-MM-DD (empty if still waiting)

    unloading_arrived_at: Mapped[str] = mapped_column(String(32), default="")   # YYYY-MM-DD
    unloading_deadline: Mapped[str] = mapped_column(String(32), default="")     # YYYY-MM-DD
    unloading_completed_at: Mapped[str] = mapped_column(String(32), default="") # YYYY-MM-DD

    port_lfd_date: Mapped[str] = mapped_column(String(32), default="")

    status: Mapped[str] = mapped_column(String(24), default="planned")  # planned|loading|in_transit|unloading|delayed|delivered
    dispatch_stage: Mapped[str] = mapped_column(String(48), default="Yükləmə gözləyir")
    etd: Mapped[str] = mapped_column(String(32), default="")
    eta: Mapped[str] = mapped_column(String(32), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ShipmentExpense(Base):
    """Multi-item Additional Expenses per Shipment: what it was paid for, how much, in which currency."""

    __tablename__ = "logistics_shipment_expenses"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    shipment_id: Mapped[str] = mapped_column(String(64), ForeignKey("logistics_shipments.id", ondelete="CASCADE"), index=True, nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    category: Mapped[str] = mapped_column(String(64), default="Yol rüsumu (Toll)")
    reason: Mapped[str] = mapped_column(String(260), nullable=False)  # Nə üçün ödənilib
    amount: Mapped[float] = mapped_column(Float, nullable=False)      # Nə qədər ödənilib
    currency: Mapped[str] = mapped_column(String(10), default="AZN")  # Valyuta seçimi
    billable_to_customer: Mapped[bool] = mapped_column(Boolean, default=False)
    expense_date: Mapped[str] = mapped_column(String(32), default="")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class WarehouseItem(Base):
    """Anbar İdarəetməsi (WMS): Zona/Rəf, Barkod, FEFO, Cross-Dock, Saxlama Haqqı + Valyuta."""

    __tablename__ = "logistics_wms_items"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    sku_code: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    barcode: Mapped[str] = mapped_column(String(64), default="")
    item_name: Mapped[str] = mapped_column(String(180), nullable=False)
    customer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(40), default="")
    zone: Mapped[str] = mapped_column(String(32), default="ZONA-A")
    bin_location: Mapped[str] = mapped_column(String(32), default="A-01-01")
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    unit: Mapped[str] = mapped_column(String(24), default="palet")
    weight_kg: Mapped[float] = mapped_column(Float, default=0.0)
    volume_cbm: Mapped[float] = mapped_column(Float, default=0.0)
    lot_number: Mapped[str] = mapped_column(String(48), default="")
    expiry_date: Mapped[str] = mapped_column(String(32), default="")
    is_cross_dock: Mapped[bool] = mapped_column(Boolean, default=False)
    damage_noted: Mapped[bool] = mapped_column(Boolean, default=False)
    daily_storage_fee: Mapped[float] = mapped_column(Float, default=14.0)
    storage_currency: Mapped[str] = mapped_column(String(10), default="AZN")
    days_stored: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(24), default="in_stock")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CarrierRate(Base):
    """Daşıyıcı Tərəfdaşlar və Alış Tarifləri Bazası (Multi-Valyuta)."""

    __tablename__ = "logistics_carrier_rates"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    rate_code: Mapped[str] = mapped_column(String(32), nullable=False)
    carrier_name: Mapped[str] = mapped_column(String(140), nullable=False)
    mode: Mapped[str] = mapped_column(String(24), default="road")
    origin: Mapped[str] = mapped_column(String(120), nullable=False)
    destination: Mapped[str] = mapped_column(String(120), nullable=False)
    equipment: Mapped[str] = mapped_column(String(64), default="TIR 90m³")
    buy_rate: Mapped[float] = mapped_column(Float, default=0.0)
    surcharges: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(10), default="USD")
    transit_days: Mapped[int] = mapped_column(Integer, default=5)
    reliability_score: Mapped[float] = mapped_column(Float, default=4.7)
    valid_until: Mapped[str] = mapped_column(String(32), default="2027-06-30")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LogisticsException(Base):
    """Deadline, Liman (LFD) və Əməliyyat Problemləri Mərkəzi."""

    __tablename__ = "logistics_exceptions"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    category: Mapped[str] = mapped_column(String(40), default="deadline_overdue")
    severity: Mapped[str] = mapped_column(String(20), default="high")
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    reference_code: Mapped[str] = mapped_column(String(64), default="")
    owner_name: Mapped[str] = mapped_column(String(120), default="Dispetçer Komandası")
    status: Mapped[str] = mapped_column(String(24), default="open")
    sla_due: Mapped[str] = mapped_column(String(40), default="4 saat")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CustomColumnDefinition(Base):
    __tablename__ = "logistics_custom_columns"
    __table_args__ = (
        UniqueConstraint("tenant_id", "entity_type", "column_key", name="uq_log_entity_col"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    column_key: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    data_type: Mapped[str] = mapped_column(String(32), default="text")
    options: Mapped[list] = mapped_column(JSON, default=list)
    visible: Mapped[bool] = mapped_column(Boolean, default=True)
    order_index: Mapped[int] = mapped_column(Integer, default=100)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TableViewPreference(Base):
    __tablename__ = "logistics_table_preferences"
    __table_args__ = (
        UniqueConstraint("tenant_id", "entity_type", name="uq_log_table_pref"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    hidden_columns: Mapped[list] = mapped_column(JSON, default=list)
    column_order: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsTirCarnet(Base):
    """TIR Carnet kitabçalarının beynəlxalq yükdaşıma dövriyyəsi (Anbar → Sürücü → Reys → Qaytarılıb → ABADA / İtib)."""

    __tablename__ = "logistics_tir_carnets"
    __table_args__ = (
        UniqueConstraint("tenant_id", "carnet_no", name="uq_log_tenant_tir_no"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    carnet_no: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    pages_count: Mapped[int] = mapped_column(Integer, default=14)  # 6 | 14 | 20 vərəq
    valid_until: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="anbar")  # anbar | sur | reys | qay | done | itib
    driver_name: Mapped[str] = mapped_column(String(120), default="")
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    shipment_code: Mapped[str] = mapped_column(String(40), default="")
    lost_note: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    history: Mapped[list] = mapped_column(JSON, default=list)
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)

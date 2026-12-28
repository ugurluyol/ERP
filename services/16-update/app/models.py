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
    company_name: Mapped[str] = mapped_column(String(160), default="UYOL Logistics MMC")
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
    carrier_name: Mapped[str] = mapped_column(String(120), default="UYOL Parkı")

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
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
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


# ============================================================================
# UNIFIED LOGISTICS (ROAD ENGINE) — NORMALIZED RELATIONAL POSTGRESQL TABLES
# Every entity created/edited in the Logistics workspace is persisted directly
# into its dedicated PostgreSQL table (not only a JSON blob).
# ============================================================================
class LogisticsRoadTenantState(Base):
    """Per-tenant versioned workspace snapshot (kept strictly in sync with normalized tables below)."""

    __tablename__ = "logistics_road_tenant_states"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    state_json: Mapped[str] = mapped_column(Text, default="")
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_by: Mapped[str] = mapped_column(String(180), default="UYOL İstifadəçisi")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadTrip(Base):
    """Normalized PostgreSQL table for all Logistics/Road trips (Reyslər Cədvəli)."""

    __tablename__ = "logistics_road_trips"
    __table_args__ = (
        UniqueConstraint("tenant_id", "trip_code", name="uq_log_road_tenant_trip"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    is_intercompany: Mapped[bool] = mapped_column(Boolean, default=False)
    trip_code: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    order_group_code: Mapped[str] = mapped_column(String(64), default="")
    company_code: Mapped[str] = mapped_column(String(24), default="E")
    client_name: Mapped[str] = mapped_column(String(180), index=True, default="")
    origin: Mapped[str] = mapped_column(String(160), default="")
    destination: Mapped[str] = mapped_column(String(160), default="")
    via_route: Mapped[str] = mapped_column(String(160), default="")
    load_date: Mapped[str] = mapped_column(String(32), default="")
    transport_mode: Mapped[str] = mapped_column(String(32), default="avto")
    truck_plate: Mapped[str] = mapped_column(String(120), default="")
    trailer_plate: Mapped[str] = mapped_column(String(120), default="")
    driver_name: Mapped[str] = mapped_column(String(160), default="")
    carrier_name: Mapped[str] = mapped_column(String(160), default="")
    cargo_name: Mapped[str] = mapped_column(String(180), default="")
    cargo_kg: Mapped[float] = mapped_column(Float, default=0.0)
    cargo_m3: Mapped[float] = mapped_column(Float, default=0.0)
    stage_index: Mapped[int] = mapped_column(Integer, default=0)
    stage_label: Mapped[str] = mapped_column(String(64), default="1. Sifariş")
    price: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(12), default="USD")
    costs_total: Mapped[float] = mapped_column(Float, default=0.0)
    net_profit: Mapped[float] = mapped_column(Float, default=0.0)
    paid_amount: Mapped[float] = mapped_column(Float, default=0.0)
    debt_amount: Mapped[float] = mapped_column(Float, default=0.0)
    tir_no: Mapped[str] = mapped_column(String(64), default="")
    manager_name: Mapped[str] = mapped_column(String(120), default="")
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadVehicle(Base):
    """Normalized PostgreSQL table for tractors / trucks (Avtopark — Dartıcılar)."""

    __tablename__ = "logistics_road_vehicles"
    __table_args__ = (
        UniqueConstraint("tenant_id", "plate_number", name="uq_log_road_tenant_veh"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    owner_company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    plate_number: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    ownership_kind: Mapped[str] = mapped_column(String(24), default="oz")
    brand_model: Mapped[str] = mapped_column(String(140), default="")
    carrier_name: Mapped[str] = mapped_column(String(160), default="")
    attached_trailer: Mapped[str] = mapped_column(String(64), default="")
    default_driver: Mapped[str] = mapped_column(String(140), default="")
    insurance_expiry: Mapped[str] = mapped_column(String(32), default="")
    tech_inspection_expiry: Mapped[str] = mapped_column(String(32), default="")
    green_card_expiry: Mapped[str] = mapped_column(String(32), default="")
    tare_kg: Mapped[float] = mapped_column(Float, default=0.0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadTrailer(Base):
    """Normalized PostgreSQL table for trailers (Avtopark — Qoşqular)."""

    __tablename__ = "logistics_road_trailers"
    __table_args__ = (
        UniqueConstraint("tenant_id", "plate_number", name="uq_log_road_tenant_trl"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    owner_company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    plate_number: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    trailer_type: Mapped[str] = mapped_column(String(64), default="Tent")
    capacity_tons: Mapped[float] = mapped_column(Float, default=20.0)
    volume_cbm: Mapped[float] = mapped_column(Float, default=86.0)
    tech_inspection_expiry: Mapped[str] = mapped_column(String(32), default="")
    assigned_truck: Mapped[str] = mapped_column(String(64), default="")
    tare_kg: Mapped[float] = mapped_column(Float, default=0.0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadDriver(Base):
    """Normalized PostgreSQL table for drivers & operational staff (Avtopark — Sürücülər)."""

    __tablename__ = "logistics_road_drivers"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    position: Mapped[str] = mapped_column(String(80), default="Sürücü")
    employer_label: Mapped[str] = mapped_column(String(140), default="")
    phone: Mapped[str] = mapped_column(String(64), default="")
    telegram_handle: Mapped[str] = mapped_column(String(80), default="")
    license_no: Mapped[str] = mapped_column(String(64), default="")
    license_cat: Mapped[str] = mapped_column(String(32), default="CE")
    license_expiry: Mapped[str] = mapped_column(String(32), default="")
    passport_expiry: Mapped[str] = mapped_column(String(32), default="")
    salary_azn: Mapped[float] = mapped_column(Float, default=0.0)
    commission_pct: Mapped[float] = mapped_column(Float, default=0.0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadTirCarnet(Base):
    """Normalized PostgreSQL table for TIR Carnets (TIR Carnet Cədvəli)."""

    __tablename__ = "logistics_road_tir_carnets"
    __table_args__ = (
        UniqueConstraint("tenant_id", "carnet_no", name="uq_log_road_tenant_tir"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    carnet_no: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    pages_count: Mapped[int] = mapped_column(Integer, default=14)
    pages_used: Mapped[int] = mapped_column(Integer, default=0)
    company_code: Mapped[str] = mapped_column(String(24), default="E")
    valid_until: Mapped[str] = mapped_column(String(32), default="")
    bought_date: Mapped[str] = mapped_column(String(32), default="")
    cost: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(12), default="EUR")
    status: Mapped[str] = mapped_column(String(32), default="anbar")
    driver_name: Mapped[str] = mapped_column(String(140), default="")
    truck_plate: Mapped[str] = mapped_column(String(64), default="")
    trip_code: Mapped[str] = mapped_column(String(64), default="")
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadPermit(Base):
    """Normalized PostgreSQL table for DOZVOL / international permits (DOZVOL & İcazə Blankları)."""

    __tablename__ = "logistics_road_permits"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    country_code: Mapped[str] = mapped_column(String(24), index=True, default="")
    permit_type: Mapped[str] = mapped_column(String(64), default="")
    permit_no: Mapped[str] = mapped_column(String(80), index=True, default="")
    valid_until: Mapped[str] = mapped_column(String(32), default="")
    status: Mapped[str] = mapped_column(String(32), default="anbar")
    trip_code: Mapped[str] = mapped_column(String(64), default="")
    truck_plate: Mapped[str] = mapped_column(String(64), default="")
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadClient(Base):
    """Normalized PostgreSQL table for logistics clients (Soraqçalar — Müştərilər)."""

    __tablename__ = "logistics_road_clients"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    client_type: Mapped[str] = mapped_column(String(24), default="sirket")
    voen: Mapped[str] = mapped_column(String(48), default="")
    payment_days: Mapped[int] = mapped_column(Integer, default=0)
    credit_limit: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(12), default="USD")
    billing_rule: Mapped[str] = mapped_column(String(32), default="adv")
    vat_mode: Mapped[str] = mapped_column(String(32), default="")
    contact_phone: Mapped[str] = mapped_column(String(64), default="")
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadCarrier(Base):
    """Normalized PostgreSQL table for partner carriers (Soraqçalar — Daşıyıcılar)."""

    __tablename__ = "logistics_road_carriers"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    license_no: Mapped[str] = mapped_column(String(64), default="")
    license_until: Mapped[str] = mapped_column(String(32), default="")
    insurance_until: Mapped[str] = mapped_column(String(32), default="")
    rating: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadRoute(Base):
    """Normalized PostgreSQL table for routes & cost norms (Soraqçalar — Marşrutlar)."""

    __tablename__ = "logistics_road_routes"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    origin: Mapped[str] = mapped_column(String(140), default="")
    destination: Mapped[str] = mapped_column(String(140), default="")
    distance_km: Mapped[float] = mapped_column(Float, default=0.0)
    est_days: Mapped[float] = mapped_column(Float, default=0.0)
    border_crossings: Mapped[int] = mapped_column(Integer, default=0)
    ferry_usd: Mapped[float] = mapped_column(Float, default=0.0)
    tolls_usd: Mapped[float] = mapped_column(Float, default=0.0)
    driver_pay_usd: Mapped[float] = mapped_column(Float, default=0.0)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LogisticsRoadExpense(Base):
    """Normalized PostgreSQL table for per-trip operational expenses (Reys Xərcləri)."""

    __tablename__ = "logistics_road_expenses"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    trip_code: Mapped[str] = mapped_column(String(64), index=True, default="")
    expense_date: Mapped[str] = mapped_column(String(32), default="")
    category: Mapped[str] = mapped_column(String(80), default="")
    description: Mapped[str] = mapped_column(String(260), default="")
    amount: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(12), default="USD")
    truck_plate: Mapped[str] = mapped_column(String(64), default="")
    driver_name: Mapped[str] = mapped_column(String(140), default="")
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)

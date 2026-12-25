from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Float, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class RoadNormSettings(Base):
    """Operational norms & workflow flags for Road service."""

    __tablename__ = "road_norm_settings"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    # When True, vehicles with missing (blank) required doc dates are hidden in wizard;
    # when False, they appear with a warning badge. Expired docs are ALWAYS hidden.
    doc_strict_mode: Mapped[bool] = mapped_column(Boolean, default=False)
    doc_warning_days: Mapped[int] = mapped_column(Integer, default=30)
    return_load_alert_stage: Mapped[int] = mapped_column(Integer, default=5)
    telegram_bot_username: Mapped[str] = mapped_column(String(80), default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class RoadVehicle(Base):
    """Avtopark — Dartıcı maşınlar (Öz / Partnyor / Kənar) + sənəd etibarlılıq tarixləri."""

    __tablename__ = "road_vehicles"
    __table_args__ = (
        UniqueConstraint("tenant_id", "plate_number", name="uq_road_tenant_vehicle_plate"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    plate_number: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    ownership_kind: Mapped[str] = mapped_column(String(16), default="oz")  # oz | ortaq | kenar
    brand: Mapped[str] = mapped_column(String(80), default="")
    model: Mapped[str] = mapped_column(String(80), default="")
    year: Mapped[int] = mapped_column(Integer, default=2022)
    carrier_name: Mapped[str] = mapped_column(String(160), default="")
    attached_trailer_plate: Mapped[str] = mapped_column(String(40), default="")
    default_driver_name: Mapped[str] = mapped_column(String(120), default="")

    # Document expiry dates (YYYY-MM-DD) used by situational eligibility engine
    insurance_expiry: Mapped[str] = mapped_column(String(20), default="")
    tech_inspection_expiry: Mapped[str] = mapped_column(String(20), default="")
    green_card_expiry: Mapped[str] = mapped_column(String(20), default="")
    tachograph_calib_expiry: Mapped[str] = mapped_column(String(20), default="")
    cmr_insurance_expiry: Mapped[str] = mapped_column(String(20), default="")
    platon_active: Mapped[bool] = mapped_column(Boolean, default=False)
    carrier_license_expiry: Mapped[str] = mapped_column(String(20), default="")

    has_gps: Mapped[bool] = mapped_column(Boolean, default=True)
    current_odometer_km: Mapped[float] = mapped_column(Float, default=0.0)
    current_location: Mapped[str] = mapped_column(String(120), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    change_log: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadTrailer(Base):
    """Avtopark — Qoşqular (Tent / Refrijerator / Platforma / Konteyner)."""

    __tablename__ = "road_trailers"
    __table_args__ = (
        UniqueConstraint("tenant_id", "plate_number", name="uq_road_tenant_trailer_plate"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    plate_number: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    trailer_type: Mapped[str] = mapped_column(String(40), default="Tent")  # Tent | Refrijerator | Platforma | Konteyner | Avtovoz
    capacity_tons: Mapped[float] = mapped_column(Float, default=22.0)
    volume_cbm: Mapped[float] = mapped_column(Float, default=86.0)
    tech_inspection_expiry: Mapped[str] = mapped_column(String(20), default="")
    assigned_truck_plate: Mapped[str] = mapped_column(String(40), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    change_log: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadDriver(Base):
    """Avtopark — Sürücülər, sənədlər, vizalar və operativ əlaqə kanalları (WhatsApp/Telegram)."""

    __tablename__ = "road_drivers"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    employer_label: Mapped[str] = mapped_column(String(120), default="")  # blank = own fleet, else partner/carrier
    phone: Mapped[str] = mapped_column(String(40), default="")
    telegram_handle: Mapped[str] = mapped_column(String(80), default="")
    preferred_channel: Mapped[str] = mapped_column(String(12), default="wa")  # wa | tg
    license_categories: Mapped[str] = mapped_column(String(40), default="CE")
    license_expiry: Mapped[str] = mapped_column(String(20), default="")
    passport_expiry: Mapped[str] = mapped_column(String(20), default="")
    tachograph_card_expiry: Mapped[str] = mapped_column(String(20), default="")
    qualification_expiry: Mapped[str] = mapped_column(String(20), default="")
    visas: Mapped[list] = mapped_column(JSON, default=list)  # [{country: "RU", expiry: "2027-06-01"}, ...]
    default_truck_plate: Mapped[str] = mapped_column(String(40), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    change_log: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadTirCarnet(Base):
    """TIR Carnet kitabçaları — tam dövriyyə (Anbarda → Sürücüdə → Reysdə → Qaytarılıb → ABADA-ya təhvil / İtib)."""

    __tablename__ = "road_tir_carnets"
    __table_args__ = (
        UniqueConstraint("tenant_id", "carnet_no", name="uq_road_tenant_tir_no"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    carnet_no: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    pages_count: Mapped[int] = mapped_column(Integer, default=14)  # 6 | 14 | 20
    valid_until: Mapped[str] = mapped_column(String(20), nullable=False)  # YYYY-MM-DD
    status: Mapped[str] = mapped_column(String(20), default="anbar")  # anbar | sur | reys | qay | done | itib
    driver_name: Mapped[str] = mapped_column(String(120), default="")
    truck_plate: Mapped[str] = mapped_column(String(40), default="")
    trip_code: Mapped[str] = mapped_column(String(40), default="")
    lost_note: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    history: Mapped[list] = mapped_column(JSON, default=list)  # [{date, action, driver, truck, trip, note, actor}]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class RoadTrip(Base):
    """
    Situasiya əsaslı Reys (həm tək maşınlı reys, həm çox-maşınlı sifarişin qol reysləri: R-101-1, R-101-2).
    Yalnız lojistika əməliyyatları — maliyyə/hüquq/HR uçotu öz servislərindədir.
    """

    __tablename__ = "road_trips"
    __table_args__ = (
        UniqueConstraint("tenant_id", "trip_code", name="uq_road_tenant_trip_code"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    trip_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    order_group_code: Mapped[str] = mapped_column(String(40), index=True, default="")  # Same across multi-truck order
    unit_index: Mapped[int] = mapped_column(Integer, default=0)  # 0=standalone, 1..N=truck unit inside order

    scope: Mapped[str] = mapped_column(String(12), default="int")  # dom | int
    transport_mode: Mapped[str] = mapped_column(String(20), default="avto")  # avto | demiryol
    client_name: Mapped[str] = mapped_column(String(160), nullable=False)
    sender_name: Mapped[str] = mapped_column(String(160), default="")
    receiver_name: Mapped[str] = mapped_column(String(160), default="")
    dispatcher_name: Mapped[str] = mapped_column(String(120), default="")

    origin: Mapped[str] = mapped_column(String(140), nullable=False)
    destination: Mapped[str] = mapped_column(String(140), nullable=False)
    via_route: Mapped[str] = mapped_column(String(120), default="")
    distance_km: Mapped[float] = mapped_column(Float, default=0.0)
    est_days: Mapped[int] = mapped_column(Integer, default=3)
    load_date: Mapped[str] = mapped_column(String(20), default="")  # YYYY-MM-DD

    # Assigned vehicle / trailer / driver / TIR
    truck_plate: Mapped[str] = mapped_column(String(40), default="")
    trailer_plate: Mapped[str] = mapped_column(String(40), default="")
    driver_name: Mapped[str] = mapped_column(String(120), default="")
    ownership_kind: Mapped[str] = mapped_column(String(16), default="oz")  # oz | ortaq | kenar
    carrier_name: Mapped[str] = mapped_column(String(160), default="")
    cmr_number: Mapped[str] = mapped_column(String(64), default="")
    tir_carnet_no: Mapped[str] = mapped_column(String(64), default="")

    # Cargo specification (always normalized to kg for reports)
    cargo_name: Mapped[str] = mapped_column(String(160), default="Ümumi yük")
    cargo_kg: Mapped[float] = mapped_column(Float, default=0.0)
    cargo_m3: Mapped[float] = mapped_column(Float, default=0.0)
    cargo_pcs: Mapped[int] = mapped_column(Integer, default=0)
    cargo_pack: Mapped[str] = mapped_column(String(40), default="Paleta")
    cargo_ldm: Mapped[float] = mapped_column(Float, default=0.0)
    cargo_type: Mapped[str] = mapped_column(String(20), default="FTL")  # FTL | LTL | KONT
    cargo_temp: Mapped[str] = mapped_column(String(40), default="Adi")  # Adi | Soyuq (+2...+8) | Dondurulmuş (-18)
    cargo_adr: Mapped[bool] = mapped_column(Boolean, default=False)

    # 9-stage situational timeline: [{index, done, date, time, place, note}, ...]
    stages: Mapped[list] = mapped_column(JSON, default=list)
    current_stage: Mapped[int] = mapped_column(Integer, default=0)  # 0..9 (9 = closed)

    # Operational situational payloads
    # Intermediate groupage stops: [{id, type: 'ld'|'un', place, who, kg, arrived, done, doc_no}]
    stops: Mapped[list] = mapped_column(JSON, default=list)
    # Route checkpoints (borders/customs/stops): [{id, name, kind, done, date, time, note, cmr_stamp, cmr_no_stamp}]
    checkpoints: Mapped[list] = mapped_column(JSON, default=list)
    # Operational docs checklist (CMR1, CMR2, Packing List, TIR, Load/Unload photos, Permit/Dozvol, Platon)
    docs: Mapped[dict] = mapped_column(JSON, default=dict)
    # Odometer readings: {loading_km, loading_dt, loading_photo, unloading_km, unloading_dt, unloading_photo, prev_unloading_km}
    odometer: Mapped[dict] = mapped_column(JSON, default=dict)
    # Road events & incidents: [{date, time, type, place, note}]
    events: Mapped[list] = mapped_column(JSON, default=list)
    # Vehicle / trailer / driver swap history: [{date, change_type, from_val, to_val, reason, place, note}]
    changes: Mapped[list] = mapped_column(JSON, default=list)

    # Return load tracking
    needs_return_load: Mapped[bool] = mapped_column(Boolean, default=False)
    return_trip_code: Mapped[str] = mapped_column(String(40), default="")
    back_of_trip_code: Mapped[str] = mapped_column(String(40), default="")
    gps_last_location: Mapped[str] = mapped_column(String(160), default="")
    gps_updated_at: Mapped[str] = mapped_column(String(32), default="")

    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class RoadTenantState(Base):
    """Per-tenant full operational state for the upgraded 6-page Road workspace (Home, Yeni Reys, Reyslər, TIR Carnet, Avtopark, Soraqçalar)."""

    __tablename__ = "road_tenant_states"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    state_json: Mapped[str] = mapped_column(Text, default="")
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_by: Mapped[str] = mapped_column(String(180), default="U YOL İstifadəçisi")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class RoadRouteRef(Base):
    """Soraqça — Marşrutlar, alternativ yollar (via), məsafə, gün, sərhədlər və vizalar."""

    __tablename__ = "road_route_refs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    origin: Mapped[str] = mapped_column(String(120), nullable=False)
    destination: Mapped[str] = mapped_column(String(120), nullable=False)
    via_name: Mapped[str] = mapped_column(String(120), default="Əsas yol")
    scope: Mapped[str] = mapped_column(String(12), default="int")  # dom | int
    distance_km: Mapped[float] = mapped_column(Float, default=0.0)
    est_days: Mapped[int] = mapped_column(Integer, default=3)
    borders: Mapped[list] = mapped_column(JSON, default=list)  # ["Yalama – Samur (AZ/RU)", ...]
    required_visas: Mapped[list] = mapped_column(JSON, default=list)  # ["RU", "EU"]
    requires_platon: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadPartyRef(Base):
    """Soraqça — Operativ Müştəri və Daşıyıcı kontaktları (WhatsApp/Telegram kanalı + daşıyıcı sənəd tarixləri)."""

    __tablename__ = "road_party_refs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    party_type: Mapped[str] = mapped_column(String(16), default="client")  # client | carrier
    name: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    entity_kind: Mapped[str] = mapped_column(String(20), default="sirket")  # sirket | fiziki
    phone: Mapped[str] = mapped_column(String(40), default="")
    telegram_handle: Mapped[str] = mapped_column(String(80), default="")
    preferred_channel: Mapped[str] = mapped_column(String(12), default="wa")  # wa | tg
    email: Mapped[str] = mapped_column(String(160), default="")
    license_expiry: Mapped[str] = mapped_column(String(20), default="")
    cmr_insurance_expiry: Mapped[str] = mapped_column(String(20), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadCargoPreset(Base):
    """Soraqça — Yük növləri və standart qablaşma/qoşqu şablonları."""

    __tablename__ = "road_cargo_presets"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    default_pack: Mapped[str] = mapped_column(String(40), default="Paleta")
    default_trailer_type: Mapped[str] = mapped_column(String(40), default="Tent")
    default_temp: Mapped[str] = mapped_column(String(40), default="Adi")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadMessageLog(Base):
    """Operativ bildirişlər (WhatsApp / Telegram) — göndərilmiş sürücü/müştəri xatırlatmaları."""

    __tablename__ = "road_message_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    msg_key: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    trip_code: Mapped[str] = mapped_column(String(40), default="")
    recipient_type: Mapped[str] = mapped_column(String(16), default="driver")  # driver | client
    recipient_name: Mapped[str] = mapped_column(String(160), default="")
    channel: Mapped[str] = mapped_column(String(12), default="wa")  # wa | tg
    title: Mapped[str] = mapped_column(String(200), default="")
    body: Mapped[str] = mapped_column(Text, default="")
    sent_date: Mapped[str] = mapped_column(String(20), default="")  # YYYY-MM-DD
    sent_by: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadUndoSnapshot(Base):
    """Server-side Undo stack (Ctrl+Z) for trips & TIR updates (keeps last 30 actions per tenant)."""

    __tablename__ = "road_undo_snapshots"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    action_label: Mapped[str] = mapped_column(String(200), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False)  # trip | tir
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False)
    previous_state: Mapped[dict] = mapped_column(JSON, default=dict)
    is_consumed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadAuditLog(Base):
    """Immutable operational audit log with field-level diffs."""

    __tablename__ = "road_audit_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor_name: Mapped[str] = mapped_column(String(120), default="Dispetçer")
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_ref: Mapped[str] = mapped_column(String(120), default="")
    summary: Mapped[str] = mapped_column(String(360), nullable=False)
    diff: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

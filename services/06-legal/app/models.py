from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import Boolean, Date, DateTime, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args
from app.decimal_utils import ExactMoney, ZERO


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class LegalDocumentTemplate(Base):
    """Built-in & User-Created Document Templates (CMR, Forwarding Contract, Carrier Contract, Claim Act, PoA, Custom)."""

    __tablename__ = "legal_templates"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(48), default="contract")  # cmr|contract|customs|claim|poa|act|other
    description: Mapped[str] = mapped_column(String(300), default="")
    body_template: Mapped[str] = mapped_column(Text, nullable=False)  # Supports {{placeholder}} variables
    placeholders: Mapped[list] = mapped_column(JSON, default=list)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LegalDocument(Base):
    """Central Legal & Logistics Document Vault (Uploaded Scans + Generated from Templates + E-Imza Readiness)."""

    __tablename__ = "legal_documents"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    doc_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    category: Mapped[str] = mapped_column(String(48), index=True, default="cmr")  # cmr|bol|awb|invoice|packing_list|origin_cert|phytosanitary|contract|poa|claim|insurance|other
    shipment_code: Mapped[str] = mapped_column(String(48), index=True, default="")
    counterparty_name: Mapped[str] = mapped_column(String(200), default="")
    template_id: Mapped[str] = mapped_column(String(64), default="")
    version: Mapped[int] = mapped_column(Integer, default=1)

    content_text: Mapped[str] = mapped_column(Text, default="")
    original_filename: Mapped[str] = mapped_column(String(240), default="")
    stored_filename: Mapped[str] = mapped_column(String(240), default="")
    content_type: Mapped[str] = mapped_column(String(120), default="text/plain; charset=utf-8")
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    sha256_hash: Mapped[str] = mapped_column(String(80), default="")

    # E-Imza Integration Readiness (ASAN İmza / SİMA İmza / e-imza.az — ready for live activation)
    esign_provider: Mapped[str] = mapped_column(String(32), default="none")  # none|asan_imza|sima_imza|e_imza_az
    esign_status: Mapped[str] = mapped_column(String(32), default="not_required")  # not_required|pending_signature|ready_for_provider|signed_verified|rejected
    esign_transaction_id: Mapped[str] = mapped_column(String(80), default="")
    signer_name: Mapped[str] = mapped_column(String(140), default="")
    signed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    status: Mapped[str] = mapped_column(String(24), default="active")  # draft|active|archived
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    uploaded_by: Mapped[str] = mapped_column(String(120), default="Nigar Sultanova")
    notes: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CustomsDeclaration(Base):
    """Azerbaijan State Customs Committee (DGK) Declaration Registry (IM-40, EX-10, TR-80, HS Codes, Duties & VAT)."""

    __tablename__ = "legal_customs_declarations"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    declaration_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    regime: Mapped[str] = mapped_column(String(24), default="IM-40")  # IM-40 (İdxal)|EX-10 (İxrac)|TR-80 (Tranzit)|TEMP (Müvəqqəti)
    shipment_code: Mapped[str] = mapped_column(String(48), index=True, default="")
    customer_name: Mapped[str] = mapped_column(String(200), nullable=False)
    customer_voen: Mapped[str] = mapped_column(String(20), default="")
    hs_code: Mapped[str] = mapped_column(String(24), default="3902.10.0000")  # XİF MN kodu
    cargo_description: Mapped[str] = mapped_column(String(240), default="")
    customs_post: Mapped[str] = mapped_column(String(120), default="Bakı Baş Gömrük İdarəsi")
    broker_name: Mapped[str] = mapped_column(String(120), default="Nigar Sultanova")

    currency: Mapped[str] = mapped_column(String(10), default="USD")
    customs_value_orig: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    customs_value_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    duty_rate_pct: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("5.0000"))
    duty_amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    vat_amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    customs_fee_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("60.0000"))
    total_payable_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    corridor_lane: Mapped[str] = mapped_column(String(20), default="green")  # green|yellow|red
    status: Mapped[str] = mapped_column(String(24), default="preparing")  # preparing|submitted|inspection|released|held
    submitted_date: Mapped[date] = mapped_column(Date, default=date.today)
    released_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    # Standalone Commercial Customs Brokerage Service Income (feeds into Company P&L)
    is_standalone_brokerage: Mapped[bool] = mapped_column(Boolean, default=False)
    service_fee_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    service_cost_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    service_profit_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CommercialContract(Base):
    """Commercial Legal Contracts: Customer Forwarding, Carrier Subcontractor, Foreign Agent, Warehouse Lease, CMR Insurance."""

    __tablename__ = "legal_commercial_contracts"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    contract_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    contract_type: Mapped[str] = mapped_column(String(32), default="forwarding")  # forwarding|carrier|foreign_agent|insurance|warehouse_lease|nda
    counterparty_name: Mapped[str] = mapped_column(String(200), nullable=False)
    counterparty_voen: Mapped[str] = mapped_column(String(20), default="")
    governing_law: Mapped[str] = mapped_column(String(80), default="Azərbaycan Respublikası / CMR 1956")
    liability_limit: Mapped[str] = mapped_column(String(80), default="8.33 SDR / kq (CMR)")
    contract_value_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    start_date: Mapped[date] = mapped_column(Date, default=date.today)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    auto_renew: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(24), default="active")  # draft|under_review|active|terminated
    esign_status: Mapped[str] = mapped_column(String(32), default="pending_signature")
    our_role: Mapped[str] = mapped_column(String(24), default="İcraçı")  # İcraçı | Sifarişçi
    sign_prepared_at: Mapped[str] = mapped_column(String(32), default="")
    sign_downloaded_at: Mapped[str] = mapped_column(String(32), default="")
    sign_uploaded_at: Mapped[str] = mapped_column(String(32), default="")
    document_id: Mapped[str] = mapped_column(String(64), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LegalClaimCase(Base):
    """Cargo Claims, CMR Disputes, Delay/Demurrage Legal Cases & Insurance Recovery."""

    __tablename__ = "legal_claims"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    case_number: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    claim_type: Mapped[str] = mapped_column(String(32), default="cargo_damage")  # cargo_damage|shortage|delay_demurrage|reefer_temp|customs_fine
    shipment_code: Mapped[str] = mapped_column(String(48), default="")
    counterparty_name: Mapped[str] = mapped_column(String(200), nullable=False)
    direction: Mapped[str] = mapped_column(String(24), default="against_carrier")  # from_customer|against_carrier|customs_appeal
    claim_amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    insured_recovery_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    stage: Mapped[str] = mapped_column(String(24), default="received")  # received|survey|negotiation|insurance|court|closed
    lawyer_name: Mapped[str] = mapped_column(String(120), default="Rəşid Qurbanov (Hüquqşünas)")
    incident_date: Mapped[date] = mapped_column(Date, default=date.today)
    deadline_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    summary: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LegalPermitLicense(Base):
    """International Logistics Permits: DOZVOL quotas, CEMT/ECMT, TIR Carnet (ABADA), CMR Insurance Policy, ADR License."""

    __tablename__ = "legal_permits"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    permit_type: Mapped[str] = mapped_column(String(32), default="dozvol")  # dozvol|cemt|tir_carnet|carrier_license|cmr_insurance|adr_permit
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    permit_number: Mapped[str] = mapped_column(String(64), default="")
    country_or_authority: Mapped[str] = mapped_column(String(120), default="AYNA / ABADA")
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="Ümumi Şirkət")
    quota_total: Mapped[int] = mapped_column(Integer, default=1)
    quota_used: Mapped[int] = mapped_column(Integer, default=0)
    issue_date: Mapped[date] = mapped_column(Date, default=date.today)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False)
    notes: Mapped[str] = mapped_column(String(260), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LegalAuditLog(Base):
    """Immutable Legal & Customs Audit Log (also pushed to central 00-admin)."""

    __tablename__ = "legal_audit_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor_name: Mapped[str] = mapped_column(String(120), default="Nigar Sultanova")
    actor_role: Mapped[str] = mapped_column(String(40), default="legal_counsel")
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_ref: Mapped[str] = mapped_column(String(120), default="")
    summary: Mapped[str] = mapped_column(String(400), nullable=False)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LegalDamageProtocol(Base):
    """Bilingual (AZ/EN) Cargo Damage Protocol (Zərər Aktı) — Seal, Tent, Damage Types, Damaged Packages & Printable Act."""

    __tablename__ = "legal_damage_protocols"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    protocol_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(48), index=True, default="")
    contract_ref: Mapped[str] = mapped_column(String(80), default="")
    cmr_number: Mapped[str] = mapped_column(String(64), default="")
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    driver_name: Mapped[str] = mapped_column(String(120), default="")
    receiver_company: Mapped[str] = mapped_column(String(200), default="")
    incident_date: Mapped[str] = mapped_column(String(20), default="")
    incident_time: Mapped[str] = mapped_column(String(16), default="")
    location: Mapped[str] = mapped_column(String(180), default="")

    seal_number: Mapped[str] = mapped_column(String(64), default="")
    seal_status: Mapped[str] = mapped_column(String(24), default="tam")  # tam | zədələnib
    tent_status: Mapped[str] = mapped_column(String(24), default="qaydasında")  # qaydasında | zədə
    actual_pcs: Mapped[int] = mapped_column(Integer, default=0)
    actual_kg: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    # ["mex", "nem", "oks", "qab", "cat"]
    damage_types: Mapped[list] = mapped_column(JSON, default=list)
    # [{pkg: "P-12", desc: "Qutu əzilib", kg: 45}]
    damaged_items: Mapped[list] = mapped_column(JSON, default=list)
    total_damaged_kg: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

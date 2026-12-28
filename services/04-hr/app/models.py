from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args
from app.decimal_utils import ExactMoney, ZERO


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class HrEmployee(Base):
    """Central Employee Master (All staff + TIR drivers + ERP System Account provisioning)."""

    __tablename__ = "hr_employees"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    employee_code: Mapped[str] = mapped_column(String(32), index=True, nullable=False)

    first_name: Mapped[str] = mapped_column(String(80), nullable=False)
    last_name: Mapped[str] = mapped_column(String(80), nullable=False)
    patronymic: Mapped[str] = mapped_column(String(80), default="")
    birth_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    fin_code: Mapped[str] = mapped_column(String(16), index=True, default="")  # 7-char Azerbaijan FIN
    id_card_number: Mapped[str] = mapped_column(String(32), default="")
    phone: Mapped[str] = mapped_column(String(40), nullable=False)
    email: Mapped[str] = mapped_column(String(140), default="")
    emergency_contact: Mapped[str] = mapped_column(String(160), default="")

    department: Mapped[str] = mapped_column(String(80), index=True, default="Əməliyyat / Dispetçer")
    position: Mapped[str] = mapped_column(String(120), nullable=False)
    is_driver: Mapped[bool] = mapped_column(Boolean, default=False)
    hire_date: Mapped[date] = mapped_column(Date, default=date.today)
    contract_type: Mapped[str] = mapped_column(String(32), default="indefinite")  # indefinite|fixed_term|service
    work_schedule: Mapped[str] = mapped_column(String(40), default="5 gün (09:00-18:00)")

    base_salary_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=Decimal("1200.0000"))
    salary_currency: Mapped[str] = mapped_column(String(10), default="AZN")
    # Pay model: 'monthly_salary' (office) | 'trip_based' (drivers: route trip fees minus trip advances)
    pay_model: Mapped[str] = mapped_column(String(24), default="monthly_salary")
    manager_commission_pct: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    bank_iban: Mapped[str] = mapped_column(String(64), default="")
    annual_leave_balance_days: Mapped[int] = mapped_column(Integer, default=21)

    # ERP System Account Provisioning (Sistemə əməkdaş əlavə etmə)
    has_system_account: Mapped[bool] = mapped_column(Boolean, default=True)
    username: Mapped[str] = mapped_column(String(80), default="")
    system_role: Mapped[str] = mapped_column(String(40), default="dispatcher")  # owner|hr_manager|manager|dispatcher|broker|warehouse|accountant|driver|viewer
    tasks_account_synced: Mapped[bool] = mapped_column(Boolean, default=False)

    status: Mapped[str] = mapped_column(String(24), default="active")  # active|probation|on_leave|terminated
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrDriverProfile(Base):
    """Logistics-specific TIR Driver compliance profile: CE License, ADR, Tachograph, Medical, Passport & Visa."""

    __tablename__ = "hr_driver_profiles"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    employee_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("hr_employees.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )

    license_number: Mapped[str] = mapped_column(String(48), default="")
    license_categories: Mapped[str] = mapped_column(String(32), default="B, C, CE")
    license_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)

    has_adr: Mapped[bool] = mapped_column(Boolean, default=False)
    adr_certificate_no: Mapped[str] = mapped_column(String(48), default="")
    adr_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)

    tachograph_card_no: Mapped[str] = mapped_column(String(48), default="")
    tachograph_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)

    medical_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)
    passport_no: Mapped[str] = mapped_column(String(40), default="")
    passport_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)
    visa_region: Mapped[str] = mapped_column(String(64), default="Şengen / Türkiyə")
    visa_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)

    assigned_vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    driver_status: Mapped[str] = mapped_column(String(24), default="available")  # available|on_trip|resting|blocked_docs
    safety_score: Mapped[int] = mapped_column(Integer, default=95)
    completed_trips_count: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class HrAttendanceRecord(Base):
    """Daily Attendance, Shift & AETR Driver Hours Compliance Log."""

    __tablename__ = "hr_attendance"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    employee_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("hr_employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    employee_name: Mapped[str] = mapped_column(String(160), default="")
    work_date: Mapped[date] = mapped_column(Date, index=True, default=date.today)
    shift_label: Mapped[str] = mapped_column(String(48), default="Gündüz (09:00-18:00)")
    status: Mapped[str] = mapped_column(String(24), default="present")  # present|on_trip|late|leave|sick|absent
    worked_hours: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("8.0000"))
    overtime_hours: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    driving_hours: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)  # AETR max 9h/day
    rest_hours: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("11.0000"))  # AETR min 11h/day
    aetr_violation: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str] = mapped_column(String(240), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrLeaveRequest(Base):
    """Annual Leave, Sick Leave, Unpaid Leave & International Business Trips (Ezamiyyət)."""

    __tablename__ = "hr_leave_requests"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    employee_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("hr_employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    employee_name: Mapped[str] = mapped_column(String(160), default="")
    leave_type: Mapped[str] = mapped_column(String(32), default="annual")  # annual|sick|unpaid|business_trip
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    days_count: Mapped[int] = mapped_column(Integer, default=1)
    destination_or_reason: Mapped[str] = mapped_column(String(240), default="")
    per_diem_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending|approved|rejected
    approved_by: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrPayrollRecord(Base):
    """Monthly Payroll & Azerbaijan Statutory Deductions (DSMF, İTS, İşsizlik, Gəlir Vergisi)."""

    __tablename__ = "hr_payroll_records"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    employee_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("hr_employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    employee_name: Mapped[str] = mapped_column(String(160), default="")
    department: Mapped[str] = mapped_column(String(80), default="")
    period_month: Mapped[str] = mapped_column(String(16), index=True, nullable=False)  # YYYY-MM

    base_salary_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    trip_bonus_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    manager_profit_share_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    trip_fees_total_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    trip_advances_paid_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    overtime_pay_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    per_diem_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)  # tax-exempt business trip allowance
    deductions_fines_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    gross_taxable_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    dsmf_employee_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    its_employee_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    unemployment_employee_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    income_tax_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    net_payable_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    # Partial payment installments: [{date, amount_azn, method, note}]
    partial_payments: Mapped[list] = mapped_column(JSON, default=list)
    paid_total_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    remaining_payable_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft|approved|paid
    notes: Mapped[str] = mapped_column(String(240), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrJobVacancy(Base):
    """Open Logistics Recruitment Vacancies."""

    __tablename__ = "hr_vacancies"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    department: Mapped[str] = mapped_column(String(80), default="Avtopark / Sürücülər")
    salary_range: Mapped[str] = mapped_column(String(80), default="1800 – 2600 AZN")
    requirements: Mapped[str] = mapped_column(Text, default="")
    is_driver_role: Mapped[bool] = mapped_column(Boolean, default=False)
    open_positions: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open|closed
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrCandidate(Base):
    """Recruitment Pipeline Candidates with one-click Hire -> Employee conversion."""

    __tablename__ = "hr_candidates"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    vacancy_id: Mapped[str] = mapped_column(String(64), default="")
    vacancy_title: Mapped[str] = mapped_column(String(160), default="")
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False)
    email: Mapped[str] = mapped_column(String(140), default="")
    experience_years: Mapped[int] = mapped_column(Integer, default=2)
    license_categories: Mapped[str] = mapped_column(String(40), default="")
    expected_salary_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("1500.0000"))
    stage: Mapped[str] = mapped_column(String(24), default="new")  # new|interview|driving_test|offer|hired|rejected
    hired_employee_id: Mapped[str] = mapped_column(String(64), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrTrainingRecord(Base):
    """SƏTƏM (HSE), ADR Safety, Cargo Securing & Eco-Driving Trainings."""

    __tablename__ = "hr_trainings"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    employee_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("hr_employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    employee_name: Mapped[str] = mapped_column(String(160), default="")
    training_type: Mapped[str] = mapped_column(String(64), default="SƏTƏM / Təhlükəsizlik")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    completed_date: Mapped[date] = mapped_column(Date, default=date.today)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    score_pct: Mapped[int] = mapped_column(Integer, default=95)
    certificate_no: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrStoredDocument(Base):
    """Actual uploaded files vault for Driver & Employee Documents (CE license, ADR, Tachograph, Medical, Passport, Visa)."""

    __tablename__ = "hr_stored_documents"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    employee_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("hr_employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    employee_name: Mapped[str] = mapped_column(String(160), default="")
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    doc_category: Mapped[str] = mapped_column(String(48), index=True, default="driver_license")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    document_number: Mapped[str] = mapped_column(String(80), default="")
    issue_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    original_filename: Mapped[str] = mapped_column(String(240), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(240), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), default="application/octet-stream")
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    uploaded_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    notes: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrContract(Base):
    """Employment Contracts, Amendments, Full Material Liability (TIR/Cargo), NDA & Termination Orders."""

    __tablename__ = "hr_contracts"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    contract_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    employee_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("hr_employees.id", ondelete="CASCADE"), index=True, nullable=False
    )
    employee_name: Mapped[str] = mapped_column(String(160), default="")
    department: Mapped[str] = mapped_column(String(80), default="")
    position: Mapped[str] = mapped_column(String(120), default="")

    contract_type: Mapped[str] = mapped_column(String(32), default="employment")  # employment|amendment|material_liability|nda|service_contract|termination_order
    duration_type: Mapped[str] = mapped_column(String(24), default="indefinite")  # indefinite|fixed_term
    start_date: Mapped[date] = mapped_column(Date, default=date.today)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    probation_months: Mapped[int] = mapped_column(Integer, default=3)
    salary_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    status: Mapped[str] = mapped_column(String(24), default="active")  # draft|active|terminated
    esign_status: Mapped[str] = mapped_column(String(24), default="signed_manual")  # pending|signed_manual|asan_imza_ready|signed_esign
    content_text: Mapped[str] = mapped_column(Text, default="")

    # Optional uploaded signed scan file
    original_filename: Mapped[str] = mapped_column(String(240), default="")
    stored_filename: Mapped[str] = mapped_column(String(240), default="")
    content_type: Mapped[str] = mapped_column(String(120), default="")
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0)

    notes: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class HrAuditLog(Base):
    """Immutable HR Audit Log (also pushed to central 00-admin)."""

    __tablename__ = "hr_audit_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor_name: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    actor_role: Mapped[str] = mapped_column(String(40), default="hr_manager")
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_ref: Mapped[str] = mapped_column(String(120), default="")
    summary: Mapped[str] = mapped_column(String(400), nullable=False)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

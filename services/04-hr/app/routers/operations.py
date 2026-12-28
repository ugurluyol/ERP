from __future__ import annotations

from collections import defaultdict
from datetime import date
from decimal import Decimal
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import record_hr_audit, sync_employee_account_to_tasks
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money
from app.models import (
    HrAttendanceRecord,
    HrAuditLog,
    HrCandidate,
    HrDriverProfile,
    HrEmployee,
    HrJobVacancy,
    HrLeaveRequest,
    HrPayrollRecord,
    HrTrainingRecord,
)
from app.payroll_engine import calculate_az_payroll, evaluate_driver_compliance
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/hr", tags=["HR: İcmal, Davamiyyət (AETR), Məzuniyyət, Əməkhaqqı, İşə Qəbul & SƏTƏM"])


class AttendanceCreate(BaseModel):
    employee_id: str
    work_date: date = Field(default_factory=date.today)
    shift_label: str = "Gündüz (09:00-18:00)"
    status: str = Field(default="present", pattern="^(present|on_trip|late|leave|sick|absent)$")
    worked_hours: Decimal = Decimal("8.0000")
    overtime_hours: Decimal = ZERO
    driving_hours: Decimal = ZERO
    rest_hours: Decimal = Decimal("11.0000")
    notes: str = ""


class LeaveCreate(BaseModel):
    employee_id: str
    leave_type: str = Field(default="annual", pattern="^(annual|sick|unpaid|business_trip)$")
    start_date: date
    end_date: date
    destination_or_reason: str = ""
    per_diem_azn: Decimal = ZERO


class LeaveDecision(BaseModel):
    status: str = Field(..., pattern="^(approved|rejected)$")
    approved_by: str = "Elşən Məmmədov"


class PayrollGenerateRequest(BaseModel):
    period_month: str = Field(..., min_length=7, max_length=7)  # YYYY-MM


class PayrollPatch(BaseModel):
    base_salary_azn: Optional[Decimal] = None
    trip_bonus_azn: Optional[Decimal] = None
    overtime_pay_azn: Optional[Decimal] = None
    per_diem_azn: Optional[Decimal] = None
    deductions_fines_azn: Optional[Decimal] = None
    status: Optional[str] = Field(default=None, pattern="^(draft|approved|paid)$")
    notes: Optional[str] = None


class PayrollBulkStatusRequest(BaseModel):
    period_month: str = Field(..., min_length=7, max_length=7)
    status: str = Field(..., pattern="^(approved|paid)$")


class PayrollCalculateRequest(BaseModel):
    base_salary_azn: Decimal = Decimal("1500.0000")
    trip_bonus_azn: Decimal = ZERO
    overtime_pay_azn: Decimal = ZERO
    per_diem_azn: Decimal = ZERO
    deductions_fines_azn: Decimal = ZERO


class VacancyCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    department: str = "Avtopark / Sürücülər"
    salary_range: str = "1800 – 2600 AZN"
    requirements: str = ""
    is_driver_role: bool = False
    open_positions: int = 1


class CandidateCreate(BaseModel):
    vacancy_id: str = ""
    vacancy_title: str = ""
    full_name: str = Field(..., min_length=3, max_length=160)
    phone: str = Field(..., min_length=6, max_length=40)
    email: str = ""
    experience_years: int = 2
    license_categories: str = ""
    expected_salary_azn: Decimal = Decimal("1600.0000")
    notes: str = ""


class CandidateStagePatch(BaseModel):
    stage: str = Field(..., pattern="^(new|interview|driving_test|offer|hired|rejected)$")


class TrainingCreate(BaseModel):
    employee_id: str
    training_type: str = "SƏTƏM / Təhlükəsizlik"
    title: str = Field(..., min_length=3, max_length=200)
    completed_date: date = Field(default_factory=date.today)
    valid_until: Optional[date] = None
    score_pct: int = 95
    certificate_no: str = ""


# ---------- 1. HR Dashboard & Admin Statistics ----------

@router.get("/dashboard")
async def get_hr_dashboard(request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    emp_stmt = select(HrEmployee).where(HrEmployee.tenant_id == tid)
    pay_stmt = select(HrPayrollRecord).where(HrPayrollRecord.tenant_id == tid)
    if req_cid:
        emp_stmt = emp_stmt.where(HrEmployee.company_id == req_cid)
        pay_stmt = pay_stmt.where(HrPayrollRecord.company_id == req_cid)
    emps = (await db.execute(emp_stmt)).scalars().all()
    emp_ids = {e.id for e in emps}
    drvs = (await db.execute(select(HrDriverProfile).where(HrDriverProfile.tenant_id == tid))).scalars().all()
    if req_cid:
        drvs = [d for d in drvs if d.employee_id in emp_ids]
    leaves = (await db.execute(select(HrLeaveRequest).where(HrLeaveRequest.tenant_id == tid))).scalars().all()
    if req_cid:
        leaves = [l for l in leaves if l.employee_id in emp_ids]
    payrolls = (await db.execute(pay_stmt)).scalars().all()
    att = (await db.execute(select(HrAttendanceRecord).where(HrAttendanceRecord.tenant_id == tid))).scalars().all()
    if req_cid:
        att = [a for a in att if a.employee_id in emp_ids]
    vacancies = (await db.execute(select(HrJobVacancy).where(HrJobVacancy.tenant_id == tid, HrJobVacancy.status == "open"))).scalars().all()

    active_emps = [e for e in emps if e.status != "terminated"]
    emp_map = {e.id: e for e in emps}
    dept_counts: dict[str, int] = defaultdict(int)
    monthly_base_payroll = ZERO
    for e in active_emps:
        dept_counts[e.department] += 1
        monthly_base_payroll = q_money(monthly_base_payroll + e.base_salary_azn)

    doc_alerts = []
    expired_drivers = 0
    for d in drvs:
        emp = emp_map.get(d.employee_id)
        if not emp or emp.status == "terminated":
            continue
        comp = evaluate_driver_compliance(d)
        if not comp["can_dispatch"]:
            expired_drivers += 1
        for doc in comp["documents"]:
            if doc["status"] in ("expired", "expiring_soon"):
                doc_alerts.append(
                    {
                        "employee_id": emp.id,
                        "driver_name": f"{emp.first_name} {emp.last_name}",
                        "vehicle_plate": d.assigned_vehicle_plate,
                        "document": doc["label"],
                        "expiry_date": doc["expiry_date"],
                        "days_left": doc["days_left"],
                        "severity": doc["status"],
                    }
                )
    doc_alerts.sort(key=lambda x: x["days_left"] if x["days_left"] is not None else 999)

    latest_period = max((p.period_month for p in payrolls), default=date.today().strftime("%Y-%m"))
    latest_payroll_net = q_money(sum((p.net_payable_azn for p in payrolls if p.period_month == latest_period), ZERO))
    aetr_violations = sum(1 for a in att if a.aetr_violation)
    pending_leaves = sum(1 for l in leaves if l.status == "pending")

    return {
        "kpis": {
            "total_active_employees": len(active_emps),
            "total_drivers": sum(1 for e in active_emps if e.is_driver),
            "system_accounts_count": sum(1 for e in active_emps if e.has_system_account),
            "on_leave_count": sum(1 for e in active_emps if e.status == "on_leave"),
            "pending_leave_requests": pending_leaves,
            "expired_driver_docs_count": sum(1 for a in doc_alerts if a["severity"] == "expired"),
            "expiring_soon_docs_count": sum(1 for a in doc_alerts if a["severity"] == "expiring_soon"),
            "blocked_drivers_count": expired_drivers,
            "aetr_violations_count": aetr_violations,
            "open_vacancies_count": len(vacancies),
            "monthly_base_payroll_azn": money_str(monthly_base_payroll),
            "latest_payroll_period": latest_period,
            "latest_payroll_net_azn": money_str(latest_payroll_net),
        },
        "by_department": [{"department": k, "count": v} for k, v in sorted(dept_counts.items(), key=lambda x: -x[1])],
        "document_alerts": doc_alerts,
    }


@router.get("/statistics")
async def get_hr_statistics_for_admin(request: Request, db: AsyncSession = Depends(get_db)):
    dash = await get_hr_dashboard(request, db)
    return {"service": "04-hr", "kpis": dash["kpis"]}


# ---------- 2. Attendance & AETR Driver Hours ----------

@router.get("/attendance")
async def list_attendance(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(HrAttendanceRecord)
            .where(HrAttendanceRecord.tenant_id == tid)
            .order_by(desc(HrAttendanceRecord.work_date), desc(HrAttendanceRecord.created_at))
            .limit(200)
        )
    ).scalars().all()
    return {
        "total": len(rows),
        "violations_count": sum(1 for r in rows if r.aetr_violation),
        "records": [
            {
                "id": r.id,
                "employee_id": r.employee_id,
                "employee_name": r.employee_name,
                "work_date": r.work_date.isoformat(),
                "shift_label": r.shift_label,
                "status": r.status,
                "worked_hours": money_str(r.worked_hours),
                "overtime_hours": money_str(r.overtime_hours),
                "driving_hours": money_str(r.driving_hours),
                "rest_hours": money_str(r.rest_hours),
                "aetr_violation": r.aetr_violation,
                "notes": r.notes,
            }
            for r in rows
        ],
    }


@router.post("/attendance")
async def create_attendance(body: AttendanceCreate, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    emp = (await db.execute(select(HrEmployee).where(HrEmployee.id == body.employee_id, HrEmployee.tenant_id == tid))).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")
    drv_h = q_money(body.driving_hours)
    rest_h = q_money(body.rest_hours)
    # AETR International Trucking Standard: max 9h daily driving, min 11h daily rest
    violation = drv_h > Decimal("9.0000") or (drv_h > ZERO and rest_h < Decimal("9.0000"))
    rec = HrAttendanceRecord(
        tenant_id=tid,
        employee_id=emp.id,
        employee_name=f"{emp.first_name} {emp.last_name}",
        work_date=body.work_date,
        shift_label=body.shift_label,
        status=body.status,
        worked_hours=q_money(body.worked_hours),
        overtime_hours=q_money(body.overtime_hours),
        driving_hours=drv_h,
        rest_hours=rest_h,
        aetr_violation=violation,
        notes=body.notes,
    )
    db.add(rec)
    await record_hr_audit(
        db,
        action="ATTENDANCE",
        entity_type="Davamiyyət / AETR",
        entity_ref=emp.employee_code,
        summary=f"{rec.employee_name} ({body.work_date}) tabel qeydi: {body.status}, sürmə: {drv_h} saat",
        path="/api/v1/hr/attendance",
    )
    await db.commit()
    return {"id": rec.id, "aetr_violation": rec.aetr_violation}


# ---------- 3. Leave & Business Trips (Ezamiyyət) ----------

@router.get("/leaves")
async def list_leaves(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(HrLeaveRequest)
            .where(HrLeaveRequest.tenant_id == tid)
            .order_by(desc(HrLeaveRequest.created_at))
        )
    ).scalars().all()
    return {
        "total": len(rows),
        "leaves": [
            {
                "id": r.id,
                "employee_id": r.employee_id,
                "employee_name": r.employee_name,
                "leave_type": r.leave_type,
                "start_date": r.start_date.isoformat(),
                "end_date": r.end_date.isoformat(),
                "days_count": r.days_count,
                "destination_or_reason": r.destination_or_reason,
                "per_diem_azn": money_str(r.per_diem_azn),
                "status": r.status,
                "approved_by": r.approved_by,
            }
            for r in rows
        ],
    }


@router.post("/leaves")
async def create_leave(body: LeaveCreate, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    emp = (await db.execute(select(HrEmployee).where(HrEmployee.id == body.employee_id, HrEmployee.tenant_id == tid))).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")
    if body.end_date < body.start_date:
        raise HTTPException(status_code=400, detail="Bitmə tarixi başlanğıc tarixindən kiçik ola bilməz.")
    days = (body.end_date - body.start_date).days + 1
    req = HrLeaveRequest(
        tenant_id=tid,
        employee_id=emp.id,
        employee_name=f"{emp.first_name} {emp.last_name}",
        leave_type=body.leave_type,
        start_date=body.start_date,
        end_date=body.end_date,
        days_count=days,
        destination_or_reason=body.destination_or_reason,
        per_diem_azn=q_money(body.per_diem_azn),
        status="pending",
    )
    db.add(req)
    await record_hr_audit(
        db,
        action="LEAVE_CREATE",
        entity_type="Məzuniyyət / Ezamiyyət",
        entity_ref=emp.employee_code,
        summary=f"{req.employee_name} üçün {body.leave_type} müraciəti ({days} gün)",
        path="/api/v1/hr/leaves",
    )
    await db.commit()
    return {"id": req.id, "days_count": days, "status": req.status}


@router.patch("/leaves/{leave_id}")
async def decide_leave(leave_id: str, body: LeaveDecision, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req = (
        await db.execute(select(HrLeaveRequest).where(HrLeaveRequest.id == leave_id, HrLeaveRequest.tenant_id == tid))
    ).scalar_one_or_none()
    if not req:
        raise HTTPException(status_code=404, detail="Müraciət tapılmadı.")
    if req.status != "pending":
        raise HTTPException(status_code=400, detail="Bu müraciət artıq cavablandırılıb.")

    req.status = body.status
    req.approved_by = body.approved_by
    if body.status == "approved" and req.leave_type == "annual":
        emp = (await db.execute(select(HrEmployee).where(HrEmployee.id == req.employee_id))).scalar_one_or_none()
        if emp:
            emp.annual_leave_balance_days = max(0, emp.annual_leave_balance_days - req.days_count)

    await record_hr_audit(
        db,
        action="LEAVE_DECISION",
        entity_type="Məzuniyyət / Ezamiyyət",
        entity_ref=req.employee_name,
        summary=f"{req.employee_name} müraciəti {body.status} edildi ({req.days_count} gün)",
        http_method="PATCH",
        path=f"/api/v1/hr/leaves/{leave_id}",
    )
    await db.commit()
    return {"id": req.id, "status": req.status}


# ---------- 4. Payroll (AR DSMF / İTS / İşsizlik / Gəlir Vergisi) ----------

@router.get("/payroll/export")
async def export_payroll(period_month: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    stmt = select(HrPayrollRecord).where(HrPayrollRecord.tenant_id == tid)
    if period_month:
        stmt = stmt.where(HrPayrollRecord.period_month == period_month)
    rows_db = (await db.execute(stmt.order_by(desc(HrPayrollRecord.period_month), HrPayrollRecord.employee_name.asc()))).scalars().all()
    cols = [
        {"key": "period_month", "label": "Dövr"},
        {"key": "employee_name", "label": "Əməkdaş"},
        {"key": "department", "label": "Şöbə"},
        {"key": "base_salary_azn", "label": "Əsas Maaş"},
        {"key": "trip_bonus_azn", "label": "Reys / KPI Bonusu"},
        {"key": "per_diem_azn", "label": "Ezamiyyət"},
        {"key": "dsmf_employee_azn", "label": "DSMF"},
        {"key": "its_employee_azn", "label": "İTS (2%)"},
        {"key": "unemployment_employee_azn", "label": "İşsizlik (0.5%)"},
        {"key": "income_tax_azn", "label": "Gəlir Vergisi"},
        {"key": "deductions_fines_azn", "label": "Cərimə/Avans"},
        {"key": "net_payable_azn", "label": "Netto Ödəniləcək (AZN)"},
        {"key": "status", "label": "Status"},
    ]
    rows = [
        {
            "period_month": r.period_month,
            "employee_name": r.employee_name,
            "department": r.department,
            "base_salary_azn": money_str(r.base_salary_azn),
            "trip_bonus_azn": money_str(r.trip_bonus_azn),
            "per_diem_azn": money_str(r.per_diem_azn),
            "dsmf_employee_azn": money_str(r.dsmf_employee_azn),
            "its_employee_azn": money_str(r.its_employee_azn),
            "unemployment_employee_azn": money_str(r.unemployment_employee_azn),
            "income_tax_azn": money_str(r.income_tax_azn),
            "deductions_fines_azn": money_str(r.deductions_fines_azn),
            "net_payable_azn": money_str(r.net_payable_azn),
            "status": r.status,
        }
        for r in rows_db
    ]
    return xlsx_response(export_rows_to_xlsx("Əməkhaqqı Cədvəli", cols, rows), f"uyol_hr_payroll_{period_month or 'all'}.xlsx")


@router.get("/payroll")
async def list_payroll(request: Request, period_month: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(HrPayrollRecord).where(HrPayrollRecord.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(HrPayrollRecord.company_id == req_cid)
    if period_month:
        stmt = stmt.where(HrPayrollRecord.period_month == period_month)
    rows = (await db.execute(stmt.order_by(desc(HrPayrollRecord.period_month), HrPayrollRecord.employee_name.asc()))).scalars().all()
    total_gross = q_money(sum((r.gross_taxable_azn for r in rows), ZERO))
    total_net = q_money(sum((r.net_payable_azn for r in rows), ZERO))
    return {
        "total": len(rows),
        "total_gross_azn": money_str(total_gross),
        "total_net_azn": money_str(total_net),
        "records": [
            {
                "id": r.id,
                "company_id": getattr(r, "company_id", "") or "",
                "employee_id": r.employee_id,
                "employee_name": r.employee_name,
                "department": r.department,
                "period_month": r.period_month,
                "base_salary_azn": money_str(r.base_salary_azn),
                "trip_bonus_azn": money_str(r.trip_bonus_azn),
                "overtime_pay_azn": money_str(r.overtime_pay_azn),
                "per_diem_azn": money_str(r.per_diem_azn),
                "deductions_fines_azn": money_str(r.deductions_fines_azn),
                "gross_taxable_azn": money_str(r.gross_taxable_azn),
                "dsmf_employee_azn": money_str(r.dsmf_employee_azn),
                "its_employee_azn": money_str(r.its_employee_azn),
                "unemployment_employee_azn": money_str(r.unemployment_employee_azn),
                "income_tax_azn": money_str(r.income_tax_azn),
                "net_payable_azn": money_str(r.net_payable_azn),
                "status": r.status,
                "notes": r.notes,
            }
            for r in rows
        ],
    }


@router.post("/payroll/generate")
async def generate_monthly_payroll(body: PayrollGenerateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    emp_stmt = select(HrEmployee).where(HrEmployee.tenant_id == tid, HrEmployee.status != "terminated")
    if req_cid:
        emp_stmt = emp_stmt.where(HrEmployee.company_id == req_cid)
    emps = (await db.execute(emp_stmt)).scalars().all()
    existing_ids = set(
        (
            await db.execute(
                select(HrPayrollRecord.employee_id).where(
                    HrPayrollRecord.tenant_id == tid, HrPayrollRecord.period_month == body.period_month
                )
            )
        ).scalars().all()
    )
    created = 0
    for e in emps:
        if e.id in existing_ids:
            continue
        calc = calculate_az_payroll(base_salary_azn=e.base_salary_azn)
        db.add(
            HrPayrollRecord(
                tenant_id=tid,
                company_id=getattr(e, "company_id", "") or "",
                employee_id=e.id,
                employee_name=f"{e.first_name} {e.last_name}",
                department=e.department,
                period_month=body.period_month,
                base_salary_azn=e.base_salary_azn,
                **calc,
                status="draft",
            )
        )
        created += 1
    await record_hr_audit(
        db,
        action="PAYROLL_GENERATE",
        entity_type="Əməkhaqqı",
        entity_ref=body.period_month,
        summary=f"{body.period_month} dövrü üçün {created} əməkdaşın əməkhaqqı cədvəli yaradıldı",
        path="/api/v1/hr/payroll/generate",
    )
    await db.commit()
    return {"period_month": body.period_month, "created_count": created}


@router.patch("/payroll/{record_id}")
async def update_payroll_record(record_id: str, body: PayrollPatch, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rec = (
        await db.execute(select(HrPayrollRecord).where(HrPayrollRecord.id == record_id, HrPayrollRecord.tenant_id == tid))
    ).scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Əməkhaqqı qeydi tapılmadı.")
    if body.base_salary_azn is not None:
        rec.base_salary_azn = q_money(body.base_salary_azn)
    if body.trip_bonus_azn is not None:
        rec.trip_bonus_azn = q_money(body.trip_bonus_azn)
    if body.overtime_pay_azn is not None:
        rec.overtime_pay_azn = q_money(body.overtime_pay_azn)
    if body.per_diem_azn is not None:
        rec.per_diem_azn = q_money(body.per_diem_azn)
    if body.deductions_fines_azn is not None:
        rec.deductions_fines_azn = q_money(body.deductions_fines_azn)
    if body.notes is not None:
        rec.notes = body.notes

    calc = calculate_az_payroll(
        rec.base_salary_azn, rec.trip_bonus_azn, rec.overtime_pay_azn, rec.per_diem_azn, rec.deductions_fines_azn
    )
    for k, v in calc.items():
        setattr(rec, k, v)
    if body.status is not None:
        rec.status = body.status

    await record_hr_audit(
        db,
        action="PAYROLL_UPDATE",
        entity_type="Əməkhaqqı",
        entity_ref=f"{rec.employee_name} ({rec.period_month})",
        summary=f"{rec.employee_name} əməkhaqqı yeniləndi: Netto {money_str(rec.net_payable_azn)} AZN, status: {rec.status}",
        http_method="PATCH",
        path=f"/api/v1/hr/payroll/{record_id}",
    )
    await db.commit()
    return {"id": rec.id, "net_payable_azn": money_str(rec.net_payable_azn), "status": rec.status}


@router.post("/payroll/bulk-status")
async def bulk_update_payroll_status(body: PayrollBulkStatusRequest, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(HrPayrollRecord).where(
                HrPayrollRecord.tenant_id == tid,
                HrPayrollRecord.period_month == body.period_month,
            )
        )
    ).scalars().all()
    updated = 0
    for r in rows:
        if body.status == "approved" and r.status == "draft":
            r.status = "approved"
            updated += 1
        elif body.status == "paid" and r.status in ("draft", "approved"):
            r.status = "paid"
            r.paid_total_azn = r.net_payable_azn
            r.remaining_payable_azn = ZERO
            updated += 1
    await record_hr_audit(
        db,
        action="PAYROLL_BULK_STATUS",
        entity_type="Əməkhaqqı",
        entity_ref=body.period_month,
        summary=f"{body.period_month} dövrü üzrə {updated} əməkdaşın maaşı '{body.status}' edildi",
        path="/api/v1/hr/payroll/bulk-status",
    )
    await db.commit()
    return {"period_month": body.period_month, "updated_count": updated, "status": body.status}


@router.post("/payroll/calculate")
async def calculate_payroll_preview(body: PayrollCalculateRequest):
    """Live AR Private Non-Oil Sector Salary & Employer Cost Calculator."""
    calc = calculate_az_payroll(
        body.base_salary_azn,
        body.trip_bonus_azn,
        body.overtime_pay_azn,
        body.per_diem_azn,
        body.deductions_fines_azn,
    )
    gross = calc["gross_taxable_azn"]
    # Employer statutory contributions (AR non-oil private sector):
    # DSMF Employer: 22% up to 200 AZN (= 44 AZN) + 15% over 200 AZN
    if gross <= ZERO:
        emp_dsmf = ZERO
        emp_its = ZERO
        emp_unemp = ZERO
    else:
        emp_dsmf = (
            q_money(gross * Decimal("0.22"))
            if gross <= Decimal("200.0000")
            else q_money(Decimal("44.0000") + (gross - Decimal("200.0000")) * Decimal("0.15"))
        )
        emp_its = (
            q_money(gross * Decimal("0.02"))
            if gross <= Decimal("8000.0000")
            else q_money(Decimal("160.0000") + (gross - Decimal("8000.0000")) * Decimal("0.005"))
        )
        emp_unemp = q_money(gross * Decimal("0.005"))
    employer_total_cost = q_money(gross + q_money(body.per_diem_azn) + emp_dsmf + emp_its + emp_unemp)
    return {
        "gross_taxable_azn": money_str(calc["gross_taxable_azn"]),
        "dsmf_employee_azn": money_str(calc["dsmf_employee_azn"]),
        "its_employee_azn": money_str(calc["its_employee_azn"]),
        "unemployment_employee_azn": money_str(calc["unemployment_employee_azn"]),
        "income_tax_azn": money_str(calc["income_tax_azn"]),
        "net_payable_azn": money_str(calc["net_payable_azn"]),
        "employer_dsmf_azn": money_str(emp_dsmf),
        "employer_its_azn": money_str(emp_its),
        "employer_unemployment_azn": money_str(emp_unemp),
        "employer_total_cost_azn": money_str(employer_total_cost),
    }


# ---------- 5. Recruitment (Vacancies & Candidates -> One-Click Hire!) ----------

@router.get("/recruitment")
async def get_recruitment(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    vacs = (await db.execute(select(HrJobVacancy).where(HrJobVacancy.tenant_id == tid).order_by(desc(HrJobVacancy.created_at)))).scalars().all()
    cands = (await db.execute(select(HrCandidate).where(HrCandidate.tenant_id == tid).order_by(desc(HrCandidate.created_at)))).scalars().all()
    return {
        "vacancies": [
            {
                "id": v.id,
                "title": v.title,
                "department": v.department,
                "salary_range": v.salary_range,
                "requirements": v.requirements,
                "is_driver_role": v.is_driver_role,
                "open_positions": v.open_positions,
                "status": v.status,
            }
            for v in vacs
        ],
        "candidates": [
            {
                "id": c.id,
                "vacancy_id": c.vacancy_id,
                "vacancy_title": c.vacancy_title,
                "full_name": c.full_name,
                "phone": c.phone,
                "email": c.email,
                "experience_years": c.experience_years,
                "license_categories": c.license_categories,
                "expected_salary_azn": money_str(c.expected_salary_azn),
                "stage": c.stage,
                "hired_employee_id": c.hired_employee_id,
                "notes": c.notes,
            }
            for c in cands
        ],
    }


@router.post("/vacancies")
async def create_vacancy(body: VacancyCreate, db: AsyncSession = Depends(get_db)):
    v = HrJobVacancy(tenant_id=config.default_tenant_id, **body.model_dump())
    db.add(v)
    await db.commit()
    await db.refresh(v)
    return {"id": v.id, "title": v.title}


@router.post("/candidates")
async def create_candidate(body: CandidateCreate, db: AsyncSession = Depends(get_db)):
    c = HrCandidate(
        tenant_id=config.default_tenant_id,
        vacancy_id=body.vacancy_id,
        vacancy_title=body.vacancy_title,
        full_name=body.full_name.strip(),
        phone=body.phone.strip(),
        email=body.email.strip(),
        experience_years=body.experience_years,
        license_categories=body.license_categories.strip(),
        expected_salary_azn=q_money(body.expected_salary_azn),
        notes=body.notes,
    )
    db.add(c)
    await db.commit()
    await db.refresh(c)
    return {"id": c.id, "full_name": c.full_name}


@router.patch("/candidates/{candidate_id}/stage")
async def update_candidate_stage(candidate_id: str, body: CandidateStagePatch, db: AsyncSession = Depends(get_db)):
    c = (await db.execute(select(HrCandidate).where(HrCandidate.id == candidate_id))).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Namizəd tapılmadı.")
    c.stage = body.stage
    await db.commit()
    return {"id": c.id, "stage": c.stage}


@router.post("/candidates/{candidate_id}/hire")
async def hire_candidate_to_employee(candidate_id: str, db: AsyncSession = Depends(get_db)):
    """One-click recruitment conversion: turns a candidate into a real HrEmployee (+ HrDriverProfile if driver)."""
    tid = config.default_tenant_id
    c = (await db.execute(select(HrCandidate).where(HrCandidate.id == candidate_id, HrCandidate.tenant_id == tid))).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Namizəd tapılmadı.")
    if c.hired_employee_id:
        raise HTTPException(status_code=400, detail="Bu namizəd artıq əməkdaş kimi işə qəbul edilib.")

    parts = c.full_name.strip().split(" ", 1)
    first_n = parts[0]
    last_n = parts[1] if len(parts) > 1 else "Əməkdaş"
    is_drv = bool(c.license_categories) or ("sürücü" in c.vacancy_title.lower())
    code = f"EMP-{str(uuid4().int)[:5]}"

    synced = await sync_employee_account_to_tasks(
        full_name=c.full_name,
        email=c.email or f"{first_n.lower()}@uyol.az",
        phone=c.phone,
        department="Avtopark / Sürücülər" if is_drv else "Əməliyyat / Dispetçer",
        role_code="driver" if is_drv else "dispatcher",
    )

    emp = HrEmployee(
        tenant_id=tid,
        employee_code=code,
        first_name=first_n,
        last_name=last_n,
        phone=c.phone,
        email=c.email or f"{first_n.lower()}@uyol.az",
        department="Avtopark / Sürücülər" if is_drv else "Əməliyyat / Dispetçer",
        position=c.vacancy_title or ("TIR Sürücüsü" if is_drv else "Mütəxəssis"),
        is_driver=is_drv,
        base_salary_azn=c.expected_salary_azn,
        has_system_account=True,
        username=first_n.lower(),
        system_role="driver" if is_drv else "dispatcher",
        tasks_account_synced=synced,
        status="probation",
    )
    db.add(emp)
    await db.flush()
    if is_drv:
        db.add(
            HrDriverProfile(
                tenant_id=tid,
                employee_id=emp.id,
                license_categories=c.license_categories or "B, C, CE",
                driver_status="available",
            )
        )
    c.stage = "hired"
    c.hired_employee_id = emp.id
    await record_hr_audit(
        db,
        action="HIRE",
        entity_type="İşə Qəbul",
        entity_ref=emp.employee_code,
        summary=f"Namizəd {c.full_name} işə qəbul edilərək əməkdaş bazasına əlavə edildi ({emp.employee_code})",
        path=f"/api/v1/hr/candidates/{candidate_id}/hire",
    )
    await db.commit()
    return {"employee_id": emp.id, "employee_code": emp.employee_code, "full_name": c.full_name}


# ---------- 6. Trainings (SƏTƏM / HSE / ADR / Eco-Driving) & Audit ----------

@router.get("/trainings")
async def list_trainings(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(select(HrTrainingRecord).where(HrTrainingRecord.tenant_id == tid).order_by(desc(HrTrainingRecord.completed_date)))
    ).scalars().all()
    return {
        "total": len(rows),
        "trainings": [
            {
                "id": r.id,
                "employee_id": r.employee_id,
                "employee_name": r.employee_name,
                "training_type": r.training_type,
                "title": r.title,
                "completed_date": r.completed_date.isoformat(),
                "valid_until": r.valid_until.isoformat() if r.valid_until else None,
                "score_pct": r.score_pct,
                "certificate_no": r.certificate_no,
            }
            for r in rows
        ],
    }


@router.post("/trainings")
async def create_training(body: TrainingCreate, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    emp = (await db.execute(select(HrEmployee).where(HrEmployee.id == body.employee_id, HrEmployee.tenant_id == tid))).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")
    tr = HrTrainingRecord(
        tenant_id=tid,
        employee_id=emp.id,
        employee_name=f"{emp.first_name} {emp.last_name}",
        training_type=body.training_type,
        title=body.title.strip(),
        completed_date=body.completed_date,
        valid_until=body.valid_until,
        score_pct=body.score_pct,
        certificate_no=body.certificate_no.strip(),
    )
    db.add(tr)
    await record_hr_audit(
        db, action="TRAINING", entity_type="SƏTƏM / Təlim", entity_ref=emp.employee_code, summary=f"{tr.employee_name} təlimi tamamladı: {tr.title} ({tr.score_pct}%)", path="/api/v1/hr/trainings"
    )
    await db.commit()
    return {"id": tr.id, "title": tr.title}


@router.get("/audit-logs")
async def list_hr_audit_logs(limit: int = Query(default=150, le=500), db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(select(HrAuditLog).where(HrAuditLog.tenant_id == tid).order_by(desc(HrAuditLog.created_at)).limit(limit))
    ).scalars().all()
    return {
        "deletion_allowed": False,
        "total": len(rows),
        "logs": [
            {
                "id": r.id,
                "actor_name": r.actor_name,
                "actor_role": r.actor_role,
                "action": r.action,
                "entity_type": r.entity_type,
                "entity_ref": r.entity_ref,
                "summary": r.summary,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows
        ],
    }


@router.delete("/audit-logs/{log_id}")
async def forbid_hr_audit_delete(log_id: str):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={"code": "AUDIT_LOG_IMMUTABLE", "message": "HR audit logları silinə bilməz!"},
    )

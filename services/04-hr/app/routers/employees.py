from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Optional
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import record_hr_audit, sync_employee_account_to_tasks
from app.config import config
from app.database import get_db
from app.decimal_utils import money_str, q_money
from app.models import HrContract, HrDriverProfile, HrEmployee
from app.payroll_engine import evaluate_driver_compliance
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/hr", tags=["HR: Əməkdaşlar, Sistem Hesabları & Sürücü Kadrları"])

DEPARTMENTS = [
    "Rəhbərlik",
    "Əməliyyat / Dispetçer",
    "Avtopark / Sürücülər",
    "Gömrük / Hüquq",
    "Anbar (WMS)",
    "Maliyyə / Mühasibatlıq",
    "İnsan Resursları (HR)",
    "Satış / CRM",
]

SYSTEM_ROLES = [
    {"code": "owner", "label": "Şirkət Sahibi"},
    {"code": "hr_manager", "label": "HR Menecer"},
    {"code": "manager", "label": "Əməliyyat Meneceri"},
    {"code": "dispatcher", "label": "Dispetçer"},
    {"code": "driver", "label": "TIR Sürücüsü"},
    {"code": "broker", "label": "Gömrük Brokeri"},
    {"code": "warehouse", "label": "Anbar Rəisi"},
    {"code": "accountant", "label": "Mühasib"},
    {"code": "viewer", "label": "İzləyici"},
]


class DriverProfileInput(BaseModel):
    license_number: str = ""
    license_categories: str = "B, C, CE"
    license_expiry: Optional[date] = None
    has_adr: bool = False
    adr_certificate_no: str = ""
    adr_expiry: Optional[date] = None
    tachograph_card_no: str = ""
    tachograph_expiry: Optional[date] = None
    medical_expiry: Optional[date] = None
    passport_no: str = ""
    passport_expiry: Optional[date] = None
    visa_region: str = "Şengen / Türkiyə"
    visa_expiry: Optional[date] = None
    assigned_vehicle_plate: str = ""
    driver_status: str = "available"
    safety_score: int = 95


class EmployeeCreate(BaseModel):
    first_name: str = Field(..., min_length=2, max_length=80)
    last_name: str = Field(..., min_length=2, max_length=80)
    patronymic: str = ""
    birth_date: Optional[date] = None
    fin_code: str = ""
    id_card_number: str = ""
    phone: str = Field(..., min_length=6, max_length=40)
    email: str = ""
    emergency_contact: str = ""
    department: str = "Əməliyyat / Dispetçer"
    position: str = Field(..., min_length=2, max_length=120)
    is_driver: bool = False
    hire_date: date = Field(default_factory=date.today)
    contract_type: str = Field(default="indefinite", pattern="^(indefinite|fixed_term|service)$")
    work_schedule: str = "5 gün (09:00-18:00)"
    base_salary_azn: Decimal = Decimal("1200.0000")
    bank_iban: str = ""
    annual_leave_balance_days: int = 21
    has_system_account: bool = True
    username: str = ""
    system_role: str = "dispatcher"
    sync_to_tasks: bool = True
    company_id: str = ""
    notes: str = ""
    driver_profile: Optional[DriverProfileInput] = None


class EmployeePatch(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    company_id: Optional[str] = None
    birth_date: Optional[date] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    department: Optional[str] = None
    position: Optional[str] = None
    base_salary_azn: Optional[Decimal] = None
    salary_currency: Optional[str] = None
    pay_model: Optional[str] = Field(default=None, pattern="^(monthly_salary|trip_based)$")
    manager_commission_pct: Optional[Decimal] = None
    bank_iban: Optional[str] = None
    contract_type: Optional[str] = None
    annual_leave_balance_days: Optional[int] = None
    has_system_account: Optional[bool] = None
    system_role: Optional[str] = None
    status: Optional[str] = Field(default=None, pattern="^(active|probation|on_leave|terminated)$")
    notes: Optional[str] = None


class DriverProfilePatch(BaseModel):
    license_number: Optional[str] = None
    license_categories: Optional[str] = None
    license_expiry: Optional[date] = None
    has_adr: Optional[bool] = None
    adr_certificate_no: Optional[str] = None
    adr_expiry: Optional[date] = None
    tachograph_card_no: Optional[str] = None
    tachograph_expiry: Optional[date] = None
    medical_expiry: Optional[date] = None
    passport_no: Optional[str] = None
    passport_expiry: Optional[date] = None
    visa_region: Optional[str] = None
    visa_expiry: Optional[date] = None
    assigned_vehicle_plate: Optional[str] = None
    driver_status: Optional[str] = Field(default=None, pattern="^(available|on_trip|resting|blocked_docs)$")
    safety_score: Optional[int] = None
    completed_trips_count: Optional[int] = None


def _birthday_metrics(bday: date | None, today: date | None = None) -> dict[str, Any]:
    if not bday:
        return {"birth_date": None, "is_birthday_today": False, "days_until_birthday": None, "age_turning": None}
    ref = today or date.today()
    try:
        next_bd = date(ref.year, bday.month, bday.day)
    except ValueError:
        next_bd = date(ref.year, bday.month, 28)
    if next_bd < ref:
        try:
            next_bd = date(ref.year + 1, bday.month, bday.day)
        except ValueError:
            next_bd = date(ref.year + 1, bday.month, 28)
    days_until = (next_bd - ref).days
    return {
        "birth_date": bday.isoformat(),
        "is_birthday_today": days_until == 0,
        "days_until_birthday": days_until,
        "age_turning": next_bd.year - bday.year,
        "next_birthday_date": next_bd.isoformat(),
    }


async def _notify_tasks_chat_birthday(emp: HrEmployee, bday_meta: dict[str, Any]) -> bool:
    """Pushes a birthday celebration message to 02-tasks Team Chat over HTTP (idempotent)."""
    try:
        full_name = f"{emp.first_name} {emp.last_name}".strip()
        async with httpx.AsyncClient(timeout=2.5) as client:
            r = await client.post(
                f"{config.tasks_service_url}/api/v1/tasks/chat/birthday-announcement",
                json={
                    "employee_id": emp.id,
                    "employee_code": emp.employee_code,
                    "full_name": full_name,
                    "department": emp.department,
                    "position": emp.position,
                    "birth_date": bday_meta.get("birth_date") or "",
                    "age_turning": bday_meta.get("age_turning"),
                },
            )
            return r.status_code == 200
    except Exception:
        return False


def _serialize_employee(e: HrEmployee, drv: HrDriverProfile | None = None) -> dict[str, Any]:
    full_name = f"{e.first_name} {e.last_name}".strip()
    bmeta = _birthday_metrics(e.birth_date)
    out: dict[str, Any] = {
        "id": e.id,
        "company_id": getattr(e, "company_id", "") or "",
        "employee_code": e.employee_code,
        "first_name": e.first_name,
        "last_name": e.last_name,
        "patronymic": e.patronymic,
        "full_name": full_name,
        "birth_date": bmeta["birth_date"],
        "is_birthday_today": bmeta["is_birthday_today"],
        "days_until_birthday": bmeta["days_until_birthday"],
        "age_turning": bmeta["age_turning"],
        "fin_code": e.fin_code,
        "id_card_number": e.id_card_number,
        "phone": e.phone,
        "email": e.email,
        "emergency_contact": e.emergency_contact,
        "department": e.department,
        "position": e.position,
        "is_driver": e.is_driver,
        "hire_date": e.hire_date.isoformat(),
        "contract_type": e.contract_type,
        "work_schedule": e.work_schedule,
        "base_salary_azn": money_str(e.base_salary_azn),
        "salary_currency": e.salary_currency or "AZN",
        "pay_model": e.pay_model or ("trip_based" if e.is_driver else "monthly_salary"),
        "manager_commission_pct": money_str(e.manager_commission_pct),
        "bank_iban": e.bank_iban,
        "annual_leave_balance_days": e.annual_leave_balance_days,
        "has_system_account": e.has_system_account,
        "username": e.username,
        "system_role": e.system_role,
        "tasks_account_synced": e.tasks_account_synced,
        "status": e.status,
        "notes": e.notes,
        "driver_profile": None,
    }
    if drv is not None:
        comp = evaluate_driver_compliance(drv)
        out["driver_profile"] = {
            "id": drv.id,
            "employee_id": drv.employee_id,
            "license_number": drv.license_number,
            "license_categories": drv.license_categories,
            "license_expiry": drv.license_expiry.isoformat() if drv.license_expiry else None,
            "has_adr": drv.has_adr,
            "adr_certificate_no": drv.adr_certificate_no,
            "adr_expiry": drv.adr_expiry.isoformat() if drv.adr_expiry else None,
            "tachograph_card_no": drv.tachograph_card_no,
            "tachograph_expiry": drv.tachograph_expiry.isoformat() if drv.tachograph_expiry else None,
            "medical_expiry": drv.medical_expiry.isoformat() if drv.medical_expiry else None,
            "passport_no": drv.passport_no,
            "passport_expiry": drv.passport_expiry.isoformat() if drv.passport_expiry else None,
            "visa_region": drv.visa_region,
            "visa_expiry": drv.visa_expiry.isoformat() if drv.visa_expiry else None,
            "assigned_vehicle_plate": drv.assigned_vehicle_plate,
            "driver_status": "blocked_docs" if not comp["can_dispatch"] else drv.driver_status,
            "safety_score": drv.safety_score,
            "completed_trips_count": drv.completed_trips_count,
            "compliance": comp,
        }
    return out


@router.get("/meta")
async def get_hr_meta():
    return {"departments": DEPARTMENTS, "system_roles": SYSTEM_ROLES}


@router.get("/employees/export")
async def export_employees(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    emps = (
        await db.execute(select(HrEmployee).where(HrEmployee.tenant_id == tid).order_by(HrEmployee.employee_code.asc()))
    ).scalars().all()
    cols = [
        {"key": "employee_code", "label": "Kod"},
        {"key": "full_name", "label": "Ad Soyad"},
        {"key": "fin_code", "label": "FİN"},
        {"key": "department", "label": "Şöbə"},
        {"key": "position", "label": "Vəzifə"},
        {"key": "phone", "label": "Telefon"},
        {"key": "email", "label": "E-poçt"},
        {"key": "base_salary_azn", "label": "Əsas Maaş (AZN)"},
        {"key": "system_role", "label": "Sistem Rolu"},
        {"key": "status", "label": "Status"},
    ]
    rows = [
        {
            "employee_code": e.employee_code,
            "full_name": f"{e.first_name} {e.last_name}",
            "fin_code": e.fin_code,
            "department": e.department,
            "position": e.position,
            "phone": e.phone,
            "email": e.email,
            "base_salary_azn": money_str(e.base_salary_azn),
            "system_role": e.system_role,
            "status": e.status,
        }
        for e in emps
    ]
    await record_hr_audit(
        db, action="EXPORT", entity_type="Əməkdaşlar", summary="HR əməkdaş siyahısı Excel-ə ixrac edildi", http_method="GET", path="/api/v1/hr/employees/export"
    )
    await db.commit()
    return xlsx_response(export_rows_to_xlsx("HR Əməkdaşlar", cols, rows), "uyol_hr_emekdaslar.xlsx")


@router.get("/employees")
async def list_employees(
    request: Request,
    department: Optional[str] = None,
    status: Optional[str] = None,
    drivers_only: bool = False,
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(HrEmployee).where(HrEmployee.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(HrEmployee.company_id == req_cid)
    if department:
        stmt = stmt.where(HrEmployee.department == department)
    if status:
        stmt = stmt.where(HrEmployee.status == status)
    if drivers_only:
        stmt = stmt.where(HrEmployee.is_driver == True)  # noqa: E712
    emps = (await db.execute(stmt.order_by(desc(HrEmployee.created_at)))).scalars().all()
    drvs = (await db.execute(select(HrDriverProfile).where(HrDriverProfile.tenant_id == tid))).scalars().all()
    drv_map = {d.employee_id: d for d in drvs}
    return {
        "total": len(emps),
        "employees": [_serialize_employee(e, drv_map.get(e.id)) for e in emps],
    }


@router.post("/employees")
async def create_employee(body: EmployeeCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    resolved_cid = (body.company_id or get_requested_company_id(request) or "").strip()
    code = f"EMP-{str(uuid4().int)[:5]}"
    full_name = f"{body.first_name.strip()} {body.last_name.strip()}"
    username = body.username.strip() or (
        f"{body.first_name.strip().lower()}.{body.last_name.strip().lower()}".replace("ə", "e").replace("ş", "s").replace("ğ", "g").replace("ı", "i").replace("ö", "o").replace("ü", "u").replace("ç", "c")
    )

    synced_tasks = False
    if body.has_system_account and body.sync_to_tasks:
        synced_tasks = await sync_employee_account_to_tasks(
            full_name=full_name,
            email=body.email.strip() or f"{username}@uyol.az",
            phone=body.phone.strip(),
            department=body.department,
            role_code=body.system_role,
        )

    emp = HrEmployee(
        tenant_id=tid,
        company_id=resolved_cid,
        employee_code=code,
        first_name=body.first_name.strip(),
        last_name=body.last_name.strip(),
        patronymic=body.patronymic.strip(),
        birth_date=body.birth_date,
        fin_code=body.fin_code.strip().upper(),
        id_card_number=body.id_card_number.strip().upper(),
        phone=body.phone.strip(),
        email=body.email.strip() or f"{username}@uyol.az",
        emergency_contact=body.emergency_contact.strip(),
        department=body.department,
        position=body.position.strip(),
        is_driver=body.is_driver or (body.driver_profile is not None) or (body.system_role == "driver"),
        hire_date=body.hire_date,
        contract_type=body.contract_type,
        work_schedule=body.work_schedule,
        base_salary_azn=q_money(body.base_salary_azn),
        bank_iban=body.bank_iban.strip(),
        annual_leave_balance_days=body.annual_leave_balance_days,
        has_system_account=body.has_system_account,
        username=username if body.has_system_account else "",
        system_role=body.system_role,
        tasks_account_synced=synced_tasks,
        status="active",
        notes=body.notes,
    )
    db.add(emp)
    await db.flush()

    drv_obj: HrDriverProfile | None = None
    if emp.is_driver:
        dp = body.driver_profile or DriverProfileInput()
        drv_obj = HrDriverProfile(
            tenant_id=tid,
            employee_id=emp.id,
            **dp.model_dump(),
        )
        db.add(drv_obj)
        await db.flush()

    await record_hr_audit(
        db,
        action="CREATE",
        entity_type="Əməkdaş",
        entity_ref=emp.employee_code,
        summary=f"Yeni əməkdaş əlavə edildi: {full_name} ({emp.position}, {emp.department}; Sistem hesabı: {'Bəli' if emp.has_system_account else 'Xeyr'})",
        path="/api/v1/hr/employees",
    )
    await db.commit()
    bmeta = _birthday_metrics(emp.birth_date)
    if bmeta["is_birthday_today"]:
        await _notify_tasks_chat_birthday(emp, bmeta)
    return _serialize_employee(emp, drv_obj)


@router.patch("/employees/{employee_id}")
async def update_employee(employee_id: str, body: EmployeePatch, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    emp = (
        await db.execute(select(HrEmployee).where(HrEmployee.id == employee_id, HrEmployee.tenant_id == tid))
    ).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")
    updates = body.model_dump(exclude_none=True)
    for k, v in updates.items():
        if k in ("base_salary_azn", "manager_commission_pct"):
            v = q_money(v)
        setattr(emp, k, v)
    await record_hr_audit(
        db,
        action="UPDATE",
        entity_type="Əməkdaş",
        entity_ref=emp.employee_code,
        summary=f"{emp.first_name} {emp.last_name} məlumatları yeniləndi ({', '.join(updates.keys())})",
        http_method="PATCH",
        path=f"/api/v1/hr/employees/{employee_id}",
    )
    await db.commit()
    bmeta = _birthday_metrics(emp.birth_date)
    if "birth_date" in updates and bmeta["is_birthday_today"]:
        await _notify_tasks_chat_birthday(emp, bmeta)
    drv = (await db.execute(select(HrDriverProfile).where(HrDriverProfile.employee_id == emp.id))).scalar_one_or_none()
    return _serialize_employee(emp, drv)


@router.delete("/employees/{employee_id}")
async def terminate_or_delete_employee(
    employee_id: str,
    request: Request,
    hard: bool = False,
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    emp = (
        await db.execute(select(HrEmployee).where(HrEmployee.id == employee_id, HrEmployee.tenant_id == tid))
    ).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")
    if emp.system_role == "owner":
        raise HTTPException(status_code=400, detail="Şirkət sahibi hesabını silmək və ya işdən çıxarmaq olmaz.")

    full_name = f"{emp.first_name} {emp.last_name}"
    if hard:
        drv = (await db.execute(select(HrDriverProfile).where(HrDriverProfile.employee_id == emp.id))).scalar_one_or_none()
        from uyol_sdk.recycle_bin import archive_to_recycle_bin
        await archive_to_recycle_bin(
            service_code="04-hr",
            entity_type="hr_employee",
            entity_label="Əməkdaş (Kadr Kartı)",
            entity_id=emp.id,
            title=f"{full_name} ({emp.employee_code})",
            subtitle=f"{emp.department or ''} · {emp.position or ''}",
            obj=emp,
            children={"driver_profile": [drv]} if drv else None,
            request=request,
        )
        await db.delete(emp)
        summary = f"Əməkdaş Səbətə köçürüldü (7 gün): {full_name} ({emp.employee_code})"
    else:
        emp.status = "terminated"
        emp.has_system_account = False
        summary = f"Əməkdaş işdən çıxarıldı və sistem girişi bağlandı: {full_name}"
    await record_hr_audit(
        db, action="DELETE" if hard else "TERMINATE", entity_type="Əməkdaş", entity_ref=emp.employee_code, summary=summary, http_method="DELETE", path=f"/api/v1/hr/employees/{employee_id}"
    )
    await db.commit()
    return {"ok": True, "hard_deleted": hard, "employee_code": emp.employee_code, "in_recycle_bin": hard}


class EmployeeCompanyTransferRequest(BaseModel):
    target_company_id: str = Field(..., max_length=64)
    target_company_name: str = Field(default="", max_length=180)
    reason: str = Field(default="", max_length=300)
    update_active_contracts: bool = True


@router.post("/employees/{employee_id}/transfer-company")
async def transfer_employee_company(
    employee_id: str,
    body: EmployeeCompanyTransferRequest,
    db: AsyncSession = Depends(get_db),
):
    """1-click official legal employer transfer (e.g. A MMC -> B MMC) within the same Holding team."""
    tid = config.default_tenant_id
    emp = (
        await db.execute(select(HrEmployee).where(HrEmployee.id == employee_id, HrEmployee.tenant_id == tid))
    ).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")
    prev_cid = getattr(emp, "company_id", "") or ""
    new_cid = body.target_company_id.strip()
    emp.company_id = new_cid

    contracts_updated = 0
    if body.update_active_contracts:
        active_contracts = (
            await db.execute(
                select(HrContract).where(
                    HrContract.tenant_id == tid,
                    HrContract.employee_id == emp.id,
                    HrContract.status == "active",
                )
            )
        ).scalars().all()
        for c in active_contracts:
            c.company_id = new_cid
            contracts_updated += 1

    target_label = body.target_company_name.strip() or (new_cid or "Holdinq (Ümumi)")
    full_name = f"{emp.first_name} {emp.last_name}".strip()
    await record_hr_audit(
        db,
        action="TRANSFER_COMPANY",
        entity_type="Şirkət Dəyişimi",
        entity_ref=emp.employee_code,
        summary=(
            f"{full_name} rəsmi işəgötürən şirkəti dəyişdirildi → «{target_label}»"
            f"{f' (Səbəb: {body.reason.strip()})' if body.reason.strip() else ''}"
            f" · {contracts_updated} aktiv müqavilə yeniləndi"
        ),
        http_method="POST",
        path=f"/api/v1/hr/employees/{employee_id}/transfer-company",
    )
    await db.commit()
    drv = (await db.execute(select(HrDriverProfile).where(HrDriverProfile.employee_id == emp.id))).scalar_one_or_none()
    return {
        "ok": True,
        "previous_company_id": prev_cid,
        "target_company_id": new_cid,
        "contracts_updated": contracts_updated,
        "employee": _serialize_employee(emp, drv),
    }


# ---------- Drivers Compliance & Live Feed for 01-logistics ----------

@router.get("/drivers")
async def list_hr_drivers(request: Request, db: AsyncSession = Depends(get_db)):
    """
    Central Driver Master & Compliance Matrix (CE License, ADR, Tachograph, Medical, Passport, Visa).
    Also consumed via HTTP by Servis 1 (01-logistics) Vehicles dropdown when hr_service_enabled=True!
    """
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    emp_stmt = select(HrEmployee).where(HrEmployee.tenant_id == tid, HrEmployee.is_driver == True, HrEmployee.status != "terminated")  # noqa: E712
    if req_cid:
        emp_stmt = emp_stmt.where(HrEmployee.company_id == req_cid)
    emps = (await db.execute(emp_stmt)).scalars().all()
    drvs = (await db.execute(select(HrDriverProfile).where(HrDriverProfile.tenant_id == tid))).scalars().all()
    drv_map = {d.employee_id: d for d in drvs}

    items = []
    alerts = []
    for e in emps:
        drv = drv_map.get(e.id)
        if not drv:
            continue
        ser = _serialize_employee(e, drv)
        dp = ser["driver_profile"]
        items.append(
            {
                "id": e.id,
                "employee_code": e.employee_code,
                "first_name": e.first_name,
                "last_name": e.last_name,
                "full_name": ser["full_name"],
                "phone": e.phone,
                "fin_code": e.fin_code,
                "status": dp["driver_status"],
                "assigned_vehicle_plate": dp["assigned_vehicle_plate"],
                "license_number": dp["license_number"],
                "license_categories": dp["license_categories"],
                "license_expiry": dp["license_expiry"],
                "has_adr": dp["has_adr"],
                "adr_expiry": dp["adr_expiry"],
                "tachograph_card_no": dp["tachograph_card_no"],
                "tachograph_expiry": dp["tachograph_expiry"],
                "medical_expiry": dp["medical_expiry"],
                "passport_expiry": dp["passport_expiry"],
                "visa_region": dp["visa_region"],
                "visa_expiry": dp["visa_expiry"],
                "safety_score": dp["safety_score"],
                "completed_trips_count": dp["completed_trips_count"],
                "compliance": dp["compliance"],
            }
        )
        for doc in dp["compliance"]["documents"]:
            if doc["status"] in ("expired", "expiring_soon"):
                alerts.append(
                    {
                        "employee_id": e.id,
                        "driver_name": ser["full_name"],
                        "vehicle_plate": dp["assigned_vehicle_plate"],
                        "document": doc["label"],
                        "expiry_date": doc["expiry_date"],
                        "days_left": doc["days_left"],
                        "severity": doc["status"],
                    }
                )

    alerts.sort(key=lambda a: a["days_left"] if a["days_left"] is not None else 999)
    return {"total": len(items), "alerts_count": len(alerts), "alerts": alerts, "drivers": items}


@router.patch("/drivers/{employee_id}")
async def update_driver_profile(employee_id: str, body: DriverProfilePatch, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    drv = (
        await db.execute(
            select(HrDriverProfile).where(HrDriverProfile.employee_id == employee_id, HrDriverProfile.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if not drv:
        raise HTTPException(status_code=404, detail="Sürücü profili tapılmadı.")
    updates = body.model_dump(exclude_none=True)
    for k, v in updates.items():
        setattr(drv, k, v)
    await record_hr_audit(
        db,
        action="UPDATE_DRIVER_DOCS",
        entity_type="Sürücü Sənədləri",
        entity_ref=employee_id,
        summary=f"Sürücü profili və sənədləri yeniləndi ({', '.join(updates.keys())})",
        http_method="PATCH",
        path=f"/api/v1/hr/drivers/{employee_id}",
    )
    await db.commit()
    emp = (await db.execute(select(HrEmployee).where(HrEmployee.id == employee_id))).scalar_one()
    return _serialize_employee(emp, drv)


# ============================================================================
# AD GÜNLƏRİ (Birthdays Calendar & Auto Chat Announcement to 02-tasks)
# ============================================================================
class BirthdayPatch(BaseModel):
    birth_date: date


@router.get("/birthdays")
async def list_birthdays(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    today = date.today()
    emps = (
        await db.execute(
            select(HrEmployee).where(HrEmployee.tenant_id == tid, HrEmployee.status != "terminated")
        )
    ).scalars().all()

    items: list[dict[str, Any]] = []
    missing_count = 0
    for e in emps:
        bmeta = _birthday_metrics(e.birth_date, today)
        if not e.birth_date:
            missing_count += 1
        items.append(
            {
                "employee_id": e.id,
                "employee_code": e.employee_code,
                "full_name": f"{e.first_name} {e.last_name}".strip(),
                "department": e.department,
                "position": e.position,
                "phone": e.phone,
                "email": e.email,
                **bmeta,
            }
        )

    with_bday = [x for x in items if x["birth_date"]]
    with_bday.sort(key=lambda x: x["days_until_birthday"] if x["days_until_birthday"] is not None else 999)
    today_bdays = [x for x in with_bday if x["is_birthday_today"]]
    upcoming_30 = [x for x in with_bday if 0 < (x["days_until_birthday"] or 999) <= 30]

    return {
        "today_date": today.isoformat(),
        "today_count": len(today_bdays),
        "upcoming_30_count": len(upcoming_30),
        "missing_birth_date_count": missing_count,
        "today_birthdays": today_bdays,
        "upcoming_birthdays": upcoming_30,
        "all_employees": items,
    }


@router.patch("/birthdays/{employee_id}")
async def update_employee_birthday(employee_id: str, body: BirthdayPatch, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    emp = (
        await db.execute(select(HrEmployee).where(HrEmployee.id == employee_id, HrEmployee.tenant_id == tid))
    ).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")
    emp.birth_date = body.birth_date
    full_name = f"{emp.first_name} {emp.last_name}".strip()
    await record_hr_audit(
        db,
        action="UPDATE_BIRTHDAY",
        entity_type="Ad Günü",
        entity_ref=emp.employee_code,
        summary=f"{full_name} əməkdaşının doğum tarixi yeniləndi: {body.birth_date.isoformat()}",
        http_method="PATCH",
        path=f"/api/v1/hr/birthdays/{employee_id}",
    )
    await db.commit()
    bmeta = _birthday_metrics(emp.birth_date)
    announced_in_chat = False
    if bmeta["is_birthday_today"]:
        announced_in_chat = await _notify_tasks_chat_birthday(emp, bmeta)
    return {
        "employee_id": emp.id,
        "full_name": full_name,
        "announced_in_chat": announced_in_chat,
        **bmeta,
    }


@router.post("/birthdays/announce-today")
async def announce_today_birthdays_to_chat(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    today = date.today()
    emps = (
        await db.execute(
            select(HrEmployee).where(HrEmployee.tenant_id == tid, HrEmployee.status != "terminated")
        )
    ).scalars().all()
    announced: list[str] = []
    for e in emps:
        bmeta = _birthday_metrics(e.birth_date, today)
        if bmeta["is_birthday_today"]:
            ok = await _notify_tasks_chat_birthday(e, bmeta)
            if ok:
                announced.append(f"{e.first_name} {e.last_name}".strip())
    return {"today_date": today.isoformat(), "announced_count": len(announced), "announced_employees": announced}

from __future__ import annotations

from copy import deepcopy
from datetime import date
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, to_decimal
from app.models import HrEmployee, HrPayrollRecord
from uyol_sdk.company_context import get_requested_company_id

router = APIRouter(prefix="/api/v1/hr/payroll-settlements", tags=["HR Manager Share, Driver Trip Pay & Partial Payments"])


class SettlementAdjustIn(BaseModel):
    manager_profit_share_azn: float | None = None
    trip_fees_total_azn: float | None = None
    trip_advances_paid_azn: float | None = None
    pay_model: str | None = None  # monthly_salary | trip_based


class PartialPaymentIn(BaseModel):
    amount_azn: float
    payment_date: str = ""
    method: str = "Köçürmə"  # Köçürmə | Nağd
    note: str = ""


def _recalc_remaining(rec: HrPayrollRecord, is_driver_trip_based: bool) -> None:
    paid = sum((to_decimal(p.get("amount_azn", 0)) for p in (rec.partial_payments or [])), ZERO)
    rec.paid_total_azn = paid
    if is_driver_trip_based:
        # Driver model: no monthly base salary — sum of route trip fees minus advances paid on trip
        payable = to_decimal(rec.trip_fees_total_azn) - to_decimal(rec.trip_advances_paid_azn) - to_decimal(rec.deductions_fines_azn)
        rec.net_payable_azn = payable
    else:
        base_net = to_decimal(rec.net_payable_azn)
        payable = base_net + to_decimal(rec.manager_profit_share_azn) - to_decimal(rec.trip_advances_paid_azn)
    rec.remaining_payable_azn = payable - paid
    if rec.remaining_payable_azn <= ZERO and payable > ZERO:
        rec.status = "paid"


@router.get("")
async def list_payroll_settlements(request: Request, period_month: str = Query(""), db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    q = select(HrPayrollRecord).where(HrPayrollRecord.tenant_id == tid).order_by(desc(HrPayrollRecord.period_month))
    if req_cid:
        q = q.where(HrPayrollRecord.company_id == req_cid)
    if period_month:
        q = q.where(HrPayrollRecord.period_month == period_month)
    recs = (await db.execute(q)).scalars().all()
    emps = {
        e.id: e
        for e in (await db.execute(select(HrEmployee).where(HrEmployee.tenant_id == tid))).scalars().all()
    }

    rows: list[dict[str, Any]] = []
    for r in recs:
        emp = emps.get(r.employee_id)
        pay_model = (emp.pay_model if emp else ("trip_based" if (emp and emp.is_driver) else "monthly_salary"))
        paid = sum((to_decimal(p.get("amount_azn", 0)) for p in (r.partial_payments or [])), ZERO)
        if pay_model == "trip_based":
            total_due = to_decimal(r.trip_fees_total_azn) - to_decimal(r.trip_advances_paid_azn) - to_decimal(r.deductions_fines_azn)
        else:
            total_due = to_decimal(r.net_payable_azn) + to_decimal(r.manager_profit_share_azn) - to_decimal(r.trip_advances_paid_azn)
        remaining = total_due - paid
        rows.append(
            {
                "id": r.id,
                "company_id": getattr(r, "company_id", "") or "",
                "employee_id": r.employee_id,
                "employee_name": r.employee_name,
                "department": r.department,
                "position": emp.position if emp else "",
                "is_driver": bool(emp.is_driver) if emp else False,
                "pay_model": pay_model,
                "period_month": r.period_month,
                "base_net_azn": float(r.net_payable_azn or ZERO),
                "manager_profit_share_azn": float(r.manager_profit_share_azn or ZERO),
                "trip_fees_total_azn": float(r.trip_fees_total_azn or ZERO),
                "trip_advances_paid_azn": float(r.trip_advances_paid_azn or ZERO),
                "total_due_azn": float(total_due),
                "paid_total_azn": float(paid),
                "remaining_payable_azn": float(remaining),
                "partial_payments": r.partial_payments or [],
                "status": r.status,
            }
        )
    return {"records": rows}


@router.patch("/{record_id}/adjustments")
async def update_settlement_adjustments(record_id: str, payload: SettlementAdjustIn, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rec = (
        await db.execute(select(HrPayrollRecord).where(HrPayrollRecord.tenant_id == tid, HrPayrollRecord.id == record_id))
    ).scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Əməkhaqqı qeydi tapılmadı")

    emp = await db.get(HrEmployee, rec.employee_id)
    if emp and payload.pay_model in ("monthly_salary", "trip_based"):
        emp.pay_model = payload.pay_model
    if payload.manager_profit_share_azn is not None:
        rec.manager_profit_share_azn = to_decimal(payload.manager_profit_share_azn)
    if payload.trip_fees_total_azn is not None:
        rec.trip_fees_total_azn = to_decimal(payload.trip_fees_total_azn)
    if payload.trip_advances_paid_azn is not None:
        rec.trip_advances_paid_azn = to_decimal(payload.trip_advances_paid_azn)

    is_trip_based = bool(emp and emp.pay_model == "trip_based")
    _recalc_remaining(rec, is_trip_based)
    await db.commit()
    return {"ok": True, "remaining_payable_azn": float(rec.remaining_payable_azn)}


@router.post("/{record_id}/partial-pay")
async def add_partial_payment(record_id: str, payload: PartialPaymentIn, db: AsyncSession = Depends(get_db)):
    """Record a partial salary/trip-fee payment installment and update paid/remaining balance."""
    tid = config.default_tenant_id
    if payload.amount_azn <= 0:
        raise HTTPException(status_code=400, detail="Ödəniş məbləği 0-dan böyük olmalıdır")
    rec = (
        await db.execute(select(HrPayrollRecord).where(HrPayrollRecord.tenant_id == tid, HrPayrollRecord.id == record_id))
    ).scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Əməkhaqqı qeydi tapılmadı")

    emp = await db.get(HrEmployee, rec.employee_id)
    payments = deepcopy(rec.partial_payments or [])
    payments.append(
        {
            "date": payload.payment_date or date.today().isoformat(),
            "amount_azn": round(float(payload.amount_azn), 2),
            "method": payload.method,
            "note": payload.note,
        }
    )
    rec.partial_payments = payments
    _recalc_remaining(rec, bool(emp and emp.pay_model == "trip_based"))
    await db.commit()
    return {
        "ok": True,
        "paid_total_azn": float(rec.paid_total_azn),
        "remaining_payable_azn": float(rec.remaining_payable_azn),
        "status": rec.status,
    }

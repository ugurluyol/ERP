from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import (
    compute_driver_settlement,
    compute_fuel_variance,
    convert_to_azn,
    get_finance_settings,
    resolve_exchange_rate,
)
from app.audit import record_finance_audit
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money, q_rate, rate_str
from app.models import FinanceDriverSettlement, FinanceFleetExpense
from app.rbac import ActorContext, require_permission

router = APIRouter(prefix="/api/v1/finance", tags=["Modul 6: Avtopark Xərcləri və Sürücü Hesablaşmaları"])


class FleetExpenseCreate(BaseModel):
    vehicle_id: str = ""
    vehicle_plate: str = Field(..., min_length=3, max_length=48)
    vehicle_label: str = ""
    trip_card_id: str = ""
    shipment_code: str = ""
    category: str = Field(default="fuel", pattern="^(fuel|repair|parts|inspection|insurance|fine|toll)$")
    description: str = Field(..., min_length=2, max_length=260)
    expense_date: date = Field(default_factory=date.today)
    km_driven: Decimal = ZERO
    fuel_norm_l_100km: Optional[Decimal] = None
    fuel_liters_actual: Decimal = ZERO
    amount_orig: Decimal
    currency: str = "AZN"
    exchange_rate: Optional[Decimal] = None


class DriverSettlementCreate(BaseModel):
    driver_name: str = Field(..., min_length=2, max_length=140)
    vehicle_plate: str = ""
    period_label: str = Field(..., min_length=4, max_length=40)
    calc_basis: str = Field(default="per_trip", pattern="^(per_trip|per_km|per_ton|percent_freight)$")
    trips_count: int = 0
    total_km: Decimal = ZERO
    total_tons: Decimal = ZERO
    freight_base_azn: Decimal = ZERO
    rate_value: Decimal = ZERO
    per_diem_advance_azn: Decimal = ZERO
    fine_deductions_azn: Decimal = ZERO
    notes: str = ""


class DriverSettlementStatusPatch(BaseModel):
    status: str = Field(..., pattern="^(calculated|approved|paid)$")


@router.get("/fleet/expenses")
async def list_fleet_expenses(
    vehicle_plate: Optional[str] = None,
    category: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("fleet.view")),
):
    tid = config.default_tenant_id
    stmt = select(FinanceFleetExpense).where(FinanceFleetExpense.tenant_id == tid)
    if vehicle_plate:
        stmt = stmt.where(FinanceFleetExpense.vehicle_plate == vehicle_plate)
    if category:
        stmt = stmt.where(FinanceFleetExpense.category == category)
    rows = (await db.execute(stmt.order_by(desc(FinanceFleetExpense.expense_date), desc(FinanceFleetExpense.created_at)))).scalars().all()

    return {
        "total": len(rows),
        "expenses": [
            {
                "id": r.id,
                "vehicle_id": r.vehicle_id,
                "vehicle_plate": r.vehicle_plate,
                "vehicle_label": r.vehicle_label,
                "trip_card_id": r.trip_card_id,
                "shipment_code": r.shipment_code,
                "category": r.category,
                "description": r.description,
                "expense_date": r.expense_date.isoformat(),
                "km_driven": money_str(r.km_driven),
                "fuel_norm_l_100km": money_str(r.fuel_norm_l_100km),
                "fuel_liters_norm": money_str(r.fuel_liters_norm),
                "fuel_liters_actual": money_str(r.fuel_liters_actual),
                "fuel_variance_liters": money_str(r.fuel_variance_liters),
                "is_fuel_overrun": r.category == "fuel" and r.fuel_variance_liters > ZERO,
                "amount_orig": money_str(r.amount_orig),
                "currency": r.currency,
                "exchange_rate_snapshot": rate_str(r.exchange_rate_snapshot),
                "amount_azn": money_str(r.amount_azn),
            }
            for r in rows
        ],
    }


@router.post("/fleet/expenses")
async def create_fleet_expense(
    body: FleetExpenseCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("fleet.manage")),
):
    tid = config.default_tenant_id
    settings = await get_finance_settings(db, tid)
    curr = body.currency.strip().upper()
    rate = q_rate(body.exchange_rate) if body.exchange_rate else await resolve_exchange_rate(db, curr, body.expense_date, tid)
    amt = q_money(body.amount_orig)
    if amt <= ZERO:
        raise HTTPException(status_code=400, detail="Xərc məbləği müsbət olmalıdır.")

    norm_rate = q_money(body.fuel_norm_l_100km) if body.fuel_norm_l_100km is not None else settings.default_fuel_norm_l_100km
    if body.category == "fuel" and q_money(body.km_driven) > ZERO:
        norm_l, var_l = compute_fuel_variance(body.km_driven, norm_rate, body.fuel_liters_actual)
    else:
        norm_l, var_l = ZERO, ZERO

    exp = FinanceFleetExpense(
        tenant_id=tid,
        vehicle_id=body.vehicle_id,
        vehicle_plate=body.vehicle_plate.strip().upper(),
        vehicle_label=body.vehicle_label.strip(),
        trip_card_id=body.trip_card_id,
        shipment_code=body.shipment_code,
        category=body.category,
        description=body.description.strip(),
        expense_date=body.expense_date,
        km_driven=q_money(body.km_driven),
        fuel_norm_l_100km=norm_rate,
        fuel_liters_norm=norm_l,
        fuel_liters_actual=q_money(body.fuel_liters_actual),
        fuel_variance_liters=var_l,
        amount_orig=amt,
        currency=curr,
        exchange_rate_snapshot=rate,
        amount_azn=convert_to_azn(amt, rate),
    )
    db.add(exp)
    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Avtopark Xərci",
        entity_ref=exp.vehicle_plate,
        summary=f"{exp.vehicle_plate} üçün {exp.category} xərci: {amt} {curr} (Yanacaq sapması: {var_l} L)",
        path="/api/v1/finance/fleet/expenses",
    )
    await db.commit()
    return {
        "id": exp.id,
        "vehicle_plate": exp.vehicle_plate,
        "fuel_liters_norm": money_str(exp.fuel_liters_norm),
        "fuel_variance_liters": money_str(exp.fuel_variance_liters),
        "amount_azn": money_str(exp.amount_azn),
    }


@router.get("/fleet/analytics")
async def get_fleet_analytics(
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("fleet.view")),
):
    tid = config.default_tenant_id
    rows = (await db.execute(select(FinanceFleetExpense).where(FinanceFleetExpense.tenant_id == tid))).scalars().all()
    by_vehicle: dict[str, dict[str, Any]] = {}
    by_category: dict[str, Decimal] = {}
    total_azn = ZERO
    total_fuel_overrun_l = ZERO

    for r in rows:
        total_azn = q_money(total_azn + r.amount_azn)
        by_category[r.category] = q_money(by_category.get(r.category, ZERO) + r.amount_azn)
        if r.category == "fuel" and r.fuel_variance_liters > ZERO:
            total_fuel_overrun_l = q_money(total_fuel_overrun_l + r.fuel_variance_liters)

        v = by_vehicle.setdefault(
            r.vehicle_plate,
            {
                "vehicle_plate": r.vehicle_plate,
                "vehicle_label": r.vehicle_label,
                "total_azn": ZERO,
                "fuel_azn": ZERO,
                "repair_azn": ZERO,
                "fines_azn": ZERO,
                "other_azn": ZERO,
                "total_km": ZERO,
                "fuel_norm_l": ZERO,
                "fuel_actual_l": ZERO,
                "fuel_variance_l": ZERO,
            },
        )
        v["total_azn"] = q_money(v["total_azn"] + r.amount_azn)
        v["total_km"] = q_money(v["total_km"] + r.km_driven)
        if r.category == "fuel":
            v["fuel_azn"] = q_money(v["fuel_azn"] + r.amount_azn)
            v["fuel_norm_l"] = q_money(v["fuel_norm_l"] + r.fuel_liters_norm)
            v["fuel_actual_l"] = q_money(v["fuel_actual_l"] + r.fuel_liters_actual)
            v["fuel_variance_l"] = q_money(v["fuel_variance_l"] + r.fuel_variance_liters)
        elif r.category in ("repair", "parts"):
            v["repair_azn"] = q_money(v["repair_azn"] + r.amount_azn)
        elif r.category == "fine":
            v["fines_azn"] = q_money(v["fines_azn"] + r.amount_azn)
        else:
            v["other_azn"] = q_money(v["other_azn"] + r.amount_azn)

    vehicle_rows = []
    for v in by_vehicle.values():
        cost_per_km = q_money(v["total_azn"] / v["total_km"]) if v["total_km"] > ZERO else ZERO
        vehicle_rows.append(
            {
                "vehicle_plate": v["vehicle_plate"],
                "vehicle_label": v["vehicle_label"],
                "total_azn": money_str(v["total_azn"]),
                "fuel_azn": money_str(v["fuel_azn"]),
                "repair_azn": money_str(v["repair_azn"]),
                "fines_azn": money_str(v["fines_azn"]),
                "other_azn": money_str(v["other_azn"]),
                "total_km": money_str(v["total_km"]),
                "cost_per_km_azn": money_str(cost_per_km),
                "fuel_norm_l": money_str(v["fuel_norm_l"]),
                "fuel_actual_l": money_str(v["fuel_actual_l"]),
                "fuel_variance_l": money_str(v["fuel_variance_l"]),
            }
        )

    return {
        "total_fleet_expenses_azn": money_str(total_azn),
        "total_fuel_overrun_liters": money_str(total_fuel_overrun_l),
        "by_category": {k: money_str(v) for k, v in by_category.items()},
        "by_vehicle": vehicle_rows,
    }


@router.get("/drivers/settlements")
async def list_driver_settlements(
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("fleet.view")),
):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(FinanceDriverSettlement)
            .where(FinanceDriverSettlement.tenant_id == tid)
            .order_by(desc(FinanceDriverSettlement.period_label), desc(FinanceDriverSettlement.created_at))
        )
    ).scalars().all()
    total_payable = ZERO
    items = []
    for r in rows:
        total_payable = q_money(total_payable + r.net_payable_azn)
        items.append(
            {
                "id": r.id,
                "driver_name": r.driver_name,
                "vehicle_plate": r.vehicle_plate,
                "period_label": r.period_label,
                "calc_basis": r.calc_basis,
                "trips_count": r.trips_count,
                "total_km": money_str(r.total_km),
                "total_tons": money_str(r.total_tons),
                "freight_base_azn": money_str(r.freight_base_azn),
                "rate_value": money_str(r.rate_value),
                "base_earnings_azn": money_str(r.base_earnings_azn),
                "per_diem_advance_azn": money_str(r.per_diem_advance_azn),
                "fine_deductions_azn": money_str(r.fine_deductions_azn),
                "net_payable_azn": money_str(r.net_payable_azn),
                "status": r.status,
                "notes": r.notes,
            }
        )
    return {"total_payable_azn": money_str(total_payable), "settlements": items}


@router.post("/drivers/settlements")
async def create_driver_settlement(
    body: DriverSettlementCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("fleet.manage")),
):
    tid = config.default_tenant_id
    base_earn, net_pay = compute_driver_settlement(
        calc_basis=body.calc_basis,
        trips_count=body.trips_count,
        total_km=body.total_km,
        total_tons=body.total_tons,
        freight_base_azn=body.freight_base_azn,
        rate_value=body.rate_value,
        per_diem_advance_azn=body.per_diem_advance_azn,
        fine_deductions_azn=body.fine_deductions_azn,
    )
    row = FinanceDriverSettlement(
        tenant_id=tid,
        driver_name=body.driver_name.strip(),
        vehicle_plate=body.vehicle_plate.strip().upper(),
        period_label=body.period_label.strip(),
        calc_basis=body.calc_basis,
        trips_count=body.trips_count,
        total_km=q_money(body.total_km),
        total_tons=q_money(body.total_tons),
        freight_base_azn=q_money(body.freight_base_azn),
        rate_value=q_money(body.rate_value),
        base_earnings_azn=base_earn,
        per_diem_advance_azn=q_money(body.per_diem_advance_azn),
        fine_deductions_azn=q_money(body.fine_deductions_azn),
        net_payable_azn=net_pay,
        status="calculated",
        notes=body.notes,
    )
    db.add(row)
    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Sürücü Hesablaşması",
        entity_ref=row.driver_name,
        summary=f"{row.driver_name} ({row.period_label}) hesablaşma: xalis ödəniləcək {net_pay} AZN",
        path="/api/v1/finance/drivers/settlements",
    )
    await db.commit()
    return {"id": row.id, "base_earnings_azn": money_str(base_earn), "net_payable_azn": money_str(net_pay)}


@router.patch("/drivers/settlements/{settlement_id}")
async def patch_driver_settlement_status(
    settlement_id: str,
    body: DriverSettlementStatusPatch,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("fleet.manage")),
):
    row = (
        await db.execute(select(FinanceDriverSettlement).where(FinanceDriverSettlement.id == settlement_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Sürücü hesablaşması tapılmadı.")
    row.status = body.status
    await record_finance_audit(
        db,
        actor,
        action="UPDATE",
        entity_type="Sürücü Hesablaşması",
        entity_ref=row.driver_name,
        summary=f"{row.driver_name} ({row.period_label}) statusu: {body.status}",
        http_method="PATCH",
        path=f"/api/v1/finance/drivers/settlements/{settlement_id}",
    )
    await db.commit()
    return {"id": row.id, "status": row.status}

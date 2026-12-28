from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import convert_to_azn, get_finance_settings, resolve_exchange_rate
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money
from app.models import (
    FinanceFleetExpense,
    FinanceIntercompanyEntry,
    FinanceInvoice,
    FinancePayment,
    FinancePaymentCalendarItem,
    FinanceTreasuryAccount,
    FinanceTripCard,
    FinanceTripItem,
)
from app.rbac import ActorContext, ROLE_LABELS_AZ, require_permission
from uyol_sdk.company_context import get_requested_company_id

router = APIRouter(prefix="/api/v1/finance", tags=["Maliyyə Paneli (Dashboard) & Statistika"])


@router.get("/dashboard")
async def get_finance_dashboard(
    request: Request,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("dashboard.view")),
):
    tid = config.default_tenant_id
    req_company_id = get_requested_company_id(request)
    today = date.today()
    settings = await get_finance_settings(db, tid)

    # 1. Trip P&L Totals & Low-Margin Alerts (scoped by X-Company-Id if selected)
    trip_stmt = select(FinanceTripCard).where(FinanceTripCard.tenant_id == tid)
    if req_company_id:
        trip_stmt = trip_stmt.where(FinanceTripCard.company_id == req_company_id)
    trips = (await db.execute(trip_stmt)).scalars().all()
    trip_ids = {t.id for t in trips}

    all_trip_items = (await db.execute(select(FinanceTripItem).where(FinanceTripItem.tenant_id == tid))).scalars().all()
    trip_items = [it for it in all_trip_items if (not req_company_id or it.trip_card_id in trip_ids)]
    items_by_trip: dict[str, list[FinanceTripItem]] = defaultdict(list)
    monthly_rev: dict[str, Decimal] = defaultdict(lambda: ZERO)
    monthly_cost: dict[str, Decimal] = defaultdict(lambda: ZERO)

    total_revenue_azn = ZERO
    total_cost_azn = ZERO
    for it in trip_items:
        items_by_trip[it.trip_card_id].append(it)
        ym = it.item_date.strftime("%Y-%m")
        if it.side == "revenue":
            total_revenue_azn = q_money(total_revenue_azn + it.amount_azn)
            monthly_rev[ym] = q_money(monthly_rev[ym] + it.amount_azn)
        else:
            total_cost_azn = q_money(total_cost_azn + it.amount_azn)
            monthly_cost[ym] = q_money(monthly_cost[ym] + it.amount_azn)

    # 1B. Inter-company Fleet Lease / Subcontracting & Holding Elimination
    ic_rows = (
        await db.execute(
            select(FinanceIntercompanyEntry)
            .where(FinanceIntercompanyEntry.tenant_id == tid)
            .order_by(desc(FinanceIntercompanyEntry.entry_date))
        )
    ).scalars().all()
    ic_eliminated_azn = ZERO
    ic_rev_for_company = ZERO
    ic_cost_for_company = ZERO
    for ic in ic_rows:
        if req_company_id:
            if ic.owner_company_id == req_company_id:
                ic_rev_for_company = q_money(ic_rev_for_company + ic.amount_azn)
            if ic.operating_company_id == req_company_id:
                ic_cost_for_company = q_money(ic_cost_for_company + ic.amount_azn)
        else:
            ic_eliminated_azn = q_money(ic_eliminated_azn + ic.amount_azn)

    if req_company_id:
        total_revenue_azn = q_money(total_revenue_azn + ic_rev_for_company)
        total_cost_azn = q_money(total_cost_azn + ic_cost_for_company)

    low_margin_alerts: list[dict[str, Any]] = []
    for t in trips:
        rev = sum((i.amount_azn for i in items_by_trip[t.id] if i.side == "revenue"), ZERO)
        cost = sum((i.amount_azn for i in items_by_trip[t.id] if i.side == "cost"), ZERO)
        profit = q_money(rev - cost)
        margin = q_money((profit / rev) * Decimal("100")) if rev > ZERO else ZERO
        if profit < ZERO or (rev > ZERO and margin < settings.low_margin_threshold_pct):
            low_margin_alerts.append(
                {
                    "trip_id": t.id,
                    "shipment_code": t.shipment_code,
                    "route_label": t.route_label,
                    "revenue_azn": money_str(rev),
                    "cost_azn": money_str(cost),
                    "net_profit_azn": money_str(profit),
                    "margin_pct": money_str(margin),
                    "is_loss": profit < ZERO,
                }
            )

    net_profit_azn = q_money(total_revenue_azn - total_cost_azn)
    avg_margin_pct = q_money((net_profit_azn / total_revenue_azn) * Decimal("100")) if total_revenue_azn > ZERO else ZERO

    # 2. AR / AP & Overdue
    inv_stmt = select(FinanceInvoice).where(FinanceInvoice.tenant_id == tid, FinanceInvoice.status == "posted")
    if req_company_id:
        inv_stmt = inv_stmt.where(FinanceInvoice.company_id == req_company_id)
    invoices = (await db.execute(inv_stmt)).scalars().all()
    total_ar_azn = ZERO
    total_ap_azn = ZERO
    overdue_ar_azn = ZERO
    overdue_ap_azn = ZERO
    overdue_count = 0

    for inv in invoices:
        rem_orig = q_money(inv.total_orig - inv.paid_orig)
        if rem_orig <= ZERO:
            continue
        rem_azn = q_money(rem_orig * inv.exchange_rate_snapshot)
        if inv.doc_type in ("sales_invoice", "service_act"):
            total_ar_azn = q_money(total_ar_azn + rem_azn)
            if inv.due_date < today:
                overdue_ar_azn = q_money(overdue_ar_azn + rem_azn)
                overdue_count += 1
        else:
            total_ap_azn = q_money(total_ap_azn + rem_azn)
            if inv.due_date < today:
                overdue_ap_azn = q_money(overdue_ap_azn + rem_azn)
                overdue_count += 1

    # 3. Realized FX Gain/Loss total
    pay_stmt = select(FinancePayment).where(FinancePayment.tenant_id == tid, FinancePayment.status == "posted")
    if req_company_id:
        pay_stmt = pay_stmt.where(FinancePayment.company_id == req_company_id)
    payments = (await db.execute(pay_stmt)).scalars().all()
    total_realized_fx_azn = q_money(sum((p.realized_fx_diff_azn for p in payments), ZERO))

    # 4. Fleet Expenses
    flt_stmt = select(FinanceFleetExpense).where(FinanceFleetExpense.tenant_id == tid)
    if req_company_id:
        flt_stmt = flt_stmt.where(FinanceFleetExpense.company_id == req_company_id)
    fleet_rows = (await db.execute(flt_stmt)).scalars().all()
    total_fleet_azn = q_money(sum((f.amount_azn for f in fleet_rows), ZERO))

    # 5. Bank & Cash Balances + Cash Gap (RBAC protected: hidden for operations_manager!)
    can_view_treasury = actor.can("treasury.view")
    treasury_summary: dict[str, Any]
    if can_view_treasury:
        acc_stmt = select(FinanceTreasuryAccount).where(FinanceTreasuryAccount.tenant_id == tid)
        if req_company_id:
            acc_stmt = acc_stmt.where(FinanceTreasuryAccount.company_id == req_company_id)
        accounts = (await db.execute(acc_stmt)).scalars().all()
        total_cash_azn = ZERO
        acc_cards = []
        for acc in accounts:
            rate = await resolve_exchange_rate(db, acc.currency, today, tid)
            bal_azn = convert_to_azn(acc.current_balance, rate)
            total_cash_azn = q_money(total_cash_azn + bal_azn)
            acc_cards.append(
                {
                    "id": acc.id,
                    "name": acc.name,
                    "account_type": acc.account_type,
                    "currency": acc.currency,
                    "current_balance": money_str(acc.current_balance),
                    "current_balance_azn": money_str(bal_azn),
                }
            )

        # Quick 30-day Cash Gap projection
        horizon = today + timedelta(days=30)
        cal_items = (
            await db.execute(
                select(FinancePaymentCalendarItem).where(
                    FinancePaymentCalendarItem.tenant_id == tid,
                    FinancePaymentCalendarItem.status != "paid",
                    FinancePaymentCalendarItem.planned_date <= horizon,
                )
            )
        ).scalars().all()
        events = [
            (c.planned_date, c.direction, c.amount_azn, c.title) for c in cal_items
        ]
        for inv in invoices:
            rem_orig = q_money(inv.total_orig - inv.paid_orig)
            if rem_orig > ZERO and inv.due_date <= horizon:
                direction = "inflow" if inv.doc_type in ("sales_invoice", "service_act") else "outflow"
                if direction == "inflow" and inv.due_date < today:
                    continue
                events.append((inv.due_date, direction, q_money(rem_orig * inv.exchange_rate_snapshot), inv.invoice_number))
        events.sort(key=lambda e: (e[0], 0 if e[1] == "inflow" else 1))

        running = total_cash_azn
        first_gap = None
        for ev_date, direction, amt, title in events:
            running = q_money(running + amt) if direction == "inflow" else q_money(running - amt)
            if running < ZERO and first_gap is None:
                first_gap = {"date": ev_date.isoformat(), "title": title, "deficit_azn": money_str(abs(running))}

        treasury_summary = {
            "visible": True,
            "total_cash_azn": money_str(total_cash_azn),
            "accounts": acc_cards,
            "has_cash_gap": first_gap is not None,
            "first_cash_gap": first_gap,
        }
    else:
        treasury_summary = {
            "visible": False,
            "restricted_reason": "Əməliyyat Meneceri rolu bank və kassa qalıqlarını görə bilməz (RBAC).",
            "total_cash_azn": None,
            "accounts": [],
            "has_cash_gap": False,
            "first_cash_gap": None,
        }

    # 6. Monthly Revenue vs Cost Chart Data
    months = sorted(set(monthly_rev.keys()) | set(monthly_cost.keys()))
    monthly_chart = [
        {
            "month": m,
            "revenue_azn": float(monthly_rev[m]),
            "cost_azn": float(monthly_cost[m]),
            "profit_azn": float(q_money(monthly_rev[m] - monthly_cost[m])),
        }
        for m in months
    ]

    return {
        "base_currency": "AZN",
        "company_id": req_company_id or "ALL",
        "actor": {"name": actor.name, "role": actor.role, "role_label": ROLE_LABELS_AZ.get(actor.role, actor.role)},
        "intercompany": {
            "mode": "company" if req_company_id else "holding_consolidated",
            "entries_count": len(ic_rows),
            "eliminated_azn": money_str(ic_eliminated_azn),
            "company_internal_revenue_azn": money_str(ic_rev_for_company),
            "company_internal_cost_azn": money_str(ic_cost_for_company),
        },
        "kpis": {
            "total_revenue_azn": money_str(total_revenue_azn),
            "total_cost_azn": money_str(total_cost_azn),
            "net_profit_azn": money_str(net_profit_azn),
            "avg_margin_pct": money_str(avg_margin_pct),
            "total_ar_azn": money_str(total_ar_azn),
            "total_ap_azn": money_str(total_ap_azn),
            "overdue_ar_azn": money_str(overdue_ar_azn),
            "overdue_ap_azn": money_str(overdue_ap_azn),
            "overdue_invoices_count": overdue_count,
            "total_realized_fx_azn": money_str(total_realized_fx_azn),
            "total_fleet_expenses_azn": money_str(total_fleet_azn),
            "trips_count": len(trips),
            "low_margin_trips_count": len(low_margin_alerts),
        },
        "treasury": treasury_summary,
        "low_margin_alerts": low_margin_alerts,
        "monthly_chart": monthly_chart,
    }


@router.get("/statistics")
async def get_finance_stats_for_admin(request: Request, db: AsyncSession = Depends(get_db)):
    """Internal aggregation summary consumed by Servis 0: Admin (/api/v1/admin/statistics)."""
    admin_actor = ActorContext(name="Sistem", role="owner")
    dash = await get_finance_dashboard(request, db, admin_actor)
    return {
        "service": "03-finance",
        "base_currency": "AZN",
        "kpis": dash["kpis"],
        "total_cash_azn": dash["treasury"]["total_cash_azn"],
        "has_cash_gap": dash["treasury"]["has_cash_gap"],
    }


@router.get("/company-ytd-revenue")
async def get_finance_company_ytd_revenue(db: AsyncSession = Depends(get_db)):
    """Current calendar year posted sales invoice revenue in AZN per `company_id` (for Smart Tax Limit Alert)."""
    tid = config.default_tenant_id
    year_start = date(date.today().year, 1, 1)
    invs = (
        await db.execute(
            select(FinanceInvoice).where(
                FinanceInvoice.tenant_id == tid,
                FinanceInvoice.status == "posted",
                FinanceInvoice.doc_type.in_(["sales_invoice", "service_act"]),
                FinanceInvoice.issue_date >= year_start,
            )
        )
    ).scalars().all()
    by_company: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for inv in invs:
        cid = str(getattr(inv, "company_id", "") or "").strip() or "UNASSIGNED"
        by_company[cid] = q_money(by_company[cid] + inv.total_azn)

    # Also include statutory inter-company lease income for the fleet-owning entity
    ics = (
        await db.execute(
            select(FinanceIntercompanyEntry).where(
                FinanceIntercompanyEntry.tenant_id == tid,
                FinanceIntercompanyEntry.entry_date >= year_start,
            )
        )
    ).scalars().all()
    for ic in ics:
        by_company[ic.owner_company_id] = q_money(by_company[ic.owner_company_id] + ic.amount_azn)

    return {
        "year": date.today().year,
        "by_company_azn": {k: float(v) for k, v in by_company.items()},
    }


class IntercompanyCreate(BaseModel):
    trip_code: str = ""
    vehicle_plate: str = ""
    owner_company_id: str = Field(..., min_length=2, max_length=64)
    owner_company_name: str = ""
    operating_company_id: str = Field(..., min_length=2, max_length=64)
    operating_company_name: str = ""
    entry_date: date = Field(default_factory=date.today)
    entry_type: str = Field(default="fleet_lease", pattern="^(fleet_lease|subcontract|transfer)$")
    amount_orig: Decimal
    currency: str = "AZN"
    description: str = ""


@router.get("/intercompany")
async def list_intercompany_entries(
    request: Request,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("dashboard.view")),
):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    rows = (
        await db.execute(
            select(FinanceIntercompanyEntry)
            .where(FinanceIntercompanyEntry.tenant_id == tid)
            .order_by(desc(FinanceIntercompanyEntry.entry_date), desc(FinanceIntercompanyEntry.created_at))
        )
    ).scalars().all()
    if req_cid:
        rows = [r for r in rows if r.owner_company_id == req_cid or r.operating_company_id == req_cid]
    return {
        "total": len(rows),
        "entries": [
            {
                "id": r.id,
                "trip_code": r.trip_code,
                "vehicle_plate": r.vehicle_plate,
                "owner_company_id": r.owner_company_id,
                "owner_company_name": r.owner_company_name,
                "operating_company_id": r.operating_company_id,
                "operating_company_name": r.operating_company_name,
                "entry_date": r.entry_date.isoformat(),
                "entry_type": r.entry_type,
                "amount_orig": money_str(r.amount_orig),
                "currency": r.currency,
                "amount_azn": money_str(r.amount_azn),
                "description": r.description,
                "created_by": r.created_by,
            }
            for r in rows
        ],
    }


@router.post("/intercompany")
async def create_intercompany_entry(
    body: IntercompanyCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("dashboard.view")),
):
    if body.owner_company_id == body.operating_company_id:
        raise HTTPException(status_code=400, detail="Şirkətlərarası əməliyyat üçün iki fərqli hüquqi şəxs seçilməlidir.")
    tid = config.default_tenant_id
    curr = body.currency.strip().upper()
    rate = await resolve_exchange_rate(db, curr, body.entry_date, tid)
    amt_orig = q_money(body.amount_orig)
    amt_azn = convert_to_azn(amt_orig, rate)
    row = FinanceIntercompanyEntry(
        tenant_id=tid,
        trip_code=body.trip_code.strip(),
        vehicle_plate=body.vehicle_plate.strip(),
        owner_company_id=body.owner_company_id.strip(),
        owner_company_name=body.owner_company_name.strip(),
        operating_company_id=body.operating_company_id.strip(),
        operating_company_name=body.operating_company_name.strip(),
        entry_date=body.entry_date,
        entry_type=body.entry_type,
        amount_orig=amt_orig,
        currency=curr,
        amount_azn=amt_azn,
        description=body.description.strip() or f"Daxili subpodrat / icarə ({body.trip_code or body.vehicle_plate})",
        created_by=actor.name,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return {"ok": True, "id": row.id, "amount_azn": money_str(row.amount_azn)}


@router.delete("/intercompany/{entry_id}")
async def delete_intercompany_entry(
    entry_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("dashboard.view")),
):
    tid = config.default_tenant_id
    row = (
        await db.execute(
            select(FinanceIntercompanyEntry).where(
                FinanceIntercompanyEntry.id == entry_id, FinanceIntercompanyEntry.tenant_id == tid
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Şirkətlərarası əməliyyat tapılmadı.")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="03-finance",
        entity_type="finance_intercompany",
        entity_label="Şirkətlərarası Əməliyyat",
        entity_id=row.id,
        title=f"{row.from_company_name} → {row.to_company_name}",
        subtitle=f"{row.amount_azn} AZN · {row.description or ''}",
        obj=row,
        request=request,
        company_id=row.from_company_id or "",
        actor_name=_actor.actor_name,
        actor_role=_actor.role,
    )
    await db.delete(row)
    await db.commit()
    return {"ok": True, "in_recycle_bin": True}

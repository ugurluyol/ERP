from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import convert_to_azn, get_finance_settings, resolve_exchange_rate
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money
from app.models import (
    FinanceFleetExpense,
    FinanceInvoice,
    FinancePayment,
    FinancePaymentCalendarItem,
    FinanceTreasuryAccount,
    FinanceTripCard,
    FinanceTripItem,
)
from app.rbac import ActorContext, ROLE_LABELS_AZ, require_permission

router = APIRouter(prefix="/api/v1/finance", tags=["Maliyyə Paneli (Dashboard) & Statistika"])


@router.get("/dashboard")
async def get_finance_dashboard(
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("dashboard.view")),
):
    tid = config.default_tenant_id
    today = date.today()
    settings = await get_finance_settings(db, tid)

    # 1. Trip P&L Totals & Low-Margin Alerts
    trips = (await db.execute(select(FinanceTripCard).where(FinanceTripCard.tenant_id == tid))).scalars().all()
    trip_items = (await db.execute(select(FinanceTripItem).where(FinanceTripItem.tenant_id == tid))).scalars().all()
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
    invoices = (
        await db.execute(select(FinanceInvoice).where(FinanceInvoice.tenant_id == tid, FinanceInvoice.status == "posted"))
    ).scalars().all()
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
    payments = (
        await db.execute(select(FinancePayment).where(FinancePayment.tenant_id == tid, FinancePayment.status == "posted"))
    ).scalars().all()
    total_realized_fx_azn = q_money(sum((p.realized_fx_diff_azn for p in payments), ZERO))

    # 4. Fleet Expenses
    fleet_rows = (await db.execute(select(FinanceFleetExpense).where(FinanceFleetExpense.tenant_id == tid))).scalars().all()
    total_fleet_azn = q_money(sum((f.amount_azn for f in fleet_rows), ZERO))

    # 5. Bank & Cash Balances + Cash Gap (RBAC protected: hidden for operations_manager!)
    can_view_treasury = actor.can("treasury.view")
    treasury_summary: dict[str, Any]
    if can_view_treasury:
        accounts = (await db.execute(select(FinanceTreasuryAccount).where(FinanceTreasuryAccount.tenant_id == tid))).scalars().all()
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
        "actor": {"name": actor.name, "role": actor.role, "role_label": ROLE_LABELS_AZ.get(actor.role, actor.role)},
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
async def get_finance_stats_for_admin(db: AsyncSession = Depends(get_db)):
    """Internal aggregation summary consumed by Servis 0: Admin (/api/v1/admin/statistics)."""
    admin_actor = ActorContext(name="Sistem", role="owner")
    dash = await get_finance_dashboard(db, admin_actor)
    return {
        "service": "03-finance",
        "base_currency": "AZN",
        "kpis": dash["kpis"],
        "total_cash_azn": dash["treasury"]["total_cash_azn"],
        "has_cash_gap": dash["treasury"]["has_cash_gap"],
    }

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import calculate_vat, resolve_exchange_rate
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, q_money, to_decimal
from app.models import (
    FinanceCounterparty,
    FinanceInvoice,
    FinanceInvoiceLine,
    FinanceSettings,
    FinanceTripCard,
    FinanceTripItem,
)

router = APIRouter(prefix="/api/v1/finance/company-pnl", tags=["Finance Company P&L, Commissions & Groupage"])


class CompanyPnlSettingsIn(BaseModel):
    monthly_fixed_overhead_azn: float | None = None
    customs_brokerage_revenue_azn: float | None = None


class TripProfitRuleIn(BaseModel):
    company_entity: str | None = None
    ownership_kind: str | None = None  # oz | ortaq | kenar
    partner_share_pct: float | None = None
    manager_name: str | None = None
    manager_commission_pct: float | None = None


class GroupageCustomerSplit(BaseModel):
    counterparty_id: str
    amount_orig: float
    currency: str = "USD"
    vat_mode: str = "vat_0"
    cmr_submitted_date: str = ""
    payment_term_days_after_cmr: int = 15
    split_label: str = ""


class GroupageInvoicesIn(BaseModel):
    trip_card_id: str
    issue_date: str = ""
    splits: list[GroupageCustomerSplit] = Field(default_factory=list)


class InvoiceCmrDueIn(BaseModel):
    cmr_submitted_date: str
    payment_term_days_after_cmr: int = 15


def _dec(v: Any) -> Decimal:
    return to_decimal(v or 0)


def q2(v: Any) -> Decimal:
    return q_money(v)


@router.get("")
async def get_company_pnl(
    period: str = Query("all", description="month | 3m | all"),
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    st = await db.get(FinanceSettings, tid)
    if not st:
        st = FinanceSettings(tenant_id=tid)
        db.add(st)
        await db.commit()
        await db.refresh(st)

    trips = (
        await db.execute(
            select(FinanceTripCard).where(FinanceTripCard.tenant_id == tid).order_by(desc(FinanceTripCard.trip_date))
        )
    ).scalars().all()
    items = (
        await db.execute(select(FinanceTripItem).where(FinanceTripItem.tenant_id == tid))
    ).scalars().all()

    today = date.today()
    if period == "month":
        cutoff = today.replace(day=1)
        trips = [t for t in trips if t.trip_date and t.trip_date >= cutoff]
        months_count = 1
    elif period == "3m":
        cutoff = today - timedelta(days=90)
        trips = [t for t in trips if t.trip_date and t.trip_date >= cutoff]
        months_count = 3
    else:
        months = {t.trip_date.strftime("%Y-%m") for t in trips if t.trip_date}
        months_count = max(1, len(months))

    items_by_trip: dict[str, list[FinanceTripItem]] = {}
    for it in items:
        items_by_trip.setdefault(it.trip_card_id, []).append(it)

    tot_rev = ZERO
    tot_cost = ZERO
    tot_mgr = ZERO
    tot_partner = ZERO

    by_manager: dict[str, dict[str, Any]] = {}
    by_entity: dict[str, dict[str, Any]] = {}
    by_ownership: dict[str, dict[str, Any]] = {}
    trip_rows: list[dict[str, Any]] = []

    def _acc(bucket: dict[str, dict[str, Any]], key: str, rev: Decimal, net: Decimal, extra: Decimal = ZERO):
        row = bucket.setdefault(key, {"key": key, "trips": 0, "revenue_azn": ZERO, "net_azn": ZERO, "commission_azn": ZERO})
        row["trips"] += 1
        row["revenue_azn"] += rev
        row["net_azn"] += net
        row["commission_azn"] += extra

    for t in trips:
        t_items = items_by_trip.get(t.id, [])
        rev = sum((_dec(i.amount_azn) for i in t_items if i.side == "revenue"), ZERO)
        cost = sum((_dec(i.amount_azn) for i in t_items if i.side == "cost"), ZERO)
        gross = rev - cost

        # Partner vehicle profit share (for ownership_kind == 'ortaq')
        p_pct = _dec(t.partner_share_pct)
        partner_share = q2(gross * p_pct / Decimal("100")) if (t.ownership_kind == "ortaq" and gross > ZERO and p_pct > ZERO) else ZERO

        # Logistics manager commission (% of net profit after partner share)
        after_partner = gross - partner_share
        m_pct = _dec(t.manager_commission_pct)
        mgr_pay = q2(after_partner * m_pct / Decimal("100")) if (after_partner > ZERO and m_pct > ZERO) else ZERO

        trip_net = after_partner - mgr_pay

        tot_rev += rev
        tot_cost += cost
        tot_partner += partner_share
        tot_mgr += mgr_pay

        mgr_key = (t.manager_name or "Təyin edilməyib").strip()
        ent_key = (t.company_entity or "U YOL Logistics MMC").strip()
        own_map = {"oz": "Öz maşınımız", "ortaq": "Partnyor (şərikli)", "kenar": "Kənar daşıyıcı"}
        own_key = own_map.get(t.ownership_kind or "oz", t.ownership_kind or "oz")

        _acc(by_manager, mgr_key, rev, trip_net, mgr_pay)
        _acc(by_entity, ent_key, rev, trip_net, ZERO)
        _acc(by_ownership, own_key, rev, trip_net, partner_share)

        trip_rows.append(
            {
                "id": t.id,
                "shipment_code": t.shipment_code,
                "route_label": t.route_label,
                "customer_name": t.customer_name,
                "trip_date": t.trip_date.isoformat() if t.trip_date else "",
                "company_entity": ent_key,
                "ownership_kind": t.ownership_kind or "oz",
                "partner_share_pct": float(p_pct),
                "partner_share_azn": float(partner_share),
                "manager_name": t.manager_name or "",
                "manager_commission_pct": float(m_pct),
                "manager_commission_azn": float(mgr_pay),
                "revenue_azn": float(q2(rev)),
                "cost_azn": float(q2(cost)),
                "net_profit_azn": float(q2(trip_net)),
            }
        )

    trips_net = tot_rev - tot_cost - tot_partner - tot_mgr
    customs_rev = _dec(st.customs_brokerage_revenue_azn)
    overhead = q2(_dec(st.monthly_fixed_overhead_azn) * Decimal(months_count))
    company_result = trips_net + customs_rev - overhead

    def _fin(bucket: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
        out = [
            {
                "key": v["key"],
                "trips": v["trips"],
                "revenue_azn": float(q2(v["revenue_azn"])),
                "net_azn": float(q2(v["net_azn"])),
                "commission_azn": float(q2(v["commission_azn"])),
            }
            for v in bucket.values()
        ]
        out.sort(key=lambda r: r["net_azn"], reverse=True)
        return out

    return {
        "period": period,
        "months_count": months_count,
        "summary": {
            "total_revenue_azn": float(q2(tot_rev)),
            "total_direct_cost_azn": float(q2(tot_cost)),
            "partner_vehicle_shares_azn": float(q2(tot_partner)),
            "manager_commissions_azn": float(q2(tot_mgr)),
            "trips_net_profit_azn": float(q2(trips_net)),
            "customs_brokerage_revenue_azn": float(q2(customs_rev)),
            "monthly_fixed_overhead_azn": float(q2(_dec(st.monthly_fixed_overhead_azn))),
            "fixed_overhead_total_azn": float(overhead),
            "company_net_result_azn": float(q2(company_result)),
        },
        "by_manager": _fin(by_manager),
        "by_company_entity": _fin(by_entity),
        "by_ownership_kind": _fin(by_ownership),
        "trips": trip_rows,
    }


@router.patch("/settings")
async def update_company_pnl_settings(payload: CompanyPnlSettingsIn, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    st = await db.get(FinanceSettings, tid)
    if not st:
        st = FinanceSettings(tenant_id=tid)
        db.add(st)
    if payload.monthly_fixed_overhead_azn is not None:
        st.monthly_fixed_overhead_azn = _dec(payload.monthly_fixed_overhead_azn)
    if payload.customs_brokerage_revenue_azn is not None:
        st.customs_brokerage_revenue_azn = _dec(payload.customs_brokerage_revenue_azn)
    await db.commit()
    return {
        "monthly_fixed_overhead_azn": float(st.monthly_fixed_overhead_azn),
        "customs_brokerage_revenue_azn": float(st.customs_brokerage_revenue_azn),
    }


@router.patch("/trip-rules/{trip_card_id}")
async def update_trip_profit_rules(trip_card_id: str, payload: TripProfitRuleIn, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    t = (
        await db.execute(select(FinanceTripCard).where(FinanceTripCard.tenant_id == tid, FinanceTripCard.id == trip_card_id))
    ).scalar_one_or_none()
    if not t:
        raise HTTPException(status_code=404, detail="Reys maliyyə kartı tapılmadı")

    if payload.company_entity is not None:
        t.company_entity = payload.company_entity.strip() or "U YOL Logistics MMC"
    if payload.ownership_kind is not None:
        t.ownership_kind = payload.ownership_kind
    if payload.partner_share_pct is not None:
        t.partner_share_pct = _dec(payload.partner_share_pct)
    if payload.manager_name is not None:
        t.manager_name = payload.manager_name.strip()
    if payload.manager_commission_pct is not None:
        t.manager_commission_pct = _dec(payload.manager_commission_pct)
    await db.commit()
    return {"ok": True, "trip_card_id": t.id}


@router.post("/groupage-invoices")
async def create_groupage_multi_customer_invoices(payload: GroupageInvoicesIn, db: AsyncSession = Depends(get_db)):
    """Create separate Sales Invoices for multiple customers sharing a single groupage trip, with CMR-based due dates."""
    tid = config.default_tenant_id
    trip = (
        await db.execute(select(FinanceTripCard).where(FinanceTripCard.tenant_id == tid, FinanceTripCard.id == payload.trip_card_id))
    ).scalar_one_or_none()
    if not trip:
        raise HTTPException(status_code=404, detail="Reys kartı tapılmadı")
    if not payload.splits:
        raise HTTPException(status_code=400, detail="Ən azı 1 müştəri payı göndərilməlidir")

    issue_dt = date.fromisoformat(payload.issue_date[:10]) if payload.issue_date else date.today()
    created: list[dict[str, Any]] = []

    for idx, sp in enumerate(payload.splits, start=1):
        cp = (
            await db.execute(
                select(FinanceCounterparty).where(FinanceCounterparty.tenant_id == tid, FinanceCounterparty.id == sp.counterparty_id)
            )
        ).scalar_one_or_none()
        if not cp:
            raise HTTPException(status_code=404, detail=f"Kontragent tapılmadı: {sp.counterparty_id}")

        cmr_dt = date.fromisoformat(sp.cmr_submitted_date[:10]) if sp.cmr_submitted_date else None
        due_dt = (cmr_dt + timedelta(days=sp.payment_term_days_after_cmr)) if cmr_dt else (issue_dt + timedelta(days=cp.payment_term_days or 15))
        rate = await resolve_exchange_rate(db, sp.currency, issue_dt, tenant_id=tid)
        sub_orig, vat_orig, tot_orig = calculate_vat(_dec(sp.amount_orig), sp.vat_mode)
        sub_azn = q2(sub_orig * rate)
        vat_azn = q2(vat_orig * rate)
        tot_azn = q2(tot_orig * rate)

        inv_no = f"GRP-{trip.shipment_code}-{idx}"
        inv = FinanceInvoice(
            tenant_id=tid,
            invoice_number=inv_no,
            doc_type="sales_invoice",
            counterparty_id=cp.id,
            counterparty_name=cp.name,
            counterparty_voen=cp.voen,
            trip_card_id=trip.id,
            shipment_code=trip.shipment_code,
            issue_date=issue_dt,
            due_date=due_dt,
            cmr_submitted_date=cmr_dt,
            payment_term_days_after_cmr=sp.payment_term_days_after_cmr,
            groupage_split_label=sp.split_label or f"Qruppaj pay #{idx}",
            currency=sp.currency,
            exchange_rate_snapshot=rate,
            vat_mode=sp.vat_mode,
            subtotal_orig=sub_orig,
            vat_amount_orig=vat_orig,
            total_orig=tot_orig,
            subtotal_azn=sub_azn,
            vat_amount_azn=vat_azn,
            total_azn=tot_azn,
            balance_due_orig=tot_orig,
            balance_due_azn=tot_azn,
            status="draft",
            notes=f"Qruppaj reys {trip.shipment_code} — müştəri payı #{idx}",
        )
        db.add(inv)
        await db.flush()
        db.add(
            FinanceInvoiceLine(
                invoice_id=inv.id,
                description=f"Qruppaj daşıma ({trip.route_label}) — {sp.split_label or cp.name}",
                quantity=Decimal("1"),
                unit_price=sub_orig,
                vat_mode=sp.vat_mode,
                line_subtotal=sub_orig,
                line_vat=vat_orig,
                line_total=tot_orig,
            )
        )
        created.append(
            {
                "id": inv.id,
                "invoice_number": inv_no,
                "counterparty_name": cp.name,
                "total_orig": float(tot_orig),
                "currency": sp.currency,
                "total_azn": float(tot_azn),
                "due_date": due_dt.isoformat(),
                "cmr_submitted_date": cmr_dt.isoformat() if cmr_dt else "",
            }
        )

    await db.commit()
    return {"created_count": len(created), "invoices": created}


@router.post("/invoices/{invoice_id}/cmr-due")
async def set_invoice_cmr_due_date(invoice_id: str, payload: InvoiceCmrDueIn, db: AsyncSession = Depends(get_db)):
    """Recalculate invoice due_date based on CMR submission date + payment_term_days_after_cmr."""
    tid = config.default_tenant_id
    inv = (
        await db.execute(select(FinanceInvoice).where(FinanceInvoice.tenant_id == tid, FinanceInvoice.id == invoice_id))
    ).scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Faktura tapılmadı")

    cmr_dt = date.fromisoformat(payload.cmr_submitted_date[:10])
    inv.cmr_submitted_date = cmr_dt
    inv.payment_term_days_after_cmr = payload.payment_term_days_after_cmr
    inv.due_date = cmr_dt + timedelta(days=payload.payment_term_days_after_cmr)
    await db.commit()
    return {
        "invoice_id": inv.id,
        "invoice_number": inv.invoice_number,
        "cmr_submitted_date": cmr_dt.isoformat(),
        "payment_term_days_after_cmr": inv.payment_term_days_after_cmr,
        "due_date": inv.due_date.isoformat(),
    }

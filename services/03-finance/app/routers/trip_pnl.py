from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import convert_to_azn, get_finance_settings, resolve_exchange_rate
from app.audit import record_finance_audit
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money, q_rate, rate_str, to_decimal
from app.integrations.logistics_client import logistics_client
from app.models import FinanceTripCard, FinanceTripItem
from app.rbac import ActorContext, require_permission

router = APIRouter(prefix="/api/v1/finance/trips", tags=["Modul 1: Reys və Sifariş P&L (Job Costing)"])

REVENUE_CATEGORIES = [
    "Daşıma haqqı (Freight)",
    "Gömrük brokerliyi",
    "Anbar / Terminal xidməti",
    "Boşdayanma / Demurrage",
    "Detention / Gecikmə haqqı",
    "Digər əlavə gəlir",
]

COST_CATEGORIES = [
    "Muzdlu daşıyıcı (Subcontractor)",
    "Xarici agent xərci",
    "Liman / Terminal rüsumu",
    "Yanacaq (Avtopark)",
    "Yol / Sərhəd / DOZVOL xərci",
    "Sürücü bonusu / Ezamiyyət",
    "Digər əməliyyat xərci",
]


class TripCardCreate(BaseModel):
    shipment_id: str = ""
    shipment_code: str = Field(..., min_length=2, max_length=48)
    route_label: str = Field(..., min_length=2, max_length=200)
    transport_mode: str = "road"
    is_international: bool = True
    customer_counterparty_id: str = ""
    customer_name: str = ""
    carrier_counterparty_id: str = ""
    carrier_name: str = "UYOL Parkı"
    vehicle_id: str = ""
    vehicle_plate: str = ""
    driver_name: str = ""
    trip_date: date = Field(default_factory=date.today)
    pod_uploaded: bool = False
    pod_document_ref: str = ""
    notes: str = ""


class TripItemCreate(BaseModel):
    side: str = Field(..., pattern="^(revenue|cost)$")
    category: str = Field(..., min_length=2, max_length=64)
    description: str = Field(..., min_length=2, max_length=260)
    counterparty_id: str = ""
    counterparty_name: str = ""
    amount_orig: Decimal
    currency: str = "AZN"
    exchange_rate: Optional[Decimal] = None
    vat_mode: str = "vat_0"
    item_date: date = Field(default_factory=date.today)


class PodUpdate(BaseModel):
    pod_uploaded: bool
    pod_document_ref: str = ""


class TripStatusUpdate(BaseModel):
    status: str = Field(..., pattern="^(open|closed)$")


def _serialize_trip_item(it: FinanceTripItem) -> dict[str, Any]:
    return {
        "id": it.id,
        "trip_card_id": it.trip_card_id,
        "side": it.side,
        "category": it.category,
        "description": it.description,
        "counterparty_id": it.counterparty_id,
        "counterparty_name": it.counterparty_name,
        "amount_orig": money_str(it.amount_orig),
        "currency": it.currency,
        "exchange_rate_snapshot": rate_str(it.exchange_rate_snapshot),
        "amount_azn": money_str(it.amount_azn),
        "vat_mode": it.vat_mode,
        "item_date": it.item_date.isoformat(),
        "external_1c_id": it.external_1c_id,
        "sync_status": it.sync_status,
    }


def _compute_trip_pnl(
    card: FinanceTripCard,
    items: list[FinanceTripItem],
    threshold_pct: Decimal,
) -> dict[str, Any]:
    rev_azn = ZERO
    cost_azn = ZERO
    rev_by_curr: dict[str, Decimal] = {}
    cost_by_curr: dict[str, Decimal] = {}

    for it in items:
        if it.side == "revenue":
            rev_azn = q_money(rev_azn + it.amount_azn)
            rev_by_curr[it.currency] = q_money(rev_by_curr.get(it.currency, ZERO) + it.amount_orig)
        else:
            cost_azn = q_money(cost_azn + it.amount_azn)
            cost_by_curr[it.currency] = q_money(cost_by_curr.get(it.currency, ZERO) + it.amount_orig)

    net_profit_azn = q_money(rev_azn - cost_azn)
    margin_pct = (
        q_money((net_profit_azn / rev_azn) * Decimal("100"))
        if rev_azn > ZERO
        else (Decimal("-100.0000") if cost_azn > ZERO else ZERO)
    )
    is_loss = net_profit_azn < ZERO
    low_margin_alert = is_loss or (rev_azn > ZERO and margin_pct < threshold_pct)

    return {
        "id": card.id,
        "shipment_id": card.shipment_id,
        "shipment_code": card.shipment_code,
        "route_label": card.route_label,
        "transport_mode": card.transport_mode,
        "is_international": card.is_international,
        "customer_counterparty_id": card.customer_counterparty_id,
        "customer_name": card.customer_name,
        "carrier_counterparty_id": card.carrier_counterparty_id,
        "carrier_name": card.carrier_name,
        "vehicle_id": card.vehicle_id,
        "vehicle_plate": card.vehicle_plate,
        "driver_name": card.driver_name,
        "trip_date": card.trip_date.isoformat(),
        "pod_uploaded": card.pod_uploaded,
        "pod_document_ref": card.pod_document_ref,
        "status": card.status,
        "notes": card.notes,
        "total_revenue_azn": money_str(rev_azn),
        "total_cost_azn": money_str(cost_azn),
        "net_profit_azn": money_str(net_profit_azn),
        "margin_pct": money_str(margin_pct),
        "low_margin_threshold_pct": money_str(threshold_pct),
        "low_margin_alert": low_margin_alert,
        "is_loss": is_loss,
        "revenue_by_currency": {k: money_str(v) for k, v in rev_by_curr.items()},
        "cost_by_currency": {k: money_str(v) for k, v in cost_by_curr.items()},
        "items_count": len(items),
        "items": [_serialize_trip_item(it) for it in items],
    }


@router.get("/meta")
async def get_trip_meta(_actor: ActorContext = Depends(require_permission("trips.view"))):
    return {
        "revenue_categories": REVENUE_CATEGORIES,
        "cost_categories": COST_CATEGORIES,
    }


@router.get("")
async def list_trip_cards(
    low_margin_only: bool = False,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("trips.view")),
):
    tid = config.default_tenant_id
    settings = await get_finance_settings(db, tid)
    cards = (
        await db.execute(
            select(FinanceTripCard)
            .where(FinanceTripCard.tenant_id == tid)
            .order_by(desc(FinanceTripCard.trip_date), desc(FinanceTripCard.created_at))
        )
    ).scalars().all()
    all_items = (
        await db.execute(select(FinanceTripItem).where(FinanceTripItem.tenant_id == tid))
    ).scalars().all()

    by_trip: dict[str, list[FinanceTripItem]] = {}
    for it in all_items:
        by_trip.setdefault(it.trip_card_id, []).append(it)

    result = [_compute_trip_pnl(c, by_trip.get(c.id, []), settings.low_margin_threshold_pct) for c in cards]
    if low_margin_only:
        result = [r for r in result if r["low_margin_alert"]]
    return {
        "low_margin_threshold_pct": money_str(settings.low_margin_threshold_pct),
        "total": len(result),
        "trips": result,
    }


@router.post("/sync-from-logistics")
async def sync_trips_from_logistics(
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("trips.manage")),
):
    """Pulls shipments from 01-logistics HTTP API (no direct DB access) and creates missing Trip P&L cards."""
    tid = config.default_tenant_id
    shipments = await logistics_client.fetch_shipments()
    existing_codes = set(
        (
            await db.execute(select(FinanceTripCard.shipment_code).where(FinanceTripCard.tenant_id == tid))
        ).scalars().all()
    )

    created_count = 0
    for s in shipments:
        code = s.get("shipment_code") or ""
        if not code or code in existing_codes:
            continue
        card = FinanceTripCard(
            tenant_id=tid,
            shipment_id=s.get("id", ""),
            shipment_code=code,
            route_label=f"{s.get('origin', '')} → {s.get('destination', '')}",
            transport_mode=s.get("mode", "road"),
            is_international=("bakı" not in (s.get("destination", "").lower()) or "bakı" not in (s.get("origin", "").lower())),
            customer_name=s.get("customer_name", ""),
            carrier_name=s.get("carrier_name", "UYOL Parkı"),
            vehicle_id=s.get("vehicle_id", ""),
            vehicle_plate=s.get("vehicle_plate", ""),
            driver_name=s.get("driver_display", ""),
            trip_date=date.today(),
            pod_uploaded=(s.get("status") == "delivered"),
            status="closed" if s.get("status") == "delivered" else "open",
        )
        db.add(card)
        await db.flush()

        freight = to_decimal(s.get("freight_price"), ZERO)
        fcurr = (s.get("freight_currency") or "USD").upper()
        if freight > ZERO:
            rate = await resolve_exchange_rate(db, fcurr, card.trip_date, tid)
            db.add(
                FinanceTripItem(
                    tenant_id=tid,
                    trip_card_id=card.id,
                    side="revenue",
                    category="Daşıma haqqı (Freight)",
                    description=f"Lojistika sifarişi ({code}) daşıma haqqı",
                    counterparty_name=card.customer_name,
                    amount_orig=q_money(freight),
                    currency=fcurr,
                    exchange_rate_snapshot=rate,
                    amount_azn=convert_to_azn(freight, rate),
                    vat_mode="vat_0" if card.is_international else "vat_18",
                    item_date=card.trip_date,
                )
            )
        existing_codes.add(code)
        created_count += 1

    await record_finance_audit(
        db,
        actor,
        action="SYNC",
        entity_type="Reys P&L",
        summary=f"Lojistika servisindən {created_count} yeni reys maliyyə kartı sinxronlaşdırıldı",
        path="/api/v1/finance/trips/sync-from-logistics",
    )
    await db.commit()
    return {"synced_count": created_count, "logistics_shipments_seen": len(shipments)}


@router.post("")
async def create_trip_card(
    body: TripCardCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("trips.manage")),
):
    tid = config.default_tenant_id
    card = FinanceTripCard(tenant_id=tid, **body.model_dump())
    db.add(card)
    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Reys Maliyyə Kartı",
        entity_ref=card.shipment_code,
        summary=f"Yeni reys maliyyə kartı yaradıldı: {card.shipment_code} ({card.route_label})",
        path="/api/v1/finance/trips",
    )
    await db.commit()
    await db.refresh(card)
    settings = await get_finance_settings(db, tid)
    return _compute_trip_pnl(card, [], settings.low_margin_threshold_pct)


@router.get("/{trip_id}")
async def get_trip_card(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("trips.view")),
):
    tid = config.default_tenant_id
    card = (
        await db.execute(select(FinanceTripCard).where(FinanceTripCard.id == trip_id, FinanceTripCard.tenant_id == tid))
    ).scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Reys maliyyə kartı tapılmadı.")
    items = (
        await db.execute(
            select(FinanceTripItem)
            .where(FinanceTripItem.trip_card_id == card.id)
            .order_by(FinanceTripItem.item_date.asc(), FinanceTripItem.created_at.asc())
        )
    ).scalars().all()
    settings = await get_finance_settings(db, tid)
    return _compute_trip_pnl(card, items, settings.low_margin_threshold_pct)


@router.post("/{trip_id}/items")
async def add_trip_item(
    trip_id: str,
    body: TripItemCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("trips.manage")),
):
    tid = config.default_tenant_id
    card = (
        await db.execute(select(FinanceTripCard).where(FinanceTripCard.id == trip_id, FinanceTripCard.tenant_id == tid))
    ).scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Reys maliyyə kartı tapılmadı.")
    if card.status == "closed":
        raise HTTPException(status_code=400, detail="Bağlanmış reysə yeni maddə əlavə edilə bilməz.")

    amt = q_money(body.amount_orig)
    if amt <= ZERO:
        raise HTTPException(status_code=400, detail="Məbləğ sıfırdan böyük olmalıdır.")

    curr = body.currency.strip().upper()
    rate = q_rate(body.exchange_rate) if body.exchange_rate else await resolve_exchange_rate(db, curr, body.item_date, tid)
    amt_azn = convert_to_azn(amt, rate)

    item = FinanceTripItem(
        tenant_id=tid,
        trip_card_id=card.id,
        side=body.side,
        category=body.category,
        description=body.description,
        counterparty_id=body.counterparty_id,
        counterparty_name=body.counterparty_name,
        amount_orig=amt,
        currency=curr,
        exchange_rate_snapshot=rate,
        amount_azn=amt_azn,
        vat_mode=body.vat_mode,
        item_date=body.item_date,
        sync_status="pending",
    )
    db.add(item)
    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Reys Maddəsi",
        entity_ref=card.shipment_code,
        summary=f"{card.shipment_code} reysinə {'gəlir' if body.side == 'revenue' else 'xərc'} əlavə edildi: {body.category} ({amt} {curr})",
        path=f"/api/v1/finance/trips/{trip_id}/items",
    )
    await db.commit()
    return await get_trip_card(trip_id, db, actor)


@router.patch("/{trip_id}/pod")
async def update_trip_pod(
    trip_id: str,
    body: PodUpdate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("trips.manage")),
):
    tid = config.default_tenant_id
    card = (
        await db.execute(select(FinanceTripCard).where(FinanceTripCard.id == trip_id, FinanceTripCard.tenant_id == tid))
    ).scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Reys tapılmadı.")
    card.pod_uploaded = body.pod_uploaded
    card.pod_document_ref = body.pod_document_ref
    await record_finance_audit(
        db,
        actor,
        action="UPDATE",
        entity_type="Reys POD",
        entity_ref=card.shipment_code,
        summary=f"{card.shipment_code} üçün POD statusu yeniləndi: {'Yüklənib' if body.pod_uploaded else 'Yoxdur'}",
        http_method="PATCH",
        path=f"/api/v1/finance/trips/{trip_id}/pod",
    )
    await db.commit()
    return await get_trip_card(trip_id, db, actor)


@router.patch("/{trip_id}/status")
async def update_trip_status(
    trip_id: str,
    body: TripStatusUpdate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("trips.manage")),
):
    tid = config.default_tenant_id
    card = (
        await db.execute(select(FinanceTripCard).where(FinanceTripCard.id == trip_id, FinanceTripCard.tenant_id == tid))
    ).scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Reys tapılmadı.")
    card.status = body.status
    await record_finance_audit(
        db,
        actor,
        action="UPDATE",
        entity_type="Reys Status",
        entity_ref=card.shipment_code,
        summary=f"{card.shipment_code} reys statusu: {body.status}",
        http_method="PATCH",
        path=f"/api/v1/finance/trips/{trip_id}/status",
    )
    await db.commit()
    return await get_trip_card(trip_id, db, actor)


@router.delete("/{trip_id}/items/{item_id}")
async def delete_trip_item(
    trip_id: str,
    item_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("trips.manage")),
):
    tid = config.default_tenant_id
    card = (
        await db.execute(select(FinanceTripCard).where(FinanceTripCard.id == trip_id, FinanceTripCard.tenant_id == tid))
    ).scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=404, detail="Reys tapılmadı.")
    if card.status == "closed":
        raise HTTPException(status_code=403, detail="Bağlanmış reysin maddəsini silmək olmaz.")
    item = (
        await db.execute(
            select(FinanceTripItem).where(FinanceTripItem.id == item_id, FinanceTripItem.trip_card_id == trip_id)
        )
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Maddə tapılmadı.")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="03-finance",
        entity_type="finance_trip_item",
        entity_label="Reys P&L Maddəsi",
        entity_id=item.id,
        title=f"{card.shipment_code} — {item.description}",
        subtitle=f"{item.item_type}: {item.amount} {item.currency}",
        obj=item,
        request=request,
        company_id=card.company_id or "",
        actor_name=actor.actor_name,
        actor_role=actor.role,
    )
    await db.delete(item)
    await record_finance_audit(
        db,
        actor,
        action="DELETE",
        entity_type="Reys Maddəsi",
        entity_ref=card.shipment_code,
        summary=f"{card.shipment_code} reysindən maddə Səbətə köçürüldü: {item.description}",
        http_method="DELETE",
        path=f"/api/v1/finance/trips/{trip_id}/items/{item_id}",
    )
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}

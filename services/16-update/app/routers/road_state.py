from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.seed import build_update_test_state
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.currency import currency_service
from app.models import (
    CarrierRate,
    LogisticsRoadCarrier,
    LogisticsRoadClient,
    LogisticsRoadDriver,
    LogisticsRoadExpense,
    LogisticsRoadPermit,
    LogisticsRoadRoute,
    LogisticsRoadTenantState,
    LogisticsRoadTirCarnet,
    LogisticsRoadTrailer,
    LogisticsRoadTrip,
    LogisticsRoadVehicle,
    Shipment,
    ShipmentExpense,
    Vehicle,
)

router = APIRouter(prefix="/api/v1/road", tags=["Logistics: Unified Engine & PostgreSQL Tables"])

STAGE_LABELS = [
    "1. Sifariş",
    "2. Maşın",
    "3. Qiymət",
    "4. Sənədlər",
    "5. Yükləndi",
    "6. Yolda",
    "7. Boşaldı",
    "8. Ödəniş",
    "9. Bağlandı",
]

TIR_STATUS_LABELS = {
    "anbar": "Anbarda",
    "sur": "Sürücüdə",
    "reys": "Reysdə",
    "qay": "Qaytarılıb",
    "tehvil": "ABADA-ya təhvil",
    "done": "ABADA-ya təhvil",
    "itib": "İtib",
}

PERMIT_STATUS_LABELS = {
    "anbar": "Anbarda",
    "reys": "Reysdə",
    "istifadə": "İstifadə olunub",
    "itib": "İtib",
}

OWNERSHIP_LABELS = {
    "oz": "Öz maşınımız",
    "ortaq": "Partnyor / İcarə",
    "kenar": "Kənar daşıyıcı",
}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _num(v: Any, default: float = 0.0) -> float:
    try:
        return float(v) if v not in (None, "") else default
    except Exception:
        return default


def _int(v: Any, default: int = 0) -> int:
    try:
        return int(float(v)) if v not in (None, "") else default
    except Exception:
        return default


def _resolve_tenant(request: Request, x_tenant_id: Optional[str]) -> str:
    ident = getattr(request.state, "license_identity", None)
    if isinstance(ident, dict) and ident.get("tenant_id"):
        return str(ident["tenant_id"]).strip()
    if x_tenant_id and x_tenant_id.strip():
        return x_tenant_id.strip()[:64]
    return config.default_tenant_id


def _resolve_actor(request: Request, x_actor_name: Optional[str]) -> str:
    ident = getattr(request.state, "license_identity", None)
    if isinstance(ident, dict) and ident.get("email"):
        return str(ident["email"])
    if x_actor_name and x_actor_name.strip():
        return x_actor_name.strip()[:180]
    return "UYOL İstifadəçisi"


class RoadStatePutRequest(BaseModel):
    state: dict[str, Any]
    updated_by: Optional[str] = None


async def _sync_normalized_tables(db: AsyncSession, tenant_id: str, state: dict[str, Any]) -> dict[str, int]:
    """
    Atomically decomposes the Logistics/Road workspace state into real normalized
    PostgreSQL tables inside `uyol_logistics` AND mirrors active trips/vehicles into
    `logistics_shipments` and `logistics_vehicles` so Consolidation, Dispatch, Expenses,
    Finance P&L sync, and Tracking all operate on live database rows.
    """
    counts: dict[str, int] = {}

    # 1. Clear tenant's previous normalized road rows inside the same transaction
    for model_cls in (
        LogisticsRoadExpense,
        LogisticsRoadTrip,
        LogisticsRoadVehicle,
        LogisticsRoadTrailer,
        LogisticsRoadDriver,
        LogisticsRoadTirCarnet,
        LogisticsRoadPermit,
        LogisticsRoadClient,
        LogisticsRoadCarrier,
        LogisticsRoadRoute,
    ):
        await db.execute(delete(model_cls).where(model_cls.tenant_id == tenant_id))

    # Build carrier off-set and manager name lookup
    carr_off = set(state.get("carrOff") or [])
    carr_info_map = state.get("carrInfo") if isinstance(state.get("carrInfo"), dict) else {}
    staff_list = state.get("staff") if isinstance(state.get("staff"), list) else []
    mgr_name_by_id = {
        str(s.get("id") or ""): str(s.get("name") or "")
        for s in staff_list
        if isinstance(s, dict) and s.get("id")
    }

    # 2. Trips + Trip Expenses (+ mirror into logistics_shipments)
    seen_trip_codes: set[str] = set()
    trips_raw = state.get("trips") if isinstance(state.get("trips"), list) else []
    trip_count = 0
    exp_count = 0

    existing_shipments = {
        s.shipment_code: s
        for s in (
            await db.execute(select(Shipment).where(Shipment.tenant_id == tenant_id))
        ).scalars().all()
    }

    for idx, t in enumerate(trips_raw):
        if not isinstance(t, dict):
            continue
        code = str(t.get("id") or f"TRIP-{idx + 1}").strip()[:64]
        if not code or code in seen_trip_codes:
            continue
        seen_trip_codes.add(code)

        tl = t.get("tl") if isinstance(t.get("tl"), list) else []
        done_idx = sum(1 for item in tl if isinstance(item, dict) and item.get("done"))
        stage_label = STAGE_LABELS[min(done_idx, len(STAGE_LABELS) - 1)]

        vehs = t.get("veh") if isinstance(t.get("veh"), list) else []
        legs = t.get("legs") if isinstance(t.get("legs"), list) else []
        if legs:
            trucks = [str(lg.get("vehicle") or "").strip() for lg in legs if isinstance(lg, dict) and lg.get("vehicle")]
            drivers = [str(lg.get("driver") or "").strip() for lg in legs if isinstance(lg, dict) and lg.get("driver")]
            carriers = [str(lg.get("carrier") or "").strip() for lg in legs if isinstance(lg, dict) and lg.get("carrier")]
            trailers = [str(v.get("trailer") or "").strip() for v in vehs if isinstance(v, dict) and v.get("trailer")]
        else:
            trucks = [str(v.get("truck") or "").strip() for v in vehs if isinstance(v, dict) and v.get("truck")]
            trailers = [str(v.get("trailer") or "").strip() for v in vehs if isinstance(v, dict) and v.get("trailer")]
            drivers = [str(v.get("driver") or "").strip() for v in vehs if isinstance(v, dict) and v.get("driver")]
            carriers = [str(v.get("carrier") or "").strip() for v in vehs if isinstance(v, dict) and v.get("carrier")]

        cargo = t.get("cargo") if isinstance(t.get("cargo"), dict) else {}
        price = _num(t.get("price"), 0.0)
        exps = t.get("exp") if isinstance(t.get("exp"), list) else []
        costs = sum(_num(e.get("amt") if e.get("amt") is not None else e.get("amount"), 0.0) for e in exps if isinstance(e, dict))
        pays = t.get("pay") if isinstance(t.get("pay"), list) else []
        paid_in = sum(_num(p.get("amt"), 0.0) for p in pays if isinstance(p, dict) and p.get("dir", "in") == "in")
        debt = max(0.0, price - paid_in)

        truck_str = (" → ".join(trucks) if len(legs) > 1 else ", ".join(trucks))[:120]
        driver_str = ", ".join(dict.fromkeys(drivers))[:160]
        origin = str(t.get("from") or "")[:160]
        dest = str(t.get("to") or "")[:160]
        client_nm = str(t.get("client") or "")[:180]
        cur = str(t.get("cur") or "USD")[:12]

        trip_cid = str(t.get("companyId") or "")[:64]
        db.add(
            LogisticsRoadTrip(
                tenant_id=tenant_id,
                company_id=trip_cid,
                is_intercompany=bool(t.get("isIntercompany", False)),
                trip_code=code,
                order_group_code=str(t.get("orderGroup") or "")[:64],
                company_code=str(t.get("co") or "E")[:24],
                client_name=client_nm,
                origin=origin,
                destination=dest,
                via_route=str(t.get("via") or "")[:160],
                load_date=str(t.get("load") or "")[:32],
                transport_mode=str(t.get("mode") or "avto")[:32],
                truck_plate=truck_str,
                trailer_plate=", ".join(trailers)[:120],
                driver_name=driver_str,
                carrier_name=", ".join(carriers)[:160],
                cargo_name=str(cargo.get("name") or cargo.get("type") or "")[:180],
                cargo_kg=_num(cargo.get("kg"), 0.0),
                cargo_m3=_num(cargo.get("m3"), 0.0),
                stage_index=done_idx,
                stage_label=stage_label,
                price=round(price, 2),
                currency=cur,
                costs_total=round(costs, 2),
                net_profit=round(price - costs, 2),
                paid_amount=round(paid_in, 2),
                debt_amount=round(debt, 2),
                tir_no=str(t.get("tirNo") or "")[:64],
                manager_name=mgr_name_by_id.get(str(t.get("mgr") or ""), str(t.get("mgr") or ""))[:120],
                payload_json=t,
            )
        )
        trip_count += 1

        # Expenses of this trip
        for e in exps:
            if not isinstance(e, dict):
                continue
            amt = _num(e.get("amt") if e.get("amt") is not None else e.get("amount"), 0.0)
            db.add(
                LogisticsRoadExpense(
                    tenant_id=tenant_id,
                    company_id=trip_cid,
                    trip_code=code,
                    expense_date=str(e.get("date") or t.get("load") or "")[:32],
                    category=str(e.get("cat") or e.get("category") or "Yol xərci")[:80],
                    description=str(e.get("note") or e.get("desc") or e.get("cat") or "")[:260],
                    amount=round(amt, 2),
                    currency=str(e.get("cur") or cur)[:12],
                    truck_plate=truck_str[:64],
                    driver_name=driver_str[:140],
                    payload_json=e,
                )
            )
            exp_count += 1

        # Mirror into `logistics_shipments` so Consolidation, Dispatch, Global Expenses & Finance sync see it!
        mapped_status = (
            "delivered"
            if done_idx >= 7
            else "unloading"
            if done_idx == 6
            else "in_transit"
            if done_idx == 5
            else "loading"
            if done_idx == 4
            else "planned"
        )
        sh = existing_shipments.get(code)
        if sh is None:
            sh = Shipment(
                tenant_id=tenant_id,
                shipment_code=code[:40],
                tracking_code=f"TRK-{code}"[:40],
                customer_name=client_nm[:160] or "Müştəri",
                mode="rail" if str(t.get("mode") or "") == "demiryol" else "road",
                origin=origin[:120] or "-",
                destination=dest[:120] or "-",
                cargo_description=str(cargo.get("name") or "Kommersiya yükü")[:220],
                weight_kg=_num(cargo.get("kg"), 0.0),
                volume_cbm=_num(cargo.get("m3"), 0.0),
                packages=max(1, _int(cargo.get("pcs"), 1)),
                vehicle_plate=truck_str[:48],
                driver_display=driver_str[:140],
                carrier_name=(carriers[0] if carriers else "UYOL Parkı")[:120],
                freight_price=round(price, 2),
                freight_currency=cur[:10],
                status=mapped_status,
                dispatch_stage=stage_label[:48],
                etd=str(t.get("load") or "")[:32],
            )
            db.add(sh)
            existing_shipments[code] = sh
        else:
            sh.customer_name = client_nm[:160] or sh.customer_name
            sh.origin = origin[:120] or sh.origin
            sh.destination = dest[:120] or sh.destination
            sh.vehicle_plate = truck_str[:48] or sh.vehicle_plate
            sh.driver_display = driver_str[:140] or sh.driver_display
            sh.freight_price = round(price, 2)
            sh.freight_currency = cur[:10]
            sh.status = mapped_status
            sh.dispatch_stage = stage_label[:48]

    counts["trips"] = trip_count
    counts["trip_expenses"] = exp_count

    # 3. Vehicles (+ mirror into logistics_vehicles)
    seen_plates: set[str] = set()
    trucks_raw = state.get("trucks") if isinstance(state.get("trucks"), list) else []
    existing_vehs = {
        v.plate_number: v
        for v in (
            await db.execute(select(Vehicle).where(Vehicle.tenant_id == tenant_id))
        ).scalars().all()
    }
    veh_count = 0
    for v in trucks_raw:
        if not isinstance(v, dict):
            continue
        plate = str(v.get("plate") or v.get("no") or "").strip()[:64]
        if not plate or plate in seen_plates:
            continue
        seen_plates.add(plate)
        docs = v.get("docs") if isinstance(v.get("docs"), dict) else {}
        brand_model = " ".join(x for x in (str(v.get("brand") or ""), str(v.get("model") or "")) if x).strip()[:140]
        is_act = not bool(v.get("off", False)) and bool(v.get("active", True))
        db.add(
            LogisticsRoadVehicle(
                tenant_id=tenant_id,
                owner_company_id=str(v.get("ownerCompanyId") or v.get("companyId") or "")[:64],
                plate_number=plate,
                ownership_kind=str(v.get("kind") or v.get("own") or "oz")[:24],
                brand_model=brand_model,
                carrier_name=str(v.get("carrier") or "")[:160],
                attached_trailer=str(v.get("trailer") or "")[:64],
                default_driver=str(v.get("drv") or v.get("driver") or "")[:140],
                insurance_expiry=str(docs.get("ins") or v.get("insUntil") or "")[:32],
                tech_inspection_expiry=str(docs.get("tech") or v.get("techUntil") or "")[:32],
                green_card_expiry=str(docs.get("gc") or "")[:32],
                tare_kg=_num(v.get("tare"), 0.0),
                is_active=is_act,
                payload_json=v,
            )
        )
        veh_count += 1

        if plate not in existing_vehs:
            drv_full = str(v.get("drv") or v.get("driver") or "").strip()
            drv_parts = drv_full.split(" ", 1)
            db.add(
                Vehicle(
                    tenant_id=tenant_id,
                    plate_number=plate[:40],
                    vehicle_type="TIR",
                    brand=(str(v.get("brand") or "TIR")[:80] or "TIR"),
                    model=(str(v.get("model") or "Dartıcı")[:80] or "Dartıcı"),
                    driver_first_name=(drv_parts[0] if drv_parts else "")[:80],
                    driver_last_name=(drv_parts[1] if len(drv_parts) > 1 else "")[:80],
                    status="available" if is_act else "maintenance",
                )
            )
    counts["vehicles"] = veh_count

    # 4. Trailers
    seen_trl: set[str] = set()
    trailers_raw = state.get("trailers") if isinstance(state.get("trailers"), list) else []
    trl_count = 0
    for tr in trailers_raw:
        if not isinstance(tr, dict):
            continue
        plate = str(tr.get("plate") or tr.get("no") or "").strip()[:64]
        if not plate or plate in seen_trl:
            continue
        seen_trl.add(plate)
        docs = tr.get("docs") if isinstance(tr.get("docs"), dict) else {}
        db.add(
            LogisticsRoadTrailer(
                tenant_id=tenant_id,
                plate_number=plate,
                trailer_type=str(tr.get("type") or "Tent")[:64],
                capacity_tons=_num(tr.get("cap"), 20.0),
                volume_cbm=_num(tr.get("vol") or tr.get("m3"), 86.0),
                tech_inspection_expiry=str(docs.get("tech") or "")[:32],
                assigned_truck=str(tr.get("truck") or "")[:64],
                tare_kg=_num(tr.get("tare"), 0.0),
                is_active=not bool(tr.get("off", False)),
                payload_json=tr,
            )
        )
        trl_count += 1
    counts["trailers"] = trl_count

    # 5. Drivers & Staff
    drv_count = 0
    for s in staff_list:
        if not isinstance(s, dict):
            continue
        nm = str(s.get("name") or "").strip()[:160]
        if not nm:
            continue
        docs = s.get("docs") if isinstance(s.get("docs"), dict) else {}
        db.add(
            LogisticsRoadDriver(
                tenant_id=tenant_id,
                full_name=nm,
                position=str(s.get("pos") or "Sürücü")[:80],
                employer_label=str(s.get("of") or "Öz əməkdaşımız")[:140],
                phone=str(s.get("phone") or "")[:64],
                telegram_handle=str(s.get("tg") or "")[:80],
                license_no=str(s.get("licNo") or "")[:64],
                license_cat=str(s.get("licCat") or "CE")[:32],
                license_expiry=str(s.get("licUntil") or docs.get("lic") or "")[:32],
                passport_expiry=str(docs.get("pass") or "")[:32],
                salary_azn=_num(s.get("sal"), 0.0),
                commission_pct=_num(s.get("pct"), 0.0),
                is_active=not bool(s.get("off", False)),
                payload_json=s,
            )
        )
        drv_count += 1
    counts["drivers"] = drv_count

    # 6. TIR Carnets
    seen_tir: set[str] = set()
    tir_raw = state.get("tir") if isinstance(state.get("tir"), list) else []
    tir_count = 0
    for c in tir_raw:
        if not isinstance(c, dict):
            continue
        cno = str(c.get("no") or c.get("carnet_no") or "").strip()[:64]
        if not cno or cno in seen_tir:
            continue
        seen_tir.add(cno)
        trips_used = c.get("trips") if isinstance(c.get("trips"), list) else []
        db.add(
            LogisticsRoadTirCarnet(
                tenant_id=tenant_id,
                carnet_no=cno,
                pages_count=_int(c.get("pages") or c.get("sheets"), 14),
                pages_used=len(trips_used) * 2,
                company_code=str(c.get("co") or "E")[:24],
                valid_until=str(c.get("valid") or c.get("valid_until") or "")[:32],
                bought_date=str(c.get("bought") or "")[:32],
                cost=_num(c.get("cost"), 0.0),
                currency=str(c.get("cur") or "EUR")[:12],
                status=str(c.get("status") or "anbar")[:32],
                driver_name=str(c.get("driver") or "")[:140],
                truck_plate=str(c.get("truck") or "")[:64],
                trip_code=str(c.get("trip") or "")[:64],
                payload_json=c,
            )
        )
        tir_count += 1
    counts["tir_carnets"] = tir_count

    # 7. DOZVOL / Permits
    perm_raw = state.get("perm") if isinstance(state.get("perm"), list) else []
    perm_count = 0
    for p in perm_raw:
        if not isinstance(p, dict):
            continue
        db.add(
            LogisticsRoadPermit(
                tenant_id=tenant_id,
                country_code=str(p.get("c") or "")[:24],
                permit_type=str(p.get("type") or "")[:64],
                permit_no=str(p.get("no") or "")[:80],
                valid_until=str(p.get("valid") or "")[:32],
                status=str(p.get("status") or "anbar")[:32],
                trip_code=str(p.get("trip") or "")[:64],
                truck_plate=str(p.get("truck") or "")[:64],
                payload_json=p,
            )
        )
        perm_count += 1
    counts["permits"] = perm_count

    # 8. Clients
    clients_raw = state.get("clients") if isinstance(state.get("clients"), list) else []
    cli_count = 0
    for cl in clients_raw:
        if not isinstance(cl, dict):
            continue
        nm = str(cl.get("name") or "").strip()[:180]
        if not nm:
            continue
        db.add(
            LogisticsRoadClient(
                tenant_id=tenant_id,
                name=nm,
                client_type=str(cl.get("type") or "sirket")[:24],
                voen=str(cl.get("voen") or "")[:48],
                payment_days=_int(cl.get("days"), 0),
                credit_limit=_num(cl.get("limit"), 0.0),
                currency=str(cl.get("cur") or "USD")[:12],
                billing_rule=str(cl.get("bill") or "adv")[:32],
                vat_mode=str(cl.get("vat") or "")[:32],
                contact_phone=str(cl.get("phone") or "")[:64],
                payload_json=cl,
            )
        )
        cli_count += 1
    counts["clients"] = cli_count

    # 9. Carriers
    carriers_raw = state.get("carriers") if isinstance(state.get("carriers"), list) else []
    car_count = 0
    for cname in carriers_raw:
        nm = str(cname or "").strip()[:180]
        if not nm:
            continue
        info = carr_info_map.get(nm) if isinstance(carr_info_map.get(nm), dict) else {}
        db.add(
            LogisticsRoadCarrier(
                tenant_id=tenant_id,
                name=nm,
                license_no=str(info.get("lic") or "")[:64],
                license_until=str(info.get("licUntil") or "")[:32],
                insurance_until=str(info.get("insUntil") or "")[:32],
                rating=_int(info.get("rating"), 0),
                is_active=nm not in carr_off,
                notes=str(info.get("note") or ""),
                payload_json=info,
            )
        )
        car_count += 1
    counts["carriers"] = car_count

    # 10. Routes
    routes_raw = state.get("routes") if isinstance(state.get("routes"), list) else []
    rt_count = 0
    for r in routes_raw:
        if not isinstance(r, dict):
            continue
        db.add(
            LogisticsRoadRoute(
                tenant_id=tenant_id,
                origin=str(r.get("from") or "")[:140],
                destination=str(r.get("to") or "")[:140],
                distance_km=_num(r.get("km"), 0.0),
                est_days=_num(r.get("days"), 0.0),
                border_crossings=_int(r.get("cross"), 0),
                ferry_usd=_num(r.get("ferry"), 0.0),
                tolls_usd=_num(r.get("tolls"), 0.0),
                driver_pay_usd=_num(r.get("pay"), 0.0),
                payload_json=r,
            )
        )
        rt_count += 1
    counts["routes"] = rt_count

    return counts


async def _ensure_tenant_seeded(db: AsyncSession, tenant_id: str) -> LogisticsRoadTenantState:
    """Ensures a tenant has initial Update test data on first access from ANY endpoint."""
    row = (
        await db.execute(select(LogisticsRoadTenantState).where(LogisticsRoadTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is not None and row.state_json:
        return row
    demo_state = build_update_test_state()
    serialized = json.dumps(demo_state, ensure_ascii=False)
    if row is None:
        row = LogisticsRoadTenantState(
            tenant_id=tenant_id,
            state_json=serialized,
            version=1,
            updated_by="UYOL Test Seed",
            updated_at=_utcnow(),
        )
        db.add(row)
    else:
        row.state_json = serialized
        row.version = int(row.version or 0) + 1
        row.updated_by = "UYOL Test Seed"
        row.updated_at = _utcnow()
    await _sync_normalized_tables(db, tenant_id, demo_state)
    await db.commit()
    await db.refresh(row)
    return row


@router.get("/state")
async def get_road_state(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    row = await _ensure_tenant_seeded(db, tenant_id)
    try:
        parsed = json.loads(row.state_json)
    except Exception:
        parsed = None
    return {
        "exists": parsed is not None,
        "tenant_id": tenant_id,
        "state": parsed,
        "version": row.version,
        "updated_by": row.updated_by,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


@router.post("/seed-demo")
async def seed_demo_road_state(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    x_actor_name: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Loads/refreshes the full multimodal test dataset for the active tenant inside `16-update`."""
    tenant_id = _resolve_tenant(request, x_tenant_id)
    actor = _resolve_actor(request, x_actor_name)
    demo_state = build_update_test_state()
    serialized = json.dumps(demo_state, ensure_ascii=False)

    row = (
        await db.execute(select(LogisticsRoadTenantState).where(LogisticsRoadTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is None:
        row = LogisticsRoadTenantState(
            tenant_id=tenant_id,
            state_json=serialized,
            version=1,
            updated_by=actor,
            updated_at=_utcnow(),
        )
        db.add(row)
    else:
        row.state_json = serialized
        row.version = int(row.version or 0) + 1
        row.updated_by = actor
        row.updated_at = _utcnow()

    synced_counts = await _sync_normalized_tables(db, tenant_id, demo_state)
    await db.commit()
    await db.refresh(row)
    return {
        "ok": True,
        "tenant_id": tenant_id,
        "version": row.version,
        "synced_tables": synced_counts,
        "state": demo_state,
    }


@router.put("/state")
async def save_road_state(
    body: RoadStatePutRequest,
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    x_actor_name: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    if not isinstance(body.state, dict):
        raise HTTPException(status_code=400, detail="State obyekti düzgün deyil.")

    tenant_id = _resolve_tenant(request, x_tenant_id)
    actor = (body.updated_by or "").strip() or _resolve_actor(request, x_actor_name)
    serialized = json.dumps(body.state, ensure_ascii=False)

    row = (
        await db.execute(select(LogisticsRoadTenantState).where(LogisticsRoadTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    old_state: dict[str, Any] = {}
    if row is not None and row.state_json:
        try:
            parsed_old = json.loads(row.state_json)
            if isinstance(parsed_old, dict):
                old_state = parsed_old
        except Exception:
            old_state = {}

    # Detect any deleted items in road_state collections and archive them to the 7-day Recycle Bin!
    _ROAD_COLLECTION_LABELS = {
        "orders": "Reys (Update)",
        "vehicles": "Dartıcı (Update)",
        "trailers": "Qoşqu (Update)",
        "drivers": "Sürücü (Update)",
        "tir": "TIR Carnet",
        "permits": "DOZVOL / İcazə",
        "clients": "Logistika Müştərisi",
        "carriers": "Daşıyıcı",
        "routes": "Marşrut",
    }
    if old_state:
        from uyol_sdk.recycle_bin import archive_to_recycle_bin

        for col_key, col_label in _ROAD_COLLECTION_LABELS.items():
            old_list = old_state.get(col_key)
            new_list = body.state.get(col_key)
            if not isinstance(old_list, list) or not isinstance(new_list, list):
                continue
            new_ids = {str(x.get("id")) for x in new_list if isinstance(x, dict) and x.get("id") is not None}
            for item in old_list:
                if not isinstance(item, dict) or item.get("id") is None:
                    continue
                iid = str(item.get("id"))
                if iid not in new_ids:
                    title = (
                        item.get("num")
                        or item.get("code")
                        or item.get("plate")
                        or item.get("name")
                        or item.get("fio")
                        or item.get("title")
                        or f"{col_label} #{iid}"
                    )
                    sub = item.get("client") or item.get("route") or item.get("model") or item.get("phone") or ""
                    await archive_to_recycle_bin(
                        service_code="16-update",
                        entity_type=f"road_{col_key}",
                        entity_label=col_label,
                        entity_id=iid,
                        title=str(title),
                        subtitle=str(sub)[:240],
                        payload={"collection": col_key, "item": item},
                        request=request,
                        tenant_id=tenant_id,
                        company_id=str(item.get("company_id") or item.get("owner_company_id") or ""),
                        actor_name=actor,
                    )

    if row is None:
        row = LogisticsRoadTenantState(
            tenant_id=tenant_id,
            state_json=serialized,
            version=1,
            updated_by=actor,
            updated_at=_utcnow(),
        )
        db.add(row)
    else:
        row.state_json = serialized
        row.version = int(row.version or 0) + 1
        row.updated_by = actor
        row.updated_at = _utcnow()

    synced_counts = await _sync_normalized_tables(db, tenant_id, body.state)
    await db.commit()
    await db.refresh(row)
    return {
        "ok": True,
        "tenant_id": tenant_id,
        "version": row.version,
        "synced_tables": synced_counts,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


@router.delete("/state")
async def reset_road_state(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    row = (
        await db.execute(select(LogisticsRoadTenantState).where(LogisticsRoadTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is not None:
        await db.delete(row)
    for model_cls in (
        LogisticsRoadExpense,
        LogisticsRoadTrip,
        LogisticsRoadVehicle,
        LogisticsRoadTrailer,
        LogisticsRoadDriver,
        LogisticsRoadTirCarnet,
        LogisticsRoadPermit,
        LogisticsRoadClient,
        LogisticsRoadCarrier,
        LogisticsRoadRoute,
    ):
        await db.execute(delete(model_cls).where(model_cls.tenant_id == tenant_id))
    await db.commit()
    return {"ok": True, "tenant_id": tenant_id, "reset": True}


@router.get("/db-summary")
async def get_db_summary(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Returns real PostgreSQL row counts across all unified Logistics tables."""
    tenant_id = _resolve_tenant(request, x_tenant_id)

    async def _cnt(model_cls) -> int:
        return int(
            (await db.execute(select(func.count()).select_from(model_cls).where(model_cls.tenant_id == tenant_id))).scalar()
            or 0
        )

    return {
        "tenant_id": tenant_id,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
        "tables": {
            "logistics_road_trips": await _cnt(LogisticsRoadTrip),
            "logistics_road_vehicles": await _cnt(LogisticsRoadVehicle),
            "logistics_road_trailers": await _cnt(LogisticsRoadTrailer),
            "logistics_road_drivers": await _cnt(LogisticsRoadDriver),
            "logistics_road_tir_carnets": await _cnt(LogisticsRoadTirCarnet),
            "logistics_road_permits": await _cnt(LogisticsRoadPermit),
            "logistics_road_clients": await _cnt(LogisticsRoadClient),
            "logistics_road_carriers": await _cnt(LogisticsRoadCarrier),
            "logistics_road_routes": await _cnt(LogisticsRoadRoute),
            "logistics_road_expenses": await _cnt(LogisticsRoadExpense),
            "logistics_shipments": await _cnt(Shipment),
            "logistics_vehicles": await _cnt(Vehicle),
        },
    }


@router.get("/company-ytd-revenue")
async def get_company_ytd_revenue(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Returns current calendar year AZN revenue per `company_id` for the Smart Tax Limit Alert."""
    tenant_id = _resolve_tenant(request, x_tenant_id)
    await _ensure_tenant_seeded(db, tenant_id)
    year_prefix = str(_utcnow().year)
    rows = (
        await db.execute(select(LogisticsRoadTrip).where(LogisticsRoadTrip.tenant_id == tenant_id))
    ).scalars().all()

    by_company: dict[str, float] = {}
    for r in rows:
        ld = str(r.load_date or "")
        if ld and not ld.startswith(year_prefix):
            continue
        cid = str(r.company_id or "").strip() or "UNASSIGNED"
        cur = str(r.currency or "USD").upper()
        price_val = float(r.price or 0.0)
        if price_val <= 0:
            continue
        azn_val = float(currency_service.convert(price_val, cur, "AZN")) if cur != "AZN" else price_val
        by_company[cid] = round(by_company.get(cid, 0.0) + azn_val, 2)

    return {"year": int(year_prefix), "by_company_azn": by_company}


# ============================================================================
# SQL-BACKED READ-ONLY TABLES ENDPOINTS (Used by ERP "Məlumat Bazası")
# ============================================================================
@router.get("/tables/trips")
async def get_road_trips_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    req_company_id = get_requested_company_id(request)
    await _ensure_tenant_seeded(db, tenant_id)
    stmt = select(LogisticsRoadTrip).where(LogisticsRoadTrip.tenant_id == tenant_id)
    if req_company_id:
        stmt = stmt.where(LogisticsRoadTrip.company_id == req_company_id)
    db_rows = (
        await db.execute(
            stmt.order_by(LogisticsRoadTrip.load_date.desc(), LogisticsRoadTrip.trip_code.desc())
        )
    ).scalars().all()

    MODE_SHORT = {
        "avto": "TIR",
        "demiryol": "Qatar",
        "deniz": "Gəmi",
        "bere": "Bərə",
        "hava": "Hava",
    }

    rows = []
    for t in db_rows:
        payload = t.payload_json if isinstance(t.payload_json, dict) else {}
        legs = payload.get("legs") if isinstance(payload.get("legs"), list) else []
        if len(legs) > 1:
            chain_modes = " → ".join(MODE_SHORT.get(str(lg.get("mode") or "avto"), "TIR") for lg in legs if isinstance(lg, dict))
            transfer_info = f"{len(legs) - 1} dəyişmə ({chain_modes})"
        else:
            m_lbl = MODE_SHORT.get(str(t.transport_mode or "avto"), "TIR")
            transfer_info = f"Birbaşa ({m_lbl})"

        rows.append(
            {
                "id": t.trip_code,
                "client": t.client_name or "-",
                "route": f"{t.origin or '-'} → {t.destination or '-'}",
                "transport_chain": transfer_info,
                "stage": t.stage_label or "1. Sifariş",
                "truck": t.truck_plate or "-",
                "driver": t.driver_name or "-",
                "cargo": t.cargo_name or "-",
                "load_date": t.load_date or "-",
                "price": round(float(t.price or 0), 2),
                "costs": round(float(t.costs_total or 0), 2),
                "net_profit": round(float(t.net_profit or 0), 2),
                "currency": t.currency or "USD",
            }
        )
    return {"read_only": True, "source": "postgresql", "total": len(rows), "rows": rows}


@router.get("/tables/fleet")
async def get_road_fleet_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    await _ensure_tenant_seeded(db, tenant_id)
    vehs = (
        await db.execute(select(LogisticsRoadVehicle).where(LogisticsRoadVehicle.tenant_id == tenant_id))
    ).scalars().all()
    trls = (
        await db.execute(select(LogisticsRoadTrailer).where(LogisticsRoadTrailer.tenant_id == tenant_id))
    ).scalars().all()
    drvs = (
        await db.execute(select(LogisticsRoadDriver).where(LogisticsRoadDriver.tenant_id == tenant_id))
    ).scalars().all()

    rows: list[dict[str, Any]] = []
    for v in vehs:
        rows.append(
            {
                "id": v.plate_number,
                "type": "Dartıcı",
                "plate": v.plate_number,
                "ownership": OWNERSHIP_LABELS.get(v.ownership_kind, v.ownership_kind or "Öz"),
                "brand_model": v.brand_model or "-",
                "driver": v.default_driver or "-",
                "trailer": v.attached_trailer or "-",
                "status": "Aktiv" if v.is_active else "Passiv",
            }
        )
    for tr in trls:
        rows.append(
            {
                "id": tr.plate_number,
                "type": "Qoşqu",
                "plate": tr.plate_number,
                "ownership": tr.trailer_type or "Tent",
                "brand_model": f"{tr.capacity_tons:g} t · {tr.volume_cbm:g} m³",
                "driver": "-",
                "trailer": tr.assigned_truck or "-",
                "status": "Aktiv" if tr.is_active else "Passiv",
            }
        )
    for d in drvs:
        rows.append(
            {
                "id": d.id,
                "type": d.position or "Sürücü",
                "plate": d.full_name,
                "ownership": d.employer_label or "Öz əməkdaşımız",
                "brand_model": d.phone or "-",
                "driver": d.license_cat or "CE",
                "trailer": d.license_expiry or "-",
                "status": "Aktiv" if d.is_active else "Passiv",
            }
        )
    return {"read_only": True, "source": "postgresql", "total": len(rows), "rows": rows}


@router.get("/tables/tir")
async def get_road_tir_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    await _ensure_tenant_seeded(db, tenant_id)
    carnets = (
        await db.execute(
            select(LogisticsRoadTirCarnet)
            .where(LogisticsRoadTirCarnet.tenant_id == tenant_id)
            .order_by(LogisticsRoadTirCarnet.valid_until.asc())
        )
    ).scalars().all()
    rows = [
        {
            "id": c.carnet_no,
            "number": c.carnet_no,
            "sheets": f"{c.pages_count} vərəq ({max(0, c.pages_count - c.pages_used)} boş)",
            "trip_id": c.trip_code or "-",
            "truck": c.truck_plate or "-",
            "driver": c.driver_name or "-",
            "valid_until": c.valid_until or "-",
            "status": TIR_STATUS_LABELS.get(c.status, c.status or "Anbarda"),
        }
        for c in carnets
    ]
    return {"read_only": True, "source": "postgresql", "total": len(rows), "rows": rows}


@router.get("/tables/permits")
async def get_road_permits_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    await _ensure_tenant_seeded(db, tenant_id)
    perms = (
        await db.execute(
            select(LogisticsRoadPermit)
            .where(LogisticsRoadPermit.tenant_id == tenant_id)
            .order_by(LogisticsRoadPermit.country_code.asc(), LogisticsRoadPermit.permit_no.asc())
        )
    ).scalars().all()
    rows = [
        {
            "id": p.id,
            "country_code": p.country_code or "-",
            "permit_type": p.permit_type or "-",
            "permit_no": p.permit_no or "-",
            "valid_until": p.valid_until or "-",
            "status": PERMIT_STATUS_LABELS.get(p.status, p.status or "Anbarda"),
            "trip_code": p.trip_code or "-",
            "truck_plate": p.truck_plate or "-",
        }
        for p in perms
    ]
    return {"read_only": True, "source": "postgresql", "total": len(rows), "rows": rows}


@router.get("/tables/routes")
async def get_road_routes_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    await _ensure_tenant_seeded(db, tenant_id)
    routes = (
        await db.execute(select(LogisticsRoadRoute).where(LogisticsRoadRoute.tenant_id == tenant_id))
    ).scalars().all()
    rates = (
        await db.execute(select(CarrierRate).where(CarrierRate.tenant_id == tenant_id))
    ).scalars().all()

    rows: list[dict[str, Any]] = []
    for r in routes:
        rows.append(
            {
                "id": r.id,
                "source": "Marşrut Soraqçası",
                "route": f"{r.origin} → {r.destination}",
                "distance_km": r.distance_km,
                "est_days": r.est_days,
                "border_crossings": r.border_crossings,
                "tolls_ferry_usd": round(float(r.tolls_usd or 0) + float(r.ferry_usd or 0), 2),
                "driver_pay_usd": round(float(r.driver_pay_usd or 0), 2),
                "carrier_rate": "-",
            }
        )
    for rt in rates:
        rows.append(
            {
                "id": rt.id,
                "source": f"Tarif ({rt.carrier_name})",
                "route": f"{rt.origin} → {rt.destination}",
                "distance_km": "-",
                "est_days": rt.transit_days,
                "border_crossings": "-",
                "tolls_ferry_usd": round(float(rt.surcharges or 0), 2),
                "driver_pay_usd": "-",
                "carrier_rate": f"{rt.buy_rate:g} {rt.currency}",
            }
        )
    return {"read_only": True, "source": "postgresql", "total": len(rows), "rows": rows}


@router.get("/tables/expenses")
async def get_road_expenses_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Unified expenses table combining Road per-trip expenses and Global Logistics expenses."""
    tenant_id = _resolve_tenant(request, x_tenant_id)
    await _ensure_tenant_seeded(db, tenant_id)
    road_exps = (
        await db.execute(select(LogisticsRoadExpense).where(LogisticsRoadExpense.tenant_id == tenant_id))
    ).scalars().all()
    global_exps = (
        await db.execute(select(ShipmentExpense).where(ShipmentExpense.tenant_id == tenant_id))
    ).scalars().all()

    rows: list[dict[str, Any]] = []
    for e in road_exps:
        rows.append(
            {
                "id": e.id,
                "shipment_code": e.trip_code or "-",
                "category": e.category or "Reys xərci",
                "description": e.description or "-",
                "amount": round(float(e.amount or 0), 2),
                "currency": e.currency or "USD",
                "billable_to_customer": "Reys içi",
                "expense_date": e.expense_date or "-",
            }
        )
    for g in global_exps:
        rows.append(
            {
                "id": g.id,
                "shipment_code": g.shipment_code or "-",
                "category": g.category or "-",
                "description": g.reason or "-",
                "amount": round(float(g.amount or 0), 2),
                "currency": g.currency or "AZN",
                "billable_to_customer": "Bəli" if g.billable_to_customer else "Xeyr",
                "expense_date": g.expense_date or "-",
            }
        )
    return {"read_only": True, "source": "postgresql", "total": len(rows), "rows": rows}

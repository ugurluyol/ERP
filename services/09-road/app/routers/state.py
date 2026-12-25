from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.models import RoadDriver, RoadTenantState, RoadTirCarnet, RoadTrip, RoadVehicle

router = APIRouter(prefix="/api/v1/road", tags=["Road: State & Read-Only Tables"])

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


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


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
    return "U YOL İstifadəçisi"


class RoadStatePutRequest(BaseModel):
    state: dict[str, Any]
    updated_by: Optional[str] = None


async def _load_state_dict(db: AsyncSession, tenant_id: str) -> dict[str, Any] | None:
    row = (
        await db.execute(select(RoadTenantState).where(RoadTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is None or not row.state_json:
        return None
    try:
        parsed = json.loads(row.state_json)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


@router.get("/state")
async def get_road_state(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    row = (
        await db.execute(select(RoadTenantState).where(RoadTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is None or not row.state_json:
        return {
            "exists": False,
            "tenant_id": tenant_id,
            "state": None,
            "version": 0,
            "updated_by": None,
            "updated_at": None,
        }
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
        await db.execute(select(RoadTenantState).where(RoadTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is None:
        row = RoadTenantState(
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

    await db.commit()
    await db.refresh(row)
    return {
        "ok": True,
        "tenant_id": tenant_id,
        "version": row.version,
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
        await db.execute(select(RoadTenantState).where(RoadTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is not None:
        await db.delete(row)
        await db.commit()
    return {"ok": True, "tenant_id": tenant_id, "reset": True}


# ============================================================================
# READ-ONLY TABLES ENDPOINTS (Used by ERP "Cədvəllər" section)
# ============================================================================
@router.get("/tables/trips")
async def get_road_trips_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    state = await _load_state_dict(db, tenant_id)
    rows: list[dict[str, Any]] = []

    if state and isinstance(state.get("trips"), list):
        for t in state["trips"]:
            if not isinstance(t, dict):
                continue
            tl = t.get("tl") if isinstance(t.get("tl"), list) else []
            done_idx = sum(1 for item in tl if isinstance(item, dict) and item.get("done"))
            stage_label = STAGE_LABELS[min(done_idx, len(STAGE_LABELS) - 1)]
            vehs = t.get("veh") if isinstance(t.get("veh"), list) else []
            truck_str = ", ".join(str(v.get("truck") or "") for v in vehs if isinstance(v, dict) and v.get("truck"))
            driver_str = ", ".join(str(v.get("driver") or "") for v in vehs if isinstance(v, dict) and v.get("driver"))
            price = float(t.get("price") or 0)
            exp_list = t.get("exp") if isinstance(t.get("exp"), list) else []
            costs = sum(float(e.get("amt") or e.get("amount") or 0) for e in exp_list if isinstance(e, dict))
            rows.append(
                {
                    "id": str(t.get("id") or ""),
                    "client": str(t.get("client") or "-"),
                    "route": f"{t.get('from') or '-'} → {t.get('to') or '-'}",
                    "stage": stage_label,
                    "truck": truck_str or "-",
                    "driver": driver_str or "-",
                    "cargo": str((t.get("cargo") or {}).get("name") or (t.get("cargo") or {}).get("type") or "-"),
                    "load_date": str(t.get("load") or "-"),
                    "price": round(price, 2),
                    "costs": round(costs, 2),
                    "net_profit": round(price - costs, 2),
                    "currency": str(t.get("cur") or "USD"),
                }
            )
    else:
        legacy = (await db.execute(select(RoadTrip).where(RoadTrip.tenant_id == tenant_id))).scalars().all()
        for t in legacy:
            stage_idx = int(getattr(t, "current_stage", 0) or 0)
            rows.append(
                {
                    "id": t.trip_code or t.id,
                    "client": t.client_name or "-",
                    "route": f"{t.origin or '-'} → {t.destination or '-'}",
                    "stage": STAGE_LABELS[min(max(stage_idx, 0), len(STAGE_LABELS) - 1)],
                    "truck": t.truck_plate or "-",
                    "driver": t.driver_name or "-",
                    "cargo": t.cargo_name or "-",
                    "load_date": t.load_date or "-",
                    "price": 0.0,
                    "costs": 0.0,
                    "net_profit": 0.0,
                    "currency": "USD",
                }
            )

    return {"read_only": True, "total": len(rows), "rows": rows}


@router.get("/tables/fleet")
async def get_road_fleet_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    state = await _load_state_dict(db, tenant_id)
    rows: list[dict[str, Any]] = []

    if state and isinstance(state.get("trucks"), list):
        for v in state["trucks"]:
            if not isinstance(v, dict):
                continue
            rows.append(
                {
                    "id": str(v.get("id") or v.get("no") or ""),
                    "type": "Dartıcı",
                    "plate": str(v.get("no") or v.get("plate") or "-"),
                    "ownership": str(v.get("own") or v.get("kind") or "Öz"),
                    "brand_model": str(v.get("brand") or v.get("model") or "-"),
                    "driver": str(v.get("driver") or "-"),
                    "trailer": str(v.get("trailer") or "-"),
                    "status": "Aktiv" if v.get("active", True) else "Passiv",
                }
            )
        for tr in state.get("trailers") or []:
            if not isinstance(tr, dict):
                continue
            rows.append(
                {
                    "id": str(tr.get("id") or tr.get("no") or ""),
                    "type": "Qoşqu",
                    "plate": str(tr.get("no") or tr.get("plate") or "-"),
                    "ownership": str(tr.get("own") or "Öz"),
                    "brand_model": str(tr.get("type") or tr.get("kind") or "Tent"),
                    "driver": "-",
                    "trailer": str(tr.get("truck") or "-"),
                    "status": "Aktiv" if tr.get("active", True) else "Passiv",
                }
            )
        for d in state.get("drivers") or []:
            if not isinstance(d, dict):
                continue
            rows.append(
                {
                    "id": str(d.get("id") or d.get("name") or ""),
                    "type": "Sürücü",
                    "plate": str(d.get("truck") or "-"),
                    "ownership": str(d.get("carrier") or "Öz ştat"),
                    "brand_model": str(d.get("phone") or "-"),
                    "driver": str(d.get("name") or "-"),
                    "trailer": "-",
                    "status": "Aktiv" if d.get("active", True) else "Passiv",
                }
            )
    else:
        vehs = (await db.execute(select(RoadVehicle).where(RoadVehicle.tenant_id == tenant_id))).scalars().all()
        for v in vehs:
            rows.append(
                {
                    "id": v.id,
                    "type": "Dartıcı",
                    "plate": v.plate_number,
                    "ownership": v.ownership_kind,
                    "brand_model": f"{v.brand} {v.model}".strip() or "-",
                    "driver": v.default_driver_name or "-",
                    "trailer": v.attached_trailer_plate or "-",
                    "status": "Aktiv" if v.is_active else "Passiv",
                }
            )
        drvs = (await db.execute(select(RoadDriver).where(RoadDriver.tenant_id == tenant_id))).scalars().all()
        for d in drvs:
            rows.append(
                {
                    "id": d.id,
                    "type": "Sürücü",
                    "plate": d.default_truck_plate or "-",
                    "ownership": d.employer_label or "Öz ştat",
                    "brand_model": d.phone or "-",
                    "driver": d.full_name,
                    "trailer": "-",
                    "status": "Aktiv" if d.is_active else "Passiv",
                }
            )

    return {"read_only": True, "total": len(rows), "rows": rows}


@router.get("/tables/tir")
async def get_road_tir_table(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    state = await _load_state_dict(db, tenant_id)
    rows: list[dict[str, Any]] = []

    if state and isinstance(state.get("tir"), list):
        for item in state["tir"]:
            if not isinstance(item, dict):
                continue
            rows.append(
                {
                    "id": str(item.get("id") or item.get("no") or ""),
                    "number": str(item.get("no") or item.get("number") or "-"),
                    "sheets": int(item.get("sheets") or item.get("pages") or 14),
                    "trip_id": str(item.get("trip") or item.get("tripId") or "-"),
                    "truck": str(item.get("truck") or "-"),
                    "driver": str(item.get("driver") or "-"),
                    "valid_until": str(item.get("exp") or item.get("validUntil") or "-"),
                    "status": str(item.get("st") or item.get("status") or "Aktiv"),
                }
            )
    else:
        carnets = (await db.execute(select(RoadTirCarnet).where(RoadTirCarnet.tenant_id == tenant_id))).scalars().all()
        for c in carnets:
            rows.append(
                {
                    "id": c.id,
                    "number": c.carnet_no,
                    "sheets": c.pages_count,
                    "trip_id": c.trip_code or "-",
                    "truck": c.truck_plate or "-",
                    "driver": c.driver_name or "-",
                    "valid_until": c.valid_until or "-",
                    "status": c.status,
                }
            )

    return {"read_only": True, "total": len(rows), "rows": rows}

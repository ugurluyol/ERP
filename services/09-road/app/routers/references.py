from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import RoadCargoPreset, RoadNormSettings, RoadPartyRef, RoadRouteRef
from app.schemas import (
    CargoPresetCreateRequest,
    NormSettingsUpdateRequest,
    PartyRefCreateRequest,
    PartyRefUpdateRequest,
    RouteRefCreateRequest,
)
from app.services.serializers import (
    record_audit,
    resolve_actor,
    resolve_tenant,
    serialize_cargo_preset,
    serialize_party,
    serialize_route,
)

router = APIRouter(prefix="/api/v1/road/references", tags=["Road Soraqçalar"])


@router.get("")
async def get_all_references(request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    routes = (await db.execute(select(RoadRouteRef).where(RoadRouteRef.tenant_id == tid))).scalars().all()
    parties = (await db.execute(select(RoadPartyRef).where(RoadPartyRef.tenant_id == tid))).scalars().all()
    cargos = (await db.execute(select(RoadCargoPreset).where(RoadCargoPreset.tenant_id == tid))).scalars().all()
    norm = await db.get(RoadNormSettings, tid)
    if not norm:
        norm = RoadNormSettings(tenant_id=tid)
        db.add(norm)
        await db.commit()
        await db.refresh(norm)

    return {
        "routes": [serialize_route(r) for r in routes],
        "clients": [serialize_party(p) for p in parties if p.party_type == "client"],
        "carriers": [serialize_party(p) for p in parties if p.party_type == "carrier"],
        "cargo_presets": [serialize_cargo_preset(c) for c in cargos],
        "norms": {
            "doc_strict_mode": norm.doc_strict_mode,
            "doc_warning_days": norm.doc_warning_days,
            "return_load_alert_stage": norm.return_load_alert_stage,
            "telegram_bot_username": norm.telegram_bot_username,
        },
    }


@router.post("/routes")
async def create_route(payload: RouteRefCreateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    r = RoadRouteRef(tenant_id=tid, **payload.model_dump())
    db.add(r)
    await record_audit(db, tid, actor, "CREATE", "route", f"{r.origin}->{r.destination}", f"Marşrut əlavə edildi: {r.origin} → {r.destination}")
    await db.commit()
    await db.refresh(r)
    return {"route": serialize_route(r)}


@router.delete("/routes/{route_id}")
async def delete_route(route_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    r = (await db.execute(select(RoadRouteRef).where(RoadRouteRef.tenant_id == tid, RoadRouteRef.id == route_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Marşrut tapılmadı")
    await db.delete(r)
    await db.commit()
    return {"deleted": True}


@router.post("/parties")
async def create_party(payload: PartyRefCreateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    p = RoadPartyRef(tenant_id=tid, **payload.model_dump())
    db.add(p)
    await record_audit(db, tid, actor, "CREATE", payload.party_type, p.name, f"{'Müştəri' if payload.party_type == 'client' else 'Daşıyıcı'} əlavə edildi: {p.name}")
    await db.commit()
    await db.refresh(p)
    return {"party": serialize_party(p)}


@router.patch("/parties/{party_id}")
async def update_party(party_id: str, payload: PartyRefUpdateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    p = (await db.execute(select(RoadPartyRef).where(RoadPartyRef.tenant_id == tid, RoadPartyRef.id == party_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(status_code=404, detail="Qeyd tapılmadı")
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(p, k, v)
    await db.commit()
    await db.refresh(p)
    return {"party": serialize_party(p)}


@router.post("/cargo-presets")
async def create_cargo_preset(payload: CargoPresetCreateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    c = RoadCargoPreset(tenant_id=tid, **payload.model_dump())
    db.add(c)
    await db.commit()
    await db.refresh(c)
    return {"cargo_preset": serialize_cargo_preset(c)}


@router.patch("/norms")
async def update_norms(payload: NormSettingsUpdateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    norm = await db.get(RoadNormSettings, tid)
    if not norm:
        norm = RoadNormSettings(tenant_id=tid)
        db.add(norm)
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(norm, k, v)
    await record_audit(db, tid, actor, "SETTINGS", "norms", tid, "Operativ normativlər yeniləndi")
    await db.commit()
    await db.refresh(norm)
    return {
        "norms": {
            "doc_strict_mode": norm.doc_strict_mode,
            "doc_warning_days": norm.doc_warning_days,
            "return_load_alert_stage": norm.return_load_alert_stage,
            "telegram_bot_username": norm.telegram_bot_username,
        }
    }

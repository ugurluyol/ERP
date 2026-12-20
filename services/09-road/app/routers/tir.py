from __future__ import annotations

from copy import deepcopy

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import RoadTirCarnet
from app.schemas import TirCarnetActionRequest, TirCarnetCreateRequest
from app.services.serializers import (
    push_undo_snapshot,
    record_audit,
    resolve_actor,
    resolve_tenant,
    serialize_tir,
)
from app.services.workflow_engine import TIR_STATUSES, today_iso

router = APIRouter(prefix="/api/v1/road/tir-carnets", tags=["Road TIR Carnet"])


@router.get("")
async def list_tir_carnets(
    request: Request,
    status: str = Query("all"),
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    rows = (
        await db.execute(
            select(RoadTirCarnet).where(RoadTirCarnet.tenant_id == tid).order_by(desc(RoadTirCarnet.created_at))
        )
    ).scalars().all()
    all_items = [serialize_tir(c) for c in rows]
    counts = {k: sum(1 for x in all_items if x["status"] == k) for k in TIR_STATUSES}
    filtered = all_items if status == "all" else [x for x in all_items if x["status"] == status]
    return {"counts": counts, "total": len(filtered), "carnets": filtered}


@router.post("")
async def create_tir_carnet(
    payload: TirCarnetCreateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    no = payload.carnet_no.strip().upper()
    exists = (
        await db.execute(select(RoadTirCarnet).where(RoadTirCarnet.tenant_id == tid, RoadTirCarnet.carnet_no == no))
    ).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=409, detail=f"TIR Carnet № {no} artıq qeydiyyatdadır")

    init_status = "sur" if payload.driver_name.strip() else "anbar"
    c = RoadTirCarnet(
        tenant_id=tid,
        carnet_no=no,
        pages_count=payload.pages_count,
        valid_until=payload.valid_until,
        status=init_status,
        driver_name=payload.driver_name.strip(),
        truck_plate=payload.truck_plate.strip().upper(),
        notes=payload.notes,
        history=[
            {
                "date": today_iso(),
                "action": "Qeydiyyata alındı" + (f" (Sürücü: {payload.driver_name})" if payload.driver_name else " (Anbar)"),
                "driver": payload.driver_name.strip(),
                "truck": payload.truck_plate.strip().upper(),
                "trip": "",
                "note": payload.notes,
                "actor": actor,
            }
        ],
    )
    db.add(c)
    await record_audit(db, tid, actor, "CREATE", "tir", no, f"Yeni TIR Carnet: {no} ({payload.pages_count} vərəq)")
    await db.commit()
    await db.refresh(c)
    return {"carnet": serialize_tir(c)}


@router.post("/{carnet_id}/action")
async def perform_tir_action(
    carnet_id: str,
    payload: TirCarnetActionRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    c = (
        await db.execute(select(RoadTirCarnet).where(RoadTirCarnet.tenant_id == tid, RoadTirCarnet.id == carnet_id))
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="TIR Carnet tapılmadı")

    prev = {
        "status": c.status,
        "driver_name": c.driver_name,
        "truck_plate": c.truck_plate,
        "trip_code": c.trip_code,
        "lost_note": c.lost_note,
        "history": deepcopy(c.history or []),
    }

    act = payload.action
    hist = deepcopy(c.history or [])
    label = ""

    if act == "give":
        if not payload.driver_name.strip():
            raise HTTPException(status_code=400, detail="Sürücü seçilməlidir")
        c.status = "sur"
        c.driver_name = payload.driver_name.strip()
        c.truck_plate = payload.truck_plate.strip().upper() or c.truck_plate
        label = f"Sürücüyə verildi: {c.driver_name}"
    elif act == "move":
        if not payload.driver_name.strip():
            raise HTTPException(status_code=400, detail="Yeni sürücü seçilməlidir")
        old_d = c.driver_name
        c.status = "sur"
        c.driver_name = payload.driver_name.strip()
        if payload.truck_plate.strip():
            c.truck_plate = payload.truck_plate.strip().upper()
        label = f"Başqa sürücüyə keçirildi: {old_d} → {c.driver_name}" + (f" ({payload.reason})" if payload.reason else "")
    elif act == "attach_trip":
        c.status = "reys"
        c.trip_code = payload.trip_code.strip()
        if payload.driver_name.strip():
            c.driver_name = payload.driver_name.strip()
        if payload.truck_plate.strip():
            c.truck_plate = payload.truck_plate.strip().upper()
        label = f"Reysə bağlandı: {c.trip_code}"
    elif act == "office":
        c.status = "anbar"
        c.driver_name = ""
        c.truck_plate = ""
        c.trip_code = ""
        label = "Ofis anbarına qaytarıldı (istifadə olunmayıb)"
    elif act == "back":
        c.status = "qay"
        label = f"Reys bitdi — sürücüdən ({c.driver_name or '—'}) geri alındı"
    elif act == "done":
        c.status = "done"
        label = "ABADA-ya təhvil verildi (bağlandı)"
    elif act == "lost":
        c.status = "itib"
        c.lost_note = payload.note.strip() or "İtki qeydə alındı — ABADA və gömrüyə bildiriş göndərilməlidir."
        label = "İTİB! ABADA və gömrüyə bildiriş tələb olunur"
    else:
        raise HTTPException(status_code=400, detail=f"Naməlum TIR əməliyyatı: {act}")

    hist.append(
        {
            "date": today_iso(),
            "action": label,
            "driver": c.driver_name,
            "truck": c.truck_plate,
            "trip": c.trip_code,
            "note": payload.note or payload.reason,
            "actor": actor,
        }
    )
    c.history = hist

    await push_undo_snapshot(db, tid, f"TIR № {c.carnet_no}: {label}", "tir", c.id, prev)
    await record_audit(db, tid, actor, f"TIR_{act.upper()}", "tir", c.carnet_no, label)
    await db.commit()
    await db.refresh(c)
    return {"carnet": serialize_tir(c)}

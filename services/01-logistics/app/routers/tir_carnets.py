from __future__ import annotations

from copy import deepcopy
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.models import LogisticsTirCarnet

router = APIRouter(prefix="/api/v1/logistics/tir-carnets", tags=["Logistics TIR Carnet"])

TIR_STATUSES = {
    "anbar": ("Anbarda", "neutral"),
    "sur": ("Sürücüdə", "accent"),
    "reys": ("Reysdə", "ok"),
    "qay": ("Ofisə qaytarılıb", "warn"),
    "done": ("ABADA-ya təhvil verilib", "ok"),
    "itib": ("İtib — ABADA!", "danger"),
}


class TirCreateIn(BaseModel):
    carnet_no: str
    pages_count: int = 14
    valid_until: str
    driver_name: str = ""
    vehicle_plate: str = ""
    shipment_code: str = ""
    notes: str = ""


class TirActionIn(BaseModel):
    action: str  # give | move | attach_shipment | office | back | done | lost
    driver_name: str = ""
    vehicle_plate: str = ""
    shipment_code: str = ""
    reason: str = ""
    note: str = ""


def _days_left(valid_until: str) -> int | None:
    try:
        return (date.fromisoformat(valid_until[:10]) - date.today()).days
    except Exception:
        return None


def _serialize(c: LogisticsTirCarnet) -> dict:
    lbl, tone = TIR_STATUSES.get(c.status, (c.status, "neutral"))
    return {
        "id": c.id,
        "carnet_no": c.carnet_no,
        "pages_count": c.pages_count,
        "valid_until": c.valid_until,
        "days_left": _days_left(c.valid_until),
        "status": c.status,
        "status_label": lbl,
        "status_tone": tone,
        "driver_name": c.driver_name,
        "vehicle_plate": c.vehicle_plate,
        "shipment_code": c.shipment_code,
        "lost_note": c.lost_note,
        "notes": c.notes,
        "history": c.history or [],
        "custom_fields": c.custom_fields or {},
        "created_at": c.created_at.isoformat() if c.created_at else "",
    }


@router.get("")
async def list_tir_carnets(status: str = Query("all"), db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(LogisticsTirCarnet)
            .where(LogisticsTirCarnet.tenant_id == tid)
            .order_by(desc(LogisticsTirCarnet.created_at))
        )
    ).scalars().all()
    items = [_serialize(r) for r in rows]
    counts = {k: sum(1 for x in items if x["status"] == k) for k in TIR_STATUSES}
    filtered = items if status == "all" else [x for x in items if x["status"] == status]
    return {"counts": counts, "total": len(filtered), "carnets": filtered}


@router.post("")
async def create_tir_carnet(payload: TirCreateIn, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    no = payload.carnet_no.strip().upper()
    exists = (
        await db.execute(
            select(LogisticsTirCarnet).where(
                LogisticsTirCarnet.tenant_id == tid, LogisticsTirCarnet.carnet_no == no
            )
        )
    ).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=409, detail=f"TIR Carnet № {no} artıq qeydiyyatdadır")

    init_status = "reys" if payload.shipment_code.strip() else ("sur" if payload.driver_name.strip() else "anbar")
    c = LogisticsTirCarnet(
        tenant_id=tid,
        carnet_no=no,
        pages_count=payload.pages_count,
        valid_until=payload.valid_until,
        status=init_status,
        driver_name=payload.driver_name.strip(),
        vehicle_plate=payload.vehicle_plate.strip().upper(),
        shipment_code=payload.shipment_code.strip().upper(),
        notes=payload.notes,
        history=[
            {
                "date": date.today().isoformat(),
                "action": "Qeydiyyata alındı",
                "driver": payload.driver_name.strip(),
                "vehicle": payload.vehicle_plate.strip().upper(),
                "shipment": payload.shipment_code.strip().upper(),
                "note": payload.notes,
            }
        ],
    )
    db.add(c)
    await db.commit()
    await db.refresh(c)
    return {"carnet": _serialize(c)}


@router.post("/{carnet_id}/action")
async def tir_action(carnet_id: str, payload: TirActionIn, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    c = (
        await db.execute(
            select(LogisticsTirCarnet).where(
                LogisticsTirCarnet.tenant_id == tid, LogisticsTirCarnet.id == carnet_id
            )
        )
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="TIR Carnet tapılmadı")

    act = payload.action
    hist = deepcopy(c.history or [])
    if act == "give":
        if not payload.driver_name.strip():
            raise HTTPException(status_code=400, detail="Sürücü adı qeyd edilməlidir")
        c.status = "sur"
        c.driver_name = payload.driver_name.strip()
        if payload.vehicle_plate.strip():
            c.vehicle_plate = payload.vehicle_plate.strip().upper()
        lbl = f"Sürücüyə verildi: {c.driver_name}"
    elif act == "move":
        if not payload.driver_name.strip():
            raise HTTPException(status_code=400, detail="Yeni sürücü adı qeyd edilməlidir")
        old_d = c.driver_name
        c.status = "sur"
        c.driver_name = payload.driver_name.strip()
        if payload.vehicle_plate.strip():
            c.vehicle_plate = payload.vehicle_plate.strip().upper()
        lbl = f"Başqa sürücüyə keçirildi: {old_d} → {c.driver_name}"
    elif act == "attach_shipment":
        c.status = "reys"
        c.shipment_code = payload.shipment_code.strip().upper()
        if payload.driver_name.strip():
            c.driver_name = payload.driver_name.strip()
        if payload.vehicle_plate.strip():
            c.vehicle_plate = payload.vehicle_plate.strip().upper()
        lbl = f"Daşımaya bağlandı: {c.shipment_code}"
    elif act == "office":
        c.status = "anbar"
        c.driver_name = ""
        c.vehicle_plate = ""
        c.shipment_code = ""
        lbl = "Ofis anbarına qaytarıldı"
    elif act == "back":
        c.status = "qay"
        lbl = f"Sürücüdən geri alındı ({c.driver_name or '—'})"
    elif act == "done":
        c.status = "done"
        lbl = "ABADA-ya təhvil verildi"
    elif act == "lost":
        c.status = "itib"
        c.lost_note = payload.note.strip() or "İtki qeydə alındı — ABADA və gömrüyə yazılı bildiriş göndərin."
        lbl = "İTİB! ABADA və gömrüyə təcili bildiriş"
    else:
        raise HTTPException(status_code=400, detail=f"Naməlum əməliyyat: {act}")

    hist.append(
        {
            "date": date.today().isoformat(),
            "action": lbl,
            "driver": c.driver_name,
            "vehicle": c.vehicle_plate,
            "shipment": c.shipment_code,
            "note": payload.note or payload.reason,
        }
    )
    c.history = hist
    await db.commit()
    await db.refresh(c)
    return {"carnet": _serialize(c)}

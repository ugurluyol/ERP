from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, to_decimal
from app.models import CommercialContract, CustomsDeclaration, LegalDamageProtocol

router = APIRouter(prefix="/api/v1/legal", tags=["Legal Damage Protocols, 3-Step Signing & Brokerage Income"])

DAMAGE_TYPE_LABELS = {
    "mex": "Mexaniki / Mechanical",
    "nem": "Nəmlənmə / Wetting",
    "oks": "Oksidləşmə / Oxidation",
    "qab": "Qablaşdırma / Packaging",
    "cat": "Çatışmazlıq / Shortage",
}


class DamageItemIn(BaseModel):
    pkg: str = ""
    desc: str = ""
    kg: float = 0.0


class DamageProtocolCreateIn(BaseModel):
    shipment_code: str = ""
    contract_ref: str = ""
    cmr_number: str = ""
    vehicle_plate: str = ""
    driver_name: str = ""
    receiver_company: str = ""
    incident_date: str = ""
    incident_time: str = ""
    location: str = ""
    seal_number: str = ""
    seal_status: str = "tam"
    tent_status: str = "qaydasında"
    actual_pcs: int = 0
    actual_kg: float = 0.0
    damage_types: list[str] = Field(default_factory=list)
    damaged_items: list[DamageItemIn] = Field(default_factory=list)
    notes: str = ""


class ContractSignStepIn(BaseModel):
    step: str  # prepared | downloaded | uploaded
    our_role: str | None = None  # İcraçı | Sifarişçi


class BrokerageIncomeUpdateIn(BaseModel):
    is_standalone_brokerage: bool = True
    service_fee_azn: float = 0.0
    service_cost_azn: float = 0.0


def _serialize_protocol(p: LegalDamageProtocol) -> dict[str, Any]:
    return {
        "id": p.id,
        "protocol_number": p.protocol_number,
        "shipment_code": p.shipment_code,
        "contract_ref": p.contract_ref,
        "cmr_number": p.cmr_number,
        "vehicle_plate": p.vehicle_plate,
        "driver_name": p.driver_name,
        "receiver_company": p.receiver_company,
        "incident_date": p.incident_date,
        "incident_time": p.incident_time,
        "location": p.location,
        "seal_number": p.seal_number,
        "seal_status": p.seal_status,
        "tent_status": p.tent_status,
        "actual_pcs": p.actual_pcs,
        "actual_kg": float(p.actual_kg or ZERO),
        "damage_types": p.damage_types or [],
        "damage_type_labels": [DAMAGE_TYPE_LABELS.get(k, k) for k in (p.damage_types or [])],
        "damaged_items": p.damaged_items or [],
        "total_damaged_kg": float(p.total_damaged_kg or ZERO),
        "notes": p.notes,
        "created_at": p.created_at.isoformat() if p.created_at else "",
    }


@router.get("/damage-protocols")
async def list_damage_protocols(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(LegalDamageProtocol)
            .where(LegalDamageProtocol.tenant_id == tid)
            .order_by(desc(LegalDamageProtocol.created_at))
        )
    ).scalars().all()
    return {"damage_type_catalog": DAMAGE_TYPE_LABELS, "protocols": [_serialize_protocol(r) for r in rows]}


@router.post("/damage-protocols")
async def create_damage_protocol(payload: DamageProtocolCreateIn, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    cnt = (
        await db.execute(select(func.count(LegalDamageProtocol.id)).where(LegalDamageProtocol.tenant_id == tid))
    ).scalar_one()
    proto_no = f"ZA-{date.today().year}-{int(cnt) + 1:03d}"
    items = [it.model_dump() for it in payload.damaged_items]
    total_kg = sum((to_decimal(it.get("kg", 0)) for it in items), ZERO)

    p = LegalDamageProtocol(
        tenant_id=tid,
        protocol_number=proto_no,
        shipment_code=payload.shipment_code,
        contract_ref=payload.contract_ref,
        cmr_number=payload.cmr_number,
        vehicle_plate=payload.vehicle_plate,
        driver_name=payload.driver_name,
        receiver_company=payload.receiver_company,
        incident_date=payload.incident_date or date.today().isoformat(),
        incident_time=payload.incident_time or datetime.now().strftime("%H:%M"),
        location=payload.location,
        seal_number=payload.seal_number,
        seal_status=payload.seal_status,
        tent_status=payload.tent_status,
        actual_pcs=payload.actual_pcs,
        actual_kg=to_decimal(payload.actual_kg),
        damage_types=payload.damage_types,
        damaged_items=items,
        total_damaged_kg=total_kg,
        notes=payload.notes,
    )
    db.add(p)
    await db.commit()
    await db.refresh(p)
    return {"protocol": _serialize_protocol(p)}


@router.get("/contracts-signing")
async def list_contracts_signing_tracker(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(CommercialContract)
            .where(CommercialContract.tenant_id == tid)
            .order_by(desc(CommercialContract.created_at))
        )
    ).scalars().all()
    return {
        "contracts": [
            {
                "id": c.id,
                "contract_number": c.contract_number,
                "contract_type": c.contract_type,
                "counterparty_name": c.counterparty_name,
                "our_role": c.our_role or "İcraçı",
                "sign_prepared_at": c.sign_prepared_at or "",
                "sign_downloaded_at": c.sign_downloaded_at or "",
                "sign_uploaded_at": c.sign_uploaded_at or "",
                "esign_status": c.esign_status,
                "status": c.status,
            }
            for c in rows
        ]
    }


@router.post("/contracts/{contract_id}/sign-step")
async def advance_contract_sign_step(contract_id: str, payload: ContractSignStepIn, db: AsyncSession = Depends(get_db)):
    """3-step contract signing tracker: Hazırlandı -> Endirildi -> İmzalandı, yükləndi."""
    tid = config.default_tenant_id
    c = (
        await db.execute(
            select(CommercialContract).where(CommercialContract.tenant_id == tid, CommercialContract.id == contract_id)
        )
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Müqavilə tapılmadı")

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")
    if payload.our_role in ("İcraçı", "Sifarişçi"):
        c.our_role = payload.our_role
    if payload.step == "prepared":
        c.sign_prepared_at = now_iso
    elif payload.step == "downloaded":
        if not c.sign_prepared_at:
            c.sign_prepared_at = now_iso
        c.sign_downloaded_at = now_iso
    elif payload.step == "uploaded":
        if not c.sign_prepared_at:
            c.sign_prepared_at = now_iso
        if not c.sign_downloaded_at:
            c.sign_downloaded_at = now_iso
        c.sign_uploaded_at = now_iso
        c.esign_status = "signed_verified"
        c.status = "active"
    else:
        raise HTTPException(status_code=400, detail="step yalnız prepared | downloaded | uploaded ola bilər")

    await db.commit()
    return {
        "id": c.id,
        "our_role": c.our_role,
        "sign_prepared_at": c.sign_prepared_at,
        "sign_downloaded_at": c.sign_downloaded_at,
        "sign_uploaded_at": c.sign_uploaded_at,
        "esign_status": c.esign_status,
    }


@router.get("/customs/brokerage-summary")
async def get_customs_brokerage_summary(db: AsyncSession = Depends(get_db)):
    """Standalone Commercial Customs Brokerage Service revenue & net profit summary."""
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(CustomsDeclaration)
            .where(CustomsDeclaration.tenant_id == tid)
            .order_by(desc(CustomsDeclaration.submitted_date))
        )
    ).scalars().all()
    total_fee = sum((to_decimal(r.service_fee_azn) for r in rows if r.is_standalone_brokerage), ZERO)
    total_cost = sum((to_decimal(r.service_cost_azn) for r in rows if r.is_standalone_brokerage), ZERO)
    total_profit = sum((to_decimal(r.service_profit_azn) for r in rows if r.is_standalone_brokerage), ZERO)
    return {
        "standalone_count": sum(1 for r in rows if r.is_standalone_brokerage),
        "total_service_fee_azn": float(total_fee),
        "total_service_cost_azn": float(total_cost),
        "total_service_profit_azn": float(total_profit),
        "declarations": [
            {
                "id": r.id,
                "declaration_number": r.declaration_number,
                "regime": r.regime,
                "customer_name": r.customer_name,
                "shipment_code": r.shipment_code,
                "is_standalone_brokerage": bool(r.is_standalone_brokerage),
                "service_fee_azn": float(r.service_fee_azn or ZERO),
                "service_cost_azn": float(r.service_cost_azn or ZERO),
                "service_profit_azn": float(r.service_profit_azn or ZERO),
                "submitted_date": r.submitted_date.isoformat() if r.submitted_date else "",
            }
            for r in rows
        ],
    }


@router.patch("/customs/{decl_id}/brokerage")
async def update_customs_brokerage_income(decl_id: str, payload: BrokerageIncomeUpdateIn, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    d = (
        await db.execute(
            select(CustomsDeclaration).where(CustomsDeclaration.tenant_id == tid, CustomsDeclaration.id == decl_id)
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Bəyannamə tapılmadı")

    fee = to_decimal(payload.service_fee_azn)
    cost = to_decimal(payload.service_cost_azn)
    d.is_standalone_brokerage = payload.is_standalone_brokerage
    d.service_fee_azn = fee
    d.service_cost_azn = cost
    d.service_profit_azn = fee - cost
    await db.commit()
    return {
        "id": d.id,
        "is_standalone_brokerage": d.is_standalone_brokerage,
        "service_fee_azn": float(d.service_fee_azn),
        "service_cost_azn": float(d.service_cost_azn),
        "service_profit_azn": float(d.service_profit_azn),
    }

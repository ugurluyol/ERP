from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.contracts.events import EVENT_CUSTOMS_CLEARED
from app.kernel.auth import RequestContext
from app.kernel.database import get_db
from app.kernel.entitlements import require_module
from app.kernel.entity_helpers import get_merged_columns, xlsx_streaming_response
from app.kernel.event_bus import DomainEvent, event_bus
from app.kernel.excel import export_rows_to_xlsx, parse_spreadsheet_bytes
from app.modules.customs.models import CustomsDeclaration

router = APIRouter(
    prefix="/api/v1/customs",
    tags=["Module 4: Customs & Compliance"],
    dependencies=[Depends(require_module("customs"))],
)

CUSTOMS_COLUMNS = [
    {"key": "declaration_number", "label": "Bəyannamə №"},
    {"key": "shipment_code", "label": "Daşıma №"},
    {"key": "customer_name", "label": "Müştəri"},
    {"key": "direction", "label": "Rejim"},
    {"key": "customs_post", "label": "Gömrük postu"},
    {"key": "hs_code", "label": "XİF MN / HS kodu"},
    {"key": "customs_value_usd", "label": "Gömrük dəyəri (USD)"},
    {"key": "total_tax_usd", "label": "Rüsum + ƏDV (USD)"},
    {"key": "sanctions_status", "label": "Sanksiya yoxlaması"},
    {"key": "carrier_fraud_check", "label": "Daşıyıcı auditi"},
    {"key": "broker_name", "label": "Broker"},
    {"key": "status", "label": "Status"},
]


class CustomsCreate(BaseModel):
    shipment_code: str = ""
    customer_name: str
    direction: str = "import"
    customs_post: str = "Bakı Baş Gömrük İdarəsi"
    hs_code: str = "8471.30.00"
    goods_description: str = ""
    customs_value_usd: float = 25000.0
    duty_rate_pct: float = 5.0
    vat_rate_pct: float = 18.0
    sanctions_status: str = "clear"
    carrier_fraud_check: str = "verified"
    is_hazmat_adr: bool = False
    un_number: str = ""
    broker_name: str = "Tural Qasımov"
    status: str = "submitted"
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _serialize(c: CustomsDeclaration) -> dict:
    duty = round(c.customs_value_usd * (c.duty_rate_pct / 100.0), 2)
    vat = round((c.customs_value_usd + duty) * (c.vat_rate_pct / 100.0), 2)
    return {
        "id": c.id,
        "declaration_number": c.declaration_number,
        "shipment_code": c.shipment_code,
        "customer_name": c.customer_name,
        "direction": c.direction,
        "customs_post": c.customs_post,
        "hs_code": c.hs_code,
        "goods_description": c.goods_description,
        "customs_value_usd": c.customs_value_usd,
        "duty_rate_pct": c.duty_rate_pct,
        "vat_rate_pct": c.vat_rate_pct,
        "duty_usd": duty,
        "vat_usd": vat,
        "total_tax_usd": round(duty + vat, 2),
        "sanctions_status": c.sanctions_status,
        "carrier_fraud_check": c.carrier_fraud_check,
        "is_hazmat_adr": c.is_hazmat_adr,
        "un_number": c.un_number,
        "broker_name": c.broker_name,
        "status": c.status,
        "custom_fields": c.custom_fields or {},
    }


@router.get("/declarations")
async def list_declarations(
    ctx: RequestContext = Depends(require_module("customs")),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(CustomsDeclaration)
            .where(CustomsDeclaration.tenant_id == ctx.tenant_id)
            .order_by(CustomsDeclaration.created_at.desc())
        )
    ).scalars().all()
    return [_serialize(r) for r in rows]


@router.post("/declarations")
async def create_declaration(
    body: CustomsCreate,
    ctx: RequestContext = Depends(require_module("customs")),
    db: AsyncSession = Depends(get_db),
):
    cnt = len((await db.execute(select(CustomsDeclaration.id).where(CustomsDeclaration.tenant_id == ctx.tenant_id))).all())
    dec = CustomsDeclaration(
        tenant_id=ctx.tenant_id,
        declaration_number=f"GB-2026-{cnt + 4001}",
        **body.model_dump(),
    )
    db.add(dec)
    await db.commit()
    await db.refresh(dec)
    return _serialize(dec)


@router.post("/declarations/{decl_id}/clear")
async def clear_declaration(
    decl_id: str,
    ctx: RequestContext = Depends(require_module("customs")),
    db: AsyncSession = Depends(get_db),
):
    dec = (
        await db.execute(
            select(CustomsDeclaration).where(
                CustomsDeclaration.id == decl_id, CustomsDeclaration.tenant_id == ctx.tenant_id
            )
        )
    ).scalar_one_or_none()
    if not dec:
        raise HTTPException(status_code=404, detail="Bəyannamə tapılmadı")
    dec.status = "cleared"
    await db.commit()
    await event_bus.publish(
        DomainEvent(
            event_name=EVENT_CUSTOMS_CLEARED,
            tenant_id=ctx.tenant_id,
            source_module="customs",
            payload={"declaration_number": dec.declaration_number, "shipment_code": dec.shipment_code},
        )
    )
    return _serialize(dec)


@router.patch("/declarations/{decl_id}/custom-fields")
async def patch_customs_custom(
    decl_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("customs")),
    db: AsyncSession = Depends(get_db),
):
    dec = (await db.execute(select(CustomsDeclaration).where(CustomsDeclaration.id == decl_id, CustomsDeclaration.tenant_id == ctx.tenant_id))).scalar_one_or_none()
    if not dec:
        raise HTTPException(status_code=404, detail="Bəyannamə tapılmadı")
    dec.custom_fields = {**(dec.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize(dec)


@router.get("/declarations/export")
async def export_declarations(
    ctx: RequestContext = Depends(require_module("customs")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(CustomsDeclaration).where(CustomsDeclaration.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "customs_declarations", CUSTOMS_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Gömrük Bəyannamələri", cols, [_serialize(r) for r in rows]), "uyol_customs.xlsx")


@router.get("/declarations/template")
async def template_declarations(
    ctx: RequestContext = Depends(require_module("customs")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "customs_declarations", CUSTOMS_COLUMNS)
    sample = [{"declaration_number": "GB-2026-9999", "shipment_code": "UY-SHP-1001", "customer_name": "AzərSənaye MMC", "direction": "import", "customs_post": "Bakı Baş Gömrük İdarəsi", "hs_code": "8504.40.90", "customs_value_usd": 42000, "total_tax_usd": 10038, "sanctions_status": "clear", "carrier_fraud_check": "verified", "broker_name": "Tural Qasımov", "status": "submitted", "custom_fields": {}}]
    return xlsx_streaming_response(export_rows_to_xlsx("Gömrük Şablonu", cols, sample), "uyol_customs_template.xlsx")


@router.post("/declarations/import")
async def import_declarations(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("customs")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "customs_declarations", CUSTOMS_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "customs.xlsx", cols)
    cnt = len((await db.execute(select(CustomsDeclaration.id).where(CustomsDeclaration.tenant_id == ctx.tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        cust = str(rec.get("customer_name") or "").strip()
        if not cust:
            errors.append({"row": idx + 2, "message": "Müştəri adı boşdur"})
            continue
        db.add(
            CustomsDeclaration(
                tenant_id=ctx.tenant_id,
                declaration_number=str(rec.get("declaration_number") or f"GB-2026-{cnt + imported + 4001}"),
                shipment_code=str(rec.get("shipment_code") or ""),
                customer_name=cust,
                direction=str(rec.get("direction") or "import"),
                customs_post=str(rec.get("customs_post") or "Bakı Baş Gömrük İdarəsi"),
                hs_code=str(rec.get("hs_code") or "8471.30.00"),
                customs_value_usd=float(rec.get("customs_value_usd") or 10000),
                sanctions_status=str(rec.get("sanctions_status") or "clear"),
                carrier_fraud_check=str(rec.get("carrier_fraud_check") or "verified"),
                broker_name=str(rec.get("broker_name") or "Tural Qasımov"),
                status=str(rec.get("status") or "submitted"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}

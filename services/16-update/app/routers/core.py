from __future__ import annotations

import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.models import (
    CustomColumnDefinition,
    EnabledCurrency,
    LogisticsException,
    LogisticsSettings,
    TableViewPreference,
)
from uyol_sdk.currency import currency_service
from uyol_sdk.event_bus import service_bus

router = APIRouter(prefix="/api/v1", tags=["Core: Currency, Settings, Custom Columns & Exceptions"])


class SettingsUpdate(BaseModel):
    company_name: Optional[str] = None
    base_currency: Optional[str] = None
    default_daily_delay_fee: Optional[float] = None
    default_delay_fee_currency: Optional[str] = None
    default_loading_free_hours: Optional[int] = None
    default_unloading_free_hours: Optional[int] = None
    finance_service_enabled: Optional[bool] = None
    hr_service_enabled: Optional[bool] = None


class CustomColumnCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    column_key: Optional[str] = None
    data_type: str = "text"
    options: list[str] = Field(default_factory=list)
    visible: bool = True
    order_index: int = 100


class TablePrefUpdate(BaseModel):
    hidden_columns: list[str] = Field(default_factory=list)
    column_order: list[str] = Field(default_factory=list)


class ExceptionStatusPatch(BaseModel):
    status: str


def _slugify(label: str) -> str:
    trans = str.maketrans("əğıöşüçƏĞIÖŞÜÇ", "egiosucegiosuc")
    clean = label.translate(trans).lower()
    clean = re.sub(r"[^a-z0-9]+", "_", clean).strip("_")
    return clean or "custom_col"


async def get_settings_row(db: AsyncSession) -> LogisticsSettings:
    row = (
        await db.execute(select(LogisticsSettings).where(LogisticsSettings.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if row is None:
        row = LogisticsSettings(tenant_id=config.default_tenant_id)
        db.add(row)
        await db.commit()
        await db.refresh(row)
    return row


async def get_merged_columns(
    db: AsyncSession, entity_type: str, builtin_columns: list[dict]
) -> list[dict]:
    cols = (
        await db.execute(
            select(CustomColumnDefinition)
            .where(
                CustomColumnDefinition.tenant_id == config.default_tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
                CustomColumnDefinition.visible == True,  # noqa: E712
            )
            .order_by(CustomColumnDefinition.order_index, CustomColumnDefinition.created_at)
        )
    ).scalars().all()
    merged = [{**c, "is_custom": False} for c in builtin_columns]
    for c in cols:
        merged.append({"key": f"custom.{c.column_key}", "label": c.label, "is_custom": True})
    return merged


# ---------- 7-Service Platform Catalog ----------

SEVEN_SERVICES_CATALOG = [
    {"id": "logistics", "order": 1, "name": "Lojistika", "port": 8001, "status": "active", "description": "Daşımalar, Yükləmə/Boşaltma Deadline + Cərimə, Çoxsaylı Əlavə Xərclər, Nəqliyyat Vasitələri, Konsolidasiya, Dispetçer, Anbar (WMS), Tariflər."},
    {"id": "crm", "order": 5, "name": "CRM + Sosial Media", "port": 8005, "status": "active", "description": "Müştəri bazası (VÖEN/Kredit limiti), Satış Qıfı Kanban → Lojistika Sifarişi, Qiymət Təklifləri, WhatsApp/Instagram/Facebook/LinkedIn Inbox və Kampaniyalar."},
    {"id": "legal", "order": 6, "name": "Hüquq (Gömrük & Sənədlər)", "port": 8006, "status": "active", "description": "Gömrük bəyannamələri (DGK IM-40/EX-10/TR-80), Sənəd Arxivi, Hazır + İstifadəçi Şablon Yaradıcısı, E-İmza hazırlığı, İddialar və DOZVOL."},
    {"id": "finance", "order": 3, "name": "Maliyyə", "port": 8003, "status": "active", "description": "1C uyğun Reys P&L, Debitor/Kreditor, e-Qaimə & ƏDV, Multi-Valyuta FX, Bank/Kassa, Ödəniş Təqvimi və Avtopark Maliyyəsi."},
    {"id": "analytics", "order": 7, "name": "Statistika & Analitika (BI)", "port": 8007, "status": "active", "description": "Bütün 6 servisdən canlı qrafiklər, fərdiləşdirilən əsas ekran şablonları və seçilmiş datalar üzrə Excel/PDF ixracı."},
    {"id": "hr", "order": 4, "name": "HR (İnsan Resursları)", "port": 8004, "status": "active", "description": "Əməkdaş bazası & sistem hesabı, TIR sürücü sənədləri (CE/ADR/Taxoqraf/Viza), AETR davamiyyət, məzuniyyət, AR əməkhaqqı və işə qəbul."},
    {"id": "mobile_map", "order": 8, "name": "Mobil App & Dünya Xəritəsi", "port": 8008, "status": "planned", "description": "Sürücü/müştəri mobil API-si, canlı GPS telemetriya, Dünya Xəritəsi və ePOD."},
]


@router.get("/platform/services")
async def get_seven_services(db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    return {
        "current_service": "logistics",
        "hr_service_enabled": s.hr_service_enabled,
        "services": SEVEN_SERVICES_CATALOG,
    }


# ---------- Live Currency API ----------

@router.get("/currency/rates")
async def get_currency_rates(refresh: bool = False, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    await currency_service.refresh(force=refresh)
    snap = currency_service.snapshot(base_currency=s.base_currency)
    # Return the company's managed currencies list if present
    rows = (
        await db.execute(
            select(EnabledCurrency)
            .where(EnabledCurrency.tenant_id == config.default_tenant_id)
            .order_by(EnabledCurrency.created_at.asc())
        )
    ).scalars().all()
    if rows:
        snap["currencies"] = [{"code": r.code, "symbol": r.symbol or r.code, "name": r.name or r.code} for r in rows]
        for r in rows:
            if r.code.upper() not in snap["rates_to_base"]:
                snap["rates_to_base"][r.code.upper()] = currency_service.rate_between(r.code, s.base_currency)
    snap["finance_service_enabled"] = s.finance_service_enabled
    return snap


@router.get("/currency/convert")
async def convert_currency(amount: float, from_currency: str, to_currency: str):
    await currency_service.refresh(force=False)
    converted = currency_service.convert(amount, from_currency, to_currency)
    return {
        "amount": amount,
        "from_currency": from_currency.upper(),
        "to_currency": to_currency.upper(),
        "converted_amount": converted,
        "rate": currency_service.rate_between(from_currency, to_currency),
    }


# ---------- Logistics Settings (Deadline Fee, Base Currency, HR Toggle) ----------

@router.get("/logistics/settings")
async def get_settings(db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    return {
        "tenant_id": s.tenant_id,
        "company_name": s.company_name,
        "base_currency": s.base_currency,
        "default_daily_delay_fee": s.default_daily_delay_fee,
        "default_delay_fee_currency": s.default_delay_fee_currency,
        "default_loading_free_hours": s.default_loading_free_hours,
        "default_unloading_free_hours": s.default_unloading_free_hours,
        "finance_service_enabled": s.finance_service_enabled,
        "hr_service_enabled": s.hr_service_enabled,
    }


@router.patch("/logistics/settings")
async def update_settings(body: SettingsUpdate, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    for field, val in body.model_dump(exclude_none=True).items():
        if field in ("base_currency", "default_delay_fee_currency") and isinstance(val, str):
            val = val.upper()
        setattr(s, field, val)
    await db.commit()
    await db.refresh(s)
    return {
        "tenant_id": s.tenant_id,
        "company_name": s.company_name,
        "base_currency": s.base_currency,
        "default_daily_delay_fee": s.default_daily_delay_fee,
        "default_delay_fee_currency": s.default_delay_fee_currency,
        "default_loading_free_hours": s.default_loading_free_hours,
        "default_unloading_free_hours": s.default_unloading_free_hours,
        "finance_service_enabled": s.finance_service_enabled,
        "hr_service_enabled": s.hr_service_enabled,
    }


# ---------- Dynamic Custom Columns ----------

@router.get("/platform/columns/{entity_type}")
async def get_columns(entity_type: str, db: AsyncSession = Depends(get_db)):
    cols = (
        await db.execute(
            select(CustomColumnDefinition)
            .where(
                CustomColumnDefinition.tenant_id == config.default_tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
            )
            .order_by(CustomColumnDefinition.order_index, CustomColumnDefinition.created_at)
        )
    ).scalars().all()
    pref = (
        await db.execute(
            select(TableViewPreference).where(
                TableViewPreference.tenant_id == config.default_tenant_id,
                TableViewPreference.entity_type == entity_type,
            )
        )
    ).scalar_one_or_none()
    return {
        "entity_type": entity_type,
        "custom_columns": [
            {
                "id": c.id,
                "column_key": c.column_key,
                "label": c.label,
                "data_type": c.data_type,
                "options": c.options or [],
                "visible": c.visible,
                "order_index": c.order_index,
            }
            for c in cols
        ],
        "hidden_columns": pref.hidden_columns if pref else [],
        "column_order": pref.column_order if pref else [],
    }


@router.post("/platform/columns/{entity_type}")
async def create_column(entity_type: str, body: CustomColumnCreate, db: AsyncSession = Depends(get_db)):
    ck = _slugify(body.column_key or body.label)
    exists = (
        await db.execute(
            select(CustomColumnDefinition).where(
                CustomColumnDefinition.tenant_id == config.default_tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
                CustomColumnDefinition.column_key == ck,
            )
        )
    ).scalar_one_or_none()
    if exists:
        ck = f"{ck}_{len(body.label)}"
    col = CustomColumnDefinition(
        tenant_id=config.default_tenant_id,
        entity_type=entity_type,
        column_key=ck,
        label=body.label.strip(),
        data_type=body.data_type,
        options=body.options,
        visible=body.visible,
        order_index=body.order_index,
    )
    db.add(col)
    await db.commit()
    await db.refresh(col)
    return {"id": col.id, "column_key": col.column_key, "label": col.label, "data_type": col.data_type, "options": col.options}


@router.delete("/platform/columns/{entity_type}/{column_id}")
async def delete_column(entity_type: str, column_id: str, db: AsyncSession = Depends(get_db)):
    col = (
        await db.execute(
            select(CustomColumnDefinition).where(
                CustomColumnDefinition.id == column_id,
                CustomColumnDefinition.tenant_id == config.default_tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
            )
        )
    ).scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Sütun tapılmadı")
    await db.delete(col)
    await db.commit()
    return {"deleted": True}


@router.put("/platform/columns/{entity_type}/preferences")
async def save_table_prefs(entity_type: str, body: TablePrefUpdate, db: AsyncSession = Depends(get_db)):
    pref = (
        await db.execute(
            select(TableViewPreference).where(
                TableViewPreference.tenant_id == config.default_tenant_id,
                TableViewPreference.entity_type == entity_type,
            )
        )
    ).scalar_one_or_none()
    if pref is None:
        pref = TableViewPreference(
            tenant_id=config.default_tenant_id,
            entity_type=entity_type,
            hidden_columns=body.hidden_columns,
            column_order=body.column_order,
        )
        db.add(pref)
    else:
        pref.hidden_columns = body.hidden_columns
        pref.column_order = body.column_order
    await db.commit()
    return {"hidden_columns": pref.hidden_columns, "column_order": pref.column_order}


# ---------- Exceptions & Events ----------

@router.get("/logistics/exceptions")
async def list_exceptions(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(LogisticsException)
            .where(LogisticsException.tenant_id == config.default_tenant_id)
            .order_by(LogisticsException.created_at.desc())
        )
    ).scalars().all()
    return [
        {
            "id": r.id,
            "code": r.code,
            "category": r.category,
            "severity": r.severity,
            "title": r.title,
            "description": r.description,
            "reference_code": r.reference_code,
            "owner_name": r.owner_name,
            "status": r.status,
            "sla_due": r.sla_due,
        }
        for r in rows
    ]


@router.patch("/logistics/exceptions/{exc_id}")
async def update_exception(exc_id: str, body: ExceptionStatusPatch, db: AsyncSession = Depends(get_db)):
    ex = (await db.execute(select(LogisticsException).where(LogisticsException.id == exc_id))).scalar_one_or_none()
    if not ex:
        raise HTTPException(status_code=404, detail="Problem tapılmadı")
    ex.status = body.status
    await db.commit()
    return {"id": ex.id, "status": ex.status}


@router.get("/logistics/events")
async def list_outbox_events():
    return {"events": service_bus.recent(30)}

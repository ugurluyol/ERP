from __future__ import annotations

import asyncio
import re
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.kernel.auth import RequestContext, create_access_token, get_current_context
from app.kernel.database import get_db
from app.kernel.entitlements import MODULE_BUNDLES, MODULE_CATALOG
from app.kernel.esignature import list_esignature_providers
from app.kernel.event_bus import DomainEvent, event_bus
from app.kernel.models import (
    CustomColumnDefinition,
    OperationalException,
    TableViewPreference,
    Tenant,
    TenantModuleEntitlement,
)

router = APIRouter(prefix="/api/v1/platform", tags=["Platform Core & Licensing"])


# ---------- Schemas ----------

class LoginRequest(BaseModel):
    email: str
    password: str = "demo1234"


class ModuleToggleRequest(BaseModel):
    enabled: bool


class ApplyBundleRequest(BaseModel):
    bundle_code: str


class CustomColumnCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    column_key: Optional[str] = None
    data_type: str = Field(default="text")  # text|number|currency|date|select|boolean
    options: list[str] = Field(default_factory=list)
    visible: bool = True
    order_index: int = 100


class CustomColumnUpdate(BaseModel):
    label: Optional[str] = None
    data_type: Optional[str] = None
    options: Optional[list[str]] = None
    visible: Optional[bool] = None
    order_index: Optional[int] = None


class TableViewPrefUpdate(BaseModel):
    hidden_columns: list[str] = Field(default_factory=list)
    column_order: list[str] = Field(default_factory=list)


class ExceptionCreate(BaseModel):
    category: str = "delay"
    severity: str = "high"
    title: str
    description: str = ""
    reference_type: str = "shipment"
    reference_code: str = ""
    owner_name: str = "Əməliyyat Komandası"
    sla_due_at: str = ""


class ExceptionStatusUpdate(BaseModel):
    status: str  # open|in_progress|resolved
    owner_name: Optional[str] = None


def _slugify_key(label: str) -> str:
    trans = str.maketrans("əğıöşüçƏĞIÖŞÜÇ", "egiosucegiosuc")
    clean = label.translate(trans).lower()
    clean = re.sub(r"[^a-z0-9]+", "_", clean).strip("_")
    return clean or "custom_col"


# ---------- Auth & Session ----------

@router.post("/auth/login")
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)):
    token = create_access_token(
        {
            "sub": "user-admin",
            "tenant_id": settings.default_tenant_id,
            "email": body.email,
            "full_name": "Elşən Məmmədov",
            "role": "admin",
        }
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": "user-admin",
            "email": body.email,
            "full_name": "Elşən Məmmədov",
            "role": "admin",
            "tenant_id": settings.default_tenant_id,
        },
    }


@router.get("/me")
async def get_me(
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    tenant = (
        await db.execute(select(Tenant).where(Tenant.id == ctx.tenant_id))
    ).scalar_one_or_none()
    return {
        "user": ctx.model_dump(),
        "tenant": {
            "id": tenant.id if tenant else ctx.tenant_id,
            "name": tenant.name if tenant else "U YOL Logistics MMC",
            "plan_code": tenant.plan_code if tenant else "enterprise",
            "base_currency": tenant.base_currency if tenant else "AZN",
        },
        "mounted_modules": sorted(list(settings.enabled_module_set)),
        "esignature_providers": list_esignature_providers(),
    }


# ---------- Module Marketplace & Separate Module Licensing ----------

@router.get("/modules")
async def list_modules(
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(TenantModuleEntitlement).where(
                TenantModuleEntitlement.tenant_id == ctx.tenant_id
            )
        )
    ).scalars().all()
    ent_map = {r.module_key: r for r in rows}

    items = []
    for mod in MODULE_CATALOG:
        key = mod["key"]
        ent = ent_map.get(key)
        mounted = key in settings.enabled_module_set
        enabled = (ent.enabled if ent is not None else True) and mounted
        items.append(
            {
                **mod,
                "mounted": mounted,
                "enabled": enabled,
                "seat_limit": ent.seat_limit if ent else 50,
                "tier": ent.tier if ent else "pro",
            }
        )
    return {
        "tenant_id": ctx.tenant_id,
        "modules": items,
        "bundles": MODULE_BUNDLES,
        "deployment_mode": "monolith" if len(settings.enabled_module_set) == len(MODULE_CATALOG) else "microservice_slice",
    }


@router.patch("/modules/{module_key}")
async def toggle_module(
    module_key: str,
    body: ModuleToggleRequest,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    valid_keys = {m["key"] for m in MODULE_CATALOG}
    if module_key not in valid_keys:
        raise HTTPException(status_code=404, detail="Modul tapılmadı")

    stmt = select(TenantModuleEntitlement).where(
        TenantModuleEntitlement.tenant_id == ctx.tenant_id,
        TenantModuleEntitlement.module_key == module_key,
    )
    ent = (await db.execute(stmt)).scalar_one_or_none()
    if ent is None:
        ent = TenantModuleEntitlement(
            tenant_id=ctx.tenant_id,
            module_key=module_key,
            enabled=body.enabled,
        )
        db.add(ent)
    else:
        ent.enabled = body.enabled
    await db.commit()
    return {"module_key": module_key, "enabled": ent.enabled}


@router.post("/modules/apply-bundle")
async def apply_bundle(
    body: ApplyBundleRequest,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    bundle = next((b for b in MODULE_BUNDLES if b["code"] == body.bundle_code), None)
    if not bundle:
        raise HTTPException(status_code=404, detail="Paket tapılmadı")

    active_set = set(bundle["modules"])
    rows = (
        await db.execute(
            select(TenantModuleEntitlement).where(
                TenantModuleEntitlement.tenant_id == ctx.tenant_id
            )
        )
    ).scalars().all()
    existing = {r.module_key: r for r in rows}

    for mod in MODULE_CATALOG:
        k = mod["key"]
        should_enable = k in active_set
        if k in existing:
            existing[k].enabled = should_enable
        else:
            db.add(
                TenantModuleEntitlement(
                    tenant_id=ctx.tenant_id,
                    module_key=k,
                    enabled=should_enable,
                )
            )
    await db.commit()
    return {"bundle": bundle, "enabled_modules": sorted(list(active_set))}


# ---------- Dynamic User-Customizable Table Columns ----------

@router.get("/columns/{entity_type}")
async def get_table_schema(
    entity_type: str,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    cols = (
        await db.execute(
            select(CustomColumnDefinition)
            .where(
                CustomColumnDefinition.tenant_id == ctx.tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
            )
            .order_by(CustomColumnDefinition.order_index, CustomColumnDefinition.created_at)
        )
    ).scalars().all()

    pref = (
        await db.execute(
            select(TableViewPreference).where(
                TableViewPreference.tenant_id == ctx.tenant_id,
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


@router.post("/columns/{entity_type}")
async def create_custom_column(
    entity_type: str,
    body: CustomColumnCreate,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    col_key = _slugify_key(body.column_key or body.label)
    existing = (
        await db.execute(
            select(CustomColumnDefinition).where(
                CustomColumnDefinition.tenant_id == ctx.tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
                CustomColumnDefinition.column_key == col_key,
            )
        )
    ).scalar_one_or_none()
    if existing:
        col_key = f"{col_key}_{len(body.label)}"

    col = CustomColumnDefinition(
        tenant_id=ctx.tenant_id,
        entity_type=entity_type,
        column_key=col_key,
        label=body.label.strip(),
        data_type=body.data_type,
        options=body.options,
        visible=body.visible,
        order_index=body.order_index,
    )
    db.add(col)
    await db.commit()
    await db.refresh(col)
    return {
        "id": col.id,
        "column_key": col.column_key,
        "label": col.label,
        "data_type": col.data_type,
        "options": col.options or [],
        "visible": col.visible,
        "order_index": col.order_index,
    }


@router.patch("/columns/{entity_type}/{column_id}")
async def update_custom_column(
    entity_type: str,
    column_id: str,
    body: CustomColumnUpdate,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    col = (
        await db.execute(
            select(CustomColumnDefinition).where(
                CustomColumnDefinition.id == column_id,
                CustomColumnDefinition.tenant_id == ctx.tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
            )
        )
    ).scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Sütun tapılmadı")

    for field in ("label", "data_type", "options", "visible", "order_index"):
        val = getattr(body, field)
        if val is not None:
            setattr(col, field, val)
    await db.commit()
    return {
        "id": col.id,
        "column_key": col.column_key,
        "label": col.label,
        "data_type": col.data_type,
        "options": col.options or [],
        "visible": col.visible,
        "order_index": col.order_index,
    }


@router.delete("/columns/{entity_type}/{column_id}")
async def delete_custom_column(
    entity_type: str,
    column_id: str,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    col = (
        await db.execute(
            select(CustomColumnDefinition).where(
                CustomColumnDefinition.id == column_id,
                CustomColumnDefinition.tenant_id == ctx.tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
            )
        )
    ).scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Sütun tapılmadı")
    await db.delete(col)
    await db.commit()
    return {"deleted": True, "id": column_id}


@router.put("/columns/{entity_type}/preferences")
async def save_table_preferences(
    entity_type: str,
    body: TableViewPrefUpdate,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    pref = (
        await db.execute(
            select(TableViewPreference).where(
                TableViewPreference.tenant_id == ctx.tenant_id,
                TableViewPreference.entity_type == entity_type,
            )
        )
    ).scalar_one_or_none()
    if pref is None:
        pref = TableViewPreference(
            tenant_id=ctx.tenant_id,
            entity_type=entity_type,
            hidden_columns=body.hidden_columns,
            column_order=body.column_order,
        )
        db.add(pref)
    else:
        pref.hidden_columns = body.hidden_columns
        pref.column_order = body.column_order
    await db.commit()
    return {
        "entity_type": entity_type,
        "hidden_columns": pref.hidden_columns,
        "column_order": pref.column_order,
    }


# ---------- Exception Command Center ----------

@router.get("/exceptions")
async def list_exceptions(
    status_filter: Optional[str] = None,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(OperationalException).where(OperationalException.tenant_id == ctx.tenant_id)
    if status_filter:
        stmt = stmt.where(OperationalException.status == status_filter)
    stmt = stmt.order_by(OperationalException.created_at.desc())
    rows = (await db.execute(stmt)).scalars().all()
    return [
        {
            "id": r.id,
            "code": r.code,
            "category": r.category,
            "severity": r.severity,
            "title": r.title,
            "description": r.description,
            "reference_type": r.reference_type,
            "reference_code": r.reference_code,
            "owner_name": r.owner_name,
            "status": r.status,
            "sla_due_at": r.sla_due_at,
            "created_at": r.created_at.isoformat() if r.created_at else "",
        }
        for r in rows
    ]


@router.post("/exceptions")
async def create_exception(
    body: ExceptionCreate,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    count = len(
        (
            await db.execute(
                select(OperationalException.id).where(
                    OperationalException.tenant_id == ctx.tenant_id
                )
            )
        ).all()
    )
    exc = OperationalException(
        tenant_id=ctx.tenant_id,
        code=f"EXC-{count + 101}",
        category=body.category,
        severity=body.severity,
        title=body.title,
        description=body.description,
        reference_type=body.reference_type,
        reference_code=body.reference_code,
        owner_name=body.owner_name,
        sla_due_at=body.sla_due_at or "4 saat",
    )
    db.add(exc)
    await db.commit()
    await db.refresh(exc)
    await event_bus.publish(
        DomainEvent(
            event_name="platform.exception.raised",
            tenant_id=ctx.tenant_id,
            source_module="platform",
            payload={"code": exc.code, "title": exc.title, "severity": exc.severity},
        )
    )
    return {"id": exc.id, "code": exc.code, "status": exc.status}


@router.patch("/exceptions/{exception_id}")
async def update_exception(
    exception_id: str,
    body: ExceptionStatusUpdate,
    ctx: RequestContext = Depends(get_current_context),
    db: AsyncSession = Depends(get_db),
):
    exc = (
        await db.execute(
            select(OperationalException).where(
                OperationalException.id == exception_id,
                OperationalException.tenant_id == ctx.tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not exc:
        raise HTTPException(status_code=404, detail="İstisna tapılmadı")
    exc.status = body.status
    if body.owner_name:
        exc.owner_name = body.owner_name
    await db.commit()
    return {"id": exc.id, "status": exc.status, "owner_name": exc.owner_name}


# ---------- Event Stream (Observability + Live WebSocket) ----------

@router.get("/events")
async def get_recent_events(ctx: RequestContext = Depends(get_current_context)):
    return {"events": event_bus.recent_events(limit=40, tenant_id=ctx.tenant_id)}


@router.websocket("/ws/live")
async def live_events_ws(websocket: WebSocket):
    await websocket.accept()
    q = event_bus.register_ws_queue()
    try:
        while True:
            try:
                evt = await asyncio.wait_for(q.get(), timeout=25.0)
                await websocket.send_json(evt)
            except asyncio.TimeoutError:
                await websocket.send_json({"event_name": "heartbeat"})
    except WebSocketDisconnect:
        pass
    finally:
        event_bus.unregister_ws_queue(q)

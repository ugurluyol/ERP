from __future__ import annotations

import json
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db, init_db
from app.models import MaruTenantState
from uyol_sdk.service_licenses import attach_service_license_guard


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


class MaruStatePutRequest(BaseModel):
    state: dict[str, Any]
    updated_by: Optional[str] = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description="U YOL ERP — Servis 11: Maru (Tam Funksional Reys & Lojistika İdarəetmə Sistemi).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
attach_service_license_guard(app, "maru")


@app.get("/health", tags=["Health"])
async def health():
    return {
        "service": "11-maru",
        "status": "ok",
        "port": config.port,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }


@app.get("/api/v1/maru/state", tags=["Maru State"])
async def get_maru_state(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    row = (
        await db.execute(select(MaruTenantState).where(MaruTenantState.tenant_id == tenant_id))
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


@app.put("/api/v1/maru/state", tags=["Maru State"])
async def save_maru_state(
    body: MaruStatePutRequest,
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
        await db.execute(select(MaruTenantState).where(MaruTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is None:
        row = MaruTenantState(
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


@app.delete("/api/v1/maru/state", tags=["Maru State"])
async def reset_maru_state(
    request: Request,
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = _resolve_tenant(request, x_tenant_id)
    row = (
        await db.execute(select(MaruTenantState).where(MaruTenantState.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if row is not None:
        await db.delete(row)
        await db.commit()
    return {"ok": True, "tenant_id": tenant_id, "reset": True}

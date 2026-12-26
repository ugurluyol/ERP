from __future__ import annotations

import re
import secrets
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import engine, get_db, init_db
from app.models import CargoTrackingEvent, TrackedCargo, TrackingCompanyProfile
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import _verify_token_identity, attach_service_license_guard

TRACKING_ENTITY_TABLES = {
    "tracked_cargos": "tracked_cargos",
    "cargo_tracking_events": "cargo_tracking_events",
}

CUSTOMER_STAGES: list[dict[str, Any]] = [
    {
        "index": 0,
        "code": "accepted",
        "label_az": "Sifariş qəbul edildi",
        "label_en": "Order Received",
        "label_ru": "Заказ принят",
        "desc_az": "Yükünüzün daşınması planlaşdırılır, nəqliyyat və sənədlər hazırlanır.",
        "progress": 10,
    },
    {
        "index": 1,
        "code": "loaded",
        "label_az": "Yükləndi",
        "label_en": "Loaded",
        "label_ru": "Загружен",
        "desc_az": "Yükünüz nəqliyyat vasitəsinə yüklənib və yola çıxmağa hazırdır.",
        "progress": 30,
    },
    {
        "index": 2,
        "code": "in_transit",
        "label_az": "Yoldadır",
        "label_en": "In Transit",
        "label_ru": "В пути",
        "desc_az": "Yükünüz hazırda təyinat nöqtəsinə doğru hərəkət edir.",
        "progress": 60,
    },
    {
        "index": 3,
        "code": "customs_arrival",
        "label_az": "Gömrük / Təhvil hazırlığı",
        "label_en": "Customs & Arrival",
        "label_ru": "Таможня и выдача",
        "desc_az": "Yükünüz sərhəd-gömrük rəsmiləşdirməsində və ya təhvil məntəqəsindədir.",
        "progress": 85,
    },
    {
        "index": 4,
        "code": "delivered",
        "label_az": "Təhvil verildi",
        "label_en": "Delivered",
        "label_ru": "Доставлен",
        "desc_az": "Yükünüz uğurla təyinat ünvanına çatdırılıb və təhvil verilib.",
        "progress": 100,
    },
]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_code(raw: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9-]+", "", (raw or "").strip().upper())
    return cleaned[:44]


def _generate_tracking_code() -> str:
    # Human-friendly short code: UY-4829 (no confusing 0/O/1/I characters)
    digits = "".join(secrets.choice("23456789") for _ in range(4))
    suffix = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ") for _ in range(2))
    return f"UY-{digits}{suffix}"


def _map_road_stage_to_customer_stage(stage_label: str) -> int:
    s = (stage_label or "").lower()
    if "bağland" in s or "ödəniş" in s or "boşald" in s or s.startswith(("7.", "8.", "9.")):
        return 4
    if "yolda" in s or s.startswith("6."):
        return 2
    if "yüklənd" in s or s.startswith("5."):
        return 1
    if "gömrük" in s or "sərhəd" in s:
        return 3
    return 0


def _share_urls(code: str) -> dict[str, str]:
    track_base = (config.public_track_base_url or "https://track.uyol.app").rstrip("/")
    app_base = (config.public_base_url or "https://logistics.uyol.app").rstrip("/")
    return {
        "short_url": f"{track_base}/{code}",
        "fallback_url": f"{app_base}/track/{code}",
    }


def _stage_info(idx: int) -> dict[str, Any]:
    clamped = max(0, min(len(CUSTOMER_STAGES) - 1, int(idx or 0)))
    return CUSTOMER_STAGES[clamped]


def _serialize_event(ev: CargoTrackingEvent) -> dict[str, Any]:
    return {
        "id": ev.id,
        "stage_index": int(ev.stage_index or 0),
        "stage_label": _stage_info(ev.stage_index)["label_az"],
        "title": ev.title,
        "location": ev.location,
        "note": ev.note,
        "event_time": ev.event_time.isoformat() if ev.event_time else "",
    }


def _serialize_cargo_internal(c: TrackedCargo, events: list[CargoTrackingEvent] | None = None) -> dict[str, Any]:
    st = _stage_info(c.stage_index)
    urls = _share_urls(c.tracking_code)
    return {
        "id": c.id,
        "tenant_id": c.tenant_id,
        "tracking_code": c.tracking_code,
        "share_url": urls["short_url"],
        "fallback_url": urls["fallback_url"],
        "source_type": c.source_type,
        "source_ref_id": c.source_ref_id,
        "customer_name": c.customer_name,
        "customer_phone": c.customer_phone,
        "cargo_name": c.cargo_name,
        "weight_kg": c.weight_kg,
        "packages_count": c.packages_count,
        "origin_city": c.origin_city,
        "destination_city": c.destination_city,
        "current_location": c.current_location,
        "stage_index": st["index"],
        "stage_code": st["code"],
        "stage_label": st["label_az"],
        "progress_percent": st["progress"],
        "status_note": c.status_note,
        "is_delayed": bool(c.is_delayed),
        "delay_note": c.delay_note,
        "loaded_date": c.loaded_date,
        "eta_date": c.eta_date,
        "eta_window": c.eta_window,
        "vehicle_plate": c.vehicle_plate,
        "show_vehicle_to_customer": bool(c.show_vehicle_to_customer),
        "driver_name": c.driver_name,
        "driver_phone": c.driver_phone,
        "show_driver_to_customer": bool(c.show_driver_to_customer),
        "view_count": int(c.view_count or 0),
        "last_viewed_at": c.last_viewed_at.isoformat() if c.last_viewed_at else "",
        "is_active": bool(c.is_active),
        "updated_at": c.updated_at.isoformat() if c.updated_at else "",
        "created_at": c.created_at.isoformat() if c.created_at else "",
        **({"events": [_serialize_event(e) for e in events]} if events is not None else {}),
    }


def _serialize_cargo_public(
    c: TrackedCargo,
    events: list[CargoTrackingEvent],
    profile: Optional[TrackingCompanyProfile],
) -> dict[str, Any]:
    """Strictly sanitized payload for public cargo owners — ZERO internal pricing/profit/private data."""
    st = _stage_info(c.stage_index)
    return {
        "tracking_code": c.tracking_code,
        "customer_name": c.customer_name,
        "cargo_name": c.cargo_name or "Kommersiya yükü",
        "weight_kg": c.weight_kg if c.weight_kg and c.weight_kg > 0 else None,
        "packages_count": c.packages_count if c.packages_count and c.packages_count > 0 else None,
        "origin_city": c.origin_city,
        "destination_city": c.destination_city,
        "current_location": c.current_location or (c.destination_city if st["index"] == 4 else c.origin_city),
        "stage_index": st["index"],
        "stage_code": st["code"],
        "stage_label_az": st["label_az"],
        "stage_label_en": st["label_en"],
        "stage_label_ru": st["label_ru"],
        "stage_desc_az": st["desc_az"],
        "progress_percent": st["progress"],
        "stages": CUSTOMER_STAGES,
        "status_note": c.status_note or st["desc_az"],
        "is_delayed": bool(c.is_delayed),
        "delay_note": c.delay_note if c.is_delayed else "",
        "loaded_date": c.loaded_date,
        "eta_date": c.eta_date,
        "eta_window": c.eta_window,
        "vehicle_plate": c.vehicle_plate if c.show_vehicle_to_customer else "",
        "driver_name": c.driver_name if c.show_driver_to_customer else "",
        "driver_phone": c.driver_phone if c.show_driver_to_customer else "",
        "updated_at": c.updated_at.isoformat() if c.updated_at else "",
        "events": [_serialize_event(e) for e in events],
        "company": {
            "company_name": profile.company_name if profile and profile.company_name else "UYOL Logistics",
            "support_phone": profile.support_phone if profile else "",
            "whatsapp_number": profile.whatsapp_number if profile else "",
            "support_email": profile.support_email if profile else "",
            "website_url": profile.website_url if profile else "",
            "support_hours": profile.support_hours if profile else "B.e. – Şənbə, 09:00 – 19:00",
            "welcome_note": profile.welcome_note if profile else "",
        },
    }


async def _resolve_actor(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    if (
        config.internal_sync_secret
        and x_internal_sync_secret
        and secrets.compare_digest(x_internal_sync_secret.strip(), config.internal_sync_secret)
    ):
        return {
            "authenticated": True,
            "internal": True,
            "tenant_id": (x_tenant_id or "").strip() or config.default_tenant_id,
            "actor_name": "Sistem",
            "company_name": "UYOL Logistics",
            "is_owner_or_super": True,
            "permissions": set(),
            "raw_token": "",
        }

    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization[7:].strip()
        if raw_token:
            ident = await _verify_token_identity(raw_token)
            if ident:
                acc = ident.get("account") or {}
                meta = acc.get("metadata") or {}
                return {
                    "authenticated": True,
                    "internal": False,
                    "tenant_id": str(ident.get("tenant_id") or config.default_tenant_id),
                    "actor_name": str(ident.get("full_name") or ident.get("email") or "Ofis"),
                    "company_name": str(meta.get("companyName") or "UYOL Logistics"),
                    "is_owner_or_super": bool(ident.get("is_owner_or_super", False)),
                    "permissions": set(ident.get("action_permissions") or []),
                    "raw_token": raw_token,
                }
            raise HTTPException(status_code=401, detail="Etibarsız və ya vaxtı bitmiş sessiya tokeni.")

    if config.app_env.lower() == "prod":
        raise HTTPException(status_code=401, detail="Yük izləmə panelinə giriş üçün login olun.")

    return {
        "authenticated": False,
        "internal": False,
        "tenant_id": (x_tenant_id or "").strip() or config.default_tenant_id,
        "actor_name": "Ofis Meneceri",
        "company_name": "UYOL Logistics",
        "is_owner_or_super": True,
        "permissions": set(),
        "raw_token": "",
    }


def _require_perm(actor: dict[str, Any], perm_key: str, detail: str) -> None:
    if actor.get("internal") or actor.get("is_owner_or_super") or not actor.get("authenticated"):
        return
    if perm_key not in (actor.get("permissions") or set()):
        raise HTTPException(status_code=403, detail=detail)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await init_dynamic_columns_schema(engine)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "UYOL ERP — Servis 14: Müştəri Yük İzləmə (track.uyol.app). "
        "Yük sahibləri üçün maksimal sadə, şifrəsiz ictimai yük izləmə saytı və ERP idarəetmə API-si."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
attach_service_license_guard(
    app,
    "tracking",
    exempt_prefixes=("/api/v1/tracking/public",),
)
app.include_router(
    create_dynamic_columns_router(
        service_name="14-tracking",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=TRACKING_ENTITY_TABLES,
    )
)


# ---------- Schemas ----------
class CompanyProfileUpdate(BaseModel):
    company_name: str = Field(default="UYOL Logistics", max_length=160)
    support_phone: str = Field(default="", max_length=48)
    whatsapp_number: str = Field(default="", max_length=48)
    support_email: str = Field(default="", max_length=180)
    website_url: str = Field(default="", max_length=240)
    support_hours: str = Field(default="B.e. – Şənbə, 09:00 – 19:00", max_length=120)
    welcome_note: str = Field(default="", max_length=300)


class CargoCreateRequest(BaseModel):
    tracking_code: str = Field(default="", max_length=44)
    customer_name: str = Field(..., min_length=2, max_length=180)
    customer_phone: str = Field(default="", max_length=48)
    cargo_name: str = Field(default="Kommersiya yükü", max_length=220)
    weight_kg: float = Field(default=0.0, ge=0)
    packages_count: int = Field(default=0, ge=0)
    origin_city: str = Field(..., min_length=2, max_length=140)
    destination_city: str = Field(..., min_length=2, max_length=140)
    current_location: str = Field(default="", max_length=200)
    stage_index: int = Field(default=0, ge=0, le=4)
    status_note: str = Field(default="", max_length=600)
    is_delayed: bool = False
    delay_note: str = Field(default="", max_length=300)
    loaded_date: str = Field(default="", max_length=32)
    eta_date: str = Field(default="", max_length=32)
    eta_window: str = Field(default="", max_length=64)
    vehicle_plate: str = Field(default="", max_length=48)
    show_vehicle_to_customer: bool = True
    driver_name: str = Field(default="", max_length=120)
    driver_phone: str = Field(default="", max_length=48)
    show_driver_to_customer: bool = False


class CargoUpdateRequest(BaseModel):
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    cargo_name: Optional[str] = None
    weight_kg: Optional[float] = None
    packages_count: Optional[int] = None
    origin_city: Optional[str] = None
    destination_city: Optional[str] = None
    current_location: Optional[str] = None
    stage_index: Optional[int] = Field(default=None, ge=0, le=4)
    status_note: Optional[str] = None
    is_delayed: Optional[bool] = None
    delay_note: Optional[str] = None
    loaded_date: Optional[str] = None
    eta_date: Optional[str] = None
    eta_window: Optional[str] = None
    vehicle_plate: Optional[str] = None
    show_vehicle_to_customer: Optional[bool] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    show_driver_to_customer: Optional[bool] = None
    is_active: Optional[bool] = None


class AddEventRequest(BaseModel):
    stage_index: Optional[int] = Field(default=None, ge=0, le=4)
    title: str = Field(..., min_length=2, max_length=220)
    location: str = Field(default="", max_length=180)
    note: str = Field(default="", max_length=600)
    eta_date: Optional[str] = None
    is_delayed: Optional[bool] = None
    delay_note: Optional[str] = None


# ---------- Health ----------
@app.get("/health", tags=["Health"])
async def health():
    return {
        "service": "14-tracking",
        "status": "ok",
        "port": config.port,
        "public_track_base_url": config.public_track_base_url,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }


# ---------- PUBLIC CUSTOMER TRACKING ENDPOINT (NO AUTH REQUIRED) ----------
@app.get("/api/v1/tracking/public/{code}", tags=["Public Cargo Tracking"])
async def public_track_cargo(code: str, db: AsyncSession = Depends(get_db)):
    """Public endpoint powering track.uyol.app — returns crystal-clear, customer-safe cargo status."""
    norm = _normalize_code(code)
    if not norm:
        raise HTTPException(status_code=404, detail="Zəhmət olmasa düzgün izləmə kodu daxil edin.")

    cargo = (
        await db.execute(
            select(TrackedCargo).where(
                func.upper(TrackedCargo.tracking_code) == norm,
                TrackedCargo.is_active.is_(True),
            )
        )
    ).scalar_one_or_none()
    if not cargo:
        raise HTTPException(
            status_code=404,
            detail=f"«{norm}» izləmə kodu tapılmadı. Zəhmət olmasa kodu yoxlayın və ya daşıyıcı şirkətlə əlaqə saxlayın.",
        )

    cargo.view_count = int(cargo.view_count or 0) + 1
    cargo.last_viewed_at = _utcnow()
    await db.commit()

    events = (
        await db.execute(
            select(CargoTrackingEvent)
            .where(CargoTrackingEvent.cargo_id == cargo.id)
            .order_by(desc(CargoTrackingEvent.event_time))
        )
    ).scalars().all()
    profile = (
        await db.execute(
            select(TrackingCompanyProfile).where(TrackingCompanyProfile.tenant_id == cargo.tenant_id)
        )
    ).scalar_one_or_none()

    return _serialize_cargo_public(cargo, events, profile)


# ---------- ERP AUTHENTICATED MANAGEMENT ENDPOINTS ----------
@app.get("/api/v1/tracking/profile", tags=["Tracking: Company Profile"])
async def get_company_profile(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.cargos.view", "Yük izləmə bölməsinə baxmaq üçün icazəniz yoxdur.")
    prof = (
        await db.execute(
            select(TrackingCompanyProfile).where(TrackingCompanyProfile.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not prof:
        return {
            "tenant_id": actor["tenant_id"],
            "company_name": actor.get("company_name") or "UYOL Logistics",
            "support_phone": "",
            "whatsapp_number": "",
            "support_email": "",
            "website_url": "",
            "support_hours": "B.e. – Şənbə, 09:00 – 19:00",
            "welcome_note": "Yükünüzlə bağlı hər hansı sualınız varsa, bir kliklə WhatsApp və ya telefon vasitəsilə əlaqə saxlayın.",
            "public_track_base_url": config.public_track_base_url,
        }
    return {
        "tenant_id": prof.tenant_id,
        "company_name": prof.company_name,
        "support_phone": prof.support_phone,
        "whatsapp_number": prof.whatsapp_number,
        "support_email": prof.support_email,
        "website_url": prof.website_url,
        "support_hours": prof.support_hours,
        "welcome_note": prof.welcome_note,
        "public_track_base_url": config.public_track_base_url,
    }


@app.put("/api/v1/tracking/profile", tags=["Tracking: Company Profile"])
async def save_company_profile(
    body: CompanyProfileUpdate,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.settings.manage", "Dəstək kartını yeniləmək üçün «tracking.settings.manage» icazəsi tələb olunur.")
    prof = (
        await db.execute(
            select(TrackingCompanyProfile).where(TrackingCompanyProfile.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not prof:
        prof = TrackingCompanyProfile(tenant_id=actor["tenant_id"])
        db.add(prof)
    prof.company_name = body.company_name.strip() or "UYOL Logistics"
    prof.support_phone = body.support_phone.strip()
    prof.whatsapp_number = body.whatsapp_number.strip()
    prof.support_email = body.support_email.strip()
    prof.website_url = body.website_url.strip()
    prof.support_hours = body.support_hours.strip()
    prof.welcome_note = body.welcome_note.strip()
    await db.commit()
    return {"saved": True, "company_name": prof.company_name}


@app.get("/api/v1/tracking/cargos", tags=["Tracking: Cargos"])
async def list_tracked_cargos(
    request: Request,
    search: str = Query(default=""),
    stage: Optional[int] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.cargos.view", "Yük izləmə kodlarına baxmaq üçün «tracking.cargos.view» icazəsi tələb olunur.")
    stmt = select(TrackedCargo).where(TrackedCargo.tenant_id == actor["tenant_id"])
    if stage is not None:
        stmt = stmt.where(TrackedCargo.stage_index == stage)
    rows = (await db.execute(stmt.order_by(desc(TrackedCargo.updated_at)))).scalars().all()
    q = search.strip().lower()
    if q:
        rows = [
            c
            for c in rows
            if q in (c.tracking_code or "").lower()
            or q in (c.customer_name or "").lower()
            or q in (c.origin_city or "").lower()
            or q in (c.destination_city or "").lower()
            or q in (c.cargo_name or "").lower()
            or q in (c.vehicle_plate or "").lower()
        ]
    return {
        "total": len(rows),
        "stages": CUSTOMER_STAGES,
        "public_track_base_url": config.public_track_base_url,
        "cargos": [_serialize_cargo_internal(c) for c in rows],
    }


@app.get("/api/v1/tracking/cargos/{cargo_id}", tags=["Tracking: Cargos"])
async def get_tracked_cargo(
    cargo_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.cargos.view", "Yük izləmə kartına baxmaq üçün icazəniz yoxdur.")
    c = (
        await db.execute(
            select(TrackedCargo).where(TrackedCargo.id == cargo_id, TrackedCargo.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Yük izləmə kartı tapılmadı.")
    evs = (
        await db.execute(
            select(CargoTrackingEvent)
            .where(CargoTrackingEvent.cargo_id == c.id)
            .order_by(desc(CargoTrackingEvent.event_time))
        )
    ).scalars().all()
    return _serialize_cargo_internal(c, evs)


@app.post("/api/v1/tracking/cargos", status_code=201, tags=["Tracking: Cargos"])
async def create_tracked_cargo(
    body: CargoCreateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.cargos.manage", "Yeni yük izləmə kodu yaratmaq üçün «tracking.cargos.manage» icazəsi tələb olunur.")

    code = _normalize_code(body.tracking_code) if body.tracking_code.strip() else ""
    if not code:
        for _ in range(10):
            cand = _generate_tracking_code()
            exists = (await db.execute(select(TrackedCargo.id).where(TrackedCargo.tracking_code == cand))).first()
            if not exists:
                code = cand
                break
    else:
        dup = (await db.execute(select(TrackedCargo.id).where(TrackedCargo.tracking_code == code))).first()
        if dup:
            raise HTTPException(status_code=409, detail=f"«{code}» izləmə kodu artıq mövcuddur.")

    st = _stage_info(body.stage_index)
    cur_loc = body.current_location.strip() or body.origin_city.strip()
    cargo = TrackedCargo(
        tenant_id=actor["tenant_id"],
        tracking_code=code,
        source_type="manual",
        customer_name=body.customer_name.strip(),
        customer_phone=body.customer_phone.strip(),
        cargo_name=body.cargo_name.strip() or "Kommersiya yükü",
        weight_kg=body.weight_kg,
        packages_count=body.packages_count,
        origin_city=body.origin_city.strip(),
        destination_city=body.destination_city.strip(),
        current_location=cur_loc,
        stage_index=st["index"],
        status_note=body.status_note.strip() or st["desc_az"],
        is_delayed=body.is_delayed,
        delay_note=body.delay_note.strip(),
        loaded_date=body.loaded_date.strip(),
        eta_date=body.eta_date.strip(),
        eta_window=body.eta_window.strip(),
        vehicle_plate=body.vehicle_plate.strip().upper(),
        show_vehicle_to_customer=body.show_vehicle_to_customer,
        driver_name=body.driver_name.strip(),
        driver_phone=body.driver_phone.strip(),
        show_driver_to_customer=body.show_driver_to_customer,
        created_by_name=actor["actor_name"],
    )
    db.add(cargo)
    await db.flush()

    ev = CargoTrackingEvent(
        tenant_id=actor["tenant_id"],
        cargo_id=cargo.id,
        stage_index=st["index"],
        title=st["label_az"],
        location=cur_loc,
        note=body.status_note.strip() or f"{body.origin_city.strip()} → {body.destination_city.strip()} marşrutu üzrə izləmə açıldı.",
        created_by_name=actor["actor_name"],
    )
    db.add(ev)
    await db.commit()
    await db.refresh(cargo)
    return _serialize_cargo_internal(cargo, [ev])


@app.post("/api/v1/tracking/cargos/import-road", tags=["Tracking: Cargos"])
async def import_from_road_trips(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """1-click sync: imports active Road trips into customer-facing tracking cards (without leaking any prices!)."""
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.cargos.manage", "Road reyslərindən izləmə gətirmək üçün «tracking.cargos.manage» icazəsi tələb olunur.")

    headers: dict[str, str] = {
        "X-Internal-Sync-Secret": config.internal_sync_secret,
        "X-Tenant-Id": actor["tenant_id"],
    }
    if actor.get("raw_token"):
        headers["Authorization"] = f"Bearer {actor['raw_token']}"

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(f"{config.logistics_service_url.rstrip('/')}/api/v1/road/tables/trips", headers=headers)
        if r.status_code >= 400:
            raise HTTPException(status_code=502, detail=f"Logistika servisindən reyslər oxunmadı (HTTP {r.status_code}).")
        rows = r.json().get("rows") or []
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Logistika servisinə qoşulmaq olmadı: {exc}") from exc

    created = 0
    updated = 0
    for row in rows:
        ref_id = str(row.get("id") or "").strip()
        if not ref_id:
            continue
        route = str(row.get("route") or "")
        parts = [p.strip() for p in route.split("→")]
        origin = parts[0] if len(parts) > 0 and parts[0] != "-" else "Çıxış nöqtəsi"
        dest = parts[1] if len(parts) > 1 and parts[1] != "-" else "Təyinat nöqtəsi"
        stage_idx = _map_road_stage_to_customer_stage(str(row.get("stage") or ""))
        st = _stage_info(stage_idx)
        truck = str(row.get("truck") or "").strip()
        if truck == "-":
            truck = ""
        drv = str(row.get("driver") or "").strip()
        if drv == "-":
            drv = ""
        cargo_nm = str(row.get("cargo") or "").strip()
        if not cargo_nm or cargo_nm == "-":
            cargo_nm = "Kommersiya yükü"

        existing = (
            await db.execute(
                select(TrackedCargo).where(
                    TrackedCargo.tenant_id == actor["tenant_id"],
                    TrackedCargo.source_type == "road",
                    TrackedCargo.source_ref_id == ref_id,
                )
            )
        ).scalar_one_or_none()

        if existing:
            if existing.stage_index != stage_idx:
                existing.stage_index = stage_idx
                existing.status_note = st["desc_az"]
                db.add(
                    CargoTrackingEvent(
                        tenant_id=actor["tenant_id"],
                        cargo_id=existing.id,
                        stage_index=stage_idx,
                        title=st["label_az"],
                        location=existing.current_location or (dest if stage_idx == 4 else origin),
                        note="Road reys mərhələsi ilə avtomatik yeniləndi.",
                        created_by_name=actor["actor_name"],
                    )
                )
            if truck:
                existing.vehicle_plate = truck
            if drv:
                existing.driver_name = drv
            updated += 1
        else:
            code = _generate_tracking_code()
            while (await db.execute(select(TrackedCargo.id).where(TrackedCargo.tracking_code == code))).first():
                code = _generate_tracking_code()
            c = TrackedCargo(
                tenant_id=actor["tenant_id"],
                tracking_code=code,
                source_type="road",
                source_ref_id=ref_id,
                customer_name=str(row.get("client") or "Müştəri"),
                cargo_name=cargo_nm,
                origin_city=origin,
                destination_city=dest,
                current_location=dest if stage_idx == 4 else origin,
                stage_index=stage_idx,
                status_note=st["desc_az"],
                loaded_date=str(row.get("load_date") or "").replace("-", "").strip() and str(row.get("load_date") or ""),
                vehicle_plate=truck,
                driver_name=drv,
                created_by_name=actor["actor_name"],
            )
            db.add(c)
            await db.flush()
            db.add(
                CargoTrackingEvent(
                    tenant_id=actor["tenant_id"],
                    cargo_id=c.id,
                    stage_index=stage_idx,
                    title=st["label_az"],
                    location=origin,
                    note=f"Reys #{ref_id} üzrə müştəri izləmə kodu yaradıldı.",
                    created_by_name=actor["actor_name"],
                )
            )
            created += 1

    await db.commit()
    return {"ok": True, "created": created, "updated": updated, "total_road_trips": len(rows)}


@app.patch("/api/v1/tracking/cargos/{cargo_id}", tags=["Tracking: Cargos"])
async def update_tracked_cargo(
    cargo_id: str,
    body: CargoUpdateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.events.update", "Yük statusunu yeniləmək üçün «tracking.events.update» icazəsi tələb olunur.")
    c = (
        await db.execute(
            select(TrackedCargo).where(TrackedCargo.id == cargo_id, TrackedCargo.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Yük izləmə kartı tapılmadı.")

    old_stage = c.stage_index
    old_loc = c.current_location
    for field, val in body.model_dump(exclude_none=True).items():
        setattr(c, field, val.strip() if isinstance(val, str) else val)

    # Automatically append a clean timeline entry when stage or location changes
    if (body.stage_index is not None and body.stage_index != old_stage) or (
        body.current_location is not None and body.current_location.strip() and body.current_location.strip() != old_loc
    ):
        st = _stage_info(c.stage_index)
        db.add(
            CargoTrackingEvent(
                tenant_id=actor["tenant_id"],
                cargo_id=c.id,
                stage_index=c.stage_index,
                title=st["label_az"],
                location=c.current_location,
                note=c.status_note or st["desc_az"],
                created_by_name=actor["actor_name"],
            )
        )

    await db.commit()
    await db.refresh(c)
    evs = (
        await db.execute(
            select(CargoTrackingEvent).where(CargoTrackingEvent.cargo_id == c.id).order_by(desc(CargoTrackingEvent.event_time))
        )
    ).scalars().all()
    return _serialize_cargo_internal(c, evs)


@app.post("/api/v1/tracking/cargos/{cargo_id}/events", status_code=201, tags=["Tracking: Events"])
async def add_cargo_event(
    cargo_id: str,
    body: AddEventRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.events.update", "Yeni mərhələ əlavə etmək üçün «tracking.events.update» icazəsi tələb olunur.")
    c = (
        await db.execute(
            select(TrackedCargo).where(TrackedCargo.id == cargo_id, TrackedCargo.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Yük izləmə kartı tapılmadı.")

    eff_stage = body.stage_index if body.stage_index is not None else c.stage_index
    c.stage_index = eff_stage
    if body.location.strip():
        c.current_location = body.location.strip()
    if body.note.strip():
        c.status_note = body.note.strip()
    if body.eta_date is not None:
        c.eta_date = body.eta_date.strip()
    if body.is_delayed is not None:
        c.is_delayed = body.is_delayed
    if body.delay_note is not None:
        c.delay_note = body.delay_note.strip()

    ev = CargoTrackingEvent(
        tenant_id=actor["tenant_id"],
        cargo_id=c.id,
        stage_index=eff_stage,
        title=body.title.strip(),
        location=body.location.strip() or c.current_location,
        note=body.note.strip(),
        created_by_name=actor["actor_name"],
    )
    db.add(ev)
    await db.commit()
    await db.refresh(c)
    evs = (
        await db.execute(
            select(CargoTrackingEvent).where(CargoTrackingEvent.cargo_id == c.id).order_by(desc(CargoTrackingEvent.event_time))
        )
    ).scalars().all()
    return _serialize_cargo_internal(c, evs)


@app.delete("/api/v1/tracking/cargos/{cargo_id}", tags=["Tracking: Cargos"])
async def delete_tracked_cargo(
    cargo_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "tracking.cargos.manage", "İzləmə kartını silmək üçün «tracking.cargos.manage» icazəsi tələb olunur.")
    c = (
        await db.execute(
            select(TrackedCargo).where(TrackedCargo.id == cargo_id, TrackedCargo.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Yük izləmə kartı tapılmadı.")
    await db.delete(c)
    await db.commit()
    return {"deleted": True, "id": cargo_id}

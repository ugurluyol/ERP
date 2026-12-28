from __future__ import annotations

import csv
import hashlib
import io
import re
import secrets
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_security import hash_token
from app.central_account_client import central_account_client
from app.config import config
from app.database import get_db
from app.models import AdminAuthSession, AdminUserAccount, LandingAnalyticsEvent, LandingLead

router = APIRouter(tags=["Landing Page: Leads & Analytics"])

VALID_LEAD_STATUSES = ("new", "contacted", "qualified", "converted", "rejected")
VALID_EVENT_TYPES = {
    "page_view",
    "cta_click",
    "login_click",
    "section_view",
    "lang_switch",
    "form_start",
    "lead_submitted",
}
PLATFORM_ADMIN_ROLES = {"SUPER_ADMIN", "ERP_ADMIN", "UYOL_ADMIN", "ADMIN"}
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
PHONE_RE = re.compile(r"^\+?[\d\s().-]+$")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime | None) -> datetime:
    if dt is None:
        return _utcnow()
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "").strip()
    if xff:
        return xff.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return str(request.client.host)[:64]
    return ""


def _hash_ip(ip: str) -> str:
    if not ip:
        return ""
    return hashlib.sha256(ip.encode("utf-8")).hexdigest()[:24]


def _detect_device(ua: str, explicit: str = "") -> str:
    cleaned = (explicit or "").strip().lower()
    if cleaned in ("mobile", "tablet", "desktop"):
        return cleaned
    low = (ua or "").lower()
    if any(k in low for k in ("ipad", "tablet", "playbook", "silk")):
        return "tablet"
    if any(k in low for k in ("mobi", "android", "iphone", "ipod", "blackberry", "windows phone")):
        return "mobile"
    return "desktop"


def _normalize_referrer(raw: str) -> str:
    val = (raw or "").strip()
    if not val:
        return "Direct"
    try:
        parsed = urlparse(val)
        host = (parsed.netloc or "").lower().strip()
        if host.startswith("www."):
            host = host[4:]
        return host or val[:120]
    except Exception:
        return val[:120]


def _serialize_lead(lead: LandingLead) -> dict[str, Any]:
    return {
        "id": lead.id,
        "company_name": lead.company_name,
        "company": lead.company_name,
        "email": lead.email,
        "phone": lead.phone,
        "monthly_trips": int(lead.monthly_trips or 0),
        "trips": int(lead.monthly_trips or 0),
        "lang": lead.lang or "AZ",
        "status": lead.status or "new",
        "admin_notes": lead.admin_notes or "",
        "assigned_to": lead.assigned_to or "",
        "source": lead.source or "logistics.uyol.app",
        "utm_source": lead.utm_source or "",
        "utm_medium": lead.utm_medium or "",
        "utm_campaign": lead.utm_campaign or "",
        "referrer": lead.referrer or "",
        "visitor_id": lead.visitor_id or "",
        "created_at": _as_utc(lead.created_at).isoformat(),
        "updated_at": _as_utc(lead.updated_at).isoformat(),
    }


async def _require_platform_admin(
    authorization: Optional[str] = Header(default=None),
    x_service_key: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """
    Authenticates requests from `admin.uyol.app` (Main UYOL Admin Panel) or server-to-server clients:
      1. `X-Service-Key` matching `CENTRAL_ACCOUNT_SERVICE_KEY` (when configured)
      2. `X-Internal-Sync-Secret` matching `INTERNAL_SYNC_SECRET`
      3. `Authorization: Bearer <token>` belonging to a local `super_admin` session OR a verified
         `accounts.uyol.app` token with role in {SUPER_ADMIN, ERP_ADMIN, UYOL_ADMIN, ADMIN}.
    """
    configured_svc_key = (config.central_account_service_key or "").strip()
    if configured_svc_key and x_service_key and secrets.compare_digest(x_service_key.strip(), configured_svc_key):
        return {"actor": "service-client", "role": "SERVICE"}

    configured_internal = (config.internal_sync_secret or "").strip()
    if (
        configured_internal
        and x_internal_sync_secret
        and secrets.compare_digest(x_internal_sync_secret.strip(), configured_internal)
    ):
        return {"actor": "internal-sync", "role": "SERVICE"}

    raw_auth = (authorization or "").strip()
    if not raw_auth.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin Panel girişi üçün Bearer token və ya X-Service-Key tələb olunur.",
        )

    token = raw_auth[7:].strip()
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Boş Bearer token.")

    # 1) Fast path: local ERP AdminAuthSession (super_admin)
    token_digest = hash_token(token)
    sess = (
        await db.execute(
            select(AdminAuthSession).where(
                AdminAuthSession.token_hash == token_digest,
                AdminAuthSession.is_revoked.is_(False),
            )
        )
    ).scalar_one_or_none()
    if sess is not None and _as_utc(sess.expires_at) > _utcnow():
        user = (
            await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == sess.user_id))
        ).scalar_one_or_none()
        if user is not None and user.status == "active":
            if user.role_code == "super_admin" or user.account_tier == "super_admin":
                return {"actor": user.email, "role": "SUPER_ADMIN"}
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bu bölmə yalnız platforma administratorları (SUPER_ADMIN / ERP_ADMIN) üçündür.",
            )

    # 2) Central Account verification (accounts.uyol.app token used directly by admin.uyol.app)
    if config.central_account_enabled:
        verify_res = await central_account_client.verify_token(token)
        if verify_res.get("ok"):
            data = verify_res.get("data") or {}
            account = data.get("account") or data
            raw_roles = account.get("roles") or data.get("roles") or []
            role_names: set[str] = set()
            for r in raw_roles:
                if isinstance(r, dict):
                    rn = str(r.get("role") or r.get("roleName") or r.get("role_name") or "").strip().upper()
                    if rn:
                        role_names.add(rn)
                elif isinstance(r, str) and r.strip():
                    role_names.add(r.strip().upper())

            if role_names & PLATFORM_ADMIN_ROLES:
                actor_email = str(account.get("email") or account.get("uid") or "admin").strip()
                return {"actor": actor_email, "role": sorted(role_names & PLATFORM_ADMIN_ROLES)[0]}

            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Landing statistikası və müraciətləri yalnız SUPER_ADMIN / ERP_ADMIN görə bilər.",
            )

    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token etibarsızdır və ya vaxtı bitib.")


# ============================================================================
# SCHEMAS
# ============================================================================
class PublicLandingEventIn(BaseModel):
    event_type: str = Field(..., min_length=2, max_length=40)
    visitor_id: str = Field(default="", max_length=80)
    session_id: str = Field(default="", max_length=80)
    path: str = Field(default="/", max_length=200)
    lang: str = Field(default="AZ", max_length=16)
    section: str = Field(default="", max_length=64)
    label: str = Field(default="", max_length=120)
    referrer: str = Field(default="", max_length=400)
    utm_source: str = Field(default="", max_length=120)
    utm_medium: str = Field(default="", max_length=120)
    utm_campaign: str = Field(default="", max_length=120)
    device_type: str = Field(default="", max_length=24)
    metadata: dict[str, Any] = Field(default_factory=dict)


class PublicLandingLeadIn(BaseModel):
    company: Optional[str] = Field(default=None, max_length=160)
    company_name: Optional[str] = Field(default=None, max_length=160)
    email: str = Field(..., max_length=180)
    phone: str = Field(..., max_length=48)
    trips: Optional[int] = Field(default=None)
    monthly_trips: Optional[int] = Field(default=None)
    lang: str = Field(default="AZ", max_length=16)
    source: str = Field(default="logistics.uyol.app", max_length=80)
    utm_source: str = Field(default="", max_length=120)
    utm_medium: str = Field(default="", max_length=120)
    utm_campaign: str = Field(default="", max_length=120)
    referrer: str = Field(default="", max_length=400)
    visitor_id: str = Field(default="", max_length=80)
    session_id: str = Field(default="", max_length=80)


class AdminLeadPatch(BaseModel):
    status: Optional[str] = None
    admin_notes: Optional[str] = None
    assigned_to: Optional[str] = None


# ============================================================================
# PUBLIC ENDPOINTS (Called directly by logistics.uyol.app landing page)
# ============================================================================
@router.post("/api/v1/public/landing/events", status_code=status.HTTP_201_CREATED)
async def record_public_landing_event(
    body: PublicLandingEventIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    ev_type = body.event_type.strip().lower()
    if ev_type not in VALID_EVENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Etibarsız event_type. İcazə verilənlər: {', '.join(sorted(VALID_EVENT_TYPES))}",
        )

    ua = (request.headers.get("user-agent") or "")[:320]
    ip = _client_ip(request)
    ev = LandingAnalyticsEvent(
        event_type=ev_type,
        visitor_id=(body.visitor_id or "").strip()[:80],
        session_id=(body.session_id or "").strip()[:80],
        path=(body.path or "/").strip()[:200],
        lang=(body.lang or "AZ").strip().upper()[:16],
        section=(body.section or "").strip()[:64],
        label=(body.label or "").strip()[:120],
        referrer=(body.referrer or "").strip()[:400],
        utm_source=(body.utm_source or "").strip()[:120],
        utm_medium=(body.utm_medium or "").strip()[:120],
        utm_campaign=(body.utm_campaign or "").strip()[:120],
        device_type=_detect_device(ua, body.device_type),
        user_agent=ua,
        ip_hash=_hash_ip(ip),
        metadata_json=body.metadata or {},
    )
    db.add(ev)
    await db.commit()
    await db.refresh(ev)
    return {"recorded": True, "id": ev.id}


@router.post("/api/v1/public/landing/leads", status_code=status.HTTP_201_CREATED)
async def submit_public_landing_lead(
    body: PublicLandingLeadIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    company = re.sub(r"\s+", " ", (body.company or body.company_name or "")).strip()
    email = (body.email or "").strip().lower()
    phone = (body.phone or "").strip()
    trips_val = body.trips if body.trips is not None else body.monthly_trips

    if not company:
        raise HTTPException(status_code=422, detail="Şirkətin adı mütləqdir.")
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="E-poçt ünvanı düzgün deyil.")

    digits = re.sub(r"\D", "", phone)
    if not PHONE_RE.match(phone) or len(digits) < 9 or len(digits) > 15:
        raise HTTPException(status_code=422, detail="Mobil nömrəni ölkə kodu ilə düzgün daxil edin.")

    if trips_val is None or trips_val < 1 or trips_val > 999_999:
        raise HTTPException(status_code=422, detail="Orta aylıq reys sayı 1 ilə 999999 arasında tam ədəd olmalıdır.")

    ua = (request.headers.get("user-agent") or "")[:320]
    ip = _client_ip(request)
    lang = (body.lang or "AZ").strip().upper()[:16]

    lead = LandingLead(
        company_name=company[:160],
        email=email[:180],
        phone=phone[:48],
        monthly_trips=int(trips_val),
        lang=lang,
        status="new",
        source=(body.source or "logistics.uyol.app").strip()[:80],
        utm_source=(body.utm_source or "").strip()[:120],
        utm_medium=(body.utm_medium or "").strip()[:120],
        utm_campaign=(body.utm_campaign or "").strip()[:120],
        referrer=(body.referrer or "").strip()[:400],
        visitor_id=(body.visitor_id or "").strip()[:80],
        ip_address=ip,
        user_agent=ua,
    )
    db.add(lead)
    await db.flush()

    # Keep conversion funnel 100% consistent by recording lead_submitted event
    db.add(
        LandingAnalyticsEvent(
            event_type="lead_submitted",
            visitor_id=lead.visitor_id,
            session_id=(body.session_id or "").strip()[:80],
            path="/",
            lang=lang,
            section="muraciet",
            label=lead.company_name[:120],
            referrer=lead.referrer,
            utm_source=lead.utm_source,
            utm_medium=lead.utm_medium,
            utm_campaign=lead.utm_campaign,
            device_type=_detect_device(ua),
            user_agent=ua,
            ip_hash=_hash_ip(ip),
            metadata_json={"lead_id": lead.id, "monthly_trips": lead.monthly_trips},
        )
    )
    await db.commit()
    await db.refresh(lead)

    return {
        "received": True,
        "id": lead.id,
        "status": lead.status,
        "created_at": _as_utc(lead.created_at).isoformat(),
    }


# ============================================================================
# ADMIN PANEL ENDPOINTS (Consumed by admin.uyol.app)
# ============================================================================
@router.get("/api/v1/admin/landing/stats")
async def get_admin_landing_stats(
    days: int = Query(default=30, ge=1, le=365),
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    now = _utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    period_start = (today_start - timedelta(days=days - 1))
    d7_start = today_start - timedelta(days=6)
    d30_start = today_start - timedelta(days=29)

    all_events = (await db.execute(select(LandingAnalyticsEvent))).scalars().all()
    all_leads = (
        await db.execute(select(LandingLead).order_by(desc(LandingLead.created_at)))
    ).scalars().all()

    total_views = 0
    period_views = 0
    today_views = 0
    views_7d = 0
    views_30d = 0
    cta_clicks = 0
    login_clicks = 0
    form_starts = 0

    visitors_all: set[str] = set()
    visitors_period: set[str] = set()

    daily_views: dict[str, int] = defaultdict(int)
    daily_visitors: dict[str, set[str]] = defaultdict(set)
    daily_cta: dict[str, int] = defaultdict(int)
    daily_login: dict[str, int] = defaultdict(int)
    daily_leads: dict[str, int] = defaultdict(int)

    lang_views: dict[str, int] = defaultdict(int)
    device_views: dict[str, int] = defaultdict(int)
    referrer_views: dict[str, int] = defaultdict(int)
    utm_views: dict[str, int] = defaultdict(int)
    section_views: dict[str, int] = defaultdict(int)

    for ev in all_events:
        ts = _as_utc(ev.created_at)
        day_key = ts.strftime("%Y-%m-%d")
        visitor_key = (ev.visitor_id or ev.ip_hash or ev.id).strip()
        in_period = ts >= period_start

        if ev.event_type == "page_view":
            total_views += 1
            if visitor_key:
                visitors_all.add(visitor_key)
            if ts >= today_start:
                today_views += 1
            if ts >= d7_start:
                views_7d += 1
            if ts >= d30_start:
                views_30d += 1
            if in_period:
                period_views += 1
                if visitor_key:
                    visitors_period.add(visitor_key)
                    daily_visitors[day_key].add(visitor_key)
                daily_views[day_key] += 1
                lang_views[(ev.lang or "AZ").upper()] += 1
                device_views[(ev.device_type or "desktop").lower()] += 1
                referrer_views[_normalize_referrer(ev.referrer)] += 1
                if ev.utm_source:
                    utm_views[ev.utm_source] += 1
        elif ev.event_type == "cta_click" and in_period:
            cta_clicks += 1
            daily_cta[day_key] += 1
        elif ev.event_type == "login_click" and in_period:
            login_clicks += 1
            daily_login[day_key] += 1
        elif ev.event_type == "form_start" and in_period:
            form_starts += 1
        elif ev.event_type == "section_view" and in_period and ev.section:
            section_views[ev.section] += 1

    status_counts = {s: 0 for s in VALID_LEAD_STATUSES}
    lang_leads: dict[str, int] = defaultdict(int)
    utm_leads: dict[str, int] = defaultdict(int)
    period_leads = 0
    total_trips = 0
    active_potential_trips = 0

    for lead in all_leads:
        st = lead.status if lead.status in status_counts else "new"
        status_counts[st] += 1
        total_trips += int(lead.monthly_trips or 0)
        if st != "rejected":
            active_potential_trips += int(lead.monthly_trips or 0)

        ts = _as_utc(lead.created_at)
        if ts >= period_start:
            period_leads += 1
            daily_leads[ts.strftime("%Y-%m-%d")] += 1
            lang_leads[(lead.lang or "AZ").upper()] += 1
            if lead.utm_source:
                utm_leads[lead.utm_source] += 1

    # Zero-filled chronological daily series
    daily_series = []
    for i in range(days):
        d = (period_start + timedelta(days=i)).strftime("%Y-%m-%d")
        daily_series.append(
            {
                "date": d,
                "views": daily_views[d],
                "unique_visitors": len(daily_visitors[d]),
                "cta_clicks": daily_cta[d],
                "login_clicks": daily_login[d],
                "leads": daily_leads[d],
            }
        )

    all_langs = sorted(set(lang_views.keys()) | set(lang_leads.keys()))
    language_breakdown = [
        {"lang": lg, "views": lang_views[lg], "leads": lang_leads[lg]}
        for lg in sorted(all_langs, key=lambda x: (-lang_views[x], -lang_leads[x], x))
    ]

    device_total = sum(device_views.values()) or 1
    device_breakdown = [
        {
            "device_type": dev,
            "views": cnt,
            "pct": round((cnt / device_total) * 100, 1),
        }
        for dev, cnt in sorted(device_views.items(), key=lambda x: -x[1])
    ]

    top_referrers = [
        {"referrer": ref, "views": cnt}
        for ref, cnt in sorted(referrer_views.items(), key=lambda x: -x[1])[:10]
    ]

    all_utms = set(utm_views.keys()) | set(utm_leads.keys())
    utm_sources = [
        {"utm_source": u, "views": utm_views[u], "leads": utm_leads[u]}
        for u in sorted(all_utms, key=lambda x: (-utm_leads[x], -utm_views[x], x))[:10]
    ]

    top_sections = [
        {"section": sec, "views": cnt}
        for sec, cnt in sorted(section_views.items(), key=lambda x: -x[1])
    ]

    conversion_rate_pct = round((period_leads / period_views) * 100, 2) if period_views > 0 else 0.0
    avg_monthly_trips = round(total_trips / len(all_leads), 1) if all_leads else 0.0

    return {
        "source": "logistics.uyol.app",
        "period_days": days,
        "generated_at": now.isoformat(),
        "summary": {
            "total_views": total_views,
            "period_views": period_views,
            "today_views": today_views,
            "views_7d": views_7d,
            "views_30d": views_30d,
            "unique_visitors": len(visitors_period),
            "unique_visitors_all_time": len(visitors_all),
            "cta_clicks": cta_clicks,
            "login_clicks": login_clicks,
            "form_starts": form_starts,
            "total_leads": len(all_leads),
            "period_leads": period_leads,
            "new_leads": status_counts["new"],
            "contacted_leads": status_counts["contacted"],
            "qualified_leads": status_counts["qualified"],
            "converted_leads": status_counts["converted"],
            "rejected_leads": status_counts["rejected"],
            "conversion_rate_pct": conversion_rate_pct,
            "avg_monthly_trips": avg_monthly_trips,
            "total_potential_monthly_trips": active_potential_trips,
        },
        "status_breakdown": status_counts,
        "daily_series": daily_series,
        "language_breakdown": language_breakdown,
        "device_breakdown": device_breakdown,
        "top_referrers": top_referrers,
        "utm_sources": utm_sources,
        "top_sections": top_sections,
        "recent_leads": [_serialize_lead(l) for l in all_leads[:5]],
    }


@router.get("/api/v1/admin/landing/leads")
async def list_admin_landing_leads(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    lang: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    all_rows = (
        await db.execute(select(LandingLead).order_by(desc(LandingLead.created_at)))
    ).scalars().all()

    counts_by_status = {s: 0 for s in VALID_LEAD_STATUSES}
    for r in all_rows:
        st = r.status if r.status in counts_by_status else "new"
        counts_by_status[st] += 1

    filtered = all_rows
    if status_filter and status_filter.strip().lower() != "all":
        sf = status_filter.strip().lower()
        filtered = [r for r in filtered if (r.status or "new").lower() == sf]
    if lang and lang.strip().lower() != "all":
        lf = lang.strip().upper()
        filtered = [r for r in filtered if (r.lang or "AZ").upper() == lf]
    if search and search.strip():
        q = search.strip().lower()
        filtered = [
            r
            for r in filtered
            if q in (r.company_name or "").lower()
            or q in (r.email or "").lower()
            or q in (r.phone or "").lower()
            or q in (r.admin_notes or "").lower()
            or q in (r.assigned_to or "").lower()
        ]

    total = len(filtered)
    page = filtered[offset : offset + limit]
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "counts_by_status": counts_by_status,
        "leads": [_serialize_lead(r) for r in page],
    }


@router.get("/api/v1/admin/landing/leads/export")
async def export_admin_landing_leads_csv(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(select(LandingLead).order_by(desc(LandingLead.created_at)))
    ).scalars().all()
    if status_filter and status_filter.strip().lower() != "all":
        sf = status_filter.strip().lower()
        rows = [r for r in rows if (r.status or "new").lower() == sf]

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "ID",
            "Tarix (UTC)",
            "Şirkət",
            "E-poçt",
            "Mobil Nömrə",
            "Aylıq Reys",
            "Dil",
            "Status",
            "Məsul Şəxs",
            "Qeyd",
            "UTM Source",
            "Referrer",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                r.id,
                _as_utc(r.created_at).isoformat(),
                r.company_name,
                r.email,
                r.phone,
                r.monthly_trips,
                r.lang,
                r.status,
                r.assigned_to or "",
                r.admin_notes or "",
                r.utm_source or "",
                r.referrer or "",
            ]
        )

    return StreamingResponse(
        io.BytesIO(buf.getvalue().encode("utf-8-sig")),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="uyol_landing_leads.csv"'},
    )


@router.get("/api/v1/admin/landing/leads/{lead_id}")
async def get_admin_landing_lead(
    lead_id: str,
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    lead = (await db.execute(select(LandingLead).where(LandingLead.id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Müraciət tapılmadı.")
    return _serialize_lead(lead)


@router.patch("/api/v1/admin/landing/leads/{lead_id}")
async def patch_admin_landing_lead(
    lead_id: str,
    body: AdminLeadPatch,
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    lead = (await db.execute(select(LandingLead).where(LandingLead.id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Müraciət tapılmadı.")

    if body.status is not None:
        st = body.status.strip().lower()
        if st not in VALID_LEAD_STATUSES:
            raise HTTPException(
                status_code=422,
                detail=f"Etibarsız status. İcazə verilənlər: {', '.join(VALID_LEAD_STATUSES)}",
            )
        lead.status = st
    if body.admin_notes is not None:
        lead.admin_notes = body.admin_notes.strip()
    if body.assigned_to is not None:
        lead.assigned_to = body.assigned_to.strip()[:160]

    lead.updated_at = _utcnow()
    await db.commit()
    await db.refresh(lead)
    return _serialize_lead(lead)


@router.delete("/api/v1/admin/landing/leads/{lead_id}")
async def delete_admin_landing_lead(
    lead_id: str,
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    lead = (await db.execute(select(LandingLead).where(LandingLead.id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Müraciət tapılmadı.")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="00-admin",
        entity_type="landing_lead",
        entity_label="Landing Müraciəti",
        entity_id=lead.id,
        title=f"{lead.full_name} — {lead.company_name or lead.phone or lead.email}",
        subtitle=f"{lead.email} · {lead.phone}",
        obj=lead,
        actor_name=_admin.get("actor_name", "Admin"),
        actor_email=_admin.get("actor_email", ""),
        actor_role=_admin.get("actor_role", "SUPER_ADMIN"),
    )
    await db.delete(lead)
    await db.commit()
    return {"deleted": True, "id": lead_id}

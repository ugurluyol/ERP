from __future__ import annotations

import re
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any
from urllib.parse import unquote

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.html_exporter import render_standalone_html
from app.models import WebPageLead, WebPageRevision, WebPageSite
from app.schemas import LeadStatusUpdateRequest, SiteCreateRequest, SiteUpdateRequest
from app.templates_catalog import BLOCK_BLUEPRINTS, TEMPLATES, THEME_PRESETS, build_site_from_template

router = APIRouter(prefix="/api/v1/webpage", tags=["Web Page Builder"])


def _tenant(req: Request) -> str:
    return req.headers.get("X-Tenant-Id") or config.default_tenant_id


def _actor(req: Request) -> str:
    raw = req.headers.get("X-User-Name") or "İstifadəçi"
    try:
        return unquote(raw)
    except Exception:
        return raw


def _slugify(raw: str) -> str:
    tr = str.maketrans("əğıöşüçƏĞIÖŞÜÇ", "egiosucEGIOUSC")
    s = re.sub(r"[^a-z0-9-]+", "-", raw.translate(tr).lower()).strip("-")
    return s[:64] or "landing-page"


def _serialize_site(s: WebPageSite, leads_count: int = 0) -> dict[str, Any]:
    return {
        "id": s.id,
        "slug": s.slug,
        "public_path": f"/sites/{s.slug}",
        "public_url": f"{config.public_base_url.rstrip('/')}/sites/{s.slug}",
        "title": s.title,
        "tagline": s.tagline,
        "template_key": s.template_key,
        "status": s.status,
        "custom_domain": s.custom_domain,
        "seo_title": s.seo_title,
        "seo_description": s.seo_description,
        "theme": s.theme or {},
        "sections": s.sections or [],
        "views_count": s.views_count,
        "leads_count": leads_count,
        "published_at": s.published_at.isoformat() if s.published_at else None,
        "created_by": s.created_by,
        "created_at": s.created_at.isoformat() if s.created_at else "",
        "updated_at": s.updated_at.isoformat() if s.updated_at else "",
    }


@router.get("/catalog")
async def get_builder_catalog():
    return {
        "templates": TEMPLATES,
        "theme_presets": THEME_PRESETS,
        "block_blueprints": [
            {"type": k, "label": v["label"], "bg_mode": v["bg_mode"], "data": v["data"]}
            for k, v in BLOCK_BLUEPRINTS.items()
        ],
    }


@router.get("/sites")
async def list_sites(request: Request, db: AsyncSession = Depends(get_db)):
    tid = _tenant(request)
    sites = (
        await db.execute(
            select(WebPageSite).where(WebPageSite.tenant_id == tid).order_by(desc(WebPageSite.updated_at))
        )
    ).scalars().all()

    lead_counts_rows = (
        await db.execute(
            select(WebPageLead.site_id, func.count(WebPageLead.id))
            .where(WebPageLead.tenant_id == tid)
            .group_by(WebPageLead.site_id)
        )
    ).all()
    lc_map = {sid: int(cnt) for sid, cnt in lead_counts_rows}

    return {
        "total": len(sites),
        "sites": [_serialize_site(s, leads_count=lc_map.get(s.id, 0)) for s in sites],
    }


@router.post("/sites")
async def create_site(payload: SiteCreateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = _tenant(request)
    actor = _actor(request)
    base_slug = _slugify(payload.slug or payload.title)
    slug = base_slug
    idx = 2
    while (await db.execute(select(WebPageSite.id).where(WebPageSite.slug == slug))).scalar_one_or_none():
        slug = f"{base_slug}-{idx}"
        idx += 1

    theme, sections = build_site_from_template(payload.template_key, payload.title.strip())
    site = WebPageSite(
        tenant_id=tid,
        slug=slug,
        title=payload.title.strip(),
        tagline=payload.tagline.strip(),
        template_key=payload.template_key,
        status="draft",
        custom_domain=payload.custom_domain.strip(),
        seo_title=payload.title.strip(),
        seo_description=payload.tagline.strip() or f"{payload.title.strip()} — rəsmi veb səhifə",
        theme=theme,
        sections=sections,
        created_by=actor,
    )
    db.add(site)
    await db.flush()
    db.add(
        WebPageRevision(
            tenant_id=tid,
            site_id=site.id,
            label="İlkin şablon versiyası",
            theme=deepcopy(theme),
            sections=deepcopy(sections),
            created_by=actor,
        )
    )
    await db.commit()
    await db.refresh(site)
    return {"site": _serialize_site(site)}


@router.get("/sites/{site_id}")
async def get_site(site_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = _tenant(request)
    site = (
        await db.execute(select(WebPageSite).where(WebPageSite.tenant_id == tid, WebPageSite.id == site_id))
    ).scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Səhifə tapılmadı")
    revs = (
        await db.execute(
            select(WebPageRevision)
            .where(WebPageRevision.tenant_id == tid, WebPageRevision.site_id == site.id)
            .order_by(desc(WebPageRevision.created_at))
            .limit(15)
        )
    ).scalars().all()
    lc = (
        await db.execute(select(func.count(WebPageLead.id)).where(WebPageLead.site_id == site.id))
    ).scalar_one()
    return {
        "site": _serialize_site(site, leads_count=int(lc)),
        "revisions": [
            {
                "id": r.id,
                "label": r.label,
                "created_by": r.created_by,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in revs
        ],
    }


@router.patch("/sites/{site_id}")
async def update_site(site_id: str, payload: SiteUpdateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = _tenant(request)
    actor = _actor(request)
    site = (
        await db.execute(select(WebPageSite).where(WebPageSite.tenant_id == tid, WebPageSite.id == site_id))
    ).scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Səhifə tapılmadı")

    if payload.slug is not None:
        new_slug = _slugify(payload.slug)
        if new_slug != site.slug:
            exists = (
                await db.execute(select(WebPageSite.id).where(WebPageSite.slug == new_slug, WebPageSite.id != site.id))
            ).scalar_one_or_none()
            if exists:
                raise HTTPException(status_code=409, detail=f"'{new_slug}' ünvanı artıq istifadə olunur.")
            site.slug = new_slug

    if payload.title is not None:
        site.title = payload.title.strip()
    if payload.tagline is not None:
        site.tagline = payload.tagline.strip()
    if payload.custom_domain is not None:
        site.custom_domain = payload.custom_domain.strip()
    if payload.seo_title is not None:
        site.seo_title = payload.seo_title.strip()
    if payload.seo_description is not None:
        site.seo_description = payload.seo_description.strip()
    if payload.theme is not None:
        site.theme = payload.theme
    if payload.sections is not None:
        site.sections = payload.sections

    if payload.save_revision:
        db.add(
            WebPageRevision(
                tenant_id=tid,
                site_id=site.id,
                label=payload.revision_label.strip() or f"Saxlanıldı ({datetime.now().strftime('%d.%m %H:%M')})",
                theme=deepcopy(site.theme or {}),
                sections=deepcopy(site.sections or []),
                created_by=actor,
            )
        )

    await db.commit()
    await db.refresh(site)
    return {"site": _serialize_site(site)}


@router.post("/sites/{site_id}/publish")
async def publish_or_unpublish_site(
    site_id: str,
    publish: bool = Query(True),
    request: Request = None,  # type: ignore[assignment]
    db: AsyncSession = Depends(get_db),
):
    tid = _tenant(request)
    site = (
        await db.execute(select(WebPageSite).where(WebPageSite.tenant_id == tid, WebPageSite.id == site_id))
    ).scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Səhifə tapılmadı")

    site.status = "published" if publish else "draft"
    if publish:
        site.published_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(site)
    return {"site": _serialize_site(site)}


@router.post("/sites/{site_id}/revisions/{rev_id}/restore")
async def restore_revision(site_id: str, rev_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = _tenant(request)
    site = (
        await db.execute(select(WebPageSite).where(WebPageSite.tenant_id == tid, WebPageSite.id == site_id))
    ).scalar_one_or_none()
    rev = (
        await db.execute(
            select(WebPageRevision).where(
                WebPageRevision.tenant_id == tid,
                WebPageRevision.site_id == site_id,
                WebPageRevision.id == rev_id,
            )
        )
    ).scalar_one_or_none()
    if not site or not rev:
        raise HTTPException(status_code=404, detail="Versiya tapılmadı")

    site.theme = deepcopy(rev.theme or {})
    site.sections = deepcopy(rev.sections or [])
    await db.commit()
    await db.refresh(site)
    return {"site": _serialize_site(site)}


@router.get("/sites/{site_id}/export-html")
async def export_site_html(site_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = _tenant(request)
    site = (
        await db.execute(select(WebPageSite).where(WebPageSite.tenant_id == tid, WebPageSite.id == site_id))
    ).scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Səhifə tapılmadı")

    lead_url = f"{config.public_base_url.rstrip('/')}/svc/webpage/api/v1/webpage/public/{site.slug}/leads"
    html_str = render_standalone_html(_serialize_site(site), lead_endpoint_url=lead_url)
    return HTMLResponse(
        content=html_str,
        headers={"Content-Disposition": f'attachment; filename="{site.slug}.html"'},
    )


@router.delete("/sites/{site_id}")
async def delete_site(site_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = _tenant(request)
    site = (
        await db.execute(select(WebPageSite).where(WebPageSite.tenant_id == tid, WebPageSite.id == site_id))
    ).scalar_one_or_none()
    if not site:
        raise HTTPException(status_code=404, detail="Səhifə tapılmadı")
    await db.delete(site)
    await db.commit()
    return {"deleted": True}


@router.get("/leads")
async def list_leads(
    request: Request,
    site_id: str = Query(""),
    status: str = Query("all"),
    db: AsyncSession = Depends(get_db),
):
    tid = _tenant(request)
    q = select(WebPageLead).where(WebPageLead.tenant_id == tid).order_by(desc(WebPageLead.created_at))
    if site_id:
        q = q.where(WebPageLead.site_id == site_id)
    if status != "all":
        q = q.where(WebPageLead.status == status)
    rows = (await db.execute(q)).scalars().all()
    return {
        "total": len(rows),
        "leads": [
            {
                "id": r.id,
                "site_id": r.site_id,
                "site_slug": r.site_slug,
                "full_name": r.full_name,
                "company_name": r.company_name,
                "phone": r.phone,
                "email": r.email,
                "subject": r.subject,
                "message": r.message,
                "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows
        ],
    }


@router.patch("/leads/{lead_id}")
async def update_lead_status(
    lead_id: str,
    payload: LeadStatusUpdateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = _tenant(request)
    lead = (
        await db.execute(select(WebPageLead).where(WebPageLead.tenant_id == tid, WebPageLead.id == lead_id))
    ).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Müraciət tapılmadı")
    lead.status = payload.status
    await db.commit()
    return {"ok": True, "status": lead.status}

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import WebPageLead, WebPageSite
from app.schemas import PublicLeadCreateRequest

router = APIRouter(prefix="/api/v1/webpage/public", tags=["Public Published Landing Pages"])


@router.get("/{slug}")
async def get_public_site(slug: str, db: AsyncSession = Depends(get_db)):
    """Unauthenticated public endpoint that renders a published landing page at /sites/{slug}."""
    site = (
        await db.execute(select(WebPageSite).where(WebPageSite.slug == slug.strip().lower()))
    ).scalar_one_or_none()
    if not site or site.status != "published":
        raise HTTPException(status_code=404, detail="Bu veb səhifə tapılmadı və ya hələ dərc edilməyib.")

    site.views_count = (site.views_count or 0) + 1
    await db.commit()
    return {
        "site": {
            "id": site.id,
            "slug": site.slug,
            "title": site.title,
            "tagline": site.tagline,
            "seo_title": site.seo_title,
            "seo_description": site.seo_description,
            "theme": site.theme or {},
            "sections": [s for s in (site.sections or []) if s.get("visible", True)],
            "views_count": site.views_count,
        }
    }


@router.post("/{slug}/leads")
async def submit_public_lead(
    slug: str,
    payload: PublicLeadCreateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Unauthenticated public contact/quote form submission from a published landing page."""
    site = (
        await db.execute(select(WebPageSite).where(WebPageSite.slug == slug.strip().lower()))
    ).scalar_one_or_none()
    if not site or site.status != "published":
        raise HTTPException(status_code=404, detail="Səhifə tapılmadı və ya aktiv deyil.")

    lead = WebPageLead(
        tenant_id=site.tenant_id,
        site_id=site.id,
        site_slug=site.slug,
        full_name=payload.full_name.strip(),
        company_name=payload.company_name.strip(),
        phone=payload.phone.strip(),
        email=payload.email.strip(),
        subject=payload.subject.strip(),
        message=payload.message.strip(),
        status="new",
    )
    db.add(lead)
    await db.commit()
    await db.refresh(lead)
    return {"ok": True, "lead_id": lead.id, "message": "Müraciətiniz qəbul edildi! Tezliklə əlaqə saxlayacağıq."}

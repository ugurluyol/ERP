from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field


class SiteCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    slug: str = ""
    tagline: str = ""
    template_key: str = "logistics_pro"
    custom_domain: str = ""


class SiteUpdateRequest(BaseModel):
    title: str | None = None
    slug: str | None = None
    tagline: str | None = None
    custom_domain: str | None = None
    seo_title: str | None = None
    seo_description: str | None = None
    theme: dict[str, Any] | None = None
    sections: list[dict[str, Any]] | None = None
    save_revision: bool = False
    revision_label: str = ""


class PublicLeadCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    company_name: str = ""
    phone: str = ""
    email: str = ""
    subject: str = ""
    message: str = ""


class LeadStatusUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(new|contacted|converted|archived)$")

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_router import get_current_auth
from app.config import config
from app.database import get_db
from app.landing_router import _require_platform_admin
from app.models import (
    AdminAuditLog,
    AdminCompanyConfig,
    AdminLegalEntity,
    AdminUserAccount,
    AdminUserCompanyMembership,
)
from uyol_sdk.permissions import sanitize_permission_keys

router = APIRouter(prefix="/api/v1/admin/companies", tags=["Multi-Company: Legal Entities & Failover"])

ENTITY_COLORS = ["#DDF32C", "#0284C7", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899", "#0D9488", "#EF4444"]


class BankAccountItem(BaseModel):
    bank_name: str = ""
    currency: str = "AZN"
    iban: str = ""
    swift: str = ""
    account_no: str = ""


DEFAULT_DOC_PREFIXES: dict[str, Any] = {
    "invoice": "INV",
    "credit_note": "CN",
    "legal_contract": "MUQ",
    "hr_contract": "EM",
    "customs": "DGK",
    "trip": "ORD",
    "tracking": "UY",
    "act": "AKT",
    "separator": "-",
    "include_year": True,
}


def _normalize_doc_prefixes(raw: Optional[dict[str, Any]]) -> dict[str, Any]:
    out = dict(DEFAULT_DOC_PREFIXES)
    if not isinstance(raw, dict):
        return out
    for k in ("invoice", "credit_note", "legal_contract", "hr_contract", "customs", "trip", "tracking", "act"):
        if k in raw and raw[k] is not None:
            cleaned = re.sub(r"[^A-Za-z0-9_]+", "", str(raw[k]).strip().upper())[:16]
            if cleaned:
                out[k] = cleaned
    sep = str(raw.get("separator") or "-").strip()
    out["separator"] = sep if sep in ("-", "/", ".") else "-"
    if "include_year" in raw:
        out["include_year"] = bool(raw["include_year"])
    return out


class LegalEntityCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=180)
    short_name: str = Field(default="", max_length=80)
    code: str = Field(default="", max_length=24)
    color: str = Field(default="#0284C7", max_length=16)
    voen: str = Field(default="", max_length=48)
    legal_address: str = Field(default="", max_length=280)
    director_name: str = Field(default="", max_length=140)
    country: str = Field(default="Azərbaycan", max_length=64)
    tax_regime: str = Field(default="vat_18", pattern="^(vat_18|simplified|foreign_0|exempt)$")
    annual_tax_limit_azn: float = Field(default=200000.0, ge=0)
    tax_alert_threshold_pct: int = Field(default=85, ge=10, le=100)
    doc_prefix: str = Field(default="", max_length=24)
    doc_prefixes: Optional[dict[str, Any]] = None
    bank_accounts: list[BankAccountItem] = Field(default_factory=list)
    stamp_data_url: str = ""
    signature_data_url: str = ""
    status: str = Field(default="active", pattern="^(active|standby|frozen)$")
    is_default: bool = False
    notes: str = ""


class LegalEntityPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=180)
    short_name: Optional[str] = Field(default=None, max_length=80)
    code: Optional[str] = Field(default=None, max_length=24)
    color: Optional[str] = Field(default=None, max_length=16)
    voen: Optional[str] = Field(default=None, max_length=48)
    legal_address: Optional[str] = Field(default=None, max_length=280)
    director_name: Optional[str] = Field(default=None, max_length=140)
    country: Optional[str] = Field(default=None, max_length=64)
    tax_regime: Optional[str] = Field(default=None, pattern="^(vat_18|simplified|foreign_0|exempt)$")
    annual_tax_limit_azn: Optional[float] = Field(default=None, ge=0)
    tax_alert_threshold_pct: Optional[int] = Field(default=None, ge=10, le=100)
    doc_prefix: Optional[str] = Field(default=None, max_length=24)
    doc_prefixes: Optional[dict[str, Any]] = None
    bank_accounts: Optional[list[BankAccountItem]] = None
    stamp_data_url: Optional[str] = None
    signature_data_url: Optional[str] = None
    status: Optional[str] = Field(default=None, pattern="^(active|standby|frozen)$")
    is_default: Optional[bool] = None
    frozen_reason: Optional[str] = Field(default=None, max_length=300)
    notes: Optional[str] = None


class FailoverRequest(BaseModel):
    from_company_id: str = Field(..., min_length=2, max_length=64)
    to_company_id: str = Field(..., min_length=2, max_length=64)
    reason: str = Field(default="Hüquqi / bank təhlükəsizliyi üçün təcili keçid", max_length=300)


class UserCompanyScopePatch(BaseModel):
    allowed_company_ids: list[str] = Field(default_factory=list)


class CompanyMembershipEntry(BaseModel):
    company_id: str = Field(..., min_length=2, max_length=64)
    is_active: bool = True
    role_code: str = Field(default="dispatcher", max_length=48)
    position_title: str = Field(default="", max_length=120)
    extra_permissions: list[str] = Field(default_factory=list)
    revoked_permissions: list[str] = Field(default_factory=list)


class UserMembershipsSaveRequest(BaseModel):
    memberships: list[CompanyMembershipEntry] = Field(default_factory=list)


def _is_company_manager(user: AdminUserAccount, role: Any = None) -> bool:
    rc = (user.role_code or "").lower()
    if rc in ("super_admin", "erp_admin", "owner", "company_admin"):
        return True
    perms: set[str] = set(getattr(user, "extra_permissions", None) or [])
    if role is not None and isinstance(getattr(role, "permissions_json", None), list):
        perms |= set(role.permissions_json)
    revoked = set(getattr(user, "revoked_permissions", None) or [])
    perms -= revoked
    return bool(perms & {"admin.companies.manage", "admin.companies.failover", "admin.companies.user_scope", "admin.users.edit"})


async def ensure_default_legal_entity(db: AsyncSession, tenant_id: str, fallback_name: str = "") -> list[AdminLegalEntity]:
    rows = (
        await db.execute(
            select(AdminLegalEntity)
            .where(AdminLegalEntity.tenant_id == tenant_id)
            .order_by(AdminLegalEntity.is_default.desc(), AdminLegalEntity.created_at.asc())
        )
    ).scalars().all()
    if rows:
        return list(rows)

    cfg = (
        await db.execute(select(AdminCompanyConfig).where(AdminCompanyConfig.tenant_id == tenant_id))
    ).scalar_one_or_none()
    name = (fallback_name or (cfg.company_name if cfg else "") or "UYOL Logistics MMC").strip()
    short = name.split()[0][:18]
    code = "".join(ch for ch in short.upper() if ch.isalnum())[:6] or "MAIN"
    entity = AdminLegalEntity(
        tenant_id=tenant_id,
        code=code,
        name=name,
        short_name=short,
        color="#DDF32C",
        tax_regime="vat_18",
        annual_tax_limit_azn=200000,
        tax_alert_threshold_pct=85,
        doc_prefix=code[:4],
        status="active",
        is_default=True,
    )
    db.add(entity)
    await db.commit()
    await db.refresh(entity)
    return [entity]


async def _fetch_ytd_revenue_by_company(auth_header: str) -> dict[str, float]:
    """
    Aggregates current-year AZN revenue per company_id from 03-finance and 16-update (best-effort, fast timeout).
    Uses max(finance_ytd, update_ytd) per company so trips not yet invoiced in Finance are still tracked!
    """
    headers = {"Authorization": auth_header} if auth_header else {}
    fin_map: dict[str, float] = {}
    upd_map: dict[str, float] = {}
    async with httpx.AsyncClient(timeout=2.0) as client:
        try:
            r = await client.get(f"{config.finance_service_url}/api/v1/finance/company-ytd-revenue", headers=headers)
            if r.status_code == 200:
                data = r.json()
                for cid, val in (data.get("by_company_azn") or {}).items():
                    fin_map[str(cid)] = float(val or 0)
        except Exception:
            pass
        try:
            r = await client.get(f"{config.update_service_url}/api/v1/road/company-ytd-revenue", headers=headers)
            if r.status_code == 200:
                data = r.json()
                for cid, val in (data.get("by_company_azn") or {}).items():
                    upd_map[str(cid)] = float(val or 0)
        except Exception:
            pass

    merged: dict[str, float] = {}
    for k in set(fin_map.keys()) | set(upd_map.keys()):
        merged[k] = round(max(fin_map.get(k, 0.0), upd_map.get(k, 0.0)), 2)
    return merged


def _serialize_entity(e: AdminLegalEntity, ytd_azn: float = 0.0) -> dict[str, Any]:
    limit_val = float(e.annual_tax_limit_azn or 0)
    threshold_pct = int(e.tax_alert_threshold_pct or 85)
    pct = round((ytd_azn / limit_val) * 100, 1) if limit_val > 0 else 0.0
    if limit_val <= 0:
        alert_level = "none"
    elif pct >= 100:
        alert_level = "critical"
    elif pct >= threshold_pct:
        alert_level = "warning"
    else:
        alert_level = "ok"

    return {
        "id": e.id,
        "tenant_id": e.tenant_id,
        "code": e.code,
        "name": e.name,
        "short_name": e.short_name or e.name[:20],
        "color": e.color or "#DDF32C",
        "voen": e.voen or "",
        "legal_address": e.legal_address or "",
        "director_name": e.director_name or "",
        "country": e.country or "Azərbaycan",
        "tax_regime": e.tax_regime or "vat_18",
        "annual_tax_limit_azn": limit_val,
        "tax_alert_threshold_pct": threshold_pct,
        "doc_prefix": e.doc_prefix or e.code,
        "doc_prefixes": _normalize_doc_prefixes(getattr(e, "doc_prefixes", None)),
        "bank_accounts": e.bank_accounts if isinstance(e.bank_accounts, list) else [],
        "stamp_data_url": e.stamp_data_url or "",
        "signature_data_url": e.signature_data_url or "",
        "status": e.status or "active",
        "is_default": bool(e.is_default),
        "frozen_reason": e.frozen_reason or "",
        "frozen_at": e.frozen_at.isoformat() if e.frozen_at else None,
        "notes": e.notes or "",
        "ytd_revenue_azn": round(ytd_azn, 2),
        "tax_limit_utilization_pct": pct,
        "tax_alert_level": alert_level,
        "created_at": e.created_at.isoformat() if e.created_at else "",
    }


@router.get("")
async def list_legal_entities(
    request: Request,
    include_ytd: bool = True,
    db: AsyncSession = Depends(get_db),
):
    """Returns tenant legal entities filtered by the authenticated user's `allowed_company_ids` (strict isolation)."""
    user, _role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    tid = user.tenant_id or config.default_tenant_id
    all_rows = await ensure_default_legal_entity(db, tid, fallback_name=user.company_name or "")

    user_scope = [str(x) for x in (getattr(user, "allowed_company_ids", None) or []) if str(x).strip()]
    membership_rows = (
        await db.execute(
            select(AdminUserCompanyMembership).where(
                AdminUserCompanyMembership.user_id == user.id,
                AdminUserCompanyMembership.is_active.is_(True),
            )
        )
    ).scalars().all()
    membership_by_cid = {m.company_id: m for m in membership_rows}

    is_priv_owner = (user.role_code or "").lower() in ("super_admin", "owner")
    if not is_priv_owner and membership_by_cid:
        is_restricted = True
        visible = [r for r in all_rows if r.id in membership_by_cid]
    else:
        is_restricted = len(user_scope) > 0 and not is_priv_owner
        visible = [r for r in all_rows if r.id in user_scope] if is_restricted else all_rows
    if not visible and all_rows:
        visible = [all_rows[0]]

    ytd_map = await _fetch_ytd_revenue_by_company(request.headers.get("authorization") or "") if include_ytd else {}
    default_id = next((r.id for r in visible if r.is_default), visible[0].id if visible else "")

    # Any records with empty company_id belong to the tenant's primary/default legal entity
    unassigned_ytd = ytd_map.get("", 0.0) + ytd_map.get("UNASSIGNED", 0.0)
    serialized = []
    for r in visible:
        rev = ytd_map.get(r.id, 0.0) + (unassigned_ytd if r.id == default_id else 0.0)
        item = _serialize_entity(r, rev)
        mb = membership_by_cid.get(r.id)
        if mb:
            item["my_role_code"] = mb.role_code
            item["my_position_title"] = mb.position_title or ""
        serialized.append(item)

    return {
        "companies": serialized,
        "default_company_id": default_id,
        "is_scope_restricted": is_restricted,
        "allowed_company_ids": list(membership_by_cid.keys()) if membership_by_cid else user_scope,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_legal_entity(
    body: LegalEntityCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    user, role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    if not _is_company_manager(user, role):
        raise HTTPException(status_code=403, detail="Yeni hüquqi şəxs yaratmaq üçün sahibkar/admin icazəsi lazımdır.")

    tid = user.tenant_id or config.default_tenant_id
    existing = await ensure_default_legal_entity(db, tid, fallback_name=user.company_name or "")

    short = (body.short_name or body.name.split()[0])[:80].strip()
    code = (body.code or "".join(ch for ch in short.upper() if ch.isalnum())[:6] or f"C{len(existing)+1}").upper()
    prefix = (body.doc_prefix or code[:4]).upper()
    color = body.color or ENTITY_COLORS[len(existing) % len(ENTITY_COLORS)]

    if body.is_default:
        for ex in existing:
            ex.is_default = False

    ent = AdminLegalEntity(
        tenant_id=tid,
        code=code,
        name=body.name.strip(),
        short_name=short,
        color=color,
        voen=body.voen.strip(),
        legal_address=body.legal_address.strip(),
        director_name=body.director_name.strip(),
        country=body.country.strip() or "Azərbaycan",
        tax_regime=body.tax_regime,
        annual_tax_limit_azn=body.annual_tax_limit_azn,
        tax_alert_threshold_pct=body.tax_alert_threshold_pct,
        doc_prefix=prefix,
        doc_prefixes=_normalize_doc_prefixes(body.doc_prefixes),
        bank_accounts=[b.model_dump() for b in body.bank_accounts],
        stamp_data_url=body.stamp_data_url,
        signature_data_url=body.signature_data_url,
        status=body.status,
        is_default=body.is_default or len(existing) == 0,
        notes=body.notes.strip(),
    )
    db.add(ent)
    await db.flush()
    db.add(
        AdminAuditLog(
            tenant_id=tid,
            source_service="00-admin",
            actor_name=user.full_name or user.email,
            actor_email=user.email,
            actor_role=user.role_code,
            action="COMPANY_CREATED",
            entity_type="Hüquqi Şəxs",
            entity_ref=code,
            summary=f"Yeni hüquqi şəxs əlavə edildi: {ent.name} (VÖEN: {ent.voen or '—'})",
            http_method="POST",
            path="/api/v1/admin/companies",
            details={"company_id": ent.id, "tax_regime": ent.tax_regime, "annual_tax_limit_azn": body.annual_tax_limit_azn},
        )
    )
    await db.commit()
    await db.refresh(ent)
    return _serialize_entity(ent, 0.0)


@router.patch("/{company_id}")
async def update_legal_entity(
    company_id: str,
    body: LegalEntityPatch,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    user, role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    if not _is_company_manager(user, role):
        raise HTTPException(status_code=403, detail="Hüquqi şəxsi redaktə etmək üçün icazəniz yoxdur.")

    tid = user.tenant_id or config.default_tenant_id
    ent = (
        await db.execute(
            select(AdminLegalEntity).where(AdminLegalEntity.id == company_id, AdminLegalEntity.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if ent is None:
        raise HTTPException(status_code=404, detail="Hüquqi şəxs tapılmadı.")

    updates = body.model_dump(exclude_none=True)
    if updates.get("is_default") is True:
        others = (
            await db.execute(select(AdminLegalEntity).where(AdminLegalEntity.tenant_id == tid))
        ).scalars().all()
        for o in others:
            o.is_default = (o.id == ent.id)

    if updates.get("status") == "frozen" and ent.status != "frozen":
        ent.frozen_at = datetime.now(timezone.utc)
    elif updates.get("status") in ("active", "standby"):
        ent.frozen_at = None
        if "frozen_reason" not in updates:
            ent.frozen_reason = ""

    for k, v in updates.items():
        if k == "bank_accounts":
            setattr(ent, k, [b.model_dump() if hasattr(b, "model_dump") else b for b in v])
        elif k == "doc_prefixes":
            setattr(ent, k, _normalize_doc_prefixes(v))
        elif k == "doc_prefix":
            setattr(ent, k, re.sub(r"[^A-Za-z0-9_]+", "", str(v).strip().upper())[:24] or ent.code)
        else:
            setattr(ent, k, v)

    db.add(
        AdminAuditLog(
            tenant_id=tid,
            source_service="00-admin",
            actor_name=user.full_name or user.email,
            actor_email=user.email,
            actor_role=user.role_code,
            action="COMPANY_UPDATED",
            entity_type="Hüquqi Şəxs",
            entity_ref=ent.code,
            summary=f"Hüquqi şəxs yeniləndi: {ent.name} ({', '.join(updates.keys())})",
            http_method="PATCH",
            path=f"/api/v1/admin/companies/{company_id}",
            details={"company_id": ent.id, "fields": list(updates.keys())},
        )
    )
    await db.commit()
    await db.refresh(ent)
    return _serialize_entity(ent, 0.0)


class DocPrefixesPatch(BaseModel):
    doc_prefix: str = Field(default="", max_length=24)
    doc_prefixes: dict[str, Any] = Field(default_factory=dict)


@router.patch("/{company_id}/doc-prefixes")
async def update_company_doc_prefixes(
    company_id: str,
    body: DocPrefixesPatch,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Dedicated endpoint to configure company master document numbering prefix & per-document-type prefixes."""
    user, role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    if not _is_company_manager(user, role):
        raise HTTPException(status_code=403, detail="Sənəd nömrələmə prefikslərini dəyişmək üçün icazəniz yoxdur.")

    tid = user.tenant_id or config.default_tenant_id
    ent = (
        await db.execute(
            select(AdminLegalEntity).where(AdminLegalEntity.id == company_id, AdminLegalEntity.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if ent is None:
        raise HTTPException(status_code=404, detail="Hüquqi şəxs tapılmadı.")

    cleaned_master = re.sub(r"[^A-Za-z0-9_]+", "", (body.doc_prefix or "").strip().upper())[:24]
    if cleaned_master:
        ent.doc_prefix = cleaned_master
    normalized = _normalize_doc_prefixes(body.doc_prefixes)
    ent.doc_prefixes = normalized

    db.add(
        AdminAuditLog(
            tenant_id=tid,
            source_service="00-admin",
            actor_name=user.full_name or user.email,
            actor_email=user.email,
            actor_role=user.role_code,
            action="COMPANY_DOC_PREFIXES_UPDATED",
            entity_type="Sənəd Nömrələmə Prefiksləri",
            entity_ref=ent.code,
            summary=f"«{ent.name}» sənəd prefiksləri yeniləndi (Ana prefiks: {ent.doc_prefix})",
            http_method="PATCH",
            path=f"/api/v1/admin/companies/{company_id}/doc-prefixes",
            details={"company_id": ent.id, "doc_prefix": ent.doc_prefix, "doc_prefixes": normalized},
        )
    )
    await db.commit()
    await db.refresh(ent)
    return _serialize_entity(ent, 0.0)


@router.post("/failover")
async def emergency_company_failover(
    body: FailoverRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Variant 3 — Emergency Failover / Switchover:
    Freezes `from_company_id` immediately with legal/audit reason and promotes `to_company_id`
    to active + default company so all new trips, invoices, contracts & e-Qaimə switch seamlessly.
    """
    user, role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    if not _is_company_manager(user, role):
        raise HTTPException(status_code=403, detail="Təcili şirkət keçidi yalnız sahibkar və ya admin üçündür.")
    if body.from_company_id == body.to_company_id:
        raise HTTPException(status_code=400, detail="Keçid üçün fərqli ehtiyat şirkət seçin.")

    tid = user.tenant_id or config.default_tenant_id
    rows = (
        await db.execute(select(AdminLegalEntity).where(AdminLegalEntity.tenant_id == tid))
    ).scalars().all()
    by_id = {r.id: r for r in rows}
    src = by_id.get(body.from_company_id)
    dst = by_id.get(body.to_company_id)
    if not src or not dst:
        raise HTTPException(status_code=404, detail="Seçilən şirkətlərdən biri tapılmadı.")

    now = datetime.now(timezone.utc)
    src.status = "frozen"
    src.is_default = False
    src.frozen_reason = body.reason.strip()
    src.frozen_at = now

    for r in rows:
        if r.id != dst.id:
            r.is_default = False
    dst.status = "active"
    dst.is_default = True
    dst.frozen_at = None
    dst.frozen_reason = ""

    db.add(
        AdminAuditLog(
            tenant_id=tid,
            source_service="00-admin",
            actor_name=user.full_name or user.email,
            actor_email=user.email,
            actor_role=user.role_code,
            action="COMPANY_FAILOVER",
            entity_type="Təcili Şirkət Keçidi",
            entity_ref=f"{src.code}->{dst.code}",
            summary=f"TƏCİLİ KEÇİD: «{src.name}» donduruldu → «{dst.name}» əsas şirkət edildi. Səbəb: {body.reason}",
            http_method="POST",
            path="/api/v1/admin/companies/failover",
            details={"from_company_id": src.id, "to_company_id": dst.id, "reason": body.reason},
        )
    )
    await db.commit()
    return {
        "ok": True,
        "frozen_company": _serialize_entity(src),
        "active_default_company": _serialize_entity(dst),
    }


@router.delete("/{company_id}")
async def delete_legal_entity(
    company_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    user, role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    if not _is_company_manager(user, role):
        raise HTTPException(status_code=403, detail="Hüquqi şəxsi silmək üçün icazəniz yoxdur.")
    tid = user.tenant_id or config.default_tenant_id
    rows = (
        await db.execute(select(AdminLegalEntity).where(AdminLegalEntity.tenant_id == tid))
    ).scalars().all()
    if len(rows) <= 1:
        raise HTTPException(status_code=400, detail="Sistemdə ən azı 1 hüquqi şəxs qalmalıdır.")
    target = next((r for r in rows if r.id == company_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Hüquqi şəxs tapılmadı.")
    if target.is_default:
        raise HTTPException(status_code=400, detail="Əsas (Default) şirkəti silməzdən əvvəl başqa şirkəti əsas təyin edin.")

    name = target.name
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="00-admin",
        entity_type="company",
        entity_label="Hüquqi Şəxs (MMC)",
        entity_id=target.id,
        title=target.name,
        subtitle=f"VÖEN: {target.voen or '—'} · Kod: {target.code}",
        obj=target,
        request=request,
        tenant_id=tid,
        company_id=target.id,
        actor_user_id=user.id,
        actor_name=user.full_name or user.email,
        actor_email=user.email,
        actor_role=user.role_code,
    )
    await db.delete(target)
    db.add(
        AdminAuditLog(
            tenant_id=tid,
            source_service="00-admin",
            actor_name=user.full_name or user.email,
            actor_email=user.email,
            actor_role=user.role_code,
            action="COMPANY_DELETED",
            entity_type="Hüquqi Şəxs",
            entity_ref=company_id,
            summary=f"Hüquqi şəxs silindi: {name}",
            http_method="DELETE",
            path=f"/api/v1/admin/companies/{company_id}",
        )
    )
    await db.commit()
    return {"ok": True, "deleted_id": company_id}


@router.patch("/user-scope/{user_id}")
async def update_user_company_scope(
    user_id: str,
    body: UserCompanyScopePatch,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Assigns strict company isolation scope (`allowed_company_ids`) to an employee or external auditor."""
    actor, role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    if not _is_company_manager(actor, role):
        raise HTTPException(status_code=403, detail="İstifadəçinin şirkət icazəsini yalnız sahibkar/admin dəyişə bilər.")
    tid = actor.tenant_id or config.default_tenant_id
    stmt = select(AdminUserAccount).where(AdminUserAccount.id == user_id)
    if (actor.role_code or "").lower() not in ("super_admin", "erp_admin"):
        stmt = stmt.where(AdminUserAccount.tenant_id == tid)
    target = (await db.execute(stmt)).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="İstifadəçi tapılmadı.")
    cleaned = [str(x).strip() for x in body.allowed_company_ids if str(x).strip()]
    target.allowed_company_ids = cleaned
    db.add(
        AdminAuditLog(
            tenant_id=tid,
            source_service="00-admin",
            actor_name=actor.full_name or actor.email,
            actor_email=actor.email,
            actor_role=actor.role_code,
            action="USER_COMPANY_SCOPE_UPDATED",
            entity_type="İstifadəçi Şirkət İcazəsi",
            entity_ref=target.email,
            summary=f"{target.full_name} üçün şirkət çıxışı yeniləndi: {'Bütün şirkətlər' if not cleaned else ', '.join(cleaned)}",
            http_method="PATCH",
            path=f"/api/v1/admin/companies/user-scope/{user_id}",
            details={"user_id": target.id, "allowed_company_ids": cleaned},
        )
    )
    await db.commit()
    return {"ok": True, "user_id": target.id, "allowed_company_ids": cleaned}


def _serialize_membership(m: AdminUserCompanyMembership) -> dict[str, Any]:
    return {
        "id": m.id,
        "user_id": m.user_id,
        "company_id": m.company_id,
        "role_code": m.role_code or "dispatcher",
        "position_title": m.position_title or "",
        "extra_permissions": list(m.extra_permissions or []),
        "revoked_permissions": list(m.revoked_permissions or []),
        "is_active": bool(m.is_active),
        "granted_by_name": m.granted_by_name or "",
        "updated_at": m.updated_at.isoformat() if m.updated_at else "",
    }


@router.get("/memberships")
async def list_company_memberships(
    request: Request,
    user_id: Optional[str] = None,
    company_id: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    """Returns per-company access passes & independent role/permission overrides."""
    actor, role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    tid = actor.tenant_id or config.default_tenant_id
    stmt = select(AdminUserCompanyMembership)
    if (actor.role_code or "").lower() not in ("super_admin", "erp_admin"):
        stmt = stmt.where(AdminUserCompanyMembership.tenant_id == tid)
    if not _is_company_manager(actor, role):
        stmt = stmt.where(AdminUserCompanyMembership.user_id == actor.id)
    elif user_id and user_id.strip():
        stmt = stmt.where(AdminUserCompanyMembership.user_id == user_id.strip())
    if company_id and company_id.strip():
        stmt = stmt.where(AdminUserCompanyMembership.company_id == company_id.strip())
    rows = (await db.execute(stmt.order_by(AdminUserCompanyMembership.created_at.asc()))).scalars().all()
    return {"memberships": [_serialize_membership(r) for r in rows]}


@router.put("/memberships/user/{user_id}")
async def save_user_company_memberships(
    user_id: str,
    body: UserMembershipsSaveRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Sets all per-company access passes for a single employee (different role & permissions per company!).
    Automatically syncs `allowed_company_ids` to the active companies list.
    """
    actor, role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
    if not _is_company_manager(actor, role):
        raise HTTPException(
            status_code=403,
            detail="Əməkdaşların şirkət girişlərini və şirkətə görə səlahiyyətlərini yalnız sahibkar/admin idarə edə bilər.",
        )

    tid = actor.tenant_id or config.default_tenant_id
    u_stmt = select(AdminUserAccount).where(AdminUserAccount.id == user_id)
    if (actor.role_code or "").lower() not in ("super_admin", "erp_admin"):
        u_stmt = u_stmt.where(AdminUserAccount.tenant_id == tid)
    target = (await db.execute(u_stmt)).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="İstifadəçi tapılmadı.")
    if (target.role_code or "").lower() in ("super_admin", "owner"):
        raise HTTPException(status_code=400, detail="Sahibkar bütün şirkətlərdə tam səlahiyyətlidir.")

    eff_tid = target.tenant_id or tid
    tenant_companies = (
        await db.execute(select(AdminLegalEntity).where(AdminLegalEntity.tenant_id == eff_tid))
    ).scalars().all()
    valid_cids = {c.id: c for c in tenant_companies}

    existing_rows = (
        await db.execute(
            select(AdminUserCompanyMembership).where(AdminUserCompanyMembership.user_id == target.id)
        )
    ).scalars().all()
    existing_map = {r.company_id: r for r in existing_rows}

    submitted_by_cid: dict[str, CompanyMembershipEntry] = {}
    for entry in body.memberships:
        cid = entry.company_id.strip()
        if cid in valid_cids:
            submitted_by_cid[cid] = entry

    active_cids: list[str] = []
    summary_parts: list[str] = []

    for cid, entry in submitted_by_cid.items():
        clean_role = (entry.role_code or target.role_code or "dispatcher").strip()
        if clean_role in ("super_admin", "owner"):
            clean_role = "company_admin"
        clean_extra = sanitize_permission_keys(entry.extra_permissions)
        clean_revoked = sanitize_permission_keys(entry.revoked_permissions)
        row = existing_map.get(cid)
        if entry.is_active:
            active_cids.append(cid)
            cname = valid_cids[cid].name
            summary_parts.append(f"{cname} ({clean_role})")
            if row:
                row.role_code = clean_role
                row.position_title = (entry.position_title or "").strip()[:120]
                row.extra_permissions = clean_extra
                row.revoked_permissions = clean_revoked
                row.is_active = True
                row.granted_by_name = (actor.full_name or actor.email or "")[:140]
            else:
                db.add(
                    AdminUserCompanyMembership(
                        tenant_id=eff_tid,
                        user_id=target.id,
                        company_id=cid,
                        role_code=clean_role,
                        position_title=(entry.position_title or "").strip()[:120],
                        extra_permissions=clean_extra,
                        revoked_permissions=clean_revoked,
                        is_active=True,
                        granted_by_name=(actor.full_name or actor.email or "")[:140],
                    )
                )
        else:
            if row:
                await db.delete(row)

    # Remove any old memberships not included in the active submission
    for old_cid, old_row in existing_map.items():
        if old_cid not in submitted_by_cid:
            await db.delete(old_row)

    target.allowed_company_ids = active_cids
    db.add(
        AdminAuditLog(
            tenant_id=eff_tid,
            source_service="00-admin",
            actor_name=actor.full_name or actor.email,
            actor_email=actor.email,
            actor_role=actor.role_code,
            action="USER_COMPANY_MEMBERSHIPS_UPDATED",
            entity_type="Şirkət Üzvlükləri",
            entity_ref=target.email,
            summary=(
                f"{target.full_name} üçün şirkət girişləri yeniləndi: "
                f"{', '.join(summary_parts) if summary_parts else 'Şirkət məhdudiyyəti sıfırlandı'}"
            ),
            http_method="PUT",
            path=f"/api/v1/admin/companies/memberships/user/{user_id}",
            details={"user_id": target.id, "active_company_ids": active_cids},
        )
    )
    await db.commit()

    fresh_rows = (
        await db.execute(
            select(AdminUserCompanyMembership)
            .where(AdminUserCompanyMembership.user_id == target.id, AdminUserCompanyMembership.is_active.is_(True))
            .order_by(AdminUserCompanyMembership.created_at.asc())
        )
    ).scalars().all()
    return {
        "ok": True,
        "user_id": target.id,
        "allowed_company_ids": active_cids,
        "memberships": [_serialize_membership(r) for r in fresh_rows],
    }


@router.get("/platform/overview")
async def platform_companies_overview(
    tenant_id: Optional[str] = None,
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Read-only summary of all tenant legal entities (Holding / MMC structure) for the external
    UYOL Super Admin Panel (`admin.uyol.app`). Accepts accounts.uyol.app Bearer JWT (SUPER_ADMIN/ERP_ADMIN)
    or X-Internal-Sync-Secret.
    """
    stmt = select(AdminLegalEntity).order_by(
        AdminLegalEntity.tenant_id.asc(),
        AdminLegalEntity.is_default.desc(),
        AdminLegalEntity.created_at.asc(),
    )
    if tenant_id and tenant_id.strip():
        stmt = stmt.where(AdminLegalEntity.tenant_id == tenant_id.strip())
    rows = (await db.execute(stmt)).scalars().all()

    by_tenant: dict[str, dict[str, Any]] = {}
    for e in rows:
        bucket = by_tenant.setdefault(
            e.tenant_id,
            {
                "tenant_id": e.tenant_id,
                "total_entities": 0,
                "active_count": 0,
                "standby_count": 0,
                "frozen_count": 0,
                "entities": [],
            },
        )
        bucket["total_entities"] += 1
        if e.status == "active":
            bucket["active_count"] += 1
        elif e.status == "standby":
            bucket["standby_count"] += 1
        elif e.status == "frozen":
            bucket["frozen_count"] += 1
        bucket["entities"].append(
            {
                "id": e.id,
                "code": e.code,
                "name": e.name,
                "short_name": e.short_name,
                "voen": e.voen,
                "country": e.country,
                "tax_regime": e.tax_regime,
                "annual_tax_limit_azn": float(e.annual_tax_limit_azn or 0),
                "status": e.status,
                "is_default": bool(e.is_default),
                "color": e.color,
                "frozen_reason": e.frozen_reason or "",
                "created_at": e.created_at.isoformat() if e.created_at else "",
            }
        )

    return {
        "total_tenants": len(by_tenant),
        "total_legal_entities": len(rows),
        "tenants": list(by_tenant.values()),
    }

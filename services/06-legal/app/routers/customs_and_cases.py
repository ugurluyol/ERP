from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import record_legal_audit
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money, to_azn
from app.models import (
    CommercialContract,
    CustomsDeclaration,
    LegalAuditLog,
    LegalClaimCase,
    LegalDocument,
    LegalDocumentTemplate,
    LegalPermitLicense,
)
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/legal", tags=["Hüquq: Gömrük, Kommersiya Müqavilələri, İddialar & DOZVOL İcazələri"])


class CustomsCreate(BaseModel):
    regime: str = Field(default="IM-40", pattern="^(IM-40|EX-10|TR-80|TEMP)$")
    shipment_code: str = ""
    customer_name: str = Field(..., min_length=2, max_length=200)
    customer_voen: str = ""
    hs_code: str = "3902.10.0000"
    cargo_description: str = ""
    customs_post: str = "Bakı Baş Gömrük İdarəsi"
    broker_name: str = "Nigar Sultanova"
    currency: str = "USD"
    customs_value_orig: Decimal = Decimal("25000.0000")
    duty_rate_pct: Decimal = Decimal("5.0000")
    customs_fee_azn: Decimal = Decimal("60.0000")
    corridor_lane: str = Field(default="green", pattern="^(green|yellow|red)$")
    notes: str = ""


class CustomsStatusPatch(BaseModel):
    status: str = Field(..., pattern="^(preparing|submitted|inspection|released|held)$")
    corridor_lane: Optional[str] = Field(default=None, pattern="^(green|yellow|red)$")


class CommercialContractCreate(BaseModel):
    contract_type: str = Field(default="forwarding", pattern="^(forwarding|carrier|foreign_agent|insurance|warehouse_lease|nda)$")
    counterparty_name: str = Field(..., min_length=2, max_length=200)
    counterparty_voen: str = ""
    governing_law: str = "Azərbaycan Respublikası / CMR 1956"
    liability_limit: str = "8.33 SDR / kq (CMR)"
    contract_value_azn: Decimal = ZERO
    start_date: date = Field(default_factory=date.today)
    end_date: Optional[date] = None
    auto_renew: bool = True
    notes: str = ""


class CommercialContractPatch(BaseModel):
    status: Optional[str] = Field(default=None, pattern="^(draft|active|expired|terminated)$")
    esign_status: Optional[str] = None
    contract_value_azn: Optional[Decimal] = None
    end_date: Optional[date] = None
    auto_renew: Optional[bool] = None
    liability_limit: Optional[str] = None
    notes: Optional[str] = None


class ClaimCreate(BaseModel):
    claim_type: str = Field(default="cargo_damage", pattern="^(cargo_damage|shortage|delay_demurrage|reefer_temp|customs_fine)$")
    shipment_code: str = ""
    counterparty_name: str = Field(..., min_length=2, max_length=200)
    direction: str = Field(default="against_carrier", pattern="^(from_customer|against_carrier|customs_appeal)$")
    claim_amount_azn: Decimal = ZERO
    insured_recovery_azn: Decimal = ZERO
    lawyer_name: str = "Rəşid Qurbanov (Hüquqşünas)"
    incident_date: date = Field(default_factory=date.today)
    deadline_date: Optional[date] = None
    summary: str = ""


class ClaimStagePatch(BaseModel):
    stage: str = Field(..., pattern="^(received|survey|negotiation|insurance|court|closed)$")
    insured_recovery_azn: Optional[Decimal] = None


class PermitCreate(BaseModel):
    permit_type: str = Field(default="dozvol", pattern="^(dozvol|cemt|tir_carnet|carrier_license|cmr_insurance|adr_permit)$")
    title: str = Field(..., min_length=3, max_length=200)
    permit_number: str = ""
    country_or_authority: str = "AYNA / ABADA"
    vehicle_plate: str = "Ümumi Şirkət"
    quota_total: int = 1
    quota_used: int = 0
    issue_date: date = Field(default_factory=date.today)
    expiry_date: date
    notes: str = ""


class PermitQuotaPatch(BaseModel):
    quota_used: int


def _calc_customs_taxes(val_azn: Decimal, duty_pct: Decimal, fee_azn: Decimal, regime: str) -> tuple[Decimal, Decimal, Decimal]:
    """
    Azerbaijan DGK Customs Tax calculation:
    - EX-10 (Export) / TR-80 (Transit): 0% duty, 0% import VAT, only customs processing fee
    - IM-40 (Import): Duty = val_azn * duty_pct/100; Import VAT = (val_azn + duty) * 18%; Total = duty + VAT + fee
    """
    if regime in ("EX-10", "TR-80"):
        return ZERO, ZERO, q_money(fee_azn)
    duty = q_money(val_azn * (q_money(duty_pct) / Decimal("100")))
    vat = q_money((val_azn + duty) * Decimal("0.18"))
    total = q_money(duty + vat + q_money(fee_azn))
    return duty, vat, total


# ---------- 1. Dashboard & Admin Statistics ----------

@router.get("/dashboard")
async def get_legal_dashboard(request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    today = date.today()
    decl_q = select(CustomsDeclaration).where(CustomsDeclaration.tenant_id == tid)
    doc_q = select(LegalDocument).where(LegalDocument.tenant_id == tid)
    con_q = select(CommercialContract).where(CommercialContract.tenant_id == tid)
    clm_q = select(LegalClaimCase).where(LegalClaimCase.tenant_id == tid)
    prm_q = select(LegalPermitLicense).where(LegalPermitLicense.tenant_id == tid)
    if req_cid:
        decl_q = decl_q.where(CustomsDeclaration.company_id == req_cid)
        doc_q = doc_q.where(LegalDocument.company_id == req_cid)
        con_q = con_q.where(CommercialContract.company_id == req_cid)
        clm_q = clm_q.where(LegalClaimCase.company_id == req_cid)
        prm_q = prm_q.where(LegalPermitLicense.company_id == req_cid)

    decls = (await db.execute(decl_q)).scalars().all()
    docs = (await db.execute(doc_q)).scalars().all()
    tpls = (await db.execute(select(LegalDocumentTemplate).where(LegalDocumentTemplate.tenant_id == tid))).scalars().all()
    contracts = (await db.execute(con_q)).scalars().all()
    claims = (await db.execute(clm_q)).scalars().all()
    permits = (await db.execute(prm_q)).scalars().all()

    open_claims = [c for c in claims if c.stage != "closed"]
    open_claims_azn = q_money(sum((c.claim_amount_azn for c in open_claims), ZERO))

    permit_alerts = []
    for p in permits:
        days_left = (p.expiry_date - today).days
        quota_low = p.quota_total > 1 and (p.quota_total - p.quota_used) <= 3
        if days_left <= 30 or quota_low:
            permit_alerts.append(
                {
                    "id": p.id,
                    "title": p.title,
                    "permit_type": p.permit_type,
                    "expiry_date": p.expiry_date.isoformat(),
                    "days_left": days_left,
                    "quota_remaining": max(0, p.quota_total - p.quota_used),
                    "severity": "expired" if days_left < 0 else "warning",
                }
            )
    permit_alerts.sort(key=lambda x: x["days_left"])

    return {
        "kpis": {
            "total_documents": len(docs),
            "total_templates": len(tpls),
            "user_templates": sum(1 for t in tpls if not t.is_system),
            "esign_pending_docs": sum(1 for d in docs if d.esign_status in ("pending_signature", "ready_for_provider")),
            "customs_declarations_total": len(decls),
            "customs_in_process": sum(1 for d in decls if d.status not in ("released",)),
            "customs_red_corridor": sum(1 for d in decls if d.corridor_lane == "red" and d.status != "released"),
            "active_commercial_contracts": sum(1 for c in contracts if c.status == "active"),
            "open_claims_count": len(open_claims),
            "open_claims_azn": money_str(open_claims_azn),
            "permit_alerts_count": len(permit_alerts),
        },
        "permit_alerts": permit_alerts,
    }


@router.get("/statistics")
async def get_legal_stats_for_admin(request: Request, db: AsyncSession = Depends(get_db)):
    dash = await get_legal_dashboard(request, db)
    return {"service": "06-legal", "kpis": dash["kpis"]}


# ---------- 2. Customs Declarations (DGK) ----------

@router.get("/customs/export")
async def export_customs(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows_db = (await db.execute(select(CustomsDeclaration).where(CustomsDeclaration.tenant_id == tid).order_by(desc(CustomsDeclaration.submitted_date)))).scalars().all()
    cols = [
        {"key": "declaration_number", "label": "Bəyannamə №"},
        {"key": "regime", "label": "Rejim"},
        {"key": "shipment_code", "label": "Daşıma"},
        {"key": "customer_name", "label": "Müştəri"},
        {"key": "hs_code", "label": "XİF MN (HS)"},
        {"key": "customs_post", "label": "Gömrük Postu"},
        {"key": "customs_value_azn", "label": "Gömrük Dəyəri (AZN)"},
        {"key": "total_payable_azn", "label": "Ödəniləcək Rüsum+ƏDV (AZN)"},
        {"key": "status", "label": "Status"},
    ]
    rows = [
        {
            "declaration_number": r.declaration_number,
            "regime": r.regime,
            "shipment_code": r.shipment_code,
            "customer_name": r.customer_name,
            "hs_code": r.hs_code,
            "customs_post": r.customs_post,
            "customs_value_azn": money_str(r.customs_value_azn),
            "total_payable_azn": money_str(r.total_payable_azn),
            "status": r.status,
        }
        for r in rows_db
    ]
    return xlsx_response(export_rows_to_xlsx("Gömrük Bəyannamələri", cols, rows), "uyol_gomruk_beyannameler.xlsx")


@router.get("/customs")
async def list_customs(request: Request, regime: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(CustomsDeclaration).where(CustomsDeclaration.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(CustomsDeclaration.company_id == req_cid)
    if regime:
        stmt = stmt.where(CustomsDeclaration.regime == regime)
    rows = (await db.execute(stmt.order_by(desc(CustomsDeclaration.submitted_date), desc(CustomsDeclaration.created_at)))).scalars().all()
    return {
        "total": len(rows),
        "declarations": [
            {
                "id": r.id,
                "company_id": getattr(r, "company_id", "") or "",
                "declaration_number": r.declaration_number,
                "regime": r.regime,
                "shipment_code": r.shipment_code,
                "customer_name": r.customer_name,
                "customer_voen": r.customer_voen,
                "hs_code": r.hs_code,
                "cargo_description": r.cargo_description,
                "customs_post": r.customs_post,
                "broker_name": r.broker_name,
                "currency": r.currency,
                "customs_value_orig": money_str(r.customs_value_orig),
                "customs_value_azn": money_str(r.customs_value_azn),
                "duty_rate_pct": money_str(r.duty_rate_pct),
                "duty_amount_azn": money_str(r.duty_amount_azn),
                "vat_amount_azn": money_str(r.vat_amount_azn),
                "customs_fee_azn": money_str(r.customs_fee_azn),
                "total_payable_azn": money_str(r.total_payable_azn),
                "corridor_lane": r.corridor_lane,
                "status": r.status,
                "submitted_date": r.submitted_date.isoformat(),
                "released_date": r.released_date.isoformat() if r.released_date else None,
                "notes": r.notes,
            }
            for r in rows
        ],
    }


@router.post("/customs")
async def create_customs_declaration(body: CustomsCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    val_o = q_money(body.customs_value_orig)
    val_azn = to_azn(val_o, body.currency)
    duty, vat, total = _calc_customs_taxes(val_azn, body.duty_rate_pct, body.customs_fee_azn, body.regime)
    decl_no = f"GB-{body.regime[:2]}-{date.today().strftime('%y%m')}-{str(uuid4().int)[:5]}"

    d = CustomsDeclaration(
        tenant_id=tid,
        company_id=resolved_cid,
        declaration_number=decl_no,
        regime=body.regime,
        shipment_code=body.shipment_code.strip(),
        customer_name=body.customer_name.strip(),
        customer_voen=body.customer_voen.strip(),
        hs_code=body.hs_code.strip(),
        cargo_description=body.cargo_description.strip(),
        customs_post=body.customs_post,
        broker_name=body.broker_name,
        currency=body.currency.upper(),
        customs_value_orig=val_o,
        customs_value_azn=val_azn,
        duty_rate_pct=q_money(body.duty_rate_pct),
        duty_amount_azn=duty,
        vat_amount_azn=vat,
        customs_fee_azn=q_money(body.customs_fee_azn),
        total_payable_azn=total,
        corridor_lane=body.corridor_lane,
        status="preparing",
        notes=body.notes,
    )
    db.add(d)
    await record_legal_audit(
        db, action="CREATE_CUSTOMS", entity_type="Gömrük Bəyannaməsi", entity_ref=decl_no, summary=f"Yeni gömrük bəyannaməsi ({body.regime}): {decl_no} — {d.customer_name} (Cəmi rüsum/ƏDV: {total} AZN)", path="/api/v1/legal/customs"
    )
    await db.commit()
    return {"id": d.id, "declaration_number": d.declaration_number, "total_payable_azn": money_str(total)}


@router.patch("/customs/{decl_id}")
async def patch_customs_status(decl_id: str, body: CustomsStatusPatch, db: AsyncSession = Depends(get_db)):
    d = (await db.execute(select(CustomsDeclaration).where(CustomsDeclaration.id == decl_id))).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Bəyannamə tapılmadı.")
    d.status = body.status
    if body.corridor_lane:
        d.corridor_lane = body.corridor_lane
    if body.status == "released":
        d.released_date = date.today()
    await record_legal_audit(
        db, action="UPDATE_CUSTOMS", entity_type="Gömrük Bəyannaməsi", entity_ref=d.declaration_number, summary=f"{d.declaration_number} statusu: {d.status}", http_method="PATCH", path=f"/api/v1/legal/customs/{decl_id}"
    )
    await db.commit()
    return {"id": d.id, "status": d.status}


# ---------- 3. Commercial Contracts ----------

@router.get("/contracts")
async def list_commercial_contracts(request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    today = date.today()
    stmt = select(CommercialContract).where(CommercialContract.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(CommercialContract.company_id == req_cid)
    rows = (await db.execute(stmt.order_by(desc(CommercialContract.start_date)))).scalars().all()
    return {
        "total": len(rows),
        "contracts": [
            {
                "id": c.id,
                "company_id": getattr(c, "company_id", "") or "",
                "contract_number": c.contract_number,
                "contract_type": c.contract_type,
                "counterparty_name": c.counterparty_name,
                "counterparty_voen": c.counterparty_voen,
                "governing_law": c.governing_law,
                "liability_limit": c.liability_limit,
                "contract_value_azn": money_str(c.contract_value_azn),
                "start_date": c.start_date.isoformat(),
                "end_date": c.end_date.isoformat() if c.end_date else None,
                "days_left": (c.end_date - today).days if c.end_date else None,
                "auto_renew": c.auto_renew,
                "status": c.status,
                "esign_status": c.esign_status,
                "notes": c.notes,
            }
            for c in rows
        ],
    }


@router.post("/contracts")
async def create_commercial_contract(body: CommercialContractCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    c_no = f"LG-{body.contract_type[:3].upper()}-{date.today().strftime('%y%m')}-{str(uuid4().int)[:4]}"
    c = CommercialContract(
        tenant_id=tid,
        company_id=resolved_cid,
        contract_number=c_no,
        contract_type=body.contract_type,
        counterparty_name=body.counterparty_name.strip(),
        counterparty_voen=body.counterparty_voen.strip(),
        governing_law=body.governing_law,
        liability_limit=body.liability_limit,
        contract_value_azn=q_money(body.contract_value_azn),
        start_date=body.start_date,
        end_date=body.end_date,
        auto_renew=body.auto_renew,
        status="active",
        esign_status="pending_signature",
        notes=body.notes,
    )
    db.add(c)
    await record_legal_audit(
        db, action="CREATE_COMMERCIAL_CONTRACT", entity_type="Kommersiya Müqaviləsi", entity_ref=c_no, summary=f"Yeni hüquqi müqavilə: {c_no} ({c.counterparty_name})", path="/api/v1/legal/contracts"
    )
    await db.commit()
    return {"id": c.id, "contract_number": c.contract_number}


@router.patch("/contracts/{contract_id}")
async def update_commercial_contract(contract_id: str, body: CommercialContractPatch, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    c = (
        await db.execute(select(CommercialContract).where(CommercialContract.id == contract_id, CommercialContract.tenant_id == tid))
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Müqavilə tapılmadı.")
    updates = body.model_dump(exclude_none=True)
    for k, v in updates.items():
        if k == "contract_value_azn":
            v = q_money(v)
        setattr(c, k, v)
    await record_legal_audit(
        db,
        action="UPDATE_COMMERCIAL_CONTRACT",
        entity_type="Kommersiya Müqaviləsi",
        entity_ref=c.contract_number,
        summary=f"Müqavilə yeniləndi: {c.contract_number} ({', '.join(updates.keys())})",
        http_method="PATCH",
        path=f"/api/v1/legal/contracts/{contract_id}",
    )
    await db.commit()
    return {"id": c.id, "contract_number": c.contract_number, "status": c.status, "esign_status": c.esign_status}


@router.delete("/contracts/{contract_id}")
async def delete_commercial_contract(contract_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    c = (
        await db.execute(select(CommercialContract).where(CommercialContract.id == contract_id, CommercialContract.tenant_id == tid))
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Müqavilə tapılmadı.")
    ref = c.contract_number
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="06-legal",
        entity_type="legal_contract",
        entity_label="Kommersiya Müqaviləsi",
        entity_id=c.id,
        title=f"{ref} — {c.counterparty_name or ''}",
        subtitle=f"{c.title or ''} · {c.status}",
        obj=c,
        request=request,
    )
    await db.delete(c)
    await record_legal_audit(
        db,
        action="DELETE_COMMERCIAL_CONTRACT",
        entity_type="Kommersiya Müqaviləsi",
        entity_ref=ref,
        summary=f"Kommersiya müqaviləsi Səbətə köçürüldü (7 gün): {ref}",
        http_method="DELETE",
        path=f"/api/v1/legal/contracts/{contract_id}",
    )
    await db.commit()
    return {"deleted": True, "contract_number": ref, "in_recycle_bin": True}


# ---------- 4. Claims & Legal Disputes ----------

@router.get("/claims")
async def list_claims(request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(LegalClaimCase).where(LegalClaimCase.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(LegalClaimCase.company_id == req_cid)
    rows = (await db.execute(stmt.order_by(desc(LegalClaimCase.incident_date)))).scalars().all()
    return {
        "total": len(rows),
        "claims": [
            {
                "id": r.id,
                "company_id": getattr(r, "company_id", "") or "",
                "case_number": r.case_number,
                "claim_type": r.claim_type,
                "shipment_code": r.shipment_code,
                "counterparty_name": r.counterparty_name,
                "direction": r.direction,
                "claim_amount_azn": money_str(r.claim_amount_azn),
                "insured_recovery_azn": money_str(r.insured_recovery_azn),
                "stage": r.stage,
                "lawyer_name": r.lawyer_name,
                "incident_date": r.incident_date.isoformat(),
                "deadline_date": r.deadline_date.isoformat() if r.deadline_date else None,
                "summary": r.summary,
            }
            for r in rows
        ],
    }


@router.post("/claims")
async def create_claim(body: ClaimCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    case_no = f"CLM-{date.today().strftime('%Y')}-{str(uuid4().int)[:4]}"
    r = LegalClaimCase(
        tenant_id=tid,
        company_id=resolved_cid,
        case_number=case_no,
        claim_type=body.claim_type,
        shipment_code=body.shipment_code.strip(),
        counterparty_name=body.counterparty_name.strip(),
        direction=body.direction,
        claim_amount_azn=q_money(body.claim_amount_azn),
        insured_recovery_azn=q_money(body.insured_recovery_azn),
        lawyer_name=body.lawyer_name,
        incident_date=body.incident_date,
        deadline_date=body.deadline_date,
        summary=body.summary,
    )
    db.add(r)
    await record_legal_audit(
        db, action="CREATE_CLAIM", entity_type="Yük İddiası / Reklamasiya", entity_ref=case_no, summary=f"Yeni iddia işi: {case_no} ({r.counterparty_name}, {r.claim_amount_azn} AZN)", path="/api/v1/legal/claims"
    )
    await db.commit()
    return {"id": r.id, "case_number": case_no}


@router.patch("/claims/{claim_id}")
async def patch_claim(claim_id: str, body: ClaimStagePatch, db: AsyncSession = Depends(get_db)):
    r = (await db.execute(select(LegalClaimCase).where(LegalClaimCase.id == claim_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="İddia işi tapılmadı.")
    r.stage = body.stage
    if body.insured_recovery_azn is not None:
        r.insured_recovery_azn = q_money(body.insured_recovery_azn)
    await db.commit()
    return {"id": r.id, "stage": r.stage}


# ---------- 5. International Permits (DOZVOL, TIR Carnet, CEMT, CMR Insurance) ----------

@router.get("/permits")
async def list_permits(request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    today = date.today()
    stmt = select(LegalPermitLicense).where(LegalPermitLicense.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(LegalPermitLicense.company_id == req_cid)
    rows = (await db.execute(stmt.order_by(LegalPermitLicense.expiry_date.asc()))).scalars().all()
    return {
        "total": len(rows),
        "permits": [
            {
                "id": p.id,
                "company_id": getattr(p, "company_id", "") or "",
                "permit_type": p.permit_type,
                "title": p.title,
                "permit_number": p.permit_number,
                "country_or_authority": p.country_or_authority,
                "vehicle_plate": p.vehicle_plate,
                "quota_total": p.quota_total,
                "quota_used": p.quota_used,
                "quota_remaining": max(0, p.quota_total - p.quota_used),
                "issue_date": p.issue_date.isoformat(),
                "expiry_date": p.expiry_date.isoformat(),
                "days_left": (p.expiry_date - today).days,
                "notes": p.notes,
            }
            for p in rows
        ],
    }


@router.post("/permits")
async def create_permit(body: PermitCreate, request: Request, db: AsyncSession = Depends(get_db)):
    resolved_cid = (get_requested_company_id(request) or "").strip()
    p = LegalPermitLicense(tenant_id=config.default_tenant_id, company_id=resolved_cid, **body.model_dump())
    db.add(p)
    await record_legal_audit(
        db, action="CREATE_PERMIT", entity_type="DOZVOL / İcazə", entity_ref=p.permit_number or p.title, summary=f"Yeni icazə/lisenziya əlavə edildi: {p.title}", path="/api/v1/legal/permits"
    )
    await db.commit()
    return {"id": p.id, "title": p.title}


@router.patch("/permits/{permit_id}/quota")
async def update_permit_quota(permit_id: str, body: PermitQuotaPatch, db: AsyncSession = Depends(get_db)):
    p = (await db.execute(select(LegalPermitLicense).where(LegalPermitLicense.id == permit_id))).scalar_one_or_none()
    if not p:
        raise HTTPException(status_code=404, detail="İcazə tapılmadı.")
    p.quota_used = min(p.quota_total, max(0, body.quota_used))
    await db.commit()
    return {"id": p.id, "quota_used": p.quota_used, "quota_remaining": p.quota_total - p.quota_used}


@router.get("/audit-logs")
async def list_legal_audit(limit: int = Query(default=100, le=500), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(select(LegalAuditLog).where(LegalAuditLog.tenant_id == config.default_tenant_id).order_by(desc(LegalAuditLog.created_at)).limit(limit))
    ).scalars().all()
    return {
        "deletion_allowed": False,
        "logs": [
            {
                "id": r.id,
                "actor_name": r.actor_name,
                "action": r.action,
                "entity_type": r.entity_type,
                "summary": r.summary,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows
        ],
    }


@router.delete("/audit-logs/{log_id}")
async def forbid_legal_audit_delete(log_id: str):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={"code": "AUDIT_LOG_IMMUTABLE", "message": "Hüquq audit logları silinə bilməz!"},
    )

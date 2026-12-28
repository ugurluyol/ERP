from __future__ import annotations

import io
import re
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import record_legal_audit
from app.config import SERVICE_DIR, config
from app.database import get_db
from app.esign_adapter import (
    EsignReadyStubAdapter,
    compute_sha256,
    esign_adapter,
    extract_placeholders,
    render_template_body,
)
from app.models import LegalDocument, LegalDocumentTemplate
from uyol_sdk.company_context import get_requested_company_id

router = APIRouter(prefix="/api/v1/legal", tags=["Hüquq: Sənəd Arxivi, Şablon Yaradıcı & E-İmza Hazırlığı"])

LEGAL_STORAGE_DIR = SERVICE_DIR / "storage" / "documents"
LEGAL_STORAGE_DIR.mkdir(parents=True, exist_ok=True)

DOC_CATEGORIES = [
    {"key": "cmr", "label": "CMR (Beynəlxalq Avto Qaimə)"},
    {"key": "bol", "label": "Bill of Lading (Dəniz Konosamenti)"},
    {"key": "awb", "label": "Air Waybill (Hava Qaiməsi)"},
    {"key": "invoice", "label": "Commercial Invoice"},
    {"key": "packing_list", "label": "Packing List (Qablaşdırma)"},
    {"key": "origin_cert", "label": "Mənşə Sertifikatı (CT-1 / EUR.1)"},
    {"key": "phytosanitary", "label": "Fitosanitar / Baytarlıq"},
    {"key": "contract", "label": "Daşıma / Ekspedisiya Müqaviləsi"},
    {"key": "poa", "label": "Vəkalətnamə (Etibarnamə)"},
    {"key": "claim", "label": "Reklamasiya / Zərər Aktı"},
    {"key": "insurance", "label": "CMR / Yük Sığorta Polisi"},
    {"key": "other", "label": "Digər Hüquqi Sənəd"},
]


def _safe_filename(original: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(original).name).strip("_")
    return f"{uuid4().hex[:10]}_{clean or 'legal_doc.txt'}"


class TemplateCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=200)
    category: str = Field(default="contract", pattern="^(cmr|contract|customs|claim|poa|act|other)$")
    description: str = ""
    body_template: str = Field(..., min_length=10)


class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    body_template: Optional[str] = None


class GenerateFromTemplateRequest(BaseModel):
    template_id: str
    title: str = Field(..., min_length=3, max_length=220)
    shipment_code: str = ""
    counterparty_name: str = ""
    values: dict[str, Any] = Field(default_factory=dict)
    esign_provider: str = Field(default="none", pattern="^(none|asan_imza|sima_imza|e_imza_az)$")


class EsignPrepareRequest(BaseModel):
    provider: str = Field(default="asan_imza", pattern="^(asan_imza|sima_imza|e_imza_az)$")
    signer_name: str = Field(default="Elşən Məmmədov", min_length=2, max_length=140)


def _serialize_template(t: LegalDocumentTemplate) -> dict[str, Any]:
    return {
        "id": t.id,
        "code": t.code,
        "name": t.name,
        "category": t.category,
        "description": t.description,
        "body_template": t.body_template,
        "placeholders": t.placeholders or extract_placeholders(t.body_template),
        "is_system": t.is_system,
        "created_by": t.created_by,
        "updated_at": t.updated_at.isoformat() if t.updated_at else "",
    }


def _serialize_doc(d: LegalDocument) -> dict[str, Any]:
    return {
        "id": d.id,
        "company_id": getattr(d, "company_id", "") or "",
        "doc_number": d.doc_number,
        "title": d.title,
        "category": d.category,
        "category_label": next((c["label"] for c in DOC_CATEGORIES if c["key"] == d.category), d.category),
        "shipment_code": d.shipment_code,
        "counterparty_name": d.counterparty_name,
        "template_id": d.template_id,
        "version": d.version,
        "content_text": d.content_text,
        "original_filename": d.original_filename,
        "has_file": bool(d.stored_filename),
        "content_type": d.content_type,
        "file_size_bytes": d.file_size_bytes,
        "sha256_hash": d.sha256_hash,
        "download_url": f"/api/v1/legal/documents/{d.id}/download",
        "esign_provider": d.esign_provider,
        "esign_status": d.esign_status,
        "esign_transaction_id": d.esign_transaction_id,
        "signer_name": d.signer_name,
        "signed_at": d.signed_at.isoformat() if d.signed_at else None,
        "status": d.status,
        "expiry_date": d.expiry_date.isoformat() if d.expiry_date else None,
        "uploaded_by": d.uploaded_by,
        "notes": d.notes,
        "created_at": d.created_at.isoformat() if d.created_at else "",
    }


@router.get("/meta")
async def get_legal_meta():
    return {
        "doc_categories": DOC_CATEGORIES,
        "esign_providers": EsignReadyStubAdapter.SUPPORTED_PROVIDERS,
        "esign_live_active": False,
        "esign_note": "E-İmza (ASAN İmza / SİMA / e-imza.az) arxitekturası və SHA-256 sənəd heşləmə hazırdır; canlı açarlar sonradan əlavə ediləcək.",
    }


# ---------- Templates Builder (Built-in + User Custom Templates) ----------

@router.get("/templates")
async def list_templates(category: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    stmt = select(LegalDocumentTemplate).where(LegalDocumentTemplate.tenant_id == tid)
    if category:
        stmt = stmt.where(LegalDocumentTemplate.category == category)
    rows = (await db.execute(stmt.order_by(LegalDocumentTemplate.is_system.desc(), desc(LegalDocumentTemplate.created_at)))).scalars().all()
    return {"total": len(rows), "templates": [_serialize_template(t) for t in rows]}


@router.post("/templates")
async def create_user_template(body: TemplateCreate, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    placeholders = extract_placeholders(body.body_template)
    tpl = LegalDocumentTemplate(
        tenant_id=tid,
        code=f"TPL-USR-{str(uuid4().int)[:4]}",
        name=body.name.strip(),
        category=body.category,
        description=body.description.strip(),
        body_template=body.body_template,
        placeholders=placeholders,
        is_system=False,
    )
    db.add(tpl)
    await record_legal_audit(
        db, action="CREATE_TEMPLATE", entity_type="Sənəd Şablonu", entity_ref=tpl.code, summary=f"İstifadəçi öz şablonunu yaratdı: {tpl.name} ({len(placeholders)} dəyişən)", path="/api/v1/legal/templates"
    )
    await db.commit()
    await db.refresh(tpl)
    return _serialize_template(tpl)


@router.patch("/templates/{template_id}")
async def update_template(template_id: str, body: TemplateUpdate, db: AsyncSession = Depends(get_db)):
    tpl = (await db.execute(select(LegalDocumentTemplate).where(LegalDocumentTemplate.id == template_id))).scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=404, detail="Şablon tapılmadı.")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(tpl, k, v)
    tpl.placeholders = extract_placeholders(tpl.body_template)
    await record_legal_audit(
        db, action="UPDATE_TEMPLATE", entity_type="Sənəd Şablonu", entity_ref=tpl.code, summary=f"Şablon yeniləndi: {tpl.name}", http_method="PATCH", path=f"/api/v1/legal/templates/{template_id}"
    )
    await db.commit()
    return _serialize_template(tpl)


@router.delete("/templates/{template_id}")
async def delete_template(template_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tpl = (await db.execute(select(LegalDocumentTemplate).where(LegalDocumentTemplate.id == template_id))).scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=404, detail="Şablon tapılmadı.")
    if tpl.is_system:
        raise HTTPException(status_code=400, detail="Sistemin əsas şablonunu silmək olmaz (redaktə edə və ya yenisini yarada bilərsiniz).")
    name = tpl.name
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="06-legal",
        entity_type="legal_template",
        entity_label="Müqavilə Şablonu",
        entity_id=tpl.id,
        title=name,
        subtitle=tpl.category or "",
        obj=tpl,
        request=request,
    )
    await db.delete(tpl)
    await record_legal_audit(
        db, action="DELETE_TEMPLATE", entity_type="Sənəd Şablonu", entity_ref=name, summary=f"İstifadəçi şablonu Səbətə köçürüldü (7 gün): {name}", http_method="DELETE", path=f"/api/v1/legal/templates/{template_id}"
    )
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}


# ---------- Document Vault (Upload, Generate from Template, Download, E-Imza Ready) ----------

@router.get("/documents")
async def list_legal_documents(
    request: Request,
    category: Optional[str] = None,
    shipment_code: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(LegalDocument).where(LegalDocument.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(LegalDocument.company_id == req_cid)
    if category:
        stmt = stmt.where(LegalDocument.category == category)
    if shipment_code:
        stmt = stmt.where(LegalDocument.shipment_code == shipment_code)
    rows = (await db.execute(stmt.order_by(desc(LegalDocument.created_at)))).scalars().all()
    return {"total": len(rows), "documents": [_serialize_doc(d) for d in rows]}


@router.post("/documents/generate-from-template")
async def generate_document_from_template(
    body: GenerateFromTemplateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    tpl = (await db.execute(select(LegalDocumentTemplate).where(LegalDocumentTemplate.id == body.template_id))).scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=404, detail="Şablon tapılmadı.")

    rendered = render_template_body(tpl.body_template, body.values)
    raw = rendered.encode("utf-8-sig")
    doc_no = f"DOC-{date.today().strftime('%Y%m')}-{str(uuid4().int)[:5]}"
    stored = _safe_filename(f"{doc_no}.txt")
    (LEGAL_STORAGE_DIR / stored).write_bytes(raw)
    sha = compute_sha256(raw)

    doc = LegalDocument(
        tenant_id=tid,
        company_id=resolved_cid,
        doc_number=doc_no,
        title=body.title.strip(),
        category=tpl.category if tpl.category in {c["key"] for c in DOC_CATEGORIES} else "other",
        shipment_code=body.shipment_code.strip(),
        counterparty_name=body.counterparty_name.strip(),
        template_id=tpl.id,
        content_text=rendered,
        original_filename=f"{doc_no}.txt",
        stored_filename=stored,
        content_type="text/plain; charset=utf-8",
        file_size_bytes=len(raw),
        sha256_hash=sha,
        esign_provider=body.esign_provider,
        esign_status="pending_signature" if body.esign_provider != "none" else "not_required",
    )
    db.add(doc)
    await record_legal_audit(
        db, action="GENERATE_DOC", entity_type="Hüquqi Sənəd", entity_ref=doc_no, summary=f"«{tpl.name}» şablonundan yeni sənəd yaradıldı: {doc.title}", path="/api/v1/legal/documents/generate-from-template"
    )
    await db.commit()
    await db.refresh(doc)
    return _serialize_doc(doc)


@router.post("/documents/upload")
async def upload_legal_document(
    request: Request,
    title: str = Form(...),
    category: str = Form("cmr"),
    shipment_code: str = Form(""),
    counterparty_name: str = Form(""),
    expiry_date: Optional[str] = Form(None),
    notes: str = Form(""),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Fayl boşdur.")
    doc_no = f"DOC-{date.today().strftime('%Y%m')}-{str(uuid4().int)[:5]}"
    stored = _safe_filename(file.filename or f"{doc_no}.pdf")
    (LEGAL_STORAGE_DIR / stored).write_bytes(raw)
    sha = compute_sha256(raw)

    doc = LegalDocument(
        tenant_id=tid,
        company_id=resolved_cid,
        doc_number=doc_no,
        title=title.strip(),
        category=category,
        shipment_code=shipment_code.strip(),
        counterparty_name=counterparty_name.strip(),
        original_filename=file.filename or stored,
        stored_filename=stored,
        content_type=file.content_type or "application/octet-stream",
        file_size_bytes=len(raw),
        sha256_hash=sha,
        expiry_date=date.fromisoformat(expiry_date) if expiry_date else None,
        notes=notes.strip(),
    )
    db.add(doc)
    await record_legal_audit(
        db, action="UPLOAD_DOC", entity_type="Hüquqi Sənəd", entity_ref=doc_no, summary=f"Sənəd arxivə yükləndi: {doc.title} ({doc.original_filename})", path="/api/v1/legal/documents/upload"
    )
    await db.commit()
    await db.refresh(doc)
    return _serialize_doc(doc)


@router.get("/documents/{doc_id}/download")
async def download_legal_document(doc_id: str, inline: bool = Query(default=False), db: AsyncSession = Depends(get_db)):
    doc = (await db.execute(select(LegalDocument).where(LegalDocument.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    if doc.stored_filename:
        fpath = LEGAL_STORAGE_DIR / doc.stored_filename
        if fpath.exists():
            disp = "inline" if inline else "attachment"
            return FileResponse(
                path=str(fpath),
                media_type=doc.content_type or "application/octet-stream",
                headers={"Content-Disposition": f'{disp}; filename="{doc.original_filename}"'},
            )
    return StreamingResponse(
        io.BytesIO((doc.content_text or "").encode("utf-8-sig")),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{doc.doc_number}.txt"'},
    )


@router.post("/documents/{doc_id}/esign/prepare")
async def prepare_esign_for_document(doc_id: str, body: EsignPrepareRequest, db: AsyncSession = Depends(get_db)):
    """Prepares an ASAN İmza / SİMA İmza / e-imza.az ready cryptographic SHA-256 envelope (live signing hook)."""
    doc = (await db.execute(select(LegalDocument).where(LegalDocument.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    if not doc.sha256_hash:
        doc.sha256_hash = compute_sha256((doc.content_text or doc.title).encode("utf-8"))

    env = esign_adapter.prepare_signature_envelope(
        document_id=doc.id,
        doc_number=doc.doc_number,
        sha256_hash=doc.sha256_hash,
        provider=body.provider,
        signer_name=body.signer_name,
    )
    doc.esign_provider = env["provider"]
    doc.esign_status = env["esign_status"]
    doc.esign_transaction_id = env["transaction_id"]
    doc.signer_name = body.signer_name
    await record_legal_audit(
        db, action="ESIGN_PREPARE", entity_type="E-İmza", entity_ref=doc.doc_number, summary=f"{doc.doc_number} üçün {env['provider_label']} paketi hazırlandı (TX: {env['transaction_id']})", path=f"/api/v1/legal/documents/{doc_id}/esign/prepare"
    )
    await db.commit()
    return {"envelope": env, "document": _serialize_doc(doc)}

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.contracts.events import EVENT_DOCUMENT_GENERATED
from app.kernel.auth import RequestContext
from app.kernel.database import get_db
from app.kernel.entitlements import require_module
from app.kernel.entity_helpers import get_merged_columns, xlsx_streaming_response
from app.kernel.esignature import ESIGNATURE_PROVIDERS, list_esignature_providers
from app.kernel.event_bus import DomainEvent, event_bus
from app.kernel.excel import export_rows_to_xlsx, parse_spreadsheet_bytes
from app.modules.documents.models import DocumentTemplate, StoredDocument

router = APIRouter(
    prefix="/api/v1/documents",
    tags=["Module 6: Documents, Template Builder & E-Signature Ready"],
    dependencies=[Depends(require_module("documents"))],
)

DOCUMENT_COLUMNS = [
    {"key": "doc_number", "label": "Sənəd №"},
    {"key": "title", "label": "Başlıq"},
    {"key": "doc_type", "label": "Sənəd növü"},
    {"key": "reference_code", "label": "Əlaqəli kod"},
    {"key": "customer_name", "label": "Müştəri"},
    {"key": "status", "label": "Status"},
    {"key": "esign_status", "label": "E-İmza statusu"},
    {"key": "esign_provider", "label": "E-İmza provayderi"},
    {"key": "version", "label": "Versiya"},
    {"key": "created_by", "label": "Yaradan"},
]

PLACEHOLDER_REGEX = re.compile(r"\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}")


def _extract_variables(template_html: str) -> list[str]:
    return sorted(set(PLACEHOLDER_REGEX.findall(template_html or "")))


def _render_template(template_html: str, data: dict[str, Any]) -> str:
    def _replace(match: re.Match) -> str:
        key = match.group(1)
        val = data.get(key)
        if val is None and "." in key:
            parts = key.split(".")
            cur: Any = data
            for p in parts:
                if isinstance(cur, dict) and p in cur:
                    cur = cur[p]
                else:
                    cur = None
                    break
            val = cur
        return str(val) if val is not None else f"{{{{{key}}}}}"

    return PLACEHOLDER_REGEX.sub(_replace, template_html)


class TemplateCreate(BaseModel):
    code: Optional[str] = None
    name: str = Field(..., min_length=2, max_length=160)
    category: str = "custom"
    description: str = ""
    body_html: str


class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    body_html: Optional[str] = None


class GenerateDocumentRequest(BaseModel):
    template_id: str
    title: Optional[str] = None
    doc_type: Optional[str] = None
    reference_type: str = "shipment"
    reference_code: str = ""
    customer_name: str = ""
    variables: dict[str, Any] = Field(default_factory=dict)
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class ESignInitiateRequest(BaseModel):
    provider: str = "asan_imza"  # asan_imza|sima|docusign
    signer_name: str
    signer_identifier: str  # FIN / phone / email


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _serialize_tpl(t: DocumentTemplate) -> dict:
    return {
        "id": t.id,
        "code": t.code,
        "name": t.name,
        "category": t.category,
        "description": t.description,
        "body_html": t.body_html,
        "variables": t.variables or _extract_variables(t.body_html),
        "is_system": t.is_system,
        "version": t.version,
    }


def _serialize_doc(d: StoredDocument) -> dict:
    return {
        "id": d.id,
        "doc_number": d.doc_number,
        "title": d.title,
        "doc_type": d.doc_type,
        "template_id": d.template_id,
        "reference_type": d.reference_type,
        "reference_code": d.reference_code,
        "customer_name": d.customer_name,
        "rendered_html": d.rendered_html,
        "variables_snapshot": d.variables_snapshot or {},
        "status": d.status,
        "version": d.version,
        "esign_status": d.esign_status,
        "esign_provider": d.esign_provider,
        "esign_request_id": d.esign_request_id,
        "esign_signer": d.esign_signer,
        "esign_history": d.esign_history or [],
        "custom_fields": d.custom_fields or {},
        "created_by": d.created_by,
        "created_at": d.created_at.isoformat() if d.created_at else "",
    }


# ---------- Templates CRUD (Built-in + User Custom Template Builder) ----------

@router.get("/templates")
async def list_templates(
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(DocumentTemplate)
            .where(DocumentTemplate.tenant_id == ctx.tenant_id)
            .order_by(DocumentTemplate.is_system.desc(), DocumentTemplate.created_at.desc())
        )
    ).scalars().all()
    return [_serialize_tpl(r) for r in rows]


@router.post("/templates")
async def create_template(
    body: TemplateCreate,
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    cnt = len((await db.execute(select(DocumentTemplate.id).where(DocumentTemplate.tenant_id == ctx.tenant_id))).all())
    tpl = DocumentTemplate(
        tenant_id=ctx.tenant_id,
        code=body.code or f"TPL-USR-{cnt + 1:03d}",
        name=body.name.strip(),
        category=body.category,
        description=body.description,
        body_html=body.body_html,
        variables=_extract_variables(body.body_html),
        is_system=False,
        version=1,
    )
    db.add(tpl)
    await db.commit()
    await db.refresh(tpl)
    return _serialize_tpl(tpl)


@router.patch("/templates/{template_id}")
async def update_template(
    template_id: str,
    body: TemplateUpdate,
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    tpl = (
        await db.execute(
            select(DocumentTemplate).where(
                DocumentTemplate.id == template_id, DocumentTemplate.tenant_id == ctx.tenant_id
            )
        )
    ).scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=404, detail="Şablon tapılmadı")

    if body.name is not None:
        tpl.name = body.name
    if body.category is not None:
        tpl.category = body.category
    if body.description is not None:
        tpl.description = body.description
    if body.body_html is not None:
        tpl.body_html = body.body_html
        tpl.variables = _extract_variables(body.body_html)
        tpl.version += 1

    await db.commit()
    await db.refresh(tpl)
    return _serialize_tpl(tpl)


@router.delete("/templates/{template_id}")
async def delete_template(
    template_id: str,
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    tpl = (
        await db.execute(
            select(DocumentTemplate).where(
                DocumentTemplate.id == template_id, DocumentTemplate.tenant_id == ctx.tenant_id
            )
        )
    ).scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=404, detail="Şablon tapılmadı")
    if tpl.is_system:
        raise HTTPException(status_code=400, detail="Sistem şablonunu silmək olmaz; kopyalayıb öz versiyanızı yarada bilərsiniz.")
    await db.delete(tpl)
    await db.commit()
    return {"deleted": True, "id": template_id}


# ---------- Documents Archive & Generation ----------

@router.get("/records")
async def list_documents(
    reference_code: Optional[str] = None,
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(StoredDocument).where(StoredDocument.tenant_id == ctx.tenant_id)
    if reference_code:
        stmt = stmt.where(StoredDocument.reference_code == reference_code)
    stmt = stmt.order_by(StoredDocument.created_at.desc())
    rows = (await db.execute(stmt)).scalars().all()
    return [_serialize_doc(r) for r in rows]


@router.post("/generate")
async def generate_document(
    body: GenerateDocumentRequest,
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    tpl = (
        await db.execute(
            select(DocumentTemplate).where(
                DocumentTemplate.id == body.template_id, DocumentTemplate.tenant_id == ctx.tenant_id
            )
        )
    ).scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=404, detail="Şablon tapılmadı")

    cnt = len((await db.execute(select(StoredDocument.id).where(StoredDocument.tenant_id == ctx.tenant_id))).all())
    doc_num = f"DOC-2026-{cnt + 101:04d}"

    merged_vars = {
        "doc.number": doc_num,
        "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "customer.name": body.customer_name,
        "shipment.code": body.reference_code,
        **body.variables,
    }
    rendered = _render_template(tpl.body_html, merged_vars)

    doc = StoredDocument(
        tenant_id=ctx.tenant_id,
        doc_number=doc_num,
        title=body.title or f"{tpl.name} — {body.reference_code or doc_num}",
        doc_type=body.doc_type or tpl.code,
        template_id=tpl.id,
        reference_type=body.reference_type,
        reference_code=body.reference_code,
        customer_name=body.customer_name,
        rendered_html=rendered,
        variables_snapshot=merged_vars,
        status="saved",
        created_by=ctx.full_name,
        custom_fields=body.custom_fields,
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    await event_bus.publish(
        DomainEvent(
            event_name=EVENT_DOCUMENT_GENERATED,
            tenant_id=ctx.tenant_id,
            source_module="documents",
            payload={"doc_number": doc.doc_number, "doc_type": doc.doc_type, "reference_code": doc.reference_code},
        )
    )
    return _serialize_doc(doc)


@router.get("/esignature/providers")
async def get_esign_providers(ctx: RequestContext = Depends(require_module("documents"))):
    return {"providers": list_esignature_providers()}


@router.post("/records/{doc_id}/esignature")
async def initiate_esignature(
    doc_id: str,
    body: ESignInitiateRequest,
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id, StoredDocument.tenant_id == ctx.tenant_id
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı")

    provider = ESIGNATURE_PROVIDERS.get(body.provider)
    if not provider:
        raise HTTPException(status_code=400, detail="Naməlum E-İmza provayderi")

    result = await provider.initiate_signature(
        document_id=doc.id,
        document_title=doc.title,
        signer_name=body.signer_name,
        signer_identifier=body.signer_identifier,
    )
    doc.esign_status = result["status"]
    doc.esign_provider = body.provider
    doc.esign_request_id = result["external_request_id"]
    doc.esign_signer = f"{body.signer_name} ({body.signer_identifier})"
    hist = list(doc.esign_history or [])
    hist.append(result)
    doc.esign_history = hist
    await db.commit()
    await db.refresh(doc)
    return {"document": _serialize_doc(doc), "esign_response": result}


@router.patch("/records/{doc_id}/custom-fields")
async def patch_doc_custom(
    doc_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    doc = (
        await db.execute(
            select(StoredDocument).where(StoredDocument.id == doc_id, StoredDocument.tenant_id == ctx.tenant_id)
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı")
    doc.custom_fields = {**(doc.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize_doc(doc)


@router.get("/records/export")
async def export_documents(
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(StoredDocument).where(StoredDocument.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "documents_records", DOCUMENT_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Sənədlər", cols, [_serialize_doc(r) for r in rows]), "uyol_documents.xlsx")


@router.get("/records/template")
async def template_documents(
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "documents_records", DOCUMENT_COLUMNS)
    sample = [{"doc_number": "DOC-2026-0999", "title": "CMR Sənədi — UY-SHP-1001", "doc_type": "CMR", "reference_code": "UY-SHP-1001", "customer_name": "AzərSənaye MMC", "status": "saved", "esign_status": "unsigned", "esign_provider": "", "version": 1, "created_by": "Elşən Məmmədov", "custom_fields": {}}]
    return xlsx_streaming_response(export_rows_to_xlsx("Sənəd Şablonu", cols, sample), "uyol_documents_template.xlsx")


@router.post("/records/import")
async def import_documents(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("documents")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "documents_records", DOCUMENT_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "docs.xlsx", cols)
    cnt = len((await db.execute(select(StoredDocument.id).where(StoredDocument.tenant_id == ctx.tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        title = str(rec.get("title") or "").strip()
        if not title:
            errors.append({"row": idx + 2, "message": "Sənəd başlığı boşdur"})
            continue
        db.add(
            StoredDocument(
                tenant_id=ctx.tenant_id,
                doc_number=str(rec.get("doc_number") or f"DOC-2026-{cnt + imported + 101:04d}"),
                title=title,
                doc_type=str(rec.get("doc_type") or "Custom"),
                reference_code=str(rec.get("reference_code") or ""),
                customer_name=str(rec.get("customer_name") or ""),
                status=str(rec.get("status") or "saved"),
                esign_status=str(rec.get("esign_status") or "unsigned"),
                created_by=ctx.full_name,
                rendered_html=f"<div style='font-family:Poppins,sans-serif;padding:24px'><h2>{title}</h2><p>Excel-dən idxal olunmuş sənəd qeydi.</p></div>",
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}

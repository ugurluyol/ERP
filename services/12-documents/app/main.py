from __future__ import annotations

import hashlib
import mimetypes
import re
import secrets
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional
from uuid import uuid4

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import STORAGE_ROOT, config
from app.database import engine, get_db, init_db
from app.models import DocumentTableLink, StoredDocument
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import _verify_token_identity, attach_service_license_guard

DOCUMENTS_ENTITY_TABLES = {
    "stored_documents": "stored_documents",
    "document_table_links": "document_table_links",
}

VALID_CATEGORIES = {
    "general",
    "cmr",
    "tir",
    "receipt",
    "invoice",
    "contract",
    "customs",
    "driver_doc",
    "photo",
    "voice",
}


def _safe_filename(name: str) -> str:
    base = Path(name or "sened.bin").name
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return clean[:140] or "sened.bin"


def _doc_download_path(doc_id: str) -> str:
    return f"/svc/documents/api/v1/documents/{doc_id}/download"


def _doc_preview_path(doc_id: str) -> str:
    return f"/svc/documents/api/v1/documents/{doc_id}/preview"


def _serialize_link(lk: DocumentTableLink, doc: StoredDocument | None = None) -> dict[str, Any]:
    out = {
        "id": lk.id,
        "document_id": lk.document_id,
        "table_id": lk.table_id,
        "row_id": lk.row_id,
        "column_key": lk.column_key,
        "label": lk.label or (doc.original_filename if doc else ""),
        "linked_by_name": lk.linked_by_name,
        "download_url": _doc_download_path(lk.document_id),
        "preview_url": _doc_preview_path(lk.document_id),
        "created_at": lk.created_at.isoformat() if lk.created_at else "",
    }
    if doc is not None:
        out["filename"] = doc.original_filename
        out["content_type"] = doc.content_type
        out["size_bytes"] = doc.size_bytes
        out["category"] = doc.category
        out["source"] = doc.source
    return out


def _serialize_doc(doc: StoredDocument, links: list[DocumentTableLink] | None = None) -> dict[str, Any]:
    base_pub = config.public_base_url.rstrip("/")
    dl_path = _doc_download_path(doc.id)
    prev_path = _doc_preview_path(doc.id)
    return {
        "id": doc.id,
        "tenant_id": doc.tenant_id,
        "filename": doc.original_filename,
        "original_filename": doc.original_filename,
        "content_type": doc.content_type,
        "size_bytes": doc.size_bytes,
        "sha256": doc.sha256,
        "category": doc.category,
        "source": doc.source,
        "source_ref": doc.source_ref,
        "description": doc.description,
        "tags": doc.tags_json or [],
        "uploaded_by_name": doc.uploaded_by_name,
        "uploaded_by_email": doc.uploaded_by_email,
        "download_url": dl_path,
        "preview_url": prev_path,
        "public_link": f"{base_pub}{dl_path}",
        "links": [_serialize_link(l) for l in (links or [])],
        "created_at": doc.created_at.isoformat() if doc.created_at else "",
    }


async def _resolve_actor(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    token_query: Optional[str] = None,
) -> dict[str, Any]:
    # 1. Trusted microservice-to-microservice (e.g. 13-telegram uploading incoming driver docs/voice)
    if (
        config.internal_sync_secret
        and x_internal_sync_secret
        and secrets.compare_digest(x_internal_sync_secret.strip(), config.internal_sync_secret)
    ):
        return {
            "authenticated": True,
            "internal": True,
            "tenant_id": (x_tenant_id or "").strip() or config.default_tenant_id,
            "actor_name": "Sistem (Internal)",
            "actor_email": "",
            "is_owner_or_super": True,
            "permissions": set(),
        }

    # 2. Bearer token from header or ?token= (for browser <img>/<audio>/<a> media loading)
    raw_token = ""
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization[7:].strip()
    elif token_query and token_query.strip():
        raw_token = token_query.strip()

    if raw_token:
        ident = await _verify_token_identity(raw_token)
        if ident:
            return {
                "authenticated": True,
                "internal": False,
                "tenant_id": str(ident.get("tenant_id") or config.default_tenant_id),
                "actor_name": str(ident.get("full_name") or ident.get("email") or "İstifadəçi"),
                "actor_email": str(ident.get("email") or ""),
                "is_owner_or_super": bool(ident.get("is_owner_or_super", False)),
                "permissions": set(ident.get("action_permissions") or []),
            }
        raise HTTPException(status_code=401, detail="Etibarsız və ya vaxtı bitmiş sessiya tokeni.")

    if config.app_env.lower() == "prod":
        raise HTTPException(status_code=401, detail="Sənədlər bazasına giriş üçün login olun.")

    # Dev fallback
    return {
        "authenticated": False,
        "internal": False,
        "tenant_id": (x_tenant_id or "").strip() or config.default_tenant_id,
        "actor_name": "Dev İstifadəçi",
        "actor_email": "",
        "is_owner_or_super": True,
        "permissions": set(),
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
        "U YOL ERP — Servis 12: Sənədlər Bazası (Müstəqil Fayl & Sənəd Anbarı). "
        "Telegram, Çat və ERP modullarından gələn bütün PDF, şəkil, səsli mesaj və sənədləri "
        "təhlükəsiz saxlayır və database cədvəllərinə linklə bağlayır."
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
    "documents",
    exempt_prefixes=(
        "/api/v1/documents/internal/",
        "/api/v1/documents/",  # Fine-grained auth + ?token= media download handled inside endpoints
    ),
)
app.include_router(
    create_dynamic_columns_router(
        service_name="12-documents",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=DOCUMENTS_ENTITY_TABLES,
    )
)


class CreateTableLinkRequest(BaseModel):
    table_id: str = Field(..., min_length=1, max_length=64)
    row_id: str = Field(..., min_length=1, max_length=120)
    column_key: str = Field(default="documents", max_length=80)
    label: str = Field(default="", max_length=180)


@app.get("/health", tags=["Health"])
async def health():
    return {
        "service": "12-documents",
        "status": "ok",
        "port": config.port,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }


@app.post("/api/v1/documents/upload", status_code=201, tags=["Documents"])
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    category: str = Form(default="general"),
    source: str = Form(default="upload"),
    source_ref: str = Form(default=""),
    description: str = Form(default=""),
    tags: str = Form(default=""),
    uploaded_by_name: str = Form(default=""),
    uploaded_by_email: str = Form(default=""),
    tenant_id_form: str = Form(default=""),
    table_id: str = Form(default=""),
    row_id: str = Form(default=""),
    link_label: str = Form(default=""),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Stores a document/photo/voice file in the vault and optionally links it to a database table row."""
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id or tenant_id_form,
    )
    _require_perm(actor, "documents.vault.upload", "Sənəd yükləmək üçün «documents.vault.upload» icazəsi tələb olunur.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Boş fayl yüklənə bilməz.")
    if len(raw_bytes) > config.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Fayl maksimum icazəli həcmdən ({config.max_upload_bytes // (1024 * 1024)} MB) böyükdür.",
        )

    eff_tid = (tenant_id_form.strip() if actor.get("internal") and tenant_id_form.strip() else actor["tenant_id"])
    cat = category.strip().lower()
    if cat not in VALID_CATEGORIES:
        cat = "general"

    orig_name = _safe_filename(file.filename or "sened.bin")
    guessed_ct = file.content_type or mimetypes.guess_type(orig_name)[0] or "application/octet-stream"
    doc_id = str(uuid4())
    digest = hashlib.sha256(raw_bytes).hexdigest()

    tenant_dir = STORAGE_ROOT / re.sub(r"[^A-Za-z0-9_-]+", "_", eff_tid)
    tenant_dir.mkdir(parents=True, exist_ok=True)
    stored_rel = f"{tenant_dir.name}/{doc_id}_{orig_name}"
    (STORAGE_ROOT / stored_rel).write_bytes(raw_bytes)

    tag_list = [t.strip() for t in (tags or "").split(",") if t.strip()][:20]
    doc = StoredDocument(
        id=doc_id,
        tenant_id=eff_tid,
        original_filename=orig_name,
        stored_filename=stored_rel,
        content_type=guessed_ct[:120],
        size_bytes=len(raw_bytes),
        sha256=digest,
        category=cat,
        source=(source or "upload").strip()[:32],
        source_ref=(source_ref or "").strip()[:180],
        description=(description or "").strip(),
        tags_json=tag_list,
        uploaded_by_name=(uploaded_by_name.strip() or actor["actor_name"])[:140],
        uploaded_by_email=(uploaded_by_email.strip() or actor["actor_email"])[:180],
    )
    db.add(doc)

    created_links: list[DocumentTableLink] = []
    if table_id.strip() and row_id.strip():
        lk = DocumentTableLink(
            tenant_id=eff_tid,
            document_id=doc.id,
            table_id=table_id.strip()[:64],
            row_id=row_id.strip()[:120],
            column_key="documents",
            label=(link_label.strip() or orig_name)[:180],
            linked_by_name=doc.uploaded_by_name,
        )
        db.add(lk)
        created_links.append(lk)

    await db.commit()
    await db.refresh(doc)
    return _serialize_doc(doc, created_links)


@app.get("/api/v1/documents", tags=["Documents"])
async def list_documents(
    request: Request,
    category: Optional[str] = None,
    source: Optional[str] = None,
    table_id: Optional[str] = None,
    row_id: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=500),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    _require_perm(actor, "documents.vault.view", "Sənədlər bazasına baxmaq üçün «documents.vault.view» icazəsi tələb olunur.")

    eff_tid = actor["tenant_id"]
    stmt = select(StoredDocument).where(
        StoredDocument.tenant_id == eff_tid,
        StoredDocument.is_deleted.is_(False),
    )
    if category and category.lower() != "all":
        stmt = stmt.where(StoredDocument.category == category.lower())
    if source and source.lower() != "all":
        stmt = stmt.where(StoredDocument.source == source.lower())
    if search and search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                StoredDocument.original_filename.ilike(pat),
                StoredDocument.description.ilike(pat),
                StoredDocument.source_ref.ilike(pat),
                StoredDocument.uploaded_by_name.ilike(pat),
            )
        )

    if table_id:
        link_stmt = select(DocumentTableLink.document_id).where(
            DocumentTableLink.tenant_id == eff_tid,
            DocumentTableLink.table_id == table_id,
        )
        if row_id:
            link_stmt = link_stmt.where(DocumentTableLink.row_id == row_id)
        doc_ids = [r[0] for r in (await db.execute(link_stmt)).all()]
        if not doc_ids:
            return {"total": 0, "documents": []}
        stmt = stmt.where(StoredDocument.id.in_(doc_ids))

    docs = (await db.execute(stmt.order_by(desc(StoredDocument.created_at)).limit(limit))).scalars().all()
    if not docs:
        return {"total": 0, "documents": []}

    link_rows = (
        await db.execute(
            select(DocumentTableLink).where(
                DocumentTableLink.tenant_id == eff_tid,
                DocumentTableLink.document_id.in_([d.id for d in docs]),
            )
        )
    ).scalars().all()
    links_map: dict[str, list[DocumentTableLink]] = {}
    for lk in link_rows:
        links_map.setdefault(lk.document_id, []).append(lk)

    return {
        "total": len(docs),
        "documents": [_serialize_doc(d, links_map.get(d.id, [])) for d in docs],
    }


@app.get("/api/v1/documents/table-links/{table_id}", tags=["Documents: Table Links"])
async def get_table_document_links(
    table_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Returns all document links grouped by row_id for a given ERP database table."""
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    eff_tid = actor["tenant_id"]

    rows = (
        await db.execute(
            select(DocumentTableLink, StoredDocument)
            .join(StoredDocument, DocumentTableLink.document_id == StoredDocument.id)
            .where(
                DocumentTableLink.tenant_id == eff_tid,
                DocumentTableLink.table_id == table_id,
                StoredDocument.is_deleted.is_(False),
            )
            .order_by(desc(DocumentTableLink.created_at))
        )
    ).all()

    by_row: dict[str, list[dict[str, Any]]] = {}
    for lk, doc in rows:
        by_row.setdefault(lk.row_id, []).append(_serialize_link(lk, doc))
    return {"table_id": table_id, "total_links": len(rows), "links_by_row": by_row}


@app.get("/api/v1/documents/{doc_id}", tags=["Documents"])
async def get_document_meta(
    doc_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id,
                StoredDocument.tenant_id == actor["tenant_id"],
                StoredDocument.is_deleted.is_(False),
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    links = (
        await db.execute(
            select(DocumentTableLink).where(
                DocumentTableLink.tenant_id == actor["tenant_id"],
                DocumentTableLink.document_id == doc.id,
            )
        )
    ).scalars().all()
    return _serialize_doc(doc, list(links))


async def _serve_document_file(
    doc_id: str,
    request: Request,
    inline: bool,
    token: Optional[str],
    authorization: Optional[str],
    x_internal_sync_secret: Optional[str],
    x_tenant_id: Optional[str],
    db: AsyncSession,
):
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
        token_query=token,
    )
    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id,
                StoredDocument.tenant_id == actor["tenant_id"],
                StoredDocument.is_deleted.is_(False),
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    file_path = STORAGE_ROOT / doc.stored_filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Sənəd faylı diskdə tapılmadı.")

    disposition = "inline" if inline else "attachment"
    return FileResponse(
        path=str(file_path),
        media_type=doc.content_type or "application/octet-stream",
        filename=doc.original_filename,
        headers={"Content-Disposition": f'{disposition}; filename="{doc.original_filename}"'},
    )


@app.get("/api/v1/documents/{doc_id}/download", tags=["Documents"])
async def download_document(
    doc_id: str,
    request: Request,
    token: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    return await _serve_document_file(
        doc_id, request, False, token, authorization, x_internal_sync_secret, x_tenant_id, db
    )


@app.get("/api/v1/documents/{doc_id}/preview", tags=["Documents"])
async def preview_document(
    doc_id: str,
    request: Request,
    token: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    return await _serve_document_file(
        doc_id, request, True, token, authorization, x_internal_sync_secret, x_tenant_id, db
    )


@app.post("/api/v1/documents/{doc_id}/links", status_code=201, tags=["Documents: Table Links"])
async def link_document_to_table(
    doc_id: str,
    body: CreateTableLinkRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Links an existing vaulted document to a specific ERP database table row (storing only the link!)."""
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    _require_perm(
        actor,
        "documents.vault.link_tables",
        "Sənədi cədvələ bağlamaq üçün «documents.vault.link_tables» icazəsi tələb olunur.",
    )
    eff_tid = actor["tenant_id"]
    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id,
                StoredDocument.tenant_id == eff_tid,
                StoredDocument.is_deleted.is_(False),
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")

    lk = DocumentTableLink(
        tenant_id=eff_tid,
        document_id=doc.id,
        table_id=body.table_id.strip()[:64],
        row_id=body.row_id.strip()[:120],
        column_key=(body.column_key or "documents").strip()[:80],
        label=(body.label.strip() or doc.original_filename)[:180],
        linked_by_name=actor["actor_name"][:140],
    )
    db.add(lk)
    await db.commit()
    await db.refresh(lk)
    return _serialize_link(lk, doc)


@app.delete("/api/v1/documents/links/{link_id}", tags=["Documents: Table Links"])
async def delete_table_link(
    link_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    _require_perm(
        actor,
        "documents.vault.link_tables",
        "Sənəd bağlantısını silmək üçün «documents.vault.link_tables» icazəsi tələb olunur.",
    )
    lk = (
        await db.execute(
            select(DocumentTableLink).where(
                DocumentTableLink.id == link_id,
                DocumentTableLink.tenant_id == actor["tenant_id"],
            )
        )
    ).scalar_one_or_none()
    if not lk:
        raise HTTPException(status_code=404, detail="Bağlantı tapılmadı.")
    await db.delete(lk)
    await db.commit()
    return {"deleted": True, "id": link_id}


@app.delete("/api/v1/documents/{doc_id}", tags=["Documents"])
async def delete_document(
    doc_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    _require_perm(
        actor,
        "documents.vault.delete",
        "Sənədi silmək üçün «documents.vault.delete» icazəsi tələb olunur.",
    )
    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id,
                StoredDocument.tenant_id == actor["tenant_id"],
                StoredDocument.is_deleted.is_(False),
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    doc.is_deleted = True
    await db.commit()
    return {"deleted": True, "id": doc_id}

from __future__ import annotations

import hashlib
import mimetypes
import re
import secrets
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timezone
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
from app.models import DocumentFolder, DocumentTableLink, PageFolderBinding, StoredDocument
from app.viewer_parser import render_document_preview_payload
from uyol_sdk.company_context import ensure_columns_exist, get_requested_company_id
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import _verify_token_identity, attach_service_license_guard

DOCUMENTS_ENTITY_TABLES = {
    "document_folders": "document_folders",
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


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _safe_filename(name: str) -> str:
    base = Path(name or "sened.bin").name
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return clean[:140] or "sened.bin"


def _doc_download_path(doc_id: str) -> str:
    return f"/svc/documents/api/v1/documents/{doc_id}/download"


def _doc_preview_path(doc_id: str) -> str:
    return f"/svc/documents/api/v1/documents/{doc_id}/preview"


def _serialize_folder(f: DocumentFolder) -> dict[str, Any]:
    return {
        "id": f.id,
        "tenant_id": f.tenant_id,
        "company_id": getattr(f, "company_id", "") or "",
        "parent_id": f.parent_id or "",
        "name": f.name,
        "color": f.color or "#DDF32C",
        "created_by_name": f.created_by_name,
        "created_at": f.created_at.isoformat() if f.created_at else "",
    }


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
        "company_id": getattr(doc, "company_id", "") or "",
        "folder_id": doc.folder_id or "",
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
        "is_starred": bool(getattr(doc, "is_starred", False)),
        "version": int(getattr(doc, "version", 1) or 1),
        "is_deleted": bool(doc.is_deleted),
        "uploaded_by_name": doc.uploaded_by_name,
        "uploaded_by_email": doc.uploaded_by_email,
        "download_url": dl_path,
        "preview_url": prev_path,
        "public_link": f"{base_pub}{dl_path}",
        "links": [_serialize_link(l) for l in (links or [])],
        "created_at": doc.created_at.isoformat() if doc.created_at else "",
        "updated_at": doc.updated_at.isoformat() if getattr(doc, "updated_at", None) else "",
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

    # 2. Bearer token from header or ?token= (for browser <iframe>/<img>/<audio>/<a> media loading)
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
        raise HTTPException(status_code=401, detail="UYOL Drive-a giriş üçün login olun.")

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
    perms = actor.get("permissions") or set()
    if perm_key not in perms:
        raise HTTPException(status_code=403, detail=detail)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await ensure_columns_exist(
        engine,
        {
            "document_folders": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "stored_documents": [("company_id", "VARCHAR(64) DEFAULT ''")],
        },
    )
    await init_dynamic_columns_schema(engine)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "UYOL ERP — Servis 12: UYOL Drive (Sənədlər & Fayllar). "
        "Google Drive üslubunda qovluqlar, faylları endirmədən daxildə oxumaq/redaktə etmək, "
        "zibil qutusu/bərpa və ERP cədvəllərinə linklə bağlanma."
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
        "/api/v1/documents/",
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


# ---------- Schemas ----------
class FolderCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    parent_id: str = Field(default="", max_length=64)
    color: str = Field(default="#DDF32C", max_length=24)
    company_id: str = Field(default="", max_length=64)


class FolderUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    parent_id: Optional[str] = Field(default=None, max_length=64)
    color: Optional[str] = Field(default=None, max_length=24)


class CreateTextDocumentRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=180)
    content: str = Field(default="")
    folder_id: str = Field(default="", max_length=64)
    category: str = Field(default="general", max_length=40)
    description: str = Field(default="", max_length=600)
    company_id: str = Field(default="", max_length=64)


class DocumentUpdateRequest(BaseModel):
    filename: Optional[str] = Field(default=None, min_length=1, max_length=220)
    description: Optional[str] = None
    category: Optional[str] = None
    folder_id: Optional[str] = None
    is_starred: Optional[bool] = None
    tags: Optional[list[str]] = None
    content_text: Optional[str] = None  # Inline text/MD/CSV/JSON editing!


class CreateTableLinkRequest(BaseModel):
    table_id: str = Field(..., min_length=1, max_length=64)
    row_id: str = Field(..., min_length=1, max_length=120)
    column_key: str = Field(default="documents", max_length=80)
    label: str = Field(default="", max_length=180)


class PageFolderBindRequest(BaseModel):
    page_key: str = Field(..., min_length=2, max_length=120)
    page_label: str = Field(default="", max_length=180)
    mode: str = Field(default="create")  # create | existing
    folder_id: str = Field(default="", max_length=64)
    folder_name: str = Field(default="", max_length=160)
    parent_id: str = Field(default="", max_length=64)
    color: str = Field(default="#DDF32C", max_length=24)


async def _collect_descendant_folder_ids(db: AsyncSession, tenant_id: str, root_folder_id: str) -> set[str]:
    """Returns `{root_folder_id}` plus all nested descendant folder IDs inside the same tenant."""
    if not root_folder_id:
        return set()
    rows = (
        await db.execute(
            select(DocumentFolder.id, DocumentFolder.parent_id).where(DocumentFolder.tenant_id == tenant_id)
        )
    ).all()
    children_map: dict[str, list[str]] = {}
    for fid, pid in rows:
        children_map.setdefault(pid or "", []).append(fid)
    visited: set[str] = {root_folder_id}
    stack = [root_folder_id]
    while stack:
        cur = stack.pop()
        for child_id in children_map.get(cur, []):
            if child_id not in visited:
                visited.add(child_id)
                stack.append(child_id)
    return visited


@app.get("/health", tags=["Health"])
async def health():
    return {
        "service": "12-documents",
        "status": "ok",
        "port": config.port,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }


# ---------- Folders (Google Drive-style) ----------
@app.get("/api/v1/documents/folders", tags=["Drive: Folders"])
async def list_folders(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.vault.view", "Qovluqları görmək üçün «documents.vault.view» icazəsi tələb olunur.")
    req_cid = get_requested_company_id(request)
    folder_stmt = select(DocumentFolder).where(DocumentFolder.tenant_id == actor["tenant_id"])
    if req_cid:
        folder_stmt = folder_stmt.where(DocumentFolder.company_id == req_cid)
    rows = (await db.execute(folder_stmt.order_by(DocumentFolder.name.asc()))).scalars().all()
    bindings = (
        await db.execute(
            select(PageFolderBinding).where(PageFolderBinding.tenant_id == actor["tenant_id"])
        )
    ).scalars().all()
    bound_by_folder: dict[str, list[dict[str, str]]] = {}
    for b in bindings:
        bound_by_folder.setdefault(b.folder_id, []).append(
            {"page_key": b.page_key, "page_label": b.page_label or b.page_key}
        )
    return {
        "folders": [
            {**_serialize_folder(f), "bound_pages": bound_by_folder.get(f.id, [])}
            for f in rows
        ]
    }


# ---------- Page <-> Drive Root Folder Binding (5th Operations Tab: "Sənədlər") ----------
@app.get("/api/v1/documents/page-binding", tags=["Drive: Page Folders"])
async def get_page_folder_binding(
    request: Request,
    page_key: str = Query(..., min_length=2, max_length=120),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.vault.view", "Sənədləri görmək üçün «documents.vault.view» icazəsi tələb olunur.")
    tid = actor["tenant_id"]
    pk = page_key.strip()

    binding = (
        await db.execute(
            select(PageFolderBinding).where(
                PageFolderBinding.tenant_id == tid,
                PageFolderBinding.page_key == pk,
            )
        )
    ).scalar_one_or_none()
    if not binding:
        return {
            "bound": False,
            "stale": False,
            "page_key": pk,
            "page_label": "",
            "folder": None,
            "total_documents": 0,
            "total_subfolders": 0,
        }

    folder = (
        await db.execute(
            select(DocumentFolder).where(
                DocumentFolder.id == binding.folder_id,
                DocumentFolder.tenant_id == tid,
            )
        )
    ).scalar_one_or_none()
    if not folder:
        return {
            "bound": False,
            "stale": True,
            "page_key": pk,
            "page_label": binding.page_label,
            "folder": None,
            "total_documents": 0,
            "total_subfolders": 0,
        }

    desc_ids = await _collect_descendant_folder_ids(db, tid, folder.id)
    doc_cnt = (
        await db.execute(
            select(StoredDocument.id).where(
                StoredDocument.tenant_id == tid,
                StoredDocument.is_deleted.is_(False),
                StoredDocument.folder_id.in_(list(desc_ids)),
            )
        )
    ).scalars().all()
    return {
        "bound": True,
        "stale": False,
        "page_key": pk,
        "page_label": binding.page_label,
        "folder": _serialize_folder(folder),
        "total_documents": len(doc_cnt),
        "total_subfolders": max(0, len(desc_ids) - 1),
    }


@app.post("/api/v1/documents/page-binding", status_code=201, tags=["Drive: Page Folders"])
async def set_page_folder_binding(
    body: PageFolderBindRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(
        actor,
        "documents.folders.manage",
        "Bölmə üçün sənəd qovluğu yaratmaq və ya bağlamaq üçün «documents.folders.manage» icazəsi tələb olunur.",
    )
    tid = actor["tenant_id"]
    pk = body.page_key.strip()
    mode = (body.mode or "create").strip().lower()

    if mode == "existing":
        fid = body.folder_id.strip()
        if not fid:
            raise HTTPException(status_code=400, detail="Bağlamaq üçün mövcud qovluğu seçin.")
        folder = (
            await db.execute(
                select(DocumentFolder).where(DocumentFolder.id == fid, DocumentFolder.tenant_id == tid)
            )
        ).scalar_one_or_none()
        if not folder:
            raise HTTPException(status_code=404, detail="Seçilmiş Drive qovluğu tapılmadı.")
    else:
        fname = body.folder_name.strip()[:160]
        if not fname:
            raise HTTPException(status_code=400, detail="Yeni qovluğun adını daxil edin.")
        parent_id = body.parent_id.strip()
        if parent_id:
            parent_exists = (
                await db.execute(
                    select(DocumentFolder.id).where(DocumentFolder.id == parent_id, DocumentFolder.tenant_id == tid)
                )
            ).scalar_one_or_none()
            if not parent_exists:
                parent_id = ""
        folder = DocumentFolder(
            tenant_id=tid,
            company_id=(get_requested_company_id(request) or "").strip(),
            parent_id=parent_id,
            name=fname,
            color=body.color.strip() or "#DDF32C",
            created_by_name=actor["actor_name"][:140],
        )
        db.add(folder)
        await db.flush()

    existing_binding = (
        await db.execute(
            select(PageFolderBinding).where(
                PageFolderBinding.tenant_id == tid,
                PageFolderBinding.page_key == pk,
            )
        )
    ).scalar_one_or_none()
    if existing_binding:
        existing_binding.folder_id = folder.id
        if body.page_label.strip():
            existing_binding.page_label = body.page_label.strip()[:180]
        existing_binding.updated_at = _utcnow()
    else:
        db.add(
            PageFolderBinding(
                tenant_id=tid,
                page_key=pk,
                page_label=body.page_label.strip()[:180] or folder.name,
                folder_id=folder.id,
                created_by_name=actor["actor_name"][:140],
            )
        )

    await db.commit()
    await db.refresh(folder)
    desc_ids = await _collect_descendant_folder_ids(db, tid, folder.id)
    doc_cnt = (
        await db.execute(
            select(StoredDocument.id).where(
                StoredDocument.tenant_id == tid,
                StoredDocument.is_deleted.is_(False),
                StoredDocument.folder_id.in_(list(desc_ids)),
            )
        )
    ).scalars().all()
    return {
        "bound": True,
        "stale": False,
        "page_key": pk,
        "page_label": body.page_label.strip() or folder.name,
        "folder": _serialize_folder(folder),
        "total_documents": len(doc_cnt),
        "total_subfolders": max(0, len(desc_ids) - 1),
    }


@app.delete("/api/v1/documents/page-binding", tags=["Drive: Page Folders"])
async def unbind_page_folder(
    request: Request,
    page_key: str = Query(..., min_length=2, max_length=120),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.folders.manage", "Qovluq bağlantısını dəyişmək üçün «documents.folders.manage» icazəsi tələb olunur.")
    binding = (
        await db.execute(
            select(PageFolderBinding).where(
                PageFolderBinding.tenant_id == actor["tenant_id"],
                PageFolderBinding.page_key == page_key.strip(),
            )
        )
    ).scalar_one_or_none()
    if binding:
        await db.delete(binding)
        await db.commit()
    return {"unbound": True, "page_key": page_key.strip()}


@app.post("/api/v1/documents/folders", status_code=201, tags=["Drive: Folders"])
async def create_folder(
    body: FolderCreateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.folders.manage", "Qovluq yaratmaq üçün «documents.folders.manage» icazəsi tələb olunur.")
    resolved_cid = (body.company_id or get_requested_company_id(request) or "").strip()
    f = DocumentFolder(
        tenant_id=actor["tenant_id"],
        company_id=resolved_cid,
        parent_id=body.parent_id.strip(),
        name=body.name.strip()[:160],
        color=body.color.strip() or "#DDF32C",
        created_by_name=actor["actor_name"][:140],
    )
    db.add(f)
    await db.commit()
    await db.refresh(f)
    return _serialize_folder(f)


@app.patch("/api/v1/documents/folders/{folder_id}", tags=["Drive: Folders"])
async def update_folder(
    folder_id: str,
    body: FolderUpdateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.folders.manage", "Qovluğu dəyişmək üçün «documents.folders.manage» icazəsi tələb olunur.")
    f = (
        await db.execute(
            select(DocumentFolder).where(DocumentFolder.id == folder_id, DocumentFolder.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not f:
        raise HTTPException(status_code=404, detail="Qovluq tapılmadı.")
    if body.name is not None:
        f.name = body.name.strip()[:160]
    if body.color is not None:
        f.color = body.color.strip() or "#DDF32C"
    if body.parent_id is not None and body.parent_id != folder_id:
        f.parent_id = body.parent_id.strip()
    await db.commit()
    await db.refresh(f)
    return _serialize_folder(f)


@app.delete("/api/v1/documents/folders/{folder_id}", tags=["Drive: Folders"])
async def delete_folder(
    folder_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.folders.manage", "Qovluğu silmək üçün «documents.folders.manage» icazəsi tələb olunur.")
    f = (
        await db.execute(
            select(DocumentFolder).where(DocumentFolder.id == folder_id, DocumentFolder.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not f:
        raise HTTPException(status_code=404, detail="Qovluq tapılmadı.")
    # Move files & subfolders up to parent so nothing is ever lost
    docs = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.tenant_id == actor["tenant_id"],
                StoredDocument.folder_id == folder_id,
            )
        )
    ).scalars().all()
    for d in docs:
        d.folder_id = f.parent_id or ""
    subfolders = (
        await db.execute(
            select(DocumentFolder).where(
                DocumentFolder.tenant_id == actor["tenant_id"],
                DocumentFolder.parent_id == folder_id,
            )
        )
    ).scalars().all()
    for sf in subfolders:
        sf.parent_id = f.parent_id or ""
    stale_bindings = (
        await db.execute(
            select(PageFolderBinding).where(
                PageFolderBinding.tenant_id == actor["tenant_id"],
                PageFolderBinding.folder_id == folder_id,
            )
        )
    ).scalars().all()
    for sb in stale_bindings:
        await db.delete(sb)
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="12-documents",
        entity_type="document_folder",
        entity_label="Drive Qovluğu",
        entity_id=f.id,
        title=f.name,
        subtitle="UYOL Drive qovluğu",
        obj=f,
        request=request,
        tenant_id=actor["tenant_id"],
        actor_user_id=actor.get("user_id", ""),
        actor_name=actor.get("full_name", ""),
        actor_email=actor.get("email", ""),
        actor_role=actor.get("role_code", ""),
    )
    await db.delete(f)
    await db.commit()
    return {"deleted": True, "id": folder_id, "in_recycle_bin": True}


# ---------- Upload & In-Browser Text Document Creation ----------
@app.post("/api/v1/documents/upload", status_code=201, tags=["Documents"])
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    folder_id: str = Form(default=""),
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
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id or tenant_id_form,
    )
    _require_perm(actor, "documents.vault.upload", "Sənəd əlavə etmək üçün «documents.vault.upload» icazəsi tələb olunur.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Boş fayl yüklənə bilməz.")
    if len(raw_bytes) > config.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Fayl maksimum icazəli həcmdən ({config.max_upload_bytes // (1024 * 1024)} MB) böyükdür.",
        )

    eff_tid = tenant_id_form.strip() if actor.get("internal") and tenant_id_form.strip() else actor["tenant_id"]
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
    resolved_cid = (get_requested_company_id(request) or "").strip()
    doc = StoredDocument(
        id=doc_id,
        tenant_id=eff_tid,
        company_id=resolved_cid,
        folder_id=folder_id.strip()[:64],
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
    await db.flush()

    created_links: list[DocumentTableLink] = []
    if table_id.strip() and row_id.strip():
        lk = DocumentTableLink(
            tenant_id=eff_tid,
            document_id=doc_id,
            table_id=table_id.strip()[:64],
            row_id=row_id.strip()[:120],
            column_key="documents",
            label=(link_label.strip() or orig_name)[:180],
            linked_by_name=(uploaded_by_name.strip() or actor["actor_name"])[:140],
        )
        db.add(lk)
        created_links.append(lk)

    await db.commit()
    await db.refresh(doc)
    return _serialize_doc(doc, created_links)


@app.post("/api/v1/documents/create-text", status_code=201, tags=["Documents"])
async def create_text_document(
    body: CreateTextDocumentRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Creates a new text / markdown / CSV document directly inside UYOL Drive."""
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.vault.upload", "Yeni sənəd yaratmaq üçün «documents.vault.upload» icazəsi tələb olunur.")

    raw_name = body.filename.strip()
    if "." not in raw_name:
        raw_name = f"{raw_name}.txt"
    orig_name = _safe_filename(raw_name)
    raw_bytes = (body.content or "").encode("utf-8")
    guessed_ct = mimetypes.guess_type(orig_name)[0] or "text/plain"
    doc_id = str(uuid4())
    digest = hashlib.sha256(raw_bytes).hexdigest()

    eff_tid = actor["tenant_id"]
    tenant_dir = STORAGE_ROOT / re.sub(r"[^A-Za-z0-9_-]+", "_", eff_tid)
    tenant_dir.mkdir(parents=True, exist_ok=True)
    stored_rel = f"{tenant_dir.name}/{doc_id}_{orig_name}"
    (STORAGE_ROOT / stored_rel).write_bytes(raw_bytes)

    cat = body.category.strip().lower()
    if cat not in VALID_CATEGORIES:
        cat = "general"

    resolved_cid = (body.company_id or get_requested_company_id(request) or "").strip()
    doc = StoredDocument(
        id=doc_id,
        tenant_id=eff_tid,
        company_id=resolved_cid,
        folder_id=body.folder_id.strip()[:64],
        original_filename=orig_name,
        stored_filename=stored_rel,
        content_type=guessed_ct[:120],
        size_bytes=len(raw_bytes),
        sha256=digest,
        category=cat,
        source="drive",
        description=body.description.strip(),
        uploaded_by_name=actor["actor_name"][:140],
        uploaded_by_email=actor["actor_email"][:180],
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)
    return _serialize_doc(doc, [])


# ---------- List & Query ----------
@app.get("/api/v1/documents", tags=["Documents"])
async def list_documents(
    request: Request,
    folder_id: Optional[str] = Query(default=None),
    root_folder_id: Optional[str] = Query(default=None),
    starred: bool = Query(default=False),
    trash: bool = Query(default=False),
    category: str = Query(default=""),
    source: str = Query(default=""),
    search: str = Query(default=""),
    table_id: str = Query(default=""),
    row_id: str = Query(default=""),
    limit: int = Query(default=150, ge=1, le=500),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.vault.view", "Sənədləri görmək üçün «documents.vault.view» icazəsi tələb olunur.")
    eff_tid = actor["tenant_id"]
    req_cid = get_requested_company_id(request)

    if table_id.strip():
        lk_stmt = select(DocumentTableLink).where(
            DocumentTableLink.tenant_id == eff_tid,
            DocumentTableLink.table_id == table_id.strip(),
        )
        if row_id.strip():
            lk_stmt = lk_stmt.where(DocumentTableLink.row_id == row_id.strip())
        links = (await db.execute(lk_stmt.order_by(desc(DocumentTableLink.created_at)))).scalars().all()
        doc_ids = list({l.document_id for l in links})
        if not doc_ids:
            return {"total": 0, "documents": []}
        doc_q = select(StoredDocument).where(
            StoredDocument.tenant_id == eff_tid,
            StoredDocument.is_deleted.is_(False),
            StoredDocument.id.in_(doc_ids),
        )
        if req_cid:
            doc_q = doc_q.where(StoredDocument.company_id == req_cid)
        docs = (await db.execute(doc_q.order_by(desc(StoredDocument.created_at)))).scalars().all()
        links_by_doc: dict[str, list[DocumentTableLink]] = {}
        for l in links:
            links_by_doc.setdefault(l.document_id, []).append(l)
        return {"total": len(docs), "documents": [_serialize_doc(d, links_by_doc.get(d.id, [])) for d in docs]}

    stmt = select(StoredDocument).where(
        StoredDocument.tenant_id == eff_tid,
        StoredDocument.is_deleted.is_(True if trash else False),
    )
    if req_cid:
        stmt = stmt.where(StoredDocument.company_id == req_cid)
    if root_folder_id and root_folder_id.strip():
        allowed_folder_ids = await _collect_descendant_folder_ids(db, eff_tid, root_folder_id.strip())
        stmt = stmt.where(StoredDocument.folder_id.in_(list(allowed_folder_ids)))
    if folder_id is not None and not trash and not starred and not search.strip():
        stmt = stmt.where(StoredDocument.folder_id == folder_id.strip())
    if starred and not trash:
        stmt = stmt.where(StoredDocument.is_starred.is_(True))
    if category.strip():
        stmt = stmt.where(StoredDocument.category == category.strip().lower())
    if source.strip():
        stmt = stmt.where(StoredDocument.source == source.strip().lower())
    if search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                StoredDocument.original_filename.ilike(q),
                StoredDocument.description.ilike(q),
                StoredDocument.source_ref.ilike(q),
                StoredDocument.uploaded_by_name.ilike(q),
            )
        )

    docs = (await db.execute(stmt.order_by(desc(StoredDocument.created_at)).limit(limit))).scalars().all()
    doc_ids = [d.id for d in docs]
    links_by_doc = {}
    if doc_ids:
        all_links = (
            await db.execute(
                select(DocumentTableLink).where(
                    DocumentTableLink.tenant_id == eff_tid,
                    DocumentTableLink.document_id.in_(doc_ids),
                )
            )
        ).scalars().all()
        for l in all_links:
            links_by_doc.setdefault(l.document_id, []).append(l)

    return {"total": len(docs), "documents": [_serialize_doc(d, links_by_doc.get(d.id, [])) for d in docs]}


@app.get("/api/v1/documents/table-links/{table_id}", tags=["Documents: Table Links"])
async def list_table_document_links(
    table_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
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
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.vault.view", "Sənəd məlumatına baxmaq üçün icazəniz yoxdur.")
    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id,
                StoredDocument.tenant_id == actor["tenant_id"],
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    links = (
        await db.execute(select(DocumentTableLink).where(DocumentTableLink.document_id == doc.id))
    ).scalars().all()
    return _serialize_doc(doc, links)


# ---------- In-Browser Google Drive Viewer (NO download required!) ----------
@app.get("/api/v1/documents/{doc_id}/render-content", tags=["Drive: Viewer"])
async def render_document_in_browser(
    doc_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Returns parsed preview payload so PDFs, images, audio, video, TXT/MD/JSON/CSV, DOCX & XLSX open directly inside Drive."""
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.vault.read", "Sənədi daxildə oxumaq üçün «documents.vault.read» icazəsi tələb olunur.")
    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id,
                StoredDocument.tenant_id == actor["tenant_id"],
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    file_path = STORAGE_ROOT / doc.stored_filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Sənəd faylı diskdə tapılmadı.")

    rendered = render_document_preview_payload(
        file_path=file_path,
        filename=doc.original_filename,
        content_type=doc.content_type,
        preview_url=_doc_preview_path(doc.id),
    )
    return {
        "document": _serialize_doc(doc),
        "viewer": rendered,
    }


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
    if inline:
        _require_perm(actor, "documents.vault.read", "Sənədi daxildə oxumaq üçün «documents.vault.read» icazəsi tələb olunur.")
    else:
        _require_perm(
            actor,
            "documents.vault.download",
            "Sənədi kompüterə endirmək üçün «documents.vault.download» icazəsi tələb olunur.",
        )

    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id,
                StoredDocument.tenant_id == actor["tenant_id"],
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


# ---------- Edit Document Metadata / Inline Content & Replace File Version ----------
@app.patch("/api/v1/documents/{doc_id}", tags=["Documents"])
async def update_document(
    doc_id: str,
    body: DocumentUpdateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Edits document name, folder, description, star, or inline text/CSV/JSON content (with version bump)."""
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.vault.edit", "Sənədi dəyişmək üçün «documents.vault.edit» icazəsi tələb olunur.")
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

    if body.filename is not None:
        doc.original_filename = _safe_filename(body.filename)
    if body.description is not None:
        doc.description = body.description.strip()
    if body.category is not None and body.category.strip().lower() in VALID_CATEGORIES:
        doc.category = body.category.strip().lower()
    if body.folder_id is not None:
        doc.folder_id = body.folder_id.strip()[:64]
    if body.is_starred is not None:
        doc.is_starred = bool(body.is_starred)
    if body.tags is not None:
        doc.tags_json = [str(t).strip() for t in body.tags if str(t).strip()][:20]

    if body.content_text is not None:
        raw_bytes = body.content_text.encode("utf-8")
        if len(raw_bytes) > config.max_upload_bytes:
            raise HTTPException(status_code=413, detail="Fayl həcmi limiti aşır.")
        file_path = STORAGE_ROOT / doc.stored_filename
        file_path.parent.mkdir(parents=True, exist_ok=True)
        file_path.write_bytes(raw_bytes)
        doc.size_bytes = len(raw_bytes)
        doc.sha256 = hashlib.sha256(raw_bytes).hexdigest()
        doc.version = int(doc.version or 1) + 1

    doc.updated_at = _utcnow()
    await db.commit()
    await db.refresh(doc)
    links = (
        await db.execute(select(DocumentTableLink).where(DocumentTableLink.document_id == doc.id))
    ).scalars().all()
    return _serialize_doc(doc, links)


@app.post("/api/v1/documents/{doc_id}/replace", tags=["Documents"])
async def replace_document_file(
    doc_id: str,
    request: Request,
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Replaces an existing document with a newer file version without breaking its ERP table links!"""
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(actor, "documents.vault.edit", "Sənədi yeniləmək üçün «documents.vault.edit» icazəsi tələb olunur.")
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

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Boş fayl yüklənə bilməz.")
    if len(raw_bytes) > config.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Fayl maksimum həcmdən böyükdür.")

    new_name = _safe_filename(file.filename or doc.original_filename)
    guessed_ct = file.content_type or mimetypes.guess_type(new_name)[0] or doc.content_type
    tenant_dir = STORAGE_ROOT / re.sub(r"[^A-Za-z0-9_-]+", "_", doc.tenant_id)
    tenant_dir.mkdir(parents=True, exist_ok=True)
    stored_rel = f"{tenant_dir.name}/{doc.id}_v{int(doc.version or 1) + 1}_{new_name}"
    (STORAGE_ROOT / stored_rel).write_bytes(raw_bytes)

    doc.original_filename = new_name
    doc.stored_filename = stored_rel
    doc.content_type = guessed_ct[:120]
    doc.size_bytes = len(raw_bytes)
    doc.sha256 = hashlib.sha256(raw_bytes).hexdigest()
    doc.version = int(doc.version or 1) + 1
    doc.updated_at = _utcnow()
    await db.commit()
    await db.refresh(doc)
    links = (
        await db.execute(select(DocumentTableLink).where(DocumentTableLink.document_id == doc.id))
    ).scalars().all()
    return _serialize_doc(doc, links)


# ---------- Table Links ----------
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
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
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
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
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


# ---------- Trash / Restore / Delete ----------
@app.post("/api/v1/documents/{doc_id}/restore", tags=["Documents"])
async def restore_document(
    doc_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_perm(
        actor,
        "documents.vault.restore",
        "Zibil qutusundan bərpa etmək üçün «documents.vault.restore» icazəsi tələb olunur.",
    )
    doc = (
        await db.execute(
            select(StoredDocument).where(
                StoredDocument.id == doc_id,
                StoredDocument.tenant_id == actor["tenant_id"],
                StoredDocument.is_deleted.is_(True),
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Zibil qutusunda belə sənəd tapılmadı.")
    doc.is_deleted = False
    doc.updated_at = _utcnow()
    await db.commit()
    await db.refresh(doc)
    return _serialize_doc(doc)


@app.delete("/api/v1/documents/{doc_id}", tags=["Documents"])
async def delete_document(
    doc_id: str,
    request: Request,
    permanent: bool = Query(default=False),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    if permanent:
        _require_perm(
            actor,
            "documents.vault.restore",
            "Sənədi birdəfəlik silmək üçün «documents.vault.restore» icazəsi tələb olunur.",
        )
    else:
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
            )
        )
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")

    if permanent:
        fp = STORAGE_ROOT / doc.stored_filename
        if fp.exists():
            try:
                fp.unlink()
            except Exception:
                pass
        await db.delete(doc)
    else:
        doc.is_deleted = True
        doc.updated_at = _utcnow()
        from uyol_sdk.recycle_bin import archive_to_recycle_bin
        await archive_to_recycle_bin(
            service_code="12-documents",
            entity_type="stored_document",
            entity_label="Sənəd / Fayl (Drive)",
            entity_id=doc.id,
            title=doc.title or doc.original_filename,
            subtitle=f"{doc.original_filename} · {round((doc.size_bytes or 0) / 1024, 1)} KB",
            obj=doc,
            request=request,
            tenant_id=actor["tenant_id"],
            actor_user_id=actor.get("user_id", ""),
            actor_name=actor.get("full_name", ""),
            actor_email=actor.get("email", ""),
            actor_role=actor.get("role_code", ""),
            restore_mode="native",
        )
    await db.commit()
    return {"deleted": True, "permanent": permanent, "id": doc_id, "in_recycle_bin": not permanent}


from uyol_sdk.recycle_bin import attach_recycle_bin_routes


async def _restore_drive_document(db: AsyncSession, body):
    doc = (await db.execute(select(StoredDocument).where(StoredDocument.id == body.entity_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd bazada tapılmadı.")
    doc.is_deleted = False
    doc.updated_at = _utcnow()
    await db.commit()
    return {"restored": True, "entity_id": body.entity_id}


async def _purge_drive_document(db: AsyncSession, body):
    doc = (await db.execute(select(StoredDocument).where(StoredDocument.id == body.entity_id))).scalar_one_or_none()
    if doc:
        fp = STORAGE_ROOT / doc.stored_filename
        if fp.exists():
            try:
                fp.unlink()
            except Exception:
                pass
        await db.delete(doc)
        await db.commit()
    return {"purged": True, "entity_id": body.entity_id}


attach_recycle_bin_routes(
    app,
    get_db,
    {"document_folder": DocumentFolder},
    custom_restore_handlers={"stored_document": _restore_drive_document},
    custom_purge_handlers={"stored_document": _purge_drive_document},
)

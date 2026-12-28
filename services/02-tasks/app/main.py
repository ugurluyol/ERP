from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional
from uuid import uuid4

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

import httpx
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.chat_router import router as chat_router
from app.config import config
from app.database import AsyncSessionLocal, engine, get_db, init_db
from app.extended_router import router as extended_router
from app.models import TaskComment, TaskCustomColumn, TaskItem, TaskTablePref, TaskTeamMember, TaskWorkspaceSettings
from app.seed import seed_tasks_data
from uyol_sdk.company_context import ensure_columns_exist, get_requested_company_id
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.excel import export_rows_to_xlsx, parse_spreadsheet_bytes, xlsx_response
from uyol_sdk.service_licenses import attach_service_license_guard

TASKS_ENTITY_TABLES = {
    "tasks_items": "tasks_items",
    "tasks_members": "tasks_team_members",
    "tasks_roles": "tasks_roles",
    "tasks_reports": "tasks_items",
}


KANBAN_COLUMNS = [
    {"key": "backlog", "label": "Gözləyir", "accent": "#E6E6E6"},
    {"key": "todo", "label": "Ediləcək", "accent": "#333333"},
    {"key": "in_progress", "label": "İcradadır", "accent": "#DDF32C"},
    {"key": "review", "label": "Yoxlanılır", "accent": "#F59E0B"},
    {"key": "done", "label": "Tamamlandı", "accent": "#16A34A"},
]

TASK_CATEGORIES = [
    "Yükləmə / Boşaltma",
    "Gömrük / Sənəd",
    "Dispetçer",
    "Anbar (WMS)",
    "Avtopark Təmir",
    "Maliyyə / POD",
    "Müştəri / Satış",
    "Əməliyyat",
    "Ümumi",
]

LOGISTICS_TASK_TEMPLATES = [
    {
        "id": "tpl-customs",
        "name": "Gömrük sənədlərini hazırla (CMR / Invoice / Packing List)",
        "category": "Gömrük / Sənəd",
        "priority": "high",
        "checklist": [
            "Commercial Invoice və Packing List-i müştəridən al",
            "CMR / BoL məlumatlarını çəki və həcmlə yoxla",
            "HS / XİF MN kodlarını gömrük brokerinə göndər",
            "Gömrük buraxılışını sistemdə təsdiqlə",
        ],
    },
    {
        "id": "tpl-deadline",
        "name": "Yükləmə / Boşaltma Deadline və LFD nəzarəti",
        "category": "Yükləmə / Boşaltma",
        "priority": "urgent",
        "checklist": [
            "Anbar / Terminal rampa saatını dəqiqləşdir",
            "Gecikmə varsa müştəriyə boşdayanma tarifini bildir",
            "Yükləmə/boşaltma bitmə vaxtını Lojistika servisinə yaz",
        ],
    },
    {
        "id": "tpl-pod",
        "name": "Sürücüdən imzalı POD və yol qəbzlərini topla",
        "category": "Maliyyə / POD",
        "priority": "high",
        "checklist": [
            "İmzalı CMR / POD fotosunu yoxla",
            "Yol rüsumu, sərhəd və forklift qəbzlərini Əlavə Xərclərə yaz",
            "Müştəriyə əks olunacaq xərcləri işarələ",
        ],
    },
    {
        "id": "tpl-service",
        "name": "TIR Planlı Texniki Baxış və DOZVOL yeniləmə",
        "category": "Avtopark Təmir",
        "priority": "medium",
        "checklist": [
            "Servis mərkəzindən gün təyin et",
            "Sığorta və DOZVOL müddətini yoxla",
            "Təmir xərcini qeydə al və maşını 'Boşdur' statusuna qaytar",
        ],
    },
]

TASK_TABLE_COLUMNS = [
    {"key": "task_code", "label": "Kod"},
    {"key": "title", "label": "Tapşırıq"},
    {"key": "status", "label": "Status"},
    {"key": "priority", "label": "Prioritet"},
    {"key": "category", "label": "Kateqoriya"},
    {"key": "assignee_name", "label": "İcraçı"},
    {"key": "due_date", "label": "Son tarix (Deadline)"},
    {"key": "linked_shipment_code", "label": "Daşıma №"},
    {"key": "linked_vehicle_plate", "label": "Nəqliyyat"},
    {"key": "linked_customer_name", "label": "Müştəri"},
    {"key": "checklist_progress", "label": "Alt-addımlar"},
]


class TasksAuditPushMiddleware(BaseHTTPMiddleware):
    """Pushes every write/export action in 02-tasks to Central Admin Audit Logs (:8000)."""

    async def dispatch(self, request: Request, call_next):
        method = request.method.upper()
        path = request.url.path
        should_log = path.startswith("/api/v1/tasks") and (
            method in ("POST", "PATCH", "PUT", "DELETE") or "/export" in path
        )

        payload_snap: dict[str, Any] = {}
        if should_log and method in ("POST", "PATCH", "PUT") and "application/json" in request.headers.get("content-type", ""):
            raw = await request.body()
            if raw:
                try:
                    d = json.loads(raw.decode("utf-8", errors="replace"))
                    if isinstance(d, dict):
                        payload_snap = {k: v for k, v in list(d.items())[:10]}
                except Exception:
                    pass

                async def receive():
                    return {"type": "http.request", "body": raw, "more_body": False}

                request._receive = receive  # type: ignore[attr-defined]

        response = await call_next(request)

        if should_log:
            action = "IMPORT" if "/import" in path else "EXPORT" if "/export" in path else {
                "POST": "CREATE", "PATCH": "UPDATE", "PUT": "UPDATE", "DELETE": "DELETE"
            }.get(method, method)
            entity = (
                "Komanda Çatı"
                if "/chat" in path
                else "Əməkdaş Hesabı"
                if "/members" in path
                else "Rol İcazəsi"
                if "/roles" in path
                else "İş Sahəsi Parametrləri"
                if "/settings" in path
                else "Tapşırıq Hesabatı"
                if "/reports" in path
                else "Tapşırıq Şərhi"
                if "/comments" in path
                else "Cədvəl Sütunu"
                if "/columns" in path
                else "Tapşırıq"
            )
            ref = str(
                payload_snap.get("full_name")
                or payload_snap.get("role_name")
                or payload_snap.get("title")
                or payload_snap.get("status")
                or payload_snap.get("label")
                or ""
            )[:90]
            summary = f"{entity} ({ref or path}): {action}"
            try:
                async with httpx.AsyncClient(timeout=1.5) as client:
                    await client.post(
                        f"{config.admin_service_url}/api/v1/admin/logs/ingest",
                        json={
                            "source_service": "02-tasks",
                            "actor_name": request.headers.get("x-actor-name", "Elşən Məmmədov"),
                            "actor_role": request.headers.get("x-actor-role", "owner"),
                            "action": action,
                            "entity_type": entity,
                            "entity_ref": ref,
                            "summary": summary,
                            "http_method": method,
                            "path": path,
                            "details": {"status_code": response.status_code, "payload": payload_snap},
                            "ip_address": request.client.host if request.client else "127.0.0.1",
                        },
                    )
            except Exception:
                pass
        return response


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await ensure_columns_exist(engine, {"tasks_items": [("company_id", "VARCHAR(64) DEFAULT ''")]})
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await seed_tasks_data(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description="UYOL Platforması — Servis 2: Tapşırıqlar (Kanban, Cədvəl, Alt-addımlar, Şərhlər, Lojistika əlaqələri, Dinamik Sütunlar və Excel).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
attach_service_license_guard(app, "tasks")
app.add_middleware(TasksAuditPushMiddleware)
app.include_router(extended_router)
app.include_router(chat_router)
app.include_router(
    create_dynamic_columns_router(
        service_name="02-tasks",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=TASKS_ENTITY_TABLES,
    )
)


# ---------- Schemas ----------

class ChecklistEntry(BaseModel):
    id: str = Field(default_factory=lambda: uuid4().hex[:8])
    text: str
    done: bool = False


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=220)
    description: str = ""
    status: str = "todo"
    priority: str = "medium"
    category: str = "Əməliyyat"
    assignee_name: str = "Elşən Məmmədov"
    due_date: str = ""
    linked_shipment_code: str = ""
    linked_vehicle_plate: str = ""
    linked_customer_name: str = ""
    tags: list[str] = Field(default_factory=list)
    checklist: list[ChecklistEntry] = Field(default_factory=list)
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class TaskUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    position: Optional[int] = None
    priority: Optional[str] = None
    category: Optional[str] = None
    assignee_name: Optional[str] = None
    due_date: Optional[str] = None
    linked_shipment_code: Optional[str] = None
    linked_vehicle_plate: Optional[str] = None
    linked_customer_name: Optional[str] = None
    tags: Optional[list[str]] = None
    checklist: Optional[list[ChecklistEntry]] = None
    custom_fields: Optional[dict[str, Any]] = None


class TaskMoveRequest(BaseModel):
    status: str
    position: int = 0


class CommentCreate(BaseModel):
    author_name: str = "Elşən Məmmədov"
    body: str = Field(..., min_length=1)


class CustomColCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    column_key: Optional[str] = None
    data_type: str = "text"
    options: list[str] = Field(default_factory=list)


class TablePrefUpdate(BaseModel):
    hidden_columns: list[str] = Field(default_factory=list)
    column_order: list[str] = Field(default_factory=list)


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _slugify(label: str) -> str:
    trans = str.maketrans("əğıöşüçƏĞIÖŞÜÇ", "egiosucegiosuc")
    return re.sub(r"[^a-z0-9]+", "_", label.translate(trans).lower()).strip("_") or "col"


def _is_overdue(due_date: str, status: str) -> bool:
    if not due_date or status == "done":
        return False
    try:
        d = datetime.strptime(due_date[:10], "%Y-%m-%d").date()
        return d < datetime.now(timezone.utc).date()
    except ValueError:
        return False


def _serialize_task(t: TaskItem, comments: list[TaskComment]) -> dict:
    chk = t.checklist or []
    done_cnt = sum(1 for c in chk if c.get("done"))
    return {
        "id": t.id,
        "company_id": getattr(t, "company_id", "") or "",
        "task_code": t.task_code,
        "title": t.title,
        "description": t.description,
        "status": t.status,
        "position": t.position,
        "priority": t.priority,
        "category": t.category,
        "assignee_name": t.assignee_name,
        "reporter_name": t.reporter_name,
        "due_date": t.due_date,
        "is_overdue": _is_overdue(t.due_date, t.status),
        "linked_shipment_code": t.linked_shipment_code,
        "linked_vehicle_plate": t.linked_vehicle_plate,
        "linked_customer_name": t.linked_customer_name,
        "tags": t.tags or [],
        "checklist": chk,
        "checklist_done": done_cnt,
        "checklist_total": len(chk),
        "checklist_progress": f"{done_cnt}/{len(chk)}" if chk else "—",
        "comments_count": len(comments),
        "comments": [
            {
                "id": c.id,
                "author_name": c.author_name,
                "body": c.body,
                "created_at": c.created_at.isoformat() if c.created_at else "",
            }
            for c in comments
        ],
        "custom_fields": t.custom_fields or {},
        "created_at": t.created_at.isoformat() if t.created_at else "",
    }


async def _hydrate_tasks(db: AsyncSession, rows: list[TaskItem]) -> list[dict]:
    ids = [r.id for r in rows]
    cmap: dict[str, list[TaskComment]] = {i: [] for i in ids}
    if ids:
        comms = (
            await db.execute(
                select(TaskComment).where(TaskComment.task_id.in_(ids)).order_by(TaskComment.created_at.asc())
            )
        ).scalars().all()
        for c in comms:
            cmap.setdefault(c.task_id, []).append(c)
    return [_serialize_task(r, cmap.get(r.id, [])) for r in rows]


async def _merged_cols(db: AsyncSession, entity_type: str) -> list[dict]:
    custom = (
        await db.execute(
            select(TaskCustomColumn)
            .where(TaskCustomColumn.tenant_id == config.default_tenant_id, TaskCustomColumn.entity_type == entity_type)
            .order_by(TaskCustomColumn.order_index)
        )
    ).scalars().all()
    out = [{**c, "is_custom": False} for c in TASK_TABLE_COLUMNS]
    for cc in custom:
        out.append({"key": f"custom.{cc.column_key}", "label": cc.label, "is_custom": True})
    return out


# ---------- Health & Metadata ----------

@app.get("/health", tags=["Health"])
async def health():
    return {"status": "ok", "service": "02-tasks", "version": config.service_version, "port": config.port}


@app.get("/api/v1/tasks/meta", tags=["Tasks: Metadata"])
async def tasks_meta(db: AsyncSession = Depends(get_db)):
    st = (
        await db.execute(select(TaskWorkspaceSettings).where(TaskWorkspaceSettings.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    members = (
        await db.execute(
            select(TaskTeamMember).where(
                TaskTeamMember.tenant_id == config.default_tenant_id,
                TaskTeamMember.is_active == True,  # noqa: E712
            )
        )
    ).scalars().all()
    return {
        "kanban_columns": (st.kanban_columns if st and st.kanban_columns else KANBAN_COLUMNS),
        "categories": (st.categories if st and st.categories else TASK_CATEGORIES),
        "templates": LOGISTICS_TASK_TEMPLATES,
        "members": [{"id": m.id, "full_name": m.full_name, "department": m.department, "role_code": m.role_code} for m in members],
        "default_priority": st.default_priority if st else "medium",
    }


@app.get("/api/v1/tasks/logistics-refs", tags=["Tasks: Optional Logistics Links"])
async def fetch_optional_logistics_refs():
    """Fetches live Shipments & Vehicles from 01-logistics if running; safe empty fallback if standalone."""
    shipments, vehicles = [], []
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            rs = await client.get(f"{config.logistics_service_url}/api/v1/logistics/shipments")
            rv = await client.get(f"{config.logistics_service_url}/api/v1/logistics/vehicles")
            if rs.status_code == 200:
                shipments = [
                    {
                        "shipment_code": s["shipment_code"],
                        "customer_name": s["customer_name"],
                        "route": f"{s['origin']} → {s['destination']}",
                        "vehicle_plate": s.get("vehicle_plate", ""),
                    }
                    for s in rs.json()
                ]
            if rv.status_code == 200:
                vehicles = [
                    {
                        "plate_number": v["plate_number"],
                        "brand_model": f"{v['brand']} {v['model']}",
                        "driver": v.get("driver_full_name", ""),
                    }
                    for v in rv.json()
                ]
    except Exception:
        pass
    return {"connected_to_logistics": len(shipments) > 0 or len(vehicles) > 0, "shipments": shipments, "vehicles": vehicles}


# ---------- Excel Export / Template / Import (placed ABOVE /{task_id}) ----------

@app.get("/api/v1/tasks/items/export", tags=["Tasks: Excel"])
async def export_tasks(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(TaskItem).where(TaskItem.tenant_id == config.default_tenant_id))).scalars().all()
    data = await _hydrate_tasks(db, rows)
    cols = await _merged_cols(db, "tasks_items")
    return xlsx_response(export_rows_to_xlsx("Tapşırıqlar", cols, data), "uyol_tasks.xlsx")


@app.get("/api/v1/tasks/items/template", tags=["Tasks: Excel"])
async def template_tasks(db: AsyncSession = Depends(get_db)):
    cols = await _merged_cols(db, "tasks_items")
    sample = [{"task_code": "TSK-999", "title": "CMR sənədlərini yoxla", "status": "todo", "priority": "high", "category": "Gömrük / Sənəd", "assignee_name": "Aysel Rəhimova", "due_date": "2026-12-20", "linked_shipment_code": "UY-LOG-1001", "linked_vehicle_plate": "90-UY-701", "linked_customer_name": "AzərSənaye MMC", "checklist_progress": "0/0", "custom_fields": {}}]
    return xlsx_response(export_rows_to_xlsx("Tapşırıq Şablonu", cols, sample), "uyol_tasks_template.xlsx")


@app.post("/api/v1/tasks/items/import", tags=["Tasks: Excel"])
async def import_tasks(request: Request, file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    resolved_cid = (get_requested_company_id(request) or "").strip()
    raw = await file.read()
    cols = await _merged_cols(db, "tasks_items")
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "tasks.xlsx", cols)
    cnt = len((await db.execute(select(TaskItem.id).where(TaskItem.tenant_id == config.default_tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        title = str(rec.get("title") or "").strip()
        if not title:
            errors.append({"row": idx + 2, "message": "Tapşırıq başlığı boşdur"})
            continue
        db.add(
            TaskItem(
                tenant_id=config.default_tenant_id,
                company_id=resolved_cid,
                task_code=str(rec.get("task_code") or f"TSK-{cnt + imported + 101}"),
                title=title,
                status=str(rec.get("status") or "todo"),
                priority=str(rec.get("priority") or "medium"),
                category=str(rec.get("category") or "Əməliyyat"),
                assignee_name=str(rec.get("assignee_name") or "Elşən Məmmədov"),
                due_date=str(rec.get("due_date") or ""),
                linked_shipment_code=str(rec.get("linked_shipment_code") or ""),
                linked_vehicle_plate=str(rec.get("linked_vehicle_plate") or ""),
                linked_customer_name=str(rec.get("linked_customer_name") or ""),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


# ---------- Tasks CRUD, Kanban Move & Comments ----------

@app.get("/api/v1/tasks/items", tags=["Tasks: Kanban & List"])
async def list_tasks(
    request: Request,
    status: Optional[str] = None,
    priority: Optional[str] = None,
    assignee: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    req_cid = get_requested_company_id(request)
    stmt = select(TaskItem).where(TaskItem.tenant_id == config.default_tenant_id)
    if req_cid:
        stmt = stmt.where(TaskItem.company_id == req_cid)
    if status:
        stmt = stmt.where(TaskItem.status == status)
    if priority:
        stmt = stmt.where(TaskItem.priority == priority)
    if assignee:
        stmt = stmt.where(TaskItem.assignee_name == assignee)
    stmt = stmt.order_by(TaskItem.position.asc(), TaskItem.created_at.desc())
    rows = (await db.execute(stmt)).scalars().all()
    return await _hydrate_tasks(db, rows)


@app.post("/api/v1/tasks/items", tags=["Tasks: Kanban & List"])
async def create_task(body: TaskCreate, request: Request, db: AsyncSession = Depends(get_db)):
    cnt = len((await db.execute(select(TaskItem.id).where(TaskItem.tenant_id == config.default_tenant_id))).all())
    data = body.model_dump()
    data["checklist"] = [c.model_dump() for c in body.checklist]
    t = TaskItem(
        tenant_id=config.default_tenant_id,
        company_id=(get_requested_company_id(request) or "").strip(),
        task_code=f"TSK-{cnt + 101}",
        **data,
    )
    db.add(t)
    await db.commit()
    await db.refresh(t)
    return _serialize_task(t, [])


@app.patch("/api/v1/tasks/items/{task_id}", tags=["Tasks: Kanban & List"])
async def update_task(task_id: str, body: TaskUpdate, db: AsyncSession = Depends(get_db)):
    t = (
        await db.execute(select(TaskItem).where(TaskItem.id == task_id, TaskItem.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not t:
        raise HTTPException(status_code=404, detail="Tapşırıq tapılmadı")
    updates = body.model_dump(exclude_none=True)
    if "checklist" in updates and body.checklist is not None:
        updates["checklist"] = [c.model_dump() for c in body.checklist]
    for k, v in updates.items():
        if k == "custom_fields":
            t.custom_fields = {**(t.custom_fields or {}), **v}
        else:
            setattr(t, k, v)
    await db.commit()
    await db.refresh(t)
    return (await _hydrate_tasks(db, [t]))[0]


@app.post("/api/v1/tasks/items/{task_id}/move", tags=["Tasks: Kanban & List"])
async def move_task_kanban(task_id: str, body: TaskMoveRequest, db: AsyncSession = Depends(get_db)):
    st = (
        await db.execute(select(TaskWorkspaceSettings).where(TaskWorkspaceSettings.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    cols = st.kanban_columns if st and st.kanban_columns else KANBAN_COLUMNS
    valid = {c["key"] for c in cols}
    if body.status not in valid:
        raise HTTPException(status_code=400, detail="Yanlış Kanban sütunu")
    t = (
        await db.execute(select(TaskItem).where(TaskItem.id == task_id, TaskItem.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not t:
        raise HTTPException(status_code=404, detail="Tapşırıq tapılmadı")
    t.status = body.status
    t.position = body.position
    await db.commit()
    await db.refresh(t)
    return (await _hydrate_tasks(db, [t]))[0]


@app.patch("/api/v1/tasks/items/{task_id}/custom-fields", tags=["Tasks: Kanban & List"])
async def patch_task_custom(task_id: str, body: CustomFieldsPatch, db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(TaskItem).where(TaskItem.id == task_id))).scalar_one_or_none()
    if not t:
        raise HTTPException(status_code=404, detail="Tapşırıq tapılmadı")
    t.custom_fields = {**(t.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return (await _hydrate_tasks(db, [t]))[0]


@app.delete("/api/v1/tasks/items/{task_id}", tags=["Tasks: Kanban & List"])
async def delete_task(task_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    t = (
        await db.execute(select(TaskItem).where(TaskItem.id == task_id, TaskItem.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not t:
        raise HTTPException(status_code=404, detail="Tapşırıq tapılmadı")
    comments = (await db.execute(select(TaskComment).where(TaskComment.task_id == t.id))).scalars().all()
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="02-tasks",
        entity_type="task_item",
        entity_label="Tapşırıq",
        entity_id=t.id,
        title=f"{t.task_code} — {t.title}",
        subtitle=f"Status: {t.status} · İcraçı: {t.assignee_name or '—'}",
        obj=t,
        children={"comments": comments},
        request=request,
    )
    await db.delete(t)
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}


@app.post("/api/v1/tasks/items/{task_id}/comments", tags=["Tasks: Comments"])
async def add_comment(task_id: str, body: CommentCreate, db: AsyncSession = Depends(get_db)):
    t = (await db.execute(select(TaskItem).where(TaskItem.id == task_id))).scalar_one_or_none()
    if not t:
        raise HTTPException(status_code=404, detail="Tapşırıq tapılmadı")
    c = TaskComment(tenant_id=config.default_tenant_id, task_id=task_id, author_name=body.author_name, body=body.body.strip())
    db.add(c)
    await db.commit()
    return (await _hydrate_tasks(db, [t]))[0]


# ---------- Custom Columns (Service-local for DynamicDataTable) ----------

@app.get("/api/v1/tasks/columns/{entity_type}", tags=["Tasks: Custom Columns"])
async def get_task_columns(entity_type: str, db: AsyncSession = Depends(get_db)):
    cols = (
        await db.execute(
            select(TaskCustomColumn)
            .where(TaskCustomColumn.tenant_id == config.default_tenant_id, TaskCustomColumn.entity_type == entity_type)
            .order_by(TaskCustomColumn.order_index)
        )
    ).scalars().all()
    pref = (
        await db.execute(
            select(TaskTablePref).where(TaskTablePref.tenant_id == config.default_tenant_id, TaskTablePref.entity_type == entity_type)
        )
    ).scalar_one_or_none()
    return {
        "entity_type": entity_type,
        "custom_columns": [
            {"id": c.id, "column_key": c.column_key, "label": c.label, "data_type": c.data_type, "options": c.options or [], "visible": c.visible, "order_index": c.order_index}
            for c in cols
        ],
        "hidden_columns": pref.hidden_columns if pref else [],
        "column_order": pref.column_order if pref else [],
    }


@app.post("/api/v1/tasks/columns/{entity_type}", tags=["Tasks: Custom Columns"])
async def create_task_column(entity_type: str, body: CustomColCreate, db: AsyncSession = Depends(get_db)):
    ck = _slugify(body.column_key or body.label)
    c = TaskCustomColumn(tenant_id=config.default_tenant_id, entity_type=entity_type, column_key=ck, label=body.label.strip(), data_type=body.data_type, options=body.options)
    db.add(c)
    await db.commit()
    await db.refresh(c)
    return {"id": c.id, "column_key": c.column_key, "label": c.label, "data_type": c.data_type, "options": c.options}


@app.delete("/api/v1/tasks/columns/{entity_type}/{col_id}", tags=["Tasks: Custom Columns"])
async def delete_task_column(entity_type: str, col_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    c = (await db.execute(select(TaskCustomColumn).where(TaskCustomColumn.id == col_id))).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Sütun tapılmadı")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="02-tasks",
        entity_type="task_column",
        entity_label="Tapşırıq Sütunu",
        entity_id=c.id,
        title=f"{c.label} ({c.column_key})",
        subtitle=f"Cədvəl: {entity_type}",
        obj=c,
        request=request,
    )
    await db.delete(c)
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}


@app.put("/api/v1/tasks/columns/{entity_type}/preferences", tags=["Tasks: Custom Columns"])
async def save_task_prefs(entity_type: str, body: TablePrefUpdate, db: AsyncSession = Depends(get_db)):
    pref = (
        await db.execute(
            select(TaskTablePref).where(TaskTablePref.tenant_id == config.default_tenant_id, TaskTablePref.entity_type == entity_type)
        )
    ).scalar_one_or_none()
    if pref is None:
        pref = TaskTablePref(tenant_id=config.default_tenant_id, entity_type=entity_type, hidden_columns=body.hidden_columns, column_order=body.column_order)
        db.add(pref)
    else:
        pref.hidden_columns = body.hidden_columns
        pref.column_order = body.column_order
    await db.commit()
    return {"hidden_columns": pref.hidden_columns, "column_order": pref.column_order}


# ---------- Task Statistics (Aggregated by 00-admin!) ----------

@app.get("/api/v1/tasks/statistics", tags=["Tasks: Statistics"])
async def tasks_statistics(request: Request, db: AsyncSession = Depends(get_db)):
    req_cid = get_requested_company_id(request)
    stmt = select(TaskItem).where(TaskItem.tenant_id == config.default_tenant_id)
    if req_cid:
        stmt = stmt.where(TaskItem.company_id == req_cid)
    rows = (await db.execute(stmt)).scalars().all()
    by_status = defaultdict(int)
    by_priority = defaultdict(int)
    by_assignee = defaultdict(int)
    overdue = 0
    for r in rows:
        by_status[r.status] += 1
        by_priority[r.priority] += 1
        by_assignee[r.assignee_name] += 1
        if _is_overdue(r.due_date, r.status):
            overdue += 1
    total = len(rows)
    done = by_status["done"]
    return {
        "total_tasks": total,
        "done_tasks": done,
        "in_progress_tasks": by_status["in_progress"],
        "overdue_tasks": overdue,
        "completion_rate_pct": round((done / total) * 100.0, 1) if total else 0.0,
        "by_status": dict(by_status),
        "by_priority": dict(by_priority),
        "by_assignee": [{"assignee": k, "count": v} for k, v in by_assignee.items()],
    }


from app.models import TaskRoleDefinition, TaskTeamMember
from uyol_sdk.recycle_bin import attach_recycle_bin_routes

attach_recycle_bin_routes(
    app,
    get_db,
    {
        "task_item": (TaskItem, {"comments": TaskComment}),
        "task_column": TaskCustomColumn,
        "task_member": TaskTeamMember,
        "task_role": TaskRoleDefinition,
    },
)

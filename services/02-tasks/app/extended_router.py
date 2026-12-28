from __future__ import annotations

import csv
import io
import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.models import (
    TaskItem,
    TaskRoleDefinition,
    TaskTeamMember,
    TaskWorkspaceSettings,
)
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/tasks", tags=["Tasks: Təqvim, Hesabatlar & Parametrlər"])


def _is_overdue(due_date: str, status: str) -> bool:
    if not due_date or status == "done":
        return False
    try:
        d = datetime.strptime(due_date[:10], "%Y-%m-%d").date()
        return d < datetime.now(timezone.utc).date()
    except ValueError:
        return False


# ============================================================================
# 1. TƏQVİM (Calendar + RFC-5545 .ics Export)
# ============================================================================

@router.get("/calendar")
async def get_calendar_view(
    request: Request,
    year: Optional[int] = None,
    month: Optional[int] = None,
    assignee: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    y = year or now.year
    m = month or now.month
    prefix = f"{y:04d}-{m:02d}"
    req_cid = get_requested_company_id(request)

    stmt = select(TaskItem).where(TaskItem.tenant_id == config.default_tenant_id)
    if req_cid:
        stmt = stmt.where(TaskItem.company_id == req_cid)
    if assignee:
        stmt = stmt.where(TaskItem.assignee_name == assignee)
    rows = (await db.execute(stmt)).scalars().all()

    month_events = []
    overdue_agenda = []
    upcoming_agenda = []
    today_str = now.strftime("%Y-%m-%d")

    for r in rows:
        item = {
            "id": r.id,
            "task_code": r.task_code,
            "title": r.title,
            "status": r.status,
            "priority": r.priority,
            "category": r.category,
            "assignee_name": r.assignee_name,
            "due_date": r.due_date,
            "is_overdue": _is_overdue(r.due_date, r.status),
            "linked_shipment_code": r.linked_shipment_code,
            "linked_vehicle_plate": r.linked_vehicle_plate,
        }
        if r.due_date and r.due_date.startswith(prefix):
            month_events.append(item)
        if item["is_overdue"]:
            overdue_agenda.append(item)
        elif r.due_date and r.due_date >= today_str and r.status != "done":
            upcoming_agenda.append(item)

    upcoming_agenda.sort(key=lambda x: x["due_date"])
    overdue_agenda.sort(key=lambda x: x["due_date"])

    return {
        "year": y,
        "month": m,
        "events": month_events,
        "overdue": overdue_agenda,
        "upcoming": upcoming_agenda[:15],
    }


@router.get("/calendar/export.ics")
async def export_calendar_ics(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(TaskItem).where(TaskItem.tenant_id == config.default_tenant_id))).scalars().all()
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//UYOL ERP//Tasks Calendar//AZ",
        "CALSCALE:GREGORIAN",
    ]
    for r in rows:
        if not r.due_date or len(r.due_date) < 10:
            continue
        dt = r.due_date[:10].replace("-", "")
        summary = f"[{r.task_code}] {r.title}".replace("\n", " ")
        desc = f"İcraçı: {r.assignee_name} | Prioritet: {r.priority} | Daşıma: {r.linked_shipment_code or '-'}"
        lines.extend(
            [
                "BEGIN:VEVENT",
                f"UID:{r.id}@uyol.az",
                f"DTSTART;VALUE=DATE:{dt}",
                f"DTEND;VALUE=DATE:{dt}",
                f"SUMMARY:{summary}",
                f"DESCRIPTION:{desc}",
                "END:VEVENT",
            ]
        )
    lines.append("END:VCALENDAR")
    content = "\r\n".join(lines).encode("utf-8")
    return StreamingResponse(
        io.BytesIO(content),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="uyol_tasks_calendar.ics"'},
    )


# ============================================================================
# 2. HESABATLAR (Team Performance, Category/Priority Breakdown & Multi-Export)
# ============================================================================

async def _compute_reports(db: AsyncSession, company_id: Optional[str] = None) -> dict[str, Any]:
    stmt = select(TaskItem).where(TaskItem.tenant_id == config.default_tenant_id)
    if company_id:
        stmt = stmt.where(TaskItem.company_id == company_id)
    rows = (await db.execute(stmt)).scalars().all()
    members = (await db.execute(select(TaskTeamMember).where(TaskTeamMember.tenant_id == config.default_tenant_id))).scalars().all()

    total = len(rows)
    done = sum(1 for r in rows if r.status == "done")
    in_progress = sum(1 for r in rows if r.status == "in_progress")
    overdue_list = []

    by_status = defaultdict(int)
    by_priority = defaultdict(int)
    by_category = defaultdict(lambda: {"category": "", "total": 0, "done": 0, "overdue": 0})
    by_member: dict[str, dict[str, Any]] = {}

    for m in members:
        by_member[m.full_name] = {
            "full_name": m.full_name,
            "department": m.department,
            "role_code": m.role_code,
            "total": 0,
            "done": 0,
            "in_progress": 0,
            "overdue": 0,
            "completion_pct": 0.0,
        }

    for r in rows:
        is_ov = _is_overdue(r.due_date, r.status)
        by_status[r.status] += 1
        by_priority[r.priority] += 1

        cat = by_category[r.category]
        cat["category"] = r.category
        cat["total"] += 1
        if r.status == "done":
            cat["done"] += 1
        if is_ov:
            cat["overdue"] += 1
            overdue_list.append(
                {
                    "task_code": r.task_code,
                    "title": r.title,
                    "assignee_name": r.assignee_name,
                    "priority": r.priority,
                    "category": r.category,
                    "due_date": r.due_date,
                    "linked_shipment_code": r.linked_shipment_code,
                }
            )

        mb = by_member.setdefault(
            r.assignee_name,
            {
                "full_name": r.assignee_name,
                "department": "Əməliyyat",
                "role_code": "member",
                "total": 0,
                "done": 0,
                "in_progress": 0,
                "overdue": 0,
                "completion_pct": 0.0,
            },
        )
        mb["total"] += 1
        if r.status == "done":
            mb["done"] += 1
        elif r.status == "in_progress":
            mb["in_progress"] += 1
        if is_ov:
            mb["overdue"] += 1

    for mb in by_member.values():
        mb["completion_pct"] = round((mb["done"] / mb["total"]) * 100.0, 1) if mb["total"] > 0 else 0.0

    on_time_pct = round(((total - len(overdue_list)) / total) * 100.0, 1) if total else 100.0
    completion_pct = round((done / total) * 100.0, 1) if total else 0.0

    return {
        "summary": {
            "total_tasks": total,
            "done_tasks": done,
            "in_progress_tasks": in_progress,
            "overdue_tasks": len(overdue_list),
            "completion_rate_pct": completion_pct,
            "on_time_rate_pct": on_time_pct,
            "active_members": sum(1 for m in members if m.is_active),
            "linked_logistics_tasks": sum(1 for r in rows if r.linked_shipment_code or r.linked_vehicle_plate),
        },
        "by_status": [{"status": k, "count": v} for k, v in by_status.items()],
        "by_priority": [{"priority": k, "count": v} for k, v in by_priority.items()],
        "by_category": sorted(by_category.values(), key=lambda x: x["total"], reverse=True),
        "by_member": sorted(by_member.values(), key=lambda x: x["total"], reverse=True),
        "overdue_tasks": overdue_list,
    }


@router.get("/reports")
async def get_tasks_reports(request: Request, db: AsyncSession = Depends(get_db)):
    return await _compute_reports(db, company_id=get_requested_company_id(request))


def _add_sheet(wb: Workbook, title: str, headers: list[str], rows: list[list[Any]]) -> None:
    ws = wb.create_sheet(title=title[:31])
    h_fill = PatternFill(start_color="1E1E1E", end_color="1E1E1E", fill_type="solid")
    h_font = Font(name="Poppins", size=10, bold=True, color="DDF32C")
    b_font = Font(name="Poppins", size=10, color="333333")
    thin = Side(border_style="thin", color="E6E6E6")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.row_dimensions[1].height = 26
    for i, h in enumerate(headers, start=1):
        c = ws.cell(row=1, column=i, value=h)
        c.fill = h_fill
        c.font = h_font
        c.alignment = Alignment(horizontal="left", vertical="center")
        c.border = border
    for r_i, row in enumerate(rows, start=2):
        ws.row_dimensions[r_i].height = 21
        for c_i, val in enumerate(row, start=1):
            c = ws.cell(row=r_i, column=c_i, value=val)
            c.font = b_font
            c.border = border
    for i, h in enumerate(headers, start=1):
        ws.column_dimensions[get_column_letter(i)].width = max(len(str(h)) + 6, 18)


@router.get("/reports/export")
async def export_tasks_reports(format: str = "xlsx", db: AsyncSession = Depends(get_db)):
    rep = await _compute_reports(db)
    fmt = format.lower()

    if fmt == "json":
        return StreamingResponse(
            io.BytesIO(json.dumps(rep, ensure_ascii=False, indent=2).encode("utf-8")),
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="uyol_tasks_report.json"'},
        )

    if fmt == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["Əməkdaş", "Şöbə", "Cəmi", "Tamamlanıb", "İcradadır", "Gecikən", "Tamamlanma (%)"])
        for m in rep["by_member"]:
            w.writerow([m["full_name"], m["department"], m["total"], m["done"], m["in_progress"], m["overdue"], m["completion_pct"]])
        return StreamingResponse(
            io.BytesIO(buf.getvalue().encode("utf-8-sig")),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="uyol_tasks_report.csv"'},
        )

    wb = Workbook()
    wb.remove(wb.active)
    sm = rep["summary"]
    _add_sheet(
        wb,
        "Ümumi İcmal",
        ["Göstərici", "Dəyər"],
        [
            ["Ümumi Tapşırıqlar", sm["total_tasks"]],
            ["Tamamlanmış Tapşırıqlar", sm["done_tasks"]],
            ["İcrada Olanlar", sm["in_progress_tasks"]],
            ["Gecikən Tapşırıqlar", sm["overdue_tasks"]],
            ["Tamamlanma Faizi (%)", f"{sm['completion_rate_pct']}%"],
            ["Vaxtında İcra (%)", f"{sm['on_time_rate_pct']}%"],
            ["Aktiv Əməkdaş Sayı", sm["active_members"]],
            ["Lojistika Əlaqəli Tapşırıqlar", sm["linked_logistics_tasks"]],
        ],
    )
    _add_sheet(
        wb,
        "Əməkdaş Performansı",
        ["Əməkdaş", "Şöbə", "Rol", "Cəmi", "Tamamlanıb", "İcradadır", "Gecikən", "Tamamlanma %"],
        [[m["full_name"], m["department"], m["role_code"], m["total"], m["done"], m["in_progress"], m["overdue"], f"{m['completion_pct']}%"] for m in rep["by_member"]],
    )
    _add_sheet(
        wb,
        "Kateqoriyalar",
        ["Kateqoriya", "Cəmi", "Tamamlanıb", "Gecikən"],
        [[c["category"], c["total"], c["done"], c["overdue"]] for c in rep["by_category"]],
    )
    _add_sheet(
        wb,
        "Gecikən Tapşırıqlar",
        ["Kod", "Tapşırıq", "İcraçı", "Prioritet", "Son Tarix", "Daşıma №"],
        [[o["task_code"], o["title"], o["assignee_name"], o["priority"], o["due_date"], o["linked_shipment_code"]] for o in rep["overdue_tasks"]],
    )
    buf = io.BytesIO()
    wb.save(buf)
    return xlsx_response(buf.getvalue(), "uyol_tasks_report.xlsx")


# ============================================================================
# 3. PARAMETRLƏR — Əməkdaş Hesabları, Rollar & İş Sahəsi Alətləri
# ============================================================================

class MemberCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    email: str = Field(..., min_length=4, max_length=160)
    phone: str = ""
    department: str = "Əməliyyat"
    role_code: str = "dispatcher"
    is_active: bool = True


class MemberUpdate(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    department: Optional[str] = None
    role_code: Optional[str] = None
    is_active: Optional[bool] = None


class RoleCreate(BaseModel):
    role_code: str = Field(..., min_length=2, max_length=40)
    role_name: str = Field(..., min_length=2, max_length=80)
    description: str = ""
    can_create_tasks: bool = True
    can_edit_all_tasks: bool = False
    can_delete_tasks: bool = False
    can_export_reports: bool = True
    can_manage_settings: bool = False


class RoleUpdate(BaseModel):
    role_name: Optional[str] = None
    description: Optional[str] = None
    can_create_tasks: Optional[bool] = None
    can_edit_all_tasks: Optional[bool] = None
    can_delete_tasks: Optional[bool] = None
    can_export_reports: Optional[bool] = None
    can_manage_settings: Optional[bool] = None


class WorkspaceSettingsPatch(BaseModel):
    kanban_columns: Optional[list[dict[str, Any]]] = None
    categories: Optional[list[str]] = None
    default_priority: Optional[str] = None
    overdue_reminder_hours: Optional[int] = None
    auto_archive_done_days: Optional[int] = None


def _ser_member(m: TaskTeamMember) -> dict:
    return {
        "id": m.id,
        "full_name": m.full_name,
        "email": m.email,
        "phone": m.phone,
        "department": m.department,
        "role_code": m.role_code,
        "is_active": m.is_active,
        "created_at": m.created_at.isoformat() if m.created_at else "",
    }


def _ser_role(r: TaskRoleDefinition) -> dict:
    return {
        "id": r.id,
        "role_code": r.role_code,
        "role_name": r.role_name,
        "description": r.description,
        "can_create_tasks": r.can_create_tasks,
        "can_edit_all_tasks": r.can_edit_all_tasks,
        "can_delete_tasks": r.can_delete_tasks,
        "can_export_reports": r.can_export_reports,
        "can_manage_settings": r.can_manage_settings,
        "is_system": r.is_system,
    }


@router.get("/members/export")
async def export_members(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(TaskTeamMember).where(TaskTeamMember.tenant_id == config.default_tenant_id))).scalars().all()
    cols = [
        {"key": "full_name", "label": "Ad Soyad"},
        {"key": "email", "label": "E-poçt"},
        {"key": "phone", "label": "Mobil nömrə"},
        {"key": "department", "label": "Şöbə"},
        {"key": "role_code", "label": "Rol"},
        {"key": "is_active", "label": "Aktiv"},
    ]
    return xlsx_response(export_rows_to_xlsx("Əməkdaşlar", cols, [_ser_member(r) for r in rows]), "uyol_team_members.xlsx")


@router.get("/members")
async def list_members(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(TaskTeamMember)
            .where(TaskTeamMember.tenant_id == config.default_tenant_id)
            .order_by(TaskTeamMember.created_at.asc())
        )
    ).scalars().all()
    return [_ser_member(r) for r in rows]


@router.post("/members")
async def create_member(body: MemberCreate, db: AsyncSession = Depends(get_db)):
    email = body.email.strip().lower()
    dup = (
        await db.execute(
            select(TaskTeamMember).where(TaskTeamMember.tenant_id == config.default_tenant_id, TaskTeamMember.email == email)
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail="Bu e-poçt ünvanı ilə əməkdaş hesabı artıq mövcuddur.")
    m = TaskTeamMember(tenant_id=config.default_tenant_id, **{**body.model_dump(), "email": email})
    db.add(m)
    await db.commit()
    await db.refresh(m)
    return _ser_member(m)


@router.patch("/members/{member_id}")
async def update_member(member_id: str, body: MemberUpdate, db: AsyncSession = Depends(get_db)):
    m = (
        await db.execute(
            select(TaskTeamMember).where(TaskTeamMember.id == member_id, TaskTeamMember.tenant_id == config.default_tenant_id)
        )
    ).scalar_one_or_none()
    if not m:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı")
    for k, v in body.model_dump(exclude_none=True).items():
        if k == "email" and isinstance(v, str):
            v = v.strip().lower()
        setattr(m, k, v)
    await db.commit()
    await db.refresh(m)
    return _ser_member(m)


@router.delete("/members/{member_id}")
async def delete_member(member_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    m = (
        await db.execute(
            select(TaskTeamMember).where(TaskTeamMember.id == member_id, TaskTeamMember.tenant_id == config.default_tenant_id)
        )
    ).scalar_one_or_none()
    if not m:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı")
    if m.role_code == "owner":
        raise HTTPException(status_code=400, detail="Şirkət sahibi (Owner) hesabını silmək olmaz.")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="02-tasks",
        entity_type="task_member",
        entity_label="Komanda Üzvü",
        entity_id=m.id,
        title=f"{m.full_name} ({m.email})",
        subtitle=f"Rol: {m.role_code}",
        obj=m,
        request=request,
    )
    await db.delete(m)
    await db.commit()
    return {"deleted": True, "id": member_id, "in_recycle_bin": True}


# ---------- Roles ----------

@router.get("/roles")
async def list_roles(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(TaskRoleDefinition).where(TaskRoleDefinition.tenant_id == config.default_tenant_id)
        )
    ).scalars().all()
    return [_ser_role(r) for r in rows]


@router.post("/roles")
async def create_role(body: RoleCreate, db: AsyncSession = Depends(get_db)):
    code = body.role_code.strip().lower().replace(" ", "_")
    dup = (
        await db.execute(
            select(TaskRoleDefinition).where(TaskRoleDefinition.tenant_id == config.default_tenant_id, TaskRoleDefinition.role_code == code)
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail="Bu rol kodu artıq mövcuddur.")
    r = TaskRoleDefinition(tenant_id=config.default_tenant_id, **{**body.model_dump(), "role_code": code, "is_system": False})
    db.add(r)
    await db.commit()
    await db.refresh(r)
    return _ser_role(r)


@router.patch("/roles/{role_id}")
async def update_role(role_id: str, body: RoleUpdate, db: AsyncSession = Depends(get_db)):
    r = (
        await db.execute(
            select(TaskRoleDefinition).where(TaskRoleDefinition.id == role_id, TaskRoleDefinition.tenant_id == config.default_tenant_id)
        )
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Rol tapılmadı")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(r, k, v)
    await db.commit()
    await db.refresh(r)
    return _ser_role(r)


@router.delete("/roles/{role_id}")
async def delete_role(role_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    r = (
        await db.execute(
            select(TaskRoleDefinition).where(TaskRoleDefinition.id == role_id, TaskRoleDefinition.tenant_id == config.default_tenant_id)
        )
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Rol tapılmadı")
    if r.is_system:
        raise HTTPException(status_code=400, detail="Sistem rolunu silmək olmaz; icazələrini redaktə edə bilərsiniz.")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="02-tasks",
        entity_type="task_role",
        entity_label="Tapşırıq Rolu",
        entity_id=r.id,
        title=f"{r.name} ({r.role_code})",
        obj=r,
        request=request,
    )
    await db.delete(r)
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}


# ---------- Workspace Settings & Tools ----------

@router.get("/settings")
async def get_workspace_settings(db: AsyncSession = Depends(get_db)):
    st = (
        await db.execute(select(TaskWorkspaceSettings).where(TaskWorkspaceSettings.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not st:
        st = TaskWorkspaceSettings(tenant_id=config.default_tenant_id)
        db.add(st)
        await db.commit()
        await db.refresh(st)
    return {
        "kanban_columns": st.kanban_columns or [],
        "categories": st.categories or [],
        "default_priority": st.default_priority,
        "overdue_reminder_hours": st.overdue_reminder_hours,
        "auto_archive_done_days": st.auto_archive_done_days,
    }


@router.patch("/settings")
async def update_workspace_settings(body: WorkspaceSettingsPatch, db: AsyncSession = Depends(get_db)):
    st = (
        await db.execute(select(TaskWorkspaceSettings).where(TaskWorkspaceSettings.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not st:
        st = TaskWorkspaceSettings(tenant_id=config.default_tenant_id)
        db.add(st)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(st, k, v)
    await db.commit()
    await db.refresh(st)
    return {
        "kanban_columns": st.kanban_columns or [],
        "categories": st.categories or [],
        "default_priority": st.default_priority,
        "overdue_reminder_hours": st.overdue_reminder_hours,
        "auto_archive_done_days": st.auto_archive_done_days,
    }

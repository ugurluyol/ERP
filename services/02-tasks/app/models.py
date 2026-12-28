from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TaskItem(Base):
    """Standard Kanban & List Task Management entity adapted for Logistics teams."""

    __tablename__ = "tasks_items"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    task_code: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")

    # Kanban column status & ordering
    status: Mapped[str] = mapped_column(String(24), index=True, default="todo")  # backlog|todo|in_progress|review|done
    position: Mapped[int] = mapped_column(Integer, default=0)

    priority: Mapped[str] = mapped_column(String(20), default="medium")  # urgent|high|medium|low
    category: Mapped[str] = mapped_column(String(64), default="Əməliyyat")
    assignee_name: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    reporter_name: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    due_date: Mapped[str] = mapped_column(String(32), default="")  # YYYY-MM-DD

    # Logistics-native optional links (standalone-safe!)
    linked_shipment_code: Mapped[str] = mapped_column(String(48), default="")
    linked_vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    linked_customer_name: Mapped[str] = mapped_column(String(160), default="")

    tags: Mapped[list] = mapped_column(JSON, default=list)
    checklist: Mapped[list] = mapped_column(JSON, default=list)  # [{"id": "...", "text": "...", "done": false}]
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class TaskComment(Base):
    __tablename__ = "tasks_comments"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    task_id: Mapped[str] = mapped_column(String(64), ForeignKey("tasks_items.id", ondelete="CASCADE"), index=True, nullable=False)
    author_name: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TaskCustomColumn(Base):
    __tablename__ = "tasks_custom_columns"
    __table_args__ = (
        UniqueConstraint("tenant_id", "entity_type", "column_key", name="uq_task_entity_col"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    column_key: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    data_type: Mapped[str] = mapped_column(String(32), default="text")
    options: Mapped[list] = mapped_column(JSON, default=list)
    visible: Mapped[bool] = mapped_column(Boolean, default=True)
    order_index: Mapped[int] = mapped_column(Integer, default=100)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TaskTablePref(Base):
    __tablename__ = "tasks_table_prefs"
    __table_args__ = (
        UniqueConstraint("tenant_id", "entity_type", name="uq_task_table_pref"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    hidden_columns: Mapped[list] = mapped_column(JSON, default=list)
    column_order: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class TaskTeamMember(Base):
    """Employee accounts & roles managed in Tasks Parametrlər."""

    __tablename__ = "tasks_team_members"
    __table_args__ = (
        UniqueConstraint("tenant_id", "email", name="uq_task_member_email"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    email: Mapped[str] = mapped_column(String(160), nullable=False)
    phone: Mapped[str] = mapped_column(String(48), default="")
    department: Mapped[str] = mapped_column(String(80), default="Əməliyyat")
    role_code: Mapped[str] = mapped_column(String(40), default="member")  # owner|manager|dispatcher|broker|warehouse|member|viewer
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TaskRoleDefinition(Base):
    """Customizable role permissions matrix for Tasks service."""

    __tablename__ = "tasks_roles"
    __table_args__ = (
        UniqueConstraint("tenant_id", "role_code", name="uq_task_role_code"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    role_code: Mapped[str] = mapped_column(String(40), nullable=False)
    role_name: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str] = mapped_column(String(240), default="")
    can_create_tasks: Mapped[bool] = mapped_column(Boolean, default=True)
    can_edit_all_tasks: Mapped[bool] = mapped_column(Boolean, default=False)
    can_delete_tasks: Mapped[bool] = mapped_column(Boolean, default=False)
    can_export_reports: Mapped[bool] = mapped_column(Boolean, default=True)
    can_manage_settings: Mapped[bool] = mapped_column(Boolean, default=False)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)


class TaskWorkspaceSettings(Base):
    """Customizable Kanban columns, WIP limits, categories, and SLA/reminder tools."""

    __tablename__ = "tasks_workspace_settings"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    kanban_columns: Mapped[list] = mapped_column(JSON, default=list)
    categories: Mapped[list] = mapped_column(JSON, default=list)
    default_priority: Mapped[str] = mapped_column(String(20), default="medium")
    overdue_reminder_hours: Mapped[int] = mapped_column(Integer, default=24)
    auto_archive_done_days: Mapped[int] = mapped_column(Integer, default=30)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


# ============================================================================
# INTERNAL TEAM CHAT (1-on-1 Direct Messages, Group Chats & HR Birthday Alerts)
# ============================================================================
class TaskChatRoom(Base):
    __tablename__ = "tasks_chat_rooms"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    room_type: Mapped[str] = mapped_column(String(24), default="group")  # direct | group | announcements
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(String(260), default="")
    dm_pair_key: Mapped[str] = mapped_column(String(260), index=True, default="")
    is_announcements_channel: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class TaskChatMember(Base):
    __tablename__ = "tasks_chat_members"
    __table_args__ = (
        UniqueConstraint("room_id", "member_name", name="uq_chat_room_member"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    room_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tasks_chat_rooms.id", ondelete="CASCADE"), index=True, nullable=False
    )
    member_name: Mapped[str] = mapped_column(String(140), index=True, nullable=False)
    member_role: Mapped[str] = mapped_column(String(24), default="member")  # admin | member
    department: Mapped[str] = mapped_column(String(80), default="")
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TaskChatMessage(Base):
    __tablename__ = "tasks_chat_messages"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    room_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("tasks_chat_rooms.id", ondelete="CASCADE"), index=True, nullable=False
    )
    sender_name: Mapped[str] = mapped_column(String(140), nullable=False)
    sender_role: Mapped[str] = mapped_column(String(60), default="Əməkdaş")
    body: Mapped[str] = mapped_column(Text, nullable=False)
    message_type: Mapped[str] = mapped_column(String(24), default="text")  # text | birthday | system
    birthday_key: Mapped[str] = mapped_column(String(120), index=True, default="")
    linked_task_code: Mapped[str] = mapped_column(String(48), default="")
    reactions: Mapped[dict] = mapped_column(JSON, default=dict)  # {"🎉": ["Elşən Məmmədov"], ...}
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

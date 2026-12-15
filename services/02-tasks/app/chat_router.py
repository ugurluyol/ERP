from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.models import TaskChatMember, TaskChatMessage, TaskChatRoom, TaskTeamMember

router = APIRouter(prefix="/api/v1/tasks/chat", tags=["Tasks: Komanda Çatı (DM, Qruplar & Ad Günləri)"])


# ============================================================================
# Schemas
# ============================================================================
class DirectRoomRequest(BaseModel):
    me: str = Field(..., min_length=2, max_length=140)
    target_member: str = Field(..., min_length=2, max_length=140)


class GroupRoomCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    description: str = ""
    created_by: str = "Elşən Məmmədov"
    members: list[str] = Field(default_factory=list)


class GroupMemberAdd(BaseModel):
    member_name: str = Field(..., min_length=2, max_length=140)
    department: str = ""


class ChatMessageCreate(BaseModel):
    sender_name: str = Field(..., min_length=2, max_length=140)
    sender_role: str = "Əməkdaş"
    body: str = Field(..., min_length=1, max_length=4000)
    message_type: str = "text"
    linked_task_code: str = ""


class ReactionToggle(BaseModel):
    emoji: str = Field(..., min_length=1, max_length=16)
    actor_name: str = Field(..., min_length=2, max_length=140)


class BirthdayAnnouncementPayload(BaseModel):
    employee_id: str
    employee_code: str = ""
    full_name: str
    department: str = ""
    position: str = ""
    birth_date: str = ""
    age_turning: Optional[int] = None


# ============================================================================
# Helpers
# ============================================================================
def _make_dm_key(a: str, b: str) -> str:
    pair = sorted([a.strip().lower(), b.strip().lower()])
    return f"dm::{pair[0]}::{pair[1]}"


async def _fetch_hr_birthdays() -> dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            r = await client.get(f"{config.hr_service_url}/api/v1/hr/birthdays")
            if r.status_code == 200:
                return r.json()
    except Exception:
        pass
    return {"today_date": date.today().isoformat(), "today_birthdays": [], "upcoming_birthdays": [], "all_employees": []}


async def _fetch_hr_employees() -> list[dict[str, Any]]:
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            r = await client.get(f"{config.hr_service_url}/api/v1/hr/employees")
            if r.status_code == 200:
                return r.json().get("employees", [])
    except Exception:
        pass
    return []


async def _ensure_announcements_room(db: AsyncSession) -> TaskChatRoom:
    tid = config.default_tenant_id
    room = (
        await db.execute(
            select(TaskChatRoom).where(
                TaskChatRoom.tenant_id == tid,
                TaskChatRoom.is_announcements_channel == True,  # noqa: E712
            )
        )
    ).scalar_one_or_none()
    if room is None:
        room = TaskChatRoom(
            tenant_id=tid,
            room_type="announcements",
            name="Ümumi Ofis & Təbriklər",
            description="Şirkət üzrə ümumi elanlar, əməkdaşların ad günləri və təbrik mesajları",
            is_announcements_channel=True,
            created_by="Sistem",
        )
        db.add(room)
        await db.flush()
    return room


async def _post_birthday_if_missing(
    db: AsyncSession,
    room: TaskChatRoom,
    emp_id: str,
    full_name: str,
    department: str,
    position: str,
    age_turning: Optional[int],
) -> bool:
    tid = config.default_tenant_id
    today_str = date.today().isoformat()
    bkey = f"bday:{emp_id}:{today_str}"
    exists = (
        await db.execute(
            select(TaskChatMessage.id).where(
                TaskChatMessage.tenant_id == tid,
                TaskChatMessage.birthday_key == bkey,
            )
        )
    ).scalar_one_or_none()
    if exists:
        return False

    age_part = f" ({age_turning} yaş)" if age_turning else ""
    role_part = " · ".join(p for p in [position, department] if p)
    role_str = f" ({role_part})" if role_part else ""
    body = (
        f"🎂🎉 AD GÜNÜN MÜBARƏK, {full_name.upper()}!{age_part}\n"
        f"Bu gün əməkdaşımız {full_name}{role_str} öz ad gününü qeyd edir! "
        f"Bütün U YOL komandası adından can sağlığı, bol uğur və gözəl günlər arzulayırıq! 🥳🎈"
    )
    msg = TaskChatMessage(
        tenant_id=tid,
        room_id=room.id,
        sender_name="U YOL HR · Ad Günü Bildirişi",
        sender_role="Avtomatik Bildiriş",
        body=body,
        message_type="birthday",
        birthday_key=bkey,
        reactions={"🎂": ["U YOL Komandası"], "🎉": ["Elşən Məmmədov"]},
    )
    db.add(msg)
    room.updated_at = datetime.now(timezone.utc)
    return True


def _serialize_message(m: TaskChatMessage) -> dict[str, Any]:
    return {
        "id": m.id,
        "room_id": m.room_id,
        "sender_name": m.sender_name,
        "sender_role": m.sender_role,
        "body": m.body,
        "message_type": m.message_type,
        "birthday_key": m.birthday_key,
        "linked_task_code": m.linked_task_code,
        "reactions": m.reactions or {},
        "created_at": m.created_at.isoformat() if m.created_at else "",
    }


async def _serialize_room(db: AsyncSession, room: TaskChatRoom, current_user: str = "") -> dict[str, Any]:
    members = (
        await db.execute(
            select(TaskChatMember).where(TaskChatMember.room_id == room.id).order_by(TaskChatMember.joined_at.asc())
        )
    ).scalars().all()
    msgs = (
        await db.execute(
            select(TaskChatMessage).where(TaskChatMessage.room_id == room.id).order_by(desc(TaskChatMessage.created_at))
        )
    ).scalars().all()
    last = msgs[0] if msgs else None
    member_names = [m.member_name for m in members]

    display_name = room.name
    if room.room_type == "direct" and current_user:
        other = next((n for n in member_names if n.strip().lower() != current_user.strip().lower()), None)
        if other:
            display_name = other

    return {
        "id": room.id,
        "room_type": room.room_type,
        "name": room.name,
        "display_name": display_name,
        "description": room.description,
        "is_announcements_channel": room.is_announcements_channel,
        "created_by": room.created_by,
        "members": [{"member_name": m.member_name, "member_role": m.member_role, "department": m.department} for m in members],
        "member_count": len(members),
        "message_count": len(msgs),
        "last_message": {
            "sender_name": last.sender_name,
            "body": last.body[:120],
            "message_type": last.message_type,
            "created_at": last.created_at.isoformat() if last.created_at else "",
        }
        if last
        else None,
        "updated_at": room.updated_at.isoformat() if room.updated_at else "",
    }


# ============================================================================
# Directory + Live Birthdays Banner
# ============================================================================
@router.get("/directory")
async def get_chat_directory(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    local_members = (
        await db.execute(
            select(TaskTeamMember).where(TaskTeamMember.tenant_id == tid, TaskTeamMember.is_active == True)  # noqa: E712
        )
    ).scalars().all()

    hr_emps = await _fetch_hr_employees()
    hr_bdays = await _fetch_hr_birthdays()

    people_by_name: dict[str, dict[str, Any]] = {}
    for m in local_members:
        people_by_name[m.full_name.strip().lower()] = {
            "full_name": m.full_name,
            "department": m.department,
            "position": m.role_code,
            "email": m.email,
            "phone": m.phone,
            "is_birthday_today": False,
            "birth_date": None,
        }
    for e in hr_emps:
        if e.get("status") == "terminated":
            continue
        fn = (e.get("full_name") or "").strip()
        if not fn:
            continue
        people_by_name[fn.lower()] = {
            "full_name": fn,
            "department": e.get("department") or "",
            "position": e.get("position") or "",
            "email": e.get("email") or "",
            "phone": e.get("phone") or "",
            "is_birthday_today": bool(e.get("is_birthday_today")),
            "birth_date": e.get("birth_date"),
        }

    people = sorted(people_by_name.values(), key=lambda x: x["full_name"])
    return {
        "total_members": len(people),
        "members": people,
        "today_birthdays": hr_bdays.get("today_birthdays", []),
        "upcoming_birthdays": hr_bdays.get("upcoming_birthdays", [])[:5],
    }


# ============================================================================
# Birthday Sync & Webhook from 04-hr
# ============================================================================
@router.post("/birthday-announcement")
async def receive_birthday_announcement(body: BirthdayAnnouncementPayload, db: AsyncSession = Depends(get_db)):
    room = await _ensure_announcements_room(db)
    created = await _post_birthday_if_missing(
        db=db,
        room=room,
        emp_id=body.employee_id,
        full_name=body.full_name,
        department=body.department,
        position=body.position,
        age_turning=body.age_turning,
    )
    await db.commit()
    return {"announced": created, "room_id": room.id, "employee": body.full_name}


@router.post("/sync-birthdays")
async def sync_today_birthdays_from_hr(db: AsyncSession = Depends(get_db)):
    hr_bdays = await _fetch_hr_birthdays()
    today_list = hr_bdays.get("today_birthdays", [])
    room = await _ensure_announcements_room(db)
    posted: list[str] = []
    for b in today_list:
        ok = await _post_birthday_if_missing(
            db=db,
            room=room,
            emp_id=str(b.get("employee_id") or b.get("full_name")),
            full_name=b.get("full_name") or "",
            department=b.get("department") or "",
            position=b.get("position") or "",
            age_turning=b.get("age_turning"),
        )
        if ok:
            posted.append(b.get("full_name") or "")
    if posted:
        await db.commit()
    return {"synced_count": len(posted), "posted_for": posted, "today_birthdays": today_list}


# ============================================================================
# Rooms: List, Start 1-on-1 DM, Create Group, Manage Group Members
# ============================================================================
@router.get("/rooms")
async def list_chat_rooms(
    member_name: str = Query(default="Elşən Məmmədov"),
    auto_sync_birthdays: bool = Query(default=True),
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    if auto_sync_birthdays:
        try:
            hr_bdays = await _fetch_hr_birthdays()
            today_list = hr_bdays.get("today_birthdays", [])
            if today_list:
                ann_room = await _ensure_announcements_room(db)
                changed = False
                for b in today_list:
                    ok = await _post_birthday_if_missing(
                        db=db,
                        room=ann_room,
                        emp_id=str(b.get("employee_id") or b.get("full_name")),
                        full_name=b.get("full_name") or "",
                        department=b.get("department") or "",
                        position=b.get("position") or "",
                        age_turning=b.get("age_turning"),
                    )
                    if ok:
                        changed = True
                if changed:
                    await db.commit()
        except Exception:
            pass

    all_rooms = (
        await db.execute(
            select(TaskChatRoom)
            .where(TaskChatRoom.tenant_id == tid)
            .order_by(desc(TaskChatRoom.is_announcements_channel), desc(TaskChatRoom.updated_at))
        )
    ).scalars().all()

    out = []
    me_lower = member_name.strip().lower()
    for r in all_rooms:
        ser = await _serialize_room(db, r, current_user=member_name)
        m_lowers = {m["member_name"].strip().lower() for m in ser["members"]}
        # Announcements room is visible to everyone; groups & DMs visible if user is a member (or if room has no members yet)
        if r.is_announcements_channel or r.room_type == "announcements" or not m_lowers or me_lower in m_lowers:
            out.append(ser)
    return {"total": len(out), "current_user": member_name, "rooms": out}


@router.post("/rooms/direct")
async def open_or_create_direct_room(body: DirectRoomRequest, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    me = body.me.strip()
    target = body.target_member.strip()
    if me.lower() == target.lower():
        raise HTTPException(status_code=400, detail="Özünüzlə şəxsi çat yarada bilməzsiniz.")

    pair_key = _make_dm_key(me, target)
    existing = (
        await db.execute(
            select(TaskChatRoom).where(TaskChatRoom.tenant_id == tid, TaskChatRoom.dm_pair_key == pair_key)
        )
    ).scalar_one_or_none()
    if existing:
        return await _serialize_room(db, existing, current_user=me)

    room = TaskChatRoom(
        tenant_id=tid,
        room_type="direct",
        name=f"{me} ↔ {target}",
        description="Şəxsi yazışma (1-ə-1)",
        dm_pair_key=pair_key,
        is_announcements_channel=False,
        created_by=me,
    )
    db.add(room)
    await db.flush()
    db.add_all(
        [
            TaskChatMember(tenant_id=tid, room_id=room.id, member_name=me, member_role="member"),
            TaskChatMember(tenant_id=tid, room_id=room.id, member_name=target, member_role="member"),
        ]
    )
    await db.commit()
    await db.refresh(room)
    return await _serialize_room(db, room, current_user=me)


@router.post("/rooms/group")
async def create_group_room(body: GroupRoomCreate, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    creator = body.created_by.strip() or "Elşən Məmmədov"
    room = TaskChatRoom(
        tenant_id=tid,
        room_type="group",
        name=body.name.strip(),
        description=body.description.strip(),
        is_announcements_channel=False,
        created_by=creator,
    )
    db.add(room)
    await db.flush()

    unique_members: list[str] = []
    seen: set[str] = set()
    for name in [creator, *body.members]:
        clean = name.strip()
        if clean and clean.lower() not in seen:
            seen.add(clean.lower())
            unique_members.append(clean)

    for name in unique_members:
        db.add(
            TaskChatMember(
                tenant_id=tid,
                room_id=room.id,
                member_name=name,
                member_role="admin" if name.lower() == creator.lower() else "member",
            )
        )

    db.add(
        TaskChatMessage(
            tenant_id=tid,
            room_id=room.id,
            sender_name="Sistem",
            sender_role="Qrup",
            body=f"«{room.name}» qrupu {creator} tərəfindən yaradıldı ({len(unique_members)} üzv).",
            message_type="system",
        )
    )
    await db.commit()
    await db.refresh(room)
    return await _serialize_room(db, room, current_user=creator)


@router.post("/rooms/{room_id}/members")
async def add_group_member(room_id: str, body: GroupMemberAdd, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    room = (
        await db.execute(select(TaskChatRoom).where(TaskChatRoom.id == room_id, TaskChatRoom.tenant_id == tid))
    ).scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Çat otağı tapılmadı.")
    if room.room_type == "direct":
        raise HTTPException(status_code=400, detail="Şəxsi çata əlavə üzv qatmaq olmaz; yeni qrup yaradın.")

    clean_name = body.member_name.strip()
    existing = (
        await db.execute(
            select(TaskChatMember).where(TaskChatMember.room_id == room.id, TaskChatMember.member_name == clean_name)
        )
    ).scalar_one_or_none()
    if not existing:
        db.add(
            TaskChatMember(
                tenant_id=tid,
                room_id=room.id,
                member_name=clean_name,
                member_role="member",
                department=body.department,
            )
        )
        db.add(
            TaskChatMessage(
                tenant_id=tid,
                room_id=room.id,
                sender_name="Sistem",
                sender_role="Qrup",
                body=f"{clean_name} qrupa əlavə edildi.",
                message_type="system",
            )
        )
        room.updated_at = datetime.now(timezone.utc)
        await db.commit()
    return await _serialize_room(db, room)


@router.delete("/rooms/{room_id}/members/{member_name}")
async def remove_group_member(room_id: str, member_name: str, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    room = (
        await db.execute(select(TaskChatRoom).where(TaskChatRoom.id == room_id, TaskChatRoom.tenant_id == tid))
    ).scalar_one_or_none()
    if not room or room.room_type == "direct":
        raise HTTPException(status_code=400, detail="Bu əməliyyat yalnız qrup çatları üçündür.")
    row = (
        await db.execute(
            select(TaskChatMember).where(TaskChatMember.room_id == room.id, TaskChatMember.member_name == member_name)
        )
    ).scalar_one_or_none()
    if row:
        await db.delete(row)
        db.add(
            TaskChatMessage(
                tenant_id=tid,
                room_id=room.id,
                sender_name="Sistem",
                sender_role="Qrup",
                body=f"{member_name} qrupdan çıxarıldı.",
                message_type="system",
            )
        )
        await db.commit()
    return await _serialize_room(db, room)


# ============================================================================
# Messages & Emoji Reactions
# ============================================================================
@router.get("/rooms/{room_id}/messages")
async def list_room_messages(room_id: str, limit: int = Query(default=100, le=300), db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    room = (
        await db.execute(select(TaskChatRoom).where(TaskChatRoom.id == room_id, TaskChatRoom.tenant_id == tid))
    ).scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Çat otağı tapılmadı.")
    msgs = (
        await db.execute(
            select(TaskChatMessage)
            .where(TaskChatMessage.room_id == room_id, TaskChatMessage.tenant_id == tid)
            .order_by(TaskChatMessage.created_at.asc())
            .limit(limit)
        )
    ).scalars().all()
    return {
        "room": await _serialize_room(db, room),
        "messages": [_serialize_message(m) for m in msgs],
    }


@router.post("/rooms/{room_id}/messages")
async def send_chat_message(room_id: str, body: ChatMessageCreate, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    room = (
        await db.execute(select(TaskChatRoom).where(TaskChatRoom.id == room_id, TaskChatRoom.tenant_id == tid))
    ).scalar_one_or_none()
    if not room:
        raise HTTPException(status_code=404, detail="Çat otağı tapılmadı.")
    msg = TaskChatMessage(
        tenant_id=tid,
        room_id=room.id,
        sender_name=body.sender_name.strip(),
        sender_role=body.sender_role.strip() or "Əməkdaş",
        body=body.body.strip(),
        message_type=body.message_type if body.message_type in ("text", "birthday", "system") else "text",
        linked_task_code=body.linked_task_code.strip(),
        reactions={},
    )
    db.add(msg)
    room.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(msg)
    return _serialize_message(msg)


@router.post("/messages/{message_id}/react")
async def toggle_message_reaction(message_id: str, body: ReactionToggle, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    msg = (
        await db.execute(
            select(TaskChatMessage).where(TaskChatMessage.id == message_id, TaskChatMessage.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Mesaj tapılmadı.")
    reactions = {k: list(v) for k, v in (msg.reactions or {}).items()}
    actors = reactions.get(body.emoji, [])
    if body.actor_name in actors:
        actors.remove(body.actor_name)
    else:
        actors.append(body.actor_name)
    if actors:
        reactions[body.emoji] = actors
    else:
        reactions.pop(body.emoji, None)
    msg.reactions = reactions
    await db.commit()
    await db.refresh(msg)
    return _serialize_message(msg)

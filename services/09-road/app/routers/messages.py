from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import RoadDriver, RoadMessageLog, RoadPartyRef, RoadTrip
from app.schemas import MessageMarkSentRequest
from app.services.serializers import (
    record_audit,
    resolve_actor,
    resolve_tenant,
    serialize_driver,
    serialize_party,
    serialize_trip,
)
from app.services.workflow_engine import compute_message_queue, today_iso

router = APIRouter(prefix="/api/v1/road/messages", tags=["Road Mesajlar"])


@router.get("")
async def get_message_queue(request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    today = today_iso()
    trips = [serialize_trip(t, include_tasks=False) for t in (await db.execute(select(RoadTrip).where(RoadTrip.tenant_id == tid))).scalars().all()]
    drivers = [serialize_driver(d) for d in (await db.execute(select(RoadDriver).where(RoadDriver.tenant_id == tid))).scalars().all()]
    parties = [serialize_party(p) for p in (await db.execute(select(RoadPartyRef).where(RoadPartyRef.tenant_id == tid))).scalars().all()]
    sent_rows = (
        await db.execute(
            select(RoadMessageLog)
            .where(RoadMessageLog.tenant_id == tid, RoadMessageLog.sent_date == today)
            .order_by(desc(RoadMessageLog.created_at))
        )
    ).scalars().all()

    sent_keys = {r.msg_key for r in sent_rows}
    queue = compute_message_queue(trips, drivers, parties, sent_keys)
    return {
        "queue": queue,
        "queue_count": len(queue),
        "sent_today": [
            {
                "id": r.id,
                "msg_key": r.msg_key,
                "trip_code": r.trip_code,
                "recipient_type": r.recipient_type,
                "recipient_name": r.recipient_name,
                "channel": r.channel,
                "title": r.title,
                "body": r.body,
                "sent_by": r.sent_by,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in sent_rows
        ],
    }


@router.post("/mark-sent")
async def mark_message_sent(
    payload: MessageMarkSentRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    log = RoadMessageLog(
        tenant_id=tid,
        msg_key=payload.msg_key,
        trip_code=payload.trip_code,
        recipient_type=payload.recipient_type,
        recipient_name=payload.recipient_name,
        channel=payload.channel,
        title=payload.title,
        body=payload.body,
        sent_date=today_iso(),
        sent_by=actor,
    )
    db.add(log)
    await record_audit(db, tid, actor, "MESSAGE_SENT", "message", payload.trip_code or payload.msg_key, f"Bildiriş göndərildi ({payload.channel}): {payload.recipient_name}")
    await db.commit()
    return {"ok": True, "id": log.id}

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.contracts.events import (
    EVENT_DRIVER_TELEMETRY,
    EVENT_EPOD_CAPTURED,
    EVENT_SHIPMENT_CREATED,
    EVENT_SHIPMENT_STATUS_CHANGED,
)
from app.kernel.auth import RequestContext
from app.kernel.database import AsyncSessionLocal, get_db
from app.kernel.entitlements import require_module
from app.kernel.event_bus import DomainEvent, event_bus
from app.modules.visibility.models import (
    MapMarkerProjection,
    NotificationLog,
    PublicTrackingProjection,
)

router = APIRouter(
    prefix="/api/v1/visibility",
    tags=["Module 7: World Map, Live Visibility & Customer Portal"],
    dependencies=[Depends(require_module("visibility"))],
)

public_router = APIRouter(
    prefix="/api/v1/public",
    tags=["Public Cargo Tracking (No Auth)"],
)


class SendNotificationRequest(BaseModel):
    channel: str = "WhatsApp"
    recipient: str
    reference_code: str = ""
    message: str


def _serialize_marker(m: MapMarkerProjection) -> dict:
    return {
        "id": m.id,
        "unit_code": m.unit_code,
        "driver_name": m.driver_name,
        "driver_phone": m.driver_phone,
        "vehicle_plate": m.vehicle_plate,
        "vehicle_type": m.vehicle_type,
        "status": m.status,
        "active_trip_code": m.active_trip_code,
        "active_shipment_code": m.active_shipment_code,
        "origin_name": m.origin_name,
        "destination_name": m.destination_name,
        "eta": m.eta,
        "lat": m.lat,
        "lng": m.lng,
        "speed_kmh": m.speed_kmh,
        "route_points": m.route_points or [],
        "route_progress": m.route_progress,
        "last_ping_at": m.last_ping_at,
    }


def _serialize_track(t: PublicTrackingProjection) -> dict:
    return {
        "tracking_code": t.tracking_code,
        "shipment_code": t.shipment_code,
        "customer_name": t.customer_name,
        "mode": t.mode,
        "origin": t.origin,
        "destination": t.destination,
        "status": t.status,
        "progress_percent": t.progress_percent,
        "eta": t.eta,
        "last_free_day": t.last_free_day,
        "milestones": t.milestones or [],
    }


@router.get("/map-markers")
async def get_world_map_markers(
    vehicle_type: Optional[str] = None,
    status: Optional[str] = None,
    ctx: RequestContext = Depends(require_module("visibility")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(MapMarkerProjection).where(MapMarkerProjection.tenant_id == ctx.tenant_id)
    if vehicle_type:
        stmt = stmt.where(MapMarkerProjection.vehicle_type == vehicle_type)
    if status:
        stmt = stmt.where(MapMarkerProjection.status == status)
    rows = (await db.execute(stmt)).scalars().all()
    markers = [_serialize_marker(r) for r in rows]
    return {
        "markers": markers,
        "stats": {
            "total": len(markers),
            "en_route": sum(1 for m in markers if m["status"] == "en_route"),
            "delayed": sum(1 for m in markers if m["status"] == "delayed"),
            "customs_hold": sum(1 for m in markers if m["status"] == "customs_hold"),
            "idle": sum(1 for m in markers if m["status"] == "idle"),
        },
    }


@router.get("/portal")
async def get_customer_portal_feed(
    customer_name: Optional[str] = None,
    ctx: RequestContext = Depends(require_module("visibility")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(PublicTrackingProjection).where(PublicTrackingProjection.tenant_id == ctx.tenant_id)
    if customer_name:
        stmt = stmt.where(PublicTrackingProjection.customer_name == customer_name)
    rows = (await db.execute(stmt.order_by(PublicTrackingProjection.updated_at.desc()))).scalars().all()
    notifs = (
        await db.execute(
            select(NotificationLog)
            .where(NotificationLog.tenant_id == ctx.tenant_id)
            .order_by(NotificationLog.created_at.desc())
        )
    ).scalars().all()
    return {
        "shipments": [_serialize_track(r) for r in rows],
        "notifications": [
            {
                "id": n.id,
                "channel": n.channel,
                "recipient": n.recipient,
                "reference_code": n.reference_code,
                "message": n.message,
                "status": n.status,
                "created_at": n.created_at.isoformat() if n.created_at else "",
            }
            for n in notifs[:25]
        ],
    }


@router.post("/notifications")
async def send_proactive_notification(
    body: SendNotificationRequest,
    ctx: RequestContext = Depends(require_module("visibility")),
    db: AsyncSession = Depends(get_db),
):
    n = NotificationLog(
        tenant_id=ctx.tenant_id,
        channel=body.channel,
        recipient=body.recipient,
        reference_code=body.reference_code,
        message=body.message,
        status="sent",
    )
    db.add(n)
    await db.commit()
    await db.refresh(n)
    return {"id": n.id, "status": "sent", "channel": n.channel}


@public_router.get("/track/{tracking_code}")
async def public_track_shipment(tracking_code: str, db: AsyncSession = Depends(get_db)):
    row = (
        await db.execute(
            select(PublicTrackingProjection).where(
                (PublicTrackingProjection.tracking_code == tracking_code)
                | (PublicTrackingProjection.shipment_code == tracking_code)
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="İzləmə kodu tapılmadı")
    return _serialize_track(row)


# ---------- CQRS Event Subscribers (Zero cross-module imports!) ----------

async def _on_driver_telemetry(evt: DomainEvent) -> None:
    p = evt.payload
    unit_code = p.get("unit_code")
    if not unit_code:
        return
    async with AsyncSessionLocal() as db:
        m = (
            await db.execute(
                select(MapMarkerProjection).where(
                    MapMarkerProjection.tenant_id == evt.tenant_id,
                    MapMarkerProjection.unit_code == unit_code,
                )
            )
        ).scalar_one_or_none()
        if m is None:
            m = MapMarkerProjection(
                tenant_id=evt.tenant_id,
                unit_code=unit_code,
                driver_name=p.get("driver_name", "Sürücü"),
            )
            db.add(m)
        m.driver_name = p.get("driver_name", m.driver_name)
        m.driver_phone = p.get("driver_phone", m.driver_phone)
        m.vehicle_plate = p.get("vehicle_plate", m.vehicle_plate)
        m.vehicle_type = p.get("vehicle_type", m.vehicle_type)
        m.status = p.get("status", m.status)
        m.active_trip_code = p.get("active_trip_code", m.active_trip_code)
        m.active_shipment_code = p.get("active_shipment_code", m.active_shipment_code)
        m.origin_name = p.get("origin_name", m.origin_name)
        m.destination_name = p.get("destination_name", m.destination_name)
        m.eta = p.get("eta", m.eta)
        m.lat = float(p.get("current_lat", m.lat))
        m.lng = float(p.get("current_lng", m.lng))
        m.speed_kmh = float(p.get("speed_kmh", m.speed_kmh))
        if p.get("route_points"):
            m.route_points = p["route_points"]
        m.route_progress = float(p.get("route_progress", m.route_progress))
        m.last_ping_at = p.get("last_ping_at", datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"))
        await db.commit()


async def _on_shipment_created(evt: DomainEvent) -> None:
    p = evt.payload
    tcode = p.get("tracking_code")
    if not tcode:
        return
    async with AsyncSessionLocal() as db:
        existing = (
            await db.execute(
                select(PublicTrackingProjection).where(PublicTrackingProjection.tracking_code == tcode)
            )
        ).scalar_one_or_none()
        if existing:
            return
        db.add(
            PublicTrackingProjection(
                tenant_id=evt.tenant_id,
                tracking_code=tcode,
                shipment_code=p.get("shipment_code", ""),
                customer_name=p.get("customer_name", ""),
                mode=p.get("mode", "road"),
                origin=p.get("origin", ""),
                destination=p.get("destination", ""),
                status=p.get("status", "booked"),
                progress_percent=int(p.get("progress_percent") or 10),
                eta=p.get("eta", ""),
                last_free_day=p.get("last_free_day", ""),
                milestones=p.get("milestones") or [],
            )
        )
        await db.commit()


async def _on_shipment_status_changed(evt: DomainEvent) -> None:
    p = evt.payload
    scode = p.get("shipment_code")
    if not scode:
        return
    async with AsyncSessionLocal() as db:
        t = (
            await db.execute(
                select(PublicTrackingProjection).where(
                    PublicTrackingProjection.tenant_id == evt.tenant_id,
                    PublicTrackingProjection.shipment_code == scode,
                )
            )
        ).scalar_one_or_none()
        if t:
            t.status = p.get("new_status", t.status)
            if t.status == "delivered":
                t.progress_percent = 100
        db.add(
            NotificationLog(
                tenant_id=evt.tenant_id,
                channel="WhatsApp",
                recipient=p.get("customer_name", "Müştəri"),
                reference_code=scode,
                message=f"Yükünüz ({scode}) yeni mərhələyə keçdi: {p.get('new_status')}.",
            )
        )
        await db.commit()


async def _on_epod_captured(evt: DomainEvent) -> None:
    p = evt.payload
    scode = p.get("shipment_code")
    if not scode:
        return
    async with AsyncSessionLocal() as db:
        t = (
            await db.execute(
                select(PublicTrackingProjection).where(
                    PublicTrackingProjection.tenant_id == evt.tenant_id,
                    PublicTrackingProjection.shipment_code == scode,
                )
            )
        ).scalar_one_or_none()
        if t:
            t.status = "delivered"
            t.progress_percent = 100
        db.add(
            NotificationLog(
                tenant_id=evt.tenant_id,
                channel="WhatsApp",
                recipient=p.get("recipient_name", "Müştəri"),
                reference_code=scode,
                message=f"Yükünüz ({scode}) təhvil verildi və ePOD təsdiqləndi.",
            )
        )
        await db.commit()


def register_visibility_events() -> None:
    event_bus.subscribe(EVENT_DRIVER_TELEMETRY, _on_driver_telemetry)
    event_bus.subscribe(EVENT_SHIPMENT_CREATED, _on_shipment_created)
    event_bus.subscribe(EVENT_SHIPMENT_STATUS_CHANGED, _on_shipment_status_changed)
    event_bus.subscribe(EVENT_EPOD_CAPTURED, _on_epod_captured)

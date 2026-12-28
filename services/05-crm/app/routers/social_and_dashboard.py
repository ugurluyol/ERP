from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit_and_sync import record_crm_audit
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money, to_azn
from app.models import (
    CrmAccount,
    CrmActivity,
    CrmAuditLog,
    CrmDeal,
    CrmQuote,
    CrmSocialCampaign,
    CrmSocialThread,
)
from app.routers.sales import DEAL_STAGES
from uyol_sdk.company_context import get_requested_company_id

router = APIRouter(prefix="/api/v1/crm", tags=["CRM: İcmal, Sosial Media Inbox, Kampaniyalar & Aktivliklər"])


class SocialThreadCreate(BaseModel):
    channel: str = Field(default="instagram", pattern="^(whatsapp|instagram|facebook|telegram|linkedin|web)$")
    sender_name: str = Field(..., min_length=2, max_length=160)
    sender_handle: str = ""
    company_hint: str = ""
    route_interest: str = ""
    initial_message: str = Field(..., min_length=2)


class SocialReplyRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1200)
    sender: str = "Leyla Həsənli"


class CampaignCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=200)
    platform: str = Field(default="instagram", pattern="^(instagram|facebook|linkedin|whatsapp|google_ads|tiktok)$")
    target_corridor: str = "Türkiyə → Bakı"
    start_date: date = Field(default_factory=date.today)
    end_date: Optional[date] = None
    budget_azn: Decimal = Decimal("1000.0000")
    spent_azn: Decimal = ZERO
    leads_generated: int = 0
    deals_won: int = 0
    revenue_azn: Decimal = ZERO
    status: str = Field(default="active", pattern="^(planned|active|paused|completed)$")
    post_caption: str = ""


class ActivityCreate(BaseModel):
    record_kind: str = Field(default="activity", pattern="^(activity|ticket)$")
    activity_type: str = Field(default="call", pattern="^(call|meeting|whatsapp|email|complaint|rate_inquiry)$")
    subject: str = Field(..., min_length=3, max_length=220)
    customer_name: str = ""
    deal_code: str = ""
    owner_name: str = "Kamran Vəliyev"
    due_date: date = Field(default_factory=date.today)
    priority: str = Field(default="medium", pattern="^(low|medium|high|urgent)$")
    outcome_notes: str = ""


class ActivityStatusPatch(BaseModel):
    status: str = Field(..., pattern="^(open|done|escalated)$")
    outcome_notes: Optional[str] = None


# ---------- 1. CRM Dashboard & Admin Statistics ----------

@router.get("/dashboard")
async def get_crm_dashboard(request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    acc_stmt = select(CrmAccount).where(CrmAccount.tenant_id == tid)
    deal_stmt = select(CrmDeal).where(CrmDeal.tenant_id == tid)
    quote_stmt = select(CrmQuote).where(CrmQuote.tenant_id == tid)
    thread_stmt = select(CrmSocialThread).where(CrmSocialThread.tenant_id == tid)
    camp_stmt = select(CrmSocialCampaign).where(CrmSocialCampaign.tenant_id == tid)
    act_stmt = select(CrmActivity).where(CrmActivity.tenant_id == tid)
    if req_cid:
        acc_stmt = acc_stmt.where(CrmAccount.company_id == req_cid)
        deal_stmt = deal_stmt.where(CrmDeal.company_id == req_cid)
        quote_stmt = quote_stmt.where(CrmQuote.company_id == req_cid)
        thread_stmt = thread_stmt.where(CrmSocialThread.company_id == req_cid)
        camp_stmt = camp_stmt.where(CrmSocialCampaign.company_id == req_cid)
        act_stmt = act_stmt.where(CrmActivity.company_id == req_cid)
    accounts = (await db.execute(acc_stmt)).scalars().all()
    deals = (await db.execute(deal_stmt)).scalars().all()
    quotes = (await db.execute(quote_stmt)).scalars().all()
    threads = (await db.execute(thread_stmt)).scalars().all()
    campaigns = (await db.execute(camp_stmt)).scalars().all()
    activities = (await db.execute(act_stmt)).scalars().all()

    open_pipeline_azn = ZERO
    won_revenue_azn = ZERO
    won_count = 0
    lost_count = 0
    stage_totals: dict[str, Decimal] = defaultdict(lambda: ZERO)
    stage_counts: dict[str, int] = defaultdict(int)
    channel_counts: dict[str, int] = defaultdict(int)

    for d in deals:
        stage_totals[d.stage] = q_money(stage_totals[d.stage] + d.sell_price_azn)
        stage_counts[d.stage] += 1
        channel_counts[d.source_channel] += 1
        if d.stage == "won":
            won_revenue_azn = q_money(won_revenue_azn + d.sell_price_azn)
            won_count += 1
        elif d.stage == "lost":
            lost_count += 1
        else:
            open_pipeline_azn = q_money(open_pipeline_azn + d.sell_price_azn)

    closed = won_count + lost_count
    win_rate = q_money((Decimal(won_count) / Decimal(closed)) * Decimal("100")) if closed > 0 else Decimal("100.0000")
    avg_margin = (
        q_money(sum((q.margin_pct for q in quotes), ZERO) / Decimal(len(quotes))) if quotes else ZERO
    )
    avg_nps = round(sum(a.nps_score for a in accounts) / len(accounts), 1) if accounts else 9.0

    total_camp_spent = q_money(sum((c.spent_azn for c in campaigns), ZERO))
    total_camp_rev = q_money(sum((c.revenue_azn for c in campaigns), ZERO))
    social_roi = q_money(((total_camp_rev - total_camp_spent) / total_camp_spent) * Decimal("100")) if total_camp_spent > ZERO else ZERO

    funnel = [
        {
            "stage": s["key"],
            "label": s["label"],
            "count": stage_counts[s["key"]],
            "value_azn": float(stage_totals[s["key"]]),
        }
        for s in DEAL_STAGES
        if s["key"] != "lost"
    ]
    by_channel = [{"channel": k.upper(), "count": v} for k, v in sorted(channel_counts.items(), key=lambda x: -x[1])]

    return {
        "kpis": {
            "total_accounts": len(accounts),
            "vip_accounts": sum(1 for a in accounts if a.tier == "VIP"),
            "open_pipeline_azn": money_str(open_pipeline_azn),
            "won_revenue_azn": money_str(won_revenue_azn),
            "won_deals_count": won_count,
            "win_rate_pct": money_str(win_rate),
            "avg_quote_margin_pct": money_str(avg_margin),
            "unread_social_threads": sum(1 for t in threads if t.unread_count > 0),
            "open_social_threads": sum(1 for t in threads if t.status in ("new", "in_progress")),
            "social_roi_pct": money_str(social_roi),
            "open_activities_count": sum(1 for a in activities if a.status == "open"),
            "avg_nps_score": avg_nps,
        },
        "funnel": funnel,
        "by_channel": by_channel,
    }


@router.get("/statistics")
async def get_crm_stats_for_admin(request: Request, db: AsyncSession = Depends(get_db)):
    dash = await get_crm_dashboard(request, db)
    return {"service": "05-crm", "kpis": dash["kpis"]}


# ---------- 2. Social Media Omnichannel Inbox ----------

@router.get("/social/inbox")
async def list_social_inbox(request: Request, channel: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(CrmSocialThread).where(CrmSocialThread.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(CrmSocialThread.company_id == req_cid)
    if channel:
        stmt = stmt.where(CrmSocialThread.channel == channel)
    rows = (await db.execute(stmt.order_by(desc(CrmSocialThread.updated_at)))).scalars().all()
    return {
        "total": len(rows),
        "unread_total": sum(r.unread_count for r in rows),
        "threads": [
            {
                "id": r.id,
                "company_id": getattr(r, "company_id", "") or "",
                "channel": r.channel,
                "sender_name": r.sender_name,
                "sender_handle": r.sender_handle,
                "company_hint": r.company_hint,
                "route_interest": r.route_interest,
                "status": r.status,
                "assigned_to": r.assigned_to,
                "unread_count": r.unread_count,
                "converted_deal_id": r.converted_deal_id,
                "messages": r.messages or [],
                "updated_at": r.updated_at.isoformat() if r.updated_at else "",
            }
            for r in rows
        ],
    }


@router.post("/social/inbox")
async def create_social_thread(body: SocialThreadCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    now_iso = datetime.now(timezone.utc).isoformat()
    th = CrmSocialThread(
        tenant_id=tid,
        company_id=resolved_cid,
        channel=body.channel,
        sender_name=body.sender_name.strip(),
        sender_handle=body.sender_handle.strip(),
        company_hint=body.company_hint.strip(),
        route_interest=body.route_interest.strip(),
        status="new",
        unread_count=1,
        messages=[{"sender": body.sender_name.strip(), "direction": "in", "text": body.initial_message.strip(), "sent_at": now_iso}],
    )
    db.add(th)
    await db.commit()
    await db.refresh(th)
    return {"id": th.id, "channel": th.channel, "sender_name": th.sender_name}


@router.post("/social/inbox/{thread_id}/reply")
async def reply_social_thread(thread_id: str, body: SocialReplyRequest, db: AsyncSession = Depends(get_db)):
    th = (await db.execute(select(CrmSocialThread).where(CrmSocialThread.id == thread_id))).scalar_one_or_none()
    if not th:
        raise HTTPException(status_code=404, detail="Sosial media söhbəti tapılmadı.")
    msgs = list(th.messages or [])
    msgs.append(
        {
            "sender": body.sender,
            "direction": "out",
            "text": body.text.strip(),
            "sent_at": datetime.now(timezone.utc).isoformat(),
        }
    )
    th.messages = msgs
    th.unread_count = 0
    if th.status == "new":
        th.status = "in_progress"
    await record_crm_audit(
        db, action="SOCIAL_REPLY", entity_type="Sosial Media Inbox", entity_ref=f"{th.channel}/{th.sender_name}", summary=f"{th.channel.upper()} üzərindən {th.sender_name} müştərisinə cavab göndərildi", path=f"/api/v1/crm/social/inbox/{thread_id}/reply"
    )
    await db.commit()
    return {"id": th.id, "status": th.status, "messages": th.messages}


@router.post("/social/inbox/{thread_id}/convert-to-deal")
async def convert_social_to_deal(thread_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    """One-click conversion of an Instagram/WhatsApp/Facebook inquiry into a Logistics Sales Deal."""
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    th = (await db.execute(select(CrmSocialThread).where(CrmSocialThread.id == thread_id, CrmSocialThread.tenant_id == tid))).scalar_one_or_none()
    if not th:
        raise HTTPException(status_code=404, detail="Sosial media sorğusu tapılmadı.")
    if th.converted_deal_id:
        return {"already_converted": True, "deal_id": th.converted_deal_id}

    parts = [p.strip() for p in (th.route_interest or "İstanbul → Bakı").replace("->", "→").split("→")]
    origin = parts[0] if parts else "İstanbul"
    dest = parts[1] if len(parts) > 1 else "Bakı"
    sell_o = Decimal("3600.0000")
    buy_o = Decimal("2850.0000")
    sell_azn = to_azn(sell_o, "USD")
    prof_azn = q_money(sell_azn - to_azn(buy_o, "USD"))
    margin = q_money((prof_azn / sell_azn) * Decimal("100"))

    deal = CrmDeal(
        tenant_id=tid,
        company_id=(getattr(th, "company_id", "") or resolved_cid),
        deal_code=f"DL-{str(uuid4().int)[:5]}",
        title=f"{th.channel.upper()} Sorğusu: {th.route_interest or 'Beynəlxalq Daşıma'}",
        customer_name=th.company_hint or th.sender_name,
        stage="qualified",
        source_channel=th.channel,
        owner_name=th.assigned_to,
        origin=origin,
        destination=dest,
        transport_mode="road",
        currency="USD",
        sell_price_orig=sell_o,
        est_buy_cost_orig=buy_o,
        sell_price_azn=sell_azn,
        est_profit_azn=prof_azn,
        margin_pct=margin,
        probability_pct=40,
        notes=f"Sosial media ({th.channel}, {th.sender_handle}) sorğusundan yaradılıb.",
    )
    db.add(deal)
    await db.flush()
    th.converted_deal_id = deal.id
    th.status = "converted"
    th.unread_count = 0
    await record_crm_audit(
        db, action="SOCIAL_TO_DEAL", entity_type="Sosial Media → Deal", entity_ref=deal.deal_code, summary=f"{th.channel.upper()} sorğusu ({th.sender_name}) satış qıfına əlavə edildi: {deal.deal_code}", path=f"/api/v1/crm/social/inbox/{thread_id}/convert-to-deal"
    )
    await db.commit()
    return {"converted": True, "deal_id": deal.id, "deal_code": deal.deal_code}


# ---------- 3. Social Media Campaigns & ROI ----------

@router.get("/social/campaigns")
async def list_campaigns(request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(CrmSocialCampaign).where(CrmSocialCampaign.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(CrmSocialCampaign.company_id == req_cid)
    rows = (await db.execute(stmt.order_by(desc(CrmSocialCampaign.start_date)))).scalars().all()
    items = []
    for c in rows:
        cpl = q_money(c.spent_azn / Decimal(c.leads_generated)) if c.leads_generated > 0 else ZERO
        roi = q_money(((c.revenue_azn - c.spent_azn) / c.spent_azn) * Decimal("100")) if c.spent_azn > ZERO else ZERO
        items.append(
            {
                "id": c.id,
                "company_id": getattr(c, "company_id", "") or "",
                "name": c.name,
                "platform": c.platform,
                "target_corridor": c.target_corridor,
                "start_date": c.start_date.isoformat(),
                "end_date": c.end_date.isoformat() if c.end_date else None,
                "budget_azn": money_str(c.budget_azn),
                "spent_azn": money_str(c.spent_azn),
                "leads_generated": c.leads_generated,
                "deals_won": c.deals_won,
                "revenue_azn": money_str(c.revenue_azn),
                "cpl_azn": money_str(cpl),
                "roi_pct": money_str(roi),
                "status": c.status,
                "post_caption": c.post_caption,
            }
        )
    return {"total": len(items), "campaigns": items}


@router.post("/social/campaigns")
async def create_campaign(body: CampaignCreate, request: Request, db: AsyncSession = Depends(get_db)):
    c = CrmSocialCampaign(
        tenant_id=config.default_tenant_id,
        company_id=(get_requested_company_id(request) or "").strip(),
        name=body.name.strip(),
        platform=body.platform,
        target_corridor=body.target_corridor,
        start_date=body.start_date,
        end_date=body.end_date,
        budget_azn=q_money(body.budget_azn),
        spent_azn=q_money(body.spent_azn),
        leads_generated=body.leads_generated,
        deals_won=body.deals_won,
        revenue_azn=q_money(body.revenue_azn),
        status=body.status,
        post_caption=body.post_caption,
    )
    db.add(c)
    await record_crm_audit(
        db, action="CREATE_CAMPAIGN", entity_type="Sosial Kampaniya", entity_ref=c.platform, summary=f"Yeni sosial media kampaniyası: {c.name} ({c.platform})", path="/api/v1/crm/social/campaigns"
    )
    await db.commit()
    return {"id": c.id, "name": c.name}


# ---------- 4. Sales Activities & Customer Support Tickets ----------

@router.get("/activities")
async def list_activities(request: Request, record_kind: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(CrmActivity).where(CrmActivity.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(CrmActivity.company_id == req_cid)
    if record_kind:
        stmt = stmt.where(CrmActivity.record_kind == record_kind)
    rows = (await db.execute(stmt.order_by(CrmActivity.due_date.asc(), desc(CrmActivity.created_at)))).scalars().all()
    return {
        "total": len(rows),
        "activities": [
            {
                "id": r.id,
                "company_id": getattr(r, "company_id", "") or "",
                "record_kind": r.record_kind,
                "activity_type": r.activity_type,
                "subject": r.subject,
                "customer_name": r.customer_name,
                "deal_code": r.deal_code,
                "owner_name": r.owner_name,
                "due_date": r.due_date.isoformat(),
                "priority": r.priority,
                "status": r.status,
                "outcome_notes": r.outcome_notes,
            }
            for r in rows
        ],
    }


@router.post("/activities")
async def create_activity(body: ActivityCreate, request: Request, db: AsyncSession = Depends(get_db)):
    a = CrmActivity(
        tenant_id=config.default_tenant_id,
        company_id=(get_requested_company_id(request) or "").strip(),
        **body.model_dump(),
    )
    db.add(a)
    await record_crm_audit(
        db, action="CREATE_ACTIVITY", entity_type="CRM Aktivlik", entity_ref=a.customer_name, summary=f"{a.activity_type}: {a.subject} ({a.customer_name})", path="/api/v1/crm/activities"
    )
    await db.commit()
    return {"id": a.id, "subject": a.subject}


@router.patch("/activities/{activity_id}")
async def update_activity(activity_id: str, body: ActivityStatusPatch, db: AsyncSession = Depends(get_db)):
    a = (await db.execute(select(CrmActivity).where(CrmActivity.id == activity_id))).scalar_one_or_none()
    if not a:
        raise HTTPException(status_code=404, detail="Aktivlik tapılmadı.")
    a.status = body.status
    if body.outcome_notes is not None:
        a.outcome_notes = body.outcome_notes
    await db.commit()
    return {"id": a.id, "status": a.status}


@router.get("/audit-logs")
async def list_crm_audit_logs(limit: int = Query(default=100, le=500), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(select(CrmAuditLog).where(CrmAuditLog.tenant_id == config.default_tenant_id).order_by(desc(CrmAuditLog.created_at)).limit(limit))
    ).scalars().all()
    return {
        "deletion_allowed": False,
        "logs": [
            {
                "id": r.id,
                "actor_name": r.actor_name,
                "action": r.action,
                "entity_type": r.entity_type,
                "summary": r.summary,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows
        ],
    }


@router.delete("/audit-logs/{log_id}")
async def forbid_crm_audit_delete(log_id: str):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={"code": "AUDIT_LOG_IMMUTABLE", "message": "CRM audit logları silinə bilməz!"},
    )

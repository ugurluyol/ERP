from __future__ import annotations

import asyncio
import html
import re
from datetime import date, datetime, time, timedelta, timezone, tzinfo
from typing import Any, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.crypto import decrypt_secret
from app.database import AsyncSessionLocal
from app.imap_smtp import MailConnectionError, MailCredentials, send_mail_smtp
from app.models import EmailMailbox, EmailProvisionLog, EmailSchedule

BAKU_FALLBACK_TZ = timezone(timedelta(hours=4))


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def resolve_tz(tz_name: str = "Asia/Baku") -> tzinfo:
    name = (tz_name or "Asia/Baku").strip()
    try:
        return ZoneInfo(name)
    except Exception:
        if name in ("Asia/Baku", "AZT", "UTC+4"):
            return BAKU_FALLBACK_TZ
        return timezone.utc


def parse_hhmm(raw: str) -> tuple[int, int]:
    m = re.match(r"^\s*(\d{1,2}):(\d{2})\s*$", raw or "")
    if not m:
        return 9, 0
    hh = max(0, min(23, int(m.group(1))))
    mm = max(0, min(59, int(m.group(2))))
    return hh, mm


def parse_ymd(raw: str) -> Optional[date]:
    s = (raw or "").strip()
    if not s:
        return None
    try:
        return date.fromisoformat(s[:10])
    except Exception:
        return None


def compute_next_run_utc(
    *,
    schedule_type: str,
    timezone_name: str = "Asia/Baku",
    send_time: str = "09:00",
    scheduled_at: Optional[datetime] = None,
    days_of_week: Optional[list[int]] = None,
    calendar_dates: Optional[list[str]] = None,
    days_of_month: Optional[list[int]] = None,
    start_date: str = "",
    end_date: str = "",
    after_utc: Optional[datetime] = None,
    allow_past_once: bool = False,
) -> Optional[datetime]:
    """Calculates the next UTC run datetime for one-time, calendar-dates, weekly, or monthly rules."""
    ref_utc = _as_utc(after_utc) or _utcnow()
    tz = resolve_tz(timezone_name)
    hh, mm = parse_hhmm(send_time)
    st_type = (schedule_type or "once").strip().lower()

    if st_type == "once":
        target = _as_utc(scheduled_at)
        if target is None:
            return None
        if allow_past_once or target > ref_utc:
            return target
        return None

    start_d = parse_ymd(start_date)
    end_d = parse_ymd(end_date)

    if st_type == "calendar_dates":
        candidates: list[datetime] = []
        for raw_d in (calendar_dates or []):
            d = parse_ymd(str(raw_d))
            if not d:
                continue
            if start_d and d < start_d:
                continue
            if end_d and d > end_d:
                continue
            local_dt = datetime.combine(d, time(hh, mm), tzinfo=tz)
            utc_dt = local_dt.astimezone(timezone.utc)
            if utc_dt > ref_utc:
                candidates.append(utc_dt)
        return min(candidates) if candidates else None

    if st_type == "weekly":
        valid_days = {int(x) for x in (days_of_week or []) if isinstance(x, (int, str)) and str(x).isdigit() and 0 <= int(x) <= 6}
        if not valid_days:
            return None
        local_now = ref_utc.astimezone(tz)
        base_d = local_now.date()
        if start_d and start_d > base_d:
            base_d = start_d
        for offset in range(0, 370):
            cand_d = base_d + timedelta(days=offset)
            if end_d and cand_d > end_d:
                return None
            if cand_d.weekday() not in valid_days:
                continue
            cand_utc = datetime.combine(cand_d, time(hh, mm), tzinfo=tz).astimezone(timezone.utc)
            if cand_utc > ref_utc:
                return cand_utc
        return None

    if st_type == "monthly":
        valid_dom = {int(x) for x in (days_of_month or []) if isinstance(x, (int, str)) and str(x).isdigit() and 1 <= int(x) <= 31}
        if not valid_dom:
            return None
        local_now = ref_utc.astimezone(tz)
        base_d = local_now.date()
        if start_d and start_d > base_d:
            base_d = start_d
        for offset in range(0, 370):
            cand_d = base_d + timedelta(days=offset)
            if end_d and cand_d > end_d:
                return None
            if cand_d.day not in valid_dom:
                continue
            cand_utc = datetime.combine(cand_d, time(hh, mm), tzinfo=tz).astimezone(timezone.utc)
            if cand_utc > ref_utc:
                return cand_utc
        return None

    return None


def _parse_addr_list(raw: str) -> list[str]:
    return [x.strip() for x in re.split(r"[,;\n]+", raw or "") if x.strip()]


async def execute_email_schedule(db: AsyncSession, sched: EmailSchedule, *, manual: bool = False) -> dict[str, Any]:
    """Sends a scheduled/automated email via the owner's synced mailbox SMTP credentials and updates next_run_at."""
    mb = (
        await db.execute(
            select(EmailMailbox).where(EmailMailbox.email_address == sched.mailbox_email)
        )
    ).scalar_one_or_none()
    if not mb:
        sched.last_error = f"Poçt qutusu tapılmadı ({sched.mailbox_email})."
        if sched.schedule_type == "once" and not manual:
            sched.status = "failed"
            sched.next_run_at = None
        await db.commit()
        return {"sent": False, "error": sched.last_error}

    raw_pw = decrypt_secret(mb.encrypted_password)
    if not raw_pw:
        sched.last_error = "Poçt qutusu şifrəsi hələ qoşulmayıb — E-poçt bölməsindən poçt qutusunu qoşun."
        if sched.schedule_type == "once" and not manual:
            sched.status = "failed"
            sched.next_run_at = None
        await db.commit()
        return {"sent": False, "error": sched.last_error}

    to_list = _parse_addr_list(sched.to_list)
    cc_list = _parse_addr_list(sched.cc_list)
    bcc_list = _parse_addr_list(sched.bcc_list)
    if not to_list:
        sched.last_error = "Alıcı e-poçt ünvanı boşdur."
        sched.status = "failed"
        sched.next_run_at = None
        await db.commit()
        return {"sent": False, "error": sched.last_error}

    final_text = sched.body_text or ""
    final_html = sched.body_html or ""
    if mb.signature_html:
        if final_html:
            final_html = f"{final_html}<br/><br/>{mb.signature_html}"
        else:
            escaped = html.escape(final_text).replace("\n", "<br/>")
            final_html = f"<div style='font-family:Poppins,Arial,sans-serif;font-size:14px;color:#222;'>{escaped}</div><br/>{mb.signature_html}"

    creds = MailCredentials(
        email_address=mb.email_address,
        password=raw_pw,
        display_name=mb.display_name or mb.email_address,
        imap_host=mb.imap_host,
        imap_port=mb.imap_port,
        imap_ssl=mb.imap_ssl,
        smtp_host=mb.smtp_host,
        smtp_port=mb.smtp_port,
        smtp_starttls=mb.smtp_starttls,
        smtp_ssl=mb.smtp_ssl,
    )

    now = _utcnow()
    try:
        await asyncio.to_thread(
            send_mail_smtp,
            creds,
            to_list=to_list,
            subject=sched.subject,
            body_text=final_text,
            body_html=final_html,
            cc_list=cc_list,
            bcc_list=bcc_list,
        )
    except (MailConnectionError, Exception) as exc:
        err_msg = str(exc)[:400]
        sched.last_error = err_msg
        if sched.schedule_type == "once" and not manual:
            sched.status = "failed"
            sched.next_run_at = None
        elif not manual:
            # Advance recurring rule so it doesn't hot-loop every 20 seconds
            nxt = compute_next_run_utc(
                schedule_type=sched.schedule_type,
                timezone_name=sched.timezone_name,
                send_time=sched.send_time,
                scheduled_at=sched.scheduled_at,
                days_of_week=sched.days_of_week or [],
                calendar_dates=sched.calendar_dates or [],
                days_of_month=sched.days_of_month or [],
                start_date=sched.start_date,
                end_date=sched.end_date,
                after_utc=now + timedelta(seconds=60),
            )
            sched.next_run_at = nxt
            if nxt is None:
                sched.status = "completed"
        db.add(
            EmailProvisionLog(
                tenant_id=sched.tenant_id,
                action="SCHEDULED_EMAIL_FAILED",
                target_email=", ".join(to_list)[:180],
                driver="scheduler",
                success=False,
                detail=f"[{sched.schedule_type}] {sched.subject[:100]} -> {err_msg}",
            )
        )
        await db.commit()
        return {"sent": False, "error": err_msg}

    # Success!
    sched.last_run_at = now
    sched.run_count = int(sched.run_count or 0) + 1
    sched.last_error = ""

    if not manual:
        if sched.schedule_type == "once":
            sched.status = "completed"
            sched.next_run_at = None
        else:
            nxt = compute_next_run_utc(
                schedule_type=sched.schedule_type,
                timezone_name=sched.timezone_name,
                send_time=sched.send_time,
                scheduled_at=sched.scheduled_at,
                days_of_week=sched.days_of_week or [],
                calendar_dates=sched.calendar_dates or [],
                days_of_month=sched.days_of_month or [],
                start_date=sched.start_date,
                end_date=sched.end_date,
                after_utc=now + timedelta(seconds=60),
            )
            sched.next_run_at = nxt
            if nxt is None:
                sched.status = "completed"
    else:
        if sched.schedule_type == "once" and sched.status == "active":
            sched.status = "completed"
            sched.next_run_at = None

    db.add(
        EmailProvisionLog(
            tenant_id=sched.tenant_id,
            action="SCHEDULED_EMAIL_SENT",
            target_email=", ".join(to_list)[:180],
            driver="scheduler",
            success=True,
            detail=f"[{sched.schedule_type}] From {mb.email_address} | Subject: {sched.subject[:120]}",
        )
    )
    await db.commit()
    return {"sent": True, "run_count": sched.run_count, "next_run_at": sched.next_run_at.isoformat() if sched.next_run_at else None}


async def run_due_email_schedules() -> int:
    """Finds all active schedules whose next_run_at <= now and sends them."""
    now = _utcnow()
    processed = 0
    async with AsyncSessionLocal() as db:
        due_rows = (
            await db.execute(
                select(EmailSchedule)
                .where(
                    EmailSchedule.status == "active",
                    EmailSchedule.next_run_at.is_not(None),
                    EmailSchedule.next_run_at <= now,
                )
                .order_by(EmailSchedule.next_run_at)
                .limit(20)
            )
        ).scalars().all()
        for sched in due_rows:
            await execute_email_schedule(db, sched, manual=False)
            processed += 1
    return processed


async def email_scheduler_loop(stop_event: asyncio.Event, interval_seconds: int = 20) -> None:
    """Background worker loop running inside 08-email lifespan."""
    while not stop_event.is_set():
        try:
            await run_due_email_schedules()
        except Exception:
            pass
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval_seconds)
        except asyncio.TimeoutError:
            continue

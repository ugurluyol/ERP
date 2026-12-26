from __future__ import annotations

import asyncio
import logging
import re
import secrets
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

import httpx
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import AsyncSessionLocal, engine, get_db, init_db
from app.models import TelegramDriver, TelegramLinkToken, TelegramMessage, TelegramProcessedUpdate
from app.telegram_api import tg_client
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import _verify_token_identity, attach_service_license_guard

logger = logging.getLogger("uyol.telegram")

_bot_runtime: dict[str, Any] = {
    "mode": config.telegram_mode,
    "bot_username_live": "",
    "polling_active": False,
    "last_poll_ok_at": "",
    "last_poll_error": "",
    "updates_processed": 0,
    "last_update_at": "",
}

TELEGRAM_ENTITY_TABLES = {
    "telegram_drivers": "telegram_drivers",
    "telegram_messages": "telegram_messages",
}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime | None) -> datetime:
    if dt is None:
        return _utcnow()
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _norm_phone(raw: str) -> str:
    digits = re.sub(r"\D+", "", raw or "")
    return digits[-9:] if len(digits) >= 9 else digits


def _bot_username() -> str:
    live = str(_bot_runtime.get("bot_username_live") or "").lstrip("@").strip()
    if live:
        return live
    return (config.telegram_bot_username or "uyol_logistics_chat_bot").lstrip("@").strip()


def _serialize_driver(d: TelegramDriver) -> dict[str, Any]:
    return {
        "id": d.id,
        "tenant_id": d.tenant_id,
        "full_name": d.full_name,
        "phone": d.phone,
        "truck_plate": d.truck_plate,
        "chat_id": d.chat_id,
        "telegram_username": d.telegram_username,
        "language": d.language,
        "status": d.status,
        "unread_count": int(d.unread_count or 0),
        "assigned_to_name": d.assigned_to_name,
        "last_message_preview": d.last_message_preview,
        "last_message_at": d.last_message_at.isoformat() if d.last_message_at else "",
        "linked_at": d.linked_at.isoformat() if d.linked_at else "",
        "created_at": d.created_at.isoformat() if d.created_at else "",
    }


def _serialize_message(m: TelegramMessage) -> dict[str, Any]:
    return {
        "id": m.id,
        "tenant_id": m.tenant_id,
        "driver_id": m.driver_id,
        "direction": m.direction,
        "sender_name": m.sender_name,
        "sender_role": m.sender_role,
        "message_type": m.message_type,
        "body": m.body,
        "document_id": m.document_id,
        "document_name": m.document_name,
        "document_mime": m.document_mime,
        "document_url": m.document_url,
        "document_preview_url": m.document_preview_url,
        "voice_duration_sec": int(m.voice_duration_sec or 0),
        "location_lat": m.location_lat,
        "location_lng": m.location_lng,
        "forwarded_to": m.forwarded_to_json or [],
        "linked_tables": m.linked_tables_json or [],
        "delivery_status": m.delivery_status,
        "delivery_error": m.delivery_error,
        "created_at": m.created_at.isoformat() if m.created_at else "",
    }


async def _resolve_actor(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    if (
        config.internal_sync_secret
        and x_internal_sync_secret
        and secrets.compare_digest(x_internal_sync_secret.strip(), config.internal_sync_secret)
    ):
        return {
            "authenticated": True,
            "internal": True,
            "tenant_id": (x_tenant_id or "").strip() or config.default_tenant_id,
            "actor_name": "Sistem",
            "actor_email": "",
            "actor_role": "system",
            "is_owner_or_super": True,
            "permissions": set(),
        }

    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization[7:].strip()
        if raw_token:
            ident = await _verify_token_identity(raw_token)
            if ident:
                return {
                    "authenticated": True,
                    "internal": False,
                    "tenant_id": str(ident.get("tenant_id") or config.default_tenant_id),
                    "actor_name": str(ident.get("full_name") or ident.get("email") or "Ofis"),
                    "actor_email": str(ident.get("email") or ""),
                    "actor_role": str(ident.get("role_code") or "user"),
                    "is_owner_or_super": bool(ident.get("is_owner_or_super", False)),
                    "permissions": set(ident.get("action_permissions") or []),
                }
            raise HTTPException(status_code=401, detail="Etibarsız və ya vaxtı bitmiş sessiya tokeni.")

    if config.app_env.lower() == "prod":
        raise HTTPException(status_code=401, detail="Telegram çatına giriş üçün login olun.")

    return {
        "authenticated": False,
        "internal": False,
        "tenant_id": (x_tenant_id or "").strip() or config.default_tenant_id,
        "actor_name": "Ofis Meneceri",
        "actor_email": "",
        "actor_role": "owner",
        "is_owner_or_super": True,
        "permissions": set(),
    }


def _require_perm(actor: dict[str, Any], perm_key: str, detail: str) -> None:
    if actor.get("internal") or actor.get("is_owner_or_super") or not actor.get("authenticated"):
        return
    if perm_key not in (actor.get("permissions") or set()):
        raise HTTPException(status_code=403, detail=detail)


async def _upload_to_documents_service(
    *,
    tenant_id: str,
    file_bytes: bytes,
    filename: str,
    content_type: str,
    category: str,
    source_ref: str,
    description: str,
    uploaded_by_name: str,
) -> dict[str, Any]:
    """Forwards incoming/outgoing media & documents straight into the dedicated 12-documents vault."""
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            r = await client.post(
                f"{config.documents_service_url.rstrip('/')}/api/v1/documents/upload",
                headers={
                    "X-Internal-Sync-Secret": config.internal_sync_secret,
                    "X-Tenant-Id": tenant_id,
                },
                files={"file": (filename, file_bytes, content_type)},
                data={
                    "category": category,
                    "source": "telegram",
                    "source_ref": source_ref,
                    "description": description,
                    "uploaded_by_name": uploaded_by_name,
                    "tenant_id_form": tenant_id,
                },
            )
            if r.status_code < 300:
                return r.json()
    except Exception:
        pass
    return {}


async def _issue_invite_link(
    db: AsyncSession, driver: TelegramDriver, created_by_name: str
) -> dict[str, Any]:
    code = secrets.token_urlsafe(18)
    expires = _utcnow() + timedelta(days=7)
    tok = TelegramLinkToken(
        code=code,
        tenant_id=driver.tenant_id,
        driver_id=driver.id,
        expires_at=expires,
        created_by_name=created_by_name[:140],
    )
    db.add(tok)
    await db.flush()
    bot_user = _bot_username()
    return {
        "code": code,
        "invite_url": f"https://t.me/{bot_user}?start={code}",
        "bot_username": bot_user,
        "expires_at": expires.isoformat(),
    }


async def _drain_telegram_updates_once() -> tuple[int, str]:
    """Immediately pulls and processes any queued updates via getUpdates."""
    updates, err = await tg_client.get_updates(limit=50, timeout=0)
    if err:
        return 0, err
    count = 0
    max_uid = 0
    if updates:
        async with AsyncSessionLocal() as db:
            for upd in updates:
                if isinstance(upd.get("update_id"), int):
                    max_uid = max(max_uid, upd["update_id"])
                try:
                    await _process_telegram_update(db, upd)
                    count += 1
                    _bot_runtime["updates_processed"] = int(_bot_runtime.get("updates_processed") or 0) + 1
                    _bot_runtime["last_update_at"] = _utcnow().isoformat()
                except Exception as exc:
                    logger.exception("Failed processing Telegram update %s: %s", upd.get("update_id"), exc)
        if max_uid:
            await tg_client.get_updates(offset=max_uid + 1, limit=1, timeout=0)
    return count, ""


async def _telegram_polling_loop(stop_event: asyncio.Event) -> None:
    """
    Continuous outbound Telegram Bot API long-polling loop.
    Works 100% reliably behind Cloudflare, Caddy, NAT, or any firewall without needing inbound webhook reachability.
    """
    _bot_runtime["polling_active"] = True
    _bot_runtime["last_poll_error"] = ""
    offset: Optional[int] = None

    # Clear any old webhook while PRESERVING pending updates (drop_pending_updates=False)
    try:
        del_res = await tg_client.delete_webhook(drop_pending_updates=False)
        logger.info("Telegram polling init deleteWebhook result: %s", del_res)
    except Exception as exc:
        logger.warning("Telegram deleteWebhook warning: %s", exc)

    while not stop_event.is_set():
        try:
            updates, err = await tg_client.get_updates(offset=offset, limit=50, timeout=25)
            if err:
                _bot_runtime["last_poll_error"] = err
                logger.warning("Telegram getUpdates error: %s", err)
                # If a webhook somehow got re-set externally, remove it without dropping pending updates
                if "webhook" in err.lower():
                    await tg_client.delete_webhook(drop_pending_updates=False)
                await asyncio.sleep(3)
                continue

            _bot_runtime["last_poll_ok_at"] = _utcnow().isoformat()
            _bot_runtime["last_poll_error"] = ""

            if updates:
                async with AsyncSessionLocal() as db:
                    for upd in updates:
                        uid = upd.get("update_id")
                        if isinstance(uid, int):
                            offset = uid + 1
                        try:
                            res = await _process_telegram_update(db, upd)
                            _bot_runtime["updates_processed"] = int(_bot_runtime.get("updates_processed") or 0) + 1
                            _bot_runtime["last_update_at"] = _utcnow().isoformat()
                            logger.info("Processed Telegram update %s -> %s", uid, res)
                        except Exception as exc:
                            logger.exception("Error processing Telegram update %s: %s", uid, exc)
                            await db.rollback()
        except asyncio.CancelledError:
            break
        except Exception as exc:
            _bot_runtime["last_poll_error"] = str(exc)[:240]
            logger.exception("Unexpected error in Telegram polling loop: %s", exc)
            await asyncio.sleep(3)

    _bot_runtime["polling_active"] = False


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await init_dynamic_columns_schema(engine)
    stop_evt = asyncio.Event()
    poll_task: Optional[asyncio.Task] = None

    if tg_client.configured:
        try:
            me = await tg_client.get_me()
            if me.get("username"):
                _bot_runtime["bot_username_live"] = str(me["username"]).lstrip("@").strip()
                logger.info("Telegram bot authenticated as @%s (mode=%s)", _bot_runtime["bot_username_live"], config.telegram_mode)
            else:
                _bot_runtime["last_poll_error"] = str(me.get("error") or "getMe failed")
                logger.error("Telegram getMe failed: %s", me)
        except Exception as exc:
            _bot_runtime["last_poll_error"] = str(exc)[:240]
            logger.exception("Telegram getMe exception: %s", exc)

        if config.telegram_mode == "webhook" and (config.public_base_url or "").startswith("https://"):
            _bot_runtime["mode"] = "webhook"
            try:
                await tg_client.delete_webhook(drop_pending_updates=False)
                drained, _ = await _drain_telegram_updates_once()
                target_url = f"{config.public_base_url.rstrip('/')}/svc/telegram/api/v1/telegram/webhook"
                wh_res = await tg_client.set_webhook(target_url, secret_token=config.telegram_webhook_secret)
                logger.info("Telegram webhook registered (drained=%s): %s", drained, wh_res)
            except Exception as exc:
                _bot_runtime["last_poll_error"] = str(exc)[:240]
                logger.exception("Telegram webhook startup failed: %s", exc)
        else:
            _bot_runtime["mode"] = "polling"
            poll_task = asyncio.create_task(_telegram_polling_loop(stop_evt))

    try:
        yield
    finally:
        stop_evt.set()
        if poll_task is not None:
            poll_task.cancel()
            try:
                await poll_task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "UYOL ERP — Servis 13: Telegram Sürücü Çatı (Müstəqil Mikroservis). "
        "Ümumi UYOL Telegram botu ilə sürücülərlə iki-tərəfli mətn/səs/sənəd yazışması, "
        "faylların 12-documents bazasına avtomatik ötürülməsi və ERP Komanda Çatına yönləndirmə."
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
    "telegram",
    exempt_prefixes=("/api/v1/telegram/webhook",),
)
app.include_router(
    create_dynamic_columns_router(
        service_name="13-telegram",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=TELEGRAM_ENTITY_TABLES,
    )
)


# ---------- Schemas ----------
class DriverCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    phone: str = Field(default="", max_length=40)
    truck_plate: str = Field(default="", max_length=40)
    language: str = Field(default="az", max_length=8)
    assigned_to_name: str = Field(default="", max_length=140)


class SendTextMessageRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=4000)


class ForwardMessageRequest(BaseModel):
    room_id: str = Field(default="", max_length=80)
    target_employee_name: str = Field(default="", max_length=140)
    note: str = Field(default="", max_length=600)


class LinkMessageToTableRequest(BaseModel):
    table_id: str = Field(..., min_length=1, max_length=64)
    row_id: str = Field(..., min_length=1, max_length=120)
    label: str = Field(default="", max_length=180)


# ---------- Health & Bot Status ----------
@app.get("/health", tags=["Health"])
async def health():
    return {
        "service": "13-telegram",
        "status": "ok",
        "port": config.port,
        "bot_configured": tg_client.configured,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }


@app.get("/api/v1/telegram/status", tags=["Telegram: Status"])
async def get_telegram_status(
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
    eff_tid = actor["tenant_id"]
    drivers = (
        await db.execute(select(TelegramDriver).where(TelegramDriver.tenant_id == eff_tid))
    ).scalars().all()
    bot_info = await tg_client.get_me() if tg_client.configured else {"username": _bot_username()}
    if bot_info.get("username"):
        _bot_runtime["bot_username_live"] = str(bot_info["username"]).lstrip("@").strip()
    wh_info_raw = await tg_client.get_webhook_info() if (tg_client.configured and config.telegram_mode == "webhook") else {}
    wh_res = wh_info_raw.get("result") or {}
    webhook_url = f"{config.public_base_url.rstrip('/')}/svc/telegram/api/v1/telegram/webhook"
    actual_url = str(wh_res.get("url") or "")
    mode = _bot_runtime.get("mode") or config.telegram_mode
    live_ok = (
        bool(_bot_runtime.get("polling_active") and not _bot_runtime.get("last_poll_error"))
        if mode == "polling"
        else bool(actual_url and actual_url == webhook_url and not wh_res.get("last_error_message"))
    )
    return {
        "bot_configured": tg_client.configured,
        "bot_username": bot_info.get("username") or _bot_username(),
        "mode": mode,
        "connection_active": live_ok,
        "polling_active": bool(_bot_runtime.get("polling_active")),
        "last_poll_ok_at": _bot_runtime.get("last_poll_ok_at") or "",
        "last_poll_error": _bot_runtime.get("last_poll_error") or "",
        "updates_processed": int(_bot_runtime.get("updates_processed") or 0),
        "last_update_at": _bot_runtime.get("last_update_at") or "",
        "webhook_url": webhook_url,
        "webhook_actual_url": actual_url,
        "webhook_active": bool(live_ok if mode == "polling" else (actual_url and actual_url == webhook_url)),
        "webhook_last_error": str(wh_res.get("last_error_message") or _bot_runtime.get("last_poll_error") or ""),
        "pending_update_count": int(wh_res.get("pending_update_count") or 0),
        "webhook_secret_set": bool(config.telegram_webhook_secret),
        "total_drivers": len(drivers),
        "linked_drivers": sum(1 for d in drivers if d.status == "linked"),
        "unread_total": sum(int(d.unread_count or 0) for d in drivers),
    }


@app.post("/api/v1/telegram/sync", tags=["Telegram: Status"])
async def sync_telegram_now(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
):
    """Manually syncs Telegram bot connection & drains any pending updates immediately."""
    await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    if not tg_client.configured:
        raise HTTPException(status_code=400, detail="TELEGRAM_BOT_TOKEN server .env.prod faylında təyin edilməyib.")
    me = await tg_client.get_me()
    if not me.get("ok"):
        raise HTTPException(status_code=502, detail=f"Telegram Bot API xətası: {me.get('error')}")
    if me.get("username"):
        _bot_runtime["bot_username_live"] = str(me["username"]).lstrip("@").strip()

    if (_bot_runtime.get("mode") or config.telegram_mode) == "polling":
        await tg_client.delete_webhook(drop_pending_updates=False)
        imported, err = await _drain_telegram_updates_once()
        return {
            "ok": not bool(err),
            "mode": "polling",
            "bot_username": _bot_username(),
            "imported_updates": imported,
            "error": err,
        }

    # Webhook mode: drain pending updates & re-register webhook with current secret
    await tg_client.delete_webhook(drop_pending_updates=False)
    imported, _ = await _drain_telegram_updates_once()
    webhook_url = f"{config.public_base_url.rstrip('/')}/svc/telegram/api/v1/telegram/webhook"
    res = await tg_client.set_webhook(webhook_url, secret_token=config.telegram_webhook_secret)
    return {
        "ok": bool(res.get("ok")),
        "mode": "webhook",
        "bot_username": _bot_username(),
        "imported_updates": imported,
        "webhook_url": webhook_url,
        "telegram_response": res,
    }


@app.post("/api/v1/telegram/webhook/register", tags=["Telegram: Status"])
async def register_telegram_webhook(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
):
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    _require_perm(actor, "telegram.bot.settings", "Bot ayarları üçün «telegram.bot.settings» icazəsi tələb olunur.")
    if (_bot_runtime.get("mode") or config.telegram_mode) == "polling":
        await tg_client.delete_webhook(drop_pending_updates=False)
        imported, err = await _drain_telegram_updates_once()
        return {
            "mode": "polling",
            "imported_updates": imported,
            "telegram_response": {"ok": not bool(err), "description": err or "Canlı polling aktivdir"},
        }
    await tg_client.delete_webhook(drop_pending_updates=False)
    imported, _ = await _drain_telegram_updates_once()
    webhook_url = f"{config.public_base_url.rstrip('/')}/svc/telegram/api/v1/telegram/webhook"
    res = await tg_client.set_webhook(webhook_url, secret_token=config.telegram_webhook_secret)
    return {"mode": "webhook", "webhook_url": webhook_url, "imported_updates": imported, "telegram_response": res}


# ---------- Public Telegram Webhook ----------
async def _link_driver_to_chat(
    db: AsyncSession,
    driver: TelegramDriver,
    chat_id: str,
    tg_username: str,
    tok: Optional[TelegramLinkToken] = None,
) -> None:
    """Unlinks any previous driver bound to this Telegram chat_id and links the target driver cleanly."""
    old_drivers = (
        await db.execute(
            select(TelegramDriver).where(
                TelegramDriver.chat_id == chat_id,
                TelegramDriver.id != driver.id,
            )
        )
    ).scalars().all()
    for od in old_drivers:
        od.chat_id = ""
        od.status = "disconnected"

    driver.chat_id = chat_id
    if tg_username:
        driver.telegram_username = tg_username
    driver.status = "linked"
    driver.linked_at = _utcnow()
    if tok is not None:
        tok.pending_chat_id = chat_id
        tok.used_at = _utcnow()


async def _process_telegram_update(db: AsyncSession, update: dict[str, Any]) -> dict[str, Any]:
    update_id = update.get("update_id")
    if isinstance(update_id, int):
        dup = (
            await db.execute(
                select(TelegramProcessedUpdate.update_id).where(TelegramProcessedUpdate.update_id == update_id)
            )
        ).first()
        if dup:
            return {"ok": True, "duplicate": True}
        db.add(TelegramProcessedUpdate(update_id=update_id))
        await db.flush()

    msg = update.get("message") or update.get("edited_message")
    if not isinstance(msg, dict):
        await db.commit()
        return {"ok": True}

    chat_obj = msg.get("chat") or {}
    from_obj = msg.get("from") or {}
    chat_id = str(chat_obj.get("id") or "").strip()
    tg_username = str(from_obj.get("username") or "").strip()
    tg_msg_id = str(msg.get("message_id") or "")
    text_body = str(msg.get("text") or msg.get("caption") or "").strip()

    if not chat_id:
        await db.commit()
        return {"ok": True}

    # 1. Handle `/start <one_time_code>` onboarding -> INSTANT RELIABLE LINKING
    if text_body.startswith("/start"):
        parts = text_body.split(maxsplit=1)
        code = parts[1].strip() if len(parts) > 1 else ""
        if not code:
            # Check if this chat_id is already linked
            existing = (
                await db.execute(
                    select(TelegramDriver).where(TelegramDriver.chat_id == chat_id, TelegramDriver.status == "linked")
                )
            ).scalars().first()
            if existing:
                await tg_client.send_message(
                    chat_id,
                    f"Salam, {existing.full_name}! Siz artıq UYOL Logistics çatına qoşulmusunuz. Mesaj, səs və sənədlərinizi bura göndərə bilərsiniz.",
                )
                await db.commit()
                return {"ok": True, "event": "already_linked"}
            await tg_client.send_message(
                chat_id,
                "Salam! UYOL Logistics Sürücü Çatına qoşulmaq üçün şirkətinizin ofisindən aldığınız birdəfəlik qoşulma linkinə klikləyin.",
            )
            await db.commit()
            return {"ok": True, "event": "start_no_code"}

        tok = (await db.execute(select(TelegramLinkToken).where(TelegramLinkToken.code == code))).scalar_one_or_none()
        if not tok or _as_utc(tok.expires_at) < _utcnow():
            await tg_client.send_message(
                chat_id,
                "Bu qoşulma linkinin vaxtı bitib və ya etibarsızdır. Zəhmət olmasa ofisdən yeni link istəyin.",
            )
            await db.commit()
            return {"ok": True, "event": "invalid_or_expired_token"}

        # Allow the same chat_id to re-tap their own invite link safely; block other people if already used
        if tok.used_at is not None and tok.pending_chat_id and tok.pending_chat_id != chat_id:
            await tg_client.send_message(
                chat_id,
                "Bu qoşulma linki artıq başqa hesabda istifadə olunub. Zəhmət olmasa ofisdən yeni link istəyin.",
            )
            await db.commit()
            return {"ok": True, "event": "invalid_or_expired_token"}

        driver = (await db.execute(select(TelegramDriver).where(TelegramDriver.id == tok.driver_id))).scalar_one_or_none()
        if not driver:
            await db.commit()
            return {"ok": True}

        await _link_driver_to_chat(db, driver, chat_id, tg_username, tok)
        await db.commit()
        await tg_client.send_message(
            chat_id,
            f"Salam, {driver.full_name}! UYOL Logistics çatına uğurla qoşuldunuz. Mesaj, səs və sənədlərinizi birbaşa bura göndərə bilərsiniz.",
            reply_markup={"remove_keyboard": True},
        )
        return {"ok": True, "event": "linked_instant", "driver_id": driver.id}

    # 2. Handle contact card share (saves phone number & completes any legacy pending_phone token)
    contact = msg.get("contact")
    if isinstance(contact, dict):
        incoming_phone = str(contact.get("phone_number") or "").strip()
        tok = (
            await db.execute(
                select(TelegramLinkToken)
                .where(
                    TelegramLinkToken.pending_chat_id == chat_id,
                    TelegramLinkToken.used_at.is_(None),
                )
                .order_by(desc(TelegramLinkToken.created_at))
            )
        ).scalars().first()
        if tok and _as_utc(tok.expires_at) >= _utcnow():
            driver = (
                await db.execute(select(TelegramDriver).where(TelegramDriver.id == tok.driver_id))
            ).scalar_one_or_none()
            if driver:
                if incoming_phone and not driver.phone.strip():
                    driver.phone = incoming_phone
                await _link_driver_to_chat(db, driver, chat_id, tg_username, tok)
                await db.commit()
                await tg_client.send_message(
                    chat_id,
                    f"Salam, {driver.full_name}! Nömrəniz təsdiqləndi və UYOL Logistics çatına qoşuldunuz. Yazışma, səsli mesaj və sənədlərinizi bura göndərə bilərsiniz.",
                    reply_markup={"remove_keyboard": True},
                )
                return {"ok": True, "event": "linked_phone_verified", "driver_id": driver.id}

        # Update phone on already-linked driver if contact was shared
        linked_drv = (
            await db.execute(
                select(TelegramDriver).where(TelegramDriver.chat_id == chat_id, TelegramDriver.status == "linked")
            )
        ).scalars().first()
        if linked_drv and incoming_phone:
            linked_drv.phone = incoming_phone
            await db.commit()
            return {"ok": True, "event": "phone_updated", "driver_id": linked_drv.id}

    # 3. Normal incoming message from a linked driver -> route to their company's ERP Chat
    driver = (
        await db.execute(
            select(TelegramDriver).where(
                TelegramDriver.chat_id == chat_id,
                TelegramDriver.status == "linked",
            )
        )
    ).scalars().first()

    # Auto-heal legacy `pending_phone` drivers who already clicked `/start <code>` earlier
    if not driver:
        pending_tok = (
            await db.execute(
                select(TelegramLinkToken)
                .where(
                    TelegramLinkToken.pending_chat_id == chat_id,
                    TelegramLinkToken.used_at.is_(None),
                )
                .order_by(desc(TelegramLinkToken.created_at))
            )
        ).scalars().first()
        if pending_tok and _as_utc(pending_tok.expires_at) >= _utcnow():
            cand = (
                await db.execute(select(TelegramDriver).where(TelegramDriver.id == pending_tok.driver_id))
            ).scalar_one_or_none()
            if cand:
                await _link_driver_to_chat(db, cand, chat_id, tg_username, pending_tok)
                driver = cand

    if not driver:
        await tg_client.send_message(
            chat_id,
            "Sizin hesabınız hələ heç bir şirkətə qoşulmayıb. Zəhmət olmasa ofisdən Telegram qoşulma linki istəyin.",
        )
        await db.commit()
        return {"ok": True, "event": "unlinked_sender"}

    m_type = "text"
    doc_id = ""
    doc_name = ""
    doc_mime = ""
    doc_url = ""
    doc_prev_url = ""
    voice_dur = 0
    lat = None
    lng = None
    file_id = ""
    orig_fname = ""
    guessed_mime = "application/octet-stream"
    vault_cat = "general"

    if isinstance(msg.get("voice"), dict):
        m_type = "voice"
        v = msg["voice"]
        file_id = str(v.get("file_id") or "")
        voice_dur = int(v.get("duration") or 0)
        orig_fname = f"voice_{tg_msg_id or 'msg'}.ogg"
        guessed_mime = str(v.get("mime_type") or "audio/ogg")
        vault_cat = "voice"
    elif isinstance(msg.get("audio"), dict):
        m_type = "audio"
        a = msg["audio"]
        file_id = str(a.get("file_id") or "")
        voice_dur = int(a.get("duration") or 0)
        orig_fname = str(a.get("file_name") or f"audio_{tg_msg_id or 'msg'}.mp3")
        guessed_mime = str(a.get("mime_type") or "audio/mpeg")
        vault_cat = "voice"
    elif isinstance(msg.get("photo"), list) and len(msg["photo"]) > 0:
        m_type = "photo"
        best = msg["photo"][-1]
        file_id = str(best.get("file_id") or "")
        orig_fname = f"photo_{tg_msg_id or 'img'}.jpg"
        guessed_mime = "image/jpeg"
        vault_cat = "photo"
    elif isinstance(msg.get("document"), dict):
        m_type = "document"
        d_obj = msg["document"]
        file_id = str(d_obj.get("file_id") or "")
        orig_fname = str(d_obj.get("file_name") or f"document_{tg_msg_id or 'file'}")
        guessed_mime = str(d_obj.get("mime_type") or "application/octet-stream")
        vault_cat = "general"
    elif isinstance(msg.get("location"), dict):
        m_type = "location"
        loc = msg["location"]
        lat = float(loc.get("latitude") or 0)
        lng = float(loc.get("longitude") or 0)
        if not text_body:
            text_body = f"📍 Yer göndərildi: {lat:.5f}, {lng:.5f}"

    # Download Telegram media & store directly in 12-documents vault
    if file_id:
        f_bytes: Optional[bytes] = None
        f_err = ""
        if msg.get("_mock_file_bytes_b64"):
            import base64

            f_bytes = base64.b64decode(msg["_mock_file_bytes_b64"])
        else:
            f_bytes, dl_name, f_err = await tg_client.download_file(file_id)
            if dl_name and not orig_fname:
                orig_fname = dl_name

        if f_err == "FILE_TOO_LARGE":
            await tg_client.send_message(chat_id, "Fayl 20 MB-dan böyükdür. Zəhmət olmasa şəkil kimi və ya kiçildib göndərin.")
            await db.commit()
            return {"ok": True, "event": "file_too_large"}

        if f_bytes:
            vaulted = await _upload_to_documents_service(
                tenant_id=driver.tenant_id,
                file_bytes=f_bytes,
                filename=orig_fname,
                content_type=guessed_mime,
                category=vault_cat,
                source_ref=f"Telegram · {driver.full_name}",
                description=text_body or f"Telegram ({m_type}) — {driver.full_name}",
                uploaded_by_name=driver.full_name,
            )
            doc_id = str(vaulted.get("id") or "")
            doc_name = str(vaulted.get("filename") or orig_fname)
            doc_mime = str(vaulted.get("content_type") or guessed_mime)
            doc_url = str(vaulted.get("download_url") or "")
            doc_prev_url = str(vaulted.get("preview_url") or "")
        else:
            doc_name = orig_fname
            doc_mime = guessed_mime

    preview = text_body or (
        f"🎤 Səsli mesaj ({voice_dur} san)"
        if m_type in ("voice", "audio")
        else f"📷 Şəkil: {doc_name}"
        if m_type == "photo"
        else f"📎 Sənəd: {doc_name}"
        if m_type == "document"
        else "Mesaj"
    )
    now = _utcnow()
    rec = TelegramMessage(
        tenant_id=driver.tenant_id,
        driver_id=driver.id,
        direction="in",
        sender_name=driver.full_name,
        sender_role="Sürücü (Telegram)",
        message_type=m_type,
        body=text_body,
        document_id=doc_id,
        document_name=doc_name,
        document_mime=doc_mime,
        document_url=doc_url,
        document_preview_url=doc_prev_url,
        voice_duration_sec=voice_dur,
        location_lat=lat,
        location_lng=lng,
        telegram_message_id=tg_msg_id,
        telegram_update_id=str(update_id or ""),
        delivery_status="received",
        created_at=now,
    )
    db.add(rec)
    driver.unread_count = int(driver.unread_count or 0) + 1
    driver.last_message_preview = preview[:235]
    driver.last_message_at = now
    await db.commit()
    await db.refresh(rec)
    return {"ok": True, "message_id": rec.id, "document_id": doc_id}


@app.post("/api/v1/telegram/webhook", tags=["Telegram: Webhook"])
async def telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Receives live Telegram updates (driver onboarding /start, contact share, text, voice, photos, docs)."""
    if config.telegram_webhook_secret:
        if not x_telegram_bot_api_secret_token or not secrets.compare_digest(
            x_telegram_bot_api_secret_token.strip(), config.telegram_webhook_secret.strip()
        ):
            raise HTTPException(status_code=403, detail="Invalid Telegram webhook secret token.")

    try:
        update = await request.json()
    except Exception:
        return {"ok": True}

    return await _process_telegram_update(db, update)


# ---------- Drivers & Linking ----------
@app.get("/api/v1/telegram/drivers", tags=["Telegram: Drivers"])
async def list_drivers(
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
    _require_perm(actor, "telegram.chat.view", "Telegram sürücü çatına baxmaq üçün «telegram.chat.view» icazəsi tələb olunur.")
    rows = (
        await db.execute(
            select(TelegramDriver)
            .where(TelegramDriver.tenant_id == actor["tenant_id"])
            .order_by(desc(TelegramDriver.last_message_at), desc(TelegramDriver.created_at))
        )
    ).scalars().all()
    return {"total": len(rows), "drivers": [_serialize_driver(d) for d in rows]}


@app.post("/api/v1/telegram/drivers", status_code=201, tags=["Telegram: Drivers"])
async def create_driver_with_invite(
    body: DriverCreateRequest,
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
    _require_perm(actor, "telegram.drivers.link", "Sürücü əlavə etmək və qoşulma linki yaratmaq üçün «telegram.drivers.link» icazəsi tələb olunur.")

    d = TelegramDriver(
        tenant_id=actor["tenant_id"],
        full_name=body.full_name.strip(),
        phone=body.phone.strip(),
        truck_plate=body.truck_plate.strip().upper(),
        language="ru" if body.language.lower() == "ru" else "az",
        assigned_to_name=(body.assigned_to_name.strip() or actor["actor_name"])[:140],
        status="unlinked",
    )
    db.add(d)
    await db.flush()
    invite = await _issue_invite_link(db, d, actor["actor_name"])
    await db.commit()
    await db.refresh(d)
    return {"driver": _serialize_driver(d), "invite": invite}


@app.post("/api/v1/telegram/drivers/{driver_id}/invite-link", tags=["Telegram: Drivers"])
async def generate_driver_invite_link(
    driver_id: str,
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
    _require_perm(actor, "telegram.drivers.link", "Qoşulma linki yaratmaq üçün «telegram.drivers.link» icazəsi tələb olunur.")
    d = (
        await db.execute(
            select(TelegramDriver).where(TelegramDriver.id == driver_id, TelegramDriver.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı.")
    invite = await _issue_invite_link(db, d, actor["actor_name"])
    await db.commit()
    return {"driver": _serialize_driver(d), "invite": invite}


@app.post("/api/v1/telegram/drivers/{driver_id}/disconnect", tags=["Telegram: Drivers"])
async def disconnect_driver(
    driver_id: str,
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
    _require_perm(actor, "telegram.drivers.link", "Sürücünü botdan ayırmaq üçün «telegram.drivers.link» icazəsi tələb olunur.")
    d = (
        await db.execute(
            select(TelegramDriver).where(TelegramDriver.id == driver_id, TelegramDriver.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı.")
    old_chat = d.chat_id
    d.chat_id = ""
    d.status = "disconnected"
    await db.commit()
    if old_chat:
        await tg_client.send_message(old_chat, "Şirkətinizlə Telegram bot əlaqəsi dayandırıldı.")
    return {"disconnected": True, "driver": _serialize_driver(d)}


# ---------- Two-Way Chat Messages ----------
@app.get("/api/v1/telegram/drivers/{driver_id}/messages", tags=["Telegram: Chat"])
async def list_driver_messages(
    driver_id: str,
    request: Request,
    limit: int = Query(default=120, ge=1, le=500),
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
    _require_perm(actor, "telegram.chat.view", "Mesajları oxumaq üçün «telegram.chat.view» icazəsi tələb olunur.")
    d = (
        await db.execute(
            select(TelegramDriver).where(TelegramDriver.id == driver_id, TelegramDriver.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı.")

    if d.unread_count:
        d.unread_count = 0
        await db.commit()

    rows = (
        await db.execute(
            select(TelegramMessage)
            .where(TelegramMessage.tenant_id == actor["tenant_id"], TelegramMessage.driver_id == d.id)
            .order_by(TelegramMessage.created_at.asc())
            .limit(limit)
        )
    ).scalars().all()
    return {"driver": _serialize_driver(d), "messages": [_serialize_message(m) for m in rows]}


@app.post("/api/v1/telegram/drivers/{driver_id}/messages/text", status_code=201, tags=["Telegram: Chat"])
async def send_text_to_driver(
    driver_id: str,
    body: SendTextMessageRequest,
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
    _require_perm(actor, "telegram.chat.reply", "Sürücüyə mesaj yazmaq üçün «telegram.chat.reply» icazəsi tələb olunur.")
    d = (
        await db.execute(
            select(TelegramDriver).where(TelegramDriver.id == driver_id, TelegramDriver.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı.")
    if d.status != "linked" or not d.chat_id:
        raise HTTPException(status_code=400, detail="Sürücü hələ Telegram botuna qoşulmayıb.")

    tg_res = await tg_client.send_message(d.chat_id, body.body.strip())
    if tg_res.get("blocked"):
        d.status = "blocked"
    now = _utcnow()
    rec = TelegramMessage(
        tenant_id=actor["tenant_id"],
        driver_id=d.id,
        direction="out",
        sender_name=actor["actor_name"],
        sender_role=actor["actor_role"],
        message_type="text",
        body=body.body.strip(),
        telegram_message_id=str(tg_res.get("message_id") or ""),
        delivery_status="simulated" if tg_res.get("simulated") else ("sent" if tg_res.get("ok") else "failed"),
        delivery_error=str(tg_res.get("error") or "")[:275],
        created_at=now,
    )
    db.add(rec)
    d.last_message_preview = body.body.strip()[:235]
    d.last_message_at = now
    await db.commit()
    await db.refresh(rec)
    return _serialize_message(rec)


@app.post("/api/v1/telegram/drivers/{driver_id}/messages/voice", status_code=201, tags=["Telegram: Chat"])
async def send_voice_to_driver(
    driver_id: str,
    request: Request,
    file: UploadFile = File(...),
    duration_sec: int = Form(default=0),
    caption: str = Form(default=""),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Receives recorded voice audio from ERP Chat, archives it in 12-documents, and sends to driver on Telegram."""
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    _require_perm(actor, "telegram.chat.voice", "Sürücüyə səsli mesaj göndərmək üçün «telegram.chat.voice» icazəsi tələb olunur.")
    d = (
        await db.execute(
            select(TelegramDriver).where(TelegramDriver.id == driver_id, TelegramDriver.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı.")
    if d.status != "linked" or not d.chat_id:
        raise HTTPException(status_code=400, detail="Sürücü hələ Telegram botuna qoşulmayıb.")

    raw_audio = await file.read()
    if not raw_audio:
        raise HTTPException(status_code=400, detail="Boş səs faylı göndərilə bilməz.")

    fname = file.filename or "office_voice.ogg"
    ctype = file.content_type or "audio/ogg"
    vaulted = await _upload_to_documents_service(
        tenant_id=d.tenant_id,
        file_bytes=raw_audio,
        filename=fname,
        content_type=ctype,
        category="voice",
        source_ref=f"Telegram Səs · {actor['actor_name']} → {d.full_name}",
        description=caption or "Ofisdən sürücüyə səsli mesaj",
        uploaded_by_name=actor["actor_name"],
    )

    tg_res = await tg_client.send_voice(d.chat_id, raw_audio, filename=fname, caption=caption, content_type=ctype)
    if tg_res.get("blocked"):
        d.status = "blocked"
    now = _utcnow()
    rec = TelegramMessage(
        tenant_id=actor["tenant_id"],
        driver_id=d.id,
        direction="out",
        sender_name=actor["actor_name"],
        sender_role=actor["actor_role"],
        message_type="voice",
        body=caption.strip(),
        document_id=str(vaulted.get("id") or ""),
        document_name=str(vaulted.get("filename") or fname),
        document_mime=str(vaulted.get("content_type") or ctype),
        document_url=str(vaulted.get("download_url") or ""),
        document_preview_url=str(vaulted.get("preview_url") or ""),
        voice_duration_sec=int(duration_sec or 0),
        telegram_message_id=str(tg_res.get("message_id") or ""),
        delivery_status="simulated" if tg_res.get("simulated") else ("sent" if tg_res.get("ok") else "failed"),
        delivery_error=str(tg_res.get("error") or "")[:275],
        created_at=now,
    )
    db.add(rec)
    d.last_message_preview = f"🎤 Səsli mesaj ({duration_sec} san)"
    d.last_message_at = now
    await db.commit()
    await db.refresh(rec)
    return _serialize_message(rec)


@app.post("/api/v1/telegram/drivers/{driver_id}/messages/file", status_code=201, tags=["Telegram: Chat"])
async def send_file_to_driver(
    driver_id: str,
    request: Request,
    file: UploadFile = File(...),
    caption: str = Form(default=""),
    category: str = Form(default="general"),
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
    _require_perm(actor, "telegram.chat.reply", "Sürücüyə fayl göndərmək üçün «telegram.chat.reply» icazəsi tələb olunur.")
    d = (
        await db.execute(
            select(TelegramDriver).where(TelegramDriver.id == driver_id, TelegramDriver.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı.")
    if d.status != "linked" or not d.chat_id:
        raise HTTPException(status_code=400, detail="Sürücü hələ Telegram botuna qoşulmayıb.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Boş fayl göndərilə bilməz.")
    if len(raw_bytes) > config.max_telegram_file_bytes:
        raise HTTPException(status_code=413, detail="Telegram 20 MB-dan böyük fayl qəbul etmir.")

    fname = file.filename or "sened"
    ctype = file.content_type or "application/octet-stream"
    is_img = ctype.lower().startswith("image/")
    vaulted = await _upload_to_documents_service(
        tenant_id=d.tenant_id,
        file_bytes=raw_bytes,
        filename=fname,
        content_type=ctype,
        category="photo" if is_img and category == "general" else category,
        source_ref=f"Telegram · {actor['actor_name']} → {d.full_name}",
        description=caption or f"Ofisdən sürücüyə fayl: {fname}",
        uploaded_by_name=actor["actor_name"],
    )

    tg_res = await tg_client.send_file(d.chat_id, raw_bytes, fname, ctype, caption=caption)
    if tg_res.get("blocked"):
        d.status = "blocked"
    now = _utcnow()
    rec = TelegramMessage(
        tenant_id=actor["tenant_id"],
        driver_id=d.id,
        direction="out",
        sender_name=actor["actor_name"],
        sender_role=actor["actor_role"],
        message_type="photo" if is_img else "document",
        body=caption.strip(),
        document_id=str(vaulted.get("id") or ""),
        document_name=str(vaulted.get("filename") or fname),
        document_mime=str(vaulted.get("content_type") or ctype),
        document_url=str(vaulted.get("download_url") or ""),
        document_preview_url=str(vaulted.get("preview_url") or ""),
        telegram_message_id=str(tg_res.get("message_id") or ""),
        delivery_status="simulated" if tg_res.get("simulated") else ("sent" if tg_res.get("ok") else "failed"),
        delivery_error=str(tg_res.get("error") or "")[:275],
        created_at=now,
    )
    db.add(rec)
    d.last_message_preview = f"{'📷' if is_img else '📎'} {fname}"
    d.last_message_at = now
    await db.commit()
    await db.refresh(rec)
    return _serialize_message(rec)


# ---------- Forward Message to ERP Team Chat (02-tasks) ----------
@app.post("/api/v1/telegram/messages/{msg_id}/forward", tags=["Telegram: Forward & Links"])
async def forward_message_to_erp_chat(
    msg_id: str,
    body: ForwardMessageRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Forwards a driver's Telegram message (text/voice/document link) to any ERP employee or team chat room."""
    actor = await _resolve_actor(
        request,
        authorization=authorization,
        x_internal_sync_secret=x_internal_sync_secret,
        x_tenant_id=x_tenant_id,
    )
    _require_perm(actor, "telegram.chat.forward", "Mesajı yönləndirmək üçün «telegram.chat.forward» icazəsi tələb olunur.")

    msg = (
        await db.execute(
            select(TelegramMessage).where(TelegramMessage.id == msg_id, TelegramMessage.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Mesaj tapılmadı.")
    driver = (await db.execute(select(TelegramDriver).where(TelegramDriver.id == msg.driver_id))).scalar_one_or_none()
    driver_label = driver.full_name if driver else msg.sender_name

    lines = [f"↪ [Telegram Yönləndirmə · Sürücü: {driver_label}]"]
    if body.note.strip():
        lines.append(f"Qeyd ({actor['actor_name']}): {body.note.strip()}")
    if msg.body:
        lines.append(f"Mesaj: {msg.body}")
    if msg.document_url:
        full_doc_url = f"{config.public_base_url.rstrip('/')}{msg.document_url}"
        kind = "🎤 Səsli mesaj" if msg.message_type in ("voice", "audio") else "📎 Sənəd / Fayl"
        lines.append(f"{kind}: {msg.document_name or 'fayl'} — {full_doc_url}")
    forwarded_text = "\n".join(lines)

    target_room_id = body.room_id.strip()
    target_label = body.target_employee_name.strip() or target_room_id or "Komanda Çatı"
    delivered_to_tasks = False
    tasks_headers = {
        "X-Internal-Sync-Secret": config.internal_sync_secret,
        **({"Authorization": authorization} if authorization else {}),
    }

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            if not target_room_id and body.target_employee_name.strip():
                dm_r = await client.post(
                    f"{config.tasks_service_url.rstrip('/')}/api/v1/tasks/chat/rooms/direct",
                    headers=tasks_headers,
                    json={
                        "current_user": actor["actor_name"],
                        "peer_name": body.target_employee_name.strip(),
                    },
                )
                if dm_r.status_code < 300:
                    target_room_id = str((dm_r.json().get("room") or {}).get("id") or dm_r.json().get("id") or "")
            if target_room_id:
                post_r = await client.post(
                    f"{config.tasks_service_url.rstrip('/')}/api/v1/tasks/chat/rooms/{target_room_id}/messages",
                    headers=tasks_headers,
                    json={
                        "sender_name": actor["actor_name"],
                        "sender_role": "Telegram Yönləndirmə",
                        "body": forwarded_text,
                    },
                )
                delivered_to_tasks = post_r.status_code < 300
    except Exception:
        delivered_to_tasks = False

    history = list(msg.forwarded_to_json or [])
    history.append(
        {
            "target": target_label,
            "room_id": target_room_id,
            "by": actor["actor_name"],
            "note": body.note.strip(),
            "delivered": delivered_to_tasks,
            "at": _utcnow().isoformat(),
        }
    )
    msg.forwarded_to_json = history
    await db.commit()
    await db.refresh(msg)
    return {
        "forwarded": True,
        "delivered_to_erp_chat": delivered_to_tasks,
        "room_id": target_room_id,
        "message": _serialize_message(msg),
    }


# ---------- Link Message Document to ERP Database Table (via 12-documents) ----------
@app.post("/api/v1/telegram/messages/{msg_id}/link-table", tags=["Telegram: Forward & Links"])
async def link_message_document_to_table(
    msg_id: str,
    body: LinkMessageToTableRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Links a Telegram message's vaulted document (12-documents) to an ERP database table row."""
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
    msg = (
        await db.execute(
            select(TelegramMessage).where(TelegramMessage.id == msg_id, TelegramMessage.tenant_id == actor["tenant_id"])
        )
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Mesaj tapılmadı.")
    if not msg.document_id:
        raise HTTPException(status_code=400, detail="Bu mesajda sənəd / fayl yoxdur.")

    link_resp: dict[str, Any] = {}
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.post(
                f"{config.documents_service_url.rstrip('/')}/api/v1/documents/{msg.document_id}/links",
                headers={
                    "X-Internal-Sync-Secret": config.internal_sync_secret,
                    "X-Tenant-Id": actor["tenant_id"],
                },
                json={
                    "table_id": body.table_id.strip(),
                    "row_id": body.row_id.strip(),
                    "label": body.label.strip() or msg.document_name,
                },
            )
            if r.status_code >= 400:
                raise HTTPException(status_code=r.status_code, detail=r.text)
            link_resp = r.json()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Sənədlər servisi (12-documents) əlçatan deyil: {exc}")

    linked_list = list(msg.linked_tables_json or [])
    linked_list.append(
        {
            "link_id": link_resp.get("id", ""),
            "table_id": body.table_id.strip(),
            "row_id": body.row_id.strip(),
            "label": body.label.strip() or msg.document_name,
            "download_url": msg.document_url,
            "at": _utcnow().isoformat(),
        }
    )
    msg.linked_tables_json = linked_list
    await db.commit()
    await db.refresh(msg)
    return {"linked": True, "link": link_resp, "message": _serialize_message(msg)}

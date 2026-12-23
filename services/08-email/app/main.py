from __future__ import annotations

import asyncio
import html
import io
import re
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

import httpx
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.crypto import decrypt_secret, encrypt_secret
from app.database import AsyncSessionLocal, engine, get_db, init_db
from app.imap_smtp import (
    MailConnectionError,
    MailCredentials,
    get_attachment_bytes,
    get_message_detail,
    list_folders,
    list_messages,
    mutate_message,
    send_mail_smtp,
    test_mail_connection,
)
from app.models import EmailDomain, EmailDraft, EmailMailbox, EmailProvisionLog, EmailTemplate
from app.provisioner import (
    provision_domain_on_server,
    provision_mailbox_on_server,
    sync_password_on_server,
)
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

EMAIL_ENTITY_TABLES = {
    "email_domains": "email_domains",
    "email_mailboxes": "email_mailboxes",
    "email_templates": "email_templates",
}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


async def _seed_email(db: AsyncSession) -> None:
    tid = config.default_tenant_id
    has_dom = (await db.execute(select(EmailDomain.id).where(EmailDomain.domain == config.mail_default_domain))).first()
    if not has_dom:
        db.add(
            EmailDomain(
                tenant_id=tid,
                company_name="U YOL Platforma",
                domain=config.mail_default_domain,
                is_platform_default=True,
                mx_host=config.mail_server_mx,
                status="active",
                provision_message=f"Əsas platforma mail domeni ({config.mail_server_mx}).",
            )
        )

    has_tpl = (await db.execute(select(EmailTemplate.id))).first()
    if not has_tpl:
        db.add_all(
            [
                EmailTemplate(
                    tenant_id=tid,
                    name="Yük Daşıma Təsdiqi (Sifariş Qəbulu)",
                    category="Lojistika",
                    subject="Daşıma Təsdiqi — Sifariş #[SIFARIS_KODU]",
                    body_text=(
                        "Hörmətli tərəfdaş,\n\n"
                        "#[SIFARIS_KODU] nömrəli yükdaşıma sifarişiniz təsdiqləndi.\n"
                        "Marşrut: [MENSE] → [TEYINAT]\n"
                        "Yükləmə tarixi: [YUKLEME_TARIXI]\n"
                        "Nəqliyyat vasitəsi / TIR: [TIR_NOMRESI]\n\n"
                        "Hörmətlə,\nU YOL Logistics"
                    ),
                ),
                EmailTemplate(
                    tenant_id=tid,
                    name="CMR və Gömrük Sənədləri Göndərişi",
                    category="Gömrük & Hüquq",
                    subject="CMR & Gömrük Sənədləri — [SIFARIS_KODU]",
                    body_text=(
                        "Salam,\n\n"
                        "[SIFARIS_KODU] saylı reys üzrə CMR, Invoice və Packing List sənədləri əlavədə təqdim olunur.\n"
                        "Gömrük bəyannaməsi üzrə hər hansı sual olarsa, bu məktuba cavab olaraq bildirin.\n\n"
                        "Hörmətlə,\nGömrük & Hüquq Şöbəsi"
                    ),
                ),
                EmailTemplate(
                    tenant_id=tid,
                    name="Faktura və e-Qaimə Bildirişi",
                    category="Maliyyə",
                    subject="Faktura #[FAKTURA_NO] — Ödəniş Bildirişi",
                    body_text=(
                        "Hörmətli müştəri,\n\n"
                        "Göstərilmiş lojistika xidmətləri üzrə #[FAKTURA_NO] saylı faktura və e-Qaimə əlavədə göndərilir.\n"
                        "Məbləğ: [MEBLEG] [VALYUTA]\n"
                        "Son ödəniş tarixi: [SON_TARIX]\n\n"
                        "Hörmətlə,\nMaliyyə Şöbəsi"
                    ),
                ),
                EmailTemplate(
                    tenant_id=tid,
                    name="Boşdayanma / Deadline Xəbərdarlığı",
                    category="Əməliyyat",
                    subject="Vacib: Yükləmə/Boşaltma Müddəti (Deadline) — [SIFARIS_KODU]",
                    body_text=(
                        "Hörmətli tərəfdaş,\n\n"
                        "[SIFARIS_KODU] saylı daşıma üzrə normativ yükləmə/boşaltma müddəti başa çatmaq üzrədir.\n"
                        "Gecikmə halında müqaviləyə əsasən günlük boşdayanma (demurrage) haqqı tətbiq ediləcəkdir.\n\n"
                        "Hörmətlə,\nDispetçer Mərkəzi"
                    ),
                ),
            ]
        )
    await db.commit()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await _seed_email(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "U YOL ERP — Servis 8: Korporativ E-mail (mail.uyol.app inteqrasiyası). "
        "IMAP 993 (SSL) + SMTP 587 (STARTTLS) Webmail, avtomatik hesab↔poçt qutusu şifrə sinxronu, "
        "@uyol.app və şirkət domenləri (@sirket.az) dəstəyi."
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
attach_service_license_guard(app, "email", exempt_prefixes=("/api/v1/email/internal/",))
app.include_router(
    create_dynamic_columns_router(
        service_name="08-email",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=EMAIL_ENTITY_TABLES,
    )
)


# ============================================================================
# Auth Helper (validates Bearer token against 00-admin /api/v1/auth/me)
# ============================================================================
async def get_current_erp_user(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="E-mail servisinə giriş üçün login olun.")
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(
                f"{config.admin_service_url.rstrip('/')}/api/v1/auth/me",
                headers={"Authorization": authorization},
            )
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Admin auth servisi əlçatan deyil: {exc}") from exc
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Sessiya etibarsızdır və ya vaxtı bitib.")
    data = r.json()
    return data["user"]


async def _get_or_create_mailbox_for_user(db: AsyncSession, user: dict[str, Any]) -> EmailMailbox:
    email_addr = (user.get("email") or "").strip().lower()
    if not email_addr or "@" not in email_addr:
        raise HTTPException(status_code=400, detail="İstifadəçi hesabında düzgün e-poçt ünvanı yoxdur.")

    mb = (
        await db.execute(select(EmailMailbox).where(EmailMailbox.email_address == email_addr))
    ).scalar_one_or_none()
    if mb:
        if not mb.user_id and user.get("id"):
            mb.user_id = user["id"]
            await db.commit()
        return mb

    domain = email_addr.split("@", 1)[1]
    mb = EmailMailbox(
        tenant_id=user.get("tenant_id") or config.default_tenant_id,
        user_id=user.get("id") or "",
        company_name=user.get("company_name") or "U YOL Logistics MMC",
        display_name=user.get("full_name") or email_addr,
        email_address=email_addr,
        domain=domain,
        role_code=user.get("role_code") or "dispatcher",
        imap_host=config.mail_imap_host,
        imap_port=config.mail_imap_port,
        imap_ssl=config.mail_imap_ssl,
        smtp_host=config.mail_smtp_host,
        smtp_port=config.mail_smtp_port,
        smtp_starttls=config.mail_smtp_starttls,
        smtp_ssl=config.mail_smtp_ssl,
        provision_status="manual_pending",
        provision_message="Hesabla əlaqələndirildi.",
    )
    db.add(mb)
    await db.commit()
    await db.refresh(mb)
    return mb


def _to_creds(mb: EmailMailbox) -> MailCredentials:
    return MailCredentials(
        email_address=mb.email_address,
        password=decrypt_secret(mb.encrypted_password),
        display_name=mb.display_name or mb.email_address,
        imap_host=mb.imap_host or config.mail_imap_host,
        imap_port=mb.imap_port or config.mail_imap_port,
        imap_ssl=bool(mb.imap_ssl),
        smtp_host=mb.smtp_host or config.mail_smtp_host,
        smtp_port=mb.smtp_port or config.mail_smtp_port,
        smtp_starttls=bool(mb.smtp_starttls),
        smtp_ssl=bool(mb.smtp_ssl),
    )


def _serialize_mailbox(mb: EmailMailbox) -> dict[str, Any]:
    return {
        "id": mb.id,
        "tenant_id": mb.tenant_id,
        "user_id": mb.user_id,
        "company_name": mb.company_name,
        "display_name": mb.display_name,
        "email_address": mb.email_address,
        "domain": mb.domain,
        "role_code": mb.role_code,
        "imap_host": mb.imap_host,
        "imap_port": mb.imap_port,
        "imap_ssl": mb.imap_ssl,
        "smtp_host": mb.smtp_host,
        "smtp_port": mb.smtp_port,
        "smtp_starttls": mb.smtp_starttls,
        "smtp_ssl": mb.smtp_ssl,
        "has_credentials": bool(mb.encrypted_password),
        "quota_mb": mb.quota_mb,
        "signature_html": mb.signature_html,
        "provision_status": mb.provision_status,
        "provision_message": mb.provision_message,
        "is_active": mb.is_active,
        "last_connected_at": mb.last_connected_at.isoformat() if mb.last_connected_at else None,
        "last_error": mb.last_error,
        "created_at": mb.created_at.isoformat() if mb.created_at else None,
    }


def _dns_records_for_domain(domain: str, mx_host: str) -> list[dict[str, str]]:
    return [
        {"type": "MX", "name": "@", "priority": "10", "value": mx_host},
        {"type": "TXT (SPF)", "name": "@", "priority": "-", "value": f"v=spf1 mx a:{mx_host} ~all"},
        {"type": "TXT (DMARC)", "name": "_dmarc", "priority": "-", "value": f"v=DMARC1; p=quarantine; rua=mailto:postmaster@{domain}"},
    ]


# ============================================================================
# Schemas
# ============================================================================
class ConnectMailboxRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)
    imap_host: Optional[str] = None
    imap_port: Optional[int] = None
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None
    verify: bool = True


class UpdateMailboxSettingsRequest(BaseModel):
    display_name: Optional[str] = None
    signature_html: Optional[str] = None
    imap_host: Optional[str] = None
    imap_port: Optional[int] = None
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None


class MessageActionRequest(BaseModel):
    folder: str = "INBOX"
    action: str = Field(..., pattern="^(mark_read|mark_unread|star|unstar|move|delete)$")
    target_folder: Optional[str] = None


class DraftCreateRequest(BaseModel):
    id: Optional[str] = None
    to_list: str = ""
    cc_list: str = ""
    bcc_list: str = ""
    subject: str = ""
    body_text: str = ""
    body_html: str = ""


class TemplateCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    category: str = "Lojistika"
    subject: str = Field(..., min_length=1, max_length=300)
    body_text: str = ""


class DomainCreateRequest(BaseModel):
    domain: str = Field(..., min_length=3, max_length=160)
    company_name: Optional[str] = None


class InternalSyncAccountRequest(BaseModel):
    event: str  # account_created | password_updated | login_sync | status_changed
    tenant_id: str
    user_id: str
    company_name: str
    full_name: str
    email: str
    role_code: str = "dispatcher"
    raw_password: Optional[str] = None
    is_active: bool = True


# ============================================================================
# 1. Health & Mailbox Profile / Connection
# ============================================================================
@app.get("/health", tags=["Health"])
async def health():
    return {
        "status": "ok",
        "service": "08-email",
        "version": config.service_version,
        "port": config.port,
        "imap_host": config.mail_imap_host,
        "smtp_host": config.mail_smtp_host,
        "provisioner": config.mail_provisioner_type,
    }


@app.get("/api/v1/email/me", tags=["Poçt Qutusu"])
async def get_my_mailbox(user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    mb = await _get_or_create_mailbox_for_user(db, user)
    return {
        "mailbox": _serialize_mailbox(mb),
        "mail_server": {
            "imap_host": mb.imap_host,
            "imap_port": mb.imap_port,
            "smtp_host": mb.smtp_host,
            "smtp_port": mb.smtp_port,
            "webmail_url": f"https://{config.mail_imap_host}",
            "provisioner_type": config.mail_provisioner_type,
        },
    }


@app.post("/api/v1/email/me/connect", tags=["Poçt Qutusu"])
async def connect_my_mailbox(
    body: ConnectMailboxRequest,
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    mb = await _get_or_create_mailbox_for_user(db, user)
    if body.imap_host:
        mb.imap_host = body.imap_host.strip()
    if body.imap_port:
        mb.imap_port = body.imap_port
    if body.smtp_host:
        mb.smtp_host = body.smtp_host.strip()
    if body.smtp_port:
        mb.smtp_port = body.smtp_port

    creds = MailCredentials(
        email_address=mb.email_address,
        password=body.password,
        display_name=mb.display_name,
        imap_host=mb.imap_host,
        imap_port=mb.imap_port,
        imap_ssl=mb.imap_ssl,
        smtp_host=mb.smtp_host,
        smtp_port=mb.smtp_port,
        smtp_starttls=mb.smtp_starttls,
        smtp_ssl=mb.smtp_ssl,
    )
    if body.verify:
        res = await asyncio.to_thread(test_mail_connection, creds)
        if not res["imap_ok"]:
            mb.last_error = res["imap_error"][:280]
            await db.commit()
            raise HTTPException(
                status_code=400,
                detail=f"mail.uyol.app qoşulma uğursuz oldu: {res['imap_error']}",
            )
        mb.last_connected_at = _utcnow()
        mb.last_error = ""
        mb.provision_status = "linked"
        mb.provision_message = "IMAP + SMTP aktiv qoşuldu." if res["smtp_ok"] else f"IMAP qoşuldu (SMTP xəbərdarlıq: {res['smtp_error'][:120]})"

    mb.encrypted_password = encrypt_secret(body.password)
    await db.commit()
    await db.refresh(mb)
    return {"connected": True, "mailbox": _serialize_mailbox(mb)}


@app.patch("/api/v1/email/me/settings", tags=["Poçt Qutusu"])
async def update_my_mailbox_settings(
    body: UpdateMailboxSettingsRequest,
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    mb = await _get_or_create_mailbox_for_user(db, user)
    if body.display_name is not None:
        mb.display_name = body.display_name.strip()
    if body.signature_html is not None:
        mb.signature_html = body.signature_html
    if body.imap_host is not None and body.imap_host.strip():
        mb.imap_host = body.imap_host.strip()
    if body.imap_port is not None:
        mb.imap_port = body.imap_port
    if body.smtp_host is not None and body.smtp_host.strip():
        mb.smtp_host = body.smtp_host.strip()
    if body.smtp_port is not None:
        mb.smtp_port = body.smtp_port
    await db.commit()
    await db.refresh(mb)
    return {"mailbox": _serialize_mailbox(mb)}


# ============================================================================
# 2. Live Webmail (IMAP 993 + SMTP 587 against mail.uyol.app)
# ============================================================================
@app.get("/api/v1/email/unread-count", tags=["Webmail"])
async def get_unread_email_count(user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    mb = await _get_or_create_mailbox_for_user(db, user)
    creds = _to_creds(mb)
    if not creds.password:
        return {"connected": False, "unread": 0, "email": mb.email_address}
    try:
        folders = await asyncio.to_thread(list_folders, creds)
        inbox = next((f for f in folders if f["role"] == "inbox"), None)
        return {"connected": True, "unread": inbox["unread"] if inbox else 0, "email": mb.email_address}
    except Exception as exc:
        return {"connected": False, "unread": 0, "email": mb.email_address, "error": str(exc)[:180]}


@app.get("/api/v1/email/folders", tags=["Webmail"])
async def get_folders(user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    mb = await _get_or_create_mailbox_for_user(db, user)
    creds = _to_creds(mb)
    if not creds.password:
        return {
            "connected": False,
            "needs_credentials": True,
            "error": "Poçt qutusu şifrəsi hələ sinxron olunmayıb. Zəhmət olmasa şifrənizi daxil edib qoşun.",
            "folders": [],
        }
    try:
        folders = await asyncio.to_thread(list_folders, creds)
        mb.last_connected_at = _utcnow()
        mb.last_error = ""
        await db.commit()
        return {"connected": True, "needs_credentials": False, "folders": folders}
    except MailConnectionError as exc:
        mb.last_error = str(exc)[:280]
        await db.commit()
        return {"connected": False, "needs_credentials": True, "error": str(exc), "folders": []}


@app.get("/api/v1/email/messages", tags=["Webmail"])
async def get_messages(
    folder: str = Query(default="INBOX"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=5, le=100),
    q: str = Query(default=""),
    unread_only: bool = Query(default=False),
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    mb = await _get_or_create_mailbox_for_user(db, user)
    creds = _to_creds(mb)
    if not creds.password:
        return {
            "connected": False,
            "needs_credentials": True,
            "folder": folder,
            "total": 0,
            "messages": [],
            "error": "Poçt qutusu qoşulmayıb.",
        }
    try:
        res = await asyncio.to_thread(
            list_messages, creds, folder=folder, page=page, page_size=page_size, query=q, unread_only=unread_only
        )
        return {"connected": True, "needs_credentials": False, **res}
    except MailConnectionError as exc:
        mb.last_error = str(exc)[:280]
        await db.commit()
        return {"connected": False, "needs_credentials": True, "folder": folder, "total": 0, "messages": [], "error": str(exc)}


@app.get("/api/v1/email/messages/{uid}", tags=["Webmail"])
async def read_message(
    uid: str,
    folder: str = Query(default="INBOX"),
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    mb = await _get_or_create_mailbox_for_user(db, user)
    creds = _to_creds(mb)
    try:
        return await asyncio.to_thread(get_message_detail, creds, folder=folder, uid=uid)
    except MailConnectionError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/v1/email/messages/{uid}/attachments/{part_index}", tags=["Webmail"])
async def download_attachment(
    uid: str,
    part_index: int,
    folder: str = Query(default="INBOX"),
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    mb = await _get_or_create_mailbox_for_user(db, user)
    creds = _to_creds(mb)
    try:
        fname, ctype, raw = await asyncio.to_thread(get_attachment_bytes, creds, folder=folder, uid=uid, part_index=part_index)
    except MailConnectionError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    safe_fname = re.sub(r'["\\\r\n]', "_", fname)
    return StreamingResponse(
        io.BytesIO(raw),
        media_type=ctype,
        headers={"Content-Disposition": f'attachment; filename="{safe_fname}"'},
    )


@app.post("/api/v1/email/messages/{uid}/action", tags=["Webmail"])
async def message_action(
    uid: str,
    body: MessageActionRequest,
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    mb = await _get_or_create_mailbox_for_user(db, user)
    creds = _to_creds(mb)
    try:
        return await asyncio.to_thread(
            mutate_message, creds, folder=body.folder, uid=uid, action=body.action, target_folder=body.target_folder
        )
    except MailConnectionError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/v1/email/send", tags=["Webmail"])
async def send_email_endpoint(
    to: str = Form(...),
    subject: str = Form(...),
    body_text: str = Form(default=""),
    body_html: str = Form(default=""),
    cc: str = Form(default=""),
    bcc: str = Form(default=""),
    in_reply_to: str = Form(default=""),
    files: list[UploadFile] = File(default=[]),
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    mb = await _get_or_create_mailbox_for_user(db, user)
    creds = _to_creds(mb)
    to_list = [x.strip() for x in re.split(r"[,;]+", to) if x.strip()]
    cc_list = [x.strip() for x in re.split(r"[,;]+", cc) if x.strip()]
    bcc_list = [x.strip() for x in re.split(r"[,;]+", bcc) if x.strip()]

    # Append personal signature if configured
    final_text = body_text
    final_html = body_html
    if mb.signature_html and mb.signature_html.strip():
        if not final_html.strip():
            escaped = html.escape(body_text).replace("\n", "<br>")
            final_html = f"<div style='font-family:Inter,Arial,sans-serif;font-size:14px'>{escaped}<br><br>{mb.signature_html}</div>"
        else:
            final_html = f"{final_html}<br><br>{mb.signature_html}"

    attachments: list[tuple[str, str, bytes]] = []
    for f in files:
        content = await f.read()
        if len(content) > 20 * 1024 * 1024:
            raise HTTPException(status_code=413, detail=f"Fayl 20 MB-dan böyükdür: {f.filename}")
        attachments.append((f.filename or "file", f.content_type or "application/octet-stream", content))

    try:
        result = await asyncio.to_thread(
            send_mail_smtp,
            creds,
            to_addrs=to_list,
            cc_addrs=cc_list,
            bcc_addrs=bcc_list,
            subject=subject,
            body_text=final_text,
            body_html=final_html,
            in_reply_to=in_reply_to,
            attachments=attachments,
        )
    except MailConnectionError as exc:
        db.add(
            EmailProvisionLog(
                tenant_id=mb.tenant_id,
                action="SEND_FAILED",
                target_email=", ".join(to_list)[:180],
                driver="smtp",
                success=False,
                detail=str(exc),
            )
        )
        await db.commit()
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    db.add(
        EmailProvisionLog(
            tenant_id=mb.tenant_id,
            action="EMAIL_SENT",
            target_email=", ".join(to_list)[:180],
            driver="smtp",
            success=True,
            detail=f"From {mb.email_address} | Subject: {subject[:120]}",
        )
    )
    await db.commit()
    return result


# ============================================================================
# 3. Drafts & Reusable Logistics Email Templates
# ============================================================================
@app.get("/api/v1/email/drafts", tags=["Qaralamalar"])
async def list_drafts(user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(EmailDraft).where(EmailDraft.user_id == user["id"]).order_by(desc(EmailDraft.updated_at))
        )
    ).scalars().all()
    return {
        "drafts": [
            {
                "id": d.id,
                "to_list": d.to_list,
                "cc_list": d.cc_list,
                "bcc_list": d.bcc_list,
                "subject": d.subject,
                "body_text": d.body_text,
                "body_html": d.body_html,
                "updated_at": d.updated_at.isoformat() if d.updated_at else None,
            }
            for d in rows
        ]
    }


@app.post("/api/v1/email/drafts", tags=["Qaralamalar"])
async def save_draft(
    body: DraftCreateRequest,
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    if body.id:
        draft = (
            await db.execute(select(EmailDraft).where(EmailDraft.id == body.id, EmailDraft.user_id == user["id"]))
        ).scalar_one_or_none()
        if draft:
            draft.to_list = body.to_list
            draft.cc_list = body.cc_list
            draft.bcc_list = body.bcc_list
            draft.subject = body.subject
            draft.body_text = body.body_text
            draft.body_html = body.body_html
            await db.commit()
            return {"id": draft.id, "saved": True}

    draft = EmailDraft(
        tenant_id=user.get("tenant_id") or config.default_tenant_id,
        user_id=user["id"],
        email_address=user["email"],
        to_list=body.to_list,
        cc_list=body.cc_list,
        bcc_list=body.bcc_list,
        subject=body.subject,
        body_text=body.body_text,
        body_html=body.body_html,
    )
    db.add(draft)
    await db.commit()
    return {"id": draft.id, "saved": True}


@app.delete("/api/v1/email/drafts/{draft_id}", tags=["Qaralamalar"])
async def delete_draft(draft_id: str, user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    draft = (
        await db.execute(select(EmailDraft).where(EmailDraft.id == draft_id, EmailDraft.user_id == user["id"]))
    ).scalar_one_or_none()
    if not draft:
        raise HTTPException(status_code=404, detail="Qaralama tapılmadı.")
    await db.delete(draft)
    await db.commit()
    return {"deleted": True}


@app.get("/api/v1/email/templates", tags=["Şablonlar"])
async def list_templates(user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(EmailTemplate).order_by(EmailTemplate.category, EmailTemplate.name))).scalars().all()
    return {
        "templates": [
            {
                "id": t.id,
                "name": t.name,
                "category": t.category,
                "subject": t.subject,
                "body_text": t.body_text,
                "created_by": t.created_by,
            }
            for t in rows
        ]
    }


@app.post("/api/v1/email/templates", tags=["Şablonlar"])
async def create_template(
    body: TemplateCreateRequest,
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    tpl = EmailTemplate(
        tenant_id=user.get("tenant_id") or config.default_tenant_id,
        name=body.name.strip(),
        category=body.category.strip() or "Lojistika",
        subject=body.subject.strip(),
        body_text=body.body_text,
        created_by=user.get("full_name") or user.get("email") or "İstifadəçi",
    )
    db.add(tpl)
    await db.commit()
    await db.refresh(tpl)
    return {"id": tpl.id, "name": tpl.name}


@app.delete("/api/v1/email/templates/{tpl_id}", tags=["Şablonlar"])
async def delete_template(tpl_id: str, user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    tpl = (await db.execute(select(EmailTemplate).where(EmailTemplate.id == tpl_id))).scalar_one_or_none()
    if not tpl:
        raise HTTPException(status_code=404, detail="Şablon tapılmadı.")
    await db.delete(tpl)
    await db.commit()
    return {"deleted": True}


# ============================================================================
# 4. Domains (@uyol.app + custom @sirket.az) & Admin Mailbox Provisioning
# ============================================================================
@app.get("/api/v1/email/domains", tags=["Domenlər & Admin"])
async def list_domains(user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    is_super = user.get("role_code") == "super_admin"
    stmt = select(EmailDomain)
    if not is_super:
        stmt = stmt.where(
            (EmailDomain.is_platform_default == True) | (EmailDomain.tenant_id == user.get("tenant_id"))  # noqa: E712
        )
    rows = (await db.execute(stmt.order_by(desc(EmailDomain.is_platform_default), EmailDomain.domain))).scalars().all()
    return {
        "domains": [
            {
                "id": d.id,
                "tenant_id": d.tenant_id,
                "company_name": d.company_name,
                "domain": d.domain,
                "is_platform_default": d.is_platform_default,
                "mx_host": d.mx_host,
                "status": d.status,
                "provision_message": d.provision_message,
                "dns_records": _dns_records_for_domain(d.domain, d.mx_host),
            }
            for d in rows
        ]
    }


@app.post("/api/v1/email/domains", tags=["Domenlər & Admin"])
async def add_company_domain(
    body: DomainCreateRequest,
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    if user.get("role_code") not in ("super_admin", "owner") and not user.get("permissions", {}).get("can_manage_employees"):
        raise HTTPException(status_code=403, detail="Mail domeni əlavə etmək üçün Sahibkar və ya Baş Admin icazəsi lazımdır.")

    dom = body.domain.strip().lower().lstrip("@")
    if not re.match(r"^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$", dom):
        raise HTTPException(status_code=400, detail="Düzgün domen adı daxil edin (məs: ab-logistics.az).")

    dup = (await db.execute(select(EmailDomain.id).where(EmailDomain.domain == dom))).first()
    if dup:
        raise HTTPException(status_code=409, detail=f"'{dom}' domeni artıq əlavə edilib.")

    prov = await provision_domain_on_server(dom)
    rec = EmailDomain(
        tenant_id=user.get("tenant_id") or config.default_tenant_id,
        company_name=(body.company_name or user.get("company_name") or "Şirkət").strip(),
        domain=dom,
        is_platform_default=False,
        mx_host=config.mail_server_mx,
        status="active" if prov.status == "provisioned" else "pending_dns",
        provision_message=prov.message,
    )
    db.add(rec)
    db.add(
        EmailProvisionLog(
            tenant_id=rec.tenant_id,
            action="DOMAIN_ADDED",
            target_email=f"*@{dom}",
            driver=prov.driver,
            success=prov.status != "error",
            detail=prov.message,
        )
    )
    await db.commit()
    await db.refresh(rec)
    return {
        "domain": {
            "id": rec.id,
            "domain": rec.domain,
            "status": rec.status,
            "provision_message": rec.provision_message,
            "dns_records": _dns_records_for_domain(rec.domain, rec.mx_host),
        }
    }


@app.delete("/api/v1/email/domains/{domain_id}", tags=["Domenlər & Admin"])
async def delete_domain(domain_id: str, user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    if user.get("role_code") not in ("super_admin", "owner"):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")
    rec = (await db.execute(select(EmailDomain).where(EmailDomain.id == domain_id))).scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Domen tapılmadı.")
    if rec.is_platform_default:
        raise HTTPException(status_code=400, detail="Əsas platforma domenini silmək olmaz.")
    await db.delete(rec)
    await db.commit()
    return {"deleted": True}


@app.get("/api/v1/email/mailboxes", tags=["Domenlər & Admin"])
async def list_company_mailboxes(user: dict = Depends(get_current_erp_user), db: AsyncSession = Depends(get_db)):
    is_super = user.get("role_code") == "super_admin"
    is_owner = user.get("role_code") == "owner" or bool(user.get("permissions", {}).get("can_manage_employees"))
    if not (is_super or is_owner):
        raise HTTPException(status_code=403, detail="Şirkət poçt qutularını yalnız Sahibkar və ya Baş Admin görə bilər.")

    stmt = select(EmailMailbox)
    if not is_super:
        stmt = stmt.where(EmailMailbox.tenant_id == user.get("tenant_id"))
    boxes = (await db.execute(stmt.order_by(desc(EmailMailbox.created_at)))).scalars().all()

    log_stmt = select(EmailProvisionLog)
    if not is_super:
        log_stmt = log_stmt.where(EmailProvisionLog.tenant_id == user.get("tenant_id"))
    logs = (await db.execute(log_stmt.order_by(desc(EmailProvisionLog.created_at)).limit(40))).scalars().all()

    return {
        "provisioner_type": config.mail_provisioner_type,
        "mailboxes": [_serialize_mailbox(b) for b in boxes],
        "logs": [
            {
                "id": l.id,
                "action": l.action,
                "target_email": l.target_email,
                "driver": l.driver,
                "success": l.success,
                "detail": l.detail,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs
        ],
    }


@app.post("/api/v1/email/mailboxes/{mailbox_id}/provision", tags=["Domenlər & Admin"])
async def retry_provision_mailbox(
    mailbox_id: str,
    user: dict = Depends(get_current_erp_user),
    db: AsyncSession = Depends(get_db),
):
    if user.get("role_code") not in ("super_admin", "owner"):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")
    mb = (await db.execute(select(EmailMailbox).where(EmailMailbox.id == mailbox_id))).scalar_one_or_none()
    if not mb:
        raise HTTPException(status_code=404, detail="Poçt qutusu tapılmadı.")
    raw_pw = decrypt_secret(mb.encrypted_password)
    if not raw_pw:
        raise HTTPException(
            status_code=400,
            detail="Bu hesab hələ şifrə təyin etməyib (istifadəçi /set-password linki ilə şifrə seçdikdə avtomatik sinxron olacaq).",
        )
    res = await provision_mailbox_on_server(
        email_address=mb.email_address, password=raw_pw, full_name=mb.display_name, quota_mb=mb.quota_mb
    )
    mb.provision_status = res.status
    mb.provision_message = res.message[:290]
    db.add(
        EmailProvisionLog(
            tenant_id=mb.tenant_id,
            action="MANUAL_PROVISION_RETRY",
            target_email=mb.email_address,
            driver=res.driver,
            success=res.status == "provisioned",
            detail=res.message,
        )
    )
    await db.commit()
    return {"mailbox": _serialize_mailbox(mb), "result": {"status": res.status, "message": res.message}}


# ============================================================================
# 5. Internal Sync Endpoint (called by 00-admin on Account Create / Set Password / Login)
# ============================================================================
@app.post("/api/v1/email/internal/sync-account", tags=["Internal Sync"])
async def internal_sync_account(
    body: InternalSyncAccountRequest,
    x_internal_sync_secret: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    if config.internal_sync_secret and x_internal_sync_secret != config.internal_sync_secret:
        raise HTTPException(status_code=403, detail="Invalid internal sync secret.")

    email_addr = body.email.strip().lower()
    if "@" not in email_addr:
        return {"synced": False, "reason": "invalid_email"}
    domain = email_addr.split("@", 1)[1]

    # Ensure domain row exists for custom domains too
    dom_row = (await db.execute(select(EmailDomain).where(EmailDomain.domain == domain))).scalar_one_or_none()
    if not dom_row:
        db.add(
            EmailDomain(
                tenant_id=body.tenant_id,
                company_name=body.company_name,
                domain=domain,
                is_platform_default=(domain == config.mail_default_domain),
                mx_host=config.mail_server_mx,
                status="active" if domain == config.mail_default_domain else "pending_dns",
                provision_message="Hesab yaradılarkən avtomatik əlavə edildi.",
            )
        )

    mb = (await db.execute(select(EmailMailbox).where(EmailMailbox.email_address == email_addr))).scalar_one_or_none()
    is_new = mb is None
    if is_new:
        mb = EmailMailbox(
            tenant_id=body.tenant_id,
            user_id=body.user_id,
            company_name=body.company_name,
            display_name=body.full_name,
            email_address=email_addr,
            domain=domain,
            role_code=body.role_code,
            imap_host=config.mail_imap_host,
            imap_port=config.mail_imap_port,
            imap_ssl=config.mail_imap_ssl,
            smtp_host=config.mail_smtp_host,
            smtp_port=config.mail_smtp_port,
            smtp_starttls=config.mail_smtp_starttls,
            smtp_ssl=config.mail_smtp_ssl,
            is_active=body.is_active,
        )
        db.add(mb)
    else:
        mb.user_id = body.user_id
        mb.company_name = body.company_name
        mb.display_name = body.full_name
        mb.role_code = body.role_code
        mb.is_active = body.is_active

    prov_detail = "Qeydə alındı."
    if body.raw_password:
        mb.encrypted_password = encrypt_secret(body.raw_password)
        if body.event in ("password_updated", "account_created"):
            if body.event == "password_updated" and mb.provision_status == "provisioned":
                res = await sync_password_on_server(email_address=email_addr, new_password=body.raw_password)
            else:
                res = await provision_mailbox_on_server(
                    email_address=email_addr,
                    password=body.raw_password,
                    full_name=body.full_name,
                    quota_mb=mb.quota_mb,
                )
            mb.provision_status = res.status
            mb.provision_message = res.message[:290]
            prov_detail = res.message
        elif body.event == "login_sync":
            mb.provision_status = "provisioned"
            mb.provision_message = "mail.uyol.app girişi ilə təsdiqləndi və Webmail sinxron edildi."
            prov_detail = mb.provision_message

    db.add(
        EmailProvisionLog(
            tenant_id=body.tenant_id,
            action=f"SYNC_{body.event.upper()}",
            target_email=email_addr,
            driver=config.mail_provisioner_type,
            success=True,
            detail=prov_detail,
        )
    )
    await db.commit()
    return {"synced": True, "mailbox_id": mb.id, "provision_status": mb.provision_status}

from __future__ import annotations

import hashlib
import hmac
import secrets
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.config import config

PBKDF2_ITERATIONS = 310_000


def hash_password(plain_password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    try:
        algo, iters_str, salt, expected_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iters_str)
        dk = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt.encode("utf-8"), iters)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def generate_opaque_token() -> tuple[str, str]:
    """Returns (raw_token, sha256_hex_hash)."""
    raw = secrets.token_urlsafe(40)
    return raw, hash_token(raw)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def send_password_setup_email(
    *,
    recipient_email: str,
    recipient_name: str,
    company_name: str,
    role_label: str,
    action_url: str,
    purpose: str = "invite",
) -> tuple[str, str, str, str]:
    """
    Sends a branded HTML + plaintext email if SMTP is configured in environment variables;
    always returns (subject, body_text, delivery_status, delivery_error) so the email is
    also persisted in AdminEmailOutbox for auditing and instant local testing.
    """
    is_reset = purpose == "reset"
    subject = (
        f"U YOL ERP — Şifrə Sıfırlama Linki ({company_name})"
        if is_reset
        else f"U YOL ERP — Hesabınız Yaradıldı: Şifrə Təyin Edin ({company_name})"
    )
    intro = (
        f"Hörmətli {recipient_name}, şifrənizi yeniləmək üçün aşağıdakı birdəfəlik linkə klikləyin."
        if is_reset
        else f"Hörmətli {recipient_name}, {company_name} üçün U YOL ERP hesabınız ({role_label}) yaradıldı. Giriş etmək üçün aşağıdakı linkə klikləyərək öz şifrənizi təyin edin."
    )
    body_text = (
        f"{intro}\n\n"
        f"Şifrə təyin etmə linki (48 saat etibarlıdır):\n{action_url}\n\n"
        f"E-poçt: {recipient_email}\n"
        f"Rol: {role_label}\n\n"
        f"— U YOL Logistics ERP Təhlükəsizlik Sistemi"
    )
    html_body = f"""
    <div style="font-family:Poppins,Arial,sans-serif;background:#F2F2F7;padding:24px;">
      <div style="max-width:560px;margin:0 auto;background:#FCFCFC;border-radius:14px;overflow:hidden;border:1px solid #E6E6E6;">
        <div style="background:#1E1E1E;color:#F2F2F2;padding:20px 24px;">
          <div style="color:#DDF32C;font-weight:700;font-size:18px;">U YOL ERP</div>
          <div style="font-size:12px;color:#CCCCCC;margin-top:4px;">{company_name} · Hesab Aktivləşdirmə</div>
        </div>
        <div style="padding:24px;color:#1E1E1E;font-size:14px;line-height:1.6;">
          <p>{intro}</p>
          <p style="margin:22px 0;">
            <a href="{action_url}" style="display:inline-block;background:#DDF32C;color:#1E1E1E;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:10px;">
              Şifrəni Təyin Et
            </a>
          </p>
          <p style="font-size:12px;color:#555555;">Link açılmırsa, brauzerə kopyalayın:<br/><code>{action_url}</code></p>
          <p style="font-size:11px;color:#888888;margin-top:18px;">Bu link birdəfəlikdir və 48 saat ərzində etibarlıdır.</p>
        </div>
      </div>
    </div>
    """

    if not config.smtp_host:
        return subject, body_text, "outbox_ready", ""

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = config.smtp_from
        msg["To"] = recipient_email
        msg.attach(MIMEText(body_text, "plain", "utf-8"))
        msg.attach(MIMEText(html_body, "html", "utf-8"))

        with smtplib.SMTP(config.smtp_host, config.smtp_port, timeout=8) as server:
            if config.smtp_use_tls:
                server.starttls()
            if config.smtp_user:
                server.login(config.smtp_user, config.smtp_password)
            server.sendmail(config.smtp_from, [recipient_email], msg.as_string())
        return subject, body_text, "smtp_sent", ""
    except Exception as exc:
        return subject, body_text, "smtp_failed", str(exc)[:280]

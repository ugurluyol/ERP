from __future__ import annotations

import email
import imaplib
import re
import smtplib
import ssl
from dataclasses import dataclass
from datetime import datetime, timezone
from email.header import decode_header
from email.message import Message
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr, formatdate, make_msgid, parseaddr, parsedate_to_datetime
from typing import Any


@dataclass
class MailCredentials:
    email_address: str
    password: str
    display_name: str = ""
    imap_host: str = "mail.uyol.app"
    imap_port: int = 993
    imap_ssl: bool = True
    smtp_host: str = "mail.uyol.app"
    smtp_port: int = 587
    smtp_starttls: bool = True
    smtp_ssl: bool = False


class MailConnectionError(Exception):
    pass


def _decode_mime_words(raw: str | None) -> str:
    if not raw:
        return ""
    parts = decode_header(raw)
    out: list[str] = []
    for chunk, charset in parts:
        if isinstance(chunk, bytes):
            enc = charset or "utf-8"
            try:
                out.append(chunk.decode(enc, errors="replace"))
            except LookupError:
                out.append(chunk.decode("utf-8", errors="replace"))
        else:
            out.append(str(chunk))
    return "".join(out).strip()


def _parse_date_iso(raw: str | None) -> str:
    if not raw:
        return datetime.now(timezone.utc).isoformat()
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return datetime.now(timezone.utc).isoformat()


def _quote_mailbox(name: str) -> str:
    clean = name.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{clean}"'


def _open_imap(creds: MailCredentials, timeout: int = 15) -> imaplib.IMAP4:
    if not creds.password:
        raise MailConnectionError("Poçt qutusunun şifrəsi qoşulmayıb.")
    try:
        ctx = ssl.create_default_context()
        if creds.imap_ssl:
            conn: imaplib.IMAP4 = imaplib.IMAP4_SSL(creds.imap_host, creds.imap_port, ssl_context=ctx, timeout=timeout)
        else:
            conn = imaplib.IMAP4(creds.imap_host, creds.imap_port, timeout=timeout)
            try:
                conn.starttls(ssl_context=ctx)
            except Exception:
                pass
        conn.login(creds.email_address, creds.password)
        return conn
    except imaplib.IMAP4.error as exc:
        raise MailConnectionError(f"IMAP giriş xətası ({creds.email_address}): {exc}") from exc
    except Exception as exc:
        raise MailConnectionError(f"IMAP serverinə ({creds.imap_host}:{creds.imap_port}) qoşulmaq olmadı: {exc}") from exc


def _classify_folder(name: str, flags: str) -> tuple[str, str]:
    low = name.lower()
    f_low = flags.lower()
    if low == "inbox":
        return "inbox", "Gələnlər"
    if "\\sent" in f_low or low.endswith("sent") or "sent items" in low or "sent messages" in low:
        return "sent", "Göndərilənlər"
    if "\\drafts" in f_low or low.endswith("drafts") or "draft" in low:
        return "drafts", "Qaralamalar"
    if "\\junk" in f_low or "junk" in low or "spam" in low:
        return "spam", "Spam"
    if "\\trash" in f_low or "trash" in low or "deleted" in low:
        return "trash", "Zibil Qutusu"
    if "\\archive" in f_low or "archive" in low:
        return "archive", "Arxiv"
    return "custom", name


def _parse_imap_list_line(line: bytes) -> tuple[str, str] | None:
    text = line.decode("utf-8", errors="replace")
    m = re.match(r'^\(([^)]*)\)\s+"?([^"\s]+)"?\s+(.+)$', text)
    if not m:
        return None
    flags, _delim, raw_name = m.group(1), m.group(2), m.group(3).strip()
    if raw_name.startswith('"') and raw_name.endswith('"'):
        raw_name = raw_name[1:-1]
    return raw_name, flags


def test_mail_connection(creds: MailCredentials) -> dict[str, Any]:
    """Tests both IMAP (993) and SMTP (587) authentication against mail.uyol.app."""
    imap_ok = False
    smtp_ok = False
    imap_err = ""
    smtp_err = ""

    try:
        conn = _open_imap(creds, timeout=12)
        try:
            conn.logout()
        except Exception:
            pass
        imap_ok = True
    except Exception as exc:
        imap_err = str(exc)

    try:
        ctx = ssl.create_default_context()
        if creds.smtp_ssl:
            with smtplib.SMTP_SSL(creds.smtp_host, creds.smtp_port, context=ctx, timeout=12) as server:
                server.login(creds.email_address, creds.password)
        else:
            with smtplib.SMTP(creds.smtp_host, creds.smtp_port, timeout=12) as server:
                server.ehlo()
                if creds.smtp_starttls:
                    server.starttls(context=ctx)
                    server.ehlo()
                server.login(creds.email_address, creds.password)
        smtp_ok = True
    except Exception as exc:
        smtp_err = str(exc)

    return {
        "ok": imap_ok and smtp_ok,
        "imap_ok": imap_ok,
        "smtp_ok": smtp_ok,
        "imap_error": imap_err,
        "smtp_error": smtp_err,
    }


def list_folders(creds: MailCredentials) -> list[dict[str, Any]]:
    conn = _open_imap(creds)
    try:
        typ, data = conn.list()
        if typ != "OK" or not data:
            return []
        folders: list[dict[str, Any]] = []
        seen_names: set[str] = set()
        for raw_line in data:
            if not isinstance(raw_line, bytes):
                continue
            parsed = _parse_imap_list_line(raw_line)
            if not parsed:
                continue
            name, flags = parsed
            if "\\noselect" in flags.lower() or name in seen_names:
                continue
            seen_names.add(name)
            role, label = _classify_folder(name, flags)
            total = 0
            unread = 0
            try:
                st_typ, st_data = conn.status(_quote_mailbox(name), "(MESSAGES UNSEEN)")
                if st_typ == "OK" and st_data and isinstance(st_data[0], bytes):
                    st_txt = st_data[0].decode("utf-8", errors="replace")
                    m_tot = re.search(r"MESSAGES\s+(\d+)", st_txt)
                    m_unr = re.search(r"UNSEEN\s+(\d+)", st_txt)
                    if m_tot:
                        total = int(m_tot.group(1))
                    if m_unr:
                        unread = int(m_unr.group(1))
            except Exception:
                pass
            folders.append(
                {
                    "name": name,
                    "role": role,
                    "label": label,
                    "total": total,
                    "unread": unread,
                }
            )
        order = {"inbox": 0, "sent": 1, "drafts": 2, "archive": 3, "spam": 4, "trash": 5, "custom": 6}
        folders.sort(key=lambda f: (order.get(f["role"], 9), f["name"].lower()))
        return folders
    finally:
        try:
            conn.logout()
        except Exception:
            pass


def _find_folder_by_role(conn: imaplib.IMAP4, target_role: str) -> str | None:
    typ, data = conn.list()
    if typ != "OK" or not data:
        return None
    for raw_line in data:
        if not isinstance(raw_line, bytes):
            continue
        parsed = _parse_imap_list_line(raw_line)
        if not parsed:
            continue
        name, flags = parsed
        if "\\noselect" in flags.lower():
            continue
        role, _ = _classify_folder(name, flags)
        if role == target_role:
            return name
    return None


def list_messages(
    creds: MailCredentials,
    *,
    folder: str = "INBOX",
    page: int = 1,
    page_size: int = 25,
    query: str = "",
    unread_only: bool = False,
) -> dict[str, Any]:
    conn = _open_imap(creds)
    try:
        sel_typ, _ = conn.select(_quote_mailbox(folder), readonly=True)
        if sel_typ != "OK":
            raise MailConnectionError(f"Qovluq açılmadı: {folder}")

        criteria: list[str] = []
        if unread_only:
            criteria.append("UNSEEN")
        q = query.strip()
        if q:
            safe_q = q.replace('"', "")
            # Search across subject/from/text (ASCII-safe criteria)
            if safe_q.isascii():
                criteria.append(f'OR (OR (SUBJECT "{safe_q}") (FROM "{safe_q}")) (TEXT "{safe_q}")')
        search_expr = " ".join(criteria) if criteria else "ALL"

        typ, data = conn.uid("SEARCH", None, search_expr)
        if typ != "OK" or not data or not data[0]:
            return {"folder": folder, "total": 0, "page": page, "page_size": page_size, "messages": []}

        all_uids = data[0].decode("ascii", errors="ignore").split()
        # Newest UIDs first
        all_uids.reverse()
        total = len(all_uids)
        start = max(0, (page - 1) * page_size)
        page_uids = all_uids[start : start + page_size]
        if not page_uids:
            return {"folder": folder, "total": total, "page": page, "page_size": page_size, "messages": []}

        uid_set = ",".join(page_uids)
        ftyp, fdata = conn.uid(
            "FETCH",
            uid_set,
            "(UID FLAGS RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID CONTENT-TYPE)])",
        )
        if ftyp != "OK" or not fdata:
            return {"folder": folder, "total": total, "page": page, "page_size": page_size, "messages": []}

        by_uid: dict[str, dict[str, Any]] = {}
        for item in fdata:
            if not isinstance(item, tuple) or len(item) < 2:
                continue
            meta_bytes, hdr_bytes = item[0], item[1]
            meta_str = meta_bytes.decode("utf-8", errors="replace")
            m_uid = re.search(r"UID\s+(\d+)", meta_str)
            if not m_uid:
                continue
            uid = m_uid.group(1)
            m_flags = re.search(r"FLAGS\s+\(([^)]*)\)", meta_str)
            flags_str = m_flags.group(1) if m_flags else ""
            m_size = re.search(r"RFC822\.SIZE\s+(\d+)", meta_str)
            size_bytes = int(m_size.group(1)) if m_size else 0

            msg = email.message_from_bytes(hdr_bytes)
            from_name, from_addr = parseaddr(_decode_mime_words(msg.get("From")))
            to_raw = _decode_mime_words(msg.get("To"))
            subject = _decode_mime_words(msg.get("Subject")) or "(Mövzusuz)"
            ctype = (msg.get("Content-Type") or "").lower()

            # Client-side filter fallback for non-ASCII Azerbaijani queries
            if q and not q.isascii():
                hay = f"{from_name} {from_addr} {to_raw} {subject}".lower()
                if q.lower() not in hay:
                    continue

            by_uid[uid] = {
                "uid": uid,
                "folder": folder,
                "from_name": from_name or from_addr,
                "from_email": from_addr,
                "to": to_raw,
                "subject": subject,
                "date": _parse_date_iso(msg.get("Date")),
                "message_id": (msg.get("Message-ID") or "").strip(),
                "is_read": "\\Seen" in flags_str,
                "is_starred": "\\Flagged" in flags_str,
                "has_attachments": "multipart/mixed" in ctype or "multipart/related" in ctype,
                "size_bytes": size_bytes,
            }

        ordered = [by_uid[u] for u in page_uids if u in by_uid]
        return {
            "folder": folder,
            "total": total,
            "page": page,
            "page_size": page_size,
            "messages": ordered,
        }
    finally:
        try:
            conn.logout()
        except Exception:
            pass


def _extract_parts(msg: Message) -> tuple[str, str, list[dict[str, Any]]]:
    text_parts: list[str] = []
    html_parts: list[str] = []
    attachments: list[dict[str, Any]] = []

    if not msg.is_multipart():
        payload = msg.get_payload(decode=True) or b""
        charset = msg.get_content_charset() or "utf-8"
        decoded = payload.decode(charset, errors="replace")
        if msg.get_content_type() == "text/html":
            html_parts.append(decoded)
        else:
            text_parts.append(decoded)
        return "\n".join(text_parts), "\n".join(html_parts), attachments

    part_idx = 0
    for part in msg.walk():
        if part.is_multipart():
            continue
        part_idx += 1
        ctype = part.get_content_type()
        disp = (part.get("Content-Disposition") or "").lower()
        filename = _decode_mime_words(part.get_filename())
        payload = part.get_payload(decode=True) or b""

        if filename or "attachment" in disp:
            attachments.append(
                {
                    "part_index": part_idx,
                    "filename": filename or f"attachment-{part_idx}",
                    "content_type": ctype,
                    "size_bytes": len(payload),
                }
            )
            continue

        charset = part.get_content_charset() or "utf-8"
        try:
            decoded = payload.decode(charset, errors="replace")
        except LookupError:
            decoded = payload.decode("utf-8", errors="replace")

        if ctype == "text/html":
            html_parts.append(decoded)
        elif ctype == "text/plain":
            text_parts.append(decoded)

    return "\n".join(text_parts), "\n".join(html_parts), attachments


def get_message_detail(creds: MailCredentials, *, folder: str, uid: str) -> dict[str, Any]:
    conn = _open_imap(creds)
    try:
        sel_typ, _ = conn.select(_quote_mailbox(folder), readonly=False)
        if sel_typ != "OK":
            raise MailConnectionError(f"Qovluq açılmadı: {folder}")

        ftyp, fdata = conn.uid("FETCH", uid, "(FLAGS RFC822)")
        if ftyp != "OK" or not fdata or not isinstance(fdata[0], tuple):
            raise MailConnectionError("Məktub tapılmadı.")

        meta_str = fdata[0][0].decode("utf-8", errors="replace")
        raw_bytes = fdata[0][1]
        m_flags = re.search(r"FLAGS\s+\(([^)]*)\)", meta_str)
        flags_str = m_flags.group(1) if m_flags else ""

        # Mark as Seen when opened
        if "\\Seen" not in flags_str:
            try:
                conn.uid("STORE", uid, "+FLAGS", "(\\Seen)")
            except Exception:
                pass

        msg = email.message_from_bytes(raw_bytes)
        from_name, from_addr = parseaddr(_decode_mime_words(msg.get("From")))
        body_text, body_html, attachments = _extract_parts(msg)

        return {
            "uid": uid,
            "folder": folder,
            "from_name": from_name or from_addr,
            "from_email": from_addr,
            "to": _decode_mime_words(msg.get("To")),
            "cc": _decode_mime_words(msg.get("Cc")),
            "reply_to": _decode_mime_words(msg.get("Reply-To")),
            "subject": _decode_mime_words(msg.get("Subject")) or "(Mövzusuz)",
            "date": _parse_date_iso(msg.get("Date")),
            "message_id": (msg.get("Message-ID") or "").strip(),
            "is_read": True,
            "is_starred": "\\Flagged" in flags_str,
            "body_text": body_text,
            "body_html": body_html,
            "attachments": attachments,
        }
    finally:
        try:
            conn.logout()
        except Exception:
            pass


def get_attachment_bytes(creds: MailCredentials, *, folder: str, uid: str, part_index: int) -> tuple[str, str, bytes]:
    conn = _open_imap(creds)
    try:
        sel_typ, _ = conn.select(_quote_mailbox(folder), readonly=True)
        if sel_typ != "OK":
            raise MailConnectionError(f"Qovluq açılmadı: {folder}")
        ftyp, fdata = conn.uid("FETCH", uid, "(RFC822)")
        if ftyp != "OK" or not fdata or not isinstance(fdata[0], tuple):
            raise MailConnectionError("Məktub tapılmadı.")
        msg = email.message_from_bytes(fdata[0][1])
        idx = 0
        for part in msg.walk():
            if part.is_multipart():
                continue
            idx += 1
            if idx == part_index:
                fname = _decode_mime_words(part.get_filename()) or f"attachment-{idx}"
                ctype = part.get_content_type() or "application/octet-stream"
                data = part.get_payload(decode=True) or b""
                return fname, ctype, data
        raise MailConnectionError("Əlavə fayl tapılmadı.")
    finally:
        try:
            conn.logout()
        except Exception:
            pass


def mutate_message(
    creds: MailCredentials, *, folder: str, uid: str, action: str, target_folder: str | None = None
) -> dict[str, Any]:
    conn = _open_imap(creds)
    try:
        sel_typ, _ = conn.select(_quote_mailbox(folder), readonly=False)
        if sel_typ != "OK":
            raise MailConnectionError(f"Qovluq açılmadı: {folder}")

        if action == "mark_read":
            conn.uid("STORE", uid, "+FLAGS", "(\\Seen)")
        elif action == "mark_unread":
            conn.uid("STORE", uid, "-FLAGS", "(\\Seen)")
        elif action == "star":
            conn.uid("STORE", uid, "+FLAGS", "(\\Flagged)")
        elif action == "unstar":
            conn.uid("STORE", uid, "-FLAGS", "(\\Flagged)")
        elif action == "delete":
            trash = _find_folder_by_role(conn, "trash")
            if trash and trash.lower() != folder.lower():
                conn.uid("COPY", uid, _quote_mailbox(trash))
            conn.uid("STORE", uid, "+FLAGS", "(\\Deleted)")
            conn.expunge()
        elif action == "move":
            dest = target_folder or _find_folder_by_role(conn, "archive") or "INBOX"
            conn.uid("COPY", uid, _quote_mailbox(dest))
            conn.uid("STORE", uid, "+FLAGS", "(\\Deleted)")
            conn.expunge()
        else:
            raise MailConnectionError(f"Naməlum əməliyyat: {action}")

        return {"ok": True, "action": action, "uid": uid}
    finally:
        try:
            conn.logout()
        except Exception:
            pass


def send_mail_smtp(
    creds: MailCredentials,
    *,
    to_addrs: list[str],
    cc_addrs: list[str],
    bcc_addrs: list[str],
    subject: str,
    body_text: str,
    body_html: str = "",
    in_reply_to: str = "",
    attachments: list[tuple[str, str, bytes]] | None = None,
) -> dict[str, Any]:
    if not creds.password:
        raise MailConnectionError("Məktub göndərmək üçün poçt qutusunu qoşun.")
    all_rcpts = [a.strip() for a in (to_addrs + cc_addrs + bcc_addrs) if a.strip()]
    if not all_rcpts:
        raise MailConnectionError("Ən azı 1 alıcı e-poçt ünvanı daxil edin.")

    msg = MIMEMultipart("mixed")
    msg["From"] = formataddr((creds.display_name or creds.email_address, creds.email_address))
    msg["To"] = ", ".join(a.strip() for a in to_addrs if a.strip())
    if cc_addrs:
        msg["Cc"] = ", ".join(a.strip() for a in cc_addrs if a.strip())
    msg["Subject"] = subject
    msg["Date"] = formatdate(localtime=True)
    msg_id = make_msgid(domain=creds.email_address.split("@")[-1])
    msg["Message-ID"] = msg_id
    if in_reply_to.strip():
        msg["In-Reply-To"] = in_reply_to.strip()
        msg["References"] = in_reply_to.strip()

    alt = MIMEMultipart("alternative")
    alt.attach(MIMEText(body_text or "", "plain", "utf-8"))
    if body_html.strip():
        alt.attach(MIMEText(body_html, "html", "utf-8"))
    msg.attach(alt)

    for fname, ctype, raw in attachments or []:
        part = MIMEApplication(raw, _subtype=(ctype.split("/")[-1] if "/" in ctype else "octet-stream"))
        part.add_header("Content-Disposition", "attachment", filename=fname)
        msg.attach(part)

    raw_bytes = msg.as_bytes()
    ctx = ssl.create_default_context()
    try:
        if creds.smtp_ssl:
            with smtplib.SMTP_SSL(creds.smtp_host, creds.smtp_port, context=ctx, timeout=20) as server:
                server.login(creds.email_address, creds.password)
                server.sendmail(creds.email_address, all_rcpts, raw_bytes)
        else:
            with smtplib.SMTP(creds.smtp_host, creds.smtp_port, timeout=20) as server:
                server.ehlo()
                if creds.smtp_starttls:
                    server.starttls(context=ctx)
                    server.ehlo()
                server.login(creds.email_address, creds.password)
                server.sendmail(creds.email_address, all_rcpts, raw_bytes)
    except Exception as exc:
        raise MailConnectionError(f"SMTP göndəriş xətası ({creds.smtp_host}:{creds.smtp_port}): {exc}") from exc

    # Best-effort copy into IMAP Sent folder so it appears in both ERP and Roundcube
    saved_to_sent = False
    try:
        conn = _open_imap(creds, timeout=10)
        try:
            sent_folder = _find_folder_by_role(conn, "sent") or "Sent"
            conn.append(_quote_mailbox(sent_folder), "\\Seen", imaplib.Time2Internaldate(datetime.now(timezone.utc).timestamp()), raw_bytes)
            saved_to_sent = True
        finally:
            try:
                conn.logout()
            except Exception:
                pass
    except Exception:
        pass

    return {"sent": True, "message_id": msg_id, "recipients": all_rcpts, "saved_to_sent": saved_to_sent}

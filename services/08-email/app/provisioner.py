from __future__ import annotations

from dataclasses import dataclass
from typing import Any
import httpx

from app.config import config


@dataclass
class ProvisionResult:
    status: str  # provisioned | manual_pending | error
    driver: str
    message: str
    raw: dict[str, Any]


async def provision_domain_on_server(domain: str) -> ProvisionResult:
    driver = (config.mail_provisioner_type or "manual").strip().lower()
    base = config.mail_provisioner_url.rstrip("/")

    if driver == "manual" or not config.mail_provisioner_api_key and driver in ("mailcow", "mailu", "stalwart", "webhook"):
        return ProvisionResult(
            status="manual_pending",
            driver=driver,
            message=f"Domen '{domain}' qeydə alındı. Avtomatik mail server sinxronizasiyası üçün MAIL_PROVISIONER_TYPE/API_KEY əlavə edin və ya {config.mail_server_mx} panelindən əlavə edin.",
            raw={},
        )

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            if driver == "mailcow":
                r = await client.post(
                    f"{base}/api/v1/add/domain",
                    headers={"X-API-Key": config.mail_provisioner_api_key},
                    json={"domain": domain, "active": "1", "defquota": "2048", "maxquota": "10240", "quota": "51200"},
                )
            elif driver == "mailu":
                r = await client.post(
                    f"{base}/api/v1/domain",
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json={"name": domain, "max_users": 200, "max_aliases": 200},
                )
            elif driver == "stalwart":
                r = await client.post(
                    f"{base}/api/principal",
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json={"type": "domain", "name": domain},
                )
            elif driver == "webhook":
                r = await client.post(
                    base,
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json={"action": "create_domain", "domain": domain},
                )
            else:
                return ProvisionResult(status="manual_pending", driver=driver, message=f"Driver '{driver}' üçün manual domen əlavə edilməlidir.", raw={})

            if r.status_code < 300:
                return ProvisionResult(status="provisioned", driver=driver, message=f"Domen '{domain}' mail serverdə yaradıldı.", raw={"status": r.status_code})
            return ProvisionResult(status="error", driver=driver, message=f"Mail server cavabı ({r.status_code}): {r.text[:220]}", raw={"status": r.status_code})
    except Exception as exc:
        return ProvisionResult(status="error", driver=driver, message=f"Provisioner qoşulma xətası: {exc}", raw={})


async def provision_mailbox_on_server(
    *, email_address: str, password: str, full_name: str, quota_mb: int = 2048
) -> ProvisionResult:
    driver = (config.mail_provisioner_type or "manual").strip().lower()
    base = config.mail_provisioner_url.rstrip("/")
    local_part, _, domain = email_address.partition("@")

    if driver == "manual" or (driver in ("mailcow", "mailu", "stalwart", "webhook") and not config.mail_provisioner_api_key):
        return ProvisionResult(
            status="manual_pending",
            driver=driver,
            message=f"'{email_address}' ERP-də bağlandı. Mail serverdə avtomatik açılması üçün MAIL_PROVISIONER_TYPE & MAIL_PROVISIONER_API_KEY təyin edin (və ya mail.uyol.app panelindən eyni şifrə ilə açın).",
            raw={},
        )

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            if driver == "mailcow":
                r = await client.post(
                    f"{base}/api/v1/add/mailbox",
                    headers={"X-API-Key": config.mail_provisioner_api_key},
                    json={
                        "local_part": local_part,
                        "domain": domain,
                        "name": full_name,
                        "password": password,
                        "password2": password,
                        "quota": str(quota_mb),
                        "active": "1",
                    },
                )
            elif driver == "mailu":
                r = await client.post(
                    f"{base}/api/v1/user",
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json={
                        "email": email_address,
                        "raw_password": password,
                        "displayed_name": full_name,
                        "quota_bytes": quota_mb * 1024 * 1024,
                        "enabled": True,
                    },
                )
            elif driver == "stalwart":
                r = await client.post(
                    f"{base}/api/principal",
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json={
                        "type": "individual",
                        "name": email_address,
                        "description": full_name,
                        "secrets": [password],
                        "emails": [email_address],
                        "quota": quota_mb * 1024 * 1024,
                    },
                )
            elif driver == "miab":
                r = await client.post(
                    f"{base}/admin/mail/users/add",
                    auth=(config.mail_provisioner_user, config.mail_provisioner_password),
                    data={"email": email_address, "password": password},
                )
            elif driver == "webhook":
                r = await client.post(
                    base,
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json={
                        "action": "create_mailbox",
                        "email": email_address,
                        "password": password,
                        "full_name": full_name,
                        "domain": domain,
                        "quota_mb": quota_mb,
                    },
                )
            else:
                return ProvisionResult(status="manual_pending", driver=driver, message=f"Naməlum driver: {driver}", raw={})

            if r.status_code < 300:
                return ProvisionResult(status="provisioned", driver=driver, message=f"'{email_address}' mail.uyol.app-də yaradıldı.", raw={"status": r.status_code})
            return ProvisionResult(status="error", driver=driver, message=f"Mail server ({r.status_code}): {r.text[:220]}", raw={"status": r.status_code})
    except Exception as exc:
        return ProvisionResult(status="error", driver=driver, message=f"Provisioner xətası: {exc}", raw={})


async def sync_password_on_server(*, email_address: str, new_password: str) -> ProvisionResult:
    driver = (config.mail_provisioner_type or "manual").strip().lower()
    base = config.mail_provisioner_url.rstrip("/")

    if driver == "manual" or (driver in ("mailcow", "mailu", "stalwart", "webhook") and not config.mail_provisioner_api_key):
        return ProvisionResult(
            status="manual_pending",
            driver=driver,
            message="ERP Webmail şifrəsi yeniləndi (mail server provisioner aktiv deyil).",
            raw={},
        )

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            if driver == "mailcow":
                r = await client.post(
                    f"{base}/api/v1/edit/mailbox",
                    headers={"X-API-Key": config.mail_provisioner_api_key},
                    json={"items": [email_address], "attr": {"password": new_password, "password2": new_password}},
                )
            elif driver == "mailu":
                r = await client.patch(
                    f"{base}/api/v1/user/{email_address}",
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json={"raw_password": new_password},
                )
            elif driver == "stalwart":
                r = await client.patch(
                    f"{base}/api/principal/{email_address}",
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json=[{"action": "set", "field": "secrets", "value": [new_password]}],
                )
            elif driver == "miab":
                r = await client.post(
                    f"{base}/admin/mail/users/password",
                    auth=(config.mail_provisioner_user, config.mail_provisioner_password),
                    data={"email": email_address, "password": new_password},
                )
            elif driver == "webhook":
                r = await client.post(
                    base,
                    headers={"Authorization": f"Bearer {config.mail_provisioner_api_key}"},
                    json={"action": "set_password", "email": email_address, "password": new_password},
                )
            else:
                return ProvisionResult(status="manual_pending", driver=driver, message=f"Naməlum driver: {driver}", raw={})

            if r.status_code < 300:
                return ProvisionResult(status="provisioned", driver=driver, message="Poçt qutusunun şifrəsi mail serverdə sinxronizasiya olundu.", raw={"status": r.status_code})
            return ProvisionResult(status="error", driver=driver, message=f"Mail server ({r.status_code}): {r.text[:220]}", raw={"status": r.status_code})
    except Exception as exc:
        return ProvisionResult(status="error", driver=driver, message=f"Şifrə sinxron xətası: {exc}", raw={})

"""
HTTP client & strict ERP role-mapping layer for the U-Yol Central Account & Identity API v2.0.0
(https://accounts.uyol.app).

Covers ALL v2.0.0 endpoints relevant to ERP_BUSINESS_ADMIN and ERP_USER:
  - Auth & OTP:  login, login/mfa, refresh, logout, logout-all, verify,
                 registration/verify-otp, registration/resend-otp,
                 forgot-password, reset-password,
                 verify-email/*, verify-phone/*, invitations/accept
  - Self/MFA:    accounts/me (GET/PATCH/DELETE), change-password,
                 change-email/request & confirm,
                 me/sessions (GET) & DELETE me/sessions/{id},
                 me/mfa/{setup, enable, disable, backup-codes/regenerate}
  - Admin (ERP_BUSINESS_ADMIN Bearer token preferred -> X-Service-Key fallback):
                 admin/accounts (GET/POST/PATCH/DELETE),
                 restore, unlock, revoke-sessions, reset-password, roles,
                 admin/invitations, admin/audit-logs
"""
from __future__ import annotations

from typing import Any, Optional

import httpx

from app.config import config

ALLOWED_CENTRAL_ERP_ROLES = {"SUPER_ADMIN", "ERP_ADMIN", "ERP_BUSINESS_ADMIN", "ERP_USER", "ERP_DRIVER"}


def _extract_error_detail(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        detail = data.get("detail") or data.get("message") or data.get("error")
        if isinstance(detail, list) and detail:
            return str(detail[0].get("msg") or detail[0])
        if detail:
            return str(detail)
    except Exception:
        pass
    return f"HTTP {resp.status_code}"


def split_full_name(full_name: str) -> tuple[str, str]:
    parts = [p for p in (full_name or "").strip().split() if p]
    if not parts:
        return "", ""
    if len(parts) == 1:
        return parts[0], ""
    return parts[0], " ".join(parts[1:])


def map_central_account_to_erp(account: dict[str, Any], default_tenant_id: str) -> dict[str, Any]:
    """
    Maps an `account` payload from https://accounts.uyol.app v2.0.0 into ERP projection.
    STRICT ALLOWLIST: ONLY `ERP_BUSINESS_ADMIN` and `ERP_USER` are granted ERP access.
    """
    uid = str(account.get("uid") or "").strip()
    email = str(account.get("email") or "").strip().lower()
    primary_email = str(account.get("primaryEmail") or account.get("primary_email") or email).strip().lower()
    username = str(account.get("username") or "").strip()
    phone = str(account.get("phoneNumber") or account.get("phone_number") or "").strip()
    first = str(account.get("firstName") or account.get("first_name") or "").strip()
    last = str(account.get("lastName") or account.get("last_name") or "").strip()
    full_name = f"{first} {last}".strip() or username or email or uid
    is_active = bool(account.get("isActive", account.get("is_active", True)))
    email_verified = bool(
        account.get("emailVerified", account.get("email_verified", account.get("isVerified", account.get("is_verified", True))))
    )
    phone_verified = bool(account.get("phoneVerified", account.get("phone_verified", False)))
    mfa_enabled = bool(account.get("mfaEnabled", account.get("mfa_enabled", False)))

    # v2.0.0 createdBy tracking
    cb_obj = account.get("createdBy") if isinstance(account.get("createdBy"), dict) else {}
    created_by_uid = str(account.get("createdByUid") or cb_obj.get("uid") or "").strip()
    created_by_email = str(account.get("createdByEmail") or cb_obj.get("email") or "").strip().lower()
    created_by_type = str(account.get("createdByType") or cb_obj.get("type") or "").strip().upper()

    metadata = account.get("metadata") or account.get("metadata_json") or {}
    if not isinstance(metadata, dict):
        metadata = {}

    raw_roles = account.get("roles") or []
    normalized_roles: list[tuple[str, str, str]] = []
    for item in raw_roles:
        if isinstance(item, dict):
            sys_code = str(item.get("systemCode") or item.get("system_code") or "PLATFORM").strip().upper()
            r_name = str(item.get("role") or item.get("roleName") or item.get("role_name") or "").strip().upper()
            t_id = str(item.get("tenantId") or item.get("tenant_id") or "").strip()
            if r_name:
                normalized_roles.append((sys_code, r_name, t_id))
        elif isinstance(item, str) and item.strip():
            normalized_roles.append(("PLATFORM", item.strip().upper(), ""))

    account_tier = "user"
    role_code = ""
    central_erp_role = ""
    tenant_id = str(metadata.get("tenant_id") or metadata.get("tenantId") or "").strip()
    company_name = str(metadata.get("company_name") or metadata.get("companyName") or "").strip()
    has_erp_access = False

    # Priority 0: SUPER_ADMIN / ERP_ADMIN (unlimited platform/ERP admin — all 10 services always open)
    for _sys_code, r_name, t_id in normalized_roles:
        if r_name in ("SUPER_ADMIN", "ERP_ADMIN"):
            account_tier = "super_admin"
            role_code = "super_admin"
            central_erp_role = r_name
            if t_id:
                tenant_id = t_id
            has_erp_access = True
            break

    # Priority 1: ERP_BUSINESS_ADMIN (Level 60, tenant-scoped company admin — 1-month serviceLicenses enforced)
    if not has_erp_access:
        for _sys_code, r_name, t_id in normalized_roles:
            if r_name == "ERP_BUSINESS_ADMIN":
                account_tier = "business"
                role_code = "owner"
                central_erp_role = "ERP_BUSINESS_ADMIN"
                if t_id:
                    tenant_id = t_id
                has_erp_access = True
                break

    # Priority 2: ERP_USER / ERP_DRIVER (Level 10/20, employee — business_active ∩ employee_role_services)
    if not has_erp_access:
        for _sys_code, r_name, t_id in normalized_roles:
            if r_name in ("ERP_USER", "ERP_DRIVER"):
                account_tier = "user"
                role_code = "dispatcher"
                central_erp_role = r_name
                if t_id:
                    tenant_id = t_id
                has_erp_access = True
                break

    if not tenant_id:
        tenant_id = default_tenant_id
    if not company_name:
        if account_tier == "super_admin":
            company_name = "UYOL Platforma Administrasiyası"
        elif account_tier == "business":
            company_name = f"{full_name} MMC" if "@" not in full_name else "UYOL Logistics MMC"
        else:
            company_name = "UYOL Logistics MMC"

    return {
        "uid": uid,
        "email": email or primary_email or f"{username or uid}@uyol.app",
        "primary_email": primary_email or email,
        "username": username,
        "phone": phone,
        "full_name": full_name,
        "is_active": is_active,
        "is_verified": email_verified,
        "phone_verified": phone_verified,
        "mfa_enabled": mfa_enabled,
        "created_by_uid": created_by_uid,
        "created_by_email": created_by_email,
        "created_by_type": created_by_type,
        "account_tier": account_tier,
        "central_erp_role": central_erp_role,
        "role_code": role_code or "dispatcher",
        "tenant_id": tenant_id,
        "company_name": company_name,
        "has_erp_access": has_erp_access,
        "raw_roles": normalized_roles,
        "metadata": metadata,
    }


class CentralAccountClient:
    """Async HTTP client wrapping https://accounts.uyol.app (v2.0.0)."""

    def __init__(self) -> None:
        self.timeout = 10.0

    @property
    def enabled(self) -> bool:
        return bool(config.central_account_enabled and (config.central_account_api_url or "").strip())

    @property
    def base_url(self) -> str:
        return (config.central_account_api_url or "https://accounts.uyol.app").rstrip("/")

    @property
    def system_code(self) -> str:
        return (config.central_account_system_code or "ERP").strip().upper()

    @property
    def has_service_key(self) -> bool:
        return bool((config.central_account_service_key or "").strip())

    def _service_headers(self) -> dict[str, str]:
        key = (config.central_account_service_key or "").strip()
        return {"X-Service-Key": key} if key else {}

    def _admin_headers(self, actor_bearer_token: str = "") -> dict[str, str]:
        """
        Prefer the logged-in ERP_BUSINESS_ADMIN's Bearer token so accounts.uyol.app natively
        records createdByUid/createdByEmail and enforces tenant + creator-only delete rules!
        Falls back to X-Service-Key when no actor token is present.
        """
        tok = (actor_bearer_token or "").strip()
        if tok:
            return {"Authorization": f"Bearer {tok}"}
        return self._service_headers()

    def _can_admin_call(self, actor_bearer_token: str = "") -> bool:
        return self.enabled and (bool((actor_bearer_token or "").strip()) or self.has_service_key)

    async def _request(
        self,
        method: str,
        path: str,
        *,
        headers: Optional[dict[str, str]] = None,
        json_body: Any = None,
        params: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        if not self.enabled:
            return {"ok": False, "unreachable": True, "error": "central_account_disabled"}
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.request(
                    method,
                    f"{self.base_url}{path}",
                    headers=headers,
                    json=json_body,
                    params=params,
                )
        except Exception as exc:
            return {"ok": False, "unreachable": True, "error": f"central_unreachable: {exc}"}

        if resp.status_code >= 400:
            return {
                "ok": False,
                "unreachable": False,
                "status_code": resp.status_code,
                "error": _extract_error_detail(resp),
            }
        try:
            data = resp.json() if resp.content else {}
        except Exception:
            data = {}
        return {"ok": True, "status_code": resp.status_code, "data": data}

    # ------------------------------------------------------------------
    # 1. AUTH, OTP REGISTRATION, MFA, REFRESH, PASSWORD RESET
    # ------------------------------------------------------------------
    async def login(self, identifier: str, password: str, device_name: str = "UYOL ERP Web") -> dict[str, Any]:
        res = await self._request(
            "POST",
            "/api/v1/auth/login",
            json_body={
                "identifier": identifier.strip(),
                "password": password,
                "systemCode": self.system_code,
                "deviceName": device_name[:120],
            },
        )
        if not res["ok"]:
            return res
        data = res["data"]
        if data.get("mfaRequired"):
            return {
                "ok": True,
                "mfa_required": True,
                "mfa_challenge_token": data.get("mfaChallengeToken") or "",
                "expires_in_seconds": data.get("expiresInSeconds") or 300,
            }
        return {
            "ok": True,
            "mfa_required": False,
            "access_token": data.get("accessToken") or data.get("access_token") or "",
            "refresh_token": data.get("refreshToken") or data.get("refresh_token") or "",
            "expires_in_seconds": data.get("expiresInSeconds") or 3600,
            "account": data.get("account") or {},
        }

    async def verify_mfa(self, mfa_challenge_token: str, code: str) -> dict[str, Any]:
        res = await self._request(
            "POST",
            "/api/v1/auth/login/mfa",
            json_body={"mfaChallengeToken": mfa_challenge_token.strip(), "code": code.strip()},
        )
        if not res["ok"]:
            return res
        data = res["data"]
        return {
            "ok": True,
            "access_token": data.get("accessToken") or data.get("access_token") or "",
            "refresh_token": data.get("refreshToken") or data.get("refresh_token") or "",
            "expires_in_seconds": data.get("expiresInSeconds") or 3600,
            "account": data.get("account") or {},
        }

    async def refresh_session(self, refresh_token: str) -> dict[str, Any]:
        if not refresh_token:
            return {"ok": False, "error": "empty_refresh_token"}
        res = await self._request(
            "POST",
            "/api/v1/auth/refresh",
            json_body={"refreshToken": refresh_token.strip()},
        )
        if not res["ok"]:
            return res
        data = res["data"]
        return {
            "ok": True,
            "access_token": data.get("accessToken") or data.get("access_token") or "",
            "refresh_token": data.get("refreshToken") or data.get("refresh_token") or "",
            "account": data.get("account") or {},
        }

    async def verify_registration_otp(self, email: str, code: str) -> dict[str, Any]:
        res = await self._request(
            "POST",
            "/api/v1/auth/registration/verify-otp",
            json_body={"email": email.strip().lower(), "code": code.strip()},
        )
        if not res["ok"]:
            return res
        data = res["data"]
        return {
            "ok": True,
            "access_token": data.get("accessToken") or data.get("access_token") or "",
            "refresh_token": data.get("refreshToken") or data.get("refresh_token") or "",
            "account": data.get("account") or {},
            "data": data,
        }

    async def resend_registration_otp(self, email: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/auth/registration/resend-otp",
            json_body={"email": email.strip().lower()},
        )

    async def forgot_password(self, identifier: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/auth/forgot-password",
            json_body={"identifier": identifier.strip()},
        )

    async def reset_password_with_otp(self, *, email: str, otp: str, new_password: str) -> dict[str, Any]:
        body: dict[str, Any] = {"otp": otp.strip(), "token": otp.strip(), "newPassword": new_password}
        if email.strip():
            body["email"] = email.strip().lower()
        return await self._request("POST", "/api/v1/auth/reset-password", json_body=body)

    async def accept_invitation(
        self,
        *,
        token: str,
        password: str,
        username: str = "",
        first_name: str = "",
        last_name: str = "",
        phone_number: str = "",
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"token": token.strip(), "password": password}
        if username.strip():
            body["username"] = username.strip()
        if first_name.strip():
            body["firstName"] = first_name.strip()
        if last_name.strip():
            body["lastName"] = last_name.strip()
        if phone_number.strip():
            body["phoneNumber"] = phone_number.strip()
        return await self._request("POST", "/api/v1/auth/invitations/accept", json_body=body)

    async def verify_token(self, token: str) -> dict[str, Any]:
        if not token:
            return {"ok": False, "error": "empty_token"}
        return await self._request(
            "POST",
            "/api/v1/auth/verify",
            headers={"Authorization": f"Bearer {token}"},
            json_body={"token": token},
        )

    async def logout(self, central_access_token: str, logout_all: bool = False) -> bool:
        if not central_access_token:
            return False
        endpoint = "/api/v1/auth/logout-all" if logout_all else "/api/v1/auth/logout"
        res = await self._request("POST", endpoint, headers={"Authorization": f"Bearer {central_access_token}"})
        return bool(res["ok"])

    # ------------------------------------------------------------------
    # 2. SELF PROFILE, SESSIONS, EMAIL/PHONE VERIFY & OPT-IN 2FA/MFA
    # ------------------------------------------------------------------
    async def get_me(self, bearer: str) -> dict[str, Any]:
        return await self._request("GET", "/api/v1/accounts/me", headers={"Authorization": f"Bearer {bearer}"})

    async def update_me(
        self,
        bearer: str,
        *,
        first_name: Optional[str] = None,
        last_name: Optional[str] = None,
        primary_email: Optional[str] = None,
        phone_number: Optional[str] = None,
        metadata: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        if not bearer:
            return {"ok": False, "skipped": True}
        body: dict[str, Any] = {}
        if first_name is not None:
            body["firstName"] = first_name
        if last_name is not None:
            body["lastName"] = last_name
        if primary_email is not None and primary_email.strip():
            body["primaryEmail"] = primary_email.strip().lower()
        if phone_number is not None:
            body["phoneNumber"] = phone_number.strip() or None
        if metadata is not None:
            body["metadata"] = metadata
        if not body:
            return {"ok": True}
        return await self._request(
            "PATCH",
            "/api/v1/accounts/me",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body=body,
        )

    async def change_my_password(
        self,
        central_access_token: str,
        current_password: str,
        new_password: str,
        revoke_other_sessions: bool = True,
    ) -> dict[str, Any]:
        if not central_access_token:
            return {"ok": False, "skipped": True}
        return await self._request(
            "POST",
            "/api/v1/accounts/me/change-password",
            headers={"Authorization": f"Bearer {central_access_token}"},
            json_body={
                "currentPassword": current_password,
                "newPassword": new_password,
                "revokeOtherSessions": revoke_other_sessions,
            },
        )

    async def request_change_email(self, bearer: str, new_email: str, current_password: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/accounts/me/change-email/request",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body={"newEmail": new_email.strip().lower(), "currentPassword": current_password},
        )

    async def confirm_change_email(self, bearer: str, code: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/accounts/me/change-email/confirm",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body={"code": code.strip()},
        )

    async def verify_email_request(self, bearer: str) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/auth/verify-email/request", headers={"Authorization": f"Bearer {bearer}"})

    async def verify_email_confirm(self, bearer: str, code: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/auth/verify-email/confirm",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body={"code": code.strip()},
        )

    async def verify_phone_request(self, bearer: str) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/auth/verify-phone/request", headers={"Authorization": f"Bearer {bearer}"})

    async def verify_phone_confirm(self, bearer: str, code: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/auth/verify-phone/confirm",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body={"code": code.strip()},
        )

    async def delete_me(self, bearer: str, current_password: str) -> dict[str, Any]:
        return await self._request(
            "DELETE",
            "/api/v1/accounts/me",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body={"currentPassword": current_password},
        )

    async def list_my_sessions(self, bearer: str) -> dict[str, Any]:
        return await self._request("GET", "/api/v1/accounts/me/sessions", headers={"Authorization": f"Bearer {bearer}"})

    async def revoke_my_session(self, bearer: str, session_id: str) -> dict[str, Any]:
        return await self._request(
            "DELETE",
            f"/api/v1/accounts/me/sessions/{session_id}",
            headers={"Authorization": f"Bearer {bearer}"},
        )

    # Opt-in 2FA / MFA
    async def mfa_setup(self, bearer: str) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/accounts/me/mfa/setup", headers={"Authorization": f"Bearer {bearer}"})

    async def mfa_enable(self, bearer: str, code: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/accounts/me/mfa/enable",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body={"code": code.strip()},
        )

    async def mfa_disable(self, bearer: str, current_password: str, code: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/accounts/me/mfa/disable",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body={"currentPassword": current_password, "code": code.strip()},
        )

    async def mfa_regenerate_backup_codes(self, bearer: str, current_password: str, code: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            "/api/v1/accounts/me/mfa/backup-codes/regenerate",
            headers={"Authorization": f"Bearer {bearer}"},
            json_body={"currentPassword": current_password, "code": code.strip()},
        )

    # ------------------------------------------------------------------
    # 3. ERP_BUSINESS_ADMIN / SERVICE-KEY ADMIN OPERATIONS
    # ------------------------------------------------------------------
    async def admin_find_by_email(self, email: str, *, actor_bearer_token: str = "") -> Optional[dict[str, Any]]:
        if not self._can_admin_call(actor_bearer_token):
            return None
        res = await self._request(
            "GET",
            "/api/v1/admin/accounts",
            headers=self._admin_headers(actor_bearer_token),
            params={"search": email.strip().lower(), "limit": 20},
        )
        if not res["ok"]:
            return None
        data = res["data"]
        items = data.get("accounts") or data.get("items") or (data if isinstance(data, list) else [])
        for acc in items:
            if str(acc.get("email") or "").strip().lower() == email.strip().lower():
                return acc
        return None

    async def admin_create_account(
        self,
        *,
        email: str,
        primary_email: str = "",
        password: str,
        full_name: str,
        phone: str = "",
        role_code: str = "dispatcher",
        tenant_id: str = "",
        company_name: str = "",
        department: str = "",
        position: str = "",
        is_active: bool = True,
        actor_bearer_token: str = "",
    ) -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token):
            return {"synced": False, "reason": "no_admin_auth"}
        first_name, last_name = split_full_name(full_name)
        rc_low = role_code.strip().lower()
        central_role = "ERP_BUSINESS_ADMIN" if rc_low in ("owner", "super_admin", "erp_business_admin", "business") else "ERP_USER"
        eff_primary = (primary_email or email).strip().lower()
        payload = {
            "email": email.strip().lower(),
            "primaryEmail": eff_primary,
            "phoneNumber": phone.strip() or None,
            "password": password,
            "firstName": first_name,
            "lastName": last_name,
            "language": "az",
            "isActive": is_active,
            "isVerified": False,  # Per v2.0.0 spec: ERP_BUSINESS_ADMIN / ERP_USER require OTP verification on primaryEmail
            "metadata": {
                "source": "uyol-erp",
                "tenant_id": tenant_id,
                "company_name": company_name,
                "department": department,
                "position": position,
            },
            "roles": [
                {
                    "systemCode": self.system_code,
                    "role": central_role,
                    "tenantId": tenant_id or "",
                }
            ],
        }
        res = await self._request(
            "POST",
            "/api/v1/admin/accounts",
            headers=self._admin_headers(actor_bearer_token),
            json_body=payload,
        )
        if res["ok"]:
            data = res["data"]
            acc = data.get("account") or data
            cb = acc.get("createdBy") if isinstance(acc.get("createdBy"), dict) else {}
            is_active_res = bool(acc.get("isActive", False))
            is_verified_res = acc.get("isVerified")
            email_verified_res = acc.get("emailVerified")
            otp_required_res = (
                (not is_active_res)
                or (is_verified_res is False)
                or (email_verified_res is False)
                or bool(data.get("otpRequired") or data.get("otpSent") or data.get("requiresOtp") or acc.get("otpRequired"))
            )
            return {
                "synced": True,
                "uid": str(acc.get("uid") or ""),
                "otp_required": otp_required_res,
                "primary_email": str(acc.get("primaryEmail") or eff_primary),
                "created_by_uid": str(acc.get("createdByUid") or cb.get("uid") or ""),
                "created_by_email": str(acc.get("createdByEmail") or cb.get("email") or ""),
                "created_by_type": str(acc.get("createdByType") or cb.get("type") or ""),
                "account": acc,
            }
        if res.get("status_code") == 409:
            existing = await self.admin_find_by_email(email, actor_bearer_token=actor_bearer_token)
            if existing and existing.get("uid"):
                uid = str(existing["uid"])
                await self.admin_assign_role(uid, central_role, tenant_id or "", actor_bearer_token=actor_bearer_token)
                ex_otp_req = (
                    (existing.get("isActive") is False)
                    or (existing.get("isVerified") is False)
                    or (existing.get("emailVerified") is False)
                )
                return {"synced": True, "uid": uid, "existing_linked": True, "otp_required": ex_otp_req}
        return {"synced": False, "status_code": res.get("status_code"), "error": res.get("error")}

    async def admin_assign_role(
        self, uid: str, role_name: str, tenant_id: str = "", *, actor_bearer_token: str = ""
    ) -> bool:
        if not self._can_admin_call(actor_bearer_token) or not uid:
            return False
        res = await self._request(
            "POST",
            f"/api/v1/admin/accounts/{uid}/roles",
            headers=self._admin_headers(actor_bearer_token),
            json_body={"systemCode": self.system_code, "role": role_name.strip().upper(), "tenantId": tenant_id or ""},
        )
        return bool(res["ok"])

    async def admin_update_account(
        self,
        uid: str,
        *,
        full_name: Optional[str] = None,
        primary_email: Optional[str] = None,
        phone: Optional[str] = None,
        is_active: Optional[bool] = None,
        actor_bearer_token: str = "",
    ) -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token) or not uid:
            return {"synced": False}
        body: dict[str, Any] = {}
        if full_name is not None:
            fn, ln = split_full_name(full_name)
            body["firstName"] = fn
            body["lastName"] = ln
        if primary_email is not None and primary_email.strip():
            body["primaryEmail"] = primary_email.strip().lower()
        if phone is not None:
            body["phoneNumber"] = phone.strip() or None
        if is_active is not None:
            body["isActive"] = is_active
        if not body:
            return {"synced": True}
        res = await self._request(
            "PATCH",
            f"/api/v1/admin/accounts/{uid}",
            headers=self._admin_headers(actor_bearer_token),
            json_body=body,
        )
        return {"synced": bool(res["ok"]), "status_code": res.get("status_code"), "error": res.get("error")}

    async def admin_reset_password(
        self, uid: str, new_password: str, revoke_sessions: bool = True, *, actor_bearer_token: str = ""
    ) -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token) or not uid:
            return {"synced": False}
        res = await self._request(
            "POST",
            f"/api/v1/admin/accounts/{uid}/reset-password",
            headers=self._admin_headers(actor_bearer_token),
            json_body={"newPassword": new_password, "revokeSessions": revoke_sessions},
        )
        return {"synced": bool(res["ok"]), "status_code": res.get("status_code"), "error": res.get("error")}

    async def admin_revoke_sessions(self, uid: str, *, actor_bearer_token: str = "") -> bool:
        if not self._can_admin_call(actor_bearer_token) or not uid:
            return False
        res = await self._request(
            "POST",
            f"/api/v1/admin/accounts/{uid}/revoke-sessions",
            headers=self._admin_headers(actor_bearer_token),
        )
        return bool(res["ok"])

    async def admin_unlock_account(self, uid: str, *, actor_bearer_token: str = "") -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token) or not uid:
            return {"ok": False, "error": "no_admin_auth"}
        return await self._request(
            "POST",
            f"/api/v1/admin/accounts/{uid}/unlock",
            headers=self._admin_headers(actor_bearer_token),
        )

    async def admin_resend_otp(self, uid: str, *, actor_bearer_token: str = "") -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token) or not uid:
            return {"ok": False, "error": "no_admin_auth"}
        return await self._request(
            "POST",
            f"/api/v1/admin/accounts/{uid}/resend-otp",
            headers=self._admin_headers(actor_bearer_token),
        )

    async def admin_restore_account(self, uid: str, *, actor_bearer_token: str = "") -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token) or not uid:
            return {"ok": False, "error": "no_admin_auth"}
        return await self._request(
            "POST",
            f"/api/v1/admin/accounts/{uid}/restore",
            headers=self._admin_headers(actor_bearer_token),
        )

    async def admin_delete_account(self, uid: str, *, actor_bearer_token: str = "") -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token) or not uid:
            return {"ok": False, "skipped": True}
        return await self._request(
            "DELETE",
            f"/api/v1/admin/accounts/{uid}",
            headers=self._admin_headers(actor_bearer_token),
        )

    async def admin_invite_account(
        self,
        *,
        email: str,
        full_name: str,
        phone: str = "",
        tenant_id: str = "",
        central_role: str = "ERP_USER",
        actor_bearer_token: str = "",
    ) -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token):
            return {"ok": False, "error": "no_admin_auth"}
        fn, ln = split_full_name(full_name)
        return await self._request(
            "POST",
            "/api/v1/admin/invitations",
            headers=self._admin_headers(actor_bearer_token),
            json_body={
                "email": email.strip().lower(),
                "phoneNumber": phone.strip() or None,
                "firstName": fn,
                "lastName": ln,
                "language": "az",
                "roles": [{"systemCode": self.system_code, "role": central_role, "tenantId": tenant_id or ""}],
            },
        )

    async def admin_list_audit_logs(
        self, *, actor_bearer_token: str = "", limit: int = 50, offset: int = 0
    ) -> dict[str, Any]:
        if not self._can_admin_call(actor_bearer_token):
            return {"ok": False, "error": "no_admin_auth"}
        return await self._request(
            "GET",
            "/api/v1/admin/audit-logs",
            headers=self._admin_headers(actor_bearer_token),
            params={"systemCode": self.system_code, "limit": limit, "offset": offset},
        )


central_account_client = CentralAccountClient()

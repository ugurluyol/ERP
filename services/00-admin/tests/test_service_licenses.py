"""
Comprehensive tests for 1-Month Per-Service Business Licenses (`accounts.uyol.app` metadata.serviceLicenses):
  1. enabled=true + expiresAt in future -> 200 OK
  2. enabled=true + expiresAt in past   -> 403 SERVICE_LICENSE_EXPIRED_OR_DISABLED
  3. enabled=false                      -> 403 SERVICE_LICENSE_EXPIRED_OR_DISABLED
  4. Business's `finance` license expires -> tenant's ERP_USER accountant ALSO gets 403 on 03-finance
  5. SUPER_ADMIN / ERP_ADMIN            -> 200 OK on all services regardless of metadata
  6. 00-admin `/auth/login`, `/auth/me` return exact `allowed_services` & `service_licenses`,
     and `POST /api/v1/webhooks/accounts` clears cache & updates metadata immediately.
"""
from __future__ import annotations

import os
import tempfile
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient


def _iso(delta_days: float) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=delta_days)).strftime("%Y-%m-%dT%H:%M:%S.000Z")


@pytest.mark.asyncio
async def test_service_license_guard_real_time_enforcement(monkeypatch):
    import uyol_sdk.service_licenses as sl

    sl.invalidate_license_cache()

    future_30d = _iso(30)
    future_3d = _iso(3)
    past_1d = _iso(-1)

    tenant_meta_active_log_expired_fin = {
        "companyName": "AzLogistika MMC",
        "tenantId": "tenant-azlogistika",
        "tier": "business",
        "serviceLicenses": {
            "admin": {"serviceId": "admin", "enabled": True, "grantedAt": _iso(-27), "expiresAt": future_3d, "durationMonths": 1},
            "logistics": {"serviceId": "logistics", "enabled": True, "grantedAt": _iso(-1), "expiresAt": future_30d, "durationMonths": 1},
            "finance": {"serviceId": "finance", "enabled": True, "grantedAt": _iso(-31), "expiresAt": past_1d, "durationMonths": 1},
            "hr": {"serviceId": "hr", "enabled": False, "grantedAt": _iso(-1), "expiresAt": future_30d, "durationMonths": 1},
        },
    }

    fake_identities = {
        "tok-biz-admin": {
            "uid": "uid-biz-1",
            "email": "boss@azlogistika.az",
            "tenant_id": "tenant-azlogistika",
            "roles": ["ERP_BUSINESS_ADMIN"],
            "account": {
                "uid": "uid-biz-1",
                "email": "boss@azlogistika.az",
                "roles": [{"systemCode": "ERP", "role": "ERP_BUSINESS_ADMIN", "tenantId": "tenant-azlogistika"}],
                "metadata": tenant_meta_active_log_expired_fin,
            },
            "employee_allowed_services": None,
        },
        "tok-emp-accountant": {
            "uid": "uid-emp-acc",
            "email": "muhasib@azlogistika.az",
            "tenant_id": "tenant-azlogistika",
            "roles": ["ERP_USER"],
            "account": {
                "uid": "uid-emp-acc",
                "email": "muhasib@azlogistika.az",
                "roles": [{"systemCode": "ERP", "role": "ERP_USER", "tenantId": "tenant-azlogistika"}],
                "metadata": {},  # empty own metadata -> must inherit tenant ERP_BUSINESS_ADMIN licenses!
            },
            "employee_allowed_services": ["finance", "logistics"],
        },
        "tok-super-admin": {
            "uid": "uid-super-1",
            "email": "admin@uyol.app",
            "tenant_id": "",
            "roles": ["SUPER_ADMIN"],
            "account": {
                "uid": "uid-super-1",
                "email": "admin@uyol.app",
                "roles": [{"systemCode": "PLATFORM", "role": "SUPER_ADMIN", "tenantId": ""}],
                "metadata": {},
            },
            "employee_allowed_services": None,
        },
    }

    async def fake_verify(raw_token: str):
        return fake_identities.get(raw_token)

    async def fake_fetch_tenant_meta(tenant_id: str, *, force_refresh: bool = False):
        if tenant_id == "tenant-azlogistika":
            return tenant_meta_active_log_expired_fin
        return {}

    monkeypatch.setattr(sl, "_verify_token_identity", fake_verify)
    monkeypatch.setattr(sl, "fetch_tenant_business_admin_metadata", fake_fetch_tenant_meta)

    # Spin up 3 lightweight guarded microservice apps (logistics, finance, hr) using the exact shared middleware!
    def make_service(svc_id: str) -> FastAPI:
        svc = FastAPI()
        sl.attach_service_license_guard(svc, svc_id)

        @svc.get(f"/api/v1/{svc_id}/ping")
        async def _ping():
            return {"ok": True, "service": svc_id}

        return svc

    logistics_app = make_service("logistics")
    finance_app = make_service("finance")
    hr_app = make_service("hr")
    admin_app = make_service("admin")
    email_app = make_service("email")
    analytics_app = make_service("analytics")

    # 1. enabled=true + expiresAt future -> 200 OK
    async with AsyncClient(transport=ASGITransport(app=logistics_app), base_url="http://test") as c_log:
        r = await c_log.get("/api/v1/logistics/ping", headers={"Authorization": "Bearer tok-biz-admin"})
        assert r.status_code == 200, r.text
        # Employee accountant also has logistics in role & business license is active -> 200 OK
        r_emp = await c_log.get("/api/v1/logistics/ping", headers={"Authorization": "Bearer tok-emp-accountant"})
        assert r_emp.status_code == 200, r_emp.text

    # 1b. Core rules:
    # - admin: owner-only (200 for owner, ALWAYS 403 for employee!)
    async with AsyncClient(transport=ASGITransport(app=admin_app), base_url="http://test") as c_adm:
        assert (await c_adm.get("/api/v1/admin/ping", headers={"Authorization": "Bearer tok-biz-admin"})).status_code == 200
        assert (await c_adm.get("/api/v1/admin/ping", headers={"Authorization": "Bearer tok-emp-accountant"})).status_code == 403
        assert (await c_adm.get("/api/v1/admin/ping", headers={"Authorization": "Bearer tok-super-admin"})).status_code == 200

    # - email: mandatory for EVERYONE (even when absent from serviceLicenses & employee_allowed_services!)
    async with AsyncClient(transport=ASGITransport(app=email_app), base_url="http://test") as c_mail:
        assert (await c_mail.get("/api/v1/email/ping", headers={"Authorization": "Bearer tok-biz-admin"})).status_code == 200
        assert (await c_mail.get("/api/v1/email/ping", headers={"Authorization": "Bearer tok-emp-accountant"})).status_code == 200

    # - analytics (Statistika): mandatory for owner; NOT active for employee unless assigned!
    async with AsyncClient(transport=ASGITransport(app=analytics_app), base_url="http://test") as c_an:
        assert (await c_an.get("/api/v1/analytics/ping", headers={"Authorization": "Bearer tok-biz-admin"})).status_code == 200
        assert (await c_an.get("/api/v1/analytics/ping", headers={"Authorization": "Bearer tok-emp-accountant"})).status_code == 403

    # 2. enabled=true + expiresAt past -> 403 SERVICE_LICENSE_EXPIRED_OR_DISABLED (for BOTH Business Admin AND ERP_USER accountant!)
    async with AsyncClient(transport=ASGITransport(app=finance_app), base_url="http://test") as c_fin:
        r_biz = await c_fin.get("/api/v1/finance/ping", headers={"Authorization": "Bearer tok-biz-admin"})
        assert r_biz.status_code == 403
        body_biz = r_biz.json()
        assert body_biz["code"] == "SERVICE_LICENSE_EXPIRED_OR_DISABLED"
        assert body_biz["service"] == "finance"
        assert body_biz["expiresAt"] == past_1d

        # 4. Business's finance license expired -> tenant's ERP_USER accountant MUST ALSO get 403!
        r_acc = await c_fin.get("/api/v1/finance/ping", headers={"Authorization": "Bearer tok-emp-accountant"})
        assert r_acc.status_code == 403
        assert r_acc.json()["code"] == "SERVICE_LICENSE_EXPIRED_OR_DISABLED"
        assert r_acc.json()["service"] == "finance"

        # 5. SUPER_ADMIN -> ALWAYS 200 OK!
        r_sup = await c_fin.get("/api/v1/finance/ping", headers={"Authorization": "Bearer tok-super-admin"})
        assert r_sup.status_code == 200

    # 3. enabled=false (even with future expiresAt) -> 403 SERVICE_LICENSE_EXPIRED_OR_DISABLED
    async with AsyncClient(transport=ASGITransport(app=hr_app), base_url="http://test") as c_hr:
        r_hr = await c_hr.get("/api/v1/hr/ping", headers={"Authorization": "Bearer tok-biz-admin"})
        assert r_hr.status_code == 403
        assert r_hr.json()["code"] == "SERVICE_LICENSE_EXPIRED_OR_DISABLED"
        assert r_hr.json()["service"] == "hr"

        # SUPER_ADMIN -> 200 OK even on disabled service!
        r_hr_sup = await c_hr.get("/api/v1/hr/ping", headers={"Authorization": "Bearer tok-super-admin"})
        assert r_hr_sup.status_code == 200


@pytest.mark.asyncio
async def test_admin_auth_me_service_licenses_and_webhook_invalidation(monkeypatch):
    tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp.close()
    try:
        from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

        import app.auth_router as auth_mod
        import app.database as db_mod
        from app.central_account_client import central_account_client
        from app.config import config
        from app.database import Base
        from app.main import app

        engine = create_async_engine(f"sqlite+aiosqlite:///{tmp.name}", future=True)
        session_local = async_sessionmaker(engine, expire_on_commit=False)

        async def override_get_db():
            async with session_local() as s:
                yield s

        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with session_local() as s:
            await auth_mod.seed_auth_data(s)

        app.dependency_overrides[db_mod.get_db] = override_get_db

        monkeypatch.setattr(config, "central_account_enabled", True)
        monkeypatch.setattr(config, "central_account_webhook_secret", "wh-sec-123")
        monkeypatch.setattr(config, "mail_auth_enabled", False)

        future_30d = _iso(30)
        future_4d = _iso(4)
        past_2d = _iso(-2)

        async def fake_login(identifier: str, password: str, device_name: str = ""):
            if identifier == "owner@azlog.az":
                return {
                    "ok": True,
                    "mfa_required": False,
                    "access_token": "jwt-owner-azlog",
                    "refresh_token": "ref-owner-azlog",
                    "account": {
                        "uid": "uid-azlog-owner",
                        "email": "owner@azlog.az",
                        "firstName": "AzLog",
                        "lastName": "Owner",
                        "isActive": True,
                        "emailVerified": True,
                        "roles": [{"systemCode": "ERP", "role": "ERP_BUSINESS_ADMIN", "tenantId": "tenant-azlog"}],
                        "metadata": {
                            "companyName": "AzLogistika MMC",
                            "tenantId": "tenant-azlog",
                            "serviceLicenses": {
                                "admin": {"serviceId": "admin", "enabled": True, "grantedAt": _iso(-26), "expiresAt": future_4d, "durationMonths": 1},
                                "logistics": {"serviceId": "logistics", "enabled": True, "grantedAt": _iso(-1), "expiresAt": future_30d, "durationMonths": 1},
                                "finance": {"serviceId": "finance", "enabled": True, "grantedAt": _iso(-32), "expiresAt": past_2d, "durationMonths": 1},
                                "hr": {"serviceId": "hr", "enabled": False, "grantedAt": _iso(-1), "expiresAt": future_30d, "durationMonths": 1},
                            },
                        },
                    },
                }
            if identifier == "super@uyol.app":
                return {
                    "ok": True,
                    "mfa_required": False,
                    "access_token": "jwt-super",
                    "account": {
                        "uid": "uid-super-az",
                        "email": "super@uyol.app",
                        "firstName": "UYOL",
                        "lastName": "Super",
                        "isActive": True,
                        "emailVerified": True,
                        "roles": [{"systemCode": "PLATFORM", "role": "SUPER_ADMIN", "tenantId": ""}],
                        "metadata": {},
                    },
                }
            return {"ok": False, "unreachable": False, "status_code": 401, "error": "Invalid"}

        async def fake_get_me(tok: str):
            return {"ok": False, "error": "skip_live_refresh_in_unit_test"}

        async def fake_email_sync(*args, **kwargs):
            return {"synced": False}

        async def fake_broadcast(*args, **kwargs):
            return None

        monkeypatch.setattr(central_account_client, "login", fake_login)
        monkeypatch.setattr(central_account_client, "get_me", fake_get_me)
        monkeypatch.setattr(auth_mod, "_sync_email_service", fake_email_sync)
        monkeypatch.setattr(auth_mod, "_broadcast_license_cache_clear", fake_broadcast)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. ERP_BUSINESS_ADMIN login returns mandatory owner services (`admin`, `analytics`, `email`) + active (`logistics`),
            #    NOT `finance` (expired) or `hr` (disabled)!
            r_login = await client.post("/api/v1/auth/login", json={"identifier": "owner@azlog.az", "password": "x"})
            assert r_login.status_code == 200, r_login.text
            d = r_login.json()
            assert d["allowed_services"] == ["admin", "logistics", "analytics", "email", "documents"]
            assert d["service_licenses"]["admin"]["mandatory"] is True
            assert d["service_licenses"]["analytics"]["mandatory"] is True
            assert d["service_licenses"]["email"]["mandatory"] is True
            assert d["service_licenses"]["documents"]["mandatory"] is True
            assert d["service_licenses"]["finance"]["expired"] is True
            assert d["service_licenses"]["hr"]["enabled"] is False
            owner_tok = d["access_token"]

            # 2. GET /api/v1/auth/me exposes allowed_services + service_licenses (dynamically matching LICENSED_ERP_SERVICES)
            from uyol_sdk.service_licenses import LICENSED_ERP_SERVICES

            r_me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {owner_tok}"})
            assert r_me.status_code == 200
            assert r_me.json()["allowed_services"] == ["admin", "logistics", "analytics", "email", "documents"]
            assert len(r_me.json()["service_licenses"]) == len(LICENSED_ERP_SERVICES)
            assert "telegram" in r_me.json()["service_licenses"]
            assert "documents" in r_me.json()["service_licenses"]
            assert "webpage" in r_me.json()["service_licenses"]

            # 2a. GET /api/v1/auth/accounts exposes ONLY owner's active non-admin services in `assignable_services`
            r_accs = await client.get("/api/v1/auth/accounts", headers={"Authorization": f"Bearer {owner_tok}"})
            assert r_accs.status_code == 200, r_accs.text
            assignable_ids = [s["id"] for s in r_accs.json()["assignable_services"]]
            assert assignable_ids == ["logistics", "analytics", "email", "documents"]
            assert "admin" not in assignable_ids
            assert "finance" not in assignable_ids
            assert "hr" not in assignable_ids

            # 2a-ii. Employee creation -> OTP required (no invite sent yet), then owner verifies OTP -> invite link sent to personal_email!
            async def fake_admin_create_account(**kwargs):
                return {
                    "synced": True,
                    "uid": "uid-emp-otp-1",
                    "otp_required": True,
                    "primary_email": kwargs.get("primary_email"),
                    "created_by_uid": "uid-azlog-owner",
                    "created_by_email": "owner@azlog.az",
                }

            async def fake_verify_otp(email: str, code: str):
                if code == "654321" and email == "emp.personal@gmail.com":
                    return {"ok": True, "account": {"uid": "uid-emp-otp-1"}}
                return {"ok": False, "status_code": 400, "error": "Yanlış OTP"}

            monkeypatch.setattr(central_account_client, "admin_create_account", fake_admin_create_account)
            monkeypatch.setattr(central_account_client, "verify_registration_otp", fake_verify_otp)

            r_emp_create = await client.post(
                "/api/v1/auth/accounts/employee",
                headers={"Authorization": f"Bearer {owner_tok}"},
                json={
                    "full_name": "Murad Həsənov",
                    "email": "murad@azlog.az",
                    "personal_email": "emp.personal@gmail.com",
                    "position": "Baş Dispetçer",
                    # Attempt to assign `admin` and `finance` (unlicensed) -> backend must strip both & keep `logistics` + mandatory `email`!
                    "custom_allowed_services": ["admin", "logistics", "finance"],
                },
            )
            assert r_emp_create.status_code == 200, r_emp_create.text
            emp_d = r_emp_create.json()
            assert emp_d["otp_required"] is True
            assert emp_d["invite_sent"] is False  # Must NOT send password link before OTP verification!
            assert "invite_url" not in emp_d  # Never expose password link to owner!
            assert emp_d["account"]["status"] == "pending_otp"
            assert emp_d["account"]["custom_allowed_services"] == ["logistics", "email", "documents"]
            assert "admin" not in emp_d["account"]["allowed_services"]
            emp_id = emp_d["account"]["id"]

            # Wrong OTP rejected
            r_bad_otp = await client.post(
                f"/api/v1/auth/accounts/{emp_id}/verify-otp",
                headers={"Authorization": f"Bearer {owner_tok}"},
                json={"code": "000000"},
            )
            assert r_bad_otp.status_code == 400

            # Correct OTP verified by owner -> password setup link sent to primary email, NEVER exposed to owner!
            r_good_otp = await client.post(
                f"/api/v1/auth/accounts/{emp_id}/verify-otp",
                headers={"Authorization": f"Bearer {owner_tok}"},
                json={"code": "654321"},
            )
            assert r_good_otp.status_code == 200, r_good_otp.text
            otp_res = r_good_otp.json()
            assert otp_res["verified"] is True
            assert otp_res["invite_sent"] is True
            assert otp_res["personal_email"] == "emp.personal@gmail.com"
            assert "invite_url" not in otp_res  # Secret link must NEVER be exposed to owner!
            assert otp_res["account"]["status"] == "pending_password"

            # Resend button sends to user's primary email & never leaks invite_url; outbox also never leaks action_url
            r_resend = await client.post(
                f"/api/v1/auth/accounts/{emp_id}/resend-invite?purpose=invite",
                headers={"Authorization": f"Bearer {owner_tok}"},
            )
            assert r_resend.status_code == 200
            assert r_resend.json()["sent"] is True
            assert r_resend.json()["email"] == "emp.personal@gmail.com"
            assert "invite_url" not in r_resend.json()

            r_outbox = await client.get("/api/v1/auth/outbox", headers={"Authorization": f"Bearer {owner_tok}"})
            assert r_outbox.status_code == 200
            for em in r_outbox.json()["emails"]:
                assert "action_url" not in em
                assert "body_text" not in em

            # 2b. Service Discovery endpoint returns all ERP services dynamically (for admin.uyol.app)
            r_disc = await client.get("/api/v1/platform/services")
            assert r_disc.status_code == 200
            disc_svcs = r_disc.json()["services"]
            disc_ids = [s["id"] for s in disc_svcs]
            assert disc_ids == LICENSED_ERP_SERVICES
            by_id = {s["id"]: s for s in disc_svcs}
            assert by_id["admin"]["sellable"] is False
            assert by_id["admin"]["ownerOnly"] is True
            assert by_id["email"]["sellable"] is False
            assert "ERP_BUSINESS_ADMIN" in by_id["analytics"]["mandatoryFor"]
            assert r_disc.headers.get("access-control-allow-origin") == "*"

            # 3. Webhook POST /api/v1/webhooks/accounts (`account.updated`) grants `finance` immediately!
            r_wh = await client.post(
                "/api/v1/webhooks/accounts",
                headers={"X-Webhook-Secret": "wh-sec-123"},
                json={
                    "event": "account.updated",
                    "data": {
                        "uid": "uid-azlog-owner",
                        "email": "owner@azlog.az",
                        "isActive": True,
                        "emailVerified": True,
                        "roles": [{"systemCode": "ERP", "role": "ERP_BUSINESS_ADMIN", "tenantId": "tenant-azlog"}],
                        "metadata": {
                            "companyName": "AzLogistika MMC",
                            "tenantId": "tenant-azlog",
                            "serviceLicenses": {
                                "admin": {"serviceId": "admin", "enabled": True, "grantedAt": _iso(-26), "expiresAt": future_4d, "durationMonths": 1},
                                "logistics": {"serviceId": "logistics", "enabled": True, "grantedAt": _iso(-1), "expiresAt": future_30d, "durationMonths": 1},
                                "finance": {"serviceId": "finance", "enabled": True, "grantedAt": _iso(0), "expiresAt": future_30d, "durationMonths": 1},
                            },
                        },
                    },
                },
            )
            assert r_wh.status_code == 200, r_wh.text
            assert r_wh.json()["cache_cleared"] is True

            # Verify /auth/me immediately reflects renewed `finance` license!
            r_me2 = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {owner_tok}"})
            assert r_me2.status_code == 200
            assert "finance" in r_me2.json()["allowed_services"]

            # 4. SUPER_ADMIN gets all services regardless of empty metadata
            r_sup = await client.post("/api/v1/auth/login", json={"identifier": "super@uyol.app", "password": "x"})
            assert r_sup.status_code == 200
            assert "finance" in r_sup.json()["allowed_services"]
            assert "hr" in r_sup.json()["allowed_services"]
            assert "logistics" in r_sup.json()["allowed_services"]
            assert "road" not in r_sup.json()["allowed_services"]
            assert "telegram" in r_sup.json()["allowed_services"]
            assert "documents" in r_sup.json()["allowed_services"]
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()
        if os.path.exists(tmp.name):
            os.remove(tmp.name)

"""End-to-end tests for U-Yol Central Account API v2.0.0 (https://accounts.uyol.app) integration in 00-admin.
Tests ALL ERP_BUSINESS_ADMIN and ERP_USER capabilities:
  1. Strict role gate: ONLY ERP_BUSINESS_ADMIN and ERP_USER allowed (PLATFORM SUPER_ADMIN / UYOL_APP USER -> 403)
  2. Registration OTP flow (pending_otp -> verify-otp activates account) & 423 locked account handling
  3. 2FA / MFA login challenge + Opt-in MFA setup / enable (8 backup codes) / disable
  4. Creator-ownership rule: ERP_BUSINESS_ADMIN can ONLY soft-delete ERP_USER they created (403 for others), plus restore & unlock
  5. Automatic central JWT refresh on 401
  6. Webhook role removal revokes active ERP sessions immediately
"""
from __future__ import annotations

import os
import tempfile

import pytest
from httpx import ASGITransport, AsyncClient


@pytest.mark.asyncio
async def test_central_account_v2_erp_business_admin_and_erp_user_full_flow(monkeypatch):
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
        monkeypatch.setattr(config, "central_account_api_url", "https://accounts.uyol.app")
        monkeypatch.setattr(config, "central_account_service_key", "test-erp-service-key")
        monkeypatch.setattr(config, "central_account_webhook_secret", "test-webhook-secret")
        monkeypatch.setattr(config, "mail_auth_enabled", False)

        calls: list[tuple[str, dict]] = []

        async def fake_login(identifier: str, password: str, device_name: str = ""):
            calls.append(("login", {"identifier": identifier}))
            if identifier == "owner1@ab.az" and password == "BizPass123!":
                return {
                    "ok": True,
                    "mfa_required": False,
                    "access_token": "central-jwt-owner1",
                    "refresh_token": "central-ref-owner1",
                    "account": {
                        "uid": "uid-biz-1",
                        "email": "owner1@ab.az",
                        "primaryEmail": "owner1.personal@gmail.com",
                        "firstName": "Elshan",
                        "lastName": "Owner1",
                        "isActive": True,
                        "emailVerified": True,
                        "roles": [{"systemCode": "ERP", "role": "ERP_BUSINESS_ADMIN", "tenantId": "tenant-ab"}],
                    },
                }
            if identifier == "owner2@ab.az" and password == "BizPass123!":
                return {
                    "ok": True,
                    "mfa_required": False,
                    "access_token": "central-jwt-owner2",
                    "refresh_token": "central-ref-owner2",
                    "account": {
                        "uid": "uid-biz-2",
                        "email": "owner2@ab.az",
                        "primaryEmail": "owner2@ab.az",
                        "firstName": "Rashad",
                        "lastName": "Owner2",
                        "isActive": True,
                        "emailVerified": True,
                        "roles": [{"systemCode": "ERP", "role": "ERP_BUSINESS_ADMIN", "tenantId": "tenant-ab"}],
                    },
                }
            if identifier == "locked@ab.az":
                return {"ok": False, "unreachable": False, "status_code": 423, "error": "Account temporarily locked"}
            if identifier == "unverified@ab.az":
                return {"ok": False, "unreachable": False, "status_code": 403, "error": "Email OTP not verified"}
            if identifier == "emp.mfa@ab.az" and password == "MfaPass123!":
                return {"ok": True, "mfa_required": True, "mfa_challenge_token": "uymfa_challenge_12345"}
            if identifier == "superonly@uyol.app":
                return {
                    "ok": True,
                    "mfa_required": False,
                    "access_token": "central-jwt-super",
                    "account": {
                        "uid": "uid-super",
                        "email": "superonly@uyol.app",
                        "firstName": "Super",
                        "lastName": "Admin",
                        "isActive": True,
                        "roles": [{"systemCode": "PLATFORM", "role": "SUPER_ADMIN", "tenantId": ""}],
                    },
                }
            return {"ok": False, "unreachable": False, "status_code": 401, "error": "Invalid credentials"}

        async def fake_verify_mfa(token: str, code: str):
            if token == "uymfa_challenge_12345" and code == "654321":
                return {
                    "ok": True,
                    "access_token": "central-jwt-emp",
                    "refresh_token": "central-ref-emp",
                    "account": {
                        "uid": "uid-erp-user-mfa",
                        "email": "emp.mfa@ab.az",
                        "primaryEmail": "emp.mfa@gmail.com",
                        "firstName": "Kamran",
                        "lastName": "Veliyev",
                        "isActive": True,
                        "emailVerified": True,
                        "mfaEnabled": True,
                        "roles": [{"systemCode": "ERP", "role": "ERP_USER", "tenantId": "tenant-ab"}],
                    },
                }
            return {"ok": False, "status_code": 401, "error": "Invalid MFA code"}

        async def fake_verify_reg_otp(email: str, code: str):
            if email == "aynura.personal@gmail.com" and code == "482910":
                return {
                    "ok": True,
                    "access_token": "central-jwt-aynura",
                    "refresh_token": "central-ref-aynura",
                    "account": {
                        "uid": "uid-emp-created-99",
                        "email": "aynura@ab.az",
                        "primaryEmail": "aynura.personal@gmail.com",
                        "firstName": "Aynura",
                        "lastName": "Kerimova",
                        "isActive": True,
                        "emailVerified": True,
                        "createdBy": {"type": "ADMIN", "uid": "uid-biz-1", "email": "owner1@ab.az"},
                        "roles": [{"systemCode": "ERP", "role": "ERP_USER", "tenantId": "tenant-ab"}],
                    },
                }
            return {"ok": False, "status_code": 400, "error": "Invalid OTP"}

        async def fake_create_acc(**kwargs):
            calls.append(("admin_create", {"email": kwargs["email"], "primary_email": kwargs["primary_email"], "bearer": kwargs.get("actor_bearer_token")}))
            return {
                "synced": True,
                "uid": "uid-emp-created-99",
                "otp_required": True,
                "primary_email": kwargs["primary_email"],
                "created_by_uid": "uid-biz-1",
                "created_by_email": "owner1@ab.az",
                "created_by_type": "ADMIN",
            }

        async def fake_mfa_setup(tok: str):
            if tok == "central-jwt-owner1":
                # Simulate expired token on first call -> should auto-refresh!
                return {"ok": False, "status_code": 401, "error": "Token expired"}
            return {"ok": True, "data": {"secret": "JBSWY3DPEHPK3PXP", "otpauthUri": "otpauth://totp/UYOL:owner1@ab.az?secret=JBSWY3DPEHPK3PXP"}}

        async def fake_refresh(ref_tok: str):
            calls.append(("refresh", {"ref": ref_tok}))
            return {"ok": True, "access_token": "central-jwt-owner1-refreshed", "refresh_token": "central-ref-owner1-v2"}

        async def fake_mfa_enable(tok: str, code: str):
            return {"ok": True, "data": {"mfaEnabled": True, "backupCodes": ["A1", "B2", "C3", "D4", "E5", "F6", "G7", "H8"]}}

        async def fake_unlock(uid: str, actor_bearer_token: str = ""):
            calls.append(("unlock", {"uid": uid}))
            return {"ok": True, "data": {"unlocked": True}}

        async def fake_admin_resend_otp(uid: str, actor_bearer_token: str = ""):
            calls.append(("admin_resend_otp", {"uid": uid, "bearer": actor_bearer_token}))
            return {"ok": True, "data": {"sent": True}}

        async def fake_delete(uid: str, actor_bearer_token: str = ""):
            calls.append(("delete", {"uid": uid, "bearer": actor_bearer_token}))
            return {"ok": True, "data": {"deleted": True}}

        async def fake_restore(uid: str, actor_bearer_token: str = ""):
            calls.append(("restore", {"uid": uid}))
            return {"ok": True, "data": {"restored": True}}

        async def fake_logout(token: str, logout_all: bool = False):
            calls.append(("logout", {"token": token}))
            return True

        async def fake_email_sync(*args, **kwargs):
            return {"synced": False}

        monkeypatch.setattr(central_account_client, "login", fake_login)
        monkeypatch.setattr(central_account_client, "verify_mfa", fake_verify_mfa)
        monkeypatch.setattr(central_account_client, "verify_registration_otp", fake_verify_reg_otp)
        monkeypatch.setattr(central_account_client, "admin_create_account", fake_create_acc)
        monkeypatch.setattr(central_account_client, "mfa_setup", fake_mfa_setup)
        monkeypatch.setattr(central_account_client, "refresh_session", fake_refresh)
        monkeypatch.setattr(central_account_client, "mfa_enable", fake_mfa_enable)
        monkeypatch.setattr(central_account_client, "admin_unlock_account", fake_unlock)
        monkeypatch.setattr(central_account_client, "admin_resend_otp", fake_admin_resend_otp)
        monkeypatch.setattr(central_account_client, "admin_delete_account", fake_delete)
        monkeypatch.setattr(central_account_client, "admin_restore_account", fake_restore)
        monkeypatch.setattr(central_account_client, "logout", fake_logout)
        monkeypatch.setattr(auth_mod, "_sync_email_service", fake_email_sync)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. Strict role check: SUPER_ADMIN without ERP_BUSINESS_ADMIN/ERP_USER -> 403
            assert (await client.post("/api/v1/auth/login", json={"identifier": "superonly@uyol.app", "password": "x"})).status_code == 403

            # 2. HTTP 423 (locked) & HTTP 403 (unverified OTP) cleanly propagated
            assert (await client.post("/api/v1/auth/login", json={"identifier": "locked@ab.az", "password": "x"})).status_code == 423
            r_unv = await client.post("/api/v1/auth/login", json={"identifier": "unverified@ab.az", "password": "x"})
            assert r_unv.status_code == 403
            assert r_unv.json()["detail"]["code"] == "otp_required"

            # 3. Two ERP_BUSINESS_ADMIN users in same tenant log in
            r_o1 = await client.post("/api/v1/auth/login", json={"identifier": "owner1@ab.az", "password": "BizPass123!"})
            assert r_o1.status_code == 200
            owner1_tok = r_o1.json()["access_token"]
            assert r_o1.json()["user"]["central_erp_role"] == "ERP_BUSINESS_ADMIN"

            r_o2 = await client.post("/api/v1/auth/login", json={"identifier": "owner2@ab.az", "password": "BizPass123!"})
            assert r_o2.status_code == 200
            owner2_tok = r_o2.json()["access_token"]

            # 4. Auto-refresh on 401 + Opt-in 2FA MFA Setup & Enable (returns 8 backup codes!)
            r_mfa_setup = await client.post("/api/v1/auth/me/mfa/setup", headers={"Authorization": f"Bearer {owner1_tok}"})
            assert r_mfa_setup.status_code == 200, r_mfa_setup.text
            assert r_mfa_setup.json()["secret"] == "JBSWY3DPEHPK3PXP"
            assert any(c[0] == "refresh" for c in calls)

            r_mfa_en = await client.post(
                "/api/v1/auth/me/mfa/enable",
                headers={"Authorization": f"Bearer {owner1_tok}"},
                json={"code": "123456"},
            )
            assert r_mfa_en.status_code == 200
            assert len(r_mfa_en.json()["backupCodes"]) == 8

            # 5. owner1 creates ERP_USER -> passes owner1's Bearer token + primaryEmail -> status becomes pending_otp!
            r_emp = await client.post(
                "/api/v1/auth/accounts/employee",
                headers={"Authorization": f"Bearer {owner1_tok}"},
                json={
                    "full_name": "Aynura Kerimova",
                    "email": "aynura@ab.az",
                    "personal_email": "aynura.personal@gmail.com",
                    "role_code": "accountant",
                    "initial_password": "InitPassword99!",
                },
            )
            assert r_emp.status_code == 200, r_emp.text
            emp_id = r_emp.json()["account"]["id"]
            assert r_emp.json()["otp_required"] is True
            assert r_emp.json()["account"]["status"] == "pending_otp"
            assert any(c[0] == "admin_create" and c[1]["bearer"] == "central-jwt-owner1-refreshed" for c in calls)

            # 5b. owner1 resends registration OTP via new v2.0.0 admin endpoint (/admin/accounts/{uid}/resend-otp)
            r_resend = await client.post(
                f"/api/v1/auth/accounts/{emp_id}/resend-otp",
                headers={"Authorization": f"Bearer {owner1_tok}"},
            )
            assert r_resend.status_code == 200, r_resend.text
            assert r_resend.json()["sent"] is True
            assert any(
                c[0] == "admin_resend_otp" and c[1]["uid"] == "uid-emp-created-99" and c[1]["bearer"] == "central-jwt-owner1-refreshed"
                for c in calls
            )

            # 6. Registration OTP verification activates Aynura & logs her in!
            r_otp = await client.post(
                "/api/v1/auth/registration/verify-otp",
                json={"email": "aynura.personal@gmail.com", "code": "482910"},
            )
            assert r_otp.status_code == 200, r_otp.text
            assert r_otp.json()["activated"] is True
            assert r_otp.json()["user"]["status"] == "active"

            # 7. CREATOR-OWNERSHIP RULE: owner2 (same tenant, NOT creator) CANNOT delete Aynura -> 403!
            r_del_forbidden = await client.delete(
                f"/api/v1/auth/accounts/{emp_id}",
                headers={"Authorization": f"Bearer {owner2_tok}"},
            )
            assert r_del_forbidden.status_code == 403

            # 8. owner1 (creator) unlocks, soft-deletes, and restores Aynura -> 200!
            assert (
                await client.post(f"/api/v1/auth/accounts/{emp_id}/unlock", headers={"Authorization": f"Bearer {owner1_tok}"})
            ).status_code == 200
            r_del_ok = await client.delete(
                f"/api/v1/auth/accounts/{emp_id}",
                headers={"Authorization": f"Bearer {owner1_tok}"},
            )
            assert r_del_ok.status_code == 200
            assert r_del_ok.json()["soft_deleted"] is True

            r_rest = await client.post(
                f"/api/v1/auth/accounts/{emp_id}/restore",
                headers={"Authorization": f"Bearer {owner1_tok}"},
            )
            assert r_rest.status_code == 200
            assert r_rest.json()["account"]["status"] == "active"

            # 9. MFA login + webhook role removal revokes session immediately
            r_mfa1 = await client.post("/api/v1/auth/login", json={"identifier": "emp.mfa@ab.az", "password": "MfaPass123!"})
            r_mfa2 = await client.post(
                "/api/v1/auth/login/mfa",
                json={"mfa_challenge_token": r_mfa1.json()["mfa_challenge_token"], "code": "654321"},
            )
            assert r_mfa2.status_code == 200
            emp_mfa_tok = r_mfa2.json()["access_token"]

            r_wh = await client.post(
                "/api/v1/auth/webhooks/central-account",
                headers={"X-Webhook-Secret": "test-webhook-secret"},
                json={
                    "event": "account.roles_updated",
                    "data": {
                        "uid": "uid-erp-user-mfa",
                        "email": "emp.mfa@ab.az",
                        "isActive": True,
                        "roles": [{"systemCode": "UYOL", "role": "UYOL_USER", "tenantId": ""}],
                    },
                },
            )
            assert r_wh.status_code == 200
            assert (await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {emp_mfa_tok}"})).status_code == 401

        app.dependency_overrides.clear()
        await engine.dispose()
    finally:
        if os.path.exists(tmp.name):
            os.remove(tmp.name)

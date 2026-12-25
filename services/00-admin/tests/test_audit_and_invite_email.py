from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError, OperationalError

os.environ["APP_ENV"] = "dev"
os.environ["CENTRAL_ACCOUNT_ENABLED"] = "false"

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.auth_router import seed_auth_data  # noqa: E402
from app.auth_security import hash_password, send_password_setup_email  # noqa: E402
from app.config import config  # noqa: E402
from app.database import AsyncSessionLocal, engine, init_db  # noqa: E402
from app.main import app, ensure_audit_log_immutability  # noqa: E402
from app.models import AdminAuditLog, AdminRole, AdminUserAccount  # noqa: E402


def test_password_setup_email_includes_login_info():
    subject, body_text, status_val, err = send_password_setup_email(
        recipient_email="elshan.personal@gmail.com",
        recipient_name="Elşən Əliyev",
        company_name="AzLogistika MMC",
        role_label="Dispetçer",
        action_url="https://logistics.uyol.app/set-password?token=testtoken123",
        purpose="invite",
        login_email="elshan@uyol.app",
        login_url="https://logistics.uyol.app/login",
    )
    assert "Giriş Məlumatları" in subject
    assert "elshan@uyol.app" in body_text
    assert "https://logistics.uyol.app/login" in body_text
    assert "https://logistics.uyol.app/set-password?token=testtoken123" in body_text
    assert status_val in ("outbox_ready", "smtp_sent", "smtp_failed")
    assert isinstance(err, str)


@pytest.mark.asyncio
async def test_universal_audit_trail_all_actors_and_db_immutability():
    await init_db()
    async with AsyncSessionLocal() as db:
        await seed_auth_data(db)
    await ensure_audit_log_immutability(engine)

    future_exp = (datetime.now(timezone.utc) + timedelta(days=25)).isoformat()
    owner_email = "owner_audit_test@test.uyol.app"
    emp_email = "emp_audit_test@test.uyol.app"

    async with AsyncSessionLocal() as db:
        for em in (owner_email, emp_email):
            row = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == em))).scalar_one_or_none()
            if row:
                await db.delete(row)
        for rc in ("audit_custom_role_t", "audit_global_role_t"):
            rows = (await db.execute(select(AdminRole).where(AdminRole.code == rc))).scalars().all()
            for r in rows:
                await db.delete(r)
        await db.commit()

        full_licenses = {
            sid: {"serviceId": sid, "enabled": True, "expiresAt": future_exp}
            for sid in ("road", "logistics", "finance", "hr", "tasks")
        }
        db.add_all(
            [
                AdminUserAccount(
                    tenant_id="tenant-audit-01",
                    company_name="Audit Test MMC",
                    full_name="Audit Sahibkar",
                    email=owner_email,
                    personal_email=owner_email,
                    account_tier="business",
                    role_code="owner",
                    password_hash=hash_password("OwnerAudit123!"),
                    status="active",
                    email_verified=True,
                    central_metadata_json={"tenantId": "tenant-audit-01", "serviceLicenses": full_licenses},
                ),
                AdminUserAccount(
                    tenant_id="tenant-audit-01",
                    company_name="Audit Test MMC",
                    full_name="Audit Əməkdaş",
                    email=emp_email,
                    personal_email="emp_audit@gmail.com",
                    account_tier="user",
                    role_code="dispatcher",
                    password_hash=hash_password("EmpAudit123!"),
                    status="active",
                    email_verified=True,
                    central_metadata_json={"tenantId": "tenant-audit-01", "serviceLicenses": full_licenses},
                ),
            ]
        )
        await db.commit()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Employee logs in & views a table -> TABLE_VIEW logged with exact employee identity
        r_le = await client.post("/api/v1/auth/login", json={"email": emp_email, "password": "EmpAudit123!"})
        assert r_le.status_code == 200, r_le.text
        emp_hdr = {"Authorization": f"Bearer {r_le.json()['access_token']}"}

        r_track = await client.post(
            "/api/v1/admin/logs/track",
            headers=emp_hdr,
            json={
                "action": "TABLE_VIEW",
                "source_service": "09-road",
                "entity_type": "Reyslər Cədvəli",
                "entity_ref": "trips",
                "summary": "«Reyslər Cədvəli» cədvəlinə baxış edildi",
            },
        )
        assert r_track.status_code == 200, r_track.text
        tracked_id = r_track.json()["id"]

        # Employee without admin.audit_logs.view CANNOT read audit logs (403)
        assert (await client.get("/api/v1/admin/logs", headers=emp_hdr)).status_code == 403

        # 2. Owner logs in, creates a role -> automatically captured by AuditTrailMiddleware
        r_lo = await client.post("/api/v1/auth/login", json={"email": owner_email, "password": "OwnerAudit123!"})
        assert r_lo.status_code == 200, r_lo.text
        owner_hdr = {"Authorization": f"Bearer {r_lo.json()['access_token']}"}

        r_role = await client.post(
            "/api/v1/auth/roles",
            headers=owner_hdr,
            json={
                "code": "audit_custom_role_t",
                "name": "Audit Test Rolu",
                "permissions_json": ["email.inbox.use", "tables.trips.view"],
            },
        )
        assert r_role.status_code == 200, r_role.text
        created_role_id = r_role.json()["id"]

        # 3. Platform Super Admin (admin.uyol.app) creates a global role -> also logged & visible!
        admin_hdr = {"X-Internal-Sync-Secret": config.internal_sync_secret}
        r_grole = await client.post(
            "/api/v1/admin/global-roles",
            headers=admin_hdr,
            json={
                "code": "audit_global_role_t",
                "name": "Audit Qlobal Rol",
                "permissions_json": ["email.inbox.use"],
            },
        )
        assert r_grole.status_code == 201, r_grole.text
        grole_id = r_grole.json()["id"]

        # 4. API Immutability: DELETE, PUT, PATCH on logs ALL return 403 & record TAMPER_ATTEMPT!
        assert (await client.delete(f"/api/v1/admin/logs/{tracked_id}", headers=owner_hdr)).status_code == 403
        assert (
            await client.put(f"/api/v1/admin/logs/{tracked_id}", headers=owner_hdr, json={"summary": "fake"})
        ).status_code == 403
        assert (
            await client.patch(f"/api/v1/admin/logs/{tracked_id}", headers=admin_hdr, json={"summary": "fake"})
        ).status_code == 403

        # 5. Owner reads audit logs -> sees employee TABLE_VIEW, own CREATE, platform SUPER_ADMIN action, & TAMPER_ATTEMPT
        r_logs = await client.get("/api/v1/admin/logs?limit=200", headers=owner_hdr)
        assert r_logs.status_code == 200, r_logs.text
        body = r_logs.json()
        assert body["deletion_allowed"] is False
        assert body["mutation_allowed"] is False
        assert body["immutable_db_enforced"] is True

        logs = body["logs"]
        assert any(
            l["id"] == tracked_id
            and l["action"] == "TABLE_VIEW"
            and l["actor_email"] == emp_email
            and l["created_at"]
            for l in logs
        )
        assert any(
            l["action"] == "CREATE"
            and l["actor_email"] == owner_email
            and "audit_custom_role_t" in (l["entity_ref"] + l["summary"])
            for l in logs
        )
        assert any(
            l["action"] == "GLOBAL_ROLE_CREATED"
            and l["entity_ref"] == "audit_global_role_t"
            for l in logs
        )
        assert any(l["action"] == "TAMPER_ATTEMPT" and l["entity_ref"] == tracked_id for l in logs)

        # Clean up created test roles
        await client.delete(f"/api/v1/auth/roles/{created_role_id}", headers=owner_hdr)
        await client.delete(f"/api/v1/admin/global-roles/{grole_id}?force=true", headers=admin_hdr)

    # 6. Hard Database-Level Trigger Immutability Check: raw SQL UPDATE & DELETE MUST FAIL!
    async with AsyncSessionLocal() as db:
        with pytest.raises((IntegrityError, OperationalError, Exception)) as exc_upd:
            await db.execute(
                text("UPDATE admin_audit_logs SET summary = 'tampered' WHERE id = :lid"),
                {"lid": tracked_id},
            )
            await db.commit()
        await db.rollback()
        assert "AUDIT_LOG_IMMUTABLE" in str(exc_upd.value)

        with pytest.raises((IntegrityError, OperationalError, Exception)) as exc_del:
            await db.execute(
                text("DELETE FROM admin_audit_logs WHERE id = :lid"),
                {"lid": tracked_id},
            )
            await db.commit()
        await db.rollback()
        assert "AUDIT_LOG_IMMUTABLE" in str(exc_del.value)

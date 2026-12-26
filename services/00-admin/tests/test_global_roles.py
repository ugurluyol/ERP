from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

os.environ["APP_ENV"] = "dev"
os.environ["CENTRAL_ACCOUNT_ENABLED"] = "false"

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.auth_router import GLOBAL_ROLE_TENANT_ID, seed_auth_data  # noqa: E402
from app.auth_security import hash_password  # noqa: E402
from app.config import config  # noqa: E402
from app.database import AsyncSessionLocal, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AdminRole, AdminUserAccount  # noqa: E402
from uyol_sdk.permissions import PERMISSION_CATEGORIES, PERMISSIONS_CATALOG  # noqa: E402


@pytest.mark.asyncio
async def test_global_roles_admin_panel_and_strict_company_isolation():
    await init_db()

    future_exp = (datetime.now(timezone.utc) + timedelta(days=25)).isoformat()
    owner_a_email = "owner_a_global_test@test.uyol.app"
    owner_b_email = "owner_b_global_test@test.uyol.app"
    emp_a_email = "emp_a_global_test@test.uyol.app"

    async with AsyncSessionLocal() as db:
        await seed_auth_data(db)

        for em in (owner_a_email, owner_b_email, emp_a_email):
            row = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == em))).scalar_one_or_none()
            if row:
                await db.delete(row)
        for rc in ("global_custom_broker_test", "company_a_only_role"):
            rows = (await db.execute(select(AdminRole).where(AdminRole.code == rc))).scalars().all()
            for r in rows:
                await db.delete(r)
        await db.commit()

        full_licenses = {
            sid: {"serviceId": sid, "enabled": True, "expiresAt": future_exp}
            for sid in ("road", "logistics", "finance", "hr", "crm", "legal", "tasks", "analytics", "webpage")
        }
        db.add_all(
            [
                AdminUserAccount(
                    tenant_id="tenant-alpha-iso",
                    company_name="Alpha Logistics MMC",
                    full_name="Owner Alpha",
                    email=owner_a_email,
                    personal_email=owner_a_email,
                    account_tier="business",
                    role_code="owner",
                    password_hash=hash_password("AlphaPass123!"),
                    status="active",
                    email_verified=True,
                    central_metadata_json={
                        "tenantId": "tenant-alpha-iso",
                        "companyName": "Alpha Logistics MMC",
                        "serviceLicenses": full_licenses,
                    },
                ),
                AdminUserAccount(
                    tenant_id="tenant-beta-iso",
                    company_name="Beta Transport MMC",
                    full_name="Owner Beta",
                    email=owner_b_email,
                    personal_email=owner_b_email,
                    account_tier="business",
                    role_code="owner",
                    password_hash=hash_password("BetaPass123!"),
                    status="active",
                    email_verified=True,
                    central_metadata_json={
                        "tenantId": "tenant-beta-iso",
                        "companyName": "Beta Transport MMC",
                        "serviceLicenses": full_licenses,
                    },
                ),
            ]
        )
        await db.commit()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Login Company A & Company B
        r_la = await client.post("/api/v1/auth/login", json={"email": owner_a_email, "password": "AlphaPass123!"})
        assert r_la.status_code == 200, r_la.text
        hdr_a = {"Authorization": f"Bearer {r_la.json()['access_token']}"}

        r_lb = await client.post("/api/v1/auth/login", json={"email": owner_b_email, "password": "BetaPass123!"})
        assert r_lb.status_code == 200, r_lb.text
        hdr_b = {"Authorization": f"Bearer {r_lb.json()['access_token']}"}

        admin_panel_hdr = {"X-Internal-Sync-Secret": config.internal_sync_secret}

        # 1. Auth guards on /api/v1/admin/global-roles
        assert (await client.get("/api/v1/admin/global-roles")).status_code == 401
        assert (await client.get("/api/v1/admin/global-roles", headers=hdr_a)).status_code == 403

        # 2. admin.uyol.app fetches full atomic permissions catalog
        r_cat = await client.get("/api/v1/admin/global-roles/permissions-catalog", headers=admin_panel_hdr)
        assert r_cat.status_code == 200
        assert r_cat.json()["total"] == len(PERMISSIONS_CATALOG)
        assert len(r_cat.json()["categories"]) == len(PERMISSION_CATEGORIES)

        # 3. admin.uyol.app creates a NEW Global Role -> immediately visible in BOTH Company A & Company B
        r_gcreate = await client.post(
            "/api/v1/admin/global-roles",
            headers=admin_panel_hdr,
            json={
                "code": "global_custom_broker_test",
                "name": "Böyük Gömrük Brokeri",
                "description": "Bütün şirkətlər üçün standart gömrük və müqavilə rolu",
                "permissions_json": [
                    "legal.customs.declare",
                    "legal.contracts.create",
                    "logistics.tir_carnet.manage",
                    "tables.customs.view",
                ],
            },
        )
        assert r_gcreate.status_code == 201, r_gcreate.text
        g_role = r_gcreate.json()
        assert g_role["scope"] == "global"
        assert g_role["is_global"] is True
        assert g_role["tenant_id"] == GLOBAL_ROLE_TENANT_ID
        assert "email.inbox.use" in g_role["permissions_json"]
        assert "legal.customs.declare" in g_role["permissions_json"]

        # Both Company A and Company B see the new Global Role
        roles_a = (await client.get("/api/v1/auth/roles", headers=hdr_a)).json()["roles"]
        roles_b = (await client.get("/api/v1/auth/roles", headers=hdr_b)).json()["roles"]
        assert any(r["code"] == "global_custom_broker_test" and r["is_global"] for r in roles_a)
        assert any(r["code"] == "global_custom_broker_test" and r["is_global"] for r in roles_b)

        # Company Owner CANNOT directly mutate or delete a Global Role
        assert (
            await client.patch(
                f"/api/v1/auth/roles/{g_role['id']}",
                headers=hdr_a,
                json={"name": "Hacked Name"},
            )
        ).status_code == 403
        assert (await client.delete(f"/api/v1/auth/roles/{g_role['id']}", headers=hdr_a)).status_code == 403

        # Company A CAN customize a Global Role for ITSELF (?for_company=true) — Company B & Global stay untouched!
        r_ov = await client.patch(
            f"/api/v1/auth/roles/{g_role['id']}?for_company=true",
            headers=hdr_a,
            json={"permissions_json": ["email.inbox.use", "legal.customs.declare"]},
        )
        assert r_ov.status_code == 200, r_ov.text
        ov_role = r_ov.json()
        assert ov_role["tenant_id"] == "tenant-alpha-iso"
        assert ov_role["is_global"] is False
        assert "tables.customs.view" not in ov_role["permissions_json"]
        # Company B STILL sees the original untouched Global Role!
        roles_b_check = (await client.get("/api/v1/auth/roles", headers=hdr_b)).json()["roles"]
        b_match = next(r for r in roles_b_check if r["code"] == "global_custom_broker_test")
        assert b_match["is_global"] is True
        assert "tables.customs.view" in b_match["permissions_json"]
        # Reverting Company A's override deletes only Company A's copy, restoring Global template
        assert (await client.delete(f"/api/v1/auth/roles/{ov_role['id']}", headers=hdr_a)).status_code == 200

        # 4. Company A creates its OWN private Company Role
        r_crole = await client.post(
            "/api/v1/auth/roles",
            headers=hdr_a,
            json={
                "code": "company_a_only_role",
                "name": "Alpha Daxili Menecer",
                "description": "Yalnız Alpha şirkəti üçün",
                "permissions_json": ["crm.leads.manage", "email.inbox.use"],
            },
        )
        assert r_crole.status_code == 200, r_crole.text
        c_role = r_crole.json()
        assert c_role["scope"] == "company"
        assert c_role["is_global"] is False
        assert c_role["tenant_id"] == "tenant-alpha-iso"

        # Company A sees it; Company B does NOT see it and CANNOT touch it
        roles_a2 = (await client.get("/api/v1/auth/roles", headers=hdr_a)).json()["roles"]
        roles_b2 = (await client.get("/api/v1/auth/roles", headers=hdr_b)).json()["roles"]
        assert any(r["code"] == "company_a_only_role" for r in roles_a2)
        assert not any(r["code"] == "company_a_only_role" for r in roles_b2)
        assert (
            await client.patch(
                f"/api/v1/auth/roles/{c_role['id']}",
                headers=hdr_b,
                json={"name": "Beta Hijack"},
            )
        ).status_code == 403
        assert (await client.delete(f"/api/v1/auth/roles/{c_role['id']}", headers=hdr_b)).status_code == 403

        # 5. STRICT NON-INTERFERENCE: admin.uyol.app NEVER sees or touches Company A's private role!
        g_list = (await client.get("/api/v1/admin/global-roles", headers=admin_panel_hdr)).json()
        assert all(r["is_global"] and r["scope"] == "global" for r in g_list["roles"])
        assert not any(r["code"] == "company_a_only_role" for r in g_list["roles"])
        assert (await client.get(f"/api/v1/admin/global-roles/{c_role['id']}", headers=admin_panel_hdr)).status_code == 404
        assert (
            await client.patch(
                f"/api/v1/admin/global-roles/{c_role['id']}",
                headers=admin_panel_hdr,
                json={"name": "Cannot Touch Company Role"},
            )
        ).status_code == 404
        assert (
            await client.delete(f"/api/v1/admin/global-roles/{c_role['id']}", headers=admin_panel_hdr)
        ).status_code == 404

        # 6. Company A assigns the Global Role to an employee, then admin.uyol.app updates & force-deletes it
        r_emp = await client.post(
            "/api/v1/auth/accounts/employee",
            headers=hdr_a,
            json={
                "full_name": "Broker Employee",
                "email": emp_a_email,
                "personal_email": "broker_emp@gmail.com",
                "position": "Broker",
                "role_code": "global_custom_broker_test",
            },
        )
        assert r_emp.status_code == 200, r_emp.text
        assert "legal.customs.declare" in r_emp.json()["account"]["action_permissions"]

        # Update Global Role from admin.uyol.app
        r_gpatch = await client.patch(
            f"/api/v1/admin/global-roles/{g_role['id']}",
            headers=admin_panel_hdr,
            json={
                "name": "Böyük Gömrük & TIR Brokeri",
                "permissions_json": ["legal.customs.declare", "logistics.tir_carnet.manage", "finance.invoice.create"],
            },
        )
        assert r_gpatch.status_code == 200, r_gpatch.text
        assert r_gpatch.json()["assigned_users_count"] >= 1
        assert "finance.invoice.create" in r_gpatch.json()["permissions_json"]

        # Deleting an in-use Global Role without force returns 409; with ?force=true succeeds & reassigns
        r_gdel_block = await client.delete(f"/api/v1/admin/global-roles/{g_role['id']}", headers=admin_panel_hdr)
        assert r_gdel_block.status_code == 409
        r_gdel_force = await client.delete(
            f"/api/v1/admin/global-roles/{g_role['id']}?force=true", headers=admin_panel_hdr
        )
        assert r_gdel_force.status_code == 200
        assert r_gdel_force.json()["reassigned_users"] >= 1

        # Clean up Company A's private role
        assert (await client.delete(f"/api/v1/auth/roles/{c_role['id']}", headers=hdr_a)).status_code == 200

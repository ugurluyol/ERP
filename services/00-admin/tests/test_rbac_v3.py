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

from app.auth_security import hash_password  # noqa: E402
from app.database import AsyncSessionLocal, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AdminRole, AdminUserAccount  # noqa: E402
from uyol_sdk.permissions import PERMISSIONS_CATALOG  # noqa: E402


@pytest.mark.asyncio
async def test_granular_rbac_roles_multi_admin_and_balance_permissions():
    await init_db()

    future_exp = (datetime.now(timezone.utc) + timedelta(days=25)).isoformat()
    owner_email = "owner_rbac3@test.uyol.app"
    admin2_email = "admin2_rbac3@test.uyol.app"
    acc_email = "muhasib_rbac3@test.uyol.app"

    async with AsyncSessionLocal() as db:
        from app.auth_router import seed_auth_data

        await seed_auth_data(db)

        for em in (owner_email, admin2_email, acc_email):
            row = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == em))).scalar_one_or_none()
            if row:
                await db.delete(row)
        custom_r = (await db.execute(select(AdminRole).where(AdminRole.code == "payroll_clerk_test"))).scalar_one_or_none()
        if custom_r:
            await db.delete(custom_r)
        await db.commit()

        owner = AdminUserAccount(
            tenant_id="tenant-rbac3",
            company_name="RBAC3 Logistics MMC",
            full_name="Owner RBAC3",
            email=owner_email,
            personal_email=owner_email,
            account_tier="business",
            role_code="owner",
            password_hash=hash_password("OwnerPass123!"),
            status="active",
            email_verified=True,
            central_metadata_json={
                "tenantId": "tenant-rbac3",
                "companyName": "RBAC3 Logistics MMC",
                "serviceLicenses": {
                    "road": {"serviceId": "road", "enabled": True, "expiresAt": future_exp},
                    "logistics": {"serviceId": "logistics", "enabled": True, "expiresAt": future_exp},
                    "finance": {"serviceId": "finance", "enabled": True, "expiresAt": future_exp},
                    "hr": {"serviceId": "hr", "enabled": True, "expiresAt": future_exp},
                    "tasks": {"serviceId": "tasks", "enabled": True, "expiresAt": future_exp},
                },
            },
        )
        db.add(owner)
        await db.commit()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Owner logs in & reads full 100+ atomic permissions catalog
        r_login = await client.post("/api/v1/auth/login", json={"email": owner_email, "password": "OwnerPass123!"})
        assert r_login.status_code == 200, r_login.text
        owner_hdr = {"Authorization": f"Bearer {r_login.json()['access_token']}"}

        r_cat = await client.get("/api/v1/auth/permissions-catalog", headers=owner_hdr)
        assert r_cat.status_code == 200
        assert r_cat.json()["total"] == len(PERMISSIONS_CATALOG)
        assert r_cat.json()["total"] >= 100

        # 2. Create a custom granular role (only payroll transfer + invoices + tables)
        r_role = await client.post(
            "/api/v1/auth/roles",
            headers=owner_hdr,
            json={
                "code": "payroll_clerk_test",
                "name": "Maaş & Faktura Mütəxəssisi",
                "description": "Yalnız maaş köçürməsi və faktura",
                "permissions_json": [
                    "hr.payroll.calculate",
                    "hr.payroll.transfer",
                    "finance.invoice.create",
                    "tables.payroll.view",
                    "email.inbox.use",
                ],
            },
        )
        assert r_role.status_code == 200, r_role.text
        created_role = r_role.json()
        assert "hr.payroll.transfer" in created_role["permissions_json"]
        assert "finance" in created_role["allowed_services"]
        assert "hr" in created_role["allowed_services"]

        # 3. Assign Multi-Admin (`company_admin`) to a second employee — default NO balance access!
        r_adm2 = await client.post(
            "/api/v1/auth/accounts/employee",
            headers=owner_hdr,
            json={
                "full_name": "İkinci Admin",
                "email": admin2_email,
                "personal_email": "admin2@gmail.com",
                "position": "Şirkət Admini",
                "role_code": "company_admin",
            },
        )
        assert r_adm2.status_code == 200, r_adm2.text
        adm2 = r_adm2.json()["account"]
        assert adm2["is_admin"] is True
        assert "admin" in adm2["allowed_services"]
        assert "admin.users.create" in adm2["action_permissions"]
        assert "admin.balance.view" not in adm2["action_permissions"]
        assert "admin.balance.topup" not in adm2["action_permissions"]

        # Activate second admin locally & log in
        async with AsyncSessionLocal() as db:
            u2 = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == adm2["id"]))).scalar_one()
            u2.password_hash = hash_password("Admin2Pass123!")
            u2.status = "active"
            await db.commit()

        r_adm2_login = await client.post("/api/v1/auth/login", json={"email": admin2_email, "password": "Admin2Pass123!"})
        assert r_adm2_login.status_code == 200, r_adm2_login.text
        adm2_hdr = {"Authorization": f"Bearer {r_adm2_login.json()['access_token']}"}

        # Second admin CAN list accounts, CANNOT view balance yet
        assert (await client.get("/api/v1/auth/accounts", headers=adm2_hdr)).status_code == 200
        assert (await client.get("/api/v1/admin/balance", headers=adm2_hdr)).status_code == 403

        # 4. Owner grants `admin.balance.view` (but NOT `topup`) to second admin via extra_permissions!
        r_grant_bal = await client.patch(
            f"/api/v1/auth/accounts/{adm2['id']}",
            headers=owner_hdr,
            json={"extra_permissions": ["admin.balance.view"]},
        )
        assert r_grant_bal.status_code == 200
        assert "admin.balance.view" in r_grant_bal.json()["account"]["action_permissions"]

        # Now second admin CAN view balance (200) but still CANNOT topup (403)!
        assert (await client.get("/api/v1/admin/balance", headers=adm2_hdr)).status_code == 200
        assert (
            await client.post(
                "/api/v1/admin/balance/topup",
                headers=adm2_hdr,
                json={"amount": 100, "payment_method": "bank_transfer"},
            )
        ).status_code == 403

        # 5. Create employee with custom role `payroll_clerk_test` and test role reassignment
        r_emp = await client.post(
            "/api/v1/auth/accounts/employee",
            headers=owner_hdr,
            json={
                "full_name": "Aynurə Mühasib",
                "email": acc_email,
                "personal_email": "aynura@gmail.com",
                "position": "Baş Mühasib",
                "role_code": "payroll_clerk_test",
            },
        )
        assert r_emp.status_code == 200, r_emp.text
        emp = r_emp.json()["account"]
        assert "hr.payroll.transfer" in emp["action_permissions"]
        assert "finance.invoice.create" in emp["action_permissions"]
        assert "admin.users.create" not in emp["action_permissions"]
        assert emp["is_admin"] is False

        # Delete custom role cleanly
        r_del_role = await client.delete(f"/api/v1/auth/roles/{created_role['id']}", headers=owner_hdr)
        assert r_del_role.status_code == 200

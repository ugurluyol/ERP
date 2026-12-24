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
from app.models import AdminUserAccount  # noqa: E402
from uyol_sdk.service_licenses import SERVICE_SECTIONS_CATALOG  # noqa: E402


@pytest.mark.asyncio
async def test_employee_section_permissions_default_all_and_restrictions():
    await init_db()

    future_exp = (datetime.now(timezone.utc) + timedelta(days=25)).isoformat()
    owner_email = "owner_sec_perm@test.uyol.app"
    emp_default_email = "emp_sec_default@test.uyol.app"
    emp_restricted_email = "emp_sec_restricted@test.uyol.app"

    async with AsyncSessionLocal() as db:
        from app.auth_router import seed_auth_data

        await seed_auth_data(db)

        for em in (owner_email, emp_default_email, emp_restricted_email):
            row = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == em))).scalar_one_or_none()
            if row:
                await db.delete(row)
        await db.commit()

        owner = AdminUserAccount(
            tenant_id="tenant-sec-perm",
            company_name="SecPerm MMC",
            full_name="Owner SecPerm",
            email=owner_email,
            personal_email=owner_email,
            account_tier="business",
            role_code="owner",
            password_hash=hash_password("OwnerPass123!"),
            status="active",
            email_verified=True,
            central_metadata_json={
                "tenantId": "tenant-sec-perm",
                "companyName": "SecPerm MMC",
                "serviceLicenses": {
                    "logistics": {"serviceId": "logistics", "enabled": True, "expiresAt": future_exp},
                    "tasks": {"serviceId": "tasks", "enabled": True, "expiresAt": future_exp},
                },
            },
        )
        db.add(owner)
        await db.commit()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Owner logs in
        r_login = await client.post(
            "/api/v1/auth/login",
            json={"email": owner_email, "password": "OwnerPass123!"},
        )
        assert r_login.status_code == 200, r_login.text
        owner_token = r_login.json()["access_token"]
        owner_headers = {"Authorization": f"Bearer {owner_token}"}

        # Owner /me has ALL sections for every active service
        r_owner_me = await client.get("/api/v1/auth/me", headers=owner_headers)
        assert r_owner_me.status_code == 200
        owner_sections = r_owner_me.json()["allowed_sections"]
        assert owner_sections["logistics"] == [s["id"] for s in SERVICE_SECTIONS_CATALOG["logistics"]]
        assert owner_sections["email"] == [s["id"] for s in SERVICE_SECTIONS_CATALOG["email"]]

        # Assignable services list includes `sections` metadata
        r_acc = await client.get("/api/v1/auth/accounts", headers=owner_headers)
        assert r_acc.status_code == 200
        log_svc = next(s for s in r_acc.json()["assignable_services"] if s["id"] == "logistics")
        assert len(log_svc["sections"]) == len(SERVICE_SECTIONS_CATALOG["logistics"])

        # 2. Create employee WITHOUT custom_allowed_sections -> DEFAULT = ALL sections allowed!
        r_emp1 = await client.post(
            "/api/v1/auth/accounts/employee",
            headers=owner_headers,
            json={
                "full_name": "Default Employee",
                "email": emp_default_email,
                "personal_email": "default.emp@gmail.com",
                "position": "Dispetçer",
                "custom_allowed_services": ["logistics", "tasks", "email"],
            },
        )
        assert r_emp1.status_code == 200, r_emp1.text
        emp1 = r_emp1.json()["account"]
        assert emp1["custom_allowed_sections"] == {}
        assert emp1["allowed_sections"]["logistics"] == [s["id"] for s in SERVICE_SECTIONS_CATALOG["logistics"]]
        assert emp1["allowed_sections"]["tasks"] == [s["id"] for s in SERVICE_SECTIONS_CATALOG["tasks"]]
        assert emp1["allowed_sections"]["email"] == [s["id"] for s in SERVICE_SECTIONS_CATALOG["email"]]

        # 3. Create employee WITH section restrictions on logistics (only overview & shipments)
        r_emp2 = await client.post(
            "/api/v1/auth/accounts/employee",
            headers=owner_headers,
            json={
                "full_name": "Restricted Employee",
                "email": emp_restricted_email,
                "personal_email": "restricted.emp@gmail.com",
                "position": "Operator",
                "custom_allowed_services": ["logistics", "tasks", "email"],
                "custom_allowed_sections": {
                    "logistics": ["overview", "shipments", "nonexistent_tab"],
                    "admin": ["accounts"],  # must be stripped
                },
            },
        )
        assert r_emp2.status_code == 200, r_emp2.text
        emp2 = r_emp2.json()["account"]
        assert emp2["custom_allowed_sections"] == {"logistics": ["overview", "shipments"]}
        assert emp2["allowed_sections"]["logistics"] == ["overview", "shipments"]
        # Unspecified services default to ALL sections
        assert emp2["allowed_sections"]["tasks"] == [s["id"] for s in SERVICE_SECTIONS_CATALOG["tasks"]]
        assert emp2["allowed_sections"]["email"] == [s["id"] for s in SERVICE_SECTIONS_CATALOG["email"]]

        # 4. PATCH employee: restore all logistics sections -> override normalizes back to {} (default-all)
        all_log_ids = [s["id"] for s in SERVICE_SECTIONS_CATALOG["logistics"]]
        r_patch_all = await client.patch(
            f"/api/v1/auth/accounts/{emp2['id']}",
            headers=owner_headers,
            json={"custom_allowed_sections": {"logistics": all_log_ids}},
        )
        assert r_patch_all.status_code == 200, r_patch_all.text
        assert r_patch_all.json()["account"]["custom_allowed_sections"] == {}
        assert r_patch_all.json()["account"]["allowed_sections"]["logistics"] == all_log_ids

        # 5. PATCH employee: restrict tasks to ["kanban"], then remove tasks service -> override pruned!
        r_patch_sub = await client.patch(
            f"/api/v1/auth/accounts/{emp2['id']}",
            headers=owner_headers,
            json={"custom_allowed_sections": {"tasks": ["kanban"]}},
        )
        assert r_patch_sub.status_code == 200
        assert r_patch_sub.json()["account"]["allowed_sections"]["tasks"] == ["kanban"]

        r_patch_rm = await client.patch(
            f"/api/v1/auth/accounts/{emp2['id']}",
            headers=owner_headers,
            json={"custom_allowed_services": ["logistics", "email"]},
        )
        assert r_patch_rm.status_code == 200
        assert "tasks" not in r_patch_rm.json()["account"]["custom_allowed_sections"]

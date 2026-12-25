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
REPO_SHARED = SERVICE_ROOT.parents[1] / "shared"
for p in (str(SERVICE_ROOT), str(REPO_SHARED)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.auth_router import seed_auth_data  # noqa: E402
from app.auth_security import hash_password  # noqa: E402
from app.database import AsyncSessionLocal, engine, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import AdminUserAccount  # noqa: E402
from uyol_sdk.dynamic_columns import init_dynamic_columns_schema  # noqa: E402
from uyol_sdk.permissions import DEFAULT_ROLE_PERMISSIONS, PERMISSION_BY_KEY  # noqa: E402


def test_table_column_permissions_catalog():
    for key in (
        "tables.columns.add",
        "tables.columns.delete",
        "tables.columns.bind_inputs",
        "tables.columns.edit_placement",
    ):
        assert key in PERMISSION_BY_KEY
        assert key in DEFAULT_ROLE_PERMISSIONS["owner"]
        assert key in DEFAULT_ROLE_PERMISSIONS["super_admin"]
        assert key not in DEFAULT_ROLE_PERMISSIONS["viewer"]
        assert key not in DEFAULT_ROLE_PERMISSIONS["dispatcher"]

    # company_admin has add/bind/edit_placement by default, NOT destructive delete!
    assert "tables.columns.add" in DEFAULT_ROLE_PERMISSIONS["company_admin"]
    assert "tables.columns.bind_inputs" in DEFAULT_ROLE_PERMISSIONS["company_admin"]
    assert "tables.columns.delete" not in DEFAULT_ROLE_PERMISSIONS["company_admin"]


@pytest.mark.asyncio
async def test_dynamic_columns_target_forms_rbac_and_tenant_isolation():
    await init_db()
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await seed_auth_data(db)

    future_exp = (datetime.now(timezone.utc) + timedelta(days=25)).isoformat()
    owner_a = "owner_dyn_a@test.uyol.app"
    owner_b = "owner_dyn_b@test.uyol.app"
    emp_no_perm = "emp_dyn_noperm@test.uyol.app"
    emp_add_only = "emp_dyn_addonly@test.uyol.app"

    async with AsyncSessionLocal() as db:
        for em in (owner_a, owner_b, emp_no_perm, emp_add_only):
            row = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == em))).scalar_one_or_none()
            if row:
                await db.delete(row)
        await db.commit()

        lics = {"road": {"serviceId": "road", "enabled": True, "expiresAt": future_exp}}
        db.add_all(
            [
                AdminUserAccount(
                    tenant_id="tenant-dyn-alpha",
                    company_name="Dyn Alpha MMC",
                    full_name="Alpha Owner",
                    email=owner_a,
                    personal_email=owner_a,
                    account_tier="business",
                    role_code="owner",
                    password_hash=hash_password("AlphaDyn123!"),
                    status="active",
                    email_verified=True,
                    central_metadata_json={"tenantId": "tenant-dyn-alpha", "serviceLicenses": lics},
                ),
                AdminUserAccount(
                    tenant_id="tenant-dyn-beta",
                    company_name="Dyn Beta MMC",
                    full_name="Beta Owner",
                    email=owner_b,
                    personal_email=owner_b,
                    account_tier="business",
                    role_code="owner",
                    password_hash=hash_password("BetaDyn123!"),
                    status="active",
                    email_verified=True,
                    central_metadata_json={"tenantId": "tenant-dyn-beta", "serviceLicenses": lics},
                ),
                AdminUserAccount(
                    tenant_id="tenant-dyn-alpha",
                    company_name="Dyn Alpha MMC",
                    full_name="Dispatcher NoPerm",
                    email=emp_no_perm,
                    personal_email="noperm@gmail.com",
                    account_tier="user",
                    role_code="dispatcher",
                    password_hash=hash_password("EmpDyn123!"),
                    status="active",
                    email_verified=True,
                    central_metadata_json={"tenantId": "tenant-dyn-alpha", "serviceLicenses": lics},
                ),
                AdminUserAccount(
                    tenant_id="tenant-dyn-alpha",
                    company_name="Dyn Alpha MMC",
                    full_name="Emp AddOnly",
                    email=emp_add_only,
                    personal_email="addonly@gmail.com",
                    account_tier="user",
                    role_code="dispatcher",
                    extra_permissions=["tables.columns.add"],
                    password_hash=hash_password("EmpDyn123!"),
                    status="active",
                    email_verified=True,
                    central_metadata_json={"tenantId": "tenant-dyn-alpha", "serviceLicenses": lics},
                ),
            ]
        )
        await db.commit()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        async def _login(email: str, pw: str) -> dict[str, str]:
            r = await client.post("/api/v1/auth/login", json={"email": email, "password": pw})
            assert r.status_code == 200, r.text
            return {"Authorization": f"Bearer {r.json()['access_token']}"}

        hdr_a = await _login(owner_a, "AlphaDyn123!")
        hdr_b = await _login(owner_b, "BetaDyn123!")
        hdr_noperm = await _login(emp_no_perm, "EmpDyn123!")
        hdr_addonly = await _login(emp_add_only, "EmpDyn123!")

        entity = "custom_test_table"

        # 1. Employee without tables.columns.add gets 403
        assert (
            await client.post(
                f"/api/v1/schema/{entity}/columns",
                headers=hdr_noperm,
                json={"label": "Plomb Nomresi", "data_type": "text", "target_forms": ["road_new_trip"]},
            )
        ).status_code == 403

        # 2. Employee with tables.columns.add but WITHOUT tables.columns.bind_inputs gets 403 when binding forms
        assert (
            await client.post(
                f"/api/v1/schema/{entity}/columns",
                headers=hdr_addonly,
                json={"label": "Plomb Nomresi", "data_type": "text", "target_forms": ["road_new_trip"]},
            )
        ).status_code == 403

        # 3. Owner A creates column bound to road_new_trip & road_edit_trip
        r_create = await client.post(
            f"/api/v1/schema/{entity}/columns",
            headers=hdr_a,
            json={
                "label": "Plomb Nomresi",
                "data_type": "text",
                "target_forms": ["road_new_trip", "road_edit_trip"],
                "is_required": False,
            },
        )
        assert r_create.status_code == 200, r_create.text
        col = r_create.json()
        col_id = col["id"]
        col_key = col["column_key"]
        assert col["target_forms"] == ["road_new_trip", "road_edit_trip"]

        # 4. Target-form lookup returns the column for Company A, and 0 columns for Company B!
        r_ta = await client.get("/api/v1/schema/by-target/road_new_trip", headers=hdr_a)
        assert r_ta.status_code == 200
        assert any(c["id"] == col_id for c in r_ta.json()["columns"])

        r_tb = await client.get("/api/v1/schema/by-target/road_new_trip", headers=hdr_b)
        assert r_tb.status_code == 200
        assert not any(c["id"] == col_id for c in r_tb.json()["columns"])

        # 5. Batch cell save & filled_rows_count check
        r_batch = await client.post(
            f"/api/v1/schema/{entity}/rows/TRIP-999/cells/batch",
            headers=hdr_a,
            json={"cells": {col_key: "PLB-2026-77"}},
        )
        assert r_batch.status_code == 200, r_batch.text
        assert r_batch.json()["saved"][col_key] == "PLB-2026-77"

        r_schema = await client.get(f"/api/v1/schema/{entity}", headers=hdr_a)
        assert r_schema.status_code == 200
        s_col = next(c for c in r_schema.json()["columns"] if c["id"] == col_id)
        assert s_col["filled_rows_count"] == 1
        assert r_schema.json()["values"]["TRIP-999"][col_key]["value"] == "PLB-2026-77"

        # 6. Update target form placement via PATCH (blocked for emp_no_perm, allowed for Owner A)
        assert (
            await client.patch(
                f"/api/v1/schema/{entity}/columns/{col_id}",
                headers=hdr_noperm,
                json={"target_forms": ["road_edit_trip"]},
            )
        ).status_code == 403

        r_patch = await client.patch(
            f"/api/v1/schema/{entity}/columns/{col_id}",
            headers=hdr_a,
            json={"target_forms": ["road_edit_trip"]},
        )
        assert r_patch.status_code == 200
        assert r_patch.json()["target_forms"] == ["road_edit_trip"]

        # 7. Delete blocked without tables.columns.delete, succeeds for Owner A
        assert (
            await client.delete(f"/api/v1/schema/{entity}/columns/{col_id}", headers=hdr_addonly)
        ).status_code == 403

        r_del = await client.delete(f"/api/v1/schema/{entity}/columns/{col_id}", headers=hdr_a)
        assert r_del.status_code == 200
        assert r_del.json()["deleted"] is True

        # Removed from target form too!
        r_ta_after = await client.get("/api/v1/schema/by-target/road_edit_trip", headers=hdr_a)
        assert not any(c["id"] == col_id for c in r_ta_after.json()["columns"])

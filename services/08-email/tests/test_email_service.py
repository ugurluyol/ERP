from __future__ import annotations

import os
import sys
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO_ROOT / "shared"))
sys.path.insert(0, str(SERVICE_ROOT))

os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"

import pytest
from httpx import ASGITransport, AsyncClient

from app.crypto import decrypt_secret, encrypt_secret
from app.main import app, get_current_erp_user
from app.config import config


def _fake_owner():
    return {
        "id": "u-owner-1",
        "tenant_id": "uyol-tenant-01",
        "company_name": "U YOL Logistics MMC",
        "full_name": "Elşən Məmmədov",
        "email": "elshan@uyol.app",
        "role_code": "owner",
        "permissions": {"can_manage_employees": True},
    }


def test_crypto_roundtrip():
    secret = "SüperGizliŞifrə123!"
    enc = encrypt_secret(secret)
    assert enc != secret
    assert decrypt_secret(enc) == secret


@pytest.mark.asyncio
async def test_email_service_core_endpoints():
    app.dependency_overrides[get_current_erp_user] = _fake_owner
    try:
        async with app.router.lifespan_context(app):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                r = await client.get("/health")
                assert r.status_code == 200
                assert r.json()["service"] == "08-email"

                # Internal sync from 00-admin
                rs = await client.post(
                    "/api/v1/email/internal/sync-account",
                    headers={"X-Internal-Sync-Secret": config.internal_sync_secret},
                    json={
                        "event": "password_updated",
                        "tenant_id": "uyol-tenant-01",
                        "user_id": "u-owner-1",
                        "company_name": "U YOL Logistics MMC",
                        "full_name": "Elşən Məmmədov",
                        "email": "elshan@uyol.app",
                        "role_code": "owner",
                        "raw_password": "TestMailPassword123!",
                    },
                )
                assert rs.status_code == 200
                assert rs.json()["synced"] is True

                # Profile shows credentials synced
                rm = await client.get("/api/v1/email/me")
                assert rm.status_code == 200
                assert rm.json()["mailbox"]["has_credentials"] is True

                # Custom company domain (@ab-logistics.az)
                rd = await client.post("/api/v1/email/domains", json={"domain": "ab-logistics.az"})
                assert rd.status_code == 200
                assert rd.json()["domain"]["domain"] == "ab-logistics.az"
                assert len(rd.json()["domain"]["dns_records"]) == 3

                # Drafts & Templates
                r_tpl = await client.get("/api/v1/email/templates")
                assert r_tpl.status_code == 200
                assert len(r_tpl.json()["templates"]) >= 4

                r_dr = await client.post(
                    "/api/v1/email/drafts",
                    json={"to_list": "client@partner.az", "subject": "CMR", "body_text": "Test"},
                )
                assert r_dr.status_code == 200
                draft_id = r_dr.json()["id"]
                assert (await client.delete(f"/api/v1/email/drafts/{draft_id}")).status_code == 200
    finally:
        app.dependency_overrides.clear()

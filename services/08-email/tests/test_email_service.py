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
        "company_name": "UYOL Logistics MMC",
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
                        "company_name": "UYOL Logistics MMC",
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


@pytest.mark.asyncio
async def test_email_schedules_once_and_recurring(monkeypatch):
    from datetime import datetime, timedelta, timezone
    from app import scheduler as sched_mod

    sent_calls: list[dict] = []

    def _fake_smtp(creds, **kwargs):
        sent_calls.append({"from": creds.email_address, **kwargs})
        return {"sent": True}

    monkeypatch.setattr(sched_mod, "send_mail_smtp", _fake_smtp)

    app.dependency_overrides[get_current_erp_user] = _fake_owner
    try:
        async with app.router.lifespan_context(app):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                # Sync mailbox password first
                await client.post(
                    "/api/v1/email/internal/sync-account",
                    headers={"X-Internal-Sync-Secret": config.internal_sync_secret},
                    json={
                        "event": "password_updated",
                        "tenant_id": "uyol-tenant-01",
                        "user_id": "u-owner-1",
                        "company_name": "UYOL Logistics MMC",
                        "full_name": "Elşən Məmmədov",
                        "email": "elshan@uyol.app",
                        "role_code": "owner",
                        "raw_password": "TestMailPassword123!",
                    },
                )

                # 1. One-time scheduled email (future date + time)
                tomorrow = (datetime.now(timezone.utc) + timedelta(days=2)).strftime("%Y-%m-%d")
                r_once = await client.post(
                    "/api/v1/email/schedules",
                    json={
                        "schedule_type": "once",
                        "to_list": "partner@client.az",
                        "subject": "Hazır Məktub Planı",
                        "body_text": "Salam, planlı məktubdur.",
                        "scheduled_date": tomorrow,
                        "send_time": "10:30",
                        "timezone_name": "Asia/Baku",
                    },
                )
                assert r_once.status_code == 201, r_once.text
                once_id = r_once.json()["schedule"]["id"]
                assert r_once.json()["schedule"]["status"] == "active"
                assert r_once.json()["schedule"]["next_run_local"].endswith("10:30")

                # 2. Automated calendar_dates email (multiple calendar dates)
                d1 = (datetime.now(timezone.utc) + timedelta(days=3)).strftime("%Y-%m-%d")
                d2 = (datetime.now(timezone.utc) + timedelta(days=10)).strftime("%Y-%m-%d")
                r_cal = await client.post(
                    "/api/v1/email/schedules",
                    json={
                        "title": "Kalendar Hesabatı",
                        "schedule_type": "calendar_dates",
                        "to_list": "finance@client.az",
                        "subject": "Aylıq Akt",
                        "body_text": "Avtomatik kalendar göndərişi",
                        "calendar_dates": [d1, d2],
                        "send_time": "09:15",
                    },
                )
                assert r_cal.status_code == 201, r_cal.text
                cal_id = r_cal.json()["schedule"]["id"]

                # 3. Weekly recurring email (Mon & Thu at 08:45)
                r_wk = await client.post(
                    "/api/v1/email/schedules",
                    json={
                        "title": "Həftəlik Reys Xülasəsi",
                        "schedule_type": "weekly",
                        "to_list": "ops@uyol.app",
                        "subject": "Həftəlik Xülasə",
                        "body_text": "Avtomatik həftəlik məktub",
                        "days_of_week": [0, 3],
                        "send_time": "08:45",
                    },
                )
                assert r_wk.status_code == 201, r_wk.text
                wk_id = r_wk.json()["schedule"]["id"]

                # 4. Pause & resume
                r_p = await client.patch(f"/api/v1/email/schedules/{wk_id}", json={"status": "paused"})
                assert r_p.status_code == 200 and r_p.json()["schedule"]["status"] == "paused"
                r_r = await client.patch(f"/api/v1/email/schedules/{wk_id}", json={"status": "active"})
                assert r_r.status_code == 200 and r_r.json()["schedule"]["status"] == "active"

                # 5. Send now triggers mocked SMTP cleanly and increments run_count
                r_now = await client.post(f"/api/v1/email/schedules/{once_id}/send-now")
                assert r_now.status_code == 200, r_now.text
                assert r_now.json()["schedule"]["run_count"] == 1
                assert r_now.json()["schedule"]["status"] == "completed"
                assert len(sent_calls) == 1
                assert sent_calls[0]["subject"] == "Hazır Məktub Planı"

                # 6. List & Delete
                r_list = await client.get("/api/v1/email/schedules")
                assert len(r_list.json()["schedules"]) == 3
                assert (await client.delete(f"/api/v1/email/schedules/{cal_id}")).status_code == 200
    finally:
        app.dependency_overrides.clear()

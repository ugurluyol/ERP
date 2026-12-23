from __future__ import annotations

import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient


@pytest.mark.asyncio
async def test_business_admin_balance_rbac_and_ledger(monkeypatch):
    svc_dir = Path(__file__).resolve().parents[1]
    if str(svc_dir) not in sys.path:
        sys.path.insert(0, str(svc_dir))

    with tempfile.TemporaryDirectory() as tmpdir:
        db_file = Path(tmpdir) / "test_balance.db"
        monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_file.as_posix()}")
        monkeypatch.setenv("INTERNAL_SYNC_SECRET", "test-sync-secret-123")

        from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
        import app.database as db_mod
        import app.main as main_mod
        from app.auth_security import hash_token
        from app.config import config
        from app.models import AdminAuthSession, AdminUserAccount

        monkeypatch.setattr(config, "internal_sync_secret", "test-sync-secret-123")

        test_engine = create_async_engine(f"sqlite+aiosqlite:///{db_file.as_posix()}", future=True)
        test_session_local = async_sessionmaker(bind=test_engine, expire_on_commit=False, autoflush=False)

        async with test_engine.begin() as conn:
            await conn.run_sync(db_mod.Base.metadata.create_all)

        async def _override_get_db():
            async with test_session_local() as s:
                yield s

        main_mod.app.dependency_overrides[db_mod.get_db] = _override_get_db
        try:
            async with test_session_local() as s:
                biz = AdminUserAccount(
                    tenant_id="tenant-alpha",
                    company_name="Alpha Logistics MMC",
                    full_name="Elshan Boss",
                    email="boss@alpha.az",
                    account_tier="business",
                    role_code="owner",
                    status="active",
                )
                emp = AdminUserAccount(
                    tenant_id="tenant-alpha",
                    company_name="Alpha Logistics MMC",
                    full_name="Kamran User",
                    email="kamran@alpha.az",
                    account_tier="user",
                    role_code="dispatcher",
                    status="active",
                )
                sup = AdminUserAccount(
                    tenant_id="tenant-platform",
                    company_name="UYOL Platform",
                    full_name="Super Admin",
                    email="super@uyol.app",
                    account_tier="super_admin",
                    role_code="super_admin",
                    status="active",
                )
                s.add_all([biz, emp, sup])
                await s.flush()

                exp = datetime.now(timezone.utc) + timedelta(hours=2)
                s.add_all(
                    [
                        AdminAuthSession(user_id=biz.id, token_hash=hash_token("tok-biz"), expires_at=exp),
                        AdminAuthSession(user_id=emp.id, token_hash=hash_token("tok-emp"), expires_at=exp),
                        AdminAuthSession(user_id=sup.id, token_hash=hash_token("tok-sup"), expires_at=exp),
                    ]
                )
                await s.commit()

            transport = ASGITransport(app=main_mod.app)
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                # 1. Employee (ERP_USER) is strictly blocked (403)
                r_emp = await client.get("/api/v1/admin/balance", headers={"Authorization": "Bearer tok-emp"})
                assert r_emp.status_code == 403

                # 2. Super Admin is also blocked from business-only wallet endpoint (403)
                r_sup = await client.get("/api/v1/admin/balance", headers={"Authorization": "Bearer tok-sup"})
                assert r_sup.status_code == 403

                # 3. Business Admin sees initial 0.00 AZN balance
                r_biz = await client.get("/api/v1/admin/balance", headers={"Authorization": "Bearer tok-biz"})
                assert r_biz.status_code == 200
                data = r_biz.json()
                assert data["balance"] == 0.0
                assert data["currency"] == "AZN"
                assert data["transactions"] == []

                # 4. Business Admin creates a pending top-up request
                r_topup = await client.post(
                    "/api/v1/admin/balance/topup",
                    headers={"Authorization": "Bearer tok-biz"},
                    json={"amount": 250.5, "payment_method": "bank_transfer", "description": "Ayliq paket"},
                )
                assert r_topup.status_code == 200
                tx = r_topup.json()["transaction"]
                assert tx["status"] == "pending"
                assert tx["amount"] == 250.5
                assert tx["reference_code"].startswith("BAL-")

                # 5. Internal credit confirms pending transaction and updates balance
                r_credit = await client.post(
                    "/api/v1/admin/balance/internal/credit",
                    headers={"X-Internal-Sync-Secret": "test-sync-secret-123"},
                    json={
                        "tenant_id": "tenant-alpha",
                        "amount": 250.5,
                        "direction": "credit",
                        "confirm_transaction_id": tx["id"],
                    },
                )
                assert r_credit.status_code == 200
                assert r_credit.json()["balance"] == 250.5

                # 6. Business Admin sees updated balance & completed tx
                r_after = await client.get("/api/v1/admin/balance", headers={"Authorization": "Bearer tok-biz"})
                assert r_after.status_code == 200
                assert r_after.json()["balance"] == 250.5
                assert r_after.json()["total_credited"] == 250.5
                assert r_after.json()["transactions"][0]["status"] == "completed"

                # 7. Business Admin creates & cancels another pending request
                r_topup2 = await client.post(
                    "/api/v1/admin/balance/topup",
                    headers={"Authorization": "Bearer tok-biz"},
                    json={"amount": 50, "payment_method": "bank_card"},
                )
                tx2_id = r_topup2.json()["transaction"]["id"]
                r_cancel = await client.post(
                    f"/api/v1/admin/balance/transactions/{tx2_id}/cancel",
                    headers={"Authorization": "Bearer tok-biz"},
                )
                assert r_cancel.status_code == 200
                assert r_cancel.json()["transaction"]["status"] == "cancelled"
        finally:
            main_mod.app.dependency_overrides.clear()
            await test_engine.dispose()

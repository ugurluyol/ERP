from __future__ import annotations

from datetime import date
from decimal import Decimal
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_health_dashboard_and_rbac_treasury_isolation():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = await client.get("/health")
            assert h.status_code == 200
            assert h.json()["service"] == "03-finance"

            # finance_admin sees bank balances and cash gap
            dash_admin = await client.get("/api/v1/finance/dashboard", headers={"X-User-Role": "finance_admin"})
            assert dash_admin.status_code == 200
            d = dash_admin.json()
            assert d["treasury"]["visible"] is True
            assert len(d["treasury"]["accounts"]) >= 4
            assert d["kpis"]["low_margin_trips_count"] >= 1
            assert Decimal(d["kpis"]["total_realized_fx_azn"]) != Decimal("0")

            # operations_manager sees Trip P&L / KPIs but CANNOT see bank balances or call /treasury/accounts!
            dash_ops = await client.get("/api/v1/finance/dashboard", headers={"X-User-Role": "operations_manager"})
            assert dash_ops.status_code == 200
            assert dash_ops.json()["treasury"]["visible"] is False
            assert dash_ops.json()["treasury"]["total_cash_azn"] is None

            blocked_bank = await client.get("/api/v1/finance/treasury/accounts", headers={"X-User-Role": "operations_manager"})
            assert blocked_bank.status_code == 403
            assert blocked_bank.json()["detail"]["code"] == "RBAC_FORBIDDEN"

            # operations_manager CAN view Trip P&L and Fleet
            trips_ops = await client.get("/api/v1/finance/trips", headers={"X-User-Role": "operations_manager"})
            assert trips_ops.status_code == 200
            assert trips_ops.json()["total"] >= 5


@pytest.mark.asyncio
async def test_invoices_eqaime_workflow_and_immutability():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            cps = (await client.get("/api/v1/finance/counterparties")).json()["counterparties"]
            cp_id = cps[0]["id"]

            # Create domestic 18% VAT draft invoice
            inv_res = await client.post(
                "/api/v1/finance/invoices",
                json={
                    "doc_type": "sales_invoice",
                    "counterparty_id": cp_id,
                    "issue_date": date.today().isoformat(),
                    "currency": "AZN",
                    "vat_mode": "vat_18",
                    "auto_post": False,
                    "lines": [{"description": "Daxili terminal xidməti", "quantity": "2", "unit_price": "500"}],
                },
            )
            assert inv_res.status_code == 200
            inv = inv_res.json()
            assert inv["subtotal_orig"] == "1000.0000"
            assert inv["vat_amount_orig"] == "180.0000"
            assert inv["total_orig"] == "1180.0000"

            # Post invoice -> ledger created
            post_res = await client.post(f"/api/v1/finance/invoices/{inv['id']}/post")
            assert post_res.status_code == 200
            assert post_res.json()["status"] == "posted"

            # DELETE posted invoice MUST fail with 403 POSTED_DOCUMENT_IMMUTABLE
            del_res = await client.delete(f"/api/v1/finance/invoices/{inv['id']}")
            assert del_res.status_code == 403
            assert del_res.json()["detail"]["code"] == "POSTED_DOCUMENT_IMMUTABLE"

            # e-Qaimə transitions: approved -> sent_to_eqaime -> signed
            eq1 = await client.patch(f"/api/v1/finance/invoices/{inv['id']}/eqaime", json={"eqaime_status": "sent_to_eqaime"})
            assert eq1.status_code == 200
            assert eq1.json()["eqaime_status"] == "sent_to_eqaime"

            eq2 = await client.patch(f"/api/v1/finance/invoices/{inv['id']}/eqaime", json={"eqaime_status": "signed"})
            assert eq2.status_code == 200
            assert eq2.json()["eqaime_status"] == "signed"

            # Storno works cleanly
            st = await client.post(f"/api/v1/finance/invoices/{inv['id']}/storno", json={"reason": "Test storno"})
            assert st.status_code == 200
            assert st.json()["status"] == "cancelled"
            assert st.json()["storno_entry_id"] != ""


@pytest.mark.asyncio
async def test_aging_reconciliation_bank_import_fleet_and_1c_sync():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Aging AR & AP
            ar = (await client.get("/api/v1/finance/ar-ap/aging?side=ar")).json()
            assert Decimal(ar["totals"]["total"]) > Decimal("0")
            assert Decimal(ar["totals"]["90_plus"]) > Decimal("0")

            # Reconciliation Act preview & Excel export
            cp_id = ar["by_counterparty"][0]["counterparty_id"]
            rec = await client.get(f"/api/v1/finance/reconciliation/{cp_id}")
            assert rec.status_code == 200
            assert len(rec.json()["rows"]) >= 1

            rec_xlsx = await client.get(f"/api/v1/finance/reconciliation/{cp_id}/export?format=xlsx")
            assert rec_xlsx.status_code == 200
            assert len(rec_xlsx.content) > 1000

            # Payment Calendar Cash Gap detection
            cal = (await client.get("/api/v1/finance/payment-calendar")).json()
            assert cal["has_cash_gap"] is True
            assert len(cal["cash_gaps"]) >= 1

            # CSV Bank Statement Import with VÖEN auto-matching
            csv_bytes = (
                "date,direction,amount,currency,voen,reference,description\n"
                "2026-12-15,inflow,3100,EUR,2902935611,PB-9988,INV-2026-102 uzre odenis\n"
            ).encode("utf-8")
            imp = await client.post(
                "/api/v1/finance/bank-statements/import",
                files={"file": ("bank.csv", csv_bytes, "text/csv")},
            )
            assert imp.status_code == 200
            row0 = imp.json()["rows"][0]
            assert row0["matched_counterparty_name"] == "SOCAR Polymer MMC"
            assert row0["suggested_invoice_number"] == "INV-2026-102"
            assert row0["match_confidence"] == "high"

            # Fleet analytics & Driver settlements
            fl = (await client.get("/api/v1/finance/fleet/analytics")).json()
            assert Decimal(fl["total_fuel_overrun_liters"]) > Decimal("0")

            dr = (await client.get("/api/v1/finance/drivers/settlements")).json()
            assert len(dr["settlements"]) >= 3

            # 1C Sync Export (OData JSON + EnterpriseData XML)
            ex_json = await client.post("/api/v1/finance/1c/export?entity=all&payload_format=odata_json")
            assert ex_json.status_code == 200
            assert ex_json.json()["exported_count"] >= 10
            assert "Catalog_Контрагенты" in ex_json.json()["payload"]

            ex_xml = await client.post("/api/v1/finance/1c/export?entity=invoices&payload_format=enterprisedata_xml")
            assert ex_xml.status_code == 200
            assert "<EnterpriseData" in ex_xml.json()["payload"]

            # Audit log & ledger DELETE strictly forbidden
            assert (await client.delete("/api/v1/finance/ledger/fake-id")).status_code == 403
            assert (await client.delete("/api/v1/finance/audit-logs/fake-id")).status_code == 403

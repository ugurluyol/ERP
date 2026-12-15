from __future__ import annotations

from decimal import Decimal
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_legal_templates_documents_esign_customs_claims_and_permits():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = await client.get("/health")
            assert h.status_code == 200
            assert h.json()["service"] == "06-legal"

            dash = (await client.get("/api/v1/legal/dashboard")).json()
            assert dash["kpis"]["total_templates"] >= 6
            assert dash["kpis"]["customs_declarations_total"] >= 4
            assert dash["kpis"]["permit_alerts_count"] >= 2

            # 1. User creates their own custom document template with {{placeholders}}
            t_res = await client.post(
                "/api/v1/legal/templates",
                json={
                    "name": "Xüsusi Anbar Saxlama Razılaşması",
                    "category": "contract",
                    "description": "İstifadəçinin yaratdığı şablon",
                    "body_template": "SAXLAMA AKTI\nMüştəri: {{musteri_adi}}\nPalet: {{palet_sayi}}\nTarif: {{tarif_azn}} AZN",
                },
            )
            assert t_res.status_code == 200
            tpl = t_res.json()
            assert tpl["placeholders"] == ["musteri_adi", "palet_sayi", "tarif_azn"]

            # 2. Generate a saved document from that user template + verify download + prepare E-İmza envelope!
            g_res = await client.post(
                "/api/v1/legal/documents/generate-from-template",
                json={
                    "template_id": tpl["id"],
                    "title": "Azərsun 18 Palet Saxlama Aktı",
                    "shipment_code": "UY-2026-002",
                    "counterparty_name": "Azərsun Holding MMC",
                    "values": {"musteri_adi": "Azərsun Holding MMC", "palet_sayi": "18", "tarif_azn": "240"},
                    "esign_provider": "asan_imza",
                },
            )
            assert g_res.status_code == 200
            doc = g_res.json()
            assert "Azərsun Holding MMC" in doc["content_text"]
            assert len(doc["sha256_hash"]) == 64

            dl = await client.get(f"/api/v1/legal/documents/{doc['id']}/download")
            assert dl.status_code == 200
            assert "18".encode("utf-8") in dl.content

            es = await client.post(
                f"/api/v1/legal/documents/{doc['id']}/esign/prepare",
                json={"provider": "sima_imza", "signer_name": "Elşən Məmmədov"},
            )
            assert es.status_code == 200
            assert es.json()["envelope"]["esign_status"] == "ready_for_provider"
            assert es.json()["envelope"]["transaction_id"].startswith("ESIGN-SIMA-")

            # 3. Upload a real scanned document
            up = await client.post(
                "/api/v1/legal/documents/upload",
                data={"title": "İmzalı CMR Skan", "category": "cmr", "shipment_code": "UY-2026-001"},
                files={"file": ("cmr_scan.pdf", b"%PDF-1.4 sample cmr scan", "application/pdf")},
            )
            assert up.status_code == 200
            assert up.json()["original_filename"] == "cmr_scan.pdf"

            # 4. Customs IM-40 exact duty + 18% VAT calculation & Excel export
            c_res = await client.post(
                "/api/v1/legal/customs",
                json={
                    "regime": "IM-40",
                    "customer_name": "Test İdxal MMC",
                    "currency": "AZN",
                    "customs_value_orig": "10000",
                    "duty_rate_pct": "10",
                    "customs_fee_azn": "60",
                },
            )
            assert c_res.status_code == 200
            # Duty = 1000, VAT = (10000+1000)*18% = 1980, Fee = 60 -> Total = 3040.0000 AZN
            assert c_res.json()["total_payable_azn"] == "3040.0000"

            c_xlsx = await client.get("/api/v1/legal/customs/export")
            assert c_xlsx.status_code == 200
            assert len(c_xlsx.content) > 1000

            # 5. Audit log DELETE strictly forbidden (403)
            assert (await client.delete("/api/v1/legal/audit-logs/any")).status_code == 403

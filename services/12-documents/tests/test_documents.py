from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

os.environ["APP_ENV"] = "dev"

SERVICE_ROOT = Path(__file__).resolve().parents[1]
SHARED_DIR = SERVICE_ROOT.parents[1] / "shared"
for p in (str(SERVICE_ROOT), str(SHARED_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.config import config  # noqa: E402
from app.database import init_db  # noqa: E402
from app import main as docs_main  # noqa: E402


@pytest.mark.asyncio
async def test_documents_drive_folders_viewer_editor_rbac_trash_and_tenant_isolation(monkeypatch):
    await init_db()
    transport = ASGITransport(app=docs_main.app)
    hdr_a = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-drive-a"}
    hdr_b = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-drive-b"}

    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Create folder in Tenant A
        r_fld = await client.post(
            "/api/v1/documents/folders",
            headers=hdr_a,
            json={"name": "Müqavilələr 2026", "color": "#38BDF8"},
        )
        assert r_fld.status_code == 201, r_fld.text
        folder_id = r_fld.json()["id"]

        # 2. Upload PDF into folder & link to trips table
        r_up = await client.post(
            "/api/v1/documents/upload",
            headers=hdr_a,
            files={"file": ("cmr_001.pdf", b"%PDF-1.4 sample cmr bytes", "application/pdf")},
            data={
                "folder_id": folder_id,
                "category": "cmr",
                "source": "telegram",
                "table_id": "trips",
                "row_id": "T-101",
                "link_label": "CMR #T-101",
            },
        )
        assert r_up.status_code == 201, r_up.text
        pdf_id = r_up.json()["id"]
        assert r_up.json()["folder_id"] == folder_id

        # 3. Create editable text/CSV document directly inside Drive
        r_txt = await client.post(
            "/api/v1/documents/create-text",
            headers=hdr_a,
            json={
                "filename": "qeydler.csv",
                "content": "Reys,Şəhər\nT-101,Bakı\n",
                "folder_id": folder_id,
                "category": "general",
            },
        )
        assert r_txt.status_code == 201, r_txt.text
        csv_id = r_txt.json()["id"]

        # 4. In-browser render-content parses CSV into structured table + editable text!
        r_ren = await client.get(f"/api/v1/documents/{csv_id}/render-content", headers=hdr_a)
        assert r_ren.status_code == 200, r_ren.text
        assert r_ren.json()["viewer"]["mode"] == "csv"
        assert r_ren.json()["viewer"]["editable"] is True
        assert r_ren.json()["viewer"]["headers"] == ["Reys", "Şəhər"]

        # 5. Inline edit bumps version v1 -> v2 and persists content!
        r_ed = await client.patch(
            f"/api/v1/documents/{csv_id}",
            headers=hdr_a,
            json={"content_text": "Reys,Şəhər\nT-101,Bakı\nT-102,İstanbul\n", "is_starred": True},
        )
        assert r_ed.status_code == 200, r_ed.text
        assert r_ed.json()["version"] == 2
        assert r_ed.json()["is_starred"] is True

        # 6. Fine-grained RBAC check: user with READ but WITHOUT DOWNLOAD can preview, NOT download!
        async def _fake_verify_read_only(_tok: str):
            return {
                "tenant_id": "tenant-drive-a",
                "full_name": "Oxucu İşçi",
                "email": "reader@test.az",
                "is_owner_or_super": False,
                "action_permissions": ["documents.vault.view", "documents.vault.read"],
            }

        monkeypatch.setattr(docs_main, "_verify_token_identity", _fake_verify_read_only)
        ro_hdr = {"Authorization": "Bearer fake-ro-token"}
        assert (await client.get(f"/api/v1/documents/{pdf_id}/render-content", headers=ro_hdr)).status_code == 200
        assert (await client.get(f"/api/v1/documents/{pdf_id}/preview", headers=ro_hdr)).status_code == 200
        assert (await client.get(f"/api/v1/documents/{pdf_id}/download", headers=ro_hdr)).status_code == 403
        assert (await client.patch(f"/api/v1/documents/{csv_id}", headers=ro_hdr, json={"description": "x"})).status_code == 403
        assert (await client.delete(f"/api/v1/documents/{csv_id}", headers=ro_hdr)).status_code == 403

        # 7. Tenant B CANNOT access Tenant A's document
        assert (await client.get(f"/api/v1/documents/{pdf_id}", headers=hdr_b)).status_code == 404

        # 8. Soft delete -> Trash -> Restore works cleanly!
        assert (await client.delete(f"/api/v1/documents/{csv_id}", headers=hdr_a)).status_code == 200
        r_trash = await client.get("/api/v1/documents?trash=true", headers=hdr_a)
        assert any(d["id"] == csv_id for d in r_trash.json()["documents"])
        assert (await client.post(f"/api/v1/documents/{csv_id}/restore", headers=hdr_a)).status_code == 200
        r_back = await client.get("/api/v1/documents?starred=true", headers=hdr_a)
        assert any(d["id"] == csv_id for d in r_back.json()["documents"])

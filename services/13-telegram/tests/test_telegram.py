from __future__ import annotations

import base64
import os
import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

os.environ["APP_ENV"] = "dev"
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_WEBHOOK_SECRET"] = "test-tg-secret-99"

SERVICE_ROOT = Path(__file__).resolve().parents[1]
SHARED_DIR = SERVICE_ROOT.parents[1] / "shared"
for p in (str(SERVICE_ROOT), str(SHARED_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app import main as tg_main  # noqa: E402
from app.config import config  # noqa: E402
from app.database import init_db  # noqa: E402


@pytest.mark.asyncio
async def test_telegram_onboarding_chat_voice_forward_and_tenant_isolation(monkeypatch):
    await init_db()

    # Mock 12-documents upload so test runs isolated without needing port 8012 live
    async def _fake_upload(**kwargs):
        return {
            "id": "doc-mock-123",
            "filename": kwargs["filename"],
            "content_type": kwargs["content_type"],
            "download_url": "/svc/documents/api/v1/documents/doc-mock-123/download",
            "preview_url": "/svc/documents/api/v1/documents/doc-mock-123/preview",
        }

    monkeypatch.setattr(tg_main, "_upload_to_documents_service", _fake_upload)

    transport = ASGITransport(app=tg_main.app)
    hdr_a = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-tg-a"}
    hdr_b = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-tg-b"}
    wh_hdr = {"X-Telegram-Bot-Api-Secret-Token": "test-tg-secret-99"}

    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Create driver for Tenant A -> gets cryptographic 7-day invite link
        r_cr = await client.post(
            "/api/v1/telegram/drivers",
            headers=hdr_a,
            json={"full_name": "Rəşad Sürücü", "phone": "+994501112233", "truck_plate": "99-AA-101"},
        )
        assert r_cr.status_code == 201, r_cr.text
        driver_id = r_cr.json()["driver"]["id"]
        code = r_cr.json()["invite"]["code"]
        assert f"?start={code}" in r_cr.json()["invite"]["invite_url"]

        # 2. Webhook rejects wrong secret token (403)
        assert (
            await client.post("/api/v1/telegram/webhook", headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"}, json={})
        ).status_code == 403

        # 3. Driver clicks /start <code> -> INSTANT RELIABLE LINKING (no fragile phone-match blocker)
        r_st = await client.post(
            "/api/v1/telegram/webhook",
            headers=wh_hdr,
            json={
                "update_id": 100001,
                "message": {"message_id": 1, "chat": {"id": 777001}, "from": {"username": "rashad_drv"}, "text": f"/start {code}"},
            },
        )
        assert r_st.status_code == 200
        assert r_st.json()["event"] == "linked_instant"
        assert r_st.json()["driver_id"] == driver_id

        # 4. Another user cannot hijack the already-used invite token
        r_hijack = await client.post(
            "/api/v1/telegram/webhook",
            headers=wh_hdr,
            json={
                "update_id": 100002,
                "message": {"message_id": 2, "chat": {"id": 999888}, "text": f"/start {code}"},
            },
        )
        assert r_hijack.json()["event"] == "invalid_or_expired_token"

        # 5. Contact share optionally updates driver's phone number
        r_ok_ph = await client.post(
            "/api/v1/telegram/webhook",
            headers=wh_hdr,
            json={
                "update_id": 100003,
                "message": {"message_id": 3, "chat": {"id": 777001}, "contact": {"phone_number": "+994501112233"}},
            },
        )
        assert r_ok_ph.json()["event"] == "phone_updated"

        # 6. Duplicate update_id is ignored
        r_dup = await client.post(
            "/api/v1/telegram/webhook",
            headers=wh_hdr,
            json={"update_id": 100003, "message": {"message_id": 3, "chat": {"id": 777001}, "text": "dup"}},
        )
        assert r_dup.json().get("duplicate") is True

        # 7. Driver sends a CMR PDF document -> auto-vaulted into 12-documents!
        r_doc = await client.post(
            "/api/v1/telegram/webhook",
            headers=wh_hdr,
            json={
                "update_id": 100004,
                "message": {
                    "message_id": 4,
                    "chat": {"id": 777001},
                    "caption": "Yükləmə CMR sənədi",
                    "document": {"file_id": "tg_fid_1", "file_name": "cmr_moskva.pdf", "mime_type": "application/pdf"},
                    "_mock_file_bytes_b64": base64.b64encode(b"%PDF-1.4 cmr").decode("ascii"),
                },
            },
        )
        assert r_doc.status_code == 200
        in_msg_id = r_doc.json()["message_id"]
        assert r_doc.json()["document_id"] == "doc-mock-123"

        # 8. Office replies with text & voice message (Tenant A works, Tenant B gets 404!)
        r_txt = await client.post(
            f"/api/v1/telegram/drivers/{driver_id}/messages/text",
            headers=hdr_a,
            json={"body": "Təşəkkür Rəşad, yola çıxa bilərsən!"},
        )
        assert r_txt.status_code == 201
        assert (
            await client.post(
                f"/api/v1/telegram/drivers/{driver_id}/messages/text",
                headers=hdr_b,
                json={"body": "Cross tenant hack"},
            )
        ).status_code == 404

        r_voice = await client.post(
            f"/api/v1/telegram/drivers/{driver_id}/messages/voice",
            headers=hdr_a,
            files={"file": ("reply.ogg", b"OggS-fake-opus-bytes", "audio/ogg")},
            data={"duration_sec": "7", "caption": "Səsli təlimat"},
        )
        assert r_voice.status_code == 201
        assert r_voice.json()["message_type"] == "voice"
        assert r_voice.json()["document_id"] == "doc-mock-123"

        # 9. Forward incoming driver CMR message to Accountant
        r_fwd = await client.post(
            f"/api/v1/telegram/messages/{in_msg_id}/forward",
            headers=hdr_a,
            json={"target_employee_name": "Aynurə Mühasib", "note": "Zəhmət olmasa faktura üçün baxın"},
        )
        assert r_fwd.status_code == 200
        assert len(r_fwd.json()["message"]["forwarded_to"]) == 1

        # 10. Disconnect driver -> future replies blocked (400)
        r_disc = await client.post(f"/api/v1/telegram/drivers/{driver_id}/disconnect", headers=hdr_a)
        assert r_disc.status_code == 200
        assert (
            await client.post(
                f"/api/v1/telegram/drivers/{driver_id}/messages/text",
                headers=hdr_a,
                json={"body": "Test after disconnect"},
            )
        ).status_code == 400


@pytest.mark.asyncio
async def test_telegram_polling_drain_links_and_receives_message(monkeypatch):
    await init_db()
    transport = ASGITransport(app=tg_main.app)
    hdr_a = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-poll-a"}

    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        r_cr = await client.post(
            "/api/v1/telegram/drivers",
            headers=hdr_a,
            json={"full_name": "Elvin Polling Sürücü", "phone": "", "truck_plate": "77-ZZ-707"},
        )
        assert r_cr.status_code == 201
        driver_id = r_cr.json()["driver"]["id"]
        code = r_cr.json()["invite"]["code"]

        fake_queue = [
            {
                "update_id": 200001,
                "message": {"message_id": 11, "chat": {"id": 888001}, "from": {"username": "elvin_drv"}, "text": f"/start {code}"},
            },
            {
                "update_id": 200002,
                "message": {"message_id": 12, "chat": {"id": 888001}, "from": {"username": "elvin_drv"}, "text": "Salam ofis, yoldayam!"},
            },
        ]

        async def _fake_get_updates(offset=None, limit=50, timeout=0):
            if offset is not None:
                return [], ""
            return list(fake_queue), ""

        monkeypatch.setattr(tg_main.tg_client, "get_updates", _fake_get_updates)

        count, err = await tg_main._drain_telegram_updates_once()
        assert err == ""
        assert count == 2

        r_msgs = await client.get(f"/api/v1/telegram/drivers/{driver_id}/messages", headers=hdr_a)
        assert r_msgs.status_code == 200
        assert r_msgs.json()["driver"]["status"] == "linked"
        assert len(r_msgs.json()["messages"]) == 1
        assert r_msgs.json()["messages"][0]["body"] == "Salam ofis, yoldayam!"

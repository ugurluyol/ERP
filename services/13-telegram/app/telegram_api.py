from __future__ import annotations

from typing import Any, Optional

import httpx

from app.config import config


class TelegramBotClient:
    """Thin async wrapper around the official Telegram Bot API."""

    @property
    def configured(self) -> bool:
        return bool((config.telegram_bot_token or "").strip())

    def _base(self) -> str:
        return f"https://api.telegram.org/bot{config.telegram_bot_token.strip()}"

    async def get_me(self) -> dict[str, Any]:
        if not self.configured:
            return {"ok": False, "simulated": True, "username": config.telegram_bot_username or "UYolLogisticsBot"}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(f"{self._base()}/getMe")
                data = r.json()
                if data.get("ok"):
                    return {"ok": True, "bot": data.get("result") or {}, "username": (data.get("result") or {}).get("username", "")}
                return {"ok": False, "error": str(data.get("description") or r.text)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:240]}

    async def set_webhook(self, webhook_url: str, secret_token: str = "") -> dict[str, Any]:
        if not self.configured:
            return {"ok": False, "error": "TELEGRAM_BOT_TOKEN server .env.prod faylında təyin edilməyib."}
        payload: dict[str, Any] = {
            "url": webhook_url,
            "allowed_updates": ["message", "edited_message", "callback_query"],
        }
        if secret_token:
            payload["secret_token"] = secret_token
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                r = await client.post(f"{self._base()}/setWebhook", json=payload)
                return r.json()
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:240]}

    async def delete_webhook(self, drop_pending_updates: bool = False) -> dict[str, Any]:
        if not self.configured:
            return {"ok": False, "error": "bot_not_configured"}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                r = await client.post(
                    f"{self._base()}/deleteWebhook",
                    json={"drop_pending_updates": drop_pending_updates},
                )
                return r.json()
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:240]}

    async def get_webhook_info(self) -> dict[str, Any]:
        if not self.configured:
            return {"ok": False, "result": {}}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                r = await client.get(f"{self._base()}/getWebhookInfo")
                return r.json()
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:240], "result": {}}

    async def get_updates(
        self, offset: Optional[int] = None, limit: int = 50, timeout: int = 0
    ) -> tuple[list[dict[str, Any]], str]:
        """Pulls Telegram updates via long-polling or instant fetch. Returns (updates, error_str)."""
        if not self.configured:
            return [], "bot_not_configured"
        params: dict[str, Any] = {
            "limit": limit,
            "timeout": timeout,
            "allowed_updates": '["message","edited_message","callback_query"]',
        }
        if offset is not None:
            params["offset"] = offset
        try:
            http_timeout = max(12.0, float(timeout) + 10.0)
            async with httpx.AsyncClient(timeout=http_timeout) as client:
                r = await client.get(f"{self._base()}/getUpdates", params=params)
                data = r.json()
                if data.get("ok") and isinstance(data.get("result"), list):
                    return data["result"], ""
                return [], str(data.get("description") or f"HTTP {r.status_code}")[:240]
        except Exception as exc:
            return [], str(exc)[:240]

    async def send_message(
        self,
        chat_id: str,
        text_msg: str,
        *,
        reply_markup: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        if not self.configured:
            return {"ok": True, "simulated": True, "message_id": ""}
        payload: dict[str, Any] = {"chat_id": chat_id, "text": text_msg}
        if reply_markup is not None:
            payload["reply_markup"] = reply_markup
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                r = await client.post(f"{self._base()}/sendMessage", json=payload)
                data = r.json()
                if r.status_code == 403 or data.get("error_code") == 403:
                    return {"ok": False, "blocked": True, "error": "Sürücü botu bloklayıb (403)."}
                if data.get("ok"):
                    return {"ok": True, "message_id": str((data.get("result") or {}).get("message_id", ""))}
                return {"ok": False, "error": str(data.get("description") or r.text)[:240]}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:240]}

    async def send_voice(
        self,
        chat_id: str,
        audio_bytes: bytes,
        filename: str = "voice.ogg",
        caption: str = "",
        content_type: str = "audio/ogg",
    ) -> dict[str, Any]:
        if not self.configured:
            return {"ok": True, "simulated": True, "message_id": ""}
        try:
            data_fields: dict[str, str] = {"chat_id": chat_id}
            if caption:
                data_fields["caption"] = caption[:1000]
            async with httpx.AsyncClient(timeout=20.0) as client:
                r = await client.post(
                    f"{self._base()}/sendVoice",
                    data=data_fields,
                    files={"voice": (filename, audio_bytes, content_type)},
                )
                data = r.json()
                if r.status_code == 403 or data.get("error_code") == 403:
                    return {"ok": False, "blocked": True, "error": "Sürücü botu bloklayıb (403)."}
                if data.get("ok"):
                    return {"ok": True, "message_id": str((data.get("result") or {}).get("message_id", ""))}
                # Fallback to sendAudio if browser sent webm/mp4 instead of ogg/opus
                r2 = await client.post(
                    f"{self._base()}/sendAudio",
                    data=data_fields,
                    files={"audio": (filename, audio_bytes, content_type)},
                )
                data2 = r2.json()
                if data2.get("ok"):
                    return {"ok": True, "message_id": str((data2.get("result") or {}).get("message_id", ""))}
                return {"ok": False, "error": str(data.get("description") or data2.get("description") or "sendVoice failed")[:240]}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:240]}

    async def send_file(
        self,
        chat_id: str,
        file_bytes: bytes,
        filename: str,
        content_type: str = "application/octet-stream",
        caption: str = "",
    ) -> dict[str, Any]:
        if not self.configured:
            return {"ok": True, "simulated": True, "message_id": ""}
        is_image = (content_type or "").lower().startswith("image/")
        endpoint = "sendPhoto" if is_image else "sendDocument"
        field = "photo" if is_image else "document"
        data_fields: dict[str, str] = {"chat_id": chat_id}
        if caption:
            data_fields["caption"] = caption[:1000]
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                r = await client.post(
                    f"{self._base()}/{endpoint}",
                    data=data_fields,
                    files={field: (filename, file_bytes, content_type)},
                )
                data = r.json()
                if r.status_code == 403 or data.get("error_code") == 403:
                    return {"ok": False, "blocked": True, "error": "Sürücü botu bloklayıb (403)."}
                if data.get("ok"):
                    return {"ok": True, "message_id": str((data.get("result") or {}).get("message_id", ""))}
                return {"ok": False, "error": str(data.get("description") or r.text)[:240]}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:240]}

    async def download_file(self, file_id: str) -> tuple[Optional[bytes], str, str]:
        """Downloads a Telegram file by file_id. Returns (bytes, filename, error)."""
        if not self.configured:
            return None, "", "bot_not_configured"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                meta_r = await client.get(f"{self._base()}/getFile", params={"file_id": file_id})
                meta = meta_r.json()
                if not meta.get("ok"):
                    return None, "", str(meta.get("description") or "getFile failed")
                res = meta.get("result") or {}
                fsize = int(res.get("file_size") or 0)
                if fsize > config.max_telegram_file_bytes:
                    return None, "", "FILE_TOO_LARGE"
                fpath = str(res.get("file_path") or "")
                if not fpath:
                    return None, "", "missing_file_path"
                dl_url = f"https://api.telegram.org/file/bot{config.telegram_bot_token.strip()}/{fpath}"
                dl_r = await client.get(dl_url)
                if dl_r.status_code >= 400:
                    return None, "", f"download_http_{dl_r.status_code}"
                fname = fpath.split("/")[-1] or "telegram_file"
                return dl_r.content, fname, ""
        except Exception as exc:
            return None, "", str(exc)[:240]


tg_client = TelegramBotClient()

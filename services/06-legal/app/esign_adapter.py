from __future__ import annotations

import hashlib
import re
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4


PLACEHOLDER_RE = re.compile(r"\{\{\s*([a-zA-Z0-9_əğıöşüçƏĞIÖŞÜÇ]+)\s*\}\}")


def extract_placeholders(template_body: str) -> list[str]:
    """Automatically detects all {{variable}} placeholders in a user or system template in order."""
    seen: list[str] = []
    for m in PLACEHOLDER_RE.finditer(template_body or ""):
        key = m.group(1).strip()
        if key and key not in seen:
            seen.append(key)
    return seen


def render_template_body(template_body: str, values: dict[str, Any]) -> str:
    """Renders {{variable}} placeholders cleanly while keeping unfilled tags readable."""
    def _repl(match: re.Match) -> str:
        key = match.group(1).strip()
        val = values.get(key)
        return str(val) if val not in (None, "") else f"[{key}]"

    return PLACEHOLDER_RE.sub(_repl, template_body or "")


def compute_sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


class EsignProviderAdapter(ABC):
    """
    Future-ready E-İmza Adapter Interface (ASAN İmza / SİMA İmza / e-imza.az).
    Currently runs in 'integration_ready' mode (prepares SHA-256 hash & transaction envelope)
    without requiring live government API credentials yet.
    """

    @abstractmethod
    def prepare_signature_envelope(
        self,
        *,
        document_id: str,
        doc_number: str,
        sha256_hash: str,
        provider: str,
        signer_name: str,
    ) -> dict[str, Any]:
        ...


class EsignReadyStubAdapter(EsignProviderAdapter):
    SUPPORTED_PROVIDERS = {
        "asan_imza": "ASAN İmza (Dövlət Vergi Xidməti / Mobil ID)",
        "sima_imza": "SİMA İmza (AzInTelecom — Yeni Nəsil Rəqəmsal İmza)",
        "e_imza_az": "Elektron İmza (e-imza.az — USB Token)",
    }

    def prepare_signature_envelope(
        self,
        *,
        document_id: str,
        doc_number: str,
        sha256_hash: str,
        provider: str,
        signer_name: str,
    ) -> dict[str, Any]:
        prov = provider if provider in self.SUPPORTED_PROVIDERS else "asan_imza"
        tx_id = f"ESIGN-{prov.upper()[:4]}-{uuid4().hex[:8].upper()}"
        return {
            "mode": "integration_ready_stub",
            "provider": prov,
            "provider_label": self.SUPPORTED_PROVIDERS[prov],
            "transaction_id": tx_id,
            "document_id": document_id,
            "doc_number": doc_number,
            "sha256_hash": sha256_hash,
            "signer_name": signer_name,
            "esign_status": "ready_for_provider",
            "prepared_at": datetime.now(timezone.utc).isoformat(),
            "notice": (
                "E-İmza paketi (SHA-256 heş və əməliyyat ID) hazırlandı. "
                "Canlı ASAN İmza / SİMA API açarları qoşulduqda bu paket birbaşa provayderə ötürüləcək."
            ),
        }


esign_adapter: EsignProviderAdapter = EsignReadyStubAdapter()

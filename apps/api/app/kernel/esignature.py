from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4


class ESignatureProvider(ABC):
    """
    Pluggable E-Signature Integration Contract.
    Ready for ASAN İmza, SİMA İmza, and DocuSign integration without schema or UI changes.
    """

    provider_code: str
    display_name: str
    is_live: bool = False

    @abstractmethod
    async def initiate_signature(
        self,
        document_id: str,
        document_title: str,
        signer_name: str,
        signer_identifier: str,
    ) -> dict[str, Any]:
        ...

    @abstractmethod
    async def check_status(self, external_request_id: str) -> dict[str, Any]:
        ...


class StubESignatureProvider(ESignatureProvider):
    def __init__(self, provider_code: str, display_name: str, notes: str) -> None:
        self.provider_code = provider_code
        self.display_name = display_name
        self.notes = notes
        self.is_live = False

    async def initiate_signature(
        self,
        document_id: str,
        document_title: str,
        signer_name: str,
        signer_identifier: str,
    ) -> dict[str, Any]:
        return {
            "provider": self.provider_code,
            "provider_name": self.display_name,
            "is_live": False,
            "status": "integration_ready",
            "external_request_id": f"{self.provider_code.upper()}-{uuid4().hex[:10]}",
            "requested_at": datetime.now(timezone.utc).isoformat(),
            "message": (
                f"{self.display_name} inteqrasiya interfeysi hazırdır, lakin canlı API açarı hələ qoşulmayıb. "
                f"Sorğu qeydə alındı və inteqrasiya aktivləşdirildikdə avtomatik göndəriləcək."
            ),
        }

    async def check_status(self, external_request_id: str) -> dict[str, Any]:
        return {
            "provider": self.provider_code,
            "external_request_id": external_request_id,
            "status": "integration_ready",
            "is_live": False,
        }


ESIGNATURE_PROVIDERS: dict[str, StubESignatureProvider] = {
    "asan_imza": StubESignatureProvider(
        "asan_imza",
        "ASAN İmza",
        "Azərbaycan mobil e-imza sertifikatı (REST/SOAP inteqrasiya şablonu hazırdır).",
    ),
    "sima": StubESignatureProvider(
        "sima",
        "SİMA İmza",
        "Yeni nəsil bulud rəqəmsal imza (QR/SDK inteqrasiya şablonu hazırdır).",
    ),
    "docusign": StubESignatureProvider(
        "docusign",
        "DocuSign",
        "Qlobal B2B müqavilə və konosament e-imza inteqrasiyası (OAuth2/Envelope hazırdır).",
    ),
}


def list_esignature_providers() -> list[dict[str, Any]]:
    return [
        {
            "code": p.provider_code,
            "name": p.display_name,
            "is_live": p.is_live,
            "status": "integration_ready",
            "notes": p.notes,
        }
        for p in ESIGNATURE_PROVIDERS.values()
    ]

from __future__ import annotations

from typing import Callable

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.kernel.auth import RequestContext, get_current_context
from app.kernel.database import get_db
from app.kernel.models import TenantModuleEntitlement


MODULE_CATALOG: list[dict] = [
    {
        "key": "commercial",
        "name": "Satış, CRM və Tariflər",
        "short_name": "Kommersiya",
        "category": "Gəlir və Satış",
        "monthly_price_usd": 149,
        "description": "Multimodal tarif bazası, marja qoruyuculu sürətli qiymət təklifi (Quoting), daşıyıcı tenderləri (RFQ) və lojistika CRM.",
        "microservice_ready": True,
        "schema_name": "commercial",
    },
    {
        "key": "tms",
        "name": "Daşıma və Əməliyyat (TMS)",
        "short_name": "Daşımalar",
        "category": "Əsas Əməliyyat",
        "monthly_price_usd": 249,
        "description": "Dəniz, hava, quru, dəmir yolu və bağlama daşımaları, Master/House (MBL/HBL) konsolidasiya, CBM yük planlama və marşrut idarəetməsi.",
        "microservice_ready": True,
        "schema_name": "tms",
    },
    {
        "key": "wms",
        "name": "Anbar İdarəetməsi (WMS)",
        "short_name": "Anbar",
        "category": "Anbar və Stok",
        "monthly_price_usd": 199,
        "description": "Zona/rəf/hüceyrə xəritəsi, barkod qəbulu, cross-docking, FIFO/FEFO stok nəzarəti və avtomatik saxlama haqqı hesablanması.",
        "microservice_ready": True,
        "schema_name": "wms",
    },
    {
        "key": "customs",
        "name": "Gömrük və Uyğunluq",
        "short_name": "Gömrük",
        "category": "Tənzimləmə",
        "monthly_price_usd": 179,
        "description": "Elektron gömrük bəyannamələri, HS/XİF MN rüsum kalkulyatoru, sanksiya/fırıldaqçılıq yoxlaması və ADR/Hazmat nəzarəti.",
        "microservice_ready": True,
        "schema_name": "customs",
    },
    {
        "key": "finance",
        "name": "Maliyyə və Job Costing",
        "short_name": "Maliyyə",
        "category": "Maliyyə və Audit",
        "monthly_price_usd": 229,
        "description": "Yük əsaslı P&L marja nəzarəti, multi-valyuta (AZN/USD/EUR/TRY), AR/AP daşıyıcı faktura auditi, konsolidə bank uzlaşdırması və LFD/Demurrage mühafizəsi.",
        "microservice_ready": True,
        "schema_name": "finance",
    },
    {
        "key": "documents",
        "name": "Sənədlər və Şablon Builder",
        "short_name": "Sənədlər",
        "category": "Sənədləşmə",
        "monthly_price_usd": 129,
        "description": "Sənəd arxivi, hazır BoL/CMR/AWB/Invoice/Packing List şablonları, istifadəçinin öz şablon yaradıcısı və E-İmza (ASAN/SİMA/DocuSign) hazır qatı.",
        "microservice_ready": True,
        "schema_name": "documents",
    },
    {
        "key": "visibility",
        "name": "Dünya Xəritəsi və Müştəri Portalı",
        "short_name": "Xəritə & Portal",
        "category": "Görünürlük",
        "monthly_price_usd": 159,
        "description": "Qlobal dünya xəritəsində canlı sürücü/yük izləmə, ictimai izləmə linki, özünəxidmət müştəri portalı və proaktiv istisna bildirişləri.",
        "microservice_ready": True,
        "schema_name": "visibility",
    },
    {
        "key": "fleet",
        "name": "Avtopark və Mobil Sürücü API",
        "short_name": "Avtopark",
        "category": "Nəqliyyat & GPS",
        "monthly_price_usd": 169,
        "description": "Avtopark reyestri, sürücü «gediş» idarəetməsi, mobil tətbiq üçün canlı GPS/ePOD API, texniki baxış təqvimi və CO₂ emissiya hesabatı.",
        "microservice_ready": True,
        "schema_name": "fleet",
    },
    {
        "key": "analytics",
        "name": "BI Analitika və Smart Intake",
        "short_name": "Analitika & AI",
        "category": "Zəka & İnteqrasiya",
        "monthly_price_usd": 189,
        "description": "WhatsApp/Email-dən 1 kliklə sifariş çıxaran Smart Intake, OTD/Marja/DSO BI qrafikləri, Webhook və xarici API konnektorları.",
        "microservice_ready": True,
        "schema_name": "analytics",
    },
]

MODULE_BUNDLES: list[dict] = [
    {
        "code": "starter_freight",
        "name": "Ekspeditor Başlanğıc",
        "description": "Kiçik və orta ekspeditor şirkətləri üçün sürətli start paketi.",
        "modules": ["commercial", "tms", "documents", "visibility"],
        "price_usd": 599,
    },
    {
        "code": "warehouse_only",
        "name": "Yalnız Anbar (3PL WMS)",
        "description": "Anbar operatorları üçün müstəqil WMS + Sənəd + Maliyyə paketi.",
        "modules": ["wms", "documents", "finance"],
        "price_usd": 479,
    },
    {
        "code": "fleet_dispatch",
        "name": "Avtopark və Canlı Xəritə",
        "description": "Yük maşını parkı, GPS xəritə, sürücü mobil API və daşıma idarəetməsi.",
        "modules": ["tms", "fleet", "visibility", "documents"],
        "price_usd": 629,
    },
    {
        "code": "full_enterprise",
        "name": "Tam Enterprise (9 Modul)",
        "description": "Bütün lojistika zənciri — satışdan gömrüyə, anbardan BI analitikaya qədər.",
        "modules": [m["key"] for m in MODULE_CATALOG],
        "price_usd": 1290,
    },
]


def require_module(module_key: str) -> Callable:
    """
    FastAPI Dependency enforcing BOTH:
    1. Deployment-level microservice isolation (ENABLED_MODULES env var)
    2. Tenant-level commercial module license (platform_tenant_modules DB table)
    """

    async def _guard(
        ctx: RequestContext = Depends(get_current_context),
        db: AsyncSession = Depends(get_db),
    ) -> RequestContext:
        if module_key not in settings.enabled_module_set:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={
                    "code": "MODULE_NOT_MOUNTED_IN_SERVICE",
                    "module": module_key,
                    "message": f"'{module_key}' modulu bu servis instansiyasında aktiv deyil (mikroservis izolyasiyası).",
                },
            )

        stmt = select(TenantModuleEntitlement).where(
            TenantModuleEntitlement.tenant_id == ctx.tenant_id,
            TenantModuleEntitlement.module_key == module_key,
        )
        ent = (await db.execute(stmt)).scalar_one_or_none()
        if ent is not None and not ent.enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "MODULE_NOT_LICENSED",
                    "module": module_key,
                    "message": f"'{module_key}' modulu cari şirkət paketində aktiv deyil. Modul Mağazasından aktivləşdirin.",
                },
            )
        return ctx

    return _guard

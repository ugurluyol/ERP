from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import RoadCargoPreset, RoadNormSettings, RoadRouteRef


DEFAULT_ROUTES = [
    {
        "origin": "Bakı (AZ)",
        "destination": "Moskva (RU)",
        "via_name": "Samur – Mahaçqala (M29/R217)",
        "scope": "int",
        "distance_km": 2250,
        "est_days": 5,
        "borders": ["Yalama – Samur (AZ/RU)"],
        "required_visas": [],
        "requires_platon": True,
    },
    {
        "origin": "Bakı (AZ)",
        "destination": "İstanbul (TR)",
        "via_name": "Qırmızı Körpü – Sarpi (GE/TR)",
        "scope": "int",
        "distance_km": 2180,
        "est_days": 4,
        "borders": ["Qırmızı Körpü (AZ/GE)", "Sarpi (GE/TR)"],
        "required_visas": [],
        "requires_platon": False,
    },
    {
        "origin": "Bakı (AZ)",
        "destination": "İstanbul (TR)",
        "via_name": "Qırmızı Körpü – Türkgözü (GE/TR)",
        "scope": "int",
        "distance_km": 2120,
        "est_days": 4,
        "borders": ["Qırmızı Körpü (AZ/GE)", "Vale – Türkgözü (GE/TR)"],
        "required_visas": [],
        "requires_platon": False,
    },
    {
        "origin": "Bakı (AZ)",
        "destination": "Tbilisi (GE)",
        "via_name": "Qırmızı Körpü (M2)",
        "scope": "int",
        "distance_km": 580,
        "est_days": 2,
        "borders": ["Qırmızı Körpü (AZ/GE)"],
        "required_visas": [],
        "requires_platon": False,
    },
    {
        "origin": "Bakı (AZ)",
        "destination": "Almatı (KZ)",
        "via_name": "Ələt – Kurık bərəsi (Xəzər)",
        "scope": "int",
        "distance_km": 2950,
        "est_days": 8,
        "borders": ["Ələt Limanı (AZ)", "Kurık Limanı (KZ)"],
        "required_visas": [],
        "requires_platon": False,
    },
    {
        "origin": "Bakı (AZ)",
        "destination": "Varşava (PL)",
        "via_name": "Gürcüstan – Türkiyə – Bolqarıstan (EU)",
        "scope": "int",
        "distance_km": 4150,
        "est_days": 10,
        "borders": ["Qırmızı Körpü (AZ/GE)", "Sarpi (GE/TR)", "Kapıkule (TR/BG)"],
        "required_visas": ["EU"],
        "requires_platon": False,
    },
    {
        "origin": "Bakı (AZ)",
        "destination": "Gəncə (AZ)",
        "via_name": "M2 Bakı–Gəncə magistralı",
        "scope": "dom",
        "distance_km": 365,
        "est_days": 1,
        "borders": [],
        "required_visas": [],
        "requires_platon": False,
    },
    {
        "origin": "Ələt (AZ)",
        "destination": "Sumqayıt (AZ)",
        "via_name": "Bakı dairəvi",
        "scope": "dom",
        "distance_km": 95,
        "est_days": 1,
        "borders": [],
        "required_visas": [],
        "requires_platon": False,
    },
]

DEFAULT_CARGO_PRESETS = [
    {"name": "Ümumi kommersiya yükü", "default_pack": "Paleta", "default_trailer_type": "Tent", "default_temp": "Adi"},
    {"name": "Tikinti materialları", "default_pack": "Paleta", "default_trailer_type": "Tent", "default_temp": "Adi"},
    {"name": "Metal / Polad rulon", "default_pack": "Rulon", "default_trailer_type": "Tent", "default_temp": "Adi"},
    {"name": "Təzə meyvə-tərəvəz", "default_pack": "Yeşik", "default_trailer_type": "Refrijerator", "default_temp": "Soyuq (+2...+8)"},
    {"name": "Dondurulmuş qida", "default_pack": "Qutu", "default_trailer_type": "Refrijerator", "default_temp": "Dondurulmuş (-18)"},
    {"name": "E-commerce / Qruppaj", "default_pack": "Qutu", "default_trailer_type": "Tent", "default_temp": "Adi"},
    {"name": "Kimya / Sənaye məhsulu", "default_pack": "Çəllək", "default_trailer_type": "Tent", "default_temp": "Adi"},
    {"name": "Avadanlıq / Texnika", "default_pack": "Yer", "default_trailer_type": "Platforma", "default_temp": "Adi"},
]


async def ensure_reference_defaults(db: AsyncSession, tenant_id: str | None = None) -> None:
    """Seed only clean operational reference catalogs (routes, cargo presets, norms) — NO demo users or fake trips."""
    tid = tenant_id or config.default_tenant_id

    norm = await db.get(RoadNormSettings, tid)
    if not norm:
        db.add(RoadNormSettings(tenant_id=tid))

    existing_route = (await db.execute(select(RoadRouteRef.id).where(RoadRouteRef.tenant_id == tid).limit(1))).scalar_one_or_none()
    if not existing_route:
        for r in DEFAULT_ROUTES:
            db.add(RoadRouteRef(tenant_id=tid, **r))

    existing_cargo = (await db.execute(select(RoadCargoPreset.id).where(RoadCargoPreset.tenant_id == tid).limit(1))).scalar_one_or_none()
    if not existing_cargo:
        for c in DEFAULT_CARGO_PRESETS:
            db.add(RoadCargoPreset(tenant_id=tid, **c))

    await db.commit()

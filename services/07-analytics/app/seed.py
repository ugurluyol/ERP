from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalog import DEFAULT_LAYOUT_PRESETS, EXPORT_DATASET_BY_KEY
from app.config import config
from app.models import (
    AnalyticsAuditLog,
    AnalyticsDashboardLayout,
    AnalyticsExportPreset,
)


async def seed_analytics_data(db: AsyncSession) -> None:
    tid = config.default_tenant_id
    existing = (
        await db.execute(select(AnalyticsDashboardLayout).where(AnalyticsDashboardLayout.tenant_id == tid))
    ).scalars().first()
    if existing:
        return

    for preset in DEFAULT_LAYOUT_PRESETS:
        db.add(
            AnalyticsDashboardLayout(
                tenant_id=tid,
                name=preset["name"],
                description=preset["description"],
                is_system_template=True,
                is_active=preset["is_active"],
                widgets_config=preset["widgets_config"],
                created_by="U YOL Şablon",
            )
        )

    def _all_cols(ds_key: str) -> list[str]:
        return [c["key"] for c in EXPORT_DATASET_BY_KEY[ds_key]["columns"]]

    starter_export_presets = [
        AnalyticsExportPreset(
            tenant_id=tid,
            name="Rəhbərlik Aylıq İcmal Paketi (CEO)",
            report_title="U YOL · Rəhbərlik Aylıq Analitik Hesabatı",
            default_format="pdf",
            selections=[
                {"dataset_key": "executive_kpis", "columns": _all_cols("executive_kpis")},
                {"dataset_key": "finance_trips", "columns": ["shipment_code", "customer_name", "route", "revenue_azn", "cost_azn", "net_profit_azn", "margin_pct"]},
                {"dataset_key": "logistics_shipments", "columns": ["reference_code", "customer_name", "origin", "destination", "status", "freight_price", "delay_fee_total"]},
                {"dataset_key": "legal_customs", "columns": ["declaration_number", "regime", "customer_name", "corridor", "total_customs_payable_azn", "status"]},
            ],
            created_by="Sistem",
        ),
        AnalyticsExportPreset(
            tenant_id=tid,
            name="Maliyyə & Vergi Paketi (CFO)",
            report_title="U YOL · Maliyyə, Faktura və Debitor/Kreditor Hesabatı",
            default_format="xlsx",
            selections=[
                {"dataset_key": "finance_trips", "columns": _all_cols("finance_trips")},
                {"dataset_key": "finance_invoices", "columns": _all_cols("finance_invoices")},
                {"dataset_key": "finance_aging", "columns": _all_cols("finance_aging")},
                {"dataset_key": "hr_payroll", "columns": _all_cols("hr_payroll")},
            ],
            created_by="Sistem",
        ),
        AnalyticsExportPreset(
            tenant_id=tid,
            name="Lojistika, Avtopark & Gömrük Paketi (COO)",
            report_title="U YOL · Lojistika Əməliyyatları və Gömrük Hesabatı",
            default_format="xlsx",
            selections=[
                {"dataset_key": "logistics_shipments", "columns": _all_cols("logistics_shipments")},
                {"dataset_key": "logistics_expenses", "columns": _all_cols("logistics_expenses")},
                {"dataset_key": "logistics_vehicles", "columns": _all_cols("logistics_vehicles")},
                {"dataset_key": "legal_customs", "columns": _all_cols("legal_customs")},
                {"dataset_key": "legal_claims_permits", "columns": _all_cols("legal_claims_permits")},
            ],
            created_by="Sistem",
        ),
    ]
    db.add_all(starter_export_presets)

    db.add(
        AnalyticsAuditLog(
            tenant_id=tid,
            actor_name="Sistem",
            action="SERVICE_INIT",
            entity_type="Statistika & Analitika",
            entity_ref="07-analytics",
            summary="Servis 7 (Statistika & Analitika) 4 əsas ekran şablonu və 3 ixrac şablonu ilə işə salındı.",
            details={"templates": len(DEFAULT_LAYOUT_PRESETS), "export_presets": len(starter_export_presets)},
        )
    )
    await db.commit()

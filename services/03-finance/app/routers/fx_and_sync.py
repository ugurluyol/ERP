from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import DEFAULT_RATES_TO_AZN, get_finance_settings
from app.audit import record_finance_audit
from app.config import config
from app.database import get_db
from app.decimal_utils import money_str, q_money, q_rate, rate_str
from app.integrations.onec_adapter import onec_adapter
from app.models import (
    FinanceAuditLog,
    FinanceCounterparty,
    FinanceExchangeRate,
    FinanceInvoice,
    FinanceLedgerEntry,
    FinanceLedgerLine,
    FinanceOneCSyncLog,
    FinancePayment,
    FinanceTripItem,
)
from app.rbac import ActorContext, require_permission
from uyol_sdk.currency import currency_service
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/finance", tags=["Modul 4 & 7: Məzənnələr, 1C Sinxronizasiya, Jurnal & Ayarlar"])

CORE_CURRENCIES = ["AZN", "USD", "EUR", "RUB", "TRY", "GBP"]


class ExchangeRateCreate(BaseModel):
    rate_date: date = Field(default_factory=date.today)
    currency_code: str = Field(..., min_length=3, max_length=10)
    rate_to_azn: Decimal
    source: str = Field(default="cbar", pattern="^(cbar|live_api|manual)$")
    notes: str = ""


class FinanceSettingsPatch(BaseModel):
    low_margin_threshold_pct: Optional[Decimal] = None
    pod_invoice_policy: Optional[str] = Field(default=None, pattern="^(warn|block|none)$")
    default_fuel_norm_l_100km: Optional[Decimal] = None
    company_voen: Optional[str] = None


class OneCImportRequest(BaseModel):
    payload_format: str = Field(default="odata_json", pattern="^(odata_json|enterprisedata_xml)$")
    raw_payload: str = Field(..., min_length=2)


@router.get("/exchange-rates")
async def list_exchange_rates(
    currency_code: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("fx.view")),
):
    tid = config.default_tenant_id
    stmt = select(FinanceExchangeRate).where(FinanceExchangeRate.tenant_id == tid)
    if currency_code:
        stmt = stmt.where(FinanceExchangeRate.currency_code == currency_code.upper())
    rows = (
        await db.execute(stmt.order_by(desc(FinanceExchangeRate.rate_date), FinanceExchangeRate.currency_code.asc()))
    ).scalars().all()

    latest_by_curr: dict[str, dict[str, Any]] = {"AZN": {"currency_code": "AZN", "rate_to_azn": "1.000000", "rate_date": date.today().isoformat(), "source": "base"}}
    for r in rows:
        if r.currency_code not in latest_by_curr:
            latest_by_curr[r.currency_code] = {
                "currency_code": r.currency_code,
                "rate_to_azn": rate_str(r.rate_to_azn),
                "rate_date": r.rate_date.isoformat(),
                "source": r.source,
            }

    return {
        "base_currency": "AZN",
        "supported_currencies": CORE_CURRENCIES,
        "latest": latest_by_curr,
        "history": [
            {
                "id": r.id,
                "rate_date": r.rate_date.isoformat(),
                "currency_code": r.currency_code,
                "rate_to_azn": rate_str(r.rate_to_azn),
                "source": r.source,
                "notes": r.notes,
            }
            for r in rows
        ],
    }


@router.post("/exchange-rates")
async def upsert_exchange_rate(
    body: ExchangeRateCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("fx.manage")),
):
    tid = config.default_tenant_id
    code = body.currency_code.strip().upper()
    rate_val = q_rate(body.rate_to_azn)
    if rate_val <= Decimal("0"):
        raise HTTPException(status_code=400, detail="Məzənnə sıfırdan böyük olmalıdır.")

    existing = (
        await db.execute(
            select(FinanceExchangeRate).where(
                FinanceExchangeRate.tenant_id == tid,
                FinanceExchangeRate.rate_date == body.rate_date,
                FinanceExchangeRate.currency_code == code,
            )
        )
    ).scalar_one_or_none()

    if existing:
        existing.rate_to_azn = rate_val
        existing.source = body.source
        existing.notes = body.notes
        row = existing
    else:
        row = FinanceExchangeRate(
            tenant_id=tid,
            rate_date=body.rate_date,
            currency_code=code,
            rate_to_azn=rate_val,
            source=body.source,
            notes=body.notes,
        )
        db.add(row)

    await record_finance_audit(
        db,
        actor,
        action="UPSERT_FX",
        entity_type="Məzənnə",
        entity_ref=f"{code}/{body.rate_date.isoformat()}",
        summary=f"{body.rate_date.isoformat()} tarixi üçün 1 {code} = {rate_str(rate_val)} AZN ({body.source})",
        path="/api/v1/finance/exchange-rates",
    )
    await db.commit()
    return {"id": row.id, "currency_code": code, "rate_date": body.rate_date.isoformat(), "rate_to_azn": rate_str(rate_val)}


@router.post("/exchange-rates/fetch-live")
async def fetch_live_exchange_rates(
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("fx.manage")),
):
    tid = config.default_tenant_id
    today = date.today()
    snap = await currency_service.refresh(force=True)
    rates_to_azn = snap.get("rates_to_base") or {}
    updated = []

    for code in ["USD", "EUR", "GBP", "TRY", "RUB"]:
        raw_r = rates_to_azn.get(code)
        val = q_rate(raw_r) if raw_r else DEFAULT_RATES_TO_AZN[code]
        existing = (
            await db.execute(
                select(FinanceExchangeRate).where(
                    FinanceExchangeRate.tenant_id == tid,
                    FinanceExchangeRate.rate_date == today,
                    FinanceExchangeRate.currency_code == code,
                )
            )
        ).scalar_one_or_none()
        if existing:
            existing.rate_to_azn = val
            existing.source = "live_api" if snap.get("is_live") else "cbar"
        else:
            db.add(
                FinanceExchangeRate(
                    tenant_id=tid,
                    rate_date=today,
                    currency_code=code,
                    rate_to_azn=val,
                    source="live_api" if snap.get("is_live") else "cbar",
                    notes=snap.get("source", ""),
                )
            )
        updated.append({"currency_code": code, "rate_to_azn": rate_str(val)})

    await record_finance_audit(
        db,
        actor,
        action="SYNC_FX",
        entity_type="Məzənnə",
        summary=f"Canlı məzənnələr yeniləndi ({today.isoformat()}, mənbə: {snap.get('source')})",
        path="/api/v1/finance/exchange-rates/fetch-live",
    )
    await db.commit()
    return {"date": today.isoformat(), "source": snap.get("source"), "is_live": snap.get("is_live"), "updated": updated}


# ---------- Module 7: 1C Sync Readiness ----------

@router.get("/1c/status")
async def get_onec_sync_status(
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("onec.manage")),
):
    tid = config.default_tenant_id
    cps = (await db.execute(select(FinanceCounterparty).where(FinanceCounterparty.tenant_id == tid))).scalars().all()
    invs = (await db.execute(select(FinanceInvoice).where(FinanceInvoice.tenant_id == tid))).scalars().all()
    pays = (await db.execute(select(FinancePayment).where(FinancePayment.tenant_id == tid))).scalars().all()
    costs = (await db.execute(select(FinanceTripItem).where(FinanceTripItem.tenant_id == tid))).scalars().all()
    logs = (
        await db.execute(
            select(FinanceOneCSyncLog)
            .where(FinanceOneCSyncLog.tenant_id == tid)
            .order_by(desc(FinanceOneCSyncLog.synced_at))
            .limit(50)
        )
    ).scalars().all()

    def _counts(rows):
        return {
            "total": len(rows),
            "pending": sum(1 for r in rows if r.sync_status == "pending"),
            "synced": sum(1 for r in rows if r.sync_status == "synced"),
            "error": sum(1 for r in rows if r.sync_status == "error"),
        }

    return {
        "adapter": "OneCStubAdapter (1C:Mühasibatlıq / 1C:ТЛЭ / 1C:УАТ — OData JSON & EnterpriseData XML)",
        "entities": {
            "counterparties": _counts(cps),
            "invoices": _counts(invs),
            "payments": _counts(pays),
            "cost_items": _counts(costs),
        },
        "logs": [
            {
                "id": l.id,
                "entity_type": l.entity_type,
                "entity_count": l.entity_count,
                "direction": l.direction,
                "payload_format": l.payload_format,
                "status": l.status,
                "message": l.message,
                "sample_payload": l.sample_payload,
                "synced_at": l.synced_at.isoformat() if l.synced_at else "",
            }
            for l in logs
        ],
    }


@router.post("/1c/export")
async def export_to_onec(
    entity: str = Query(default="all", pattern="^(all|counterparties|invoices|payments|cost_items)$"),
    payload_format: str = Query(default="odata_json", pattern="^(odata_json|enterprisedata_xml)$"),
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("onec.manage")),
):
    tid = config.default_tenant_id
    now = datetime.now(timezone.utc)
    batch: dict[str, list[dict[str, Any]]] = {}
    total_exported = 0

    if entity in ("all", "counterparties"):
        cps = (await db.execute(select(FinanceCounterparty).where(FinanceCounterparty.tenant_id == tid))).scalars().all()
        batch["counterparties"] = [onec_adapter.map_counterparty(c) for c in cps]
        for c, mapped in zip(cps, batch["counterparties"]):
            c.external_1c_id = mapped["Ref_Key"]
            c.sync_status = "synced"
            c.last_synced_at = now
        total_exported += len(cps)

    if entity in ("all", "invoices"):
        invs = (await db.execute(select(FinanceInvoice).where(FinanceInvoice.tenant_id == tid))).scalars().all()
        batch["invoices"] = [onec_adapter.map_invoice(i) for i in invs]
        for i, mapped in zip(invs, batch["invoices"]):
            i.external_1c_id = mapped["Ref_Key"]
            i.sync_status = "synced"
            i.last_synced_at = now
        total_exported += len(invs)

    if entity in ("all", "payments"):
        pays = (await db.execute(select(FinancePayment).where(FinancePayment.tenant_id == tid))).scalars().all()
        batch["payments"] = [onec_adapter.map_payment(p) for p in pays]
        for p, mapped in zip(pays, batch["payments"]):
            p.external_1c_id = mapped["Ref_Key"]
            p.sync_status = "synced"
            p.last_synced_at = now
        total_exported += len(pays)

    if entity in ("all", "cost_items"):
        items = (await db.execute(select(FinanceTripItem).where(FinanceTripItem.tenant_id == tid))).scalars().all()
        batch["cost_items"] = [onec_adapter.map_cost_item(it) for it in items]
        for it, mapped in zip(items, batch["cost_items"]):
            it.external_1c_id = mapped["Ref_Key"]
            it.sync_status = "synced"
            it.last_synced_at = now
        total_exported += len(items)

    serialized = onec_adapter.serialize_batch(batch, payload_format)
    sync_log = FinanceOneCSyncLog(
        tenant_id=tid,
        entity_type=entity,
        entity_count=total_exported,
        direction="export",
        payload_format=payload_format,
        status="success",
        message=f"1C eksport uğurla hazırlandı ({total_exported} qeyd, {payload_format})",
        sample_payload=serialized[:3000],
    )
    db.add(sync_log)
    await record_finance_audit(
        db,
        actor,
        action="1C_EXPORT",
        entity_type="1C Sinxronizasiya",
        entity_ref=entity,
        summary=f"1C-ə eksport edildi: {total_exported} qeyd ({payload_format})",
        path="/api/v1/finance/1c/export",
    )
    await db.commit()
    return {
        "sync_log_id": sync_log.id,
        "entity": entity,
        "payload_format": payload_format,
        "exported_count": total_exported,
        "payload": serialized,
    }


@router.post("/1c/import")
async def import_from_onec(
    body: OneCImportRequest,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("onec.manage")),
):
    tid = config.default_tenant_id
    try:
        parsed = onec_adapter.parse_inbound_payload(body.raw_payload, body.payload_format)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"1C payload oxuna bilmədi: {exc}")

    count = sum(parsed.get("parsed_sections", {}).values())
    log = FinanceOneCSyncLog(
        tenant_id=tid,
        entity_type="inbound_batch",
        entity_count=count,
        direction="import",
        payload_format=body.payload_format,
        status="success",
        message=f"1C-dən paket qəbul edildi ({parsed['parsed_sections']})",
        sample_payload=body.raw_payload[:2000],
    )
    db.add(log)
    await record_finance_audit(
        db,
        actor,
        action="1C_IMPORT",
        entity_type="1C Sinxronizasiya",
        summary=f"1C-dən paket idxal edildi ({count} qeyd)",
        path="/api/v1/finance/1c/import",
    )
    await db.commit()
    return {"status": "accepted", "parsed": parsed, "sync_log_id": log.id}


# ---------- Settings, Ledger & Immutable Audit ----------

@router.get("/settings")
async def get_settings_endpoint(
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("dashboard.view")),
):
    s = await get_finance_settings(db, config.default_tenant_id)
    return {
        "tenant_id": s.tenant_id,
        "company_name": s.company_name,
        "company_voen": s.company_voen,
        "base_currency": s.base_currency,
        "low_margin_threshold_pct": money_str(s.low_margin_threshold_pct),
        "pod_invoice_policy": s.pod_invoice_policy,
        "default_fuel_norm_l_100km": money_str(s.default_fuel_norm_l_100km),
    }


@router.patch("/settings")
async def update_settings_endpoint(
    body: FinanceSettingsPatch,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("settings.manage")),
):
    s = await get_finance_settings(db, config.default_tenant_id)
    updates = body.model_dump(exclude_none=True)
    for k, v in updates.items():
        if k in ("low_margin_threshold_pct", "default_fuel_norm_l_100km"):
            v = q_money(v)
        setattr(s, k, v)
    await record_finance_audit(
        db,
        actor,
        action="SETTINGS",
        entity_type="Maliyyə Parametrləri",
        summary=f"Maliyyə parametrləri yeniləndi: {', '.join(updates.keys())}",
        http_method="PATCH",
        path="/api/v1/finance/settings",
    )
    await db.commit()
    return await get_settings_endpoint(db, actor)


@router.get("/ledger/export")
async def export_ledger(
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("ledger.view")),
):
    tid = config.default_tenant_id
    entries = (
        await db.execute(
            select(FinanceLedgerEntry)
            .where(FinanceLedgerEntry.tenant_id == tid)
            .order_by(desc(FinanceLedgerEntry.entry_date), desc(FinanceLedgerEntry.created_at))
        )
    ).scalars().all()
    lines = (await db.execute(select(FinanceLedgerLine))).scalars().all()
    lines_map: dict[str, list[FinanceLedgerLine]] = {}
    for l in lines:
        lines_map.setdefault(l.entry_id, []).append(l)

    cols = [
        {"key": "entry_number", "label": "Jurnal №"},
        {"key": "entry_date", "label": "Tarix"},
        {"key": "source_type", "label": "Mənbə"},
        {"key": "account_code", "label": "Hesab"},
        {"key": "account_name", "label": "Hesab Adı"},
        {"key": "debit_azn", "label": "Debet (AZN)"},
        {"key": "credit_azn", "label": "Kredit (AZN)"},
        {"key": "memo", "label": "İzah"},
        {"key": "created_by", "label": "İcraçı"},
    ]
    rows = []
    for e in entries:
        for l in lines_map.get(e.id, []):
            rows.append(
                {
                    "entry_number": e.entry_number,
                    "entry_date": e.entry_date.isoformat(),
                    "source_type": e.source_type,
                    "account_code": l.account_code,
                    "account_name": l.account_name,
                    "debit_azn": money_str(l.debit_azn),
                    "credit_azn": money_str(l.credit_azn),
                    "memo": l.memo or e.description,
                    "created_by": e.created_by,
                }
            )
    return xlsx_response(export_rows_to_xlsx("Baş Mühasibat Jurnalı", cols, rows), "uyol_maliyye_jurnal.xlsx")


@router.get("/ledger")
async def list_ledger_entries(
    limit: int = Query(default=100, le=500),
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("ledger.view")),
):
    tid = config.default_tenant_id
    entries = (
        await db.execute(
            select(FinanceLedgerEntry)
            .where(FinanceLedgerEntry.tenant_id == tid)
            .order_by(desc(FinanceLedgerEntry.entry_date), desc(FinanceLedgerEntry.created_at))
            .limit(limit)
        )
    ).scalars().all()
    entry_ids = [e.id for e in entries]
    lines = (
        await db.execute(select(FinanceLedgerLine).where(FinanceLedgerLine.entry_id.in_(entry_ids)))
    ).scalars().all() if entry_ids else []
    by_entry: dict[str, list[dict[str, Any]]] = {}
    for l in lines:
        by_entry.setdefault(l.entry_id, []).append(
            {
                "account_code": l.account_code,
                "account_name": l.account_name,
                "debit_azn": money_str(l.debit_azn),
                "credit_azn": money_str(l.credit_azn),
                "memo": l.memo,
            }
        )
    return {
        "immutable": True,
        "total": len(entries),
        "entries": [
            {
                "id": e.id,
                "entry_number": e.entry_number,
                "entry_date": e.entry_date.isoformat(),
                "source_type": e.source_type,
                "source_id": e.source_id,
                "reversed_entry_id": e.reversed_entry_id,
                "description": e.description,
                "total_debit_azn": money_str(e.total_debit_azn),
                "total_credit_azn": money_str(e.total_credit_azn),
                "created_by": e.created_by,
                "lines": by_entry.get(e.id, []),
            }
            for e in entries
        ],
    }


@router.delete("/ledger/{entry_id}")
async def forbid_ledger_deletion(entry_id: str):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={"code": "LEDGER_IMMUTABLE", "message": "Dəyişməz maliyyə jurnalı silinə bilməz! Yalnız Storno istifadə edin."},
    )


@router.get("/audit-logs")
async def list_finance_audit_logs(
    limit: int = Query(default=150, le=500),
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("audit.view")),
):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(FinanceAuditLog)
            .where(FinanceAuditLog.tenant_id == tid)
            .order_by(desc(FinanceAuditLog.created_at))
            .limit(limit)
        )
    ).scalars().all()
    return {
        "deletion_allowed": False,
        "total": len(rows),
        "logs": [
            {
                "id": r.id,
                "actor_name": r.actor_name,
                "actor_role": r.actor_role,
                "action": r.action,
                "entity_type": r.entity_type,
                "entity_ref": r.entity_ref,
                "summary": r.summary,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows
        ],
    }


@router.delete("/audit-logs/{log_id}")
async def forbid_audit_log_deletion(log_id: str):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={"code": "AUDIT_LOG_IMMUTABLE", "message": "Maliyyə audit logları silinə bilməz!"},
    )

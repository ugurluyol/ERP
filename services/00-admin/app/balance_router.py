from __future__ import annotations

import secrets
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_router import get_current_auth, user_has_action_permission
from app.config import config
from app.database import get_db
from app.models import (
    AdminAuditLog,
    AdminBalanceTransaction,
    AdminTenantBalance,
    AdminUserAccount,
)

router = APIRouter(prefix="/api/v1/admin/balance", tags=["Admin: Biznes Balansı"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _d2(val: Any) -> Decimal:
    return Decimal(str(val or 0)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _is_business_admin(user: AdminUserAccount) -> bool:
    return user.role_code == "owner" or getattr(user, "account_tier", "") == "business"


def _require_balance_view(auth=Depends(get_current_auth)):
    user, role, sess = auth
    if user.role_code == "super_admin":
        raise HTTPException(
            status_code=403,
            detail="Balans bölməsi yalnız şirkət sahibləri və balans icazəsi verilmiş əməkdaşlar üçündür.",
        )
    if _is_business_admin(user) or user_has_action_permission(user, role, "admin.balance.view"):
        return user, role, sess
    raise HTTPException(
        status_code=403,
        detail="Balans bölməsinə baxmaq üçün «admin.balance.view» icazəsi tələb olunur.",
    )


def _require_balance_topup(auth=Depends(get_current_auth)):
    user, role, sess = auth
    if user.role_code == "super_admin":
        raise HTTPException(
            status_code=403,
            detail="Balans bölməsi yalnız şirkət sahibləri və balans icazəsi verilmiş əməkdaşlar üçündür.",
        )
    if _is_business_admin(user) or user_has_action_permission(user, role, "admin.balance.topup"):
        return user, role, sess
    raise HTTPException(
        status_code=403,
        detail="Balansı artırmaq üçün «admin.balance.topup» icazəsi tələb olunur.",
    )


async def _get_or_create_wallet(db: AsyncSession, tenant_id: str, default_currency: str = "AZN") -> AdminTenantBalance:
    wallet = (
        await db.execute(select(AdminTenantBalance).where(AdminTenantBalance.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if wallet is None:
        wallet = AdminTenantBalance(
            tenant_id=tenant_id,
            balance_amount=Decimal("0.00"),
            currency=(default_currency or "AZN").upper(),
            total_credited=Decimal("0.00"),
            total_spent=Decimal("0.00"),
        )
        db.add(wallet)
        await db.commit()
        await db.refresh(wallet)
    return wallet


def _serialize_tx(tx: AdminBalanceTransaction) -> dict[str, Any]:
    return {
        "id": tx.id,
        "tenant_id": tx.tenant_id,
        "tx_type": tx.tx_type,
        "direction": tx.direction,
        "amount": float(_d2(tx.amount)),
        "currency": tx.currency,
        "balance_after": float(_d2(tx.balance_after)),
        "payment_method": tx.payment_method,
        "status": tx.status,
        "reference_code": tx.reference_code,
        "description": tx.description,
        "actor_name": tx.actor_name,
        "actor_email": tx.actor_email,
        "created_at": tx.created_at.isoformat() if tx.created_at else None,
    }


def _gen_reference() -> str:
    stamp = _utcnow().strftime("%Y%m%d")
    suffix = secrets.token_hex(3).upper()
    return f"BAL-{stamp}-{suffix}"


class TopupRequestBody(BaseModel):
    amount: float = Field(..., gt=0, le=1_000_000)
    payment_method: str = Field(default="bank_transfer")  # bank_transfer | bank_card
    description: str = Field(default="", max_length=260)


class InternalBalanceAdjustBody(BaseModel):
    tenant_id: str = Field(..., min_length=1, max_length=64)
    amount: float = Field(..., gt=0, le=10_000_000)
    direction: str = Field(default="credit")  # credit | debit
    tx_type: str = Field(default="topup")  # topup | service_payment | refund | adjustment
    currency: str = Field(default="AZN", max_length=10)
    payment_method: str = Field(default="manual")
    description: str = Field(default="UYOL Admin balans əməliyyatı", max_length=300)
    confirm_transaction_id: Optional[str] = None
    actor_name: str = Field(default="UYOL Admin", max_length=140)
    actor_email: str = Field(default="admin@uyol.app", max_length=180)


@router.get("")
async def get_business_balance(
    status_filter: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    auth=Depends(_require_balance_view),
    db: AsyncSession = Depends(get_db),
):
    user, _, _ = auth
    wallet = await _get_or_create_wallet(db, user.tenant_id)

    stmt = select(AdminBalanceTransaction).where(AdminBalanceTransaction.tenant_id == user.tenant_id)
    if status_filter and status_filter in ("pending", "completed", "cancelled"):
        stmt = stmt.where(AdminBalanceTransaction.status == status_filter)
    txs = (
        await db.execute(stmt.order_by(desc(AdminBalanceTransaction.created_at)).limit(limit))
    ).scalars().all()

    pending_rows = (
        await db.execute(
            select(AdminBalanceTransaction).where(
                AdminBalanceTransaction.tenant_id == user.tenant_id,
                AdminBalanceTransaction.status == "pending",
                AdminBalanceTransaction.direction == "credit",
            )
        )
    ).scalars().all()
    pending_amount = sum((_d2(r.amount) for r in pending_rows), Decimal("0.00"))

    return {
        "tenant_id": wallet.tenant_id,
        "company_name": user.company_name,
        "balance": float(_d2(wallet.balance_amount)),
        "currency": wallet.currency or "AZN",
        "total_credited": float(_d2(wallet.total_credited)),
        "total_spent": float(_d2(wallet.total_spent)),
        "pending_topup_amount": float(pending_amount),
        "pending_count": len(pending_rows),
        "updated_at": wallet.updated_at.isoformat() if wallet.updated_at else None,
        "transactions": [_serialize_tx(t) for t in txs],
    }


@router.post("/topup")
async def create_topup_request(
    body: TopupRequestBody,
    auth=Depends(_require_balance_topup),
    db: AsyncSession = Depends(get_db),
):
    user, _, _ = auth
    method = body.payment_method.strip().lower()
    if method not in ("bank_transfer", "bank_card"):
        raise HTTPException(status_code=400, detail="Ödəniş üsulu yalnız bank_transfer və ya bank_card ola bilər.")

    wallet = await _get_or_create_wallet(db, user.tenant_id)
    amount = _d2(body.amount)
    ref_code = _gen_reference()
    desc_text = (body.description or "").strip() or (
        "Bank köçürməsi ilə balans artırımı sorğusu"
        if method == "bank_transfer"
        else "Onlayn kart ödənişi ilə balans artırımı sorğusu"
    )

    tx = AdminBalanceTransaction(
        tenant_id=user.tenant_id,
        tx_type="topup",
        direction="credit",
        amount=amount,
        currency=wallet.currency or "AZN",
        balance_after=_d2(wallet.balance_amount),
        payment_method=method,
        status="pending",
        reference_code=ref_code,
        description=desc_text,
        actor_name=user.full_name,
        actor_email=user.email,
    )
    db.add(tx)
    db.add(
        AdminAuditLog(
            tenant_id=user.tenant_id,
            source_service="00-admin",
            actor_name=user.full_name,
            actor_role=user.role_code,
            action="BALANCE_TOPUP_REQUEST",
            entity_type="Biznes Balansı",
            entity_ref=ref_code,
            summary=f"{amount} {wallet.currency} məbləğində balans artırımı sorğusu yaradıldı ({method}).",
            http_method="POST",
            path="/api/v1/admin/balance/topup",
            details={"amount": float(amount), "currency": wallet.currency, "payment_method": method},
        )
    )
    await db.commit()
    await db.refresh(tx)

    return {
        "ok": True,
        "message": f"Balans artırım sorğusu ({ref_code}) qeydə alındı. Ödəniş təsdiqləndikdən sonra məbləğ balansa əlavə olunacaq.",
        "transaction": _serialize_tx(tx),
        "balance": float(_d2(wallet.balance_amount)),
        "currency": wallet.currency or "AZN",
    }


@router.post("/transactions/{tx_id}/cancel")
async def cancel_pending_topup(
    tx_id: str,
    auth=Depends(_require_balance_topup),
    db: AsyncSession = Depends(get_db),
):
    user, _, _ = auth
    tx = (
        await db.execute(
            select(AdminBalanceTransaction).where(
                AdminBalanceTransaction.id == tx_id,
                AdminBalanceTransaction.tenant_id == user.tenant_id,
            )
        )
    ).scalar_one_or_none()
    if tx is None:
        raise HTTPException(status_code=404, detail="Əməliyyat tapılmadı.")
    if tx.status != "pending":
        raise HTTPException(status_code=400, detail="Yalnız gözləmədə olan sorğular ləğv edilə bilər.")

    tx.status = "cancelled"
    db.add(
        AdminAuditLog(
            tenant_id=user.tenant_id,
            source_service="00-admin",
            actor_name=user.full_name,
            actor_role=user.role_code,
            action="BALANCE_TOPUP_CANCELLED",
            entity_type="Biznes Balansı",
            entity_ref=tx.reference_code,
            summary=f"{tx.reference_code} nömrəli gözləyən balans sorğusu ləğv edildi.",
            http_method="POST",
            path=f"/api/v1/admin/balance/transactions/{tx_id}/cancel",
        )
    )
    await db.commit()
    await db.refresh(tx)
    return {"ok": True, "transaction": _serialize_tx(tx)}


@router.post("/internal/credit")
async def internal_adjust_tenant_balance(
    body: InternalBalanceAdjustBody,
    x_internal_sync_secret: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """
    Internal endpoint for UYOL Admin Panel (`admin.uyol.app`) to credit/debit a tenant balance
    or confirm a pending top-up request once bank/card payment settles.
    Protected by X-Internal-Sync-Secret.
    """
    if not x_internal_sync_secret or x_internal_sync_secret != config.internal_sync_secret:
        raise HTTPException(status_code=403, detail="Etibarsız daxili sinxronizasiya açarı.")

    direction = body.direction.strip().lower()
    if direction not in ("credit", "debit"):
        raise HTTPException(status_code=400, detail="direction yalnız 'credit' və ya 'debit' ola bilər.")

    wallet = await _get_or_create_wallet(db, body.tenant_id.strip(), body.currency)
    amount = _d2(body.amount)
    cur_bal = _d2(wallet.balance_amount)

    if direction == "debit":
        if cur_bal < amount:
            raise HTTPException(status_code=400, detail="Tenant balansı kifayət deyil.")
        new_bal = cur_bal - amount
        wallet.total_spent = _d2(wallet.total_spent) + amount
    else:
        new_bal = cur_bal + amount
        wallet.total_credited = _d2(wallet.total_credited) + amount

    wallet.balance_amount = new_bal

    tx: Optional[AdminBalanceTransaction] = None
    if body.confirm_transaction_id:
        tx = (
            await db.execute(
                select(AdminBalanceTransaction).where(
                    AdminBalanceTransaction.id == body.confirm_transaction_id,
                    AdminBalanceTransaction.tenant_id == wallet.tenant_id,
                )
            )
        ).scalar_one_or_none()
        if tx is not None:
            tx.status = "completed"
            tx.balance_after = new_bal

    if tx is None:
        tx = AdminBalanceTransaction(
            tenant_id=wallet.tenant_id,
            tx_type=body.tx_type,
            direction=direction,
            amount=amount,
            currency=wallet.currency or "AZN",
            balance_after=new_bal,
            payment_method=body.payment_method,
            status="completed",
            reference_code=_gen_reference(),
            description=body.description,
            actor_name=body.actor_name,
            actor_email=body.actor_email,
        )
        db.add(tx)

    db.add(
        AdminAuditLog(
            tenant_id=wallet.tenant_id,
            source_service="00-admin",
            actor_name=body.actor_name,
            actor_role="super_admin",
            action="BALANCE_CREDITED" if direction == "credit" else "BALANCE_DEBITED",
            entity_type="Biznes Balansı",
            entity_ref=tx.reference_code,
            summary=f"Balans {'artırıldı' if direction == 'credit' else 'çıxıldı'}: {amount} {wallet.currency} → yeni qalıq {new_bal} {wallet.currency}.",
            http_method="POST",
            path="/api/v1/admin/balance/internal/credit",
        )
    )
    await db.commit()
    await db.refresh(wallet)
    await db.refresh(tx)

    return {
        "ok": True,
        "tenant_id": wallet.tenant_id,
        "balance": float(_d2(wallet.balance_amount)),
        "currency": wallet.currency,
        "transaction": _serialize_tx(tx),
    }

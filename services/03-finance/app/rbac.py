from __future__ import annotations

from dataclasses import dataclass
from typing import Callable
from urllib.parse import unquote

from fastapi import Depends, Header, HTTPException, status


VALID_FINANCE_ROLES = {"owner", "finance_admin", "accountant", "operations_manager"}

ROLE_LABELS_AZ = {
    "owner": "Şirkət Sahibi (Tam Səlahiyyət)",
    "finance_admin": "Maliyyə Direktoru (Finance Admin)",
    "accountant": "Baş Mühasib (Accountant)",
    "operations_manager": "Əməliyyat Meneceri (Reys P&L / Avtopark)",
}

ROLE_PERMISSIONS: dict[str, set[str]] = {
    "owner": {
        "dashboard.view",
        "treasury.view",
        "treasury.manage",
        "trips.view",
        "trips.manage",
        "invoices.view",
        "invoices.manage",
        "arap.view",
        "arap.manage",
        "fleet.view",
        "fleet.manage",
        "fx.view",
        "fx.manage",
        "onec.manage",
        "settings.manage",
        "ledger.view",
        "audit.view",
    },
    "finance_admin": {
        "dashboard.view",
        "treasury.view",
        "treasury.manage",
        "trips.view",
        "trips.manage",
        "invoices.view",
        "invoices.manage",
        "arap.view",
        "arap.manage",
        "fleet.view",
        "fleet.manage",
        "fx.view",
        "fx.manage",
        "onec.manage",
        "settings.manage",
        "ledger.view",
        "audit.view",
    },
    "accountant": {
        "dashboard.view",
        "treasury.view",
        "treasury.manage",
        "trips.view",
        "trips.manage",
        "invoices.view",
        "invoices.manage",
        "arap.view",
        "arap.manage",
        "fleet.view",
        "fleet.manage",
        "fx.view",
        "fx.manage",
        "onec.manage",
        "ledger.view",
        "audit.view",
    },
    # operations_manager sees Trip P&L & Fleet/Driver costs, NEVER sees Bank/Cash balances or 1C/FX admin
    "operations_manager": {
        "dashboard.view",
        "trips.view",
        "trips.manage",
        "invoices.view",
        "arap.view",
        "fleet.view",
        "fleet.manage",
    },
}


@dataclass(frozen=True)
class ActorContext:
    name: str
    role: str

    def can(self, permission: str) -> bool:
        return permission in ROLE_PERMISSIONS.get(self.role, set())


def get_actor(
    x_user_role: str = Header(default="finance_admin", alias="X-User-Role"),
    x_user_name: str = Header(default="Elşən Məmmədov", alias="X-User-Name"),
) -> ActorContext:
    role = (x_user_role or "finance_admin").strip().lower()
    if role not in VALID_FINANCE_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Naməlum maliyyə rolu: '{role}'. İcazə verilən rollar: {', '.join(sorted(VALID_FINANCE_ROLES))}",
        )
    decoded_name = unquote(x_user_name or "Elşən Məmmədov").strip() or "Elşən Məmmədov"
    return ActorContext(name=decoded_name, role=role)


def require_permission(permission: str) -> Callable:
    def _checker(actor: ActorContext = Depends(get_actor)) -> ActorContext:
        if not actor.can(permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "RBAC_FORBIDDEN",
                    "permission": permission,
                    "role": actor.role,
                    "message": (
                        f"'{ROLE_LABELS_AZ.get(actor.role, actor.role)}' rolu üçün '{permission}' əməliyyatına icazə yoxdur."
                    ),
                },
            )
        return actor

    return _checker

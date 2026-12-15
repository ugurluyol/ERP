from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from fastapi import Depends, Header
from pydantic import BaseModel

from app.config import settings


class RequestContext(BaseModel):
    tenant_id: str
    user_id: str
    email: str
    full_name: str
    role: str


def create_access_token(payload: dict, expires_minutes: int | None = None) -> str:
    to_encode = payload.copy()
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=expires_minutes or settings.jwt_expire_minutes
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except Exception:
        return None


async def get_current_context(
    authorization: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
) -> RequestContext:
    """
    Supports real Bearer JWT (for production & future Mobile App) while seamlessly
    falling back to the default demo tenant workspace for frictionless local ERP exploration.
    """
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        decoded = decode_access_token(token)
        if decoded:
            return RequestContext(
                tenant_id=x_tenant_id or decoded.get("tenant_id", settings.default_tenant_id),
                user_id=decoded.get("sub", "user-admin"),
                email=decoded.get("email", "admin@uyol.az"),
                full_name=decoded.get("full_name", "Elşən Məmmədov"),
                role=decoded.get("role", "admin"),
            )

    return RequestContext(
        tenant_id=x_tenant_id or settings.default_tenant_id,
        user_id="user-admin",
        email="admin@uyol.az",
        full_name="Elşən Məmmədov",
        role="admin",
    )

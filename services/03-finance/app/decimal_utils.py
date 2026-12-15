from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

from sqlalchemy import Numeric, String
from sqlalchemy.types import TypeDecorator

ZERO = Decimal("0.0000")
ONE = Decimal("1.000000")
Q4 = Decimal("0.0001")
Q6 = Decimal("0.000001")
Q2 = Decimal("0.01")


def to_decimal(value: Any, default: Decimal = ZERO) -> Decimal:
    """Safely parse any number/string/Decimal to exact Python Decimal without float inaccuracy."""
    if value is None or value == "":
        return default
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value).strip())
    except (InvalidOperation, ValueError, TypeError):
        return default


def q_money(value: Any) -> Decimal:
    """Quantize monetary values to DECIMAL(18, 4) using ROUND_HALF_UP."""
    return to_decimal(value, ZERO).quantize(Q4, rounding=ROUND_HALF_UP)


def q_rate(value: Any) -> Decimal:
    """Quantize FX exchange rates to DECIMAL(18, 6) using ROUND_HALF_UP."""
    return to_decimal(value, ONE).quantize(Q6, rounding=ROUND_HALF_UP)


def q_display(value: Any) -> str:
    """Format Decimal to standard 2-decimal string for UI display while preserving Decimal math internally."""
    return str(to_decimal(value, ZERO).quantize(Q2, rounding=ROUND_HALF_UP))


def money_str(value: Any) -> str:
    """Exact 4-decimal string representation for API responses (prevents JSON float drift)."""
    return str(q_money(value))


def rate_str(value: Any) -> str:
    """Exact 6-decimal string representation for exchange rates."""
    return str(q_rate(value))


class ExactMoney(TypeDecorator):
    """
    DECIMAL(18, 4) column type guaranteed to preserve exact Decimal precision on BOTH:
    - PostgreSQL: native NUMERIC(18, 4)
    - SQLite: stored as exact canonical Decimal string (avoids SQLite IEEE-754 float coercion)
    """

    impl = Numeric(18, 4, asdecimal=True)
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(Numeric(18, 4, asdecimal=True))
        return dialect.type_descriptor(String(32))

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        dec = q_money(value)
        if dialect.name == "postgresql":
            return dec
        return str(dec)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return q_money(value)


class ExactRate(TypeDecorator):
    """
    DECIMAL(18, 6) column type for exchange rates with exact Decimal precision on PostgreSQL and SQLite.
    """

    impl = Numeric(18, 6, asdecimal=True)
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(Numeric(18, 6, asdecimal=True))
        return dialect.type_descriptor(String(32))

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        dec = q_rate(value)
        if dialect.name == "postgresql":
            return dec
        return str(dec)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return q_rate(value)

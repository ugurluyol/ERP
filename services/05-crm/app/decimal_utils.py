from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

from sqlalchemy import Numeric, String
from sqlalchemy.types import TypeDecorator

ZERO = Decimal("0.0000")
Q4 = Decimal("0.0001")

RATES_TO_AZN: dict[str, Decimal] = {
    "AZN": Decimal("1.0000"),
    "USD": Decimal("1.7000"),
    "EUR": Decimal("1.8600"),
    "GBP": Decimal("2.1600"),
    "TRY": Decimal("0.0485"),
    "RUB": Decimal("0.0175"),
}


def to_decimal(value: Any, default: Decimal = ZERO) -> Decimal:
    if value is None or value == "":
        return default
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value).strip())
    except (InvalidOperation, ValueError, TypeError):
        return default


def q_money(value: Any) -> Decimal:
    return to_decimal(value, ZERO).quantize(Q4, rounding=ROUND_HALF_UP)


def money_str(value: Any) -> str:
    return str(q_money(value))


def to_azn(amount: Decimal | str | int, currency: str = "AZN") -> Decimal:
    rate = RATES_TO_AZN.get((currency or "AZN").upper(), Decimal("1.0000"))
    return q_money(q_money(amount) * rate)


class ExactMoney(TypeDecorator):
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
        return dec if dialect.name == "postgresql" else str(dec)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return q_money(value)

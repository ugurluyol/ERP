from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import httpx


SUPPORTED_CURRENCIES: list[dict[str, str]] = [
    {"code": "AZN", "symbol": "₼", "name": "Azərbaycan Manatı"},
    {"code": "USD", "symbol": "$", "name": "ABŞ Dolları"},
    {"code": "EUR", "symbol": "€", "name": "Avro"},
    {"code": "TRY", "symbol": "₺", "name": "Türkiyə Lirəsi"},
    {"code": "RUB", "symbol": "₽", "name": "Rusiya Rublu"},
    {"code": "GEL", "symbol": "₾", "name": "Gürcüstan Larisi"},
    {"code": "GBP", "symbol": "£", "name": "Britaniya Funtu"},
    {"code": "AED", "symbol": "AED", "name": "BƏƏ Dirhəmi"},
    {"code": "CNY", "symbol": "¥", "name": "Çin Yuanı"},
    {"code": "KZT", "symbol": "₸", "name": "Qazaxıstan Tengesi"},
]

# Safe offline fallback rates (per 1 USD) in case external internet is unavailable
FALLBACK_RATES_FROM_USD: dict[str, float] = {
    "USD": 1.0,
    "AZN": 1.70,
    "EUR": 0.92,
    "TRY": 35.20,
    "RUB": 98.50,
    "GEL": 2.78,
    "GBP": 0.79,
    "AED": 3.6725,
    "CNY": 7.25,
    "KZT": 512.0,
}


class LiveCurrencyService:
    """
    Fetches real live exchange rates from public FX APIs (open.er-api.com -> frankfurter fallback)
    and caches them in memory with TTL. Converts cleanly between ANY two supported currencies.
    """

    def __init__(self, ttl_minutes: int = 60) -> None:
        self._ttl = timedelta(minutes=ttl_minutes)
        self._rates_from_usd: dict[str, float] = dict(FALLBACK_RATES_FROM_USD)
        self._last_fetched: datetime | None = None
        self._source: str = "cached_fallback"
        self._is_live: bool = False

    async def refresh(self, force: bool = False) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        if not force and self._last_fetched and (now - self._last_fetched) < self._ttl:
            return self.snapshot()

        # Primary live public API (supports AZN, TRY, GEL, RUB, KZT, AED, CNY, EUR, GBP, USD)
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                r = await client.get("https://open.er-api.com/v6/latest/USD")
                if r.status_code == 200:
                    data = r.json()
                    raw_rates = data.get("rates") or {}
                    if "AZN" in raw_rates and "EUR" in raw_rates:
                        updated = dict(FALLBACK_RATES_FROM_USD)
                        for c in SUPPORTED_CURRENCIES:
                            code = c["code"]
                            if code in raw_rates:
                                updated[code] = float(raw_rates[code])
                        self._rates_from_usd = updated
                        self._last_fetched = now
                        self._source = "open.er-api.com (Live API)"
                        self._is_live = True
                        return self.snapshot()
        except Exception:
            pass

        # Secondary fallback API (Frankfurter - ECB rates)
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                r = await client.get("https://api.frankfurter.app/latest?from=USD")
                if r.status_code == 200:
                    raw_rates = r.json().get("rates") or {}
                    updated = dict(FALLBACK_RATES_FROM_USD)
                    for k, v in raw_rates.items():
                        if k in updated:
                            updated[k] = float(v)
                    self._rates_from_usd = updated
                    self._last_fetched = now
                    self._source = "api.frankfurter.app (ECB Live)"
                    self._is_live = True
                    return self.snapshot()
        except Exception:
            pass

        self._last_fetched = now
        self._source = "offline_fallback"
        self._is_live = False
        return self.snapshot()

    def convert(self, amount: float, from_currency: str, to_currency: str) -> float:
        src = (from_currency or "USD").upper()
        dst = (to_currency or "AZN").upper()
        if src == dst:
            return round(float(amount), 2)
        r_src = self._rates_from_usd.get(src, 1.0)
        r_dst = self._rates_from_usd.get(dst, 1.0)
        usd_val = float(amount) / (r_src if r_src else 1.0)
        return round(usd_val * r_dst, 2)

    def rate_between(self, from_currency: str, to_currency: str) -> float:
        return round(self.convert(1.0, from_currency, to_currency), 4)

    def snapshot(self, base_currency: str = "AZN") -> dict[str, Any]:
        base = base_currency.upper()
        rates_to_base = {
            c["code"]: round(self.convert(1.0, c["code"], base), 4)
            for c in SUPPORTED_CURRENCIES
        }
        return {
            "base_currency": base,
            "source": self._source,
            "is_live": self._is_live,
            "updated_at": self._last_fetched.isoformat() if self._last_fetched else datetime.now(timezone.utc).isoformat(),
            "currencies": SUPPORTED_CURRENCIES,
            "rates_from_usd": self._rates_from_usd,
            "rates_to_base": rates_to_base,
        }


currency_service = LiveCurrencyService()

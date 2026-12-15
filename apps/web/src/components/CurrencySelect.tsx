"use client";

import React from "react";

export interface CurrencyMeta {
  code: string;
  symbol: string;
  name: string;
}

export const DEFAULT_CURRENCIES: CurrencyMeta[] = [
  { code: "AZN", symbol: "₼", name: "Azərbaycan Manatı" },
  { code: "USD", symbol: "$", name: "ABŞ Dolları" },
  { code: "EUR", symbol: "€", name: "Avro" },
  { code: "TRY", symbol: "₺", name: "Türkiyə Lirəsi" },
  { code: "RUB", symbol: "₽", name: "Rusiya Rublu" },
  { code: "GEL", symbol: "₾", name: "Gürcüstan Larisi" },
  { code: "GBP", symbol: "£", name: "Britaniya Funtu" },
  { code: "AED", symbol: "AED", name: "BƏƏ Dirhəmi" },
  { code: "CNY", symbol: "¥", name: "Çin Yuanı" },
  { code: "KZT", symbol: "₸", name: "Qazaxıstan Tengesi" },
];

export function currencySymbol(code: string): string {
  return DEFAULT_CURRENCIES.find((c) => c.code === code?.toUpperCase())?.symbol || code || "";
}

export function CurrencySelect({
  value,
  onChange,
  currencies = DEFAULT_CURRENCIES,
  className = "",
}: {
  value: string;
  onChange: (code: string) => void;
  currencies?: CurrencyMeta[];
  className?: string;
}) {
  return (
    <select
      value={(value || "AZN").toUpperCase()}
      onChange={(e) => onChange(e.target.value)}
      className={`uyol-input px-2.5 py-2 text-[12px] font-medium ${className}`}
    >
      {currencies.map((c) => (
        <option key={c.code} value={c.code}>
          {c.code} ({c.symbol})
        </option>
      ))}
    </select>
  );
}

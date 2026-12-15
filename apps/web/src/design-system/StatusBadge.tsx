"use client";

import React from "react";

const STATUS_MAP: Record<string, { label: string; bg: string; color: string; dot?: string }> = {
  // Shipments & Fleet
  booked: { label: "Bronlanıb", bg: "#EFEFF4", color: "#333333" },
  picked_up: { label: "Götürülüb", bg: "#E8F4FD", color: "#0B5394" },
  in_transit: { label: "Yoldadır", bg: "#DDF32C", color: "#1E1E1E", dot: "#1E1E1E" },
  en_route: { label: "Gedişdədir", bg: "#DDF32C", color: "#1E1E1E", dot: "#1E1E1E" },
  customs_hold: { label: "Gömrükdə", bg: "#FFF1D6", color: "#8A4B08", dot: "#D97706" },
  inspection: { label: "Yoxlamada", bg: "#FFF1D6", color: "#8A4B08" },
  held: { label: "Saxlanılıb", bg: "#FDE8E8", color: "#9B1C1C" },
  delayed: { label: "Gecikir", bg: "#FDE8E8", color: "#9B1C1C", dot: "#DC2626" },
  arrived: { label: "Çatıb", bg: "#E6F6EC", color: "#14532D" },
  delivered: { label: "Təhvil verilib", bg: "#1E1E1E", color: "#DDF32C" },
  idle: { label: "Hazırdır", bg: "#E6E6E6", color: "#333333" },
  maintenance: { label: "Baxımda", bg: "#F3E8FF", color: "#6B21A8" },

  // Quotes, Invoices, Customs
  draft: { label: "Qaralama", bg: "#E6E6E6", color: "#333333" },
  sent: { label: "Göndərilib", bg: "#E8F4FD", color: "#0B5394" },
  converted: { label: "Sifarişə çevrilib", bg: "#1E1E1E", color: "#DDF32C" },
  paid: { label: "Ödənilib", bg: "#E6F6EC", color: "#14532D" },
  partially_paid: { label: "Qismən ödənilib", bg: "#FFF1D6", color: "#8A4B08" },
  audit_flagged: { label: "Audit xəbərdarlığı", bg: "#FDE8E8", color: "#9B1C1C" },
  overdue: { label: "Vaxtı keçib", bg: "#FDE8E8", color: "#9B1C1C" },
  submitted: { label: "Təqdim edilib", bg: "#E8F4FD", color: "#0B5394" },
  cleared: { label: "Rəsmiləşdirilib", bg: "#E6F6EC", color: "#14532D" },
  clear: { label: "Təmizdir", bg: "#E6F6EC", color: "#14532D" },
  verified: { label: "Təsdiqlənib", bg: "#E6F6EC", color: "#14532D" },
  review: { label: "Yoxlanılır", bg: "#FFF1D6", color: "#8A4B08" },

  // POD & Documents & E-Signature
  pending: { label: "Gözlənilir", bg: "#EFEFF4", color: "#3A3A3A" },
  signed: { label: "İmzalanıb", bg: "#E6F6EC", color: "#14532D" },
  missing_overdue: { label: "POD gecikir", bg: "#FDE8E8", color: "#9B1C1C" },
  saved: { label: "Yadda saxlanılıb", bg: "#EFEFF4", color: "#333333" },
  issued: { label: "Rəsmiləşdirilib", bg: "#1E1E1E", color: "#DDF32C" },
  unsigned: { label: "İmzasız", bg: "#E6E6E6", color: "#3A3A3A" },
  integration_ready: { label: "E-İmza (Hazırdır)", bg: "#FFF1D6", color: "#8A4B08" },

  // WMS
  in_stock: { label: "Anbarda", bg: "#E6F6EC", color: "#14532D" },
  cross_dock: { label: "Cross-Dock", bg: "#DDF32C", color: "#1E1E1E" },

  // Exceptions
  open: { label: "Açıq", bg: "#FDE8E8", color: "#9B1C1C" },
  in_progress: { label: "İcrada", bg: "#FFF1D6", color: "#8A4B08" },
  resolved: { label: "Həll edilib", bg: "#E6F6EC", color: "#14532D" },
  critical: { label: "Kritik", bg: "#9B1C1C", color: "#FFFFFF" },
  high: { label: "Yüksək", bg: "#FDE8E8", color: "#9B1C1C" },
  medium: { label: "Orta", bg: "#FFF1D6", color: "#8A4B08" },
};

export function StatusBadge({ value }: { value: string }) {
  const s = STATUS_MAP[value] || { label: value || "—", bg: "#EFEFF4", color: "#333333" };
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap"
      style={{ backgroundColor: s.bg, color: s.color }}
    >
      {s.dot && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: s.dot }} />}
      {s.label}
    </span>
  );
}

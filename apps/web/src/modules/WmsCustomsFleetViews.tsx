"use client";

import React, { useEffect, useState } from "react";
import { Check, Flame, ShieldAlert, Smartphone, Warehouse, DollarSign } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";

export function WmsModuleView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [zones, setZones] = useState<any[]>([]);

  const load = async () => {
    const [it, zn] = await Promise.all([
      apiFetch<any[]>("/api/v1/wms/items"),
      apiFetch<{ zones: any[] }>("/api/v1/wms/zones"),
    ]);
    setItems(it);
    setZones(zn.zones || []);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {zones.map((z) => (
          <div key={z.zone} className="uyol-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#1E1E1E] inline-flex items-center gap-1.5">
                <Warehouse className="w-4 h-4" /> {z.zone}
              </span>
              <span className="text-[12px] font-semibold">{z.occupancy_pct}%</span>
            </div>
            <div className="w-full h-2 bg-[#E6E6E6] rounded-full overflow-hidden mt-2.5">
              <div className="h-full bg-[#1E1E1E]" style={{ width: `${z.occupancy_pct}%` }} />
            </div>
            <div className="text-[11px] text-[#3A3A3A] mt-2">
              {z.used_cbm} / {z.capacity_cbm} CBM · {z.items} partiya
            </div>
          </div>
        ))}
      </div>

      <DynamicDataTable
        entityType="wms_inventory"
        title="Anbar Stoku, Rəf Ünvanlaması və Cross-Docking (WMS)"
        subtitle="Barkod/QR qəbul, FIFO/FEFO son istifadə nəzarəti və Maliyyə moduluna avtomatik saxlama hesablanması"
        data={items}
        exportPath="/api/v1/wms/items/export"
        templatePath="/api/v1/wms/items/template"
        importPath="/api/v1/wms/items/import"
        customFieldPatchPrefix="/api/v1/wms/items"
        onRefresh={load}
        builtinColumns={[
          { key: "sku_code", label: "SKU / Barkod", render: (r) => <div><div className="font-semibold">{r.sku_code}</div><div className="text-[10px] text-[#666666]">{r.barcode}</div></div> },
          { key: "item_name", label: "Yük / Məhsul" },
          { key: "customer_name", label: "Müştəri" },
          { key: "zone", label: "Zona / Rəf", render: (r) => <span className="font-medium">{r.zone} · {r.bin_location}</span> },
          { key: "quantity", label: "Miqdar", render: (r) => `${r.quantity} ${r.unit}` },
          { key: "volume_cbm", label: "CBM" },
          { key: "expiry_date", label: "FEFO Tarix", render: (r) => r.expiry_date || "—" },
          { key: "accrued_fee_azn", label: "Saxlama haqqı", render: (r) => <span className="font-semibold">{r.accrued_fee_azn} ₼</span> },
          { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
        ]}
        renderRowActions={(r) => (
          <button
            onClick={async () => {
              const res = await apiFetch<any>(`/api/v1/wms/items/${r.id}/bill-storage`, { method: "POST" });
              onNotify(`${r.sku_code} üzrə ${res.billed_usd} USD saxlama haqqı EventBus ilə Maliyyə Job P&L-inə göndərildi!`);
            }}
            className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <DollarSign className="w-3 h-3" /> Hesabla
          </button>
        )}
      />
    </div>
  );
}

export function CustomsModuleView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const load = async () => setRows(await apiFetch<any[]>("/api/v1/customs/declarations"));
  useEffect(() => {
    load();
  }, []);

  return (
    <DynamicDataTable
      entityType="customs_declarations"
      title="Gömrük Bəyannamələri, HS/XİF MN və Uyğunluq"
      subtitle="Rüsum + ƏDV kalkulyasiyası, Sanksiya yoxlaması, Daşıyıcı fırıldaqçılıq auditi (Anti-Double-Brokering) və ADR/Hazmat"
      data={rows}
      exportPath="/api/v1/customs/declarations/export"
      templatePath="/api/v1/customs/declarations/template"
      importPath="/api/v1/customs/declarations/import"
      customFieldPatchPrefix="/api/v1/customs/declarations"
      onRefresh={load}
      builtinColumns={[
        { key: "declaration_number", label: "Bəyannamə №", render: (r) => <span className="font-semibold">{r.declaration_number}</span> },
        { key: "shipment_code", label: "Daşıma №" },
        { key: "customer_name", label: "Müştəri" },
        { key: "direction", label: "Rejim", render: (r) => <span className="uppercase text-[11px] font-medium">{r.direction}</span> },
        { key: "hs_code", label: "XİF MN / HS" },
        { key: "customs_value_usd", label: "Dəyər", render: (r) => `${r.customs_value_usd.toLocaleString()} USD` },
        { key: "total_tax_usd", label: "Rüsum + ƏDV", render: (r) => <span className="font-semibold">{r.total_tax_usd.toLocaleString()} USD</span> },
        { key: "carrier_fraud_check", label: "Fırıldaqçılıq Auditi", render: (r) => <StatusBadge value={r.carrier_fraud_check} /> },
        {
          key: "is_hazmat_adr",
          label: "ADR / Hazmat",
          render: (r) =>
            r.is_hazmat_adr ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 text-[11px] font-semibold">
                <Flame className="w-3 h-3" /> {r.un_number || "ADR"}
              </span>
            ) : (
              "Standart"
            ),
        },
        { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
      ]}
      renderRowActions={(r) =>
        r.status !== "cleared" ? (
          <button
            onClick={async () => {
              await apiFetch(`/api/v1/customs/declarations/${r.id}/clear`, { method: "POST" });
              onNotify(`${r.declaration_number} rəsmiləşdirildi (Cleared).`);
              load();
            }}
            className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3 h-3" /> Rəsmiləşdirin
          </button>
        ) : (
          <span className="text-[11px] text-[#14532D] font-medium">Buraxılıb</span>
        )
      }
    />
  );
}

export function FleetModuleView({ onOpenMap }: { onOpenMap: () => void }) {
  const [units, setUnits] = useState<any[]>([]);
  const load = async () => setUnits(await apiFetch<any[]>("/api/v1/fleet/units"));
  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Smartphone className="w-5 h-5 text-[#DDF32C] mt-0.5 shrink-0" />
          <div>
            <div className="text-[13.5px] font-semibold text-white">
              Gələcək Mobil Tətbiq Üçün Hazır Sürücü API-si («Gediş» &amp; GPS &amp; ePOD)
            </div>
            <div className="text-[11.5px] text-[#B8B8B8] mt-0.5">
              Endpoint-lər aktivdir: <code className="text-[#DDF32C]">GET /api/v1/mobile/trips</code> ·{" "}
              <code className="text-[#DDF32C]">POST /api/v1/mobile/telemetry/ping</code> ·{" "}
              <code className="text-[#DDF32C]">POST /api/v1/mobile/epod</code> (Swagger: <code className="text-white">/docs</code>)
            </div>
          </div>
        </div>
        <button onClick={onOpenMap} className="uyol-btn-primary px-4 py-2 text-[12px] cursor-pointer">
          Dünya Xəritəsində Baxın
        </button>
      </div>

      <DynamicDataTable
        entityType="fleet_units"
        title="Avtopark, Sürücülər və CO₂ Emissiya Nəzarəti"
        subtitle="Aktiv gedişlər, canlı GPS sürəti, texniki baxış təqvimi və ekoloji hesabat"
        data={units}
        exportPath="/api/v1/fleet/units/export"
        templatePath="/api/v1/fleet/units/template"
        importPath="/api/v1/fleet/units/import"
        customFieldPatchPrefix="/api/v1/fleet/units"
        onRefresh={load}
        builtinColumns={[
          { key: "unit_code", label: "Kod", render: (r) => <span className="font-semibold">{r.unit_code}</span> },
          { key: "driver_name", label: "Sürücü" },
          { key: "vehicle_plate", label: "Nömrə / Gəmi" },
          { key: "vehicle_type", label: "Növ", render: (r) => <span className="uppercase text-[11px] font-medium">{r.vehicle_type}</span> },
          { key: "active_trip_code", label: "Aktiv Gediş" },
          { key: "origin_name", label: "Marşrut", render: (r) => `${r.origin_name} → ${r.destination_name}` },
          { key: "speed_kmh", label: "Sürət", render: (r) => `${r.speed_kmh} km/s` },
          { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
          { key: "next_service_date", label: "Texniki Baxış" },
          { key: "co2_kg_month", label: "CO₂ (kq/ay)", render: (r) => `${r.co2_kg_month} kq` },
        ]}
      />
    </div>
  );
}

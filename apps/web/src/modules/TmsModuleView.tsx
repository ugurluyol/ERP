"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";

export function TmsModuleView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [shipments, setShipments] = useState<any[]>([]);
  const [modeFilter, setModeFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    customer_name: "",
    carrier_name: "U YOL Fleet",
    mode: "road",
    hierarchy_type: "direct",
    origin: "İstanbul, TR",
    destination: "Bakı, AZ",
    cargo_description: "",
    container_or_plate: "",
    weight_kg: 12000,
    volume_cbm: 42,
    capacity_cbm: 90,
    buy_cost: 2400,
    sell_price: 3100,
    currency: "USD",
    eta: "2026-12-22",
    last_free_day: "2026-12-26",
  });

  const load = async () => {
    const data = await apiFetch<any[]>("/api/v1/tms/shipments");
    setShipments(data);
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = modeFilter === "all" ? shipments : shipments.filter((s) => s.mode === modeFilter);

  const simulateMobileEpod = async (s: any) => {
    await apiFetch("/api/v1/mobile/epod", {
      method: "POST",
      body: JSON.stringify({
        unit_code: "FLT-101",
        shipment_code: s.shipment_code,
        recipient_name: s.customer_name,
      }),
    });
    onNotify(`${s.shipment_code} üçün Mobil ePOD qəbul edildi → TMS təhvil verildi və Maliyyədə AR faktura avtomatik yaradıldı!`);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "all", label: `Hamısı (${shipments.length})` },
          { id: "road", label: "Quru (TIR)" },
          { id: "sea_fcl", label: "Dəniz FCL" },
          { id: "sea_lcl", label: "Dəniz LCL" },
          { id: "air", label: "Hava (AWB)" },
          { id: "rail", label: "Dəmir yolu" },
        ].map((c) => (
          <button
            key={c.id}
            onClick={() => setModeFilter(c.id)}
            className={`px-3.5 py-1.5 text-[12px] cursor-pointer ${modeFilter === c.id ? "uyol-chip-active" : "uyol-chip"}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <DynamicDataTable
        entityType="tms_shipments"
        title="Multimodal Daşıma Əməliyyatları (TMS)"
        subtitle="MBL/HBL konsolidasiya, CBM doluluq nəzarəti, LFD geri sayımı və istifadəçinin özəlləşdirilə bilən sütunları"
        data={filtered}
        exportPath="/api/v1/tms/shipments/export"
        templatePath="/api/v1/tms/shipments/template"
        importPath="/api/v1/tms/shipments/import"
        customFieldPatchPrefix="/api/v1/tms/shipments"
        onRefresh={load}
        onAddClick={() => setShowCreate(true)}
        addButtonLabel="Yeni daşıma yaradın"
        builtinColumns={[
          {
            key: "shipment_code",
            label: "Daşıma №",
            render: (r) => (
              <div>
                <div className="font-semibold text-[#1E1E1E]">{r.shipment_code}</div>
                <div className="text-[10.5px] text-[#666666]">{r.tracking_code}</div>
              </div>
            ),
          },
          { key: "customer_name", label: "Müştəri" },
          {
            key: "origin",
            label: "Marşrut",
            render: (r) => (
              <span className="font-medium">
                {r.origin} → {r.destination}
              </span>
            ),
          },
          {
            key: "mode",
            label: "Növ / MBL",
            render: (r) => (
              <div>
                <span className="uppercase text-[11px] font-semibold">{r.mode}</span>
                {r.master_ref && <div className="text-[10px] text-[#666666]">{r.master_ref}</div>}
              </div>
            ),
          },
          {
            key: "volume_cbm",
            label: "CBM Doluluq",
            render: (r) => (
              <div className="w-24">
                <div className="flex justify-between text-[10.5px]">
                  <span>{r.volume_cbm} m³</span>
                  <b>{r.load_factor_pct}%</b>
                </div>
                <div className="h-1.5 bg-[#E6E6E6] rounded-full overflow-hidden mt-0.5">
                  <div className="h-full bg-[#1E1E1E]" style={{ width: `${r.load_factor_pct}%` }} />
                </div>
              </div>
            ),
          },
          { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
          { key: "eta", label: "ETA" },
          {
            key: "last_free_day",
            label: "Last Free Day",
            render: (r) =>
              r.last_free_day ? (
                <span className="px-2 py-0.5 rounded bg-[#FFF1D6] text-[#8A4B08] text-[11px] font-medium">
                  {r.last_free_day}
                </span>
              ) : (
                "—"
              ),
          },
          { key: "pod_status", label: "POD", render: (r) => <StatusBadge value={r.pod_status} /> },
          {
            key: "sell_price",
            label: "Satış / Marja",
            render: (r) => (
              <div>
                <div className="font-semibold">{r.sell_price} {r.currency}</div>
                <div className={`text-[10.5px] ${r.margin_percent < 12 ? "text-red-600 font-semibold" : "text-[#14532D]"}`}>
                  Marja: {r.margin_percent}%
                </div>
              </div>
            ),
          },
        ]}
        renderRowActions={(r) => (
          <div className="inline-flex items-center gap-1.5">
            {r.pod_status !== "signed" && (
              <button
                onClick={() => simulateMobileEpod(r)}
                className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                title="Mobil tətbiq ePOD simulyasiyası → Avtomatik Faktura"
              >
                <CheckCircle2 className="w-3 h-3" /> ePOD
              </button>
            )}
            <a
              href={`/track/${r.tracking_code}`}
              target="_blank"
              rel="noreferrer"
              className="uyol-btn-secondary p-1.5 inline-flex items-center"
              title="İctimai İzləmə Linki"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      />

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/v1/tms/shipments", { method: "POST", body: JSON.stringify(form) });
              setShowCreate(false);
              onNotify("Yeni daşıma yaradıldı və Maliyyə modulunda Job P&L avtomatik açıldı.");
              load();
            }}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Yeni Daşıma Sifarişi (TMS)</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3">
              <input value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} placeholder="Müştəri şirkət" className="uyol-input w-full px-3 py-2 text-[12.5px]" required />
              <div className="grid grid-cols-2 gap-2.5">
                <input value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })} placeholder="Çıxış" className="uyol-input px-3 py-2 text-[12.5px]" required />
                <input value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="Təyinat" className="uyol-input px-3 py-2 text-[12.5px]" required />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className="uyol-input px-3 py-2 text-[12px]">
                  <option value="road">Quru (TIR)</option><option value="sea_fcl">Dəniz FCL</option><option value="sea_lcl">Dəniz LCL</option><option value="air">Hava</option><option value="rail">Dəmir yolu</option>
                </select>
                <input type="number" value={form.weight_kg} onChange={(e) => setForm({ ...form, weight_kg: Number(e.target.value) })} placeholder="Çəki (kq)" className="uyol-input px-3 py-2 text-[12px]" />
                <input type="number" value={form.volume_cbm} onChange={(e) => setForm({ ...form, volume_cbm: Number(e.target.value) })} placeholder="CBM" className="uyol-input px-3 py-2 text-[12px]" />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <input type="number" value={form.buy_cost} onChange={(e) => setForm({ ...form, buy_cost: Number(e.target.value) })} placeholder="Alış" className="uyol-input px-3 py-2 text-[12px]" />
                <input type="number" value={form.sell_price} onChange={(e) => setForm({ ...form, sell_price: Number(e.target.value) })} placeholder="Satış" className="uyol-input px-3 py-2 text-[12px]" />
                <input value={form.container_or_plate} onChange={(e) => setForm({ ...form, container_or_plate: e.target.value })} placeholder="Nömrə / Konteyner" className="uyol-input px-3 py-2 text-[12px]" />
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">Təsdiqləyin</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

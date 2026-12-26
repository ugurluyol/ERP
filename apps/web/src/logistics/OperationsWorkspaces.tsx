"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, Layers, Plus, Trash2, Truck, Warehouse, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";
import { DynamicTargetInputs, useTargetFormDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";
import { CurrencyMeta, CurrencySelect, currencySymbol } from "@/components/CurrencySelect";
import { ErpLinkButton, useErpNav } from "@/erp/ErpNavigationContext";

const EXPENSE_CATEGORIES = [
  "Yol rüsumu (Toll)",
  "Sərhəd / DOZVOL",
  "Əlavə yanacaq",
  "Yükləmə-boşaltma / Forklift",
  "Boşdayanma / Deadline",
  "Parkinq / Eskort",
  "Yol təmiri",
  "Liman / Terminal",
  "Digər",
];

export function GlobalExpensesWorkspace({
  currencies,
  baseCurrency,
  onNotify,
}: {
  currencies: CurrencyMeta[];
  baseCurrency: string;
  onNotify: (msg: string) => void;
}) {
  const [expenses, setExpenses] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const expDynamic = useTargetFormDynamicColumns("logistics", "logistics_expense_create");
  const [form, setForm] = useState({
    shipment_id: "",
    category: EXPENSE_CATEGORIES[0],
    reason: "",
    amount: "",
    currency: baseCurrency || "AZN",
    billable_to_customer: false,
    expense_date: new Date().toISOString().slice(0, 10),
  });

  const load = async () => {
    const [ex, sh] = await Promise.all([
      apiFetch<any[]>("/api/v1/logistics/expenses"),
      apiFetch<any[]>("/api/v1/logistics/shipments"),
    ]);
    setExpenses(ex);
    setShipments(sh);
  };

  useEffect(() => {
    load();
  }, [baseCurrency]);

  const totalBase = expenses.reduce((s, e) => s + Number(e.amount_base || 0), 0);
  const billableBase = expenses.filter((e) => e.billable_to_customer).reduce((s, e) => s + Number(e.amount_base || 0), 0);
  const { navigateTo, canNavigateTo } = useErpNav();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="uyol-card p-4 bg-[#1E1E1E] text-[#F2F2F2] flex flex-col justify-between gap-2">
          <div>
            <div className="text-[11px] text-[#B8B8B8]">Cəmi Əlavə Xərclər ({expenses.length} sətir)</div>
            <div className="text-[24px] font-semibold text-[#DDF32C] mt-1">
              {totalBase.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currencySymbol(baseCurrency)}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <ErpLinkButton
              target={{ area: "tables", tab: "expenses" }}
              className="px-2.5 py-1 rounded-[8px] bg-white/10 hover:bg-white/20 text-[11px] text-[#F2F2F2] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Xərclər cədvəli</span>
              <ArrowRight className="w-3 h-3" />
            </ErpLinkButton>
            <ErpLinkButton
              target={{ area: "work", tab: "fin_trips" }}
              className="px-2.5 py-1 rounded-[8px] bg-[#DDF32C] text-[#1E1E1E] font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Reys P&amp;L</span>
              <ArrowRight className="w-3 h-3" />
            </ErpLinkButton>
          </div>
        </div>
        <div className="uyol-card p-4 flex flex-col justify-between gap-2">
          <div>
            <div className="text-[11px] text-[#3A3A3A]">Müştəriyə Əks Olunan (Billable)</div>
            <div className="text-[22px] font-semibold text-[#14532D] mt-1">
              {billableBase.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currencySymbol(baseCurrency)}
            </div>
          </div>
          <div>
            <ErpLinkButton
              target={{ area: "work", tab: "fin_invoices" }}
              className="text-[11.5px] font-semibold text-[#1E1E1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Faktura &amp; e-Qaimə yaz</span>
              <ArrowRight className="w-3 h-3" />
            </ErpLinkButton>
          </div>
        </div>
        <div className="uyol-card p-4 flex flex-col justify-between gap-2">
          <div>
            <div className="text-[11px] text-[#3A3A3A]">Şirkətin Daxili Xərcləri</div>
            <div className="text-[22px] font-semibold text-[#1E1E1E] mt-1">
              {(totalBase - billableBase).toLocaleString(undefined, { maximumFractionDigits: 2 })} {currencySymbol(baseCurrency)}
            </div>
          </div>
          <div>
            <ErpLinkButton
              target={{ area: "work", tab: "road_trips" }}
              className="text-[11.5px] font-semibold text-[#1E1E1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Reyslərə keç</span>
              <ArrowRight className="w-3 h-3" />
            </ErpLinkButton>
          </div>
        </div>
      </div>

      <DynamicDataTable
        entityType="logistics_expenses"
        title="Daşıma Əlavə Xərcləri Reyestri"
        subtitle="Nə üçün və nə qədər ödənildiyi, valyuta seçimi və canlı məzənnə ilə əsas valyutada cəmi"
        data={expenses}
        exportPath="/api/v1/logistics/expenses/export"
        customFieldPatchPrefix="/api/v1/logistics/expenses"
        onRefresh={load}
        onAddClick={() => {
          setForm((p) => ({ ...p, shipment_id: shipments[0]?.id || "", currency: baseCurrency || "AZN" }));
          setShowAdd(true);
        }}
        addButtonLabel="Yeni əlavə xərc"
        builtinColumns={[
          {
            key: "shipment_code",
            label: "Daşıma №",
            render: (r) =>
              canNavigateTo({ area: "work", tab: "road_trips" }) ? (
                <button
                  type="button"
                  onClick={() => navigateTo({ area: "work", tab: "road_trips" })}
                  className="font-semibold text-[#1E1E1E] hover:underline cursor-pointer"
                  title="Reyslər səhifəsinə keç"
                >
                  {r.shipment_code}
                </button>
              ) : (
                <span className="font-semibold">{r.shipment_code}</span>
              ),
          },
          { key: "vehicle_plate", label: "Nəqliyyat" },
          { key: "category", label: "Kateqoriya", render: (r) => <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[11px] font-medium">{r.category}</span> },
          { key: "reason", label: "Nə üçün ödənilib" },
          { key: "amount", label: "Ödənilən Məbləğ", render: (r) => <span className="font-semibold">{r.amount.toLocaleString()} {currencySymbol(r.currency)} ({r.currency})</span> },
          { key: "amount_base", label: `Əsas Valyuta (${baseCurrency})`, render: (r) => <span className="font-semibold text-[#1E1E1E]">{r.amount_base.toLocaleString()} {currencySymbol(r.base_currency)}</span> },
          {
            key: "billable_to_customer",
            label: "Müştəriyə",
            render: (r) =>
              r.billable_to_customer ? (
                <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-semibold">Bəli</span>
              ) : (
                <span className="text-[11px] text-[#666666]">Daxili</span>
              ),
          },
          { key: "expense_date", label: "Tarix" },
        ]}
        renderRowActions={(r) => (
          <button
            onClick={async () => {
              await apiFetch(`/api/v1/logistics/expenses/${r.id}`, { method: "DELETE" });
              onNotify("Əlavə xərc silindi.");
              load();
            }}
            className="p-1.5 rounded hover:bg-red-50 text-red-600 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      />

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!form.shipment_id) return;
              const reqErr = expDynamic.validateRequired();
              if (reqErr) {
                onNotify(`Xəta: ${reqErr}`);
                return;
              }
              const created = await apiFetch<any>(`/api/v1/logistics/shipments/${form.shipment_id}/expenses`, {
                method: "POST",
                body: JSON.stringify({ ...form, amount: Number(form.amount) }),
              });
              if (created?.id) {
                await expDynamic.saveForRow(String(created.id));
              }
              expDynamic.reset();
              setShowAdd(false);
              onNotify("Yeni əlavə xərc əlavə edildi.");
              load();
            }}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Yeni Əlavə Xərc</h4>
              <button type="button" onClick={() => setShowAdd(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <select value={form.shipment_id} onChange={(e) => setForm({ ...form, shipment_id: e.target.value })} className="uyol-input w-full px-3 py-2" required>
                <option value="">Daşıma seçin...</option>
                {shipments.map((s) => (
                  <option key={s.id} value={s.id}>{s.shipment_code} — {s.customer_name} ({s.origin} → {s.destination})</option>
                ))}
              </select>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="uyol-input w-full px-3 py-2">
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Nə üçün ödənilib?" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2.5">
                <input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="Məbləğ" className="uyol-input px-3 py-2" required />
                <CurrencySelect value={form.currency} onChange={(c) => setForm({ ...form, currency: c })} currencies={currencies} className="w-full" />
              </div>
              <label className="inline-flex items-center gap-2 text-[12px]">
                <input type="checkbox" checked={form.billable_to_customer} onChange={(e) => setForm({ ...form, billable_to_customer: e.target.checked })} />
                <span>Müştəriyə əks etdirilsin (Billable)</span>
              </label>
              <DynamicTargetInputs controller={expDynamic} />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">Təsdiqləyin</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function ConsolidationAndDispatchWorkspace() {
  const [consolidations, setConsolidations] = useState<any[]>([]);
  const [dispatch, setDispatch] = useState<{ available_vehicles: any[]; active_dispatches: any[] }>({
    available_vehicles: [],
    active_dispatches: [],
  });

  useEffect(() => {
    Promise.all([
      apiFetch<{ consolidations: any[] }>("/api/v1/logistics/consolidations"),
      apiFetch<any>("/api/v1/logistics/dispatch-board"),
    ]).then(([c, d]) => {
      setConsolidations(c.consolidations || []);
      setDispatch(d);
    });
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-[16px] font-semibold text-[#333333] inline-flex items-center gap-2">
            <Layers className="w-4 h-4" /> Yük Birləşdirmə (Konsolidasiya &amp; Həcm Planlaması)
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <ErpLinkButton target={{ area: "work", tab: "log_wms" }}>
              <span>Anbar (WMS)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </ErpLinkButton>
            <ErpLinkButton
              target={{ area: "work", tab: "road_new" }}
              className="uyol-btn-primary px-3 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yeni Reys</span>
            </ErpLinkButton>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {consolidations.map((g) => (
            <div key={g.group_code} className="uyol-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-[#666666]">{g.mode.toUpperCase()} · {g.vehicle_plate}</div>
                  <div className="text-[15px] font-semibold text-[#1E1E1E]">{g.group_code}</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[12px] font-semibold">
                  {g.occupancy_pct}% dolu
                </span>
              </div>
              <div className="h-2 bg-[#E6E6E6] rounded-full overflow-hidden">
                <div className="h-full bg-[#1E1E1E]" style={{ width: `${g.occupancy_pct}%` }} />
              </div>
              <div className="text-[11.5px] text-[#3A3A3A]">
                {g.used_cbm} / {g.capacity_cbm} m³ · {(g.total_weight_kg / 1000).toFixed(1)} ton
              </div>
              <div className="space-y-1.5 pt-2 border-t border-[#E6E6E6]">
                {g.shipments.map((s: any) => (
                  <div key={s.shipment_code} className="text-[11.5px] flex justify-between bg-[#F2F2F7] px-2.5 py-1.5 rounded-[8px]">
                    <span><b>{s.shipment_code}</b> · {s.customer_name}</span>
                    <span>{s.volume_cbm} m³</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 uyol-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[14px] font-semibold text-[#1E1E1E] inline-flex items-center gap-2">
              <Truck className="w-4 h-4" /> Boş və Hazır Nəqliyyat Vasitələri ({dispatch.available_vehicles.length})
            </h4>
            <ErpLinkButton
              target={{ area: "work", tab: "road_fleet" }}
              className="text-[11.5px] font-semibold text-[#1E1E1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Avtopark</span>
              <ArrowRight className="w-3 h-3" />
            </ErpLinkButton>
          </div>
          {dispatch.available_vehicles.map((v) => (
            <div key={v.id} className="p-3 rounded-[10px] bg-[#F2F2F7] flex items-center justify-between text-[12px]">
              <div>
                <div className="font-semibold text-[#1E1E1E]">{v.plate_number} — {v.brand_model}</div>
                <div className="text-[11px] text-[#3A3A3A]">{v.driver} · {v.phone}</div>
                <div className="text-[10.5px] text-[#666666]">{v.location}</div>
              </div>
              <span className="px-2.5 py-1 rounded bg-[#DDF32C] text-[#1E1E1E] font-semibold text-[11px]">
                {v.max_volume_cbm} m³
              </span>
            </div>
          ))}
        </div>

        <div className="xl:col-span-7 uyol-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[14px] font-semibold text-[#1E1E1E]">Aktiv Dispetçer Axını</h4>
            <div className="flex items-center gap-2">
              <ErpLinkButton
                target={{ area: "work", tab: "road_trips" }}
                className="text-[11.5px] font-semibold text-[#1E1E1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Reyslər</span>
                <ArrowRight className="w-3 h-3" />
              </ErpLinkButton>
              <ErpLinkButton
                target={{ area: "work", tab: "customer_tracking" }}
                className="text-[11.5px] font-semibold text-[#1E1E1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Yük İzləmə</span>
                <ArrowRight className="w-3 h-3" />
              </ErpLinkButton>
            </div>
          </div>
          <div className="space-y-2">
            {dispatch.active_dispatches.map((d) => (
              <div key={d.id} className="p-3 rounded-[10px] border border-[#E6E6E6] bg-white flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div>
                  <div className="font-semibold text-[#1E1E1E]">{d.shipment_code} · {d.route}</div>
                  <div className="text-[11px] text-[#3A3A3A]">{d.vehicle_plate} · {d.driver_display} · {d.dispatch_stage}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#666666]">ETA: {d.eta}</span>
                  <StatusBadge value={d.status} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function WmsAndRatesWorkspace({
  mode,
  currencies,
  baseCurrency,
  onNotify,
}: {
  mode: "wms" | "rates";
  currencies: CurrencyMeta[];
  baseCurrency: string;
  onNotify: (msg: string) => void;
}) {
  const [wms, setWms] = useState<any[]>([]);
  const [zones, setZones] = useState<any[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [showAddRate, setShowAddRate] = useState(false);
  const [rForm, setRForm] = useState({ carrier_name: "", mode: "road", origin: "İstanbul, TR", destination: "Bakı, AZ", equipment: "TIR 90m³", buy_rate: 2400, surcharges: 150, currency: "USD", transit_days: 4 });

  const load = async () => {
    if (mode === "wms") {
      const [items, z] = await Promise.all([
        apiFetch<any[]>("/api/v1/logistics/wms/items"),
        apiFetch<{ zones: any[] }>("/api/v1/logistics/wms/zones"),
      ]);
      setWms(items);
      setZones(z.zones || []);
    } else {
      setRates(await apiFetch<any[]>("/api/v1/logistics/rates"));
    }
  };

  useEffect(() => {
    load();
  }, [mode, baseCurrency]);

  if (mode === "wms") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-semibold text-[#333333]">Anbar Zonaları &amp; Doluluq</div>
          <div className="flex flex-wrap items-center gap-2">
            <ErpLinkButton target={{ area: "tables", tab: "wms" }}>
              <span>Anbar Cədvəli</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </ErpLinkButton>
            <ErpLinkButton target={{ area: "work", tab: "log_consolidation" }}>
              <span>Yük Birləşdirmə</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </ErpLinkButton>
            <ErpLinkButton target={{ area: "tables", tab: "documents_vault" }}>
              <span>Sənədlər</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </ErpLinkButton>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {zones.map((z) => (
            <div key={z.zone} className="uyol-card p-4">
              <div className="flex justify-between text-[13px] font-semibold">
                <span className="inline-flex items-center gap-1.5"><Warehouse className="w-4 h-4" /> {z.zone}</span>
                <span>{z.occupancy_pct}%</span>
              </div>
              <div className="h-2 bg-[#E6E6E6] rounded-full overflow-hidden mt-2">
                <div className="h-full bg-[#1E1E1E]" style={{ width: `${z.occupancy_pct}%` }} />
              </div>
              <div className="text-[11px] text-[#3A3A3A] mt-1.5">{z.used_cbm} / {z.capacity_cbm} m³ · {z.items} partiya</div>
            </div>
          ))}
        </div>
        <DynamicDataTable
          entityType="logistics_wms"
          title="Anbar İdarəetməsi (WMS — Zona, Rəf, FEFO, Cross-Dock)"
          data={wms}
          exportPath="/api/v1/logistics/wms/items/export"
          templatePath="/api/v1/logistics/wms/items/template"
          importPath="/api/v1/logistics/wms/items/import"
          customFieldPatchPrefix="/api/v1/logistics/wms/items"
          onRefresh={load}
          builtinColumns={[
            { key: "sku_code", label: "SKU", render: (r) => <span className="font-semibold">{r.sku_code}</span> },
            { key: "item_name", label: "Məhsul" },
            { key: "customer_name", label: "Müştəri" },
            { key: "zone", label: "Zona / Rəf", render: (r) => `${r.zone} · ${r.bin_location}` },
            { key: "quantity", label: "Say", render: (r) => `${r.quantity} ${r.unit}` },
            { key: "volume_cbm", label: "CBM" },
            { key: "expiry_date", label: "FEFO", render: (r) => r.expiry_date || "—" },
            { key: "total_storage_fee", label: "Saxlama Haqqı", render: (r) => <span className="font-semibold">{r.total_storage_fee} {currencySymbol(r.storage_currency)} (≈ {r.total_storage_base} {currencySymbol(r.base_currency)})</span> },
            { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
          ]}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[13px] font-semibold text-[#333333]">Daşıyıcı Tarifləri &amp; Marşrutlar</div>
        <div className="flex flex-wrap items-center gap-2">
          <ErpLinkButton target={{ area: "tables", tab: "routes" }}>
            <span>Marşrutlar &amp; Tariflər Cədvəli</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </ErpLinkButton>
          <ErpLinkButton target={{ area: "work", tab: "road_refs" }}>
            <span>Logistika Soraqçaları</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </ErpLinkButton>
          <ErpLinkButton
            target={{ area: "work", tab: "road_new" }}
            className="uyol-btn-primary px-3 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yeni Reys</span>
          </ErpLinkButton>
        </div>
      </div>
      <DynamicDataTable
        entityType="logistics_rates"
        title="Daşıyıcı Tərəfdaşlar və Alış Tarifləri Bazası"
        subtitle="Multi-valyuta alış qiymətləri canlı məzənnə ilə avtomatik şirkət valyutasına çevrilir"
        data={rates}
        exportPath="/api/v1/logistics/rates/export"
        templatePath="/api/v1/logistics/rates/template"
        importPath="/api/v1/logistics/rates/import"
        customFieldPatchPrefix="/api/v1/logistics/rates"
        onRefresh={load}
        onAddClick={() => setShowAddRate(true)}
        addButtonLabel="Yeni tarif əlavə edin"
        builtinColumns={[
          { key: "rate_code", label: "Kod", render: (r) => <span className="font-semibold">{r.rate_code}</span> },
          { key: "carrier_name", label: "Daşıyıcı" },
          { key: "mode", label: "Növ" },
          { key: "origin", label: "Marşrut", render: (r) => `${r.origin} → ${r.destination}` },
          { key: "equipment", label: "Avadanlıq" },
          { key: "buy_rate", label: "Alış", render: (r) => `${r.buy_rate} ${currencySymbol(r.currency)}` },
          { key: "surcharges", label: "Əlavə", render: (r) => `+${r.surcharges} ${currencySymbol(r.currency)}` },
          { key: "total_base", label: `Cəmi (${baseCurrency})`, render: (r) => <span className="font-semibold">{r.total_base.toLocaleString()} {currencySymbol(r.base_currency)}</span> },
          { key: "transit_days", label: "Tranzit", render: (r) => `${r.transit_days} gün` },
        ]}
      />

      {showAddRate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/v1/logistics/rates", { method: "POST", body: JSON.stringify(rForm) });
              setShowAddRate(false);
              onNotify("Yeni daşıyıcı tarifi əlavə edildi.");
              load();
            }}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Yeni Daşıyıcı Tarifi</h4>
              <button type="button" onClick={() => setShowAddRate(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <input value={rForm.carrier_name} onChange={(e) => setRForm({ ...rForm, carrier_name: e.target.value })} placeholder="Daşıyıcı adı" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2.5">
                <input value={rForm.origin} onChange={(e) => setRForm({ ...rForm, origin: e.target.value })} placeholder="Çıxış" className="uyol-input px-3 py-2" />
                <input value={rForm.destination} onChange={(e) => setRForm({ ...rForm, destination: e.target.value })} placeholder="Təyinat" className="uyol-input px-3 py-2" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="number" value={rForm.buy_rate} onChange={(e) => setRForm({ ...rForm, buy_rate: Number(e.target.value) })} placeholder="Alış" className="uyol-input px-2.5 py-2" />
                <input type="number" value={rForm.surcharges} onChange={(e) => setRForm({ ...rForm, surcharges: Number(e.target.value) })} placeholder="Əlavə" className="uyol-input px-2.5 py-2" />
                <CurrencySelect value={rForm.currency} onChange={(c) => setRForm({ ...rForm, currency: c })} currencies={currencies} />
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">Təsdiqləyin</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

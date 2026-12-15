"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Clock, Edit3, Plus, Receipt, Trash2, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";
import { CurrencyMeta, CurrencySelect, currencySymbol } from "@/components/CurrencySelect";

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

export function ShipmentsWorkspace({
  currencies,
  settings,
  onNotify,
}: {
  currencies: CurrencyMeta[];
  settings: any;
  onNotify: (msg: string) => void;
}) {
  const [shipments, setShipments] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [modeFilter, setModeFilter] = useState("all");

  // Create Modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<any>({
    customer_name: "",
    mode: "road",
    hierarchy_type: "direct",
    master_ref: "",
    origin: "İstanbul, TR",
    destination: "Bakı, AZ",
    cargo_description: "",
    weight_kg: 15000,
    volume_cbm: 60,
    vehicle_id: "",
    freight_price: 3200,
    freight_currency: "USD",
    daily_delay_fee: settings?.default_daily_delay_fee ?? 150,
    delay_fee_currency: settings?.default_delay_fee_currency ?? "USD",
    loading_arrived_at: "",
    loading_deadline: "",
    unloading_deadline: "",
    status: "planned",
    eta: "2026-12-22",
  });

  // Edit Shipment & Multi-Expenses Drawer
  const [editing, setEditing] = useState<any | null>(null);
  const [editTab, setEditTab] = useState<"details" | "expenses">("details");
  const [editForm, setEditForm] = useState<any>({});

  // New Expense Form inside Edit Modal
  const [newExp, setNewExp] = useState({
    category: EXPENSE_CATEGORIES[0],
    reason: "",
    amount: "",
    currency: settings?.base_currency || "AZN",
    billable_to_customer: false,
    expense_date: new Date().toISOString().slice(0, 10),
  });

  const load = async () => {
    const [shps, vehs] = await Promise.all([
      apiFetch<any[]>("/api/v1/logistics/shipments"),
      apiFetch<any[]>("/api/v1/logistics/vehicles"),
    ]);
    setShipments(shps);
    setVehicles(vehs);
    if (editing) {
      const fresh = shps.find((x) => x.id === editing.id);
      if (fresh) {
        setEditing(fresh);
        setEditForm(fresh);
      }
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openEditor = (row: any, initialTab: "details" | "expenses" = "details") => {
    setEditing(row);
    setEditForm({ ...row });
    setEditTab(initialTab);
    setNewExp((p) => ({ ...p, currency: settings?.base_currency || "AZN" }));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const updated = await apiFetch(`/api/v1/logistics/shipments/${editing.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        customer_name: editForm.customer_name,
        origin: editForm.origin,
        destination: editForm.destination,
        vehicle_id: editForm.vehicle_id || undefined,
        weight_kg: Number(editForm.weight_kg),
        volume_cbm: Number(editForm.volume_cbm),
        freight_price: Number(editForm.freight_price),
        freight_currency: editForm.freight_currency,
        daily_delay_fee: Number(editForm.daily_delay_fee),
        delay_fee_currency: editForm.delay_fee_currency,
        loading_arrived_at: editForm.loading_arrived_at,
        loading_deadline: editForm.loading_deadline,
        loading_completed_at: editForm.loading_completed_at,
        unloading_arrived_at: editForm.unloading_arrived_at,
        unloading_deadline: editForm.unloading_deadline,
        unloading_completed_at: editForm.unloading_completed_at,
        status: editForm.status,
        dispatch_stage: editForm.dispatch_stage,
        eta: editForm.eta,
      }),
    });
    setEditing(updated);
    setEditForm(updated);
    onNotify(`${updated.shipment_code} yeniləndi (Deadline və gecikmə ödənişi avtomatik hesablandı).`);
    load();
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !newExp.reason.trim() || !Number(newExp.amount)) return;
    const updated = await apiFetch(`/api/v1/logistics/shipments/${editing.id}/expenses`, {
      method: "POST",
      body: JSON.stringify({
        ...newExp,
        amount: Number(newExp.amount),
      }),
    });
    setEditing(updated);
    setEditForm(updated);
    setNewExp({
      category: EXPENSE_CATEGORIES[0],
      reason: "",
      amount: "",
      currency: settings?.base_currency || "AZN",
      billable_to_customer: false,
      expense_date: new Date().toISOString().slice(0, 10),
    });
    onNotify(`Əlavə xərc əlavə edildi — Cəmi əlavə xərc: ${updated.total_expenses_base} ${updated.base_currency}`);
    load();
  };

  const handleDeleteExpense = async (expenseId: string) => {
    await apiFetch(`/api/v1/logistics/expenses/${expenseId}`, { method: "DELETE" });
    onNotify("Əlavə xərc silindi.");
    await load();
  };

  const filtered = modeFilter === "all" ? shipments : shipments.filter((s) => s.mode === modeFilter);

  return (
    <div className="space-y-4">
      {/* Mode Filter Chips */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "all", label: `Hamısı (${shipments.length})` },
          { id: "road", label: "Quru (TIR)" },
          { id: "sea_fcl", label: "Dəniz FCL" },
          { id: "sea_lcl", label: "Dəniz LCL" },
          { id: "air", label: "Hava" },
          { id: "rail", label: "Dəmir yolu" },
          { id: "parcel", label: "U-Send Bağlama" },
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
        entityType="logistics_shipments"
        title="Daşımalar, Yükləmə/Boşaltma Deadline və Toplam Əlavə Xərclər"
        subtitle="Hər daşımada deadline gecikmə cəriməsi avtomatik hesablanır; redaktə edərək istədiyiniz qədər əlavə xərc daxil edə bilərsiniz"
        data={filtered}
        exportPath="/api/v1/logistics/shipments/export"
        templatePath="/api/v1/logistics/shipments/template"
        importPath="/api/v1/logistics/shipments/import"
        customFieldPatchPrefix="/api/v1/logistics/shipments"
        onRefresh={load}
        onAddClick={() => {
          setCreateForm((p: any) => ({
            ...p,
            daily_delay_fee: settings?.default_daily_delay_fee ?? 150,
            delay_fee_currency: settings?.default_delay_fee_currency ?? "USD",
          }));
          setShowCreate(true);
        }}
        addButtonLabel="Yeni daşıma yaradın"
        builtinColumns={[
          {
            key: "shipment_code",
            label: "Daşıma №",
            render: (r) => (
              <div>
                <div className="font-semibold text-[#1E1E1E]">{r.shipment_code}</div>
                <div className="text-[10.5px] text-[#666666]">{r.mode.toUpperCase()} {r.master_ref ? `· ${r.master_ref}` : ""}</div>
              </div>
            ),
          },
          { key: "customer_name", label: "Müştəri" },
          {
            key: "origin",
            label: "Marşrut",
            render: (r) => <span className="font-medium">{r.origin} → {r.destination}</span>,
          },
          {
            key: "vehicle_plate",
            label: "Nəqliyyat / Sürücü",
            render: (r) => (
              <div>
                <div className="font-medium">{r.vehicle_plate || "Təyin edilməyib"}</div>
                <div className="text-[10.5px] text-[#666666] max-w-[160px] truncate">{r.driver_display || r.carrier_name}</div>
              </div>
            ),
          },
          {
            key: "freight_price",
            label: "Daşıma Qiyməti",
            render: (r) => (
              <div>
                <div className="font-semibold">{r.freight_price.toLocaleString()} {currencySymbol(r.freight_currency)}</div>
                <div className="text-[10px] text-[#666666]">≈ {r.freight_price_base.toLocaleString()} {currencySymbol(r.base_currency)}</div>
              </div>
            ),
          },
          {
            key: "total_delay_fee",
            label: "Deadline / Gecikmə",
            render: (r) => (
              <div>
                {r.total_delay_days > 0 ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[11px] font-semibold">
                    <AlertTriangle className="w-3 h-3" /> +{r.total_delay_days} gün · {r.total_delay_fee} {currencySymbol(r.delay_fee_currency)}
                  </span>
                ) : (
                  <span className="text-[11px] text-[#14532D] font-medium">
                    Vaxtında ({r.unloading_deadline || r.loading_deadline || "—"})
                  </span>
                )}
                <div className="text-[10px] text-[#666666] mt-0.5">
                  Tarif: {r.daily_delay_fee} {currencySymbol(r.delay_fee_currency)}/gün
                </div>
              </div>
            ),
          },
          {
            key: "total_expenses_base",
            label: "Cəmi Əlavə Xərc",
            render: (r) => (
              <button
                type="button"
                onClick={() => openEditor(r, "expenses")}
                className="text-left px-2.5 py-1 rounded-[8px] bg-[#F2F2F7] hover:bg-[#DDF32C] transition-colors cursor-pointer"
                title="Əlavə xərclərə baxın və yeni xərc əlavə edin"
              >
                <div className="font-semibold text-[12px] text-[#1E1E1E]">
                  {r.total_expenses_base.toLocaleString()} {currencySymbol(r.base_currency)}
                </div>
                <div className="text-[10px] text-[#3A3A3A]">
                  {r.expenses_count} əlavə xərc (+ əlavə et)
                </div>
              </button>
            ),
          },
          { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
        ]}
        renderRowActions={(r) => (
          <div className="inline-flex items-center gap-1.5">
            <button
              onClick={() => openEditor(r, "details")}
              className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3 h-3" /> Redaktə
            </button>
            <button
              onClick={() => openEditor(r, "expenses")}
              className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Receipt className="w-3 h-3" /> Xərc +
            </button>
          </div>
        )}
      />

      {/* ===== CREATE NEW SHIPMENT MODAL ===== */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/v1/logistics/shipments", {
                method: "POST",
                body: JSON.stringify({
                  ...createForm,
                  weight_kg: Number(createForm.weight_kg),
                  volume_cbm: Number(createForm.volume_cbm),
                  freight_price: Number(createForm.freight_price),
                  daily_delay_fee: Number(createForm.daily_delay_fee),
                }),
              });
              setShowCreate(false);
              onNotify("Yeni daşıma yaradıldı.");
              load();
            }}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Yeni Daşıma Sifarişi</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3.5 text-[12.5px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Müştəri (Yük sahibi)</label>
                  <input value={createForm.customer_name} onChange={(e) => setCreateForm({ ...createForm, customer_name: e.target.value })} placeholder="Şirkət adı" className="uyol-input w-full px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Nəqliyyat Vasitəsi (TIR / Maşın)</label>
                  <select value={createForm.vehicle_id} onChange={(e) => setCreateForm({ ...createForm, vehicle_id: e.target.value })} className="uyol-input w-full px-3 py-2">
                    <option value="">Seçin (və ya kənar daşıyıcı)</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate_number} — {v.brand} {v.model} ({v.max_volume_cbm} m³ · {v.driver_full_name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input value={createForm.origin} onChange={(e) => setCreateForm({ ...createForm, origin: e.target.value })} placeholder="Çıxış nöqtəsi" className="uyol-input px-3 py-2" required />
                <input value={createForm.destination} onChange={(e) => setCreateForm({ ...createForm, destination: e.target.value })} placeholder="Təyinat nöqtəsi" className="uyol-input px-3 py-2" required />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Daşıma növü</label>
                  <select value={createForm.mode} onChange={(e) => setCreateForm({ ...createForm, mode: e.target.value })} className="uyol-input w-full px-2.5 py-2">
                    <option value="road">Quru (TIR)</option><option value="sea_fcl">Dəniz FCL</option><option value="sea_lcl">Dəniz LCL</option><option value="air">Hava</option><option value="rail">Dəmir yolu</option><option value="parcel">U-Send Bağlama</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Həcm (CBM)</label>
                  <input type="number" value={createForm.volume_cbm} onChange={(e) => setCreateForm({ ...createForm, volume_cbm: e.target.value })} className="uyol-input w-full px-2.5 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Daşıma Qiyməti</label>
                  <input type="number" value={createForm.freight_price} onChange={(e) => setCreateForm({ ...createForm, freight_price: e.target.value })} className="uyol-input w-full px-2.5 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Valyuta</label>
                  <CurrencySelect value={createForm.freight_currency} onChange={(c) => setCreateForm({ ...createForm, freight_currency: c })} currencies={currencies} className="w-full" />
                </div>
              </div>

              {/* Loading & Unloading Deadlines + Company Daily Penalty */}
              <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] border border-[#E6E6E6] space-y-2.5">
                <div className="text-[12px] font-semibold text-[#1E1E1E] inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4" /> Yükləmə / Boşaltma Deadline və Günlük Gecikmə Ödənişi
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Yükləmə Deadline</label>
                    <input type="date" value={createForm.loading_deadline} onChange={(e) => setCreateForm({ ...createForm, loading_deadline: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#E6E6E6]" />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Boşaltma Deadline</label>
                    <input type="date" value={createForm.unloading_deadline} onChange={(e) => setCreateForm({ ...createForm, unloading_deadline: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#E6E6E6]" />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Günlük gecikmə tarifi</label>
                    <input type="number" value={createForm.daily_delay_fee} onChange={(e) => setCreateForm({ ...createForm, daily_delay_fee: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#E6E6E6]" />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Cərimə valyutası</label>
                    <CurrencySelect value={createForm.delay_fee_currency} onChange={(c) => setCreateForm({ ...createForm, delay_fee_currency: c })} currencies={currencies} className="w-full bg-white border border-[#E6E6E6]" />
                  </div>
                </div>
              </div>

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Daşımanı təsdiqləyin
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===== EDIT SHIPMENT + MULTI-ITEM EXPENSES MODAL ===== */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div>
                <div className="text-[11px] text-[#DDF32C]">{editing.shipment_code} · {editing.customer_name}</div>
                <h4 className="text-[16px] font-semibold">{editing.origin} → {editing.destination}</h4>
              </div>
              <button onClick={() => setEditing(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            {/* Tabs */}
            <div className="px-5 py-3 bg-[#F2F2F7] border-b border-[#E6E6E6] flex items-center gap-2">
              <button
                onClick={() => setEditTab("details")}
                className={`px-4 py-1.5 text-[12px] cursor-pointer ${editTab === "details" ? "uyol-chip-active" : "uyol-chip"}`}
              >
                Daşıma &amp; Deadline Redaktəsi
              </button>
              <button
                onClick={() => setEditTab("expenses")}
                className={`px-4 py-1.5 text-[12px] cursor-pointer ${editTab === "expenses" ? "uyol-chip-active" : "uyol-chip"}`}
              >
                Əlavə Xərclər ({editing.expenses_count}) · Cəmi: {editing.total_expenses_base} {currencySymbol(editing.base_currency)}
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              {editTab === "details" && (
                <form onSubmit={handleSaveEdit} className="space-y-4 text-[12.5px]">
                  {/* Auto-Calculated Deadline Penalty Summary */}
                  <div className={`p-3.5 rounded-[10px] flex flex-wrap items-center justify-between gap-2 ${editing.total_delay_days > 0 ? "bg-red-50 border border-red-200 text-red-900" : "bg-[#F2F2F7] border border-[#E6E6E6]"}`}>
                    <div>
                      <div className="font-semibold">
                        {editing.total_delay_days > 0
                          ? `Deadline Gecikməsi: +${editing.total_delay_days} gün (Yükləmə: ${editing.loading_delay_days}g · Boşaltma: ${editing.unloading_delay_days}g)`
                          : "Yükləmə və Boşaltma vaxtındadır (0 gün gecikmə)"}
                      </div>
                      <div className="text-[11px] opacity-80">
                        Günlük tarif: {editForm.daily_delay_fee} {editForm.delay_fee_currency}/gün
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] opacity-75">Hesablanan Gecikmə Ödənişi</div>
                      <div className="text-[16px] font-semibold">
                        {editing.total_delay_fee} {currencySymbol(editing.delay_fee_currency)} (≈ {editing.total_delay_fee_base} {currencySymbol(editing.base_currency)})
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#3A3A3A] mb-1">Status</label>
                      <select value={editForm.status || "planned"} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })} className="uyol-input w-full px-3 py-2">
                        <option value="planned">Planlanıb</option><option value="loading">Yükləmədə</option><option value="in_transit">Yoldadır</option><option value="unloading">Boşaltmada</option><option value="delayed">Gecikir</option><option value="delivered">Təhvil verilib</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#3A3A3A] mb-1">Daşıma Qiyməti</label>
                      <input type="number" value={editForm.freight_price ?? 0} onChange={(e) => setEditForm({ ...editForm, freight_price: e.target.value })} className="uyol-input w-full px-3 py-2" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#3A3A3A] mb-1">Valyuta</label>
                      <CurrencySelect value={editForm.freight_currency} onChange={(c) => setEditForm({ ...editForm, freight_currency: c })} currencies={currencies} className="w-full" />
                    </div>
                  </div>

                  {/* Loading Deadlines */}
                  <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] space-y-2">
                    <div className="font-semibold text-[12px]">Yükləmə Vaxtları və Deadline</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Tır yükləməyə çatdı</label>
                        <input type="date" value={editForm.loading_arrived_at || ""} onChange={(e) => setEditForm({ ...editForm, loading_arrived_at: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#E6E6E6]" />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-[#3A3A3A] mb-1 font-semibold">Yükləmə Deadline</label>
                        <input type="date" value={editForm.loading_deadline || ""} onChange={(e) => setEditForm({ ...editForm, loading_deadline: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#1E1E1E]" />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Yükləmə bitdi (boşdursa hələ gözləyir)</label>
                        <input type="date" value={editForm.loading_completed_at || ""} onChange={(e) => setEditForm({ ...editForm, loading_completed_at: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#E6E6E6]" />
                      </div>
                    </div>
                  </div>

                  {/* Unloading Deadlines */}
                  <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] space-y-2">
                    <div className="font-semibold text-[12px]">Boşaltma Vaxtları və Deadline</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Tır boşaltmaya çatdı</label>
                        <input type="date" value={editForm.unloading_arrived_at || ""} onChange={(e) => setEditForm({ ...editForm, unloading_arrived_at: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#E6E6E6]" />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-[#3A3A3A] mb-1 font-semibold">Boşaltma Deadline</label>
                        <input type="date" value={editForm.unloading_deadline || ""} onChange={(e) => setEditForm({ ...editForm, unloading_deadline: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#1E1E1E]" />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Boşaltma bitdi (boşdursa hələ gözləyir)</label>
                        <input type="date" value={editForm.unloading_completed_at || ""} onChange={(e) => setEditForm({ ...editForm, unloading_completed_at: e.target.value })} className="uyol-input w-full px-2.5 py-1.5 bg-white border border-[#E6E6E6]" />
                      </div>
                    </div>
                  </div>

                  {/* Daily Delay Fee + Currency */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#3A3A3A] mb-1">Günlük gecikmə ödənişi (hər gecikən gün üçün)</label>
                      <input type="number" value={editForm.daily_delay_fee ?? 150} onChange={(e) => setEditForm({ ...editForm, daily_delay_fee: e.target.value })} className="uyol-input w-full px-3 py-2" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#3A3A3A] mb-1">Gecikmə ödənişi valyutası</label>
                      <CurrencySelect value={editForm.delay_fee_currency} onChange={(c) => setEditForm({ ...editForm, delay_fee_currency: c })} currencies={currencies} className="w-full" />
                    </div>
                  </div>

                  <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                    Dəyişiklikləri yadda saxlayın
                  </button>
                </form>
              )}

              {editTab === "expenses" && (
                <div className="space-y-4">
                  {/* Totals Summary Banner */}
                  <div className="p-4 rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-[#B8B8B8]">Bu Daşıma Üzrə Cəmi Əlavə Xərclər ({editing.expenses_count} sətir)</div>
                      <div className="text-[22px] font-semibold text-[#DDF32C]">
                        {editing.total_expenses_base.toLocaleString()} {currencySymbol(editing.base_currency)} ({editing.base_currency})
                      </div>
                    </div>
                    <div className="text-right text-[12px]">
                      <div>Müştəriyə əks olunan: <b className="text-[#DDF32C]">{editing.billable_expenses_base} {currencySymbol(editing.base_currency)}</b></div>
                      <div>Daxili şirkət xərci: <b>{editing.internal_expenses_base} {currencySymbol(editing.base_currency)}</b></div>
                    </div>
                  </div>

                  {/* Add New Additional Expense Form (Can add unlimited items!) */}
                  <form onSubmit={handleAddExpense} className="p-4 rounded-[12px] bg-[#F2F2F7] border border-[#E6E6E6] space-y-3">
                    <div className="text-[13px] font-semibold text-[#1E1E1E]">+ Yeni Əlavə Xərc Daxil Edin</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select value={newExp.category} onChange={(e) => setNewExp({ ...newExp, category: e.target.value })} className="uyol-input px-3 py-2 text-[12px] bg-white border border-[#E6E6E6]">
                        {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <input type="date" value={newExp.expense_date} onChange={(e) => setNewExp({ ...newExp, expense_date: e.target.value })} className="uyol-input px-3 py-2 text-[12px] bg-white border border-[#E6E6E6]" />
                    </div>
                    <input
                      value={newExp.reason}
                      onChange={(e) => setNewExp({ ...newExp, reason: e.target.value })}
                      placeholder="Nə üçün ödənilib? (məs: Kapıkule sərhəd keçid rüsumu, təkər təmiri, forklift...)"
                      className="uyol-input w-full px-3 py-2 text-[12.5px] bg-white border border-[#E6E6E6]"
                      required
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                      <input
                        type="number"
                        step="0.01"
                        value={newExp.amount}
                        onChange={(e) => setNewExp({ ...newExp, amount: e.target.value })}
                        placeholder="Nə qədər ödənilib?"
                        className="uyol-input px-3 py-2 text-[12.5px] bg-white border border-[#E6E6E6]"
                        required
                      />
                      <CurrencySelect
                        value={newExp.currency}
                        onChange={(c) => setNewExp({ ...newExp, currency: c })}
                        currencies={currencies}
                        className="w-full bg-white border border-[#E6E6E6]"
                      />
                      <label className="inline-flex items-center gap-2 text-[12px] text-[#333333] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newExp.billable_to_customer}
                          onChange={(e) => setNewExp({ ...newExp, billable_to_customer: e.target.checked })}
                        />
                        <span>Müştəriyə əks etdir</span>
                      </label>
                    </div>
                    <button type="submit" className="uyol-btn-primary px-5 py-2 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer">
                      <Plus className="w-4 h-4" /> Əlavə xərci yadda saxlayın
                    </button>
                  </form>

                  {/* Existing Extra Expenses List */}
                  <div className="space-y-2">
                    <div className="text-[12px] font-semibold text-[#333333]">Qeyd Edilmiş Əlavə Xərclər</div>
                    {(editing.expenses || []).length === 0 ? (
                      <div className="p-4 text-center text-[12px] text-[#666666] bg-[#F2F2F7] rounded-[10px]">
                        Bu daşımada hələ əlavə xərc yoxdur. Yuxarıdan istədiyiniz qədər xərc əlavə edə bilərsiniz.
                      </div>
                    ) : (
                      (editing.expenses || []).map((ex: any) => (
                        <div key={ex.id} className="p-3 rounded-[10px] border border-[#E6E6E6] bg-white flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[10.5px] font-semibold">{ex.category}</span>
                              {ex.billable_to_customer && (
                                <span className="px-2 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-semibold">Müştəriyə əks olunur</span>
                              )}
                              <span className="text-[10.5px] text-[#666666]">{ex.expense_date}</span>
                            </div>
                            <div className="text-[13px] font-medium text-[#1E1E1E] mt-1">{ex.reason}</div>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <div className="text-[13.5px] font-semibold text-[#1E1E1E]">
                                {ex.amount.toLocaleString()} {currencySymbol(ex.currency)} ({ex.currency})
                              </div>
                              <div className="text-[10.5px] text-[#666666]">
                                ≈ {ex.amount_base.toLocaleString()} {currencySymbol(ex.base_currency)}
                              </div>
                            </div>
                            <button
                              onClick={() => handleDeleteExpense(ex.id)}
                              className="p-1.5 rounded hover:bg-red-50 text-red-600 cursor-pointer"
                              title="Silin"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

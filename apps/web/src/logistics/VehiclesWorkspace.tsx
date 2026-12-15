"use client";

import React, { useEffect, useState } from "react";
import { Edit3, Phone, Truck, User, Users, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";

const EMPTY_VEHICLE = {
  plate_number: "",
  vehicle_type: "TIR",
  brand: "",
  model: "",
  year: 2024,
  max_volume_cbm: 90,
  max_weight_kg: 22000,
  hr_driver_id: "",
  driver_first_name: "",
  driver_last_name: "",
  driver_phone: "",
  status: "available",
  current_location: "Bakı Əsas Park",
  next_service_date: "2027-03-01",
  insurance_expiry: "2027-08-01",
  permit_expiry: "2027-05-01",
};

export function VehiclesWorkspace({
  hrEnabled,
  onNotify,
}: {
  hrEnabled: boolean;
  onNotify: (msg: string) => void;
}) {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [hrDrivers, setHrDrivers] = useState<any[]>([]);
  const [localDrivers, setLocalDrivers] = useState<any[]>([]);
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ ...EMPTY_VEHICLE });

  const load = async () => {
    const [v, hr, loc] = await Promise.all([
      apiFetch<any[]>("/api/v1/logistics/vehicles"),
      apiFetch<{ drivers: any[] }>("/api/v1/logistics/vehicles/hr-drivers"),
      apiFetch<{ drivers: any[] }>("/api/v1/logistics/drivers"),
    ]);
    setVehicles(v);
    setHrDrivers(hr.drivers || []);
    setLocalDrivers(loc.drivers || []);
  };

  useEffect(() => {
    load();
  }, [hrEnabled]);

  const openCreate = () => {
    setForm({ ...EMPTY_VEHICLE });
    setEditingId(null);
    setModalMode("create");
  };

  const openEdit = (v: any) => {
    setForm({ ...v });
    setEditingId(v.id);
    setModalMode("edit");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      year: Number(form.year),
      max_volume_cbm: Number(form.max_volume_cbm),
      max_weight_kg: Number(form.max_weight_kg),
    };
    if (modalMode === "create") {
      await apiFetch("/api/v1/logistics/vehicles", { method: "POST", body: JSON.stringify(payload) });
      onNotify(`${form.plate_number} (${form.brand} ${form.model}) avtoparka əlavə edildi.`);
    } else if (editingId) {
      await apiFetch(`/api/v1/logistics/vehicles/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) });
      onNotify(`${form.plate_number} məlumatları yeniləndi.`);
    }
    setModalMode(null);
    load();
  };

  return (
    <div className="space-y-4">
      {/* HR Integration Mode Status Banner */}
      <div className="rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          {hrEnabled ? <Users className="w-5 h-5 text-[#DDF32C] mt-0.5" /> : <User className="w-5 h-5 text-[#DDF32C] mt-0.5" />}
          <div>
            <div className="text-[13.5px] font-semibold text-white">
              {hrEnabled
                ? "HR Servisi Aktivdir — Sürücülər HR bazasından seçilir"
                : "HR Servisi Alınmayıb (Müstəqil Rejim) — Sürücü Ad, Soyad və Mobil Nömrəsi birbaşa TIR kartında saxlanır"}
            </div>
            <div className="text-[11.5px] text-[#B8B8B8]">
              Bu rejimi «Tənzimləmələr» bölməsindən istənilən vaxt dəyişib yoxlaya bilərsiniz.
            </div>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11.5px] font-semibold">
          {vehicles.length} nəqliyyat vasitəsi
        </span>
      </div>

      <DynamicDataTable
        entityType="logistics_vehicles"
        title="Nəqliyyat Vasitələri (TIR və Yük Maşınları Parkı)"
        subtitle="Marka, model, daşıdığı yük həcmi (m³ / CBM), texniki baxış və sürücü məlumatları"
        data={vehicles}
        exportPath="/api/v1/logistics/vehicles/export"
        templatePath="/api/v1/logistics/vehicles/template"
        importPath="/api/v1/logistics/vehicles/import"
        customFieldPatchPrefix="/api/v1/logistics/vehicles"
        onRefresh={load}
        onAddClick={openCreate}
        addButtonLabel="Yeni tır / maşın əlavə edin"
        builtinColumns={[
          {
            key: "plate_number",
            label: "Dövlət Nömrəsi",
            render: (r) => (
              <div>
                <div className="font-semibold text-[#1E1E1E]">{r.plate_number}</div>
                <div className="text-[10.5px] text-[#666666]">{r.vehicle_type}</div>
              </div>
            ),
          },
          {
            key: "brand",
            label: "Marka & Model",
            render: (r) => (
              <div>
                <div className="font-semibold">{r.brand} {r.model}</div>
                <div className="text-[10.5px] text-[#666666]">{r.year} · {r.fuel_l_per_100km} L/100km</div>
              </div>
            ),
          },
          {
            key: "max_volume_cbm",
            label: "Yük Həcmi / Çəki",
            render: (r) => (
              <div>
                <span className="px-2 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] font-semibold text-[11.5px]">
                  {r.max_volume_cbm} m³ (CBM)
                </span>
                <div className="text-[10.5px] text-[#666666] mt-0.5">{(r.max_weight_kg / 1000).toFixed(1)} ton ({r.max_weight_kg.toLocaleString()} kq)</div>
              </div>
            ),
          },
          {
            key: "driver_full_name",
            label: "Sürücü (Ad Soyad)",
            render: (r) => <span className="font-medium">{r.driver_full_name}</span>,
          },
          {
            key: "driver_phone",
            label: "Mobil Nömrə",
            render: (r) => (
              <span className="inline-flex items-center gap-1 text-[12px]">
                <Phone className="w-3 h-3 text-[#666666]" /> {r.driver_phone || "—"}
              </span>
            ),
          },
          { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status === "available" ? "idle" : r.status === "on_trip" ? "en_route" : r.status} /> },
          { key: "next_service_date", label: "Texniki Baxış" },
          { key: "insurance_expiry", label: "Sığorta" },
          { key: "permit_expiry", label: "DOZVOL" },
        ]}
        renderRowActions={(r) => (
          <button onClick={() => openEdit(r)} className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
            <Edit3 className="w-3 h-3" /> Redaktə
          </button>
        )}
      />

      {modalMode && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div className="inline-flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#DDF32C]" />
                <h4 className="text-[15px] font-semibold">
                  {modalMode === "create" ? "Yeni Nəqliyyat Vasitəsi (TIR)" : `Redaktə: ${form.plate_number}`}
                </h4>
              </div>
              <button type="button" onClick={() => setModalMode(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 text-[12.5px]">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Dövlət Nömrəsi</label>
                  <input value={form.plate_number} onChange={(e) => setForm({ ...form, plate_number: e.target.value })} placeholder="məs: 90-UY-701" className="uyol-input w-full px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Nəqliyyat Növü</label>
                  <select value={form.vehicle_type} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })} className="uyol-input w-full px-3 py-2">
                    <option value="TIR">TIR (Tentli)</option>
                    <option value="Refrijerator">Refrijerator (Soyuducu)</option>
                    <option value="Konteyner daşıyan">Konteyner daşıyan</option>
                    <option value="Yük maşını">Yük maşını</option>
                    <option value="Furqon / Van">Furqon / Van</option>
                    <option value="Qoşqu">Qoşqu</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Marka</label>
                  <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Mercedes-Benz, Volvo..." className="uyol-input w-full px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Model</label>
                  <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Actros 1845, FH16..." className="uyol-input w-full px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Buraxılış ili</label>
                  <input type="number" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} className="uyol-input w-full px-3 py-2" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1 font-semibold">Daşıdığı Yük Həcmi (m³ / CBM)</label>
                  <input type="number" step="0.5" value={form.max_volume_cbm} onChange={(e) => setForm({ ...form, max_volume_cbm: e.target.value })} className="uyol-input w-full px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1 font-semibold">Maksimum Çəki (kq)</label>
                  <input type="number" value={form.max_weight_kg} onChange={(e) => setForm({ ...form, max_weight_kg: e.target.value })} className="uyol-input w-full px-3 py-2" required />
                </div>
              </div>

              {/* HR-Optional Driver Binding Section */}
              <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] border border-[#E6E6E6] space-y-2.5">
                <div className="text-[12px] font-semibold text-[#1E1E1E]">
                  {hrEnabled ? "Sürücü Seçimi (HR Modulu Aktivdir)" : "Sürücü Məlumatları (HR Modulu Olmadan)"}
                </div>
                {hrEnabled ? (
                  <select
                    value={form.hr_driver_id || ""}
                    onChange={(e) => setForm({ ...form, hr_driver_id: e.target.value })}
                    className="uyol-input w-full px-3 py-2 bg-white border border-[#E6E6E6]"
                  >
                    <option value="">HR bazasından sürücü seçin...</option>
                    {hrDrivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.first_name} {d.last_name} ({d.phone})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="space-y-2.5">
                    {localDrivers.length > 0 && (
                      <select
                        value={form.local_driver_id || ""}
                        onChange={(e) => {
                          const id = e.target.value;
                          const drv = localDrivers.find((x) => x.id === id);
                          setForm({
                            ...form,
                            local_driver_id: id,
                            ...(drv ? { driver_first_name: drv.first_name, driver_last_name: drv.last_name, driver_phone: drv.phone } : {}),
                          });
                        }}
                        className="uyol-input w-full px-3 py-2 bg-white border border-[#E6E6E6]"
                      >
                        <option value="">«Sürücülər» bölməsindən seçin (və ya aşağıda əllə yazın)...</option>
                        {localDrivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.first_name} {d.last_name} ({d.phone})
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        value={form.driver_first_name || ""}
                        onChange={(e) => setForm({ ...form, local_driver_id: "", driver_first_name: e.target.value })}
                        placeholder="Sürücünün adı"
                        className="uyol-input px-3 py-2 bg-white border border-[#E6E6E6]"
                        required
                      />
                      <input
                        value={form.driver_last_name || ""}
                        onChange={(e) => setForm({ ...form, local_driver_id: "", driver_last_name: e.target.value })}
                        placeholder="Sürücünün soyadı"
                        className="uyol-input px-3 py-2 bg-white border border-[#E6E6E6]"
                        required
                      />
                      <input
                        value={form.driver_phone || ""}
                        onChange={(e) => setForm({ ...form, local_driver_id: "", driver_phone: e.target.value })}
                        placeholder="Mobil nömrə (+994...)"
                        className="uyol-input px-3 py-2 bg-white border border-[#E6E6E6]"
                        required
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Texniki baxış</label>
                  <input type="date" value={form.next_service_date || ""} onChange={(e) => setForm({ ...form, next_service_date: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10.5px] text-[#3A3A3A] mb-1">Sığorta bitmə</label>
                  <input type="date" value={form.insurance_expiry || ""} onChange={(e) => setForm({ ...form, insurance_expiry: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10.5px] text-[#3A3A3A] mb-1">DOZVOL / İcazə</label>
                  <input type="date" value={form.permit_expiry || ""} onChange={(e) => setForm({ ...form, permit_expiry: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" />
                </div>
              </div>

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Yadda saxlayın
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

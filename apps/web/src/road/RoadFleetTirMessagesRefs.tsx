"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Plus,
  RefreshCw,
  Settings2,
  Truck,
  User,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

interface NotifyProps {
  onNotify: (msg: string) => void;
  onUndoChanged?: (u: any) => void;
}

/* ============================================================================
   1. ROAD TIR CARNET VIEW
   ============================================================================ */
export function RoadTirCarnetView({ onNotify, onUndoChanged }: NotifyProps) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [carnets, setCarnets] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);

  const [carnetNo, setCarnetNo] = useState("");
  const [pagesCount, setPagesCount] = useState("14");
  const [validUntil, setValidUntil] = useState("");
  const [driverName, setDriverName] = useState("");
  const [truckPlate, setTruckPlate] = useState("");

  const [actionBox, setActionBox] = useState<{ id: string; action: string } | null>(null);
  const [actDriver, setActDriver] = useState("");
  const [actTruck, setActTruck] = useState("");
  const [actNote, setActNote] = useState("");

  const load = useCallback(async () => {
    try {
      const [res, fl, undoRes] = await Promise.all([
        apiFetch<any>(`/api/v1/road/tir-carnets?status=${statusFilter}`),
        apiFetch<any>("/api/v1/road/fleet"),
        apiFetch<any>("/api/v1/road/undo/latest"),
      ]);
      setCarnets(res.carnets || []);
      setCounts(res.counts || {});
      setDrivers(fl.drivers || []);
      setVehicles(fl.vehicles || []);
      onUndoChanged?.(undoRes.last_undo || null);
    } catch (e: any) {
      onNotify(e.message || "TIR Carnet yüklənmədi");
    }
  }, [statusFilter, onNotify, onUndoChanged]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/road/tir-carnets", {
        method: "POST",
        body: JSON.stringify({
          carnet_no: carnetNo,
          pages_count: Number(pagesCount),
          valid_until: validUntil,
          driver_name: driverName,
          truck_plate: truckPlate,
        }),
      });
      setCarnetNo("");
      setDriverName("");
      setTruckPlate("");
      onNotify("TIR Carnet əlavə edildi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const runAction = async (id: string, action: string, direct = false) => {
    if (!direct) {
      setActionBox({ id, action });
      setActDriver("");
      setActTruck("");
      setActNote("");
      return;
    }
    try {
      await apiFetch(`/api/v1/road/tir-carnets/${id}/action`, {
        method: "POST",
        body: JSON.stringify({
          action,
          driver_name: actDriver,
          truck_plate: actTruck,
          note: actNote,
        }),
      });
      setActionBox(null);
      onNotify("TIR Carnet yeniləndi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1E1E1E] flex items-center gap-2">
            <BookOpen className="w-6 h-6" /> TIR Carnet
          </h1>
          <p className="text-sm text-[#6B7280]">Anbar → Sürücü → Reys → Ofisə qayıdış → ABADA təhvili və itki nəzarəti</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { k: "anbar", label: "Anbarda" },
          { k: "sur", label: "Sürücüdə" },
          { k: "reys", label: "Reysdə" },
          { k: "qay", label: "Qaytarılıb" },
          { k: "done", label: "ABADA-ya təhvil" },
          { k: "itib", label: "İtib!" },
        ].map((x) => (
          <div key={x.k} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
            <div className="text-xs font-semibold text-[#6B7280]">{x.label}</div>
            <div className={`text-2xl font-extrabold mt-1 ${x.k === "itib" ? "text-red-600" : "text-[#1E1E1E]"}`}>
              {counts[x.k] || 0}
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={handleCreate} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 grid grid-cols-1 md:grid-cols-6 gap-2.5">
        <input
          value={carnetNo}
          onChange={(e) => setCarnetNo(e.target.value)}
          placeholder="Carnet № (məs. XC-88442211)"
          className="h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold"
          required
        />
        <select
          value={pagesCount}
          onChange={(e) => setPagesCount(e.target.value)}
          className="h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-semibold"
        >
          <option value="6">6 vərəq</option>
          <option value="14">14 vərəq</option>
          <option value="20">20 vərəq</option>
        </select>
        <input
          type="date"
          value={validUntil}
          onChange={(e) => setValidUntil(e.target.value)}
          className="h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm"
          required
        />
        <select
          value={driverName}
          onChange={(e) => setDriverName(e.target.value)}
          className="h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm"
        >
          <option value="">Sürücü (anbarda saxla)</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.full_name}>{d.full_name}</option>
          ))}
        </select>
        <select
          value={truckPlate}
          onChange={(e) => setTruckPlate(e.target.value)}
          className="h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm"
        >
          <option value="">Maşın (seçməyə bilərsiz)</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.plate_number}>{v.plate_number}</option>
          ))}
        </select>
        <button type="submit" className="h-11 rounded-xl bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-sm">
          + Carnet əlavə et
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {["all", "anbar", "sur", "reys", "qay", "done", "itib"].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
              statusFilter === st ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#FCFCFC] border border-[#E5E7EB]"
            }`}
          >
            {st === "all" ? "Hamısı" : st.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {carnets.map((c) => (
          <div
            key={c.id}
            className={`bg-[#FCFCFC] rounded-2xl p-4 space-y-3 border ${
              c.status === "itib" ? "border-2 border-red-500" : "border-[#E5E7EB]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <b className="text-lg text-[#1E1E1E]">№ {c.carnet_no}</b>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#DDF32C] text-[#1E1E1E]">
                  {c.status_label}
                </span>
                <span className="text-xs text-[#6B7280]">{c.pages_count} vərəq</span>
              </div>
              <span className="text-xs font-bold text-[#6B7280]">Son tarix: {c.valid_until}</span>
            </div>

            <div className="flex flex-wrap gap-4 text-sm">
              <span className="flex items-center gap-1"><User className="w-4 h-4 text-[#6B7280]" /> <b>{c.driver_name || "—"}</b></span>
              <span className="flex items-center gap-1"><Truck className="w-4 h-4 text-[#6B7280]" /> {c.truck_plate || "—"}</span>
              {c.trip_code && <span className="font-bold text-xs px-2 py-0.5 rounded bg-[#F2F2F7]">Reys: {c.trip_code}</span>}
            </div>

            {c.status === "itib" && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span><b>Dərhal ABADA-ya və gömrüyə yazılı məlumat verin!</b> {c.lost_note}</span>
              </div>
            )}

            {actionBox && actionBox.id === c.id ? (
              <div className="bg-[#F2F2F7] rounded-xl p-3 space-y-2">
                {actionBox.action === "lost" ? (
                  <input
                    value={actNote}
                    onChange={(e) => setActNote(e.target.value)}
                    placeholder="Harada və necə itdi?"
                    className="w-full h-10 px-3 rounded-lg border border-[#D1D5DB] bg-white text-sm"
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={actDriver}
                      onChange={(e) => setActDriver(e.target.value)}
                      list="road-tir-drv"
                      placeholder="Sürücü adı"
                      className="h-10 px-3 rounded-lg border border-[#D1D5DB] bg-white text-sm"
                    />
                    <input
                      value={actTruck}
                      onChange={(e) => setActTruck(e.target.value)}
                      placeholder="Maşın №"
                      className="h-10 px-3 rounded-lg border border-[#D1D5DB] bg-white text-sm"
                    />
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => runAction(c.id, actionBox.action, true)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold ${
                      actionBox.action === "lost" ? "bg-red-600 text-white" : "bg-[#DDF32C] text-[#1E1E1E]"
                    }`}
                  >
                    Təsdiqlə
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionBox(null)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#D1D5DB] text-xs font-bold"
                  >
                    Ləğv
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {c.status === "anbar" && (
                  <button onClick={() => runAction(c.id, "give")} className="px-3 py-1.5 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold">
                    Sürücüyə ver
                  </button>
                )}
                {c.status === "sur" && (
                  <>
                    <button onClick={() => runAction(c.id, "move")} className="px-3 py-1.5 rounded-xl bg-[#1E1E1E] text-[#DDF32C] text-xs font-bold">
                      Başqa sürücüyə keçir
                    </button>
                    <button onClick={() => runAction(c.id, "office", true)} className="px-3 py-1.5 rounded-xl border border-[#D1D5DB] text-xs font-bold">
                      Ofisə qaytarıldı
                    </button>
                  </>
                )}
                {c.status === "reys" && (
                  <button onClick={() => runAction(c.id, "back", true)} className="px-3 py-1.5 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold">
                    Sürücüdən geri alındı
                  </button>
                )}
                {c.status === "qay" && (
                  <button onClick={() => runAction(c.id, "done", true)} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                    ABADA-ya təhvil verildi
                  </button>
                )}
                {c.status !== "done" && c.status !== "itib" && (
                  <button onClick={() => runAction(c.id, "lost")} className="px-3 py-1.5 rounded-xl text-red-700 hover:bg-red-50 text-xs font-bold ml-auto">
                    İtib!
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <datalist id="road-tir-drv">
        {drivers.map((d) => <option key={d.id} value={d.full_name} />)}
      </datalist>
    </div>
  );
}

/* ============================================================================
   2. ROAD AVTOPARK VIEW (Öz / Partnyor / Kənar + Qoşqular + Sürücülər + Xəbərdarlıqlar)
   ============================================================================ */
export function RoadFleetView({ onNotify }: NotifyProps) {
  const [subTab, setSubTab] = useState<"m" | "q" | "s" | "x">("m");
  const [data, setData] = useState<any>({ vehicles: [], trailers: [], drivers: [], issues: [], counts: {} });

  // Quick Add Forms
  const [vPlate, setVPlate] = useState("");
  const [vKind, setVKind] = useState("oz");
  const [vBrand, setVBrand] = useState("");
  const [vModel, setVModel] = useState("");
  const [vIns, setVIns] = useState("");
  const [vTech, setVTech] = useState("");
  const [vGreen, setVGreen] = useState("");
  const [vPlaton, setVPlaton] = useState(false);

  const [trPlate, setTrPlate] = useState("");
  const [trType, setTrType] = useState("Tent");
  const [trCap, setTrCap] = useState("22");
  const [trTech, setTrTech] = useState("");

  const [dName, setDName] = useState("");
  const [dPhone, setDPhone] = useState("");
  const [dLic, setDLic] = useState("");
  const [dPass, setDPass] = useState("");
  const [dVisaCountry, setDVisaCountry] = useState("");
  const [dVisaExp, setDVisaExp] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>("/api/v1/road/fleet");
      setData(res);
    } catch (e: any) {
      onNotify(e.message || "Avtopark yüklənmədi");
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const addVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/road/fleet/vehicles", {
        method: "POST",
        body: JSON.stringify({
          plate_number: vPlate,
          ownership_kind: vKind,
          brand: vBrand,
          model: vModel,
          insurance_expiry: vIns,
          tech_inspection_expiry: vTech,
          green_card_expiry: vGreen,
          platon_active: vPlaton,
        }),
      });
      setVPlate("");
      setVBrand("");
      setVModel("");
      onNotify("Maşın əlavə edildi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const addTrailer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/road/fleet/trailers", {
        method: "POST",
        body: JSON.stringify({
          plate_number: trPlate,
          trailer_type: trType,
          capacity_tons: Number(trCap) || 22,
          tech_inspection_expiry: trTech,
        }),
      });
      setTrPlate("");
      onNotify("Qoşqu əlavə edildi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const addDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/road/fleet/drivers", {
        method: "POST",
        body: JSON.stringify({
          full_name: dName,
          phone: dPhone,
          license_expiry: dLic,
          passport_expiry: dPass,
          visas: dVisaCountry && dVisaExp ? [{ country: dVisaCountry.toUpperCase(), expiry: dVisaExp }] : [],
        }),
      });
      setDName("");
      setDPhone("");
      setDVisaCountry("");
      onNotify("Sürücü əlavə edildi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const sections = [
    { kind: "oz", title: "Öz maşınlarımız", sub: "Şirkətin mülkiyyətində", headerCls: "bg-[#1E1E1E] text-[#DDF32C]" },
    { kind: "ortaq", title: "Partnyor maşınlar", sub: "İcarə / şərikli maşınlar", headerCls: "bg-amber-700 text-white" },
    { kind: "kenar", title: "Kənar maşınlar", sub: "Üçüncü tərəf daşıyıcılar", headerCls: "bg-neutral-700 text-white" },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1E1E1E]">Avtopark</h1>
        <p className="text-sm text-[#6B7280]">
          Sənədləri bitən maşınlar «Yeni reys» sehrbazında avtomatik bloklanır və səbəbi göstərilir.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: "m", label: `Maşınlar (${data.vehicles.length})` },
          { id: "q", label: `Qoşqular (${data.trailers.length})` },
          { id: "s", label: `Sürücülər (${data.drivers.length})` },
          { id: "x", label: `Xəbərdarlıqlar (${data.issues.length})` },
        ].map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setSubTab(tb.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
              subTab === tb.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#FCFCFC] border border-[#E5E7EB] text-[#1E1E1E]"
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {subTab === "m" && (
        <div className="space-y-4">
          <form onSubmit={addVehicle} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 grid grid-cols-2 md:grid-cols-4 gap-2.5">
            <input value={vPlate} onChange={(e) => setVPlate(e.target.value)} placeholder="Nömrə (77JX643) *" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold" required />
            <select value={vKind} onChange={(e) => setVKind(e.target.value)} className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-semibold">
              <option value="oz">Öz maşınımız</option>
              <option value="ortaq">Partnyor</option>
              <option value="kenar">Kənar</option>
            </select>
            <input value={vBrand} onChange={(e) => setVBrand(e.target.value)} placeholder="Marka (Mercedes)" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
            <input value={vModel} onChange={(e) => setVModel(e.target.value)} placeholder="Model (Actros)" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
            <label className="text-[11px] font-bold text-[#6B7280]">Sığorta bitir<input type="date" value={vIns} onChange={(e) => setVIns(e.target.value)} className="mt-0.5 w-full h-10 px-2.5 rounded-xl border border-[#D1D5DB] bg-white text-xs text-[#1E1E1E]" /></label>
            <label className="text-[11px] font-bold text-[#6B7280]">Texbaxış bitir<input type="date" value={vTech} onChange={(e) => setVTech(e.target.value)} className="mt-0.5 w-full h-10 px-2.5 rounded-xl border border-[#D1D5DB] bg-white text-xs text-[#1E1E1E]" /></label>
            <label className="text-[11px] font-bold text-[#6B7280]">Yaşıl Kart bitir<input type="date" value={vGreen} onChange={(e) => setVGreen(e.target.value)} className="mt-0.5 w-full h-10 px-2.5 rounded-xl border border-[#D1D5DB] bg-white text-xs text-[#1E1E1E]" /></label>
            <div className="flex items-end gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold mb-2">
                <input type="checkbox" checked={vPlaton} onChange={(e) => setVPlaton(e.target.checked)} /> Platon
              </label>
              <button type="submit" className="flex-1 h-10 rounded-xl bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-xs">
                + Maşın
              </button>
            </div>
          </form>

          {sections.map((sec) => {
            const list = data.vehicles.filter((v: any) => v.ownership_kind === sec.kind);
            return (
              <div key={sec.kind} className="rounded-2xl border border-[#E5E7EB] overflow-hidden bg-[#FCFCFC]">
                <div className={`px-4 py-3 ${sec.headerCls}`}>
                  <div className="font-extrabold text-base">{sec.title} ({list.length})</div>
                  <div className="text-xs opacity-85">{sec.sub}</div>
                </div>
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {list.length === 0 ? (
                    <div className="text-xs text-[#6B7280]">Bu kateqoriyada maşın yoxdur.</div>
                  ) : (
                    list.map((v: any) => (
                      <div key={v.id} className="p-3.5 rounded-xl border border-[#E5E7EB] bg-white space-y-1">
                        <div className="flex justify-between items-center">
                          <b className="text-lg text-[#1E1E1E]">{v.plate_number}</b>
                          <span className="text-xs font-bold text-[#6B7280]">{v.current_odometer_km || 0} km</span>
                        </div>
                        <div className="text-xs text-[#6B7280]">{v.brand} {v.model} {v.attached_trailer_plate ? `· Qoşqu: ${v.attached_trailer_plate}` : ""}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          Sığorta: <b>{v.insurance_expiry || "—"}</b> · Texbaxış: <b>{v.tech_inspection_expiry || "—"}</b>
                        </div>
                        <div className="text-[11px] text-[#6B7280]">
                          Yaşıl kart: <b>{v.green_card_expiry || "—"}</b> · Platon: <b>{v.platon_active ? "Aktiv ✓" : "Yox"}</b>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subTab === "q" && (
        <div className="space-y-4">
          <form onSubmit={addTrailer} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 grid grid-cols-2 md:grid-cols-5 gap-2.5">
            <input value={trPlate} onChange={(e) => setTrPlate(e.target.value)} placeholder="Qoşqu № (99YE643) *" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold" required />
            <select value={trType} onChange={(e) => setTrType(e.target.value)} className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm">
              {["Tent", "Refrijerator", "Platforma", "Konteyner"].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <input type="number" value={trCap} onChange={(e) => setTrCap(e.target.value)} placeholder="Tutum (ton)" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
            <input type="date" value={trTech} onChange={(e) => setTrTech(e.target.value)} className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" />
            <button type="submit" className="h-10 rounded-xl bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-xs">+ Qoşqu</button>
          </form>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.trailers.map((t: any) => (
              <div key={t.id} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-1">
                <b className="text-lg text-[#1E1E1E]">{t.plate_number}</b>
                <div className="text-xs text-[#6B7280]">{t.trailer_type} · {t.capacity_tons} t</div>
                <div className="text-xs text-[#6B7280]">Texniki baxış: <b>{t.tech_inspection_expiry || "—"}</b></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "s" && (
        <div className="space-y-4">
          <form onSubmit={addDriver} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 grid grid-cols-2 md:grid-cols-4 gap-2.5">
            <input value={dName} onChange={(e) => setDName(e.target.value)} placeholder="Sürücü Ad Soyad *" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold" required />
            <input value={dPhone} onChange={(e) => setDPhone(e.target.value)} placeholder="WhatsApp (+99450...)" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
            <label className="text-[11px] font-bold text-[#6B7280]">Vəsiqə bitir<input type="date" value={dLic} onChange={(e) => setDLic(e.target.value)} className="mt-0.5 w-full h-10 px-2 rounded-xl border border-[#D1D5DB] bg-white text-xs text-[#1E1E1E]" /></label>
            <label className="text-[11px] font-bold text-[#6B7280]">Pasport bitir<input type="date" value={dPass} onChange={(e) => setDPass(e.target.value)} className="mt-0.5 w-full h-10 px-2 rounded-xl border border-[#D1D5DB] bg-white text-xs text-[#1E1E1E]" /></label>
            <input value={dVisaCountry} onChange={(e) => setDVisaCountry(e.target.value)} placeholder="Viza ölkəsi (məs. EU)" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
            <input type="date" value={dVisaExp} onChange={(e) => setDVisaExp(e.target.value)} className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" />
            <button type="submit" className="col-span-2 h-10 rounded-xl bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-xs">+ Sürücü əlavə et</button>
          </form>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.drivers.map((d: any) => (
              <div key={d.id} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-1">
                <b className="text-base text-[#1E1E1E]">{d.full_name}</b>
                <div className="text-xs text-[#6B7280]">{d.phone || "Telefon yoxdur"} · {d.license_categories}</div>
                <div className="text-[11px] text-[#6B7280]">
                  Vəsiqə: <b>{d.license_expiry || "—"}</b> · Pasport: <b>{d.passport_expiry || "—"}</b>
                </div>
                {(d.visas || []).length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {d.visas.map((vs: any, idx: number) => (
                      <span key={idx} className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold">
                        Viza {vs.country}: {vs.expiry}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "x" && (
        <div className="space-y-2">
          {data.issues.length === 0 ? (
            <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-emerald-700 font-bold">
              Bütün sənəd və vizalar qaydasındadır ✓
            </div>
          ) : (
            data.issues.map((iss: any, idx: number) => (
              <div
                key={idx}
                className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-sm ${
                  iss.severity === "danger" ? "bg-red-50 border-red-200 text-red-900" : "bg-amber-50 border-amber-200 text-amber-900"
                }`}
              >
                <span className="font-semibold">{iss.message}</span>
                <span className="text-xs font-extrabold uppercase">{iss.entity_type}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. ROAD OPERATIONAL MESSAGES QUEUE (WhatsApp / Telegram)
   ============================================================================ */
export function RoadMessagesView({ onNotify }: NotifyProps) {
  const [tab, setTab] = useState<"queue" | "sent">("queue");
  const [data, setData] = useState<any>({ queue: [], sent_today: [] });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>("/api/v1/road/messages");
      setData(res);
    } catch (e: any) {
      onNotify(e.message || "Mesaj növbəsi yüklənmədi");
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const markSent = async (m: any) => {
    try {
      await apiFetch("/api/v1/road/messages/mark-sent", {
        method: "POST",
        body: JSON.stringify({
          msg_key: m.msg_key,
          trip_code: m.trip_code,
          recipient_type: m.recipient_type,
          recipient_name: m.recipient_name,
          channel: m.channel,
          title: m.title,
          body: m.text,
        }),
      });
      onNotify("Göndərildi kimi qeyd edildi.");
      load();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1E1E1E] flex items-center gap-2">
            <MessageCircle className="w-6 h-6" /> Operativ Bildiriş Növbəsi
          </h1>
          <p className="text-sm text-[#6B7280]">
            Aktiv reyslərdən avtomatik hazırlanan sürücü (CMR/TIR) və müştəri (status) WhatsApp/Telegram bildirişləri.
          </p>
        </div>
        <button onClick={load} className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs font-bold flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Yenilə
        </button>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setTab("queue")}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
            tab === "queue" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#FCFCFC] border border-[#E5E7EB]"
          }`}
        >
          Göndəriləcəklər ({data.queue.length})
        </button>
        <button
          onClick={() => setTab("sent")}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
            tab === "sent" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#FCFCFC] border border-[#E5E7EB]"
          }`}
        >
          Bu gün göndərilib ({data.sent_today.length})
        </button>
      </div>

      {tab === "queue" ? (
        data.queue.length === 0 ? (
          <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
            Hazırda göndəriləcək operativ mesaj yoxdur ✓
          </div>
        ) : (
          <div className="space-y-3">
            {data.queue.map((m: any) => (
              <div key={m.msg_key} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <b className="text-base text-[#1E1E1E]">{m.title}</b>
                    <div className="text-xs text-[#6B7280]">
                      Kimə: <b className="text-[#1E1E1E]">{m.recipient_name}</b> ({m.recipient_type === "driver" ? "sürücü" : "müştəri"}) · Reys {m.trip_code} ({m.route})
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#DDF32C] text-[#1E1E1E]">
                    {m.channel === "tg" ? "Telegram" : "WhatsApp"}
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-sm bg-[#F2F2F7] p-3 rounded-xl text-[#1E1E1E]">{m.text}</pre>
                <div className="flex flex-wrap gap-2">
                  {m.open_link && (
                    <a
                      href={m.open_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> {m.channel === "tg" ? "Telegram-da aç" : "WhatsApp-da aç"}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(m.text);
                      onNotify("Mesaj kopyalandı.");
                    }}
                    className="px-3 py-2 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" /> Kopyala
                  </button>
                  <button
                    type="button"
                    onClick={() => markSent(m)}
                    className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 ml-auto"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Göndərildi
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-2">
          {data.sent_today.map((s: any) => (
            <div key={s.id} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-3.5 text-sm flex justify-between">
              <div>
                <b>{s.title}</b> → {s.recipient_name} ({s.trip_code})
              </div>
              <span className="text-xs text-emerald-700 font-bold">Göndərildi ✓</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. ROAD OPERATIONAL SORAQÇALAR (Marşrutlar, Müştəri/Daşıyıcı, Yük, Normativlər)
   ============================================================================ */
export function RoadReferencesView({ onNotify }: NotifyProps) {
  const [sub, setSub] = useState<"routes" | "parties" | "norms">("routes");
  const [refs, setRefs] = useState<any>({ routes: [], clients: [], carriers: [], cargo_presets: [], norms: {} });

  const [rOrigin, setROrigin] = useState("");
  const [rDest, setRDest] = useState("");
  const [rVia, setRVia] = useState("");
  const [rScope, setRScope] = useState("int");
  const [rKm, setRKm] = useState("1000");
  const [rDays, setRDays] = useState("3");

  const [pType, setPType] = useState<"client" | "carrier">("client");
  const [pName, setPName] = useState("");
  const [pPhone, setPPhone] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>("/api/v1/road/references");
      setRefs(res);
    } catch (e: any) {
      onNotify(e.message);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const addRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/road/references/routes", {
        method: "POST",
        body: JSON.stringify({
          origin: rOrigin,
          destination: rDest,
          via_name: rVia || "Əsas yol",
          scope: rScope,
          distance_km: Number(rKm) || 0,
          est_days: Number(rDays) || 3,
        }),
      });
      setROrigin("");
      setRDest("");
      setRVia("");
      onNotify("Marşrut əlavə edildi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const addParty = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/road/references/parties", {
        method: "POST",
        body: JSON.stringify({ party_type: pType, name: pName, phone: pPhone }),
      });
      setPName("");
      setPPhone("");
      onNotify("Əlavə edildi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const toggleDocStrict = async (nextVal: boolean) => {
    try {
      await apiFetch("/api/v1/road/references/norms", {
        method: "PATCH",
        body: JSON.stringify({ doc_strict_mode: nextVal }),
      });
      onNotify(nextVal ? "Sərt rejim: sənədi boş olan maşınlar gizlədiləcək." : "Keçid rejimi: sənədi boş maşınlar xəbərdarlıqla çıxacaq.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1E1E1E]">Soraqçalar & Operativ Normativlər</h1>
        <p className="text-sm text-[#6B7280]">Marşrut şablonları, operativ əlaqə siyahısı və maşın sənəd yoxlama qaydaları.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: "routes", label: `Marşrutlar (${refs.routes.length})` },
          { id: "parties", label: `Müştərilər & Daşıyıcılar (${refs.clients.length + refs.carriers.length})` },
          { id: "norms", label: "Normativlər" },
        ].map((tb) => (
          <button
            key={tb.id}
            onClick={() => setSub(tb.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
              sub === tb.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#FCFCFC] border border-[#E5E7EB]"
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {sub === "routes" && (
        <div className="space-y-4">
          <form onSubmit={addRoute} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 grid grid-cols-2 md:grid-cols-6 gap-2.5">
            <input value={rOrigin} onChange={(e) => setROrigin(e.target.value)} placeholder="Haradan *" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" required />
            <input value={rDest} onChange={(e) => setRDest(e.target.value)} placeholder="Haraya *" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" required />
            <input value={rVia} onChange={(e) => setRVia(e.target.value)} placeholder="Yol / via" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
            <select value={rScope} onChange={(e) => setRScope(e.target.value)} className="h-10 px-2.5 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold">
              <option value="int">Beynəlxalq</option>
              <option value="dom">Ölkədaxili</option>
            </select>
            <input type="number" value={rKm} onChange={(e) => setRKm(e.target.value)} placeholder="km" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
            <button type="submit" className="h-10 rounded-xl bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-xs flex items-center justify-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Marşrut
            </button>
          </form>

          <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-xs text-[#6B7280]">
                  <th className="text-left p-3">Marşrut</th>
                  <th className="text-left p-3">Yol (via)</th>
                  <th className="text-left p-3">Növ</th>
                  <th className="text-right p-3">Məsafə</th>
                  <th className="text-right p-3">Gün</th>
                </tr>
              </thead>
              <tbody>
                {refs.routes.map((r: any) => (
                  <tr key={r.id} className="border-b border-[#E5E7EB] last:border-0">
                    <td className="p-3 font-bold text-[#1E1E1E]">{r.origin} → {r.destination}</td>
                    <td className="p-3 text-[#6B7280]">{r.via_name}</td>
                    <td className="p-3">{r.scope === "int" ? "Beynəlxalq" : "Ölkədaxili"}</td>
                    <td className="p-3 text-right font-semibold">{r.distance_km} km</td>
                    <td className="p-3 text-right">{r.est_days} gün</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === "parties" && (
        <div className="space-y-4">
          <form onSubmit={addParty} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <select value={pType} onChange={(e) => setPType(e.target.value as any)} className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold">
              <option value="client">Müştəri</option>
              <option value="carrier">Daşıyıcı</option>
            </select>
            <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Şirkət / Ad *" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" required />
            <input value={pPhone} onChange={(e) => setPPhone(e.target.value)} placeholder="WhatsApp (+994...)" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
            <button type="submit" className="h-10 rounded-xl bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-xs">+ Əlavə et</button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { title: "Müştərilər", list: refs.clients },
              { title: "Daşıyıcılar", list: refs.carriers },
            ].map((grp) => (
              <div key={grp.title} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-2">
                <h3 className="font-extrabold text-[#1E1E1E]">{grp.title} ({grp.list.length})</h3>
                {grp.list.length === 0 ? (
                  <div className="text-xs text-[#6B7280]">Hələ qeyd yoxdur.</div>
                ) : (
                  grp.list.map((p: any) => (
                    <div key={p.id} className="p-2.5 rounded-xl bg-[#F2F2F7] flex justify-between text-sm">
                      <b className="text-[#1E1E1E]">{p.name}</b>
                      <span className="text-xs text-[#6B7280]">{p.phone || "—"}</span>
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === "norms" && (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <h3 className="font-extrabold text-[#1E1E1E] flex items-center gap-2">
            <Settings2 className="w-4 h-4" /> Sənəd yoxlama qaydası
          </h3>
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[#F2F2F7]">
            <div>
              <div className="font-bold text-sm text-[#1E1E1E]">Tarixi yazılmayan maşın sənədlərini gizlət (Sərt rejim)</div>
              <div className="text-xs text-[#6B7280] mt-0.5">
                Müddəti bitmiş sənədlər həmişə bloklanır. Sərt rejim aktiv olarsa, tarixi boş qoyulan maşınlar da «Yeni reys» siyahısından çıxarılır.
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleDocStrict(!refs.norms?.doc_strict_mode)}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                refs.norms?.doc_strict_mode ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-white border border-[#D1D5DB] text-[#1E1E1E]"
              }`}
            >
              {refs.norms?.doc_strict_mode ? "Aktivdir (Gizlət)" : "Deaktiv (Xəbərdarlıqla göstər)"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

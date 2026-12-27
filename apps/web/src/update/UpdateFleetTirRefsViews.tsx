"use client";

import React, { useState } from "react";
import { BookOpen, Globe2, Plus, Settings2, Trash2, Truck, User } from "lucide-react";
import { PERMIT_STATUS_OPTIONS, TIR_STATUS_OPTIONS, useUpdateRoadState } from "./useUpdateRoadState";

/* ============================================================================
   4. UPDATE: TIR CARNET & DOZVOL BLANKLARI
   ============================================================================ */
export function UpdateTirPermitsView({ onNotify }: { onNotify: (msg: string) => void }) {
  const { state, saving, persist } = useUpdateRoadState(onNotify);

  // Add TIR form
  const [tirNo, setTirNo] = useState("");
  const [tirSheets, setTirSheets] = useState("14");
  const [tirValid, setTirValid] = useState("");

  // Add DOZVOL Permit form
  const [pCountry, setPCountry] = useState("TR");
  const [pType, setPType] = useState("İkitərəfli");
  const [pNo, setPNo] = useState("");
  const [pValid, setPValid] = useState("");

  const addTir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tirNo.trim()) return;
    await persist((prev) => ({
      ...prev,
      tirs: [
        {
          no: tirNo.trim().toUpperCase(),
          sheets: Number(tirSheets || 14),
          used: 0,
          valid: tirValid,
          status: "anbar",
          trip: "",
          truck: "",
          driver: "",
        },
        ...prev.tirs,
      ],
    }), `TIR ${tirNo.toUpperCase()} anbara əlavə edildi ✓`);
    setTirNo("");
  };

  const updateTirStatus = async (no: string, status: string) => {
    await persist((prev) => ({
      ...prev,
      tirs: prev.tirs.map((t) => (t.no === no ? { ...t, status } : t)),
    }), `TIR ${no} statusu yeniləndi ✓`);
  };

  const addPermit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pNo.trim()) return;
    await persist((prev) => ({
      ...prev,
      permits: [
        {
          id: `prm-${Date.now()}`,
          country: pCountry.trim().toUpperCase(),
          type: pType,
          no: pNo.trim().toUpperCase(),
          valid: pValid,
          status: "anbar",
          trip: "",
          truck: "",
        },
        ...prev.permits,
      ],
    }), `DOZVOL ${pNo.toUpperCase()} əlavə edildi ✓`);
    setPNo("");
  };

  const updatePermitStatus = async (id: string, status: string) => {
    await persist((prev) => ({
      ...prev,
      permits: prev.permits.map((p) => (p.id === id ? { ...p, status } : p)),
    }), "DOZVOL statusu yeniləndi ✓");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[12.5px]">
      {/* TIR Carnet Panel */}
      <div className="uyol-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
            <BookOpen className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-[#1E1E1E]">TIR Carnet Dövriyyəsi ({state.tirs.length})</h3>
            <p className="text-[11px] text-[#64748B]">Anbar → Sürücü → Reys → ABADA təhvil</p>
          </div>
        </div>

        <form onSubmit={addTir} className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 rounded-[11px] bg-[#F6F7FB]">
          <input
            value={tirNo}
            onChange={(e) => setTirNo(e.target.value)}
            placeholder="TIR № (məs: XZ-900123)"
            required
            className="uyol-input px-2.5 py-1.5 bg-white font-mono"
          />
          <select value={tirSheets} onChange={(e) => setTirSheets(e.target.value)} className="uyol-input px-2.5 py-1.5 bg-white">
            <option value="6">6 vərəq</option>
            <option value="14">14 vərəq</option>
            <option value="20">20 vərəq</option>
          </select>
          <div className="flex gap-1.5">
            <input type="date" value={tirValid} onChange={(e) => setTirValid(e.target.value)} className="uyol-input flex-1 px-2 py-1.5 bg-white" />
            <button type="submit" disabled={saving} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </form>

        <div className="space-y-2 max-h-[380px] overflow-y-auto">
          {state.tirs.map((t) => (
            <div key={t.no} className="p-3 rounded-[10px] border border-[#E4E6EE] bg-white flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-mono font-bold text-[#1E1E1E]">{t.no}</div>
                <div className="text-[11px] text-[#64748B]">
                  {t.sheets} vərəq · Etibarlıdır: {t.valid || "—"} {t.trip ? `· Reys: ${t.trip}` : ""}
                </div>
              </div>
              <select
                value={t.status || "anbar"}
                onChange={(e) => updateTirStatus(t.no, e.target.value)}
                className="uyol-input px-2.5 py-1 text-[11.5px] font-semibold bg-[#F8FAFC]"
              >
                {TIR_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      {/* DOZVOL Permits Panel */}
      <div className="uyol-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-[10px] bg-[#0F172A] text-[#38BDF8] flex items-center justify-center">
            <Globe2 className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-[#1E1E1E]">DOZVOL &amp; İcazə Blankları ({state.permits.length})</h3>
            <p className="text-[11px] text-[#64748B]">Ölkələr üzrə ikitərəfli, tranzit və üçüncü ölkə blankları</p>
          </div>
        </div>

        <form onSubmit={addPermit} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-[11px] bg-[#F6F7FB]">
          <input value={pCountry} onChange={(e) => setPCountry(e.target.value)} placeholder="Ölkə (TR)" required className="uyol-input px-2.5 py-1.5 bg-white font-mono" />
          <select value={pType} onChange={(e) => setPType(e.target.value)} className="uyol-input px-2 py-1.5 bg-white">
            <option value="İkitərəfli">İkitərəfli</option>
            <option value="Tranzit">Tranzit</option>
            <option value="Üçüncü ölkə">Üçüncü ölkə</option>
            <option value="CEMT">CEMT</option>
          </select>
          <input value={pNo} onChange={(e) => setPNo(e.target.value)} placeholder="Blank №" required className="uyol-input px-2.5 py-1.5 bg-white font-mono" />
          <div className="flex gap-1.5">
            <input type="date" value={pValid} onChange={(e) => setPValid(e.target.value)} className="uyol-input flex-1 px-2 py-1.5 bg-white" />
            <button type="submit" disabled={saving} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </form>

        <div className="space-y-2 max-h-[380px] overflow-y-auto">
          {state.permits.map((p) => (
            <div key={p.id} className="p-3 rounded-[10px] border border-[#E4E6EE] bg-white flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-[#1E1E1E]">
                  <span className="px-1.5 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[10.5px] mr-1.5">
                    {p.country}
                  </span>
                  {p.no} · {p.type}
                </div>
                <div className="text-[11px] text-[#64748B]">Etibarlıdır: {p.valid || "—"}</div>
              </div>
              <select
                value={p.status || "anbar"}
                onChange={(e) => updatePermitStatus(p.id, e.target.value)}
                className="uyol-input px-2.5 py-1 text-[11.5px] font-semibold bg-[#F8FAFC]"
              >
                {PERMIT_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   5. UPDATE: AVTOPARK & SÜRÜCÜLƏR (Dartıcı, Qoşqu, Sürücü CRUD)
   ============================================================================ */
export function UpdateFleetDriversView({ onNotify }: { onNotify: (msg: string) => void }) {
  const { state, saving, persist } = useUpdateRoadState(onNotify);

  const [vPlate, setVPlate] = useState("");
  const [vBrand, setVBrand] = useState("Mercedes-Benz Actros");
  const [vOwn, setVOwn] = useState("oz");
  const [vSig, setVSig] = useState("");

  const [tPlate, setTPlate] = useState("");
  const [tType, setTType] = useState("Tent 92m³");
  const [tTon, setTTon] = useState("22");

  const [dName, setDName] = useState("");
  const [dPhone, setDPhone] = useState("");
  const [dVes, setDVes] = useState("");

  const addTruck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vPlate.trim()) return;
    await persist((prev) => ({
      ...prev,
      trucks: [
        { plate: vPlate.trim().toUpperCase(), own: vOwn, brand: vBrand.trim(), model: "", active: true, docs: { sig: vSig } },
        ...prev.trucks,
      ],
    }), `${vPlate.toUpperCase()} dartıcısı əlavə edildi ✓`);
    setVPlate("");
  };

  const addTrailer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tPlate.trim()) return;
    await persist((prev) => ({
      ...prev,
      trailers: [
        { plate: tPlate.trim().toUpperCase(), type: tType, ton: Number(tTon || 22), m3: 92, active: true },
        ...prev.trailers,
      ],
    }), `${tPlate.toUpperCase()} qoşqusu əlavə edildi ✓`);
    setTPlate("");
  };

  const addDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dName.trim()) return;
    await persist((prev) => ({
      ...prev,
      drivers: [
        {
          id: `drv-${Date.now()}`,
          name: dName.trim(),
          pos: "Beynəlxalq Sürücü",
          emp: "Öz əməkdaşımız",
          phone: dPhone.trim(),
          cat: "CE",
          active: true,
          docs: { ves: dVes },
        },
        ...prev.drivers,
      ],
    }), `${dName.trim()} sürücü siyahısına əlavə edildi ✓`);
    setDName("");
    setDPhone("");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-[12px]">
      {/* Dartıcılar */}
      <div className="uyol-card p-4 space-y-3">
        <div className="font-bold text-[14px] text-[#1E1E1E] inline-flex items-center gap-1.5">
          <Truck className="w-4 h-4" /> Dartıcılar ({state.trucks.length})
        </div>
        <form onSubmit={addTruck} className="space-y-2 p-3 rounded-[10px] bg-[#F6F7FB]">
          <input value={vPlate} onChange={(e) => setVPlate(e.target.value)} placeholder="Dövlət № (99-AA-123) *" required className="uyol-input w-full px-2.5 py-1.5 bg-white font-mono" />
          <input value={vBrand} onChange={(e) => setVBrand(e.target.value)} placeholder="Marka / Model" className="uyol-input w-full px-2.5 py-1.5 bg-white" />
          <div className="grid grid-cols-2 gap-2">
            <select value={vOwn} onChange={(e) => setVOwn(e.target.value)} className="uyol-input px-2 py-1.5 bg-white">
              <option value="oz">Öz maşınımız</option>
              <option value="ortaq">Partnyor / İcarə</option>
              <option value="kenar">Kənar daşıyıcı</option>
            </select>
            <input type="date" value={vSig} onChange={(e) => setVSig(e.target.value)} title="Sığorta bitmə" className="uyol-input px-2 py-1.5 bg-white" />
          </div>
          <button type="submit" disabled={saving} className="uyol-btn-primary w-full py-1.5 font-bold cursor-pointer">
            + Dartıcı Əlavə Et
          </button>
        </form>
        <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
          {state.trucks.map((v) => (
            <div key={v.plate} className="p-2.5 rounded-[9px] border border-[#ECECF2] flex items-center justify-between gap-2">
              <div>
                <div className="font-mono font-bold text-[#1E1E1E]">{v.plate}</div>
                <div className="text-[11px] text-[#64748B]">{v.brand} {v.model} · {v.driver || "Sürücüsüz"}</div>
              </div>
              <button
                type="button"
                onClick={() => persist((p) => ({ ...p, trucks: p.trucks.filter((x) => x.plate !== v.plate) }), `${v.plate} silindi.`)}
                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Qoşqular */}
      <div className="uyol-card p-4 space-y-3">
        <div className="font-bold text-[14px] text-[#1E1E1E] inline-flex items-center gap-1.5">
          <Truck className="w-4 h-4 text-[#0284C7]" /> Qoşqular ({state.trailers.length})
        </div>
        <form onSubmit={addTrailer} className="space-y-2 p-3 rounded-[10px] bg-[#F6F7FB]">
          <input value={tPlate} onChange={(e) => setTPlate(e.target.value)} placeholder="Qoşqu № (99-ZP-100) *" required className="uyol-input w-full px-2.5 py-1.5 bg-white font-mono" />
          <div className="grid grid-cols-2 gap-2">
            <select value={tType} onChange={(e) => setTType(e.target.value)} className="uyol-input px-2 py-1.5 bg-white">
              <option value="Tent 92m³">Tent 92m³</option>
              <option value="Refrijerator">Refrijerator</option>
              <option value="Konteyner Daşıyan">Konteyner</option>
              <option value="Platforma / Tral">Platforma / Tral</option>
            </select>
            <input type="number" value={tTon} onChange={(e) => setTTon(e.target.value)} placeholder="Tonaj (t)" className="uyol-input px-2 py-1.5 bg-white" />
          </div>
          <button type="submit" disabled={saving} className="uyol-btn-primary w-full py-1.5 font-bold cursor-pointer">
            + Qoşqu Əlavə Et
          </button>
        </form>
        <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
          {state.trailers.map((tr) => (
            <div key={tr.plate} className="p-2.5 rounded-[9px] border border-[#ECECF2] flex items-center justify-between gap-2">
              <div>
                <div className="font-mono font-bold text-[#1E1E1E]">{tr.plate}</div>
                <div className="text-[11px] text-[#64748B]">{tr.type} · {tr.ton} t</div>
              </div>
              <button
                type="button"
                onClick={() => persist((p) => ({ ...p, trailers: p.trailers.filter((x) => x.plate !== tr.plate) }), `${tr.plate} silindi.`)}
                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Sürücülər */}
      <div className="uyol-card p-4 space-y-3">
        <div className="font-bold text-[14px] text-[#1E1E1E] inline-flex items-center gap-1.5">
          <User className="w-4 h-4 text-emerald-600" /> Sürücülər ({state.drivers.length})
        </div>
        <form onSubmit={addDriver} className="space-y-2 p-3 rounded-[10px] bg-[#F6F7FB]">
          <input value={dName} onChange={(e) => setDName(e.target.value)} placeholder="Ad Soyad *" required className="uyol-input w-full px-2.5 py-1.5 bg-white" />
          <div className="grid grid-cols-2 gap-2">
            <input value={dPhone} onChange={(e) => setDPhone(e.target.value)} placeholder="Telefon" className="uyol-input px-2 py-1.5 bg-white" />
            <input type="date" value={dVes} onChange={(e) => setDVes(e.target.value)} title="Vəsiqə bitmə" className="uyol-input px-2 py-1.5 bg-white" />
          </div>
          <button type="submit" disabled={saving} className="uyol-btn-primary w-full py-1.5 font-bold cursor-pointer">
            + Sürücü Əlavə Et
          </button>
        </form>
        <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
          {state.drivers.map((d) => (
            <div key={d.id || d.name} className="p-2.5 rounded-[9px] border border-[#ECECF2] flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-[#1E1E1E]">{d.name}</div>
                <div className="text-[11px] text-[#64748B]">{d.phone || "—"} · Vəsiqə: {d.docs?.ves || "—"}</div>
              </div>
              <button
                type="button"
                onClick={() => persist((p) => ({ ...p, drivers: p.drivers.filter((x) => (x.id || x.name) !== (d.id || d.name)) }), `${d.name} silindi.`)}
                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   6. UPDATE: LOGİSTİKA SORAQÇALARI (Marşrutlar, Müştərilər, Daşıyıcılar)
   ============================================================================ */
export function UpdateRefsView({ onNotify }: { onNotify: (msg: string) => void }) {
  const { state, saving, persist } = useUpdateRoadState(onNotify);

  const [rFrom, setRFrom] = useState("");
  const [rTo, setRTo] = useState("");
  const [rKm, setRKm] = useState("");
  const [rDays, setRDays] = useState("3");
  const [rTolls, setRTolls] = useState("120");

  const [cName, setCName] = useState("");
  const [cVoen, setCVoen] = useState("");
  const [cPhone, setCPhone] = useState("");

  const addRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rFrom.trim() || !rTo.trim()) return;
    await persist((prev) => ({
      ...prev,
      routes: [
        { id: `rt-${Date.now()}`, from: rFrom.trim(), to: rTo.trim(), km: Number(rKm || 0), days: Number(rDays || 2), cross: 1, tolls: Number(rTolls || 0), ferry: 0, pay: 300 },
        ...prev.routes,
      ],
    }), `${rFrom} → ${rTo} marşrutu əlavə edildi ✓`);
    setRFrom("");
    setRTo("");
    setRKm("");
  };

  const addClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    await persist((prev) => ({
      ...prev,
      clients: [{ name: cName.trim(), voen: cVoen.trim(), phone: cPhone.trim() }, ...prev.clients],
    }), `${cName.trim()} müştərisi əlavə edildi ✓`);
    setCName("");
    setCVoen("");
    setCPhone("");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[12px]">
      <div className="uyol-card p-4 space-y-3">
        <div className="font-bold text-[14px] text-[#1E1E1E] inline-flex items-center gap-1.5">
          <Settings2 className="w-4 h-4" /> Marşrut Soraqçası ({state.routes.length})
        </div>
        <form onSubmit={addRoute} className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 rounded-[10px] bg-[#F6F7FB]">
          <input value={rFrom} onChange={(e) => setRFrom(e.target.value)} placeholder="Çıxış *" required className="uyol-input px-2 py-1.5 bg-white" />
          <input value={rTo} onChange={(e) => setRTo(e.target.value)} placeholder="Təyinat *" required className="uyol-input px-2 py-1.5 bg-white" />
          <input type="number" value={rKm} onChange={(e) => setRKm(e.target.value)} placeholder="km" className="uyol-input px-2 py-1.5 bg-white" />
          <input type="number" step="0.5" value={rDays} onChange={(e) => setRDays(e.target.value)} placeholder="Gün" className="uyol-input px-2 py-1.5 bg-white" />
          <button type="submit" disabled={saving} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
            + Əlavə Et
          </button>
        </form>
        <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
          {state.routes.map((rt) => (
            <div key={rt.id} className="p-2.5 rounded-[9px] border border-[#ECECF2] flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-[#1E1E1E]">{rt.from} → {rt.to}</div>
                <div className="text-[11px] text-[#64748B]">{rt.km} km · {rt.days} gün · Yol/Bərə: {Number(rt.tolls || 0) + Number(rt.ferry || 0)} $</div>
              </div>
              <button
                type="button"
                onClick={() => persist((p) => ({ ...p, routes: p.routes.filter((x) => x.id !== rt.id) }), "Marşrut silindi.")}
                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="uyol-card p-4 space-y-3">
        <div className="font-bold text-[14px] text-[#1E1E1E]">Müştərilər &amp; Sifarişçilər ({state.clients.length})</div>
        <form onSubmit={addClient} className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 rounded-[10px] bg-[#F6F7FB]">
          <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Şirkət adı *" required className="uyol-input px-2.5 py-1.5 bg-white" />
          <input value={cVoen} onChange={(e) => setCVoen(e.target.value)} placeholder="VÖEN" className="uyol-input px-2.5 py-1.5 bg-white font-mono" />
          <div className="flex gap-1.5">
            <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="Telefon" className="uyol-input flex-1 px-2 py-1.5 bg-white" />
            <button type="submit" disabled={saving} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </form>
        <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
          {state.clients.map((c, idx) => (
            <div key={idx} className="p-2.5 rounded-[9px] border border-[#ECECF2] flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-[#1E1E1E]">{c.name}</div>
                <div className="text-[11px] text-[#64748B]">VÖEN: {c.voen || "—"} · {c.phone || "—"}</div>
              </div>
              <button
                type="button"
                onClick={() => persist((p) => ({ ...p, clients: p.clients.filter((_, i) => i !== idx) }), "Müştəri silindi.")}
                className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

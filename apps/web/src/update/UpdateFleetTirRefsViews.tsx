"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  ExternalLink,
  Globe2,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
  Truck,
  UserCheck,
} from "lucide-react";
import { PERMIT_STATUS_OPTIONS, TIR_STATUS_OPTIONS, useUpdateRoadState } from "./useUpdateRoadState";
import { useHrDrivers } from "./useHrDrivers";
import { useCompanyContext } from "@/erp/CompanyContext";

function daysUntilDate(d?: string): number | null {
  if (!d) return null;
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return null;
  return Math.ceil((dt.getTime() - Date.now()) / 86400000);
}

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
   5A. UPDATE: AVTOPARK & SÜRÜCÜLƏR STATİSTİKASI (Yalnız "Ümumi & Statistika")
   ============================================================================ */
export function UpdateFleetStatsOverview({ onNotify }: { onNotify: (msg: string) => void }) {
  const { state } = useUpdateRoadState(onNotify);
  const { drivers: hrDrivers, loading: hrLoading } = useHrDrivers();

  const stats = useMemo(() => {
    const ownTrucks = state.trucks.filter((v) => !v.own || v.own === "oz").length;
    const partnerTrucks = state.trucks.filter((v) => v.own === "ortaq").length;
    const extTrucks = state.trucks.filter((v) => v.own === "kenar").length;
    const totalTon = state.trailers.reduce((s, tr) => s + Number(tr.ton || 0), 0);

    const hrAvailable = hrDrivers.filter((d) => d.can_dispatch && d.driver_status === "available").length;
    const hrOnTrip = hrDrivers.filter((d) => d.driver_status === "on_trip").length;
    const hrBlocked = hrDrivers.filter((d) => !d.can_dispatch || d.driver_status === "blocked_docs").length;
    const hrAdr = hrDrivers.filter((d) => d.has_adr).length;

    const expiringAlerts: Array<{ who: string; doc: string; days: number; date: string }> = [];
    for (const v of state.trucks) {
      for (const [k, lbl] of [
        ["tex", "Texniki baxış"],
        ["sig", "Sığorta"],
        ["adr", "ADR"],
      ] as const) {
        const d = daysUntilDate(v.docs?.[k]);
        if (d !== null && d <= 30) expiringAlerts.push({ who: v.plate, doc: lbl, days: d, date: v.docs[k] });
      }
    }
    for (const dr of hrDrivers) {
      for (const [val, lbl] of [
        [dr.license_expiry, "Sürücülük vəsiqəsi"],
        [dr.tachograph_expiry, "Taxoqraf"],
        [dr.medical_expiry, "Tibbi arayış"],
        [dr.visa_expiry, "Viza"],
      ] as const) {
        const d = daysUntilDate(val);
        if (d !== null && d <= 30) expiringAlerts.push({ who: `${dr.full_name} (HR)`, doc: lbl, days: d, date: val });
      }
    }

    return {
      ownTrucks,
      partnerTrucks,
      extTrucks,
      totalTon,
      hrAvailable,
      hrOnTrip,
      hrBlocked,
      hrAdr,
      expiringAlerts,
    };
  }, [state.trucks, state.trailers, hrDrivers]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="uyol-card p-4">
          <div className="text-[11px] font-semibold text-[#64748B]">Dartıcılar</div>
          <div className="text-[24px] font-extrabold text-[#1E1E1E]">{state.trucks.length}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Öz: {stats.ownTrucks} · Partnyor: {stats.partnerTrucks} · Kənar: {stats.extTrucks}
          </div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] font-semibold text-[#64748B]">Qoşqular</div>
          <div className="text-[24px] font-extrabold text-[#0284C7]">{state.trailers.length}</div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Cəmi tutum: {stats.totalTon} ton</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] font-semibold text-[#64748B]">Sürücülər (İnsan Resursları · HR)</div>
          <div className="text-[24px] font-extrabold text-emerald-700">
            {hrLoading ? "…" : hrDrivers.length}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            Müsait: {stats.hrAvailable} · Reysdə: {stats.hrOnTrip} · ADR: {stats.hrAdr}
          </div>
        </div>
        <div className="uyol-card p-4 bg-[#1E1E1E] text-white">
          <div className="text-[11px] font-semibold text-[#DDF32C]">Sənəd &amp; Uyğunluq Nəzarəti</div>
          <div className="text-[24px] font-extrabold">{stats.expiringAlerts.length + stats.hrBlocked}</div>
          <div className="text-[11px] text-[#CFCFD8] mt-0.5">
            {stats.hrBlocked > 0 ? `${stats.hrBlocked} HR sürücü bloklu · ` : ""}30 gün içində bitən sənədlər
          </div>
        </div>
      </div>

      {stats.expiringAlerts.length > 0 && (
        <div className="uyol-card p-4 space-y-2">
          <div className="font-bold text-[13px] text-[#1E1E1E] inline-flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Müddəti Bitmiş / 30 Gün İçində Bitəcək Sənədlər ({stats.expiringAlerts.length})</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[12px]">
            {stats.expiringAlerts.map((a, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-[9px] border ${
                  a.days <= 0 ? "bg-red-50 border-red-200 text-red-900" : "bg-amber-50 border-amber-200 text-amber-950"
                }`}
              >
                <div className="font-bold">{a.who} · {a.doc}</div>
                <div className="text-[11px]">
                  {a.days <= 0 ? `Vaxtı ${Math.abs(a.days)} gün əvvəl bitib` : `${a.days} gün qalıb`} ({a.date})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   5B. UPDATE: AVTOPARK & SÜRÜCÜLƏR ("İş Tapşırıqları" — Dartıcı, Qoşqu, HR Sürücü)
   ============================================================================ */
export function UpdateFleetDriversView({
  onOpenHr,
  onNotify,
}: {
  onOpenHr?: () => void;
  onNotify: (msg: string) => void;
}) {
  const { state, saving, persist } = useUpdateRoadState(onNotify);
  const { companies, defaultCompany, getCompanyById } = useCompanyContext();
  const {
    drivers: hrDrivers,
    loading: hrLoading,
    saving: hrSaving,
    error: hrError,
    reload: reloadHr,
    createHrDriver,
  } = useHrDrivers(onNotify);

  const [vPlate, setVPlate] = useState("");
  const [vBrand, setVBrand] = useState("Mercedes-Benz Actros");
  const [vOwn, setVOwn] = useState("oz");
  const [vOwnerCompanyId, setVOwnerCompanyId] = useState("");
  const [vSig, setVSig] = useState("");

  const [tPlate, setTPlate] = useState("");
  const [tType, setTType] = useState("Tent 92m³");
  const [tTon, setTTon] = useState("22");

  // HR Driver quick-create inputs
  const [dFirst, setDFirst] = useState("");
  const [dLast, setDLast] = useState("");
  const [dPhone, setDPhone] = useState("");
  const [dLicNo, setDLicNo] = useState("");
  const [dVes, setDVes] = useState("");
  const [dAdr, setDAdr] = useState(false);

  const addTruck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vPlate.trim()) return;
    const ownerCid = vOwnerCompanyId || defaultCompany?.id || "";
    await persist((prev) => ({
      ...prev,
      trucks: [
        {
          plate: vPlate.trim().toUpperCase(),
          own: vOwn,
          ownerCompanyId: ownerCid,
          brand: vBrand.trim(),
          model: "",
          active: true,
          docs: { sig: vSig },
        },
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

  const addHrDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dFirst.trim() || !dLast.trim() || !dPhone.trim()) {
      onNotify("Sürücünün Ad, Soyad və Telefon məlumatlarını daxil edin.");
      return;
    }
    const created = await createHrDriver({
      first_name: dFirst,
      last_name: dLast,
      phone: dPhone,
      license_number: dLicNo,
      license_expiry: dVes,
      has_adr: dAdr,
    });
    if (created) {
      setDFirst("");
      setDLast("");
      setDPhone("");
      setDLicNo("");
      setDVes("");
      setDAdr(false);
    }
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
          {companies.length > 1 && (
            <select
              value={vOwnerCompanyId || defaultCompany?.id || ""}
              onChange={(e) => setVOwnerCompanyId(e.target.value)}
              title="Balans sahibi şirkət (Inter-company avtomatik tanınır)"
              className="uyol-input w-full px-2.5 py-1.5 bg-white"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  Balans sahibi: {c.short_name || c.name} ({c.code})
                </option>
              ))}
            </select>
          )}
          <button type="submit" disabled={saving} className="uyol-btn-primary w-full py-1.5 font-bold cursor-pointer">
            + Dartıcı Əlavə Et
          </button>
        </form>
        <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
          {state.trucks.map((v) => {
            const ownerComp = getCompanyById(v.ownerCompanyId);
            return (
              <div key={v.plate} className="p-2.5 rounded-[9px] border border-[#ECECF2] flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-bold text-[#1E1E1E]">{v.plate}</span>
                    {companies.length > 1 && ownerComp && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold bg-[#F2F2F7] text-[#1E1E1E] border"
                        style={{ borderColor: ownerComp.color }}
                      >
                        {ownerComp.code}
                      </span>
                    )}
                  </div>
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
            );
          })}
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
        <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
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

      {/* Sürücülər — CANLI İNSAN RESURSLARI (04-HR) SİNXRONU */}
      <div className="uyol-card p-4 space-y-3 border-emerald-200">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-[14px] text-[#1E1E1E] inline-flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-emerald-600" />
            <span>Sürücülər ({hrDrivers.length})</span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-extrabold">
              HR Canlı
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={reloadHr}
              title="HR servisindən yenilə"
              className="p-1.5 rounded-lg bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${hrLoading ? "animate-spin" : ""}`} />
            </button>
            {onOpenHr && (
              <button
                type="button"
                onClick={onOpenHr}
                title="İnsan Resursları servisində aç"
                className="px-2 py-1 rounded-lg bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>HR</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Add Driver directly into HR (04-hr) */}
        <form onSubmit={addHrDriver} className="space-y-2 p-3 rounded-[10px] bg-emerald-50/60 border border-emerald-200/70">
          <div className="text-[10.5px] font-bold text-emerald-900">
            Yeni sürücü birbaşa İnsan Resursları (HR) bazasına əlavə olunur
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={dFirst} onChange={(e) => setDFirst(e.target.value)} placeholder="Ad *" required className="uyol-input px-2.5 py-1.5 bg-white" />
            <input value={dLast} onChange={(e) => setDLast(e.target.value)} placeholder="Soyad *" required className="uyol-input px-2.5 py-1.5 bg-white" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={dPhone} onChange={(e) => setDPhone(e.target.value)} placeholder="Telefon (+994...) *" required className="uyol-input px-2.5 py-1.5 bg-white" />
            <input value={dLicNo} onChange={(e) => setDLicNo(e.target.value)} placeholder="Vəsiqə №" className="uyol-input px-2.5 py-1.5 bg-white font-mono" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <input type="date" value={dVes} onChange={(e) => setDVes(e.target.value)} title="Vəsiqə bitmə tarixi" className="uyol-input flex-1 px-2 py-1.5 bg-white" />
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
              <input type="checkbox" checked={dAdr} onChange={(e) => setDAdr(e.target.checked)} className="accent-[#1E1E1E]" />
              <span>ADR</span>
            </label>
          </div>
          <button type="submit" disabled={hrSaving} className="uyol-btn-primary w-full py-1.5 font-bold cursor-pointer">
            + HR-a Sürücü Əlavə Et
          </button>
        </form>

        {hrError && (
          <div className="p-2.5 rounded-[9px] bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
            ⚠ {hrError}
          </div>
        )}

        <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
          {hrLoading && hrDrivers.length === 0 ? (
            <div className="py-6 text-center text-[#64748B]">İnsan Resurslarından sürücülər yüklənir...</div>
          ) : hrDrivers.length === 0 ? (
            <div className="py-6 text-center text-[#64748B]">
              İnsan Resursları (HR) bazasında hələ sürücü yoxdur. Yuxarıdakı formadan əlavə edin.
            </div>
          ) : (
            hrDrivers.map((d) => (
              <div key={d.id} className="p-2.5 rounded-[9px] border border-[#ECECF2] bg-white space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-[#1E1E1E] truncate">
                    {d.full_name}
                    <span className="ml-1.5 font-mono text-[10px] text-[#64748B]">{d.employee_code}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                      !d.can_dispatch
                        ? "bg-red-100 text-red-800"
                        : d.driver_status === "on_trip"
                          ? "bg-sky-100 text-sky-900"
                          : "bg-emerald-100 text-emerald-900"
                    }`}
                  >
                    {!d.can_dispatch ? "Bloklu" : d.driver_status === "on_trip" ? "Reysdə" : "Müsait"}
                  </span>
                </div>
                <div className="text-[11px] text-[#64748B] flex flex-wrap gap-x-2 gap-y-0.5">
                  <span>{d.phone || "—"}</span>
                  <span>· {d.license_categories}</span>
                  {d.license_expiry && <span>· Vəsiqə: {d.license_expiry}</span>}
                  {d.has_adr && <span className="text-amber-700 font-bold">· ADR ✓</span>}
                  {d.assigned_vehicle_plate && (
                    <span className="font-mono text-[#1E1E1E] font-semibold">· {d.assigned_vehicle_plate}</span>
                  )}
                </div>
                {d.compliance_issues.length > 0 && (
                  <div className="text-[10.5px] text-red-700 font-semibold inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> {d.compliance_issues[0]}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   6. UPDATE: MARŞRUTLAR & MÜŞTƏRİLƏR (Soraqçalar & Kataloq)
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

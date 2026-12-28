"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  FileText,
  Percent,
  RotateCcw,
  Save,
  ShieldCheck,
} from "lucide-react";
import {
  getTripFinancials,
  getTripLegs,
  type UpdateRoadState,
} from "./useUpdateRoadState";
import { useHrDrivers } from "./useHrDrivers";

export interface StageWorkbenchProps {
  trip: any;
  state: UpdateRoadState;
  saving: boolean;
  updateTrip: (fn: (t: any) => any, msg?: string) => Promise<boolean>;
  onPersistState: (fn: (prev: UpdateRoadState) => UpdateRoadState, msg?: string) => Promise<boolean>;
  onCompleteAndNext: (stageIdx: number, markDone: boolean) => Promise<void>;
  onOpenNewVehicle?: () => void;
  onNotify: (msg: string) => void;
}

function SubStepBar({
  steps,
  activeIdx,
  onSelect,
}: {
  steps: Array<{ id: string; title: string; done: boolean }>;
  activeIdx: number;
  onSelect: (idx: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-[#ECECF2]">
      {steps.map((st, idx) => {
        const active = idx === activeIdx;
        return (
          <React.Fragment key={st.id}>
            <button
              type="button"
              onClick={() => onSelect(idx)}
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1.5 border transition-all cursor-pointer ${
                active
                  ? "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
                  : st.done
                    ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                    : "bg-white border-[#DDE1EE] text-[#475569] hover:border-[#1E1E1E]"
              }`}
            >
              <span
                className={`w-4.5 h-4.5 rounded-full text-[10px] font-extrabold inline-flex items-center justify-center ${
                  st.done
                    ? "bg-emerald-600 text-white"
                    : active
                      ? "bg-[#DDF32C] text-[#1E1E1E]"
                      : "bg-[#F2F2F7] text-[#64748B]"
                }`}
              >
                {st.done ? <Check className="w-3 h-3 stroke-[3]" /> : idx + 1}
              </span>
              <span>{st.title}</span>
            </button>
            {idx < steps.length - 1 && <span className="w-3 h-[2px] bg-[#E2E5EE]" />}
          </React.Fragment>
        );
      })}
    </div>
  );
}

/* ============================================================================
   STAGE 0 (1. SİFARİŞ): Müştəri Sorğusu, Yük & Marşrut Təsdiqi, Kommersiya Təklifi
   ============================================================================ */
function StageOrderWorkbench({ trip, state, saving, updateTrip, onCompleteAndNext }: StageWorkbenchProps) {
  const [sub, setSub] = useState(0);
  const docs = trip.docs || {};
  const reqF = docs.req?.f || {};
  const tekF = docs.tek?.f || {};

  const [client, setClient] = useState(trip.client || "");
  const [clientType, setClientType] = useState(trip.clientType || "sirket");
  const [snd, setSnd] = useState(trip.snd || trip.client || "");
  const [rcv, setRcv] = useState(trip.rcv || "");
  const [from, setFrom] = useState(trip.from || "");
  const [to, setTo] = useState(trip.to || "");
  const [via, setVia] = useState(trip.via || "");
  const [loadDate, setLoadDate] = useState(trip.load || "");
  const [reqDate, setReqDate] = useState(reqF.dt || trip.tl?.[0]?.date || new Date().toISOString().slice(0, 10));

  const [cargoName, setCargoName] = useState(trip.cargo?.name || "");
  const [cargoKg, setCargoKg] = useState(String(trip.cargo?.kg ?? 0));
  const [cargoM3, setCargoM3] = useState(String(trip.cargo?.m3 ?? 0));
  const [cargoPcs, setCargoPcs] = useState(String(trip.cargo?.pcs ?? 0));
  const [cargoPack, setCargoPack] = useState(trip.cargo?.pack || "Paleta");
  const [cargoType, setCargoType] = useState(trip.cargo?.type || "FTL");
  const [cargoTemp, setCargoTemp] = useState(trip.cargo?.temp || "Adi");
  const [cargoAdr, setCargoAdr] = useState(Boolean(trip.cargo?.adr));

  const [tekNo, setTekNo] = useState(tekF.no || `TK-${trip.id}`);
  const [tekDate, setTekDate] = useState(tekF.dt || new Date().toISOString().slice(0, 10));
  const [tekNote, setTekNote] = useState(tekF.note || "");

  const steps = [
    { id: "req", title: "Müştəri Sorğusu & Marşrut", done: Boolean(trip.client && trip.from && trip.to) },
    { id: "cargo", title: "Yük Parametrləri (Çəki / Həcm / ADR)", done: Boolean(trip.cargo?.name && Number(trip.cargo?.kg) > 0) },
    { id: "tek", title: "Kommersiya Təklifi", done: Boolean(docs.tek?.got) },
  ];

  const saveOrderStep = async (markTekDone = false) => {
    await updateTrip((t) => ({
      ...t,
      client: client.trim(),
      clientType,
      snd: snd.trim(),
      rcv: rcv.trim(),
      from: from.trim(),
      to: to.trim(),
      via: via.trim(),
      load: loadDate,
      cargo: {
        ...(t.cargo || {}),
        name: cargoName.trim(),
        kg: Number(cargoKg || 0),
        m3: Number(cargoM3 || 0),
        pcs: Number(cargoPcs || 0),
        pack: cargoPack,
        type: cargoType,
        temp: cargoTemp,
        adr: cargoAdr,
      },
      docs: {
        ...(t.docs || {}),
        req: { ...(t.docs?.req || {}), got: true, date: reqDate, f: { dt: reqDate } },
        ...(markTekDone || docs.tek?.got
          ? { tek: { ...(t.docs?.tek || {}), got: true, date: tekDate, f: { no: tekNo, dt: tekDate, note: tekNote } } }
          : {}),
      },
    }), "Sifariş və yük məlumatları yadda saxlanıldı ✓");
  };

  const isDone = Boolean(trip.tl?.[0]?.done);

  return (
    <div className="space-y-4 text-[12.5px]">
      <SubStepBar steps={steps} activeIdx={sub} onSelect={setSub} />

      {sub === 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Sifarişçi (Müştəri) *</label>
            <input value={client} list="prep-clients" onChange={(e) => setClient(e.target.value)} className="uyol-input w-full px-3 py-2" />
            <datalist id="prep-clients">
              {state.clients.map((c, i) => (
                <option key={i} value={c.name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Müştəri Növü</label>
            <select value={clientType} onChange={(e) => setClientType(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
              <option value="sirket">Hüquqi şəxs (Şirkət · Müqavilə/İnvoice)</option>
              <option value="fiziki">Fiziki şəxs (WhatsApp razılaşması · Nağd)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Sorğu Tarixi</label>
            <input type="date" value={reqDate} onChange={(e) => setReqDate(e.target.value)} className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Göndərən (CMR Xana 1)</label>
            <input value={snd} onChange={(e) => setSnd(e.target.value)} placeholder="Göndərən şirkət/ünvan" className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Alan (CMR Xana 2)</label>
            <input value={rcv} onChange={(e) => setRcv(e.target.value)} placeholder="Yükü qəbul edən şirkət/ünvan" className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Planlanan Yükləmə Tarixi</label>
            <input type="date" value={loadDate} onChange={(e) => setLoadDate(e.target.value)} className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Haradan (Çıxış) *</label>
            <input value={from} onChange={(e) => setFrom(e.target.value)} className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Haraya (Təyinat) *</label>
            <input value={to} onChange={(e) => setTo(e.target.value)} className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Tranzit / Sərhəd Yolu</label>
            <input value={via} onChange={(e) => setVia(e.target.value)} placeholder="məs: Qırmızı Körpü · Sarp" className="uyol-input w-full px-3 py-2" />
          </div>
        </div>
      )}

      {sub === 1 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükün adı *</label>
              <input value={cargoName} onChange={(e) => setCargoName(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Brutto Çəki (kq)</label>
              <input type="number" step="any" value={cargoKg} onChange={(e) => setCargoKg(e.target.value)} className="uyol-input w-full px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Həcm (m³)</label>
              <input type="number" step="any" value={cargoM3} onChange={(e) => setCargoM3(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yer / Palet Sayı</label>
              <input type="number" value={cargoPcs} onChange={(e) => setCargoPcs(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Qablaşma</label>
              <select value={cargoPack} onChange={(e) => setCargoPack(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                {["Paleta", "Qutu", "Rulon", "Paket", "Kisə", "Bağlama (bunt)", "Çəllək", "Big-bag", "Konteyner", "Ədəd"].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıma Tipi</label>
              <select value={cargoType} onChange={(e) => setCargoType(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="FTL">FTL (Tam maşın)</option>
                <option value="LTL">LTL (Yığma / Qrupaj)</option>
                <option value="REF">Refrijerator</option>
                <option value="KONT">Konteyner (40&apos;HC / 20&apos;)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Temperatur Rejimi</label>
              <select value={cargoTemp} onChange={(e) => setCargoTemp(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="Adi">Adi temperatur</option>
                <option value="Soyuq (+2…+8)">Soyuq (+2…+8°C)</option>
                <option value="Dondurulmuş (−18)">Dondurulmuş (−18°C)</option>
              </select>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-[9px] bg-amber-50 border border-amber-200 cursor-pointer font-semibold text-amber-950">
            <input type="checkbox" checked={cargoAdr} onChange={(e) => setCargoAdr(e.target.checked)} className="w-4 h-4 accent-[#1E1E1E]" />
            <span>Təhlükəli yük (ADR) — xüsusi sürücü şəhadətnaməsi və ADR avadanlığı tələb olunur</span>
          </label>
        </div>
      )}

      {sub === 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Kommersiya Təklifi №</label>
            <input value={tekNo} onChange={(e) => setTekNo(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Təklif Tarixi</label>
            <input type="date" value={tekDate} onChange={(e) => setTekDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Təklif Qeydi</label>
            <input value={tekNote} onChange={(e) => setTekNote(e.target.value)} placeholder="Şərtlər, etibarlılıq..." className="uyol-input w-full px-3 py-2 bg-white" />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button type="button" disabled={saving} onClick={() => saveOrderStep(true)} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
              ✓ Təklif Göndərildi Qeyd Et
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
        <button type="button" disabled={saving} onClick={() => saveOrderStep(false)} className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Save className="w-3.5 h-3.5" /> Dəyişiklikləri Saxla
        </button>
        <div className="flex items-center gap-2">
          {sub < steps.length - 1 && (
            <button type="button" onClick={() => setSub(sub + 1)} className="uyol-btn-secondary px-3.5 py-2 font-bold cursor-pointer">
              Növbəti addım →
            </button>
          )}
          {isDone ? (
            <button type="button" disabled={saving} onClick={() => onCompleteAndNext(0, false)} className="px-4 py-2 rounded-[10px] border border-amber-300 bg-amber-50 text-amber-950 font-bold inline-flex items-center gap-1 cursor-pointer">
              <RotateCcw className="w-3.5 h-3.5" /> Yenidən aç
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                await saveOrderStep(false);
                await onCompleteAndNext(0, true);
              }}
              className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Sifariş Təsdiqləndi ✓
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   STAGE 1 (2. MAŞIN): Nəqliyyat & Sürücü, Daşıyıcıya Sifariş, Sürücü & Maşın Sənədləri
   ============================================================================ */
function StageVehiclePrepWorkbench({ trip, state, saving, updateTrip, onCompleteAndNext, onOpenNewVehicle }: StageWorkbenchProps) {
  const { drivers: hrDrivers } = useHrDrivers();
  const [sub, setSub] = useState(0);
  const legs = getTripLegs(trip);
  const docs = trip.docs || {};
  const v0 = (trip.veh && trip.veh[0]) || {};

  const [truck, setTruck] = useState(v0.truck || legs[0]?.vehicle || "");
  const [trailer, setTrailer] = useState(v0.trailer || "");
  const [driver, setDriver] = useState(v0.driver || legs[0]?.driver || "");
  const [kind, setKind] = useState<"oz" | "ortaq" | "kenar">(v0.kind || "oz");
  const [carrier, setCarrier] = useState(v0.carrier || legs[0]?.carrier || "UYOL Parkı");
  const [carrCost, setCarrCost] = useState(String(v0.cost ?? 0));
  const [carrCur, setCarrCur] = useState(v0.cur || trip.cur || "USD");

  const [zayNo, setZayNo] = useState(docs.zay?.f?.no || `ZF-${trip.id}`);
  const [zayDate, setZayDate] = useState(docs.zay?.f?.dt || new Date().toISOString().slice(0, 10));
  const [arrPlan, setArrPlan] = useState(docs.zay?.f?.ld || trip.load || "");
  const [dmuqNo, setDmuqNo] = useState(docs.dmuq?.f?.no || "");

  const [drvPas, setDrvPas] = useState(docs.drvdoc?.f?.pas || "");
  const [drvLic, setDrvLic] = useState(docs.drvdoc?.f?.lic || "");
  const [texNo, setTexNo] = useState(docs.tex?.f?.no || "");
  const [tapAdv, setTapAdv] = useState(docs.tap?.f?.adv || "");

  const steps = [
    { id: "assign", title: "Dartıcı, Qoşqu & Sürücü", done: Boolean(truck && driver) },
    { id: "carrier", title: "Daşıyıcıya Sifariş & Müqavilə", done: kind === "oz" || Boolean(docs.zay?.got) },
    { id: "docs", title: "Sürücü Pasportu & Texpasport", done: Boolean(docs.drvdoc?.got && docs.tex?.got) },
  ];

  const handleSelectTruck = (plate: string) => {
    setTruck(plate);
    const found = state.trucks.find((x) => x.plate === plate);
    if (found) {
      if (found.trailer) setTrailer(found.trailer);
      if (found.driver) setDriver(found.driver);
      if (found.own === "oz" || found.own === "ortaq" || found.own === "kenar") setKind(found.own);
    }
  };

  const saveVehiclePrep = async (markDocs?: "zay" | "drv") => {
    await updateTrip((t) => {
      const nextLegs = getTripLegs(t).map((lg, idx) =>
        idx === 0
          ? {
              ...lg,
              vehicle: [truck.trim(), trailer.trim()].filter(Boolean).join(" / ") || lg.vehicle,
              driver: driver.trim(),
              carrier: carrier.trim() || "UYOL Parkı",
            }
          : lg
      );
      const nextVeh = Array.isArray(t.veh) && t.veh.length ? t.veh.map((x: any) => ({ ...x })) : [{}];
      nextVeh[0] = {
        ...nextVeh[0],
        truck: truck.trim(),
        trailer: trailer.trim(),
        driver: driver.trim(),
        kind,
        carrier: carrier.trim() || "UYOL Parkı",
        cost: Number(carrCost || 0),
        cur: carrCur,
      };
      const nextDocs = { ...(t.docs || {}) };
      if (markDocs === "zay" || docs.zay?.got) {
        nextDocs.zay = { got: true, date: zayDate, f: { no: zayNo, dt: zayDate, ld: arrPlan } };
        if (dmuqNo.trim()) nextDocs.dmuq = { got: true, date: zayDate, f: { no: dmuqNo } };
      }
      if (markDocs === "drv" || docs.drvdoc?.got) {
        nextDocs.drvdoc = { got: true, date: new Date().toISOString().slice(0, 10), f: { pas: drvPas, lic: drvLic } };
        nextDocs.tex = { got: true, date: new Date().toISOString().slice(0, 10), f: { no: texNo } };
        if (tapAdv) nextDocs.tap = { got: true, date: new Date().toISOString().slice(0, 10), f: { adv: tapAdv } };
      }
      return { ...t, veh: nextVeh, legs: nextLegs, docs: nextDocs };
    }, "Nəqliyyat və sürücü məlumatları yadda saxlanıldı ✓");
  };

  // Document expiry check for selected truck/driver (HR first, fallback local)
  const selectedTruckObj = state.trucks.find((x) => x.plate === truck);
  const selectedHrDriver = hrDrivers.find((x) => x.full_name === driver);
  const selectedDriverObj = state.drivers.find((x) => x.name === driver);
  const isDone = Boolean(trip.tl?.[1]?.done);

  return (
    <div className="space-y-4 text-[12.5px]">
      <SubStepBar steps={steps} activeIdx={sub} onSelect={setSub} />

      {sub === 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Dartıcı / Nəqliyyat *</label>
              <input value={truck} list="prep-trucks" onChange={(e) => handleSelectTruck(e.target.value)} className="uyol-input w-full px-3 py-2 font-mono" />
              <datalist id="prep-trucks">
                {state.trucks.map((v) => (
                  <option key={v.plate} value={v.plate}>{v.brand} ({v.driver})</option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Qoşqu / Konteyner №</label>
              <input value={trailer} list="prep-trailers" onChange={(e) => setTrailer(e.target.value)} className="uyol-input w-full px-3 py-2 font-mono" />
              <datalist id="prep-trailers">
                {state.trailers.map((tr) => (
                  <option key={tr.plate} value={tr.plate}>{tr.type}</option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Sürücü (HR Bazası) *</label>
              <input value={driver} list="prep-drivers" onChange={(e) => setDriver(e.target.value)} className="uyol-input w-full px-3 py-2" />
              <datalist id="prep-drivers">
                {hrDrivers.map((d) => (
                  <option key={`hr-${d.id}`} value={d.full_name}>HR · {d.phone} ({d.license_categories})</option>
                ))}
                {state.drivers.map((d) => (
                  <option key={d.id || d.name} value={d.name}>{d.phone}</option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Mülkiyyət / Daşıyıcı Növü</label>
              <select value={kind} onChange={(e) => setKind(e.target.value as any)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="oz">Öz maşınımız</option>
                <option value="ortaq">Partnyor / İcarə maşın</option>
                <option value="kenar">Kənar daşıyıcı (Subpodrat)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcı Şirkət</label>
              <input value={carrier} onChange={(e) => setCarrier(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            {kind !== "oz" && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcı Qiyməti</label>
                  <input type="number" step="any" value={carrCost} onChange={(e) => setCarrCost(e.target.value)} className="uyol-input w-full px-2.5 py-2 font-bold" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Valyuta</label>
                  <select value={carrCur} onChange={(e) => setCarrCur(e.target.value)} className="uyol-input w-full px-2 py-2 bg-white">
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="AZN">AZN</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {(selectedTruckObj || selectedHrDriver || selectedDriverObj) && (
            <div className="p-3 rounded-[10px] bg-emerald-50 border border-emerald-200 text-[11.5px] flex flex-wrap items-center gap-3 text-emerald-950">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              {selectedTruckObj && (
                <span>
                  <b>{selectedTruckObj.plate}</b>: Tex.baxış {selectedTruckObj.docs?.tex || "—"} · Sığorta {selectedTruckObj.docs?.sig || "—"}
                </span>
              )}
              {selectedHrDriver ? (
                <span>
                  <b>{selectedHrDriver.full_name} (HR)</b>: Vəsiqə {selectedHrDriver.license_expiry || "—"} · Viza {selectedHrDriver.visa_expiry || "—"}{selectedHrDriver.has_adr ? " · ADR ✓" : ""}
                </span>
              ) : selectedDriverObj ? (
                <span>
                  <b>{selectedDriverObj.name}</b>: Vəsiqə {selectedDriverObj.docs?.ves || "—"} · Viza {selectedDriverObj.docs?.viz || "—"}
                </span>
              ) : null}
            </div>
          )}

          {onOpenNewVehicle && (
            <div className="text-[11.5px] text-[#64748B] flex items-center gap-2">
              <span>Multimodal reysdirsə (yolda başqa TIR, Qatar, Gəmi, Bərə, Hava əlavə etmək üçün):</span>
              <button type="button" onClick={onOpenNewVehicle} className="font-bold text-[#0284C7] hover:underline cursor-pointer">
                + Yeni Nəqliyyata Keçid →
              </button>
            </div>
          )}
        </div>
      )}

      {sub === 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcıya Sifariş № (Zayavka)</label>
            <input value={zayNo} onChange={(e) => setZayNo(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Sifariş Tarixi</label>
            <input type="date" value={zayDate} onChange={(e) => setZayDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Maşının Yükləməyə Gəlmə Tarixi</label>
            <input type="date" value={arrPlan} onChange={(e) => setArrPlan(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcı Müqaviləsi №</label>
            <input value={dmuqNo} onChange={(e) => setDmuqNo(e.target.value)} placeholder="məs: DM-2026/14" className="uyol-input w-full px-3 py-2 bg-white font-mono" />
          </div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
            <button type="button" disabled={saving} onClick={() => saveVehiclePrep("zay")} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
              ✓ Daşıyıcı Sifarişini Təsdiqlə
            </button>
          </div>
        </div>
      )}

      {sub === 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Sürücünün Xarici Pasport №</label>
            <input value={drvPas} onChange={(e) => setDrvPas(e.target.value)} placeholder="C01234567" className="uyol-input w-full px-3 py-2 bg-white font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Sürücülük Vəsiqəsi №</label>
            <input value={drvLic} onChange={(e) => setDrvLic(e.target.value)} placeholder="AZ-CE-48210" className="uyol-input w-full px-3 py-2 bg-white font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Dartıcı / Qoşqu Texpasport №</label>
            <input value={texNo} onChange={(e) => setTexNo(e.target.value)} placeholder="TP-99101" className="uyol-input w-full px-3 py-2 bg-white font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Tapşırıq Avansı (USD)</label>
            <input type="number" step="any" value={tapAdv} onChange={(e) => setTapAdv(e.target.value)} placeholder="0" className="uyol-input w-full px-3 py-2 bg-white" />
          </div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
            <button type="button" disabled={saving} onClick={() => saveVehiclePrep("drv")} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
              ✓ Sürücü &amp; Texpasport Yoxlanıldı
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
        <button type="button" disabled={saving} onClick={() => saveVehiclePrep()} className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Save className="w-3.5 h-3.5" /> Yadda Saxla
        </button>
        <div className="flex items-center gap-2">
          {sub < steps.length - 1 && (
            <button type="button" onClick={() => setSub(sub + 1)} className="uyol-btn-secondary px-3.5 py-2 font-bold cursor-pointer">
              Növbəti addım →
            </button>
          )}
          {isDone ? (
            <button type="button" disabled={saving} onClick={() => onCompleteAndNext(1, false)} className="px-4 py-2 rounded-[10px] border border-amber-300 bg-amber-50 text-amber-950 font-bold inline-flex items-center gap-1 cursor-pointer">
              <RotateCcw className="w-3.5 h-3.5" /> Yenidən aç
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                await saveVehiclePrep();
                await onCompleteAndNext(1, true);
              }}
              className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Maşın &amp; Sürücü Hazırdır ✓
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   STAGE 2 (3. QİYMƏT): Qiymət + ƏDV, Hesablaşma Sxemi (Avans/Nağd/Qarışıq), Gözləmə Şərti
   ============================================================================ */
function StagePriceWorkbench({ trip, saving, updateTrip, onCompleteAndNext }: StageWorkbenchProps) {
  const [sub, setSub] = useState(0);
  const dp = trip.dp || {};
  const fin = getTripFinancials(trip);

  const [price, setPrice] = useState(String(trip.price ?? 0));
  const [cur, setCur] = useState(trip.cur || "USD");
  const [vatMode, setVatMode] = useState<"0" | "18" | "exempt">(dp.vatMode || "0");
  const [bill, setBill] = useState<"one" | "adv" | "cash">(trip.bill || "adv");
  const [advPct, setAdvPct] = useState(String(trip.advPct ?? 50));
  const [pdays, setPdays] = useState(String(dp.pdays ?? 15));
  const [pm, setPm] = useState<"Köçürmə" | "Nağd" | "Qarışıq">(dp.pm || "Köçürmə");
  const [mixPct, setMixPct] = useState(String(dp.mixPct ?? 50));

  const [waitH, setWaitH] = useState(String(dp.waitH ?? 48));
  const [waitRate, setWaitRate] = useState(String(dp.wait ?? 100));
  const [waitCur, setWaitCur] = useState(dp.waitCur || trip.cur || "USD");
  const [priceDt, setPriceDt] = useState(trip.docs?.price?.f?.dt || new Date().toISOString().slice(0, 10));

  const numPrice = Number(price || 0);
  const vatPct = vatMode === "18" ? 18 : 0;
  const vatAmt = Math.round(((numPrice * vatPct) / 100) * 100) / 100;
  const advAmt = bill === "one" ? 0 : Math.round(((numPrice * Number(advPct || 0)) / 100) * 100) / 100;
  const restAmt = Math.max(0, Math.round((numPrice - advAmt) * 100) / 100);
  const mixTransfer = Math.round(((numPrice * Number(mixPct || 0)) / 100) * 100) / 100;

  const steps = [
    { id: "price", title: "Müştəri Qiyməti & ƏDV", done: numPrice > 0 },
    { id: "scheme", title: "Hesablaşma & Avans Sxemi", done: Boolean(trip.bill || dp.pm) },
    { id: "wait", title: "Gözləmə (Demeraj) Şərti", done: Boolean(dp.waitH || dp.wait) },
  ];

  const savePriceStage = async () => {
    await updateTrip((t) => ({
      ...t,
      price: Number(price || 0),
      cur,
      bill,
      advPct: bill === "one" ? 0 : Number(advPct || 0),
      dp: {
        ...(t.dp || {}),
        vatMode,
        vat: vatPct,
        pdays: Number(pdays || 0),
        pm,
        mixPct: Number(mixPct || 50),
        waitH: Number(waitH || 48),
        wait: Number(waitRate || 100),
        waitCur,
      },
      docs: {
        ...(t.docs || {}),
        price: { got: true, date: priceDt, f: { dt: priceDt } },
      },
    }), "Qiymət, ƏDV və ödəniş şərtləri yadda saxlanıldı ✓");
  };

  const isDone = Boolean(trip.tl?.[2]?.done);

  return (
    <div className="space-y-4 text-[12.5px]">
      <SubStepBar steps={steps} activeIdx={sub} onSelect={setSub} />

      {sub === 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Müştəri Qiyməti (Ümumi) *</label>
              <input type="number" step="any" value={price} onChange={(e) => setPrice(e.target.value)} className="uyol-input w-full px-3 py-2 text-[16px] font-extrabold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Valyuta</label>
              <select value={cur} onChange={(e) => setCur(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="AZN">AZN (₼)</option>
                <option value="TRY">TRY (₺)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Qiymət Təsdiq Tarixi</label>
              <input type="date" value={priceDt} onChange={(e) => setPriceDt(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
          </div>

          <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] space-y-2">
            <div className="font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
              <Percent className="w-3.5 h-3.5 text-[#0284C7]" /> ƏDV Rejimi
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ["0", "0% (Beynəlxalq daşıma)"],
                  ["18", "18% (Ölkədaxili / Standart)"],
                  ["exempt", "ƏDV-dən azad"],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setVatMode(m)}
                  className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-bold border cursor-pointer ${
                    vatMode === m ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]" : "bg-white border-[#D8DCE6] text-[#333333]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
              <span className="ml-auto text-[12px] text-[#555555]">
                ƏDV: <b>{vatAmt} {cur}</b> · Yekun (ƏDV daxil): <b className="text-[#1E1E1E]">{(numPrice + vatAmt).toLocaleString()} {cur}</b> · Təxmini xalis: <b className="text-emerald-700">{(numPrice - fin.costs).toLocaleString()} {cur}</b>
              </span>
            </div>
          </div>
        </div>
      )}

      {sub === 1 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                ["adv", "Avans + Qalıq", "Yükləmədə avans, CMR-dən sonra qalıq"],
                ["one", "Bir İnvoice (100% sonra)", "Boşaltma & imzalı CMR-dən sonra tam"],
                ["cash", "Nağd hissə + İnvoice", "Yükləmədə nağd, qalıq köçürmə ilə"],
              ] as const
            ).map(([k, title, desc]) => (
              <button
                key={k}
                type="button"
                onClick={() => setBill(k)}
                className={`p-3 rounded-[11px] border text-left cursor-pointer transition-all ${
                  bill === k ? "bg-[#F5FBD1] border-[#1E1E1E] ring-1 ring-[#1E1E1E]" : "bg-white border-[#DDE1EE] hover:border-[#1E1E1E]"
                }`}
              >
                <div className="font-extrabold text-[#1E1E1E]">{title}</div>
                <div className="text-[11px] text-[#555555] mt-0.5">{desc}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {bill !== "one" && (
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">
                  {bill === "cash" ? "Nağd hissə (%)" : "Avans faizi (%)"}
                </label>
                <div className="flex items-center gap-2">
                  <input type="number" min="0" max="100" value={advPct} onChange={(e) => setAdvPct(e.target.value)} className="uyol-input w-24 px-3 py-2 font-bold" />
                  <span className="text-[12px] font-bold text-[#1E1E1E]">= {advAmt.toLocaleString()} {cur}</span>
                </div>
              </div>
            )}
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Qalıq ödəniş müddəti (CMR sonrası gün)</label>
              <input type="number" min="0" value={pdays} onChange={(e) => setPdays(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Ödəniş üsulu</label>
              <select value={pm} onChange={(e) => setPm(e.target.value as any)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="Köçürmə">Bank Köçürməsi</option>
                <option value="Nağd">Nağd</option>
                <option value="Qarışıq">Qarışıq (Köçürmə + Nağd)</option>
              </select>
            </div>
          </div>

          {pm === "Qarışıq" && (
            <div className="p-3 rounded-[10px] bg-[#F6F7FB] flex flex-wrap items-center gap-3 text-[12px]">
              <span className="font-bold">Köçürmə payı (%):</span>
              <input type="number" min="0" max="100" value={mixPct} onChange={(e) => setMixPct(e.target.value)} className="uyol-input w-20 px-2.5 py-1 bg-white font-bold" />
              <span>Köçürmə: <b>{mixTransfer.toLocaleString()} {cur}</b> · Nağd: <b>{(numPrice - mixTransfer).toLocaleString()} {cur}</b></span>
            </div>
          )}

          <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E4E7F0] text-[12px] text-[#334155]">
            <b>Sənəddə belə yazılacaq:</b>{" "}
            {bill === "one"
              ? `Ödəniş: ${numPrice} ${cur} bir invoice əsasında (${pm.toLowerCase()}) imzalı CMR təqdim edildikdən sonra ${pdays} gün ərzində.`
              : `Avans ${advPct}% (${advAmt} ${cur}) yükləmə zamanı; qalıq ${restAmt} ${cur} imzalı CMR-dən sonra ${pdays} gün ərzində (${pm.toLowerCase()}).`}
          </div>
        </div>
      )}

      {sub === 2 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Pulsuz gözləmə müddəti (saat)</label>
              <input type="number" min="0" value={waitH} onChange={(e) => setWaitH(e.target.value)} className="uyol-input w-full px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Hər əlavə gün üçün gözləmə haqqı</label>
              <input type="number" step="any" min="0" value={waitRate} onChange={(e) => setWaitRate(e.target.value)} className="uyol-input w-full px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Valyuta</label>
              <select value={waitCur} onChange={(e) => setWaitCur(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="AZN">AZN</option>
              </select>
            </div>
          </div>
          <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E4E7F0] text-[12px] text-[#334155]">
            Yükləmə və ya boşaltma <b>{waitH} saatdan</b> artıq olarsa, hər gün üçün fraxtdan əlavə <b>{waitRate} {waitCur}</b> gözləmə haqqı (demeraj) hesablanır (Boşaltma etapında avtomatik tətbiq olunacaq).
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
        <button type="button" disabled={saving} onClick={savePriceStage} className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Save className="w-3.5 h-3.5" /> Yadda Saxla
        </button>
        <div className="flex items-center gap-2">
          {sub < steps.length - 1 && (
            <button type="button" onClick={() => setSub(sub + 1)} className="uyol-btn-secondary px-3.5 py-2 font-bold cursor-pointer">
              Növbəti addım →
            </button>
          )}
          {isDone ? (
            <button type="button" disabled={saving} onClick={() => onCompleteAndNext(2, false)} className="px-4 py-2 rounded-[10px] border border-amber-300 bg-amber-50 text-amber-950 font-bold inline-flex items-center gap-1 cursor-pointer">
              <RotateCcw className="w-3.5 h-3.5" /> Yenidən aç
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                await savePriceStage();
                await onCompleteAndNext(2, true);
              }}
              className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Qiymət &amp; Şərtlər Razılaşdırıldı ✓
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   STAGE 3 (4. SƏNƏDLƏR): Müqavilə, Sifariş Forması + Avans İnvoice, TIR Carnet & DOZVOL, Platon
   ============================================================================ */
function StageDocsWorkbench({ trip, state, saving, updateTrip, onPersistState, onCompleteAndNext }: StageWorkbenchProps) {
  const [sub, setSub] = useState(0);
  const docs = trip.docs || {};
  const dp = trip.dp || {};

  const [muqNo, setMuqNo] = useState(docs.muq?.f?.no || `BD-UY ${trip.id}/2026`);
  const [muqDate, setMuqDate] = useState(docs.muq?.f?.dt || new Date().toISOString().slice(0, 10));
  const [muqSigned, setMuqSigned] = useState(Boolean(docs.muq?.signed));

  const [ordNo, setOrdNo] = useState(dp.ord || `SF-${trip.id}`);
  const [ordDate, setOrdDate] = useState(docs.sif?.f?.dt || new Date().toISOString().slice(0, 10));
  const [sifSigned, setSifSigned] = useState(Boolean(docs.sif?.signed));
  const [ainvNo, setAinvNo] = useState(docs.ainv?.f?.no || `AINV-${trip.id}`);
  const [ainvDate, setAinvDate] = useState(docs.ainv?.f?.dt || new Date().toISOString().slice(0, 10));

  const boundTir = state.tirs.find((x) => x.no === trip.tirNo);
  const availableTirs = state.tirs.filter((x) => x.status === "anbar" || x.status === "sur" || x.no === trip.tirNo);
  const [selTirNo, setSelTirNo] = useState(trip.tirNo || "");

  const boundPermits = state.permits.filter((p) => p.trip === trip.id);
  const freePermits = state.permits.filter((p) => p.status === "anbar");
  const [selPermitId, setSelPermitId] = useState("");

  const steps = [
    { id: "muq", title: "Müqavilə (İmza)", done: Boolean(docs.muq?.signed || docs.muq?.got) },
    { id: "sif", title: "Sifariş Forması & Avans İnvoice", done: Boolean(docs.sif?.got) },
    { id: "tir", title: "TIR Carnet & DOZVOL", done: Boolean(trip.tirNo || trip.tirNotNeeded) },
    { id: "platon", title: "Platon & Yol Borcu", done: Boolean(trip.platonChk) },
  ];

  const saveContracts = async () => {
    await updateTrip((t) => ({
      ...t,
      dp: { ...(t.dp || {}), ord: ordNo },
      docs: {
        ...(t.docs || {}),
        muq: { got: true, signed: muqSigned, date: muqDate, f: { no: muqNo, dt: muqDate } },
        sif: { got: true, signed: sifSigned, date: ordDate, f: { no: ordNo, dt: ordDate } },
        ainv: { got: Boolean(ainvNo.trim()), date: ainvDate, f: { no: ainvNo, dt: ainvDate } },
      },
    }), "Müqavilə və sifariş sənədləri yadda saxlanıldı ✓");
  };

  const bindTirToTrip = async (no: string) => {
    await onPersistState((prev) => ({
      ...prev,
      trips: prev.trips.map((t) => (t.id === trip.id ? { ...t, tirNo: no, tirNotNeeded: !no } : t)),
      tirs: prev.tirs.map((c) => {
        if (no && c.no === no) return { ...c, status: "reys", trip: trip.id, truck: trip.veh?.[0]?.truck || c.truck, driver: trip.veh?.[0]?.driver || c.driver };
        if (c.trip === trip.id && c.no !== no) return { ...c, status: "anbar", trip: "" };
        return c;
      }),
    }), no ? `TIR Carnet № ${no} reysə bağlandı ✓` : "TIR Carnet tələb olunmur kimi qeyd edildi ✓");
  };

  const bindPermit = async () => {
    if (!selPermitId) return;
    await onPersistState((prev) => ({
      ...prev,
      permits: prev.permits.map((p) =>
        p.id === selPermitId ? { ...p, status: "reys", trip: trip.id, truck: trip.veh?.[0]?.truck || "" } : p
      ),
    }), "DOZVOL icazə blankı reysə təyin edildi ✓");
    setSelPermitId("");
  };

  const unbindPermit = async (pid: string) => {
    await onPersistState((prev) => ({
      ...prev,
      permits: prev.permits.map((p) => (p.id === pid ? { ...p, status: "anbar", trip: "", truck: "" } : p)),
    }), "DOZVOL blankı anbara qaytarıldı.");
  };

  const togglePlaton = async () => {
    const today = new Date().toISOString().slice(0, 10);
    await updateTrip(
      (t) => ({ ...t, platonChk: t.platonChk ? "" : today }),
      trip.platonChk ? "Platon yoxlaması geri alındı." : "Platon yol borcu yoxlanıldı ✓"
    );
  };

  const isDone = Boolean(trip.tl?.[3]?.done);

  return (
    <div className="space-y-4 text-[12.5px]">
      <SubStepBar steps={steps} activeIdx={sub} onSelect={setSub} />

      {sub === 0 && (
        <div className="space-y-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıma Müqaviləsi №</label>
              <input value={muqNo} onChange={(e) => setMuqNo(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-mono font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Müqavilə Tarixi</label>
              <input type="date" value={muqDate} onChange={(e) => setMuqDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
              <input type="checkbox" checked={muqSigned} onChange={(e) => setMuqSigned(e.target.checked)} className="w-4 h-4 accent-[#1E1E1E]" />
              <span>Hər iki tərəf imzalayıb və möhürləyib ✓</span>
            </label>
            <button type="button" disabled={saving} onClick={saveContracts} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
              Müqaviləni Saxla
            </button>
          </div>
        </div>
      )}

      {sub === 1 && (
        <div className="space-y-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Müştəri Sifariş Forması №</label>
              <input value={ordNo} onChange={(e) => setOrdNo(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-mono" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Sifariş Tarixi</label>
              <input type="date" value={ordDate} onChange={(e) => setOrdDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Avans İnvoice №</label>
              <input value={ainvNo} onChange={(e) => setAinvNo(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-mono" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Avans İnvoice Tarixi</label>
              <input type="date" value={ainvDate} onChange={(e) => setAinvDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
              <input type="checkbox" checked={sifSigned} onChange={(e) => setSifSigned(e.target.checked)} className="w-4 h-4 accent-[#1E1E1E]" />
              <span>Sifariş forması müştəri tərəfindən imzalanıb ✓</span>
            </label>
            <button type="button" disabled={saving} onClick={saveContracts} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
              Sənədləri Saxla
            </button>
          </div>
        </div>
      )}

      {sub === 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* TIR Carnet Binding */}
          <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] space-y-2.5">
            <div className="font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#0284C7]" /> TIR Carnet Bağlanması
            </div>
            {boundTir ? (
              <div className="p-2.5 rounded-[9px] bg-emerald-50 border border-emerald-200 text-emerald-950 text-[12px] flex items-center justify-between gap-2">
                <span>
                  ✓ <b>№ {boundTir.no}</b> · {boundTir.sheets} vərəq ({Math.max(0, (boundTir.sheets || 14) - (boundTir.used || 0))} boş) · Etibarlıdır: {boundTir.valid}
                </span>
                <button type="button" onClick={() => bindTirToTrip("")} className="text-red-700 font-bold text-[11px] hover:underline cursor-pointer">
                  Ayır
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <select value={selTirNo} onChange={(e) => setSelTirNo(e.target.value)} className="uyol-input flex-1 px-2.5 py-1.5 bg-white">
                  <option value="">Anbardan TIR Carnet seç...</option>
                  {availableTirs.map((c) => (
                    <option key={c.no} value={c.no}>
                      № {c.no} · {c.sheets} vərəq · {c.valid}
                    </option>
                  ))}
                </select>
                <button type="button" disabled={!selTirNo || saving} onClick={() => bindTirToTrip(selTirNo)} className="uyol-btn-primary px-3.5 py-1.5 font-bold cursor-pointer">
                  Bağla ✓
                </button>
                <button type="button" disabled={saving} onClick={() => bindTirToTrip("")} className="uyol-btn-secondary px-3 py-1.5 font-semibold cursor-pointer">
                  Lazım deyil
                </button>
              </div>
            )}
          </div>

          {/* DOZVOL Permits Binding */}
          <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] space-y-2.5">
            <div className="font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#0284C7]" /> DOZVOL İcazə Blankları ({boundPermits.length})
            </div>
            {boundPermits.length > 0 && (
              <div className="space-y-1">
                {boundPermits.map((p) => (
                  <div key={p.id} className="px-2.5 py-1.5 rounded bg-emerald-50 border border-emerald-200 flex items-center justify-between text-[11.5px]">
                    <span>
                      <b>{p.country}</b> · № {p.no} ({p.type})
                    </span>
                    <button type="button" onClick={() => unbindPermit(p.id)} className="text-red-700 font-bold hover:underline cursor-pointer">
                      Geri al
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <select value={selPermitId} onChange={(e) => setSelPermitId(e.target.value)} className="uyol-input flex-1 px-2.5 py-1.5 bg-white">
                <option value="">Anbardan DOZVOL seç...</option>
                {freePermits.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.country} · № {p.no} ({p.type}) · {p.valid}
                  </option>
                ))}
              </select>
              <button type="button" disabled={!selPermitId || saving} onClick={bindPermit} className="uyol-btn-primary px-3.5 py-1.5 font-bold cursor-pointer">
                + Ver
              </button>
            </div>
          </div>
        </div>
      )}

      {sub === 3 && (
        <div className="p-4 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-extrabold text-[#1E1E1E]">🛣 Platon (Rusiya yol haqqı) &amp; Sərhəd Borc Yoxlaması</div>
            <div className="text-[11.5px] text-[#555555]">
              {trip.platonChk
                ? `✓ Yoxlanılıb, yol borcu yoxdur (${trip.platonChk})`
                : "12 tondan ağır maşınlar üçün yola çıxmazdan əvvəl Platon və yol cəriməsi yoxlamasını təsdiqləyin."}
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={togglePlaton}
            className={trip.platonChk ? "uyol-btn-secondary px-4 py-2 font-bold cursor-pointer" : "uyol-btn-primary px-4 py-2 font-extrabold cursor-pointer"}
          >
            {trip.platonChk ? "↺ Geri al" : "Yoxlandı, Borc Yoxdur ✓"}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
        <button type="button" disabled={saving} onClick={saveContracts} className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Save className="w-3.5 h-3.5" /> Sənədləri Saxla
        </button>
        <div className="flex items-center gap-2">
          {sub < steps.length - 1 && (
            <button type="button" onClick={() => setSub(sub + 1)} className="uyol-btn-secondary px-3.5 py-2 font-bold cursor-pointer">
              Növbəti addım →
            </button>
          )}
          {isDone ? (
            <button type="button" disabled={saving} onClick={() => onCompleteAndNext(3, false)} className="px-4 py-2 rounded-[10px] border border-amber-300 bg-amber-50 text-amber-950 font-bold inline-flex items-center gap-1 cursor-pointer">
              <RotateCcw className="w-3.5 h-3.5" /> Yenidən aç
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                await saveContracts();
                await onCompleteAndNext(3, true);
              }}
              className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Sənədlər Hazırdır ✓
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function UpdatePrepStageWorkbench(props: StageWorkbenchProps & { stageIdx: number }) {
  if (props.stageIdx === 0) return <StageOrderWorkbench {...props} />;
  if (props.stageIdx === 1) return <StageVehiclePrepWorkbench {...props} />;
  if (props.stageIdx === 2) return <StagePriceWorkbench {...props} />;
  return <StageDocsWorkbench {...props} />;
}

/* ============================================================================
   STAGE 7 (8. ÖDƏNİŞ) & STAGE 8 (9. BAĞLANDI) WORKBENCHES
   ============================================================================ */
export function UpdateCloseStageWorkbench(props: StageWorkbenchProps & { stageIdx: number }) {
  const { trip, saving, updateTrip, onCompleteAndNext } = props;
  const [sub, setSub] = useState(0);
  const fin = getTripFinancials(trip);
  const dp = trip.dp || {};
  const docs = trip.docs || {};

  // Stage 7: Original CMR courier
  const [origMethod, setOrigMethod] = useState(trip.orig?.m || "Kuryer (DHL / FedEx / TNT)");
  const [origNo, setOrigNo] = useState(trip.orig?.no || "");
  const [origDate, setOrigDate] = useState(trip.orig?.date || new Date().toISOString().slice(0, 10));

  // Stage 7: Final Invoice & e-Qaimə & Extra charges
  const [invNo, setInvNo] = useState(dp.inv || `INV-${trip.id}`);
  const [invDate, setInvDate] = useState(docs.inv?.f?.dt || new Date().toISOString().slice(0, 10));
  const [eqNo, setEqNo] = useState(docs.inv?.f?.eq || "");
  const [invCur, setInvCur] = useState(dp.invCur || trip.cur || "USD");
  const [xcDesc, setXcDesc] = useState("");
  const [xcQty, setXcQty] = useState("1");
  const [xcPrice, setXcPrice] = useState("");

  // Stage 7: Payment + Bank commission
  const [payAmt, setPayAmt] = useState(fin.debt > 0 ? String(fin.debt) : "");
  const [payNet, setPayNet] = useState("");
  const [payMethod, setPayMethod] = useState("Köçürmə");
  const [payNote, setPayNote] = useState("Qalıq ödəniş");

  // Stage 8: Akt & Reconciliation
  const [aktNo, setAktNo] = useState(dp.akt || `AKT-${trip.id}`);
  const [aktDate, setAktDate] = useState(docs.akt?.f?.dt || new Date().toISOString().slice(0, 10));
  const [uzlPer, setUzlPer] = useState(docs.uzl?.f?.per || "2026 IV rüb");

  const extraLines: Array<{ d: string; q: number; p: number }> = Array.isArray(dp.xc) ? dp.xc : [];
  const extraSum = extraLines.reduce((s, x) => s + Number(x.q || 1) * Number(x.p || 0), 0);

  if (props.stageIdx === 7) {
    const steps = [
      { id: "orig", title: "CMR Əslini Göndər", done: Boolean(trip.orig) },
      { id: "inv", title: "Yekun İnvoice & e-Qaimə", done: Boolean(docs.inv?.got) },
      { id: "pay", title: "Müştəridən Ödəniş", done: fin.debt <= 0.5 },
    ];
    const isDone = Boolean(trip.tl?.[7]?.done);

    const saveOrig = async () => {
      await updateTrip(
        (t) => ({ ...t, orig: { m: origMethod, no: origNo.trim(), date: origDate } }),
        "CMR əslinin göndərilməsi qeyd edildi ✓"
      );
    };

    const saveInvoice = async () => {
      await updateTrip(
        (t) => ({
          ...t,
          dp: { ...(t.dp || {}), inv: invNo, invCur },
          docs: { ...(t.docs || {}), inv: { got: true, date: invDate, f: { dt: invDate, eq: eqNo } } },
        }),
        "Yekun İnvoice və e-Qaimə məlumatı yadda saxlanıldı ✓"
      );
    };

    const addExtraCharge = async () => {
      if (!xcDesc.trim() || !xcPrice) return;
      await updateTrip(
        (t) => ({
          ...t,
          dp: {
            ...(t.dp || {}),
            xc: [...(Array.isArray(t.dp?.xc) ? t.dp.xc : []), { d: xcDesc.trim(), q: Number(xcQty || 1), p: Number(xcPrice) }],
          },
        }),
        "Əlavə ödəniş sətiri invoice-a əlavə edildi ✓"
      );
      setXcDesc("");
      setXcPrice("");
    };

    const recordPayment = async (e: React.FormEvent, fullAmt?: number) => {
      e.preventDefault();
      const amt = fullAmt !== undefined ? fullAmt : Number(payAmt);
      if (!amt || amt <= 0) return;
      const netNum = payNet ? Number(payNet) : amt;
      const bankFee = payMethod === "Köçürmə" && netNum > 0 && netNum < amt ? Math.round((amt - netNum) * 100) / 100 : 0;
      const today = new Date().toISOString().slice(0, 10);

      await updateTrip((t) => {
        const nextPay = [
          ...(t.pay || []),
          { id: `pay-${Date.now()}`, dir: "in", amt, fee: bankFee, cur: t.cur || "USD", m: payMethod, note: payNote.trim() || "Ödəniş", date: today },
        ];
        const nextExp = [...(t.exp || [])];
        if (bankFee > 0) {
          nextExp.push({
            id: `exp-fee-${Date.now()}`,
            date: today,
            cat: "Bank komissiyası",
            amt: bankFee,
            cur: t.cur || "USD",
            stageKey: "close-7",
            note: `Müştəri köçürməsindən tutulan komissiya (${amt} → ${netNum})`,
          });
        }
        return { ...t, pay: nextPay, exp: nextExp };
      }, bankFee > 0 ? `Ödəniş qeydə alındı (${amt} ${fin.cur}, bank komissiyası ${bankFee} xərcə yazıldı) ✓` : `Ödəniş qeydə alındı (${amt} ${fin.cur}) ✓`);
      setPayAmt("");
      setPayNet("");
    };

    return (
      <div className="space-y-4 text-[12.5px]">
        <SubStepBar steps={steps} activeIdx={sub} onSelect={setSub} />

        {sub === 0 && (
          <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] space-y-3">
            <div className="text-[12px] text-[#555555]">
              Müştəri ödənişi adətən imzalı CMR-in əsli çatdıqdan sonra edir. Göndərmə üsulunu və kuryer izləmə nömrəsini yazın.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Göndərmə üsulu</label>
                <select value={origMethod} onChange={(e) => setOrigMethod(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                  <option value="Kuryer (DHL / FedEx / TNT)">Kuryer (DHL / FedEx / TNT)</option>
                  <option value="Poçt">Poçt</option>
                  <option value="Sürücü əl ilə verdi">Sürücü əl ilə verdi</option>
                  <option value="Ofisə gəlib götürdü">Ofisə gəlib götürdü</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">İzləmə / Kuryer №</label>
                <input value={origNo} onChange={(e) => setOrigNo(e.target.value)} placeholder="DHL-994120..." className="uyol-input w-full px-3 py-2 bg-white font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Tarix</label>
                <input type="date" value={origDate} onChange={(e) => setOrigDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="button" disabled={saving} onClick={saveOrig} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                📮 Göndərildi ✓
              </button>
            </div>
          </div>
        )}

        {sub === 1 && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Yekun İnvoice №</label>
                <input value={invNo} onChange={(e) => setInvNo(e.target.value)} className="uyol-input w-full px-3 py-2 font-mono font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">İnvoice Tarixi</label>
                <input type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">e-Qaimə Seriya &amp; № (yerli)</label>
                <input value={eqNo} onChange={(e) => setEqNo(e.target.value)} placeholder="EBDS 059145" className="uyol-input w-full px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">İnvoice Valyutası</label>
                <select value={invCur} onChange={(e) => setInvCur(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="AZN">AZN</option>
                </select>
              </div>
            </div>

            <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] space-y-2">
              <div className="font-bold text-[#1E1E1E]">Əlavə ödənişlər (Demeraj / Gözləmə / Gömrük — Müştəri İnvoice-una əlavə): {extraSum > 0 ? `+${extraSum} ${fin.cur}` : "yoxdur"}</div>
              {extraLines.map((x, i) => (
                <div key={i} className="px-2.5 py-1 rounded bg-white border border-[#E2E5EE] flex justify-between text-[12px]">
                  <span>{x.d} · {x.q} × {x.p}</span>
                  <b>{x.q * x.p} {fin.cur}</b>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <input value={xcDesc} onChange={(e) => setXcDesc(e.target.value)} placeholder="Səbəb: Gözləmə (demeraj) 2 gün" className="uyol-input flex-1 min-w-[200px] px-2.5 py-1.5 bg-white" />
                <input type="number" min="1" value={xcQty} onChange={(e) => setXcQty(e.target.value)} className="uyol-input w-16 px-2 py-1.5 bg-white" />
                <input type="number" step="any" value={xcPrice} onChange={(e) => setXcPrice(e.target.value)} placeholder={`Qiymət (${fin.cur})`} className="uyol-input w-28 px-2.5 py-1.5 bg-white" />
                <button type="button" onClick={addExtraCharge} className="uyol-btn-secondary px-3 py-1.5 font-bold cursor-pointer">+ Əlavə et</button>
              </div>
            </div>

            <div className="flex justify-end">
              <button type="button" disabled={saving} onClick={saveInvoice} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                🧾 İnvoice &amp; e-Qaiməni Saxla
              </button>
            </div>
          </div>
        )}

        {sub === 2 && (
          <div className="p-4 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold text-[#1E1E1E]">
                Alınıb: {fin.paidIn.toLocaleString()} / {fin.price.toLocaleString()} {fin.cur}
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-extrabold ${fin.debt > 0.5 ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>
                {fin.debt > 0.5 ? `Qalıq borc: ${fin.debt.toLocaleString()} ${fin.cur}` : "Tam ödənilib ✓"}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#E2E5EE] overflow-hidden">
              <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, fin.price > 0 ? (fin.paidIn / fin.price) * 100 : 0)}%` }} />
            </div>

            <form onSubmit={(e) => recordPayment(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Gələn Məbləğ ({fin.cur})</label>
                <input type="number" step="any" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} className="uyol-input w-full px-3 py-1.5 bg-white font-bold" />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Hesaba Çatan (komissiya varsa)</label>
                <input type="number" step="any" value={payNet} onChange={(e) => setPayNet(e.target.value)} placeholder="Eynidirsə boş burax" className="uyol-input w-full px-3 py-1.5 bg-white" />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Üsul</label>
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="uyol-input w-full px-3 py-1.5 bg-white">
                  <option value="Köçürmə">Köçürmə</option>
                  <option value="Nağd">Nağd</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Qeyd</label>
                <input value={payNote} onChange={(e) => setPayNote(e.target.value)} className="uyol-input w-full px-3 py-1.5 bg-white" />
              </div>
              <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap justify-end gap-2">
                <button type="submit" disabled={saving} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                  + Ödəniş Gəldi
                </button>
                {fin.debt > 0.5 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={(e) => recordPayment(e, fin.debt)}
                    className="px-4 py-1.5 rounded-[9px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                  >
                    Qalığı Tam Ödə ({fin.debt} {fin.cur}) ✓
                  </button>
                )}
              </div>
            </form>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
          <div className="text-[11.5px] text-[#64748B]">
            {fin.debt > 0.5 ? `⚠ ${fin.debt} ${fin.cur} ödəniş qalır` : "✓ Maliyyə ödənişi tamdır"}
          </div>
          <div className="flex items-center gap-2">
            {sub < steps.length - 1 && (
              <button type="button" onClick={() => setSub(sub + 1)} className="uyol-btn-secondary px-3.5 py-2 font-bold cursor-pointer">
                Növbəti addım →
              </button>
            )}
            {isDone ? (
              <button type="button" disabled={saving} onClick={() => onCompleteAndNext(7, false)} className="px-4 py-2 rounded-[10px] border border-amber-300 bg-amber-50 text-amber-950 font-bold cursor-pointer">
                ↺ Yenidən aç
              </button>
            ) : (
              <button type="button" disabled={saving} onClick={() => onCompleteAndNext(7, true)} className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer">
                <CheckCircle2 className="w-4 h-4" /> Ödəniş Mərhələsi Bitdi ✓
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // STAGE 8 (9. BAĞLANDI): Təhvil-Qəbul Aktı, Uzlaşma & Yekun P&L
  const isClosed = Boolean(trip.tl?.[8]?.done);
  const kgTon = Number(trip.cargo?.kg || 0) / 1000;
  const marginPct = fin.price > 0 ? (fin.net / fin.price) * 100 : 0;

  const saveAkt = async () => {
    await updateTrip(
      (t) => ({
        ...t,
        dp: { ...(t.dp || {}), akt: aktNo },
        docs: {
          ...(t.docs || {}),
          akt: { got: true, date: aktDate, f: { dt: aktDate } },
          uzl: { got: Boolean(uzlPer.trim()), date: aktDate, f: { per: uzlPer } },
        },
      }),
      "Təhvil-qəbul aktı və uzlaşma yadda saxlanıldı ✓"
    );
  };

  return (
    <div className="space-y-4 text-[12.5px]">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
        <div>
          <label className="block text-[11px] font-bold text-[#555555] mb-1">Təhvil-Qəbul Aktı №</label>
          <input value={aktNo} onChange={(e) => setAktNo(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-mono font-bold" />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-[#555555] mb-1">Akt Tarixi</label>
          <input type="date" value={aktDate} onChange={(e) => setAktDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-[#555555] mb-1">Uzlaşma Aktı Dövrü</label>
          <input value={uzlPer} onChange={(e) => setUzlPer(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
        </div>
      </div>

      {/* Final P&L Scorecard */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-4 rounded-[12px] bg-[#1E1E1E] text-white">
        <div>
          <div className="text-[10.5px] text-[#CFCFD8]">Müştəri Qiyməti</div>
          <div className="text-[17px] font-extrabold">{fin.price.toLocaleString()} {fin.cur}</div>
        </div>
        <div>
          <div className="text-[10.5px] text-[#CFCFD8]">Cəmi Xərclər</div>
          <div className="text-[17px] font-extrabold text-amber-300">−{fin.costs.toLocaleString()} {fin.cur}</div>
        </div>
        <div>
          <div className="text-[10.5px] text-[#DDF32C]">Xalis Mənfəət</div>
          <div className="text-[17px] font-extrabold text-[#DDF32C]">{fin.net.toLocaleString()} {fin.cur}</div>
        </div>
        <div>
          <div className="text-[10.5px] text-[#CFCFD8]">Marja</div>
          <div className="text-[17px] font-extrabold">{marginPct.toFixed(1)}%</div>
        </div>
        <div>
          <div className="text-[10.5px] text-[#CFCFD8]">1 Ton üzrə Mənfəət</div>
          <div className="text-[17px] font-extrabold">
            {kgTon > 0 ? `${(fin.net / kgTon).toFixed(0)} ${fin.cur}` : "—"}
          </div>
        </div>
      </div>

      {fin.debt > 0.5 && (
        <div className="p-3 rounded-[10px] bg-amber-50 border border-amber-300 text-amber-950 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>Diqqət: Müştərinin {fin.debt.toLocaleString()} {fin.cur} qalıq borcu var. Reys bağlansa da «Borclu» siyahısında görünəcək.</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF2]">
        <button type="button" disabled={saving} onClick={saveAkt} className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
          <Save className="w-3.5 h-3.5" /> Aktı Saxla
        </button>
        {isClosed ? (
          <button type="button" disabled={saving} onClick={() => onCompleteAndNext(8, false)} className="px-4 py-2 rounded-[10px] border border-amber-300 bg-amber-50 text-amber-950 font-bold inline-flex items-center gap-1 cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" /> Reysi Yenidən Aç
          </button>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              await saveAkt();
              await onCompleteAndNext(8, true);
            }}
            className="px-5 py-2.5 rounded-[10px] bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> Reysi Tam Bağla ✓
          </button>
        )}
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  FileText,
  Gauge,
  MapPin,
  Plus,
  Repeat,
  Save,
  Scale,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  MODE_TRANSIT_LABEL,
  TRANSPORT_MODE_META,
  getTripFinancials,
  getTripLegs,
  type TransportLeg,
} from "./useUpdateRoadState";
import { ColorSwatchBar } from "./UpdateTrackComponents";
import type { StageWorkbenchProps } from "./UpdateStageFormsPrep";

const CERT_OPTIONS = ["Fitosanitar", "Baytarlıq", "Mənşə (CT-1 / EUR.1)", "Keyfiyyət"];

const CP_PRESETS = [
  "Sərhədə çatdı",
  "Gömrük yoxlaması",
  "Bərəyə yükləndi",
  "Bərədən düşdü",
  "Tərəzi məntəqəsi",
  "Terminal girişi",
  "Gecə dayanacağı",
];

function TransitSubStepBar({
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

export interface TransitWorkbenchProps extends StageWorkbenchProps {
  leg: TransportLeg;
  legIndex: number;
  totalLegs: number;
  nextLeg?: TransportLeg | null;
  step: "loaded" | "in_transit" | "completed";
  stepLabel: string;
  onSetLegStatus: (legId: string, nextStatus: TransportLeg["status"], advanceSelection?: boolean) => Promise<void>;
  onSetLegColor: (legId: string, colorHex: string) => Promise<void>;
  onRemoveLeg: (legId: string) => Promise<void>;
  onOpenCustomStageAfterLeg: (legId: string) => void;
}

export function UpdateTransitLegWorkbench(props: TransitWorkbenchProps) {
  const {
    trip,
    state,
    saving,
    leg,
    legIndex,
    totalLegs,
    nextLeg,
    step,
    stepLabel,
    updateTrip,
    onPersistState,
    onSetLegStatus,
    onSetLegColor,
    onRemoveLeg,
    onOpenCustomStageAfterLeg,
    onOpenNewVehicle,
    onNotify,
  } = props;

  const isLastLeg = legIndex === totalLegs - 1;
  const docs = trip.docs || {};
  const dp = trip.dp || {};
  const fin = getTripFinancials(trip);
  const [sub, setSub] = useState(0);

  // Reset sub-step tab when switching between loaded / in_transit / completed or leg
  useEffect(() => {
    setSub(0);
  }, [leg.id, step]);

  // --- Shared leg header quick-edit fields ---
  const [legFrom, setLegFrom] = useState(leg.from);
  const [legTo, setLegTo] = useState(leg.to);
  const [legVeh, setLegVeh] = useState(leg.vehicle);
  const [legDrv, setLegDrv] = useState(leg.driver);
  const [legCar, setLegCar] = useState(leg.carrier);
  const [legStart, setLegStart] = useState(leg.startDate || "");
  const [legEnd, setLegEnd] = useState(leg.endDate || "");
  const [legHub, setLegHub] = useState(leg.transferHub || "");
  const [legReason, setLegReason] = useState(leg.transferReason || "");
  const [legNote, setLegNote] = useState(leg.note || "");

  // --- STEP LOADED states ---
  const ldObj = (leg as any).ld || (legIndex === 0 ? trip.ld : null) || {};
  const [ldArr, setLdArr] = useState(ldObj.arr || (leg.startDate ? `${leg.startDate}T09:00` : ""));
  const [ldDep, setLdDep] = useState(ldObj.dep || "");

  const [wghKg, setWghKg] = useState(String((leg as any).wgh?.kg ?? trip.wgh?.kg ?? ""));
  const [wghNote, setWghNote] = useState((leg as any).wgh?.note ?? trip.wgh?.note ?? "");
  const [odoLd, setOdoLd] = useState(String((leg as any).odoLd ?? trip.odo?.ld ?? ""));
  const [sealNo, setSealNo] = useState(docs.foto1?.f?.seal || "");
  const [navpNo, setNavpNo] = useState(docs.navp?.f?.no || "");
  const [navpPl, setNavpPl] = useState(docs.navp?.f?.pl || "");

  // Loading documents
  const [cmrNo, setCmrNo] = useState(docs.cmr1?.f?.no || `CMR-${trip.id}`);
  const [ecmrNo, setEcmrNo] = useState(docs.cmr1?.f?.ecmr || "");
  const [cmrDt, setCmrDt] = useState(docs.cmr1?.f?.dt || leg.startDate || new Date().toISOString().slice(0, 10));
  const [cinvNo, setCinvNo] = useState(docs.cinv?.f?.no || "");
  const [cinvVal, setCinvVal] = useState(String(docs.cinv?.f?.val ?? ""));
  const [cinvCur, setCinvCur] = useState(docs.cinv?.f?.cur || trip.cur || "USD");
  const [plNo, setPlNo] = useState(docs.pl?.f?.no || "");
  const [plKg, setPlKg] = useState(String(docs.pl?.f?.kg ?? trip.cargo?.kg ?? ""));
  const [plM3, setPlM3] = useState(String(docs.pl?.f?.m3 ?? trip.cargo?.m3 ?? ""));
  const [expTp, setExpTp] = useState(docs.exp?.f?.tp || "İxrac");
  const [expNo, setExpNo] = useState(docs.exp?.f?.no || "");
  const [expDt, setExpDt] = useState(docs.exp?.f?.dt || "");
  const [certs, setCerts] = useState<string[]>(Array.isArray(docs.cert?.f?.t) ? docs.cert.f.t : []);

  // Driver advance
  const [advAmt, setAdvAmt] = useState("");
  const [advCur, setAdvCur] = useState(trip.cur || "USD");
  const [advMethod, setAdvMethod] = useState("Hesabdan ezamiyyə");
  const [advCardAzn, setAdvCardAzn] = useState("");
  const [advNote, setAdvNote] = useState("Yol xərcləri üçün avans");
  const [advAddExp, setAdvAddExp] = useState(false);

  // --- STEP IN_TRANSIT states ---
  const [cpName, setCpName] = useState("");
  const [cpPlan, setCpPlan] = useState(new Date().toISOString().slice(0, 10));
  const [cpBqNo, setCpBqNo] = useState("");
  const [cpTirPage, setCpTirPage] = useState("");

  const [evType, setEvType] = useState("Sərhəd keçidi");
  const [evPlace, setEvPlace] = useState("");
  const [evNote, setEvNote] = useState("");

  const [tranzitNo, setTranzitNo] = useState(docs.tranzit?.f?.no || "");
  const [tranzitDt, setTranzitDt] = useState(docs.tranzit?.f?.dt || "");
  const [cekSum, setCekSum] = useState(String(docs.cek?.f?.sum ?? ""));
  const [cekCur, setCekCur] = useState(docs.cek?.f?.cur || trip.cur || "USD");
  const [cekNote, setCekNote] = useState(docs.cek?.f?.note || "");
  const [xhDt, setXhDt] = useState(docs.xh?.f?.dt || "");

  // --- STEP COMPLETED (Unloading / Handoff) states ---
  const [unlArr, setUnlArr] = useState(trip.unl?.arr || leg.endDate || new Date().toISOString().slice(0, 10));
  const [unlDt, setUnlDt] = useState(trip.unl?.dt || leg.endDate || new Date().toISOString().slice(0, 10));
  const [unlTm, setUnlTm] = useState(trip.unl?.tm || "14:00");
  const [odoUn, setOdoUn] = useState(String((leg as any).odoUn ?? trip.odo?.un ?? ""));
  const [cmr2Dt, setCmr2Dt] = useState(docs.cmr2?.f?.dt || trip.unl?.dt || new Date().toISOString().slice(0, 10));
  const [cmr2Who, setCmr2Who] = useState(docs.cmr2?.f?.who || "");
  const [podGot, setPodGot] = useState(Boolean(docs.pod?.got));

  // Damage claim
  const [hasClaim, setHasClaim] = useState(Boolean(trip.claim?.desc || docs.zerer?.got));
  const [claimDesc, setClaimDesc] = useState(trip.claim?.desc || "");
  const [claimAmt, setClaimAmt] = useState(String(trip.claim?.amt ?? ""));
  const [claimCur, setClaimCur] = useState(trip.claim?.cur || trip.cur || "USD");
  const [claimIns, setClaimIns] = useState(trip.claim?.ins || "");
  const [claimStatus, setClaimStatus] = useState(trip.claim?.status || "Açıq");

  // Re-sync leg-level local inputs when selected leg changes
  useEffect(() => {
    setLegFrom(leg.from);
    setLegTo(leg.to);
    setLegVeh(leg.vehicle);
    setLegDrv(leg.driver);
    setLegCar(leg.carrier);
    setLegStart(leg.startDate || "");
    setLegEnd(leg.endDate || "");
    setLegHub(leg.transferHub || "");
    setLegReason(leg.transferReason || "");
    setLegNote(leg.note || "");
    const nextLd = (leg as any).ld || (legIndex === 0 ? trip.ld : null) || {};
    setLdArr(nextLd.arr || (leg.startDate ? `${leg.startDate}T09:00` : ""));
    setLdDep(nextLd.dep || "");
    setWghKg(String((leg as any).wgh?.kg ?? trip.wgh?.kg ?? ""));
    setWghNote((leg as any).wgh?.note ?? trip.wgh?.note ?? "");
    setOdoLd(String((leg as any).odoLd ?? trip.odo?.ld ?? ""));
    setOdoUn(String((leg as any).odoUn ?? trip.odo?.un ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leg.id, trip.id]);

  // Helper to patch current leg cleanly
  const patchCurrentLeg = (patch: Record<string, any>, extraTripPatch?: (t: any) => Record<string, any>, msg?: string) =>
    updateTrip((t) => {
      const nextLegs = getTripLegs(t).map((lg) => (lg.id === leg.id ? { ...lg, ...patch } : lg));
      const extra = extraTripPatch ? extraTripPatch(t) : {};
      return {
        ...t,
        ...extra,
        legs: nextLegs,
        veh: nextLegs.map((x) => ({
          ...(Array.isArray(t.veh) ? t.veh.find((v: any) => v.truck === x.vehicle) || {} : {}),
          truck: x.vehicle,
          driver: x.driver,
          carrier: x.carrier,
        })),
      };
    }, msg);

  /* ==========================================================================
     STATUS + COLOR HEADER BAR (Always visible for the active transport leg)
     ========================================================================== */
  const renderLegTopBar = () => (
    <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold text-[#555555] mr-1">
          Etap {legIndex + 1}/{totalLegs} ({TRANSPORT_MODE_META[leg.mode].short}):
        </span>
        {(
          [
            ["planned", "Plan"],
            ["loaded", "1. Yükləndi"],
            ["in_transit", `2. ${MODE_TRANSIT_LABEL[leg.mode]}`],
            ["completed", isLastLeg ? "3. Boşaltma ✓" : "3. Ötürmə ✓"],
          ] as const
        ).map(([stKey, stLbl]) => (
          <button
            key={stKey}
            type="button"
            disabled={saving}
            onClick={() => onSetLegStatus(leg.id, stKey)}
            className={`px-2.5 py-1 rounded-[8px] text-[11px] font-bold border cursor-pointer transition-all ${
              leg.status === stKey
                ? "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
                : "bg-white border-[#D8DCE6] text-[#333333] hover:border-[#1E1E1E]"
            }`}
          >
            {stLbl}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[11px] font-bold text-[#555555]">Rəngi:</span>
        <ColorSwatchBar value={leg.color} compact onChange={(hex) => onSetLegColor(leg.id, hex)} />
      </div>
    </div>
  );

  /* ==========================================================================
     STEP 1: LOADED (Yüklə & Yola Sal)
     ========================================================================== */
  if (step === "loaded") {
    const drvAdvances: any[] = Array.isArray(trip.drv) ? trip.drv : [];
    const wghNum = Number(wghKg || 0);
    const isOverweight = wghNum > 40000;

    const loadedSteps = [
      { id: "time", title: "Gəldi & Yola Düşdü", done: Boolean(ldArr && ldDep) },
      { id: "wgh", title: "Tərəzi, Plomb & Odometr", done: Boolean(wghNum > 0 || Number(odoLd) > 0 || sealNo) },
      { id: "docs", title: "Yükləmə Sənədləri (CMR / İnvoice)", done: Boolean(docs.cmr1?.got) },
      { id: "adv", title: `Sürücü Yol Avansı (${drvAdvances.length})`, done: drvAdvances.length > 0 },
    ];

    const saveArrivalDeparture = async (autoFill?: "arr" | "dep") => {
      const nowIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const nextArr = autoFill === "arr" ? ldArr || nowIso : ldArr;
      const nextDep = autoFill === "dep" ? ldDep || nowIso : ldDep;
      if (autoFill === "arr") setLdArr(nextArr);
      if (autoFill === "dep") setLdDep(nextDep);
      const startDt = (nextDep || nextArr || legStart).slice(0, 10);

      await patchCurrentLeg(
        {
          from: legFrom.trim() || leg.from,
          to: legTo.trim() || leg.to,
          vehicle: legVeh.trim() || leg.vehicle,
          driver: legDrv.trim(),
          carrier: legCar.trim(),
          startDate: startDt || legStart,
          note: legNote.trim(),
          ld: { arr: nextArr, dep: nextDep },
        },
        (t) => ({
          ...(legIndex === 0 ? { ld: { arr: nextArr, dep: nextDep } } : {}),
        }),
        autoFill === "arr"
          ? "Yükləmə yerinə gəliş qeydə alındı ✓"
          : autoFill === "dep"
            ? "Yükləndi və yola düşdü vaxtı qeydə alındı ✓"
            : "Yükləmə və nəqliyyat məlumatları saxlanıldı ✓"
      );
    };

    const saveScaleAndOdo = async () => {
      const today = new Date().toISOString().slice(0, 10);
      await patchCurrentLeg(
        {
          wgh: { kg: Number(wghKg || 0), note: wghNote.trim(), date: today },
          odoLd: Number(odoLd || 0),
        },
        (t) => ({
          wgh: { kg: Number(wghKg || 0), note: wghNote.trim(), date: today },
          odo: { ...(t.odo || {}), ld: Number(odoLd || 0) },
          docs: {
            ...(t.docs || {}),
            ...(sealNo.trim() ? { foto1: { got: true, date: today, f: { seal: sealNo.trim() } } } : {}),
            ...(navpNo.trim() ? { navp: { got: true, date: today, f: { no: navpNo.trim(), pl: navpPl.trim() } } } : {}),
          },
        }),
        "Tərəzi, plomb və yükləmə odometri yadda saxlanıldı ✓"
      );
    };

    const saveLoadingDocs = async () => {
      const today = new Date().toISOString().slice(0, 10);
      await updateTrip((t) => ({
        ...t,
        docs: {
          ...(t.docs || {}),
          cmr1: { got: Boolean(cmrNo.trim()), date: cmrDt || today, f: { no: cmrNo.trim(), ecmr: ecmrNo.trim(), dt: cmrDt } },
          cinv: { got: Boolean(cinvNo.trim()), date: today, f: { no: cinvNo.trim(), val: Number(cinvVal || 0), cur: cinvCur } },
          pl: { got: Boolean(plNo.trim()), date: today, f: { no: plNo.trim(), kg: Number(plKg || 0), m3: Number(plM3 || 0) } },
          exp: { got: Boolean(expNo.trim()), date: expDt || today, f: { tp: expTp, no: expNo.trim(), dt: expDt } },
          cert: { got: certs.length > 0, date: today, f: { t: certs } },
        },
      }), "Yükləmə sənədləri (CMR, İnvoice, Bəyannamə) saxlanıldı ✓");
    };

    const addDriverAdvance = async (e: React.FormEvent) => {
      e.preventDefault();
      const val = Number(advAmt);
      if (!val || val <= 0) return;
      const today = new Date().toISOString().slice(0, 10);
      const rec = {
        id: `drv-${Date.now()}`,
        date: today,
        driver: legDrv || leg.driver || "Sürücü",
        amt: val,
        cur: advCur,
        m: advMethod,
        cardAzn: Number(advCardAzn || 0),
        note: advNote.trim(),
        legId: leg.id,
      };
      await updateTrip((t) => {
        const nextDrv = [...(t.drv || []), rec];
        const nextExp = [...(t.exp || [])];
        if (advAddExp) {
          nextExp.push({
            id: `exp-adv-${Date.now()}`,
            date: today,
            cat: "Sürücü yol avansı",
            amt: val,
            cur: advCur,
            stageKey: `leg-${leg.id}-loaded`,
            note: `${rec.driver} (${advMethod})${advNote ? ` · ${advNote}` : ""}`,
          });
        }
        return { ...t, drv: nextDrv, exp: nextExp };
      }, `Sürücüyə ${val} ${advCur} yol avansı qeyd edildi ✓`);
      setAdvAmt("");
      setAdvCardAzn("");
    };

    const deleteDriverAdvance = async (id: string) => {
      await updateTrip((t) => ({ ...t, drv: (t.drv || []).filter((x: any) => x.id !== id) }), "Avans silindi.");
    };

    return (
      <div className="space-y-4 text-[12.5px]">
        {renderLegTopBar()}
        <TransitSubStepBar steps={loadedSteps} activeIdx={sub} onSelect={setSub} />

        {sub === 0 && (
          <div className="space-y-3">
            {/* Arrival & Departure timestamps */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 rounded-[11px] bg-[#FAFBFD] border border-[#DCE0EC]">
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-[#1E1E1E]">1) Yükləmə yerinə gəldi (tarix və saat)</label>
                <div className="flex gap-2">
                  <input type="datetime-local" value={ldArr} onChange={(e) => setLdArr(e.target.value)} className="uyol-input flex-1 px-2.5 py-1.5 bg-white" />
                  <button type="button" disabled={saving} onClick={() => saveArrivalDeparture("arr")} className="uyol-btn-secondary px-3 py-1.5 font-bold cursor-pointer">
                    Gəldi ✓
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-[#1E1E1E]">2) Yüklənib yola düşdü (tarix və saat)</label>
                <div className="flex gap-2">
                  <input type="datetime-local" value={ldDep} onChange={(e) => setLdDep(e.target.value)} className="uyol-input flex-1 px-2.5 py-1.5 bg-white" />
                  <button type="button" disabled={saving} onClick={() => saveArrivalDeparture("dep")} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
                    Yola düşdü ✓
                  </button>
                </div>
              </div>
            </div>

            {/* Leg vehicle & route details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükləmə Nöqtəsi</label>
                <input value={legFrom} onChange={(e) => setLegFrom(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Bu Etapın Təyinatı</label>
                <input value={legTo} onChange={(e) => setLegTo(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Nəqliyyat / Vaqon / Gəmi №</label>
                <input value={legVeh} onChange={(e) => setLegVeh(e.target.value)} className="uyol-input w-full px-3 py-2 font-mono font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Sürücü / Ekipaj</label>
                <input value={legDrv} onChange={(e) => setLegDrv(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcı Şirkət</label>
                <input value={legCar} onChange={(e) => setLegCar(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Qeyd</label>
                <input value={legNote} onChange={(e) => setLegNote(e.target.value)} placeholder="Yükləmə şəraiti, rampa..." className="uyol-input w-full px-3 py-2" />
              </div>
            </div>
          </div>
        )}

        {sub === 1 && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1 inline-flex items-center gap-1">
                  <Scale className="w-3.5 h-3.5 text-[#0284C7]" /> Tərəzi Çəkisi — Brutto (kq)
                </label>
                <input type="number" step="any" value={wghKg} onChange={(e) => setWghKg(e.target.value)} placeholder="məs: 36500" className="uyol-input w-full px-3 py-2 bg-white font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Tərəzi Qəbzi / Məntəqə</label>
                <input value={wghNote} onChange={(e) => setWghNote(e.target.value)} placeholder="məs: Çek №412 · Poti terminal" className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1 inline-flex items-center gap-1">
                  <Gauge className="w-3.5 h-3.5 text-[#0284C7]" /> Yükləmə Odometri (km)
                </label>
                <input type="number" value={odoLd} onChange={(e) => setOdoLd(e.target.value)} placeholder="məs: 482150" className="uyol-input w-full px-3 py-2 bg-white font-mono font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Gömrük / Yük Plomb №</label>
                <input value={sealNo} onChange={(e) => setSealNo(e.target.value)} placeholder="məs: AZ-882190" className="uyol-input w-full px-3 py-2 bg-white font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Naviqasiya GPS Plombu № (RU/BY)</label>
                <input value={navpNo} onChange={(e) => setNavpNo(e.target.value)} placeholder="Varsa..." className="uyol-input w-full px-3 py-2 bg-white font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">GPS Plombun Çıxarılma Məntəqəsi</label>
                <input value={navpPl} onChange={(e) => setNavpPl(e.target.value)} placeholder="məs: Yaraq-Qazmalar" className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
            </div>

            {isOverweight && (
              <div className="p-3 rounded-[10px] bg-red-50 border border-red-300 text-red-900 font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>DİQQƏT! Ümumi çəki {wghNum.toLocaleString()} kq (40 tondan artıqdır) — normadan artıq yük cəriməsi riski var!</span>
              </div>
            )}

            <div className="flex justify-end">
              <button type="button" disabled={saving} onClick={saveScaleAndOdo} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                ⚖ Tərəzi, Plomb &amp; Odometri Saxla ✓
              </button>
            </div>
          </div>
        )}

        {sub === 2 && (
          <div className="space-y-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">CMR № (İmzalanmış nüsxə)</label>
                <input value={cmrNo} onChange={(e) => setCmrNo(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-mono font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">e-CMR № (elektron varsa)</label>
                <input value={ecmrNo} onChange={(e) => setEcmrNo(e.target.value)} placeholder="e-CMR..." className="uyol-input w-full px-3 py-2 bg-white font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">CMR Tarixi</label>
                <input type="date" value={cmrDt} onChange={(e) => setCmrDt(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Yük İnvoice № (Commercial Invoice)</label>
                <input value={cinvNo} onChange={(e) => setCinvNo(e.target.value)} placeholder="CI-2026/..." className="uyol-input w-full px-3 py-2 bg-white font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükün Dəyəri (Gömrük üçün)</label>
                <div className="flex gap-1.5">
                  <input type="number" step="any" value={cinvVal} onChange={(e) => setCinvVal(e.target.value)} placeholder="məs: 45000" className="uyol-input flex-1 px-2.5 py-2 bg-white font-bold" />
                  <select value={cinvCur} onChange={(e) => setCinvCur(e.target.value)} className="uyol-input w-20 px-2 py-2 bg-white">
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="AZN">AZN</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Packing List №</label>
                <input value={plNo} onChange={(e) => setPlNo(e.target.value)} placeholder="PL-..." className="uyol-input w-full px-3 py-2 bg-white font-mono" />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Bəyannamə Növü</label>
                <select value={expTp} onChange={(e) => setExpTp(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                  <option value="İxrac">İxrac Bəyannaməsi (EX-1)</option>
                  <option value="İdxal">İdxal Bəyannaməsi</option>
                  <option value="Tranzit T1">Tranzit Bəyannaməsi (T1)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Bəyannamə №</label>
                <input value={expNo} onChange={(e) => setExpNo(e.target.value)} placeholder="EX1-26..." className="uyol-input w-full px-3 py-2 bg-white font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Bəyannamə Tarixi</label>
                <input type="date" value={expDt} onChange={(e) => setExpDt(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-bold text-[#555555]">Əlavə Sertifikatlar:</div>
              <div className="flex flex-wrap gap-2">
                {CERT_OPTIONS.map((c) => {
                  const checked = certs.includes(c);
                  return (
                    <label
                      key={c}
                      className={`px-3 py-1.5 rounded-[9px] border text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        checked ? "bg-emerald-50 border-emerald-300 text-emerald-950" : "bg-white border-[#DDE1EE]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setCerts(checked ? certs.filter((x) => x !== c) : [...certs, c])}
                        className="accent-[#1E1E1E]"
                      />
                      <span>{c}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button type="button" disabled={saving} onClick={saveLoadingDocs} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                📄 Yükləmə Sənədlərini Saxla ✓
              </button>
            </div>
          </div>
        )}

        {sub === 3 && (
          <div className="space-y-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
            <form onSubmit={addDriverAdvance} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Avans Məbləği *</label>
                <input type="number" step="any" required value={advAmt} onChange={(e) => setAdvAmt(e.target.value)} placeholder="məs: 400" className="uyol-input w-full px-2.5 py-1.5 bg-white font-bold" />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Valyuta</label>
                <select value={advCur} onChange={(e) => setAdvCur(e.target.value)} className="uyol-input w-full px-2.5 py-1.5 bg-white">
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="AZN">AZN</option>
                  <option value="TRY">TRY</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Verilmə Üsulu</label>
                <select value={advMethod} onChange={(e) => setAdvMethod(e.target.value)} className="uyol-input w-full px-2.5 py-1.5 bg-white">
                  <option value="Hesabdan ezamiyyə">Hesabdan ezamiyyə</option>
                  <option value="Terminaldan karta">Terminaldan karta</option>
                  <option value="Nağd əlinə">Nağd əlinə</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Maaş Kartı (AZN hissə)</label>
                <input type="number" step="any" value={advCardAzn} onChange={(e) => setAdvCardAzn(e.target.value)} placeholder="0" className="uyol-input w-full px-2.5 py-1.5 bg-white" />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Qeyd</label>
                <input value={advNote} onChange={(e) => setAdvNote(e.target.value)} className="uyol-input w-full px-2.5 py-1.5 bg-white" />
              </div>
              <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-[11.5px] font-semibold cursor-pointer">
                  <input type="checkbox" checked={advAddExp} onChange={(e) => setAdvAddExp(e.target.checked)} className="accent-[#1E1E1E]" />
                  <span>Avansı həm də reysin xərclərinə əlavə et</span>
                </label>
                <button type="submit" disabled={saving} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                  + Sürücüyə Avans Ver
                </button>
              </div>
            </form>

            {drvAdvances.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[#E4E7F0]">
                {drvAdvances.map((a: any) => (
                  <div key={a.id} className="px-3 py-2 rounded-[9px] bg-white border border-[#E4E7F0] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#1E1E1E]">{a.driver}</span> ·{" "}
                      <span className="text-[#555555]">{a.m}</span>
                      {a.cardAzn > 0 && <span className="text-[11px] text-[#0284C7]"> · Maaş kartı: {a.cardAzn} AZN</span>}
                      {a.note && <span className="text-[11px] text-[#64748B]"> · {a.note}</span>}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-[#64748B]">{a.date}</span>
                      <span className="font-extrabold text-[#1E1E1E]">{a.amt} {a.cur}</span>
                      <button type="button" onClick={() => deleteDriverAdvance(a.id)} className="text-red-600 hover:underline text-[11px] cursor-pointer">
                        Sil
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
          <button type="button" disabled={saving} onClick={() => saveArrivalDeparture()} className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <Save className="w-3.5 h-3.5" /> Məlumatı Saxla
          </button>
          <div className="flex items-center gap-2">
            {sub < loadedSteps.length - 1 && (
              <button type="button" onClick={() => setSub(sub + 1)} className="uyol-btn-secondary px-3.5 py-2 font-bold cursor-pointer">
                Növbəti addım →
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                await saveArrivalDeparture();
                await onSetLegStatus(leg.id, "loaded", true);
              }}
              className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> «{stepLabel}» Oldu ✓
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ==========================================================================
     STEP 2: IN_TRANSIT (Yolda / Qatarda / Dənizdə / Bərədə / Uçuşda)
     ========================================================================== */
  if (step === "in_transit") {
    const legCheckpoints: Array<{
      id: string;
      name: string;
      plan?: string;
      actual?: string;
      bqNo?: string;
      tirPage?: string;
      done?: boolean;
    }> = Array.isArray((leg as any).checkpoints)
      ? (leg as any).checkpoints
      : legIndex === 0 && Array.isArray(trip.cp)
        ? trip.cp
        : [];

    const transitSteps = [
      { id: "cp", title: `Yol Nöqtələri & Sərhəd Növbəsi (${legCheckpoints.length})`, done: legCheckpoints.length > 0 && legCheckpoints.every((c) => c.done) },
      { id: "ev", title: `Yol Hadisələri (${(trip.ev || []).length})`, done: (trip.ev || []).length > 0 },
      { id: "trdocs", title: "Tranzit Sənədləri & Yol Çekləri", done: Boolean(docs.tranzit?.got || docs.cek?.got) },
    ];

    const addCheckpoint = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!cpName.trim()) return;
      const item = {
        id: `cp-${Date.now()}`,
        name: cpName.trim(),
        plan: cpPlan,
        actual: "",
        bqNo: cpBqNo.trim(),
        tirPage: cpTirPage.trim(),
        done: false,
      };
      const nextList = [...legCheckpoints, item];
      await patchCurrentLeg(
        { checkpoints: nextList },
        () => (legIndex === 0 ? { cp: nextList } : {}),
        `Yol nöqtəsi «${item.name}» əlavə edildi ✓`
      );
      setCpName("");
      setCpBqNo("");
      setCpTirPage("");
    };

    const toggleCheckpoint = async (cpId: string) => {
      const today = new Date().toISOString().slice(0, 10);
      const nextList = legCheckpoints.map((c) =>
        c.id === cpId ? { ...c, done: !c.done, actual: !c.done ? today : "" } : c
      );
      await patchCurrentLeg(
        { checkpoints: nextList },
        () => (legIndex === 0 ? { cp: nextList } : {}),
        "Yol nöqtəsi yeniləndi ✓"
      );
    };

    const removeCheckpoint = async (cpId: string) => {
      const nextList = legCheckpoints.filter((c) => c.id !== cpId);
      await patchCurrentLeg(
        { checkpoints: nextList },
        () => (legIndex === 0 ? { cp: nextList } : {}),
        "Yol nöqtəsi silindi."
      );
    };

    const addRoadEvent = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!evPlace.trim()) return;
      const item = {
        date: new Date().toISOString().slice(0, 10),
        time: new Date().toTimeString().slice(0, 5),
        type: evType,
        place: evPlace.trim(),
        note: evNote.trim(),
        legId: leg.id,
      };
      await updateTrip((t) => ({ ...t, ev: [...(t.ev || []), item] }), "Yol hadisəsi qeydə alındı ✓");
      setEvPlace("");
      setEvNote("");
    };

    const saveTransitDocs = async () => {
      const today = new Date().toISOString().slice(0, 10);
      await updateTrip((t) => ({
        ...t,
        docs: {
          ...(t.docs || {}),
          tranzit: { got: Boolean(tranzitNo.trim()), date: tranzitDt || today, f: { no: tranzitNo.trim(), dt: tranzitDt } },
          cek: { got: Number(cekSum || 0) > 0, date: today, f: { sum: Number(cekSum || 0), cur: cekCur, note: cekNote.trim() } },
          xh: { got: Boolean(xhDt), date: xhDt || today, f: { dt: xhDt } },
        },
      }), "Tranzit sənədləri və yol çekləri yadda saxlanıldı ✓");
    };

    return (
      <div className="space-y-4 text-[12.5px]">
        {renderLegTopBar()}
        <TransitSubStepBar steps={transitSteps} activeIdx={sub} onSelect={setSub} />

        {sub === 0 && (
          <div className="space-y-3">
            {/* Quick presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-[#64748B]">Sürətli məntəqə:</span>
              {CP_PRESETS.map((pr) => (
                <button
                  key={pr}
                  type="button"
                  onClick={() => setCpName(pr)}
                  className="px-2.5 py-1 rounded-full bg-white border border-[#DCE0EC] hover:border-[#1E1E1E] text-[11px] font-semibold cursor-pointer"
                >
                  + {pr}
                </button>
              ))}
            </div>

            {/* Add Checkpoint Form */}
            <form onSubmit={addCheckpoint} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 p-3 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
              <input value={cpName} onChange={(e) => setCpName(e.target.value)} placeholder="Məntəqə / Sərhəd adı *" required className="uyol-input px-2.5 py-1.5 bg-white" />
              <input type="date" value={cpPlan} onChange={(e) => setCpPlan(e.target.value)} className="uyol-input px-2.5 py-1.5 bg-white" />
              <input value={cpBqNo} onChange={(e) => setCpBqNo(e.target.value)} placeholder="Sərhəd növbəsi № (e-növbə)" className="uyol-input px-2.5 py-1.5 bg-white font-mono" />
              <input value={cpTirPage} onChange={(e) => setCpTirPage(e.target.value)} placeholder="TIR möhür / vərəq qeydi" className="uyol-input px-2.5 py-1.5 bg-white" />
              <button type="submit" disabled={saving} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
                + Məntəqə Əlavə Et
              </button>
            </form>

            {/* Checkpoints List */}
            {legCheckpoints.length === 0 ? (
              <div className="p-4 rounded-[10px] border border-dashed border-[#D8DCE6] text-center text-[#64748B]">
                Bu etap üçün hələ sərhəd / yol məntəqəsi əlavə edilməyib. Yuxarıdan əlavə edin.
              </div>
            ) : (
              <div className="space-y-1.5">
                {legCheckpoints.map((c) => (
                  <div
                    key={c.id}
                    className={`p-3 rounded-[10px] border flex flex-wrap items-center justify-between gap-2 ${
                      c.done ? "bg-emerald-50 border-emerald-200" : "bg-white border-[#E4E7F0]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <MapPin className={`w-4 h-4 shrink-0 ${c.done ? "text-emerald-600" : "text-[#0284C7]"}`} />
                      <div>
                        <div className="font-bold text-[#1E1E1E]">{c.name}</div>
                        <div className="text-[11px] text-[#64748B] flex flex-wrap gap-2">
                          {c.plan && <span>Plan: {c.plan}</span>}
                          {c.actual && <span className="text-emerald-800 font-semibold">Keçdi: {c.actual}</span>}
                          {c.bqNo && <span className="font-mono text-[#1E1E1E]">Növbə № {c.bqNo}</span>}
                          {c.tirPage && <span>TIR: {c.tirPage}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleCheckpoint(c.id)}
                        className={c.done ? "uyol-btn-secondary px-2.5 py-1 text-[11px] font-bold cursor-pointer" : "uyol-btn-primary px-3 py-1 text-[11px] font-bold cursor-pointer"}
                      >
                        {c.done ? "↺ Geri al" : "Keçdi ✓"}
                      </button>
                      <button type="button" onClick={() => removeCheckpoint(c.id)} className="text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {sub === 1 && (
          <div className="space-y-3">
            <form onSubmit={addRoadEvent} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
              <select value={evType} onChange={(e) => setEvType(e.target.value)} className="uyol-input px-2.5 py-1.5 bg-white">
                <option value="Sərhəd keçidi">Sərhəd keçidi</option>
                <option value="Gömrük gecikməsi">Gömrük gecikməsi</option>
                <option value="Texniki təmir">Texniki təmir / Nasazlıq</option>
                <option value="Bərə növbəsi">Bərə / Liman növbəsi</option>
                <option value="Hava şəraiti">Hava şəraiti</option>
                <option value="Digər">Digər hadisə</option>
              </select>
              <input value={evPlace} onChange={(e) => setEvPlace(e.target.value)} placeholder="Məntəqə / Ölkə *" required className="uyol-input px-2.5 py-1.5 bg-white" />
              <input value={evNote} onChange={(e) => setEvNote(e.target.value)} placeholder="Hadisə izahı..." className="uyol-input px-2.5 py-1.5 bg-white" />
              <button type="submit" disabled={saving} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
                + Hadisə Yaz
              </button>
            </form>

            {(trip.ev || []).length === 0 ? (
              <div className="text-center text-[#64748B] py-4">Yol hadisəsi qeydə alınmayıb.</div>
            ) : (
              <div className="space-y-1.5">
                {(trip.ev || []).map((ev: any, idx: number) => (
                  <div key={idx} className="p-2.5 rounded-[9px] bg-white border border-[#E4E7F0] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="px-2 py-0.5 rounded bg-[#F5FBD1] font-bold text-[#1E1E1E] text-[11px]">{ev.type}</span>{" "}
                      <b className="ml-1">{ev.place}</b>
                      {ev.note && <span className="text-[#555555]"> — {ev.note}</span>}
                    </div>
                    <span className="text-[11px] font-mono text-[#64748B]">{ev.date} {ev.time}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {sub === 2 && (
          <div className="space-y-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Tranzit Bəyannaməsi (T1 / EPI) №</label>
                <input value={tranzitNo} onChange={(e) => setTranzitNo(e.target.value)} placeholder="T1-..." className="uyol-input w-full px-3 py-2 bg-white font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Tranzit Tarixi</label>
                <input type="date" value={tranzitDt} onChange={(e) => setTranzitDt(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Xərc Hesabatı Tarixi</label>
                <input type="date" value={xhDt} onChange={(e) => setXhDt(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Yol Çeklərinin Cəmi (Yanacaq/Yol/Park)</label>
                <div className="flex gap-1.5">
                  <input type="number" step="any" value={cekSum} onChange={(e) => setCekSum(e.target.value)} placeholder="0" className="uyol-input flex-1 px-2.5 py-2 bg-white font-bold" />
                  <select value={cekCur} onChange={(e) => setCekCur(e.target.value)} className="uyol-input w-20 px-2 py-2 bg-white">
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="AZN">AZN</option>
                    <option value="TRY">TRY</option>
                  </select>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Çeklər üzrə qeyd</label>
                <input value={cekNote} onChange={(e) => setCekNote(e.target.value)} placeholder="məs: 4 yanacaq çeki, 2 yol qəbzi..." className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="button" disabled={saving} onClick={saveTransitDocs} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                🧾 Tranzit &amp; Çekləri Saxla ✓
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenCustomStageAfterLeg(leg.id)}
              className="px-3 py-2 rounded-[9px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Bundan sonra özəl etap yarat
            </button>
            {onOpenNewVehicle && (
              <button
                type="button"
                onClick={onOpenNewVehicle}
                className="px-3 py-2 rounded-[9px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Repeat className="w-3.5 h-3.5" /> Yeni nəqliyyata keçid
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {sub < transitSteps.length - 1 && (
              <button type="button" onClick={() => setSub(sub + 1)} className="uyol-btn-secondary px-3.5 py-2 font-bold cursor-pointer">
                Növbəti addım →
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => onSetLegStatus(leg.id, "in_transit", true)}
              className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> «{stepLabel}» Oldu ✓
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ==========================================================================
     STEP 3A: INTERMEDIATE HANDOFF (Ötürmə — when !isLastLeg)
     ========================================================================== */
  if (!isLastLeg) {
    const saveHandoff = async () => {
      await patchCurrentLeg(
        {
          to: legTo.trim() || leg.to,
          endDate: legEnd,
          transferHub: legHub.trim() || legTo.trim(),
          transferReason: legReason.trim(),
          note: legNote.trim(),
        },
        undefined,
        "Yükötürmə məlumatları saxlanıldı ✓"
      );
    };

    return (
      <div className="space-y-4 text-[12.5px]">
        {renderLegTopBar()}

        <div className="p-4 rounded-[12px] bg-[#FAFBFD] border border-[#DCE0EC] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-[#1E1E1E] text-[14px]">
              🔄 Yükötürmə &amp; Terminal Təhvili ({TRANSPORT_MODE_META[leg.mode].short} → {nextLeg ? TRANSPORT_MODE_META[nextLeg.mode].short : "Növbəti"})
            </div>
            {nextLeg && (
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#DCE0EC] font-mono text-[11px] font-bold">
                Növbəti nəqliyyat: {nextLeg.vehicle}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Ötürmə Məntəqəsi / Terminal (Hub)</label>
              <input value={legHub} onChange={(e) => setLegHub(e.target.value)} placeholder="məs: Poti Limanı / Sarp" className="uyol-input w-full px-3 py-2 bg-white font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Ötürmə Tarixi</label>
              <input type="date" value={legEnd} onChange={(e) => setLegEnd(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Ötürmə Səbəbi</label>
              <input value={legReason} onChange={(e) => setLegReason(e.target.value)} placeholder="məs: Gəmidən vaqona yükləmə" className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yük &amp; Plomb Vəziyyəti / Qeyd</label>
              <input value={legNote} onChange={(e) => setLegNote(e.target.value)} placeholder="Plomb salamatdır, konteyner zədəsiz təhvil verildi..." className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
          <div className="flex items-center gap-2">
            <button type="button" disabled={saving} onClick={saveHandoff} className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <Save className="w-3.5 h-3.5" /> Yadda Saxla
            </button>
            {totalLegs > 1 && (
              <button type="button" onClick={() => onRemoveLeg(leg.id)} className="px-3 py-2 rounded-[9px] bg-red-50 hover:bg-red-100 text-red-700 font-bold cursor-pointer">
                Etapı Sil
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              await saveHandoff();
              await onSetLegStatus(leg.id, "completed", true);
            }}
            className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> Ötürmə Tamamlandı ✓
          </button>
        </div>
      </div>
    );
  }

  /* ==========================================================================
     STEP 3B: FINAL UNLOADING (7. Boşaltma & Təhvil — last vehicle leg)
     ========================================================================== */
  const waitFreeH = Number(dp.waitH ?? 48);
  const waitFreeDays = Math.max(0, Math.round(waitFreeH / 24));
  const waitRate = Number(dp.wait ?? 100);
  const waitCur = dp.waitCur || fin.cur;

  const arrMs = unlArr ? new Date(`${unlArr}T00:00:00`).getTime() : NaN;
  const unlMs = unlDt ? new Date(`${unlDt}T00:00:00`).getTime() : NaN;
  const totalWaitDays = !Number.isNaN(arrMs) && !Number.isNaN(unlMs) && unlMs > arrMs ? Math.round((unlMs - arrMs) / 86400000) : 0;
  const billableWaitDays = Math.max(0, totalWaitDays - waitFreeDays);
  const demurrageAmount = billableWaitDays * waitRate;

  const odoLdNum = Number((leg as any).odoLd ?? trip.odo?.ld ?? 0);
  const odoUnNum = Number(odoUn || 0);
  const drivenKm = odoLdNum > 0 && odoUnNum > odoLdNum ? odoUnNum - odoLdNum : 0;
  const odoInvalid = odoLdNum > 0 && odoUnNum > 0 && odoUnNum <= odoLdNum;

  const boundTir = state.tirs.find((x) => x.no === trip.tirNo);
  const tirReturned = Boolean(docs.tirret?.got || (boundTir && boundTir.status === "qay"));

  const unloadSteps = [
    { id: "unl", title: "Boşaltma & Gözləmə (Demeraj)", done: Boolean(trip.unl?.dt) },
    { id: "odo", title: "Boşaltma Odometri & Yürüş (km)", done: drivenKm > 0 },
    { id: "cmr", title: "İmzalı CMR (Xana 24), TIR & Zərər Aktı", done: Boolean(docs.cmr2?.got) },
  ];

  const saveUnloadingAndDemurrage = async (appendDemurrage = false) => {
    await patchCurrentLeg(
      { endDate: unlDt },
      (t) => {
        const nextXc = Array.isArray(t.dp?.xc) ? [...t.dp.xc] : [];
        if (appendDemurrage && demurrageAmount > 0) {
          nextXc.push({
            d: `Boşaltmada gözləmə (demeraj): ${billableWaitDays} əlavə gün`,
            q: billableWaitDays,
            p: waitRate,
          });
        }
        return {
          unl: { arr: unlArr, dt: unlDt, tm: unlTm, waitDays: totalWaitDays, billableDays: billableWaitDays },
          dp: { ...(t.dp || {}), xc: nextXc },
        };
      },
      appendDemurrage
        ? `Boşaltma saxlanıldı və +${demurrageAmount} ${waitCur} demeraj müştəri invoice-una əlavə edildi ✓`
        : "Boşaltma tarixi və gözləmə hesabı saxlanıldı ✓"
    );
  };

  const saveUnloadingOdo = async () => {
    if (odoInvalid) {
      onNotify("Boşaltma odometri yükləmə odometrindən böyük olmalıdır.");
      return;
    }
    await patchCurrentLeg(
      { odoUn: odoUnNum },
      (t) => ({ odo: { ...(t.odo || {}), un: odoUnNum, km: drivenKm } }),
      drivenKm > 0 ? `Boşaltma odometri saxlanıldı (Faktiki yürüş: ${drivenKm.toLocaleString()} km) ✓` : "Boşaltma odometri saxlanıldı ✓"
    );
  };

  const saveSignedCmrAndClaim = async () => {
    const today = new Date().toISOString().slice(0, 10);
    await updateTrip((t) => ({
      ...t,
      docs: {
        ...(t.docs || {}),
        cmr2: { got: Boolean(cmr2Who.trim() || cmr2Dt), date: cmr2Dt || today, f: { dt: cmr2Dt, who: cmr2Who.trim() } },
        pod: { got: podGot, date: podGot ? today : "" },
        zerer: { got: hasClaim && Boolean(claimDesc.trim()), date: today },
      },
      claim: hasClaim
        ? {
            desc: claimDesc.trim(),
            amt: Number(claimAmt || 0),
            cur: claimCur,
            ins: claimIns.trim(),
            status: claimStatus,
            date: today,
          }
        : null,
    }), "İmzalı CMR, POD və Zərər Aktı məlumatları saxlanıldı ✓");
  };

  const markTirReturned = async () => {
    if (!trip.tirNo) return;
    const today = new Date().toISOString().slice(0, 10);
    await onPersistState(
      (prev) => ({
        ...prev,
        tirs: prev.tirs.map((c) => (c.no === trip.tirNo ? { ...c, status: "qay" } : c)),
        trips: prev.trips.map((t) =>
          t.id === trip.id
            ? { ...t, docs: { ...(t.docs || {}), tirret: { got: true, date: today } } }
            : t
        ),
      }),
      `TIR Carnet № ${trip.tirNo} sürücüdən geri alındı ✓`
    );
  };

  return (
    <div className="space-y-4 text-[12.5px]">
      {renderLegTopBar()}
      <TransitSubStepBar steps={unloadSteps} activeIdx={sub} onSelect={setSub} />

      {sub === 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Boşaltma Yerinə Çatdı (Tarix)</label>
              <input type="date" value={unlArr} onChange={(e) => setUnlArr(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Faktiki Boşaltma Tarixi</label>
              <input type="date" value={unlDt} onChange={(e) => setUnlDt(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Boşaltma Saatı</label>
              <input type="time" value={unlTm} onChange={(e) => setUnlTm(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
          </div>

          {/* Automatic Waiting / Demurrage Calculator */}
          <div
            className={`p-3.5 rounded-[11px] border flex flex-wrap items-center justify-between gap-3 ${
              billableWaitDays > 0 ? "bg-amber-50 border-amber-300 text-amber-950" : "bg-emerald-50 border-emerald-200 text-emerald-950"
            }`}
          >
            <div className="space-y-0.5">
              <div className="font-extrabold">
                {billableWaitDays > 0
                  ? `⚠ Gözləmə (Demeraj) aşkarlandı: ${totalWaitDays} gün (pulsuz limit: ${waitFreeDays} gün / ${waitFreeH} saat)`
                  : `✓ Gözləmə limiti daxilindədir (${totalWaitDays} gün / pulsuz limit: ${waitFreeDays} gün)`}
              </div>
              <div className="text-[11.5px]">
                {billableWaitDays > 0
                  ? `Ödənişli əlavə gözləmə: ${billableWaitDays} gün × ${waitRate} ${waitCur} = ${demurrageAmount.toLocaleString()} ${waitCur}`
                  : `Gözləmə tarifi: ${waitRate} ${waitCur}/gün (3. Qiymət etapından gəlir)`}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={saving} onClick={() => saveUnloadingAndDemurrage(false)} className="uyol-btn-secondary px-3.5 py-1.5 font-bold cursor-pointer">
                Tarixi Saxla
              </button>
              {billableWaitDays > 0 && (
                <button type="button" disabled={saving} onClick={() => saveUnloadingAndDemurrage(true)} className="uyol-btn-primary px-3.5 py-1.5 font-bold cursor-pointer">
                  + İnvoice-a Demeraj Yaz ({demurrageAmount} {waitCur})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {sub === 1 && (
        <div className="space-y-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükləmə Odometri (km)</label>
              <div className="uyol-input w-full px-3 py-2 bg-[#ECEEF4] font-mono font-bold text-[#475569]">
                {odoLdNum > 0 ? `${odoLdNum.toLocaleString()} km` : "Yükləmədə qeyd edilməyib"}
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Boşaltma Odometri (km) *</label>
              <input type="number" value={odoUn} onChange={(e) => setOdoUn(e.target.value)} placeholder="məs: 484480" className="uyol-input w-full px-3 py-2 bg-white font-mono font-bold" />
            </div>
            <button type="button" disabled={saving} onClick={saveUnloadingOdo} className="uyol-btn-primary px-4 py-2 font-bold cursor-pointer">
              🔢 Yürüşü Hesabla &amp; Saxla
            </button>
          </div>

          {odoInvalid && (
            <div className="p-2.5 rounded-[9px] bg-red-50 border border-red-300 text-red-800 font-bold text-[12px]">
              ⚠ Boşaltma odometri ({odoUnNum.toLocaleString()} km) yükləmə odometrindən ({odoLdNum.toLocaleString()} km) kiçik və ya bərabər ola bilməz.
            </div>
          )}

          {drivenKm > 0 && (
            <div className="p-3 rounded-[10px] bg-emerald-50 border border-emerald-200 text-emerald-950 flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold">
                ✓ Faktiki yürüş: {drivenKm.toLocaleString()} km
              </span>
              <span className="text-[12px]">
                1 km gəlir: <b>{(fin.price / drivenKm).toFixed(2)} {fin.cur}/km</b> · 1 km xərc: <b>{(fin.costs / drivenKm).toFixed(2)} {fin.cur}/km</b>
              </span>
            </div>
          )}
        </div>
      )}

      {sub === 2 && (
        <div className="space-y-3">
          {/* Signed CMR 24 & POD */}
          <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] space-y-3">
            <div className="font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#0284C7]" /> İmzalı CMR (24-cü xana — Yük Təhvil Alındı) &amp; POD
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Təhvil Tarixi (CMR 24-cü xana)</label>
                <input type="date" value={cmr2Dt} onChange={(e) => setCmr2Dt(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükü Qəbul Edən Şəxs / İmza (Ad Soyad)</label>
                <input value={cmr2Who} onChange={(e) => setCmr2Who(e.target.value)} placeholder="məs: Rəşad Quliyev (Anbar müdiri)" className="uyol-input w-full px-3 py-2 bg-white" />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
              <input type="checkbox" checked={podGot} onChange={(e) => setPodGot(e.target.checked)} className="w-4 h-4 accent-[#1E1E1E]" />
              <span>POD (Təhvil Təsdiqi / Foto-skan) alınıb və yoxlanılıb ✓</span>
            </label>
          </div>

          {/* TIR Carnet Return */}
          {trip.tirNo && (
            <div className={`p-3.5 rounded-[11px] border flex flex-wrap items-center justify-between gap-2 ${tirReturned ? "bg-emerald-50 border-emerald-200 text-emerald-950" : "bg-amber-50 border-amber-200 text-amber-950"}`}>
              <div className="inline-flex items-center gap-2 font-bold">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>
                  TIR Carnet № {trip.tirNo}: {tirReturned ? "Sürücüdən geri alınıb (ABADA təhvilinə hazır) ✓" : "Hələ sürücüdədir — geri alınmalıdır"}
                </span>
              </div>
              {!tirReturned && (
                <button type="button" disabled={saving} onClick={markTirReturned} className="uyol-btn-primary px-3.5 py-1.5 font-bold cursor-pointer">
                  TIR Sürücüdən Geri Alındı ✓
                </button>
              )}
            </div>
          )}

          {/* Damage Claim (Zərər Aktı) */}
          <div className="p-3.5 rounded-[11px] bg-white border border-[#E4E7F0] space-y-2.5">
            <label className="inline-flex items-center gap-2 font-extrabold text-[#1E1E1E] cursor-pointer">
              <input type="checkbox" checked={hasClaim} onChange={(e) => setHasClaim(e.target.checked)} className="w-4 h-4 accent-red-600" />
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <span>Yükdə zərər / əskiklik var (Zərər Aktı &amp; Sığorta İddiası)</span>
            </label>

            {hasClaim && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-[#ECECF2]">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Zərər / Əskiklik İzahı</label>
                  <input value={claimDesc} onChange={(e) => setClaimDesc(e.target.value)} placeholder="məs: 2 palet qablaşma əzilib" className="uyol-input w-full px-3 py-1.5" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">İddia Məbləği</label>
                  <div className="flex gap-1">
                    <input type="number" step="any" value={claimAmt} onChange={(e) => setClaimAmt(e.target.value)} className="uyol-input flex-1 px-2.5 py-1.5 font-bold" />
                    <select value={claimCur} onChange={(e) => setClaimCur(e.target.value)} className="uyol-input w-18 px-1.5 py-1.5 bg-white">
                      <option value="USD">USD</option>
                      <option value="EUR">EUR</option>
                      <option value="AZN">AZN</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Sığorta / Status</label>
                  <select value={claimStatus} onChange={(e) => setClaimStatus(e.target.value)} className="uyol-input w-full px-2.5 py-1.5 bg-white">
                    <option value="Açıq">Açıq (Araşdırılır)</option>
                    <option value="Sığortada">Sığorta şirkətində</option>
                    <option value="Ödənildi">Ödənildi</option>
                    <option value="Bağlı">Bağlı</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Sığorta Şirkəti (CMR sığortası)</label>
                  <input value={claimIns} onChange={(e) => setClaimIns(e.target.value)} placeholder="məs: Paşa Sığorta / Atəşgah" className="uyol-input w-full px-3 py-1.5" />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button type="button" disabled={saving} onClick={saveSignedCmrAndClaim} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
              📄 İmzalı CMR &amp; Təhvil Məlumatlarını Saxla ✓
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => saveUnloadingAndDemurrage(false)}
            className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> Yadda Saxla
          </button>
          {totalLegs > 1 && (
            <button type="button" onClick={() => onRemoveLeg(leg.id)} className="px-3 py-2 rounded-[9px] bg-red-50 hover:bg-red-100 text-red-700 font-bold cursor-pointer">
              Etapı Sil
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {sub < unloadSteps.length - 1 && (
            <button type="button" onClick={() => setSub(sub + 1)} className="uyol-btn-secondary px-3.5 py-2 font-bold cursor-pointer">
              Növbəti addım →
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              await saveUnloadingAndDemurrage(false);
              await onSetLegStatus(leg.id, "completed", true);
            }}
            className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> Boşaltma &amp; Təhvil Tamamlandı ✓
          </button>
        </div>
      </div>
    </div>
  );
}

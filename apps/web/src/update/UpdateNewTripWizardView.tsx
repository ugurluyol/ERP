"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Globe2,
  MapPin,
  Package,
  Percent,
  Repeat,
  ShieldCheck,
  Trash2,
  Truck,
  UserCheck,
} from "lucide-react";
import {
  LEG_COLOR_PALETTE,
  TRANSPORT_MODE_META,
  UPDATE_STAGES,
  getContrastText,
  pickNextLegColor,
  type TransportLeg,
  type TransportMode,
  useUpdateRoadState,
} from "./useUpdateRoadState";
import { ColorSwatchBar, ModeIcon, UnifiedSingleRowTrack } from "./UpdateTrackComponents";
import { useHrDrivers } from "./useHrDrivers";
import { TAX_REGIME_LABELS, useCompanyContext } from "@/erp/CompanyContext";
import { apiFetch } from "@/lib/api";

const CARGO_PRESETS = [
  { name: "Tikinti materialları", pack: "Paleta", trl: "Tent", type: "FTL" },
  { name: "Qida & Meyvə-tərəvəz", pack: "Qutu", trl: "Refrijerator", type: "REF", ref: true },
  { name: "Sənaye avadanlığı", pack: "Paleta", trl: "Tent", type: "FTL" },
  { name: "Tekstil & Geyim", pack: "Qutu", trl: "Tent", type: "LTL" },
  { name: "Kimyəvi məhsul (ADR)", pack: "Çəllək", trl: "Tent", type: "FTL", adr: true },
  { name: "Konteyner yükü (40'HC)", pack: "Konteyner", trl: "Konteyner", type: "KONT" },
];

const WIZARD_STEPS = [
  { n: 1, key: "scope", title: "Reys Növü & Rol", question: "Reys hansı formada gedir?" },
  { n: 2, key: "route", title: "Müştəri & Marşrut", question: "Müştəri kimdir və haradan haraya gedir?" },
  { n: 3, key: "cargo", title: "Nə Daşınır?", question: "Yükün adı, çəkisi və xüsusiyyətləri" },
  { n: 4, key: "load", title: "Yükləmə Tarixi", question: "Nə vaxt yüklənir?" },
  { n: 5, key: "vehicle", title: "Nəqliyyat & Sürücü", question: "Hansı nəqliyyat, rəng və HR sürücü ilə?" },
  { n: 6, key: "price", title: "Qiymət & Ödəniş", question: "Qiymət, ƏDV və ödəniş şərti nədir?" },
  { n: 7, key: "confirm", title: "Yoxlama & Təsdiq", question: "Hər şey düzdür?" },
] as const;

function addDaysIso(baseIso: string, days: number): string {
  const dt = new Date(`${baseIso}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return baseIso;
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

interface WizardLegDraft {
  mode: TransportMode;
  color: string;
  from: string;
  to: string;
  vehicle: string;
  trailer: string;
  driver: string;
  carrier: string;
  kind: "oz" | "ortaq" | "kenar";
  transferHub: string;
  transferReason: string;
}

export function UpdateNewTripWizardView({
  onCreatedGoTrips,
  onNotify,
}: {
  onCreatedGoTrips: () => void;
  onNotify: (msg: string) => void;
}) {
  const { state, saving, persist } = useUpdateRoadState(onNotify);
  const { drivers: hrDrivers, loading: hrLoading } = useHrDrivers();
  const { companies, activeCompany, defaultCompany, reloadCompanies } = useCompanyContext();

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [step, setStep] = useState(1);

  // Step 1: Scope, Legal Entity (Multi-Company!) & Contract Role
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
  const [intercompanyLeaseAmt, setIntercompanyLeaseAmt] = useState<string>("");
  const [scope, setScope] = useState<"int" | "dom">("int");
  const [co, setCo] = useState<"E" | "S" | "K">("E");
  const [usRole, setUsRole] = useState<"İcraçı" | "Sifarişçi">("İcraçı");
  const [grp, setGrp] = useState<"one" | "v1" | "v2">("one");

  const resolvedCompany = useMemo(() => {
    const targetId = selectedCompanyId || (activeCompany && activeCompany.status !== "frozen" ? activeCompany.id : "") || defaultCompany?.id || "";
    return companies.find((c) => c.id === targetId) || defaultCompany || companies[0] || null;
  }, [selectedCompanyId, activeCompany, defaultCompany, companies]);

  const alternativeActiveCompany = useMemo(
    () =>
      companies.find(
        (c) =>
          c.id !== resolvedCompany?.id &&
          c.status !== "frozen" &&
          c.tax_alert_level !== "critical"
      ) || null,
    [companies, resolvedCompany]
  );

  // Step 2: Client & Route
  const [client, setClient] = useState("");
  const [clientType, setClientType] = useState<"sirket" | "fiziki">("sirket");
  const [snd, setSnd] = useState("");
  const [rcv, setRcv] = useState("");
  const [from, setFrom] = useState("Bakı");
  const [to, setTo] = useState("İstanbul");
  const [via, setVia] = useState("Qırmızı Körpü · Sarp");

  // Step 3: Cargo
  const [cargoName, setCargoName] = useState("Kommersiya yükü");
  const [cargoWeight, setCargoWeight] = useState("20");
  const [cargoUnit, setCargoUnit] = useState<"t" | "kq">("t");
  const [cargoM3, setCargoM3] = useState("82");
  const [cargoPcs, setCargoPcs] = useState("33");
  const [cargoPack, setCargoPack] = useState("Paleta");
  const [cargoTrl, setCargoTrl] = useState("Tent");
  const [cargoType, setCargoType] = useState("FTL");
  const [cargoAdr, setCargoAdr] = useState(false);
  const [cargoRef, setCargoRef] = useState(false);
  const [cargoTemp, setCargoTemp] = useState("+2…+6 °C");
  const [cargoBig, setCargoBig] = useState(false);

  // Step 4: Load date
  const [loadDate, setLoadDate] = useState(todayIso);

  // Step 5: Vehicles (1 or multimodal legs) + HR Drivers + TIR
  const [planLegs, setPlanLegs] = useState<WizardLegDraft[]>([
    {
      mode: "avto",
      color: LEG_COLOR_PALETTE[0].hex,
      from: "",
      to: "",
      vehicle: "",
      trailer: "",
      driver: "",
      carrier: "UYOL Parkı",
      kind: "oz",
      transferHub: "",
      transferReason: "",
    },
  ]);
  const [tirNo, setTirNo] = useState("");

  // Step 6: Price, VAT, Payment Scheme, Waiting
  const [price, setPrice] = useState("3200");
  const [cur, setCur] = useState("USD");
  const [vatMode, setVatMode] = useState<"0" | "18" | "exempt">("0");
  const [bill, setBill] = useState<"adv" | "one" | "cash">("adv");
  const [advPct, setAdvPct] = useState("50");
  const [pdays, setPdays] = useState("15");
  const [pm, setPm] = useState<"Köçürmə" | "Nağd" | "Qarışıq">("Köçürmə");
  const [waitH, setWaitH] = useState("48");
  const [waitRate, setWaitRate] = useState("100");
  const [carrCost, setCarrCost] = useState("");
  const [carrCur, setCarrCur] = useState("USD");
  const [notes, setNotes] = useState("");

  // Combined driver list: HR drivers first, then fallback local road drivers not already in HR
  const allDriverOptions = useMemo(() => {
    const hrNames = new Set(hrDrivers.map((d) => d.full_name.toLowerCase()));
    const fallback = (state.drivers || [])
      .filter((d) => d.name && !hrNames.has(d.name.toLowerCase()))
      .map((d) => ({
        name: d.name,
        phone: d.phone || "",
        source: "local" as const,
        canDispatch: true,
        badge: d.docs?.ves ? `Vəsiqə: ${d.docs.ves}` : "Yerli siyahı",
        assignedPlate: "",
      }));
    return [
      ...hrDrivers.map((d) => ({
        name: d.full_name,
        phone: d.phone,
        source: "hr" as const,
        canDispatch: d.can_dispatch,
        badge: d.can_dispatch
          ? `HR · ${d.license_categories}${d.has_adr ? " · ADR" : ""}`
          : `HR · ⚠ Sənəd bloklu`,
        assignedPlate: d.assigned_vehicle_plate,
      })),
      ...fallback,
    ];
  }, [hrDrivers, state.drivers]);

  const availableTirs = useMemo(
    () => state.tirs.filter((t) => t.status === "anbar" || t.status === "sur"),
    [state.tirs]
  );

  const matchedRoute = useMemo(
    () =>
      state.routes.find(
        (r) =>
          String(r.from || "").toLowerCase() === from.trim().toLowerCase() &&
          String(r.to || "").toLowerCase() === to.trim().toLowerCase()
      ) || null,
    [state.routes, from, to]
  );

  const cargoKgNum = useMemo(
    () => (cargoUnit === "t" ? Number(cargoWeight || 0) * 1000 : Number(cargoWeight || 0)),
    [cargoWeight, cargoUnit]
  );

  const priceNum = Number(price || 0);
  const vatPct = vatMode === "18" ? 18 : 0;
  const vatAmt = Math.round(((priceNum * vatPct) / 100) * 100) / 100;
  const advAmt = bill === "one" ? 0 : Math.round(((priceNum * Number(advPct || 0)) / 100) * 100) / 100;
  const hasExternalCarrier = usRole === "Sifarişçi" || planLegs.some((l) => l.kind !== "oz");

  // Auto-detect Inter-company Fleet Lease when first selected truck belongs to a sister legal entity
  const intercompanyInfo = useMemo(() => {
    if (!resolvedCompany) return null;
    const firstPlate = planLegs[0]?.vehicle?.trim();
    if (!firstPlate) return null;
    const truck = state.trucks.find((v) => v.plate === firstPlate);
    const ownerCid = truck?.ownerCompanyId;
    if (!ownerCid || ownerCid === resolvedCompany.id) return null;
    const ownerComp = companies.find((c) => c.id === ownerCid);
    if (!ownerComp) return null;
    return { truckPlate: firstPlate, ownerComp, operatingComp: resolvedCompany };
  }, [planLegs, state.trucks, resolvedCompany, companies]);

  const handleScopeChange = (nextScope: "int" | "dom") => {
    setScope(nextScope);
    setVatMode(nextScope === "dom" ? "18" : "0");
    if (nextScope === "dom") {
      setCur("AZN");
      setFrom("Bakı");
      setTo("Gəncə");
      setVia("Bakı–Qazax magistralı");
    } else {
      setCur("USD");
      setFrom("Bakı");
      setTo("İstanbul");
      setVia("Qırmızı Körpü · Sarp");
    }
  };

  const applyTruckToLeg = (legIdx: number, plate: string) => {
    const found = state.trucks.find((v) => v.plate === plate);
    const hrForPlate = hrDrivers.find(
      (d) => d.assigned_vehicle_plate && d.assigned_vehicle_plate.toUpperCase() === plate.toUpperCase()
    );
    setPlanLegs((prev) =>
      prev.map((lg, i) => {
        if (i !== legIdx) return lg;
        return {
          ...lg,
          vehicle: plate,
          trailer: found?.trailer || lg.trailer,
          driver: hrForPlate?.full_name || found?.driver || lg.driver,
          kind: found?.own === "ortaq" || found?.own === "kenar" ? found.own : "oz",
          carrier: found?.carrier || (found?.own === "kenar" ? "Kənar daşıyıcı" : "UYOL Parkı"),
        };
      })
    );
  };

  const buildPreviewLegs = (code: string): TransportLeg[] =>
    planLegs.map((lg, idx) => {
      const segFrom =
        lg.from.trim() ||
        (idx === 0 ? from.trim() || "Çıxış" : planLegs[idx - 1]?.transferHub?.trim() || "Ötürmə məntəqəsi");
      const segTo =
        lg.to.trim() ||
        (idx === planLegs.length - 1 ? to.trim() || "Təyinat" : lg.transferHub.trim() || "Ötürmə məntəqəsi");
      const vehLabel = [lg.vehicle.trim(), lg.trailer.trim()].filter(Boolean).join(" / ") || "Təyin edilməyib";
      return {
        id: `leg-${code}-${idx + 1}`,
        seq: idx + 1,
        mode: lg.mode,
        color: lg.color || LEG_COLOR_PALETTE[idx % LEG_COLOR_PALETTE.length].hex,
        from: segFrom,
        to: segTo,
        vehicle: vehLabel,
        driver: lg.driver.trim(),
        carrier: lg.carrier.trim() || "UYOL Parkı",
        status: "planned",
        startDate: idx === 0 ? loadDate : "",
        endDate: "",
        transferHub: idx < planLegs.length - 1 ? lg.transferHub.trim() || segTo : "",
        transferReason: idx < planLegs.length - 1 ? lg.transferReason.trim() || "Nəqliyyat dəyişimi" : "",
        note: "",
      };
    });

  const canAdvanceStep = (): { ok: boolean; reason?: string } => {
    if (step === 2) {
      if (!client.trim()) return { ok: false, reason: "Müştəri / sifarişçi adını seçin və ya yazın." };
      if (!from.trim() || !to.trim()) return { ok: false, reason: "Çıxış və təyinat şəhərlərini yazın." };
      if (from.trim().toLowerCase() === to.trim().toLowerCase()) {
        return { ok: false, reason: "Çıxış və təyinat nöqtəsi eyni ola bilməz." };
      }
    }
    if (step === 3 && (!cargoName.trim() || cargoKgNum <= 0)) {
      return { ok: false, reason: "Yükün adını və brutto çəkisini (0-dan böyük) yazın." };
    }
    if (step === 4 && !loadDate) {
      return { ok: false, reason: "Yükləmə tarixini seçin." };
    }
    if (step === 6 && usRole === "İcraçı" && priceNum <= 0) {
      return { ok: false, reason: "Müştəri qiymətini daxil edin." };
    }
    return { ok: true };
  };

  const goNext = () => {
    const chk = canAdvanceStep();
    if (!chk.ok) {
      onNotify(chk.reason || "Məlumatları tamamlayın.");
      return;
    }
    setStep((s) => Math.min(WIZARD_STEPS.length, s + 1));
  };

  const handleSubmit = async () => {
    if (!client.trim() || !from.trim() || !to.trim()) {
      onNotify("Müştəri, Çıxış və Təyinat şəhərlərini daxil edin.");
      setStep(2);
      return;
    }

    const baseNum = state.trips.length + 501;
    const code = `U-${baseNum}`;
    const nowDate = new Date().toISOString().slice(0, 10);
    const nowTime = new Date().toTimeString().slice(0, 5);
    const nowStr = `${nowDate} ${nowTime}`;
    const normalizedLegs = buildPreviewLegs(code);

    const hasVehicle = planLegs.some((x) => Boolean(x.vehicle.trim()));
    const hasPrice = priceNum > 0 || Number(carrCost || 0) > 0;

    const tl = UPDATE_STAGES.map((s) => ({
      name: s.name,
      done: s.idx === 0 || (s.idx === 1 && hasVehicle) || (s.idx === 2 && hasPrice),
      date: s.idx === 0 ? nowDate : "",
      time: s.idx === 0 ? nowTime : "",
      at: s.idx === 0 ? nowStr : "",
    }));

    const newTrip = {
      id: code,
      co,
      companyId: resolvedCompany?.id || "",
      companyCode: resolvedCompany?.code || co,
      companyName: resolvedCompany?.name || "",
      isIntercompany: Boolean(intercompanyInfo),
      ownerCompanyId: intercompanyInfo?.ownerComp.id || resolvedCompany?.id || "",
      scope,
      us: usRole,
      grp,
      client: client.trim(),
      clientType,
      snd: snd.trim() || client.trim(),
      rcv: rcv.trim(),
      from: from.trim(),
      to: to.trim(),
      via: via.trim(),
      load: loadDate,
      mode: normalizedLegs[0]?.mode || "avto",
      cargo: {
        name: cargoName.trim() || "Kommersiya yükü",
        kg: Math.round(cargoKgNum),
        m3: Number(cargoM3 || 0),
        pcs: Number(cargoPcs || 1),
        pack: cargoPack,
        trl: cargoTrl,
        type: cargoType,
        adr: cargoAdr,
        temp: cargoRef ? cargoTemp || "+2…+6 °C" : "Adi",
        big: cargoBig,
      },
      price: usRole === "Sifarişçi" ? 0 : priceNum,
      cur,
      bill,
      advPct: bill === "one" ? 0 : Number(advPct || 0),
      dp: {
        vatMode,
        vat: vatPct,
        pdays: Number(pdays || 15),
        pm,
        waitH: Number(waitH || 48),
        wait: Number(waitRate || 100),
        waitCur: cur,
      },
      veh: planLegs.map((lg) => ({
        truck: lg.vehicle.trim(),
        trailer: lg.trailer.trim(),
        driver: lg.driver.trim(),
        carrier: lg.carrier.trim() || "UYOL Parkı",
        kind: lg.kind,
        cost: Number(carrCost || 0),
        cur: carrCur,
      })),
      legs: normalizedLegs,
      tirNo: tirNo.trim(),
      docs: {
        req: { got: true, date: nowDate, f: { dt: nowDate } },
        price: hasPrice ? { got: true, date: nowDate, f: { dt: nowDate } } : undefined,
      },
      exp:
        hasExternalCarrier && Number(carrCost || 0) > 0
          ? [
              {
                id: `exp-carr-${Date.now()}`,
                date: nowDate,
                cat: "Daşıyıcı haqqı",
                amt: Number(carrCost),
                cur: carrCur,
                stageKey: "prep-1",
                note: `${planLegs[0]?.carrier || "Daşıyıcı"} razılaşması`,
              },
            ]
          : [],
      pay: [],
      ev: [],
      tl,
      note: notes.trim(),
    };

    const ok = await persist((prev) => {
      const nextTirs = prev.tirs.map((t) =>
        tirNo.trim() && t.no === tirNo.trim()
          ? {
              ...t,
              status: "reys",
              trip: code,
              truck: normalizedLegs[0]?.vehicle || "",
              driver: normalizedLegs[0]?.driver || "",
            }
          : t
      );
      return {
        ...prev,
        trips: [newTrip, ...prev.trips],
        tirs: nextTirs,
      };
    }, `Yeni reys ${code} (${normalizedLegs.length > 1 ? `${normalizedLegs.length} nəqliyyatlı multimodal` : "birbaşa"}) yaradıldı ✓`);

    if (ok) {
      // If Inter-company fleet lease amount was specified, auto-post to 03-finance for Holding Elimination!
      if (intercompanyInfo && Number(intercompanyLeaseAmt || 0) > 0) {
        apiFetch("/api/v1/finance/intercompany", {
          method: "POST",
          body: JSON.stringify({
            trip_code: code,
            vehicle_plate: intercompanyInfo.truckPlate,
            owner_company_id: intercompanyInfo.ownerComp.id,
            owner_company_name: intercompanyInfo.ownerComp.name,
            operating_company_id: intercompanyInfo.operatingComp.id,
            operating_company_name: intercompanyInfo.operatingComp.name,
            entry_date: loadDate,
            entry_type: "fleet_lease",
            amount_orig: Number(intercompanyLeaseAmt),
            currency: cur,
            description: `Daxili avtopark icarəsi · ${code} (${intercompanyInfo.truckPlate})`,
          }),
        }).catch(() => {});
      }
      reloadCompanies();
      onCreatedGoTrips();
    }
  };

  const currentStepMeta = WIZARD_STEPS[step - 1];
  const previewCode = `U-${state.trips.length + 501}`;
  const previewLegs = useMemo(() => buildPreviewLegs(previewCode), [planLegs, from, to, loadDate, previewCode]);
  const previewTrip = useMemo(
    () => ({
      id: previewCode,
      from: from || "Çıxış",
      to: to || "Təyinat",
      price: priceNum,
      cur,
      legs: previewLegs,
      tl: UPDATE_STAGES.map((s) => ({
        name: s.name,
        done: s.idx === 0 || (s.idx === 1 && planLegs.some((x) => x.vehicle.trim())) || (s.idx === 2 && priceNum > 0),
        date: s.idx === 0 ? todayIso : "",
      })),
    }),
    [previewCode, from, to, priceNum, cur, previewLegs, planLegs, todayIso]
  );

  return (
    <div className="uyol-card p-5 space-y-5 text-[12.5px]">
      {/* TOP STEP PROGRESS HEADER (Logistika V.yeni spirit) */}
      <div className="space-y-3 border-b border-[#ECECF2] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
              ADDIM {step} / {WIZARD_STEPS.length} · {currentStepMeta.title}
            </div>
            <h3 className="text-[20px] font-extrabold text-[#1E1E1E] mt-0.5">{currentStepMeta.question}</h3>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#F5FBD1] border border-[#DDF32C] font-mono text-[12px] font-extrabold text-[#1E1E1E]">
            Yeni Reys: {previewCode}
          </span>
        </div>

        {/* Clickable horizontal step indicators */}
        <div className="flex flex-wrap items-center gap-1.5">
          {WIZARD_STEPS.map((st, idx) => {
            const active = st.n === step;
            const passed = st.n < step;
            return (
              <React.Fragment key={st.key}>
                <button
                  type="button"
                  onClick={() => setStep(st.n)}
                  className={`px-3 py-1.5 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1.5 border transition-all cursor-pointer ${
                    active
                      ? "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
                      : passed
                        ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                        : "bg-white border-[#DDE1EE] text-[#475569] hover:border-[#1E1E1E]"
                  }`}
                >
                  <span
                    className={`w-4.5 h-4.5 rounded-full text-[10px] font-extrabold inline-flex items-center justify-center ${
                      passed
                        ? "bg-emerald-600 text-white"
                        : active
                          ? "bg-[#DDF32C] text-[#1E1E1E]"
                          : "bg-[#F2F2F7] text-[#64748B]"
                    }`}
                  >
                    {passed ? <Check className="w-3 h-3 stroke-[3]" /> : st.n}
                  </span>
                  <span>{st.title}</span>
                </button>
                {idx < WIZARD_STEPS.length - 1 && <span className="w-2.5 h-[2px] bg-[#E2E5EE]" />}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* ====================================================================
          STEP 1: HÜQUQİ ŞİRKƏT, REYS NÖVÜ & MÜQAVİLƏ ROLU
         ==================================================================== */}
      {step === 1 && (
        <div className="space-y-4">
          {/* Live Legal Entity Picker + Smart Tax Limit Alert */}
          {companies.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-[#1E1E1E]">
                0. Reys hansı hüquqi şirkətin adından gedir? (VÖEN, Bank &amp; Sənədlər buna görə çıxır)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {companies.map((c) => {
                  const selected = resolvedCompany?.id === c.id;
                  const frozen = c.status === "frozen";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={frozen}
                      onClick={() => setSelectedCompanyId(c.id)}
                      className={`p-3 rounded-[11px] border-2 text-left transition-all ${
                        frozen
                          ? "bg-red-50/50 border-red-200 opacity-60 cursor-not-allowed"
                          : selected
                            ? "bg-[#F5FBD1] border-[#1E1E1E] cursor-pointer"
                            : "bg-white border-[#DDE1EE] hover:border-[#1E1E1E] cursor-pointer"
                      }`}
                      style={{ borderLeftWidth: 5, borderLeftColor: c.color || "#DDF32C" }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-extrabold text-[#1E1E1E] truncate">{c.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[10px] font-bold shrink-0">
                          {c.code}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#555555] mt-0.5">
                        {frozen
                          ? `❄ Dondurulub (${c.frozen_reason || "keçid bağlı"})`
                          : `VÖEN: ${c.voen || "—"} · ${TAX_REGIME_LABELS[c.tax_regime] || c.tax_regime}`}
                      </div>
                      {c.annual_tax_limit_azn > 0 && (
                        <div
                          className={`text-[10.5px] font-bold mt-1 ${
                            c.tax_alert_level === "critical"
                              ? "text-red-700"
                              : c.tax_alert_level === "warning"
                                ? "text-amber-700"
                                : "text-emerald-700"
                          }`}
                        >
                          Limit: {c.tax_limit_utilization_pct}% ({c.ytd_revenue_azn.toLocaleString("az-AZ")} / {c.annual_tax_limit_azn.toLocaleString("az-AZ")} AZN)
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {resolvedCompany &&
                (resolvedCompany.tax_alert_level === "warning" || resolvedCompany.tax_alert_level === "critical") && (
                  <div
                    className={`p-3 rounded-[10px] border flex flex-wrap items-center justify-between gap-2 text-[12px] ${
                      resolvedCompany.tax_alert_level === "critical"
                        ? "bg-red-50 border-red-300 text-red-900"
                        : "bg-amber-50 border-amber-300 text-amber-950"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        «{resolvedCompany.name}» illik vergi limitinin {resolvedCompany.tax_limit_utilization_pct}%-nə çatıb!
                      </span>
                    </span>
                    {alternativeActiveCompany && (
                      <button
                        type="button"
                        onClick={() => setSelectedCompanyId(alternativeActiveCompany.id)}
                        className="px-3 py-1 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-extrabold cursor-pointer"
                      >
                        → «{alternativeActiveCompany.short_name || alternativeActiveCompany.name}» şirkətinə keç
                      </button>
                    )}
                  </div>
                )}
            </div>
          )}

          <div className="space-y-2">
            <div className="font-bold text-[#1E1E1E]">1. İstiqamət tipi (vergi və sənədlər avtomatik seçilir)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  ["int", "🌍 Beynəlxalq Daşıma", "CMR, Gömrük bəyannaməsi, TIR Carnet / DOZVOL · ƏDV 0%"],
                  ["dom", "🇦🇿 Ölkədaxili Daşıma (Azərbaycan)", "Yerli qaimə / e-Qaimə · Standart ƏDV 18% · AZN"],
                ] as const
              ).map(([val, title, desc]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleScopeChange(val)}
                  className={`p-4 rounded-[12px] border-2 text-left cursor-pointer transition-all ${
                    scope === val
                      ? "bg-[#F5FBD1] border-[#1E1E1E]"
                      : "bg-white border-[#E2E5EE] hover:border-[#1E1E1E]/50"
                  }`}
                >
                  <div className="text-[14px] font-extrabold text-[#1E1E1E]">{title}</div>
                  <div className="text-[11.5px] text-[#555555] mt-1">{desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="font-bold text-[#1E1E1E]">2. Müqavilədə biz kimik?</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    ["İcraçı", "İcraçı (Daşıyıcı)", "Müştəriyə daşıma xidməti göstəririk"],
                    ["Sifarişçi", "Sifarişçi", "Daşımanı başqa şirkətdən sifariş edirik"],
                  ] as const
                ).map(([val, title, desc]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setUsRole(val)}
                    className={`p-3 rounded-[11px] border text-left cursor-pointer ${
                      usRole === val ? "bg-[#1E1E1E] text-white border-[#1E1E1E]" : "bg-white border-[#DDE1EE] hover:border-[#1E1E1E]"
                    }`}
                  >
                    <div className={`font-extrabold ${usRole === val ? "text-[#DDF32C]" : "text-[#1E1E1E]"}`}>{title}</div>
                    <div className={`text-[11px] mt-0.5 ${usRole === val ? "text-white/75" : "text-[#64748B]"}`}>{desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-bold text-[#1E1E1E]">3. Reysdə neçə yük var? &amp; Hesab növü</div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["one", "Bir yük (FTL)", "1 yükləmə → 1 boşaltma"],
                    ["v1", "Çox nöqtə", "1 sifarişçi · bir neçə ünvan"],
                    ["v2", "Qrupaj (LTL)", "Bir neçə sifarişçi"],
                  ] as const
                ).map(([val, title, desc]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setGrp(val);
                      setCargoType(val === "v2" ? "LTL" : "FTL");
                    }}
                    className={`p-2.5 rounded-[10px] border text-left cursor-pointer ${
                      grp === val ? "bg-[#F5FBD1] border-[#1E1E1E]" : "bg-white border-[#DDE1EE] hover:border-[#1E1E1E]"
                    }`}
                  >
                    <div className="font-extrabold text-[#1E1E1E] text-[12px]">{title}</div>
                    <div className="text-[10.5px] text-[#555555] mt-0.5">{desc}</div>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(
                  [
                    ["E", "Rəsmi Şirkət (Yerli)"],
                    ["S", "Xarici Partnyor Hesabı"],
                    ["K", "Nağd (Kassa)"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setCo(val)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                      co === val ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]" : "bg-[#F6F7FB] border-[#DDE1EE] text-[#475569]"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          STEP 2: MÜŞTƏRİ & MARŞRUT
         ==================================================================== */}
      {step === 2 && (
        <div className="space-y-4">
          {/* Quick Client Cards */}
          {state.clients.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-[#64748B]">Müştəri siyahısından 1 kliklə seç:</div>
              <div className="flex flex-wrap gap-1.5">
                {state.clients.slice(0, 8).map((c, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setClient(c.name);
                      if (!snd) setSnd(c.name);
                    }}
                    className={`px-3 py-1.5 rounded-[9px] text-[12px] font-bold border cursor-pointer transition-all ${
                      client === c.name
                        ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                        : "bg-[#F6F7FB] border-[#DDE1EE] text-[#1E1E1E] hover:border-[#1E1E1E]"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#555555] mb-1">
                {usRole === "Sifarişçi" ? "Daşıyıcı Şirkət (İcraçı) *" : "Müştəri / Sifarişçi *"}
              </label>
              <input
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="Şirkət və ya şəxs adını yazın"
                className="uyol-input w-full px-3 py-2 font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Müştəri Növü</label>
              <select
                value={clientType}
                onChange={(e) => setClientType(e.target.value as any)}
                className="uyol-input w-full px-3 py-2 bg-white"
              >
                <option value="sirket">Hüquqi şəxs (Şirkət)</option>
                <option value="fiziki">Fiziki şəxs</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Göndərən (CMR Xana 1)</label>
              <input value={snd} onChange={(e) => setSnd(e.target.value)} placeholder={client || "Göndərən"} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Çıxış Şəhəri *</label>
              <input value={from} onChange={(e) => setFrom(e.target.value)} className="uyol-input w-full px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Təyinat Şəhəri *</label>
              <input value={to} onChange={(e) => setTo(e.target.value)} className="uyol-input w-full px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Tranzit / Sərhəd Yolu</label>
              <input value={via} onChange={(e) => setVia(e.target.value)} placeholder="məs: Qırmızı Körpü · Sarp" className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Alan (CMR Xana 2)</label>
              <input value={rcv} onChange={(e) => setRcv(e.target.value)} placeholder="Yükü qəbul edən" className="uyol-input w-full px-3 py-2" />
            </div>
          </div>

          {state.routes.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-bold text-[#64748B] inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#0284C7]" /> Hazır Marşrut Şablonları:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {state.routes.map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => {
                      setFrom(rt.from || "");
                      setTo(rt.to || "");
                      if (rt.via) setVia(rt.via);
                    }}
                    className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold border cursor-pointer transition-colors ${
                      from === rt.from && to === rt.to
                        ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                        : "bg-[#F2F2F7] border-transparent hover:border-[#1E1E1E]"
                    }`}
                  >
                    {rt.from} → {rt.to} ({rt.km} km · ~{rt.days}g)
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          STEP 3: NƏ DAŞINIR? (YÜK PARAMETRLƏRİ)
         ==================================================================== */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#64748B] inline-flex items-center gap-1">
              <Package className="w-3.5 h-3.5 text-[#0284C7]" /> Sürətli Yük Şablonu (qablaşma və qoşqu avtomatik seçilir):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {CARGO_PRESETS.map((pr) => (
                <button
                  key={pr.name}
                  type="button"
                  onClick={() => {
                    setCargoName(pr.name);
                    setCargoPack(pr.pack);
                    setCargoTrl(pr.trl);
                    setCargoType(pr.type);
                    setCargoAdr(Boolean(pr.adr));
                    setCargoRef(Boolean(pr.ref));
                  }}
                  className={`p-2.5 rounded-[10px] border text-left cursor-pointer transition-all ${
                    cargoName === pr.name
                      ? "bg-[#F5FBD1] border-[#1E1E1E]"
                      : "bg-white border-[#DDE1EE] hover:border-[#1E1E1E]"
                  }`}
                >
                  <div className="font-extrabold text-[#1E1E1E] text-[11.5px] leading-tight">{pr.name}</div>
                  <div className="text-[10px] text-[#64748B] mt-0.5">{pr.pack} · {pr.trl}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükün adı / təsviri *</label>
              <input value={cargoName} onChange={(e) => setCargoName(e.target.value)} className="uyol-input w-full px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Brutto Çəki *</label>
              <div className="flex gap-1.5">
                <input type="number" step="any" value={cargoWeight} onChange={(e) => setCargoWeight(e.target.value)} className="uyol-input flex-1 px-3 py-2 font-extrabold" />
                <select value={cargoUnit} onChange={(e) => setCargoUnit(e.target.value as any)} className="uyol-input w-20 px-2 py-2 bg-white font-bold">
                  <option value="t">ton</option>
                  <option value="kq">kq</option>
                </select>
              </div>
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
                {["Paleta", "Qutu", "Rulon", "Paket", "Kisə", "Çəllək", "Big-bag", "Konteyner", "Ədəd"].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Qoşqu Növü</label>
              <select value={cargoTrl} onChange={(e) => setCargoTrl(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="Tent">Tent (92m³)</option>
                <option value="Refrijerator">Refrijerator</option>
                <option value="Konteyner">Konteyner (40&apos;HC / 20&apos;)</option>
                <option value="Platforma">Platforma / Tral</option>
                <option value="SOLO">Qoşqusuz yük maşını</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükləmə Tipi</label>
              <select value={cargoType} onChange={(e) => setCargoType(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="FTL">FTL (Tam maşın)</option>
                <option value="LTL">LTL (Qrupaj)</option>
                <option value="REF">Refrijerator</option>
                <option value="KONT">Konteyner</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCargoAdr((v) => !v)}
              className={`px-3.5 py-2 rounded-[10px] border font-bold cursor-pointer ${
                cargoAdr ? "bg-amber-100 border-amber-400 text-amber-950" : "bg-white border-[#DDE1EE] text-[#475569]"
              }`}
            >
              ⚠ Təhlükəli yük (ADR)
            </button>
            <button
              type="button"
              onClick={() => setCargoRef((v) => !v)}
              className={`px-3.5 py-2 rounded-[10px] border font-bold cursor-pointer ${
                cargoRef ? "bg-sky-100 border-sky-400 text-sky-950" : "bg-white border-[#DDE1EE] text-[#475569]"
              }`}
            >
              ❄ Soyuducu / Temperatur
            </button>
            {cargoRef && (
              <input value={cargoTemp} onChange={(e) => setCargoTemp(e.target.value)} placeholder="+2…+6 °C" className="uyol-input w-32 px-3 py-1.5 font-bold" />
            )}
            <button
              type="button"
              onClick={() => setCargoBig((v) => !v)}
              className={`px-3.5 py-2 rounded-[10px] border font-bold cursor-pointer ${
                cargoBig ? "bg-purple-100 border-purple-400 text-purple-950" : "bg-white border-[#DDE1EE] text-[#475569]"
              }`}
            >
              📏 İriqabaritli / Ağır yük
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          STEP 4: NƏ VAXT YÜKLƏNİR?
         ==================================================================== */}
      {step === 4 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: "Bu gün", date: todayIso },
              { label: "Sabah", date: addDaysIso(todayIso, 1) },
              { label: "Birisi gün", date: addDaysIso(todayIso, 2) },
            ].map((opt) => (
              <button
                key={opt.date}
                type="button"
                onClick={() => setLoadDate(opt.date)}
                className={`p-4 rounded-[12px] border-2 text-left cursor-pointer transition-all ${
                  loadDate === opt.date
                    ? "bg-[#F5FBD1] border-[#1E1E1E]"
                    : "bg-white border-[#E2E5EE] hover:border-[#1E1E1E]/50"
                }`}
              >
                <div className="font-extrabold text-[15px] text-[#1E1E1E] inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" /> {opt.label}
                </div>
                <div className="text-[12px] font-mono text-[#555555] mt-1">{opt.date}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-[12px] bg-[#F6F7FB] border border-[#E4E7F0]">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Başqa tarix seçin</label>
              <input type="date" value={loadDate} onChange={(e) => setLoadDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white font-bold" />
            </div>
            <div className="flex flex-col justify-center">
              <div className="text-[11px] font-bold text-[#64748B]">Təxmini Çatma Proqnozu</div>
              <div className="text-[14px] font-extrabold text-[#1E1E1E] mt-0.5">
                {matchedRoute
                  ? `${addDaysIso(loadDate, Math.ceil(Number(matchedRoute.days || 3)))} (~${matchedRoute.days} gün · ${matchedRoute.km} km)`
                  : `${addDaysIso(loadDate, scope === "dom" ? 1 : 4)} (~${scope === "dom" ? "1" : "4"} gün)`}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          STEP 5: NƏQLİYYAT, RƏNG & HR SÜRÜCÜ (MULTİMODAL DƏSTƏKLİ)
         ==================================================================== */}
      {step === 5 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-emerald-600" />
                <span>
                  Nəqliyyat Zənciri ({planLegs.length} nəqliyyat{planLegs.length > 1 ? ` · ${planLegs.length - 1} dəyişim` : " · Birbaşa"})
                </span>
              </div>
              <div className="text-[11.5px] text-[#64748B]">
                Sürücü siyahısı birbaşa <b>İnsan Resursları (HR)</b> servisindən yüklənir ({hrLoading ? "yüklənir..." : `${hrDrivers.length} HR sürücü`}).
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setPlanLegs((p) => [
                  ...p,
                  {
                    mode: "avto",
                    color: pickNextLegColor(p.map((x) => x.color)),
                    from: p[p.length - 1]?.transferHub || "",
                    to,
                    vehicle: "",
                    trailer: "",
                    driver: "",
                    carrier: "UYOL Partner",
                    kind: "ortaq",
                    transferHub: "",
                    transferReason: "",
                  },
                ])
              }
              className="uyol-btn-secondary px-3.5 py-2 text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Repeat className="w-3.5 h-3.5" /> + Nəqliyyat Dəyişimi / Etap Əlavə Et
            </button>
          </div>

          {planLegs.map((lg, idx) => (
            <div
              key={idx}
              className="p-4 rounded-[12px] bg-[#FAFBFD] border border-[#DCE0EC] space-y-3"
              style={{ borderLeftWidth: 5, borderLeftColor: lg.color }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1"
                    style={{ backgroundColor: lg.color, color: getContrastText(lg.color) }}
                  >
                    <ModeIcon mode={lg.mode} className="w-3 h-3" />
                    Nəqliyyat {idx + 1} · {TRANSPORT_MODE_META[lg.mode].short}
                  </span>
                  <div className="flex items-center gap-1">
                    {(Object.keys(TRANSPORT_MODE_META) as TransportMode[]).map((mk) => (
                      <button
                        key={mk}
                        type="button"
                        onClick={() =>
                          setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, mode: mk } : x)))
                        }
                        className={`px-2 py-1 rounded-[7px] text-[10.5px] font-bold border cursor-pointer ${
                          lg.mode === mk
                            ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                            : "bg-white border-[#DDE1EE] text-[#475569]"
                        }`}
                      >
                        {TRANSPORT_MODE_META[mk].short}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <ColorSwatchBar
                    value={lg.color}
                    compact
                    onChange={(hex) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, color: hex } : x)))}
                  />
                  {planLegs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPlanLegs((p) => p.filter((_, i) => i !== idx))}
                      className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Quick fleet truck picker for road legs */}
              {lg.mode === "avto" && state.trucks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {state.trucks.slice(0, 6).map((tk) => (
                    <button
                      key={tk.plate}
                      type="button"
                      onClick={() => applyTruckToLeg(idx, tk.plate)}
                      className={`px-2.5 py-1 rounded-[8px] text-[11px] font-mono font-bold border cursor-pointer ${
                        lg.vehicle === tk.plate
                          ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                          : "bg-white border-[#DDE1EE] text-[#1E1E1E] hover:border-[#1E1E1E]"
                      }`}
                    >
                      🚛 {tk.plate} {tk.driver ? `(${tk.driver})` : ""}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Nəqliyyat / Vaqon / Gəmi №</label>
                  <input
                    value={lg.vehicle}
                    onChange={(e) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, vehicle: e.target.value } : x)))}
                    placeholder={TRANSPORT_MODE_META[lg.mode].vehiclePlaceholder}
                    className="uyol-input w-full px-2.5 py-1.5 bg-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Qoşqu / Konteyner №</label>
                  <input
                    value={lg.trailer}
                    list="wiz-trailers"
                    onChange={(e) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, trailer: e.target.value } : x)))}
                    placeholder="məs: 99-ZP-104"
                    className="uyol-input w-full px-2.5 py-1.5 bg-white font-mono"
                  />
                  <datalist id="wiz-trailers">
                    {state.trailers.map((tr) => (
                      <option key={tr.plate} value={tr.plate}>{tr.type}</option>
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Sürücü (HR Bazası)</label>
                  <select
                    value={lg.driver}
                    onChange={(e) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, driver: e.target.value } : x)))}
                    className="uyol-input w-full px-2.5 py-1.5 bg-white"
                  >
                    <option value="">Sürücü seçin...</option>
                    {allDriverOptions.map((dr) => (
                      <option key={`${dr.source}-${dr.name}`} value={dr.name}>
                        {dr.name} ({dr.badge})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Mülkiyyət / Daşıyıcı</label>
                  <select
                    value={lg.kind}
                    onChange={(e) =>
                      setPlanLegs((p) =>
                        p.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                kind: e.target.value as any,
                                carrier: e.target.value === "oz" ? "UYOL Parkı" : x.carrier || "Partner",
                              }
                            : x
                        )
                      )
                    }
                    className="uyol-input w-full px-2.5 py-1.5 bg-white"
                  >
                    <option value="oz">Öz maşınımız</option>
                    <option value="ortaq">Partnyor / İcarə</option>
                    <option value="kenar">Kənar daşıyıcı</option>
                  </select>
                </div>

                {planLegs.length > 1 && (
                  <>
                    <div>
                      <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Etap Çıxış</label>
                      <input
                        value={lg.from}
                        onChange={(e) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, from: e.target.value } : x)))}
                        placeholder={idx === 0 ? from : planLegs[idx - 1]?.transferHub || "Ötürmə"}
                        className="uyol-input w-full px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Etap Təyinat / Ötürmə Hub</label>
                      <input
                        value={idx < planLegs.length - 1 ? lg.transferHub : lg.to}
                        onChange={(e) =>
                          setPlanLegs((p) =>
                            p.map((x, i) =>
                              i === idx
                                ? idx < planLegs.length - 1
                                  ? { ...x, transferHub: e.target.value, to: e.target.value }
                                  : { ...x, to: e.target.value }
                                : x
                            )
                          )
                        }
                        placeholder={idx < planLegs.length - 1 ? "məs: Poti Limanı / Sarp" : to}
                        className="uyol-input w-full px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Daşıyıcı Şirkət</label>
                      <input
                        value={lg.carrier}
                        onChange={(e) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, carrier: e.target.value } : x)))}
                        className="uyol-input w-full px-2.5 py-1.5 bg-white"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}

          {/* Optional TIR Carnet Picker (International trips) */}
          {intercompanyInfo && (
            <div className="p-3.5 rounded-[11px] bg-sky-50 border border-sky-300 text-sky-950 space-y-2">
              <div className="font-extrabold text-[12.5px]">
                🔄 Şirkətlərarası (Inter-company) Avtopark İstifadəsi Aşkarlandı!
              </div>
              <div className="text-[11.5px]">
                <b>{intercompanyInfo.truckPlate}</b> maşını <b>{intercompanyInfo.ownerComp.name}</b> şirkətinin balansındadır, amma bu reys <b>{intercompanyInfo.operatingComp.name}</b> adından satılır. Holdinq P&amp;L-də ikiqat sayılmanın qarşısı avtomatik alınacaq (Elimination).
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11.5px] font-bold">Daxili icarə / subpodrat məbləği ({cur}, opsional):</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={intercompanyLeaseAmt}
                  onChange={(e) => setIntercompanyLeaseAmt(e.target.value)}
                  placeholder="məs: 1200"
                  className="uyol-input w-36 px-2.5 py-1 bg-white font-bold"
                />
              </div>
            </div>
          )}

          {scope === "int" && (
            <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] flex flex-wrap items-center gap-3">
              <BookOpen className="w-4 h-4 text-[#0284C7] shrink-0" />
              <span className="font-bold text-[#1E1E1E]">TIR Carnet bağla (istəyə görə):</span>
              <select value={tirNo} onChange={(e) => setTirNo(e.target.value)} className="uyol-input flex-1 min-w-[220px] px-3 py-1.5 bg-white">
                <option value="">Hələ bağlama (4. Sənədlər etapında seçilər)</option>
                {availableTirs.map((t) => (
                  <option key={t.no} value={t.no}>
                    № {t.no} · {t.sheets} vərəq · Etibarlıdır: {t.valid}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          STEP 6: QİYMƏT, ƏDV & ÖDƏNİŞ ŞƏRTİ
         ==================================================================== */}
      {step === 6 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {usRole === "İcraçı" && (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Müştəri Qiyməti *</label>
                  <input
                    type="number"
                    step="any"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="uyol-input w-full px-3 py-2 text-[16px] font-extrabold"
                  />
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
                  <label className="block text-[11px] font-bold text-[#555555] mb-1 inline-flex items-center gap-1">
                    <Percent className="w-3.5 h-3.5" /> ƏDV Rejimi
                  </label>
                  <select value={vatMode} onChange={(e) => setVatMode(e.target.value as any)} className="uyol-input w-full px-3 py-2 bg-white">
                    <option value="0">0% (Beynəlxalq)</option>
                    <option value="18">18% (Ölkədaxili)</option>
                    <option value="exempt">ƏDV-dən azad</option>
                  </select>
                </div>
              </>
            )}

            {hasExternalCarrier && (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcıya Ödəniş (Alış)</label>
                  <input
                    type="number"
                    step="any"
                    value={carrCost}
                    onChange={(e) => setCarrCost(e.target.value)}
                    placeholder="0"
                    className="uyol-input w-full px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcı Valyutası</label>
                  <select value={carrCur} onChange={(e) => setCarrCur(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="AZN">AZN</option>
                  </select>
                </div>
              </>
            )}
          </div>

          {usRole === "İcraçı" && (
            <div className="space-y-3 p-4 rounded-[12px] bg-[#F6F7FB] border border-[#E4E7F0]">
              <div className="font-bold text-[#1E1E1E]">Müştəri necə ödəyəcək?</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    ["adv", "Avans + Qalıq", "Yükləmədə avans, CMR sonrası qalıq"],
                    ["one", "Bir İnvoice (100%)", "İmzalı CMR-dən sonra tam ödəniş"],
                    ["cash", "Nağd hissə + İnvoice", "Qismən nağd, qalıq köçürmə"],
                  ] as const
                ).map(([k, t, d]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setBill(k)}
                    className={`p-3 rounded-[10px] border text-left cursor-pointer ${
                      bill === k ? "bg-[#F5FBD1] border-[#1E1E1E]" : "bg-white border-[#DDE1EE]"
                    }`}
                  >
                    <div className="font-extrabold text-[#1E1E1E]">{t}</div>
                    <div className="text-[11px] text-[#555555]">{d}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {bill !== "one" && (
                  <div>
                    <label className="block text-[11px] font-bold text-[#555555] mb-1">Avans (%) = {advAmt} {cur}</label>
                    <input type="number" min="0" max="100" value={advPct} onChange={(e) => setAdvPct(e.target.value)} className="uyol-input w-full px-3 py-1.5 bg-white font-bold" />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Ödəniş Müddəti (gün)</label>
                  <input type="number" min="0" value={pdays} onChange={(e) => setPdays(e.target.value)} className="uyol-input w-full px-3 py-1.5 bg-white" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Üsul</label>
                  <select value={pm} onChange={(e) => setPm(e.target.value as any)} className="uyol-input w-full px-3 py-1.5 bg-white">
                    <option value="Köçürmə">Köçürmə</option>
                    <option value="Nağd">Nağd</option>
                    <option value="Qarışıq">Qarışıq</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Gözləmə (Demeraj)</label>
                  <div className="flex gap-1">
                    <input type="number" value={waitH} onChange={(e) => setWaitH(e.target.value)} title="Pulsuz saat" className="uyol-input w-16 px-2 py-1.5 bg-white" />
                    <input type="number" value={waitRate} onChange={(e) => setWaitRate(e.target.value)} title="Günlük tarif" className="uyol-input flex-1 px-2 py-1.5 bg-white" />
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-[#555555] mb-1">Əlavə Qeyd</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Dispetçer və ya müqavilə qeydi..." className="uyol-input w-full px-3 py-2" />
          </div>
        </div>
      )}

      {/* ====================================================================
          STEP 7: YOXLAMA & TƏSDİQ («Hər şey düzdür?»)
         ==================================================================== */}
      {step === 7 && (
        <div className="space-y-4">
          {/* Live 1-row colored track preview */}
          <div className="p-4 rounded-[12px] bg-[#FAFBFD] border border-[#DCE0EC] space-y-2">
            <div className="text-[11px] font-bold uppercase text-[#64748B]">
              Reysin 1-Sətirli Etap Xətti Önizləməsi ({previewLegs.length} nəqliyyat)
            </div>
            <UnifiedSingleRowTrack trip={previewTrip} legs={previewLegs} compact onSelectNode={() => {}} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-[11px] bg-white border border-[#E4E7F0] space-y-1">
              <div className="text-[10.5px] font-bold uppercase text-[#64748B]">Müştəri &amp; Marşrut</div>
              <div className="font-extrabold text-[#1E1E1E]">{client}</div>
              <div className="text-[12px] font-bold text-[#0284C7]">{from} → {to}</div>
              <div className="text-[11px] text-[#64748B]">
                {scope === "dom" ? "🇦🇿 Ölkədaxili" : "🌍 Beynəlxalq"} · Yükləmə: {loadDate}
              </div>
            </div>

            <div className="p-3.5 rounded-[11px] bg-white border border-[#E4E7F0] space-y-1">
              <div className="text-[10.5px] font-bold uppercase text-[#64748B]">Yük</div>
              <div className="font-extrabold text-[#1E1E1E]">{cargoName}</div>
              <div className="text-[12px] text-[#475569]">
                {(cargoKgNum / 1000).toFixed(1)} t · {cargoM3} m³ · {cargoPcs} {cargoPack}
              </div>
              <div className="text-[11px] text-[#64748B]">
                {cargoType} {cargoAdr ? "· ⚠ ADR" : ""} {cargoRef ? `· ❄ ${cargoTemp}` : ""}
              </div>
            </div>

            <div className="p-3.5 rounded-[11px] bg-white border border-[#E4E7F0] space-y-1">
              <div className="text-[10.5px] font-bold uppercase text-[#64748B]">Nəqliyyatlar ({previewLegs.length})</div>
              {previewLegs.map((lg, i) => (
                <div key={lg.id} className="flex items-center gap-1.5 text-[11.5px]">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: lg.color }}
                  />
                  <b className="font-mono">{i + 1}. {lg.vehicle}</b>
                  <span className="text-[#64748B] truncate">{lg.driver || "Sürücüsüz"}</span>
                </div>
              ))}
              {tirNo && <div className="text-[11px] font-mono text-emerald-700 font-bold">TIR: {tirNo}</div>}
            </div>

            <div className="p-3.5 rounded-[11px] bg-[#1E1E1E] text-white space-y-1">
              <div className="text-[10.5px] font-bold uppercase text-[#DDF32C]">Maliyyə &amp; Şərtlər</div>
              <div className="text-[18px] font-extrabold">
                {priceNum.toLocaleString()} {cur}
                {vatAmt > 0 && <span className="text-[12px] text-[#CFCFD8]"> (+{vatAmt} ƏDV)</span>}
              </div>
              <div className="text-[11px] text-[#CFCFD8]">
                {bill === "one" ? "Bir invoice (100%)" : `Avans ${advPct}% (${advAmt} ${cur})`} · {pdays} gün · {pm}
              </div>
              <div className="text-[11px] text-[#DDF32C]">Gözləmə: {waitH}s pulsuz, +{waitRate} {cur}/gün</div>
            </div>
          </div>
        </div>
      )}

      {/* FOOTER NAVIGATION */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#ECECF2]">
        <button
          type="button"
          disabled={step <= 1}
          onClick={() => setStep((s) => Math.max(1, s - 1))}
          className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Geri
        </button>

        {step < WIZARD_STEPS.length ? (
          <button
            type="button"
            onClick={goNext}
            className="uyol-btn-primary px-6 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            İrəli <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="px-6 py-2.5 rounded-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> Reysi Aç və İdarəetməyə Keç ✓
          </button>
        )}
      </div>
    </div>
  );
}

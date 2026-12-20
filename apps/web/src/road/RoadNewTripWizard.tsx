"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Plus, Trash2, Truck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ownershipLabel } from "./RoadShared";

interface Props {
  onNotify: (msg: string) => void;
  onCreated: (trips: any[], orderGroupCode: string) => void;
  initialBackOfTrip?: any | null;
}

interface StopDraft {
  id: string;
  type: "ld" | "un";
  place: string;
  who: string;
  kg: string;
}

interface UnitDraft {
  truck_plate: string;
  trailer_plate: string;
  driver_name: string;
  ownership_kind: string;
  carrier_name: string;
  tir_carnet_no: string;
}

function addDaysIso(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

type StepKey = "client" | "route" | "via" | "stops" | "cargo" | "load" | "truck" | "ok";

export function RoadNewTripWizardView({ onNotify, onCreated, initialBackOfTrip }: Props) {
  const [stepKey, setStepKey] = useState<StepKey>("client");
  const [refs, setRefs] = useState<any>({ routes: [], clients: [], carriers: [], cargo_presets: [] });
  const [fleet, setFleet] = useState<any>({ vehicles: [], trailers: [], drivers: [] });
  const [tirs, setTirs] = useState<any[]>([]);
  const [eligibility, setEligibility] = useState<{ eligible: any[]; blocked: any[]; doc_strict_mode: boolean }>({
    eligible: [],
    blocked: [],
    doc_strict_mode: false,
  });
  const [submitting, setSubmitting] = useState(false);

  // Wizard fields (exact original question sequence, purely logistics — no finance/company/price questions)
  const [clientName, setClientName] = useState("");
  const [senderName, setSenderName] = useState("");
  const [receiverName, setReceiverName] = useState("");

  const [scope, setScope] = useState<"dom" | "int">(initialBackOfTrip?.scope === "dom" ? "dom" : "int");
  const [origin, setOrigin] = useState(initialBackOfTrip ? initialBackOfTrip.destination : "");
  const [destination, setDestination] = useState(initialBackOfTrip ? initialBackOfTrip.origin : "");
  const [viaRoute, setViaRoute] = useState("");
  const [distanceKm, setDistanceKm] = useState(0);
  const [estDays, setEstDays] = useState(3);
  const [requiredVisas, setRequiredVisas] = useState<string[]>([]);
  const [requiresPlaton, setRequiresPlaton] = useState(false);

  const [multiStop, setMultiStop] = useState(false);
  const [stops, setStops] = useState<StopDraft[]>([]);

  const [cargoName, setCargoName] = useState("Ümumi kommersiya yükü");
  const [weightVal, setWeightVal] = useState("20");
  const [weightUnit, setWeightUnit] = useState<"t" | "kq">("t");
  const [cargoM3, setCargoM3] = useState("");
  const [cargoPcs, setCargoPcs] = useState("");
  const [cargoPack, setCargoPack] = useState("Paleta");
  const [cargoLdm, setCargoLdm] = useState("");
  const [cargoType, setCargoType] = useState("FTL");
  const [cargoTemp, setCargoTemp] = useState("Adi");
  const [cargoAdr, setCargoAdr] = useState(false);

  const [loadDate, setLoadDate] = useState(addDaysIso(0));

  const [units, setUnits] = useState<UnitDraft[]>([
    initialBackOfTrip
      ? {
          truck_plate: initialBackOfTrip.truck_plate || "",
          trailer_plate: initialBackOfTrip.trailer_plate || "",
          driver_name: initialBackOfTrip.driver_name || "",
          ownership_kind: initialBackOfTrip.ownership_kind || "oz",
          carrier_name: initialBackOfTrip.carrier_name || "",
          tir_carnet_no: "",
        }
      : {
          truck_plate: "",
          trailer_plate: "",
          driver_name: "",
          ownership_kind: "oz",
          carrier_name: "",
          tir_carnet_no: "",
        },
  ]);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    Promise.all([
      apiFetch<any>("/api/v1/road/references"),
      apiFetch<any>("/api/v1/road/fleet"),
      apiFetch<any>("/api/v1/road/tir-carnets"),
    ])
      .then(([r, f, t]) => {
        setRefs(r);
        setFleet(f);
        setTirs((t.carnets || []).filter((c: any) => c.status === "anbar" || c.status === "sur"));
      })
      .catch(() => {});
  }, []);

  const scopedRoutes = (refs.routes || []).filter((r: any) => r.scope === scope);
  const matchingAlternatives = scopedRoutes.filter(
    (r: any) => r.origin === origin && r.destination === destination
  );

  // Exact original step order; 'via' is dynamically skipped when <2 alternatives exist
  const activeSteps: StepKey[] = [
    "client",
    "route",
    ...(matchingAlternatives.length > 1 ? (["via"] as StepKey[]) : []),
    "stops",
    "cargo",
    "load",
    "truck",
    "ok",
  ];
  const stepIndex = Math.max(0, activeSteps.indexOf(stepKey));

  const loadEligibility = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        scope,
        load_date: loadDate,
        est_days: String(estDays || 3),
        required_visas: requiredVisas.join(","),
        requires_platon: String(requiresPlaton),
      });
      const res = await apiFetch<any>(`/api/v1/road/fleet/eligibility?${params.toString()}`);
      setEligibility(res);
    } catch {
      // ignore
    }
  }, [scope, loadDate, estDays, requiredVisas, requiresPlaton]);

  useEffect(() => {
    if (stepKey === "truck") {
      loadEligibility();
    }
  }, [stepKey, loadEligibility]);

  const pickRoute = (r: any) => {
    setOrigin(r.origin);
    setDestination(r.destination);
    setViaRoute(r.via_name || "");
    setDistanceKm(Number(r.distance_km || 0));
    setEstDays(Number(r.est_days || 3));
    setRequiredVisas(r.required_visas || []);
    setRequiresPlaton(Boolean(r.requires_platon));
  };

  const canNext = () => {
    if (stepKey === "client") return Boolean(clientName.trim());
    if (stepKey === "route") return Boolean(origin.trim() && destination.trim());
    if (stepKey === "via") return Boolean(viaRoute.trim());
    if (stepKey === "stops") return !multiStop || stops.some((s) => s.place.trim());
    if (stepKey === "cargo") return Boolean(cargoName.trim() && Number(weightVal) > 0);
    if (stepKey === "load") return Boolean(loadDate);
    return true;
  };

  const goStep = (dir: -1 | 1) => {
    const nextIdx = stepIndex + dir;
    if (nextIdx >= 0 && nextIdx < activeSteps.length) {
      setStepKey(activeSteps[nextIdx]);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const kg = weightUnit === "t" ? Number(weightVal || 0) * 1000 : Number(weightVal || 0);
      const res = await apiFetch<any>("/api/v1/road/trips", {
        method: "POST",
        body: JSON.stringify({
          scope,
          client_name: clientName.trim(),
          sender_name: senderName.trim(),
          receiver_name: receiverName.trim(),
          origin: origin.trim(),
          destination: destination.trim(),
          via_route: viaRoute.trim(),
          distance_km: distanceKm,
          est_days: estDays,
          load_date: loadDate,
          cargo_name: cargoName.trim(),
          cargo_kg: kg,
          cargo_m3: Number(cargoM3 || 0),
          cargo_pcs: Number(cargoPcs || 0),
          cargo_pack: cargoPack,
          cargo_ldm: Number(cargoLdm || 0),
          cargo_type: cargoType,
          cargo_temp: cargoTemp,
          cargo_adr: cargoAdr,
          stops: multiStop
            ? stops
                .filter((s) => s.place.trim())
                .map((s) => ({
                  id: s.id,
                  type: s.type,
                  place: s.place.trim(),
                  who: s.who.trim(),
                  kg: Number(s.kg || 0),
                }))
            : [],
          units: units.map((u) => ({
            truck_plate: u.truck_plate.trim(),
            trailer_plate: u.trailer_plate.trim(),
            driver_name: u.driver_name.trim(),
            ownership_kind: u.ownership_kind || "oz",
            carrier_name: u.carrier_name.trim(),
            tir_carnet_no: u.tir_carnet_no.trim(),
          })),
          back_of_trip_code: initialBackOfTrip?.trip_code || "",
          notes: notes.trim(),
        }),
      });
      onNotify(
        res.created_count > 1
          ? `Çox-maşınlı sifariş ${res.order_group_code} (${res.created_count} maşın) yaradıldı!`
          : `Reys ${res.trips?.[0]?.trip_code} yaradıldı!`
      );
      onCreated(res.trips || [], res.order_group_code || "");
    } catch (err: any) {
      onNotify(err.message || "Reys yaradılmadı");
    } finally {
      setSubmitting(false);
    }
  };

  const assignEligibleVehicle = (unitIdx: number, v: any) => {
    setUnits((prev) =>
      prev.map((u, idx) =>
        idx === unitIdx
          ? {
              ...u,
              truck_plate: v.plate_number,
              trailer_plate: v.attached_trailer_plate || u.trailer_plate,
              driver_name: v.default_driver_name || u.driver_name,
              ownership_kind: v.ownership_kind || "oz",
              carrier_name: v.carrier_name || "",
            }
          : u
      )
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Progress Bar (.wbar) */}
      <div className="flex gap-1.5">
        {activeSteps.map((k, i) => (
          <div
            key={k}
            className={`flex-1 h-2 rounded-full transition-colors ${
              i <= stepIndex ? "bg-[#1E1E1E]" : "bg-[#E5E7EB]"
            } ${i === stepIndex ? "ring-2 ring-[#DDF32C]" : ""}`}
          />
        ))}
      </div>

      {initialBackOfTrip && (
        <div className="bg-[#DDF32C]/25 border border-[#1E1E1E]/20 rounded-2xl px-4 py-3 text-sm font-semibold text-[#1E1E1E]">
          🔁 Qayıdış reysi: <b>{initialBackOfTrip.trip_code}</b> ({initialBackOfTrip.truck_plate}) üçün geri yük yaradılır.
        </div>
      )}

      <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-6 space-y-5">
        {/* 1. Müştəri kimdir? */}
        {stepKey === "client" && (
          <>
            <div>
              <div className="text-xs font-bold text-[#6B7280] uppercase">Addım {stepIndex + 1} / {activeSteps.length}</div>
              <h2 className="text-2xl font-extrabold text-[#1E1E1E] mt-1">Müştəri kimdir?</h2>
              <p className="text-sm text-[#6B7280] mt-1">Siyahıdan seçin. Yoxdursa, aşağıda adını yazın.</p>
            </div>
            {(refs.clients || []).length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {refs.clients.slice(0, 9).map((c: any) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setClientName(c.name)}
                    className={`min-h-[80px] p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-center ${
                      clientName === c.name
                        ? "border-[#1E1E1E] bg-[#DDF32C]/25"
                        : "border-[#E5E7EB] bg-white hover:border-[#1E1E1E]/40"
                    }`}
                  >
                    <b className="text-base text-[#1E1E1E] truncate">{c.name}</b>
                    <span className="text-xs text-[#6B7280]">{c.phone || (c.entity_kind === "fiziki" ? "Fiziki şəxs" : "Şirkət")}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Siyahıda yoxdursa, müştərinin adını yaz</label>
                <input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Məs: AFEZCO MMC"
                  className="w-full h-14 px-4 rounded-xl border border-[#D1D5DB] bg-white text-lg font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Göndərən (CMR 1 — istəyə bağlı)</label>
                <input value={senderName} onChange={(e) => setSenderName(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Yükalan (CMR 2 — istəyə bağlı)</label>
                <input value={receiverName} onChange={(e) => setReceiverName(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
              </div>
            </div>
          </>
        )}

        {/* 2. Haradan haraya? */}
        {stepKey === "route" && (
          <>
            <div>
              <div className="text-xs font-bold text-[#6B7280] uppercase">Addım {stepIndex + 1} / {activeSteps.length}</div>
              <h2 className="text-2xl font-extrabold text-[#1E1E1E] mt-1">Haradan haraya?</h2>
              <p className="text-sm text-[#6B7280] mt-1">Tez-tez gedilən yollar yuxarıdadır, və ya özün yaz.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-[#1E1E1E]">Reys növü:</span>
              {[
                { id: "dom", label: "🇦🇿 Ölkədaxili" },
                { id: "int", label: "🌍 Beynəlxalq" },
              ].map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setScope(sc.id as "dom" | "int")}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                    scope === sc.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-white border border-[#D1D5DB] text-[#1E1E1E]"
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {scopedRoutes.map((r: any) => {
                const selected = origin === r.origin && destination === r.destination;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => pickRoute(r)}
                    className={`min-h-[88px] rounded-2xl p-4 text-left border-2 transition-all flex flex-col justify-center gap-1 ${
                      selected ? "border-[#1E1E1E] bg-[#DDF32C]/25" : "border-[#E5E7EB] bg-white hover:border-[#1E1E1E]/40"
                    }`}
                  >
                    <b className="text-lg text-[#1E1E1E]">{r.origin} → {r.destination}</b>
                    <span className="text-xs text-[#6B7280]">
                      {r.via_name} · {r.distance_km} km · ~{r.est_days} gün
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E5E7EB]">
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Haradan</label>
                <input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Bakı (AZ)" className="w-full h-14 px-4 rounded-xl border border-[#D1D5DB] bg-white text-lg font-semibold" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Haraya</label>
                <input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Moskva (RU)" className="w-full h-14 px-4 rounded-xl border border-[#D1D5DB] bg-white text-lg font-semibold" />
              </div>
            </div>
          </>
        )}

        {/* 3. Hansı yolla gedir? (only if >1 alternative) */}
        {stepKey === "via" && (
          <>
            <div>
              <div className="text-xs font-bold text-[#6B7280] uppercase">Addım {stepIndex + 1} / {activeSteps.length}</div>
              <h2 className="text-2xl font-extrabold text-[#1E1E1E] mt-1">Hansı yolla gedir?</h2>
              <p className="text-sm text-[#6B7280] mt-1">Bu istiqamətə bir neçə yol var. Məsafə, gün və sərhədlər yola görə dəyişir.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {matchingAlternatives.map((alt: any) => (
                <button
                  key={alt.id}
                  type="button"
                  onClick={() => pickRoute(alt)}
                  className={`min-h-[88px] rounded-2xl p-4 text-left border-2 flex flex-col justify-center gap-1 ${
                    viaRoute === alt.via_name ? "border-[#1E1E1E] bg-[#DDF32C]/25" : "border-[#E5E7EB] bg-white"
                  }`}
                >
                  <b className="text-base text-[#1E1E1E]">{alt.via_name}</b>
                  <span className="text-xs text-[#6B7280]">{alt.distance_km} km · ~{alt.est_days} gün · {(alt.borders || []).join(", ")}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {/* 4. Yükləmə və boşaltma neçə yerdədir? */}
        {stepKey === "stops" && (
          <>
            <div>
              <div className="text-xs font-bold text-[#6B7280] uppercase">Addım {stepIndex + 1} / {activeSteps.length}</div>
              <h2 className="text-2xl font-extrabold text-[#1E1E1E] mt-1">Yükləmə və boşaltma neçə yerdədir?</h2>
              <p className="text-sm text-[#6B7280] mt-1">
                Yükləmə: <b>{origin || "—"}</b> · boşaltma: <b>{destination || "—"}</b>. Arada başqa yükləmə və ya boşaltma nöqtəsi varsa, ikinci variantı seçin.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMultiStop(false)}
                className={`min-h-[88px] p-4 rounded-2xl border-2 text-left flex flex-col justify-center ${
                  !multiStop ? "border-[#1E1E1E] bg-[#DDF32C]/25" : "border-[#E5E7EB] bg-white"
                }`}
              >
                <b className="text-lg text-[#1E1E1E]">Bir yükləmə, bir boşaltma</b>
                <span className="text-xs text-[#6B7280]">Standart birbaşa marşrut</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMultiStop(true);
                  if (stops.length === 0) setStops([{ id: `stp-${Date.now()}`, type: "ld", place: "", who: "", kg: "" }]);
                }}
                className={`min-h-[88px] p-4 rounded-2xl border-2 text-left flex flex-col justify-center ${
                  multiStop ? "border-[#1E1E1E] bg-[#DDF32C]/25" : "border-[#E5E7EB] bg-white"
                }`}
              >
                <b className="text-lg text-[#1E1E1E]">Bir neçə nöqtə (Qruppaj)</b>
                <span className="text-xs text-[#6B7280]">Aralıq yükləmə / boşaltma əlavə et</span>
              </button>
            </div>
            {multiStop && (
              <div className="space-y-2 bg-[#F2F2F7] p-3.5 rounded-xl">
                {stops.map((st, idx) => (
                  <div key={st.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <select
                      value={st.type}
                      onChange={(e) => setStops((p) => p.map((x, i) => (i === idx ? { ...x, type: e.target.value as "ld" | "un" } : x)))}
                      className="sm:col-span-3 h-10 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold"
                    >
                      <option value="ld">Əlavə yükləmə</option>
                      <option value="un">Aralıq boşaltma</option>
                    </select>
                    <input value={st.place} onChange={(e) => setStops((p) => p.map((x, i) => (i === idx ? { ...x, place: e.target.value } : x)))} placeholder="Şəhər / ünvan" className="sm:col-span-4 h-10 px-3 rounded-lg border border-[#D1D5DB] bg-white text-sm" />
                    <input value={st.who} onChange={(e) => setStops((p) => p.map((x, i) => (i === idx ? { ...x, who: e.target.value } : x)))} placeholder="Şirkət" className="sm:col-span-2 h-10 px-3 rounded-lg border border-[#D1D5DB] bg-white text-sm" />
                    <input type="number" value={st.kg} onChange={(e) => setStops((p) => p.map((x, i) => (i === idx ? { ...x, kg: e.target.value } : x)))} placeholder="kq" className="sm:col-span-2 h-10 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-sm" />
                    <button type="button" onClick={() => setStops((p) => p.filter((_, i) => i !== idx))} className="sm:col-span-1 h-10 grid place-items-center text-red-600">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setStops((p) => [...p, { id: `stp-${Date.now()}`, type: "un", place: "", who: "", kg: "" }])}
                  className="text-xs font-bold text-[#1E1E1E] bg-white border border-[#D1D5DB] px-3 py-1.5 rounded-lg flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Nöqtə əlavə et
                </button>
              </div>
            )}
          </>
        )}

        {/* 5. Nə daşınır? */}
        {stepKey === "cargo" && (
          <>
            <div>
              <div className="text-xs font-bold text-[#6B7280] uppercase">Addım {stepIndex + 1} / {activeSteps.length}</div>
              <h2 className="text-2xl font-extrabold text-[#1E1E1E] mt-1">Nə daşınır?</h2>
              <p className="text-sm text-[#6B7280] mt-1">Yükü seç: qablaşma və qoşqu növü özü seçilir. Sonra çəkini yaz.</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(refs.cargo_presets || []).map((c: any) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCargoName(c.name);
                    setCargoPack(c.default_pack || "Paleta");
                    setCargoTemp(c.default_temp || "Adi");
                  }}
                  className={`p-3 rounded-xl border-2 text-left transition-all ${
                    cargoName === c.name ? "border-[#1E1E1E] bg-[#DDF32C]/25" : "border-[#E5E7EB] bg-white"
                  }`}
                >
                  <b className="text-xs text-[#1E1E1E] block">{c.name}</b>
                  <span className="text-[11px] text-[#6B7280]">{c.default_pack} · {c.default_trailer_type}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Yükün adı *</label>
                <input value={cargoName} onChange={(e) => setCargoName(e.target.value)} className="w-full h-14 px-4 rounded-xl border border-[#D1D5DB] bg-white text-lg font-semibold" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Çəki *</label>
                <input type="number" step="any" value={weightVal} onChange={(e) => setWeightVal(e.target.value)} className="w-full h-14 px-3 rounded-xl border border-[#D1D5DB] bg-white text-lg font-bold" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Vahid</label>
                <select value={weightUnit} onChange={(e) => setWeightUnit(e.target.value as "t" | "kq")} className="w-full h-14 px-3 rounded-xl border border-[#D1D5DB] bg-white text-base font-bold">
                  <option value="t">ton</option>
                  <option value="kq">kq</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Həcm, m³</label>
                <input type="number" value={cargoM3} onChange={(e) => setCargoM3(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Yer sayı</label>
                <input type="number" value={cargoPcs} onChange={(e) => setCargoPcs(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Qablaşma</label>
                <select value={cargoPack} onChange={(e) => setCargoPack(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm">
                  {["Paleta", "Qutu", "Paket", "Rulon", "Yeşik", "Çəllək", "Yer"].map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Tip / LDM</label>
                <select value={cargoType} onChange={(e) => setCargoType(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm">
                  <option value="FTL">Tam maşın (FTL)</option>
                  <option value="LTL">Yığma yük (LTL)</option>
                  <option value="KONT">Konteyner</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#6B7280] mb-1">LDM</label>
                <input type="number" step="0.1" value={cargoLdm} onChange={(e) => setCargoLdm(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-bold text-[#6B7280] mb-1">Temperatur</label>
                <select value={cargoTemp} onChange={(e) => setCargoTemp(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm">
                  <option value="Adi">Adi</option>
                  <option value="Soyuq (+2...+8)">Soyuq (+2...+8°C)</option>
                  <option value="Dondurulmuş (-18)">Dondurulmuş (−18°C)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm font-bold text-[#1E1E1E] cursor-pointer pt-5">
                <input type="checkbox" checked={cargoAdr} onChange={(e) => setCargoAdr(e.target.checked)} className="w-5 h-5 accent-[#1E1E1E]" /> ADR
              </label>
            </div>
          </>
        )}

        {/* 6. Nə vaxt yüklənir? */}
        {stepKey === "load" && (
          <>
            <div>
              <div className="text-xs font-bold text-[#6B7280] uppercase">Addım {stepIndex + 1} / {activeSteps.length}</div>
              <h2 className="text-2xl font-extrabold text-[#1E1E1E] mt-1">Nə vaxt yüklənir?</h2>
              <p className="text-sm text-[#6B7280] mt-1">Düyməyə bas və ya tarixi seç.</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "Bu gün", val: addDaysIso(0) },
                { label: "Sabah", val: addDaysIso(1) },
                { label: "2 gün sonra", val: addDaysIso(2) },
              ].map((d) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => setLoadDate(d.val)}
                  className={`min-h-[84px] p-4 rounded-2xl border-2 text-left flex flex-col justify-center ${
                    loadDate === d.val ? "border-[#1E1E1E] bg-[#DDF32C]/25" : "border-[#E5E7EB] bg-white"
                  }`}
                >
                  <b className="text-lg text-[#1E1E1E]">{d.label}</b>
                  <span className="text-xs text-[#6B7280]">{d.val}</span>
                </button>
              ))}
            </div>
            <input type="date" value={loadDate} onChange={(e) => setLoadDate(e.target.value)} className="w-full max-w-xs h-14 px-4 rounded-xl border border-[#D1D5DB] bg-white text-lg font-bold" />
          </>
        )}

        {/* 7. Hansı maşınla? */}
        {stepKey === "truck" && (
          <>
            <div>
              <div className="text-xs font-bold text-[#6B7280] uppercase">Addım {stepIndex + 1} / {activeSteps.length}</div>
              <h2 className="text-2xl font-extrabold text-[#1E1E1E] mt-1">Hansı maşınla?</h2>
              <p className="text-sm text-[#6B7280] mt-1">
                {origin} → {destination} · yükləmə: <b className="text-[#1E1E1E]">{loadDate}</b>
                {requiredVisas.length > 0 && <> · lazım olan viza: <b className="text-[#1E1E1E]">{requiredVisas.join(", ")}</b></>}
              </p>
            </div>

            {units.map((u, uIdx) => (
              <div key={uIdx} className="bg-[#F2F2F7] rounded-2xl p-4 space-y-3 border border-[#E5E7EB]">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-extrabold text-[#1E1E1E] flex items-center gap-2">
                    <Truck className="w-4 h-4" />
                    {units.length > 1 ? `Maşın #${uIdx + 1} (ayrı qol reysi)` : "Nəqliyyat vasitəsi"}
                  </div>
                  {units.length > 1 && (
                    <button type="button" onClick={() => setUnits((p) => p.filter((_, i) => i !== uIdx))} className="text-xs font-bold text-red-600">
                      Sil
                    </button>
                  )}
                </div>

                {eligibility.eligible.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {eligibility.eligible.map((v) => {
                      const picked = u.truck_plate === v.plate_number;
                      return (
                        <button
                          key={v.vehicle_id}
                          type="button"
                          onClick={() => assignEligibleVehicle(uIdx, v)}
                          className={`p-3 rounded-xl border-2 text-left transition-all ${
                            picked ? "border-[#1E1E1E] bg-[#DDF32C]/30" : "border-[#E5E7EB] bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <b className="text-sm text-[#1E1E1E]">{v.plate_number}</b>
                            <div className="flex gap-1">
                              {v.has_tir_carnet && <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold">TIR ✓</span>}
                              <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-[10px] font-bold">{ownershipLabel(v.ownership_kind)}</span>
                            </div>
                          </div>
                          <div className="text-xs text-[#6B7280] mt-0.5">{v.brand_model || v.carrier_name || "—"} {v.default_driver_name ? `· ${v.default_driver_name}` : ""}</div>
                          {v.warnings?.length > 0 && <div className="text-[11px] text-amber-700 font-semibold mt-1">⚠ {v.warnings.join(", ")}</div>}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <input value={u.truck_plate} onChange={(e) => setUnits((p) => p.map((x, i) => (i === uIdx ? { ...x, truck_plate: e.target.value } : x)))} placeholder="Dartıcı №" className="h-10 px-3 rounded-lg border border-[#D1D5DB] bg-white text-sm font-bold" />
                  <input value={u.trailer_plate} onChange={(e) => setUnits((p) => p.map((x, i) => (i === uIdx ? { ...x, trailer_plate: e.target.value } : x)))} placeholder="Qoşqu №" className="h-10 px-3 rounded-lg border border-[#D1D5DB] bg-white text-sm" />
                  <input value={u.driver_name} onChange={(e) => setUnits((p) => p.map((x, i) => (i === uIdx ? { ...x, driver_name: e.target.value } : x)))} list="road-drivers-list" placeholder="Sürücü" className="h-10 px-3 rounded-lg border border-[#D1D5DB] bg-white text-sm" />
                  <select value={u.ownership_kind} onChange={(e) => setUnits((p) => p.map((x, i) => (i === uIdx ? { ...x, ownership_kind: e.target.value } : x)))} className="h-10 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold">
                    <option value="oz">Öz maşınımız</option>
                    <option value="ortaq">Partnyor maşın</option>
                    <option value="kenar">Kənar daşıyıcı</option>
                  </select>
                  {scope === "int" && (
                    <select value={u.tir_carnet_no} onChange={(e) => setUnits((p) => p.map((x, i) => (i === uIdx ? { ...x, tir_carnet_no: e.target.value } : x)))} className="col-span-2 h-10 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-semibold">
                      <option value="">TIR Carnet (seçməyə bilərsiz)</option>
                      {tirs.map((c) => <option key={c.id} value={c.carnet_no}>№ {c.carnet_no} ({c.pages_count} vərəq · {c.driver_name || "Anbar"})</option>)}
                    </select>
                  )}
                </div>
              </div>
            ))}

            <datalist id="road-drivers-list">
              {(fleet.drivers || []).map((d: any) => <option key={d.id} value={d.full_name} />)}
            </datalist>

            <button
              type="button"
              onClick={() => setUnits((p) => [...p, { truck_plate: "", trailer_plate: "", driver_name: "", ownership_kind: "oz", carrier_name: "", tir_carnet_no: "" }])}
              className="px-4 py-2.5 rounded-xl border border-dashed border-[#1E1E1E]/40 text-sm font-bold text-[#1E1E1E] hover:bg-[#DDF32C]/20 flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> Daha bir maşın əlavə et (çox-maşınlı sifariş)
            </button>

            {eligibility.blocked.length > 0 && (
              <details className="bg-red-50/70 border border-red-200 rounded-xl p-3.5 text-sm">
                <summary className="cursor-pointer font-bold text-red-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" /> Göstərilməyən maşınlar: {eligibility.blocked.length} — niyə? (bax)
                </summary>
                <div className="mt-2.5 space-y-1.5">
                  {eligibility.blocked.map((b) => (
                    <div key={b.vehicle_id} className="bg-white rounded-lg px-3 py-2 text-xs flex flex-wrap justify-between gap-2 border border-red-100">
                      <b className="text-[#1E1E1E]">{b.plate_number}</b>
                      <span className="text-red-700 font-semibold">⛔ {b.blockers.join(" · ")}</span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        )}

        {/* 8. Hər şey düzdür? */}
        {stepKey === "ok" && (
          <>
            <div>
              <div className="text-xs font-bold text-[#6B7280] uppercase">Addım {stepIndex + 1} / {activeSteps.length}</div>
              <h2 className="text-2xl font-extrabold text-[#1E1E1E] mt-1">Hər şey düzdür?</h2>
            </div>
            <div className="bg-[#F2F2F7] rounded-2xl p-4 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-[#6B7280]">Müştəri:</span><b>{clientName}</b></div>
              <div className="flex justify-between"><span className="text-[#6B7280]">Marşrut:</span><b>{origin} → {destination} {viaRoute ? `(${viaRoute})` : ""}</b></div>
              <div className="flex justify-between"><span className="text-[#6B7280]">Yük:</span><b>{cargoName} · {weightVal} {weightUnit} · {cargoType}</b></div>
              <div className="flex justify-between"><span className="text-[#6B7280]">Yükləmə:</span><b>{loadDate}</b></div>
              <div className="flex justify-between"><span className="text-[#6B7280]">Maşınlar:</span><b>{units.map((u) => u.truck_plate || "Təyin edilməyib").join(", ")}</b></div>
            </div>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Əlavə qeyd (istəyə bağlı)..." className="w-full p-3 rounded-xl border border-[#D1D5DB] bg-white text-sm" />
          </>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-[#E5E7EB]">
          <button type="button" disabled={stepIndex === 0} onClick={() => goStep(-1)} className="px-4 py-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold text-[#1E1E1E] disabled:opacity-40 flex items-center gap-2">
            <ArrowLeft className="w-4 h-4" /> Geri
          </button>
          {stepKey !== "ok" ? (
            <button type="button" disabled={!canNext()} onClick={() => goStep(1)} className="px-6 py-3 rounded-xl bg-[#DDF32C] hover:bg-[#d2e820] text-[#1E1E1E] font-extrabold text-sm disabled:opacity-40 flex items-center gap-2">
              Növbəti <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button type="button" disabled={submitting} onClick={handleSubmit} className="px-6 py-3 rounded-xl bg-[#DDF32C] hover:bg-[#d2e820] text-[#1E1E1E] font-extrabold text-base flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5" />
              {submitting ? "Yaradılır..." : units.length > 1 ? `Sifarişi yarat (${units.length} reys)` : "Reysi yarat"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

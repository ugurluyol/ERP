"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export const UPDATE_STAGES = [
  { idx: 0, short: "Sifariş", name: "1. Sifariş", desc: "Sifariş qeydə alındı" },
  { idx: 1, short: "Maşın", name: "2. Maşın", desc: "Dartıcı, qoşqu və sürücü təyin edildi" },
  { idx: 2, short: "Qiymət", name: "3. Qiymət", desc: "Daşıma qiyməti və şərtlər razılaşdırıldı" },
  { idx: 3, short: "Sənədlər", name: "4. Sənədlər", desc: "CMR, TIR, DOZVOL və gömrük sənədləri hazırdır" },
  { idx: 4, short: "Yükləndi", name: "5. Yükləndi", desc: "Yük maşına yükləndi və yola çıxdı" },
  { idx: 5, short: "Yolda", name: "6. Yolda", desc: "Tranzit, sərhəd keçidləri və nəqliyyat dəyişimləri" },
  { idx: 6, short: "Boşaltma", name: "7. Boşaldı", desc: "Yük təyinat ünvanında boşaldıldı (POD)" },
  { idx: 7, short: "Ödəniş", name: "8. Ödəniş", desc: "Müştəri ödənişi və hesablaşmalar" },
  { idx: 8, short: "Bağlandı", name: "9. Bağlandı", desc: "Reys tam bağlandı və arxivləndi" },
];

export type TransportMode = "avto" | "demiryol" | "deniz" | "bere" | "hava";

export interface TransportLeg {
  id: string;
  seq: number;
  mode: TransportMode;
  color: string;
  from: string;
  to: string;
  vehicle: string;
  driver: string;
  carrier: string;
  status: "planned" | "loaded" | "in_transit" | "completed";
  startDate?: string;
  endDate?: string;
  transferHub?: string;
  transferReason?: string;
  note?: string;
}

export interface CustomTripStage {
  id: string;
  name: string;
  short: string;
  /** Position in the 1-row track: after prep (0..3), inside a specific leg (`leg:<legId>`), or before payment (`before_pay`) */
  anchor: "after_prep" | "before_pay" | string;
  color: string;
  done: boolean;
  date?: string;
  time?: string;
  place?: string;
  note?: string;
}

export const STAGE_CHECKLIST_DOCS: Record<number, Array<{ key: string; label: string; required?: boolean }>> = {
  0: [
    { key: "req", label: "Müştəri sorğusu / Tələbnamə", required: true },
    { key: "zay", label: "Sifariş forması (Zayavka)" },
  ],
  1: [
    { key: "veh_ok", label: "Dartıcı / Qoşqu / Sürücü pasportları", required: true },
    { key: "carr_ok", label: "Daşıyıcı təsdiqi (kənar maşın üçün)" },
  ],
  2: [
    { key: "price", label: "Qiymət və ödəniş şərtləri razılaşması", required: true },
  ],
  3: [
    { key: "muq", label: "Daşıma Müqaviləsi", required: true },
    { key: "sif", label: "İmzalı Sifariş Forması", required: true },
    { key: "cmr1", label: "CMR / Konosament / Dəmiryolu qaiməsi", required: true },
    { key: "cinv", label: "Kommersiya İnvoice & Packing List", required: true },
    { key: "tir", label: "TIR Carnet / DOZVOL icazələri" },
  ],
  7: [
    { key: "cmr2", label: "Möhürlü / İmzalı CMR (POD)", required: true },
    { key: "inv", label: "Yekun Müştəri İnvoice-u", required: true },
    { key: "akt", label: "Təhvil-Qəbul Aktı" },
  ],
  8: [
    { key: "bank", label: "Ödəniş qəbzi / Bank çıxarışı", required: true },
  ],
};

export function getTripCustomStages(trip: any): CustomTripStage[] {
  if (!Array.isArray(trip?.customStages)) return [];
  return trip.customStages.map((s: any, idx: number) => ({
    id: String(s.id || `cst-${idx + 1}`),
    name: String(s.name || "Əlavə etap"),
    short: String(s.short || s.name || "Etap").slice(0, 14),
    anchor: String(s.anchor || "before_pay"),
    color: typeof s.color === "string" && /^#[0-9A-Fa-f]{6}$/.test(s.color) ? s.color : "#0D9488",
    done: Boolean(s.done),
    date: s.date || "",
    time: s.time || "",
    place: s.place || "",
    note: s.note || "",
  }));
}

export const LEG_COLOR_PALETTE: Array<{ hex: string; name: string }> = [
  { hex: "#DDF32C", name: "UYOL Lime" },
  { hex: "#0284C7", name: "Göy" },
  { hex: "#7C3AED", name: "Bənövşəyi" },
  { hex: "#EA580C", name: "Narıncı" },
  { hex: "#0D9488", name: "Firuzəyi" },
  { hex: "#DB2777", name: "Çəhrayı" },
  { hex: "#059669", name: "Yaşıl" },
  { hex: "#DC2626", name: "Qırmızı" },
];

export const MODE_TRANSIT_LABEL: Record<TransportMode, string> = {
  avto: "Yolda",
  demiryol: "Qatarda",
  deniz: "Dənizdə",
  bere: "Bərədə",
  hava: "Uçuşda",
};

export function pickNextLegColor(usedColors: string[]): string {
  const used = new Set(usedColors.map((c) => String(c || "").toUpperCase()));
  for (const item of LEG_COLOR_PALETTE) {
    if (!used.has(item.hex.toUpperCase())) return item.hex;
  }
  return LEG_COLOR_PALETTE[usedColors.length % LEG_COLOR_PALETTE.length].hex;
}

export function getContrastText(hex?: string): string {
  const clean = String(hex || "#DDF32C").replace("#", "");
  if (clean.length !== 6) return "#1E1E1E";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 165 ? "#1E1E1E" : "#FFFFFF";
}

export function syncTripTlFromLegs(rawTl: any[], legs: TransportLeg[]): any[] {
  const tl =
    Array.isArray(rawTl) && rawTl.length === 9
      ? rawTl.map((x: any) => ({ ...x }))
      : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, date: "", at: "" }));
  if (!legs.length) return tl;
  const nowDate = new Date().toISOString().slice(0, 10);
  const anyLoaded = legs.some((l) => l.status !== "planned");
  const anyTransit = legs.some((l) => l.status === "in_transit" || l.status === "completed");
  const allCompleted = legs.every((l) => l.status === "completed");

  tl[4] = { ...tl[4], done: anyLoaded, date: anyLoaded ? tl[4]?.date || legs[0]?.startDate || nowDate : "" };
  tl[5] = { ...tl[5], done: allCompleted || (anyTransit && legs[legs.length - 1].status === "completed"), date: anyTransit ? tl[5]?.date || nowDate : "" };
  tl[6] = { ...tl[6], done: allCompleted, date: allCompleted ? tl[6]?.date || legs[legs.length - 1]?.endDate || nowDate : "" };
  return tl;
}

export const TRANSPORT_MODE_META: Record<
  TransportMode,
  {
    label: string;
    short: string;
    badgeCls: string;
    borderCls: string;
    dotCls: string;
    vehiclePlaceholder: string;
  }
> = {
  avto: {
    label: "Avtomobil (TIR)",
    short: "TIR",
    badgeCls: "bg-[#1E1E1E] text-[#DDF32C]",
    borderCls: "border-[#1E1E1E]",
    dotCls: "bg-[#1E1E1E] text-[#DDF32C]",
    vehiclePlaceholder: "99-UY-101 / 99-ZP-401",
  },
  demiryol: {
    label: "Qatar (Dəmiryolu)",
    short: "Qatar",
    badgeCls: "bg-indigo-600 text-white",
    borderCls: "border-indigo-500",
    dotCls: "bg-indigo-600 text-white",
    vehiclePlaceholder: "ADY Vaqon #62019487",
  },
  deniz: {
    label: "Gəmi (Dəniz / Konteyner)",
    short: "Gəmi",
    badgeCls: "bg-sky-600 text-white",
    borderCls: "border-sky-500",
    dotCls: "bg-sky-600 text-white",
    vehiclePlaceholder: "MSC Isabella · 40'HC MSKU-904122",
  },
  bere: {
    label: "Bərə (Ro-Ro)",
    short: "Bərə",
    badgeCls: "bg-teal-600 text-white",
    borderCls: "border-teal-500",
    dotCls: "bg-teal-600 text-white",
    vehiclePlaceholder: "Bərə «Merkuri-2» (Ro-Ro)",
  },
  hava: {
    label: "Hava Kargo (Təyyarə)",
    short: "Hava",
    badgeCls: "bg-violet-600 text-white",
    borderCls: "border-violet-500",
    dotCls: "bg-violet-600 text-white",
    vehiclePlaceholder: "LH-8412 · AWB 020-8841209",
  },
};

export const LEG_STATUS_META: Record<
  TransportLeg["status"],
  { label: string; pillCls: string; stepIndex: number }
> = {
  planned: { label: "Planlaşdırılıb", pillCls: "bg-slate-100 text-slate-700 border-slate-200", stepIndex: 0 },
  loaded: { label: "Yükləndi", pillCls: "bg-amber-100 text-amber-900 border-amber-200", stepIndex: 1 },
  in_transit: { label: "Yoldadır", pillCls: "bg-[#F5FBD1] text-[#1E1E1E] border-[#DDF32C]", stepIndex: 2 },
  completed: { label: "Təhvil verildi ✓", pillCls: "bg-emerald-100 text-emerald-900 border-emerald-200", stepIndex: 3 },
};

export function getTripLegs(trip: any): TransportLeg[] {
  if (Array.isArray(trip?.legs) && trip.legs.length > 0) {
    return trip.legs.map((lg: any, i: number) => ({
      id: String(lg.id || `leg-${trip?.id || "t"}-${i + 1}`),
      seq: i + 1,
      mode: (["avto", "demiryol", "deniz", "bere", "hava"].includes(lg.mode) ? lg.mode : "avto") as TransportMode,
      color:
        typeof lg.color === "string" && /^#[0-9A-Fa-f]{6}$/.test(lg.color)
          ? lg.color
          : LEG_COLOR_PALETTE[i % LEG_COLOR_PALETTE.length].hex,
      from: String(lg.from || trip?.from || "—"),
      to: String(lg.to || trip?.to || "—"),
      vehicle: String(lg.vehicle || "—"),
      driver: String(lg.driver || ""),
      carrier: String(lg.carrier || ""),
      status: (["planned", "loaded", "in_transit", "completed"].includes(lg.status)
        ? lg.status
        : "planned") as TransportLeg["status"],
      startDate: lg.startDate || "",
      endDate: lg.endDate || "",
      transferHub: lg.transferHub || "",
      transferReason: lg.transferReason || "",
      note: lg.note || "",
    }));
  }
  const done = getTripDoneCount(trip);
  const v0 = Array.isArray(trip?.veh) && trip.veh[0] ? trip.veh[0] : {};
  const mode = (["avto", "demiryol", "deniz", "bere", "hava"].includes(trip?.mode) ? trip.mode : "avto") as TransportMode;
  const inferredStatus: TransportLeg["status"] =
    done >= 7 ? "completed" : done >= 5 ? "in_transit" : done === 4 ? "loaded" : "planned";
  return [
    {
      id: `leg-${trip?.id || "t"}-1`,
      seq: 1,
      mode,
      color: LEG_COLOR_PALETTE[0].hex,
      from: String(trip?.from || "—"),
      to: String(trip?.to || "—"),
      vehicle: [v0.truck, v0.trailer].filter(Boolean).join(" / ") || "Təyin edilməyib",
      driver: String(v0.driver || ""),
      carrier: String(v0.carrier || "UYOL Parkı"),
      status: inferredStatus,
      startDate: trip?.load || "",
      endDate: "",
      transferHub: "",
      transferReason: "",
      note: "",
    },
  ];
}

export const TIR_STATUS_OPTIONS = [
  { value: "anbar", label: "Anbarda" },
  { value: "sur", label: "Sürücüdə" },
  { value: "reys", label: "Reysdə" },
  { value: "qay", label: "Qaytarılıb" },
  { value: "tehvil", label: "ABADA-ya təhvil" },
  { value: "itib", label: "İtib" },
];

export const PERMIT_STATUS_OPTIONS = [
  { value: "anbar", label: "Anbarda" },
  { value: "reys", label: "Reysdə" },
  { value: "istifadə", label: "İstifadə olunub" },
  { value: "itib", label: "İtib" },
];

export interface UpdateRoadState {
  trips: any[];
  trucks: any[];
  trailers: any[];
  drivers: any[];
  tirs: any[];
  permits: any[];
  clients: any[];
  carriers: any[];
  routes: any[];
  staff: any[];
  carrInfo: Record<string, any>;
  carrOff: string[];
}

export function createDefaultUpdateState(): UpdateRoadState {
  return {
    trips: [],
    trucks: [
      {
        plate: "99-UY-101",
        own: "oz",
        brand: "Mercedes-Benz",
        model: "Actros 1848",
        year: 2022,
        driver: "Rəşad Məmmədov",
        trailer: "99-ZP-401",
        active: true,
        docs: { tex: "2027-06-15", sig: "2027-03-20", adr: "2027-08-01" },
      },
      {
        plate: "77-UY-205",
        own: "ortaq",
        brand: "Volvo",
        model: "FH 500",
        year: 2021,
        driver: "Elvin Quliyev",
        trailer: "77-ZP-502",
        active: true,
        docs: { tex: "2027-04-10", sig: "2027-01-25" },
      },
    ],
    trailers: [
      { plate: "99-ZP-401", type: "Tent 92m³", ton: 22, m3: 92, truck: "99-UY-101", active: true },
      { plate: "77-ZP-502", type: "Refrijerator", ton: 20, m3: 86, truck: "77-UY-205", active: true },
    ],
    drivers: [
      {
        id: "drv-1",
        name: "Rəşad Məmmədov",
        pos: "Beynəlxalq Sürücü",
        emp: "Öz əməkdaşımız",
        phone: "+994 50 321 45 67",
        cat: "CE",
        active: true,
        docs: { ves: "2028-05-01", tax: "2027-09-15", pas: "2029-02-10", viz: "2027-03-01" },
      },
      {
        id: "drv-2",
        name: "Elvin Quliyev",
        pos: "Beynəlxalq Sürücü",
        emp: "Partnyor",
        phone: "+994 55 412 88 90",
        cat: "CE",
        active: true,
        docs: { ves: "2027-11-20", tax: "2027-06-12", pas: "2028-08-01", viz: "2027-02-15" },
      },
    ],
    tirs: [
      { no: "XZ-8841201", sheets: 14, used: 0, valid: "2027-05-30", status: "anbar", trip: "", truck: "", driver: "" },
      { no: "XZ-8841202", sheets: 6, used: 0, valid: "2027-04-20", status: "anbar", trip: "", truck: "", driver: "" },
    ],
    permits: [
      { id: "prm-1", country: "TR", type: "İkitərəfli", no: "TR-2026-0041", valid: "2027-12-31", status: "anbar", trip: "", truck: "" },
      { id: "prm-2", country: "GE", type: "Tranzit", no: "GE-2026-0118", valid: "2027-12-31", status: "anbar", trip: "", truck: "" },
      { id: "prm-3", country: "RU", type: "İkitərəfli", no: "RU-2026-0082", valid: "2027-12-31", status: "anbar", trip: "", truck: "" },
    ],
    clients: [
      { name: "AzLogistika MMC", voen: "1401234561", phone: "+994 12 404 10 20", email: "ops@azlogistika.az" },
      { name: "Caspian Trade LLC", voen: "1700987651", phone: "+994 50 220 30 40", email: "cargo@caspiantrade.az" },
    ],
    carriers: [
      { name: "UYOL Parkı", phone: "+994 12 555 00 00", country: "AZ" },
      { name: "Anadolu Trans", phone: "+90 212 555 44 33", country: "TR" },
    ],
    routes: [
      { id: "rt-1", from: "Bakı", to: "İstanbul", via: "Tbilisi · Sarp", km: 2210, days: 4, cross: 2, tolls: 180, ferry: 0, pay: 450 },
      { id: "rt-2", from: "İstanbul", to: "Bakı", via: "Sarp · Tbilisi", km: 2210, days: 4, cross: 2, tolls: 180, ferry: 0, pay: 450 },
      { id: "rt-3", from: "Bakı", to: "Moskva", via: "Samur · Mahaçqala", km: 2230, days: 5, cross: 1, tolls: 220, ferry: 0, pay: 520 },
      { id: "rt-4", from: "Bakı", to: "Tbilisi", via: "Qırmızı Körpü", km: 560, days: 1.5, cross: 1, tolls: 45, ferry: 0, pay: 150 },
      { id: "rt-5", from: "Bakı", to: "Almatı", via: "Aktau Bərə", km: 2950, days: 7, cross: 2, tolls: 120, ferry: 950, pay: 680 },
    ],
    staff: [],
    carrInfo: {},
    carrOff: [],
  };
}

function normalizeState(raw: any): UpdateRoadState {
  const def = createDefaultUpdateState();
  if (!raw || typeof raw !== "object") return def;
  return {
    trips: Array.isArray(raw.trips) ? raw.trips : [],
    trucks: Array.isArray(raw.trucks) ? raw.trucks : [],
    trailers: Array.isArray(raw.trailers) ? raw.trailers : [],
    drivers: Array.isArray(raw.drivers) ? raw.drivers : [],
    tirs: Array.isArray(raw.tirs) ? raw.tirs : [],
    permits: Array.isArray(raw.permits) ? raw.permits : [],
    clients: Array.isArray(raw.clients) ? raw.clients : [],
    carriers: Array.isArray(raw.carriers) ? raw.carriers : [],
    routes: Array.isArray(raw.routes) && raw.routes.length > 0 ? raw.routes : def.routes,
    staff: Array.isArray(raw.staff) ? raw.staff : [],
    carrInfo: raw.carrInfo && typeof raw.carrInfo === "object" ? raw.carrInfo : {},
    carrOff: Array.isArray(raw.carrOff) ? raw.carrOff : [],
  };
}

export function getTripDoneCount(trip: any): number {
  const tl = Array.isArray(trip?.tl) ? trip.tl : [];
  return tl.filter((s: any) => s && s.done).length;
}

export function getTripStageLabel(trip: any): string {
  const idx = getTripDoneCount(trip);
  return UPDATE_STAGES[Math.min(idx, UPDATE_STAGES.length - 1)].name;
}

export function getTripFinancials(trip: any) {
  const price = Number(trip?.price || 0);
  const exps: any[] = Array.isArray(trip?.exp) ? trip.exp : [];
  const costs = exps.reduce((s, e) => s + Number(e?.amt ?? e?.amount ?? 0), 0);
  const pays: any[] = Array.isArray(trip?.pay) ? trip.pay : [];
  const paidIn = pays
    .filter((p) => (p?.dir || "in") === "in")
    .reduce((s, p) => s + Number(p?.amt || 0), 0);
  return {
    price,
    costs,
    net: price - costs,
    paidIn,
    debt: Math.max(0, price - paidIn),
    cur: String(trip?.cur || "USD"),
  };
}

export function useUpdateRoadState(onNotify?: (msg: string) => void) {
  const [state, setState] = useState<UpdateRoadState>(createDefaultUpdateState);
  const [existsInDb, setExistsInDb] = useState<boolean>(false);
  const [version, setVersion] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/update/road/state");
      if (res?.exists && res?.state) {
        setState(normalizeState(res.state));
        setExistsInDb(true);
        setVersion(Number(res.version || 1));
      } else {
        setState(createDefaultUpdateState());
        setExistsInDb(false);
        setVersion(0);
      }
    } catch (e: any) {
      onNotify?.(`Update servisi yüklənmədi: ${e?.message || ""}`);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const persist = useCallback(
    async (updater: UpdateRoadState | ((prev: UpdateRoadState) => UpdateRoadState), successMsg?: string) => {
      const next = typeof updater === "function" ? updater(state) : updater;
      setState(next);
      setSaving(true);
      try {
        const res = await apiFetch<any>("/api/v1/update/road/state", {
          method: "PUT",
          body: JSON.stringify({ state: next }),
        });
        setExistsInDb(true);
        if (res?.version) setVersion(Number(res.version));
        if (successMsg) onNotify?.(successMsg);
        return true;
      } catch (e: any) {
        onNotify?.(`Yadda saxlanmadı: ${e?.message || ""}`);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [state, onNotify]
  );

  /** One-click safe copy of live 01-logistics Road state into isolated 16-update DB */
  const copyFromLiveLogistics = useCallback(async () => {
    setSaving(true);
    try {
      const src = await apiFetch<any>("/api/v1/road/state");
      if (!src?.exists || !src?.state) {
        await persist(
          createDefaultUpdateState(),
          "Mövcud Logistika boş idi — Update üçün ilkin nümunə məlumatlar yaradıldı ✓"
        );
        return;
      }
      const cloned = normalizeState(src.state);
      await persist(
        cloned,
        `Mövcud Logistika dataları Update bazasına kopyalandı (${cloned.trips.length} reys, ${cloned.trucks.length} dartıcı, ${cloned.tirs.length} TIR) ✓`
      );
    } catch (e: any) {
      onNotify?.(`Kopyalama xətası: ${e?.message || ""}`);
    } finally {
      setSaving(false);
    }
  }, [persist, onNotify]);

  /** Reloads rich Azerbaijani multimodal test dataset (8 trips, fleet, TIR, DOZVOL, routes) */
  const loadDemoTestData = useCallback(async () => {
    setSaving(true);
    try {
      const res = await apiFetch<any>("/api/v1/update/road/seed-demo", { method: "POST" });
      if (res?.state) {
        setState(normalizeState(res.state));
        setExistsInDb(true);
        if (res.version) setVersion(Number(res.version));
        onNotify?.(
          `Update test məlumatları yükləndi (${res.state.trips?.length || 0} reys, multimodal zəncirlər, avtopark, TIR & DOZVOL) ✓`
        );
      }
    } catch (e: any) {
      onNotify?.(`Test datası yüklənmədi: ${e?.message || ""}`);
    } finally {
      setSaving(false);
    }
  }, [onNotify]);

  return {
    state,
    existsInDb,
    version,
    loading,
    saving,
    reload: load,
    persist,
    copyFromLiveLogistics,
    loadDemoTestData,
  };
}

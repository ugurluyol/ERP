"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export const UPDATE_STAGES = [
  { idx: 0, name: "1. Sifariş", desc: "Sifariş qeydə alındı" },
  { idx: 1, name: "2. Maşın", desc: "Dartıcı, qoşqu və sürücü təyin edildi" },
  { idx: 2, name: "3. Qiymət", desc: "Daşıma qiyməti və şərtlər razılaşdırıldı" },
  { idx: 3, name: "4. Sənədlər", desc: "CMR, TIR, DOZVOL və gömrük sənədləri hazırdır" },
  { idx: 4, name: "5. Yükləndi", desc: "Yük maşına yükləndi və yola çıxdı" },
  { idx: 5, name: "6. Yolda", desc: "Tranzit və sərhəd keçidləri" },
  { idx: 6, name: "7. Boşaldı", desc: "Yük təyinat ünvanında boşaldıldı (POD)" },
  { idx: 7, name: "8. Ödəniş", desc: "Müştəri ödənişi və hesablaşmalar" },
  { idx: 8, name: "9. Bağlandı", desc: "Reys tam bağlandı və arxivləndi" },
];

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

  return {
    state,
    existsInDb,
    version,
    loading,
    saving,
    reload: load,
    persist,
    copyFromLiveLogistics,
  };
}

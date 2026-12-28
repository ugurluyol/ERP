"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  Cake,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  HelpCircle,
  Layers,
  Mail,
  Megaphone,
  Pin,
  Plus,
  PlusCircle,
  RefreshCw,
  Route,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ERP_SERVICES_CATALOG } from "@/admin/servicesCatalogData";
import { useCompanyContext } from "./CompanyContext";
import {
  BUILTIN_PLATFORM_RELEASES,
  UYOL_ERP_RELEASE_DATE,
  UYOL_ERP_USAGE_GUIDE,
  UYOL_ERP_VERSION,
  type PlatformReleaseItem,
} from "./platformReleasesData";

const AZ_MONTHS = [
  "Yanvar",
  "Fevral",
  "Mart",
  "Aprel",
  "May",
  "İyun",
  "İyul",
  "Avqust",
  "Sentyabr",
  "Oktyabr",
  "Noyabr",
  "Dekabr",
];
const AZ_WEEKDAYS = ["Be", "Ça", "Ç", "Ca", "C", "Ş", "B"];

const EXTRA_SERVICE_DESCRIPTIONS: Record<string, { name: string; tagline: string; category: string }> = {
  update: {
    name: "Update (Yeni Logistika)",
    tagline: "1-sətirli rəngli multimodal reyslər, 7-addımlı Yeni Reys ustası, TIR, Avtopark (HR) və WMS",
    category: "Əməliyyat",
  },
  documents: {
    name: "Sənədlər & Fayllar (Drive)",
    tagline: "Mərkəzləşdirilmiş sənəd anbarı, brauzerdaxili baxış, qovluqlar və cədvəl linkləri",
    category: "Sənəd İdarəetməsi",
  },
  telegram: {
    name: "Telegram Sürücü Çatı",
    tagline: "Sürücülərlə ikitərəfli Telegram mesajlaşma, səsli mesajlar və avtomatik sənəd arxivi",
    category: "Kommunikasiya",
  },
  tracking: {
    name: "Müştəri Yük İzləmə",
    tagline: "track.uyol.app üzərindən müştərilər üçün real-time yük izləmə kodu və e-poçt bildirişi",
    category: "Müştəri Portalı",
  },
  studio: {
    name: "Modul Studiyası",
    tagline: "Şirkətinizin ehtiyacına uyğun özəl bölmələr, cədvəllər, formalar və rol icazələri",
    category: "Platforma",
  },
};

const SEEN_RELEASE_KEY = "uyol_seen_release_id";

function daysUntilIso(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return null;
  return Math.ceil((dt.getTime() - Date.now()) / 86400000);
}

function fmtShortDate(iso?: string): string {
  if (!iso) return "—";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso).slice(0, 10);
}

export interface UniversalHomePageProps {
  currentUser: any;
  allowedServices: string[];
  serviceLicenses: Record<string, any>;
  currencies: Array<{ code: string; symbol: string; name: string; rate_to_azn?: number }>;
  baseCurrency: string;
  canOpenTaskPage: (taskPageId: string) => boolean;
  onOpenTaskPage: (taskPageId: string) => void;
  onOpenService: (serviceId: string) => void;
  onOpenTasks: (tab?: string) => void;
  onOpenEmail: () => void;
  onOpenNotifications: () => void;
  onNotify: (msg: string) => void;
}

export function UniversalHomePageView({
  currentUser,
  allowedServices,
  serviceLicenses,
  currencies,
  baseCurrency,
  canOpenTaskPage,
  onOpenTaskPage,
  onOpenService,
  onOpenTasks,
  onOpenEmail,
  onOpenNotifications,
  onNotify,
}: UniversalHomePageProps) {
  const isPlatformAdmin =
    currentUser?.role_code === "super_admin" || currentUser?.role_code === "erp_admin";
  const { taxAlerts } = useCompanyContext();
  const isOwnerOrAdmin =
    isPlatformAdmin ||
    currentUser?.role_code === "owner" ||
    currentUser?.role_code === "admin" ||
    currentUser?.account_tier === "business";

  const svcSet = useMemo(() => new Set(allowedServices || []), [allowedServices]);

  // --- 1. Releases & Live Announcements (Variant B) ---
  const [liveReleases, setLiveReleases] = useState<PlatformReleaseItem[]>([]);
  const [seenReleaseId, setSeenReleaseId] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem(SEEN_RELEASE_KEY) || "";
  });
  const [showAllReleases, setShowAllReleases] = useState(false);
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [pubVersion, setPubVersion] = useState(UYOL_ERP_VERSION);
  const [pubCategory, setPubCategory] = useState<"feature" | "improvement" | "fix" | "announcement">("announcement");
  const [pubTitle, setPubTitle] = useState("");
  const [pubSummary, setPubSummary] = useState("");
  const [pubHighlights, setPubHighlights] = useState("");
  const [pubPinned, setPubPinned] = useState(true);
  const [publishing, setPublishing] = useState(false);

  // --- 2. Tasks & Calendar ---
  const [tasksList, setTasksList] = useState<any[]>([]);
  const [taskScope, setTaskScope] = useState<"mine" | "team">("mine");
  const [tasksLoading, setTasksLoading] = useState(false);
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth() + 1); // 1..12
  const [calEvents, setCalEvents] = useState<any[]>([]);
  const [calOverdue, setCalOverdue] = useState<any[]>([]);
  const [calUpcoming, setCalUpcoming] = useState<any[]>([]);
  const [selectedDateIso, setSelectedDateIso] = useState<string>(() => new Date().toISOString().slice(0, 10));

  // --- 3. Aside Alerts (Unread Notifications, HR Birthdays & Doc Alerts) ---
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [birthdays, setBirthdays] = useState<Array<{ name: string; pos: string; days: number; date: string }>>([]);
  const [docWarnings, setDocWarnings] = useState<Array<{ who: string; doc: string; days: number }>>([]);

  // --- 4. Guide Accordion ---
  const [openGuideId, setOpenGuideId] = useState<string>(UYOL_ERP_USAGE_GUIDE[0].id);

  const loadReleases = useCallback(async () => {
    try {
      const res = await apiFetch<any>("/api/v1/admin/releases?limit=20");
      setLiveReleases(Array.isArray(res?.releases) ? res.releases : []);
    } catch {
      setLiveReleases([]);
    }
  }, []);

  const loadTasksAndCalendar = useCallback(async (y: number, m: number) => {
    if (!svcSet.has("tasks")) return;
    setTasksLoading(true);
    try {
      const [itemsRes, calRes] = await Promise.all([
        apiFetch<any>("/api/v1/tasks/items").catch(() => []),
        apiFetch<any>(`/api/v1/tasks/calendar?year=${y}&month=${m}`).catch(() => null),
      ]);
      const arr = Array.isArray(itemsRes) ? itemsRes : Array.isArray(itemsRes?.items) ? itemsRes.items : [];
      setTasksList(arr);
      if (calRes) {
        setCalEvents(Array.isArray(calRes.events) ? calRes.events : []);
        setCalOverdue(Array.isArray(calRes.overdue) ? calRes.overdue : []);
        setCalUpcoming(Array.isArray(calRes.upcoming) ? calRes.upcoming : []);
      }
    } finally {
      setTasksLoading(false);
    }
  }, [svcSet]);

  const loadAsideSignals = useCallback(async () => {
    // Unread notifications
    apiFetch<any>("/api/v1/notifications?unread_only=true&limit=1")
      .then((res) => setUnreadNotifCount(Number(res?.unread_count ?? res?.total ?? 0)))
      .catch(() => {});

    // HR birthdays & driver document compliance warnings
    if (svcSet.has("hr") || svcSet.has("update") || svcSet.has("logistics")) {
      apiFetch<any>("/api/v1/hr/employees")
        .then((res) => {
          const emps: any[] = Array.isArray(res?.employees) ? res.employees : [];
          const bds: Array<{ name: string; pos: string; days: number; date: string }> = [];
          const warns: Array<{ who: string; doc: string; days: number }> = [];
          for (const e of emps) {
            if (typeof e.days_until_birthday === "number" && e.days_until_birthday >= 0 && e.days_until_birthday <= 14) {
              bds.push({
                name: e.full_name || `${e.first_name} ${e.last_name}`.trim(),
                pos: e.position || e.department || "",
                days: e.days_until_birthday,
                date: e.next_birthday_date || e.birth_date || "",
              });
            }
            const dp = e.driver_profile;
            if (dp) {
              for (const [val, lbl] of [
                [dp.license_expiry, "Vəsiqə"],
                [dp.tachograph_expiry, "Taxoqraf"],
                [dp.medical_expiry, "Tibbi arayış"],
                [dp.visa_expiry, "Viza"],
              ] as const) {
                const d = daysUntilIso(val);
                if (d !== null && d <= 30) {
                  warns.push({ who: e.full_name || "Sürücü", doc: lbl, days: d });
                }
              }
            }
          }
          bds.sort((a, b) => a.days - b.days);
          warns.sort((a, b) => a.days - b.days);
          setBirthdays(bds.slice(0, 5));
          setDocWarnings(warns.slice(0, 6));
        })
        .catch(() => {});
    }
  }, [svcSet]);

  useEffect(() => {
    loadReleases();
    loadAsideSignals();
  }, [loadReleases, loadAsideSignals]);

  useEffect(() => {
    loadTasksAndCalendar(calYear, calMonth);
  }, [loadTasksAndCalendar, calYear, calMonth]);

  // Combined releases (Live pinned -> Live recent -> Built-in code releases)
  const allReleases = useMemo<PlatformReleaseItem[]>(() => {
    const pinnedLive = liveReleases.filter((r) => r.is_pinned);
    const otherLive = liveReleases.filter((r) => !r.is_pinned);
    return [...pinnedLive, ...otherLive, ...BUILTIN_PLATFORM_RELEASES];
  }, [liveReleases]);

  const latestRelease = allReleases[0] || BUILTIN_PLATFORM_RELEASES[0];
  const hasUnreadRelease = Boolean(latestRelease && latestRelease.id !== seenReleaseId);

  const markReleaseSeen = () => {
    if (!latestRelease) return;
    setSeenReleaseId(latestRelease.id);
    try {
      window.localStorage.setItem(SEEN_RELEASE_KEY, latestRelease.id);
    } catch {
      // ignore
    }
  };

  const handlePublishRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pubTitle.trim()) return;
    setPublishing(true);
    try {
      const highlights = pubHighlights
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch("/api/v1/admin/releases", {
        method: "POST",
        body: JSON.stringify({
          version: pubVersion.trim() || UYOL_ERP_VERSION,
          category: pubCategory,
          title: pubTitle.trim(),
          summary: pubSummary.trim(),
          highlights,
          is_pinned: pubPinned,
        }),
      });
      setPubTitle("");
      setPubSummary("");
      setPubHighlights("");
      setShowPublishForm(false);
      await loadReleases();
      onNotify("Yeni platforma yeniliyi / elanı bütün şirkətlər üçün yayımlandı ✓");
    } catch (err: any) {
      onNotify(`Yayımlanmadı: ${err?.message || "xəta"}`);
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteRelease = async (id: string) => {
    if (!window.confirm("Bu elanı silmək istəyirsiniz?")) return;
    try {
      await apiFetch(`/api/v1/admin/releases/${encodeURIComponent(id)}`, { method: "DELETE" });
      await loadReleases();
      onNotify("Elan silindi.");
    } catch (err: any) {
      onNotify(`Silinmədi: ${err?.message || "xəta"}`);
    }
  };

  // --- Filtered tasks for "Mənim Tapşırıqlarım" ---
  const myFullName = String(currentUser?.full_name || "").trim().toLowerCase();
  const openTasks = useMemo(() => {
    const active = tasksList.filter((t) => String(t.status || "").toLowerCase() !== "done");
    const mine = active.filter((t) => myFullName && String(t.assignee_name || "").trim().toLowerCase() === myFullName);
    const chosen = taskScope === "mine" && mine.length > 0 ? mine : active;
    return {
      mineCount: mine.length,
      teamCount: active.length,
      showingFallbackTeam: taskScope === "mine" && mine.length === 0 && active.length > 0,
      items: chosen.slice(0, 6),
    };
  }, [tasksList, taskScope, myFullName]);

  const completeTaskQuick = async (taskId: string) => {
    try {
      await apiFetch(`/api/v1/tasks/items/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "done" }),
      });
      onNotify("Tapşırıq tamamlandı ✓");
      loadTasksAndCalendar(calYear, calMonth);
    } catch (err: any) {
      onNotify(`Tapşırıq yenilənmədi: ${err?.message || "xəta"}`);
    }
  };

  // --- Active Services Cards for this User ---
  const activeServiceCards = useMemo(() => {
    const cards: Array<{
      id: string;
      name: string;
      tagline: string;
      category: string;
      daysLeft?: number | null;
    }> = [];
    for (const sid of allowedServices || []) {
      const cat = ERP_SERVICES_CATALOG.find((x) => x.id === sid);
      const extra = EXTRA_SERVICE_DESCRIPTIONS[sid];
      if (!cat && !extra) continue;
      const lic = serviceLicenses?.[sid];
      cards.push({
        id: sid,
        name: cat?.name || extra.name,
        tagline: cat?.tagline || extra.tagline,
        category: cat?.category || extra.category,
        daysLeft: typeof lic?.daysLeft === "number" ? lic.daysLeft : null,
      });
    }
    return cards;
  }, [allowedServices, serviceLicenses]);

  // --- Mini-Calendar Grid Computation ---
  const todayIso = new Date().toISOString().slice(0, 10);
  const calendarDays = useMemo(() => {
    const first = new Date(calYear, calMonth - 1, 1);
    const daysInMonth = new Date(calYear, calMonth, 0).getDate();
    // Monday-first offset (0=Mon .. 6=Sun)
    const startOffset = (first.getDay() + 6) % 7;
    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ iso: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calYear}-${String(calMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [calYear, calMonth]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const ev of calEvents) {
      const k = String(ev.due_date || "").slice(0, 10);
      if (!k) continue;
      if (!map[k]) map[k] = [];
      map[k].push(ev);
    }
    return map;
  }, [calEvents]);

  const selectedDayEvents = eventsByDate[selectedDateIso] || [];

  // Deadlines grouped: overdue, today, next 7 days
  const groupedDeadlines = useMemo(() => {
    const todayItems = calUpcoming.filter((x) => String(x.due_date || "").slice(0, 10) === todayIso);
    const weekLater = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const next7 = calUpcoming.filter((x) => {
      const d = String(x.due_date || "").slice(0, 10);
      return d > todayIso && d <= weekLater;
    });
    return { overdue: calOverdue.slice(0, 4), today: todayItems.slice(0, 4), next7: next7.slice(0, 5) };
  }, [calOverdue, calUpcoming, todayIso]);

  const stepMonth = (delta: number) => {
    let m = calMonth + delta;
    let y = calYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setCalYear(y);
    setCalMonth(m);
  };

  const greetingText = (() => {
    const h = new Date().getHours();
    if (h < 12) return "Sabahınız xeyir";
    if (h < 18) return "Günortanız xeyir";
    return "Axşamınız xeyir";
  })();

  const displayedCurrencies = useMemo(() => {
    const wanted = ["USD", "EUR", "TRY", "GEL", "RUB"];
    return currencies.filter((c) => wanted.includes(c.code) && c.code !== baseCurrency).slice(0, 4);
  }, [currencies, baseCurrency]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* ====================================================================
          LEFT MAIN COLUMN (8 COLS)
         ==================================================================== */}
      <div className="lg:col-span-8 space-y-5 min-w-0">
        {/* 1. WELCOME & SYSTEM VERSION HERO */}
        <div className="rounded-[18px] bg-[#1E1E1E] text-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-extrabold font-mono">
                  UYOL ERP {UYOL_ERP_VERSION}
                </span>
                <span className="text-[11px] text-[#CFCFD8]">
                  Yenilənmə: {fmtShortDate(UYOL_ERP_RELEASE_DATE)} · Bütün servislər aktivdir
                </span>
              </div>
              <h2 className="text-[22px] sm:text-[24px] font-extrabold tracking-tight pt-1">
                {greetingText}, {currentUser?.full_name || "İstifadəçi"}!
              </h2>
              <p className="text-[12.5px] text-[#CFCFD8]">
                {currentUser?.company_name || "UYOL Logistics"} · Rol:{" "}
                <b className="text-white">{currentUser?.role_name || currentUser?.position || currentUser?.role_code}</b>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canOpenTaskPage("upd_new") && (
                <button
                  type="button"
                  onClick={() => onOpenTaskPage("upd_new")}
                  className="uyol-btn-primary px-3.5 py-2 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" /> Yeni Reys
                </button>
              )}
              {canOpenTaskPage("upd_trips") && (
                <button
                  type="button"
                  onClick={() => onOpenTaskPage("upd_trips")}
                  className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Route className="w-4 h-4 text-[#DDF32C]" /> Reyslər
                </button>
              )}
              {svcSet.has("tasks") && (
                <button
                  type="button"
                  onClick={() => onOpenTasks("kanban")}
                  className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#38BDF8]" /> Tapşırıqlar
                </button>
              )}
              {svcSet.has("email") && (
                <button
                  type="button"
                  onClick={onOpenEmail}
                  className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-[#DDF32C]" /> E-poçt
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 2. "NƏ YENİDİR?" — YENİLİKLƏR & CANLI ELANLAR (VARIANT B) */}
        <div className="uyol-card p-5 space-y-3.5 border-[#1E1E1E]/15">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-8 h-8 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-[15px] font-extrabold text-[#1E1E1E]">Nə Yenidir? · Platforma Yenilikləri</h3>
                  {hasUnreadRelease && (
                    <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-extrabold uppercase">
                      YENİ
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#64748B]">
                  UYOL ERP versiya yenilikləri və platforma elanları
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {hasUnreadRelease && (
                <button
                  type="button"
                  onClick={markReleaseSeen}
                  className="px-2.5 py-1 rounded-[8px] bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[11px] font-bold cursor-pointer"
                >
                  ✓ Oxudum
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAllReleases((v) => !v)}
                className="uyol-btn-secondary px-3 py-1 text-[11.5px] font-bold cursor-pointer"
              >
                {showAllReleases ? "Yığcam göstər" : `Bütün yeniliklər (${allReleases.length})`}
              </button>
              {isPlatformAdmin && (
                <button
                  type="button"
                  onClick={() => setShowPublishForm((v) => !v)}
                  className="uyol-btn-primary px-3 py-1 text-[11.5px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Megaphone className="w-3.5 h-3.5" /> + Elan / Yenilik Yayımla
                </button>
              )}
            </div>
          </div>

          {/* SUPER_ADMIN / ERP_ADMIN Live Announcement Publisher (Variant B) */}
          {isPlatformAdmin && showPublishForm && (
            <form
              onSubmit={handlePublishRelease}
              className="p-4 rounded-[12px] bg-[#FAFBFD] border-2 border-[#1E1E1E] space-y-3 text-[12px]"
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#1E1E1E]">Yeni Platforma Yeniliyi / Elanı (Bütün Şirkətlərdə Görünəcək)</span>
                <button type="button" onClick={() => setShowPublishForm(false)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  value={pubVersion}
                  onChange={(e) => setPubVersion(e.target.value)}
                  placeholder="Versiya (məs: v2.8.1)"
                  className="uyol-input px-3 py-1.5 bg-white font-mono"
                />
                <select
                  value={pubCategory}
                  onChange={(e) => setPubCategory(e.target.value as any)}
                  className="uyol-input px-3 py-1.5 bg-white"
                >
                  <option value="announcement">Elan</option>
                  <option value="feature">Yeni Funksiya</option>
                  <option value="improvement">Təkmilləşdirmə</option>
                  <option value="fix">Düzəliş</option>
                </select>
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[9px] bg-white border border-[#DDE1EE] font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pubPinned}
                    onChange={(e) => setPubPinned(e.target.checked)}
                    className="accent-[#1E1E1E]"
                  />
                  <span>Yuxarıda sabitlə (Pin)</span>
                </label>
              </div>
              <input
                value={pubTitle}
                onChange={(e) => setPubTitle(e.target.value)}
                placeholder="Başlıq *"
                required
                className="uyol-input w-full px-3 py-2 bg-white font-bold"
              />
              <textarea
                value={pubSummary}
                onChange={(e) => setPubSummary(e.target.value)}
                placeholder="Qısa izah..."
                rows={2}
                className="uyol-input w-full px-3 py-2 bg-white"
              />
              <textarea
                value={pubHighlights}
                onChange={(e) => setPubHighlights(e.target.value)}
                placeholder="Maddələr (hər sətirdə 1 yenilik — opsional)"
                rows={3}
                className="uyol-input w-full px-3 py-2 bg-white"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowPublishForm(false)} className="uyol-btn-secondary px-3.5 py-1.5 cursor-pointer">
                  Ləğv et
                </button>
                <button type="submit" disabled={publishing} className="uyol-btn-primary px-4 py-1.5 font-extrabold cursor-pointer">
                  {publishing ? "Yayımlanır..." : "Yayımla ✓"}
                </button>
              </div>
            </form>
          )}

          {/* Render Latest Release (or full list if expanded) */}
          <div className="space-y-3">
            {(showAllReleases ? allReleases : allReleases.slice(0, 1)).map((rel) => (
              <div
                key={rel.id}
                className={`p-4 rounded-[12px] border space-y-2 ${
                  rel.is_pinned || rel.id === latestRelease.id
                    ? "bg-[#FAFDF0] border-[#DDF32C]"
                    : "bg-[#F8F9FC] border-[#E4E7F0]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[11px] font-bold">
                      {rel.version}
                    </span>
                    {rel.is_pinned && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold inline-flex items-center gap-0.5">
                        <Pin className="w-3 h-3" /> Sabitlənib
                      </span>
                    )}
                    <span className="font-extrabold text-[14px] text-[#1E1E1E]">{rel.title}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
                    <span>{fmtShortDate(rel.published_at)}</span>
                    {isPlatformAdmin && rel.source === "live" && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRelease(rel.id)}
                        className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        title="Elanı sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {rel.summary && <p className="text-[12.5px] text-[#475569]">{rel.summary}</p>}
                {rel.highlights.length > 0 && (
                  <ul className="space-y-1 pt-1 text-[12px] text-[#1E1E1E]">
                    {rel.highlights.map((h, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5 stroke-[2.5]" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 3. MƏNİM TAPŞIRIQLARIM (QISA İCMAL) */}
        {svcSet.has("tasks") && (
          <div className="uyol-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-extrabold text-[#1E1E1E]">Görüləcək Tapşırıqlar</h3>
                <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#1E1E1E] text-[11px] font-bold">
                  {openTasks.mineCount} mənim · {openTasks.teamCount} açıq
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-[9px] bg-[#F2F2F7] p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setTaskScope("mine")}
                    className={`px-2.5 py-1 rounded-[7px] cursor-pointer ${
                      taskScope === "mine" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#475569]"
                    }`}
                  >
                    Mənim
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskScope("team")}
                    className={`px-2.5 py-1 rounded-[7px] cursor-pointer ${
                      taskScope === "team" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#475569]"
                    }`}
                  >
                    Komanda
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTasks("kanban")}
                  className="text-[12px] font-bold text-[#0284C7] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Hamısı <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {openTasks.showingFallbackTeam && (
              <div className="text-[11.5px] text-[#64748B]">
                Şəxsən sizə təyin edilmiş açıq tapşırıq yoxdur — aşağıda komandanın aktiv tapşırıqları göstərilir.
              </div>
            )}

            {tasksLoading && openTasks.items.length === 0 ? (
              <div className="py-5 text-center text-[12px] text-[#64748B]">Tapşırıqlar yüklənir...</div>
            ) : openTasks.items.length === 0 ? (
              <div className="p-4 rounded-[11px] bg-emerald-50 border border-emerald-200 text-emerald-900 text-[12.5px] font-semibold flex items-center justify-between">
                <span>✓ Açıq tapşırıq yoxdur — hər şey qaydasındadır!</span>
                <button
                  type="button"
                  onClick={() => onOpenTasks("kanban")}
                  className="px-3 py-1 rounded-[8px] bg-white border border-emerald-300 text-emerald-900 text-[11.5px] font-bold cursor-pointer"
                >
                  + Yeni Tapşırıq
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {openTasks.items.map((t: any) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-[10px] border border-[#ECECF2] hover:border-[#1E1E1E]/40 bg-white flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => completeTaskQuick(t.id)}
                        title="Tamamlandı işarələ"
                        className="w-5 h-5 rounded-full border-2 border-[#94A3B8] hover:border-emerald-600 hover:bg-emerald-50 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Check className="w-3 h-3 text-transparent hover:text-emerald-600" />
                      </button>
                      <div className="min-w-0">
                        <div className="font-bold text-[#1E1E1E] truncate">
                          <span className="font-mono text-[11px] text-[#64748B] mr-1.5">{t.task_code}</span>
                          {t.title}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {t.assignee_name || "Təyin edilməyib"} {t.category ? `· ${t.category}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {t.due_date && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                            t.is_overdue
                              ? "bg-red-100 text-red-800"
                              : String(t.due_date).slice(0, 10) === todayIso
                                ? "bg-amber-100 text-amber-900"
                                : "bg-[#F2F2F7] text-[#475569]"
                          }`}
                        >
                          {t.is_overdue ? "Gecikib · " : ""}
                          {fmtShortDate(t.due_date)}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                          t.priority === "urgent" || t.priority === "high"
                            ? "bg-red-50 text-red-700"
                            : "bg-sky-50 text-sky-800"
                        }`}
                      >
                        {t.priority || "medium"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. İSTİFADƏ ETDİYİNİZ XİDMƏTLƏR (AKTİV SERVİSLƏR) */}
        <div className="uyol-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#0284C7]" />
                <span>İstifadə Etdiyiniz Xidmətlər ({activeServiceCards.length})</span>
              </h3>
              <p className="text-[11.5px] text-[#64748B]">
                Sizin hesabınız və şirkətiniz üçün aktiv olan UYOL ERP modulları
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activeServiceCards.map((svc) => {
              const showExpiring = isOwnerOrAdmin && typeof svc.daysLeft === "number" && svc.daysLeft <= 5;
              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => onOpenService(svc.id)}
                  className="p-3.5 rounded-[12px] border border-[#E4E7F0] hover:border-[#1E1E1E] bg-[#FAFBFD] hover:bg-white text-left transition-all flex flex-col justify-between gap-2 cursor-pointer group"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[13.5px] text-[#1E1E1E] group-hover:text-[#0284C7] transition-colors">
                        {svc.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-[#E2E5EE] text-[10px] font-bold text-[#64748B]">
                        {svc.category}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-[#555555] line-clamp-2">{svc.tagline}</p>
                  </div>

                  <div className="flex items-center justify-between pt-1.5 border-t border-[#ECECF2] text-[11px]">
                    {showExpiring ? (
                      <span className="font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                        ⚠ {svc.daysLeft} gün qalıb
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-bold">● Aktiv</span>
                    )}
                    <span className="font-bold text-[#1E1E1E] inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                      Keçid <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. UYOL ERP NECƏ İSTİFADƏ OLUNUR? (İNTERAKTİV BƏLƏDÇİ) */}
        <div className="uyol-card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-[10px] bg-[#F2F2F7] text-[#1E1E1E] flex items-center justify-center">
              <HelpCircle className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-[15px] font-extrabold text-[#1E1E1E]">UYOL ERP Necə İstifadə Olunur?</h3>
              <p className="text-[11.5px] text-[#64748B]">Əsas iş prinsipləri və sürətli başlanğıc bələdçisi</p>
            </div>
          </div>

          <div className="space-y-2">
            {UYOL_ERP_USAGE_GUIDE.map((g) => {
              const opened = openGuideId === g.id;
              return (
                <div key={g.id} className="rounded-[11px] border border-[#E4E7F0] bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenGuideId(opened ? "" : g.id)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FAFBFD] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-extrabold shrink-0">
                        {g.badge}
                      </span>
                      <span className="font-bold text-[13px] text-[#1E1E1E] truncate">{g.title}</span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${opened ? "rotate-180" : ""}`}
                    />
                  </button>
                  {opened && (
                    <div className="px-4 pb-4 pt-1 border-t border-[#F0F1F6] space-y-2 text-[12px] text-[#475569]">
                      <p>{g.summary}</p>
                      <ul className="space-y-1.5">
                        {g.steps.map((s, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-4.5 h-4.5 rounded-full bg-[#F5FBD1] text-[#1E1E1E] text-[10px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ====================================================================
          RIGHT STICKY ASIDE (4 COLS): KALENDAR, DEADLİNELAR & FAYDALI SİQNALLAR
         ==================================================================== */}
      <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
        {/* ASIDE 1: INTERACTIVE MINI-CALENDAR */}
        <div className="uyol-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-[14px] text-[#1E1E1E] inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#0284C7]" />
              <span>
                {AZ_MONTHS[calMonth - 1]} {calYear}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                className="p-1.5 rounded-lg bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] cursor-pointer"
                aria-label="Əvvəlki ay"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalYear(now.getFullYear());
                  setCalMonth(now.getMonth() + 1);
                  setSelectedDateIso(todayIso);
                }}
                className="px-2 py-1 rounded-lg bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[10.5px] font-bold cursor-pointer"
              >
                Bu gün
              </button>
              <button
                type="button"
                onClick={() => stepMonth(1)}
                className="p-1.5 rounded-lg bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] cursor-pointer"
                aria-label="Növbəti ay"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-bold text-[#64748B]">
            {AZ_WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[12px]">
            {calendarDays.map((cell, idx) => {
              if (!cell.iso || !cell.day) return <div key={idx} className="h-8" />;
              const dayEvents = eventsByDate[cell.iso] || [];
              const hasOverdue = dayEvents.some((e) => e.is_overdue);
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDateIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDateIso(cell.iso!)}
                  className={`h-8 rounded-[8px] relative flex flex-col items-center justify-center font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#1E1E1E] text-[#DDF32C] font-extrabold"
                      : isToday
                        ? "bg-[#F5FBD1] text-[#1E1E1E] border border-[#1E1E1E] font-extrabold"
                        : "hover:bg-[#F2F2F7] text-[#334155]"
                  }`}
                >
                  <span>{cell.day}</span>
                  {dayEvents.length > 0 && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full absolute bottom-0.5 ${
                        hasOverdue ? "bg-red-500" : isSelected ? "bg-[#DDF32C]" : "bg-[#0284C7]"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected Date Events */}
          <div className="pt-2 border-t border-[#ECECF2] space-y-1.5 text-[11.5px]">
            <div className="font-bold text-[#64748B] flex items-center justify-between">
              <span>{fmtShortDate(selectedDateIso)} tarixinin planı</span>
              <span>{selectedDayEvents.length} iş</span>
            </div>
            {selectedDayEvents.length === 0 ? (
              <div className="text-[#94A3B8] py-1">Bu tarixə planlaşdırılmış tapşırıq yoxdur.</div>
            ) : (
              selectedDayEvents.slice(0, 4).map((ev: any) => (
                <div
                  key={ev.id}
                  onClick={() => onOpenTasks("calendar")}
                  className="p-2 rounded-[8px] bg-[#F6F7FB] hover:bg-[#ECEEF5] cursor-pointer flex items-center justify-between gap-2"
                >
                  <span className="font-semibold text-[#1E1E1E] truncate">{ev.title}</span>
                  <span className="text-[10px] font-mono text-[#64748B] shrink-0">{ev.task_code}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* ASIDE 2: UPCOMING DEADLINES */}
        {svcSet.has("tasks") && (
          <div className="uyol-card p-4 space-y-3 text-[12px]">
            <div className="flex items-center justify-between">
              <div className="font-extrabold text-[14px] text-[#1E1E1E] inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Tapşırıq Deadlineları</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenTasks("calendar")}
                className="text-[11px] font-bold text-[#0284C7] hover:underline cursor-pointer"
              >
                Təqvim →
              </button>
            </div>

            {groupedDeadlines.overdue.length === 0 &&
            groupedDeadlines.today.length === 0 &&
            groupedDeadlines.next7.length === 0 ? (
              <div className="p-3 rounded-[9px] bg-emerald-50 text-emerald-900 text-[11.5px] font-semibold">
                ✓ Gecikmiş və ya yaxın 7 günlük deadline yoxdur.
              </div>
            ) : (
              <div className="space-y-2.5">
                {groupedDeadlines.overdue.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-extrabold uppercase text-red-700">
                      Gecikmiş ({groupedDeadlines.overdue.length})
                    </div>
                    {groupedDeadlines.overdue.map((t: any) => (
                      <div
                        key={t.id}
                        onClick={() => onOpenTasks("kanban")}
                        className="p-2 rounded-[8px] bg-red-50 border border-red-200 text-red-950 cursor-pointer flex items-center justify-between gap-2"
                      >
                        <span className="font-bold truncate">{t.title}</span>
                        <span className="text-[10.5px] font-mono shrink-0">{fmtShortDate(t.due_date)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {groupedDeadlines.today.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-extrabold uppercase text-amber-700">
                      Bu gün ({groupedDeadlines.today.length})
                    </div>
                    {groupedDeadlines.today.map((t: any) => (
                      <div
                        key={t.id}
                        onClick={() => onOpenTasks("kanban")}
                        className="p-2 rounded-[8px] bg-amber-50 border border-amber-200 text-amber-950 cursor-pointer flex items-center justify-between gap-2"
                      >
                        <span className="font-bold truncate">{t.title}</span>
                        <span className="text-[10.5px] shrink-0">Bu gün</span>
                      </div>
                    ))}
                  </div>
                )}

                {groupedDeadlines.next7.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-extrabold uppercase text-[#0284C7]">
                      Yaxın 7 Gün ({groupedDeadlines.next7.length})
                    </div>
                    {groupedDeadlines.next7.map((t: any) => (
                      <div
                        key={t.id}
                        onClick={() => onOpenTasks("kanban")}
                        className="p-2 rounded-[8px] bg-[#F6F7FB] border border-[#E4E7F0] text-[#1E1E1E] cursor-pointer flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold truncate">{t.title}</span>
                        <span className="text-[10.5px] font-mono text-[#64748B] shrink-0">{fmtShortDate(t.due_date)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ASIDE 3: ALERTS, BIRTHDAYS & LIVE EXCHANGE RATES */}
        <div className="uyol-card p-4 space-y-3 text-[12px]">
          <div className="font-extrabold text-[14px] text-[#1E1E1E]">Faydalı Məlumatlar &amp; Siqnallar</div>

          {/* Unread notifications button */}
          <button
            type="button"
            onClick={onOpenNotifications}
            className="w-full p-2.5 rounded-[10px] bg-[#F6F7FB] hover:bg-[#ECEEF5] flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 font-bold text-[#1E1E1E]">
              <Bell className="w-4 h-4 text-[#0284C7]" />
              Oxunmamış bildirişlər
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                unreadNotifCount > 0 ? "bg-amber-400 text-[#1E1E1E]" : "bg-white text-[#64748B]"
              }`}
            >
              {unreadNotifCount}
            </span>
          </button>

          {/* Smart Tax / Revenue Limit Alerts across Legal Entities */}
          {taxAlerts.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-[#ECECF2]">
              <div className="text-[11px] font-extrabold text-amber-800 inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Vergi / Dövriyyə Limiti ({taxAlerts.length})
              </div>
              {taxAlerts.map((c) => (
                <div
                  key={c.id}
                  onClick={() => onOpenService("admin")}
                  className={`p-2 rounded-[8px] border cursor-pointer text-[11px] ${
                    c.tax_alert_level === "critical"
                      ? "bg-red-50 border-red-200 text-red-900"
                      : "bg-amber-50 border-amber-200 text-amber-950"
                  }`}
                >
                  <div className="font-extrabold flex justify-between">
                    <span>{c.short_name || c.name}</span>
                    <span>{c.tax_limit_utilization_pct}%</span>
                  </div>
                  <div className="text-[10.5px] opacity-90">
                    {c.ytd_revenue_azn.toLocaleString("az-AZ")} / {c.annual_tax_limit_azn.toLocaleString("az-AZ")} AZN
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Driver / Fleet Document Expiry Warnings */}
          {docWarnings.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-[#ECECF2]">
              <div className="text-[11px] font-bold text-amber-800 inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Müddəti bitən sənədlər (HR)
              </div>
              {docWarnings.map((w, i) => (
                <div key={i} className="flex items-center justify-between text-[11.5px]">
                  <span className="truncate text-[#334155]">
                    <b>{w.who}</b> · {w.doc}
                  </span>
                  <span className={`font-bold shrink-0 ${w.days <= 0 ? "text-red-600" : "text-amber-700"}`}>
                    {w.days <= 0 ? "Bitib" : `${w.days}g`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Upcoming Birthdays */}
          {birthdays.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-[#ECECF2]">
              <div className="text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1">
                <Cake className="w-3.5 h-3.5" /> Yaxınlaşan Ad Günləri
              </div>
              {birthdays.map((b, i) => (
                <div key={i} className="flex items-center justify-between text-[11.5px]">
                  <span className="truncate text-[#334155]">
                    <b>{b.name}</b>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold text-[10.5px] shrink-0">
                    {b.days === 0 ? "🎉 Bu gün!" : `${b.days} gün`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Live Currency Rates */}
          {displayedCurrencies.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#ECECF2]">
              <div className="text-[11px] font-bold text-[#64748B] inline-flex items-center gap-1">
                <Coins className="w-3.5 h-3.5 text-[#0284C7]" /> Canlı Məzənnələr ({baseCurrency})
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {displayedCurrencies.map((c) => (
                  <div
                    key={c.code}
                    className="px-2.5 py-1.5 rounded-[8px] bg-[#F8F9FC] border border-[#E4E7F0] flex items-center justify-between"
                  >
                    <span className="font-mono font-bold text-[#1E1E1E]">{c.code}</span>
                    <span className="font-mono text-[11.5px] text-[#475569]">
                      {typeof c.rate_to_azn === "number" ? c.rate_to_azn.toFixed(4) : "—"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Box,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { TRACKING_API_BASE } from "@/lib/api";
import { UYolLogo } from "@/design-system/UYolLogo";

type Lang = "az" | "en" | "ru";

const UI_COPY: Record<
  Lang,
  {
    subtitle: string;
    heroTitle: string;
    heroDesc: string;
    placeholder: string;
    searchBtn: string;
    searching: string;
    howItWorks: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    notFoundHint: string;
    currentLocation: string;
    etaTitle: string;
    etaPending: string;
    progressLabel: string;
    cargoLabel: string;
    weightLabel: string;
    packagesLabel: string;
    loadedLabel: string;
    vehicleLabel: string;
    driverLabel: string;
    updatedLabel: string;
    timelineTitle: string;
    helpTitle: string;
    whatsappBtn: string;
    callBtn: string;
    emailBtn: string;
    copyLink: string;
    copied: string;
    delayTitle: string;
    searchAnother: string;
  }
> = {
  az: {
    subtitle: "Canlı Yük İzləmə",
    heroTitle: "Yükünüz haradadır?",
    heroDesc: "Daşıyıcı şirkətdən aldığınız izləmə kodunu daxil edin — yükünüzün cari mərhələsini, yerini və çatma tarixini dərhal görün.",
    placeholder: "İzləmə kodunu yazın (məs: UY-4829AB)",
    searchBtn: "Yükü Tap",
    searching: "Axtarılır...",
    howItWorks: "Necə işləyir? (3 sadə addım)",
    step1Title: "1. İzləmə kodunu daxil edin",
    step1Desc: "Lojistika şirkətinin WhatsApp və ya SMS-lə göndərdiyi qısa kodu yuxarıdakı xanaya yazın.",
    step2Title: "2. Canlı statusu izləyin",
    step2Desc: "Yükün yüklənməsi, yolda olması, gömrük mərhələsi və təxmini çatma tarixi aydın şəkildə görünür.",
    step3Title: "3. Sualınız varsa 1 kliklə yazın",
    step3Desc: "Əlavə sual yarandıqda səhifədəki WhatsApp və ya Zəng düyməsi ilə birbaşa daşıyıcı ilə əlaqə saxlayın.",
    notFoundHint: "Kodun düzgün yazıldığını yoxlayın (məs: UY-4829AB) və ya daşıyıcı şirkətlə əlaqə saxlayın.",
    currentLocation: "Cari Yer",
    etaTitle: "Təxmini Çatma Tarixi",
    etaPending: "Dəqiqləşdirilir",
    progressLabel: "Daşıma Mərhələsi",
    cargoLabel: "Yük",
    weightLabel: "Çəki",
    packagesLabel: "Yer / Palet sayı",
    loadedLabel: "Yüklənmə tarixi",
    vehicleLabel: "Nəqliyyat №",
    driverLabel: "Sürücü",
    updatedLabel: "Son yenilənmə",
    timelineTitle: "Yükün Hərəkət Tarixçəsi",
    helpTitle: "Sualınız var?",
    whatsappBtn: "WhatsApp-la Yaz",
    callBtn: "Zəng Et",
    emailBtn: "E-poçt",
    copyLink: "Linki Kopyala",
    copied: "Kopyalandı ✓",
    delayTitle: "Gecikmə barədə məlumat",
    searchAnother: "Başqa kod axtar",
  },
  en: {
    subtitle: "Live Cargo Tracking",
    heroTitle: "Where is your cargo?",
    heroDesc: "Enter the tracking code sent by your logistics company to see live status, current location, and estimated delivery.",
    placeholder: "Enter tracking code (e.g. UY-4829AB)",
    searchBtn: "Track Cargo",
    searching: "Searching...",
    howItWorks: "How it works (3 simple steps)",
    step1Title: "1. Enter your code",
    step1Desc: "Type the short tracking code sent via WhatsApp or SMS into the box above.",
    step2Title: "2. See live progress",
    step2Desc: "Check loading, transit, customs, and estimated delivery date in plain language.",
    step3Title: "3. Contact in 1 click",
    step3Desc: "Have a question? Reach your carrier directly via WhatsApp or phone right from this page.",
    notFoundHint: "Please double-check the tracking code or contact your logistics provider.",
    currentLocation: "Current Location",
    etaTitle: "Estimated Arrival (ETA)",
    etaPending: "Updating",
    progressLabel: "Delivery Progress",
    cargoLabel: "Cargo",
    weightLabel: "Weight",
    packagesLabel: "Packages",
    loadedLabel: "Loaded Date",
    vehicleLabel: "Truck Plate",
    driverLabel: "Driver",
    updatedLabel: "Last Updated",
    timelineTitle: "Shipment Timeline",
    helpTitle: "Need help?",
    whatsappBtn: "WhatsApp",
    callBtn: "Call",
    emailBtn: "Email",
    copyLink: "Copy Link",
    copied: "Copied ✓",
    delayTitle: "Delay Notice",
    searchAnother: "Track another code",
  },
  ru: {
    subtitle: "Отслеживание груза",
    heroTitle: "Где ваш груз?",
    heroDesc: "Введите трек-код, полученный от логистической компании, чтобы увидеть текущий статус, местоположение и дату прибытия.",
    placeholder: "Введите трек-код (напр. UY-4829AB)",
    searchBtn: "Найти груз",
    searching: "Поиск...",
    howItWorks: "Как это работает (3 простых шага)",
    step1Title: "1. Введите код",
    step1Desc: "Укажите короткий код отслеживания из WhatsApp или SMS в поле выше.",
    step2Title: "2. Следите за статусом",
    step2Desc: "Понятная шкала из 5 этапов: от загрузки и таможни до выдачи груза.",
    step3Title: "3. Связь в 1 клик",
    step3Desc: "Есть вопрос? Напишите перевозчику в WhatsApp или позвоните прямо со страницы.",
    notFoundHint: "Проверьте правильность кода или свяжитесь с транспортной компанией.",
    currentLocation: "Текущее местоположение",
    etaTitle: "Ожидаемое прибытие",
    etaPending: "Уточняется",
    progressLabel: "Этап доставки",
    cargoLabel: "Груз",
    weightLabel: "Вес",
    packagesLabel: "Мест / паллет",
    loadedLabel: "Дата загрузки",
    vehicleLabel: "Номер авто",
    driverLabel: "Водитель",
    updatedLabel: "Обновлено",
    timelineTitle: "История движения груза",
    helpTitle: "Есть вопрос?",
    whatsappBtn: "Написать в WhatsApp",
    callBtn: "Позвонить",
    emailBtn: "E-mail",
    copyLink: "Скопировать ссылку",
    copied: "Скопировано ✓",
    delayTitle: "Уведомление о задержке",
    searchAnother: "Другой код",
  },
};

const STAGE_ICONS = [Package, Box, Truck, ShieldCheck, CheckCircle2];

function fmtTime(iso?: string | null) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleString("az-AZ", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso).slice(0, 16).replace("T", " ");
  }
}

function cleanDigits(phone?: string) {
  return String(phone || "").replace(/\D+/g, "");
}

export function PublicCargoTracker({ initialCode = "" }: { initialCode?: string }) {
  const [lang, setLang] = useState<Lang>("az");
  const [codeInput, setCodeInput] = useState(initialCode);
  const [loading, setLoading] = useState(Boolean(initialCode));
  const [record, setRecord] = useState<any>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const t = UI_COPY[lang];

  const fetchCargo = useCallback(async (rawCode: string) => {
    const clean = rawCode.trim().replace(/^#/, "");
    if (!clean) return;
    setLoading(true);
    setError("");
    try {
      const url = `${TRACKING_API_BASE}/api/v1/tracking/public/${encodeURIComponent(clean)}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        let msg = `«${clean.toUpperCase()}» izləmə kodu tapılmadı.`;
        try {
          const errBody = await res.json();
          if (errBody?.detail) msg = String(errBody.detail);
        } catch {
          // ignore
        }
        setRecord(null);
        setError(msg);
        return;
      }
      const data = await res.json();
      setRecord(data);
      setCodeInput(data.tracking_code || clean.toUpperCase());
    } catch {
      setRecord(null);
      setError("Serverlə əlaqə qurula bilmədi. Zəhmət olmasa bir neçə saniyə sonra yenidən yoxlayın.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) {
      fetchCargo(initialCode);
    }
  }, [initialCode, fetchCargo]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    fetchCargo(codeInput);
  };

  const handleCopyShareLink = async () => {
    try {
      const shareUrl = typeof window !== "undefined" ? window.location.href : "";
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const stageLabelForLang = (stageObj: any) => {
    if (!stageObj) return "";
    if (lang === "en") return stageObj.label_en || stageObj.label_az;
    if (lang === "ru") return stageObj.label_ru || stageObj.label_az;
    return stageObj.label_az;
  };

  const currentStageLabel = record
    ? lang === "en"
      ? record.stage_label_en
      : lang === "ru"
        ? record.stage_label_ru
        : record.stage_label_az
    : "";

  const waDigits = cleanDigits(record?.company?.whatsapp_number || record?.company?.support_phone);
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
        `Salam! ${record?.tracking_code || ""} nömrəli yüküm barədə məlumat almaq istəyirəm.`
      )}`
    : "";

  return (
    <div className="min-h-screen bg-[#F2F2F7] text-[#1E1E1E] flex flex-col">
      {/* Clean Top Header */}
      <header className="bg-[#1E1E1E] text-white sticky top-0 z-30 border-b border-white/10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setRecord(null);
              setError("");
            }}
            className="text-left cursor-pointer"
          >
            <UYolLogo variant="dark" size="sm" subtitle={t.subtitle} />
          </button>

          <div className="flex items-center gap-1.5">
            {(["az", "en", "ru"] as Lang[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`px-2.5 py-1 rounded-[8px] text-[11px] font-bold uppercase cursor-pointer transition-colors ${
                  lang === l
                    ? "bg-[#DDF32C] text-[#1E1E1E]"
                    : "bg-white/10 text-white/80 hover:bg-white/20"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {/* Search Bar — Full Hero when no record yet, compact bar when viewing a cargo */}
        {!record ? (
          <section className="rounded-[20px] bg-[#1E1E1E] text-white p-6 sm:p-10 shadow-lg space-y-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF32C]/15 text-[#DDF32C] text-[11.5px] font-semibold">
                <Truck className="w-3.5 h-3.5" /> {t.subtitle}
              </div>
              <h1 className="text-[28px] sm:text-[36px] font-bold leading-tight tracking-tight">
                {t.heroTitle}
              </h1>
              <p className="text-[14px] sm:text-[15px] text-[#CFCFD8] leading-relaxed">
                {t.heroDesc}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-5 h-5 text-[#777777] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder={t.placeholder}
                  autoFocus
                  className="w-full pl-12 pr-4 py-4 rounded-[14px] bg-white text-[#1E1E1E] text-[16px] font-mono font-semibold placeholder:font-sans placeholder:font-normal placeholder:text-[#888888] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !codeInput.trim()}
                className="px-7 py-4 rounded-[14px] bg-[#DDF32C] hover:brightness-95 text-[#1E1E1E] font-bold text-[15px] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> {t.searching}
                  </>
                ) : (
                  <>
                    <span>{t.searchBtn}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {error && (
              <div className="rounded-[12px] bg-red-500/15 border border-red-400/40 px-4 py-3 text-[13.5px] text-red-100 space-y-1">
                <div className="font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
                  <span>{error}</span>
                </div>
                <div className="text-[12px] text-red-200/85 pl-6">{t.notFoundHint}</div>
              </div>
            )}
          </section>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-[14px] border border-[#E4E4EE] p-2.5 flex flex-wrap items-center gap-2 shadow-sm"
          >
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder={t.placeholder}
                className="w-full pl-9 pr-3 py-2 rounded-[10px] bg-[#F5F5FA] text-[13.5px] font-mono font-semibold text-[#1E1E1E] focus:outline-none focus:ring-2 focus:ring-[#1E1E1E]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] text-[12.5px] font-bold cursor-pointer"
            >
              {loading ? "..." : t.searchAnother}
            </button>
            <button
              type="button"
              onClick={() => fetchCargo(record.tracking_code)}
              className="p-2 rounded-[10px] bg-[#F2F2F7] hover:bg-[#E5E5EE] text-[#1E1E1E] cursor-pointer"
              title="Yenilə"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </form>
        )}

        {/* First-time Visitor 3-Step Guide (shown on search screen) */}
        {!record && (
          <section className="space-y-3">
            <h2 className="text-[14px] font-bold text-[#444444] px-1">{t.howItWorks}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { icon: Search, title: t.step1Title, desc: t.step1Desc },
                { icon: Truck, title: t.step2Title, desc: t.step2Desc },
                { icon: MessageCircle, title: t.step3Title, desc: t.step3Desc },
              ].map((step, i) => {
                const Icon = step.icon;
                return (
                  <div
                    key={i}
                    className="bg-white rounded-[16px] border border-[#E6E6EF] p-5 space-y-2.5 shadow-sm"
                  >
                    <div className="w-10 h-10 rounded-[12px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="text-[14.5px] font-bold text-[#1E1E1E]">{step.title}</div>
                    <p className="text-[12.5px] text-[#555555] leading-relaxed">{step.desc}</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* LIVE CARGO RESULT VIEW */}
        {record && (
          <div className="space-y-5">
            {/* 1. HERO STATUS SUMMARY CARD */}
            <section className="rounded-[20px] bg-[#1E1E1E] text-white p-6 sm:p-7 shadow-lg space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[12px] font-extrabold uppercase tracking-wide">
                      {currentStageLabel}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-white/10 text-white font-mono text-[12px] font-semibold">
                      #{record.tracking_code}
                    </span>
                  </div>
                  <h1 className="text-[24px] sm:text-[30px] font-bold leading-snug pt-1 flex flex-wrap items-center gap-2">
                    <span>{record.origin_city}</span>
                    <ArrowRight className="w-6 h-6 text-[#DDF32C] shrink-0" />
                    <span>{record.destination_city}</span>
                  </h1>
                  {record.customer_name && (
                    <div className="text-[13px] text-[#CFCFD8]">{record.customer_name}</div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#DDF32C]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? t.copied : t.copyLink}</span>
                </button>
              </div>

              {/* Plain-language status sentence */}
              {record.status_note && (
                <div className="rounded-[12px] bg-white/[0.07] border border-white/10 px-4 py-3 text-[14px] text-[#F2F2F2] leading-relaxed">
                  {record.status_note}
                </div>
              )}

              {/* Optional Honest Delay Notice */}
              {record.is_delayed && (
                <div className="rounded-[12px] bg-amber-400/15 border border-amber-400/50 px-4 py-3 text-[13px] text-amber-100 flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-amber-200">{t.delayTitle}</div>
                    <div>{record.delay_note || "Sərhəd və ya yol şəraiti səbəbindən kiçik gecikmə var."}</div>
                  </div>
                </div>
              )}

              {/* Big Key Highlight Row: Current Location + ETA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-[14px] bg-white/[0.06] border border-white/10 p-4 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-[11px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wider text-[#B8B8C4] font-semibold">
                      {t.currentLocation}
                    </div>
                    <div className="text-[16px] font-bold text-white mt-0.5 break-words">
                      {record.current_location || record.origin_city}
                    </div>
                  </div>
                </div>

                <div className="rounded-[14px] bg-white/[0.06] border border-white/10 p-4 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-[11px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] uppercase tracking-wider text-[#B8B8C4] font-semibold">
                      {t.etaTitle}
                    </div>
                    <div className="text-[16px] font-bold text-[#DDF32C] mt-0.5">
                      {record.eta_date || t.etaPending}
                      {record.eta_window ? ` · ${record.eta_window}` : ""}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. SUPER CLEAR 5-STEP VISUAL JOURNEY */}
            <section className="bg-white rounded-[18px] border border-[#E6E6EF] p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-bold text-[#1E1E1E]">{t.progressLabel}</h2>
                <span className="px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[12px] font-bold">
                  {record.progress_percent}%
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-2.5 rounded-full bg-[#ECECF3] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#1E1E1E] transition-all duration-500"
                  style={{ width: `${Math.max(8, Number(record.progress_percent || 0))}%` }}
                />
              </div>

              {/* 5 Visual Steps */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-1">
                {(record.stages || []).map((st: any, idx: number) => {
                  const Icon = STAGE_ICONS[idx] || CheckCircle2;
                  const done = idx < Number(record.stage_index || 0);
                  const current = idx === Number(record.stage_index || 0);
                  return (
                    <div
                      key={st.code || idx}
                      className={`p-3 rounded-[12px] border flex sm:flex-col items-center sm:items-start gap-3 sm:gap-2 transition-colors ${
                        current
                          ? "bg-[#1E1E1E] border-[#1E1E1E] text-white shadow-sm"
                          : done
                            ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                            : "bg-[#FAFAFD] border-[#E8E8F0] text-[#777777]"
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                          current
                            ? "bg-[#DDF32C] text-[#1E1E1E]"
                            : done
                              ? "bg-emerald-600 text-white"
                              : "bg-[#EAEAF2] text-[#888888]"
                        }`}
                      >
                        {done ? <Check className="w-4 h-4 stroke-[3]" /> : <Icon className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className={`text-[10px] font-bold uppercase ${current ? "text-[#DDF32C]" : ""}`}>
                          Addım {idx + 1}
                        </div>
                        <div className={`text-[12.5px] font-bold leading-snug ${current ? "text-white" : ""}`}>
                          {stageLabelForLang(st)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. SIMPLE CARGO DETAILS GRID */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white rounded-[14px] border border-[#E6E6EF] p-4">
                <div className="text-[11px] text-[#666666] font-medium">{t.cargoLabel}</div>
                <div className="text-[13.5px] font-bold text-[#1E1E1E] mt-1">{record.cargo_name || "—"}</div>
              </div>
              <div className="bg-white rounded-[14px] border border-[#E6E6EF] p-4">
                <div className="text-[11px] text-[#666666] font-medium">
                  {t.weightLabel} / {t.packagesLabel}
                </div>
                <div className="text-[13.5px] font-bold text-[#1E1E1E] mt-1">
                  {record.weight_kg ? `${Number(record.weight_kg).toLocaleString("az-AZ")} kq` : "—"}
                  {record.packages_count ? ` · ${record.packages_count} yer` : ""}
                </div>
              </div>
              <div className="bg-white rounded-[14px] border border-[#E6E6EF] p-4">
                <div className="text-[11px] text-[#666666] font-medium">
                  {record.vehicle_plate ? t.vehicleLabel : t.loadedLabel}
                </div>
                <div className="text-[13.5px] font-bold text-[#1E1E1E] mt-1 font-mono">
                  {record.vehicle_plate || record.loaded_date || "—"}
                </div>
              </div>
              <div className="bg-white rounded-[14px] border border-[#E6E6EF] p-4">
                <div className="text-[11px] text-[#666666] font-medium">{t.updatedLabel}</div>
                <div className="text-[12.5px] font-semibold text-[#1E1E1E] mt-1">
                  {fmtTime(record.updated_at)}
                </div>
              </div>
            </section>

            {/* 4. CHRONOLOGICAL ACTIVITY TIMELINE */}
            <section className="bg-white rounded-[18px] border border-[#E6E6EF] p-5 sm:p-6 shadow-sm space-y-4">
              <h2 className="text-[15px] font-bold text-[#1E1E1E] flex items-center gap-2">
                <Clock className="w-4 h-4" /> {t.timelineTitle}
              </h2>

              <div className="space-y-0">
                {(record.events || []).map((ev: any, idx: number) => {
                  const isLatest = idx === 0;
                  const isLast = idx === (record.events || []).length - 1;
                  return (
                    <div key={ev.id || idx} className="flex gap-3.5">
                      <div className="flex flex-col items-center">
                        <div
                          className={`w-3.5 h-3.5 rounded-full mt-1.5 shrink-0 ${
                            isLatest
                              ? "bg-[#1E1E1E] ring-4 ring-[#DDF32C]"
                              : "bg-[#C8C8D6]"
                          }`}
                        />
                        {!isLast && <div className="w-[2px] flex-1 bg-[#E6E6EF] my-1" />}
                      </div>
                      <div className={`pb-5 flex-1 min-w-0 ${isLast ? "pb-1" : ""}`}>
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className={`text-[14px] font-bold ${isLatest ? "text-[#1E1E1E]" : "text-[#444444]"}`}>
                            {ev.title}
                          </div>
                          <div className="text-[11.5px] font-mono text-[#666666]">
                            {fmtTime(ev.event_time)}
                          </div>
                        </div>
                        {ev.location && (
                          <div className="text-[12.5px] text-[#333333] inline-flex items-center gap-1 mt-0.5 font-medium">
                            <MapPin className="w-3.5 h-3.5 text-[#555555] shrink-0" />
                            <span>{ev.location}</span>
                          </div>
                        )}
                        {ev.note && (
                          <p className="text-[12.5px] text-[#555555] mt-1 leading-relaxed">{ev.note}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 5. 1-CLICK SUPPORT CONTACT CARD */}
            <section className="rounded-[18px] bg-[#1E1E1E] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-lg">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDF32C]">
                  {record.company?.company_name || "UYOL Logistics"}
                </div>
                <div className="text-[17px] font-bold">{t.helpTitle}</div>
                <p className="text-[12.5px] text-[#CFCFD8]">
                  {record.company?.welcome_note ||
                    "Yükünüzlə bağlı hər hansı sualınız varsa birbaşa bizimlə əlaqə saxlayın."}
                </p>
                {record.company?.support_hours && (
                  <div className="text-[11px] text-[#A8A8B5] pt-0.5">⏰ {record.company.support_hours}</div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2.5 rounded-[11px] bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-[13px] inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" /> {t.whatsappBtn}
                  </a>
                )}
                {record.company?.support_phone && (
                  <a
                    href={`tel:${record.company.support_phone.replace(/\s+/g, "")}`}
                    className="px-4 py-2.5 rounded-[11px] bg-[#DDF32C] text-[#1E1E1E] font-bold text-[13px] inline-flex items-center gap-1.5"
                  >
                    <Phone className="w-4 h-4" /> {t.callBtn}
                  </a>
                )}
                {record.company?.support_email && (
                  <a
                    href={`mailto:${record.company.support_email}?subject=${encodeURIComponent(
                      `Yük İzləmə #${record.tracking_code}`
                    )}`}
                    className="px-4 py-2.5 rounded-[11px] bg-white/10 hover:bg-white/20 text-white font-semibold text-[13px] inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-4 h-4" /> {t.emailBtn}
                  </a>
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      <footer className="py-5 text-center text-[11.5px] text-[#777777] border-t border-[#E4E4EE] bg-white">
        Powered by <b className="text-[#1E1E1E]">UYOL</b> · Beynəlxalq Lojistika Platforması
      </footer>
    </div>
  );
}

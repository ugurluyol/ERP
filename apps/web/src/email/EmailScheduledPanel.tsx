"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

const WEEKDAYS = [
  { id: 0, short: "B.e.", full: "Bazar ertəsi" },
  { id: 1, short: "Ç.a.", full: "Çərşənbə axşamı" },
  { id: 2, short: "Ç.", full: "Çərşənbə" },
  { id: 3, short: "C.a.", full: "Cümə axşamı" },
  { id: 4, short: "C.", full: "Cümə" },
  { id: 5, short: "Ş.", full: "Şənbə" },
  { id: 6, short: "B.", full: "Bazar" },
];

const MONTHS_AZ = [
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

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function toYmd(y: number, m0: number, d: number) {
  return `${y}-${pad2(m0 + 1)}-${pad2(d)}`;
}

function todayYmd() {
  const now = new Date();
  return toYmd(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Interactive Azerbaijani Monthly Calendar Picker (supports single-date OR multi-date toggle) */
function CalendarDatePicker({
  mode,
  selectedDates,
  onToggleDate,
}: {
  mode: "single" | "multi";
  selectedDates: string[];
  onToggleDate: (ymd: string) => void;
}) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11

  const today = todayYmd();
  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  // Monday-first offset: JS getDay() returns 0=Sun..6=Sat -> convert to 0=Mon..6=Sun
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: Array<{ ymd: string; day: number } | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push({ ymd: toYmd(viewYear, viewMonth, d), day: d });

  const goPrev = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };
  const goNext = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="rounded-[12px] border border-[#E2E2EC] bg-white p-3">
      <div className="flex items-center justify-between mb-2.5">
        <button
          type="button"
          onClick={goPrev}
          className="p-1.5 rounded-[8px] hover:bg-[#F2F2F7] cursor-pointer"
          title="Əvvəlki ay"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-[13px] font-bold text-[#1E1E1E]">
          {MONTHS_AZ[viewMonth]} {viewYear}
        </div>
        <button
          type="button"
          onClick={goNext}
          className="p-1.5 rounded-[8px] hover:bg-[#F2F2F7] cursor-pointer"
          title="Növbəti ay"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-semibold text-[#666666] mb-1">
        {WEEKDAYS.map((w) => (
          <div key={w.id} className="py-1">
            {w.short}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((c, idx) => {
          if (!c) return <div key={`e-${idx}`} />;
          const isSelected = selectedDates.includes(c.ymd);
          const isPast = c.ymd < today;
          const isToday = c.ymd === today;
          return (
            <button
              key={c.ymd}
              type="button"
              disabled={isPast}
              onClick={() => onToggleDate(c.ymd)}
              className={`h-8 rounded-[8px] text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                isSelected
                  ? "bg-[#1E1E1E] text-[#DDF32C] font-bold"
                  : isToday
                    ? "bg-[#DDF32C]/35 text-[#1E1E1E] font-semibold hover:bg-[#DDF32C]/60"
                    : "hover:bg-[#F2F2F7] text-[#222222]"
              }`}
            >
              {c.day}
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 pt-2 border-t border-[#ECECF2] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#555555]">
        <span>
          {mode === "single"
            ? selectedDates[0]
              ? `Seçilmiş tarix: ${selectedDates[0]}`
              : "Kalendardan göndərmə tarixini seçin"
            : `Seçilmiş günlər: ${selectedDates.length} tarix`}
        </span>
        {selectedDates.length > 0 && mode === "multi" && (
          <div className="flex flex-wrap gap-1">
            {selectedDates.slice(0, 5).map((d) => (
              <span
                key={d}
                className="px-1.5 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-mono"
              >
                {d}
              </span>
            ))}
            {selectedDates.length > 5 && (
              <span className="text-[10px] text-[#666666]">+{selectedDates.length - 5}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function EmailScheduledPanel({
  templates,
  mailboxEmail,
  connected,
  onNotify,
}: {
  templates: any[];
  mailboxEmail: string;
  connected: boolean;
  onNotify: (msg: string) => void;
}) {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Builder form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mode, setMode] = useState<"once" | "calendar_dates" | "weekly" | "monthly">("once");
  const [title, setTitle] = useState("");
  const [toList, setToList] = useState("");
  const [ccList, setCcList] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [sendTime, setSendTime] = useState("09:00");
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0, 2, 4]); // Mon, Wed, Fri
  const [daysOfMonth, setDaysOfMonth] = useState<number[]>([1, 15]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/email/schedules");
      setSchedules(res.schedules || []);
    } catch (e: any) {
      onNotify(`Planlı məktublar yüklənmədi: ${e?.message}`);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setToList("");
    setCcList("");
    setSubject("");
    setBodyText("");
    setSendTime("09:00");
    setSelectedDates([]);
    setDaysOfWeek([0, 2, 4]);
    setDaysOfMonth([1, 15]);
    setStartDate("");
    setEndDate("");
  };

  const toggleCalendarDate = (ymd: string) => {
    if (mode === "once") {
      setSelectedDates([ymd]);
    } else {
      setSelectedDates((prev) =>
        prev.includes(ymd) ? prev.filter((x) => x !== ymd) : [...prev, ymd].sort()
      );
    }
  };

  const toggleWeekday = (d: number) => {
    setDaysOfWeek((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)));
  };

  const toggleMonthDay = (d: number) => {
    setDaysOfMonth((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connected) {
      onNotify("Əvvəlcə Poçt Qutusu bölməsindən e-poçtunuzu (IMAP/SMTP) qoşun.");
      return;
    }
    if (mode === "once" && !selectedDates[0]) {
      onNotify("Kalendardan göndərmə tarixini seçin.");
      return;
    }
    if (mode === "calendar_dates" && selectedDates.length === 0) {
      onNotify("Kalendardan ən azı 1 gün seçin.");
      return;
    }
    if (mode === "weekly" && daysOfWeek.length === 0) {
      onNotify("Həftənin ən azı 1 gününü seçin.");
      return;
    }
    if (mode === "monthly" && daysOfMonth.length === 0) {
      onNotify("Ayın ən azı 1 gününü seçin.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim() || subject.trim(),
        schedule_type: mode,
        to_list: toList.trim(),
        cc_list: ccList.trim(),
        subject: subject.trim(),
        body_text: bodyText,
        timezone_name: "Asia/Baku",
        send_time: sendTime,
        scheduled_date: mode === "once" ? selectedDates[0] || "" : "",
        calendar_dates: mode === "calendar_dates" ? selectedDates : [],
        days_of_week: mode === "weekly" ? daysOfWeek : [],
        days_of_month: mode === "monthly" ? daysOfMonth : [],
        start_date: startDate,
        end_date: endDate,
      };
      if (editingId) {
        await apiFetch(`/api/v1/email/schedules/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        onNotify("Planlı / avtomatik e-poçt yeniləndi ✓");
      } else {
        await apiFetch("/api/v1/email/schedules", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        onNotify("Planlı / avtomatik e-poçt uğurla yaradıldı ✓");
      }
      resetForm();
      await loadSchedules();
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (s: any) => {
    setEditingId(s.id);
    setMode(s.schedule_type || "once");
    setTitle(s.title || "");
    setToList(s.to_list || "");
    setCcList(s.cc_list || "");
    setSubject(s.subject || "");
    setBodyText(s.body_text || "");
    setSendTime(s.send_time || "09:00");
    if (s.schedule_type === "once" && s.next_run_local) {
      setSelectedDates([String(s.next_run_local).slice(0, 10)]);
    } else {
      setSelectedDates(s.calendar_dates || []);
    }
    setDaysOfWeek(s.days_of_week || []);
    setDaysOfMonth(s.days_of_month || []);
    setStartDate(s.start_date || "");
    setEndDate(s.end_date || "");
  };

  const togglePause = async (s: any) => {
    const nextStatus = s.status === "paused" ? "active" : "paused";
    try {
      await apiFetch(`/api/v1/email/schedules/${s.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      onNotify(nextStatus === "paused" ? "Avtomatik göndərmə fasiləyə alındı." : "Avtomatik göndərmə aktivləşdirildi ✓");
      await loadSchedules();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const sendNow = async (s: any) => {
    if (!window.confirm(`«${s.subject}» məktubunu indi dərhal göndərmək istəyirsiniz?`)) return;
    try {
      await apiFetch(`/api/v1/email/schedules/${s.id}/send-now`, { method: "POST" });
      onNotify("Məktub dərhal göndərildi ✓");
      await loadSchedules();
    } catch (e: any) {
      onNotify(`Göndərilmədi: ${e?.message}`);
    }
  };

  const removeSchedule = async (id: string) => {
    if (!window.confirm("Bu planlı/avtomatik göndərmə qaydasını silmək istəyirsiniz?")) return;
    try {
      await apiFetch(`/api/v1/email/schedules/${id}`, { method: "DELETE" });
      if (editingId === id) resetForm();
      await loadSchedules();
      onNotify("Silindi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const modeLabel = (t: string) => {
    if (t === "once") return "Tək Göndərmə";
    if (t === "calendar_dates") return "Kalendar Günləri";
    if (t === "weekly") return "Həftəlik Avtomatik";
    if (t === "monthly") return "Aylıq Avtomatik";
    return t;
  };

  const statusBadge = (st: string) => {
    if (st === "active") return "bg-emerald-100 text-emerald-800";
    if (st === "paused") return "bg-amber-100 text-amber-800";
    if (st === "completed") return "bg-[#ECECF2] text-[#444444]";
    return "bg-red-100 text-red-700";
  };

  const statusLabel = (st: string) => {
    if (st === "active") return "Aktiv";
    if (st === "paused") return "Fasilədə";
    if (st === "completed") return "Tamamlandı";
    return "Xəta";
  };

  const activeCount = useMemo(() => schedules.filter((s) => s.status === "active").length, [schedules]);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C] uppercase">
            <CalendarClock className="w-3.5 h-3.5" /> Planlı &amp; Avtomatik E-mail Göndərmə (Bakı vaxtı · UTC+4)
          </div>
          <div className="text-[15px] font-bold text-white mt-0.5">
            {mailboxEmail || "Korporativ Poçt"} ·{" "}
            <span className="text-[#DDF32C]">{activeCount} aktiv plan</span>
          </div>
          <p className="text-[11.5px] text-[#C5C5D0] mt-0.5">
            Hazır məktubu kalendardan seçdiyiniz dəqiq tarix və saatda göndərin və ya seçilmiş günlər üzrə avtomatik təkrarlanan göndəriş qurun.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSchedules}
          className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Yenilə
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Create / Edit Scheduler Form */}
        <form onSubmit={handleSubmit} className="xl:col-span-6 uyol-card p-5 space-y-3.5 text-[12.5px]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold text-[#1E1E1E] flex items-center gap-2">
              <Plus className="w-4 h-4" />
              <span>{editingId ? "Planlı Göndərişi Redaktə Et" : "Yeni Planlı / Avtomatik E-mail"}</span>
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-[11.5px] text-[#555555] hover:text-[#1E1E1E] inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> Ləğv et
              </button>
            )}
          </div>

          {/* 4 Modes */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(
              [
                { id: "once", label: "Tarix & Saat (Tək)", icon: Calendar },
                { id: "calendar_dates", label: "Kalendar Günləri", icon: CalendarClock },
                { id: "weekly", label: "Həftəlik Günlər", icon: Repeat },
                { id: "monthly", label: "Aylıq Günlər", icon: Clock },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const act = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMode(opt.id);
                    if (opt.id === "once" && selectedDates.length > 1) {
                      setSelectedDates([selectedDates[0]]);
                    }
                  }}
                  className={`px-2.5 py-2 rounded-[10px] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    act
                      ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                      : "bg-[#F7F7FB] text-[#333333] border-[#E2E2EC] hover:bg-[#ECECF5]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Calendar / Recurrence Selector + Time */}
          {(mode === "once" || mode === "calendar_dates") && (
            <CalendarDatePicker
              mode={mode === "once" ? "single" : "multi"}
              selectedDates={selectedDates}
              onToggleDate={toggleCalendarDate}
            />
          )}

          {mode === "weekly" && (
            <div className="rounded-[12px] border border-[#E2E2EC] bg-white p-3 space-y-2.5">
              <div className="text-[11.5px] font-semibold text-[#333333]">Həftənin günlərini seçin:</div>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w) => {
                  const sel = daysOfWeek.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleWeekday(w.id)}
                      title={w.full}
                      className={`px-3 py-1.5 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                        sel ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E4E4EE]"
                      }`}
                    >
                      {w.short}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[10.5px] text-[#666666] mb-1">Başlama tarixi (opsional)</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="uyol-input w-full px-2.5 py-1.5 text-[12px]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-[#666666] mb-1">Bitmə tarixi (opsional)</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="uyol-input w-full px-2.5 py-1.5 text-[12px]"
                  />
                </div>
              </div>
            </div>
          )}

          {mode === "monthly" && (
            <div className="rounded-[12px] border border-[#E2E2EC] bg-white p-3 space-y-2">
              <div className="text-[11.5px] font-semibold text-[#333333]">Ayın günlərini seçin (1–31):</div>
              <div className="grid grid-cols-7 sm:grid-cols-11 gap-1">
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
                  const sel = daysOfMonth.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleMonthDay(d)}
                      className={`h-7 rounded-[7px] text-[11.5px] font-semibold cursor-pointer ${
                        sel ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E4E4EE]"
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Time + Rule Title + Template */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11.5px] font-semibold mb-1">Göndərmə Saatı (Bakı · UTC+4) *</label>
              <input
                type="time"
                value={sendTime}
                onChange={(e) => setSendTime(e.target.value)}
                required
                className="uyol-input w-full px-3 py-2 font-mono font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold mb-1">Plan Adı (opsional)</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Məs: Həftəlik Reys Hesabatı"
                className="uyol-input w-full px-3 py-2"
              />
            </div>
          </div>

          {templates.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-[#555555] shrink-0">Hazır Şablon:</span>
              <select
                defaultValue=""
                onChange={(e) => {
                  const t = templates.find((x) => x.id === e.target.value);
                  if (t) {
                    setSubject(t.subject);
                    setBodyText(t.body_text);
                  }
                }}
                className="uyol-input flex-1 px-2.5 py-1.5 text-[12px]"
              >
                <option value="">— Şablon seçərək doldur —</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.category}] {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={toList}
              onChange={(e) => setToList(e.target.value)}
              placeholder="Kimə (vergüllə bir neçə ünvan) *"
              required
              className="uyol-input w-full px-3 py-2 font-mono text-[12px]"
            />
            <input
              value={ccList}
              onChange={(e) => setCcList(e.target.value)}
              placeholder="Surət (CC — opsional)"
              className="uyol-input w-full px-3 py-2 font-mono text-[12px]"
            />
          </div>

          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Məktubun mövzusu *"
            required
            className="uyol-input w-full px-3 py-2 font-semibold"
          />
          <textarea
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            rows={5}
            placeholder="Avtomatik göndəriləcək məktub mətni..."
            required
            className="uyol-input w-full px-3 py-2"
          />

          <button
            type="submit"
            disabled={saving || !connected}
            className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <CalendarClock className="w-4 h-4" />
            <span>{saving ? "Yadda saxlanır..." : editingId ? "Dəyişiklikləri Saxla" : "Planı Aktivləşdir"}</span>
          </button>
        </form>

        {/* Right: Active & Completed Schedules List */}
        <div className="xl:col-span-6 uyol-card p-5 space-y-3">
          <h3 className="text-[15px] font-bold text-[#1E1E1E]">
            Planlaşdırılmış &amp; Avtomatik Məktublar ({schedules.length})
          </h3>

          {loading ? (
            <div className="p-8 text-center text-[12.5px] text-[#666666]">Yüklənir...</div>
          ) : schedules.length === 0 ? (
            <div className="p-8 text-center rounded-[12px] bg-[#F7F7FB] border border-dashed border-[#D8D8E4] text-[12.5px] text-[#555555]">
              Hələ planlı və ya avtomatik e-poçt yaradılmayıb. Soldakı kalendardan tarix/gün və saat seçərək ilk planı yaradın.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
              {schedules.map((s) => (
                <div
                  key={s.id}
                  className="p-3.5 rounded-[12px] border border-[#E6E6EF] bg-[#FAFAFD] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold">
                          {modeLabel(s.schedule_type)}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(s.status)}`}>
                          {statusLabel(s.status)}
                        </span>
                        <span className="text-[11px] font-mono text-[#555555]">⏰ {s.send_time}</span>
                      </div>
                      <div className="text-[13.5px] font-bold text-[#1E1E1E] mt-1 truncate">
                        {s.subject}
                      </div>
                      <div className="text-[11.5px] font-mono text-[#555555] truncate">
                        Kimə: {s.to_list}
                      </div>
                    </div>
                  </div>

                  {/* Schedule details */}
                  <div className="text-[11.5px] text-[#444444] flex flex-wrap items-center gap-x-3 gap-y-1">
                    {s.next_run_local && (
                      <span>
                        <b>Növbəti göndəriş:</b> <span className="font-mono">{s.next_run_local}</span>
                      </span>
                    )}
                    <span>
                      <b>Göndərilib:</b> {s.run_count || 0} dəfə
                    </span>
                    {s.schedule_type === "weekly" && (s.days_of_week || []).length > 0 && (
                      <span>
                        <b>Günlər:</b>{" "}
                        {(s.days_of_week || [])
                          .map((d: number) => WEEKDAYS.find((w) => w.id === d)?.short)
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    )}
                    {s.schedule_type === "calendar_dates" && (s.calendar_dates || []).length > 0 && (
                      <span>
                        <b>Tarixlər:</b> {(s.calendar_dates || []).slice(0, 4).join(", ")}
                        {(s.calendar_dates || []).length > 4 ? ` +${s.calendar_dates.length - 4}` : ""}
                      </span>
                    )}
                    {s.schedule_type === "monthly" && (s.days_of_month || []).length > 0 && (
                      <span>
                        <b>Ayın günləri:</b> {(s.days_of_month || []).join(", ")}
                      </span>
                    )}
                  </div>

                  {s.last_error && (
                    <div className="p-2 rounded bg-red-50 border border-red-200 text-red-700 text-[11px]">
                      Son xəta: {s.last_error}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#ECECF2]">
                    <button
                      type="button"
                      onClick={() => sendNow(s)}
                      className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3 h-3" /> İndi Göndər
                    </button>
                    {(s.status === "active" || s.status === "paused") && (
                      <button
                        type="button"
                        onClick={() => togglePause(s)}
                        className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {s.status === "paused" ? (
                          <>
                            <Play className="w-3 h-3" /> Davam Et
                          </>
                        ) : (
                          <>
                            <Pause className="w-3 h-3" /> Fasilə
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEdit(s)}
                      className="uyol-btn-secondary px-2.5 py-1 text-[11px] cursor-pointer"
                    >
                      Redaktə
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSchedule(s.id)}
                      className="ml-auto p-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                      title="Sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

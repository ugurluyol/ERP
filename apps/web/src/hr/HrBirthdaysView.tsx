"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Cake, Calendar, Check, Megaphone, RefreshCw, Save, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";

export function HrBirthdaysView({
  onNotify,
  onOpenChat,
  sectionMode,
}: {
  onNotify: (msg: string) => void;
  onOpenChat?: () => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const bdaySchema = useDynamicColumns("hr", "hr_birthdays");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [draftDates, setDraftDates] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [announcing, setAnnouncing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/hr/birthdays");
      setData(res);
      const map: Record<string, string> = {};
      for (const e of res.all_employees || []) {
        map[e.employee_id] = e.birth_date || "";
      }
      setDraftDates(map);
    } catch (err: any) {
      onNotify(`Ad günləri yüklənmədi: ${err?.message}`);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const saveBirthDate = async (employeeId: string, fullName: string) => {
    const val = draftDates[employeeId];
    if (!val) {
      onNotify("Doğum tarixi seçin.");
      return;
    }
    setSavingId(employeeId);
    try {
      const res = await apiFetch<any>(`/api/v1/hr/birthdays/${employeeId}`, {
        method: "PATCH",
        body: JSON.stringify({ birth_date: val }),
      });
      await load();
      if (res.is_birthday_today) {
        onNotify(
          `🎂 ${fullName} əməkdaşının ad günü bu günə təyin edildi və Komanda Çatında avtomatik elan paylaşıldı!`
        );
      } else {
        onNotify(`${fullName} üçün doğum tarixi yadda saxlanıldı (${val}).`);
      }
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    } finally {
      setSavingId(null);
    }
  };

  const announceTodayToChat = async () => {
    setAnnouncing(true);
    try {
      const res = await apiFetch<any>("/api/v1/hr/birthdays/announce-today", { method: "POST" });
      if (res.announced_count > 0) {
        onNotify(`🎂 Təbrik elanı Komanda Çatına göndərildi: ${res.announced_employees.join(", ")}`);
      } else {
        onNotify("Bu gün ad günü olan əməkdaş yoxdur və ya artıq çatda paylaşılıb.");
      }
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    } finally {
      setAnnouncing(false);
    }
  };

  if (loading && !data) {
    return <div className="uyol-card p-10 text-center text-[13px]">Ad günləri təqvimi yüklənir...</div>;
  }

  const todayList: any[] = data?.today_birthdays || [];
  const upcomingList: any[] = data?.upcoming_birthdays || [];
  const allEmployees: any[] = data?.all_employees || [];

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] p-4">
          <div className="text-[11px] text-[#DDF32C] font-semibold">Bu Gün Ad Günü Olanlar</div>
          <div className="text-[24px] font-bold mt-1">{data?.today_count ?? 0} 🎂</div>
          <div className="text-[11px] text-[#CCCCCC] mt-1">Çatda avtomatik elan olunur</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#555555] font-medium">Yaxın 30 Gündə</div>
          <div className="text-[24px] font-bold text-[#1E1E1E] mt-1">{data?.upcoming_30_count ?? 0}</div>
          <div className="text-[11px] text-[#666666] mt-1">Qarşıdakı ad günləri</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#555555] font-medium">Tarixi Qeyd Edilməyən</div>
          <div className="text-[24px] font-bold text-[#1E1E1E] mt-1">{data?.missing_birth_date_count ?? 0}</div>
          <div className="text-[11px] text-[#666666] mt-1">Aşağıdakı cədvəldən əlavə edin</div>
        </div>
        <div className="uyol-card p-4 flex flex-col justify-between">
          <div className="text-[11px] text-[#555555] font-medium">Komanda Çatı İnteqrasiyası</div>
          <div className="flex items-center gap-2 mt-2">
            <button
              onClick={announceTodayToChat}
              disabled={announcing}
              className="uyol-btn-primary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" /> Çatda Elan Et
            </button>
            {onOpenChat && (
              <button
                onClick={onOpenChat}
                className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] cursor-pointer"
              >
                Çata Keç
              </button>
            )}
          </div>
        </div>
      </div>

      {/* TODAY'S BIRTHDAYS SPOTLIGHT */}
      {todayList.length > 0 && (
        <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] border-2 border-[#DDF32C] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-[10px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center">
                <Cake className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[15.5px] font-bold text-[#DDF32C]">Bu Gün Ad Günü Olan Əməkdaşlarımız 🎉</h3>
                <p className="text-[11.5px] text-[#CCCCCC]">
                  Tarix: {data?.today_date} · Tapşırıqlar → Komanda Çatında təbrik bildirişi aktivdir.
                </p>
              </div>
            </div>
            {onOpenChat && (
              <button
                onClick={onOpenChat}
                className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Komanda Çatında Təbrik Et
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {todayList.map((b) => (
              <div key={b.employee_id} className="rounded-[10px] bg-white/10 p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[14px] font-semibold text-white">
                    🎂 {b.full_name} {b.age_turning ? `(${b.age_turning} yaş)` : ""}
                  </div>
                  <div className="text-[11.5px] text-[#CCCCCC]">
                    {b.position} · {b.department}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-bold">
                  BU GÜN!
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* UPCOMING 30 DAYS */}
      {upcomingList.length > 0 && (
        <div className="uyol-card p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#1E1E1E]">
            <Calendar className="w-4 h-4" /> Yaxın 30 Gündə Ad Günləri
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {upcomingList.map((b) => (
              <div
                key={b.employee_id}
                className="rounded-[10px] border border-[#E6E6E6] bg-[#FCFCFC] p-3 flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-[12.5px] font-semibold text-[#1E1E1E]">{b.full_name}</div>
                  <div className="text-[11px] text-[#666666]">
                    {b.department} · {b.birth_date}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#F2F2F7] text-[#1E1E1E] text-[11px] font-semibold shrink-0">
                  {b.days_until_birthday} gün qaldı
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Əməkdaşların Doğum Tarixləri Cədvəli"
          count={allEmployees.length}
          tableId="hr_birthdays"
          description="Bütün əməkdaşların doğum tarixlərini cədvəldən redaktə etmək üçün «Cədvəllər hissəsi»-nə keçin."
        />
      )}

      {/* ALL EMPLOYEES BIRTHDAY DIRECTORY & INLINE EDITOR */}
      {!isOpsOnly && (
      <div className="uyol-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E6E6E6] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">
              Bütün Əməkdaşların Doğum Tarixləri ({allEmployees.length})
            </h3>
            <p className="text-[11px] text-[#555555]">
              İstənilən əməkdaşın doğum tarixini qeyd edin və ya dəyişin. Doğum günü bu günə təsadüf etdikdə çatda dərhal bildirilir.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <SchemaManageButton schema={bdaySchema} tableTitle="HR Ad Günləri" />
            <button onClick={load} className="uyol-btn-secondary p-2 cursor-pointer" title="Yenilə">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2]">
              <tr>
                <th className="px-4 py-2.5">Kod</th>
                <th className="px-4 py-2.5">Əməkdaş</th>
                <th className="px-4 py-2.5">Şöbə / Vəzifə</th>
                <th className="px-4 py-2.5">Doğum Tarixi (Ad Günü)</th>
                <th className="px-4 py-2.5">Status / Qalan Gün</th>
                <SchemaThCells schema={bdaySchema} className="px-4 py-2.5" />
                <th className="px-4 py-2.5 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF2]">
              {allEmployees.map((e) => {
                const draft = draftDates[e.employee_id] ?? "";
                const changed = draft !== (e.birth_date || "");
                return (
                  <tr key={e.employee_id} className={e.is_birthday_today ? "bg-[#DDF32C]/20" : "hover:bg-[#F7F7FB]"}>
                    <td className="px-4 py-2.5 font-mono text-[11.5px]">{e.employee_code}</td>
                    <td className="px-4 py-2.5 font-semibold text-[#1E1E1E]">
                      {e.full_name} {e.is_birthday_today ? "🎂" : ""}
                    </td>
                    <td className="px-4 py-2.5 text-[#555555]">
                      {e.position} · <span className="text-[11px]">{e.department}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="date"
                        value={draft}
                        onChange={(ev) => setDraftDates((prev) => ({ ...prev, [e.employee_id]: ev.target.value }))}
                        className="uyol-input px-2.5 py-1 text-[12px] bg-white"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      {e.is_birthday_today ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold">
                          BU GÜN AD GÜNÜDÜR! ({e.age_turning} yaş)
                        </span>
                      ) : e.days_until_birthday !== null ? (
                        <span className="text-[11.5px] text-[#333333]">
                          {e.days_until_birthday} gün qaldı ({e.age_turning} yaş)
                        </span>
                      ) : (
                        <span className="text-[11px] text-amber-700">Tarix daxil edilməyib</span>
                      )}
                    </td>
                    <SchemaTdCells schema={bdaySchema} rowId={e.employee_id} className="px-4 py-2.5" />
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => saveBirthDate(e.employee_id, e.full_name)}
                        disabled={savingId === e.employee_id || !draft}
                        className={`px-3 py-1.5 rounded-[8px] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                          changed ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E5E5EE]"
                        }`}
                      >
                        {changed ? <Save className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                        {savingId === e.employee_id ? "Saxlanılır..." : "Yadda Saxla"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  );
}

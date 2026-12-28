"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useCompanyContext } from "@/erp/CompanyContext";

interface RecycleBinItem {
  id: string;
  tenant_id: string;
  company_id: string;
  service_code: string;
  service_label: string;
  entity_type: string;
  entity_label: string;
  entity_id: string;
  title: string;
  subtitle: string;
  summary: Record<string, any>;
  restore_mode: string;
  deleted_by_name: string;
  deleted_by_email: string;
  deleted_by_role: string;
  retention_days: number;
  deleted_at: string;
  expires_at: string;
  remaining_seconds: number;
  expiring_soon: boolean;
  status: "in_trash" | "restored" | "purged";
  restored_at: string | null;
  restored_by_name: string;
  purged_at: string | null;
  purged_by_name: string;
  payload?: Record<string, any>;
}

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return "Silinmə növbəsindədir";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days >= 1) return `${days} gün ${hours} saat qalıb`;
  if (hours >= 1) return `${hours} saat ${mins} dəq qalıb`;
  return `${Math.max(1, mins)} dəqiqə qalıb`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("az-AZ", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function RecycleBinPage({
  currentUser,
  canRestore,
  canPurge,
  onNotify,
}: {
  currentUser: any;
  canRestore: boolean;
  canPurge: boolean;
  onNotify: (msg: string) => void;
}) {
  const { companies, activeCompany } = useCompanyContext();
  const isOwnerOrSuper =
    currentUser?.role_code === "super_admin" ||
    currentUser?.role_code === "owner" ||
    currentUser?.account_tier === "business";

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<RecycleBinItem[]>([]);
  const [services, setServices] = useState<{ code: string; label: string }[]>([]);
  const [stats, setStats] = useState({
    in_trash_count: 0,
    expiring_soon_count: 0,
    restored_30d_count: 0,
    retention_days: 7,
  });

  const [statusFilter, setStatusFilter] = useState<"in_trash" | "restored" | "purged" | "all">("in_trash");
  const [serviceFilter, setServiceFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [allCompanies, setAllCompanies] = useState<boolean>(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [previewItem, setPreviewItem] = useState<RecycleBinItem | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set("status", statusFilter);
      if (serviceFilter) qs.set("service_code", serviceFilter);
      if (searchQuery.trim()) qs.set("q", searchQuery.trim());
      if (allCompanies) qs.set("all_companies", "true");
      const res = await apiFetch<any>(`/api/v1/admin/recycle-bin?${qs.toString()}`);
      setItems(Array.isArray(res?.items) ? res.items : []);
      if (res?.stats) setStats(res.stats);
      if (Array.isArray(res?.services)) setServices(res.services);
      setSelectedIds([]);
    } catch (err: any) {
      onNotify(`Səbət yüklənmədi: ${err?.message || "xəta"}`);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, serviceFilter, searchQuery, allCompanies, onNotify]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const inTrashVisible = useMemo(() => items.filter((i) => i.status === "in_trash"), [items]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === inTrashVisible.length && inTrashVisible.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(inTrashVisible.map((i) => i.id));
    }
  };

  const handleOpenPreview = async (item: RecycleBinItem) => {
    setPreviewItem(item);
    setPreviewLoading(true);
    try {
      const res = await apiFetch<any>(`/api/v1/admin/recycle-bin/${encodeURIComponent(item.id)}`);
      if (res?.item) setPreviewItem(res.item);
    } catch {
      // keep summary preview
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleRestore = async (item: RecycleBinItem) => {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/v1/admin/recycle-bin/${encodeURIComponent(item.id)}/restore`, {
        method: "POST",
      });
      if (previewItem?.id === item.id) setPreviewItem(null);
      await loadItems();
      onNotify(`«${item.title}» (${item.service_label}) uğurla geri qaytarıldı ✓`);
    } catch (err: any) {
      onNotify(`Geri qaytarılmadı: ${err?.message || "xəta"}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkRestore = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<any>("/api/v1/admin/recycle-bin/restore-bulk", {
        method: "POST",
        body: JSON.stringify({ item_ids: selectedIds }),
      });
      await loadItems();
      const errCount = Array.isArray(res?.errors) ? res.errors.length : 0;
      onNotify(
        errCount > 0
          ? `${res?.restored_count || 0} qeyd geri qaytarıldı, ${errCount} qeyddə xəta oldu.`
          : `${res?.restored_count || selectedIds.length} qeyd toplu geri qaytarıldı ✓`
      );
    } catch (err: any) {
      onNotify(`Toplu bərpa xətası: ${err?.message || "xəta"}`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleForcePurge = async (item: RecycleBinItem) => {
    const ok = window.confirm(
      `«${item.title}» qeydini 7 gün gözləmədən BİRDƏFƏLİK silmək istəyirsiniz?\nBu əməliyyat geri qaytarıla bilməz!`
    );
    if (!ok) return;
    setBusyId(item.id);
    try {
      await apiFetch(`/api/v1/admin/recycle-bin/${encodeURIComponent(item.id)}/purge`, {
        method: "DELETE",
      });
      if (previewItem?.id === item.id) setPreviewItem(null);
      await loadItems();
      onNotify(`«${item.title}» birdəfəlik silindi.`);
    } catch (err: any) {
      onNotify(`Silinmədi: ${err?.message || "xəta"}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeRetention = async (days: number) => {
    setSavingSettings(true);
    try {
      await apiFetch("/api/v1/admin/recycle-bin/settings", {
        method: "PATCH",
        body: JSON.stringify({ retention_days: days }),
      });
      setStats((s) => ({ ...s, retention_days: days }));
      onNotify(`Səbətdə saxlama müddəti yeniləndi: ${days} gün ✓`);
    } catch (err: any) {
      onNotify(`Yenilənmədi: ${err?.message || "xəta"}`);
    } finally {
      setSavingSettings(false);
    }
  };

  const renderPreviewFields = (payload?: Record<string, any>) => {
    if (!payload) return [];
    const raw =
      (payload.row && typeof payload.row === "object" ? payload.row : null) ||
      (payload.item && typeof payload.item === "object" ? payload.item : null) ||
      payload;
    return Object.entries(raw)
      .filter(([k]) => !["password_hash", "encrypted_password", "token_hash"].includes(k))
      .slice(0, 32);
  };

  return (
    <div className="space-y-4 text-[12.5px]">
      {/* HERO HEADER */}
      <div className="rounded-[18px] bg-[#1E1E1E] text-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDF32C] inline-flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5" /> BÜTÜN ERP ÜZRƏ {stats.retention_days} GÜNLÜK TƏHLÜKƏSİZLİK SƏBƏTİ
          </div>
          <h2 className="text-[20px] font-extrabold">Səbət (Zibil Qutusu)</h2>
          <p className="text-[12px] text-[#CFCFD8]">
            Bütün aktiv servislərdən silinən məlumatlar <b>{stats.retention_days} gün</b> ərzində burada qorunur və
            1 kliklə geri qaytarıla bilər. Müddət bitdikdə sistem avtomatik olaraq birdəfəlik silir. Audit logları
            toxunulmazdır.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwnerOrSuper && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-white/10">
              <Clock className="w-3.5 h-3.5 text-[#DDF32C]" />
              <span className="text-[11px] text-white/80 font-semibold">Saxlama müddəti:</span>
              <select
                value={stats.retention_days}
                disabled={savingSettings}
                onChange={(e) => handleChangeRetention(Number(e.target.value))}
                className="bg-[#2B2B2B] text-[#DDF32C] text-[12px] font-extrabold rounded px-2 py-0.5 border border-white/15 cursor-pointer"
              >
                <option value={7}>7 gün (1 həftə)</option>
                <option value={14}>14 gün (2 həftə)</option>
                <option value={30}>30 gün (1 ay)</option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={loadItems}
            className="p-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            title="Yenilə"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B]">Səbətdə (Bərpa edilə bilər)</div>
          <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-0.5">{stats.in_trash_count}</div>
          <div className="text-[11px] text-[#64748B]">Bütün servislər üzrə aktiv silinmişlər</div>
        </div>
        <div
          className={`uyol-card p-3.5 ${
            stats.expiring_soon_count > 0 ? "border-red-300 bg-red-50/40" : ""
          }`}
        >
          <div className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-red-600" /> 24 saat içində silinəcək
          </div>
          <div
            className={`text-[22px] font-extrabold mt-0.5 ${
              stats.expiring_soon_count > 0 ? "text-red-600" : "text-[#1E1E1E]"
            }`}
          >
            {stats.expiring_soon_count}
          </div>
          <div className="text-[11px] text-[#64748B]">Müddəti bitmək üzrə olanlar</div>
        </div>
        <div className="uyol-card p-3.5 bg-emerald-50/40 border-emerald-200">
          <div className="text-[11px] font-semibold text-emerald-900 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Son 30 gündə bərpa edilən
          </div>
          <div className="text-[22px] font-extrabold text-emerald-800 mt-0.5">{stats.restored_30d_count}</div>
          <div className="text-[11px] text-emerald-900/75">Xilasedilmiş ERP qeydləri</div>
        </div>
        <div className="uyol-card p-3.5 bg-[#FAFDF0] border-[#DDF32C]">
          <div className="text-[11px] font-semibold text-[#64748B]">Avtomatik Təmizləmə</div>
          <div className="text-[20px] font-extrabold text-[#1E1E1E] mt-0.5">{stats.retention_days} gün</div>
          <div className="text-[11px] text-[#555555]">Saatlıq avtomatik təmizləyici aktivdir ✓</div>
        </div>
      </div>

      {/* FILTER & BULK BAR */}
      <div className="uyol-card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "in_trash", label: `Səbətdə (${stats.in_trash_count})` },
              { id: "restored", label: "Geri Qaytarılanlar" },
              { id: "purged", label: "Birdəfəlik Silinənlər" },
              { id: "all", label: "Hamısı" },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id as any)}
                className={`px-3 py-1.5 rounded-[9px] text-[12px] font-bold border cursor-pointer transition-colors ${
                  statusFilter === st.id
                    ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                    : "bg-white text-[#475569] border-[#DDE1EE] hover:border-[#1E1E1E]"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {canRestore && selectedIds.length > 0 && (
            <button
              type="button"
              disabled={bulkBusy}
              onClick={handleBulkRestore}
              className="uyol-btn-primary px-4 py-1.5 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {bulkBusy ? "Geri qaytarılır..." : `Seçilənləri Geri Qaytar (${selectedIds.length})`}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-[340px]">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Başlıq, növ və ya silən şəxs axtar..."
              className="uyol-input w-full pl-8 pr-3 py-1.5 text-[12px]"
            />
          </div>

          <select
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            className="uyol-input px-3 py-1.5 text-[12px] font-semibold bg-white cursor-pointer"
          >
            <option value="">Bütün servislər</option>
            {services.map((s) => (
              <option key={s.code} value={s.code}>
                {s.label}
              </option>
            ))}
          </select>

          {companies.length > 1 && (
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-[#F8F9FC] border border-[#DDE1EE] text-[11.5px] font-semibold text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={allCompanies}
                onChange={(e) => setAllCompanies(e.target.checked)}
              />
              <span>
                {allCompanies
                  ? "Bütün şirkətlərimin səbəti"
                  : `Yalnız: ${activeCompany?.name || "Aktiv şirkət"}`}
              </span>
            </label>
          )}
        </div>
      </div>

      {/* RECYCLE BIN TABLE */}
      <div className="uyol-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3 py-3 w-10">
                {inTrashVisible.length > 0 && canRestore && (
                  <input
                    type="checkbox"
                    checked={selectedIds.length === inTrashVisible.length && inTrashVisible.length > 0}
                    onChange={toggleSelectAll}
                  />
                )}
              </th>
              <th className="px-3.5 py-3">Silinmiş Məlumat</th>
              <th className="px-3.5 py-3">Servis / Şirkət</th>
              <th className="px-3.5 py-3">Kim Sildi &amp; Tarix</th>
              <th className="px-3.5 py-3">Qalan Müddət / Status</th>
              <th className="px-3.5 py-3 text-right">Əməliyyatlar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECECF2]">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-[#64748B]">
                  Səbət yüklənir...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-[#64748B]">
                  Bu filtr üzrə silinmiş qeyd tapılmadı.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const co = companies.find((c) => c.id === item.company_id);
                const totalSec = Math.max(1, (item.retention_days || 7) * 86400);
                const pctLeft = Math.min(100, Math.max(0, Math.round((item.remaining_seconds / totalSec) * 100)));
                const isBusy = busyId === item.id;

                return (
                  <tr
                    key={item.id}
                    className={`hover:bg-[#F7F8FC] ${
                      item.expiring_soon ? "bg-red-50/30" : ""
                    }`}
                  >
                    <td className="px-3 py-3">
                      {item.status === "in_trash" && canRestore && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleSelect(item.id)}
                        />
                      )}
                    </td>
                    <td className="px-3.5 py-3 max-w-[320px]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-[#EFEFF5] text-[#1E1E1E] text-[10px] font-bold">
                          {item.entity_label}
                        </span>
                        <span className="font-bold text-[#1E1E1E] truncate">{item.title}</span>
                      </div>
                      {item.subtitle && (
                        <div className="text-[11px] text-[#64748B] truncate mt-0.5">{item.subtitle}</div>
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-50 text-sky-900 border border-sky-200 text-[10.5px] font-bold">
                        {item.service_label}
                      </span>
                      {co && (
                        <div className="flex items-center gap-1 text-[10.5px] text-[#475569] mt-1">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: co.color || "#0284C7" }}
                          />
                          <span className="truncate max-w-[140px]">{co.name}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="font-semibold text-[#1E1E1E]">{item.deleted_by_name}</div>
                      <div className="text-[10.5px] text-[#64748B]">{formatDateTime(item.deleted_at)}</div>
                    </td>
                    <td className="px-3.5 py-3 min-w-[175px]">
                      {item.status === "in_trash" ? (
                        <div className="space-y-1">
                          <div
                            className={`text-[11px] font-extrabold inline-flex items-center gap-1 ${
                              item.expiring_soon ? "text-red-600" : "text-[#1E1E1E]"
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            <span>{formatCountdown(item.remaining_seconds)}</span>
                          </div>
                          <div className="h-1.5 w-full bg-[#E5E7EB] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                item.expiring_soon ? "bg-red-500" : "bg-emerald-500"
                              }`}
                              style={{ width: `${pctLeft}%` }}
                            />
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            Son tarix: {formatDateTime(item.expires_at)}
                          </div>
                        </div>
                      ) : item.status === "restored" ? (
                        <div>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10.5px] font-bold">
                            Geri qaytarıldı ✓
                          </span>
                          <div className="text-[10px] text-[#64748B] mt-0.5">
                            {item.restored_by_name} · {formatDateTime(item.restored_at)}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10.5px] font-bold">
                            Birdəfəlik silindi
                          </span>
                          <div className="text-[10px] text-[#64748B] mt-0.5">
                            {item.purged_by_name} · {formatDateTime(item.purged_at)}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(item)}
                          className="px-2.5 py-1.5 rounded-[8px] bg-[#F2F2F7] hover:bg-[#E5E7EB] text-[#1E1E1E] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="Məzmuna bax"
                        >
                          <Eye className="w-3.5 h-3.5" /> Bax
                        </button>

                        {item.status === "in_trash" && canRestore && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRestore(item)}
                            className="px-2.5 py-1.5 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] hover:opacity-90 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Geri Qaytar
                          </button>
                        )}

                        {item.status === "in_trash" && canPurge && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleForcePurge(item)}
                            className="p-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer disabled:opacity-50"
                            title="7 gün gözləmədən birdəfəlik sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* PREVIEW MODAL */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E6F0] w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10.5px] font-bold uppercase text-[#DDF32C]">
                  {previewItem.service_label} · {previewItem.entity_label}
                </div>
                <h4 className="text-[15px] font-extrabold truncate">{previewItem.title}</h4>
              </div>
              <button type="button" onClick={() => setPreviewItem(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[11.5px]">
                <div className="p-2.5 rounded-[10px] bg-[#F8F9FC] border border-[#E4E7F0]">
                  <div className="text-[10px] text-[#64748B]">Silən şəxs</div>
                  <div className="font-bold text-[#1E1E1E]">{previewItem.deleted_by_name}</div>
                </div>
                <div className="p-2.5 rounded-[10px] bg-[#F8F9FC] border border-[#E4E7F0]">
                  <div className="text-[10px] text-[#64748B]">Silinmə tarixi</div>
                  <div className="font-bold text-[#1E1E1E]">{formatDateTime(previewItem.deleted_at)}</div>
                </div>
                <div className="p-2.5 rounded-[10px] bg-[#F8F9FC] border border-[#E4E7F0]">
                  <div className="text-[10px] text-[#64748B]">Avtomatik tam silinmə</div>
                  <div className="font-bold text-red-700">{formatDateTime(previewItem.expires_at)}</div>
                </div>
              </div>

              {previewLoading ? (
                <div className="p-6 text-center text-[#64748B]">Detallar yüklənir...</div>
              ) : previewItem.status === "purged" ? (
                <div className="p-4 rounded-[12px] bg-slate-100 text-slate-700 text-[12px] flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Bu qeydin saxlama müddəti bitib və məzmunu birdəfəlik təmizlənib.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11.5px] font-extrabold text-[#1E1E1E]">
                    Qorunan Məlumat Məzmunu (Snapshot)
                  </div>
                  <div className="rounded-[12px] border border-[#E4E7F0] divide-y divide-[#ECECF2] bg-white">
                    {renderPreviewFields(previewItem.payload).map(([k, v]) => {
                      const display =
                        v && typeof v === "object" && "__uyol_t" in v
                          ? String((v as any).v)
                          : typeof v === "object" && v !== null
                            ? JSON.stringify(v).slice(0, 140)
                            : String(v ?? "—");
                      return (
                        <div key={k} className="px-3.5 py-2 grid grid-cols-3 gap-2 text-[11.5px]">
                          <span className="font-mono text-[#64748B] truncate">{k}</span>
                          <span className="col-span-2 font-medium text-[#1E1E1E] break-all">{display || "—"}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-[#F8F9FC] border-t border-[#E4E7F0] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="uyol-btn-secondary px-4 py-2 cursor-pointer"
              >
                Bağla
              </button>
              {previewItem.status === "in_trash" && canRestore && (
                <button
                  type="button"
                  disabled={busyId === previewItem.id}
                  onClick={() => handleRestore(previewItem)}
                  className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Geri Qaytar
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

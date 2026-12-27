"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Filter,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch, trackAuditEvent } from "@/lib/api";
import { matchesCellFilter } from "@/components/data-grid/UniversalTableFilters";
import { RecordDetailsModal, type DetailFieldItem } from "./OperationsRecordEditor";
import type { CustomStudioTableSummary } from "./OperationsTaskBoard";

function renderStatusBadge(val: string) {
  const s = val.trim().toLowerCase();
  if (!s || s === "—") return <span className="text-[#999999]">—</span>;
  let cls = "bg-slate-100 text-slate-800 border-slate-200";
  if (["tamamlandı", "tamamlandi", "done", "aktiv", "active", "ödənilib", "paid", "təsdiqlənib", "approved", "qazanıldı", "won", "bəli"].some((k) => s.includes(k))) {
    cls = "bg-emerald-50 text-emerald-800 border-emerald-200";
  } else if (["gözləyir", "pending", "qaralama", "draft", "yenilənməli", "yoxlamada"].some((k) => s.includes(k))) {
    cls = "bg-amber-50 text-amber-900 border-amber-200";
  } else if (["icradadır", "icrada", "in_progress", "istifadədə", "sifariş"].some((k) => s.includes(k))) {
    cls = "bg-sky-50 text-sky-900 border-sky-200";
  } else if (["blok", "imtina", "ləğv", "silinib", "gecik", "limit dolub", "xeyr", "rejected"].some((k) => s.includes(k))) {
    cls = "bg-red-50 text-red-800 border-red-200";
  }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${cls}`}>
      {val}
    </span>
  );
}

export function CustomStudioTableView({
  table,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  onSwitchToOperations,
  onNotify,
  onMutated,
}: {
  table: CustomStudioTableSummary;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onSwitchToOperations?: () => void;
  onNotify: (msg: string) => void;
  onMutated?: () => void;
}) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [showColFilters, setShowColFilters] = useState(true);
  const [sortCol, setSortCol] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const [detailsRow, setDetailsRow] = useState<any | null>(null);
  const [editRow, setEditRow] = useState<any | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, any>>({});
  const [addOpen, setAddOpen] = useState(false);
  const [addDraft, setAddDraft] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>(`/api/v1/studio/page-tables/${table.id}/rows`);
      setRows(res?.rows || []);
    } catch (e: any) {
      onNotify(`Cədvəl yüklənmədi: ${e?.message || ""}`);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [table.id, onNotify]);

  useEffect(() => {
    setSearch("");
    setColFilters({});
    setSortCol(null);
    loadRows();
  }, [loadRows]);

  const getCellText = useCallback((row: any, key: string): string => {
    const v = row?.data?.[key] ?? row?.[key];
    if (v === null || v === undefined || v === "") return "";
    if (typeof v === "boolean") return v ? "Bəli" : "Xeyr";
    return String(v);
  }, []);

  const colMetaMap = useMemo(() => {
    const out: Record<string, { distinct: Array<{ value: string; count: number }>; useDropdown: boolean }> = {};
    for (const c of table.columns) {
      const freq = new Map<string, number>();
      rows.forEach((r) => {
        const t = getCellText(r, c.key).trim();
        if (t) freq.set(t, (freq.get(t) || 0) + 1);
      });
      const distinct = Array.from(freq.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, "az"));
      out[c.key] = {
        distinct,
        useDropdown: distinct.length >= 2 && distinct.length <= 14 && distinct.every((d) => d.value.length <= 40),
      };
    }
    return out;
  }, [rows, table.columns, getCellText]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeFlts = Object.entries(colFilters).filter(([, v]) => v.trim() !== "");
    let list = rows.filter((row) => {
      if (q) {
        const hit = table.columns.some((c) => getCellText(row, c.key).toLowerCase().includes(q));
        if (!hit) return false;
      }
      for (const [k, fv] of activeFlts) {
        if (!matchesCellFilter(getCellText(row, k), fv)) return false;
      }
      return true;
    });
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const va = getCellText(a, sortCol.key);
        const vb = getCellText(b, sortCol.key);
        const na = Number(va.replace(",", "."));
        const nb = Number(vb.replace(",", "."));
        if (va !== "" && vb !== "" && Number.isFinite(na) && Number.isFinite(nb)) {
          return sortCol.dir === "asc" ? na - nb : nb - na;
        }
        return sortCol.dir === "asc" ? va.localeCompare(vb, "az") : vb.localeCompare(va, "az");
      });
    }
    return list;
  }, [rows, search, colFilters, sortCol, table.columns, getCellText]);

  const toggleSort = (key: string) => {
    setSortCol((p) => (!p || p.key !== key ? { key, dir: "asc" } : p.dir === "asc" ? { key, dir: "desc" } : null));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRow) return;
    setSaving(true);
    try {
      const st = table.status_column_key ? String(editDraft[table.status_column_key] || "") : editRow.status || "";
      await apiFetch(`/api/v1/studio/page-tables/${table.id}/rows/${editRow.id}`, {
        method: "PATCH",
        body: JSON.stringify({ data: editDraft, status: st }),
      });
      onNotify("Sətir məlumatı yeniləndi.");
      setEditRow(null);
      await loadRows();
      onMutated?.();
    } catch (err: any) {
      onNotify(`Yenilənmə xətası: ${err?.message || ""}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRow = async (rowId: string) => {
    if (!window.confirm("Bu sətri silmək istəyirsiniz?")) return;
    setSaving(true);
    try {
      await apiFetch(`/api/v1/studio/page-tables/${table.id}/rows/${rowId}`, { method: "DELETE" });
      onNotify("Sətir silindi.");
      setEditRow(null);
      await loadRows();
      onMutated?.();
    } catch (err: any) {
      onNotify(`Silinmə xətası: ${err?.message || ""}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddRow = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const st = table.status_column_key ? String(addDraft[table.status_column_key] || "") : "";
      await apiFetch(`/api/v1/studio/page-tables/${table.id}/rows`, {
        method: "POST",
        body: JSON.stringify({ data: addDraft, status: st }),
      });
      onNotify("Yeni sətir əlavə edildi.");
      setAddOpen(false);
      setAddDraft({});
      await loadRows();
      onMutated?.();
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || ""}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCsv = () => {
    const hdr = table.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(",");
    const body = filtered
      .map((r) => table.columns.map((c) => `"${getCellText(r, c.key).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + hdr + "\n" + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `uyol_${table.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    trackAuditEvent({
      action: "EXPORT",
      source_service: "15-studio",
      entity_type: table.name,
      summary: `«${table.name}» cədvəli CSV olaraq endirildi (${filtered.length} sətir)`,
    });
    onNotify(`«${table.name}» CSV endirildi.`);
  };

  const activeFilterCount = Object.values(colFilters).filter((v) => v.trim() !== "").length + (search.trim() ? 1 : 0);

  return (
    <div className="space-y-4">
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[11px] bg-[#0F172A] text-[#38BDF8] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-bold text-[#1E1E1E]">{table.name}</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10.5px] font-bold">
                Özəl Cədvəl · {rows.length} sətir
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F2F2F7] text-[10.5px] font-semibold text-[#444444]">
                <Eye className="w-3 h-3" /> Sətirə klik → Detallar
              </span>
            </div>
            {table.description && <p className="text-[11.5px] text-[#555555] mt-0.5">{table.description}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setAddDraft({});
                setAddOpen(true);
              }}
              className="uyol-btn-primary px-3.5 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Yeni Sətir</span>
            </button>
          )}
          {onSwitchToOperations && (
            <button
              type="button"
              onClick={onSwitchToOperations}
              className="uyol-btn-secondary px-3 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Əməliyyatlara qayıt</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCsv}
            disabled={filtered.length === 0}
            className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" onClick={loadRows} className="uyol-btn-secondary p-2 cursor-pointer" title="Yenilə">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="uyol-card overflow-hidden">
        <div className="p-3.5 border-b border-[#ECECF2] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Bütün sütunlarda axtar..."
                className="uyol-input pl-8 pr-7 py-1.5 text-[12px] w-60"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#777777] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowColFilters((v) => !v)}
              className={`px-3 py-1.5 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                showColFilters ? "bg-[#0F172A] text-[#38BDF8]" : "bg-[#F2F2F7] text-[#333333]"
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Sütun Filtrləri ({table.columns.length})</span>
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setColFilters({});
                }}
                className="px-2.5 py-1.5 rounded-[9px] bg-red-50 text-red-700 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Sıfırla
              </button>
            )}
          </div>
          <div className="text-[12px] text-[#555555]">
            Göstərilir: <b className="text-[#1E1E1E]">{filtered.length}</b> / {rows.length} sətir
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-[12.5px] text-[#555555]">Cədvəl yüklənir...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2]">
                <tr>
                  {table.columns.map((c) => (
                    <th key={c.key} className="px-4 py-2.5 font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className="inline-flex items-center gap-1 hover:text-[#DDF32C] cursor-pointer"
                      >
                        <span>{c.label}</span>
                        {sortCol?.key === c.key ? (
                          sortCol.dir === "asc" ? (
                            <ArrowUp className="w-3 h-3 text-[#DDF32C]" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-[#DDF32C]" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-40" />
                        )}
                      </button>
                    </th>
                  ))}
                  {canEdit && <th className="px-4 py-2.5 font-medium whitespace-nowrap text-right">Redaktə</th>}
                </tr>
                {showColFilters && (
                  <tr className="bg-[#F4F6FA] border-b border-[#DCE2EC]">
                    {table.columns.map((c) => {
                      const cm = colMetaMap[c.key];
                      const fv = colFilters[c.key] || "";
                      return (
                        <th key={`flt-${c.key}`} className="px-2.5 py-2 font-normal">
                          {cm?.useDropdown ? (
                            <select
                              value={fv}
                              onChange={(e) => setColFilters((p) => ({ ...p, [c.key]: e.target.value }))}
                              className="w-full min-w-[105px] rounded-[7px] border border-[#D5DBE6] bg-white px-2 py-1 text-[11px] text-[#1E1E1E]"
                            >
                              <option value="">Hamısı</option>
                              {cm.distinct.map((d) => (
                                <option key={d.value} value={`__eq__:${d.value}`}>
                                  {d.value} ({d.count})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              value={fv}
                              onChange={(e) => setColFilters((p) => ({ ...p, [c.key]: e.target.value }))}
                              placeholder="Filtr..."
                              className="w-full min-w-[95px] rounded-[7px] border border-[#D5DBE6] bg-white px-2 py-1 text-[11px] text-[#1E1E1E]"
                            />
                          )}
                        </th>
                      );
                    })}
                    {canEdit && <th className="px-2.5 py-2 text-right text-[10.5px] text-[#64748B]">—</th>}
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-[#ECECF2]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={table.columns.length + (canEdit ? 1 : 0)} className="px-4 py-10 text-center text-[#666666]">
                      Bu cədvəldə hələ məlumat yoxdur. «+ Yeni Sətir» və ya Excel idxalından istifadə edin.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr
                      key={row.id}
                      onClick={(e) => {
                        if ((e.target as HTMLElement)?.closest("button, a, input")) return;
                        setDetailsRow(row);
                      }}
                      className="hover:bg-[#F0F9FF]/60 cursor-pointer transition-colors"
                    >
                      {table.columns.map((c) => {
                        const txt = getCellText(row, c.key);
                        const isStatus =
                          c.key === table.status_column_key ||
                          c.key.includes("status") ||
                          c.type === "boolean";
                        return (
                          <td key={c.key} className="px-4 py-2.5 whitespace-nowrap">
                            {isStatus ? renderStatusBadge(txt) : txt || "—"}
                          </td>
                        );
                      })}
                      {canEdit && (
                        <td className="px-4 py-2.5 whitespace-nowrap text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditRow(row);
                              setEditDraft({ ...(row.data || {}) });
                            }}
                            className="px-2.5 py-1 rounded-[8px] bg-[#1E1E1E] hover:bg-[#333333] text-[#DDF32C] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Redaktə et</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Details Pop-up */}
      <RecordDetailsModal
        open={Boolean(detailsRow)}
        onClose={() => setDetailsRow(null)}
        title={detailsRow ? getCellText(detailsRow, table.columns[0]?.key || "") || table.name : table.name}
        subtitle={table.name}
        fields={
          detailsRow
            ? table.columns.map((c): DetailFieldItem => ({
                label: c.label,
                value: getCellText(detailsRow, c.key) || "—",
              }))
            : []
        }
        canEdit={canEdit}
        onOpenEdit={() => {
          if (!detailsRow) return;
          const r = detailsRow;
          setDetailsRow(null);
          setEditRow(r);
          setEditDraft({ ...(r.data || {}) });
        }}
      />

      {/* Edit Row Pop-up */}
      {editRow && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setEditRow(null)}
        >
          <div
            className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E4EC] w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[15px] font-bold">Sətri Redaktə Et — {table.name}</h4>
              <button type="button" onClick={() => setEditRow(null)} className="p-1 text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                {table.columns.map((c) => (
                  <div key={c.key}>
                    <label className="block text-[11px] font-semibold text-[#555555] mb-1">{c.label}</label>
                    {c.type === "select" && c.options && c.options.length > 0 ? (
                      <select
                        value={editDraft[c.key] ?? ""}
                        onChange={(e) => setEditDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2 bg-white"
                      >
                        <option value="">Seçin...</option>
                        {c.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={c.type === "number" ? "number" : c.type === "date" ? "date" : "text"}
                        step="any"
                        value={editDraft[c.key] ?? ""}
                        onChange={(e) => setEditDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-[#ECECF2] flex items-center justify-between gap-2">
                {canDelete ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleDeleteRow(editRow.id)}
                    className="px-3 py-2 rounded-[9px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Sil
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditRow(null)}
                    className="uyol-btn-secondary px-4 py-2 text-[12px] cursor-pointer"
                  >
                    Ləğv et
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="uyol-btn-primary px-4 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" /> {saving ? "Saxlanılır..." : "Yadda Saxla"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Row Pop-up */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setAddOpen(false)}
        >
          <div
            className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E4EC] w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[15px] font-bold">+ Yeni Sətir — {table.name}</h4>
              <button type="button" onClick={() => setAddOpen(false)} className="p-1 text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddRow} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                {table.columns.map((c) => (
                  <div key={c.key}>
                    <label className="block text-[11px] font-semibold text-[#555555] mb-1">
                      {c.label} {c.required ? "*" : ""}
                    </label>
                    {c.type === "select" && c.options && c.options.length > 0 ? (
                      <select
                        required={c.required}
                        value={addDraft[c.key] ?? ""}
                        onChange={(e) => setAddDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2 bg-white"
                      >
                        <option value="">Seçin...</option>
                        {c.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={c.type === "number" ? "number" : c.type === "date" ? "date" : "text"}
                        step="any"
                        required={c.required}
                        value={addDraft[c.key] ?? ""}
                        onChange={(e) => setAddDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-[#ECECF2] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="uyol-btn-secondary px-4 py-2 text-[12px] cursor-pointer"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="uyol-btn-primary px-4 py-2 text-[12px] font-bold cursor-pointer"
                >
                  {saving ? "Saxlanılır..." : "Əlavə Et"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useRef, useState } from "react";
import {
  ArrowRight,
  Blocks,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Table2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiFetch, apiFetchBlob, trackAuditEvent } from "@/lib/api";
import { READ_ONLY_TABLES } from "./ReadOnlyTablesWorkspace";
import type { CustomStudioTableSummary } from "./OperationsTaskBoard";

interface NewColDraft {
  label: string;
  type: "text" | "number" | "date" | "select" | "boolean";
  optionsText: string;
  required: boolean;
}

export function OperationsTablesAndExcelTab({
  pageKey,
  moduleId,
  systemTableIds,
  customTables,
  canCreateCustomTable = true,
  canImportExcel = true,
  canDeleteCustomTable = true,
  canOpenStudio = false,
  onOpenStudio,
  onOpenTable,
  onReloadCustomTables,
  onNotify,
}: {
  pageKey: string;
  moduleId?: string;
  systemTableIds: string[];
  customTables: CustomStudioTableSummary[];
  canCreateCustomTable?: boolean;
  canImportExcel?: boolean;
  canDeleteCustomTable?: boolean;
  canOpenStudio?: boolean;
  onOpenStudio?: () => void;
  onOpenTable: (tableId: string) => void;
  onReloadCustomTables: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}) {
  const sysTables = systemTableIds
    .map((id) => READ_ONLY_TABLES.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  // Create New Table Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<"scratch" | "excel">("excel");
  const [newTableName, setNewTableName] = useState("");
  const [newTableDesc, setNewTableDesc] = useState("");
  const [colsDraft, setColsDraft] = useState<NewColDraft[]>([
    { label: "Ad / Başlıq", type: "text", optionsText: "", required: true },
    { label: "Məbləğ (AZN)", type: "number", optionsText: "", required: false },
    { label: "Tarix", type: "date", optionsText: "", required: false },
    { label: "Status", type: "select", optionsText: "Gözləyir, İcradadır, Tamamlandı", required: false },
  ]);

  // Excel preview state (for Create New Table from Excel)
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [excelPreview, setExcelPreview] = useState<{
    filename: string;
    suggested_table_name: string;
    columns: Array<{ key: string; label: string; type: string; options?: string[] }>;
    total_rows: number;
    sample_rows: any[];
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const createFileRef = useRef<HTMLInputElement>(null);

  // Append Excel to Existing Custom Table Modal state
  const [appendTarget, setAppendTarget] = useState<CustomStudioTableSummary | null>(null);
  const [appendFile, setAppendFile] = useState<File | null>(null);
  const [appendPreview, setAppendPreview] = useState<{
    columns: Array<{ key: string; label: string }>;
    total_rows: number;
    sample_rows: any[];
  } | null>(null);
  const [colMapping, setColMapping] = useState<Record<string, string>>({});
  const appendFileRef = useRef<HTMLInputElement>(null);

  // Add Manual Row Modal state (for custom tables)
  const [addRowTarget, setAddRowTarget] = useState<CustomStudioTableSummary | null>(null);
  const [rowDraft, setRowDraft] = useState<Record<string, any>>({});

  const handlePreviewExcel = async (file: File, forAppendTarget?: CustomStudioTableSummary) => {
    setPreviewLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<any>("/api/v1/studio/page-tables/preview-excel", {
        method: "POST",
        body: fd,
      });
      if (forAppendTarget) {
        setAppendFile(file);
        setAppendPreview(res);
        // Auto-match source columns to target columns
        const autoMap: Record<string, string> = {};
        for (const srcCol of res.columns || []) {
          const exact = forAppendTarget.columns.find(
            (tc) =>
              tc.key.toLowerCase() === srcCol.key.toLowerCase() ||
              tc.label.trim().toLowerCase() === srcCol.label.trim().toLowerCase()
          );
          if (exact) autoMap[srcCol.key] = exact.key;
        }
        setColMapping(autoMap);
      } else {
        setExcelFile(file);
        setExcelPreview(res);
        if (!newTableName.trim()) {
          setNewTableName(res.suggested_table_name || "Excel Cədvəli");
        }
      }
    } catch (e: any) {
      onNotify(`Excel oxunma xətası: ${e?.message || "Fayl oxunmadı"}`);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCreateTableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (createMode === "excel") {
        if (!excelFile) {
          onNotify("Əvvəlcə .xlsx və ya .csv faylı seçin.");
          return;
        }
        const fd = new FormData();
        fd.append("file", excelFile);
        fd.append("page_key", pageKey);
        if (moduleId) fd.append("module_id", moduleId);
        fd.append("table_name", newTableName.trim() || excelPreview?.suggested_table_name || "Yeni Excel Cədvəli");
        fd.append("description", newTableDesc.trim());
        const res = await apiFetch<any>("/api/v1/studio/page-tables/import-excel", {
          method: "POST",
          body: fd,
        });
        onNotify(`«${res.table?.name}» cədvəli yaradıldı və ${res.inserted_rows || 0} sətir Excel-dən idxal edildi!`);
        setCreateOpen(false);
        setExcelFile(null);
        setExcelPreview(null);
        setNewTableName("");
        setNewTableDesc("");
        await onReloadCustomTables();
        if (res.table?.id) onOpenTable(`custom:${res.table.id}`);
      } else {
        if (!newTableName.trim()) {
          onNotify("Cədvəl adını daxil edin.");
          return;
        }
        const validCols = colsDraft
          .filter((c) => c.label.trim())
          .map((c) => ({
            label: c.label.trim(),
            type: c.type,
            required: c.required,
            options:
              c.type === "select"
                ? c.optionsText
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                : [],
          }));
        if (validCols.length === 0) {
          onNotify("Ən azı 1 sütun əlavə edin.");
          return;
        }
        const res = await apiFetch<any>("/api/v1/studio/page-tables", {
          method: "POST",
          body: JSON.stringify({
            name: newTableName.trim(),
            description: newTableDesc.trim(),
            page_key: pageKey,
            module_id: moduleId || null,
            columns: validCols,
          }),
        });
        onNotify(`«${res.table?.name}» yeni cədvəli yaradıldı!`);
        setCreateOpen(false);
        setNewTableName("");
        setNewTableDesc("");
        await onReloadCustomTables();
        if (res.table?.id) onOpenTable(`custom:${res.table.id}`);
      }
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "Cədvəl yaradıla bilmədi"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAppendExcelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appendTarget || !appendFile) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("file", appendFile);
      fd.append("target_table_id", appendTarget.id);
      fd.append("column_mapping_json", JSON.stringify(colMapping));
      const res = await apiFetch<any>("/api/v1/studio/page-tables/import-excel", {
        method: "POST",
        body: fd,
      });
      onNotify(`«${appendTarget.name}» cədvəlinə ${res.inserted_rows || 0} yeni sətir əlavə edildi!`);
      setAppendTarget(null);
      setAppendFile(null);
      setAppendPreview(null);
      await onReloadCustomTables();
    } catch (err: any) {
      onNotify(`İdxal xətası: ${err?.message || "Yüklənmədi"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddManualRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addRowTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/v1/studio/page-tables/${addRowTarget.id}/rows`, {
        method: "POST",
        body: JSON.stringify({
          data: rowDraft,
          status: addRowTarget.status_column_key ? String(rowDraft[addRowTarget.status_column_key] || "") : "",
        }),
      });
      onNotify(`«${addRowTarget.name}» cədvəlinə yeni sətir əlavə edildi.`);
      setAddRowTarget(null);
      setRowDraft({});
      await onReloadCustomTables();
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "Sətir əlavə edilmədi"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustomTable = async (ct: CustomStudioTableSummary) => {
    if (!window.confirm(`«${ct.name}» cədvəlini və bütün sətirlərini silmək istəyirsiniz?`)) return;
    try {
      await apiFetch(`/api/v1/studio/page-tables/${ct.id}`, { method: "DELETE" });
      onNotify(`«${ct.name}» cədvəli silindi.`);
      await onReloadCustomTables();
    } catch (err: any) {
      onNotify(`Silinmə xətası: ${err?.message || "Silinmədi"}`);
    }
  };

  const handleDownloadTemplate = async (title: string, columns: Array<{ key: string; label: string }>) => {
    try {
      const blob = await apiFetchBlob("/api/v1/studio/export/xlsx", {
        method: "POST",
        body: JSON.stringify({
          title: `${title} — Excel Şablonu`,
          filename: `shablon_${title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.xlsx`,
          sheets: [{ name: title.slice(0, 26), columns, rows: [] }],
        }),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `shablon_${title.slice(0, 24)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      trackAuditEvent({
        action: "EXPORT",
        source_service: "15-studio",
        entity_type: title,
        summary: `«${title}» üçün Excel şablonu endirildi`,
      });
      onNotify(`«${title}» üçün Excel şablonu endirildi.`);
    } catch (e: any) {
      onNotify(`Şablon endirilə bilmədi: ${e?.message || ""}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[11px] bg-[#0F172A] text-[#38BDF8] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-[#1E1E1E]">Cədvəllər Siyahısı &amp; Excel İdxal Mərkəzi</h3>
            <p className="text-[11.5px] text-[#555555]">
              Mövcud cədvəllərə keçin, sıfırdan və ya Excel (.xlsx / .csv) faylı yükləyərək yeni cədvəl yaradın, yaxud mövcud cədvələ kütləvi məlumat əlavə edin.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreateCustomTable && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCreateMode("excel");
                  setCreateOpen(true);
                }}
                className="uyol-btn-primary px-3.5 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Excel-dən Yeni Cədvəl Yarat</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMode("scratch");
                  setCreateOpen(true);
                }}
                className="px-3.5 py-2 rounded-[10px] bg-[#1E1E1E] hover:bg-[#333333] text-[#DDF32C] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sıfırdan Cədvəl Yarat</span>
              </button>
            </>
          )}
          {canOpenStudio && onOpenStudio && (
            <button
              type="button"
              onClick={onOpenStudio}
              className="uyol-btn-secondary px-3 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Blocks className="w-3.5 h-3.5" />
              <span>Modul Studiyası</span>
            </button>
          )}
        </div>
      </div>

      {/* System Tables on this Page */}
      {sysTables.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-[12.5px] font-bold text-[#1E1E1E] flex items-center gap-1.5 px-1">
            <Database className="w-4 h-4 text-[#0284C7]" />
            <span>Sistem Cədvəlləri ({sysTables.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {sysTables.map((tb) => (
              <div key={tb.id} className="uyol-card p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-bold text-[#1E1E1E]">{tb.label}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#0369A1] text-[10px] font-bold">
                      {tb.columns.length} sütun
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {tb.columns.slice(0, 5).map((c) => (
                      <span key={c.key} className="px-1.5 py-0.5 rounded bg-[#F2F2F7] text-[#475569] text-[10px]">
                        {c.label}
                      </span>
                    ))}
                    {tb.columns.length > 5 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#F2F2F7] text-[#475569] text-[10px]">
                        +{tb.columns.length - 5}
                      </span>
                    )}
                  </div>
                </div>
                <div className="pt-2.5 border-t border-[#ECECF2] flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenTable(tb.id)}
                    className="flex-1 px-3 py-1.5 rounded-[9px] bg-[#0F172A] hover:bg-[#1E293B] text-[#38BDF8] text-[11.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Cədvəli Aç</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate(tb.label, tb.columns)}
                    className="uyol-btn-secondary px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Excel şablonunu endir"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Şablon</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Custom User-Created Tables on this Page */}
      <div className="space-y-2.5">
        <div className="text-[12.5px] font-bold text-[#1E1E1E] flex items-center gap-1.5 px-1">
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          <span>Özəl &amp; Excel-dən Yaradılmış Cədvəllər ({customTables.length})</span>
        </div>

        {customTables.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-7 text-center space-y-2">
            <div className="text-[13.5px] font-bold text-[#0F172A]">
              Bu səhifədə hələ özəl cədvəl yaradılmayıb
            </div>
            <p className="text-[12px] text-[#64748B] max-w-lg mx-auto">
              Yuxarıdakı «Excel-dən Yeni Cədvəl Yarat» və ya «Sıfırdan Cədvəl Yarat» düyməsi ilə saniyələr içində yeni verilənlər bazası cədvəli əlavə edə bilərsiniz.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {customTables.map((ct) => (
              <div key={ct.id} className="uyol-card p-4 flex flex-col justify-between gap-3 border-emerald-200/70">
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[13.5px] font-bold text-[#1E1E1E]">{ct.name}</span>
                      {ct.description && (
                        <p className="text-[11px] text-[#555555] mt-0.5 line-clamp-2">{ct.description}</p>
                      )}
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold shrink-0">
                      {ct.row_count ?? 0} sətir
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {ct.columns.slice(0, 5).map((c) => (
                      <span key={c.key} className="px-1.5 py-0.5 rounded bg-[#F2F2F7] text-[#334155] text-[10px]">
                        {c.label}
                      </span>
                    ))}
                    {ct.columns.length > 5 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#F2F2F7] text-[#334155] text-[10px]">
                        +{ct.columns.length - 5}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#ECECF2] flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenTable(`custom:${ct.id}`)}
                    className="px-3 py-1.5 rounded-[9px] bg-[#0F172A] hover:bg-[#1E293B] text-[#38BDF8] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Aç</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddRowTarget(ct);
                      setRowDraft({});
                    }}
                    className="uyol-btn-primary px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Sətir</span>
                  </button>
                  {canImportExcel && (
                    <button
                      type="button"
                      onClick={() => {
                        setAppendTarget(ct);
                        setAppendFile(null);
                        setAppendPreview(null);
                      }}
                      className="uyol-btn-secondary px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Excel</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadTemplate(
                        ct.name,
                        ct.columns.map((c) => ({ key: c.key, label: c.label }))
                      )
                    }
                    className="uyol-btn-secondary p-1.5 cursor-pointer"
                    title="Excel şablonunu endir"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  {canDeleteCustomTable && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomTable(ct)}
                      className="ml-auto p-1.5 rounded-[8px] text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Cədvəli sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MODAL 1: CREATE NEW TABLE (FROM SCRATCH OR EXCEL) */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E4EC] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div>
                <h4 className="text-[15px] font-bold">Yeni Cədvəl Yarat</h4>
                <p className="text-[11.5px] text-neutral-300">
                  Excel (.xlsx / .csv) faylından avtomatik və ya sıfırdan sütunlarla yeni cədvəl yaradın
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-white hover:text-[#DDF32C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTableSubmit} className="p-5 overflow-y-auto space-y-4">
              {/* Mode Switch */}
              <div className="grid grid-cols-2 gap-2 bg-[#F2F2F7] p-1 rounded-[11px]">
                <button
                  type="button"
                  onClick={() => setCreateMode("excel")}
                  className={`py-2 px-3 rounded-[9px] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    createMode === "excel" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Excel / CSV Yükləyərək Yarat</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateMode("scratch")}
                  className={`py-2 px-3 rounded-[9px] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    createMode === "scratch" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
                  }`}
                >
                  <Plus className="w-4 h-4" />
                  <span>Sıfırdan Sütunlarla Yarat</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#444444] mb-1">Cədvəl Adı *</label>
                  <input
                    value={newTableName}
                    onChange={(e) => setNewTableName(e.target.value)}
                    placeholder="Məs: Təchizatçı Qiymət Cədvəli"
                    className="uyol-input w-full px-3 py-2 text-[12.5px]"
                    required={createMode === "scratch"}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#444444] mb-1">Qısa Təsvir</label>
                  <input
                    value={newTableDesc}
                    onChange={(e) => setNewTableDesc(e.target.value)}
                    placeholder="Bu cədvəl nə üçündür?"
                    className="uyol-input w-full px-3 py-2 text-[12.5px]"
                  />
                </div>
              </div>

              {createMode === "excel" ? (
                <div className="space-y-3">
                  <div
                    onClick={() => createFileRef.current?.click()}
                    className="rounded-[12px] border-2 border-dashed border-[#0284C7]/50 bg-[#F0F9FF]/60 hover:bg-[#E0F2FE]/60 p-6 text-center cursor-pointer transition-colors"
                  >
                    <input
                      ref={createFileRef}
                      type="file"
                      accept=".xlsx,.xlsm,.csv,.tsv"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePreviewExcel(f);
                      }}
                    />
                    {previewLoading ? (
                      <div className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#0369A1]">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Excel faylı oxunur və sütunlar analiz edilir...</span>
                      </div>
                    ) : excelFile ? (
                      <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{excelFile.name}</span>
                        </div>
                        <div className="text-[11.5px] text-[#475569]">
                          Başqa fayl seçmək üçün yenidən klikləyin
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Upload className="w-7 h-7 text-[#0284C7] mx-auto" />
                        <div className="text-[13px] font-bold text-[#0F172A]">
                          Excel (.xlsx) və ya CSV faylını seçin
                        </div>
                        <div className="text-[11.5px] text-[#64748B]">
                          İlk sətir sütun başlıqları kimi götürüləcək, məlumat tipləri avtomatik aşkarlanacaq
                        </div>
                      </div>
                    )}
                  </div>

                  {excelPreview && (
                    <div className="rounded-[12px] border border-[#E2E4EC] bg-white p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-bold text-[#1E1E1E]">
                          Canlı Önizləmə: {excelPreview.columns.length} sütun · {excelPreview.total_rows} sətir
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-bold">
                          İdxala hazırdır
                        </span>
                      </div>
                      <div className="overflow-x-auto max-h-48 border border-[#ECECF2] rounded-[8px]">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead className="bg-[#1E1E1E] text-[#DDF32C]">
                            <tr>
                              {excelPreview.columns.map((c) => (
                                <th key={c.key} className="px-2.5 py-1.5 whitespace-nowrap">
                                  {c.label}{" "}
                                  <span className="text-[9.5px] opacity-75">({c.type})</span>
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ECECF2]">
                            {excelPreview.sample_rows.slice(0, 5).map((r, i) => (
                              <tr key={i}>
                                {excelPreview.columns.map((c) => (
                                  <td key={c.key} className="px-2.5 py-1 whitespace-nowrap">
                                    {String(r[c.key] ?? "—")}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-bold text-[#1E1E1E]">Sütunlar ({colsDraft.length})</span>
                    <button
                      type="button"
                      onClick={() =>
                        setColsDraft((p) => [
                          ...p,
                          { label: "", type: "text", optionsText: "", required: false },
                        ])
                      }
                      className="uyol-btn-secondary px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Sütun əlavə et
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {colsDraft.map((col, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center bg-[#F6F7FB] p-2 rounded-[10px] border border-[#E6E8F0]"
                      >
                        <input
                          value={col.label}
                          onChange={(e) =>
                            setColsDraft((p) =>
                              p.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                            )
                          }
                          placeholder="Sütun adı"
                          className="uyol-input col-span-5 px-2.5 py-1.5 text-[12px] bg-white"
                        />
                        <select
                          value={col.type}
                          onChange={(e) =>
                            setColsDraft((p) =>
                              p.map((x, i) => (i === idx ? { ...x, type: e.target.value as any } : x))
                            )
                          }
                          className="uyol-input col-span-3 px-2 py-1.5 text-[11.5px] bg-white"
                        >
                          <option value="text">Mətn</option>
                          <option value="number">Rəqəm</option>
                          <option value="date">Tarix</option>
                          <option value="select">Seçim</option>
                          <option value="boolean">Bəli/Xeyr</option>
                        </select>
                        <input
                          value={col.optionsText}
                          disabled={col.type !== "select"}
                          onChange={(e) =>
                            setColsDraft((p) =>
                              p.map((x, i) => (i === idx ? { ...x, optionsText: e.target.value } : x))
                            )
                          }
                          placeholder={col.type === "select" ? "A, B, C" : "—"}
                          className="uyol-input col-span-3 px-2 py-1.5 text-[11px] bg-white disabled:opacity-45"
                        />
                        <button
                          type="button"
                          onClick={() => setColsDraft((p) => p.filter((_, i) => i !== idx))}
                          className="col-span-1 p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer flex justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[#ECECF2] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="uyol-btn-secondary px-4 py-2 text-[12px] font-semibold cursor-pointer"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={saving || (createMode === "excel" && !excelFile)}
                  className="uyol-btn-primary px-5 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>{createMode === "excel" ? "Excel-dən Cədvəli Yarat & Yüklə" : "Cədvəli Yarat"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: APPEND EXCEL TO EXISTING CUSTOM TABLE */}
      {appendTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setAppendTarget(null)}
        >
          <div
            className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E4EC] w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#0F172A] text-white flex items-center justify-between">
              <div>
                <h4 className="text-[15px] font-bold">Excel-dən Məlumat İdxalı — {appendTarget.name}</h4>
                <p className="text-[11.5px] text-slate-300">Sətirlər mövcud cədvələ əlavə olunacaq</p>
              </div>
              <button
                type="button"
                onClick={() => setAppendTarget(null)}
                className="p-1 text-white hover:text-[#38BDF8] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAppendExcelSubmit} className="p-5 overflow-y-auto space-y-4">
              <div
                onClick={() => appendFileRef.current?.click()}
                className="rounded-[12px] border-2 border-dashed border-[#0284C7]/50 bg-[#F0F9FF]/60 p-5 text-center cursor-pointer"
              >
                <input
                  ref={appendFileRef}
                  type="file"
                  accept=".xlsx,.xlsm,.csv,.tsv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePreviewExcel(f, appendTarget);
                  }}
                />
                {appendFile ? (
                  <div className="text-[12.5px] font-bold text-emerald-700">✓ {appendFile.name}</div>
                ) : (
                  <div className="text-[12.5px] font-semibold text-[#0F172A]">
                    Excel (.xlsx) və ya CSV faylı seçmək üçün klikləyin
                  </div>
                )}
              </div>

              {appendPreview && (
                <div className="space-y-2.5">
                  <div className="text-[12px] font-bold text-[#1E1E1E]">
                    Sütun Uyğunlaşdırması ({appendPreview.total_rows} sətir tapıldı)
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {appendPreview.columns.map((sc) => (
                      <div key={sc.key} className="grid grid-cols-2 gap-2 items-center text-[12px]">
                        <span className="px-2.5 py-1.5 rounded bg-[#F2F2F7] font-medium truncate">
                          Excel: {sc.label}
                        </span>
                        <select
                          value={colMapping[sc.key] || ""}
                          onChange={(e) => setColMapping((p) => ({ ...p, [sc.key]: e.target.value }))}
                          className="uyol-input px-2.5 py-1.5 text-[12px] bg-white"
                        >
                          <option value="">— Keç (idxal etmə) —</option>
                          {appendTarget.columns.map((tc) => (
                            <option key={tc.key} value={tc.key}>
                              {tc.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[#ECECF2] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAppendTarget(null)}
                  className="uyol-btn-secondary px-4 py-2 text-[12px] cursor-pointer"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={saving || !appendFile}
                  className="uyol-btn-primary px-4 py-2 text-[12px] font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Yüklənir..." : "Sətirləri İdxal Et"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD MANUAL ROW TO CUSTOM TABLE */}
      {addRowTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setAddRowTarget(null)}
        >
          <div
            className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E4EC] w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[15px] font-bold">+ Yeni Məlumat Əlavə Et — {addRowTarget.name}</h4>
              <button
                type="button"
                onClick={() => setAddRowTarget(null)}
                className="p-1 text-white hover:text-[#DDF32C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddManualRow} className="p-5 overflow-y-auto space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                {addRowTarget.columns.map((c) => (
                  <div key={c.key}>
                    <label className="block text-[11px] font-semibold text-[#555555] mb-1">
                      {c.label} {c.required ? "*" : ""}
                    </label>
                    {c.type === "select" && c.options && c.options.length > 0 ? (
                      <select
                        value={rowDraft[c.key] ?? ""}
                        onChange={(e) => setRowDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        required={c.required}
                        className="uyol-input w-full px-3 py-2 bg-white"
                      >
                        <option value="">Seçin...</option>
                        {c.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : c.type === "boolean" ? (
                      <select
                        value={rowDraft[c.key] ?? ""}
                        onChange={(e) => setRowDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2 bg-white"
                      >
                        <option value="">Seçin...</option>
                        <option value="Bəli">Bəli</option>
                        <option value="Xeyr">Xeyr</option>
                      </select>
                    ) : (
                      <input
                        type={c.type === "number" ? "number" : c.type === "date" ? "date" : "text"}
                        step="any"
                        required={c.required}
                        value={rowDraft[c.key] ?? ""}
                        onChange={(e) => setRowDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="pt-3 border-t border-[#ECECF2] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddRowTarget(null)}
                  className="uyol-btn-secondary px-4 py-2 text-[12px] cursor-pointer"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="uyol-btn-primary px-4 py-2 text-[12px] font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Saxlanılır..." : "Yadda Saxla"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

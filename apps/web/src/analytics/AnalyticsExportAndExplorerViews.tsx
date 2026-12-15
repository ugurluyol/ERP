"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookmarkPlus,
  Check,
  CheckSquare,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Search,
  Square,
  Trash2,
} from "lucide-react";
import { ANALYTICS_API_BASE, apiFetch } from "@/lib/api";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";

// ============================================================================
// SCREEN 2: SELECTIVE EXCEL & PDF EXPORT STUDIO
// User picks exact datasets + exact columns + format (Excel or PDF)
// ============================================================================
export function AnalyticsExportStudioView({ onNotify }: { onNotify: (msg: string) => void }) {
  const histSchema = useDynamicColumns("analytics", "analytics_export_history");
  const [snapshot, setSnapshot] = useState<any>(null);
  const [presets, setPresets] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [reportTitle, setReportTitle] = useState("U YOL · Fərdi Analitik Hesabat");
  const [exportFormat, setExportFormat] = useState<"xlsx" | "pdf">("xlsx");
  const [serviceFilter, setServiceFilter] = useState<string>("all");
  const [presetName, setPresetName] = useState("");
  const [exporting, setExporting] = useState(false);

  // Map: dataset_key -> selected column keys (only present if dataset is checked)
  const [selectedMap, setSelectedMap] = useState<Record<string, string[]>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [snap, pr, hi] = await Promise.all([
        apiFetch<any>("/api/v1/analytics/snapshot"),
        apiFetch<any>("/api/v1/analytics/export-presets"),
        apiFetch<any>("/api/v1/analytics/export-history"),
      ]);
      setSnapshot(snap);
      setPresets(pr.presets || []);
      setHistory(hi.history || []);

      // Initialize default pre-selection if nothing selected yet
      setSelectedMap((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const init: Record<string, string[]> = {};
        for (const ds of (snap.export_catalog || []).slice(0, 4)) {
          init[ds.dataset_key] = ds.columns.map((c: any) => c.key);
        }
        return init;
      });
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const catalog: any[] = snapshot?.export_catalog || [];
  const datasetsData: Record<string, any[]> = snapshot?.datasets || {};

  const toggleDataset = (ds: any) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[ds.dataset_key]) {
        delete next[ds.dataset_key];
      } else {
        next[ds.dataset_key] = ds.columns.map((c: any) => c.key);
      }
      return next;
    });
  };

  const toggleColumn = (dsKey: string, colKey: string) => {
    setSelectedMap((prev) => {
      const cur = prev[dsKey] || [];
      const exists = cur.includes(colKey);
      const updated = exists ? cur.filter((k) => k !== colKey) : [...cur, colKey];
      if (updated.length === 0) {
        const copy = { ...prev };
        delete copy[dsKey];
        return copy;
      }
      return { ...prev, [dsKey]: updated };
    });
  };

  const selectAllVisible = () => {
    const next = { ...selectedMap };
    for (const ds of catalog) {
      if (serviceFilter === "all" || ds.service === serviceFilter) {
        next[ds.dataset_key] = ds.columns.map((c: any) => c.key);
      }
    }
    setSelectedMap(next);
  };

  const clearAll = () => setSelectedMap({});

  const applyPreset = (preset: any) => {
    const map: Record<string, string[]> = {};
    for (const sel of preset.selections || []) {
      const meta = catalog.find((d) => d.dataset_key === sel.dataset_key);
      if (meta) {
        map[sel.dataset_key] = sel.columns?.length ? sel.columns : meta.columns.map((c: any) => c.key);
      }
    }
    setSelectedMap(map);
    setReportTitle(preset.report_title || preset.name);
    setExportFormat(preset.default_format === "pdf" ? "pdf" : "xlsx");
    onNotify(`İxrac şablonu yükləndi: «${preset.name}»`);
  };

  const selectedCount = Object.keys(selectedMap).length;
  const totalSelectedRows = useMemo(() => {
    return Object.keys(selectedMap).reduce((sum, key) => sum + (datasetsData[key]?.length || 0), 0);
  }, [selectedMap, datasetsData]);

  const handleExport = async (fmtOverride?: "xlsx" | "pdf") => {
    const fmt = fmtOverride || exportFormat;
    const selections = Object.entries(selectedMap).map(([dataset_key, columns]) => ({
      dataset_key,
      columns,
    }));
    if (selections.length === 0) {
      onNotify("İxrac etmək üçün ən azı bir data bölməsi seçin.");
      return;
    }
    setExporting(true);
    try {
      const resp = await fetch(`${ANALYTICS_API_BASE}/api/v1/analytics/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_title: reportTitle.trim() || "U YOL Analitik Hesabat",
          export_format: fmt,
          selections,
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        throw new Error(errText || `HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const cd = resp.headers.get("content-disposition") || "";
      const m = cd.match(/filename="([^"]+)"/);
      const fname = m?.[1] || `uyol_statistika.${fmt}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fname;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`Seçilmiş ${selections.length} bölmə ${fmt.toUpperCase()} faylı kimi uğurla endirildi!`);
      await load();
    } catch (e: any) {
      onNotify(`İxrac xətası: ${e?.message}`);
    } finally {
      setExporting(false);
    }
  };

  const handleSavePreset = async () => {
    const selections = Object.entries(selectedMap).map(([dataset_key, columns]) => ({
      dataset_key,
      columns,
    }));
    if (!presetName.trim() || selections.length === 0) {
      onNotify("Şablon adı daxil edin və ən azı 1 data bölməsi seçin.");
      return;
    }
    await apiFetch("/api/v1/analytics/export-presets", {
      method: "POST",
      body: JSON.stringify({
        name: presetName.trim(),
        report_title: reportTitle.trim() || presetName.trim(),
        default_format: exportFormat,
        selections,
      }),
    });
    setPresetName("");
    await load();
    onNotify("Seçiminiz yeni ixrac şablonu kimi yadda saxlanıldı.");
  };

  const deletePreset = async (id: string) => {
    await apiFetch(`/api/v1/analytics/export-presets/${id}`, { method: "DELETE" });
    await load();
    onNotify("İxrac şablonu silindi.");
  };

  if (loading && !snapshot) {
    return <div className="uyol-card p-10 text-center text-[13px]">İxrac studiyası yüklənir...</div>;
  }

  const services = [
    { id: "all", label: "Bütün Servislər" },
    { id: "overview", label: "Ümumi KPI" },
    { id: "logistics", label: "Lojistika" },
    { id: "finance", label: "Maliyyə" },
    { id: "crm", label: "CRM" },
    { id: "hr", label: "HR" },
    { id: "legal", label: "Hüquq & Gömrük" },
    { id: "tasks", label: "Tapşırıqlar" },
  ];

  return (
    <div className="space-y-4">
      {/* Ready-made & Saved Export Presets */}
      <div className="uyol-card p-4 space-y-2.5">
        <div className="text-[12.5px] font-semibold text-[#1E1E1E]">Hazır İxrac Şablonları (1 kliklə seç)</div>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <div
              key={p.id}
              className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1.5 rounded-[9px] bg-[#F2F2F7] border border-[#E2E2EA] text-[11.5px]"
            >
              <button onClick={() => applyPreset(p)} className="font-medium text-[#1E1E1E] hover:underline cursor-pointer">
                {p.name} ({p.selections?.length || 0} bölmə · {String(p.default_format).toUpperCase()})
              </button>
              <button
                onClick={() => deletePreset(p.id)}
                className="p-0.5 text-[#777777] hover:text-red-600 cursor-pointer"
                title="Şablonu sil"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Report Title + Format + Action Buttons */}
      <div className="uyol-card p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5">
            <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">Hesabat Başlığı</label>
            <input
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              className="uyol-input w-full px-3.5 py-2 text-[13px]"
              placeholder="Məs: U YOL · Aylıq İdarəetmə Hesabatı"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">Fayl Formatı</label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setExportFormat("xlsx")}
                className={`py-2 px-3 rounded-[9px] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  exportFormat === "xlsx" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" /> Excel (.xlsx)
              </button>
              <button
                onClick={() => setExportFormat("pdf")}
                className={`py-2 px-3 rounded-[9px] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  exportFormat === "pdf" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                }`}
              >
                <FileText className="w-4 h-4" /> PDF (.pdf)
              </button>
            </div>
          </div>
          <div className="lg:col-span-4 flex items-center gap-2">
            <button
              onClick={() => handleExport("xlsx")}
              disabled={exporting || selectedCount === 0}
              className="uyol-btn-primary flex-1 py-2.5 px-3 text-[12.5px] inline-flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel Endir ({selectedCount})
            </button>
            <button
              onClick={() => handleExport("pdf")}
              disabled={exporting || selectedCount === 0}
              className="bg-[#1E1E1E] text-[#F2F2F2] hover:bg-[#333333] flex-1 py-2.5 px-3 rounded-[10px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              <FileText className="w-4 h-4 text-[#DDF32C]" />
              PDF Endir ({selectedCount})
            </button>
          </div>
        </div>

        {/* Save current selection as Preset */}
        <div className="pt-3 border-t border-[#ECECF2] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[12px] text-[#3A3A3A]">
            Seçilib: <b>{selectedCount} bölmə</b> · Cəmi <b>{totalSelectedRows} sətir</b> ixrac olunacaq
          </div>
          <div className="flex items-center gap-2">
            <input
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Bu seçimi şablon kimi saxla..."
              className="uyol-input px-3 py-1.5 text-[12px] w-60"
            />
            <button
              onClick={handleSavePreset}
              className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" /> Şablon Saxla
            </button>
          </div>
        </div>
      </div>

      {/* Dataset & Column Selector */}
      <div className="uyol-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {services.map((s) => (
              <button
                key={s.id}
                onClick={() => setServiceFilter(s.id)}
                className={`px-3 py-1 rounded-[8px] text-[11.5px] font-medium cursor-pointer ${
                  serviceFilter === s.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-[11.5px]">
            <button onClick={selectAllVisible} className="underline font-medium text-[#1E1E1E] cursor-pointer">
              Hamısını seç
            </button>
            <span>·</span>
            <button onClick={clearAll} className="underline text-[#555555] cursor-pointer">
              Seçimi təmizlə
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {catalog
            .filter((d) => serviceFilter === "all" || d.service === serviceFilter)
            .map((ds) => {
              const selectedCols = selectedMap[ds.dataset_key];
              const isChecked = Boolean(selectedCols);
              const rowCount = (datasetsData[ds.dataset_key] || []).length;
              return (
                <div
                  key={ds.dataset_key}
                  className={`rounded-[11px] border p-3.5 transition-colors ${
                    isChecked ? "bg-white border-[#1E1E1E]" : "bg-[#F8F8FB] border-[#E6E6E6]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={() => toggleDataset(ds)}
                      className="flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4.5 h-4.5 text-[#1E1E1E] shrink-0" />
                      ) : (
                        <Square className="w-4.5 h-4.5 text-[#888888] shrink-0" />
                      )}
                      <div>
                        <div className="text-[12.5px] font-semibold text-[#1E1E1E]">{ds.label}</div>
                        <div className="text-[10.5px] text-[#666666]">
                          {ds.service_label} · {rowCount} qeyd ·{" "}
                          {isChecked ? `${selectedCols.length}/${ds.columns.length} sütun seçilib` : "Seçilməyib"}
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Individual Column Picker */}
                  {isChecked && (
                    <div className="mt-3 pt-2.5 border-t border-[#ECECF2] flex flex-wrap gap-1.5">
                      {ds.columns.map((col: any) => {
                        const colActive = selectedCols.includes(col.key);
                        return (
                          <button
                            key={col.key}
                            onClick={() => toggleColumn(ds.dataset_key, col.key)}
                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                              colActive
                                ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                                : "bg-[#EFEFF5] text-[#666666] line-through"
                            }`}
                          >
                            {colActive && <Check className="w-2.5 h-2.5" />}
                            {col.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>

      {/* Export History */}
      <div className="uyol-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E6E6E6] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#1E1E1E]" />
            <h3 className="text-[13.5px] font-semibold text-[#1E1E1E]">Son İxrac Tarixçəsi ({history.length})</h3>
          </div>
          <SchemaManageButton schema={histSchema} tableTitle="İxrac Tarixçəsi" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2]">
              <tr>
                <th className="px-4 py-2.5">Hesabat Başlığı</th>
                <th className="px-4 py-2.5">Format</th>
                <th className="px-4 py-2.5">Seçilmiş Bölmələr</th>
                <th className="px-4 py-2.5 text-right">Sətir</th>
                <th className="px-4 py-2.5 text-right">Ölçü</th>
                <th className="px-4 py-2.5">Tarix</th>
                <SchemaThCells schema={histSchema} className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF2]">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[#666666]">
                    Hələ heç bir fərdi hesabat ixrac edilməyib.
                  </td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id} className="hover:bg-[#F7F7FB]">
                    <td className="px-4 py-2.5 font-medium text-[#1E1E1E]">{h.report_title}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold uppercase ${
                          h.export_format === "pdf" ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {h.export_format}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-[#555555]">
                      {(h.selected_datasets || []).join(", ")}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{h.total_rows_exported}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{(h.file_size_bytes / 1024).toFixed(1)} KB</td>
                    <td className="px-4 py-2.5 text-[11px] text-[#555555]">{String(h.created_at || "").slice(0, 16).replace("T", " ")}</td>
                    <SchemaTdCells schema={histSchema} rowId={h.id} className="px-4 py-2.5" />
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 3: UNIFIED CROSS-SERVICE DATA EXPLORER
// ============================================================================
export function AnalyticsDataExplorerView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [snapshot, setSnapshot] = useState<any>(null);
  const [activeKey, setActiveKey] = useState<string>("finance_trips");
  const [search, setSearch] = useState("");
  const expSchema = useDynamicColumns("analytics", `explorer_${activeKey}`);

  useEffect(() => {
    apiFetch<any>("/api/v1/analytics/snapshot").then(setSnapshot).catch(() => {});
  }, []);

  const catalog: any[] = snapshot?.export_catalog || [];
  const activeDs = catalog.find((d) => d.dataset_key === activeKey) || catalog[0];
  const rawRows: any[] = snapshot?.datasets?.[activeDs?.dataset_key || ""] || [];

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rawRows;
    return rawRows.filter((row) =>
      Object.values(row).some((v) => String(v ?? "").toLowerCase().includes(q))
    );
  }, [rawRows, search]);

  const exportThis = async (fmt: "xlsx" | "pdf") => {
    if (!activeDs) return;
    const resp = await fetch(`${ANALYTICS_API_BASE}/api/v1/analytics/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        report_title: activeDs.label,
        export_format: fmt,
        selections: [{ dataset_key: activeDs.dataset_key, columns: [] }],
      }),
    });
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeDs.dataset_key}.${fmt}`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`«${activeDs.label}» ${fmt.toUpperCase()} formatında endirildi.`);
  };

  if (!snapshot) {
    return <div className="uyol-card p-10 text-center text-[13px]">Bütün servislərin cədvəlləri yüklənir...</div>;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-3 uyol-card p-3 space-y-1 h-fit">
        <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#555555]">
          Bütün Data Cədvəlləri ({catalog.length})
        </div>
        {catalog.map((ds) => {
          const count = (snapshot.datasets?.[ds.dataset_key] || []).length;
          const isAct = activeDs?.dataset_key === ds.dataset_key;
          return (
            <button
              key={ds.dataset_key}
              onClick={() => {
                setActiveKey(ds.dataset_key);
                setSearch("");
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-[9px] text-[12px] text-left cursor-pointer ${
                isAct ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold" : "hover:bg-[#F2F2F7] text-[#222222]"
              }`}
            >
              <span className="truncate">{ds.label}</span>
              <span className={`text-[10.5px] px-1.5 py-0.5 rounded-full ${isAct ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#E8E8F0] text-[#444444]"}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="lg:col-span-9 uyol-card overflow-hidden">
        <div className="p-4 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[14.5px] font-semibold text-[#1E1E1E]">{activeDs?.label}</h3>
            <div className="text-[11px] text-[#555555]">
              Göstərilir: {filteredRows.length} / {rawRows.length} qeyd
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#777777] absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cədvəldə axtar..."
                className="uyol-input pl-8 pr-3 py-1.5 text-[12px] w-48"
              />
            </div>
            <button
              onClick={() => exportThis("xlsx")}
              className="uyol-btn-primary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <SchemaManageButton schema={expSchema} tableTitle={activeDs?.label || "Analitik Cədvəl"} />
            <button
              onClick={() => exportThis("pdf")}
              className="bg-[#1E1E1E] text-[#F2F2F2] px-3 py-1.5 rounded-[8px] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#DDF32C]" /> PDF
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2]">
              <tr>
                {(activeDs?.columns || []).map((c: any) => (
                  <th key={c.key} className="px-3.5 py-2.5 font-medium whitespace-nowrap">
                    {c.label}
                  </th>
                ))}
                <SchemaThCells schema={expSchema} className="px-3.5 py-2.5 font-medium whitespace-nowrap" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF2]">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={activeDs?.columns?.length || 1} className="px-4 py-8 text-center text-[#666666]">
                    Uyğun məlumat tapılmadı.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F7F7FB]">
                    {(activeDs?.columns || []).map((c: any) => (
                      <td key={c.key} className="px-3.5 py-2.5 whitespace-nowrap">
                        {typeof row[c.key] === "number"
                          ? row[c.key].toLocaleString("az-AZ", { maximumFractionDigits: 2 })
                          : String(row[c.key] ?? "-")}
                      </td>
                    ))}
                    <SchemaTdCells schema={expSchema} rowId={String(row.id || row.reference_code || row.shipment_code || row.declaration_number || row.task_code || idx)} className="px-3.5 py-2.5 whitespace-nowrap" />
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

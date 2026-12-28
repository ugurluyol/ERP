"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { READ_ONLY_TABLES, ReadOnlyTablesWorkspace } from "./ReadOnlyTablesWorkspace";
import {
  OperationsTaskBoard,
  type CustomStudioTableSummary,
  type StudioStatusOption,
} from "./OperationsTaskBoard";
import { OperationsStatsCharts } from "./OperationsStatsCharts";
import { OperationsTablesAndExcelTab } from "./OperationsTablesAndExcelTab";
import { OperationsExportCenter } from "./OperationsExportCenter";
import { OperationsDocumentsTab } from "./OperationsDocumentsTab";
import { CustomStudioTableView } from "./CustomStudioTableView";
import type { DrivePermissions } from "@/documents/DocumentsVaultView";

export type PageSectionMode = "operations" | "tables";
export type OperationsSubTab = "tasks" | "overview" | "tables_excel" | "export" | "documents";

export interface PageSplitContextValue {
  /** Whether the current component is mounted inside a 2-part split page */
  isSplitPage: boolean;
  /** Currently active section: "operations" (4-tab work hub) or "tables" (unified data table) */
  mode: PageSectionMode;
  /** Switch directly to the Tables section (optionally focusing a specific sub-table ID) */
  openTables: (tableId?: string) => void;
  /** Switch directly back to the Operations section */
  openOperations: (subTab?: OperationsSubTab) => void;
}

const PageSplitContext = createContext<PageSplitContextValue>({
  isSplitPage: false,
  mode: "operations",
  openTables: () => {},
  openOperations: () => {},
});

export function usePageSplitMode(): PageSplitContextValue {
  return useContext(PageSplitContext);
}

/**
 * Helper callout shown inside `Əməliyyat hissəsi` in place of moved `<table>` blocks
 * when the user wants a clear one-click jump to the `Cədvəl(lər) hissəsi`.
 */
export function SplitTableRedirectCard({
  title,
  description,
  count,
  tableId,
}: {
  title: string;
  description?: string;
  count?: number;
  tableId?: string;
}) {
  const split = usePageSplitMode();
  if (!split.isSplitPage || split.mode !== "operations") return null;

  return (
    <div className="rounded-[14px] border border-dashed border-[#0284C7]/40 bg-gradient-to-r from-[#F0F9FF] via-[#F8FAFC] to-[#FFFFFF] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-[11px] bg-[#0F172A] text-[#38BDF8] flex items-center justify-center shrink-0">
          <Table2 className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[13.5px] font-bold text-[#0F172A]">{title}</span>
            {typeof count === "number" && (
              <span className="px-2 py-0.5 rounded-full bg-[#0284C7]/12 text-[#0369A1] text-[11px] font-bold">
                {count} qeyd
              </span>
            )}
          </div>
          <p className="text-[12px] text-[#475569] mt-0.5">
            {description ||
              "Vahid cədvəl siyahısı, sütun filtrləri, detal/redaktə pop-up-ları və DB sütun idarəetməsi «Cədvəl(lər) hissəsi» bölməsində yerləşir."}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => split.openTables(tableId)}
        className="px-4 py-2 rounded-[10px] bg-[#0F172A] hover:bg-[#1E293B] text-[#38BDF8] text-[12px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
      >
        <Table2 className="w-3.5 h-3.5" />
        <span>Cədvələ keç</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export interface SplitRequestedView {
  mode: PageSectionMode;
  tableId?: string;
  tick: number;
}

export interface PageOperationsTablesSplitProps {
  /** Unique identifier of the host page (resets mode to operations when switching pages) */
  pageKey: string;
  /** Human-readable title of the host page (used as default folder name in the 5th "Sənədlər" tab) */
  pageLabel?: string;
  /** Optional default sub-tab inside Operations (defaults to "tasks" per Variant 2) */
  defaultOpsTab?: OperationsSubTab;
  /** Optional custom Studio Module ID (when rendered by DynamicCustomModulePage) */
  studioModuleId?: string;
  /** Optional workflow status options for custom studio modules */
  customStatusOptions?: StudioStatusOption[];
  /** Optional custom workbench rendered inside Tab 1 (Əməliyyatlar & İdarəetmə) */
  tasksContent?: React.ReactNode;
  /** When true, hides the default generic OperationsTaskBoard inside Tab 1 */
  hideDefaultTaskBoard?: boolean;
  /** Main Operations UI (forms, workbenches, Kanban, actions — rendered inside Tab 1: Əməliyyatlar & İdarəetmə) */
  operationsContent?: React.ReactNode;
  /** Optional service-specific pure statistics/KPIs rendered inside Tab 2: Statistika */
  statsContent?: React.ReactNode;
  /** Kept optional for backward compatibility — unified table now supersedes separate interactive views */
  interactiveTableRenderers?: Record<string, () => React.ReactNode>;
  /** Whether the user can access the Operations section (default true) */
  canViewOperations?: boolean;
  /** Ordered list of table IDs (from READ_ONLY_TABLES) belonging to this page */
  tableIds: string[];
  /** Permission predicate for each table ID */
  canViewTable: (tableId: string) => boolean;
  /** Optional external navigation request */
  requestedView?: SplitRequestedView | null;
  /** Passed to ReadOnlyTablesWorkspace */
  canOpenTaskPage: (taskPageId: string) => boolean;
  onOpenTaskPage: (taskPageId: string) => void;
  onNotify: (msg: string) => void;
  canAddColumns: boolean;
  canDeleteColumns: boolean;
  canBindColumnInputs: boolean;
  canEditColumnPlacement: boolean;
  canCreateCustomTable?: boolean;
  canImportExcel?: boolean;
  canDeleteCustomTable?: boolean;
  canExportTables?: boolean;
  canOpenStudio?: boolean;
  onOpenStudio?: () => void;
  canViewDocumentsTab?: boolean;
  drivePermissions?: DrivePermissions;
  onOpenGlobalDrive?: () => void;
  financeRole?: string;
}

/**
 * Full-width 2-part page layout:
 *  - Mode 1: [Əməliyyat hissəsi] — 5-Tab Operations Hub:
 *      1) Əməliyyatlar & İdarəetmə (DEFAULT OPEN — all operational workbenches, forms, actions & pending task cards)
 *      2) Statistika (PURE statistics, KPIs & live Recharts graphs — zero forms/editors)
 *      3) Cədvəllər & Excel İdxal (tables list + create new table from scratch/Excel + bulk import)
 *      4) Məlumat İxracı (Export) (Excel .xlsx, CSV, PDF, Word .doc, JSON)
 *      5) Sənədlər (page-bound UYOL Drive folder)
 *  - Mode 2: [Cədvəl(lər) hissəsi] — Single Unified Table per sub-section:
 *      (Built-in + Custom tables, +Yeni Sütun, Sənədlər Link, Search, Per-Column Filters,
 *       Click-to-Sort, Colored Status Badges, Row Click -> Details Pop-up, Row Redaktə et -> Update Pop-up)
 */
export function PageOperationsTablesSplit({
  pageKey,
  pageLabel,
  defaultOpsTab = "tasks",
  studioModuleId,
  customStatusOptions = [],
  tasksContent,
  hideDefaultTaskBoard = false,
  operationsContent,
  statsContent,
  canViewOperations = true,
  tableIds,
  canViewTable,
  requestedView,
  canOpenTaskPage,
  onOpenTaskPage,
  onNotify,
  canAddColumns,
  canDeleteColumns,
  canBindColumnInputs,
  canEditColumnPlacement,
  canCreateCustomTable = true,
  canImportExcel = true,
  canDeleteCustomTable = true,
  canExportTables = true,
  canOpenStudio = false,
  onOpenStudio,
  canViewDocumentsTab = true,
  drivePermissions,
  onOpenGlobalDrive,
  financeRole = "finance_admin",
}: PageOperationsTablesSplitProps) {
  const allowedBuiltInTables = useMemo(
    () =>
      tableIds
        .filter((tid) => canViewTable(tid))
        .map((tid) => READ_ONLY_TABLES.find((t) => t.id === tid))
        .filter((t): t is NonNullable<typeof t> => Boolean(t)),
    [tableIds, canViewTable]
  );

  const [customTables, setCustomTables] = useState<CustomStudioTableSummary[]>([]);
  const [mode, setMode] = useState<PageSectionMode>(canViewOperations ? "operations" : "tables");
  // Variant 2 (Confirmed by user): Default open tab in Operations is "İş Tapşırıqları" (unless overridden)
  const [opsTab, setOpsTab] = useState<OperationsSubTab>(defaultOpsTab);
  const [pendingTasksCount, setPendingTasksCount] = useState<number>(0);
  const [boundDocsCount, setBoundDocsCount] = useState<number>(0);
  const [dataRefreshTick, setDataRefreshTick] = useState<number>(0);

  const allTableEntries = useMemo(() => {
    const sys = allowedBuiltInTables.map((t) => ({
      id: t.id,
      label: t.label,
      kind: "system" as const,
      sysDef: t,
      customDef: undefined as CustomStudioTableSummary | undefined,
    }));
    const cus = customTables.map((ct) => ({
      id: `custom:${ct.id}`,
      label: ct.name,
      kind: "custom" as const,
      sysDef: undefined,
      customDef: ct,
    }));
    return [...sys, ...cus];
  }, [allowedBuiltInTables, customTables]);

  const [activeTableId, setActiveTableId] = useState<string>(allTableEntries[0]?.id || "");

  // Fetch custom tables belonging to this pageKey (from 15-studio)
  const loadCustomTables = useCallback(async () => {
    try {
      const res = await apiFetch<any>(
        `/api/v1/studio/page-tables?page_key=${encodeURIComponent(pageKey)}`
      );
      setCustomTables(res?.tables || []);
    } catch {
      setCustomTables([]);
    }
  }, [pageKey]);

  useEffect(() => {
    loadCustomTables();
    setBoundDocsCount(0);
    if (canViewDocumentsTab) {
      apiFetch<any>(`/api/v1/documents/page-binding?page_key=${encodeURIComponent(pageKey)}`)
        .then((res) => setBoundDocsCount(res?.bound ? Number(res.total_documents || 0) : 0))
        .catch(() => setBoundDocsCount(0));
    }
  }, [loadCustomTables, pageKey, canViewDocumentsTab]);

  // Reset when switching pages
  useEffect(() => {
    setOpsTab(defaultOpsTab);
    if (requestedView && requestedView.mode === "tables") {
      const match = requestedView.tableId
        ? allTableEntries.find((t) => t.id === requestedView.tableId)
        : allTableEntries[0];
      if (match) {
        setMode("tables");
        setActiveTableId(match.id);
        return;
      }
    }
    setMode(canViewOperations ? "operations" : "tables");
    setActiveTableId(allTableEntries[0]?.id || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  // Handle cross-page / external requests
  useEffect(() => {
    if (!requestedView) return;
    if (requestedView.mode === "tables" && allTableEntries.length > 0) {
      setMode("tables");
      if (requestedView.tableId && allTableEntries.some((t) => t.id === requestedView.tableId)) {
        setActiveTableId(requestedView.tableId);
      } else if (!allTableEntries.some((t) => t.id === activeTableId)) {
        setActiveTableId(allTableEntries[0].id);
      }
    } else if (requestedView.mode === "operations" && canViewOperations) {
      setMode("operations");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedView?.tick, requestedView?.mode, requestedView?.tableId]);

  // Keep activeTableId valid
  useEffect(() => {
    if (allTableEntries.length > 0 && !allTableEntries.some((t) => t.id === activeTableId)) {
      setActiveTableId(allTableEntries[0].id);
    }
  }, [allTableEntries, activeTableId]);

  const openTables = (tableId?: string) => {
    if (allTableEntries.length === 0) return;
    if (tableId && allTableEntries.some((t) => t.id === tableId)) {
      setActiveTableId(tableId);
    } else if (!allTableEntries.some((t) => t.id === activeTableId)) {
      setActiveTableId(allTableEntries[0].id);
    }
    setMode("tables");
  };

  const openOperations = (subTab?: OperationsSubTab) => {
    if (!canViewOperations) return;
    if (subTab) setOpsTab(subTab);
    setMode("operations");
  };

  // If neither built-in nor custom tables exist and user cannot create any, render operations directly
  if (allTableEntries.length === 0 && !canCreateCustomTable) {
    return (
      <>
        {tasksContent}
        {operationsContent}
      </>
    );
  }

  const effectiveMode: PageSectionMode = canViewOperations ? mode : "tables";
  const currentEntry = allTableEntries.find((t) => t.id === activeTableId) || allTableEntries[0];

  const splitCtxValue: PageSplitContextValue = {
    isSplitPage: true,
    mode: effectiveMode,
    openTables,
    openOperations,
  };

  return (
    <PageSplitContext.Provider value={splitCtxValue}>
      <div className="space-y-5">
        {/* FULL-WIDTH ARCHITECTURAL 2-PART MODE SWITCHER */}
        {canViewOperations && (
          <div
            role="tablist"
            aria-label="Səhifə rejim seçicisi"
            className="w-full grid grid-cols-1 md:grid-cols-2 gap-3"
          >
            {/* LEFT HALF: Əməliyyat hissəsi */}
            <button
              type="button"
              role="tab"
              aria-selected={effectiveMode === "operations"}
              onClick={() => setMode("operations")}
              className={`group relative w-full text-left rounded-[16px] px-5 py-4 border-2 transition-all duration-200 cursor-pointer overflow-hidden flex items-center justify-between gap-4 ${
                effectiveMode === "operations"
                  ? "bg-[#171717] border-[#DDF32C] text-white shadow-[0_10px_28px_-12px_rgba(23,23,23,0.65)]"
                  : "bg-white border-[#E2E4EC] text-[#1E1E1E] hover:border-[#1E1E1E]/40 hover:bg-[#FAFAFC]"
              }`}
            >
              <span
                className={`absolute left-0 top-0 bottom-0 w-1.5 transition-colors ${
                  effectiveMode === "operations" ? "bg-[#DDF32C]" : "bg-[#E2E4EC] group-hover:bg-[#1E1E1E]/30"
                }`}
              />
              <div className="flex items-center gap-4 pl-1.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-[13px] flex items-center justify-center shrink-0 transition-transform duration-200 ${
                    effectiveMode === "operations"
                      ? "bg-[#DDF32C] text-[#171717]"
                      : "bg-[#F2F2F7] text-[#333333] group-hover:bg-[#1E1E1E] group-hover:text-[#DDF32C]"
                  }`}
                >
                  <SlidersHorizontal className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-70">
                      01 · İŞ SAHƏSİ
                    </span>
                    {pendingTasksCount > 0 && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-400 text-[#1E1E1E] text-[10px] font-extrabold">
                        {pendingTasksCount} tapşırıq
                      </span>
                    )}
                    {effectiveMode === "operations" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DDF32C]/20 text-[#DDF32C] text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Aktiv
                      </span>
                    )}
                  </div>
                  <div className="text-[16px] font-extrabold tracking-tight leading-snug mt-0.5">
                    Əməliyyat hissəsi
                  </div>
                  <div
                    className={`text-[12px] truncate mt-0.5 ${
                      effectiveMode === "operations" ? "text-white/70" : "text-[#555555]"
                    }`}
                  >
                    Əməliyyatlar, statistika, Excel idxal, ixrac &amp; sənədlər
                  </div>
                </div>
              </div>
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all ${
                  effectiveMode === "operations"
                    ? "bg-white/10 text-[#DDF32C]"
                    : "bg-[#F2F2F7] text-[#666666] group-hover:translate-x-0.5"
                }`}
              >
                <ArrowRight className="w-4 h-4" />
              </div>
            </button>

            {/* RIGHT HALF: Cədvəl(lər) hissəsi */}
            <button
              type="button"
              role="tab"
              aria-selected={effectiveMode === "tables"}
              onClick={() => openTables()}
              disabled={allTableEntries.length === 0}
              className={`group relative w-full text-left rounded-[16px] px-5 py-4 border-2 transition-all duration-200 cursor-pointer overflow-hidden flex items-center justify-between gap-4 disabled:opacity-50 ${
                effectiveMode === "tables"
                  ? "bg-[#0F172A] border-[#38BDF8] text-white shadow-[0_10px_28px_-12px_rgba(15,23,42,0.65)]"
                  : "bg-white border-[#E2E4EC] text-[#1E1E1E] hover:border-[#0284C7]/50 hover:bg-[#F0F9FF]/40"
              }`}
            >
              <span
                className={`absolute left-0 top-0 bottom-0 w-1.5 transition-colors ${
                  effectiveMode === "tables" ? "bg-[#38BDF8]" : "bg-[#BAE6FD] group-hover:bg-[#0284C7]"
                }`}
              />
              <div className="flex items-center gap-4 pl-1.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-[13px] flex items-center justify-center shrink-0 transition-transform duration-200 ${
                    effectiveMode === "tables"
                      ? "bg-[#38BDF8] text-[#0F172A]"
                      : "bg-[#E0F2FE] text-[#0284C7] group-hover:bg-[#0284C7] group-hover:text-white"
                  }`}
                >
                  <Table2 className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-70">
                      02 · MƏLUMAT BAZASI
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        effectiveMode === "tables"
                          ? "bg-[#38BDF8]/20 text-[#38BDF8]"
                          : "bg-[#E0F2FE] text-[#0369A1]"
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      {allTableEntries.length} cədvəl
                    </span>
                    {effectiveMode === "tables" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Aktiv
                      </span>
                    )}
                  </div>
                  <div className="text-[16px] font-extrabold tracking-tight leading-snug mt-0.5">
                    {allTableEntries.length > 1 ? "Cədvəllər hissəsi" : "Cədvəl hissəsi"}
                  </div>
                  <div
                    className={`text-[12px] truncate mt-0.5 ${
                      effectiveMode === "tables" ? "text-slate-300" : "text-[#475569]"
                    }`}
                  >
                    Vahid cədvəl · sütun filtrləri, DB sütunları, sənəd linkləri &amp; pop-up redaktə
                  </div>
                </div>
              </div>
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all ${
                  effectiveMode === "tables"
                    ? "bg-white/10 text-[#38BDF8]"
                    : "bg-[#E0F2FE] text-[#0284C7] group-hover:translate-x-0.5"
                }`}
              >
                <ArrowRight className="w-4 h-4" />
              </div>
            </button>
          </div>
        )}

        {/* ACTIVE SECTION CONTENT */}
        {effectiveMode === "operations" ? (
          <div className="space-y-4">
            {/* 5-TAB TOP NAVIGATION BAR INSIDE ƏMƏLİYYAT HİSSƏSİ */}
            <div className="uyol-card p-2 flex flex-wrap items-center gap-1.5 bg-[#FCFCFC]">
              <button
                type="button"
                onClick={() => setOpsTab("tasks")}
                className={`flex-1 min-w-[185px] px-3.5 py-2.5 rounded-[11px] text-[12.5px] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  opsTab === "tasks"
                    ? "bg-[#1E1E1E] text-[#DDF32C] shadow-xs"
                    : "bg-[#F4F5F9] text-[#333333] hover:bg-[#E8EAF2]"
                }`}
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                <span>Əməliyyatlar &amp; İdarəetmə</span>
                {pendingTasksCount > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold ${
                      opsTab === "tasks" ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {pendingTasksCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setOpsTab("overview")}
                className={`flex-1 min-w-[140px] px-3.5 py-2.5 rounded-[11px] text-[12.5px] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  opsTab === "overview"
                    ? "bg-[#1E1E1E] text-[#DDF32C] shadow-xs"
                    : "bg-[#F4F5F9] text-[#333333] hover:bg-[#E8EAF2]"
                }`}
              >
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span>Statistika</span>
              </button>

              <button
                type="button"
                onClick={() => setOpsTab("tables_excel")}
                className={`flex-1 min-w-[175px] px-3.5 py-2.5 rounded-[11px] text-[12.5px] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  opsTab === "tables_excel"
                    ? "bg-[#1E1E1E] text-[#DDF32C] shadow-xs"
                    : "bg-[#F4F5F9] text-[#333333] hover:bg-[#E8EAF2]"
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>Cədvəllər &amp; Excel İdxal</span>
                {customTables.length > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      opsTab === "tables_excel" ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    +{customTables.length}
                  </span>
                )}
              </button>

              {canExportTables && (
                <button
                  type="button"
                  onClick={() => setOpsTab("export")}
                  className={`flex-1 min-w-[145px] px-3.5 py-2.5 rounded-[11px] text-[12.5px] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    opsTab === "export"
                      ? "bg-[#1E1E1E] text-[#DDF32C] shadow-xs"
                      : "bg-[#F4F5F9] text-[#333333] hover:bg-[#E8EAF2]"
                  }`}
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Məlumat İxracı</span>
                </button>
              )}

              {canViewDocumentsTab && (
                <button
                  type="button"
                  onClick={() => setOpsTab("documents")}
                  className={`flex-1 min-w-[140px] px-3.5 py-2.5 rounded-[11px] text-[12.5px] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    opsTab === "documents"
                      ? "bg-[#1E1E1E] text-[#DDF32C] shadow-xs"
                      : "bg-[#F4F5F9] text-[#333333] hover:bg-[#E8EAF2]"
                  }`}
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span>Sənədlər</span>
                  {boundDocsCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        opsTab === "documents" ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-sky-100 text-sky-900"
                      }`}
                    >
                      {boundDocsCount}
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* TAB 1: ƏMƏLİYYATLAR & İDARƏETMƏ (DEFAULT OPEN — ALL WORKBENCHES, FORMS & PENDING TASK CARDS) */}
            {opsTab === "tasks" && (
              <div className="space-y-5">
                {tasksContent}
                {operationsContent}
                {!hideDefaultTaskBoard && (
                  <OperationsTaskBoard
                    tableIds={allowedBuiltInTables.map((t) => t.id)}
                    customTables={customTables}
                    customStatusOptions={customStatusOptions}
                    financeRole={financeRole}
                    compactWhenEmpty={Boolean(tasksContent || operationsContent)}
                    onOpenTable={(tid) => openTables(tid)}
                    onNotify={onNotify}
                    onCountChange={setPendingTasksCount}
                    onDataMutated={() => setDataRefreshTick((t) => t + 1)}
                  />
                )}
              </div>
            )}

            {/* TAB 2: STATİSTİKA (STRICTLY STATISTICS, KPIS & LIVE RECHARTS ONLY) */}
            {opsTab === "overview" && (
              <div className="space-y-5">
                {statsContent}
                <OperationsStatsCharts
                  tableIds={allowedBuiltInTables.map((t) => t.id)}
                  customTables={customTables}
                  financeRole={financeRole}
                  refreshTick={dataRefreshTick}
                />
              </div>
            )}

            {/* TAB 3: CƏDVƏLLƏR & EXCEL İDXAL */}
            {opsTab === "tables_excel" && (
              <OperationsTablesAndExcelTab
                pageKey={pageKey}
                moduleId={studioModuleId}
                systemTableIds={allowedBuiltInTables.map((t) => t.id)}
                customTables={customTables}
                canCreateCustomTable={canCreateCustomTable}
                canImportExcel={canImportExcel}
                canDeleteCustomTable={canDeleteCustomTable}
                canOpenStudio={canOpenStudio}
                onOpenStudio={onOpenStudio}
                onOpenTable={(tid) => openTables(tid)}
                onReloadCustomTables={async () => {
                  await loadCustomTables();
                  setDataRefreshTick((t) => t + 1);
                }}
                onNotify={onNotify}
              />
            )}

            {/* TAB 4: MƏLUMAT İXRACI (EXPORT) */}
            {opsTab === "export" && canExportTables && (
              <OperationsExportCenter
                pageKey={pageKey}
                systemTableIds={allowedBuiltInTables.map((t) => t.id)}
                customTables={customTables}
                financeRole={financeRole}
                onNotify={onNotify}
              />
            )}

            {/* TAB 5: SƏNƏDLƏR (SCOPED UYOL DRIVE FOLDER FOR THIS PAGE) */}
            {opsTab === "documents" && canViewDocumentsTab && (
              <OperationsDocumentsTab
                pageKey={pageKey}
                pageLabel={pageLabel || allowedBuiltInTables[0]?.label.replace(/ Cədvəli$/i, "") || "Bölmə Sənədləri"}
                systemTableIds={allowedBuiltInTables.map((t) => t.id)}
                permissions={drivePermissions}
                onOpenGlobalDrive={onOpenGlobalDrive}
                onCountChange={setBoundDocsCount}
                onNotify={onNotify}
              />
            )}
          </div>
        ) : (
          /* MODE 2: UNIFIED SINGLE TABLE PER SUB-SECTION (NO 2-MODE TOGGLE!) */
          <div className="space-y-4">
            {allTableEntries.length > 1 && currentEntry && (
              <div className="uyol-card px-3.5 py-2.5 flex flex-wrap items-center gap-1.5">
                {allTableEntries.map((tb, idx) => {
                  const isAct = tb.id === currentEntry.id;
                  return (
                    <button
                      key={tb.id}
                      type="button"
                      onClick={() => setActiveTableId(tb.id)}
                      className={`px-3.5 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                        isAct
                          ? "bg-[#0F172A] text-[#38BDF8] shadow-xs"
                          : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E6E6EE]"
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md text-[10.5px] font-bold inline-flex items-center justify-center ${
                          isAct
                            ? "bg-[#38BDF8] text-[#0F172A]"
                            : "bg-white text-[#0284C7] border border-[#DCE8F2]"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span>{tb.label}</span>
                      {tb.kind === "custom" && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9.5px] font-bold">
                          Özəl
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {currentEntry?.kind === "custom" && currentEntry.customDef ? (
              <CustomStudioTableView
                key={`custom-${currentEntry.customDef.id}-${dataRefreshTick}`}
                table={currentEntry.customDef}
                canCreate={canCreateCustomTable}
                canEdit={true}
                canDelete={canDeleteCustomTable}
                onSwitchToOperations={canViewOperations ? () => setMode("operations") : undefined}
                onNotify={onNotify}
                onMutated={() => {
                  loadCustomTables();
                  setDataRefreshTick((t) => t + 1);
                }}
              />
            ) : currentEntry ? (
              <ReadOnlyTablesWorkspace
                key={`unified-${currentEntry.id}-${dataRefreshTick}`}
                tableId={currentEntry.id}
                embedded
                onSwitchToOperations={canViewOperations ? () => setMode("operations") : undefined}
                canOpenTaskPage={canOpenTaskPage}
                onOpenTaskPage={onOpenTaskPage}
                onNotify={onNotify}
                canAddColumns={canAddColumns}
                canDeleteColumns={canDeleteColumns}
                canBindColumnInputs={canBindColumnInputs}
                canEditColumnPlacement={canEditColumnPlacement}
                financeRole={financeRole}
              />
            ) : null}
          </div>
        )}
      </div>
    </PageSplitContext.Provider>
  );
}

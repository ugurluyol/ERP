"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Layers,
  SlidersHorizontal,
  Table2,
  Wrench,
} from "lucide-react";
import { READ_ONLY_TABLES, ReadOnlyTablesWorkspace } from "./ReadOnlyTablesWorkspace";
import { UniversalTableFilterWrapper } from "@/components/data-grid/UniversalTableFilters";

export type PageSectionMode = "operations" | "tables";

export interface PageSplitContextValue {
  /** Whether the current component is mounted inside a 2-part split page */
  isSplitPage: boolean;
  /** Currently active section: "operations" (no data tables) or "tables" (data tables only) */
  mode: PageSectionMode;
  /** Switch directly to the Tables section (optionally focusing a specific sub-table ID) */
  openTables: (tableId?: string) => void;
  /** Switch directly back to the Operations section */
  openOperations: () => void;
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
              "Cədvəl siyahısı, axtarış, sətir əməliyyatları və sütun idarəetməsi «Cədvəl(lər) hissəsi» bölməsində yerləşir."}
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
  /** Main Operations UI (forms, KPIs, Kanban, actions, carousel — ZERO listing tables) */
  operationsContent: React.ReactNode;
  /** Optional interactive table renderer per tableId (rendered inside Cədvəllər hissəsi with full row actions) */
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
  financeRole?: string;
}

/**
 * Full-width 2-part page layout:
 *  - Mode 1: [Əməliyyat hissəsi] — operations, creation forms, KPIs, wizards, Kanban, chat (no raw data tables)
 *  - Mode 2: [Cədvəl(lər) hissəsi] — 1 table per sub-section (with interactive row actions + DB/CSV/Drive links)
 */
export function PageOperationsTablesSplit({
  pageKey,
  operationsContent,
  interactiveTableRenderers,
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
  financeRole = "finance_admin",
}: PageOperationsTablesSplitProps) {
  const allowedTables = useMemo(
    () =>
      tableIds
        .filter((tid) => canViewTable(tid))
        .map((tid) => READ_ONLY_TABLES.find((t) => t.id === tid))
        .filter((t): t is NonNullable<typeof t> => Boolean(t)),
    [tableIds, canViewTable]
  );

  const [mode, setMode] = useState<PageSectionMode>(
    canViewOperations ? "operations" : "tables"
  );
  const [activeTableId, setActiveTableId] = useState<string>(allowedTables[0]?.id || "");
  /** Within a table sub-section that also has an interactive table renderer, user can toggle between Interactive & DB/CSV view */
  const [tableViewKind, setTableViewKind] = useState<"interactive" | "database">("interactive");
  /** Incremented after a row pop-up Edit/Update saves so the interactive table re-fetches fresh data */
  const [tableRefreshTick, setTableRefreshTick] = useState(0);

  // Reset to Operations when navigating to a different page (unless an explicit table request targets this page)
  useEffect(() => {
    setTableViewKind("interactive");
    if (requestedView && requestedView.mode === "tables") {
      const match = requestedView.tableId
        ? allowedTables.find((t) => t.id === requestedView.tableId)
        : allowedTables[0];
      if (match) {
        setMode("tables");
        setActiveTableId(match.id);
        return;
      }
    }
    setMode(canViewOperations ? "operations" : "tables");
    setActiveTableId(allowedTables[0]?.id || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  // Handle in-page or cross-page requests to open a specific mode / sub-table
  useEffect(() => {
    if (!requestedView) return;
    if (requestedView.mode === "tables" && allowedTables.length > 0) {
      setMode("tables");
      if (requestedView.tableId && allowedTables.some((t) => t.id === requestedView.tableId)) {
        setActiveTableId(requestedView.tableId);
      } else if (!allowedTables.some((t) => t.id === activeTableId)) {
        setActiveTableId(allowedTables[0].id);
      }
    } else if (requestedView.mode === "operations" && canViewOperations) {
      setMode("operations");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedView?.tick, requestedView?.mode, requestedView?.tableId]);

  // Keep activeTableId valid if permissions change
  useEffect(() => {
    if (allowedTables.length > 0 && !allowedTables.some((t) => t.id === activeTableId)) {
      setActiveTableId(allowedTables[0].id);
    }
  }, [allowedTables, activeTableId]);

  // Reset sub-view to interactive whenever active sub-table changes
  useEffect(() => {
    setTableViewKind("interactive");
  }, [activeTableId]);

  const openTables = (tableId?: string) => {
    if (allowedTables.length === 0) return;
    if (tableId && allowedTables.some((t) => t.id === tableId)) {
      setActiveTableId(tableId);
    } else if (!allowedTables.some((t) => t.id === activeTableId)) {
      setActiveTableId(allowedTables[0].id);
    }
    setMode("tables");
  };

  const openOperations = () => {
    if (!canViewOperations) return;
    setMode("operations");
  };

  // If no tables are available/permitted for this page, just render operations cleanly
  if (allowedTables.length === 0) {
    return <>{operationsContent}</>;
  }

  const effectiveMode: PageSectionMode = canViewOperations ? mode : "tables";
  const currentTable = allowedTables.find((t) => t.id === activeTableId) || allowedTables[0];
  const hasInteractiveRenderer = Boolean(interactiveTableRenderers?.[currentTable.id]);

  const splitCtxValue: PageSplitContextValue = {
    isSplitPage: true,
    mode: effectiveMode,
    openTables,
    openOperations,
  };

  return (
    <PageSplitContext.Provider value={splitCtxValue}>
      <div className="space-y-5">
        {/* FULL-WIDTH ARCHITECTURAL 2-PART MODE SWITCHER (Distinct from regular tabs/buttons) */}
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
              {/* Distinct top-left structural accent stripe */}
              <span
                className={`absolute left-0 top-0 bottom-0 w-1.5 transition-colors ${
                  effectiveMode === "operations" ? "bg-[#DDF32C]" : "bg-[#E2E4EC] group-hover:bg-[#1E1E1E]/30"
                }`}
              />
              <div className="flex items-center gap-4 pl-1.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-[13px] flex items-center justify-center shrink-0 transition-transform duration-200 ${
                    effectiveMode === "operations"
                      ? "bg-[#DDF32C] text-[#171717] scale-100"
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
                    Yeni qeyd yaratma, formalar, KPI və operativ idarəetmə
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
              onClick={() => setMode("tables")}
              className={`group relative w-full text-left rounded-[16px] px-5 py-4 border-2 transition-all duration-200 cursor-pointer overflow-hidden flex items-center justify-between gap-4 ${
                effectiveMode === "tables"
                  ? "bg-[#0F172A] border-[#38BDF8] text-white shadow-[0_10px_28px_-12px_rgba(15,23,42,0.65)]"
                  : "bg-white border-[#E2E4EC] text-[#1E1E1E] hover:border-[#0284C7]/50 hover:bg-[#F0F9FF]/40"
              }`}
            >
              {/* Distinct top-left structural accent stripe */}
              <span
                className={`absolute left-0 top-0 bottom-0 w-1.5 transition-colors ${
                  effectiveMode === "tables" ? "bg-[#38BDF8]" : "bg-[#BAE6FD] group-hover:bg-[#0284C7]"
                }`}
              />
              <div className="flex items-center gap-4 pl-1.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-[13px] flex items-center justify-center shrink-0 transition-transform duration-200 ${
                    effectiveMode === "tables"
                      ? "bg-[#38BDF8] text-[#0F172A] scale-100"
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
                      {allowedTables.length} {allowedTables.length > 1 ? "cədvəl" : "cədvəl"}
                    </span>
                    {effectiveMode === "tables" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Aktiv
                      </span>
                    )}
                  </div>
                  <div className="text-[16px] font-extrabold tracking-tight leading-snug mt-0.5">
                    {allowedTables.length > 1 ? "Cədvəllər hissəsi" : "Cədvəl hissəsi"}
                  </div>
                  <div
                    className={`text-[12px] truncate mt-0.5 ${
                      effectiveMode === "tables" ? "text-slate-300" : "text-[#475569]"
                    }`}
                  >
                    {allowedTables.length > 1
                      ? allowedTables.map((t) => t.label.replace(/ Cədvəli$/i, "")).join(" · ")
                      : `${currentTable.label} · axtarış, sütunlar və CSV`}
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
          <>{operationsContent}</>
        ) : (
          <div className="space-y-4">
            {/* Sub-section bar when page has 2+ tables (strictly 1 table per sub-section!) + Interactive/DB toggle */}
            {(allowedTables.length > 1 || hasInteractiveRenderer) && (
              <div className="uyol-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                {allowedTables.length > 1 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {allowedTables.map((tb, idx) => {
                      const isAct = tb.id === currentTable.id;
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
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-[13px] font-bold text-[#0F172A]">
                    <Table2 className="w-4 h-4 text-[#0284C7]" />
                    <span>{currentTable.label}</span>
                  </div>
                )}

                {hasInteractiveRenderer && (
                  <div className="inline-flex items-center gap-1 bg-[#F2F2F7] p-1 rounded-[10px] border border-[#E2E4EC]">
                    <button
                      type="button"
                      onClick={() => setTableViewKind("interactive")}
                      className={`px-3 py-1.5 rounded-[8px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        tableViewKind === "interactive"
                          ? "bg-[#1E1E1E] text-[#DDF32C]"
                          : "text-[#444444] hover:text-[#1E1E1E]"
                      }`}
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>İdarəetmə Cədvəli</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableViewKind("database")}
                      className={`px-3 py-1.5 rounded-[8px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        tableViewKind === "database"
                          ? "bg-[#0F172A] text-[#38BDF8]"
                          : "text-[#444444] hover:text-[#0F172A]"
                      }`}
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>DB · Sütunlar · CSV · Sənədlər</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Strictly ONE table rendered at full width — wrapped with universal search, per-column filters, row Details pop-up & row Edit pop-up */}
            {hasInteractiveRenderer && tableViewKind === "interactive" ? (
              <UniversalTableFilterWrapper
                key={`interactive-${currentTable.id}-${tableRefreshTick}`}
                tableKey={`${pageKey}:${currentTable.id}`}
                tableId={currentTable.id}
                tableLabel={currentTable.label}
                financeRole={financeRole}
                onNotify={onNotify}
                onRecordUpdated={() => setTableRefreshTick((t) => t + 1)}
              >
                {interactiveTableRenderers![currentTable.id]()}
              </UniversalTableFilterWrapper>
            ) : (
              <ReadOnlyTablesWorkspace
                key={`db-${currentTable.id}`}
                tableId={currentTable.id}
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
            )}
          </div>
        )}
      </div>
    </PageSplitContext.Provider>
  );
}

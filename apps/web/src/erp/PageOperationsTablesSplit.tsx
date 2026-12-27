"use client";

import React, { useEffect, useMemo, useState } from "react";
import { SlidersHorizontal, Table2 } from "lucide-react";
import { READ_ONLY_TABLES, ReadOnlyTablesWorkspace } from "./ReadOnlyTablesWorkspace";

export interface SplitRequestedView {
  mode: "operations" | "tables";
  tableId?: string;
  tick: number;
}

export interface PageOperationsTablesSplitProps {
  /** Unique identifier of the host page (resets mode to operations when switching pages) */
  pageKey: string;
  /** Main Operations UI (forms, KPIs, Kanban, actions, carousel) */
  operationsContent: React.ReactNode;
  /** Whether the user can access the Operations section (default true) */
  canViewOperations?: boolean;
  /** Ordered list of table IDs (from READ_ONLY_TABLES) belonging to this page */
  tableIds: string[];
  /** Permission predicate for each table ID */
  canViewTable: (tableId: string) => boolean;
  /** Optional external navigation request (e.g. clicking "Fakturalar Cədvəli" jumps straight to Cədvəl tab!) */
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
 * Variant A 2-part page layout:
 *  - Section 1: [Əməliyyat hissəsi] — full-width operational workspace
 *  - Section 2: [Cədvəl hissəsi]    — DB table(s) belonging to this page.
 *    When a page has 2+ tables, the Cədvəl section automatically splits into numbered
 *    sub-sections so ONLY ONE table is shown at a time.
 */
export function PageOperationsTablesSplit({
  pageKey,
  operationsContent,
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

  const [mode, setMode] = useState<"operations" | "tables">(
    canViewOperations ? "operations" : "tables"
  );
  const [activeTableId, setActiveTableId] = useState<string>(allowedTables[0]?.id || "");

  // Reset to Operations when navigating to a different page (unless an explicit table request targets this page)
  useEffect(() => {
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

  // If no tables are available/permitted for this page, just render operations cleanly
  if (allowedTables.length === 0) {
    return <>{operationsContent}</>;
  }

  const effectiveMode: "operations" | "tables" = canViewOperations ? mode : "tables";
  const currentTable = allowedTables.find((t) => t.id === activeTableId) || allowedTables[0];

  return (
    <div className="space-y-4">
      {/* Top 2-Part Mode Switcher (Variant A): [Əməliyyat hissəsi] | [Cədvəl hissəsi] */}
      {canViewOperations && (
        <div className="uyol-card p-2 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 bg-[#F2F2F7] p-1 rounded-[11px]">
            <button
              type="button"
              onClick={() => setMode("operations")}
              className={`px-4 py-2 rounded-[9px] text-[12.5px] font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                effectiveMode === "operations"
                  ? "bg-[#1E1E1E] text-[#DDF32C] shadow-xs"
                  : "text-[#333333] hover:bg-white/70"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Əməliyyat hissəsi</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("tables")}
              className={`px-4 py-2 rounded-[9px] text-[12.5px] font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                effectiveMode === "tables"
                  ? "bg-[#1E1E1E] text-[#DDF32C] shadow-xs"
                  : "text-[#333333] hover:bg-white/70"
              }`}
            >
              <Table2
                className={`w-3.5 h-3.5 ${
                  effectiveMode === "tables" ? "text-[#DDF32C]" : "text-[#0284C7]"
                }`}
              />
              <span>{allowedTables.length > 1 ? "Cədvəllər hissəsi" : "Cədvəl hissəsi"}</span>
              {allowedTables.length > 1 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10.5px] font-bold ${
                    effectiveMode === "tables"
                      ? "bg-[#DDF32C] text-[#1E1E1E]"
                      : "bg-[#1E1E1E]/10 text-[#1E1E1E]"
                  }`}
                >
                  {allowedTables.length}
                </span>
              )}
            </button>
          </div>

          <div className="text-[11.5px] text-[#555555] px-2 hidden md:block">
            {effectiveMode === "operations"
              ? "Əməliyyatlar, formalar və idarəetmə"
              : `Cədvəl görünüşü · ${currentTable.label}`}
          </div>
        </div>
      )}

      {/* Active Section Content */}
      {effectiveMode === "operations" ? (
        <>{operationsContent}</>
      ) : (
        <div className="space-y-3">
          {/* Sub-section Switcher when this page has 2+ tables (1 table per sub-section!) */}
          {allowedTables.length > 1 && (
            <div className="uyol-card px-3 py-2.5 flex flex-wrap items-center gap-1.5">
              {allowedTables.map((tb, idx) => {
                const isAct = tb.id === currentTable.id;
                return (
                  <button
                    key={tb.id}
                    type="button"
                    onClick={() => setActiveTableId(tb.id)}
                    className={`px-3.5 py-1.5 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      isAct
                        ? "bg-[#DDF32C] text-[#1E1E1E] shadow-xs"
                        : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E6E6EE]"
                    }`}
                  >
                    <Table2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isAct ? "text-[#1E1E1E]" : "text-[#0284C7]"
                      }`}
                    />
                    <span>
                      {idx + 1}. {tb.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Strictly ONE table rendered at full width */}
          <ReadOnlyTablesWorkspace
            key={currentTable.id}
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
        </div>
      )}
    </div>
  );
}

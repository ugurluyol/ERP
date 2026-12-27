"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Filter, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import {
  RecordDetailsModal,
  RecordEditModal,
  hasRecordEditorForTable,
  type DetailFieldItem,
} from "@/erp/OperationsRecordEditor";

const ACTION_COL_PATTERNS = [
  /^əməliyyat/i,
  /^fayl\s*\/\s*əməliyyat/i,
  /^akt$/i,
  /^status\s*\/\s*qərar$/i,
  /^actions?$/i,
];

function isActionHeader(label: string): boolean {
  const t = label.trim();
  if (!t) return true;
  return ACTION_COL_PATTERNS.some((re) => re.test(t));
}

function parseNumeric(val: string): number | null {
  const cleaned = val
    .replace(/\s+/g, "")
    .replace(/[₼$€£%]/g, "")
    .replace(/AZN|USD|EUR|TRY|RUB|GBP/gi, "")
    .replace(",", ".");
  const match = cleaned.match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Matches a cell string against a column filter value:
 *  - `__eq__:<exact>` -> exact (case-insensitive) match from dropdown
 *  - `>N`, `>=N`, `<N`, `<=N` -> numeric comparison
 *  - `N-M` -> inclusive numeric range
 *  - Otherwise -> case-insensitive substring match
 */
export function matchesCellFilter(cellText: string, rawFilter: string): boolean {
  const f = rawFilter.trim();
  if (!f) return true;

  const text = cellText.trim();
  if (f.startsWith("__eq__:")) {
    const target = f.slice(7).trim().toLowerCase();
    return text.toLowerCase() === target;
  }

  // Numeric comparison operators: >=, <=, >, <
  const cmpMatch = f.match(/^(>=|<=|>|<)\s*(-?\d+(?:[.,]\d+)?)$/);
  if (cmpMatch) {
    const op = cmpMatch[1];
    const rhs = Number(cmpMatch[2].replace(",", "."));
    const lhs = parseNumeric(text);
    if (lhs === null) return false;
    if (op === ">=") return lhs >= rhs;
    if (op === "<=") return lhs <= rhs;
    if (op === ">") return lhs > rhs;
    return lhs < rhs;
  }

  // Numeric range: e.g. 100-500 (avoid matching ISO dates like 2026-12)
  const rangeMatch = f.match(/^(-?\d+(?:[.,]\d+)?)\s*\.\.\s*(-?\d+(?:[.,]\d+)?)$/);
  if (rangeMatch) {
    const lo = Number(rangeMatch[1].replace(",", "."));
    const hi = Number(rangeMatch[2].replace(",", "."));
    const lhs = parseNumeric(text);
    if (lhs === null) return false;
    return lhs >= lo && lhs <= hi;
  }

  return text.toLowerCase().includes(f.toLowerCase());
}

interface DiscoveredColumn {
  index: number;
  label: string;
  distinctValues: Array<{ value: string; count: number }>;
  useDropdown: boolean;
}

/**
 * Wraps ANY interactive `<table>` (e.g., Finance, HR, Legal, CRM, Admin, Tasks, Leads)
 * and automatically provides:
 *  - Global Search across all columns
 *  - Per-column Filters for EVERY column (auto dropdown for categorical columns with <=14 distinct values,
 *    instant text / numeric filter for text, date, code, and amount columns)
 *  - Active filter chips + live matched row count + 1-click Reset
 */
export function UniversalTableFilterWrapper({
  children,
  tableKey,
  tableId,
  tableLabel,
  financeRole = "finance_admin",
  onNotify,
  onRecordUpdated,
}: {
  children: React.ReactNode;
  tableKey: string;
  tableId?: string;
  tableLabel?: string;
  financeRole?: string;
  onNotify?: (msg: string) => void;
  onRecordUpdated?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [globalSearch, setGlobalSearch] = useState("");
  const [colFilters, setColFilters] = useState<Record<number, string>>({});
  const [columns, setColumns] = useState<DiscoveredColumn[]>([]);
  const [showColFilters, setShowColFilters] = useState(true);
  const [counts, setCounts] = useState<{ visible: number; total: number }>({ visible: 0, total: 0 });
  const [scanTick, setScanTick] = useState(0);

  // Pop-up state: Row Details & Row Edit (Update)
  const [detailsModal, setDetailsModal] = useState<{
    title: string;
    fields: DetailFieldItem[];
    rowText: string;
    rowIndex: number;
  } | null>(null);
  const [editModal, setEditModal] = useState<{
    rowText: string;
    rowIndex: number;
  } | null>(null);

  const canEditTable = Boolean(tableId && hasRecordEditorForTable(tableId));

  // Reset filters when switching table
  useEffect(() => {
    setGlobalSearch("");
    setColFilters({});
  }, [tableKey]);

  const discoverSchema = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const table = root.querySelector("table");
    if (!table) {
      setColumns([]);
      setCounts({ visible: 0, total: 0 });
      return;
    }

    const ths = Array.from(table.querySelectorAll("thead tr:first-child th")).filter(
      (th) => !th.hasAttribute("data-uyol-edit-th")
    );
    const trs = Array.from(table.querySelectorAll("tbody tr")).filter((tr) => {
      // Skip empty-state colspan rows
      const firstTd = tr.querySelector("td");
      return !(tr.children.length === 1 && firstTd && Number(firstTd.getAttribute("colspan") || 1) > 1);
    });

    const discovered: DiscoveredColumn[] = [];
    ths.forEach((th, idx) => {
      const label = (th.textContent || "").replace(/\s+/g, " ").trim();
      if (!label || isActionHeader(label)) return;

      const freq = new Map<string, number>();
      trs.forEach((tr) => {
        const td = tr.children[idx];
        if (!td) return;
        // Prefer <select> selected label or <input> value if cell contains form control
        const sel = td.querySelector("select") as HTMLSelectElement | null;
        const inp = td.querySelector("input") as HTMLInputElement | null;
        const raw = sel
          ? sel.options[sel.selectedIndex]?.text || sel.value || ""
          : inp
            ? inp.value || ""
            : (td.textContent || "").replace(/\s+/g, " ").trim();
        const val = raw.trim();
        if (val && val !== "—" && val !== "-") {
          freq.set(val, (freq.get(val) || 0) + 1);
        }
      });

      const distinctValues = Array.from(freq.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, "az"));

      // Use dropdown if categorical (2..14 unique values, none excessively long)
      const useDropdown =
        distinctValues.length >= 2 &&
        distinctValues.length <= 14 &&
        distinctValues.every((d) => d.value.length <= 42);

      discovered.push({
        index: idx,
        label,
        distinctValues,
        useDropdown,
      });
    });

    setColumns(discovered);
  }, []);

  // Apply live filters to <tbody><tr> rows
  const applyFilters = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const table = root.querySelector("table");
    if (!table) {
      setCounts({ visible: 0, total: 0 });
      return;
    }

    const trs = Array.from(table.querySelectorAll("tbody tr"));
    const q = globalSearch.trim().toLowerCase();
    const activeColEntries = Object.entries(colFilters).filter(([, v]) => v.trim() !== "");

    let total = 0;
    let visible = 0;

    trs.forEach((tr) => {
      const firstTd = tr.querySelector("td");
      if (tr.children.length === 1 && firstTd && Number(firstTd.getAttribute("colspan") || 1) > 1) {
        return;
      }
      total += 1;

      const getCellText = (td: Element | undefined): string => {
        if (!td) return "";
        const sel = td.querySelector("select") as HTMLSelectElement | null;
        const inp = td.querySelector("input") as HTMLInputElement | null;
        if (sel) return (sel.options[sel.selectedIndex]?.text || sel.value || "").trim();
        if (inp) return (inp.value || "").trim();
        return (td.textContent || "").replace(/\s+/g, " ").trim();
      };

      let ok = true;
      if (q) {
        const rowText = Array.from(tr.children)
          .map((td) => getCellText(td))
          .join(" ")
          .toLowerCase();
        if (!rowText.includes(q)) ok = false;
      }

      if (ok && activeColEntries.length > 0) {
        for (const [colIdxStr, filterVal] of activeColEntries) {
          const colIdx = Number(colIdxStr);
          const cellText = getCellText(tr.children[colIdx]);
          if (!matchesCellFilter(cellText, filterVal)) {
            ok = false;
            break;
          }
        }
      }

      (tr as HTMLElement).style.display = ok ? "" : "none";
      if (ok) visible += 1;
    });

    setCounts({ visible, total });
  }, [globalSearch, colFilters]);

  // Observe DOM changes inside wrapped table (async fetches, dynamic columns, reloads)
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleScan = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setScanTick((t) => t + 1);
      }, 60);
    };

    scheduleScan();
    const observer = new MutationObserver((mutations) => {
      // Ignore our own style="display: ..." updates on <tr>
      const meaningful = mutations.some(
        (m) => m.type === "childList" || (m.type === "attributes" && m.attributeName !== "style")
      );
      if (meaningful) scheduleScan();
    });

    observer.observe(root, { childList: true, subtree: true, attributes: false });
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [tableKey]);

  // Inject clean per-row "Redaktə et" button + pointer hover cursor on every table row
  const enhanceTableRows = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const table = root.querySelector("table");
    if (!table) return;

    const headRow = table.querySelector("thead tr:first-child");
    const bodyRows = Array.from(table.querySelectorAll("tbody tr")).filter((tr) => {
      const firstTd = tr.querySelector("td");
      return !(tr.children.length === 1 && firstTd && Number(firstTd.getAttribute("colspan") || 1) > 1);
    });

    // Add pointer cursor + hover cue for row Details click
    bodyRows.forEach((tr) => {
      tr.classList.add("cursor-pointer");
      if (!tr.getAttribute("title")) {
        tr.setAttribute("title", "Detallara baxmaq üçün sətrin üzərinə klikləyin");
      }
    });

    if (!canEditTable) return;

    // Ensure a dedicated "Redaktə" header cell exists at the end of <thead>
    if (headRow && !headRow.querySelector('[data-uyol-edit-th="1"]')) {
      const th = document.createElement("th");
      th.setAttribute("data-uyol-edit-th", "1");
      th.className = "px-3 py-2.5 text-right font-medium whitespace-nowrap";
      th.textContent = "Redaktə";
      headRow.appendChild(th);
    }

    // Ensure every data row has a clean "Redaktə et" button cell at the end of <tr>
    bodyRows.forEach((tr, rowIdx) => {
      let cell = tr.querySelector('[data-uyol-edit-cell="1"]') as HTMLTableCellElement | null;
      if (!cell) {
        cell = document.createElement("td");
        cell.setAttribute("data-uyol-edit-cell", "1");
        cell.className = "px-3 py-2 text-right whitespace-nowrap";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("data-uyol-edit-btn", "1");
        btn.setAttribute("data-row-idx", String(rowIdx));
        btn.className =
          "px-2.5 py-1 rounded-[8px] bg-[#1E1E1E] hover:bg-[#333333] text-[#DDF32C] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors";
        btn.textContent = "✎ Redaktə et";
        cell.appendChild(btn);
        tr.appendChild(cell);
      } else {
        const btn = cell.querySelector('[data-uyol-edit-btn="1"]');
        if (btn) btn.setAttribute("data-row-idx", String(rowIdx));
      }
    });
  }, [canEditTable]);

  useEffect(() => {
    discoverSchema();
    enhanceTableRows();
  }, [discoverSchema, enhanceTableRows, scanTick]);

  // Delegated click handler on the wrapped table:
  //  - Clicking our injected "Redaktə et" button -> opens RecordEditModal pop-up
  //  - Clicking any non-interactive spot on a <tbody> <tr> -> opens RecordDetailsModal pop-up
  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const root = containerRef.current;
    const table = root?.querySelector("table");
    if (!table || !table.contains(target)) return;

    const getCellText = (td: Element | undefined): string => {
      if (!td) return "";
      const sel = td.querySelector("select") as HTMLSelectElement | null;
      const inp = td.querySelector("input") as HTMLInputElement | null;
      if (sel) return (sel.options[sel.selectedIndex]?.text || sel.value || "").trim();
      if (inp) return (inp.value || "").trim();
      return (td.textContent || "").replace(/\s+/g, " ").trim();
    };

    const extractRowPayload = (tr: HTMLTableRowElement) => {
      const ths = Array.from(table.querySelectorAll("thead tr:first-child th")).filter(
        (th) => !th.hasAttribute("data-uyol-edit-th")
      );
      const tds = Array.from(tr.children).filter((td) => !td.hasAttribute("data-uyol-edit-cell"));
      const dataRows = Array.from(table.querySelectorAll("tbody tr")).filter((r) => {
        const firstTd = r.querySelector("td");
        return !(r.children.length === 1 && firstTd && Number(firstTd.getAttribute("colspan") || 1) > 1);
      });
      const rowIndex = Math.max(0, dataRows.indexOf(tr));
      const fields: DetailFieldItem[] = [];
      ths.forEach((th, idx) => {
        const lbl = (th.textContent || "").replace(/\s+/g, " ").trim();
        if (!lbl || isActionHeader(lbl)) return;
        const val = getCellText(tds[idx]);
        fields.push({ label: lbl, value: val || "—" });
      });
      const rowText = tds.map((td) => getCellText(td)).join(" ");
      const title = fields[0]?.value && fields[0].value !== "—" ? fields[0].value : tableLabel || "Qeyd Detalları";
      return { title, fields, rowText, rowIndex };
    };

    // 1. Check our injected "Redaktə et" button
    const editBtn = target.closest('[data-uyol-edit-btn="1"]') as HTMLElement | null;
    if (editBtn && canEditTable) {
      e.stopPropagation();
      const tr = editBtn.closest("tbody tr") as HTMLTableRowElement | null;
      if (!tr) return;
      const payload = extractRowPayload(tr);
      setEditModal({ rowText: payload.rowText, rowIndex: payload.rowIndex });
      return;
    }

    // 2. Ignore clicks on any native interactive element inside the row
    if (target.closest("button, a, input, select, textarea, label, [role='button']")) {
      return;
    }

    // 3. Open Details Pop-up for clicked <tbody> <tr>
    const tr = target.closest("tbody tr") as HTMLTableRowElement | null;
    if (!tr) return;
    const firstTd = tr.querySelector("td");
    if (tr.children.length === 1 && firstTd && Number(firstTd.getAttribute("colspan") || 1) > 1) {
      return;
    }
    const payload = extractRowPayload(tr);
    if (payload.fields.length === 0) return;
    setDetailsModal(payload);
  };

  useEffect(() => {
    applyFilters();
  }, [applyFilters, scanTick, columns]);

  const activeFiltersList = useMemo(() => {
    const items: Array<{ key: string; label: string; value: string; onClear: () => void }> = [];
    if (globalSearch.trim()) {
      items.push({
        key: "__global__",
        label: "Axtarış",
        value: globalSearch.trim(),
        onClear: () => setGlobalSearch(""),
      });
    }
    for (const [idxStr, val] of Object.entries(colFilters)) {
      if (!val.trim()) continue;
      const idx = Number(idxStr);
      const col = columns.find((c) => c.index === idx);
      const displayVal = val.startsWith("__eq__:") ? val.slice(7) : val;
      items.push({
        key: `col-${idx}`,
        label: col?.label || `Sütun ${idx + 1}`,
        value: displayVal,
        onClear: () =>
          setColFilters((prev) => {
            const next = { ...prev };
            delete next[idx];
            return next;
          }),
      });
    }
    return items;
  }, [globalSearch, colFilters, columns]);

  const activeCount = activeFiltersList.length;

  const resetAll = () => {
    setGlobalSearch("");
    setColFilters({});
  };

  return (
    <div className="space-y-3">
      {/* Universal Search + Per-Column Filter Bar */}
      <div className="uyol-card p-3.5 space-y-3 border border-[#E2E4EC]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-[#666666] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Bütün sütunlarda sürətli axtarış..."
                className="uyol-input w-full pl-9 pr-8 py-2 text-[12.5px]"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#777777] hover:text-[#1E1E1E] cursor-pointer"
                  title="Təmizlə"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {columns.length > 0 && (
              <button
                type="button"
                onClick={() => setShowColFilters((v) => !v)}
                className={`px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showColFilters || activeCount > 0
                    ? "bg-[#0F172A] text-[#38BDF8]"
                    : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E6E6EE]"
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Sütun Filtrləri ({columns.length})</span>
                {activeCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                    {activeCount}
                  </span>
                )}
              </button>
            )}

            {activeCount > 0 && (
              <button
                type="button"
                onClick={resetAll}
                className="px-3 py-2 rounded-[10px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Filtrləri sıfırla</span>
              </button>
            )}
          </div>

          <div className="text-[12px] text-[#555555] shrink-0">
            Göstərilir: <b className="text-[#0F172A]">{counts.visible}</b> / {counts.total} sətir
          </div>
        </div>

        {/* Per-Column Filters Grid */}
        {showColFilters && columns.length > 0 && (
          <div className="pt-2.5 border-t border-[#ECECF2] grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
            {columns.map((col) => {
              const val = colFilters[col.index] || "";
              const isActive = val.trim() !== "";
              return (
                <div key={`${col.index}-${col.label}`} className="space-y-1">
                  <label className="block text-[10.5px] font-semibold text-[#555555] truncate" title={col.label}>
                    {col.label}
                  </label>
                  {col.useDropdown ? (
                    <select
                      value={val}
                      onChange={(e) =>
                        setColFilters((prev) => ({
                          ...prev,
                          [col.index]: e.target.value,
                        }))
                      }
                      className={`uyol-input w-full px-2.5 py-1.5 text-[11.5px] ${
                        isActive ? "border-[#0284C7] bg-[#F0F9FF] font-semibold text-[#0F172A]" : ""
                      }`}
                    >
                      <option value="">Hamısı ({col.distinctValues.length})</option>
                      {col.distinctValues.map((dv) => (
                        <option key={dv.value} value={`__eq__:${dv.value}`}>
                          {dv.value} ({dv.count})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="relative">
                      <input
                        value={val}
                        onChange={(e) =>
                          setColFilters((prev) => ({
                            ...prev,
                            [col.index]: e.target.value,
                          }))
                        }
                        placeholder="Axtar, >100, 50..200"
                        className={`uyol-input w-full px-2.5 py-1.5 pr-6 text-[11.5px] ${
                          isActive ? "border-[#0284C7] bg-[#F0F9FF] font-semibold text-[#0F172A]" : ""
                        }`}
                      />
                      {isActive && (
                        <button
                          type="button"
                          onClick={() =>
                            setColFilters((prev) => {
                              const next = { ...prev };
                              delete next[col.index];
                              return next;
                            })
                          }
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#666666] hover:text-[#1E1E1E] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Active Filter Chips */}
        {activeFiltersList.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-semibold text-[#555555] inline-flex items-center gap-1 mr-1">
              <SlidersHorizontal className="w-3 h-3" /> Aktiv filtrlər:
            </span>
            {activeFiltersList.map((af) => (
              <span
                key={af.key}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0F172A] text-[#38BDF8] text-[11px] font-semibold"
              >
                <span className="text-white/75">{af.label}:</span>
                <span>{af.value}</span>
                <button
                  type="button"
                  onClick={af.onClear}
                  className="ml-0.5 hover:text-white cursor-pointer"
                  title="Bu filtri sil"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Empty match notice when filters hide every row */}
      {counts.total > 0 && counts.visible === 0 && (
        <div className="uyol-card p-6 text-center space-y-2 border-dashed border-2 border-[#0284C7]/35 bg-[#F0F9FF]/50">
          <div className="text-[13.5px] font-bold text-[#0F172A]">
            Seçilmiş axtarış və sütun filtrlərinə uyğun qeyd tapılmadı
          </div>
          <button
            type="button"
            onClick={resetAll}
            className="uyol-btn-primary px-4 py-1.5 text-[12px] font-semibold cursor-pointer"
          >
            Filtrləri sıfırla ({counts.total} sətir)
          </button>
        </div>
      )}

      {/* Wrapped interactive table */}
      <div ref={containerRef} onClick={handleContainerClick}>
        {children}
      </div>

      {/* Row Details Pop-up */}
      <RecordDetailsModal
        open={Boolean(detailsModal)}
        onClose={() => setDetailsModal(null)}
        title={detailsModal?.title || tableLabel || "Qeyd Detalları"}
        subtitle={tableLabel}
        fields={detailsModal?.fields || []}
        canEdit={canEditTable}
        onOpenEdit={() => {
          if (!detailsModal) return;
          const { rowText, rowIndex } = detailsModal;
          setDetailsModal(null);
          setEditModal({ rowText, rowIndex });
        }}
      />

      {/* Row Edit (Update) Pop-up */}
      {tableId && (
        <RecordEditModal
          open={Boolean(editModal)}
          onClose={() => setEditModal(null)}
          tableId={tableId}
          matchRowText={editModal?.rowText}
          matchRowIndex={editModal?.rowIndex ?? 0}
          financeRole={financeRole}
          onNotify={onNotify || (() => {})}
          onSaved={() => {
            onRecordUpdated?.();
          }}
        />
      )}
    </div>
  );
}

"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  SortingState,
  useReactTable,
  ColumnDef,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  Columns3,
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import { apiFetch, downloadApiFile } from "@/lib/api";
import {
  DynamicCellEditor,
  SchemaColumnManagerModal,
  ServiceId,
  useDynamicColumns,
} from "@/components/data-grid/UniversalDynamicColumns";

export interface BuiltinColumnSpec<T = any> {
  key: string;
  label: string;
  render?: (row: T) => React.ReactNode;
}

interface DynamicDataTableProps<T extends { id: string; custom_fields?: Record<string, any> }> {
  entityType: string;
  title: string;
  subtitle?: string;
  data: T[];
  builtinColumns: BuiltinColumnSpec<T>[];
  exportPath?: string;
  templatePath?: string;
  importPath?: string;
  customFieldPatchPrefix?: string;
  columnSchemaPrefix?: string;
  serviceId?: ServiceId;
  onRefresh: () => void;
  onAddClick?: () => void;
  addButtonLabel?: string;
  renderRowActions?: (row: T) => React.ReactNode;
}

function inferServiceId(prefix?: string, explicit?: ServiceId): ServiceId {
  if (explicit) return explicit;
  if (prefix?.includes("/tasks")) return "tasks";
  if (prefix?.includes("/admin")) return "admin";
  if (prefix?.includes("/finance")) return "finance";
  if (prefix?.includes("/hr")) return "hr";
  if (prefix?.includes("/crm")) return "crm";
  if (prefix?.includes("/legal")) return "legal";
  if (prefix?.includes("/analytics")) return "analytics";
  return "logistics";
}

export function DynamicDataTable<T extends { id: string; custom_fields?: Record<string, any> }>({
  entityType,
  title,
  subtitle,
  data,
  builtinColumns,
  exportPath,
  templatePath,
  importPath,
  columnSchemaPrefix = "/api/v1/platform/columns",
  serviceId,
  onRefresh,
  onAddClick,
  addButtonLabel = "Yeni əlavə edin",
  renderRowActions,
}: DynamicDataTableProps<T>) {
  const resolvedService = inferServiceId(columnSchemaPrefix, serviceId);
  const schema = useDynamicColumns(resolvedService, entityType);

  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [showColModal, setShowColModal] = useState(false);

  // Excel Import Modal State
  const [showImportModal, setShowImportModal] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; errors: any[] } | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImportFile = async (file: File) => {
    if (!importPath) return;
    setImporting(true);
    setImportResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await apiFetch<{ imported: number; errors: any[] }>(importPath, {
        method: "POST",
        body: form,
      });
      setImportResult(res);
      onRefresh();
    } catch (err: any) {
      setImportResult({ imported: 0, errors: [{ row: 0, message: err.message }] });
    } finally {
      setImporting(false);
    }
  };

  const tableColumns = useMemo<ColumnDef<T>[]>(() => {
    const visibleBuiltins = builtinColumns.filter((b) => !schema.hiddenColumns.includes(b.key));
    const cols: ColumnDef<T>[] = visibleBuiltins.map((b) => ({
      id: b.key,
      accessorFn: (row: any) => row[b.key],
      header: b.label,
      cell: ({ row }) =>
        b.render ? b.render(row.original) : <span>{String((row.original as any)[b.key] ?? "—")}</span>,
    }));

    for (const c of schema.columns) {
      cols.push({
        id: `custom.${c.column_key}`,
        accessorFn: (row) => schema.values[row.id]?.[c.column_key]?.value ?? c.default_value ?? "",
        header: () => (
          <span className="inline-flex items-center gap-1">
            <span>{c.label}</span>
            {c.is_required && <span className="text-red-600 font-bold">*</span>}
            <span
              className="px-1.5 py-0.2 rounded text-[9px] font-semibold"
              style={{ backgroundColor: "#DDF32C", color: "#1E1E1E" }}
            >
              {c.data_type === "file" ? "Fayl" : "DB"}
            </span>
          </span>
        ),
        cell: ({ row }) => <DynamicCellEditor schema={schema} col={c} rowId={row.original.id} />,
      });
    }

    if (renderRowActions) {
      cols.push({
        id: "__actions",
        header: "Əməliyyat",
        enableSorting: false,
        cell: ({ row }) => renderRowActions(row.original),
      });
    }
    return cols;
  }, [builtinColumns, schema, renderRowActions]);

  const table = useReactTable({
    data,
    columns: tableColumns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="uyol-card overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-3 bg-[#FCFCFC]">
        <div>
          <h3 className="text-[16px] font-semibold text-[#333333]">{title}</h3>
          {subtitle && <p className="text-[12px] text-[#3A3A3A] mt-0.5">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-[#3A3A3A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder="Cədvəldə axtarın..."
              className="uyol-input pl-9 pr-3 py-2 text-[12px] w-48 sm:w-56"
            />
          </div>

          {/* Universal DB-Backed Columns Manager */}
          <button
            type="button"
            onClick={() => setShowColModal(true)}
            className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Columns3 className="w-3.5 h-3.5" />
            <span>Sütunlar ({schema.columns.length > 0 ? `+${schema.columns.length}` : "DB +/-"})</span>
          </button>

          {importPath && (
            <button
              type="button"
              onClick={() => {
                setImportResult(null);
                setShowImportModal(true);
              }}
              className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Excel İdxal</span>
            </button>
          )}

          {exportPath && (
            <button
              type="button"
              onClick={() => downloadApiFile(exportPath)}
              className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel İxrac</span>
            </button>
          )}

          {onAddClick && (
            <button
              type="button"
              onClick={onAddClick}
              className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{addButtonLabel}</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse" data-uyol-dynamic="true">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="bg-[#F2F2F7] border-b border-[#E6E6E6]">
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    onClick={header.column.getToggleSortingHandler()}
                    className="px-3.5 py-2.5 text-[11px] font-medium text-[#3A3A3A] whitespace-nowrap cursor-pointer select-none hover:text-[#1E1E1E]"
                  >
                    <div className="inline-flex items-center gap-1">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {header.column.getCanSort() && <ArrowUpDown className="w-3 h-3 opacity-50" />}
                    </div>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={tableColumns.length} className="px-4 py-10 text-center text-[13px] text-[#3A3A3A]">
                  Məlumat tapılmadı. Yeni qeyd əlavə edin və ya Excel-dən idxal edin.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-[#E6E6E6] last:border-0 hover:bg-[#F7F7FA] transition-colors"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3.5 py-2.5 text-[12.5px] text-[#333333] whitespace-nowrap">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Info */}
      <div className="px-4 py-2.5 bg-[#FCFCFC] border-t border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#3A3A3A]">
        <span>
          Cəmi <b>{table.getRowModel().rows.length}</b> qeyd · <b>{tableColumns.length - (renderRowActions ? 1 : 0)}</b> aktiv sütun
          {schema.physicalTable ? <> · DB: <code>{schema.physicalTable}</code></> : null}
        </span>
        <span>Xüsusi sütunlara (mətn/rəqəm/tarix/fayl) klikləyərək birbaşa redaktə edə bilərsiniz</span>
      </div>

      {showColModal && (
        <SchemaColumnManagerModal
          schema={schema}
          tableTitle={title}
          builtinColumns={builtinColumns.map((b) => ({ key: b.key, label: b.label }))}
          onClose={() => setShowColModal(false)}
        />
      )}

      {/* Excel Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#DDF32C]" />
                <h4 className="text-[15px] font-semibold">Excel İdxal (.xlsx / .csv)</h4>
              </div>
              <button onClick={() => setShowImportModal(false)} className="p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-[12.5px] text-[#3A3A3A]">
                Şablon faylı endirin, məlumatları doldurun və yükləyin. Əlavə etdiyiniz <b>xüsusi sütunlar</b> da avtomatik tanınır.
              </p>
              {templatePath && (
                <button
                  type="button"
                  onClick={() => downloadApiFile(templatePath)}
                  className="uyol-btn-secondary w-full py-2.5 text-[12.5px] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Hazır Excel şablonunu endirin</span>
                </button>
              )}

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[#D0D0D6] hover:border-[#1E1E1E] rounded-[12px] p-6 text-center cursor-pointer bg-[#F2F2F7]"
              >
                <Upload className="w-6 h-6 mx-auto mb-2 text-[#1E1E1E]" />
                <div className="text-[13px] font-medium text-[#333333]">
                  {importing ? "Fayl emal olunur..." : "Excel (.xlsx) və ya CSV faylı seçin"}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportFile(f);
                  }}
                />
              </div>

              {importResult && (
                <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] border border-[#E6E6E6] text-[12px] space-y-1">
                  <div className="font-semibold text-[#14532D]">
                    Uğurla idxal edildi: {importResult.imported} sətir
                  </div>
                  {importResult.errors.length > 0 && (
                    <div className="text-red-700">
                      Xətalar ({importResult.errors.length}):{" "}
                      {importResult.errors.map((e, i) => `Sətir ${e.row}: ${e.message}`).join("; ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

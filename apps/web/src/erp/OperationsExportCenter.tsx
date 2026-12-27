"use client";

import React, { useMemo, useState } from "react";
import {
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  Table2,
} from "lucide-react";
import { apiFetch, apiFetchBlob, financeFetch, trackAuditEvent } from "@/lib/api";
import { READ_ONLY_TABLES } from "./ReadOnlyTablesWorkspace";
import type { CustomStudioTableSummary } from "./OperationsTaskBoard";

type ExportFormat = "xlsx" | "csv" | "pdf" | "doc" | "json";

interface ExportSheetData {
  id: string;
  name: string;
  columns: Array<{ key: string; label: string }>;
  rows: any[];
}

function escapeHtml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatCellText(v: any): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "Bəli" : "Xeyr";
  if (Array.isArray(v)) return v.map((x) => String(x ?? "")).join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export function OperationsExportCenter({
  pageKey,
  systemTableIds,
  customTables = [],
  financeRole = "finance_admin",
  onNotify,
}: {
  pageKey: string;
  systemTableIds: string[];
  customTables?: CustomStudioTableSummary[];
  financeRole?: string;
  onNotify: (msg: string) => void;
}) {
  const sysTables = useMemo(
    () =>
      systemTableIds
        .map((id) => READ_ONLY_TABLES.find((t) => t.id === id))
        .filter((t): t is NonNullable<typeof t> => Boolean(t)),
    [systemTableIds]
  );

  const allOptions = useMemo(() => {
    const list: Array<{ id: string; label: string; kind: "system" | "custom" }> = [
      ...sysTables.map((t) => ({ id: t.id, label: t.label, kind: "system" as const })),
      ...customTables.map((ct) => ({ id: `custom:${ct.id}`, label: `${ct.name} (Özəl)`, kind: "custom" as const })),
    ];
    return list;
  }, [sysTables, customTables]);

  const [selectedTableId, setSelectedTableId] = useState<string>("ALL");
  const [busyFmt, setBusyFmt] = useState<ExportFormat | null>(null);

  const fetchSelectedSheets = async (): Promise<ExportSheetData[]> => {
    const targets =
      selectedTableId === "ALL"
        ? allOptions
        : allOptions.filter((o) => o.id === selectedTableId);

    const sheets: ExportSheetData[] = [];
    for (const t of targets) {
      if (t.kind === "system") {
        const def = sysTables.find((x) => x.id === t.id);
        if (!def) continue;
        const data =
          def.service === "finance"
            ? await financeFetch<any>(def.endpoint, financeRole)
            : await apiFetch<any>(def.endpoint);
        sheets.push({
          id: def.id,
          name: def.label,
          columns: def.columns,
          rows: def.extractRows(data) || [],
        });
      } else {
        const cid = t.id.replace(/^custom:/, "");
        const ct = customTables.find((x) => x.id === cid);
        if (!ct) continue;
        const data = await apiFetch<any>(`/api/v1/studio/page-tables/${cid}/rows`);
        const rows = (data?.rows || []).map((r: any) => ({ ...(r.data || {}), status: r.status || r.data?.status }));
        sheets.push({
          id: cid,
          name: ct.name,
          columns: ct.columns.map((c) => ({ key: c.key, label: c.label })),
          rows,
        });
      }
    }
    return sheets;
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport = async (fmt: ExportFormat) => {
    if (allOptions.length === 0) return;
    setBusyFmt(fmt);
    try {
      const sheets = await fetchSelectedSheets();
      if (sheets.length === 0) {
        onNotify("İxrac ediləcək cədvəl tapılmadı.");
        return;
      }

      const stamp = new Date().toISOString().slice(0, 10);
      const baseName =
        selectedTableId === "ALL"
          ? `uyol_${pageKey.replace(/[^a-z0-9]+/gi, "_")}_${stamp}`
          : `uyol_${sheets[0].id}_${stamp}`;
      const totalRows = sheets.reduce((acc, s) => acc + s.rows.length, 0);

      if (fmt === "xlsx") {
        const blob = await apiFetchBlob("/api/v1/studio/export/xlsx", {
          method: "POST",
          body: JSON.stringify({
            title: `UYOL ERP — ${sheets.map((s) => s.name).join(", ")}`,
            filename: `${baseName}.xlsx`,
            sheets: sheets.map((s) => ({ name: s.name, columns: s.columns, rows: s.rows })),
          }),
        });
        triggerDownload(blob, `${baseName}.xlsx`);
      } else if (fmt === "csv") {
        const primary = sheets[0];
        const header = primary.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(",");
        const body = primary.rows
          .map((r) =>
            primary.columns
              .map((c) => `"${formatCellText(r?.[c.key]).replace(/"/g, '""')}"`)
              .join(",")
          )
          .join("\n");
        triggerDownload(new Blob(["\uFEFF" + header + "\n" + body], { type: "text/csv;charset=utf-8;" }), `${baseName}.csv`);
      } else if (fmt === "json") {
        const payload =
          sheets.length === 1
            ? { exported_at: new Date().toISOString(), table: sheets[0].name, total: sheets[0].rows.length, rows: sheets[0].rows }
            : { exported_at: new Date().toISOString(), sheets };
        triggerDownload(
          new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" }),
          `${baseName}.json`
        );
      } else if (fmt === "pdf" || fmt === "doc") {
        const tablesHtml = sheets
          .map(
            (s) => `
            <h2 style="margin:20px 0 8px;font-size:15px;color:#1E1E1E;border-bottom:2px solid #DDF32C;padding-bottom:4px;">
              ${escapeHtml(s.name)} (${s.rows.length} sətir)
            </h2>
            <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:16px;">
              <thead>
                <tr style="background:#1E1E1E;color:#DDF32C;">
                  ${s.columns.map((c) => `<th style="padding:7px 8px;text-align:left;border:1px solid #333;">${escapeHtml(c.label)}</th>`).join("")}
                </tr>
              </thead>
              <tbody>
                ${
                  s.rows.length === 0
                    ? `<tr><td colspan="${s.columns.length}" style="padding:10px;text-align:center;color:#666;border:1px solid #DDD;">Məlumat yoxdur</td></tr>`
                    : s.rows
                        .map(
                          (r, ri) => `<tr style="background:${ri % 2 === 1 ? "#F6F7FA" : "#FFFFFF"};">
                          ${s.columns
                            .map(
                              (c) =>
                                `<td style="padding:6px 8px;border:1px solid #E2E4EC;">${escapeHtml(formatCellText(r?.[c.key]) || "—")}</td>`
                            )
                            .join("")}
                        </tr>`
                        )
                        .join("")
                }
              </tbody>
            </table>`
          )
          .join("");

        const htmlDoc = `<!DOCTYPE html>
<html lang="az">
<head>
  <meta charset="UTF-8" />
  <title>UYOL ERP Hesabat — ${escapeHtml(stamp)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1E1E1E; padding: 24px; }
    .hdr { display:flex; justify-content:space-between; align-items:center; background:#1E1E1E; color:#fff; padding:14px 18px; border-radius:10px; }
    .badge { background:#DDF32C; color:#1E1E1E; font-weight:700; padding:3px 10px; border-radius:999px; font-size:11px; }
    @media print { body { padding: 8px; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div style="font-size:17px;font-weight:800;">UYOL ERP · Məlumat İxrac Hesabatı</div>
      <div style="font-size:11px;color:#CFCFD8;margin-top:2px;">Tarix: ${escapeHtml(new Date().toLocaleString("az-AZ"))} · Cəmi ${totalRows} sətir</div>
    </div>
    <span class="badge">UYOL</span>
  </div>
  ${tablesHtml}
</body>
</html>`;

        if (fmt === "doc") {
          triggerDownload(new Blob(["\uFEFF" + htmlDoc], { type: "application/msword;charset=utf-8;" }), `${baseName}.doc`);
        } else {
          const w = window.open("", "_blank", "width=1100,height=800");
          if (w) {
            w.document.open();
            w.document.write(htmlDoc);
            w.document.close();
            setTimeout(() => {
              w.focus();
              w.print();
            }, 350);
          } else {
            onNotify("Brauzer pop-up pəncərəsini blokladı — pop-up icazəsi verib yenidən yoxlayın.");
            return;
          }
        }
      }

      trackAuditEvent({
        action: "EXPORT",
        source_service: "15-studio",
        entity_type: sheets.map((s) => s.name).join(", "),
        entity_ref: selectedTableId,
        path: `/export/${fmt}`,
        summary: `Məlumatlar ${fmt.toUpperCase()} formatında ixrac edildi (${totalRows} sətir)`,
        details: { format: fmt, sheets_count: sheets.length, total_rows: totalRows },
      });
      onNotify(`Məlumatlar ${fmt.toUpperCase()} formatında hazırlandı (${totalRows} sətir).`);
    } catch (e: any) {
      onNotify(`İxrac xətası: ${e?.message || "Hazırlanmadı"}`);
    } finally {
      setBusyFmt(null);
    }
  };

  const FORMAT_CARDS: Array<{
    fmt: ExportFormat;
    title: string;
    ext: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }> = [
    {
      fmt: "xlsx",
      title: "Microsoft Excel",
      ext: ".xlsx",
      desc: "Formatlanmış başlıqlar, avtomatik sütun eni və çox-vərəqli (multi-sheet) iş kitabı",
      icon: FileSpreadsheet,
      accent: "bg-emerald-600 text-white",
    },
    {
      fmt: "csv",
      title: "CSV (UTF-8 BOM)",
      ext: ".csv",
      desc: "Azərbaycan hərflərinə tam uyğun yüngül mətn cədvəli (1C / Excel / PowerBI)",
      icon: Table2,
      accent: "bg-[#0284C7] text-white",
    },
    {
      fmt: "pdf",
      title: "PDF Hesabat (Çap)",
      ext: ".pdf",
      desc: "UYOL brendli rəsmi hesabat görünüşü — birbaşa PDF yadda saxlama və ya çap",
      icon: Printer,
      accent: "bg-red-600 text-white",
    },
    {
      fmt: "doc",
      title: "Microsoft Word",
      ext: ".doc",
      desc: "Redaktə oluna bilən Word sənədi — rəsmi məktublara və aktlara əlavə üçün",
      icon: FileText,
      accent: "bg-indigo-600 text-white",
    },
    {
      fmt: "json",
      title: "JSON (Texniki)",
      ext: ".json",
      desc: "API inteqrasiyası, ehtiyat nüsxə və analitik skriptlər üçün strukturlaşdırılmış data",
      icon: FileCode2,
      accent: "bg-[#1E1E1E] text-[#DDF32C]",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[11px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <Download className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-[#1E1E1E]">Çoxformatlı Məlumat İxrac Mərkəzi</h3>
            <p className="text-[11.5px] text-[#555555]">
              İstədiyiniz cədvəli və ya bu bölmənin bütün cədvəllərini bir kliklə Excel, CSV, PDF, Word və ya JSON formatında yükləyin.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11.5px] font-semibold text-[#555555]">Cədvəl seçimi:</span>
          <select
            value={selectedTableId}
            onChange={(e) => setSelectedTableId(e.target.value)}
            className="uyol-input px-3 py-1.5 text-[12px] font-semibold bg-white min-w-[220px]"
          >
            {allOptions.length > 1 && (
              <option value="ALL">Bütün cədvəllər ({allOptions.length} cədvəl · Paket)</option>
            )}
            {allOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {FORMAT_CARDS.map((card) => {
          const Icon = card.icon;
          const isBusy = busyFmt === card.fmt;
          return (
            <div
              key={card.fmt}
              className="uyol-card p-4.5 flex flex-col justify-between gap-3.5 hover:border-[#1E1E1E]/40 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-10 h-10 rounded-[11px] flex items-center justify-center shrink-0 ${card.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-[14px] font-bold text-[#1E1E1E]">{card.title}</div>
                      <span className="text-[10.5px] font-mono text-[#64748B]">{card.ext}</span>
                    </div>
                  </div>
                </div>
                <p className="text-[12px] text-[#555555] leading-relaxed">{card.desc}</p>
              </div>

              <button
                type="button"
                disabled={Boolean(busyFmt) || allOptions.length === 0}
                onClick={() => handleExport(card.fmt)}
                className="uyol-btn-primary w-full py-2 px-3 text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{isBusy ? "Hazırlanır..." : `${card.ext.toUpperCase()} Yüklə`}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

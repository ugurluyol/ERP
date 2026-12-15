"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Columns2,
  Download,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ANALYTICS_API_BASE, apiFetch } from "@/lib/api";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";

function AnalyticsWidgetTableCard({
  datasetKey,
  title,
  cols,
  rows,
  spanCls,
  onExport,
}: {
  datasetKey: string;
  title: string;
  cols: { k: string; l: string; num?: boolean }[];
  rows: any[];
  spanCls: string;
  onExport: (fmt: "xlsx" | "pdf") => void;
}) {
  const schema = useDynamicColumns("analytics", `dash_${datasetKey}`);
  return (
    <div className={`${spanCls} uyol-card overflow-hidden`}>
      <div className="px-5 py-3.5 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{title}</h3>
          <p className="text-[11px] text-[#555555]">{rows.length} canlı qeyd</p>
        </div>
        <div className="flex items-center gap-1.5">
          <SchemaManageButton schema={schema} tableTitle={title} />
          <button
            onClick={() => onExport("xlsx")}
            className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" /> Excel
          </button>
          <button
            onClick={() => onExport("pdf")}
            className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" /> PDF
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2]">
            <tr>
              {cols.map((c) => (
                <th key={c.k} className={`px-3.5 py-2.5 font-medium ${c.num ? "text-right" : ""}`}>
                  {c.l}
                </th>
              ))}
              <SchemaThCells schema={schema} className="px-3.5 py-2.5 font-medium whitespace-nowrap" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECECF2]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={cols.length + schema.columns.length} className="px-4 py-6 text-center text-[#666666]">
                  Bu bölmə üzrə qeyd tapılmadı.
                </td>
              </tr>
            ) : (
              rows.slice(0, 12).map((row: any, idx: number) => (
                <tr key={idx} className="hover:bg-[#F7F7FB]">
                  {cols.map((c) => (
                    <td key={c.k} className={`px-3.5 py-2.5 ${c.num ? "text-right font-mono" : ""}`}>
                      {c.num ? Number(row[c.k] ?? 0).toLocaleString("az-AZ", { maximumFractionDigits: 2 }) : String(row[c.k] ?? "-")}
                    </td>
                  ))}
                  <SchemaTdCells
                    schema={schema}
                    rowId={String(row.id || row.shipment_code || row.reference_code || row.invoice_number || row.deal_code || row.declaration_number || row.task_code || idx)}
                    className="px-3.5 py-2.5 whitespace-nowrap"
                  />
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const UYOL_COLORS = ["#1E1E1E", "#2A7B5F", "#D97706", "#2563EB", "#7C3AED", "#DC2626", "#0D9488"];

function fmtAzn(v: number | string | undefined) {
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₼`;
}

function fmtCompact(v: number | string | undefined) {
  return Number(v ?? 0).toLocaleString("az-AZ", { maximumFractionDigits: 1 });
}

interface WidgetConfig {
  widget_key: string;
  visible: boolean;
  width: "full" | "half";
  order_index: number;
}

export function AnalyticsDashboardView({
  onOpenExport,
  onNotify,
}: {
  onOpenExport: () => void;
  onNotify: (msg: string) => void;
}) {
  const [snapshot, setSnapshot] = useState<any>(null);
  const [layouts, setLayouts] = useState<any[]>([]);
  const [activeLayout, setActiveLayout] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Customization drawer state
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [draftWidgets, setDraftWidgets] = useState<WidgetConfig[]>([]);
  const [catFilter, setCatFilter] = useState<"all" | "kpi" | "chart" | "table">("all");
  const [newTplName, setNewTplName] = useState("");
  const [savingLayout, setSavingLayout] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [snap, layRes] = await Promise.all([
        apiFetch<any>("/api/v1/analytics/snapshot"),
        apiFetch<any>("/api/v1/analytics/layouts"),
      ]);
      setSnapshot(snap);
      const list = layRes.layouts || [];
      setLayouts(list);
      const active = list.find((l: any) => l.is_active) || list[0] || null;
      setActiveLayout(active);
      if (active) {
        setDraftWidgets(active.widgets_config || []);
      }
    } catch (e: any) {
      setErr(e?.message || "Statistika məlumatları yüklənə bilmədi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const catalogByKey = useMemo(() => {
    const map: Record<string, any> = {};
    for (const w of snapshot?.widget_catalog || []) {
      map[w.widget_key] = w;
    }
    return map;
  }, [snapshot]);

  const switchLayout = async (layoutId: string) => {
    try {
      const activated = await apiFetch<any>(`/api/v1/analytics/layouts/${layoutId}/activate`, { method: "POST" });
      setActiveLayout(activated);
      setDraftWidgets(activated.widgets_config || []);
      setLayouts((prev) => prev.map((l) => ({ ...l, is_active: l.id === layoutId })));
      onNotify(`Əsas ekran şablonu dəyişdirildi: «${activated.name}»`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const toggleDraftVisible = (key: string) => {
    setDraftWidgets((prev) => prev.map((w) => (w.widget_key === key ? { ...w, visible: !w.visible } : w)));
  };

  const toggleDraftWidth = (key: string) => {
    setDraftWidgets((prev) =>
      prev.map((w) => (w.widget_key === key ? { ...w, width: w.width === "full" ? "half" : "full" } : w))
    );
  };

  const moveDraft = (index: number, delta: -1 | 1) => {
    setDraftWidgets((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy.map((w, i) => ({ ...w, order_index: i + 1 }));
    });
  };

  const saveCurrentLayout = async () => {
    if (!activeLayout) return;
    setSavingLayout(true);
    try {
      const updated = await apiFetch<any>(`/api/v1/analytics/layouts/${activeLayout.id}`, {
        method: "PUT",
        body: JSON.stringify({
          widgets_config: draftWidgets.map((w, i) => ({ ...w, order_index: i + 1 })),
        }),
      });
      setActiveLayout(updated);
      setLayouts((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      setShowCustomizer(false);
      onNotify(`«${updated.name}» düzülüşü yadda saxlanıldı (${updated.visible_count} görünən blok).`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setSavingLayout(false);
    }
  };

  const saveAsNewTemplate = async () => {
    if (!newTplName.trim()) {
      onNotify("Yeni şablon üçün ad daxil edin.");
      return;
    }
    setSavingLayout(true);
    try {
      const created = await apiFetch<any>("/api/v1/analytics/layouts", {
        method: "POST",
        body: JSON.stringify({
          name: newTplName.trim(),
          description: "İstifadəçi tərəfindən fərdiləşdirilmiş Statistika əsas ekranı",
          activate: true,
          widgets_config: draftWidgets.map((w, i) => ({ ...w, order_index: i + 1 })),
        }),
      });
      setNewTplName("");
      await loadAll();
      setShowCustomizer(false);
      onNotify(`Yeni ekran şablonu yaradıldı və aktivləşdirildi: «${created.name}»`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setSavingLayout(false);
    }
  };

  const resetActiveTemplate = async () => {
    if (!activeLayout) return;
    const reset = await apiFetch<any>(`/api/v1/analytics/layouts/${activeLayout.id}/reset`, { method: "POST" });
    setActiveLayout(reset);
    setDraftWidgets(reset.widgets_config || []);
    setLayouts((prev) => prev.map((l) => (l.id === reset.id ? reset : l)));
    onNotify(`«${reset.name}» standart şablon vəziyyətinə qaytarıldı.`);
  };

  const deleteCustomLayout = async (id: string) => {
    await apiFetch(`/api/v1/analytics/layouts/${id}`, { method: "DELETE" });
    await loadAll();
    onNotify("Fərdi ekran şablonu silindi.");
  };

  const quickExportSingleDataset = async (datasetKey: string, title: string, format: "xlsx" | "pdf") => {
    try {
      const resp = await fetch(`${ANALYTICS_API_BASE}/api/v1/analytics/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_title: title,
          export_format: format,
          selections: [{ dataset_key: datasetKey, columns: [] }],
        }),
      });
      if (!resp.ok) throw new Error("İxrac zamanı xəta baş verdi.");
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${datasetKey}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`«${title}» ${format.toUpperCase()} formatında endirildi.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  if (loading && !snapshot) {
    return (
      <div className="uyol-card p-10 text-center text-[13px] text-[#3A3A3A]">
        Bütün 6 mikroservisdən canlı analitik datalar toplanır...
      </div>
    );
  }

  if (err) {
    return (
      <div className="uyol-card p-6 border-red-200 bg-red-50 text-red-800 text-[13px] space-y-3">
        <div className="font-semibold">Statistika servisi (:8007) ilə əlaqə xətası: {err}</div>
        <button onClick={loadAll} className="uyol-btn-primary px-4 py-2 text-[12px] cursor-pointer">
          Yenidən cəhd et
        </button>
      </div>
    );
  }

  const kpis = snapshot?.executive_kpis || {};
  const charts = snapshot?.charts || {};
  const datasets = snapshot?.datasets || {};
  const serviceStatus: Record<string, boolean> = snapshot?.service_status || {};
  const visibleWidgets: WidgetConfig[] = (activeLayout?.widgets_config || []).filter((w: WidgetConfig) => w.visible);

  const renderWidget = (wCfg: WidgetConfig) => {
    const key = wCfg.widget_key;
    const meta = catalogByKey[key];
    const spanCls = wCfg.width === "full" ? "lg:col-span-2" : "lg:col-span-1";

    // --- KPI STRIP 1: Executive KPIs ---
    if (key === "kpi_executive") {
      const cards = [
        { label: "Ümumi Gəlir (AZN)", val: fmtAzn(kpis.total_revenue_azn), sub: `Maya: ${fmtAzn(kpis.total_cost_azn)}`, accent: true },
        { label: "Xalis Mənfəət", val: fmtAzn(kpis.net_profit_azn), sub: `Orta Marja: ${kpis.avg_margin_pct ?? 0}%`, accent: false },
        { label: "Bank & Kassa Qalığı", val: fmtAzn(kpis.total_bank_cash_azn), sub: `AR: ${fmtCompact(kpis.total_ar_azn)} ₼ · AP: ${fmtCompact(kpis.total_ap_azn)} ₼` },
        { label: "Aktiv Daşımalar", val: `${kpis.total_shipments ?? 0}`, sub: `${kpis.total_vehicles ?? 0} TIR · ${kpis.delayed_shipments ?? 0} gecikmə` },
        { label: "CRM Satış Qıfı", val: fmtAzn(kpis.crm_pipeline_azn), sub: `Konversiya: ${kpis.crm_conversion_pct ?? 0}% · ${kpis.crm_open_inbox ?? 0} inbox` },
        { label: "HR Heyət & Maaş", val: `${kpis.hr_headcount ?? 0} nəfər`, sub: `Gross: ${fmtCompact(kpis.hr_payroll_gross_azn)} ₼` },
        { label: "DGK Gömrük", val: `${kpis.customs_total ?? 0} bəyannamə`, sub: `İddialar: ${fmtCompact(kpis.open_claims_azn)} ₼` },
        { label: "Tapşırıq İcrası", val: `${kpis.tasks_completion_pct ?? 0}%`, sub: `${kpis.tasks_done ?? 0}/${kpis.tasks_total ?? 0} tamamlanıb` },
      ];
      return (
        <div key={key} className={`${spanCls} grid grid-cols-2 sm:grid-cols-4 gap-3`}>
          {cards.map((c) => (
            <div
              key={c.label}
              className={`rounded-[12px] p-4 border ${
                c.accent ? "bg-[#1E1E1E] text-[#F2F2F2] border-[#1E1E1E]" : "bg-[#FCFCFC] text-[#1E1E1E] border-[#E6E6E6]"
              }`}
            >
              <div className={`text-[11px] font-medium ${c.accent ? "text-[#DDF32C]" : "text-[#555555]"}`}>{c.label}</div>
              <div className="text-[19px] font-bold mt-1">{c.val}</div>
              <div className={`text-[11px] mt-1 ${c.accent ? "text-[#CCCCCC]" : "text-[#666666]"}`}>{c.sub}</div>
            </div>
          ))}
        </div>
      );
    }

    // --- KPI STRIP 2: Risk & Alerts ---
    if (key === "kpi_risk_alerts") {
      const risks = [
        { label: "Aşağı Marjalı Reyslər", count: kpis.low_margin_trips_count ?? 0, tone: "amber" },
        { label: "Vaxtı Keçmiş Debitor", count: fmtAzn(kpis.overdue_ar_azn), tone: "red" },
        { label: "Deadline Gecikməsi", count: `${kpis.delayed_shipments ?? 0} reys`, tone: "amber" },
        { label: "Qırmızı Gömrük Dəhlizi", count: kpis.customs_red_corridor ?? 0, tone: "red" },
        { label: "Sürücü Sənəd Riski", count: kpis.hr_doc_alerts ?? 0, tone: "amber" },
        { label: "DOZVOL / İcazə Xəbərdarlığı", count: kpis.permit_alerts ?? 0, tone: "amber" },
      ];
      return (
        <div key={key} className={`${spanCls} uyol-card p-4`}>
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-[13.5px] font-semibold text-[#1E1E1E]">Əməliyyat &amp; Maliyyə Risk İndikatorları</h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {risks.map((r) => (
              <div
                key={r.label}
                className={`rounded-[10px] px-3 py-2.5 border ${
                  r.tone === "red" ? "bg-red-50/70 border-red-200 text-red-900" : "bg-amber-50/70 border-amber-200 text-amber-900"
                }`}
              >
                <div className="text-[10.5px] font-medium opacity-80">{r.label}</div>
                <div className="text-[15px] font-bold mt-0.5">{r.count}</div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    // --- CHART 1: Finance Monthly ---
    if (key === "chart_finance_monthly") {
      return (
        <div key={key} className={`${spanCls} uyol-card p-5`}>
          <div className="mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{meta?.title || "Aylıq Maliyyə Dinamikası"}</h3>
            <p className="text-[11px] text-[#555555]">Gəlir, maya dəyəri və xalis mənfəət trendi (AZN)</p>
          </div>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={charts.finance_monthly || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name="Gəlir (AZN)" fill="#1E1E1E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cost" name="Xərc (AZN)" fill="#A3A3A3" radius={[4, 4, 0, 0]} />
                <Line type="monotone" dataKey="profit" name="Xalis Mənfəət" stroke="#2A7B5F" strokeWidth={2.5} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // --- CHART 2: Trip Profitability ---
    if (key === "chart_trip_profitability") {
      return (
        <div key={key} className={`${spanCls} uyol-card p-5`}>
          <div className="mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{meta?.title || "Reys Rentabelliyi"}</h3>
            <p className="text-[11px] text-[#555555]">Reys kodları üzrə gəlir, xərc və xalis mənfəət (AZN)</p>
          </div>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.trip_profitability || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name="Gəlir (AZN)" fill="#1E1E1E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cost" name="Maya Dəyəri" fill="#D97706" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" name="Xalis Mənfəət" fill="#2A7B5F" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // --- CHART 3: Logistics Modes Donut ---
    if (key === "chart_logistics_modes") {
      const data = charts.logistics_modes || [];
      return (
        <div key={key} className={`${spanCls} uyol-card p-5`}>
          <div className="mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{meta?.title || "Daşıma Növləri"}</h3>
            <p className="text-[11px] text-[#555555]">Sifarişlərin nəqliyyat növlərinə görə paylanması</p>
          </div>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="count" nameKey="name" cx="50%" cy="50%" innerRadius={55} outerRadius={92} paddingAngle={3} label>
                  {data.map((_: any, idx: number) => (
                    <Cell key={idx} fill={UYOL_COLORS[idx % UYOL_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // --- CHART 4: Expense Categories ---
    if (key === "chart_expense_categories") {
      return (
        <div key={key} className={`${spanCls} uyol-card p-5`}>
          <div className="mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{meta?.title || "Əlavə Xərc Kateqoriyaları"}</h3>
            <p className="text-[11px] text-[#555555]">Kateqoriyalar üzrə toplam xərc (AZN)</p>
          </div>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.expense_categories || []} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={110} />
                <Tooltip />
                <Bar dataKey="amount" name="Məbləğ (AZN)" fill="#1E1E1E" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // --- CHART 5: AR / AP Aging ---
    if (key === "chart_arap_aging") {
      return (
        <div key={key} className={`${spanCls} uyol-card p-5`}>
          <div className="mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{meta?.title || "Debitor / Kreditor Gecikmə Yaşı"}</h3>
            <p className="text-[11px] text-[#555555]">0–30, 31–60, 61–90 və 90+ gün intervalları (AZN)</p>
          </div>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.arap_aging || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="receivables_azn" name="Debitor (AR)" fill="#2A7B5F" radius={[4, 4, 0, 0]} />
                <Bar dataKey="payables_azn" name="Kreditor (AP)" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // --- CHART 6: CRM Funnel & Channels ---
    if (key === "chart_crm_funnel_channels") {
      return (
        <div key={key} className={`${spanCls} uyol-card p-5`}>
          <div className="mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{meta?.title || "CRM Satış Qıfı & Kanallar"}</h3>
            <p className="text-[11px] text-[#555555]">Mərhələlər üzrə proqnoz dəyər (AZN) və sövdələşmə sayı</p>
          </div>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.crm_funnel || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis dataKey="name" tick={{ fontSize: 10.5 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="value" name="Qıf Dəyəri (AZN)" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // --- CHART 7: HR Departments ---
    if (key === "chart_hr_departments") {
      return (
        <div key={key} className={`${spanCls} uyol-card p-5`}>
          <div className="mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{meta?.title || "HR Şöbələr üzrə Heyət & Maaş"}</h3>
            <p className="text-[11px] text-[#555555]">Şöbələr üzrə aylıq əsas əməkhaqqı fondu (AZN)</p>
          </div>
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.hr_departments || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis dataKey="name" tick={{ fontSize: 10.5 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="salary_azn" name="Əməkhaqqı Fondu (AZN)" fill="#7C3AED" radius={[4, 4, 0, 0]} />
                <Bar dataKey="headcount" name="Əməkdaş Sayı" fill="#1E1E1E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // --- CHART 8: Legal Customs & Tasks ---
    if (key === "chart_legal_customs_tasks") {
      return (
        <div key={key} className={`${spanCls} uyol-card p-5`}>
          <div className="mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">{meta?.title || "Gömrük (DGK) & Tapşırıqlar"}</h3>
            <p className="text-[11px] text-[#555555]">DGK rejimləri üzrə ödənişlər (AZN) və tapşırıq statusları</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 h-[265px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.customs_regimes || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8EE" />
                <XAxis dataKey="name" tick={{ fontSize: 10.5 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="payable_azn" name="Rüsum+ƏDV (AZN)" fill="#1E1E1E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={charts.tasks_status || []} dataKey="count" nameKey="name" cx="50%" cy="50%" innerRadius={35} outerRadius={68} label>
                  {(charts.tasks_status || []).map((_: any, i: number) => (
                    <Cell key={i} fill={UYOL_COLORS[i % UYOL_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 10 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      );
    }

    // --- GENERIC DATA TABLE RENDERER FOR THE 7 TABLE WIDGETS ---
    const tableConfigMap: Record<string, { datasetKey: string; cols: { k: string; l: string; num?: boolean }[] }> = {
      table_finance_trips: {
        datasetKey: "finance_trips",
        cols: [
          { k: "shipment_code", l: "Reys" },
          { k: "customer_name", l: "Müştəri" },
          { k: "route", l: "Marşrut" },
          { k: "revenue_azn", l: "Gəlir (AZN)", num: true },
          { k: "cost_azn", l: "Maya (AZN)", num: true },
          { k: "net_profit_azn", l: "Xalis Mənfəət", num: true },
          { k: "margin_pct", l: "Marja %", num: true },
          { k: "status", l: "Status" },
        ],
      },
      table_logistics_shipments: {
        datasetKey: "logistics_shipments",
        cols: [
          { k: "reference_code", l: "Sifariş" },
          { k: "customer_name", l: "Müştəri" },
          { k: "origin", l: "Başlanğıc" },
          { k: "destination", l: "Təyinat" },
          { k: "transport_mode", l: "Növ" },
          { k: "freight_price", l: "Frakt", num: true },
          { k: "extra_expenses_total", l: "Əlavə Xərc", num: true },
          { k: "delay_fee_total", l: "Gecikmə", num: true },
          { k: "status", l: "Status" },
        ],
      },
      table_finance_invoices: {
        datasetKey: "finance_invoices",
        cols: [
          { k: "invoice_number", l: "Faktura №" },
          { k: "direction", l: "İstiqamət" },
          { k: "counterparty_name", l: "Kontragent" },
          { k: "voen", l: "VÖEN" },
          { k: "vat_type", l: "ƏDV" },
          { k: "total_azn", l: "Cəmi (AZN)", num: true },
          { k: "outstanding_azn", l: "Qalıq (AZN)", num: true },
          { k: "eqaime_status", l: "e-Qaimə" },
        ],
      },
      table_crm_deals_campaigns: {
        datasetKey: "crm_deals",
        cols: [
          { k: "deal_code", l: "Kod" },
          { k: "title", l: "Sövdələşmə" },
          { k: "account_name", l: "Müştəri" },
          { k: "route", l: "Marşrut" },
          { k: "stage", l: "Mərhələ" },
          { k: "expected_revenue_azn", l: "Gəlir (AZN)", num: true },
          { k: "expected_margin_pct", l: "Marja %", num: true },
          { k: "source_channel", l: "Kanal" },
        ],
      },
      table_hr_payroll: {
        datasetKey: "hr_payroll",
        cols: [
          { k: "period", l: "Dövr" },
          { k: "employee_name", l: "Əməkdaş" },
          { k: "gross_azn", l: "Gross (AZN)", num: true },
          { k: "income_tax_azn", l: "Gəlir Vergisi", num: true },
          { k: "dsmf_azn", l: "DSMF", num: true },
          { k: "its_azn", l: "İTS", num: true },
          { k: "net_pay_azn", l: "Xalis (AZN)", num: true },
          { k: "status", l: "Status" },
        ],
      },
      table_legal_customs: {
        datasetKey: "legal_customs",
        cols: [
          { k: "declaration_number", l: "Bəyannamə №" },
          { k: "regime", l: "Rejim" },
          { k: "customer_name", l: "Müştəri" },
          { k: "hs_code", l: "XİF MN" },
          { k: "corridor", l: "Dəhliz" },
          { k: "customs_value_azn", l: "Gömrük Dəyəri", num: true },
          { k: "total_customs_payable_azn", l: "Rüsum+ƏDV (AZN)", num: true },
          { k: "status", l: "Status" },
        ],
      },
      table_tasks_performance: {
        datasetKey: "tasks_items",
        cols: [
          { k: "task_code", l: "Kod" },
          { k: "title", l: "Tapşırıq" },
          { k: "department", l: "Şöbə" },
          { k: "assignee_name", l: "İcraçı" },
          { k: "priority", l: "Prioritet" },
          { k: "status", l: "Status" },
          { k: "due_date", l: "Son Tarix" },
        ],
      },
    };

    const tCfg = tableConfigMap[key];
    if (!tCfg) return null;
    const rows = datasets[tCfg.datasetKey] || [];

    return (
      <AnalyticsWidgetTableCard
        key={key}
        datasetKey={tCfg.datasetKey}
        title={meta?.title || key}
        cols={tCfg.cols}
        rows={rows}
        spanCls={spanCls}
        onExport={(fmt) => quickExportSingleDataset(tCfg.datasetKey, meta?.title || key, fmt)}
      />
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Control Bar: Template Selector + Customize Main Screen + Export Studio */}
      <div className="uyol-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#1E1E1E]">
              <LayoutGrid className="w-4 h-4" /> Aktiv Şablon:
            </span>
            {layouts.map((lay) => (
              <button
                key={lay.id}
                onClick={() => switchLayout(lay.id)}
                className={`px-3 py-1.5 rounded-[8px] text-[11.5px] font-medium transition-colors cursor-pointer ${
                  lay.is_active
                    ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold"
                    : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E5E5EE]"
                }`}
              >
                {lay.name} ({lay.visible_count})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setDraftWidgets(activeLayout?.widgets_config || []);
                setShowCustomizer(true);
              }}
              className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Ekranı Fərdiləşdir
            </button>
            <button
              onClick={onOpenExport}
              className="bg-[#1E1E1E] text-[#F2F2F2] hover:bg-[#333333] px-3.5 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#DDF32C]" />
              Seçmə Excel / PDF İxrac
            </button>
            <button
              onClick={loadAll}
              className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer"
              title="Canlı dataları yenilə"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Live Connected Services Strip */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECECF2] text-[11px]">
          <span className="text-[#555555] font-medium">Canlı Məlumat Mənbələri:</span>
          {Object.entries(serviceStatus).map(([svc, online]) => (
            <span
              key={svc}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-medium ${
                online ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${online ? "bg-emerald-500" : "bg-red-500"}`} />
              {svc}
            </span>
          ))}
        </div>
      </div>

      {/* Main Customizable Grid */}
      {visibleWidgets.length === 0 ? (
        <div className="uyol-card p-10 text-center space-y-3">
          <p className="text-[14px] font-semibold text-[#1E1E1E]">Əsas ekranda heç bir vidcet aktiv deyil.</p>
          <p className="text-[12px] text-[#555555]">«Ekranı Fərdiləşdir» düyməsinə klikləyib görmək istədiyiniz qrafik və cədvəlləri seçin.</p>
          <button
            onClick={() => setShowCustomizer(true)}
            className="uyol-btn-primary px-4 py-2 text-[12.5px] cursor-pointer"
          >
            Vidcetləri Seç
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">{visibleWidgets.map((w) => renderWidget(w))}</div>
      )}

      {/* ==================================================================== */}
      {/* CUSTOMIZE MAIN SCREEN MODAL (Toggle, Reorder, Resize, Save Template) */}
      {/* ==================================================================== */}
      {showCustomizer && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div>
                <h3 className="text-[15.5px] font-semibold">Əsas Ekranı Fərdiləşdir — {activeLayout?.name}</h3>
                <p className="text-[11px] text-[#CCCCCC]">
                  Hansı KPI, qrafik və cədvəllərin görünəcəyini, sırasını və enini (50% / 100%) seçin.
                </p>
              </div>
              <button onClick={() => setShowCustomizer(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Category Filter + Quick Actions */}
            <div className="px-5 py-3 bg-[#F2F2F7] border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {[
                  { id: "all", label: "Hamısı" },
                  { id: "kpi", label: "KPI Blokları" },
                  { id: "chart", label: "Qrafiklər" },
                  { id: "table", label: "Cədvəllər" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setCatFilter(f.id as any)}
                    className={`px-3 py-1 rounded-[8px] text-[11.5px] font-medium cursor-pointer ${
                      catFilter === f.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-white text-[#333333] border border-[#E2E2EA]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[11.5px]">
                <button
                  onClick={() => setDraftWidgets((prev) => prev.map((w) => ({ ...w, visible: true })))}
                  className="underline text-[#1E1E1E] cursor-pointer"
                >
                  Hamısını göstər
                </button>
                <span>·</span>
                <button
                  onClick={() => setDraftWidgets((prev) => prev.map((w) => ({ ...w, visible: false })))}
                  className="underline text-[#555555] cursor-pointer"
                >
                  Hamısını gizlət
                </button>
                {activeLayout?.is_system_template ? (
                  <>
                    <span>·</span>
                    <button
                      onClick={resetActiveTemplate}
                      className="inline-flex items-center gap-1 text-amber-800 font-medium cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Şablonu Sıfırla
                    </button>
                  </>
                ) : (
                  <>
                    <span>·</span>
                    <button
                      onClick={() => {
                        setShowCustomizer(false);
                        deleteCustomLayout(activeLayout.id);
                      }}
                      className="inline-flex items-center gap-1 text-red-700 font-medium cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Şablonu Sil
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Widget Toggle / Order List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {draftWidgets.map((w, idx) => {
                const meta = catalogByKey[w.widget_key];
                if (catFilter !== "all" && meta?.category !== catFilter) return null;
                return (
                  <div
                    key={w.widget_key}
                    className={`p-3 rounded-[10px] border flex items-center justify-between gap-3 ${
                      w.visible ? "bg-white border-[#1E1E1E]/30" : "bg-[#F6F6FA] border-[#E6E6E6] opacity-70"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        onClick={() => toggleDraftVisible(w.widget_key)}
                        className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 cursor-pointer ${
                          w.visible ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#E5E5EE] text-[#555555]"
                        }`}
                      >
                        {w.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[#1E1E1E] truncate">
                          {meta?.title || w.widget_key}
                        </div>
                        <div className="text-[11px] text-[#555555] truncate">{meta?.description}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => toggleDraftWidth(w.widget_key)}
                        title="En ölçüsünü dəyiş (50% / 100%)"
                        className="px-2 py-1 rounded-[7px] bg-[#F2F2F7] hover:bg-[#E5E5EE] text-[10.5px] font-medium text-[#1E1E1E] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {w.width === "full" ? <Square className="w-3 h-3" /> : <Columns2 className="w-3 h-3" />}
                        {w.width === "full" ? "100%" : "50%"}
                      </button>
                      <button
                        onClick={() => moveDraft(idx, -1)}
                        disabled={idx === 0}
                        className="p-1.5 rounded-[7px] bg-[#F2F2F7] hover:bg-[#E5E5EE] disabled:opacity-35 cursor-pointer"
                        title="Yuxarı qaldır"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => moveDraft(idx, 1)}
                        disabled={idx === draftWidgets.length - 1}
                        className="p-1.5 rounded-[7px] bg-[#F2F2F7] hover:bg-[#E5E5EE] disabled:opacity-35 cursor-pointer"
                        title="Aşağı endir"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer: Save Active OR Save As New Template */}
            <div className="px-5 py-3.5 bg-[#F2F2F7] border-t border-[#E6E6E6] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                <input
                  value={newTplName}
                  onChange={(e) => setNewTplName(e.target.value)}
                  placeholder="Yeni şablon adı (məs: Gündəlik Dispetçer)..."
                  className="uyol-input px-3 py-1.5 text-[12px] flex-1 bg-white"
                />
                <button
                  onClick={saveAsNewTemplate}
                  disabled={savingLayout}
                  className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Yeni Şablon Yarat
                </button>
              </div>
              <button
                onClick={saveCurrentLayout}
                disabled={savingLayout}
                className="uyol-btn-primary px-5 py-2 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Cari Şablona Yadda Saxla ({draftWidgets.filter((w) => w.visible).length} blok)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

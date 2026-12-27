"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, PieChart as PieChartIcon, RefreshCw } from "lucide-react";
import { apiFetch, financeFetch } from "@/lib/api";
import { READ_ONLY_TABLES } from "./ReadOnlyTablesWorkspace";
import type { CustomStudioTableSummary } from "./OperationsTaskBoard";

const CHART_COLORS = [
  "#1E1E1E",
  "#0284C7",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
  "#EF4444",
  "#14B8A6",
];

interface DatasetOption {
  id: string;
  label: string;
  isCustom?: boolean;
  columns: Array<{ key: string; label: string }>;
  rows: any[];
}

function guessGroupKey(columns: Array<{ key: string; label: string }>, rows: any[]): string {
  const priority = ["status", "stage", "category", "department", "corridor_lane", "tier", "priority", "regime", "platform", "doc_type"];
  for (const p of priority) {
    if (columns.some((c) => c.key === p) && rows.some((r) => r?.[p] !== undefined && r?.[p] !== "")) {
      return p;
    }
  }
  for (const c of columns) {
    const distinct = new Set(rows.map((r) => String(r?.[c.key] ?? "").trim()).filter(Boolean));
    if (distinct.size >= 2 && distinct.size <= 10) return c.key;
  }
  return columns[0]?.key || "";
}

function guessNumericKey(columns: Array<{ key: string; label: string }>, rows: any[]): string {
  const priority = [
    "net_payable_azn",
    "total_orig",
    "total_revenue_azn",
    "net_profit_azn",
    "amount",
    "amount_azn",
    "amount_orig",
    "contract_value_azn",
    "total_payable_azn",
    "sell_price_orig",
    "total_sell_orig",
    "base_salary_azn",
    "budget_azn",
    "claim_amount_azn",
    "cost_azn",
    "value_azn",
    "price_usd",
  ];
  for (const p of priority) {
    if (columns.some((c) => c.key === p)) return p;
  }
  for (const c of columns) {
    const nums = rows.filter((r) => {
      const v = r?.[c.key];
      return typeof v === "number" || (typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v.trim()));
    });
    if (nums.length >= Math.max(1, Math.floor(rows.length * 0.5)) && !c.key.includes("id")) {
      return c.key;
    }
  }
  return "";
}

export function OperationsStatsCharts({
  tableIds,
  customTables = [],
  financeRole = "finance_admin",
  refreshTick = 0,
}: {
  tableIds: string[];
  customTables?: CustomStudioTableSummary[];
  financeRole?: string;
  refreshTick?: number;
}) {
  const [datasets, setDatasets] = useState<DatasetOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const loadDatasets = useCallback(async () => {
    setLoading(true);
    try {
      const out: DatasetOption[] = [];
      const sysDefs = tableIds
        .map((id) => READ_ONLY_TABLES.find((t) => t.id === id))
        .filter((t): t is NonNullable<typeof t> => Boolean(t));

      await Promise.all(
        sysDefs.map(async (def) => {
          try {
            const data =
              def.service === "finance"
                ? await financeFetch<any>(def.endpoint, financeRole)
                : await apiFetch<any>(def.endpoint);
            const rows = def.extractRows(data) || [];
            out.push({ id: def.id, label: def.label, columns: def.columns, rows });
          } catch {
            // skip
          }
        })
      );

      await Promise.all(
        customTables.map(async (ct) => {
          try {
            const res = await apiFetch<any>(`/api/v1/studio/page-tables/${ct.id}/rows`);
            const rows = (res?.rows || []).map((r: any) => ({ ...(r.data || {}), status: r.status || r.data?.status }));
            out.push({
              id: `custom:${ct.id}`,
              label: ct.name,
              isCustom: true,
              columns: ct.columns.map((c) => ({ key: c.key, label: c.label })),
              rows,
            });
          } catch {
            // skip
          }
        })
      );

      setDatasets(out);
      setSelectedId((prev) => (prev && out.some((d) => d.id === prev) ? prev : out[0]?.id || ""));
    } finally {
      setLoading(false);
    }
  }, [tableIds, customTables, financeRole]);

  useEffect(() => {
    loadDatasets();
  }, [loadDatasets, refreshTick]);

  const activeDs = useMemo(
    () => datasets.find((d) => d.id === selectedId) || datasets[0] || null,
    [datasets, selectedId]
  );

  const chartData = useMemo(() => {
    if (!activeDs || activeDs.rows.length === 0) {
      return { pie: [], bar: [], groupLabel: "", numLabel: "", totalSum: 0 };
    }
    const gKey = guessGroupKey(activeDs.columns, activeDs.rows);
    const nKey = guessNumericKey(activeDs.columns, activeDs.rows);
    const groupLabel = activeDs.columns.find((c) => c.key === gKey)?.label || gKey;
    const numLabel = activeDs.columns.find((c) => c.key === nKey)?.label || "Say";

    const countMap = new Map<string, number>();
    const sumMap = new Map<string, number>();
    let totalSum = 0;

    for (const r of activeDs.rows) {
      const gVal = String(r?.[gKey] ?? "Digər").trim() || "Digər";
      countMap.set(gVal, (countMap.get(gVal) || 0) + 1);
      if (nKey) {
        const num = Number(String(r?.[nKey] ?? 0).replace(",", "."));
        if (Number.isFinite(num)) {
          totalSum += num;
          sumMap.set(gVal, (sumMap.get(gVal) || 0) + num);
        }
      }
    }

    const pie = Array.from(countMap.entries())
      .map(([name, value]) => ({ name: name.slice(0, 24), value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);

    const bar = pie.map((p) => ({
      name: p.name.slice(0, 16),
      value: nKey ? Math.round((sumMap.get(p.name) || 0) * 100) / 100 : p.value,
      count: p.value,
    }));

    return { pie, bar, groupLabel, numLabel, totalSum: Math.round(totalSum * 100) / 100 };
  }, [activeDs]);

  if (!loading && datasets.length === 0) return null;

  return (
    <div className="uyol-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#ECECF2] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[9px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-[14px] font-bold text-[#1E1E1E]">Canlı Statistika &amp; Qrafik Analizi</h4>
            <p className="text-[11px] text-[#555555]">
              Bu bölmənin real verilənlər bazası əsasında avtomatik qurulan bölgü və müqayisə qrafikləri
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {datasets.length > 1 &&
            datasets.map((ds) => (
              <button
                key={ds.id}
                type="button"
                onClick={() => setSelectedId(ds.id)}
                className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold cursor-pointer transition-colors ${
                  ds.id === activeDs?.id
                    ? "bg-[#1E1E1E] text-[#DDF32C]"
                    : "bg-[#F2F2F7] text-[#444444] hover:bg-[#E4E6EE]"
                }`}
              >
                {ds.label.replace(/ Cədvəli$/i, "")} ({ds.rows.length})
              </button>
            ))}
          <button
            type="button"
            onClick={loadDatasets}
            className="uyol-btn-secondary p-1.5 cursor-pointer"
            title="Qrafikləri yenilə"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-8 text-center text-[12px] text-[#666666]">Qrafiklər hazırlanır...</div>
      ) : !activeDs || activeDs.rows.length === 0 ? (
        <div className="py-6 text-center text-[12px] text-[#666666]">
          Seçilmiş cədvəldə qrafik qurmaq üçün hələ məlumat yoxdur.
        </div>
      ) : (
        <div className="space-y-3">
          {/* Quick Mini KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-[10px] bg-[#F8FAFC] border border-[#E6EAF2] px-3 py-2">
              <div className="text-[10.5px] font-semibold text-[#64748B]">Ümumi Qeyd</div>
              <div className="text-[18px] font-extrabold text-[#0F172A]">{activeDs.rows.length}</div>
            </div>
            <div className="rounded-[10px] bg-[#F8FAFC] border border-[#E6EAF2] px-3 py-2">
              <div className="text-[10.5px] font-semibold text-[#64748B]">Qrup Sayı ({chartData.groupLabel})</div>
              <div className="text-[18px] font-extrabold text-[#0284C7]">{chartData.pie.length}</div>
            </div>
            <div className="rounded-[10px] bg-[#F8FAFC] border border-[#E6EAF2] px-3 py-2">
              <div className="text-[10.5px] font-semibold text-[#64748B]">Ən Çox Görünən</div>
              <div className="text-[13px] font-bold text-[#1E1E1E] truncate mt-1">
                {chartData.pie[0]?.name || "—"} ({chartData.pie[0]?.value || 0})
              </div>
            </div>
            <div className="rounded-[10px] bg-[#1E1E1E] text-white px-3 py-2">
              <div className="text-[10.5px] font-semibold text-[#DDF32C] truncate">
                Cəmi ({chartData.numLabel})
              </div>
              <div className="text-[17px] font-extrabold text-white">
                {chartData.totalSum > 0
                  ? chartData.totalSum.toLocaleString("az-AZ", { maximumFractionDigits: 2 })
                  : activeDs.rows.length}
              </div>
            </div>
          </div>

          {/* 2 Responsive Recharts Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Donut Chart */}
            <div className="rounded-[12px] border border-[#ECECF2] bg-[#FCFCFC] p-3.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
                  <PieChartIcon className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>{chartData.groupLabel} üzrə bölgü</span>
                </span>
                <span className="text-[10.5px] text-[#64748B]">{activeDs.rows.length} qeyd</span>
              </div>
              <div className="h-[220px] w-full flex items-center">
                <div className="w-3/5 h-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartData.pie}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={78}
                        paddingAngle={2}
                      >
                        {chartData.pie.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="w-2/5 space-y-1.5 pl-2 max-h-[200px] overflow-y-auto">
                  {chartData.pie.map((p, idx) => (
                    <div key={p.name} className="flex items-center justify-between gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        <span className="truncate text-[#334155]">{p.name}</span>
                      </span>
                      <b className="text-[#0F172A] shrink-0">{p.value}</b>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Bar Chart */}
            <div className="rounded-[12px] border border-[#ECECF2] bg-[#FCFCFC] p-3.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>{chartData.numLabel} müqayisəsi</span>
                </span>
                <span className="text-[10.5px] text-[#64748B]">{chartData.groupLabel}</span>
              </div>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData.bar} margin={{ top: 8, right: 10, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EAECEF" />
                    <XAxis dataKey="name" tick={{ fontSize: 10.5, fill: "#475569" }} />
                    <YAxis tick={{ fontSize: 10.5, fill: "#475569" }} />
                    <Tooltip />
                    <Bar dataKey="value" name={chartData.numLabel} radius={[6, 6, 0, 0]}>
                      {chartData.bar.map((_, idx) => (
                        <Cell key={idx} fill={idx === 0 ? "#1E1E1E" : CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

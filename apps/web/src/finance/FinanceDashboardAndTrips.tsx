"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Landmark,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { financeFetch } from "@/lib/api";
import { useCompanyContext } from "@/erp/CompanyContext";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";
import { ErpLinkButton } from "@/erp/ErpNavigationContext";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";

export function fmtMoney(val: string | number | null | undefined, curr = "AZN") {
  const n = Number(val ?? 0);
  const sym = curr === "AZN" ? "₼" : curr === "USD" ? "$" : curr === "EUR" ? "€" : curr === "GBP" ? "£" : curr === "TRY" ? "₺" : curr === "RUB" ? "₽" : curr;
  return `${n.toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${sym}`;
}

export function FinanceRoleBanner({
  role,
  onChangeRole,
}: {
  role: string;
  onChangeRole: (r: string) => void;
}) {
  const roles = [
    { id: "finance_admin", label: "Maliyyə Direktoru (Tam)" },
    { id: "accountant", label: "Baş Mühasib" },
    { id: "operations_manager", label: "Əməliyyat Meneceri (Bank gizli)" },
  ];
  return (
    <div className="uyol-card px-4 py-2.5 mb-4 flex flex-wrap items-center justify-between gap-2 bg-[#1E1E1E] text-[#F2F2F2] border-[#1E1E1E]">
      <div className="text-[12px] flex items-center gap-2">
        <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] font-semibold text-[10.5px]">
          RBAC Aktiv
        </span>
        <span>Aktiv Maliyyə Rolu (icazələri canlı yoxlamaq üçün dəyişin):</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {roles.map((r) => (
          <button
            key={r.id}
            onClick={() => onChangeRole(r.id)}
            className={`px-3 py-1 rounded-full text-[11.5px] cursor-pointer transition-colors ${
              role === r.id
                ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                : "bg-white/10 text-[#F2F2F2] hover:bg-white/20"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 1: Maliyyə Paneli (Dashboard)
// ============================================================================
export function FinanceDashboardView({
  role,
  onNavigate,
}: {
  role: string;
  onNavigate: (tab: string) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const { activeCompany, companies } = useCompanyContext();

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await financeFetch<any>("/api/v1/finance/dashboard", role);
      setData(res);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <div className="uyol-card p-8 text-center text-[13px]">Maliyyə paneli yüklənir...</div>;
  if (err) return <div className="uyol-card p-6 text-red-700 text-[13px]">Xəta: {err}</div>;
  if (!data) return null;

  const k = data.kpis;
  const tr = data.treasury;
  const ic = data.intercompany;

  return (
    <div className="space-y-4">
      {/* Multi-Company Holding / Inter-company Elimination Indicator */}
      {companies.length > 1 && ic && (
        <div className="p-3.5 rounded-[12px] bg-[#F0F9FF] border border-[#BAE6FD] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#0C4A6E]">
          <div>
            {activeCompany ? (
              <>
                <b>Tək Şirkət Görünüşü: {activeCompany.name} ({activeCompany.code})</b>
                {(Number(ic.company_internal_revenue_azn || 0) > 0 || Number(ic.company_internal_cost_azn || 0) > 0) && (
                  <span>
                    {" "}· Daxili (Inter-company) gəlir: <b>{fmtMoney(ic.company_internal_revenue_azn)}</b> · xərc:{" "}
                    <b>{fmtMoney(ic.company_internal_cost_azn)}</b>
                  </span>
                )}
              </>
            ) : (
              <>
                <b>🏢 Holdinq Konsolidə Görünüşü ({companies.length} hüquqi şəxs)</b>
                {Number(ic.eliminated_azn || 0) > 0 && (
                  <span>
                    {" "}· Şirkətlərarası <b>{fmtMoney(ic.eliminated_azn)}</b> daxili dövriyyə avtomatik çıxılıb (Inter-company Elimination ✓)
                  </span>
                )}
              </>
            )}
          </div>
          {ic.entries_count > 0 && (
            <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#7DD3FC] text-[#0369A1] font-bold text-[11px]">
              {ic.entries_count} daxili əməliyyat
            </span>
          )}
        </div>
      )}

      {/* Cash Gap & Low Margin Critical Alerts */}
      {tr?.visible && tr?.has_cash_gap && tr?.first_cash_gap && (
        <div className="p-4 rounded-[12px] bg-red-50 border border-red-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-[12.5px] text-red-900">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Kassa Kəsiri (Cash Gap) Xəbərdarlığı!</div>
              <div>
                <b>{tr.first_cash_gap.date}</b> tarixində «{tr.first_cash_gap.title}» ödənişi zamanı{" "}
                <b>{fmtMoney(tr.first_cash_gap.deficit_azn)}</b> kassa çatışmazlığı proqnozlaşdırılır.
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate("treasury")}
            className="uyol-btn-dark px-3.5 py-2 text-[12px] cursor-pointer"
          >
            Ödəniş Təqviminə Baxın
          </button>
        </div>
      )}

      {data.low_margin_alerts?.length > 0 && (
        <div className="p-3.5 rounded-[12px] bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[12.5px] text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <b>{data.low_margin_alerts.length} reys</b> təyin olunmuş minimum marja həddindən aşağıdır (
              {data.low_margin_alerts.map((a: any) => `${a.shipment_code}: ${Number(a.margin_pct).toFixed(1)}%`).join(", ")}).
            </span>
          </div>
          <button
            onClick={() => onNavigate("trips")}
            className="uyol-btn-secondary px-3 py-1.5 text-[12px] cursor-pointer"
          >
            Reys P&amp;L-ə Keçin
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A] flex items-center justify-between">
            <span>Ümumi Reys Gəliri (AZN)</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{fmtMoney(k.total_revenue_azn)}</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">
            Maya dəyəri: <b>{fmtMoney(k.total_cost_azn)}</b> · {k.trips_count} reys
          </div>
        </div>

        <div className="uyol-card p-4 bg-[#1E1E1E] text-[#F2F2F2] border-[#1E1E1E]">
          <div className="text-[11.5px] text-[#CCCCCC] flex items-center justify-between">
            <span>Xalis Mənfəət &amp; Orta Marja</span>
            <TrendingUp className="w-4 h-4 text-[#DDF32C]" />
          </div>
          <div className="text-[22px] font-bold text-[#DDF32C] mt-1">{fmtMoney(k.net_profit_azn)}</div>
          <div className="text-[11px] text-[#F2F2F2]/80 mt-1">
            Orta Marja: <b>{Number(k.avg_margin_pct).toFixed(1)}%</b> · FX fərqi:{" "}
            <b>{fmtMoney(k.total_realized_fx_azn)}</b>
          </div>
        </div>

        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A] flex items-center justify-between">
            <span>Debitor Borclar (AR — Müştərilər)</span>
            <ArrowDownRight className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{fmtMoney(k.total_ar_azn)}</div>
          <div className="text-[11px] text-red-700 font-medium mt-1">
            Vaxtı keçmiş AR: {fmtMoney(k.overdue_ar_azn)}
          </div>
        </div>

        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A] flex items-center justify-between">
            <span>Kreditor Borclar (AP — Daşıyıcılar)</span>
            <ArrowUpRight className="w-4 h-4 text-orange-600" />
          </div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{fmtMoney(k.total_ap_azn)}</div>
          <div className="text-[11px] text-orange-700 font-medium mt-1">
            Vaxtı keçmiş AP: {fmtMoney(k.overdue_ap_azn)} · Avtopark: {fmtMoney(k.total_fleet_expenses_azn)}
          </div>
        </div>
      </div>

      {/* Chart + Bank/Cash Balances */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="uyol-card p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-[14px] font-semibold text-[#1E1E1E]">Aylıq Gəlir, Maya Dəyəri və Xalis Mənfəət (AZN)</h3>
              <p className="text-[11.5px] text-[#3A3A3A]">Bütün reyslər üzrə tarixə görə AZN ekvivalenti</p>
            </div>
            <button onClick={load} className="uyol-btn-secondary px-2.5 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Yeniləyin
            </button>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthly_chart || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue_azn" name="Gəlir (AZN)" fill="#1E1E1E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="cost_azn" name="Xərc (AZN)" fill="#9CA3AF" radius={[6, 6, 0, 0]} />
                <Bar dataKey="profit_azn" name="Mənfəət (AZN)" fill="#DDF32C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="uyol-card p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[14px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
                <Landmark className="w-4 h-4" /> Bank və Kassa Qalıqları
              </h3>
            </div>

            {tr?.visible ? (
              <div className="space-y-2.5">
                <div className="p-3 rounded-[10px] bg-[#DDF32C] text-[#1E1E1E]">
                  <div className="text-[11px] font-medium">Ümumi Pul Vəsaiti (AZN Ekvivalenti)</div>
                  <div className="text-[20px] font-bold">{fmtMoney(tr.total_cash_azn)}</div>
                </div>
                {(tr.accounts || []).map((acc: any) => (
                  <div key={acc.id} className="p-2.5 rounded-[10px] border border-[#E6E6E6] flex items-center justify-between text-[12px]">
                    <div>
                      <div className="font-medium text-[#1E1E1E]">{acc.name}</div>
                      <div className="text-[10.5px] text-[#3A3A3A]">
                        {acc.account_type === "cash" ? "Nağd Kassa" : "Bank Hesabı"} · {acc.currency}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold text-[#1E1E1E]">{fmtMoney(acc.current_balance, acc.currency)}</div>
                      {acc.currency !== "AZN" && (
                        <div className="text-[10.5px] text-[#3A3A3A]">≈ {fmtMoney(acc.current_balance_azn)}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 rounded-[12px] bg-[#F2F2F7] text-center space-y-2">
                <Lock className="w-7 h-7 mx-auto text-[#1E1E1E]" />
                <div className="text-[13px] font-semibold text-[#1E1E1E]">Giriş Məhdudlaşdırılıb (RBAC)</div>
                <p className="text-[11.5px] text-[#3A3A3A]">{tr?.restricted_reason}</p>
              </div>
            )}
          </div>

          {tr?.visible && (
            <button
              onClick={() => onNavigate("treasury")}
              className="uyol-btn-primary w-full py-2 mt-3 text-[12px] cursor-pointer"
            >
              Ödəniş Qeydə Alın &amp; Təqvimə Baxın
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 2: Reys Rentabelliyi (Trip P&L / Job Costing)
// ============================================================================
export function FinanceTripPnlView({
  role,
  onNotify,
  sectionMode,
}: {
  role: string;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const tripSchema = useDynamicColumns("finance", "finance_trips");
  const [trips, setTrips] = useState<any[]>([]);
  const [threshold, setThreshold] = useState("12.00");
  const [meta, setMeta] = useState<{ revenue_categories: string[]; cost_categories: string[] }>({
    revenue_categories: [],
    cost_categories: [],
  });
  const [selectedTrip, setSelectedTrip] = useState<any>(null);
  const [showNewTrip, setShowNewTrip] = useState(false);
  const [lowMarginOnly, setLowMarginOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Add item form state
  const [itemSide, setItemSide] = useState<"revenue" | "cost">("cost");
  const [itemCategory, setItemCategory] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemAmt, setItemAmt] = useState("");
  const [itemCurr, setItemCurr] = useState("AZN");
  const [itemVat, setItemVat] = useState("vat_0");

  // New trip form
  const [newCode, setNewCode] = useState("");
  const [newRoute, setNewRoute] = useState("");
  const [newCustomer, setNewCustomer] = useState("");
  const [newCarrier, setNewCarrier] = useState("UYOL Parkı");
  const [newPlate, setNewPlate] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [listRes, metaRes] = await Promise.all([
        financeFetch<any>(`/api/v1/finance/trips?low_margin_only=${lowMarginOnly}`, role),
        financeFetch<any>("/api/v1/finance/trips/meta", role),
      ]);
      setTrips(listRes.trips || []);
      setThreshold(listRes.low_margin_threshold_pct || "12.00");
      setMeta(metaRes);
      if (!itemCategory && metaRes.cost_categories?.length) {
        setItemCategory(metaRes.cost_categories[0]);
      }
    } catch (e: any) {
      setErr(e.message || "Reys məlumatları yüklənə bilmədi.");
    } finally {
      setLoading(false);
    }
  }, [lowMarginOnly, role]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSyncLogistics = async () => {
    try {
      const res = await financeFetch<any>("/api/v1/finance/trips/sync-from-logistics", role, { method: "POST" });
      onNotify(`Lojistika servisindən ${res.synced_count} yeni reys sinxronlaşdırıldı.`);
      await load();
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrip) return;
    try {
      const updated = await financeFetch<any>(`/api/v1/finance/trips/${selectedTrip.id}/items`, role, {
        method: "POST",
        body: JSON.stringify({
          side: itemSide,
          category: itemCategory || (itemSide === "revenue" ? meta.revenue_categories[0] : meta.cost_categories[0]),
          description: itemDesc,
          amount_orig: itemAmt,
          currency: itemCurr,
          vat_mode: itemVat,
        }),
      });
      setSelectedTrip(updated);
      setItemDesc("");
      setItemAmt("");
      onNotify("Reys maliyyə maddəsi əlavə edildi və rentabellik yeniləndi.");
      await load();
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!selectedTrip) return;
    try {
      await financeFetch(`/api/v1/finance/trips/${selectedTrip.id}/items/${itemId}`, role, { method: "DELETE" });
      const refreshed = await financeFetch<any>(`/api/v1/finance/trips/${selectedTrip.id}`, role);
      setSelectedTrip(refreshed);
      await load();
      onNotify("Maddə silindi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleTogglePod = async (trip: any) => {
    try {
      const updated = await financeFetch<any>(`/api/v1/finance/trips/${trip.id}/pod`, role, {
        method: "PATCH",
        body: JSON.stringify({
          pod_uploaded: !trip.pod_uploaded,
          pod_document_ref: !trip.pod_uploaded ? `POD-${trip.shipment_code}.pdf` : "",
        }),
      });
      setSelectedTrip(updated);
      await load();
      onNotify(`${trip.shipment_code} üçün POD statusu yeniləndi.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await financeFetch<any>("/api/v1/finance/trips", role, {
        method: "POST",
        body: JSON.stringify({
          shipment_code: newCode,
          route_label: newRoute,
          customer_name: newCustomer,
          carrier_name: newCarrier,
          vehicle_plate: newPlate,
        }),
      });
      setShowNewTrip(false);
      setNewCode("");
      setNewRoute("");
      setNewCustomer("");
      setNewPlate("");
      await load();
      setSelectedTrip(created);
      onNotify(`Yeni reys maliyyə kartı yaradıldı: ${created.shipment_code}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {err && (
        <div className="p-3.5 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12.5px] flex items-center justify-between">
          <span>Xəta: {err}</span>
          <button onClick={load} className="uyol-btn-secondary px-3 py-1 text-[11.5px] cursor-pointer">Yenidən cəhd edin</button>
        </div>
      )}
      {loading && trips.length === 0 && !err && (
        <div className="uyol-card p-6 text-center text-[12.5px]">Reys rentabelliyi yüklənir...</div>
      )}
      {!isTableOnly && (
        <>
          <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Reys və Sifariş üzrə Rentabellik (Job Costing &amp; P&amp;L)</h3>
              <p className="text-[11.5px] text-[#3A3A3A]">
                Minimum marja həddi: <b>{Number(threshold).toFixed(1)}%</b> — aşağı düşən və ya zərərli reyslər avtomatik işarələnir.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isOpsOnly && (
                <button
                  onClick={() => setLowMarginOnly(!lowMarginOnly)}
                  className={`px-3 py-1.5 rounded-[10px] text-[12px] cursor-pointer ${
                    lowMarginOnly ? "bg-red-600 text-white font-medium" : "uyol-btn-secondary"
                  }`}
                >
                  Yalnız Aşağı Marja / Zərər
                </button>
              )}
              <button onClick={handleSyncLogistics} className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
                <RefreshCw className="w-3.5 h-3.5" /> Lojistikadan Sinxronizasiya
              </button>
              <ErpLinkButton target={{ area: "work", tab: "road_trips" }}>Reyslər</ErpLinkButton>
              <ErpLinkButton target={{ area: "work", tab: "log_expenses" }}>Əlavə Xərclər</ErpLinkButton>
              <ErpLinkButton target={{ area: "work", tab: "fin_invoices" }}>Faktura Yaz</ErpLinkButton>
              {!isOpsOnly && <SchemaManageButton schema={tripSchema} tableTitle="Reys Rentabelliyi (Trip P&L)" />}
              <button onClick={() => setShowNewTrip(true)} className="uyol-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Yeni Reys Kartı
              </button>
            </div>
          </div>

          {isOpsOnly && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Ümumi Reys Sayı</div>
                  <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">{trips.length}</div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Ümumi Gəlir</div>
                  <div className="text-[22px] font-extrabold text-emerald-700 mt-1">
                    {fmtMoney(trips.reduce((s, t) => s + Number(t.total_revenue_azn || 0), 0))}
                  </div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Xalis Mənfəət</div>
                  <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">
                    {fmtMoney(trips.reduce((s, t) => s + Number(t.net_profit_azn || 0), 0))}
                  </div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Aşağı Marja / Zərər</div>
                  <div className="text-[22px] font-extrabold text-red-600 mt-1">
                    {trips.filter((t) => t.low_margin_alert || t.is_loss).length}
                  </div>
                </div>
              </div>
              <SplitTableRedirectCard
                title="Reys Rentabelliyi (P&L) Cədvəli"
                count={trips.length}
                tableId="fin_trips_tbl"
                description="Bütün reyslərin gəlir/xərc detalları, aşağı marja filtri və P&L redaktəsi «Cədvəl hissəsi»-ndədir."
              />
            </>
          )}
        </>
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        {isTableOnly && (
          <div className="px-4 py-3 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[13.5px] text-[#1E1E1E]">Reys Rentabelliyi (P&amp;L) Cədvəli ({trips.length})</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setLowMarginOnly(!lowMarginOnly)}
                className={`px-3 py-1.5 rounded-[10px] text-[12px] cursor-pointer ${
                  lowMarginOnly ? "bg-red-600 text-white font-medium" : "uyol-btn-secondary"
                }`}
              >
                Yalnız Aşağı Marja / Zərər
              </button>
              <SchemaManageButton schema={tripSchema} tableTitle="Reys Rentabelliyi (Trip P&L)" />
            </div>
          </div>
        )}
        <table className="w-full text-left text-[12.5px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11.5px]">
            <tr>
              <th className="px-4 py-3">Sifariş / Reys</th>
              <th className="px-4 py-3">Marşrut &amp; Müştəri</th>
              <th className="px-4 py-3">POD</th>
              <th className="px-4 py-3 text-right">Gəlir (AZN)</th>
              <th className="px-4 py-3 text-right">Maya Dəyəri (AZN)</th>
              <th className="px-4 py-3 text-right">Xalis Mənfəət</th>
              <th className="px-4 py-3 text-right">Marja %</th>
              <SchemaThCells schema={tripSchema} className="px-4 py-3" />
              <th className="px-4 py-3 text-center">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {trips.map((t) => (
              <tr
                key={t.id}
                className={`cursor-pointer hover:bg-[#F2F2F7] transition-colors ${
                  t.low_margin_alert ? "bg-red-50/60" : ""
                }`}
              >
                <td className="px-4 py-3 font-semibold text-[#1E1E1E]">
                  <div>{t.shipment_code}</div>
                  <div className="text-[10.5px] font-normal text-[#3A3A3A]">{t.trip_date} · {t.vehicle_plate || t.transport_mode}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-[#1E1E1E]">{t.route_label}</div>
                  <div className="text-[11px] text-[#3A3A3A]">{t.customer_name} · {t.carrier_name}</div>
                </td>
                <td className="px-4 py-3">
                  {t.pod_uploaded ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-medium">
                      <CheckCircle2 className="w-3 h-3" /> POD Var
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10.5px] font-medium">
                      <AlertTriangle className="w-3 h-3" /> POD Yoxdur
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-medium text-emerald-700">{fmtMoney(t.total_revenue_azn)}</td>
                <td className="px-4 py-3 text-right font-medium text-[#3A3A3A]">{fmtMoney(t.total_cost_azn)}</td>
                <td className={`px-4 py-3 text-right font-bold ${Number(t.net_profit_azn) < 0 ? "text-red-700" : "text-[#1E1E1E]"}`}>
                  {fmtMoney(t.net_profit_azn)}
                </td>
                <td className="px-4 py-3 text-right">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      t.is_loss
                        ? "bg-red-600 text-white"
                        : t.low_margin_alert
                          ? "bg-amber-200 text-amber-950"
                          : "bg-[#DDF32C] text-[#1E1E1E]"
                    }`}
                  >
                    {t.low_margin_alert && <AlertTriangle className="w-3 h-3" />}
                    {Number(t.margin_pct).toFixed(1)}%
                  </span>
                </td>
                <td onClick={(e) => e.stopPropagation()} className="p-0 contents">
                  <SchemaTdCells schema={tripSchema} rowId={t.id} className="px-4 py-3" />
                </td>
                <td className="px-4 py-3 text-center">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedTrip(t);
                    }}
                    className="uyol-btn-secondary px-2.5 py-1 text-[11px] cursor-pointer"
                  >
                    Gəlir / Xərc ({t.items_count})
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {/* Trip P&L Detail & Add Item Modal */}
      {selectedTrip && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div>
                <div className="text-[15px] font-semibold">
                  Reys Maliyyə Kartı: {selectedTrip.shipment_code} — {selectedTrip.route_label}
                </div>
                <div className="text-[11px] text-[#CCCCCC]">
                  Müştəri: {selectedTrip.customer_name} · Daşıyıcı: {selectedTrip.carrier_name}
                </div>
              </div>
              <button onClick={() => setSelectedTrip(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Summary Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-[10px] bg-emerald-50 border border-emerald-200">
                  <div className="text-[11px] text-emerald-800">Ümumi Gəlir</div>
                  <div className="text-[16px] font-bold text-emerald-900">{fmtMoney(selectedTrip.total_revenue_azn)}</div>
                </div>
                <div className="p-3 rounded-[10px] bg-[#F2F2F7] border border-[#E6E6E6]">
                  <div className="text-[11px] text-[#3A3A3A]">Ümumi Maya Dəyəri</div>
                  <div className="text-[16px] font-bold text-[#1E1E1E]">{fmtMoney(selectedTrip.total_cost_azn)}</div>
                </div>
                <div className="p-3 rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2]">
                  <div className="text-[11px] text-[#CCCCCC]">Xalis Mənfəət</div>
                  <div className="text-[16px] font-bold text-[#DDF32C]">{fmtMoney(selectedTrip.net_profit_azn)}</div>
                </div>
                <div className={`p-3 rounded-[10px] border ${selectedTrip.low_margin_alert ? "bg-red-50 border-red-300" : "bg-[#DDF32C] border-[#DDF32C]"}`}>
                  <div className="text-[11px] text-[#1E1E1E]">Marja %</div>
                  <div className="text-[16px] font-bold text-[#1E1E1E]">{Number(selectedTrip.margin_pct).toFixed(2)}%</div>
                </div>
              </div>

              {/* POD Control */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-[10px] bg-[#F2F2F7] text-[12px]">
                <span>
                  Çatdırılma Təsdiqi (POD):{" "}
                  <b>{selectedTrip.pod_uploaded ? `Yüklənib (${selectedTrip.pod_document_ref})` : "Yüklənməyib — satış fakturasında xəbərdarlıq/blok yaranacaq"}</b>
                </span>
                <button onClick={() => handleTogglePod(selectedTrip)} className="uyol-btn-dark px-3 py-1 text-[11.5px] cursor-pointer">
                  {selectedTrip.pod_uploaded ? "POD-u Ləğv Et" : "POD Yükləndi İşarələ"}
                </button>
              </div>

              {/* Add Revenue / Cost Item Form */}
              {selectedTrip.status !== "closed" && (
                <form onSubmit={handleAddItem} className="p-3.5 rounded-[12px] border border-[#E6E6E6] bg-white space-y-2.5">
                  <div className="text-[12.5px] font-semibold text-[#1E1E1E]">Yeni Gəlir və ya Xərc Maddəsi Əlavə Edin</div>
                  <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-[12px]">
                    <select
                      value={itemSide}
                      onChange={(e) => {
                        const s = e.target.value as "revenue" | "cost";
                        setItemSide(s);
                        setItemCategory(s === "revenue" ? meta.revenue_categories[0] || "" : meta.cost_categories[0] || "");
                      }}
                      className="uyol-input px-2.5 py-2"
                    >
                      <option value="revenue">Gəlir (+)</option>
                      <option value="cost">Xərc (−)</option>
                    </select>
                    <select
                      value={itemCategory}
                      onChange={(e) => setItemCategory(e.target.value)}
                      className="uyol-input px-2.5 py-2 sm:col-span-2"
                    >
                      {(itemSide === "revenue" ? meta.revenue_categories : meta.cost_categories).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <input
                      value={itemDesc}
                      onChange={(e) => setItemDesc(e.target.value)}
                      placeholder="Təsvir (məs: Demurrage, Yanacaq)"
                      className="uyol-input px-2.5 py-2 sm:col-span-3"
                      required
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={itemAmt}
                      onChange={(e) => setItemAmt(e.target.value)}
                      placeholder="Məbləğ"
                      className="uyol-input px-2.5 py-2 sm:col-span-2"
                      required
                    />
                    <select value={itemCurr} onChange={(e) => setItemCurr(e.target.value)} className="uyol-input px-2.5 py-2">
                      {["AZN", "USD", "EUR", "TRY", "RUB", "GBP"].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select value={itemVat} onChange={(e) => setItemVat(e.target.value)} className="uyol-input px-2.5 py-2">
                      <option value="vat_0">ƏDV 0%</option>
                      <option value="vat_18">ƏDV 18%</option>
                      <option value="vat_exempt">ƏDV-siz</option>
                    </select>
                    <button type="submit" className="uyol-btn-primary py-2 sm:col-span-2 cursor-pointer">
                      Əlavə Edin
                    </button>
                  </div>
                </form>
              )}

              {/* Existing Items Table */}
              <div className="border border-[#E6E6E6] rounded-[10px] overflow-hidden">
                <table className="w-full text-left text-[12px]">
                  <thead className="bg-[#F2F2F7] text-[#333333]">
                    <tr>
                      <th className="px-3 py-2">Növ</th>
                      <th className="px-3 py-2">Kateqoriya &amp; Təsvir</th>
                      <th className="px-3 py-2 text-right">Orijinal</th>
                      <th className="px-3 py-2 text-right">Məzənnə</th>
                      <th className="px-3 py-2 text-right">AZN</th>
                      <th className="px-3 py-2 text-center">Sil</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E6E6]">
                    {(selectedTrip.items || []).map((it: any) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${it.side === "revenue" ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                            {it.side === "revenue" ? "Gəlir" : "Xərc"}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-[#1E1E1E]">{it.category}</div>
                          <div className="text-[11px] text-[#3A3A3A]">{it.description}</div>
                        </td>
                        <td className="px-3 py-2 text-right">{fmtMoney(it.amount_orig, it.currency)}</td>
                        <td className="px-3 py-2 text-right font-mono text-[11px]">{it.exchange_rate_snapshot}</td>
                        <td className="px-3 py-2 text-right font-semibold">{fmtMoney(it.amount_azn)}</td>
                        <td className="px-3 py-2 text-center">
                          {selectedTrip.status !== "closed" && (
                            <button onClick={() => handleDeleteItem(it.id)} className="text-red-600 hover:text-red-800 cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create New Trip Card Modal */}
      {showNewTrip && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateTrip} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni Reys Maliyyə Kartı</h4>
              <button type="button" onClick={() => setShowNewTrip(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <input value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="Sifariş Kodu (məs: UY-2026-019)" className="uyol-input w-full px-3 py-2" required />
              <input value={newRoute} onChange={(e) => setNewRoute(e.target.value)} placeholder="Marşrut (məs: Bakı → Mersin)" className="uyol-input w-full px-3 py-2" required />
              <input value={newCustomer} onChange={(e) => setNewCustomer(e.target.value)} placeholder="Müştəri adı" className="uyol-input w-full px-3 py-2" required />
              <input value={newCarrier} onChange={(e) => setNewCarrier(e.target.value)} placeholder="Daşıyıcı" className="uyol-input w-full px-3 py-2" />
              <input value={newPlate} onChange={(e) => setNewPlate(e.target.value)} placeholder="TIR / Maşın nömrəsi" className="uyol-input w-full px-3 py-2" />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Yaradın</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Download,
  FileText,
  MessageCircle,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Star,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, downloadApiFile } from "@/lib/api";
import { ErpLinkButton } from "@/erp/ErpNavigationContext";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";
import { useCompanyContext } from "@/erp/CompanyContext";
import {
  DynamicTargetInputs,
  SchemaManageButton,
  SchemaTdCells,
  SchemaThCells,
  useDynamicColumns,
  useTargetFormDynamicColumns,
} from "@/components/data-grid/UniversalDynamicColumns";

function fmtMoney(v: string | number | undefined, curr = "AZN") {
  const sym = curr === "AZN" ? "₼" : curr === "USD" ? "$" : curr === "EUR" ? "€" : curr;
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${sym}`;
}

// ============================================================================
// SCREEN 1: CRM İcmal Paneli (Dashboard)
// ============================================================================
export function CrmDashboardView({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { companies, activeCompany } = useCompanyContext();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const res = await apiFetch<any>("/api/v1/crm/dashboard");
      setData(res);
    } catch (e: any) {
      setErr(e.message || "CRM icmalı yüklənə bilmədi.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (err) {
    return (
      <div className="uyol-card p-5 text-red-800 flex justify-between text-[13px]">
        <span>Xəta: {err}</span>
        <button onClick={load} className="uyol-btn-secondary px-3 py-1 cursor-pointer">Yenidən cəhd edin</button>
      </div>
    );
  }
  if (!data) return <div className="uyol-card p-8 text-center text-[13px]">CRM paneli yüklənir...</div>;

  const k = data.kpis;
  return (
    <div className="space-y-4">
      {companies.length > 0 && (
        <div className="uyol-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] bg-[#1E1E1E] text-white">
          <div className="inline-flex items-center gap-2 font-semibold">
            <Building2 className="w-4 h-4 text-[#DDF32C]" />
            <span>
              {activeCompany
                ? `CRM Filtri · ${activeCompany.name} (${activeCompany.code})`
                : `CRM Holdinq İcmalı · Bütün Şirkətlər (${companies.length})`}
            </span>
          </div>
          {activeCompany?.voen && <span className="font-mono text-[11px] text-[#DDF32C]">VÖEN: {activeCompany.voen}</span>}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A] flex justify-between">
            <span>Aktiv Satış Boru Xətti (Pipeline)</span>
            <TrendingUp className="w-4 h-4 text-[#1E1E1E]" />
          </div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{fmtMoney(k.open_pipeline_azn)}</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">
            Orta təklif marjası: <b>{Number(k.avg_quote_margin_pct).toFixed(1)}%</b>
          </div>
        </div>

        <div className="uyol-card p-4 bg-[#1E1E1E] text-[#F2F2F2] border-[#1E1E1E]">
          <div className="text-[11.5px] text-[#CCCCCC]">Qazanılmış Satışlar (Won)</div>
          <div className="text-[22px] font-bold text-[#DDF32C] mt-1">{fmtMoney(k.won_revenue_azn)}</div>
          <div className="text-[11px] text-[#F2F2F2]/80 mt-1">
            Qazanılan: <b>{k.won_deals_count}</b> · Win Rate: <b>{Number(k.win_rate_pct).toFixed(0)}%</b>
          </div>
        </div>

        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A] flex justify-between">
            <span>Sosial Media Inbox &amp; ROI</span>
            <MessageCircle className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{k.open_social_threads} açıq sorğu</div>
          <div className="text-[11px] text-emerald-700 font-semibold mt-1">
            Oxunmamış: {k.unread_social_threads} · Kampaniya ROI: +{Number(k.social_roi_pct).toFixed(0)}%
          </div>
        </div>

        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A] flex justify-between">
            <span>Müştərilər &amp; NPS Balı</span>
            <Star className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{k.total_accounts} şirkət ({k.vip_accounts} VIP)</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">
            Orta NPS: <b>{k.avg_nps_score}/10</b> · Açıq aktivlik: <b>{k.open_activities_count}</b>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="uyol-card p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">Satış Qıfı (Funnel — AZN Ekvivalenti)</h3>
            <button onClick={() => onNavigate("deals")} className="uyol-btn-primary px-3 py-1.5 text-[11.5px] cursor-pointer">
              Kanban Lövhəsinə Keçin
            </button>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.funnel || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                <XAxis dataKey="label" tick={{ fontSize: 10.5 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value_azn" name="Dəyər (AZN)" fill="#1E1E1E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="uyol-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">Mənbə Kanalları</h3>
            <button onClick={load} className="cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /></button>
          </div>
          <div className="space-y-2">
            {(data.by_channel || []).map((c: any) => (
              <div key={c.channel} className="p-2.5 rounded-[10px] bg-[#F2F2F7] flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[#1E1E1E]">{c.channel}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold">
                  {c.count} sorğu
                </span>
              </div>
            ))}
          </div>
          <button onClick={() => onNavigate("inbox")} className="uyol-btn-dark w-full py-2 text-[12px] cursor-pointer">
            Sosial Media Inbox-a Keçin
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 2: Müştəri Bazası (Accounts & VÖEN -> Finance Sync)
// ============================================================================
export function CrmAccountsView({
  onNotify,
  sectionMode,
}: {
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const accSchema = useDynamicColumns("crm", "crm_accounts");
  const accDynamic = useTargetFormDynamicColumns("crm", "crm_account_create");
  const [accounts, setAccounts] = useState<any[]>([]);
  const [tierFilter, setTierFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const [company, setCompany] = useState("");
  const [voen, setVoen] = useState("");
  const [industry, setIndustry] = useState("İstehsal / Sənaye");
  const [tier, setTier] = useState("A-Korporativ");
  const [lanes, setLanes] = useState("İstanbul → Bakı");
  const [credit, setCredit] = useState("25000");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("+994 ");
  const [syncFin, setSyncFin] = useState(true);

  const load = useCallback(async () => {
    const qs = tierFilter ? `?tier=${encodeURIComponent(tierFilter)}` : "";
    const res = await apiFetch<any>(`/api/v1/crm/accounts${qs}`);
    setAccounts(res.accounts || []);
  }, [tierFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const reqErr = accDynamic.validateRequired();
    if (reqErr) {
      onNotify(`Xəta: ${reqErr}`);
      return;
    }
    try {
      const created = await apiFetch<any>("/api/v1/crm/accounts", {
        method: "POST",
        body: JSON.stringify({
          company_name: company,
          voen,
          industry,
          tier,
          primary_lanes: lanes,
          credit_limit_azn: credit,
          contact_name: contactName,
          contact_phone: contactPhone,
          sync_to_finance: syncFin,
        }),
      });
      if (created?.id) {
        await accDynamic.saveForRow(String(created.id));
        await accSchema.reload();
      }
      accDynamic.reset();
      setShowCreate(false);
      setCompany("");
      setVoen("");
      setContactName("");
      setContactPhone("+994 ");
      await load();
      onNotify(
        `Yeni müştəri əlavə edildi: ${created.company_name}${created.finance_synced ? " (Maliyyə servisinə kontragent kimi göndərildi!)" : ""}`
      );
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleSyncFin = async (acc: any) => {
    const res = await apiFetch<any>(`/api/v1/crm/accounts/${acc.id}/sync-finance`, { method: "POST" });
    await load();
    onNotify(res.synced ? `${acc.company_name} Maliyyə servisinə (03-finance) sinxron edildi!` : "Maliyyə servisi əlçatan olmadı.");
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Müştəri Bazası (B2B / VIP / Marşrut Profilləri)</h3>
          <p className="text-[11.5px] text-[#3A3A3A]">Şirkət profilləri, 10-rəqəmli VÖEN, kredit limiti, NPS və birbaşa Maliyyə servisi sinxronizasiyası.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isOpsOnly && (
            <select value={tierFilter} onChange={(e) => setTierFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
              <option value="">Bütün dərəcələr</option>
              <option value="VIP">VIP</option>
              <option value="A-Korporativ">A-Korporativ</option>
              <option value="B-Orta">B-Orta</option>
              <option value="Yeni">Yeni</option>
            </select>
          )}
          <button onClick={() => downloadApiFile("/api/v1/crm/accounts/export")} className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <ErpLinkButton target={{ area: "work", tab: "legal_contracts" }}>Müqavilələr</ErpLinkButton>
          <ErpLinkButton target={{ area: "work", tab: "road_new" }}>+ Yeni Reys</ErpLinkButton>
          {!isOpsOnly && <SchemaManageButton schema={accSchema} tableTitle="CRM Müştəri Bazası" />}
          <button onClick={() => setShowCreate(true)} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Yeni Müştəri
          </button>
        </div>
      </div>
      )}

      {isOpsOnly && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="uyol-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Ümumi Müştəri</div>
              <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">{accounts.length}</div>
            </div>
            <div className="uyol-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">VIP Müştəri</div>
              <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">{accounts.filter((a) => a.tier === "VIP").length}</div>
            </div>
            <div className="uyol-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Maliyyəyə Sinxron</div>
              <div className="text-[22px] font-extrabold text-emerald-700 mt-1">{accounts.filter((a) => a.finance_synced).length}</div>
            </div>
            <div className="uyol-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Ümumi Kredit Limiti</div>
              <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">
                {fmtMoney(accounts.reduce((s, a) => s + Number(a.credit_limit_azn || 0), 0))}
              </div>
            </div>
          </div>
          <SplitTableRedirectCard
            title="Müştərilər Cədvəli (VÖEN)"
            count={accounts.length}
            tableId="clients"
            description="Bütün müştəri bazası, dərəcə filtri, Maliyyə sinxronizasiyası və xüsusi sütunlar «Cədvəllər hissəsi»-ndədir."
          />
        </>
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        {isTableOnly && (
          <div className="px-4 py-3 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[13.5px] text-[#1E1E1E]">Müştərilər Bazası ({accounts.length})</span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={tierFilter} onChange={(e) => setTierFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                <option value="">Bütün dərəcələr</option>
                <option value="VIP">VIP</option>
                <option value="A-Korporativ">A-Korporativ</option>
                <option value="B-Orta">B-Orta</option>
                <option value="Yeni">Yeni</option>
              </select>
              <SchemaManageButton schema={accSchema} tableTitle="CRM Müştəri Bazası" />
            </div>
          </div>
        )}
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">Şirkət / VÖEN</th>
              <th className="px-3.5 py-3">Dərəcə &amp; Sektor</th>
              <th className="px-3.5 py-3">Əsas Marşrutlar</th>
              <th className="px-3.5 py-3">Əlaqədar Şəxs</th>
              <th className="px-3.5 py-3 text-right">Kredit Limiti</th>
              <SchemaThCells schema={accSchema} className="px-3.5 py-3" />
              <th className="px-3.5 py-3 text-right">Maliyyə (03-finance)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {accounts.map((a) => (
              <tr key={a.id} className={a.status === "churn_risk" ? "bg-amber-50/50" : ""}>
                <td className="px-3.5 py-3">
                  <div className="font-semibold text-[#1E1E1E]">{a.company_name}</div>
                  <div className="text-[10.5px] font-mono text-[#3A3A3A]">{a.account_code} · VÖEN: {a.voen || "—"}</div>
                </td>
                <td className="px-3.5 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${a.tier === "VIP" ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#F2F2F7] text-[#1E1E1E]"}`}>
                    {a.tier}
                  </span>
                  <div className="text-[10.5px] text-[#3A3A3A] mt-0.5">{a.industry} · NPS {a.nps_score}/10</div>
                </td>
                <td className="px-3.5 py-3 text-[11.5px]">{a.primary_lanes}</td>
                <td className="px-3.5 py-3">
                  <div className="font-medium">{a.contact_name || "—"}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{a.contact_phone} {a.instagram_handle ? `· ${a.instagram_handle}` : ""}</div>
                </td>
                <td className="px-3.5 py-3 text-right font-semibold">{fmtMoney(a.credit_limit_azn)}</td>
                <SchemaTdCells schema={accSchema} rowId={a.id} className="px-3.5 py-3" />
                <td className="px-3.5 py-3 text-right">
                  {a.finance_synced ? (
                    <ErpLinkButton
                      target={{ area: "work", tab: "fin_arap" }}
                      className="px-2 py-0.5 rounded-full bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[10.5px] font-semibold cursor-pointer"
                      title="Debitor / Kreditor balansına keç"
                    >
                      Sinxron ✓
                    </ErpLinkButton>
                  ) : (
                    <button onClick={() => handleSyncFin(a)} className="uyol-btn-secondary px-2.5 py-1 text-[11px] cursor-pointer">
                      Maliyyəyə Göndər
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni Lojistika Müştərisi (Account)</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Şirkət adı *" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2.5">
                <input value={voen} onChange={(e) => setVoen(e.target.value)} placeholder="VÖEN (10 rəqəm)" className="uyol-input px-3 py-2 font-mono" />
                <select value={tier} onChange={(e) => setTier(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="VIP">VIP</option>
                  <option value="A-Korporativ">A-Korporativ</option>
                  <option value="B-Orta">B-Orta</option>
                  <option value="Yeni">Yeni</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Sektor" className="uyol-input px-3 py-2" />
                <input type="number" value={credit} onChange={(e) => setCredit(e.target.value)} placeholder="Kredit limiti (AZN)" className="uyol-input px-3 py-2" />
              </div>
              <input value={lanes} onChange={(e) => setLanes(e.target.value)} placeholder="Əsas marşrutlar (məs: İstanbul → Bakı)" className="uyol-input w-full px-3 py-2" />
              <div className="grid grid-cols-2 gap-2.5">
                <input value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Əlaqədar şəxs" className="uyol-input px-3 py-2" />
                <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="Telefon / WhatsApp" className="uyol-input px-3 py-2" />
              </div>
              <label className="flex items-center gap-2 text-[11.5px] cursor-pointer">
                <input type="checkbox" checked={syncFin} onChange={(e) => setSyncFin(e.target.checked)} />
                <span>Avtomatik olaraq Maliyyə servisində (03-finance) kontragent kimi qeydiyyata al</span>
              </label>
              <DynamicTargetInputs controller={accDynamic} />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Müştərini Yaradın</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 3: Satış Qıfı — Kanban (Deals -> One-Click Logistics Shipment!)
// ============================================================================
export function CrmDealsPipelineView({ onNotify }: { onNotify: (msg: string) => void }) {
  const dealDynamic = useTargetFormDynamicColumns("crm", "crm_deal_create");
  const [deals, setDeals] = useState<any[]>([]);
  const [stages, setStages] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState("");
  const [customer, setCustomer] = useState("");
  const [origin, setOrigin] = useState("İstanbul, Türkiyə");
  const [dest, setDest] = useState("Bakı, Azərbaycan");
  const [mode, setMode] = useState("road");
  const [curr, setCurr] = useState("USD");
  const [sell, setSell] = useState("4500");
  const [buy, setBuy] = useState("3500");

  const load = useCallback(async () => {
    const res = await apiFetch<any>("/api/v1/crm/deals");
    setDeals(res.deals || []);
    setStages((res.stages || []).filter((s: any) => s.key !== "lost"));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleMove = async (dealId: string, nextStage: string) => {
    await apiFetch(`/api/v1/crm/deals/${dealId}/stage`, {
      method: "PATCH",
      body: JSON.stringify({ stage: nextStage }),
    });
    await load();
    onNotify("Sövdələşmə mərhələsi yeniləndi.");
  };

  const handleConvertShipment = async (d: any) => {
    const res = await apiFetch<any>(`/api/v1/crm/deals/${d.id}/convert-to-shipment`, { method: "POST" });
    await load();
    onNotify(`Qazanılmış sövdələşmə Lojistika servisində canlı daşımaya çevrildi: ${res.shipment_code}!`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const reqErr = dealDynamic.validateRequired();
    if (reqErr) {
      onNotify(`Xəta: ${reqErr}`);
      return;
    }
    const created = await apiFetch<any>("/api/v1/crm/deals", {
      method: "POST",
      body: JSON.stringify({
        title,
        customer_name: customer,
        origin,
        destination: dest,
        transport_mode: mode,
        currency: curr,
        sell_price_orig: sell,
        est_buy_cost_orig: buy,
      }),
    });
    if (created?.id) {
      await dealDynamic.saveForRow(String(created.id));
    }
    dealDynamic.reset();
    setShowCreate(false);
    setTitle("");
    setCustomer("");
    await load();
    onNotify("Yeni satış sövdələşməsi Kanban lövhəsinə əlavə edildi.");
  };

  const stageKeys = stages.map((s) => s.key);

  return (
    <div className="space-y-4">
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Lojistika Satış Qıfı (Kanban Pipeline)</h3>
          <p className="text-[11.5px] text-[#3A3A3A]">Hər sövdələşmədə real vaxt təxmini marja hesablanır; qazanılan sövdələşmə bir kliklə Lojistika daşımasına çevrilir.</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Yeni Sövdələşmə (Deal)
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {stages.map((st, idx) => {
          const colDeals = deals.filter((d) => d.stage === st.key);
          const colTotal = colDeals.reduce((sum, d) => sum + Number(d.sell_price_azn || 0), 0);
          return (
            <div key={st.key} className="uyol-card p-3 bg-[#F2F2F7] space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#E6E6E6] pb-2">
                <div>
                  <div className="text-[12.5px] font-bold text-[#1E1E1E]">{st.label}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{colDeals.length} ədəd · {fmtMoney(colTotal)}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold">{st.probability}%</span>
              </div>

              <div className="space-y-2.5">
                {colDeals.map((d) => (
                  <div key={d.id} className="bg-[#FCFCFC] p-3 rounded-[10px] border border-[#E6E6E6] space-y-2 text-[11.5px]">
                    <div className="flex justify-between items-start gap-1">
                      <span className="font-mono text-[10px] text-[#3A3A3A]">{d.deal_code} · {d.source_channel.toUpperCase()}</span>
                      <span className="px-1.5 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold">
                        {Number(d.margin_pct).toFixed(0)}%
                      </span>
                    </div>
                    <div className="font-semibold text-[#1E1E1E] leading-snug">{d.title}</div>
                    <div className="text-[11px] text-[#3A3A3A]">{d.customer_name}</div>
                    <div className="text-[10.5px] bg-[#F2F2F7] px-2 py-1 rounded">
                      {d.origin} → {d.destination} ({d.incoterms})
                    </div>
                    <div className="flex justify-between items-center font-bold text-[#1E1E1E]">
                      <span>{fmtMoney(d.sell_price_orig, d.currency)}</span>
                      <span className="text-[10.5px] text-emerald-700">+{fmtMoney(d.est_profit_azn)}</span>
                    </div>

                    <div className="pt-1 flex flex-wrap gap-1">
                      {idx < stageKeys.length - 1 && (
                        <button
                          onClick={() => handleMove(d.id, stageKeys[idx + 1])}
                          className="uyol-btn-secondary flex-1 py-1 text-[10.5px] inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          İrəli <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      {d.converted_shipment_code ? (
                        <span className="w-full text-center px-2 py-1 rounded bg-emerald-100 text-emerald-800 text-[10.5px] font-semibold">
                          Daşıma: {d.converted_shipment_code} ✓
                        </span>
                      ) : (st.key === "won" || st.key === "negotiation") ? (
                        <button
                          onClick={() => handleConvertShipment(d)}
                          className="uyol-btn-primary w-full py-1.5 text-[10.5px] inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Package className="w-3 h-3" /> Lojistikada Daşıma Yarat
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni Lojistika Sövdələşməsi</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sövdələşmə adı (məs: 2 TIR Tekstil)" className="uyol-input w-full px-3 py-2" required />
              <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Müştəri şirkət adı" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2">
                <input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Haradan" className="uyol-input px-3 py-2" required />
                <input value={dest} onChange={(e) => setDest(e.target.value)} placeholder="Haraya" className="uyol-input px-3 py-2" required />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={mode} onChange={(e) => setMode(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="road">Avtomobil (TIR)</option>
                  <option value="sea_fcl">Dəniz (FCL)</option>
                  <option value="sea_lcl">Dəniz (LCL)</option>
                  <option value="air">Hava Yükdaşıma</option>
                  <option value="rail">Dəmiryol</option>
                </select>
                <select value={curr} onChange={(e) => setCurr(e.target.value)} className="uyol-input px-3 py-2">
                  {["USD", "EUR", "AZN", "TRY"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" value={sell} onChange={(e) => setSell(e.target.value)} placeholder="Satış qiyməti" className="uyol-input px-3 py-2" required />
                <input type="number" value={buy} onChange={(e) => setBuy(e.target.value)} placeholder="Təxmini alış" className="uyol-input px-3 py-2" required />
              </div>
              <DynamicTargetInputs controller={dealDynamic} />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Yaradın</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 4: Kommersiya Qiymət Təklifləri (Quotes & Margin Calculator)
// ============================================================================
export function CrmQuotesView({
  onNotify,
  sectionMode,
}: {
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const quoteSchema = useDynamicColumns("crm", "crm_quotes");
  const [quotes, setQuotes] = useState<any[]>([]);
  const [preview, setPreview] = useState<any>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [customer, setCustomer] = useState("");
  const [route, setRoute] = useState("İstanbul → Bakı (FTL TIR)");
  const [incoterms, setIncoterms] = useState("DAP");
  const [curr, setCurr] = useState("USD");
  const [transit, setTransit] = useState("5");
  const [buyFreight, setBuyFreight] = useState("3300");
  const [sellFreight, setSellFreight] = useState("4200");
  const [buyCustoms, setBuyCustoms] = useState("200");
  const [sellCustoms, setSellCustoms] = useState("350");

  const load = useCallback(async () => {
    const res = await apiFetch<any>("/api/v1/crm/quotes");
    setQuotes(res.quotes || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiFetch<any>("/api/v1/crm/quotes", {
      method: "POST",
      body: JSON.stringify({
        customer_name: customer,
        route_label: route,
        incoterms,
        currency: curr,
        transit_days: Number(transit),
        lines: [
          { description: "Əsas daşıma fraxtı", buy_price: buyFreight, sell_price: sellFreight },
          { description: "Gömrük brokerliyi və rəsmiləşdirmə", buy_price: buyCustoms, sell_price: sellCustoms },
        ],
      }),
    });
    setShowCreate(false);
    setCustomer("");
    await load();
    setPreview(created);
    onNotify(`Yeni qiymət təklifi yaradıldı: ${created.quote_number} (Marja: ${Number(created.margin_pct).toFixed(1)}%)`);
  };

  const handleStatus = async (q: any, status: string) => {
    await apiFetch(`/api/v1/crm/quotes/${q.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    await load();
    onNotify(`${q.quote_number} statusu yeniləndi: ${status}`);
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
        <>
          <div className="uyol-card p-4 flex flex-wrap justify-between items-center gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Kommersiya Qiymət Təklifləri (Alış vs Satış &amp; Incoterms)</h3>
              <p className="text-[11.5px] text-[#3A3A3A]">Müştəriyə göndərilən rəsmi qiymət təklifləri, avtomatik marja kalkulyatoru və PDF çap görünüşü.</p>
            </div>
            <div className="flex items-center gap-2">
              {!isOpsOnly && <SchemaManageButton schema={quoteSchema} tableTitle="Qiymət Təklifləri" />}
              <button onClick={() => setShowCreate(true)} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Yeni Qiymət Təklifi
              </button>
            </div>
          </div>

          {isOpsOnly && (
            <SplitTableRedirectCard
              title="Qiymət Təklifləri Cədvəli"
              count={quotes.length}
              tableId="crm_quotes"
              description="Bütün qiymət təklifləri, marja analizi, önizləmə və təsdiq düymələri «Cədvəllər hissəsi»-ndədir."
            />
          )}
        </>
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        {isTableOnly && (
          <div className="px-4 py-3 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[13.5px] text-[#1E1E1E]">Qiymət Təklifləri ({quotes.length})</span>
            <SchemaManageButton schema={quoteSchema} tableTitle="Qiymət Təklifləri" />
          </div>
        )}
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">Təklif № / Tarix</th>
              <th className="px-3.5 py-3">Müştəri &amp; Marşrut</th>
              <th className="px-3.5 py-3">Incoterms / Tranzit</th>
              <th className="px-3.5 py-3 text-right">Alış</th>
              <th className="px-3.5 py-3 text-right">Satış</th>
              <th className="px-3.5 py-3 text-right">Marja %</th>
              <SchemaThCells schema={quoteSchema} className="px-3.5 py-3" />
              <th className="px-3.5 py-3 text-right">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {quotes.map((q) => (
              <tr key={q.id}>
                <td className="px-3.5 py-3">
                  <div className="font-mono font-semibold">{q.quote_number}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">Etibarlıdır: {q.valid_until}</div>
                </td>
                <td className="px-3.5 py-3">
                  <div className="font-semibold text-[#1E1E1E]">{q.customer_name}</div>
                  <div className="text-[11px] text-[#3A3A3A]">{q.route_label}</div>
                </td>
                <td className="px-3.5 py-3">{q.incoterms} · {q.transit_days} gün</td>
                <td className="px-3.5 py-3 text-right text-[#3A3A3A]">{fmtMoney(q.total_buy_orig, q.currency)}</td>
                <td className="px-3.5 py-3 text-right font-bold text-[#1E1E1E]">{fmtMoney(q.total_sell_orig, q.currency)}</td>
                <td className="px-3.5 py-3 text-right">
                  <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] font-bold text-[11px]">
                    {Number(q.margin_pct).toFixed(1)}%
                  </span>
                </td>
                <SchemaTdCells schema={quoteSchema} rowId={q.id} className="px-3.5 py-3" />
                <td className="px-3.5 py-3 text-right">
                  <div className="inline-flex gap-1">
                    <button onClick={() => setPreview(q)} className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                      <FileText className="w-3 h-3" /> Önizlə
                    </button>
                    {q.status === "draft" && (
                      <button onClick={() => handleStatus(q, "sent")} className="uyol-btn-dark px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                        <Send className="w-3 h-3" /> Göndər
                      </button>
                    )}
                    {q.status === "sent" && (
                      <button onClick={() => handleStatus(q, "accepted")} className="uyol-btn-primary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                        <CheckCircle2 className="w-3 h-3" /> Qəbul
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni Kommersiya Qiymət Təklifi</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Müştəri şirkət adı" className="uyol-input w-full px-3 py-2" required />
              <input value={route} onChange={(e) => setRoute(e.target.value)} placeholder="Marşrut və nəqliyyat" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-3 gap-2">
                <select value={incoterms} onChange={(e) => setIncoterms(e.target.value)} className="uyol-input px-2.5 py-2">
                  {["EXW", "FCA", "FOB", "CIF", "DAP", "DDP"].map((i) => <option key={i} value={i}>{i}</option>)}
                </select>
                <select value={curr} onChange={(e) => setCurr(e.target.value)} className="uyol-input px-2.5 py-2">
                  {["USD", "EUR", "AZN", "TRY"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="number" value={transit} onChange={(e) => setTransit(e.target.value)} placeholder="Tranzit gün" className="uyol-input px-2.5 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="text-[10.5px]">Fraxt Alış</label><input type="number" value={buyFreight} onChange={(e) => setBuyFreight(e.target.value)} className="uyol-input w-full px-3 py-2" /></div>
                <div><label className="text-[10.5px]">Fraxt Satış</label><input type="number" value={sellFreight} onChange={(e) => setSellFreight(e.target.value)} className="uyol-input w-full px-3 py-2" /></div>
                <div><label className="text-[10.5px]">Gömrük Alış</label><input type="number" value={buyCustoms} onChange={(e) => setBuyCustoms(e.target.value)} className="uyol-input w-full px-3 py-2" /></div>
                <div><label className="text-[10.5px]">Gömrük Satış</label><input type="number" value={sellCustoms} onChange={(e) => setSellCustoms(e.target.value)} className="uyol-input w-full px-3 py-2" /></div>
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Təklifi Yaradın</button>
            </div>
          </form>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div>
                <h4 className="text-[15px] font-bold">UYOL LOGISTICS — KOMMERSİYA TƏKLİFİ {preview.quote_number}</h4>
                <div className="text-[11px] text-[#DDF32C]">{preview.customer_name} · {preview.route_label}</div>
              </div>
              <button onClick={() => setPreview(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div className="flex justify-between text-[12px] text-[#3A3A3A]">
                <span>Incoterms: <b>{preview.incoterms}</b> · Tranzit: <b>{preview.transit_days} gün</b></span>
                <span>Etibarlıdır: <b>{preview.valid_until}</b></span>
              </div>
              <table className="w-full text-left border border-[#E6E6E6]">
                <thead className="bg-[#F2F2F7]">
                  <tr>
                    <th className="px-3 py-2">Xidmət Maddəsi</th>
                    <th className="px-3 py-2 text-right">Məbləğ ({preview.currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6E6]">
                  {(preview.lines || []).map((l: any, i: number) => (
                    <tr key={i}>
                      <td className="px-3 py-2">{l.description}</td>
                      <td className="px-3 py-2 text-right font-semibold">{fmtMoney(l.sell_price, preview.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="p-3 rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] flex justify-between font-bold">
                <span>YEKUN TƏKLİF QİYMƏTİ:</span>
                <span className="text-[#DDF32C]">{fmtMoney(preview.total_sell_orig, preview.currency)}</span>
              </div>
              <p className="text-[11.5px] text-[#3A3A3A]">{preview.terms_text}</p>
              <button onClick={() => window.print()} className="uyol-btn-primary w-full py-2 inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <Printer className="w-4 h-4" /> Çap Et / PDF Saxla
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

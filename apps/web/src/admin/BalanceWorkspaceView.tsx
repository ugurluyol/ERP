"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Plus,
  RefreshCw,
  Store,
  Wallet,
  XCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";

export interface BalanceTransactionItem {
  id: string;
  tenant_id: string;
  tx_type: string;
  direction: "credit" | "debit";
  amount: number;
  currency: string;
  balance_after: number;
  payment_method: string;
  status: "pending" | "completed" | "cancelled";
  reference_code: string;
  description: string;
  actor_name: string;
  actor_email: string;
  created_at: string | null;
}

export interface BusinessBalancePayload {
  tenant_id: string;
  company_name: string;
  balance: number;
  currency: string;
  total_credited: number;
  total_spent: number;
  pending_topup_amount: number;
  pending_count: number;
  updated_at: string | null;
  transactions: BalanceTransactionItem[];
}

interface BalanceWorkspaceViewProps {
  allowedServices: string[];
  serviceLicenses: Record<string, any>;
  focusTopupTick: number;
  onBalanceUpdated: (summary: { balance: number; currency: string; pending_count: number }) => void;
  onOpenMarketplace: () => void;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}

const PRESET_AMOUNTS = [50, 100, 250, 500, 1000];

const TX_TYPE_LABELS: Record<string, string> = {
  topup: "Balans artırımı",
  service_payment: "Servis ödənişi",
  refund: "Geri qaytarma",
  adjustment: "Balans düzəlişi",
};

const METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Bank köçürməsi",
  bank_card: "Bank kartı",
  promo_code: "Promo / Bonus",
  manual: "UYOL Admin",
};

function fmtMoney(amount: number, currency = "AZN"): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `${num.toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

function fmtDateTime(iso?: string | null): string {
  if (!iso) return "—";
  return iso.slice(0, 16).replace("T", " ");
}

export function BalanceWorkspaceView({
  allowedServices,
  serviceLicenses,
  focusTopupTick,
  onBalanceUpdated,
  onOpenMarketplace,
  onNotify,
  sectionMode,
}: BalanceWorkspaceViewProps) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const [data, setData] = useState<BusinessBalancePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "completed" | "pending" | "cancelled">("ALL");

  const [amountInput, setAmountInput] = useState("100");
  const [paymentMethod, setPaymentMethod] = useState<"bank_transfer" | "bank_card">("bank_transfer");
  const [noteInput, setNoteInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lastRef, setLastRef] = useState<string | null>(null);

  const amountRef = useRef<HTMLInputElement | null>(null);
  const topupCardRef = useRef<HTMLDivElement | null>(null);

  const loadBalance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<BusinessBalancePayload>("/api/v1/admin/balance");
      setData(res);
      onBalanceUpdated({
        balance: res.balance,
        currency: res.currency || "AZN",
        pending_count: res.pending_count || 0,
      });
    } catch (err: any) {
      onNotify(err?.message || "Balans məlumatları yüklənə bilmədi.");
    } finally {
      setLoading(false);
    }
  }, [onBalanceUpdated, onNotify]);

  useEffect(() => {
    loadBalance();
  }, [loadBalance]);

  useEffect(() => {
    if (focusTopupTick > 0) {
      topupCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => {
        amountRef.current?.focus();
        amountRef.current?.select();
      }, 220);
    }
  }, [focusTopupTick]);

  const handleTopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amountInput);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      onNotify("Zəhmət olmasa 0-dan böyük düzgün məbləğ daxil edin.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<any>("/api/v1/admin/balance/topup", {
        method: "POST",
        body: JSON.stringify({
          amount: numeric,
          payment_method: paymentMethod,
          description: noteInput.trim(),
        }),
      });
      setLastRef(res?.transaction?.reference_code || null);
      setNoteInput("");
      onNotify(res?.message || "Balans artırım sorğusu yaradıldı.");
      await loadBalance();
    } catch (err: any) {
      onNotify(err?.message || "Balans artırım sorğusu yaradıla bilmədi.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelTx = async (txId: string) => {
    try {
      await apiFetch(`/api/v1/admin/balance/transactions/${txId}/cancel`, {
        method: "POST",
      });
      onNotify("Gözləyən balans sorğusu ləğv edildi.");
      await loadBalance();
    } catch (err: any) {
      onNotify(err?.message || "Sorğu ləğv edilə bilmədi.");
    }
  };

  const copyReference = async (refCode: string) => {
    try {
      await navigator.clipboard.writeText(refCode);
      onNotify(`Referans kodu (${refCode}) kopyalandı.`);
    } catch {
      onNotify(`Referans kodu: ${refCode}`);
    }
  };

  const currency = data?.currency || "AZN";
  const transactions = (data?.transactions || []).filter((tx) =>
    statusFilter === "ALL" ? true : tx.status === statusFilter
  );

  const expiringServices = Object.entries(serviceLicenses || {}).filter(
    ([, lic]: [string, any]) =>
      lic && lic.enabled && !lic.expired && typeof lic.daysLeft === "number" && lic.daysLeft <= 5
  );

  return (
    <div className="space-y-6">
      {!isTableOnly && (
      <>
      {/* Dark Brand Hero Wallet Banner */}
      <div className="rounded-[16px] bg-[#1E1E1E] text-[#F2F2F2] p-6 md:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DDF32C]/15 border border-[#DDF32C]/35 text-[#DDF32C] text-[11px] font-semibold">
            <Wallet className="w-3.5 h-3.5" />
            <span>BİZNES ADMİN · ŞİRKƏT BALANSI</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <div className="text-[32px] md:text-[38px] font-bold text-[#DDF32C] tracking-tight tabular-nums leading-none">
              {loading && !data ? "..." : fmtMoney(data?.balance ?? 0, currency)}
            </div>
            {data?.company_name && (
              <span className="text-[12.5px] text-[#BDBDC7]">{data.company_name}</span>
            )}
          </div>
          <p className="text-[12.5px] text-[#CFCFD8] max-w-xl">
            UYOL ERP servis abunəlikləri və aylıq lisenziya ödənişləri üçün şirkət balansınızı buradan izləyin və artırım sorğusu yaradın.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-[12px] bg-white/5 border border-white/10 px-3.5 py-2.5 min-w-[105px]">
              <div className="text-[10.5px] text-[#BDBDC7]">Artırılıb</div>
              <div className="text-[14px] font-bold text-emerald-300 tabular-nums mt-0.5">
                {fmtMoney(data?.total_credited ?? 0, currency)}
              </div>
            </div>
            <div className="rounded-[12px] bg-white/5 border border-white/10 px-3.5 py-2.5 min-w-[105px]">
              <div className="text-[10.5px] text-[#BDBDC7]">Xərclənib</div>
              <div className="text-[14px] font-bold text-white tabular-nums mt-0.5">
                {fmtMoney(data?.total_spent ?? 0, currency)}
              </div>
            </div>
            <div className="rounded-[12px] bg-white/5 border border-white/10 px-3.5 py-2.5 min-w-[105px]">
              <div className="text-[10.5px] text-[#BDBDC7]">Gözləyən</div>
              <div className="text-[14px] font-bold text-amber-300 tabular-nums mt-0.5">
                {fmtMoney(data?.pending_topup_amount ?? 0, currency)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              topupCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
              setTimeout(() => amountRef.current?.focus(), 180);
            }}
            className="uyol-btn-primary px-4 py-3 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Balansı Artır</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Section: Top-up Form + Active Services Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Top-Up Card */}
        <div ref={topupCardRef} className="lg:col-span-7 uyol-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[16px] font-bold text-[#1E1E1E]">Balansı Artır</h3>
              <p className="text-[12px] text-[#555555]">
                Məbləği və ödəniş üsulunu seçərək balans artırım sorğusu yaradın.
              </p>
            </div>
            <button
              type="button"
              onClick={loadBalance}
              className="uyol-btn-secondary p-2 cursor-pointer"
              title="Balansı yenilə"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <form onSubmit={handleTopupSubmit} className="space-y-4">
            {/* Quick Amount Presets */}
            <div className="space-y-2">
              <label className="text-[12px] font-semibold text-[#333333] block">
                Məbləğ ({currency})
              </label>
              <div className="flex flex-wrap gap-2">
                {PRESET_AMOUNTS.map((preset) => {
                  const selected = Number(amountInput) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountInput(String(preset))}
                      className={`px-3.5 py-1.5 rounded-[9px] text-[12.5px] font-semibold transition-colors cursor-pointer ${
                        selected
                          ? "bg-[#1E1E1E] text-[#DDF32C]"
                          : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E6E6EE]"
                      }`}
                    >
                      +{preset} {currency}
                    </button>
                  );
                })}
              </div>
              <input
                ref={amountRef}
                type="number"
                step="0.01"
                min="1"
                max="1000000"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Məbləğ daxil edin..."
                className="uyol-input w-full px-3.5 py-2.5 text-[14px] font-semibold"
                required
              />
            </div>

            {/* Payment Method */}
            <div className="space-y-2">
              <label className="text-[12px] font-semibold text-[#333333] block">
                Ödəniş Üsulu
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentMethod("bank_transfer")}
                  className={`p-3.5 rounded-[11px] border text-left transition-all cursor-pointer flex items-start gap-3 ${
                    paymentMethod === "bank_transfer"
                      ? "border-[#1E1E1E] bg-[#1E1E1E] text-white"
                      : "border-[#E6E6E6] bg-[#FCFCFC] text-[#333333] hover:border-[#BDBDC7]"
                  }`}
                >
                  <Building2
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      paymentMethod === "bank_transfer" ? "text-[#DDF32C]" : "text-[#555555]"
                    }`}
                  />
                  <div>
                    <div className="text-[13px] font-semibold">Bank Köçürməsi</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        paymentMethod === "bank_transfer" ? "text-[#CFCFD8]" : "text-[#666666]"
                      }`}
                    >
                      Hesab-faktura və referans kodu ilə korporativ köçürmə
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod("bank_card")}
                  className={`p-3.5 rounded-[11px] border text-left transition-all cursor-pointer flex items-start gap-3 ${
                    paymentMethod === "bank_card"
                      ? "border-[#1E1E1E] bg-[#1E1E1E] text-white"
                      : "border-[#E6E6E6] bg-[#FCFCFC] text-[#333333] hover:border-[#BDBDC7]"
                  }`}
                >
                  <CreditCard
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      paymentMethod === "bank_card" ? "text-[#DDF32C]" : "text-[#555555]"
                    }`}
                  />
                  <div>
                    <div className="text-[13px] font-semibold">Onlayn Bank Kartı</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        paymentMethod === "bank_card" ? "text-[#CFCFD8]" : "text-[#666666]"
                      }`}
                    >
                      Ödəniş sorğusu yaradılır və UYOL Billing üzərindən təsdiqlənir
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Optional Note */}
            <div className="space-y-1.5">
              <label className="text-[12px] font-semibold text-[#333333] block">
                Qeyd / Təyinat (istəyə bağlı)
              </label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Məs: Yanvar ayı Maliyyə və Lojistika servisləri üçün..."
                className="uyol-input w-full px-3.5 py-2 text-[12.5px]"
                maxLength={250}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>
                {submitting
                  ? "Göndərilir..."
                  : `${fmtMoney(Number(amountInput) || 0, currency)} Balans Artırım Sorğusu Yarat`}
              </span>
            </button>
          </form>

          {lastRef && (
            <div className="p-3.5 rounded-[10px] bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-[12px] text-emerald-950">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Sorğu yaradıldı! Ödəniş təyinatında bu kodu qeyd edin: <b className="font-mono">{lastRef}</b>
                </span>
              </span>
              <button
                type="button"
                onClick={() => copyReference(lastRef)}
                className="px-2.5 py-1 rounded-[7px] bg-white border border-emerald-300 text-emerald-900 font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-emerald-100"
              >
                <Copy className="w-3.5 h-3.5" /> Kopyala
              </button>
            </div>
          )}
        </div>

        {/* Right: Active Services & Renewal Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="uyol-card p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h4 className="text-[14.5px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
                <Store className="w-4 h-4" />
                <span>Aktiv Servis Lisenziyaları</span>
              </h4>
              <span className="px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-semibold">
                {allowedServices.length} servis aktiv
              </span>
            </div>

            <p className="text-[12px] text-[#555555] leading-relaxed">
              Balansınız şirkətinizin aktiv ERP servislərinin 1 aylıq abunəliklərini uzatmaq və ya yeni servislər əlavə etmək üçün istifadə olunur.
            </p>

            {expiringServices.length > 0 && (
              <div className="p-3 rounded-[10px] bg-amber-50 border border-amber-300 space-y-1 text-[12px] text-amber-950">
                <div className="font-semibold inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-700" />
                  <span>Müddəti bitmək üzrə olan servislər:</span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {expiringServices.map(([svcId, lic]: [string, any]) => (
                    <span
                      key={svcId}
                      className="px-2 py-0.5 rounded bg-amber-200/80 text-amber-950 text-[11px] font-semibold"
                    >
                      {svcId} · {lic.daysLeft} gün
                    </span>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenMarketplace}
              className="uyol-btn-secondary w-full py-2.5 px-4 text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#1E1E1E] hover:text-[#DDF32C] transition-colors cursor-pointer"
            >
              <span>Servislər Kataloquna Bax</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

          <div className="uyol-card p-5 space-y-2 text-[12px] text-[#444444]">
            <div className="font-bold text-[#1E1E1E] text-[13px]">Ödəniş Məlumatı</div>
            <p className="leading-relaxed">
              Bank köçürməsi və ya ödəniş təsdiqi zamanı yaradılan <b className="font-mono">BAL-...</b> referans kodunu təyinat bölməsində qeyd edin. Ödəniş təsdiqlənən kimi balansınız avtomatik yenilənəcək və topbar-da görünəcək.
            </p>
          </div>
        </div>
      </div>
      </>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Balans Əməliyyatları Tarixçəsi"
          count={transactions.length}
          tableId="admin_balance"
          description="Bütün balans artırımları, servis ödənişləri və gözləyən sorğular «Cədvəl hissəsi»-ndə yerləşir."
        />
      )}

      {/* Transactions History */}
      {!isOpsOnly && (
      <div className="uyol-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[15.5px] font-bold text-[#1E1E1E]">Əməliyyat Tarixçəsi</h3>
            <p className="text-[12px] text-[#555555]">
              Bütün balans artırımları, servis ödənişləri və gözləyən sorğular
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-[#F2F2F7] p-1 rounded-[10px]">
            {(
              [
                { id: "ALL", label: "Hamısı" },
                { id: "completed", label: "Tamamlandı" },
                { id: "pending", label: "Gözləmədə" },
                { id: "cancelled", label: "Ləğv edildi" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1 rounded-[7px] text-[11.5px] font-medium transition-colors cursor-pointer ${
                  statusFilter === f.id
                    ? "bg-[#1E1E1E] text-[#DDF32C]"
                    : "text-[#444444] hover:text-[#1E1E1E]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {transactions.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[#666666] bg-[#FAFAFC] rounded-[10px] border border-dashed border-[#E0E0E6]">
            Hələlik bu filtr üzrə balans əməliyyatı yoxdur.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px] border-collapse">
              <thead>
                <tr className="border-b border-[#E6E6E6] text-[11px] uppercase tracking-wider text-[#666666]">
                  <th className="py-2.5 pr-3">Tarix</th>
                  <th className="py-2.5 px-3">Referans</th>
                  <th className="py-2.5 px-3">Növ & Üsul</th>
                  <th className="py-2.5 px-3">Açıqlama</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Məbləğ</th>
                  <th className="py-2.5 pl-3 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4]">
                {transactions.map((tx) => {
                  const isCredit = tx.direction === "credit";
                  return (
                    <tr key={tx.id} className="hover:bg-[#F9F9FC]">
                      <td className="py-3 pr-3 font-mono text-[11.5px] text-[#555555] whitespace-nowrap">
                        {fmtDateTime(tx.created_at)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => copyReference(tx.reference_code)}
                          className="font-mono text-[11.5px] font-semibold text-[#1E1E1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                          title="Referansı kopyala"
                        >
                          <span>{tx.reference_code}</span>
                          <Copy className="w-3 h-3 text-[#777777]" />
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-semibold text-[#1E1E1E]">
                          {TX_TYPE_LABELS[tx.tx_type] || tx.tx_type}
                        </div>
                        <div className="text-[11px] text-[#666666]">
                          {METHOD_LABELS[tx.payment_method] || tx.payment_method}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[#444444] max-w-xs truncate" title={tx.description}>
                        {tx.description || "—"}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {tx.status === "completed" ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Tamamlandı
                          </span>
                        ) : tx.status === "pending" ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Gözləmədə
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#F2F2F7] text-[#666666] text-[11px] font-semibold inline-flex items-center gap-1">
                            <XCircle className="w-3 h-3" /> Ləğv edildi
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                          tx.status === "cancelled"
                            ? "text-[#888888] line-through"
                            : isCredit
                              ? "text-emerald-700"
                              : "text-red-600"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 justify-end">
                          {isCredit ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          {isCredit ? "+" : "-"}
                          {fmtMoney(tx.amount, tx.currency)}
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        {tx.status === "pending" ? (
                          <button
                            type="button"
                            onClick={() => handleCancelTx(tx.id)}
                            className="px-2.5 py-1 rounded-[7px] bg-red-50 hover:bg-red-100 text-red-700 text-[11.5px] font-semibold cursor-pointer"
                          >
                            Ləğv et
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#999999]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

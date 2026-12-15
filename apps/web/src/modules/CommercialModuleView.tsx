"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";

export function CommercialModuleView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [tab, setTab] = useState<"quotes" | "rates" | "accounts">("quotes");
  const [quotes, setQuotes] = useState<any[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [showModal, setShowModal] = useState<"quote" | "rate" | "account" | null>(null);

  const [qForm, setQForm] = useState({ customer_name: "", mode: "road", origin: "İstanbul, TR", destination: "Bakı, AZ", weight_kg: 5000, volume_cbm: 20, buy_cost: 2200, margin_percent: 20, currency: "USD" });
  const [rForm, setRForm] = useState({ carrier_name: "", mode: "road", origin: "İstanbul, TR", destination: "Bakı, AZ", equipment: "TIR 90m³", buy_rate: 2300, surcharges: 150, currency: "USD", transit_days: 4 });
  const [aForm, setAForm] = useState({ company_name: "", account_type: "customer", country: "Azərbaycan", city: "Bakı", contact_name: "", contact_email: "", contact_phone: "", credit_limit_azn: 50000, tier: "A" });

  const loadAll = async () => {
    const [q, r, a] = await Promise.all([
      apiFetch<any[]>("/api/v1/commercial/quotes"),
      apiFetch<any[]>("/api/v1/commercial/rates"),
      apiFetch<any[]>("/api/v1/commercial/accounts"),
    ]);
    setQuotes(q);
    setRates(r);
    setAccounts(a);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const convertQuote = async (id: string) => {
    await apiFetch(`/api/v1/commercial/quotes/${id}/accept`, { method: "POST" });
    onNotify("Təklif təsdiqləndi! EventBus vasitəsilə TMS-də avtomatik Daşıma və Maliyyədə Job P&L yaradıldı.");
    loadAll();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[
          { id: "quotes", label: `Qiymət Təklifləri (${quotes.length})` },
          { id: "rates", label: `Tarif Bazası (${rates.length})` },
          { id: "accounts", label: `Müştəri və Agent CRM (${accounts.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2 text-[12.5px] cursor-pointer ${tab === t.id ? "uyol-chip-active" : "uyol-chip"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "quotes" && (
        <DynamicDataTable
          entityType="commercial_quotes"
          title="Sürətli Qiymət Təklifləri (Quoting)"
          subtitle="Marja qoruyuculu təkliflər — 1 kliklə TMS daşıma sifarişinə (booking) çevrilir"
          data={quotes}
          exportPath="/api/v1/commercial/quotes/export"
          templatePath="/api/v1/commercial/quotes/template"
          importPath="/api/v1/commercial/quotes/import"
          customFieldPatchPrefix="/api/v1/commercial/quotes"
          onRefresh={loadAll}
          onAddClick={() => setShowModal("quote")}
          addButtonLabel="Yeni təklif yaradın"
          builtinColumns={[
            { key: "quote_number", label: "Təklif №", render: (r) => <span className="font-semibold">{r.quote_number}</span> },
            { key: "customer_name", label: "Müştəri" },
            { key: "mode", label: "Növ" },
            { key: "origin", label: "Marşrut", render: (r) => `${r.origin} → ${r.destination}` },
            { key: "buy_cost", label: "Alış", render: (r) => `${r.buy_cost} ${r.currency}` },
            { key: "margin_percent", label: "Marja", render: (r) => <span className="font-semibold text-[#14532D]">{r.margin_percent}%</span> },
            { key: "sell_price", label: "Satış", render: (r) => <span className="font-semibold">{r.sell_price} {r.currency}</span> },
            { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
          ]}
          renderRowActions={(r) =>
            r.status !== "converted" ? (
              <button
                onClick={() => convertQuote(r.id)}
                className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                Booking-ə çevir <ArrowRight className="w-3 h-3" />
              </button>
            ) : (
              <span className="text-[11px] text-[#3A3A3A]">TMS-ə ötürülüb</span>
            )
          }
        />
      )}

      {tab === "rates" && (
        <DynamicDataTable
          entityType="commercial_rates"
          title="Mərkəzləşdirilmiş Multimodal Tarif Bazası"
          subtitle="Dəniz, hava, quru və dəmir yolu alış tarifləri (BAF/CAF/THC daxil)"
          data={rates}
          exportPath="/api/v1/commercial/rates/export"
          templatePath="/api/v1/commercial/rates/template"
          importPath="/api/v1/commercial/rates/import"
          customFieldPatchPrefix="/api/v1/commercial/rates"
          onRefresh={loadAll}
          onAddClick={() => setShowModal("rate")}
          addButtonLabel="Yeni tarif əlavə edin"
          builtinColumns={[
            { key: "code", label: "Kod", render: (r) => <span className="font-semibold">{r.code}</span> },
            { key: "carrier_name", label: "Daşıyıcı" },
            { key: "mode", label: "Növ" },
            { key: "origin", label: "Çıxış" },
            { key: "destination", label: "Təyinat" },
            { key: "equipment", label: "Avadanlıq" },
            { key: "buy_rate", label: "Alış", render: (r) => `${r.buy_rate} ${r.currency}` },
            { key: "surcharges", label: "Əlavə (BAF/THC)", render: (r) => `+${r.surcharges} ${r.currency}` },
            { key: "transit_days", label: "Tranzit", render: (r) => `${r.transit_days} gün` },
            { key: "valid_until", label: "Etibarlılıq" },
          ]}
        />
      )}

      {tab === "accounts" && (
        <DynamicDataTable
          entityType="commercial_accounts"
          title="Lojistika CRM — Müştərilər, Daşıyıcılar və Agentlər"
          data={accounts}
          exportPath="/api/v1/commercial/accounts/export"
          templatePath="/api/v1/commercial/accounts/template"
          importPath="/api/v1/commercial/accounts/import"
          customFieldPatchPrefix="/api/v1/commercial/accounts"
          onRefresh={loadAll}
          onAddClick={() => setShowModal("account")}
          addButtonLabel="Yeni hesab əlavə edin"
          builtinColumns={[
            { key: "code", label: "Kod", render: (r) => <span className="font-semibold">{r.code}</span> },
            { key: "company_name", label: "Şirkət" },
            { key: "account_type", label: "Növ" },
            { key: "city", label: "Şəhər / Ölkə", render: (r) => `${r.city}, ${r.country}` },
            { key: "contact_name", label: "Əlaqədar" },
            { key: "contact_phone", label: "Telefon" },
            { key: "credit_limit_azn", label: "Kredit limiti", render: (r) => `${r.credit_limit_azn} ₼` },
            { key: "tier", label: "Seqment", render: (r) => <span className="px-2 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-semibold">{r.tier}</span> },
          ]}
        />
      )}

      {/* Creation Modals */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">
                {showModal === "quote" ? "Yeni Qiymət Təklifi" : showModal === "rate" ? "Yeni Tarif" : "Yeni CRM Hesabı"}
              </h4>
              <button onClick={() => setShowModal(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            {showModal === "quote" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch("/api/v1/commercial/quotes", { method: "POST", body: JSON.stringify(qForm) });
                  setShowModal(null);
                  loadAll();
                }}
                className="p-5 space-y-3"
              >
                <input value={qForm.customer_name} onChange={(e) => setQForm({ ...qForm, customer_name: e.target.value })} placeholder="Müştəri şirkət" className="uyol-input w-full px-3 py-2 text-[12.5px]" required />
                <div className="grid grid-cols-2 gap-2">
                  <input value={qForm.origin} onChange={(e) => setQForm({ ...qForm, origin: e.target.value })} placeholder="Çıxış" className="uyol-input px-3 py-2 text-[12.5px]" required />
                  <input value={qForm.destination} onChange={(e) => setQForm({ ...qForm, destination: e.target.value })} placeholder="Təyinat" className="uyol-input px-3 py-2 text-[12.5px]" required />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input type="number" value={qForm.buy_cost} onChange={(e) => setQForm({ ...qForm, buy_cost: Number(e.target.value) })} placeholder="Alış" className="uyol-input px-3 py-2 text-[12.5px]" />
                  <input type="number" value={qForm.margin_percent} onChange={(e) => setQForm({ ...qForm, margin_percent: Number(e.target.value) })} placeholder="Marja %" className="uyol-input px-3 py-2 text-[12.5px]" />
                  <select value={qForm.currency} onChange={(e) => setQForm({ ...qForm, currency: e.target.value })} className="uyol-input px-3 py-2 text-[12.5px]">
                    <option value="USD">USD</option><option value="EUR">EUR</option><option value="AZN">AZN</option>
                  </select>
                </div>
                <div className="p-2.5 rounded-[10px] bg-[#F2F2F7] text-[12px] flex justify-between">
                  <span>Avtomatik Satış Qiyməti:</span>
                  <b>{Math.round(qForm.buy_cost * (1 + qForm.margin_percent / 100))} {qForm.currency}</b>
                </div>
                <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">Təsdiqləyin</button>
              </form>
            )}
            {showModal === "rate" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch("/api/v1/commercial/rates", { method: "POST", body: JSON.stringify(rForm) });
                  setShowModal(null);
                  loadAll();
                }}
                className="p-5 space-y-3"
              >
                <input value={rForm.carrier_name} onChange={(e) => setRForm({ ...rForm, carrier_name: e.target.value })} placeholder="Daşıyıcı adı" className="uyol-input w-full px-3 py-2 text-[12.5px]" required />
                <div className="grid grid-cols-2 gap-2">
                  <input value={rForm.origin} onChange={(e) => setRForm({ ...rForm, origin: e.target.value })} placeholder="Çıxış" className="uyol-input px-3 py-2 text-[12.5px]" />
                  <input value={rForm.destination} onChange={(e) => setRForm({ ...rForm, destination: e.target.value })} placeholder="Təyinat" className="uyol-input px-3 py-2 text-[12.5px]" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" value={rForm.buy_rate} onChange={(e) => setRForm({ ...rForm, buy_rate: Number(e.target.value) })} placeholder="Alış tarifi" className="uyol-input px-3 py-2 text-[12.5px]" />
                  <input type="number" value={rForm.surcharges} onChange={(e) => setRForm({ ...rForm, surcharges: Number(e.target.value) })} placeholder="Əlavə rüsum" className="uyol-input px-3 py-2 text-[12.5px]" />
                </div>
                <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">Təsdiqləyin</button>
              </form>
            )}
            {showModal === "account" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch("/api/v1/commercial/accounts", { method: "POST", body: JSON.stringify(aForm) });
                  setShowModal(null);
                  loadAll();
                }}
                className="p-5 space-y-3"
              >
                <input value={aForm.company_name} onChange={(e) => setAForm({ ...aForm, company_name: e.target.value })} placeholder="Şirkət adı" className="uyol-input w-full px-3 py-2 text-[12.5px]" required />
                <div className="grid grid-cols-2 gap-2">
                  <input value={aForm.contact_name} onChange={(e) => setAForm({ ...aForm, contact_name: e.target.value })} placeholder="Əlaqədar şəxs" className="uyol-input px-3 py-2 text-[12.5px]" />
                  <input value={aForm.contact_phone} onChange={(e) => setAForm({ ...aForm, contact_phone: e.target.value })} placeholder="Telefon" className="uyol-input px-3 py-2 text-[12.5px]" />
                </div>
                <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">Təsdiqləyin</button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

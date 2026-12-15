"use client";

import React, { useEffect, useState } from "react";
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  Globe,
  MessageSquareText,
  Sparkles,
  TrendingUp,
  Webhook,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";

export function OverviewAndAnalyticsView({
  mode = "overview",
  onNavigate,
  onNotify,
}: {
  mode?: "overview" | "analytics";
  onNavigate: (tab: string) => void;
  onNotify: (msg: string) => void;
}) {
  const [bi, setBi] = useState<any>(null);
  const [exceptions, setExceptions] = useState<any[]>([]);
  const [rawText, setRawText] = useState(
    "Salam, İstanbuldan Bakıya 14 ton tekstil yükümüz var, 45 kub, Xəzər Tekstil Qrup MMC, təcili qiymət göndərə bilərsiniz?"
  );
  const [parsed, setParsed] = useState<any>(null);
  const [parsing, setParsing] = useState(false);

  const load = async () => {
    try {
      const [exc, biData] = await Promise.all([
        apiFetch<any[]>("/api/v1/platform/exceptions"),
        apiFetch<any>("/api/v1/analytics/bi-dashboard").catch(() => null),
      ]);
      setExceptions(exc);
      setBi(biData);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSmartParse = async () => {
    if (!rawText.trim()) return;
    setParsing(true);
    try {
      const res = await apiFetch<any>("/api/v1/analytics/smart-intake", {
        method: "POST",
        body: JSON.stringify({ raw_text: rawText, channel: "WhatsApp" }),
      });
      setParsed(res);
    } finally {
      setParsing(false);
    }
  };

  const handleCreateQuoteFromIntake = async () => {
    if (!parsed?.extracted) return;
    await apiFetch("/api/v1/commercial/quotes", {
      method: "POST",
      body: JSON.stringify(parsed.extracted),
    });
    onNotify("WhatsApp/Email mətnindən avtomatik Qiymət Təklifi yaradıldı (Kommersiya moduluna əlavə edildi)!");
    setParsed(null);
  };

  const resolveException = async (id: string) => {
    await apiFetch(`/api/v1/platform/exceptions/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "resolved" }),
    });
    onNotify("İstisna həll edildi.");
    load();
  };

  const openExceptions = exceptions.filter((e) => e.status !== "resolved");

  return (
    <div className="space-y-5">
      {/* U YOL Hero Command Header */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-medium text-[#DDF32C] tracking-wide">
            U YOL LOGISTICS ERP · CANLI ƏMƏLİYYAT MƏRKƏZİ
          </div>
          <h2 className="text-[24px] leading-[30px] font-semibold text-white mt-1">
            {mode === "overview" ? "Xoş gəldiniz! Bütün qlobal axın nəzarətinizdədir." : "BI Analitika, KPI və İnteqrasiya Mərkəzi"}
          </h2>
          <p className="text-[12.5px] text-[#B8B8B8] mt-1">
            Bakı ↔ İstanbul, Poti, Şanxay, Dubay, Rotterdam və Almatı dəhlizləri üzrə real-vaxt əməliyyat icmalı.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate("map")}
            className="uyol-btn-primary px-4 py-2.5 text-[12.5px] inline-flex items-center gap-2 cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>Dünya Xəritəsini Açın</span>
          </button>
          <button
            onClick={() => onNavigate("marketplace")}
            className="px-4 py-2.5 rounded-[10px] border border-white/20 text-white text-[12.5px] hover:bg-white/10 cursor-pointer"
          >
            Modul Mağazası (9 Modul)
          </button>
        </div>
      </div>

      {/* KPI Row */}
      {bi?.kpis && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="uyol-card p-3.5">
            <div className="text-[11px] text-[#3A3A3A]">Vaxtında Çatdırılma (OTD)</div>
            <div className="text-[22px] font-semibold text-[#1E1E1E] mt-1">{bi.kpis.otd_percent}%</div>
          </div>
          <div className="uyol-card p-3.5 border-l-4 border-l-[#DDF32C]">
            <div className="text-[11px] text-[#3A3A3A]">Orta Xalis Marja</div>
            <div className="text-[22px] font-semibold text-[#1E1E1E] mt-1">{bi.kpis.avg_margin_percent}%</div>
          </div>
          <div className="uyol-card p-3.5">
            <div className="text-[11px] text-[#3A3A3A]">Ödəniş Müddəti (DSO)</div>
            <div className="text-[22px] font-semibold text-[#1E1E1E] mt-1">{bi.kpis.dso_days} gün</div>
          </div>
          <div className="uyol-card p-3.5">
            <div className="text-[11px] text-[#3A3A3A]">Qənaət Edilən LFD</div>
            <div className="text-[22px] font-semibold text-[#14532D] mt-1">{bi.kpis.lfd_penalties_prevented_azn.toLocaleString()} ₼</div>
          </div>
          <div className="uyol-card p-3.5">
            <div className="text-[11px] text-[#3A3A3A]">Açıq İstisnalar</div>
            <div className="text-[22px] font-semibold text-red-600 mt-1">{openExceptions.length}</div>
          </div>
          <div className="uyol-card p-3.5">
            <div className="text-[11px] text-[#3A3A3A]">Avto-Faktura (ePOD)</div>
            <div className="text-[22px] font-semibold text-[#1E1E1E] mt-1">{bi.kpis.epod_auto_invoiced_pct}%</div>
          </div>
        </div>
      )}

      {/* Anti-Shadow-Ops Smart Intake + Live Exception Command Center */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Smart Intake (Kills WhatsApp/Email/Excel chaos) */}
        <div className="xl:col-span-5 uyol-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2">
              <MessageSquareText className="w-5 h-5 text-[#1E1E1E]" />
              <div>
                <h3 className="text-[15px] font-semibold text-[#333333]">Ağıllı Daxiletmə (Smart Intake)</h3>
                <p className="text-[11px] text-[#3A3A3A]">WhatsApp / Email mesajını yapışdırın → 1 kliklə Təklif yaradın</p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DDF32C] text-[#1E1E1E]">
              Anti-Excel
            </span>
          </div>

          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={3}
            className="uyol-input w-full p-3 text-[12.5px]"
            placeholder="Müştərinin WhatsApp və ya e-poçt sorğusunu bura yapışdırın..."
          />

          <button
            onClick={handleSmartParse}
            disabled={parsing}
            className="uyol-btn-primary w-full py-2.5 text-[12.5px] inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>{parsing ? "Təhlil olunur..." : "Məlumatları avtomatik çıxarın"}</span>
          </button>

          {parsed?.extracted && (
            <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] border border-[#E6E6E6] space-y-2 text-[12px]">
              <div className="flex justify-between font-semibold text-[#1E1E1E]">
                <span>{parsed.extracted.customer_name}</span>
                <span className="text-[#14532D]">{Math.round(parsed.confidence * 100)}% dəqiqlik</span>
              </div>
              <div>
                Marşrut: <b>{parsed.extracted.origin} → {parsed.extracted.destination}</b> ({parsed.extracted.mode})
              </div>
              <div>
                Çəki / Həcm: <b>{parsed.extracted.weight_kg} kq · {parsed.extracted.volume_cbm} CBM</b>
              </div>
              <div>
                Təklif olunan satış: <b>{parsed.extracted.sell_price} {parsed.extracted.currency}</b> (18% marja)
              </div>
              <button
                onClick={handleCreateQuoteFromIntake}
                className="uyol-btn-dark w-full py-2 text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer mt-1"
              >
                <span>Qiymət Təklifi kimi yadda saxlayın</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#DDF32C]" />
              </button>
            </div>
          )}
        </div>

        {/* Live Exception Command Center */}
        <div className="xl:col-span-7 uyol-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2">
              <AlertOctagon className="w-5 h-5 text-red-600" />
              <div>
                <h3 className="text-[15px] font-semibold text-[#333333]">Canlı İstisna Mərkəzi (Exception Queue)</h3>
                <p className="text-[11px] text-[#3A3A3A]">LFD riski, gecikən POD, daşıyıcı faktura fərqi və sərhəd gecikmələri</p>
              </div>
            </div>
            <span className="text-[12px] font-semibold text-red-600">{openExceptions.length} açıq</span>
          </div>

          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
            {exceptions.map((ex) => (
              <div
                key={ex.id}
                className={`p-3.5 rounded-[10px] border flex flex-wrap items-start justify-between gap-3 ${
                  ex.status === "resolved" ? "bg-[#F2F2F7] border-[#E6E6E6] opacity-65" : "bg-white border-[#E6E6E6]"
                }`}
              >
                <div className="space-y-1 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#666666]">{ex.code}</span>
                    <StatusBadge value={ex.severity} />
                    <StatusBadge value={ex.status} />
                    <span className="text-[11px] text-[#3A3A3A]">SLA: {ex.sla_due_at}</span>
                  </div>
                  <div className="text-[13px] font-semibold text-[#1E1E1E]">{ex.title}</div>
                  <div className="text-[11.5px] text-[#3A3A3A]">{ex.description}</div>
                </div>
                {ex.status !== "resolved" && (
                  <button
                    onClick={() => resolveException(ex.id)}
                    className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer hover:bg-[#DDF32C]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Həll edildi
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* BI Charts & Carrier Scorecard */}
      {bi && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-7 uyol-card p-5">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp className="w-4 h-4 text-[#1E1E1E]" />
              <h4 className="text-[15px] font-semibold text-[#333333]">Aylıq Gəlir və Xalis Mənfəət (₼ AZN)</h4>
            </div>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bi.monthly_revenue}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#3A3A3A" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#3A3A3A" }} />
                  <Tooltip />
                  <Bar dataKey="revenue_azn" name="Gəlir (₼)" fill="#1E1E1E" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="profit_azn" name="Mənfəət (₼)" fill="#DDF32C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="xl:col-span-5 uyol-card p-5 space-y-3">
            <h4 className="text-[15px] font-semibold text-[#333333]">Daşıyıcı Etibarlılıq Reytinqi &amp; Konnektorlar</h4>
            <div className="space-y-2">
              {bi.carrier_scorecard.map((c: any) => (
                <div key={c.carrier} className="p-2.5 rounded-[10px] bg-[#F2F2F7] flex items-center justify-between text-[12px]">
                  <div>
                    <div className="font-semibold text-[#1E1E1E]">{c.carrier}</div>
                    <div className="text-[11px] text-[#3A3A3A]">
                      OTD: {c.otd_pct}% · Faktura dəqiqliyi: {c.invoice_accuracy}%
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] font-semibold text-[11px]">
                    ★ {c.rating}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Connectors Grid (Analytics tab) */}
      {mode === "analytics" && bi?.connectors && (
        <div className="uyol-card p-5">
          <div className="flex items-center gap-2 mb-3">
            <Webhook className="w-4 h-4 text-[#1E1E1E]" />
            <h4 className="text-[15px] font-semibold text-[#333333]">Hazır Xarici Konnektorlar (API / EDI / E-İmza)</h4>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {bi.connectors.map((cn: any) => (
              <div key={cn.name} className="p-3.5 rounded-[10px] border border-[#E6E6E6] bg-white flex items-center justify-between">
                <div>
                  <div className="text-[13px] font-semibold text-[#1E1E1E]">{cn.name}</div>
                  <div className="text-[11px] text-[#3A3A3A]">{cn.category} · {cn.protocol}</div>
                </div>
                <StatusBadge value={cn.status === "ready" ? "verified" : "integration_ready"} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

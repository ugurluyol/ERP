"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Megaphone,
  MessageSquare,
  PhoneCall,
  Plus,
  Send,
  Sparkles,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";

function fmtAzn(v: string | number | undefined) {
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₼`;
}

const CHANNEL_BADGE: Record<string, { label: string; cls: string }> = {
  whatsapp: { label: "WhatsApp", cls: "bg-emerald-100 text-emerald-800" },
  instagram: { label: "Instagram DM", cls: "bg-pink-100 text-pink-800" },
  facebook: { label: "Facebook", cls: "bg-blue-100 text-blue-800" },
  linkedin: { label: "LinkedIn", cls: "bg-sky-100 text-sky-900" },
  telegram: { label: "Telegram", cls: "bg-cyan-100 text-cyan-900" },
  web: { label: "Veb Çat", cls: "bg-gray-200 text-gray-800" },
};

// ============================================================================
// SCREEN 5: Sosial Media Omnichannel Inbox (WhatsApp / Instagram / FB / LinkedIn)
// ============================================================================
export function CrmSocialInboxView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [threads, setThreads] = useState<any[]>([]);
  const [channelFilter, setChannelFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [replyText, setReplyText] = useState("");

  const load = useCallback(async () => {
    const qs = channelFilter ? `?channel=${channelFilter}` : "";
    const res = await apiFetch<any>(`/api/v1/crm/social/inbox${qs}`);
    const list = res.threads || [];
    setThreads(list);
    if (!selectedId && list.length) setSelectedId(list[0].id);
  }, [channelFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const activeThread = threads.find((t) => t.id === selectedId) || threads[0] || null;

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    await apiFetch(`/api/v1/crm/social/inbox/${activeThread.id}/reply`, {
      method: "POST",
      body: JSON.stringify({ text: replyText }),
    });
    setReplyText("");
    await load();
    onNotify(`${activeThread.channel.toUpperCase()} üzərindən cavab göndərildi.`);
  };

  const handleConvertDeal = async () => {
    if (!activeThread) return;
    const res = await apiFetch<any>(`/api/v1/crm/social/inbox/${activeThread.id}/convert-to-deal`, { method: "POST" });
    await load();
    onNotify(`Sosial media sorğusu Satış Qıfına (Kanban) çevrildi: ${res.deal_code || res.deal_id}!`);
  };

  return (
    <div className="space-y-4">
      <div className="uyol-card p-3 flex flex-wrap items-center gap-1.5">
        {["", "whatsapp", "instagram", "facebook", "linkedin", "telegram"].map((ch) => (
          <button
            key={ch || "all"}
            onClick={() => setChannelFilter(ch)}
            className={`px-3 py-1.5 rounded-full text-[11.5px] cursor-pointer ${
              channelFilter === ch ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold" : "bg-[#F2F2F7] text-[#333333]"
            }`}
          >
            {ch ? CHANNEL_BADGE[ch]?.label || ch : "Bütün Kanallar"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-[480px]">
        {/* Left Thread List */}
        <div className="uyol-card overflow-hidden divide-y divide-[#E6E6E6]">
          {threads.map((t) => {
            const b = CHANNEL_BADGE[t.channel] || { label: t.channel, cls: "bg-gray-100" };
            const isSel = activeThread?.id === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSelectedId(t.id)}
                className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                  isSel ? "bg-[#1E1E1E] text-[#F2F2F2]" : "hover:bg-[#F2F2F7]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${isSel ? "bg-[#DDF32C] text-[#1E1E1E]" : b.cls}`}>
                    {b.label}
                  </span>
                  {t.unread_count > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">{t.unread_count}</span>
                  )}
                </div>
                <div className="font-semibold text-[13px] mt-1">{t.sender_name}</div>
                <div className={`text-[11px] truncate ${isSel ? "text-[#CCCCCC]" : "text-[#3A3A3A]"}`}>
                  {t.company_hint || t.sender_handle} · {t.route_interest}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Active Conversation */}
        <div className="uyol-card lg:col-span-2 flex flex-col justify-between overflow-hidden">
          {activeThread ? (
            <>
              <div className="px-4 py-3 bg-[#1E1E1E] text-[#F2F2F2] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[14px]">
                    {activeThread.sender_name} <span className="text-[11.5px] text-[#CCCCCC]">({activeThread.sender_handle})</span>
                  </div>
                  <div className="text-[11px] text-[#DDF32C]">
                    {activeThread.company_hint} · Marşrut sorğusu: {activeThread.route_interest}
                  </div>
                </div>
                {activeThread.converted_deal_id ? (
                  <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-semibold">
                    Satış Qıfına Çevrilib ✓
                  </span>
                ) : (
                  <button
                    onClick={handleConvertDeal}
                    className="uyol-btn-primary px-3.5 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Satış Qıfına Çevir (Deal Yarat)
                  </button>
                )}
              </div>

              <div className="p-4 flex-1 overflow-y-auto space-y-2.5 bg-[#F2F2F7] max-h-[340px]">
                {(activeThread.messages || []).map((m: any, idx: number) => (
                  <div key={idx} className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[80%] px-3.5 py-2.5 rounded-[12px] text-[12.5px] ${
                        m.direction === "out"
                          ? "bg-[#1E1E1E] text-[#F2F2F2]"
                          : "bg-[#FCFCFC] border border-[#E6E6E6] text-[#1E1E1E]"
                      }`}
                    >
                      <div className="text-[10px] opacity-70 mb-0.5">{m.sender}</div>
                      <div>{m.text}</div>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleReply} className="p-3 border-t border-[#E6E6E6] flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`${activeThread.channel.toUpperCase()} mesajı yazın...`}
                  className="uyol-input flex-1 px-3 py-2 text-[12.5px]"
                />
                <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                  <Send className="w-3.5 h-3.5" /> Göndər
                </button>
              </form>
            </>
          ) : (
            <div className="p-10 text-center text-[13px] text-[#3A3A3A]">Söhbət seçin.</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 6: Sosial Media Kampaniyaları, Kontent Planı & ROI
// ============================================================================
export function CrmSocialCampaignsView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("instagram");
  const [corridor, setCorridor] = useState("Türkiyə → Bakı");
  const [budget, setBudget] = useState("1500");
  const [caption, setCaption] = useState("");

  const load = useCallback(async () => {
    const res = await apiFetch<any>("/api/v1/crm/social/campaigns");
    setCampaigns(res.campaigns || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/crm/social/campaigns", {
      method: "POST",
      body: JSON.stringify({
        name,
        platform,
        target_corridor: corridor,
        budget_azn: budget,
        post_caption: caption,
      }),
    });
    setName("");
    setCaption("");
    await load();
    onNotify("Yeni sosial media kampaniyası yaradıldı.");
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 text-[12px]">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kampaniya / Post adı" className="uyol-input px-3 py-2 sm:col-span-2" required />
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="uyol-input px-2.5 py-2">
          <option value="instagram">Instagram</option>
          <option value="facebook">Facebook</option>
          <option value="linkedin">LinkedIn</option>
          <option value="whatsapp">WhatsApp Broadcast</option>
          <option value="google_ads">Google Ads</option>
          <option value="tiktok">TikTok</option>
        </select>
        <input value={corridor} onChange={(e) => setCorridor(e.target.value)} placeholder="Hədəf dəhliz" className="uyol-input px-2.5 py-2" />
        <input type="number" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Büdcə (AZN)" className="uyol-input px-2.5 py-2" />
        <button type="submit" className="uyol-btn-primary py-2 inline-flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Kampaniya
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {campaigns.map((c) => (
          <div key={c.id} className="uyol-card p-4 space-y-2.5">
            <div className="flex justify-between items-center">
              <span className="px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-bold uppercase">
                {c.platform}
              </span>
              <span className="text-[11px] font-semibold text-emerald-700">ROI: +{Number(c.roi_pct).toFixed(0)}%</span>
            </div>
            <div className="text-[14px] font-bold text-[#1E1E1E]">{c.name}</div>
            <div className="text-[11.5px] text-[#3A3A3A]">Dəhliz: <b>{c.target_corridor}</b></div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-[11px]">
              <div className="p-2 rounded bg-[#F2F2F7]">
                <div className="text-[#3A3A3A]">Xərc</div>
                <div className="font-bold">{fmtAzn(c.spent_azn)}</div>
              </div>
              <div className="p-2 rounded bg-[#F2F2F7]">
                <div className="text-[#3A3A3A]">Lead / Won</div>
                <div className="font-bold">{c.leads_generated} / {c.deals_won}</div>
              </div>
              <div className="p-2 rounded bg-[#DDF32C] text-[#1E1E1E]">
                <div>Gəlir</div>
                <div className="font-bold">{fmtAzn(c.revenue_azn)}</div>
              </div>
            </div>
            <div className="text-[11px] text-[#3A3A3A]">
              1 Lead qiyməti (CPL): <b>{fmtAzn(c.cpl_azn)}</b>
            </div>
            {c.post_caption && (
              <div className="text-[11px] italic bg-[#F2F2F7] p-2 rounded text-[#3A3A3A]">«{c.post_caption}»</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 7: Satış Aktivlikləri, Zənglər & Müştəri Şikayətləri (SLA)
// ============================================================================
export function CrmActivitiesView({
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
  const actSchema = useDynamicColumns("crm", "crm_activities");
  const [items, setItems] = useState<any[]>([]);
  const [kind, setKind] = useState<"activity" | "ticket">("activity");
  const [actType, setActType] = useState("call");
  const [subject, setSubject] = useState("");
  const [customer, setCustomer] = useState("");
  const [due, setDue] = useState(new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    const res = await apiFetch<any>("/api/v1/crm/activities");
    setItems(res.activities || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/crm/activities", {
      method: "POST",
      body: JSON.stringify({
        record_kind: kind,
        activity_type: actType,
        subject,
        customer_name: customer,
        due_date: due,
      }),
    });
    setSubject("");
    setCustomer("");
    await load();
    onNotify("Yeni aktivlik / müştəri sorğusu əlavə edildi.");
  };

  const handleDone = async (id: string) => {
    await apiFetch(`/api/v1/crm/activities/${id}`, { method: "PATCH", body: JSON.stringify({ status: "done" }) });
    await load();
    onNotify("Tamamlandı kimi işarələndi.");
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
      <form onSubmit={handleAdd} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 text-[12px]">
        <select value={kind} onChange={(e) => setKind(e.target.value as any)} className="uyol-input px-2.5 py-2">
          <option value="activity">Satış Aktivliyi</option>
          <option value="ticket">Müştəri Şikayəti (SLA)</option>
        </select>
        <select value={actType} onChange={(e) => setActType(e.target.value)} className="uyol-input px-2.5 py-2">
          <option value="call">Zəng</option>
          <option value="meeting">Görüş</option>
          <option value="whatsapp">WhatsApp Follow-up</option>
          <option value="complaint">Şikayət / Gecikmə</option>
        </select>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Mövzu" className="uyol-input px-2.5 py-2 sm:col-span-2" required />
        <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Müştəri" className="uyol-input px-2.5 py-2" />
        <button type="submit" className="uyol-btn-primary py-2 cursor-pointer">+ Əlavə Et</button>
      </form>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Satış Aktivlikləri & SLA Cədvəli"
          count={items.length}
          tableId="crm_activities"
          description="Bütün aktivliklər, müştəri şikayətləri və tamamlama düymələri «Cədvəllər hissəsi»-ndədir."
        />
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
          <span className="text-[13px] font-semibold text-[#1E1E1E]">Aktivliklər &amp; SLA Sorğuları ({items.length})</span>
          <SchemaManageButton schema={actSchema} tableTitle="CRM Aktivliklər & SLA" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-2.5">Növ</th>
              <th className="px-3.5 py-2.5">Mövzu &amp; Müştəri</th>
              <th className="px-3.5 py-2.5">Son Tarix</th>
              <th className="px-3.5 py-2.5">Məsul</th>
              <SchemaThCells schema={actSchema} className="px-3.5 py-2.5" />
              <th className="px-3.5 py-2.5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {items.map((a) => (
              <tr key={a.id} className={a.status === "done" ? "opacity-55" : ""}>
                <td className="px-3.5 py-2.5">
                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${a.record_kind === "ticket" ? "bg-red-100 text-red-800" : "bg-[#F2F2F7] text-[#1E1E1E]"}`}>
                    {a.record_kind === "ticket" ? "SLA Şikayət" : a.activity_type}
                  </span>
                </td>
                <td className="px-3.5 py-2.5">
                  <div className="font-semibold text-[#1E1E1E]">{a.subject}</div>
                  <div className="text-[11px] text-[#3A3A3A]">{a.customer_name} {a.deal_code ? `· ${a.deal_code}` : ""}</div>
                </td>
                <td className="px-3.5 py-2.5 font-mono text-[11px]">{a.due_date}</td>
                <td className="px-3.5 py-2.5">{a.owner_name}</td>
                <SchemaTdCells schema={actSchema} rowId={a.id} className="px-3.5 py-2.5" />
                <td className="px-3.5 py-2.5 text-right">
                  {a.status === "done" ? (
                    <span className="text-emerald-700 font-semibold">Tamamlandı ✓</span>
                  ) : (
                    <button onClick={() => handleDone(a.id)} className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                      <CheckCircle2 className="w-3 h-3" /> Bitir
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

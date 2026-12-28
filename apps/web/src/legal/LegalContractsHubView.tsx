"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileSignature,
  FileText,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { HR_API_BASE, LEGAL_API_BASE, apiFetch, downloadApiFile } from "@/lib/api";
import { LegalTemplatesBuilderView } from "./LegalDocsAndTemplatesViews";
import { ErpLinkButton } from "@/erp/ErpNavigationContext";
import { useCompanyContext } from "@/erp/CompanyContext";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";
import {
  DynamicTargetInputs,
  SchemaManageButton,
  SchemaTdCells,
  SchemaThCells,
  useDynamicColumns,
  useTargetFormDynamicColumns,
} from "@/components/data-grid/UniversalDynamicColumns";

function fmtAzn(v: string | number | undefined) {
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₼`;
}

const COMMERCIAL_TYPE_LABELS: Record<string, string> = {
  forwarding: "Müştəri Ekspedisiya",
  carrier: "Subpodrat Daşıyıcı",
  foreign_agent: "Xarici Agent",
  insurance: "CMR / Yük Sığortası",
  warehouse_lease: "Anbar İcarəsi",
  nda: "Məxfilik (NDA)",
};

const HR_TYPE_LABELS: Record<string, string> = {
  employment_indefinite: "Əmək (Müddətsiz)",
  employment_fixed: "Əmək (Müddətli)",
  driver_material_liability: "Sürücü Maddi Məsuliyyət",
  service_agreement: "Xidməti Müqavilə",
  nda: "Məxfilik (HR NDA)",
};

type HubTab = "all" | "templates" | "commercial" | "hr";

interface UnifiedContractRow {
  uid: string;
  rawId: string;
  source: "commercial" | "hr" | "template_doc";
  number: string;
  title: string;
  typeLabel: string;
  partyName: string;
  partyMeta: string;
  startDate: string;
  endDate: string;
  daysLeft: number | null;
  valueAzn: number | null;
  status: string;
  esignStatus: string;
  downloadUrl?: string;
  previewText?: string;
  originalFilename?: string;
  raw: any;
}

export function LegalContractsHubView({
  onNotify,
  sectionMode,
}: {
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const { companies, activeCompany, defaultCompany, getCompanyById } = useCompanyContext();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const contractsSchema = useDynamicColumns("legal", "legal_contracts");
  const [subTab, setSubTab] = useState<HubTab>(isOpsOnly ? "templates" : "all");
  const [search, setSearch] = useState("");
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const [commercialContracts, setCommercialContracts] = useState<any[]>([]);
  const [hrContracts, setHrContracts] = useState<any[]>([]);
  const [hrAvailable, setHrAvailable] = useState(true);
  const [templateDocs, setTemplateDocs] = useState<any[]>([]);

  // Create Commercial Contract modal
  const contractDynamic = useTargetFormDynamicColumns("legal", "legal_contract_create");
  const [showCreate, setShowCreate] = useState(false);
  const [cType, setCType] = useState("forwarding");
  const [cpName, setCpName] = useState("");
  const [cpVoen, setCpVoen] = useState("");
  const [cVal, setCVal] = useState("50000");
  const [cStart, setCStart] = useState(new Date().toISOString().slice(0, 10));
  const [cEnd, setCEnd] = useState("");
  const [cLiability, setCLiability] = useState("8.33 SDR / kq (CMR)");
  const [cNotes, setCNotes] = useState("");
  const [cAutoRenew, setCAutoRenew] = useState(true);

  // Preview modal
  const [previewRow, setPreviewRow] = useState<UnifiedContractRow | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [commRes, docRes, hrRes] = await Promise.allSettled([
        apiFetch<any>("/api/v1/legal/contracts"),
        apiFetch<any>("/api/v1/legal/documents?category=contract"),
        apiFetch<any>("/api/v1/hr/contracts"),
      ]);
      if (commRes.status === "fulfilled") {
        setCommercialContracts(commRes.value.contracts || []);
      }
      if (docRes.status === "fulfilled") {
        setTemplateDocs(docRes.value.documents || []);
      }
      if (hrRes.status === "fulfilled") {
        setHrContracts(hrRes.value.contracts || []);
        setHrAvailable(true);
      } else {
        setHrContracts([]);
        setHrAvailable(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const unifiedRows = useMemo<UnifiedContractRow[]>(() => {
    const out: UnifiedContractRow[] = [];

    for (const c of commercialContracts) {
      out.push({
        uid: `comm-${c.id}`,
        rawId: c.id,
        source: "commercial",
        number: c.contract_number,
        title: `${COMMERCIAL_TYPE_LABELS[c.contract_type] || c.contract_type} — ${c.counterparty_name}`,
        typeLabel: COMMERCIAL_TYPE_LABELS[c.contract_type] || c.contract_type,
        partyName: c.counterparty_name,
        partyMeta: c.counterparty_voen ? `VÖEN: ${c.counterparty_voen}` : c.liability_limit || "Kommersiya",
        startDate: c.start_date || "—",
        endDate: c.end_date || "Müddətsiz",
        daysLeft: typeof c.days_left === "number" ? c.days_left : null,
        valueAzn: Number(c.contract_value_azn ?? 0),
        status: c.status || "active",
        esignStatus: c.esign_status || "pending_signature",
        raw: c,
      });
    }

    for (const h of hrContracts) {
      let daysLeft: number | null = null;
      if (h.end_date) {
        const diff = Math.ceil((new Date(h.end_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
        if (Number.isFinite(diff)) daysLeft = diff;
      }
      out.push({
        uid: `hr-${h.id}`,
        rawId: h.id,
        source: "hr",
        number: h.contract_number || h.id.slice(0, 8),
        title: h.title || `${HR_TYPE_LABELS[h.contract_type] || h.contract_type}`,
        typeLabel: HR_TYPE_LABELS[h.contract_type] || h.contract_type || "Əmək Müqaviləsi",
        partyName: h.employee_name || "Əməkdaş",
        partyMeta: h.position || h.department || "HR / Kadr",
        startDate: h.start_date || "—",
        endDate: h.end_date || "Müddətsiz",
        daysLeft,
        valueAzn: h.salary_azn ? Number(h.salary_azn) : null,
        status: h.status || "active",
        esignStatus: h.esign_status || "pending",
        downloadUrl: h.download_url ? `${HR_API_BASE}${h.download_url}` : undefined,
        previewText: h.body_text || undefined,
        raw: h,
      });
    }

    for (const d of templateDocs) {
      out.push({
        uid: `doc-${d.id}`,
        rawId: d.id,
        source: "template_doc",
        number: d.doc_number,
        title: d.title,
        typeLabel: d.template_id ? "Şablondan Müqavilə" : "Arxiv Müqavilə Sənədi",
        partyName: d.counterparty_name || "Şirkət daxili",
        partyMeta: d.shipment_code ? `Daşıma: ${d.shipment_code}` : d.original_filename || "Sənəd",
        startDate: d.created_at ? String(d.created_at).slice(0, 10) : "—",
        endDate: d.expiry_date || "—",
        daysLeft: null,
        valueAzn: null,
        status: "active",
        esignStatus: d.esign_status || "pending_signature",
        downloadUrl: d.download_url,
        previewText: d.content_text || undefined,
        originalFilename: d.original_filename,
        raw: d,
      });
    }

    return out;
  }, [commercialContracts, hrContracts, templateDocs]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (subTab === "commercial" && row.source !== "commercial") return false;
      if (subTab === "hr" && row.source !== "hr") return false;
      if (expiringOnly && !(row.daysLeft !== null && row.daysLeft <= 30)) return false;
      if (!q) return true;
      return `${row.number} ${row.title} ${row.typeLabel} ${row.partyName} ${row.partyMeta}`.toLowerCase().includes(q);
    });
  }, [unifiedRows, subTab, expiringOnly, search]);

  const totalCommercialValue = useMemo(
    () => commercialContracts.reduce((acc, c) => acc + Number(c.contract_value_azn || 0), 0),
    [commercialContracts]
  );

  const expiringCount = useMemo(
    () => unifiedRows.filter((r) => r.daysLeft !== null && r.daysLeft <= 30 && r.status === "active").length,
    [unifiedRows]
  );

  const handleCreateCommercial = async (e: React.FormEvent) => {
    e.preventDefault();
    const reqErr = contractDynamic.validateRequired();
    if (reqErr) {
      onNotify(`Xəta: ${reqErr}`);
      return;
    }
    try {
      const res = await apiFetch<any>("/api/v1/legal/contracts", {
        method: "POST",
        body: JSON.stringify({
          contract_type: cType,
          counterparty_name: cpName,
          counterparty_voen: cpVoen,
          contract_value_azn: cVal || "0",
          start_date: cStart || new Date().toISOString().slice(0, 10),
          end_date: cEnd || null,
          liability_limit: cLiability,
          auto_renew: cAutoRenew,
          notes: cNotes,
        }),
      });
      if (res?.id) {
        await contractDynamic.saveForRow(String(res.id));
        await contractsSchema.reload();
      }
      contractDynamic.reset();
      setShowCreate(false);
      setCpName("");
      setCpVoen("");
      setCEnd("");
      setCNotes("");
      await loadAll();
      onNotify(`Yeni müqavilə qeydə alındı: ${res.contract_number}`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "Müqavilə yaradılmadı"}`);
    }
  };

  const handleToggleStatus = async (row: UnifiedContractRow, nextStatus: string) => {
    if (row.source !== "commercial") return;
    await apiFetch(`/api/v1/legal/contracts/${row.rawId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadAll();
    onNotify(`${row.number} statusu yeniləndi: ${nextStatus}`);
  };

  const handleDeleteCommercial = async (row: UnifiedContractRow) => {
    if (row.source !== "commercial") return;
    await apiFetch(`/api/v1/legal/contracts/${row.rawId}`, { method: "DELETE" });
    await loadAll();
    onNotify(`Müqavilə silindi: ${row.number}`);
  };

  return (
    <div className="space-y-4">
      {/* KPI Header */}
      {!isTableOnly && (
      <>
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#DDF32C] uppercase tracking-wider">
            <FileSignature className="w-3.5 h-3.5" />
            <span>HÜQUQ · VAHİD MÜQAVİLƏLƏR MƏRKƏZİ &amp; ŞABLON STUDİYASI</span>
          </div>
          <h2 className="text-[20px] font-bold text-white">Şirkətin Bütün Müqavilələri ({unifiedRows.length})</h2>
          <p className="text-[12px] text-[#CFCFD8]">
            Kommersiya, daşıyıcı, əmək (HR) və şablondan yaradılan bütün müqavilələr bir mərkəzdə idarə olunur.
          </p>
          {companies.length > 0 && (
            <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-white font-semibold">
                <Building2 className="w-3.5 h-3.5 text-[#DDF32C]" />
                {activeCompany
                  ? `Aktiv şirkət: ${activeCompany.name}${activeCompany.voen ? ` · VÖEN: ${activeCompany.voen}` : ""}`
                  : `Holdinq Rejimi · Bütün Şirkətlər (${companies.length})${defaultCompany ? ` · Əsas: ${defaultCompany.short_name || defaultCompany.name}` : ""}`}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ErpLinkButton
            target={{ area: "tables", tab: "documents_vault" }}
            className="px-3 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            Sənədlər (Drive)
          </ErpLinkButton>
          {!isTableOnly && (
            <button
              type="button"
              onClick={() => setSubTab("templates")}
              className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#DDF32C]" />
              <span>Şablondan Müqavilə Yarat</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="uyol-btn-primary px-4 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Yeni Müqavilə</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#555555]">Kommersiya Müqavilələri</div>
          <div className="text-[20px] font-bold text-[#1E1E1E] mt-0.5">{commercialContracts.length}</div>
          <div className="text-[11px] text-[#555555] mt-0.5">Ümumi dəyər: <b>{fmtAzn(totalCommercialValue)}</b></div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#555555]">Əmək Müqavilələri (HR)</div>
          <div className="text-[20px] font-bold text-[#1E1E1E] mt-0.5">{hrContracts.length}</div>
          <div className="text-[11px] text-[#555555] mt-0.5">{hrAvailable ? "HR servisindən canlı sinxron" : "HR servisi bağlıdır"}</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#555555]">Şablon Sənədləri</div>
          <div className="text-[20px] font-bold text-[#1E1E1E] mt-0.5">{templateDocs.length}</div>
          <div className="text-[11px] text-[#555555] mt-0.5">Şablon Studiyasından yaradılan</div>
        </div>
        <div
          onClick={() => {
            setSubTab("all");
            setExpiringOnly((v) => !v);
          }}
          className={`uyol-card p-3.5 cursor-pointer transition-colors ${expiringCount > 0 ? "border-amber-400 bg-amber-50/50" : ""}`}
        >
          <div className="text-[11px] text-[#555555] inline-flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span>30 Gün İçində Bitənlər</span>
          </div>
          <div className="text-[20px] font-bold text-amber-800 mt-0.5">{expiringCount}</div>
          <div className="text-[11px] text-[#555555] mt-0.5">{expiringOnly ? "Filtr aktivdir (kliklə sıfırla)" : "Filtr etmək üçün kliklə"}</div>
        </div>
      </div>
      </>
      )}

      {/* Inner Sub-Tabs */}
      {isOpsOnly ? (
        <SplitTableRedirectCard
          title="Şirkətin Bütün Müqavilələri Cədvəli"
          count={unifiedRows.length}
          tableId="contracts"
          description="Kommersiya, HR və şablon müqavilələrinin tam siyahısı, axtarışı, bağlanması və silinməsi «Cədvəl hissəsi»-ndədir."
        />
      ) : (
      <div className="uyol-card p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            isTableOnly
              ? [
                  { id: "all", label: `Bütün Müqavilələr (${unifiedRows.length})`, icon: FileSignature },
                  { id: "commercial", label: `Kommersiya (${commercialContracts.length})`, icon: Briefcase },
                  { id: "hr", label: `Əmək / HR (${hrContracts.length})`, icon: Users },
                ]
              : [
                  { id: "all", label: `Bütün Müqavilələr (${unifiedRows.length})`, icon: FileSignature },
                  { id: "templates", label: "Şablon Studiyası", icon: Sparkles },
                  { id: "commercial", label: `Kommersiya (${commercialContracts.length})`, icon: Briefcase },
                  { id: "hr", label: `Əmək / HR (${hrContracts.length})`, icon: Users },
                ]
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as HubTab)}
                className={`px-3.5 py-2 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? "bg-[#1E1E1E] text-[#DDF32C]"
                    : "text-[#333333] hover:bg-[#F2F2F7]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {subTab !== "templates" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#666666] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Müqavilə №, kontragent, VÖEN..."
                className="uyol-input pl-8 pr-3 py-1.5 text-[12px] w-60"
              />
            </div>
            <SchemaManageButton schema={contractsSchema} tableTitle="Şirkət Müqavilələri" />
          </div>
        )}
      </div>
      )}

      {/* Tab Content */}
      {isOpsOnly || subTab === "templates" ? (
        <LegalTemplatesBuilderView
          onNotify={onNotify}
          onGenerated={() => {
            loadAll();
          }}
        />
      ) : (
        <div className="uyol-card overflow-x-auto">
          {loading && unifiedRows.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#666666]">Müqavilələr yüklənir...</div>
          ) : filteredRows.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <div className="text-[13.5px] font-semibold text-[#1E1E1E]">Göstəriləcək müqavilə tapılmadı</div>
              <p className="text-[12px] text-[#555555]">
                Yeni kommersiya müqaviləsi əlavə edə və ya Şablon Studiyasından hazır müqavilə yarada bilərsiniz.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-3.5 py-3">Mənbə &amp; Müqavilə №</th>
                  <th className="px-3.5 py-3">Kontragent / Əməkdaş</th>
                  <th className="px-3.5 py-3">Növ</th>
                  <th className="px-3.5 py-3">Müddət</th>
                  <th className="px-3.5 py-3 text-right">Dəyər / Maaş</th>
                  <th className="px-3.5 py-3">Status</th>
                  <SchemaThCells schema={contractsSchema} className="px-3.5 py-3" />
                  <th className="px-3.5 py-3 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6]">
                {filteredRows.map((row) => {
                  const sourceBadge =
                    row.source === "commercial"
                      ? { label: "Kommersiya", cls: "bg-[#1E1E1E] text-[#DDF32C]" }
                      : row.source === "hr"
                        ? { label: "Əmək (HR)", cls: "bg-blue-100 text-blue-900" }
                        : { label: "Şablon Sənədi", cls: "bg-emerald-100 text-emerald-900" };
                  return (
                    <tr
                      key={row.uid}
                      className={row.daysLeft !== null && row.daysLeft <= 30 ? "bg-amber-50/50" : "hover:bg-[#FAFAFC]"}
                    >
                      <td className="px-3.5 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${sourceBadge.cls}`}>
                            {sourceBadge.label}
                          </span>
                          {companies.length > 1 && (() => {
                            const ent = getCompanyById(row.raw?.company_id);
                            if (!ent) return null;
                            return (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border"
                                style={{
                                  borderColor: `${ent.color}55`,
                                  backgroundColor: `${ent.color}18`,
                                  color: "#1E1E1E",
                                }}
                                title={ent.name}
                              >
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: ent.color }} />
                                {ent.code}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="font-mono font-semibold text-[#1E1E1E] mt-1">{row.number}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-[#1E1E1E]">{row.partyName}</div>
                        <div className="text-[10.5px] text-[#555555]">{row.partyMeta}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-medium text-[#1E1E1E]">{row.typeLabel}</div>
                        {row.source === "template_doc" && (
                          <div className="text-[10.5px] text-[#555555] truncate max-w-[200px]">{row.title}</div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 font-mono text-[11px] whitespace-nowrap">
                        <div>{row.startDate} → {row.endDate}</div>
                        {row.daysLeft !== null && row.daysLeft <= 30 && (
                          <div className="text-amber-800 font-semibold">
                            {row.daysLeft < 0 ? `Vaxtı keçib (${Math.abs(row.daysLeft)}g)` : `${row.daysLeft} gün qalıb!`}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right font-bold whitespace-nowrap">
                        {row.valueAzn !== null ? fmtAzn(row.valueAzn) : "—"}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                            row.status === "active"
                              ? "bg-emerald-100 text-emerald-800"
                              : row.status === "expired" || row.status === "terminated"
                                ? "bg-red-100 text-red-800"
                                : "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {row.status === "active"
                            ? "Aktiv"
                            : row.status === "expired"
                              ? "Bitib"
                              : row.status === "terminated"
                                ? "Ləğv edilib"
                                : row.status}
                        </span>
                      </td>
                      <SchemaTdCells
                        schema={contractsSchema}
                        rowId={row.source === "commercial" ? row.rawId : row.uid}
                        className="px-3.5 py-3"
                      />
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {(row.previewText || row.source === "commercial") && (
                            <button
                              type="button"
                              onClick={() => setPreviewRow(row)}
                              className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" /> Bax
                            </button>
                          )}
                          {row.downloadUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                row.downloadUrl!.startsWith("http")
                                  ? window.open(row.downloadUrl, "_blank")
                                  : downloadApiFile(row.downloadUrl!)
                              }
                              className="uyol-btn-dark px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3 h-3" /> Endir
                            </button>
                          )}
                          {row.source === "commercial" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleStatus(row, row.status === "active" ? "terminated" : "active")
                                }
                                className="uyol-btn-secondary px-2 py-1 text-[11px] cursor-pointer"
                                title={row.status === "active" ? "Ləğv et" : "Yenidən aktiv et"}
                              >
                                {row.status === "active" ? "Bağla" : "Aktiv et"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCommercial(row)}
                                className="uyol-btn-secondary px-2 py-1 text-[11px] text-red-700 cursor-pointer"
                                title="Sil"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Create New Commercial Contract Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCommercial}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni Şirkət Müqaviləsi Qeydə Alın</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Müqavilə Növü</label>
                  <select value={cType} onChange={(e) => setCType(e.target.value)} className="uyol-input w-full px-3 py-2">
                    {Object.entries(COMMERCIAL_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Dəyər (AZN)</label>
                  <input type="number" value={cVal} onChange={(e) => setCVal(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Kontragent Şirkət *</label>
                  <input value={cpName} onChange={(e) => setCpName(e.target.value)} placeholder="Məs: AzTrans MMC" className="uyol-input w-full px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Kontragent VÖEN</label>
                  <input value={cpVoen} onChange={(e) => setCpVoen(e.target.value)} placeholder="10 rəqəmli VÖEN" className="uyol-input w-full px-3 py-2 font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Başlama Tarixi</label>
                  <input type="date" value={cStart} onChange={(e) => setCStart(e.target.value)} className="uyol-input w-full px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Bitmə Tarixi (boş = müddətsiz)</label>
                  <input type="date" value={cEnd} onChange={(e) => setCEnd(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Məsuliyyət Limiti / Tənzimləyici Qanun</label>
                <input value={cLiability} onChange={(e) => setCLiability(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Əlavə Qeydlər</label>
                <textarea rows={2} value={cNotes} onChange={(e) => setCNotes(e.target.value)} className="uyol-input w-full px-3 py-2" placeholder="Ödəniş şərtləri, əlavə maddələr..." />
              </div>
              <label className="inline-flex items-center gap-2 text-[12px] cursor-pointer">
                <input type="checkbox" checked={cAutoRenew} onChange={(e) => setCAutoRenew(e.target.checked)} />
                <span>Müddət bitdikdə avtomatik uzadılma (Auto-renew)</span>
              </label>
              <DynamicTargetInputs controller={contractDynamic} />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold cursor-pointer">
                Müqaviləni Yadda Saxlayın
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Contract Preview Modal */}
      {previewRow && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">{previewRow.number} — {previewRow.title}</h4>
              <button type="button" onClick={() => setPreviewRow(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-[12.5px]">
              {previewRow.previewText ? (
                <pre className="p-4 rounded-[10px] bg-white border border-[#E6E6E6] whitespace-pre-wrap font-sans leading-relaxed">
                  {previewRow.previewText}
                </pre>
              ) : (
                <div className="grid grid-cols-2 gap-3 p-4 rounded-[10px] bg-[#F2F2F7]">
                  <div><span className="text-[#666666] block text-[11px]">Kontragent</span><b>{previewRow.partyName}</b></div>
                  <div><span className="text-[#666666] block text-[11px]">Növ</span><b>{previewRow.typeLabel}</b></div>
                  <div><span className="text-[#666666] block text-[11px]">Müddət</span><b className="font-mono">{previewRow.startDate} → {previewRow.endDate}</b></div>
                  <div><span className="text-[#666666] block text-[11px]">Dəyər</span><b>{previewRow.valueAzn !== null ? fmtAzn(previewRow.valueAzn) : "—"}</b></div>
                  <div className="col-span-2"><span className="text-[#666666] block text-[11px]">Ətraflı / Qeydlər</span><span>{previewRow.raw?.notes || previewRow.partyMeta}</span></div>
                </div>
              )}
              <div className="flex justify-end gap-2">
                {previewRow.downloadUrl && (
                  <a
                    href={previewRow.downloadUrl.startsWith("http") ? previewRow.downloadUrl : `${LEGAL_API_BASE}${previewRow.downloadUrl}?inline=true`}
                    target="_blank"
                    rel="noreferrer"
                    className="uyol-btn-secondary px-3.5 py-2 text-[12px]"
                  >
                    Yeni Tabda Aç
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Çap Et / PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

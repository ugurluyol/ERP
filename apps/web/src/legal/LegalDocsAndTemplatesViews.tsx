"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Download,
  Eye,
  FilePlus2,
  FileSignature,
  FileText,
  FolderArchive,
  KeyRound,
  Plus,
  Printer,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { LEGAL_API_BASE, apiFetch, downloadApiFile } from "@/lib/api";
import { useCompanyContext, type LegalEntityItem } from "@/erp/CompanyContext";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";

function fmtAzn(v: string | number | undefined) {
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₼`;
}

const ESIGN_BADGE: Record<string, { label: string; cls: string }> = {
  not_required: { label: "E-İmza tələb edilmir", cls: "bg-gray-100 text-gray-700" },
  pending_signature: { label: "E-İmza gözləyir", cls: "bg-amber-100 text-amber-900" },
  ready_for_provider: { label: "E-İmza paketi hazırdır", cls: "bg-[#DDF32C] text-[#1E1E1E]" },
  signed_verified: { label: "E-İmza təsdiqlənib ✓", cls: "bg-emerald-100 text-emerald-800" },
};

// ============================================================================
// SCREEN 1: Hüquq & Gömrük İcmal Paneli (Dashboard)
// ============================================================================
export function LegalDashboardView({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      setData(await apiFetch<any>("/api/v1/legal/dashboard"));
    } catch (e: any) {
      setErr(e.message || "Hüquq icmalı yüklənə bilmədi.");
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
  if (!data) return <div className="uyol-card p-8 text-center text-[13px]">Hüquq paneli yüklənir...</div>;

  const k = data.kpis;
  return (
    <div className="space-y-4">
      {/* E-Imza Integration Readiness Notice */}
      <div className="p-3.5 rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] flex flex-wrap items-center justify-between gap-3 text-[12px]">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-4 h-4 text-[#DDF32C] shrink-0" />
          <span>
            <b>E-İmza Hazırlıq Rejimi:</b> Bütün sənədlər üçün <b>ASAN İmza / SİMA İmza / e-imza.az</b> SHA-256 kriptoqrafik paketi hazırdır (canlı provayder açarları sonradan qoşulacaq).
          </span>
        </div>
        <button onClick={() => onNavigate("documents")} className="uyol-btn-primary px-3 py-1.5 text-[11.5px] cursor-pointer">
          Sənəd Arxivinə Keçin
        </button>
      </div>

      {data.permit_alerts?.length > 0 && (
        <div className="p-4 rounded-[12px] bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-[12.5px] text-amber-950">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">DOZVOL / Beynəlxalq İcazə Xəbərdarlığı ({data.permit_alerts.length})</div>
              <div>
                {data.permit_alerts.map((a: any) => `${a.title} (${a.days_left} gün · qalıq: ${a.quota_remaining})`).join(" · ")}
              </div>
            </div>
          </div>
          <button onClick={() => onNavigate("permits")} className="uyol-btn-dark px-3.5 py-2 text-[12px] cursor-pointer">
            DOZVOL &amp; İcazələr
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="uyol-card p-4 cursor-pointer hover:border-[#1E1E1E]" onClick={() => onNavigate("documents")}>
          <div className="text-[11.5px] text-[#3A3A3A]">Sənəd Arxivi &amp; Şablonlar</div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{k.total_documents} sənəd · {k.total_templates} şablon</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">E-İmza gözləyən: <b>{k.esign_pending_docs}</b></div>
        </div>

        <div className="uyol-card p-4 bg-[#1E1E1E] text-[#F2F2F2] cursor-pointer" onClick={() => onNavigate("customs")}>
          <div className="text-[11.5px] text-[#CCCCCC]">DGK Gömrük Bəyannamələri</div>
          <div className="text-[22px] font-bold text-[#DDF32C] mt-1">{k.customs_declarations_total} bəyannamə</div>
          <div className="text-[11px] text-[#F2F2F2]/80 mt-1">
            İcradadır: <b>{k.customs_in_process}</b> · Qırmızı xətt: <b className="text-red-400">{k.customs_red_corridor}</b>
          </div>
        </div>

        <div className="uyol-card p-4 cursor-pointer hover:border-[#1E1E1E]" onClick={() => onNavigate("claims")}>
          <div className="text-[11.5px] text-[#3A3A3A]">Açıq Yük İddiaları (CMR Claims)</div>
          <div className="text-[22px] font-bold text-red-700 mt-1">{fmtAzn(k.open_claims_azn)}</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">Aktiv hüquqi iş: <b>{k.open_claims_count}</b></div>
        </div>

        <div className="uyol-card p-4 cursor-pointer hover:border-[#1E1E1E]" onClick={() => onNavigate("contracts")}>
          <div className="text-[11.5px] text-[#3A3A3A]">Aktiv Kommersiya Müqavilələri</div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{k.active_commercial_contracts}</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">DOZVOL / İcazə xəbərdarlığı: <b>{k.permit_alerts_count}</b></div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <button onClick={() => onNavigate("templates")} className="uyol-card p-4 text-left hover:bg-[#FCFCFC] cursor-pointer space-y-1">
          <div className="font-semibold text-[14px] text-[#1E1E1E] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#1E1E1E]" /> Şablon Studiyası
          </div>
          <p className="text-[12px] text-[#3A3A3A]">Hazır CMR, Ekspedisiya, Reklamasiya, Vəkalətnamə şablonlarından istifadə edin və ya öz şablonunuzu yaradın.</p>
        </button>
        <button onClick={() => onNavigate("customs")} className="uyol-card p-4 text-left hover:bg-[#FCFCFC] cursor-pointer space-y-1">
          <div className="font-semibold text-[14px] text-[#1E1E1E]">Gömrük Bəyannamələri (DGK)</div>
          <p className="text-[12px] text-[#3A3A3A]">IM-40, EX-10, TR-80 rejimləri, XİF MN kodları, rüsum və 18% gömrük ƏDV kalkulyatoru.</p>
        </button>
        <button onClick={() => onNavigate("permits")} className="uyol-card p-4 text-left hover:bg-[#FCFCFC] cursor-pointer space-y-1">
          <div className="font-semibold text-[14px] text-[#1E1E1E]">DOZVOL &amp; TIR Carnet Kvotaları</div>
          <p className="text-[12px] text-[#3A3A3A]">Türkiyə/Avropa icazə blankları, ABADA TIR Carnet və CMR sığorta müddətlərinə nəzarət.</p>
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 2: Sənəd Arxivi & E-İmza Hazırlığı (Document Vault)
// ============================================================================
export function LegalDocumentVaultView({ onNotify }: { onNotify: (msg: string) => void }) {
  const docSchema = useDynamicColumns("legal", "legal_documents");
  const [docs, setDocs] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [catFilter, setCatFilter] = useState("");
  const [showUpload, setShowUpload] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<any>(null);
  const [esignDoc, setEsignDoc] = useState<any>(null);
  const [esignProvider, setEsignProvider] = useState("asan_imza");
  const [esignSigner, setEsignSigner] = useState("Elşən Məmmədov");

  // Upload form
  const [upTitle, setUpTitle] = useState("");
  const [upCat, setUpCat] = useState("cmr");
  const [upShip, setUpShip] = useState("");
  const [upCp, setUpCp] = useState("");
  const [upFile, setUpFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    const qs = catFilter ? `?category=${catFilter}` : "";
    const [dRes, mRes] = await Promise.all([
      apiFetch<any>(`/api/v1/legal/documents${qs}`),
      apiFetch<any>("/api/v1/legal/meta"),
    ]);
    setDocs(dRes.documents || []);
    setCategories(mRes.doc_categories || []);
  }, [catFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upFile) return;
    const fd = new FormData();
    fd.append("title", upTitle);
    fd.append("category", upCat);
    fd.append("shipment_code", upShip);
    fd.append("counterparty_name", upCp);
    fd.append("file", upFile);
    try {
      const created = await apiFetch<any>("/api/v1/legal/documents/upload", { method: "POST", body: fd });
      setShowUpload(false);
      setUpTitle("");
      setUpShip("");
      setUpCp("");
      setUpFile(null);
      await load();
      onNotify(`Sənəd arxivdə saxlanıldı: ${created.doc_number} (SHA-256 hesablandı).`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handlePrepareEsign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esignDoc) return;
    const res = await apiFetch<any>(`/api/v1/legal/documents/${esignDoc.id}/esign/prepare`, {
      method: "POST",
      body: JSON.stringify({ provider: esignProvider, signer_name: esignSigner }),
    });
    setEsignDoc(null);
    await load();
    onNotify(`${res.envelope.provider_label} paketi hazırdır (TX: ${res.envelope.transaction_id}).`);
  };

  return (
    <div className="space-y-4">
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
            <FolderArchive className="w-4 h-4" /> Mərkəzi Sənəd Arxivi &amp; E-İmza Hazırlığı ({docs.length})
          </h3>
          <p className="text-[11.5px] text-[#3A3A3A]">Bütün CMR, BoL, AWB, Müqavilə, Sertifikat və şablondan yaradılmış sənədlər burada yadda saxlanılır.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
            <option value="">Bütün kateqoriyalar</option>
            {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <SchemaManageButton schema={docSchema} tableTitle="Sənəd Arxivi" />
          <button onClick={() => setShowUpload(true)} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> + Sənəd Yüklə
          </button>
        </div>
      </div>

      <div className="uyol-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">Sənəd № &amp; Başlıq</th>
              <th className="px-3.5 py-3">Kateqoriya / Daşıma</th>
              <th className="px-3.5 py-3">Kontragent</th>
              <th className="px-3.5 py-3">E-İmza Statusu</th>
              <SchemaThCells schema={docSchema} className="px-3.5 py-3" />
              <th className="px-3.5 py-3 text-right">Əməliyyatlar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {docs.map((d) => {
              const eb = ESIGN_BADGE[d.esign_status] || ESIGN_BADGE.not_required;
              return (
                <tr key={d.id}>
                  <td className="px-3.5 py-3">
                    <div className="font-semibold text-[#1E1E1E]">{d.title}</div>
                    <div className="text-[10.5px] font-mono text-[#3A3A3A]">{d.doc_number} · {d.original_filename}</div>
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="font-medium">{d.category_label}</div>
                    <div className="text-[10.5px] font-mono text-[#3A3A3A]">{d.shipment_code || "Ümumi"}</div>
                  </td>
                  <td className="px-3.5 py-3">{d.counterparty_name || "—"}</td>
                  <td className="px-3.5 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${eb.cls}`}>{eb.label}</span>
                    {d.esign_transaction_id && <div className="text-[10px] font-mono text-[#3A3A3A] mt-0.5">{d.esign_transaction_id}</div>}
                  </td>
                  <SchemaTdCells schema={docSchema} rowId={d.id} className="px-3.5 py-3" />
                  <td className="px-3.5 py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1">
                      <button onClick={() => setPreviewDoc(d)} className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                        <Eye className="w-3 h-3" /> Bax
                      </button>
                      <button onClick={() => downloadApiFile(d.download_url)} className="uyol-btn-dark px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                        <Download className="w-3 h-3" /> Endir
                      </button>
                      <button onClick={() => setEsignDoc(d)} className="uyol-btn-primary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                        <FileSignature className="w-3 h-3" /> E-İmza
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Upload Modal */}
      {showUpload && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleUpload} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Sənəd Arxivinə Fayl Yükləyin</h4>
              <button type="button" onClick={() => setShowUpload(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <input value={upTitle} onChange={(e) => setUpTitle(e.target.value)} placeholder="Sənəd başlığı *" className="uyol-input w-full px-3 py-2" required />
              <select value={upCat} onChange={(e) => setUpCat(e.target.value)} className="uyol-input w-full px-3 py-2">
                {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input value={upShip} onChange={(e) => setUpShip(e.target.value)} placeholder="Daşıma kodu (UY-...)" className="uyol-input px-3 py-2" />
                <input value={upCp} onChange={(e) => setUpCp(e.target.value)} placeholder="Kontragent adı" className="uyol-input px-3 py-2" />
              </div>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.txt" onChange={(e) => setUpFile(e.target.files?.[0] || null)} required />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Arxivdə Saxlayın</button>
            </div>
          </form>
        </div>
      )}

      {/* E-Imza Prepare Modal */}
      {esignDoc && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handlePrepareEsign} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">E-İmza İnteqrasiya Paketi (Hazırlıq)</h4>
              <button type="button" onClick={() => setEsignDoc(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div className="p-3 rounded bg-[#F2F2F7] text-[11.5px]">
                <b>{esignDoc.doc_number}</b> — {esignDoc.title}
                <div className="font-mono text-[10px] break-all mt-1 text-[#3A3A3A]">SHA-256: {esignDoc.sha256_hash}</div>
              </div>
              <select value={esignProvider} onChange={(e) => setEsignProvider(e.target.value)} className="uyol-input w-full px-3 py-2">
                <option value="asan_imza">ASAN İmza (Mobil ID)</option>
                <option value="sima_imza">SİMA İmza (AzInTelecom)</option>
                <option value="e_imza_az">Elektron İmza (e-imza.az)</option>
              </select>
              <input value={esignSigner} onChange={(e) => setEsignSigner(e.target.value)} placeholder="İmzalayan şəxs" className="uyol-input w-full px-3 py-2" required />
              <p className="text-[11px] text-[#3A3A3A]">
                Qeyd: Canlı hökumət E-İmza API açarları qoşulana qədər sistem kriptoqrafik SHA-256 paketi və əməliyyat ID-ni hazır vəziyyətdə saxlayır.
              </p>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">E-İmza Paketini Hazırlayın</button>
            </div>
          </form>
        </div>
      )}

      {/* Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">{previewDoc.doc_number} — {previewDoc.title}</h4>
              <button onClick={() => setPreviewDoc(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              {previewDoc.content_text ? (
                <pre className="p-4 rounded-[10px] bg-white border border-[#E6E6E6] whitespace-pre-wrap font-sans text-[12.5px] leading-relaxed">
                  {previewDoc.content_text}
                </pre>
              ) : (
                <div className="p-6 text-center text-[12.5px] bg-[#F2F2F7] rounded-[10px]">
                  Bu sənəd fayl formatındadır ({previewDoc.original_filename}). Baxmaq üçün aşağıdakı düymədən açın.
                </div>
              )}
              <div className="flex justify-end gap-2">
                <a href={`${LEGAL_API_BASE}${previewDoc.download_url}?inline=true`} target="_blank" rel="noreferrer" className="uyol-btn-secondary px-3.5 py-2 text-[12px]">
                  Yeni Tabda Aç
                </a>
                <button onClick={() => window.print()} className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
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

// ============================================================================
// SCREEN 3: Şablon Studiyası (Hazır Şablonlar + İstifadəçi Öz Şablonunu Yaradır)
// ============================================================================
export function LegalTemplatesBuilderView({
  onNotify,
  onGenerated,
}: {
  onNotify: (msg: string) => void;
  onGenerated?: (doc: any) => void;
}) {
  const { companies, activeCompany, defaultCompany } = useCompanyContext();
  const [templates, setTemplates] = useState<any[]>([]);
  const [showCreateTpl, setShowCreateTpl] = useState(false);
  const [useTpl, setUseTpl] = useState<any>(null);
  const [genEntityId, setGenEntityId] = useState("");
  const [genTitle, setGenTitle] = useState("");
  const [genShip, setGenShip] = useState("");
  const [genCp, setGenCp] = useState("");
  const [genValues, setGenValues] = useState<Record<string, string>>({});

  const buildAutoFilledValues = useCallback(
    (placeholders: string[], entity: LegalEntityItem | null): Record<string, string> => {
      const vals: Record<string, string> = { tarix: new Date().toISOString().slice(0, 10) };
      if (!entity) return vals;
      const primaryBank = entity.bank_accounts?.[0];
      for (const ph of placeholders || []) {
        const k = ph.toLowerCase();
        if (k.includes("tarix") || k === "date") {
          vals[ph] = new Date().toISOString().slice(0, 10);
        } else if (
          (k.includes("dasiyici") || k.includes("icraci") || k.includes("sirket") || k.includes("shirket") || k.includes("company")) &&
          !k.includes("voen") &&
          !k.includes("unvan") &&
          !k.includes("direktor") &&
          !k.includes("musteri") &&
          !k.includes("sifarisci")
        ) {
          vals[ph] = entity.name;
        } else if ((k.includes("voen") || k.includes("tin")) && !k.includes("musteri") && !k.includes("sifarisci")) {
          if (entity.voen) vals[ph] = entity.voen;
        } else if (k.includes("direktor") || k.includes("director") || k.includes("rehber")) {
          if (entity.director_name) vals[ph] = entity.director_name;
        } else if ((k.includes("unvan") || k.includes("address")) && !k.includes("musteri")) {
          if (entity.legal_address) vals[ph] = entity.legal_address;
        } else if (k.includes("iban") && primaryBank?.iban) {
          vals[ph] = primaryBank.iban;
        } else if (k.includes("bank") && primaryBank?.bank_name) {
          vals[ph] = primaryBank.bank_name;
        }
      }
      return vals;
    },
    []
  );

  // Custom Template Builder form
  const [tplName, setTplName] = useState("");
  const [tplCat, setTplCat] = useState("contract");
  const [tplDesc, setTplDesc] = useState("");
  const [tplBody, setTplBody] = useState(
    "XÜSUSİ RAZILAŞMA AKTI\nTarix: {{tarix}}\n\nMüştəri: {{musteri_adi}} (VÖEN: {{voen}})\nMarşrut: {{marsrut}}\nMəbləğ: {{mebleg}} AZN\n\nTərəflər şərtlərlə razılaşdılar."
  );

  const load = useCallback(async () => {
    const res = await apiFetch<any>("/api/v1/legal/templates");
    setTemplates(res.templates || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiFetch<any>("/api/v1/legal/templates", {
      method: "POST",
      body: JSON.stringify({ name: tplName, category: tplCat, description: tplDesc, body_template: tplBody }),
    });
    setShowCreateTpl(false);
    setTplName("");
    setTplDesc("");
    await load();
    onNotify(`Öz şablonunuz yaradıldı: «${created.name}» (${created.placeholders.length} dinamik sahə aşkarlandı).`);
  };

  const handleDeleteTemplate = async (t: any) => {
    await apiFetch(`/api/v1/legal/templates/${t.id}`, { method: "DELETE" });
    await load();
    onNotify(`Şablon silindi: ${t.name}`);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!useTpl) return;
    const doc = await apiFetch<any>("/api/v1/legal/documents/generate-from-template", {
      method: "POST",
      body: JSON.stringify({
        template_id: useTpl.id,
        title: genTitle || `${useTpl.name} — ${new Date().toISOString().slice(0, 10)}`,
        shipment_code: genShip,
        counterparty_name: genCp,
        values: genValues,
        esign_provider: "asan_imza",
      }),
    });
    setUseTpl(null);
    setGenValues({});
    onNotify(`Sənəd yaradıldı və Arxivdə saxlanıldı: ${doc.doc_number}!`);
    onGenerated?.(doc);
  };

  return (
    <div className="space-y-4">
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Sənəd Şablonları Studiyası (Hazır + Öz Şablonunu Yarat)</h3>
          <p className="text-[11.5px] text-[#3A3A3A]">
            İstənilən şablonda <code>{"{{deyisen_adi}}"}</code> yazaraq dinamik sahələr yarada və bir kliklə hazır sənəd çıxarıb Arxivdə saxlaya bilərsiniz.
          </p>
        </div>
        <button onClick={() => setShowCreateTpl(true)} className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" /> + Öz Şablonunu Yarat
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {templates.map((t) => (
          <div key={t.id} className="uyol-card p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="flex justify-between items-start gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${t.is_system ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#DDF32C] text-[#1E1E1E]"}`}>
                  {t.is_system ? "Hazır Şablon" : "İstifadəçi Şablonu"}
                </span>
                <span className="font-mono text-[10.5px] text-[#3A3A3A]">{t.code}</span>
              </div>
              <div className="text-[14px] font-bold text-[#1E1E1E]">{t.name}</div>
              <p className="text-[11.5px] text-[#3A3A3A]">{t.description}</p>
              <div className="flex flex-wrap gap-1 pt-1">
                {(t.placeholders || []).slice(0, 6).map((p: string) => (
                  <span key={p} className="px-1.5 py-0.5 rounded bg-[#F2F2F7] font-mono text-[10px] text-[#333333]">
                    {`{{${p}}}`}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-[#E6E6E6]">
              <button
                onClick={() => {
                  const chosenEntity = activeCompany || defaultCompany;
                  setUseTpl(t);
                  setGenEntityId(chosenEntity?.id || "");
                  setGenTitle(`${t.name}${chosenEntity ? ` · ${chosenEntity.code}` : ""} (${new Date().toISOString().slice(0, 10)})`);
                  setGenValues(buildAutoFilledValues(t.placeholders || [], chosenEntity));
                }}
                className="uyol-btn-primary flex-1 py-1.5 text-[11.5px] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" /> Sənəd Yarat
              </button>
              {!t.is_system && (
                <button onClick={() => handleDeleteTemplate(t)} className="uyol-btn-secondary px-2.5 py-1.5 text-red-700 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Create User Template Modal */}
      {showCreateTpl && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateTemplate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni İstifadəçi Sənəd Şablonu Yaradın</h4>
              <button type="button" onClick={() => setShowCreateTpl(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div className="grid grid-cols-2 gap-2.5">
                <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Şablon adı *" className="uyol-input px-3 py-2" required />
                <select value={tplCat} onChange={(e) => setTplCat(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="contract">Müqavilə</option>
                  <option value="cmr">CMR / Qaimə</option>
                  <option value="act">Təhvil-Təslim Aktı</option>
                  <option value="claim">Reklamasiya</option>
                  <option value="poa">Vəkalətnamə</option>
                  <option value="other">Digər</option>
                </select>
              </div>
              <input value={tplDesc} onChange={(e) => setTplDesc(e.target.value)} placeholder="Qısa izah" className="uyol-input w-full px-3 py-2" />
              <div>
                <label className="block text-[11px] font-semibold mb-1">
                  Şablon Mətni (dəyişənləri <code>{"{{musteri_adi}}"}</code> formatında yazın):
                </label>
                <textarea rows={9} value={tplBody} onChange={(e) => setTplBody(e.target.value)} className="uyol-input w-full p-3 font-mono text-[12px]" required />
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">Şablonu Yadda Saxlayın</button>
            </div>
          </form>
        </div>
      )}

      {/* Generate Document from Template Modal */}
      {useTpl && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleGenerate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Şablondan Sənəd Yarat: {useTpl.name}</h4>
              <button type="button" onClick={() => setUseTpl(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-[12px]">
              {companies.length > 0 && (
                <div className="p-3 rounded-[10px] bg-[#1E1E1E] text-white space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C]">
                      <Building2 className="w-3.5 h-3.5" /> Rekvizitləri Avtomatik Dolduran Şirkət (MMC)
                    </span>
                    <select
                      value={genEntityId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setGenEntityId(nextId);
                        const ent = companies.find((c) => c.id === nextId) || null;
                        setGenValues((prev) => ({
                          ...prev,
                          ...buildAutoFilledValues(useTpl.placeholders || [], ent),
                        }));
                      }}
                      className="rounded-[8px] bg-white/15 border border-white/20 text-white px-2.5 py-1 text-[11.5px] font-semibold"
                    >
                      {companies.map((c) => (
                        <option key={c.id} value={c.id} className="text-[#1E1E1E]">
                          {c.name} ({c.code}){c.voen ? ` · VÖEN: ${c.voen}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  {(() => {
                    const ent = companies.find((c) => c.id === genEntityId);
                    if (!ent) return null;
                    return (
                      <div className="text-[10.5px] text-[#CFCFD8] flex flex-wrap gap-x-3 gap-y-0.5">
                        <span><b>VÖEN:</b> {ent.voen || "—"}</span>
                        <span><b>Direktor:</b> {ent.director_name || "—"}</span>
                        {ent.bank_accounts?.[0]?.iban && <span><b>IBAN:</b> {ent.bank_accounts[0].iban}</span>}
                      </div>
                    );
                  })()}
                </div>
              )}
              <input value={genTitle} onChange={(e) => setGenTitle(e.target.value)} placeholder="Sənədin adı" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2">
                <input value={genShip} onChange={(e) => setGenShip(e.target.value)} placeholder="Bağlı daşıma kodu (məs: UY-2026-001)" className="uyol-input px-3 py-2" />
                <input value={genCp} onChange={(e) => setGenCp(e.target.value)} placeholder="Kontragent adı" className="uyol-input px-3 py-2" />
              </div>
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] space-y-2">
                <div className="font-semibold text-[#1E1E1E]">Şablon Sahələrini Doldurun:</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(useTpl.placeholders || []).map((ph: string) => (
                    <div key={ph}>
                      <label className="block text-[10.5px] font-mono mb-0.5">{ph}</label>
                      <input
                        value={genValues[ph] || ""}
                        onChange={(e) => setGenValues({ ...genValues, [ph]: e.target.value })}
                        placeholder={ph}
                        className="uyol-input w-full px-2.5 py-1.5 bg-white"
                      />
                    </div>
                  ))}
                </div>
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Sənədi Yaradın və Arxivdə Saxlayın
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

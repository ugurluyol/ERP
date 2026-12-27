"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  FolderOpen,
  Plus,
  Printer,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { HR_API_BASE, apiFetch, downloadApiFile } from "@/lib/api";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";

function fmtAzn(v: string | number | undefined) {
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₼`;
}

function fmtSize(bytes: number) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const ESIGN_LABELS: Record<string, string> = {
  pending: "İmza gözləyir",
  signed_manual: "Kağız (İmzalanıb)",
  asan_imza_ready: "ASAN İmza hazırdır",
  signed_esign: "E-İmza ilə imzalanıb",
};

// ============================================================================
// SÜRÜCÜ & KADR SƏNƏDLƏRİ FAYL ARXİVİ (Upload, Preview, Download, Delete)
// ============================================================================
export function HrDocumentVaultPanel({
  preselectedEmployeeId = "",
  onChanged,
  onNotify,
  sectionMode,
}: {
  preselectedEmployeeId?: string;
  onChanged?: () => void;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const hrDocSchema = useDynamicColumns("hr", "hr_documents");
  const [docsData, setDocsData] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [empFilter, setEmpFilter] = useState(preselectedEmployeeId);
  const [catFilter, setCatFilter] = useState("");
  const [showUpload, setShowUpload] = useState(false);

  // Upload modal state
  const [upEmpId, setUpEmpId] = useState(preselectedEmployeeId);
  const [upCat, setUpCat] = useState("driver_license");
  const [upTitle, setUpTitle] = useState("");
  const [upDocNo, setUpDocNo] = useState("");
  const [upIssue, setUpIssue] = useState(new Date().toISOString().slice(0, 10));
  const [upExpiry, setUpExpiry] = useState("");
  const [upSync, setUpSync] = useState(true);
  const [upFile, setUpFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (empFilter) qs.set("employee_id", empFilter);
    if (catFilter) qs.set("doc_category", catFilter);
    const [dRes, eRes, mRes] = await Promise.all([
      apiFetch<any>(`/api/v1/hr/documents?${qs.toString()}`),
      apiFetch<any>("/api/v1/hr/employees"),
      apiFetch<any>("/api/v1/hr/documents/meta"),
    ]);
    setDocsData(dRes);
    const emps = eRes.employees || [];
    setEmployees(emps);
    setCategories(mRes.doc_categories || []);
    if (!upEmpId && emps.length) setUpEmpId(emps[0].id);
  }, [empFilter, catFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upFile) {
      onNotify("Zəhmət olmasa sənəd faylını seçin (PDF, JPG, PNG, DOCX).");
      return;
    }
    const fd = new FormData();
    fd.append("employee_id", upEmpId);
    fd.append("doc_category", upCat);
    fd.append("title", upTitle);
    fd.append("document_number", upDocNo);
    if (upIssue) fd.append("issue_date", upIssue);
    if (upExpiry) fd.append("expiry_date", upExpiry);
    fd.append("sync_driver_expiry", String(upSync));
    fd.append("file", upFile);

    try {
      const created = await apiFetch<any>("/api/v1/hr/documents", {
        method: "POST",
        body: fd,
      });
      setShowUpload(false);
      setUpTitle("");
      setUpDocNo("");
      setUpExpiry("");
      setUpFile(null);
      await load();
      onChanged?.();
      onNotify(`Sənəd arxivə yükləndi: ${created.original_filename} (müddət sürücü profilinə sinxron edildi).`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleDelete = async (doc: any) => {
    try {
      await apiFetch(`/api/v1/hr/documents/${doc.id}`, { method: "DELETE" });
      await load();
      onChanged?.();
      onNotify(`Sənəd silindi: ${doc.title}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-[14.5px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
            <FolderOpen className="w-4 h-4" /> Sürücü və Əməkdaş Sənədləri Arxivi ({docsData?.total ?? 0} fayl)
          </h4>
          <p className="text-[11.5px] text-[#3A3A3A]">
            CE vəsiqə, ADR, Taxoqraf, Tibbi arayış, Pasport və Viza skanları burada saxlanılır; istənilən vaxt baxmaq və endirmək mümkündür.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={empFilter} onChange={(e) => setEmpFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
            <option value="">Bütün əməkdaşlar</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
            <option value="">Bütün kateqoriyalar</option>
            {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <button onClick={() => setShowUpload(true)} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> + Sənəd Faylı Yüklə
          </button>
          <SchemaManageButton schema={hrDocSchema} tableTitle="HR Sənəd Arxivi" />
        </div>
      </div>

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Sürücü Sənədləri & Viza Cədvəli"
          count={docsData?.total ?? 0}
          tableId="hr_driver_docs"
          description="Bütün sürücü sənəd skanları, bitmə tarixləri və baxış/endirmə əməliyyatları «Cədvəllər hissəsi»-ndədir."
        />
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-2.5">Əməkdaş / TIR</th>
              <th className="px-3.5 py-2.5">Sənəd &amp; Kateqoriya</th>
              <th className="px-3.5 py-2.5">Fayl</th>
              <th className="px-3.5 py-2.5">Bitmə Tarixi</th>
              <SchemaThCells schema={hrDocSchema} className="px-3.5 py-2.5" />
              <th className="px-3.5 py-2.5 text-right">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {(docsData?.documents || []).map((d: any) => (
              <tr key={d.id} className={d.status === "expired" ? "bg-red-50/50" : d.status === "expiring_soon" ? "bg-amber-50/40" : ""}>
                <td className="px-3.5 py-2.5">
                  <div className="font-semibold text-[#1E1E1E]">{d.employee_name}</div>
                  <div className="text-[10.5px] font-mono text-[#3A3A3A]">{d.vehicle_plate || "Ofis heyəti"}</div>
                </td>
                <td className="px-3.5 py-2.5">
                  <div className="font-medium text-[#1E1E1E]">{d.title}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">
                    {d.doc_category_label} {d.document_number ? `· № ${d.document_number}` : ""}
                  </div>
                </td>
                <td className="px-3.5 py-2.5">
                  <div className="font-mono text-[11px] text-[#1E1E1E]">{d.original_filename}</div>
                  <div className="text-[10px] text-[#3A3A3A]">{fmtSize(d.file_size_bytes)}</div>
                </td>
                <td className="px-3.5 py-2.5">
                  <div className="font-mono text-[11.5px]">{d.expiry_date || "Müddətsiz"}</div>
                  {d.status === "expired" && (
                    <span className="text-[10px] font-semibold text-red-700">Vaxtı keçib ({Math.abs(d.days_left)} gün)</span>
                  )}
                  {d.status === "expiring_soon" && (
                    <span className="text-[10px] font-semibold text-amber-800">{d.days_left} gün qalıb</span>
                  )}
                </td>
                <SchemaTdCells schema={hrDocSchema} rowId={d.id} className="px-3.5 py-2.5" />
                <td className="px-3.5 py-2.5 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <a
                      href={`${HR_API_BASE}${d.download_url}?inline=true`}
                      target="_blank"
                      rel="noreferrer"
                      className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                    >
                      <Eye className="w-3 h-3" /> Bax
                    </a>
                    <button
                      onClick={() => downloadApiFile(d.download_url)}
                      className="uyol-btn-dark px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" /> Endir
                    </button>
                    <button
                      onClick={() => handleDelete(d)}
                      className="uyol-btn-secondary px-2 py-1 text-[11px] text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {showUpload && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleUpload} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Sürücü / Əməkdaş Sənəd Faylı Yükləyin</h4>
              <button type="button" onClick={() => setShowUpload(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium mb-1">Əməkdaş / Sürücü</label>
                  <select value={upEmpId} onChange={(e) => setUpEmpId(e.target.value)} className="uyol-input w-full px-3 py-2" required>
                    {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Sənəd Kateqoriyası</label>
                  <select value={upCat} onChange={(e) => setUpCat(e.target.value)} className="uyol-input w-full px-3 py-2">
                    {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <input value={upTitle} onChange={(e) => setUpTitle(e.target.value)} placeholder="Sənəd adı (məs: Yeni Tibbi Arayış)" className="uyol-input px-3 py-2" required />
                <input value={upDocNo} onChange={(e) => setUpDocNo(e.target.value)} placeholder="Sənəd № (məs: AZ-CE-9910)" className="uyol-input px-3 py-2 font-mono" />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium mb-1">Verilmə tarixi</label>
                  <input type="date" value={upIssue} onChange={(e) => setUpIssue(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Bitmə tarixi</label>
                  <input type="date" value={upExpiry} onChange={(e) => setUpExpiry(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
              </div>

              <div className="p-3 rounded-[10px] bg-[#F2F2F7] space-y-1.5">
                <label className="block text-[11px] font-semibold text-[#1E1E1E]">Sənəd Faylı (PDF, JPG, PNG, DOCX — maks. 20 MB)</label>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.txt"
                  onChange={(e) => setUpFile(e.target.files?.[0] || null)}
                  className="text-[12px] w-full"
                  required
                />
              </div>

              <label className="flex items-center gap-2 text-[11.5px] cursor-pointer">
                <input type="checkbox" checked={upSync} onChange={(e) => setUpSync(e.target.checked)} />
                <span>Bitmə tarixini sürücü uyğunluq profilinə avtomatik sinxron et</span>
              </label>

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Sənədi Arxivə Yükləyin
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN: HR MÜQAVİLƏLƏR BÖLMƏSİ (Contracts)
// ============================================================================
export function HrContractsView({
  onNotify,
  sectionMode,
}: {
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const contractSchema = useDynamicColumns("hr", "hr_contracts");
  const [data, setData] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [contractTypes, setContractTypes] = useState<any[]>([]);
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [previewContract, setPreviewContract] = useState<any>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Create Contract Form
  const [empId, setEmpId] = useState("");
  const [cType, setCType] = useState("employment");
  const [durType, setDurType] = useState("indefinite");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState("");
  const [salary, setSalary] = useState("");
  const [probation, setProbation] = useState("3");
  const [esign, setEsign] = useState("pending");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    setErr(null);
    try {
      const qs = new URLSearchParams();
      if (typeFilter) qs.set("contract_type", typeFilter);
      if (statusFilter) qs.set("status", statusFilter);
      const [cRes, eRes, mRes] = await Promise.all([
        apiFetch<any>(`/api/v1/hr/contracts?${qs.toString()}`),
        apiFetch<any>("/api/v1/hr/employees"),
        apiFetch<any>("/api/v1/hr/documents/meta"),
      ]);
      setData(cRes);
      const emps = eRes.employees || [];
      setEmployees(emps);
      setContractTypes(mRes.contract_types || []);
      if (!empId && emps.length) setEmpId(emps[0].id);
    } catch (e: any) {
      setErr(e.message || "Müqavilələr yüklənə bilmədi.");
    }
  }, [typeFilter, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<any>("/api/v1/hr/contracts", {
        method: "POST",
        body: JSON.stringify({
          employee_id: empId,
          contract_type: cType,
          duration_type: durType,
          start_date: startDate,
          end_date: durType === "fixed_term" && endDate ? endDate : null,
          probation_months: Number(probation),
          salary_azn: salary ? salary : null,
          status: "active",
          esign_status: esign,
          notes,
        }),
      });
      setShowCreate(false);
      setSalary("");
      setNotes("");
      await load();
      setPreviewContract(created);
      onNotify(`Yeni müqavilə yaradıldı: ${created.contract_number} (rəsmi şablon mətn hazırlandı).`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleUploadScan = async (contractId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const updated = await apiFetch<any>(`/api/v1/hr/contracts/${contractId}/upload`, {
        method: "POST",
        body: fd,
      });
      await load();
      if (previewContract?.id === contractId) setPreviewContract(updated);
      onNotify(`İmzalı müqavilə faylı əlavə edildi: ${updated.original_filename}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handlePatch = async (id: string, body: Record<string, any>, msg: string) => {
    try {
      await apiFetch(`/api/v1/hr/contracts/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      await load();
      onNotify(msg);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {err && (
        <div className="p-3.5 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12.5px] flex justify-between">
          <span>Xəta: {err}</span>
          <button onClick={load} className="uyol-btn-secondary px-3 py-1 text-[11.5px] cursor-pointer">Yenidən cəhd edin</button>
        </div>
      )}

      {/* KPI Strip */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="uyol-card p-3.5">
            <div className="text-[11px] text-[#3A3A3A]">Aktiv Müqavilələr</div>
            <div className="text-[22px] font-bold text-[#1E1E1E]">{data.active_count} / {data.total}</div>
          </div>
          <div className="uyol-card p-3.5 bg-[#1E1E1E] text-[#F2F2F2]">
            <div className="text-[11px] text-[#CCCCCC]">Tam Maddi Məsuliyyət (TIR)</div>
            <div className="text-[22px] font-bold text-[#DDF32C]">{data.material_liability_count}</div>
          </div>
          <div className="uyol-card p-3.5 bg-amber-50 border-amber-300">
            <div className="text-[11px] text-amber-900">30 Gün İçində Bitənlər</div>
            <div className="text-[22px] font-bold text-amber-950">{data.expiring_soon_count}</div>
          </div>
          <div className="uyol-card p-3.5">
            <div className="text-[11px] text-[#3A3A3A]">İmza Gözləyənlər</div>
            <div className="text-[22px] font-bold text-[#1E1E1E]">{data.pending_sign_count}</div>
          </div>
        </div>
      )}

      {/* Filter & Actions */}
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
            <FileSignature className="w-4 h-4" /> Əmək Müqavilələri, Maddi Məsuliyyət, Əlavə Saziş və NDA
          </h3>
          <p className="text-[11.5px] text-[#3A3A3A]">
            Müqavilə şablonu avtomatik hazırlanır; imzalı PDF/skan yükləmək, çap etmək və ASAN İmza / E-İmza statusunu izləmək mümkündür.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
            <option value="">Bütün növlər</option>
            {contractTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
            <option value="">Bütün statuslar</option>
            <option value="active">Aktiv</option>
            <option value="draft">Qaralama</option>
            <option value="terminated">Xitam verilib</option>
          </select>
          <button onClick={() => downloadApiFile("/api/v1/hr/contracts/export")} className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <SchemaManageButton schema={contractSchema} tableTitle="HR Müqavilələr" />
          <button onClick={() => setShowCreate(true)} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Yeni Müqavilə
          </button>
        </div>
      </div>

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Əmək Müqavilələri Cədvəli"
          count={(data?.contracts || []).length}
          tableId="hr_contracts"
          description="Əmək müqavilələrinin siyahısı, skan yükləmə, aktivləşdirmə və xitam əməliyyatları «Cədvəllər hissəsi»-ndədir."
        />
      )}

      {/* Contracts Table */}
      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">Müqavilə № &amp; Növ</th>
              <th className="px-3.5 py-3">Əməkdaş / Vəzifə</th>
              <th className="px-3.5 py-3">Müddət</th>
              <th className="px-3.5 py-3 text-right">Maaş (AZN)</th>
              <th className="px-3.5 py-3">Status &amp; İmza</th>
              <SchemaThCells schema={contractSchema} className="px-3.5 py-3" />
              <th className="px-3.5 py-3 text-right">Fayl / Əməliyyatlar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {(data?.contracts || []).map((c: any) => (
              <tr key={c.id} className={c.expiry_alert === "expiring_soon" ? "bg-amber-50/50" : c.status === "terminated" ? "opacity-55" : ""}>
                <td className="px-3.5 py-3">
                  <div className="font-mono font-semibold text-[#1E1E1E]">{c.contract_number}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{c.contract_type_label}</div>
                </td>
                <td className="px-3.5 py-3">
                  <div className="font-semibold text-[#1E1E1E]">{c.employee_name}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{c.department} · {c.position}</div>
                </td>
                <td className="px-3.5 py-3">
                  <div className="font-mono text-[11px]">{c.start_date} → {c.end_date || "Müddətsiz"}</div>
                  {c.expiry_alert === "expiring_soon" && (
                    <span className="text-[10px] font-semibold text-amber-800 inline-flex items-center gap-0.5">
                      <AlertTriangle className="w-3 h-3" /> {c.days_until_expiry} gün qalıb
                    </span>
                  )}
                </td>
                <td className="px-3.5 py-3 text-right font-semibold">{fmtAzn(c.salary_azn)}</td>
                <td className="px-3.5 py-3 space-y-1">
                  <div>
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${c.status === "active" ? "bg-emerald-100 text-emerald-800" : c.status === "draft" ? "bg-gray-200 text-gray-800" : "bg-red-100 text-red-800"}`}>
                      {c.status === "active" ? "Aktiv" : c.status === "draft" ? "Qaralama" : "Xitam"}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{ESIGN_LABELS[c.esign_status] || c.esign_status}</div>
                </td>
                <SchemaTdCells schema={contractSchema} rowId={c.id} className="px-3.5 py-3" />
                <td className="px-3.5 py-3 text-right">
                  <div className="inline-flex flex-wrap justify-end items-center gap-1">
                    <button onClick={() => setPreviewContract(c)} className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                      <FileText className="w-3 h-3" /> Mətn
                    </button>
                    <label className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                      <Upload className="w-3 h-3" /> {c.has_attachment ? "Skan ✓" : "Skan Yüklə"}
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadScan(c.id, f);
                        }}
                      />
                    </label>
                    <button onClick={() => downloadApiFile(c.download_url)} className="uyol-btn-dark px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                      <Download className="w-3 h-3" /> Endir
                    </button>
                    {c.status === "draft" && (
                      <button
                        onClick={() => handlePatch(c.id, { status: "active", esign_status: "signed_manual" }, `${c.contract_number} aktivləşdirildi.`)}
                        className="uyol-btn-primary px-2 py-1 text-[11px] cursor-pointer"
                      >
                        Aktivləşdir
                      </button>
                    )}
                    {c.status === "active" && (
                      <button
                        onClick={() => handlePatch(c.id, { status: "terminated" }, `${c.contract_number} müqaviləsinə xitam verildi.`)}
                        className="uyol-btn-secondary px-2 py-1 text-[11px] text-red-700 cursor-pointer"
                      >
                        Xitam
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

      {/* Create Contract Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni HR Müqaviləsi Yaradın</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div>
                <label className="block text-[11px] font-medium mb-1">Əməkdaş</label>
                <select value={empId} onChange={(e) => setEmpId(e.target.value)} className="uyol-input w-full px-3 py-2" required>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name} ({e.position})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium mb-1">Müqavilə Növü</label>
                  <select value={cType} onChange={(e) => setCType(e.target.value)} className="uyol-input w-full px-3 py-2">
                    {contractTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Müddət</label>
                  <select value={durType} onChange={(e) => setDurType(e.target.value)} className="uyol-input w-full px-3 py-2">
                    <option value="indefinite">Müddətsiz</option>
                    <option value="fixed_term">Müddətli</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium mb-1">Başlanğıc Tarix</label>
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="uyol-input w-full px-3 py-2" required />
                </div>
                {durType === "fixed_term" ? (
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Bitmə Tarixi</label>
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="uyol-input w-full px-3 py-2" required />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Sınaq müddəti (ay)</label>
                    <input type="number" value={probation} onChange={(e) => setProbation(e.target.value)} className="uyol-input w-full px-3 py-2" />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input type="number" step="0.01" value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="Maaş AZN (boş=ştat maaşı)" className="uyol-input px-3 py-2" />
                <select value={esign} onChange={(e) => setEsign(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="pending">İmza gözləyir</option>
                  <option value="signed_manual">Kağız (İmzalanıb)</option>
                  <option value="asan_imza_ready">ASAN İmza hazırdır</option>
                  <option value="signed_esign">E-İmza ilə imzalanıb</option>
                </select>
              </div>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Əlavə qeyd" className="uyol-input w-full px-3 py-2" />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Müqaviləni Yaradın və Şablon Hazırlayın
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview / Print Contract Modal */}
      {previewContract && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div>
                <h4 className="text-[14px] font-semibold">{previewContract.contract_number} — {previewContract.contract_type_label}</h4>
                <div className="text-[11px] text-[#CCCCCC]">{previewContract.employee_name} · {previewContract.position}</div>
              </div>
              <button onClick={() => setPreviewContract(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              {previewContract.has_attachment && (
                <div className="p-3 rounded-[10px] bg-emerald-50 border border-emerald-200 text-emerald-900 text-[12px] flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4" /> İmzalı skan yüklənib: <b>{previewContract.original_filename}</b>
                  </span>
                  <button onClick={() => downloadApiFile(previewContract.download_url)} className="uyol-btn-dark px-3 py-1 text-[11px] cursor-pointer">
                    Endir
                  </button>
                </div>
              )}
              <pre className="p-4 rounded-[10px] bg-white border border-[#E6E6E6] whitespace-pre-wrap font-sans text-[12.5px] leading-relaxed text-[#1E1E1E]">
                {previewContract.content_text}
              </pre>
              <div className="flex justify-end gap-2">
                <button onClick={() => downloadApiFile(previewContract.download_url)} className="uyol-btn-secondary px-3.5 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                  <Download className="w-3.5 h-3.5" /> Faylı Endir
                </button>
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

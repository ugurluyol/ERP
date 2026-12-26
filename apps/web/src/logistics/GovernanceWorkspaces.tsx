"use client";

import React, { useEffect, useState } from "react";
import {
  BarChart3,
  Check,
  Coins,
  Download,
  Edit3,
  FileJson,
  FileSpreadsheet,
  FileText,
  Lock,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  User,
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
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";
import { currencySymbol } from "@/components/CurrencySelect";

/* ============================================================================
   1. VALYUTA (Yalnız Maliyyə servisi alınmayıbsa görünür — yalnız əlavə/sil & əsas valyuta)
   ============================================================================ */
export function ValyutaWorkspace({
  onChanged,
  onNotify,
}: {
  onChanged: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [selectedCode, setSelectedCode] = useState("GBP");
  const [customCode, setCustomCode] = useState("");
  const [customSymbol, setCustomSymbol] = useState("");
  const [customName, setCustomName] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = async (forceRefresh = false) => {
    const res = await apiFetch<any>(`/api/v1/admin/currencies?refresh=${forceRefresh}`);
    setData(res);
  };

  useEffect(() => {
    load(false);
  }, []);

  const activeCodes = new Set((data?.currencies || []).map((c: any) => c.code));
  const addableFromCatalog = (data?.available_catalog || []).filter((c: any) => !activeCodes.has(c.code));

  const handleAddFromCatalog = async () => {
    if (!selectedCode) return;
    try {
      await apiFetch("/api/v1/admin/currencies", {
        method: "POST",
        body: JSON.stringify({ code: selectedCode }),
      });
      onNotify(`${selectedCode} valyutası əlavə edildi.`);
      await load(false);
      await onChanged();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customCode.trim()) return;
    try {
      await apiFetch("/api/v1/admin/currencies", {
        method: "POST",
        body: JSON.stringify({
          code: customCode.trim().toUpperCase(),
          symbol: customSymbol.trim() || customCode.trim().toUpperCase(),
          name: customName.trim() || customCode.trim().toUpperCase(),
        }),
      });
      setCustomCode("");
      setCustomSymbol("");
      setCustomName("");
      onNotify("Yeni valyuta əlavə edildi.");
      await load(false);
      await onChanged();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const handleSetBase = async (code: string) => {
    await apiFetch("/api/v1/admin/currencies/base", {
      method: "PATCH",
      body: JSON.stringify({ base_currency: code }),
    });
    onNotify(`Əsas valyuta ${code} olaraq təyin edildi.`);
    await load(false);
    await onChanged();
  };

  const handleDelete = async (id: string, code: string) => {
    try {
      await apiFetch(`/api/v1/admin/currencies/${id}`, { method: "DELETE" });
      onNotify(`${code} valyutası silindi.`);
      await load(false);
      await onChanged();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-medium text-[#DDF32C]">
            MALİYYƏ SERVİSİ DEAKTİV OLDUĞU ÜÇÜN AKTİVDİR
          </div>
          <h3 className="text-[20px] font-semibold text-white mt-0.5">Valyuta İdarəetməsi</h3>
          <p className="text-[12px] text-[#B8B8B8] mt-1">
            Aktiv valyutaları əlavə edin və ya silin, əsas hesabat valyutasını seçin. Məzənnələr canlı API-dən ({data?.fx_source || "open.er-api.com"}) çəkilir.
          </p>
        </div>
        <button
          onClick={async () => {
            setRefreshing(true);
            await load(true);
            await onChanged();
            setRefreshing(false);
            onNotify("Canlı məzənnələr API-dən yeniləndi.");
          }}
          className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          <span>Canlı Məzənnələri Yenilə</span>
        </button>
      </div>

      {/* Add Currencies Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="uyol-card p-5 space-y-3">
          <div className="text-[14px] font-semibold text-[#1E1E1E]">Hazır Siyahıdan Valyuta Əlavə Et</div>
          <div className="flex gap-2">
            <select
              value={addableFromCatalog.some((c: any) => c.code === selectedCode) ? selectedCode : addableFromCatalog[0]?.code || ""}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="uyol-input flex-1 px-3 py-2 text-[12.5px]"
              disabled={addableFromCatalog.length === 0}
            >
              {addableFromCatalog.length === 0 ? (
                <option value="">Bütün əsas valyutalar əlavə olunub</option>
              ) : (
                addableFromCatalog.map((c: any) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol}) — {c.name}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={handleAddFromCatalog}
              disabled={addableFromCatalog.length === 0}
              className="uyol-btn-primary px-4 py-2 text-[12.5px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Plus className="w-4 h-4" /> Əlavə edin
            </button>
          </div>
        </div>

        <form onSubmit={handleAddCustom} className="uyol-card p-5 space-y-3">
          <div className="text-[14px] font-semibold text-[#1E1E1E]">Xüsusi Valyuta Əlavə Et</div>
          <div className="grid grid-cols-3 gap-2">
            <input value={customCode} onChange={(e) => setCustomCode(e.target.value)} placeholder="Kod (məs: CHF)" className="uyol-input px-3 py-2 text-[12px]" required />
            <input value={customSymbol} onChange={(e) => setCustomSymbol(e.target.value)} placeholder="Simvol (₣)" className="uyol-input px-3 py-2 text-[12px]" />
            <input value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder="Adı (Frank)" className="uyol-input px-3 py-2 text-[12px]" />
          </div>
          <button type="submit" className="uyol-btn-dark px-4 py-2 text-[12px] cursor-pointer">
            Xüsusi valyuta əlavə edin
          </button>
        </form>
      </div>

      {/* Active Currencies Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {(data?.currencies || []).map((c: any) => (
          <div
            key={c.id}
            className={`uyol-card p-4 flex flex-col justify-between gap-3 ${
              c.is_base ? "border-2 border-[#1E1E1E] bg-[#FCFCFC]" : ""
            }`}
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[18px] font-semibold text-[#1E1E1E]">
                    {c.code} ({c.symbol})
                  </span>
                  {c.is_base && (
                    <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-semibold inline-flex items-center gap-1">
                      <Star className="w-3 h-3 fill-current" /> Əsas valyuta
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-[#3A3A3A] mt-0.5">{c.name}</div>
              </div>
              <div className="text-right">
                <div className="text-[10.5px] text-[#666666]">Canlı məzənnə</div>
                <div className="text-[13px] font-semibold text-[#1E1E1E]">
                  1 {c.code} = {c.rate_to_base} {currencySymbol(data?.base_currency)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2.5 border-t border-[#E6E6E6]">
              {!c.is_base ? (
                <button
                  onClick={() => handleSetBase(c.code)}
                  className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] hover:bg-[#DDF32C] hover:text-[#1E1E1E] cursor-pointer"
                >
                  Əsas valyuta seçin
                </button>
              ) : (
                <span className="text-[11.5px] text-[#14532D] font-medium inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> Aktiv əsas valyuta
                </span>
              )}

              {!c.is_base && (
                <button
                  onClick={() => handleDelete(c.id, c.code)}
                  className="p-1.5 rounded-[8px] text-red-600 hover:bg-red-50 cursor-pointer"
                  title="Valyutanı silin"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
   2. SÜRÜCÜLƏR (Yalnız İnsan Resursları / HR servisi alınmayıbsa görünür)
   ============================================================================ */
export function DriversWorkspace({ onNotify }: { onNotify: (msg: string) => void }) {
  const [drivers, setDrivers] = useState<any[]>([]);
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    license_number: "",
    status: "active",
    notes: "",
  });

  const load = async () => {
    const res = await apiFetch<{ drivers: any[] }>("/api/v1/logistics/drivers");
    setDrivers(res.drivers || []);
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalMode === "create") {
      await apiFetch("/api/v1/logistics/drivers", { method: "POST", body: JSON.stringify(form) });
      onNotify(`${form.first_name} ${form.last_name} sürücülər siyahısına əlavə edildi.`);
    } else if (editingId) {
      await apiFetch(`/api/v1/logistics/drivers/${editingId}`, { method: "PATCH", body: JSON.stringify(form) });
      onNotify("Sürücü məlumatları yeniləndi.");
    }
    setModalMode(null);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-medium text-[#DDF32C]">
            İNSAN RESURSLARI (HR) SERVİSİ DEAKTİV OLDUĞU ÜÇÜN AKTİVDİR
          </div>
          <h3 className="text-[20px] font-semibold text-white mt-0.5">Sürücülər Bölməsi</h3>
          <p className="text-[12px] text-[#B8B8B8] mt-1">
            Şirkət HR servisini almadıqda sürücülərin ad, soyad və mobil nömrələri burada saxlanır və TIR parkında birbaşa seçilir.
          </p>
        </div>
        <span className="px-3.5 py-1.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[12px] font-semibold">
          {drivers.length} sürücü
        </span>
      </div>

      <DynamicDataTable
        entityType="logistics_drivers"
        title="Sürücülər Siyahısı"
        subtitle="Ad, soyad, mobil nömrə, sürücülük vəsiqəsi + xüsusi sütunlar və Excel İdxal/İxrac"
        data={drivers}
        exportPath="/api/v1/logistics/drivers/export"
        templatePath="/api/v1/logistics/drivers/template"
        importPath="/api/v1/logistics/drivers/import"
        customFieldPatchPrefix="/api/v1/logistics/drivers"
        onRefresh={load}
        onAddClick={() => {
          setForm({ first_name: "", last_name: "", phone: "", license_number: "", status: "active", notes: "" });
          setEditingId(null);
          setModalMode("create");
        }}
        addButtonLabel="Yeni sürücü əlavə edin"
        builtinColumns={[
          { key: "first_name", label: "Ad", render: (r) => <span className="font-semibold">{r.first_name}</span> },
          { key: "last_name", label: "Soyad", render: (r) => <span className="font-semibold">{r.last_name}</span> },
          {
            key: "phone",
            label: "Mobil nömrə",
            render: (r) => (
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#666666]" /> {r.phone}
              </span>
            ),
          },
          { key: "license_number", label: "Vəsiqə №", render: (r) => r.license_number || "—" },
          { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status === "active" ? "idle" : r.status === "on_trip" ? "en_route" : r.status} /> },
          { key: "notes", label: "Qeyd", render: (r) => r.notes || "—" },
        ]}
        renderRowActions={(r) => (
          <div className="inline-flex items-center gap-1.5">
            <button
              onClick={() => {
                setForm({
                  first_name: r.first_name,
                  last_name: r.last_name,
                  phone: r.phone,
                  license_number: r.license_number || "",
                  status: r.status || "active",
                  notes: r.notes || "",
                });
                setEditingId(r.id);
                setModalMode("edit");
              }}
              className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3 h-3" /> Redaktə
            </button>
            <button
              onClick={async () => {
                await apiFetch(`/api/v1/logistics/drivers/${r.id}`, { method: "DELETE" });
                onNotify(`${r.full_name} silindi.`);
                load();
              }}
              className="p-1.5 rounded hover:bg-red-50 text-red-600 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      />

      {modalMode && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div className="inline-flex items-center gap-2">
                <User className="w-4 h-4 text-[#DDF32C]" />
                <h4 className="text-[15px] font-semibold">
                  {modalMode === "create" ? "Yeni Sürücü Əlavə Et" : "Sürücü Məlumatlarını Redaktə Et"}
                </h4>
              </div>
              <button type="button" onClick={() => setModalMode(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div className="grid grid-cols-2 gap-2.5">
                <input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} placeholder="Ad" className="uyol-input px-3 py-2" required />
                <input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} placeholder="Soyad" className="uyol-input px-3 py-2" required />
              </div>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Mobil nömrə (+994 50 ...)" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2.5">
                <input value={form.license_number} onChange={(e) => setForm({ ...form, license_number: e.target.value })} placeholder="Sürücülük vəsiqəsi №" className="uyol-input px-3 py-2" />
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="uyol-input px-3 py-2">
                  <option value="active">Hazırdır</option>
                  <option value="on_trip">Gedişdədir</option>
                  <option value="off_duty">İstirahətdə</option>
                </select>
              </div>
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Əlavə qeyd..." className="uyol-input w-full px-3 py-2" />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Yadda saxlayın
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   3. LOGLAR (Bütün Servislər Üzrə Silinməz & Dəyişdirilməz Audit Jurnalı)
   ============================================================================ */
export function AuditLogsWorkspace() {
  const logsSchema = useDynamicColumns("admin", "admin_audit_logs");
  const [logs, setLogs] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [serviceFilter, setServiceFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");

  const load = async () => {
    const res = await apiFetch<{ logs: any[] }>("/api/v1/admin/logs?limit=500");
    setLogs(res.logs || []);
  };

  useEffect(() => {
    load();
  }, []);

  const isPlatformAdminRole = (role: string) =>
    ["super_admin", "SUPER_ADMIN", "ERP_ADMIN", "UYOL_ADMIN", "ADMIN", "SERVICE"].includes(role || "");

  const roleBadgeLabel = (role: string) => {
    const r = (role || "").toLowerCase();
    if (r === "super_admin") return "Super Admin (Platforma)";
    if (r === "erp_admin" || r === "uyol_admin" || r === "admin") return "Ümumi ERP Admin";
    if (r === "owner") return "Sahibkar";
    if (r === "company_admin") return "Şirkət Admini";
    if (r === "system") return "Sistem";
    return role || "Əməkdaş";
  };

  const actionMeta = (a: string): { label: string; cls: string } => {
    const u = (a || "").toUpperCase();
    if (u === "TABLE_VIEW") return { label: "Cədvəl Baxışı", cls: "bg-indigo-50 text-indigo-800 border border-indigo-200" };
    if (u === "VIEW" || u === "PAGE_VIEW") return { label: "Baxış", cls: "bg-sky-50 text-sky-800 border border-sky-200" };
    if (u === "CREATE" || u.endsWith("_CREATED")) return { label: "Əlavə", cls: "bg-[#DDF32C] text-[#1E1E1E]" };
    if (u === "UPDATE" || u.endsWith("_UPDATED")) return { label: "Dəyişiklik", cls: "bg-[#E8F4FD] text-[#0B5394]" };
    if (u === "DELETE" || u.endsWith("_DELETED")) return { label: "Silmə", cls: "bg-red-50 text-red-700 border border-red-200" };
    if (u === "EXPORT" || u === "IMPORT") return { label: u === "EXPORT" ? "İxrac" : "İdxal", cls: "bg-[#1E1E1E] text-[#DDF32C]" };
    if (u.includes("LOGIN") || u.includes("PASSWORD") || u.includes("OTP")) return { label: "Giriş / Təhlükəsizlik", cls: "bg-emerald-50 text-emerald-800 border border-emerald-200" };
    if (u === "TAMPER_ATTEMPT") return { label: "Müdaxilə Cəhdi!", cls: "bg-red-700 text-white" };
    return { label: u || "ƏMƏLİYYAT", cls: "bg-[#E6E6E6] text-[#333333]" };
  };

  const matchesActionFilter = (act: string) => {
    if (actionFilter === "ALL") return true;
    const u = (act || "").toUpperCase();
    if (actionFilter === "VIEW_ALL") return u === "TABLE_VIEW" || u === "VIEW" || u === "PAGE_VIEW";
    if (actionFilter === "CREATE") return u === "CREATE" || u.endsWith("_CREATED");
    if (actionFilter === "UPDATE") return u === "UPDATE" || u.endsWith("_UPDATED");
    if (actionFilter === "DELETE") return u === "DELETE" || u.endsWith("_DELETED");
    if (actionFilter === "AUTH") return u.includes("LOGIN") || u.includes("PASSWORD") || u.includes("OTP") || u.includes("ACCOUNT");
    return u === actionFilter;
  };

  const matchesRoleFilter = (role: string) => {
    if (roleFilter === "ALL") return true;
    if (roleFilter === "PLATFORM") return isPlatformAdminRole(role);
    if (roleFilter === "OWNER") return (role || "").toLowerCase() === "owner";
    if (roleFilter === "COMPANY_ADMIN") return (role || "").toLowerCase() === "company_admin";
    if (roleFilter === "EMPLOYEE") {
      const r = (role || "").toLowerCase();
      return !isPlatformAdminRole(role) && r !== "owner" && r !== "company_admin" && r !== "system";
    }
    return true;
  };

  const filtered = logs.filter((l) => {
    if (!matchesActionFilter(l.action)) return false;
    if (!matchesRoleFilter(l.actor_role)) return false;
    if (serviceFilter !== "ALL" && l.source_service !== serviceFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        (l.summary || "").toLowerCase().includes(q) ||
        (l.entity_type || "").toLowerCase().includes(q) ||
        (l.actor_name || "").toLowerCase().includes(q) ||
        (l.actor_email || "").toLowerCase().includes(q) ||
        (l.actor_role || "").toLowerCase().includes(q) ||
        (l.source_service || "").toLowerCase().includes(q) ||
        (l.entity_ref || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const formatDateTime = (iso?: string) => {
    if (!iso) return "—";
    try {
      const d = new Date(iso);
      return d.toLocaleString("az-AZ", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#DDF32C]">
            <ShieldCheck className="w-4 h-4" /> DB + API SƏVİYYƏSİNDƏ KİLİDLİ · DƏYİŞDİRİLMƏZ & SİLİNMƏZ AUDİT JURNALI
          </div>
          <h3 className="text-[20px] font-semibold text-white">Mərkəzi Əməliyyat Logları (Bütün Servislər & Rollar)</h3>
          <p className="text-[12px] text-[#B8B8B8]">
            Əməkdaşların, Şirkət Adminlərinin, Sahibkarın və Platforma Adminlərinin (ERP Admin / Super Admin) hər cədvəl baxışı, əlavəsi, dəyişikliyi və silməsi dəqiq tarix və saatla yazılır. Heç kim logları silə və ya redaktə edə bilməz.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={load} className="px-3 py-2 rounded-[10px] border border-white/20 text-white text-[12px] inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/10">
            <RefreshCw className="w-3.5 h-3.5" /> Yenilə
          </button>
          <button onClick={() => downloadApiFile("/api/v1/admin/logs/export?format=xlsx")} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
          </button>
          <button onClick={() => downloadApiFile("/api/v1/admin/logs/export?format=csv")} className="px-3 py-2 rounded-[10px] border border-white/20 text-white text-[12px] cursor-pointer hover:bg-white/10">
            CSV
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="uyol-card p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "ALL", label: `Hamısı (${logs.length})` },
              { id: "VIEW_ALL", label: "Cədvəl & Baxış" },
              { id: "CREATE", label: "Əlavə" },
              { id: "UPDATE", label: "Dəyişiklik" },
              { id: "DELETE", label: "Silmə" },
              { id: "EXPORT", label: "İxrac" },
              { id: "AUTH", label: "Giriş / Hesab" },
              { id: "TAMPER_ATTEMPT", label: "Müdaxilə Cəhdi" },
            ].map((a) => (
              <button
                key={a.id}
                onClick={() => setActionFilter(a.id)}
                className={`px-3 py-1.5 text-[11.5px] cursor-pointer ${actionFilter === a.id ? "uyol-chip-active" : "uyol-chip"}`}
              >
                {a.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="uyol-input px-2.5 py-1.5 text-[11.5px]"
              title="İstifadəçi roluna görə filtr"
            >
              <option value="ALL">Bütün Rollar</option>
              <option value="PLATFORM">Super Admin / ERP Admin</option>
              <option value="OWNER">Sahibkar</option>
              <option value="COMPANY_ADMIN">Şirkət Admini</option>
              <option value="EMPLOYEE">Əməkdaşlar</option>
            </select>
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="uyol-input px-2.5 py-1.5 text-[11.5px]"
              title="Servisə görə filtr"
            >
              <option value="ALL">Bütün Servislər (14)</option>
              <option value="00-admin">00-admin (Admin)</option>
              <option value="01-logistics">01-logistics (Lojistika)</option>
              <option value="02-tasks">02-tasks (Tapşırıqlar)</option>
              <option value="03-finance">03-finance (Maliyyə)</option>
              <option value="04-hr">04-hr (HR & Maaş)</option>
              <option value="05-crm">05-crm (CRM)</option>
              <option value="06-legal">06-legal (Hüquq & Gömrük)</option>
              <option value="07-analytics">07-analytics (Statistika)</option>
              <option value="08-email">08-email (E-poçt)</option>
              <option value="09-road">09-road (Road)</option>
              <option value="10-webpage">10-webpage (Web Page)</option>
              <option value="12-documents">12-documents (Sənədlər Bazası)</option>
              <option value="13-telegram">13-telegram (Telegram Çatı)</option>
              <option value="14-tracking">14-tracking (Yük İzləmə)</option>
            </select>
            <div className="relative">
              <Search className="w-4 h-4 text-[#3A3A3A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="İstifadəçi, cədvəl, əməliyyat..."
                className="uyol-input pl-9 pr-3 py-1.5 text-[12px] w-60"
              />
            </div>
            <SchemaManageButton schema={logsSchema} tableTitle="Mərkəzi Audit Logları" />
          </div>
        </div>
      </div>

      {/* Immutable Log Table */}
      <div className="uyol-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F2F2F7] border-b border-[#E6E6E6] text-[11px] font-medium text-[#3A3A3A]">
                <th className="px-4 py-2.5">Tarix / Saat</th>
                <th className="px-4 py-2.5">Servis</th>
                <th className="px-4 py-2.5">İstifadəçi & Rol</th>
                <th className="px-4 py-2.5">Əməliyyat</th>
                <th className="px-4 py-2.5">Bölmə / Cədvəl</th>
                <th className="px-4 py-2.5">Təsvir & Dəyişikliklər</th>
                <SchemaThCells schema={logsSchema} className="px-4 py-2.5" />
                <th className="px-4 py-2.5">Qoruma</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l) => {
                const am = actionMeta(l.action);
                const changedFields: string[] = Array.isArray(l.details?.changed_fields)
                  ? l.details.changed_fields
                  : [];
                return (
                  <tr key={l.id} className="border-b border-[#E6E6E6] last:border-0 hover:bg-[#F7F7FA] text-[12px]">
                    <td className="px-4 py-2.5 whitespace-nowrap text-[#444444] font-mono text-[11px]">
                      {formatDateTime(l.created_at)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-semibold">
                        {l.source_service || "00-admin"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="font-semibold text-[#1E1E1E] flex items-center gap-1.5">
                        <span>{l.actor_name}</span>
                        {isPlatformAdminRole(l.actor_role) && (
                          <span className="px-1.5 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[9.5px] font-bold">
                            Platforma Admini
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-[#666666]">
                        {l.actor_email ? `${l.actor_email} · ` : ""}
                        <b>{roleBadgeLabel(l.actor_role)}</b> · {l.ip_address}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${am.cls}`}>
                        {am.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-medium text-[#1E1E1E]">{l.entity_type}</td>
                    <td className="px-4 py-2.5 text-[#333333]">
                      <div>{l.summary}</div>
                      {l.field_diffs && Object.keys(l.field_diffs).length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {Object.entries(l.field_diffs).map(([k, v]: [string, any]) => (
                            <span key={k} className="px-1.5 py-0.5 rounded bg-[#F2F2F7] border border-[#E5E7EB] text-[10px] font-mono text-[#1E1E1E]">
                              {k}: <span className="text-red-600 line-through">{String(v?.old ?? "—")}</span> → <span className="text-emerald-700 font-bold">{String(v?.new ?? "—")}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      {(!l.field_diffs || Object.keys(l.field_diffs).length === 0) && changedFields.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {changedFields.slice(0, 8).map((cf) => (
                            <span key={cf} className="px-1.5 py-0.5 rounded bg-[#F5F5FA] border border-[#E5E7EB] text-[10px] font-mono text-[#444444]">
                              {cf}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <SchemaTdCells schema={logsSchema} rowId={l.id} className="px-4 py-2.5" />
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#555555]" title="Verilənlər bazası triggeri ilə qorunur — dəyişdirilə və silinə bilməz">
                        <Lock className="w-3 h-3 text-[#1E1E1E]" /> Kilidli
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   4. STATİSTİKA (Servis Səviyyəsində Analitik Datalar + Excel / CSV / JSON / PDF)
   ============================================================================ */
export function StatisticsWorkspace({ baseCurrency }: { baseCurrency: string }) {
  const [stats, setStats] = useState<any>(null);

  const load = async () => {
    setStats(await apiFetch("/api/v1/admin/statistics"));
  };

  useEffect(() => {
    load();
  }, [baseCurrency]);

  if (!stats) {
    return <div className="uyol-card p-10 text-center text-[13px] text-[#3A3A3A]">Statistika hesablanır...</div>;
  }

  const sm = stats.summary;
  const sym = currencySymbol(stats.base_currency);

  return (
    <div className="space-y-5">
      {/* Header + Multi-Format Export Controls */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#DDF32C]">
            <BarChart3 className="w-4 h-4" /> ADMİN SERVİSİ (:8000) · MƏRKƏZİ STATİSTİKA · {stats.base_currency}
          </div>
          <h3 className="text-[20px] font-semibold text-white mt-0.5">Əməliyyat, Xərc, Deadline və Park Statistikası</h3>
          <p className="text-[12px] text-[#B8B8B8] mt-1">
            Bütün statistika datalarını çoxvərəqli Excel (.xlsx), CSV, JSON və ya Çap/PDF formatında çıxara bilərsiniz.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => downloadApiFile("/api/v1/admin/statistics/export?format=xlsx")}
            className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Excel (.xlsx — 5 vərəq)
          </button>
          <button
            onClick={() => downloadApiFile("/api/v1/admin/statistics/export?format=csv")}
            className="px-3.5 py-2 rounded-[10px] border border-white/20 text-white text-[12px] inline-flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            onClick={() => downloadApiFile("/api/v1/admin/statistics/export?format=json")}
            className="px-3.5 py-2 rounded-[10px] border border-white/20 text-white text-[12px] inline-flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" /> JSON
          </button>
          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-[10px] border border-white/20 text-white text-[12px] inline-flex items-center gap-1.5 hover:bg-white/10 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Çap / PDF
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#3A3A3A]">Ümumi Daşıma Dövriyyəsi</div>
          <div className="text-[20px] font-semibold text-[#1E1E1E] mt-1">{sm.total_freight_base.toLocaleString()} {sym}</div>
          <div className="text-[10.5px] text-[#666666]">{sm.total_shipments} daşıma</div>
        </div>
        <div className="uyol-card p-3.5 border-l-4 border-l-[#DDF32C]">
          <div className="text-[11px] text-[#3A3A3A]">Vaxtında Deadline</div>
          <div className="text-[20px] font-semibold text-[#1E1E1E] mt-1">{sm.on_time_deadline_pct}%</div>
          <div className="text-[10.5px] text-[#666666]">{sm.overdue_shipments} gecikmə ({sm.total_delay_days} gün)</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#3A3A3A]">Deadline Cərimə Gəliri</div>
          <div className="text-[20px] font-semibold text-red-600 mt-1">{sm.total_delay_fee_base.toLocaleString()} {sym}</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#3A3A3A]">Cəmi Əlavə Xərclər</div>
          <div className="text-[20px] font-semibold text-[#1E1E1E] mt-1">{sm.total_expenses_base.toLocaleString()} {sym}</div>
          <div className="text-[10.5px] text-[#14532D]">Müştəriyə: {sm.billable_expenses_base} {sym}</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#3A3A3A]">Avtopark İstifadəsi</div>
          <div className="text-[20px] font-semibold text-[#1E1E1E] mt-1">{sm.fleet_utilization_pct}%</div>
          <div className="text-[10.5px] text-[#666666]">{sm.total_weight_tons} ton · {sm.total_volume_cbm} m³</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#3A3A3A]">Anbar Saxlama Gəliri</div>
          <div className="text-[20px] font-semibold text-[#14532D] mt-1">{sm.wms_storage_revenue_base.toLocaleString()} {sym}</div>
          <div className="text-[10.5px] text-[#666666]">{sm.wms_used_cbm} m³ istifadə</div>
        </div>
      </div>

      {/* Tapşırıqlar Servisi Statistikası (if 02-tasks is connected) */}
      {stats.tasks_statistics && (
        <div className="uyol-card p-5">
          <div className="text-[14px] font-semibold text-[#1E1E1E] mb-3">
            Servis 2: Tapşırıqlar Statistikası (02-tasks)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[12.5px]">
            <div className="p-3 rounded-[10px] bg-[#F2F2F7]">
              <div className="text-[11px] text-[#666666]">Ümumi Tapşırıq</div>
              <div className="text-[20px] font-semibold text-[#1E1E1E]">{stats.tasks_statistics.total_tasks}</div>
            </div>
            <div className="p-3 rounded-[10px] bg-[#F2F2F7]">
              <div className="text-[11px] text-[#666666]">İcradadır</div>
              <div className="text-[20px] font-semibold text-[#1E1E1E]">{stats.tasks_statistics.in_progress_tasks}</div>
            </div>
            <div className="p-3 rounded-[10px] bg-[#F2F2F7]">
              <div className="text-[11px] text-[#666666]">Tamamlanıb</div>
              <div className="text-[20px] font-semibold text-[#14532D]">{stats.tasks_statistics.done_tasks}</div>
            </div>
            <div className="p-3 rounded-[10px] bg-red-50">
              <div className="text-[11px] text-red-700">Gecikən</div>
              <div className="text-[20px] font-semibold text-red-600">{stats.tasks_statistics.overdue_tasks}</div>
            </div>
            <div className="p-3 rounded-[10px] bg-[#1E1E1E] text-white">
              <div className="text-[11px] text-[#B8B8B8]">Tamamlanma %</div>
              <div className="text-[20px] font-semibold text-[#DDF32C]">{stats.tasks_statistics.completion_rate_pct}%</div>
            </div>
          </div>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="uyol-card p-5">
          <h4 className="text-[14.5px] font-semibold text-[#1E1E1E] mb-4">Müştərilər Üzrə Daşıma Dövriyyəsi və Əlavə Xərclər ({stats.base_currency})</h4>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.by_customer}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                <XAxis dataKey="customer_name" tick={{ fontSize: 10.5, fill: "#3A3A3A" }} />
                <YAxis tick={{ fontSize: 11, fill: "#3A3A3A" }} />
                <Tooltip />
                <Bar dataKey="freight_base" name={`Dövriyyə (${sym})`} fill="#1E1E1E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expenses_base" name={`Əlavə xərclər (${sym})`} fill="#DDF32C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="uyol-card p-5">
          <h4 className="text-[14.5px] font-semibold text-[#1E1E1E] mb-4">Əlavə Xərclər Kateqoriya Üzrə ({stats.base_currency})</h4>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.by_expense_category}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                <XAxis dataKey="category" tick={{ fontSize: 10.5, fill: "#3A3A3A" }} />
                <YAxis tick={{ fontSize: 11, fill: "#3A3A3A" }} />
                <Tooltip />
                <Bar dataKey="total_base" name={`Cəmi xərc (${sym})`} fill="#1E1E1E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="billable_base" name={`Müştəriyə (${sym})`} fill="#DDF32C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Breakdown Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="uyol-card overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E6E6E6] font-semibold text-[14px]">Müştəri Statistikası</div>
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="bg-[#F2F2F7] border-b border-[#E6E6E6] text-[11px] text-[#3A3A3A]">
                <th className="px-3.5 py-2">Müştəri</th>
                <th className="px-3.5 py-2">Daşıma</th>
                <th className="px-3.5 py-2">Dövriyyə</th>
                <th className="px-3.5 py-2">Əlavə Xərc</th>
                <th className="px-3.5 py-2">Gecikmə Cəriməsi</th>
              </tr>
            </thead>
            <tbody>
              {stats.by_customer.map((c: any) => (
                <tr key={c.customer_name} className="border-b border-[#E6E6E6] last:border-0">
                  <td className="px-3.5 py-2 font-medium">{c.customer_name}</td>
                  <td className="px-3.5 py-2">{c.shipments}</td>
                  <td className="px-3.5 py-2 font-semibold">{c.freight_base.toLocaleString()} {sym}</td>
                  <td className="px-3.5 py-2">{c.expenses_base.toLocaleString()} {sym}</td>
                  <td className="px-3.5 py-2 text-red-600 font-medium">{c.delay_fee_base.toLocaleString()} {sym}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="uyol-card overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E6E6E6] font-semibold text-[14px]">Nəqliyyat Vasitələri Üzrə Statistika</div>
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="bg-[#F2F2F7] border-b border-[#E6E6E6] text-[11px] text-[#3A3A3A]">
                <th className="px-3.5 py-2">Nömrə</th>
                <th className="px-3.5 py-2">Gediş</th>
                <th className="px-3.5 py-2">Həcm (CBM)</th>
                <th className="px-3.5 py-2">Gəlir</th>
                <th className="px-3.5 py-2">Əlavə Xərc</th>
              </tr>
            </thead>
            <tbody>
              {stats.by_vehicle.map((v: any) => (
                <tr key={v.vehicle_plate} className="border-b border-[#E6E6E6] last:border-0">
                  <td className="px-3.5 py-2 font-semibold">{v.vehicle_plate}</td>
                  <td className="px-3.5 py-2">{v.trips}</td>
                  <td className="px-3.5 py-2">{v.volume_cbm} m³</td>
                  <td className="px-3.5 py-2 font-semibold">{v.freight_base.toLocaleString()} {sym}</td>
                  <td className="px-3.5 py-2">{v.expenses_base.toLocaleString()} {sym}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

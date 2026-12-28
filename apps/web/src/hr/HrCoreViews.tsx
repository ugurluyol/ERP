"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Award,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  Truck,
  UserCheck,
  UserPlus,
  Users,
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
import {
  DynamicTargetInputs,
  SchemaManageButton,
  SchemaTdCells,
  SchemaThCells,
  useDynamicColumns,
  useTargetFormDynamicColumns,
} from "@/components/data-grid/UniversalDynamicColumns";
import { HrDocumentVaultPanel } from "./HrDocumentsAndContractsViews";
import { ErpLinkButton } from "@/erp/ErpNavigationContext";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";
import { useCompanyContext } from "@/erp/CompanyContext";

function fmtAzn(v: string | number | undefined) {
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₼`;
}

// ============================================================================
// SCREEN 1: HR İcmal Paneli (Dashboard)
// ============================================================================
export function HrDashboardView({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const res = await apiFetch<any>("/api/v1/hr/dashboard");
      setData(res);
    } catch (e: any) {
      setErr(e.message || "HR icmalı yüklənə bilmədi.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (err) {
    return (
      <div className="uyol-card p-5 text-red-800 flex items-center justify-between text-[13px]">
        <span>Xəta: {err}</span>
        <button onClick={load} className="uyol-btn-secondary px-3 py-1.5 cursor-pointer">Yenidən cəhd edin</button>
      </div>
    );
  }
  if (!data) return <div className="uyol-card p-8 text-center text-[13px]">HR paneli yüklənir...</div>;

  const k = data.kpis;
  return (
    <div className="space-y-4">
      {k.expired_driver_docs_count > 0 && (
        <div className="p-4 rounded-[12px] bg-red-50 border border-red-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-[12.5px] text-red-900">
            <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Kritik Sürücü Sənədi Xəbərdarlığı!</div>
              <div>
                <b>{k.expired_driver_docs_count} sənədin</b> vaxtı keçib ({k.blocked_drivers_count} sürücü reysə çıxış üçün bloklanıb) və{" "}
                <b>{k.expiring_soon_docs_count} sənəd</b> 30 gün ərzində bitir.
              </div>
            </div>
          </div>
          <button onClick={() => onNavigate("drivers")} className="uyol-btn-dark px-3.5 py-2 text-[12px] cursor-pointer">
            Sürücü Sənədlərinə Baxın
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A] flex justify-between">
            <span>Aktiv Əməkdaşlar</span>
            <Users className="w-4 h-4 text-[#1E1E1E]" />
          </div>
          <div className="text-[24px] font-bold text-[#1E1E1E] mt-1">{k.total_active_employees}</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">
            Sistem hesabı olan: <b>{k.system_accounts_count}</b> · Məzuniyyətdə: <b>{k.on_leave_count}</b>
          </div>
        </div>

        <div className="uyol-card p-4 bg-[#1E1E1E] text-[#F2F2F2] border-[#1E1E1E]">
          <div className="text-[11.5px] text-[#CCCCCC] flex justify-between">
            <span>TIR Sürücüləri &amp; AETR</span>
            <Truck className="w-4 h-4 text-[#DDF32C]" />
          </div>
          <div className="text-[24px] font-bold text-[#DDF32C] mt-1">{k.total_drivers} sürücü</div>
          <div className="text-[11px] text-[#F2F2F2]/80 mt-1">
            Bloklanan: <b>{k.blocked_drivers_count}</b> · AETR xəbərdarlığı: <b>{k.aetr_violations_count}</b>
          </div>
        </div>

        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A]">Aylıq Netto Əməkhaqqı ({k.latest_payroll_period})</div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{fmtAzn(k.latest_payroll_net_azn)}</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">Əsas ştat fondu: {fmtAzn(k.monthly_base_payroll_azn)}</div>
        </div>

        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A]">Gözləyən Müraciətlər &amp; Vakansiyalar</div>
          <div className="text-[24px] font-bold text-[#1E1E1E] mt-1">{k.pending_leave_requests} / {k.open_vacancies_count}</div>
          <div className="text-[11px] text-[#3A3A3A] mt-1">Məzuniyyət/Ezamiyyət · Açıq vakansiya</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="uyol-card p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">Şöbələr üzrə Heyət Bölgüsü</h3>
            <button onClick={() => onNavigate("employees")} className="uyol-btn-primary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer">
              <UserPlus className="w-3.5 h-3.5" /> Əməkdaş Əlavə Et
            </button>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.by_department || []} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="department" width={145} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Əməkdaş sayı" fill="#1E1E1E" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="uyol-card p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-[#1E1E1E]">Sənəd Müddəti Xəbərdarlıqları</h3>
            <button onClick={load} className="cursor-pointer text-[#3A3A3A]"><RefreshCw className="w-3.5 h-3.5" /></button>
          </div>
          {(data.document_alerts || []).length === 0 ? (
            <div className="p-4 text-[12px] text-emerald-700 bg-emerald-50 rounded-[10px]">Bütün sürücü sənədləri qaydasındadır!</div>
          ) : (
            (data.document_alerts || []).map((a: any, i: number) => (
              <div
                key={i}
                className={`p-2.5 rounded-[10px] border text-[12px] ${
                  a.severity === "expired" ? "bg-red-50 border-red-300 text-red-900" : "bg-amber-50 border-amber-300 text-amber-950"
                }`}
              >
                <div className="font-semibold flex justify-between">
                  <span>{a.driver_name} ({a.vehicle_plate})</span>
                  <span>{a.days_left < 0 ? `${Math.abs(a.days_left)} gün gecikib` : `${a.days_left} gün qalıb`}</span>
                </div>
                <div className="text-[11px]">{a.document} · Bitmə: {a.expiry_date}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 2: Əməkdaşlar & Sistemə Əməkdaş Əlavə Etmə (Employees)
// ============================================================================
export function HrEmployeesView({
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
  const empSchema = useDynamicColumns("hr", "hr_employees");
  const empDynamic = useTargetFormDynamicColumns("hr", "hr_employee_hire");
  const [employees, setEmployees] = useState<any[]>([]);
  const [meta, setMeta] = useState<{ departments: string[]; system_roles: any[] }>({ departments: [], system_roles: [] });
  const [deptFilter, setDeptFilter] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [transferEmp, setTransferEmp] = useState<any | null>(null);
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Add Employee form (supports both office staff & TIR drivers + ERP System Account!)
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [patronymic, setPatronymic] = useState("");
  const [finCode, setFinCode] = useState("");
  const [phone, setPhone] = useState("+994 ");
  const [email, setEmail] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [department, setDepartment] = useState("Əməliyyat / Dispetçer");
  const [position, setPosition] = useState("");
  const [employerCompanyId, setEmployerCompanyId] = useState("");
  const [contractType, setContractType] = useState("indefinite");
  const [baseSalary, setBaseSalary] = useState("1500");
  const [hasSystemAccount, setHasSystemAccount] = useState(true);
  const [systemRole, setSystemRole] = useState("dispatcher");
  const [syncToTasks, setSyncToTasks] = useState(true);
  const [isDriver, setIsDriver] = useState(false);

  // Driver compliance fields when isDriver=true
  const [licNo, setLicNo] = useState("");
  const [licCat, setLicCat] = useState("B, C, CE");
  const [licExp, setLicExp] = useState("2028-06-01");
  const [hasAdr, setHasAdr] = useState(false);
  const [adrExp, setAdrExp] = useState("2027-12-01");
  const [tachoNo, setTachoNo] = useState("");
  const [tachoExp, setTachoExp] = useState("2028-01-01");
  const [medExp, setMedExp] = useState("2027-06-01");
  const [vehPlate, setVehPlate] = useState("");

  const load = useCallback(async () => {
    setErr(null);
    try {
      const qs = deptFilter ? `?department=${encodeURIComponent(deptFilter)}` : "";
      const [eRes, mRes] = await Promise.all([
        apiFetch<any>(`/api/v1/hr/employees${qs}`),
        apiFetch<any>("/api/v1/hr/meta"),
      ]);
      setEmployees(eRes.employees || []);
      setMeta(mRes);
    } catch (e: any) {
      setErr(e.message || "Əməkdaş siyahısı yüklənə bilmədi.");
    }
  }, [deptFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const reqErr = empDynamic.validateRequired();
    if (reqErr) {
      onNotify(`Xəta: ${reqErr}`);
      return;
    }
    try {
      const created = await apiFetch<any>("/api/v1/hr/employees", {
        method: "POST",
        body: JSON.stringify({
          first_name: firstName,
          last_name: lastName,
          patronymic,
          birth_date: birthDate || null,
          fin_code: finCode,
          phone,
          email,
          department,
          position,
          company_id: employerCompanyId || activeCompany?.id || defaultCompany?.id || "",
          contract_type: contractType,
          base_salary_azn: baseSalary,
          has_system_account: hasSystemAccount,
          system_role: systemRole,
          sync_to_tasks: syncToTasks,
          is_driver: isDriver,
          driver_profile: isDriver
            ? {
                license_number: licNo,
                license_categories: licCat,
                license_expiry: licExp || null,
                has_adr: hasAdr,
                adr_expiry: hasAdr && adrExp ? adrExp : null,
                tachograph_card_no: tachoNo,
                tachograph_expiry: tachoExp || null,
                medical_expiry: medExp || null,
                assigned_vehicle_plate: vehPlate,
              }
            : null,
        }),
      });
      if (created?.id) {
        await empDynamic.saveForRow(String(created.id));
        await empSchema.reload();
      }
      empDynamic.reset();
      setShowModal(false);
      setFirstName("");
      setLastName("");
      setPatronymic("");
      setFinCode("");
      setPhone("+994 ");
      setEmail("");
      setBirthDate("");
      setPosition("");
      setIsDriver(false);
      await load();
      onNotify(
        `Yeni əməkdaş əlavə edildi: ${created.full_name} (${created.employee_code})${
          created.tasks_account_synced ? " — Sistem hesabı Tapşırıqlar servisinə sinxron edildi!" : ""
        }`
      );
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleStatusChange = async (emp: any, nextStatus: string) => {
    try {
      if (nextStatus === "terminated") {
        await apiFetch(`/api/v1/hr/employees/${emp.id}`, { method: "DELETE" });
        onNotify(`${emp.full_name} işdən çıxarıldı və sistem girişi bağlandı.`);
      } else {
        await apiFetch(`/api/v1/hr/employees/${emp.id}`, {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        });
        onNotify(`${emp.full_name} statusu yeniləndi.`);
      }
      await load();
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleTransferCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferEmp || !transferTargetId) return;
    const targetEnt = companies.find((c) => c.id === transferTargetId);
    setTransferBusy(true);
    try {
      const res = await apiFetch<any>(`/api/v1/hr/employees/${transferEmp.id}/transfer-company`, {
        method: "POST",
        body: JSON.stringify({
          target_company_id: transferTargetId,
          target_company_name: targetEnt?.name || "",
          reason: transferReason.trim(),
          update_active_contracts: true,
        }),
      });
      setTransferEmp(null);
      setTransferReason("");
      await load();
      onNotify(
        `${transferEmp.full_name} rəsmi olaraq «${targetEnt?.short_name || targetEnt?.name || "yeni şirkət"}» şirkətinə köçürüldü (${res.contracts_updated || 0} aktiv müqavilə yeniləndi) ✓`
      );
    } catch (err: any) {
      onNotify(`Köçürmə xətası: ${err?.message || "Naməlum xəta"}`);
    } finally {
      setTransferBusy(false);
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

      {!isTableOnly && (
        <>
          <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Əməkdaşlar və Sistem Hesabları ({employees.length})</h3>
              <p className="text-[11.5px] text-[#3A3A3A]">
                Yeni əməkdaş əlavə edərkən birbaşa sistemə giriş hesabı, rol və sürücü sənəd profili yarada bilərsiniz.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isOpsOnly && (
                <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                  <option value="">Bütün şöbələr</option>
                  {(meta.departments || []).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              )}
              <button onClick={() => downloadApiFile("/api/v1/hr/employees/export")} className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
              <ErpLinkButton target={{ area: "work", tab: "hr_payroll" }}>Maaşlar</ErpLinkButton>
              <ErpLinkButton target={{ area: "admin", tab: "accounts" }}>Sistem Hesabları</ErpLinkButton>
              {!isOpsOnly && <SchemaManageButton schema={empSchema} tableTitle="HR Əməkdaşlar" />}
              <button onClick={() => setShowModal(true)} className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
                <UserPlus className="w-4 h-4" /> + Yeni Əməkdaş Əlavə Et
              </button>
            </div>
          </div>

          {isOpsOnly && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Ümumi Əməkdaş</div>
                  <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">{employees.length}</div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Aktiv</div>
                  <div className="text-[22px] font-extrabold text-emerald-700 mt-1">
                    {employees.filter((e) => e.status === "active").length}
                  </div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">TIR Sürücüləri</div>
                  <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">
                    {employees.filter((e) => e.is_driver).length}
                  </div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Sistem Hesabı Olan</div>
                  <div className="text-[22px] font-extrabold text-blue-700 mt-1">
                    {employees.filter((e) => e.has_system_account).length}
                  </div>
                </div>
              </div>
              <SplitTableRedirectCard
                title="Əməkdaşlar Cədvəli"
                count={employees.length}
                tableId="employees"
                description="Əməkdaşların tam siyahısı, şöbə filtri, işdən çıxarma/bərpa və xüsusi sütunlar «Cədvəllər hissəsi»-ndədir."
              />
            </>
          )}
        </>
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        {isTableOnly && (
          <div className="px-4 py-3 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[13.5px] text-[#1E1E1E]">Əməkdaşlar ({employees.length})</span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                <option value="">Bütün şöbələr</option>
                {(meta.departments || []).map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <SchemaManageButton schema={empSchema} tableTitle="HR Əməkdaşlar" />
            </div>
          </div>
        )}
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">Əməkdaş / FİN</th>
              <th className="px-3.5 py-3">Rəsmi Şirkət</th>
              <th className="px-3.5 py-3">Şöbə &amp; Vəzifə</th>
              <th className="px-3.5 py-3">Əlaqə</th>
              <th className="px-3.5 py-3 text-right">Əsas Maaş</th>
              <th className="px-3.5 py-3">Sistem Hesabı / Rol</th>
              <th className="px-3.5 py-3">Status</th>
              <SchemaThCells schema={empSchema} className="px-3.5 py-3" />
              <th className="px-3.5 py-3 text-right">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {employees.map((e) => (
              <tr key={e.id} className={e.status === "terminated" ? "opacity-55 bg-red-50/30" : ""}>
                <td className="px-3.5 py-3">
                  <div className="font-semibold text-[#1E1E1E] flex items-center gap-1.5">
                    <span>{e.full_name}</span>
                    {e.is_driver && <span className="px-1.5 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[9.5px] font-bold">TIR</span>}
                  </div>
                  <div className="text-[10.5px] font-mono text-[#3A3A3A]">{e.employee_code} · FİN: {e.fin_code || "—"}</div>
                </td>
                <td className="px-3.5 py-3">
                  {(() => {
                    const ent = getCompanyById(e.company_id);
                    if (!ent) return <span className="text-[11px] text-[#777777]">—</span>;
                    return (
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold border"
                          style={{
                            borderColor: `${ent.color}66`,
                            backgroundColor: `${ent.color}18`,
                            color: "#1E1E1E",
                          }}
                          title={ent.name}
                        >
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ent.color }} />
                          <span>{ent.short_name || ent.code}</span>
                        </span>
                        {companies.length > 0 && e.status !== "terminated" && (
                          <button
                            type="button"
                            onClick={() => {
                              setTransferEmp(e);
                              const alt = companies.find((c) => c.id !== (e.company_id || defaultCompany?.id));
                              setTransferTargetId(alt?.id || companies[0]?.id || "");
                              setTransferReason("");
                            }}
                            className="text-[10px] font-semibold text-[#1E1E1E] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-2.5 h-2.5" /> {e.company_id ? "Şirkətini Dəyiş" : "MMC Təyin Et"}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </td>
                <td className="px-3.5 py-3">
                  <div className="font-medium">{e.position}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{e.department} · Məz. qalığı: {e.annual_leave_balance_days} gün</div>
                </td>
                <td className="px-3.5 py-3">
                  <div>{e.phone}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{e.email}</div>
                </td>
                <td className="px-3.5 py-3 text-right font-semibold">{fmtAzn(e.base_salary_azn)}</td>
                <td className="px-3.5 py-3">
                  {e.has_system_account ? (
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-semibold">
                      <KeyRound className="w-3 h-3" /> {e.system_role} ({e.username})
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#3A3A3A]">Hesab yoxdur</span>
                  )}
                </td>
                <td className="px-3.5 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${e.status === "active" ? "bg-emerald-100 text-emerald-800" : e.status === "on_leave" ? "bg-blue-100 text-blue-800" : e.status === "probation" ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800"}`}>
                    {e.status === "active" ? "Aktiv" : e.status === "on_leave" ? "Məzuniyyətdə" : e.status === "probation" ? "Sınaq" : "Çıxarılıb"}
                  </span>
                </td>
                <SchemaTdCells schema={empSchema} rowId={e.id} className="px-3.5 py-3" />
                <td className="px-3.5 py-3 text-right">
                  {e.system_role !== "owner" && e.status !== "terminated" && (
                    <button onClick={() => handleStatusChange(e, "terminated")} className="uyol-btn-secondary px-2.5 py-1 text-[11px] text-red-700 cursor-pointer">
                      İşdən Çıxar
                    </button>
                  )}
                  {e.status === "terminated" && (
                    <button onClick={() => handleStatusChange(e, "active")} className="uyol-btn-secondary px-2.5 py-1 text-[11px] text-emerald-700 cursor-pointer">
                      Bərpa Et
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {/* Add Employee Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Sistemə Yeni Əməkdaş Əlavə Edin</h4>
              <button type="button" onClick={() => setShowModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3.5 text-[12px]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="Ad *" className="uyol-input px-3 py-2" required />
                <input value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Soyad *" className="uyol-input px-3 py-2" required />
                <input value={patronymic} onChange={(e) => setPatronymic(e.target.value)} placeholder="Ata adı" className="uyol-input px-3 py-2" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input value={finCode} onChange={(e) => setFinCode(e.target.value)} placeholder="FİN kod (7 simvol)" className="uyol-input px-3 py-2 font-mono uppercase" />
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Mobil nömrə *" className="uyol-input px-3 py-2" required />
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-poçt (boş=avto)" className="uyol-input px-3 py-2" />
                <div>
                  <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} title="Doğum tarixi (Ad günü)" className="uyol-input w-full px-3 py-2" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select value={department} onChange={(e) => setDepartment(e.target.value)} className="uyol-input px-3 py-2">
                  {(meta.departments || []).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <input value={position} onChange={(e) => setPosition(e.target.value)} placeholder="Vəzifə (məs: Dispetçer, TIR Sürücüsü) *" className="uyol-input px-3 py-2" required />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select value={contractType} onChange={(e) => setContractType(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="indefinite">Müddətsiz Əmək Müqaviləsi</option>
                  <option value="fixed_term">Müddətli Əmək Müqaviləsi</option>
                  <option value="service">Xidmət Müqaviləsi</option>
                </select>
                <input type="number" step="0.01" value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} placeholder="Əsas aylıq maaş (AZN)" className="uyol-input px-3 py-2" required />
              </div>

              {companies.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#1E1E1E] mb-1">
                    Rəsmi İşəgötürən Şirkət (Hüquqi Şəxs / MMC)
                  </label>
                  <select
                    value={employerCompanyId || activeCompany?.id || defaultCompany?.id || ""}
                    onChange={(e) => setEmployerCompanyId(e.target.value)}
                    className="uyol-input w-full px-3 py-2 bg-white"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code}){c.voen ? ` · VÖEN: ${c.voen}` : ""}{c.is_default ? " ★" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* System Account Section */}
              <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] space-y-2.5">
                <label className="flex items-center gap-2 font-semibold text-[#1E1E1E] cursor-pointer">
                  <input type="checkbox" checked={hasSystemAccount} onChange={(e) => setHasSystemAccount(e.target.checked)} />
                  <span>ERP Sisteminə Giriş Hesabı Yaradın</span>
                </label>
                {hasSystemAccount && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select value={systemRole} onChange={(e) => setSystemRole(e.target.value)} className="uyol-input px-3 py-2 bg-white">
                      {(meta.system_roles || []).map((r: any) => (
                        <option key={r.code} value={r.code}>{r.label} ({r.code})</option>
                      ))}
                    </select>
                    <label className="flex items-center gap-2 text-[11.5px] cursor-pointer">
                      <input type="checkbox" checked={syncToTasks} onChange={(e) => setSyncToTasks(e.target.checked)} />
                      <span>Tapşırıqlar servisinə (02-tasks) avtomatik əlavə et</span>
                    </label>
                  </div>
                )}
              </div>

              {/* TIR Driver Profile Toggle */}
              <div className="p-3.5 rounded-[10px] border border-[#E6E6E6] space-y-2.5">
                <label className="flex items-center gap-2 font-semibold text-[#1E1E1E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDriver}
                    onChange={(e) => {
                      setIsDriver(e.target.checked);
                      if (e.target.checked) {
                        setDepartment("Avtopark / Sürücülər");
                        setSystemRole("driver");
                      }
                    }}
                  />
                  <span>Bu əməkdaş TIR / Yük Maşını Sürücüsüdür (Sənəd izləmə aktivləşdir)</span>
                </label>

                {isDriver && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input value={licNo} onChange={(e) => setLicNo(e.target.value)} placeholder="Vəsiqə № (AZ-CE-...)" className="uyol-input px-2.5 py-1.5" />
                    <input value={licCat} onChange={(e) => setLicCat(e.target.value)} placeholder="Kateqoriya (B, C, CE)" className="uyol-input px-2.5 py-1.5" />
                    <div>
                      <label className="text-[10px] block">Vəsiqə bitmə</label>
                      <input type="date" value={licExp} onChange={(e) => setLicExp(e.target.value)} className="uyol-input w-full px-2 py-1" />
                    </div>
                    <input value={tachoNo} onChange={(e) => setTachoNo(e.target.value)} placeholder="Taxoqraf kart №" className="uyol-input px-2.5 py-1.5" />
                    <div>
                      <label className="text-[10px] block">Taxoqraf bitmə</label>
                      <input type="date" value={tachoExp} onChange={(e) => setTachoExp(e.target.value)} className="uyol-input w-full px-2 py-1" />
                    </div>
                    <div>
                      <label className="text-[10px] block">Tibbi arayış bitmə</label>
                      <input type="date" value={medExp} onChange={(e) => setMedExp(e.target.value)} className="uyol-input w-full px-2 py-1" />
                    </div>
                    <input value={vehPlate} onChange={(e) => setVehPlate(e.target.value)} placeholder="Təyin olunan TIR №" className="uyol-input px-2.5 py-1.5" />
                    <label className="flex items-center gap-1.5 text-[11.5px] cursor-pointer">
                      <input type="checkbox" checked={hasAdr} onChange={(e) => setHasAdr(e.target.checked)} />
                      <span>ADR Sertifikatı var</span>
                    </label>
                    {hasAdr && (
                      <div>
                        <label className="text-[10px] block">ADR bitmə</label>
                        <input type="date" value={adrExp} onChange={(e) => setAdrExp(e.target.value)} className="uyol-input w-full px-2 py-1" />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <DynamicTargetInputs controller={empDynamic} />

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Əməkdaşı Sistemə Əlavə Edin
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 1-Click Legal Employer Company Transfer Modal */}
      {transferEmp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleTransferCompany} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[#DDF32C]" />
                <h4 className="text-[14px] font-semibold">Rəsmi İşəgötürən Şirkəti Dəyiş</h4>
              </div>
              <button type="button" onClick={() => setTransferEmp(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div className="p-3 rounded-[10px] bg-[#F2F2F7]">
                <div className="font-bold text-[#1E1E1E]">{transferEmp.full_name}</div>
                <div className="text-[11px] text-[#555555]">
                  {transferEmp.position} · Hazırkı şirkət: <b>{getCompanyById(transferEmp.company_id)?.name || "Əsas şirkət"}</b>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#1E1E1E] mb-1">Yeni Rəsmi Şirkət (MMC) *</label>
                <select
                  value={transferTargetId}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  className="uyol-input w-full px-3 py-2 bg-white"
                  required
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code}){c.voen ? ` · VÖEN: ${c.voen}` : ""}{c.status === "frozen" ? " [Dondurulub]" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#1E1E1E] mb-1">Köçürmə səbəbi (Audit loquna düşür)</label>
                <input
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="məs: Hüquqi köçürmə / yeni əmək müqaviləsi"
                  className="uyol-input w-full px-3 py-2"
                />
              </div>
              <p className="text-[11px] text-[#555555]">
                Qeyd: Əməkdaşın komandadakı sistem girişi və tarixçəsi qorunur; yalnız rəsmi işəgötürən MMC etiketi və aktiv HR müqavilələri yeni şirkətə köçürülür.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setTransferEmp(null)} className="uyol-btn-secondary px-3.5 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button type="submit" disabled={transferBusy} className="uyol-btn-primary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <Building2 className="w-3.5 h-3.5" /> {transferBusy ? "Köçürülür..." : "1 Kliklə Köçür"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 3: Sürücü Kadrları & Sənəd Uyğunluğu (Drivers & Compliance Matrix)
// ============================================================================
export function HrDriversComplianceView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [viewMode, setViewMode] = useState<"matrix" | "vault">("matrix");
  const [vaultEmpId, setVaultEmpId] = useState("");
  const [data, setData] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const res = await apiFetch<any>("/api/v1/hr/drivers");
      setData(res);
    } catch (e: any) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/api/v1/hr/drivers/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          assigned_vehicle_plate: editing.assigned_vehicle_plate,
          license_expiry: editing.license_expiry || null,
          adr_expiry: editing.adr_expiry || null,
          tachograph_expiry: editing.tachograph_expiry || null,
          medical_expiry: editing.medical_expiry || null,
          visa_expiry: editing.visa_expiry || null,
          safety_score: Number(editing.safety_score),
        }),
      });
      setEditing(null);
      await load();
      onNotify("Sürücü sənəd tarixləri yeniləndi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  if (err) return <div className="uyol-card p-5 text-red-800">Xəta: {err}</div>;
  if (!data) return <div className="uyol-card p-8 text-center text-[13px]">Sürücü matrisi yüklənir...</div>;

  return (
    <div className="space-y-4">
      <div className="uyol-card p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setViewMode("matrix")}
            className={`px-3.5 py-2 rounded-[10px] text-[12px] cursor-pointer ${
              viewMode === "matrix" ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold" : "bg-[#F2F2F7] text-[#333333]"
            }`}
          >
            Sürücü Sənəd Müddətləri Matrisi ({data.total})
          </button>
          <button
            onClick={() => {
              setVaultEmpId("");
              setViewMode("vault");
            }}
            className={`px-3.5 py-2 rounded-[10px] text-[12px] cursor-pointer ${
              viewMode === "vault" ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold" : "bg-[#F2F2F7] text-[#333333]"
            }`}
          >
            Sənəd Faylları Arxivi (Yüklə / Bax / Endir)
          </button>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11.5px] font-semibold">
          {data.alerts_count} aktiv sənəd xəbərdarlığı
        </span>
      </div>

      {viewMode === "vault" ? (
        <HrDocumentVaultPanel preselectedEmployeeId={vaultEmpId} onChanged={load} onNotify={onNotify} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(data.drivers || []).map((d: any) => (
          <div
            key={d.id}
            className={`uyol-card p-4 space-y-3 ${!d.compliance.can_dispatch ? "border-red-400 bg-red-50/30" : ""}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[14px] font-bold text-[#1E1E1E] flex items-center gap-2">
                  <span>{d.full_name}</span>
                  <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-mono">
                    {d.assigned_vehicle_plate || "Təyin olunmayıb"}
                  </span>
                </div>
                <div className="text-[11px] text-[#3A3A3A]">
                  {d.phone} · Kateqoriya: <b>{d.license_categories}</b> · Reys: <b>{d.completed_trips_count}</b>
                </div>
              </div>
              <div className="text-right">
                <div className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#1E1E1E]">
                  <Award className="w-3.5 h-3.5 text-amber-600" /> Bal: {d.safety_score}/100
                </div>
                <div className="mt-1">
                  {d.compliance.can_dispatch ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">Reysə Hazırdır</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-semibold">BLOKLANIB (Vaxtı keçib)</span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {(d.compliance.documents || []).map((doc: any) => (
                <div
                  key={doc.key}
                  className={`p-2 rounded-[8px] border ${
                    doc.status === "expired"
                      ? "bg-red-100 border-red-300 text-red-950 font-semibold"
                      : doc.status === "expiring_soon"
                        ? "bg-amber-100 border-amber-300 text-amber-950 font-medium"
                        : "bg-[#F2F2F7] border-[#E6E6E6]"
                  }`}
                >
                  <div className="truncate">{doc.label}</div>
                  <div className="text-[10.5px] font-mono mt-0.5">
                    {doc.expiry_date || "Yoxdur"} {doc.days_left !== null ? `(${doc.days_left} g)` : ""}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setEditing({ ...d })}
                className="uyol-btn-secondary py-1.5 text-[11.5px] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" /> Müddətləri Yenilə
              </button>
              <button
                onClick={() => {
                  setVaultEmpId(d.id);
                  setViewMode("vault");
                }}
                className="uyol-btn-primary py-1.5 text-[11.5px] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                Sənəd Faylları (Arxiv)
              </button>
            </div>
          </div>
        ))}
      </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveDriver} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Sürücü Sənədləri: {editing.full_name}</h4>
              <button type="button" onClick={() => setEditing(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-2.5 text-[12px]">
              <input value={editing.assigned_vehicle_plate || ""} onChange={(e) => setEditing({ ...editing, assigned_vehicle_plate: e.target.value })} placeholder="Təyin olunan TIR №" className="uyol-input w-full px-3 py-2" />
              <div className="grid grid-cols-2 gap-2">
                <div><label className="text-[10.5px]">Vəsiqə (CE) bitmə</label><input type="date" value={editing.license_expiry || ""} onChange={(e) => setEditing({ ...editing, license_expiry: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" /></div>
                <div><label className="text-[10.5px]">ADR bitmə</label><input type="date" value={editing.adr_expiry || ""} onChange={(e) => setEditing({ ...editing, adr_expiry: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" /></div>
                <div><label className="text-[10.5px]">Taxoqraf bitmə</label><input type="date" value={editing.tachograph_expiry || ""} onChange={(e) => setEditing({ ...editing, tachograph_expiry: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" /></div>
                <div><label className="text-[10.5px]">Tibbi arayış bitmə</label><input type="date" value={editing.medical_expiry || ""} onChange={(e) => setEditing({ ...editing, medical_expiry: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" /></div>
                <div><label className="text-[10.5px]">Viza bitmə</label><input type="date" value={editing.visa_expiry || ""} onChange={(e) => setEditing({ ...editing, visa_expiry: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" /></div>
                <div><label className="text-[10.5px]">Təhlükəsizlik balı</label><input type="number" max={100} min={0} value={editing.safety_score || 90} onChange={(e) => setEditing({ ...editing, safety_score: e.target.value })} className="uyol-input w-full px-2.5 py-1.5" /></div>
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Yadda Saxlayın</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calculator,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  FileText,
  Landmark,
  Printer,
  RefreshCw,
  Sliders,
  Truck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { apiFetch, downloadApiFile } from "@/lib/api";
import { ErpLinkButton } from "@/erp/ErpNavigationContext";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";
import { HrPayrollExtendedPanel } from "./HrPayrollExtendedPanel";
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

type SalarySubTab = "sheet" | "settlements" | "profiles" | "calculator";

export function SalaryManagementWorkspace({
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
  const paySchema = useDynamicColumns("hr", "hr_payroll");
  const payDynamic = useTargetFormDynamicColumns("hr", "hr_payroll_create");
  const [subTab, setSubTab] = useState<SalarySubTab>(isOpsOnly ? "calculator" : "sheet");
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));

  const [payrollData, setPayrollData] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit single payroll record modal
  const [editRec, setEditRec] = useState<any>(null);
  const [edBase, setEdBase] = useState("");
  const [edBonus, setEdBonus] = useState("");
  const [edOvertime, setEdOvertime] = useState("");
  const [edPerDiem, setEdPerDiem] = useState("");
  const [edFines, setEdFines] = useState("");
  const [edNotes, setEdNotes] = useState("");

  // Printable Payslip modal
  const [payslipRec, setPayslipRec] = useState<any>(null);

  // Edit employee base salary / IBAN / pay model modal
  const [editEmp, setEditEmp] = useState<any>(null);
  const [empSalary, setEmpSalary] = useState("");
  const [empModel, setEmpModel] = useState("monthly_salary");
  const [empCommPct, setEmpCommPct] = useState("0");
  const [empIban, setEmpIban] = useState("");

  // Live AR Salary & Tax Calculator state
  const [calcBase, setCalcBase] = useState("1800");
  const [calcBonus, setCalcBonus] = useState("200");
  const [calcOvertime, setCalcOvertime] = useState("0");
  const [calcPerDiem, setCalcPerDiem] = useState("0");
  const [calcFines, setCalcFines] = useState("0");
  const [calcResult, setCalcResult] = useState<any>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, eRes] = await Promise.all([
        apiFetch<any>(`/api/v1/hr/payroll?period_month=${period}`),
        apiFetch<any>("/api/v1/hr/employees"),
      ]);
      setPayrollData(pRes);
      setEmployees(eRes.employees || []);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "Maaş məlumatları yüklənə bilmədi"}`);
    } finally {
      setLoading(false);
    }
  }, [period, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runCalculator = useCallback(async () => {
    try {
      const res = await apiFetch<any>("/api/v1/hr/payroll/calculate", {
        method: "POST",
        body: JSON.stringify({
          base_salary_azn: Number(calcBase) || 0,
          trip_bonus_azn: Number(calcBonus) || 0,
          overtime_pay_azn: Number(calcOvertime) || 0,
          per_diem_azn: Number(calcPerDiem) || 0,
          deductions_fines_azn: Number(calcFines) || 0,
        }),
      });
      setCalcResult(res);
    } catch {
      // ignore transient
    }
  }, [calcBase, calcBonus, calcOvertime, calcPerDiem, calcFines]);

  useEffect(() => {
    if (subTab === "calculator") {
      runCalculator();
    }
  }, [subTab, runCalculator]);

  const records: any[] = payrollData?.records || [];

  const stats = useMemo(() => {
    const totalGross = Number(payrollData?.total_gross_azn ?? 0);
    const totalNet = Number(payrollData?.total_net_azn ?? 0);
    const paidNet = records
      .filter((r) => r.status === "paid")
      .reduce((s, r) => s + Number(r.net_payable_azn ?? 0), 0);
    const remainingNet = Math.max(0, totalNet - paidNet);
    const totalStatutory = records.reduce(
      (s, r) =>
        s +
        Number(r.dsmf_employee_azn ?? 0) +
        Number(r.its_employee_azn ?? 0) +
        Number(r.unemployment_employee_azn ?? 0) +
        Number(r.income_tax_azn ?? 0),
      0
    );
    const activeMonthlyFund = employees
      .filter((e) => e.status !== "terminated")
      .reduce((s, e) => s + Number(e.base_salary_azn ?? 0), 0);
    return { totalGross, totalNet, paidNet, remainingNet, totalStatutory, activeMonthlyFund };
  }, [payrollData, records, employees]);

  const handleGenerate = async () => {
    const res = await apiFetch<any>("/api/v1/hr/payroll/generate", {
      method: "POST",
      body: JSON.stringify({ period_month: period }),
    });
    await loadAll();
    onNotify(`${period} dövrü üçün ${res.created_count} əməkdaşın maaş cədvəli yaradıldı.`);
  };

  const handleBulkStatus = async (status: "approved" | "paid") => {
    const res = await apiFetch<any>("/api/v1/hr/payroll/bulk-status", {
      method: "POST",
      body: JSON.stringify({ period_month: period, status }),
    });
    await loadAll();
    onNotify(
      status === "approved"
        ? `${res.updated_count} əməkdaşın maaşı təsdiqləndi.`
        : `${res.updated_count} əməkdaşın maaşı ödənildi olaraq işarələndi.`
    );
  };

  const handleRowStatus = async (id: string, status: string) => {
    await apiFetch(`/api/v1/hr/payroll/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await loadAll();
    onNotify("Maaş statusu yeniləndi.");
  };

  const openEditRecord = (r: any) => {
    setEditRec(r);
    setEdBase(String(r.base_salary_azn ?? 0));
    setEdBonus(String(r.trip_bonus_azn ?? 0));
    setEdOvertime(String(r.overtime_pay_azn ?? 0));
    setEdPerDiem(String(r.per_diem_azn ?? 0));
    setEdFines(String(r.deductions_fines_azn ?? 0));
    setEdNotes(r.notes || "");
  };

  const submitEditRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRec) return;
    const reqErr = payDynamic.validateRequired();
    if (reqErr) {
      onNotify(`Xəta: ${reqErr}`);
      return;
    }
    await apiFetch(`/api/v1/hr/payroll/${editRec.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        base_salary_azn: Number(edBase) || 0,
        trip_bonus_azn: Number(edBonus) || 0,
        overtime_pay_azn: Number(edOvertime) || 0,
        per_diem_azn: Number(edPerDiem) || 0,
        deductions_fines_azn: Number(edFines) || 0,
        notes: edNotes,
      }),
    });
    await payDynamic.saveForRow(String(editRec.id));
    await paySchema.reload();
    payDynamic.reset();
    setEditRec(null);
    await loadAll();
    onNotify("Əməkdaşın maaş və tutulmaları yenidən hesablandı.");
  };

  const openEditEmployeeSalary = (emp: any) => {
    setEditEmp(emp);
    setEmpSalary(String(emp.base_salary_azn ?? 0));
    setEmpModel(emp.pay_model || (emp.is_driver ? "trip_based" : "monthly_salary"));
    setEmpCommPct(String(emp.manager_commission_pct ?? 0));
    setEmpIban(emp.bank_iban || "");
  };

  const submitEditEmployeeSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editEmp) return;
    await apiFetch(`/api/v1/hr/employees/${editEmp.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        base_salary_azn: Number(empSalary) || 0,
        pay_model: empModel,
        manager_commission_pct: Number(empCommPct) || 0,
        bank_iban: empIban.trim(),
      }),
    });
    setEditEmp(null);
    await loadAll();
    onNotify(`${editEmp.full_name} üçün maaş dərəcəsi və bank məlumatları yeniləndi.`);
  };

  return (
    <div className="space-y-5">
      {/* Dark Brand Hero Header */}
      {!isTableOnly && (
      <div className="rounded-[16px] bg-[#1E1E1E] text-[#F2F2F2] p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#DDF32C] uppercase tracking-wider">
              <Wallet className="w-3.5 h-3.5" />
              <span>İNSAN RESURSLARI · MAAŞ VƏ ƏMƏKHAQQI İDARƏETMƏSİ</span>
            </div>
            <h2 className="text-[21px] font-bold text-white">Əməkdaşların Maaş Mərkəzi ({period})</h2>
            <p className="text-[12px] text-[#CFCFD8]">
              Aylıq maaş hesablaması, AR vergi/DSMF/İTS tutulmaları, bonus, ezamiyyət, sürücü reys haqqı, hissə-hissə ödəniş və hesab-vərəqəsi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="px-3 py-2 rounded-[10px] bg-white/10 border border-white/20 text-white text-[12px] font-semibold"
            />
            <button
              type="button"
              onClick={handleGenerate}
              className="uyol-btn-primary px-3.5 py-2 text-[12px] font-semibold cursor-pointer"
            >
              + Aylıq Cədvəli Yarat
            </button>
            <button
              type="button"
              onClick={() => downloadApiFile(`/api/v1/hr/payroll/export?period_month=${period}`)}
              className="px-3 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <ErpLinkButton
              target={{ area: "work", tab: "fin_treasury", slide: "treasury" }}
              className="px-3 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-[#DDF32C] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              Bank &amp; Kassa →
            </ErpLinkButton>
          </div>
        </div>

        {/* KPI Bar */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          <div className="rounded-[12px] bg-white/5 border border-white/10 p-3">
            <div className="text-[10.5px] text-[#BDBDC7]">Ümumi Brutto ({period})</div>
            <div className="text-[16px] font-bold text-white mt-0.5 tabular-nums">{fmtAzn(stats.totalGross)}</div>
          </div>
          <div className="rounded-[12px] bg-white/5 border border-white/10 p-3">
            <div className="text-[10.5px] text-[#BDBDC7]">Netto Ödəniləcək</div>
            <div className="text-[16px] font-bold text-[#DDF32C] mt-0.5 tabular-nums">{fmtAzn(stats.totalNet)}</div>
          </div>
          <div className="rounded-[12px] bg-white/5 border border-white/10 p-3">
            <div className="text-[10.5px] text-[#BDBDC7]">Ödənilib</div>
            <div className="text-[16px] font-bold text-emerald-300 mt-0.5 tabular-nums">{fmtAzn(stats.paidNet)}</div>
          </div>
          <div className="rounded-[12px] bg-white/5 border border-white/10 p-3">
            <div className="text-[10.5px] text-[#BDBDC7]">Qalıq Borc</div>
            <div className="text-[16px] font-bold text-amber-300 mt-0.5 tabular-nums">{fmtAzn(stats.remainingNet)}</div>
          </div>
          <div className="rounded-[12px] bg-white/5 border border-white/10 p-3">
            <div className="text-[10.5px] text-[#BDBDC7]">Məcburi Tutulmalar</div>
            <div className="text-[16px] font-bold text-red-300 mt-0.5 tabular-nums">{fmtAzn(stats.totalStatutory)}</div>
          </div>
        </div>
      </div>
      )}

      {/* Sub-Navigation */}
      {isOpsOnly ? (
        <SplitTableRedirectCard
          title={`Aylıq Maaş Cədvəli, Ştat Dərəcələri & Sürücü Hesablaşmaları (${period})`}
          count={records.length}
          tableId="payroll"
          description="Bütün maaş cədvəlləri, təsdiqləmə, ödəniş statusları, IBAN/maaş redaktəsi və sürücü reys payları «Cədvəl hissəsi»-ndədir."
        />
      ) : (
      <div className="uyol-card p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            isTableOnly
              ? [
                  { id: "sheet", label: `Aylıq Maaş Cədvəli (${records.length})`, icon: CreditCard },
                  { id: "settlements", label: "Sürücü Reys, Menecer Payı & Hissə-Hissə", icon: Truck },
                  { id: "profiles", label: `Ştat & Maaş Dərəcələri (${employees.length})`, icon: Users },
                ]
              : [
                  { id: "sheet", label: `Aylıq Maaş Cədvəli (${records.length})`, icon: CreditCard },
                  { id: "settlements", label: "Sürücü Reys, Menecer Payı & Hissə-Hissə", icon: Truck },
                  { id: "profiles", label: `Ştat & Maaş Dərəcələri (${employees.length})`, icon: Users },
                  { id: "calculator", label: "AR Maaş & Vergi Kalkulyatoru", icon: Calculator },
                ]
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as SalarySubTab)}
                className={`px-3.5 py-2 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#333333] hover:bg-[#F2F2F7]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {subTab === "sheet" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleBulkStatus("approved")}
              className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Hamısını Təsdiqlə
            </button>
            <button
              type="button"
              onClick={() => handleBulkStatus("paid")}
              className="uyol-btn-dark px-3 py-1.5 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[#DDF32C]" /> Hamısını Ödənildi Et
            </button>
            <SchemaManageButton schema={paySchema} tableTitle="Maaş Cədvəli" />
          </div>
        )}
      </div>
      )}

      {/* TAB 1: Monthly Salary Sheet */}
      {!isOpsOnly && subTab === "sheet" && (
        <div className="uyol-card overflow-x-auto">
          {loading && records.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-[#666666]">Maaş cədvəli yüklənir...</div>
          ) : records.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <div className="text-[14px] font-semibold text-[#1E1E1E]">
                {period} dövrü üçün hələ maaş cədvəli yaradılmayıb
              </div>
              <p className="text-[12px] text-[#555555]">
                Aktiv əməkdaşların ştat maaşlarına əsasən 1 kliklə aylıq cədvəl yarada bilərsiniz.
              </p>
              <button type="button" onClick={handleGenerate} className="uyol-btn-primary px-4 py-2 text-[12.5px] font-semibold cursor-pointer">
                + {period} Maaş Cədvəlini Yarat
              </button>
            </div>
          ) : (
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-3 py-2.5">Əməkdaş / Şöbə</th>
                  <th className="px-3 py-2.5 text-right">Əsas</th>
                  <th className="px-3 py-2.5 text-right">Bonus</th>
                  <th className="px-3 py-2.5 text-right">Overtime</th>
                  <th className="px-3 py-2.5 text-right">Ezamiyyət</th>
                  <th className="px-3 py-2.5 text-right">DSMF</th>
                  <th className="px-3 py-2.5 text-right">İTS (2%)</th>
                  <th className="px-3 py-2.5 text-right">İşsizlik</th>
                  <th className="px-3 py-2.5 text-right">Gəlir V.</th>
                  <th className="px-3 py-2.5 text-right">Cərimə</th>
                  <th className="px-3 py-2.5 text-right">Netto (AZN)</th>
                  <SchemaThCells schema={paySchema} className="px-3 py-2.5" />
                  <th className="px-3 py-2.5 text-right">Əməliyyat / Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6]">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-[#FAFAFC]">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[#1E1E1E]">{r.employee_name}</div>
                      <div className="text-[10.5px] text-[#555555]">{r.department}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{fmtAzn(r.base_salary_azn)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{fmtAzn(r.trip_bonus_azn)}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{fmtAzn(r.overtime_pay_azn)}</td>
                    <td className="px-3 py-2.5 text-right text-blue-700 tabular-nums">{fmtAzn(r.per_diem_azn)}</td>
                    <td className="px-3 py-2.5 text-right text-red-700 tabular-nums">−{fmtAzn(r.dsmf_employee_azn)}</td>
                    <td className="px-3 py-2.5 text-right text-red-700 tabular-nums">−{fmtAzn(r.its_employee_azn)}</td>
                    <td className="px-3 py-2.5 text-right text-red-700 tabular-nums">−{fmtAzn(r.unemployment_employee_azn)}</td>
                    <td className="px-3 py-2.5 text-right text-red-700 tabular-nums">−{fmtAzn(r.income_tax_azn)}</td>
                    <td className="px-3 py-2.5 text-right text-red-700 tabular-nums">−{fmtAzn(r.deductions_fines_azn)}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-[#1E1E1E] tabular-nums">{fmtAzn(r.net_payable_azn)}</td>
                    <SchemaTdCells schema={paySchema} rowId={r.id} className="px-3 py-2.5" />
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditRecord(r)}
                          className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          title="Bonus, overtime, ezamiyyət, cərimə redaktəsi"
                        >
                          <Edit3 className="w-3 h-3" /> Redaktə
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayslipRec(r)}
                          className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          title="Hesab-Vərəqəsi (Payslip)"
                        >
                          <FileText className="w-3 h-3" /> Vərəqə
                        </button>
                        {r.status === "paid" ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-semibold">
                            Ödənilib
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRowStatus(r.id, r.status === "draft" ? "approved" : "paid")}
                            className="uyol-btn-primary px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                          >
                            {r.status === "draft" ? "Təsdiqlə" : "Ödə"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 2: Settlements (Driver Trip Fees, Manager Share & Partial Payments) */}
      {!isOpsOnly && subTab === "settlements" && <HrPayrollExtendedPanel onNotify={onNotify} />}

      {/* TAB 3: Employee Salary Structure, Pay Models & Bank IBAN */}
      {!isOpsOnly && subTab === "profiles" && (
        <div className="uyol-card overflow-x-auto">
          <div className="px-4 py-3 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-bold text-[#1E1E1E]">Əməkdaşların Maaş Dərəcələri &amp; Bank Rekvizitləri</h3>
              <p className="text-[11.5px] text-[#555555]">
                Aktiv aylıq ştat maaş fondu: <b>{fmtAzn(stats.activeMonthlyFund)}</b>
              </p>
            </div>
            <button type="button" onClick={loadAll} className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Yenilə
            </button>
          </div>
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
              <tr>
                <th className="px-3.5 py-2.5">Əməkdaş</th>
                <th className="px-3.5 py-2.5">Şöbə / Vəzifə</th>
                <th className="px-3.5 py-2.5">Ödəniş Modeli</th>
                <th className="px-3.5 py-2.5 text-right">Əsas Maaş</th>
                <th className="px-3.5 py-2.5 text-right">Menecer Payı %</th>
                <th className="px-3.5 py-2.5">Bank IBAN / Kart</th>
                <th className="px-3.5 py-2.5 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6]">
              {employees.map((e) => (
                <tr key={e.id} className={e.status === "terminated" ? "opacity-55" : "hover:bg-[#FAFAFC]"}>
                  <td className="px-3.5 py-2.5">
                    <div className="font-semibold text-[#1E1E1E]">{e.full_name}</div>
                    <div className="text-[10.5px] font-mono text-[#555555]">{e.employee_code}</div>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div>{e.department}</div>
                    <div className="text-[10.5px] text-[#555555]">{e.position}</div>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#1E1E1E] text-[10.5px] font-semibold">
                      {e.pay_model === "trip_based" ? "Sürücü (Reys haqqı)" : "Aylıq ştat maaşı"}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-bold tabular-nums">{fmtAzn(e.base_salary_azn)}</td>
                  <td className="px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                    {Number(e.manager_commission_pct ?? 0) > 0 ? `${Number(e.manager_commission_pct).toFixed(1)}%` : "—"}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#444444]">
                    {e.bank_iban || <span className="text-[#999999]">Qeyd edilməyib</span>}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => openEditEmployeeSalary(e)}
                      className="uyol-btn-primary px-3 py-1 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sliders className="w-3 h-3" /> Maaş / IBAN
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: Live AR Salary & Employer Cost Calculator */}
      {subTab === "calculator" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 uyol-card p-5 space-y-3.5 text-[12.5px]">
            <h3 className="text-[15px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
              <Calculator className="w-4 h-4" />
              <span>AR Qeyri-Neft Özəl Sektor Maaş Kalkulyatoru</span>
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold mb-1">Əsas Brutto Maaş (AZN)</label>
                <input type="number" value={calcBase} onChange={(e) => setCalcBase(e.target.value)} className="uyol-input w-full px-3 py-2 font-semibold" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Reys / KPI Bonusu (AZN)</label>
                <input type="number" value={calcBonus} onChange={(e) => setCalcBonus(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Əlavə İş (Overtime)</label>
                <input type="number" value={calcOvertime} onChange={(e) => setCalcOvertime(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Ezamiyyət (Vergisiz)</label>
                <input type="number" value={calcPerDiem} onChange={(e) => setCalcPerDiem(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold mb-1">Cərimə / Avans Tutulması (AZN)</label>
                <input type="number" value={calcFines} onChange={(e) => setCalcFines(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
            </div>
            <button type="button" onClick={runCalculator} className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold cursor-pointer">
              Hesabla
            </button>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="uyol-card p-5 space-y-2.5 text-[12.5px]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#555555]">İşçinin Tutulmaları &amp; Netto</div>
              <div className="flex justify-between py-1.5 border-b border-[#EFEFEF]">
                <span>Vergiyə cəlb olunan Brutto</span>
                <b className="tabular-nums">{fmtAzn(calcResult?.gross_taxable_azn)}</b>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#EFEFEF] text-red-700">
                <span>DSMF (3% ≤ 200 + 10% &gt; 200)</span>
                <b className="tabular-nums">−{fmtAzn(calcResult?.dsmf_employee_azn)}</b>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#EFEFEF] text-red-700">
                <span>İcbari Tibbi Sığorta (2%)</span>
                <b className="tabular-nums">−{fmtAzn(calcResult?.its_employee_azn)}</b>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#EFEFEF] text-red-700">
                <span>İşsizlikdən Sığorta (0.5%)</span>
                <b className="tabular-nums">−{fmtAzn(calcResult?.unemployment_employee_azn)}</b>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#EFEFEF] text-red-700">
                <span>Gəlir Vergisi (&gt; 8000 AZN 14%)</span>
                <b className="tabular-nums">−{fmtAzn(calcResult?.income_tax_azn)}</b>
              </div>
              <div className="flex justify-between pt-2 text-[15px] font-bold text-[#1E1E1E]">
                <span>Ələ Çatan Netto</span>
                <span className="text-emerald-700 tabular-nums">{fmtAzn(calcResult?.net_payable_azn)}</span>
              </div>
            </div>

            <div className="rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] p-5 space-y-2.5 text-[12.5px]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDF32C] inline-flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5" />
                <span>İşəgötürən (Şirkət) Xərcləri</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-white/10">
                <span className="text-[#CFCFD8]">İşəgötürən DSMF (22%/15%)</span>
                <b className="tabular-nums">{fmtAzn(calcResult?.employer_dsmf_azn)}</b>
              </div>
              <div className="flex justify-between py-1.5 border-b border-white/10">
                <span className="text-[#CFCFD8]">İşəgötürən İTS (2%)</span>
                <b className="tabular-nums">{fmtAzn(calcResult?.employer_its_azn)}</b>
              </div>
              <div className="flex justify-between py-1.5 border-b border-white/10">
                <span className="text-[#CFCFD8]">İşəgötürən İşsizlik (0.5%)</span>
                <b className="tabular-nums">{fmtAzn(calcResult?.employer_unemployment_azn)}</b>
              </div>
              <div className="flex justify-between pt-3 text-[15px] font-bold">
                <span>Şirkətə Ümumi Maya Dəyəri</span>
                <span className="text-[#DDF32C] tabular-nums">{fmtAzn(calcResult?.employer_total_cost_azn)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 1: Edit Monthly Payroll Record */}
      {editRec && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitEditRecord} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Maaş Redaktəsi: {editRec.employee_name}</h4>
              <button type="button" onClick={() => setEditRec(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Əsas Maaş (AZN)</label>
                  <input type="number" step="0.01" value={edBase} onChange={(e) => setEdBase(e.target.value)} className="uyol-input w-full px-3 py-2" required />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Reys / KPI Bonusu</label>
                  <input type="number" step="0.01" value={edBonus} onChange={(e) => setEdBonus(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Overtime (Əlavə iş)</label>
                  <input type="number" step="0.01" value={edOvertime} onChange={(e) => setEdOvertime(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Ezamiyyət (Vergisiz)</label>
                  <input type="number" step="0.01" value={edPerDiem} onChange={(e) => setEdPerDiem(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold mb-1">Cərimə / Avans Tutulması</label>
                  <input type="number" step="0.01" value={edFines} onChange={(e) => setEdFines(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Qeyd</label>
                <input value={edNotes} onChange={(e) => setEdNotes(e.target.value)} placeholder="Bonus / tutulma səbəbi" className="uyol-input w-full px-3 py-2" />
              </div>
              <DynamicTargetInputs controller={payDynamic} />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold cursor-pointer">
                Yadda Saxla və Yenidən Hesabla
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Printable Payslip (Hesab-Vərəqəsi) */}
      {payslipRec && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Əməkhaqqı Hesab-Vərəqəsi (Payslip)</h4>
              <button type="button" onClick={() => setPayslipRec(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-6 space-y-4 text-[12.5px]">
              <div className="flex justify-between items-start border-b border-[#E6E6E6] pb-3">
                <div>
                  <div className="text-[15px] font-bold text-[#1E1E1E]">{payslipRec.employee_name}</div>
                  <div className="text-[11.5px] text-[#555555]">{payslipRec.department}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-bold text-[#1E1E1E]">{payslipRec.period_month}</div>
                  <div className="text-[11px] text-[#555555] uppercase">{payslipRec.status}</div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase text-[#666666]">Hesablamalar</div>
                <div className="flex justify-between"><span>Əsas ştat maaşı</span><b>{fmtAzn(payslipRec.base_salary_azn)}</b></div>
                <div className="flex justify-between"><span>Reys / KPI Bonusu</span><b className="text-emerald-700">+{fmtAzn(payslipRec.trip_bonus_azn)}</b></div>
                <div className="flex justify-between"><span>Əlavə iş (Overtime)</span><b className="text-emerald-700">+{fmtAzn(payslipRec.overtime_pay_azn)}</b></div>
                <div className="flex justify-between"><span>Ezamiyyət (Vergisiz)</span><b className="text-blue-700">+{fmtAzn(payslipRec.per_diem_azn)}</b></div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#E6E6E6]">
                <div className="text-[11px] font-bold uppercase text-[#666666]">Tutulmalar</div>
                <div className="flex justify-between text-red-700"><span>DSMF (İşçi)</span><b>−{fmtAzn(payslipRec.dsmf_employee_azn)}</b></div>
                <div className="flex justify-between text-red-700"><span>İTS (2%)</span><b>−{fmtAzn(payslipRec.its_employee_azn)}</b></div>
                <div className="flex justify-between text-red-700"><span>İşsizlikdən sığorta (0.5%)</span><b>−{fmtAzn(payslipRec.unemployment_employee_azn)}</b></div>
                <div className="flex justify-between text-red-700"><span>Gəlir vergisi</span><b>−{fmtAzn(payslipRec.income_tax_azn)}</b></div>
                <div className="flex justify-between text-red-700"><span>Cərimə / Avans</span><b>−{fmtAzn(payslipRec.deductions_fines_azn)}</b></div>
              </div>

              <div className="p-3.5 rounded-[10px] bg-[#1E1E1E] text-white flex justify-between items-center text-[15px] font-bold">
                <span>Ödəniləcək Netto Məbləğ</span>
                <span className="text-[#DDF32C]">{fmtAzn(payslipRec.net_payable_azn)}</span>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPayslipRec(null)} className="uyol-btn-secondary px-4 py-2 text-[12px] cursor-pointer">
                  Bağla
                </button>
                <button type="button" onClick={() => window.print()} className="uyol-btn-primary px-4 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Printer className="w-3.5 h-3.5" /> Çap Et / PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Edit Employee Base Salary / Pay Model / IBAN */}
      {editEmp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitEditEmployeeSalary} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Ştat Maaşı &amp; IBAN: {editEmp.full_name}</h4>
              <button type="button" onClick={() => setEditEmp(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div>
                <label className="block text-[11px] font-semibold mb-1">Ödəniş Modeli</label>
                <select value={empModel} onChange={(e) => setEmpModel(e.target.value)} className="uyol-input w-full px-3 py-2">
                  <option value="monthly_salary">Aylıq ştat maaşı (+ Menecer komissiyası)</option>
                  <option value="trip_based">Sürücü (Reys haqqı − Avans)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Əsas Aylıq Maaş (AZN)</label>
                  <input type="number" step="0.01" value={empSalary} onChange={(e) => setEmpSalary(e.target.value)} className="uyol-input w-full px-3 py-2 font-semibold" required />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Menecer Mənfəət Payı (%)</label>
                  <input type="number" step="0.5" min="0" max="100" value={empCommPct} onChange={(e) => setEmpCommPct(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Bank IBAN / Əməkhaqqı Kart Hesabı</label>
                <input value={empIban} onChange={(e) => setEmpIban(e.target.value)} placeholder="AZ21NABZ00000000137010001944" className="uyol-input w-full px-3 py-2 font-mono" />
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold cursor-pointer">
                Yadda Saxla
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

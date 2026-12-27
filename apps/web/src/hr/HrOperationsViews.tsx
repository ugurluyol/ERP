"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  Plus,
  UserCheck,
  XCircle,
} from "lucide-react";
import { apiFetch, downloadApiFile } from "@/lib/api";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";

function fmtAzn(v: string | number | undefined) {
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₼`;
}

// ============================================================================
// SCREEN 4: Davamiyyət, Növbə və AETR Sürücü Sürmə Saatı
// ============================================================================
export function HrAttendanceView({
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
  const attSchema = useDynamicColumns("hr", "hr_attendance");
  const [records, setRecords] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [empId, setEmpId] = useState("");
  const [status, setStatus] = useState("on_trip");
  const [worked, setWorked] = useState("9");
  const [driving, setDriving] = useState("8.5");
  const [rest, setRest] = useState("11");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    const [aRes, eRes] = await Promise.all([
      apiFetch<any>("/api/v1/hr/attendance"),
      apiFetch<any>("/api/v1/hr/employees"),
    ]);
    setRecords(aRes.records || []);
    setEmployees(eRes.employees || []);
    if (!empId && eRes.employees?.length) setEmpId(eRes.employees[0].id);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>("/api/v1/hr/attendance", {
        method: "POST",
        body: JSON.stringify({
          employee_id: empId,
          status,
          worked_hours: worked,
          driving_hours: driving,
          rest_hours: rest,
          notes,
        }),
      });
      setNotes("");
      await load();
      onNotify(res.aetr_violation ? "Diqqət: AETR sürmə limiti (9 saat) aşılması qeydə alındı!" : "Davamiyyət qeydi əlavə edildi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
      <form onSubmit={handleAdd} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-7 gap-2 text-[12px]">
        <select value={empId} onChange={(e) => setEmpId(e.target.value)} className="uyol-input px-2.5 py-2 sm:col-span-2" required>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name} ({e.department})</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="uyol-input px-2.5 py-2">
          <option value="present">İşdədir</option>
          <option value="on_trip">Reysdədir</option>
          <option value="late">Gecikib</option>
          <option value="leave">Məzuniyyət</option>
          <option value="sick">Xəstəlik</option>
        </select>
        <input type="number" step="0.5" value={worked} onChange={(e) => setWorked(e.target.value)} placeholder="İş saatı" className="uyol-input px-2.5 py-2" />
        <input type="number" step="0.5" value={driving} onChange={(e) => setDriving(e.target.value)} placeholder="Sürmə saatı (AETR)" className="uyol-input px-2.5 py-2" />
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Qeyd" className="uyol-input px-2.5 py-2" />
        <button type="submit" className="uyol-btn-primary py-2 cursor-pointer">+ Tabel Yaz</button>
      </form>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Davamiyyət & AETR Cədvəli"
          count={records.length}
          tableId="hr_attendance"
          description="Bütün davamiyyət qeydləri və AETR sürmə saatı pozuntuları «Cədvəllər hissəsi»-ndədir."
        />
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
          <span className="text-[13px] font-semibold text-[#1E1E1E]">Davamiyyət &amp; AETR Jurnalı ({records.length})</span>
          <SchemaManageButton schema={attSchema} tableTitle="HR Davamiyyət & AETR" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-2.5">Tarix</th>
              <th className="px-3.5 py-2.5">Əməkdaş</th>
              <th className="px-3.5 py-2.5">Status / Növbə</th>
              <th className="px-3.5 py-2.5 text-right">İş saatı</th>
              <th className="px-3.5 py-2.5 text-right">Sürmə / İstirahət (AETR)</th>
              <th className="px-3.5 py-2.5">Qeyd</th>
              <SchemaThCells schema={attSchema} className="px-3.5 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {records.map((r) => (
              <tr key={r.id} className={r.aetr_violation ? "bg-red-50" : ""}>
                <td className="px-3.5 py-2.5 font-mono">{r.work_date}</td>
                <td className="px-3.5 py-2.5 font-semibold">{r.employee_name}</td>
                <td className="px-3.5 py-2.5">{r.status} · <span className="text-[11px] text-[#3A3A3A]">{r.shift_label}</span></td>
                <td className="px-3.5 py-2.5 text-right">{Number(r.worked_hours).toFixed(1)} s</td>
                <td className="px-3.5 py-2.5 text-right">
                  <span>{Number(r.driving_hours).toFixed(1)}s / {Number(r.rest_hours).toFixed(1)}s</span>
                  {r.aetr_violation && (
                    <span className="ml-1.5 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-semibold inline-flex items-center gap-0.5">
                      <AlertTriangle className="w-3 h-3" /> AETR Pozuntusu
                    </span>
                  )}
                </td>
                <td className="px-3.5 py-2.5 text-[11.5px]">{r.notes || "—"}</td>
                <SchemaTdCells schema={attSchema} rowId={r.id} className="px-3.5 py-2.5" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 5: Məzuniyyət, Xəstəlik & Beynəlxalq Ezamiyyət
// ============================================================================
export function HrLeavesView({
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
  const leaveSchema = useDynamicColumns("hr", "hr_leaves");
  const [leaves, setLeaves] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [empId, setEmpId] = useState("");
  const [leaveType, setLeaveType] = useState("annual");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState("");
  const [perDiem, setPerDiem] = useState("0");

  const load = useCallback(async () => {
    const [lRes, eRes] = await Promise.all([
      apiFetch<any>("/api/v1/hr/leaves"),
      apiFetch<any>("/api/v1/hr/employees"),
    ]);
    setLeaves(lRes.leaves || []);
    setEmployees(eRes.employees || []);
    if (!empId && eRes.employees?.length) setEmpId(eRes.employees[0].id);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/hr/leaves", {
        method: "POST",
        body: JSON.stringify({
          employee_id: empId,
          leave_type: leaveType,
          start_date: startDate,
          end_date: endDate,
          destination_or_reason: reason,
          per_diem_azn: perDiem,
        }),
      });
      setReason("");
      await load();
      onNotify("Məzuniyyət / ezamiyyət müraciəti yaradıldı.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleDecide = async (id: string, status: "approved" | "rejected") => {
    await apiFetch(`/api/v1/hr/leaves/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await load();
    onNotify(status === "approved" ? "Müraciət təsdiqləndi (məzuniyyət balansı yeniləndi)." : "Müraciət imtina edildi.");
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
      <form onSubmit={handleAdd} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-7 gap-2 text-[12px]">
        <select value={empId} onChange={(e) => setEmpId(e.target.value)} className="uyol-input px-2.5 py-2 sm:col-span-2">
          {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name} (Qalıq: {e.annual_leave_balance_days}g)</option>)}
        </select>
        <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="uyol-input px-2.5 py-2">
          <option value="annual">İllik Məzuniyyət</option>
          <option value="business_trip">Ezamiyyət (Reys)</option>
          <option value="sick">Xəstəlik Bülleteni</option>
          <option value="unpaid">Ödənişsiz İcazə</option>
        </select>
        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="uyol-input px-2 py-2" required />
        <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="uyol-input px-2 py-2" required />
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Marşrut / Səbəb" className="uyol-input px-2.5 py-2" required />
        <button type="submit" className="uyol-btn-primary py-2 cursor-pointer">+ Müraciət</button>
      </form>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Məzuniyyət & Ezamiyyət Cədvəli"
          count={leaves.length}
          tableId="hr_leaves"
          description="Məzuniyyət və ezamiyyət sorğularının siyahısı, təsdiq və imtina düymələri «Cədvəllər hissəsi»-ndədir."
        />
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
          <span className="text-[13px] font-semibold text-[#1E1E1E]">Məzuniyyət &amp; Ezamiyyətlər ({leaves.length})</span>
          <SchemaManageButton schema={leaveSchema} tableTitle="HR Məzuniyyət & Ezamiyyət" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-2.5">Əməkdaş</th>
              <th className="px-3.5 py-2.5">Növ</th>
              <th className="px-3.5 py-2.5">Tarix Aralığı</th>
              <th className="px-3.5 py-2.5">Marşrut / Səbəb</th>
              <th className="px-3.5 py-2.5 text-right">Ezamiyyət (AZN)</th>
              <SchemaThCells schema={leaveSchema} className="px-3.5 py-2.5" />
              <th className="px-3.5 py-2.5 text-right">Status / Qərar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {leaves.map((l) => (
              <tr key={l.id}>
                <td className="px-3.5 py-2.5 font-semibold">{l.employee_name}</td>
                <td className="px-3.5 py-2.5">
                  {l.leave_type === "annual" ? "İllik Məzuniyyət" : l.leave_type === "business_trip" ? "Ezamiyyət" : l.leave_type === "sick" ? "Xəstəlik" : "Ödənişsiz"}
                </td>
                <td className="px-3.5 py-2.5 font-mono text-[11px]">{l.start_date} → {l.end_date} ({l.days_count} gün)</td>
                <td className="px-3.5 py-2.5">{l.destination_or_reason}</td>
                <td className="px-3.5 py-2.5 text-right">{Number(l.per_diem_azn) > 0 ? fmtAzn(l.per_diem_azn) : "—"}</td>
                <SchemaTdCells schema={leaveSchema} rowId={l.id} className="px-3.5 py-2.5" />
                <td className="px-3.5 py-2.5 text-right">
                  {l.status === "pending" ? (
                    <div className="inline-flex gap-1.5">
                      <button onClick={() => handleDecide(l.id, "approved")} className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                        <CheckCircle2 className="w-3 h-3" /> Təsdiqlə
                      </button>
                      <button onClick={() => handleDecide(l.id, "rejected")} className="uyol-btn-secondary px-2 py-1 text-[11px] text-red-700 inline-flex items-center gap-1 cursor-pointer">
                        <XCircle className="w-3 h-3" /> İmtina
                      </button>
                    </div>
                  ) : (
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${l.status === "approved" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                      {l.status === "approved" ? "Təsdiqlənib" : "İmtina edilib"}
                    </span>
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

// ============================================================================
// SCREEN 6: Əməkhaqqı, Reys Bonusu və AR Vergi Tutulmaları (Payroll)
// ============================================================================
export function HrPayrollView({ onNotify }: { onNotify: (msg: string) => void }) {
  const paySchema = useDynamicColumns("hr", "hr_payroll");
  const [data, setData] = useState<any>(null);
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));

  const load = useCallback(async () => {
    const res = await apiFetch<any>(`/api/v1/hr/payroll?period_month=${period}`);
    setData(res);
  }, [period]);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async () => {
    const res = await apiFetch<any>("/api/v1/hr/payroll/generate", {
      method: "POST",
      body: JSON.stringify({ period_month: period }),
    });
    await load();
    onNotify(`${period} dövrü üçün ${res.created_count} əməkdaşın əməkhaqqı cədvəli yaradıldı.`);
  };

  const handleStatus = async (id: string, status: string) => {
    await apiFetch(`/api/v1/hr/payroll/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await load();
    onNotify("Əməkhaqqı statusu yeniləndi.");
  };

  return (
    <div className="space-y-4">
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Əməkhaqqı Cədvəli — AR Qeyri-Neft Özəl Sektoru (DSMF · İTS · İşsizlik)</h3>
          <p className="text-[11.5px] text-[#3A3A3A]">
            Ümumi Brutto: <b>{fmtAzn(data?.total_gross_azn)}</b> · Ümumi Netto Ödəniləcək: <b>{fmtAzn(data?.total_net_azn)}</b>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]" />
          <button onClick={handleGenerate} className="uyol-btn-primary px-3.5 py-1.5 text-[12px] cursor-pointer">
            Aylıq Cədvəli Yarat
          </button>
          <button onClick={() => downloadApiFile(`/api/v1/hr/payroll/export?period_month=${period}`)} className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <SchemaManageButton schema={paySchema} tableTitle="HR Əməkhaqqı Cədvəli" />
        </div>
      </div>

      <div className="uyol-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3 py-2.5">Əməkdaş</th>
              <th className="px-3 py-2.5 text-right">Əsas</th>
              <th className="px-3 py-2.5 text-right">Bonus</th>
              <th className="px-3 py-2.5 text-right">Ezamiyyət</th>
              <th className="px-3 py-2.5 text-right">DSMF</th>
              <th className="px-3 py-2.5 text-right">İTS (2%)</th>
              <th className="px-3 py-2.5 text-right">İşsizlik</th>
              <th className="px-3 py-2.5 text-right">Cərimə</th>
              <th className="px-3 py-2.5 text-right">Netto (AZN)</th>
              <SchemaThCells schema={paySchema} className="px-3 py-2.5" />
              <th className="px-3 py-2.5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {(data?.records || []).map((r: any) => (
              <tr key={r.id}>
                <td className="px-3 py-2.5">
                  <div className="font-semibold">{r.employee_name}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{r.department}</div>
                </td>
                <td className="px-3 py-2.5 text-right">{fmtAzn(r.base_salary_azn)}</td>
                <td className="px-3 py-2.5 text-right text-emerald-700">{fmtAzn(r.trip_bonus_azn)}</td>
                <td className="px-3 py-2.5 text-right text-blue-700">{fmtAzn(r.per_diem_azn)}</td>
                <td className="px-3 py-2.5 text-right text-red-700">−{fmtAzn(r.dsmf_employee_azn)}</td>
                <td className="px-3 py-2.5 text-right text-red-700">−{fmtAzn(r.its_employee_azn)}</td>
                <td className="px-3 py-2.5 text-right text-red-700">−{fmtAzn(r.unemployment_employee_azn)}</td>
                <td className="px-3 py-2.5 text-right text-red-700">−{fmtAzn(r.deductions_fines_azn)}</td>
                <td className="px-3 py-2.5 text-right font-bold text-[#1E1E1E]">{fmtAzn(r.net_payable_azn)}</td>
                <SchemaTdCells schema={paySchema} rowId={r.id} className="px-3 py-2.5" />
                <td className="px-3 py-2.5 text-right">
                  {r.status === "paid" ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-semibold">Ödənilib</span>
                  ) : (
                    <button
                      onClick={() => handleStatus(r.id, r.status === "draft" ? "approved" : "paid")}
                      className="uyol-btn-primary px-2.5 py-1 text-[11px] cursor-pointer"
                    >
                      {r.status === "draft" ? "Təsdiqlə" : "Ödənildi Et"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 7: İşə Qəbul (Recruitment -> One-Click Hire) & SƏTƏM Təlimləri
// ============================================================================
export function HrRecruitmentAndSafetyView({
  onNotify,
  sectionMode,
  tableKind,
}: {
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
  tableKind?: "candidates" | "trainings";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const candSchema = useDynamicColumns("hr", "hr_candidates");
  const trainSchema = useDynamicColumns("hr", "hr_trainings");
  const [rec, setRec] = useState<any>({ vacancies: [], candidates: [] });
  const [trainings, setTrainings] = useState<any[]>([]);
  const [candName, setCandName] = useState("");
  const [candPhone, setCandPhone] = useState("+994 ");
  const [candVac, setCandVac] = useState("");
  const [candLic, setCandLic] = useState("B, C, CE");

  const load = useCallback(async () => {
    const [rRes, tRes] = await Promise.all([
      apiFetch<any>("/api/v1/hr/recruitment"),
      apiFetch<any>("/api/v1/hr/trainings"),
    ]);
    setRec(rRes);
    setTrainings(tRes.trainings || []);
    if (!candVac && rRes.vacancies?.length) setCandVac(rRes.vacancies[0].title);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/hr/candidates", {
      method: "POST",
      body: JSON.stringify({
        vacancy_title: candVac,
        full_name: candName,
        phone: candPhone,
        license_categories: candLic,
      }),
    });
    setCandName("");
    setCandPhone("+994 ");
    await load();
    onNotify("Yeni namizəd işə qəbul qıfına əlavə edildi.");
  };

  const handleHire = async (cand: any) => {
    try {
      const res = await apiFetch<any>(`/api/v1/hr/candidates/${cand.id}/hire`, { method: "POST" });
      await load();
      onNotify(`${res.full_name} işə qəbul edildi və Əməkdaş bazasına (${res.employee_code}) əlavə olundu!`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-5">
      {!isTableOnly && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(rec.vacancies || []).map((v: any) => (
              <div key={v.id} className="uyol-card p-4 space-y-1.5">
                <div className="flex justify-between items-start">
                  <div className="text-[14px] font-bold text-[#1E1E1E]">{v.title}</div>
                  <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-semibold">
                    {v.open_positions} açıq yer
                  </span>
                </div>
                <div className="text-[11.5px] text-[#3A3A3A]">{v.department} · <b>{v.salary_range}</b></div>
                <div className="text-[11.5px] text-[#3A3A3A]">{v.requirements}</div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddCandidate} className="uyol-card p-3.5 grid grid-cols-1 sm:grid-cols-5 gap-2 text-[12px]">
            <input value={candName} onChange={(e) => setCandName(e.target.value)} placeholder="Namizəd Ad Soyad" className="uyol-input px-2.5 py-2" required />
            <input value={candPhone} onChange={(e) => setCandPhone(e.target.value)} placeholder="Telefon" className="uyol-input px-2.5 py-2" required />
            <input value={candVac} onChange={(e) => setCandVac(e.target.value)} placeholder="Vakansiya" className="uyol-input px-2.5 py-2" />
            <input value={candLic} onChange={(e) => setCandLic(e.target.value)} placeholder="Vəsiqə (CE / ADR)" className="uyol-input px-2.5 py-2" />
            <button type="submit" className="uyol-btn-primary py-2 inline-flex items-center justify-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Namizəd Əlavə Et
            </button>
          </form>

          {isOpsOnly && (
            <SplitTableRedirectCard
              title="Namizədlər & SƏTƏM Təlimləri Cədvəlləri"
              count={(rec.candidates || []).length + trainings.length}
              tableId="hr_candidates"
              description="Namizədləri bir kliklə işə qəbul etmək və SƏTƏM sertifikat cədvəlinə baxmaq üçün «Cədvəllər hissəsi»-nə keçin."
            />
          )}
        </>
      )}

      {!isOpsOnly && (!isTableOnly || !tableKind || tableKind === "candidates") && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-[#E6E6E6] flex items-center justify-between gap-2">
          <span className="font-semibold text-[13.5px]">Namizədlər — Bir Kliklə İşə Qəbul</span>
          <SchemaManageButton schema={candSchema} tableTitle="HR Namizədlər" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-2.5">Namizəd</th>
              <th className="px-3.5 py-2.5">Vakansiya</th>
              <th className="px-3.5 py-2.5">Təcrübə / Kateqoriya</th>
              <th className="px-3.5 py-2.5">Mərhələ</th>
              <SchemaThCells schema={candSchema} className="px-3.5 py-2.5" />
              <th className="px-3.5 py-2.5 text-right">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {(rec.candidates || []).map((c: any) => (
              <tr key={c.id}>
                <td className="px-3.5 py-2.5">
                  <div className="font-semibold">{c.full_name}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{c.phone}</div>
                </td>
                <td className="px-3.5 py-2.5">{c.vacancy_title}</td>
                <td className="px-3.5 py-2.5">{c.experience_years} il · {c.license_categories || "Ofis"}</td>
                <td className="px-3.5 py-2.5 uppercase text-[11px] font-semibold">{c.stage}</td>
                <SchemaTdCells schema={candSchema} rowId={c.id} className="px-3.5 py-2.5" />
                <td className="px-3.5 py-2.5 text-right">
                  {c.hired_employee_id ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-semibold">İşə Qəbul Edilib ✓</span>
                  ) : (
                    <button onClick={() => handleHire(c)} className="uyol-btn-primary px-3 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                      <UserCheck className="w-3.5 h-3.5" /> İşə Qəbul Et → Əməkdaş
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {!isOpsOnly && (!isTableOnly || tableKind === "trainings") && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-[#E6E6E6] flex items-center justify-between gap-2">
          <span className="font-semibold text-[13.5px] flex items-center gap-1.5">
            <Award className="w-4 h-4" /> SƏTƏM (HSE), ADR və Eco-Driving Təlim Sertifikatları ({trainings.length})
          </span>
          <SchemaManageButton schema={trainSchema} tableTitle="HR SƏTƏM Təlimləri" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#F2F2F7]">
            <tr>
              <th className="px-3.5 py-2">Əməkdaş</th>
              <th className="px-3.5 py-2">Təlim Növü &amp; Adı</th>
              <th className="px-3.5 py-2">Tarix / Etibarlıdır</th>
              <th className="px-3.5 py-2 text-right">Bal</th>
              <SchemaThCells schema={trainSchema} className="px-3.5 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {trainings.map((t) => (
              <tr key={t.id}>
                <td className="px-3.5 py-2 font-semibold">{t.employee_name}</td>
                <td className="px-3.5 py-2"><b>{t.training_type}</b> — {t.title}</td>
                <td className="px-3.5 py-2 font-mono text-[11px]">{t.completed_date} → {t.valid_until || "Müddətsiz"}</td>
                <td className="px-3.5 py-2 text-right font-bold text-emerald-700">{t.score_pct}%</td>
                <SchemaTdCells schema={trainSchema} rowId={t.id} className="px-3.5 py-2" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

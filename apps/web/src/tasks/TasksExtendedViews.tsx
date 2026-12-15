"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  FileJson,
  FileSpreadsheet,
  FileText,
  Mail,
  Phone,
  Plus,
  Printer,
  Settings2,
  Shield,
  Sliders,
  Trash2,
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
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";

const AZ_MONTHS = [
  "Yanvar", "Fevral", "Mart", "Aprel", "May", "İyun",
  "İyul", "Avqust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr",
];
const AZ_DAYS = ["B.e", "Ç.a", "Ç.", "C.a", "C.", "Ş.", "B."];

const PRIORITY_COLORS: Record<string, { bg: string; fg: string; label: string }> = {
  urgent: { bg: "#9B1C1C", fg: "#FFFFFF", label: "Təcili" },
  high: { bg: "#FDE8E8", fg: "#9B1C1C", label: "Yüksək" },
  medium: { bg: "#DDF32C", fg: "#1E1E1E", label: "Orta" },
  low: { bg: "#E6E6E6", fg: "#333333", label: "Aşağı" },
};

/* ============================================================================
   1. TƏQVİM (Interactive Monthly Calendar + Quick Create + .ics Export)
   ============================================================================ */
export function TasksCalendarView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(12);
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [members, setMembers] = useState<any[]>([]);
  const [calData, setCalData] = useState<{ events: any[]; overdue: any[]; upcoming: any[] }>({
    events: [],
    overdue: [],
    upcoming: [],
  });

  // Quick Add Task on clicked calendar date
  const [quickDate, setQuickDate] = useState<string | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickPriority, setQuickPriority] = useState("medium");
  const [quickAssignee, setQuickAssignee] = useState("Orxan Əliyev");

  const load = async () => {
    const q = new URLSearchParams({ year: String(year), month: String(month) });
    if (assigneeFilter) q.set("assignee", assigneeFilter);
    const [cd, mb] = await Promise.all([
      apiFetch<any>(`/api/v1/tasks/calendar?${q.toString()}`),
      apiFetch<any[]>("/api/v1/tasks/members"),
    ]);
    setCalData(cd);
    setMembers(mb);
  };

  useEffect(() => {
    load();
  }, [year, month, assigneeFilter]);

  const prevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else setMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else setMonth((m) => m + 1);
  };

  // Build calendar day cells (Monday-first grid)
  const firstDayJs = new Date(year, month - 1, 1).getDay(); // 0=Sun..6=Sat
  const offset = firstDayJs === 0 ? 6 : firstDayJs - 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const eventsByDay: Record<string, any[]> = {};
  (calData.events || []).forEach((ev) => {
    const k = (ev.due_date || "").slice(0, 10);
    if (!eventsByDay[k]) eventsByDay[k] = [];
    eventsByDay[k].push(ev);
  });

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickDate || !quickTitle.trim()) return;
    await apiFetch("/api/v1/tasks/items", {
      method: "POST",
      body: JSON.stringify({
        title: quickTitle.trim(),
        due_date: quickDate,
        priority: quickPriority,
        assignee_name: quickAssignee,
        status: "todo",
      }),
    });
    setQuickDate(null);
    setQuickTitle("");
    onNotify(`${quickDate} tarixinə yeni tapşırıq əlavə edildi.`);
    load();
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={prevMonth} className="uyol-btn-secondary p-2 cursor-pointer">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="min-w-[170px] text-center text-[16px] font-semibold text-[#1E1E1E]">
            {AZ_MONTHS[month - 1]} {year}
          </div>
          <button onClick={nextMonth} className="uyol-btn-secondary p-2 cursor-pointer">
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setYear(2026);
              setMonth(12);
            }}
            className="uyol-btn-secondary px-3 py-1.5 text-[12px] cursor-pointer ml-1"
          >
            Bu gün
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="uyol-input px-3 py-2 text-[12px]"
          >
            <option value="">Bütün əməkdaşlar</option>
            {members.map((m) => (
              <option key={m.id} value={m.full_name}>
                {m.full_name} ({m.department})
              </option>
            ))}
          </select>
          <button
            onClick={() => downloadApiFile("/api/v1/tasks/calendar/export.ics")}
            className="uyol-btn-dark px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#DDF32C]" /> Google / Outlook (.ics)
          </button>
        </div>
      </div>

      {/* Split Grid: Monthly Calendar + Overdue/Upcoming Agenda */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-9 uyol-card p-4">
          <div className="grid grid-cols-7 gap-1.5 mb-2">
            {AZ_DAYS.map((d) => (
              <div key={d} className="text-center text-[11.5px] font-semibold text-[#3A3A3A] py-1">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((day, idx) => {
              if (!day) return <div key={idx} className="min-h-[105px] rounded-[10px] bg-[#F2F2F7]/50" />;
              const dateKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const dayEvents = eventsByDay[dateKey] || [];
              const isToday = dateKey === "2026-12-15";
              return (
                <div
                  key={dateKey}
                  className={`min-h-[105px] rounded-[10px] p-2 border flex flex-col gap-1 transition-colors ${
                    isToday ? "bg-[#DDF32C]/15 border-[#1E1E1E]" : "bg-[#FCFCFC] border-[#E6E6E6]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[12px] font-semibold px-1.5 py-0.5 rounded ${
                        isToday ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#333333]"
                      }`}
                    >
                      {day}
                    </span>
                    <button
                      onClick={() => {
                        setQuickDate(dateKey);
                        setQuickAssignee(members[0]?.full_name || "Orxan Əliyev");
                      }}
                      className="p-0.5 rounded hover:bg-[#E6E6E6] text-[#666666] cursor-pointer"
                      title="Bu tarixə tapşırıq əlavə et"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1 overflow-y-auto max-h-[82px]">
                    {dayEvents.map((ev) => {
                      const pr = PRIORITY_COLORS[ev.priority] || PRIORITY_COLORS.medium;
                      return (
                        <div
                          key={ev.id}
                          className={`px-1.5 py-1 rounded-[6px] text-[10px] leading-tight truncate font-medium ${
                            ev.status === "done" ? "line-through opacity-55" : ""
                          }`}
                          style={{ backgroundColor: pr.bg, color: pr.fg }}
                          title={`${ev.task_code}: ${ev.title} (${ev.assignee_name})`}
                        >
                          {ev.task_code} · {ev.title}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Agenda Sidebar */}
        <div className="xl:col-span-3 space-y-4">
          <div className="uyol-card p-4 space-y-2.5">
            <h4 className="text-[13.5px] font-semibold text-red-600 inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" /> Gecikən Tapşırıqlar ({calData.overdue.length})
            </h4>
            {calData.overdue.length === 0 ? (
              <div className="text-[12px] text-[#666666]">Gecikən tapşırıq yoxdur.</div>
            ) : (
              calData.overdue.map((t) => (
                <div key={t.id} className="p-2.5 rounded-[8px] bg-red-50 border border-red-200 text-[11.5px] space-y-0.5">
                  <div className="font-semibold text-red-900">{t.task_code} · {t.due_date}</div>
                  <div className="text-red-950">{t.title}</div>
                  <div className="text-[10.5px] text-red-700">{t.assignee_name}</div>
                </div>
              ))
            )}
          </div>

          <div className="uyol-card p-4 space-y-2.5">
            <h4 className="text-[13.5px] font-semibold text-[#1E1E1E] inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4" /> Yaxınlaşan Deadline-lar ({calData.upcoming.length})
            </h4>
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {calData.upcoming.map((t) => (
                <div key={t.id} className="p-2.5 rounded-[8px] bg-[#F2F2F7] text-[11.5px] space-y-0.5">
                  <div className="flex justify-between font-semibold text-[#1E1E1E]">
                    <span>{t.task_code}</span>
                    <span>{t.due_date}</span>
                  </div>
                  <div className="text-[#333333]">{t.title}</div>
                  <div className="text-[10.5px] text-[#666666]">{t.assignee_name}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Add Task Modal */}
      {quickDate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleQuickCreate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold inline-flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-[#DDF32C]" /> Yeni Tapşırıq: {quickDate}
              </h4>
              <button type="button" onClick={() => setQuickDate(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <input value={quickTitle} onChange={(e) => setQuickTitle(e.target.value)} placeholder="Tapşırıq başlığı" className="uyol-input w-full px-3 py-2" required autoFocus />
              <div className="grid grid-cols-2 gap-2.5">
                <select value={quickPriority} onChange={(e) => setQuickPriority(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="urgent">Təcili</option><option value="high">Yüksək</option><option value="medium">Orta</option><option value="low">Aşağı</option>
                </select>
                <select value={quickAssignee} onChange={(e) => setQuickAssignee(e.target.value)} className="uyol-input px-3 py-2">
                  {members.map((m) => <option key={m.id} value={m.full_name}>{m.full_name}</option>)}
                </select>
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Təqvimə əlavə edin
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   2. HESABATLAR (Team Performance, Category Reports & Excel/CSV/JSON Export)
   ============================================================================ */
export function TasksReportsView() {
  const repSchema = useDynamicColumns("tasks", "tasks_reports");
  const [rep, setRep] = useState<any>(null);

  useEffect(() => {
    apiFetch("/api/v1/tasks/reports").then(setRep);
  }, []);

  if (!rep) return <div className="uyol-card p-10 text-center text-[13px]">Hesabatlar hazırlanır...</div>;
  const sm = rep.summary;

  return (
    <div className="space-y-5">
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#DDF32C]">
            <BarChart3 className="w-4 h-4" /> TAPŞIRIQLAR SERVİSİ HESABATLARI (:8002)
          </div>
          <h3 className="text-[20px] font-semibold text-white mt-0.5">Komanda Performansı, İcra Faizi və Gecikmə Hesabatları</h3>
          <p className="text-[12px] text-[#B8B8B8] mt-1">
            Əməkdaşların iş yükü, vaxtında tamamlanma göstəriciləri və 4 vərəqli Excel hesabat ixracı.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => downloadApiFile("/api/v1/tasks/reports/export?format=xlsx")} className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
            <FileSpreadsheet className="w-4 h-4" /> Excel (.xlsx — 4 vərəq)
          </button>
          <button onClick={() => downloadApiFile("/api/v1/tasks/reports/export?format=csv")} className="px-3.5 py-2 rounded-[10px] border border-white/20 text-white text-[12px] inline-flex items-center gap-1 hover:bg-white/10 cursor-pointer">
            <FileText className="w-3.5 h-3.5" /> CSV
          </button>
          <button onClick={() => downloadApiFile("/api/v1/tasks/reports/export?format=json")} className="px-3.5 py-2 rounded-[10px] border border-white/20 text-white text-[12px] inline-flex items-center gap-1 hover:bg-white/10 cursor-pointer">
            <FileJson className="w-3.5 h-3.5" /> JSON
          </button>
          <button onClick={() => window.print()} className="px-3.5 py-2 rounded-[10px] border border-white/20 text-white text-[12px] inline-flex items-center gap-1 hover:bg-white/10 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Çap / PDF
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="uyol-card p-3.5"><div className="text-[11px] text-[#3A3A3A]">Ümumi Tapşırıq</div><div className="text-[22px] font-semibold mt-0.5">{sm.total_tasks}</div></div>
        <div className="uyol-card p-3.5 border-l-4 border-l-[#DDF32C]"><div className="text-[11px] text-[#3A3A3A]">Tamamlanma %</div><div className="text-[22px] font-semibold mt-0.5">{sm.completion_rate_pct}%</div></div>
        <div className="uyol-card p-3.5"><div className="text-[11px] text-[#3A3A3A]">Vaxtında İcra</div><div className="text-[22px] font-semibold text-[#14532D] mt-0.5">{sm.on_time_rate_pct}%</div></div>
        <div className="uyol-card p-3.5"><div className="text-[11px] text-[#3A3A3A]">Gecikən</div><div className="text-[22px] font-semibold text-red-600 mt-0.5">{sm.overdue_tasks}</div></div>
        <div className="uyol-card p-3.5"><div className="text-[11px] text-[#3A3A3A]">Aktiv Əməkdaş</div><div className="text-[22px] font-semibold mt-0.5">{sm.active_members}</div></div>
        <div className="uyol-card p-3.5"><div className="text-[11px] text-[#3A3A3A]">Lojistika Əlaqəli</div><div className="text-[22px] font-semibold mt-0.5">{sm.linked_logistics_tasks}</div></div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="uyol-card p-5">
          <h4 className="text-[14.5px] font-semibold text-[#1E1E1E] mb-4">Əməkdaşlar Üzrə İş Yükü və Tamamlanma</h4>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rep.by_member}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                <XAxis dataKey="full_name" tick={{ fontSize: 10.5, fill: "#3A3A3A" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#3A3A3A" }} />
                <Tooltip />
                <Bar dataKey="total" name="Cəmi tapşırıq" fill="#1E1E1E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="done" name="Tamamlanan" fill="#DDF32C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="uyol-card p-5">
          <h4 className="text-[14.5px] font-semibold text-[#1E1E1E] mb-4">Kateqoriyalar Üzrə Tapşırıq Bölgüsü</h4>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rep.by_category}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                <XAxis dataKey="category" tick={{ fontSize: 10, fill: "#3A3A3A" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#3A3A3A" }} />
                <Tooltip />
                <Bar dataKey="total" name="Cəmi" fill="#1E1E1E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="done" name="Tamamlanan" fill="#DDF32C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Employee Performance Table */}
      <div className="uyol-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E6E6E6] flex items-center justify-between gap-2">
          <span className="font-semibold text-[14px]">Əməkdaş Performans Cədvəli</span>
          <SchemaManageButton schema={repSchema} tableTitle="Tapşırıqlar Performans Cədvəli" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-[#F2F2F7] border-b border-[#E6E6E6] text-[11px] text-[#3A3A3A]">
                <th className="px-4 py-2.5">Əməkdaş</th>
                <th className="px-4 py-2.5">Şöbə</th>
                <th className="px-4 py-2.5">Rol</th>
                <th className="px-4 py-2.5">Cəmi</th>
                <th className="px-4 py-2.5">İcradadır</th>
                <th className="px-4 py-2.5">Tamamlanıb</th>
                <th className="px-4 py-2.5">Gecikən</th>
                <th className="px-4 py-2.5">Tamamlanma %</th>
                <SchemaThCells schema={repSchema} className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rep.by_member.map((m: any) => (
                <tr key={m.full_name} className="border-b border-[#E6E6E6] last:border-0">
                  <td className="px-4 py-2.5 font-semibold text-[#1E1E1E]">{m.full_name}</td>
                  <td className="px-4 py-2.5">{m.department}</td>
                  <td className="px-4 py-2.5 uppercase text-[11px]">{m.role_code}</td>
                  <td className="px-4 py-2.5 font-semibold">{m.total}</td>
                  <td className="px-4 py-2.5">{m.in_progress}</td>
                  <td className="px-4 py-2.5 text-[#14532D] font-semibold">{m.done}</td>
                  <td className="px-4 py-2.5 text-red-600 font-semibold">{m.overdue}</td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-semibold">
                      {m.completion_pct}%
                    </span>
                  </td>
                  <SchemaTdCells schema={repSchema} rowId={m.full_name} className="px-4 py-2.5" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   3. PARAMETRLƏR (Əməkdaş Hesabları, Rol İcazə Matrisi & İş Sahəsi Alətləri)
   ============================================================================ */
export function TasksSettingsView({ onNotify }: { onNotify: (msg: string) => void }) {
  const membersSchema = useDynamicColumns("tasks", "tasks_members");
  const rolesSchema = useDynamicColumns("tasks", "tasks_roles");
  const [subTab, setSubTab] = useState<"members" | "roles" | "tools">("members");
  const [members, setMembers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [wsSettings, setWsSettings] = useState<any>(null);

  // Member Create/Edit Modal
  const [memberModal, setMemberModal] = useState<"create" | "edit" | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [mForm, setMForm] = useState({ full_name: "", email: "", phone: "", department: "Əməliyyat", role_code: "dispatcher", is_active: true });

  // New Role Form
  const [newRoleCode, setNewRoleCode] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");

  // New Category & Kanban Column
  const [newCategory, setNewCategory] = useState("");
  const [newColLabel, setNewColLabel] = useState("");

  const load = async () => {
    const [mb, rl, st] = await Promise.all([
      apiFetch<any[]>("/api/v1/tasks/members"),
      apiFetch<any[]>("/api/v1/tasks/roles"),
      apiFetch<any>("/api/v1/tasks/settings"),
    ]);
    setMembers(mb);
    setRoles(rl);
    setWsSettings(st);
  };

  useEffect(() => {
    load();
  }, []);

  const roleNameMap = Object.fromEntries(roles.map((r) => [r.role_code, r.role_name]));

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (memberModal === "create") {
        await apiFetch("/api/v1/tasks/members", { method: "POST", body: JSON.stringify(mForm) });
        onNotify(`${mForm.full_name} hesabı yaradıldı.`);
      } else if (editingMemberId) {
        await apiFetch(`/api/v1/tasks/members/${editingMemberId}`, { method: "PATCH", body: JSON.stringify(mForm) });
        onNotify(`${mForm.full_name} məlumatları yeniləndi.`);
      }
      setMemberModal(null);
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const toggleRolePerm = async (role: any, permKey: string) => {
    await apiFetch(`/api/v1/tasks/roles/${role.id}`, {
      method: "PATCH",
      body: JSON.stringify({ [permKey]: !role[permKey] }),
    });
    onNotify(`«${role.role_name}» rol icazəsi yeniləndi.`);
    load();
  };

  const saveTools = async (patch: any, msg = "İş sahəsi parametrləri yadda saxlanıldı.") => {
    const updated = await apiFetch("/api/v1/tasks/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    setWsSettings(updated);
    onNotify(msg);
  };

  return (
    <div className="space-y-4">
      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "members", label: `Əməkdaş Hesabları (${members.length})`, icon: Users },
            { id: "roles", label: `Rollar və İcazələr (${roles.length})`, icon: Shield },
            { id: "tools", label: "İş Sahəsi Alətləri (Kanban / SLA)", icon: Sliders },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as any)}
                className={`px-4 py-2 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer ${
                  subTab === t.id ? "uyol-chip-active" : "uyol-chip"
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {subTab === "members" && (
          <div className="flex gap-2">
            <button onClick={() => downloadApiFile("/api/v1/tasks/members/export")} className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel İxrac
            </button>
            <SchemaManageButton schema={membersSchema} tableTitle="Əməkdaş Hesabları" />
            <button
              onClick={() => {
                setMForm({ full_name: "", email: "", phone: "", department: "Əməliyyat", role_code: "dispatcher", is_active: true });
                setEditingMemberId(null);
                setMemberModal("create");
              }}
              className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" /> Yeni əməkdaş hesabı
            </button>
          </div>
        )}
      </div>

      {/* TAB A: Employee Accounts CRUD */}
      {subTab === "members" && (
        <div className="uyol-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="bg-[#F2F2F7] border-b border-[#E6E6E6] text-[11px] text-[#3A3A3A]">
                  <th className="px-4 py-2.5">Əməkdaş</th>
                  <th className="px-4 py-2.5">E-poçt &amp; Mobil</th>
                  <th className="px-4 py-2.5">Şöbə</th>
                  <th className="px-4 py-2.5">Rol</th>
                  <th className="px-4 py-2.5">Status</th>
                  <SchemaThCells schema={membersSchema} className="px-4 py-2.5" />
                  <th className="px-4 py-2.5">Əməliyyat</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-b border-[#E6E6E6] last:border-0 hover:bg-[#F7F7FA]">
                    <td className="px-4 py-3 font-semibold text-[#1E1E1E]">{m.full_name}</td>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1 text-[12px]"><Mail className="w-3 h-3 text-[#666666]" /> {m.email}</div>
                      {m.phone && <div className="text-[11px] text-[#666666] flex items-center gap-1"><Phone className="w-3 h-3" /> {m.phone}</div>}
                    </td>
                    <td className="px-4 py-3">{m.department}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${m.role_code === "owner" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#1E1E1E]"}`}>
                        {roleNameMap[m.role_code] || m.role_code}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/v1/tasks/members/${m.id}`, { method: "PATCH", body: JSON.stringify({ is_active: !m.is_active }) });
                          load();
                        }}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer ${
                          m.is_active ? "bg-[#E6F6EC] text-[#14532D]" : "bg-[#E6E6E6] text-[#666666]"
                        }`}
                      >
                        {m.is_active ? "Aktiv" : "Deaktiv"}
                      </button>
                    </td>
                    <SchemaTdCells schema={membersSchema} rowId={m.id} className="px-4 py-3" />
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setMForm({
                              full_name: m.full_name,
                              email: m.email,
                              phone: m.phone || "",
                              department: m.department || "Əməliyyat",
                              role_code: m.role_code,
                              is_active: m.is_active,
                            });
                            setEditingMemberId(m.id);
                            setMemberModal("edit");
                          }}
                          className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" /> Redaktə
                        </button>
                        {m.role_code !== "owner" && (
                          <button
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/v1/tasks/members/${m.id}`, { method: "DELETE" });
                                onNotify(`${m.full_name} hesabı silindi.`);
                                load();
                              } catch (err: any) {
                                onNotify(err.message);
                              }
                            }}
                            className="p-1.5 rounded hover:bg-red-50 text-red-600 cursor-pointer"
                            title="Hesabı sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB B: Roles & Permissions Matrix */}
      {subTab === "roles" && (
        <div className="space-y-4">
          <div className="uyol-card overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#1E1E1E]">Rol İcazə Matrisi ({roles.length})</span>
              <SchemaManageButton schema={rolesSchema} tableTitle="Tapşırıq Rolları" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="bg-[#F2F2F7] border-b border-[#E6E6E6] text-[11px] text-[#3A3A3A]">
                    <th className="px-4 py-2.5">Rol</th>
                    <th className="px-3 py-2.5 text-center">Yaratma</th>
                    <th className="px-3 py-2.5 text-center">Hamısını Redaktə</th>
                    <th className="px-3 py-2.5 text-center">Silmə</th>
                    <th className="px-3 py-2.5 text-center">Hesabat İxracı</th>
                    <th className="px-3 py-2.5 text-center">Parametrlər</th>
                    <SchemaThCells schema={rolesSchema} className="px-3 py-2.5" />
                    <th className="px-3 py-2.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {roles.map((r) => (
                    <tr key={r.id} className="border-b border-[#E6E6E6] last:border-0">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#1E1E1E]">{r.role_name}</div>
                        <div className="text-[11px] text-[#666666]">{r.description}</div>
                      </td>
                      {["can_create_tasks", "can_edit_all_tasks", "can_delete_tasks", "can_export_reports", "can_manage_settings"].map((pk) => (
                        <td key={pk} className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(r[pk])}
                            onChange={() => toggleRolePerm(r, pk)}
                            className="w-4 h-4 accent-[#1E1E1E] cursor-pointer"
                          />
                        </td>
                      ))}
                      <SchemaTdCells schema={rolesSchema} rowId={r.id} className="px-3 py-3" />
                      <td className="px-3 py-3 text-right">
                        {!r.is_system && (
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/v1/tasks/roles/${r.id}`, { method: "DELETE" });
                              onNotify("Xüsusi rol silindi.");
                              load();
                            }}
                            className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newRoleCode.trim() || !newRoleName.trim()) return;
              await apiFetch("/api/v1/tasks/roles", {
                method: "POST",
                body: JSON.stringify({ role_code: newRoleCode, role_name: newRoleName, description: newRoleDesc }),
              });
              setNewRoleCode("");
              setNewRoleName("");
              setNewRoleDesc("");
              onNotify("Yeni xüsusi rol əlavə edildi.");
              load();
            }}
            className="uyol-card p-4 flex flex-wrap gap-2.5 items-center"
          >
            <input value={newRoleCode} onChange={(e) => setNewRoleCode(e.target.value)} placeholder="Rol kodu (məs: auditor)" className="uyol-input px-3 py-2 text-[12px] w-44" required />
            <input value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder="Rol adı (məs: Keyfiyyət Auditoru)" className="uyol-input px-3 py-2 text-[12px] w-56" required />
            <input value={newRoleDesc} onChange={(e) => setNewRoleDesc(e.target.value)} placeholder="Qısa təsvir..." className="uyol-input px-3 py-2 text-[12px] flex-1 min-w-[180px]" />
            <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12px] cursor-pointer">+ Rol yaradın</button>
          </form>
        </div>
      )}

      {/* TAB C: Workspace Tools (Kanban Columns + WIP, Categories, SLA Reminders) */}
      {subTab === "tools" && wsSettings && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* Kanban Columns & WIP Limits */}
          <div className="uyol-card p-5 space-y-3.5">
            <h4 className="text-[15px] font-semibold text-[#1E1E1E]">Kanban Sütunları və WIP Limitləri</h4>
            <p className="text-[11.5px] text-[#3A3A3A]">
              Hər sütunun adını və maksimum eyni vaxtda icra ediləcək tapşırıq limitini (WIP) tənzimləyin (0 = limitsiz).
            </p>
            <div className="space-y-2">
              {(wsSettings.kanban_columns || []).map((col: any, idx: number) => (
                <div key={col.key} className="flex items-center gap-2 p-2.5 rounded-[10px] bg-[#F2F2F7]">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: col.accent }} />
                  <input
                    value={col.label}
                    onChange={(e) => {
                      const next = [...wsSettings.kanban_columns];
                      next[idx] = { ...col, label: e.target.value };
                      setWsSettings({ ...wsSettings, kanban_columns: next });
                    }}
                    className="uyol-input flex-1 px-2.5 py-1.5 text-[12px] bg-white border border-[#E6E6E6]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={col.wip_limit ?? 0}
                    onChange={(e) => {
                      const next = [...wsSettings.kanban_columns];
                      next[idx] = { ...col, wip_limit: Number(e.target.value) };
                      setWsSettings({ ...wsSettings, kanban_columns: next });
                    }}
                    className="w-20 px-2 py-1.5 text-[12px] rounded-[8px] bg-white border border-[#E6E6E6]"
                    title="WIP Limiti"
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input value={newColLabel} onChange={(e) => setNewColLabel(e.target.value)} placeholder="Yeni Kanban sütun adı..." className="uyol-input flex-1 px-3 py-2 text-[12px]" />
              <button
                type="button"
                onClick={() => {
                  if (!newColLabel.trim()) return;
                  const key = newColLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_") || `col_${Date.now()}`;
                  const next = [...wsSettings.kanban_columns, { key, label: newColLabel.trim(), accent: "#333333", wip_limit: 0 }];
                  setNewColLabel("");
                  saveTools({ kanban_columns: next }, "Yeni Kanban sütunu əlavə edildi.");
                }}
                className="uyol-btn-secondary px-3 py-2 text-[12px] cursor-pointer"
              >
                + Sütun
              </button>
            </div>
            <button onClick={() => saveTools({ kanban_columns: wsSettings.kanban_columns })} className="uyol-btn-primary w-full py-2 text-[12.5px] cursor-pointer">
              Kanban sütunlarını yadda saxlayın
            </button>
          </div>

          {/* Categories + SLA / Automation Rules */}
          <div className="space-y-4">
            <div className="uyol-card p-5 space-y-3">
              <h4 className="text-[15px] font-semibold text-[#1E1E1E]">Tapşırıq Kateqoriyaları</h4>
              <div className="flex flex-wrap gap-1.5">
                {(wsSettings.categories || []).map((cat: string) => (
                  <span key={cat} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F2F2F7] text-[12px]">
                    {cat}
                    <button
                      onClick={() => saveTools({ categories: wsSettings.categories.filter((c: string) => c !== cat) }, `«${cat}» kateqoriyası silindi.`)}
                      className="text-[#666666] hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="Yeni kateqoriya..." className="uyol-input flex-1 px-3 py-2 text-[12px]" />
                <button
                  onClick={() => {
                    if (!newCategory.trim()) return;
                    const next = [...(wsSettings.categories || []), newCategory.trim()];
                    setNewCategory("");
                    saveTools({ categories: next }, "Yeni kateqoriya əlavə edildi.");
                  }}
                  className="uyol-btn-primary px-4 py-2 text-[12px] cursor-pointer"
                >
                  Əlavə et
                </button>
              </div>
            </div>

            <div className="uyol-card p-5 space-y-3 text-[12.5px]">
              <h4 className="text-[15px] font-semibold text-[#1E1E1E] inline-flex items-center gap-1.5">
                <Settings2 className="w-4 h-4" /> SLA, Xatırlatma və Avtomatlaşdırma Alətləri
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Standart Prioritet</label>
                  <select
                    value={wsSettings.default_priority || "medium"}
                    onChange={(e) => setWsSettings({ ...wsSettings, default_priority: e.target.value })}
                    className="uyol-input w-full px-2.5 py-2"
                  >
                    <option value="urgent">Təcili</option><option value="high">Yüksək</option><option value="medium">Orta</option><option value="low">Aşağı</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Xatırlatma (saat əvvəl)</label>
                  <input
                    type="number"
                    value={wsSettings.overdue_reminder_hours ?? 24}
                    onChange={(e) => setWsSettings({ ...wsSettings, overdue_reminder_hours: Number(e.target.value) })}
                    className="uyol-input w-full px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Avto-arxiv (gün)</label>
                  <input
                    type="number"
                    value={wsSettings.auto_archive_done_days ?? 30}
                    onChange={(e) => setWsSettings({ ...wsSettings, auto_archive_done_days: Number(e.target.value) })}
                    className="uyol-input w-full px-2.5 py-2"
                  />
                </div>
              </div>
              <button
                onClick={() =>
                  saveTools({
                    default_priority: wsSettings.default_priority,
                    overdue_reminder_hours: wsSettings.overdue_reminder_hours,
                    auto_archive_done_days: wsSettings.auto_archive_done_days,
                  })
                }
                className="uyol-btn-dark w-full py-2 text-[12.5px] cursor-pointer"
              >
                SLA və Avtomatlaşdırma qaydalarını yadda saxlayın
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Member Create/Edit Modal */}
      {memberModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveMember} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">
                {memberModal === "create" ? "Yeni Əməkdaş Hesabı Yaradın" : "Əməkdaş Hesabını Redaktə Edin"}
              </h4>
              <button type="button" onClick={() => setMemberModal(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <input value={mForm.full_name} onChange={(e) => setMForm({ ...mForm, full_name: e.target.value })} placeholder="Ad Soyad" className="uyol-input w-full px-3 py-2" required />
              <input type="email" value={mForm.email} onChange={(e) => setMForm({ ...mForm, email: e.target.value })} placeholder="Korporativ e-poçt (ad@uyol.az)" className="uyol-input w-full px-3 py-2" required />
              <input value={mForm.phone} onChange={(e) => setMForm({ ...mForm, phone: e.target.value })} placeholder="Mobil nömrə (+994...)" className="uyol-input w-full px-3 py-2" />
              <div className="grid grid-cols-2 gap-2.5">
                <input value={mForm.department} onChange={(e) => setMForm({ ...mForm, department: e.target.value })} placeholder="Şöbə" className="uyol-input px-3 py-2" />
                <select value={mForm.role_code} onChange={(e) => setMForm({ ...mForm, role_code: e.target.value })} className="uyol-input px-3 py-2">
                  {roles.map((r) => <option key={r.role_code} value={r.role_code}>{r.role_name}</option>)}
                </select>
              </div>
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

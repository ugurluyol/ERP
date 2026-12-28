"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Kanban,
  MessageSquare,
  Package,
  Plus,
  Search,
  Send,
  Sparkles,
  Table2,
  Trash2,
  Truck,
  User,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";
import { usePageSplitMode } from "@/erp/PageOperationsTablesSplit";
import { useCompanyContext } from "@/erp/CompanyContext";

const PRIORITY_STYLES: Record<string, { label: string; bg: string; color: string }> = {
  urgent: { label: "Təcili", bg: "#9B1C1C", color: "#FFFFFF" },
  high: { label: "Yüksək", bg: "#FDE8E8", color: "#9B1C1C" },
  medium: { label: "Orta", bg: "#FFF1D6", color: "#8A4B08" },
  low: { label: "Aşağı", bg: "#EFEFF4", color: "#3A3A3A" },
};

const STATUS_LABELS: Record<string, string> = {
  backlog: "Gözləyir",
  todo: "Ediləcək",
  in_progress: "İcradadır",
  review: "Yoxlanılır",
  done: "Tamamlandı",
};

export function TasksWorkspace({
  onNotify,
  sectionMode,
}: {
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const { companies, activeCompany } = useCompanyContext();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const [viewMode, setViewMode] = useState<"kanban" | "table">(effectiveSection === "table" ? "table" : "kanban");
  const activeViewMode: "kanban" | "table" =
    effectiveSection === "operations" ? "kanban" : effectiveSection === "table" ? "table" : viewMode;
  const [tasks, setTasks] = useState<any[]>([]);
  const [meta, setMeta] = useState<{ kanban_columns: any[]; categories: string[]; templates: any[]; members?: any[] }>({
    kanban_columns: [
      { key: "backlog", label: "Gözləyir", accent: "#E6E6E6" },
      { key: "todo", label: "Ediləcək", accent: "#333333" },
      { key: "in_progress", label: "İcradadır", accent: "#DDF32C" },
      { key: "review", label: "Yoxlanılır", accent: "#F59E0B" },
      { key: "done", label: "Tamamlandı", accent: "#16A34A" },
    ],
    categories: [],
    templates: [],
    members: [],
  });
  const [logRefs, setLogRefs] = useState<{ shipments: any[]; vehicles: any[] }>({ shipments: [], vehicles: [] });

  // Filters
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Drag & Drop state
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  // Create Modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<any>({
    title: "",
    description: "",
    status: "todo",
    priority: "medium",
    category: "Əməliyyat",
    assignee_name: "Orxan Əliyev",
    due_date: new Date().toISOString().slice(0, 10),
    linked_shipment_code: "",
    linked_vehicle_plate: "",
    linked_customer_name: "",
    checklist: [] as { id: string; text: string; done: boolean }[],
  });

  // Detail Drawer
  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const [newChecklistText, setNewChecklistText] = useState("");
  const [newCommentText, setNewCommentText] = useState("");

  const loadAll = async () => {
    const [items, m, refs] = await Promise.all([
      apiFetch<any[]>("/api/v1/tasks/items"),
      apiFetch<any>("/api/v1/tasks/meta"),
      apiFetch<any>("/api/v1/tasks/logistics-refs").catch(() => ({ shipments: [], vehicles: [] })),
    ]);
    setTasks(items);
    setMeta(m);
    setLogRefs(refs);
    if (selectedTask) {
      const fresh = items.find((x) => x.id === selectedTask.id);
      setSelectedTask(fresh || null);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = tasks.filter((t) => {
    if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
    if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        t.task_code.toLowerCase().includes(q) ||
        (t.assignee_name || "").toLowerCase().includes(q) ||
        (t.linked_shipment_code || "").toLowerCase().includes(q) ||
        (t.linked_vehicle_plate || "").toLowerCase().includes(q) ||
        (t.linked_customer_name || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const moveTask = async (taskId: string, targetStatus: string) => {
    // Optimistic UI update
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: targetStatus } : t)));
    await apiFetch(`/api/v1/tasks/items/${taskId}/move`, {
      method: "POST",
      body: JSON.stringify({ status: targetStatus, position: 0 }),
    });
    onNotify(`Tapşırıq «${STATUS_LABELS[targetStatus] || targetStatus}» sütununa köçürüldü.`);
    loadAll();
  };

  const applyTemplate = (tpl: any) => {
    setCreateForm({
      title: tpl.name,
      description: `Lojistika hazır şablonu: ${tpl.name}`,
      status: "todo",
      priority: tpl.priority,
      category: tpl.category,
      assignee_name: "Orxan Əliyev",
      due_date: new Date().toISOString().slice(0, 10),
      linked_shipment_code: "",
      linked_vehicle_plate: "",
      linked_customer_name: "",
      checklist: (tpl.checklist || []).map((text: string, idx: number) => ({
        id: `tpl-${idx}`,
        text,
        done: false,
      })),
    });
    setShowCreate(true);
  };

  const handleToggleChecklist = async (task: any, itemId: string) => {
    const next = (task.checklist || []).map((c: any) => (c.id === itemId ? { ...c, done: !c.done } : c));
    const updated = await apiFetch(`/api/v1/tasks/items/${task.id}`, {
      method: "PATCH",
      body: JSON.stringify({ checklist: next }),
    });
    setSelectedTask(updated);
    loadAll();
  };

  const handleAddChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !newChecklistText.trim()) return;
    const next = [
      ...(selectedTask.checklist || []),
      { id: Math.random().toString(36).slice(2, 9), text: newChecklistText.trim(), done: false },
    ];
    const updated = await apiFetch(`/api/v1/tasks/items/${selectedTask.id}`, {
      method: "PATCH",
      body: JSON.stringify({ checklist: next }),
    });
    setNewChecklistText("");
    setSelectedTask(updated);
    loadAll();
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !newCommentText.trim()) return;
    const updated = await apiFetch(`/api/v1/tasks/items/${selectedTask.id}/comments`, {
      method: "POST",
      body: JSON.stringify({ author_name: "Elşən Məmmədov", body: newCommentText.trim() }),
    });
    setNewCommentText("");
    setSelectedTask(updated);
    loadAll();
  };

  const doneCount = tasks.filter((t) => t.status === "done").length;
  const inProgCount = tasks.filter((t) => t.status === "in_progress").length;
  const overdueCount = tasks.filter((t) => t.is_overdue).length;
  const completionPct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className="space-y-4">
      {companies.length > 0 && (
        <div className="uyol-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] bg-[#1E1E1E] text-white">
          <span className="inline-flex items-center gap-2 font-semibold">
            <Building2 className="w-4 h-4 text-[#DDF32C]" />
            {activeCompany
              ? `Tapşırıqlar Filtri · ${activeCompany.name} (${activeCompany.code})`
              : `Holdinq Tapşırıqları · Bütün Şirkətlər (${companies.length})`}
          </span>
          {activeCompany && (
            <span className="text-[11px] text-[#CFCFD8]">Yeni yaradılan tapşırıqlar avtomatik bu şirkətə bağlanır</span>
          )}
        </div>
      )}
      {/* KPI Header Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#3A3A3A]">Ümumi Tapşırıqlar</div>
          <div className="text-[24px] font-semibold text-[#1E1E1E] mt-0.5">{tasks.length}</div>
        </div>
        <div className="uyol-card p-4 border-l-4 border-l-[#DDF32C]">
          <div className="text-[11px] text-[#3A3A3A]">İcradadır (In Progress)</div>
          <div className="text-[24px] font-semibold text-[#1E1E1E] mt-0.5">{inProgCount}</div>
        </div>
        <div className="uyol-card p-4 border-l-4 border-l-red-600">
          <div className="text-[11px] text-[#3A3A3A]">Vaxtı Keçən (Gecikir)</div>
          <div className="text-[24px] font-semibold text-red-600 mt-0.5">{overdueCount}</div>
        </div>
        <div className="uyol-card p-4 bg-[#1E1E1E] text-[#F2F2F2]">
          <div className="text-[11px] text-[#B8B8B8]">Tamamlanma Faizi</div>
          <div className="text-[24px] font-semibold text-[#DDF32C] mt-0.5">
            {completionPct}% <span className="text-[12px] text-[#B8B8B8]">({doneCount}/{tasks.length})</span>
          </div>
        </div>
      </div>

      {/* Quick Logistics Templates Strip */}
      {meta.templates?.length > 0 && (
        <div className="uyol-card p-3.5 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#1E1E1E] mr-1">
            <Sparkles className="w-3.5 h-3.5" /> Hazır Lojistika Şablonları:
          </span>
          {meta.templates.map((tpl) => (
            <button
              key={tpl.id}
              onClick={() => applyTemplate(tpl)}
              className="px-3 py-1.5 rounded-full bg-[#F2F2F7] hover:bg-[#DDF32C] text-[#1E1E1E] text-[11.5px] font-medium transition-colors cursor-pointer"
            >
              + {tpl.name.split("(")[0].trim()}
            </button>
          ))}
        </div>
      )}

      {/* Toolbar: View Switcher + Search + Filters + CTA */}
      <div className="uyol-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {effectiveSection === "all" && (
            <div className="inline-flex p-1 rounded-[10px] bg-[#F2F2F7] border border-[#E6E6E6]">
              <button
                onClick={() => setViewMode("kanban")}
                className={`px-3 py-1.5 rounded-[8px] text-[12px] inline-flex items-center gap-1.5 cursor-pointer ${
                  activeViewMode === "kanban" ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold" : "text-[#3A3A3A]"
                }`}
              >
                <Kanban className="w-3.5 h-3.5" /> Kanban Lövhəsi
              </button>
              <button
                onClick={() => setViewMode("table")}
                className={`px-3 py-1.5 rounded-[8px] text-[12px] inline-flex items-center gap-1.5 cursor-pointer ${
                  activeViewMode === "table" ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold" : "text-[#3A3A3A]"
                }`}
              >
                <Table2 className="w-3.5 h-3.5" /> Cədvəl &amp; Excel
              </button>
            </div>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-[#3A3A3A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tapşırıq, icraçı, daşıma, TIR..."
              className="uyol-input pl-9 pr-3 py-1.5 text-[12px] w-56"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="uyol-input px-3 py-1.5 text-[12px]"
          >
            <option value="all">Bütün prioritetlər</option>
            <option value="urgent">Təcili</option>
            <option value="high">Yüksək</option>
            <option value="medium">Orta</option>
            <option value="low">Aşağı</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="uyol-input px-3 py-1.5 text-[12px]"
          >
            <option value="all">Bütün kateqoriyalar</option>
            {meta.categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <button
          onClick={() => {
            setCreateForm({
              title: "",
              description: "",
              status: "todo",
              priority: "medium",
              category: "Əməliyyat",
              assignee_name: "Orxan Əliyev",
              due_date: new Date().toISOString().slice(0, 10),
              linked_shipment_code: "",
              linked_vehicle_plate: "",
              linked_customer_name: "",
              checklist: [],
            });
            setShowCreate(true);
          }}
          className="uyol-btn-primary px-4 py-2 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Yeni tapşırıq yaradın
        </button>
      </div>

      {/* ===== VIEW 1: INTERACTIVE DRAG-AND-DROP KANBAN BOARD ===== */}
      {activeViewMode === "kanban" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5 items-start">
          {meta.kanban_columns.map((col, colIdx) => {
            const colTasks = filtered.filter((t) => t.status === col.key);
            const isOver = dragOverCol === col.key;
            return (
              <div
                key={col.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverCol(col.key);
                }}
                onDragLeave={() => setDragOverCol(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const id = e.dataTransfer.getData("text/plain") || dragTaskId;
                  if (id) moveTask(id, col.key);
                  setDragTaskId(null);
                }}
                className={`rounded-[12px] p-3 border transition-colors min-h-[460px] flex flex-col gap-2.5 ${
                  isOver ? "bg-[#DDF32C]/20 border-[#1E1E1E]" : "bg-[#EAEAF0]/70 border-[#E6E6E6]"
                }`}
              >
                {/* Column Header */}
                <div className="flex items-center justify-between px-1 pb-1.5 border-b border-[#D8D8E0]">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.accent }} />
                    <span className="text-[13px] font-semibold text-[#1E1E1E]">{col.label}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="px-2 py-0.5 rounded-full bg-white text-[11px] font-semibold text-[#333333]">
                      {colTasks.length}
                    </span>
                    <button
                      onClick={() => {
                        setCreateForm((p: any) => ({ ...p, status: col.key }));
                        setShowCreate(true);
                      }}
                      className="p-1 rounded hover:bg-white cursor-pointer"
                      title="Bu sütuna tapşırıq əlavə et"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Cards */}
                <div className="space-y-2.5 flex-1">
                  {colTasks.map((t) => {
                    const pr = PRIORITY_STYLES[t.priority] || PRIORITY_STYLES.medium;
                    return (
                      <div
                        key={t.id}
                        draggable
                        onDragStart={(e) => {
                          setDragTaskId(t.id);
                          e.dataTransfer.setData("text/plain", t.id);
                        }}
                        onClick={() => setSelectedTask(t)}
                        className="uyol-card p-3.5 space-y-2.5 cursor-grab active:cursor-grabbing hover:border-[#1E1E1E] transition-all"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10.5px] font-semibold text-[#666666]">{t.task_code}</span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{ backgroundColor: pr.bg, color: pr.color }}
                          >
                            {pr.label}
                          </span>
                        </div>

                        <div className="text-[13px] font-semibold text-[#1E1E1E] leading-snug">{t.title}</div>

                        <div className="flex flex-wrap gap-1">
                          <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[10px] text-[#333333] font-medium">
                            {t.category}
                          </span>
                          {t.linked_shipment_code && (
                            <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-medium inline-flex items-center gap-1">
                              <Package className="w-2.5 h-2.5" /> {t.linked_shipment_code}
                            </span>
                          )}
                          {t.linked_vehicle_plate && (
                            <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[#1E1E1E] text-[10px] font-medium inline-flex items-center gap-1">
                              <Truck className="w-2.5 h-2.5" /> {t.linked_vehicle_plate}
                            </span>
                          )}
                        </div>

                        {/* Checklist mini bar */}
                        {t.checklist_total > 0 && (
                          <div>
                            <div className="flex justify-between text-[10px] text-[#666666] mb-0.5">
                              <span className="inline-flex items-center gap-1">
                                <CheckSquare className="w-3 h-3" /> Alt-addımlar
                              </span>
                              <b>{t.checklist_done}/{t.checklist_total}</b>
                            </div>
                            <div className="h-1.5 bg-[#E6E6E6] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#1E1E1E]"
                                style={{ width: `${Math.round((t.checklist_done / t.checklist_total) * 100)}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {/* Card Footer */}
                        <div className="pt-2 border-t border-[#E6E6E6] flex items-center justify-between text-[10.5px] text-[#3A3A3A]">
                          <span className="inline-flex items-center gap-1 truncate max-w-[115px]">
                            <User className="w-3 h-3 shrink-0" /> {t.assignee_name}
                          </span>
                          <div className="flex items-center gap-2">
                            {t.due_date && (
                              <span className={`inline-flex items-center gap-0.5 ${t.is_overdue ? "text-red-600 font-semibold" : ""}`}>
                                {t.is_overdue && <AlertTriangle className="w-3 h-3" />}
                                {t.due_date.slice(5)}
                              </span>
                            )}
                            {t.comments_count > 0 && (
                              <span className="inline-flex items-center gap-0.5">
                                <MessageSquare className="w-3 h-3" /> {t.comments_count}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Quick Move Buttons */}
                        <div className="flex items-center justify-between pt-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            disabled={colIdx === 0}
                            onClick={() => moveTask(t.id, meta.kanban_columns[colIdx - 1].key)}
                            className="p-1 rounded bg-[#F2F2F7] hover:bg-[#DDF32C] disabled:opacity-25 cursor-pointer"
                            title="Əvvəlki sütuna qaytar"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            disabled={colIdx === meta.kanban_columns.length - 1}
                            onClick={() => moveTask(t.id, meta.kanban_columns[colIdx + 1].key)}
                            className="p-1 rounded bg-[#F2F2F7] hover:bg-[#DDF32C] disabled:opacity-25 cursor-pointer"
                            title="Növbəti sütuna keçir"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ===== VIEW 2: TABLE VIEW (Dynamic Custom Columns + Excel Import/Export!) ===== */}
      {activeViewMode === "table" && (
        <DynamicDataTable
          entityType="tasks_items"
          columnSchemaPrefix="/api/v1/tasks/columns"
          title="Tapşırıqlar Cədvəli"
          subtitle="Sütun əlavə edib-silin, Excel-ə ixrac edin və ya Excel-dən kütləvi tapşırıq yükləyin"
          data={filtered}
          exportPath="/api/v1/tasks/items/export"
          templatePath="/api/v1/tasks/items/template"
          importPath="/api/v1/tasks/items/import"
          customFieldPatchPrefix="/api/v1/tasks/items"
          onRefresh={loadAll}
          onAddClick={() => setShowCreate(true)}
          addButtonLabel="Yeni tapşırıq"
          builtinColumns={[
            { key: "task_code", label: "Kod", render: (r) => <span className="font-semibold">{r.task_code}</span> },
            { key: "title", label: "Tapşırıq", render: (r) => <button onClick={() => setSelectedTask(r)} className="font-medium text-left hover:underline cursor-pointer">{r.title}</button> },
            { key: "status", label: "Kanban Statusu", render: (r) => <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[11px] font-semibold">{STATUS_LABELS[r.status] || r.status}</span> },
            {
              key: "priority",
              label: "Prioritet",
              render: (r) => {
                const pr = PRIORITY_STYLES[r.priority] || PRIORITY_STYLES.medium;
                return <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold" style={{ backgroundColor: pr.bg, color: pr.color }}>{pr.label}</span>;
              },
            },
            { key: "category", label: "Kateqoriya" },
            { key: "assignee_name", label: "İcraçı" },
            { key: "due_date", label: "Deadline", render: (r) => <span className={r.is_overdue ? "text-red-600 font-semibold" : ""}>{r.due_date || "—"}</span> },
            { key: "linked_shipment_code", label: "Daşıma №", render: (r) => r.linked_shipment_code || "—" },
            { key: "linked_vehicle_plate", label: "TIR", render: (r) => r.linked_vehicle_plate || "—" },
            { key: "checklist_progress", label: "Alt-addım" },
          ]}
          renderRowActions={(r) => (
            <button onClick={() => setSelectedTask(r)} className="uyol-btn-secondary px-2.5 py-1 text-[11px] cursor-pointer">
              Açın
            </button>
          )}
        />
      )}

      {/* ===== CREATE TASK MODAL ===== */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/v1/tasks/items", { method: "POST", body: JSON.stringify(createForm) });
              setShowCreate(false);
              onNotify("Yeni tapşırıq yaradıldı.");
              loadAll();
            }}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Yeni Tapşırıq</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-[12.5px]">
              <input value={createForm.title} onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })} placeholder="Tapşırıq başlığı" className="uyol-input w-full px-3 py-2" required />
              <textarea value={createForm.description} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} rows={3} placeholder="Ətraflı təsvir..." className="uyol-input w-full px-3 py-2" />

              <div className="grid grid-cols-3 gap-2.5">
                <select value={createForm.status} onChange={(e) => setCreateForm({ ...createForm, status: e.target.value })} className="uyol-input px-2.5 py-2">
                  {meta.kanban_columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
                <select value={createForm.priority} onChange={(e) => setCreateForm({ ...createForm, priority: e.target.value })} className="uyol-input px-2.5 py-2">
                  <option value="urgent">Təcili</option><option value="high">Yüksək</option><option value="medium">Orta</option><option value="low">Aşağı</option>
                </select>
                <select value={createForm.category} onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })} className="uyol-input px-2.5 py-2">
                  {meta.categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {meta.members && meta.members.length > 0 ? (
                  <select
                    value={createForm.assignee_name}
                    onChange={(e) => setCreateForm({ ...createForm, assignee_name: e.target.value })}
                    className="uyol-input px-3 py-2"
                  >
                    {meta.members.map((m) => (
                      <option key={m.id} value={m.full_name}>
                        {m.full_name} ({m.department})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input value={createForm.assignee_name} onChange={(e) => setCreateForm({ ...createForm, assignee_name: e.target.value })} placeholder="İcraçı (Ad Soyad)" className="uyol-input px-3 py-2" />
                )}
                <input type="date" value={createForm.due_date} onChange={(e) => setCreateForm({ ...createForm, due_date: e.target.value })} className="uyol-input px-3 py-2" />
              </div>

              {/* Optional Logistics Linking */}
              <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] space-y-2">
                <div className="text-[11.5px] font-semibold text-[#1E1E1E]">Lojistika Əlaqələri (İstəyə bağlı)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={createForm.linked_shipment_code}
                    onChange={(e) => {
                      const code = e.target.value;
                      const shp = logRefs.shipments.find((s) => s.shipment_code === code);
                      setCreateForm({
                        ...createForm,
                        linked_shipment_code: code,
                        linked_customer_name: shp ? shp.customer_name : createForm.linked_customer_name,
                        linked_vehicle_plate: shp?.vehicle_plate || createForm.linked_vehicle_plate,
                      });
                    }}
                    className="uyol-input px-2.5 py-2 bg-white border border-[#E6E6E6]"
                  >
                    <option value="">Daşıma seçin...</option>
                    {logRefs.shipments.map((s) => (
                      <option key={s.shipment_code} value={s.shipment_code}>
                        {s.shipment_code} — {s.customer_name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={createForm.linked_vehicle_plate}
                    onChange={(e) => setCreateForm({ ...createForm, linked_vehicle_plate: e.target.value })}
                    className="uyol-input px-2.5 py-2 bg-white border border-[#E6E6E6]"
                  >
                    <option value="">Nəqliyyat vasitəsi (TIR) seçin...</option>
                    {logRefs.vehicles.map((v) => (
                      <option key={v.plate_number} value={v.plate_number}>
                        {v.plate_number} — {v.brand_model}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Tapşırığı yaradın
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===== TASK DETAIL, CHECKLIST & COMMENTS DRAWER ===== */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end">
          <div className="bg-[#FCFCFC] w-full max-w-xl h-full flex flex-col overflow-hidden border-l border-[#E6E6E6]">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div>
                <div className="text-[11px] text-[#DDF32C]">{selectedTask.task_code} · {selectedTask.category}</div>
                <h4 className="text-[15px] font-semibold">{selectedTask.title}</h4>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    await apiFetch(`/api/v1/tasks/items/${selectedTask.id}`, { method: "DELETE" });
                    setSelectedTask(null);
                    onNotify("Tapşırıq silindi.");
                    loadAll();
                  }}
                  className="p-1.5 rounded hover:bg-red-500/20 text-red-400 cursor-pointer"
                  title="Tapşırığı sil"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button onClick={() => setSelectedTask(null)} className="cursor-pointer"><X className="w-5 h-5" /></button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-5 text-[12.5px]">
              {/* Status & Priority Quick Switch */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Kanban Sütunu</label>
                  <select
                    value={selectedTask.status}
                    onChange={(e) => moveTask(selectedTask.id, e.target.value)}
                    className="uyol-input w-full px-3 py-2"
                  >
                    {meta.kanban_columns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#3A3A3A] mb-1">Prioritet</label>
                  <select
                    value={selectedTask.priority}
                    onChange={async (e) => {
                      const up = await apiFetch(`/api/v1/tasks/items/${selectedTask.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ priority: e.target.value }),
                      });
                      setSelectedTask(up);
                      loadAll();
                    }}
                    className="uyol-input w-full px-3 py-2"
                  >
                    <option value="urgent">Təcili</option><option value="high">Yüksək</option><option value="medium">Orta</option><option value="low">Aşağı</option>
                  </select>
                </div>
              </div>

              {selectedTask.description && (
                <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] text-[#333333] leading-relaxed">
                  {selectedTask.description}
                </div>
              )}

              {/* Metadata Pills */}
              <div className="grid grid-cols-2 gap-2 text-[12px]">
                <div className="p-2.5 rounded-[8px] bg-[#F2F2F7]">
                  <span className="text-[#666666] block text-[10.5px]">İcraçı</span>
                  <b>{selectedTask.assignee_name}</b>
                </div>
                <div className="p-2.5 rounded-[8px] bg-[#F2F2F7]">
                  <span className="text-[#666666] block text-[10.5px]">Son Tarix (Deadline)</span>
                  <b className={selectedTask.is_overdue ? "text-red-600" : ""}>{selectedTask.due_date || "—"}</b>
                </div>
                {selectedTask.linked_shipment_code && (
                  <div className="p-2.5 rounded-[8px] bg-[#1E1E1E] text-white">
                    <span className="text-[#B8B8B8] block text-[10.5px]">Bağlı Daşıma</span>
                    <b className="text-[#DDF32C]">{selectedTask.linked_shipment_code}</b>
                  </div>
                )}
                {selectedTask.linked_vehicle_plate && (
                  <div className="p-2.5 rounded-[8px] bg-[#F2F2F7]">
                    <span className="text-[#666666] block text-[10.5px]">Bağlı TIR / Maşın</span>
                    <b>{selectedTask.linked_vehicle_plate}</b>
                  </div>
                )}
              </div>

              {/* Interactive Checklist */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h5 className="text-[13.5px] font-semibold text-[#1E1E1E]">
                    Alt-addımlar ({selectedTask.checklist_done}/{selectedTask.checklist_total})
                  </h5>
                </div>
                <div className="space-y-1.5">
                  {(selectedTask.checklist || []).map((c: any) => (
                    <label
                      key={c.id}
                      className="flex items-center gap-2.5 p-2.5 rounded-[8px] border border-[#E6E6E6] bg-white cursor-pointer hover:bg-[#F7F7FA]"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(c.done)}
                        onChange={() => handleToggleChecklist(selectedTask, c.id)}
                        className="w-4 h-4 accent-[#1E1E1E]"
                      />
                      <span className={c.done ? "line-through text-[#888888]" : "text-[#1E1E1E]"}>{c.text}</span>
                    </label>
                  ))}
                </div>
                <form onSubmit={handleAddChecklistItem} className="flex gap-2">
                  <input
                    value={newChecklistText}
                    onChange={(e) => setNewChecklistText(e.target.value)}
                    placeholder="Yeni alt-addım əlavə edin..."
                    className="uyol-input flex-1 px-3 py-2 text-[12px]"
                  />
                  <button type="submit" className="uyol-btn-primary px-3.5 py-2 text-[12px] cursor-pointer">
                    Əlavə et
                  </button>
                </form>
              </div>

              {/* Comments Feed */}
              <div className="space-y-2.5 pt-2 border-t border-[#E6E6E6]">
                <h5 className="text-[13.5px] font-semibold text-[#1E1E1E]">
                  Şərhlər ({selectedTask.comments_count})
                </h5>
                <div className="space-y-2">
                  {(selectedTask.comments || []).map((cm: any) => (
                    <div key={cm.id} className="p-3 rounded-[10px] bg-[#F2F2F7] space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <b className="text-[#1E1E1E]">{cm.author_name}</b>
                        <span className="text-[#666666]">{cm.created_at ? new Date(cm.created_at).toLocaleString("az-AZ") : ""}</span>
                      </div>
                      <div className="text-[12.5px] text-[#333333]">{cm.body}</div>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddComment} className="flex gap-2">
                  <input
                    value={newCommentText}
                    onChange={(e) => setNewCommentText(e.target.value)}
                    placeholder="Şərh yazın..."
                    className="uyol-input flex-1 px-3 py-2 text-[12px]"
                  />
                  <button type="submit" className="uyol-btn-dark px-3.5 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                    <Send className="w-3.5 h-3.5 text-[#DDF32C]" /> Göndər
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

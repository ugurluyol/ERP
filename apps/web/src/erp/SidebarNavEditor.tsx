"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Minus,
  Palette,
  RotateCcw,
  Trash2,
} from "lucide-react";

export interface FlatNavItem {
  key: string;
  area: string;
  tab: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Optional custom Tailwind color class for the icon when inactive (e.g. "text-[#38BDF8]" for DB tables) */
  iconColorClass?: string;
  /** Optional separator line rendered immediately above this item inside its group */
  dividerBefore?: boolean;
  defaultGroup?: {
    id: string;
    name: string;
    color: string;
  };
}

export type NavLayoutNode =
  | { type: "link"; key: string }
  | { type: "divider"; id: string; color: string; label?: string }
  | { type: "group"; id: string; name: string; color: string; collapsed: boolean; items: string[] };

export const GROUP_COLOR_PALETTE = [
  { hex: "#DDF32C", name: "UYOL Laym" },
  { hex: "#38BDF8", name: "Mavi" },
  { hex: "#34D399", name: "Yaşıl" },
  { hex: "#FBBF24", name: "Sarı" },
  { hex: "#FB7185", name: "Çəhrayı" },
  { hex: "#A78BFA", name: "Bənövşəyi" },
  { hex: "#FB923C", name: "Narıncı" },
  { hex: "#22D3EE", name: "Firuzəyi" },
];

const DIVIDER_COLORS = ["#FFFFFF38", "#DDF32C", "#38BDF8", "#34D399", "#FBBF24", "#FB7185", "#A78BFA"];

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Builds a clean default collapsible colored-group layout grouped by service/domain. */
export function buildDefaultGroupedLayout(
  items: FlatNavItem[],
  activeArea?: string,
  activeTab?: string
): NavLayoutNode[] {
  const nodes: NavLayoutNode[] = [];
  const groupMap = new Map<string, Extract<NavLayoutNode, { type: "group" }>>();

  for (const it of items) {
    if (!it.defaultGroup) {
      nodes.push({ type: "link", key: it.key });
      continue;
    }
    let grp = groupMap.get(it.defaultGroup.id);
    if (!grp) {
      grp = {
        type: "group",
        id: it.defaultGroup.id,
        name: it.defaultGroup.name,
        color: it.defaultGroup.color,
        collapsed: true,
        items: [],
      };
      groupMap.set(it.defaultGroup.id, grp);
      nodes.push(grp);
    }
    grp.items.push(it.key);
    if (activeArea && activeTab && it.area === activeArea && it.tab === activeTab) {
      grp.collapsed = false;
    }
  }

  // If no group was opened by active page (or only <=3 groups total), expand the first group(s) nicely
  const grpNodes = nodes.filter((n): n is Extract<NavLayoutNode, { type: "group" }> => n.type === "group");
  if (grpNodes.length <= 3) {
    for (const g of grpNodes) g.collapsed = false;
  } else if (grpNodes.every((g) => g.collapsed) && grpNodes.length > 0) {
    grpNodes[0].collapsed = false;
  }
  return nodes;
}

/** Keeps saved layout synced with current permission-filtered flatNavItems (never loses new links, strips revoked ones). */
export function reconcileNavLayout(
  raw: NavLayoutNode[],
  items: FlatNavItem[],
  activeArea?: string,
  activeTab?: string
): NavLayoutNode[] {
  if (!raw || raw.length === 0) {
    return buildDefaultGroupedLayout(items, activeArea, activeTab);
  }
  const validKeys = new Set(items.map((i) => i.key));
  const seen = new Set<string>();
  const out: NavLayoutNode[] = [];
  const existingGroups = new Map<string, Extract<NavLayoutNode, { type: "group" }>>();

  for (const node of raw) {
    if (!node || typeof node !== "object") continue;
    if (node.type === "link") {
      if (validKeys.has(node.key) && !seen.has(node.key)) {
        seen.add(node.key);
        out.push({ type: "link", key: node.key });
      }
    } else if (node.type === "divider") {
      out.push({
        type: "divider",
        id: node.id || uid("div"),
        color: node.color || "#FFFFFF38",
        label: node.label || "",
      });
    } else if (node.type === "group") {
      // Automatically dissolve legacy `def_database` group now that DB tables live inside their own pages
      // (keeping standalone Sənədlər & Fayllar directly at top level instead of trapped in an old group!)
      if (node.id === "def_database") {
        for (const k of Array.isArray(node.items) ? node.items : []) {
          if (validKeys.has(k) && !seen.has(k)) {
            seen.add(k);
            out.push({ type: "link", key: k });
          }
        }
        continue;
      }
      const cleanItems: string[] = [];
      for (const k of Array.isArray(node.items) ? node.items : []) {
        if (validKeys.has(k) && !seen.has(k)) {
          seen.add(k);
          cleanItems.push(k);
        }
      }
      const gNode: Extract<NavLayoutNode, { type: "group" }> = {
        type: "group",
        id: node.id || uid("grp"),
        name: node.name || "Qrup",
        color: node.color || "#DDF32C",
        collapsed: Boolean(node.collapsed),
        items: cleanItems,
      };
      existingGroups.set(gNode.id, gNode);
      out.push(gNode);
    }
  }

  // Append any newly granted links into their matching default group (creating the group if new!) or at the end
  for (const it of items) {
    if (!seen.has(it.key)) {
      seen.add(it.key);
      if (it.defaultGroup) {
        let targetGrp = existingGroups.get(it.defaultGroup.id);
        if (!targetGrp) {
          targetGrp = {
            type: "group",
            id: it.defaultGroup.id,
            name: it.defaultGroup.name,
            color: it.defaultGroup.color,
            collapsed: false,
            items: [],
          };
          existingGroups.set(targetGrp.id, targetGrp);
          out.push(targetGrp);
        }
        targetGrp.items.push(it.key);
      } else {
        out.push({ type: "link", key: it.key });
      }
    }
  }
  return out;
}

type DragPayload =
  | { kind: "node"; nodeIdx: number }
  | { kind: "group_link"; groupId: string; key: string };

export function SidebarNavEditor({
  storageKeySuffix,
  flatNavItems,
  activeArea,
  activeTab,
  editMode,
  onExitEditMode,
  onSelectItem,
  onResetExtra,
  onNotify,
}: {
  storageKeySuffix: string;
  flatNavItems: FlatNavItem[];
  activeArea: string;
  activeTab: string;
  editMode: boolean;
  onExitEditMode: () => void;
  onSelectItem: (item: FlatNavItem) => void;
  onResetExtra?: () => void;
  onNotify: (msg: string) => void;
}) {
  const storageKeyV3 = `uyol_nav_layout_v3_${storageKeySuffix}`;
  const storageKeyV2 = `uyol_nav_layout_v2_${storageKeySuffix}`;
  const storageKeyV1 = `uyol_nav_order_v1_${storageKeySuffix}`;
  const hiddenStorageKey = `uyol_nav_hidden_v1_${storageKeySuffix}`;

  const [rawLayout, setRawLayout] = useState<NavLayoutNode[]>([]);
  const [hiddenKeys, setHiddenKeys] = useState<string[]>([]);
  const [loadedKey, setLoadedKey] = useState<string>("");

  // Inline create-group form state
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupColor, setNewGroupColor] = useState(GROUP_COLOR_PALETTE[0].hex);

  // Color palette open for specific group id
  const [colorEditGroupId, setColorEditGroupId] = useState<string | null>(null);

  // Drag & Drop state
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedHidden = window.localStorage.getItem(hiddenStorageKey);
      if (savedHidden) {
        const parsedH = JSON.parse(savedHidden);
        setHiddenKeys(Array.isArray(parsedH) ? parsedH.map(String) : []);
      } else {
        setHiddenKeys([]);
      }
      const v3 = window.localStorage.getItem(storageKeyV3);
      if (v3) {
        const parsed = JSON.parse(v3);
        if (Array.isArray(parsed)) {
          setRawLayout(parsed);
          setLoadedKey(storageKeyV3);
          return;
        }
      }
      // Preserve v2 ONLY if user explicitly created custom groups or dividers; otherwise start with clean default grouped layout
      const v2 = window.localStorage.getItem(storageKeyV2);
      if (v2) {
        const parsed = JSON.parse(v2);
        if (Array.isArray(parsed) && parsed.some((n: any) => n?.type === "group" || n?.type === "divider")) {
          setRawLayout(parsed);
          setLoadedKey(storageKeyV3);
          return;
        }
      }
      setRawLayout([]);
      setLoadedKey(storageKeyV3);
    } catch {
      setRawLayout([]);
      setHiddenKeys([]);
      setLoadedKey(storageKeyV3);
    }
  }, [storageKeyV3, storageKeyV2, storageKeyV1, hiddenStorageKey]);

  const hiddenSet = useMemo(() => new Set(hiddenKeys), [hiddenKeys]);

  const toggleHideLink = useCallback(
    (key: string) => {
      setHiddenKeys((prev) => {
        const exists = prev.includes(key);
        const next = exists ? prev.filter((k) => k !== key) : [...prev, key];
        try {
          if (typeof window !== "undefined") {
            window.localStorage.setItem(hiddenStorageKey, JSON.stringify(next));
          }
        } catch {
          // ignore
        }
        return next;
      });
    },
    [hiddenStorageKey]
  );

  const showAllHiddenLinks = useCallback(() => {
    setHiddenKeys([]);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(hiddenStorageKey);
      }
    } catch {
      // ignore
    }
    onNotify("Bütün gizlədilmiş keçidlər yenidən göstərildi.");
  }, [hiddenStorageKey, onNotify]);

  const itemByKey = useMemo(() => {
    const m = new Map<string, FlatNavItem>();
    for (const it of flatNavItems) m.set(it.key, it);
    return m;
  }, [flatNavItems]);

  const layout = useMemo(
    () => reconcileNavLayout(rawLayout, flatNavItems, activeArea, activeTab),
    [rawLayout, flatNavItems, activeArea, activeTab]
  );

  const groups = useMemo(
    () => layout.filter((n): n is Extract<NavLayoutNode, { type: "group" }> => n.type === "group"),
    [layout]
  );

  const commitLayout = useCallback(
    (next: NavLayoutNode[]) => {
      setRawLayout(next);
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(storageKeyV3, JSON.stringify(next));
        }
      } catch {
        // ignore storage quota errors
      }
    },
    [storageKeyV3]
  );

  // --- Actions ---
  const addDivider = () => {
    const next: NavLayoutNode[] = [
      { type: "divider", id: uid("div"), color: "#FFFFFF38", label: "" },
      ...layout,
    ];
    commitLayout(next);
    onNotify("Ayırıcı xətt əlavə edildi — sürüşdürərək və ya ↑↓ ilə istədiyiniz yerə qoyun.");
  };

  const cycleDividerColor = (divId: string) => {
    commitLayout(
      layout.map((n) => {
        if (n.type !== "divider" || n.id !== divId) return n;
        const idx = DIVIDER_COLORS.indexOf(n.color);
        return { ...n, color: DIVIDER_COLORS[(idx + 1) % DIVIDER_COLORS.length] };
      })
    );
  };

  const deleteDivider = (divId: string) => {
    commitLayout(layout.filter((n) => !(n.type === "divider" && n.id === divId)));
  };

  const createGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const nm = newGroupName.trim();
    if (!nm) return;
    const newGrp: NavLayoutNode = {
      type: "group",
      id: uid("grp"),
      name: nm,
      color: newGroupColor,
      collapsed: false,
      items: [],
    };
    commitLayout([newGrp, ...layout]);
    setNewGroupName("");
    setShowNewGroup(false);
    onNotify(`«${nm}» qrupu yaradıldı — keçidləri içinə sürüşdürün və ya qrup seçicisi ilə əlavə edin.`);
  };

  const toggleGroupCollapsed = (groupId: string) => {
    commitLayout(
      layout.map((n) => (n.type === "group" && n.id === groupId ? { ...n, collapsed: !n.collapsed } : n))
    );
  };

  const updateGroupMeta = (groupId: string, patch: { name?: string; color?: string }) => {
    commitLayout(
      layout.map((n) => (n.type === "group" && n.id === groupId ? { ...n, ...patch } : n))
    );
  };

  const deleteGroup = (groupId: string) => {
    const next: NavLayoutNode[] = [];
    for (const n of layout) {
      if (n.type === "group" && n.id === groupId) {
        // Safely unwrap child links back to top-level so zero links are ever lost
        for (const k of n.items) next.push({ type: "link", key: k });
      } else {
        next.push(n);
      }
    }
    if (colorEditGroupId === groupId) setColorEditGroupId(null);
    commitLayout(next);
    onNotify("Qrup silindi, içindəki keçidlər əsas siyahıya qaytarıldı.");
  };

  const moveTopNode = (fromIdx: number, toIdx: number) => {
    if (fromIdx < 0 || toIdx < 0 || fromIdx >= layout.length || toIdx >= layout.length || fromIdx === toIdx) return;
    const next = [...layout];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitLayout(next);
  };

  const moveLinkInsideGroup = (groupId: string, key: string, delta: number) => {
    commitLayout(
      layout.map((n) => {
        if (n.type !== "group" || n.id !== groupId) return n;
        const idx = n.items.indexOf(key);
        const target = idx + delta;
        if (idx < 0 || target < 0 || target >= n.items.length) return n;
        const nextItems = [...n.items];
        const [m] = nextItems.splice(idx, 1);
        nextItems.splice(target, 0, m);
        return { ...n, items: nextItems };
      })
    );
  };

  const assignLinkToGroup = (key: string, targetGroupId: string) => {
    // Remove key from wherever it currently is (top-level or any group)
    const stripped: NavLayoutNode[] = [];
    for (const n of layout) {
      if (n.type === "link" && n.key === key) continue;
      if (n.type === "group") {
        stripped.push({ ...n, items: n.items.filter((k) => k !== key) });
      } else {
        stripped.push(n);
      }
    }

    if (!targetGroupId) {
      // Move back to top-level
      commitLayout([...stripped, { type: "link", key }]);
      return;
    }

    commitLayout(
      stripped.map((n) =>
        n.type === "group" && n.id === targetGroupId
          ? { ...n, collapsed: false, items: [...n.items, key] }
          : n
      )
    );
  };

  const dropOnTopNode = (targetIdx: number) => {
    if (!dragPayload) return;
    if (dragPayload.kind === "node") {
      moveTopNode(dragPayload.nodeIdx, targetIdx);
    } else if (dragPayload.kind === "group_link") {
      // Pull link out of group and insert at targetIdx
      const { groupId, key } = dragPayload;
      const stripped = layout.map((n) =>
        n.type === "group" && n.id === groupId ? { ...n, items: n.items.filter((k) => k !== key) } : n
      );
      const next = [...stripped];
      next.splice(targetIdx, 0, { type: "link", key });
      commitLayout(next);
    }
    setDragPayload(null);
    setDropTargetId(null);
  };

  const dropOnGroup = (targetGroupId: string, insertBeforeKey?: string) => {
    if (!dragPayload) return;
    if (dragPayload.kind === "node") {
      const srcNode = layout[dragPayload.nodeIdx];
      if (!srcNode) return;
      if (srcNode.type === "link") {
        // Move top-level link directly into targetGroupId
        const next: NavLayoutNode[] = [];
        for (let i = 0; i < layout.length; i++) {
          if (i === dragPayload.nodeIdx) continue;
          const n = layout[i];
          if (n.type === "group" && n.id === targetGroupId) {
            const arr = n.items.filter((k) => k !== srcNode.key);
            if (insertBeforeKey && arr.includes(insertBeforeKey)) {
              arr.splice(arr.indexOf(insertBeforeKey), 0, srcNode.key);
            } else {
              arr.push(srcNode.key);
            }
            next.push({ ...n, collapsed: false, items: arr });
          } else {
            next.push(n);
          }
        }
        commitLayout(next);
      } else {
        // Reorder group/divider relative to this group
        const targetIdx = layout.findIndex((n) => n.type === "group" && n.id === targetGroupId);
        if (targetIdx >= 0) moveTopNode(dragPayload.nodeIdx, targetIdx);
      }
    } else if (dragPayload.kind === "group_link") {
      const { groupId: srcGrpId, key } = dragPayload;
      commitLayout(
        layout.map((n) => {
          if (n.type !== "group") return n;
          if (srcGrpId === targetGroupId && n.id === targetGroupId) {
            const arr = n.items.filter((k) => k !== key);
            if (insertBeforeKey && arr.includes(insertBeforeKey)) {
              arr.splice(arr.indexOf(insertBeforeKey), 0, key);
            } else {
              arr.push(key);
            }
            return { ...n, items: arr };
          }
          if (n.id === srcGrpId) {
            return { ...n, items: n.items.filter((k) => k !== key) };
          }
          if (n.id === targetGroupId) {
            const arr = n.items.filter((k) => k !== key);
            if (insertBeforeKey && arr.includes(insertBeforeKey)) {
              arr.splice(arr.indexOf(insertBeforeKey), 0, key);
            } else {
              arr.push(key);
            }
            return { ...n, collapsed: false, items: arr };
          }
          return n;
        })
      );
    }
    setDragPayload(null);
    setDropTargetId(null);
  };

  const resetAll = () => {
    setRawLayout([]);
    setHiddenKeys([]);
    setShowNewGroup(false);
    setColorEditGroupId(null);
    try {
      window.localStorage.removeItem(storageKeyV3);
      window.localStorage.removeItem(storageKeyV2);
      window.localStorage.removeItem(storageKeyV1);
      window.localStorage.removeItem(hiddenStorageKey);
    } catch {
      // ignore
    }
    onResetExtra?.();
    onNotify("Naviqasiya sırası, xətlər, qruplar və gizli keçidlər standart vəziyyətə qaytarıldı.");
  };

  const activeHiddenCount = useMemo(
    () => flatNavItems.filter((it) => hiddenSet.has(it.key)).length,
    [flatNavItems, hiddenSet]
  );

  if (!loadedKey && flatNavItems.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {/* EDIT MODE TOOLBAR */}
      {editMode && (
        <div className="rounded-[12px] bg-white/[0.06] border border-white/12 p-2.5 space-y-2 text-[11px]">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[#DDF32C] font-semibold">Naviqasiya Redaktəsi</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={resetAll}
                className="px-2 py-1 rounded-[7px] bg-white/10 hover:bg-white/20 text-[#F2F2F2] inline-flex items-center gap-1 cursor-pointer"
                title="Standart sıraya qaytar"
              >
                <RotateCcw className="w-3 h-3" /> Sıfırla
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewGroup(false);
                  setColorEditGroupId(null);
                  onExitEditMode();
                }}
                className="px-2.5 py-1 rounded-[7px] bg-[#DDF32C] text-[#1E1E1E] font-bold cursor-pointer"
              >
                Bitir
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={addDivider}
              className="px-2.5 py-1.5 rounded-[8px] bg-white/10 hover:bg-white/20 text-[#F2F2F2] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5 text-[#DDF32C]" /> + Xətt Əlavə Et
            </button>
            <button
              type="button"
              onClick={() => setShowNewGroup((v) => !v)}
              className="px-2.5 py-1.5 rounded-[8px] bg-[#DDF32C]/15 hover:bg-[#DDF32C]/25 text-[#DDF32C] border border-[#DDF32C]/40 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" /> + Qrup Yarat
            </button>
          </div>

          {/* Inline New Group Form */}
          {showNewGroup && (
            <form onSubmit={createGroup} className="pt-1.5 border-t border-white/10 space-y-2">
              <input
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Qrupun adı (məs: Günlük Reyslər)..."
                required
                className="w-full px-2.5 py-1.5 rounded-[8px] bg-[#141414] border border-white/15 text-white text-[11.5px] focus:outline-none focus:border-[#DDF32C]"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 flex-wrap">
                  {GROUP_COLOR_PALETTE.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setNewGroupColor(c.hex)}
                      title={c.name}
                      style={{ backgroundColor: c.hex }}
                      className={`w-4.5 h-4.5 rounded-full cursor-pointer transition-transform ${
                        newGroupColor === c.hex ? "ring-2 ring-white scale-110" : "opacity-80 hover:opacity-100"
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={newGroupColor}
                    onChange={(e) => setNewGroupColor(e.target.value)}
                    title="Xüsusi rəng seç"
                    className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer"
                  />
                </div>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-[7px] bg-[#DDF32C] text-[#1E1E1E] font-bold text-[11px] shrink-0 cursor-pointer"
                >
                  Yarat
                </button>
              </div>
            </form>
          )}

          {activeHiddenCount > 0 && (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[8px] bg-amber-400/10 border border-amber-400/30 text-[10.5px]">
              <span className="text-amber-200 inline-flex items-center gap-1">
                <EyeOff className="w-3 h-3 shrink-0" /> {activeHiddenCount} keçid gizlədilib
              </span>
              <button
                type="button"
                onClick={showAllHiddenLinks}
                className="text-[#DDF32C] hover:underline font-semibold cursor-pointer"
              >
                Hamısını göstər
              </button>
            </div>
          )}

          <div className="text-[10px] text-[#A8A8B5] leading-snug">
            Sürüşdürərək sıranı dəyişin, göz ikonu ilə lazımsız keçidləri gizlədin, xətt və rəngli qruplar əlavə edin.
          </div>
        </div>
      )}

      {/* NAVIGATION ITEMS, DIVIDERS & COLLAPSIBLE COLORED GROUPS */}
      <nav className="space-y-1">
        {layout.map((node, nodeIdx) => {
          // 1) DIVIDER LINE
          if (node.type === "divider") {
            const nodeTargetId = `node:${nodeIdx}`;
            const isDrop = dropTargetId === nodeTargetId;
            if (!editMode) {
              return (
                <div key={node.id} className="py-2 px-1.5" aria-hidden="true">
                  <div
                    className="w-full h-[1.5px] rounded-full"
                    style={{ backgroundColor: node.color || "#FFFFFF38" }}
                  />
                </div>
              );
            }
            return (
              <div
                key={node.id}
                draggable
                onDragStart={() => setDragPayload({ kind: "node", nodeIdx })}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropTargetId(nodeTargetId);
                }}
                onDragLeave={() => {
                  if (dropTargetId === nodeTargetId) setDropTargetId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  dropOnTopNode(nodeIdx);
                }}
                onDragEnd={() => {
                  setDragPayload(null);
                  setDropTargetId(null);
                }}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-[9px] border select-none ${
                  isDrop ? "border-[#DDF32C] bg-white/15" : "border-dashed border-white/20 bg-white/[0.03]"
                }`}
              >
                <GripVertical className="w-3.5 h-3.5 text-[#DDF32C] shrink-0 cursor-grab" />
                <div
                  className="flex-1 h-[2px] rounded-full"
                  style={{ backgroundColor: node.color || "#FFFFFF44" }}
                />
                <button
                  type="button"
                  onClick={() => cycleDividerColor(node.id)}
                  title="Xəttin rəngini dəyiş"
                  className="p-1 rounded hover:bg-white/15 text-[#F2F2F2]/80 cursor-pointer"
                >
                  <Palette className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={nodeIdx === 0}
                  onClick={() => moveTopNode(nodeIdx, nodeIdx - 1)}
                  className="p-1 rounded hover:bg-white/15 disabled:opacity-25 cursor-pointer"
                  title="Yuxarı"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={nodeIdx === layout.length - 1}
                  onClick={() => moveTopNode(nodeIdx, nodeIdx + 1)}
                  className="p-1 rounded hover:bg-white/15 disabled:opacity-25 cursor-pointer"
                  title="Aşağı"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteDivider(node.id)}
                  className="p-1 rounded hover:bg-red-500/25 text-red-300 cursor-pointer"
                  title="Xətti sil"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          }

          // 2) COLLAPSIBLE COLORED GROUP
          if (node.type === "group") {
            const grpTargetId = `grp:${node.id}`;
            const isGrpDrop = dropTargetId === grpTargetId;
            const visibleChildKeys = node.items.filter((k) => itemByKey.has(k) && !hiddenSet.has(k));
            if (!editMode && node.items.length > 0 && visibleChildKeys.length === 0) {
              return null;
            }
            const hasActiveChild = visibleChildKeys.some((k) => {
              const it = itemByKey.get(k);
              return it && activeArea === it.area && activeTab === it.tab;
            });
            const isExpanded = !node.collapsed;

            return (
              <div
                key={node.id}
                draggable={editMode}
                onDragStart={(e) => {
                  if (!editMode) return;
                  e.stopPropagation();
                  setDragPayload({ kind: "node", nodeIdx });
                }}
                onDragOver={(e) => {
                  if (!editMode) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDropTargetId(grpTargetId);
                }}
                onDragLeave={() => {
                  if (dropTargetId === grpTargetId) setDropTargetId(null);
                }}
                onDrop={(e) => {
                  if (!editMode) return;
                  e.preventDefault();
                  e.stopPropagation();
                  dropOnGroup(node.id);
                }}
                onDragEnd={() => {
                  setDragPayload(null);
                  setDropTargetId(null);
                }}
                style={{
                  borderColor: isGrpDrop ? node.color : `${node.color}70`,
                  borderLeftColor: node.color,
                  backgroundColor: isGrpDrop ? `${node.color}20` : `${node.color}0D`,
                }}
                className="my-2 rounded-[11px] border border-l-[3px] transition-colors overflow-hidden"
              >
                {/* Group Header */}
                <div className="px-2.5 py-2 flex items-center gap-1.5">
                  {editMode && <GripVertical className="w-3.5 h-3.5 text-white/60 shrink-0 cursor-grab" />}
                  <button
                    type="button"
                    onClick={() => toggleGroupCollapsed(node.id)}
                    className="flex-1 flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                    title={node.collapsed ? "Qrupu aç" : "Qrupu bağla"}
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: node.color }} />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: node.color }} />
                    )}
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: node.color }}
                    />
                    {editMode ? (
                      <input
                        value={node.name}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => updateGroupMeta(node.id, { name: e.target.value })}
                        className="w-full bg-black/30 border border-white/15 rounded px-1.5 py-0.5 text-[11.5px] font-semibold text-white focus:outline-none focus:border-[#DDF32C]"
                      />
                    ) : (
                      <span
                        className={`text-[12px] font-semibold truncate ${
                          hasActiveChild ? "text-white" : "text-[#F2F2F2]/90"
                        }`}
                      >
                        {node.name}
                      </span>
                    )}
                  </button>

                  {!editMode ? (
                    <span
                      className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                      style={{ backgroundColor: `${node.color}24`, color: node.color }}
                    >
                      {visibleChildKeys.length}
                    </span>
                  ) : (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setColorEditGroupId((prev) => (prev === node.id ? null : node.id))}
                        className="p-1 rounded hover:bg-white/15 cursor-pointer"
                        title="Qrup rəngini seç"
                        style={{ color: node.color }}
                      >
                        <Palette className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={nodeIdx === 0}
                        onClick={() => moveTopNode(nodeIdx, nodeIdx - 1)}
                        className="p-1 rounded hover:bg-white/15 disabled:opacity-25 cursor-pointer"
                        title="Qrupu yuxarı qaldır"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={nodeIdx === layout.length - 1}
                        onClick={() => moveTopNode(nodeIdx, nodeIdx + 1)}
                        className="p-1 rounded hover:bg-white/15 disabled:opacity-25 cursor-pointer"
                        title="Qrupu aşağı endir"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteGroup(node.id)}
                        className="p-1 rounded hover:bg-red-500/25 text-red-300 cursor-pointer"
                        title="Qrupu sil (keçidlər qalır)"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline Group Color Picker */}
                {editMode && colorEditGroupId === node.id && (
                  <div className="px-2.5 pb-2 flex items-center gap-1.5 flex-wrap border-t border-white/10 pt-2">
                    {GROUP_COLOR_PALETTE.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => updateGroupMeta(node.id, { color: c.hex })}
                        title={c.name}
                        style={{ backgroundColor: c.hex }}
                        className={`w-4.5 h-4.5 rounded-full cursor-pointer ${
                          node.color === c.hex ? "ring-2 ring-white scale-110" : "opacity-80 hover:opacity-100"
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={node.color}
                      onChange={(e) => updateGroupMeta(node.id, { color: e.target.value })}
                      title="Xüsusi rəng"
                      className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer"
                    />
                  </div>
                )}

                {/* Group Child Links */}
                {isExpanded && (
                  <div
                    className="px-1.5 pb-1.5 pt-1 space-y-1 border-t"
                    style={{ borderTopColor: `${node.color}35` }}
                  >
                    {node.items.length === 0 ? (
                      <div className="px-2.5 py-2 text-[10.5px] text-white/50 text-center italic">
                        {editMode
                          ? "Keçidləri bura sürüşdürün və ya aşağıdakı seçicidən əlavə edin"
                          : "Boş qrup"}
                      </div>
                    ) : (
                      node.items.map((childKey, cIdx) => {
                        const it = itemByKey.get(childKey);
                        if (!it) return null;
                        const isHidden = hiddenSet.has(childKey);
                        if (!editMode && isHidden) return null;
                        const Icon = it.icon;
                        const isActive = activeArea === it.area && activeTab === it.tab;
                        const childTargetId = `glink:${node.id}:${childKey}`;
                        const isChildDrop = dropTargetId === childTargetId;

                        if (editMode) {
                          return (
                            <div
                              key={childKey}
                              draggable
                              onDragStart={(e) => {
                                e.stopPropagation();
                                setDragPayload({ kind: "group_link", groupId: node.id, key: childKey });
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDropTargetId(childTargetId);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                dropOnGroup(node.id, childKey);
                              }}
                              onDragEnd={() => {
                                setDragPayload(null);
                                setDropTargetId(null);
                              }}
                              className={`px-2 py-1.5 rounded-[8px] border text-[11.5px] space-y-1 select-none ${
                                isChildDrop
                                  ? "border-[#DDF32C] bg-white/15"
                                  : isHidden
                                    ? "border-dashed border-white/15 bg-black/15 opacity-55"
                                    : "border-white/10 bg-black/25 hover:bg-black/35"
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <GripVertical className="w-3 h-3 text-[#DDF32C] shrink-0 cursor-grab" />
                                <Icon className={`w-3.5 h-3.5 shrink-0 ${it.iconColorClass || "text-white/80"}`} />
                                <span
                                  className={`truncate flex-1 ${
                                    isHidden ? "line-through text-white/60" : "text-white"
                                  }`}
                                >
                                  {it.label}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleHideLink(childKey)}
                                  className={`p-0.5 rounded hover:bg-white/20 cursor-pointer ${
                                    isHidden ? "text-amber-300" : "text-white/75"
                                  }`}
                                  title={isHidden ? "Yenidən göstər" : "Keçidi gizlət"}
                                >
                                  {isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                </button>
                                <button
                                  type="button"
                                  disabled={cIdx === 0}
                                  onClick={() => moveLinkInsideGroup(node.id, childKey, -1)}
                                  className="p-0.5 rounded hover:bg-white/20 disabled:opacity-25 cursor-pointer"
                                  title="Yuxarı"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={cIdx === node.items.length - 1}
                                  onClick={() => moveLinkInsideGroup(node.id, childKey, 1)}
                                  className="p-0.5 rounded hover:bg-white/20 disabled:opacity-25 cursor-pointer"
                                  title="Aşağı"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex items-center gap-1 pl-4">
                                <FolderOpen className="w-3 h-3 text-white/50 shrink-0" />
                                <select
                                  value={node.id}
                                  onChange={(e) => assignLinkToGroup(childKey, e.target.value)}
                                  className="flex-1 bg-[#141414] border border-white/15 rounded px-1.5 py-0.5 text-[10.5px] text-white/90 focus:outline-none"
                                >
                                  <option value="">↳ Qrupdan çıxar (Ana siyahı)</option>
                                  {groups.map((g) => (
                                    <option key={g.id} value={g.id}>
                                      Qrup: {g.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <React.Fragment key={childKey}>
                            {it.dividerBefore && cIdx > 0 && (
                              <div className="my-1.5 border-t border-white/20" />
                            )}
                            <button
                              type="button"
                              onClick={() => onSelectItem(it)}
                              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[9px] text-[12px] transition-colors cursor-pointer ${
                                isActive
                                  ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                                  : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                              }`}
                            >
                              <Icon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isActive ? "text-[#1E1E1E]" : it.iconColorClass || ""
                                }`}
                              />
                              <span className="truncate text-left">{it.label}</span>
                            </button>
                          </React.Fragment>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          }

          // 3) REGULAR TOP-LEVEL LINK
          const item = itemByKey.get(node.key);
          if (!item) return null;
          const isHidden = hiddenSet.has(item.key);
          if (!editMode && isHidden) return null;
          const Icon = item.icon;
          const isActive = activeArea === item.area && activeTab === item.tab;
          const nodeTargetId = `node:${nodeIdx}`;
          const isDropTarget = dropTargetId === nodeTargetId;

          if (editMode) {
            return (
              <div
                key={item.key}
                draggable
                onDragStart={() => setDragPayload({ kind: "node", nodeIdx })}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropTargetId(nodeTargetId);
                }}
                onDragLeave={() => {
                  if (dropTargetId === nodeTargetId) setDropTargetId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  dropOnTopNode(nodeIdx);
                }}
                onDragEnd={() => {
                  setDragPayload(null);
                  setDropTargetId(null);
                }}
                className={`w-full px-2.5 py-2 rounded-[10px] text-[12px] select-none transition-colors border space-y-1.5 ${
                  isDropTarget
                    ? "border-[#DDF32C] bg-white/15"
                    : isHidden
                      ? "border-dashed border-white/15 bg-white/[0.02] opacity-55"
                      : "border-white/10 bg-white/[0.04] hover:bg-white/10"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <GripVertical className="w-3.5 h-3.5 text-[#DDF32C] shrink-0 cursor-grab" />
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${item.iconColorClass || "text-[#F2F2F2]/80"}`} />
                  <span
                    className={`truncate flex-1 text-left ${
                      isHidden ? "line-through text-[#F2F2F2]/60" : "text-[#F2F2F2]"
                    }`}
                  >
                    {item.label}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleHideLink(item.key)}
                      className={`p-1 rounded hover:bg-white/20 cursor-pointer ${
                        isHidden ? "text-amber-300" : "text-[#F2F2F2]/75"
                      }`}
                      title={isHidden ? "Yenidən göstər" : "Keçidi gizlət"}
                    >
                      {isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      disabled={nodeIdx === 0}
                      onClick={() => moveTopNode(nodeIdx, nodeIdx - 1)}
                      className="p-1 rounded hover:bg-white/20 disabled:opacity-25 cursor-pointer"
                      title="Yuxarı qaldır"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={nodeIdx === layout.length - 1}
                      onClick={() => moveTopNode(nodeIdx, nodeIdx + 1)}
                      className="p-1 rounded hover:bg-white/20 disabled:opacity-25 cursor-pointer"
                      title="Aşağı endir"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                {groups.length > 0 && (
                  <div className="flex items-center gap-1.5 pl-5">
                    <FolderOpen className="w-3 h-3 text-white/45 shrink-0" />
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) assignLinkToGroup(item.key, e.target.value);
                      }}
                      className="flex-1 bg-[#141414] border border-white/15 rounded px-1.5 py-0.5 text-[10.5px] text-white/85 focus:outline-none"
                    >
                      <option value="">Qrupa əlavə et...</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            );
          }

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectItem(item)}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                isActive
                  ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                  : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? "text-[#1E1E1E]" : item.iconColorClass || ""
                }`}
              />
              <span className="truncate text-left">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

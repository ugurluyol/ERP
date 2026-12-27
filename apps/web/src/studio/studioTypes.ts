import type React from "react";
import {
  Blocks,
  Briefcase,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FolderKanban,
  Fuel,
  Globe2,
  Layers,
  Package,
  ShoppingCart,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { CustomStudioTableSummary, StudioStatusOption } from "@/erp/OperationsTaskBoard";

export interface StudioRolePermission {
  role_code: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_export: boolean;
  mandatory?: boolean;
}

export interface StudioModuleItem {
  id: string;
  tenant_id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  nav_group: string;
  is_active: boolean;
  status_options: StudioStatusOption[];
  analytics_config: Record<string, any>;
  export_formats: string[];
  tables: CustomStudioTableSummary[];
  role_permissions: StudioRolePermission[];
  my_permissions: {
    can_view: boolean;
    can_create: boolean;
    can_edit: boolean;
    can_delete: boolean;
    can_export: boolean;
  };
  created_by?: string;
  created_at?: string;
}

export const STUDIO_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Layers,
  Blocks,
  Wrench,
  Package,
  ShoppingCart,
  Fuel,
  Globe2,
  ClipboardList,
  FolderKanban,
  FileSpreadsheet,
  Briefcase,
  Database,
  Sparkles,
};

export const STUDIO_ICON_OPTIONS = Object.keys(STUDIO_ICON_MAP);

export const STUDIO_COLOR_OPTIONS = [
  { hex: "#0284C7", label: "Mavi" },
  { hex: "#10B981", label: "Yaşıl" },
  { hex: "#F59E0B", label: "Narıncı" },
  { hex: "#8B5CF6", label: "Bənövşəyi" },
  { hex: "#EC4899", label: "Çəhrayı" },
  { hex: "#EF4444", label: "Qırmızı" },
  { hex: "#14B8A6", label: "Firuzəyi" },
  { hex: "#DDF32C", label: "UYOL Laym" },
];

export const STUDIO_NAV_GROUPS: Array<{ id: string; label: string; color: string }> = [
  { id: "custom", label: "Özəl Bölmələr", color: "#38BDF8" },
  { id: "logistics", label: "Logistika", color: "#DDF32C" },
  { id: "finance", label: "Maliyyə & Mühasibatlıq", color: "#34D399" },
  { id: "hr", label: "İnsan Resursları & Maaş", color: "#FBBF24" },
  { id: "legal", label: "Hüquq & Gömrük", color: "#FB7185" },
  { id: "crm", label: "CRM & Satış", color: "#FB923C" },
];

export function getStudioIcon(name?: string): React.ComponentType<{ className?: string }> {
  if (!name) return Layers;
  return STUDIO_ICON_MAP[name] || Layers;
}

export function getStudioNavGroupInfo(groupId?: string) {
  return STUDIO_NAV_GROUPS.find((g) => g.id === groupId) || STUDIO_NAV_GROUPS[0];
}

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Bell,
  Blocks,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  Compass,
  CreditCard,
  Database,
  Download,
  Eye,
  EyeOff,
  FileBarChart,
  FileSignature,
  FileText,
  FolderArchive,
  Gavel,
  Globe2,
  GripVertical,
  Home,
  IdCard,
  Inbox,
  Kanban,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Pencil,
  PieChart,
  Plus,
  PlusCircle,
  Receipt,
  RotateCcw,
  Route,
  Scale,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Store,
  Table2,
  Target,
  Trash2,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
  Wallet,
  Warehouse,
  X,
} from "lucide-react";
import { apiFetch, clearAuthToken, getAuthToken } from "@/lib/api";
import { AccountManagementView } from "@/admin/AccountManagementView";
import { BalanceWorkspaceView } from "@/admin/BalanceWorkspaceView";
import { ServicesMarketplaceView } from "@/admin/ServicesMarketplaceView";
import { getServiceCatalogItem } from "@/admin/servicesCatalogData";
import { NotificationsBell, NotificationsPageView } from "@/components/NotificationsCenter";
import { UYolLogo } from "@/design-system/UYolLogo";
import { CurrencySelect, DEFAULT_CURRENCIES, currencySymbol } from "@/components/CurrencySelect";
import {
  ConsolidationAndDispatchWorkspace,
  GlobalExpensesWorkspace,
  WmsAndRatesWorkspace,
} from "@/logistics/OperationsWorkspaces";
import {
  AuditLogsWorkspace,
  StatisticsWorkspace,
  ValyutaWorkspace,
} from "@/logistics/GovernanceWorkspaces";
import { TasksWorkspace } from "@/tasks/TasksWorkspace";
import {
  TasksCalendarView,
  TasksReportsView,
  TasksSettingsView,
} from "@/tasks/TasksExtendedViews";
import { TasksChatView } from "@/tasks/TasksChatView";
import {
  FinanceDashboardView,
  FinanceTripPnlView,
} from "@/finance/FinanceDashboardAndTrips";
import { FinanceCompanyPnlView } from "@/finance/FinanceCompanyPnlView";
import {
  FinanceArApView,
  FinanceInvoicesView,
} from "@/finance/FinanceInvoicesAndArAp";
import {
  FinanceFleetFinanceView,
  FinanceFxAnd1cView,
  FinanceTreasuryView,
} from "@/finance/FinanceTreasuryFleetSync";
import {
  HrDashboardView,
  HrDriversComplianceView,
  HrEmployeesView,
} from "@/hr/HrCoreViews";
import {
  HrAttendanceView,
  HrLeavesView,
  HrRecruitmentAndSafetyView,
} from "@/hr/HrOperationsViews";
import { SalaryManagementWorkspace } from "@/hr/SalaryManagementWorkspace";
import { HrContractsView, HrDocumentVaultPanel } from "@/hr/HrDocumentsAndContractsViews";
import { HrBirthdaysView } from "@/hr/HrBirthdaysView";
import {
  CrmAccountsView,
  CrmDashboardView,
  CrmDealsPipelineView,
  CrmQuotesView,
} from "@/crm/CrmSalesViews";
import {
  CrmActivitiesView,
  CrmSocialCampaignsView,
  CrmSocialInboxView,
} from "@/crm/CrmSocialAndActivitiesViews";
import {
  LegalDashboardView,
  LegalTemplatesBuilderView,
} from "@/legal/LegalDocsAndTemplatesViews";
import {
  LegalClaimsView,
  LegalCustomsView,
  LegalPermitsView,
} from "@/legal/LegalCustomsAndCasesViews";
import { LegalContractsHubView } from "@/legal/LegalContractsHubView";
import { LegalDamageAndSigningView } from "@/legal/LegalDamageAndSigningView";
import { AnalyticsDashboardView } from "@/analytics/AnalyticsDashboardView";
import { AnalyticsExportStudioView } from "@/analytics/AnalyticsExportAndExplorerViews";
import { EmailHeaderShortcut, EmailWorkspaceView } from "@/email/EmailWorkspace";
import { RoadWorkspace } from "@/road/RoadWorkspace";
import { WebPageWorkspace } from "@/webpage/WebPageWorkspace";
import { DocumentsVaultView } from "@/documents/DocumentsVaultView";
import { TelegramDriverChatPanel } from "@/telegram/TelegramDriverChatPanel";
import { TrackingAdminWorkspace } from "@/tracking/TrackingAdminWorkspace";
import { ModulStudiyasiWorkspace } from "@/studio/ModulStudiyasiWorkspace";
import { DynamicCustomModulePage } from "@/studio/DynamicCustomModulePage";
import {
  UpdateNewTripWizardView,
  UpdateTripsManagerView,
  UpdateTripsStatsOverview,
} from "@/update/UpdateHomeAndTripsViews";
import { UniversalHomePageView } from "@/erp/UniversalHomePageView";
import {
  CompanyProvider,
  CompanyScopedBoundary,
  TopbarCompanySwitcher,
  useCompanyContext,
} from "@/erp/CompanyContext";
import { LegalEntitiesManagerView } from "@/admin/LegalEntitiesManagerView";
import { CompanyAccessPassesPage } from "@/admin/CompanyAccessPassesPage";
import { RecycleBinPage } from "@/admin/RecycleBinPage";
import {
  UpdateFleetDriversView,
  UpdateFleetStatsOverview,
  UpdateRefsView,
  UpdateTirPermitsView,
} from "@/update/UpdateFleetTirRefsViews";
import {
  UpdateConsolidationView,
  UpdateExpensesRatesView,
  UpdateWmsView,
} from "@/update/UpdateOpsWmsExpensesViews";
import {
  getStudioIcon,
  getStudioNavGroupInfo,
  type StudioModuleItem,
} from "@/studio/studioTypes";
import { TaskPageCarousel, type CarouselSlide } from "@/erp/TaskPageCarousel";
import {
  READ_ONLY_TABLES,
  ReadOnlyTablesWorkspace,
} from "@/erp/ReadOnlyTablesWorkspace";
import { SidebarNavEditor } from "@/erp/SidebarNavEditor";
import {
  PageOperationsTablesSplit,
  type SplitRequestedView,
} from "@/erp/PageOperationsTablesSplit";
import {
  ErpNavigationContext,
  type ErpNavArea,
  type ErpNavHistoryEntry,
  type ErpNavTarget,
} from "@/erp/ErpNavigationContext";

type AreaId =
  | "home"
  | "admin"
  | "email"
  | "tasks"
  | "work"
  | "tables"
  | "analytics"
  | "__profile__"
  | "__notifications__";

interface TaskPageDef {
  id: string;
  label: string;
  group: string;
  groupLabel: string;
  service: string;
  anyPermissions: string[];
  icon: React.ComponentType<{ className?: string }>;
  roadTab?: "home" | "yeni" | "reysler" | "tir" | "avtopark" | "soraqca";
}

const ROAD_TASK_TAB_MAP: Record<string, "home" | "yeni" | "reysler" | "tir" | "avtopark" | "soraqca"> = {
  road_home: "home",
  road_new: "yeni",
  road_trips: "reysler",
  road_tir: "tir",
  road_fleet: "avtopark",
  road_refs: "soraqca",
};

const ROAD_TAB_TO_TASK: Record<string, string> = {
  home: "road_home",
  yeni: "road_new",
  reysler: "road_trips",
  tir: "road_tir",
  avtopark: "road_fleet",
  soraqca: "road_refs",
};

/**
 * 2-Part Page Structure (Variant A: [Əməliyyat hissəsi] | [Cədvəl hissəsi])
 * Maps every NON-Logistics page to its embedded DB table(s).
 * Logistics pages (`road_*`, `log_*`) are intentionally left untouched.
 * When a page has 2+ tables, the Cədvəl section automatically splits into sub-sections (1 table each).
 */
const PAGE_EMBEDDED_TABLES: Record<string, string[]> = {
  // Admin
  "admin:accounts": ["admin_accounts", "admin_roles"],
  "admin:balance": ["admin_balance"],
  // Tasks
  "tasks:kanban": ["tasks_items"],
  // Finance
  "work:fin_trips": ["fin_trips_tbl"],
  "work:fin_invoices": ["invoices"],
  "work:fin_arap": ["fin_counterparties", "fin_notes"],
  "work:fin_treasury": ["fin_payments", "fin_fleet_expenses", "fin_driver_settlements", "fin_fx_rates", "fin_ledger"],
  // HR
  "work:hr_hiring": ["employees", "hr_vacancies", "hr_candidates", "hr_trainings"],
  "work:hr_payroll": ["payroll"],
  "work:hr_attendance": ["hr_attendance", "hr_leaves", "hr_birthdays"],
  "work:hr_docs": ["hr_driver_docs", "hr_contracts"],
  // Legal
  "work:legal_contracts": ["contracts"],
  "work:legal_customs": ["customs"],
  "work:legal_docs": ["legal_permits"],
  "work:legal_claims": ["legal_claims", "legal_damage", "legal_esign"],
  // CRM
  "work:crm_sales": ["clients", "deals", "crm_quotes"],
  "work:crm_social": ["crm_activities", "crm_campaigns"],
  // Web Page
  "work:web_leads": ["leads"],
  // Telegram & Tracking
  "work:telegram_drivers_chat": ["telegram_drivers"],
  "work:customer_tracking": ["tracking_cargos"],
  // Update (16-update — Yeni Logistika UI · Tam 2-Hissəli Standart)
  "work:upd_new": ["upd_trips"],
  "work:upd_trips": ["upd_trips", "upd_expenses"],
  "work:upd_tir": ["upd_tir", "upd_permits"],
  "work:upd_fleet": ["upd_fleet"],
  "work:upd_refs": ["upd_routes"],
  "work:upd_consolidation": ["upd_trips", "upd_wms"],
  "work:upd_wms": ["upd_wms"],
  "work:upd_expenses": ["upd_expenses", "upd_routes"],
};

/** Reverse lookup: redirects any `{ area: "tables", tab: "<id>" }` link straight to the host page's Cədvəl tab! */
const EMBEDDED_TABLE_HOST_MAP: Record<string, { area: ErpNavArea; tab: string }> = {};
for (const [pageKey, tblIds] of Object.entries(PAGE_EMBEDDED_TABLES)) {
  const [area, tab] = pageKey.split(":") as [ErpNavArea, string];
  for (const tid of tblIds) {
    EMBEDDED_TABLE_HOST_MAP[tid] = { area, tab };
  }
}

const TASK_PAGES: TaskPageDef[] = [
  // Vahid Logistika Sistemi (6 əsas Road ekranı + Yük Birləşdirmə, Anbar WMS, Tariflər & Əlavə Xərclər)
  {
    id: "road_home",
    label: "Əməliyyat Ana Səhifəsi",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.home.view"],
    icon: Compass,
    roadTab: "home",
  },
  {
    id: "road_new",
    label: "Yeni Reys Açmaq",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.trip.create"],
    icon: PlusCircle,
    roadTab: "yeni",
  },
  {
    id: "road_trips",
    label: "Reysləri İdarə Etmək",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.trip.manage", "logistics.trip.view_readonly"],
    icon: Route,
    roadTab: "reysler",
  },
  {
    id: "road_tir",
    label: "TIR Carnet",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.tir.manage"],
    icon: BookOpen,
    roadTab: "tir",
  },
  {
    id: "road_fleet",
    label: "Avtopark & Sürücülər",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.fleet.manage"],
    icon: Truck,
    roadTab: "avtopark",
  },
  {
    id: "road_refs",
    label: "Logistika Soraqçaları",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.refs.manage"],
    icon: Settings2,
    roadTab: "soraqca",
  },
  {
    id: "log_consolidation",
    label: "Yük Birləşdirmə & Dispetçer",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.consolidation.manage"],
    icon: Layers,
  },
  {
    id: "log_wms",
    label: "Anbar (WMS)",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.wms.receive", "logistics.wms.dispatch"],
    icon: Warehouse,
  },
  {
    id: "log_expenses",
    label: "Tariflər & Əlavə Xərclər",
    group: "logistics",
    groupLabel: "Logistika",
    service: "logistics",
    anyPermissions: ["logistics.rates.manage", "logistics.expenses.manage"],
    icon: Receipt,
  },

  // Maliyyə & Mühasibatlıq
  {
    id: "fin_overview",
    label: "Maliyyə Paneli & Şirkət P&L",
    group: "finance",
    groupLabel: "Maliyyə & Mühasibatlıq",
    service: "finance",
    anyPermissions: ["finance.dashboard.view", "finance.company_pnl.view"],
    icon: Wallet,
  },
  {
    id: "fin_trips",
    label: "Reys Rentabelliyi (P&L)",
    group: "finance",
    groupLabel: "Maliyyə & Mühasibatlıq",
    service: "finance",
    anyPermissions: ["finance.trip_pnl.view", "finance.trip_pnl.edit"],
    icon: TrendingUp,
  },
  {
    id: "fin_invoices",
    label: "Faktura & e-Qaimə Yazmaq",
    group: "finance",
    groupLabel: "Maliyyə & Mühasibatlıq",
    service: "finance",
    anyPermissions: ["finance.invoice.view", "finance.invoice.create", "finance.invoice.mark_paid"],
    icon: FileText,
  },
  {
    id: "fin_arap",
    label: "Debitor / Kreditor & Akt",
    group: "finance",
    groupLabel: "Maliyyə & Mühasibatlıq",
    service: "finance",
    anyPermissions: ["finance.arap.view", "finance.arap.reconcile"],
    icon: Scale,
  },
  {
    id: "fin_treasury",
    label: "Bank, Kassa, Avtopark & 1C",
    group: "finance",
    groupLabel: "Maliyyə & Mühasibatlıq",
    service: "finance",
    anyPermissions: [
      "finance.bank.import",
      "finance.cash.manage",
      "finance.fleet_costs.manage",
      "finance.fx.manage",
      "finance.export_1c",
    ],
    icon: Landmark,
  },

  // İnsan Resursları (HR) & Maaşlar
  {
    id: "hr_hiring",
    label: "İşə Qəbul, Vakansiya & Kadrlar",
    group: "hr",
    groupLabel: "İnsan Resursları & Maaş",
    service: "hr",
    anyPermissions: [
      "hr.dashboard.view",
      "hr.employee.view",
      "hr.employee.hire",
      "hr.employee.edit",
      "hr.employee.terminate",
      "hr.vacancy.create",
      "hr.safety.manage",
    ],
    icon: UserPlus,
  },
  {
    id: "hr_payroll",
    label: "Maaş Hesablama & Köçürmə",
    group: "hr",
    groupLabel: "İnsan Resursları & Maaş",
    service: "hr",
    anyPermissions: ["hr.payroll.view", "hr.payroll.calculate", "hr.payroll.transfer"],
    icon: CreditCard,
  },
  {
    id: "hr_attendance",
    label: "Davamiyyət, Məzuniyyət & Ad Günləri",
    group: "hr",
    groupLabel: "İnsan Resursları & Maaş",
    service: "hr",
    anyPermissions: ["hr.attendance.manage", "hr.leaves.manage", "hr.birthdays.view"],
    icon: CalendarClock,
  },
  {
    id: "hr_docs",
    label: "Sürücü Sənədləri & Əmək Müqavilələri",
    group: "hr",
    groupLabel: "İnsan Resursları & Maaş",
    service: "hr",
    anyPermissions: ["hr.driver_docs.manage", "hr.contract.create"],
    icon: IdCard,
  },

  // Hüquq & Gömrük (DGK)
  {
    id: "legal_contracts",
    label: "Müqavilə Hazırlamaq & Şablonlar",
    group: "legal",
    groupLabel: "Hüquq & Gömrük",
    service: "legal",
    anyPermissions: ["legal.contract.create", "legal.contract.manage", "legal.templates.manage"],
    icon: FileSignature,
  },
  {
    id: "legal_customs",
    label: "Gömrük (DGK) Bəyannamələri",
    group: "legal",
    groupLabel: "Hüquq & Gömrük",
    service: "legal",
    anyPermissions: ["legal.dashboard.view", "legal.customs.declare"],
    icon: Globe2,
  },
  {
    id: "legal_docs",
    label: "DOZVOL & Beynəlxalq İcazələr",
    group: "legal",
    groupLabel: "Hüquq & Gömrük",
    service: "legal",
    anyPermissions: ["legal.permits.manage"],
    icon: Globe2,
  },
  {
    id: "legal_claims",
    label: "CMR İddialar & Zərər Aktı",
    group: "legal",
    groupLabel: "Hüquq & Gömrük",
    service: "legal",
    anyPermissions: ["legal.claims.manage", "legal.damage_act.create"],
    icon: Gavel,
  },

  // CRM & Satış
  {
    id: "crm_sales",
    label: "Müştərilər, Satış Qıfı & Təkliflər",
    group: "crm",
    groupLabel: "CRM & Satış",
    service: "crm",
    anyPermissions: ["crm.dashboard.view", "crm.client.create", "crm.client.manage", "crm.deals.manage", "crm.quote.create"],
    icon: Target,
  },
  {
    id: "crm_social",
    label: "Sosial Media & Aktivliklər",
    group: "crm",
    groupLabel: "CRM & Satış",
    service: "crm",
    anyPermissions: ["crm.social.inbox", "crm.social.campaigns", "crm.activities.manage"],
    icon: MessageCircle,
  },

  // Web Page
  {
    id: "web_studio",
    label: "Sayt Hazırlamaq (Landing Studio)",
    group: "webpage",
    groupLabel: "Web Page",
    service: "webpage",
    anyPermissions: ["webpage.dashboard.view", "webpage.site.create", "webpage.site.design", "webpage.site.ai_import"],
    icon: LayoutTemplate,
  },
  {
    id: "web_leads",
    label: "Sayt Müraciətləri",
    group: "webpage",
    groupLabel: "Web Page",
    service: "webpage",
    anyPermissions: ["webpage.leads.manage"],
    icon: Inbox,
  },

  // Sürücü Telegram Çatı
  {
    id: "telegram_drivers_chat",
    label: "Sürücülərlə Telegram Çatı",
    group: "telegram_chat",
    groupLabel: "Telegram Sürücü Çatı",
    service: "telegram",
    anyPermissions: [
      "telegram.chat.view",
      "telegram.chat.reply",
      "telegram.chat.voice",
      "telegram.chat.forward",
      "telegram.drivers.link",
      "telegram.bot.settings",
    ],
    icon: Send,
  },

  {
    id: "customer_tracking",
    label: "Müştəri Yük İzləmə (track.uyol.app)",
    group: "tracking",
    groupLabel: "Müştəri Yük İzləmə",
    service: "tracking",
    anyPermissions: [
      "tracking.cargos.view",
      "tracking.cargos.manage",
      "tracking.events.update",
      "tracking.settings.manage",
    ],
    icon: Compass,
  },

  // Modul Studiyası (No-Code ERP Builder — satılan/lisenziyalı servis)
  {
    id: "studio_builder",
    label: "Modul Studiyası",
    group: "custom",
    groupLabel: "Özəl Bölmələr",
    service: "studio",
    anyPermissions: [
      "studio.modules.view",
      "studio.modules.create",
      "studio.modules.edit",
      "studio.modules.permissions",
      "studio.modules.delete",
    ],
    icon: Blocks,
  },

  // Update Servisi (16-update — Logistika sisteminin yeni 2-hissəli UYOL ERP UI versiyası)
  {
    id: "upd_new",
    label: "Yeni Reys Açmaq",
    group: "update",
    groupLabel: "Update",
    service: "update",
    anyPermissions: ["logistics.trip.create"],
    icon: PlusCircle,
  },
  {
    id: "upd_trips",
    label: "Reysləri İdarə Etmək",
    group: "update",
    groupLabel: "Update",
    service: "update",
    anyPermissions: ["logistics.trip.manage", "logistics.trip.view_readonly"],
    icon: Route,
  },
  {
    id: "upd_tir",
    label: "TIR Carnet & DOZVOL",
    group: "update",
    groupLabel: "Update",
    service: "update",
    anyPermissions: ["logistics.tir.manage"],
    icon: BookOpen,
  },
  {
    id: "upd_fleet",
    label: "Avtopark & Sürücülər",
    group: "update",
    groupLabel: "Update",
    service: "update",
    anyPermissions: ["logistics.fleet.manage"],
    icon: Truck,
  },
  {
    id: "upd_refs",
    label: "Marşrutlar & Müştərilər",
    group: "update",
    groupLabel: "Update",
    service: "update",
    anyPermissions: ["logistics.refs.manage"],
    icon: Settings2,
  },
  {
    id: "upd_consolidation",
    label: "Yük Birləşdirmə & Dispetçer",
    group: "update",
    groupLabel: "Update",
    service: "update",
    anyPermissions: ["logistics.consolidation.manage", "logistics.dispatch.manage", "logistics.home.view"],
    icon: Layers,
  },
  {
    id: "upd_wms",
    label: "Anbar (WMS)",
    group: "update",
    groupLabel: "Update",
    service: "update",
    anyPermissions: ["logistics.wms.receive", "logistics.wms.dispatch"],
    icon: Warehouse,
  },
  {
    id: "upd_expenses",
    label: "Tariflər & Əlavə Xərclər",
    group: "update",
    groupLabel: "Update",
    service: "update",
    anyPermissions: ["logistics.expenses.manage", "logistics.rates.manage"],
    icon: Receipt,
  },
];

function CompanyAuthSyncBridge({
  onCompanyActivated,
}: {
  onCompanyActivated: (companyName: string, isUserSwitch: boolean) => void;
}) {
  const { activeCompanyId, activeCompany, companySwitchTick } = useCompanyContext();
  const lastSyncedRef = React.useRef<string>("");

  useEffect(() => {
    if (!activeCompanyId || activeCompanyId === "ALL") return;
    if (lastSyncedRef.current === activeCompanyId && companySwitchTick === 0) return;
    const isUserSwitch = companySwitchTick > 0 && lastSyncedRef.current !== "";
    lastSyncedRef.current = activeCompanyId;
    onCompanyActivated(activeCompany?.name || "", isUserSwitch);
  }, [activeCompanyId, activeCompany?.name, companySwitchTick, onCompanyActivated]);

  return null;
}

export default function UYolErpPlatformApp() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);

  const [activeArea, setActiveArea] = useState<AreaId>("home");
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [selectedMarketplaceServiceId, setSelectedMarketplaceServiceId] = useState<string | null>(null);
  const [businessBalance, setBusinessBalance] = useState<{ balance: number; currency: string; pending_count: number } | null>(null);
  const [balanceTopupFocusTick, setBalanceTopupFocusTick] = useState<number>(0);
  const [adminConfig, setAdminConfig] = useState<any>(null);
  const [logisticsSettings, setLogisticsSettings] = useState<any>(null);
  const [fx, setFx] = useState<any>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [licenseAlert, setLicenseAlert] = useState<{ service?: string; expiresAt?: string | null; message: string } | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [tablesOpen, setTablesOpen] = useState<boolean>(true);
  const [navEditMode, setNavEditMode] = useState<boolean>(false);
  const [customTableOrder, setCustomTableOrder] = useState<string[]>([]);
  const [hiddenTableIds, setHiddenTableIds] = useState<string[]>([]);
  const [draggedTableId, setDraggedTableId] = useState<string | null>(null);
  const [dragOverTableId, setDragOverTableId] = useState<string | null>(null);
  const [navHistory, setNavHistory] = useState<ErpNavHistoryEntry[]>([]);
  const [requestedSlide, setRequestedSlide] = useState<{ id: string; tick: number } | null>(null);
  const [requestedSplitView, setRequestedSplitView] = useState<SplitRequestedView | null>(null);
  const [customStudioModules, setCustomStudioModules] = useState<StudioModuleItem[]>([]);

  const [showDeadlineModal, setShowDeadlineModal] = useState(false);
  const [deadlineFeeDraft, setDeadlineFeeDraft] = useState("150");
  const [deadlineCurrDraft, setDeadlineCurrDraft] = useState("USD");
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [userMenuOpen]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  }, []);

  const loadBootstrap = useCallback(async (forceFx = false) => {
    try {
      const [admCfg, logSt, rates] = await Promise.all([
        apiFetch<any>("/api/v1/admin/config"),
        apiFetch<any>("/api/v1/logistics/settings").catch(() => null),
        apiFetch<any>(`/api/v1/admin/currencies?refresh=${forceFx}`).catch(() => null),
      ]);
      setAdminConfig(admCfg);
      if (logSt) {
        setLogisticsSettings(logSt);
        setDeadlineFeeDraft(String(logSt.default_daily_delay_fee ?? 150));
        setDeadlineCurrDraft(logSt.default_delay_fee_currency || "USD");
      }
      if (rates) {
        setFx({
          base_currency: rates.base_currency,
          source: rates.fx_source,
          is_live: rates.fx_is_live,
          rates_to_base: rates.rates_to_base,
          currencies: rates.currencies,
        });
      }
    } catch {
      // warmup
    }
  }, []);

  const loadAuth = useCallback(async (preserveLocation = false) => {
    const token = getAuthToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    try {
      const me = await apiFetch<any>("/api/v1/auth/me");
      const u = {
        ...(me.user || {}),
        allowed_services: me.allowed_services ?? me.user?.allowed_services ?? [],
        allowed_sections: me.allowed_sections ?? me.user?.allowed_sections ?? {},
        action_permissions: me.action_permissions ?? me.user?.action_permissions ?? [],
        service_licenses: me.service_licenses ?? me.user?.service_licenses ?? {},
      };
      setCurrentUser(u);
      setAuthChecked(true);

      // Default landing screen for EVERY role on initial load: Universal "Ana Səhifə"
      if (!preserveLocation) {
        setActiveArea("home");
        setActiveTab("overview");
      }
    } catch {
      clearAuthToken();
      router.replace("/login");
    }
  }, [router]);

  const handleCompanyActivated = useCallback(
    async (companyName: string, isUserSwitch: boolean) => {
      await loadAuth(true);
      if (isUserSwitch) {
        await loadBootstrap(false);
        if (companyName) {
          notify(`Aktiv şirkət dəyişdi: «${companyName}» — rol və icazələriniz bu şirkətə uyğun yeniləndi.`);
        }
      }
    },
    [loadAuth, loadBootstrap, notify]
  );

  const handleLogout = async () => {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    clearAuthToken();
    router.replace("/login");
  };

  useEffect(() => {
    loadAuth();
  }, [loadAuth]);

  useEffect(() => {
    if (authChecked) {
      loadBootstrap(false);
    }
  }, [authChecked, loadBootstrap]);

  useEffect(() => {
    const onBlocked = (ev: Event) => {
      const d = (ev as CustomEvent).detail || {};
      const msg = d.message || "Bu servis üçün biznesinizin aktiv giriş icazəsi yoxdur və ya 1 aylıq müddəti bitib.";
      setLicenseAlert({ service: d.service, expiresAt: d.expiresAt, message: msg });
      notify(msg);
    };
    window.addEventListener("uyol:license-blocked", onBlocked);
    return () => window.removeEventListener("uyol:license-blocked", onBlocked);
  }, [notify]);

  const financeEnabled = Boolean(adminConfig?.finance_service_enabled);
  const allowedServices: string[] = currentUser?.allowed_services || [];
  const serviceLicenses: Record<string, any> = currentUser?.service_licenses || {};
  const actionPermissions: string[] = currentUser?.action_permissions || [];
  const permSet = useMemo(() => new Set<string>(actionPermissions), [actionPermissions]);

  const isSuperAdmin = currentUser?.role_code === "super_admin";
  const isOwner = currentUser?.role_code === "owner" || currentUser?.account_tier === "business";
  const isPrivilegedOwner = isSuperAdmin || isOwner;

  const canAccessService = useCallback(
    (svcId: string) =>
      isSuperAdmin ||
      svcId === "documents" ||
      allowedServices.includes(svcId) ||
      (svcId === "logistics" && allowedServices.includes("road")) ||
      (svcId === "update" &&
        (allowedServices.includes("logistics") || allowedServices.includes("road"))) ||
      (svcId === "tracking" &&
        (allowedServices.includes("logistics") || allowedServices.includes("road")) &&
        serviceLicenses?.tracking?.enabled !== false &&
        !serviceLicenses?.tracking?.expired),
    [isSuperAdmin, allowedServices, serviceLicenses]
  );

  const hasPerm = useCallback(
    (key: string) => {
      if (isSuperAdmin) return true;
      return permSet.has(key);
    },
    [isSuperAdmin, permSet]
  );

  const hasAnyPerm = useCallback(
    (keys: string[]) => isSuperAdmin || keys.some((k) => permSet.has(k)),
    [isSuperAdmin, permSet]
  );

  // Balance & Deadline Tariff permissions (strictly Company Owner OR explicitly granted users!)
  const canViewBalance = isPrivilegedOwner || hasPerm("admin.balance.view") || hasPerm("admin.balance.topup");
  const canTopupBalance = isPrivilegedOwner || hasPerm("admin.balance.topup");
  const canViewDeadlineTariff =
    (isPrivilegedOwner || hasPerm("logistics.deadline.manage")) &&
    (canAccessService("logistics") || canAccessService("update"));

  const canManageAccounts = Boolean(
    isPrivilegedOwner ||
      currentUser?.permissions?.can_manage_employees ||
      hasAnyPerm(["admin.users.view", "admin.users.create", "admin.users.edit", "admin.roles.view", "admin.roles.edit"])
  );

  const canShowAdmin = Boolean(
    isPrivilegedOwner ||
      currentUser?.is_admin ||
      actionPermissions.some((k) => k.startsWith("admin."))
  );

  const loadBusinessBalance = useCallback(async () => {
    if (!canViewBalance) {
      setBusinessBalance(null);
      return;
    }
    try {
      const res = await apiFetch<any>("/api/v1/admin/balance?limit=1");
      setBusinessBalance({
        balance: Number(res.balance ?? 0),
        currency: res.currency || "AZN",
        pending_count: Number(res.pending_count ?? 0),
      });
    } catch {
      // ignore
    }
  }, [canViewBalance]);

  useEffect(() => {
    if (authChecked && canViewBalance) {
      loadBusinessBalance();
    }
  }, [authChecked, canViewBalance, loadBusinessBalance]);

  const loadStudioModules = useCallback(async () => {
    if (!canAccessService("studio")) {
      setCustomStudioModules([]);
      return;
    }
    try {
      const res = await apiFetch<any>("/api/v1/studio/modules");
      setCustomStudioModules(res?.modules || []);
    } catch {
      setCustomStudioModules([]);
    }
  }, [canAccessService]);

  useEffect(() => {
    if (authChecked && canAccessService("studio")) {
      loadStudioModules();
    }
  }, [authChecked, canAccessService, loadStudioModules]);

  const financeRole =
    isPrivilegedOwner || currentUser?.role_code === "company_admin"
      ? "finance_admin"
      : currentUser?.role_code === "accountant"
        ? "accountant"
        : "operations_manager";

  // 1. ADMIN TABS (filtered by granular admin.* permissions)
  const adminTabs = useMemo(
    () =>
      [
        ...(isPrivilegedOwner || hasPerm("admin.notifications.view")
          ? [{ id: "notifications", label: "Bildirişlər", icon: Bell }]
          : []),
        ...(canManageAccounts
          ? [{ id: "accounts", label: "Hesablar & Rollar", icon: KeyRound }]
          : []),
        ...(isPrivilegedOwner || hasPerm("admin.companies.manage")
          ? [{ id: "companies", label: "Şirkətlərim", icon: Building2 }]
          : []),
        ...(isPrivilegedOwner || hasPerm("admin.companies.user_scope") || hasPerm("admin.companies.manage") || canManageAccounts
          ? [{ id: "company_access", label: "Şirkət Giriş Kartları", icon: IdCard }]
          : []),
        ...(isPrivilegedOwner || hasAnyPerm(["admin.recycle_bin.view", "admin.recycle_bin.restore", "admin.recycle_bin.purge"])
          ? [{ id: "recycle_bin", label: "Səbət (7 gün)", icon: Trash2 }]
          : []),
        ...(canViewBalance ? [{ id: "balance", label: "Balans", icon: Wallet }] : []),
        ...(isPrivilegedOwner || hasPerm("admin.services.view")
          ? [{ id: "services", label: "Servislər", icon: Store }]
          : []),
        ...((isPrivilegedOwner || hasPerm("admin.currencies.manage")) && !financeEnabled
          ? [{ id: "valyuta", label: "Valyuta", icon: Coins }]
          : []),
        ...(isPrivilegedOwner || hasPerm("admin.audit_logs.view")
          ? [{ id: "logs", label: "Audit Logları", icon: ShieldCheck }]
          : []),
      ],
    [isPrivilegedOwner, hasPerm, canManageAccounts, canViewBalance, financeEnabled]
  );

  // 2. E-POÇT TABS
  const emailTabs = useMemo(
    () =>
      [
        { id: "inbox", label: "Poçt Qutusu (Webmail)", icon: Mail },
        { id: "scheduled", label: "Planlı & Avtomatik E-mail", icon: CalendarClock },
        ...(isPrivilegedOwner || hasPerm("email.templates.manage")
          ? [{ id: "templates", label: "Şablonlar & İmza", icon: FileText }]
          : []),
        ...(isPrivilegedOwner || hasPerm("email.domains.manage")
          ? [{ id: "domains", label: "Domenlər & Poçt Qutuları", icon: Globe2 }]
          : []),
      ],
    [isPrivilegedOwner, hasPerm]
  );

  // 3. TAPŞIRIQLAR TABS (fixed service)
  const tasksTabs = useMemo(() => {
    if (!canAccessService("tasks")) return [];
    return [
      ...(isPrivilegedOwner || hasPerm("tasks.kanban.manage")
        ? [{ id: "kanban", label: "Kanban & Tapşırıqlar", icon: Kanban }]
        : []),
      ...(isPrivilegedOwner || hasPerm("tasks.chat.use")
        ? [{ id: "chat", label: "Komanda Çatı & Qruplar", icon: MessageCircle }]
        : []),
      ...(isPrivilegedOwner || hasPerm("tasks.calendar.view")
        ? [{ id: "calendar", label: "Təqvim", icon: Calendar }]
        : []),
      ...(isPrivilegedOwner || hasPerm("tasks.reports.view")
        ? [{ id: "reports", label: "Hesabatlar", icon: FileBarChart }]
        : []),
      ...(isPrivilegedOwner || hasPerm("tasks.settings.manage")
        ? [{ id: "settings", label: "Parametrlər", icon: Settings2 }]
        : []),
    ];
  }, [canAccessService, isPrivilegedOwner, hasPerm]);

  // 4. Task-First pages derived strictly from atomic permissions + active licenses
  //    Also shows a non-Logistics page if the user has ONLY its embedded table-view permission!
  const canViewTable = useCallback(
    (tableId: string): boolean => {
      const tb = READ_ONLY_TABLES.find((t) => t.id === tableId);
      if (!tb) return false;
      if (!canAccessService(tb.service)) return false;
      if (isPrivilegedOwner) return true;
      if (hasPerm(tb.permission)) return true;
      if (tb.anyPermissions && hasAnyPerm(tb.anyPermissions)) return true;
      return false;
    },
    [canAccessService, isPrivilegedOwner, hasPerm, hasAnyPerm]
  );

  const visibleTaskPages = useMemo(
    () =>
      TASK_PAGES.filter((tp) => {
        if (!canAccessService(tp.service)) return false;
        if (hasAnyPerm(tp.anyPermissions)) return true;
        const embeddedTbls = PAGE_EMBEDDED_TABLES[`work:${tp.id}`];
        return Boolean(embeddedTbls && embeddedTbls.some((tid) => canViewTable(tid)));
      }),
    [canAccessService, hasAnyPerm, canViewTable]
  );

  // Per-company live access guard: if switching companies revokes access to the currently open work/admin page, redirect cleanly to Home
  useEffect(() => {
    if (!authChecked || !currentUser) return;
    if (activeArea === "work" && !activeTab.startsWith("custom:")) {
      const stillAllowed = visibleTaskPages.some((tp) => tp.id === activeTab);
      if (!stillAllowed) {
        const lostPage = TASK_PAGES.find((tp) => tp.id === activeTab);
        setActiveArea("home");
        setActiveTab("overview");
        if (lostPage) {
          notify(`Seçilmiş şirkətdə «${lostPage.label}» bölməsinə icazəniz yoxdur — Ana səhifəyə yönləndirildiniz.`);
        }
      }
    } else if (activeArea === "admin" && !canShowAdmin) {
      setActiveArea("home");
      setActiveTab("overview");
      notify("Seçilmiş şirkətdə Admin bölməsinə icazəniz yoxdur — Ana səhifəyə yönləndirildiniz.");
    }
  }, [authChecked, currentUser, activeArea, activeTab, visibleTaskPages, canShowAdmin, notify]);

  // 5. Accessible DB tables (for embedded Cədvəl tabs & Logistics table links)
  const visibleTables = useMemo(
    () => READ_ONLY_TABLES.filter((tb) => canViewTable(tb.id)),
    [canViewTable]
  );

  const canAccessDrive = useMemo(
    () =>
      isPrivilegedOwner ||
      hasAnyPerm([
        "documents.vault.view",
        "documents.vault.read",
        "documents.vault.upload",
        "documents.vault.edit",
        "documents.vault.download",
        "documents.vault.delete",
        "documents.folders.manage",
        "documents.vault.link_tables",
        "documents.vault.share",
        "documents.vault.restore",
      ]),
    [isPrivilegedOwner, hasAnyPerm]
  );

  const drivePermissionsObj = useMemo(
    () => ({
      canRead: isPrivilegedOwner || hasPerm("documents.vault.read"),
      canUpload: isPrivilegedOwner || hasPerm("documents.vault.upload"),
      canEdit: isPrivilegedOwner || hasPerm("documents.vault.edit"),
      canDownload: isPrivilegedOwner || hasPerm("documents.vault.download"),
      canDelete: isPrivilegedOwner || hasPerm("documents.vault.delete"),
      canManageFolders: isPrivilegedOwner || hasPerm("documents.folders.manage"),
      canLinkTables: isPrivilegedOwner || hasPerm("documents.vault.link_tables"),
      canShare: isPrivilegedOwner || hasPerm("documents.vault.share"),
      canRestore: isPrivilegedOwner || hasPerm("documents.vault.restore"),
    }),
    [isPrivilegedOwner, hasPerm]
  );

  const openGlobalDrive = useCallback(() => {
    setActiveArea("tables");
    setActiveTab("documents_vault");
    setMobileMenu(false);
  }, []);

  // 6. STATİSTİKA TABS
  const analyticsTabs = useMemo(() => {
    if (!canAccessService("analytics")) return [];
    return [
      ...(isPrivilegedOwner || hasPerm("analytics.dashboard.view")
        ? [{ id: "dashboard", label: "Əsas Ekran (BI)", icon: PieChart }]
        : []),
      ...(isPrivilegedOwner || hasPerm("analytics.export.use")
        ? [{ id: "export", label: "Excel & PDF İxrac", icon: Download }]
        : []),
      ...(isPrivilegedOwner || hasPerm("admin.audit_logs.view")
        ? [{ id: "legacy_stats", label: "Əməliyyat Xülasəsi", icon: BarChart3 }]
        : []),
    ];
  }, [canAccessService, isPrivilegedOwner, hasPerm]);

  // Unified flat navigation list (NO service-name headers; user-reorderable in Edit mode)
  const navStorageSuffix = useMemo(
    () => String(currentUser?.id || currentUser?.email || "default"),
    [currentUser?.id, currentUser?.email]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedTbl = window.localStorage.getItem(`uyol_tables_order_v1_${navStorageSuffix}`);
      if (savedTbl) {
        const parsed = JSON.parse(savedTbl);
        if (Array.isArray(parsed)) setCustomTableOrder(parsed.map(String));
      } else {
        setCustomTableOrder([]);
      }
      const savedHiddenTbl = window.localStorage.getItem(`uyol_tables_hidden_v1_${navStorageSuffix}`);
      if (savedHiddenTbl) {
        const parsedH = JSON.parse(savedHiddenTbl);
        setHiddenTableIds(Array.isArray(parsedH) ? parsedH.map(String) : []);
      } else {
        setHiddenTableIds([]);
      }
    } catch {
      // ignore storage errors
    }
  }, [navStorageSuffix]);

  const flatNavItems = useMemo(() => {
    const workGroupColors: Record<string, string> = {
      logistics: "#DDF32C",
      finance: "#34D399",
      hr: "#FBBF24",
      legal: "#FB7185",
      crm: "#FB923C",
      webpage: "#22D3EE",
      telegram_chat: "#38BDF8",
      tracking: "#22D3EE",
      custom: "#38BDF8",
      update: "#22D3EE",
    };

    const items: Array<{
      key: string;
      area: AreaId;
      tab: string;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      iconColorClass?: string;
      dividerBefore?: boolean;
      defaultGroup?: { id: string; name: string; color: string };
    }> = [];

    if (canShowAdmin) {
      for (const t of adminTabs) {
        items.push({
          key: `admin:${t.id}`,
          area: "admin",
          tab: t.id,
          label: t.label,
          icon: t.icon,
          defaultGroup: { id: "def_admin", name: "Admin", color: "#DDF32C" },
        });
      }
    }
    for (const t of emailTabs) {
      items.push({
        key: `email:${t.id}`,
        area: "email",
        tab: t.id,
        label: t.label,
        icon: t.icon,
        defaultGroup: { id: "def_email", name: "E-poçt", color: "#38BDF8" },
      });
    }
    for (const t of tasksTabs) {
      items.push({
        key: `tasks:${t.id}`,
        area: "tasks",
        tab: t.id,
        label: t.label,
        icon: t.icon,
        defaultGroup: { id: "def_tasks", name: "Tapşırıqlar & Çat", color: "#A78BFA" },
      });
    }
    for (const tp of visibleTaskPages) {
      items.push({
        key: `work:${tp.id}`,
        area: "work",
        tab: tp.id,
        label: tp.label,
        icon: tp.icon,
        defaultGroup: {
          id: `def_${tp.group}`,
          name: tp.groupLabel,
          color: workGroupColors[tp.group] || "#DDF32C",
        },
      });
    }
    // Dynamic custom ERP modules created in Modul Studiyası (filtered by backend role permissions!)
    for (const mod of customStudioModules) {
      if (!mod?.my_permissions?.can_view) continue;
      const gInfo = getStudioNavGroupInfo(mod.nav_group);
      items.push({
        key: `work:studio_mod:${mod.id}`,
        area: "work",
        tab: `studio_mod:${mod.id}`,
        label: mod.name,
        icon: getStudioIcon(mod.icon),
        defaultGroup: {
          id: `def_${gInfo.id}`,
          name: gInfo.label,
          color: gInfo.color,
        },
      });
    }
    for (const t of analyticsTabs) {
      items.push({
        key: `analytics:${t.id}`,
        area: "analytics",
        tab: t.id,
        label: t.label,
        icon: t.icon,
        defaultGroup: { id: "def_analytics", name: "Statistika", color: "#A78BFA" },
      });
    }
    // Standalone Sənədlər & Fayllar (UYOL Drive) — kept as its own page; DB tables live inside their own pages!
    if (canAccessDrive) {
      items.push({
        key: "tables:documents_vault",
        area: "tables",
        tab: "documents_vault",
        label: "Sənədlər & Fayllar",
        icon: FolderArchive,
        iconColorClass: "text-[#34D399]",
      });
    }
    return items;
  }, [canShowAdmin, adminTabs, emailTabs, tasksTabs, visibleTaskPages, customStudioModules, analyticsTabs, canAccessDrive]);

  const orderedTables = useMemo(() => {
    if (!customTableOrder.length) return visibleTables;
    const rank = new Map(customTableOrder.map((k, i) => [k, i]));
    return [...visibleTables].sort((a, b) => {
      const ra = rank.has(a.id) ? (rank.get(a.id) as number) : 99999;
      const rb = rank.has(b.id) ? (rank.get(b.id) as number) : 99999;
      return ra - rb;
    });
  }, [visibleTables, customTableOrder]);

  const persistTableOrder = useCallback(
    (nextIds: string[]) => {
      setCustomTableOrder(nextIds);
      try {
        window.localStorage.setItem(`uyol_tables_order_v1_${navStorageSuffix}`, JSON.stringify(nextIds));
      } catch {
        // ignore
      }
    },
    [navStorageSuffix]
  );

  const moveTableItem = useCallback(
    (fromId: string, toIdOrDelta: string | number) => {
      const ids = orderedTables.map((t) => t.id);
      const fromIdx = ids.indexOf(fromId);
      if (fromIdx < 0) return;
      const toIdx =
        typeof toIdOrDelta === "number" ? fromIdx + toIdOrDelta : ids.indexOf(toIdOrDelta);
      if (toIdx < 0 || toIdx >= ids.length || toIdx === fromIdx) return;
      const next = [...ids];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      persistTableOrder(next);
    },
    [orderedTables, persistTableOrder]
  );

  const toggleHideTable = useCallback(
    (tblId: string) => {
      setHiddenTableIds((prev) => {
        const next = prev.includes(tblId) ? prev.filter((x) => x !== tblId) : [...prev, tblId];
        try {
          window.localStorage.setItem(`uyol_tables_hidden_v1_${navStorageSuffix}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [navStorageSuffix]
  );

  const resetCustomTables = useCallback(() => {
    setCustomTableOrder([]);
    setHiddenTableIds([]);
    try {
      window.localStorage.removeItem(`uyol_tables_order_v1_${navStorageSuffix}`);
      window.localStorage.removeItem(`uyol_tables_hidden_v1_${navStorageSuffix}`);
    } catch {
      // ignore
    }
  }, [navStorageSuffix]);

  // Granular Road permissions passed into the upgraded 6-page Road engine
  const roadEnginePerms = useMemo(() => {
    const p: string[] = [];
    if (isPrivilegedOwner || hasPerm("logistics.trip.manage") || hasPerm("logistics.trip.view_readonly")) {
      p.push("trips_all");
    }
    if (isPrivilegedOwner || hasPerm("logistics.trip.create")) p.push("trip_new");
    if (isPrivilegedOwner || hasPerm("logistics.tir.manage")) p.push("tir");
    if (isPrivilegedOwner || hasPerm("logistics.fleet.manage")) p.push("avtopark");
    if (isPrivilegedOwner || hasPerm("logistics.refs.manage")) p.push("soraqca");
    if (!isPrivilegedOwner && hasPerm("logistics.trip.view_readonly") && !hasPerm("logistics.trip.manage")) {
      p.push("trip_ro");
    }
    return p;
  }, [isPrivilegedOwner, hasPerm]);

  const isRoadReadOnly =
    !isPrivilegedOwner && hasPerm("logistics.trip.view_readonly") && !hasPerm("logistics.trip.manage");

  const currencies = fx?.currencies || DEFAULT_CURRENCIES;
  const baseCurrency = adminConfig?.base_currency || fx?.base_currency || "AZN";

  // Build in-page Carousel slides for the currently selected task page ("1 Tapşırıq = 1 Səhifə")
  const activeTaskDef = useMemo(
    () => (activeArea === "work" ? visibleTaskPages.find((t) => t.id === activeTab) || null : null),
    [activeArea, activeTab, visibleTaskPages]
  );

  const activeStudioModule = useMemo(() => {
    if (activeArea !== "work" || !activeTab.startsWith("studio_mod:")) return null;
    const modId = activeTab.slice("studio_mod:".length);
    return customStudioModules.find((m) => m.id === modId) || null;
  }, [activeArea, activeTab, customStudioModules]);

  const isCurrentTaskRoad = Boolean(activeArea === "work" && activeTaskDef?.roadTab);

  const selectedMarketplaceSvc =
    activeArea === "admin" && activeTab === "services"
      ? getServiceCatalogItem(selectedMarketplaceServiceId)
      : undefined;

  const activeTitle = useMemo(() => {
    if (activeArea === "home") return "Ana Səhifə";
    if (activeArea === "__profile__") return "Mənim Hesabım & Təhlükəsizlik";
    if (activeArea === "__notifications__") return "Bildirişlər";
    if (activeArea === "admin") {
      if (selectedMarketplaceSvc) return `Admin · Servislər · ${selectedMarketplaceSvc.name}`;
      return `Admin · ${adminTabs.find((t) => t.id === activeTab)?.label || "İdarəetmə"}`;
    }
    if (activeArea === "email") {
      return `E-poçt · ${emailTabs.find((t) => t.id === activeTab)?.label || "Poçt Qutusu"}`;
    }
    if (activeArea === "tasks") {
      return `Tapşırıqlar · ${tasksTabs.find((t) => t.id === activeTab)?.label || "Kanban"}`;
    }
    if (activeArea === "work") {
      if (activeStudioModule) return activeStudioModule.name;
      return activeTaskDef ? activeTaskDef.label : "İşlərim";
    }
    if (activeArea === "tables") {
      if (activeTab === "documents_vault") return "Sənədlər & Fayllar (UYOL Drive)";
      const tb = visibleTables.find((x) => x.id === activeTab);
      return tb ? `Məlumat Bazası · ${tb.label}` : "Məlumat Bazası";
    }
    if (activeArea === "analytics") {
      return `Statistika · ${analyticsTabs.find((t) => t.id === activeTab)?.label || "BI Paneli"}`;
    }
    return "UYOL ERP";
  }, [activeArea, activeTab, selectedMarketplaceSvc, adminTabs, emailTabs, tasksTabs, activeTaskDef, visibleTables, analyticsTabs]);

  const canNavigateTo = useCallback(
    (target: ErpNavTarget): boolean => {
      if (target.area === "admin") return canShowAdmin && adminTabs.some((t) => t.id === target.tab);
      if (target.area === "email") return emailTabs.some((t) => t.id === target.tab);
      if (target.area === "tasks") return tasksTabs.some((t) => t.id === target.tab);
      if (target.area === "analytics") return analyticsTabs.some((t) => t.id === target.tab);
      if (target.area === "tables") {
        if (target.tab === "documents_vault") return canAccessDrive;
        return visibleTables.some((tb) => tb.id === target.tab);
      }
      if (target.area === "work") {
        if (target.tab.startsWith("studio_mod:")) {
          const mid = target.tab.slice("studio_mod:".length);
          return customStudioModules.some((m) => m.id === mid);
        }
        return visibleTaskPages.some((tp) => tp.id === target.tab);
      }
      return false;
    },
    [canShowAdmin, adminTabs, emailTabs, tasksTabs, analyticsTabs, canAccessDrive, visibleTables, visibleTaskPages, customStudioModules]
  );

  const navigateTo = useCallback(
    (target: ErpNavTarget) => {
      if (!canNavigateTo(target)) return;

      // Smart redirect: non-Logistics table links open directly inside their host page's [Cədvəl hissəsi]!
      let resolvedArea: ErpNavArea = target.area;
      let resolvedTab: string = target.tab;
      let nextSplitView: SplitRequestedView | null = null;

      if (target.area === "tables" && target.tab !== "documents_vault") {
        const host = EMBEDDED_TABLE_HOST_MAP[target.tab];
        if (host) {
          resolvedArea = host.area;
          resolvedTab = host.tab;
          nextSplitView = { mode: "tables", tableId: target.tab, tick: Date.now() };
        }
      }

      const isStandardArea =
        activeArea === "admin" ||
        activeArea === "email" ||
        activeArea === "tasks" ||
        activeArea === "work" ||
        activeArea === "tables" ||
        activeArea === "analytics";
      if (isStandardArea && (resolvedArea !== activeArea || resolvedTab !== activeTab)) {
        setNavHistory((prev) => [
          ...prev.slice(-19),
          { area: activeArea as ErpNavArea, tab: activeTab, title: activeTitle },
        ]);
      }
      setActiveArea(resolvedArea);
      setActiveTab(resolvedTab);
      setRequestedSplitView(nextSplitView);
      if (target.slide) {
        setRequestedSlide({ id: target.slide, tick: Date.now() });
      } else {
        setRequestedSlide(null);
      }
      if (resolvedArea === "admin" && resolvedTab === "services") {
        setSelectedMarketplaceServiceId(null);
      }
      setMobileMenu(false);
    },
    [canNavigateTo, activeArea, activeTab, activeTitle]
  );

  const goBack = useCallback(() => {
    setNavHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setActiveArea(last.area);
      setActiveTab(last.tab);
      setRequestedSlide(last.slide ? { id: last.slide, tick: Date.now() } : null);
      setMobileMenu(false);
      return prev.slice(0, -1);
    });
  }, []);

  const previousEntry = navHistory.length > 0 ? navHistory[navHistory.length - 1] : null;

  const navCtxValue = useMemo(
    () => ({ navigateTo, canNavigateTo, goBack, previousEntry }),
    [navigateTo, canNavigateTo, goBack, previousEntry]
  );

  const allowedRoadErpTargets = useMemo(() => {
    const candidates: Array<[string, ErpNavTarget]> = [
      ["tables:trips", { area: "tables", tab: "trips" }],
      ["tables:fleet", { area: "tables", tab: "fleet" }],
      ["tables:tir", { area: "tables", tab: "tir" }],
      ["tables:permits", { area: "tables", tab: "permits" }],
      ["tables:routes", { area: "tables", tab: "routes" }],
      ["tables:expenses", { area: "tables", tab: "expenses" }],
      ["tables:clients", { area: "tables", tab: "clients" }],
      ["tables:invoices", { area: "tables", tab: "invoices" }],
      ["tables:documents_vault", { area: "tables", tab: "documents_vault" }],
      ["work:log_expenses", { area: "work", tab: "log_expenses" }],
      ["work:log_wms", { area: "work", tab: "log_wms" }],
      ["work:log_consolidation", { area: "work", tab: "log_consolidation" }],
      ["work:customer_tracking", { area: "work", tab: "customer_tracking" }],
      ["work:fin_trips", { area: "work", tab: "fin_trips" }],
      ["work:fin_invoices", { area: "work", tab: "fin_invoices" }],
      ["work:fin_treasury:fleet", { area: "work", tab: "fin_treasury", slide: "fleet" }],
      ["work:hr_docs:driver_docs", { area: "work", tab: "hr_docs", slide: "driver_docs" }],
      ["work:legal_docs", { area: "work", tab: "legal_docs" }],
      ["work:legal_customs", { area: "work", tab: "legal_customs" }],
      ["work:crm_sales", { area: "work", tab: "crm_sales" }],
      ["work:telegram_drivers_chat", { area: "work", tab: "telegram_drivers_chat" }],
    ];
    return candidates.filter(([, tgt]) => canNavigateTo(tgt)).map(([k]) => k);
  }, [canNavigateTo]);

  const canOpenTaskPage = useCallback(
    (taskPageId: string) =>
      taskPageId === "documents_vault" ? canAccessDrive : visibleTaskPages.some((tp) => tp.id === taskPageId),
    [canAccessDrive, visibleTaskPages]
  );

  const openTaskPage = useCallback(
    (taskPageId: string) => {
      if (taskPageId === "documents_vault") {
        navigateTo({ area: "tables", tab: "documents_vault" });
        return;
      }
      navigateTo({ area: "work", tab: taskPageId });
    },
    [navigateTo]
  );

  const renderNonRoadTaskPage = (taskId: string): React.ReactNode => {
    switch (taskId) {
      case "log_consolidation":
        return <ConsolidationAndDispatchWorkspace />;
      case "log_wms":
        return (
          <WmsAndRatesWorkspace
            mode="wms"
            currencies={currencies}
            baseCurrency={baseCurrency}
            onNotify={notify}
          />
        );
      case "log_expenses": {
        const slides: CarouselSlide[] = [];
        if (hasPerm("logistics.expenses.manage")) {
          slides.push({
            id: "expenses",
            label: "Əlavə Daşıma Xərcləri",
            description: "Gözləmə, cərimə və əlavə yol xərcləri",
            render: () => (
              <GlobalExpensesWorkspace
                currencies={currencies}
                baseCurrency={baseCurrency}
                onNotify={notify}
              />
            ),
          });
        }
        if (hasPerm("logistics.rates.manage")) {
          slides.push({
            id: "rates",
            label: "Daşıyıcı Tarifləri",
            description: "İstiqamətlər üzrə qiymət cədvəlləri",
            render: () => (
              <WmsAndRatesWorkspace
                mode="rates"
                currencies={currencies}
                baseCurrency={baseCurrency}
                onNotify={notify}
              />
            ),
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "fin_overview": {
        const slides: CarouselSlide[] = [];
        if (hasPerm("finance.dashboard.view")) {
          slides.push({
            id: "dash",
            label: "Maliyyə Paneli",
            description: "Gəlir, xərc və pul axını xülasəsi",
            render: () => (
              <FinanceDashboardView
                role={financeRole}
                onNavigate={(tb) => {
                  if (tb === "trips") navigateTo({ area: "work", tab: "fin_trips" });
                  else if (tb === "invoices") navigateTo({ area: "work", tab: "fin_invoices" });
                  else if (tb === "arap") navigateTo({ area: "work", tab: "fin_arap" });
                  else if (tb === "treasury") navigateTo({ area: "work", tab: "fin_treasury", slide: "treasury" });
                  else if (tb === "fleet") navigateTo({ area: "work", tab: "fin_treasury", slide: "fleet" });
                  else if (tb === "fx1c") navigateTo({ area: "work", tab: "fin_treasury", slide: "fx1c" });
                  else if (tb === "company_pnl") navigateTo({ area: "work", tab: "fin_overview", slide: "company_pnl" });
                }}
              />
            ),
          });
        }
        if (hasPerm("finance.company_pnl.view")) {
          slides.push({
            id: "company_pnl",
            label: "Şirkət P&L & Paylar",
            description: "Ümumi mənfəət və təsisçi payları",
            render: () => <FinanceCompanyPnlView role={financeRole} onNotify={notify} />,
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "fin_trips":
        return <FinanceTripPnlView role={financeRole} onNotify={notify} />;
      case "fin_invoices":
        return <FinanceInvoicesView role={financeRole} onNotify={notify} />;
      case "fin_arap":
        return <FinanceArApView role={financeRole} onNotify={notify} />;
      case "fin_treasury": {
        const slides: CarouselSlide[] = [];
        if (hasAnyPerm(["finance.bank.import", "finance.cash.manage"])) {
          slides.push({
            id: "treasury",
            label: "Bank, Kassa & Ödəniş Təqvimi",
            description: "Bank çıxarışı və kassa hərəkətləri",
            render: () => <FinanceTreasuryView role={financeRole} onNotify={notify} />,
          });
        }
        if (hasPerm("finance.fleet_costs.manage")) {
          slides.push({
            id: "fleet",
            label: "Avtopark & Yanacaq Xərcləri",
            description: "Avtopark maliyyə uçotu",
            render: () => <FinanceFleetFinanceView role={financeRole} onNotify={notify} />,
          });
        }
        if (hasAnyPerm(["finance.fx.manage", "finance.export_1c"])) {
          slides.push({
            id: "fx1c",
            label: "Məzənnə, 1C & Mühasibat Jurnalı",
            description: "Valyuta fərqləri və 1C ixracı",
            render: () => <FinanceFxAnd1cView role={financeRole} onNotify={notify} />,
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "hr_hiring": {
        const slides: CarouselSlide[] = [];
        if (hasAnyPerm(["hr.employee.view", "hr.employee.hire", "hr.employee.edit", "hr.employee.terminate"])) {
          slides.push({
            id: "employees",
            label: "Əməkdaş Kartları & İşdən Çıxarma",
            description: "İşə qəbul, redaktə və ştat idarəetməsi",
            render: () => <HrEmployeesView onNotify={notify} />,
          });
        }
        if (hasAnyPerm(["hr.vacancy.create", "hr.safety.manage"])) {
          slides.push({
            id: "recruitment",
            label: "Vakansiyalar & SƏTƏM",
            description: "Yeni vakansiya açmaq və namizədlər",
            render: () => <HrRecruitmentAndSafetyView onNotify={notify} />,
          });
        }
        if (hasPerm("hr.dashboard.view")) {
          slides.push({
            id: "dashboard",
            label: "HR İcmal",
            description: "Kadr statistikası və sənəd xəbərdarlıqları",
            render: () => (
              <HrDashboardView
                onNavigate={(tb) => {
                  if (tb === "employees") navigateTo({ area: "work", tab: "hr_hiring", slide: "employees" });
                  else if (tb === "recruitment") navigateTo({ area: "work", tab: "hr_hiring", slide: "recruitment" });
                  else if (tb === "payroll") navigateTo({ area: "work", tab: "hr_payroll" });
                  else if (tb === "attendance") navigateTo({ area: "work", tab: "hr_attendance", slide: "attendance" });
                  else if (tb === "leaves") navigateTo({ area: "work", tab: "hr_attendance", slide: "leaves" });
                  else if (tb === "birthdays") navigateTo({ area: "work", tab: "hr_attendance", slide: "birthdays" });
                  else if (tb === "drivers") navigateTo({ area: "work", tab: "hr_docs", slide: "driver_docs" });
                  else if (tb === "contracts") navigateTo({ area: "work", tab: "hr_docs", slide: "hr_contracts" });
                }}
              />
            ),
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "hr_payroll":
        return <SalaryManagementWorkspace onNotify={notify} />;
      case "hr_attendance": {
        const slides: CarouselSlide[] = [];
        if (hasPerm("hr.attendance.manage")) {
          slides.push({
            id: "attendance",
            label: "Davamiyyət & AETR",
            description: "İş saatları və sürücü AETR nəzarəti",
            render: () => <HrAttendanceView onNotify={notify} />,
          });
        }
        if (hasPerm("hr.leaves.manage")) {
          slides.push({
            id: "leaves",
            label: "Məzuniyyət & Ezamiyyət",
            description: "Məzuniyyət və ezamiyyət əmrləri",
            render: () => <HrLeavesView onNotify={notify} />,
          });
        }
        if (hasPerm("hr.birthdays.view")) {
          slides.push({
            id: "birthdays",
            label: "Ad Günləri Təqvimi",
            description: "Yaxınlaşan əməkdaş ad günləri",
            render: () => <HrBirthdaysView onNotify={notify} />,
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "hr_docs": {
        const slides: CarouselSlide[] = [];
        if (hasPerm("hr.driver_docs.manage")) {
          slides.push({
            id: "driver_docs",
            label: "Sürücü Sənədləri & Viza",
            description: "Vəsiqə, pasport, viza və sığorta arxivi",
            render: () => <HrDriversComplianceView onNotify={notify} />,
          });
        }
        if (hasPerm("hr.contract.create")) {
          slides.push({
            id: "hr_contracts",
            label: "Əmək Müqavilələri",
            description: "İşçilərlə əmək müqavilələrinin hazırlanması",
            render: () => <HrContractsView onNotify={notify} />,
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "legal_contracts": {
        const slides: CarouselSlide[] = [];
        if (hasAnyPerm(["legal.contract.create", "legal.contract.manage"])) {
          slides.push({
            id: "contracts",
            label: "Müqavilələr Mərkəzi",
            description: "Şirkətin bütün müqavilələri",
            render: () => <LegalContractsHubView onNotify={notify} />,
          });
        }
        if (hasPerm("legal.templates.manage")) {
          slides.push({
            id: "templates",
            label: "Şablon Studiyası",
            description: "Avtomatik doldurulan müqavilə şablonları",
            render: () => <LegalTemplatesBuilderView onNotify={notify} />,
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "legal_customs": {
        const slides: CarouselSlide[] = [];
        if (hasPerm("legal.customs.declare")) {
          slides.push({
            id: "customs",
            label: "Gömrük (DGK) Bəyannamələri",
            description: "İdxal, ixrac və tranzit bəyannamələri",
            render: () => <LegalCustomsView onNotify={notify} />,
          });
        }
        if (hasPerm("legal.dashboard.view")) {
          slides.push({
            id: "legal_dash",
            label: "Hüquq & Gömrük İcmalı",
            description: "Ümumi gömrük və hüquq göstəriciləri",
            render: () => (
              <LegalDashboardView
                onNavigate={(tb) => {
                  if (tb === "contracts") navigateTo({ area: "work", tab: "legal_contracts", slide: "contracts" });
                  else if (tb === "templates") navigateTo({ area: "work", tab: "legal_contracts", slide: "templates" });
                  else if (tb === "customs") navigateTo({ area: "work", tab: "legal_customs", slide: "customs" });
                  else if (tb === "permits") navigateTo({ area: "work", tab: "legal_docs" });
                  else if (tb === "documents") navigateTo({ area: "tables", tab: "documents_vault" });
                  else if (tb === "claims") navigateTo({ area: "work", tab: "legal_claims", slide: "claims" });
                  else if (tb === "damage_signing") navigateTo({ area: "work", tab: "legal_claims", slide: "damage_act" });
                }}
              />
            ),
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "legal_docs": {
        return <LegalPermitsView onNotify={notify} />;
      }
      case "legal_claims": {
        const slides: CarouselSlide[] = [];
        if (hasPerm("legal.claims.manage")) {
          slides.push({
            id: "claims",
            label: "Yük İddiaları (CMR)",
            description: "CMR zərər və gecikmə iddiaları",
            render: () => <LegalClaimsView onNotify={notify} />,
          });
        }
        if (hasPerm("legal.damage_act.create")) {
          slides.push({
            id: "damage_act",
            label: "Zərər Aktı & İmza",
            description: "Zərər aktı tərtibatı və imzalama",
            render: () => <LegalDamageAndSigningView onNotify={notify} />,
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "crm_sales": {
        const slides: CarouselSlide[] = [];
        if (hasAnyPerm(["crm.client.create", "crm.client.manage"])) {
          slides.push({
            id: "accounts",
            label: "Müştəri Bazası (VÖEN)",
            description: "Yeni müştəri və kredit limitləri",
            render: () => <CrmAccountsView onNotify={notify} />,
          });
        }
        if (hasPerm("crm.deals.manage")) {
          slides.push({
            id: "deals",
            label: "Satış Qıfı (Kanban)",
            description: "Əqdlərin satış mərhələləri",
            render: () => <CrmDealsPipelineView onNotify={notify} />,
          });
        }
        if (hasPerm("crm.quote.create")) {
          slides.push({
            id: "quotes",
            label: "Qiymət Təklifləri",
            description: "Kommersiya təkliflərinin hazırlanması",
            render: () => <CrmQuotesView onNotify={notify} />,
          });
        }
        if (hasPerm("crm.dashboard.view")) {
          slides.push({
            id: "crm_dash",
            label: "Satış İcmalı",
            description: "Konversiya və satış KPI-ları",
            render: () => (
              <CrmDashboardView
                onNavigate={(tb) => {
                  if (tb === "accounts") navigateTo({ area: "work", tab: "crm_sales", slide: "accounts" });
                  else if (tb === "deals") navigateTo({ area: "work", tab: "crm_sales", slide: "deals" });
                  else if (tb === "quotes") navigateTo({ area: "work", tab: "crm_sales", slide: "quotes" });
                  else if (tb === "inbox") navigateTo({ area: "work", tab: "crm_social", slide: "inbox" });
                  else if (tb === "campaigns") navigateTo({ area: "work", tab: "crm_social", slide: "campaigns" });
                  else if (tb === "activities") navigateTo({ area: "work", tab: "crm_social", slide: "activities" });
                }}
              />
            ),
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "crm_social": {
        const slides: CarouselSlide[] = [];
        if (hasPerm("crm.social.inbox")) {
          slides.push({
            id: "inbox",
            label: "Sosial Media Inbox",
            description: "Omnichannel müştəri mesajları",
            render: () => <CrmSocialInboxView onNotify={notify} />,
          });
        }
        if (hasPerm("crm.social.campaigns")) {
          slides.push({
            id: "campaigns",
            label: "Sosial Kampaniyalar",
            description: "Reklam və tanıtım kampaniyaları",
            render: () => <CrmSocialCampaignsView onNotify={notify} />,
          });
        }
        if (hasPerm("crm.activities.manage")) {
          slides.push({
            id: "activities",
            label: "Aktivliklər & SLA",
            description: "Zənglər, görüşlər və cavab müddəti",
            render: () => <CrmActivitiesView onNotify={notify} />,
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "web_studio": {
        const handleWebTab = (nextTab: string) => {
          if (nextTab === "leads") {
            navigateTo({ area: "work", tab: "web_leads" });
          } else {
            navigateTo({ area: "work", tab: "web_studio", slide: nextTab });
          }
        };
        const slides: CarouselSlide[] = [];
        if (hasPerm("webpage.dashboard.view")) {
          slides.push({
            id: "dashboard",
            label: "Dashboard",
            render: () => <WebPageWorkspace activeTab="dashboard" onSelectTab={handleWebTab} onNotify={notify} />,
          });
        }
        if (hasPerm("webpage.site.create")) {
          slides.push({
            id: "sites",
            label: "Şablonlar & Səhifələrim",
            render: () => <WebPageWorkspace activeTab="sites" onSelectTab={handleWebTab} onNotify={notify} />,
          });
        }
        if (hasPerm("webpage.site.design")) {
          slides.push({
            id: "builder",
            label: "Dizayn Studiyası",
            render: () => <WebPageWorkspace activeTab="builder" onSelectTab={handleWebTab} onNotify={notify} />,
          });
        }
        if (hasPerm("webpage.site.ai_import")) {
          slides.push({
            id: "ai_import",
            label: "Şəkil / Figma → Sayt",
            render: () => <WebPageWorkspace activeTab="ai_import" onSelectTab={handleWebTab} onNotify={notify} />,
          });
        }
        return <TaskPageCarousel slides={slides} requestedSlide={requestedSlide} />;
      }
      case "web_leads":
        return (
          <WebPageWorkspace
            activeTab="leads"
            onSelectTab={(nextTab) => {
              if (nextTab !== "leads") {
                navigateTo({ area: "work", tab: "web_studio", slide: nextTab });
              }
            }}
            onNotify={notify}
          />
        );
      case "telegram_drivers_chat":
        return <TelegramDriverChatPanel onNotify={notify} />;
      case "customer_tracking":
        return <TrackingAdminWorkspace onNotify={notify} />;
      case "studio_builder":
        return (
          <ModulStudiyasiWorkspace
            canCreate={isPrivilegedOwner || hasPerm("studio.modules.create")}
            canEdit={isPrivilegedOwner || hasPerm("studio.modules.edit")}
            canEditPermissions={isPrivilegedOwner || hasPerm("studio.modules.permissions")}
            canDelete={isPrivilegedOwner || hasPerm("studio.modules.delete")}
            onOpenModule={(modId) => {
              setActiveArea("work");
              setActiveTab(`studio_mod:${modId}`);
            }}
            onModulesChanged={loadStudioModules}
            onNotify={notify}
          />
        );
      case "upd_new":
        return <UpdateTripsStatsOverview onNotify={notify} />;
      case "upd_trips":
        return <UpdateTripsStatsOverview onNotify={notify} />;
      case "upd_tir":
        return <UpdateTirPermitsView onNotify={notify} />;
      case "upd_fleet":
        return <UpdateFleetStatsOverview onNotify={notify} />;
      case "upd_refs":
        return <UpdateRefsView onNotify={notify} />;
      case "upd_consolidation":
        return <UpdateConsolidationView onNotify={notify} />;
      case "upd_wms":
        return <UpdateWmsView onNotify={notify} />;
      case "upd_expenses":
        return (
          <UpdateExpensesRatesView
            currencies={currencies}
            baseCurrency={baseCurrency}
            onNotify={notify}
          />
        );
      default:
        return null;
    }
  };

  /**
   * Maps embedded table IDs to their interactive management table renderers (strictly 1 table per sub-section),
   * preserving every row action (Edit, Delete, Approve, Storno, Reset Password, 1-Click Hire, Status Dropdown, PDF).
   * Users can also switch any table to the pure DB / CSV / Drive Document Links view right from the toolbar.
   */
  const getInteractiveTableRenderers = (pageKey: string): Record<string, () => React.ReactNode> | undefined => {
    switch (pageKey) {
      case "admin:accounts":
        return {
          admin_accounts: () => (
            <AccountManagementView
              currentUser={currentUser}
              onUserUpdated={loadAuth}
              onLogout={handleLogout}
              onNotify={notify}
              sectionMode="table"
            />
          ),
        };
      case "admin:balance":
        return {
          admin_balance: () => (
            <BalanceWorkspaceView
              allowedServices={allowedServices}
              serviceLicenses={serviceLicenses}
              focusTopupTick={balanceTopupFocusTick}
              onBalanceUpdated={setBusinessBalance}
              onOpenMarketplace={() => {
                setActiveArea("admin");
                setActiveTab("services");
                setSelectedMarketplaceServiceId(null);
              }}
              onNotify={notify}
              sectionMode="table"
            />
          ),
        };
      case "tasks:kanban":
        return {
          tasks_items: () => <TasksWorkspace onNotify={notify} sectionMode="table" />,
        };
      case "work:fin_trips":
        return {
          fin_trips_tbl: () => <FinanceTripPnlView role={financeRole} onNotify={notify} sectionMode="table" />,
        };
      case "work:fin_invoices":
        return {
          invoices: () => <FinanceInvoicesView role={financeRole} onNotify={notify} sectionMode="table" />,
        };
      case "work:fin_arap":
        return {
          fin_counterparties: () => (
            <FinanceArApView role={financeRole} onNotify={notify} sectionMode="table" initialSubTab="balances" />
          ),
          fin_notes: () => (
            <FinanceArApView role={financeRole} onNotify={notify} sectionMode="table" initialSubTab="notes" />
          ),
        };
      case "work:fin_treasury":
        return {
          fin_payments: () => <FinanceTreasuryView role={financeRole} onNotify={notify} sectionMode="table" />,
          fin_fleet_expenses: () => (
            <FinanceFleetFinanceView role={financeRole} onNotify={notify} sectionMode="table" tableKind="expenses" />
          ),
          fin_driver_settlements: () => (
            <FinanceFleetFinanceView role={financeRole} onNotify={notify} sectionMode="table" tableKind="settlements" />
          ),
          fin_fx_rates: () => <FinanceFxAnd1cView role={financeRole} onNotify={notify} sectionMode="table" />,
        };
      case "work:hr_hiring":
        return {
          employees: () => <HrEmployeesView onNotify={notify} sectionMode="table" />,
          hr_candidates: () => (
            <HrRecruitmentAndSafetyView onNotify={notify} sectionMode="table" tableKind="candidates" />
          ),
          hr_trainings: () => (
            <HrRecruitmentAndSafetyView onNotify={notify} sectionMode="table" tableKind="trainings" />
          ),
        };
      case "work:hr_payroll":
        return {
          payroll: () => <SalaryManagementWorkspace onNotify={notify} sectionMode="table" />,
        };
      case "work:hr_attendance":
        return {
          hr_attendance: () => <HrAttendanceView onNotify={notify} sectionMode="table" />,
          hr_leaves: () => <HrLeavesView onNotify={notify} sectionMode="table" />,
          hr_birthdays: () => <HrBirthdaysView onNotify={notify} sectionMode="table" />,
        };
      case "work:hr_docs":
        return {
          hr_driver_docs: () => <HrDocumentVaultPanel onNotify={notify} sectionMode="table" />,
          hr_contracts: () => <HrContractsView onNotify={notify} sectionMode="table" />,
        };
      case "work:legal_contracts":
        return {
          contracts: () => <LegalContractsHubView onNotify={notify} sectionMode="table" />,
        };
      case "work:legal_customs":
        return {
          customs: () => <LegalCustomsView onNotify={notify} sectionMode="table" />,
        };
      case "work:legal_claims":
        return {
          legal_claims: () => <LegalClaimsView onNotify={notify} sectionMode="table" />,
        };
      case "work:crm_sales":
        return {
          clients: () => <CrmAccountsView onNotify={notify} sectionMode="table" />,
          crm_quotes: () => <CrmQuotesView onNotify={notify} sectionMode="table" />,
        };
      case "work:crm_social":
        return {
          crm_activities: () => <CrmActivitiesView onNotify={notify} sectionMode="table" />,
        };
      case "work:web_leads":
        return {
          leads: () => (
            <WebPageWorkspace
              activeTab="leads"
              onSelectTab={(nextTab) => {
                if (nextTab !== "leads") {
                  navigateTo({ area: "work", tab: "web_studio", slide: nextTab });
                }
              }}
              onNotify={notify}
              sectionMode="table"
            />
          ),
        };
      default:
        return undefined;
    }
  };

  const ActiveHeaderIcon: React.ComponentType<{ className?: string }> =
    activeArea === "home"
      ? Home
      : activeArea === "__profile__"
      ? KeyRound
      : activeArea === "__notifications__"
        ? Bell
        : activeArea === "admin"
          ? ShieldCheck
          : activeArea === "email"
            ? Mail
            : activeArea === "tasks"
              ? Kanban
              : activeArea === "tables"
                ? activeTab === "documents_vault"
                  ? FolderArchive
                  : Database
                : activeArea === "analytics"
                  ? PieChart
                  : activeStudioModule
                    ? getStudioIcon(activeStudioModule.icon)
                    : activeTaskDef?.icon || Briefcase;

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
    <CompanyProvider enabled={authChecked}>
    <CompanyAuthSyncBridge onCompanyActivated={handleCompanyActivated} />
    <ErpNavigationContext.Provider value={navCtxValue}>
    <div className="min-h-screen flex bg-[#F2F2F7] text-[#333333]">
      {/* UYOL Dark Sidebar (#1E1E1E) — STRICTLY 6 CLEAN GROUPS */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-72 bg-[#1E1E1E] text-[#F2F2F2] flex flex-col justify-between transition-transform lg:translate-x-0 ${
          mobileMenu ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col h-full overflow-hidden">
          <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-2">
            <UYolLogo variant="dark" size="md" subtitle="Lojistika ERP Platforması" />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNavEditMode((v) => !v)}
                title={navEditMode ? "Redaktəni bitir" : "Keçidlərin sırasını dəyiş (Edit)"}
                className={`p-2 rounded-[9px] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  navEditMode
                    ? "bg-[#DDF32C] text-[#1E1E1E]"
                    : "bg-white/10 text-[#F2F2F2] hover:bg-white/20"
                }`}
              >
                {navEditMode ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
              </button>
              <button onClick={() => setMobileMenu(false)} className="lg:hidden text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3.5 space-y-3">
            {/* PERMANENT UNIVERSAL HOME BUTTON FOR EVERY ROLE */}
            <button
              type="button"
              onClick={() => {
                setRequestedSplitView(null);
                setActiveArea("home");
                setActiveTab("overview");
                setMobileMenu(false);
              }}
              className={`w-full px-3 py-2.5 rounded-[10px] text-[13px] font-bold flex items-center gap-2.5 transition-all cursor-pointer ${
                activeArea === "home"
                  ? "bg-[#DDF32C] text-[#1E1E1E] shadow-xs"
                  : "bg-white/5 text-[#F2F2F2] hover:bg-white/12"
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Ana Səhifə</span>
            </button>

            {/* UNIFIED SERVICE-NAME-FREE NAVIGATION WITH DIVIDERS & COLLAPSIBLE COLORED GROUPS */}
            <SidebarNavEditor
              storageKeySuffix={navStorageSuffix}
              flatNavItems={flatNavItems}
              activeArea={activeArea}
              activeTab={activeTab}
              editMode={navEditMode}
              onExitEditMode={() => setNavEditMode(false)}
              onResetExtra={resetCustomTables}
              onNotify={notify}
              onSelectItem={(item) => {
                setRequestedSplitView(null);
                if (item.area === "work") {
                  openTaskPage(item.tab);
                } else {
                  setActiveArea(item.area as AreaId);
                  setActiveTab(item.tab);
                  if (item.area === "admin" && item.tab === "services") {
                    setSelectedMarketplaceServiceId(null);
                  }
                  setMobileMenu(false);
                }
              }}
            />
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[#FCFCFC] border-b border-[#E6E6E6] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenu(true)} className="lg:hidden p-2 rounded-[8px] bg-[#F2F2F7] cursor-pointer">
              <Menu className="w-5 h-5" />
            </button>
            {previousEntry && (
              <button
                type="button"
                onClick={goBack}
                className="px-2.5 py-1.5 rounded-[9px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] text-[12px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                title={`Əvvəlki səhifəyə qayıt: ${previousEntry.title}`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Geri</span>
              </button>
            )}
            <div className="w-9 h-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
              <ActiveHeaderIcon className="w-4.5 h-4.5" />
            </div>
            <div>
              <h1 className="text-[18px] font-semibold text-[#333333]">{activeTitle}</h1>
              <div className="text-[11px] text-[#3A3A3A]">
                {currentUser?.company_name || "UYOL ERP"} · Əsas valyuta:{" "}
                <b>
                  {baseCurrency} ({currencySymbol(baseCurrency)})
                </b>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Deadline Tariff — strictly Company Owner OR users explicitly granted `logistics.deadline.manage` */}
            {canViewDeadlineTariff && (
              <button
                onClick={() => setShowDeadlineModal(true)}
                className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>
                  Deadline Tarifi:{" "}
                  <b>
                    {logisticsSettings?.default_daily_delay_fee ?? 150}{" "}
                    {logisticsSettings?.default_delay_fee_currency || "USD"}/gün
                  </b>
                </span>
              </button>
            )}

            {/* Balance Widget — strictly Company Owner OR users explicitly granted `admin.balance.view` / `admin.balance.topup` */}
            {canViewBalance && (
              <div className="inline-flex items-center rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] border border-[#1E1E1E] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setActiveArea("admin");
                    setActiveTab("balance");
                  }}
                  className="px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 hover:bg-white/10 transition-colors cursor-pointer"
                  title="Admin → Balans bölməsini aç"
                >
                  <Wallet className="w-3.5 h-3.5 text-[#DDF32C] shrink-0" />
                  <span className="text-[#CFCFD8]">Balans:</span>
                  <span className="font-bold text-white tabular-nums">
                    {(businessBalance?.balance ?? 0).toLocaleString("az-AZ", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{" "}
                    {businessBalance?.currency || baseCurrency}
                  </span>
                </button>
                {canTopupBalance && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveArea("admin");
                      setActiveTab("balance");
                      setBalanceTopupFocusTick((n) => n + 1);
                    }}
                    className="px-2.5 py-1.5 bg-[#DDF32C] text-[#1E1E1E] hover:brightness-95 transition-all inline-flex items-center justify-center cursor-pointer font-bold"
                    title="Balansı artır (Admin → Balans)"
                    aria-label="Balansı artır"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                  </button>
                )}
              </div>
            )}

            {/* Corporate Email Quick Shortcut */}
            <EmailHeaderShortcut
              onOpenEmail={() => {
                setActiveArea("email");
                setActiveTab("inbox");
              }}
            />

            {/* Notifications Bell */}
            <NotificationsBell
              onOpenAll={() => {
                if (canShowAdmin && adminTabs.some((t) => t.id === "notifications")) {
                  setActiveArea("admin");
                  setActiveTab("notifications");
                } else {
                  setActiveArea("__notifications__");
                  setActiveTab("notifications");
                }
              }}
              onNotify={notify}
            />

            {/* Company Name / Multi-Company Switcher (placed right to the left of User Profile) */}
            <TopbarCompanySwitcher
              fallbackCompanyName={currentUser?.company_name || "UYOL ERP"}
              onOpenCompaniesManager={
                canShowAdmin && adminTabs.some((t) => t.id === "companies")
                  ? () => {
                      setActiveArea("admin");
                      setActiveTab("companies");
                    }
                  : undefined
              }
            />

            {/* Rightmost User Name + Profile Avatar Dropdown Menu */}
            <div ref={userMenuRef} className="relative">
              {(() => {
                const fullName = String(currentUser?.full_name || currentUser?.email || "İstifadəçi").trim();
                const parts = fullName.split(/\s+/).filter(Boolean);
                const initials =
                  parts.length >= 2
                    ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
                    : fullName.slice(0, 2).toUpperCase();
                const avatarUrl = currentUser?.avatar_url || currentUser?.profile_photo_url || "";
                const roleLabel = currentUser?.role_name || currentUser?.position || currentUser?.role_code || "";
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => setUserMenuOpen((v) => !v)}
                      aria-expanded={userMenuOpen}
                      aria-haspopup="menu"
                      className="pl-2.5 pr-2 py-1 rounded-full border border-[#E2E5F0] bg-[#FCFCFC] hover:bg-[#F2F2F7] text-[#1E1E1E] inline-flex items-center gap-2 transition-colors cursor-pointer"
                      title="Profil menyusu"
                    >
                      <span className="text-[12.5px] font-bold text-[#1E1E1E] max-w-[150px] truncate">
                        {fullName}
                      </span>
                      <div className="relative shrink-0">
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt={fullName}
                            className="w-8 h-8 rounded-full object-cover border border-[#1E1E1E]/20"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-[#1E1E1E] text-[#DDF32C] font-bold text-[12px] flex items-center justify-center border border-[#1E1E1E]/20">
                            {initials}
                          </div>
                        )}
                        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
                      </div>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-[#64748B] transition-transform ${userMenuOpen ? "rotate-180" : ""}`}
                      />
                    </button>

                    {userMenuOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 mt-2 w-64 rounded-[14px] bg-white border border-[#E4E7F0] shadow-xl overflow-hidden z-50"
                      >
                        <div className="p-3.5 bg-[#1E1E1E] text-white flex items-center gap-3">
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={fullName}
                              className="w-10 h-10 rounded-full object-cover border border-white/20 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-[14px] flex items-center justify-center shrink-0">
                              {initials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold text-white truncate">{fullName}</div>
                            <div className="text-[10.5px] text-[#CFCFD8] font-mono truncate">{currentUser?.email}</div>
                            {roleLabel && (
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-white/15 text-[#DDF32C] text-[9.5px] font-bold">
                                {roleLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="p-1.5 space-y-0.5 text-[12.5px]">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUserMenuOpen(false);
                              setActiveArea("__profile__");
                              setActiveTab("profile");
                            }}
                            className="w-full px-3 py-2 rounded-[9px] text-left text-[#1E1E1E] hover:bg-[#F2F2F7] font-semibold inline-flex items-center gap-2.5 cursor-pointer"
                          >
                            <KeyRound className="w-4 h-4 text-[#475569]" />
                            <span>Profil Səhifəsi &amp; Hesabım</span>
                          </button>

                          <div className="my-1 border-t border-[#ECECF2]" />

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUserMenuOpen(false);
                              handleLogout();
                            }}
                            className="w-full px-3 py-2 rounded-[9px] text-left text-red-700 hover:bg-red-50 font-semibold inline-flex items-center gap-2.5 cursor-pointer"
                          >
                            <LogOut className="w-4 h-4" />
                            <span>Hesabdan Çıxış</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </header>

        {licenseAlert && (
          <div className="mx-5 mt-4 p-3.5 rounded-[10px] bg-amber-50 border border-amber-400 text-amber-950 flex items-center justify-between gap-3 text-[12.5px]">
            <span className="inline-flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <b>Servis Lisenziyası Xəbərdarlığı:</b> {licenseAlert.message}
              </span>
            </span>
            <button onClick={() => setLicenseAlert(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {toast && (
          <div className="mx-5 mt-4 p-3.5 rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between gap-3 text-[12.5px]">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#DDF32C] shrink-0" />
              <span>{toast}</span>
            </span>
            <button onClick={() => setToast(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main
          className={`${
            isCurrentTaskRoad ? "p-0 max-w-none" : "p-5 max-w-[1600px]"
          } flex-1 w-full mx-auto`}
        >
          <CompanyScopedBoundary>
          {activeArea === "home" ? (
            <UniversalHomePageView
              currentUser={currentUser}
              allowedServices={allowedServices}
              serviceLicenses={currentUser?.service_licenses || {}}
              currencies={currencies}
              baseCurrency={baseCurrency}
              canOpenTaskPage={canOpenTaskPage}
              onOpenTaskPage={(tid) => openTaskPage(tid)}
              onOpenService={(svcId) => {
                if (svcId === "admin") {
                  setActiveArea("admin");
                  setActiveTab("accounts");
                } else if (svcId === "email") {
                  setActiveArea("email");
                  setActiveTab("inbox");
                } else if (svcId === "tasks") {
                  setActiveArea("tasks");
                  setActiveTab("kanban");
                } else if (svcId === "analytics") {
                  setActiveArea("analytics");
                  setActiveTab("dashboard");
                } else if (svcId === "documents") {
                  setActiveArea("tables");
                  setActiveTab("documents_vault");
                } else {
                  const matchTask = visibleTaskPages.find((tp) => tp.service === svcId);
                  if (matchTask) openTaskPage(matchTask.id);
                }
              }}
              onOpenTasks={(tab = "kanban") => {
                setActiveArea("tasks");
                setActiveTab(tab);
              }}
              onOpenEmail={() => {
                setActiveArea("email");
                setActiveTab("inbox");
              }}
              onOpenNotifications={() => {
                if (canShowAdmin && adminTabs.some((t) => t.id === "notifications")) {
                  setActiveArea("admin");
                  setActiveTab("notifications");
                } else {
                  setActiveArea("__notifications__");
                  setActiveTab("notifications");
                }
              }}
              onNotify={notify}
            />
          ) : activeArea === "__notifications__" ? (
            <NotificationsPageView currentUser={currentUser} onNotify={notify} />
          ) : activeArea === "__profile__" ? (
            <AccountManagementView
              key="user-profile-page"
              currentUser={currentUser}
              onUserUpdated={() => loadAuth(true)}
              onLogout={handleLogout}
              onNotify={notify}
              initialTab="profile"
              profileOnly
            />
          ) : activeArea === "admin" ? (
            <>
              {activeTab === "notifications" && (
                <NotificationsPageView currentUser={currentUser} onNotify={notify} />
              )}
              {activeTab === "accounts" && (
                <PageOperationsTablesSplit
                  pageKey="admin:accounts"
                  pageLabel="Hesablar & Rollar"
                  tableIds={PAGE_EMBEDDED_TABLES["admin:accounts"]}
                  interactiveTableRenderers={getInteractiveTableRenderers("admin:accounts")}
                  canViewOperations={canManageAccounts}
                  canViewTable={canViewTable}
                  requestedView={requestedSplitView}
                  canOpenTaskPage={canOpenTaskPage}
                  onOpenTaskPage={openTaskPage}
                  onNotify={notify}
                  canAddColumns={hasPerm("tables.columns.add")}
                  canDeleteColumns={hasPerm("tables.columns.delete")}
                  canBindColumnInputs={hasPerm("tables.columns.bind_inputs")}
                  canEditColumnPlacement={hasPerm("tables.columns.edit_placement")}
                  canCreateCustomTable={isPrivilegedOwner || hasPerm("tables.custom.create")}
                  canImportExcel={isPrivilegedOwner || hasPerm("tables.custom.import")}
                  canDeleteCustomTable={isPrivilegedOwner || hasPerm("tables.custom.delete")}
                  canExportTables={isPrivilegedOwner || hasPerm("tables.export")}
                  canOpenStudio={canAccessService("studio") && hasAnyPerm(["studio.modules.view", "studio.modules.create"])}
                  onOpenStudio={() => openTaskPage("studio_builder")}
                  canViewDocumentsTab={canAccessDrive}
                  drivePermissions={drivePermissionsObj}
                  onOpenGlobalDrive={openGlobalDrive}
                  financeRole={financeRole}
                  operationsContent={
                    <AccountManagementView
                      currentUser={currentUser}
                      onUserUpdated={() => loadAuth(true)}
                      onLogout={handleLogout}
                      onNotify={notify}
                    />
                  }
                />
              )}
              {activeTab === "companies" && (
                <LegalEntitiesManagerView onNotify={notify} />
              )}
              {activeTab === "company_access" && (
                <CompanyAccessPassesPage
                  currentUser={currentUser}
                  onNotify={notify}
                  onOpenCompanies={
                    isPrivilegedOwner || hasPerm("admin.companies.manage")
                      ? () => setActiveTab("companies")
                      : undefined
                  }
                />
              )}
              {activeTab === "recycle_bin" && (
                <RecycleBinPage
                  currentUser={currentUser}
                  canRestore={isPrivilegedOwner || hasPerm("admin.recycle_bin.restore")}
                  canPurge={isPrivilegedOwner || hasPerm("admin.recycle_bin.purge")}
                  onNotify={notify}
                />
              )}
              {activeTab === "balance" && canViewBalance && (
                <PageOperationsTablesSplit
                  pageKey="admin:balance"
                  pageLabel="Biznes Balansı"
                  tableIds={PAGE_EMBEDDED_TABLES["admin:balance"]}
                  interactiveTableRenderers={getInteractiveTableRenderers("admin:balance")}
                  canViewOperations={canViewBalance}
                  canViewTable={canViewTable}
                  requestedView={requestedSplitView}
                  canOpenTaskPage={canOpenTaskPage}
                  onOpenTaskPage={openTaskPage}
                  onNotify={notify}
                  canAddColumns={hasPerm("tables.columns.add")}
                  canDeleteColumns={hasPerm("tables.columns.delete")}
                  canBindColumnInputs={hasPerm("tables.columns.bind_inputs")}
                  canEditColumnPlacement={hasPerm("tables.columns.edit_placement")}
                  canCreateCustomTable={isPrivilegedOwner || hasPerm("tables.custom.create")}
                  canImportExcel={isPrivilegedOwner || hasPerm("tables.custom.import")}
                  canDeleteCustomTable={isPrivilegedOwner || hasPerm("tables.custom.delete")}
                  canExportTables={isPrivilegedOwner || hasPerm("tables.export")}
                  canOpenStudio={canAccessService("studio") && hasAnyPerm(["studio.modules.view", "studio.modules.create"])}
                  onOpenStudio={() => openTaskPage("studio_builder")}
                  canViewDocumentsTab={canAccessDrive}
                  drivePermissions={drivePermissionsObj}
                  onOpenGlobalDrive={openGlobalDrive}
                  financeRole={financeRole}
                  operationsContent={
                    <BalanceWorkspaceView
                      allowedServices={allowedServices}
                      serviceLicenses={serviceLicenses}
                      focusTopupTick={balanceTopupFocusTick}
                      onBalanceUpdated={setBusinessBalance}
                      onOpenMarketplace={() => {
                        setActiveArea("admin");
                        setActiveTab("services");
                        setSelectedMarketplaceServiceId(null);
                      }}
                      onNotify={notify}
                    />
                  }
                />
              )}
              {activeTab === "services" && (
                <ServicesMarketplaceView
                  allowedServices={allowedServices}
                  serviceLicenses={serviceLicenses}
                  isSuperAdmin={isSuperAdmin}
                  selectedServiceId={selectedMarketplaceServiceId}
                  onSelectServiceId={setSelectedMarketplaceServiceId}
                  onOpenService={(svcId, tabId) => {
                    if (svcId === "admin") {
                      setActiveArea("admin");
                      setActiveTab(tabId || "accounts");
                    } else if (svcId === "email") {
                      setActiveArea("email");
                      setActiveTab(tabId || "inbox");
                    } else if (svcId === "tasks") {
                      setActiveArea("tasks");
                      setActiveTab(tabId || "kanban");
                    } else if (svcId === "analytics") {
                      setActiveArea("analytics");
                      setActiveTab(tabId || "dashboard");
                    } else if (svcId === "documents") {
                      setActiveArea("tables");
                      setActiveTab("documents_vault");
                    } else {
                      const matchTask = visibleTaskPages.find((tp) => tp.service === svcId);
                      if (matchTask) openTaskPage(matchTask.id);
                    }
                  }}
                  onNotify={notify}
                />
              )}
              {activeTab === "valyuta" && !financeEnabled && (
                <ValyutaWorkspace onChanged={() => loadBootstrap(false)} onNotify={notify} />
              )}
              {activeTab === "logs" && <AuditLogsWorkspace />}
            </>
          ) : activeArea === "email" ? (
            <EmailWorkspaceView activeTab={activeTab} currentUser={currentUser} onNotify={notify} />
          ) : activeArea === "tasks" ? (
            <>
              {activeTab === "kanban" && (
                <PageOperationsTablesSplit
                  pageKey="tasks:kanban"
                  pageLabel="Kanban & Tapşırıqlar"
                  tableIds={PAGE_EMBEDDED_TABLES["tasks:kanban"]}
                  interactiveTableRenderers={getInteractiveTableRenderers("tasks:kanban")}
                  canViewOperations={isPrivilegedOwner || hasPerm("tasks.kanban.manage")}
                  canViewTable={canViewTable}
                  requestedView={requestedSplitView}
                  canOpenTaskPage={canOpenTaskPage}
                  onOpenTaskPage={openTaskPage}
                  onNotify={notify}
                  canAddColumns={hasPerm("tables.columns.add")}
                  canDeleteColumns={hasPerm("tables.columns.delete")}
                  canBindColumnInputs={hasPerm("tables.columns.bind_inputs")}
                  canEditColumnPlacement={hasPerm("tables.columns.edit_placement")}
                  canCreateCustomTable={isPrivilegedOwner || hasPerm("tables.custom.create")}
                  canImportExcel={isPrivilegedOwner || hasPerm("tables.custom.import")}
                  canDeleteCustomTable={isPrivilegedOwner || hasPerm("tables.custom.delete")}
                  canExportTables={isPrivilegedOwner || hasPerm("tables.export")}
                  canOpenStudio={canAccessService("studio") && hasAnyPerm(["studio.modules.view", "studio.modules.create"])}
                  onOpenStudio={() => openTaskPage("studio_builder")}
                  canViewDocumentsTab={canAccessDrive}
                  drivePermissions={drivePermissionsObj}
                  onOpenGlobalDrive={openGlobalDrive}
                  financeRole={financeRole}
                  operationsContent={<TasksWorkspace onNotify={notify} />}
                />
              )}
              {activeTab === "chat" && <TasksChatView onNotify={notify} />}
              {activeTab === "calendar" && <TasksCalendarView onNotify={notify} />}
              {activeTab === "reports" && <TasksReportsView />}
              {activeTab === "settings" && <TasksSettingsView onNotify={notify} />}
            </>
          ) : activeArea === "tables" ? (
            activeTab === "documents_vault" ? (
              <DocumentsVaultView
                onNotify={notify}
                permissions={{
                  canRead: isPrivilegedOwner || hasPerm("documents.vault.read"),
                  canUpload: isPrivilegedOwner || hasPerm("documents.vault.upload"),
                  canEdit: isPrivilegedOwner || hasPerm("documents.vault.edit"),
                  canDownload: isPrivilegedOwner || hasPerm("documents.vault.download"),
                  canDelete: isPrivilegedOwner || hasPerm("documents.vault.delete"),
                  canManageFolders: isPrivilegedOwner || hasPerm("documents.folders.manage"),
                  canLinkTables: isPrivilegedOwner || hasPerm("documents.vault.link_tables"),
                  canShare: isPrivilegedOwner || hasPerm("documents.vault.share"),
                  canRestore: isPrivilegedOwner || hasPerm("documents.vault.restore"),
                }}
              />
            ) : (
              <ReadOnlyTablesWorkspace
                tableId={activeTab}
                canOpenTaskPage={canOpenTaskPage}
                onOpenTaskPage={openTaskPage}
                onNotify={notify}
                canAddColumns={hasPerm("tables.columns.add")}
                canDeleteColumns={hasPerm("tables.columns.delete")}
                canBindColumnInputs={hasPerm("tables.columns.bind_inputs")}
                canEditColumnPlacement={hasPerm("tables.columns.edit_placement")}
              />
            )
          ) : activeArea === "analytics" ? (
            <>
              {activeTab === "dashboard" && (
                <AnalyticsDashboardView
                  onOpenExport={() => {
                    setActiveArea("analytics");
                    setActiveTab("export");
                  }}
                  onNotify={notify}
                />
              )}
              {activeTab === "export" && <AnalyticsExportStudioView onNotify={notify} />}
              {activeTab === "legacy_stats" && <StatisticsWorkspace baseCurrency={baseCurrency} />}
            </>
          ) : activeArea === "work" && isCurrentTaskRoad && activeTaskDef?.roadTab ? (
            <RoadWorkspace
              activeTab={ROAD_TASK_TAB_MAP[activeTaskDef.id] || "home"}
              onSelectTab={(roadTab) => {
                const targetTask = ROAD_TAB_TO_TASK[roadTab];
                if (targetTask && canOpenTaskPage(targetTask)) {
                  setActiveTab(targetTask);
                }
              }}
              allowedErpTargets={allowedRoadErpTargets}
              onErpNavigate={(area, tab, slide) =>
                navigateTo({ area: area as ErpNavArea, tab, slide })
              }
              userName={currentUser?.full_name || "Dispetçer"}
              userEmail={currentUser?.email || ""}
              userRole={currentUser?.role_code || "owner"}
              tenantId={currentUser?.tenant_id || "uyol-tenant-01"}
              readOnly={isRoadReadOnly}
              roadPerms={roadEnginePerms}
              onNotify={notify}
            />
          ) : activeArea === "work" && activeStudioModule ? (
            <DynamicCustomModulePage
              key={`studio-page-${activeStudioModule.id}`}
              moduleItem={activeStudioModule}
              canOpenStudio={canAccessService("studio") && hasAnyPerm(["studio.modules.view", "studio.modules.edit"])}
              onOpenStudio={() => openTaskPage("studio_builder")}
              canViewDocumentsTab={canAccessDrive}
              drivePermissions={drivePermissionsObj}
              onOpenGlobalDrive={openGlobalDrive}
              canOpenTaskPage={canOpenTaskPage}
              onOpenTaskPage={openTaskPage}
              onNotify={notify}
            />
          ) : activeArea === "work" && activeTaskDef ? (
            PAGE_EMBEDDED_TABLES[`work:${activeTaskDef.id}`] ? (
              <PageOperationsTablesSplit
                pageKey={`work:${activeTaskDef.id}`}
                pageLabel={activeTaskDef.label}
                defaultOpsTab="tasks"
                tasksContent={
                  activeTaskDef.id === "upd_trips" ? (
                    <UpdateTripsManagerView
                      onOpenNewTrip={() => openTaskPage("upd_new")}
                      onNotify={notify}
                    />
                  ) : activeTaskDef.id === "upd_new" ? (
                    <UpdateNewTripWizardView
                      onCreatedGoTrips={() => openTaskPage("upd_trips")}
                      onNotify={notify}
                    />
                  ) : activeTaskDef.id === "upd_fleet" ? (
                    <UpdateFleetDriversView
                      onOpenHr={() => openTaskPage("hr_docs")}
                      onNotify={notify}
                    />
                  ) : undefined
                }
                statsContent={
                  activeTaskDef.id === "upd_trips" || activeTaskDef.id === "upd_new" ? (
                    <UpdateTripsStatsOverview onNotify={notify} />
                  ) : activeTaskDef.id === "upd_fleet" ? (
                    <UpdateFleetStatsOverview onNotify={notify} />
                  ) : undefined
                }
                hideDefaultTaskBoard={
                  activeTaskDef.id === "upd_trips" ||
                  activeTaskDef.id === "upd_new" ||
                  activeTaskDef.id === "upd_fleet"
                }
                tableIds={PAGE_EMBEDDED_TABLES[`work:${activeTaskDef.id}`]}
                interactiveTableRenderers={getInteractiveTableRenderers(`work:${activeTaskDef.id}`)}
                canViewOperations={hasAnyPerm(activeTaskDef.anyPermissions)}
                canViewTable={canViewTable}
                requestedView={requestedSplitView}
                canOpenTaskPage={canOpenTaskPage}
                onOpenTaskPage={openTaskPage}
                onNotify={notify}
                canAddColumns={hasPerm("tables.columns.add")}
                canDeleteColumns={hasPerm("tables.columns.delete")}
                canBindColumnInputs={hasPerm("tables.columns.bind_inputs")}
                canEditColumnPlacement={hasPerm("tables.columns.edit_placement")}
                canCreateCustomTable={isPrivilegedOwner || hasPerm("tables.custom.create")}
                canImportExcel={isPrivilegedOwner || hasPerm("tables.custom.import")}
                canDeleteCustomTable={isPrivilegedOwner || hasPerm("tables.custom.delete")}
                canExportTables={isPrivilegedOwner || hasPerm("tables.export")}
                canOpenStudio={canAccessService("studio") && hasAnyPerm(["studio.modules.view", "studio.modules.create"])}
                onOpenStudio={() => openTaskPage("studio_builder")}
                canViewDocumentsTab={canAccessDrive}
                drivePermissions={drivePermissionsObj}
                onOpenGlobalDrive={openGlobalDrive}
                financeRole={financeRole}
                operationsContent={
                  activeTaskDef.id === "upd_trips" ||
                  activeTaskDef.id === "upd_new" ||
                  activeTaskDef.id === "upd_fleet"
                    ? null
                    : renderNonRoadTaskPage(activeTaskDef.id)
                }
              />
            ) : (
              renderNonRoadTaskPage(activeTaskDef.id)
            )
          ) : (
            <div className="uyol-card p-10 max-w-xl mx-auto mt-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-[18px] font-bold text-[#1E1E1E]">Bu bölməyə giriş icazəniz yoxdur</h2>
              <p className="text-[12.5px] text-[#555555]">
                Müvafiq icazə almaq üçün Şirkət Admini və ya Sahibkarla əlaqə saxlayın.
              </p>
            </div>
          )}
          </CompanyScopedBoundary>
        </main>
      </div>

      {/* Deadline Fee Modal */}
      {showDeadlineModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/v1/logistics/settings", {
                method: "PATCH",
                body: JSON.stringify({
                  default_daily_delay_fee: Number(deadlineFeeDraft),
                  default_delay_fee_currency: deadlineCurrDraft,
                }),
              });
              setShowDeadlineModal(false);
              await loadBootstrap(false);
              notify("Standart günlük deadline gecikmə ödənişi yeniləndi.");
            }}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Standart Günlük Deadline Gecikmə Tarifi</h4>
              <button type="button" onClick={() => setShowDeadlineModal(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <p className="text-[12px] text-[#3A3A3A]">
                Yük sahibi yükləmə və ya boşaltma deadline-ını gecikdirdikdə hər gün üçün hesablanacaq standart tarif:
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  value={deadlineFeeDraft}
                  onChange={(e) => setDeadlineFeeDraft(e.target.value)}
                  className="uyol-input px-3 py-2"
                  required
                />
                <CurrencySelect
                  value={deadlineCurrDraft}
                  onChange={setDeadlineCurrDraft}
                  currencies={currencies}
                  className="w-full"
                />
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Təsdiqləyin
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
    </ErpNavigationContext.Provider>
    </CompanyProvider>
  );
}

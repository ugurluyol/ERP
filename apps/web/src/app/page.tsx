"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Cake,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  FileBarChart,
  FileSignature,
  FileText,
  FolderArchive,
  Fuel,
  Gavel,
  Globe2,
  IdCard,
  Kanban,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageCircle,
  Package,
  PhoneCall,
  PieChart,
  Receipt,
  Scale,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Table2,
  Target,
  TrendingUp,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Warehouse,
  X,
} from "lucide-react";
import {
  ADMIN_API_BASE,
  ANALYTICS_API_BASE,
  API_BASE,
  CRM_API_BASE,
  EMAIL_API_BASE,
  FINANCE_API_BASE,
  HR_API_BASE,
  LEGAL_API_BASE,
  TASKS_API_BASE,
  apiFetch,
  clearAuthToken,
  getAuthToken,
} from "@/lib/api";
import { AccountManagementView } from "@/admin/AccountManagementView";
import { NotificationsBell, NotificationsPageView } from "@/components/NotificationsCenter";
import { UYolLogo } from "@/design-system/UYolLogo";
import { CurrencySelect, DEFAULT_CURRENCIES, currencySymbol } from "@/components/CurrencySelect";
import { LogisticsOverviewWorkspace } from "@/logistics/OverviewAndSettingsWorkspace";
import { ShipmentsWorkspace } from "@/logistics/ShipmentsWorkspace";
import { VehiclesWorkspace } from "@/logistics/VehiclesWorkspace";
import {
  ConsolidationAndDispatchWorkspace,
  GlobalExpensesWorkspace,
  WmsAndRatesWorkspace,
} from "@/logistics/OperationsWorkspaces";
import {
  AuditLogsWorkspace,
  DriversWorkspace,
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
  FinanceRoleBanner,
  FinanceTripPnlView,
} from "@/finance/FinanceDashboardAndTrips";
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
  HrPayrollView,
  HrRecruitmentAndSafetyView,
} from "@/hr/HrOperationsViews";
import { HrContractsView } from "@/hr/HrDocumentsAndContractsViews";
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
  LegalDocumentVaultView,
  LegalTemplatesBuilderView,
} from "@/legal/LegalDocsAndTemplatesViews";
import {
  LegalClaimsView,
  LegalCommercialContractsView,
  LegalCustomsView,
  LegalPermitsView,
} from "@/legal/LegalCustomsAndCasesViews";
import { AnalyticsDashboardView } from "@/analytics/AnalyticsDashboardView";
import {
  AnalyticsDataExplorerView,
  AnalyticsExportStudioView,
} from "@/analytics/AnalyticsExportAndExplorerViews";
import { EmailHeaderShortcut, EmailWorkspaceView } from "@/email/EmailWorkspace";

export default function UYolErpPlatformApp() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);

  const [activeService, setActiveService] = useState<string>("logistics");
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [financeRole, setFinanceRole] = useState<string>("finance_admin");
  const [servicesCatalog, setServicesCatalog] = useState<any[]>([]);
  const [adminConfig, setAdminConfig] = useState<any>(null);
  const [logisticsSettings, setLogisticsSettings] = useState<any>(null);
  const [fx, setFx] = useState<any>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  const [showDeadlineModal, setShowDeadlineModal] = useState(false);
  const [deadlineFeeDraft, setDeadlineFeeDraft] = useState("150");
  const [deadlineCurrDraft, setDeadlineCurrDraft] = useState("USD");

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  }, []);

  const loadBootstrap = useCallback(async (forceFx = false) => {
    try {
      const [svcs, admCfg, logSt, rates] = await Promise.all([
        apiFetch<any>("/api/v1/platform/services"),
        apiFetch<any>("/api/v1/admin/config"),
        apiFetch<any>("/api/v1/logistics/settings"),
        apiFetch<any>(`/api/v1/admin/currencies?refresh=${forceFx}`),
      ]);
      setServicesCatalog(svcs.services || []);
      setAdminConfig(admCfg);
      setLogisticsSettings(logSt);
      setFx({
        base_currency: rates.base_currency,
        source: rates.fx_source,
        is_live: rates.fx_is_live,
        rates_to_base: rates.rates_to_base,
        currencies: rates.currencies,
      });
      setDeadlineFeeDraft(String(logSt.default_daily_delay_fee ?? 150));
      setDeadlineCurrDraft(logSt.default_delay_fee_currency || "USD");
    } catch {
      // warmup
    }
  }, []);

  const loadAuth = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    try {
      const me = await apiFetch<any>("/api/v1/auth/me");
      const u = me.user;
      setCurrentUser(u);
      setAuthChecked(true);
      const allowed: string[] = u?.allowed_services || [];
      if (u?.role_code === "super_admin") {
        setActiveService("admin");
        setActiveTab("accounts");
      } else if (allowed.length > 0 && !allowed.includes("logistics")) {
        const first = allowed[0];
        setActiveService(first);
        setActiveTab(first === "tasks" ? "kanban" : first === "admin" ? "accounts" : "dashboard");
      }
    } catch {
      clearAuthToken();
      router.replace("/login");
    }
  }, [router]);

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

  const toggleCompanionService = async (field: "finance_service_enabled" | "hr_service_enabled", nextVal: boolean) => {
    const updated = await apiFetch<any>("/api/v1/admin/config", {
      method: "PATCH",
      body: JSON.stringify({ [field]: nextVal }),
    });
    setAdminConfig(updated);
    if (field === "finance_service_enabled" && nextVal && activeService === "admin" && activeTab === "valyuta") {
      setActiveTab("statistics");
    }
    if (field === "hr_service_enabled" && nextVal && activeService === "logistics" && activeTab === "drivers") {
      setActiveTab("overview");
    }
    notify(
      field === "finance_service_enabled"
        ? nextVal
          ? "Maliyyə servisi aktiv edildi → Admin servisində «Valyuta» bölməsi gizlədildi."
          : "Maliyyə servisi deaktiv edildi → Admin servisində «Valyuta» bölməsi açıldı."
        : nextVal
          ? "İnsan Resursları (HR) servisi aktiv edildi → Lojistika servisində «Sürücülər» bölməsi gizlədildi."
          : "İnsan Resursları (HR) servisi deaktiv edildi → Lojistika servisində «Sürücülər» bölməsi açıldı."
    );
    await loadBootstrap(false);
  };

  const financeEnabled = Boolean(adminConfig?.finance_service_enabled);
  const hrEnabled = Boolean(adminConfig?.hr_service_enabled);
  const allowedServices: string[] = currentUser?.allowed_services || [];
  const canAccessService = (svcId: string) =>
    currentUser?.role_code === "super_admin" ||
    currentUser?.role_code === "owner" ||
    allowedServices.includes(svcId);
  const canManageAccounts = Boolean(
    currentUser?.permissions?.can_manage_employees ||
      currentUser?.role_code === "super_admin" ||
      currentUser?.role_code === "owner"
  );

  // Servis 0: Admin Servisi (:8000) — holds Bildirişlər, Hesablar/Rollar, Statistika, Valyuta (if Finance=OFF), and Loglar!
  const adminTabs = [
    { id: "notifications", label: "Bildirişlər", icon: Bell },
    { id: "accounts", label: canManageAccounts ? "Hesablar & Rollar" : "Mənim Hesabım", icon: KeyRound },
    ...(canAccessService("admin") ? [{ id: "statistics", label: "Statistika", icon: BarChart3 }] : []),
    ...(canAccessService("admin") && !financeEnabled ? [{ id: "valyuta", label: "Valyuta", icon: Coins }] : []),
    ...(currentUser?.permissions?.can_view_audit_logs ? [{ id: "logs", label: "Loglar (Sahib)", icon: ShieldCheck }] : []),
  ];

  // Servis 1: Lojistika Servisi (:8001) — pure logistics operations (Sürücülər hidden if HR=ON)
  const logisticsTabs = [
    { id: "overview", label: "İcmal & Deadline", icon: LayoutDashboard },
    { id: "shipments", label: "Daşımalar & Deadline", icon: Package },
    { id: "expenses", label: "Əlavə Xərclər", icon: Receipt },
    { id: "vehicles", label: "Nəqliyyat Vasitələri (TIR)", icon: Truck },
    ...(!hrEnabled ? [{ id: "drivers", label: "Sürücülər", icon: Users }] : []),
    { id: "consolidation", label: "Yük Birləşdirmə & Dispetçer", icon: Layers },
    { id: "wms", label: "Anbar (WMS)", icon: Warehouse },
    { id: "rates", label: "Daşıyıcı Tarifləri", icon: Briefcase },
  ];

  const currencies = fx?.currencies || DEFAULT_CURRENCIES;
  const baseCurrency = adminConfig?.base_currency || fx?.base_currency || "AZN";
  const selectedPlannedSvc = servicesCatalog.find(
    (s) => s.id === activeService && s.id !== "logistics" && s.id !== "admin"
  );

  const tasksTabs = [
    { id: "kanban", label: "Kanban & Tapşırıqlar", icon: Kanban },
    { id: "chat", label: "Komanda Çatı & Qruplar", icon: MessageCircle },
    { id: "calendar", label: "Təqvim", icon: Calendar },
    { id: "reports", label: "Hesabatlar", icon: FileBarChart },
    { id: "settings", label: "Parametrlər", icon: Settings2 },
  ];

  // Servis 3: Maliyyə Servisi (:8003) — 7 1C-grade financial screens
  const financeTabs = [
    { id: "dashboard", label: "Maliyyə Paneli", icon: Wallet },
    { id: "trips", label: "Reys Rentabelliyi (P&L)", icon: TrendingUp },
    { id: "invoices", label: "Fakturalar & e-Qaimə", icon: FileText },
    { id: "arap", label: "Debitor / Kreditor & Akt", icon: Scale },
    { id: "treasury", label: "Bank, Kassa & Təqvim", icon: Landmark },
    { id: "fleet", label: "Avtopark & Sürücü", icon: Fuel },
    { id: "fx1c", label: "Məzənnə, 1C & Jurnal", icon: Database },
  ];

  // Servis 4: İnsan Resursları Servisi (:8004) — 9 logistics HR modules
  const hrTabs = [
    { id: "dashboard", label: "HR İcmal", icon: Users },
    { id: "employees", label: "Əməkdaşlar & Hesablar", icon: UserPlus },
    { id: "birthdays", label: "Ad Günləri (Təqvim)", icon: Cake },
    { id: "drivers", label: "Sürücü Sənədləri & Arxiv", icon: IdCard },
    { id: "contracts", label: "Müqavilələr", icon: FileSignature },
    { id: "attendance", label: "Davamiyyət & AETR", icon: CalendarClock },
    { id: "leaves", label: "Məzuniyyət & Ezamiyyət", icon: Calendar },
    { id: "payroll", label: "Əməkhaqqı & Vergilər", icon: CreditCard },
    { id: "recruitment", label: "İşə Qəbul & SƏTƏM", icon: Award },
  ];

  // Servis 5: CRM & Sosial Media (:8005) — 7 logistics CRM + Omnichannel Social modules
  const crmTabs = [
    { id: "dashboard", label: "CRM İcmal", icon: Target },
    { id: "accounts", label: "Müştəri Bazası (VÖEN)", icon: Building2 },
    { id: "deals", label: "Satış Qıfı (Kanban)", icon: Kanban },
    { id: "quotes", label: "Qiymət Təklifləri", icon: FileText },
    { id: "inbox", label: "Sosial Media Inbox", icon: MessageCircle },
    { id: "campaigns", label: "Sosial Kampaniyalar", icon: Megaphone },
    { id: "activities", label: "Aktivliklər & SLA", icon: PhoneCall },
  ];

  // Servis 6: Hüquq & Gömrük (:8006) — 7 Legal, Document Vault, Templates, E-İmza & DGK Customs modules
  const legalTabs = [
    { id: "dashboard", label: "Hüquq İcmal", icon: Scale },
    { id: "documents", label: "Sənəd Arxivi & E-İmza", icon: FolderArchive },
    { id: "templates", label: "Şablon Studiyası", icon: Sparkles },
    { id: "customs", label: "Gömrük (DGK)", icon: Globe2 },
    { id: "contracts", label: "Kommersiya Müqavilələri", icon: FileSignature },
    { id: "claims", label: "Yük İddiaları (CMR)", icon: Gavel },
    { id: "permits", label: "DOZVOL & İcazələr", icon: ShieldAlert },
  ];

  // Servis 7: Statistika & Analitika (:8007) — Customizable BI Dashboard, Charts & Selective Excel/PDF Export
  const analyticsTabs = [
    { id: "dashboard", label: "Əsas Ekran (Fərdiləşdirilən)", icon: PieChart },
    { id: "export", label: "Excel & PDF İxrac Studiyası", icon: Download },
    { id: "explorer", label: "Bütün Datalar (Cədvəllər)", icon: Table2 },
  ];

  // Servis 8: Korporativ E-mail (:8008) — Native U YOL Webmail (mail.uyol.app) + Company Domains
  const emailTabs = [
    { id: "inbox", label: "Poçt Qutusu (Webmail)", icon: Mail },
    { id: "templates", label: "Şablonlar & İmza", icon: FileText },
    { id: "domains", label: "Domenlər & Poçt Qutuları", icon: Globe2 },
  ];

  const activeTitle =
    activeService === "admin"
      ? `Admin · ${adminTabs.find((t) => t.id === activeTab)?.label || "Statistika"}`
      : activeService === "logistics"
        ? `Lojistika · ${logisticsTabs.find((t) => t.id === activeTab)?.label || "İcmal"}`
        : activeService === "tasks"
          ? `Tapşırıqlar · ${tasksTabs.find((t) => t.id === activeTab)?.label || "Kanban"}`
          : activeService === "finance"
            ? `Maliyyə · ${financeTabs.find((t) => t.id === activeTab)?.label || "Maliyyə Paneli"}`
            : activeService === "hr"
              ? `İnsan Resursları · ${hrTabs.find((t) => t.id === activeTab)?.label || "HR İcmal"}`
              : activeService === "crm"
                ? `CRM & Sosial Media · ${crmTabs.find((t) => t.id === activeTab)?.label || "CRM İcmal"}`
                : activeService === "legal"
                  ? `Hüquq & Gömrük · ${legalTabs.find((t) => t.id === activeTab)?.label || "Hüquq İcmal"}`
                  : activeService === "analytics"
                    ? `Statistika & Analitika · ${analyticsTabs.find((t) => t.id === activeTab)?.label || "Əsas Ekran"}`
                    : activeService === "email"
                      ? `Korporativ E-mail · ${emailTabs.find((t) => t.id === activeTab)?.label || "Poçt Qutusu"}`
                      : `${selectedPlannedSvc?.order}. ${selectedPlannedSvc?.name}`;

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F2F2F7] text-[#333333]">
      {/* U YOL Dark Sidebar (#1E1E1E) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-72 bg-[#1E1E1E] text-[#F2F2F2] flex flex-col justify-between transition-transform lg:translate-x-0 ${
          mobileMenu ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex flex-col h-full overflow-hidden">
          <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between">
            <UYolLogo variant="dark" size="md" subtitle="Mikroservis ERP Platforması" />
            <button onClick={() => setMobileMenu(false)} className="lg:hidden text-white">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {/* Servis 0: Admin Servisi (:8000) */}
            <div>
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                0. Admin Servisi (:8000)
              </div>
              <nav className="space-y-1">
                {adminTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "admin" && activeTab === t.id;
                  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("admin");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Servis 1: Lojistika Servisi (:8001) */}
            {canAccessService("logistics") && (
            <div>
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                1. Lojistika Servisi (:8001)
              </div>
              <nav className="space-y-1">
                {logisticsTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "logistics" && activeTab === t.id;
                  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("logistics");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            )}

            {/* Servis 2: Tapşırıqlar Servisi (:8002) */}
            {canAccessService("tasks") && (
            <div>
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                2. Tapşırıqlar Servisi (:8002)
              </div>
              <nav className="space-y-1">
                {tasksTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "tasks" && activeTab === t.id;
                  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("tasks");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            )}

            {/* Servis 3: Maliyyə Servisi (:8003) */}
            {canAccessService("finance") && (
            <div>
              <div className="px-3 mb-2 flex items-center justify-between">
                <span className="text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                  3. Maliyyə Servisi (:8003)
                </span>
                <button
                  onClick={() => toggleCompanionService("finance_service_enabled", !financeEnabled)}
                  className={`px-2 py-0.5 rounded-full text-[9px] font-semibold cursor-pointer ${
                    financeEnabled ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-white/10 text-[#CCCCCC]"
                  }`}
                >
                  {financeEnabled ? "Aktiv" : "Deaktiv"}
                </button>
              </div>
              <nav className="space-y-1">
                {financeTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "finance" && activeTab === t.id;
                  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("finance");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            )}

            {/* Servis 4: İnsan Resursları Servisi (:8004) */}
            {canAccessService("hr") && (
            <div>
              <div className="px-3 mb-2 flex items-center justify-between">
                <span className="text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                  4. İnsan Resursları (:8004)
                </span>
                <button
                  onClick={() => toggleCompanionService("hr_service_enabled", !hrEnabled)}
                  className={`px-2 py-0.5 rounded-full text-[9px] font-semibold cursor-pointer ${
                    hrEnabled ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-white/10 text-[#CCCCCC]"
                  }`}
                >
                  {hrEnabled ? "Aktiv" : "Deaktiv"}
                </button>
              </div>
              <nav className="space-y-1">
                {hrTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "hr" && activeTab === t.id;
                  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("hr");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            )}

            {/* Servis 5: CRM & Sosial Media (:8005) */}
            {canAccessService("crm") && (
            <div>
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                5. CRM &amp; Sosial Media (:8005)
              </div>
              <nav className="space-y-1">
                {crmTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "crm" && activeTab === t.id;
                  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("crm");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            )}

            {/* Servis 6: Hüquq & Gömrük (:8006) */}
            {canAccessService("legal") && (
            <div>
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                6. Hüquq &amp; Gömrük (:8006)
              </div>
              <nav className="space-y-1">
                {legalTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "legal" && activeTab === t.id;
                  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("legal");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            )}

            {/* Servis 7: Statistika & Analitika (:8007) */}
            {canAccessService("analytics") && (
            <div>
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                7. Statistika &amp; Analitika (:8007)
              </div>
              <nav className="space-y-1">
                {analyticsTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "analytics" && activeTab === t.id;
                  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("analytics");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            )}

            {/* Servis 8: Korporativ E-mail (mail.uyol.app) (:8008) */}
            {canAccessService("email") && (
            <div>
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                8. E-mail (mail.uyol.app) (:8008)
              </div>
              <nav className="space-y-1">
                {emailTabs.map((t) => {
                  const Icon = t.icon;
                  const isActive = activeService === "email" && activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setActiveService("email");
                        setActiveTab(t.id);
                        setMobileMenu(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-[10px] text-[12.5px] transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold"
                          : "text-[#F2F2F2]/85 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            )}

            {/* Digər Servislər (Yol Xəritəsi) */}
            <div>
              <div className="px-3 mb-2 text-[10.5px] font-semibold tracking-wider text-[#999999] uppercase">
                Digər Mikroservislər (Yol Xəritəsi)
              </div>
              <div className="space-y-1">
                {servicesCatalog
                  .filter((s) => s.id !== "logistics" && s.id !== "finance" && s.id !== "hr" && s.id !== "crm" && s.id !== "legal" && s.id !== "analytics")
                  .map((s) => {
                    const isFinance = s.id === "finance";
                    const isHr = s.id === "hr";
                    const toggledOn = (isFinance && financeEnabled) || (isHr && hrEnabled);
                    if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#F2F2F2] flex flex-col items-center justify-center gap-3">
        <UYolLogo variant="dark" size="lg" subtitle="Sessiya yoxlanılır..." />
      </div>
    );
  }

  return (
                      <div
                        key={s.id}
                        className={`flex items-center justify-between px-3 py-2 rounded-[10px] text-[12px] ${
                          activeService === s.id ? "bg-white/15 text-white" : "text-[#A3A3A3] hover:bg-white/5"
                        }`}
                      >
                        <button
                          onClick={() => {
                            setActiveService(s.id);
                            setMobileMenu(false);
                          }}
                          className="truncate text-left flex-1 cursor-pointer hover:text-white"
                        >
                          {s.order}. {s.name}
                        </button>
                        {isFinance || isHr ? (
                          <button
                            onClick={() =>
                              toggleCompanionService(
                                isFinance ? "finance_service_enabled" : "hr_service_enabled",
                                !toggledOn
                              )
                            }
                            className={`px-2 py-0.5 rounded-full text-[9.5px] font-semibold cursor-pointer ${
                              toggledOn ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-white/10 text-[#CCCCCC]"
                            }`}
                          >
                            {toggledOn ? "Alınıb" : "Alınmayıb"}
                          </button>
                        ) : (
                          <Lock className="w-3 h-3 shrink-0 opacity-60" />
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>

          <div className="p-3 border-t border-white/10 space-y-1.5 text-[11px]">
            <a
              href={`${ADMIN_API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>Admin API (:8000/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
            <a
              href={`${API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>Lojistika API (:8001/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
            <a
              href={`${TASKS_API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>Tapşırıqlar API (:8002/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
            <a
              href={`${FINANCE_API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>Maliyyə API (:8003/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
            <a
              href={`${HR_API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>HR API (:8004/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
            <a
              href={`${CRM_API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>CRM API (:8005/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
            <a
              href={`${LEGAL_API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>Hüquq API (:8006/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
            <a
              href={`${ANALYTICS_API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>Statistika API (:8007/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
            <a
              href={`${EMAIL_API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] bg-white/5 hover:bg-white/10 text-[#F2F2F2]"
            >
              <span>E-mail API (:8008/docs)</span>
              <ExternalLink className="w-3 h-3 text-[#DDF32C]" />
            </a>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[#FCFCFC] border-b border-[#E6E6E6] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenu(true)} className="lg:hidden p-2 rounded-[8px] bg-[#F2F2F7]">
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-[18px] font-semibold text-[#333333]">{activeTitle}</h1>
              <div className="text-[11px] text-[#3A3A3A]">
                Əsas valyuta: <b>{baseCurrency} ({currencySymbol(baseCurrency)})</b> · Maliyyə: <b>{financeEnabled ? "Aktiv" : "Yoxdur"}</b> · HR: <b>{hrEnabled ? "Aktiv" : "Yoxdur"}</b>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canAccessService("logistics") && (
              <>
                <button
                  onClick={() => setShowDeadlineModal(true)}
                  className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    Deadline Tarifi: <b>{logisticsSettings?.default_daily_delay_fee ?? 150} {logisticsSettings?.default_delay_fee_currency || "USD"}/gün</b>
                  </span>
                </button>
                <button
                  onClick={() => {
                    setActiveService("logistics");
                    setActiveTab("shipments");
                  }}
                  className="uyol-btn-primary px-3.5 py-1.5 text-[12px] cursor-pointer"
                >
                  + Yeni Daşıma
                </button>
              </>
            )}

            {/* Corporate Email Quick Shortcut (mail.uyol.app live unread count) */}
            <EmailHeaderShortcut
              onOpenEmail={() => {
                setActiveService("email");
                setActiveTab("inbox");
              }}
            />

            {/* Notifications Bell (Platform-Wide, Live Badge & Owner Approval Actions) */}
            <NotificationsBell
              onOpenAll={() => {
                setActiveService("admin");
                setActiveTab("notifications");
              }}
              onNotify={notify}
            />

            {/* Active User Pill + Logout */}
            <button
              onClick={() => {
                setActiveService("admin");
                setActiveTab("accounts");
              }}
              className="px-3 py-1.5 rounded-[10px] bg-[#F2F2F7] hover:bg-[#E6E6EE] text-[#1E1E1E] text-[12px] inline-flex items-center gap-2 cursor-pointer"
              title="Hesab İdarəetməsi / Profil"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="font-semibold">{currentUser?.full_name}</span>
              <span className="px-1.5 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold">
                {currentUser?.role_code}
              </span>
            </button>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-[10px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              title="Sistemdən çıxış"
            >
              <LogOut className="w-3.5 h-3.5" /> Çıxış
            </button>
          </div>
        </header>

        {toast && (
          <div className="mx-5 mt-4 p-3.5 rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between gap-3 text-[12.5px]">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#DDF32C] shrink-0" />
              <span>{toast}</span>
            </span>
            <button onClick={() => setToast(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        )}

        <main className="p-5 flex-1 max-w-[1600px] w-full mx-auto">
          {activeService === "admin" ? (
            <>
              {activeTab === "notifications" && (
                <NotificationsPageView currentUser={currentUser} onNotify={notify} />
              )}
              {activeTab === "accounts" && (
                <AccountManagementView
                  currentUser={currentUser}
                  onUserUpdated={loadAuth}
                  onLogout={handleLogout}
                  onNotify={notify}
                />
              )}
              {activeTab === "statistics" && <StatisticsWorkspace baseCurrency={baseCurrency} />}
              {activeTab === "valyuta" && !financeEnabled && (
                <ValyutaWorkspace onChanged={() => loadBootstrap(false)} onNotify={notify} />
              )}
              {activeTab === "logs" && <AuditLogsWorkspace />}
            </>
          ) : activeService === "logistics" ? (
            <>
              {activeTab === "overview" && (
                <LogisticsOverviewWorkspace
                  fx={fx}
                  onRefreshFx={() => loadBootstrap(true)}
                  onNavigate={(t) => {
                    setActiveService("logistics");
                    setActiveTab(t);
                  }}
                  onNotify={notify}
                />
              )}
              {activeTab === "shipments" && (
                <ShipmentsWorkspace currencies={currencies} settings={logisticsSettings} onNotify={notify} />
              )}
              {activeTab === "expenses" && (
                <GlobalExpensesWorkspace currencies={currencies} baseCurrency={baseCurrency} onNotify={notify} />
              )}
              {activeTab === "vehicles" && (
                <VehiclesWorkspace hrEnabled={hrEnabled} onNotify={notify} />
              )}
              {activeTab === "drivers" && !hrEnabled && <DriversWorkspace onNotify={notify} />}
              {activeTab === "consolidation" && <ConsolidationAndDispatchWorkspace />}
              {activeTab === "wms" && (
                <WmsAndRatesWorkspace mode="wms" currencies={currencies} baseCurrency={baseCurrency} onNotify={notify} />
              )}
              {activeTab === "rates" && (
                <WmsAndRatesWorkspace mode="rates" currencies={currencies} baseCurrency={baseCurrency} onNotify={notify} />
              )}
            </>
          ) : activeService === "tasks" ? (
            <>
              {activeTab === "kanban" && <TasksWorkspace onNotify={notify} />}
              {activeTab === "chat" && <TasksChatView onNotify={notify} />}
              {activeTab === "calendar" && <TasksCalendarView onNotify={notify} />}
              {activeTab === "reports" && <TasksReportsView />}
              {activeTab === "settings" && <TasksSettingsView onNotify={notify} />}
            </>
          ) : activeService === "finance" ? (
            <>
              <FinanceRoleBanner role={financeRole} onChangeRole={setFinanceRole} />
              {activeTab === "dashboard" && (
                <FinanceDashboardView
                  role={financeRole}
                  onNavigate={(t) => {
                    setActiveService("finance");
                    setActiveTab(t);
                  }}
                />
              )}
              {activeTab === "trips" && <FinanceTripPnlView role={financeRole} onNotify={notify} />}
              {activeTab === "invoices" && <FinanceInvoicesView role={financeRole} onNotify={notify} />}
              {activeTab === "arap" && <FinanceArApView role={financeRole} onNotify={notify} />}
              {activeTab === "treasury" && <FinanceTreasuryView role={financeRole} onNotify={notify} />}
              {activeTab === "fleet" && <FinanceFleetFinanceView role={financeRole} onNotify={notify} />}
              {activeTab === "fx1c" && <FinanceFxAnd1cView role={financeRole} onNotify={notify} />}
            </>
          ) : activeService === "hr" ? (
            <>
              {activeTab === "dashboard" && (
                <HrDashboardView
                  onNavigate={(t) => {
                    setActiveService("hr");
                    setActiveTab(t);
                  }}
                />
              )}
              {activeTab === "employees" && <HrEmployeesView onNotify={notify} />}
              {activeTab === "birthdays" && (
                <HrBirthdaysView
                  onNotify={notify}
                  onOpenChat={() => {
                    setActiveService("tasks");
                    setActiveTab("chat");
                  }}
                />
              )}
              {activeTab === "drivers" && <HrDriversComplianceView onNotify={notify} />}
              {activeTab === "contracts" && <HrContractsView onNotify={notify} />}
              {activeTab === "attendance" && <HrAttendanceView onNotify={notify} />}
              {activeTab === "leaves" && <HrLeavesView onNotify={notify} />}
              {activeTab === "payroll" && <HrPayrollView onNotify={notify} />}
              {activeTab === "recruitment" && <HrRecruitmentAndSafetyView onNotify={notify} />}
            </>
          ) : activeService === "crm" ? (
            <>
              {activeTab === "dashboard" && (
                <CrmDashboardView
                  onNavigate={(t) => {
                    setActiveService("crm");
                    setActiveTab(t);
                  }}
                />
              )}
              {activeTab === "accounts" && <CrmAccountsView onNotify={notify} />}
              {activeTab === "deals" && <CrmDealsPipelineView onNotify={notify} />}
              {activeTab === "quotes" && <CrmQuotesView onNotify={notify} />}
              {activeTab === "inbox" && <CrmSocialInboxView onNotify={notify} />}
              {activeTab === "campaigns" && <CrmSocialCampaignsView onNotify={notify} />}
              {activeTab === "activities" && <CrmActivitiesView onNotify={notify} />}
            </>
          ) : activeService === "legal" ? (
            <>
              {activeTab === "dashboard" && (
                <LegalDashboardView
                  onNavigate={(t) => {
                    setActiveService("legal");
                    setActiveTab(t);
                  }}
                />
              )}
              {activeTab === "documents" && <LegalDocumentVaultView onNotify={notify} />}
              {activeTab === "templates" && <LegalTemplatesBuilderView onNotify={notify} />}
              {activeTab === "customs" && <LegalCustomsView onNotify={notify} />}
              {activeTab === "contracts" && <LegalCommercialContractsView onNotify={notify} />}
              {activeTab === "claims" && <LegalClaimsView onNotify={notify} />}
              {activeTab === "permits" && <LegalPermitsView onNotify={notify} />}
            </>
          ) : activeService === "analytics" ? (
            <>
              {activeTab === "dashboard" && (
                <AnalyticsDashboardView
                  onOpenExport={() => {
                    setActiveService("analytics");
                    setActiveTab("export");
                  }}
                  onNotify={notify}
                />
              )}
              {activeTab === "export" && <AnalyticsExportStudioView onNotify={notify} />}
              {activeTab === "explorer" && <AnalyticsDataExplorerView onNotify={notify} />}
            </>
          ) : activeService === "email" ? (
            <EmailWorkspaceView activeTab={activeTab} currentUser={currentUser} onNotify={notify} />
          ) : selectedPlannedSvc ? (
            <div className="uyol-card p-10 max-w-2xl mx-auto text-center space-y-4">
              <div className="inline-flex px-3 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11.5px] font-semibold">
                Servis {selectedPlannedSvc.order} · Port {selectedPlannedSvc.port} · Planlaşdırılıb
              </div>
              <h2 className="text-[22px] font-semibold text-[#1E1E1E]">{selectedPlannedSvc.name}</h2>
              <p className="text-[13px] text-[#3A3A3A]">{selectedPlannedSvc.description}</p>
              <button
                onClick={() => {
                  setActiveService("logistics");
                  setActiveTab("overview");
                }}
                className="uyol-btn-primary px-5 py-2.5 text-[13px] cursor-pointer"
              >
                Lojistika Servisinə Qayıdın
              </button>
            </div>
          ) : null}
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
              <button type="button" onClick={() => setShowDeadlineModal(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <p className="text-[12px] text-[#3A3A3A]">
                Yük sahibi yükləmə və ya boşaltma deadline-ını gecikdirdikdə hər gün üçün hesablanacaq standart tarif:
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <input type="number" value={deadlineFeeDraft} onChange={(e) => setDeadlineFeeDraft(e.target.value)} className="uyol-input px-3 py-2" required />
                <CurrencySelect value={deadlineCurrDraft} onChange={setDeadlineCurrDraft} currencies={currencies} className="w-full" />
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Təsdiqləyin
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

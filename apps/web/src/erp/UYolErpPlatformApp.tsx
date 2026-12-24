"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Cake,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  CreditCard,
  Database,
  Download,
  FileBarChart,
  FileSignature,
  FileText,
  FolderArchive,
  Fuel,
  Gavel,
  Globe2,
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
  Megaphone,
  Menu,
  MessageCircle,
  Package,
  PhoneCall,
  PieChart,
  Plus,
  PlusCircle,
  Receipt,
  Route,
  Scale,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Table2,
  Target,
  TrendingUp,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Wand2,
  Warehouse,
  X,
} from "lucide-react";
import {
  apiFetch,
  clearAuthToken,
  getAuthToken,
} from "@/lib/api";
import { AccountManagementView } from "@/admin/AccountManagementView";
import { BalanceWorkspaceView } from "@/admin/BalanceWorkspaceView";
import { ServicesMarketplaceView } from "@/admin/ServicesMarketplaceView";
import { getServiceCatalogItem } from "@/admin/servicesCatalogData";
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
  LegalCustomsView,
  LegalPermitsView,
} from "@/legal/LegalCustomsAndCasesViews";
import { LegalContractsHubView } from "@/legal/LegalContractsHubView";
import { LegalDamageAndSigningView } from "@/legal/LegalDamageAndSigningView";
import { AnalyticsDashboardView } from "@/analytics/AnalyticsDashboardView";
import {
  AnalyticsDataExplorerView,
  AnalyticsExportStudioView,
} from "@/analytics/AnalyticsExportAndExplorerViews";
import { EmailHeaderShortcut, EmailWorkspaceView } from "@/email/EmailWorkspace";
import { LogisticsTirCarnetWorkspace } from "@/logistics/TirCarnetWorkspace";
import { RoadWorkspace } from "@/road/RoadWorkspace";
import { WebPageWorkspace } from "@/webpage/WebPageWorkspace";
import { MaruWorkspace } from "@/maru/MaruWorkspace";

export default function UYolErpPlatformApp() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);

  const [activeService, setActiveService] = useState<string>("logistics");
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [selectedMarketplaceServiceId, setSelectedMarketplaceServiceId] = useState<string | null>(null);
  const [businessBalance, setBusinessBalance] = useState<{ balance: number; currency: string; pending_count: number } | null>(null);
  const [balanceTopupFocusTick, setBalanceTopupFocusTick] = useState<number>(0);
  const [maruMsgCount, setMaruMsgCount] = useState<number>(0);
  const [servicesCatalog, setServicesCatalog] = useState<any[]>([]);
  const [adminConfig, setAdminConfig] = useState<any>(null);
  const [logisticsSettings, setLogisticsSettings] = useState<any>(null);
  const [fx, setFx] = useState<any>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [licenseAlert, setLicenseAlert] = useState<{ service?: string; expiresAt?: string | null; message: string } | null>(null);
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
      const u = {
        ...(me.user || {}),
        allowed_services: me.allowed_services ?? me.user?.allowed_services ?? [],
        allowed_sections: me.allowed_sections ?? me.user?.allowed_sections ?? {},
        service_licenses: me.service_licenses ?? me.user?.service_licenses ?? {},
      };
      setCurrentUser(u);
      setAuthChecked(true);
      const allowed: string[] = u?.allowed_services || [];
      const secMap: Record<string, string[]> = u?.allowed_sections || {};
      const isPriv = u?.role_code === "super_admin" || u?.role_code === "owner" || u?.account_tier === "business";
      const defaultTabFor = (svcId: string) =>
        svcId === "logistics"
          ? "overview"
          : svcId === "tasks"
            ? "kanban"
            : svcId === "admin"
              ? "accounts"
              : svcId === "email"
                ? "inbox"
                : svcId === "road" || svcId === "maru"
                  ? "home"
                  : "dashboard";
      const firstAllowedTabFor = (svcId: string): string | null => {
        if (isPriv) return defaultTabFor(svcId);
        const list = secMap[svcId];
        if (!Array.isArray(list)) return defaultTabFor(svcId);
        return list.length > 0 ? list[0] : null;
      };
      if (u?.role_code === "super_admin") {
        setActiveService("admin");
        setActiveTab("accounts");
      } else if (allowed.length === 0) {
        setActiveService("__profile__");
        setActiveTab("profile");
      } else if (allowed.includes("logistics") && firstAllowedTabFor("logistics")) {
        setActiveService("logistics");
        setActiveTab(firstAllowedTabFor("logistics")!);
      } else {
        const first =
          allowed.find((id) => id !== "admin" && firstAllowedTabFor(id) !== null) ||
          allowed.find((id) => firstAllowedTabFor(id) !== null);
        if (first) {
          setActiveService(first);
          setActiveTab(firstAllowedTabFor(first)!);
        } else {
          setActiveService("__profile__");
          setActiveTab("profile");
        }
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
  const financeRole =
    currentUser?.role_code === "super_admin" || currentUser?.role_code === "owner"
      ? "finance_admin"
      : currentUser?.role_code === "accountant"
        ? "accountant"
        : "operations_manager";
  const allowedServices: string[] = currentUser?.allowed_services || [];
  const allowedSections: Record<string, string[]> = currentUser?.allowed_sections || {};
  const serviceLicenses: Record<string, any> = currentUser?.service_licenses || {};
  const isSuperAdmin = currentUser?.role_code === "super_admin";
  const isBusinessAdmin =
    currentUser?.role_code === "owner" || currentUser?.account_tier === "business";

  const loadBusinessBalance = useCallback(async () => {
    if (!isBusinessAdmin) {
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
      // keep existing or null
    }
  }, [isBusinessAdmin]);

  useEffect(() => {
    if (authChecked && isBusinessAdmin) {
      loadBusinessBalance();
    }
  }, [authChecked, isBusinessAdmin, loadBusinessBalance]);

  // ONLY super_admin bypasses license checks; owner (ERP_BUSINESS_ADMIN) & ERP_USER strictly follow active serviceLicenses!
  const canAccessService = (svcId: string) => isSuperAdmin || allowedServices.includes(svcId);
  // Section-level permission for employees (default: ALL sections permitted unless owner restricted them)
  const canAccessSection = (svcId: string, tabId: string): boolean => {
    if (!canAccessService(svcId)) return false;
    if (isSuperAdmin || isBusinessAdmin || svcId === "admin") return true;
    const list = allowedSections[svcId];
    if (!Array.isArray(list)) return true;
    return list.includes(tabId);
  };
  const canManageAccounts = Boolean(
    currentUser?.permissions?.can_manage_employees ||
      currentUser?.role_code === "super_admin" ||
      currentUser?.role_code === "owner"
  );

  // Servis 0: Admin Servisi (:8000) — holds Bildirişlər, Hesablar/Rollar, Balans (Business Admin), Servislər (Marketplace), Statistika, Valyuta (if Finance=OFF), and Loglar!
  const adminTabs = [
    { id: "notifications", label: "Bildirişlər", icon: Bell },
    { id: "accounts", label: canManageAccounts ? "Hesablar & Rollar" : "Mənim Hesabım", icon: KeyRound },
    ...(isBusinessAdmin ? [{ id: "balance", label: "Balans", icon: Wallet }] : []),
    { id: "services", label: "Servislər", icon: Store },
    ...(canAccessService("admin") ? [{ id: "statistics", label: "Statistika", icon: BarChart3 }] : []),
    ...(canAccessService("admin") && !financeEnabled ? [{ id: "valyuta", label: "Valyuta", icon: Coins }] : []),
    ...(canAccessService("admin") && currentUser?.permissions?.can_view_audit_logs
      ? [{ id: "logs", label: "Loglar (Sahib)", icon: ShieldCheck }]
      : []),
  ];

  // Servis 1: Lojistika Servisi (:8001) — pure logistics operations (Sürücülər hidden if HR=ON)
  const logisticsTabs = [
    { id: "overview", label: "İcmal & Deadline", icon: LayoutDashboard },
    { id: "shipments", label: "Daşımalar & Deadline", icon: Package },
    { id: "expenses", label: "Əlavə Xərclər", icon: Receipt },
    { id: "vehicles", label: "Nəqliyyat Vasitələri (TIR)", icon: Truck },
    { id: "tir", label: "TIR Carnet", icon: BookOpen },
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

  // Servis 3: Maliyyə Servisi (:8003) — 8 1C-grade financial screens
  const financeTabs = [
    { id: "dashboard", label: "Maliyyə Paneli", icon: Wallet },
    { id: "trips", label: "Reys Rentabelliyi (P&L)", icon: TrendingUp },
    { id: "invoices", label: "Fakturalar & e-Qaimə", icon: FileText },
    { id: "company_pnl", label: "Şirkət P&L & Paylar", icon: BarChart3 },
    { id: "arap", label: "Debitor / Kreditor & Akt", icon: Scale },
    { id: "treasury", label: "Bank, Kassa & Təqvim", icon: Landmark },
    { id: "fleet", label: "Avtopark & Sürücü", icon: Fuel },
    { id: "fx1c", label: "Məzənnə, 1C & Jurnal", icon: Database },
  ];

  // Servis 4: İnsan Resursları Servisi (:8004) — 9 logistics HR modules
  const hrTabs = [
    { id: "dashboard", label: "HR İcmal", icon: Users },
    { id: "employees", label: "Əməkdaşlar & Hesablar", icon: UserPlus },
    { id: "payroll", label: "Maaş", icon: CreditCard },
    { id: "birthdays", label: "Ad Günləri (Təqvim)", icon: Cake },
    { id: "drivers", label: "Sürücü Sənədləri & Arxiv", icon: IdCard },
    { id: "contracts", label: "Müqavilələr", icon: FileSignature },
    { id: "attendance", label: "Davamiyyət & AETR", icon: CalendarClock },
    { id: "leaves", label: "Məzuniyyət & Ezamiyyət", icon: Calendar },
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

  // Servis 6: Hüquq & Gömrük (:8006) — 8 Legal, DGK Customs, All Contracts + Şablon Studiyası, Document Vault & Claims modules
  const legalTabs = [
    { id: "dashboard", label: "Hüquq İcmal", icon: Scale },
    { id: "customs", label: "Gömrük (DGK)", icon: Globe2 },
    { id: "contracts", label: "Müqavilələr", icon: FileSignature },
    { id: "documents", label: "Sənəd Arxivi & E-İmza", icon: FolderArchive },
    { id: "templates", label: "Şablon Studiyası", icon: Sparkles },
    { id: "claims", label: "Yük İddiaları (CMR)", icon: Gavel },
    { id: "damage_signing", label: "Zərər Aktı & İmza", icon: ShieldAlert },
    { id: "permits", label: "DOZVOL & İcazələr", icon: ShieldCheck },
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

  // Servis 9: Road (:8009) — Situasiya Əsaslı Reys, TIR Carnet & Avtopark
  const roadTabs = [
    { id: "home", label: "Ana səhifə", icon: Compass },
    { id: "yeni", label: "Yeni reys", icon: PlusCircle },
    { id: "reysler", label: "Reyslər", icon: Route },
    { id: "tir", label: "TIR Carnet", icon: BookOpen },
    { id: "avtopark", label: "Avtopark", icon: Truck },
    { id: "soraqca", label: "Soraqçalar", icon: Settings2 },
  ];

  // Servis 10: Web Page (:8010) — Landing Page Dashboard, Visual Templates, Custom Block Studio & Image/Figma Generator
  const webpageTabs = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "sites", label: "Şablonlar & Səhifələrim", icon: LayoutTemplate },
    { id: "builder", label: "Dizayn Studiyası", icon: Sparkles },
    { id: "ai_import", label: "Şəkil / Figma → Sayt", icon: Wand2 },
    { id: "leads", label: "Gələn Müraciətlər", icon: Inbox },
  ];

  // Servis 11: Maru (:8011) — Tam Funksional Reys & Lojistika Sistemi (native ERP sidebar nav)
  const maruTabs = [
    { id: "home", label: "Ana səhifə", icon: LayoutDashboard },
    { id: "reysler", label: "Reyslər", icon: Route },
    { id: "netice", label: "Nəticələr", icon: BarChart3 },
    { id: "xerc", label: "Xərclər", icon: Receipt },
    { id: "reyestr", label: "Invoice reyestri", icon: FileText },
    { id: "beyan", label: "Bəyannamələr", icon: Globe2 },
    { id: "muqavile", label: "Müqavilələr", icon: FileSignature },
    { id: "tir", label: "TIR Carnet", icon: BookOpen },
    { id: "maas", label: "Maaş", icon: CreditCard },
    { id: "audit", label: "Audit", icon: Clock },
    { id: "mesajlar", label: "Mesajlar", icon: MessageCircle },
    { id: "avtopark", label: "Avtopark", icon: Truck },
    { id: "soraqca", label: "Soraqçalar", icon: Settings2 },
  ];

  const sidebarServices = [
    { id: "email", label: "E-mail (mail.uyol.app)", tabs: emailTabs },
    { id: "logistics", label: "Lojistika", tabs: logisticsTabs },
    { id: "road", label: "Road", tabs: roadTabs },
    { id: "maru", label: "Maru", tabs: maruTabs },
    { id: "tasks", label: "Tapşırıqlar", tabs: tasksTabs },
    { id: "finance", label: "Maliyyə", tabs: financeTabs },
    { id: "hr", label: "İnsan Resursları", tabs: hrTabs },
    { id: "crm", label: "CRM & Sosial Media", tabs: crmTabs },
    { id: "legal", label: "Hüquq & Gömrük", tabs: legalTabs },
    { id: "analytics", label: "Statistika & Analitika", tabs: analyticsTabs },
    { id: "webpage", label: "Web Page", tabs: webpageTabs },
  ] as const;

  // Enforce section-level guard whenever employee lands on or navigates to a restricted section
  useEffect(() => {
    if (!authChecked || !currentUser) return;
    if (isSuperAdmin || isBusinessAdmin) return;
    if (activeService === "__profile__" || activeService === "__notifications__" || activeService === "admin") return;
    if (!canAccessService(activeService)) return;
    if (!canAccessSection(activeService, activeTab)) {
      const svcDef = sidebarServices.find((s) => s.id === activeService);
      const firstAllowedTab = svcDef?.tabs.find((t) => canAccessSection(activeService, t.id));
      if (firstAllowedTab) {
        setActiveTab(firstAllowedTab.id);
      } else {
        const fallbackSvc = sidebarServices.find(
          (s) => canAccessService(s.id) && s.tabs.some((t) => canAccessSection(s.id, t.id))
        );
        if (fallbackSvc) {
          const tab = fallbackSvc.tabs.find((t) => canAccessSection(fallbackSvc.id, t.id))!;
          setActiveService(fallbackSvc.id);
          setActiveTab(tab.id);
        } else {
          setActiveService("__profile__");
          setActiveTab("profile");
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authChecked, activeService, activeTab, currentUser]);

  // Distinct icon assigned to every ERP service (Sidebar headers, Locked rows, Topbar badge)
  const SERVICE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
    admin: ShieldCheck,
    email: Mail,
    logistics: Truck,
    road: Compass,
    maru: Route,
    tasks: Kanban,
    finance: Wallet,
    hr: Users,
    crm: Target,
    legal: Scale,
    analytics: PieChart,
    webpage: LayoutTemplate,
  };
  const ActiveServiceIcon =
    activeService === "__profile__"
      ? KeyRound
      : activeService === "__notifications__"
        ? Bell
        : SERVICE_ICONS[activeService] || Layers;

  const selectedMarketplaceSvc =
    activeService === "admin" && activeTab === "services"
      ? getServiceCatalogItem(selectedMarketplaceServiceId)
      : undefined;

  const activeTitle =
    activeService === "__profile__"
      ? "Mənim Hesabım & Təhlükəsizlik"
      : activeService === "__notifications__"
        ? "Bildirişlər"
        : activeService === "admin"
      ? selectedMarketplaceSvc
        ? `Admin · Servislər · ${selectedMarketplaceSvc.name}`
        : `Admin · ${adminTabs.find((t) => t.id === activeTab)?.label || "Statistika"}`
      : activeService === "logistics"
        ? `Lojistika · ${logisticsTabs.find((t) => t.id === activeTab)?.label || "İcmal"}`
        : activeService === "road"
          ? `Road · ${roadTabs.find((t) => t.id === activeTab)?.label || "Ana səhifə"}`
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
                      : activeService === "webpage"
                        ? `Web Page · ${webpageTabs.find((t) => t.id === activeTab)?.label || "Dashboard"}`
                        : activeService === "maru"
                          ? `Maru · ${maruTabs.find((t) => t.id === activeTab)?.label || "Ana səhifə"}`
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
            {/* 1. Admin — STRICTLY owner-only (ERP_BUSINESS_ADMIN & SUPER_ADMIN); hidden completely for employees */}
            {canAccessService("admin") && (
              <div>
                <div className="px-3 mb-2 flex items-center justify-between gap-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Admin</span>
                  </span>
                </div>
                <nav className="space-y-1">
                  {adminTabs.map((t) => {
                    const Icon = t.icon;
                    const isActive = activeService === "admin" && activeTab === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => {
                          setActiveService("admin");
                          setActiveTab(t.id);
                          if (t.id === "services") {
                            setSelectedMarketplaceServiceId(null);
                          }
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

            {/* Active & Permitted Services & Sections ONLY — unauthorized services or sections are completely hidden */}
            {sidebarServices.map((svc) => {
              const hasAccess = canAccessService(svc.id);
              if (!hasAccess) {
                return null;
              }
              const visibleTabs = svc.tabs.filter((t) => canAccessSection(svc.id, t.id));
              if (visibleTabs.length === 0) {
                return null;
              }
              const lic = serviceLicenses[svc.id];
              const isExpiringSoon =
                !isSuperAdmin &&
                !lic?.mandatory &&
                lic &&
                !lic.expired &&
                typeof lic.daysLeft === "number" &&
                lic.daysLeft <= 5;
              const SvcIcon = SERVICE_ICONS[svc.id] || Layers;

              return (
                <div key={svc.id}>
                  <div className="px-3 mb-2 flex items-center justify-between gap-2 text-[10.5px] font-semibold tracking-wider text-[#DDF32C] uppercase">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <SvcIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{svc.label}</span>
                    </span>
                    {isExpiringSoon && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#1E1E1E] text-[9.5px] font-bold normal-case shrink-0">
                        {lic.daysLeft} gün qalıb
                      </span>
                    )}
                  </div>
                  <nav className="space-y-1">
                    {visibleTabs.map((t) => {
                      const Icon = t.icon;
                      const isActive = activeService === svc.id && activeTab === t.id;
                      const showMaruBadge = svc.id === "maru" && t.id === "mesajlar" && maruMsgCount > 0;
                      return (
                        <button
                          key={t.id}
                          onClick={() => {
                            setActiveService(svc.id);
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
                          <span className="truncate flex-1 text-left">{t.label}</span>
                          {showMaruBadge && (
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                isActive ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-red-500 text-white"
                              }`}
                            >
                              {maruMsgCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </nav>
                </div>
              );
            })}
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
            <div className="w-9 h-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
              <ActiveServiceIcon className="w-4.5 h-4.5" />
            </div>
            <div>
              <h1 className="text-[18px] font-semibold text-[#333333]">{activeTitle}</h1>
              <div className="text-[11px] text-[#3A3A3A]">
                {currentUser?.company_name || "U YOL ERP"} · Əsas valyuta: <b>{baseCurrency} ({currencySymbol(baseCurrency)})</b>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canAccessService("logistics") && (
              <>
                {canAccessSection("logistics", "overview") && (
                  <button
                    onClick={() => setShowDeadlineModal(true)}
                    className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      Deadline Tarifi: <b>{logisticsSettings?.default_daily_delay_fee ?? 150} {logisticsSettings?.default_delay_fee_currency || "USD"}/gün</b>
                    </span>
                  </button>
                )}
                {canAccessSection("logistics", "shipments") && (
                  <button
                    onClick={() => {
                      setActiveService("logistics");
                      setActiveTab("shipments");
                    }}
                    className="uyol-btn-primary px-3.5 py-1.5 text-[12px] cursor-pointer"
                  >
                    + Yeni Daşıma
                  </button>
                )}
              </>
            )}

            {/* Business Admin Only: Topbar Balance Widget + Quick "+" Button */}
            {isBusinessAdmin && (
              <div className="inline-flex items-center rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] border border-[#1E1E1E] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setActiveService("admin");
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
                <button
                  type="button"
                  onClick={() => {
                    setActiveService("admin");
                    setActiveTab("balance");
                    setBalanceTopupFocusTick((n) => n + 1);
                  }}
                  className="px-2.5 py-1.5 bg-[#DDF32C] text-[#1E1E1E] hover:brightness-95 transition-all inline-flex items-center justify-center cursor-pointer font-bold"
                  title="Balansı artır (Admin → Balans)"
                  aria-label="Balansı artır"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            )}

            {/* Corporate Email Quick Shortcut (mail.uyol.app live unread count) */}
            {canAccessSection("email", "inbox") && (
              <EmailHeaderShortcut
                onOpenEmail={() => {
                  setActiveService("email");
                  setActiveTab("inbox");
                }}
              />
            )}

            {/* Notifications Bell (Platform-Wide, Live Badge & Owner Approval Actions) */}
            <NotificationsBell
              onOpenAll={() => {
                if (canAccessService("admin")) {
                  setActiveService("admin");
                  setActiveTab("notifications");
                } else {
                  setActiveService("__notifications__");
                  setActiveTab("notifications");
                }
              }}
              onNotify={notify}
            />

            {/* Active User Pill + Logout */}
            <button
              onClick={() => {
                if (canAccessService("admin")) {
                  setActiveService("admin");
                  setActiveTab("accounts");
                } else {
                  setActiveService("__profile__");
                  setActiveTab("profile");
                }
              }}
              className="px-3 py-1.5 rounded-[10px] bg-[#F2F2F7] hover:bg-[#E6E6EE] text-[#1E1E1E] text-[12px] inline-flex items-center gap-2 cursor-pointer"
              title="Mənim Hesabım / Profil"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="font-semibold">{currentUser?.full_name}</span>
              <span className="px-1.5 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold">
                {currentUser?.position || currentUser?.role_code}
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

        {licenseAlert && (
          <div className="mx-5 mt-4 p-3.5 rounded-[10px] bg-amber-50 border border-amber-400 text-amber-950 flex items-center justify-between gap-3 text-[12.5px]">
            <span className="inline-flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <b>Servis Lisenziyası Xəbərdarlığı:</b> {licenseAlert.message}
                {licenseAlert.expiresAt ? ` (Bitmə tarixi: ${licenseAlert.expiresAt.slice(0, 10)})` : ""}
              </span>
            </span>
            <button onClick={() => setLicenseAlert(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        )}

        {toast && (
          <div className="mx-5 mt-4 p-3.5 rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between gap-3 text-[12.5px]">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#DDF32C] shrink-0" />
              <span>{toast}</span>
            </span>
            <button onClick={() => setToast(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        )}

        <main className={`${activeService === "maru" ? "p-0 max-w-none" : "p-5 max-w-[1600px]"} flex-1 w-full mx-auto`}>
          {activeService === "__notifications__" ? (
            <NotificationsPageView currentUser={currentUser} onNotify={notify} />
          ) : activeService === "__profile__" ? (
            <AccountManagementView
              currentUser={currentUser}
              onUserUpdated={loadAuth}
              onLogout={handleLogout}
              onNotify={notify}
            />
          ) : activeTab === "__locked__" || !canAccessService(activeService) ? (
            <div className="uyol-card p-10 max-w-xl mx-auto mt-8 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
                <Lock className="w-7 h-7" />
              </div>
              <div className="inline-flex px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-[11.5px] font-bold">
                {serviceLicenses[activeService]?.expired ? "1 Aylıq Lisenziya Müddəti Bitib" : "Servis Aktiv Deyil"}
              </div>
              <h2 className="text-[20px] font-bold text-[#1E1E1E]">
                Bu servis aktiv deyil və ya giriş icazəniz yoxdur
              </h2>
              <p className="text-[13px] text-[#444444] leading-relaxed">
                Bu servis hazırda hesabınız üçün aktiv deyil. Ətraflı məlumat üçün rəhbərlik və ya <b>UYOL Admin</b> ilə əlaqə saxlayın.
              </p>
              {serviceLicenses[activeService]?.expiresAt && (
                <div className="text-[12px] font-mono text-[#555555] bg-[#F2F2F7] inline-block px-3 py-1.5 rounded-[8px]">
                  Bitmə tarixi: {String(serviceLicenses[activeService].expiresAt).slice(0, 16).replace("T", " ")} UTC
                </div>
              )}
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                {canAccessService("admin") && (
                  <button
                    onClick={() => {
                      const lockedId = activeService;
                      setActiveService("admin");
                      setActiveTab("services");
                      setSelectedMarketplaceServiceId(lockedId);
                    }}
                    className="uyol-btn-primary px-5 py-2.5 text-[13px] cursor-pointer"
                  >
                    Servislər Kataloquna Bax
                  </button>
                )}
                <button
                  onClick={() => {
                    setActiveService("email");
                    setActiveTab("inbox");
                  }}
                  className="uyol-btn-secondary px-5 py-2.5 text-[13px] cursor-pointer"
                >
                  E-mail Servisinə Qayıt
                </button>
              </div>
            </div>
          ) : !canAccessSection(activeService, activeTab) ? (
            <div className="uyol-card p-10 max-w-xl mx-auto mt-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-[18px] font-bold text-[#1E1E1E]">Bu bölməyə giriş icazəniz yoxdur</h2>
              <p className="text-[12.5px] text-[#555555]">
                Bu bölmə rəhbərlik tərəfindən hesabınız üçün məhdudlaşdırılıb.
              </p>
            </div>
          ) : activeService === "admin" ? (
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
              {activeTab === "balance" && isBusinessAdmin && (
                <BalanceWorkspaceView
                  allowedServices={allowedServices}
                  serviceLicenses={serviceLicenses}
                  focusTopupTick={balanceTopupFocusTick}
                  onBalanceUpdated={setBusinessBalance}
                  onOpenMarketplace={() => {
                    setActiveService("admin");
                    setActiveTab("services");
                    setSelectedMarketplaceServiceId(null);
                  }}
                  onNotify={notify}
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
                    if (svcId === "admin" && tabId === "valyuta" && financeEnabled) {
                      if (canAccessService("finance")) {
                        setActiveService("finance");
                        setActiveTab("fx1c");
                      } else {
                        notify("Maliyyə servisi aktiv olduğundan valyuta idarəetməsi Maliyyə servisinə köçürülüb.");
                      }
                      return;
                    }
                    if (svcId === "admin" && tabId === "balance" && !isBusinessAdmin) {
                      notify("Balans bölməsi yalnız biznes adminlər (ERP_BUSINESS_ADMIN) üçün açıqdır.");
                      return;
                    }
                    if (svcId === "admin" && tabId === "logs" && !currentUser?.permissions?.can_view_audit_logs) {
                      notify("Silinməz audit logları yalnız şirkət sahibi üçün açıqdır.");
                      return;
                    }
                    setActiveService(svcId);
                    setActiveTab(tabId || "dashboard");
                    if (svcId === "admin" && tabId === "services") {
                      setSelectedMarketplaceServiceId(null);
                    }
                  }}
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
              {activeTab === "tir" && <LogisticsTirCarnetWorkspace onNotify={notify} />}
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
              {activeTab === "dashboard" && (
                <FinanceDashboardView
                  role={financeRole}
                  onNavigate={(t) => {
                    setActiveService("finance");
                    setActiveTab(t);
                  }}
                />
              )}
              {activeTab === "company_pnl" && <FinanceCompanyPnlView role={financeRole} onNotify={notify} />}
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
              {activeTab === "payroll" && <SalaryManagementWorkspace onNotify={notify} />}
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
              {activeTab === "contracts" && <LegalContractsHubView onNotify={notify} />}
              {activeTab === "claims" && <LegalClaimsView onNotify={notify} />}
              {activeTab === "damage_signing" && <LegalDamageAndSigningView onNotify={notify} />}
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
          ) : activeService === "road" ? (
            <RoadWorkspace
              activeTab={activeTab}
              onSelectTab={(tb) => setActiveTab(tb)}
              userName={currentUser?.full_name || "Dispetçer"}
              readOnly={Boolean(currentUser?.permissions?.can_view_trips_readonly)}
              onNotify={notify}
            />
          ) : activeService === "webpage" ? (
            <WebPageWorkspace
              activeTab={activeTab}
              onSelectTab={(tb) => setActiveTab(tb)}
              onNotify={notify}
            />
          ) : activeService === "maru" ? (
            <MaruWorkspace
              activeTab={activeTab}
              currentUser={currentUser}
              readOnly={Boolean(currentUser?.permissions?.can_view_trips_readonly)}
              onRouteSync={(navTab) => {
                if (navTab && maruTabs.some((t) => t.id === navTab) && canAccessSection("maru", navTab)) {
                  setActiveTab((prev) => (prev === navTab ? prev : navTab));
                }
              }}
              onMsgCountChange={setMaruMsgCount}
            />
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

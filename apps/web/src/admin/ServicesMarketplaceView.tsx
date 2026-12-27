"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Blocks,
  CalendarClock,
  CheckCircle2,
  Compass,
  Copy,
  Database,
  FileSpreadsheet,
  Globe2,
  Layers,
  LayoutTemplate,
  Link2,
  Lock,
  Mail,
  PieChart,
  Route,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Target,
  Truck,
  Users,
  Wallet,
  Kanban,
  Bell,
} from "lucide-react";
import {
  ErpServiceCatalogItem,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_SERVICES_CATALOG,
  ServiceCategory,
  getServiceCatalogItem,
} from "./servicesCatalogData";

interface LicenseRecord {
  serviceId?: string;
  enabled?: boolean;
  grantedAt?: string | null;
  expiresAt?: string | null;
  durationMonths?: number;
  daysLeft?: number | null;
  expired?: boolean;
  mandatory?: boolean;
  ownerOnly?: boolean;
}

interface ServicesMarketplaceViewProps {
  allowedServices: string[];
  serviceLicenses: Record<string, LicenseRecord>;
  isSuperAdmin: boolean;
  selectedServiceId: string | null;
  onSelectServiceId: (id: string | null) => void;
  onOpenService: (serviceId: string, tabId?: string) => void;
  onNotify: (msg: string) => void;
}

const SERVICE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  admin: ShieldCheck,
  email: Mail,
  logistics: Truck,
  road: Compass,
  tasks: Kanban,
  finance: Wallet,
  hr: Users,
  crm: Target,
  legal: Scale,
  analytics: PieChart,
  webpage: LayoutTemplate,
  telegram: Mail,
  tracking: Compass,
  studio: Blocks,
};

function formatDateShort(iso?: string | null): string {
  if (!iso) return "—";
  return String(iso).slice(0, 10);
}

export function ServicesMarketplaceView({
  allowedServices,
  serviceLicenses,
  isSuperAdmin,
  selectedServiceId,
  onSelectServiceId,
  onOpenService,
  onNotify,
}: ServicesMarketplaceViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory | "ALL">("ALL");
  const [accessFilter, setAccessFilter] = useState<"ALL" | "ACTIVE" | "LOCKED">("ALL");

  const getAccessState = (serviceId: string) => {
    const lic = serviceLicenses?.[serviceId];
    const item = getServiceCatalogItem(serviceId);
    const isMandatory = Boolean(lic?.mandatory || item?.mandatoryForOwner);
    const hasAccess = isSuperAdmin || isMandatory || allowedServices.includes(serviceId);
    const isExpired = !isSuperAdmin && !isMandatory && Boolean(lic?.expired);
    const daysLeft = !isMandatory && typeof lic?.daysLeft === "number" ? lic.daysLeft : null;
    const isExpiringSoon = !isSuperAdmin && !isMandatory && hasAccess && !isExpired && daysLeft !== null && daysLeft <= 5;
    return { lic, isMandatory, hasAccess, isExpired, daysLeft, isExpiringSoon };
  };

  const stats = useMemo(() => {
    let active = 0;
    let expiringSoon = 0;
    let locked = 0;
    for (const s of MARKETPLACE_SERVICES_CATALOG) {
      const st = getAccessState(s.id);
      if (st.hasAccess) {
        active += 1;
        if (st.isExpiringSoon) expiringSoon += 1;
      } else {
        locked += 1;
      }
    }
    return { total: MARKETPLACE_SERVICES_CATALOG.length, active, expiringSoon, locked };
  }, [allowedServices, serviceLicenses, isSuperAdmin]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MARKETPLACE_SERVICES_CATALOG.filter((svc) => {
      if (selectedCategory !== "ALL" && svc.category !== selectedCategory) return false;
      const st = getAccessState(svc.id);
      if (accessFilter === "ACTIVE" && !st.hasAccess) return false;
      if (accessFilter === "LOCKED" && st.hasAccess) return false;
      if (!q) return true;
      const hay = [
        svc.name,
        svc.shortName,
        svc.tagline,
        svc.category,
        svc.summary,
        ...svc.highlights,
        ...svc.modules.map((m) => `${m.title} ${m.description}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [searchQuery, selectedCategory, accessFilter, allowedServices, serviceLicenses, isSuperAdmin]);

  const selectedService = useMemo(() => {
    const found = getServiceCatalogItem(selectedServiceId);
    return found && found.sellable !== false ? found : undefined;
  }, [selectedServiceId]);

  // =========================================================================
  // DETAILS PAGE VIEW
  // =========================================================================
  if (selectedService) {
    const Icon = SERVICE_ICONS[selectedService.id] || Blocks;
    const access = getAccessState(selectedService.id);
    const relatedServices = selectedService.integrations
      .map((id) => getServiceCatalogItem(id))
      .filter((x): x is ErpServiceCatalogItem => Boolean(x && x.sellable !== false));

    const totalDays = (access.lic?.durationMonths || 1) * 30;
    const progressPct =
      access.daysLeft !== null && totalDays > 0
        ? Math.max(0, Math.min(100, Math.round((access.daysLeft / totalDays) * 100)))
        : 100;

    const copyActivationRequest = async () => {
      const text = `Salam, UYOL ERP üzərində "${selectedService.name}" (${selectedService.id}) servisinin aktivləşdirilməsini / 1 aylıq lisenziyasının yenilənməsini xahiş edirik.`;
      try {
        await navigator.clipboard.writeText(text);
        onNotify("Aktivləşdirmə sorğu mətni kopyalandı — UYOL Admin ilə paylaşa bilərsiniz.");
      } catch {
        onNotify("Aktivləşdirmək və ya yeniləmək üçün UYOL Admin ilə əlaqə saxlayın (admin@uyol.app).");
      }
    };

    return (
      <div className="space-y-6">
        {/* Top Breadcrumb & Back Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[12.5px]">
            <button
              onClick={() => onSelectServiceId(null)}
              className="uyol-btn-secondary px-3 py-1.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium cursor-pointer hover:bg-[#1E1E1E] hover:text-[#DDF32C] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Bütün servislərə qayıt</span>
            </button>
            <span className="text-[#999999]">/</span>
            <button
              onClick={() => onSelectServiceId(null)}
              className="text-[#555555] hover:text-[#1E1E1E] cursor-pointer"
            >
              Servislər
            </button>
            <span className="text-[#999999]">/</span>
            <span className="font-semibold text-[#1E1E1E]">{selectedService.name}</span>
          </div>

          <div className="flex items-center gap-1.5 text-[11.5px] text-[#555555]">
            <span className="px-2.5 py-1 rounded-full bg-[#FCFCFC] border border-[#E6E6E6] font-mono">
              {selectedService.code}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] font-medium">
              {selectedService.category}
            </span>
          </div>
        </div>

        {/* Hero Banner */}
        <div className="rounded-[16px] bg-[#1E1E1E] text-[#F2F2F2] p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-14 h-14 rounded-[14px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
                <Icon className="w-7 h-7" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[24px] font-bold text-white leading-tight">
                    {selectedService.name}
                  </h2>
                  {isSuperAdmin ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#DDF32C]/20 text-[#DDF32C] border border-[#DDF32C]/40 text-[11px] font-semibold">
                      Limitsiz Giriş (Super Admin)
                    </span>
                  ) : access.isMandatory ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-bold">
                      Sahibkar üçün məcburi · Aktiv
                    </span>
                  ) : access.hasAccess ? (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        access.isExpiringSoon
                          ? "bg-amber-400 text-[#1E1E1E]"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                      }`}
                    >
                      {access.isExpiringSoon
                        ? `Aktiv · ${access.daysLeft} gün qalıb`
                        : "Aktiv Lisenziya"}
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-red-500/20 text-red-200 border border-red-400/35 text-[11px] font-semibold inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      {access.isExpired ? "Müddəti bitib" : "Aktiv deyil"}
                    </span>
                  )}
                </div>
                <p className="text-[13.5px] text-[#D4D4DC] mt-1">{selectedService.tagline}</p>
              </div>
            </div>

            <p className="text-[13.5px] text-[#E6E6EE] leading-relaxed">
              {selectedService.fullDescription}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              {selectedService.highlights.map((h) => (
                <span
                  key={h}
                  className="px-3 py-1 rounded-full bg-white/10 text-[#F2F2F2] text-[11.5px] inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#DDF32C] shrink-0" />
                  <span>{h}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Right Status & Action Box */}
          <div className="lg:col-span-4 rounded-[14px] bg-white/5 border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] uppercase tracking-wider text-[#BDBDC7] font-semibold">
                Lisenziya & Giriş Statusu
              </span>
              <span className="text-[11px] text-[#DDF32C] font-semibold">
                {selectedService.modules.length} modul
              </span>
            </div>

            {isSuperAdmin ? (
              <div className="text-[12.5px] text-[#E0E0E8] space-y-1">
                <div className="font-semibold text-white">Tam İdarəçi Səlahiyyəti</div>
                <p className="text-[12px] text-[#BDBDC7]">
                  Super Admin olaraq bütün ERP servislərinə və modullarına limitsiz girişiniz var.
                </p>
              </div>
            ) : access.isMandatory ? (
              <div className="text-[12.5px] text-[#E0E0E8] space-y-1">
                <div className="font-semibold text-[#DDF32C]">Sahibkar üçün Məcburi Servis</div>
                <p className="text-[12px] text-[#BDBDC7]">
                  Bu servis şirkət sahibkarı üçün daimi olaraq aktivdir və əlavə abunəlik tələb etmir.
                </p>
              </div>
            ) : access.hasAccess ? (
              <div className="space-y-2.5 text-[12px]">
                <div className="flex items-center justify-between">
                  <span className="text-[#BDBDC7]">Başlama tarixi:</span>
                  <span className="font-mono text-white">{formatDateShort(access.lic?.grantedAt)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#BDBDC7]">Bitmə tarixi:</span>
                  <span className="font-mono text-white">{formatDateShort(access.lic?.expiresAt)}</span>
                </div>
                {access.daysLeft !== null && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span className="text-[#BDBDC7]">Qalan müddət</span>
                      <span
                        className={`font-bold ${
                          access.isExpiringSoon ? "text-amber-300" : "text-[#DDF32C]"
                        }`}
                      >
                        {access.daysLeft} gün
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          access.isExpiringSoon ? "bg-amber-400" : "bg-[#DDF32C]"
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2 text-[12px] text-[#D4D4DC]">
                <p>
                  {access.isExpired
                    ? "Bu servisin 1 aylıq istifadə müddəti başa çatıb. Yenidən aktivləşdirmək üçün UYOL Admin ilə əlaqə saxlayın."
                    : "Bu servis hazırda şirkətinizin aktiv paketində deyil. Aktivləşdirmək üçün UYOL Admin komandasına müraciət edə bilərsiniz."}
                </p>
                {access.lic?.expiresAt && (
                  <div className="text-[11.5px] font-mono text-amber-200">
                    Son bitmə tarixi: {formatDateShort(access.lic.expiresAt)}
                  </div>
                )}
              </div>
            )}

            <div className="pt-1 space-y-2">
              {access.hasAccess ? (
                <button
                  onClick={() => onOpenService(selectedService.id, selectedService.defaultTab)}
                  className="uyol-btn-primary w-full py-2.5 px-4 text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Servisi Aç</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={copyActivationRequest}
                  className="uyol-btn-primary w-full py-2.5 px-4 text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  <span>Aktivləşdirmə Sorğusunu Kopyala</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Main Content Grid: Left = Modules & Benefits, Right = Specs & Integrations */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 columns */}
          <div className="lg:col-span-8 space-y-6">
            {/* Modules & Detailed Functionality */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[17px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#1E1E1E]" />
                  <span>Funksionallıq və Alt Modullar ({selectedService.modules.length})</span>
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {selectedService.modules.map((mod, idx) => (
                  <div
                    key={mod.title}
                    className="uyol-card p-4.5 flex flex-col justify-between gap-3 hover:border-[#1E1E1E]/35 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="w-6 h-6 rounded-[7px] bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <h4 className="text-[14px] font-semibold text-[#1E1E1E] leading-snug">
                            {mod.title}
                          </h4>
                        </div>
                        {mod.badge && (
                          <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#333333] text-[10px] font-semibold shrink-0">
                            {mod.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-[#444444] leading-relaxed">
                        {mod.description}
                      </p>
                    </div>

                    {access.hasAccess && mod.tabId && (
                      <div className="pt-2 border-t border-[#EFEFEF]">
                        <button
                          onClick={() => onOpenService(selectedService.id, mod.tabId)}
                          className="text-[12px] font-semibold text-[#1E1E1E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Bu bölməyə keç</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Business Value / Benefits */}
            <section className="uyol-card p-6 space-y-3.5">
              <h3 className="text-[16px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
                <BarChart3 className="w-5 h-5" />
                <span>Lojistika Şirkəti Üçün Əsas Üstünlüklər</span>
              </h3>
              <ul className="space-y-2.5">
                {selectedService.benefits.map((b) => (
                  <li key={b} className="flex items-start gap-2.5 text-[13px] text-[#333333] leading-relaxed">
                    <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Right 4 columns */}
          <aside className="lg:col-span-4 space-y-4">
            {/* Target Roles */}
            <div className="uyol-card p-5 space-y-3">
              <h4 className="text-[14px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
                <Users className="w-4 h-4" />
                <span>Kimlər Üçün Nəzərdə Tutulub?</span>
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {selectedService.targetRoles.map((role) => (
                  <span
                    key={role}
                    className="px-2.5 py-1 rounded-[8px] bg-[#F2F2F7] text-[#1E1E1E] text-[12px] font-medium"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </div>

            {/* Technical Specs */}
            <div className="uyol-card p-5 space-y-3">
              <h4 className="text-[14px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
                <Database className="w-4 h-4" />
                <span>Texniki İmkanlar</span>
              </h4>
              <div className="space-y-2.5 text-[12.5px]">
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#F0F0F0]">
                  <span className="text-[#555555] inline-flex items-center gap-1.5">
                    <Blocks className="w-3.5 h-3.5" /> Dinamik Sütunlar
                  </span>
                  <span className="font-semibold text-[#1E1E1E] text-right">
                    {selectedService.specs.dynamicColumns ? "Dəstəklənir (DB + Fayl)" : "Standart sxem"}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#F0F0F0]">
                  <span className="text-[#555555] inline-flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3.5 h-3.5" /> İxrac Formatları
                  </span>
                  <span className="font-semibold text-[#1E1E1E] text-right">
                    {selectedService.specs.exportFormats.join(", ")}
                  </span>
                </div>

                {selectedService.specs.multiCurrency && (
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#F0F0F0]">
                    <span className="text-[#555555] inline-flex items-center gap-1.5">
                      <Globe2 className="w-3.5 h-3.5" /> Çoxvalyutalılıq
                    </span>
                    <span className="font-semibold text-emerald-700">AZN, USD, EUR, TRY, RUB...</span>
                  </div>
                )}

                {selectedService.specs.realtimeAlerts && (
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#F0F0F0]">
                    <span className="text-[#555555] inline-flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5" /> Canlı Xəbərdarlıqlar
                    </span>
                    <span className="font-semibold text-emerald-700">Aktiv</span>
                  </div>
                )}

                {selectedService.specs.externalSync && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[#555555] inline-flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5" /> Xarici Əlaqə
                    </span>
                    <span className="font-semibold text-[#1E1E1E] text-right">
                      {selectedService.specs.externalSync}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Integrated Services */}
            {relatedServices.length > 0 && (
              <div className="uyol-card p-5 space-y-3">
                <h4 className="text-[14px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
                  <Link2 className="w-4 h-4" />
                  <span>İnteqrasiya Olunduğu Servislər</span>
                </h4>
                <p className="text-[11.5px] text-[#555555]">
                  Ətraflı məlumat üçün istənilən servisin üzərinə klikləyin:
                </p>
                <div className="space-y-2">
                  {relatedServices.map((rel) => {
                    const RelIcon = SERVICE_ICONS[rel.id] || Blocks;
                    const relAccess = getAccessState(rel.id);
                    return (
                      <button
                        key={rel.id}
                        onClick={() => onSelectServiceId(rel.id)}
                        className="w-full p-2.5 rounded-[10px] bg-[#F6F6FA] hover:bg-[#1E1E1E] hover:text-white transition-colors flex items-center justify-between gap-2 text-left cursor-pointer group"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] group-hover:bg-[#DDF32C] group-hover:text-[#1E1E1E] flex items-center justify-center shrink-0 transition-colors">
                            <RelIcon className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-semibold truncate">{rel.name}</div>
                            <div className="text-[10.5px] text-[#666666] group-hover:text-[#CFCFD8] truncate">
                              {relAccess.hasAccess ? "Aktiv" : "Aktiv deyil"} · {rel.modules.length} modul
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 shrink-0 opacity-60 group-hover:opacity-100" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MARKETPLACE CATALOG LIST VIEW
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Dark Brand Hero Banner */}
      <div className="rounded-[16px] bg-[#1E1E1E] text-[#F2F2F2] p-6 md:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DDF32C]/15 border border-[#DDF32C]/35 text-[#DDF32C] text-[11px] font-semibold">
            <Store className="w-3.5 h-3.5" />
            <span>UYOL ERP · SERVİSLƏR MARKETPLACE</span>
          </div>
          <h2 className="text-[22px] md:text-[25px] font-bold text-white leading-tight">
            Lojistika Biznesiniz Üçün {stats.total} Müstəqil ERP Servisi
          </h2>
          <p className="text-[13px] text-[#CFCFD8] leading-relaxed">
            Hər servis öz müstəqil funksionallığına malikdir və digər servislərlə vahid ekosistemdə işləyir.
            İstənilən servisin <b>Ətraflı bax</b> səhifəsinə daxil olaraq bütün modulları, üstünlükləri və inteqrasiyaları incələyə bilərsiniz.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="rounded-[12px] bg-white/5 border border-white/10 px-4 py-3 text-center min-w-[96px]">
            <div className="text-[22px] font-bold text-[#DDF32C]">{stats.active}</div>
            <div className="text-[11px] text-[#CFCFD8]">Aktiv servis</div>
          </div>
          <div className="rounded-[12px] bg-white/5 border border-white/10 px-4 py-3 text-center min-w-[96px]">
            <div className="text-[22px] font-bold text-amber-300">{stats.expiringSoon}</div>
            <div className="text-[11px] text-[#CFCFD8]">Bitmək üzrə</div>
          </div>
          <div className="rounded-[12px] bg-white/5 border border-white/10 px-4 py-3 text-center min-w-[96px]">
            <div className="text-[22px] font-bold text-white">{stats.locked}</div>
            <div className="text-[11px] text-[#CFCFD8]">Aktiv deyil</div>
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="uyol-card p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#666666] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Servis adı, modul və ya funksionallıq axtar (məs: e-Qaimə, TIR, Kanban)..."
              className="uyol-input w-full pl-10 pr-4 py-2 text-[12.5px]"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-[#F2F2F7] p-1 rounded-[10px]">
            {(
              [
                { id: "ALL", label: `Hamısı (${stats.total})` },
                { id: "ACTIVE", label: `Aktiv (${stats.active})` },
                { id: "LOCKED", label: `Aktiv deyil (${stats.locked})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setAccessFilter(opt.id)}
                className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium transition-colors cursor-pointer ${
                  accessFilter === opt.id
                    ? "bg-[#1E1E1E] text-[#DDF32C]"
                    : "text-[#444444] hover:text-[#1E1E1E]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setSelectedCategory("ALL")}
            className={`px-3 py-1 text-[11.5px] cursor-pointer transition-colors ${
              selectedCategory === "ALL" ? "uyol-chip-active" : "uyol-chip hover:bg-[#F2F2F7]"
            }`}
          >
            Bütün kateqoriyalar
          </button>
          {MARKETPLACE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1 text-[11.5px] cursor-pointer transition-colors ${
                selectedCategory === cat ? "uyol-chip-active" : "uyol-chip hover:bg-[#F2F2F7]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Services Marketplace Grid */}
      {filteredServices.length === 0 ? (
        <div className="uyol-card p-10 text-center space-y-2">
          <p className="text-[14px] font-semibold text-[#1E1E1E]">Axtarışa uyğun servis tapılmadı</p>
          <p className="text-[12.5px] text-[#555555]">
            Axtarış sözünü və ya kateqoriya filtrini dəyişib yenidən yoxlayın.
          </p>
          <button
            onClick={() => {
              setSearchQuery("");
              setSelectedCategory("ALL");
              setAccessFilter("ALL");
            }}
            className="uyol-btn-secondary px-4 py-1.5 text-[12px] mt-2 cursor-pointer"
          >
            Filtrləri sıfırla
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredServices.map((svc) => {
            const Icon = SERVICE_ICONS[svc.id] || Blocks;
            const access = getAccessState(svc.id);
            const previewModules = svc.modules.slice(0, 3);
            const extraCount = Math.max(0, svc.modules.length - previewModules.length);

            return (
              <div
                key={svc.id}
                className={`uyol-card p-5 flex flex-col justify-between gap-4 transition-all hover:shadow-sm ${
                  access.hasAccess
                    ? "border-[#E0E0E6] hover:border-[#1E1E1E]/40"
                    : "border-[#E6E6E6] bg-[#FAFAFC]"
                }`}
              >
                <div className="space-y-3.5">
                  {/* Top Row: Icon + Category + Status Badge */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-[12px] flex items-center justify-center shrink-0 ${
                          access.hasAccess
                            ? "bg-[#1E1E1E] text-[#DDF32C]"
                            : "bg-[#EAEAF0] text-[#666670]"
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10.5px] font-semibold text-[#666666] uppercase tracking-wide block truncate">
                          {svc.category}
                        </span>
                        <h3 className="text-[15.5px] font-bold text-[#1E1E1E] leading-snug truncate">
                          {svc.name}
                        </h3>
                      </div>
                    </div>

                    {isSuperAdmin ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold shrink-0">
                        Aktiv
                      </span>
                    ) : access.isMandatory ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold shrink-0">
                        Məcburi · Aktiv
                      </span>
                    ) : access.hasAccess ? (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${
                          access.isExpiringSoon
                            ? "bg-amber-100 text-amber-900 border border-amber-300"
                            : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        }`}
                      >
                        {access.isExpiringSoon ? `${access.daysLeft} gün qalıb` : "Aktiv"}
                      </span>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 inline-flex items-center gap-1 ${
                          access.isExpired
                            ? "bg-red-50 text-red-700 border border-red-200"
                            : "bg-[#EFEFF4] text-[#555555]"
                        }`}
                      >
                        <Lock className="w-3 h-3" />
                        {access.isExpired ? "Müddəti bitib" : "Aktiv deyil"}
                      </span>
                    )}
                  </div>

                  {/* Tagline & Summary */}
                  <div>
                    <div className="text-[12.5px] font-semibold text-[#222222]">{svc.tagline}</div>
                    <p className="text-[12px] text-[#555555] mt-1 leading-relaxed line-clamp-3">
                      {svc.summary}
                    </p>
                  </div>

                  {/* Module Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {previewModules.map((m) => (
                      <span
                        key={m.title}
                        className="px-2 py-0.5 rounded-[6px] bg-[#F2F2F7] text-[#333333] text-[10.5px] font-medium"
                      >
                        {m.title}
                      </span>
                    ))}
                    {extraCount > 0 && (
                      <span className="px-2 py-0.5 rounded-[6px] bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-semibold">
                        +{extraCount} modul
                      </span>
                    )}
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="pt-3.5 border-t border-[#ECECF0] flex items-center justify-between gap-2">
                  <button
                    onClick={() => onSelectServiceId(svc.id)}
                    className="uyol-btn-secondary flex-1 py-2 px-3 text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#1E1E1E] hover:text-white transition-colors cursor-pointer"
                  >
                    <span>Ətraflı bax</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  {access.hasAccess ? (
                    <button
                      onClick={() => onOpenService(svc.id, svc.defaultTab)}
                      className="uyol-btn-primary py-2 px-3.5 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <span>Aç</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      onClick={() => onSelectServiceId(svc.id)}
                      className="py-2 px-3 rounded-[10px] bg-[#F2F2F7] text-[#555555] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 hover:bg-[#E6E6EE]"
                      title="Lisenziya və aktivləşdirmə məlumatı"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Məlumat</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

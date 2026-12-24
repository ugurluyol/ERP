"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronRight, SlidersHorizontal } from "lucide-react";

export interface ServiceSectionItem {
  id: string;
  label: string;
}

export interface AssignableServiceItem {
  id: string;
  label: string;
  shortName?: string;
  mandatory?: boolean;
  sections?: ServiceSectionItem[];
}

export const FALLBACK_SERVICE_SECTIONS: Record<string, ServiceSectionItem[]> = {
  email: [
    { id: "inbox", label: "Poçt Qutusu (Webmail)" },
    { id: "templates", label: "Şablonlar & İmza" },
    { id: "domains", label: "Domenlər & Poçt Qutuları" },
  ],
  logistics: [
    { id: "overview", label: "İcmal & Deadline" },
    { id: "shipments", label: "Daşımalar & Deadline" },
    { id: "expenses", label: "Əlavə Xərclər" },
    { id: "vehicles", label: "Nəqliyyat Vasitələri (TIR)" },
    { id: "tir", label: "TIR Carnet" },
    { id: "drivers", label: "Sürücülər" },
    { id: "consolidation", label: "Yük Birləşdirmə & Dispetçer" },
    { id: "wms", label: "Anbar (WMS)" },
    { id: "rates", label: "Daşıyıcı Tarifləri" },
  ],
  road: [
    { id: "home", label: "Ana səhifə" },
    { id: "yeni", label: "Yeni reys" },
    { id: "reysler", label: "Reyslər" },
    { id: "tir", label: "TIR Carnet" },
    { id: "avtopark", label: "Avtopark" },
    { id: "soraqca", label: "Soraqçalar" },
  ],
  maru: [
    { id: "home", label: "Ana səhifə" },
    { id: "reysler", label: "Reyslər" },
    { id: "netice", label: "Nəticələr" },
    { id: "xerc", label: "Xərclər" },
    { id: "reyestr", label: "Invoice reyestri" },
    { id: "beyan", label: "Bəyannamələr" },
    { id: "muqavile", label: "Müqavilələr" },
    { id: "tir", label: "TIR Carnet" },
    { id: "maas", label: "Maaş" },
    { id: "audit", label: "Audit" },
    { id: "mesajlar", label: "Mesajlar" },
    { id: "avtopark", label: "Avtopark" },
    { id: "soraqca", label: "Soraqçalar" },
  ],
  tasks: [
    { id: "kanban", label: "Kanban & Tapşırıqlar" },
    { id: "chat", label: "Komanda Çatı & Qruplar" },
    { id: "calendar", label: "Təqvim" },
    { id: "reports", label: "Hesabatlar" },
    { id: "settings", label: "Parametrlər" },
  ],
  finance: [
    { id: "dashboard", label: "Maliyyə Paneli" },
    { id: "trips", label: "Reys Rentabelliyi (P&L)" },
    { id: "invoices", label: "Fakturalar & e-Qaimə" },
    { id: "company_pnl", label: "Şirkət P&L & Paylar" },
    { id: "arap", label: "Debitor / Kreditor & Akt" },
    { id: "treasury", label: "Bank, Kassa & Təqvim" },
    { id: "fleet", label: "Avtopark & Sürücü" },
    { id: "fx1c", label: "Məzənnə, 1C & Jurnal" },
  ],
  hr: [
    { id: "dashboard", label: "HR İcmal" },
    { id: "employees", label: "Əməkdaşlar & Hesablar" },
    { id: "payroll", label: "Maaş" },
    { id: "birthdays", label: "Ad Günləri (Təqvim)" },
    { id: "drivers", label: "Sürücü Sənədləri & Arxiv" },
    { id: "contracts", label: "Müqavilələr" },
    { id: "attendance", label: "Davamiyyət & AETR" },
    { id: "leaves", label: "Məzuniyyət & Ezamiyyət" },
    { id: "recruitment", label: "İşə Qəbul & SƏTƏM" },
  ],
  crm: [
    { id: "dashboard", label: "CRM İcmal" },
    { id: "accounts", label: "Müştəri Bazası (VÖEN)" },
    { id: "deals", label: "Satış Qıfı (Kanban)" },
    { id: "quotes", label: "Qiymət Təklifləri" },
    { id: "inbox", label: "Sosial Media Inbox" },
    { id: "campaigns", label: "Sosial Kampaniyalar" },
    { id: "activities", label: "Aktivliklər & SLA" },
  ],
  legal: [
    { id: "dashboard", label: "Hüquq İcmal" },
    { id: "customs", label: "Gömrük (DGK)" },
    { id: "contracts", label: "Müqavilələr" },
    { id: "documents", label: "Sənəd Arxivi & E-İmza" },
    { id: "templates", label: "Şablon Studiyası" },
    { id: "claims", label: "Yük İddiaları (CMR)" },
    { id: "damage_signing", label: "Zərər Aktı & İmza" },
    { id: "permits", label: "DOZVOL & İcazələr" },
  ],
  analytics: [
    { id: "dashboard", label: "Əsas Ekran (Fərdiləşdirilən)" },
    { id: "export", label: "Excel & PDF İxrac Studiyası" },
    { id: "explorer", label: "Bütün Datalar (Cədvəllər)" },
  ],
  webpage: [
    { id: "dashboard", label: "Dashboard" },
    { id: "sites", label: "Şablonlar & Səhifələrim" },
    { id: "builder", label: "Dizayn Studiyası" },
    { id: "ai_import", label: "Şəkil / Figma → Sayt" },
    { id: "leads", label: "Gələn Müraciətlər" },
  ],
};

export function getSectionsForService(svc: AssignableServiceItem): ServiceSectionItem[] {
  if (Array.isArray(svc.sections) && svc.sections.length > 0) {
    return svc.sections;
  }
  return FALLBACK_SERVICE_SECTIONS[svc.id] || [];
}

interface ServiceSectionPermissionsEditorProps {
  assignableServices: AssignableServiceItem[];
  selectedServices: string[];
  onChangeServices: (next: string[]) => void;
  /**
   * Per-service restricted section IDs:
   * - Omitted key => ALL sections of that service are allowed (default!).
   * - Array value => ONLY those sections are allowed.
   */
  sectionOverrides: Record<string, string[]>;
  onChangeSectionOverrides: (next: Record<string, string[]>) => void;
}

export function ServiceSectionPermissionsEditor({
  assignableServices,
  selectedServices,
  onChangeServices,
  sectionOverrides,
  onChangeSectionOverrides,
}: ServiceSectionPermissionsEditorProps) {
  const [expandedServiceIds, setExpandedServiceIds] = useState<string[]>([]);

  const toggleExpand = (svcId: string) => {
    setExpandedServiceIds((prev) =>
      prev.includes(svcId) ? prev.filter((x) => x !== svcId) : [...prev, svcId]
    );
  };

  const toggleService = (svc: AssignableServiceItem) => {
    const isMandatory = Boolean(svc.mandatory || svc.id === "email");
    if (isMandatory) return;
    const isOn = selectedServices.includes(svc.id);
    if (isOn) {
      onChangeServices(selectedServices.filter((x) => x !== svc.id));
      if (svc.id in sectionOverrides) {
        const nextOv = { ...sectionOverrides };
        delete nextOv[svc.id];
        onChangeSectionOverrides(nextOv);
      }
      setExpandedServiceIds((prev) => prev.filter((x) => x !== svc.id));
    } else {
      onChangeServices([...selectedServices, svc.id]);
    }
  };

  const getEnabledSectionIds = (svc: AssignableServiceItem): string[] => {
    const sections = getSectionsForService(svc);
    const allIds = sections.map((s) => s.id);
    if (!(svc.id in sectionOverrides)) {
      return allIds; // Default: ALL sections permitted
    }
    const allowedSet = new Set(sectionOverrides[svc.id] || []);
    return allIds.filter((id) => allowedSet.has(id));
  };

  const toggleSection = (svc: AssignableServiceItem, secId: string) => {
    const sections = getSectionsForService(svc);
    const allIds = sections.map((s) => s.id);
    const current = getEnabledSectionIds(svc);
    const isChecked = current.includes(secId);
    const nextList = isChecked
      ? current.filter((id) => id !== secId)
      : allIds.filter((id) => id === secId || current.includes(id));

    const nextOverrides = { ...sectionOverrides };
    if (nextList.length === allIds.length) {
      delete nextOverrides[svc.id]; // Back to default-all
    } else {
      nextOverrides[svc.id] = nextList;
    }
    onChangeSectionOverrides(nextOverrides);
  };

  const setAllSections = (svc: AssignableServiceItem, allowAll: boolean) => {
    const nextOverrides = { ...sectionOverrides };
    if (allowAll) {
      delete nextOverrides[svc.id];
    } else {
      nextOverrides[svc.id] = [];
    }
    onChangeSectionOverrides(nextOverrides);
  };

  const activeSelectedItems = assignableServices.filter(
    (s) => Boolean(s.mandatory || s.id === "email") || selectedServices.includes(s.id)
  );

  return (
    <div className="space-y-3">
      {/* 1. Service-level toggles */}
      <div>
        <label className="block text-[11px] font-semibold text-[#555555] mb-1.5">
          Əməkdaşa veriləcək servis icazələri (yalnız sizin aktiv servisləriniz göstərilir):
        </label>
        <div className="flex flex-wrap gap-1.5">
          {assignableServices.map((s) => {
            const isMandatory = Boolean(s.mandatory || s.id === "email");
            const on = isMandatory || selectedServices.includes(s.id);
            return (
              <button
                type="button"
                key={s.id}
                disabled={isMandatory}
                onClick={() => toggleService(s)}
                className={`px-3 py-1.5 rounded-full text-[11.5px] transition-colors cursor-pointer disabled:cursor-default ${
                  isMandatory
                    ? "bg-[#DDF32C] text-[#1E1E1E] font-bold"
                    : on
                      ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold"
                      : "bg-[#F2F2F7] text-[#555555] hover:bg-[#E8E8F0]"
                }`}
              >
                {s.shortName || s.label}
                {isMandatory ? " (Məcburi ✓)" : on ? " ✓" : ""}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Per-service section (bölmə) permissions */}
      {activeSelectedItems.length > 0 && (
        <div className="rounded-[12px] border border-[#E2E2EA] bg-[#F7F7FB] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#1E1E1E]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1E1E1E]" />
              <span>Bölmə icazələri</span>
            </span>
            <span className="text-[10.5px] text-[#555555]">
              Default: bütün bölmələr açıqdır · İcazə verilməyən bölmə görünməz
            </span>
          </div>

          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
            {activeSelectedItems.map((svc) => {
              const sections = getSectionsForService(svc);
              if (sections.length === 0) return null;
              const enabledIds = getEnabledSectionIds(svc);
              const allEnabled = enabledIds.length === sections.length;
              const isExpanded = expandedServiceIds.includes(svc.id);

              return (
                <div
                  key={svc.id}
                  className="rounded-[9px] border border-[#E6E6EE] bg-white overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpand(svc.id)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#F9F9FC] transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#1E1E1E]">
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#555555]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[#555555]" />
                      )}
                      <span>{svc.shortName || svc.label}</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                        allEnabled
                          ? "bg-emerald-100 text-emerald-800"
                          : enabledIds.length === 0
                            ? "bg-red-100 text-red-800"
                            : "bg-[#DDF32C] text-[#1E1E1E]"
                      }`}
                    >
                      {allEnabled
                        ? `Hamısı (${sections.length}/${sections.length})`
                        : `${enabledIds.length}/${sections.length} bölmə`}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="px-3 pb-3 pt-1.5 border-t border-[#F0F0F5] space-y-2">
                      <div className="flex items-center justify-end gap-2 text-[10.5px]">
                        <button
                          type="button"
                          onClick={() => setAllSections(svc, true)}
                          className="text-[#1E1E1E] font-semibold hover:underline cursor-pointer"
                        >
                          Hamısını seç
                        </button>
                        <span className="text-[#CCCCCC]">·</span>
                        <button
                          type="button"
                          onClick={() => setAllSections(svc, false)}
                          className="text-red-700 font-semibold hover:underline cursor-pointer"
                        >
                          Hamısını ləğv et
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {sections.map((sec) => {
                          const checked = enabledIds.includes(sec.id);
                          return (
                            <button
                              type="button"
                              key={sec.id}
                              onClick={() => toggleSection(svc, sec.id)}
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] border text-left text-[11.5px] transition-colors cursor-pointer ${
                                checked
                                  ? "bg-[#1E1E1E] border-[#1E1E1E] text-white font-medium"
                                  : "bg-[#F7F7FB] border-[#E6E6EE] text-[#666666] hover:bg-[#EFEFF5]"
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                  checked
                                    ? "bg-[#DDF32C] text-[#1E1E1E]"
                                    : "bg-white border border-[#CFCFD8]"
                                }`}
                              >
                                {checked && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                              <span className="truncate">{sec.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

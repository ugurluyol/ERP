"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Building2, Check, ChevronDown } from "lucide-react";
import { apiFetch, getActiveCompanyId, setActiveCompanyIdStorage } from "@/lib/api";

export interface CompanyBankAccount {
  bank_name: string;
  currency: string;
  iban: string;
  swift: string;
  account_no: string;
}

export interface DocPrefixesConfig {
  invoice: string;
  credit_note: string;
  legal_contract: string;
  hr_contract: string;
  customs: string;
  trip: string;
  tracking: string;
  act: string;
  separator: "-" | "/" | ".";
  include_year: boolean;
}

export const DEFAULT_DOC_PREFIXES: DocPrefixesConfig = {
  invoice: "INV",
  credit_note: "CN",
  legal_contract: "MUQ",
  hr_contract: "EM",
  customs: "DGK",
  trip: "ORD",
  tracking: "UY",
  act: "AKT",
  separator: "-",
  include_year: true,
};

export function formatDocNumberPreview(
  companyPrefix: string,
  typePrefix: string,
  separator: string = "-",
  includeYear: boolean = true,
  sampleSeq: string = "0001"
): string {
  const sep = separator === "/" || separator === "." ? separator : "-";
  const parts: string[] = [];
  if (companyPrefix.trim()) parts.push(companyPrefix.trim().toUpperCase());
  if (typePrefix.trim()) parts.push(typePrefix.trim().toUpperCase());
  if (includeYear) parts.push(String(new Date().getFullYear()));
  parts.push(sampleSeq);
  return parts.join(sep);
}

export interface LegalEntityItem {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  short_name: string;
  color: string;
  voen: string;
  legal_address: string;
  director_name: string;
  country: string;
  tax_regime: "vat_18" | "simplified" | "foreign_0" | "exempt";
  annual_tax_limit_azn: number;
  tax_alert_threshold_pct: number;
  doc_prefix: string;
  doc_prefixes?: DocPrefixesConfig;
  bank_accounts: CompanyBankAccount[];
  stamp_data_url: string;
  signature_data_url: string;
  status: "active" | "standby" | "frozen";
  is_default: boolean;
  frozen_reason: string;
  frozen_at: string | null;
  notes: string;
  ytd_revenue_azn: number;
  tax_limit_utilization_pct: number;
  tax_alert_level: "none" | "ok" | "warning" | "critical";
  created_at: string;
}

export const TAX_REGIME_LABELS: Record<string, string> = {
  vat_18: "ƏDV Ödəyicisi (18%)",
  simplified: "Sadələşdirilmiş Vergi",
  foreign_0: "Xarici / Beynəlxalq (0%)",
  exempt: "ƏDV-dən Azad",
};

export interface CompanyContextValue {
  companies: LegalEntityItem[];
  loading: boolean;
  activeCompanyId: string; // "ALL" or specific company id
  activeCompany: LegalEntityItem | null;
  defaultCompany: LegalEntityItem | null;
  isScopeRestricted: boolean;
  isolationMode: boolean;
  taxAlerts: LegalEntityItem[];
  companySwitchTick: number;
  setActiveCompanyId: (companyId: string) => void;
  setIsolationMode: (val: boolean) => void;
  reloadCompanies: () => Promise<void>;
  getCompanyById: (id?: string | null) => LegalEntityItem | null;
}

const CompanyContext = createContext<CompanyContextValue>({
  companies: [],
  loading: false,
  activeCompanyId: "ALL",
  activeCompany: null,
  defaultCompany: null,
  isScopeRestricted: false,
  isolationMode: false,
  taxAlerts: [],
  companySwitchTick: 0,
  setActiveCompanyId: () => {},
  setIsolationMode: () => {},
  reloadCompanies: async () => {},
  getCompanyById: () => null,
});

export function useCompanyContext(): CompanyContextValue {
  return useContext(CompanyContext);
}

export function CompanyProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  const [companies, setCompanies] = useState<LegalEntityItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isScopeRestricted, setIsScopeRestricted] = useState(false);
  const [activeCompanyId, setActiveCompanyIdState] = useState<string>(() => getActiveCompanyId());
  const [isolationMode, setIsolationModeState] = useState(false);
  const [companySwitchTick, setCompanySwitchTick] = useState(0);

  const reloadCompanies = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/admin/companies?include_ytd=true");
      const list: LegalEntityItem[] = Array.isArray(res?.companies) ? res.companies : [];
      const restricted = Boolean(res?.is_scope_restricted);
      setCompanies(list);
      setIsScopeRestricted(restricted);

      const saved = getActiveCompanyId();
      const defEntity = list.find((c) => c.is_default) || list.find((c) => c.status === "active") || list[0];
      // Strict single-company mode: user always works inside 1 active legal entity (never "ALL")
      if (list.length > 0) {
        const validSaved = saved && saved !== "ALL" && list.some((c) => c.id === saved) ? saved : null;
        const nextId = validSaved || defEntity?.id || list[0].id;
        setActiveCompanyIdStorage(nextId);
        setActiveCompanyIdState(nextId);
        setIsolationModeState(true);
      }
    } catch {
      // Keep existing state if admin service temporarily unreachable
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    reloadCompanies();
  }, [reloadCompanies]);

  const setActiveCompanyId = useCallback(
    (nextId: string) => {
      if (!nextId || nextId === "ALL") return;
      if (companies.length > 0 && !companies.some((c) => c.id === nextId)) return;
      setActiveCompanyIdStorage(nextId);
      setActiveCompanyIdState(nextId);
      setIsolationModeState(true);
      setCompanySwitchTick((t) => t + 1);
    },
    [companies]
  );

  const setIsolationMode = useCallback(
    (val: boolean) => {
      if (val && activeCompanyId === "ALL") {
        const def = companies.find((c) => c.is_default) || companies[0];
        if (def) {
          setActiveCompanyIdStorage(def.id);
          setActiveCompanyIdState(def.id);
          setCompanySwitchTick((t) => t + 1);
        }
      }
      setIsolationModeState(val);
    },
    [activeCompanyId, companies]
  );

  const defaultCompany = useMemo(
    () => companies.find((c) => c.is_default) || companies.find((c) => c.status === "active") || companies[0] || null,
    [companies]
  );

  const activeCompany = useMemo(
    () => (activeCompanyId !== "ALL" ? companies.find((c) => c.id === activeCompanyId) || null : null),
    [companies, activeCompanyId]
  );

  const taxAlerts = useMemo(
    () => companies.filter((c) => c.tax_alert_level === "warning" || c.tax_alert_level === "critical"),
    [companies]
  );

  const getCompanyById = useCallback(
    (id?: string | null) => {
      if (!id) return defaultCompany;
      return companies.find((c) => c.id === id) || defaultCompany;
    },
    [companies, defaultCompany]
  );

  const value: CompanyContextValue = {
    companies,
    loading,
    activeCompanyId,
    activeCompany,
    defaultCompany,
    isScopeRestricted,
    isolationMode,
    taxAlerts,
    companySwitchTick,
    setActiveCompanyId,
    setIsolationMode,
    reloadCompanies,
    getCompanyById,
  };

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

/**
 * Minimal Topbar Company Name & Single-Company Dropdown Switcher
 * (placed right to the left of the User Profile block):
 * - Displays ONLY the active company name.
 * - Strictly 1 active company at a time (no "All companies" mode).
 * - If > 1 company exists, clicking opens a clean dropdown list to switch to another company.
 */
export function TopbarCompanySwitcher({
  fallbackCompanyName,
}: {
  fallbackCompanyName?: string;
  onOpenCompaniesManager?: () => void;
}) {
  const { companies, activeCompany, defaultCompany, setActiveCompanyId } = useCompanyContext();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const currentEntity = activeCompany || defaultCompany;
  const displayName = currentEntity?.name || fallbackCompanyName || "UYOL ERP";
  const canSwitch = companies.length > 1;

  if (!canSwitch) {
    return (
      <div className="inline-flex items-center gap-2 rounded-[10px] border border-[#E2E5F0] bg-[#F6F7FB] px-3 py-1.5 text-[12px]">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-[#1E1E1E]/20"
          style={{ backgroundColor: currentEntity?.color || "#1E1E1E" }}
        />
        <span className="font-bold text-[#1E1E1E] max-w-[280px] truncate">{displayName}</span>
      </div>
    );
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="inline-flex items-center gap-2 rounded-[10px] border border-[#DCE0EC] bg-[#F6F7FB] hover:bg-[#ECEEF6] px-3 py-1.5 text-[12px] transition-colors cursor-pointer"
        title="Şirkəti dəyiş"
      >
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-[#1E1E1E]/20"
          style={{ backgroundColor: currentEntity?.color || "#1E1E1E" }}
        />
        <span className="font-bold text-[#1E1E1E] max-w-[280px] truncate">{displayName}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-[#64748B] shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 mt-2 w-72 rounded-[13px] bg-white border border-[#E4E7F0] shadow-xl overflow-hidden z-50"
        >
          <div className="px-3.5 py-2.5 bg-[#F8F9FC] border-b border-[#ECECF2] flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            <Building2 className="w-3.5 h-3.5 text-[#1E1E1E]" />
            <span>Aktiv Şirkəti Seçin ({companies.length})</span>
          </div>
          <div className="p-1.5 max-h-[280px] overflow-y-auto space-y-0.5">
            {companies.map((c) => {
              const isSelected = currentEntity?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    setActiveCompanyId(c.id);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-[9px] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected ? "bg-[#1E1E1E] text-white" : "hover:bg-[#F2F2F7] text-[#1E1E1E]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                      style={{ backgroundColor: c.color || "#DDF32C" }}
                    />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-bold truncate">{c.name}</div>
                      <div
                        className={`text-[10.5px] truncate ${
                          isSelected ? "text-[#CFCFD8]" : "text-[#64748B]"
                        }`}
                      >
                        {c.code}
                        {c.voen ? ` · VÖEN: ${c.voen}` : ""}
                        {c.status === "frozen" ? " · Dondurulub" : c.is_default ? " · Əsas" : ""}
                      </div>
                    </div>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-[#DDF32C] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** Forces clean re-fetch of Finance/Tables/Views when active company changes in Topbar */
export function CompanyScopedBoundary({ children }: { children: React.ReactNode }) {
  const { companySwitchTick } = useCompanyContext();
  return <React.Fragment key={`cmp-tick-${companySwitchTick}`}>{children}</React.Fragment>;
}

"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Building2, Lock, Unlock } from "lucide-react";
import { apiFetch, getActiveCompanyId, setActiveCompanyIdStorage } from "@/lib/api";

export interface CompanyBankAccount {
  bank_name: string;
  currency: string;
  iban: string;
  swift: string;
  account_no: string;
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
      if (restricted && list.length === 1) {
        setActiveCompanyIdStorage(list[0].id);
        setActiveCompanyIdState(list[0].id);
        setIsolationModeState(true);
      } else if (saved !== "ALL" && !list.some((c) => c.id === saved)) {
        const nextId = restricted ? list[0]?.id || "ALL" : "ALL";
        setActiveCompanyIdStorage(nextId);
        setActiveCompanyIdState(nextId);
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
      if (isScopeRestricted && nextId === "ALL" && companies.length === 1) {
        return;
      }
      const clean = nextId || "ALL";
      setActiveCompanyIdStorage(clean);
      setActiveCompanyIdState(clean);
      if (clean === "ALL") {
        setIsolationModeState(false);
      }
      setCompanySwitchTick((t) => t + 1);
    },
    [isScopeRestricted, companies.length]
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
 * Compact Topbar Company Name & Switcher (placed right to the left of the User Profile menu):
 * - Single company: clean pill displaying the company name (no unnecessary dropdown)
 * - Multiple companies (> 1): interactive switcher ("Bütün Şirkətlər" vs single MMC) + Variant 3 Isolation lock
 */
export function TopbarCompanySwitcher({
  fallbackCompanyName,
  onOpenCompaniesManager,
}: {
  fallbackCompanyName?: string;
  onOpenCompaniesManager?: () => void;
}) {
  const {
    companies,
    activeCompanyId,
    activeCompany,
    defaultCompany,
    isScopeRestricted,
    isolationMode,
    taxAlerts,
    setActiveCompanyId,
    setIsolationMode,
  } = useCompanyContext();

  const singleEntity = activeCompany || defaultCompany;
  const displayName = singleEntity?.short_name || singleEntity?.name || fallbackCompanyName || "UYOL ERP";

  // 0 or 1 company -> display company name cleanly (no switcher dropdown)
  if (companies.length <= 1) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E2E5F0] bg-[#F6F7FB] px-2.5 py-1.5 text-[12px]">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-[#1E1E1E]/25"
          style={{ backgroundColor: singleEntity?.color || "#1E1E1E" }}
        />
        <Building2 className="w-3.5 h-3.5 text-[#475569] shrink-0" />
        {onOpenCompaniesManager && !isScopeRestricted ? (
          <button
            type="button"
            onClick={onOpenCompaniesManager}
            title="Şirkətlərim bölməsinə keç"
            className="font-bold text-[#1E1E1E] hover:underline max-w-[170px] truncate cursor-pointer"
          >
            {displayName}
          </button>
        ) : (
          <span className="font-bold text-[#1E1E1E] max-w-[170px] truncate">{displayName}</span>
        )}
        {taxAlerts.length > 0 && onOpenCompaniesManager && (
          <button
            type="button"
            onClick={onOpenCompaniesManager}
            title="Vergi / dövriyyə limiti xəbərdarlığı"
            className="px-1.5 py-0.5 rounded-[6px] bg-amber-400 text-[#1E1E1E] font-extrabold text-[10px] cursor-pointer"
          >
            ⚠ Limit
          </button>
        )}
      </div>
    );
  }

  // > 1 company -> interactive company switcher
  return (
    <div className="inline-flex items-center gap-1 rounded-[10px] border border-[#DCE0EC] bg-[#F6F7FB] p-0.5 text-[11.5px]">
      <div className="inline-flex items-center gap-1.5 pl-2 pr-1">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-[#1E1E1E]/25"
          style={{ backgroundColor: activeCompany?.color || "#1E1E1E" }}
        />
        <select
          value={activeCompanyId}
          onChange={(e) => {
            if (e.target.value === "__manage__") {
              onOpenCompaniesManager?.();
              return;
            }
            setActiveCompanyId(e.target.value);
          }}
          aria-label="Aktiv şirkət seçimi"
          className="bg-transparent font-bold text-[#1E1E1E] focus:outline-none cursor-pointer pr-1 py-1 max-w-[190px] truncate"
        >
          {(!isScopeRestricted || companies.length > 1) && (
            <option value="ALL">🏢 Bütün Şirkətlər ({companies.length})</option>
          )}
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.status === "frozen" ? "❄ " : c.is_default ? "★ " : "● "}
              {c.short_name || c.name} ({c.code})
            </option>
          ))}
          {onOpenCompaniesManager && !isScopeRestricted && (
            <option value="__manage__">⚙ Şirkətləri İdarə Et...</option>
          )}
        </select>
      </div>

      {activeCompanyId !== "ALL" && (
        <button
          type="button"
          onClick={() => setIsolationMode(!isolationMode)}
          title={
            isolationMode
              ? "Yoxlama / İzolyasiya Rejimi aktivdir (yalnız bu şirkət görünür)"
              : "Yoxlama / Tək-şirkət İzolyasiya Rejimini aç"
          }
          className={`px-2 py-1 rounded-[8px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
            isolationMode
              ? "bg-[#0F172A] text-[#38BDF8]"
              : "bg-white text-[#475569] hover:text-[#1E1E1E]"
          }`}
        >
          {isolationMode ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
          <span className="hidden xl:inline">{isolationMode ? "İzolyasiya" : "Tək şirkət"}</span>
        </button>
      )}

      {taxAlerts.length > 0 && onOpenCompaniesManager && (
        <button
          type="button"
          onClick={onOpenCompaniesManager}
          title={`${taxAlerts.length} şirkətdə vergi/dövriyyə limiti xəbərdarlığı var!`}
          className="px-2 py-1 rounded-[8px] bg-amber-400 text-[#1E1E1E] font-extrabold text-[10.5px] cursor-pointer"
        >
          ⚠ Limit ({taxAlerts.length})
        </button>
      )}
    </div>
  );
}

/** Forces clean re-fetch of Finance/Tables/Views when active company changes in Topbar */
export function CompanyScopedBoundary({ children }: { children: React.ReactNode }) {
  const { companySwitchTick } = useCompanyContext();
  return <React.Fragment key={`cmp-tick-${companySwitchTick}`}>{children}</React.Fragment>;
}

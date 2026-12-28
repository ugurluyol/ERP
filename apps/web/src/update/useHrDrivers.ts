"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export interface HrDriverRecord {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  phone: string;
  email: string;
  department: string;
  position: string;
  status: string;
  is_driver: boolean;
  license_number: string;
  license_categories: string;
  license_expiry: string;
  has_adr: boolean;
  adr_expiry: string;
  tachograph_expiry: string;
  medical_expiry: string;
  passport_no: string;
  passport_expiry: string;
  visa_region: string;
  visa_expiry: string;
  assigned_vehicle_plate: string;
  driver_status: string;
  safety_score: number;
  completed_trips_count: number;
  can_dispatch: boolean;
  compliance_issues: string[];
}

function normalizeHrDriver(raw: any): HrDriverRecord {
  const dp = raw?.driver_profile || {};
  const comp = dp?.compliance || {};
  const issues: string[] = [];
  if (Array.isArray(comp?.issues)) {
    for (const it of comp.issues) {
      issues.push(typeof it === "string" ? it : it?.message || it?.label || String(it));
    }
  }
  if (Array.isArray(comp?.expired_docs)) {
    for (const it of comp.expired_docs) {
      issues.push(typeof it === "string" ? it : it?.label || String(it));
    }
  }
  return {
    id: String(raw?.id || ""),
    employee_code: String(raw?.employee_code || ""),
    first_name: String(raw?.first_name || ""),
    last_name: String(raw?.last_name || ""),
    full_name: String(raw?.full_name || `${raw?.first_name || ""} ${raw?.last_name || ""}`).trim(),
    phone: String(raw?.phone || ""),
    email: String(raw?.email || ""),
    department: String(raw?.department || "Avtopark / Sürücülər"),
    position: String(raw?.position || "TIR Sürücüsü"),
    status: String(raw?.status || "active"),
    is_driver: Boolean(raw?.is_driver),
    license_number: String(dp?.license_number || ""),
    license_categories: String(dp?.license_categories || "B, C, CE"),
    license_expiry: String(dp?.license_expiry || ""),
    has_adr: Boolean(dp?.has_adr),
    adr_expiry: String(dp?.adr_expiry || ""),
    tachograph_expiry: String(dp?.tachograph_expiry || ""),
    medical_expiry: String(dp?.medical_expiry || ""),
    passport_no: String(dp?.passport_no || ""),
    passport_expiry: String(dp?.passport_expiry || ""),
    visa_region: String(dp?.visa_region || ""),
    visa_expiry: String(dp?.visa_expiry || ""),
    assigned_vehicle_plate: String(dp?.assigned_vehicle_plate || ""),
    driver_status: String(dp?.driver_status || "available"),
    safety_score: Number(dp?.safety_score ?? 95),
    completed_trips_count: Number(dp?.completed_trips_count ?? 0),
    can_dispatch: comp?.can_dispatch !== false && dp?.driver_status !== "blocked_docs",
    compliance_issues: issues,
  };
}

export interface CreateHrDriverInput {
  first_name: string;
  last_name: string;
  phone: string;
  license_number?: string;
  license_categories?: string;
  license_expiry?: string;
  has_adr?: boolean;
  passport_no?: string;
  visa_expiry?: string;
  assigned_vehicle_plate?: string;
}

export function useHrDrivers(onNotify?: (msg: string) => void) {
  const [drivers, setDrivers] = useState<HrDriverRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<any>("/api/v1/hr/employees?drivers_only=true");
      const list = Array.isArray(res?.employees) ? res.employees.map(normalizeHrDriver) : [];
      setDrivers(list);
    } catch (err: any) {
      setError(err?.message || "HR servisindən sürücülər oxunmadı");
      setDrivers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const createHrDriver = useCallback(
    async (input: CreateHrDriverInput): Promise<HrDriverRecord | null> => {
      setSaving(true);
      try {
        const body: any = {
          first_name: input.first_name.trim(),
          last_name: input.last_name.trim(),
          phone: input.phone.trim(),
          department: "Avtopark / Sürücülər",
          position: "Beynəlxalq TIR Sürücüsü",
          is_driver: true,
          system_role: "driver",
          has_system_account: false,
          sync_to_tasks: false,
          driver_profile: {
            license_number: (input.license_number || "").trim(),
            license_categories: (input.license_categories || "B, C, CE").trim(),
            license_expiry: input.license_expiry || null,
            has_adr: Boolean(input.has_adr),
            passport_no: (input.passport_no || "").trim(),
            visa_expiry: input.visa_expiry || null,
            assigned_vehicle_plate: (input.assigned_vehicle_plate || "").trim(),
            driver_status: "available",
          },
        };
        const created = await apiFetch<any>("/api/v1/hr/employees", {
          method: "POST",
          body: JSON.stringify(body),
        });
        const norm = normalizeHrDriver(created);
        setDrivers((prev) => [norm, ...prev]);
        onNotify?.(`${norm.full_name} İnsan Resursları (HR) sürücü bazasına əlavə edildi ✓`);
        return norm;
      } catch (err: any) {
        onNotify?.(`HR-a sürücü əlavə edilmədi: ${err?.message || "xəta"}`);
        return null;
      } finally {
        setSaving(false);
      }
    },
    [onNotify]
  );

  return { drivers, loading, saving, error, reload, createHrDriver };
}

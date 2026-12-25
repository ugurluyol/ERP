import type { ServiceId } from "./UniversalDynamicColumns";

export interface DynamicFormTargetDef {
  id: string;
  label: string;
  description: string;
  service: ServiceId;
  entityType: string;
}

/**
 * Canonical registry of all ERP task forms where a user can place dynamic inputs
 * when adding a custom database column on any of the 13 Table pages.
 */
export const DYNAMIC_FORM_TARGETS: DynamicFormTargetDef[] = [
  // 1. Road: Reyslər
  {
    id: "road_new_trip",
    label: "Yeni Reys Açmaq formu",
    description: "Road → Yeni Reys yaradarkən əlavə input kimi göstərilsin",
    service: "road",
    entityType: "road_trips",
  },
  {
    id: "road_edit_trip",
    label: "Reysləri İdarə Etmək (Reys redaktə / kartı)",
    description: "Mövcud reys kartını redaktə edərkən input kimi göstərilsin",
    service: "road",
    entityType: "road_trips",
  },
  // 2. Road: Avtopark & Sürücülər
  {
    id: "road_fleet_vehicle",
    label: "Avtopark — Yeni Maşın / Qoşqu formu",
    description: "Yeni dartıcı və ya qoşqu əlavə edərkən input kimi göstərilsin",
    service: "road",
    entityType: "road_fleet",
  },
  {
    id: "road_fleet_driver",
    label: "Avtopark — Yeni Sürücü formu",
    description: "Yeni sürücü qeydiyyatı zamanı input kimi göstərilsin",
    service: "road",
    entityType: "road_fleet",
  },
  // 3. Road: TIR Carnet
  {
    id: "road_tir_create",
    label: "TIR Carnet — Yeni Kitabça qeydiyyatı formu",
    description: "Yeni TIR Carnet açarkən input kimi göstərilsin",
    service: "road",
    entityType: "road_tir",
  },
  // 4. Logistics: Anbar (WMS)
  {
    id: "logistics_wms_receive",
    label: "Anbar (WMS) — Yeni Yük Qəbulu formu",
    description: "Anbara yeni yük qəbul edərkən input kimi göstərilsin",
    service: "logistics",
    entityType: "wms_items",
  },
  // 5. Logistics: Əlavə Xərclər
  {
    id: "logistics_expense_create",
    label: "Əlavə Xərclər — Yeni Xərc əlavə etmə formu",
    description: "Daşıma üzrə əlavə xərc daxil edərkən input kimi göstərilsin",
    service: "logistics",
    entityType: "expenses",
  },
  // 6. Finance: Fakturalar & e-Qaimələr
  {
    id: "finance_invoice_create",
    label: "Maliyyə — Yeni Faktura / e-Qaimə yazma formu",
    description: "Yeni faktura və ya e-Qaimə hazırlayarkən input kimi göstərilsin",
    service: "finance",
    entityType: "finance_invoices",
  },
  // 7. HR: Əməkdaşlar
  {
    id: "hr_employee_hire",
    label: "HR — Yeni Əməkdaş (İşə Qəbul) formu",
    description: "Yeni əməkdaş işə qəbul edərkən input kimi göstərilsin",
    service: "hr",
    entityType: "hr_employees",
  },
  // 8. HR: Maaşlar
  {
    id: "hr_payroll_create",
    label: "HR — Maaş Hesablama / Ödəniş formu",
    description: "Aylıq maaş hesablayarkən və ya əlavə ödəniş yazarkən input kimi göstərilsin",
    service: "hr",
    entityType: "hr_payroll",
  },
  // 9. CRM: Müştərilər (VÖEN)
  {
    id: "crm_account_create",
    label: "CRM — Yeni Müştəri (VÖEN) yaratma formu",
    description: "Yeni müştəri kartı yaradarkən input kimi göstərilsin",
    service: "crm",
    entityType: "crm_accounts",
  },
  // 10. CRM: Satış Əqdləri
  {
    id: "crm_deal_create",
    label: "CRM — Yeni Satış Əqdi yaratma formu",
    description: "Yeni satış əqdi açarkən input kimi göstərilsin",
    service: "crm",
    entityType: "crm_deals",
  },
  // 11. Legal: Müqavilələr
  {
    id: "legal_contract_create",
    label: "Hüquq — Yeni Müqavilə Hazırlama formu",
    description: "Yeni müqavilə yaradarkən input kimi göstərilsin",
    service: "legal",
    entityType: "legal_contracts",
  },
  // 12. Legal: Gömrük (DGK)
  {
    id: "legal_customs_create",
    label: "Hüquq — Yeni Gömrük (DGK) Bəyannaməsi formu",
    description: "Yeni gömrük bəyannaməsi açarkən input kimi göstərilsin",
    service: "legal",
    entityType: "legal_customs",
  },
  // 13. WebPage: Sayt Müraciətləri
  {
    id: "webpage_lead_form",
    label: "Web Page — Sayt Müraciəti / Lead formu",
    description: "Landing page müraciətlərində əlavə məlumat sahəsi kimi göstərilsin",
    service: "webpage",
    entityType: "webpage_leads",
  },
];

export function getTargetsForEntity(service: ServiceId, entityType: string): DynamicFormTargetDef[] {
  const exact = DYNAMIC_FORM_TARGETS.filter(
    (t) => t.service === service && t.entityType === entityType
  );
  if (exact.length > 0) return exact;
  return DYNAMIC_FORM_TARGETS.filter((t) => t.service === service);
}

export function getTargetLabelById(targetId: string): string {
  const found = DYNAMIC_FORM_TARGETS.find((t) => t.id === targetId);
  return found ? found.label : targetId;
}

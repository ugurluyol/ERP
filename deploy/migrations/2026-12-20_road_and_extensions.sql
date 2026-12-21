-- Idempotent PostgreSQL migration for U YOL ERP (Road 09-road + Finance/Legal/HR/Admin extensions)
-- Safe to run multiple times (`IF NOT EXISTS` everywhere).
-- Usage on EC2:
--   docker exec -i uyol-erp-postgres-1 psql -U uyol -d postgres < /opt/uyol-erp/deploy/migrations/2026-12-20_road_and_extensions.sql

-- 1. Create dedicated database for Servis 9: Road (09-road) if not exists
SELECT 'CREATE DATABASE uyol_road OWNER uyol'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'uyol_road')\gexec

-- 2. Admin (00-admin): field-level audit diffs + trip_ro read-only permission + mail.uyol.app account_tier
\connect uyol_admin
ALTER TABLE IF EXISTS admin_audit_logs ADD COLUMN IF NOT EXISTS field_diffs JSON DEFAULT '{}'::json;
ALTER TABLE IF EXISTS admin_roles ADD COLUMN IF NOT EXISTS can_view_trips_readonly BOOLEAN DEFAULT FALSE;
ALTER TABLE IF EXISTS admin_user_accounts ADD COLUMN IF NOT EXISTS account_tier VARCHAR(24) DEFAULT 'user';
UPDATE admin_user_accounts SET account_tier = 'super_admin' WHERE role_code = 'super_admin';
UPDATE admin_user_accounts SET account_tier = 'business' WHERE role_code = 'owner';

-- 3. Finance (03-finance): Company P&L overhead/brokerage, multi-entity/partner/manager rules, CMR due date & groupage label
\connect uyol_finance
ALTER TABLE IF EXISTS finance_settings ADD COLUMN IF NOT EXISTS monthly_fixed_overhead_azn NUMERIC(18,4) DEFAULT 8500.0000;
ALTER TABLE IF EXISTS finance_settings ADD COLUMN IF NOT EXISTS customs_brokerage_revenue_azn NUMERIC(18,4) DEFAULT 0.0000;

ALTER TABLE IF EXISTS finance_trip_cards ADD COLUMN IF NOT EXISTS company_entity VARCHAR(100) DEFAULT 'U YOL Logistics MMC';
ALTER TABLE IF EXISTS finance_trip_cards ADD COLUMN IF NOT EXISTS ownership_kind VARCHAR(20) DEFAULT 'oz';
ALTER TABLE IF EXISTS finance_trip_cards ADD COLUMN IF NOT EXISTS partner_share_pct NUMERIC(18,4) DEFAULT 0.0000;
ALTER TABLE IF EXISTS finance_trip_cards ADD COLUMN IF NOT EXISTS manager_name VARCHAR(120) DEFAULT '';
ALTER TABLE IF EXISTS finance_trip_cards ADD COLUMN IF NOT EXISTS manager_commission_pct NUMERIC(18,4) DEFAULT 0.0000;

ALTER TABLE IF EXISTS finance_invoices ADD COLUMN IF NOT EXISTS cmr_submitted_date DATE;
ALTER TABLE IF EXISTS finance_invoices ADD COLUMN IF NOT EXISTS payment_term_days_after_cmr INTEGER DEFAULT 0;
ALTER TABLE IF EXISTS finance_invoices ADD COLUMN IF NOT EXISTS groupage_split_label VARCHAR(140) DEFAULT '';

-- 4. HR (04-hr): Manager commission, driver trip-based pay model & partial payments
\connect uyol_hr
ALTER TABLE IF EXISTS hr_employees ADD COLUMN IF NOT EXISTS pay_model VARCHAR(24) DEFAULT 'monthly_salary';
ALTER TABLE IF EXISTS hr_employees ADD COLUMN IF NOT EXISTS manager_commission_pct NUMERIC(18,4) DEFAULT 0.0000;

ALTER TABLE IF EXISTS hr_payroll_records ADD COLUMN IF NOT EXISTS manager_profit_share_azn NUMERIC(18,4) DEFAULT 0.0000;
ALTER TABLE IF EXISTS hr_payroll_records ADD COLUMN IF NOT EXISTS trip_fees_total_azn NUMERIC(18,4) DEFAULT 0.0000;
ALTER TABLE IF EXISTS hr_payroll_records ADD COLUMN IF NOT EXISTS trip_advances_paid_azn NUMERIC(18,4) DEFAULT 0.0000;
ALTER TABLE IF EXISTS hr_payroll_records ADD COLUMN IF NOT EXISTS partial_payments JSON DEFAULT '[]'::json;
ALTER TABLE IF EXISTS hr_payroll_records ADD COLUMN IF NOT EXISTS paid_total_azn NUMERIC(18,4) DEFAULT 0.0000;
ALTER TABLE IF EXISTS hr_payroll_records ADD COLUMN IF NOT EXISTS remaining_payable_azn NUMERIC(18,4) DEFAULT 0.0000;

-- 5. Legal (06-legal): Standalone brokerage income + 3-step signing workflow
--    (New table `legal_damage_protocols` is created automatically by 06-legal on startup)
\connect uyol_legal
ALTER TABLE IF EXISTS legal_customs_declarations ADD COLUMN IF NOT EXISTS is_standalone_brokerage BOOLEAN DEFAULT FALSE;
ALTER TABLE IF EXISTS legal_customs_declarations ADD COLUMN IF NOT EXISTS service_fee_azn NUMERIC(18,4) DEFAULT 0.0000;
ALTER TABLE IF EXISTS legal_customs_declarations ADD COLUMN IF NOT EXISTS service_cost_azn NUMERIC(18,4) DEFAULT 0.0000;
ALTER TABLE IF EXISTS legal_customs_declarations ADD COLUMN IF NOT EXISTS service_profit_azn NUMERIC(18,4) DEFAULT 0.0000;

ALTER TABLE IF EXISTS legal_commercial_contracts ADD COLUMN IF NOT EXISTS our_role VARCHAR(24) DEFAULT 'İcraçı';
ALTER TABLE IF EXISTS legal_commercial_contracts ADD COLUMN IF NOT EXISTS sign_prepared_at VARCHAR(32) DEFAULT '';
ALTER TABLE IF EXISTS legal_commercial_contracts ADD COLUMN IF NOT EXISTS sign_downloaded_at VARCHAR(32) DEFAULT '';
ALTER TABLE IF EXISTS legal_commercial_contracts ADD COLUMN IF NOT EXISTS sign_uploaded_at VARCHAR(32) DEFAULT '';

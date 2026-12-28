# UYOL Logistics ERP — Project Rules, Architecture & Handover Guide

This file is automatically loaded when opening the `erp` repository on any machine. It captures all permanent architectural decisions, hard constraints, active services, and deployment conventions for **UYOL ERP**.

---

## 1. Non-Negotiable Rules & Constraints

1. **Brand Name**: Strictly **`UYOL`** (no space — never "U YOL").
   - Primary production domain: **`https://logistics.uyol.app`** (root `/` renders the UYOL Landing Page; `/login` opens ERP login).
   - Customer cargo tracking domain: **`https://track.uyol.app`**.
   - Separate platform Super Admin Panel: **`https://admin.uyol.app`** (external repo; whenever global permissions or platform-wide admin features change, provide a short update prompt for the `admin.uyol.app` agent).
   - Central Identity / Account service: **`https://accounts.uyol.app`** (v2.0.0).
2. **`services/01-logistics` is STRICTLY FROZEN**:
   - **NEVER modify `services/01-logistics`** for any feature, refactor, or bugfix.
   - All active logistics development uses **`services/16-update`** (`Update` service).
3. **Never commit secrets or chat logs**:
   - Never commit `.env*`, tokens, passwords, `/road/`, `private-docs/`, or local Antigravity/chat files (`.gemini/`, `transcript*.jsonl`, `*.pb`).
4. **Database Architecture (Multi-Company Holding Model)**:
   - One PostgreSQL database per microservice (`uyol_admin`, `uyol_tasks`, `uyol_finance`, `uyol_hr`, `uyol_crm`, `uyol_legal`, `uyol_analytics`, `uyol_email`, `uyol_webpage`, `uyol_documents`, `uyol_telegram`, `uyol_tracking`, `uyol_studio`, `uyol_update`).
   - Multiple legal entities (MMCs) under one holding share the same service databases, isolated by **`company_id`** (passed via `X-Company-Id` header and `shared/uyol_sdk/company_context.py`).
   - Strict single-company UI mode in Topbar: users work inside 1 active MMC at a time and switch via the full company name dropdown in the Topbar (never `"ALL"` mode).
5. **Immutable Audit Logs**:
   - Every view, create, update, delete, and export across all microservices is recorded in `admin_audit_logs` via `shared/uyol_sdk/audit_middleware.py` with DB triggers blocking `UPDATE`/`DELETE`. Never allow deleting or editing audit logs.
6. **Communication & Verification Workflow**:
   - Communicate with the user concisely in **Azerbaijani** with clickable `file:///` links.
   - Before every commit/push: run `python -m py_compile` on touched Python files and `npx tsc --noEmit` inside `apps/web` (removing `apps/web/tsconfig.tsbuildinfo` afterward).
   - Commit & push to `origin main`, and include the exact EC2 deploy command (`./scripts/deploy.sh --build deploy <services>`).

---

## 2. Active Microservices Map

| Dir | Container / Deploy Key | Port | Purpose |
| :--- | :--- | :--- | :--- |
| `services/00-admin` | `admin` | `8000` | Auth, RBAC, Multi-Company (`AdminLegalEntity`, `doc_prefixes`), Per-Company Access Passes (`AdminUserCompanyMembership`), Central 7-Day Recycle Bin (`ErpRecycleBinItem` + hourly auto-purge), Balance, Notifications, Audit Logs, Landing Leads, Releases |
| `services/01-logistics` | `logistics` | `8001` | **FROZEN — DO NOT MODIFY** |
| `services/02-tasks` | `tasks` | `8002` | Kanban Tasks, Team Chat, Calendar, Reports |
| `services/03-finance` | `finance` | `8003` | 1C-style Trip P&L, Invoices/e-Qaimə (using company `doc_prefix`/`doc_prefixes`), AR/AP, Treasury, FX, Company P&L, Intercompany |
| `services/04-hr` | `hr` | `8004` | Employees, Payroll (AR taxes/DSMF/ITS), Drivers Compliance, Contracts, Attendance/AETR, Leaves, 1-click inter-company employee transfer |
| `services/05-crm` | `crm` | `8005` | Clients (VÖEN), Deals Kanban, Quotes, Social Inbox/Campaigns, Activities |
| `services/06-legal` | `legal` | `8006` | Customs (DGK), Commercial Contracts, Template Studio, CMR Claims, Damage Acts, DOZVOL Permits |
| `services/07-analytics` | `analytics` | `8007` | BI Dashboard & Multi-format Export Studio |
| `services/08-email` | `email` | `8008` | Corporate Webmail (mandatory for all users), Scheduled & Recurring Calendar Emails, Domains |
| `services/10-webpage` | `webpage` | `8010` | Visual Landing Page Studio, Templates, Image/Figma-to-Site, Dashboard |
| `services/12-documents` | `documents` | `8012` | UYOL Drive (in-browser document viewer, folders, table links, per-page folder bindings, granular permissions) |
| `services/13-telegram` | `telegram` | `8013` | Shared UYOL Logistics Telegram Driver Chat Bot (`@uyol_logistics_chat_bot`) with voice messages, forwarding & Drive archiving |
| `services/14-tracking` | `tracking` | `8014` | Customer Cargo Tracking (`track.uyol.app`) + tracking code email dispatch |
| `services/15-studio` | `studio` | `8015` | Modul Studiyası (No-Code ERP Builder — custom modules, custom tables, Excel import/export, role access) |
| `services/16-update` | `update` | `8016` | Active Logistics workspace (multimodal 1-row colored leg timeline, 9-stage trip wizard, Fleet synced with HR, Refs, TIR, WMS, Expenses) |
| `apps/web` | `web` | `3000` | Next.js App Router frontend (`UYolErpPlatformApp.tsx` shell) |

---

## 3. Shared SDK (`shared/uyol_sdk/`)

- `permissions.py`: 100+ ultra-granular atomic permissions (`<domain>.<entity>.<action>`) and `DEFAULT_ROLE_PERMISSIONS`.
- `service_licenses.py`: `ServiceLicenseMiddleware` (auto-bypasses `X-Internal-Sync-Secret` and attaches `AuditTrailMiddleware`).
- `audit_middleware.py`: Universal immutable audit logging pushed to `00-admin`.
- `company_context.py`: `get_requested_company_id(request)` + `ensure_columns_exist(engine, ...)` zero-downtime column migrations.
- `dynamic_columns.py`: User-defined custom DB columns & form bindings across services.
- `recycle_bin.py`: Universal 7-day soft-delete SDK (`archive_to_recycle_bin`, `attach_recycle_bin_routes`) connected to `00-admin`'s central `erp_recycle_bin_items`.

---

## 4. Key UI & Product Conventions

- **Navigation (`UYolErpPlatformApp.tsx`)**:
  - Permanent universal **Ana Səhifə** (`UniversalHomePageView.tsx`) for every role (onboarding, ERP version/release notes, user tasks, deadlines & calendar).
  - Task-first sidebar (no raw service headers; customizable drag-and-drop order, dividers, collapsible colored groups, and hidden links via `SidebarNavEditor`).
  - **Admin** tabs: `Bildirişlər`, `Hesablar & Rollar`, `Şirkətlərim`, `Şirkət Giriş Kartları` (`CompanyAccessPassesPage.tsx`), `Səbət (7 gün)` (`RecycleBinPage.tsx`), `Balans`, `Servislər`, `Valyuta` (currently hidden when `financeEnabled` is true — check before changing), `Audit Logları`.
  - **Topbar**: Company switcher (full legal name, single active company) + User avatar/name dropdown (Profile & Logout). Balance & Deadline Tariff visible ONLY to Owner or explicitly permitted users.
- **2-Part Split Layout (`PageOperationsTablesSplit.tsx`)**:
  - Non-logistics pages use full-width **Əməliyyatlar & İdarəetmə** (action forms/workbenches + pending tasks) and **Cədvəllər hissəsi** (searchable/filterable tables + click-for-details + edit popup), plus sub-tabs **Statistika** (pure KPIs & charts only), **Sənədlər** (Drive page folder), **Cədvəl Yarat / Excel**, **İxrac**.
- **Per-Company Access Passes**:
  - Employees can work in multiple MMCs with **independent roles, positions, and module permissions per company** (`AdminUserCompanyMembership`). Switching active company in the Topbar immediately calls `loadAuth(true)` and updates sidebar/page access live.
- **7-Day Universal Recycle Bin**:
  - Deletions across all 13 active services move records (+ child rows; and preserve disk files for `12-documents` & `04-hr`) into `erp_recycle_bin_items` for 7 days (Owner-configurable 7/14/30 days) with 1-click single/bulk restore and hourly automatic permanent purge.
- **Document Numbering Prefixes**:
  - Configured per legal entity in **Admin → Şirkətlərim → Sənəd Prefiksləri** (`doc_prefix` + `doc_prefixes` JSON with live preview).

---

## 5. Production Deployment (EC2 `/opt/uyol-erp`)

`scripts/deploy.sh` supports deploying one or multiple services in a single command (it runs pre-deploy `pg_dump` backups, builds locally with `--build`, and checks container health):

```bash
cd /opt/uyol-erp
git pull origin main
./scripts/deploy.sh --build deploy admin web
# Multi-service example:
./scripts/deploy.sh --build deploy admin tasks finance hr legal analytics email webpage documents tracking studio update web
```

### Gotchas to Remember
- `get_current_auth` in `services/00-admin/app/auth_router.py` expects `authorization=request.headers.get("authorization")` (NOT `request=request`) and returns a **3-tuple** `(user, role, session)`.
- On Windows PowerShell 5.1, do not chain commands with `&&` or `||`; use `;` and check `$LASTEXITCODE`.
- Always delete `apps/web/tsconfig.tsbuildinfo` if `npx tsc --noEmit` creates it.

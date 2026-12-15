# U YOL — Mikroservis Lojistika ERP Platforması

**U YOL** lojistika, yükdaşıma, gömrük, avtopark və korporativ əməliyyatların tam idarəedilməsi üçün **U YOL Brend Kitabı (v1.0)** əsasında qurulmuş, **8 müstəqil mikroservisdən** və **Next.js 15** veb interfeysindən ibarət **SaaS Multi-Tenant ERP** platformasıdır.

Platforma elə dizayn edilib ki, hər bir biznes servisi (Lojistika, Tapşırıqlar, Maliyyə, HR, CRM, Hüquq, Statistika) **ayrı-ayrı modul kimi satıla**, müstəqil bazada işləyə və ayrı-ayrı deploy oluna bilsin.

---

## 1. Sistem Arxitekturası

```mermaid
flowchart TB
    User["İstifadəçi Brauzeri\n(admin.uyol.app / *.uyol.app)"] --> Caddy["Caddy v2 Reverse Proxy\n(On-Demand Wildcard HTTPS)"]

    Caddy -->|"/*"| Web["Next.js 15 Frontend\n(apps/web :3000)"]
    Caddy -->|"/svc/admin/*"| S0["00-admin (:8000)\nAuth, RBAC, Bildirişlər, Subdomain, Loglar"]
    Caddy -->|"/svc/logistics/*"| S1["01-logistics (:8001)\nDaşımalar, Deadline, TIR, WMS"]
    Caddy -->|"/svc/tasks/*"| S2["02-tasks (:8002)\nKanban, Təqvim, Komanda Çatı"]
    Caddy -->|"/svc/finance/*"| S3["03-finance (:8003)\n1C Maliyyə, e-Qaimə, AR/AP, Kassa"]
    Caddy -->|"/svc/hr/*"| S4["04-hr (:8004)\nƏməkdaşlar, Sənədlər, Müqavilə, Ad günləri"]
    Caddy -->|"/svc/crm/*"| S5["05-crm (:8005)\nMüştərilər, Satış Qıfı, Sosial Media"]
    Caddy -->|"/svc/legal/*"| S6["06-legal (:8006)\nHüquq, Sənəd Arxivi, Şablonlar, DGK Gömrük"]
    Caddy -->|"/svc/analytics/*"| S7["07-analytics (:8007)\nBI Panel, Qrafiklər, Excel & PDF İxrac"]

    S0 & S1 & S2 & S3 & S4 & S5 & S6 & S7 --> SDK["shared/uyol_sdk\nDinamik Sütunlar (DDL), Valyuta, Excel, Event Bus"]
    S0 & S1 & S2 & S3 & S4 & S5 & S6 & S7 --> PG[("PostgreSQL 16 (Prod)\n8 İzolyasiyalı DB\n(Lokal: SQLite Async)")]
```

### Arxitektura Prinsipləri
- **Database-per-Service İzolyasiyası:** Production mühitdə 8 servisin hər birinin ayrıca PostgreSQL bazası var (`uyol_admin`, `uyol_logistics`, `uyol_tasks`, `uyol_finance`, `uyol_hr`, `uyol_crm`, `uyol_legal`, `uyol_analytics`); servislər bir-birinin cədvəlinə birbaşa SQL sorğusu göndərmir, yalnız HTTP/API interfeysləri ilə əlaqə saxlayır.
- **Ortaq SDK (`shared/uyol_sdk`):** Bütün 8 servis tərəfindən paylaşılan modullar:
  - `dynamic_columns.py` — Bütün cədvəllər üçün real SQL `ALTER TABLE ADD/DROP COLUMN` dinamik sütun mühərriki.
  - `currency.py` — Canlı valyuta məzənnələri (`open.er-api.com` + fallback cache).
  - `excel.py` — Çoxvərəqli Excel `.xlsx` ixrac/idxal yardımçıları.
  - `event_bus.py` — Servislərarası hadisə (event) ötürmə interfeysi.
- **API Gateway Pattern (`/svc/<service>`):** Production-da Caddy reverse proxy hər servisi `/svc/<service>/*` prefiksi ilə marşrutlayır. Bu sayədə CORS problemi sıfıra enir və bütün `*.uyol.app` şirkət subdomain-lərində vahid frontend build-i problemsiz işləyir.

---

## 2. Texnologiya Steki

| Qat | Texnologiyalar |
|---|---|
| **Backend (8 Mikroservis)** | Python 3.12, FastAPI, Uvicorn (`proxy-headers`), Pydantic v2, Pydantic Settings, HTTPX |
| **ORM & Verilənlər Bazası** | SQLAlchemy 2.0 (Async), `asyncpg` (PostgreSQL 16 — Production), `aiosqlite` (SQLite 3.50+ — Lokal Dev) |
| **Maliyyə Dəqiqliyi** | `DECIMAL(18, 4)` (məbləğlər) və `DECIMAL(18, 6)` (valyuta məzənnələri) — `FLOAT` qadağandır |
| **Sənəd & Hesabat Mühərriki** | `openpyxl` (Excel `.xlsx` Import/Export), `fpdf2` + `DejaVuSans` TTF (Azərbaycan şriftli Unicode PDF) |
| **Frontend** | Next.js 15 (App Router, `output: "standalone"`), React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide React |
| **Auth & Təhlükəsizlik** | PBKDF2-HMAC-SHA256 (`310,000` iterasiya), SHA-256 hash-lənmiş server-side Bearer sessiyalar, təkistifadəlik 48 saatlıq dəvət/sıfırlama tokenləri, RBAC |
| **Reverse Proxy & SSL** | Caddy v2 (On-Demand Wildcard TLS `*.uyol.app`, Gzip/Zstd kompressiya) |
| **Konteyner & CI/CD** | Docker (multi-stage builds), Docker Compose (`docker-compose.prod.yml`), GitHub Container Registry (`GHCR`), GitHub Actions (path-filtrli zero-downtime AWS EC2 auto-deploy) |

---

## 3. Mikroservislər Kataloqu (8 Aktiv Servis)

| # | Servis | Qovluq | Port | Gateway Prefiksi | Əsas Funksionallıqlar |
|---|---|---|---|---|---|
| **0** | **Admin & Auth** | `services/00-admin` | `8000` | `/svc/admin` | Qapalı giriş (qeydiyyatsız), RBAC rollar, Super Admin → Sahibkar → Əməkdaş dəvət linkləri, **Bildiriş Mərkəzi**, **Sahibkar təsdiqli şifrə yeniləmə**, `*.uyol.app` subdomain idarəetməsi, Valyuta (*Maliyyə yoxdursa*), Silinməz Audit Logları, Outbox |
| **1** | **Lojistika** | `services/01-logistics` | `8001` | `/svc/logistics` | Daşımalar, yükləmə/boşaltma **Deadline** & avtomatik günlük gecikmə cəriməsi, çoxsaylı **Əlavə Xərclər**, TIR/Avtopark (marka, model, həcm `m³`), Sürücülər (*HR yoxdursa*), Yük Birləşdirmə, Dispetçer, Anbar (WMS), Daşıyıcı Tarifləri, Dünya Xəritəsi |
| **2** | **Tapşırıqlar & Çat** | `services/02-tasks` | `8002` | `/svc/tasks` | Drag-and-Drop **Kanban**, Cədvəl, **Təqvim**, Hesabatlar, Parametrlər, Lojistika şablonları, **Komanda Çatı** (1-ə-1 DM, Qrup çatları, emoji reaksiyaları, HR ad günü təbrik bildirişləri) |
| **3** | **Maliyyə (1C)** | `services/03-finance` | `8003` | `/svc/finance` | Reys Rentabelliyi (Trip P&L, `low_margin_alert`), Debitor/Kreditor (AR/AP & Aging `0-30/31-60/61-90/90+`), **Üzləşdirmə Aktı**, Fakturalama & **e-Qaimə / ƏDV (`0%`, `18%`, `ƏDV-siz`)**, Multi-valyuta FX Gain/Loss, Bank/Kassa/Ödəniş Təqvimi, Avtopark & Sürücü Maliyyəsi, **1C Sync Adapter**, Dəyişməz Jurnal (Immutable Ledger) |
| **4** | **İnsan Resursları (HR)** | `services/04-hr` | `8004` | `/svc/hr` | Əməkdaş bazası, Sürücü uyğunluq & **sənəd fayl arxivi** (yükləmə/önizləmə), **Əmək Müqavilələri**, Davamiyyət, Məzuniyyət, Azərbaycan vergili Əməkhaqqı hesablanması, İşə qəbul, Təhlükəsizlik, **Ad Günləri** (Tapşırıqlar çatı ilə avtomatik sinxron) |
| **5** | **CRM & Sosial Media** | `services/05-crm` | `8005` | `/svc/crm` | VÖEN-li Müştəri bazası, Satış Qıfı (Kanban), Qiymət Təklifləri (RFQ/Quotes), **Sosial Media Inbox**, Sosial Kampaniyalar, Aktivliklər & SLA |
| **6** | **Hüquq & Gömrük** | `services/06-legal` | `8006` | `/svc/legal` | Sənəd Arxivi & **E-İmza** inteqrasiya adapteri, **Dinamik Şablon Studiyası** (istifadəçinin öz sənəd şablonunu yaratması), Gömrük (DGK bəyannamələri), Kommersiya Müqavilələri, CMR Yük İddiaları, DOZVOL & İcazələr |
| **7** | **Statistika & BI** | `services/07-analytics` | `8007` | `/svc/analytics` | Bütün 8 servisdən canlı data aqreqasiyası, **4 Fərdiləşdirilən Dashboard Şablonu**, 8 interaktiv Recharts qrafiki, **Seçimli Excel (`.xlsx`) & Unicode PDF (`.pdf`) İxrac Studiyası** (istifadəçi çıxarılacaq cədvəl və sütunları özü seçir) |

> **Kompanion Modul Məntiqi:** Şirkət **Maliyyə** servisini alıbsa `00-admin` daxilindəki sadə *Valyuta* tabı gizlənir; **HR** servisini alıbsa `01-logistics` daxilindəki sadə *Sürücülər* tabı gizlənir. Bu, modulların ayrı-ayrı paket kimi satılmasını təmin edir.

---

## 4. Açar Platforma Mexanizmləri

### A. Qapalı Akkaunt, RBAC və Dəvət Linki Axını
- Platformada **açıq qeydiyyat yoxdur** — yalnız giriş (`/login`) mövcuddur.
- **Baş Admin (`super_admin`)** → Şirkət Sahibkarı (`owner`) hesabı yaradır (`POST /api/v1/auth/accounts/owner`) və şirkətə subdomain (`ab-logistics.uyol.app`) təyin edir.
- **Şirkət Sahibkarı (`owner`)** → Öz şirkəti üçün əməkdaş hesabları yaradır (`POST /api/v1/auth/accounts/employee`) və 10 sistem rolundan (`dispatcher`, `accountant`, `hr_manager`, `sales_crm`, `legal_broker`, `manager`, `warehouse`, `viewer` və s.) və ya öz yaratdığı xüsusi roldan birini seçir.
- Həm Sahibkar, həm də Əməkdaş yaradıldıqda hesab `pending_password` statusunda olur və 48 saatlıq **birdəfəlik şifrə təyin linki** (`/set-password?token=...`) hazırlanır.

### B. Platforma Bildirişləri & Sahibkar Təsdiqli Şifrə Yeniləmə
1. Əməkdaş istər giriş səhifəsindən (`/login` → *Şifrə yeniləmə*), istərsə də daxil olduqdan sonra (*Mənim Hesabım*) şifrə yeniləmə tələbi göndərdikdə birbaşa e-poçt getmir (əməkdaşın birbaşa şifrə dəyişməsi `403` ilə qorunur).
2. **Şirkət Sahibkarına** yuxarı paneldəki canlı **Bildiriş Zənginə (`NotificationsBell`)** və `0. Admin → Bildirişlər` bölməsinə təsdiq tələb edən bildiriş düşür.
3. Sahibkar **«İcazə ver & Şəxsi Mailə Göndər»** düyməsinə basdıqdan sonra təkistifadəlik şifrə yeniləmə linki əməkdaşın **şəxsi e-poçt ünvanına (`personal_email`)** göndərilir və bütün addımlar silinməz **Audit Log**-a yazılır.

### C. Universal Dinamik Sütunlar (Real SQL DDL)
- Bütün 8 servisdə (55 fiziki cədvəl) istifadəçilər cədvəllərə yeni sütun əlavə edə və silə bilər (`/api/v1/schema/...`).
- Dəstəklənən **7 data növü:** `text`, `number`, `currency`, `date`, `boolean`, `select`, **`file`** (fayl yükləmə/endirmə).
- `is_required = true` seçildikdə **default dəyər məcburidir** (`422` validasiya); sütun əlavə ediləndə fiziki bazada real `ALTER TABLE ADD COLUMN` icra olunur və mövcud sətirlərə default dəyər doldurulur.

### D. Multi-Tenant Subdomain (`*.uyol.app`) + Avtomatik HTTPS
- DNS-də yalnız 2 qeyd (`@` və `*` → EC2 IP) yazılır.
- Super Admin yeni şirkət yaratdıqda (məs. `ab-logistics`), `https://ab-logistics.uyol.app` əlavə server və ya DNS əməliyyatı olmadan avtomatik aktivləşir və Caddy `GET /api/v1/auth/tls-check` vasitəsilə sertifikat verir.

---

## 5. Qovluq Strukturu

```text
erp/
├── .github/workflows/deploy.yml   # Path-filtrli GitHub Actions -> GHCR -> AWS EC2 Auto-Deploy
├── apps/
│   └── web/                       # Next.js 15 Frontend (TypeScript, Tailwind, Recharts)
├── services/
│   ├── 00-admin/                  # Port 8000 — Auth, RBAC, Bildirişlər, Subdomain, Loglar, Valyuta
│   ├── 01-logistics/              # Port 8001 — Daşımalar, Deadline, TIR, WMS, Xəritə
│   ├── 02-tasks/                  # Port 8002 — Kanban, Təqvim, Hesabatlar, Komanda Çatı
│   ├── 03-finance/                # Port 8003 — 1C Maliyyə, Trip P&L, e-Qaimə, AR/AP, Kassa
│   ├── 04-hr/                     # Port 8004 — HR, Sürücü Sənədləri, Müqavilə, Əməkhaqqı, Ad Günləri
│   ├── 05-crm/                    # Port 8005 — CRM, Satış Qıfı, Təkliflər, Sosial Media
│   ├── 06-legal/                  # Port 8006 — Hüquq, Sənəd Arxivi, E-İmza, Şablonlar, Gömrük (DGK)
│   └── 07-analytics/              # Port 8007 — BI Dashboard, Qrafiklər, Seçimli Excel & PDF İxrac
├── shared/
│   └── uyol_sdk/                  # Ortaq SDK (Dinamik sütunlar DDL, Valyuta, Excel, Event Bus)
├── deploy/
│   ├── Dockerfile.service         # Bütün 8 Python servisi üçün vahid parametrik Dockerfile
│   ├── Dockerfile.web             # Next.js 15 standalone multi-stage Dockerfile
│   ├── Caddyfile                  # *.uyol.app On-Demand HTTPS & /svc/* Gateway
│   ├── postgres-init.sql          # 8 ayrı PostgreSQL bazasının yaradılması
│   └── ec2-setup.sh               # AWS EC2 (Ubuntu 24.04) 1-komandalıq quraşdırma skripti
├── docker-compose.yml             # Lokal Docker Compose (dev)
├── docker-compose.prod.yml        # AWS EC2 Production Docker Compose
├── .env.prod.example              # Production ətraf mühit dəyişənləri şablonu
└── DEPLOY_AWS.md                  # Addım-addım AWS EC2 & Auto-Deploy bələdçisi
```

---

## 6. Lokal İnkişaf Mühitində İşə Salma

### Tələblər
- **Python 3.12+** və **Node.js 20+**

### 1) Backend Servisləri (Windows PowerShell)
Hər servisi ayrı terminalda (və ya Docker Compose ilə hamısını birlikdə) işə salın:

```powershell
# Nümunə: Servis 0 (Admin :8000)
cd services/00-admin
$env:PYTHONPATH=".;..\..\shared"
..\..\apps\api\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

Digər servislər eyni formada müvafiq portlarla işə düşür:
- `services/01-logistics` → `--port 8001`
- `services/02-tasks` → `--port 8002`
- `services/03-finance` → `--port 8003`
- `services/04-hr` → `--port 8004`
- `services/05-crm` → `--port 8005`
- `services/06-legal` → `--port 8006`
- `services/07-analytics` → `--port 8007`

Hər servisin Swagger API sənədləri: `http://127.0.0.1:800X/docs`, sağlamlıq yoxlaması: `http://127.0.0.1:800X/health`.

### 2) Frontend (Next.js 15)
```powershell
cd apps/web
npm install
npm run dev
# http://localhost:3000 (və ya production build: npm run build && node .next/standalone/server.js)
```

### 3) Hazır Test Hesabları (Lokal Seed)
| Rol | E-poçt | Şifrə | Şəxsi E-poçt |
|---|---|---|---|
| Platforma Baş Admini (`super_admin`) | `admin@uyol.az` | `Admin123!` | `admin.personal@uyol.az` |
| Şirkət Sahibkarı (`owner`) | `elshan@uyol.az` | `Sahibkar123!` | `elshan.mammadov@gmail.com` |
| Dispetçer (`dispatcher`) | `kamran@uyol.az` | `Emekdas123!` | `kamran.veliyev.personal@gmail.com` |
| Baş Mühasib (`accountant`) | `aynura@uyol.az` | `Emekdas123!` | `aynura.kerimova.personal@gmail.com` |
| Gömrük Brokeri (`legal_broker`) | `nigar@uyol.az` | *(dəvət linki Outbox-dadır)* | `nigar.sultanova.personal@gmail.com` |

---

## 7. Production Deploy (AWS EC2 + GitHub Actions Auto-Deploy)

Tam təlimat [DEPLOY_AWS.md](DEPLOY_AWS.md) faylındadır. Qısa xülasə:

1. **AWS EC2 (Ubuntu 24.04, `t3.large`)** açın, Elastic IP bağlayın və `22`, `80`, `443` portlarını açın.
2. **DNS:** `@` (`uyol.app`) və `*` (`*.uyol.app`) üçün `A` qeydlərini EC2 IP-sinə yönləndirin.
3. EC2-də 1 dəfə `bash deploy/ec2-setup.sh` işlədib `docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build` ilə işə salın.
4. GitHub **Settings → Secrets → Actions** bölməsinə `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY` (və private repo üçün `GHCR_TOKEN`) əlavə edin.
5. Bundan sonra `main` branch-ə hər `git push` etdikdə `.github/workflows/deploy.yml` **yalnız dəyişən servisi** build edib GHCR-ə yükləyir və EC2-də **zero-downtime** yeniləyir.

---

## 8. U YOL Dizayn Sistemi (Brend Kitabı v1.0)
- **Əsas Vurğu (Accent Lime):** `#DDF32C` — üzərində yalnız tünd `#1E1E1E` mətn istifadə olunur (heç vaxt ağ mətn yox).
- **Tünd Panel / Sidebar:** `#1E1E1E` (`#F2F2F2` mətn).
- **Kartlar və Fon:** `#FCFCFC` kartlar, `#F2F2F7` əsas kətan.
- **Dil Konvensiyası:** Bütün UI mətnləri, menyular, statuslar və hesabatlar **Azərbaycan dilində**, kod, DB cədvəlləri və API endpoint-ləri **İngilis dilindədir**.

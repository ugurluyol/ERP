# U YOL ERP — AWS EC2 Manual Deploy, Rollback və Backup Bələdçisi

Bu sənəd **U YOL ERP** platformasının (8 mikroservis + Next.js Frontend + PostgreSQL 16 + Caddy Wildcard `*.uyol.app` HTTPS) tək bir **AWS EC2** serverində təhlükəsiz, təkrarlanabilir manual deploy prosesini təsvir edir.

> **Təhlükəsizlik modeli:** GitHub Actions (`.github/workflows/deploy.yml`) **yalnız Docker image-lərini build edib GHCR-ə (`ghcr.io/ugurluyol/erp-*`) push edir**. GitHub-da heç bir `EC2_SSH_KEY` və ya AWS açarı saxlanılmır — serverdə bütün yenilənmələri özünüz yoxladıqdan sonra `./scripts/deploy.sh` skripti ilə icra edirsiniz.

---

## 1. AWS EC2 Serverinin Hazırlanması

1. AWS Console → **EC2 → Launch Instance**:
   - **OS:** Ubuntu Server 24.04 LTS (64-bit x86)
   - **Instance Type:** `t3.large` (2 vCPU, 8 GB RAM) və ya daha böyük
   - **Disk:** `40 GB` gp3 SSD (və ya daha böyük)
   - **Key Pair:** SSH açarınızı (`.pem`) kompüterinizdə saxlayın
   - **IAM Instance Profile *(istəyə bağlı — yalnız S3 backup istifadə edəcəksinizsə)*:** EC2 instansiyasına yalnız həmin S3 bucket-ə `s3:PutObject`, `s3:ListBucket` icazəsi olan IAM Role bağlayın (serverə heç vaxt static AWS Access Key yazmayın).
2. **Security Group (Inbound Rules):**
   - `22` (TCP) — SSH *(mümkünsə yalnız öz IP ünvanınıza məhdudlaşdırın)*
   - `80` (TCP) — `0.0.0.0/0` (HTTP / Let's Encrypt ACME)
   - `443` (TCP + UDP) — `0.0.0.0/0` (HTTPS & HTTP/3)
3. **Elastic IP:** EC2 → **Elastic IPs → Allocate → Associate** ilə sabit IP bağlayın.

Serverə SSH ilə qoşulub 1 dəfəlik idempotent quraşdırma skriptini işə salın (`ec2-setup.sh` Docker, log rotation, RAM < 16 GB olduqda 4 GB swap, UFW firewall və `.env.prod` yaradır; mövcud `.env.prod` faylının **üstünə heç vaxt yazmır**):

```bash
ssh -i uyol-ec2.pem ubuntu@<EC2_ELASTIC_IP>

sudo apt-get update && sudo apt-get install -y git
sudo mkdir -p /opt/uyol-erp && sudo chown "$USER:$USER" /opt/uyol-erp
git clone https://github.com/ugurluyol/ERP.git /opt/uyol-erp
cd /opt/uyol-erp
bash deploy/ec2-setup.sh
```

> **Vacib:** Skript sizi `docker` qrupuna əlavə edərsə, SSH sessiyasından `exit` edib yenidən daxil olun.

---

## 2. DNS Tənzimləməsi (`*.uyol.app`)

Domen DNS panelinizdə (Route 53, Cloudflare, Namecheap və s.) **2 ədəd `A` qeydi** əlavə edin:

| Type | Name | Value | Cloudflare istifadə edirsinizsə |
|---|---|---|---|
| `A` | `@` (`uyol.app`) | `<EC2_ELASTIC_IP>` | **DNS Only** (boz bulud) |
| `A` | `*` (`*.uyol.app`) | `<EC2_ELASTIC_IP>` | **DNS Only** (boz bulud) |

Caddy `On-Demand TLS` vasitəsilə `uyol.app`, `admin.uyol.app` və Super Admin panelindən yaratdığınız hər şirkət subdomain-i (`ab-logistics.uyol.app`) üçün avtomatik pulsuz HTTPS sertifikatı verir.

---

## 3. GHCR (GitHub Container Registry) Girişi

CI bütün image-ləri `ghcr.io/ugurluyol/erp-<servis>:<git-sha>` ünvanına push edir. Serverin bu image-ləri çəkməsi (`docker pull`) üçün **2 seçim** var:

- **Seçim A — Paketləri Public etmək (ən sadə, token lazım deyil):**
  GitHub → `ugurluyol` hesabında **Packages** bölməsində `erp-admin`, `erp-logistics`, ..., `erp-web` paketlərinin görünüşünü **Public** edin (kod reposu Private qala bilər). Bu halda `.env.prod` faylında `GHCR_TOKEN` boş qalır.
- **Seçim B — Paketləri Private saxlamaq (Read-Only PAT ilə):**
  GitHub → **Settings → Developer settings → Personal access tokens (Classic)** bölməsindən yalnız `read:packages` icazəli token yaradın və EC2 serverdə `/opt/uyol-erp/.env.prod` faylına yazın:
  ```env
  GHCR_USERNAME=ugurluyol
  GHCR_TOKEN=ghp_xxxxxxxxxxxxxxxxxxxx
  ```
  `deploy.sh` bu tokeni görəndə avtomatik `docker login ghcr.io` edir.

> **İlk dəfə bütün 9 image-in GHCR-də olması üçün:** GitHub → **Actions → U YOL ERP — Build & Push Images to GHCR → Run workflow** (`build_all = true`) işə salın və bitməsini gözləyin (və ya GHCR əlçatan deyilsə serverdə `--build` bayrağından istifadə edin).

---

## 4. İlk Deploy (`first-run`)

Əvvəlcə `/opt/uyol-erp/.env.prod` faylını yoxlayın (`POSTGRES_PASSWORD` boş olarsa `docker-compose.prod.yml` start verməyəcək):

```bash
cd /opt/uyol-erp
nano .env.prod   # BASE_DOMAIN=uyol.app, ACME_EMAIL, istəyə görə GHCR_TOKEN və S3_BACKUP_BUCKET
```

Əvvəlcə dry-run ilə nə baş verəcəyini görün, sonra ilk deploy-u icra edin:

```bash
./scripts/deploy.sh --dry-run first-run
./scripts/deploy.sh first-run
```

*(GHCR-ə çıxış olmadan birbaşa serverdə build etmək üçün: `./scripts/deploy.sh --build first-run`)*

### İlk Deploy-dan Dərhal Sonra Təhlükəsizlik Addımı!
`services/00-admin/app/main.py` hazırda boş bazada README-dəki test hesablarını (`admin@uyol.az`, `elshan@uyol.az`, `kamran@uyol.az`, `aynura@uyol.az`, `nigar@uyol.az`) yaradır. Sistem qalxan kimi:
1. `https://admin.uyol.app` ünvanına `admin@uyol.az` ilə daxil olub **0. Admin → Hesablar & Rollar → Mənim Hesabım → Şifrəni Dəyişdir** bölməsindən şifrəni dərhal dəyişin.
2. Demo hesabları (`elshan@uyol.az`, `kamran@uyol.az`, `aynura@uyol.az`, `nigar@uyol.az`) silin və ya deaktiv edin.

---

## 5. Gündəlik Yeniləmə Axını (`scripts/deploy.sh`)

Kodu yerli mühitdə test edib `main` branch-ə push etdikdən sonra (CI image-i GHCR-ə yüklədikdən sonra) serverdə yalnız dəyişən servisi deploy edin:

```bash
cd /opt/uyol-erp

# 1. Əvvəlcə dry-run ilə yoxlayın
./scripts/deploy.sh --dry-run deploy finance

# 2. Yalnız finance servisini yeniləyin (avtomatik pre-deploy pg_dump + healthcheck + uğursuz olarsa auto-rollback)
./scripts/deploy.sh deploy finance

# Konkret git commit SHA ilə deploy etmək üçün:
./scripts/deploy.sh deploy finance <40-simvolluq-git-sha>

# Bütün servisləri bir-bir yeniləmək (postgres-ə heç vaxt toxunmur):
./scripts/deploy.sh deploy all

# GHCR əlçatan olmadıqda serverdə build fallback:
./scripts/deploy.sh --build deploy web
```

**Status və Loqlar:**
```bash
./scripts/deploy.sh status
./scripts/deploy.sh logs admin 200
./scripts/deploy.sh logs postgres 100
```

**`deploy.sh` necə işləyir?**
- Eyni anda iki deploy-un toqquşmaması üçün `/var/lib/uyol-erp/deploy.lock` (`flock`) istifadə edir.
- Hər sessiyada ilk servis yenilənməzdən əvvəl bütün 8 PostgreSQL bazasının `pg_dump` nüsxəsini çıxarır.
- Heç vaxt kor-koranə `:latest` çəkmir — default olaraq həmin servisə toxunan son `origin/main` commit SHA-sını (və ya sizin verdiyiniz SHA-nı) çəkir.
- Yalnız seçilmiş servisi `--no-deps --force-recreate` ilə bir-bir yeniləyir və healthcheck-i gözləyir; healthcheck uğursuz olarsa son 40 sətir logu göstərib servisi **avtomatik əvvəlki tag-a geri qaytarır**.
- `postgres` konteynerinə və onun volume-una heç vaxt toxunmur.

---

## 6. Manual Rollback

İstənilən servisi əvvəlki işlək versiyasına qaytarmaq üçün (tarixçə git-dən kənarda `/var/lib/uyol-erp/releases.history` faylında saxlanılır):

```bash
./scripts/deploy.sh rollback finance
./scripts/deploy.sh status
```

---

## 7. Gündəlik Backup və Restore

### Manual və Avtomatik Backup (`scripts/backup.sh`)
Bütün 8 bazanı (`uyol_admin` ... `uyol_analytics`) ayrı-ayrı `pg_dump | gzip -9` ilə `/var/backups/uyol-erp/` qovluğuna yığır, `gzip -t` və `SHA256SUMS` ilə yoxlayır, **14 gündən köhnə** nüsxələri silir. `.env.prod` faylında `S3_BACKUP_BUCKET` təyin olunubsa, EC2 IAM Role vasitəsilə S3-ə də sinxron edir.

```bash
# Manual test:
./scripts/backup.sh --dry-run
./scripts/backup.sh
```

**Gündəlik Cron (hər gecə 03:00 UTC):**
```bash
crontab -e
```
Aşağıdakı sətri əlavə edin:
```cron
0 3 * * * /opt/uyol-erp/scripts/backup.sh >> /var/log/uyol-backup.log 2>&1
```

### Bərpa (`scripts/restore.sh`)
Bərpadan əvvəl hədəf servisi dayandırır, təhlükəsizlik üçün pre-restore backup alır, arxivin bütövlüyünü (`gzip -t`) yoxlayır, bazanı bərpa edir və servisi yenidən işə salır:

```bash
# Tək bir bazanı bərpa etmək:
./scripts/restore.sh uyol_finance /var/backups/uyol-erp/daily-2026-12-19_030000/uyol_finance.sql.gz

# Bütün 8 bazanı eyni gündən bərpa etmək:
./scripts/restore.sh all /var/backups/uyol-erp/daily-2026-12-19_030000
```

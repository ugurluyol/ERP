# U YOL ERP — AWS EC2 (Variant A) + Wildcard Subdomain (`*.uyol.app`) + Auto-Deploy Təlimatı

Bu sənəd **U YOL ERP** platformasının (8 mikroservis + Next.js Frontend + PostgreSQL + Caddy Avtomatik HTTPS) AWS EC2 üzərinə yerləşdirilməsi və GitHub Actions ilə **avtomatik deploy** qurulması üçün tam bələdçidir.

---

## Arxitektura İcmalı

- **GitHub Monorepo:** `https://github.com/ugurluyol/ERP`
- **Container Registry:** GitHub Container Registry (`ghcr.io/ugurluyol/erp-*`) — tam pulsuz
- **Wildcard Subdomain-lər (`*.uyol.app`):**
  - `https://admin.uyol.app` — Platforma Baş Admin paneli (yeni şirkət sahibkarları yaradır)
  - `https://ab-logistics.uyol.app` — Şirkətə məxsus avtomatik portal (Super Admin sahibkar yaradan anda dərhal aktiv olur!)
  - Caddy **On-Demand TLS** ilə hər yeni şirkət subdomain-i üçün avtomatik pulsuz Let's Encrypt HTTPS sertifikatı verir (icazə yoxlaması `00-admin` servisinin `/api/v1/auth/tls-check` endpoint-i ilə aparılır).

---

## Addım 1: AWS EC2 Serverinin Açılması

1. AWS Console → **EC2 → Launch Instance**:
   - **OS:** Ubuntu Server 24.04 LTS (64-bit x86)
   - **Instance Type:** `t3.large` (2 vCPU, 8 GB RAM — 8 Python servisi + Next.js + PostgreSQL üçün ideal)
   - **Storage:** `40 GB` gp3 SSD
   - **Key pair:** Yeni `.pem` açar yaradıb kompüterinizdə saxlayın (məs: `uyol-ec2.pem`)
2. **Security Group (Inbound Rules):**
   - `22` (SSH) — TCP
   - `80` (HTTP) — TCP (`0.0.0.0/0`)
   - `443` (HTTPS) — TCP + UDP (`0.0.0.0/0`)
3. **Elastic IP (Vacib):** EC2 → **Elastic IPs → Allocate → Associate** ilə serverə sabit IP bağlayın (server restart olsa belə IP dəyişməsin).

---

## Addım 2: DNS Qeydlərinin Yazılması (`*.uyol.app`)

Domeninizi idarə etdiyiniz paneldə (Cloudflare, Route 53, GoDaddy, Namecheap — fərqi yoxdur) **yalnız 2 ədəd A qeydi** əlavə edin:

| Type | Name | Value | Proxy (Cloudflare-dirsə) |
|---|---|---|---|
| `A` | `@` (`uyol.app`) | `<EC2_ELASTIC_IP>` | **DNS Only** (boz bulud — Caddy özü SSL verir) |
| `A` | `*` (`*.uyol.app`) | `<EC2_ELASTIC_IP>` | **DNS Only** (boz bulud) |

> **Qeyd:** Bundan sonra 100 yeni şirkət əlavə etsəniz belə DNS-ə bir daha toxunmağa ehtiyac yoxdur — `ab-logistics.uyol.app`, `azcargo.uyol.app` avtomatik işləyəcək!

---

## Addım 3: EC2 Serverində İlk Quraşdırma (1 dəfəlik)

EC2-yə SSH ilə daxil olun:
```bash
ssh -i uyol-ec2.pem ubuntu@<EC2_ELASTIC_IP>
```

Sonra quraşdırma skriptini işə salın:
```bash
# Private repo üçün GitHub Personal Access Token (PAT) və ya SSH deploy key istifadə edin
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/ugurluyol/ERP.git /tmp/erp-boot
bash /tmp/erp-boot/deploy/ec2-setup.sh
```

Yeni terminal sessiyası açın (Docker qrupu aktiv olsun) və ilk startı verin:
```bash
cd /opt/uyol-erp
nano .env.prod   # BASE_DOMAIN=uyol.app və ACME_EMAIL sahələrini yoxlayın
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
```

Bütün servislərin sağlam olduğunu yoxlayın:
```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
```

---

## Addım 4: GitHub Actions Auto-Deploy Aktivləşdirmə

GitHub repoda **Settings → Secrets and variables → Actions → New repository secret** bölməsinə aşağıdakı 3 sirri əlavə edin:

| Secret Adı | Dəyəri |
|---|---|
| `EC2_HOST` | EC2 serverinizin Elastic IP ünvanı |
| `EC2_USER` | `ubuntu` |
| `EC2_SSH_KEY` | `uyol-ec2.pem` faylının tam mətni (`-----BEGIN RSA PRIVATE KEY-----` daxil) |
| `GHCR_TOKEN` *(private repo üçün)* | `read:packages` icazəli GitHub Personal Access Token |

**Bitti!** Bundan sonra `main` branch-ə hər `git push` etdikdə:
1. GitHub Actions **yalnız dəyişən servisi** müəyyən edir (`paths` filtri ilə).
2. Həmin servisin Docker image-ini build edib `ghcr.io/ugurluyol/erp-<service>:latest` ünvanına göndərir.
3. AWS EC2-yə qoşulub yalnız yenilənən konteyneri **zero-downtime** ilə yenidən işə salır.

---

## Gələcəkdə E-poçt Serveri / Amazon SES Qoşmaq Üçün

Hazırda sistem **Admin Outbox** rejimində işləyir (bütün dəvət və şifrə yeniləmə linkləri Admin paneldə hazır görünür). E-poçt göndərişini aktivləşdirmək istədikdə EC2-də `.env.prod` faylında bu 5 sətiri doldurub `admin-service`-i restart etmək kifayətdir:

```env
SMTP_HOST=email-smtp.eu-central-1.amazonaws.com
SMTP_PORT=587
SMTP_USER=<SMTP_USERNAME>
SMTP_PASSWORD=<SMTP_PASSWORD>
SMTP_FROM=no-reply@uyol.app
```

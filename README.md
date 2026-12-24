# U YOL ERP — İstifadə Bələdçisi

**U YOL ERP** lojistika şirkətləri üçün modulyar veb platformadır.

---

## 1. Platformaya Giriş

- **Ünvan:** `https://logistics.uyol.app/login`
- **Giriş üsulu:** **U YOL Mərkəzi Hesab (`accounts.uyol.app` v2.0)** e-poçtunuz, istifadəçi adınız və ya telefon nömrəniz + şifrənizlə (aktivdirsə 2FA/MFA kodu ilə) daxil olursunuz. Yalnız **`ERP_BUSINESS_ADMIN`** və **`ERP_USER`** rolları ERP-yə daxil ola bilər.
- **Hesab yaratma qaydası:**
  - Platformada açıq qeydiyyat yoxdur.
  - Şirkət (`ERP_BUSINESS_ADMIN`) hesabları Mərkəzi Hesab sistemindən (`accounts.uyol.app`) açılır.
  - Əməkdaş (`ERP_USER`) hesabları və vəzifə rolları ERP daxilində **Admin → Hesablar & Rollar** bölməsindən yaradılır (`primaryEmail` 6 rəqəmli OTP təsdiqi + paralel `mail.uyol.app` poçt qutusu ilə). **`ERP_BUSINESS_ADMIN`** yalnız öz yaratdığı `ERP_USER` hesablarını silə bilər.

---

## 2. Mövcud Bölmələr

- **Admin** — Hesablar, vəzifə rolları, bildirişlər, mərkəzi loglar, valyuta
- **E-mail (`mail.uyol.app`)** — Korporativ poçt qutusu, şablonlar, domenlər
- **Lojistika** — Daşımalar, deadline/gecikmə, əlavə xərclər, avtopark, TIR Carnet, WMS, tariflər
- **Road** — Situasiya əsaslı reys idarəetməsi, addım-addım yeni reys, avtopark, TIR Carnet, bildiriş növbəsi
- **Tapşırıqlar** — Kanban, komanda çatı, təqvim, hesabatlar
- **Maliyyə** — Reys P&L, Şirkət P&L, fakturalar & e-Qaimə, AR/AP, bank/kassa, 1C sinxronizasiya
- **İnsan Resursları (HR)** — Əməkdaşlar, ad günləri, sürücü sənədləri, müqavilələr, davamiyyət, məzuniyyət, əməkhaqqı
- **CRM & Sosial Media** — Müştəri bazası, satış qıfı, qiymət təklifləri, sosial media inbox
- **Hüquq & Gömrük** — Sənəd arxivi, şablonlar, DGK bəyannamələri, müqavilələr, yük iddiaları, ikidilli zərər aktı
- **Statistika & Analitika** — Fərdiləşdirilən əsas ekran, Excel & PDF ixrac
- **Web Page** — Bir neçə dəqiqədə öz landing page-inizi qurmaq, canlı dərc etmək və müraciətləri toplamaq

---

## 3. Serverdə Yeniləmə və İdarəetmə (Operator Əmrləri)

### İlk quraşdırma
```bash
sudo ./deploy/ec2-setup.sh
nano /opt/uyol-erp/.env.prod
./scripts/deploy.sh first-run
```

### Yeniləmə (Deploy)
```bash
cd /opt/uyol-erp
git pull origin main
./scripts/deploy.sh deploy all
# və ya yalnız bir servis üçün:
./scripts/deploy.sh deploy web
# GHCR əvəzinə serverdə build etmək üçün:
./scripts/deploy.sh --build deploy all
```

### Status, Loglar və Rollback
```bash
./scripts/deploy.sh status
./scripts/deploy.sh logs web 100
./scripts/deploy.sh rollback web
```

### Ehtiyat Nüsxə (Backup) və Bərpa (Restore)
```bash
./scripts/backup.sh
./scripts/restore.sh all /var/backups/uyol-erp/<backup-qovluğu>
```

---

## 4. Lokal İşə Salma (İnkişaf Mühiti)

### Frontend
```bash
cd apps/web
npm install
npm run dev
```

### Backend (Docker ilə)
```bash
docker compose up --build
```

# U YOL Mikroservis ERP Platforması

**U YOL Brend Kitabı (v1.0)** əsasında qurulmuş, **Admin Servisi (`00-admin`) + 7 Müstəqil Biznes Mikroservisi** arxitekturalı platforma.

## Aktiv Servislər
1. **Servis 0: Admin (`services/00-admin`, Port `8000`)**
   - **Statistika:** Bütün biznes servislərindən canlı dataları toplayır + **Excel (`.xlsx` 5 vərəq)**, **CSV**, **JSON**, **Çap/PDF** ixracı.
   - **Valyuta:** Canlı API məzənnələri (`open.er-api.com`), valyuta əlavə/silmə və əsas valyuta seçimi (*yalnız Maliyyə servisi alınmayıbsa görünür*).
   - **Loglar:** Bütün servislərdən gələn əməliyyatları toplayan **silinməz audit jurnalı** (*yalnız şirkət sahibi üçün*).
2. **Servis 1: Lojistika (`services/01-logistics`, Port `8001`)**
   - Daşımalar + Yükləmə/Boşaltma Deadline & avtomatik günlük gecikmə cəriməsi
   - Çoxsaylı Əlavə Xərclər (nə üçün / nə qədər / valyuta + cədvəldə toplam)
   - Nəqliyyat Vasitələri (TIR: Marka, Model, Yük Həcmi `m³`, Çəki)
   - Sürücülər (*yalnız HR / İnsan Resursları servisi alınmayıbsa görünür*)
   - Yük Birləşdirmə (Konsolidasiya), Dispetçer, Anbar (WMS), Daşıyıcı Tarifləri
   - Bütün cədvəllərdə **Dinamik Sütunlar** və **Excel Import / Export**

3. **Servis 2: Tapşırıqlar (`services/02-tasks`, Port `8002`)**
   - İnteraktiv Drag-and-Drop **Kanban Lövhəsi** (`Gözləyir`, `Ediləcək`, `İcradadır`, `Yoxlanılır`, `Tamamlandı`)
   - **Cədvəl Görünüşü** + Dinamik Sütunlar + Excel Import/Export
   - Alt-addımlar (Checklist), Şərhlər, Hazır Lojistika Şablonları və `01-logistics` (Daşıma/TIR) əlaqələri
   - Bütün əməliyyatlar avtomatik `00-admin` silinməz loglarına və statistikasına ötürülür

## Lokal İşə Salma
- **Admin API (`:8000`):** `cd services/00-admin; $env:PYTHONPATH=".;..\..\shared"; ..\..\apps\api\.venv\Scripts\uvicorn.exe app.main:app --port 8000`
- **Lojistika API (`:8001`):** `cd services/01-logistics; $env:PYTHONPATH=".;..\..\shared"; ..\..\apps\api\.venv\Scripts\uvicorn.exe app.main:app --port 8001`
- **Tapşırıqlar API (`:8002`):** `cd services/02-tasks; $env:PYTHONPATH=".;..\..\shared"; ..\..\apps\api\.venv\Scripts\uvicorn.exe app.main:app --port 8002`
- **Frontend (`:3000`):** `cd apps/web; npm run start`

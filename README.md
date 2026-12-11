# RAVLaundry — Multi-Mitra On-Demand Laundry Platform

RAVLaundry adalah aplikasi aggregator layanan laundry on-demand multi-mitra (pesan, jemput, cuci, antar, pembayaran, dan pelacakan real-time) yang terdiri dari **Web App (React + Vite)**, **Mobile App Android (Flutter)**, dan **Backend REST API (Express.js + TypeScript + Prisma + PostgreSQL Neon)**.

- **Repository:** https://github.com/AwSn12/Laundry2
- **Production Web & API:** https://laundry2-kappa.vercel.app

---

## 1. Arsitektur & Teknologi

| Komponen | Direktori | Teknologi |
|---|---|---|
| **Backend API** | `ravlaundry_web/server.ts`, `ravlaundry_web/lib/` | Node.js, Express.js, TypeScript, Prisma ORM, JWT, bcryptjs |
| **Database** | `ravlaundry_web/prisma/schema.prisma` | PostgreSQL (Neon) |
| **Frontend Web** | `ravlaundry_web/src/` | React, Vite, TypeScript, Tailwind CSS |
| **Mobile Android** | `flutter_laundry/` | Flutter 3.44.1 (Dart 3.12.1), GoRouter, Provider, Dio, flutter_map (OpenStreetMap) |
| **Deployment** | `ravlaundry_web/vercel.json` | Vercel (Production Web + Serverless API) |
| **Payment Gateway** | `ravlaundry_web/lib/midtrans.ts` | Midtrans Snap (Sandbox) + Verified SHA-512 Webhook |
| **AI Assistant** | `ravlaundry_web/lib/ai.ts`, `ravlaundry_web/lib/faq.ts` | Google Gemini API (backend-only) + Static FAQ Engine |

---

## 2. Peran Pengguna & Hak Akses (RBAC)

Sistem memisahkan 4 peran secara ketat di backend (`ravlaundry_web/lib/rbac.ts`) sambil mempertahankan kompatibilitas role & JWT lama:

1. **Customer (`USER` / `customer`)**
   - Registrasi, login, kelola profil & password, serta CRUD multi-alamat penjemputan (`/api/addresses`).
   - Cari mitra laundry terdekat berbasis GPS + rumus Haversine (`/laundry-terdekat`), lihat detail mitra, layanan, dan rata-rata rating.
   - Buat pesanan lengkap dengan detail pakaian (`jenis_pakaian`, `jumlah_item`, `tingkat_kekotoran`), kode promo, serta kalkulasi ongkir & harga di server.
   - Pembayaran **COD** (`BAYAR DI TEMPAT`) atau **Midtrans Snap Sandbox** (Virtual Account, QRIS, E-Wallet, Kartu Kredit/Debit).
   - Tracking pesanan real-time (timeline + peta OpenStreetMap + bukti foto penjemputan/pengantaran).
   - Batalkan pesanan (selama belum diambil kurir/diproses), **Pesan Ulang** (otomatis mengarahkan ke pembayaran untuk non-COD), tombol **Bayar** untuk pesanan non-COD belum lunas, notifikasi, ulasan 1–5 bintang setelah `selesai diterima`, FAQ (`/faq`), dan Chatbot AI.
2. **Admin Laundry / Merchant (`MERCHANT` / `merchant`)**
   - Panel Web penuh di `/merchant` dan aplikasi Android.
   - Satu-satunya role yang menerima/menolak pesanan baru milik mitranya (`id_mitra`) dan memperbarui tahap produksi (`sedang dicuci` → `sedang dikeringkan` → `sedang disetrika` → `siap dikirim`).
   - **Payment Guard:** sistem memblokir Merchant (`HTTP 400`) jika mencoba menerima/memproses pesanan non-COD yang belum berstatus `lunas`.
   - Kelola layanan & harga (terlindungi dari IDOR lintas mitra), profil usaha + toggle Buka/Tutup (`status_aktif`), keuangan (omzet, komisi, saldo tertahan/tersedia, pengajuan payout manual, export CSV), notifikasi, dan ulasan pelanggan (read-only).
3. **Kurir (`KURIR` / `courier`)**
   - Toggle status ketersediaan **Online/Offline**, lihat tugas pickup/pengantaran, **Claim/Accept** (transaksi atomik anti-rebutan) dan **Reject** tugas.
   - Update lokasi GPS real-time, unggah bukti foto pickup & delivery permanen ke database (`order_proofs`), riwayat perjalanan, keuangan/payout, laporan scoped, dan notifikasi tugas.
4. **Super Admin (`ADMIN` / `super_admin`)**
   - Pengawasan platform global (bukan operasional cuci harian Merchant): statistik global, kelola user/mitra/kurir, verifikasi mitra, Live Map kurir, intervensi pembatalan pesanan, dan pengaturan sistem publik vs internal (`system_settings`).
   - CRUD Promo (diskon nominal/persen/ongkir, minimal transaksi, batas kuota atomik), moderasi ulasan (`is_hidden`), persetujuan/penolakan payout atomik, laporan global + export CSV (anti CSV Formula Injection), audit log terredaksi, dan diagnostik Gemini (`GET /api/admin/ai/diagnose`).

---

## 3. Ringkasan Fitur per Tahap Pengembangan

- **Batch 1 — Fondasi, RBAC & Keamanan:** normalisasi 4 role, penutupan celah IDOR layanan Merchant, perbaikan bug pesanan "ghoib" (`dijemput kurir`), hapus duplikasi route Admin, profil/password, multi-alamat, pemisahan system settings publik/internal, dan audit logs.
- **Batch 2 — Order, Kurir & Bukti Foto:** detail pakaian, cancel & reorder pelanggan, kurir online/offline, atomic claim/reject, penyimpanan permanen bukti foto (`order_proofs`), dan riwayat perjalanan kurir.
- **Batch 3 — Midtrans Sandbox & Keuangan Ledger:** integrasi Midtrans Snap Sandbox, webhook SHA-512 idempoten (`payment_events`), ledger & wallet (`wallets`, `ledger_entries`), escrow saldo tertahan → tersedia, pembagian komisi dari `system_settings`, dan alur payout manual atomik.
- **Batch 4 — Notifikasi, Review, Promo, Laporan CSV & Web Panel Merchant:** notifikasi idempoten untuk 4 role (Web desktop/mobile & Flutter), rating/review + moderasi Super Admin, Promo CRUD + kuota atomik anti race-condition, laporan JSON/CSV dengan sanitasi formula injection, dan Web Panel Merchant `/merchant`.
- **Batch 5 — Gemini AI Chatbot & FAQ:** 14 topik FAQ terstruktur (`/api/faq`, Web `/faq`, Flutter `/faq`), chatbot Google Gemini khusus backend (`/api/ai/chat`) dengan rate limit 10 req/menit, guard prompt-injection, sanitasi output, default `gemini-flash-latest` dengan fallback otomatis 404/503, serta diagnostik Super Admin.
- **Perbaikan Pasca-Batch 5 (`f431f0b`, `26435b0`):**
  - Payment Guard: blokir Merchant (`HTTP 400`) menerima/memproses pesanan non-COD sebelum `lunas`.
  - Perbaikan alur Pesan Ulang non-COD agar otomatis mengarah ke halaman pembayaran Midtrans + tombol **Bayar** di kartu pesanan aktif Flutter.
  - Penggantian seluruh nomor WhatsApp dummy lama ke nomor demo proyek (`081993674463` / `6281993674463`) pada Web, Flutter, dan akun demo Neon.

---

## 4. Konfigurasi Environment (Backend & Vercel)

Salin `ravlaundry_web/.env.example` menjadi `ravlaundry_web/.env` (jangan pernah commit `.env` ke Git) dan atur variabel yang sama di **Vercel Project Settings → Environment Variables**:

```env
# Database PostgreSQL (Neon)
DATABASE_URL="postgresql://<user>:<password>@<host>/<db>?sslmode=require"

# JWT & Server
JWT_SECRET="<random-secret-key>"
PORT=3000

# Midtrans Payment Gateway (Sandbox)
MIDTRANS_IS_PRODUCTION=false
MIDTRANS_SERVER_KEY="<midtrans-sandbox-server-key>"
MIDTRANS_CLIENT_KEY="<midtrans-sandbox-client-key>"
MIDTRANS_SIGNATURE_KEY="<midtrans-signature-key>"
MIDTRANS_NOTIFICATION_URL="https://<your-domain>/api/webhooks/midtrans"

# Google Gemini AI (Backend-only — JANGAN pernah ditaruh di frontend/Flutter)
GEMINI_API_KEY="<google-ai-studio-api-key>"
GEMINI_MODEL="gemini-flash-latest"
```

**Catatan Keamanan:**
- `MIDTRANS_SERVER_KEY`, `MIDTRANS_SIGNATURE_KEY`, `JWT_SECRET`, `DATABASE_URL`, dan `GEMINI_API_KEY` hanya dibaca di backend (`process.env`) dan tidak pernah terekspos ke bundle Web maupun APK Flutter.
- Untuk simulasi pembayaran Midtrans Sandbox di browser, gunakan **Midtrans Payment Simulator** (`https://simulator.sandbox.midtrans.com`).

---

## 5. Menjalankan Web & Backend Secara Lokal

```powershell
cd ravlaundry_web
npm install
npx prisma generate
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production Vite build + Prisma generate
npm run dev      # Menjalankan Express + Vite lokal
```

---

## 6. Konfigurasi & Cara Build APK Android (Flutter)

### Prasyarat Toolchain Terverifikasi
- **Flutter:** `3.44.1` (Dart `3.12.1`)
- **JDK:** **Eclipse Temurin OpenJDK 17 LTS** (`17.0.21`) — wajib JDK 17/21 agar kompatibel dengan **Gradle `8.14`**, **Android Gradle Plugin (AGP) `8.11.1`**, **Kotlin `2.2.20`**, dan target `JavaVersion.VERSION_17` pada `flutter_laundry/android/app/build.gradle.kts`. *(Java 8 dan OpenJDK 25 tidak kompatibel dengan Gradle 8.14).*
- **Android SDK:** Build-Tools `35.0.0`.

### Langkah Build APK Release (Windows)
1. Pastikan JDK 17 terpasang dan terdaftar di Flutter:
   ```powershell
   flutter config --jdk-dir "C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot"
   ```
2. Jika folder profil Windows mengandung spasi (mis. `C:\Users\Nama Anda\...`), gunakan path format **8.3 tanpa spasi** (mis. `C:\Users\ANDREW~1\...`) untuk Flutter SDK dan `PUB_CACHE` agar Dart `hooks_runner` (`enable-native-assets`) tidak terpotong oleh `cmd.exe`:
   ```powershell
   $jdk = "C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot"
   $fl  = "C:\Users\ANDREW~1\.gemini\antigravity-ide\flutter"
   $env:JAVA_HOME = $jdk
   $env:PUB_CACHE = "C:\Users\ANDREW~1\AppData\Local\Pub\Cache"
   $env:PATH = "$jdk\bin;$fl\bin;$env:PATH"

   cd flutter_laundry
   & "$fl\bin\flutter.bat" clean
   & "$fl\bin\flutter.bat" pub get
   & "$fl\bin\flutter.bat" analyze
   & "$fl\bin\flutter.bat" build apk --release
   ```
3. Output APK tersedia di:
   `flutter_laundry/build/app/outputs/flutter-apk/app-release.apk` (~55,9 MB, mengarah ke backend Production `https://laundry2-kappa.vercel.app`).

---

## 7. Automated Testing

Jalankan server backend lokal (`NODE_ENV=production npx tsx server.ts`), lalu jalankan test suite di `ravlaundry_web/`:

```powershell
$env:TEST_BASE_URL="http://127.0.0.1:3000"
node scripts/test-batch1.mjs       # RBAC, auth, profile, multi-address, settings, audit (10/10)
node scripts/test-batch2.mjs       # Detail pakaian, cancel/reorder, claim atomik, bukti foto (8/8)
node scripts/test-batch3.mjs       # Midtrans Snap, webhook idempotency, ledger, payout
node scripts/test-batch4.mjs       # Notifikasi, review/moderasi, promo CRUD & race guard, CSV (33/33)
npx tsx scripts/test-batch5-unit.ts # Unit test Gemini client dengan fetch stub (18/18)
node scripts/test-batch5.mjs       # FAQ, validasi chat, injection guard, rate limit (28/28)
```

---

## 8. Keterbatasan yang Masih Ada

1. **Pengujian UI Android Interaktif (`BLOCKED` pada lingkungan pengembangan lokal):** `flutter analyze` (`No issues found!`) dan build APK Release (`55,9 MB`) sudah berhasil, namun pengujian UI interaktif langsung di emulator/perangkat Android belum dijalankan otomatis karena belum ada AVD/perangkat yang terhubung ke mesin pengembangan. Pengujian dapat dilakukan secara manual dengan meng-install `app-release.apk`.
2. **Pengujian Batch 3 Lokal (`test-batch3.mjs`):** 4 dari 9 kasus uji yang memanggil Midtrans Snap live membutuhkan `MIDTRANS_SERVER_KEY` Sandbox aktif di `.env` lokal. Pada Production Vercel, key Sandbox aktif sudah terkonfigurasi dan tervalidasi melalui Live UAT (BCA VA Sandbox sampai status `LUNAS` + ledger).
3. **Midtrans Sandbox QRIS Simulator:** Simulator QRIS Sandbox milik Midtrans terkadang mengembalikan *Transaction is unsuccessful* untuk QRIS Snap v4 (Acquirer GoPay). Untuk pengujian Sandbox yang stabil hingga `LUNAS`, gunakan metode **Virtual Account (BCA/BNI/BRI)** atau **Kartu Kredit uji Midtrans**.
4. **Chat History AI:** Riwayat percakapan chatbot dikelola sementara pada sesi klien (tidak disimpan di database) untuk menjaga kesederhanaan skema dan mencegah risiko kebocoran data lintas akun.

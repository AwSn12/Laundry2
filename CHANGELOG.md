# Changelog — RAVLaundry

Seluruh perubahan penting pada proyek **RAVLaundry** dicatat berdasarkan riwayat commit aktual pada branch `master`.

---

## [Post-Batch 5 Fixes] — 2026-12-11

### Fixed
- **`26435b0` — Pembaruan Nomor WhatsApp Demo:**
  - Mengganti nomor dummy lama (`081222333444` dan `628123456789`) menjadi nomor demo proyek `081993674463` (`6281993674463`) pada Web (`App.tsx`, `FaqPage.tsx`, `TrackingPage.tsx`), Flutter (`tracking_screen.dart`), serta akun demo `kurir@laundryku.com` dan `admin@laundryku.com` di Neon Database.
- **`f431f0b` — Payment Guard & Perbaikan Alur Pesan Ulang Non-COD:**
  - Backend (`server.ts`) kini memblokir Merchant dengan `HTTP 400` jika mencoba menerima (`menunggu pickup`) atau memproses pesanan non-COD yang status pembayarannya belum `lunas`.
  - Fitur **Pesan Ulang** di Flutter (`user_dashboard_screen.dart`) dan Web (`UserDashboard.tsx`) kini otomatis mengarahkan Customer ke halaman pembayaran Midtrans untuk metode non-COD.
  - Menambahkan tombol **Bayar** pada kartu pesanan aktif di Flutter untuk pesanan non-COD yang belum lunas.

### Environment (Android Release Build — Non-Code)
- Menginstal Eclipse Temurin OpenJDK 17 LTS (`17.0.21`) dan mengonfigurasi `flutter config --jdk-dir` agar kompatibel dengan Gradle `8.14` dan AGP `8.11.1`.
- Menggunakan path Windows 8.3 tanpa spasi (`C:\Users\ANDREW~1\...`) untuk Flutter SDK & `PUB_CACHE` guna mengatasi kegagalan `hooks_runner` pada path berspasi.
- `flutter analyze` lulus (`No issues found!`) dan `app-release.apk` (`55,9 MB`) berhasil dibangun tanpa mengubah source code atau dependency.

---

## [Batch 5 — AI Chatbot, FAQ & Stabilization] — 2026-12-11

### Added
- **`64e0ea0` — Backend FAQ & Google Gemini AI Chatbot:**
  - Endpoint `GET /api/faq` (14 topik resmi, 5 kategori), `GET /api/ai/status`, dan `POST /api/ai/chat` (wajib JWT, rate limit 10 req/menit per user, validasi panjang pesan, guard prompt-injection, pencocokan FAQ sebelum memanggil Gemini, sanitasi output, timeout 15 detik).
  - Unit test `scripts/test-batch5-unit.ts` (18/18) dan API test `scripts/test-batch5.mjs` (28/28).
- **`5df95cf` — Web FAQ & Chat Widget:**
  - Halaman publik `/faq` (`FaqPage.tsx`) dengan pencarian, filter kategori, dan accordion.
  - Floating `ChatWidget.tsx` responsif (tersembunyi di `/order`, `/login`, `/register` agar tidak menutupi tombol checkout).
- **`5bea1a9` — Flutter Chat & FAQ Screens:**
  - Layar `ChatScreen` (`/chat`) dan `FaqScreen` (`/faq`) terhubung ke backend menggunakan JWT tanpa menyimpan API key di aplikasi Android.
- **`86ab12f` — Diagnostik Gemini Aman:**
  - Logging diagnostik terstruktur & tersanitasi di `lib/ai.ts` serta endpoint khusus Super Admin `GET /api/admin/ai/diagnose` (tanpa mengekspos API key).

### Fixed
- **`4ad2807` — Pembaruan Model Default Gemini & Fallback 404:**
  - Mengatasi error upstream `HTTP 404 NOT_FOUND` pada `gemini-2.5-flash` untuk API key baru dengan mengubah default ke `gemini-flash-latest` dan menambahkan fallback otomatis (`gemini-flash-lite-latest`, `gemini-3.5-flash-lite`, `gemini-3-flash-preview`).
- **`24e272c` — Fallback Transient 503 Gemini:**
  - Menambahkan fallback ke model sekunder saat model utama mengalami transient `HTTP 503`.

### Verified
- Web Merchant Responsive UI Testing (`/merchant` 5 tab, Notifikasi, `ChatWidget`, `/faq`) lulus di Desktop (`1366×768`), Tablet (`768×1024`), dan Mobile (`390×844`) melalui Brave Headless CDP dengan `0` JS error dan `0` horizontal overflow.

---

## [Batch 4 — Notifikasi, Review, Promo CRUD, Laporan CSV & Web Panel Merchant] — 2026-12-11

### Added
- **`6d79fca` — Fitur Inti Batch 4:**
  - Sistem Notifikasi idempoten (`lib/notifications.ts`, `event_key` unik) + endpoint `/api/notifications`, lonceng + badge unread di Web & Flutter.
  - Rating & Ulasan (`POST /api/orders/:id/review` khusus setelah `selesai diterima`, 1 ulasan per order), agregasi rating mitra, tampilan read-only di Merchant, dan moderasi Super Admin (`PATCH /api/admin/reviews/:id/moderate`).
  - Promo Management CRUD Super Admin (`/api/admin/promos`) + validasi `min_transaksi` dan `max_penggunaan`.
  - Laporan scoped per role (`GET /api/reports/summary`) dan Export CSV (`GET /api/reports/export`).
  - Web Panel Merchant penuh di `/merchant` (`MerchantDashboard.tsx`) dan integration test `scripts/test-batch4.mjs`.

### Fixed
- **`6cb6312` — Stabilisasi & Security Hardening Batch 4:**
  - Klaim kuota promo atomik dalam `prisma.$transaction` untuk mencegah race condition (`[200, 409]`).
  - Mitigasi **CSV Formula Injection** di `escapeCsvCell`.
  - Validasi parameter tanggal laporan (`400` untuk format invalid / `from > to`), validasi `PUT /api/admin/promos/:id`, filter promo aktif/belum habis di `GET /api/promos`, konsistensi `!isMerchant()`, status `has_review`, notifikasi mobile Web (`App.tsx`), dan pull-to-refresh notifikasi Flutter.

---

## [Batch 3 — Midtrans Sandbox, Ledger Finance & Live UAT] — 2026-12-11

### Added
- **`bd222bf` — Midtrans Snap & Engine Keuangan Ledger:**
  - Integrasi Midtrans Snap Sandbox (`lib/midtrans.ts`), webhook SHA-512 idempoten (`payment_events`), engine keuangan berbasis ledger (`lib/finance.ts`: `wallets`, `ledger_entries`, `payout_requests`), escrow saldo tertahan/tersedia, komisi berbasis `system_settings`, payout manual atomik, dan `scripts/test-batch3.mjs`.

### Fixed (Full System Audit & Live UAT)
- **`c5d5254`:** Perbaikan relasi `kurir` di `/api/tracking/:kode`, perbaikan navigasi Web `OrderPage`/`LoginPage`/mobile nav, dan sinkronisasi Flutter dashboard.
- **`f85db60`:** Menyelesaikan seluruh 14 warning/info Flutter analyzer (`flutter analyze` exit `0`).
- **`a1c06b1`:** Perbaikan rewrite SPA pada `ravlaundry_web/vercel.json` agar rute `/login`, `/dashboard`, `/order`, `/tracking`, `/merchant`, `/faq` tidak `404` saat refresh.
- **`f517b32`:** Menambah timeout Prisma interactive transaction (`maxWait: 10000, timeout: 25000`) untuk latensi lintas-region Vercel ↔ Neon; terverifikasi melalui Live UAT BCA VA Sandbox hingga `LUNAS` dan distribusi komisi akurat.

---

## [Batch 2 — Alur Pesanan, Kurir Atomik & Bukti Foto Permanen] — 2026-12-11

### Added
- **`bc0ab37`:** Detail pakaian (`jenis_pakaian`, `jumlah_item`, `tingkat_kekotoran`), pembatalan & pesan ulang pelanggan, status online/offline kurir, claim/reject tugas atomik, upload bukti foto permanen ke database (`order_proofs`, `/api/orders/:id/proof`, `/api/proofs/:id`), riwayat kurir (`/api/kurir/history`), dan `scripts/test-batch2.mjs` (8/8).

---

## [Batch 1 — Fondasi, RBAC, Keamanan & Bug Kritis] — 2026-12-11

### Added & Fixed
- **`5179759`, `0c1cd69`, `71e9944`:**
  - Perbaikan bug order "ghoib" (`dijemput kurir` di Merchant, filter status Kurir, hapus duplikat route Admin).
  - Normalisasi & pemisahan tegas 4 role (`lib/rbac.ts`), penutupan celah IDOR layanan Merchant, sanitasi password hash, guard status final.
  - Endpoint profil/password (`/api/auth/me|profile|password`), multi-alamat (`/api/addresses`), pemisahan `system_settings` publik/internal, audit logging terredaksi (`lib/audit.ts`), toggle buka/tutup Merchant, chip promo Flutter, dan `scripts/test-batch1.mjs` (10/10).

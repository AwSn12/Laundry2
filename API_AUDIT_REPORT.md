# API Audit Report: RAVLaundry (LAUNDRY_OKEEEEEEEEEE)

## 1. Struktur Folder Final
Saat ini folder final `LAUNDRY_OKEEEEEEEEEE` berisi:
- `flutter_laundry`: Berisi aplikasi mobile/frontend berbasis Flutter.
- `ravlaundry_web`: Berisi backend Node.js (Express) menggunakan Prisma ORM dan MySQL, serta dapat me-serve web admin (React/Vite) di dalamnya.
- `README.md`, `DEMO_GUIDE.md`, `LBS_TEST_GUIDE.md`: Berisi panduan dokumentasi dari tahap sebelumnya.

## 2. Backend dan Frontend Aktif
- **Frontend / Mobile:** `flutter_laundry` (Aplikasi yang paling lengkap fitur GPS/LBS dan Kurir/Admin/User).
- **Backend:** `ravlaundry_web/server.ts` (Express + Node.js) digunakan sebagai backend final karena mencakup semua endpoint yang diminta. Backend Laravel dari proyek sebelumnya tidak dimasukkan ke dalam folder final ini untuk menghindari redudansi.

## 3. Database
- Database menggunakan **MySQL** yang dikelola melalui **Prisma ORM** (`ravlaundry_web/prisma/schema.prisma`).

## 4. File Duplikat
- Tidak ditemukan file atau service backend yang duplikat dalam folder final. Sistem bekerja secara independen: satu frontend (`flutter_laundry`) dan satu backend (`ravlaundry_web`).

## 5. Status Sinkronisasi Endpoint (Telah Disinkronkan)

Semua endpoint yang diminta oleh Flutter kini sudah didukung sepenuhnya oleh Backend `server.ts`. Beberapa endpoint di-alias-kan untuk memastikan backward compatibility.

### AUTH
- `POST /api/auth/register` (Tersedia)
- `POST /api/auth/login` (Tersedia)
- `POST /api/register` (Tersedia - Alias ke `/api/auth/register`)
- `POST /api/login` (Tersedia - Alias ke `/api/auth/login`)

### LAYANAN
- `GET /api/layanan` (Tersedia)

### ORDER
- `GET /api/orders` (Tersedia)
- `POST /api/orders` (Tersedia)
- `GET /api/orders/:id` (Tersedia - Baru ditambahkan)
- `PATCH /api/orders/:id/status` (Tersedia)
- `PUT /api/orders/:id/status` (Tersedia - Alias ke PATCH handler)
- `GET /api/tracking/:kode` (Tersedia)

### KURIR LOKASI (Maps)
- `POST /api/kurir/lokasi` (Tersedia)
- `GET /api/kurir/lokasi/:id_kurir` (Tersedia)
- `GET /api/kurir/lokasi-by-order/:id_order` (Tersedia)

### MITRA LAUNDRY / LBS
- `GET /api/laundry-mitra` (Tersedia)
- `GET /api/laundry-mitra/:id` (Tersedia)

### ADMIN
- `GET /api/admin/stats` (Tersedia)
- `GET /api/admin/stats/revenue` (Tersedia)
- `GET /api/admin/orders` (Tersedia - Alias untuk mengambil data orders sebagai Admin)
- `PATCH /api/admin/orders/:id/status` (Tersedia - Alias ke PATCH handler utama)

## Kesimpulan
Sistem API saat ini **sepenuhnya sinkron** antara Flutter (Mobile) dan Backend (Express/Node.js). Semua expected JSON Response (seperti token, user, role, dan mapping objects format order) telah disesuaikan dengan permintaan parser model dari Flutter.

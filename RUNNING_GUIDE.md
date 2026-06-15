# Panduan Menjalankan RAVLaundry (Final)

Panduan ini berisi cara lengkap untuk menjalankan backend API dan aplikasi mobile Flutter di sistem Anda.

## 1. Menjalankan Backend (Express + Prisma)

Pastikan Anda memiliki Node.js dan MySQL (seperti XAMPP) berjalan.

1. Buka Terminal dan masuk ke folder web/backend:
   ```bash
   cd "D:\Andrews Study\RAVLaundry PROJECT YANG BANYAK BAT\LAUNDRY_OKEEEEEEEEEE\ravlaundry_web"
   ```
2. Install dependensi:
   ```bash
   npm install
   ```
3. Set File `.env`:
   Pastikan ada file `.env` di dalam folder tersebut yang mengarah ke database MySQL Anda, contoh:
   ```env
   DATABASE_URL="mysql://root:@localhost:3306/laundry_db"
   JWT_SECRET="super-secret-laundry-key"
   PORT=3000
   ```
4. Generate Prisma Client (Wajib dijalankan setelah install atau setelah merubah schema):
   ```bash
   npx prisma generate
   ```
5. Jalankan Backend:
   ```bash
   npm run dev
   ```
   *Backend akan berjalan di `http://localhost:3000` atau sesuai `PORT` di env. Endpoint API bisa diakses di `http://localhost:3000/api`.*

### Akun Default Database (Sesuai Seeding)
- **Admin:** admin@laundryku.com / admin123
- **Kurir:** kurir@laundryku.com / kurir123
- **User:** budi@gmail.com / user123

---

## 2. Setting Base URL di Flutter

Agar Flutter bisa menembak API backend dengan benar, atur Base URL.
Buka file `flutter_laundry/lib/core/constants/api_constants.dart` dan uncomment **satu** Base URL yang sesuai dengan perangkat yang Anda gunakan untuk pengujian:

- **Emulator Android:** 
  `const String baseUrl = 'http://10.0.2.2:3000';`
- **Web / Desktop:** 
  `const String baseUrl = 'http://localhost:3000';`
- **HP Fisik / Real Device via WiFi:** 
  `const String baseUrl = 'http://[IP_LAPTOP_ANDA]:3000';`

*(Pastikan hanya ada satu `baseUrl` yang aktif!)*

---

## 3. Menjalankan Flutter

1. Buka Terminal baru dan masuk ke folder Flutter:
   ```bash
   cd "D:\Andrews Study\RAVLaundry PROJECT YANG BANYAK BAT\LAUNDRY_OKEEEEEEEEEE\flutter_laundry"
   ```
2. Install paket dependensi:
   ```bash
   flutter pub get
   ```
3. (Opsional) Analisa kode untuk memastikan tidak ada error:
   ```bash
   flutter analyze
   ```
4. Jalankan aplikasi:
   ```bash
   flutter run
   ```

---

## 4. Panduan Pengetesan Fitur

1. **Test Login:**
   - Gunakan email/password akun default di atas untuk login sebagai Admin, Kurir, dan User untuk memverifikasi role.
2. **Test Order:**
   - Login sebagai User. Buka halaman pembuatan order, pilih layanan, dan buat pesanan.
   - Buka halaman Admin/Kurir untuk memastikan order muncul.
3. **Test GPS Kurir & LBS:**
   - Login sebagai Kurir, terima pesanan dan mulai navigasi.
   - Lokasi kurir harus terkirim secara otomatis.
   - Login kembali sebagai User, pantau di halaman Tracking untuk melihat lokasi kurir.
4. **Test Tracking User:**
   - Di halaman Tracking User, masukkan kode order (8 digit alphanumeric yang di-generate sistem) atau lihat pada halaman Order berjalan.
5. **Admin Update Status:**
   - Buka login Admin, pilih menu Orders/Pesanan, klik order yang ada, dan coba ubah statusnya. Perubahan harus tercermin pada data User.

---

## 5. Troubleshooting / Masalah Umum

- **Database Connection Error (Prisma):** Pastikan MySQL (misalnya XAMPP MySQL) sudah di-start, dan URL pada `.env` sudah sesuai dengan kredensial MySQL.
- **Connection Refused (Flutter):** Ini berarti Flutter gagal menjangkau Backend. Pastikan `baseUrl` di `api_constants.dart` sudah diset sesuai jaringan Anda (Emulator = 10.0.2.2, HP Fisik = IP WiFi Laptop seperti 192.168.1.xxx).
- **Port 3000 In Use:** Ganti nilai `PORT` di dalam `.env` dan juga di `api_constants.dart` dengan port lain yang kosong (misal 8000).

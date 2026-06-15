# RAVLaundry Web

Ini adalah project web React/TypeScript dan Backend API menggunakan Prisma untuk aplikasi RAVLaundry.

## Cara Menjalankan

1. Masuk ke folder web:
   ```bash
   cd ravlaundry_web
   ```

2. Instal dependencies:
   ```bash
   npm install
   ```

3. Setup database (opsional jika sudah berjalan dengan SQLite di backend):
   Pastikan file `.env` sudah sesuai.
   ```bash
   npx prisma generate
   ```

4. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```

## Struktur
- `src/`: Source code React & komponen UI
- `server.ts`: Backend API Server (Express/Vite)
- `prisma/`: Skema dan migrasi database

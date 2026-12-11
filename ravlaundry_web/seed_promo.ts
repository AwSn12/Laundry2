import "dotenv/config";
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const now = new Date();
  const nextYear = new Date(new Date().setFullYear(new Date().getFullYear() + 1));

  // Bersihkan promo lama agar hanya kode promo Indonesia terbaru yang aktif
  await prisma.promo.deleteMany({});

  // 1. Promo CUCIHEMAT10 (Potongan nominal Rp 10.000)
  await prisma.promo.create({
    data: {
      kode_promo: 'CUCIHEMAT10',
      tipe_diskon: 'nominal',
      diskon: 10000,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 2. Promo RUTIN5 (Diskon 5%, maks Rp 20.000)
  await prisma.promo.create({
    data: {
      kode_promo: 'RUTIN5',
      tipe_diskon: 'persen',
      diskon: 5,
      max_diskon: 20000,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 3. Promo BERKAH10 (Diskon 10%, maks Rp 35.000)
  await prisma.promo.create({
    data: {
      kode_promo: 'BERKAH10',
      tipe_diskon: 'persen',
      diskon: 10,
      max_diskon: 35000,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 4. Promo JUMATBERKAH (Diskon 15%, maks Rp 50.000)
  await prisma.promo.create({
    data: {
      kode_promo: 'JUMATBERKAH',
      tipe_diskon: 'persen',
      diskon: 15,
      max_diskon: 50000,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 5. Promo PERTAMA35 (Diskon 35%, khusus pelanggan baru < 7 hari)
  await prisma.promo.create({
    data: {
      kode_promo: 'PERTAMA35',
      tipe_diskon: 'persen',
      diskon: 35,
      khusus_pengguna_baru: true,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 6. Promo KARPET30 (Diskon 30%, maks Rp 120.000, khusus layanan karpet)
  const layananKarpet = await prisma.layanan.findFirst({
    where: { nama_layanan: { contains: 'karpet', mode: 'insensitive' } }
  });

  if (layananKarpet) {
    await prisma.promo.create({
      data: {
        kode_promo: 'KARPET30',
        tipe_diskon: 'persen',
        diskon: 30,
        max_diskon: 120000,
        id_layanan_khusus: layananKarpet.id_layanan,
        tanggal_mulai: now,
        tanggal_berakhir: nextYear,
        status_promo: true,
      },
    });
    console.log('✅ Promo KARPET30 berhasil ditambahkan!');
  } else {
    console.warn('⚠️ Layanan "Karpet" tidak ditemukan di database. Promo KARPET30 dilewati.');
  }

  // 7. Promo Ongkir ONGKIRDEKAT (Potongan ongkir Rp 3.000, jarak <= 2 km)
  await prisma.promo.create({
    data: {
      kode_promo: 'ONGKIRDEKAT',
      tipe_diskon: 'ongkir',
      diskon: 3000,
      kategori_jarak: 'dekat',
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 8. Promo Ongkir ONGKIRHEMAT (Potongan ongkir Rp 5.000, jarak 2 - 5 km)
  await prisma.promo.create({
    data: {
      kode_promo: 'ONGKIRHEMAT',
      tipe_diskon: 'ongkir',
      diskon: 5000,
      kategori_jarak: 'menengah',
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 9. Promo Ongkir BEBASONGKIR (Potongan ongkir Rp 10.000, jarak > 5 km)
  await prisma.promo.create({
    data: {
      kode_promo: 'BEBASONGKIR',
      tipe_diskon: 'ongkir',
      diskon: 10000,
      kategori_jarak: 'jauh',
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  console.log('✅ Semua 9 promo Indonesia berhasil ditambahkan ke database!');
}

main()
  .catch(e => console.error(e))
  .finally(() => prisma.$disconnect());

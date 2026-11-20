import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const now = new Date();
  const nextYear = new Date(new Date().setFullYear(new Date().getFullYear() + 1));

  // 1. Promo RAV10 (Nominal 10k)
  await prisma.promo.upsert({
    where: { kode_promo: 'RAV10' },
    update: {},
    create: {
      kode_promo: 'RAV10',
      tipe_diskon: 'nominal',
      diskon: 10000,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 2. Promo WEEKLY5 (Persen 5%, max 20k)
  await prisma.promo.upsert({
    where: { kode_promo: 'WEEKLY5' },
    update: {},
    create: {
      kode_promo: 'WEEKLY5',
      tipe_diskon: 'persen',
      diskon: 5,
      max_diskon: 20000,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 3. Promo WEEKLY10 (Persen 10%, max 35k)
  await prisma.promo.upsert({
    where: { kode_promo: 'WEEKLY10' },
    update: {},
    create: {
      kode_promo: 'WEEKLY10',
      tipe_diskon: 'persen',
      diskon: 10,
      max_diskon: 35000,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 4. Promo WEEKLY15 (Persen 15%, max 50k)
  await prisma.promo.upsert({
    where: { kode_promo: 'WEEKLY15' },
    update: {},
    create: {
      kode_promo: 'WEEKLY15',
      tipe_diskon: 'persen',
      diskon: 15,
      max_diskon: 50000,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 5. Promo NEWBIE35 (Persen 35%, khusus pengguna baru)
  await prisma.promo.upsert({
    where: { kode_promo: 'NEWBIE35' },
    update: {},
    create: {
      kode_promo: 'NEWBIE35',
      tipe_diskon: 'persen',
      diskon: 35,
      khusus_pengguna_baru: true,
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 6. Promo KARPET30 (Persen 30%, max 120k, khusus layanan karpet)
  // Cari ID layanan yang namanya mengandung kata 'karpet'
  const layananKarpet = await prisma.layanan.findFirst({
    where: { nama_layanan: { contains: 'karpet' } }
  });

  if (layananKarpet) {
    await prisma.promo.upsert({
      where: { kode_promo: 'KARPET30' },
      update: {},
      create: {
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
    console.log('✅ Promo KARPET30 seeded successfully!');
  } else {
    console.warn('⚠️ Layanan "Karpet" tidak ditemukan di database. Promo KARPET30 dilewati.');
  }

  // 7. Promo Ongkir ONGKIR3K (Jarak Dekat <= 2 km)
  await prisma.promo.upsert({
    where: { kode_promo: 'ONGKIR3K' },
    update: {},
    create: {
      kode_promo: 'ONGKIR3K',
      tipe_diskon: 'ongkir',
      diskon: 3000,
      kategori_jarak: 'dekat',
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 8. Promo Ongkir ONGKIR5K (Jarak Menengah 2 - 5 km)
  await prisma.promo.upsert({
    where: { kode_promo: 'ONGKIR5K' },
    update: {},
    create: {
      kode_promo: 'ONGKIR5K',
      tipe_diskon: 'ongkir',
      diskon: 5000,
      kategori_jarak: 'menengah',
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  // 9. Promo Ongkir ONGKIR10K (Jarak Jauh > 5 km)
  await prisma.promo.upsert({
    where: { kode_promo: 'ONGKIR10K' },
    update: {},
    create: {
      kode_promo: 'ONGKIR10K',
      tipe_diskon: 'ongkir',
      diskon: 10000,
      kategori_jarak: 'jauh',
      tanggal_mulai: now,
      tanggal_berakhir: nextYear,
      status_promo: true,
    },
  });

  console.log('✅ Semua promo berhasil ditambahkan ke database!');
}

main()
  .catch(e => console.error(e))
  .finally(() => prisma.$disconnect());

// FAQ statis RAVLaundry. Jawaban HARUS sesuai implementasi aplikasi saat ini.
// Dipakai oleh GET /api/faq, pencocokan cepat chatbot, dan grounding Gemini.

export interface FaqItem {
  id: number;
  category: string;
  question: string;
  answer: string;
  keywords: string[];
}

export const FAQ_CATEGORIES = ["Umum", "Pemesanan", "Pembayaran", "Pengiriman", "Bantuan"] as const;

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 1,
    category: "Umum",
    question: "Apa itu RAVLaundry?",
    answer:
      "RAVLaundry adalah platform laundry on-demand yang menghubungkan pelanggan dengan berbagai mitra laundry. Anda dapat memesan laundry, meminta penjemputan dan pengantaran oleh kurir, membayar, serta melacak pesanan dari aplikasi Android maupun web.",
    keywords: ["apa itu", "ravlaundry", "tentang", "aplikasi", "platform"],
  },
  {
    id: 2,
    category: "Umum",
    question: "Bagaimana cara mendaftar?",
    answer:
      "Buka halaman Daftar, isi nama, email, nomor telepon, username, dan password, lalu kirim. Setelah berhasil, Anda bisa langsung login. Mitra laundry mendaftar melalui pendaftaran Mitra dan akan diverifikasi oleh Super Admin sebelum tampil di daftar laundry.",
    keywords: ["daftar", "register", "registrasi", "akun baru", "sign up", "buat akun"],
  },
  {
    id: 3,
    category: "Pemesanan",
    question: "Bagaimana cara memesan laundry?",
    answer:
      "Login, pilih mitra laundry (misalnya lewat menu Laundry Terdekat), pilih layanan, isi berat cucian, detail pakaian (jenis, jumlah item, tingkat kekotoran), alamat penjemputan, tanggal dan jam jemput, lalu pilih metode pembayaran dan buat pesanan. Total biaya dihitung oleh sistem.",
    keywords: ["pesan", "memesan", "order", "cara order", "booking", "mulai laundry"],
  },
  {
    id: 4,
    category: "Pemesanan",
    question: "Bagaimana memilih mitra laundry?",
    answer:
      "Buka menu Laundry Terdekat untuk melihat mitra terverifikasi yang diurutkan berdasarkan jarak dari lokasi Anda. Buka detail mitra untuk melihat layanan, harga per kg, jam operasional, serta rating dan ulasan pelanggan lain.",
    keywords: ["pilih mitra", "mitra", "laundry terdekat", "terdekat", "rating mitra", "pilih laundry"],
  },
  {
    id: 5,
    category: "Pengiriman",
    question: "Bagaimana proses penjemputan?",
    answer:
      "Setelah pesanan dikonfirmasi mitra, kurir yang tersedia dapat mengambil tugas penjemputan. Kurir menjemput cucian di alamat Anda pada jadwal yang dipilih dan mengunggah foto bukti penjemputan. Ongkos kirim dihitung berdasarkan jarak.",
    keywords: ["penjemputan", "jemput", "pickup", "kurir jemput", "ambil cucian"],
  },
  {
    id: 6,
    category: "Pengiriman",
    question: "Bagaimana cara melacak pesanan?",
    answer:
      "Buka detail pesanan lalu pilih Track Status, atau gunakan halaman Tracking dengan kode pesanan Anda. Anda akan melihat timeline status dan, saat kurir bertugas, posisi kurir pada peta.",
    keywords: ["lacak", "tracking", "track", "lokasi kurir", "kode pesanan", "kode order"],
  },
  {
    id: 7,
    category: "Pemesanan",
    question: "Bagaimana cara mengetahui status laundry?",
    answer:
      "Status pesanan berurutan: menunggu konfirmasi merchant, menunggu pickup, dijemput kurir, diterima laundry, sedang dicuci, sedang dikeringkan, sedang disetrika, siap dikirim, dalam pengantaran, lalu selesai diterima. Pesanan juga bisa berstatus ditolak merchant atau dibatalkan. Anda juga mendapat notifikasi setiap status berubah.",
    keywords: ["status", "tahap", "proses", "sedang dicuci", "notifikasi", "sudah sampai mana"],
  },
  {
    id: 8,
    category: "Pembayaran",
    question: "Bagaimana sistem pembayaran?",
    answer:
      "Tersedia pembayaran digital melalui Midtrans (misalnya Virtual Account, QRIS, e-wallet sesuai metode yang aktif) dan pembayaran di tempat (COD). Pembayaran digital berstatus lunas hanya setelah dikonfirmasi oleh Midtrans ke sistem, bukan dari tombol di aplikasi.",
    keywords: ["bayar", "pembayaran", "midtrans", "qris", "virtual account", "transfer", "cod", "ewallet", "e-wallet"],
  },
  {
    id: 9,
    category: "Pembayaran",
    question: "Bagaimana cara menggunakan promo?",
    answer:
      "Masukkan kode promo saat membuat pesanan atau pilih dari daftar promo aktif. Sistem memeriksa masa berlaku, minimal transaksi, kuota penggunaan, dan syarat lain, lalu menghitung potongan di server. Promo yang kedaluwarsa atau kuotanya habis tidak dapat dipakai.",
    keywords: ["promo", "kode promo", "diskon", "voucher", "potongan", "kupon"],
  },
  {
    id: 10,
    category: "Bantuan",
    question: "Bagaimana jika pesanan ingin dibatalkan?",
    answer:
      "Pelanggan dapat membatalkan pesanan selama masih menunggu konfirmasi merchant atau menunggu pickup dan belum diambil kurir. Jika sudah diproses atau diambil kurir, pembatalan tidak dapat dilakukan sendiri; hubungi admin untuk bantuan.",
    keywords: ["batal", "membatalkan", "cancel", "batalkan pesanan", "refund"],
  },
  {
    id: 11,
    category: "Bantuan",
    question: "Bagaimana jika kurir belum datang?",
    answer:
      "Cek status dan posisi kurir pada halaman Tracking. Jika belum ada kurir yang mengambil tugas atau kurir terlambat, hubungi mitra laundry atau admin RAVLaundry melalui tombol WhatsApp yang tersedia.",
    keywords: ["kurir belum datang", "kurir lama", "kurir telat", "kurir terlambat", "belum dijemput"],
  },
  {
    id: 12,
    category: "Bantuan",
    question: "Bagaimana cara memberikan rating?",
    answer:
      "Setelah pesanan berstatus selesai diterima, tombol Beri Ulasan muncul pada pesanan tersebut. Pilih 1 sampai 5 bintang dan tulis komentar (opsional). Setiap pesanan hanya dapat diulas satu kali.",
    keywords: ["rating", "ulasan", "review", "bintang", "beri nilai"],
  },
  {
    id: 13,
    category: "Bantuan",
    question: "Bagaimana cara menghubungi admin?",
    answer:
      "Gunakan tautan Hubungi Admin (WhatsApp) pada footer web atau tombol WhatsApp di halaman Tracking. Anda juga dapat bertanya melalui chatbot untuk informasi umum penggunaan aplikasi.",
    keywords: ["hubungi admin", "admin", "kontak", "customer service", "cs", "whatsapp", "wa"],
  },
  {
    id: 14,
    category: "Bantuan",
    question: "Bagaimana jika terjadi masalah pada pesanan?",
    answer:
      "Catat kode pesanan Anda lalu hubungi admin melalui WhatsApp dengan menyertakan kode tersebut. Super Admin dapat memantau seluruh pesanan dan melakukan intervensi, termasuk pembatalan jika diperlukan.",
    keywords: ["masalah", "komplain", "rusak", "hilang", "keluhan", "bermasalah", "salah"],
  },
];

const STOPWORDS = new Set([
  "apa", "yang", "dan", "di", "ke", "dari", "untuk", "cara", "bagaimana", "gimana", "saya", "aku", "kamu",
  "bisa", "apakah", "itu", "ini", "dengan", "atau", "jika", "kalau", "ada", "tidak", "nggak", "dong", "ya",
]);

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/** Pencocokan sederhana berbasis keyword. Mengembalikan FAQ terbaik bila skor cukup tinggi. */
export function matchFaq(message: string): { item: FaqItem; score: number } | null {
  const text = message.toLowerCase();
  const tokens = new Set(tokenize(message));
  let best: { item: FaqItem; score: number } | null = null;

  for (const item of FAQ_ITEMS) {
    let score = 0;
    for (const kw of item.keywords) {
      if (text.includes(kw)) score += kw.includes(" ") ? 3 : 2;
    }
    for (const t of tokenize(item.question)) {
      if (tokens.has(t)) score += 1;
    }
    if (!best || score > best.score) best = { item, score };
  }
  return best && best.score >= 3 ? best : null;
}

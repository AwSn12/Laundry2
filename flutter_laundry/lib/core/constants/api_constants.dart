// --- PILIH SALAH SATU BASE URL BERIKUT ---
// 1. Untuk Emulator Android
// const String baseUrl = 'http://10.0.2.2:3000';

// 2. Untuk Web atau Desktop
// const String baseUrl = 'http://localhost:3000';

// 3. Untuk HP Fisik / Real Device (Satu jaringan WiFi, ganti dengan IP Laptop/Komputer Anda)
const String baseUrl = 'http://192.168.100.4:3000'; 
// ------------------------------------------

class ApiEndpoints {
  // AUTH
  static const String register = '/api/auth/register';
  static const String login = '/api/auth/login';

  // LAYANAN
  static const String layanan = '/api/layanan';

  // ORDERS
  static const String orders = '/api/orders';
  static String orderStatus(int id) => '/api/orders/$id/status';

  // TRACKING
  static String tracking(String kode) => '/api/tracking/$kode';

  // KURIR LOKASI (Maps)
  static const String kurirLokasi = '/api/kurir/lokasi';
  static String kurirLokasiById(int idKurir) => '/api/kurir/lokasi/$idKurir';
  static String kurirLokasiByOrder(int idOrder) => '/api/kurir/lokasi-by-order/$idOrder';

  // LBS — MITRA LAUNDRY (Location Based Service)
  static const String mitraLaundry = '/api/laundry-mitra';
  static String mitraLaundryById(int id) => '/api/laundry-mitra/$id';

  // STATISTIK ADMIN
  static const String adminRevenueStats = '/api/admin/stats/revenue';
}

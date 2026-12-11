// --- BASE URL ---
// 1. (LOKAL) Untuk HP Fisik pakai WiFi yang sama dengan laptop:
// const String baseUrl = 'http://10.122.54.146:3000'; 

// 2. (ONLINE / VERCEL) Aktif - backend online 24 jam tanpa perlu laptop nyala:
const String baseUrl = 'https://laundry2-kappa.vercel.app'; 
// ------------------------------------------

class ApiEndpoints {
  // AUTH
  static const String register = '/api/auth/register';
  static const String login = '/api/auth/login';

  // LAYANAN
  static const String layanan = '/api/layanan';

  // ORDERS & PAYMENTS (Midtrans Snap + Finance)
  static const String orders = '/api/orders';
  static String orderStatus(int id) => '/api/orders/$id/status';
  static String orderPayment(int id) => '/api/orders/$id/payment';
  static String orderMidtransSnap(int id) => '/api/orders/$id/midtrans/snap';
  static String orderPaymentStatus(int id, {bool sync = true}) =>
      '/api/orders/$id/payment/status?sync=$sync';
  static const String paymentsHistory = '/api/payments/history';
  static const String merchantFinance = '/api/merchant/finance';
  static const String kurirFinance = '/api/kurir/finance';
  static const String payouts = '/api/payouts';
  static String orderReorder(int id) => '/api/orders/$id/reorder';
  static String orderProof(int id) => '/api/orders/$id/proof';

  // PROMO
  static const String promos = '/api/promos';
  static String checkPromo(String kode, double subtotal, double jarak, int idLayanan) => 
    '/api/promo/check?kode=$kode&subtotal=$subtotal&jarak=$jarak&id_layanan=$idLayanan';

  // TRACKING
  static String tracking(String kode) => '/api/tracking/$kode';

  // KURIR LOKASI & TUGAS (Batch 2)
  static const String kurirLokasi = '/api/kurir/lokasi';
  static String kurirLokasiById(int idKurir) => '/api/kurir/lokasi/$idKurir';
  static String kurirLokasiByOrder(int idOrder) => '/api/kurir/lokasi-by-order/$idOrder';
  static const String kurirAvailability = '/api/kurir/availability';
  static String kurirOrderClaim(int id) => '/api/kurir/orders/$id/claim';
  static String kurirOrderReject(int id) => '/api/kurir/orders/$id/reject';
  static const String kurirHistory = '/api/kurir/history';

  // LBS — MITRA LAUNDRY (Location Based Service)
  static const String mitraLaundry = '/api/laundry-mitra';
  static String mitraLaundryById(int id) => '/api/laundry-mitra/$id';

  // STATISTIK ADMIN & MANAJEMEN
  static const String adminRevenueStats = '/api/admin/stats';
  static const String adminLiveMap = '/api/admin/live-map';
  static const String adminUsers = '/api/admin/users';
  static String adminUserStatus(int id) => '/api/admin/users/$id/status';
  static const String adminKurirs = '/api/admin/kurirs';
  static String adminKurirStatus(int id) => '/api/admin/kurirs/$id/status';
  static const String adminMerchants = '/api/admin/merchants';
  static String adminMerchantStatus(int id) => '/api/admin/merchants/$id/status';
  static String adminMerchantVerify(int id) => '/api/admin/merchants/$id/verify';
  static const String adminOrders = '/api/admin/orders';

  // MERCHANT
  static const String merchantRegister = '/api/merchant/register';
  static const String merchantLayanan = '/api/merchant/layanan';
  static String merchantLayananById(int id) => '/api/merchant/layanan/$id';
  static const String merchantProfile = '/api/merchant/profile';
  static const String merchantStats = '/api/merchant/stats';
  static const String merchantOrders = '/api/merchant/orders';
  static String merchantOrderStatus(int id) => '/api/merchant/orders/$id/status';

  // BATCH 4: NOTIFICATIONS & REVIEWS
  static const String notifications = '/api/notifications';
  static String notificationRead(int id) => '/api/notifications/$id/read';
  static const String notificationsReadAll = '/api/notifications/read-all';
  static String orderReview(int id) => '/api/orders/$id/review';

  // BATCH 5: FAQ & AI CHATBOT (Gemini hanya via backend)
  static const String faq = '/api/faq';
  static const String aiChat = '/api/ai/chat';
}

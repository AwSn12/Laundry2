import 'package:dio/dio.dart';
import '../models/user_model.dart';
import '../models/order_model.dart';
import '../models/layanan_model.dart';
import '../models/lokasi_model.dart';
import '../models/mitra_laundry_model.dart';
import '../../core/constants/api_constants.dart';
import '../../core/utils/storage_service.dart';

class ApiService {
  static final Dio _dio = Dio(BaseOptions(
    baseUrl: baseUrl,
    connectTimeout: const Duration(seconds: 10),
    receiveTimeout: const Duration(seconds: 10),
    headers: {'Content-Type': 'application/json'},
  ));

  // Attach token ke header
  static Future<Options> _authOptions() async {
    final token = await StorageService.getToken();
    return Options(headers: {'Authorization': 'Bearer $token'});
  }

  // ─── AUTH ────────────────────────────────────────────────────────────────

  static Future<Map<String, dynamic>> register({
    required String nama,
    required String email,
    required String noTelp,
    required String alamat,
    required String username,
    required String password,
  }) async {
    final response = await _dio.post(ApiEndpoints.register, data: {
      'nama': nama,
      'email': email,
      'no_telp': noTelp,
      'alamat': alamat,
      'username': username,
      'password': password,
    });
    return response.data as Map<String, dynamic>;
  }

  static Future<({String token, UserModel user})> login({
    required String identifier,
    required String password,
  }) async {
    final response = await _dio.post(ApiEndpoints.login, data: {
      'identifier': identifier,
      'password': password,
    });
    final data = response.data as Map<String, dynamic>;
    final token = data['token'] as String;
    final user = UserModel.fromJson(data['user'] as Map<String, dynamic>);

    await StorageService.saveToken(token);
    await StorageService.saveUser(user.toJson());

    return (token: token, user: user);
  }

  // ─── LAYANAN ─────────────────────────────────────────────────────────────

  static Future<List<LayananModel>> getLayanan({int? idMitra}) async {
    final response = await _dio.get(
      ApiEndpoints.layanan,
      queryParameters: idMitra != null ? {'id_mitra': idMitra} : null,
    );
    final list = response.data as List;
    return list.map((e) => LayananModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  // ─── ORDERS ──────────────────────────────────────────────────────────────

  static Future<List<OrderModel>> getOrders() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.orders, options: opts);
    final list = response.data as List;
    return list.map((e) => OrderModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  static Future<OrderModel> createOrder({
    required int idLayanan,
    int? idMitra,
    required double beratKg,
    String? jenisPakaian,
    int? jumlahItem,
    String? tingkatKekotoran,
    required String alamatPickup,
    required String alamatDelivery,
    required String tanggalPickup,
    required String jamPickup,
    double? pickupLatitude,
    double? pickupLongitude,
    double? deliveryLatitude,
    double? deliveryLongitude,
    String? catatan,
    String metodePembayaran = 'BAYAR DI TEMPAT',
    String? kodePromo,
  }) async {
    final opts = await _authOptions();
    final response = await _dio.post(ApiEndpoints.orders, options: opts, data: {
      'id_layanan': idLayanan,
      'id_mitra': idMitra,
      'berat_kg': beratKg,
      'jenis_pakaian': ?jenisPakaian,
      'jumlah_item': ?jumlahItem,
      'tingkat_kekotoran': ?tingkatKekotoran,
      'alamat_pickup': alamatPickup,
      'alamat_delivery': alamatDelivery,
      'tanggal_pickup': tanggalPickup,
      'jam_pickup': jamPickup,
      'pickup_latitude': pickupLatitude,
      'pickup_longitude': pickupLongitude,
      'delivery_latitude': deliveryLatitude,
      'delivery_longitude': deliveryLongitude,
      'catatan': catatan,
      'metode_pembayaran': metodePembayaran,
      'kode_promo': kodePromo,
    });
    return OrderModel.fromJson(response.data as Map<String, dynamic>);
  }

  static Future<Map<String, dynamic>> createMidtransSnap(int orderId, {bool forceNew = false}) async {
    final opts = await _authOptions();
    final response = await _dio.post(
      ApiEndpoints.orderMidtransSnap(orderId),
      options: opts,
      data: {'force_new': forceNew},
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  static Future<Map<String, dynamic>> getOrderPaymentStatus(int orderId, {bool sync = true}) async {
    final opts = await _authOptions();
    final response = await _dio.get(
      ApiEndpoints.orderPaymentStatus(orderId, sync: sync),
      options: opts,
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  static Future<Map<String, dynamic>> getMerchantFinance() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.merchantFinance, options: opts);
    return Map<String, dynamic>.from(response.data as Map);
  }

  static Future<Map<String, dynamic>> getKurirFinance() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.kurirFinance, options: opts);
    return Map<String, dynamic>.from(response.data as Map);
  }

  static Future<Map<String, dynamic>> requestPayout({
    required double jumlah,
    required String bankName,
    required String accountNumber,
    required String accountHolder,
  }) async {
    final opts = await _authOptions();
    final response = await _dio.post(
      ApiEndpoints.payouts,
      options: opts,
      data: {
        'jumlah': jumlah,
        'bank_name': bankName,
        'account_number': accountNumber,
        'account_holder': accountHolder,
      },
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  static Future<OrderModel> reorderOrder(int orderId) async {
    final opts = await _authOptions();
    final response = await _dio.post(ApiEndpoints.orderReorder(orderId), options: opts);
    return OrderModel.fromJson(response.data as Map<String, dynamic>);
  }

  static Future<Map<String, dynamic>> uploadOrderProof({
    required int orderId,
    required String tipe,
    required String imageBase64,
    String mimeType = 'image/jpeg',
  }) async {
    final opts = await _authOptions();
    final response = await _dio.post(
      ApiEndpoints.orderProof(orderId),
      options: opts,
      data: {
        'tipe': tipe,
        'image_base64': imageBase64,
        'mime_type': mimeType,
      },
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  static Future<bool> getKurirAvailability() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.kurirAvailability, options: opts);
    return (response.data as Map<String, dynamic>)['courier_online'] as bool? ?? true;
  }

  static Future<bool> setKurirAvailability(bool online) async {
    final opts = await _authOptions();
    final response = await _dio.patch(
      ApiEndpoints.kurirAvailability,
      options: opts,
      data: {'courier_online': online},
    );
    return (response.data as Map<String, dynamic>)['courier_online'] as bool? ?? online;
  }

  static Future<OrderModel> claimKurirOrder(int orderId) async {
    final opts = await _authOptions();
    final response = await _dio.post(ApiEndpoints.kurirOrderClaim(orderId), options: opts);
    return OrderModel.fromJson(response.data as Map<String, dynamic>);
  }

  static Future<void> rejectKurirOrder(int orderId, {String? alasan}) async {
    final opts = await _authOptions();
    await _dio.post(
      ApiEndpoints.kurirOrderReject(orderId),
      options: opts,
      data: {'alasan': ?alasan},
    );
  }

  static Future<Map<String, dynamic>> getKurirHistory() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.kurirHistory, options: opts);
    return Map<String, dynamic>.from(response.data as Map);
  }

  static Future<OrderModel> updateOrderStatus({
    required int orderId,
    required String statusOrder,
    String? keterangan,
  }) async {
    final opts = await _authOptions();
    final response = await _dio.patch(
      ApiEndpoints.orderStatus(orderId),
      options: opts,
      data: {'status_order': statusOrder, 'keterangan': keterangan},
    );
    return OrderModel.fromJson(response.data as Map<String, dynamic>);
  }

  static Future<OrderModel> updateOrderPayment({
    required int orderId,
    String? metodePembayaran,
    String? statusPembayaran,
    String? buktiTransfer,
  }) async {
    final opts = await _authOptions();
    final response = await _dio.patch(
      ApiEndpoints.orderPayment(orderId),
      options: opts,
      data: {
        'metode_pembayaran': ?metodePembayaran,
        'status_pembayaran': ?statusPembayaran,
        'bukti_transfer': ?buktiTransfer,
      },
    );
    return OrderModel.fromJson(response.data as Map<String, dynamic>);
  }

  // ─── PROMO ───────────────────────────────────────────────────────────────
  static Future<List<Map<String, dynamic>>> getPromos() async {
    final response = await _dio.get(ApiEndpoints.promos);
    final list = response.data as List;
    return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  static Future<Map<String, dynamic>> checkPromo(String kode, double subtotal, double jarak, int idLayanan) async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.checkPromo(kode, subtotal, jarak, idLayanan), options: opts);
    return response.data as Map<String, dynamic>;
  }

  // ─── TRACKING ────────────────────────────────────────────────────────────

  static Future<OrderModel> getTracking(String kodeOrder) async {
    final response = await _dio.get(ApiEndpoints.tracking(kodeOrder));
    return OrderModel.fromJson(response.data as Map<String, dynamic>);
  }

  // ─── KURIR LOKASI (Maps) ─────────────────────────────────────────────────

  /// Kurir mengirim lokasi terbaru ke backend (lat/lng)
  static Future<void> updateKurirLokasi({
    required double latitude,
    required double longitude,
    int? idOrder,
  }) async {
    final opts = await _authOptions();
    await _dio.post(
      ApiEndpoints.kurirLokasi,
      options: opts,
      data: {
        'latitude': latitude,
        'longitude': longitude,
        'id_order': idOrder,
      },
    );
  }

  /// User membaca lokasi kurir berdasarkan id_order (untuk polling di tracking screen)
  static Future<LokasiModel?> getKurirLokasiByOrder(int idOrder) async {
    try {
      final response = await _dio.get(ApiEndpoints.kurirLokasiByOrder(idOrder));
      return LokasiModel.fromJson(response.data as Map<String, dynamic>);
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) return null;
      rethrow;
    }
  }

  /// Ambil lokasi kurir langsung by id_kurir
  static Future<LokasiModel?> getKurirLokasiById(int idKurir) async {
    try {
      final response = await _dio.get(ApiEndpoints.kurirLokasiById(idKurir));
      return LokasiModel.fromJson(response.data as Map<String, dynamic>);
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) return null;
      rethrow;
    }
  }

  // ─── LBS — MITRA LAUNDRY ─────────────────────────────────────────────────

  /// Ambil semua data mitra laundry dari backend
  static Future<List<MitraLaundryModel>> getMitraLaundry() async {
    final response = await _dio.get(ApiEndpoints.mitraLaundry);
    final list = response.data as List;
    return list
        .map((e) => MitraLaundryModel.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  // ─── ADMIN STATS & MANAJEMEN ─────────────────────────────────────────────

  static Future<Map<String, dynamic>> getAdminStats() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.adminRevenueStats, options: opts);
    return response.data as Map<String, dynamic>;
  }

  static Future<Map<String, dynamic>> getAdminLiveMap() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.adminLiveMap, options: opts);
    return response.data as Map<String, dynamic>;
  }

  static Future<List<dynamic>> getAdminUsers() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.adminUsers, options: opts);
    return response.data as List<dynamic>;
  }

  static Future<void> updateAdminUserStatus(int id, bool statusAktif) async {
    final opts = await _authOptions();
    await _dio.patch(ApiEndpoints.adminUserStatus(id), options: opts, data: {'status_aktif': statusAktif});
  }

  static Future<List<dynamic>> getAdminKurirs() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.adminKurirs, options: opts);
    return response.data as List<dynamic>;
  }

  static Future<void> updateAdminKurirStatus(int id, bool statusAktif) async {
    final opts = await _authOptions();
    await _dio.patch(ApiEndpoints.adminKurirStatus(id), options: opts, data: {'status_aktif': statusAktif});
  }

  static Future<List<dynamic>> getAdminMerchants() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.adminMerchants, options: opts);
    return response.data as List<dynamic>;
  }

  static Future<void> updateAdminMerchantStatus(int id, bool statusAktif) async {
    final opts = await _authOptions();
    await _dio.patch(ApiEndpoints.adminMerchantStatus(id), options: opts, data: {'status_aktif': statusAktif});
  }

  static Future<void> verifyAdminMerchant(int id, bool statusVerifikasi) async {
    final opts = await _authOptions();
    await _dio.patch(ApiEndpoints.adminMerchantVerify(id), options: opts, data: {'status_verifikasi': statusVerifikasi});
  }

  static Future<List<OrderModel>> getAdminOrders() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.adminOrders, options: opts);
    final list = response.data as List;
    return list.map((e) => OrderModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  // ─── MERCHANT ────────────────────────────────────────────────────────────

  static Future<Map<String, dynamic>> registerMerchant({
    required String nama,
    required String email,
    required String noTelp,
    required String alamat,
    required String username,
    required String password,
    required String namaLaundry,
    required double latitude,
    required double longitude,
  }) async {
    final response = await _dio.post(ApiEndpoints.merchantRegister, data: {
      'nama': nama,
      'email': email,
      'no_telp': noTelp,
      'alamat': alamat,
      'username': username,
      'password': password,
      'nama_laundry': namaLaundry,
      'latitude': latitude,
      'longitude': longitude,
    });
    return response.data as Map<String, dynamic>;
  }

  static Future<List<LayananModel>> getMerchantLayanan() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.merchantLayanan, options: opts);
    final list = response.data as List;
    return list.map((e) => LayananModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  static Future<void> createMerchantLayanan(Map<String, dynamic> data) async {
    final opts = await _authOptions();
    await _dio.post(ApiEndpoints.merchantLayanan, options: opts, data: data);
  }

  static Future<void> updateMerchantLayanan(int id, Map<String, dynamic> data) async {
    final opts = await _authOptions();
    await _dio.put(ApiEndpoints.merchantLayananById(id), options: opts, data: data);
  }

  static Future<void> deleteMerchantLayanan(int id) async {
    final opts = await _authOptions();
    await _dio.delete(ApiEndpoints.merchantLayananById(id), options: opts);
  }

  static Future<void> updateMerchantProfile(Map<String, dynamic> data) async {
    final opts = await _authOptions();
    await _dio.put(ApiEndpoints.merchantProfile, options: opts, data: data);
  }

  static Future<Map<String, dynamic>> getMerchantStats() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.merchantStats, options: opts);
    return response.data as Map<String, dynamic>;
  }

  static Future<List<OrderModel>> getMerchantOrders() async {
    final opts = await _authOptions();
    final response = await _dio.get(ApiEndpoints.merchantOrders, options: opts);
    final list = response.data as List;
    return list.map((e) => OrderModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  static Future<void> updateMerchantOrderStatus(int id, String status, {String? keterangan}) async {
    final opts = await _authOptions();
    await _dio.patch(ApiEndpoints.merchantOrderStatus(id), options: opts, data: {
      'status': status,
      'keterangan': keterangan,
    });
  }

  // BATCH 4: NOTIFICATIONS & REVIEWS
  static Future<Map<String, dynamic>> getNotifications({int limit = 30}) async {
    final opts = await _authOptions();
    final response = await _dio.get('${ApiEndpoints.notifications}?limit=$limit', options: opts);
    return Map<String, dynamic>.from(response.data as Map);
  }

  static Future<void> markNotificationRead(int id) async {
    final opts = await _authOptions();
    await _dio.patch(ApiEndpoints.notificationRead(id), options: opts);
  }

  static Future<void> markAllNotificationsRead() async {
    final opts = await _authOptions();
    await _dio.patch(ApiEndpoints.notificationsReadAll, options: opts);
  }

  static Future<void> submitOrderReview(int orderId, int rating, {String? komentar}) async {
    final opts = await _authOptions();
    await _dio.post(ApiEndpoints.orderReview(orderId), options: opts, data: {
      'rating': rating,
      'komentar': komentar,
    });
  }

  // BATCH 5: FAQ & AI CHATBOT
  static Future<Map<String, dynamic>> getFaq() async {
    final response = await _dio.get(ApiEndpoints.faq);
    return Map<String, dynamic>.from(response.data as Map);
  }

  /// Mengembalikan {reply, source}. Melempar [DioException]; gunakan [errorMessage] untuk pesan ramah.
  static Future<Map<String, dynamic>> aiChat(String message, List<Map<String, String>> history) async {
    final opts = await _authOptions();
    opts.receiveTimeout = const Duration(seconds: 25);
    final response = await _dio.post(
      ApiEndpoints.aiChat,
      options: opts,
      data: {'message': message, 'history': history},
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  static String errorMessage(Object e) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map && data['error'] is String) return data['error'] as String;
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.connectionError) {
        return 'Tidak dapat terhubung ke server. Periksa koneksi Anda.';
      }
    }
    return 'Terjadi kesalahan. Silakan coba lagi.';
  }
}

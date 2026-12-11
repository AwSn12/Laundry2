import 'package:flutter/foundation.dart';
import '../data/models/order_model.dart';
import '../data/models/layanan_model.dart';
import '../data/services/api_service.dart';

class OrderProvider extends ChangeNotifier {
  List<OrderModel> _orders = [];
  List<LayananModel> _layanan = [];
  bool _isLoading = false;
  bool _isLoadingLayanan = false;
  String? _error;
  OrderModel? _trackingResult;

  List<OrderModel> get orders => _orders;
  List<LayananModel> get layanan => _layanan;
  bool get isLoading => _isLoading;
  bool get isLoadingLayanan => _isLoadingLayanan;
  String? get error => _error;
  OrderModel? get trackingResult => _trackingResult;

  Future<void> fetchLayanan({int? idMitra}) async {
    _isLoadingLayanan = true;
    notifyListeners();
    try {
      _layanan = await ApiService.getLayanan(idMitra: idMitra);
      notifyListeners();
    } catch (e) {
      _error = e.toString();
      notifyListeners();
    } finally {
      _isLoadingLayanan = false;
      notifyListeners();
    }
  }

  Future<void> fetchOrders() async {
    _isLoading = true;
    notifyListeners();
    try {
      _orders = await ApiService.getOrders();
      _error = null;
    } catch (e) {
      _error = e.toString();
    }
    _isLoading = false;
    notifyListeners();
  }

  Future<String?> createOrder({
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
    _isLoading = true;
    _error = null;
    notifyListeners();
    try {
      final order = await ApiService.createOrder(
        idLayanan: idLayanan,
        idMitra: idMitra,
        beratKg: beratKg,
        jenisPakaian: jenisPakaian,
        jumlahItem: jumlahItem,
        tingkatKekotoran: tingkatKekotoran,
        alamatPickup: alamatPickup,
        alamatDelivery: alamatDelivery,
        tanggalPickup: tanggalPickup,
        jamPickup: jamPickup,
        pickupLatitude: pickupLatitude,
        pickupLongitude: pickupLongitude,
        deliveryLatitude: deliveryLatitude,
        deliveryLongitude: deliveryLongitude,
        catatan: catatan,
        metodePembayaran: metodePembayaran,
        kodePromo: kodePromo,
      );
      _orders.insert(0, order);
      _isLoading = false;
      notifyListeners();
      return order.kodeOrder;
    } catch (e) {
      _error = e.toString();
      _isLoading = false;
      notifyListeners();
      return null;
    }
  }

  Future<void> fetchTracking(String kode) async {
    _isLoading = true;
    _trackingResult = null;
    _error = null;
    notifyListeners();
    try {
      _trackingResult = await ApiService.getTracking(kode);
    } catch (e) {
      _error = 'Order tidak ditemukan';
    }
    _isLoading = false;
    notifyListeners();
  }

  Future<bool> updateStatus(int orderId, String status, {String? keterangan}) async {
    try {
      await ApiService.updateOrderStatus(
        orderId: orderId,
        statusOrder: status,
        keterangan: keterangan,
      );
      await fetchOrders();
      return true;
    } catch (e) {
      _error = e.toString();
      notifyListeners();
      return false;
    }
  }
}

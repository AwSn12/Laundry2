import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../data/models/user_model.dart';
import '../data/services/api_service.dart';
import '../core/utils/storage_service.dart';

enum AuthStatus { initial, loading, authenticated, unauthenticated, error }

class AuthProvider extends ChangeNotifier {
  AuthStatus _status = AuthStatus.initial;
  UserModel? _user;
  String? _error;

  AuthStatus get status => _status;
  UserModel? get user => _user;
  String? get error => _error;
  bool get isAuthenticated => _status == AuthStatus.authenticated;

  Future<void> checkAuth() async {
    final userData = await StorageService.getUser();
    final token = await StorageService.getToken();
    if (token != null && userData != null) {
      _user = UserModel.fromJson(userData);
      _status = AuthStatus.authenticated;
    } else {
      _status = AuthStatus.unauthenticated;
    }
    notifyListeners();
  }

  Future<bool> login(String identifier, String password) async {
    _status = AuthStatus.loading;
    _error = null;
    notifyListeners();
    try {
      final result = await ApiService.login(identifier: identifier, password: password);
      _user = result.user;
      _status = AuthStatus.authenticated;
      notifyListeners();
      return true;
    } catch (e) {
      _status = AuthStatus.error;
      _error = _parseError(e);
      notifyListeners();
      return false;
    }
  }

  Future<bool> register({
    required String nama,
    required String email,
    required String noTelp,
    required String alamat,
    required String username,
    required String password,
  }) async {
    _status = AuthStatus.loading;
    _error = null;
    notifyListeners();
    try {
      await ApiService.register(
        nama: nama, email: email, noTelp: noTelp,
        alamat: alamat, username: username, password: password,
      );
      _status = AuthStatus.unauthenticated;
      notifyListeners();
      return true;
    } catch (e) {
      _status = AuthStatus.error;
      _error = _parseError(e);
      notifyListeners();
      return false;
    }
  }

  Future<bool> registerMerchant({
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
    _status = AuthStatus.loading;
    _error = null;
    notifyListeners();
    try {
      await ApiService.registerMerchant(
        nama: nama, email: email, noTelp: noTelp,
        alamat: alamat, username: username, password: password,
        namaLaundry: namaLaundry, latitude: latitude, longitude: longitude,
      );
      _status = AuthStatus.unauthenticated;
      notifyListeners();
      return true;
    } catch (e) {
      _status = AuthStatus.error;
      _error = _parseError(e);
      notifyListeners();
      return false;
    }
  }

  Future<void> logout() async {
    await StorageService.clearAll();
    _user = null;
    _status = AuthStatus.unauthenticated;
    notifyListeners();
  }

  String _parseError(dynamic e) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map && data['error'] is String && (data['error'] as String).trim().isNotEmpty) {
        return (data['error'] as String).trim();
      }
      if (data is Map && data['message'] is String && (data['message'] as String).trim().isNotEmpty) {
        return (data['message'] as String).trim();
      }
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.sendTimeout) {
        return 'Koneksi ke server timeout. Periksa internet Anda dan coba lagi.';
      }
      if (e.type == DioExceptionType.connectionError) {
        return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
      }
      final code = e.response?.statusCode;
      if (code == 400) return 'Data tidak valid atau sudah terdaftar.';
      if (code == 401) return 'Email/username atau password salah.';
      if (code == 403) return 'Akses ditolak.';
      if (code != null && code >= 500) return 'Server sedang sibuk. Coba lagi beberapa saat.';
    }
    if (e is Exception) return e.toString().replaceAll('Exception: ', '');
    return 'Terjadi kesalahan. Coba lagi.';
  }
}

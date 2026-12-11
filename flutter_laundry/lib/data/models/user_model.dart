import 'mitra_laundry_model.dart';

class UserModel {
  final int id;
  final String nama;
  final String email;
  final String noTelp;
  final String alamat;
  final String username;
  final String role;
  final String? roleKey;
  final bool statusAktif;
  final MitraLaundryModel? mitra;

  UserModel({
    required this.id,
    required this.nama,
    required this.email,
    required this.noTelp,
    required this.alamat,
    required this.username,
    required this.role,
    this.roleKey,
    this.statusAktif = true,
    this.mitra,
  });

  factory UserModel.fromJson(Map<String, dynamic> json) {
    return UserModel(
      id: json['id'] as int,
      nama: json['nama'] as String,
      email: json['email'] as String,
      noTelp: (json['noTelp'] ?? json['no_telp'] ?? '') as String,
      alamat: (json['alamat'] ?? '') as String,
      username: json['username'] as String,
      role: json['role'] as String,
      roleKey: json['role_key'] as String?,
      statusAktif: (json['statusAktif'] ?? json['status_aktif'] ?? true) as bool,
      mitra: json['mitra'] != null ? MitraLaundryModel.fromJson(json['mitra']) : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'nama': nama,
        'email': email,
        'noTelp': noTelp,
        'alamat': alamat,
        'username': username,
        'role': role,
        'role_key': normalizedRole,
        'statusAktif': statusAktif,
        'mitra': mitra?.toJson(),
      };

  String get normalizedRole {
    final raw = (roleKey ?? role).trim().toUpperCase();
    switch (raw) {
      case 'ADMIN':
      case 'SUPER_ADMIN':
        return 'super_admin';
      case 'MERCHANT':
      case 'ADMIN_LAUNDRY':
        return 'merchant';
      case 'KURIR':
      case 'COURIER':
        return 'courier';
      case 'USER':
      case 'CUSTOMER':
      default:
        return 'customer';
    }
  }

  bool get isAdmin => normalizedRole == 'super_admin';
  bool get isSuperAdmin => normalizedRole == 'super_admin';
  bool get isKurir => normalizedRole == 'courier';
  bool get isCourier => normalizedRole == 'courier';
  bool get isUser => normalizedRole == 'customer';
  bool get isCustomer => normalizedRole == 'customer';
  bool get isMerchant => normalizedRole == 'merchant';

  String get initials => nama.length >= 2 ? nama.substring(0, 2).toUpperCase() : nama.toUpperCase();
}

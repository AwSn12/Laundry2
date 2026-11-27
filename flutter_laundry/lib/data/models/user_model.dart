import 'mitra_laundry_model.dart';

class UserModel {
  final int id;
  final String nama;
  final String email;
  final String noTelp;
  final String alamat;
  final String username;
  final String role;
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
    this.statusAktif = true,
    this.mitra,
  });

  factory UserModel.fromJson(Map<String, dynamic> json) {
    return UserModel(
      id: json['id'] as int,
      nama: json['nama'] as String,
      email: json['email'] as String,
      noTelp: json['noTelp'] as String,
      alamat: json['alamat'] as String,
      username: json['username'] as String,
      role: json['role'] as String,
      statusAktif: json['statusAktif'] as bool? ?? true,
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
        'statusAktif': statusAktif,
        'mitra': mitra?.toJson(),
      };

  bool get isAdmin => role == 'ADMIN';
  bool get isKurir => role == 'KURIR';
  bool get isUser => role == 'USER';
  bool get isMerchant => role == 'MERCHANT';

  String get initials => nama.length >= 2 ? nama.substring(0, 2).toUpperCase() : nama.toUpperCase();
}

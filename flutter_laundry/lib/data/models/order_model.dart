import 'layanan_model.dart';

class TrackingModel {
  final int idTracking;
  final int idOrder;
  final String statusTracking;
  final DateTime waktuUpdate;
  final String? keterangan;

  TrackingModel({
    required this.idTracking,
    required this.idOrder,
    required this.statusTracking,
    required this.waktuUpdate,
    this.keterangan,
  });

  factory TrackingModel.fromJson(Map<String, dynamic> json) {
    return TrackingModel(
      idTracking: json['id_tracking'] as int,
      idOrder: json['id_order'] as int,
      statusTracking: json['status_tracking'] as String,
      waktuUpdate: DateTime.parse(json['waktu_update'] as String),
      keterangan: json['keterangan'] as String?,
    );
  }
}

class OrderUser {
  final String nama;
  OrderUser({required this.nama});
  factory OrderUser.fromJson(Map<String, dynamic> json) => OrderUser(nama: json['nama'] ?? '-');
}

class OrderMitra {
  final String namaLaundry;
  final double? latitude;
  final double? longitude;
  OrderMitra({required this.namaLaundry, this.latitude, this.longitude});
  factory OrderMitra.fromJson(Map<String, dynamic> json) => OrderMitra(
        namaLaundry: json['nama_laundry'] ?? '-',
        latitude: (json['latitude'] as num?)?.toDouble(),
        longitude: (json['longitude'] as num?)?.toDouble(),
      );
}

class OrderPembayaran {
  final String metodePembayaran;
  final String statusPembayaran;
  final double jumlah;
  OrderPembayaran({
    required this.metodePembayaran,
    required this.statusPembayaran,
    required this.jumlah,
  });
  factory OrderPembayaran.fromJson(Map<String, dynamic> json) => OrderPembayaran(
        metodePembayaran: json['metode_pembayaran'] as String? ?? 'BAYAR DI TEMPAT',
        statusPembayaran: json['status_pembayaran'] as String? ?? 'belum bayar',
        jumlah: (json['jumlah'] as num?)?.toDouble() ?? 0.0,
      );
}

class OrderModel {
  final int idOrder;
  final int idUser;
  final int idLayanan;
  final int? idMitra;
  final int? idKurir;
  final String kodeOrder;
  final double beratKg;
  final String? jenisPakaian;
  final int? jumlahItem;
  final String? tingkatKekotoran;
  final double subtotal;
  final double ongkir;
  final double totalBayar;
  final String alamatPickup;
  final String alamatDelivery;
  final String metodePembayaran;
  final double? pickupLatitude;
  final double? pickupLongitude;
  final double? deliveryLatitude;
  final double? deliveryLongitude;
  final DateTime tanggalPickup;
  final String jamPickup;
  final String? catatan;
  final String statusOrder;
  final String? fotoBuktiPickup;
  final String? fotoBuktiDelivery;
  final DateTime createdAt;
  final LayananModel? layanan;
  final OrderUser? user;
  final OrderMitra? mitra;
  final OrderPembayaran? pembayaran;
  final List<TrackingModel> tracking;

  OrderModel({
    required this.idOrder,
    required this.idUser,
    required this.idLayanan,
    this.idMitra,
    this.idKurir,
    required this.kodeOrder,
    required this.beratKg,
    this.jenisPakaian,
    this.jumlahItem,
    this.tingkatKekotoran,
    required this.subtotal,
    required this.ongkir,
    required this.totalBayar,
    required this.alamatPickup,
    required this.alamatDelivery,
    required this.metodePembayaran,
    this.pickupLatitude,
    this.pickupLongitude,
    this.deliveryLatitude,
    this.deliveryLongitude,
    required this.tanggalPickup,
    required this.jamPickup,
    this.catatan,
    required this.statusOrder,
    this.fotoBuktiPickup,
    this.fotoBuktiDelivery,
    required this.createdAt,
    this.layanan,
    this.user,
    this.mitra,
    this.pembayaran,
    this.tracking = const [],
  });

  factory OrderModel.fromJson(Map<String, dynamic> json) {
    return OrderModel(
      idOrder: json['id_order'] as int? ?? 0,
      idUser: json['id_user'] as int? ?? 0,
      idLayanan: json['id_layanan'] as int? ?? 0,
      idMitra: json['id_mitra'] as int?,
      idKurir: json['id_kurir'] as int?,
      kodeOrder: json['kode_order'] as String? ?? '',
      beratKg: (json['berat_kg'] as num?)?.toDouble() ?? 0.0,
      jenisPakaian: json['jenis_pakaian'] as String?,
      jumlahItem: (json['jumlah_item'] as num?)?.toInt(),
      tingkatKekotoran: json['tingkat_kekotoran'] as String?,
      subtotal: (json['subtotal'] as num?)?.toDouble() ?? 0.0,
      ongkir: (json['ongkir'] as num?)?.toDouble() ?? 0.0,
      totalBayar: (json['total_bayar'] as num).toDouble(),
      alamatPickup: json['alamat_pickup'] as String? ?? '-',
      alamatDelivery: json['alamat_delivery'] as String? ?? '-',
      metodePembayaran: json['metode_pembayaran'] as String? ?? 'BAYAR DI TEMPAT',
      pickupLatitude: (json['pickup_latitude'] as num?)?.toDouble(),
      pickupLongitude: (json['pickup_longitude'] as num?)?.toDouble(),
      deliveryLatitude: (json['delivery_latitude'] as num?)?.toDouble(),
      deliveryLongitude: (json['delivery_longitude'] as num?)?.toDouble(),
      tanggalPickup: json['tanggal_pickup'] != null ? DateTime.tryParse(json['tanggal_pickup'].toString()) ?? DateTime.now() : DateTime.now(),
      jamPickup: json['jam_pickup'] as String? ?? '',
      catatan: json['catatan'] as String?,
      statusOrder: json['status_order'] as String? ?? '',
      fotoBuktiPickup: json['foto_bukti_pickup'] as String?,
      fotoBuktiDelivery: json['foto_bukti_delivery'] as String?,
      createdAt: json['created_at'] != null ? DateTime.tryParse(json['created_at'].toString()) ?? DateTime.now() : DateTime.now(),
      layanan: json['layanan'] != null
          ? LayananModel.fromJson(json['layanan'] as Map<String, dynamic>)
          : null,
      user: json['user'] != null ? OrderUser.fromJson(json['user']) : null,
      mitra: json['mitra'] != null ? OrderMitra.fromJson(json['mitra']) : null,
      pembayaran: json['pembayaran'] != null
          ? OrderPembayaran.fromJson(json['pembayaran'] as Map<String, dynamic>)
          : null,
      tracking: json['tracking'] != null
          ? (json['tracking'] as List)
              .map((t) => TrackingModel.fromJson(t as Map<String, dynamic>))
              .toList()
          : [],
    );
  }

  String get statusLabel {
    switch (statusOrder) {
      case 'menunggu pickup': return 'Menunggu Pickup';
      case 'dijemput kurir': return 'Dijemput Kurir';
      case 'sedang dicuci': return 'Sedang Dicuci';
      case 'sedang disetrika': return 'Sedang Disetrika';
      case 'selesai': return 'Selesai';
      case 'diantar': return 'Diantar';
      case 'selesai diterima': return 'Selesai Diterima';
      default: return statusOrder;
    }
  }
}

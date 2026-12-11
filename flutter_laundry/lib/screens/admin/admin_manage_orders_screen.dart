import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../core/theme/app_theme.dart';
import '../../data/models/order_model.dart';
import '../../data/services/api_service.dart';
import 'package:go_router/go_router.dart';

class AdminManageOrdersScreen extends StatefulWidget {
  const AdminManageOrdersScreen({super.key});

  @override
  State<AdminManageOrdersScreen> createState() => _AdminManageOrdersScreenState();
}

class _AdminManageOrdersScreenState extends State<AdminManageOrdersScreen> {
  List<OrderModel> _orders = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchOrders();
  }

  Future<void> _fetchOrders() async {
    setState(() => _isLoading = true);
    try {
      final orders = await ApiService.getAdminOrders();
      if (mounted) setState(() { _orders = orders; _isLoading = false; });
    } catch (e) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _updateStatus(int id, String status, String ket) async {
    try {
      await ApiService.updateOrderStatus(orderId: id, statusOrder: status, keterangan: ket);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Status diubah ke: $status'), backgroundColor: AppTheme.success),
        );
      }
      await _fetchOrders();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal update status: $e'), backgroundColor: AppTheme.error),
        );
      }
    }
  }

  Widget _buildStatusButton(OrderModel o) {
    switch (o.statusOrder) {
      case 'menunggu konfirmasi merchant':
        return Row(
          children: [
            Expanded(
              child: FilledButton.icon(
                onPressed: () => _updateStatus(o.idOrder, 'menunggu pickup', 'Pesanan dikonfirmasi oleh admin, menunggu penjemputan kurir.'),
                icon: const Icon(Icons.check_circle_outline, size: 16),
                label: const Text('Konfirmasi Pesanan'),
                style: FilledButton.styleFrom(backgroundColor: AppTheme.success),
              ),
            ),
            const SizedBox(width: 8),
            OutlinedButton(
              onPressed: () => _updateStatus(o.idOrder, 'ditolak merchant', 'Pesanan ditolak oleh admin.'),
              style: OutlinedButton.styleFrom(foregroundColor: AppTheme.error, side: const BorderSide(color: AppTheme.error)),
              child: const Text('Tolak'),
            ),
          ],
        );
      case 'menunggu pickup':
        return _btn(o.idOrder, 'Tandai Dijemput Kurir', Icons.delivery_dining, const Color(0xFFEA580C), 'dijemput kurir', 'Kurir sedang menuju lokasi penjemputan.');
      case 'dijemput kurir':
        return _btn(o.idOrder, 'Diterima Laundry', Icons.store, const Color(0xFF0891B2), 'diterima laundry', 'Pakaian telah diterima di workshop.');
      case 'diterima laundry':
        return _btn(o.idOrder, 'Mulai Mencuci', Icons.local_laundry_service, AppTheme.primary, 'sedang dicuci', 'Pakaian sedang dicuci.');
      case 'sedang dicuci':
        return _btn(o.idOrder, 'Mulai Keringkan', Icons.air, const Color(0xFF4F46E5), 'sedang dikeringkan', 'Pakaian sedang dikeringkan.');
      case 'sedang dikeringkan':
        return _btn(o.idOrder, 'Mulai Menyetrika', Icons.iron, const Color(0xFF7C3AED), 'sedang disetrika', 'Pakaian sedang disetrika.');
      case 'sedang disetrika':
        return _btn(o.idOrder, 'Tandai Siap Dikirim', Icons.inventory_2, const Color(0xFF0D9488), 'siap dikirim', 'Laundry siap diantar kurir.');
      case 'siap dikirim':
        return _btn(o.idOrder, 'Antarkan Laundry', Icons.local_shipping, const Color(0xFF0284C7), 'dalam pengantaran', 'Kurir sedang mengantar laundry.');
      case 'dalam pengantaran':
      case 'diantar':
      case 'selesai':
        return _btn(o.idOrder, '✓ Selesai Diterima', Icons.done_all, AppTheme.success, 'selesai diterima', 'Pesanan telah diterima pelanggan.');
      default:
        return const SizedBox.shrink();
    }
  }

  Widget _btn(int id, String label, IconData icon, Color color, String status, String ket) {
    return SizedBox(
      width: double.infinity,
      child: FilledButton.icon(
        onPressed: () => _updateStatus(id, status, ket),
        icon: Icon(icon, size: 16),
        label: Text(label),
        style: FilledButton.styleFrom(backgroundColor: color),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Semua Order'), backgroundColor: AppTheme.primary, foregroundColor: Colors.white),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: _orders.length,
              itemBuilder: (ctx, i) {
                final o = _orders[i];
                return Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('#${o.kodeOrder}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                              decoration: BoxDecoration(color: AppTheme.primaryBg, borderRadius: BorderRadius.circular(12)),
                              child: Text(o.statusOrder.toUpperCase(), style: const TextStyle(color: AppTheme.primary, fontSize: 10, fontWeight: FontWeight.bold)),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text('Layanan: ${o.layanan?.namaLayanan ?? '-'}'),
                        Text('Berat: ${o.beratKg} kg'),
                        Text('Metode Bayar: ${o.metodePembayaran}'),
                        Text('Total Harga: Rp ${NumberFormat('#,###').format(o.totalBayar)}', style: const TextStyle(fontWeight: FontWeight.bold)),
                        const SizedBox(height: 8),
                        const Divider(),
                        Text('User: ${o.user?.nama ?? '-'}', style: const TextStyle(fontSize: 12)),
                        Text('Merchant: ${o.mitra?.namaLaundry ?? '-'}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                        Text('Kurir ID: ${o.idKurir ?? '-'}', style: const TextStyle(fontSize: 12)),
                        const SizedBox(height: 8),
                        Text('Pickup: ${o.alamatPickup}', style: const TextStyle(fontSize: 12, color: Colors.grey)),
                        Text('Delivery: ${o.alamatDelivery}', style: const TextStyle(fontSize: 12, color: Colors.grey)),
                        const SizedBox(height: 12),
                        _buildStatusButton(o),
                        const SizedBox(height: 8),
                        SizedBox(
                          width: double.infinity,
                          child: OutlinedButton.icon(
                            onPressed: () => context.push('/tracking/${o.kodeOrder}'),
                            icon: const Icon(Icons.map, size: 16),
                            label: const Text('Lacak Pesanan'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: AppTheme.primary,
                              side: const BorderSide(color: AppTheme.primary),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
    );
  }
}

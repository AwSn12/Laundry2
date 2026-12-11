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
      if (mounted) {
        setState(() {
          _orders = orders;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _cancelOrder(OrderModel o) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Intervensi Kendala'),
        content: Text('Batalkan pesanan #${o.kodeOrder} oleh Super Admin?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: AppTheme.error),
            child: const Text('Ya, Batalkan'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    try {
      await ApiService.updateOrderStatus(
        orderId: o.idOrder,
        statusOrder: 'dibatalkan',
        keterangan: 'Pesanan dibatalkan melalui intervensi kendala oleh Super Admin.',
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Pesanan #${o.kodeOrder} dibatalkan.'), backgroundColor: AppTheme.success),
        );
      }
      await _fetchOrders();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal membatalkan pesanan: $e'), backgroundColor: AppTheme.error),
        );
      }
    }
  }

  Future<void> _verifyPayment(OrderModel o) async {
    try {
      await ApiService.updateOrderPayment(orderId: o.idOrder, statusPembayaran: 'lunas');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Pembayaran #${o.kodeOrder} diverifikasi LUNAS.'), backgroundColor: AppTheme.success),
        );
      }
      await _fetchOrders();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal verifikasi pembayaran: $e'), backgroundColor: AppTheme.error),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Super Admin — Pantau Order'),
        backgroundColor: AppTheme.primary,
        foregroundColor: Colors.white,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _fetchOrders,
              child: ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: _orders.length,
                itemBuilder: (ctx, i) {
                  final o = _orders[i];
                  final isFinal = ['selesai', 'selesai diterima', 'dibatalkan', 'ditolak merchant'].contains(o.statusOrder);
                  final payStatus = o.pembayaran?.statusPembayaran ?? 'belum bayar';
                  final needsVerify = payStatus == 'menunggu verifikasi';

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
                          Text('Metode Bayar: ${o.pembayaran?.metodePembayaran ?? o.metodePembayaran}'),
                          Text(
                            'Status Bayar: ${payStatus.toUpperCase()}',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              color: payStatus == 'lunas'
                                  ? AppTheme.success
                                  : needsVerify
                                      ? const Color(0xFFD97706)
                                      : Colors.grey[700],
                            ),
                          ),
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
                          if (needsVerify) ...[
                            SizedBox(
                              width: double.infinity,
                              child: FilledButton.icon(
                                onPressed: () => _verifyPayment(o),
                                icon: const Icon(Icons.verified_outlined, size: 16),
                                label: const Text('Verifikasi Pembayaran (Lunas)'),
                                style: FilledButton.styleFrom(backgroundColor: AppTheme.success),
                              ),
                            ),
                            const SizedBox(height: 8),
                          ],
                          if (!isFinal) ...[
                            SizedBox(
                              width: double.infinity,
                              child: OutlinedButton.icon(
                                onPressed: () => _cancelOrder(o),
                                icon: const Icon(Icons.report_problem_outlined, size: 16),
                                label: const Text('Intervensi Kendala / Batalkan Pesanan'),
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: AppTheme.error,
                                  side: const BorderSide(color: AppTheme.error),
                                ),
                              ),
                            ),
                            const SizedBox(height: 8),
                          ],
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
            ),
    );
  }
}

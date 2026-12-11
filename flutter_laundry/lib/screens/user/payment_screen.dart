import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/theme/app_theme.dart';
import '../../data/models/order_model.dart';
import '../../data/services/api_service.dart';
import '../../providers/order_provider.dart';

class PaymentScreen extends StatefulWidget {
  final String kodeOrder;
  final String metodeAwal; // "TRANSFER BANK" or "DOMPET DIGITAL"

  const PaymentScreen({super.key, required this.kodeOrder, required this.metodeAwal});

  @override
  State<PaymentScreen> createState() => _PaymentScreenState();
}

class _PaymentScreenState extends State<PaymentScreen> {
  bool _isLaunchingSnap = false;
  bool _isCheckingStatus = false;
  Map<String, dynamic>? _paymentStatus;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final prov = context.read<OrderProvider>();
      if (prov.orders.every((o) => o.kodeOrder != widget.kodeOrder)) {
        await prov.fetchOrders();
      }
      final order = _findOrder();
      if (order != null) {
        _syncStatus(order, silent: true);
      }
    });
  }

  OrderModel? _findOrder() {
    return context.read<OrderProvider>().orders.where((o) => o.kodeOrder == widget.kodeOrder).firstOrNull;
  }

  Future<void> _payWithMidtrans(OrderModel order, {bool forceNew = false}) async {
    setState(() {
      _isLaunchingSnap = true;
      _errorMessage = null;
    });
    try {
      final snap = await ApiService.createMidtransSnap(order.idOrder, forceNew: forceNew);
      final redirectUrl = (snap['redirect_url'] ?? '').toString();
      if (redirectUrl.isEmpty) {
        throw Exception('URL pembayaran Midtrans tidak tersedia.');
      }
      final uri = Uri.parse(redirectUrl);
      final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!launched) {
        await launchUrl(uri, mode: LaunchMode.platformDefault);
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Halaman Midtrans Snap dibuka. Setelah bayar, tekan "Cek Status Pembayaran".'),
          backgroundColor: AppTheme.primary,
        ),
      );
      await _syncStatus(order, silent: true);
    } catch (e) {
      if (mounted) {
        setState(() => _errorMessage = e.toString());
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal memulai Midtrans: $e'), backgroundColor: AppTheme.error),
        );
      }
    } finally {
      if (mounted) setState(() => _isLaunchingSnap = false);
    }
  }

  Future<void> _syncStatus(OrderModel order, {bool silent = false}) async {
    setState(() => _isCheckingStatus = true);
    try {
      final res = await ApiService.getOrderPaymentStatus(order.idOrder, sync: true);
      if (!mounted) return;
      setState(() => _paymentStatus = res);
      await context.read<OrderProvider>().fetchOrders();
      if (!silent && mounted) {
        final st = (res['pembayaran']?['status_pembayaran'] ?? 'belum bayar').toString().toUpperCase();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Status pembayaran terkini: $st'),
            backgroundColor: st == 'LUNAS' ? AppTheme.success : AppTheme.primary,
          ),
        );
      }
    } catch (e) {
      if (!silent && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal memeriksa status: $e'), backgroundColor: AppTheme.error),
        );
      }
    } finally {
      if (mounted) setState(() => _isCheckingStatus = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = context.watch<OrderProvider>().orders.where((o) => o.kodeOrder == widget.kodeOrder).firstOrNull;
    final pay = _paymentStatus?['pembayaran'] as Map<String, dynamic>?;
    final statusStr = (pay?['status_pembayaran'] ?? order?.pembayaran?.statusPembayaran ?? 'belum bayar').toString();
    final isPaid = statusStr == 'lunas';
    final isFailedOrExpired = ['expired', 'gagal', 'dibatalkan'].contains(statusStr);

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: AppTheme.textDark),
          onPressed: () => context.go('/dashboard'),
        ),
        title: Text('Pembayaran Midtrans', style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 16)),
        centerTitle: true,
        backgroundColor: Colors.white,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
      ),
      body: order == null
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Nominal & Order Card
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.03), blurRadius: 10, offset: const Offset(0, 4))],
                    ),
                    child: Column(
                      children: [
                        Text('Total Pembayaran', style: GoogleFonts.inter(color: AppTheme.textMid, fontSize: 13)),
                        const SizedBox(height: 8),
                        Text(
                          'Rp ${NumberFormat('#,###', 'id').format(order.totalBayar)}',
                          style: GoogleFonts.inter(fontWeight: FontWeight.w900, fontSize: 26, color: AppTheme.primary),
                        ),
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(color: AppTheme.primaryBg, borderRadius: BorderRadius.circular(20)),
                          child: Text('Order #${order.kodeOrder}', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: AppTheme.primary)),
                        ),
                        if (pay?['midtrans_order_id'] != null) ...[
                          const SizedBox(height: 6),
                          Text(
                            'Ref Midtrans: ${pay!['midtrans_order_id']}',
                            style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textLight),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),

                  // Status Banner
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: isPaid
                          ? const Color(0xFFECFDF5)
                          : isFailedOrExpired
                              ? const Color(0xFFFEF2F2)
                              : const Color(0xFFFFFBEB),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: isPaid
                            ? AppTheme.success
                            : isFailedOrExpired
                                ? AppTheme.error
                                : const Color(0xFFF59E0B),
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          isPaid
                              ? Icons.verified_rounded
                              : isFailedOrExpired
                                  ? Icons.error_outline
                                  : Icons.schedule_rounded,
                          color: isPaid
                              ? AppTheme.success
                              : isFailedOrExpired
                                  ? AppTheme.error
                                  : const Color(0xFFD97706),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Status: ${statusStr.toUpperCase()}',
                                style: GoogleFonts.inter(fontWeight: FontWeight.w800, fontSize: 13, color: AppTheme.textDark),
                              ),
                              Text(
                                isPaid
                                    ? 'Pembayaran telah terverifikasi otomatis oleh Midtrans.'
                                    : isFailedOrExpired
                                        ? 'Transaksi gagal atau kedaluwarsa. Anda dapat membuat transaksi baru.'
                                        : 'Status lunas akan diperbarui otomatis setelah pembayaran berhasil di Midtrans.',
                                style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textMid),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),

                  // Supported Midtrans Methods Info
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppTheme.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Metode Tersedia di Midtrans Snap', style: GoogleFonts.inter(fontWeight: FontWeight.w800, fontSize: 13, color: AppTheme.textDark)),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: const [
                            Chip(label: Text('QRIS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold))),
                            Chip(label: Text('Virtual Account', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold))),
                            Chip(label: Text('GoPay / ShopeePay', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold))),
                            Chip(label: Text('Kartu Kredit/Debit', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold))),
                          ],
                        ),
                      ],
                    ),
                  ),

                  if (_errorMessage != null) ...[
                    const SizedBox(height: 12),
                    Text(_errorMessage!, style: const TextStyle(color: AppTheme.error, fontSize: 12)),
                  ],

                  const SizedBox(height: 28),

                  if (!isPaid) ...[
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: _isLaunchingSnap ? null : () => _payWithMidtrans(order, forceNew: isFailedOrExpired),
                        icon: _isLaunchingSnap
                            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                            : const Icon(Icons.payment_rounded, size: 20),
                        label: Text(
                          isFailedOrExpired ? 'Buat Ulang Pembayaran Midtrans' : 'Bayar Sekarang (Midtrans Snap)',
                          style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w800),
                        ),
                        style: FilledButton.styleFrom(
                          backgroundColor: AppTheme.primary,
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],

                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _isCheckingStatus ? null : () => _syncStatus(order),
                      icon: _isCheckingStatus
                          ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.refresh_rounded, size: 18),
                      label: Text('Cek Status Pembayaran', style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w700)),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.primary,
                        side: const BorderSide(color: AppTheme.primary),
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: TextButton(
                      onPressed: () => context.go('/dashboard'),
                      child: Text('Kembali ke Dashboard', style: GoogleFonts.inter(fontWeight: FontWeight.w700, color: AppTheme.textMid)),
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}

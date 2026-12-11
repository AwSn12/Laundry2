import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../../core/theme/app_theme.dart';
import '../../providers/auth_provider.dart';
import '../../providers/order_provider.dart';
import '../../data/models/order_model.dart';
import '../../data/services/api_service.dart';
import '../widgets/order_detail_sheet.dart';

class AdminDashboardScreen extends StatefulWidget {
  const AdminDashboardScreen({super.key});

  @override
  State<AdminDashboardScreen> createState() => _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  String _searchQuery = '';
  Map<String, dynamic>? _stats;
  bool _isLoadingStats = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _refreshData();
    });
  }

  Future<void> _refreshData() async {
    context.read<OrderProvider>().fetchOrders();
    setState(() => _isLoadingStats = true);
    try {
      final stats = await ApiService.getAdminStats();
      if (mounted) setState(() => _stats = stats);
    } catch (e) {
      // Abaikan error sementara
    } finally {
      if (mounted) setState(() => _isLoadingStats = false);
    }
  }

  Future<void> _cancelOrderIntervention(OrderModel order) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Intervensi Pembatalan'),
        content: Text('Batalkan pesanan #${order.kodeOrder} karena kendala platform?'),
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
    if (confirmed != true || !mounted) return;

    final ok = await context.read<OrderProvider>().updateStatus(
      order.idOrder,
      'dibatalkan',
      keterangan: 'Pesanan dibatalkan melalui intervensi kendala oleh Super Admin.',
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(ok ? 'Pesanan #${order.kodeOrder} dibatalkan.' : 'Gagal membatalkan pesanan.'),
        backgroundColor: ok ? AppTheme.success : AppTheme.error,
      ),
    );
    _refreshData();
  }

  Future<void> _verifyPayment(OrderModel order) async {
    try {
      await ApiService.updateOrderPayment(orderId: order.idOrder, statusPembayaran: 'lunas');
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Pembayaran #${order.kodeOrder} diverifikasi LUNAS.'),
          backgroundColor: AppTheme.success,
        ),
      );
      _refreshData();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Gagal verifikasi pembayaran: $e'), backgroundColor: AppTheme.error),
      );
    }
  }

  Color _statusColor(String status) {
    switch (status) {
      case 'menunggu konfirmasi merchant': return const Color(0xFFD97706);
      case 'menunggu pickup': return const Color(0xFFEA580C);
      case 'dijemput kurir': return AppTheme.primary;
      case 'diterima laundry': return const Color(0xFF0891B2);
      case 'sedang dicuci': return const Color(0xFF4F46E5);
      case 'sedang dikeringkan': return const Color(0xFF6366F1);
      case 'sedang disetrika': return const Color(0xFF7C3AED);
      case 'siap dikirim': return const Color(0xFF0D9488);
      case 'dalam pengantaran':
      case 'diantar': return const Color(0xFF0284C7);
      case 'selesai':
      case 'selesai diterima': return AppTheme.success;
      case 'dibatalkan':
      case 'ditolak merchant': return AppTheme.error;
      default: return AppTheme.textMid;
    }
  }

  Color _statusBg(String status) {
    switch (status) {
      case 'menunggu konfirmasi merchant': return const Color(0xFFFEF3C7);
      case 'menunggu pickup': return const Color(0xFFFFF7ED);
      case 'dijemput kurir': return const Color(0xFFEFF6FF);
      case 'diterima laundry': return const Color(0xFFECFEFF);
      case 'sedang dicuci': return const Color(0xFFEEF2FF);
      case 'sedang dikeringkan': return const Color(0xFFEEF2FF);
      case 'sedang disetrika': return const Color(0xFFF5F3FF);
      case 'siap dikirim': return const Color(0xFFF0FDFA);
      case 'dalam pengantaran':
      case 'diantar': return const Color(0xFFF0F9FF);
      case 'selesai':
      case 'selesai diterima': return const Color(0xFFECFDF5);
      case 'dibatalkan':
      case 'ditolak merchant': return const Color(0xFFFEF2F2);
      default: return const Color(0xFFF8FAFC);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final orders = context.watch<OrderProvider>();

    final filtered = _searchQuery.isEmpty
        ? orders.orders
        : orders.orders
            .where((o) =>
                o.kodeOrder.toLowerCase().contains(_searchQuery.toLowerCase()) ||
                (o.user?.nama.toLowerCase().contains(_searchQuery.toLowerCase()) ?? false) ||
                (o.mitra?.namaLaundry.toLowerCase().contains(_searchQuery.toLowerCase()) ?? false))
            .toList();

    return Scaffold(
      backgroundColor: AppTheme.bgLight,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            RichText(
              text: TextSpan(
                style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w900, color: AppTheme.textDark),
                children: const [
                  TextSpan(text: 'Super '),
                  TextSpan(text: 'Admin', style: TextStyle(color: AppTheme.primary)),
                ],
              ),
            ),
            Text('Pengawasan platform & kendala', style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textMid)),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: AppTheme.textMid),
            onPressed: _refreshData,
          ),
          PopupMenuButton(
            icon: CircleAvatar(
              backgroundColor: AppTheme.primary,
              radius: 16,
              child: Text(auth.user?.initials ?? 'SA', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: Colors.white)),
            ),
            itemBuilder: (_) => [
              PopupMenuItem(
                onTap: () {
                  context.read<AuthProvider>().logout();
                  context.go('/');
                },
                child: Row(
                  children: [
                    const Icon(Icons.logout, color: AppTheme.error, size: 18),
                    const SizedBox(width: 8),
                    Text('Logout', style: GoogleFonts.inter(color: AppTheme.error, fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(width: 8),
        ],
      ),
      drawer: Drawer(
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            const DrawerHeader(
              decoration: BoxDecoration(color: AppTheme.primary),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  Text('Super Admin', style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold)),
                  SizedBox(height: 4),
                  Text('Pengawasan Platform RAVLaundry', style: TextStyle(color: Colors.white70, fontSize: 12)),
                ],
              ),
            ),
            ListTile(
              leading: const Icon(Icons.map),
              title: const Text('Live Monitoring Map'),
              onTap: () { context.pop(); context.push('/admin/live-map'); },
            ),
            ListTile(
              leading: const Icon(Icons.people),
              title: const Text('Manajemen User'),
              onTap: () { context.pop(); context.push('/admin/users'); },
            ),
            ListTile(
              leading: const Icon(Icons.delivery_dining),
              title: const Text('Manajemen Kurir'),
              onTap: () { context.pop(); context.push('/admin/kurirs'); },
            ),
            ListTile(
              leading: const Icon(Icons.storefront),
              title: const Text('Kelola & Verifikasi Mitra'),
              onTap: () { context.pop(); context.push('/admin/merchants'); },
            ),
            ListTile(
              leading: const Icon(Icons.list_alt),
              title: const Text('Pantau Semua Pesanan'),
              onTap: () { context.pop(); context.push('/admin/orders'); },
            ),
          ],
        ),
      ),
      body: RefreshIndicator(
        onRefresh: _refreshData,
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    // Global Platform Stats
                    Row(
                      children: [
                        _AdminStatCard(
                          label: 'Pengguna',
                          value: '${_stats?['totalUsers'] ?? 0}',
                          icon: Icons.people_outline,
                          color: AppTheme.primary,
                        ),
                        const SizedBox(width: 8),
                        _AdminStatCard(
                          label: 'Mitra',
                          value: '${_stats?['totalMerchants'] ?? 0}',
                          icon: Icons.storefront_outlined,
                          color: const Color(0xFF0D9488),
                        ),
                        const SizedBox(width: 8),
                        _AdminStatCard(
                          label: 'Kurir',
                          value: '${_stats?['totalKurirs'] ?? 0}',
                          icon: Icons.delivery_dining,
                          color: const Color(0xFF4F46E5),
                        ),
                        const SizedBox(width: 8),
                        _AdminStatCard(
                          label: 'Order',
                          value: '${_stats?['totalOrders'] ?? orders.orders.length}',
                          icon: Icons.inventory_2_outlined,
                          color: const Color(0xFFEA580C),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    // Revenue Stats
                    if (_isLoadingStats)
                      const Padding(
                        padding: EdgeInsets.all(20),
                        child: Center(child: CircularProgressIndicator(color: AppTheme.primary)),
                      )
                    else if (_stats != null)
                      Row(
                        children: [
                          _AdminStatCard(
                            label: 'Hari Ini',
                            value: 'Rp ${NumberFormat('#,###').format(_stats!['harian'] ?? 0)}',
                            icon: Icons.monetization_on_outlined,
                            color: const Color(0xFF059669),
                          ),
                          const SizedBox(width: 8),
                          _AdminStatCard(
                            label: 'Minggu Ini',
                            value: 'Rp ${NumberFormat('#,###').format(_stats!['mingguan'] ?? 0)}',
                            icon: Icons.account_balance_wallet_outlined,
                            color: const Color(0xFF0284C7),
                          ),
                          const SizedBox(width: 8),
                          _AdminStatCard(
                            label: 'Total Global',
                            value: 'Rp ${NumberFormat('#,###').format(_stats!['platformRevenue'] ?? 0)}',
                            icon: Icons.savings_outlined,
                            color: const Color(0xFF7C3AED),
                          ),
                        ],
                      ),
                    const SizedBox(height: 20),

                    // Search
                    TextField(
                      onChanged: (v) => setState(() => _searchQuery = v),
                      decoration: InputDecoration(
                        hintText: 'Cari kode order, pelanggan, atau mitra...',
                        prefixIcon: const Icon(Icons.search, color: AppTheme.textLight),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: AppTheme.border)),
                        filled: true,
                        fillColor: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Orders header
                    Row(
                      children: [
                        Text('Pantau Pesanan Global', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w900, color: AppTheme.textDark)),
                        const Spacer(),
                        Text('${filtered.length} order', style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textMid)),
                      ],
                    ),
                    const SizedBox(height: 12),
                  ],
                ),
              ),
            ),

            if (orders.isLoading)
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.all(40),
                  child: Column(
                    children: [
                      const CircularProgressIndicator(color: AppTheme.primary),
                      const SizedBox(height: 16),
                      Text('Memuat data...', style: GoogleFonts.inter(color: AppTheme.textMid)),
                    ],
                  ),
                ),
              )
            else if (filtered.isEmpty)
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.all(40),
                  child: Center(child: Text('Belum ada pesanan masuk.', style: GoogleFonts.inter(color: AppTheme.textMid))),
                ),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (context, index) => _SuperAdminOrderCard(
                      order: filtered[index],
                      statusColor: _statusColor(filtered[index].statusOrder),
                      statusBg: _statusBg(filtered[index].statusOrder),
                      onCancelIntervention: () => _cancelOrderIntervention(filtered[index]),
                      onVerifyPayment: () => _verifyPayment(filtered[index]),
                    ),
                    childCount: filtered.length,
                  ),
                ),
              ),
            const SliverToBoxAdapter(child: SizedBox(height: 32)),
          ],
        ),
      ),
    );
  }
}

class _AdminStatCard extends StatelessWidget {
  final String label, value;
  final IconData icon;
  final Color color;
  const _AdminStatCard({required this.label, required this.value, required this.icon, required this.color});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: AppTheme.border)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: color, size: 16),
            const SizedBox(height: 6),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(value, style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w900, color: AppTheme.textDark)),
            ),
            Text(label, style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w600, color: AppTheme.textMid)),
          ],
        ),
      ),
    );
  }
}

class _SuperAdminOrderCard extends StatelessWidget {
  final OrderModel order;
  final Color statusColor, statusBg;
  final VoidCallback onCancelIntervention;
  final VoidCallback onVerifyPayment;

  const _SuperAdminOrderCard({
    required this.order,
    required this.statusColor,
    required this.statusBg,
    required this.onCancelIntervention,
    required this.onVerifyPayment,
  });

  @override
  Widget build(BuildContext context) {
    final isFinal = ['selesai', 'selesai diterima', 'dibatalkan', 'ditolak merchant'].contains(order.statusOrder);
    final payStatus = order.pembayaran?.statusPembayaran ?? 'belum bayar';
    final needsVerify = payStatus == 'menunggu verifikasi';

    return GestureDetector(
      onTap: () => showOrderDetailSheet(context, order),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('#${order.kodeOrder}', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700, color: AppTheme.textLight).copyWith(fontFamily: 'monospace')),
                      Text(order.layanan?.namaLayanan ?? '-', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w900, color: AppTheme.textDark)),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: statusBg, borderRadius: BorderRadius.circular(20)),
                  child: Text(order.statusLabel, style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w700, color: statusColor)),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                const Icon(Icons.person_outline, size: 14, color: AppTheme.textLight),
                const SizedBox(width: 4),
                Expanded(
                  child: Text(
                    '${order.user?.nama ?? 'Pelanggan'} • ${order.mitra?.namaLaundry ?? 'Mitra'}',
                    style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600, color: AppTheme.textMid),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                Text('Rp ${NumberFormat('#,###').format(order.totalBayar)}',
                    style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w800, color: AppTheme.primary)),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                const Icon(Icons.payments_outlined, size: 14, color: AppTheme.textLight),
                const SizedBox(width: 4),
                Text(
                  'Bayar: ${payStatus.toUpperCase()} (${order.pembayaran?.metodePembayaran ?? order.metodePembayaran})',
                  style: GoogleFonts.inter(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: payStatus == 'lunas'
                        ? AppTheme.success
                        : needsVerify
                            ? const Color(0xFFD97706)
                            : AppTheme.textMid,
                  ),
                ),
              ],
            ),
            if (needsVerify || !isFinal) ...[
              const SizedBox(height: 12),
              Row(
                children: [
                  if (needsVerify)
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: onVerifyPayment,
                        icon: const Icon(Icons.verified_outlined, size: 16),
                        label: Text('Verifikasi Lunas', style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 12)),
                        style: FilledButton.styleFrom(
                          backgroundColor: AppTheme.success,
                          padding: const EdgeInsets.symmetric(vertical: 10),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                      ),
                    ),
                  if (needsVerify && !isFinal) const SizedBox(width: 8),
                  if (!isFinal)
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: onCancelIntervention,
                        icon: const Icon(Icons.report_problem_outlined, size: 16),
                        label: Text('Intervensi / Batalkan', style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 12)),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppTheme.error,
                          side: const BorderSide(color: AppTheme.error),
                          padding: const EdgeInsets.symmetric(vertical: 10),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

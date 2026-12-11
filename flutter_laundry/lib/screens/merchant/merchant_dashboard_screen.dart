import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import '../../providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../data/services/api_service.dart';
import '../../data/models/mitra_laundry_model.dart';

class MerchantDashboardScreen extends StatefulWidget {
  const MerchantDashboardScreen({super.key});

  @override
  State<MerchantDashboardScreen> createState() => _MerchantDashboardScreenState();
}

class _MerchantDashboardScreenState extends State<MerchantDashboardScreen> {
  Map<String, dynamic>? _stats;
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchStats();
  }

  Future<void> _fetchStats() async {
    try {
      final stats = await ApiService.getMerchantStats();
      setState(() {
        _stats = stats;
        _isLoading = false;
      });
    } catch (e) {
      setState(() => _isLoading = false);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  String _formatCurrency(num value) {
    return NumberFormat.currency(locale: 'id', symbol: 'Rp ', decimalDigits: 0).format(value);
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    return Scaffold(
      backgroundColor: AppTheme.bgLight,
      appBar: AppBar(
        title: Text('Merchant Dashboard', style: GoogleFonts.inter(fontWeight: FontWeight.bold)),
        backgroundColor: AppTheme.primary,
        foregroundColor: Colors.white,
        actions: [
          IconButton(
            icon: const Icon(Icons.logout),
            onPressed: () async {
              await auth.logout();
              if (context.mounted) context.go('/login');
            },
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _fetchStats,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Text('Halo, ${auth.user?.nama ?? "Merchant"}!', style: GoogleFonts.inter(fontSize: 22, fontWeight: FontWeight.bold, color: AppTheme.textDark)),
                  if (_stats != null && _stats!['mitra']['status_verifikasi'] == false)
                    Container(
                      margin: const EdgeInsets.symmetric(vertical: 16),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: Colors.orange.shade100, borderRadius: BorderRadius.circular(8)),
                      child: Text('Akun Anda sedang menunggu verifikasi admin. Anda belum bisa menerima pesanan.', style: GoogleFonts.inter(color: Colors.orange.shade900)),
                    ),
                  const SizedBox(height: 20),
                  Text('Pendapatan', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.bold, color: AppTheme.textDark)),
                  const SizedBox(height: 12),
                  _buildRevenueCards(),
                  const SizedBox(height: 24),
                  Text('Ringkasan Pesanan', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.bold, color: AppTheme.textDark)),
                  const SizedBox(height: 12),
                  _buildOrderStatsCards(),
                  const SizedBox(height: 24),
                  Text('Aksi Cepat', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.bold, color: AppTheme.textDark)),
                  const SizedBox(height: 12),
                  _buildQuickActions(context),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _showMerchantFinanceSheet,
                      icon: const Icon(Icons.account_balance_wallet_outlined, size: 20),
                      label: const Text('Keuangan, Komisi & Pencairan Dana'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.primary,
                        side: const BorderSide(color: AppTheme.primary),
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Text('Pesanan Terbaru', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.bold, color: AppTheme.textDark)),
                  const SizedBox(height: 12),
                  _buildRecentOrders(),
                ],
              ),
            ),
    );
  }

  Widget _buildRevenueCards() {
    if (_stats == null) return const SizedBox();
    final rev = _stats!['revenue'];
    return Row(
      children: [
        Expanded(child: _statCard('Hari Ini', _formatCurrency(rev['harian']), Colors.green)),
        const SizedBox(width: 12),
        Expanded(child: _statCard('Minggu Ini', _formatCurrency(rev['mingguan']), Colors.teal)),
        const SizedBox(width: 12),
        Expanded(child: _statCard('Bulan Ini', _formatCurrency(rev['bulanan']), Colors.blue)),
      ],
    );
  }

  Widget _buildOrderStatsCards() {
    if (_stats == null) return const SizedBox();
    return Row(
      children: [
        Expanded(child: _statCard('Aktif', _stats!['active'].toString(), Colors.orange)),
        const SizedBox(width: 12),
        Expanded(child: _statCard('Baru', _stats!['pending'].toString(), Colors.purple)),
        const SizedBox(width: 12),
        Expanded(child: _statCard('Selesai', _stats!['completed'].toString(), Colors.indigo)),
      ],
    );
  }

  Widget _statCard(String title, String value, MaterialColor color) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
      decoration: BoxDecoration(
        color: color.shade50,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color.shade200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.center,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(value, style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.bold, color: color.shade800), textAlign: TextAlign.center),
          const SizedBox(height: 6),
          Text(title, style: GoogleFonts.inter(fontSize: 11, color: color.shade700), textAlign: TextAlign.center),
        ],
      ),
    );
  }

  Widget _buildQuickActions(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: ElevatedButton.icon(
            onPressed: () => context.push('/merchant/orders'),
            icon: const Icon(Icons.list_alt, size: 20),
            label: const Text('Pesanan'),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.primary,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: ElevatedButton.icon(
            onPressed: () => context.push('/merchant/layanan'),
            icon: const Icon(Icons.local_laundry_service, size: 20),
            label: const Text('Layanan'),
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.white,
              foregroundColor: AppTheme.primary,
              side: const BorderSide(color: AppTheme.primary),
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: ElevatedButton.icon(
            onPressed: () {
              if (_stats != null && _stats!['mitra'] != null) {
                final mitra = MitraLaundryModel.fromJson(_stats!['mitra']);
                context.push('/merchant/profile', extra: mitra);
              }
            },
            icon: const Icon(Icons.person, size: 20),
            label: const Text('Profil'),
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.white,
              foregroundColor: AppTheme.textMid,
              side: const BorderSide(color: AppTheme.border),
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildRecentOrders() {
    if (_stats == null || _stats!['recentOrders'] == null) return const Center(child: Text('Tidak ada data'));
    final List recent = _stats!['recentOrders'];
    if (recent.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(24),
        alignment: Alignment.center,
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: AppTheme.border)),
        child: Column(
          children: [
            const Icon(Icons.receipt_long, size: 48, color: AppTheme.border),
            const SizedBox(height: 8),
            Text('Belum ada pesanan', style: GoogleFonts.inter(color: AppTheme.textMid)),
          ],
        ),
      );
    }

    return Column(
      children: recent.map((order) {
        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          child: ListTile(
            contentPadding: const EdgeInsets.all(16),
            title: Text('#${order['kode_order']} - ${order['user']['nama'] ?? "User"}', style: GoogleFonts.inter(fontWeight: FontWeight.bold)),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SizedBox(height: 4),
                Text('Status: ${order['status_order'].toUpperCase()}'),
                const SizedBox(height: 4),
                Text(_formatCurrency(order['total_bayar'] ?? 0), style: GoogleFonts.inter(color: AppTheme.primary, fontWeight: FontWeight.bold)),
              ],
            ),
            trailing: IconButton(
              icon: const Icon(Icons.arrow_forward_ios, size: 16),
              onPressed: () => context.push('/merchant/orders'),
            ),
          ),
        );
      }).toList(),
    );
  }

  Future<void> _showMerchantFinanceSheet() async {
    final jumlahCtrl = TextEditingController();
    final bankCtrl = TextEditingController();
    final rekCtrl = TextEditingController();
    final namaCtrl = TextEditingController();

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => FutureBuilder<Map<String, dynamic>>(
        future: ApiService.getMerchantFinance(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const SizedBox(height: 260, child: Center(child: CircularProgressIndicator()));
          }
          if (snap.hasError) {
            return SizedBox(height: 200, child: Center(child: Text('Gagal memuat keuangan: ${snap.error}')));
          }
          final data = snap.data ?? {};
          final summary = (data['summary'] as Map<String, dynamic>?) ?? {};
          final payouts = (data['payouts'] as List<dynamic>?) ?? [];
          final commPct = data['commission_percent'] ?? 10;

          return Padding(
            padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(context).viewInsets.bottom + 24),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('Keuangan & Pencairan Merchant', style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w900)),
                  Text('Komisi platform aktif: $commPct%', style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textMid)),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(child: _statCard('Saldo Tersedia', _formatCurrency(summary['saldoTersedia'] ?? 0), Colors.green)),
                      const SizedBox(width: 8),
                      Expanded(child: _statCard('Saldo Tertahan', _formatCurrency(summary['saldoTertahan'] ?? 0), Colors.orange)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(child: _statCard('Pendapatan Bersih', _formatCurrency(summary['pendapatanBersih'] ?? 0), Colors.blue)),
                      const SizedBox(width: 8),
                      Expanded(child: _statCard('Total Dicairkan', _formatCurrency(summary['totalDicairkan'] ?? 0), Colors.indigo)),
                    ],
                  ),
                  const Divider(height: 24),
                  Text('Ajukan Pencairan Dana', style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  TextField(controller: jumlahCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Nominal Pencairan (Rp)')),
                  const SizedBox(height: 8),
                  TextField(controller: bankCtrl, decoration: const InputDecoration(labelText: 'Nama Bank / E-Wallet')),
                  const SizedBox(height: 8),
                  TextField(controller: rekCtrl, decoration: const InputDecoration(labelText: 'Nomor Rekening')),
                  const SizedBox(height: 8),
                  TextField(controller: namaCtrl, decoration: const InputDecoration(labelText: 'Atas Nama')),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () async {
                        final j = double.tryParse(jumlahCtrl.text.trim()) ?? 0;
                        if (j <= 0 || bankCtrl.text.trim().isEmpty || rekCtrl.text.trim().isEmpty || namaCtrl.text.trim().isEmpty) {
                          ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Lengkapi data pencairan terlebih dahulu.')));
                          return;
                        }
                        try {
                          await ApiService.requestPayout(
                            jumlah: j,
                            bankName: bankCtrl.text.trim(),
                            accountNumber: rekCtrl.text.trim(),
                            accountHolder: namaCtrl.text.trim(),
                          );
                          if (!ctx.mounted) return;
                          Navigator.pop(ctx);
                          if (!mounted) return;
                          ScaffoldMessenger.of(this.context).showSnackBar(
                            const SnackBar(content: Text('Pengajuan pencairan terkirim ke Super Admin!'), backgroundColor: AppTheme.success),
                          );
                        } catch (e) {
                          if (!mounted) return;
                          ScaffoldMessenger.of(this.context).showSnackBar(
                            SnackBar(content: Text('Gagal mengajukan pencairan: $e'), backgroundColor: AppTheme.error),
                          );
                        }
                      },
                      style: FilledButton.styleFrom(backgroundColor: AppTheme.primary, padding: const EdgeInsets.symmetric(vertical: 14)),
                      child: const Text('Ajukan Pencairan'),
                    ),
                  ),
                  if (payouts.isNotEmpty) ...[
                    const Divider(height: 24),
                    Text('Riwayat Pencairan Terakhir', style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 6),
                    ...payouts.take(5).map((p) {
                      final m = p as Map<String, dynamic>;
                      return ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text('${_formatCurrency(m['jumlah'] ?? 0)} • ${m['bank_name']}'),
                        subtitle: Text('Status: ${m['status']} ${m['transfer_reference'] != null ? '• Ref: ${m['transfer_reference']}' : ''}'),
                      );
                    }),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

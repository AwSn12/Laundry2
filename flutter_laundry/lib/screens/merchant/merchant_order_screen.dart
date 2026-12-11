import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import '../../core/theme/app_theme.dart';
import '../../data/models/order_model.dart';
import '../../data/services/api_service.dart';

class MerchantOrderScreen extends StatefulWidget {
  const MerchantOrderScreen({super.key});

  @override
  State<MerchantOrderScreen> createState() => _MerchantOrderScreenState();
}

class _MerchantOrderScreenState extends State<MerchantOrderScreen> {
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
      final orders = await ApiService.getMerchantOrders();
      if (mounted) {
        setState(() {
          _orders = orders;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isLoading = false);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  Future<void> _updateStatus(int id, String status, {String? keterangan}) async {
    try {
      await ApiService.updateMerchantOrderStatus(id, status, keterangan: keterangan);
      _fetchOrders();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 4,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Kelola Pesanan'),
          backgroundColor: AppTheme.primary,
          foregroundColor: Colors.white,
          bottom: const TabBar(
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white54,
            indicatorColor: Colors.white,
            tabs: [
              Tab(text: 'Baru'),
              Tab(text: 'Diproses'),
              Tab(text: 'Selesai'),
              Tab(text: 'Ditolak'),
            ],
          ),
        ),
        body: _isLoading
            ? const Center(child: CircularProgressIndicator())
            : TabBarView(
                children: [
                  _buildList(_orders.where((o) => o.statusOrder == 'menunggu konfirmasi merchant').toList(), true),
                  _buildList(_orders.where((o) => ['menunggu pickup', 'dijemput kurir', 'diterima laundry', 'sedang dicuci', 'sedang dikeringkan', 'sedang disetrika', 'siap dikirim', 'dalam pengantaran'].contains(o.statusOrder)).toList(), false),
                  _buildList(_orders.where((o) => ['selesai', 'selesai diterima'].contains(o.statusOrder)).toList(), false),
                  _buildList(_orders.where((o) => ['ditolak merchant', 'dibatalkan'].contains(o.statusOrder)).toList(), false),
                ],
              ),
      ),
    );
  }

  Widget _buildList(List<OrderModel> list, bool isBaru) {
    if (list.isEmpty) return const Center(child: Text('Tidak ada pesanan.'));
    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: list.length,
      itemBuilder: (ctx, i) {
        final order = list[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 12),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('#${order.kodeOrder} - ${order.statusOrder.toUpperCase()}', style: GoogleFonts.inter(fontWeight: FontWeight.bold, color: AppTheme.primary)),
                const SizedBox(height: 8),
                Text('Layanan: ${order.layanan?.namaLayanan ?? '-'}'),
                Text('Total: Rp ${NumberFormat('#,###').format(order.totalBayar)}'),
                const SizedBox(height: 12),
                if (order.statusOrder == 'menunggu konfirmasi merchant')
                  Row(
                    children: [
                      Expanded(
                        child: ElevatedButton(
                          onPressed: () => _updateStatus(order.idOrder, 'menunggu pickup'),
                          style: ElevatedButton.styleFrom(backgroundColor: AppTheme.success),
                          child: const Text('Terima', style: TextStyle(color: Colors.white)),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: ElevatedButton(
                          onPressed: () => _updateStatus(order.idOrder, 'ditolak merchant'),
                          style: ElevatedButton.styleFrom(backgroundColor: AppTheme.error),
                          child: const Text('Tolak', style: TextStyle(color: Colors.white)),
                        ),
                      ),
                    ],
                  )
                else if (order.statusOrder == 'menunggu pickup')
                  const Text('Menunggu kurir mengambil pesanan dari pelanggan.', style: TextStyle(color: Colors.orange))
                else if (order.statusOrder == 'dijemput kurir')
                  const Text('Kurir sedang mengantar pesanan ke laundry.', style: TextStyle(color: Colors.orange))
                else if (order.statusOrder == 'diterima laundry')
                  ElevatedButton(
                    onPressed: () => _updateStatus(order.idOrder, 'sedang dicuci'),
                    child: const Text('Mulai Cuci'),
                  )
                else if (order.statusOrder == 'sedang dicuci')
                  ElevatedButton(
                    onPressed: () => _updateStatus(order.idOrder, 'sedang dikeringkan'),
                    child: const Text('Mulai Keringkan'),
                  )
                else if (order.statusOrder == 'sedang dikeringkan')
                  ElevatedButton(
                    onPressed: () => _updateStatus(order.idOrder, 'sedang disetrika'),
                    child: const Text('Mulai Setrika'),
                  )
                else if (order.statusOrder == 'sedang disetrika')
                  ElevatedButton(
                    onPressed: () => _updateStatus(order.idOrder, 'siap dikirim', keterangan: 'Laundry selesai diproses dan siap dijemput kurir untuk diantar ke pelanggan.'),
                    child: const Text('Tandai Siap Dikirim'),
                  )
                else if (order.statusOrder == 'siap dikirim')
                  const Text('Menunggu kurir mengambil pesanan.', style: TextStyle(color: Colors.orange)),
              ],
            ),
          ),
        );
      },
    );
  }
}

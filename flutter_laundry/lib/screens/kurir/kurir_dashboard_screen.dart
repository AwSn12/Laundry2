import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:geocoding/geocoding.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/haversine_util.dart';
import '../../providers/auth_provider.dart';
import '../../providers/order_provider.dart';
import '../../providers/maps_provider.dart';
import '../../data/models/order_model.dart';
import '../../data/services/api_service.dart';
import '../widgets/order_detail_sheet.dart';

class KurirDashboardScreen extends StatefulWidget {
  const KurirDashboardScreen({super.key});

  @override
  State<KurirDashboardScreen> createState() => _KurirDashboardScreenState();
}

class _KurirDashboardScreenState extends State<KurirDashboardScreen> {
  bool _isOnline = true;
  bool _isTogglingAvailability = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<OrderProvider>().fetchOrders();
      _loadAvailability();
    });
  }

  Future<void> _loadAvailability() async {
    try {
      final online = await ApiService.getKurirAvailability();
      if (mounted) setState(() => _isOnline = online);
    } catch (_) {}
  }

  Future<void> _toggleAvailability(bool val) async {
    setState(() => _isTogglingAvailability = true);
    try {
      final updated = await ApiService.setKurirAvailability(val);
      if (mounted) {
        setState(() => _isOnline = updated);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(updated ? 'Status Kurir: ONLINE (siap terima tugas)' : 'Status Kurir: OFFLINE'),
            backgroundColor: updated ? AppTheme.success : AppTheme.textMid,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal ubah status: $e'), backgroundColor: AppTheme.error),
        );
      }
    } finally {
      if (mounted) setState(() => _isTogglingAvailability = false);
    }
  }

  Future<void> _claimOrder(OrderModel order) async {
    try {
      await ApiService.claimKurirOrder(order.idOrder);
      if (!mounted) return;
      await context.read<OrderProvider>().fetchOrders();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Tugas #${order.kodeOrder} berhasil diambil!'), backgroundColor: AppTheme.success),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Gagal mengambil tugas: $e'), backgroundColor: AppTheme.error),
      );
    }
  }

  Future<void> _rejectOrder(OrderModel order) async {
    try {
      await ApiService.rejectKurirOrder(order.idOrder, alasan: 'Ditolak kurir dari dashboard');
      if (!mounted) return;
      await context.read<OrderProvider>().fetchOrders();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Tugas #${order.kodeOrder} ditolak.'), backgroundColor: AppTheme.textMid),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Gagal menolak tugas: $e'), backgroundColor: AppTheme.error),
      );
    }
  }

  Future<void> _showTripHistorySheet() async {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => FutureBuilder<Map<String, dynamic>>(
        future: ApiService.getKurirHistory(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const SizedBox(height: 260, child: Center(child: CircularProgressIndicator()));
          }
          if (snap.hasError) {
            return SizedBox(height: 200, child: Center(child: Text('Gagal memuat riwayat: ${snap.error}')));
          }
          final data = snap.data ?? {};
          final summary = (data['summary'] as Map<String, dynamic>?) ?? {};
          final trips = (data['trips'] as List<dynamic>?) ?? [];
          return DraggableScrollableSheet(
            expand: false,
            initialChildSize: 0.7,
            maxChildSize: 0.9,
            builder: (_, ctrl) => Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Riwayat Perjalanan Kurir', style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w900)),
                  const SizedBox(height: 8),
                  Text(
                    'Total: ${summary['totalTrips'] ?? 0} trip • Selesai: ${summary['completedTrips'] ?? 0} • Est. Ongkir: Rp ${NumberFormat('#,###').format(summary['totalOngkir'] ?? 0)}',
                    style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textMid, fontWeight: FontWeight.w600),
                  ),
                  const Divider(height: 24),
                  Expanded(
                    child: trips.isEmpty
                        ? const Center(child: Text('Belum ada riwayat perjalanan.'))
                        : ListView.builder(
                            controller: ctrl,
                            itemCount: trips.length,
                            itemBuilder: (_, i) {
                              final t = trips[i] as Map<String, dynamic>;
                              return ListTile(
                                contentPadding: EdgeInsets.zero,
                                leading: const Icon(Icons.local_shipping_outlined, color: AppTheme.primary),
                                title: Text('#${t['kode_order']} • ${(t['status_order'] ?? '').toString().toUpperCase()}', style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 13)),
                                subtitle: Text('${t['alamat_pickup'] ?? '-'}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11)),
                                trailing: Text('Rp ${NumberFormat('#,###').format(t['ongkir'] ?? 0)}', style: GoogleFonts.inter(fontWeight: FontWeight.w800, color: AppTheme.success, fontSize: 12)),
                              );
                            },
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

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final orderProv = context.watch<OrderProvider>();

    final relevantStatuses = ['menunggu pickup', 'dijemput kurir', 'sedang dicuci', 'sedang dikeringkan', 'sedang disetrika', 'siap dikirim', 'dalam pengantaran', 'selesai', 'selesai diterima'];
    final orders = orderProv.orders.where((o) => relevantStatuses.contains(o.statusOrder)).toList();
    final pickupCount = orders.where((o) => o.statusOrder == 'menunggu pickup').length;
    final deliveryCount = orders.where((o) => o.statusOrder == 'siap dikirim' || o.statusOrder == 'dalam pengantaran').length;
    final selesaiCount = orders.where((o) => o.statusOrder == 'selesai' || o.statusOrder == 'selesai diterima').length;

    return Scaffold(
      backgroundColor: AppTheme.bgLight,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        title: RichText(
          text: TextSpan(
            style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w900, color: AppTheme.textDark),
            children: const [
              TextSpan(text: 'Kurir '),
              TextSpan(text: 'Dashboard', style: TextStyle(color: AppTheme.primary)),
            ],
          ),
        ),
        actions: [
          IconButton(icon: const Icon(Icons.history, color: AppTheme.primary), tooltip: 'Riwayat Trip', onPressed: _showTripHistorySheet),
          IconButton(icon: const Icon(Icons.refresh, color: AppTheme.textMid), onPressed: () => context.read<OrderProvider>().fetchOrders()),
          PopupMenuButton(
            icon: CircleAvatar(
              backgroundColor: AppTheme.primary,
              radius: 16,
              child: Text(auth.user?.initials ?? 'KR', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: Colors.white)),
            ),
            itemBuilder: (_) => [
              PopupMenuItem(
                onTap: () async {
                  await context.read<AuthProvider>().logout();
                  if (context.mounted) context.go('/');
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
      body: RefreshIndicator(
        onRefresh: () => context.read<OrderProvider>().fetchOrders(),
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Courier ID Card
                    Container(
                      padding: const EdgeInsets.all(20),
                      decoration: const BoxDecoration(color: Color(0xFF0F172A), borderRadius: BorderRadius.all(Radius.circular(20))),
                      child: Row(
                        children: [
                          Container(
                            width: 48, height: 48,
                            decoration: BoxDecoration(color: AppTheme.primary, borderRadius: BorderRadius.circular(14)),
                            child: const Icon(Icons.delivery_dining, color: Colors.white, size: 26),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('COURIER MODE', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: Colors.white38, letterSpacing: 2)),
                                Text(auth.user?.nama ?? 'Kurir', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w800, color: Colors.white)),
                                Text('Drive. Pickup. Deliver.', style: GoogleFonts.inter(fontSize: 11, color: Colors.white54, fontStyle: FontStyle.italic)),
                              ],
                            ),
                          ),
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _isOnline ? 'ONLINE' : 'OFFLINE',
                                style: GoogleFonts.inter(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                  color: _isOnline ? AppTheme.success : Colors.white54,
                                ),
                              ),
                              Switch(
                                value: _isOnline,
                                activeThumbColor: AppTheme.success,
                                onChanged: _isTogglingAvailability ? null : _toggleAvailability,
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),

                    // Stats
                    Row(
                      children: [
                        Expanded(
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: AppTheme.border)),
                            child: Column(
                              children: [
                                Text('$pickupCount', style: GoogleFonts.inter(fontSize: 24, fontWeight: FontWeight.w900, color: const Color(0xFFEA580C))),
                                const SizedBox(height: 4),
                                Text('Pickup Hari Ini', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w600, color: AppTheme.textMid), textAlign: TextAlign.center),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: AppTheme.border)),
                            child: Column(
                              children: [
                                Text('$deliveryCount', style: GoogleFonts.inter(fontSize: 24, fontWeight: FontWeight.w900, color: AppTheme.primary)),
                                const SizedBox(height: 4),
                                Text('Delivery Hari Ini', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w600, color: AppTheme.textMid), textAlign: TextAlign.center),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Container(
                            padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: AppTheme.border)),
                            child: Column(
                              children: [
                                Text('$selesaiCount', style: GoogleFonts.inter(fontSize: 24, fontWeight: FontWeight.w900, color: AppTheme.success)),
                                const SizedBox(height: 4),
                                Text('Selesai Hari Ini', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w600, color: AppTheme.textMid), textAlign: TextAlign.center),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),

                    // ─── KURIR LOKASI PANEL (Realtime Tracking) ──────────────
                    const _KurirLokasiPanel(),
                    const SizedBox(height: 20),

                    Row(
                      children: [
                        const Icon(Icons.navigation, color: AppTheme.primary, size: 20),
                        const SizedBox(width: 8),
                        Text('Tugas Aktif', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w900, color: AppTheme.textDark)),
                      ],
                    ),
                    const SizedBox(height: 12),
                  ],
                ),
              ),
            ),

            if (orderProv.isLoading)
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.all(40),
                  child: Column(
                    children: [
                      ...[1, 2].map((_) => Container(margin: const EdgeInsets.only(bottom: 12), height: 200, decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(20)))),
                    ],
                  ),
                ),
              )
            else if (orders.isEmpty)
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: 48),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: AppTheme.border)),
                    child: Column(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(20),
                          decoration: const BoxDecoration(color: AppTheme.bgLight, shape: BoxShape.circle),
                          child: const Icon(Icons.check_circle_outline, size: 40, color: AppTheme.textLight),
                        ),
                        const SizedBox(height: 16),
                        Text('Semua Tugas Selesai!', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w900, color: AppTheme.textDark)),
                        const SizedBox(height: 8),
                        Text('Waktunya istirahat sejenak.', style: GoogleFonts.inter(fontSize: 13, color: AppTheme.textMid, fontStyle: FontStyle.italic)),
                      ],
                    ),
                  ),
                ),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (context, index) => _KurirOrderCard(
                      order: orders[index],
                      onClaim: () => _claimOrder(orders[index]),
                      onReject: () => _rejectOrder(orders[index]),
                      onUpdate: (status, ket) => context.read<OrderProvider>().updateStatus(orders[index].idOrder, status, keterangan: ket),
                    ),
                    childCount: orders.length,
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

// ─── Order Card dengan Peta Rute Rumah Pelanggan & Wajib Foto Bukti ──────────
class _KurirOrderCard extends StatelessWidget {
  final OrderModel order;
  final VoidCallback onClaim;
  final VoidCallback onReject;
  final void Function(String status, String ket) onUpdate;

  const _KurirOrderCard({
    required this.order,
    required this.onClaim,
    required this.onReject,
    required this.onUpdate,
  });

  @override
  Widget build(BuildContext context) {
    final isPickup = order.statusOrder.contains('pickup') || order.statusOrder == 'dijemput kurir';
    final isActiveTask = ['menunggu pickup', 'dijemput kurir', 'siap dikirim', 'dalam pengantaran'].contains(order.statusOrder);
    final mapsProvider = context.watch<MapsProvider>();

    final double? destLat = isPickup ? order.pickupLatitude : (order.deliveryLatitude ?? order.pickupLatitude);
    final double? destLng = isPickup ? order.pickupLongitude : (order.deliveryLongitude ?? order.pickupLongitude);
    final LatLng? customerPoint = (destLat != null && destLng != null && destLat != 0 && destLng != 0)
        ? LatLng(destLat, destLng)
        : null;
    final LatLng? mitraPoint = (order.mitra?.latitude != null && order.mitra?.longitude != null && order.mitra!.latitude != 0 && order.mitra!.longitude != 0)
        ? LatLng(order.mitra!.latitude!, order.mitra!.longitude!)
        : null;
    final LatLng? kurirPoint = (mapsProvider.kurirLat != null && mapsProvider.kurirLng != null)
        ? LatLng(mapsProvider.kurirLat!, mapsProvider.kurirLng!)
        : null;
    final LatLng mapCenter = customerPoint ?? kurirPoint ?? mitraPoint ?? const LatLng(-6.2804, 107.1623);

    final List<LatLng> routePoints = [];
    if (kurirPoint != null) routePoints.add(kurirPoint);
    if (customerPoint != null) routePoints.add(customerPoint);
    if (mitraPoint != null && order.statusOrder == 'dijemput kurir') routePoints.add(mitraPoint);

    String? jarakKeRumah;
    if (kurirPoint != null && customerPoint != null) {
      final km = HaversineUtil.hitungJarak(
        lat1: kurirPoint.latitude,
        lon1: kurirPoint.longitude,
        lat2: customerPoint.latitude,
        lon2: customerPoint.longitude,
      );
      jarakKeRumah = HaversineUtil.formatJarak(km);
    }

    return GestureDetector(
      onTap: () => showOrderDetailSheet(context, order),
      child: Container(
        margin: const EdgeInsets.only(bottom: 14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: AppTheme.border),
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 10)],
        ),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Order Header
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(color: const Color(0xFF0F172A), borderRadius: BorderRadius.circular(6)),
                              child: Text('ORD-#${order.kodeOrder}', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: Colors.white).copyWith(fontFamily: 'monospace')),
                            ),
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: isPickup ? const Color(0xFFFFF7ED) : const Color(0xFFEFF6FF),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                order.statusOrder.toUpperCase(),
                                style: GoogleFonts.inter(fontSize: 9, fontWeight: FontWeight.w800, color: isPickup ? const Color(0xFFEA580C) : AppTheme.primary),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(order.layanan?.namaLayanan ?? '-', style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w900, color: AppTheme.textDark)),
                        Row(
                          children: [
                            const Icon(Icons.access_time, size: 12, color: AppTheme.primary),
                            const SizedBox(width: 4),
                            Text('${order.jamPickup} WIB • ${order.user?.nama ?? "Pelanggan"}', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700, color: AppTheme.primary)),
                          ],
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: isPickup ? const Color(0xFFFFF7ED) : const Color(0xFFEFF6FF),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Icon(
                      isPickup ? Icons.inventory_2_outlined : Icons.local_shipping_outlined,
                      color: isPickup ? const Color(0xFFEA580C) : AppTheme.primary,
                      size: 24,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              const Divider(height: 1),
              const SizedBox(height: 14),

              // Address & Customer
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.location_on, size: 16, color: Colors.red),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          isPickup ? 'ALAMAT PENJEMPUTAN (RUMAH PELANGGAN)' : 'ALAMAT PENGANTARAN (RUMAH PELANGGAN)',
                          style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: AppTheme.textLight, letterSpacing: 1.2),
                        ),
                        Text(
                          isPickup ? order.alamatPickup : order.alamatDelivery,
                          style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textMid, fontStyle: FontStyle.italic),
                        ),
                      ],
                    ),
                  ),
                ],
              ),

              // Embedded Mini Map ke Rumah Pelanggan untuk tugas aktif
              if (isActiveTask) ...[
                const SizedBox(height: 14),
                ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: SizedBox(
                    height: 170,
                    child: Stack(
                      children: [
                        FlutterMap(
                          options: MapOptions(
                            initialCenter: mapCenter,
                            initialZoom: 14.5,
                          ),
                          children: [
                            TileLayer(
                              urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                              userAgentPackageName: 'com.ravlaundry.app',
                            ),
                            if (routePoints.length >= 2)
                              PolylineLayer(
                                polylines: [
                                  Polyline(points: routePoints, strokeWidth: 4, color: AppTheme.primary),
                                ],
                              ),
                            MarkerLayer(
                              markers: [
                                if (customerPoint != null)
                                  Marker(
                                    point: customerPoint,
                                    width: 86,
                                    height: 58,
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(color: Colors.red.shade600, borderRadius: BorderRadius.circular(6)),
                                          child: Text('Pelanggan', style: GoogleFonts.inter(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w800)),
                                        ),
                                        const Icon(Icons.home_rounded, color: Colors.red, size: 30),
                                      ],
                                    ),
                                  ),
                                if (mitraPoint != null)
                                  Marker(
                                    point: mitraPoint,
                                    width: 70,
                                    height: 58,
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(color: AppTheme.success, borderRadius: BorderRadius.circular(6)),
                                          child: Text('Laundry', style: GoogleFonts.inter(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w800)),
                                        ),
                                        const Icon(Icons.store_rounded, color: AppTheme.success, size: 28),
                                      ],
                                    ),
                                  ),
                                if (kurirPoint != null)
                                  Marker(
                                    point: kurirPoint,
                                    width: 44,
                                    height: 44,
                                    child: Container(
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        color: AppTheme.primary,
                                        border: Border.all(color: Colors.white, width: 2),
                                      ),
                                      child: const Icon(Icons.delivery_dining, color: Colors.white, size: 22),
                                    ),
                                  ),
                              ],
                            ),
                          ],
                        ),
                        Positioned(
                          top: 8,
                          left: 8,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: const Color(0xFF0F172A).withValues(alpha: 0.85),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              jarakKeRumah != null ? '📍 $jarakKeRumah ke rumah pelanggan' : '📍 Peta lokasi pelanggan',
                              style: GoogleFonts.inter(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],

              const SizedBox(height: 16),

              // Action Buttons (dengan syarat wajib foto bukti saat Jemput & Selesai Antar)
              SizedBox(width: double.infinity, child: _buildActionButton(context, order, customerPoint)),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _launchMaps(BuildContext context, String address, LatLng? coords) async {
    final dest = coords != null ? '${coords.latitude},${coords.longitude}' : Uri.encodeComponent(address);
    final url = Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$dest');

    try {
      if (await canLaunchUrl(url)) {
        await launchUrl(url, mode: LaunchMode.externalApplication);
      } else {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Gagal membuka Google Maps'), backgroundColor: AppTheme.error),
          );
        }
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Gagal membuka Google Maps'), backgroundColor: AppTheme.error),
        );
      }
    }
  }

  // Dialog wajib foto bukti sebelum konfirmasi jemput / selesai antar (upload permanen ke backend)
  Future<void> _showPhotoProofDialog({
    required BuildContext context,
    required String tipe,
    required String title,
    required String subtitle,
    required String confirmLabel,
    required Color confirmColor,
    required String nextStatus,
    required String baseKeterangan,
  }) async {
    final picker = ImagePicker();
    XFile? pickedImage;
    bool isUploading = false;

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Padding(
              padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(color: confirmColor.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
                        child: Icon(Icons.camera_alt_rounded, color: confirmColor, size: 22),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(title, style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w900, color: AppTheme.textDark)),
                            Text(subtitle, style: GoogleFonts.inter(fontSize: 12, color: AppTheme.textMid)),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // Preview foto atau box wajib foto
                  if (pickedImage != null)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(16),
                      child: Image.file(
                        File(pickedImage!.path),
                        height: 200,
                        width: double.infinity,
                        fit: BoxFit.cover,
                      ),
                    )
                  else
                    Container(
                      height: 150,
                      width: double.infinity,
                      decoration: BoxDecoration(
                        color: AppTheme.bgLight,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: AppTheme.border, style: BorderStyle.solid),
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const Icon(Icons.add_a_photo_outlined, size: 36, color: AppTheme.textLight),
                          const SizedBox(height: 8),
                          Text('Wajib ambil foto bukti terlebih dahulu', style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w700, color: AppTheme.textMid)),
                          Text('Agar transaksi aman & terverifikasi', style: GoogleFonts.inter(fontSize: 11, color: AppTheme.textLight)),
                        ],
                      ),
                    ),

                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () async {
                            final img = await picker.pickImage(source: ImageSource.camera, imageQuality: 70);
                            if (img != null) setSheetState(() => pickedImage = img);
                          },
                          icon: const Icon(Icons.camera_alt, size: 18),
                          label: const Text('Ambil Foto'),
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () async {
                            final img = await picker.pickImage(source: ImageSource.gallery, imageQuality: 70);
                            if (img != null) setSheetState(() => pickedImage = img);
                          },
                          icon: const Icon(Icons.photo_library_outlined, size: 18),
                          label: const Text('Dari Galeri'),
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: (pickedImage == null || isUploading)
                          ? null
                          : () async {
                              setSheetState(() => isUploading = true);
                              try {
                                final bytes = await pickedImage!.readAsBytes();
                                final b64 = base64Encode(bytes);
                                final uploaded = await ApiService.uploadOrderProof(
                                  orderId: order.idOrder,
                                  tipe: tipe,
                                  imageBase64: b64,
                                  mimeType: 'image/jpeg',
                                );
                                final proofUrl = uploaded['url'] ?? '';
                                if (!sheetCtx.mounted) return;
                                Navigator.of(sheetCtx).pop();
                                onUpdate(nextStatus, '$baseKeterangan [Bukti Foto: $proofUrl]');
                              } catch (e) {
                                setSheetState(() => isUploading = false);
                                if (!context.mounted) return;
                                ScaffoldMessenger.of(context).showSnackBar(
                                  SnackBar(
                                    content: Text('Upload foto bukti gagal: $e'),
                                    backgroundColor: AppTheme.error,
                                  ),
                                );
                              }
                            },
                      icon: isUploading
                          ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                          : const Icon(Icons.verified, size: 18),
                      label: Text(
                        isUploading
                            ? 'Mengunggah Foto Bukti...'
                            : pickedImage == null
                                ? 'Foto Bukti Wajib Diambil Dulu'
                                : confirmLabel,
                        style: GoogleFonts.inter(fontWeight: FontWeight.w800),
                      ),
                      style: FilledButton.styleFrom(
                        backgroundColor: confirmColor,
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildActionButton(BuildContext context, OrderModel order, LatLng? customerPoint) {
    // Jika tugas belum diklaim kurir, tampilkan tombol Ambil Tugas / Tolak terlebih dahulu
    if (order.idKurir == null && ['menunggu pickup', 'siap dikirim'].contains(order.statusOrder)) {
      return Row(
        children: [
          Expanded(
            flex: 2,
            child: FilledButton.icon(
              onPressed: onClaim,
              icon: const Icon(Icons.assignment_turned_in_outlined, size: 18),
              label: const Text('Ambil Tugas'),
              style: FilledButton.styleFrom(
                backgroundColor: AppTheme.primary,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 1,
            child: OutlinedButton.icon(
              onPressed: onReject,
              icon: const Icon(Icons.close, size: 18),
              label: const Text('Tolak'),
              style: OutlinedButton.styleFrom(
                foregroundColor: AppTheme.error,
                side: const BorderSide(color: AppTheme.error),
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ),
        ],
      );
    }

    Widget actionBtn;
    String targetAddress = '';

    switch (order.statusOrder) {
      case 'menunggu pickup':
        targetAddress = order.alamatPickup;
        actionBtn = FilledButton.icon(
          onPressed: () => _showPhotoProofDialog(
            context: context,
            tipe: 'pickup',
            title: 'Foto Bukti Jemput Pakaian',
            subtitle: 'Foto pakaian/kantong laundry pelanggan sebelum dijemput.',
            confirmLabel: 'Konfirmasi Jemput Pakaian',
            confirmColor: const Color(0xFFEA580C),
            nextStatus: 'dijemput kurir',
            baseKeterangan: 'Kurir sudah menjemput pakaian dari rumah pelanggan.',
          ),
          icon: const Icon(Icons.camera_alt_rounded, size: 18),
          label: const Text('Jemput + Foto'),
          style: FilledButton.styleFrom(backgroundColor: const Color(0xFFEA580C), padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
        );
        break;
      case 'dijemput kurir':
        return FilledButton.icon(
          onPressed: () => onUpdate('diterima laundry', 'Pakaian telah sampai di workshop dan siap diproses.'),
          icon: const Icon(Icons.store, size: 18),
          label: const Text('Serahkan ke Laundry'),
          style: FilledButton.styleFrom(backgroundColor: AppTheme.primary, padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
        );
      case 'siap dikirim':
        targetAddress = order.alamatDelivery;
        actionBtn = FilledButton.icon(
          onPressed: () => onUpdate('dalam pengantaran', 'Laundry bersih Anda sedang dalam perjalanan ke alamat tujuan.'),
          icon: const Icon(Icons.local_shipping, size: 18),
          label: const Text('Ambil & Antar'),
          style: FilledButton.styleFrom(backgroundColor: const Color(0xFF4F46E5), padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
        );
        break;
      case 'dalam pengantaran':
        targetAddress = order.alamatDelivery;
        actionBtn = FilledButton.icon(
          onPressed: () => _showPhotoProofDialog(
            context: context,
            tipe: 'delivery',
            title: 'Foto Bukti Pengantaran',
            subtitle: 'Foto penyerahan paket laundry di rumah pelanggan.',
            confirmLabel: 'Konfirmasi Selesai Diantar',
            confirmColor: AppTheme.success,
            nextStatus: 'selesai diterima',
            baseKeterangan: 'Pesanan telah selesai diantar dan diterima pelanggan.',
          ),
          icon: const Icon(Icons.camera_alt_rounded, size: 18),
          label: const Text('Selesai + Foto'),
          style: FilledButton.styleFrom(backgroundColor: AppTheme.success, padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
        );
        break;
      default:
        return const SizedBox();
    }

    if (targetAddress.isEmpty) return actionBtn;

    return Row(
      children: [
        Expanded(
          flex: 1,
          child: OutlinedButton.icon(
            onPressed: () => _launchMaps(context, targetAddress, customerPoint),
            icon: const Icon(Icons.navigation_outlined, size: 18),
            label: const Text('Navigasi'),
            style: OutlinedButton.styleFrom(
              padding: const EdgeInsets.symmetric(vertical: 14),
              foregroundColor: AppTheme.primary,
              side: const BorderSide(color: AppTheme.primary),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          flex: 1,
          child: actionBtn,
        ),
      ],
    );
  }
}

// ─── Panel Lokasi Kurir — Realtime Tracking ──────────────────────────────────
class _KurirLokasiPanel extends StatefulWidget {
  const _KurirLokasiPanel();

  @override
  State<_KurirLokasiPanel> createState() => _KurirLokasiPanelState();
}

class _KurirLokasiPanelState extends State<_KurirLokasiPanel> {
  // ── Tracking State ──────────────────────────────────────────
  bool _isTracking = false;
  Timer? _trackingTimer;
  double? _lastLat;
  double? _lastLng;
  String? _lastAddress;
  DateTime? _lastUpdated;
  bool _isSending = false;

  // ── Manual/Preset State ─────────────────────────────────────
  final _latCtrl = TextEditingController(text: '-6.2700');
  final _lngCtrl = TextEditingController(text: '107.1500');
  bool _expandedManual = false;

  @override
  void dispose() {
    _stopTracking();
    _latCtrl.dispose();
    _lngCtrl.dispose();
    super.dispose();
  }

  // ── Permission helper ─────────────────────────────────────────
  Future<bool> _requestPermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      if (!mounted) return false;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text('GPS tidak aktif. Nyalakan lokasi di pengaturan.'),
          backgroundColor: AppTheme.error,
          behavior: SnackBarBehavior.floating,
          action: SnackBarAction(
            label: 'Buka',
            textColor: Colors.white,
            onPressed: () => Geolocator.openLocationSettings(),
          ),
        ),
      );
      return false;
    }

    LocationPermission permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        if (!mounted) return false;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Izin lokasi ditolak.'),
            backgroundColor: AppTheme.error,
            behavior: SnackBarBehavior.floating,
          ),
        );
        return false;
      }
    }

    if (permission == LocationPermission.deniedForever) {
      if (!mounted) return false;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text('Izin lokasi diblokir. Buka pengaturan aplikasi.'),
          backgroundColor: AppTheme.error,
          behavior: SnackBarBehavior.floating,
          action: SnackBarAction(
            label: 'Pengaturan',
            textColor: Colors.white,
            onPressed: () => Geolocator.openAppSettings(),
          ),
        ),
      );
      return false;
    }

    return true;
  }

  // ── Ambil & kirim satu lokasi GPS ─────────────────────────────
  Future<void> _fetchAndSendLocation() async {
    if (_isSending || !mounted) return;
    setState(() => _isSending = true);

    try {
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 15),
        ),
      );

      if (!mounted) return;

      // Reverse geocoding untuk alamat
      String address = '${position.latitude.toStringAsFixed(5)}, ${position.longitude.toStringAsFixed(5)}';
      try {
        final placemarks = await placemarkFromCoordinates(
          position.latitude,
          position.longitude,
        );
        if (placemarks.isNotEmpty) {
          final p = placemarks.first;
          final parts = <String>[];
          if (p.street != null && p.street!.isNotEmpty) parts.add(p.street!);
          if (p.subLocality != null && p.subLocality!.isNotEmpty) parts.add(p.subLocality!);
          if (p.locality != null && p.locality!.isNotEmpty) parts.add(p.locality!);
          if (parts.isNotEmpty) address = parts.join(', ');
        }
      } catch (_) {
        // Geocoding gagal — tetap gunakan koordinat
      }

      // Kirim ke backend
      if (!mounted) return;
      final mapsProvider = context.read<MapsProvider>();
      await mapsProvider.sendKurirLokasi(
        latitude: position.latitude,
        longitude: position.longitude,
      );

      if (!mounted) return;
      setState(() {
        _lastLat = position.latitude;
        _lastLng = position.longitude;
        _lastAddress = address;
        _lastUpdated = DateTime.now();
        _isSending = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() => _isSending = false);
        // Jika terjadi error saat tracking, hentikan tracking
        if (_isTracking) {
          _stopTracking();
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('GPS error, tracking dihentikan: ${e.toString().replaceAll('Exception: ', '')}'),
              backgroundColor: AppTheme.error,
              behavior: SnackBarBehavior.floating,
            ),
          );
        }
      }
    }
  }

  // ── Mulai Tracking Otomatis ────────────────────────────────────
  Future<void> _startTracking() async {
    final ok = await _requestPermission();
    if (!ok || !mounted) return;

    setState(() => _isTracking = true);

    // Langsung ambil lokasi pertama
    await _fetchAndSendLocation();

    // Ulangi setiap 8 detik
    _trackingTimer = Timer.periodic(const Duration(seconds: 8), (_) {
      if (mounted && _isTracking) _fetchAndSendLocation();
    });

    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('🟢 Tracking aktif! Lokasi diperbarui setiap 8 detik.'),
          backgroundColor: AppTheme.success,
          behavior: SnackBarBehavior.floating,
          duration: Duration(seconds: 3),
        ),
      );
    }
  }

  // ── Hentikan Tracking ──────────────────────────────────────────
  void _stopTracking() {
    _trackingTimer?.cancel();
    _trackingTimer = null;
    if (mounted) {
      setState(() {
        _isTracking = false;
        _isSending = false;
      });
    }
  }

  // ── Kirim Preset / Manual ──────────────────────────────────────
  Future<void> _sendManual() async {
    final lat = double.tryParse(_latCtrl.text);
    final lng = double.tryParse(_lngCtrl.text);
    if (lat == null || lng == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Latitude dan Longitude harus berupa angka.'),
          backgroundColor: AppTheme.error,
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }
    final messenger = ScaffoldMessenger.of(context);
    final mapsProvider = context.read<MapsProvider>();
    final ok = await mapsProvider.sendKurirLokasi(latitude: lat, longitude: lng);
    if (!mounted) return;
    if (ok) {
      setState(() {
        _lastLat = lat;
        _lastLng = lng;
        _lastAddress = 'Lokasi manual: $lat, $lng';
        _lastUpdated = DateTime.now();
      });
    }
    messenger.showSnackBar(
      SnackBar(
        content: Text(ok ? '📍 Lokasi manual berhasil dikirim!' : (mapsProvider.error ?? 'Gagal kirim lokasi')),
        backgroundColor: ok ? AppTheme.success : AppTheme.error,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: _isTracking ? AppTheme.success : AppTheme.border,
          width: _isTracking ? 2 : 1,
        ),
      ),
      child: Column(
        children: [
          // ── Header ──────────────────────────────────────────────
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: _isTracking ? const Color(0xFFECFDF5) : Colors.white,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: _isTracking ? AppTheme.success : const Color(0xFFEFF6FF),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    _isTracking ? Icons.my_location : Icons.location_on_outlined,
                    color: _isTracking ? Colors.white : AppTheme.primary,
                    size: 20,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'GPS Tracking Kurir',
                        style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w900, color: AppTheme.textDark),
                      ),
                      Text(
                        _isTracking
                            ? '🟢 Tracking aktif — update otomatis setiap 8 detik'
                            : 'Kirim posisi GPS ke sistem secara otomatis',
                        style: GoogleFonts.inter(
                          fontSize: 11,
                          color: _isTracking ? AppTheme.success : AppTheme.textMid,
                          fontWeight: _isTracking ? FontWeight.w600 : FontWeight.w400,
                        ),
                      ),
                    ],
                  ),
                ),
                if (_isSending)
                  const SizedBox(
                    width: 16, height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2, color: AppTheme.success),
                  ),
              ],
            ),
          ),

          const Divider(height: 1),

          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [

                // ── Status Lokasi Terakhir ────────────────────────────
                if (_lastLat != null) ...[
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0F172A),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(Icons.location_on, color: AppTheme.success, size: 14),
                            const SizedBox(width: 6),
                            Text(
                              'POSISI TERAKHIR',
                              style: GoogleFonts.inter(fontSize: 9, fontWeight: FontWeight.w800, color: Colors.white38, letterSpacing: 1.5),
                            ),
                            const Spacer(),
                            if (_lastUpdated != null)
                              Text(
                                DateFormat('HH:mm:ss').format(_lastUpdated!),
                                style: GoogleFonts.inter(fontSize: 10, color: Colors.white38),
                              ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          _lastAddress ?? '${_lastLat!.toStringAsFixed(6)}, ${_lastLng!.toStringAsFixed(6)}',
                          style: GoogleFonts.inter(fontSize: 12, color: Colors.white, fontWeight: FontWeight.w600),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Lat: ${_lastLat!.toStringAsFixed(6)}  |  Lng: ${_lastLng!.toStringAsFixed(6)}',
                          style: GoogleFonts.inconsolata(fontSize: 10, color: Colors.white54),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                ],

                // ── Tombol Mulai / Berhenti Tracking ─────────────────
                Row(
                  children: [
                    Expanded(
                      child: _isTracking
                          ? FilledButton.icon(
                              onPressed: () {
                                _stopTracking();
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                    content: Text('🔴 Tracking dihentikan.'),
                                    backgroundColor: AppTheme.error,
                                    behavior: SnackBarBehavior.floating,
                                    duration: Duration(seconds: 2),
                                  ),
                                );
                              },
                              icon: const Icon(Icons.stop_circle_outlined, size: 20),
                              label: Text('Berhenti Tracking', style: GoogleFonts.inter(fontWeight: FontWeight.w700)),
                              style: FilledButton.styleFrom(
                                backgroundColor: AppTheme.error,
                                padding: const EdgeInsets.symmetric(vertical: 14),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            )
                          : FilledButton.icon(
                              onPressed: _startTracking,
                              icon: const Icon(Icons.play_circle_outlined, size: 20),
                              label: Text('Mulai Tracking', style: GoogleFonts.inter(fontWeight: FontWeight.w700)),
                              style: FilledButton.styleFrom(
                                backgroundColor: AppTheme.success,
                                padding: const EdgeInsets.symmetric(vertical: 14),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              ),
                            ),
                    ),
                    if (_isTracking) ...[
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: _isSending ? null : _fetchAndSendLocation,
                        icon: const Icon(Icons.refresh, size: 16),
                        label: Text('Update', style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 12)),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppTheme.success,
                          side: const BorderSide(color: AppTheme.success),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  _isTracking
                      ? 'Tekan "Berhenti" untuk menghentikan tracking. Lokasi diperbarui otomatis.'
                      : 'Tekan "Mulai Tracking" untuk kirim lokasi GPS secara otomatis.',
                  style: GoogleFonts.inter(fontSize: 10, color: AppTheme.textLight),
                  textAlign: TextAlign.center,
                ),

                // ── Mode Manual / Preset (fallback) ──────────────────
                const SizedBox(height: 16),
                GestureDetector(
                  onTap: () => setState(() => _expandedManual = !_expandedManual),
                  child: Row(
                    children: [
                      const Expanded(child: Divider()),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                        child: Row(
                          children: [
                            Text(
                              'MODE MANUAL / DEMO',
                              style: GoogleFonts.inter(fontSize: 9, fontWeight: FontWeight.w800, color: AppTheme.textLight, letterSpacing: 1.5),
                            ),
                            const SizedBox(width: 4),
                            Icon(
                              _expandedManual ? Icons.keyboard_arrow_up : Icons.keyboard_arrow_down,
                              color: AppTheme.textLight,
                              size: 14,
                            ),
                          ],
                        ),
                      ),
                      const Expanded(child: Divider()),
                    ],
                  ),
                ),

                if (_expandedManual) ...[
                  const SizedBox(height: 12),

                  // Preset locations
                  Text('LOKASI PRESET (Area Cikarang)', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: AppTheme.textLight, letterSpacing: 1.5)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      _presetBtn('Cikarang Utara', -6.2641, 107.1480),
                      _presetBtn('Cikarang Pusat', -6.2890, 107.1555),
                      _presetBtn('Jababeka', -6.2804, 107.1623),
                      _presetBtn('Lippo Cikarang', -6.2520, 107.1390),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // Manual input
                  Text('INPUT KOORDINAT MANUAL', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: AppTheme.textLight, letterSpacing: 1.5)),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _latCtrl,
                          keyboardType: const TextInputType.numberWithOptions(signed: true, decimal: true),
                          decoration: const InputDecoration(
                            labelText: 'Latitude',
                            hintText: '-6.xxxx',
                            prefixIcon: Icon(Icons.north, size: 16, color: AppTheme.textLight),
                            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 14),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextFormField(
                          controller: _lngCtrl,
                          keyboardType: const TextInputType.numberWithOptions(signed: true, decimal: true),
                          decoration: const InputDecoration(
                            labelText: 'Longitude',
                            hintText: '107.xxxx',
                            prefixIcon: Icon(Icons.east, size: 16, color: AppTheme.textLight),
                            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 14),
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _sendManual,
                      icon: const Icon(Icons.send, size: 16),
                      label: Text('Kirim Lokasi Manual', style: GoogleFonts.inter(fontWeight: FontWeight.w700)),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppTheme.primary,
                        side: const BorderSide(color: AppTheme.primary),
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _presetBtn(String label, double lat, double lng) {
    return GestureDetector(
      onTap: () {
        _latCtrl.text = lat.toString();
        _lngCtrl.text = lng.toString();
      },
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: AppTheme.bgLight,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: AppTheme.border),
        ),
        child: Text(label, style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w600, color: AppTheme.textMid)),
      ),
    );
  }
}

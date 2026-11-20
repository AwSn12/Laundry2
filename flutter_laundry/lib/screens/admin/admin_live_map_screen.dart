import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../data/services/api_service.dart';

class AdminLiveMapScreen extends StatefulWidget {
  const AdminLiveMapScreen({super.key});

  @override
  State<AdminLiveMapScreen> createState() => _AdminLiveMapScreenState();
}

class _AdminLiveMapScreenState extends State<AdminLiveMapScreen> {
  Timer? _timer;
  List<dynamic> _kurirs = [];
  List<dynamic> _merchants = [];
  bool _isLoading = true;
  final MapController _mapCtrl = MapController();

  @override
  void initState() {
    super.initState();
    _fetchMapData();
    _timer = Timer.periodic(const Duration(seconds: 10), (_) => _fetchMapData());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _fetchMapData() async {
    try {
      final data = await ApiService.getAdminLiveMap();
      if (mounted) {
        setState(() {
          _kurirs = data['kurirs'] ?? [];
          _merchants = data['merchants'] ?? [];
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    // Default center to Cikarang
    final center = const LatLng(-6.2804, 107.1623);

    return Scaffold(
      appBar: AppBar(
        title: Text('Live Monitoring', style: GoogleFonts.inter(fontWeight: FontWeight.w700)),
        backgroundColor: Colors.white,
        foregroundColor: AppTheme.textDark,
        elevation: 0,
      ),
      body: _isLoading && _kurirs.isEmpty
          ? const Center(child: CircularProgressIndicator(color: AppTheme.primary))
          : FlutterMap(
              mapController: _mapCtrl,
              options: MapOptions(
                initialCenter: center,
                initialZoom: 13,
              ),
              children: [
                TileLayer(
                  urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                  userAgentPackageName: 'com.ravlaundry.app',
                ),
                MarkerLayer(
                  markers: [
                    ..._merchants.map((m) => Marker(
                          point: LatLng(m['latitude'] ?? 0.0, m['longitude'] ?? 0.0),
                          width: 50,
                          height: 50,
                          child: const Icon(Icons.storefront, color: Colors.blue, size: 40),
                        )),
                    ..._kurirs.map((k) => Marker(
                          point: LatLng(k['latitude'] ?? 0.0, k['longitude'] ?? 0.0),
                          width: 50,
                          height: 50,
                          child: const Icon(Icons.delivery_dining, color: Colors.orange, size: 40),
                        )),
                  ],
                ),
              ],
            ),
    );
  }
}

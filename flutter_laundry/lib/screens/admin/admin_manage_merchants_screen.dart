import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../data/services/api_service.dart';

class AdminManageMerchantsScreen extends StatefulWidget {
  const AdminManageMerchantsScreen({super.key});

  @override
  State<AdminManageMerchantsScreen> createState() => _AdminManageMerchantsScreenState();
}

class _AdminManageMerchantsScreenState extends State<AdminManageMerchantsScreen> {
  List<dynamic> _merchants = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchMerchants();
  }

  Future<void> _fetchMerchants() async {
    setState(() => _isLoading = true);
    try {
      final merchants = await ApiService.getAdminMerchants();
      if (mounted) setState(() { _merchants = merchants; _isLoading = false; });
    } catch (e) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _toggleStatus(int id, bool currentStatus) async {
    try {
      await ApiService.updateAdminMerchantStatus(id, !currentStatus);
      _fetchMerchants();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  Future<void> _toggleVerify(int id, bool currentStatus) async {
    try {
      await ApiService.verifyAdminMerchant(id, !currentStatus);
      _fetchMerchants();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Manajemen Merchant'), backgroundColor: AppTheme.primary, foregroundColor: Colors.white),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : ListView.builder(
              itemCount: _merchants.length,
              itemBuilder: (ctx, i) {
                final m = _merchants[i];
                final bool isActive = m['status_aktif'] ?? true;
                final bool isVerified = m['status_verifikasi'] ?? false;
                return Card(
                  margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(m['nama_laundry'], style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                        Text(m['user']?['email'] ?? ''),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            const Text('Verified:'),
                            Switch(value: isVerified, onChanged: (v) => _toggleVerify(m['id'], isVerified), activeThumbColor: Colors.blue),
                            const Spacer(),
                            const Text('Aktif:'),
                            Switch(value: isActive, onChanged: (v) => _toggleStatus(m['id'], isActive), activeThumbColor: AppTheme.success),
                          ],
                        )
                      ],
                    ),
                  ),
                );
              },
            ),
    );
  }
}

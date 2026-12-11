import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../data/services/api_service.dart';

class AdminManageKurirsScreen extends StatefulWidget {
  const AdminManageKurirsScreen({super.key});

  @override
  State<AdminManageKurirsScreen> createState() => _AdminManageKurirsScreenState();
}

class _AdminManageKurirsScreenState extends State<AdminManageKurirsScreen> {
  List<dynamic> _kurirs = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchKurirs();
  }

  Future<void> _fetchKurirs() async {
    setState(() => _isLoading = true);
    try {
      final kurirs = await ApiService.getAdminKurirs();
      if (mounted) setState(() { _kurirs = kurirs; _isLoading = false; });
    } catch (e) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _toggleStatus(int id, bool currentStatus) async {
    try {
      await ApiService.updateAdminKurirStatus(id, !currentStatus);
      _fetchKurirs();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Manajemen Kurir'), backgroundColor: AppTheme.primary, foregroundColor: Colors.white),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : ListView.builder(
              itemCount: _kurirs.length,
              itemBuilder: (ctx, i) {
                final k = _kurirs[i];
                final bool isActive = k['status_aktif'] ?? true;
                return ListTile(
                  leading: const CircleAvatar(child: Icon(Icons.delivery_dining)),
                  title: Text(k['nama']),
                  subtitle: Text(k['email']),
                  trailing: Switch(
                    value: isActive,
                    onChanged: (val) => _toggleStatus(k['id_user'], isActive),
                    activeThumbColor: AppTheme.success,
                  ),
                );
              },
            ),
    );
  }
}

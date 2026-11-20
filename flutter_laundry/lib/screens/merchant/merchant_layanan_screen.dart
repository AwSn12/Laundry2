import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../core/theme/app_theme.dart';
import '../../data/models/layanan_model.dart';
import '../../data/services/api_service.dart';

class MerchantLayananScreen extends StatefulWidget {
  const MerchantLayananScreen({super.key});

  @override
  State<MerchantLayananScreen> createState() => _MerchantLayananScreenState();
}

class _MerchantLayananScreenState extends State<MerchantLayananScreen> {
  List<LayananModel> _layanan = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchLayanan();
  }

  Future<void> _fetchLayanan() async {
    setState(() => _isLoading = true);
    try {
      final data = await ApiService.getMerchantLayanan();
      setState(() {
        _layanan = data;
        _isLoading = false;
      });
    } catch (e) {
      setState(() => _isLoading = false);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }

  Future<void> _deleteLayanan(int id) async {
    try {
      await ApiService.deleteMerchantLayanan(id);
      _fetchLayanan();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  void _showForm([LayananModel? layanan]) {
    final isEdit = layanan != null;
    final nameCtrl = TextEditingController(text: layanan?.namaLayanan);
    final descCtrl = TextEditingController(text: layanan?.deskripsi);
    final priceCtrl = TextEditingController(text: layanan?.hargaPerKg.toString());
    final estimasiCtrl = TextEditingController(text: layanan?.estimasiHari.toString());

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isEdit ? 'Edit Layanan' : 'Tambah Layanan'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Nama Layanan')),
              TextField(controller: descCtrl, decoration: const InputDecoration(labelText: 'Deskripsi')),
              TextField(controller: priceCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Harga per Kg')),
              TextField(controller: estimasiCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Estimasi (Hari)')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          ElevatedButton(
            onPressed: () async {
              final data = {
                'nama_layanan': nameCtrl.text,
                'deskripsi': descCtrl.text,
                'harga_per_kg': double.tryParse(priceCtrl.text) ?? 0,
                'estimasi_hari': int.tryParse(estimasiCtrl.text) ?? 1,
              };
              try {
                if (isEdit) {
                  await ApiService.updateMerchantLayanan(layanan.idLayanan, data);
                } else {
                  await ApiService.createMerchantLayanan(data);
                }
                if (context.mounted) Navigator.pop(ctx);
                _fetchLayanan();
              } catch (e) {
                if (context.mounted) ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text(e.toString())));
              }
            },
            child: const Text('Simpan'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Kelola Layanan'),
        backgroundColor: AppTheme.primary,
        foregroundColor: Colors.white,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: _layanan.length,
              itemBuilder: (ctx, i) {
                final l = _layanan[i];
                return Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: ListTile(
                    title: Text(l.namaLayanan, style: GoogleFonts.inter(fontWeight: FontWeight.bold)),
                    subtitle: Text('Rp ${l.hargaPerKg} /kg - ${l.estimasiHari} Hari\n${l.deskripsi}'),
                    isThreeLine: true,
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(icon: const Icon(Icons.edit, color: Colors.blue), onPressed: () => _showForm(l)),
                        IconButton(icon: const Icon(Icons.delete, color: Colors.red), onPressed: () => _deleteLayanan(l.idLayanan)),
                      ],
                    ),
                  ),
                );
              },
            ),
      floatingActionButton: FloatingActionButton(
        onPressed: () => _showForm(),
        backgroundColor: AppTheme.primary,
        child: const Icon(Icons.add, color: Colors.white),
      ),
    );
  }
}

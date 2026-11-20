import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../data/models/mitra_laundry_model.dart';
import '../../data/services/api_service.dart';

class MerchantProfileScreen extends StatefulWidget {
  final MitraLaundryModel mitra;
  const MerchantProfileScreen({super.key, required this.mitra});

  @override
  State<MerchantProfileScreen> createState() => _MerchantProfileScreenState();
}

class _MerchantProfileScreenState extends State<MerchantProfileScreen> {
  late TextEditingController _nameCtrl;
  late TextEditingController _alamatCtrl;
  late TextEditingController _latCtrl;
  late TextEditingController _lngCtrl;
  late TextEditingController _jamCtrl;
  late TextEditingController _descCtrl;

  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _nameCtrl = TextEditingController(text: widget.mitra.namaLaundry);
    _alamatCtrl = TextEditingController(text: widget.mitra.alamat);
    _latCtrl = TextEditingController(text: widget.mitra.latitude.toString());
    _lngCtrl = TextEditingController(text: widget.mitra.longitude.toString());
    _jamCtrl = TextEditingController(text: widget.mitra.jamOperasional ?? '');
    _descCtrl = TextEditingController(text: widget.mitra.deskripsi ?? '');
  }

  Future<void> _saveProfile() async {
    setState(() => _isSaving = true);
    try {
      await ApiService.updateMerchantProfile({
        'nama_laundry': _nameCtrl.text,
        'alamat': _alamatCtrl.text,
        'latitude': double.tryParse(_latCtrl.text) ?? 0,
        'longitude': double.tryParse(_lngCtrl.text) ?? 0,
        'jam_operasional': _jamCtrl.text,
        'deskripsi': _descCtrl.text,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Profil berhasil diperbarui!')));
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Profil Laundry'), backgroundColor: AppTheme.primary, foregroundColor: Colors.white),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Nama Laundry')),
            const SizedBox(height: 12),
            TextField(controller: _alamatCtrl, decoration: const InputDecoration(labelText: 'Alamat Lengkap')),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(child: TextField(controller: _latCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Latitude'))),
                const SizedBox(width: 12),
                Expanded(child: TextField(controller: _lngCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Longitude'))),
              ],
            ),
            const SizedBox(height: 12),
            TextField(controller: _jamCtrl, decoration: const InputDecoration(labelText: 'Jam Operasional (mis. 08:00 - 20:00)')),
            const SizedBox(height: 12),
            TextField(controller: _descCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Deskripsi Singkat')),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _isSaving ? null : _saveProfile,
                style: ElevatedButton.styleFrom(backgroundColor: AppTheme.primary, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 16)),
                child: _isSaving ? const CircularProgressIndicator(color: Colors.white) : const Text('Simpan Profil'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

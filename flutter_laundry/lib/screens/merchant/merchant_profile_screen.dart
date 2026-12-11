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
  late bool _statusAktif;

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
    _statusAktif = widget.mitra.statusAktif;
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
        'status_aktif': _statusAktif,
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
            const SizedBox(height: 16),
            Container(
              decoration: BoxDecoration(
                color: _statusAktif ? const Color(0xFFECFDF5) : const Color(0xFFFEF2F2),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: _statusAktif ? AppTheme.success.withValues(alpha: 0.4) : AppTheme.error.withValues(alpha: 0.4),
                ),
              ),
              child: SwitchListTile(
                title: Text(
                  _statusAktif ? 'Status Toko: BUKA' : 'Status Toko: TUTUP',
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: _statusAktif ? AppTheme.success : AppTheme.error,
                  ),
                ),
                subtitle: Text(
                  _statusAktif
                      ? 'Laundry tampil di pencarian pelanggan dan dapat menerima pesanan.'
                      : 'Laundry sementara disembunyikan dari daftar aktif pelanggan.',
                  style: const TextStyle(fontSize: 12),
                ),
                value: _statusAktif,
                activeThumbColor: AppTheme.success,
                onChanged: (val) => setState(() => _statusAktif = val),
              ),
            ),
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

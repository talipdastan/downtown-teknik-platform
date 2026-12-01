import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:avm_tech_platform/core/theme/app_theme.dart';

class MaterialRequestDraftItem {
  final String itemName;
  final int quantity;
  final String unit;
  final String reason;

  const MaterialRequestDraftItem({
    required this.itemName,
    required this.quantity,
    required this.unit,
    required this.reason,
  });
}

class _RowControllers {
  final TextEditingController name = TextEditingController();
  final TextEditingController qty = TextEditingController(text: '1');
  final TextEditingController reason = TextEditingController();
  String unit = 'Adet';

  void dispose() {
    name.dispose();
    qty.dispose();
    reason.dispose();
  }
}

/// Referans tasarıma uygun, tam ekran ve çoklu satırlı Toplu Malzeme Talep formu.
class MaterialRequestFormScreen extends StatefulWidget {
  const MaterialRequestFormScreen({super.key});

  @override
  State<MaterialRequestFormScreen> createState() =>
      _MaterialRequestFormScreenState();
}

class _MaterialRequestFormScreenState extends State<MaterialRequestFormScreen> {
  final List<_RowControllers> _rows = [_RowControllers()];
  String _category = 'elektrik';
  String _urgency = 'normal';

  static const _units = [
    'Adet',
    'Kg',
    'Metre',
    'Kutu',
    'Litre',
    'Takım',
    'Paket',
    'Rulo',
  ];

  static const _categories = [
    ('elektrik', 'Elektrik'),
    ('mekanik', 'Mekanik'),
    ('hvac', 'HVAC / İklimlendirme'),
    ('aydinlatma', 'Aydınlatma'),
    ('sarf', 'Sarf Malzeme'),
    ('diger', 'Diğer'),
  ];

  @override
  void dispose() {
    for (final r in _rows) {
      r.dispose();
    }
    super.dispose();
  }

  void _addRow() {
    setState(() => _rows.add(_RowControllers()));
  }

  void _removeRow(int idx) {
    if (_rows.length <= 1) return;
    final removed = _rows.removeAt(idx);
    removed.dispose();
    setState(() {});
  }

  void _submit() {
    final valid = <MaterialRequestDraftItem>[];
    for (final r in _rows) {
      final name = r.name.text.trim();
      final qty = int.tryParse(r.qty.text.trim()) ?? 0;
      if (name.isEmpty) continue;
      if (qty < 1) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('"$name" için miktar en az 1 tam sayı olmalıdır.'),
            backgroundColor: AppColors.priorityUrgent,
          ),
        );
        return;
      }
      valid.add(
        MaterialRequestDraftItem(
          itemName: name,
          quantity: qty,
          unit: r.unit,
          reason: r.reason.text.trim(),
        ),
      );
    }

    if (valid.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('En az bir malzeme adı ve tam sayı miktar girin.'),
          backgroundColor: AppColors.priorityUrgent,
        ),
      );
      return;
    }

    Navigator.of(context).pop((
      items: valid,
      category: _category,
      urgency: _urgency,
    ));
  }

  InputDecoration _inputDeco(String hint) {
    return InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13.5),
      filled: true,
      fillColor: Colors.white,
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Color(0xFFE2E8F0), width: 1.2),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Color(0xFF0E9F6E), width: 1.5),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFFCFDFF),
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_rounded, color: Color(0xFF0F172A)),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text(
          'Yeni Malzeme Talebi',
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w800,
            color: Color(0xFF0F172A),
          ),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(18, 8, 18, 110),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Kategori & Öncelik
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFFECFDF5),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: const Color(0xFFA7F3D0)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: _category,
                        isExpanded: true,
                        decoration: _inputDeco('Kategori'),
                        items: _categories
                            .map((c) => DropdownMenuItem(
                                  value: c.$1,
                                  child: Text(
                                    c.$2,
                                    style: const TextStyle(fontSize: 13),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setState(() => _category = v);
                        },
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: _urgency,
                        isExpanded: true,
                        decoration: _inputDeco('Öncelik'),
                        items: const [
                          DropdownMenuItem(
                            value: 'normal',
                            child: Text('Öncelik: Normal', style: TextStyle(fontSize: 13)),
                          ),
                          DropdownMenuItem(
                            value: 'urgent',
                            child: Text('Öncelik: Acil', style: TextStyle(fontSize: 13)),
                          ),
                        ],
                        onChanged: (v) {
                          if (v != null) setState(() => _urgency = v);
                        },
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Malzeme Satırları
              ...List.generate(_rows.length, (i) {
                final row = _rows[i];
                return Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Text(
                            'Malzeme #${i + 1}',
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w800,
                              color: AppColors.primaryNavy,
                            ),
                          ),
                          const Spacer(),
                          if (_rows.length > 1)
                            IconButton(
                              visualDensity: VisualDensity.compact,
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(),
                              icon: const Icon(
                                Icons.delete_outline_rounded,
                                size: 19,
                                color: Color(0xFFDC2626),
                              ),
                              onPressed: () => _removeRow(i),
                            ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: row.name,
                        decoration: _inputDeco('Malzeme Adı * (Örn: 3x2.5 NYM Kablo)'),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          SizedBox(
                            width: 96,
                            child: TextField(
                              controller: row.qty,
                              keyboardType: TextInputType.number,
                              inputFormatters: [
                                FilteringTextInputFormatter.digitsOnly,
                              ],
                              decoration: _inputDeco('Miktar'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: DropdownButtonFormField<String>(
                              initialValue: row.unit,
                              isExpanded: true,
                              decoration: _inputDeco('Birim'),
                              items: _units
                                  .map((u) => DropdownMenuItem(
                                        value: u,
                                        child: Text(u, style: const TextStyle(fontSize: 13.5)),
                                      ))
                                  .toList(),
                              onChanged: (v) {
                                if (v != null) setState(() => row.unit = v);
                              },
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: row.reason,
                        decoration: _inputDeco('Kullanım Yeri / Ekipman (Örn: P1 Otopark Pano)'),
                      ),
                    ],
                  ),
                );
              }),

              // + Satır Ekle Butonu
              OutlinedButton.icon(
                onPressed: _addRow,
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppColors.primaryNavy,
                  side: const BorderSide(color: Color(0xFFCBD5E1)),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                ),
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text(
                  'İlave Malzeme Satırı Ekle',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _submit,
        backgroundColor: const Color(0xFF0E9F6E),
        foregroundColor: Colors.white,
        elevation: 4,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
        icon: const Icon(Icons.check_rounded),
        label: Text(
          _rows.length > 1
              ? '${_rows.length} Malzemeyi Talep Et'
              : 'Malzeme Talebi Oluştur',
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800),
        ),
      ),
    );
  }
}

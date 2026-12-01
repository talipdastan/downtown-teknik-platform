import 'package:flutter/material.dart';
import 'package:avm_tech_platform/core/theme/app_theme.dart';

class ShiftHandoverFormResult {
  final String shiftType;
  final String branchGroup;
  final String completedWork;
  final String pendingWork;
  final String importantNotes;

  const ShiftHandoverFormResult({
    required this.shiftType,
    required this.branchGroup,
    required this.completedWork,
    required this.pendingWork,
    required this.importantNotes,
  });
}

/// Referans tasarıma uygun, ferah tam ekran Vardiya Devir & Düzenleme formu.
class ShiftHandoverFormScreen extends StatefulWidget {
  final bool isEditing;
  final String initialShiftType;
  final String initialBranchGroup;
  final String initialCompletedWork;
  final String initialPendingWork;
  final String initialImportantNotes;

  const ShiftHandoverFormScreen({
    super.key,
    this.isEditing = false,
    this.initialShiftType = 'morning',
    this.initialBranchGroup = '',
    this.initialCompletedWork = '',
    this.initialPendingWork = '',
    this.initialImportantNotes = '',
  });

  @override
  State<ShiftHandoverFormScreen> createState() =>
      _ShiftHandoverFormScreenState();
}

class _ShiftHandoverFormScreenState extends State<ShiftHandoverFormScreen> {
  late String _shiftType;
  late String _branchGroup;
  late final TextEditingController _completedCtrl;
  late final TextEditingController _pendingCtrl;
  late final TextEditingController _notesCtrl;
  bool _showSelectorPanel = false;

  static const _shiftOptions = [
    ('morning', 'Sabah (07:30 - 15:30)'),
    ('evening', 'Akşam (15:30 - 23:30)'),
    ('night', 'Gece (23:30 - 07:30)'),
  ];

  static const _branchOptions = [
    ('', 'Otomatik (Kendi Branşım)'),
    ('electrical', 'Elektrik Ekibi'),
    ('mechanical', 'Mekanik / İnşaat Ekibi'),
    ('all', 'Tüm Teknik Ekip'),
  ];

  @override
  void initState() {
    super.initState();
    _shiftType = widget.initialShiftType;
    _branchGroup = widget.initialBranchGroup;
    _completedCtrl = TextEditingController(text: widget.initialCompletedWork);
    _pendingCtrl = TextEditingController(text: widget.initialPendingWork);
    _notesCtrl = TextEditingController(text: widget.initialImportantNotes);
  }

  @override
  void dispose() {
    _completedCtrl.dispose();
    _pendingCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  String get _shiftDisplayLabel {
    for (final s in _shiftOptions) {
      if (s.$1 == _shiftType) return s.$2;
    }
    return 'Sabah (07:30 - 15:30)';
  }

  String get _branchDisplayLabel {
    for (final b in _branchOptions) {
      if (b.$1 == _branchGroup) return b.$2;
    }
    return 'Otomatik (Kendi Branşım)';
  }

  void _submit() {
    final completed = _completedCtrl.text.trim();
    final pending = _pendingCtrl.text.trim();
    final notes = _notesCtrl.text.trim();

    if (completed.isEmpty && pending.isEmpty && notes.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Lütfen en az bir iş veya not alanı doldurun.'),
          backgroundColor: AppColors.priorityUrgent,
        ),
      );
      return;
    }

    Navigator.of(context).pop(
      ShiftHandoverFormResult(
        shiftType: _shiftType,
        branchGroup: _branchGroup,
        completedWork: completed,
        pendingWork: pending,
        importantNotes: notes,
      ),
    );
  }

  InputDecoration _cleanFieldDecoration(String hint) {
    return InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(
        color: Color(0xFF94A3B8),
        fontSize: 14,
        fontWeight: FontWeight.w400,
      ),
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Color(0xFFE2E8F0), width: 1.2),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Color(0xFF0E9F6E), width: 1.6),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final hasWork = _completedCtrl.text.trim().isNotEmpty ||
        _pendingCtrl.text.trim().isNotEmpty ||
        _notesCtrl.text.trim().isNotEmpty;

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
        title: Text(
          widget.isEditing ? 'Vardiya Devrini Düzenle' : 'Vardiya Devret & Bildir',
          style: const TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.w800,
            color: Color(0xFF0F172A),
          ),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 110),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Üst Adım Çubuğu (1. Vardiya — 2. İş Özeti — 3. Bildir)
              Row(
                children: [
                  const _StepPill(label: '1. Vardiya', active: true),
                  const Expanded(
                    child: Divider(
                      color: Color(0xFF10B981),
                      thickness: 1.6,
                      indent: 6,
                      endIndent: 6,
                    ),
                  ),
                  const _StepPill(label: '2. İş Özeti', active: true),
                  Expanded(
                    child: Divider(
                      color: hasWork
                          ? const Color(0xFF10B981)
                          : const Color(0xFFE2E8F0),
                      thickness: 1.6,
                      indent: 6,
                      endIndent: 6,
                    ),
                  ),
                  _StepPill(label: '3. Bildir', active: hasWork),
                ],
              ),
              const SizedBox(height: 18),

              // Yumuşak Renkli Vardiya & Branş Özet Bandı + "Değiştir"
              Row(
                children: [
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        color: const Color(0xFFECFDF5),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: const Color(0xFFA7F3D0),
                          width: 1,
                        ),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.schedule_rounded,
                            size: 18,
                            color: Color(0xFF047857),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              widget.isEditing
                                  ? _shiftDisplayLabel
                                  : '$_shiftDisplayLabel › $_branchDisplayLabel',
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w700,
                                color: Color(0xFF065F46),
                              ),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  TextButton(
                    onPressed: () =>
                        setState(() => _showSelectorPanel = !_showSelectorPanel),
                    style: TextButton.styleFrom(
                      foregroundColor: AppColors.primaryNavy,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 10,
                      ),
                    ),
                    child: Text(
                      _showSelectorPanel ? 'Gizle' : 'Değiştir',
                      style: const TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ],
              ),

              if (_showSelectorPanel) ...[
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Vardiya Seçimi',
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF334155),
                        ),
                      ),
                      const SizedBox(height: 8),
                      DropdownButtonFormField<String>(
                        initialValue: _shiftType,
                        decoration: _cleanFieldDecoration('Vardiya seçin'),
                        items: _shiftOptions
                            .map((s) => DropdownMenuItem(
                                  value: s.$1,
                                  child: Text(s.$2),
                                ))
                            .toList(),
                        onChanged: (v) {
                          if (v != null) setState(() => _shiftType = v);
                        },
                      ),
                      if (!widget.isEditing) ...[
                        const SizedBox(height: 14),
                        const Text(
                          'Kime İletilsin?',
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFF334155),
                          ),
                        ),
                        const SizedBox(height: 8),
                        DropdownButtonFormField<String>(
                          initialValue: _branchGroup,
                          decoration: _cleanFieldDecoration('Ekip seçin'),
                          items: _branchOptions
                              .map((b) => DropdownMenuItem(
                                    value: b.$1,
                                    child: Text(b.$2),
                                  ))
                              .toList(),
                          onChanged: (v) {
                            setState(() => _branchGroup = v ?? '');
                          },
                        ),
                      ],
                    ],
                  ),
                ),
              ],

              const SizedBox(height: 22),

              // Alan 1: Vardiyada Yapılan İşler
              const _FieldLabel(
                title: '1. Vardiyada Yapılan İşler',
                requiredMark: true,
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _completedCtrl,
                maxLines: 4,
                minLines: 3,
                onChanged: (_) => setState(() {}),
                decoration: _cleanFieldDecoration(
                  'Tamamlanan arızalar, kontroller, yapılan bakım ve ölçümler...',
                ),
              ),

              const SizedBox(height: 20),

              // Alan 2: Devam Edilecek İşler
              const _FieldLabel(
                title: '2. Sonraki Vardiyanın Devam Edeceği İşler',
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _pendingCtrl,
                maxLines: 4,
                minLines: 3,
                onChanged: (_) => setState(() {}),
                decoration: _cleanFieldDecoration(
                  'Takip edilmesi gereken cihazlar, yarım kalan işler, bekleyen parça...',
                ),
              ),

              const SizedBox(height: 20),

              // Alan 3: Önemli Uyarı / Notlar
              const _FieldLabel(
                title: '3. Önemli Uyarı / Notlar',
                helper: 'Opsiyonel',
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _notesCtrl,
                maxLines: 3,
                minLines: 2,
                onChanged: (_) => setState(() {}),
                decoration: _cleanFieldDecoration(
                  'Kritik sıcaklık, donma uyarısı, vana/pano durumu veya özel hatırlatma...',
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
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(999),
        ),
        icon: const Icon(Icons.check_rounded),
        label: Text(
          widget.isEditing ? 'Değişiklikleri Kaydet' : 'Devret & Bildir',
          style: const TextStyle(
            fontSize: 14.5,
            fontWeight: FontWeight.w800,
          ),
        ),
      ),
    );
  }
}

class _StepPill extends StatelessWidget {
  final String label;
  final bool active;

  const _StepPill({required this.label, required this.active});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: active ? const Color(0xFFECFDF5) : const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11.5,
          fontWeight: FontWeight.w800,
          color: active ? const Color(0xFF047857) : const Color(0xFF64748B),
        ),
      ),
    );
  }
}

class _FieldLabel extends StatelessWidget {
  final String title;
  final bool requiredMark;
  final String? helper;

  const _FieldLabel({
    required this.title,
    this.requiredMark = false,
    this.helper,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: RichText(
            text: TextSpan(
              text: title,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w800,
                color: Color(0xFF0F172A),
              ),
              children: [
                if (requiredMark)
                  const TextSpan(
                    text: ' *',
                    style: TextStyle(color: Color(0xFFDC2626)),
                  ),
              ],
            ),
          ),
        ),
        if (helper != null)
          Text(
            helper!,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: Color(0xFF94A3B8),
            ),
          ),
      ],
    );
  }
}

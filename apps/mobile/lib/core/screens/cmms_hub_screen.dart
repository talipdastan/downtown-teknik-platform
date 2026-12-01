import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../auth/auth_provider.dart';
import '../network/api_client.dart';
import '../theme/app_theme.dart';
import '../utils/error_utils.dart';
import '../widgets/common_widgets.dart';

/// Mobil Kurumsal CMMS Merkezi (Faz 3):
/// 1) Planlı Bakım & Günlük Checklist (Uygun Değil -> Otomatik Arıza Kaydı)
/// 2) Dijital Vardiya Devir Teslim Defteri
/// 3) Yedek Parça & Kritik Stok Görünümü
class CmmsHubScreen extends ConsumerStatefulWidget {
  final int initialTab;
  const CmmsHubScreen({super.key, this.initialTab = 0});

  @override
  ConsumerState<CmmsHubScreen> createState() => _CmmsHubScreenState();
}

class _CmmsHubScreenState extends ConsumerState<CmmsHubScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(
      length: 3,
      vsync: this,
      initialIndex: widget.initialTab.clamp(0, 2),
    );
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Saha CMMS Merkezi'),
        bottom: TabBar(
          controller: _tabCtrl,
          labelColor: AppColors.primaryNavy,
          indicatorColor: AppColors.accentTurquoise,
          labelStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
          tabs: const [
            Tab(icon: Icon(Icons.fact_check_outlined, size: 18), text: 'Checklist'),
            Tab(icon: Icon(Icons.menu_book_outlined, size: 18), text: 'Vardiya'),
            Tab(icon: Icon(Icons.inventory_2_outlined, size: 18), text: 'Stok'),
          ],
        ),
      ),
      body: SafeArea(
        top: false,
        child: TabBarView(
          controller: _tabCtrl,
          children: const [
            _MaintenanceChecklistTab(),
            _ShiftHandoverTab(),
            _InventoryQuickTab(),
          ],
        ),
      ),
    );
  }
}

class _MaintenanceChecklistTab extends StatefulWidget {
  const _MaintenanceChecklistTab();

  @override
  State<_MaintenanceChecklistTab> createState() =>
      _MaintenanceChecklistTabState();
}

class _MaintenanceChecklistTabState extends State<_MaintenanceChecklistTab> {
  List<Map<String, dynamic>> _plans = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await Api.client
          .from('maintenance_plans')
          .select('id, title, frequency, checklist, next_due_date, status, equipments(code, name)')
          .order('next_due_date', ascending: true);
      if (mounted) {
        setState(() {
          _plans = (data as List)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
        });
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openChecklist(Map<String, dynamic> plan) async {
    final raw = plan['checklist'];
    final items = (raw is List && raw.isNotEmpty)
        ? raw
            .map((e) => {
                  'label': (e is Map ? e['label'] : e)?.toString() ?? 'Kontrol',
                  'ok': true,
                  'note': '',
                })
            .toList()
        : [
            {'label': 'Genel teknik çalışma kontrolü', 'ok': true, 'note': ''},
          ];
    final noteCtrl = TextEditingController();
    var autoTicket = true;

    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => SafeArea(
          top: false,
          child: Padding(
            padding: EdgeInsets.fromLTRB(
              16,
              16,
              16,
              MediaQuery.of(ctx).viewInsets.bottom + 20,
            ),
            child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  plan['title']?.toString() ?? 'Bakım Kontrolü',
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: AppColors.primaryNavy,
                  ),
                ),
                const SizedBox(height: 10),
                for (var i = 0; i < items.length; i++)
                  SwitchListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      items[i]['label'].toString(),
                      style: const TextStyle(fontSize: 13),
                    ),
                    subtitle: Text(
                      items[i]['ok'] == true ? 'Uygun' : 'Uygun Değil (Arıza açılır)',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: items[i]['ok'] == true
                            ? AppColors.statusSuccess
                            : AppColors.priorityUrgent,
                      ),
                    ),
                    value: items[i]['ok'] == true,
                    onChanged: (v) => setSheetState(() => items[i]['ok'] = v),
                  ),
                CheckboxListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: const Text(
                    'Uygunsuzluk varsa otomatik Arıza Kaydı aç',
                    style: TextStyle(fontSize: 12),
                  ),
                  value: autoTicket,
                  onChanged: (v) => setSheetState(() => autoTicket = v ?? true),
                ),
                TextField(
                  controller: noteCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Bakım Notu (Opsiyonel)',
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: () => Navigator.pop(ctx, true),
                  child: const Text('Kontrolü Tamamla'),
                ),
              ],
            ),
          ),
          ),
        ),
      ),
    );

    if (confirmed != true) return;
    try {
      await Api.client.rpc(
        'rpc_complete_maintenance_execution',
        params: {
          'p_plan_id': plan['id'],
          'p_checklist_results': items,
          'p_notes': noteCtrl.text.trim().isEmpty ? null : noteCtrl.text.trim(),
          'p_create_ticket_on_issue': autoTicket,
        },
      );
      if (mounted) {
        showAppSnack(context, 'Planlı bakım kontrolü kaydedildi.');
        await _load();
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_plans.isEmpty) {
      return RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          children: const [
            Padding(
              padding: EdgeInsets.all(32),
              child: Text(
                'Henüz tanımlı bakım planı bulunmuyor. Web paneldeki "Planlı Bakım" bölümünden günlük/aylık checklist ekleyebilirsiniz.',
                textAlign: TextAlign.center,
                style: TextStyle(color: AppColors.textSecondary),
              ),
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: _plans.length,
        itemBuilder: (_, idx) {
          final p = _plans[idx];
          final eq = p['equipments'] as Map?;
          return Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              title: Text(
                p['title']?.toString() ?? '-',
                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800),
              ),
              subtitle: Text(
                '${eq != null ? '${eq['code']} - ${eq['name']} · ' : ''}Tarih: ${p['next_due_date']}',
                style: const TextStyle(fontSize: 11.5),
              ),
              trailing: FilledButton(
                onPressed: () => _openChecklist(p),
                child: const Text('Uygula', style: TextStyle(fontSize: 12)),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _ShiftHandoverTab extends ConsumerStatefulWidget {
  const _ShiftHandoverTab();

  @override
  ConsumerState<_ShiftHandoverTab> createState() => _ShiftHandoverTabState();
}

class _ShiftHandoverTabState extends ConsumerState<_ShiftHandoverTab> {
  List<Map<String, dynamic>> _rows = [];
  bool _loading = true;

  String _shiftLabel(String? type) {
    switch (type) {
      case 'morning':
        return 'Sabah (07:30-15:30)';
      case 'evening':
        return 'Akşam (15:30-23:30)';
      case 'night':
        return 'Gece (23:30-07:30)';
      default:
        return type ?? '-';
    }
  }

  String _branchLabel(String? branch) {
    switch (branch) {
      case 'electrical':
        return 'ELEKTRİK';
      case 'mechanical':
        return 'MEKANİK';
      default:
        return 'TEKNİK';
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await Api.client
          .from('shift_handovers')
          .select('id, outgoing_user_id, shift_date, shift_type, branch_group, summary_notes, completed_work, pending_work, important_notes, target_recipients, status, outgoing:profiles!shift_handovers_outgoing_user_id_fkey(full_name), shift_handover_reads(user_id, read_at)')
          .order('shift_date', ascending: false)
          .order('handed_over_at', ascending: false)
          .limit(30);
      if (mounted) {
        setState(() {
          _rows = (data as List)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
        });
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _createNew() async {
    final completedCtrl = TextEditingController();
    final pendingCtrl = TextEditingController();
    final notesCtrl = TextEditingController();
    var shiftType = 'morning';
    var branchGroup = '';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: const Text('Vardiya Devret & Bildir'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: shiftType,
                  decoration: const InputDecoration(labelText: 'Vardiya'),
                  items: const [
                    DropdownMenuItem(value: 'morning', child: Text('Sabah (07:30-15:30)')),
                    DropdownMenuItem(value: 'evening', child: Text('Akşam (15:30-23:30)')),
                    DropdownMenuItem(value: 'night', child: Text('Gece (23:30-07:30)')),
                  ],
                  onChanged: (v) => setS(() => shiftType = v ?? 'morning'),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: branchGroup,
                  decoration: const InputDecoration(labelText: 'Kime İletilsin?'),
                  items: const [
                    DropdownMenuItem(value: '', child: Text('Otomatik (Kendi Branşım)')),
                    DropdownMenuItem(value: 'electrical', child: Text('Elektrik Ekibi')),
                    DropdownMenuItem(value: 'mechanical', child: Text('Mekanik / İnşaat Ekibi')),
                    DropdownMenuItem(value: 'all', child: Text('Tüm Teknik Ekip')),
                  ],
                  onChanged: (v) => setS(() => branchGroup = v ?? ''),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: completedCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: '1. Vardiyada Yapılan İşler',
                    hintText: 'Tamamlanan arızalar, bakımlar...',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: pendingCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: '2. Devam Edilecek İşler',
                    hintText: 'Sonraki vardiyanın takip edeceği işler...',
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: notesCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: '3. Önemli Uyarı / Notlar (Opsiyonel)',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('İptal')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Devret & Bildir')),
          ],
        ),
      ),
    );
    if (ok != true) return;
    if (completedCtrl.text.trim().isEmpty &&
        pendingCtrl.text.trim().isEmpty &&
        notesCtrl.text.trim().isEmpty) {
      if (mounted) {
        showAppSnack(context, 'En az bir alan doldurulmalıdır.', error: true);
      }
      return;
    }
    try {
      await Api.client.rpc(
        'rpc_create_shift_handover',
        params: {
          'p_shift_date': DateTime.now().toIso8601String().substring(0, 10),
          'p_shift_type': shiftType,
          'p_branch_group': branchGroup.isEmpty ? null : branchGroup,
          'p_completed_work': completedCtrl.text.trim().isEmpty ? null : completedCtrl.text.trim(),
          'p_pending_work': pendingCtrl.text.trim().isEmpty ? null : pendingCtrl.text.trim(),
          'p_important_notes': notesCtrl.text.trim().isEmpty ? null : notesCtrl.text.trim(),
        },
      );
      if (mounted) {
        showAppSnack(context, 'Vardiya notları sonraki vardiyadaki branş ekibine iletildi.');
        await _load();
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    }
  }

  Future<void> _editHandover(Map<String, dynamic> row) async {
    final completedCtrl = TextEditingController(
      text: (row['completed_work'] ?? row['summary_notes'] ?? '').toString(),
    );
    final pendingCtrl = TextEditingController(
      text: (row['pending_work'] ?? '').toString(),
    );
    final notesCtrl = TextEditingController(
      text: (row['important_notes'] ?? '').toString(),
    );
    var shiftType = row['shift_type']?.toString() ?? 'morning';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => AlertDialog(
          title: const Text('Vardiya Devrini Düzenle'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: shiftType,
                  items: const [
                    DropdownMenuItem(value: 'morning', child: Text('Sabah (07:30-15:30)')),
                    DropdownMenuItem(value: 'evening', child: Text('Akşam (15:30-23:30)')),
                    DropdownMenuItem(value: 'night', child: Text('Gece (23:30-07:30)')),
                  ],
                  onChanged: (v) => setS(() => shiftType = v ?? 'morning'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: completedCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: '1. Yapılan İşler'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: pendingCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: '2. Devam Edilecek İşler'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: notesCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: '3. Önemli Notlar'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('İptal')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Kaydet')),
          ],
        ),
      ),
    );
    if (ok != true) return;
    final summary = [
      if (completedCtrl.text.trim().isNotEmpty) 'Yapılan İşler: ${completedCtrl.text.trim()}',
      if (pendingCtrl.text.trim().isNotEmpty) 'Devam Edilecek İşler: ${pendingCtrl.text.trim()}',
      if (notesCtrl.text.trim().isNotEmpty) 'Notlar: ${notesCtrl.text.trim()}',
    ].join('\n');
    if (summary.isEmpty) return;

    try {
      await Api.client
          .from('shift_handovers')
          .update({
            'shift_type': shiftType,
            'completed_work': completedCtrl.text.trim().isEmpty ? null : completedCtrl.text.trim(),
            'pending_work': pendingCtrl.text.trim().isEmpty ? null : pendingCtrl.text.trim(),
            'important_notes': notesCtrl.text.trim().isEmpty ? null : notesCtrl.text.trim(),
            'summary_notes': summary,
          })
          .eq('id', row['id'].toString());
      if (mounted) {
        showAppSnack(context, 'Vardiya devir kaydı güncellendi.');
        await _load();
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    }
  }

  Future<void> _markRead(String handoverId) async {
    final uid = ref.read(authProvider).profile?.id;
    if (uid == null) return;
    try {
      await Api.client.from('shift_handover_reads').upsert(
        {'handover_id': handoverId, 'user_id': uid},
        onConflict: 'handover_id,user_id',
      );
      if (mounted) {
        showAppSnack(context, 'Vardiya devri okundu olarak işaretlendi.');
        await _load();
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    }
  }

  Future<void> _deleteHandover(String id) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Kaydı Sil'),
        content: const Text('Bu vardiya devir kaydı kalıcı olarak silinsin mi?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('İptal')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sil'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await Api.client.from('shift_handovers').delete().eq('id', id);
      if (mounted) {
        showAppSnack(context, 'Vardiya devir kaydı silindi.');
        await _load();
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(authProvider).profile;
    final isAdmin = profile?.isSystemAdmin == true;
    final currentUserId = profile?.id;

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _createNew,
        icon: const Icon(Icons.send_rounded),
        label: const Text('Vardiya Devret'),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView.builder(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 80),
                itemCount: _rows.length + 1,
                itemBuilder: (_, idx) {
                  if (idx == 0) {
                    return Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      color: AppColors.primarySoft,
                      child: ListTile(
                        dense: true,
                        leading: const Icon(Icons.calendar_month_rounded, color: AppColors.primaryNavy),
                        title: const Text(
                          'Aylık Vardiya Listesini Görüntüle',
                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: AppColors.primaryNavy),
                        ),
                        subtitle: const Text(
                          'Tüm ayın Sabah/Akşam/İzin ve Gece Nöbetçi çizelgesi',
                          style: TextStyle(fontSize: 11),
                        ),
                        trailing: const Icon(Icons.chevron_right_rounded, color: AppColors.primaryNavy),
                        onTap: () => context.push('/shifts/monthly'),
                      ),
                    );
                  }
                  final r = _rows[idx - 1];
                  final outName = (r['outgoing'] as Map?)?['full_name'] ?? '-';
                  final canEdit = isAdmin || (currentUserId != null && r['outgoing_user_id']?.toString() == currentUserId);
                  final completed = r['completed_work']?.toString();
                  final pending = r['pending_work']?.toString();
                  final notes = r['important_notes']?.toString();
                  final recipientsRaw = r['target_recipients'];
                  final recipientMaps = recipientsRaw is List
                      ? recipientsRaw
                          .whereType<Map>()
                          .map((e) => Map<String, dynamic>.from(e))
                          .toList()
                      : <Map<String, dynamic>>[];
                  final readsRaw = r['shift_handover_reads'];
                  final readUserIds = readsRaw is List
                      ? readsRaw
                          .whereType<Map>()
                          .map((e) => e['user_id']?.toString() ?? '')
                          .where((s) => s.isNotEmpty)
                          .toSet()
                      : <String>{};
                  final targetIds = recipientMaps
                      .map((m) => m['profile_id']?.toString() ?? '')
                      .where((s) => s.isNotEmpty)
                      .toList();
                  final readTargetCount =
                      targetIds.where((id) => readUserIds.contains(id)).length;
                  final allTargetRead =
                      targetIds.isNotEmpty && readTargetCount >= targetIds.length;
                  final canMarkRead = currentUserId != null &&
                      r['outgoing_user_id']?.toString() != currentUserId &&
                      !readUserIds.contains(currentUserId);

                  return Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${r['shift_date']} · ${_shiftLabel(r['shift_type']?.toString())}',
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w800,
                                    color: AppColors.primaryNavy,
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                  color: AppColors.turquoiseSoft,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  _branchLabel(r['branch_group']?.toString()),
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: AppColors.primaryNavy,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'Devreden: $outName',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.textSecondary,
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(
                                  color: allTargetRead
                                      ? const Color(0xFFD1FAE5)
                                      : readUserIds.isNotEmpty
                                          ? const Color(0xFFE0F2FE)
                                          : AppColors.background,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  allTargetRead
                                      ? '✓✓ Sonraki Vardiya Okudu ($readTargetCount/${targetIds.length})'
                                      : readUserIds.isNotEmpty
                                          ? 'Okundu (${targetIds.isNotEmpty ? '$readTargetCount/${targetIds.length}' : readUserIds.length})'
                                          : 'Okunmadı',
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: allTargetRead
                                        ? const Color(0xFF065F46)
                                        : readUserIds.isNotEmpty
                                            ? const Color(0xFF0C4A6E)
                                            : AppColors.textSecondary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          if (recipientMaps.isNotEmpty) ...[
                            const SizedBox(height: 3),
                            Text(
                              'Sonraki Vardiya: ${recipientMaps.map((m) {
                                final pid = m['profile_id']?.toString() ?? '';
                                final mark = pid.isNotEmpty && readUserIds.contains(pid) ? '✓ ' : '○ ';
                                return '$mark${m['full_name'] ?? ''}';
                              }).join(', ')}',
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: AppColors.accentTurquoise,
                              ),
                            ),
                          ],
                          const SizedBox(height: 8),
                          if ((completed != null && completed.isNotEmpty) ||
                              ((pending == null || pending.isEmpty) && (notes == null || notes.isEmpty)))
                            Container(
                              width: double.infinity,
                              margin: const EdgeInsets.only(bottom: 6),
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: const Color(0xFFECFDF5),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                'Yapılan İşler:\n${completed?.isNotEmpty == true ? completed : (r['summary_notes'] ?? '')}',
                                style: const TextStyle(fontSize: 12),
                              ),
                            ),
                          if (pending != null && pending.isNotEmpty)
                            Container(
                              width: double.infinity,
                              margin: const EdgeInsets.only(bottom: 6),
                              padding: const EdgeInsets.all(8),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFFFBEB),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                'Devam Edilecek İşler:\n$pending',
                                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                              ),
                            ),
                          if (notes != null && notes.isNotEmpty)
                            Text(
                              'Not: $notes',
                              style: const TextStyle(fontSize: 11.5, color: AppColors.textSecondary),
                            ),
                          if (canMarkRead || canEdit || isAdmin) ...[
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 8,
                              runSpacing: 6,
                              children: [
                                if (canMarkRead)
                                  FilledButton.icon(
                                    onPressed: () => _markRead(r['id'].toString()),
                                    icon: const Icon(Icons.done_all_rounded, size: 15),
                                    label: const Text('Okudum', style: TextStyle(fontSize: 12)),
                                  ),
                                if (canEdit)
                                  OutlinedButton.icon(
                                    onPressed: () => _editHandover(r),
                                    icon: const Icon(Icons.edit_outlined, size: 15),
                                    label: const Text('Düzenle', style: TextStyle(fontSize: 12)),
                                  ),
                                if (isAdmin)
                                  OutlinedButton.icon(
                                    style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                                    onPressed: () => _deleteHandover(r['id'].toString()),
                                    icon: const Icon(Icons.delete_outline, size: 15),
                                    label: const Text('Sil', style: TextStyle(fontSize: 12)),
                                  ),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
    );
  }
}

class _InventoryQuickTab extends StatefulWidget {
  const _InventoryQuickTab();

  @override
  State<_InventoryQuickTab> createState() => _InventoryQuickTabState();
}

class _InventoryQuickTabState extends State<_InventoryQuickTab> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await Api.client
          .from('inventory_items')
          .select('id, code, name, unit, current_stock, min_stock, shelf_location')
          .eq('is_active', true)
          .order('name');
      if (mounted) {
        setState(() {
          _items = (data as List)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
        });
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_items.isEmpty) {
      return const Center(
        child: Text(
          'Depoda henüz tanımlı malzeme yok.',
          style: TextStyle(color: AppColors.textSecondary),
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: _items.length,
        itemBuilder: (_, i) {
          final it = _items[i];
          final cur = (it['current_stock'] as num?)?.toDouble() ?? 0;
          final min = (it['min_stock'] as num?)?.toDouble() ?? 0;
          final isCrit = cur <= min;
          return Card(
            margin: const EdgeInsets.only(bottom: 6),
            child: ListTile(
              dense: true,
              title: Text(
                '${it['code']} · ${it['name']}',
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
              ),
              subtitle: Text(
                'Raf: ${it['shelf_location'] ?? '-'} · Min: $min ${it['unit']}',
                style: const TextStyle(fontSize: 11),
              ),
              trailing: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: isCrit ? const Color(0xFFFEE2E2) : const Color(0xFFD1FAE5),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  '$cur ${it['unit']}',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                    color: isCrit ? const Color(0xFFB91C1C) : const Color(0xFF065F46),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../auth/auth_provider.dart';
import '../network/api_client.dart';
import '../theme/app_theme.dart';
import '../utils/error_utils.dart';
import '../widgets/common_widgets.dart';
import 'material_request_form_screen.dart';
import 'shift_handover_form_screen.dart';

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

  String _myBranchGroup = 'all';
  List<Map<String, dynamic>> _mySchedules = [];
  final TextEditingController _searchCtrl = TextEditingController();
  DateTime? _selectedDate;

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _isoDate(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  bool _isWithinOneHourAfterShiftEnd(String shiftDate, String shiftType) {
    final parts = shiftDate.split('-');
    if (parts.length != 3) return false;
    final y = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    final d = int.tryParse(parts[2]);
    if (y == null || m == null || d == null) return false;

    final now = DateTime.now();
    DateTime deadline;
    if (shiftType == 'morning') {
      deadline = DateTime(y, m, d, 16, 30);
    } else if (shiftType == 'evening') {
      deadline = DateTime(y, m, d).add(const Duration(days: 1, minutes: 30));
    } else {
      final todayIso = _isoDate(now);
      if (todayIso == shiftDate && now.hour >= 23) {
        deadline = DateTime(y, m, d).add(const Duration(days: 1, hours: 8, minutes: 30));
      } else {
        deadline = DateTime(y, m, d, 8, 30);
      }
    }
    return !now.isAfter(deadline);
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final profile = ref.read(authProvider).profile;
      final q = _searchCtrl.text.trim();

      var query = Api.client
          .from('shift_handovers')
          .select('id, outgoing_user_id, shift_date, shift_type, branch_group, summary_notes, completed_work, pending_work, important_notes, target_recipients, status, outgoing:profiles!shift_handovers_outgoing_user_id_fkey(full_name), shift_handover_reads(user_id, read_at)');

      if (q.length >= 2) {
        final esc = q.replaceAll(RegExp(r'[%_,()]'), ' ').trim();
        query = query.or(
          'completed_work.ilike.%$esc%,pending_work.ilike.%$esc%,important_notes.ilike.%$esc%,summary_notes.ilike.%$esc%',
        );
      } else if (_selectedDate != null) {
        query = query.eq('shift_date', _isoDate(_selectedDate!));
      } else {
        final weekAgo = DateTime.now().subtract(const Duration(days: 6));
        query = query.gte('shift_date', _isoDate(weekAgo));
      }

      final data = await query
          .order('shift_date', ascending: false)
          .order('handed_over_at', ascending: false)
          .limit(60);

      String branch = 'all';
      List<Map<String, dynamic>> scheds = [];
      if (profile != null) {
        final staff = await Api.client
            .from('shift_staff')
            .select('id, branch_group')
            .eq('profile_id', profile.id)
            .eq('is_active', true)
            .maybeSingle();
        if (staff != null) {
          branch = (staff['branch_group']?.toString() ?? 'all');
          final twoDaysAgo = _isoDate(DateTime.now().subtract(const Duration(days: 2)));
          final scData = await Api.client
              .from('shift_schedules')
              .select('shift_date, shift_code, is_night_on_call')
              .eq('staff_id', staff['id'])
              .gte('shift_date', twoDaysAgo);
          scheds = (scData as List)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
        } else {
          final dept = (profile.departmentName ?? '').toLowerCase();
          if (dept.contains('elektrik')) {
            branch = 'electrical';
          } else if (dept.contains('mekanik') ||
              dept.contains('havuz') ||
              dept.contains('inşaat') ||
              dept.contains('insaat')) {
            branch = 'mechanical';
          }
        }
      }

      if (mounted) {
        setState(() {
          _rows = (data as List)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          _myBranchGroup = branch;
          _mySchedules = scheds;
        });
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _detectCurrentShiftType() {
    final now = DateTime.now();
    final mins = now.hour * 60 + now.minute;
    if (mins >= 450 && mins < 930) return 'morning';
    if (mins >= 930 && mins < 1410) return 'evening';
    return 'night';
  }

  Future<void> _createNew() async {
    final result = await Navigator.of(context).push<ShiftHandoverFormResult>(
      MaterialPageRoute(
        builder: (_) => ShiftHandoverFormScreen(
          initialShiftType: _detectCurrentShiftType(),
        ),
      ),
    );
    if (result == null) return;
    try {
      await Api.client.rpc(
        'rpc_create_shift_handover',
        params: {
          'p_shift_date': DateTime.now().toIso8601String().substring(0, 10),
          'p_shift_type': result.shiftType,
          'p_branch_group':
              result.branchGroup.isEmpty ? null : result.branchGroup,
          'p_completed_work':
              result.completedWork.isEmpty ? null : result.completedWork,
          'p_pending_work':
              result.pendingWork.isEmpty ? null : result.pendingWork,
          'p_important_notes':
              result.importantNotes.isEmpty ? null : result.importantNotes,
        },
      );
      if (mounted) {
        showAppSnack(
          context,
          'Vardiya notları sonraki vardiyadaki branş ekibine iletildi.',
        );
        await _load();
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    }
  }

  Future<void> _editHandover(Map<String, dynamic> row) async {
    final result = await Navigator.of(context).push<ShiftHandoverFormResult>(
      MaterialPageRoute(
        builder: (_) => ShiftHandoverFormScreen(
          isEditing: true,
          initialShiftType: row['shift_type']?.toString() ?? 'morning',
          initialCompletedWork:
              (row['completed_work'] ?? row['summary_notes'] ?? '').toString(),
          initialPendingWork: (row['pending_work'] ?? '').toString(),
          initialImportantNotes: (row['important_notes'] ?? '').toString(),
        ),
      ),
    );
    if (result == null) return;
    final summary = [
      if (result.completedWork.isNotEmpty)
        'Yapılan İşler: ${result.completedWork}',
      if (result.pendingWork.isNotEmpty)
        'Devam Edilecek İşler: ${result.pendingWork}',
      if (result.importantNotes.isNotEmpty) 'Notlar: ${result.importantNotes}',
    ].join('\n');
    if (summary.isEmpty) return;

    try {
      await Api.client
          .from('shift_handovers')
          .update({
            'shift_type': result.shiftType,
            'completed_work':
                result.completedWork.isEmpty ? null : result.completedWork,
            'pending_work':
                result.pendingWork.isEmpty ? null : result.pendingWork,
            'important_notes':
                result.importantNotes.isEmpty ? null : result.importantNotes,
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
                    return Column(
                      children: [
                        Card(
                          margin: const EdgeInsets.only(bottom: 8),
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
                        ),
                        // 1 Haftalık / Tarih Seç + Geçmiş İş Arama Çubuğu
                        Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: TextField(
                                      controller: _searchCtrl,
                                      textInputAction: TextInputAction.search,
                                      onSubmitted: (_) => _load(),
                                      decoration: InputDecoration(
                                        hintText: 'Geçmiş işlerde ara (pompa, pano, arıza...)',
                                        hintStyle: const TextStyle(fontSize: 12.5),
                                        prefixIcon: const Icon(Icons.search_rounded, size: 19),
                                        suffixIcon: _searchCtrl.text.isNotEmpty
                                            ? IconButton(
                                                icon: const Icon(Icons.close_rounded, size: 18),
                                                onPressed: () {
                                                  _searchCtrl.clear();
                                                  _load();
                                                },
                                              )
                                            : null,
                                        isDense: true,
                                        filled: true,
                                        fillColor: Colors.white,
                                        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                                        border: OutlineInputBorder(
                                          borderRadius: BorderRadius.circular(12),
                                          borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
                                        ),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  OutlinedButton.icon(
                                    style: OutlinedButton.styleFrom(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                    ),
                                    onPressed: () async {
                                      final picked = await showDatePicker(
                                        context: context,
                                        initialDate: _selectedDate ?? DateTime.now(),
                                        firstDate: DateTime(2025),
                                        lastDate: DateTime.now().add(const Duration(days: 30)),
                                      );
                                      if (picked != null) {
                                        setState(() => _selectedDate = picked);
                                        await _load();
                                      }
                                    },
                                    icon: const Icon(Icons.date_range_rounded, size: 17),
                                    label: Text(
                                      _selectedDate != null
                                          ? '${_selectedDate!.day.toString().padLeft(2, '0')}.${_selectedDate!.month.toString().padLeft(2, '0')}'
                                          : 'Tarih',
                                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                                    ),
                                  ),
                                  if (_selectedDate != null) ...[
                                    const SizedBox(width: 4),
                                    IconButton(
                                      tooltip: 'Son 7 Güne Dön',
                                      visualDensity: VisualDensity.compact,
                                      icon: const Icon(Icons.restart_alt_rounded, size: 20),
                                      onPressed: () {
                                        setState(() => _selectedDate = null);
                                        _load();
                                      },
                                    ),
                                  ],
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    );
                  }
                  final r = _rows[idx - 1];
                  final outName = (r['outgoing'] as Map?)?['full_name'] ?? '-';
                  final handoverDate = r['shift_date']?.toString() ?? '';
                  final handoverType = r['shift_type']?.toString() ?? 'morning';
                  final handoverBranch = r['branch_group']?.toString() ?? 'all';
                  final isManager = isAdmin || profile?.role == 'technical_manager';
                  final withinEditWindow =
                      _isWithinOneHourAfterShiftEnd(handoverDate, handoverType);
                  final isSameShiftColleague =
                      (handoverBranch == 'all' || _myBranchGroup == handoverBranch) &&
                          _mySchedules.any((sc) {
                            final scDate = sc['shift_date']?.toString() ?? '';
                            final scCode = sc['shift_code']?.toString() ?? '';
                            final isNight = sc['is_night_on_call'] == true;
                            if (handoverType == 'morning') {
                              return scDate == handoverDate && scCode == 'S';
                            }
                            if (handoverType == 'evening') {
                              return scDate == handoverDate && scCode == 'A';
                            }
                            return isNight;
                          });
                  final canEdit = isManager ||
                      (withinEditWindow &&
                          ((currentUserId != null &&
                                  r['outgoing_user_id']?.toString() == currentUserId) ||
                              isSameShiftColleague));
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
                  final isExplicitTarget =
                      currentUserId != null && targetIds.contains(currentUserId);
                  final isSameBranchForRead = handoverBranch == 'all' ||
                      (_myBranchGroup != 'all' && _myBranchGroup == handoverBranch);
                  final canMarkRead = currentUserId != null &&
                      r['outgoing_user_id']?.toString() != currentUserId &&
                      !readUserIds.contains(currentUserId) &&
                      (isExplicitTarget || isSameBranchForRead);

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

class _InventoryQuickTab extends ConsumerStatefulWidget {
  const _InventoryQuickTab();

  @override
  ConsumerState<_InventoryQuickTab> createState() => _InventoryQuickTabState();
}

class _InventoryQuickTabState extends ConsumerState<_InventoryQuickTab> {
  String _subTab = 'requests'; // 'requests' | 'stock'
  List<Map<String, dynamic>> _items = [];
  List<Map<String, dynamic>> _requests = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        Api.client
            .from('inventory_items')
            .select('id, code, name, unit, current_stock, min_stock, shelf_location')
            .eq('is_active', true)
            .order('name'),
        Api.client
            .from('material_requests')
            .select('id, request_number, item_name, category, quantity, unit, urgency, reason, status, created_at, requester:profiles!material_requests_requested_by_fkey(full_name)')
            .order('created_at', ascending: false)
            .limit(80),
      ]);
      if (mounted) {
        setState(() {
          _items = (results[0] as List)
              .map((e) => Map<String, dynamic>.from(e as Map))
              .toList();
          _requests = (results[1] as List)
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

  Future<void> _createMaterialRequest() async {
    final uid = ref.read(authProvider).profile?.id;
    if (uid == null) return;
    final res = await Navigator.of(context).push<
        ({
          List<MaterialRequestDraftItem> items,
          String category,
          String urgency,
        })>(
      MaterialPageRoute(builder: (_) => const MaterialRequestFormScreen()),
    );
    if (res == null || res.items.isEmpty) return;

    try {
      final rows = res.items
          .map((item) => {
                'item_name': item.itemName,
                'category': res.category,
                'quantity': item.quantity,
                'unit': item.unit,
                'urgency': res.urgency,
                'reason': item.reason.isEmpty ? null : item.reason,
                'requested_by': uid,
              })
          .toList();
      await Api.client.from('material_requests').insert(rows);
      if (mounted) {
        showAppSnack(
          context,
          rows.length > 1
              ? '${rows.length} malzeme talebi oluşturuldu ve yöneticilere bildirildi.'
              : 'Malzeme talebi oluşturuldu ve yöneticilere bildirildi.',
        );
        setState(() => _subTab = 'requests');
        await _load();
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    }
  }

  Future<void> _updateRequestStatus(String id, String nextStatus) async {
    final uid = ref.read(authProvider).profile?.id;
    try {
      await Api.client
          .from('material_requests')
          .update({'status': nextStatus, 'reviewed_by': uid})
          .eq('id', id);
      if (mounted) {
        showAppSnack(context, 'Talep durumu güncellendi.');
        await _load();
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    }
  }

  (String, Color, Color) _statusBadge(String? s) {
    switch (s) {
      case 'approved':
        return ('Onaylandı', const Color(0xFFE0F2FE), const Color(0xFF0369A1));
      case 'ordered':
        return ('Sipariş Verildi', const Color(0xFFEDE9FE), const Color(0xFF6D28D9));
      case 'received':
        return ('Teslim Alındı', const Color(0xFFD1FAE5), const Color(0xFF065F46));
      case 'rejected':
        return ('Reddedildi', const Color(0xFFFEE2E2), const Color(0xFFB91C1C));
      default:
        return ('Bekliyor', const Color(0xFFFEF3C7), const Color(0xFFB45309));
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(authProvider).profile;
    final canApprove = profile?.isManagement == true;

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _createMaterialRequest,
        backgroundColor: const Color(0xFF0E9F6E),
        foregroundColor: Colors.white,
        icon: const Icon(Icons.add_shopping_cart_rounded),
        label: const Text('Malzeme Talep Et'),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
            child: SegmentedButton<String>(
              segments: [
                ButtonSegment(
                  value: 'requests',
                  icon: const Icon(Icons.shopping_cart_outlined, size: 17),
                  label: Text('Talepler (${_requests.length})'),
                ),
                ButtonSegment(
                  value: 'stock',
                  icon: const Icon(Icons.inventory_2_outlined, size: 17),
                  label: Text('Stok (${_items.length})'),
                ),
              ],
              selected: {_subTab},
              onSelectionChanged: (s) => setState(() => _subTab = s.first),
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _load,
                    child: _subTab == 'requests'
                        ? _requests.isEmpty
                            ? ListView(
                                children: const [
                                  SizedBox(height: 80),
                                  Center(
                                    child: Text(
                                      'Henüz malzeme talebi bulunmuyor.',
                                      style: TextStyle(color: AppColors.textSecondary),
                                    ),
                                  ),
                                ],
                              )
                            : ListView.builder(
                                padding: const EdgeInsets.fromLTRB(12, 6, 12, 84),
                                itemCount: _requests.length,
                                itemBuilder: (_, i) {
                                  final req = _requests[i];
                                  final badge = _statusBadge(req['status']?.toString());
                                  final qty = (req['quantity'] as num?)?.toInt() ?? 1;
                                  final unit = req['unit']?.toString() ?? 'Adet';
                                  final requester =
                                      (req['requester'] as Map?)?['full_name']?.toString() ?? '-';
                                  final status = req['status']?.toString() ?? 'pending';
                                  final isUrgent = req['urgency']?.toString() == 'urgent';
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
                                                  '${req['item_name']}',
                                                  style: const TextStyle(
                                                    fontSize: 13.5,
                                                    fontWeight: FontWeight.w800,
                                                    color: AppColors.primaryNavy,
                                                  ),
                                                ),
                                              ),
                                              Container(
                                                padding: const EdgeInsets.symmetric(
                                                  horizontal: 8,
                                                  vertical: 3,
                                                ),
                                                decoration: BoxDecoration(
                                                  color: badge.$2,
                                                  borderRadius: BorderRadius.circular(999),
                                                ),
                                                child: Text(
                                                  badge.$1,
                                                  style: TextStyle(
                                                    fontSize: 10.5,
                                                    fontWeight: FontWeight.w800,
                                                    color: badge.$3,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 4),
                                          Text(
                                            '$qty $unit · ${req['request_number'] ?? ''} · Talep: $requester${isUrgent ? ' · ACİL' : ''}',
                                            style: TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w600,
                                              color: isUrgent
                                                  ? AppColors.priorityUrgent
                                                  : AppColors.textSecondary,
                                            ),
                                          ),
                                          if (req['reason'] != null &&
                                              req['reason'].toString().trim().isNotEmpty) ...[
                                            const SizedBox(height: 4),
                                            Text(
                                              'Kullanım Yeri: ${req['reason']}',
                                              style: const TextStyle(
                                                fontSize: 11.5,
                                                color: AppColors.textPrimary,
                                              ),
                                            ),
                                          ],
                                          if (canApprove &&
                                              (status == 'pending' ||
                                                  status == 'approved' ||
                                                  status == 'ordered')) ...[
                                            const SizedBox(height: 8),
                                            Wrap(
                                              spacing: 8,
                                              children: [
                                                if (status == 'pending')
                                                  OutlinedButton(
                                                    onPressed: () => _updateRequestStatus(
                                                      req['id'].toString(),
                                                      'approved',
                                                    ),
                                                    child: const Text('Onayla',
                                                        style: TextStyle(fontSize: 12)),
                                                  ),
                                                if (status == 'pending' || status == 'approved')
                                                  OutlinedButton(
                                                    onPressed: () => _updateRequestStatus(
                                                      req['id'].toString(),
                                                      'ordered',
                                                    ),
                                                    child: const Text('Sipariş Verildi',
                                                        style: TextStyle(fontSize: 12)),
                                                  ),
                                                if (status == 'ordered')
                                                  FilledButton(
                                                    onPressed: () => _updateRequestStatus(
                                                      req['id'].toString(),
                                                      'received',
                                                    ),
                                                    child: const Text('Teslim Alındı',
                                                        style: TextStyle(fontSize: 12)),
                                                  ),
                                              ],
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                  );
                                },
                              )
                        : _items.isEmpty
                            ? ListView(
                                children: const [
                                  SizedBox(height: 80),
                                  Center(
                                    child: Text(
                                      'Depoda henüz tanımlı malzeme yok.',
                                      style: TextStyle(color: AppColors.textSecondary),
                                    ),
                                  ),
                                ],
                              )
                            : ListView.builder(
                                padding: const EdgeInsets.fromLTRB(12, 6, 12, 84),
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
                                        style: const TextStyle(
                                            fontSize: 13, fontWeight: FontWeight.w700),
                                      ),
                                      subtitle: Text(
                                        'Raf: ${it['shelf_location'] ?? '-'} · Min: $min ${it['unit']}',
                                        style: const TextStyle(fontSize: 11),
                                      ),
                                      trailing: Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 10, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: isCrit
                                              ? const Color(0xFFFEE2E2)
                                              : const Color(0xFFD1FAE5),
                                          borderRadius: BorderRadius.circular(12),
                                        ),
                                        child: Text(
                                          '$cur ${it['unit']}',
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w800,
                                            color: isCrit
                                                ? const Color(0xFFB91C1C)
                                                : const Color(0xFF065F46),
                                          ),
                                        ),
                                      ),
                                    ),
                                  );
                                },
                              ),
                  ),
          ),
        ],
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../config/supabase_config.dart';
import '../shifts/on_shift_staff_provider.dart';
import '../theme/app_theme.dart';
import '../utils/error_utils.dart';
import '../widgets/common_widgets.dart';

class MonthlyShiftListScreen extends StatefulWidget {
  const MonthlyShiftListScreen({super.key});

  @override
  State<MonthlyShiftListScreen> createState() => _MonthlyShiftListScreenState();
}

class _MonthlyShiftListScreenState extends State<MonthlyShiftListScreen> {
  late DateTime _selectedMonth;
  bool _loading = true;
  List<Map<String, dynamic>> _staff = [];
  // key: "${staffId}__${YYYY-MM-DD}" -> {shift_code, is_night_on_call}
  Map<String, Map<String, dynamic>> _scheduleMap = {};

  static const _wdShort = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _selectedMonth = DateTime(now.year, now.month, 1);
    _load();
  }

  String _isoDate(int year, int month, int day) {
    return '${year.toString().padLeft(4, '0')}-'
        '${month.toString().padLeft(2, '0')}-'
        '${day.toString().padLeft(2, '0')}';
  }

  int get _daysInMonth =>
      DateTime(_selectedMonth.year, _selectedMonth.month + 1, 0).day;

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final start = _isoDate(_selectedMonth.year, _selectedMonth.month, 1);
      final end =
          _isoDate(_selectedMonth.year, _selectedMonth.month, _daysInMonth);

      final results = await Future.wait([
        SupabaseConfig.client
            .from('shift_staff')
            .select('id, full_name, department, phone, sort_order, is_active')
            .eq('is_active', true)
            .order('sort_order', ascending: true)
            .order('full_name', ascending: true),
        SupabaseConfig.client
            .from('shift_schedules')
            .select('staff_id, shift_date, shift_code, is_night_on_call')
            .gte('shift_date', start)
            .lte('shift_date', end),
      ]);

      final staffList = (results[0] as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      final schedMap = <String, Map<String, dynamic>>{};
      for (final raw in (results[1] as List)) {
        final row = Map<String, dynamic>.from(raw as Map);
        final key = '${row['staff_id']}__${row['shift_date']}';
        schedMap[key] = row;
      }

      if (mounted) {
        setState(() {
          _staff = staffList;
          _scheduleMap = schedMap;
        });
      }
    } catch (e) {
      if (mounted) showAppSnack(context, friendlyError(e), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _changeMonth(int delta) {
    setState(() {
      _selectedMonth =
          DateTime(_selectedMonth.year, _selectedMonth.month + delta, 1);
    });
    _load();
  }

  Color _cellBg(String? code) {
    switch (code) {
      case 'S':
        return const Color(0xFFE0F2FE);
      case 'A':
        return const Color(0xFFFEF3C7);
      case 'HT':
        return const Color(0xFFD1FAE5);
      case 'YI':
        return const Color(0xFFEDE9FE);
      case 'R':
        return const Color(0xFFFFE4E6);
      default:
        return Colors.transparent;
    }
  }

  Color _cellFg(String? code) {
    switch (code) {
      case 'S':
        return const Color(0xFF0C4A6E);
      case 'A':
        return const Color(0xFF78350F);
      case 'HT':
        return const Color(0xFF065F46);
      case 'YI':
        return const Color(0xFF4C1D95);
      case 'R':
        return const Color(0xFF9F1239);
      default:
        return AppColors.textSecondary;
    }
  }

  @override
  Widget build(BuildContext context) {
    final monthTitle =
        DateFormat('MMMM yyyy', 'tr_TR').format(_selectedMonth).toUpperCase();
    final now = DateTime.now();
    final todayIso = _isoDate(now.year, now.month, now.day);
    final totalDays = _daysInMonth;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Aylık Vardiya Listesi'),
        actions: [
          IconButton(
            tooltip: 'Yenile',
            onPressed: _load,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: Column(
        children: [
          // Ay seçici bar
          Container(
            color: AppColors.white,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(
              children: [
                IconButton.filledTonal(
                  onPressed: () => _changeMonth(-1),
                  icon: const Icon(Icons.chevron_left_rounded),
                ),
                Expanded(
                  child: Text(
                    monthTitle,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w800,
                      color: AppColors.primaryNavy,
                    ),
                  ),
                ),
                IconButton.filledTonal(
                  onPressed: () => _changeMonth(1),
                  icon: const Icon(Icons.chevron_right_rounded),
                ),
              ],
            ),
          ),
          // Renk açıklama bandı
          Container(
            width: double.infinity,
            color: AppColors.background,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            child: Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                _LegendPill(code: 'S', label: '07:30-15:30', bg: _cellBg('S'), fg: _cellFg('S')),
                _LegendPill(code: 'A', label: '15:30-23:30', bg: _cellBg('A'), fg: _cellFg('A')),
                _LegendPill(code: 'HT', label: 'İzin', bg: _cellBg('HT'), fg: _cellFg('HT')),
                _LegendPill(code: 'YI', label: 'Yıllık', bg: _cellBg('YI'), fg: _cellFg('YI')),
                _LegendPill(code: 'R', label: 'Rapor', bg: _cellBg('R'), fg: _cellFg('R')),
              ],
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _staff.isEmpty
                    ? const Center(
                        child: Text(
                          'Kayıtlı vardiya personeli bulunamadı.',
                          style: TextStyle(color: AppColors.textSecondary),
                        ),
                      )
                    : _scheduleMap.isEmpty
                        ? Center(
                            child: Padding(
                              padding: const EdgeInsets.all(24),
                              child: Text(
                                '$monthTitle ayı için henüz vardiya listesi yayınlanmadı.',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  color: AppColors.textSecondary,
                                  fontSize: 13.5,
                                ),
                              ),
                            ),
                          )
                        : SingleChildScrollView(
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                // Sabit sol personel sütunu
                                SizedBox(
                                  width: 134,
                                  child: Column(
                                    children: [
                                      Container(
                                        height: 40,
                                        alignment: Alignment.centerLeft,
                                        padding: const EdgeInsets.symmetric(horizontal: 8),
                                        decoration: const BoxDecoration(
                                          color: AppColors.primarySoft,
                                          border: Border(
                                            bottom: BorderSide(color: AppColors.border),
                                            right: BorderSide(color: AppColors.border),
                                          ),
                                        ),
                                        child: const Text(
                                          'PERSONEL',
                                          style: TextStyle(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w800,
                                            color: AppColors.primaryNavy,
                                          ),
                                        ),
                                      ),
                                      for (final m in _staff)
                                        InkWell(
                                          onTap: () {
                                            final phone = m['phone']?.toString();
                                            if (sanitizePhoneForDialer(phone).isNotEmpty) {
                                              dialPhoneNumber(phone!);
                                            } else {
                                              showAppSnack(
                                                context,
                                                '${m['full_name']} için telefon kayıtlı değil.',
                                              );
                                            }
                                          },
                                          child: Container(
                                            height: 44,
                                            padding: const EdgeInsets.symmetric(horizontal: 8),
                                            decoration: const BoxDecoration(
                                              color: AppColors.white,
                                              border: Border(
                                                bottom: BorderSide(color: AppColors.border),
                                                right: BorderSide(color: AppColors.border),
                                              ),
                                            ),
                                            child: Row(
                                              children: [
                                                Expanded(
                                                  child: Column(
                                                    mainAxisAlignment: MainAxisAlignment.center,
                                                    crossAxisAlignment: CrossAxisAlignment.start,
                                                    children: [
                                                      Text(
                                                        m['full_name']?.toString() ?? '-',
                                                        maxLines: 1,
                                                        overflow: TextOverflow.ellipsis,
                                                        style: const TextStyle(
                                                          fontSize: 11,
                                                          fontWeight: FontWeight.w800,
                                                          color: AppColors.primaryNavy,
                                                        ),
                                                      ),
                                                      Text(
                                                        m['department']?.toString() ?? '',
                                                        maxLines: 1,
                                                        overflow: TextOverflow.ellipsis,
                                                        style: const TextStyle(
                                                          fontSize: 9.5,
                                                          color: AppColors.textSecondary,
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                                if (sanitizePhoneForDialer(m['phone']?.toString()).isNotEmpty)
                                                  const Icon(
                                                    Icons.phone_rounded,
                                                    size: 13,
                                                    color: AppColors.accentTurquoise,
                                                  ),
                                              ],
                                            ),
                                          ),
                                        ),
                                      // Gece nöbetçisi başlığı
                                      Container(
                                        height: 36,
                                        alignment: Alignment.centerLeft,
                                        padding: const EdgeInsets.symmetric(horizontal: 8),
                                        decoration: const BoxDecoration(
                                          color: Color(0xFFEEF2FF),
                                          border: Border(
                                            bottom: BorderSide(color: AppColors.border),
                                            right: BorderSide(color: AppColors.border),
                                          ),
                                        ),
                                        child: const Text(
                                          'GECE NÖBETÇİ',
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w800,
                                            color: Color(0xFF312E81),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                // Yatay kaydırılabilir 1..31 gün tablosu
                                Expanded(
                                  child: SingleChildScrollView(
                                    scrollDirection: Axis.horizontal,
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        // Gün başlık satırı
                                        Row(
                                          children: [
                                            for (int day = 1; day <= totalDays; day++)
                                              Builder(
                                                builder: (_) {
                                                  final dt = DateTime(_selectedMonth.year, _selectedMonth.month, day);
                                                  final iso = _isoDate(_selectedMonth.year, _selectedMonth.month, day);
                                                  final isToday = iso == todayIso;
                                                  final isWeekend = dt.weekday >= 6;
                                                  return Container(
                                                    width: 36,
                                                    height: 40,
                                                    alignment: Alignment.center,
                                                    decoration: BoxDecoration(
                                                      color: isToday
                                                          ? AppColors.primaryNavy
                                                          : isWeekend
                                                              ? const Color(0xFFFFFBEB)
                                                              : AppColors.primarySoft,
                                                      border: const Border(
                                                        bottom: BorderSide(color: AppColors.border),
                                                        right: BorderSide(color: AppColors.border, width: 0.5),
                                                      ),
                                                    ),
                                                    child: Column(
                                                      mainAxisAlignment: MainAxisAlignment.center,
                                                      children: [
                                                        Text(
                                                          '$day',
                                                          style: TextStyle(
                                                            fontSize: 11.5,
                                                            fontWeight: FontWeight.w800,
                                                            color: isToday
                                                                ? AppColors.white
                                                                : AppColors.primaryNavy,
                                                          ),
                                                        ),
                                                        Text(
                                                          _wdShort[dt.weekday - 1],
                                                          style: TextStyle(
                                                            fontSize: 9,
                                                            fontWeight: FontWeight.w600,
                                                            color: isToday
                                                                ? AppColors.white.withValues(alpha: 0.85)
                                                                : AppColors.textSecondary,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                  );
                                                },
                                              ),
                                          ],
                                        ),
                                        // Personel satırları
                                        for (final m in _staff)
                                          Row(
                                            children: [
                                              for (int day = 1; day <= totalDays; day++)
                                                Builder(
                                                  builder: (_) {
                                                    final iso = _isoDate(_selectedMonth.year, _selectedMonth.month, day);
                                                    final cell = _scheduleMap['${m['id']}__$iso'];
                                                    final code = cell?['shift_code']?.toString();
                                                    final isNight = cell?['is_night_on_call'] == true;
                                                    return Container(
                                                      width: 36,
                                                      height: 44,
                                                      alignment: Alignment.center,
                                                      decoration: BoxDecoration(
                                                        color: _cellBg(code),
                                                        border: Border(
                                                          bottom: const BorderSide(color: AppColors.border),
                                                          right: BorderSide(
                                                            color: iso == todayIso
                                                                ? AppColors.primaryNavy
                                                                : AppColors.border,
                                                            width: iso == todayIso ? 1.2 : 0.5,
                                                          ),
                                                        ),
                                                      ),
                                                      child: Stack(
                                                        alignment: Alignment.center,
                                                        children: [
                                                          Text(
                                                            code ?? '-',
                                                            style: TextStyle(
                                                              fontSize: 11,
                                                              fontWeight: FontWeight.w800,
                                                              color: _cellFg(code),
                                                            ),
                                                          ),
                                                          if (isNight)
                                                            const Positioned(
                                                              top: 2,
                                                              right: 2,
                                                              child: Icon(
                                                                Icons.nightlight_round,
                                                                size: 9,
                                                                color: Color(0xFF312E81),
                                                              ),
                                                            ),
                                                        ],
                                                      ),
                                                    );
                                                  },
                                                ),
                                            ],
                                          ),
                                        // Gece nöbetçisi alt bandı
                                        Row(
                                          children: [
                                            for (int day = 1; day <= totalDays; day++)
                                              Builder(
                                                builder: (_) {
                                                  final iso = _isoDate(_selectedMonth.year, _selectedMonth.month, day);
                                                  String shortName = '-';
                                                  for (final m in _staff) {
                                                    final cell = _scheduleMap['${m['id']}__$iso'];
                                                    if (cell?['is_night_on_call'] == true) {
                                                      final first = (m['full_name']?.toString() ?? '').split(' ').first;
                                                      shortName = first.length > 5 ? first.substring(0, 5) : first;
                                                      break;
                                                    }
                                                  }
                                                  return Container(
                                                    width: 36,
                                                    height: 36,
                                                    alignment: Alignment.center,
                                                    decoration: const BoxDecoration(
                                                      color: Color(0xFFEEF2FF),
                                                      border: Border(
                                                        bottom: BorderSide(color: AppColors.border),
                                                        right: BorderSide(color: AppColors.border, width: 0.5),
                                                      ),
                                                    ),
                                                    child: Text(
                                                      shortName,
                                                      style: const TextStyle(
                                                        fontSize: 8.5,
                                                        fontWeight: FontWeight.w800,
                                                        color: Color(0xFF312E81),
                                                      ),
                                                    ),
                                                  );
                                                },
                                              ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
          ),
        ],
      ),
    );
  }
}

class _LegendPill extends StatelessWidget {
  final String code;
  final String label;
  final Color bg;
  final Color fg;

  const _LegendPill({
    required this.code,
    required this.label,
    required this.bg,
    required this.fg,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
          decoration: BoxDecoration(
            color: bg,
            borderRadius: BorderRadius.circular(5),
          ),
          child: Text(
            code,
            style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: fg),
          ),
        ),
        const SizedBox(width: 3),
        Text(
          label,
          style: const TextStyle(fontSize: 10, color: AppColors.textSecondary),
        ),
      ],
    );
  }
}

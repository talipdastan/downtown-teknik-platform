import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/supabase_config.dart';

enum ActiveShiftSlot { morning, evening, night }

class OnShiftStaffItem {
  final String staffId;
  final String fullName;
  final String department;
  final String? phone;
  final String shiftCode;
  final bool isNightOnCall;
  final int sortOrder;

  const OnShiftStaffItem({
    required this.staffId,
    required this.fullName,
    required this.department,
    required this.phone,
    required this.shiftCode,
    required this.isNightOnCall,
    required this.sortOrder,
  });

  bool get hasPhone => sanitizePhoneForDialer(phone).isNotEmpty;
}

/// Saat bazlı aktif vardiya dilimini belirler:
/// - 07:30 - 15:29 -> Sabah (S)
/// - 15:30 - 23:29 -> Akşam (A)
/// - 23:30 - 07:29 -> Gece Nöbetçi
ActiveShiftSlot resolveActiveShiftSlot(DateTime now) {
  final totalMinutes = now.hour * 60 + now.minute;
  if (totalMinutes >= 7 * 60 + 30 && totalMinutes < 15 * 60 + 30) {
    return ActiveShiftSlot.morning;
  }
  if (totalMinutes >= 15 * 60 + 30 && totalMinutes < 23 * 60 + 30) {
    return ActiveShiftSlot.evening;
  }
  return ActiveShiftSlot.night;
}

String activeShiftSlotLabel(ActiveShiftSlot slot) {
  switch (slot) {
    case ActiveShiftSlot.morning:
      return 'Sabah Vardiyası (07:30 - 15:30)';
    case ActiveShiftSlot.evening:
      return 'Akşam Vardiyası (15:30 - 23:30)';
    case ActiveShiftSlot.night:
      return 'Gece Nöbetçisi (23:30 - 07:30)';
  }
}

/// Telefon numarasından yalnızca rakam ve başındaki '+' işaretini bırakır.
String sanitizePhoneForDialer(String? raw) {
  if (raw == null || raw.trim().isEmpty) return '';
  final trimmed = raw.trim();
  final hasPlus = trimmed.startsWith('+');
  final digits = trimmed.replaceAll(RegExp(r'[^0-9]'), '');
  if (digits.isEmpty) return '';
  return hasPlus ? '+$digits' : digits;
}

List<OnShiftStaffItem> filterOnShiftStaff(
  List<OnShiftStaffItem> allToday,
  ActiveShiftSlot slot,
) {
  final filtered = allToday.where((item) {
    switch (slot) {
      case ActiveShiftSlot.morning:
        return item.shiftCode == 'S';
      case ActiveShiftSlot.evening:
        return item.shiftCode == 'A';
      case ActiveShiftSlot.night:
        return item.isNightOnCall;
    }
  }).toList();

  filtered.sort((a, b) {
    final bySort = a.sortOrder.compareTo(b.sortOrder);
    if (bySort != 0) return bySort;
    return a.fullName.compareTo(b.fullName);
  });
  return filtered;
}

const MethodChannel _nativePlatformChannel =
    MethodChannel('downtown_teknik/updater');

Future<bool> dialPhoneNumber(String rawPhone) async {
  final sanitized = sanitizePhoneForDialer(rawPhone);
  if (sanitized.isEmpty) return false;
  try {
    final ok = await _nativePlatformChannel.invokeMethod<bool>(
      'dialPhoneNumber',
      {'phone': sanitized},
    );
    return ok == true;
  } catch (_) {
    return false;
  }
}

String _formatTodayIso(DateTime now) {
  final y = now.year.toString().padLeft(4, '0');
  final m = now.month.toString().padLeft(2, '0');
  final d = now.day.toString().padLeft(2, '0');
  return '$y-$m-$d';
}

final todayShiftsProvider =
    FutureProvider.autoDispose<List<OnShiftStaffItem>>((ref) async {
  final todayIso = _formatTodayIso(DateTime.now());
  try {
    final rows = await SupabaseConfig.client
        .from('shift_schedules')
        .select(
          'staff_id, shift_code, is_night_on_call, shift_staff(id, full_name, department, phone, sort_order, is_active)',
        )
        .eq('shift_date', todayIso);

    final list = <OnShiftStaffItem>[];
    for (final raw in (rows as List)) {
      final row = Map<String, dynamic>.from(raw as Map);
      final staffRaw = row['shift_staff'];
      if (staffRaw is! Map) continue;
      final staff = Map<String, dynamic>.from(staffRaw);
      if (staff['is_active'] == false) continue;

      list.add(
        OnShiftStaffItem(
          staffId: (row['staff_id'] ?? '').toString(),
          fullName: (staff['full_name'] ?? '').toString(),
          department: (staff['department'] ?? 'TEKNİK').toString(),
          phone: staff['phone']?.toString(),
          shiftCode: (row['shift_code'] ?? '').toString(),
          isNightOnCall: row['is_night_on_call'] == true,
          sortOrder: (staff['sort_order'] is num)
              ? (staff['sort_order'] as num).toInt()
              : 0,
        ),
      );
    }
    return list;
  } catch (_) {
    // Tablo henüz migrate edilmemişse veya ağ hatasında ana ekranı bozma
    return const [];
  }
});

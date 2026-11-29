import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../shifts/on_shift_staff_provider.dart';
import '../theme/app_theme.dart';

/// Android Ana Ekranında o an vardiyada olan personellerin adlarını,
/// bölümlerini ve tek dokunuşla arama butonunu gösteren kompakt kart.
class OnShiftStaffCard extends ConsumerStatefulWidget {
  const OnShiftStaffCard({super.key});

  @override
  ConsumerState<OnShiftStaffCard> createState() => _OnShiftStaffCardState();
}

class _OnShiftStaffCardState extends ConsumerState<OnShiftStaffCard> {
  ActiveShiftSlot? _manualSlot;

  ActiveShiftSlot get _effectiveSlot =>
      _manualSlot ?? resolveActiveShiftSlot(DateTime.now());

  Future<void> _handleCall(BuildContext context, OnShiftStaffItem item) async {
    if (!item.hasPhone) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('${item.fullName} için telefon numarası tanımlı değil.'),
        ),
      );
      return;
    }
    final opened = await dialPhoneNumber(item.phone!);
    if (!opened && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Arama ekranı açılamadı (${item.phone}).'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final shiftsAsync = ref.watch(todayShiftsProvider);
    final slot = _effectiveSlot;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 8),
        Padding(
          padding: const EdgeInsets.only(left: 4, right: 4, bottom: 6),
          child: Row(
            children: [
              const Expanded(
                child: Text(
                  'VARDİYADAKİ PERSONEL',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.7,
                    color: AppColors.textSecondary,
                  ),
                ),
              ),
              _ShiftMiniChip(
                label: 'Sabah',
                selected: slot == ActiveShiftSlot.morning,
                onTap: () => setState(() => _manualSlot = ActiveShiftSlot.morning),
              ),
              const SizedBox(width: 4),
              _ShiftMiniChip(
                label: 'Akşam',
                selected: slot == ActiveShiftSlot.evening,
                onTap: () => setState(() => _manualSlot = ActiveShiftSlot.evening),
              ),
              const SizedBox(width: 4),
              _ShiftMiniChip(
                label: 'Gece',
                selected: slot == ActiveShiftSlot.night,
                onTap: () => setState(() => _manualSlot = ActiveShiftSlot.night),
              ),
            ],
          ),
        ),
        Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.turquoiseSoft,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              Icons.schedule_rounded,
                              size: 13,
                              color: AppColors.accentTurquoise,
                            ),
                            const SizedBox(width: 4),
                            Flexible(
                              child: Text(
                                activeShiftSlotLabel(slot),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: AppColors.primaryNavy,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    InkWell(
                      borderRadius: BorderRadius.circular(999),
                      onTap: () => context.push('/shifts/monthly'),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.primarySoft,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.calendar_month_rounded,
                              size: 12,
                              color: AppColors.primaryNavy,
                            ),
                            SizedBox(width: 4),
                            Text(
                              'Aylık Liste',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w800,
                                color: AppColors.primaryNavy,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                shiftsAsync.when(
                  loading: () => const Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: Center(
                      child: SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                    ),
                  ),
                  error: (_, __) => const Padding(
                    padding: EdgeInsets.symmetric(vertical: 8),
                    child: Text(
                      'Vardiya listesi şu an yüklenemedi.',
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ),
                  data: (allToday) {
                    final visible = filterOnShiftStaff(allToday, slot);
                    if (visible.isEmpty) {
                      return const Padding(
                        padding: EdgeInsets.symmetric(vertical: 6),
                        child: Text(
                          'Bu vardiya için bugün kayıtlı personel bulunmuyor.',
                          style: TextStyle(
                            fontSize: 12,
                            color: AppColors.textSecondary,
                          ),
                        ),
                      );
                    }
                    return Column(
                      children: [
                        for (int i = 0; i < visible.length; i++) ...[
                          if (i > 0)
                            const Divider(
                              height: 10,
                              thickness: 0.7,
                              color: AppColors.border,
                            ),
                          _StaffRow(
                            item: visible[i],
                            onCall: () => _handleCall(context, visible[i]),
                          ),
                        ],
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _ShiftMiniChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _ShiftMiniChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(999),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: selected ? AppColors.primaryNavy : AppColors.white,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: selected ? AppColors.primaryNavy : AppColors.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.w700,
            color: selected ? AppColors.white : AppColors.textSecondary,
          ),
        ),
      ),
    );
  }
}

class _StaffRow extends StatelessWidget {
  final OnShiftStaffItem item;
  final VoidCallback onCall;

  const _StaffRow({
    required this.item,
    required this.onCall,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(
            color: AppColors.primarySoft,
            borderRadius: BorderRadius.circular(10),
          ),
          alignment: Alignment.center,
          child: Text(
            item.fullName.isNotEmpty ? item.fullName[0].toUpperCase() : '?',
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w800,
              color: AppColors.primaryNavy,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                item.fullName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w800,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 1),
              Text(
                item.department,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textSecondary,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        InkWell(
          borderRadius: BorderRadius.circular(999),
          onTap: onCall,
          child: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: item.hasPhone
                  ? AppColors.turquoiseSoft
                  : AppColors.background,
              shape: BoxShape.circle,
              border: Border.all(
                color: item.hasPhone
                    ? AppColors.accentTurquoise.withValues(alpha: 0.4)
                    : AppColors.border,
              ),
            ),
            child: Icon(
              Icons.phone_rounded,
              size: 18,
              color: item.hasPhone
                  ? AppColors.accentTurquoise
                  : AppColors.textSecondary,
            ),
          ),
        ),
      ],
    );
  }
}

export type ShiftCode = 'S' | 'A' | 'HT' | 'YI' | 'R';
export type BranchGroup = 'mechanical' | 'electrical' | 'other';

export type ShiftStaffMember = {
  id: string;
  profile_id?: string | null;
  full_name: string;
  department: string;
  branch_group: BranchGroup;
  phone: string | null;
  /** 0=Pazar, 1=Pazartesi, 2=Salı, 3=Çarşamba, 4=Perşembe, 5=Cuma, 6=Cumartesi */
  day_off_weekday: number;
  initial_shift: 'S' | 'A';
  is_night_on_call_eligible: boolean;
  night_on_call_order: number;
  sort_order: number;
  is_active: boolean;
};

export type ShiftScheduleEntry = {
  staff_id: string;
  shift_date: string; // YYYY-MM-DD
  shift_code: ShiftCode;
  is_night_on_call: boolean;
  notes?: string | null;
};

export type DayCoverageWarning = {
  date: string;
  day: number;
  weekdayShort: string;
  branch: 'mechanical' | 'electrical';
  shift: 'S' | 'A';
};

export const WEEKDAY_OPTIONS: Array<{ value: number; label: string; short: string }> = [
  { value: 1, label: 'Pazartesi', short: 'Pzt' },
  { value: 2, label: 'Salı', short: 'Sal' },
  { value: 3, label: 'Çarşamba', short: 'Çar' },
  { value: 4, label: 'Perşembe', short: 'Per' },
  { value: 5, label: 'Cuma', short: 'Cum' },
  { value: 6, label: 'Cumartesi', short: 'Cmt' },
  { value: 0, label: 'Pazar', short: 'Paz' },
];

export const WEEKDAY_SHORT_BY_INDEX: Record<number, string> = {
  0: 'Paz',
  1: 'Pzt',
  2: 'Sal',
  3: 'Çar',
  4: 'Per',
  5: 'Cum',
  6: 'Cmt',
};

export const SHIFT_CODE_CYCLE: ShiftCode[] = ['S', 'A', 'HT', 'YI', 'R'];

export const SHIFT_CODE_LABELS: Record<ShiftCode, { short: string; label: string }> = {
  S: { short: 'S', label: 'Sabah (07:30-15:30)' },
  A: { short: 'A', label: 'Akşam (15:30-23:30)' },
  HT: { short: 'HT', label: 'Hafta Tatili' },
  YI: { short: 'YI', label: 'Yıllık İzin' },
  R: { short: 'R', label: 'Raporlu' },
};

export function formatIsoDate(year: number, month1Based: number, day: number): string {
  const m = String(month1Based).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function getDaysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

export function getMonthDaysMeta(year: number, month1Based: number) {
  const total = getDaysInMonth(year, month1Based);
  return Array.from({ length: total }, (_, idx) => {
    const day = idx + 1;
    const weekday = new Date(year, month1Based - 1, day).getDay();
    return {
      day,
      date: formatIsoDate(year, month1Based, day),
      weekday,
      weekdayShort: WEEKDAY_SHORT_BY_INDEX[weekday] ?? '',
      isWeekend: weekday === 0 || weekday === 6,
    };
  });
}

function resolveStartingShift(
  member: ShiftStaffMember,
  prevMonthEntries: ShiftScheduleEntry[]
): 'S' | 'A' {
  const mine = prevMonthEntries
    .filter((e) => e.staff_id === member.id)
    .sort((a, b) => a.shift_date.localeCompare(b.shift_date));

  if (mine.length === 0) return member.initial_shift;

  const last = mine[mine.length - 1];
  const lastWork = [...mine].reverse().find((e) => e.shift_code === 'S' || e.shift_code === 'A');
  if (!lastWork) return member.initial_shift;

  // Eğer önceki ayın son günü HT ise yeni gün diğer vardiyayla başlar
  if (last.shift_code === 'HT') {
    return lastWork.shift_code === 'S' ? 'A' : 'S';
  }
  return lastWork.shift_code === 'S' ? 'S' : 'A';
}

function resolveStartingNightIndex(
  eligible: ShiftStaffMember[],
  prevMonthEntries: ShiftScheduleEntry[]
): number {
  if (eligible.length === 0) return 0;
  const prevNight = prevMonthEntries
    .filter((e) => e.is_night_on_call)
    .sort((a, b) => a.shift_date.localeCompare(b.shift_date));
  if (prevNight.length === 0) return 0;

  const lastStaffId = prevNight[prevNight.length - 1].staff_id;
  const idx = eligible.findIndex((m) => m.id === lastStaffId);
  return idx >= 0 ? idx : 0;
}

/**
 * Seçilen ay ve personel izin günü ayarlarına göre 6 çalışma → 1 HT → vardiya değişimi (S ↔ A)
 * mantığıyla tüm ayın vardiya listesini ve Pazartesi devirli gece nöbetini otomatik üretir.
 */
export function generateMonthlyShiftPlan(params: {
  year: number;
  month: number; // 1..12
  staff: ShiftStaffMember[];
  prevMonthEntries?: ShiftScheduleEntry[];
  usePrevMonthContinuation?: boolean;
}): ShiftScheduleEntry[] {
  const {
    year,
    month,
    staff,
    prevMonthEntries = [],
    usePrevMonthContinuation = true,
  } = params;

  const activeStaff = staff
    .filter((m) => m.is_active)
    .sort((a, b) => a.sort_order - b.sort_order || a.full_name.localeCompare(b.full_name, 'tr'));

  const days = getMonthDaysMeta(year, month);
  const nightEligible = activeStaff
    .filter((m) => m.is_night_on_call_eligible)
    .sort((a, b) => a.night_on_call_order - b.night_on_call_order || a.sort_order - b.sort_order);

  // Pazartesi günleri değişen gece nöbetçisi haritası (date -> staff_id)
  const nightMap = new Map<string, string>();
  if (nightEligible.length > 0) {
    let nightIdx = usePrevMonthContinuation
      ? resolveStartingNightIndex(nightEligible, prevMonthEntries)
      : 0;
    const hasPrevNight =
      usePrevMonthContinuation && prevMonthEntries.some((e) => e.is_night_on_call);

    days.forEach((d, idx) => {
      if (d.weekday === 1 && (idx > 0 || hasPrevNight)) {
        nightIdx = (nightIdx + 1) % nightEligible.length;
      }
      nightMap.set(d.date, nightEligible[nightIdx].id);
    });
  }

  const entries: ShiftScheduleEntry[] = [];

  for (const member of activeStaff) {
    let currentShift: 'S' | 'A' = usePrevMonthContinuation
      ? resolveStartingShift(member, prevMonthEntries)
      : member.initial_shift;

    for (const d of days) {
      const isNight = nightMap.get(d.date) === member.id;
      if (d.weekday === member.day_off_weekday) {
        entries.push({
          staff_id: member.id,
          shift_date: d.date,
          shift_code: 'HT',
          is_night_on_call: isNight,
        });
        // Hafta tatili sonrası vardiya değişir (S ↔ A)
        currentShift = currentShift === 'S' ? 'A' : 'S';
      } else {
        entries.push({
          staff_id: member.id,
          shift_date: d.date,
          shift_code: currentShift,
          is_night_on_call: isNight,
        });
      }
    }
  }

  return entries;
}

export function analyzeShiftCoverage(params: {
  year: number;
  month: number;
  staff: ShiftStaffMember[];
  entries: ShiftScheduleEntry[];
}): DayCoverageWarning[] {
  const { year, month, staff, entries } = params;
  const activeStaff = staff.filter((m) => m.is_active);
  const mechIds = new Set(activeStaff.filter((m) => m.branch_group === 'mechanical').map((m) => m.id));
  const elecIds = new Set(activeStaff.filter((m) => m.branch_group === 'electrical').map((m) => m.id));

  const byDate = new Map<string, ShiftScheduleEntry[]>();
  for (const e of entries) {
    const list = byDate.get(e.shift_date) ?? [];
    list.push(e);
    byDate.set(e.shift_date, list);
  }

  const warnings: DayCoverageWarning[] = [];
  for (const d of getMonthDaysMeta(year, month)) {
    const dayEntries = byDate.get(d.date) ?? [];
    if (mechIds.size > 0) {
      const ms = dayEntries.filter((e) => mechIds.has(e.staff_id) && e.shift_code === 'S').length;
      const ma = dayEntries.filter((e) => mechIds.has(e.staff_id) && e.shift_code === 'A').length;
      if (ms === 0) warnings.push({ date: d.date, day: d.day, weekdayShort: d.weekdayShort, branch: 'mechanical', shift: 'S' });
      if (ma === 0) warnings.push({ date: d.date, day: d.day, weekdayShort: d.weekdayShort, branch: 'mechanical', shift: 'A' });
    }
    if (elecIds.size > 0) {
      const es = dayEntries.filter((e) => elecIds.has(e.staff_id) && e.shift_code === 'S').length;
      const ea = dayEntries.filter((e) => elecIds.has(e.staff_id) && e.shift_code === 'A').length;
      if (es === 0) warnings.push({ date: d.date, day: d.day, weekdayShort: d.weekdayShort, branch: 'electrical', shift: 'S' });
      if (ea === 0) warnings.push({ date: d.date, day: d.day, weekdayShort: d.weekdayShort, branch: 'electrical', shift: 'A' });
    }
  }
  return warnings;
}

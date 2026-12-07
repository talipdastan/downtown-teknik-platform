import { createClient } from '@/core/supabase/client';
import { formatDate } from '@/core/constants';
import {
  formatIsoDate,
  getDaysInMonth,
  type ShiftScheduleEntry,
  type ShiftStaffMember,
} from './shiftGenerator';

export async function fetchShiftStaff(): Promise<ShiftStaffMember[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('shift_staff')
    .select(
      'id, profile_id, full_name, department, branch_group, phone, day_off_weekday, initial_shift, is_night_on_call_eligible, night_on_call_order, sort_order, is_active'
    )
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('full_name', { ascending: true });

  if (error) throw error;
  return (data as ShiftStaffMember[]) ?? [];
}

export async function upsertShiftStaffMember(
  member: Omit<ShiftStaffMember, 'id'> & { id?: string }
): Promise<ShiftStaffMember> {
  const supabase = createClient();
  const payload = {
    ...(member.id ? { id: member.id } : {}),
    profile_id: member.profile_id ?? null,
    full_name: member.full_name.trim(),
    department: member.department.trim() || 'MEKANİK',
    branch_group: member.branch_group,
    phone: member.phone?.trim() || null,
    day_off_weekday: member.day_off_weekday,
    initial_shift: member.initial_shift,
    is_night_on_call_eligible: member.is_night_on_call_eligible,
    night_on_call_order: member.night_on_call_order,
    sort_order: member.sort_order,
    is_active: member.is_active,
  };

  const { data, error } = await supabase
    .from('shift_staff')
    .upsert(payload)
    .select(
      'id, profile_id, full_name, department, branch_group, phone, day_off_weekday, initial_shift, is_night_on_call_eligible, night_on_call_order, sort_order, is_active'
    )
    .single();

  if (error) throw error;
  return data as ShiftStaffMember;
}

export async function deactivateShiftStaffMember(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('shift_staff')
    .update({ is_active: false })
    .eq('id', id);
  if (error) throw error;
}

export async function fetchMonthShiftSchedules(
  year: number,
  month: number
): Promise<ShiftScheduleEntry[]> {
  const supabase = createClient();
  const startDate = formatIsoDate(year, month, 1);
  const endDate = formatIsoDate(year, month, getDaysInMonth(year, month));

  const { data, error } = await supabase
    .from('shift_schedules')
    .select('staff_id, shift_date, shift_code, is_night_on_call, notes')
    .gte('shift_date', startDate)
    .lte('shift_date', endDate)
    .order('shift_date', { ascending: true });

  if (error) throw error;
  return (data as ShiftScheduleEntry[]) ?? [];
}

export async function saveMonthShiftSchedules(
  entries: ShiftScheduleEntry[],
  createdBy: string | null
): Promise<void> {
  if (entries.length === 0) return;
  const supabase = createClient();
  const rows = entries.map((e) => ({
    staff_id: e.staff_id,
    shift_date: e.shift_date,
    shift_code: e.shift_code,
    is_night_on_call: e.is_night_on_call,
    notes: e.notes ?? null,
    created_by: createdBy,
  }));

  const { error } = await supabase
    .from('shift_schedules')
    .upsert(rows, { onConflict: 'staff_id,shift_date' });
  if (error) throw error;
}

export type ShiftType = 'morning' | 'evening' | 'night';

export type ActiveShiftGuardResult = {
  allowed: boolean;
  lockedType: ShiftType | null;
  reason: string;
};

export type StaffContextResult = {
  branchGroup: string;
  schedules: {
    shift_date: string;
    shift_code: string;
    is_night_on_call: boolean;
  }[];
};

function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getPastDateIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return toLocalIsoDate(d);
}

export async function fetchMyActiveShiftGuard(
  profileId: string
): Promise<ActiveShiftGuardResult> {
  const supabase = createClient();
  const { data: staff } = await supabase
    .from('shift_staff')
    .select('id, branch_group')
    .eq('profile_id', profileId)
    .eq('is_active', true)
    .maybeSingle();

  if (!staff) return { allowed: true, lockedType: null, reason: '' };

  const todayIso = toLocalIsoDate(new Date());
  const { data: sched } = await supabase
    .from('shift_schedules')
    .select('shift_date, shift_code, is_night_on_call')
    .eq('staff_id', staff.id)
    .eq('shift_date', todayIso)
    .maybeSingle();

  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();

  if (mins >= 1410 && sched?.is_night_on_call) {
    return { allowed: true, lockedType: 'night', reason: '' };
  }
  if (!sched) {
    return {
      allowed: false,
      lockedType: null,
      reason: `Bugün (${formatDate(todayIso)}) vardiya çizelgenizde aktif görev bulunmuyor.`,
    };
  }
  if (sched.shift_code === 'HT' || sched.shift_code === 'YI' || sched.shift_code === 'R') {
    return {
      allowed: false,
      lockedType: null,
      reason: `Bugün izinli/raporlu (${sched.shift_code}) göründüğünüz için vardiya devri yapamazsınız.`,
    };
  }
  if (sched.shift_code === 'S') {
    if (mins < 7 * 60 + 30) {
      return {
        allowed: false,
        lockedType: 'morning',
        reason: 'Bugün Sabah Vardiyasındasınız (07:30 - 15:30). Vardiyanız başlamadan devir yapılamaz.',
      };
    }
    if (mins > 16 * 60) {
      return {
        allowed: false,
        lockedType: 'morning',
        reason: 'Sabah vardiyası (07:30 - 15:30) devir süresi dolmuştur (en geç 16:00).',
      };
    }
    return { allowed: true, lockedType: 'morning', reason: '' };
  }
  if (sched.shift_code === 'A') {
    if (mins < 15 * 60 + 30) {
      return {
        allowed: false,
        lockedType: 'evening',
        reason: 'Bugün Akşam Vardiyasındasınız (15:30 - 23:30). Vardiyanız 15:30 itibarıyla başlamadan devir yapılamaz.',
      };
    }
    return { allowed: true, lockedType: 'evening', reason: '' };
  }
  return {
    allowed: false,
    lockedType: null,
    reason: 'Aktif vardiyada olmadığınız için devir yapılamaz.',
  };
}

export async function fetchMyStaffContext(
  profileId: string
): Promise<StaffContextResult> {
  const supabase = createClient();
  const { data: staff } = await supabase
    .from('shift_staff')
    .select('id, branch_group')
    .eq('profile_id', profileId)
    .eq('is_active', true)
    .maybeSingle();

  if (!staff) {
    return { branchGroup: 'all', schedules: [] };
  }

  const { data: scheds } = await supabase
    .from('shift_schedules')
    .select('shift_date, shift_code, is_night_on_call')
    .eq('staff_id', staff.id)
    .gte('shift_date', getPastDateIso(2));

  return {
    branchGroup: (staff.branch_group as string) || 'all',
    schedules:
      (scheds as StaffContextResult['schedules']) ?? [],
  };
}

export async function fetchShiftHandovers<T>(params: {
  rangeMode: 'week' | 'today' | 'date';
  filterDate: string;
  trimmedSearch: string;
}): Promise<T[]> {
  const supabase = createClient();
  let query = supabase
    .from('shift_handovers')
    .select(
      'id, outgoing_user_id, shift_date, shift_type, branch_group, summary_notes, completed_work, pending_work, important_notes, target_recipients, incoming_notes, status, handed_over_at, accepted_at, open_critical_snapshot, energy_alerts_snapshot, outgoing:profiles!shift_handovers_outgoing_user_id_fkey(full_name), incoming:profiles!shift_handovers_incoming_user_id_fkey(full_name), departments(name), shift_handover_reads(user_id, read_at, profiles(full_name))'
    );

  if (params.trimmedSearch.length >= 2) {
    const esc = params.trimmedSearch.replace(/[%_,()]/g, ' ').trim();
    query = query.or(
      `completed_work.ilike.%${esc}%,pending_work.ilike.%${esc}%,important_notes.ilike.%${esc}%,summary_notes.ilike.%${esc}%`
    );
  } else if (params.rangeMode === 'today') {
    query = query.eq('shift_date', toLocalIsoDate(new Date()));
  } else if (params.rangeMode === 'date' && params.filterDate) {
    query = query.eq('shift_date', params.filterDate);
  } else {
    query = query.gte('shift_date', getPastDateIso(6));
  }

  const { data, error } = await query
    .order('shift_date', { ascending: false })
    .order('handed_over_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data as unknown as T[]) ?? [];
}

export async function createShiftHandover(params: {
  shiftDate: string;
  shiftType: ShiftType;
  departmentId: string | null;
  branchGroup: string | null;
  completedWork: string | null;
  pendingWork: string | null;
  importantNotes: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('rpc_create_shift_handover', {
    p_shift_date: params.shiftDate,
    p_shift_type: params.shiftType,
    p_department_id: params.departmentId,
    p_summary_notes: null,
    p_branch_group: params.branchGroup,
    p_completed_work: params.completedWork,
    p_pending_work: params.pendingWork,
    p_important_notes: params.importantNotes,
  });
  if (error) throw error;
}

export async function updateShiftHandover(
  id: string,
  payload: {
    shift_date: string;
    shift_type: ShiftType;
    completed_work: string | null;
    pending_work: string | null;
    important_notes: string | null;
    summary_notes: string;
  }
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('shift_handovers')
    .update(payload)
    .eq('id', id);
  if (error) throw error;
}

export async function markShiftHandoverRead(
  handoverId: string,
  userId: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('shift_handover_reads')
    .upsert(
      { handover_id: handoverId, user_id: userId },
      { onConflict: 'handover_id,user_id' }
    );
  if (error) throw error;
}

export async function deleteShiftHandover(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('shift_handovers')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

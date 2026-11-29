import { createClient } from '@/core/supabase/client';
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

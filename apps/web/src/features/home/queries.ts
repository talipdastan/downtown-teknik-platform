import { createClient } from '@/core/supabase/client';

export type ActiveShiftSlot = 'morning' | 'evening' | 'night';

export type HomeOnShiftPerson = {
  staff_id: string;
  full_name: string;
  department: string;
  branch_group: string;
  phone: string | null;
  shift_code: string;
  is_night_on_call: boolean;
  sort_order: number;
};

export type HomeHandoverItem = {
  id: string;
  outgoing_user_id: string;
  shift_date: string;
  shift_type: 'morning' | 'evening' | 'night';
  branch_group: 'electrical' | 'mechanical' | 'all';
  summary_notes: string;
  completed_work: string | null;
  pending_work: string | null;
  important_notes: string | null;
  target_recipients: Array<{ profile_id?: string | null; full_name?: string }> | null;
  shift_handover_reads?: Array<{ user_id: string; read_at: string }> | null;
  handed_over_at: string;
  outgoing?: { full_name: string } | null;
};

export type HomeDashboardSummary = {
  openTicketsCount: number;
  urgentTicketsCount: number;
  reactiveAlertCount: number;
  criticalStockCount: number;
  totalStockCount: number;
  todayShifts: HomeOnShiftPerson[];
  latestHandover: HomeHandoverItem | null;
};

export function resolveActiveShiftSlot(now: Date = new Date()): ActiveShiftSlot {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins >= 7 * 60 + 30 && mins < 15 * 60 + 30) return 'morning';
  if (mins >= 15 * 60 + 30 && mins < 23 * 60 + 30) return 'evening';
  return 'night';
}

export function getActiveShiftMeta(slot: ActiveShiftSlot): {
  label: string;
  hours: string;
  nextLabel: string;
} {
  if (slot === 'morning') {
    return {
      label: 'Sabah Vardiyası',
      hours: '07:30 - 15:30',
      nextLabel: 'Akşam (15:30 - 23:30)',
    };
  }
  if (slot === 'evening') {
    return {
      label: 'Akşam Vardiyası',
      hours: '15:30 - 23:30',
      nextLabel: 'Gece / Sabah (07:30)',
    };
  }
  return {
    label: 'Gece Nöbetçisi',
    hours: '23:30 - 07:30',
    nextLabel: 'Sabah (07:30 - 15:30)',
  };
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function fetchHomeDashboardSummary(): Promise<HomeDashboardSummary> {
  const supabase = createClient();
  const todayIso = getTodayIsoLocal();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [ticketsRes, shiftsRes, handoverRes, energyRes, stockRes] = await Promise.allSettled([
    supabase
      .from('tickets')
      .select('id, priority, status')
      .not('status', 'in', '(resolved,closed,cancelled)')
      .limit(200),
    supabase
      .from('shift_schedules')
      .select('staff_id, shift_code, is_night_on_call, shift_staff(id, full_name, department, branch_group, phone, sort_order, is_active)')
      .eq('shift_date', todayIso),
    supabase
      .from('shift_handovers')
      .select('id, outgoing_user_id, shift_date, shift_type, branch_group, summary_notes, completed_work, pending_work, important_notes, target_recipients, handed_over_at, outgoing:profiles!shift_handovers_outgoing_user_id_fkey(full_name), shift_handover_reads(user_id, read_at)')
      .order('handed_over_at', { ascending: false })
      .limit(1),
    supabase
      .from('meter_readings')
      .select('id, inductive_percent, capacitive_percent')
      .gte('created_at', since24h)
      .limit(200),
    supabase
      .from('inventory_items')
      .select('id, current_stock, min_stock')
      .eq('is_active', true)
      .limit(500),
  ]);

  let openTicketsCount = 0;
  let urgentTicketsCount = 0;
  if (ticketsRes.status === 'fulfilled' && !ticketsRes.value.error) {
    const rows = ticketsRes.value.data ?? [];
    openTicketsCount = rows.length;
    urgentTicketsCount = rows.filter((t) => t.priority === 'urgent').length;
  }

  const todayShifts: HomeOnShiftPerson[] = [];
  if (shiftsRes.status === 'fulfilled' && !shiftsRes.value.error) {
    for (const raw of shiftsRes.value.data ?? []) {
      const staff = raw.shift_staff as unknown as {
        id: string;
        full_name: string;
        department: string;
        branch_group: string;
        phone: string | null;
        sort_order: number;
        is_active: boolean;
      } | null;
      if (!staff || !staff.is_active) continue;
      todayShifts.push({
        staff_id: raw.staff_id,
        full_name: staff.full_name,
        department: staff.department,
        branch_group: staff.branch_group,
        phone: staff.phone,
        shift_code: raw.shift_code,
        is_night_on_call: Boolean(raw.is_night_on_call),
        sort_order: staff.sort_order ?? 0,
      });
    }
    todayShifts.sort((a, b) => a.sort_order - b.sort_order || a.full_name.localeCompare(b.full_name, 'tr'));
  }

  let latestHandover: HomeHandoverItem | null = null;
  if (handoverRes.status === 'fulfilled' && !handoverRes.value.error && handoverRes.value.data?.length) {
    latestHandover = handoverRes.value.data[0] as unknown as HomeHandoverItem;
  }

  let reactiveAlertCount = 0;
  if (energyRes.status === 'fulfilled' && !energyRes.value.error) {
    reactiveAlertCount = (energyRes.value.data ?? []).filter(
      (r) => Number(r.inductive_percent ?? 0) >= 20 || Number(r.capacitive_percent ?? 0) >= 15
    ).length;
  }

  let criticalStockCount = 0;
  let totalStockCount = 0;
  if (stockRes.status === 'fulfilled' && !stockRes.value.error) {
    const items = stockRes.value.data ?? [];
    totalStockCount = items.length;
    criticalStockCount = items.filter(
      (i) => Number(i.current_stock ?? 0) <= Number(i.min_stock ?? 0)
    ).length;
  }

  return {
    openTicketsCount,
    urgentTicketsCount,
    reactiveAlertCount,
    criticalStockCount,
    totalStockCount,
    todayShifts,
    latestHandover,
  };
}

import { createClient } from '@/core/supabase/client';

export async function fetchMaintenanceData<TPlan, TExec, TOption>(): Promise<{
  plans: TPlan[];
  executions: TExec[];
  equipments: TOption[];
  departments: TOption[];
}> {
  const supabase = createClient();
  const [pRes, eRes, eqRes, dRes] = await Promise.all([
    supabase
      .from('maintenance_plans')
      .select(
        'id, equipment_id, department_id, title, frequency, checklist, next_due_date, last_performed_at, status, equipments(code, name), departments(name)'
      )
      .order('next_due_date', { ascending: true }),
    supabase
      .from('maintenance_executions')
      .select(
        'id, plan_id, performed_by, performed_at, overall_status, notes, created_ticket_id, maintenance_plans(title), equipments(code, name), profiles(full_name)'
      )
      .order('performed_at', { ascending: false })
      .limit(50),
    supabase
      .from('equipments')
      .select('id, code, name')
      .eq('is_active', true)
      .order('name')
      .limit(300),
    supabase
      .from('departments')
      .select('id, name')
      .eq('is_active', true)
      .order('name'),
  ]);
  if (pRes.error) throw pRes.error;
  if (eRes.error) throw eRes.error;
  if (eqRes.error) throw eqRes.error;
  if (dRes.error) throw dRes.error;
  return {
    plans: (pRes.data as unknown as TPlan[]) ?? [],
    executions: (eRes.data as unknown as TExec[]) ?? [],
    equipments: (eqRes.data as TOption[]) ?? [],
    departments: (dRes.data as TOption[]) ?? [],
  };
}

export async function updateMaintenancePlan(
  id: string,
  payload: { title: string; next_due_date: string }
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('maintenance_plans')
    .update(payload)
    .eq('id', id);
  if (error) throw error;
}

export async function deleteMaintenancePlan(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('maintenance_plans')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function updateMaintenanceExecutionNotes(
  id: string,
  notes: string | null
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('maintenance_executions')
    .update({ notes })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteMaintenanceExecution(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('maintenance_executions')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function createMaintenancePlan(payload: {
  title: string;
  equipment_id: string;
  department_id: string | null;
  frequency: string;
  next_due_date: string;
  checklist: Array<{ label: string }>;
  status: string;
  created_by: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('maintenance_plans').insert(payload);
  if (error) throw error;
}

export async function completeMaintenanceExecution(params: {
  planId: string;
  checklistResults: Array<{ label: string; ok: boolean; note: string }>;
  notes: string | null;
  createTicketOnIssue: boolean;
}): Promise<{ created_ticket_id?: string | null } | null> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'rpc_complete_maintenance_execution',
    {
      p_plan_id: params.planId,
      p_checklist_results: params.checklistResults,
      p_notes: params.notes,
      p_create_ticket_on_issue: params.createTicketOnIssue,
    }
  );
  if (error) throw error;
  return (data as { created_ticket_id?: string | null } | null) ?? null;
}

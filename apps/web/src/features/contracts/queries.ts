import { createClient } from '@/core/supabase/client';

export async function fetchContractsData<TVendor, TContract, TReport>(): Promise<{
  vendors: TVendor[];
  contracts: TContract[];
  reports: TReport[];
}> {
  const supabase = createClient();
  const [vRes, cRes, rRes] = await Promise.all([
    supabase
      .from('vendors')
      .select('id, name, service_category, contact_name, contact_phone, rating')
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('maintenance_contracts')
      .select(
        'id, vendor_id, title, contract_number, start_date, end_date, monthly_cost, currency, sla_response_hours, equipment_scope, status, vendors(name, service_category, contact_phone)'
      )
      .order('end_date', { ascending: true }),
    supabase
      .from('service_reports')
      .select(
        'id, recorded_by, service_date, service_type, label_status, summary, technician_name, vendors(name), maintenance_contracts(title)'
      )
      .order('service_date', { ascending: false })
      .limit(40),
  ]);
  if (vRes.error) throw vRes.error;
  if (cRes.error) throw cRes.error;
  if (rRes.error) throw rRes.error;
  return {
    vendors: (vRes.data as TVendor[]) ?? [],
    contracts: (cRes.data as unknown as TContract[]) ?? [],
    reports: (rRes.data as unknown as TReport[]) ?? [],
  };
}

export async function createVendor(payload: {
  name: string;
  service_category: string;
  contact_name: string | null;
  contact_phone: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('vendors').insert(payload);
  if (error) throw error;
}

export async function createMaintenanceContract(payload: {
  vendor_id: string;
  title: string;
  start_date: string;
  end_date: string;
  monthly_cost: number;
  equipment_scope: string | null;
  created_by: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('maintenance_contracts').insert(payload);
  if (error) throw error;
}

export async function updateMaintenanceContract(
  id: string,
  payload: { title: string; end_date: string; monthly_cost: number }
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('maintenance_contracts')
    .update(payload)
    .eq('id', id);
  if (error) throw error;
}

export async function deleteMaintenanceContract(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('maintenance_contracts')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function updateServiceReport(
  id: string,
  payload: { summary: string; technician_name: string | null }
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('service_reports')
    .update(payload)
    .eq('id', id);
  if (error) throw error;
}

export async function deleteServiceReport(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('service_reports').delete().eq('id', id);
  if (error) throw error;
}

export async function createServiceReport(payload: {
  vendor_id: string;
  contract_id: string | null;
  service_date: string;
  service_type: string;
  label_status: string;
  technician_name: string | null;
  summary: string;
  recorded_by: string;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('service_reports').insert(payload);
  if (error) throw error;
}

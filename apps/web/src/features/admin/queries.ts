import { createClient } from '@/core/supabase/client';
import {
  CATEGORY_SELECT,
  CUSTOM_ROLE_SELECT,
  DEPARTMENT_SELECT,
  EQUIPMENT_SELECT,
  FLOOR_SELECT,
  LOCATION_SELECT,
  METER_SELECT,
  PROFILE_SELECT,
  SYSTEM_MODULE_SELECT,
} from '@/core/supabase/selects';
import {
  ApprovalStatus,
  Category,
  Department,
  Floor,
  Location,
  Meter,
  Profile,
  SystemModule,
  UserPermissionsJson,
  UserRole,
} from '@/types/database';

// ---------------------------------------------------------------------------
// 1. Modül Yönetimi
// ---------------------------------------------------------------------------
export async function fetchSystemModules(): Promise<SystemModule[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('system_modules')
    .select(SYSTEM_MODULE_SELECT)
    .order('sort_order')
    .order('key');
  if (error) throw error;
  return (data as SystemModule[]) ?? [];
}

export async function toggleSystemModule(params: {
  key: string;
  isEnabled: boolean;
  isComingSoon: boolean;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('rpc_toggle_system_module', {
    p_key: params.key,
    p_is_enabled: params.isEnabled,
    p_is_coming_soon: params.isComingSoon,
  });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// 2. Ortak Ekipman Yönetimi
// ---------------------------------------------------------------------------
export async function fetchEquipmentsAdminData<TEq, TLoc>(): Promise<{
  currentProfile: Profile | null;
  equipments: TEq[];
  departments: Department[];
  locations: TLoc[];
}> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let currentProfile: Profile | null = null;
  if (user) {
    const { data: prof } = await supabase
      .from('profiles')
      .select(PROFILE_SELECT)
      .eq('id', user.id)
      .single();
    if (prof) currentProfile = prof as Profile;
  }

  const [eqRes, dRes, lRes] = await Promise.all([
    supabase
      .from('equipments')
      .select(`${EQUIPMENT_SELECT}, departments(name), locations(name, floors(name))`)
      .order('code'),
    supabase
      .from('departments')
      .select(DEPARTMENT_SELECT)
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('locations')
      .select('id, name, floors(name)')
      .eq('is_active', true)
      .order('name'),
  ]);

  if (eqRes.error) throw eqRes.error;
  if (dRes.error) throw dRes.error;
  if (lRes.error) throw lRes.error;

  return {
    currentProfile,
    equipments: (eqRes.data as unknown as TEq[]) ?? [],
    departments: (dRes.data as Department[]) ?? [],
    locations: (lRes.data as unknown as TLoc[]) ?? [],
  };
}

export async function saveEquipmentRecord(
  id: string | null,
  payload: Record<string, unknown>
): Promise<void> {
  const supabase = createClient();
  if (id) {
    const { error } = await supabase.from('equipments').update(payload).eq('id', id);
    if (error) throw error;
  } else {
    const { data: uRes } = await supabase.auth.getUser();
    const { error } = await supabase.from('equipments').insert({
      ...payload,
      created_by: uRes.user?.id ?? null,
    });
    if (error) throw error;
  }
}

export async function deleteEquipmentRecord(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('equipments').delete().eq('id', id);
  if (error) throw error;
}

export async function toggleEquipmentActive(id: string, isActive: boolean): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('equipments')
    .update({ is_active: isActive })
    .eq('id', id);
  if (error) throw error;
}

export async function fetchEquipment360Detail(equipmentId: string): Promise<{
  summary: unknown;
  meters: Meter[];
  tickets: unknown[];
  workOrders: unknown[];
}> {
  const supabase = createClient();
  const [sRes, mRes, tRes, woRes] = await Promise.all([
    supabase.rpc('rpc_get_equipment_360_summary', {
      p_equipment_id: equipmentId,
    }),
    supabase
      .from('meters')
      .select(METER_SELECT)
      .eq('equipment_id', equipmentId)
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('tickets')
      .select('id, ticket_number, description, status, priority, created_at')
      .eq('equipment_id', equipmentId)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('work_orders')
      .select('id, status, work_description, created_at, departments(name)')
      .eq('equipment_id', equipmentId)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  if (sRes.error) throw sRes.error;
  if (mRes.error) throw mRes.error;
  if (tRes.error) throw tRes.error;
  if (woRes.error) throw woRes.error;

  return {
    summary: sRes.data ?? null,
    meters: (mRes.data as Meter[]) ?? [],
    tickets: (tRes.data as unknown[]) ?? [],
    workOrders: (woRes.data as unknown[]) ?? [],
  };
}

// ---------------------------------------------------------------------------
// 3. Tanımlar (Departman, Kat, Mahal, Kategori)
// ---------------------------------------------------------------------------
export async function fetchDefinitionsAdminData(): Promise<{
  currentProfile: Profile | null;
  departments: Department[];
  floors: Floor[];
  locations: Location[];
  categories: Category[];
}> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let currentProfile: Profile | null = null;
  if (user) {
    const { data: prof } = await supabase
      .from('profiles')
      .select(PROFILE_SELECT)
      .eq('id', user.id)
      .single();
    if (prof) currentProfile = prof as Profile;
  }

  const [dRes, fRes, lRes, cRes] = await Promise.all([
    supabase.from('departments').select(DEPARTMENT_SELECT).order('name'),
    supabase.from('floors').select(FLOOR_SELECT).order('sort_order').order('name'),
    supabase.from('locations').select(LOCATION_SELECT).order('name'),
    supabase.from('categories').select(CATEGORY_SELECT).order('name'),
  ]);

  if (dRes.error) throw dRes.error;
  if (fRes.error) throw fRes.error;
  if (lRes.error) throw lRes.error;
  if (cRes.error) throw cRes.error;

  return {
    currentProfile,
    departments: (dRes.data as Department[]) ?? [],
    floors: (fRes.data as Floor[]) ?? [],
    locations: (lRes.data as Location[]) ?? [],
    categories: (cRes.data as Category[]) ?? [],
  };
}

export async function createDefinitionItem(
  tab: 'departments' | 'floors' | 'locations' | 'categories',
  payload: Record<string, unknown>
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from(tab).insert(payload);
  if (error) throw error;
}

export async function updateDefinitionItem(
  tab: 'departments' | 'floors' | 'locations' | 'categories',
  id: string,
  payload: Record<string, unknown>
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from(tab).update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteDefinitionItem(
  tab: 'departments' | 'floors' | 'locations' | 'categories',
  id: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from(tab).delete().eq('id', id);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// 4. Personel & Yetki Yönetimi
// ---------------------------------------------------------------------------
export async function fetchUsersAdminData<TUserRow, TCustomRole>(
  canFetchEmails: (me: Profile | null) => boolean
): Promise<{
  currentProfile: Profile | null;
  users: TUserRow[];
  departments: Department[];
  customRoles: TCustomRole[];
  emailMap: Record<string, string>;
}> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let currentProfile: Profile | null = null;
  if (user) {
    const { data: meData } = await supabase
      .from('profiles')
      .select(PROFILE_SELECT)
      .eq('id', user.id)
      .single();
    currentProfile = (meData as Profile) ?? null;
  }

  const [pRes, dRes, crRes] = await Promise.all([
    supabase
      .from('profiles')
      .select(`${PROFILE_SELECT}, departments(name)`)
      .order('created_at', { ascending: false }),
    supabase
      .from('departments')
      .select(DEPARTMENT_SELECT)
      .eq('is_active', true)
      .order('name'),
    supabase.from('custom_roles').select(CUSTOM_ROLE_SELECT).order('name'),
  ]);

  if (pRes.error) throw pRes.error;
  if (dRes.error) throw dRes.error;
  if (crRes.error) throw crRes.error;

  const emailMap: Record<string, string> = {};
  if (canFetchEmails(currentProfile)) {
    const { data: emails } = await supabase.rpc('rpc_admin_get_user_emails');
    if (Array.isArray(emails)) {
      for (const item of emails as { id: string; email: string }[]) {
        emailMap[item.id] = item.email;
      }
    }
  }

  return {
    currentProfile,
    users: (pRes.data as unknown as TUserRow[]) ?? [],
    departments: (dRes.data as Department[]) ?? [],
    customRoles: (crRes.data as unknown as TCustomRole[]) ?? [],
    emailMap,
  };
}

export async function createDepartmentQuick(name: string): Promise<string | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('departments')
    .insert({ name })
    .select('id')
    .single();
  if (error) throw error;
  return (data as { id?: string } | null)?.id ?? null;
}

export async function adminCreateUser(params: {
  fullName: string;
  phone: string | null;
  email: string | null;
  password: string;
  role: UserRole;
  departmentId: string | null;
  customRole: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('rpc_admin_create_user', {
    p_full_name: params.fullName,
    p_phone: params.phone,
    p_email: params.email,
    p_password: params.password,
    p_role: params.role,
    p_department_id: params.departmentId,
    p_custom_role: params.customRole,
  });
  if (error) throw error;
}

export async function adminApproveUser(params: {
  userId: string;
  role: UserRole;
  departmentId: string | null;
  customRole: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('rpc_approve_user', {
    p_user_id: params.userId,
    p_role: params.role,
    p_department_id: params.departmentId,
    p_custom_role: params.customRole,
  });
  if (error) throw error;
}

export async function adminSetUserApprovalStatus(
  userId: string,
  status: ApprovalStatus
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('rpc_set_user_approval_status', {
    p_user_id: userId,
    p_status: status,
  });
  if (error) throw error;
}

export async function adminUpdateUser(params: {
  userId: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  newPassword: string | null;
  role: UserRole;
  customRole: string | null;
  departmentId: string | null;
  approvalStatus: ApprovalStatus;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('rpc_admin_update_user', {
    p_user_id: params.userId,
    p_full_name: params.fullName,
    p_phone: params.phone,
    p_email: params.email,
    p_new_password: params.newPassword,
    p_role: params.role,
    p_custom_role: params.customRole,
    p_department_id: params.departmentId,
    p_approval_status: params.approvalStatus,
  });
  if (error) throw error;
}

export async function adminUpdateUserPermissions(
  userId: string,
  permissions: UserPermissionsJson
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('rpc_update_user_permissions', {
    p_user_id: userId,
    p_permissions: permissions,
  });
  if (error) throw error;
}

export async function createCustomRole(
  name: string,
  baseRole: UserRole
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('custom_roles').insert({
    name,
    base_role: baseRole,
  });
  if (error) throw error;
}

export async function deleteCustomRole(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('custom_roles').delete().eq('id', id);
  if (error) throw error;
}

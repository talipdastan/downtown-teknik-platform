import {
  CoreActionKey,
  EnergyMeterScope,
  ModulePermissionKey,
  Profile,
  UserRole,
} from '@/types/database';

export const ENERGY_SCOPE_DEFS: {
  key: EnergyMeterScope;
  label: string;
  desc: string;
}[] = [
  {
    key: 'electric',
    label: 'Elektrik Sayaçları & Verileri',
    desc: 'Aktif/reaktif elektrik sayaçları, okumaları ve elektrik faturaları',
  },
  {
    key: 'mechanical',
    label: 'Mekanik Sayaçlar & Verileri',
    desc: 'Su, doğalgaz, ısıtma, soğutma sayaçları, okumaları ve faturaları',
  },
];

export const MODULE_PERMISSION_DEFS: {
  key: ModulePermissionKey;
  label: string;
}[] = [
  { key: 'enabled', label: 'Modül Görüntüleme' },
  { key: 'view', label: 'Kayıt Görüntüleme' },
  { key: 'create', label: 'Kayıt Ekleme' },
  { key: 'edit', label: 'Kayıt Düzenleme' },
  { key: 'delete', label: 'Kayıt Silme' },
  { key: 'approve', label: 'Onaylama' },
  { key: 'reports', label: 'Raporlama' },
  { key: 'manage', label: 'Yönetim İşlemleri' },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  employee: 'AVM Personeli',
  technician: 'Teknik Personel',
  team_lead: 'Ekip Sorumlusu',
  technical_manager: 'Teknik Yönetici',
  system_admin: 'Sistem Yöneticisi',
};

export function defaultModulePermission(
  role: UserRole,
  moduleKey: string,
  perm: ModulePermissionKey
): boolean {
  if (role === 'system_admin') return true;

  if (moduleKey === 'work_tracking') {
    if (role === 'technical_manager' || role === 'team_lead') {
      return perm !== 'delete';
    }
    if (role === 'technician') {
      return ['enabled', 'view', 'create', 'edit'].includes(perm);
    }
    if (role === 'employee') {
      return ['enabled', 'view', 'create', 'approve'].includes(perm);
    }
    return false;
  }

  if (moduleKey === 'energy') {
    if (role === 'technical_manager') return true;
    if (role === 'team_lead') {
      return ['enabled', 'view', 'create', 'edit', 'reports'].includes(perm);
    }
    if (role === 'technician') {
      return ['enabled', 'view', 'create'].includes(perm);
    }
    return false;
  }

  if (['maintenance', 'inventory', 'shifts', 'contracts'].includes(moduleKey)) {
    if (role === 'technical_manager') {
      return ['enabled', 'view', 'create', 'edit', 'reports', 'manage'].includes(perm);
    }
    if (role === 'team_lead') {
      return ['enabled', 'view', 'create', 'edit', 'reports'].includes(perm);
    }
    if (role === 'technician') {
      return ['enabled', 'view', 'create'].includes(perm);
    }
    return false;
  }

  if (role === 'technical_manager') {
    return ['enabled', 'view', 'reports'].includes(perm);
  }
  return false;
}

export function hasModulePermission(
  profile: Profile | null | undefined,
  moduleKey: string,
  perm: ModulePermissionKey
): boolean {
  if (!profile || profile.approval_status !== 'approved') return false;
  if (profile.role === 'system_admin') return true;

  const customMod = profile.permissions?.modules?.[moduleKey];
  if (customMod) {
    if (customMod.enabled === false) return false;
    if (typeof customMod[perm] === 'boolean') return Boolean(customMod[perm]);
  }

  return defaultModulePermission(profile.role, moduleKey, perm);
}

export function hasCoreAction(
  profile: Profile | null | undefined,
  action: CoreActionKey
): boolean {
  if (!profile || profile.approval_status !== 'approved') return false;
  if (profile.role === 'system_admin') return true;
  return Boolean(profile.permissions?.core_actions?.includes(action));
}

export function defaultEnergyScopesForDepartment(
  role: UserRole,
  departmentName?: string | null
): EnergyMeterScope[] {
  if (role === 'system_admin' || role === 'technical_manager') {
    return ['electric', 'mechanical'];
  }
  const d = (departmentName ?? '').toLowerCase();
  if (d.includes('elektrik')) return ['electric'];
  if (
    d.includes('mekanik') ||
    d.includes('havuz') ||
    d.includes('inşaat') ||
    d.includes('insaat')
  ) {
    return ['mechanical'];
  }
  return ['electric', 'mechanical'];
}

export function canAccessEnergyScope(
  profile: Profile | null | undefined,
  scope: EnergyMeterScope,
  departmentName?: string | null
): boolean {
  if (!profile || profile.approval_status !== 'approved') return false;
  if (profile.role === 'system_admin' || profile.role === 'technical_manager') {
    return true;
  }
  const explicit = profile.permissions?.energy_scopes;
  if (Array.isArray(explicit)) {
    return explicit.includes(scope);
  }
  return defaultEnergyScopesForDepartment(profile.role, departmentName).includes(scope);
}

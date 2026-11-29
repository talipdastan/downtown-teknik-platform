-- =====================================================================
-- 0026: CMMS & Vardiya Modülleri Düzenleme (Personel + Admin) ve
--       Silme (Yalnızca Admin) RLS Politikaları
-- =====================================================================
-- Kural:
--   - Kaydı oluşturan / giriş yapan yetkili personel VE system_admin
--     kayıtları güncelleyebilir (UPDATE).
--   - Kayıt silme (DELETE) yalnızca onaylı `system_admin` rolüne açıktır.
-- =====================================================================

-- 1) shift_staff: INSERT/UPDATE yönetici+ekip lideri, DELETE yalnızca system_admin
drop policy if exists "Managers manage shift_staff" on public.shift_staff;
drop policy if exists "Managers insert shift_staff" on public.shift_staff;
drop policy if exists "Managers update shift_staff" on public.shift_staff;
drop policy if exists "Admins delete shift_staff" on public.shift_staff;

create policy "Managers insert shift_staff" on public.shift_staff
for insert to authenticated
with check (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead')
  )
);

create policy "Managers update shift_staff" on public.shift_staff
for update to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead')
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead')
  )
);

create policy "Admins delete shift_staff" on public.shift_staff
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

-- 2) shift_schedules: INSERT/UPDATE yönetici+ekip lideri, DELETE yalnızca system_admin
drop policy if exists "Managers manage shift_schedules" on public.shift_schedules;
drop policy if exists "Managers insert shift_schedules" on public.shift_schedules;
drop policy if exists "Managers update shift_schedules" on public.shift_schedules;
drop policy if exists "Admins delete shift_schedules" on public.shift_schedules;

create policy "Managers insert shift_schedules" on public.shift_schedules
for insert to authenticated
with check (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead')
  )
);

create policy "Managers update shift_schedules" on public.shift_schedules
for update to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead')
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead')
  )
);

create policy "Admins delete shift_schedules" on public.shift_schedules
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

-- 3) shift_handovers: UPDATE (devreden personel veya admin), DELETE yalnızca system_admin
drop policy if exists "Owner or admin update shift_handovers" on public.shift_handovers;
create policy "Owner or admin update shift_handovers" on public.shift_handovers
for update to authenticated
using (
  outgoing_user_id = (select auth.uid())
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

drop policy if exists "Admins delete shift_handovers" on public.shift_handovers;
create policy "Admins delete shift_handovers" on public.shift_handovers
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

-- 4) maintenance_plans: UPDATE teknik personel/admin, DELETE yalnızca system_admin
drop policy if exists "Technical staff update maintenance_plans" on public.maintenance_plans;
create policy "Technical staff update maintenance_plans" on public.maintenance_plans
for update to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead', 'technician')
  )
);

drop policy if exists "Admins delete maintenance_plans" on public.maintenance_plans;
create policy "Admins delete maintenance_plans" on public.maintenance_plans
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

-- 5) maintenance_executions: UPDATE (yapan personel veya admin), DELETE yalnızca system_admin
drop policy if exists "Owner or admin update maintenance_executions" on public.maintenance_executions;
create policy "Owner or admin update maintenance_executions" on public.maintenance_executions
for update to authenticated
using (
  performed_by = (select auth.uid())
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

drop policy if exists "Admins delete maintenance_executions" on public.maintenance_executions;
create policy "Admins delete maintenance_executions" on public.maintenance_executions
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

-- 6) inventory_items & stock_movements
drop policy if exists "Technical staff update inventory_items" on public.inventory_items;
create policy "Technical staff update inventory_items" on public.inventory_items
for update to authenticated
using (
  created_by = (select auth.uid())
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead', 'technician')
  )
);

drop policy if exists "Admins delete inventory_items" on public.inventory_items;
create policy "Admins delete inventory_items" on public.inventory_items
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

drop policy if exists "Owner or admin update stock_movements" on public.stock_movements;
create policy "Owner or admin update stock_movements" on public.stock_movements
for update to authenticated
using (
  performed_by = (select auth.uid())
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

drop policy if exists "Admins delete stock_movements" on public.stock_movements;
create policy "Admins delete stock_movements" on public.stock_movements
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

-- 7) vendors, maintenance_contracts, service_reports
drop policy if exists "Technical staff update vendors" on public.vendors;
create policy "Technical staff update vendors" on public.vendors
for update to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead', 'technician')
  )
);

drop policy if exists "Admins delete vendors" on public.vendors;
create policy "Admins delete vendors" on public.vendors
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

drop policy if exists "Owner or technical update maintenance_contracts" on public.maintenance_contracts;
create policy "Owner or technical update maintenance_contracts" on public.maintenance_contracts
for update to authenticated
using (
  created_by = (select auth.uid())
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead', 'technician')
  )
);

drop policy if exists "Admins delete maintenance_contracts" on public.maintenance_contracts;
create policy "Admins delete maintenance_contracts" on public.maintenance_contracts
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

drop policy if exists "Owner or admin update service_reports" on public.service_reports;
create policy "Owner or admin update service_reports" on public.service_reports
for update to authenticated
using (
  recorded_by = (select auth.uid())
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

drop policy if exists "Admins delete service_reports" on public.service_reports;
create policy "Admins delete service_reports" on public.service_reports
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

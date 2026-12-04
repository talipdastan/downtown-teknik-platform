-- =====================================================================
-- 0033: Güvenlik Sertleştirme (RLS, İş Kuralı ve Storage İzolasyonu)
--   1. [KRİTİK] shift_handovers eski gevşek UPDATE politikalarını kaldır
--      (yalnızca 1 saatlik yetkili düzenleme penceresi aktif kalır)
--   2. [YÜKSEK] material_requests UPDATE politikasına WITH CHECK ekle
--      (talep sahibi kendi talebini approved/ordered/received yapamaz)
--   3. [ORTA] energy-documents Storage okumasını Elektrik/Mekanik kapsamına bağla
--   4. [ORTA] work-attachments Storage silmesini kapanmış kanıtlar için kilitle
--   5. [ORTA] maintenance_plans, inventory_items, vendors UPDATE'ini yönetime daralt
-- =====================================================================

-- 1) shift_handovers: Eski permissive UPDATE politikalarını tamamen kaldır
drop policy if exists "Technical staff accept shift_handovers" on public.shift_handovers;
drop policy if exists "Owner or admin update shift_handovers" on public.shift_handovers;
drop policy if exists "Owners or managers update shift_handovers" on public.shift_handovers;
drop policy if exists "Authorized staff update shift_handovers" on public.shift_handovers;

create policy "Authorized staff update shift_handovers" on public.shift_handovers
for update to authenticated
using (
  public.can_edit_shift_handover(outgoing_user_id, shift_date, shift_type, branch_group)
)
with check (
  public.can_edit_shift_handover(outgoing_user_id, shift_date, shift_type, branch_group)
);

-- 2) material_requests: Talep sahibi kendi talebini onaylayamaz (WITH CHECK zorunlu)
drop policy if exists "Owner or managers update material_requests" on public.material_requests;
create policy "Owner or managers update material_requests" on public.material_requests
for update to authenticated
using (
  (requested_by = (select auth.uid()) and status = 'pending')
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead')
  )
)
with check (
  (
    requested_by = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
  )
  or exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead')
  )
);

-- 3) Storage: energy-documents okumasında Elektrik / Mekanik kapsam izolasyonu
create or replace function public.can_read_energy_document_path(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_utility text;
begin
  if v_uid is null then
    return false;
  end if;

  if not (
    public.has_module_permission('energy', 'reports')
    or public.has_module_permission('energy', 'manage')
    or public.has_module_permission('energy', 'view')
  ) then
    return false;
  end if;

  -- Yöneticiler ve rapor/yönetim yetkisi olanlar tüm enerji belgelerini görebilir
  if public.has_module_permission('energy', 'manage')
     or exists (
       select 1 from public.profiles p
       where p.id = v_uid
         and p.approval_status = 'approved'
         and p.role in ('system_admin', 'technical_manager')
     ) then
    return true;
  end if;

  -- Fatura kaydıyla eşleşiyorsa yalnızca kullanıcının yetkili olduğu sayaç kapsamına izin ver
  select ei.utility_type
  into v_utility
  from public.energy_invoices ei
  where ei.pdf_storage_path = p_path
  limit 1;

  if v_utility is not null then
    return public.can_access_meter_type(
      case when v_utility = 'electric' then 'electric' else 'mechanical' end,
      v_uid
    );
  end if;

  -- Faturayla eşleşmeyen genel bütçe/rapor belgeleri yalnızca reports yetkisi olanlara açık
  return public.has_module_permission('energy', 'reports');
end;
$$;

revoke all on function public.can_read_energy_document_path(text) from public, anon;
grant execute on function public.can_read_energy_document_path(text) to authenticated;

drop policy if exists "energy read documents storage" on storage.objects;
create policy "energy read documents storage" on storage.objects
for select to authenticated
using (
  bucket_id = 'energy-documents'
  and public.can_read_energy_document_path(name)
);

-- 4) Storage: work-attachments silme (kapanmış işin kanıt fotoğrafını yükleyen silemez)
create or replace function public.can_delete_work_attachment_path(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_closed boolean := false;
begin
  if v_uid is null then
    return false;
  end if;

  -- Silme/yönetim yetkisi olan yöneticiler silebilir
  if public.has_module_permission('work_tracking', 'delete')
     or exists (
       select 1 from public.profiles p
       where p.id = v_uid
         and p.approval_status = 'approved'
         and p.role in ('system_admin', 'technical_manager')
     ) then
    return true;
  end if;

  -- Kendi klasöründeki dosya ise, bağlı ticket/iş emri kapanmamışsa silebilir
  if v_uid::text <> split_part(p_path, '/', 1) then
    return false;
  end if;

  select exists (
    select 1
    from public.attachments a
    left join public.tickets t on t.id = a.ticket_id
    left join public.work_orders wo on wo.id = a.work_order_id
    left join public.tickets wt on wt.id = wo.ticket_id
    where a.file_path = p_path
      and (
        coalesce(t.status::text, '') in ('resolved', 'closed', 'cancelled')
        or coalesce(wt.status::text, '') in ('resolved', 'closed', 'cancelled')
        or coalesce(wo.status::text, '') in ('completed', 'cancelled')
      )
  ) into v_is_closed;

  return not v_is_closed;
end;
$$;

revoke all on function public.can_delete_work_attachment_path(text) from public, anon;
grant execute on function public.can_delete_work_attachment_path(text) to authenticated;

drop policy if exists "wt delete attachments storage" on storage.objects;
create policy "wt delete attachments storage" on storage.objects
for delete to authenticated
using (
  bucket_id = 'work-attachments'
  and public.can_delete_work_attachment_path(name)
);

-- 5) CMMS ana katalog tablolarında doğrudan UPDATE yetkisini team_lead ve üstüne daralt
--    (Stok hareketi olmayan doğrudan stok manipülasyonunu engeller)
drop policy if exists "Technical staff update maintenance_plans" on public.maintenance_plans;
create policy "Managers update maintenance_plans" on public.maintenance_plans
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

drop policy if exists "Technical staff update inventory_items" on public.inventory_items;
create policy "Managers update inventory_items" on public.inventory_items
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

drop policy if exists "Technical staff update vendors" on public.vendors;
create policy "Managers update vendors" on public.vendors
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

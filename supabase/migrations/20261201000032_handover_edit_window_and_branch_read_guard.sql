-- =====================================================================
-- 0032: Vardiya Devir Düzenleme Hakkı (Kendi + Aynı Vardiya Aynı Branş,
--       Vardiya Bitiminden Sonra 1 Saat) + Branşa Özel Okundu Kısıtı
-- =====================================================================

-- 1) Kullanıcının branş grubu ('electrical' | 'mechanical' | 'all')
create or replace function public.user_branch_group(
  p_user_id uuid default auth.uid()
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_branch text;
  v_dept text;
begin
  if p_user_id is null then
    return 'all';
  end if;

  select s.branch_group
  into v_branch
  from public.shift_staff s
  where s.profile_id = p_user_id and s.is_active = true
  limit 1;

  if v_branch in ('electrical', 'mechanical') then
    return v_branch;
  end if;

  select lower(coalesce(d.name, ''))
  into v_dept
  from public.profiles p
  left join public.departments d on d.id = p.department_id
  where p.id = p_user_id;

  if v_dept like '%elektrik%' then
    return 'electrical';
  elsif v_dept like '%mekanik%'
     or v_dept like '%havuz%'
     or v_dept like '%inşaat%'
     or v_dept like '%insaat%' then
    return 'mechanical';
  end if;

  return 'all';
end;
$$;

grant execute on function public.user_branch_group(uuid) to authenticated;

-- 2) Vardiya devir kaydını düzenleme yetkisi:
--    - system_admin / technical_manager her zaman düzenleyebilir.
--    - Yazan personel VEYA aynı vardiya + aynı branştaki vardiya arkadaşı,
--      yalnızca vardiya bitiminden sonraki 1 saat içinde düzenleyebilir:
--      * Sabah (07:30-15:30) -> 16:30'a kadar
--      * Akşam (15:30-23:30) -> ertesi gün 00:30'a kadar
--      * Gece  (23:30-07:30) -> 08:30'a kadar
create or replace function public.can_edit_shift_handover(
  p_outgoing_user_id uuid,
  p_shift_date date,
  p_shift_type text,
  p_branch_group text,
  p_user_id uuid default auth.uid()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_deadline timestamptz;
  v_now_tr timestamp := timezone('Europe/Istanbul', now());
  v_staff_id uuid;
  v_staff_branch text;
  v_expected_code text;
begin
  if p_user_id is null then
    return false;
  end if;

  select p.role::text
  into v_role
  from public.profiles p
  where p.id = p_user_id and p.approval_status = 'approved';

  if v_role is null then
    return false;
  end if;

  if v_role in ('system_admin', 'technical_manager') then
    return true;
  end if;

  -- Vardiya bitimi + 1 saat (Europe/Istanbul)
  if p_shift_type = 'morning' then
    v_deadline := ((p_shift_date::timestamp + interval '16 hours 30 minutes') at time zone 'Europe/Istanbul');
  elsif p_shift_type = 'evening' then
    v_deadline := (((p_shift_date + 1)::timestamp + interval '30 minutes') at time zone 'Europe/Istanbul');
  else
    -- Gece vardiyası: 23:30-23:59 yazıldıysa ertesi gün 08:30, 00:00-08:30 yazıldıysa aynı gün 08:30
    if v_now_tr::date = p_shift_date and extract(hour from v_now_tr) >= 23 then
      v_deadline := (((p_shift_date + 1)::timestamp + interval '8 hours 30 minutes') at time zone 'Europe/Istanbul');
    else
      v_deadline := ((p_shift_date::timestamp + interval '8 hours 30 minutes') at time zone 'Europe/Istanbul');
    end if;
  end if;

  if now() > v_deadline then
    return false;
  end if;

  -- Raporu yazan kişi 1 saat içinde kendi raporunu düzenleyebilir
  if p_user_id = p_outgoing_user_id then
    return true;
  end if;

  -- Aynı branş + aynı vardiyadaki vardiya arkadaşı da 1 saat içinde düzenleyebilir
  select s.id, s.branch_group
  into v_staff_id, v_staff_branch
  from public.shift_staff s
  where s.profile_id = p_user_id and s.is_active = true
  limit 1;

  if v_staff_id is null then
    return false;
  end if;

  if coalesce(p_branch_group, 'all') <> 'all' and v_staff_branch <> p_branch_group then
    return false;
  end if;

  v_expected_code := case p_shift_type
    when 'morning' then 'S'
    when 'evening' then 'A'
    else null
  end;

  if v_expected_code is not null then
    return exists (
      select 1 from public.shift_schedules sc
      where sc.staff_id = v_staff_id
        and sc.shift_date = p_shift_date
        and sc.shift_code = v_expected_code
    );
  else
    return exists (
      select 1 from public.shift_schedules sc
      where sc.staff_id = v_staff_id
        and sc.shift_date in (p_shift_date, p_shift_date - 1)
        and sc.is_night_on_call = true
    );
  end if;
end;
$$;

grant execute on function public.can_edit_shift_handover(uuid, date, text, text, uuid) to authenticated;

-- shift_handovers UPDATE politikasını güncelle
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

-- 3) Vardiya devrini okundu işaretleme yetkisi:
--    - Elektrik devrini yalnızca Elektrik personeli (veya hedef alıcı) okundu işaretleyebilir.
--    - Mekanik devrini yalnızca Mekanik personeli (veya hedef alıcı) okundu işaretleyebilir.
--    - Karşı branş (ör. mekanikçi elektrik devrinde) okundu işaretleyemez!
create or replace function public.can_mark_handover_read(
  p_handover_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_h public.shift_handovers;
  v_user_branch text;
  v_is_target boolean := false;
begin
  if p_user_id is null then
    return false;
  end if;

  select * into v_h from public.shift_handovers where id = p_handover_id;
  if not found then
    return false;
  end if;

  if v_h.outgoing_user_id = p_user_id then
    return false;
  end if;

  -- Hedef sonraki vardiya alıcı listesinde mi?
  if v_h.target_recipients is not null and jsonb_typeof(v_h.target_recipients) = 'array' then
    select exists (
      select 1
      from jsonb_array_elements(v_h.target_recipients) as elem
      where elem ->> 'profile_id' = p_user_id::text
    ) into v_is_target;
  end if;

  if v_is_target then
    return true;
  end if;

  -- Genel (tüm ekip) devri ise herkes okuyabilir
  if coalesce(v_h.branch_group, 'all') = 'all' then
    return true;
  end if;

  -- Branşa özel devirlerde yalnızca aynı branş personeli okundu işaretleyebilir
  v_user_branch := public.user_branch_group(p_user_id);
  return v_user_branch = v_h.branch_group;
end;
$$;

grant execute on function public.can_mark_handover_read(uuid, uuid) to authenticated;

drop policy if exists "Approved users mark handover read" on public.shift_handover_reads;
create policy "Approved users mark handover read" on public.shift_handover_reads
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.can_mark_handover_read(handover_id, (select auth.uid()))
);

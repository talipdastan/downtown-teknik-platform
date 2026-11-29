-- =====================================================================
-- 0027: Yapılandırılmış Vardiya Devri (Onaysız, Branş Bazlı Otomatik
--       Sonraki Vardiya Bildirimi + Yapılan / Devam Edilecek İşler)
-- =====================================================================

alter table public.shift_handovers
  add column if not exists branch_group text not null default 'all'
    check (branch_group in ('electrical', 'mechanical', 'all')),
  add column if not exists completed_work text,
  add column if not exists pending_work text,
  add column if not exists important_notes text,
  add column if not exists target_recipients jsonb not null default '[]'::jsonb;

-- Mevcut eski kayıtları geriye dönük uyumlu tut
update public.shift_handovers
set completed_work = coalesce(completed_work, summary_notes)
where completed_work is null;

-- ---------------------------------------------------------------------
-- Güncel RPC: rpc_create_shift_handover
--   - Onay beklemeden doğrudan `accepted` olarak kaydeder.
--   - Gönderenin branşını (electrical / mechanical) otomatik tespit eder.
--   - Bir sonraki vardiyadaki aynı branş personellerini `shift_schedules`
--     üzerinden bulur; her birine anlık `public.notifications` (FCM Push)
--     bildirimi gönderir ve `target_recipients` alanına işler.
-- ---------------------------------------------------------------------
drop function if exists public.rpc_create_shift_handover(date, text, uuid, text);
drop function if exists public.rpc_create_shift_handover(date, text, uuid, text, text, text, text, text);

create or replace function public.rpc_create_shift_handover(
  p_shift_date date default current_date,
  p_shift_type text default 'morning',
  p_department_id uuid default null,
  p_summary_notes text default null,
  p_branch_group text default null,
  p_completed_work text default null,
  p_pending_work text default null,
  p_important_notes text default null
)
returns public.shift_handovers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sender_name text := 'Teknik Personel';
  v_branch text;
  v_branch_label text;
  v_next_date date;
  v_next_code text;
  v_critical jsonb;
  v_energy jsonb;
  v_completed text := nullif(trim(coalesce(p_completed_work, '')), '');
  v_pending text := nullif(trim(coalesce(p_pending_work, '')), '');
  v_notes text := nullif(trim(coalesce(p_important_notes, '')), '');
  v_summary text;
  v_recipients jsonb := '[]'::jsonb;
  v_rec record;
  v_notif_title text;
  v_notif_body text;
  v_row public.shift_handovers;
begin
  if v_uid is null then
    raise exception 'Oturum gerekli';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_uid
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead', 'technician')
  ) then
    raise exception 'Vardiya devri oluşturma yetkiniz yok';
  end if;

  select coalesce(full_name, 'Teknik Personel')
  into v_sender_name
  from public.profiles
  where id = v_uid;

  -- 1) Branş tespiti: parametre > shift_staff > departman adı > 'all'
  if p_branch_group in ('electrical', 'mechanical', 'all') then
    v_branch := p_branch_group;
  else
    select s.branch_group
    into v_branch
    from public.shift_staff s
    where s.profile_id = v_uid and s.is_active = true
    limit 1;

    if v_branch is null then
      select
        case
          when lower(coalesce(d.name, '')) like '%elektrik%' then 'electrical'
          when lower(coalesce(d.name, '')) like '%mekanik%'
            or lower(coalesce(d.name, '')) like '%havuz%'
            or lower(coalesce(d.name, '')) like '%inşaat%'
            or lower(coalesce(d.name, '')) like '%insaat%' then 'mechanical'
          else 'all'
        end
      into v_branch
      from public.profiles p
      left join public.departments d on d.id = coalesce(p_department_id, p.department_id)
      where p.id = v_uid;
    end if;
    v_branch := coalesce(v_branch, 'all');
  end if;

  v_branch_label := case v_branch
    when 'electrical' then 'ELEKTRİK'
    when 'mechanical' then 'MEKANİK'
    else 'TEKNİK'
  end;

  -- Birleşik özet (geriye dönük uyumluluk için summary_notes boş kalmasın)
  v_summary := nullif(trim(coalesce(p_summary_notes, '')), '');
  if v_summary is null then
    v_summary := trim(both E'\n' from concat_ws(
      E'\n',
      case when v_completed is not null then 'Yapılan İşler: ' || v_completed end,
      case when v_pending is not null then 'Devam Edilecek İşler: ' || v_pending end,
      case when v_notes is not null then 'Notlar: ' || v_notes end
    ));
  end if;
  if v_summary is null or v_summary = '' then
    raise exception 'En az bir vardiya bilgisi (yapılan iş, devam edecek iş veya not) girilmelidir.';
  end if;

  -- 2) Açık kritik arızalar ve son 24 saat enerji alarmları anlık görüntüsü
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'ticket_number', t.ticket_number,
    'priority', t.priority,
    'description', left(t.description, 160),
    'status', t.status
  )), '[]'::jsonb)
  into v_critical
  from public.tickets t
  where t.status in ('open', 'in_progress')
    and t.priority in ('urgent', 'high');

  select coalesce(jsonb_agg(jsonb_build_object(
    'meter_name', m.name,
    'reading_date', r.reading_date,
    'inductive_percent', r.inductive_percent,
    'capacitive_percent', r.capacitive_percent
  )), '[]'::jsonb)
  into v_energy
  from public.meter_readings r
  join public.meters m on m.id = r.meter_id
  where r.created_at >= now() - interval '24 hours'
    and (coalesce(r.inductive_percent, 0) >= 20 or coalesce(r.capacitive_percent, 0) >= 15);

  -- 3) Bir sonraki vardiya tarihi ve kodu
  if p_shift_type = 'morning' then
    v_next_date := p_shift_date;
    v_next_code := 'A';
  elsif p_shift_type = 'evening' then
    v_next_date := p_shift_date + 1;
    v_next_code := 'S';
  else
    v_next_date := p_shift_date;
    v_next_code := 'S';
  end if;

  -- 4) Hedef personelleri shift_schedules'dan topla (aynı branş + sonraki vardiya)
  --    Akşam elektrik devrinde o gecenin nöbetçi elektrikçisi de eklenir.
  select coalesce(jsonb_agg(distinct jsonb_build_object(
    'staff_id', x.staff_id,
    'profile_id', x.profile_id,
    'full_name', x.full_name,
    'department', x.department,
    'shift_code', x.shift_code,
    'shift_date', x.shift_date
  )), '[]'::jsonb)
  into v_recipients
  from (
    select
      s.id as staff_id,
      s.profile_id,
      s.full_name,
      s.department,
      sc.shift_code,
      sc.shift_date
    from public.shift_schedules sc
    join public.shift_staff s on s.id = sc.staff_id
    where s.is_active = true
      and (s.profile_id is null or s.profile_id <> v_uid)
      and (v_branch = 'all' or s.branch_group = v_branch)
      and (
        (sc.shift_date = v_next_date and sc.shift_code = v_next_code)
        or (p_shift_type = 'evening' and v_branch in ('electrical', 'all') and sc.shift_date = p_shift_date and sc.is_night_on_call = true)
      )
  ) x;

  -- Eğer o tarih için henüz vardiya çizelgesi oluşturulmamışsa aynı branştaki tüm aktif personele düş
  if jsonb_array_length(v_recipients) = 0 then
    select coalesce(jsonb_agg(jsonb_build_object(
      'staff_id', s.id,
      'profile_id', s.profile_id,
      'full_name', s.full_name,
      'department', s.department,
      'shift_code', v_next_code,
      'shift_date', v_next_date
    )), '[]'::jsonb)
    into v_recipients
    from public.shift_staff s
    where s.is_active = true
      and (s.profile_id is null or s.profile_id <> v_uid)
      and (v_branch = 'all' or s.branch_group = v_branch);
  end if;

  -- 5) Kaydı onaysız doğrudan 'accepted' olarak ekle
  insert into public.shift_handovers (
    shift_date,
    shift_type,
    department_id,
    outgoing_user_id,
    summary_notes,
    branch_group,
    completed_work,
    pending_work,
    important_notes,
    target_recipients,
    open_critical_snapshot,
    energy_alerts_snapshot,
    status,
    accepted_at
  )
  values (
    coalesce(p_shift_date, current_date),
    coalesce(p_shift_type, 'morning'),
    p_department_id,
    v_uid,
    v_summary,
    v_branch,
    v_completed,
    v_pending,
    v_notes,
    v_recipients,
    v_critical,
    v_energy,
    'accepted',
    now()
  )
  returning * into v_row;

  -- 6) Hedef personellere anlık bildirim (public.notifications -> FCM Push) gönder
  v_notif_title := 'Vardiya Devri (' || v_branch_label || ') · ' || v_sender_name;
  v_notif_body := left(
    coalesce(
      case when v_pending is not null then 'Devam Edilecek: ' || v_pending end,
      case when v_completed is not null then 'Yapılan: ' || v_completed end,
      v_summary
    ),
    240
  );

  for v_rec in
    select distinct (elem->>'profile_id')::uuid as target_uid
    from jsonb_array_elements(v_recipients) elem
    where nullif(elem->>'profile_id', '') is not null
  loop
    insert into public.notifications (
      user_id,
      module_key,
      entity_type,
      entity_id,
      title,
      message,
      is_read
    )
    values (
      v_rec.target_uid,
      'shifts',
      'shift_handover',
      v_row.id,
      v_notif_title,
      v_notif_body,
      false
    );
  end loop;

  return v_row;
end;
$$;

revoke all on function public.rpc_create_shift_handover(date, text, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.rpc_create_shift_handover(date, text, uuid, text, text, text, text, text) to authenticated;

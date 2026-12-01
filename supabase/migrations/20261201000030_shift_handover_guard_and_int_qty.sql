-- =====================================================================
-- 0030: Vardiya Devri Aktif Vardiya Kilidi (Vardiyada olmayan devredemez)
--       + Malzeme Talebi Tam Sayı Miktar Kısıtı
-- =====================================================================

-- 1) Malzeme taleplerinde ondalık miktarı engelle (yalnızca >= 1 tam sayı)
update public.material_requests
set quantity = greatest(1, round(quantity))
where quantity <> floor(quantity) or quantity < 1;

alter table public.material_requests
  drop constraint if exists chk_material_requests_integer_qty;

alter table public.material_requests
  add constraint chk_material_requests_integer_qty
  check (quantity >= 1 and quantity = floor(quantity));

-- 2) rpc_create_shift_handover:
--    - Teknisyen/ekip lideri için Europe/Istanbul saatine göre aktif vardiya kontrolü:
--      * HT / YI / R gününde devir engellenir.
--      * Sabah (S): yalnızca 07:30 - 16:00 arasında bugünün sabah vardiyası devredilebilir.
--      * Akşam (A): yalnızca 15:30 - 23:59 (veya ertesi gün 00:00-00:15) arasında devredilebilir.
--      * Gece Nöbetçi: yalnızca 23:30 - 08:00 arasında devredilebilir.
--      * system_admin / technical_manager istisna olarak tarih/vardiya seçebilir.
--    - Akşam (15:30) devri -> bir gün sonraki Sabah (07:30) vardiyasına bildirim düşer.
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
  v_role text;
  v_sender_name text := 'Teknik Personel';
  v_now_tr timestamp := timezone('Europe/Istanbul', now());
  v_today_tr date := (timezone('Europe/Istanbul', now()))::date;
  v_now_mins int := extract(hour from timezone('Europe/Istanbul', now()))::int * 60
                    + extract(minute from timezone('Europe/Istanbul', now()))::int;
  v_staff_id uuid;
  v_sched_today record;
  v_sched_prev record;
  v_eff_date date;
  v_eff_type text;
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

  select p.role::text, coalesce(p.full_name, 'Teknik Personel')
  into v_role, v_sender_name
  from public.profiles p
  where p.id = v_uid
    and p.approval_status = 'approved'
    and p.role in ('system_admin', 'technical_manager', 'team_lead', 'technician');

  if v_role is null then
    raise exception 'Vardiya devri oluşturma yetkiniz yok';
  end if;

  -- Aktif vardiya kontrolü (system_admin ve technical_manager hariç)
  select s.id into v_staff_id
  from public.shift_staff s
  where s.profile_id = v_uid and s.is_active = true
  limit 1;

  if v_role in ('system_admin', 'technical_manager') then
    v_eff_date := coalesce(p_shift_date, v_today_tr);
    v_eff_type := coalesce(p_shift_type, 'morning');
  else
    if v_staff_id is not null then
      select sc.shift_date, sc.shift_code, sc.is_night_on_call
      into v_sched_today
      from public.shift_schedules sc
      where sc.staff_id = v_staff_id and sc.shift_date = v_today_tr
      limit 1;

      select sc.shift_date, sc.shift_code, sc.is_night_on_call
      into v_sched_prev
      from public.shift_schedules sc
      where sc.staff_id = v_staff_id and sc.shift_date = (v_today_tr - 1)
      limit 1;

      -- 00:00 - 00:15 arası dünkü Akşam vardiyası devir toleransı
      if v_now_mins <= 15 and v_sched_prev.shift_code = 'A' then
        v_eff_date := v_today_tr - 1;
        v_eff_type := 'evening';
      -- 00:00 - 08:00 arası dünkü Gece Nöbetçisi devri
      elsif v_now_mins < 480 and coalesce(v_sched_prev.is_night_on_call, false) = true then
        v_eff_date := v_today_tr;
        v_eff_type := 'night';
      -- 23:30 - 23:59 arası bugünkü Gece Nöbetçisi devri
      elsif v_now_mins >= 1410 and coalesce(v_sched_today.is_night_on_call, false) = true then
        v_eff_date := v_today_tr;
        v_eff_type := 'night';
      elsif v_sched_today.shift_code is null then
        raise exception 'Bugün (%s) için vardiya çizelgenizde aktif görev bulunmuyor.', to_char(v_today_tr, 'DD.MM.YYYY');
      elsif v_sched_today.shift_code in ('HT', 'YI', 'R') then
        raise exception 'Bugün izinli/raporlu (%) göründüğünüz için vardiya devri yapamazsınız.', v_sched_today.shift_code;
      elsif v_sched_today.shift_code = 'S' then
        if v_now_mins < 450 then
          raise exception 'Sabah vardiyanız 07:30 itibarıyla başlayacaktır; vardiyanız başlamadan devir yapılamaz.';
        elsif v_now_mins > 960 then
          raise exception 'Sabah vardiyası (07:30 - 15:30) devir süresi dolmuştur (en geç 16:00).';
        end if;
        v_eff_date := v_today_tr;
        v_eff_type := 'morning';
      elsif v_sched_today.shift_code = 'A' then
        if v_now_mins < 930 then
          raise exception 'Akşam vardiyanız 15:30 itibarıyla başlayacaktır; vardiyanız başlamadan devir yapılamaz.';
        end if;
        v_eff_date := v_today_tr;
        v_eff_type := 'evening';
      else
        raise exception 'Şu an aktif vardiyada olmadığınız için vardiya devri yapamazsınız.';
      end if;
    else
      v_eff_date := coalesce(p_shift_date, v_today_tr);
      v_eff_type := coalesce(p_shift_type, 'morning');
    end if;
  end if;

  -- 1) Branş tespiti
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

  -- 2) Açık kritik arızalar & enerji alarmları
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'ticket_number', t.ticket_number,
    'priority', t.priority::text,
    'description', left(t.description, 160),
    'status', t.status::text
  )), '[]'::jsonb)
  into v_critical
  from public.tickets t
  where t.status::text not in ('resolved', 'closed', 'cancelled')
    and t.priority::text in ('urgent', 'priority');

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

  -- 3) Bir sonraki vardiya tarihi ve kodu:
  --    Sabah (07:30-15:30) -> Aynı gün Akşam (15:30-23:30)
  --    Akşam (15:30-23:30) -> Ertesi gün Sabah (07:30-15:30)
  --    Gece (23:30-07:30)  -> Ertesi sabah (07:30-15:30)
  if v_eff_type = 'morning' then
    v_next_date := v_eff_date;
    v_next_code := 'A';
  elsif v_eff_type = 'evening' then
    v_next_date := v_eff_date + 1;
    v_next_code := 'S';
  else
    v_next_date := case when v_now_mins >= 1410 then v_eff_date + 1 else v_eff_date end;
    v_next_code := 'S';
  end if;

  -- 4) Hedef sonraki vardiya personelleri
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
        or (v_eff_type = 'evening' and v_branch in ('electrical', 'all') and sc.shift_date = v_eff_date and sc.is_night_on_call = true)
      )
  ) x;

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
    v_eff_date,
    v_eff_type,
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

  -- 5) Hedef personellere anlık push bildirim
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
      user_id, module_key, entity_type, entity_id, title, message, is_read
    ) values (
      v_rec.target_uid, 'shifts', 'shift_handover', v_row.id, v_notif_title, v_notif_body, false
    );
  end loop;

  return v_row;
end;
$$;

revoke all on function public.rpc_create_shift_handover(date, text, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.rpc_create_shift_handover(date, text, uuid, text, text, text, text, text) to authenticated;

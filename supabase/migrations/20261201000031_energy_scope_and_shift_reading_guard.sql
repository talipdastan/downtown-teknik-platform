-- =====================================================================
-- 0031: Enerji Sayaç / Veri Kapsam Yetkisi (Elektrik vs Mekanik)
--       + Vardiyada Olmayan Personelin Sayaç Verisi Girmesini Engelleme
-- =====================================================================

-- 1) Kullanıcının belirli sayaç tipini ('electric' | 'mechanical') görme/işleme yetkisi:
--    - system_admin ve technical_manager her iki kapsamı da görür.
--    - profiles.permissions -> 'energy_scopes' dizisi tanımlıysa (Yetkiler ekranından seçilmişse)
--      yalnızca seçili kapsamlar ('electric', 'mechanical') açılır.
--    - Tanımlı değilse shift_staff.branch_group veya departments.name üzerinden otomatik belirlenir:
--      * Elektrik personeli -> yalnızca 'electric'
--      * Mekanik / İnşaat / Havuz personeli -> yalnızca 'mechanical'
--      * Diğer roller -> her ikisi
create or replace function public.can_access_meter_type(
  p_meter_type text,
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
  v_approval text;
  v_perms jsonb;
  v_scopes jsonb;
  v_dept_name text;
  v_branch text;
  v_norm_type text;
begin
  if p_user_id is null then
    return false;
  end if;

  v_norm_type := case
    when lower(coalesce(p_meter_type, '')) in ('electric', 'electricity', 'electrical') then 'electric'
    else 'mechanical'
  end;

  select p.role::text, p.approval_status::text, p.permissions, lower(coalesce(d.name, ''))
  into v_role, v_approval, v_perms, v_dept_name
  from public.profiles p
  left join public.departments d on d.id = p.department_id
  where p.id = p_user_id;

  if v_approval is distinct from 'approved' then
    return false;
  end if;

  if v_role in ('system_admin', 'technical_manager') then
    return true;
  end if;

  -- 1) Yetkiler ekranından açıkça belirlenen enerji kapsamı (energy_scopes)
  v_scopes := v_perms -> 'energy_scopes';
  if v_scopes is not null and jsonb_typeof(v_scopes) = 'array' then
    return exists (
      select 1
      from jsonb_array_elements_text(v_scopes) as s(val)
      where s.val = v_norm_type
    );
  end if;

  -- 2) Otomatik branş / departman tespiti
  select s.branch_group
  into v_branch
  from public.shift_staff s
  where s.profile_id = p_user_id and s.is_active = true
  limit 1;

  if v_branch = 'electrical' then
    return v_norm_type = 'electric';
  elsif v_branch = 'mechanical' then
    return v_norm_type = 'mechanical';
  end if;

  if v_dept_name like '%elektrik%' then
    return v_norm_type = 'electric';
  elsif v_dept_name like '%mekanik%'
     or v_dept_name like '%havuz%'
     or v_dept_name like '%inşaat%'
     or v_dept_name like '%insaat%' then
    return v_norm_type = 'mechanical';
  end if;

  return true;
end;
$$;

grant execute on function public.can_access_meter_type(text, uuid) to authenticated;

-- 2) Aktif vardiya kontrolü (sayaç verisi girişi için):
--    - system_admin / technical_manager her zaman girebilir.
--    - Vardiya listesinde (shift_staff) yer alan personel yalnızca kendi aktif vardiyasında
--      (Sabah 07:30-16:00, Akşam 15:30-00:15, Gece Nöbetçi 23:30-08:00) veri girebilir;
--      HT / YI / R gününde veya vardiyası başlamadan veri giremez.
create or replace function public.assert_user_on_shift_for_action(
  p_user_id uuid,
  p_action_label text default 'bu işlemi yapma'
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_today_tr date := (timezone('Europe/Istanbul', now()))::date;
  v_now_mins int := extract(hour from timezone('Europe/Istanbul', now()))::int * 60
                    + extract(minute from timezone('Europe/Istanbul', now()))::int;
  v_staff_id uuid;
  v_sched_today record;
  v_sched_prev record;
begin
  if p_user_id is null then
    raise exception 'Oturum gerekli.';
  end if;

  select p.role::text
  into v_role
  from public.profiles p
  where p.id = p_user_id and p.approval_status = 'approved';

  if v_role is null then
    raise exception 'Yetkili oturum bulunamadı.';
  end if;

  if v_role in ('system_admin', 'technical_manager') then
    return;
  end if;

  select s.id into v_staff_id
  from public.shift_staff s
  where s.profile_id = p_user_id and s.is_active = true
  limit 1;

  -- Vardiya çizelgesinde olmayan sabit gündüz / idari personel engellenmez
  if v_staff_id is null then
    return;
  end if;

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

  -- 00:00-00:15 dünkü Akşam vardiyası toleransı
  if v_now_mins <= 15 and v_sched_prev.shift_code = 'A' then
    return;
  -- 00:00-08:00 dünkü Gece Nöbetçisi
  elsif v_now_mins < 480 and coalesce(v_sched_prev.is_night_on_call, false) = true then
    return;
  -- 23:30-23:59 bugünkü Gece Nöbetçisi
  elsif v_now_mins >= 1410 and coalesce(v_sched_today.is_night_on_call, false) = true then
    return;
  elsif v_sched_today.shift_code is null then
    raise exception 'Bugün (%) için vardiya çizelgenizde aktif görev bulunmadığından % yetkiniz kapalıdır.',
      to_char(v_today_tr, 'DD.MM.YYYY'), p_action_label;
  elsif v_sched_today.shift_code in ('HT', 'YI', 'R') then
    raise exception 'Bugün izinli/raporlu (%) göründüğünüz için % işlemi yapılamaz.',
      v_sched_today.shift_code, p_action_label;
  elsif v_sched_today.shift_code = 'S' then
    if v_now_mins < 450 then
      raise exception 'Sabah vardiyanız 07:30 itibarıyla başlayacaktır; vardiyanız başlamadan % işlemi yapılamaz.', p_action_label;
    elsif v_now_mins > 960 then
      raise exception 'Sabah vardiyası (07:30 - 15:30) süresi dolduğu için % işlemi yapılamaz.', p_action_label;
    end if;
    return;
  elsif v_sched_today.shift_code = 'A' then
    if v_now_mins < 930 then
      raise exception 'Akşam vardiyanız 15:30 itibarıyla başlayacaktır; vardiyanız başlamadan % işlemi yapılamaz.', p_action_label;
    end if;
    return;
  else
    raise exception 'Şu an aktif vardiyada görünmediğiniz için % işlemi yapılamaz.', p_action_label;
  end if;
end;
$$;

grant execute on function public.assert_user_on_shift_for_action(uuid, text) to authenticated;

-- 3) RLS Politikalarını Sayaç Kapsamına (Elektrik / Mekanik) Göre Güncelle
-- meters
drop policy if exists "Energy viewers read meters" on public.meters;
create policy "Energy viewers read meters" on public.meters
for select to authenticated
using (
  public.has_module_permission('energy', 'view')
  and public.can_access_meter_type(meter_type::text)
);

-- meter_readings
drop policy if exists "Energy viewers read readings" on public.meter_readings;
create policy "Energy viewers read readings" on public.meter_readings
for select to authenticated
using (
  public.has_module_permission('energy', 'view')
  and exists (
    select 1 from public.meters m
    where m.id = meter_readings.meter_id
      and public.can_access_meter_type(m.meter_type::text)
  )
);

drop policy if exists "Energy creators insert readings" on public.meter_readings;
create policy "Energy creators insert readings" on public.meter_readings
for insert to authenticated
with check (
  public.has_module_permission('energy', 'create')
  and exists (
    select 1 from public.meters m
    where m.id = meter_readings.meter_id
      and public.can_access_meter_type(m.meter_type::text)
  )
);

drop policy if exists "Energy editors update readings" on public.meter_readings;
create policy "Energy editors update readings" on public.meter_readings
for update to authenticated
using (
  public.has_module_permission('energy', 'edit')
  and exists (
    select 1 from public.meters m
    where m.id = meter_readings.meter_id
      and public.can_access_meter_type(m.meter_type::text)
  )
)
with check (
  public.has_module_permission('energy', 'edit')
  and exists (
    select 1 from public.meters m
    where m.id = meter_readings.meter_id
      and public.can_access_meter_type(m.meter_type::text)
  )
);

drop policy if exists "Energy deleters delete readings" on public.meter_readings;
create policy "Energy deleters delete readings" on public.meter_readings
for delete to authenticated
using (
  public.has_module_permission('energy', 'delete')
  and exists (
    select 1 from public.meters m
    where m.id = meter_readings.meter_id
      and public.can_access_meter_type(m.meter_type::text)
  )
);

-- energy_invoices
drop policy if exists "Energy viewers read invoices" on public.energy_invoices;
create policy "Energy viewers read invoices" on public.energy_invoices
for select to authenticated
using (
  (
    public.has_module_permission('energy', 'reports')
    or public.has_module_permission('energy', 'view')
  )
  and public.can_access_meter_type(
    case when utility_type = 'electric' then 'electric' else 'mechanical' end
  )
);

-- energy_budgets
drop policy if exists "Energy viewers read budgets" on public.energy_budgets;
create policy "Energy viewers read budgets" on public.energy_budgets
for select to authenticated
using (
  (
    public.has_module_permission('energy', 'reports')
    or public.has_module_permission('energy', 'view')
  )
  and public.can_access_meter_type(
    case when utility_type = 'electric' then 'electric' else 'mechanical' end
  )
);

-- 4) rpc_record_meter_reading: Aktif vardiya kontrolü + sayaç kapsam yetkisi
create or replace function public.rpc_record_meter_reading(
  p_meter_id uuid,
  p_reading_date timestamptz,
  p_active_value numeric default null,
  p_inductive_value numeric default null,
  p_capacitive_value numeric default null,
  p_index_value numeric default null,
  p_notes text default null,
  p_overwrite boolean default false,
  p_client_mutation_id uuid default null
)
returns public.meter_readings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meter public.meters;
  v_profile public.profiles;
  v_existing public.meter_readings;
  v_prev public.meter_readings;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_diff_active numeric := 0;
  v_diff_ind numeric := 0;
  v_diff_cap numeric := 0;
  v_consumption numeric := 0;
  v_active numeric := null;
  v_ind numeric := null;
  v_cap numeric := null;
  v_ind_pct numeric := null;
  v_cap_pct numeric := null;
  v_index numeric := null;
  v_result public.meter_readings;
  v_mgr_id uuid;
  v_alert_parts text[];
begin
  if not public.has_module_permission('energy', 'create') then
    raise exception 'Erişim engellendi: Sayaç okuması girme yetkiniz yok.';
  end if;

  -- Vardiyada olmayan (izinli / vardiyası başlamamış) personel sayaç verisi giremez
  perform public.assert_user_on_shift_for_action(auth.uid(), 'sayaç verisi girme');

  if p_client_mutation_id is not null then
    select * into v_existing
    from public.meter_readings
    where client_mutation_id = p_client_mutation_id;
    if found then
      return v_existing;
    end if;
  end if;

  select * into v_profile from public.profiles where id = auth.uid();
  select * into v_meter
  from public.meters
  where id = p_meter_id
    and is_active = true
    and deleted_at is null;
  if not found then
    raise exception 'Sayaç bulunamadı veya pasif.';
  end if;

  -- Sayaç kapsam yetkisi (Elektrik vs Mekanik)
  if not public.can_access_meter_type(v_meter.meter_type::text, auth.uid()) then
    raise exception 'Erişim engellendi: Bu sayaç grubuna (%) veri girme yetkiniz yok.',
      case when v_meter.meter_type = 'electric' then 'Elektrik' else 'Mekanik' end;
  end if;

  -- Türkiye saatine (UTC+3 / Europe/Istanbul) göre gün sınırları
  v_day_start := (date_trunc('day', p_reading_date at time zone 'Europe/Istanbul')) at time zone 'Europe/Istanbul';
  v_day_end := v_day_start + interval '1 day';

  select * into v_existing
  from public.meter_readings
  where meter_id = p_meter_id
    and reading_date >= v_day_start
    and reading_date < v_day_end
  order by reading_date desc
  limit 1;

  if found and not p_overwrite then
    raise exception 'SAME_DAY_EXISTS: Bu sayaç için seçilen güne ait kayıt zaten mevcut.';
  end if;

  if found and p_overwrite and not public.has_module_permission('energy', 'edit') then
    raise exception 'Erişim engellendi: Mevcut okuma kaydını güncelleme yetkiniz yok.';
  end if;

  select * into v_prev
  from public.meter_readings
  where meter_id = p_meter_id
    and reading_date < v_day_start
  order by reading_date desc
  limit 1;

  if v_meter.meter_type = 'electric' then
    if p_index_value is not null then
      raise exception 'Elektrik sayacında mekanik endeks alanı kullanılamaz.';
    end if;
    if p_active_value is null or p_inductive_value is null or p_capacitive_value is null then
      raise exception 'Elektrik sayacı için Aktif, İndüktif ve Kapasitif değerleri zorunludur.';
    end if;

    if v_prev.id is not null and v_prev.active_value is not null then
      if p_active_value < v_prev.active_value
         or p_inductive_value < coalesce(v_prev.inductive_value, 0)
         or p_capacitive_value < coalesce(v_prev.capacitive_value, 0) then
        raise exception 'Girilen endeks önceki okumadan küçük olamaz.';
      end if;

      v_diff_active := p_active_value - v_prev.active_value;
      v_diff_ind := p_inductive_value - coalesce(v_prev.inductive_value, 0);
      v_diff_cap := p_capacitive_value - coalesce(v_prev.capacitive_value, 0);
    end if;

    v_active := p_active_value;
    v_ind := p_inductive_value;
    v_cap := p_capacitive_value;
    v_index := null;
    v_consumption := round(v_diff_active * v_meter.multiplier, 3);
    if v_diff_active > 0 then
      v_ind_pct := round((v_diff_ind / v_diff_active) * 100.0, 1);
      v_cap_pct := round((v_diff_cap / v_diff_active) * 100.0, 1);
    else
      v_ind_pct := 0.0;
      v_cap_pct := 0.0;
    end if;
  else
    if p_active_value is not null
       or p_inductive_value is not null
       or p_capacitive_value is not null then
      raise exception 'Mekanik sayaçlarda (su, doğalgaz, soğutma vb.) yalnızca endeks girilebilir; aktif, indüktif veya kapasitif değer girilemez.';
    end if;
    if p_index_value is null then
      raise exception 'Mekanik sayaç için Endeks değeri zorunludur.';
    end if;

    if v_prev.id is not null and v_prev.index_value is not null then
      if p_index_value < v_prev.index_value then
        raise exception 'Girilen endeks önceki okumadan küçük olamaz.';
      end if;
      v_consumption := round((p_index_value - v_prev.index_value) * v_meter.multiplier, 3);
    else
      v_consumption := 0;
    end if;

    v_active := null;
    v_ind := null;
    v_cap := null;
    v_ind_pct := null;
    v_cap_pct := null;
    v_index := p_index_value;
  end if;

  if v_existing.id is not null and p_overwrite then
    update public.meter_readings
    set
      reading_date = p_reading_date,
      active_value = v_active,
      inductive_value = v_ind,
      capacitive_value = v_cap,
      inductive_percent = v_ind_pct,
      capacitive_percent = v_cap_pct,
      index_value = v_index,
      consumption = v_consumption,
      entered_by_id = auth.uid(),
      entered_by_name = v_profile.full_name,
      notes = nullif(trim(coalesce(p_notes, '')), ''),
      updated_at = now()
    where id = v_existing.id
    returning * into v_result;
  else
    insert into public.meter_readings (
      meter_id, reading_date, active_value, inductive_value, capacitive_value,
      inductive_percent, capacitive_percent, index_value, consumption,
      entered_by_id, entered_by_name, notes, client_mutation_id
    ) values (
      p_meter_id, p_reading_date, v_active, v_ind, v_cap,
      v_ind_pct, v_cap_pct, v_index, v_consumption,
      auth.uid(), v_profile.full_name, nullif(trim(coalesce(p_notes, '')), ''), p_client_mutation_id
    )
    returning * into v_result;
  end if;

  if v_meter.meter_type = 'electric' and (coalesce(v_ind_pct, 0) > 20.0 or coalesce(v_cap_pct, 0) > 15.0) then
    v_alert_parts := array[]::text[];
    if coalesce(v_ind_pct, 0) > 20.0 then
      v_alert_parts := array_append(v_alert_parts, 'İndüktif: %' || v_ind_pct::text);
    end if;
    if coalesce(v_cap_pct, 0) > 15.0 then
      v_alert_parts := array_append(v_alert_parts, 'Kapasitif: %' || v_cap_pct::text);
    end if;

    for v_mgr_id in
      select p.id from public.profiles p
      where p.approval_status = 'approved'
        and p.role in ('team_lead', 'technical_manager', 'system_admin')
    loop
      insert into public.notifications (user_id, module_key, entity_type, entity_id, title, message)
      values (
        v_mgr_id,
        'energy',
        'meter',
        v_meter.id,
        'Reaktif Güç Ceza Uyarısı: ' || v_meter.name,
        v_meter.name || ' sayacında reaktif sınır aşıldı (' || array_to_string(v_alert_parts, ', ') || ').'
      );
    end loop;
  end if;

  return v_result;
end;
$$;

-- 5) rpc_get_energy_anomalies (SECURITY DEFINER): kapsam filtresi ekle
create or replace function public.rpc_get_energy_anomalies(
  p_threshold_pct numeric default 35
)
returns table (
  meter_id uuid,
  meter_name text,
  meter_type text,
  latest_date timestamptz,
  latest_consumption numeric,
  avg_consumption numeric,
  deviation_pct numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_module_permission('energy', 'view') then
    raise exception 'Erişim engellendi.';
  end if;

  return query
  with ranked as (
    select
      r.meter_id,
      m.name as meter_name,
      m.meter_type::text as meter_type,
      r.reading_date,
      coalesce(r.consumption, 0)::numeric as consumption,
      row_number() over (partition by r.meter_id order by r.reading_date desc) as rn
    from public.meter_readings r
    join public.meters m on m.id = r.meter_id
    where m.is_active = true
      and m.deleted_at is null
      and public.can_access_meter_type(m.meter_type::text, auth.uid())
      and coalesce(r.consumption, 0) > 0
      and r.reading_date >= now() - interval '120 days'
  ),
  latest_row as (
    select * from ranked where rn = 1
  ),
  baseline as (
    select
      meter_id,
      avg(consumption)::numeric as avg_cons,
      count(*)::int as sample_cnt
    from ranked
    where rn between 2 and 15
    group by meter_id
    having count(*) >= 3 and avg(consumption) > 0
  )
  select
    l.meter_id,
    l.meter_name,
    l.meter_type,
    l.reading_date as latest_date,
    round(l.consumption, 2) as latest_consumption,
    round(b.avg_cons, 2) as avg_consumption,
    round(((l.consumption - b.avg_cons) / b.avg_cons) * 100.0, 1) as deviation_pct
  from latest_row l
  join baseline b on b.meter_id = l.meter_id
  where abs(((l.consumption - b.avg_cons) / b.avg_cons) * 100.0) >= p_threshold_pct
  order by abs(((l.consumption - b.avg_cons) / b.avg_cons) * 100.0) desc;
end;
$$;

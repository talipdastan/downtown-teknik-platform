-- =====================================================================
-- 0025: Vardiya Personel Kadrosu & Aylık Vardiya Listesi (Shift Roster)
-- =====================================================================
-- Amaç:
--   1. `public.shift_staff`: Vardiya planına dahil personeller, bölüm/branş,
--      telefon, haftalık sabit izin günü (HT), başlangıç vardiyası (S/A) ve
--      gece nöbeti dönüş sırası.
--   2. `public.shift_schedules`: Günlük vardiya kayıtları (S, A, HT, YI, R)
--      ve gece nöbetçi işareti. Web `/shifts` ve Mobil Ana Ekran tarafından
--      ortak kullanılır.
--   3. Güvenlik (RLS): Tüm onaylı kullanıcılar okuyabilir (mobil ana ekranda
--      vardiyadaki ekibi görüp arayabilmek için); yalnızca yöneticiler ve
--      ekip liderleri yazabilir.
-- =====================================================================

create table if not exists public.shift_staff (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  full_name text not null,
  department text not null default 'MEKANİK',
  branch_group text not null default 'mechanical'
    check (branch_group in ('mechanical', 'electrical', 'other')),
  phone text,
  -- 0=Pazar, 1=Pazartesi, 2=Salı, 3=Çarşamba, 4=Perşembe, 5=Cuma, 6=Cumartesi
  day_off_weekday smallint not null default 0
    check (day_off_weekday between 0 and 6),
  initial_shift text not null default 'S'
    check (initial_shift in ('S', 'A')),
  is_night_on_call_eligible boolean not null default false,
  night_on_call_order smallint not null default 0,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shift_staff_active_sort
  on public.shift_staff (is_active, sort_order, full_name);

create index if not exists idx_shift_staff_profile
  on public.shift_staff (profile_id)
  where profile_id is not null;

drop trigger if exists trg_shift_staff_updated_at on public.shift_staff;
create trigger trg_shift_staff_updated_at
before update on public.shift_staff
for each row execute function public.set_updated_at();

create table if not exists public.shift_schedules (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.shift_staff(id) on delete cascade,
  shift_date date not null,
  -- S=Sabah (08:00-16:00), A=Akşam (16:00-00:00), HT=Hafta Tatili,
  -- YI=Yıllık İzin, R=Rapor
  shift_code text not null
    check (shift_code in ('S', 'A', 'HT', 'YI', 'R')),
  is_night_on_call boolean not null default false,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (staff_id, shift_date)
);

create index if not exists idx_shift_schedules_date
  on public.shift_schedules (shift_date);

create index if not exists idx_shift_schedules_staff_date
  on public.shift_schedules (staff_id, shift_date);

drop trigger if exists trg_shift_schedules_updated_at on public.shift_schedules;
create trigger trg_shift_schedules_updated_at
before update on public.shift_schedules
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- RLS Politikaları
-- ---------------------------------------------------------------------
alter table public.shift_staff enable row level security;
alter table public.shift_schedules enable row level security;

drop policy if exists "Approved users read shift_staff" on public.shift_staff;
create policy "Approved users read shift_staff" on public.shift_staff
for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
  )
);

drop policy if exists "Managers manage shift_staff" on public.shift_staff;
create policy "Managers manage shift_staff" on public.shift_staff
for all to authenticated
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

drop policy if exists "Approved users read shift_schedules" on public.shift_schedules;
create policy "Approved users read shift_schedules" on public.shift_schedules
for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
  )
);

drop policy if exists "Managers manage shift_schedules" on public.shift_schedules;
create policy "Managers manage shift_schedules" on public.shift_schedules
for all to authenticated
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

-- ---------------------------------------------------------------------
-- Varsayılan 8 Teknik Personel Kadrosu (Tablo boşsa bir kez eklenir)
-- ---------------------------------------------------------------------
insert into public.shift_staff (
  full_name,
  department,
  branch_group,
  day_off_weekday,
  initial_shift,
  is_night_on_call_eligible,
  night_on_call_order,
  sort_order
)
select * from (
  values
    ('ERGÜN ÖZÇELİK',  'HAVUZ - MEKANİK', 'mechanical', 0::smallint, 'A', false, 0::smallint, 10::smallint),
    ('EROL ÇAVUŞOĞLU', 'MEKANİK',         'mechanical', 6::smallint, 'S', false, 0::smallint, 20::smallint),
    ('HAKAN KAYA',     'MEKANİK',         'mechanical', 5::smallint, 'A', false, 0::smallint, 30::smallint),
    ('YAKUP TARHAN',   'İNŞAAT',          'mechanical', 6::smallint, 'S', false, 0::smallint, 40::smallint),
    ('AHMET TOSUN',    'ELEKTRİK',        'electrical', 0::smallint, 'S', true,  3::smallint, 50::smallint),
    ('UĞUR TURAN',     'ELEKTRİK',        'electrical', 3::smallint, 'A', true,  4::smallint, 60::smallint),
    ('GÖKHAN TOSUN',   'ELEKTRİK',        'electrical', 6::smallint, 'A', true,  1::smallint, 70::smallint),
    ('ÇAĞLAR BAYER',   'ELEKTRİK',        'electrical', 3::smallint, 'S', true,  2::smallint, 80::smallint)
) as seed(full_name, department, branch_group, day_off_weekday, initial_shift, is_night_on_call_eligible, night_on_call_order, sort_order)
where not exists (select 1 from public.shift_staff);

-- Profil tablosunda aynı isimde kayıtlı kullanıcıların telefon & profile_id bilgilerini otomatik eşle
update public.shift_staff s
set
  profile_id = p.id,
  phone = coalesce(nullif(trim(s.phone), ''), p.phone)
from public.profiles p
where s.profile_id is null
  and upper(trim(p.full_name)) = upper(trim(s.full_name));

-- =====================================================================
-- 0029: Vardiya Devri Okundu Takibi (`shift_handover_reads`) ve
--       Toplu Malzeme Talebi & Sipariş Yönetimi (`material_requests`)
-- =====================================================================

-- 1) VARDİYA DEVRİ OKUNDU BİLGİSİ
create table if not exists public.shift_handover_reads (
  id uuid primary key default gen_random_uuid(),
  handover_id uuid not null references public.shift_handovers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  unique (handover_id, user_id)
);

create index if not exists idx_shift_handover_reads_handover
  on public.shift_handover_reads (handover_id);

alter table public.shift_handover_reads enable row level security;

drop policy if exists "Approved users read shift_handover_reads" on public.shift_handover_reads;
create policy "Approved users read shift_handover_reads" on public.shift_handover_reads
for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
  )
);

drop policy if exists "Approved users mark handover read" on public.shift_handover_reads;
create policy "Approved users mark handover read" on public.shift_handover_reads
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
  )
);

drop policy if exists "Admins delete shift_handover_reads" on public.shift_handover_reads;
create policy "Admins delete shift_handover_reads" on public.shift_handover_reads
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

-- 2) TOPLU MALZEME TALEBİ & SİPARİŞ YÖNETİMİ
create sequence if not exists public.material_request_seq start 1;

create table if not exists public.material_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique default (
    'MT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.material_request_seq')::text, 4, '0')
  ),
  inventory_item_id uuid references public.inventory_items(id) on delete set null,
  item_code text,
  item_name text not null,
  category text not null default 'diger'
    check (category in ('elektrik', 'mekanik', 'hvac', 'aydinlatma', 'sarf', 'diger')),
  quantity numeric(12, 2) not null check (quantity > 0),
  unit text not null default 'Adet',
  estimated_unit_cost numeric(12, 2) not null default 0,
  urgency text not null default 'normal'
    check (urgency in ('normal', 'urgent')),
  reason text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'ordered', 'received', 'rejected')),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_material_requests_status_created
  on public.material_requests (status, created_at desc);

create index if not exists idx_material_requests_requested_by
  on public.material_requests (requested_by);

drop trigger if exists trg_material_requests_updated_at on public.material_requests;
create trigger trg_material_requests_updated_at
before update on public.material_requests
for each row execute function public.set_updated_at();

alter table public.material_requests enable row level security;

drop policy if exists "Technical staff read material_requests" on public.material_requests;
create policy "Technical staff read material_requests" on public.material_requests
for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead', 'technician')
  )
);

drop policy if exists "Technical staff insert material_requests" on public.material_requests;
create policy "Technical staff insert material_requests" on public.material_requests
for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role in ('system_admin', 'technical_manager', 'team_lead', 'technician')
  )
);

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
);

drop policy if exists "Admins delete material_requests" on public.material_requests;
create policy "Admins delete material_requests" on public.material_requests
for delete to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.role = 'system_admin'
  )
);

-- 3) OTOMATİK BİLDİRİM TETİKLEYİCİSİ (Yeni talep -> yöneticilere, durum değişimi -> talep edene)
create or replace function public.trg_notify_material_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_requester_name text := 'Teknik Personel';
  v_mgr record;
  v_status_label text;
begin
  select coalesce(full_name, 'Teknik Personel')
  into v_requester_name
  from public.profiles
  where id = new.requested_by;

  if tg_op = 'INSERT' then
    for v_mgr in
      select id from public.profiles
      where approval_status = 'approved'
        and role in ('system_admin', 'technical_manager')
        and id <> new.requested_by
    loop
      insert into public.notifications (
        user_id, module_key, entity_type, entity_id, title, message, is_read
      ) values (
        v_mgr.id,
        'inventory',
        'material_request',
        new.id,
        case when new.urgency = 'urgent' then 'ACİL Malzeme Talebi · ' else 'Yeni Malzeme Talebi · ' end || v_requester_name,
        new.item_name || ' (' || new.quantity || ' ' || new.unit || ')' ||
          case when nullif(trim(coalesce(new.reason, '')), '') is not null then ' — ' || left(new.reason, 120) else '' end,
        false
      );
    end loop;
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status then
    v_status_label := case new.status
      when 'approved' then 'Onaylandı'
      when 'ordered' then 'Sipariş Verildi'
      when 'received' then 'Teslim Alındı'
      when 'rejected' then 'Reddedildi'
      else new.status
    end;
    if new.requested_by is distinct from auth.uid() then
      insert into public.notifications (
        user_id, module_key, entity_type, entity_id, title, message, is_read
      ) values (
        new.requested_by,
        'inventory',
        'material_request',
        new.id,
        'Malzeme Talebi ' || v_status_label || ' (' || new.request_number || ')',
        new.item_name || ' (' || new.quantity || ' ' || new.unit || ')' ||
          case when nullif(trim(coalesce(new.review_note, '')), '') is not null then ' — Not: ' || left(new.review_note, 120) else '' end,
        false
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_material_requests_notify on public.material_requests;
create trigger trg_material_requests_notify
after insert or update on public.material_requests
for each row execute function public.trg_notify_material_request();

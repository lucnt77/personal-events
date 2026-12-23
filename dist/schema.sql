-- Sổ Sự Kiện v1.0. Run in Supabase SQL Editor.
-- This script creates a new table; it does not delete existing event rows.
begin;
create table if not exists public.personal_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  event_date date not null,
  event_time time,
  category text not null default 'personal' check (category in ('birthday','anniversary','family','wedding','work','personal','other')),
  recurrence text not null default 'none' check (recurrence in ('none','yearly')),
  location text not null default '' check (length(location) <= 160),
  notes text not null default '' check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists personal_events_user_date_idx on public.personal_events(user_id, event_date);
alter table public.personal_events enable row level security;
revoke all on table public.personal_events from anon;
grant select, insert, update, delete on table public.personal_events to authenticated;
drop policy if exists "events_select_own" on public.personal_events;
drop policy if exists "events_insert_own" on public.personal_events;
drop policy if exists "events_update_own" on public.personal_events;
drop policy if exists "events_delete_own" on public.personal_events;
create policy "events_select_own" on public.personal_events for select to authenticated using ((select auth.uid()) = user_id);
create policy "events_insert_own" on public.personal_events for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "events_update_own" on public.personal_events for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "events_delete_own" on public.personal_events for delete to authenticated using ((select auth.uid()) = user_id);
create or replace function public.personal_events_touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists events_touch_updated_at on public.personal_events;
create trigger events_touch_updated_at before update on public.personal_events for each row execute function public.personal_events_touch_updated_at();
commit;
-- v2.0: run once (safe to rerun) on the existing v1.1 database.
-- No event rows are removed. Existing events retain their Gregorian dates.
begin;
alter table public.personal_events
 add column if not exists calendar_type text not null default 'solar',
 add column if not exists lunar_year integer,
 add column if not exists lunar_month integer,
 add column if not exists lunar_day integer,
 add column if not exists lunar_leap boolean not null default false,
 add column if not exists wedding_relation text,
 add column if not exists gift_amount bigint,
 add column if not exists map_url text,
 add column if not exists invitation_path text;
alter table public.personal_events
 drop constraint if exists personal_events_recurrence_check,
 drop constraint if exists events_calendar_v2_check,
 drop constraint if exists events_lunar_v2_check,
 drop constraint if exists events_relation_v2_check,
 drop constraint if exists events_gift_v2_check,
 drop constraint if exists events_map_v2_check,
 drop constraint if exists events_invitation_v2_check;
alter table public.personal_events
 add constraint personal_events_recurrence_check check (recurrence in ('none','daily','monthly','yearly')),
 add constraint events_calendar_v2_check check (calendar_type in ('solar','lunar')),
 add constraint events_lunar_v2_check check (
   (calendar_type='solar' and lunar_year is null and lunar_month is null and lunar_day is null and not lunar_leap)
   or (calendar_type='lunar' and lunar_year is not null and lunar_month is not null and lunar_day is not null
   and lunar_year between 1899 and 2100 and lunar_month between 1 and 12 and lunar_day between 1 and 30)),
 add constraint events_relation_v2_check check (wedding_relation is null or wedding_relation in ('friend','colleague','family','other')),
 add constraint events_gift_v2_check check (gift_amount is null or gift_amount between 0 and 999999999999),
 add constraint events_map_v2_check check (map_url is null or (length(map_url)<=2048 and map_url like 'https://%')),
 add constraint events_invitation_v2_check check (invitation_path is null or split_part(invitation_path,'/',1)=user_id::text);
alter table public.personal_events enable row level security;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
 values ('personal-event-invitations','personal-event-invitations',false,6000000,array['image/jpeg','image/png','image/webp'])
 on conflict (id) do update set public=false,file_size_limit=6000000,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "event_invitation_select_own_v2" on storage.objects;
drop policy if exists "event_invitation_insert_own_v2" on storage.objects;
drop policy if exists "event_invitation_delete_own_v2" on storage.objects;
create policy "event_invitation_select_own_v2" on storage.objects for select to authenticated
 using (bucket_id='personal-event-invitations' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy "event_invitation_insert_own_v2" on storage.objects for insert to authenticated
 with check (bucket_id='personal-event-invitations' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy "event_invitation_delete_own_v2" on storage.objects for delete to authenticated
 using (bucket_id='personal-event-invitations' and (storage.foldername(name))[1]=(select auth.uid())::text);
commit;
-- v3.0: reminders, client-side encrypted vault, vehicle maintenance.
begin;
alter table public.personal_events add column if not exists reminder_days integer;
alter table public.personal_events drop constraint if exists events_reminder_v3_check;
alter table public.personal_events add constraint events_reminder_v3_check check (reminder_days is null or reminder_days between 0 and 365);
-- Vault profile is write-once. No plaintext password, master password or derived key is stored.
create table if not exists public.personal_vault_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 salt text not null check (length(salt)=24),
 iterations integer not null default 600000 check (iterations=600000),
 verifier_iv text not null check (length(verifier_iv)=16),
 verifier_ciphertext text not null check (length(verifier_ciphertext) between 24 and 256),
 created_at timestamptz not null default now()
);
create table if not exists public.personal_vault_records (
 id uuid primary key, user_id uuid not null references public.personal_vault_profiles(user_id) on delete cascade,
 iv text not null check (length(iv)=16), ciphertext text not null check (length(ciphertext) between 24 and 50000),
 revision integer not null default 0 check(revision>=0), created_at timestamptz not null default now()
);
create table if not exists public.personal_vehicles (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (length(trim(name)) between 1 and 100),
 vehicle_type text not null check(vehicle_type in ('motorcycle','car')),
 plate text not null default '' check(length(plate)<=40),
 odometer integer not null default 0 check(odometer between 0 and 10000000),
 notes text not null default '' check(length(notes)<=1000),
 revision integer not null default 0 check(revision>=0),
 unique(id,user_id)
);
create table if not exists public.personal_maintenance (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 vehicle_id uuid not null, part text not null check(length(trim(part)) between 1 and 120),
 last_date date not null, last_km integer not null check(last_km between 0 and 10000000),
 interval_months integer check(interval_months between 1 and 1200),
 interval_days integer check(interval_days between 1 and 36500),
 interval_km integer check(interval_km between 1 and 10000000),
 notes text not null default '' check(length(notes)<=2000),
 history jsonb not null default '[]'::jsonb check(jsonb_typeof(history)='array' and jsonb_array_length(history)<=500),
 revision integer not null default 0 check(revision>=0),
 foreign key(vehicle_id,user_id) references public.personal_vehicles(id,user_id) on delete restrict,
 check(interval_months is null or interval_days is null),
 check(interval_months is not null or interval_days is not null or interval_km is not null)
);
create index if not exists vault_records_owner_v3 on public.personal_vault_records(user_id);
create index if not exists vehicles_owner_v3 on public.personal_vehicles(user_id);
create index if not exists maintenance_owner_v3 on public.personal_maintenance(user_id,vehicle_id);
-- Explicit grants, and row ownership on every operation. Vault profile cannot be updated/deleted through the browser.
do $$
declare t text;
begin
 foreach t in array array['personal_vault_profiles','personal_vault_records','personal_vehicles','personal_maintenance'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on table public.%I from anon, authenticated',t);
  execute format('grant select, insert on table public.%I to authenticated',t);
  if t <> 'personal_vault_profiles' then
   execute format('grant update, delete on table public.%I to authenticated',t);
  end if;
  execute format('drop policy if exists owner_select_v3 on public.%I',t);
  execute format('drop policy if exists owner_insert_v3 on public.%I',t);
  execute format('drop policy if exists owner_update_v3 on public.%I',t);
  execute format('drop policy if exists owner_delete_v3 on public.%I',t);
  execute format('create policy owner_select_v3 on public.%I for select to authenticated using ((select auth.uid())=user_id)',t);
  execute format('create policy owner_insert_v3 on public.%I for insert to authenticated with check ((select auth.uid())=user_id)',t);
  if t <> 'personal_vault_profiles' then
   execute format('create policy owner_update_v3 on public.%I for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id)',t);
   execute format('create policy owner_delete_v3 on public.%I for delete to authenticated using ((select auth.uid())=user_id)',t);
  end if;
 end loop;
end $$;
commit;
-- v3.1: opt-in confirmation of wedding attendance, not inferred from past dates.
begin;
alter table public.personal_events add column if not exists wedding_attended boolean not null default false;
alter table public.personal_events drop constraint if exists events_wedding_attended_v31_check;
alter table public.personal_events add constraint events_wedding_attended_v31_check check (category='wedding' or not wedding_attended);
commit;
-- Sổ Sự Kiện v3.5: allow historical repair logs without inventing a cycle.
-- No data, grants, row-level policies or existing intervals are changed.
begin;
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid='public.personal_maintenance'::regclass and contype='c'
      and regexp_replace(lower(pg_get_expr(conbin, conrelid)), '[()[:space:]]', '', 'g')
       = 'interval_monthsisnotnullorinterval_daysisnotnullorinterval_kmisnotnull'
  loop
    execute format('alter table public.personal_maintenance drop constraint %I', c.conname);
  end loop;
end $$;
commit;

-- Sổ Sự Kiện v3.8: optional inclusive end date. Safe to run again.
-- Existing rows remain one-day events (NULL). RLS and other tables unchanged.
begin;
alter table public.personal_events add column if not exists event_end_date date;
alter table public.personal_events drop constraint if exists events_end_date_v38_check;
alter table public.personal_events add constraint events_end_date_v38_check
 check (event_end_date is null or (event_end_date >= event_date and event_end_date <= date '2100-12-31' and category <> 'wedding'));
commit;
notify pgrst, 'reload schema';

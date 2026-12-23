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

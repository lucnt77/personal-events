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

-- Sổ Sự Kiện v3.8: optional inclusive end date. Safe to run again.
-- Existing rows remain one-day events (NULL). RLS and other tables unchanged.
begin;
alter table public.personal_events add column if not exists event_end_date date;
alter table public.personal_events drop constraint if exists events_end_date_v38_check;
alter table public.personal_events add constraint events_end_date_v38_check
 check (event_end_date is null or (event_end_date >= event_date and event_end_date <= date '2100-12-31' and category <> 'wedding'));
commit;
notify pgrst, 'reload schema';

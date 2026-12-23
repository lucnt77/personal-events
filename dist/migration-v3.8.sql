-- Sổ Sự Kiện v3.8: optional inclusive end date. Safe to run again.
-- Existing rows remain one-day events (NULL). RLS and other tables unchanged.
begin;
alter table public.personal_events add column if not exists event_end_date date;
alter table public.personal_events drop constraint if exists events_end_date_v38_check;
alter table public.personal_events add constraint events_end_date_v38_check
 check (event_end_date is null or (event_end_date >= event_date and event_end_date <= date '2100-12-31' and category <> 'wedding'));
commit;
notify pgrst, 'reload schema';

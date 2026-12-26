-- Sổ Sự Kiện v4.1 Travel: requires migration-v4.0.sql (or current schema.sql).
begin;
alter table public.personal_hub_records drop constraint if exists personal_hub_records_kind_check;
alter table public.personal_hub_records add constraint personal_hub_records_kind_check
 check (kind in ('asset','debt','expense','shop','dashboard','odometer','trip'));
-- Probe before enabling local trip writes; no private records are read.
create or replace function public.ssk_travel_ready()
returns boolean language sql stable security invoker set search_path='' as $$ select auth.uid() is not null $$;
revoke all on function public.ssk_travel_ready() from public,anon;
grant execute on function public.ssk_travel_ready() to authenticated;
commit;
notify pgrst,'reload schema';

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

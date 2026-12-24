-- Sổ Sự Kiện v4.0: additive, safe to rerun after v3.11 (v3.1 + v3.8 migrations).
begin;
alter table public.personal_events add column if not exists revision integer not null default 0;
alter table public.personal_events add column if not exists reminder_offsets jsonb;
alter table public.personal_events add column if not exists reminder_time text;
create or replace function public.ssk_event_revision() returns trigger language plpgsql set search_path='' as $$
begin new.revision := old.revision+1; return new; end; $$;
drop trigger if exists ssk_event_revision on public.personal_events;
create trigger ssk_event_revision before update on public.personal_events for each row execute function public.ssk_event_revision();
create table if not exists public.personal_hub_records (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 kind text not null check (kind in ('asset','debt','expense','shop','dashboard','odometer')),
 data jsonb not null default '{}', revision integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists ssk_dashboard_owner on public.personal_hub_records(user_id) where kind='dashboard';
create index if not exists ssk_hub_owner on public.personal_hub_records(user_id,kind);
create table if not exists public.personal_trash (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 source_table text not null check(source_table in ('personal_events','personal_vehicles','personal_maintenance','personal_hub_records','personal_vault_records')),
 source_id uuid not null, snapshot jsonb not null, deleted_at timestamptz not null default now(),
 after_revision integer
);
create index if not exists ssk_trash_owner on public.personal_trash(user_id,deleted_at);
-- Receipt is part of the same transaction; a lost response can be retried safely.
create table if not exists public.personal_sync_receipts (
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 result jsonb not null, created_at timestamptz not null default now()
);
do $$ declare t text; begin
 foreach t in array array['personal_hub_records','personal_trash','personal_sync_receipts'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('drop policy if exists ssk_own on public.%I',t);
 execute format('create policy ssk_own on public.%I for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id)',t);
 execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 execute format('revoke all on public.%I from anon',t);
 end loop;
end $$;
-- Security invoker: existing RLS stays effective. Only known tables/columns.
create or replace function public.ssk_mutate(p_op uuid,p_table text,p_id uuid,p_revision integer,p_action text,p_data jsonb default '{}',p_archive boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare caller uuid:=auth.uid(); before_row jsonb; after_row jsonb; saved jsonb; cols text; vals text; trash_row jsonb;
begin
 if caller is null or p_table not in ('personal_events','personal_vehicles','personal_maintenance','personal_hub_records','personal_vault_records') or p_action not in ('insert','update','delete','restore') then raise exception 'Invalid operation'; end if;
 -- Serialize retry of the same operation ID, including concurrent requests.
 perform pg_advisory_xact_lock(hashtextextended(caller::text||p_op::text,0));
 select result into saved from public.personal_sync_receipts where id=p_op and user_id=caller;
 if found then return saved; end if;
 if p_action='restore' then
   select to_jsonb(t) into trash_row from public.personal_trash t where id=p_id and user_id=caller for update;
   if trash_row is null or trash_row->>'source_table'<>p_table then raise exception 'Trash not found'; end if;
   p_id=(trash_row->>'source_id')::uuid; p_data=trash_row->'snapshot';
   if trash_row->>'after_revision' is null then p_action='insert';p_data=p_data||jsonb_build_object('revision',coalesce((p_data->>'revision')::integer,0)+1);
   else p_action='update';p_revision=(trash_row->>'after_revision')::integer;end if;
 end if;
 if p_action in ('update','delete') then
   execute format('select to_jsonb(t) from public.%I t where id=$1 and user_id=$2 for update',p_table) into before_row using p_id,caller;
   if before_row is null or p_revision is null or (before_row->>'revision')::integer<>p_revision then raise exception 'SSK_CONFLICT: Dữ liệu đã đổi trên thiết bị khác' using errcode='40001';end if;
 end if;
 if p_action='delete' then
   insert into public.personal_trash(id,user_id,source_table,source_id,snapshot) values(p_op,caller,p_table,p_id,before_row);
   execute format('delete from public.%I t where id=$1 and user_id=$2',p_table) using p_id,caller;
   after_row=before_row;
 else
   -- Preserve all old fields on PATCH, never allow caller to change identity.
   p_data=coalesce(before_row,'{}')||coalesce(p_data,'{}')||jsonb_build_object('id',p_id,'user_id',caller);
   if p_action='insert' then
     -- Insert only submitted columns, retaining database defaults.
     p_data=p_data||jsonb_build_object('revision',coalesce((p_data->>'revision')::integer,0));
     select string_agg(quote_ident(a.attname),',' order by a.attnum), string_agg('x.'||quote_ident(a.attname),',' order by a.attnum) into cols,vals
       from pg_attribute a where a.attrelid=to_regclass('public.'||p_table) and a.attnum>0 and not a.attisdropped and a.attgenerated='' and p_data ? a.attname;
     execute format('insert into public.%I as t (%s) select %s from jsonb_populate_record(null::public.%I,$1) x returning to_jsonb(t)',p_table,cols,vals,p_table) into after_row using p_data;
   else
     p_data=p_data||jsonb_build_object('revision',p_revision+1,'updated_at',now());
     select string_agg(quote_ident(a.attname)||'=x.'||quote_ident(a.attname),',' order by a.attnum) into cols
       from pg_attribute a where a.attrelid=to_regclass('public.'||p_table) and a.attnum>0 and not a.attisdropped and a.attgenerated='' and a.attname not in ('id','user_id','created_at') and p_data ? a.attname;
     execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I,$1) x where t.id=$2 and t.user_id=$3 returning to_jsonb(t)',p_table,cols,p_table) into after_row using p_data,p_id,caller;
     if p_archive then insert into public.personal_trash(id,user_id,source_table,source_id,snapshot,after_revision) values(p_op,caller,p_table,p_id,before_row,(after_row->>'revision')::integer);end if;
   end if;
 end if;
 if trash_row is not null then delete from public.personal_trash where id=(trash_row->>'id')::uuid and user_id=caller;end if;
 insert into public.personal_sync_receipts(id,user_id,result) values(p_op,caller,after_row);
 return after_row;
end $$;
revoke all on function public.ssk_mutate(uuid,text,uuid,integer,text,jsonb,boolean) from public,anon;
grant execute on function public.ssk_mutate(uuid,text,uuid,integer,text,jsonb,boolean) to authenticated;
commit;
notify pgrst,'reload schema';

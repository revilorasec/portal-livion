-- Dedicated RHCS test workspace. No link or write access to the Windows databases.
create table if not exists public.olv_rhcs_hml_collections (
  key text primary key check (key ~ '^[A-Za-z0-9_.:-]{1,100}$'),
  data jsonb not null,
  revision bigint not null default 0 check (revision >= 0),
  source_sha256 text,
  updated_at timestamptz not null default now()
);
create table if not exists public.olv_rhcs_hml_audit (
  request_id uuid primary key,
  actor text not null,
  fingerprint text not null,
  action text not null,
  result jsonb not null default '{}'::jsonb,
  changed_keys text[] not null,
  created_at timestamptz not null default now()
);
alter table public.olv_rhcs_hml_collections enable row level security;
alter table public.olv_rhcs_hml_audit enable row level security;
revoke all on public.olv_rhcs_hml_collections from anon, authenticated;
revoke all on public.olv_rhcs_hml_audit from anon, authenticated;
grant all on public.olv_rhcs_hml_collections to service_role;
grant all on public.olv_rhcs_hml_audit to service_role;

create or replace function public.olv_rhcs_hml_commit(
  p_changes jsonb, p_actor text, p_request_id uuid, p_fingerprint text, p_action text, p_result jsonb
) returns jsonb language plpgsql security invoker set search_path = '' set statement_timeout = '45s' as $$
declare
  item jsonb;
  current_revision bigint;
  previous public.olv_rhcs_hml_audit%rowtype;
  changed text[] := '{}';
  checked text[] := '{}';
begin
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) not between 1 and 12
    or length(p_actor) not between 1 and 320 or length(p_fingerprint) <> 64 then
    raise exception 'INVALID_REQUEST';
  end if;
  -- Serialize retries with this same id before checking the audit, even across workers.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text, 0));
  select * into previous from public.olv_rhcs_hml_audit where request_id = p_request_id;
  if found then
    if previous.actor <> p_actor or previous.fingerprint <> p_fingerprint then
      raise exception 'REQUEST_CONFLICT';
    end if;
    return jsonb_build_object('ok', true, 'replayed', true, 'result', previous.result);
  end if;
  for item in select value from jsonb_array_elements(p_changes) order by value->>'key' loop
    if item->>'key' = any(checked) then raise exception 'DUPLICATE_KEY'; end if;
    select revision into current_revision from public.olv_rhcs_hml_collections
      where key = item->>'key' for update;
    if not found or current_revision <> (item->>'revision')::bigint then
      raise exception 'REVISION_CONFLICT';
    end if;
    checked := array_append(checked,item->>'key');
    if item ? 'append' then
      if item ? 'data' or jsonb_typeof(item->'append') <> 'array' or jsonb_array_length(item->'append') not between 1 and 10000
        or not exists(select 1 from public.olv_rhcs_hml_collections where key=item->>'key' and jsonb_typeof(data)='array') then
        raise exception 'INVALID_APPEND';
      end if;
      update public.olv_rhcs_hml_collections set data = data || (item->'append'), revision = revision + 1, updated_at = now()
        where key = item->>'key';
      changed := array_append(changed,item->>'key');
    elsif item ? 'data' then
      update public.olv_rhcs_hml_collections set data = item->'data', revision = revision + 1, updated_at = now()
        where key = item->>'key';
      changed := array_append(changed,item->>'key');
    end if;
  end loop;
  insert into public.olv_rhcs_hml_audit(request_id,actor,fingerprint,action,changed_keys,result)
    values(p_request_id,p_actor,p_fingerprint,p_action,changed,p_result);
  return jsonb_build_object('ok',true,'replayed',false,'result',p_result);
end;
$$;
revoke all on function public.olv_rhcs_hml_commit(jsonb,text,uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.olv_rhcs_hml_commit(jsonb,text,uuid,text,text,jsonb) to service_role;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('olv-rhcs-hml','olv-rhcs-hml',false,33554432,
  array['application/pdf','application/xml','text/xml','application/json','application/gzip','application/octet-stream'])
on conflict (id) do nothing;


-- Dedicated fiscal journal. Private keys remain exclusively in Vault.
create table if not exists public.olv_rhcs_fiscal_sequences(
 kind text not null check(kind in ('NFE','NFSE')),environment smallint not null check(environment in (1,2)),
 series integer not null check(series between 0 and 49999),next_number bigint not null check(next_number>0),
 primary key(kind,environment,series)
);
create table if not exists public.olv_rhcs_fiscal_documents(
 id uuid primary key default gen_random_uuid(),kind text not null check(kind in ('NFE','NFSE')),
 environment smallint not null check(environment in(1,2)),series integer not null,number bigint not null,
 source_id text not null,payload jsonb not null,payload_hash text not null,actor text not null,
 status text not null default 'PREPARADO' check(status in('PREPARADO','ASSINADO','ENVIANDO','PROCESSANDO','AUTORIZADO','REJEITADO','INCERTO','CANCELADO')),
 issued_at timestamptz not null default now(),cnf integer not null default (floor(random()*99999999)+1)::integer,
 access_key text,authorized_key text,protocol text,receipt text,signed_xml text,response_xml text,last_error jsonb,
 lease_until timestamptz,lease_token uuid,version bigint not null default 0,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(kind,environment,series,number),unique(kind,environment,source_id)
);
create table if not exists public.olv_rhcs_fiscal_events(
 id uuid primary key default gen_random_uuid(),document_id uuid not null references public.olv_rhcs_fiscal_documents(id),
 actor text not null,action text not null,data jsonb not null default '{}',created_at timestamptz not null default now()
);
alter table public.olv_rhcs_fiscal_sequences enable row level security;
alter table public.olv_rhcs_fiscal_documents enable row level security;
alter table public.olv_rhcs_fiscal_events enable row level security;
revoke all on public.olv_rhcs_fiscal_sequences,public.olv_rhcs_fiscal_documents,public.olv_rhcs_fiscal_events from public,anon,authenticated;
grant all on public.olv_rhcs_fiscal_sequences,public.olv_rhcs_fiscal_documents,public.olv_rhcs_fiscal_events to service_role;
create index if not exists olv_rhcs_fiscal_updated on public.olv_rhcs_fiscal_documents(updated_at desc);
create or replace function public.olv_rhcs_fiscal_reserve(p_kind text,p_environment smallint,p_series integer,p_source_id text,p_payload jsonb,p_payload_hash text,p_actor text,p_start bigint default 1)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare doc public.olv_rhcs_fiscal_documents%rowtype; n bigint; expected text;
begin
 if p_kind not in('NFE','NFSE') or p_environment not in(1,2) or p_series<0 or (p_kind='NFE' and p_series>889) or (p_kind='NFSE' and (p_series<1 or p_series>49999))
 or length(p_actor) not between 1 and 320 or length(p_source_id) not between 1 and 100 or length(p_payload_hash)<>64 or p_start<1 then raise exception 'INVALID_FISCAL_REQUEST'; end if;
 select regexp_replace(data->0->>'cnpj','[^0-9]','','g') into expected from public.olv_rhcs_hml_collections where key='DADOSEMPRESA';
 if regexp_replace(p_payload->'issuer'->>'cnpj','[^0-9]','','g') is distinct from expected then raise exception 'INVALID_FISCAL_COMPANY'; end if;
 if p_environment=1 and not exists(select 1 from public.olv_rhcs_hml_collections where key='settings' and data->'fiscal'->>'productionEnabled'='true') then raise exception 'PRODUCTION_DISABLED'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_kind||p_environment||p_source_id,1));
 select * into doc from public.olv_rhcs_fiscal_documents where kind=p_kind and environment=p_environment and source_id=p_source_id for update;
 if found then
  if doc.payload_hash<>p_payload_hash then
   if doc.status not in('PREPARADO','ASSINADO','REJEITADO') then raise exception 'FISCAL_LOCKED'; end if;
   update public.olv_rhcs_fiscal_documents set payload=p_payload,payload_hash=p_payload_hash,status='PREPARADO',signed_xml=null,access_key=null,last_error=null,issued_at=now(),version=version+1,updated_at=now() where id=doc.id returning * into doc;
  end if;
  return to_jsonb(doc);
 end if;
 insert into public.olv_rhcs_fiscal_sequences(kind,environment,series,next_number) values(p_kind,p_environment,p_series,p_start) on conflict do nothing;
 update public.olv_rhcs_fiscal_sequences set next_number=next_number+1 where kind=p_kind and environment=p_environment and series=p_series returning next_number-1 into n;
 if p_kind='NFE' and n>999999999 or p_kind='NFSE' and n>999999999999999 then raise exception 'FISCAL_SEQUENCE_EXHAUSTED'; end if;
 insert into public.olv_rhcs_fiscal_documents(kind,environment,series,number,source_id,payload,payload_hash,actor) values(p_kind,p_environment,p_series,n,p_source_id,p_payload,p_payload_hash,p_actor) returning * into doc;
 insert into public.olv_rhcs_fiscal_events(document_id,actor,action,data) values(doc.id,p_actor,'RESERVADO',jsonb_build_object('environment',p_environment,'series',p_series,'number',n));
 return to_jsonb(doc);
end; $$;
create or replace function public.olv_rhcs_fiscal_update(p_id uuid,p_version bigint,p_patch jsonb,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare doc public.olv_rhcs_fiscal_documents%rowtype;
begin
 select * into doc from public.olv_rhcs_fiscal_documents where id=p_id for update;
 if not found or doc.version<>p_version then raise exception 'REVISION_CONFLICT'; end if;
 if doc.status in('AUTORIZADO','CANCELADO') and (p_patch ? 'signed_xml' or p_patch ? 'access_key') then raise exception 'FISCAL_LOCKED'; end if;
 if p_patch->>'status'='ENVIANDO' and (doc.status<>'ASSINADO' or doc.lease_until>now()) then raise exception 'FISCAL_LOCKED'; end if;
 if doc.status in('AUTORIZADO','CANCELADO') and p_patch ? 'status' and p_patch->>'status' not in('AUTORIZADO','CANCELADO') then raise exception 'FISCAL_LOCKED'; end if;
 update public.olv_rhcs_fiscal_documents set
  status=coalesce(p_patch->>'status',status),access_key=coalesce(p_patch->>'access_key',access_key),authorized_key=coalesce(p_patch->>'authorized_key',authorized_key),protocol=coalesce(p_patch->>'protocol',protocol),receipt=coalesce(p_patch->>'receipt',receipt),
  signed_xml=coalesce(p_patch->>'signed_xml',signed_xml),response_xml=coalesce(p_patch->>'response_xml',response_xml),last_error=case when p_patch ? 'last_error' then p_patch->'last_error' else last_error end,
  lease_until=case when p_patch ? 'lease_until' then (p_patch->>'lease_until')::timestamptz else lease_until end,lease_token=case when p_patch ? 'lease_token' then (p_patch->>'lease_token')::uuid else lease_token end,
  version=version+1,updated_at=now() where id=p_id returning * into doc;
 insert into public.olv_rhcs_fiscal_events(document_id,actor,action,data) values(doc.id,p_actor,doc.status,jsonb_build_object('version',doc.version,'protocol',doc.protocol,'error',doc.last_error));
 return to_jsonb(doc);
end; $$;
revoke all on function public.olv_rhcs_fiscal_reserve(text,smallint,integer,text,jsonb,text,text,bigint) from public,anon,authenticated;
revoke all on function public.olv_rhcs_fiscal_update(uuid,bigint,jsonb,text) from public,anon,authenticated;
grant execute on function public.olv_rhcs_fiscal_reserve(text,smallint,integer,text,jsonb,text,text,bigint) to service_role;
grant execute on function public.olv_rhcs_fiscal_update(uuid,bigint,jsonb,text) to service_role;

create table if not exists public.olv_rhcs_fiscal_actions(
 id uuid primary key default gen_random_uuid(),document_id uuid not null references public.olv_rhcs_fiscal_documents(id),
 kind text not null check(kind in('CCE','CANCELAMENTO')),sequence integer not null check(sequence between 1 and 20),
 request_id uuid not null unique,payload_hash text not null,text text not null,actor text not null,
 status text not null default 'PREPARADO' check(status in('PREPARADO','ASSINADO','ENVIANDO','AUTORIZADO','REJEITADO','INCERTO')),
 signed_xml text,response_xml text,protocol text,last_error jsonb,lease_until timestamptz,version bigint not null default 0,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(document_id,kind,sequence)
);
alter table public.olv_rhcs_fiscal_actions enable row level security;
revoke all on public.olv_rhcs_fiscal_actions from public,anon,authenticated;
grant all on public.olv_rhcs_fiscal_actions to service_role;
create index if not exists olv_rhcs_actions_document on public.olv_rhcs_fiscal_actions(document_id,created_at desc);
create or replace function public.olv_rhcs_fiscal_action_reserve(p_document_id uuid,p_kind text,p_request_id uuid,p_payload_hash text,p_text text,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare doc public.olv_rhcs_fiscal_documents%rowtype; event public.olv_rhcs_fiscal_actions%rowtype; seq integer;
begin
 if p_kind not in('CCE','CANCELAMENTO') or length(p_payload_hash)<>64 or length(p_text)<15 or length(p_text)>(case when p_kind='CCE' then 1000 else 255 end) or length(p_actor) not between 1 and 320 then raise exception 'INVALID_FISCAL_ACTION'; end if;
 select * into doc from public.olv_rhcs_fiscal_documents where id=p_document_id for update;
 if not found or doc.kind<>'NFE' then raise exception 'INVALID_FISCAL_DOCUMENT'; end if;
 select * into event from public.olv_rhcs_fiscal_actions where request_id=p_request_id;
 if found then if event.document_id<>p_document_id or event.kind<>p_kind or event.payload_hash<>p_payload_hash or event.actor<>p_actor then raise exception 'REQUEST_CONFLICT'; end if;return to_jsonb(event);end if;
 if p_kind='CANCELAMENTO' and doc.status='CANCELADO' then select * into event from public.olv_rhcs_fiscal_actions where document_id=doc.id and kind=p_kind and status='AUTORIZADO';return to_jsonb(event);end if;
 if doc.status<>'AUTORIZADO' then raise exception 'FISCAL_LOCKED'; end if;
 select case when p_kind='CANCELAMENTO' then 1 else coalesce(max(sequence),0)+1 end into seq from public.olv_rhcs_fiscal_actions where document_id=doc.id and kind=p_kind and status='AUTORIZADO';
 if seq>20 then raise exception 'FISCAL_EVENT_SEQUENCE_EXHAUSTED'; end if;
 select * into event from public.olv_rhcs_fiscal_actions where document_id=doc.id and kind=p_kind and sequence=seq for update;
 if found then
  if event.payload_hash<>p_payload_hash then
   if event.status<>'REJEITADO' then raise exception 'FISCAL_LOCKED';end if;
   update public.olv_rhcs_fiscal_actions set request_id=p_request_id,payload_hash=p_payload_hash,text=p_text,actor=p_actor,status='PREPARADO',signed_xml=null,response_xml=null,last_error=null,version=version+1,updated_at=now() where id=event.id returning * into event;
  end if;return to_jsonb(event);
 end if;
 insert into public.olv_rhcs_fiscal_actions(document_id,kind,sequence,request_id,payload_hash,text,actor) values(doc.id,p_kind,seq,p_request_id,p_payload_hash,p_text,p_actor) returning * into event;
 return to_jsonb(event);
end; $$;
create or replace function public.olv_rhcs_fiscal_action_update(p_id uuid,p_version bigint,p_patch jsonb,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare event public.olv_rhcs_fiscal_actions%rowtype;
begin
 select * into event from public.olv_rhcs_fiscal_actions where id=p_id for update;
 if not found or event.version<>p_version then raise exception 'REVISION_CONFLICT'; end if;
 if event.status='AUTORIZADO' and p_patch->>'status' is distinct from 'AUTORIZADO' then raise exception 'FISCAL_LOCKED';end if;
 if p_patch->>'status'='ENVIANDO' and (event.status<>'ASSINADO' or event.lease_until>now()) then raise exception 'FISCAL_LOCKED';end if;
 update public.olv_rhcs_fiscal_actions set status=coalesce(p_patch->>'status',status),signed_xml=coalesce(p_patch->>'signed_xml',signed_xml),response_xml=coalesce(p_patch->>'response_xml',response_xml),protocol=coalesce(p_patch->>'protocol',protocol),
  last_error=case when p_patch ? 'last_error' then p_patch->'last_error' else last_error end,lease_until=case when p_patch ? 'lease_until' then (p_patch->>'lease_until')::timestamptz else lease_until end,
  version=version+1,updated_at=now() where id=p_id returning * into event;
 if event.status='AUTORIZADO' and event.kind='CANCELAMENTO' then update public.olv_rhcs_fiscal_documents set status='CANCELADO',updated_at=now(),version=version+1 where id=event.document_id and status='AUTORIZADO';end if;
 insert into public.olv_rhcs_fiscal_events(document_id,actor,action,data) values(event.document_id,p_actor,event.kind,jsonb_build_object('event_id',event.id,'sequence',event.sequence,'status',event.status,'protocol',event.protocol));
 return to_jsonb(event);
end; $$;
revoke all on function public.olv_rhcs_fiscal_action_reserve(uuid,text,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.olv_rhcs_fiscal_action_update(uuid,bigint,jsonb,text) from public,anon,authenticated;
grant execute on function public.olv_rhcs_fiscal_action_reserve(uuid,text,uuid,text,text,text) to service_role;
grant execute on function public.olv_rhcs_fiscal_action_update(uuid,bigint,jsonb,text) to service_role;

create or replace function public.olv_rhcs_fiscal_history_sync(p_doc jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare notes jsonb; returns_data jsonb; matched jsonb; old_id text:=replace(p_doc->>'source_id','WINDOWS:',''); label text;
begin
 if p_doc->>'environment'<>'1' or p_doc->>'kind'<>'NFE' or p_doc->'payload'->>'origin'<>'WINDOWS' or p_doc->>'status' not in('AUTORIZADO','CANCELADO') then raise exception 'INVALID_HISTORICAL_DOCUMENT'; end if;
 perform key from public.olv_rhcs_hml_collections where key in('GNFE','SICNOVO_DEVITENS') order by key for update;
 select data into notes from public.olv_rhcs_hml_collections where key='GNFE';
 select n into matched from jsonb_array_elements(notes) n where n->>'id_nfe'=old_id and n->>'chave'=p_doc->>'access_key';
 if matched is null then raise exception 'HISTORY_SOURCE_MISMATCH'; end if;label:=matched->>'numnfe';
 select jsonb_agg(case when n->>'id_nfe'=old_id then n||jsonb_build_object('doc_web_id',p_doc->>'id')||case when p_doc->>'status'='CANCELADO' then jsonb_build_object('situacao','Cancelada') else '{}'::jsonb end else n end) into notes from jsonb_array_elements(notes) n;
 update public.olv_rhcs_hml_collections set data=notes,revision=revision+1,updated_at=now() where key='GNFE';
 if p_doc->>'status'='CANCELADO' then
  select coalesce(jsonb_agg(r),'[]') into returns_data from public.olv_rhcs_hml_collections c cross join jsonb_array_elements(c.data) r where c.key='SICNOVO_DEVITENS' and coalesce(r->>'numnfe_devolucao','')<>label and coalesce(r->>'chave_devolucao','')<>p_doc->>'access_key';
  update public.olv_rhcs_hml_collections set data=returns_data,revision=revision+1,updated_at=now() where key='SICNOVO_DEVITENS';
 end if;
end; $$;
revoke all on function public.olv_rhcs_fiscal_history_sync(jsonb) from public,anon,authenticated;
grant execute on function public.olv_rhcs_fiscal_history_sync(jsonb) to service_role;
create or replace function public.olv_rhcs_fiscal_history_import(p_source_id text,p_access_key text,p_number bigint,p_series integer,p_issued_at timestamptz,p_status text,p_protocol text,p_signed_xml text,p_response_xml text,p_payload jsonb,p_payload_hash text,p_events jsonb,p_actor text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare doc public.olv_rhcs_fiscal_documents%rowtype; original jsonb; expected text; event jsonb;
begin
 if p_source_id!~'^WINDOWS:[0-9]+$' or p_access_key!~'^[0-9]{44}$' or p_status not in('AUTORIZADO','CANCELADO') or p_protocol!~'^[0-9]{10,20}$' or p_payload->>'origin'<>'WINDOWS' or length(p_actor) not between 1 and 320 or length(p_payload_hash)<>64 or length(p_signed_xml)>2000000 or p_signed_xml~*'<!DOCTYPE|<!ENTITY' or jsonb_typeof(p_events)<>'array' or jsonb_array_length(p_events)>21 then raise exception 'INVALID_HISTORICAL_DOCUMENT'; end if;
 select regexp_replace(data->0->>'cnpj','[^0-9]','','g') into expected from public.olv_rhcs_hml_collections where key='DADOSEMPRESA';
 if substring(p_access_key from 7 for 14)<>expected or regexp_replace(p_payload->'issuer'->>'cnpj','[^0-9]','','g')<>expected then raise exception 'INVALID_FISCAL_COMPANY';end if;
 select n into original from public.olv_rhcs_hml_collections c cross join jsonb_array_elements(c.data) n where c.key='GNFE' and n->>'id_nfe'=replace(p_source_id,'WINDOWS:','') and n->>'chave'=p_access_key;
 if original is null or split_part(original->>'numnfe','/',1)::bigint<>p_number or substring(p_access_key from 23 for 3)::integer<>p_series or substring(p_access_key from 26 for 9)::bigint<>p_number then raise exception 'HISTORY_SOURCE_MISMATCH';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_access_key,2));
 select * into doc from public.olv_rhcs_fiscal_documents where kind='NFE' and environment=1 and access_key=p_access_key for update;
 if not found then
  insert into public.olv_rhcs_fiscal_documents(kind,environment,series,number,source_id,payload,payload_hash,actor,status,issued_at,access_key,protocol,signed_xml,response_xml)
   values('NFE',1,p_series,p_number,p_source_id,p_payload,p_payload_hash,p_actor,p_status,p_issued_at,p_access_key,p_protocol,p_signed_xml,p_response_xml) returning * into doc;
  insert into public.olv_rhcs_fiscal_events(document_id,actor,action,data) values(doc.id,p_actor,'VINCULADO_HISTORICO_WINDOWS',jsonb_build_object('key',p_access_key));
 end if;
 for event in select value from jsonb_array_elements(p_events) loop
  if event->>'kind' not in('CCE','CANCELAMENTO') or (event->>'sequence')::integer not between 1 and 20 or event->>'protocol'!~'^[0-9]{10,20}$' or length(event->>'payload_hash')<>64 then raise exception 'INVALID_HISTORICAL_EVENT';end if;
  insert into public.olv_rhcs_fiscal_actions(document_id,kind,sequence,request_id,payload_hash,text,actor,status,signed_xml,response_xml,protocol,created_at)
   values(doc.id,event->>'kind',(event->>'sequence')::integer,gen_random_uuid(),event->>'payload_hash',event->>'text',p_actor,'AUTORIZADO',event->>'signed_xml',event->>'response_xml',event->>'protocol',(event->>'created_at')::timestamptz) on conflict(document_id,kind,sequence) do nothing;
 end loop;
 return to_jsonb(doc);
end; $$;
revoke all on function public.olv_rhcs_fiscal_history_import(text,text,bigint,integer,timestamptz,text,text,text,text,jsonb,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.olv_rhcs_fiscal_history_import(text,text,bigint,integer,timestamptz,text,text,text,text,jsonb,text,jsonb,text) to service_role;

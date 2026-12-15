-- Recovery schema exported from the RHCS module. No business data or credentials.
set search_path=public,extensions;
create schema if not exists olv_private;
grant usage on schema olv_private to service_role;
create table if not exists public.olv_rhcs_backup_jobs (id uuid not null, actor text not null, created_at timestamp with time zone not null default now(), expires_at timestamp with time zone not null default (now() + '24:00:00'::interval), status text not null default 'PREPARADO'::text, header jsonb not null, credential_frame text not null, source_hash text not null, summary jsonb not null default '{}'::jsonb);

create table if not exists public.olv_rhcs_backup_parts (job_id uuid not null, name text not null, data jsonb not null);

create table if not exists public.olv_rhcs_fiscal_actions (id uuid not null default gen_random_uuid(), document_id uuid not null, kind text not null, sequence integer not null, request_id uuid not null, payload_hash text not null, text text not null, actor text not null, status text not null default 'PREPARADO'::text, signed_xml text, response_xml text, protocol text, last_error jsonb, lease_until timestamp with time zone, version bigint not null default 0, created_at timestamp with time zone not null default now(), updated_at timestamp with time zone not null default now());

create table if not exists public.olv_rhcs_fiscal_documents (id uuid not null default gen_random_uuid(), kind text not null, environment smallint not null, series integer not null, number bigint not null, source_id text not null, payload jsonb not null, payload_hash text not null, actor text not null, status text not null default 'PREPARADO'::text, issued_at timestamp with time zone not null default now(), cnf integer not null default ((floor((random() * (99999999)::double precision)) + (1)::double precision))::integer, access_key text, authorized_key text, protocol text, receipt text, signed_xml text, response_xml text, last_error jsonb, lease_until timestamp with time zone, lease_token uuid, version bigint not null default 0, created_at timestamp with time zone not null default now(), updated_at timestamp with time zone not null default now());

create table if not exists public.olv_rhcs_fiscal_events (id uuid not null default gen_random_uuid(), document_id uuid not null, actor text not null, action text not null, data jsonb not null default '{}'::jsonb, created_at timestamp with time zone not null default now());

create table if not exists public.olv_rhcs_fiscal_sequences (kind text not null, environment smallint not null, series integer not null, next_number bigint not null);

create table if not exists public.olv_rhcs_hml_audit (request_id uuid not null, actor text not null, fingerprint text not null, action text not null, changed_keys text[] not null, created_at timestamp with time zone not null default now(), result jsonb not null default '{}'::jsonb);

create table if not exists public.olv_rhcs_hml_collections (key text not null, data jsonb not null, revision bigint not null default 0, source_sha256 text, updated_at timestamp with time zone not null default now());

create table if not exists public.portal_apps (key text not null, title text not null, description text not null default ''::text, icon text not null default '▣'::text, eyebrow text not null default ''::text, href text not null, active boolean not null default true, audience text not null default 'INTERNO'::text, companies jsonb not null default '[]'::jsonb, actions jsonb not null default '[]'::jsonb, sort_order integer not null default 100, created_at timestamp with time zone not null default now(), updated_at timestamp with time zone not null default now(), audience_types jsonb not null default '[]'::jsonb);

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_backup_jobs'::regclass and conname='olv_rhcs_backup_jobs_pkey') then alter table public.olv_rhcs_backup_jobs add constraint olv_rhcs_backup_jobs_pkey PRIMARY KEY (id); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_backup_jobs'::regclass and conname='olv_rhcs_backup_jobs_status_check') then alter table public.olv_rhcs_backup_jobs add constraint olv_rhcs_backup_jobs_status_check CHECK ((status = ANY (ARRAY['PREPARADO'::text, 'GERADO'::text, 'VERIFICADO'::text, 'FALHOU'::text]))); end if; end $constraint$;


do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_backup_parts'::regclass and conname='olv_rhcs_backup_parts_pkey') then alter table public.olv_rhcs_backup_parts add constraint olv_rhcs_backup_parts_pkey PRIMARY KEY (job_id, name); end if; end $constraint$;


do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_actions'::regclass and conname='olv_rhcs_fiscal_actions_document_id_kind_sequence_key') then alter table public.olv_rhcs_fiscal_actions add constraint olv_rhcs_fiscal_actions_document_id_kind_sequence_key UNIQUE (document_id, kind, sequence); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_actions'::regclass and conname='olv_rhcs_fiscal_actions_kind_check') then alter table public.olv_rhcs_fiscal_actions add constraint olv_rhcs_fiscal_actions_kind_check CHECK ((kind = ANY (ARRAY['CCE'::text, 'CANCELAMENTO'::text]))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_actions'::regclass and conname='olv_rhcs_fiscal_actions_pkey') then alter table public.olv_rhcs_fiscal_actions add constraint olv_rhcs_fiscal_actions_pkey PRIMARY KEY (id); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_actions'::regclass and conname='olv_rhcs_fiscal_actions_request_id_key') then alter table public.olv_rhcs_fiscal_actions add constraint olv_rhcs_fiscal_actions_request_id_key UNIQUE (request_id); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_actions'::regclass and conname='olv_rhcs_fiscal_actions_sequence_check') then alter table public.olv_rhcs_fiscal_actions add constraint olv_rhcs_fiscal_actions_sequence_check CHECK (((sequence >= 1) AND (sequence <= 20))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_actions'::regclass and conname='olv_rhcs_fiscal_actions_status_check') then alter table public.olv_rhcs_fiscal_actions add constraint olv_rhcs_fiscal_actions_status_check CHECK ((status = ANY (ARRAY['PREPARADO'::text, 'ASSINADO'::text, 'ENVIANDO'::text, 'AUTORIZADO'::text, 'REJEITADO'::text, 'INCERTO'::text]))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_documents'::regclass and conname='olv_rhcs_fiscal_documents_environment_check') then alter table public.olv_rhcs_fiscal_documents add constraint olv_rhcs_fiscal_documents_environment_check CHECK ((environment = ANY (ARRAY[1, 2]))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_documents'::regclass and conname='olv_rhcs_fiscal_documents_kind_check') then alter table public.olv_rhcs_fiscal_documents add constraint olv_rhcs_fiscal_documents_kind_check CHECK ((kind = ANY (ARRAY['NFE'::text, 'NFSE'::text]))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_documents'::regclass and conname='olv_rhcs_fiscal_documents_kind_environment_series_number_key') then alter table public.olv_rhcs_fiscal_documents add constraint olv_rhcs_fiscal_documents_kind_environment_series_number_key UNIQUE (kind, environment, series, number); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_documents'::regclass and conname='olv_rhcs_fiscal_documents_kind_environment_source_id_key') then alter table public.olv_rhcs_fiscal_documents add constraint olv_rhcs_fiscal_documents_kind_environment_source_id_key UNIQUE (kind, environment, source_id); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_documents'::regclass and conname='olv_rhcs_fiscal_documents_pkey') then alter table public.olv_rhcs_fiscal_documents add constraint olv_rhcs_fiscal_documents_pkey PRIMARY KEY (id); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_documents'::regclass and conname='olv_rhcs_fiscal_documents_status_check') then alter table public.olv_rhcs_fiscal_documents add constraint olv_rhcs_fiscal_documents_status_check CHECK ((status = ANY (ARRAY['PREPARADO'::text, 'ASSINADO'::text, 'ENVIANDO'::text, 'PROCESSANDO'::text, 'AUTORIZADO'::text, 'REJEITADO'::text, 'INCERTO'::text, 'CANCELADO'::text]))); end if; end $constraint$;


do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_events'::regclass and conname='olv_rhcs_fiscal_events_pkey') then alter table public.olv_rhcs_fiscal_events add constraint olv_rhcs_fiscal_events_pkey PRIMARY KEY (id); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_sequences'::regclass and conname='olv_rhcs_fiscal_sequences_environment_check') then alter table public.olv_rhcs_fiscal_sequences add constraint olv_rhcs_fiscal_sequences_environment_check CHECK ((environment = ANY (ARRAY[1, 2]))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_sequences'::regclass and conname='olv_rhcs_fiscal_sequences_kind_check') then alter table public.olv_rhcs_fiscal_sequences add constraint olv_rhcs_fiscal_sequences_kind_check CHECK ((kind = ANY (ARRAY['NFE'::text, 'NFSE'::text]))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_sequences'::regclass and conname='olv_rhcs_fiscal_sequences_next_number_check') then alter table public.olv_rhcs_fiscal_sequences add constraint olv_rhcs_fiscal_sequences_next_number_check CHECK ((next_number > 0)); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_sequences'::regclass and conname='olv_rhcs_fiscal_sequences_pkey') then alter table public.olv_rhcs_fiscal_sequences add constraint olv_rhcs_fiscal_sequences_pkey PRIMARY KEY (kind, environment, series); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_sequences'::regclass and conname='olv_rhcs_fiscal_sequences_series_check') then alter table public.olv_rhcs_fiscal_sequences add constraint olv_rhcs_fiscal_sequences_series_check CHECK (((series >= 0) AND (series <= 49999))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_hml_audit'::regclass and conname='olv_rhcs_hml_audit_pkey') then alter table public.olv_rhcs_hml_audit add constraint olv_rhcs_hml_audit_pkey PRIMARY KEY (request_id); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_hml_collections'::regclass and conname='olv_rhcs_hml_collections_key_check') then alter table public.olv_rhcs_hml_collections add constraint olv_rhcs_hml_collections_key_check CHECK ((key ~ '^[A-Za-z0-9_.:-]{1,100}$'::text)); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_hml_collections'::regclass and conname='olv_rhcs_hml_collections_pkey') then alter table public.olv_rhcs_hml_collections add constraint olv_rhcs_hml_collections_pkey PRIMARY KEY (key); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_hml_collections'::regclass and conname='olv_rhcs_hml_collections_revision_check') then alter table public.olv_rhcs_hml_collections add constraint olv_rhcs_hml_collections_revision_check CHECK ((revision >= 0)); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.portal_apps'::regclass and conname='portal_apps_audience_check') then alter table public.portal_apps add constraint portal_apps_audience_check CHECK ((audience = ANY (ARRAY['INTERNO'::text, 'CLIENTE'::text, 'BOTH'::text]))); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.portal_apps'::regclass and conname='portal_apps_pkey') then alter table public.portal_apps add constraint portal_apps_pkey PRIMARY KEY (key); end if; end $constraint$;

do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_backup_parts'::regclass and conname='olv_rhcs_backup_parts_job_id_fkey') then alter table public.olv_rhcs_backup_parts add constraint olv_rhcs_backup_parts_job_id_fkey FOREIGN KEY (job_id) REFERENCES olv_rhcs_backup_jobs(id) ON DELETE CASCADE; end if; end $constraint$;
do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_actions'::regclass and conname='olv_rhcs_fiscal_actions_document_id_fkey') then alter table public.olv_rhcs_fiscal_actions add constraint olv_rhcs_fiscal_actions_document_id_fkey FOREIGN KEY (document_id) REFERENCES olv_rhcs_fiscal_documents(id); end if; end $constraint$;
do $constraint$ begin if not exists(select 1 from pg_constraint where conrelid='public.olv_rhcs_fiscal_events'::regclass and conname='olv_rhcs_fiscal_events_document_id_fkey') then alter table public.olv_rhcs_fiscal_events add constraint olv_rhcs_fiscal_events_document_id_fkey FOREIGN KEY (document_id) REFERENCES olv_rhcs_fiscal_documents(id); end if; end $constraint$;

CREATE OR REPLACE FUNCTION olv_private.restore_nfse_transport(p_value jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare identifier uuid;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
 if p_value is null or p_value='null'::jsonb then return; end if;
 if p_value->>'url' is distinct from 'https://olv-fiscal-rhcs-nfse.netlify.app/nfse-transport' or length(coalesce(p_value->>'secret',''))<32 then raise exception 'INVALID_TRANSPORT'; end if;
 select id into identifier from vault.secrets where name='olv_rhcs_nfse_transport';
 if found then perform vault.update_secret(identifier,p_value::text,'olv_rhcs_nfse_transport','Conector RHCS restaurado de backup');
 else perform vault.create_secret(p_value::text,'olv_rhcs_nfse_transport','Conector RHCS restaurado de backup'); end if;
end; $function$;
revoke all on function olv_private.restore_nfse_transport(jsonb) from public,anon,authenticated;
grant execute on function olv_private.restore_nfse_transport(jsonb) to service_role;

CREATE OR REPLACE FUNCTION olv_private.restore_rhcs_database(p_tables jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t text; expected bigint; actual bigint;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
 lock table public.olv_rhcs_hml_collections,public.olv_rhcs_fiscal_sequences,public.olv_rhcs_fiscal_documents,public.olv_rhcs_fiscal_actions,public.olv_rhcs_fiscal_events,public.olv_rhcs_hml_audit in access exclusive mode;
 if exists(select 1 from public.olv_rhcs_hml_collections) or exists(select 1 from public.olv_rhcs_fiscal_documents) or exists(select 1 from public.olv_rhcs_fiscal_sequences) or exists(select 1 from public.olv_rhcs_fiscal_actions) or exists(select 1 from public.olv_rhcs_fiscal_events) or exists(select 1 from public.olv_rhcs_hml_audit) then raise exception 'RESTORE_TARGET_NOT_EMPTY'; end if;
 if jsonb_array_length(p_tables->'collections')<>23 or (select regexp_replace(r->'data'->0->>'cnpj','[^0-9]','','g') from jsonb_array_elements(p_tables->'collections') r where r->>'key'='DADOSEMPRESA') is distinct from '18979018000142' then raise exception 'BACKUP_COMPANY'; end if;
 foreach t in array array['collections','fiscal_sequences','fiscal_documents','fiscal_actions','fiscal_events','audit','catalog'] loop
  if jsonb_typeof(p_tables->t) is distinct from 'array' then raise exception 'BACKUP_MISSING_TABLE'; end if;
 end loop;
 alter table public.olv_rhcs_fiscal_documents disable trigger olv_rhcs_fiscal_ledger;
 insert into public.olv_rhcs_hml_collections select * from jsonb_populate_recordset(null::public.olv_rhcs_hml_collections,p_tables->'collections');
 insert into public.olv_rhcs_fiscal_sequences select * from jsonb_populate_recordset(null::public.olv_rhcs_fiscal_sequences,p_tables->'fiscal_sequences');
 insert into public.olv_rhcs_fiscal_documents select * from jsonb_populate_recordset(null::public.olv_rhcs_fiscal_documents,p_tables->'fiscal_documents');
 insert into public.olv_rhcs_fiscal_actions select * from jsonb_populate_recordset(null::public.olv_rhcs_fiscal_actions,p_tables->'fiscal_actions');
 insert into public.olv_rhcs_fiscal_events select * from jsonb_populate_recordset(null::public.olv_rhcs_fiscal_events,p_tables->'fiscal_events');
 insert into public.olv_rhcs_hml_audit select * from jsonb_populate_recordset(null::public.olv_rhcs_hml_audit,p_tables->'audit');
 alter table public.olv_rhcs_fiscal_documents enable trigger olv_rhcs_fiscal_ledger;
 -- Only the RHCS application registration is recoverable; other apps stay intact.
 if exists(select 1 from jsonb_array_elements(p_tables->'catalog') r where r->>'key'<>'olv-fiscal') then raise exception 'BACKUP_CATALOG'; end if;
 insert into public.portal_apps select * from jsonb_populate_recordset(null::public.portal_apps,p_tables->'catalog') on conflict(key) do nothing;
 return jsonb_build_object('ok',true,'collections',(select count(*) from public.olv_rhcs_hml_collections),'documents',(select count(*) from public.olv_rhcs_fiscal_documents));
end; $function$;
revoke all on function olv_private.restore_rhcs_database(jsonb) from public,anon,authenticated;
grant execute on function olv_private.restore_rhcs_database(jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_backup_capture(p_id uuid, p_actor text, p_header jsonb, p_credential_frame text, p_source_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET statement_timeout TO '45s'
AS $function$
declare result jsonb;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
 perform pg_advisory_xact_lock(hashtextextended('olv-rhcs-backup',0));
 if (select regexp_replace(data->0->>'cnpj','[^0-9]','','g') from public.olv_rhcs_hml_collections where key='DADOSEMPRESA') is distinct from '18979018000142' then raise exception 'BACKUP_COMPANY'; end if;
 if p_header->>'id' is distinct from p_id::text or p_header->>'format'<>'OLV-RHCS-FULL' or length(p_credential_frame)<50 or p_source_hash !~ '^[0-9a-f]{64}$' then raise exception 'BACKUP_INVALID'; end if;
 if exists(select 1 from public.olv_rhcs_fiscal_documents where status in ('ENVIANDO','PROCESSANDO')) or exists(select 1 from public.olv_rhcs_fiscal_actions where status='ENVIANDO') then raise exception 'BACKUP_FISCAL_BUSY'; end if;
 delete from public.olv_rhcs_backup_jobs where expires_at<now();
 delete from public.olv_rhcs_backup_parts where job_id in (select id from public.olv_rhcs_backup_jobs where status in ('GERADO','VERIFICADO','FALHOU'));
 if exists(select 1 from public.olv_rhcs_backup_jobs where status='PREPARADO' and created_at>now()-interval '30 minutes') then raise exception 'BACKUP_BUSY'; end if;
 delete from public.olv_rhcs_backup_parts where job_id in(select id from public.olv_rhcs_backup_jobs where created_at<=now()-interval '30 minutes');
 insert into public.olv_rhcs_backup_jobs(id,actor,header,credential_frame,source_hash) values(p_id,p_actor,p_header,p_credential_frame,p_source_hash);
 -- All seven source queries below share this INSERT's MVCC snapshot.
 insert into public.olv_rhcs_backup_parts(job_id,name,data)
 select p_id,'collections',coalesce(jsonb_agg(to_jsonb(t)-'data' order by t.key),'[]') from public.olv_rhcs_hml_collections t
 union all select p_id,'collection.'||t.key,t.data from public.olv_rhcs_hml_collections t
 union all select p_id,'fiscal_sequences',coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.olv_rhcs_fiscal_sequences t
 union all select p_id,'fiscal_documents',coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.olv_rhcs_fiscal_documents t
 union all select p_id,'fiscal_actions',coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.olv_rhcs_fiscal_actions t
 union all select p_id,'fiscal_events',coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.olv_rhcs_fiscal_events t
 union all select p_id,'audit',coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.olv_rhcs_hml_audit t
 union all select p_id,'catalog',coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.portal_apps t where t.key='olv-fiscal'
 union all select p_id,'inventory',coalesce(jsonb_agg(jsonb_build_object('name',t.name,'bytes',(t.metadata->>'size')::bigint,'mime',t.metadata->>'mimetype','etag',t.metadata->>'eTag','updated_at',t.updated_at) order by t.name),'[]') from storage.objects t where bucket_id='olv-rhcs-hml';
 select jsonb_build_object('company','RHCS','cnpj','18979018000142','schemaVersion',1,'id',p_id,'createdAt',now(),'sourceHash',p_source_hash,'parts',(select jsonb_object_agg(name,jsonb_array_length(data)) from public.olv_rhcs_backup_parts where job_id=p_id and name not like 'collection.%'),'storageBytes',(select coalesce(sum((i->>'bytes')::bigint),0) from public.olv_rhcs_backup_parts p cross join lateral jsonb_array_elements(p.data) i where job_id=p_id and name='inventory')) into result;
 insert into public.olv_rhcs_backup_parts values(p_id,'manifest',result);
 update public.olv_rhcs_backup_jobs set summary=result where id=p_id;
 return result;
end; $function$;
revoke all on function olv_rhcs_backup_capture(uuid,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function olv_rhcs_backup_capture(uuid,text,jsonb,text,text) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_backup_restore_credentials(p_value jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
 if (select regexp_replace(data->0->>'cnpj','[^0-9]','','g') from public.olv_rhcs_hml_collections where key='DADOSEMPRESA') is distinct from '18979018000142' then raise exception 'BACKUP_COMPANY'; end if;
 if p_value->'certificate' is not null and p_value->'certificate'<>'null'::jsonb then perform public.olv_rhcs_hml_cert_set(p_value->'certificate'); end if;
 perform olv_private.restore_nfse_transport(p_value->'transport');
 return jsonb_build_object('ok',true);
end; $function$;
revoke all on function olv_rhcs_backup_restore_credentials(jsonb) from public,anon,authenticated;
grant execute on function olv_rhcs_backup_restore_credentials(jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_backup_restore_database(p_tables jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
 SET statement_timeout TO '60s'
AS $function$ select olv_private.restore_rhcs_database(p_tables); $function$;
revoke all on function olv_rhcs_backup_restore_database(jsonb) from public,anon,authenticated;
grant execute on function olv_rhcs_backup_restore_database(jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_action_reserve(p_document_id uuid, p_kind text, p_request_id uuid, p_payload_hash text, p_text text, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end; $function$;
revoke all on function olv_rhcs_fiscal_action_reserve(uuid,text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_action_reserve(uuid,text,uuid,text,text,text) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_action_update(p_id uuid, p_version bigint, p_patch jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end; $function$;
revoke all on function olv_rhcs_fiscal_action_update(uuid,bigint,jsonb,text) from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_action_update(uuid,bigint,jsonb,text) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_history_import(p_source_id text, p_access_key text, p_number bigint, p_series integer, p_issued_at timestamp with time zone, p_status text, p_protocol text, p_signed_xml text, p_response_xml text, p_payload jsonb, p_payload_hash text, p_events jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end; $function$;
revoke all on function olv_rhcs_fiscal_history_import(text,text,bigint,integer,timestamp with time zone,text,text,text,text,jsonb,text,jsonb,text) from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_history_import(text,text,bigint,integer,timestamp with time zone,text,text,text,text,jsonb,text,jsonb,text) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_history_sync(p_doc jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end; $function$;
revoke all on function olv_rhcs_fiscal_history_sync(jsonb) from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_history_sync(jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_ledger()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 p jsonb:=new.payload->'payload'; dest jsonb; carrier jsonb; r jsonb; item jsonb;
 notes jsonb; products jsonb; returns_data jsonb; drafts jsonb; draft_key text;
 label text; origin_number text; source_number bigint; product_number bigint; return_number bigint; total numeric;
begin
 if new.environment<>1 or new.status not in('AUTORIZADO','CANCELADO') then return new; end if;
 if tg_op='UPDATE' and old.status=new.status then return new; end if;
 if new.payload->>'origin'='WINDOWS' then perform public.olv_rhcs_fiscal_history_sync(to_jsonb(new));return new;end if;
 draft_key:=case when new.kind='NFE' then 'webDrafts' else 'serviceDrafts' end;
 perform key from public.olv_rhcs_hml_collections where key=any(array['GNFE','PRODUTOSNFE','SICNOVO_DEVITENS',draft_key]) order by key for update;
 select data into drafts from public.olv_rhcs_hml_collections where key=draft_key;
 if not exists(select 1 from jsonb_array_elements(drafts) d where d->>'id'=new.source_id) then raise exception 'FISCAL_SOURCE_MISSING'; end if;
 if new.kind='NFE' then
  source_number:=new.source_id::bigint; label:=new.number||'/'||lpad(new.series::text,3,'0');
  select data into notes from public.olv_rhcs_hml_collections where key='GNFE';
  select data into products from public.olv_rhcs_hml_collections where key='PRODUTOSNFE';
  select data into returns_data from public.olv_rhcs_hml_collections where key='SICNOVO_DEVITENS';
  if new.status='AUTORIZADO' and not exists(select 1 from jsonb_array_elements(notes) n where n->>'doc_web_id'=new.id::text) then
   if exists(select 1 from jsonb_array_elements(notes) n where n->>'numnfe'=label or n->>'id_nfe'=new.source_id) then raise exception 'FISCAL_LEDGER_COLLISION'; end if;
   dest:=p->'dest';carrier:=coalesce(p->'transp','{}');
   select sum(round((i->>'quantidade')::numeric*(i->>'vlr_unit')::numeric,2)) into total from jsonb_array_elements(p->'itens') i;
   r:=jsonb_build_object('id_nfe',source_number,'numnfe',label,'serie',lpad(new.series::text,3,'0'),'doc_web_id',new.id,
    'nomecli',dest->>'nome','cnpj',dest->>'cnpj','dtaemi',new.issued_at,'dtasaida',new.issued_at,'chave',new.access_key,'protocolo',new.protocol,
    'situacao','Autorizado o uso da NF-e','naturezaop',p->>'natureza','cfop',p->>'cfop','valortot',total,
    'obs',p->>'infcpl','finalidade',coalesce(p->'fiscal'->>'finalidade','1'),
    'c0',dest->>'nome','c1',dest->>'endereco','c3',dest->>'bairro','c4',dest->>'cidade','c5',dest->>'uf','c6',dest->>'cep','c7',dest->>'cnpj','c8',dest->>'ie',
    'codmun',dest->>'codmun','trnome',carrier->>'nome','tr0',carrier->>'endereco','tr1',carrier->>'cidade','tr4',carrier->>'modfrete');
   notes:=notes||jsonb_build_array(r);
   select coalesce(max((i->>'id_prodnfe')::bigint),0) into product_number from jsonb_array_elements(products) i;
   select coalesce(max((i->>'id')::bigint),0) into return_number from jsonb_array_elements(returns_data) i;
   for item in select value from jsonb_array_elements(p->'itens') loop
    product_number:=product_number+1;
    products:=products||jsonb_build_array(jsonb_build_object('id_prodnfe',product_number,'numnfe',label,'serie',lpad(new.series::text,3,'0'),
     'doc_web_id',new.id,'p0',item->>'codigo','p1',item->>'descricao','p4',item->>'unidade','p5',(item->>'quantidade')::numeric,
     'p6',(item->>'vlr_unit')::numeric,'p7',round((item->>'quantidade')::numeric*(item->>'vlr_unit')::numeric,2),'cfop',p->>'cfop','ncm',item->>'ncm'));
    if p->>'type'<>'VENDA' and item->>'id_origem' is not null then
     select i->>'numnfe' into origin_number from public.olv_rhcs_hml_collections c cross join jsonb_array_elements(c.data) i where c.key='PRODUTOSNFEENTRADA' and i->>'id_prodnfe'=item->>'id_origem';
     if origin_number is null then raise exception 'FISCAL_ORIGIN_MISSING'; end if;
     return_number:=return_number+1;
     returns_data:=returns_data||jsonb_build_array(jsonb_build_object('id',return_number,'doc_web_id',new.id,
      'id_prodnfe',(item->>'id_origem')::bigint,'numnfe_entrada',origin_number,'numnfe_devolucao',label,'chave_devolucao',new.access_key,
      'qtde',(item->>'quantidade')::numeric,'data',now(),'usuario',new.actor));
    end if;
   end loop;
  elsif new.status='CANCELADO' then
   select coalesce(jsonb_agg(case when n->>'doc_web_id'=new.id::text then n||jsonb_build_object('situacao','Cancelada') else n end),'[]') into notes from jsonb_array_elements(notes) n;
   select coalesce(jsonb_agg(return_entry),'[]') into returns_data from jsonb_array_elements(returns_data) return_entry where return_entry->>'doc_web_id' is distinct from new.id::text;
  end if;
  update public.olv_rhcs_hml_collections set data=notes,revision=revision+1,updated_at=now() where key='GNFE';
  update public.olv_rhcs_hml_collections set data=products,revision=revision+1,updated_at=now() where key='PRODUTOSNFE';
  update public.olv_rhcs_hml_collections set data=returns_data,revision=revision+1,updated_at=now() where key='SICNOVO_DEVITENS';
 end if;
 select jsonb_agg(case when d->>'id'=new.source_id then d||jsonb_build_object('status',new.status,'fiscalDocumentId',new.id,'authorizedAt',now()) else d end)
 into drafts from jsonb_array_elements(drafts) d;
 update public.olv_rhcs_hml_collections set data=drafts,revision=revision+1,updated_at=now() where key=draft_key;
 return new;
end; $function$;
revoke all on function olv_rhcs_fiscal_ledger() from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_ledger() to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_reserve(p_kind text, p_environment smallint, p_series integer, p_source_id text, p_payload jsonb, p_payload_hash text, p_actor text, p_start bigint DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end; $function$;
revoke all on function olv_rhcs_fiscal_reserve(text,smallint,integer,text,jsonb,text,text,bigint) from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_reserve(text,smallint,integer,text,jsonb,text,text,bigint) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_send_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare current_source jsonb; field text;
begin
 if old.status='CANCELADO' and new.status<>'CANCELADO' then raise exception 'FISCAL_LOCKED'; end if;
 if new.environment=1 and new.status='ENVIANDO' and old.status<>'ENVIANDO' then
  select d into current_source from public.olv_rhcs_hml_collections c cross join jsonb_array_elements(c.data) d where c.key=case when new.kind='NFE' then 'webDrafts' else 'serviceDrafts' end and d->>'id'=new.source_id for update of c;
  if current_source is null then raise exception 'FISCAL_SOURCE_MISSING'; end if;
  foreach field in array case when new.kind='NFE' then array['itens','dest','cfop','natureza','type','infcpl','referencias','volumes','transp'] else array['documento','destinatario','valor','descricao','codigoServico','competencia','percentualSimples','regimeApuracao','retencaoISS','aliquotaISS','municipioPrestacao','nbs'] end loop
   if current_source->field is distinct from new.payload->'payload'->field then raise exception 'FISCAL_SOURCE_CHANGED'; end if;
  end loop;
 end if;
 return new;
end; $function$;
revoke all on function olv_rhcs_fiscal_send_guard() from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_send_guard() to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_source_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare previous jsonb; candidate jsonb; protected text[]:=array['status','fiscalDocumentId','authorizedAt'];
begin
 if new.key not in('webDrafts','serviceDrafts') then return new; end if;
 for previous in select d from jsonb_array_elements(old.data) d where exists(select 1 from public.olv_rhcs_fiscal_documents f
  where f.environment=1 and f.kind=case when new.key='webDrafts' then 'NFE' else 'NFSE' end and f.source_id=d->>'id'
  and f.status in('ENVIANDO','PROCESSANDO','INCERTO','AUTORIZADO','CANCELADO')) loop
  select d into candidate from jsonb_array_elements(new.data) d where d->>'id'=previous->>'id';
  if candidate is null or candidate-protected is distinct from previous-protected then raise exception 'FISCAL_LOCKED'; end if;
  if candidate->>'status' is distinct from previous->>'status' and not exists(select 1 from public.olv_rhcs_fiscal_documents f where f.environment=1
    and f.source_id=previous->>'id' and f.kind=case when new.key='webDrafts' then 'NFE' else 'NFSE' end and f.status=candidate->>'status') then raise exception 'FISCAL_LOCKED'; end if;
 end loop;
 return new;
end; $function$;
revoke all on function olv_rhcs_fiscal_source_guard() from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_source_guard() to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_fiscal_update(p_id uuid, p_version bigint, p_patch jsonb, p_actor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end; $function$;
revoke all on function olv_rhcs_fiscal_update(uuid,bigint,jsonb,text) from public,anon,authenticated;
grant execute on function olv_rhcs_fiscal_update(uuid,bigint,jsonb,text) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_hml_cert_get(p_metadata_only boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare value jsonb;
begin
  if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','') <> 'service_role' then
    raise exception 'FORBIDDEN';
  end if;
  select decrypted_secret::jsonb into value from vault.decrypted_secrets where name='olv_rhcs_hml_a1';
  if p_metadata_only then return value->'metadata'; end if;
  return value;
end; $function$;
revoke all on function olv_rhcs_hml_cert_get(boolean) from public,anon,authenticated;
grant execute on function olv_rhcs_hml_cert_get(boolean) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_hml_cert_set(p_value jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare identifier uuid; expected text;
begin
  if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','') <> 'service_role' then
    raise exception 'FORBIDDEN';
  end if;
  select regexp_replace(data->0->>'cnpj','[^0-9]','','g') into expected
    from public.olv_rhcs_hml_collections where key='DADOSEMPRESA';
  if p_value->'metadata'->>'cnpj' is distinct from expected or expected is null or length(expected)<>14
    or coalesce(p_value->>'privateKeyPem','') not like '-----BEGIN%PRIVATE KEY-----%'
    or coalesce(p_value->>'certPem','') not like '-----BEGIN CERTIFICATE-----%' then
    raise exception 'INVALID_CERTIFICATE';
  end if;
  select id into identifier from vault.secrets where name='olv_rhcs_hml_a1';
  if found then
    perform vault.update_secret(identifier,p_value::text,'olv_rhcs_hml_a1','A1 RH Comércio: homologação OLV Web');
  else
    perform vault.create_secret(p_value::text,'olv_rhcs_hml_a1','A1 RH Comércio: homologação OLV Web');
  end if;
  return p_value->'metadata';
end; $function$;
revoke all on function olv_rhcs_hml_cert_set(jsonb) from public,anon,authenticated;
grant execute on function olv_rhcs_hml_cert_set(jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_hml_commit(p_changes jsonb, p_actor text, p_request_id uuid, p_fingerprint text, p_action text, p_result jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
 SET statement_timeout TO '45s'
AS $function$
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
$function$;
revoke all on function olv_rhcs_hml_commit(jsonb,text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function olv_rhcs_hml_commit(jsonb,text,uuid,text,text,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_hml_commit(p_changes jsonb, p_actor text, p_request_id uuid, p_fingerprint text, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  item jsonb;
  current_revision bigint;
  previous public.olv_rhcs_hml_audit%rowtype;
  changed text[] := '{}';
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
    return jsonb_build_object('ok', true, 'replayed', true);
  end if;
  for item in select value from jsonb_array_elements(p_changes) order by value->>'key' loop
    if item->>'key' = any(changed) then raise exception 'DUPLICATE_KEY'; end if;
    select revision into current_revision from public.olv_rhcs_hml_collections
      where key = item->>'key' for update;
    if not found or current_revision <> (item->>'revision')::bigint then
      raise exception 'REVISION_CONFLICT';
    end if;
    update public.olv_rhcs_hml_collections set data = item->'data', revision = revision + 1, updated_at = now()
      where key = item->>'key';
    changed := array_append(changed,item->>'key');
  end loop;
  insert into public.olv_rhcs_hml_audit(request_id,actor,fingerprint,action,changed_keys)
    values(p_request_id,p_actor,p_fingerprint,p_action,changed);
  return jsonb_build_object('ok',true,'replayed',false);
end;
$function$;
revoke all on function olv_rhcs_hml_commit(jsonb,text,uuid,text,text) from public,anon,authenticated;
grant execute on function olv_rhcs_hml_commit(jsonb,text,uuid,text,text) to service_role;

CREATE OR REPLACE FUNCTION public.olv_rhcs_nfse_transport_get(p_metadata_only boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare config jsonb; begin if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if; select decrypted_secret::jsonb into config from vault.decrypted_secrets where name='olv_rhcs_nfse_transport' limit 1; if p_metadata_only then return jsonb_build_object('configured',coalesce(config->>'url','')<>'' and coalesce(config->>'secret','')<>''); end if; return config; end; $function$;
revoke all on function olv_rhcs_nfse_transport_get(boolean) from public,anon,authenticated;
grant execute on function olv_rhcs_nfse_transport_get(boolean) to service_role;

CREATE TRIGGER olv_rhcs_fiscal_ledger AFTER INSERT OR UPDATE OF status ON public.olv_rhcs_fiscal_documents FOR EACH ROW EXECUTE FUNCTION olv_rhcs_fiscal_ledger();

CREATE TRIGGER olv_rhcs_fiscal_send_guard BEFORE UPDATE OF status ON public.olv_rhcs_fiscal_documents FOR EACH ROW EXECUTE FUNCTION olv_rhcs_fiscal_send_guard();

CREATE TRIGGER olv_rhcs_fiscal_source_guard BEFORE UPDATE OF data ON public.olv_rhcs_hml_collections FOR EACH ROW EXECUTE FUNCTION olv_rhcs_fiscal_source_guard();

alter table public.olv_rhcs_backup_jobs enable row level security;
revoke all on public.olv_rhcs_backup_jobs from public,anon,authenticated;
grant all on public.olv_rhcs_backup_jobs to service_role;

alter table public.olv_rhcs_backup_parts enable row level security;
revoke all on public.olv_rhcs_backup_parts from public,anon,authenticated;
grant all on public.olv_rhcs_backup_parts to service_role;

alter table public.olv_rhcs_fiscal_actions enable row level security;
revoke all on public.olv_rhcs_fiscal_actions from public,anon,authenticated;
grant all on public.olv_rhcs_fiscal_actions to service_role;

alter table public.olv_rhcs_fiscal_documents enable row level security;
revoke all on public.olv_rhcs_fiscal_documents from public,anon,authenticated;
grant all on public.olv_rhcs_fiscal_documents to service_role;

alter table public.olv_rhcs_fiscal_events enable row level security;
revoke all on public.olv_rhcs_fiscal_events from public,anon,authenticated;
grant all on public.olv_rhcs_fiscal_events to service_role;

alter table public.olv_rhcs_fiscal_sequences enable row level security;
revoke all on public.olv_rhcs_fiscal_sequences from public,anon,authenticated;
grant all on public.olv_rhcs_fiscal_sequences to service_role;

alter table public.olv_rhcs_hml_audit enable row level security;
revoke all on public.olv_rhcs_hml_audit from public,anon,authenticated;
grant all on public.olv_rhcs_hml_audit to service_role;

alter table public.olv_rhcs_hml_collections enable row level security;
revoke all on public.olv_rhcs_hml_collections from public,anon,authenticated;
grant all on public.olv_rhcs_hml_collections to service_role;

-- Serialize a production NF-e reservation and draft deletion on the same collection row.
-- This does not change existing drafts, reservations or fiscal sequences.
create or replace function public.olv_rhcs_draft_reservation_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
declare drafts jsonb;
begin
  if tg_table_name='olv_rhcs_fiscal_documents' then
    select data into drafts from public.olv_rhcs_hml_collections where key='webDrafts' for update;
    if not exists(select 1 from jsonb_array_elements(drafts) d
                  where d->>'id'=new.source_id and d->>'status'='RASCUNHO') then
      raise exception 'FISCAL_SOURCE_MISSING';
    end if;
  elsif exists(
    select 1 from jsonb_array_elements(old.data) d
    join public.olv_rhcs_fiscal_documents f on f.kind='NFE' and f.environment=1 and f.source_id=d->>'id'
    where d->>'status'='RASCUNHO' and not exists (
      select 1 from jsonb_array_elements(new.data) n
      where n->>'id'=d->>'id' and n->>'status' in ('RASCUNHO','AUTORIZADO','CANCELADO')
    )
  ) then
    raise exception 'FISCAL_DRAFT_RESERVED';
  end if;
  return new;
end; $$;
revoke all on function public.olv_rhcs_draft_reservation_guard() from public,anon,authenticated;
grant execute on function public.olv_rhcs_draft_reservation_guard() to service_role;
create or replace trigger olv_rhcs_check_draft_before_reserve
before insert on public.olv_rhcs_fiscal_documents for each row
when (new.kind='NFE' and new.environment=1 and new.status='PREPARADO')
execute function public.olv_rhcs_draft_reservation_guard();
create or replace trigger olv_rhcs_check_reservation_before_delete
before update of data on public.olv_rhcs_hml_collections for each row
when (new.key='webDrafts')
execute function public.olv_rhcs_draft_reservation_guard();

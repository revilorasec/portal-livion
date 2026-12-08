-- RHCS module recovery/export only. No portal identities or service-role keys.
create table if not exists public.olv_rhcs_backup_jobs (
 id uuid primary key, actor text not null, created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',
 status text not null default 'PREPARADO' check(status in ('PREPARADO','GERADO','VERIFICADO','FALHOU')),
 header jsonb not null, credential_frame text not null, source_hash text not null,
 summary jsonb not null default '{}'::jsonb
);
create table if not exists public.olv_rhcs_backup_parts (
 job_id uuid not null references public.olv_rhcs_backup_jobs(id) on delete cascade,
 name text not null, data jsonb not null, primary key(job_id,name)
);
alter table public.olv_rhcs_backup_jobs enable row level security;
alter table public.olv_rhcs_backup_parts enable row level security;
revoke all on public.olv_rhcs_backup_jobs,public.olv_rhcs_backup_parts from public,anon,authenticated;
grant all on public.olv_rhcs_backup_jobs,public.olv_rhcs_backup_parts to service_role;

create or replace function public.olv_rhcs_backup_capture(p_id uuid,p_actor text,p_header jsonb,p_credential_frame text,p_source_hash text)
returns jsonb language plpgsql security invoker set search_path='' set statement_timeout='45s' as $$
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
end; $$;
revoke all on function public.olv_rhcs_backup_capture(uuid,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.olv_rhcs_backup_capture(uuid,text,jsonb,text,text) to service_role;

-- Recovery of the transport secret is deliberately service-only and scoped to RHCS.
create schema if not exists olv_private;
create or replace function olv_private.restore_nfse_transport(p_value jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare identifier uuid;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
 if p_value is null or p_value='null'::jsonb then return; end if;
 if p_value->>'url' is distinct from 'https://olv-fiscal-rhcs-nfse.netlify.app/nfse-transport' or length(coalesce(p_value->>'secret',''))<32 then raise exception 'INVALID_TRANSPORT'; end if;
 select id into identifier from vault.secrets where name='olv_rhcs_nfse_transport';
 if found then perform vault.update_secret(identifier,p_value::text,'olv_rhcs_nfse_transport','Conector RHCS restaurado de backup');
 else perform vault.create_secret(p_value::text,'olv_rhcs_nfse_transport','Conector RHCS restaurado de backup'); end if;
end; $$;
revoke all on function olv_private.restore_nfse_transport(jsonb) from public,anon,authenticated;
grant usage on schema olv_private to service_role;
grant execute on function olv_private.restore_nfse_transport(jsonb) to service_role;

create or replace function public.olv_rhcs_backup_restore_credentials(p_value jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
 if (select regexp_replace(data->0->>'cnpj','[^0-9]','','g') from public.olv_rhcs_hml_collections where key='DADOSEMPRESA') is distinct from '18979018000142' then raise exception 'BACKUP_COMPANY'; end if;
 if p_value->'certificate' is not null and p_value->'certificate'<>'null'::jsonb then perform public.olv_rhcs_hml_cert_set(p_value->'certificate'); end if;
 perform olv_private.restore_nfse_transport(p_value->'transport');
 return jsonb_build_object('ok',true);
end; $$;
revoke all on function public.olv_rhcs_backup_restore_credentials(jsonb) from public,anon,authenticated;
grant execute on function public.olv_rhcs_backup_restore_credentials(jsonb) to service_role;

-- One transaction, fresh installation only. The ledger trigger must not replay
-- historical business effects while restoring their already-captured result.
create or replace function olv_private.restore_rhcs_database(p_tables jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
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
end; $$;
revoke all on function olv_private.restore_rhcs_database(jsonb) from public,anon,authenticated;
grant execute on function olv_private.restore_rhcs_database(jsonb) to service_role;
create or replace function public.olv_rhcs_backup_restore_database(p_tables jsonb)
returns jsonb language sql security invoker set search_path='' set statement_timeout='60s' as $$ select olv_private.restore_rhcs_database(p_tables); $$;
revoke all on function public.olv_rhcs_backup_restore_database(jsonb) from public,anon,authenticated;
grant execute on function public.olv_rhcs_backup_restore_database(jsonb) to service_role;

-- Finalize production documents and stock in the same transaction as authorization.
-- Homologation never changes the Windows history or the production stock ledger.
create or replace function public.olv_rhcs_fiscal_ledger() returns trigger
language plpgsql security invoker set search_path='' as $$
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
end; $$;
revoke all on function public.olv_rhcs_fiscal_ledger() from public,anon,authenticated;
grant execute on function public.olv_rhcs_fiscal_ledger() to service_role;
drop trigger if exists olv_rhcs_fiscal_ledger on public.olv_rhcs_fiscal_documents;
create trigger olv_rhcs_fiscal_ledger after insert or update of status on public.olv_rhcs_fiscal_documents for each row execute function public.olv_rhcs_fiscal_ledger();

create or replace function public.olv_rhcs_fiscal_source_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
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
end; $$;
revoke all on function public.olv_rhcs_fiscal_source_guard() from public,anon,authenticated;
grant execute on function public.olv_rhcs_fiscal_source_guard() to service_role;
drop trigger if exists olv_rhcs_fiscal_source_guard on public.olv_rhcs_hml_collections;
create trigger olv_rhcs_fiscal_source_guard before update of data on public.olv_rhcs_hml_collections for each row execute function public.olv_rhcs_fiscal_source_guard();

create or replace function public.olv_rhcs_fiscal_send_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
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
end; $$;
revoke all on function public.olv_rhcs_fiscal_send_guard() from public,anon,authenticated;
grant execute on function public.olv_rhcs_fiscal_send_guard() to service_role;
drop trigger if exists olv_rhcs_fiscal_send_guard on public.olv_rhcs_fiscal_documents;
create trigger olv_rhcs_fiscal_send_guard before update of status on public.olv_rhcs_fiscal_documents for each row execute function public.olv_rhcs_fiscal_send_guard();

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

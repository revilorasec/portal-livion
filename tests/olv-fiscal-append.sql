-- Production-size transaction probe. Every test append and audit row is rolled back.
begin;
set local role service_role;
do $$
declare changes jsonb; answer jsonb; replay jsonb; request uuid:=gen_random_uuid(); before_count integer; after_count integer;
begin
 select jsonb_array_length(data) into before_count from public.olv_rhcs_hml_collections where key='GNFEENTRADA';
 select jsonb_agg(jsonb_build_object('key',key,'revision',revision,'append',jsonb_build_array(jsonb_build_object('__test_rhcs_append__',true)))) into changes
 from public.olv_rhcs_hml_collections where key in ('GNFEENTRADA','PRODUTOSNFEENTRADA','documentIndex');
 answer:=public.olv_rhcs_hml_commit(changes,'test-rollback@example.invalid',request,repeat('a',64),'test_append_rollback','{"ok":true}'::jsonb);
 select jsonb_array_length(data) into after_count from public.olv_rhcs_hml_collections where key='GNFEENTRADA';
 if after_count<>before_count+1 then raise exception 'APPEND_COUNT_FAILED'; end if;
 replay:=public.olv_rhcs_hml_commit(changes,'test-rollback@example.invalid',request,repeat('a',64),'test_append_rollback','{}'::jsonb);
 if replay->>'replayed'<>'true' or replay->'result'<>answer->'result' then raise exception 'REPLAY_FAILED'; end if;
 begin
  perform public.olv_rhcs_hml_commit(changes,'test-rollback@example.invalid',gen_random_uuid(),repeat('b',64),'test_append_rollback','{}'::jsonb);
  raise exception 'REVISION_CHECK_FAILED';
 exception when others then if sqlerrm<>'REVISION_CONFLICT' then raise; end if; end;
 if has_function_privilege('anon','public.olv_rhcs_hml_commit(jsonb,text,uuid,text,text,jsonb)','EXECUTE')
  or has_function_privilege('authenticated','public.olv_rhcs_hml_commit(jsonb,text,uuid,text,text,jsonb)','EXECUTE') then raise exception 'ACCESS_CHECK_FAILED'; end if;
end; $$;
rollback;

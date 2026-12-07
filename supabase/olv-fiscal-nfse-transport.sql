-- Only the authenticated fiscal backend can read this optional Node transport credential.
create or replace function public.olv_rhcs_nfse_transport_get(p_metadata_only boolean default true)
returns jsonb language plpgsql security definer set search_path='' as $$
declare config jsonb;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'FORBIDDEN'; end if;
 select decrypted_secret::jsonb into config from vault.decrypted_secrets where name='olv_rhcs_nfse_transport' limit 1;
 if p_metadata_only then return jsonb_build_object('configured',coalesce(config->>'url','')<>'' and coalesce(config->>'secret','')<>''); end if;
 return config;
end; $$;
revoke all on function public.olv_rhcs_nfse_transport_get(boolean) from public,anon,authenticated;
grant execute on function public.olv_rhcs_nfse_transport_get(boolean) to service_role;

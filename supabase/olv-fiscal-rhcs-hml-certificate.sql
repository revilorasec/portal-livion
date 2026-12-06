-- A1 key material is encrypted by Supabase Vault, never stored with public app data.
create or replace function public.olv_rhcs_hml_cert_get(p_metadata_only boolean default true)
returns jsonb language plpgsql security definer set search_path='' as $$
declare value jsonb;
begin
  if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','') <> 'service_role' then
    raise exception 'FORBIDDEN';
  end if;
  select decrypted_secret::jsonb into value from vault.decrypted_secrets where name='olv_rhcs_hml_a1';
  if p_metadata_only then return value->'metadata'; end if;
  return value;
end; $$;
create or replace function public.olv_rhcs_hml_cert_set(p_value jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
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
end; $$;
revoke all on function public.olv_rhcs_hml_cert_get(boolean) from public,anon,authenticated;
revoke all on function public.olv_rhcs_hml_cert_set(jsonb) from public,anon,authenticated;
grant execute on function public.olv_rhcs_hml_cert_get(boolean) to service_role;
grant execute on function public.olv_rhcs_hml_cert_set(jsonb) to service_role;

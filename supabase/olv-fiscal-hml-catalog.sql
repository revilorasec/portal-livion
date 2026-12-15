-- Add only the new module. No changes to existing apps, users, fiscal records or Access.
insert into public.portal_apps
  (key,title,description,icon,eyebrow,href,active,audience,audience_types,companies,actions,sort_order)
values
  ('olv-fiscal','OLV Fiscal RHCS',
   'Gestão fiscal exclusiva da RH Comércio · NF-e e NFS-e.',
   '▤','Fiscal','./olv-fiscal/index.html?v=0.3.10',true,'INTERNO','["INTERNO"]'::jsonb,
   '["RHCS"]'::jsonb,
   '[{"key":"olv-fiscal.visualizar","label":"Consultar rascunhos e histórico"},
     {"key":"olv-fiscal.editar_rascunhos","label":"Criar e editar rascunhos"},
     {"key":"olv-fiscal.revisar","label":"Revisar e arquivar rascunhos"},
     {"key":"olv-fiscal.cadastros","label":"Administrar cadastros"},
     {"key":"olv-fiscal.exportar","label":"Exportar a base fiscal"},{"key":"olv-fiscal.emitir","label":"Assinar e transmitir NF-e e NFS-e"},{"key":"olv-fiscal.eventos","label":"Cancelar NF-e e registrar carta de correção"}]'::jsonb,70)
on conflict (key) do update set
  title = excluded.title,
  description = excluded.description,
  href = excluded.href,
  companies = excluded.companies,
  eyebrow = excluded.eyebrow,
  actions = excluded.actions || coalesce((select jsonb_agg(a.value) from jsonb_array_elements(portal_apps.actions) a(value) where not exists (select 1 from jsonb_array_elements(excluded.actions) e(value) where e.value->>'key'=a.value->>'key')),'[]'::jsonb);


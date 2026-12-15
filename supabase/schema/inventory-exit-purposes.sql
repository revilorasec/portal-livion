-- Use the existing protected inventory catalog for editable exit purposes.
begin;
alter table public.inventory_catalog_options
  drop constraint inventory_catalog_options_option_type_check;
alter table public.inventory_catalog_options
  add constraint inventory_catalog_options_option_type_check
  check (option_type in ('TYPE', 'CATEGORY', 'UNIT', 'LOCATION', 'PURPOSE'));

insert into public.inventory_catalog_options (option_type, value, sort_order)
values ('PURPOSE', 'Consumo interno', 10),
       ('PURPOSE', 'Projeto', 20),
       ('PURPOSE', 'Manutenção', 30),
       ('PURPOSE', 'Laboratório / teste', 40),
       ('PURPOSE', 'Perda / avaria', 50),
       ('PURPOSE', 'Expedição', 60)
on conflict (option_type, value) do nothing;
commit;

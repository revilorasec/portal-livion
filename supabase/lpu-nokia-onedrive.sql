-- Opaque photo references remain stable even if a quotation is edited or an image is reused.
create table public.lpu_nokia_drive_files (
  ref text primary key check (length(ref) between 1 and 250),
  drive_id text not null,
  folder_id text not null,
  item_id text not null,
  file_name text not null,
  bytes integer not null check (bytes between 1 and 3000000),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  verified_at timestamptz not null default now(),
  unique (drive_id, item_id)
);
alter table public.lpu_nokia_drive_files enable row level security;
revoke all on public.lpu_nokia_drive_files from public, anon, authenticated, service_role;
grant select,insert on public.lpu_nokia_drive_files to service_role;

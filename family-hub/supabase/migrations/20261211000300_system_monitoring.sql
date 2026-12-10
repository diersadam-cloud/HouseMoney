-- Server monitoring for the administrator dashboard (single-household home server).
-- Rows here describe the server, not one household, so they are readable by any owner/admin.

create or replace function app.is_server_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.user_id = auth.uid() and m.is_active and m.role in ('owner', 'admin'));
$$;

-- Application errors from the server (request errors), browsers/tablets and the worker. Deduplicated by fingerprint.
create table public.app_errors (
  id bigint generated always as identity primary key,
  household_id uuid references public.households(id) on delete cascade,
  source text not null check (source in ('server', 'client', 'worker')),
  fingerprint text not null check (char_length(fingerprint) <= 64),
  message text not null check (char_length(message) <= 1000),
  detail jsonb not null default '{}'::jsonb,
  path text check (char_length(path) <= 300),
  occurrences int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (source, fingerprint)
);
create index app_errors_last_seen_idx on public.app_errors (last_seen desc);
alter table public.app_errors enable row level security;
create policy app_errors_select on public.app_errors for select to authenticated using (app.is_server_admin());
grant select on public.app_errors to authenticated;
grant all on public.app_errors to service_role;

create or replace function public.record_app_error(p_source text, p_fingerprint text, p_message text, p_detail jsonb, p_path text, p_household_id uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.app_errors (household_id, source, fingerprint, message, detail, path)
  values (p_household_id, p_source, left(p_fingerprint, 64), left(p_message, 1000), coalesce(p_detail, '{}'::jsonb), left(p_path, 300))
  on conflict (source, fingerprint) do update set occurrences = public.app_errors.occurrences + 1, last_seen = now(),
    message = excluded.message, detail = excluded.detail, path = excluded.path;
$$;
revoke execute on function public.record_app_error(text, text, text, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.record_app_error(text, text, text, jsonb, text, uuid) to service_role;

-- Liveness of background components (worker, backup).
create table public.system_heartbeats (
  component text primary key check (component in ('worker', 'backup')),
  last_seen timestamptz not null default now(),
  info jsonb not null default '{}'::jsonb
);
alter table public.system_heartbeats enable row level security;
create policy system_heartbeats_select on public.system_heartbeats for select to authenticated using (app.is_server_admin());
grant select on public.system_heartbeats to authenticated;
grant all on public.system_heartbeats to service_role;

-- Encrypted backups written to external storage by the backup container (it inserts these rows with psql).
create table public.system_backups (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  kind text not null default 'scheduled' check (kind in ('scheduled', 'manual', 'pre-update')),
  file_name text check (char_length(file_name) <= 200),
  size_bytes bigint,
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  target text check (char_length(target) <= 200),
  verified boolean,
  error text check (char_length(error) <= 1000)
);
create index system_backups_started_idx on public.system_backups (started_at desc);
alter table public.system_backups enable row level security;
create policy system_backups_select on public.system_backups for select to authenticated using (app.is_server_admin());
grant select on public.system_backups to authenticated;
grant all on public.system_backups to service_role;

-- Sizes for the dashboard (database and stored files).
create or replace function public.system_storage_stats() returns table (database_bytes bigint, files_bytes bigint, files_count bigint, events_count bigint, photos_count bigint, documents_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_server_admin() and auth.role() <> 'service_role' then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query select
    pg_database_size(current_database())::bigint,
    coalesce((select sum((o.metadata->>'size')::bigint) from storage.objects o), 0)::bigint,
    (select count(*) from storage.objects)::bigint,
    (select count(*) from public.calendar_events where deleted_at is null)::bigint,
    (select count(*) from public.photos)::bigint,
    (select count(*) from public.documents)::bigint;
end;
$$;
revoke execute on function public.system_storage_stats() from public, anon;
grant execute on function public.system_storage_stats() to authenticated, service_role;

-- Keep the error log bounded.
insert into public.job_schedules (household_id, kind, interval_seconds) values (null, 'system.prune', 86400) on conflict do nothing;

-- Persistent background jobs, schedules, notifications, integrations, health, weather cache.

-- ---------------------------------------------------------------------------
-- Jobs: durable queue with leases (crash recovery), retries, backoff, dead-lettering.
-- ---------------------------------------------------------------------------
create table public.jobs (
  id bigint generated always as identity primary key,
  household_id uuid references public.households(id) on delete cascade,
  kind text not null check (kind ~ '^[a-z0-9_.]{2,60}$'),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'dead')),
  run_at timestamptz not null default now(),
  attempts int not null default 0,
  max_attempts int not null default 6 check (max_attempts between 1 and 50),
  last_error text,
  locked_by text,
  locked_until timestamptz,
  idempotency_key text unique,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jobs_due_idx on public.jobs (run_at) where status in ('queued', 'failed');
create index jobs_running_idx on public.jobs (locked_until) where status = 'running';
create index jobs_household_idx on public.jobs (household_id, created_at desc);
create trigger jobs_touch before update on public.jobs for each row execute function app.touch_updated_at();

create table public.job_schedules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households(id) on delete cascade,
  kind text not null check (kind ~ '^[a-z0-9_.]{2,60}$'),
  payload jsonb not null default '{}'::jsonb,
  interval_seconds int not null check (interval_seconds >= 60),
  next_run_at timestamptz not null default now(),
  enabled boolean not null default true,
  last_enqueued_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index job_schedules_unique on public.job_schedules (coalesce(household_id, '00000000-0000-0000-0000-000000000000'::uuid), kind, payload);

-- Enqueue helper usable from triggers/RPCs. Duplicate idempotency keys are ignored.
create or replace function app.enqueue_job(p_household_id uuid, p_kind text, p_payload jsonb, p_key text, p_run_at timestamptz default now())
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.jobs (household_id, kind, payload, idempotency_key, run_at)
  values (p_household_id, p_kind, coalesce(p_payload, '{}'::jsonb), p_key, coalesce(p_run_at, now()))
  on conflict (idempotency_key) do nothing;
end;
$$;

-- Moves due schedules into the job queue. Idempotent per schedule slot.
create or replace function public.enqueue_due_schedules() returns int
language plpgsql security definer set search_path = '' as $$
declare
  s public.job_schedules;
  n int := 0;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  for s in
    select * from public.job_schedules where enabled and next_run_at <= now() for update skip locked
  loop
    perform app.enqueue_job(s.household_id, s.kind, s.payload,
      'sched:' || s.id || ':' || extract(epoch from s.next_run_at)::bigint, now());
    -- Skip missed slots rather than replaying a backlog after downtime.
    update public.job_schedules
       set next_run_at = greatest(s.next_run_at + make_interval(secs => s.interval_seconds), now() + interval '1 second'),
           last_enqueued_at = now()
     where id = s.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.claim_jobs(p_worker text, p_limit int default 10, p_lease_seconds int default 300, p_kinds text[] default null)
returns setof public.jobs
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
  update public.jobs j
     set status = 'running',
         locked_by = p_worker,
         locked_until = now() + make_interval(secs => p_lease_seconds),
         attempts = j.attempts + 1
   where j.id in (
     select id from public.jobs
      where ((status in ('queued', 'failed') and run_at <= now())
          or (status = 'running' and locked_until < now()))   -- lease expired: worker crashed
        and (p_kinds is null or kind = any (p_kinds))
      order by run_at
      limit greatest(1, least(p_limit, 100))
      for update skip locked)
  returning j.*;
end;
$$;

create or replace function public.complete_job(p_job_id bigint, p_worker text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.jobs set status = 'succeeded', finished_at = now(), locked_by = null, locked_until = null, last_error = null
   where id = p_job_id and status = 'running' and locked_by = p_worker;
  return found;
end;
$$;

-- Exponential backoff: 30s · 2^(attempt-1), capped at 6h, with ±20% jitter.
create or replace function public.fail_job(p_job_id bigint, p_worker text, p_error text, p_retryable boolean default true) returns text
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  delay double precision;
  next_status text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into j from public.jobs where id = p_job_id and status = 'running' and locked_by = p_worker for update;
  if not found then
    return null;
  end if;
  next_status := case when not p_retryable or j.attempts >= j.max_attempts then 'dead' else 'failed' end;
  delay := least(30 * power(2, greatest(j.attempts - 1, 0)), 21600) * (0.8 + random() * 0.4);
  update public.jobs
     set status = next_status,
         last_error = left(p_error, 2000),
         locked_by = null, locked_until = null,
         run_at = case when next_status = 'failed' then now() + make_interval(secs => delay) else run_at end,
         finished_at = case when next_status = 'dead' then now() else null end
   where id = j.id;
  return next_status;
end;
$$;

create or replace function public.requeue_dead_job(p_job_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
begin
  select * into j from public.jobs where id = p_job_id;
  if not found or j.household_id is null or not app.has_permission(j.household_id, 'settings', 'manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.jobs set status = 'queued', attempts = 0, run_at = now(), finished_at = null where id = j.id and status = 'dead';
end;
$$;

-- ---------------------------------------------------------------------------
-- Notifications (in-app now; delivery records ready for push/email/SMS channels)
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid references public.members(id) on delete cascade, -- null = whole household
  category text not null check (category ~ '^[a-z_]{2,40}$'),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  title text not null check (char_length(title) between 1 and 200),
  body text check (char_length(body) <= 2000),
  link text check (link ~ '^/[A-Za-z0-9/_?=&.%-]*$'),
  -- Sensitive notifications never show on shared displays without a profile session.
  sensitive boolean not null default false,
  dedupe_key text unique,
  read_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_member_idx on public.notifications (household_id, member_id, created_at desc);

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  channel text not null check (channel in ('in_app', 'web_push', 'email', 'sms', 'speech')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts int not null default 0,
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (notification_id, channel)
);

-- ---------------------------------------------------------------------------
-- Integrations. Secrets (OAuth tokens etc.) are AES-256-GCM ciphertext written by
-- the server and are unreachable through the Data API (no grants, no policies).
-- ---------------------------------------------------------------------------
create table public.integrations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  provider text not null check (provider in ('google_calendar', 'microsoft_calendar', 'caldav', 'ics', 'home_assistant', 'gmail')),
  member_id uuid references public.members(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 80),
  account_label text check (char_length(account_label) <= 200),
  status text not null default 'config_required'
    check (status in ('connected', 'disconnected', 'degraded', 'config_required', 'auth_expired', 'error')),
  scopes text[] not null default '{}',
  config jsonb not null default '{}'::jsonb,
  last_success_at timestamptz,
  last_error_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index integrations_household_idx on public.integrations (household_id);
create trigger integrations_touch before update on public.integrations for each row execute function app.touch_updated_at();

create table public.integration_secrets (
  integration_id uuid primary key references public.integrations(id) on delete cascade,
  ciphertext text not null,
  updated_at timestamptz not null default now()
);

create table public.oauth_states (
  state_hash text primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  user_id uuid not null,
  provider text not null,
  code_verifier_ciphertext text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Live verification results. "healthy" is never assumed: rows come from actual checks.
create table public.integration_health (
  id bigint generated always as identity primary key,
  household_id uuid references public.households(id) on delete cascade,
  check_key text not null check (char_length(check_key) <= 120),
  status text not null check (status in ('connected', 'disconnected', 'degraded', 'config_required', 'auth_expired', 'error')),
  detail text check (char_length(detail) <= 1000),
  corrective_action text check (char_length(corrective_action) <= 500),
  latency_ms int,
  checked_at timestamptz not null default now()
);
create index integration_health_idx on public.integration_health (household_id, check_key, checked_at desc);

create table public.weather_cache (
  household_id uuid primary key references public.households(id) on delete cascade,
  provider text not null,
  latitude double precision not null,
  longitude double precision not null,
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.jobs enable row level security;
alter table public.job_schedules enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.integrations enable row level security;
alter table public.integration_secrets enable row level security;
alter table public.oauth_states enable row level security;
alter table public.integration_health enable row level security;
alter table public.weather_cache enable row level security;

create policy jobs_select on public.jobs for select to authenticated
  using (household_id is not null and app.has_permission(household_id, 'settings', 'manage'));

create or replace function app.can_see_notification(n public.notifications) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.member_role;
  mid uuid;
begin
  r := app.role_in(n.household_id);
  if r is null or not app.has_permission(n.household_id, 'notifications', 'view') then
    return false;
  end if;
  mid := app.acting_member_id(n.household_id);
  if n.member_id is not null then
    return n.member_id = mid;
  end if;
  return not n.sensitive or app.is_adult_role(r);
end;
$$;
grant execute on function app.can_see_notification(public.notifications) to authenticated;

create policy notifications_select on public.notifications for select to authenticated
  using (app.can_see_notification(notifications));
create policy notifications_update on public.notifications for update to authenticated
  using (app.can_see_notification(notifications) and app.has_permission(household_id, 'notifications', 'edit'))
  with check (app.has_permission(household_id, 'notifications', 'edit'));

create policy deliveries_select on public.notification_deliveries for select to authenticated
  using (app.has_permission(household_id, 'settings', 'manage'));

create policy integrations_select on public.integrations for select to authenticated
  using (app.has_permission(household_id, 'integrations', 'view'));
create policy integrations_update on public.integrations for update to authenticated
  using (app.has_permission(household_id, 'integrations', 'manage') or (member_id = app.acting_member_id(household_id) and app.has_permission(household_id, 'integrations', 'create')))
  with check (app.has_permission(household_id, 'integrations', 'manage') or (member_id = app.acting_member_id(household_id) and app.has_permission(household_id, 'integrations', 'create')));
create policy integrations_delete on public.integrations for delete to authenticated
  using (app.has_permission(household_id, 'integrations', 'manage') or (member_id = app.acting_member_id(household_id) and app.has_permission(household_id, 'integrations', 'create')));

create policy health_select on public.integration_health for select to authenticated
  using (household_id is not null and app.has_permission(household_id, 'integrations', 'view'));

create policy weather_select on public.weather_cache for select to authenticated
  using (app.has_permission(household_id, 'weather', 'view'));

grant select on public.jobs, public.notification_deliveries, public.integration_health, public.weather_cache to authenticated;
grant select, update on public.notifications to authenticated;
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, delete on public.integrations to authenticated;
grant update (display_name, config, status) on public.integrations to authenticated;
grant all on public.jobs, public.job_schedules, public.notifications, public.notification_deliveries, public.integrations,
  public.integration_secrets, public.oauth_states, public.integration_health, public.weather_cache to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke execute on function public.enqueue_due_schedules(), public.claim_jobs(text, int, int, text[]),
  public.complete_job(bigint, text), public.fail_job(bigint, text, text, boolean) from public, anon, authenticated;
grant execute on function public.enqueue_due_schedules(), public.claim_jobs(text, int, int, text[]),
  public.complete_job(bigint, text), public.fail_job(bigint, text, text, boolean) to service_role;
revoke execute on function public.requeue_dead_job(bigint) from public, anon;
grant execute on function public.requeue_dead_job(bigint) to authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;

-- Global schedules (household-specific schedules are created by app.seed_household).
insert into public.job_schedules (household_id, kind, interval_seconds) values
  (null, 'calendar.sync_all', 900),
  (null, 'calendar.reminders', 60),
  (null, 'weather.refresh_all', 1800),
  (null, 'health.check_all', 900),
  (null, 'maintenance.cleanup', 86400);

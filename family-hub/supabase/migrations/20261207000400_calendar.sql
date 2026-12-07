-- Calendar: calendars, events, attendees, recurrence exceptions, reminders, sync records.
-- Recurrence is stored as an RFC 5545 RRULE subset and expanded in application code
-- (src/lib/calendar/recurrence.ts) in the event's own IANA time zone.

create table public.calendars (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  color text not null default '#7c8a6e' check (color ~ '^#[0-9a-fA-F]{6}$'),
  kind text not null default 'family' check (kind in ('family', 'personal', 'school', 'work', 'maintenance', 'meals', 'holidays', 'other')),
  -- household: everyone; adults: owner/admin/adult only; private: owner member only.
  visibility text not null default 'household' check (visibility in ('household', 'adults', 'private')),
  owner_member_id uuid references public.members(id) on delete cascade,
  source text not null default 'local' check (source in ('local', 'google', 'microsoft', 'caldav', 'ics')),
  integration_id uuid references public.integrations(id) on delete cascade,
  external_id text,
  read_only boolean not null default false,
  show_on_dashboard boolean not null default true,
  sync_token text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendars_private_owner check (visibility <> 'private' or owner_member_id is not null),
  constraint calendars_external check ((source = 'local') = (integration_id is null)),
  unique (integration_id, external_id)
);
create index calendars_household_idx on public.calendars (household_id);
create trigger calendars_touch before update on public.calendars for each row execute function app.touch_updated_at();

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  calendar_id uuid not null references public.calendars(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 8000),
  location text check (char_length(location) <= 500),
  category text check (char_length(category) <= 40),
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  all_day boolean not null default false,
  -- Timed: instants. All-day: midnight boundaries in `timezone` (end exclusive); start_date/end_date authoritative.
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  start_date date,
  end_date date,
  timezone text not null,
  rrule text check (char_length(rrule) <= 500 and rrule ~ '^[A-Z0-9=;,:+-]+$'),
  -- Last instant any occurrence can end; null = no end (infinite recurrence).
  recurrence_end timestamptz,
  visibility text not null default 'default' check (visibility in ('default', 'private')),
  travel_minutes_before int not null default 0 check (travel_minutes_before between 0 and 720),
  travel_minutes_after int not null default 0 check (travel_minutes_after between 0 and 720),
  created_by_member uuid references public.members(id) on delete set null,
  -- External sync
  external_id text,
  external_etag text,
  external_updated_at timestamptz,
  sync_state text not null default 'local' check (sync_state in ('local', 'synced', 'pending_push', 'push_failed')),
  version int not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_order check (ends_at >= starts_at),
  constraint events_all_day_dates check (not all_day or (start_date is not null and end_date is not null and end_date > start_date)),
  unique (calendar_id, external_id)
);
create index calendar_events_range_idx on public.calendar_events (household_id, starts_at, ends_at) where deleted_at is null;
create index calendar_events_recurring_idx on public.calendar_events (household_id, recurrence_end) where rrule is not null and deleted_at is null;
create index calendar_events_calendar_idx on public.calendar_events (calendar_id);
create index calendar_events_title_trgm_idx on public.calendar_events using gin (to_tsvector('simple', title || ' ' || coalesce(location, '') || ' ' || coalesce(description, '')));

create table public.event_members (
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  primary key (event_id, member_id)
);
create index event_members_member_idx on public.event_members (member_id);

create table public.event_exceptions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  original_start timestamptz not null,
  cancelled boolean not null default false,
  title text check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 8000),
  location text check (char_length(location) <= 500),
  starts_at timestamptz,
  ends_at timestamptz,
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, original_start),
  constraint exceptions_times check ((starts_at is null) = (ends_at is null) and (ends_at is null or ends_at >= starts_at))
);

create table public.event_reminders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  minutes_before int not null check (minutes_before between 0 and 40320),
  unique (event_id, minutes_before)
);

create table public.calendar_sync_runs (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  integration_id uuid not null references public.integrations(id) on delete cascade,
  calendar_id uuid references public.calendars(id) on delete cascade,
  direction text not null check (direction in ('pull', 'push', 'reconcile')),
  status text not null check (status in ('succeeded', 'failed', 'partial')),
  created_count int not null default 0,
  updated_count int not null default 0,
  deleted_count int not null default 0,
  skipped_count int not null default 0,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index calendar_sync_runs_idx on public.calendar_sync_runs (integration_id, started_at desc);

create trigger calendar_events_touch before update on public.calendar_events for each row execute function app.touch_updated_at();
create trigger event_exceptions_touch before update on public.event_exceptions for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Visibility helpers
-- ---------------------------------------------------------------------------
-- Visibility from a calendar's own columns (usable in policies without re-reading the
-- table, which matters for INSERT ... RETURNING).
create or replace function app.calendar_visible(p_household_id uuid, p_visibility text, p_owner_member_id uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_permission(p_household_id, 'calendar', 'view') then
    return false;
  end if;
  return case p_visibility
    when 'household' then true
    when 'adults' then app.is_adult_role(app.role_in(p_household_id))
    else p_owner_member_id = app.acting_member_id(p_household_id)
  end;
end;
$$;

create or replace function app.can_view_calendar(p_calendar_id uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.calendars;
begin
  select * into c from public.calendars where id = p_calendar_id;
  if not found then
    return false;
  end if;
  return app.calendar_visible(c.household_id, c.visibility, c.owner_member_id);
end;
$$;

-- Can the caller perform `action` (create/edit/delete) on events in this calendar?
create or replace function app.can_write_calendar(p_calendar_id uuid, p_action text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.calendars;
  r public.member_role;
  mid uuid;
begin
  select * into c from public.calendars where id = p_calendar_id;
  if not found or c.read_only then
    return false;
  end if;
  if not app.can_view_calendar(c.id) or not app.has_permission(c.household_id, 'calendar', p_action) then
    return false;
  end if;
  r := app.role_in(c.household_id);
  mid := app.acting_member_id(c.household_id);
  -- Personal calendars: the owner, or admins for non-private ones.
  if c.owner_member_id is not null and c.owner_member_id is distinct from mid then
    return app.is_admin_role(r) and c.visibility <> 'private';
  end if;
  return true;
end;
$$;

create or replace function app.can_view_event(e public.calendar_events) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if e.deleted_at is not null or not app.can_view_calendar(e.calendar_id) then
    return false;
  end if;
  if e.visibility = 'private' then
    return e.created_by_member = app.acting_member_id(e.household_id)
        or exists (select 1 from public.calendars c where c.id = e.calendar_id and c.owner_member_id = app.acting_member_id(e.household_id));
  end if;
  return true;
end;
$$;

-- Busy-only blocks for events the caller can't see (for conflict detection and
-- "find a time"). Titles, descriptions and locations are never returned.
create or replace function public.busy_blocks(p_household_id uuid, p_from timestamptz, p_to timestamptz)
returns table (event_id uuid, starts_at timestamptz, ends_at timestamptz, all_day boolean, start_date date, end_date date,
               timezone text, rrule text, member_ids uuid[], cancelled_starts timestamptz[])
language sql stable security definer set search_path = '' as $$
  select e.id, e.starts_at, e.ends_at, e.all_day, e.start_date, e.end_date, e.timezone, e.rrule,
         coalesce((select array_agg(em.member_id) from public.event_members em where em.event_id = e.id), '{}'),
         coalesce((select array_agg(x.original_start) from public.event_exceptions x where x.event_id = e.id and x.cancelled), '{}')
  from public.calendar_events e
  join public.calendars c on c.id = e.calendar_id
  where e.household_id = p_household_id
    and app.has_permission(p_household_id, 'calendar', 'view')
    and e.deleted_at is null
    and not app.can_view_event(e)
    and e.starts_at < p_to
    and (case when e.rrule is null then e.ends_at > p_from else (e.recurrence_end is null or e.recurrence_end > p_from) end);
$$;

grant execute on function app.can_view_calendar(uuid), app.can_write_calendar(uuid, text), app.can_view_event(public.calendar_events) to authenticated;

-- ---------------------------------------------------------------------------
-- Integrity: household consistency + external sync push queue
-- ---------------------------------------------------------------------------
create or replace function app.calendar_event_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.calendars;
begin
  select * into c from public.calendars where id = new.calendar_id;
  if c.household_id <> new.household_id then
    raise exception 'Calendar belongs to another household' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.household_id <> old.household_id then
      raise exception 'Events cannot move between households' using errcode = '42501';
    end if;
    if auth.role() = 'authenticated' then
      -- Optimistic concurrency: callers send the version they edited.
      new.version := old.version + 1;
      if new.calendar_id <> old.calendar_id and (select source from public.calendars where id = old.calendar_id) <> 'local' then
        raise exception 'Synced events cannot be moved to another calendar' using errcode = '22023';
      end if;
    end if;
  end if;
  if auth.role() = 'authenticated' then
    new.external_etag := case when tg_op = 'UPDATE' then old.external_etag else null end;
    new.external_id := case when tg_op = 'UPDATE' then old.external_id else null end;
    if c.source = 'local' then
      new.sync_state := 'local';
    elsif c.source = 'google' and not c.read_only then
      new.sync_state := 'pending_push';
    end if;
  end if;
  return new;
end;
$$;
create trigger calendar_events_guard before insert or update on public.calendar_events
  for each row execute function app.calendar_event_guard();

-- User edits on writable synced calendars enqueue a push. Sync-engine writes use the
-- service role and never enqueue, which prevents sync loops.
create or replace function app.calendar_event_enqueue_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.calendars;
  e public.calendar_events;
begin
  e := coalesce(new, old);
  if auth.role() <> 'authenticated' then
    return null;
  end if;
  select * into c from public.calendars where id = e.calendar_id;
  if c.source = 'google' and not c.read_only then
    perform app.enqueue_job(e.household_id, 'calendar.push_event',
      jsonb_build_object('event_id', e.id, 'calendar_id', e.calendar_id, 'integration_id', c.integration_id),
      'calendar.push_event:' || e.id || ':' || e.version || ':' || coalesce(e.deleted_at::text, 'live'));
  end if;
  return null;
end;
$$;
create trigger calendar_events_push after insert or update on public.calendar_events
  for each row execute function app.calendar_event_enqueue_push();

create or replace function app.child_row_household_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  hh uuid;
begin
  select household_id into hh from public.calendar_events where id = new.event_id;
  if hh is distinct from new.household_id then
    raise exception 'Event belongs to another household' using errcode = '42501';
  end if;
  if tg_table_name = 'event_members' then
    if not exists (select 1 from public.members where id = (to_jsonb(new) ->> 'member_id')::uuid and household_id = new.household_id) then
      raise exception 'Member belongs to another household' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger event_members_guard before insert or update on public.event_members for each row execute function app.child_row_household_guard();
create trigger event_exceptions_guard before insert or update on public.event_exceptions for each row execute function app.child_row_household_guard();
create trigger event_reminders_guard before insert or update on public.event_reminders for each row execute function app.child_row_household_guard();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.calendars enable row level security;
alter table public.calendar_events enable row level security;
alter table public.event_members enable row level security;
alter table public.event_exceptions enable row level security;
alter table public.event_reminders enable row level security;
alter table public.calendar_sync_runs enable row level security;

create policy calendars_select on public.calendars for select to authenticated
  using (app.calendar_visible(household_id, visibility, owner_member_id));
create policy calendars_insert on public.calendars for insert to authenticated
  with check (
    source = 'local' and app.has_permission(household_id, 'calendar', 'create')
    and (
      app.has_permission(household_id, 'calendar', 'manage')
      or owner_member_id = app.acting_member_id(household_id)
    )
    and (owner_member_id is null or exists (select 1 from public.members m where m.id = owner_member_id and m.household_id = calendars.household_id))
  );
create policy calendars_update on public.calendars for update to authenticated
  using (app.has_permission(household_id, 'calendar', 'manage') or (owner_member_id is not null and owner_member_id = app.acting_member_id(household_id)))
  with check (app.has_permission(household_id, 'calendar', 'manage') or (owner_member_id is not null and owner_member_id = app.acting_member_id(household_id)));
create policy calendars_delete on public.calendars for delete to authenticated
  using (app.has_permission(household_id, 'calendar', 'manage') or (owner_member_id is not null and owner_member_id = app.acting_member_id(household_id) and source = 'local'));

create policy events_select on public.calendar_events for select to authenticated
  using (app.can_view_event(calendar_events));
create policy events_insert on public.calendar_events for insert to authenticated
  with check (app.can_write_calendar(calendar_id, 'create') and deleted_at is null
              and created_by_member is not distinct from app.acting_member_id(household_id));
create policy events_update on public.calendar_events for update to authenticated
  using (app.can_view_event(calendar_events) and app.can_write_calendar(calendar_id, 'edit'))
  with check (app.can_write_calendar(calendar_id, case when deleted_at is null then 'edit' else 'delete' end));
create policy events_delete on public.calendar_events for delete to authenticated
  using (app.can_view_event(calendar_events) and app.can_write_calendar(calendar_id, 'delete')
         and (select source from public.calendars c where c.id = calendar_id) = 'local');

create policy event_members_select on public.event_members for select to authenticated
  using (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_view_event(e)));
create policy event_members_write on public.event_members for all to authenticated
  using (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_view_event(e) and app.can_write_calendar(e.calendar_id, 'edit')))
  with check (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_write_calendar(e.calendar_id, 'edit')));

create policy event_exceptions_select on public.event_exceptions for select to authenticated
  using (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_view_event(e)));
create policy event_exceptions_write on public.event_exceptions for all to authenticated
  using (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_view_event(e) and app.can_write_calendar(e.calendar_id, 'edit')))
  with check (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_write_calendar(e.calendar_id, 'edit')));

create policy event_reminders_select on public.event_reminders for select to authenticated
  using (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_view_event(e)));
create policy event_reminders_write on public.event_reminders for all to authenticated
  using (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_view_event(e) and app.can_write_calendar(e.calendar_id, 'edit')))
  with check (exists (select 1 from public.calendar_events e where e.id = event_id and app.can_write_calendar(e.calendar_id, 'edit')));

create policy sync_runs_select on public.calendar_sync_runs for select to authenticated
  using (app.has_permission(household_id, 'integrations', 'view'));

grant select, insert, update, delete on public.calendars, public.calendar_events, public.event_members,
  public.event_exceptions, public.event_reminders to authenticated;
grant select on public.calendar_sync_runs to authenticated;
revoke update on public.calendars from authenticated;
grant update (name, color, kind, visibility, show_on_dashboard) on public.calendars to authenticated;
revoke insert, update on public.calendar_events from authenticated;
grant insert (household_id, calendar_id, title, description, location, category, color, all_day, starts_at, ends_at,
              start_date, end_date, timezone, rrule, recurrence_end, visibility, travel_minutes_before, travel_minutes_after,
              created_by_member)
  on public.calendar_events to authenticated;
grant update (calendar_id, title, description, location, category, color, all_day, starts_at, ends_at, start_date, end_date,
              timezone, rrule, recurrence_end, visibility, travel_minutes_before, travel_minutes_after, deleted_at)
  on public.calendar_events to authenticated;
grant all on public.calendars, public.calendar_events, public.event_members, public.event_exceptions,
  public.event_reminders, public.calendar_sync_runs to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke execute on function public.busy_blocks(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.busy_blocks(uuid, timestamptz, timestamptz) to authenticated;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated, service_role;

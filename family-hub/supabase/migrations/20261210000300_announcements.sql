-- Spoken announcements to household tablets, with per-device delivery/playback status,
-- scheduling, automatic rules and duplicate protection.
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 500),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  target_all boolean not null default false,
  target_device_ids uuid[] not null default '{}',
  target_rooms text[] not null default '{}',
  scheduled_for timestamptz not null default now(),
  expires_at timestamptz not null, -- after an outage, older announcements are skipped, not replayed late
  voice text check (char_length(voice) <= 120),
  rate numeric(3,2) check (rate between 0.5 and 2),
  chime boolean,
  volume smallint check (volume between 0 and 100), -- temporary level; previous level restored afterwards
  source text not null default 'manual' check (source in ('manual', 'schedule', 'event', 'chore', 'maintenance', 'meal', 'bedtime', 'custom')),
  source_key text unique, -- duplicate protection (e.g. rule:<id>:<date>)
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'cancelled')),
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint announcement_targets check (target_all or cardinality(target_device_ids) > 0 or cardinality(target_rooms) > 0)
);
create index announcements_household_idx on public.announcements (household_id, scheduled_for desc);

create table public.announcement_deliveries (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'delivered', 'playing', 'played', 'skipped_quiet', 'failed', 'expired')),
  detail text check (char_length(detail) <= 300),
  updated_at timestamptz not null default now(),
  unique (announcement_id, device_id)
);
create index announcement_deliveries_device_idx on public.announcement_deliveries (device_id, status);

create table public.announcement_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (kind in ('bedtime', 'meal', 'chore', 'maintenance', 'event', 'custom')),
  label text not null check (char_length(btrim(label)) between 1 and 60),
  time time, -- local time for time-of-day rules
  minutes_before int check (minutes_before between 1 and 240), -- event reminders
  weekdays smallint[] not null default '{0,1,2,3,4,5,6}' check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  text text check (char_length(text) <= 300), -- bedtime/custom wording; others are built from real data
  target_all boolean not null default true,
  target_device_ids uuid[] not null default '{}',
  target_rooms text[] not null default '{}',
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  active boolean not null default true,
  last_fired_on date,
  created_at timestamptz not null default now(),
  constraint rule_timing check ((kind = 'event' and minutes_before is not null) or (kind <> 'event' and time is not null)),
  constraint rule_text check (kind not in ('bedtime', 'custom') or text is not null)
);

alter table public.announcements enable row level security;
alter table public.announcement_deliveries enable row level security;
alter table public.announcement_rules enable row level security;
create policy announcements_select on public.announcements for select to authenticated
  using (app.has_permission(household_id, 'intercom', 'view') or exists (select 1 from public.announcement_deliveries d where d.announcement_id = announcements.id and app.is_device_user(d.device_id)));
create policy announcement_deliveries_select on public.announcement_deliveries for select to authenticated
  using (app.is_device_user(device_id) or app.has_permission(household_id, 'intercom', 'view'));
create policy announcement_rules_select on public.announcement_rules for select to authenticated using (app.has_permission(household_id, 'intercom', 'view'));
create policy announcement_rules_insert on public.announcement_rules for insert to authenticated with check (app.has_permission(household_id, 'intercom', 'manage'));
create policy announcement_rules_update on public.announcement_rules for update to authenticated
  using (app.has_permission(household_id, 'intercom', 'manage')) with check (app.has_permission(household_id, 'intercom', 'manage'));
create policy announcement_rules_delete on public.announcement_rules for delete to authenticated using (app.has_permission(household_id, 'intercom', 'manage'));
grant select on public.announcements, public.announcement_deliveries, public.announcement_rules to authenticated;
grant insert (household_id, kind, label, time, minutes_before, weekdays, text, target_all, target_device_ids, target_rooms, priority, active) on public.announcement_rules to authenticated;
grant update (label, time, minutes_before, weekdays, text, target_all, target_device_ids, target_rooms, priority, active) on public.announcement_rules to authenticated;
grant delete on public.announcement_rules to authenticated;
grant all on public.announcements, public.announcement_deliveries, public.announcement_rules to service_role;

-- Resolves targets to devices (intercom on, not revoked) and queues one delivery each.
create or replace function app.dispatch_announcement(p_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  a public.announcements;
  n int;
begin
  select * into a from public.announcements where id = p_id for update;
  if not found or a.status <> 'scheduled' then return 0; end if;
  insert into public.announcement_deliveries (announcement_id, household_id, device_id, status)
  select a.id, a.household_id, d.id, case when a.expires_at < now() then 'expired' else 'queued' end
  from public.devices d
  where d.household_id = a.household_id and d.revoked_at is null and d.auth_user_id is not null and d.intercom_enabled
    and (a.target_all or d.id = any (a.target_device_ids) or lower(d.room) = any (select lower(x) from unnest(a.target_rooms) x))
  on conflict (announcement_id, device_id) do nothing;
  get diagnostics n = row_count;
  update public.announcements set status = 'sent' where id = a.id;
  return n;
end;
$$;

create or replace function public.send_spoken_announcement(
  p_household_id uuid, p_text text, p_priority text default 'normal', p_target_all boolean default true, p_device_ids uuid[] default '{}', p_rooms text[] default '{}',
  p_scheduled_for timestamptz default null, p_voice text default null, p_rate numeric default null, p_chime boolean default null, p_volume int default null, p_dedupe_key text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  aid uuid;
  at timestamptz := coalesce(p_scheduled_for, now());
begin
  if not app.has_permission(p_household_id, 'intercom', 'create') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if at < now() - interval '1 minute' or at > now() + interval '60 days' then raise exception 'Choose a time in the next 60 days' using errcode = '22023'; end if;
  if exists (select 1 from unnest(coalesce(p_device_ids, '{}')) x where not exists (select 1 from public.devices where id = x and household_id = p_household_id and revoked_at is null)) then
    raise exception 'Unknown device' using errcode = '22023';
  end if;
  insert into public.announcements (household_id, text, priority, target_all, target_device_ids, target_rooms, scheduled_for, expires_at, voice, rate, chime, volume, source, source_key, created_by_member)
  values (p_household_id, btrim(p_text), coalesce(p_priority, 'normal'), coalesce(p_target_all, false), coalesce(p_device_ids, '{}'), coalesce(p_rooms, '{}'), at,
          at + case when p_priority = 'urgent' then interval '10 minutes' else interval '30 minutes' end,
          p_voice, p_rate, p_chime, p_volume, case when p_scheduled_for is null then 'manual' else 'schedule' end,
          case when p_dedupe_key is not null then 'manual:' || p_household_id || ':' || left(p_dedupe_key, 100) end, app.acting_member_id(p_household_id))
  on conflict (source_key) do nothing
  returning id into aid;
  if aid is null then raise exception 'That announcement was already sent' using errcode = '23505'; end if;
  if at <= now() + interval '5 seconds' then
    perform app.dispatch_announcement(aid);
  else
    perform app.enqueue_job(p_household_id, 'announcement.dispatch', jsonb_build_object('announcement_id', aid), 'announce:' || aid, at);
  end if;
  return aid;
end;
$$;

-- Worker entry point for scheduled ones (service role).
create or replace function public.dispatch_announcement(p_id uuid) returns int
language sql security definer set search_path = '' as $$ select app.dispatch_announcement(p_id); $$;

create or replace function public.cancel_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.announcements;
begin
  select * into a from public.announcements where id = p_id for update;
  if not found or not (app.has_permission(a.household_id, 'intercom', 'manage') or a.created_by_member = app.acting_member_id(a.household_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if a.status <> 'scheduled' then raise exception 'It has already been sent' using errcode = '55000'; end if;
  update public.announcements set status = 'cancelled' where id = a.id;
end;
$$;

-- The device reports playback. Status only moves forward; replays are ignored.
create or replace function public.ack_announcement(p_delivery_id uuid, p_status text, p_detail text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.announcement_deliveries;
  rank_of constant jsonb := '{"queued":0,"delivered":1,"playing":2,"played":3,"skipped_quiet":3,"failed":3,"expired":3}';
begin
  select * into x from public.announcement_deliveries where id = p_delivery_id for update;
  if not found or not app.is_device_user(x.device_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not rank_of ? p_status or p_status = 'queued' then raise exception 'Invalid status' using errcode = '22023'; end if;
  if (rank_of->>p_status)::int <= (rank_of->>x.status)::int then return; end if;
  update public.announcement_deliveries set status = p_status, detail = left(p_detail, 300), updated_at = now() where id = x.id;
end;
$$;

revoke execute on function public.send_spoken_announcement(uuid, text, text, boolean, uuid[], text[], timestamptz, text, numeric, boolean, int, text), public.cancel_announcement(uuid), public.ack_announcement(uuid, text, text), public.dispatch_announcement(uuid) from public, anon;
grant execute on function public.send_spoken_announcement(uuid, text, text, boolean, uuid[], text[], timestamptz, text, numeric, boolean, int, text), public.cancel_announcement(uuid), public.ack_announcement(uuid, text, text) to authenticated;
grant execute on function public.dispatch_announcement(uuid) to service_role;
grant execute on all functions in schema app to authenticated, service_role;

alter publication supabase_realtime add table public.announcement_deliveries, public.announcements;
insert into public.job_schedules (household_id, kind, interval_seconds) values (null, 'announcements.rules', 60) on conflict do nothing;

-- The room directory now includes each display's room.
drop function if exists public.intercom_rooms(uuid);
create function public.intercom_rooms(p_household_id uuid)
returns table (id uuid, name text, online boolean, allow_dropin boolean, last_seen_at timestamptz, room text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_permission(p_household_id, 'intercom', 'view') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select d.id, d.name, coalesce(d.last_seen_at > now() - interval '3 minutes', false), d.allow_dropin, d.last_seen_at, d.room
    from public.devices d
    where d.household_id = p_household_id and d.revoked_at is null and d.auth_user_id is not null and d.intercom_enabled
    order by d.name;
end;
$$;
revoke execute on function public.intercom_rooms(uuid) from public, anon;
grant execute on function public.intercom_rooms(uuid) to authenticated;

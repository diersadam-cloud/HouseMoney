-- Device management: reported telemetry, rooms, remote policy (household defaults +
-- per-device overrides) and a command queue with acknowledgements.

alter table public.devices
  add column room text check (char_length(room) <= 40),
  add column platform text check (platform in ('web', 'android', 'ios', 'desktop')),
  add column os_name text check (char_length(os_name) <= 40),
  add column os_version text check (char_length(os_version) <= 40),
  add column model text check (char_length(model) <= 80),
  add column battery_level smallint check (battery_level between 0 and 100),
  add column charging boolean,
  add column volume_level smallint check (volume_level between 0 and 100), -- as reported by the device
  add column muted boolean,
  add column brightness smallint check (brightness between 0 and 100),
  add column audio_output text check (char_length(audio_output) <= 80),
  add column audio_devices jsonb not null default '[]'::jsonb,
  add column capabilities jsonb not null default '{}'::jsonb,
  add column reported_at timestamptz,
  add column last_sync_at timestamptz,
  add column policy jsonb not null default '{}'::jsonb; -- per-device overrides (validated by the server)

grant update (room, policy) on public.devices to authenticated;

create table public.device_policies (
  household_id uuid primary key references public.households(id) on delete cascade,
  policy jsonb not null default '{}'::jsonb, -- household defaults for every device
  updated_at timestamptz not null default now(),
  updated_by_member uuid references public.members(id) on delete set null
);
alter table public.device_policies enable row level security;
create policy device_policies_select on public.device_policies for select to authenticated
  using (app.has_permission(household_id, 'devices', 'manage') or exists (select 1 from public.devices d where d.household_id = device_policies.household_id and d.auth_user_id = auth.uid() and d.revoked_at is null));
create policy device_policies_insert on public.device_policies for insert to authenticated with check (app.has_permission(household_id, 'devices', 'manage'));
create policy device_policies_update on public.device_policies for update to authenticated
  using (app.has_permission(household_id, 'devices', 'manage')) with check (app.has_permission(household_id, 'devices', 'manage'));
grant select on public.device_policies to authenticated;
grant insert (household_id, policy, updated_by_member) on public.device_policies to authenticated;
-- household_id is included because PostgREST upserts set every provided column; the policy still checks it.
grant update (household_id, policy, updated_by_member) on public.device_policies to authenticated;
grant all on public.device_policies to service_role;

-- Reported state from the device itself. Values outside range are rejected by checks.
create or replace function public.device_report(p_state jsonb)
returns table (device_id uuid, household_id uuid, refresh_requested_at timestamptz, revoked boolean, policy jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
begin
  select * into d from public.devices where auth_user_id = auth.uid();
  if not found then raise exception 'Not a device' using errcode = '42501'; end if;
  if d.revoked_at is null then
    update public.devices set
      last_seen_at = now(), reported_at = now(),
      app_version = coalesce(left(p_state->>'appVersion', 40), app_version),
      user_agent = coalesce(left(p_state->>'userAgent', 400), user_agent),
      platform = case when p_state->>'platform' in ('web', 'android', 'ios', 'desktop') then p_state->>'platform' else platform end,
      os_name = left(p_state->>'osName', 40), os_version = left(p_state->>'osVersion', 40), model = left(p_state->>'model', 80),
      battery_level = case when jsonb_typeof(p_state->'battery') = 'number' then greatest(0, least(100, round((p_state->>'battery')::numeric)))::smallint end,
      charging = case when jsonb_typeof(p_state->'charging') = 'boolean' then (p_state->>'charging')::boolean end,
      volume_level = case when jsonb_typeof(p_state->'volume') = 'number' then greatest(0, least(100, round((p_state->>'volume')::numeric)))::smallint end,
      muted = case when jsonb_typeof(p_state->'muted') = 'boolean' then (p_state->>'muted')::boolean end,
      brightness = case when jsonb_typeof(p_state->'brightness') = 'number' then greatest(0, least(100, round((p_state->>'brightness')::numeric)))::smallint end,
      audio_output = left(p_state->>'audioOutput', 80),
      audio_devices = case when jsonb_typeof(p_state->'audioDevices') = 'array' and jsonb_array_length(p_state->'audioDevices') <= 20 then p_state->'audioDevices' else '[]'::jsonb end,
      capabilities = case when jsonb_typeof(p_state->'capabilities') = 'object' and length((p_state->'capabilities')::text) <= 2000 then p_state->'capabilities' else '{}'::jsonb end,
      last_sync_at = case when jsonb_typeof(p_state->'lastSyncAt') = 'string' then least(now(), (p_state->>'lastSyncAt')::timestamptz) else last_sync_at end
    where id = d.id;
  end if;
  return query select d.id, d.household_id, d.refresh_requested_at, d.revoked_at is not null,
    jsonb_build_object('household', coalesce((select p.policy from public.device_policies p where p.household_id = d.household_id), '{}'::jsonb), 'device', d.policy);
end;
$$;

-- ---------------------------------------------------------------------------
-- Commands sent to a device (delivered by Realtime and on every heartbeat).
-- ---------------------------------------------------------------------------
create table public.device_commands (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  kind text not null check (kind in ('set_volume', 'mute', 'unmute', 'set_brightness', 'test_sound', 'speak', 'wake', 'reload', 'apply_policy', 'exit_kiosk')),
  payload jsonb not null default '{}'::jsonb check (length(payload::text) <= 4000),
  status text not null default 'pending' check (status in ('pending', 'delivered', 'done', 'failed', 'unsupported', 'expired')),
  result jsonb,
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz not null default now() + interval '10 minutes'
);
create index device_commands_device_idx on public.device_commands (device_id, status, created_at);

create or replace function app.is_device_user(p_device_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.devices where id = p_device_id and auth_user_id = auth.uid() and revoked_at is null);
$$;

alter table public.device_commands enable row level security;
create policy device_commands_select on public.device_commands for select to authenticated
  using (app.is_device_user(device_id) or app.has_permission(household_id, 'devices', 'manage'));
grant select on public.device_commands to authenticated;
grant all on public.device_commands to service_role;

create or replace function public.send_device_command(p_device_ids uuid[], p_kind text, p_payload jsonb default '{}'::jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  hh uuid;
  n int;
begin
  select household_id into hh from public.devices where id = p_device_ids[1];
  if hh is null or not app.has_permission(hh, 'devices', 'manage') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if exists (select 1 from unnest(p_device_ids) x where not exists (select 1 from public.devices where id = x and household_id = hh and revoked_at is null)) then
    raise exception 'Unknown device' using errcode = '22023';
  end if;
  if cardinality(p_device_ids) > 50 then raise exception 'Too many devices' using errcode = '22023'; end if;
  insert into public.device_commands (household_id, device_id, kind, payload, created_by_member)
  select hh, x, p_kind, coalesce(p_payload, '{}'::jsonb), app.acting_member_id(hh) from unnest(p_device_ids) x;
  get diagnostics n = row_count;
  perform app.audit(hh, 'device.command', 'device', array_to_string(p_device_ids, ','), jsonb_build_object('kind', p_kind, 'payload', p_payload));
  return n;
end;
$$;

-- The device reports progress: delivered -> done/failed/unsupported (with a result, e.g. the actual volume).
create or replace function public.ack_device_command(p_command_id uuid, p_status text, p_result jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.device_commands;
begin
  select * into c from public.device_commands where id = p_command_id for update;
  if not found or not app.is_device_user(c.device_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_status not in ('delivered', 'done', 'failed', 'unsupported') then raise exception 'Invalid status' using errcode = '22023'; end if;
  if c.status in ('done', 'failed', 'unsupported', 'expired') then return; end if; -- idempotent replays
  update public.device_commands set status = p_status, result = case when p_result is not null and length(p_result::text) <= 2000 then p_result else result end,
    delivered_at = coalesce(delivered_at, now()), completed_at = case when p_status <> 'delivered' then now() end
  where id = c.id;
end;
$$;

revoke execute on function public.device_report(jsonb), public.send_device_command(uuid[], text, jsonb), public.ack_device_command(uuid, text, jsonb) from public, anon;
grant execute on function public.device_report(jsonb), public.send_device_command(uuid[], text, jsonb), public.ack_device_command(uuid, text, jsonb) to authenticated;
grant execute on all functions in schema app to authenticated, service_role;
alter publication supabase_realtime add table public.device_commands, public.device_policies;

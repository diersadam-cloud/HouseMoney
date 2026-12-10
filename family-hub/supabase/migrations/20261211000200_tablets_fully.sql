-- Tablet management for an offline home network:
--  * clock skew, IP address and browser kind reported by each display (tablets can't reach internet time servers),
--  * Fully Kiosk Browser commands (screen off, restart Fully, reboot),
--  * optional server → tablet access to Fully's Remote Admin REST API (LAN only; credential encrypted).

alter table public.devices
  add column clock_skew_ms int,
  add column ip_address text check (char_length(ip_address) <= 64),
  add column browser text check (browser in ('fully', 'android-app', 'browser')),
  add column screen_on boolean;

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
      last_sync_at = case when jsonb_typeof(p_state->'lastSyncAt') = 'string' then least(now(), (p_state->>'lastSyncAt')::timestamptz) else last_sync_at end,
      -- Device clock minus server clock, measured by the display (sign: positive = tablet is ahead).
      clock_skew_ms = case when jsonb_typeof(p_state->'clockSkewMs') = 'number' then greatest(-2147483000, least(2147483000, round((p_state->>'clockSkewMs')::numeric)))::int else clock_skew_ms end,
      ip_address = case when p_state->>'ipAddress' ~ '^[0-9a-fA-F:.]{3,64}$' then p_state->>'ipAddress' else ip_address end,
      browser = case when p_state->>'browser' in ('fully', 'android-app', 'browser') then p_state->>'browser' else browser end,
      screen_on = case when jsonb_typeof(p_state->'screenOn') = 'boolean' then (p_state->>'screenOn')::boolean end
    where id = d.id;
  end if;
  return query select d.id, d.household_id, d.refresh_requested_at, d.revoked_at is not null,
    jsonb_build_object('household', coalesce((select p.policy from public.device_policies p where p.household_id = d.household_id), '{}'::jsonb), 'device', d.policy);
end;
$$;

alter table public.device_commands drop constraint if exists device_commands_kind_check;
alter table public.device_commands add constraint device_commands_kind_check
  check (kind in ('set_volume', 'mute', 'unmute', 'set_brightness', 'test_sound', 'speak', 'wake', 'sleep', 'reload', 'apply_policy', 'exit_kiosk', 'restart_app', 'reboot'));

-- Fully Kiosk Remote Admin (REST on the tablet, e.g. http://192.168.1.31:2323). The API token or
-- Remote Admin password is encrypted by the server (AAD = fully:<device id>) and never readable via the API.
create table public.device_remote_admin (
  device_id uuid primary key references public.devices(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  base_url text not null check (base_url ~ '^https?://[^/?#@]+$' and char_length(base_url) <= 200),
  auth_kind text not null check (auth_kind in ('token', 'password')),
  ciphertext text not null,
  last_status text check (last_status in ('ok', 'unreachable', 'auth_failed', 'error')),
  last_info jsonb not null default '{}'::jsonb,
  last_checked_at timestamptz,
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now()
);
alter table public.device_remote_admin enable row level security;
create policy device_remote_admin_select on public.device_remote_admin for select to authenticated
  using (app.has_permission(household_id, 'devices', 'manage'));
grant select (device_id, household_id, base_url, auth_kind, last_status, last_info, last_checked_at, last_error, created_at) on public.device_remote_admin to authenticated;
grant all on public.device_remote_admin to service_role;

insert into public.job_schedules (household_id, kind, interval_seconds) values (null, 'devices.fully_poll', 300) on conflict do nothing;

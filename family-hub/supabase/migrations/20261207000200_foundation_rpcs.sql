-- Foundation RPCs. All are SECURITY DEFINER with explicit authorization checks,
-- because they touch tables the API cannot reach directly (PINs, sessions, pairings).

-- Privileged internal operations set this transaction-local flag so guard triggers
-- allow them. It cannot be set through the Data API (set_config is not exposed).
create or replace function app.privileged() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.privileged_op', true), '') = 'on';
$$;

-- Re-define the guard to honor privileged operations.
create or replace function app.guard_member_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.member_role;
begin
  if auth.role() = 'service_role' or auth.uid() is null or app.privileged() then
    return coalesce(new, old);
  end if;
  r := app.role_in(coalesce(new.household_id, old.household_id));
  if tg_op = 'INSERT' then
    if new.role = 'owner' then
      raise exception 'Owners are created only with the household' using errcode = '42501';
    end if;
    if new.role = 'admin' and r is distinct from 'owner' then
      raise exception 'Only the owner can add administrators' using errcode = '42501';
    end if;
    if new.user_id is not null then
      raise exception 'Logins are linked through invitations' using errcode = '42501';
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.household_id <> old.household_id or new.user_id is distinct from old.user_id then
      raise exception 'Household and login links cannot be changed here' using errcode = '42501';
    end if;
    if new.role <> old.role then
      if old.role = 'owner' or new.role = 'owner' then
        raise exception 'Ownership is transferred with transfer_ownership()' using errcode = '42501';
      end if;
      if (old.role = 'admin' or new.role = 'admin') and r is distinct from 'owner' then
        raise exception 'Only the owner can grant or remove administrator access' using errcode = '42501';
      end if;
      if new.user_id is null and new.role = 'admin' then
        raise exception 'Administrators need a login' using errcode = '22023';
      end if;
    end if;
    if old.role = 'owner' and not new.is_active then
      raise exception 'The owner cannot be deactivated' using errcode = '42501';
    end if;
    return new;
  else
    if old.role = 'owner' then
      raise exception 'The owner cannot be removed' using errcode = '42501';
    end if;
    if old.role = 'admin' and r is distinct from 'owner' then
      raise exception 'Only the owner can remove administrators' using errcode = '42501';
    end if;
    return old;
  end if;
end;
$$;

create or replace function app.guard_self_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() = 'service_role' or auth.uid() is null or app.privileged() then
    return new;
  end if;
  if not app.has_permission(old.household_id, 'members', 'edit') then
    if new.role <> old.role or new.is_active <> old.is_active or new.sort_order <> old.sort_order then
      raise exception 'You can only edit your own profile details' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Household creation: household + owner member + default calendar + default layout
-- (calendar/layout seeding is completed by later migrations via app.seed_household()).
-- ---------------------------------------------------------------------------
create or replace function app.seed_household(hh uuid, owner_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Extended by later migrations (calendar, dashboard). Intentionally empty here.
  return;
end;
$$;

create or replace function public.create_household(
  p_name text,
  p_timezone text,
  p_owner_name text,
  p_owner_color text default '#7c8a6e'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  hh uuid;
  mid uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if exists (select 1 from public.devices where auth_user_id = auth.uid()) then
    raise exception 'Display devices cannot create households' using errcode = '42501';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;
  -- Personal-household guard: one owned household per login (commercial plans can lift this).
  if exists (select 1 from public.members where user_id = auth.uid() and role = 'owner') then
    raise exception 'You already own a household' using errcode = '23505';
  end if;
  perform set_config('app.privileged_op', 'on', true);
  insert into public.households (name, timezone) values (btrim(p_name), p_timezone) returning id into hh;
  insert into public.members (household_id, user_id, role, display_name, color, sort_order)
  values (hh, auth.uid(), 'owner', btrim(p_owner_name), coalesce(p_owner_color, '#7c8a6e'), 0)
  returning id into mid;
  perform app.seed_household(hh, mid);
  perform set_config('app.privileged_op', 'off', true);
  perform app.audit(hh, 'create', 'households', hh::text, jsonb_build_object('name', p_name));
  return hh;
end;
$$;

-- ---------------------------------------------------------------------------
-- PINs
-- ---------------------------------------------------------------------------
create or replace function public.set_member_pin(p_member_id uuid, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.members;
begin
  select * into m from public.members where id = p_member_id;
  if not found then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  -- You may set your own PIN; admins may set anyone's (except the owner's, unless they are the owner).
  if not (
    m.user_id = auth.uid()
    or (app.has_permission(m.household_id, 'members', 'manage') and (m.role <> 'owner' or app.role_in(m.household_id) = 'owner'))
  ) or (app.current_device()).id is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_pin is null then
    delete from public.member_pins where member_id = p_member_id;
  else
    if p_pin !~ '^[0-9]{4,8}$' then
      raise exception 'PIN must be 4 to 8 digits' using errcode = '22023';
    end if;
    insert into public.member_pins (member_id, pin_hash)
    values (p_member_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
    on conflict (member_id) do update set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();
  end if;
  perform app.audit(m.household_id, case when p_pin is null then 'clear_pin' else 'set_pin' end, 'members', m.id::text);
end;
$$;

-- Which members have a PIN (boolean only).
create or replace function public.members_with_pin(p_household_id uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select mp.member_id from public.member_pins mp
  join public.members m on m.id = mp.member_id
  where m.household_id = p_household_id and app.is_member(p_household_id);
$$;

-- Verifies a member PIN with lockout. Returns true/false; raises when locked.
create or replace function app.verify_pin(p_member_id uuid, p_pin text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  p public.member_pins;
begin
  select * into p from public.member_pins where member_id = p_member_id for update;
  if not found then
    return false;
  end if;
  if p.locked_until is not null and p.locked_until > now() then
    raise exception 'Too many attempts. Try again in a few minutes.' using errcode = '42501';
  end if;
  if p_pin is not null and p.pin_hash = extensions.crypt(p_pin, p.pin_hash) then
    update public.member_pins set failed_attempts = 0, locked_until = null where member_id = p_member_id;
    return true;
  end if;
  update public.member_pins
     set failed_attempts = failed_attempts + 1,
         locked_until = case when failed_attempts + 1 >= 5 then now() + interval '5 minutes' else null end
   where member_id = p_member_id;
  return false;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profile switching on a shared display. Returns a raw token ONCE; only its hash is stored.
-- Members with an adult/admin role must have a PIN. Child/teen/guest profiles need a PIN
-- only if one is set.
-- ---------------------------------------------------------------------------
create or replace function public.start_profile_session(p_member_id uuid, p_pin text default null)
returns table (token text, expires_at timestamptz, member_role public.member_role)
language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
  m public.members;
  has_pin boolean;
  ok boolean;
  raw text;
  ttl interval;
  exp timestamptz;
begin
  d := app.current_device();
  if d.id is null then
    raise exception 'Profile switching is only for paired displays' using errcode = '42501';
  end if;
  if not d.allow_profile_switching then
    raise exception 'Profile switching is turned off on this display' using errcode = '42501';
  end if;
  select * into m from public.members where id = p_member_id and household_id = d.household_id and is_active and kind = 'person';
  if not found then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  has_pin := exists (select 1 from public.member_pins where member_id = m.id);
  if app.is_adult_role(m.role) and not has_pin then
    raise exception 'Set a PIN for this profile before using it on a shared display' using errcode = '42501';
  end if;
  if has_pin then
    ok := app.verify_pin(m.id, p_pin);
    if not ok then
      perform app.audit(d.household_id, 'profile_pin_failed', 'members', m.id::text);
      return; -- empty result = wrong PIN (the failure count was persisted)
    end if;
  end if;
  -- One active profile session per device.
  update public.profile_sessions set ended_at = now() where device_id = d.id and ended_at is null;
  ttl := case when app.is_adult_role(m.role) then interval '10 minutes' else interval '60 minutes' end;
  exp := now() + ttl;
  raw := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.profile_sessions (device_id, member_id, token_hash, expires_at)
  values (d.id, m.id, encode(extensions.digest(raw, 'sha256'), 'hex'), exp);
  perform app.audit(d.household_id, 'profile_switch', 'members', m.id::text);
  return query select raw, exp, m.role;
end;
$$;

create or replace function public.end_profile_session() returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
begin
  d := app.current_device();
  if d.id is null then
    return;
  end if;
  update public.profile_sessions set ended_at = now() where device_id = d.id and ended_at is null;
end;
$$;

-- Extends the current session (activity) without re-entering the PIN, up to its original TTL.
create or replace function public.touch_profile_session() returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
  tok text;
  m public.members;
  exp timestamptz;
begin
  d := app.current_device();
  tok := app.request_profile_token();
  if d.id is null or tok is null then
    return null;
  end if;
  select mem.* into m from public.profile_sessions ps join public.members mem on mem.id = ps.member_id
   where ps.device_id = d.id and ps.token_hash = encode(extensions.digest(tok, 'sha256'), 'hex')
     and ps.ended_at is null and ps.expires_at > now();
  if not found then
    return null;
  end if;
  exp := now() + case when app.is_adult_role(m.role) then interval '10 minutes' else interval '60 minutes' end;
  update public.profile_sessions set expires_at = exp
   where device_id = d.id and token_hash = encode(extensions.digest(tok, 'sha256'), 'hex');
  return exp;
end;
$$;

-- ---------------------------------------------------------------------------
-- Device pairing
-- ---------------------------------------------------------------------------
create or replace function public.create_device_pairing(p_household_id uuid, p_device_name text, p_layout_id uuid default null)
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  raw text;
  exp timestamptz := now() + interval '15 minutes';
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i int;
  bytes bytea;
begin
  if not app.has_permission(p_household_id, 'devices', 'manage') or (app.current_device()).id is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_layout_id is not null and not exists (select 1 from public.dashboard_layouts where id = p_layout_id and household_id = p_household_id) then
    raise exception 'Unknown layout' using errcode = '22023';
  end if;
  bytes := extensions.gen_random_bytes(8);
  raw := '';
  for i in 0..7 loop
    raw := raw || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  insert into public.device_pairings (household_id, device_name, layout_id, code_hash, expires_at, created_by)
  values (p_household_id, btrim(p_device_name), p_layout_id, encode(extensions.digest(raw, 'sha256'), 'hex'), exp,
          app.acting_member_id(p_household_id));
  perform app.audit(p_household_id, 'create_pairing', 'device_pairings', null, jsonb_build_object('device_name', p_device_name));
  return query select raw, exp;
end;
$$;

-- Called by the server with the service role AFTER it created the device's auth user.
create or replace function public.claim_device_pairing(p_code text, p_auth_user_id uuid, p_user_agent text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p public.device_pairings;
  did uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.device_pairings
     set claimed_at = now()
   where code_hash = encode(extensions.digest(upper(btrim(p_code)), 'sha256'), 'hex')
     and claimed_at is null and expires_at > now()
  returning * into p;
  if not found then
    raise exception 'Pairing code is invalid or expired' using errcode = 'P0002';
  end if;
  insert into public.devices (household_id, auth_user_id, name, layout_id, created_by, user_agent)
  values (p.household_id, p_auth_user_id, p.device_name, p.layout_id, p.created_by, left(p_user_agent, 400))
  returning id into did;
  update public.device_pairings set device_id = did where id = p.id;
  return did;
end;
$$;

-- Pre-check (service role) so the server doesn't create an auth user for a bad code.
create or replace function public.pairing_code_valid(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.device_pairings
    where code_hash = encode(extensions.digest(upper(btrim(p_code)), 'sha256'), 'hex')
      and claimed_at is null and expires_at > now()
  ) and auth.role() = 'service_role';
$$;

create or replace function public.revoke_device(p_device_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
begin
  select * into d from public.devices where id = p_device_id;
  if not found or not app.has_permission(d.household_id, 'devices', 'manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.devices set revoked_at = now() where id = d.id and revoked_at is null;
  update public.profile_sessions set ended_at = now() where device_id = d.id and ended_at is null;
  return d.auth_user_id; -- server deletes this auth user (kills refresh tokens)
end;
$$;

create or replace function public.device_heartbeat(p_app_version text, p_user_agent text)
returns table (device_id uuid, refresh_requested_at timestamptz, revoked boolean)
language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
begin
  select * into d from public.devices where auth_user_id = auth.uid();
  if not found then
    raise exception 'Not a device' using errcode = '42501';
  end if;
  if d.revoked_at is null then
    update public.devices
       set last_seen_at = now(), app_version = left(p_app_version, 40), user_agent = left(p_user_agent, 400)
     where id = d.id;
  end if;
  return query select d.id, d.refresh_requested_at, d.revoked_at is not null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
create or replace function public.create_invitation(p_household_id uuid, p_role public.member_role, p_member_id uuid default null, p_email text default null)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  raw text := encode(extensions.gen_random_bytes(24), 'hex');
  exp timestamptz := now() + interval '7 days';
  target public.members;
begin
  if not app.has_permission(p_household_id, 'members', 'manage') or (app.current_device()).id is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_role = 'admin' and app.role_in(p_household_id) <> 'owner' then
    raise exception 'Only the owner can invite administrators' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'adult', 'teen', 'guest') then
    raise exception 'Invitations are for admin, adult, teen or guest logins' using errcode = '22023';
  end if;
  if p_member_id is not null then
    select * into target from public.members where id = p_member_id and household_id = p_household_id;
    if not found or target.user_id is not null or target.kind <> 'person' then
      raise exception 'That profile cannot receive a login' using errcode = '22023';
    end if;
  end if;
  insert into public.household_invitations (household_id, member_id, email, role, token_hash, expires_at, created_by)
  values (p_household_id, p_member_id, nullif(lower(btrim(p_email)), ''), p_role,
          encode(extensions.digest(raw, 'sha256'), 'hex'), exp, app.acting_member_id(p_household_id));
  perform app.audit(p_household_id, 'create_invitation', 'household_invitations', null, jsonb_build_object('role', p_role));
  return query select raw, exp;
end;
$$;

create or replace function public.invitation_preview(p_token text)
returns table (household_name text, role public.member_role, profile_name text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select h.name, i.role, m.display_name, i.expires_at
  from public.household_invitations i
  join public.households h on h.id = i.household_id
  left join public.members m on m.id = i.member_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    and auth.uid() is not null;
$$;

create or replace function public.accept_invitation(p_token text, p_display_name text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  i public.household_invitations;
  mid uuid;
begin
  if auth.uid() is null or (app.current_device()).id is not null then
    raise exception 'Sign in with your own account first' using errcode = '42501';
  end if;
  update public.household_invitations
     set accepted_at = now(), accepted_by = auth.uid()
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and accepted_at is null and revoked_at is null and expires_at > now()
  returning * into i;
  if not found then
    raise exception 'This invitation is invalid, used or expired' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.members where household_id = i.household_id and user_id = auth.uid()) then
    raise exception 'You are already a member of this household' using errcode = '23505';
  end if;
  perform set_config('app.privileged_op', 'on', true);
  if i.member_id is not null then
    update public.members set user_id = auth.uid(), role = i.role where id = i.member_id and user_id is null returning id into mid;
    if mid is null then
      raise exception 'That profile already has a login' using errcode = '23505';
    end if;
  else
    insert into public.members (household_id, user_id, role, display_name, sort_order)
    values (i.household_id, auth.uid(), i.role, coalesce(nullif(btrim(p_display_name), ''), 'New member'),
            (select coalesce(max(sort_order), 0) + 1 from public.members where household_id = i.household_id))
    returning id into mid;
  end if;
  perform set_config('app.privileged_op', 'off', true);
  perform app.audit(i.household_id, 'accept_invitation', 'members', mid::text, jsonb_build_object('role', i.role));
  return mid;
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  i public.household_invitations;
begin
  select * into i from public.household_invitations where id = p_invitation_id;
  if not found or not app.has_permission(i.household_id, 'members', 'manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.household_invitations set revoked_at = now() where id = i.id and accepted_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ownership transfer (owner only; target must be an active login in the household)
-- ---------------------------------------------------------------------------
create or replace function public.transfer_ownership(p_household_id uuid, p_new_owner_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  cur public.members;
  nxt public.members;
begin
  select * into cur from public.members where household_id = p_household_id and user_id = auth.uid() and role = 'owner';
  if not found or (app.current_device()).id is not null then
    raise exception 'Only the owner can transfer ownership' using errcode = '42501';
  end if;
  select * into nxt from public.members where id = p_new_owner_member_id and household_id = p_household_id and is_active and user_id is not null;
  if not found then
    raise exception 'The new owner needs an active login in this household' using errcode = '22023';
  end if;
  perform set_config('app.privileged_op', 'on', true);
  update public.members set role = 'admin' where id = cur.id;
  update public.members set role = 'owner' where id = nxt.id;
  perform set_config('app.privileged_op', 'off', true);
  perform app.audit(p_household_id, 'transfer_ownership', 'members', nxt.id::text);
end;
$$;

-- Caller context for the app shell.
create or replace function public.my_context()
returns table (household_id uuid, household_name text, member_id uuid, role public.member_role, device_id uuid, onboarding_completed boolean)
language sql stable security definer set search_path = '' as $$
  select h.id, h.name, app.acting_member_id(h.id), app.role_in(h.id), (app.current_device()).id, h.onboarding_completed_at is not null
  from public.households h
  where h.id in (select app.my_household_ids());
$$;

create or replace function public.my_permissions(p_household_id uuid)
returns table (module text, action text, allowed boolean)
language sql stable security definer set search_path = '' as $$
  select m.module, a.action, app.has_permission(p_household_id, m.module, a.action)
  from unnest(array['dashboard','calendar','members','devices','settings','integrations','notifications','weather','audit']) as m(module)
  cross join unnest(array['view','create','edit','delete','manage']) as a(action)
  where app.is_member(p_household_id);
$$;

create or replace function public.complete_onboarding(p_household_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_permission(p_household_id, 'settings', 'manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.households set onboarding_completed_at = coalesce(onboarding_completed_at, now()) where id = p_household_id;
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.create_household(text, text, text, text),
  public.set_member_pin(uuid, text),
  public.members_with_pin(uuid),
  public.start_profile_session(uuid, text),
  public.end_profile_session(),
  public.touch_profile_session(),
  public.create_device_pairing(uuid, text, uuid),
  public.revoke_device(uuid),
  public.device_heartbeat(text, text),
  public.create_invitation(uuid, public.member_role, uuid, text),
  public.invitation_preview(text),
  public.accept_invitation(text, text),
  public.revoke_invitation(uuid),
  public.transfer_ownership(uuid, uuid),
  public.my_context(),
  public.my_permissions(uuid),
  public.complete_onboarding(uuid)
to authenticated;
grant execute on function public.claim_device_pairing(text, uuid, text), public.pairing_code_valid(text) to service_role;
revoke execute on all functions in schema app from public, anon;

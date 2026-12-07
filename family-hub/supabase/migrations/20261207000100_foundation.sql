-- Family Hub AI — foundation: households, members, roles, permissions, devices,
-- profile sessions, invitations, audit log.
--
-- Authorization model (see ARCHITECTURE.md):
--   * Every principal is a Supabase auth user: people AND paired display devices.
--   * RLS is the authorization boundary. Server code uses the caller's session.
--   * On a shared display the acting family member comes from a short-lived,
--     PIN-verified profile session whose token is sent in the
--     `x-fh-profile` request header (PostgREST exposes request headers to SQL).
--   * Helper functions live in schema `app` (not exposed through the Data API).

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
grant usage on schema app to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('owner', 'admin', 'adult', 'teen', 'child', 'guest', 'display');
create type public.member_kind as enum ('person', 'pet');

-- ---------------------------------------------------------------------------
-- Households
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  timezone text not null default 'UTC',
  locale text not null default 'en-US',
  units text not null default 'imperial' check (units in ('imperial', 'metric')),
  address_line text check (char_length(address_line) <= 200),
  city text check (char_length(city) <= 100),
  region text check (char_length(region) <= 100),
  postal_code text check (char_length(postal_code) <= 20),
  country text check (char_length(country) <= 2),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  -- Appearance, modules and other validated settings (zod schema in src/lib/settings.ts).
  settings jsonb not null default '{}'::jsonb,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Members (family profiles). A member may or may not have a login.
-- ---------------------------------------------------------------------------
create table public.members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  kind public.member_kind not null default 'person',
  role public.member_role not null,
  display_name text not null check (char_length(display_name) between 1 and 60),
  color text not null default '#8a9a7b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  avatar_emoji text check (char_length(avatar_emoji) <= 16),
  photo_path text,
  birthday date,
  dietary_preferences text[] not null default '{}',
  allergies text[] not null default '{}',
  interests text[] not null default '{}',
  species text check (char_length(species) <= 40),
  notes text check (char_length(notes) <= 2000),
  accessibility jsonb not null default '{}'::jsonb,
  notification_prefs jsonb not null default '{}'::jsonb,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint members_display_role check (role <> 'display'),
  constraint members_pet_role check (kind = 'person' or (role = 'guest' and user_id is null)),
  unique (household_id, user_id)
);
create index members_household_idx on public.members (household_id);
create index members_user_idx on public.members (user_id) where user_id is not null;
create unique index members_one_owner on public.members (household_id) where role = 'owner';

-- PIN hashes are never readable through the API (no grants to authenticated).
create table public.member_pins (
  member_id uuid primary key references public.members(id) on delete cascade,
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Devices (paired displays). Each has its own auth user.
-- ---------------------------------------------------------------------------
create table public.dashboard_layouts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  orientation text not null default 'landscape' check (orientation in ('landscape', 'portrait', 'any')),
  columns int not null default 12 check (columns between 4 and 24),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, name)
);
create unique index dashboard_layouts_one_default on public.dashboard_layouts (household_id) where is_default;

create table public.dashboard_widgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  layout_id uuid not null references public.dashboard_layouts(id) on delete cascade,
  widget_type text not null check (widget_type ~ '^[a-z_]{2,40}$'),
  position int not null default 0,
  col_span int not null default 4 check (col_span between 1 and 24),
  row_span int not null default 2 check (row_span between 1 and 12),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index dashboard_widgets_layout_idx on public.dashboard_widgets (layout_id, position);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 60),
  device_type text not null default 'display' check (device_type in ('display', 'tablet', 'phone', 'computer', 'other')),
  layout_id uuid references public.dashboard_layouts(id) on delete set null,
  -- Kiosk behaviour (validated in src/lib/devices/settings.ts).
  settings jsonb not null default '{}'::jsonb,
  allow_profile_switching boolean not null default true,
  -- Highest role a PIN-verified profile session may reach on this device.
  max_profile_role public.member_role not null default 'admin',
  last_seen_at timestamptz,
  app_version text check (char_length(app_version) <= 40),
  user_agent text check (char_length(user_agent) <= 400),
  refresh_requested_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint devices_max_role check (max_profile_role not in ('owner', 'display'))
);
create index devices_household_idx on public.devices (household_id);

create table public.device_pairings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  device_name text not null check (char_length(device_name) between 1 and 60),
  layout_id uuid references public.dashboard_layouts(id) on delete set null,
  code_hash text not null unique,
  expires_at timestamptz not null,
  claimed_at timestamptz,
  device_id uuid references public.devices(id) on delete set null,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.profile_sessions (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create index profile_sessions_device_idx on public.profile_sessions (device_id, expires_at);

-- ---------------------------------------------------------------------------
-- Invitations (adult logins join an existing household)
-- ---------------------------------------------------------------------------
create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid references public.members(id) on delete cascade,
  email text check (char_length(email) <= 254),
  role public.member_role not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint invitations_role check (role in ('admin', 'adult', 'teen', 'guest'))
);
create index household_invitations_household_idx on public.household_invitations (household_id);

-- ---------------------------------------------------------------------------
-- Permissions: role defaults (code) → household role overrides → member overrides
-- ---------------------------------------------------------------------------
create table public.role_permissions (
  household_id uuid not null references public.households(id) on delete cascade,
  role public.member_role not null,
  module text not null check (module ~ '^[a-z_]{2,40}$'),
  action text not null check (action in ('view', 'create', 'edit', 'delete', 'manage')),
  allowed boolean not null,
  updated_at timestamptz not null default now(),
  primary key (household_id, role, module, action),
  constraint role_permissions_owner check (role <> 'owner')
);

create table public.member_permissions (
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  module text not null check (module ~ '^[a-z_]{2,40}$'),
  action text not null check (action in ('view', 'create', 'edit', 'delete', 'manage')),
  allowed boolean not null,
  updated_at timestamptz not null default now(),
  primary key (member_id, module, action)
);

-- ---------------------------------------------------------------------------
-- Audit log (append-only for application roles)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  household_id uuid references public.households(id) on delete cascade,
  actor_user_id uuid,
  actor_member_id uuid,
  actor_device_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_household_idx on public.audit_logs (household_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Actor resolution helpers
-- ---------------------------------------------------------------------------

-- Raw profile-session token from the current API request (if any).
create or replace function app.request_profile_token() returns text
language sql stable set search_path = '' as $$
  select nullif(
    coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-fh-profile',
    ''
  );
$$;

-- The non-revoked device the caller is authenticated as (null for people).
create or replace function app.current_device() returns public.devices
language sql stable security definer set search_path = '' as $$
  select d.* from public.devices d
  where d.auth_user_id = auth.uid() and d.revoked_at is null
  limit 1;
$$;

-- Acting member in household `hh`:
--   people → their own active membership;
--   devices → the member of a valid, unexpired profile session (if any).
create or replace function app.acting_member(hh uuid) returns public.members
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.members;
  d public.devices;
  tok text;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into m from public.members
   where household_id = hh and user_id = auth.uid() and is_active;
  if found then
    return m;
  end if;
  d := app.current_device();
  if d.id is null or d.household_id <> hh then
    return null;
  end if;
  tok := app.request_profile_token();
  if tok is null then
    return null;
  end if;
  select mem.* into m
    from public.profile_sessions ps
    join public.members mem on mem.id = ps.member_id
   where ps.device_id = d.id
     and ps.token_hash = encode(extensions.digest(tok, 'sha256'), 'hex')
     and ps.ended_at is null
     and ps.expires_at > now()
     and mem.household_id = hh
     and mem.is_active;
  return m;
end;
$$;

create or replace function app.acting_member_id(hh uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select (app.acting_member(hh)).id;
$$;

-- Role of the caller in household `hh`; 'display' for a device without a profile session.
create or replace function app.role_in(hh uuid) returns public.member_role
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.members;
  d public.devices;
  order_rank int;
  cap_rank int;
begin
  m := app.acting_member(hh);
  d := app.current_device();
  if m.id is not null then
    if d.id is not null and d.household_id = hh then
      -- Cap elevated roles on a shared device.
      order_rank := array_position(array['guest','child','teen','adult','admin','owner']::text[], m.role::text);
      cap_rank := array_position(array['guest','child','teen','adult','admin','owner']::text[], d.max_profile_role::text);
      if order_rank > cap_rank then
        return d.max_profile_role;
      end if;
    end if;
    return m.role;
  end if;
  if d.id is not null and d.household_id = hh then
    return 'display';
  end if;
  return null;
end;
$$;

create or replace function app.is_member(hh uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.role_in(hh) is not null;
$$;

create or replace function app.is_adult_role(r public.member_role) returns boolean
language sql immutable set search_path = '' as $$
  select r in ('owner', 'admin', 'adult');
$$;

create or replace function app.is_admin_role(r public.member_role) returns boolean
language sql immutable set search_path = '' as $$
  select r in ('owner', 'admin');
$$;

-- Built-in permission defaults. Mirror: src/lib/permissions/defaults.ts (tested for parity).
create or replace function app.default_permission(r public.member_role, module text, action text)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when r in ('owner', 'admin') then true
    when r = 'adult' then case module
      when 'dashboard' then action in ('view')
      when 'calendar' then action in ('view', 'create', 'edit', 'delete')
      when 'members' then action in ('view')
      when 'devices' then action in ('view')
      when 'integrations' then action in ('view', 'create')
      when 'notifications' then action in ('view', 'edit')
      when 'weather' then action in ('view')
      else false end
    when r = 'teen' then case module
      when 'dashboard' then action = 'view'
      when 'calendar' then action in ('view', 'create', 'edit')
      when 'members' then action = 'view'
      when 'notifications' then action in ('view', 'edit')
      when 'weather' then action = 'view'
      else false end
    when r = 'child' then case module
      when 'dashboard' then action = 'view'
      when 'calendar' then action = 'view'
      when 'members' then action = 'view'
      when 'notifications' then action = 'view'
      when 'weather' then action = 'view'
      else false end
    when r in ('guest', 'display') then case module
      when 'dashboard' then action = 'view'
      when 'calendar' then action = 'view'
      when 'members' then action = 'view'
      when 'weather' then action = 'view'
      else false end
    else false
  end;
$$;

-- Effective permission for the caller. Owners always have every permission.
create or replace function app.has_permission(hh uuid, module text, action text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  r public.member_role;
  mid uuid;
  v boolean;
begin
  r := app.role_in(hh);
  if r is null then
    return false;
  end if;
  if r = 'owner' then
    return true;
  end if;
  mid := app.acting_member_id(hh);
  if mid is not null then
    select allowed into v from public.member_permissions mp
     where mp.member_id = mid and mp.module = has_permission.module and mp.action = has_permission.action;
    if found then
      return v;
    end if;
  end if;
  select allowed into v from public.role_permissions rp
   where rp.household_id = hh and rp.role = r and rp.module = has_permission.module and rp.action = has_permission.action;
  if found then
    return v;
  end if;
  return app.default_permission(r, module, action);
end;
$$;

-- Households the caller belongs to (as a person or as a device).
create or replace function app.my_household_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select household_id from public.members where user_id = auth.uid() and is_active
  union
  select household_id from public.devices where auth_user_id = auth.uid() and revoked_at is null;
$$;

create or replace function app.audit(hh uuid, action text, entity_type text, entity_id text, details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (household_id, actor_user_id, actor_member_id, actor_device_id, action, entity_type, entity_id, details)
  values (hh, auth.uid(), case when hh is null then null else app.acting_member_id(hh) end, (app.current_device()).id,
          action, entity_type, entity_id, coalesce(details, '{}'::jsonb));
end;
$$;

grant execute on all functions in schema app to authenticated, service_role;

-- updated_at maintenance
create or replace function app.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger households_touch before update on public.households for each row execute function app.touch_updated_at();
create trigger members_touch before update on public.members for each row execute function app.touch_updated_at();
create trigger devices_touch before update on public.devices for each row execute function app.touch_updated_at();
create trigger layouts_touch before update on public.dashboard_layouts for each row execute function app.touch_updated_at();
create trigger widgets_touch before update on public.dashboard_widgets for each row execute function app.touch_updated_at();

-- Role/ownership guard: only admins change roles; nobody can create/transfer ownership
-- through plain updates (ownership transfer is a dedicated RPC).
create or replace function app.guard_member_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.member_role;
begin
  if auth.role() = 'service_role' or auth.uid() is null then
    return new;
  end if;
  r := app.role_in(coalesce(new.household_id, old.household_id));
  if tg_op = 'INSERT' then
    if new.role = 'owner' then
      raise exception 'Owners are created only with the household' using errcode = '42501';
    end if;
    if new.role = 'admin' and r <> 'owner' then
      raise exception 'Only the owner can add administrators' using errcode = '42501';
    end if;
    if new.user_id is not null then
      raise exception 'Logins are linked through invitations' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.household_id <> old.household_id or new.user_id is distinct from old.user_id then
      raise exception 'Household and login links cannot be changed here' using errcode = '42501';
    end if;
    if new.role <> old.role then
      if old.role = 'owner' or new.role = 'owner' then
        raise exception 'Ownership is transferred with transfer_ownership()' using errcode = '42501';
      end if;
      if (old.role = 'admin' or new.role = 'admin') and r <> 'owner' then
        raise exception 'Only the owner can grant or remove administrator access' using errcode = '42501';
      end if;
      if new.user_id is null and new.role in ('admin') then
        raise exception 'Administrators need a login' using errcode = '22023';
      end if;
    end if;
    if old.role = 'owner' and not new.is_active then
      raise exception 'The owner cannot be deactivated' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.role = 'owner' then
      raise exception 'The owner cannot be removed' using errcode = '42501';
    end if;
    if old.role = 'admin' and r <> 'owner' then
      raise exception 'Only the owner can remove administrators' using errcode = '42501';
    end if;
    return old;
  end if;
  return new;
end;
$$;
create trigger members_guard before insert or update or delete on public.members
  for each row execute function app.guard_member_changes();

-- Audit triggers for security-relevant tables.
create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  hh uuid;
  rec jsonb;
begin
  rec := to_jsonb(coalesce(new, old));
  hh := (rec ->> 'household_id')::uuid;
  perform app.audit(hh, lower(tg_op), tg_table_name, rec ->> coalesce(tg_argv[0], 'id'),
    case tg_table_name
      when 'members' then jsonb_build_object('role', rec ->> 'role', 'display_name', rec ->> 'display_name', 'is_active', rec ->> 'is_active')
      when 'devices' then jsonb_build_object('name', rec ->> 'name', 'revoked_at', rec ->> 'revoked_at', 'max_profile_role', rec ->> 'max_profile_role')
      when 'role_permissions' then jsonb_build_object('role', rec ->> 'role', 'module', rec ->> 'module', 'action', rec ->> 'action', 'allowed', rec ->> 'allowed')
      when 'member_permissions' then jsonb_build_object('member_id', rec ->> 'member_id', 'module', rec ->> 'module', 'action', rec ->> 'action', 'allowed', rec ->> 'allowed')
      else '{}'::jsonb end);
  return coalesce(new, old);
end;
$$;
create trigger members_audit after insert or update or delete on public.members for each row execute function app.audit_row();
create trigger devices_audit after insert or update or delete on public.devices for each row execute function app.audit_row();
create trigger role_permissions_audit after insert or update or delete on public.role_permissions for each row execute function app.audit_row('role');
create trigger member_permissions_audit after insert or update or delete on public.member_permissions for each row execute function app.audit_row('member_id');

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.member_pins enable row level security;
alter table public.dashboard_layouts enable row level security;
alter table public.dashboard_widgets enable row level security;
alter table public.devices enable row level security;
alter table public.device_pairings enable row level security;
alter table public.profile_sessions enable row level security;
alter table public.household_invitations enable row level security;
alter table public.role_permissions enable row level security;
alter table public.member_permissions enable row level security;
alter table public.audit_logs enable row level security;

create policy households_select on public.households for select to authenticated
  using (id in (select app.my_household_ids()));
create policy households_update on public.households for update to authenticated
  using (app.has_permission(id, 'settings', 'manage'))
  with check (app.has_permission(id, 'settings', 'manage'));

create policy members_select on public.members for select to authenticated
  using (app.has_permission(household_id, 'members', 'view'));
create policy members_insert on public.members for insert to authenticated
  with check (app.has_permission(household_id, 'members', 'create'));
create policy members_update on public.members for update to authenticated
  using (app.has_permission(household_id, 'members', 'edit') or user_id = auth.uid())
  with check (app.has_permission(household_id, 'members', 'edit') or user_id = auth.uid());
create policy members_delete on public.members for delete to authenticated
  using (app.has_permission(household_id, 'members', 'delete'));

-- member_pins: no policies → no API access. Managed by SECURITY DEFINER RPCs.

create policy layouts_select on public.dashboard_layouts for select to authenticated
  using (app.has_permission(household_id, 'dashboard', 'view'));
create policy layouts_write on public.dashboard_layouts for all to authenticated
  using (app.has_permission(household_id, 'dashboard', 'manage'))
  with check (app.has_permission(household_id, 'dashboard', 'manage'));

create policy widgets_select on public.dashboard_widgets for select to authenticated
  using (app.has_permission(household_id, 'dashboard', 'view'));
create policy widgets_write on public.dashboard_widgets for all to authenticated
  using (app.has_permission(household_id, 'dashboard', 'manage'))
  with check (
    app.has_permission(household_id, 'dashboard', 'manage')
    and exists (select 1 from public.dashboard_layouts l where l.id = layout_id and l.household_id = dashboard_widgets.household_id)
  );

create policy devices_select on public.devices for select to authenticated
  using (app.has_permission(household_id, 'devices', 'view') or auth_user_id = auth.uid());
create policy devices_update on public.devices for update to authenticated
  using (app.has_permission(household_id, 'devices', 'manage'))
  with check (app.has_permission(household_id, 'devices', 'manage'));
create policy devices_delete on public.devices for delete to authenticated
  using (app.has_permission(household_id, 'devices', 'manage'));

create policy pairings_select on public.device_pairings for select to authenticated
  using (app.has_permission(household_id, 'devices', 'manage'));

-- profile_sessions: no direct API access.

create policy invitations_select on public.household_invitations for select to authenticated
  using (app.has_permission(household_id, 'members', 'manage'));

create policy role_permissions_select on public.role_permissions for select to authenticated
  using (app.is_member(household_id));
create policy role_permissions_write on public.role_permissions for all to authenticated
  using (app.has_permission(household_id, 'settings', 'manage'))
  with check (app.has_permission(household_id, 'settings', 'manage'));

create policy member_permissions_select on public.member_permissions for select to authenticated
  using (app.has_permission(household_id, 'settings', 'manage') or member_id = app.acting_member_id(household_id));
create policy member_permissions_write on public.member_permissions for all to authenticated
  using (app.has_permission(household_id, 'settings', 'manage'))
  with check (
    app.has_permission(household_id, 'settings', 'manage')
    and exists (select 1 from public.members m where m.id = member_id and m.household_id = member_permissions.household_id and m.role <> 'owner')
  );

create policy audit_select on public.audit_logs for select to authenticated
  using (app.has_permission(household_id, 'audit', 'view'));

-- ---------------------------------------------------------------------------
-- Grants (Data API exposure is explicit: auto_expose_new_tables = false)
-- ---------------------------------------------------------------------------
grant select, update on public.households to authenticated;
grant select, insert, update, delete on public.members to authenticated;
grant select, insert, update, delete on public.dashboard_layouts, public.dashboard_widgets to authenticated;
grant select, update, delete on public.devices to authenticated;
grant select on public.device_pairings, public.household_invitations, public.audit_logs to authenticated;
grant select, insert, update, delete on public.role_permissions, public.member_permissions to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Column-level hardening: members can't rewrite their own role/household via the self-update policy.
revoke update on public.members from authenticated;
grant update (display_name, color, avatar_emoji, photo_path, birthday, dietary_preferences, allergies, interests,
              species, notes, accessibility, notification_prefs, sort_order, is_active, role)
  on public.members to authenticated;
revoke update on public.devices from authenticated;
grant update (name, device_type, layout_id, settings, allow_profile_switching, max_profile_role, refresh_requested_at)
  on public.devices to authenticated;
revoke update on public.households from authenticated;
grant update (name, timezone, locale, units, address_line, city, region, postal_code, country, latitude, longitude, settings)
  on public.households to authenticated;

-- A member editing their own profile may not change their own role or active flag.
create or replace function app.guard_self_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() = 'service_role' or auth.uid() is null then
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
create trigger members_self_guard before update on public.members for each row execute function app.guard_self_update();

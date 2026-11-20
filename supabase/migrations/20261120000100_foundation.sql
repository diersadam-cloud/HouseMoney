-- House Money — foundation: schemas, staff membership, permissions, audit, settings.
--
-- Access model summary (see ARCHITECTURE.md):
-- * Row-level security is enabled on every table in `public`.
-- * Data API roles (anon, authenticated) receive NO table privileges by default
--   (`auto_expose_new_tables = false` plus explicit revokes below). Each table
--   grants only what its policies intend.
-- * Staff authorization uses CURRENT rows in public.staff_members (so revocation
--   takes effect even for an older, unexpired access token) AND requires an
--   MFA-verified session (JWT claim aal = 'aal2') for every privileged operation.
-- * Helper functions live in schema `private`, which is not exposed by the Data API.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- Belt and braces: nothing in public is reachable unless granted explicitly.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.staff_role as enum ('owner', 'editor', 'reviewer');

-- ---------------------------------------------------------------------------
-- Staff membership (protected; never stored in user-editable auth metadata)
-- ---------------------------------------------------------------------------
create table public.staff_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (email = lower(email) and length(email) <= 320),
  display_name text not null check (length(display_name) between 1 and 120),
  role public.staff_role not null,
  -- Explicit capabilities. Holding the owner role does NOT imply mortgage expertise.
  can_publish boolean not null default false,
  can_review boolean not null default false,
  -- Required when can_review is true: the verified basis for review authority.
  review_qualification text check (review_qualification is null or length(review_qualification) <= 500),
  review_qualification_verified_at timestamptz,
  review_qualification_verified_by uuid references auth.users (id),
  active boolean not null default true,
  invited_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id),
  constraint staff_review_requires_verified_qualification check (
    not can_review or (review_qualification is not null and review_qualification_verified_at is not null)
  ),
  constraint staff_revoked_consistency check ((active and revoked_at is null) or (not active))
);
create unique index staff_members_email_key on public.staff_members (email);
alter table public.staff_members enable row level security;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function private.jwt_aal() returns text
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1')
$$;

-- Active staff row for the caller, regardless of MFA state.
create or replace function private.current_staff() returns public.staff_members
language sql stable security definer set search_path = '' as $$
  select s.* from public.staff_members s where s.user_id = auth.uid() and s.active
$$;

-- True when the caller is active staff AND the session has completed MFA (aal2).
create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_members s
    where s.user_id = auth.uid() and s.active
  ) and private.jwt_aal() = 'aal2'
$$;

-- Explicit permission model. Requires current active membership AND aal2.
create or replace function private.has_permission(p text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.staff_members;
begin
  if auth.uid() is null or private.jwt_aal() <> 'aal2' then
    return false;
  end if;
  select * into s from public.staff_members where user_id = auth.uid() and active;
  if not found then
    return false;
  end if;
  return case p
    when 'staff.view' then true
    when 'content.view' then true
    when 'content.edit' then s.role in ('owner', 'editor')
    when 'content.review' then s.can_review
    when 'content.publish' then s.can_publish
    when 'media.upload' then s.role in ('owner', 'editor')
    when 'assumptions.edit' then s.role in ('owner', 'editor')
    when 'assumptions.approve' then s.can_review
    when 'subscribers.view' then s.role = 'owner'
    when 'inquiries.view' then s.role in ('owner', 'editor')
    when 'inquiries.manage' then s.role in ('owner', 'editor')
    when 'sponsors.view' then s.role in ('owner', 'editor')
    when 'sponsors.manage' then s.role = 'owner'
    when 'reports.view' then true
    when 'outbox.view' then s.role = 'owner'
    when 'audit.view' then s.role = 'owner'
    when 'staff.manage' then s.role = 'owner'
    when 'settings.manage' then s.role = 'owner'
    else false
  end;
end;
$$;

grant execute on function private.jwt_aal() to anon, authenticated, service_role;
grant execute on function private.current_staff() to authenticated, service_role;
grant execute on function private.is_staff() to anon, authenticated, service_role;
grant execute on function private.has_permission(text) to anon, authenticated, service_role;

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger staff_members_touch before update on public.staff_members
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Audit events: append-only for every application role.
-- ---------------------------------------------------------------------------
create table public.audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid, -- null for system tasks
  actor_kind text not null default 'staff' check (actor_kind in ('staff', 'system')),
  action text not null check (length(action) <= 100),
  target_type text not null check (length(target_type) <= 60),
  target_id text,
  revision_id uuid,
  details jsonb not null default '{}'::jsonb check (pg_column_size(details) <= 8192)
);
create index audit_events_occurred_idx on public.audit_events (occurred_at desc);
create index audit_events_target_idx on public.audit_events (target_type, target_id);
alter table public.audit_events enable row level security;

create or replace function private.block_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'append-only table: % on % is not permitted', tg_op, tg_table_name
    using errcode = '42501';
end;
$$;

create trigger audit_events_append_only before update or delete on public.audit_events
  for each row execute function private.block_mutation();
create trigger audit_events_no_truncate before truncate on public.audit_events
  for each statement execute function private.block_mutation();

create or replace function private.write_audit(
  p_action text, p_target_type text, p_target_id text, p_revision_id uuid default null, p_details jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_events (actor_id, actor_kind, action, target_type, target_id, revision_id, details)
  values (auth.uid(), case when auth.uid() is null then 'system' else 'staff' end,
          p_action, p_target_type, p_target_id, p_revision_id, coalesce(p_details, '{}'::jsonb));
$$;
grant execute on function private.write_audit(text, text, text, uuid, jsonb) to authenticated, service_role;

create policy audit_select on public.audit_events for select to authenticated
  using (private.has_permission('audit.view'));
grant select on public.audit_events to authenticated;
revoke update, delete, truncate on public.audit_events from authenticated, anon, service_role;
grant select, insert on public.audit_events to service_role;

-- Allowlisted staff session events (sign-in, MFA enrollment) recorded by the app
-- using the caller's own identity.
create or replace function public.record_staff_event(p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_action not in ('auth.sign_in', 'auth.mfa_enrolled', 'auth.mfa_verified', 'auth.sign_out', 'auth.password_set') then
    raise exception 'unsupported audit action' using errcode = '22023';
  end if;
  if not exists (select 1 from public.staff_members where user_id = auth.uid()) then
    raise exception 'not staff' using errcode = '42501';
  end if;
  perform private.write_audit(p_action, 'staff_member', auth.uid()::text, null, '{}'::jsonb);
end;
$$;
revoke execute on function public.record_staff_event(text) from public, anon;
grant execute on function public.record_staff_event(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Staff policies & management functions
-- ---------------------------------------------------------------------------
create policy staff_select on public.staff_members for select to authenticated
  using (user_id = auth.uid() or private.has_permission('staff.view'));
grant select on public.staff_members to authenticated;
-- No insert/update/delete grants: staff rows change only through the functions below.

create or replace function public.staff_upsert_member(
  p_user_id uuid,
  p_email text,
  p_display_name text,
  p_role public.staff_role,
  p_can_publish boolean,
  p_can_review boolean,
  p_review_qualification text
) returns public.staff_members
language plpgsql security definer set search_path = '' as $$
declare
  existing public.staff_members;
  result public.staff_members;
begin
  if not private.has_permission('staff.manage') then
    raise exception 'permission denied: staff.manage' using errcode = '42501';
  end if;
  select * into existing from public.staff_members where user_id = p_user_id;
  if found and p_user_id = auth.uid() and (p_role <> existing.role) then
    raise exception 'owners cannot change their own role' using errcode = '42501';
  end if;
  if found and existing.role = 'owner' and p_role <> 'owner'
     and (select count(*) from public.staff_members where role = 'owner' and active) <= 1 then
    raise exception 'at least one active owner is required' using errcode = '23514';
  end if;

  insert into public.staff_members as s (
    user_id, email, display_name, role, can_publish, can_review, review_qualification,
    review_qualification_verified_at, review_qualification_verified_by, invited_by
  ) values (
    p_user_id, lower(p_email), p_display_name, p_role, p_can_publish, p_can_review,
    nullif(trim(p_review_qualification), ''),
    case when p_can_review then now() end,
    case when p_can_review then auth.uid() end,
    auth.uid()
  )
  on conflict (user_id) do update set
    display_name = excluded.display_name,
    role = excluded.role,
    can_publish = excluded.can_publish,
    can_review = excluded.can_review,
    review_qualification = excluded.review_qualification,
    review_qualification_verified_at = case
      when not excluded.can_review then null
      when s.review_qualification is distinct from excluded.review_qualification or not s.can_review then now()
      else s.review_qualification_verified_at end,
    review_qualification_verified_by = case
      when not excluded.can_review then null
      when s.review_qualification is distinct from excluded.review_qualification or not s.can_review then auth.uid()
      else s.review_qualification_verified_by end
  returning * into result;

  perform private.write_audit(
    case when existing.user_id is null then 'staff.added' else 'staff.updated' end,
    'staff_member', p_user_id::text, null,
    jsonb_build_object('role', p_role, 'can_publish', p_can_publish, 'can_review', p_can_review)
  );
  return result;
end;
$$;
revoke execute on function public.staff_upsert_member(uuid, text, text, public.staff_role, boolean, boolean, text) from public, anon;
grant execute on function public.staff_upsert_member(uuid, text, text, public.staff_role, boolean, boolean, text) to authenticated;

create or replace function public.staff_set_active(p_user_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target public.staff_members;
begin
  if not private.has_permission('staff.manage') then
    raise exception 'permission denied: staff.manage' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'staff cannot change their own access status' using errcode = '42501';
  end if;
  select * into target from public.staff_members where user_id = p_user_id for update;
  if not found then
    raise exception 'staff member not found' using errcode = 'P0002';
  end if;
  if not p_active and target.role = 'owner'
     and (select count(*) from public.staff_members where role = 'owner' and active) <= 1 then
    raise exception 'at least one active owner is required' using errcode = '23514';
  end if;
  update public.staff_members set
    active = p_active,
    revoked_at = case when p_active then null else now() end,
    revoked_by = case when p_active then null else auth.uid() end
  where user_id = p_user_id;
  perform private.write_audit(case when p_active then 'staff.reactivated' else 'staff.revoked' end,
    'staff_member', p_user_id::text, null, '{}'::jsonb);
end;
$$;
revoke execute on function public.staff_set_active(uuid, boolean) from public, anon;
grant execute on function public.staff_set_active(uuid, boolean) to authenticated;

-- Used by the server (as the caller) to check permissions for UI decisions.
create or replace function public.my_permissions() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p), '{}') from unnest(array[
    'staff.view','content.view','content.edit','content.review','content.publish','media.upload',
    'assumptions.edit','assumptions.approve','subscribers.view','inquiries.view','inquiries.manage',
    'sponsors.view','sponsors.manage','reports.view','outbox.view','audit.view','staff.manage','settings.manage'
  ]) as p where private.has_permission(p)
$$;
revoke execute on function public.my_permissions() from public, anon;
grant execute on function public.my_permissions() to authenticated;

-- ---------------------------------------------------------------------------
-- Site settings (owner-managed operational settings; NOT business identity,
-- which lives in validated deployment configuration).
-- ---------------------------------------------------------------------------
create table public.site_settings (
  key text primary key check (key ~ '^[a-z0-9_.]{1,64}$'),
  value jsonb not null check (pg_column_size(value) <= 16384),
  is_public boolean not null default false,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
create policy site_settings_public_read on public.site_settings for select to anon, authenticated
  using (is_public or private.has_permission('settings.manage'));
grant select on public.site_settings to anon, authenticated;
create policy site_settings_owner_write on public.site_settings for all to authenticated
  using (private.has_permission('settings.manage'))
  with check (private.has_permission('settings.manage'));
grant insert, update, delete on public.site_settings to authenticated;
create trigger site_settings_touch before update on public.site_settings
  for each row execute function private.touch_updated_at();

create or replace function private.audit_site_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_audit('settings.' || lower(tg_op), 'site_setting', coalesce(new.key, old.key), null, '{}'::jsonb);
  return coalesce(new, old);
end;
$$;
create trigger site_settings_audit after insert or update or delete on public.site_settings
  for each row execute function private.audit_site_settings();

grant select, insert, update, delete on public.staff_members to service_role;
grant select, insert, update, delete on public.site_settings to service_role;

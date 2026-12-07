-- Phase 2: new permission modules (intercom, lists, chores, meals) + intercom.
-- Displays are the "rooms" of the intercom: announcements and calls target displays.

-- ---------------------------------------------------------------------------
-- Permission defaults (mirrored in src/lib/permissions/defaults.ts; parity-tested)
-- ---------------------------------------------------------------------------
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
      when 'intercom' then action in ('view', 'create')
      when 'lists' then action in ('view', 'create', 'edit', 'delete')
      when 'chores' then action in ('view', 'create', 'edit', 'delete', 'manage')
      when 'meals' then action in ('view', 'create', 'edit', 'delete')
      else false end
    when r = 'teen' then case module
      when 'dashboard' then action = 'view'
      when 'calendar' then action in ('view', 'create', 'edit')
      when 'members' then action = 'view'
      when 'notifications' then action in ('view', 'edit')
      when 'weather' then action = 'view'
      when 'intercom' then action in ('view', 'create')
      when 'lists' then action in ('view', 'create', 'edit')
      when 'chores' then action in ('view', 'edit')
      when 'meals' then action in ('view', 'create', 'edit')
      else false end
    when r = 'child' then case module
      when 'dashboard' then action = 'view'
      when 'calendar' then action = 'view'
      when 'members' then action = 'view'
      when 'notifications' then action = 'view'
      when 'weather' then action = 'view'
      when 'intercom' then action in ('view', 'create')
      when 'lists' then action in ('view', 'edit')
      when 'chores' then action in ('view', 'edit')
      when 'meals' then action = 'view'
      else false end
    when r = 'guest' then case module
      when 'dashboard' then action = 'view'
      when 'calendar' then action = 'view'
      when 'members' then action = 'view'
      when 'weather' then action = 'view'
      when 'intercom' then action = 'view'
      when 'lists' then action = 'view'
      when 'meals' then action = 'view'
      else false end
    when r = 'display' then case module
      when 'dashboard' then action = 'view'
      when 'calendar' then action = 'view'
      when 'members' then action = 'view'
      when 'weather' then action = 'view'
      -- A shared screen can page another room and tick off lists/chores without a PIN.
      when 'intercom' then action in ('view', 'create')
      when 'lists' then action in ('view', 'edit')
      when 'chores' then action in ('view', 'edit')
      when 'meals' then action = 'view'
      else false end
    else false
  end;
$$;

create or replace function public.my_permissions(p_household_id uuid)
returns table (module text, action text, allowed boolean)
language sql stable security definer set search_path = '' as $$
  select m.module, a.action, app.has_permission(p_household_id, m.module, a.action)
  from unnest(array['dashboard','calendar','members','devices','settings','integrations','notifications','weather','audit','intercom','lists','chores','meals']) as m(module)
  cross join unnest(array['view','create','edit','delete','manage']) as a(action)
  where app.is_member(p_household_id);
$$;

-- ---------------------------------------------------------------------------
-- Display intercom options
-- ---------------------------------------------------------------------------
alter table public.devices
  add column intercom_enabled boolean not null default true,
  -- Drop-in: adults may open a call that connects without anyone answering. Off by default.
  add column allow_dropin boolean not null default false;
grant update (intercom_enabled, allow_dropin) on public.devices to authenticated;

-- ---------------------------------------------------------------------------
-- Announcements / messages
-- ---------------------------------------------------------------------------
create table public.intercom_messages (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  sender_member_id uuid references public.members(id) on delete set null,
  sender_device_id uuid references public.devices(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  speak boolean not null default true,
  target_all boolean not null default false,
  target_device_ids uuid[] not null default '{}',
  target_member_ids uuid[] not null default '{}',
  expires_at timestamptz not null default now() + interval '1 hour',
  created_at timestamptz not null default now(),
  constraint intercom_has_target check (target_all or cardinality(target_device_ids) > 0 or cardinality(target_member_ids) > 0)
);
create index intercom_messages_household_idx on public.intercom_messages (household_id, created_at desc);

create table public.intercom_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.intercom_messages(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid references public.members(id) on delete set null,
  device_id uuid references public.devices(id) on delete set null,
  reply text not null check (char_length(reply) between 1 and 80),
  created_at timestamptz not null default now()
);
create index intercom_replies_message_idx on public.intercom_replies (message_id);

-- Is the caller (login member, acting member, or display) an addressee/sender of the message?
create or replace function app.intercom_can_see(m public.intercom_messages) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  d public.devices;
  mine uuid[];
begin
  if not app.has_permission(m.household_id, 'intercom', 'view') then
    return false;
  end if;
  if m.target_all or app.has_permission(m.household_id, 'intercom', 'manage') then
    return true;
  end if;
  d := app.current_device();
  if d.id is not null and (d.id = m.sender_device_id or d.id = any (m.target_device_ids)) then
    return true;
  end if;
  select array_agg(x) into mine from (
    select id as x from public.members where household_id = m.household_id and user_id = auth.uid() and is_active
    union select app.acting_member_id(m.household_id)
  ) s where x is not null;
  return coalesce(m.sender_member_id = any (mine), false) or coalesce(m.target_member_ids && mine, false);
end;
$$;

alter table public.intercom_messages enable row level security;
alter table public.intercom_replies enable row level security;
create policy intercom_messages_select on public.intercom_messages for select to authenticated
  using (app.intercom_can_see(intercom_messages));
create policy intercom_replies_select on public.intercom_replies for select to authenticated
  using (exists (select 1 from public.intercom_messages m where m.id = message_id and app.intercom_can_see(m)));
grant select on public.intercom_messages, public.intercom_replies to authenticated;

create or replace function public.send_intercom_message(
  p_household_id uuid, p_body text, p_target_all boolean, p_device_ids uuid[], p_member_ids uuid[],
  p_priority text default 'normal', p_speak boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
  sender uuid;
  mid uuid;
  devs uuid[] := coalesce(p_device_ids, '{}');
  mems uuid[] := coalesce(p_member_ids, '{}');
begin
  if not app.has_permission(p_household_id, 'intercom', 'create') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_priority not in ('normal', 'urgent') then
    raise exception 'Invalid priority' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(devs) x where not exists (
      select 1 from public.devices where id = x and household_id = p_household_id and revoked_at is null and intercom_enabled)) then
    raise exception 'Unknown or unavailable room' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(mems) x where not exists (
      select 1 from public.members where id = x and household_id = p_household_id and is_active and kind = 'person')) then
    raise exception 'Unknown person' using errcode = '22023';
  end if;
  d := app.current_device();
  sender := app.acting_member_id(p_household_id);
  insert into public.intercom_messages (household_id, sender_member_id, sender_device_id, body, priority, speak, target_all, target_device_ids, target_member_ids)
  values (p_household_id, sender, case when d.household_id = p_household_id then d.id end, btrim(p_body), p_priority, coalesce(p_speak, true),
          coalesce(p_target_all, false), devs, mems)
  returning id into mid;
  -- People addressed directly also get a persistent in-app notification.
  insert into public.notifications (household_id, member_id, category, priority, title, body, link, dedupe_key, expires_at)
  select p_household_id, x, 'intercom', case when p_priority = 'urgent' then 'urgent' else 'normal' end,
         'Message from ' || coalesce((select display_name from public.members where id = sender), (select name from public.devices where id = d.id), 'Family Hub'),
         left(btrim(p_body), 2000), '/intercom', 'intercom:' || mid || ':' || x, now() + interval '2 days'
  from unnest(mems) x;
  return mid;
end;
$$;

create or replace function public.reply_intercom_message(p_message_id uuid, p_reply text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.intercom_messages;
  d public.devices;
begin
  select * into m from public.intercom_messages where id = p_message_id;
  if not found or not app.intercom_can_see(m) or not app.has_permission(m.household_id, 'intercom', 'create') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  d := app.current_device();
  insert into public.intercom_replies (message_id, household_id, member_id, device_id, reply)
  values (m.id, m.household_id, app.acting_member_id(m.household_id), case when d.household_id = m.household_id then d.id end, left(btrim(p_reply), 80));
end;
$$;

-- ---------------------------------------------------------------------------
-- Calls (WebRTC signalling through Postgres + Realtime; media is peer-to-peer)
-- ---------------------------------------------------------------------------
create table public.intercom_calls (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  caller_member_id uuid references public.members(id) on delete set null,
  caller_device_id uuid references public.devices(id) on delete set null,
  caller_user_id uuid not null,
  callee_device_id uuid not null references public.devices(id) on delete cascade,
  mode text not null default 'call' check (mode in ('call', 'dropin')),
  status text not null default 'ringing' check (status in ('ringing', 'active', 'ended', 'declined', 'missed', 'failed')),
  offer text check (char_length(offer) <= 20000),
  answer text check (char_length(answer) <= 20000),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz
);
create index intercom_calls_callee_idx on public.intercom_calls (callee_device_id, status);
create index intercom_calls_household_idx on public.intercom_calls (household_id, created_at desc);

-- Participants only. Uses auth.uid() directly (not the profile header) so Realtime,
-- which only carries the JWT, delivers rows to both ends.
create or replace function app.call_participant(c public.intercom_calls) returns boolean
language sql stable security definer set search_path = '' as $$
  select c.caller_user_id = auth.uid()
      or exists (select 1 from public.devices d where d.id = c.callee_device_id and d.auth_user_id = auth.uid() and d.revoked_at is null);
$$;

alter table public.intercom_calls enable row level security;
create policy intercom_calls_select on public.intercom_calls for select to authenticated
  using (app.call_participant(intercom_calls) or app.has_permission(household_id, 'intercom', 'manage'));
grant select on public.intercom_calls to authenticated;

create or replace function public.start_intercom_call(p_device_id uuid, p_mode text, p_offer text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target public.devices;
  me public.devices;
  caller uuid;
  r public.member_role;
  cid uuid;
begin
  select * into target from public.devices where id = p_device_id and revoked_at is null;
  if not found or not target.intercom_enabled then
    raise exception 'That room is not available' using errcode = '22023';
  end if;
  if not app.has_permission(target.household_id, 'intercom', 'create') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  me := app.current_device();
  if me.id = target.id then
    raise exception 'A display cannot call itself' using errcode = '22023';
  end if;
  if p_mode not in ('call', 'dropin') then
    raise exception 'Invalid mode' using errcode = '22023';
  end if;
  caller := app.acting_member_id(target.household_id);
  r := app.role_in(target.household_id);
  if p_mode = 'dropin' and (not target.allow_dropin or not app.is_adult_role(r) or caller is null) then
    raise exception 'Drop-in is not allowed for this room' using errcode = '42501';
  end if;
  if exists (select 1 from public.intercom_calls where callee_device_id = target.id and status in ('ringing', 'active') and created_at > now() - interval '2 hours') then
    raise exception 'That room is already on a call' using errcode = '55000';
  end if;
  insert into public.intercom_calls (household_id, caller_member_id, caller_device_id, caller_user_id, callee_device_id, mode, offer)
  values (target.household_id, caller, case when me.household_id = target.household_id then me.id end, auth.uid(), target.id, p_mode, p_offer)
  returning id into cid;
  perform app.audit(target.household_id, 'intercom.call_started', 'intercom_call', cid::text, jsonb_build_object('device', target.name, 'mode', p_mode));
  return cid;
end;
$$;

create or replace function public.answer_intercom_call(p_call_id uuid, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.intercom_calls;
begin
  select * into c from public.intercom_calls where id = p_call_id for update;
  if not found or not exists (select 1 from public.devices d where d.id = c.callee_device_id and d.auth_user_id = auth.uid() and d.revoked_at is null) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if c.status <> 'ringing' then
    raise exception 'The call has ended' using errcode = '55000';
  end if;
  update public.intercom_calls set status = 'active', answer = p_answer, answered_at = now() where id = c.id;
end;
$$;

create or replace function public.end_intercom_call(p_call_id uuid, p_status text default 'ended') returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.intercom_calls;
begin
  select * into c from public.intercom_calls where id = p_call_id for update;
  if not found or not app.call_participant(c) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_status not in ('ended', 'declined', 'missed', 'failed') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  if c.status in ('ringing', 'active') then
    update public.intercom_calls set status = p_status, ended_at = now() where id = c.id;
  end if;
end;
$$;

revoke execute on function public.send_intercom_message(uuid, text, boolean, uuid[], uuid[], text, boolean), public.reply_intercom_message(uuid, text),
  public.start_intercom_call(uuid, text, text), public.answer_intercom_call(uuid, text), public.end_intercom_call(uuid, text) from public, anon;
grant execute on function public.send_intercom_message(uuid, text, boolean, uuid[], uuid[], text, boolean), public.reply_intercom_message(uuid, text),
  public.start_intercom_call(uuid, text, text), public.answer_intercom_call(uuid, text), public.end_intercom_call(uuid, text) to authenticated;
grant execute on all functions in schema app to authenticated, service_role;

alter publication supabase_realtime add table public.intercom_messages, public.intercom_replies, public.intercom_calls;

-- Stale calls (a closed tab never hangs up) are closed by the cleanup job; also mark here.
insert into public.job_schedules (household_id, kind, interval_seconds) values (null, 'intercom.expire_calls', 120)
on conflict do nothing;

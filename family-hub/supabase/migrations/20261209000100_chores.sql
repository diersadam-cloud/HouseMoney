-- Chores, routines, points and rewards.
-- Permissions: chores:view see the board; chores:edit tick off your own chores and ask
-- for rewards (a display may tick off for the assignee); chores:create add/edit chores;
-- chores:delete delete chores; chores:manage approve, manage rewards, act for others.

create table public.chores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text check (char_length(description) <= 500),
  emoji text check (char_length(emoji) <= 8),
  points int not null default 1 check (points between 0 and 1000),
  assignee_member_id uuid references public.members(id) on delete cascade, -- null = anyone
  frequency text not null default 'daily' check (frequency in ('once', 'daily', 'weekly', 'monthly')),
  weekdays smallint[] not null default '{}' check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  start_date date not null default current_date,
  due_time time,
  requires_approval boolean not null default true,
  active boolean not null default true,
  position double precision not null default 0,
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chores_household_idx on public.chores (household_id, active);

create table public.chore_completions (
  id uuid primary key default gen_random_uuid(),
  chore_id uuid not null references public.chores(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade, -- who did it
  occurrence_date date not null,
  status text not null check (status in ('pending', 'approved', 'rejected')),
  points int not null check (points >= 0), -- snapshot at completion
  completed_at timestamptz not null default now(),
  marked_by_member uuid references public.members(id) on delete set null,
  marked_by_device uuid references public.devices(id) on delete set null,
  reviewed_by_member uuid references public.members(id) on delete set null,
  reviewed_at timestamptz
);
-- One live completion per chore per day (a rejected one can be redone).
create unique index chore_completions_once on public.chore_completions (chore_id, occurrence_date) where status <> 'rejected';
create index chore_completions_member_idx on public.chore_completions (household_id, member_id, status);

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  emoji text check (char_length(emoji) <= 8),
  cost int not null check (cost between 1 and 100000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  reward_id uuid not null references public.rewards(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  cost int not null check (cost >= 1),
  status text not null check (status in ('requested', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  reviewed_by_member uuid references public.members(id) on delete set null,
  reviewed_at timestamptz
);
create index reward_redemptions_member_idx on public.reward_redemptions (household_id, member_id, status);

-- Mirror of src/lib/chores/schedule.ts (parity tested).
create or replace function app.chore_due_on(p_frequency text, p_weekdays smallint[], p_start date, d date) returns boolean
language sql immutable set search_path = '' as $$
  select d >= p_start and case p_frequency
    when 'once' then d = p_start
    when 'daily' then true
    when 'weekly' then extract(dow from d)::smallint = any (p_weekdays)
    when 'monthly' then extract(day from d)::int = least(extract(day from p_start)::int,
      extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int)
    else false end;
$$;

create or replace function app.household_today(hh uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone (select timezone from public.households where id = hh))::date;
$$;

-- Points: approved completions minus approved or pending (held) redemptions.
create or replace function public.chore_points(p_household_id uuid)
returns table (member_id uuid, earned bigint, spent bigint, balance bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_permission(p_household_id, 'chores', 'view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select m.id,
      coalesce((select sum(c.points) from public.chore_completions c where c.member_id = m.id and c.status = 'approved'), 0)::bigint,
      coalesce((select sum(r.cost) from public.reward_redemptions r where r.member_id = m.id and r.status in ('requested', 'approved')), 0)::bigint,
      (coalesce((select sum(c.points) from public.chore_completions c where c.member_id = m.id and c.status = 'approved'), 0)
       - coalesce((select sum(r.cost) from public.reward_redemptions r where r.member_id = m.id and r.status in ('requested', 'approved')), 0))::bigint
    from public.members m
    where m.household_id = p_household_id and m.kind = 'person' and m.is_active and m.role <> 'display';
end;
$$;

create or replace function public.complete_chore(p_chore_id uuid, p_date date default null, p_member_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  c public.chores;
  me uuid;
  who uuid := p_member_id;
  d date;
  can_manage boolean;
  dev public.devices;
  st text;
  cid uuid;
begin
  select * into c from public.chores where id = p_chore_id;
  if not found or not app.has_permission(c.household_id, 'chores', 'edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not c.active then
    raise exception 'This chore is paused' using errcode = '22023';
  end if;
  d := coalesce(p_date, app.household_today(c.household_id));
  if d > app.household_today(c.household_id) or d < app.household_today(c.household_id) - 7 then
    raise exception 'Chores can be marked done for today or the past week only' using errcode = '22023';
  end if;
  if not app.chore_due_on(c.frequency, c.weekdays, c.start_date, d) then
    raise exception 'This chore isn''t due that day' using errcode = '22023';
  end if;
  me := app.acting_member_id(c.household_id);
  can_manage := app.has_permission(c.household_id, 'chores', 'manage');
  who := coalesce(who, c.assignee_member_id, me);
  if who is null then
    raise exception 'Choose who did it' using errcode = '22023';
  end if;
  if not exists (select 1 from public.members where id = who and household_id = c.household_id and kind = 'person' and is_active and role <> 'display') then
    raise exception 'Unknown person' using errcode = '22023';
  end if;
  if c.assignee_member_id is not null and not can_manage and (who <> c.assignee_member_id or (me is not null and me <> c.assignee_member_id)) then
    raise exception 'This chore is assigned to someone else' using errcode = '42501';
  end if;
  -- People mark their own chores; managers may mark anyone's; a shared display (no
  -- profile) may mark for the person, always subject to the chore's approval rule.
  if me is not null and who <> me and not can_manage then
    raise exception 'You can only mark your own chores' using errcode = '42501';
  end if;
  st := case when can_manage or not c.requires_approval then 'approved' else 'pending' end;
  dev := app.current_device();
  insert into public.chore_completions (chore_id, household_id, member_id, occurrence_date, status, points, marked_by_member, marked_by_device,
                                        reviewed_by_member, reviewed_at)
  values (c.id, c.household_id, who, d, st, c.points, me, case when dev.household_id = c.household_id then dev.id end,
          case when st = 'approved' and can_manage then me end, case when st = 'approved' and can_manage then now() end)
  returning id into cid;
  return cid;
exception when unique_violation then
  raise exception 'Already done for that day' using errcode = '23505';
end;
$$;

-- Undo: whoever is recorded as doing it (or the display that marked it) while pending; managers any time.
create or replace function public.undo_chore_completion(p_completion_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.chore_completions;
  dev public.devices;
begin
  select * into x from public.chore_completions where id = p_completion_id for update;
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
  dev := app.current_device();
  if not (app.has_permission(x.household_id, 'chores', 'manage')
          or (x.status = 'pending' and app.has_permission(x.household_id, 'chores', 'edit')
              and (x.member_id = app.acting_member_id(x.household_id) or (dev.id is not null and dev.id = x.marked_by_device)))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  delete from public.chore_completions where id = x.id;
end;
$$;

create or replace function public.review_chore_completion(p_completion_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.chore_completions;
begin
  select * into x from public.chore_completions where id = p_completion_id for update;
  if not found or not app.has_permission(x.household_id, 'chores', 'manage') or app.acting_member_id(x.household_id) is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if x.status <> 'pending' then
    raise exception 'Already reviewed' using errcode = '55000';
  end if;
  update public.chore_completions set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by_member = app.acting_member_id(x.household_id), reviewed_at = now() where id = x.id;
end;
$$;

create or replace function public.request_reward(p_reward_id uuid, p_member_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.rewards;
  me uuid;
  who uuid;
  can_manage boolean;
  bal bigint;
  rid uuid;
begin
  select * into r from public.rewards where id = p_reward_id;
  if not found or not r.active or not app.has_permission(r.household_id, 'chores', 'edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  me := app.acting_member_id(r.household_id);
  can_manage := app.has_permission(r.household_id, 'chores', 'manage');
  who := coalesce(p_member_id, me);
  if who is null or (who <> me and not can_manage) or me is null then
    raise exception 'Switch to your profile to ask for a reward' using errcode = '42501';
  end if;
  if not exists (select 1 from public.members where id = who and household_id = r.household_id and kind = 'person' and is_active) then
    raise exception 'Unknown person' using errcode = '22023';
  end if;
  -- Serialise balance checks per person so two requests can't overspend.
  perform pg_advisory_xact_lock(hashtextextended('chore_points:' || who::text, 0));
  select p.balance into bal from public.chore_points(r.household_id) p where p.member_id = who;
  if coalesce(bal, 0) < r.cost then
    raise exception 'Not enough points yet' using errcode = '22023';
  end if;
  insert into public.reward_redemptions (reward_id, household_id, member_id, cost, status, reviewed_by_member, reviewed_at)
  values (r.id, r.household_id, who, r.cost, case when can_manage then 'approved' else 'requested' end,
          case when can_manage then me end, case when can_manage then now() end)
  returning id into rid;
  return rid;
end;
$$;

create or replace function public.review_reward_redemption(p_redemption_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.reward_redemptions;
begin
  select * into x from public.reward_redemptions where id = p_redemption_id for update;
  if not found or not app.has_permission(x.household_id, 'chores', 'manage') or app.acting_member_id(x.household_id) is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if x.status <> 'requested' then
    raise exception 'Already reviewed' using errcode = '55000';
  end if;
  update public.reward_redemptions set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by_member = app.acting_member_id(x.household_id), reviewed_at = now() where id = x.id;
end;
$$;

create or replace function app.chores_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by_member := app.acting_member_id(new.household_id);
  else
    new.household_id := old.household_id;
    new.created_by_member := old.created_by_member;
    new.created_at := old.created_at;
  end if;
  if new.assignee_member_id is not null and not exists (
      select 1 from public.members where id = new.assignee_member_id and household_id = new.household_id and kind = 'person' and role <> 'display') then
    raise exception 'Unknown assignee' using errcode = '22023';
  end if;
  if new.frequency = 'weekly' and cardinality(new.weekdays) = 0 then
    raise exception 'Choose at least one day' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger chores_guard before insert or update on public.chores for each row execute function app.chores_guard();
create trigger rewards_touch before update on public.rewards for each row execute function app.touch_updated_at();

alter table public.chores enable row level security;
alter table public.chore_completions enable row level security;
alter table public.rewards enable row level security;
alter table public.reward_redemptions enable row level security;

create policy chores_select on public.chores for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
create policy chores_insert on public.chores for insert to authenticated with check (app.has_permission(household_id, 'chores', 'create'));
create policy chores_update on public.chores for update to authenticated
  using (app.has_permission(household_id, 'chores', 'create')) with check (app.has_permission(household_id, 'chores', 'create'));
create policy chores_delete on public.chores for delete to authenticated using (app.has_permission(household_id, 'chores', 'delete'));
create policy chore_completions_select on public.chore_completions for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
create policy rewards_select on public.rewards for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
create policy rewards_insert on public.rewards for insert to authenticated with check (app.has_permission(household_id, 'chores', 'manage'));
create policy rewards_update on public.rewards for update to authenticated
  using (app.has_permission(household_id, 'chores', 'manage')) with check (app.has_permission(household_id, 'chores', 'manage'));
create policy rewards_delete on public.rewards for delete to authenticated using (app.has_permission(household_id, 'chores', 'manage'));
create policy reward_redemptions_select on public.reward_redemptions for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));

grant select, delete on public.chores, public.rewards to authenticated;
grant select on public.chore_completions, public.reward_redemptions to authenticated;
grant insert (household_id, title, description, emoji, points, assignee_member_id, frequency, weekdays, start_date, due_time, requires_approval, active, position)
  on public.chores to authenticated;
grant update (title, description, emoji, points, assignee_member_id, frequency, weekdays, start_date, due_time, requires_approval, active, position)
  on public.chores to authenticated;
grant insert (household_id, title, emoji, cost, active) on public.rewards to authenticated;
grant update (title, emoji, cost, active) on public.rewards to authenticated;
grant all on public.chores, public.chore_completions, public.rewards, public.reward_redemptions to service_role;

revoke execute on function public.chore_points(uuid), public.complete_chore(uuid, date, uuid), public.undo_chore_completion(uuid),
  public.review_chore_completion(uuid, boolean), public.request_reward(uuid, uuid), public.review_reward_redemption(uuid, boolean) from public, anon;
grant execute on function public.chore_points(uuid), public.complete_chore(uuid, date, uuid), public.undo_chore_completion(uuid),
  public.review_chore_completion(uuid, boolean), public.request_reward(uuid, uuid), public.review_reward_redemption(uuid, boolean) to authenticated;
grant execute on all functions in schema app to authenticated, service_role;

alter publication supabase_realtime add table public.chores, public.chore_completions, public.rewards, public.reward_redemptions;

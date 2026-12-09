-- Routines: ordered picture-step checklists per person (e.g. "Morning"), ticked off daily.
-- Finishing every step earns the routine's bonus points (no approval needed; the steps
-- are the record). Uses the chores permission module.
create table public.routines (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  emoji text check (char_length(emoji) <= 8),
  time_of_day text not null default 'morning' check (time_of_day in ('morning', 'afternoon', 'evening', 'any')),
  weekdays smallint[] not null default '{0,1,2,3,4,5,6}' check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[] and cardinality(weekdays) > 0),
  bonus_points int not null default 0 check (bonus_points between 0 and 1000),
  active boolean not null default true,
  position double precision not null default 0,
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index routines_household_idx on public.routines (household_id, member_id);

create table public.routine_steps (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  emoji text check (char_length(emoji) <= 8),
  position smallint not null default 0
);
create index routine_steps_routine_idx on public.routine_steps (routine_id, position);

create table public.routine_step_checks (
  id uuid primary key default gen_random_uuid(),
  step_id uuid not null references public.routine_steps(id) on delete cascade,
  routine_id uuid not null references public.routines(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  date date not null,
  checked_at timestamptz not null default now(),
  marked_by_member uuid references public.members(id) on delete set null,
  marked_by_device uuid references public.devices(id) on delete set null,
  unique (step_id, date)
);
create index routine_step_checks_routine_idx on public.routine_step_checks (routine_id, date);

create table public.routine_completions (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  date date not null,
  points int not null check (points >= 0),
  completed_at timestamptz not null default now(),
  unique (routine_id, date)
);
create index routine_completions_member_idx on public.routine_completions (household_id, member_id);

create or replace function app.routines_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'routine_steps' then
    select household_id into new.household_id from public.routines where id = new.routine_id;
    if new.household_id is null then raise exception 'Unknown routine' using errcode = '22023'; end if;
    if tg_op = 'UPDATE' and new.routine_id <> old.routine_id then raise exception 'Steps can''t move between routines' using errcode = '22023'; end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_by_member := app.acting_member_id(new.household_id);
  else
    new.household_id := old.household_id;
    new.created_by_member := old.created_by_member;
    new.created_at := old.created_at;
  end if;
  if not exists (select 1 from public.members where id = new.member_id and household_id = new.household_id and kind = 'person' and role <> 'display') then
    raise exception 'Unknown person' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger routines_guard before insert or update on public.routines for each row execute function app.routines_guard();
create trigger routine_steps_guard before insert or update on public.routine_steps for each row execute function app.routines_guard();

-- Tick or untick a step for today. The routine's person, a manager, or a shared display
-- (no profile) may do it. Completing the last step records the bonus; unticking removes it.
create or replace function public.check_routine_step(p_step_id uuid, p_checked boolean default true)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  st public.routine_steps;
  r public.routines;
  me uuid;
  d date;
  dev public.devices;
  total int;
  done int;
begin
  select * into st from public.routine_steps where id = p_step_id;
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into r from public.routines where id = st.routine_id;
  if not app.has_permission(r.household_id, 'chores', 'edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  me := app.acting_member_id(r.household_id);
  if me is not null and me <> r.member_id and not app.has_permission(r.household_id, 'chores', 'manage') then
    raise exception 'This routine belongs to someone else' using errcode = '42501';
  end if;
  if not r.active then raise exception 'This routine is paused' using errcode = '22023'; end if;
  d := app.household_today(r.household_id);
  if not (extract(dow from d)::smallint = any (r.weekdays)) then
    raise exception 'This routine isn''t on today' using errcode = '22023';
  end if;
  dev := app.current_device();
  -- Serialise per routine/day so two screens can't double-award the bonus.
  perform pg_advisory_xact_lock(hashtextextended('routine:' || r.id::text || ':' || d::text, 0));
  if p_checked then
    insert into public.routine_step_checks (step_id, routine_id, household_id, date, marked_by_member, marked_by_device)
    values (st.id, r.id, r.household_id, d, me, case when dev.household_id = r.household_id then dev.id end)
    on conflict (step_id, date) do nothing;
  else
    delete from public.routine_step_checks where step_id = st.id and date = d;
  end if;
  select count(*) into total from public.routine_steps where routine_id = r.id;
  select count(*) into done from public.routine_step_checks c join public.routine_steps s on s.id = c.step_id where c.routine_id = r.id and c.date = d;
  if done >= total and total > 0 then
    insert into public.routine_completions (routine_id, household_id, member_id, date, points)
    values (r.id, r.household_id, r.member_id, d, r.bonus_points) on conflict (routine_id, date) do nothing;
    return true;
  end if;
  delete from public.routine_completions where routine_id = r.id and date = d;
  return false;
end;
$$;

-- Points now include routine bonuses.
create or replace function public.chore_points(p_household_id uuid)
returns table (member_id uuid, earned bigint, spent bigint, balance bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_permission(p_household_id, 'chores', 'view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    with e as (
      select m.id,
        coalesce((select sum(c.points) from public.chore_completions c where c.member_id = m.id and c.status = 'approved'), 0)
        + coalesce((select sum(rc.points) from public.routine_completions rc where rc.member_id = m.id), 0) as earned,
        coalesce((select sum(r.cost) from public.reward_redemptions r where r.member_id = m.id and r.status in ('requested', 'approved')), 0) as spent
      from public.members m
      where m.household_id = p_household_id and m.kind = 'person' and m.is_active and m.role <> 'display'
    )
    select e.id, e.earned::bigint, e.spent::bigint, (e.earned - e.spent)::bigint from e;
end;
$$;

alter table public.routines enable row level security;
alter table public.routine_steps enable row level security;
alter table public.routine_step_checks enable row level security;
alter table public.routine_completions enable row level security;
create policy routines_select on public.routines for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
create policy routines_insert on public.routines for insert to authenticated with check (app.has_permission(household_id, 'chores', 'create'));
create policy routines_update on public.routines for update to authenticated
  using (app.has_permission(household_id, 'chores', 'create')) with check (app.has_permission(household_id, 'chores', 'create'));
create policy routines_delete on public.routines for delete to authenticated using (app.has_permission(household_id, 'chores', 'delete'));
create policy routine_steps_select on public.routine_steps for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
create policy routine_steps_insert on public.routine_steps for insert to authenticated with check (app.has_permission(household_id, 'chores', 'create'));
create policy routine_steps_update on public.routine_steps for update to authenticated
  using (app.has_permission(household_id, 'chores', 'create')) with check (app.has_permission(household_id, 'chores', 'create'));
create policy routine_steps_delete on public.routine_steps for delete to authenticated using (app.has_permission(household_id, 'chores', 'create'));
create policy routine_step_checks_select on public.routine_step_checks for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
create policy routine_completions_select on public.routine_completions for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));

grant select, delete on public.routines, public.routine_steps to authenticated;
grant select on public.routine_step_checks, public.routine_completions to authenticated;
grant insert (household_id, member_id, title, emoji, time_of_day, weekdays, bonus_points, active, position) on public.routines to authenticated;
grant update (member_id, title, emoji, time_of_day, weekdays, bonus_points, active, position) on public.routines to authenticated;
grant insert (routine_id, household_id, title, emoji, position) on public.routine_steps to authenticated;
grant update (title, emoji, position) on public.routine_steps to authenticated;
grant all on public.routines, public.routine_steps, public.routine_step_checks, public.routine_completions to service_role;
revoke execute on function public.check_routine_step(uuid, boolean) from public, anon;
grant execute on function public.check_routine_step(uuid, boolean) to authenticated;
grant execute on all functions in schema app to authenticated, service_role;

alter publication supabase_realtime add table public.routines, public.routine_steps, public.routine_step_checks, public.routine_completions;

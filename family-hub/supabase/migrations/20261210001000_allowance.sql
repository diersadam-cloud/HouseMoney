-- Point adjustments (bonus/penalty/conversion) and an allowance ledger for money and
-- screen time. Only chores:manage (parents by default) writes; the family can read.
create table public.point_adjustments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  points int not null check (points between -100000 and 100000 and points <> 0),
  kind text not null check (kind in ('bonus', 'penalty', 'conversion')),
  reason text check (char_length(reason) <= 200),
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index point_adjustments_member_idx on public.point_adjustments (household_id, member_id);

create table public.allowance_settings (
  household_id uuid primary key references public.households(id) on delete cascade,
  money_per_point numeric(10,4) check (money_per_point between 0 and 1000),
  minutes_per_point numeric(8,2) check (minutes_per_point between 0 and 1440),
  updated_at timestamptz not null default now()
);

create table public.allowance_ledger (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  kind text not null check (kind in ('money', 'screen_time')),
  amount numeric(12,2) not null check (amount <> 0 and abs(amount) <= 1000000), -- money in currency units, screen time in minutes
  points int, -- set when this entry came from converting points
  note text check (char_length(note) <= 200),
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index allowance_ledger_member_idx on public.allowance_ledger (household_id, member_id, kind);

alter table public.point_adjustments enable row level security;
alter table public.allowance_settings enable row level security;
alter table public.allowance_ledger enable row level security;
create policy point_adjustments_select on public.point_adjustments for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
create policy allowance_settings_select on public.allowance_settings for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
create policy allowance_settings_write on public.allowance_settings for insert to authenticated with check (app.has_permission(household_id, 'chores', 'manage'));
create policy allowance_settings_update on public.allowance_settings for update to authenticated using (app.has_permission(household_id, 'chores', 'manage')) with check (app.has_permission(household_id, 'chores', 'manage'));
create policy allowance_ledger_select on public.allowance_ledger for select to authenticated using (app.has_permission(household_id, 'chores', 'view'));
grant select on public.point_adjustments, public.allowance_settings, public.allowance_ledger to authenticated;
grant insert (household_id, money_per_point, minutes_per_point), update (household_id, money_per_point, minutes_per_point) on public.allowance_settings to authenticated;
grant all on public.point_adjustments, public.allowance_settings, public.allowance_ledger to service_role;

-- Points: approved chores + routine bonuses + adjustments − rewards given or waiting.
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
        + coalesce((select sum(rc.points) from public.routine_completions rc where rc.member_id = m.id), 0)
        + coalesce((select sum(a.points) from public.point_adjustments a where a.member_id = m.id and a.points > 0), 0) as earned,
        coalesce((select sum(r.cost) from public.reward_redemptions r where r.member_id = m.id and r.status in ('requested', 'approved')), 0)
        - coalesce((select sum(a.points) from public.point_adjustments a where a.member_id = m.id and a.points < 0), 0) as spent
      from public.members m
      where m.household_id = p_household_id and m.kind = 'person' and m.is_active and m.role <> 'display'
    )
    select e.id, e.earned::bigint, e.spent::bigint, (e.earned - e.spent)::bigint from e;
end;
$$;

create or replace function app.require_points_manager(p_member_id uuid) returns public.members
language plpgsql security definer set search_path = '' as $$
declare m public.members;
begin
  select * into m from public.members where id = p_member_id and is_active and kind = 'person';
  if not found or not app.has_permission(m.household_id, 'chores', 'manage') or app.acting_member_id(m.household_id) is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return m;
end;
$$;

create or replace function public.adjust_points(p_member_id uuid, p_points int, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.members;
begin
  m := app.require_points_manager(p_member_id);
  if p_points = 0 then raise exception 'Choose a number of points' using errcode = '22023'; end if;
  insert into public.point_adjustments (household_id, member_id, points, kind, reason, created_by_member)
  values (m.household_id, m.id, p_points, case when p_points > 0 then 'bonus' else 'penalty' end, nullif(btrim(left(p_reason, 200)), ''), app.acting_member_id(m.household_id));
end;
$$;

-- Converts points into money or screen time at the household's rate (balance must cover it).
create or replace function public.convert_points(p_member_id uuid, p_points int, p_kind text)
returns numeric language plpgsql security definer set search_path = '' as $$
declare m public.members; s public.allowance_settings; rate numeric; bal bigint; amount numeric;
begin
  m := app.require_points_manager(p_member_id);
  if p_points <= 0 then raise exception 'Choose a number of points' using errcode = '22023'; end if;
  select * into s from public.allowance_settings where household_id = m.household_id;
  rate := case p_kind when 'money' then s.money_per_point when 'screen_time' then s.minutes_per_point end;
  if rate is null or rate <= 0 then raise exception 'Set the conversion rate first' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('chore_points:' || m.id::text, 0));
  select p.balance into bal from public.chore_points(m.household_id) p where p.member_id = m.id;
  if coalesce(bal, 0) < p_points then raise exception 'Not enough points' using errcode = '22023'; end if;
  amount := round(p_points * rate, 2);
  insert into public.point_adjustments (household_id, member_id, points, kind, reason, created_by_member)
  values (m.household_id, m.id, -p_points, 'conversion', case p_kind when 'money' then 'Converted to allowance' else 'Converted to screen time' end, app.acting_member_id(m.household_id));
  insert into public.allowance_ledger (household_id, member_id, kind, amount, points, note, created_by_member)
  values (m.household_id, m.id, p_kind, amount, p_points, 'From ' || p_points || ' points', app.acting_member_id(m.household_id));
  return amount;
end;
$$;

-- Records allowance paid out / screen time used (negative) or added directly (positive).
create or replace function public.record_allowance(p_member_id uuid, p_kind text, p_amount numeric, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.members;
begin
  m := app.require_points_manager(p_member_id);
  if p_kind not in ('money', 'screen_time') or p_amount = 0 then raise exception 'Invalid entry' using errcode = '22023'; end if;
  insert into public.allowance_ledger (household_id, member_id, kind, amount, note, created_by_member)
  values (m.household_id, m.id, p_kind, round(p_amount, 2), nullif(btrim(left(p_note, 200)), ''), app.acting_member_id(m.household_id));
end;
$$;

revoke execute on function public.adjust_points(uuid, int, text), public.convert_points(uuid, int, text), public.record_allowance(uuid, text, numeric, text) from public, anon;
grant execute on function public.adjust_points(uuid, int, text), public.convert_points(uuid, int, text), public.record_allowance(uuid, text, numeric, text) to authenticated;
grant execute on all functions in schema app to authenticated, service_role;
alter publication supabase_realtime add table public.point_adjustments, public.allowance_ledger;

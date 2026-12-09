-- New permission modules: home (maintenance, documents, warranties), photos, smarthome
-- (view = see devices, edit = control them, manage = connect/configure), assistant.
-- Mirror: src/lib/permissions/defaults.ts (parity test).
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
      when 'home' then action in ('view', 'create', 'edit', 'delete')
      when 'photos' then action in ('view', 'create', 'delete')
      when 'smarthome' then action in ('view', 'edit')
      when 'assistant' then action in ('view', 'create')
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
      when 'home' then action = 'view'
      when 'photos' then action in ('view', 'create')
      when 'smarthome' then action in ('view', 'edit')
      when 'assistant' then action in ('view', 'create')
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
      when 'photos' then action = 'view'
      when 'smarthome' then action = 'view'
      else false end
    when r = 'guest' then case module
      when 'dashboard' then action = 'view'
      when 'calendar' then action = 'view'
      when 'members' then action = 'view'
      when 'weather' then action = 'view'
      when 'intercom' then action = 'view'
      when 'lists' then action = 'view'
      when 'meals' then action = 'view'
      when 'photos' then action = 'view'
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
      when 'home' then action = 'view'
      when 'photos' then action = 'view'
      when 'smarthome' then action in ('view', 'edit')
      else false end
    else false
  end;
$$;

create or replace function public.my_permissions(p_household_id uuid)
returns table (module text, action text, allowed boolean)
language sql stable security definer set search_path = '' as $$
  select m.module, a.action, app.has_permission(p_household_id, m.module, a.action)
  from unnest(array['dashboard','calendar','members','devices','settings','integrations','notifications','weather','audit','intercom','lists','chores','meals','home','photos','smarthome','assistant']) as m(module)
  cross join unnest(array['view','create','edit','delete','manage']) as a(action)
  where app.is_member(p_household_id);
$$;

-- ---------------------------------------------------------------------------
-- Home maintenance
-- ---------------------------------------------------------------------------
create table public.maintenance_tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  notes text check (char_length(notes) <= 2000),
  area text check (char_length(area) <= 40),
  interval_days int check (interval_days between 1 and 3650), -- null = one-off
  next_due date not null,
  remind_days_before int not null default 3 check (remind_days_before between 0 and 60),
  assignee_member_id uuid references public.members(id) on delete set null,
  active boolean not null default true,
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index maintenance_tasks_due_idx on public.maintenance_tasks (household_id, next_due) where active;

create table public.maintenance_logs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.maintenance_tasks(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  done_on date not null,
  done_by_member uuid references public.members(id) on delete set null,
  notes text check (char_length(notes) <= 1000),
  cost_cents int check (cost_cents between 0 and 100000000),
  created_at timestamptz not null default now()
);
create index maintenance_logs_task_idx on public.maintenance_logs (task_id, done_on desc);

create or replace function app.maintenance_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by_member := app.acting_member_id(new.household_id);
  else
    new.household_id := old.household_id;
    new.created_by_member := old.created_by_member;
    new.created_at := old.created_at;
  end if;
  if new.assignee_member_id is not null and not exists (select 1 from public.members where id = new.assignee_member_id and household_id = new.household_id and kind = 'person' and role <> 'display') then
    raise exception 'Unknown person' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger maintenance_tasks_guard before insert or update on public.maintenance_tasks for each row execute function app.maintenance_guard();

-- Marks a task done: logs it and moves the next due date on (one-off tasks finish).
create or replace function public.complete_maintenance(p_task_id uuid, p_done_on date default null, p_notes text default null, p_cost_cents int default null)
returns date language plpgsql security definer set search_path = '' as $$
declare
  t public.maintenance_tasks;
  d date;
  nxt date;
begin
  select * into t from public.maintenance_tasks where id = p_task_id for update;
  if not found or not app.has_permission(t.household_id, 'home', 'edit') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  d := coalesce(p_done_on, app.household_today(t.household_id));
  if d > app.household_today(t.household_id) then raise exception 'That date is in the future' using errcode = '22023'; end if;
  insert into public.maintenance_logs (task_id, household_id, done_on, done_by_member, notes, cost_cents)
  values (t.id, t.household_id, d, app.acting_member_id(t.household_id), nullif(btrim(left(p_notes, 1000)), ''), p_cost_cents);
  if t.interval_days is null then
    update public.maintenance_tasks set active = false where id = t.id;
    return null;
  end if;
  nxt := d + t.interval_days;
  update public.maintenance_tasks set next_due = nxt where id = t.id;
  return nxt;
end;
$$;

alter table public.maintenance_tasks enable row level security;
alter table public.maintenance_logs enable row level security;
create policy maintenance_tasks_select on public.maintenance_tasks for select to authenticated using (app.has_permission(household_id, 'home', 'view'));
create policy maintenance_tasks_insert on public.maintenance_tasks for insert to authenticated with check (app.has_permission(household_id, 'home', 'create'));
create policy maintenance_tasks_update on public.maintenance_tasks for update to authenticated
  using (app.has_permission(household_id, 'home', 'edit')) with check (app.has_permission(household_id, 'home', 'edit'));
create policy maintenance_tasks_delete on public.maintenance_tasks for delete to authenticated using (app.has_permission(household_id, 'home', 'delete'));
create policy maintenance_logs_select on public.maintenance_logs for select to authenticated using (app.has_permission(household_id, 'home', 'view'));
create policy maintenance_logs_delete on public.maintenance_logs for delete to authenticated using (app.has_permission(household_id, 'home', 'delete'));

grant select, delete on public.maintenance_tasks, public.maintenance_logs to authenticated;
grant insert (household_id, title, notes, area, interval_days, next_due, remind_days_before, assignee_member_id, active) on public.maintenance_tasks to authenticated;
grant update (title, notes, area, interval_days, next_due, remind_days_before, assignee_member_id, active) on public.maintenance_tasks to authenticated;
grant all on public.maintenance_tasks, public.maintenance_logs to service_role;
revoke execute on function public.complete_maintenance(uuid, date, text, int) from public, anon;
grant execute on function public.complete_maintenance(uuid, date, text, int) to authenticated;
grant execute on all functions in schema app to authenticated, service_role;

alter publication supabase_realtime add table public.maintenance_tasks, public.maintenance_logs;
insert into public.job_schedules (household_id, kind, interval_seconds) values (null, 'maintenance.reminders', 3600) on conflict do nothing;

-- Called by the worker (service role only). One notification per task, due date and person;
-- a second, "overdue" one once the due date has passed.
create or replace function public.run_maintenance_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  with due as (
    select t.*, app.household_today(t.household_id) as today from public.maintenance_tasks t where t.active
  ), targets as (
    select d.id as task_id, d.household_id, d.title, d.next_due, d.today, m.id as member_id
    from due d
    join public.members m on m.household_id = d.household_id and m.is_active and m.kind = 'person'
      and (m.id = d.assignee_member_id or (d.assignee_member_id is null and m.user_id is not null and app.member_has_permission(m.id, 'home', 'edit')))
    where d.next_due - d.remind_days_before <= d.today
  ), ins as (
    insert into public.notifications (household_id, member_id, category, priority, title, body, link, dedupe_key, expires_at)
    select household_id, member_id, 'maintenance', case when next_due < today then 'high' else 'normal' end,
      case when next_due < today then 'Overdue: ' || title when next_due = today then 'Due today: ' || title else 'Coming up: ' || title end,
      'Due ' || to_char(next_due, 'Dy, Mon FMDD') || '. Mark it done in House care when it''s finished.', '/house',
      'maintenance:' || task_id || ':' || next_due || ':' || member_id || case when next_due < today then ':overdue' else '' end,
      now() + interval '7 days'
    from targets
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end;
$$;
revoke execute on function public.run_maintenance_reminders() from public, anon, authenticated;
grant execute on function public.run_maintenance_reminders() to service_role;

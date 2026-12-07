-- Shared lists (to-do and grocery). Visibility mirrors calendars:
-- household (everyone with lists:view), adults (owner/admin/adult), private (owner only).
create table public.lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null default 'todo' check (kind in ('todo', 'grocery')),
  visibility text not null default 'household' check (visibility in ('household', 'adults', 'private')),
  owner_member_id uuid references public.members(id) on delete cascade,
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  position double precision not null default 0,
  archived_at timestamptz,
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lists_private_owner check (visibility <> 'private' or owner_member_id is not null)
);
create index lists_household_idx on public.lists (household_id, position);

create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  notes text check (char_length(notes) <= 1000),
  quantity text check (char_length(quantity) <= 40),
  category text check (char_length(category) <= 40),
  assignee_member_id uuid references public.members(id) on delete set null,
  due_date date,
  done_at timestamptz,
  done_by_member uuid references public.members(id) on delete set null,
  position double precision not null default 0,
  source text check (char_length(source) <= 80), -- e.g. 'meal:<id>' when added from the meal planner
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index list_items_list_idx on public.list_items (list_id, done_at, position);

create or replace function app.list_visible(l public.lists) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_permission(l.household_id, 'lists', 'view') then
    return false;
  end if;
  return case l.visibility
    when 'household' then true
    when 'adults' then app.is_adult_role(app.role_in(l.household_id))
    else l.owner_member_id = app.acting_member_id(l.household_id)
  end;
end;
$$;

create or replace function app.list_visible_id(p_list_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app.list_visible(l) from public.lists l where l.id = p_list_id), false);
$$;

-- Renaming, sharing and archiving a list: its owner, or anyone with lists:delete.
create or replace function app.can_manage_list(l public.lists) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.list_visible(l) and (
    (l.owner_member_id is not null and l.owner_member_id = app.acting_member_id(l.household_id))
    or app.has_permission(l.household_id, 'lists', 'delete'));
$$;

create or replace function app.lists_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.acting_member_id(new.household_id);
begin
  if tg_op = 'INSERT' then
    new.created_by_member := me;
    -- Private lists belong to whoever creates them.
    if new.visibility = 'private' then new.owner_member_id := me; end if;
    if new.owner_member_id is null then new.owner_member_id := me; end if;
  else
    new.household_id := old.household_id;
    new.created_by_member := old.created_by_member;
    new.created_at := old.created_at;
    -- Only the owner may make someone else's list private to themselves.
    if new.owner_member_id is distinct from old.owner_member_id and not app.is_admin_role(app.role_in(old.household_id)) then
      raise exception 'Only an administrator can change who owns a list' using errcode = '42501';
    end if;
    if new.visibility = 'private' and new.owner_member_id is distinct from me and not app.is_admin_role(app.role_in(old.household_id)) then
      raise exception 'You can only make your own lists private' using errcode = '42501';
    end if;
  end if;
  if new.owner_member_id is not null and not exists (
      select 1 from public.members where id = new.owner_member_id and household_id = new.household_id and kind = 'person') then
    raise exception 'Unknown owner' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger lists_guard before insert or update on public.lists for each row execute function app.lists_guard();

create or replace function app.list_items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid;
begin
  select household_id into new.household_id from public.lists where id = new.list_id;
  if new.household_id is null then
    raise exception 'Unknown list' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' and new.list_id <> old.list_id and not app.list_visible_id(new.list_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  me := app.acting_member_id(new.household_id);
  if tg_op = 'INSERT' then
    new.created_by_member := me;
    new.done_by_member := case when new.done_at is not null then me end;
  else
    new.created_by_member := old.created_by_member;
    new.created_at := old.created_at;
    if new.done_at is null then
      new.done_by_member := null;
    elsif old.done_at is null then
      new.done_by_member := me;
    else
      new.done_by_member := old.done_by_member;
    end if;
  end if;
  if new.assignee_member_id is not null and not exists (
      select 1 from public.members where id = new.assignee_member_id and household_id = new.household_id and kind = 'person' and is_active) then
    raise exception 'Unknown assignee' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger list_items_guard before insert or update on public.list_items for each row execute function app.list_items_guard();

alter table public.lists enable row level security;
alter table public.list_items enable row level security;

create policy lists_select on public.lists for select to authenticated using (app.list_visible(lists));
create policy lists_insert on public.lists for insert to authenticated
  with check (app.has_permission(household_id, 'lists', 'create') and app.acting_member_id(household_id) is not null);
create policy lists_update on public.lists for update to authenticated
  using (app.can_manage_list(lists)) with check (app.list_visible(lists) or owner_member_id = app.acting_member_id(household_id));
create policy lists_delete on public.lists for delete to authenticated using (app.can_manage_list(lists));

create policy list_items_select on public.list_items for select to authenticated using (app.list_visible_id(list_id));
create policy list_items_insert on public.list_items for insert to authenticated
  with check (app.list_visible_id(list_id) and app.has_permission(household_id, 'lists', 'edit'));
create policy list_items_update on public.list_items for update to authenticated
  using (app.list_visible_id(list_id) and app.has_permission(household_id, 'lists', 'edit'))
  with check (app.list_visible_id(list_id));
create policy list_items_delete on public.list_items for delete to authenticated
  using (app.list_visible_id(list_id) and app.has_permission(household_id, 'lists', 'edit'));

grant select, delete on public.lists, public.list_items to authenticated;
grant insert (household_id, name, kind, visibility, owner_member_id, color, position) on public.lists to authenticated;
grant update (name, kind, visibility, owner_member_id, color, position, archived_at) on public.lists to authenticated;
grant insert (list_id, household_id, title, notes, quantity, category, assignee_member_id, due_date, done_at, position, source) on public.list_items to authenticated;
grant update (list_id, title, notes, quantity, category, assignee_member_id, due_date, done_at, position) on public.list_items to authenticated;
grant all on public.lists, public.list_items to service_role;
grant execute on all functions in schema app to authenticated, service_role;

alter publication supabase_realtime add table public.lists, public.list_items;

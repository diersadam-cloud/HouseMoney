-- Meal planning: recipes with ingredients, a dated plan, and "add to grocery list".
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  notes text check (char_length(notes) <= 4000),
  servings smallint check (servings between 1 and 100),
  source_url text check (char_length(source_url) <= 500 and source_url ~ '^https?://'),
  tags text[] not null default '{}' check (cardinality(tags) <= 10),
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_household_idx on public.recipes (household_id, title);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  quantity text check (char_length(quantity) <= 40),
  category text check (char_length(category) <= 40),
  position smallint not null default 0
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id, position);

create table public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  date date not null,
  slot text not null default 'dinner' check (slot in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id uuid references public.recipes(id) on delete set null,
  title text check (char_length(btrim(title)) between 1 and 100),
  notes text check (char_length(notes) <= 500),
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meal_has_something check (recipe_id is not null or title is not null)
);
create index meal_plan_household_date_idx on public.meal_plan_entries (household_id, date);

create or replace function app.meals_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'recipe_ingredients' then
    select household_id into new.household_id from public.recipes where id = new.recipe_id;
    if new.household_id is null then raise exception 'Unknown recipe' using errcode = '22023'; end if;
    if tg_op = 'UPDATE' and new.recipe_id <> old.recipe_id then raise exception 'Ingredients can''t move between recipes' using errcode = '22023'; end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_by_member := app.acting_member_id(new.household_id);
  else
    new.household_id := old.household_id;
    new.created_by_member := old.created_by_member;
    new.created_at := old.created_at;
  end if;
  if tg_table_name = 'meal_plan_entries' then
    -- Field access is resolved per statement, so this must be nested, not and-ed.
    if new.recipe_id is not null and not exists (select 1 from public.recipes where id = new.recipe_id and household_id = new.household_id) then
      raise exception 'Unknown recipe' using errcode = '22023';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger recipes_guard before insert or update on public.recipes for each row execute function app.meals_guard();
create trigger recipe_ingredients_guard before insert or update on public.recipe_ingredients for each row execute function app.meals_guard();
create trigger meal_plan_guard before insert or update on public.meal_plan_entries for each row execute function app.meals_guard();

alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.meal_plan_entries enable row level security;

create policy recipes_select on public.recipes for select to authenticated using (app.has_permission(household_id, 'meals', 'view'));
create policy recipes_insert on public.recipes for insert to authenticated with check (app.has_permission(household_id, 'meals', 'create'));
create policy recipes_update on public.recipes for update to authenticated
  using (app.has_permission(household_id, 'meals', 'edit')) with check (app.has_permission(household_id, 'meals', 'edit'));
create policy recipes_delete on public.recipes for delete to authenticated using (app.has_permission(household_id, 'meals', 'delete'));

create policy recipe_ingredients_select on public.recipe_ingredients for select to authenticated using (app.has_permission(household_id, 'meals', 'view'));
create policy recipe_ingredients_insert on public.recipe_ingredients for insert to authenticated with check (app.has_permission(household_id, 'meals', 'edit') or app.has_permission(household_id, 'meals', 'create'));
create policy recipe_ingredients_update on public.recipe_ingredients for update to authenticated
  using (app.has_permission(household_id, 'meals', 'edit')) with check (app.has_permission(household_id, 'meals', 'edit'));
create policy recipe_ingredients_delete on public.recipe_ingredients for delete to authenticated using (app.has_permission(household_id, 'meals', 'edit'));

create policy meal_plan_select on public.meal_plan_entries for select to authenticated using (app.has_permission(household_id, 'meals', 'view'));
create policy meal_plan_insert on public.meal_plan_entries for insert to authenticated with check (app.has_permission(household_id, 'meals', 'create'));
create policy meal_plan_update on public.meal_plan_entries for update to authenticated
  using (app.has_permission(household_id, 'meals', 'edit')) with check (app.has_permission(household_id, 'meals', 'edit'));
create policy meal_plan_delete on public.meal_plan_entries for delete to authenticated
  using (app.has_permission(household_id, 'meals', 'delete') or (app.has_permission(household_id, 'meals', 'edit') and created_by_member = app.acting_member_id(household_id)));

grant select, delete on public.recipes, public.recipe_ingredients, public.meal_plan_entries to authenticated;
grant insert (household_id, title, notes, servings, source_url, tags) on public.recipes to authenticated;
grant update (title, notes, servings, source_url, tags) on public.recipes to authenticated;
grant insert (recipe_id, household_id, name, quantity, category, position) on public.recipe_ingredients to authenticated;
grant update (name, quantity, category, position) on public.recipe_ingredients to authenticated;
grant insert (household_id, date, slot, recipe_id, title, notes) on public.meal_plan_entries to authenticated;
grant update (date, slot, recipe_id, title, notes) on public.meal_plan_entries to authenticated;
grant all on public.recipes, public.recipe_ingredients, public.meal_plan_entries to service_role;

-- Adds the ingredients of recipes planned between two dates to a list. Names are matched
-- case-insensitively: duplicates are merged (quantities joined with " + ") and anything
-- already open on the list is skipped. Returns how many items were added.
create or replace function public.add_meal_plan_to_list(p_household_id uuid, p_from date, p_to date, p_list_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not app.has_permission(p_household_id, 'meals', 'view') or not app.has_permission(p_household_id, 'lists', 'edit')
     or not app.list_visible_id(p_list_id)
     or not exists (select 1 from public.lists where id = p_list_id and household_id = p_household_id and archived_at is null) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_to < p_from or p_to - p_from > 31 then
    raise exception 'Choose up to a month at a time' using errcode = '22023';
  end if;
  with ing as (
    select lower(btrim(i.name)) as k, min(btrim(i.name)) as name,
           nullif(string_agg(nullif(btrim(i.quantity), ''), ' + ' order by e.date, i.position), '') as quantity,
           min(nullif(btrim(i.category), '')) as category
    from public.meal_plan_entries e
    join public.recipe_ingredients i on i.recipe_id = e.recipe_id
    where e.household_id = p_household_id and e.date between p_from and p_to
    group by 1
  ), fresh as (
    select * from ing
    where not exists (select 1 from public.list_items li where li.list_id = p_list_id and li.done_at is null and lower(btrim(li.title)) = ing.k)
  ), ins as (
    insert into public.list_items (list_id, household_id, title, quantity, category, position, source)
    select p_list_id, p_household_id, f.name, left(f.quantity, 40), f.category, extract(epoch from now()) + row_number() over (order by f.category nulls last, f.name) / 1000.0,
           'meals:' || p_from || '..' || p_to
    from fresh f
    returning 1
  )
  select count(*) into n from ins;
  return n;
end;
$$;
revoke execute on function public.add_meal_plan_to_list(uuid, date, date, uuid) from public, anon;
grant execute on function public.add_meal_plan_to_list(uuid, date, date, uuid) to authenticated;
grant execute on all functions in schema app to authenticated, service_role;

alter publication supabase_realtime add table public.recipes, public.recipe_ingredients, public.meal_plan_entries;

-- Pantry: what's at home. Groceries ticked off a grocery list are stocked automatically;
-- "running low" puts an item back on the grocery list. Uses the meals permission module.
create table public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  quantity text check (char_length(quantity) <= 40),
  category text check (char_length(category) <= 40),
  location text not null default 'pantry' check (location in ('pantry', 'fridge', 'freezer', 'other')),
  low boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index pantry_items_name_idx on public.pantry_items (household_id, lower(btrim(name)));

alter table public.pantry_items enable row level security;
create policy pantry_select on public.pantry_items for select to authenticated using (app.has_permission(household_id, 'meals', 'view'));
create policy pantry_insert on public.pantry_items for insert to authenticated with check (app.has_permission(household_id, 'meals', 'edit'));
create policy pantry_update on public.pantry_items for update to authenticated
  using (app.has_permission(household_id, 'meals', 'edit')) with check (app.has_permission(household_id, 'meals', 'edit'));
create policy pantry_delete on public.pantry_items for delete to authenticated using (app.has_permission(household_id, 'meals', 'edit'));
grant select, delete on public.pantry_items to authenticated;
grant insert (household_id, name, quantity, category, location, low) on public.pantry_items to authenticated;
grant update (name, quantity, category, location, low) on public.pantry_items to authenticated;
grant all on public.pantry_items to service_role;
create trigger pantry_touch before update on public.pantry_items for each row execute function app.touch_updated_at();

-- Ticking a grocery item done stocks it in the pantry (and clears "running low").
create or replace function app.stock_from_grocery() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.done_at is not null and old.done_at is null
     and exists (select 1 from public.lists where id = new.list_id and kind = 'grocery') then
    insert into public.pantry_items (household_id, name, quantity, category)
    values (new.household_id, btrim(new.title), new.quantity, new.category)
    on conflict (household_id, lower(btrim(name))) do update set low = false, quantity = coalesce(excluded.quantity, public.pantry_items.quantity), updated_at = now();
  end if;
  return new;
end;
$$;
create trigger list_items_stock_pantry after update of done_at on public.list_items for each row execute function app.stock_from_grocery();

-- Adds names to a grocery list (skipping what's already open there); returns how many were added.
create or replace function public.add_to_grocery_list(p_household_id uuid, p_list_id uuid, p_names text[], p_mark_low boolean default false)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not app.has_permission(p_household_id, 'lists', 'edit') or not app.list_visible_id(p_list_id)
     or not exists (select 1 from public.lists where id = p_list_id and household_id = p_household_id and archived_at is null) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if cardinality(p_names) > 100 then raise exception 'Too many items' using errcode = '22023'; end if;
  with fresh as (
    select distinct on (lower(btrim(x))) btrim(x) as name from unnest(p_names) x
    where char_length(btrim(x)) between 1 and 200
      and not exists (select 1 from public.list_items li where li.list_id = p_list_id and li.done_at is null and lower(btrim(li.title)) = lower(btrim(x)))
  ), ins as (
    insert into public.list_items (list_id, household_id, title, category, position, source)
    select p_list_id, p_household_id, f.name, (select p.category from public.pantry_items p where p.household_id = p_household_id and lower(btrim(p.name)) = lower(f.name)),
           extract(epoch from now()), 'pantry'
    from fresh f returning 1
  )
  select count(*) into n from ins;
  if p_mark_low and app.has_permission(p_household_id, 'meals', 'edit') then
    update public.pantry_items set low = true where household_id = p_household_id and lower(btrim(name)) = any (select lower(btrim(x)) from unnest(p_names) x);
  end if;
  return n;
end;
$$;
revoke execute on function public.add_to_grocery_list(uuid, uuid, text[], boolean) from public, anon;
grant execute on function public.add_to_grocery_list(uuid, uuid, text[], boolean) to authenticated;
grant execute on all functions in schema app to authenticated, service_role;
alter publication supabase_realtime add table public.pantry_items;

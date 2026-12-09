-- Smart home (Home Assistant). The connection itself is an `integrations` row (provider
-- 'home_assistant') whose URL and long-lived token are encrypted in integration_secrets.
-- This table lists the entities the household chose to show, with the last state seen.
create table public.smart_entities (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  integration_id uuid not null references public.integrations(id) on delete cascade,
  entity_id text not null check (entity_id ~ '^[a-z_]+\.[a-z0-9_]+$' and char_length(entity_id) <= 255),
  domain text generated always as (split_part(entity_id, '.', 1)) stored,
  name text not null check (char_length(name) between 1 and 80),
  room text check (char_length(room) <= 60),
  adults_only boolean not null default false,
  position int not null default 0,
  last_state text check (char_length(last_state) <= 255),
  last_attributes jsonb not null default '{}'::jsonb,
  state_updated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id, entity_id)
);
create index smart_entities_household_idx on public.smart_entities (household_id, position);
alter table public.smart_entities enable row level security;

-- Adults-only entities (locks, garage doors, alarms...) are invisible to children and to displays without an adult profile.
create policy smart_entities_select on public.smart_entities for select to authenticated
  using (app.has_permission(household_id, 'smarthome', 'view') and (not adults_only or app.is_adult_role(app.role_in(household_id))));
create policy smart_entities_insert on public.smart_entities for insert to authenticated
  with check (app.has_permission(household_id, 'integrations', 'manage')
    and exists (select 1 from public.integrations i where i.id = integration_id and i.household_id = smart_entities.household_id and i.provider = 'home_assistant'));
create policy smart_entities_update on public.smart_entities for update to authenticated
  using (app.has_permission(household_id, 'integrations', 'manage')) with check (app.has_permission(household_id, 'integrations', 'manage'));
create policy smart_entities_delete on public.smart_entities for delete to authenticated
  using (app.has_permission(household_id, 'integrations', 'manage'));

grant select on public.smart_entities to authenticated;
grant insert (household_id, integration_id, entity_id, name, room, adults_only, position) on public.smart_entities to authenticated;
grant update (name, room, adults_only, position) on public.smart_entities to authenticated;
grant delete on public.smart_entities to authenticated;
grant all on public.smart_entities to service_role;

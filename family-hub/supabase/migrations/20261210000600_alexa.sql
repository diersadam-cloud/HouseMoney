-- Amazon Alexa skill: OAuth account linking (Family Hub is the authorization server) and
-- permission-checked actions on behalf of the linked member. Tokens and codes are stored
-- only as SHA-256 hashes and have no API grants.
create table public.alexa_links (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index alexa_links_member_idx on public.alexa_links (member_id) where revoked_at is null;

create table public.alexa_auth_codes (
  code_hash text primary key,
  link_household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  user_id uuid not null,
  redirect_uri text not null check (char_length(redirect_uri) <= 500),
  expires_at timestamptz not null default now() + interval '5 minutes',
  used_at timestamptz
);

create table public.alexa_tokens (
  token_hash text primary key,
  link_id uuid not null references public.alexa_links(id) on delete cascade,
  kind text not null check (kind in ('access', 'refresh')),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index alexa_tokens_link_idx on public.alexa_tokens (link_id);

alter table public.alexa_links enable row level security;
alter table public.alexa_auth_codes enable row level security;
alter table public.alexa_tokens enable row level security;
-- People see (and can revoke) their own links; administrators see the household's.
create policy alexa_links_select on public.alexa_links for select to authenticated
  using (user_id = auth.uid() or app.has_permission(household_id, 'integrations', 'manage'));
grant select (id, household_id, member_id, created_at, last_used_at, revoked_at) on public.alexa_links to authenticated;
grant all on public.alexa_links, public.alexa_auth_codes, public.alexa_tokens to service_role;

create or replace function public.revoke_alexa_link(p_link_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.alexa_links;
begin
  select * into l from public.alexa_links where id = p_link_id;
  if not found or not (l.user_id = auth.uid() or app.has_permission(l.household_id, 'integrations', 'manage')) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.alexa_links set revoked_at = coalesce(revoked_at, now()) where id = l.id;
  update public.alexa_tokens set revoked_at = coalesce(revoked_at, now()) where link_id = l.id;
  perform app.audit(l.household_id, 'alexa.unlinked', 'alexa_link', l.id::text, '{}'::jsonb);
end;
$$;
revoke execute on function public.revoke_alexa_link(uuid) from public, anon;
grant execute on function public.revoke_alexa_link(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Actions for a linked member (service role only; every one checks permissions).
-- ---------------------------------------------------------------------------
create or replace function app.alexa_member(p_member_id uuid) returns public.members
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  select * into m from public.members where id = p_member_id and is_active and kind = 'person';
  if not found then raise exception 'Unknown member' using errcode = '42501'; end if;
  return m;
end;
$$;

create or replace function public.alexa_list_items(p_member_id uuid, p_list_name text)
returns table (list_name text, items text[])
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; l public.lists;
begin
  m := app.alexa_member(p_member_id);
  if not app.member_has_permission(m.id, 'lists', 'view') then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into l from public.lists x
   where x.household_id = m.household_id and x.archived_at is null
     and (x.visibility = 'household' or (x.visibility = 'adults' and m.role in ('owner', 'admin', 'adult')) or (x.visibility = 'private' and x.owner_member_id = m.id))
     and (p_list_name is null and x.kind = 'grocery' or lower(x.name) = lower(btrim(p_list_name)) or lower(x.name) = lower(btrim(p_list_name)) || ' list' or lower(x.name) like lower(btrim(p_list_name)) || '%')
   order by (lower(x.name) = lower(btrim(coalesce(p_list_name, '')))) desc, x.position limit 1;
  if not found then return; end if;
  return query select l.name, coalesce(array_agg(i.title order by i.position) filter (where i.id is not null), '{}')
    from (select 1) one left join public.list_items i on i.list_id = l.id and i.done_at is null;
end;
$$;

create or replace function public.alexa_add_list_item(p_member_id uuid, p_list_name text, p_item text)
returns text language plpgsql security definer set search_path = '' as $$
declare m public.members; l public.lists;
begin
  m := app.alexa_member(p_member_id);
  if not app.member_has_permission(m.id, 'lists', 'edit') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_item, ''))) not between 1 and 200 then raise exception 'Invalid item' using errcode = '22023'; end if;
  select * into l from public.lists x
   where x.household_id = m.household_id and x.archived_at is null
     and (x.visibility = 'household' or (x.visibility = 'adults' and m.role in ('owner', 'admin', 'adult')) or (x.visibility = 'private' and x.owner_member_id = m.id))
     and (p_list_name is null and x.kind = 'grocery' or lower(x.name) = lower(btrim(p_list_name)) or lower(x.name) like lower(btrim(p_list_name)) || '%')
   order by (lower(x.name) = lower(btrim(coalesce(p_list_name, '')))) desc, x.position limit 1;
  if not found then return null; end if;
  if not exists (select 1 from public.list_items where list_id = l.id and done_at is null and lower(title) = lower(btrim(p_item))) then
    insert into public.list_items (list_id, household_id, title, position, source, created_by_member)
    values (l.id, l.household_id, initcap(btrim(p_item)), extract(epoch from now()), 'alexa', m.id);
  end if;
  return l.name;
end;
$$;

create or replace function public.alexa_chores(p_member_id uuid)
returns table (chore_id uuid, title text, done boolean)
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; d date;
begin
  m := app.alexa_member(p_member_id);
  if not app.member_has_permission(m.id, 'chores', 'view') then raise exception 'Not allowed' using errcode = '42501'; end if;
  d := app.household_today(m.household_id);
  return query select c.id, c.title, exists (select 1 from public.chore_completions x where x.chore_id = c.id and x.occurrence_date = d and x.status <> 'rejected')
    from public.chores c where c.household_id = m.household_id and c.active and (c.assignee_member_id = m.id or c.assignee_member_id is null)
      and app.chore_due_on(c.frequency, c.weekdays, c.start_date, d) order by c.position, c.title;
end;
$$;

-- Marks the best-matching chore of today done for the linked person (approval rules apply).
create or replace function public.alexa_complete_chore(p_member_id uuid, p_name text)
returns table (title text, status text)
language plpgsql security definer set search_path = '' as $$
declare m public.members; c public.chores; d date; st text;
begin
  m := app.alexa_member(p_member_id);
  if not app.member_has_permission(m.id, 'chores', 'edit') then raise exception 'Not allowed' using errcode = '42501'; end if;
  d := app.household_today(m.household_id);
  select * into c from public.chores x
   where x.household_id = m.household_id and x.active and (x.assignee_member_id = m.id or x.assignee_member_id is null)
     and app.chore_due_on(x.frequency, x.weekdays, x.start_date, d)
     and (lower(x.title) = lower(btrim(p_name)) or lower(x.title) like '%' || lower(btrim(p_name)) || '%')
   order by (lower(x.title) = lower(btrim(p_name))) desc limit 1;
  if not found then return; end if;
  st := case when not c.requires_approval or app.member_has_permission(m.id, 'chores', 'manage') then 'approved' else 'pending' end;
  insert into public.chore_completions (chore_id, household_id, member_id, occurrence_date, status, points, marked_by_member)
  values (c.id, c.household_id, m.id, d, st, c.points, m.id)
  on conflict do nothing;
  if not found then return query select c.title, 'already'::text; return; end if;
  return query select c.title, st;
end;
$$;

create or replace function public.alexa_meals(p_member_id uuid, p_date date)
returns table (slot text, title text)
language plpgsql stable security definer set search_path = '' as $$
declare m public.members;
begin
  m := app.alexa_member(p_member_id);
  if not app.member_has_permission(m.id, 'meals', 'view') then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query select e.slot, coalesce(r.title, e.title) from public.meal_plan_entries e left join public.recipes r on r.id = e.recipe_id
    where e.household_id = m.household_id and e.date = p_date order by array_position(array['breakfast','lunch','dinner','snack'], e.slot);
end;
$$;

create or replace function public.alexa_announce(p_member_id uuid, p_text text, p_room text)
returns int language plpgsql security definer set search_path = '' as $$
declare m public.members; aid uuid;
begin
  m := app.alexa_member(p_member_id);
  if not app.member_has_permission(m.id, 'intercom', 'create') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_text, ''))) not between 1 and 500 then raise exception 'Invalid text' using errcode = '22023'; end if;
  insert into public.announcements (household_id, text, priority, target_all, target_rooms, scheduled_for, expires_at, source, created_by_member)
  values (m.household_id, btrim(p_text), 'normal', p_room is null, case when p_room is null then '{}' else array[btrim(p_room)] end, now(), now() + interval '30 minutes', 'manual', m.id)
  returning id into aid;
  return app.dispatch_announcement(aid);
end;
$$;

revoke execute on function public.alexa_list_items(uuid, text), public.alexa_add_list_item(uuid, text, text), public.alexa_chores(uuid), public.alexa_complete_chore(uuid, text), public.alexa_meals(uuid, date), public.alexa_announce(uuid, text, text) from public, anon, authenticated;
grant execute on function public.alexa_list_items(uuid, text), public.alexa_add_list_item(uuid, text, text), public.alexa_chores(uuid), public.alexa_complete_chore(uuid, text), public.alexa_meals(uuid, date), public.alexa_announce(uuid, text, text) to service_role;
grant execute on all functions in schema app to authenticated, service_role;

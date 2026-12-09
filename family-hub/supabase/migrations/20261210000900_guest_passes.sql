-- Babysitter / guest passes: a time-limited link that shows only the house info the
-- household chose to share. No account; the token is stored as a SHA-256 hash.
create table public.house_info (
  household_id uuid primary key references public.households(id) on delete cascade,
  emergency_contacts jsonb not null default '[]'::jsonb check (jsonb_typeof(emergency_contacts) = 'array' and jsonb_array_length(emergency_contacts) <= 10),
  wifi_name text check (char_length(wifi_name) <= 64),
  wifi_password text check (char_length(wifi_password) <= 128),
  bedtimes jsonb not null default '{}'::jsonb check (jsonb_typeof(bedtimes) = 'object'), -- member_id -> "8:00 pm"
  notes text check (char_length(notes) <= 4000),
  updated_at timestamptz not null default now()
);
alter table public.house_info enable row level security;
-- Wi-Fi and contacts are for grown-ups in the app (and guests via a pass).
create policy house_info_select on public.house_info for select to authenticated using (app.has_permission(household_id, 'home', 'edit'));
create policy house_info_insert on public.house_info for insert to authenticated with check (app.has_permission(household_id, 'home', 'edit'));
create policy house_info_update on public.house_info for update to authenticated using (app.has_permission(household_id, 'home', 'edit')) with check (app.has_permission(household_id, 'home', 'edit'));
grant select on public.house_info to authenticated;
grant insert (household_id, emergency_contacts, wifi_name, wifi_password, bedtimes, notes), update (household_id, emergency_contacts, wifi_name, wifi_password, bedtimes, notes) on public.house_info to authenticated;
grant all on public.house_info to service_role;
create trigger house_info_touch before update on public.house_info for each row execute function app.touch_updated_at();

create table public.guest_passes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  token_hash text not null unique,
  include jsonb not null default '{"contacts":true,"kids":true,"wifi":true,"notes":true,"schedule":true,"meals":true}'::jsonb,
  expires_at timestamptz not null check (expires_at <= created_at + interval '7 days 1 minute'),
  revoked_at timestamptz,
  last_used_at timestamptz,
  use_count int not null default 0,
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.guest_passes enable row level security;
create policy guest_passes_select on public.guest_passes for select to authenticated using (app.has_permission(household_id, 'home', 'edit'));
grant select (id, household_id, label, include, expires_at, revoked_at, last_used_at, use_count, created_at, created_by_member) on public.guest_passes to authenticated;
grant all on public.guest_passes to service_role;

create or replace function public.create_guest_pass(p_household_id uuid, p_label text, p_hours int, p_include jsonb, p_token_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if not app.has_permission(p_household_id, 'home', 'edit') or app.acting_member_id(p_household_id) is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_hours not between 1 and 168 then raise exception 'Passes last from 1 hour to 7 days' using errcode = '22023'; end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid token' using errcode = '22023'; end if;
  insert into public.guest_passes (household_id, label, token_hash, include, expires_at, created_by_member)
  values (p_household_id, btrim(p_label), p_token_hash, coalesce(p_include, '{}'::jsonb), now() + make_interval(hours => p_hours), app.acting_member_id(p_household_id))
  returning id into pid;
  perform app.audit(p_household_id, 'guest_pass.created', 'guest_pass', pid::text, jsonb_build_object('label', p_label, 'hours', p_hours));
  return pid;
end;
$$;

create or replace function public.revoke_guest_pass(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guest_passes;
begin
  select * into g from public.guest_passes where id = p_id;
  if not found or not app.has_permission(g.household_id, 'home', 'edit') then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.guest_passes set revoked_at = coalesce(revoked_at, now()) where id = g.id;
  perform app.audit(g.household_id, 'guest_pass.revoked', 'guest_pass', g.id::text, '{}'::jsonb);
end;
$$;

-- What a guest with a valid pass may see (callable without signing in, by token hash).
create or replace function public.guest_pass_view(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.guest_passes;
  h public.households;
  i public.house_info;
  inc jsonb;
  out jsonb;
begin
  select * into g from public.guest_passes where token_hash = p_token_hash;
  if not found or g.revoked_at is not null or g.expires_at < now() then return null; end if;
  update public.guest_passes set last_used_at = now(), use_count = use_count + 1 where id = g.id;
  select * into h from public.households where id = g.household_id;
  select * into i from public.house_info where household_id = g.household_id;
  inc := g.include;
  out := jsonb_build_object('label', g.label, 'household', h.name, 'timezone', h.timezone, 'expiresAt', g.expires_at);
  if coalesce((inc->>'contacts')::boolean, false) then out := out || jsonb_build_object('contacts', coalesce(i.emergency_contacts, '[]'::jsonb)); end if;
  if coalesce((inc->>'wifi')::boolean, false) and i.wifi_name is not null then out := out || jsonb_build_object('wifi', jsonb_build_object('name', i.wifi_name, 'password', i.wifi_password)); end if;
  if coalesce((inc->>'notes')::boolean, false) then out := out || jsonb_build_object('notes', i.notes); end if;
  if coalesce((inc->>'kids')::boolean, false) then
    out := out || jsonb_build_object('people', coalesce((select jsonb_agg(jsonb_build_object('name', m.display_name, 'emoji', m.avatar_emoji, 'color', m.color, 'kind', m.kind,
        'age', case when m.birthday is not null and extract(year from m.birthday) > 1900 then extract(year from age(m.birthday))::int end,
        'allergies', m.allergies, 'diet', m.dietary_preferences, 'bedtime', i.bedtimes->>(m.id::text)) order by m.sort_order)
      from public.members m where m.household_id = g.household_id and m.is_active and (m.role in ('child', 'teen') or m.kind = 'pet')), '[]'::jsonb));
  end if;
  return out || jsonb_build_object('householdId', g.household_id, 'schedule', coalesce((inc->>'schedule')::boolean, false), 'meals', coalesce((inc->>'meals')::boolean, false));
end;
$$;
revoke execute on function public.create_guest_pass(uuid, text, int, jsonb, text), public.revoke_guest_pass(uuid), public.guest_pass_view(text) from public;
grant execute on function public.create_guest_pass(uuid, text, int, jsonb, text), public.revoke_guest_pass(uuid) to authenticated;
grant execute on function public.guest_pass_view(text) to service_role;

-- Structural defaults for a NEW household (no household data is invented: these are
-- empty containers — one shared calendar and a starter dashboard layout).

create or replace function app.seed_household(hh uuid, owner_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  layout uuid;
begin
  insert into public.calendars (household_id, name, color, kind, visibility)
  values (hh, 'Family', '#7c8a6e', 'family', 'household');

  insert into public.dashboard_layouts (household_id, name, orientation, is_default)
  values (hh, 'Home', 'landscape', true) returning id into layout;

  insert into public.dashboard_widgets (household_id, layout_id, widget_type, position, col_span, row_span) values
    (hh, layout, 'clock', 0, 4, 2),
    (hh, layout, 'weather', 1, 4, 2),
    (hh, layout, 'family', 2, 4, 2),
    (hh, layout, 'today', 3, 6, 4),
    (hh, layout, 'week', 4, 6, 4),
    (hh, layout, 'upcoming', 5, 4, 3),
    (hh, layout, 'birthdays', 6, 4, 3),
    (hh, layout, 'notifications', 7, 4, 3);
end;
$$;

-- Realtime: displays subscribe to these tables and refresh on change (RLS applies).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.calendar_events, public.calendars, public.event_members, public.event_exceptions,
      public.members, public.dashboard_layouts, public.dashboard_widgets, public.devices,
      public.notifications, public.households, public.weather_cache;
  end if;
end;
$$;

-- Replace a calendar event's attendee set atomically (validated household membership).
create or replace function public.set_event_members(p_event_id uuid, p_member_ids uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  hh uuid;
begin
  select household_id into hh from public.calendar_events where id = p_event_id;
  if hh is null then
    raise exception 'Event not found' using errcode = 'P0002';
  end if;
  delete from public.event_members where event_id = p_event_id and not (member_id = any (coalesce(p_member_ids, '{}')));
  insert into public.event_members (event_id, member_id, household_id)
  select p_event_id, m, hh from unnest(coalesce(p_member_ids, '{}')) as m
  on conflict do nothing;
end;
$$;
revoke execute on function public.set_event_members(uuid, uuid[]) from public, anon;
grant execute on function public.set_event_members(uuid, uuid[]) to authenticated;

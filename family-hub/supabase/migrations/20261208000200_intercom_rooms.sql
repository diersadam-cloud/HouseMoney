-- Room directory for the intercom. Device rows are only readable with devices:view,
-- but anyone with intercom:view needs to see which displays they can reach.
-- Exposes only name, liveness and drop-in availability — no settings or secrets.
create or replace function public.intercom_rooms(p_household_id uuid)
returns table (id uuid, name text, online boolean, allow_dropin boolean, last_seen_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_permission(p_household_id, 'intercom', 'view') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select d.id, d.name, coalesce(d.last_seen_at > now() - interval '3 minutes', false), d.allow_dropin, d.last_seen_at
    from public.devices d
    where d.household_id = p_household_id and d.revoked_at is null and d.auth_user_id is not null and d.intercom_enabled
    order by d.name;
end;
$$;
revoke execute on function public.intercom_rooms(uuid) from public, anon;
grant execute on function public.intercom_rooms(uuid) to authenticated;

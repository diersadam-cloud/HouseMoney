-- Offline actions replayed by a display when it reconnects. Each client action id is
-- recorded once per device, so a replay (or a second replay after a crash) never
-- repeats an action.
create table public.device_sync_log (
  device_id uuid not null references public.devices(id) on delete cascade,
  client_action_id text not null check (char_length(client_action_id) between 8 and 80),
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (char_length(kind) <= 40),
  result text check (char_length(result) <= 300),
  created_at timestamptz not null default now(),
  primary key (device_id, client_action_id)
);
alter table public.device_sync_log enable row level security;
create policy device_sync_log_select on public.device_sync_log for select to authenticated using (app.is_device_user(device_id) or app.has_permission(household_id, 'devices', 'manage'));
grant select on public.device_sync_log to authenticated;
grant all on public.device_sync_log to service_role;

-- Claims an action id for this device. Returns false when it was already processed.
create or replace function public.claim_sync_action(p_client_action_id text, p_kind text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  d public.devices;
begin
  select * into d from public.devices where auth_user_id = auth.uid() and revoked_at is null;
  if not found then raise exception 'Not a device' using errcode = '42501'; end if;
  insert into public.device_sync_log (device_id, client_action_id, household_id, kind) values (d.id, p_client_action_id, d.household_id, p_kind)
  on conflict do nothing;
  return found;
end;
$$;

create or replace function public.finish_sync_action(p_client_action_id text, p_result text) returns void
language sql security definer set search_path = '' as $$
  update public.device_sync_log set result = left(p_result, 300)
  where client_action_id = p_client_action_id and device_id = (select id from public.devices where auth_user_id = auth.uid() and revoked_at is null);
$$;
revoke execute on function public.claim_sync_action(text, text), public.finish_sync_action(text, text) from public, anon;
grant execute on function public.claim_sync_action(text, text), public.finish_sync_action(text, text) to authenticated;

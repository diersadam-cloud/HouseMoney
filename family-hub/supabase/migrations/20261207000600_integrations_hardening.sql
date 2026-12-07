-- Integration + device hardening.

-- A person may stop showing a Google calendar they connected themselves (Family Hub's
-- synced copy only). ICS calendars are removed by disconnecting the subscription.
drop policy calendars_delete on public.calendars;
create policy calendars_delete on public.calendars for delete to authenticated
  using (
    app.has_permission(household_id, 'calendar', 'manage')
    or (owner_member_id is not null and owner_member_id = app.acting_member_id(household_id) and source in ('local', 'google'))
  );

-- Paired-display accounts can never become (or create) a household member login,
-- even with a stolen display session: blocks create_household / accept_invitation.
create or replace function app.block_device_member_login() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is not null and exists (
    select 1 from auth.users u where u.id = new.user_id and u.raw_app_meta_data ->> 'kind' = 'device'
  ) then
    raise exception 'Display accounts cannot be household members' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger members_block_device_login before insert or update of user_id on public.members
  for each row execute function app.block_device_member_login();

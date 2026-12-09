-- Web Push: browser subscriptions per person, delivered by the worker for every notification.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint ~ '^https://'),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  user_agent text check (char_length(user_agent) <= 400),
  categories text[] not null default '{reminder,intercom,chores,maintenance,test}',
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count int not null default 0,
  disabled_at timestamptz
);
create index push_subscriptions_member_idx on public.push_subscriptions (member_id) where disabled_at is null;

alter table public.push_subscriptions enable row level security;
-- Only the person who subscribed (their own login) can see or remove their devices.
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.members m where m.id = member_id and m.household_id = push_subscriptions.household_id and m.user_id = auth.uid() and m.is_active));
create policy push_subscriptions_update on public.push_subscriptions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
grant select (id, household_id, member_id, user_agent, categories, created_at, last_success_at, failure_count, disabled_at), delete on public.push_subscriptions to authenticated;
grant insert (household_id, member_id, endpoint, p256dh, auth, user_agent, categories) on public.push_subscriptions to authenticated;
grant update (categories, p256dh, auth, user_agent, disabled_at) on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- Every notification gets a push delivery job (the worker decides who has subscriptions).
create or replace function app.enqueue_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.enqueue_job(new.household_id, 'push.deliver', jsonb_build_object('notification_id', new.id), 'push:' || new.id);
  return new;
end;
$$;
create trigger notifications_push after insert on public.notifications for each row execute function app.enqueue_push();

-- Permission of a specific member (not the caller): same resolution as app.has_permission.
create or replace function app.member_has_permission(p_member_id uuid, p_module text, p_action text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.members;
  v boolean;
begin
  select * into m from public.members where id = p_member_id and is_active;
  if not found then return false; end if;
  if m.role = 'owner' then return true; end if;
  select allowed into v from public.member_permissions where member_id = m.id and module = p_module and action = p_action;
  if found then return v; end if;
  select allowed into v from public.role_permissions where household_id = m.household_id and role = m.role and module = p_module and action = p_action;
  if found then return v; end if;
  return app.default_permission(m.role, p_module, p_action);
end;
$$;

-- Adults are told when something waits for their approval.
create or replace function app.notify_approvers(hh uuid, p_title text, p_body text, p_key text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (household_id, member_id, category, priority, title, body, link, dedupe_key, expires_at)
  select hh, m.id, 'chores', 'normal', p_title, p_body, '/chores', p_key || ':' || m.id, now() + interval '7 days'
  from public.members m
  where m.household_id = hh and m.is_active and m.kind = 'person' and m.user_id is not null
    and m.role in ('owner', 'admin', 'adult') and app.member_has_permission(m.id, 'chores', 'manage')
  on conflict (dedupe_key) do nothing;
$$;

create or replace function app.notify_pending_completion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'pending' then
    perform app.notify_approvers(new.household_id,
      (select display_name from public.members where id = new.member_id) || ' finished a chore',
      (select title from public.chores where id = new.chore_id) || ' — waiting for you to check it.', 'chore-approval:' || new.id);
  end if;
  return new;
end;
$$;
create trigger chore_completions_notify after insert on public.chore_completions for each row execute function app.notify_pending_completion();

create or replace function app.notify_reward_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'requested' then
    perform app.notify_approvers(new.household_id,
      (select display_name from public.members where id = new.member_id) || ' asked for a reward',
      (select title from public.rewards where id = new.reward_id) || ' (' || new.cost || ' points)', 'reward-request:' || new.id);
  end if;
  return new;
end;
$$;
create trigger reward_redemptions_notify after insert on public.reward_redemptions for each row execute function app.notify_reward_request();
grant execute on all functions in schema app to authenticated, service_role;

-- Saves this browser's subscription for the signed-in person. A browser's endpoint is
-- tied to the device, so if it was registered to someone else (a shared tablet that
-- switched accounts) it moves to the current person.
create or replace function public.save_push_subscription(p_household_id uuid, p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  mid uuid;
  sid uuid;
begin
  select id into mid from public.members where household_id = p_household_id and user_id = auth.uid() and is_active and kind = 'person';
  if mid is null then raise exception 'Only people with their own login can get notifications on a device' using errcode = '42501'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
  insert into public.push_subscriptions (household_id, member_id, user_id, endpoint, p256dh, auth, user_agent)
  values (p_household_id, mid, auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 400))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent,
    household_id = excluded.household_id, member_id = excluded.member_id, disabled_at = null, failure_count = 0
  returning id into sid;
  return sid;
end;
$$;

create or replace function public.send_test_notification(p_household_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  mid uuid;
  nid uuid;
begin
  select id into mid from public.members where household_id = p_household_id and user_id = auth.uid() and is_active;
  if mid is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if exists (select 1 from public.notifications where member_id = mid and category = 'test' and created_at > now() - interval '30 seconds') then
    raise exception 'Wait a moment before sending another test' using errcode = '55000';
  end if;
  insert into public.notifications (household_id, member_id, category, title, body, link, expires_at)
  values (p_household_id, mid, 'test', 'Test notification', 'Notifications are working on this device.', '/settings/notifications', now() + interval '1 hour')
  returning id into nid;
  return nid;
end;
$$;
revoke execute on function public.save_push_subscription(uuid, text, text, text, text), public.send_test_notification(uuid) from public, anon;
grant execute on function public.save_push_subscription(uuid, text, text, text, text), public.send_test_notification(uuid) to authenticated;

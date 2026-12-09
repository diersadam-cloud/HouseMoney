-- AI assistant. Conversations belong to one person and are private to them. Message content is the
-- exact Messages API content (including thinking blocks), stored append-only so it can be replayed
-- unchanged. All writes happen on the server (service role) after permission checks; people read their own.
create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  title text not null default 'New chat' check (char_length(title) <= 120),
  -- Write actions the assistant proposed and the person has not yet confirmed or declined.
  pending jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assistant_conversations_member_idx on public.assistant_conversations (member_id, updated_at desc);
create trigger assistant_conversations_touch before update on public.assistant_conversations for each row execute function app.touch_updated_at();

create table public.assistant_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.assistant_conversations(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content jsonb not null,
  created_at timestamptz not null default now()
);
create index assistant_messages_conv_idx on public.assistant_messages (conversation_id, id);

-- Per-household daily request counter (cost cap) and token totals.
create table public.assistant_usage (
  household_id uuid not null references public.households(id) on delete cascade,
  day date not null,
  requests int not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  primary key (household_id, day)
);

alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.assistant_usage enable row level security;

create policy assistant_conversations_select on public.assistant_conversations for select to authenticated
  using (member_id = app.acting_member_id(household_id) and app.has_permission(household_id, 'assistant', 'view'));
create policy assistant_conversations_delete on public.assistant_conversations for delete to authenticated
  using (member_id = app.acting_member_id(household_id));
create policy assistant_messages_select on public.assistant_messages for select to authenticated
  using (exists (select 1 from public.assistant_conversations c where c.id = conversation_id and c.member_id = app.acting_member_id(c.household_id)));
create policy assistant_usage_select on public.assistant_usage for select to authenticated
  using (app.has_permission(household_id, 'settings', 'manage'));

grant select, delete on public.assistant_conversations to authenticated;
grant select on public.assistant_messages to authenticated;
grant select on public.assistant_usage to authenticated;
grant all on public.assistant_conversations, public.assistant_messages, public.assistant_usage to service_role;

-- Atomically counts one model request against the household's daily cap; false when the cap is reached.
create or replace function public.assistant_take_request(p_household_id uuid, p_day date, p_limit int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.assistant_usage (household_id, day, requests) values (p_household_id, p_day, 1)
  on conflict (household_id, day) do update set requests = public.assistant_usage.requests + 1
  where public.assistant_usage.requests < p_limit
  returning requests into n;
  return n is not null;
end;
$$;
create or replace function public.assistant_add_tokens(p_household_id uuid, p_day date, p_in bigint, p_out bigint) returns void
language sql security definer set search_path = '' as $$
  update public.assistant_usage set input_tokens = input_tokens + p_in, output_tokens = output_tokens + p_out where household_id = p_household_id and day = p_day;
$$;
revoke execute on function public.assistant_take_request(uuid, date, int), public.assistant_add_tokens(uuid, date, bigint, bigint) from public, anon, authenticated;
grant execute on function public.assistant_take_request(uuid, date, int), public.assistant_add_tokens(uuid, date, bigint, bigint) to service_role;

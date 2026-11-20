-- House Money — calculator assumptions, newsletter (double opt-in), consent,
-- suppression, advertiser inquiries, durable email outbox, rate limits, media.
--
-- Public form workflows run ONLY through the application's protected server
-- endpoints, which call the `system_*` functions below with the service role.
-- anon/authenticated have no privileges on subscriber, consent, token,
-- suppression, inquiry, outbox, or rate-limit tables.

-- ---------------------------------------------------------------------------
-- Calculator assumption snapshots (versioned; approval required for public use)
-- ---------------------------------------------------------------------------
create table public.calculator_assumption_versions (
  id uuid primary key default gen_random_uuid(),
  version_label text not null unique check (version_label ~ '^[A-Za-z0-9._-]{3,60}$'),
  "values" jsonb not null check (jsonb_typeof("values") = 'object' and pg_column_size("values") <= 16384),
  rationale text not null check (length(rationale) between 10 and 4000),
  status text not null default 'pending_review' check (status in ('pending_review', 'approved', 'retired', 'rejected')),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users (id),
  decided_by_name text,
  decided_at timestamptz,
  decision_notes text check (decision_notes is null or length(decision_notes) <= 2000)
);
create unique index calculator_assumptions_one_approved on public.calculator_assumption_versions ((true)) where status = 'approved';
alter table public.calculator_assumption_versions enable row level security;

create or replace function private.assumptions_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'assumption versions cannot be deleted' using errcode = '42501';
  end if;
  if new."values" is distinct from old."values" or new.version_label is distinct from old.version_label
     or new.rationale is distinct from old.rationale or new.created_by is distinct from old.created_by then
    raise exception 'assumption values are immutable; create a new version' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger calculator_assumptions_immutable before update or delete on public.calculator_assumption_versions
  for each row execute function private.assumptions_immutable();

create policy assumptions_public_approved on public.calculator_assumption_versions for select to anon, authenticated
  using (status = 'approved' or private.has_permission('assumptions.edit') or private.has_permission('assumptions.approve'));
grant select on public.calculator_assumption_versions to anon, authenticated;
grant select, insert on public.calculator_assumption_versions to service_role;

create or replace function public.assumptions_create(p_label text, p_values jsonb, p_rationale text)
returns public.calculator_assumption_versions
language plpgsql security definer set search_path = '' as $$
declare r public.calculator_assumption_versions;
begin
  if not private.has_permission('assumptions.edit') then
    raise exception 'permission denied: assumptions.edit' using errcode = '42501';
  end if;
  insert into public.calculator_assumption_versions (version_label, "values", rationale, created_by)
  values (p_label, p_values, p_rationale, auth.uid()) returning * into r;
  perform private.write_audit('assumptions.created', 'assumption_version', r.id::text, null,
    jsonb_build_object('label', p_label));
  return r;
end;
$$;

create or replace function public.assumptions_decide(p_id uuid, p_approve boolean, p_notes text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.calculator_assumption_versions;
  me public.staff_members;
begin
  if not private.has_permission('assumptions.approve') then
    raise exception 'permission denied: assumptions.approve' using errcode = '42501';
  end if;
  select * into r from public.calculator_assumption_versions where id = p_id for update;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  if r.status <> 'pending_review' then
    raise exception 'only pending versions can be decided' using errcode = 'HM422';
  end if;
  if r.created_by = auth.uid() then
    raise exception 'the author of an assumption version cannot approve it' using errcode = '42501';
  end if;
  select * into me from public.staff_members where user_id = auth.uid();
  if p_approve then
    update public.calculator_assumption_versions set status = 'retired' where status = 'approved';
  end if;
  update public.calculator_assumption_versions set
    status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_by_name = me.display_name, decided_at = now(),
    decision_notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_id;
  perform private.write_audit(case when p_approve then 'assumptions.approved' else 'assumptions.rejected' end,
    'assumption_version', p_id::text, null, '{}'::jsonb);
end;
$$;
revoke execute on function public.assumptions_create(text, jsonb, text) from public, anon;
revoke execute on function public.assumptions_decide(uuid, boolean, text) from public, anon;
grant execute on function public.assumptions_create(text, jsonb, text) to authenticated;
grant execute on function public.assumptions_decide(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Newsletter
-- ---------------------------------------------------------------------------
create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and length(email) between 3 and 320),
  status text not null default 'pending' check (status in ('pending', 'active', 'unsubscribed')),
  -- Increments on every subscribe request and unsubscribe; jobs and tokens bound
  -- to an older version can never change state.
  subscription_version int not null default 1,
  consent_version text not null,
  source text not null check (length(source) <= 60),
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.newsletter_subscribers enable row level security;
create trigger newsletter_subscribers_touch before update on public.newsletter_subscribers
  for each row execute function private.touch_updated_at();

create table public.consent_events (
  id bigint generated always as identity primary key,
  subscriber_id uuid references public.newsletter_subscribers (id) on delete set null,
  email_hash text not null,
  event text not null check (event in ('subscribe_requested', 'confirmed', 'unsubscribed', 'suppressed', 'suppression_lifted')),
  consent_version text,
  consent_text text check (consent_text is null or length(consent_text) <= 2000),
  purpose text not null default 'newsletter',
  source text check (source is null or length(source) <= 60),
  occurred_at timestamptz not null default now()
);
create index consent_events_subscriber_idx on public.consent_events (subscriber_id, occurred_at);
alter table public.consent_events enable row level security;
create trigger consent_events_append_only before update on public.consent_events
  for each row execute function private.block_mutation();

create table public.subscription_tokens (
  id uuid primary key default gen_random_uuid(),
  subscriber_id uuid not null references public.newsletter_subscribers (id) on delete cascade,
  purpose text not null check (purpose in ('confirm', 'unsubscribe')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  subscription_version int not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  invalidated_at timestamptz,
  created_at timestamptz not null default now()
);
create index subscription_tokens_subscriber_idx on public.subscription_tokens (subscriber_id, purpose);
alter table public.subscription_tokens enable row level security;

create table public.suppression_records (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  reason text not null check (reason in ('unsubscribed', 'bounce', 'complaint', 'manual')),
  created_at timestamptz not null default now(),
  note text check (note is null or length(note) <= 300)
);
alter table public.suppression_records enable row level security;

create or replace function private.email_hash(p_email text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(lower(trim(p_email)), 'UTF8')), 'hex')
$$;

-- ---------------------------------------------------------------------------
-- Durable email outbox
-- ---------------------------------------------------------------------------
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('newsletter_confirmation', 'staff_invite', 'staff_recovery', 'inquiry_notification')),
  to_email text not null check (length(to_email) <= 320),
  subscriber_id uuid references public.newsletter_subscribers (id) on delete cascade,
  subscription_version int,
  token_id uuid references public.subscription_tokens (id) on delete set null,
  -- Template data. Sensitive links are scrubbed once the job reaches a final state.
  payload jsonb not null default '{}'::jsonb check (pg_column_size(payload) <= 16384),
  idempotency_key text not null unique check (length(idempotency_key) <= 200),
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed', 'cancelled')),
  attempts int not null default 0,
  max_attempts int not null default 5 check (max_attempts between 1 and 10),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text check (last_error is null or length(last_error) <= 500),
  provider text,
  provider_message_id text,
  sent_at timestamptz,
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index email_outbox_due_idx on public.email_outbox (status, next_attempt_at);
alter table public.email_outbox enable row level security;
create trigger email_outbox_touch before update on public.email_outbox
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Rate limits shared by every application instance
-- ---------------------------------------------------------------------------
create table public.rate_limit_hits (
  bucket text not null check (length(bucket) <= 200),
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, window_start)
);
alter table public.rate_limit_hits enable row level security;

create or replace function public.system_rate_limit(p_bucket text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ws timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  insert into public.rate_limit_hits as r (bucket, window_start, hits) values (p_bucket, ws, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into n;
  if random() < 0.01 then
    delete from public.rate_limit_hits where window_start < now() - interval '2 days';
  end if;
  return n <= p_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- Advertiser inquiries
-- ---------------------------------------------------------------------------
create table public.advertiser_inquiries (
  id uuid primary key default gen_random_uuid(),
  company text not null check (length(company) between 1 and 200),
  contact_name text not null check (length(contact_name) between 1 and 120),
  email text not null check (length(email) between 3 and 320),
  phone text check (phone is null or length(phone) <= 40),
  website text check (website is null or (website ~ '^https?://' and length(website) <= 500)),
  campaign_interests text[] not null default '{}' check (cardinality(campaign_interests) <= 10),
  timing text check (timing is null or length(timing) <= 200),
  message text not null check (length(message) between 1 and 5000),
  status text not null default 'new' check (status in ('new', 'in_progress', 'responded', 'closed', 'spam')),
  staff_notes text check (staff_notes is null or length(staff_notes) <= 5000),
  handled_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index advertiser_inquiries_created_idx on public.advertiser_inquiries (created_at desc);
alter table public.advertiser_inquiries enable row level security;
create trigger advertiser_inquiries_touch before update on public.advertiser_inquiries
  for each row execute function private.touch_updated_at();

create policy inquiries_staff_read on public.advertiser_inquiries for select to authenticated
  using (private.has_permission('inquiries.view'));
grant select on public.advertiser_inquiries to authenticated;

create or replace function public.inquiry_update(p_id uuid, p_status text, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('inquiries.manage') then
    raise exception 'permission denied: inquiries.manage' using errcode = '42501';
  end if;
  update public.advertiser_inquiries set status = p_status, staff_notes = nullif(trim(coalesce(p_notes, '')), ''),
    handled_by = auth.uid() where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.write_audit('inquiry.updated', 'advertiser_inquiry', p_id::text, null,
    jsonb_build_object('status', p_status));
end;
$$;
revoke execute on function public.inquiry_update(uuid, text, text) from public, anon;
grant execute on function public.inquiry_update(uuid, text, text) to authenticated;

create or replace function public.system_submit_inquiry(p jsonb, p_notify_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  insert into public.advertiser_inquiries (company, contact_name, email, phone, website, campaign_interests, timing, message)
  values (p ->> 'company', p ->> 'contact_name', lower(p ->> 'email'), nullif(p ->> 'phone', ''),
          nullif(p ->> 'website', ''),
          coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'campaign_interests', '[]'::jsonb))), '{}'),
          nullif(p ->> 'timing', ''), p ->> 'message')
  returning id into new_id;
  if nullif(trim(coalesce(p_notify_email, '')), '') is not null then
    -- Notification contains no inquiry contents; staff read details in the dashboard.
    insert into public.email_outbox (kind, to_email, payload, idempotency_key)
    values ('inquiry_notification', p_notify_email, jsonb_build_object('inquiry_id', new_id), 'inquiry:' || new_id::text);
  end if;
  perform private.write_audit('inquiry.received', 'advertiser_inquiry', new_id::text, null, '{}'::jsonb);
  return new_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Newsletter system functions (service role only)
-- ---------------------------------------------------------------------------
-- Returns one of: queued | already_active | recently_sent | suppressed | throttled
create or replace function public.system_newsletter_request(
  p_email text,
  p_consent_version text,
  p_consent_text text,
  p_source text,
  p_confirm_token_hash text,
  p_unsubscribe_token_hash text,
  p_confirm_url text,
  p_unsubscribe_url text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  e text := lower(trim(p_email));
  h text := private.email_hash(p_email);
  sup public.suppression_records;
  sub public.newsletter_subscribers;
  tok_id uuid;
  recent int;
begin
  select * into sup from public.suppression_records where email_hash = h;
  if found and sup.reason <> 'unsubscribed' then
    return 'suppressed'; -- bounces/complaints/manual suppression are never re-mailed automatically
  end if;

  select * into sub from public.newsletter_subscribers where email = e for update;
  if found and sub.status = 'active' then
    return 'already_active';
  end if;

  if found then
    select count(*) into recent from public.email_outbox
      where subscriber_id = sub.id and kind = 'newsletter_confirmation' and created_at > now() - interval '24 hours';
    if recent >= 3 then
      return 'throttled';
    end if;
    if sub.status = 'pending' and exists (
      select 1 from public.email_outbox where subscriber_id = sub.id and kind = 'newsletter_confirmation'
        and status in ('pending', 'processing', 'sent') and created_at > now() - interval '10 minutes') then
      return 'recently_sent';
    end if;
    update public.newsletter_subscribers set status = 'pending', subscription_version = sub.subscription_version + 1,
      consent_version = p_consent_version, source = p_source, requested_at = now(), unsubscribed_at = null
      where id = sub.id returning * into sub;
  else
    insert into public.newsletter_subscribers (email, consent_version, source)
    values (e, p_consent_version, p_source) returning * into sub;
  end if;

  -- Invalidate any older confirmation tokens and cancel obsolete jobs.
  update public.subscription_tokens set invalidated_at = now()
    where subscriber_id = sub.id and purpose = 'confirm' and used_at is null and invalidated_at is null;
  update public.email_outbox set status = 'cancelled', cancelled_reason = 'superseded', payload = '{}'::jsonb
    where subscriber_id = sub.id and status = 'pending';

  insert into public.consent_events (subscriber_id, email_hash, event, consent_version, consent_text, source)
  values (sub.id, h, 'subscribe_requested', p_consent_version, p_consent_text, p_source);

  insert into public.subscription_tokens (subscriber_id, purpose, token_hash, subscription_version, expires_at)
  values (sub.id, 'confirm', p_confirm_token_hash, sub.subscription_version, now() + interval '48 hours')
  returning id into tok_id;
  insert into public.subscription_tokens (subscriber_id, purpose, token_hash, subscription_version, expires_at)
  values (sub.id, 'unsubscribe', p_unsubscribe_token_hash, sub.subscription_version, now() + interval '400 days');

  insert into public.email_outbox (kind, to_email, subscriber_id, subscription_version, token_id, payload, idempotency_key)
  values ('newsletter_confirmation', e, sub.id, sub.subscription_version, tok_id,
          jsonb_build_object('confirm_url', p_confirm_url, 'unsubscribe_url', p_unsubscribe_url),
          'confirm:' || sub.id::text || ':' || sub.subscription_version || ':' || tok_id::text);
  return 'queued';
end;
$$;

-- Returns: confirmed | already_confirmed | expired | invalid
create or replace function public.system_newsletter_confirm(p_token_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  t public.subscription_tokens;
  sub public.newsletter_subscribers;
begin
  select * into t from public.subscription_tokens where token_hash = p_token_hash and purpose = 'confirm' for update;
  if not found then return 'invalid'; end if;
  select * into sub from public.newsletter_subscribers where id = t.subscriber_id for update;
  if t.used_at is not null then
    return case when sub.status = 'active' and sub.subscription_version = t.subscription_version
      then 'already_confirmed' else 'invalid' end;
  end if;
  if t.invalidated_at is not null or sub.subscription_version <> t.subscription_version or sub.status <> 'pending' then
    return 'invalid';
  end if;
  if t.expires_at < now() then return 'expired'; end if;

  update public.subscription_tokens set used_at = now() where id = t.id;
  update public.newsletter_subscribers set status = 'active', confirmed_at = now() where id = sub.id;
  -- A fresh, explicit double opt-in lifts a prior unsubscribe suppression only.
  delete from public.suppression_records where email_hash = private.email_hash(sub.email) and reason = 'unsubscribed';
  insert into public.consent_events (subscriber_id, email_hash, event, consent_version, source)
  values (sub.id, private.email_hash(sub.email), 'confirmed', sub.consent_version, 'confirmation_link');
  return 'confirmed';
end;
$$;

create or replace function private.unsubscribe_subscriber(p_sub public.newsletter_subscribers, p_source text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.newsletter_subscribers set status = 'unsubscribed', unsubscribed_at = now(),
    subscription_version = p_sub.subscription_version + 1 where id = p_sub.id;
  update public.subscription_tokens set invalidated_at = now()
    where subscriber_id = p_sub.id and purpose = 'confirm' and used_at is null and invalidated_at is null;
  update public.email_outbox set status = 'cancelled', cancelled_reason = 'unsubscribed', payload = '{}'::jsonb
    where subscriber_id = p_sub.id and status in ('pending', 'failed');
  insert into public.consent_events (subscriber_id, email_hash, event, source)
  values (p_sub.id, private.email_hash(p_sub.email), 'unsubscribed', p_source);
end;
$$;

-- Returns: unsubscribed | already_unsubscribed | invalid
create or replace function public.system_newsletter_unsubscribe_token(p_token_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  t public.subscription_tokens;
  sub public.newsletter_subscribers;
begin
  select * into t from public.subscription_tokens where token_hash = p_token_hash and purpose = 'unsubscribe' for update;
  if not found or t.expires_at < now() then return 'invalid'; end if;
  select * into sub from public.newsletter_subscribers where id = t.subscriber_id for update;
  insert into public.suppression_records (email_hash, reason) values (private.email_hash(sub.email), 'unsubscribed')
    on conflict (email_hash) do nothing;
  update public.subscription_tokens set used_at = coalesce(used_at, now()) where id = t.id;
  if sub.status = 'unsubscribed' then return 'already_unsubscribed'; end if;
  perform private.unsubscribe_subscriber(sub, 'unsubscribe_link');
  return 'unsubscribed';
end;
$$;

-- Unsubscribe by email address. Always suppresses; result is not exposed to the
-- visitor (neutral response) to avoid revealing whether an address is subscribed.
create or replace function public.system_newsletter_unsubscribe_email(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare sub public.newsletter_subscribers;
begin
  insert into public.suppression_records (email_hash, reason) values (private.email_hash(p_email), 'unsubscribed')
    on conflict (email_hash) do nothing;
  select * into sub from public.newsletter_subscribers where email = lower(trim(p_email)) for update;
  if found and sub.status <> 'unsubscribed' then
    perform private.unsubscribe_subscriber(sub, 'unsubscribe_form');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Outbox worker functions (service role only)
-- ---------------------------------------------------------------------------
create or replace function public.system_outbox_claim(p_worker text, p_limit int) returns setof public.email_outbox
language sql security definer set search_path = '' as $$
  update public.email_outbox o set status = 'processing', locked_at = now(), locked_by = p_worker, attempts = o.attempts + 1
  where o.id in (
    select id from public.email_outbox
    where (status = 'pending' and next_attempt_at <= now())
       or (status = 'processing' and locked_at < now() - interval '10 minutes')
    order by next_attempt_at
    for update skip locked
    limit least(greatest(p_limit, 1), 50)
  )
  returning o.*
$$;

-- Re-check consent, suppression, and subscription version immediately before sending.
-- Returns 'ok' or a cancellation reason (and cancels the job).
create or replace function public.system_outbox_precheck(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  j public.email_outbox;
  sub public.newsletter_subscribers;
  t public.subscription_tokens;
  v_reason text := null;
begin
  select * into j from public.email_outbox where id = p_id for update;
  if not found then return 'missing'; end if;
  if j.status <> 'processing' then return 'not_processing'; end if;
  if j.kind = 'newsletter_confirmation' then
    select * into sub from public.newsletter_subscribers where id = j.subscriber_id;
    select * into t from public.subscription_tokens where id = j.token_id;
    if sub.id is null then v_reason := 'subscriber_missing';
    elsif sub.status <> 'pending' then v_reason := 'subscriber_not_pending';
    elsif sub.subscription_version <> j.subscription_version then v_reason := 'version_superseded';
    elsif t.id is null or t.invalidated_at is not null or t.used_at is not null or t.expires_at < now() then v_reason := 'token_invalid';
    elsif exists (select 1 from public.suppression_records where email_hash = private.email_hash(sub.email)
                  and suppression_records.reason <> 'unsubscribed') then v_reason := 'suppressed';
    end if;
  end if;
  if v_reason is not null then
    update public.email_outbox set status = 'cancelled', cancelled_reason = v_reason, payload = '{}'::jsonb,
      locked_at = null, locked_by = null where id = p_id;
    return v_reason;
  end if;
  return 'ok';
end;
$$;

create or replace function public.system_outbox_mark_sent(p_id uuid, p_provider text, p_message_id text) returns void
language sql security definer set search_path = '' as $$
  update public.email_outbox set status = 'sent', sent_at = now(), provider = p_provider,
    provider_message_id = left(p_message_id, 200), payload = '{}'::jsonb, locked_at = null, locked_by = null,
    last_error = null
  where id = p_id and status = 'processing'
$$;

create or replace function public.system_outbox_mark_failed(p_id uuid, p_error text, p_retryable boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare j public.email_outbox;
begin
  select * into j from public.email_outbox where id = p_id for update;
  if not found or j.status <> 'processing' then return 'ignored'; end if;
  if not p_retryable or j.attempts >= j.max_attempts then
    update public.email_outbox set status = 'failed', last_error = left(p_error, 500), locked_at = null, locked_by = null
      where id = p_id;
    return 'failed';
  end if;
  update public.email_outbox set status = 'pending', last_error = left(p_error, 500), locked_at = null, locked_by = null,
    next_attempt_at = now() + least(interval '1 minute' * power(2, j.attempts), interval '60 minutes')
    where id = p_id;
  return 'retry_scheduled';
end;
$$;

-- Staff: requeue a failed job (re-validated by precheck before sending).
create or replace function public.outbox_requeue(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('outbox.view') then
    raise exception 'permission denied: outbox.view' using errcode = '42501';
  end if;
  update public.email_outbox set status = 'pending', attempts = 0, next_attempt_at = now(), last_error = null
    where id = p_id and status = 'failed' and payload <> '{}'::jsonb;
  if not found then raise exception 'only failed jobs with intact payloads can be requeued' using errcode = 'HM422'; end if;
  perform private.write_audit('outbox.requeued', 'email_outbox', p_id::text, null, '{}'::jsonb);
end;
$$;
revoke execute on function public.outbox_requeue(uuid) from public, anon;
grant execute on function public.outbox_requeue(uuid) to authenticated;

-- Staff views (owner only). Payload is never exposed (may contain one-time links).
create policy outbox_staff_read on public.email_outbox for select to authenticated using (private.has_permission('outbox.view'));
grant select (id, kind, to_email, status, attempts, max_attempts, next_attempt_at, last_error, provider, sent_at,
  cancelled_reason, created_at, updated_at) on public.email_outbox to authenticated;

create policy subscribers_owner_read on public.newsletter_subscribers for select to authenticated
  using (private.has_permission('subscribers.view'));
grant select on public.newsletter_subscribers to authenticated;
create policy consent_owner_read on public.consent_events for select to authenticated
  using (private.has_permission('subscribers.view'));
grant select on public.consent_events to authenticated;
create policy suppression_owner_read on public.suppression_records for select to authenticated
  using (private.has_permission('subscribers.view'));
grant select on public.suppression_records to authenticated;

-- Authorized export of subscriber list including consent and suppression state.
create or replace function public.subscribers_export() returns table (
  email text, status text, consent_version text, source text, requested_at timestamptz, confirmed_at timestamptz,
  unsubscribed_at timestamptz, suppressed boolean, suppression_reason text
)
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('subscribers.view') then
    raise exception 'permission denied: subscribers.view' using errcode = '42501';
  end if;
  perform private.write_audit('subscribers.exported', 'newsletter_subscribers', null, null, '{}'::jsonb);
  return query
    select s.email, s.status, s.consent_version, s.source, s.requested_at, s.confirmed_at, s.unsubscribed_at,
      (r.email_hash is not null), r.reason
    from public.newsletter_subscribers s
    left join public.suppression_records r on r.email_hash = private.email_hash(s.email)
    order by s.created_at;
end;
$$;
revoke execute on function public.subscribers_export() from public, anon;
grant execute on function public.subscribers_export() to authenticated;

-- Staff can manually suppress an address (e.g., a complaint received by email).
create or replace function public.suppression_add(p_email text, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare sub public.newsletter_subscribers;
begin
  if not private.has_permission('subscribers.view') then
    raise exception 'permission denied: subscribers.view' using errcode = '42501';
  end if;
  if p_reason not in ('bounce', 'complaint', 'manual') then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  insert into public.suppression_records (email_hash, reason, note) values (private.email_hash(p_email), p_reason, left(p_note, 300))
    on conflict (email_hash) do update set reason = excluded.reason, note = excluded.note;
  select * into sub from public.newsletter_subscribers where email = lower(trim(p_email)) for update;
  if found and sub.status <> 'unsubscribed' then
    perform private.unsubscribe_subscriber(sub, 'staff_suppression');
  end if;
  insert into public.consent_events (subscriber_id, email_hash, event, source)
    values (sub.id, private.email_hash(p_email), 'suppressed', 'staff');
  perform private.write_audit('subscribers.suppressed', 'suppression_record', null, null, jsonb_build_object('reason', p_reason));
end;
$$;
revoke execute on function public.suppression_add(text, text, text) from public, anon;
grant execute on function public.suppression_add(text, text, text) to authenticated;

-- Queue a staff email (invite / recovery). Called by the server as the
-- authenticated owner (invite) or as the system (recovery).
create or replace function public.system_queue_staff_email(p_kind text, p_to text, p_payload jsonb, p_key text) returns void
language sql security definer set search_path = '' as $$
  insert into public.email_outbox (kind, to_email, payload, idempotency_key, max_attempts)
  values (p_kind, lower(p_to), p_payload, p_key, 3)
  on conflict (idempotency_key) do nothing
$$;

-- Lock down: system functions are service-role only.
do $$
declare f text;
begin
  foreach f in array array[
    'public.system_rate_limit(text, int, int)',
    'public.system_submit_inquiry(jsonb, text)',
    'public.system_newsletter_request(text, text, text, text, text, text, text, text)',
    'public.system_newsletter_confirm(text)',
    'public.system_newsletter_unsubscribe_token(text)',
    'public.system_newsletter_unsubscribe_email(text)',
    'public.system_outbox_claim(text, int)',
    'public.system_outbox_precheck(uuid)',
    'public.system_outbox_mark_sent(uuid, text, text)',
    'public.system_outbox_mark_failed(uuid, text, boolean)',
    'public.system_queue_staff_email(text, text, jsonb, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke execute on function private.unsubscribe_subscriber(public.newsletter_subscribers, text) from public, anon, authenticated;
revoke execute on function private.email_hash(text) from public, anon, authenticated;

grant select on public.newsletter_subscribers, public.consent_events, public.subscription_tokens,
  public.suppression_records, public.email_outbox, public.advertiser_inquiries, public.rate_limit_hits to service_role;

-- ---------------------------------------------------------------------------
-- Media assets (metadata for files in Supabase Storage)
-- ---------------------------------------------------------------------------
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('public-media', 'private-files')),
  object_path text not null check (object_path ~ '^[a-z0-9/_.-]{3,300}$'),
  mime_type text not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')),
  byte_size int not null check (byte_size > 0 and byte_size <= 10485760),
  alt_text text check (alt_text is null or length(alt_text) <= 300),
  purpose text not null check (purpose in ('content', 'creative', 'campaign_document')),
  uploaded_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (bucket, object_path)
);
alter table public.media_assets enable row level security;
create policy media_staff_read on public.media_assets for select to authenticated
  using (private.has_permission('content.view'));
create policy media_staff_insert on public.media_assets for insert to authenticated
  with check (
    (purpose = 'content' and bucket = 'public-media' and private.has_permission('media.upload'))
    or (purpose in ('creative', 'campaign_document') and private.has_permission('sponsors.manage'))
  );
grant select on public.media_assets to authenticated;
grant insert (bucket, object_path, mime_type, byte_size, alt_text, purpose) on public.media_assets to authenticated;
grant select on public.media_assets to service_role;

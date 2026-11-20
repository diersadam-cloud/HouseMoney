-- House Money — sponsorship management, placements, aggregate analytics,
-- retention/legal hold, and storage buckets/policies.
--
-- Commercial rules enforced here:
-- * Only fixed, agreed fees are representable (no per-lead / per-application /
--   per-loan / per-closing pricing fields exist).
-- * Public visitors can see ONLY approved creative in live placements, through
--   a narrow SECURITY DEFINER function returning display fields.
-- * Covered mortgage-advertising records are retained >= 24 months after last
--   dissemination; legal holds block deletion entirely.

create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null check (length(legal_name) between 1 and 200),
  display_name text not null check (length(display_name) between 1 and 120),
  website text check (website is null or (website ~ '^https://[^\s<>"]+$' and length(website) <= 500)),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'verified')),
  verification_notes text check (verification_notes is null or length(verification_notes) <= 2000),
  verified_at timestamptz,
  verified_by uuid references auth.users (id),
  is_mortgage_advertiser boolean not null default false,
  nmls_id text check (nmls_id is null or nmls_id ~ '^[0-9]{1,12}$'),
  licensing_notes text check (licensing_notes is null or length(licensing_notes) <= 2000),
  default_disclosure text check (default_disclosure is null or length(default_disclosure) <= 1000),
  is_demo boolean not null default false,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sponsor_verification_consistency check (
    (verification_status = 'verified' and verified_at is not null and verified_by is not null)
    or verification_status = 'unverified')
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sponsors (id) on delete restrict,
  name text not null check (length(name) between 1 and 200),
  status text not null default 'draft' check (status in ('draft', 'approved', 'suspended', 'ended')),
  fixed_fee_cents bigint not null check (fixed_fee_cents >= 0 and fixed_fee_cents <= 100000000000),
  currency text not null default 'USD' check (currency = 'USD'),
  pricing_basis text not null check (length(pricing_basis) between 10 and 4000), -- documented advertising value / services
  deliverables text not null check (length(deliverables) between 3 and 4000),
  contract_reference text check (contract_reference is null or length(contract_reference) <= 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  suspended_at timestamptz,
  suspended_reason text check (suspended_reason is null or length(suspended_reason) <= 1000),
  covered_mortgage_advertising boolean not null default false,
  retention_months int not null default 24,
  legal_hold boolean not null default false,
  legal_hold_reason text,
  first_disseminated_at timestamptz,
  last_disseminated_at timestamptz,
  is_demo boolean not null default false,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_dates check (ends_at > starts_at),
  constraint campaign_retention_minimum check (retention_months >= 24 and retention_months <= 240),
  constraint campaign_hold_reason check (not legal_hold or legal_hold_reason is not null)
);
create index campaigns_sponsor_idx on public.campaigns (sponsor_id);

create table public.campaign_documents (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete restrict,
  kind text not null check (kind in ('pricing_support', 'agreement', 'supporting_material', 'approval_record')),
  storage_path text not null check (storage_path ~ '^[a-z0-9/_.-]{3,300}$'),
  file_name text not null check (length(file_name) between 1 and 200),
  mime_type text not null check (mime_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  byte_size int not null check (byte_size > 0 and byte_size <= 10485760),
  uploaded_by uuid references auth.users (id) default auth.uid(),
  uploaded_at timestamptz not null default now()
);
create trigger campaign_documents_immutable before update on public.campaign_documents
  for each row execute function private.block_mutation();

create table public.creative_revisions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete restrict,
  version int not null,
  label_type text not null check (label_type in ('advertisement', 'sponsored_by')),
  headline text not null check (length(headline) between 1 and 120),
  body text not null check (length(body) between 1 and 400),
  image_path text check (image_path is null or image_path ~ '^creatives/[a-z0-9/_.-]{3,300}$'),
  image_alt text check (image_alt is null or length(image_alt) <= 300),
  destination_url text not null check (destination_url ~ '^https://[^\s<>"]+$' and length(destination_url) <= 1000),
  disclosure_text text check (disclosure_text is null or length(disclosure_text) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'retired')),
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  decision_notes text check (decision_notes is null or length(decision_notes) <= 2000),
  first_disseminated_at timestamptz,
  last_disseminated_at timestamptz,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (campaign_id, version),
  constraint creative_image_alt check (image_path is null or image_alt is not null)
);

-- Creative content is immutable; only decision/dissemination metadata may change.
create or replace function private.creative_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.campaign_id, new.version, new.label_type, new.headline, new.body, new.image_path, new.image_alt,
      new.destination_url, new.disclosure_text, new.created_by, new.created_at)
     is distinct from
     (old.campaign_id, old.version, old.label_type, old.headline, old.body, old.image_path, old.image_alt,
      old.destination_url, old.disclosure_text, old.created_by, old.created_at) then
    raise exception 'creative content is immutable; create a new creative version' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger creative_revisions_immutable before update on public.creative_revisions
  for each row execute function private.creative_immutable();

create table public.placement_slots (
  key text primary key check (key ~ '^[a-z_]{3,40}$'),
  name text not null,
  description text not null,
  location text not null
);
insert into public.placement_slots (key, name, description, location) values
  ('home_feature', 'Homepage sponsor feature', 'One text/image unit below the featured guides section.', '/'),
  ('guide_inline', 'Guide sponsor unit', 'One unit after the article body on guide pages.', '/learn/[slug]'),
  ('video_sidebar', 'Episode sponsor unit', 'One unit beside episode details.', '/videos/[slug]'),
  ('tools_directory', 'Tools directory sponsor unit', 'One unit on the calculator directory, separate from any calculator.', '/tools');

create table public.placements (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete restrict,
  slot_key text not null references public.placement_slots (key),
  creative_revision_id uuid not null references public.creative_revisions (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'suspended', 'ended')),
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint placement_dates check (ends_at > starts_at)
);
create index placements_slot_idx on public.placements (slot_key, starts_at);

do $$
declare t text;
begin
  foreach t in array array['sponsors', 'campaigns', 'placements'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- Placement creative must belong to the same campaign.
create or replace function private.placement_consistency() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.creative_revisions c where c.id = new.creative_revision_id and c.campaign_id = new.campaign_id) then
    raise exception 'creative must belong to the placement''s campaign' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger placements_consistency before insert or update on public.placements
  for each row execute function private.placement_consistency();

-- Generic row audit for commercial tables.
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.write_audit(tg_table_name || '.' || lower(tg_op), tg_table_name,
    coalesce(new.id, old.id)::text, null, '{}'::jsonb);
  return coalesce(new, old);
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['sponsors', 'campaigns', 'campaign_documents', 'creative_revisions', 'placements'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
end $$;

-- Retention: block deletion of covered records within retention or on legal hold.
create or replace function private.campaign_retention_until(c public.campaigns) returns timestamptz
language sql stable set search_path = '' as $$
  select greatest(coalesce(c.last_disseminated_at, c.ends_at), c.ends_at) + make_interval(months => c.retention_months)
$$;

create or replace function private.guard_campaign_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.campaigns;
begin
  if tg_table_name = 'campaigns' then
    c := old;
  else
    select * into c from public.campaigns where id = old.campaign_id;
  end if;
  if c.legal_hold then
    raise exception 'record is under legal hold' using errcode = '42501';
  end if;
  if (c.first_disseminated_at is not null or c.status <> 'draft') and now() < private.campaign_retention_until(c) then
    raise exception 'record is within its retention period (until %)', private.campaign_retention_until(c) using errcode = '42501';
  end if;
  return old;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['campaigns', 'campaign_documents', 'creative_revisions', 'placements'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.guard_campaign_delete()', t || '_retention', t);
  end loop;
end $$;

alter table public.sponsors enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_documents enable row level security;
alter table public.creative_revisions enable row level security;
alter table public.placement_slots enable row level security;
alter table public.placements enable row level security;

create policy placement_slots_read on public.placement_slots for select to anon, authenticated using (true);
grant select on public.placement_slots to anon, authenticated;

-- Staff: view for sponsors.view; writes for sponsors.manage. Verification and
-- creative approval go through functions (audited, with explicit checks).
do $$
declare t text;
begin
  foreach t in array array['sponsors', 'campaigns', 'campaign_documents', 'creative_revisions', 'placements'] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.has_permission(''sponsors.view''))', t || '_staff_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.has_permission(''sponsors.manage''))', t || '_owner_insert', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
end $$;
-- Column-level insert grants: initial states (unverified, draft, pending), demo flags,
-- and authorship columns cannot be supplied by the client.
grant insert (legal_name, display_name, website, is_mortgage_advertiser, nmls_id, licensing_notes, default_disclosure)
  on public.sponsors to authenticated;
grant insert (sponsor_id, name, fixed_fee_cents, pricing_basis, deliverables, contract_reference, starts_at, ends_at,
  covered_mortgage_advertising, retention_months) on public.campaigns to authenticated;
grant insert (campaign_id, kind, storage_path, file_name, mime_type, byte_size) on public.campaign_documents to authenticated;
grant insert (campaign_id, version, label_type, headline, body, image_path, image_alt, destination_url, disclosure_text)
  on public.creative_revisions to authenticated;
grant insert (campaign_id, slot_key, creative_revision_id, starts_at, ends_at) on public.placements to authenticated;

-- Updates allowed for owners on mutable fields only (column grants).
create policy sponsors_owner_update on public.sponsors for update to authenticated
  using (private.has_permission('sponsors.manage')) with check (private.has_permission('sponsors.manage'));
grant update (legal_name, display_name, website, is_mortgage_advertiser, nmls_id, licensing_notes, default_disclosure)
  on public.sponsors to authenticated;
create policy campaigns_owner_update on public.campaigns for update to authenticated
  using (private.has_permission('sponsors.manage')) with check (private.has_permission('sponsors.manage'));
grant update (name, fixed_fee_cents, pricing_basis, deliverables, contract_reference, starts_at, ends_at,
  covered_mortgage_advertising, retention_months) on public.campaigns to authenticated;
create policy placements_owner_update on public.placements for update to authenticated
  using (private.has_permission('sponsors.manage')) with check (private.has_permission('sponsors.manage'));
grant update (starts_at, ends_at) on public.placements to authenticated;
create policy campaigns_owner_delete on public.campaigns for delete to authenticated
  using (private.has_permission('sponsors.manage'));
grant delete on public.campaigns to authenticated;

-- Sponsor identity changes after verification reset verification.
create or replace function private.sponsor_reverify() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.legal_name, new.display_name, new.website, new.nmls_id) is distinct from
     (old.legal_name, old.display_name, old.website, old.nmls_id)
     and new.verification_status = old.verification_status and old.verification_status = 'verified'
     and new.verified_at = old.verified_at then
    new.verification_status := 'unverified';
    new.verified_at := null;
    new.verified_by := null;
  end if;
  return new;
end;
$$;
create trigger sponsors_reverify before update on public.sponsors
  for each row execute function private.sponsor_reverify();

create or replace function public.sponsor_set_verification(p_id uuid, p_verified boolean, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('sponsors.manage') then
    raise exception 'permission denied: sponsors.manage' using errcode = '42501';
  end if;
  if p_verified and coalesce(length(trim(p_notes)), 0) < 10 then
    raise exception 'verification notes must describe how identity was verified' using errcode = 'HM422';
  end if;
  update public.sponsors set
    verification_status = case when p_verified then 'verified' else 'unverified' end,
    verified_at = case when p_verified then now() end,
    verified_by = case when p_verified then auth.uid() end,
    verification_notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.creative_decide(p_id uuid, p_decision text, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
declare cr public.creative_revisions;
begin
  if not private.has_permission('sponsors.manage') then
    raise exception 'permission denied: sponsors.manage' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected', 'retired') then
    raise exception 'invalid decision' using errcode = '22023';
  end if;
  select * into cr from public.creative_revisions where id = p_id for update;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  if p_decision in ('approved', 'rejected') and cr.status <> 'pending' then
    raise exception 'only pending creative can be approved or rejected' using errcode = 'HM422';
  end if;
  update public.creative_revisions set status = p_decision, decided_by = auth.uid(), decided_at = now(),
    decision_notes = nullif(trim(coalesce(p_notes, '')), '') where id = p_id;
end;
$$;

-- Campaign lifecycle: approve (requires verified sponsor), suspend immediately, end, legal hold.
create or replace function public.campaign_set_status(p_id uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.campaigns;
  s public.sponsors;
begin
  if not private.has_permission('sponsors.manage') then
    raise exception 'permission denied: sponsors.manage' using errcode = '42501';
  end if;
  select * into c from public.campaigns where id = p_id for update;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  select * into s from public.sponsors where id = c.sponsor_id;
  if p_status = 'approved' and s.verification_status <> 'verified' then
    raise exception 'sponsor identity must be verified before approval' using errcode = 'HM422';
  end if;
  if p_status = 'suspended' and coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'a suspension reason is required' using errcode = 'HM422';
  end if;
  if p_status not in ('draft', 'approved', 'suspended', 'ended') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  update public.campaigns set status = p_status,
    suspended_at = case when p_status = 'suspended' then now() else suspended_at end,
    suspended_reason = case when p_status = 'suspended' then p_reason else suspended_reason end
  where id = p_id;
  if p_status = 'suspended' then
    update public.placements set status = 'suspended' where campaign_id = p_id and status = 'scheduled';
  end if;
end;
$$;

create or replace function public.placement_set_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('sponsors.manage') then
    raise exception 'permission denied: sponsors.manage' using errcode = '42501';
  end if;
  if p_status not in ('scheduled', 'suspended', 'ended') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  update public.placements set status = p_status where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.campaign_set_legal_hold(p_id uuid, p_hold boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission('sponsors.manage') then
    raise exception 'permission denied: sponsors.manage' using errcode = '42501';
  end if;
  update public.campaigns set legal_hold = p_hold, legal_hold_reason = case when p_hold then p_reason end where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.sponsor_set_verification(uuid, boolean, text)',
    'public.creative_decide(uuid, text, text)',
    'public.campaign_set_status(uuid, text, text)',
    'public.placement_set_status(uuid, text)',
    'public.campaign_set_legal_hold(uuid, boolean, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Live placement for a slot: approved creative, approved campaign, verified sponsor,
-- within both campaign and placement windows, not suspended. Display fields only.
create or replace function public.get_live_placement(p_slot text) returns table (
  placement_id uuid, label_type text, sponsor_name text, headline text, body text, image_path text,
  image_alt text, disclosure_text text, is_demo boolean
)
language sql stable security definer set search_path = '' as $$
  select p.id, cr.label_type, s.display_name, cr.headline, cr.body, cr.image_path, cr.image_alt,
    coalesce(cr.disclosure_text, s.default_disclosure), (s.is_demo or c.is_demo)
  from public.placements p
  join public.campaigns c on c.id = p.campaign_id
  join public.sponsors s on s.id = c.sponsor_id
  join public.creative_revisions cr on cr.id = p.creative_revision_id
  where p.slot_key = p_slot
    and p.status = 'scheduled' and now() >= p.starts_at and now() < p.ends_at
    and c.status = 'approved' and now() >= c.starts_at and now() < c.ends_at
    and s.verification_status = 'verified'
    and cr.status = 'approved'
  order by p.starts_at desc
  limit 1
$$;
revoke execute on function public.get_live_placement(text) from public;
grant execute on function public.get_live_placement(text) to anon, authenticated, service_role;

-- Destination for a sponsored click (server-side redirect; never from a query string).
create or replace function public.system_placement_destination(p_placement_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select cr.destination_url
  from public.placements p
  join public.campaigns c on c.id = p.campaign_id
  join public.sponsors s on s.id = c.sponsor_id
  join public.creative_revisions cr on cr.id = p.creative_revision_id
  where p.id = p_placement_id and p.status = 'scheduled' and now() >= p.starts_at and now() < p.ends_at
    and c.status = 'approved' and s.verification_status = 'verified' and cr.status = 'approved'
$$;

-- ---------------------------------------------------------------------------
-- Aggregate analytics (no identifiers, no financial values, daily counts)
-- ---------------------------------------------------------------------------
create table public.aggregate_analytics (
  day date not null,
  metric text not null check (metric in (
    'content_view', 'calculator_started', 'calculator_completed', 'newsletter_requested',
    'newsletter_confirmed', 'placement_rendered', 'placement_clicked', 'inquiry_submitted', 'campaign_arrival')),
  dimension text not null default '' check (length(dimension) <= 120),
  count bigint not null default 0,
  primary key (day, metric, dimension)
);
alter table public.aggregate_analytics enable row level security;
create policy analytics_staff_read on public.aggregate_analytics for select to authenticated
  using (private.has_permission('reports.view'));
grant select on public.aggregate_analytics to authenticated;
grant select on public.aggregate_analytics to service_role;

create or replace function public.system_record_metric(p_metric text, p_dimension text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.aggregate_analytics as a (day, metric, dimension, count)
  values ((now() at time zone 'America/New_York')::date, p_metric, coalesce(p_dimension, ''), 1)
  on conflict (day, metric, dimension) do update set count = a.count + 1;
  if p_metric = 'placement_rendered' and p_dimension ~ '^[0-9a-f-]{36}$' then
    update public.creative_revisions cr set
      first_disseminated_at = coalesce(cr.first_disseminated_at, now()), last_disseminated_at = now()
    from public.placements p where p.id = p_dimension::uuid and cr.id = p.creative_revision_id;
    update public.campaigns c set
      first_disseminated_at = coalesce(c.first_disseminated_at, now()), last_disseminated_at = now()
    from public.placements p where p.id = p_dimension::uuid and c.id = p.campaign_id;
  end if;
end;
$$;
revoke execute on function public.system_record_metric(text, text) from public, anon, authenticated;
grant execute on function public.system_record_metric(text, text) to service_role;
revoke execute on function public.system_placement_destination(uuid) from public, anon, authenticated;
grant execute on function public.system_placement_destination(uuid) to service_role;

-- The audit_row trigger would log every dissemination timestamp bump; skip those.
create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and tg_table_name in ('campaigns', 'creative_revisions')
     and (to_jsonb(new) - 'first_disseminated_at' - 'last_disseminated_at' - 'updated_at')
       = (to_jsonb(old) - 'first_disseminated_at' - 'last_disseminated_at' - 'updated_at') then
    return new;
  end if;
  perform private.write_audit(tg_table_name || '.' || lower(tg_op), tg_table_name,
    coalesce(new.id, old.id)::text, null,
    case when tg_op = 'UPDATE' then jsonb_build_object('status', to_jsonb(new) -> 'status') else '{}'::jsonb end);
  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage buckets and policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-media', 'public-media', true, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('private-files', 'private-files', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- public-media: anyone can fetch an object by URL (public bucket); listing is not granted.
-- Uploads: content images by editors/owners; creative images (creatives/…) by owners.
create policy public_media_staff_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'public-media' and (
      (name like 'content/%' and private.has_permission('media.upload'))
      or (name like 'creatives/%' and private.has_permission('sponsors.manage'))
    )
  );
create policy public_media_staff_list on storage.objects for select to authenticated
  using (bucket_id = 'public-media' and private.has_permission('content.view'));

-- private-files: campaign documents, pricing support. Owners write; sponsor viewers read.
create policy private_files_read on storage.objects for select to authenticated
  using (bucket_id = 'private-files' and private.has_permission('sponsors.view'));
create policy private_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'private-files' and private.has_permission('sponsors.manage'));
-- No update/delete policies: stored records are retained; removal is an operator procedure (OPERATIONS.md).

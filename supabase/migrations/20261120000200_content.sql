-- House Money — editorial content: identity, immutable revisions, review decisions
-- tied to an exact revision, and a separate public published snapshot.
--
-- Workflow: draft -> submitted -> reviewed -> published -> archived
-- * Editors never write tables directly; every change goes through a
--   SECURITY DEFINER function that checks permissions, MFA, and state.
-- * Saving creates a NEW immutable revision; the live snapshot is untouched.
-- * Publishing atomically verifies authorization + approval of the exact
--   revision, replaces the snapshot, and writes an audit event.

create type public.content_kind as enum ('article', 'video');
create type public.content_status as enum ('draft', 'submitted', 'reviewed', 'published', 'archived');
create type public.review_outcome as enum ('approved', 'changes_requested');

create table public.content_topics (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  description text not null default '',
  sort_order int not null default 0
);
alter table public.content_topics enable row level security;
create policy content_topics_read on public.content_topics for select to anon, authenticated using (true);
grant select on public.content_topics to anon, authenticated;
grant select, insert, update, delete on public.content_topics to service_role;

insert into public.content_topics (slug, name, description, sort_order) values
  ('payments', 'Mortgage payments', 'What goes into a monthly payment and why it changes.', 1),
  ('budgeting', 'Budgeting', 'Working out what fits your finances before you shop.', 2),
  ('down-payment', 'Down payment & closing', 'Cash you need up front and at the closing table.', 3),
  ('credit-debt', 'Credit & debt', 'How existing debts and credit shape your options.', 4),
  ('escrow', 'Escrow, taxes & insurance', 'The parts of the payment that move over time.', 5),
  ('loan-estimates', 'Comparing loans', 'Reading and comparing official loan documents.', 6),
  ('ownership', 'Owning a home', 'Costs and decisions after you get the keys.', 7);

create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  kind public.content_kind not null,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  status public.content_status not null default 'draft',
  current_revision_id uuid,
  published_revision_id uuid,
  next_review_due date,
  is_demo boolean not null default false, -- local/staging demonstration fixtures only
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, slug)
);
create index content_items_status_idx on public.content_items (status);

create table public.content_revisions (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.content_items (id) on delete restrict,
  revision_number int not null check (revision_number >= 1),
  title text not null check (length(title) between 1 and 200),
  summary text not null check (length(summary) between 1 and 600),
  body_markdown text not null default '' check (length(body_markdown) <= 200000),
  topic text not null references public.content_topics (slug),
  author_name text not null check (length(author_name) between 1 and 120),
  related_tool text check (related_tool in ('mortgage-payment', 'affordability', 'cash-to-close')),
  related_slugs text[] not null default '{}' check (cardinality(related_slugs) <= 10),
  -- Video-specific fields (null for articles)
  youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  chapters jsonb not null default '[]'::jsonb check (jsonb_typeof(chapters) = 'array'),
  transcript text check (transcript is null or length(transcript) <= 300000),
  sponsorship_disclosure text check (sponsorship_disclosure is null or length(sponsorship_disclosure) <= 600),
  -- Revision metadata
  change_note text check (change_note is null or length(change_note) <= 500),
  is_correction boolean not null default false,
  correction_note text check (correction_note is null or length(correction_note) <= 600),
  review_items text check (review_items is null or length(review_items) <= 4000), -- unresolved claims to verify
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (content_id, revision_number),
  constraint correction_requires_note check (not is_correction or correction_note is not null)
);
create index content_revisions_content_idx on public.content_revisions (content_id, revision_number desc);

alter table public.content_items
  add constraint content_items_current_revision_fk foreign key (current_revision_id) references public.content_revisions (id),
  add constraint content_items_published_revision_fk foreign key (published_revision_id) references public.content_revisions (id);

-- Revisions are immutable once written.
create trigger content_revisions_immutable before update or delete on public.content_revisions
  for each row execute function private.block_mutation();

create table public.source_references (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references public.content_revisions (id) on delete restrict,
  position int not null check (position between 0 and 49),
  title text not null check (length(title) between 1 and 300),
  publisher text check (publisher is null or length(publisher) <= 200),
  url text not null check (url ~ '^https://[^\s<>"]+$' and length(url) <= 2000),
  accessed_on date,
  unique (revision_id, position)
);
create trigger source_references_immutable before update or delete on public.source_references
  for each row execute function private.block_mutation();

create table public.review_decisions (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.content_items (id) on delete restrict,
  revision_id uuid not null references public.content_revisions (id) on delete restrict,
  reviewer_id uuid not null references auth.users (id),
  reviewer_name text not null,
  reviewer_qualification text not null,
  decision public.review_outcome not null,
  notes text check (notes is null or length(notes) <= 4000),
  next_review_due date,
  decided_at timestamptz not null default now()
);
create index review_decisions_revision_idx on public.review_decisions (revision_id, decided_at desc);
create trigger review_decisions_immutable before update or delete on public.review_decisions
  for each row execute function private.block_mutation();

-- Public snapshot. Written ONLY by publish/unpublish functions.
create table public.published_content (
  content_id uuid primary key references public.content_items (id) on delete restrict,
  kind public.content_kind not null,
  slug text not null,
  revision_id uuid not null references public.content_revisions (id),
  title text not null,
  summary text not null,
  body_markdown text not null,
  topic text not null references public.content_topics (slug),
  author_name text not null,
  sources jsonb not null default '[]'::jsonb,
  related_tool text,
  related_slugs text[] not null default '{}',
  youtube_id text,
  chapters jsonb not null default '[]'::jsonb,
  transcript text,
  sponsorship_disclosure text,
  reviewer_name text,
  reviewer_qualification text,
  reviewed_at timestamptz,
  corrections jsonb not null default '[]'::jsonb,
  first_published_at timestamptz not null,
  published_at timestamptz not null,
  next_review_due date,
  is_demo boolean not null default false,
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(summary, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(body_markdown, '') || ' ' || coalesce(transcript, '')), 'C')
  ) stored,
  unique (kind, slug)
);
create index published_content_search_idx on public.published_content using gin (search);
create index published_content_topic_idx on public.published_content (kind, topic, published_at desc);

alter table public.content_items enable row level security;
alter table public.content_revisions enable row level security;
alter table public.source_references enable row level security;
alter table public.review_decisions enable row level security;
alter table public.published_content enable row level security;

-- Staff (active, MFA) may read workflow tables. No direct writes for anyone.
create policy content_items_staff_read on public.content_items for select to authenticated
  using (private.has_permission('content.view'));
create policy content_revisions_staff_read on public.content_revisions for select to authenticated
  using (private.has_permission('content.view'));
create policy source_references_staff_read on public.source_references for select to authenticated
  using (private.has_permission('content.view'));
create policy review_decisions_staff_read on public.review_decisions for select to authenticated
  using (private.has_permission('content.view'));
grant select on public.content_items, public.content_revisions, public.source_references, public.review_decisions to authenticated;

-- Published snapshots are intentionally public. Demo fixtures are flagged in the app.
create policy published_content_public_read on public.published_content for select to anon, authenticated using (true);
grant select on public.published_content to anon, authenticated;

grant select on public.content_items, public.content_revisions, public.source_references,
  public.review_decisions, public.published_content to service_role;

create trigger content_items_touch before update on public.content_items
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Workflow functions
-- ---------------------------------------------------------------------------
create or replace function private.insert_revision(
  p_content_id uuid, p_kind public.content_kind, p_fields jsonb, p_sources jsonb
) returns public.content_revisions
language plpgsql security definer set search_path = '' as $$
declare
  next_no int;
  rev public.content_revisions;
  src jsonb;
  idx int := 0;
begin
  if jsonb_typeof(coalesce(p_sources, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_sources, '[]'::jsonb)) > 50 then
    raise exception 'sources must be an array of at most 50 items' using errcode = '22023';
  end if;
  if p_kind = 'video' and coalesce(p_fields ->> 'youtube_id', '') !~ '^[A-Za-z0-9_-]{11}$' then
    raise exception 'videos require a valid 11-character YouTube ID' using errcode = '22023';
  end if;
  if p_kind = 'article' and (p_fields ->> 'youtube_id') is not null then
    raise exception 'articles do not have a YouTube ID' using errcode = '22023';
  end if;

  select coalesce(max(revision_number), 0) + 1 into next_no
  from public.content_revisions where content_id = p_content_id;

  insert into public.content_revisions (
    content_id, revision_number, title, summary, body_markdown, topic, author_name, related_tool,
    related_slugs, youtube_id, chapters, transcript, sponsorship_disclosure, change_note,
    is_correction, correction_note, review_items, created_by
  ) values (
    p_content_id, next_no,
    trim(p_fields ->> 'title'),
    trim(p_fields ->> 'summary'),
    coalesce(p_fields ->> 'body_markdown', ''),
    p_fields ->> 'topic',
    trim(p_fields ->> 'author_name'),
    nullif(p_fields ->> 'related_tool', ''),
    coalesce(array(select jsonb_array_elements_text(coalesce(p_fields -> 'related_slugs', '[]'::jsonb))), '{}'),
    nullif(p_fields ->> 'youtube_id', ''),
    coalesce(p_fields -> 'chapters', '[]'::jsonb),
    nullif(p_fields ->> 'transcript', ''),
    nullif(trim(coalesce(p_fields ->> 'sponsorship_disclosure', '')), ''),
    nullif(trim(coalesce(p_fields ->> 'change_note', '')), ''),
    coalesce((p_fields ->> 'is_correction')::boolean, false),
    nullif(trim(coalesce(p_fields ->> 'correction_note', '')), ''),
    nullif(trim(coalesce(p_fields ->> 'review_items', '')), ''),
    auth.uid()
  ) returning * into rev;

  for src in select * from jsonb_array_elements(coalesce(p_sources, '[]'::jsonb)) loop
    insert into public.source_references (revision_id, position, title, publisher, url, accessed_on)
    values (rev.id, idx, trim(src ->> 'title'), nullif(trim(coalesce(src ->> 'publisher', '')), ''),
            trim(src ->> 'url'), nullif(src ->> 'accessed_on', '')::date);
    idx := idx + 1;
  end loop;
  return rev;
end;
$$;

create or replace function public.content_create(
  p_kind public.content_kind, p_slug text, p_fields jsonb, p_sources jsonb default '[]'::jsonb
) returns public.content_items
language plpgsql security definer set search_path = '' as $$
declare
  item public.content_items;
  rev public.content_revisions;
begin
  if not private.has_permission('content.edit') then
    raise exception 'permission denied: content.edit' using errcode = '42501';
  end if;
  insert into public.content_items (kind, slug, created_by) values (p_kind, p_slug, auth.uid()) returning * into item;
  rev := private.insert_revision(item.id, p_kind, p_fields, p_sources);
  update public.content_items set current_revision_id = rev.id where id = item.id returning * into item;
  perform private.write_audit('content.created', 'content_item', item.id::text, rev.id,
    jsonb_build_object('kind', p_kind, 'slug', p_slug));
  return item;
end;
$$;

-- Save edits as a new revision. Returns an edit conflict (HM409) if someone else
-- saved since the caller loaded p_base_revision_id.
create or replace function public.content_save_revision(
  p_content_id uuid, p_base_revision_id uuid, p_fields jsonb, p_sources jsonb default '[]'::jsonb
) returns public.content_revisions
language plpgsql security definer set search_path = '' as $$
declare
  item public.content_items;
  rev public.content_revisions;
begin
  if not private.has_permission('content.edit') then
    raise exception 'permission denied: content.edit' using errcode = '42501';
  end if;
  select * into item from public.content_items where id = p_content_id for update;
  if not found then
    raise exception 'content not found' using errcode = 'P0002';
  end if;
  if item.current_revision_id is distinct from p_base_revision_id then
    raise exception 'edit conflict: this content changed since you opened it' using errcode = 'HM409';
  end if;
  rev := private.insert_revision(item.id, item.kind, p_fields, p_sources);
  -- The live snapshot (published_content) is NOT modified here.
  update public.content_items set current_revision_id = rev.id, status = 'draft' where id = item.id;
  perform private.write_audit('content.revision_saved', 'content_item', item.id::text, rev.id,
    jsonb_build_object('revision_number', rev.revision_number, 'is_correction', rev.is_correction));
  return rev;
end;
$$;

create or replace function public.content_submit(p_content_id uuid, p_revision_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  item public.content_items;
begin
  if not private.has_permission('content.edit') then
    raise exception 'permission denied: content.edit' using errcode = '42501';
  end if;
  select * into item from public.content_items where id = p_content_id for update;
  if not found then raise exception 'content not found' using errcode = 'P0002'; end if;
  if item.current_revision_id is distinct from p_revision_id then
    raise exception 'edit conflict: a newer revision exists' using errcode = 'HM409';
  end if;
  if item.status <> 'draft' then
    raise exception 'only drafts can be submitted (current status: %)', item.status using errcode = 'HM422';
  end if;
  update public.content_items set status = 'submitted' where id = item.id;
  perform private.write_audit('content.submitted', 'content_item', item.id::text, p_revision_id, '{}'::jsonb);
end;
$$;

-- Review an exact revision. Reviewers cannot review a revision they authored.
create or replace function public.content_review(
  p_revision_id uuid, p_decision public.review_outcome, p_notes text, p_next_review_due date
) returns public.review_decisions
language plpgsql security definer set search_path = '' as $$
declare
  rev public.content_revisions;
  item public.content_items;
  reviewer public.staff_members;
  result public.review_decisions;
begin
  if not private.has_permission('content.review') then
    raise exception 'permission denied: content.review' using errcode = '42501';
  end if;
  select * into rev from public.content_revisions where id = p_revision_id;
  if not found then raise exception 'revision not found' using errcode = 'P0002'; end if;
  select * into item from public.content_items where id = rev.content_id for update;
  if item.current_revision_id is distinct from rev.id then
    raise exception 'only the current revision can be reviewed' using errcode = 'HM409';
  end if;
  if item.status <> 'submitted' then
    raise exception 'revision must be submitted before review (current status: %)', item.status using errcode = 'HM422';
  end if;
  if rev.created_by = auth.uid() then
    raise exception 'reviewers cannot approve their own revision' using errcode = '42501';
  end if;
  if p_decision = 'approved' and (p_next_review_due is null or p_next_review_due <= current_date) then
    raise exception 'approval requires a future next-review date' using errcode = 'HM422';
  end if;
  select * into reviewer from public.staff_members where user_id = auth.uid();

  insert into public.review_decisions (content_id, revision_id, reviewer_id, reviewer_name, reviewer_qualification,
    decision, notes, next_review_due)
  values (item.id, rev.id, auth.uid(), reviewer.display_name, reviewer.review_qualification,
    p_decision, nullif(trim(coalesce(p_notes, '')), ''), p_next_review_due)
  returning * into result;

  update public.content_items set status = case when p_decision = 'approved' then 'reviewed'::public.content_status
    else 'draft'::public.content_status end
  where id = item.id;
  perform private.write_audit('content.reviewed', 'content_item', item.id::text, rev.id,
    jsonb_build_object('decision', p_decision));
  return result;
end;
$$;

-- Atomic publication of an exact, approved revision.
create or replace function public.content_publish(p_content_id uuid, p_revision_id uuid) returns public.published_content
language plpgsql security definer set search_path = '' as $$
declare
  item public.content_items;
  rev public.content_revisions;
  approval public.review_decisions;
  latest public.review_decisions;
  existing public.published_content;
  result public.published_content;
  srcs jsonb;
  corr jsonb;
begin
  if not private.has_permission('content.publish') then
    raise exception 'permission denied: content.publish' using errcode = '42501';
  end if;
  select * into item from public.content_items where id = p_content_id for update;
  if not found then raise exception 'content not found' using errcode = 'P0002'; end if;
  if item.current_revision_id is distinct from p_revision_id then
    raise exception 'edit conflict: the revision you reviewed is no longer current' using errcode = 'HM409';
  end if;
  if item.status <> 'reviewed' then
    raise exception 'only reviewed content can be published (current status: %)', item.status using errcode = 'HM422';
  end if;
  select * into rev from public.content_revisions where id = p_revision_id and content_id = item.id;
  select * into latest from public.review_decisions where revision_id = rev.id order by decided_at desc limit 1;
  if latest.id is null or latest.decision <> 'approved' then
    raise exception 'this exact revision has no current approval' using errcode = 'HM422';
  end if;
  approval := latest;

  select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'publisher', s.publisher, 'url', s.url,
           'accessed_on', s.accessed_on) order by s.position), '[]'::jsonb)
    into srcs from public.source_references s where s.revision_id = rev.id;

  select * into existing from public.published_content where content_id = item.id;
  corr := coalesce(existing.corrections, '[]'::jsonb);
  if rev.is_correction then
    corr := corr || jsonb_build_array(jsonb_build_object('date', current_date, 'note', rev.correction_note,
      'revision_number', rev.revision_number));
  end if;

  insert into public.published_content as pc (
    content_id, kind, slug, revision_id, title, summary, body_markdown, topic, author_name, sources,
    related_tool, related_slugs, youtube_id, chapters, transcript, sponsorship_disclosure,
    reviewer_name, reviewer_qualification, reviewed_at, corrections, first_published_at, published_at, next_review_due, is_demo
  ) values (
    item.id, item.kind, item.slug, rev.id, rev.title, rev.summary, rev.body_markdown, rev.topic, rev.author_name, srcs,
    rev.related_tool, rev.related_slugs, rev.youtube_id, rev.chapters, rev.transcript, rev.sponsorship_disclosure,
    approval.reviewer_name, approval.reviewer_qualification, approval.decided_at, corr,
    coalesce(existing.first_published_at, now()), now(), approval.next_review_due, item.is_demo
  )
  on conflict (content_id) do update set
    revision_id = excluded.revision_id, title = excluded.title, summary = excluded.summary,
    body_markdown = excluded.body_markdown, topic = excluded.topic, author_name = excluded.author_name,
    sources = excluded.sources, related_tool = excluded.related_tool, related_slugs = excluded.related_slugs,
    youtube_id = excluded.youtube_id, chapters = excluded.chapters, transcript = excluded.transcript,
    sponsorship_disclosure = excluded.sponsorship_disclosure, reviewer_name = excluded.reviewer_name,
    reviewer_qualification = excluded.reviewer_qualification, reviewed_at = excluded.reviewed_at,
    corrections = excluded.corrections, published_at = excluded.published_at, next_review_due = excluded.next_review_due
  returning * into result;

  update public.content_items set status = 'published', published_revision_id = rev.id,
    next_review_due = approval.next_review_due where id = item.id;
  perform private.write_audit('content.published', 'content_item', item.id::text, rev.id,
    jsonb_build_object('slug', item.slug, 'review_decision_id', approval.id));
  return result;
end;
$$;

create or replace function public.content_unpublish(p_content_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  item public.content_items;
begin
  if not private.has_permission('content.publish') then
    raise exception 'permission denied: content.publish' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'a reason is required to unpublish' using errcode = 'HM422';
  end if;
  select * into item from public.content_items where id = p_content_id for update;
  if not found then raise exception 'content not found' using errcode = 'P0002'; end if;
  delete from public.published_content where content_id = item.id;
  update public.content_items set status = 'archived', published_revision_id = null where id = item.id;
  perform private.write_audit('content.unpublished', 'content_item', item.id::text, item.current_revision_id,
    jsonb_build_object('reason', left(p_reason, 300)));
end;
$$;

-- published_content deletion is only possible through content_unpublish (security definer, owner role).
create or replace function private.guard_published_content() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Only the function owner (postgres) path is permitted; ordinary roles have no grants anyway.
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception 'published snapshots are written only by the publication functions' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger published_content_guard before insert or update or delete on public.published_content
  for each row execute function private.guard_published_content();

do $$
declare f text;
begin
  foreach f in array array[
    'public.content_create(public.content_kind, text, jsonb, jsonb)',
    'public.content_save_revision(uuid, uuid, jsonb, jsonb)',
    'public.content_submit(uuid, uuid)',
    'public.content_review(uuid, public.review_outcome, text, date)',
    'public.content_publish(uuid, uuid)',
    'public.content_unpublish(uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function private.insert_revision(uuid, public.content_kind, jsonb, jsonb) from public, anon, authenticated;

-- Public search (published snapshots only; security invoker => RLS applies).
create or replace function public.search_published_content(
  p_query text default null, p_topic text default null, p_kind public.content_kind default null, p_limit int default 50
) returns table (
  kind public.content_kind, slug text, title text, summary text, topic text, published_at timestamptz,
  youtube_id text, rank real
)
language sql stable security invoker set search_path = '' as $$
  select pc.kind, pc.slug, pc.title, pc.summary, pc.topic, pc.published_at, pc.youtube_id,
    case when nullif(trim(p_query), '') is null then 0
         else ts_rank(pc.search, websearch_to_tsquery('english', left(p_query, 200))) end as rank
  from public.published_content pc
  where (p_topic is null or pc.topic = p_topic)
    and (p_kind is null or pc.kind = p_kind)
    and (nullif(trim(p_query), '') is null or pc.search @@ websearch_to_tsquery('english', left(p_query, 200)))
  order by rank desc, pc.published_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
$$;
grant execute on function public.search_published_content(text, text, public.content_kind, int) to anon, authenticated, service_role;

-- System import of DRAFT content (starter guides). Never publishes, never reviews.
-- Executable only by service_role / database owner (used by scripts/import-starter-content.ts).
create or replace function public.system_import_draft(
  p_kind public.content_kind, p_slug text, p_fields jsonb, p_sources jsonb, p_is_demo boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item public.content_items;
  rev public.content_revisions;
begin
  select * into item from public.content_items where kind = p_kind and slug = p_slug;
  if found then
    return item.id; -- idempotent: never overwrite existing editorial work
  end if;
  insert into public.content_items (kind, slug, is_demo) values (p_kind, p_slug, p_is_demo) returning * into item;
  rev := private.insert_revision(item.id, p_kind, p_fields, p_sources);
  update public.content_items set current_revision_id = rev.id where id = item.id;
  perform private.write_audit('content.imported_draft', 'content_item', item.id::text, rev.id,
    jsonb_build_object('slug', p_slug, 'is_demo', p_is_demo));
  return item.id;
end;
$$;
revoke execute on function public.system_import_draft(public.content_kind, text, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.system_import_draft(public.content_kind, text, jsonb, jsonb, boolean) to service_role;

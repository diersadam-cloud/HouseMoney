-- Documents and warranties. Files live in the private Storage bucket `household-files` under
-- <household_id>/documents/<document_id>/<file>. The bucket has no policies for API roles:
-- the server checks the caller against this table (RLS) and moves bytes with the service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('household-files', 'household-files', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  category text not null default 'other' check (category in ('warranty', 'manual', 'receipt', 'insurance', 'medical', 'school', 'identity', 'other')),
  visibility text not null default 'household' check (visibility in ('household', 'adults')),
  item_name text check (char_length(item_name) <= 120),
  purchased_on date,
  expires_on date,
  remind_days_before int not null default 30 check (remind_days_before between 0 and 365),
  notes text check (char_length(notes) <= 2000),
  file_path text check (char_length(file_path) <= 400),
  file_name text check (char_length(file_name) <= 200),
  mime_type text check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes int check (size_bytes between 1 and 20971520),
  created_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_on is null or purchased_on is null or expires_on >= purchased_on)
);
create index documents_household_idx on public.documents (household_id, created_at desc);
create index documents_expiry_idx on public.documents (expires_on) where expires_on is not null;
create trigger documents_touch before update on public.documents for each row execute function app.touch_updated_at();
alter table public.documents enable row level security;

create or replace function app.can_see_document(hh uuid, vis text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_permission(hh, 'home', 'view') and (vis = 'household' or app.is_adult_role(app.role_in(hh)));
$$;

create policy documents_select on public.documents for select to authenticated using (app.can_see_document(household_id, visibility));
create policy documents_insert on public.documents for insert to authenticated
  with check (app.has_permission(household_id, 'home', 'create') and (visibility = 'household' or app.is_adult_role(app.role_in(household_id))));
create policy documents_update on public.documents for update to authenticated
  using (app.has_permission(household_id, 'home', 'edit') and app.can_see_document(household_id, visibility))
  with check (app.has_permission(household_id, 'home', 'edit') and (visibility = 'household' or app.is_adult_role(app.role_in(household_id))));
create policy documents_delete on public.documents for delete to authenticated
  using (app.has_permission(household_id, 'home', 'delete') and app.can_see_document(household_id, visibility));

grant select on public.documents to authenticated;
grant insert (household_id, title, category, visibility, item_name, purchased_on, expires_on, remind_days_before, notes, created_by_member) on public.documents to authenticated;
grant update (title, category, visibility, item_name, purchased_on, expires_on, remind_days_before, notes) on public.documents to authenticated;
grant delete on public.documents to authenticated;
grant all on public.documents to service_role;

-- Expiry reminders (warranties, insurance, passports…): adults who can edit house care, once per document per stage.
create or replace function public.run_document_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  with due as (
    select d.*, app.household_today(d.household_id) as today from public.documents d where d.expires_on is not null
  ), targets as (
    select d.id as doc_id, d.household_id, d.title, d.category, d.expires_on, d.today, m.id as member_id
    from due d
    join public.members m on m.household_id = d.household_id and m.is_active and m.kind = 'person' and m.user_id is not null
      and app.is_adult_role(m.role) and app.member_has_permission(m.id, 'home', 'edit')
    where d.expires_on - d.remind_days_before <= d.today and d.expires_on >= d.today - 1
  ), ins as (
    insert into public.notifications (household_id, member_id, category, priority, title, body, link, dedupe_key, expires_at)
    select household_id, member_id, 'documents', case when expires_on <= today then 'high' else 'normal' end,
      case when expires_on < today then 'Expired: ' || title when expires_on = today then 'Expires today: ' || title else 'Expiring soon: ' || title end,
      case when category = 'warranty' then 'Warranty ends ' else 'Expires ' end || to_char(expires_on, 'Dy, Mon FMDD, YYYY') || '.', '/house/documents',
      'document:' || doc_id || ':' || expires_on || ':' || member_id || case when expires_on <= today then ':expired' else '' end,
      now() + interval '14 days'
    from targets
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end;
$$;
revoke execute on function public.run_document_reminders() from public, anon, authenticated;
grant execute on function public.run_document_reminders() to service_role;
insert into public.job_schedules (household_id, kind, interval_seconds) values (null, 'documents.reminders', 21600) on conflict do nothing;

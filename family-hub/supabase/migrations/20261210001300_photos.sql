-- Family photos for the photo frame. Files are in the private `household-files` bucket under
-- <household_id>/photos/<random>.<ext>, uploaded and served only by the server (metadata stripped).
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  file_path text not null check (char_length(file_path) <= 400),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes int not null check (size_bytes between 1 and 20971520),
  caption text check (char_length(caption) <= 200),
  on_frame boolean not null default true,
  uploaded_by_member uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);
create index photos_household_idx on public.photos (household_id, created_at desc);
alter table public.photos enable row level security;

create policy photos_select on public.photos for select to authenticated using (app.has_permission(household_id, 'photos', 'view'));
-- Rows are inserted by the server after the upload (service role), so there is no insert policy.
-- Caption/frame changes: whoever uploaded it, or anyone allowed to delete photos.
create policy photos_update on public.photos for update to authenticated
  using (app.has_permission(household_id, 'photos', 'delete') or (app.has_permission(household_id, 'photos', 'create') and uploaded_by_member = app.acting_member_id(household_id)))
  with check (app.has_permission(household_id, 'photos', 'view'));
create policy photos_delete on public.photos for delete to authenticated
  using (app.has_permission(household_id, 'photos', 'delete') or (app.has_permission(household_id, 'photos', 'create') and uploaded_by_member = app.acting_member_id(household_id)));

grant select on public.photos to authenticated;
grant update (caption, on_frame) on public.photos to authenticated;
grant delete on public.photos to authenticated;
grant all on public.photos to service_role;
alter publication supabase_realtime add table public.photos;

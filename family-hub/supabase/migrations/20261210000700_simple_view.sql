-- Simpler kids' view: null = automatic (on for children), true/false = set by a grown-up.
alter table public.members add column simple_view boolean;
grant insert (simple_view), update (simple_view) on public.members to authenticated;

-- Chore streaks: consecutive days on which a person finished every chore assigned to them.
-- Days with nothing assigned don't break a streak (they count if the person did a chore or
-- finished a routine). Today only adds to a streak; it can't break one until it's over.
create or replace function public.chore_streaks(p_household_id uuid)
returns table (member_id uuid, current_streak int, best_streak int)
language plpgsql stable security definer set search_path = '' as $$
declare
  today date;
  p record;
  d date;
  due int;
  done int;
  active boolean;
  run int;
  cur int;
  best int;
  broken boolean;
begin
  if not app.has_permission(p_household_id, 'chores', 'view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  today := app.household_today(p_household_id);
  for p in select m.id from public.members m where m.household_id = p_household_id and m.kind = 'person' and m.is_active and m.role <> 'display' loop
    run := 0; cur := 0; best := 0; broken := false;
    -- Walk forward over 90 days for the best run, tracking the run that reaches today.
    for d in select g::date from generate_series(today - 89, today, interval '1 day') g loop
      select count(*) into due from public.chores c
        where c.household_id = p_household_id and c.assignee_member_id = p.id and c.active and c.created_at::date <= d
          and app.chore_due_on(c.frequency, c.weekdays, c.start_date, d);
      select count(*) into done from public.chore_completions x join public.chores c on c.id = x.chore_id
        where x.household_id = p_household_id and x.occurrence_date = d and x.status <> 'rejected' and c.assignee_member_id = p.id;
      active := exists (select 1 from public.chore_completions x where x.household_id = p_household_id and x.member_id = p.id and x.occurrence_date = d and x.status <> 'rejected')
             or exists (select 1 from public.routine_completions r where r.household_id = p_household_id and r.member_id = p.id and r.date = d);
      if (due > 0 and done >= due) or (due = 0 and active) then
        run := run + 1;
      elsif due > 0 and d < today then
        run := 0;
      end if;
      best := greatest(best, run);
    end loop;
    member_id := p.id; current_streak := run; best_streak := best;
    return next;
  end loop;
end;
$$;
revoke execute on function public.chore_streaks(uuid) from public, anon;
grant execute on function public.chore_streaks(uuid) to authenticated;

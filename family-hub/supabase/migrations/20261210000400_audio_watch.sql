-- Persistent audio-output problems: the device reports when it isn't playing through the
-- administrator's preferred speaker; the worker alerts administrators after 15 minutes.
alter table public.devices add column audio_mismatch_since timestamptz;

create or replace function public.device_report_audio(p_mismatch boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.devices set audio_mismatch_since = case when p_mismatch then coalesce(audio_mismatch_since, now()) end
  where auth_user_id = auth.uid() and revoked_at is null;
end;
$$;
revoke execute on function public.device_report_audio(boolean) from public, anon;
grant execute on function public.device_report_audio(boolean) to authenticated;

-- Service role: one alert per device per day to every administrator who manages devices.
create or replace function public.run_audio_watch() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  with bad as (
    select d.* from public.devices d
    where d.revoked_at is null and d.audio_mismatch_since < now() - interval '15 minutes' and d.last_seen_at > now() - interval '5 minutes'
  ), ins as (
    insert into public.notifications (household_id, member_id, category, priority, title, body, link, dedupe_key, expires_at)
    select b.household_id, m.id, 'devices', 'high', b.name || ': speaker not connected',
      'It has been playing through ' || coalesce(b.audio_output, 'another output') || ' since ' || to_char(b.audio_mismatch_since at time zone 'UTC', 'HH24:MI') || ' UTC. Check the Bluetooth speaker is on and in range.',
      '/settings/devices', 'audio:' || b.id || ':' || current_date || ':' || m.id, now() + interval '1 day'
    from bad b join public.members m on m.household_id = b.household_id and m.is_active and m.user_id is not null and app.member_has_permission(m.id, 'devices', 'manage')
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end;
$$;
revoke execute on function public.run_audio_watch() from public, anon, authenticated;
grant execute on function public.run_audio_watch() to service_role;
insert into public.job_schedules (household_id, kind, interval_seconds) values (null, 'devices.audio_watch', 600) on conflict do nothing;

-- Offline-only deployment: remove features that need the internet (Google Calendar, ICS feed
-- subscriptions, Web Push, Alexa, Open-Meteo weather). Household content is preserved:
-- calendars that were synced become ordinary local calendars, with all their events.

-- 1. Synced calendars → local calendars (detach BEFORE deleting integrations: the FK cascades).
update public.calendars
   set source = 'local', integration_id = null, external_id = null, read_only = false
 where source in ('google', 'ics', 'microsoft', 'caldav');
update public.calendar_events set sync_state = 'local' where sync_state in ('pending_push', 'push_failed');

-- 2. Internet integrations and their encrypted credentials (integration_secrets cascades).
delete from public.integrations where provider <> 'home_assistant';
alter table public.integrations drop constraint if exists integrations_provider_check;
alter table public.integrations add constraint integrations_provider_check check (provider in ('home_assistant'));
drop table if exists public.oauth_states;

-- 3. Google push-back trigger.
drop trigger if exists calendar_events_push on public.calendar_events;
drop function if exists app.calendar_event_enqueue_push();

-- 4. Web Push (needs vendor push services). In-app notifications stay.
drop trigger if exists notifications_push on public.notifications;
drop function if exists app.enqueue_push();
drop function if exists public.save_push_subscription(uuid, text, text, text, text);
drop table if exists public.push_subscriptions;

-- 5. Alexa (Amazon cloud). Functions first, then tables.
drop function if exists public.revoke_alexa_link(uuid);
drop function if exists public.alexa_list_items(uuid, text);
drop function if exists public.alexa_add_list_item(uuid, text, text);
drop function if exists public.alexa_chores(uuid);
drop function if exists public.alexa_complete_chore(uuid, text);
drop function if exists public.alexa_meals(uuid, date);
drop function if exists public.alexa_announce(uuid, text, text);
drop function if exists app.alexa_member(uuid);
drop table if exists public.alexa_tokens;
drop table if exists public.alexa_auth_codes;
drop table if exists public.alexa_links;

-- 6. Jobs that called the internet. The weather job is kept: it now reads Home Assistant on the LAN.
delete from public.job_schedules where kind in ('calendar.sync_all');
delete from public.jobs where kind in ('calendar.sync', 'calendar.sync_all', 'calendar.push_event', 'push.deliver') and status in ('queued', 'running', 'failed');

-- 7. Weather cache: Home Assistant readings have no coordinates; old Open-Meteo payloads don't fit the new shape.
alter table public.weather_cache alter column latitude drop not null, alter column longitude drop not null;
delete from public.weather_cache;

-- The AI assistant was removed from the app; its chat tables are intentionally left in place
-- (people's data, still in the owner export). Drop them manually if the household wants.

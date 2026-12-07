-- The worker (service role) expires stale calls and applies the 30-day retention for
-- intercom data. New tables are not auto-exposed, so grant exactly what it needs.
grant select, update, delete on public.intercom_calls to service_role;
grant select, delete on public.intercom_messages, public.intercom_replies to service_role;

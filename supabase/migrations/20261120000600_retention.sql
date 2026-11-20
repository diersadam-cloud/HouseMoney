-- House Money — retention sweep (run by the authenticated worker every minute;
-- each run deletes in bounded batches). Matches DATA_PRIVACY.md.

insert into public.site_settings (key, value, is_public) values
  ('attribution.campaign_ids', '[]'::jsonb, true),
  ('retention.inquiry_months', '24'::jsonb, false)
on conflict (key) do nothing;

create or replace function public.system_retention_sweep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n_pending int := 0;
  n_outbox int := 0;
  n_tokens int := 0;
  n_inquiries int := 0;
  n_rate int := 0;
  inquiry_months int;
begin
  select coalesce((value #>> '{}')::int, 24) into inquiry_months from public.site_settings where key = 'retention.inquiry_months';
  inquiry_months := greatest(coalesce(inquiry_months, 24), 1);

  -- Unconfirmed sign-ups older than 30 days that were never active.
  with doomed as (
    select id from public.newsletter_subscribers
    where status = 'pending' and confirmed_at is null and requested_at < now() - interval '30 days'
    limit 500
  ), del_events as (
    delete from public.consent_events where subscriber_id in (select id from doomed)
  )
  delete from public.newsletter_subscribers where id in (select id from doomed);
  get diagnostics n_pending = row_count;

  -- Finished outbox rows (payloads were already scrubbed) after 90 days.
  delete from public.email_outbox where id in (
    select id from public.email_outbox where status in ('sent', 'cancelled', 'failed') and updated_at < now() - interval '90 days' limit 1000);
  get diagnostics n_outbox = row_count;

  -- Tokens 30 days past expiry (and not referenced by a remaining outbox row).
  delete from public.subscription_tokens t where t.id in (
    select id from public.subscription_tokens where expires_at < now() - interval '30 days' limit 1000)
    and not exists (select 1 from public.email_outbox o where o.token_id = t.id);
  get diagnostics n_tokens = row_count;

  -- Advertiser inquiries past the configured retention (not while being worked).
  delete from public.advertiser_inquiries where id in (
    select id from public.advertiser_inquiries
    where created_at < now() - make_interval(months => inquiry_months) and status <> 'in_progress' limit 500);
  get diagnostics n_inquiries = row_count;

  delete from public.rate_limit_hits where window_start < now() - interval '2 days';
  get diagnostics n_rate = row_count;

  if n_pending + n_outbox + n_tokens + n_inquiries > 0 then
    perform private.write_audit('retention.sweep', 'system', null, null, jsonb_build_object(
      'pending_subscribers', n_pending, 'outbox', n_outbox, 'tokens', n_tokens, 'inquiries', n_inquiries));
  end if;
  return jsonb_build_object('pending_subscribers', n_pending, 'outbox', n_outbox, 'tokens', n_tokens,
    'inquiries', n_inquiries, 'rate_limits', n_rate);
end;
$$;
revoke execute on function public.system_retention_sweep() from public, anon, authenticated;
grant execute on function public.system_retention_sweep() to service_role;

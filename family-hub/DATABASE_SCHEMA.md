# Database schema

Source of truth: `supabase/migrations/*.sql`. Generated types: `src/lib/supabase/database.types.ts` (`pnpm db:types`). Helper functions live in the non-exposed schema `app`.

## Tables
| Table | Purpose | Access (summary) |
|---|---|---|
| households | Name, timezone, units, location (lat/lon, address), `settings` jsonb (appearance, calendar, quiet hours), onboarding state | members read; `settings:manage` updates allowed columns |
| members | People and pets (`kind`), `role` (enum), color, emoji, birthday, allergies, optional `user_id` login. One owner per household | members read; edits guarded by triggers (role changes need manage, no self-escalation) |
| member_pins | Hashed PINs, failure counter, lockout | **no API access**; via `set_member_pin`, `start_profile_session` |
| household_invitations | Hashed token, role, expiry, accepted/revoked | `members:manage` read; RPCs create/accept/revoke |
| role_permissions / member_permissions | Overrides of the built-in permission defaults | read by members; write `settings:manage` |
| dashboard_layouts / dashboard_widgets | Layouts (one default), widgets (type, position, spans, settings) | read all; write `dashboard:manage` |
| devices | Paired displays: own `auth_user_id`, layout, kiosk `settings`, `max_profile_role`, heartbeat, `revoked_at`; room; reported telemetry (platform, OS, model, battery, volume, mute, brightness, audio output/devices, capabilities, last sync) via `device_report`; per-device `policy` overrides | `devices:view` or the device itself; update `devices:manage` |
| device_policies | Household default device policy (volume, screen, kiosk, announcements) | read by managers and the household's devices; write `devices:manage` |
| device_commands | Commands to one device (kind, payload), status pending → delivered → done/failed/unsupported, result, expiry (10 min) | device sees its own; managers see all; created via `send_device_command`, acknowledged via `ack_device_command` |
| device_sync_log | Offline action ids processed per device (once), with result | device and managers read; via `claim_sync_action` / `finish_sync_action` |
| alexa_links | A person's linked Alexa account (household, member, last used, revoked) | own links or `integrations:manage`; revoke via `revoke_alexa_link` |
| alexa_auth_codes / alexa_tokens | Hashed single-use codes and access/refresh tokens | **no API access** |
| device_pairings | Hashed 8-char codes, 15-min expiry, single use | `devices:manage` read; RPCs |
| profile_sessions | PIN-verified acting-member sessions on displays (hashed token, TTL) | **no API access** |
| audit_logs | Security-relevant actions with actor member/device | `audit:view` |
| calendars | Local or synced (`source`, `integration_id`, `external_id`, `read_only`, `sync_token`), `visibility` household/adults/private, `owner_member_id`, `show_on_dashboard` | `app.calendar_visible` |
| calendar_events | Instants + timezone, all-day dates, `rrule`, `recurrence_end`, visibility, travel buffers, external ids/etag, `sync_state`, `version`, `deleted_at` tombstone | `app.can_view_event` / `can_write_calendar` |
| event_members / event_exceptions / event_reminders | Attendees; per-occurrence overrides & cancellations (keyed by `original_start`); reminder offsets | follow the parent event |
| calendar_sync_runs | Per-run pull/push stats and errors | integrations view |
| integrations | Provider, owner member, status (`connected`/`degraded`/`error`/`auth_expired`/…), account label, last success/error | read by `integrations:view`; writes via server (service role) |
| integration_secrets | AES-GCM encrypted tokens / feed URLs | **no API access** |
| oauth_states | Hashed single-use OAuth state + encrypted PKCE verifier (10 min) | **no API access** |
| integration_health | Result of every real check: status, detail, corrective action, latency | read by integrations view |
| weather_cache | Last forecast per household | members read |
| jobs / job_schedules | Durable queue and recurring schedules | `settings:manage` reads household jobs; RPCs service-role only |
| intercom_messages | Announcements: body (≤500), priority, speak, `target_all` / `target_device_ids` / `target_member_ids`, sender member/device | select only, via `app.intercom_can_see` (sender, targets, or `intercom:manage`); writes via RPC |
| intercom_replies | Quick replies to a message | visible with the message; writes via RPC |
| intercom_calls | Call state and WebRTC signalling (offer/answer SDP), caller, callee display, mode `call`/`dropin`, status | participants only (`caller_user_id` or the callee display's login) or `intercom:manage`; writes via RPC |
| lists | To-do or grocery list: name, kind, visibility household/adults/private, owner, archived | `app.list_visible`; create needs `lists:create` and a person; rename/archive/delete by the owner or `lists:delete` (`app.can_manage_list`) |
| list_items | Title, quantity, aisle (`category`), notes, assignee, due date, `done_at` + `done_by_member` (set by trigger), `source` | follow the list; add/tick/remove need `lists:edit` |
| chores | Title, emoji, points, assignee (null = anyone), `frequency` once/daily/weekly/monthly, `weekdays`, `start_date`, `requires_approval`, `active` | read `chores:view`; insert/update `chores:create`; delete `chores:delete` |
| chore_completions | Who did which chore on which local date, status pending/approved/rejected, points snapshot, marked by member/device, reviewer. One live row per chore per day | read `chores:view`; writes only through RPCs |
| rewards | Title, emoji, cost, active | read `chores:view`; write `chores:manage` |
| point_adjustments | Bonus/penalty/conversion points (±) with reason | read `chores:view`; writes only through RPCs |
| allowance_settings | Per household: money_per_point, minutes_per_point (null = off) | read `chores:view`; write `chores:manage` |
| allowance_ledger | Money (currency units) and screen time (minutes) credits/debits, points converted, note | read `chores:view`; writes only through RPCs |
| smart_entities | Home Assistant entities chosen for the panel: entity id, domain, name, room, adults_only, position, last state and safe attributes | read `smarthome:view` (+ adult role when adults_only); write `integrations:manage`; state written by the server |
| documents | Title, kind, visibility (household/adults), item, bought/ends dates, reminder lead time, notes; file path/name/type/size written only by the server | read `home:view` (+ adult role when adults-only); write `home:create/edit/delete`; `run_document_reminders()` (service role) |
| photos | Stored photo (private bucket key, type, size), caption, on_frame, uploader | read `photos:view`; rows inserted only by the server; caption/on_frame by the uploader or `photos:delete`; delete likewise |
| assistant_conversations / assistant_messages | Per-person chats; messages hold the exact API content (append-only), `pending` holds proposed actions awaiting a yes/no | read own only; written by the server |
| assistant_usage | Per-household daily request count and token totals | read `settings:manage`; `assistant_take_request` / `assistant_add_tokens` (service role) |
| app_errors | Server, browser/tablet and worker errors, de-duplicated by fingerprint (count, first/last seen) | read: owners/admins (`app.is_server_admin()`); written by the server (`record_app_error`) |
| system_heartbeats | Last run of the worker and the backup job | read: owners/admins |
| system_backups | Each backup: status, kind, file, size, SHA-256, verified, error | read: owners/admins; written by the backup container |
| device_remote_admin | Fully Kiosk Remote Admin per display: base URL, auth kind, encrypted credential, last status/info | read `devices:manage` (without the credential column); written by the server |
| reward_redemptions | Requested/approved/rejected, cost snapshot | read `chores:view`; writes only through RPCs |
| recipes / recipe_ingredients | Recipe title, notes, servings, link (http/https only); ingredients with amount, aisle and order (household set from the recipe) | read `meals:view`; create `meals:create`; edit `meals:edit`; delete `meals:delete` |
| meal_plan_entries | Date, slot, recipe or free-text title, notes | read `meals:view`; add `meals:create`; change `meals:edit`; remove `meals:delete` or your own with `meals:edit` |
| routines / routine_steps | Per-person checklists (time of day, weekdays, bonus) and their ordered steps | read `chores:view`; write `chores:create`; delete `chores:delete` |
| routine_step_checks / routine_completions | Today's ticked steps; one completion (bonus snapshot) per routine per day | read `chores:view`; writes only via `check_routine_step` |
| push_subscriptions | A person's browser push endpoint and keys, per-device categories, success/failure tracking | own rows only (`user_id = auth.uid()`); endpoint and keys are never readable through the API; writes via `save_push_subscription` |
| maintenance_tasks / maintenance_logs | House jobs (interval, next due, reminder lead time, assignee) and their done history with cost | read `home:view`; create/edit/delete with `home:*`; done via `complete_maintenance` |
| announcements | Spoken announcement: text, priority, targets (all / devices / rooms), schedule, expiry, voice/speed/chime/volume, source (manual, schedule, rule kinds), unique `source_key` | read with `intercom:view` (or by a target device); created via `send_spoken_announcement` |
| announcement_deliveries | One per target device: queued → delivered → playing → played / skipped_quiet / failed / expired, with detail | target device and `intercom:view`; status via `ack_announcement` |
| announcement_rules | Automatic announcements (bedtime, meal, chore, maintenance, event, custom), time or minutes before, weekdays, targets, priority | read `intercom:view`; write `intercom:manage` |
| pantry_items | What's at home: name (unique per household, case-insensitive), amount, aisle, place, running low | read `meals:view`; write `meals:edit`; stocked by a trigger when grocery items are ticked; `add_to_grocery_list` RPC |
| house_info | Emergency contacts, Wi-Fi, bedtimes per child, notes | read/write `home:edit` (adults) |
| guest_passes | Babysitter/guest links: label, hashed token, chosen sections, expiry (≤7 days), revoked, use count | managers read (no token); created/revoked via RPC; viewed via `guest_pass_view` (service role, by token hash) |
| notifications / notification_deliveries | In-app notifications (`member_id` null = household; `sensitive` hides from non-adults and profile-less displays; `dedupe_key`) | `app.can_see_notification` |

## Key RPCs (public schema)
Households/onboarding: `create_household`, `complete_onboarding`, `my_context`, `my_permissions`, `transfer_ownership`.
Members/PINs: `set_member_pin`, `members_with_pin`.
Invitations: `create_invitation`, `invitation_preview`, `accept_invitation`, `revoke_invitation`.
Devices: `create_device_pairing`, `pairing_code_valid`*, `claim_device_pairing`*, `revoke_device`, `device_heartbeat`.
Profile sessions: `start_profile_session`, `touch_profile_session`, `end_profile_session`.
Calendar: `busy_blocks` (free/busy only, no details), `set_event_members`.
Jobs: `enqueue_due_schedules`*, `claim_jobs`*, `complete_job`*, `fail_job`*, `requeue_dead_job`.
(* service role only)

Intercom RPCs: `send_intercom_message`, `reply_intercom_message`, `start_intercom_call` (no self-calls or busy rooms; drop in needs `allow_dropin` + an adult acting member; audited), `answer_intercom_call` (callee display only), `end_intercom_call`, `intercom_rooms` (names, online state and drop-in flag of displays with the intercom on, for anyone with `intercom:view`). `devices` gained `intercom_enabled` (default true) and `allow_dropin` (default false).

Chores RPCs: `complete_chore(chore, date?, member?)` (permission, due-date and window checks; display and on-behalf rules; status from the approval rule), `undo_chore_completion`, `review_chore_completion`, `request_reward` (balance check under a per-person advisory lock; managers' gifts are approved at once), `review_reward_redemption`, `chore_points(household)` (earned, spent incl. held, balance). `app.chore_due_on` mirrors `src/lib/chores/schedule.ts`.

Meals RPC: `add_meal_plan_to_list(household, from, to, list)` needs `meals:view`, `lists:edit` and a visible, unarchived list in the household; up to 31 days; returns the number of items added (`source = meals:<from>..<to>`).

`check_routine_step(step, checked)` ticks/unticks today (the routine's person, a manager or a profile-less display), awards or removes the bonus under an advisory lock. `chore_points` now includes routine bonuses.

Allowance RPCs (all need `chores:manage` and an acting member): `adjust_points(member, points, reason)`, `convert_points(member, points, kind)` (rate from `allowance_settings`, balance check under the per-person advisory lock, writes a negative `conversion` adjustment plus a ledger credit, returns the amount), `record_allowance(member, kind, amount, note)`. `chore_points` counts positive adjustments as earned and negative ones as spent.

`save_push_subscription` (moves an endpoint to whoever signs in on that browser), `send_test_notification` (rate-limited). `app.member_has_permission(member, module, action)` resolves another member's permission the same way as `app.has_permission`.

`chore_streaks(household)`: current and best streak per person over the last 90 days (chores count from the day they were created).

`complete_maintenance(task, done_on?, notes?, cost_cents?)` logs and advances the next due date. `run_maintenance_reminders()` (service role) creates due/overdue notifications, deduped per task, due date and person.

Announcement RPCs: `send_spoken_announcement` (targets, schedule up to 60 days, dedupe key; dispatches now or queues `announcement.dispatch`), `cancel_announcement` (sender or manager, before it plays), `ack_announcement` (forward-only), `dispatch_announcement` (service role). `intercom_rooms` now also returns each display's room.

`device_report_audio(mismatch)` (device) and `run_audio_watch()` (service role) track and alert on preferred-speaker problems (`devices.audio_mismatch_since`).

Alexa functions (service role only, each checks the linked member's permissions): `alexa_list_items`, `alexa_add_list_item`, `alexa_chores`, `alexa_complete_chore`, `alexa_meals`, `alexa_announce`.

## Important triggers
- `notifications_push`: every new notification enqueues `push.deliver`. `chore_completions_notify` / `reward_redemptions_notify`: pending approvals notify adults with `chores:manage`.
- `guard_member_changes`, `guard_self_update`: no privilege escalation; one owner.
- `calendar_event_guard`: household consistency; bumps `version` on user edits; resets `sync_state`; prevents moving synced events between calendars.
- `calendar_event_enqueue_push`: user edits on writable Google calendars enqueue `calendar.push_event` (idempotent per version).
- `child_row_household_guard`: attendees/exceptions/reminders must belong to the event's household.
- `block_device_member_login`: display accounts can never become member logins.
- Audit triggers on members, roles, permissions, devices.

## Realtime publication
calendar_events, calendars, event_members, event_exceptions, members, dashboard_layouts, dashboard_widgets, devices, notifications, households, weather_cache, intercom_messages, intercom_replies, intercom_calls, lists, list_items, chores, chore_completions, rewards, reward_redemptions, recipes, meal_plan_entries. RLS applies to Realtime too. Call visibility uses `auth.uid()` directly because Realtime carries only the JWT, not the profile header.

## Offline-only changes (migrations 20261211…)
- `20261211000100_offline_only`: synced calendars became local calendars (events kept); Google/ICS integrations, `oauth_states`, Web Push (`push_subscriptions`, trigger), Alexa tables and functions removed; `integrations.provider` limited to `home_assistant`; `weather_cache` coordinates optional (Home Assistant readings). The assistant chat tables are left untouched (data kept, feature removed).
- `20261211000200_tablets_fully`: `devices.clock_skew_ms`, `ip_address`, `browser`, `screen_on` (reported by `device_report`); commands `sleep`, `restart_app`, `reboot`; `device_remote_admin`; job `devices.fully_poll` (5 min).
- `20261211000300_system_monitoring`: `app_errors`, `system_heartbeats`, `system_backups`, `system_storage_stats()`, job `system.prune`.

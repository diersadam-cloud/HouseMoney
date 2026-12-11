# Architecture

```
 Phones, laptops, wall tablets (Fully Kiosk / Family Hub app / PWA) — household Wi-Fi only, no internet
        │  HTTPS with the household CA (familyhub.home.arpa) · local DNS (dnsmasq) · local time (chrony)
        ▼
 Caddy gateway ──► Next.js 16 app  ── server components + server actions (zod-validated)
   │                 src/proxy.ts: CSP nonce, security headers, session refresh
   │                 │  supabase-js as the CALLER (anon key + user JWT [+ x-fh-profile]) via http://gateway:8000
   │                 ▼
   └──────────► Supabase (self-hosted): Postgres (RLS = authorization) · Auth · PostgREST · Realtime (WebSocket) · Storage
                     ▲
                     │  service role (explicit household checks)
 Worker (scripts/run-worker.ts) — jobs ← job_schedules (persistent cron) → Home Assistant and tablets' Fully Remote Admin on the LAN
 Backup container — nightly age-encrypted dump + files → USB drive
```
Deployment: `deploy/offline` (Docker Compose), OFFLINE_INSTALL.md. No component contacts the internet (OFFLINE_AUDIT.md).

## Principles
- **One authorization boundary.** Every request a person makes runs as that person in Postgres. Row Level Security plus column-level grants decide what they can read and write. The UI hides controls using the same permission set (`my_permissions`), but hiding is a convenience, not the security mechanism.
- **Every principal is an auth user.** People sign in with email and password. A paired display gets its own auth user (random credentials, `app_metadata.kind = "device"`), so revoking it means deleting that user.
- **Acting member.** On a shared display, a PIN-verified *profile session* token sits in an httpOnly cookie (`fh_profile`). The token is forwarded as the `x-fh-profile` header. SQL (`app.acting_member`) resolves it from `request.headers`, capped by the display's `max_profile_role`.
- **Permissions** resolve in this order: built-in defaults (`app.default_permission`), then household role overrides (`role_permissions`), then member overrides (`member_permissions`). The owner always has everything. Permissions are expressed as module × action.
- **Time.** Events store instants (`starts_at/ends_at`) plus an IANA `timezone`. All-day events use plain dates with an exclusive end. Recurrence is expanded in TypeScript on wall-clock time in the event's zone (DST-safe). Exceptions are keyed by original start.
- **Durable background work.** All scheduled work (reminders, weather from Home Assistant, tablet checks, health, cleanup) lives in Postgres (`job_schedules` creates `jobs`). Workers claim jobs with leases (`FOR UPDATE SKIP LOCKED`), retry with exponential backoff, and dead-letter after `max_attempts`. Idempotency keys stop duplicates. Nothing depends on a process staying alive.
- **Honest integrations.** A status shows "connected" only after a real request succeeds. Every check writes an `integration_health` row with the detail and a corrective action.

## Request flow (example: edit an event)
1. A client component calls the `saveEventAction` server action.
2. The action validates with zod (`eventInputSchema`) and calls `updateEvent(supabase-as-user, …)` with the version the person edited.
3. Postgres checks RLS (`can_view_event`, `can_write_calendar`). The guard trigger bumps `version` and sets `sync_state`.
4. Realtime broadcasts the change. Other screens' `LiveRefresh` triggers a debounced `router.refresh()`, and the data is re-read server-side under RLS.

## Calendar import
`.ics` files are parsed (`src/lib/integrations/ics.ts`) into `ExternalEvent`s and written by `applyExternalEvents`, which upserts by UID, maps overrides to exceptions and keeps cancelled instances out. Live sync with online calendars was removed (offline network).

## Front end
- Server components fetch data. Client components handle interaction (calendar views, dialogs, dashboard editor with dnd-kit, kiosk shell).
- The design system is CSS variables (`globals.css`) mapped into Tailwind via `@theme inline`. Household appearance (accent, background, font scale, dark/scheduled mode) is applied server-side on `<html>`.
- PWA: `manifest.ts` plus `public/sw.js`. The service worker caches only immutable build assets and the offline page, never household pages.

## Directory map
See CLAUDE.md → Map.

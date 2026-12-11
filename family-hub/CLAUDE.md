# CLAUDE.md — working on Family Hub

Family Hub lives in `family-hub/` inside the HouseMoney repository. The repository root holds a separate, unrelated app (House Money); do not modify it. Develop on the branch named in the session instructions.

## Resume here
1. Read `FEATURE_CHECKLIST.md` (statuses + blockers) and the "Next steps" in `DEVELOPMENT_PLAN.md`.
2. Start the stack: `pnpm db:start` (Docker), copy keys into `.env.local` (see `.env.example`), then `pnpm dev`.
3. Before committing: `pnpm lint && pnpm typecheck && pnpm test:unit && pnpm test:db && pnpm test:e2e`.

## Rules that matter here
- **Offline only.** Family Hub runs on an isolated home network. Never add code that contacts the internet (CDNs, fonts, APIs, telemetry, STUN). New network calls may go only to the server itself or LAN devices an admin configures. Update OFFLINE_AUDIT.md if anything changes. Deployment: `deploy/offline` + OFFLINE_INSTALL.md; acceptance tests: `tests/offline/run.sh`.
- **RLS is the authorization boundary.** Every user-facing query uses `createUserClient()` (runs as the caller). `createAdminClient()` (service role) is only for the worker, device pairing, OAuth/integration secret handling, and sync writes, always with an explicit household check.
- New tables: enable RLS, add policies, grant only the needed columns, and add a test in `tests/db/permissions.test.ts`. `auto_expose_new_tables = false`.
- `app.default_permission()` (SQL) and `src/lib/permissions/defaults.ts` must agree; a DB test enforces this.
- Never fabricate data or integration success. Health rows come only from real checks. Fixtures are labelled `[DEV FIXTURE]` / `test-` and only run against local Supabase.
- Secrets: Home Assistant and Fully Remote Admin credentials are encrypted (`src/lib/security/crypto.ts`, AES-256-GCM, AAD = `integration:<id>`). `integration_secrets`, `device_remote_admin.ciphertext`, `member_pins` and `profile_sessions` have no API grants.
- Reminders and syncs must be driven by `job_schedules`/`jobs` in Postgres, never by in-memory timers or chat sessions.
- Don't deploy publicly, buy anything, or add paid services without the owner's explicit approval.
- No model identifiers in code, commits or docs.

## Map
- `supabase/migrations/` — schema, RLS, RPCs (helpers in schema `app`, not exposed).
- `src/lib/calendar/` — recurrence (RRULE subset, DST-safe), occurrences, conflicts, queries, mutations.
- `src/lib/integrations/` — ICS parser and `apply.ts` (used by `.ics` file import).
- `src/lib/jobs/` — `runner.ts` (tick), `handlers.ts` (job kinds), `reminders.ts` (pure planner).
- `src/modules/*/actions.ts` — server actions (validate with zod, then call the DB as the user).
- `src/app/display` + `src/components/kiosk` — wall display; `src/app/(auth)/pair` — pairing.
- `src/components/intercom` + `src/lib/intercom` — intercom provider (receiver), call hook (WebRTC), panel; `src/app/(app)/intercom`.
- `src/lib/chores` (schedule mirror of `app.chore_due_on`, board loader) + `src/modules/chores` + `src/components/chores`.
- `src/lib/meals` (week maths, allergy matching) + `src/modules/meals` + `src/components/meals`.
- `src/modules/house` + `src/components/house` — house care (maintenance) and documents (`document-actions.ts`, `src/lib/documents/files.ts`; files in the private `household-files` bucket, served by `/api/documents/[id]`).
- `src/modules/lists` + `src/components/lists`; `src/lib/nav.ts` decides which menu items a person sees.
- `src/lib/devices` (policy merge/schedules, native bridge, speaker) + `src/components/kiosk/device-agent.tsx` (runs on displays) + `src/components/settings/device-control.tsx` (admin).
- `android/` — Capacitor project; native code in `android/app/src/main/java/app/familyhub/display/` (plugin, kiosk, volume guard, boot receiver). Build with `ANDROID_HOME=/opt/android-sdk pnpm android:build`; JVM tests `pnpm android:test`. `capacitor-shell/` is the offline placeholder page.
- `src/lib/smarthome` (HA client, allowed ops, panel loader, encrypted connection) + `src/modules/smarthome` + `src/components/smarthome`; tests use `tests/fixtures/fake-home-assistant.ts` (a test double, not HA).
- Photos: `src/modules/photos`, `src/components/photos`, `src/components/kiosk/photo-frame.tsx`; uploads are metadata-stripped by `src/lib/documents/strip-metadata.ts`.
- Voice: `src/lib/voice/intents.ts` (pure parser) + `src/modules/voice/actions.ts` (executor) + `src/components/voice/voice-panel.tsx` (panel, device-local timers).
- `src/lib/devices/fully.ts` (Fully JS interface), `fully-remote.ts` + `fully-connection.ts` (Remote Admin REST), `clock.ts` (server-time correction).
- `src/lib/system` (health checks incl. DNS/SNTP, error log, dashboard loader) + `src/app/(app)/settings/system`.
- `src/lib/supabase/config.ts`: runtime API config (`SUPABASE_PUBLIC_URL`/`SUPABASE_INTERNAL_URL`/`SUPABASE_ANON_KEY`; dev falls back to `NEXT_PUBLIC_*`).
- `deploy/offline/` — Compose stack, Caddyfile, DNS/NTP/backup images, setup/certs/migrate/backup/restore/bundle/install scripts, systemd unit.
- `scripts/run-worker.ts` — worker loop (writes the worker heartbeat); `scripts/dev-fixtures.ts` — local demo household.

## Gotchas
- The Supabase CLI sends telemetry; set `DO_NOT_TRACK=1` when running it. It is dev tooling only (production migrations use `deploy/offline/scripts/migrate.sh`).
- Building images behind a TLS-intercepting proxy: pass `--network host`, the proxy env and `--secret id=extra_ca,src=<ca.pem>` (the Dockerfiles use it only during package installs).
- Local Storage needs the `storage-api` image; if a pull is rate-limited, retry later (`docker pull supabase/storage-api:<tag>`).
- Next 16 uses `src/proxy.ts` (not middleware). Scripts that import `server-only` code need `tsx --conditions=react-server`.
- Supabase local ports are 553xx (see `supabase/config.toml`). After a migration, run `pnpm db:types`.
- PostgREST bulk inserts with differing keys need `{ defaultToNull: false }`.
- E2E reuses a running dev server on :3000. Turbopack's persistent dev cache is off (`next.config.ts`) because it caused reload loops after restarts; if a loop ever returns, `rm -rf .next`. Many e2e reruns can also exhaust the in-memory pairing rate limit, so restart the dev server.
- If a server action behaves as if your latest edit isn't there, restart `pnpm dev`. The dev server can keep serving an older build of a server action.
- New tables need explicit `service_role` grants too (the foundation's `grant all` only covered tables that existed then); otherwise worker jobs fail silently.
- Browser Realtime: subscribe via `realtimeReady()` (`src/lib/supabase/browser.ts`) so the session token is set before joining.

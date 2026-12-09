# CLAUDE.md — working on Family Hub

Family Hub lives in `family-hub/` inside the HouseMoney repository. The repository root holds a separate, unrelated app (House Money); do not modify it. Develop on the branch named in the session instructions.

## Resume here
1. Read `FEATURE_CHECKLIST.md` (statuses + blockers) and the "Next steps" in `DEVELOPMENT_PLAN.md`.
2. Start the stack: `pnpm db:start` (Docker), copy keys into `.env.local` (see `.env.example`), then `pnpm dev`.
3. Before committing: `pnpm lint && pnpm typecheck && pnpm test:unit && pnpm test:db && pnpm test:e2e`.

## Rules that matter here
- **RLS is the authorization boundary.** Every user-facing query uses `createUserClient()` (runs as the caller). `createAdminClient()` (service role) is only for the worker, device pairing, OAuth/integration secret handling, and sync writes, always with an explicit household check.
- New tables: enable RLS, add policies, grant only the needed columns, and add a test in `tests/db/permissions.test.ts`. `auto_expose_new_tables = false`.
- `app.default_permission()` (SQL) and `src/lib/permissions/defaults.ts` must agree; a DB test enforces this.
- Never fabricate data or integration success. Health rows come only from real checks. Fixtures are labelled `[DEV FIXTURE]` / `test-` and only run against local Supabase.
- Secrets: OAuth tokens and feed URLs are encrypted (`src/lib/security/crypto.ts`, AES-256-GCM, AAD = `integration:<id>`). `integration_secrets`, `oauth_states`, `member_pins` and `profile_sessions` have no API grants.
- Reminders and syncs must be driven by `job_schedules`/`jobs` in Postgres, never by in-memory timers or chat sessions.
- Service-role writes to `calendar_events` don't enqueue pushes. This is deliberate and prevents sync loops. User edits on writable Google calendars do.
- Don't deploy publicly, buy anything, or add paid services without the owner's explicit approval.
- No model identifiers in code, commits or docs.

## Map
- `supabase/migrations/` — schema, RLS, RPCs (helpers in schema `app`, not exposed).
- `src/lib/calendar/` — recurrence (RRULE subset, DST-safe), occurrences, conflicts, queries, mutations.
- `src/lib/integrations/` — ICS parser, Google OAuth/client/mapping, `apply.ts` (pull writes), `sync.ts` (pull/push orchestration).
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
- Assistant: `src/lib/assistant` (`loop.ts` manual tool loop, `tools.ts`, `service.ts`) + `src/modules/assistant` + `src/components/assistant`. Read the claude-api skill before changing model calls. E2E uses `tests/fixtures/fake-anthropic.ts` via `ANTHROPIC_BASE_URL` (set in `playwright.config.ts`; start `pnpm dev` with the same two env vars when reusing a server).
- Voice: `src/lib/voice/intents.ts` (pure parser) + `src/modules/voice/actions.ts` (executor) + `src/components/voice/voice-panel.tsx` (panel, device-local timers).
- `src/lib/alexa` (signature verification, OAuth, intent handler) + `src/app/api/alexa`, `src/app/oauth/alexa`; interaction model in `integrations/alexa/`.
- `scripts/run-worker.ts` — worker loop; `scripts/dev-fixtures.ts` — local demo household.

## Gotchas
- Local Storage needs the `storage-api` image; if a pull is rate-limited, retry later (`docker pull supabase/storage-api:<tag>`).
- Next 16 uses `src/proxy.ts` (not middleware). Scripts that import `server-only` code need `tsx --conditions=react-server`.
- Supabase local ports are 553xx (see `supabase/config.toml`). After a migration, run `pnpm db:types`.
- PostgREST bulk inserts with differing keys need `{ defaultToNull: false }`.
- E2E reuses a running dev server on :3000. Turbopack's persistent dev cache is off (`next.config.ts`) because it caused reload loops after restarts; if a loop ever returns, `rm -rf .next`. Many e2e reruns can also exhaust the in-memory pairing rate limit, so restart the dev server.
- If a server action behaves as if your latest edit isn't there, restart `pnpm dev`. The dev server can keep serving an older build of a server action.
- New tables need explicit `service_role` grants too (the foundation's `grant all` only covered tables that existed then); otherwise worker jobs fail silently.
- Browser Realtime: subscribe via `realtimeReady()` (`src/lib/supabase/browser.ts`) so the session token is set before joining.

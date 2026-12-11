# Testing

| Suite | Command | What it covers | Needs |
|---|---|---|---|
| Unit | `pnpm test:unit` | Recurrence/DST, conflicts and free time, crypto, event input validation, ICS parser, Google mapping, reminder planning, feed URL SSRF guard | nothing |
| Database | `pnpm test:db` | RLS and permissions (cross-household, roles, displays, profile sessions, PIN lockout), job queue semantics, calendar mutations (edit scopes, concurrency), ICS import, Google pull/push against a fake API, reminders privacy and dedupe, worker tick, intercom (visibility, targets, call participants, drop-in rules, room directory, stale-call expiry), lists (visibility, item rights, tick attribution, forged ids), chores (schedule SQL/TS parity, marking rules, approvals, points, rewards), meals (visibility, cross-household recipes, add-to-list merging and permissions), routines, push delivery with a fake push service, streaks, house care reminders | local Supabase (`pnpm db:start`) |
| End-to-end | `pnpm test:e2e` | Sign-up → onboarding → dashboard; recurring event with exception and conflict warning; display pairing → PIN profile switch → revoke; intercom announcement → quick reply → live WebRTC call between two browser contexts (Chromium fake microphone flags are set in the spec) → export; grocery list → aisles → tick → dashboard widget → clear done; chores set up → Done on a display incl. "Who did it?" → approve → give a reward; recipe → plan → allergy warning → ingredients to the grocery list → widget; routines on a display; morning briefing (scheduled and on demand); notification settings; phone layout and "More" menu | local Supabase + dev server (started automatically) |

Current results (2026-12-07): unit **82/82**, database **92/92**, e2e **22/22**, Android JVM **3/3**, plus `pnpm lint`, `pnpm typecheck` and `pnpm build`.

## Test data
- Every test creates its own users and households (`test-…@example.test`, `e2e-…@example.test`) through the local Supabase admin API. Fixtures refuse to run against a non-local URL.
- Integration tests use in-process fake `fetch` implementations. They make no network calls and use no real credentials. Fixture integrations are disconnected after the run so a local dev worker never tries them.
- `tests/fixtures/school.ics` is a synthetic feed.
- `pnpm db:reset` wipes the local database.

## Not covered automatically (manual or blocked)
- Live Google Calendar and Open-Meteo calls (blocked: needs credentials and network). See FEATURE_CHECKLIST.md.
- Kiosk dim/sleep/screensaver timing, wake lock, and drag-and-drop in the calendar (manual).
- Realtime propagation across two browsers (manual).

## CI
`.github/workflows/family-hub.yml` runs lint, typecheck, unit, migrations from scratch, a type-drift check, DB tests, build, e2e and a worker smoke tick.

## Known flaky test
- `offline.spec.ts` waits up to 80 s for the display to notice it is offline. Under load late in a full run it failed once in eight full runs (passed on its own 3/3 and in the next full run). If it fails, rerun it alone before investigating.

## Offline acceptance tests (the deployed stack, no internet)
`tests/offline/run.sh` installs `deploy/offline` with the production scripts into a scratch folder, seals every Docker network (`compose.test.yml`), proves there is no route out (`check-isolation.sh`), then runs `tests/offline/acceptance.spec.ts`: trusted HTTPS, local DNS and time, a full browser journey (sign-up without email, onboarding, lists, tablet pairing, live update over the local WebSocket, photo storage, a worker-created reminder, the admin dashboard all green), recording every request host. It then tests an encrypted backup and restore, and a **simulated power cut** (SIGKILL to every container and to Docker, then Docker restarted) followed by a recovery check. It needs the images tagged `:test` (OFFLINE_INSTALL.md §12) and runs for about 10 minutes. The browser is started without any proxy and accepts only the server certificate (SPKI pin); the CA chain is verified separately with Node.

Test doubles (never shipped): `tests/fixtures/fake-home-assistant.ts`, `tests/fixtures/fake-fully.ts` (Fully JavaScript-interface stub and Remote Admin REST imitation), and the SNTP responder in `tests/unit/system-health.test.ts`.

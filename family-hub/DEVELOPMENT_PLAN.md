# Development plan

| Phase | Scope | Status |
|---|---|---|
| 1 Foundation | Architecture, schema/RLS, auth, households, profiles, permissions, dashboard, calendar, Google Calendar + ICS, worker, devices/kiosk, PWA, docs, Docker, CI | **Implemented & tested** (live Google/weather verification blocked on credentials and network) |
| 2 AI + family management | Intercom; lists; chores/routines/rewards; meals & groceries; Claude assistant (permission-aware tools over household data; natural-language event entry; daily briefings); Web Push notifications | **Implemented**. Intercom, lists, chores, meals and push tested; the assistant is built and tested against a test double, live use waits for an API key. |
| 3 Home maintenance | Assets & inventory, maintenance schedules (persistent jobs), warranties & documents (Storage), photo frame | Not started |
| 4 Home Assistant & mail | HA (entities, scenes, presence), Gmail parsing of school/appointment mail into suggested events | HA panel tested against a test double (live blocked); Gmail parsing out of scope for now |
| 5 Advanced integrations | Microsoft Graph, CalDAV, ICS export feeds, email/SMS delivery | Not started |
| 7 Offline home server | Isolated network: self-hosted stack, private CA, local DNS/time, Fully Kiosk, admin dashboard, encrypted backups, signed offline updates, power-loss recovery; internet features removed | **Implemented & tested** with offline acceptance tests (real tablets and Home Assistant still to verify on site) |
| 6 Hardening | Shared rate-limit store, security review, automated backups, observability, performance budgets, accessibility audit | Ongoing |

## Next steps (in order)
1. **Owner actions:** create the Google OAuth client and approve a hosting target, then live-verify Google sync, ICS and weather and update FEATURE_CHECKLIST.md.
2. Invitation and reminder email delivery (needs an email provider, owner approval).
3. UI for per-member permission overrides and ownership transfer.
4. Web Push notifications (VAPID keys; no paid service).
5. Phase 2: the AI assistant (needs an Anthropic API key and owner approval for cost).

## Conventions
- Each feature needs: a migration with RLS and grants, a DB test, a server action with zod validation, UI, an e2e test for the main path, docs, and a checklist update.
- Background behaviour must go through `job_schedules`/`jobs`.

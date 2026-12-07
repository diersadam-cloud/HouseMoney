# Development plan

| Phase | Scope | Status |
|---|---|---|
| 1 Foundation | Architecture, schema/RLS, auth, households, profiles, permissions, dashboard, calendar, Google Calendar + ICS, worker, devices/kiosk, PWA, docs, Docker, CI | **Implemented & tested** (live Google/weather verification blocked on credentials and network) |
| 2 AI + family management | Intercom; lists; chores/routines/rewards; meals & groceries; Claude assistant (permission-aware tools over household data; natural-language event entry; daily briefings); Web Push notifications | **In progress**. Intercom tested; the assistant waits for an API key. |
| 3 Home maintenance | Assets & inventory, maintenance schedules (persistent jobs), warranties & documents (Storage), photo frame | Not started |
| 4 Home Assistant & mail | HA (entities, scenes, presence), Gmail parsing of school/appointment mail into suggested events | Not started |
| 5 Advanced integrations | Microsoft Graph, CalDAV, ICS export feeds, email/SMS delivery | Not started |
| 6 Hardening | Shared rate-limit store, security review, automated backups, observability, performance budgets, accessibility audit | Ongoing |

## Next steps (in order)
1. **Owner actions:** create the Google OAuth client and approve a hosting target, then live-verify Google sync, ICS and weather and update FEATURE_CHECKLIST.md.
2. Invitation and reminder email delivery (needs an email provider, owner approval).
3. UI for per-member permission overrides and ownership transfer.
4. Web Push notifications (VAPID keys; no paid service).
5. Phase 2 (no external APIs needed): shared lists (to-do and grocery), then chores/routines with points and rewards, then meal planning that adds to the grocery list. After that, the AI assistant (needs an Anthropic API key and owner approval for cost).

## Conventions
- Each feature needs: a migration with RLS and grants, a DB test, a server action with zod validation, UI, an e2e test for the main path, docs, and a checklist update.
- Background behaviour must go through `job_schedules`/`jobs`.

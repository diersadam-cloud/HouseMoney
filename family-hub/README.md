# Family Hub

A household operating system for an offline home network: shared family calendar, wall-display dashboard, profiles with PINs, reminders, chores, meals, lists, intercom and smart home, all served by one home server with no internet connection. It runs on any screen: wall tablet, laptop or phone (PWA).

**Status:** Phase 1 (foundation) is implemented and tested. See [FEATURE_CHECKLIST.md](FEATURE_CHECKLIST.md) for exactly what works, what's only tested against fakes, and what's blocked.

## What's here
- **Calendar:** day/week/month/agenda, recurring events (DST-safe), this/following/all edits, conflicts, find-a-time, private and adults-only calendars, reminders.
- **Dashboard:** configurable widgets (clock, weather, today, week, month, family, birthdays, countdowns, reminders) with a drag-and-drop editor and multiple layouts.
- **Displays:** pair a wall tablet with a one-time code. Kiosk mode includes a screensaver, night dimming, burn-in protection and a wake lock. Family members switch to their own profile with a PIN.
- **Family:** people and pets, roles (owner → guest), invitations, PINs, a permission matrix and an audit log.
- **Integrations (local network only):** Home Assistant (devices and weather), Fully Kiosk Browser on wall tablets, `.ics` file import, health monitoring.
- **Deployment:** Docker Compose on a mini PC, private HTTPS, local DNS and time, encrypted backups; see [OFFLINE_INSTALL.md](OFFLINE_INSTALL.md).
- **Background worker:** a Postgres-backed job queue with retries, dead-lettering and schedules.
- **Your data:** one-click JSON export of the household.

## Quick start (local)
Requires Node 22, pnpm 10 and Docker.
```bash
pnpm install
pnpm db:start                 # local Supabase (Postgres, Auth, Realtime) on ports 553xx
cp .env.example .env.local    # paste keys from `npx supabase status`, generate secrets as noted
pnpm dev                      # http://127.0.0.1:3000
pnpm worker:run               # in another terminal: reminders, schedules, weather
pnpm db:fixtures              # optional: a labelled demo household (local only)
```

## Docs
| | |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | How it fits together |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Tables, RLS, RPCs |
| [API_DOCUMENTATION.md](API_DOCUMENTATION.md) | HTTP routes, server actions, RPCs |
| [SECURITY.md](SECURITY.md) | Threat model and controls |
| [OFFLINE_INSTALL.md](OFFLINE_INSTALL.md) | Installing the offline home server, tablets, backups, updates, acceptance tests |
| [OFFLINE_AUDIT.md](OFFLINE_AUDIT.md) | Every external dependency and what replaced it |
| [INTEGRATIONS.md](INTEGRATIONS.md) | Home Assistant, Fully Kiosk, calendar import, weather |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Docker / Vercel / Supabase Cloud |
| [KIOSK_SETUP.md](KIOSK_SETUP.md) · [HARDWARE_SETUP.md](HARDWARE_SETUP.md) | Wall displays |
| [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md) | Backups, restore, export |
| [TESTING.md](TESTING.md) | Test suites |
| [USER_GUIDE.md](USER_GUIDE.md) · [ADMIN_GUIDE.md](ADMIN_GUIDE.md) | Using and running it |
| [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) · [CHANGELOG.md](CHANGELOG.md) | Roadmap and history |

# Changelog

## 0.1.0 — 2026-12-07 (Phase 1, unreleased)
### Added
- Database: households, members (people and pets), roles and permission overrides, PINs, invitations, devices and pairing, profile sessions, audit log, calendars and events (recurrence, exceptions, attendees, reminders), integrations (encrypted secrets, OAuth states, health), job queue and schedules, notifications, weather cache. RLS everywhere.
- App: sign-up/sign-in, onboarding wizard, dashboard with 10 widgets and a layout editor, calendar (day/week/month/agenda, drag-and-drop, conflicts, find-a-time, edit scopes), family management, notifications, a settings center (household, calendars, dashboards, displays, permissions, integrations and health, jobs, audit), and JSON data export.
- Wall displays: pairing codes, kiosk mode (screensaver, dimming, screen-off windows, burn-in drift, wake lock, heartbeat, remote reload), PIN profile switching with idle auto-return.
- Integrations: ICS feed subscriptions, Google Calendar OAuth (PKCE) with two-way sync, Open-Meteo weather.
- Worker: Postgres-backed jobs (reminders, sync, push, weather, health, cleanup), loop script and HTTP tick.
- PWA manifest and conservative service worker. Dockerfile (app and worker), docker-compose, CI workflow, dev fixtures.
- Tests: 53 unit, 39 database, 4 end-to-end.

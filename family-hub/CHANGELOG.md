# Changelog

## Unreleased
### Changed — offline home server
- Family Hub now runs only on an isolated home network (no internet at any time): Docker Compose stack with self-hosted Supabase, Caddy HTTPS with a household CA, local DNS (dnsmasq) and time (chrony), nightly `age`-encrypted backups to a USB drive with restore, signed offline install/update bundles with checksum verification and rollback, systemd start at boot, and automatic recovery after power cuts. See OFFLINE_INSTALL.md.
- Audit of every external dependency: OFFLINE_AUDIT.md.
- Removed (need the internet): Google Calendar sync, online ICS subscriptions, Open-Meteo weather and location lookup, Web Push, Amazon Alexa, the AI assistant, browser speech recognition, email confirmation. Synced calendars were converted to local calendars with their events.
- Replacements: `.ics` file import, weather from a Home Assistant entity, in-app and spoken notifications, admin password reset, on-device-only speech in the Android app, tablet clocks corrected from the server.
- Fully Kiosk Browser: device control and telemetry through its JavaScript interface, and server-side Remote Admin (wake, sleep, reload, restart, reboot, reachability).
- Administrator dashboard (Settings → System & server): server health, services, DNS/NTP checks, disks, backups, tablets, application errors.
- The app image no longer contains installation-specific values (runtime API configuration).

### Added
- AI assistant (off until an Anthropic API key is configured): private chats that look up the calendar, meals, lists, chores, house jobs and documents as the signed-in person, and propose changes (list items, events, chores, announcements) that run only after a yes; daily cost cap, audit of confirmed actions, chats in the owner export.
- Voice control on displays: push-to-talk (browser speech recognition, or Android's recognizer in the app) or typed commands for the calendar, dinner, lists, chores, announcements, smart home, timers and navigation; replies are spoken.
- Photos and photo frame: upload family photos (location and camera metadata removed), captions, choose which appear on the frame; displays can show a shuffled photo-frame screensaver with a small clock. Photos are in the owner export.
- Documents and warranties: upload PDFs and photos to a private store, kinds, items, dates, adults-only, expiry reminders, open/download through permission checks, and a ZIP export of all files.
- Smart home: connect Home Assistant (address + long-lived token, checked live, stored encrypted), choose devices with rooms and adults-only, control lights, switches, fans, scenes, scripts, locks, covers, thermostats and media players, live state with an offline fallback, hourly live health check, audit of every control.
- Allowance and screen time: bonus/penalty points with a reason, household conversion rates, turning points into pocket money or screen minutes, recording payouts and screen time used, per-person balances and history on the Chores page and the kids' home.
- Intercom: paired displays act as rooms. Send announcements (everyone, rooms or people; urgent; chime; read aloud on displays) with quick replies; make live peer-to-peer audio calls to a room; optional adults-only drop in per display. Intercom page, kiosk Intercom button, app-wide receiver, per-display intercom settings, worker expiry of stale calls and 30-day retention, intercom data in the export.
- Lists: shared to-do and grocery lists (visibility everyone/adults/only me, quantities, aisles, assignees, tick-off with attribution, clear done, archive), a Lists dashboard widget with tap-to-tick, lists in the export and dev fixtures.
- Chores: assigned or shared chores with points and repeat schedules, Done from phones and wall displays (with "Who did it?" on shared screens), adult approval, a points ledger, rewards that hold points while waiting, a manage page, a Chores dashboard widget, chores in the export and dev fixtures.
- Meals: recipe book, weekly meal planner, one-tap "add this week's ingredients" to a grocery list (merged, de-duplicated), allergy warnings from family profiles, a Meals dashboard widget, meals in the export and dev fixtures.
- Guests and babysitters: house info (contacts, Wi-Fi, bedtimes, notes) shared through a time-limited link with no account, showing only what you choose; turn it off any time.
- Pantry: what's at home by place, automatic stocking from ticked-off groceries, "running low" back to the grocery list, and "What can we make?" from your recipes.
- Simple kids' view: a big, picture-first home with only a child's own jobs, routines, points, rewards, day and dinner, and a shorter menu; automatic for children, adjustable per person.
- Themes: one-tap presets and seasonal decorations (automatic by hemisphere or fixed).
- Amazon Alexa skill: account linking with Family Hub as the OAuth server, Amazon request-signature verification, and voice access to the calendar, meals, lists, chores and display announcements, with the linked person's permissions. The interaction model is in `integrations/alexa/`.
- iPhone/iPad install polish: PNG home-screen icon, splash screens for current iPhones and iPads, full-screen standalone mode with notch padding; PNG and maskable icons and shortcuts in the manifest; Android launcher icons.
- Offline displays: a saved snapshot keeps the calendar, chores, routines, meals, house jobs, reminders and scheduled announcements working without internet; changes made offline sync once when the connection returns.
- Android app for wall tablets (Capacitor + native plugin): remote volume/mute/limits/schedules with a volume guard, brightness, wake, keep-on, text-to-speech with temporary volume and restore, battery/audio/Bluetooth reporting, kiosk mode (screen pinning, or full lock as Device Owner), boot launch, crash recovery, admin-PIN exit and unenrollment. CI builds the APK. Not yet verified on hardware.
- Preferred-speaker watch: administrators are alerted when a tablet plays through the wrong output for 15 minutes.
- Spoken announcements: text-to-speech to all tablets, rooms or single devices, now or scheduled, with priority, voice, speed, chime, temporary volume, quiet hours, duplicate protection and per-device playback status; automatic announcements for bedtime, meals, chores, house jobs and upcoming events.
- Device management (admin-only): telemetry from each display, rooms, remote commands with real acknowledgements, and household-wide or per-device settings for volume, screen, kiosk mode and announcements. Displays run a device agent that applies the settings and caches them for offline use.
- House care: recurring house jobs with reminders before they're due and when overdue, done-with-cost history, a House care widget and briefing section. New household currency setting.
- Celebrations: birthday takeover with confetti on displays, chore streaks (🔥 days in a row), and confetti when all chores or a routine are finished.
- Push notifications: reminders, intercom messages and approval requests on phones and computers through the browser's free Web Push (keys generated locally with `pnpm push:keys`), with per-device categories, a test button and lock-screen privacy for sensitive reminders. Adults are now notified when a chore or reward waits for approval.
- Routines: picture checklists per child (e.g. Morning: brush teeth → get dressed → backpack) ticked off on the display, with bonus points that join the chores ledger, a Routines widget and an editor under Manage chores & rewards.
- Morning briefing: weather, birthdays, today's events, chores, meals and house jobs in one view, opened by itself on displays at a set time (optionally read aloud), with a Briefing button on displays and a page for members.
- Phone navigation shows four main items plus a "More" menu page.
- Permission modules `intercom`, `lists`, `chores` and `meals` (defaults mirrored in SQL and TypeScript).
- Tests: DB `intercom.test.ts` (10) and e2e `intercom.spec.ts` (real WebRTC call between two browser contexts). DB `lists.test.ts` (3) and e2e `lists.spec.ts`. Chores: unit `chores-schedule.test.ts` (5), DB `chores.test.ts` (8, incl. SQL/TS schedule parity), e2e `chores.spec.ts`. Meals: unit `allergies.test.ts` and `meals-week.test.ts`, DB `meals.test.ts` (4), e2e `meals.spec.ts`; the phone test now checks every module page for sideways overflow. Totals: 62 unit, 64 database, 8 end-to-end.
### Fixed
- Displays no longer try to refresh while offline (which replaced the screen with an error page).
- Pairing rate limits now count only wrong or expired codes, so pairing many displays doesn't lock you out.
- A display that has just restarted applies its latest settings (such as quiet hours) before playing queued announcements.
- The briefing's Read aloud button no longer causes a server/browser mismatch when the page loads.
- The dev server no longer reloads pages in a loop after a restart (Turbopack's persistent dev cache is off).
- Long chore names no longer push the chores page wider than a phone screen; rewards no longer overlap their cost on narrow cards.
- Realtime subscriptions could join before the browser session's token was applied, authenticating with the publishable key. Realtime then rejected column filters and live updates silently stopped. Clients now set the session token first (`realtimeReady()`).
- Turbopack is pinned to `family-hub/` so the repository's other lockfile doesn't change the workspace root.

## 0.1.0 — 2026-12-07 (Phase 1, unreleased)
### Added
- Database: households, members (people and pets), roles and permission overrides, PINs, invitations, devices and pairing, profile sessions, audit log, calendars and events (recurrence, exceptions, attendees, reminders), integrations (encrypted secrets, OAuth states, health), job queue and schedules, notifications, weather cache. RLS everywhere.
- App: sign-up/sign-in, onboarding wizard, dashboard with 10 widgets and a layout editor, calendar (day/week/month/agenda, drag-and-drop, conflicts, find-a-time, edit scopes), family management, notifications, a settings center (household, calendars, dashboards, displays, permissions, integrations and health, jobs, audit), and JSON data export.
- Wall displays: pairing codes, kiosk mode (screensaver, dimming, screen-off windows, burn-in drift, wake lock, heartbeat, remote reload), PIN profile switching with idle auto-return.
- Integrations: ICS feed subscriptions, Google Calendar OAuth (PKCE) with two-way sync, Open-Meteo weather.
- Worker: Postgres-backed jobs (reminders, sync, push, weather, health, cleanup), loop script and HTTP tick.
- PWA manifest and conservative service worker. Dockerfile (app and worker), docker-compose, CI workflow, dev fixtures.
- Tests: 53 unit, 39 database, 4 end-to-end.

# Feature checklist

Statuses: **Not started** · **In progress** · **Implemented** (code exists, not fully tested) · **Tested** (automated tests pass against real Postgres / a real browser) · **Live integration verified** (exercised against the real external service) · **Blocked** (reason given) · **Deferred** (later phase).

"Tested" with an external provider means it was tested against an in-process fake of that provider's API. It does not mean live verification. Live verification needs real credentials or network access, and the Blocked column says why that hasn't happened.

Last updated: 2026-12-07.

## Phase 1 — Foundation

### Platform & architecture
| Feature | Status | Notes / evidence |
|---|---|---|
| Next.js 16 app (App Router, TS, Tailwind 4), PWA manifest + service worker | Tested | `pnpm build`; e2e suites. SW caches only static assets + offline page (no private data). |
| Supabase schema via migrations (`supabase/migrations`) | Tested | 6 migrations; CI regenerates types and diffs them. |
| RLS as authorization boundary | Tested | `tests/db/permissions.test.ts` (cross-household, roles, devices, profile sessions). |
| Security headers, CSP with nonce, no-store | Implemented | `src/proxy.ts`. |
| Docker (app + worker targets), docker-compose | Tested (build) | `docker build --target app/worker`, see DEPLOYMENT.md. Not deployed anywhere (needs owner approval). |
| CI workflow | Implemented | `.github/workflows/family-hub.yml`. It hasn't run on GitHub yet; the same steps pass locally. |
| Data export (owner/admin JSON) | Tested (manual) | `GET /api/export`; verified it excludes secrets. No automated test yet. |

### Accounts, households, profiles, permissions
| Feature | Status | Notes |
|---|---|---|
| Email/password sign-up & sign-in (Supabase Auth) | Tested | e2e onboarding. Email confirmation depends on the Supabase project's settings. |
| Household creation + onboarding wizard (5 steps) | Tested | e2e `onboarding.spec.ts`. |
| Members: people and pets, colors, emoji, birthdays, allergies | Tested | DB + e2e. |
| Roles: owner, admin, adult, teen, child, guest, display | Tested | DB tests. |
| Invitations (link, 7-day expiry, role-limited) | Tested | DB tests. Invitation email delivery is **Not started**: the link is copied manually. |
| Ownership transfer | Tested (DB) | RPC only; there's no UI yet. |
| Role permission overrides (matrix UI) | Tested (DB) / Implemented (UI) | Settings → Permissions. Owner/admin can't be restricted, to prevent lockout. |
| Per-member permission overrides | Implemented (DB) | Table, policies and resolution exist; there's no UI yet. |
| Member PINs (hashed, 5 failures → 5-min lock) | Tested | DB + e2e. |
| Audit log (members, roles, permissions, devices, integrations) | Tested (DB) | Settings → Audit log. |

### Dashboard
| Feature | Status | Notes |
|---|---|---|
| Widgets: clock, weather, today, week, month, coming up, family, birthdays, countdowns, reminders | Tested | e2e onboarding lands on the real dashboard. |
| Layout editor (drag/touch/keyboard reorder, resize, add/remove) | Tested (manual + e2e load) | `DashboardGrid`. |
| Multiple layouts, copy, default, per-display assignment | Implemented | Settings → Dashboards / Displays. |
| Live updates (Realtime + periodic refresh) | Implemented | `LiveRefresh`. Realtime tested manually only. |

### Calendar
| Feature | Status | Notes |
|---|---|---|
| Day / week / month / agenda views, search, member & calendar filters | Tested | e2e `calendar.spec.ts`. |
| Create/edit/delete, all-day, multi-day, location, notes, attendees, travel buffers | Tested | DB + e2e. |
| Recurrence (daily/weekly/monthly/yearly, BYDAY incl. nth, BYMONTHDAY, COUNT/UNTIL), DST-safe | Tested | 18 unit tests. |
| Edit scopes: this / following / all; optimistic concurrency | Tested | DB tests. |
| Drag-and-drop rescheduling | Implemented | Manual test only. |
| Conflict warnings, find-a-free-time | Tested | Unit + e2e. |
| Private events / adults-only / private calendars | Tested | DB tests. |
| Reminders → in-app notifications (persistent schedule, deduped, privacy-aware) | Tested | `tests/unit/reminders.test.ts`, `tests/db/sync-worker.test.ts`. |
| Push / email / SMS delivery of reminders | Not started | Only in-app notifications for now (Phase 2). |

### External calendars
| Feature | Status | Notes |
|---|---|---|
| ICS feed subscription (read-only; URL encrypted; SSRF guard) | Tested | Parser unit tests plus DB import/tombstone tests with a fixture feed. **Live verification Blocked:** this sandbox has no general internet access. |
| Google Calendar OAuth (code + PKCE, single-use state, encrypted tokens, revoke on disconnect) | Implemented | **Blocked:** needs a Google Cloud OAuth client (`GOOGLE_CLIENT_ID/SECRET`) from the owner. |
| Google two-way sync (incremental sync tokens, 410 resync, recurring overrides, tombstones, push create/update/delete, loop prevention, version bump on remote change) | Tested (fake API) | `tests/db/sync-worker.test.ts`. **Live verification Blocked** (same reason). |
| Microsoft 365 / Outlook, CalDAV | Not started | Phase 5. Providers are already allowed in the schema. |
| Unsupported RRULEs from feeds (e.g. BYSETPOS) | Implemented (partial) | Stored as the first occurrence and reported in the sync run/health. They're never silently dropped. |

### Background jobs
| Feature | Status | Notes |
|---|---|---|
| Postgres job queue: leases, SKIP LOCKED, backoff, dead-letter, idempotency, schedules | Tested | DB tests. |
| Worker loop (`pnpm worker:run`) and HTTP tick (`/api/worker/tick`, bearer secret) | Tested | DB test + manual 401/200 check. |
| Jobs: calendar.sync_all, calendar.sync, calendar.push_event, calendar.reminders, weather.refresh_all, health.check_all, maintenance.cleanup | Tested | Except weather (live network). |
| Jobs monitor + retry of dead jobs | Implemented | Settings → Background jobs. |

### Devices & kiosk
| Feature | Status | Notes |
|---|---|---|
| Pairing codes (8 chars, 15 min, single use, rate-limited) | Tested | e2e `display.spec.ts`. |
| Device accounts (own auth user, revocable, can't become members) | Tested | e2e + DB trigger. |
| Kiosk display: assigned layout, offline banner, screensaver (clock + optional events), dim/sleep windows, burn-in drift, wake lock, full screen, remote reload, heartbeat | Implemented / partly Tested | Pairing → display → revoke is tested end-to-end. Dim/sleep/screensaver timing has been checked manually only. |
| Profile switching on shared displays (PIN for adults, role cap per display, auto-return after idle) | Tested | e2e. |
| Photo-frame screensaver (photos) | Deferred | Needs the photos module (Phase 3). |

### Weather
| Feature | Status | Notes |
|---|---|---|
| Open-Meteo forecast + geocoding, cache, stale/unavailable states, health records | Implemented | **Live verification Blocked:** sandbox network. The UI shows honest "unavailable" states. |

### Intercom (rooms = paired displays; no external services)
| Feature | Status | Notes |
|---|---|---|
| Announcements to everyone, chosen rooms and/or people; urgent flag; chime; read aloud on displays (on-device speech) | Tested | DB `intercom.test.ts` (visibility, targets, guests can't send); e2e `intercom.spec.ts` (send → display shows it). Speech uses the browser's built-in voice, so availability depends on the display's browser. |
| Quick replies ("On my way", "OK", …) shown in history | Tested | DB + e2e. |
| Person-addressed announcements create an in-app notification | Tested | DB. |
| Live audio calls to a room (WebRTC, peer-to-peer, signalling via Postgres + Realtime) with answer/decline/mute/hang up | Tested | e2e with Chromium's fake microphone: both ends reach *Connected* with a live remote audio track. Works on the same network out of the box. |
| Calls across networks (STUN/TURN) | Implemented, **live verification Blocked** | Set `NEXT_PUBLIC_ICE_SERVERS`; needs a relay the owner chooses (see INTEGRATIONS.md). |
| Drop in (opt-in per display, adults with a verified profile only, audited) | Tested | DB: refused unless the room allows it, refused for teens and profile-less displays; audit row written. Auto-answer is covered by the same code path as Answer but has no separate e2e. |
| Room directory without exposing device settings (`intercom_rooms`) | Tested | DB. |
| Per-display settings: intercom on/off, allow drop-in | Implemented | Settings → Displays → Settings. The DB behaviour is tested; the form itself has no e2e. |
| Stale call cleanup (ringing > 60 s → missed; active > 2 h → ended) and 30-day retention | Tested | DB, by calling the worker handler. |
| Export includes intercom history without SDP (network addresses) | Tested | e2e. |

### Lists (to-do and grocery)
| Feature | Status | Notes |
|---|---|---|
| Lists with visibility everyone / adults / only me; archive; delete with typed confirmation | Tested | DB `lists.test.ts` (visibility per role and display, rename/delete rights, private-list rules); e2e `lists.spec.ts` (create). Archive/delete have no e2e. |
| Items: add, tick off (records who did it, can't be forged), assign to a person, quantity, aisle grouping for groceries, clear done items | Tested | DB + e2e. Children and displays can add and tick; guests can only view. |
| Dashboard "Lists" widget with tap-to-tick | Tested | e2e. Shows the first three lists with open items; there is no per-widget list picker yet. |
| Live updates across screens (Realtime) | Implemented | Uses the same refresh path as calendars. |
| Phone menu: four main items + "More" | Tested | e2e `mobile.spec.ts`. |

### Chores, points and rewards
| Feature | Status | Notes |
|---|---|---|
| Chores: assignee or "anyone", points, repeats daily / on chosen weekdays / monthly / once, optional approval, pause, delete | Tested | DB `chores.test.ts`; e2e `chores.spec.ts`. The schedule rule is mirrored in SQL and TS and checked for parity over 2 years of dates, including month-end and leap days. |
| Marking done: your own chores; adults for anyone (auto-approved); a shared display for the assignee or a chosen person (always follows the approval rule); today or the past 7 days only; one per chore per day | Tested | DB + e2e (display → "Who did it?"). |
| Undo (pending, by the doer or the display that marked it; managers any time) | Tested | DB. |
| Approvals (chores:manage) for chores and reward requests | Tested | DB + e2e. |
| Points ledger (approved chores minus rewards given or waiting); requests hold points; no overspending (serialised per person) | Tested | DB. |
| Rewards: create, retire, ask (needs your profile), give (managers) | Tested | DB + e2e. Rewards can't be edited after creation in the UI yet; retire and recreate instead. |
| Chores dashboard widget with Done buttons (works on profile-less displays) | Tested | e2e. |
| Manual point adjustments, streaks, chore reminders | Not started | Reminders would use the job queue like calendar reminders. |

### Guests and babysitters
| Feature | Status | Notes |
|---|---|---|
| House info: emergency contacts, Wi-Fi, bedtimes, notes (adults only in the app) | Tested | DB `guest-passes.test.ts`; e2e `guests.spec.ts`. |
| Guest pass: link that works without an account for 1 hour to 7 days, showing only the chosen sections (contacts with tap-to-call, kids with ages, allergies, diet and bedtimes, Wi-Fi, notes, today's and tomorrow's shared events and meals); turn off any time; open count | Tested | DB + e2e. Token stored only as a hash; private events never shown; creating and revoking are audited. |

### Allowance and screen time
| Feature | Status | Notes |
|---|---|---|
| Bonus and penalty points with a reason (managers) | Tested | DB `allowance.test.ts`; e2e `allowance.spec.ts`. Counted in `chore_points`. |
| Conversion rates (money per point, minutes per point; empty = off) and turning points into pocket money or screen minutes | Tested | DB + e2e. Balance checked under a per-person advisory lock; rounding to cents. |
| Ledger: record money paid out and screen time used; per-person money and minutes balances; history | Tested | DB + e2e. Ledger is read-only to everyone except through RPCs; balances shown on the kids' home. |
| Screen time is a record only; Family Hub does not limit device or app usage | By design | Enforcing screen time would need each device's own parental controls. |

### Pantry
| Feature | Status | Notes |
|---|---|---|
| Pantry items by place (pantry, fridge, freezer), add/remove | Tested | e2e `pantry.spec.ts`; DB `pantry.test.ts`. |
| Grocery items ticked off are stocked automatically (and clear "running low") | Tested | DB + e2e. Only grocery lists; to-do lists don't stock the pantry. |
| "Running low" adds the item to a grocery list once (remembering its aisle) | Tested | DB + e2e. |
| "What can we make?": recipes ranked by ingredients at home (word matching; staples ignored; running-low items don't count), add missing to the list | Tested | Unit `pantry.test.ts`; e2e. |

### Meals
| Feature | Status | Notes |
|---|---|---|
| Recipe book: ingredients with amounts and aisles, method/notes, servings, link | Tested | DB `meals.test.ts`; e2e `meals.spec.ts`. |
| Week planner (breakfast/lunch/dinner/snack; recipe or free text; notes), week navigation honouring the household's week start | Tested | DB + e2e; week maths unit-tested. |
| Add the week's ingredients to a grocery list (merges duplicates, joins amounts, skips what's already open; respects list visibility and permissions) | Tested | DB + e2e. Amounts are joined as text ("1 cup + 50 g"), not converted between units. |
| Allergy warnings from family profiles against ingredient names | Tested | Unit + e2e. Word matching only — shown as a reminder to check, not a guarantee. |
| Meals dashboard widget (today and tomorrow) | Tested | e2e. |
| Recipe import from a website, nutrition, pantry tracking | Not started | Importing pages would need outbound fetching and parsing; not done. |

### Simple kids' view
| Feature | Status | Notes |
|---|---|---|
| Big picture home for children: their own jobs (large Done buttons), routines, points and streak, rewards, today's events, dinner | Tested | e2e `kids.spec.ts` (child profile on a display). |
| Shorter menu (Home, Chores, Lists, Meals as permitted) | Tested | e2e. |
| On automatically for children; a grown-up can turn it on or off per person (Family → Edit) | Tested | e2e. A child can't change their own setting in the app. |

### Themes, seasons and night mode
| Feature | Status | Notes |
|---|---|---|
| Theme presets (accent, background, mode in one tap) | Tested | e2e `themes.spec.ts`. |
| Seasonal decorations: off, automatic (flipped south of the equator) or a fixed season; on Home and wall displays; still with reduced motion | Tested | Unit `seasons.test.ts`; e2e. |
| Night mode for displays: dimmer, warm screen on a schedule (real brightness in the Android app; dim warm overlay in browsers) | Tested | See Device management. Dark mode on a schedule for the whole app exists in Household & look. |

### Amazon Echo (Alexa skill)
| Feature | Status | Notes |
|---|---|---|
| Account linking (OAuth authorization-code grant; Family Hub as authorization server): consent page, single-use 5-min codes bound to the redirect URI, hashed tokens, 1-hour access tokens, rotating refresh tokens, unlink from Settings | Tested | DB `alexa.test.ts`; e2e `alexa.spec.ts` (consent → code → token exchange → unlink). |
| Request verification (certificate URL, chain to trusted root, echo-api.amazon.com SAN, SHA-256 signature, 150 s timestamp, skill id) | Tested | Unit `alexa-verify.test.ts` with an openssl-made CA; e2e confirms unsigned requests are refused. |
| Intents: agenda (shared calendars only, never private events), meals, read/add list items, my chores, mark a chore done (approval rules apply), announce to all displays or a room | Tested | DB, as the linked member with that member's permissions (guest refusals tested). |
| Live use with real Echo devices | **Blocked** | Needs the owner's Amazon developer account and a public HTTPS deployment (owner approval). |
| Echo volume control, Echo as an announcement target, proactive speech | Not possible | Amazon doesn't allow it for third-party skills (documented). |

### Install on phones and computers (PWA)
| Feature | Status | Notes |
|---|---|---|
| iPhone/iPad "Add to Home Screen": standalone full-screen app, PNG home-screen icon, 15 splash screens, translucent status bar with notch padding | Tested (served assets and tags) | e2e `pwa.spec.ts`. Push on iPhone works only after installing to the Home Screen (iOS 16.4+), and the Notifications page explains this. Not yet tried on a physical iPhone. |
| Android/desktop install: manifest with PNG and maskable icons, shortcuts | Tested | e2e. |
| Android app launcher icons from the same artwork | Implemented | `node scripts/generate-pwa-assets.mjs` regenerates every icon and splash screen. |
| Layout adapts to phone, tablet and desktop | Tested | e2e phone checks every module page for overflow. |

### Offline displays
| Feature | Status | Notes |
|---|---|---|
| Snapshot every 5 minutes: events (7 days), today's chores and routines, meals, house jobs due, reminders, scheduled announcements; device settings (volume, brightness, quiet hours) cached separately | Tested | e2e `offline.spec.ts`. |
| Offline screen after 45 s without a connection (in place on the open display; via the service worker after a restart in production builds; the Android app's built-in page) | Tested (open display) | The service-worker and Android paths use the same renderer; not exercised by e2e (dev server has no service worker; Android not run here). |
| Tick chores, routine steps and list items offline; replayed once on reconnect (unique action ids, `device_sync_log`) | Tested | e2e (one completion, one log row) + DB (claim once per device). |
| Scheduled announcements play offline; when the server dispatches them later the display reports "played while offline" instead of repeating them | Tested | e2e. Automatic rule announcements are created by the server, so they don't play while the display is offline. |
| No page reloads while offline (a refresh would replace the screen with a browser error) | Tested | e2e. |

### Android app (wall tablets)
| Feature | Status | Notes |
|---|---|---|
| Capacitor app loading the Family Hub server, with the native `FamilyHubDevice` plugin | Implemented, builds | `pnpm android:build`; CI job `android` builds the APK and runs JVM tests (`VolumeMathTest`). **Not yet verified on an onn. tablet.** |
| Volume 0–100 %, mute, min/max, day/night/schedule, hold against buttons (guard), restore after restart, actual level read back | Implemented | Arithmetic unit-tested; device behaviour not yet verified. System-wide volume-key blocking isn't used because it would block remote control; keys are swallowed in Device Owner kiosk mode instead (documented). |
| Brightness (window always; system with *Modify system settings* or Device Owner), lock (Device Owner, Android 9+), keep on, wake | Implemented | Not yet verified on hardware. |
| Text-to-speech with voices, speed, chime, temporary volume and restore; playback reported when finished | Implemented | Not yet verified on hardware. |
| Battery, charging, volume, brightness, audio output, Bluetooth outputs, capabilities reported | Implemented | Not yet verified on hardware. |
| Kiosk: screen pinning without Device Owner; full lock with Device Owner (no shade/settings/installs, home app, keyguard off, stay on) | Implemented | Not yet verified on hardware. Provisioning, exit, unenroll and emergency recovery documented in KIOSK_SETUP.md. |
| Boot launch (Device Owner), crash recovery (restart after 2 s) | Implemented | Not yet verified on hardware. |
| Admin PIN to leave kiosk (30 min) at the tablet; remote exit; unenroll (clear Device Owner) | Implemented | Server side uses the tested profile-PIN function; the native part isn't verified yet. |
| Preferred Bluetooth speaker watch → admin alert after 15 min | Tested | DB `device-management.test.ts` (speaker watch). Android itself reconnects paired speakers; apps can't pair or connect them. |

### Spoken announcements
| Feature | Status | Notes |
|---|---|---|
| Text-to-speech to all tablets, rooms or single devices; now or scheduled (job queue); priority; voice, speed, chime; temporary volume with the previous level restored | Tested (browser displays) | DB `announcements.test.ts`; e2e `announcements.spec.ts`. The temporary volume and restore run on the Android app only (a browser can't change system volume); not yet verified on hardware. |
| Per-device delivery and playback status (received, playing, played, quiet hours, too late, failed) | Tested | Status only moves forward; only the target device can report it. |
| Quiet hours per device (urgent always plays); stale announcements after an outage are skipped, not replayed | Tested | e2e (quiet hours vs urgent); DB (expiry). |
| Duplicate protection (unique key; each device plays a delivery once even across reloads) | Tested | DB + device-side de-duplication. |
| Automatic announcements: bedtime, today's meals, chores still to do, house jobs due, events starting soon (shared, non-private events only), custom | Tested | DB runs the worker job: once per day, real data only, silent when there's nothing to say, private events never spoken. |
| Bluetooth speakers | See Android row | Plays through whatever output the tablet uses; the Android app reports Bluetooth outputs. |

### Device management
| Feature | Status | Notes |
|---|---|---|
| Admin-only Device management (Settings): pair, rename, room, revoke, reload | Tested | e2e `device-management.spec.ts`; DB `device-management.test.ts`. Adults can no longer open it by default (`devices:manage`). |
| Reported status: online/offline, battery and charging, actual volume and mute, brightness, audio output and Bluetooth devices, OS, model, app version, last sync, capabilities | Tested (browser displays) | A browser can only report OS, version and (on some browsers) battery; the rest shows "Not reported". The Android app reports the rest; see the Android row. |
| Remote commands with delivery and result: set volume, mute/unmute, brightness, wake, test sound, speak, reload, apply settings, exit kiosk | Tested (reload on a browser display) | Commands a device can't do come back "unsupported" with the reason; the UI disables controls the device doesn't report support for. |
| Settings for all devices plus per-device settings (volume level/limits/night/schedule/announcement level, screen brightness/lock/always-on/night, kiosk, announcement voice/speed/chime/quiet hours), "Apply to all" | Tested | Policy merge and schedule maths unit-tested (`device-policy.test.ts`); e2e saves household defaults. |
| Browser displays: night display as a dim, warm overlay | Tested | e2e. Real brightness needs the Android app. |

### House care (maintenance)
| Feature | Status | Notes |
|---|---|---|
| Recurring or one-off house jobs (where, how often, who, notes), due badges, pause/resume, delete | Tested | DB `maintenance.test.ts`; e2e `house.spec.ts`. |
| Mark done with date, cost and notes; history; next due date moves on; one-off jobs finish | Tested | DB + e2e. |
| Reminders from the worker (days before, then overdue at high priority), to the assignee or adults who can edit; push-delivered | Tested | DB (handler run, dedupe, overdue). |
| Shown in the morning briefing and a House care dashboard widget | Tested | e2e (briefing). |
| New permission modules `home`, `photos`, `smarthome`, `assistant` with defaults | Tested | Parity test. |

### Celebrations
| Feature | Status | Notes |
|---|---|---|
| Birthday takeover on displays (full screen, age, confetti) once per day per display, then an all-day banner | Tested | e2e `celebrations.spec.ts`. Pets get the greeting without an age. |
| Chore streaks (days in a row with every assigned chore done; empty days don't break it; today can't break it) with best streak | Tested | DB `streaks.test.ts`. Shown as 🔥 on the chores board and points list. |
| Confetti when every chore of the day is done and when a routine is finished (once per day per screen; off with reduced motion) | Tested | e2e (chores). |

### Push notifications
| Feature | Status | Notes |
|---|---|---|
| Every notification (reminders, person-addressed intercom messages, chore and reward approvals, tests) is queued for Web Push by a database trigger and delivered by the worker | Tested | DB `push.test.ts` with a fake push service: right people and devices, categories, adults-only for sensitive, honest "skipped" reasons, 404/410 disables a device. |
| Real encryption and VAPID signing | Tested | Unit `push.test.ts` builds a real aes128gcm request with generated keys. |
| Settings → Notifications: turn on per device, per-device categories, send a test, remove a device; iPhone "Add to Home Screen" guidance | Tested | e2e `push.spec.ts` (a subscription saved through the same database function; headless Chromium can't register with a push service). |
| Delivery to a real phone or browser | **Live verification Blocked** | Needs a normal browser and outbound access to the browser vendor's push service (blocked in this sandbox). Generate keys with `pnpm push:keys`. |
| Lock-screen privacy: sensitive notifications show only "Private reminder" | Tested | Unit. |

### Routines
| Feature | Status | Notes |
|---|---|---|
| Picture-step routines per person (morning / after school / bedtime / any), days of the week, bonus points | Tested | DB `routines.test.ts`; e2e `routines.spec.ts`. |
| Tick steps on a display (the person's profile or a shared display) or phone; finishing awards the bonus once, unticking takes it back; serialised against double awards | Tested | DB + e2e. |
| Routines dashboard widget with large tiles | Tested | e2e. |

### Morning briefing
| Feature | Status | Notes |
|---|---|---|
| Briefing built from real data only: greeting, weather (if a forecast exists), birthdays, today's events, chores left per person, meals, maintenance due | Tested | Unit `briefing.test.ts` (incl. "no data → no section"); e2e `briefing.spec.ts`. |
| On a display: opens by itself at the set time once per day (within 10 minutes, so a display that was reloading still shows it), optional read-aloud, Briefing button, closes after 3 minutes | Tested | e2e (scheduled open, once-per-day, button). Read-aloud uses the device's speech voices. |
| Briefing page for members (`/briefing`, linked from Home) | Tested | e2e. |

## Phase 2 — AI assistant & family management (In progress)
- Claude-powered assistant (natural-language event creation, summaries, Q&A over household data with permission filtering): **Not started**. Needs `ANTHROPIC_API_KEY` from the owner, which may incur cost and needs approval.
- Intercom: see the section above.
- Lists: see the section above.
- Chores: see the section above.
- Meals: see the section above.
- Push notifications (Web Push): **Not started**. Permission modules `lists`, `chores` and `meals` exist already (defaults in SQL and TS).

## Phase 3 — Home maintenance & inventory
### Documents and warranties
| Feature | Status | Notes |
|---|---|---|
| Documents with kind (warranty, manual, receipt, insurance, medical, school, ID, other), item, bought/ends dates, notes, everyone/adults-only | Tested | DB `documents.test.ts`; e2e `documents.spec.ts`. Adults-only hidden from teens, children and displays. |
| File upload (PDF, JPEG, PNG, WebP, up to 20 MB) into a private bucket; type checked from the bytes; replace; open/download through a permission-checked route | Tested | Unit `documents-files.test.ts`; e2e (disguised HTML refused, other household gets 404, old file removed on replace). Bucket has no API-role access. |
| Expiry reminders to adults (once per stage) and an "Ending soon" banner | Tested | DB test of `run_document_reminders` (job `documents.reminders`, every 6 h). |
| Delete with confirmation removes the file; audited | Tested | e2e. |
| Owner export: details in the JSON export, files as a ZIP | Tested | e2e checks the ZIP contents byte for byte. |
| Asset inventory (beyond "item" on a document) | Not started | |
| Photos attached to documents have location and camera metadata removed | Tested | Unit `strip-metadata.test.ts`. |

### Photos and photo frame
| Feature | Status | Notes |
|---|---|---|
| Photos page: upload several at once (JPEG, PNG, WebP; 20 MB each), captions, choose which go on the frame, delete | Tested | e2e `photos.spec.ts`; DB `photos.test.ts` (rows only via the server; uploaders edit their own; `photos:delete` edits all). |
| Location (EXIF/GPS), XMP, IPTC and text metadata removed before storing | Tested | Unit `strip-metadata.test.ts` (JPEG, PNG, WebP); e2e checks the stored bytes. |
| Display photo-frame screensaver: per-display switch and seconds per photo; shuffled per display and day; captions; small clock; skips photos that fail and falls back to the clock (e.g. offline) | Tested | e2e with a fake clock on a paired display. |
| Photos in the owner export (JSON details + ZIP files) | Tested | e2e. |
| Albums, videos, shared phone albums (Google Photos/iCloud) | Not started | Would need provider APIs/credentials. |

## AI assistant
| Feature | Status | Notes |
|---|---|---|
| Chat page with recent chats; transcript kept per person (private) | Tested (test double) | e2e `assistant.spec.ts` against `tests/fixtures/fake-anthropic.ts`; DB `assistant.test.ts`. **No real model has been called** (no API key); live answer quality is unverified. |
| Tools over household data as the signed-in person (calendar, meals, lists, chores, documents, house jobs) | Tested (double) | Runs under RLS; private events of others never visible. |
| Changes need a yes: add list items, create events, mark chores done, announcements; decline tells the model; confirmed actions audited | Tested | Unit `assistant-loop.test.ts`; e2e (No, then Yes). Double-confirm guarded. |
| Request settings: configurable model (default `claude-opus-5-5`) and effort, prompt caching, server-side refusal fallback, history replayed unchanged (thinking blocks kept) | Tested | Unit + e2e inspect the requests. |
| Daily per-household request cap and token totals | Tested | DB test (atomic under concurrency). |
| Off until the owner adds `ANTHROPIC_API_KEY`; page explains | Tested | Page shows the setup note without a key. |
| Natural-language event entry from the calendar page, daily AI briefings | Not started | The assistant's `create_event` tool covers event entry from chat. |

## Voice control (wall display)
| Feature | Status | Notes |
|---|---|---|
| Voice button on displays: push-to-talk via the browser's speech recognition, or Android's SpeechRecognizer in the app (microphone permission asked at first use); typed commands as a fallback | Tested (typed path) | e2e `voice.spec.ts` on a paired display. Speech recognition itself is **not verified** here (no microphone in CI); the Android `listen()` method compiles in the APK. |
| Commands: today's/tomorrow's events (never private ones), dinner, read/add to lists, chores per person, "Riley finished …", announcements (everyone or a room), smart-home on/off/lock/scenes/thermostat, timers, open a page, time, help | Tested | Unit `voice-intents.test.ts` (30 phrasings + no guessing); e2e. Runs as the display or profile with the usual permissions. |
| Unlock/open by voice refused (screen only) | Tested | Executor rule. |
| Timers kept on the device (survive reloads), chime and speak when done | Tested | e2e. Timers are device-local by design; reminders still use the server's job queue. |
| Wake word ("Hey Family Hub") | Not started | Needs an on-device keyword model; push-to-talk only for now. |

## Phase 4 — Home Assistant
### Smart home (Home Assistant)
| Feature | Status | Notes |
|---|---|---|
| Connect with address + long-lived token (checked live before saving; stored encrypted; reconnect replaces it) | Tested (test double) | e2e `smart-home.spec.ts` with `tests/fixtures/fake-home-assistant.ts`. **Live Home Assistant not verified** (none available). |
| Choose entities to show; names, rooms, adults-only; remove | Tested | DB `smart-home.test.ts` (RLS: adults-only hidden from teens/children/bare displays; only admins edit); e2e. |
| Control: lights/switches/fans on/off, scenes/scripts, lock/unlock (unlock confirmed, adults only), covers (open adults only), thermostat ±0.5°, media play/pause; sensors read-only | Tested (test double) | Unit `smarthome.test.ts` maps each operation to the HA service; every control audited. |
| Live states, last state shown with a warning (and controls off) when HA is unreachable | Tested | e2e. Only safe attributes are cached. |
| Hourly live health check; "Check now" on the integrations page | Tested | DB test runs `health.check_all` against the double, then with it stopped. |
| Presence, cameras, alarm panels | Not started | Alarm panels and cameras are read-only/unsupported on purpose. |

## Phase 5 — Advanced integrations (Not started)
Microsoft Graph, CalDAV, two-way ICS export feeds, SMS/email notifications.

## Phase 6 — Hardening (In progress continuously)
Penetration-test checklist, rate limiting with a shared store (the current limiter is in-memory and per instance), backups automation, observability.

## Known gaps / follow-ups
- Invitation and notification emails are not sent (invite links are copied manually).
- Rate limiting is per-process memory. Use a shared store when running more than one app instance.
- Per-member permission overrides have no UI.
- Intercom calls ring only on displays (rooms), not on phones; phones can place calls and receive announcements.
- An announcement shows on screens open at the time it is sent; screens opened later see it on the Intercom page, and addressed people also get a notification.
- The weather location shows "unavailable" until the server can reach `api.open-meteo.com`.

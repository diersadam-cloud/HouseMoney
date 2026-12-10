# Offline audit: external dependencies

Audit of the Family Hub codebase before converting it to run on an isolated local network (no internet, ever). Method: grep of `src/`, `public/`, `scripts/`, `capacitor-shell/`, `android/` and config files for absolute URLs, `fetch(` callers, SDK imports, font/CDN loaders, service-worker caches, browser APIs that talk to vendor clouds, and the Docker/CI build. Each item lists what it did and what happens to it.

Legend: **Removed** (feature deleted), **Replaced** (offline alternative added), **Local** (already local; verified), **Build-time only** (needs internet only on the separate machine that builds the offline bundle, never on the server or tablets).

## Runtime: server (Next.js app and worker)

| # | Dependency | Where | What it did | Disposition |
|---|---|---|---|---|
| 1 | Google OAuth + Calendar API (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`) | `src/lib/integrations/google/*`, `src/app/api/integrations/google/*`, sync jobs | Two-way Google Calendar sync | **Removed.** Calendars previously synced become ordinary local calendars (events kept). |
| 2 | ICS/webcal feed URLs (any internet host) | `src/lib/integrations/sync.ts` (`fetchIcs`), `addIcsSubscription` | Read-only calendar subscriptions polled by the worker | **Replaced** by *Import .ics file* (one-time upload; same parser). Subscriptions removed. |
| 3 | Open-Meteo forecast + geocoding (`api.open-meteo.com`, `geocoding-api.open-meteo.com`) | `src/lib/weather/*`, `weather.refresh` job, household location search | Weather widget, briefing weather, location lookup | **Replaced** by weather from a Home Assistant `weather.*` entity on the LAN (optional). Without it the weather widget says so. Location is entered as coordinates (no lookup). |
| 4 | Web Push services (FCM / Mozilla autopush / Apple endpoints chosen by the browser) | `web-push` package, `src/lib/push/deliver.ts`, `push.deliver` job, service-worker push handler | Phone notifications when the app is closed | **Removed** (push services are internet-only). Replaced by in-app notifications (bell, live via local WebSocket) and spoken announcements on tablets. |
| 5 | Amazon Alexa (skill requests from Amazon, certificate download from `s3.amazonaws.com`, account linking redirects to `*.amazon.com`) | `src/lib/alexa/*`, `src/app/api/alexa/*`, `src/app/oauth/alexa/*` | Echo voice control | **Removed** (Alexa is cloud-only). |
| 6 | Anthropic Messages API (`api.anthropic.com`) | `@anthropic-ai/sdk`, `src/lib/assistant/*` | AI assistant | **Removed.** Existing chat rows are left in the database untouched (not deleted) and stay in the owner export. |
| 7 | Email (GoTrue SMTP: sign-up confirmation links) | `signUp` with `emailRedirectTo`, `/auth/confirm` | Address confirmation | **Replaced**: accounts are confirmed at creation (no mail server). Password reset by a household admin in the app instead of email links. |
| 8 | Home Assistant REST API | `src/lib/smarthome/*` | Smart-home panel | **Local** (LAN address of Home Assistant). Kept. |
| 9 | Supabase (Postgres, Auth, PostgREST, Realtime, Storage) | everywhere | Database, login, live updates, files | **Local**: self-hosted containers on the mini PC (Docker Compose). Previously could be Supabase Cloud. |
| 10 | Next.js telemetry | Next CLI | Anonymous usage telemetry during build/dev | **Disabled** (`NEXT_TELEMETRY_DISABLED=1` in image and compose). |
| 11 | Supabase CLI telemetry | `supabase` dev dependency | Dev-only | **Build-time only**; not shipped. Production migrations run with `psql`, not the CLI. |
| 12 | `sharp` / image optimizer | Next.js | Not used (no `next/image` remote patterns) | **Local** (no network). |

## Runtime: browsers and tablets

| # | Dependency | Where | Disposition |
|---|---|---|---|
| 13 | Fonts | `@fontsource-variable/inter`, `@fontsource-variable/fraunces` (bundled `.woff2`) | **Local**. No Google Fonts or `next/font/google`. |
| 14 | Icons | `lucide-react` (SVG in bundle), PWA icons in `public/pwa` | **Local**. |
| 15 | Browser speech recognition (`webkitSpeechRecognition`) | `src/components/voice/voice-panel.tsx` | Chrome/WebView sends audio to Google. **Removed**; typed commands stay, and the Android app's recognizer is forced to on-device mode (`EXTRA_PREFER_OFFLINE`). |
| 16 | Browser text-to-speech (`speechSynthesis`) | announcements, briefing, voice replies | Uses the tablet's TTS engine. Some voices are network voices; **Local** by restricting to voices with `localService === true`. On Fully Kiosk, Fully's own `textToSpeech` (device engine) is used. |
| 17 | WebRTC STUN/TURN | `NEXT_PUBLIC_ICE_SERVERS` (empty by default) | **Local**: intercom calls use LAN host candidates; no STUN/TURN configured. Documented not to add public STUN servers. |
| 18 | Content-Security-Policy external origins | `src/proxy.ts` (`form-action https://accounts.google.com` and Alexa origins) | **Removed**; CSP allows only the app origin and the local API origin. |
| 19 | Service worker | `public/sw.js` | **Local** (caches only same-origin files). |
| 20 | Fully Kiosk "Auto Reload on Internet Reconnect" | tablet setting | Pings 8.8.8.8 every 10 s. **Must stay off**; use *Auto Reload on Network Reconnect* instead (documented). |
| 21 | Android time (`time.android.com` NTP) | tablets | **Replaced**: router hands out the mini PC as NTP server; displays also correct their on-screen clock from the server's time in each heartbeat. |
| 22 | Fully Kiosk license check / Fully Cloud | tablet app | PLUS license is activated once during setup (before the network is isolated). Fully Cloud EMM is not used. |

## Build and installation (internet only on the build machine)

| # | Dependency | Disposition |
|---|---|---|
| 23 | npm registry (`pnpm install`) | **Build-time only**. Images are built on a connected machine and shipped in a signed bundle. |
| 24 | Docker Hub / ECR images (postgres, gotrue, postgrest, realtime, storage-api, caddy, dnsmasq, chrony, node) | **Build-time only**: `docker save` into the bundle; `docker load` on the server. |
| 25 | Debian/Ubuntu apt mirrors | Server needs Docker Engine + Compose plugin; the guide covers installing them from `.deb` files carried on USB. |
| 26 | Gradle/Maven, Android SDK (`dl.google.com`) | **Build-time only** for the optional Family Hub Android app. Tablets get an APK file. |
| 27 | GitHub Actions CI | Development only; not part of the deployment. |

## Data that could leave the network: none

After the changes there is no code path that contacts a host other than: the server itself, the Home Assistant address an admin enters, and tablets' Fully Remote Admin addresses an admin enters (all on the LAN). `tests/offline/` proves this by running the stack on a Docker network with no route out and failing on any request to another host.

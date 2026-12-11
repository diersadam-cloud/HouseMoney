# Integrations

Each integration reports honestly. Its status becomes `connected` only after a real request succeeds, and every check writes a health row (Settings → Integrations & health).

Family Hub runs on an isolated home network with no internet (see OFFLINE_INSTALL.md and OFFLINE_AUDIT.md). Every integration talks only to devices on that network.

| Integration | Status | Needs |
|---|---|---|
| Home Assistant (smart home + weather) | Tested against a local test double; a real Home Assistant has not been verified | Home Assistant on the LAN and a long-lived access token |
| Fully Kiosk Browser (tablets) | JavaScript interface and Remote Admin REST tested against test doubles built from Fully's documentation; real tablets not yet verified | Fully PLUS license; JavaScript Interface + Remote Admin enabled (OFFLINE_INSTALL.md §7) |
| Calendar import | Tested (`.ics` files) | — |
| Intercom | Tested on one network | — |
| **Removed** (need the internet): Google Calendar, online ICS subscriptions, Open-Meteo weather, Web Push, Amazon Alexa, AI assistant | — | — |

## Importing calendars (.ics files)
Online calendar subscriptions need the internet, so they were removed. *Settings → Integrations → Import a calendar file* reads an `.ics` file (up to 5 MB) into a new or existing local calendar. Re-importing an updated file updates the same events (matched by UID) instead of duplicating them.

## Home Assistant (admin)
1. In Home Assistant, open your profile → **Security** → **Long-lived access tokens** → **Create token**. Copy it.
2. In Family Hub, open **Smart home** → **Set up**. Enter the address *as the Family Hub server reaches it* (for example `http://homeassistant.local:8123` or `http://192.168.1.20:8123`) and paste the token. Family Hub calls `GET /api/` and saves nothing unless Home Assistant answers `API running.`
3. **Add devices** lists every entity; choose the ones the family should see. Lights, switches, fans, scenes, scripts, locks, covers, thermostats, media players and sensors are supported. Locks and covers start as adults only.

How it works: the URL and token are encrypted together in `integration_secrets` (AES-256-GCM). Pages read states with `GET /api/states`; buttons call `POST /api/services/<domain>/<service>` for one allowed operation (`src/lib/smarthome/ops.ts`). Every control is audited. The hourly `health.check_all` job calls `GET /api/` and records the real result. If Home Assistant can't be reached, the page shows the last state seen and disables the buttons.

Notes: private network addresses are allowed here (unlike ICS feeds) because Home Assistant normally lives on the home network; only admins can set the address. Removing the connection deletes the token and the device list; also delete the token in Home Assistant.

## Weather (from Home Assistant)
Weather comes from a `weather.*` entity in Home Assistant on the LAN (the first one found, or the one set as `weatherEntity` in household settings). The worker reads its current state and `weather.get_forecasts` (daily) every 30 minutes into `weather_cache`; the dashboard and briefing read the cache. Use a local weather source in Home Assistant (e.g. a personal weather station); cloud weather integrations can't work offline. Without Home Assistant the weather widget says so.

## Intercom
Calls between rooms are peer-to-peer WebRTC on the home network (host candidates). Leave `NEXT_PUBLIC_ICE_SERVERS` empty; public STUN/TURN servers are on the internet.

## Fully Kiosk Browser (wall tablets)
Two independent paths, both from Fully's own documentation (JavaScript Interface and REST API pages):
- **On the tablet** (`src/lib/devices/fully.ts`): when the display page runs inside Fully with *Enable JavaScript Interface* on, the device agent uses `window.fully` for volume (`setAudioVolume`, media and TTS streams), brightness (`setScreenBrightness`, 0–255), screen on/off (`turnScreenOn`/`turnScreenOff`), `restartApp`, `reboot` (rooted, provisioned tablets only), text-to-speech (`textToSpeech`, completion via `bind('ttsUtteranceDone')`), and telemetry (battery, charging, screen state, IP, Android and Fully versions, kiosk lock). Fully has no mute call, so mute stores the level and sets 0. The volume and brightness policy is re-applied every minute.
- **From the server** (`src/lib/devices/fully-remote.ts`): Remote Admin REST at `http://<tablet>:2323/<command>?type=json`, authenticated with an API token (`Authorization: Bearer`, Fully 62+) or the Remote Admin password. Used for *Check now* (`getDeviceInfo`), `screenOn`, `screenOff`, `loadStartUrl`, `restartApp`, `toForeground`, `rebootDevice`. The credential is encrypted (AAD `fully:<device id>`) in `device_remote_admin`, which admins can read only without the ciphertext column. The worker checks every configured tablet every 5 minutes (`devices.fully_poll`).

Verification status: both paths are tested against test doubles (`tests/fixtures/fake-fully.ts`) that follow the documented method names and endpoints. Value scales the docs don't state (brightness range, `getAudioVolume` units) and the `getDeviceInfo` field names are read tolerantly. **Check on a real tablet.**

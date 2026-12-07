# Integrations

Each integration reports honestly. Its status becomes `connected` only after a real request succeeds, and every check writes a health row (Settings → Integrations & health).

| Integration | Status | Needs |
|---|---|---|
| ICS / webcal feeds (read-only) | Tested with fixtures; live verification pending | Nothing — the server needs outbound HTTPS |
| Google Calendar (two-way) | Tested against a fake API; live verification **blocked** | A Google Cloud OAuth client (owner action) |
| Open-Meteo weather + geocoding | Implemented; live verification pending | Outbound HTTPS to `api.open-meteo.com`, `geocoding-api.open-meteo.com`. No key. |
| Microsoft 365, CalDAV, Home Assistant, Gmail | Not started | — |

## Google Calendar setup (owner)
1. In Google Cloud Console, create (or choose) a project and enable the **Google Calendar API**.
2. Under OAuth consent screen, choose External (or Internal for Workspace). Add the scopes `.../auth/calendar.events`, `.../auth/calendar.calendarlist.readonly`, `openid` and `email`. While the app is in "Testing", add each family member's Google account as a test user.
3. Under Credentials, create an OAuth client ID of type **Web application**. Add the authorized redirect URI `<NEXT_PUBLIC_APP_URL>/api/integrations/google/callback`.
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the app **and** the worker, then restart both.
5. Each person goes to Settings → Integrations → **Connect Google**, then chooses which calendars to add, who can see each one, and whether it's two-way.

How sync works:
- **Pull** runs every 15 minutes, or on demand with *Sync now*. Incremental sync tokens are used; HTTP 410 triggers a full resync. Recurring series, moved and cancelled instances, and deletions are all mirrored.
- **Push**: edits in Family Hub to a two-way calendar are pushed by the worker within a minute. Repeating synced events can be edited only as a whole series in Family Hub. Edit single occurrences in Google.
- Calendars where the person has only reader access are always read-only.
- When access is revoked or expires, the integration shows **Reconnect needed**.
- Disconnecting revokes the token at Google and removes Family Hub's copies. Google itself is unchanged.

## ICS feeds
Settings → Integrations → **Add a feed**. Paste an `https://` or `webcal://` link. Family Hub fetches and parses the feed immediately and saves nothing if that fails. The link is stored encrypted because private links contain tokens. Feeds refresh every 15 minutes.
- Supported: all-day and timed events, TZID (IANA names), UTC and floating times, RRULE (Family Hub's supported subset), EXDATE, RECURRENCE-ID overrides, STATUS:CANCELLED, DURATION.
- Not fully supported: rules such as BYSETPOS show only the first occurrence and are reported in the sync result. Non-IANA TZIDs fall back to the household time zone, with a warning.
- Blocked targets: private, loopback and link-local addresses; files over 5 MB.

## Weather
Set the household location (Settings → Household). Geocoding and forecasts come from Open-Meteo (no key, non-commercial terms; review their terms for your use). The forecast is cached and refreshed every 30 minutes. When the provider is unreachable, the dashboard shows "unavailable" or the age of the last forecast. It never invents data.

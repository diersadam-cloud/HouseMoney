# Integrations

Each integration reports honestly. Its status becomes `connected` only after a real request succeeds, and every check writes a health row (Settings → Integrations & health).

| Integration | Status | Needs |
|---|---|---|
| ICS / webcal feeds (read-only) | Tested with fixtures; live verification pending | Nothing — the server needs outbound HTTPS |
| Google Calendar (two-way) | Tested against a fake API; live verification **blocked** | A Google Cloud OAuth client (owner action) |
| Open-Meteo weather + geocoding | Implemented; live verification pending | Outbound HTTPS to `api.open-meteo.com`, `geocoding-api.open-meteo.com`. No key. |
| Intercom relay (STUN/TURN) | Optional; not configured. Same-network calls are tested | `NEXT_PUBLIC_ICE_SERVERS` (see below) |
| Amazon Alexa (Echo) skill | Tested with signed test requests and a local linking flow; live use **blocked** | A free Amazon developer account (owner) and Family Hub at a public HTTPS address (needs your approval) |
| Home Assistant (smart home) | Tested against a local test double; live verification **blocked** (no Home Assistant available here) | A Home Assistant install the Family Hub server can reach, and a long-lived access token (owner) |
| AI assistant (Claude) | Tool loop, confirmations and storage tested against a scripted test double; live use **blocked** (no API key here) | An Anthropic API key from the owner (`ANTHROPIC_API_KEY`); usage is billed to that key |
| Microsoft 365, CalDAV, Gmail | Not started | — |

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

## Intercom relay (optional)
Intercom calls are WebRTC audio sent directly between devices. Signalling (the SDP offer and answer) goes through the `intercom_calls` table and Supabase Realtime, so no extra service is needed on one network. To call across networks (a phone on mobile data, a second home), set `NEXT_PUBLIC_ICE_SERVERS` to a JSON array of RTCIceServer entries and rebuild the app (it is a public build-time variable):

```
NEXT_PUBLIC_ICE_SERVERS=[{"urls":"stun:stun.example.org:3478"},{"urls":"turn:turn.example.org:3478","username":"family","credential":"..."}]
```

Self-hosting `coturn` next to the app costs nothing extra. Hosted TURN services may charge. Choose one and approve it before it is added. A TURN credential placed here is visible to signed-in browsers, so use a credential limited to TURN, never a password used anywhere else. Live verification across networks is **blocked** until a relay is configured.

## AI assistant (owner)
The assistant is off until the server has an Anthropic API key. Adding one starts paid usage on that key, so only the owner should decide to.
1. Create an API key in the Claude Console (console.anthropic.com → API keys). Set a monthly spend limit there.
2. Put it in the server's environment as `ANTHROPIC_API_KEY` (never in a `NEXT_PUBLIC_` variable) and restart the app.
3. Optional: `ASSISTANT_MODEL` (default `claude-opus-5-5`), `ASSISTANT_EFFORT` (default `medium`; `low` is cheaper and faster for simple questions), `ASSISTANT_DAILY_REQUESTS` (default 150 model requests per household per day).

How it works: `src/lib/assistant/loop.ts` runs a manual Messages API tool loop. Read tools (calendar, meals, lists, chores, documents, house jobs) run straight away as the signed-in person, so RLS and permissions apply. Write tools (add list items, create event, mark a chore, announce) stop the loop and the app asks *Should I go ahead?*; nothing changes without a yes, and confirmed actions are audited. Requests use adaptive thinking at the configured effort, prompt caching, and the server-side refusal fallback (`fallbacks: "default"`). Conversations are stored verbatim (append-only) per person and are private to them. Each model request counts against the household's daily cap (`assistant_usage`, visible to admins).

Privacy: messages and the household details the tools return are sent to Anthropic to generate replies. Displays can't use the assistant.


1. In Home Assistant, open your profile → **Security** → **Long-lived access tokens** → **Create token**. Copy it.
2. In Family Hub, open **Smart home** → **Set up**. Enter the address *as the Family Hub server reaches it* (for example `http://homeassistant.local:8123` or `http://192.168.1.20:8123`) and paste the token. Family Hub calls `GET /api/` and saves nothing unless Home Assistant answers `API running.`
3. **Add devices** lists every entity; choose the ones the family should see. Lights, switches, fans, scenes, scripts, locks, covers, thermostats, media players and sensors are supported. Locks and covers start as adults only.

How it works: the URL and token are encrypted together in `integration_secrets` (AES-256-GCM). Pages read states with `GET /api/states`; buttons call `POST /api/services/<domain>/<service>` for one allowed operation (`src/lib/smarthome/ops.ts`). Every control is audited. The hourly `health.check_all` job calls `GET /api/` and records the real result. If Home Assistant can't be reached, the page shows the last state seen and disables the buttons.

Notes: private network addresses are allowed here (unlike ICS feeds) because Home Assistant normally lives on the home network; only admins can set the address. If Family Hub is hosted outside your home, Home Assistant must be reachable from there (e.g. Nabu Casa remote URL). Removing the connection deletes the token and the device list; also delete the token in Home Assistant.

## Amazon Alexa (owner)
Talk to Family Hub from any Echo: "Alexa, ask Family Hub what's on today", "…what's for dinner", "…what's on the grocery list", "…add milk to the grocery list", "…what chores do I have", "…I finished feed the dog", "…announce dinner is ready", "…tell the kitchen dinner is ready".

**What you need:** a free Amazon developer account, and Family Hub reachable at a public HTTPS address with a certificate from a trusted authority (Alexa can't reach a home network address). Publishing Family Hub publicly is your decision; nothing is exposed until you deploy it.

**Set up the skill** (developer.amazon.com → Alexa → Create skill):
1. Name *Family Hub*, type **Custom**, hosting **Provision your own**. Keep it in development; you don't need to publish it to the store for your own household's accounts.
2. *Interaction model → JSON editor:* paste `integrations/alexa/interaction-model.en-US.json`, then Save and Build.
3. *Endpoint:* HTTPS, `https://YOUR-HOST/api/alexa`, certificate type "My development endpoint has a certificate from a trusted certificate authority".
4. *Account linking:* turn it on; **Auth Code Grant**; Web Authorization URI `https://YOUR-HOST/oauth/alexa/authorize`; Access Token URI `https://YOUR-HOST/api/alexa/token`; choose a Client ID and a long random Client Secret; Client Authentication Scheme **HTTP Basic**; scope `family`.
5. Put these in Family Hub's environment and restart: `ALEXA_CLIENT_ID`, `ALEXA_CLIENT_SECRET` (the values you chose), `ALEXA_SKILL_ID` (the skill's ID, `amzn1.ask.skill…`), and `ALEXA_REDIRECT_URIS` (the *Alexa Redirect URLs* the account-linking page lists, comma-separated).
6. In the Alexa app on each person's phone: *More → Skills → Your Skills → Dev* → Family Hub → **Enable** and sign in. Each Echo acts as the person who linked it, with their permissions. Linked accounts appear (and can be unlinked) in Settings → Integrations.

**Privacy and security:** every request is checked as Amazon requires: certificate URL, certificate chain to a trusted root, signature over the request, fresh timestamp and the skill ID. Unsigned or altered requests are refused. Tokens are stored only as hashes; access tokens last one hour and refresh tokens rotate. Echos sit in shared rooms, so Alexa only reads shared calendars (and adults-only ones for adults), and never reads private events or private calendars.

**What Amazon doesn't allow:** a skill can't make an Echo speak on its own (only in reply to someone talking to it), can't change an Echo's volume, and can't be an announcement target. Use the wall displays for spoken announcements.


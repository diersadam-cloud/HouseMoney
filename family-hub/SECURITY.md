# Security

## Offline home network
- No internet: the router's WAN port is unplugged, and the database and API containers sit on a Docker `internal` network with no route out. Only the gateway, app and worker join the LAN bridge, to reach tablets and Home Assistant. The acceptance tests prove isolation (`deploy/offline/scripts/check-isolation.sh`) and record every browser request (all must go to `familyhub.home.arpa`).
- HTTPS everywhere on the LAN with a household certificate authority (`scripts/make-certs.sh`). The CA private key belongs on an offline USB stick. Plain HTTP serves only `/ca.crt` and redirects everything else.
- Secrets are generated per installation by `setup.sh` (`.env`, mode 600). The app and worker get `.env.app`, which has no database password. Images contain no installation-specific values.
- Updates are signed (`ssh-keygen -Y sign`, namespace `familyhub-bundle`). `install.sh` verifies the signature against `allowed_signers` and every file's SHA-256 before loading anything.
- Backups are encrypted with `age` to a public key; the server can't decrypt its own backups. The private key lives off the server.
- Fully Kiosk's JavaScript Interface gives the page device control (and, per Fully's docs, file access). Fully's URL whitelist must contain only `https://familyhub.home.arpa/*`. Fully Remote Admin credentials (API token or password) are encrypted server-side and never readable via the API; the REST calls go to LAN addresses an admin enters.
- Tablet clocks: Family Hub corrects on-screen times from the server and shows skew to admins, so an unsynchronised tablet can't mislead the family about reminders.
- Errors from browsers and tablets are accepted only from signed-in people and paired displays, rate-limited, de-duplicated, and readable only by owners/admins.

## Threat model (household app)
Assets: family schedules (including children's), locations, contact details, connected-account tokens. Adversaries: other households, the internet at large, a child or guest using a shared wall display, a stolen or left-behind display, and a malicious calendar feed.

## Controls
**Authorization**
- Postgres RLS on every table, plus column-level grants. `auto_expose_new_tables = false`.
- Cross-household isolation, role limits, private and adults-only calendars, private events and display restrictions are all covered by `tests/db/permissions.test.ts`.
- Owner and admin can't be restricted. There is exactly one owner, and owners can't demote themselves. Ownership moves only via `transfer_ownership`.

**Shared displays**
- Each display has its own auth user (random 36-byte password, never stored or shown). Revoking deletes that user, which immediately invalidates its refresh tokens. A revoked display that still holds an access token is sent to `/pair`, and its JWT can't reach data because `my_context` returns nothing.
- Display accounts can never become members (`block_device_member_login` trigger).
- Pairing codes have 8 characters from a 32-symbol alphabet (~40 bits), expire after 15 minutes and work once. Only the hash is stored. Claims are rate-limited (10 per 15 min per IP).
- Profile switching: adults need a PIN. PINs are hashed. After 5 failures the account locks for 5 minutes, on top of a rate limit of 20 per 5 min per display. Each display has a maximum role. Sessions last 10 minutes for adults and 60 otherwise, and the display returns to the shared view after 3 minutes idle. Tokens are httpOnly, SameSite=strict cookies, and only their hash is stored.
- Sensitive notifications are hidden from non-adults and from displays without a profile.

**Secrets**
- OAuth tokens and ICS feed URLs are AES-256-GCM encrypted with `TOKEN_ENCRYPTION_KEY`. The associated data binds each ciphertext to its integration id. The secret tables have no API grants.
- The OAuth flow uses PKCE and a single-use state, deleted on first use, bound to the starting login, with a 10-minute expiry. It requests minimal scopes (`calendar.events`, `calendar.calendarlist.readonly`, `openid email`). Tokens are revoked at Google on disconnect.
- The service-role key is used only server-side (worker, pairing, integration storage) and is never sent to browsers.
- `/api/worker/tick` requires a bearer secret, compared in constant time.

**Web**
- CSP uses a per-request nonce with `strict-dynamic` and `frame-ancestors 'none'`. Responses set nosniff, a strict referrer policy, COOP and Permissions-Policy, plus HSTS in production. Every response is `no-store`, and pages carry `noindex`.
- Server actions rely on Next.js origin checks. Cookie-authenticated route handlers check that Origin matches Host.
- ICS fetching rejects private, loopback and link-local addresses and non-http(s) schemes, caps feeds at 5 MB and times out after 20 s.
- The service worker never caches household pages.

**Data protection**
- Removing a member deactivates them rather than deleting them. Disconnecting an integration removes only Family Hub's synced copies, and only after typed confirmation.
- Cleanup jobs delete operational data only: old job rows, expired states and pairings, health and sync-run history, expired notifications.
- Owners can export all household data at any time (`/api/export`).

## Guest passes
- A pass is a 192-bit random token shown once; only its SHA-256 hash is stored. The guest page hashes the link's token and asks a service-role function for that pass. It returns only the chosen sections, and nothing once the pass has expired (at most 7 days) or been turned off.
- No private events, and no adults-only calendars. The page is rate-limited, not indexed, and creating or revoking a pass is audited. In the app, the Wi-Fi password and contacts are adults-only.

## Voice
- Commands run as the display or the signed-in profile, through RLS and the same permission checks as the screen. Private events are never read aloud; unlocking or opening by voice is refused.
- Family Hub does not record audio. Speech-to-text is done by the browser or Android speech service, which may send audio to its provider; this is stated in the voice panel and the user guide. The Android app asks for the microphone permission only when Voice is first used.

## Files (documents)
- The `household-files` bucket is private with no Storage policies for API roles, so browsers can't list, read or write it directly. Uploads go through a server action that checks permissions (RLS on `documents`), decides the type from the file's first bytes (PDF/JPEG/PNG/WebP only; SVG and HTML refused), and stores it under a random key, never the user's file name.
- Photos (and photos attached to documents) are re-written without EXIF/GPS, XMP, IPTC, comments and PNG text chunks before they are stored. Photo rows are created only by the server after a successful upload, and photos are served by `/api/photos/<id>` after an RLS check.
- Downloads go through `/api/documents/<id>`, which reads the row as the caller (RLS) before streaming the file with `nosniff`, a sandboxing CSP and `private, no-store`.

## Smart home (Home Assistant)
- The address and long-lived token are encrypted together; the token is never sent to a browser or included in the export. Only admins (`integrations:manage`) can connect or choose devices.
- Only operations listed in `src/lib/smarthome/ops.ts` can be sent, one entity at a time; the entity must be visible to the caller under RLS. Unlocking and opening covers need an adult, whatever the entity's setting, and unlocking asks for confirmation. Adults-only entities are invisible to children and to displays without an adult profile. Every control is audited.
- Requests go only to the configured base URL (redirects refused, 10 s timeout). Private addresses are allowed for this integration because Home Assistant normally runs on the home network; that is why only admins may set it.

## Intercom
- Rooms are only the household's own paired, unrevoked displays; targets are validated in SQL.
- Drop in is off by default per display. It needs an adult acting member (a display without an adult PIN profile can't drop in) and is audited.
- Call signalling rows are readable only by the two participants (and `intercom:manage`). Exports omit SDP because it contains network addresses.
- Media is peer-to-peer (DTLS-SRTP), and nothing is recorded. The microphone is used only during a call, and the browser shows its usual indicator.

## Known limitations
- Rate limits live in process memory. Use a shared store when running several app instances.
- Pairing and PIN brute-force protection relies on rate limits plus short expiry, not CAPTCHA.
- A profile-session token is only honoured together with the session of the display that created it. SQL matches its hash, the device id, expiry and `ended_at`, so a copied token is useless elsewhere.
- No independent security review has been done yet (Phase 6).

## Reporting
Report vulnerabilities privately to the household owner or repository owner. Don't open a public issue.

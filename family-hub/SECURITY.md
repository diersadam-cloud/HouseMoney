# Security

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

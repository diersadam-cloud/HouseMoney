# Data & privacy

This describes what the implementation actually does. The public privacy notice (`/privacy`) is a **review draft** that mirrors this document and must be reviewed by counsel before launch.

## Data inventory

| Data | Where | Who can read | Retention (implemented) |
| --- | --- | --- | --- |
| Calculator inputs/results | Browser memory only | Nobody else; never sent, logged, or put in URLs | Gone when the tab closes |
| Homepage teaser → affordability handoff | `sessionStorage` key `hm:affordability-teaser`, read once and deleted | Browser only | Until read or tab closes |
| Measurement dedupe flags | `sessionStorage` keys `hm:m:*` (no values) | Browser only | Tab lifetime |
| Newsletter subscriber (email, status, consent version, source page category, timestamps) | `newsletter_subscribers` | Owners (`subscribers.view`) | Unconfirmed: deleted after 30 days. Otherwise while subscribed; after unsubscribe the row is kept (status + consent history) |
| Consent evidence (event, consent text + version, purpose, source, time) | `consent_events` (append-only) | Owners | With the subscriber row; unconfirmed requests deleted after 30 days |
| Confirmation/unsubscribe tokens | `subscription_tokens` — **SHA-256 hashes only** | Service role | Deleted 30 days after expiry (confirm: 48 h; unsubscribe: 400 days) |
| Suppression list | `suppression_records` — SHA-256 of normalized email, reason | Owners | Indefinite (needed to honor opt-outs) |
| Email jobs | `email_outbox` (payload contains one-time links) | Owners see metadata, never payloads | Payload scrubbed when sent/cancelled; rows deleted after 90 days in a final state. *Failed* rows keep the payload until requeued or deleted at 90 days |
| Advertiser inquiries (business contact + message) | `advertiser_inquiries` | Owners, editors | 24 months (setting `retention.inquiry_months`), except while `in_progress` |
| Sponsorship records, creative, approvals, documents, dissemination dates | `sponsors`, `campaigns`, `creative_revisions`, `placements`, `campaign_documents`, `private-files` bucket | Owners/editors (view), owners (manage) | ≥ 24 months after last dissemination (configurable up to 240); legal hold blocks deletion. Deletion is a manual, logged operator action |
| Aggregate analytics | `aggregate_analytics(day, metric, dimension, count)` | Staff | Indefinite (no personal data) |
| Rate-limit counters | `rate_limit_hits` keyed by HMAC(IP, purpose) or SHA-256(email) prefix | Service role | ~2 days |
| Staff accounts | Supabase Auth + `staff_members` | Staff | Until removed by an owner |
| Audit history | `audit_events` (actor id, action, target, revision, time; no form contents or secrets) | Owners | Indefinite; export periodically |
| Hosting/request logs | Vercel (platform) | Operator | Per platform settings — **verify** |
| Database backups | Supabase | Operator | Per plan — **verify** |

Application logs use an allowlist of metadata keys (`src/lib/log.ts`); emails, tokens, form bodies, and financial values are dropped even if passed by mistake (unit-tested).

## Measurement definitions

| Metric | Counts | Dimension |
| --- | --- | --- |
| `content_view` | A guide/episode page loaded with JavaScript, once per page per tab | `article:<slug>` / `video:<slug>` |
| `calculator_started` | First input change, once per calculator per tab | calculator name |
| `calculator_completed` | Valid result on screen 2 s after the latest edit, once per tab | calculator name |
| `newsletter_confirmed` | Successful confirmation (server-side) | — |
| `inquiry_submitted` | Inquiry saved (server-side) | — |
| `placement_rendered` | Page with the sponsor unit loaded, once per placement per tab. **Not a viewable impression.** | placement id |
| `placement_clicked` | Sponsored redirect, ≤ 5 per network per placement per hour | placement id |
| `campaign_arrival` | Arrival with an **allowlisted** `?hm=` / `utm_campaign` id (staff-managed list) | campaign id |

Rules: same-origin POST only; JSON ≤ 512 bytes; strict per-metric dimension patterns; bot-like user agents dropped; `Sec-GPC: 1` / `DNT: 1` requests dropped server-side and never sent client-side; 120 requests/min per network. No IP, user agent, URL, referrer, query string, cookie, or identifier is stored. Campaign query parameters are removed from the address bar after reading. Session replay, autocapture, third-party analytics, and ad pixels are not used.

Limitations shown in Reports: one person can count multiple times across tabs/days; JavaScript-disabled visits aren't counted; counts are directional, not audited.

## Global Privacy Control & optional tracking

GPC and DNT disable measurement beacons entirely. There is no optional tracking to enable in V1, no targeted advertising, and no cross-site profiling. YouTube loads only after a click, from `youtube-nocookie.com`.

## Requests (access, correction, deletion, export)

Handled manually by an owner (documented procedure, no self-service in V1):

1. Verify the requester controls the email address (reply from it).
2. **Access/export:** Subscribers → Export CSV (audited) and filter to the address; include consent events (SQL in OPERATIONS.md).
3. **Deletion:** delete the subscriber row and its consent events; keep the hashed suppression entry if they asked to stop email (explain this). Inquiry deletion: delete the row.
4. Record the request and completion date outside the database (ticket/email).
5. Backups age out per the provider's schedule; note this in the response.

## Processors (to confirm before launch)

Supabase (database, auth, storage), Vercel (hosting/logs), Resend (email delivery), optionally Cloudflare Turnstile (bot check, if enabled). Execute data-processing agreements and record hosting regions. House Money's integrations and data are separate from any other business.

## Financial-data safeguards

The site does not collect financial information from consumers: calculator data never reaches the server, and there are no applications, accounts, or saved profiles. Whether any GLBA/Safeguards obligations apply to the operator is a question for counsel (see LAUNCH_READINESS.md).

# Architecture

One modular Next.js application backed by Supabase. No separate CMS, search service, CDN, or analytics product.

```
Browser ──► Next.js (App Router, Node runtime)
              ├─ proxy.ts: CSP nonce + security headers; refreshes staff session cookie on /admin only
              ├─ Public pages (server-rendered per request; read published snapshots with the anon key)
              ├─ Calculators (client components → pure TS engine; no network)
              ├─ Server actions / route handlers (validation, rate limits, auth)
              └─ Worker endpoint /api/jobs/outbox (bearer secret; cron every minute)
                     │
                     ▼
            Supabase: Postgres (RLS + SQL functions) · Auth (password + TOTP MFA) · Storage
                     │
                     ▼
            Resend (email) via small adapter; local JSON mail sink in development
```

## Stack (pinned in `package.json`, lockfile committed)

Next.js 16.4.5 · React 19.2.9 · TypeScript 6.0.3 (strict, `noUncheckedIndexedAccess`) · Tailwind CSS 4.3.4 · Radix UI 1.8.1 primitives in shadcn-style components · Supabase JS 2.119.0 / SSR 0.12.7 · Supabase CLI 2.122.1 (local Postgres 17) · Zod 4.6.7 · decimal.js 10.6.0 · Resend 6.37.0 · marked 18.1.3 + sanitize-html 2.18.1 · Vitest 4.1.12 · Playwright 1.63.0 · axe-core/playwright 4.14.0 · Fonts: Fraunces + Inter (Fontsource, SIL OFL 1.1, self-hosted).

Versions were chosen from releases at least two weeks old; TypeScript 7 (new native compiler) and Supabase CLI 3 were deliberately not adopted yet.

## Source layout

```
src/
  app/(site)/…           public routes          app/admin/(auth)  sign-in, MFA, password
  app/admin/(console)/…  staff dashboard         app/api/…         metrics, worker, health, one-click unsubscribe
  app/go/[id]            sponsored-link redirect app/sitemap.ts, robots.ts, opengraph-image.tsx
  components/            ui/ (design system), site/, calculators/, forms/, admin/, advertising/
  config/                business.ts (validated identity facts), site.ts
  lib/                   env.ts, log.ts, supabase/{server,public,system}.ts, security/, email/
  modules/
    calculators/engine   framework-free financial engine (+ assumptions/)
    content/             markdown sanitizer, public queries, admin actions, video/sources parsing
    subscriptions/       newsletter actions + consent text
    advertising/         placements, inquiry + sponsorship actions
    staff/               session/authorization, auth actions, staff + ops actions
supabase/migrations/     SQL schema, RLS, functions, storage policies, seed snapshot
scripts/                 bootstrap owner, import starter drafts, demo seed, worker, drills, scans
content/starter/         six starter guides (imported as drafts)
tests/{unit,db,e2e}/
```

## Rendering and caching

- Every page reads request headers in the root layout so each response gets a fresh CSP nonce; pages are therefore rendered per request.
- Published content is **not** stored in Next's data cache. Each request reads the `published_content` snapshot (indexed, small). This removes any chance of serving an unpublished page from a stale cache; publish/unpublish additionally call `revalidatePath`.
- Next sends `Cache-Control: private, no-cache, no-store` for dynamic pages. `/admin`, `/api`, `/unsubscribe`, `/newsletter` are forced to `no-store`; `/admin` also gets `X-Robots-Tag: noindex`.
- Draft previews are under `/admin` (authenticated, `no-store`); `noindex` is not relied on for protection.

## Data access model

Three server-only Supabase clients:

| Client | Credentials | Used for |
| --- | --- | --- |
| `publicClient()` | publishable (anon) key, no session | published snapshots, topics, approved assumptions, live placements |
| `createUserClient()` | publishable key + the caller's session cookies | **every staff operation** — RLS and SQL permission checks run as the caller |
| `systemClient()` | secret (service-role) key | the scoped system tasks listed below only |

### Privileged operations (complete list; enforced by `tests/unit/architecture.test.ts`)

| Module | Why it needs the service role |
| --- | --- |
| `lib/security/rate-limit.ts` | `system_rate_limit` (shared counters across instances) |
| `modules/subscriptions/actions.ts` | newsletter request/confirm/unsubscribe via `system_newsletter_*` |
| `modules/advertising/inquiry-actions.ts` | `system_submit_inquiry`, metric |
| `lib/email/outbox.ts` | claim/precheck/mark outbox jobs |
| `app/api/metrics`, `app/go/[id]` | `system_record_metric`, approved destination lookup |
| `app/api/jobs/outbox` | retention sweep |
| `app/api/newsletter/unsubscribe` | RFC 8058 one-click unsubscribe |
| `modules/staff/auth-actions.ts` | staff password-recovery link (neutral response) |
| `modules/staff/staff-actions.ts` | Auth admin API: create invite link, ban/unban on revoke, delete MFA factors — **only after** the owner's own session passes `staff.manage`; membership itself is written as the owner through `staff_upsert_member` |

Public form endpoints never write tables directly; they call `system_*` SQL functions whose `EXECUTE` is granted only to `service_role`.

### Database authorization

- RLS is enabled on every table. `auto_expose_new_tables = false` and explicit `revoke`s mean anon/authenticated get **no** table privilege unless granted.
- Helpers in schema `private` (not exposed by the Data API): `has_permission(p)` requires (1) `auth.uid()`, (2) **JWT `aal = 'aal2'`**, (3) a **current** `staff_members` row with `active = true`, then maps the role/capabilities to a permission. Because it reads the table on every call, revocation takes effect immediately even for unexpired tokens.
- Roles: `owner`, `editor`, `reviewer`, plus explicit `can_publish` / `can_review`. `can_review` requires a recorded, verified qualification (CHECK constraint). Owner ≠ reviewer.
- Workflow and commercial state changes happen only in `SECURITY DEFINER` functions with `set search_path = ''`, explicit permission checks, and restricted `EXECUTE` grants. Column-level grants stop clients from inserting pre-approved states or spoofing authorship.
- Immutable by trigger: content revisions, source references, review decisions, assumption values, creative content, campaign documents, consent events, audit events.
- `published_content` has no write grants for app roles and a trigger that rejects writes except from the publication functions.
- Storage: `public-media` (PNG/JPEG/WebP, 5 MB, public read by URL, no listing for anon; editors upload `content/`, owners upload `creatives/`) and `private-files` (PDF/images, 10 MB; owners write, sponsor viewers read). No update/delete policies. Uploads are additionally validated by magic bytes server-side; SVG/HTML are rejected.

## Authentication

- Supabase Auth email/password, **invite-only** (`enable_signup = false`). TOTP MFA required for all staff operations.
- Server code never authorizes from `getSession()`; it calls `auth.getClaims()` (verifies the JWT) and then reads current membership.
- Before MFA (`aal1`) only `/admin/mfa` and `/admin/set-password` work; every other page redirects and the database denies every privileged call.
- Access tokens expire after **15 minutes** (`jwt_expiry = 900`); sessions time-box at 12 h and expire after 2 h inactivity (`[auth.sessions]` — a paid-plan feature on hosted Supabase; verify). Revocation = `active=false` (immediate DB denial) + Auth ban (blocks refresh and sign-in). Already-issued access tokens remain cryptographically valid until expiry but carry no data access.
- Invite/recovery links are generated with the Admin API and sent through the app's outbox; the confirm route exchanges the token hash server-side.

## Editorial workflow

`content_items` (identity) → `content_revisions` (immutable) → `review_decisions` (tied to an exact revision) → `published_content` (separate public snapshot). `content_publish` locks the item, checks the caller's `content.publish`, that the revision is current and its latest decision is `approved`, upserts the snapshot (copying sources, reviewer, corrections), updates status, and writes an audit event — in one transaction. Saves use optimistic concurrency (`HM409` edit conflict when the base revision is stale).

## Email outbox

`email_outbox` rows are created inside the same transaction as the business change. The worker claims due rows with `FOR UPDATE SKIP LOCKED`, calls `system_outbox_precheck` (re-validates subscriber status, subscription version, token validity, suppression) immediately before sending, sends with the row's idempotency key, then marks sent (scrubbing the payload) or failed (exponential backoff 2^n minutes, max 60 minutes; `failed` after `max_attempts`). If no provider is configured, jobs stay queued and attempts are not consumed. Requests also trigger an immediate `after()` run so confirmation emails don't wait for cron.

## Security headers

CSP with per-request nonce and `strict-dynamic`; `frame-ancestors 'none'`; `form-action 'self'`; `object-src 'none'`; YouTube embeds only from `youtube-nocookie.com` after a click. Also `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, COOP, restrictive `Permissions-Policy`, HSTS (production). `style-src` allows `'unsafe-inline'` for React style attributes (chart widths) — scripts do not.

CSRF: server actions rely on Next.js's built-in Origin/Host check; JSON route handlers check `Origin`; the worker uses a bearer secret; sponsored redirects are GET-only and read the destination from the database.

## Measurement

One first-party implementation: `navigator.sendBeacon` → `/api/metrics` → daily counters in `aggregate_analytics(day, metric, dimension)`. See `DATA_PRIVACY.md` for definitions.

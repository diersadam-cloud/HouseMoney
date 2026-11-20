# Test report

Run date: 2026-11-20 · Environment: Linux container, Node 22.23.5, pnpm 10.28.0, **real local Supabase stack** (Supabase CLI 2.122.1: Postgres 17, GoTrue, PostgREST, Storage, Kong via Docker) · Chromium from Playwright 1.63.0.

## Summary

| Check | Command | Result |
| --- | --- | --- |
| Lint | `pnpm lint` | ✅ 0 problems |
| Typecheck (strict) | `pnpm typecheck` | ✅ |
| Unit tests (engine, security helpers, parsing, architecture) | `pnpm test:unit` | ✅ **52 / 52** |
| Database security & workflow tests (real Postgres/PostgREST/Auth/Storage) | `pnpm test:db` | ✅ **47 / 47** |
| Browser tests against a production build | `pnpm build && pnpm test:e2e` | ✅ **40 / 40** (38 desktop 1440px + 2 mobile Pixel 7) |
| Production build | `pnpm build` | ✅ |
| Fresh-database migrations | `npx supabase db reset` | ✅ all 6 migrations apply cleanly |
| Persistence after restart | `supabase stop` → `supabase start` → seeded data present | ✅ |
| Dependency audit | `pnpm audit` | ✅ no known vulnerabilities |
| Secret scan (tracked files) | `pnpm scan:secrets` | ✅ |
| Palette contrast (WCAG AA) | `pnpm check:contrast` | ✅ 16 pairs |
| Lab performance | `pnpm lab:vitals` | ✅ see below (lab, not field) |
| Backup → isolated restore drill | `scripts/backup-restore-drill.sh` | ⚠️ data restored and verified; restore log had errors (see below) |

## Acceptance criteria → evidence

| Criterion | Evidence |
| --- | --- |
| Public routes and visible actions work, incl. empty/failure states | e2e: all 17 public routes return 200 with security headers; 404 for unknown guides; search results + empty state; video empty state shown on home before demo seed (manually inspected); form validation/error states in newsletter, inquiry, calculator tests |
| Calculator fixtures, edge cases, amortization, cash arithmetic | unit `calc-*.test.ts` (40 tests incl. oracle grid of 120 combos); e2e payment $1,798.65, $1,000.00, cash $49,000/$44,000, infeasible state, invalid input |
| Anonymous users can't read private records or bypass form controls | db `access-control`: 20 private tables unreadable by anon; direct inserts into subscribers/inquiries/consent/outbox rejected; all `system_*` functions denied; anon storage uploads denied. **Mutation check:** temporarily granting anon read on subscribers made the test fail, then pass after revert |
| Non-staff and pre-MFA staff can't use privileged operations | db: outsider and aal1-owner tests; e2e: password-only session redirected to MFA, wrong code rejected |
| Editors can't grant roles or bypass exact-revision approval | db: self-update/`staff_upsert_member` denied; publish of approved-then-edited revision → `HM409`, unapproved → `HM422`; reviewer can't approve own revision (even an owner+reviewer) |
| Editing published content leaves live snapshot unchanged | db + e2e (live page and search unchanged; private preview shows the edit) |
| Revoked staff lose access with a previously valid token | db: same client still holds an `aal2` token after revocation → `my_permissions` empty, reads empty, writes `42501`; banned account can't refresh or sign in |
| Newsletter confirmation, duplicates, unsubscribe, suppression, retries, provider failure | db `newsletter-outbox` (11 tests); e2e full flow via mail sink incl. List-Unsubscribe-Post header, link-scanner-safe confirm, neutral duplicate response; provider failure via real worker endpoint with a failing sink → `pending`, attempt 1, visible error, backoff scheduled |
| Sponsor creative disclosed; can't change calculator outputs | db `sponsorship` (live only when verified/approved/in window; suspension immediate; identity change resets verification; creative immutable; retention + legal hold); e2e "Sponsored by …" label adjacent + `rel=sponsored` + `/go/` redirect; no sponsor units on calculator pages; unit architecture test (engine/calculator components have no advertising imports) |
| Drafts and private sessions never leak through caches or search | db/e2e draft search; `/admin` responses `no-store` + `noindex`; anonymous preview → login; published content not cached in Next's data cache (ARCHITECTURE.md) |
| No financial inputs reach telemetry or server persistence | e2e intercepts all same-origin requests **and** in-page `sendBeacon` bodies while entering a loan: no amounts in any request, URL, or beacon; beacons contain only `{metric, dimension}`; server rejects non-allowlisted dimensions (manual curl: `400`) |
| Fresh migrations, persistence after restart, production build, scans | table above |
| Mobile, keyboard, print, key accessibility journeys | e2e (Pixel 7): no horizontal overflow on 10 pages; **axe-core WCAG 2.0/2.1/2.2 A/AA: zero serious/critical violations** on 10 pages; skip link and mobile menu by keyboard (Escape returns focus); print-media report shows inputs, results, assumptions, engine version, limitations, hides site chrome. Screenshots inspected at 375 px and 1440 px |

## Browser test list (40)

Calculators (8): payment fixture + telemetry check · zero interest · invalid input error · down-payment sync · cash-to-close fixture · affordability infeasible · print report · no sponsor content in calculators.
Public flows (24): 17 route/header checks · 404 · search + empty state · sponsor label/redirect · click-to-load video (no YouTube requests before click) · newsletter end-to-end · unsubscribe by email · advertiser inquiry.
Staff (6): anonymous redirect + no-store/noindex + export 403 · MFA required · generic login error · draft edit isolation + private preview · editor permission boundaries · owner audit/settings/reports.
Mobile (2): overflow + axe on 10 pages · keyboard skip link/menu.

## Defects found by testing and fixed

1. `system_outbox_precheck` — PL/pgSQL variable `reason` collided with column `suppression_records.reason`; **every confirmation email would have errored**. Renamed; covered by db test.
2. Money inputs swapped formatted/raw text on focus, causing concatenated values when replacing text. Now one displayed value, normalized on blur.
3. React 19 resets forms after server actions → visitors (and editors with unsaved drafts) lost input on validation errors. All forms now submit without the reset; no-JS fallback kept.
4. A constant exported from a `"use server"` module broke `/advertise` (500). Moved to a plain module.
5. Radix slider thumbs lacked accessible names (axe `aria-input-field-name`). Fixed.
6. Email auth provider was disabled entirely by config; staff sign-in failed. Self-signup remains disabled globally.
7. Brand teal on off-white measured 4.36:1 for text; links on that background use a darker teal (6.3:1).

## Lab performance (Playwright, mobile 390×844, 4× CPU slowdown, 150 ms RTT / 1.6 Mbps)

| Page | LCP | CLS | Keystroke latency (after hydration) |
| --- | --- | --- | --- |
| `/` | 0.73 s | 0.002 | 32 ms |
| `/tools/mortgage-payment` | 0.67 s | 0.000 | 96 ms |
| `/tools/affordability` | 0.62 s | 0.000 | 64 ms |
| `/learn/what-your-mortgage-payment-includes` | 0.65 s | 0.000 | — |

These are **lab** numbers against a local production build and local database. An earlier run that tapped an input *during* hydration measured 440–500 ms for that first interaction under 4× CPU throttling. Field p75 LCP/INP/CLS require real traffic and a RUM source; none is collected in V1.

## Backup/restore drill (local)

`pg_dump` of `public, private, auth, storage` → new isolated database → `pg_restore --clean --if-exists`. Row counts matched for all 16 key tables (e.g. 180 audit events, 24 revisions). The restore log contained **84 errors** — Supabase-managed `storage` schema absent in a bare database, default-privilege changes not permitted, and drop-phase noise. Conclusion: data is recoverable, but a clean production restore must target a new Supabase project. **Not tested against production.**

## Blocked or not performed

- **Source verification for starter guides**: consumerfinance.gov / ecfr.gov / law.cornell.edu were unreachable from this environment (DNS blocked). All citations are flagged as open review items.
- **Real email delivery** (Resend): no API key or verified domain. The workflow was tested with the local sink and a forced-failure sink.
- **Docker image build** and **Vercel deployment**: configuration written, not executed.
- **Production restore test**, **uptime/monitoring integration**, **field Core Web Vitals**: require production infrastructure/traffic.
- **Screen-reader testing** with VoiceOver/NVDA and manual 200% zoom pass: not performed (automated axe + keyboard tests only).
- **Independent security audit / penetration test**: not performed. No claim of one.
- **Cloudflare Turnstile**: optional hook implemented, not configured or tested.

## Reproduce

```bash
pnpm install --frozen-lockfile
npx supabase start -x studio,realtime,edge-runtime,logflare,vector,imgproxy,supavisor,postgres-meta,mailpit
pnpm lint && pnpm typecheck && pnpm test:unit
pnpm test:db
pnpm db:seed:demo && pnpm build && pnpm test:e2e
```

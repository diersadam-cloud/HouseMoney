# Build status

Last updated: 2026-11-20. Branch: `claude/sleepy-mendel-wg68z2`.

## Phase status

| Phase | Status |
| --- | --- |
| A — repository, decisions, app scaffold, local Supabase, migrations, staff access, design system | ✅ Done |
| B — financial engine, fixtures, calculators, print reports | ✅ Done |
| C — public content, search, videos, revisions, approvals, publication | ✅ Done |
| D — newsletter, inquiries, consent/suppression, outbox, staff views | ✅ Done |
| E — sponsorship management, placements, aggregate reporting, audit/retention | ✅ Done |
| F — integrated tests, rendered inspection, production build, documentation | ✅ Done (see TEST_REPORT.md for blocked checks) |

## Decisions and assumptions

- **Empty repository** → scaffolded the default architecture from the brief (Next.js App Router, TypeScript strict, Tailwind, Radix/shadcn-style UI, Supabase, Zod, decimal.js, Vitest, Playwright, Resend adapter, Vercel + standalone Node).
- **Versions** pinned to releases ≥ 2 weeks old. TypeScript 6.0.3 (not the new native TS 7), Supabase CLI 2.122.1 (not the new v3), Playwright 1.63.0 to match the preinstalled Chromium.
- **Next.js 16 `proxy.ts`** (middleware renamed) handles CSP nonces and session refresh only; authorization happens in pages, actions, and SQL.
- **No Next data cache for content**: every page renders per request (needed for CSP nonces) and reads the published snapshot table directly, so unpublishing takes effect on the next request.
- **Separation of duties**: a reviewer can never approve a revision they authored, and calculator snapshots can't be approved by their author. A solo operator therefore cannot publish alone — a second, qualified person is required (intentional).
- **Editors publish only if granted `can_publish`**; the owner role grants staff/settings/sponsorship management but never review authority.
- **Staff invite/recovery emails** go through the app's outbox (Supabase Auth's own SMTP isn't used); links are generated with the Admin API.
- **Creative images** live in the public bucket at unguessable paths (no listing); unapproved creative is never linked. Private records live in the private bucket.
- **Measurement** honors GPC/DNT by not sending anything; counts are per-tab-deduplicated daily aggregates.
- **Demo fixtures** are flagged `is_demo`, labeled on every surface, hidden in production, and refused by the seed script in production. The demo reviewer is explicitly "not a real person".
- **Starter guides** were written from general knowledge because primary sources were unreachable from the build environment; every citation is flagged for verification. Worked examples were checked against the engine.
- Mortgage-insurance illustrative rate (0.5%/yr) and all starting values are labeled placeholders pending review.

## Remaining tasks (in priority order)

1. Owner supplies business identity facts and a qualified reviewer (LAUNCH_READINESS #1, #3).
2. Reviewer verifies every citation in the six starter drafts; edit, approve, publish.
3. Approve a calculator-defaults snapshot.
4. Counsel review of privacy/terms/disclosures and the advertising/licensing questions; then set `LEGAL_NOTICES_APPROVED`.
5. Provision Supabase + Vercel (or Docker host), Resend domain, every-minute worker schedule, uptime monitor, daily bucket backups; run a production restore test.
6. Manual screen-reader pass (VoiceOver/NVDA) and 200% zoom pass.
7. Optional: enable Cloudflare Turnstile; add a creative-image preview in the admin campaign page; add a revision diff view; staff session list UI.

## How to resume

```bash
pnpm install --frozen-lockfile
npx supabase start -x studio,realtime,edge-runtime,logflare,vector,imgproxy,supavisor,postgres-meta,mailpit
pnpm test:unit && pnpm test:db
```

Then read ARCHITECTURE.md (module map and privileged-operation list) before changing access control, and CALCULATION_METHODS.md before touching the engine (bump the engine version for any formula change).

## Known limitations

- Access tokens remain cryptographically valid up to 15 minutes after revocation or sign-out; database checks deny them all data access in the meantime.
- `audit_events` is append-only for application roles but not tamper-proof against a database superuser or the hosting provider.
- Failed outbox jobs keep their payload (one-time link) until requeued or deleted after 90 days.
- `style-src` permits inline styles (chart widths); `script-src` uses nonces + `strict-dynamic`.
- Lab performance only; no field RUM is collected.

# House Money

Independent mortgage education for first-time homebuyers: plain-English guides, video episode pages, and three calculators that run entirely in the visitor's browser — plus an invite-only staff dashboard for publishing, newsletter operations, advertiser inquiries, and fixed-fee sponsorships.

> **Status:** reviewable, tested build — **not launched**. See [LAUNCH_READINESS.md](LAUNCH_READINESS.md) for blockers and [BUILD_STATUS.md](BUILD_STATUS.md) to resume work.

| Doc | Contents |
| --- | --- |
| [WALKTHROUGH.md](WALKTHROUGH.md) | Tour of the public site and the staff dashboard |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Stack, modules, access model, privileged operations |
| [CALCULATION_METHODS.md](CALCULATION_METHODS.md) | Formulas, rounding, ranges, change control |
| [DATA_PRIVACY.md](DATA_PRIVACY.md) | Data inventory, retention, measurement definitions |
| [OPERATIONS.md](OPERATIONS.md) | Deployment, worker schedule, backups, rollback, incidents |
| [TEST_REPORT.md](TEST_REPORT.md) | What was tested, results, and what was blocked |

## Requirements

Node ≥ 22.12, pnpm 10 (`corepack enable`), Docker (for the local Supabase stack).

## Local setup

```bash
pnpm install
```

```bash
npx supabase start -x studio,realtime,edge-runtime,logflare,vector,imgproxy,supavisor,postgres-meta,mailpit
```

Copy `.env.example` to `.env.local`, then fill `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` from `npx supabase status`, and generate secrets:

```bash
openssl rand -hex 32
```

(use separate values for `FORM_SIGNING_SECRET`, `WORKER_SECRET`, `CRON_SECRET`).

Optional local demonstration data (demo staff with MFA, published demo guides, a demo episode, a demo sponsor — all labeled "Demo fixture"):

```bash
pnpm db:seed:demo
```

Demo staff credentials and TOTP secrets are written to `.demo-staff.json` (gitignored). Generate a current code with any authenticator app using the secret, or:

```bash
npx tsx -e 'import("otpauth").then(o=>console.log(new o.TOTP({secret:o.Secret.fromBase32(process.argv[1])}).generate()))' YOUR_SECRET
```

Run the app:

```bash
pnpm dev
```

Open http://127.0.0.1:3000 (public site) and http://127.0.0.1:3000/admin (staff). Emails are written to `.mail-sink/`; list them with `pnpm mail:sink`.

If Docker Hub rate-limits image pulls, retry later or set `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` / `public.ecr.aws`.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` / `pnpm build` / `pnpm start` | Develop / production build / serve |
| `pnpm lint`, `pnpm typecheck` | Static checks |
| `pnpm test:unit` | Financial engine + helper + architecture tests |
| `pnpm test:db` | RLS, permission, workflow, newsletter, outbox, sponsorship tests against local Supabase |
| `pnpm test:e2e` | Playwright journeys against a production build on port 3100 (needs `pnpm db:seed:demo` + `pnpm build`) |
| `pnpm db:reset` | Recreate the local database from migrations |
| `pnpm db:types` | Regenerate `src/lib/supabase/database.types.ts` |
| `pnpm content:import-starter` | Import the six starter guides as **drafts** |
| `pnpm staff:bootstrap --email … --name "…"` | Create/restore the first owner (prints a single-use link) |
| `pnpm worker:outbox [--once]` | Call the outbox worker endpoint (Node deployments / local) |
| `pnpm check:contrast`, `pnpm scan:secrets`, `pnpm lab:vitals` | Palette contrast, secret scan, lab performance |
| `scripts/backup-restore-drill.sh` | Local backup → isolated restore → verify |

## Staff bootstrap (production)

See OPERATIONS.md → "First deployment". In short: apply migrations, set environment variables, run `pnpm staff:bootstrap` with production credentials from a trusted machine, open the printed link, set a password, enroll an authenticator, then invite other staff from **Staff**.

## Out of scope for V1 (backlog)

Consumer accounts, saved financial profiles, AI chat, loan applications, lender matching or handoffs, SMS, mortgage lead sales, sponsor self-service, payment processing, newsletter broadcasts. None of these have public interfaces in this release.

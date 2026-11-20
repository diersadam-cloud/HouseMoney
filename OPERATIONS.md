# Operations

## Environments

| | Local | Staging | Production |
| --- | --- | --- | --- |
| `APP_ENV` | `local` | `staging` | `production` |
| Indexing | blocked (robots + `noindex`) | blocked | allowed for published, non-demo content |
| Demo fixtures | allowed (`pnpm db:seed:demo`) | allowed with `--allow-staging` | **refused by the seed script; hidden by the app** |
| Email | `sink` (JSON files) | `resend` to test inboxes | `resend` with verified domain (`sink` is rejected at startup) |

## First deployment (Vercel + Supabase)

**Verify before paying for anything:** Vercel Cron runs at most once per day on the Hobby plan — the outbox needs **every minute**, so use Vercel Pro, or call the worker from another scheduler (see below). Supabase session time-boxing/inactivity timeouts and point-in-time recovery are paid features; daily backups depend on the plan. Confirm current pricing and limits on the providers' pages.

1. **Supabase project** (new, US region). In the dashboard mirror `supabase/config.toml` [auth]: signups **off**, email provider on, TOTP MFA enroll+verify **on**, JWT expiry 900 s, minimum password 12 with upper/lower/digit, secure password change on, sessions time-box 12 h / inactivity 2 h (if available), Site URL = production URL, redirect URL `https://<domain>/admin/auth/confirm`.
2. Apply migrations: `npx supabase link --project-ref <ref>` then `npx supabase db push`. (Never run `db reset` against production.)
3. Optionally import the starter guides as **drafts**: run `pnpm content:import-starter` with production `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SECRET_KEY` in the environment. Nothing is published.
4. **Vercel project**: framework Next.js, install `pnpm install --frozen-lockfile`. Set every variable in `.env.example` for Production (secrets as Sensitive). Generate `FORM_SIGNING_SECRET`, `WORKER_SECRET`, `CRON_SECRET` with `openssl rand -hex 32`.
5. **Resend**: verify the sending domain (SPF/DKIM/DMARC), set `EMAIL_PROVIDER=resend`, `EMAIL_FROM`, `RESEND_API_KEY`.
6. Deploy. `vercel.json` registers the cron (`GET /api/jobs/outbox` every minute with `Authorization: Bearer $CRON_SECRET`).
7. **Bootstrap the owner** from a trusted machine with production env vars: `pnpm staff:bootstrap --email you@domain --name "Your Name"`. Open the printed single-use link, set a password, enroll TOTP. Invite everyone else from **Staff**.
8. Approve a calculator-defaults snapshot (requires a qualified reviewer who did not author it).
9. Check `/api/health`, `/robots.txt`, and **Settings & launch** in the dashboard.

### Standard Node / Docker

`NEXT_OUTPUT=standalone pnpm build` or `docker build --build-arg NEXT_PUBLIC_SUPABASE_URL=… --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=… --build-arg NEXT_PUBLIC_SITE_URL=… -t house-money .` (the Dockerfile was written but **not built** in this environment). Run the worker with `pnpm worker:outbox` (every 60 s) or a system cron calling `POST /api/jobs/outbox` with `Authorization: Bearer $WORKER_SECRET`.

### Worker invocation (required schedule: every minute)

```
POST /api/jobs/outbox      Authorization: Bearer $WORKER_SECRET
GET  /api/jobs/outbox      Authorization: Bearer $CRON_SECRET    (Vercel Cron)
```
Each run sends up to 25 due emails (re-checking consent first) and runs the bounded retention sweep. Alternatives to Vercel Pro cron: Supabase `pg_cron` + `pg_net` HTTP call, or any external scheduler. Runs are idempotent and safe to overlap.

## Migrations and rollback

- Migrations are forward-only SQL in `supabase/migrations`. CI applies them to a fresh database and fails if generated types drift.
- **App rollback:** Vercel → Deployments → promote the previous deployment (instant). Docker: redeploy the previous image tag.
- **Schema rollback:** write a new forward migration that reverses the change; test on staging first. Destructive changes must be split (deploy code that tolerates both shapes → migrate → clean up).
- Emergency content rollback: unpublish (Guides & videos → Unpublish) or publish a previous approved revision by saving it as a new revision and running review.
- Emergency sponsor stop: campaign → status **Suspended** (takes effect on the next request).

## Backups and restoration

| Target | Proposal |
| --- | --- |
| Availability objective | 99.9% monthly (operating goal, not a guarantee) |
| RPO | 24 hours (daily database backup + daily storage copy) |
| RTO | 4 hours |

- **Database:** Supabase daily backups (plan-dependent). For RPO < 24 h buy PITR. Additionally take a weekly logical dump to separate storage: `pg_dump "$PROD_DB_URL" -Fc -n public -n private -n auth -n storage > backup.dump` with a read-only role.
- **Object storage is NOT included in database backups.** Copy both buckets daily using the S3-compatible endpoint (e.g. `rclone sync supabase:public-media backup:public-media`), including `private-files` (sponsorship records under retention).
- **Restore procedure:** create a **new** Supabase project → apply migrations → `pg_restore --no-owner --data-only -n public …` (or the dashboard restore into a new project) → copy buckets → point a staging deployment at it → run `pnpm test:db` read-only checks + smoke test → swap DNS/env only after verification.
- **Tested so far (local only):** `scripts/backup-restore-drill.sh` dumped the local database and restored it into an isolated database; row counts matched for all 16 key tables, but the restore into a bare database logged 84 errors (Supabase-managed `storage` schema, default privileges, drop-phase noise). This shows data is recoverable; a clean production restore must target a Supabase project. **No production restore has been tested.**

## Monitoring and incident response

- Health: `GET /api/health` (DB reachability, engine version; 503 when degraded). Point an uptime monitor at it every minute.
- Errors: structured JSON logs (allowlisted fields). Set `MONITORING_WEBHOOK_URL` to receive `error`-level events (e.g. a Slack/incident webhook). Vercel/Supabase dashboards for platform logs.
- Watch: Email outbox → Failed; dashboard counts; Supabase auth logs for sign-in failures.
- **Incident steps:** (1) stabilize — roll back deployment, suspend campaigns, or unpublish; (2) if credentials may be exposed: rotate `SUPABASE_SECRET_KEY`, `RESEND_API_KEY`, `WORKER_SECRET`/`CRON_SECRET`, `FORM_SIGNING_SECRET`; revoke affected staff (Staff → Revoke) which also bans the Auth account; (3) preserve evidence — export audit history and platform logs; (4) assess personal-data impact with counsel (notification duties vary by state); (5) write a post-incident note.

## Staff access procedures

- **Invite:** Staff → Invite (owner). The link is emailed through the outbox.
- **Lost authenticator:** another owner uses Staff → Reset authenticator after verifying identity out of band. If the only owner is locked out, rerun `pnpm staff:bootstrap` with the owner's email (prints a recovery link; MFA re-enrollment follows if factors were removed via the Supabase dashboard).
- **Revoke:** Staff → Revoke access. Database access ends immediately; refresh/sign-in are blocked by an Auth ban. Existing access tokens expire within 15 minutes but have no data access. Logout (`signOut` local scope) does not invalidate already-issued access tokens.
- **Password reset:** `/admin/login/forgot` (neutral response; still requires the authenticator).

## Routine tasks

| Frequency | Task |
| --- | --- |
| Daily | Check failed emails; check new inquiries |
| Weekly | Review queue (review-due items); export audit history |
| Monthly | `pnpm audit`, dependency updates via PR (CI must pass); restore drill on staging |
| Per campaign | Verify sponsor identity, record pricing support, approve creative, schedule placements, export record at end |

## Useful SQL (owner, read-only)

```sql
-- Consent history for one subscriber (access requests)
select e.* from consent_events e join newsletter_subscribers s on s.id = e.subscriber_id where s.email = lower('person@example.com') order by occurred_at;
-- Campaign records still within retention
select id, name, last_disseminated_at, retention_months, legal_hold from campaigns order by last_disseminated_at desc nulls last;
```

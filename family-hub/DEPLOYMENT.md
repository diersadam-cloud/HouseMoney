# Deployment

> Nothing has been deployed publicly. Deploying, buying a domain or paid plans, and creating cloud projects all need the owner's explicit approval.

You need three pieces:
1. **Supabase**: Supabase Cloud (free tier works for one household) or self-hosted Supabase.
2. **Web app**: the Docker `app` image, Vercel, or any Node 22 host.
3. **Worker**: the Docker `worker` image (recommended), or an HTTP cron that calls `/api/worker/tick` every minute.

## 1. Database
```bash
npx supabase link --project-ref <ref>
npx supabase db push            # applies supabase/migrations
```
In the Supabase dashboard:
- Auth → URL configuration: set the Site URL to `NEXT_PUBLIC_APP_URL` and add `…/auth/confirm` to the redirect URLs.
- Auth → Email: configure SMTP for confirmation emails, or disable confirmation for a private install.
- Keep "Expose new tables" off. Realtime is enabled by migration 5.
- Storage: the migrations create the private bucket `household-files` (20 MB per file; PDF, JPEG, PNG, WebP). It has no policies for API roles on purpose: files are served only through the app after a permission check. Self-hosted Supabase must run the Storage service. Server actions accept uploads up to 21 MB (`next.config.ts`); a reverse proxy in front must allow that body size.

## 2a. Docker (self-hosted)
```bash
cp .env.example .env       # fill every required value; generate secrets as noted
docker compose up -d --build
```
- The `app` listens on 127.0.0.1:3000. Put a TLS reverse proxy (Caddy, nginx, Traefik) in front of it. `NEXT_PUBLIC_APP_URL` must be the public https URL.
- `NEXT_PUBLIC_*` values are compiled into the browser bundle, so rebuild after changing them.
- Behind a TLS-intercepting proxy, add `--secret id=extra_ca,src=ca.pem` to `docker build`.
- Verified locally: both targets build, the app answers `/api/health`, and the worker completes a tick. The worker image is large (~1.9 GB) because it runs TypeScript via tsx; slimming it is a follow-up.

## 2b. Vercel
- Import the repo with root directory `family-hub` and set the environment variables from `.env.example`.
- Worker: configure a cron for `/api/worker/tick` with `CRON_SECRET` set (Vercel sends it as a Bearer token). Minute-level crons need a paid plan, which needs owner approval. Without one, run the Docker worker anywhere (even on a home server). It only needs outbound access to Supabase.

## 3. Google Calendar (optional)
See INTEGRATIONS.md. Add the redirect URI `https://<host>/api/integrations/google/callback`.

## 4. Push notifications (optional, free)
Run `pnpm push:keys` once and put the three printed values (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) in the app's and worker's environment. The public key is baked into the browser bundle at build time, so rebuild after setting it. Keep the private key secret and keep the same keys afterwards: changing them means everyone has to turn notifications on again. Push needs HTTPS (or `localhost`) and outbound access from the worker to the browser vendors' push services. No account or payment is involved.

## Environment variables
See `.env.example` (each one is documented there). The app refuses to start with missing required variables and names them in the error, never printing values.

## Upgrades
1. Back up (BACKUP_RECOVERY.md).
2. `npx supabase db push`.
3. Deploy the new app and worker images.

Migrations are forward-only and additive where possible.

## Health
- `GET /api/health` returns the database status.
- Settings → Integrations & health shows the latest real check for each service.
- Settings → Background jobs shows failures and dead jobs.

# Backup & recovery

## What to protect
1. **Postgres** (all household data).
2. **Storage bucket `household-files`** (document files and photos). `pg_dump` does not include the files themselves.
3. **`TOKEN_ENCRYPTION_KEY`**. Without it, stored OAuth tokens and feed URLs can't be decrypted, and people must reconnect integrations (no other data is lost).
4. Your `.env` / deployment secrets.

## Backups
- **Supabase Cloud:** daily backups are included on paid plans; point-in-time recovery is an add-on. On the free tier, schedule your own dumps (below).
- **Self-managed dump** (run from a trusted machine; store the file encrypted):
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --file family-hub-$(date +%F).dump
  ```
  Include `--schema=auth` if you want logins to survive a move. Otherwise people sign up again and are re-invited.
- **Household export (any host):** Settings → Your data → *Export household data* gives a JSON file of everything the household stored, without secrets. Use it for portability or as an extra copy. *Export document files (ZIP)* downloads every stored document file, named by document id so it matches the JSON.
- **Files:** copy the `household-files` bucket with the Storage S3 API (e.g. `aws s3 sync s3://household-files ./household-files --endpoint-url <project>/storage/v1/s3`) or use the ZIP export.

## Restore
1. Create a new Supabase project or database and apply migrations: `npx supabase db push`.
2. Restore the data: `pg_restore --no-owner --data-only -d "$DATABASE_URL" family-hub-YYYY-MM-DD.dump` (or a full restore into an empty database).
3. Deploy the app and worker with the **same** `TOKEN_ENCRYPTION_KEY`.
4. Check `/api/health`, then sign in and confirm calendars, members and displays. If you changed the encryption key, reconnect integrations.

## Moving hosts
The app is plain Next.js and Postgres. Dump, restore, redeploy and update `NEXT_PUBLIC_APP_URL` and the Google redirect URI. Displays keep working if the URL stays the same. Otherwise pair them again.

## What is never deleted automatically
Household content (events, members, calendars, layouts) is never deleted by background jobs. Cleanup removes only operational records: finished jobs older than 14 days, health and sync history older than 30 days, expired notifications, OAuth states and pairing codes. Intercom announcements, replies and call records are transient by design and are removed after 30 days. They are included in the JSON export until then.

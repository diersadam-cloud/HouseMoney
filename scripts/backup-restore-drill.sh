#!/usr/bin/env bash
# Backup → isolated restore → verification drill.
# LOCAL: uses the local Supabase Postgres container. For production, run the same
# steps with pg_dump against the production connection string (read-only role)
# and restore into a NEW, separate project — never into production.
set -euo pipefail
CONTAINER=${CONTAINER:-supabase_db_house-money}
OUT=${OUT:-.backups}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$OUT"
echo "1/4 Dumping database (custom format)…"
docker exec "$CONTAINER" pg_dump -U postgres -d postgres -Fc --no-owner -n public -n private -n auth -n storage > "$OUT/db-$STAMP.dump"
ls -lh "$OUT/db-$STAMP.dump"
echo "2/4 Creating isolated database restore_check…"
docker exec "$CONTAINER" psql -U postgres -qc "drop database if exists restore_check" -c "create database restore_check"
echo "3/4 Restoring…"
docker exec -i "$CONTAINER" pg_restore -U postgres -d restore_check --no-owner --clean --if-exists < "$OUT/db-$STAMP.dump" 2> "$OUT/restore-$STAMP.log" || { echo "Restore reported errors (see $OUT/restore-$STAMP.log)"; }
echo "4/4 Comparing row counts…"
TABLES="staff_members content_items content_revisions published_content review_decisions newsletter_subscribers consent_events suppression_records email_outbox advertiser_inquiries sponsors campaigns creative_revisions placements audit_events calculator_assumption_versions"
FAIL=0
for t in $TABLES; do
  a=$(docker exec "$CONTAINER" psql -U postgres -d postgres -tAc "select count(*) from public.$t")
  b=$(docker exec "$CONTAINER" psql -U postgres -d restore_check -tAc "select count(*) from public.$t" 2>/dev/null || echo ERR)
  printf "%-32s source=%-6s restored=%-6s %s\n" "$t" "$a" "$b" "$([ "$a" = "$b" ] && echo OK || echo MISMATCH)"
  [ "$a" = "$b" ] || FAIL=1
done
docker exec "$CONTAINER" psql -U postgres -qc "drop database restore_check"
echo "Storage objects are NOT in this dump; back up buckets separately (OPERATIONS.md)."
exit $FAIL

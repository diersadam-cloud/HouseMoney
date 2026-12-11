#!/bin/bash
# Applies /migrations/*.sql in order, once each, recording them in supabase_migrations.schema_migrations
# (the same table the Supabase CLI uses). Each file runs in one transaction; any error stops everything.
set -euo pipefail
psql -X -v ON_ERROR_STOP=1 -q <<'SQL'
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
SQL
applied=0
for f in $(ls /migrations/*.sql | sort); do
  base=$(basename "$f" .sql); version="${base%%_*}"; name="${base#*_}"
  if [[ "$(psql -X -tAq -c "select 1 from supabase_migrations.schema_migrations where version = '${version}'")" == "1" ]]; then continue; fi
  echo "[migrate] applying ${base}"
  psql -X -v ON_ERROR_STOP=1 -q --single-transaction -f "$f" -c "insert into supabase_migrations.schema_migrations (version, name) values ('${version}', '${name}')"
  applied=$((applied + 1))
done
echo "[migrate] ${applied} migration(s) applied; database is up to date"

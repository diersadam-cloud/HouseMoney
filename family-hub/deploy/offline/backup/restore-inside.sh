#!/bin/bash
# Restores a backup into a running Family Hub of the SAME version (run by scripts/restore.sh, which
# stops the app first). Data-only restore: the schema comes from the installed migrations.
#   restore-inside.sh /backup/<file>.tar.age /identity/key.txt
set -euo pipefail
file="$1"; identity="$2"
export PGUSER=supabase_admin
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
echo "[restore] checking checksum"
if [[ -f "${file}.sha256" ]]; then (cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256"); fi
echo "[restore] decrypting"
age -d -i "$identity" "$file" | tar -C "$work" -xf -
cat "$work/manifest.json"
pg_restore --list "$work/db.dump" > "$work/list"
# Household data only: public (Family Hub), auth (logins), storage (file records). Each service's own
# migration bookkeeping and Realtime's internal tables come from the installed version, not the backup.
keep='^[0-9]+; [0-9]+ [0-9]+ (TABLE DATA|SEQUENCE SET) (public|auth|storage) '
skip=' (auth schema_migrations|storage migrations) '
grep -E "$keep" "$work/list" | grep -Ev "$skip" > "$work/restore.list"
grep -E "TABLE DATA " "$work/restore.list" | awk '{print $(NF-2)"."$(NF-1)}' | sort -u > "$work/tables"
# Empty those tables, then load the data (triggers off, so ids and history are kept exactly as they were).
{ echo "begin;"; while read -r t; do s="${t%%.*}"; n="${t#*.}"; echo "truncate table \"$s\".\"$n\" cascade;"; done < "$work/tables"; echo "commit;"; } > "$work/truncate.sql"
psql -X -v ON_ERROR_STOP=1 -q -f "$work/truncate.sql"
pg_restore --data-only --disable-triggers --no-owner --exit-on-error -L "$work/restore.list" -d postgres "$work/db.dump"
echo "[restore] $(wc -l < "$work/tables") tables restored"
echo "[restore] restoring stored files"
dest="${RESTORE_STORAGE:-/data/storage}"
rm -rf "${dest:?}"/* && tar -C "$work" -xf "$work/storage.tar" && cp -a "$work/storage/." "$dest/"
echo "[restore] done"

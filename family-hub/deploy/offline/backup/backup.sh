#!/bin/bash
# Encrypted Family Hub backups to the external drive mounted at /backup.
#   backup.sh daemon        run every day at BACKUP_TIME (default 02:30, container TZ)
#   backup.sh now [kind]    one backup now (kind: manual | pre-update)
# Each backup: database dump (pg_dump custom format) + stored files + manifest, tarred and encrypted
# with `age` to BACKUP_RECIPIENT (the private key is kept OFF the server). Status rows go to
# public.system_backups so the admin dashboard shows them.
set -euo pipefail
: "${BACKUP_RECIPIENT:?BACKUP_RECIPIENT (age public key) is required}"
export PGUSER=supabase_admin   # superuser: includes auth and storage schemas
MARK=/backup/.familyhub-backup-target
KEEP="${BACKUP_KEEP:-14}"
sql() { psql -X -v ON_ERROR_STOP=1 -tAq -c "$1"; }
esc() { printf "%s" "$1" | sed "s/'/''/g" | cut -c1-900; }

run_backup() {
  local kind="$1" id ts name tmp size sha verified=false
  if [[ ! -f "$MARK" ]]; then
    sql "insert into public.system_backups (status, kind, finished_at, target, error) values ('failed', '$kind', now(), '/backup', 'Backup drive not connected: $MARK is missing (see OFFLINE_INSTALL.md → Backups)')" || true
    echo "[backup] drive not mounted (no $MARK)"; return 1
  fi
  id=$(sql "insert into public.system_backups (status, kind, target) values ('running', '$kind', '/backup') returning id")
  ts=$(date -u +%Y%m%d-%H%M%S); name="familyhub-${ts}-${kind}.tar.age"
  tmp=$(mktemp -d /backup/.work-XXXXXX)
  if ! {
    pg_dump -Fc --no-comments -f "$tmp/db.dump" postgres &&
    pg_restore --list "$tmp/db.dump" > /dev/null &&            # the dump is readable
    tar -C /data -cf "$tmp/storage.tar" storage &&
    printf '{"created":"%s","kind":"%s","pg_dump":"%s"}\n' "$(date -u +%FT%TZ)" "$kind" "$(pg_dump --version | head -1)" > "$tmp/manifest.json" &&
    tar -C "$tmp" -cf - manifest.json db.dump storage.tar | age -r "$BACKUP_RECIPIENT" > "/backup/${name}.partial" &&
    mv "/backup/${name}.partial" "/backup/${name}" &&
    sha=$(sha256sum "/backup/${name}" | cut -d' ' -f1) && echo "$sha  ${name}" > "/backup/${name}.sha256" &&
    size=$(stat -c %s "/backup/${name}")
  } 2> "$tmp/err"; then
    sql "update public.system_backups set status='failed', finished_at=now(), error='$(esc "$(tail -c 900 "$tmp/err")")' where id=$id" || true
    rm -f "/backup/${name}.partial"
    echo "[backup] FAILED"; cat "$tmp/err"; rm -rf "$tmp"; return 1
  fi
  rm -rf "$tmp"
  # Verify what landed on the drive: re-read the whole file and check the age header.
  if [[ "$(sha256sum "/backup/${name}" | cut -d' ' -f1)" == "$sha" ]] && head -c 21 "/backup/${name}" | grep -q "age-encryption.org/v1"; then verified=true; fi
  sql "update public.system_backups set status='succeeded', finished_at=now(), file_name='${name}', size_bytes=${size}, sha256='${sha}', verified=${verified} where id=$id"
  sql "insert into public.system_heartbeats (component, last_seen, info) values ('backup', now(), jsonb_build_object('file', '${name}')) on conflict (component) do update set last_seen = now(), info = excluded.info"
  # Keep the newest $KEEP scheduled backups; manual and pre-update ones are kept until removed by hand.
  shopt -s nullglob
  local all=(/backup/familyhub-*-scheduled.tar.age) old
  shopt -u nullglob
  if (( ${#all[@]} > KEEP )); then
    mapfile -t all < <(ls -1t "${all[@]}")
    for old in "${all[@]:KEEP}"; do rm -f "$old" "$old.sha256"; done
  fi
  echo "[backup] ok ${name} (${size} bytes, verified=${verified})"
}

case "${1:-daemon}" in
  now) run_backup "${2:-manual}" ;;
  daemon)
    at="${BACKUP_TIME:-02:30}"; echo "[backup] daily at ${at} (${TZ:-UTC}); keeping ${KEEP}"
    last=""
    while true; do
      today=$(date +%F)
      if [[ "$(date +%H:%M)" == "$at" && "$last" != "$today" ]]; then run_backup scheduled || true; last="$today"; fi
      sleep 20
    done ;;
  *) echo "usage: backup.sh daemon | now [manual|pre-update]"; exit 2 ;;
esac

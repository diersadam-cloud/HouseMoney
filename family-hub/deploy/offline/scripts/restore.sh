#!/bin/bash
# Restore a backup onto this installation (same Family Hub version).
#   sudo scripts/restore.sh /mnt/familyhub-backup/familyhub-....tar.age /media/usb/familyhub-backup-key.txt
set -euo pipefail
cd "$(dirname "$0")/.."
file=$(readlink -f "${1:?backup file}"); key=$(readlink -f "${2:?private key file}")
read -r -p "This replaces all Family Hub data with the backup. Type RESTORE to continue: " ok
[[ "$ok" == "RESTORE" ]] || { echo "Cancelled."; exit 1; }
dc() { docker compose --env-file .env "$@"; }
dc stop app worker gateway
dc run --rm --no-deps -v "$(dirname "$file"):/restore-src:ro" -v "$key:/identity/key.txt:ro" -v "$(grep -E '^DATA_DIR=' .env | cut -d= -f2-)/storage:/restore-storage" -e RESTORE_STORAGE=/restore-storage \
  --entrypoint restore-inside.sh backup "/restore-src/$(basename "$file")" /identity/key.txt
dc start app worker gateway
echo "Restored. Sign in and check the calendar, lists and photos."

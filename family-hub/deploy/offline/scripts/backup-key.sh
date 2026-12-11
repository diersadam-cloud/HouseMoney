#!/bin/bash
# Creates the backup key pair. The PRIVATE key is printed once: write it to a USB stick / paper and
# keep it away from the server. Only the public key is stored in .env.
set -euo pipefail
cd "$(dirname "$0")/.."
img=$(grep -E '^IMG_BACKUP=' .env | cut -d= -f2-)
key=$(docker run --rm --network none --entrypoint age-keygen "$img" 2>/dev/null)
pub=$(echo "$key" | grep -o 'age1[0-9a-z]*' | head -1)
sed -i "s|^BACKUP_RECIPIENT=.*|BACKUP_RECIPIENT=${pub}|" .env
echo "Backup public key saved to .env: ${pub}"
echo
echo "=== PRIVATE BACKUP KEY: store this OFF the server (needed to restore). It is not saved anywhere. ==="
echo "$key"
echo "==================================================================================================="

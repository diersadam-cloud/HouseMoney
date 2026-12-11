#!/bin/bash
# Install or update Family Hub from a signed offline bundle. Run on the server as root.
#   sudo ./install.sh /media/usb/familyhub-<version>.tar [--allowed-signers /media/usb/allowed_signers]
# The first install needs the release public key (allowed_signers); it is then kept in /opt/familyhub.
set -euo pipefail
bundle=$(readlink -f "${1:?bundle .tar}"); shift
SIGNERS=/opt/familyhub/allowed_signers
while [[ $# -gt 0 ]]; do case "$1" in --allowed-signers) install -D -m 644 "$2" "$SIGNERS"; shift 2;; *) echo "unknown option $1"; exit 2;; esac; done
[[ -f "$SIGNERS" ]] || { echo "No release key: pass --allowed-signers <file> (first install)."; exit 1; }
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
tar -C "$work" -xf "$bundle"; dir=$(find "$work" -mindepth 1 -maxdepth 1 -type d | head -1)
echo "Checking signature and checksums…"
ssh-keygen -Y verify -f "$SIGNERS" -I familyhub-release -n familyhub-bundle -s "$dir/SHA256SUMS.sig" < "$dir/SHA256SUMS"
(cd "$dir" && sha256sum --quiet -c SHA256SUMS)
version=$(grep -E '^FAMILYHUB_VERSION=' "$dir/deploy/images.env" | cut -d= -f2)
dest=/opt/familyhub; mkdir -p "$dest"
first=1; [[ -f "$dest/.env" ]] && first=0
dc() { (cd "$dest" && docker compose --env-file .env "$@"); }
if [[ $first == 0 ]]; then
  prev=$(grep -E '^FAMILYHUB_VERSION=' "$dest/.env" | cut -d= -f2 || true)
  echo "Updating ${prev:-unknown} → ${version}. Taking a pre-update backup first…"
  dc run --rm backup now pre-update || { echo "Pre-update backup failed: fix the backup drive or run with SKIP_BACKUP=1 at your own risk."; [[ "${SKIP_BACKUP:-0}" == 1 ]] || exit 1; }
  cp "$dest/.env" "$dest/.env.before-${version}"
fi
echo "Loading images (a few minutes)…"
gunzip -c "$dir/images.tar.gz" | docker load -q
# Deployment files: replace code, keep secrets, data, certificates and the CA.
rsync -a --delete --exclude '.env' --exclude '.env.app' --exclude '.env.before-*' --exclude 'certs/' --exclude 'ca/' --exclude 'allowed_signers' "$dir/deploy/" "$dest/" 2>/dev/null \
  || { cp -r "$dir/deploy/." "$dest/"; }
if [[ $first == 1 ]]; then
  echo "First install: run  sudo $dest/scripts/setup.sh --ip <server IP> --subnet <LAN subnet>  then this installer again."
  cp "$dir/deploy/images.env" "$dest/images.env"; exit 0
fi
# Point .env at the new images.
grep -E '^IMG_|^FAMILYHUB_VERSION=' "$dir/deploy/images.env" | while IFS='=' read -r k v; do
  if grep -qE "^${k}=" "$dest/.env"; then sed -i "s|^${k}=.*|${k}=${v}|" "$dest/.env"; else echo "${k}=${v}" >> "$dest/.env"; fi
done
dc --profile lan up -d --remove-orphans
echo "Waiting for Family Hub to become healthy…"
for _ in $(seq 1 60); do
  if dc ps app --format json | grep -q '"Health":"healthy"'; then
    install -m 644 "$dest/systemd/familyhub.service" /etc/systemd/system/familyhub.service && systemctl daemon-reload && systemctl enable familyhub.service >/dev/null
    echo "Family Hub ${version} is running."; exit 0
  fi
  sleep 5
done
echo "Family Hub did not become healthy. Logs: docker compose -f $dest/compose.yml logs app migrate"
if [[ -f "$dest/.env.before-${version}" ]]; then
  echo "Rolling back to the previous images…"; cp "$dest/.env.before-${version}" "$dest/.env"; dc --profile lan up -d
  echo "If the database was already migrated, restore the pre-update backup: scripts/restore.sh <file> <key>"
fi
exit 1

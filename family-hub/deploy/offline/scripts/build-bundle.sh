#!/bin/bash
# Run on a CONNECTED build machine (not the home server). Builds every image, saves them with the
# deployment files into one signed bundle to carry to the server on a USB drive.
#   deploy/offline/scripts/build-bundle.sh <version> <ssh signing key, e.g. ~/.ssh/familyhub_release>
# Create the signing key once:  ssh-keygen -t ed25519 -f ~/.ssh/familyhub_release -C familyhub-release
# Give the server its public key once (first install): allowed_signers (see OFFLINE_INSTALL.md).
set -euo pipefail
version="${1:?version, e.g. 2026.12.1}"; key="${2:?path to the ssh signing key}"
here="$(cd "$(dirname "$0")/.." && pwd)"; root="$(cd "$here/../.." && pwd)"
out="${OUT_DIR:-$root/dist}/familyhub-${version}"; rm -rf "$out"; mkdir -p "$out/deploy"

# Upstream images (pinned; the same versions the tests run against).
PG=supabase/postgres:17.11.0.006 GOTRUE=supabase/gotrue:v2.197.0 POSTGREST=postgrest/postgrest:v16.5
REALTIME=supabase/realtime:v2.147.1 STORAGE=supabase/storage-api:v1.84.19 CADDY=caddy:2.10-alpine
for i in $PG $GOTRUE $POSTGREST $REALTIME $STORAGE $CADDY alpine:3.21 node:22-bookworm-slim; do docker image inspect "$i" >/dev/null 2>&1 || docker pull "$i"; done

docker build --target app --build-arg NEXT_PUBLIC_APP_VERSION="$version" -t "familyhub/app:${version}" "$root"
docker build --target worker -t "familyhub/worker:${version}" "$root"
docker build -t "familyhub/dns:${version}" "$here/dns"
docker build -t "familyhub/ntp:${version}" "$here/ntp"
docker build -t "familyhub/backup:${version}" "$here/backup"

cat > "$out/deploy/images.env" <<ENV
IMG_POSTGRES=${PG}
IMG_GOTRUE=${GOTRUE}
IMG_POSTGREST=${POSTGREST}
IMG_REALTIME=${REALTIME}
IMG_STORAGE=${STORAGE}
IMG_GATEWAY=${CADDY}
IMG_APP=familyhub/app:${version}
IMG_WORKER=familyhub/worker:${version}
IMG_DNS=familyhub/dns:${version}
IMG_NTP=familyhub/ntp:${version}
IMG_BACKUP=familyhub/backup:${version}
FAMILYHUB_VERSION=${version}
ENV
# shellcheck disable=SC2046
docker save $(grep -E '^IMG_' "$out/deploy/images.env" | cut -d= -f2) | gzip -1 > "$out/images.tar.gz"
cp -r "$here/compose.yml" "$here/db" "$here/gateway" "$here/dns" "$here/ntp" "$here/backup" "$here/scripts" "$here/systemd" "$out/deploy/"
mkdir -p "$out/deploy/migrations" && cp "$root"/supabase/migrations/*.sql "$out/deploy/migrations/"
cp "$root/OFFLINE_INSTALL.md" "$root/OFFLINE_AUDIT.md" "$out/" 2>/dev/null || true
(cd "$out" && find . -type f ! -name SHA256SUMS ! -name SHA256SUMS.sig -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS)
ssh-keygen -Y sign -f "$key" -n familyhub-bundle "$out/SHA256SUMS" >/dev/null
tar -C "$(dirname "$out")" -cf "${out}.tar" "$(basename "$out")"
echo "Bundle: ${out}.tar ($(du -h "${out}.tar" | cut -f1)). Copy it to a USB drive."

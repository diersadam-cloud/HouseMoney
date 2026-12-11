#!/bin/bash
# Offline acceptance test: installs the real Docker Compose stack (images tagged :test) into a scratch
# directory, seals every network (no internet, not even a proxy), then runs tests/offline/*.spec.ts.
#   tests/offline/run.sh [--keep]
# Requires the images: familyhub/{app,worker,dns,ntp,backup}:test (see TESTING.md) and the pinned upstream images.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(cd "$here/../.." && pwd)"
WORK="${OFFLINE_WORK:-$(mktemp -d /tmp/familyhub-offline-XXXXXX)}"
keep=0; [[ "${1:-}" == "--keep" ]] && keep=1
echo "[offline] installing into $WORK"
cp -r "$root/deploy/offline/." "$WORK/"
mkdir -p "$WORK/migrations" "$WORK/backup-drive" && cp "$root"/supabase/migrations/*.sql "$WORK/migrations/"
cat > "$WORK/images.env" <<ENV
IMG_POSTGRES=supabase/postgres:17.11.0.006
IMG_GOTRUE=supabase/gotrue:v2.197.0
IMG_POSTGREST=postgrest/postgrest:v16.5
IMG_REALTIME=supabase/realtime:v2.147.1
IMG_STORAGE=supabase/storage-api:v1.84.19
IMG_GATEWAY=caddy:2.10-alpine
IMG_APP=familyhub/app:test
IMG_WORKER=familyhub/worker:test
IMG_DNS=familyhub/dns:test
IMG_NTP=familyhub/ntp:test
IMG_BACKUP=familyhub/backup:test
FAMILYHUB_VERSION=test
ENV
cd "$WORK"
scripts/setup.sh --host familyhub.home.arpa --ip 10.77.0.10 --subnet 10.77.0.0/24 --data-dir "$WORK/data" --backup-dir "$WORK/backup-drive" --tz America/New_York
scripts/backup-key.sh | sed -n '/^# created/,/^AGE-SECRET-KEY/p' > "$WORK/backup-key.txt"
grep -q AGE-SECRET-KEY "$WORK/backup-key.txt" || { echo "backup key not captured"; exit 1; }
touch "$WORK/backup-drive/.familyhub-backup-target"     # marks the "external drive" as the real backup target
export COMPOSE_FILE="compose.yml:compose.test.yml"
cleanup() { if [[ $keep == 0 ]]; then docker compose --env-file .env down -v --remove-orphans >/dev/null 2>&1 || true; rm -rf "$WORK" 2>/dev/null || sudo rm -rf "$WORK" 2>/dev/null || true; fi; }
trap cleanup EXIT
docker compose --env-file .env up -d --quiet-pull 2>&1 | tail -3
echo "[offline] waiting for the app to become healthy"
for i in $(seq 1 90); do
  [[ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose --env-file .env ps -q app)" 2>/dev/null)" == healthy ]] && break
  if [[ $i == 90 ]]; then docker compose --env-file .env logs --tail 40 migrate app; exit 1; fi
  sleep 5
done
docker compose --env-file .env logs migrate | tail -2
echo "[offline] network isolation"
scripts/check-isolation.sh
cd "$root"
# The browser must talk to the sealed network directly, never through a proxy from the environment.
pw() { OFFLINE_DIR="$WORK" env -u HTTPS_PROXY -u https_proxy -u HTTP_PROXY -u http_proxy -u ALL_PROXY -u all_proxy -u GLOBAL_AGENT_HTTPS_PROXY -u npm_config_https_proxy npx playwright test -c tests/offline/playwright.config.ts --trace off "$@"; }
pw

if [[ "${SKIP_POWER_TEST:-0}" != 1 ]]; then
  echo "[offline] simulated power cut: SIGKILL to every container and to Docker itself, no clean shutdown"
  pkill -9 -f containerd-shim || true; pkill -9 -x dockerd || true; pkill -9 -x containerd || true
  sleep 3
  echo "[offline] power back: starting Docker as the boot would"
  if command -v systemctl >/dev/null && systemctl is-system-running >/dev/null 2>&1; then systemctl start docker
  else (nohup containerd >/dev/null 2>&1 &); sleep 2; (nohup dockerd --containerd=/run/containerd/containerd.sock >/dev/null 2>&1 &); fi
  for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
  cd "$WORK"
  for i in $(seq 1 90); do
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose --env-file .env ps -q app)" 2>/dev/null)" == healthy ]] && break
    [[ $i == 90 ]] && { docker compose --env-file .env ps -a; exit 1; }
    sleep 5
  done
  echo "[offline] containers after the power cut:"; docker compose --env-file .env ps -a --format '{{.Service}}: {{.Status}}'
  # Every long-running service must be running again (not restarting or exited).
  for svc in db auth rest realtime storage app worker gateway dns ntp backup; do
    for _ in $(seq 1 24); do [[ "$(docker inspect -f '{{.State.Status}}' "$(docker compose --env-file .env ps -aq "$svc")" 2>/dev/null)" == running ]] && break; sleep 5; done
    st=$(docker inspect -f '{{.State.Status}} (restarts: {{.RestartCount}})' "$(docker compose --env-file .env ps -aq "$svc")" 2>/dev/null || echo missing)
    [[ "$st" == running* ]] || { echo "[offline] FAIL: $svc is $st after the power cut"; docker compose --env-file .env logs --tail 20 "$svc"; exit 1; }
  done
  cd "$root"
  pw --grep @after-power
fi
echo "[offline] ALL OFFLINE ACCEPTANCE TESTS PASSED"

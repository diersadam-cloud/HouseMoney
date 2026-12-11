#!/bin/bash
# Proves the running stack has no way to reach the internet. Exit 0 only if every probe FAILS.
#   scripts/check-isolation.sh [compose args...]
set -uo pipefail
cd "$(dirname "$0")/.."
dc() { docker compose --env-file .env "$@"; }
fail=0
probe() { # service, description, command
  if dc exec -T "$1" sh -c "$3" >/dev/null 2>&1; then echo "FAIL  $1 could $2"; fail=1; else echo "ok    $1 cannot $2"; fi
}
probe app "open https://example.com" "node -e \"fetch('https://example.com',{signal:AbortSignal.timeout(5000)}).then(()=>process.exit(0),()=>process.exit(1))\""
probe app "connect to 1.1.1.1:443" "node -e \"require('net').connect({host:'1.1.1.1',port:443,timeout:5000}).on('connect',()=>process.exit(0)).on('error',()=>process.exit(1)).on('timeout',()=>process.exit(1))\""
probe app "resolve example.com" "node -e \"require('dns').promises.lookup('example.com').then(()=>process.exit(0),()=>process.exit(1))\""
probe worker "open https://example.com" "node -e \"fetch('https://example.com',{signal:AbortSignal.timeout(5000)}).then(()=>process.exit(0),()=>process.exit(1))\""
probe gateway "open https://example.com" "wget -q -T 5 -O /dev/null https://example.com"
probe backup "connect to 1.1.1.1:443" "timeout 5 bash -c 'echo > /dev/tcp/1.1.1.1/443'"
exit $fail

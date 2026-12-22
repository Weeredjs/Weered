#!/usr/bin/env bash
# Weered and Fathom share this droplet. In a Weered flood, Fathom has to keep
# working (flood readiness 2026-11-02):
#   - Weered's two processes, and everything they start, run at nice 5, so
#     under contention Fathom (nice 0) gets the CPU first.
#   - Weered's own containers, LiveKit and Redis, get the ceilings written in
#     docker-compose.yml. This file had numbers of its own, and put the voice
#     server back to the old ones at each deploy (hardening 2026-12-22).
#   - Postgres is NOT capped: the same container holds Fathom's database
#     (ubep) beside Weered's. Weered's share is bounded by its small Prisma
#     connection pool instead.
#   - The heap ceilings are set where the processes start (scripts/deploy.sh).
# Safe to run any time; scripts/deploy.sh runs it after every restart.
set -uo pipefail
COMPOSE="$(cd "$(dirname "$0")/.." && pwd)/docker-compose.yml"

tree() {
  echo "$1"
  for c in $(pgrep -P "$1"); do tree "$c"; done
}

for app in weered-api weered-web; do
  pid=$(pm2 pid "$app" 2>/dev/null | tail -1)
  if [ -z "$pid" ] || [ "$pid" = "0" ]; then continue; fi
  for p in $(tree "$pid"); do renice -n 5 -p "$p" >/dev/null 2>&1 || true; done
done

# One of a service's settings in docker-compose.yml: setting livekit cpus
setting() {
  awk -v name="  $1:" -v key="$2:" '
    { sub(/\r$/, "") }
    /^  [^ #]/ { here = ($0 == name) }
    here && $1 == key { print $2; exit }
  ' "$COMPOSE"
}

cap() {
  local cpus mem
  cpus="$(setting "$1" cpus)"
  mem="$(setting "$1" mem_limit)"
  if [ -z "$cpus" ] || [ -z "$mem" ]; then
    echo "!!! $1: no ceiling found in docker-compose.yml, left as it is"
    return 0
  fi
  if docker update --cpus "$cpus" --memory "$mem" --memory-swap "$mem" "weered_$1" >/dev/null 2>&1; then
    echo ">>> $1: $cpus cores, $mem"
  else
    echo "!!! $1: ceiling not set (is weered_$1 running?)"
  fi
}
cap livekit
cap redis

echo ">>> Fathom fence: Weered at nice 5; Postgres shared, uncapped"

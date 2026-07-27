#!/usr/bin/env bash
# One command for the demo take.
#
# The deployed service charges for a call, and the demo wallet holds nothing, so paying our own
# x402 challenge is not possible. This boots a local instance with the paywall off — same code,
# same Vapi number, same production signing key, so the envelope and its signature are identical
# to what the paid endpoint would return — then runs the demo against it.
#
#   ./scripts/demo-local.sh              # place the call
#   ./scripts/demo-local.sh <call-id>    # re-fetch an earlier call's envelope

set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
PORT="${PORT:-8080}"
cd "$ROOT" || exit 1

dim() { printf '\033[2m%s\033[0m\n' "$1"; }

if [ ! -f .env ]; then
  echo "no .env here — copy .env.example and fill it in"; exit 1
fi

paywall_on() {  # a healthy server is not necessarily the right server
  curl -sf "http://localhost:$PORT/health" 2>/dev/null \
    | python3 -c "import sys,json;print('yes' if json.load(sys.stdin).get('paymentsEnabled') else 'no')" 2>/dev/null
}

# Reuse a running instance only if its paywall is off. An ordinary `npm run dev` server has
# PAY_TO set and will answer /health perfectly well while refusing every call with a 402.
STATE=$(paywall_on)
if [ "$STATE" = "yes" ]; then
  dim "an instance is running on :$PORT with the paywall ON — restarting it for the demo…"
  pkill -f "src/server.js" 2>/dev/null
  sleep 1.5
  STATE=""
fi

if [ -z "$STATE" ] || [ "$STATE" != "no" ]; then
  dim "starting a local instance on :$PORT (paywall off)…"
  PAY_TO= node --env-file=.env -e "process.env.PAY_TO=''; await import('./src/server.js');" \
    > /tmp/dial-demo-server.log 2>&1 &
  for _ in $(seq 1 25); do
    sleep 0.4
    [ "$(paywall_on)" = "no" ] && break
  done
fi

if [ "$(paywall_on)" != "no" ]; then
  echo "could not get a paywall-free instance on :$PORT"
  echo "something else may be holding the port — check /tmp/dial-demo-server.log"
  tail -5 /tmp/dial-demo-server.log 2>/dev/null
  exit 1
fi

if ! curl -sf "http://localhost:$PORT/health" >/dev/null 2>&1; then
  echo "server did not come up — see /tmp/dial-demo-server.log"; tail -5 /tmp/dial-demo-server.log; exit 1
fi

MODE=$(curl -s "http://localhost:$PORT/health" | python3 -c "import sys,json;print(json.load(sys.stdin)['mode'])")
if [ "$MODE" != "live" ]; then
  echo "server is in '$MODE' mode — it will not place a real call."
  echo "check VAPI_API_KEY and VAPI_PHONE_NUMBER_ID in .env"; exit 1
fi

dim "ready — mode=live"
echo
DIAL_BASE="http://localhost:$PORT" exec "$HERE/demo.sh" "$@"

#!/usr/bin/env bash
# Demo driver: one command, live progress, readable result.
#
# The deployed service is async — a phone call outlives an HTTP request — so this starts the
# call, polls for the envelope, and prints the parts worth looking at. Safe to re-run: if the
# poll is interrupted, the call still completed and the envelope is retrievable by id.
#
#   ./scripts/demo.sh                 # uses scripts/demo-claims.json
#   ./scripts/demo.sh <call-id>       # re-fetch an earlier call's envelope

set -uo pipefail
BASE="${DIAL_BASE:-https://dial-woad.vercel.app}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# demo-claims.json is committed with a placeholder number, because a real one does not belong
# in a public repo. Drop a gitignored demo-claims.local.json next to it to dial for real.
CLAIMS="${DIAL_CLAIMS:-}"
if [ -z "$CLAIMS" ]; then
  if [ -f "$HERE/demo-claims.local.json" ]; then
    CLAIMS="$HERE/demo-claims.local.json"
  else
    CLAIMS="$HERE/demo-claims.json"
  fi
fi

b()  { printf '\033[1m%s\033[0m\n' "$1"; }
dim(){ printf '\033[2m%s\033[0m\n' "$1"; }

show() {  # pretty-print the envelope's headline facts
  python3 - "$1" <<'PY'
import json, sys
e = json.load(open(sys.argv[1]))
r, ev, p = e['result'], e['evidence'], e['proof']
G, R, Y, D, B = '\033[32m', '\033[31m', '\033[33m', '\033[2m', '\033[1m'; X = '\033[0m'
col = G if r['verdict'] == 'CONFIRMED' else (R if r['verdict'] in ('DENIED', 'PARTIAL') else Y)
print(f"\n{B}VERDICT{X}  {col}{r['verdict']}{X}   "
      f"{D}answered by {r['answered_by']} · {r['duration_s']}s{X}\n")
for c in r['claim_results']:
    mark = {'confirmed': f'{G}✓{X}', 'denied': f'{R}✗{X}'}.get(c['result'], f'{Y}?{X}')
    print(f"  {mark} {c['claim']}")
    if c.get('quote'):
        print(f"      {D}“{c['quote']}”{X}")
print(f"\n{B}EVIDENCE{X}")
print(f"  {D}transcript{X}  {ev['transcript_hash']}")
print(f"  {D}recording {X}  {ev['recording_hash'] or '(none)'}")
ok = e['self_checks_passed'] == e['self_checks_total']
print(f"\n{B}PROOF{X}")
print(f"  {D}content   {X}  {p['content_hash']}")
print(f"  {D}signature {X}  {p['signature'][:34]}…")
print(f"  {(G if ok else Y)}{e['self_checks_passed']}/{e['self_checks_total']} self-checks passed{X}  "
      f"{D}secp256k1{X}\n")
PY
}

# Re-fetch mode
if [ $# -ge 1 ]; then
  curl -s "$BASE/v1/calls/$1" -o /tmp/dial_env.json
  if python3 -c "import json,sys;sys.exit(0 if 'proof' in json.load(open('/tmp/dial_env.json')) else 1)" 2>/dev/null; then
    show /tmp/dial_env.json
    exit 0
  fi
  b "no envelope for call $1"
  python3 -c "
import json
d=json.load(open('/tmp/dial_env.json'))
print('  ' + (d.get('message') or d.get('error') or d.get('status') or json.dumps(d)[:200]))" 2>/dev/null \
    || dim "  (unreadable response)"
  exit 1
fi

b "→ asking Dial to verify the counterparty"
# The destination is masked on screen the same way the envelope masks it: this output ends up
# in demo recordings, and a real phone number does not belong in one.
python3 -c "
import json
d=json.load(open('$CLAIMS'))
p=d['phone']
print('  calling', (p[:3] + '*'*max(0,len(p)-7) + p[-4:]) if len(p) > 7 else '(redacted)')
[print('   ·', c) for c in d['claims']]"
echo

START=$(curl -s -X POST "$BASE/v1/verify-business" -H 'Content-Type: application/json' -d @"$CLAIMS")
ID=$(printf '%s' "$START" | python3 -c "import sys,json;print(json.load(sys.stdin).get('call_id',''))" 2>/dev/null)

if [ -z "$ID" ]; then
  # Synchronous deployment returns the envelope directly.
  printf '%s' "$START" > /tmp/dial_env.json
  if python3 -c "import json;json.load(open('/tmp/dial_env.json'))['proof']" 2>/dev/null; then
    show /tmp/dial_env.json; exit 0
  fi
  b "✗ could not start the call"; printf '%s\n' "$START"; exit 1
fi

dim "  call $ID — the phone is ringing"
echo

for i in $(seq 1 40); do
  sleep 6
  curl -s "$BASE/v1/calls/$ID" -o /tmp/dial_env.json
  if python3 -c "import json,sys;sys.exit(0 if 'proof' in json.load(open('/tmp/dial_env.json')) else 1)" 2>/dev/null; then
    show /tmp/dial_env.json
    dim "  re-fetch anytime:  ./scripts/demo.sh $ID"
    exit 0
  fi
  printf '\033[2m  … on the call (%ds)\033[0m\r' $((i * 6))
done

echo
b "timed out waiting — the call may still be running"
dim "  fetch it later with:  ./scripts/demo.sh $ID"
exit 1

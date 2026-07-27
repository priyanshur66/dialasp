#!/usr/bin/env bash
# Pre-registration self-check. OKX review runs the equivalent of this against the live
# endpoint; if any line below fails, registration will be rejected.
#
#   ./scripts/selfcheck.sh                       # against localhost
#   ./scripts/selfcheck.sh https://your.app      # against the deployed service

set -uo pipefail
BASE="${1:-http://localhost:8080}"
PASS=0
FAIL=0

ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; PASS=$((PASS+1)); }
bad()  { printf '  \033[31m✗\033[0m %s\n' "$1"; FAIL=$((FAIL+1)); }
head_() { printf '\n\033[1m%s\033[0m\n' "$1"; }

echo "Dial self-check against $BASE"

head_ "1. Free endpoint returns 200 + a result"
CODE=$(curl -s -o /tmp/dial_cap.json -w '%{http_code}' -X POST "$BASE/v1/capabilities")
[ "$CODE" = "200" ] && ok "POST /v1/capabilities -> 200" || bad "POST /v1/capabilities -> $CODE (expected 200)"
python3 -c "import json,sys; d=json.load(open('/tmp/dial_cap.json')); sys.exit(0 if d.get('tools') else 1)" 2>/dev/null \
  && ok "capabilities lists tools" || bad "capabilities response has no tools"

head_ "2. Paid endpoint returns 402 + PAYMENT-REQUIRED"
CODE=$(curl -s -D /tmp/dial_h.txt -o /dev/null -w '%{http_code}' -X POST "$BASE/v1/verify-business" \
  -H 'Content-Type: application/json' -d '{"phone":"+14155550123","claims":["self-check"]}')
[ "$CODE" = "402" ] && ok "POST /v1/verify-business -> 402" || bad "POST /v1/verify-business -> $CODE (expected 402)"

CHALLENGE=$(grep -i '^payment-required:' /tmp/dial_h.txt | sed 's/^[Pp]ayment-[Rr]equired: //' | tr -d '\r')
if [ -n "$CHALLENGE" ]; then
  ok "PAYMENT-REQUIRED header present"
  echo "$CHALLENGE" | base64 -d > /tmp/dial_ch.json 2>/dev/null \
    && ok "header is valid base64" || bad "header is not decodable base64"
  # Sub-checks run in python but must feed back into the pass/fail tally, so the script
  # writes one PASS/FAIL line per check and the shell counts them.
  python3 - "$BASE" > /tmp/dial_checks.txt <<'PY'
import json, sys

base = sys.argv[1]
BURN = '0x000000000000000000000000000000000000dead'
try:
    d = json.load(open('/tmp/dial_ch.json'))
except Exception as e:
    print(f'FAIL|challenge is not valid JSON: {e}')
    sys.exit(0)

a = (d.get('accepts') or [{}])[0]
url = str(d.get('resource', {}).get('url', ''))
pay_to = (a.get('payTo') or '').lower()
local = base.startswith('http://localhost') or base.startswith('http://127.')

checks = [
    ('x402Version is 2',         d.get('x402Version') == 2, False),
    ('resource.url is https',    url.startswith('https://'), local),
    ('network is eip155:196',    a.get('network') == 'eip155:196', False),
    ('scheme is exact',          a.get('scheme') == 'exact', False),
    ('asset is the USD-T0 contract',
     (a.get('asset') or '').lower() == '0x779ded0c9e1022225f8e0630b35a9b54be713736', False),
    ('amount is set',            bool(a.get('amount')), False),
    ('payTo is a real address',
     pay_to.startswith('0x') and len(pay_to) == 42 and pay_to != BURN, local),
    ('maxTimeoutSeconds is set', bool(a.get('maxTimeoutSeconds')), False),
]
for name, passed, only_local in checks:
    if passed:
        print(f'PASS|{name}')
    elif only_local:
        print(f'SKIP|{name} (expected against localhost)')
    else:
        print(f'FAIL|{name}')
PY
  while IFS='|' read -r verdict label; do
    case "$verdict" in
      PASS) ok "$label" ;;
      FAIL) bad "$label" ;;
      SKIP) printf '  \033[33m—\033[0m %s\n' "$label" ;;
    esac
  done < /tmp/dial_checks.txt
else
  bad "PAYMENT-REQUIRED header missing"
fi

head_ "3. MCP surface"
curl -s -X POST "$BASE/mcp" -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' -o /tmp/dial_mcp.json
python3 -c "import json,sys; d=json.load(open('/tmp/dial_mcp.json')); sys.exit(0 if d.get('result',{}).get('tools') else 1)" 2>/dev/null \
  && ok "tools/list returns tools" || bad "tools/list did not return tools"

head_ "4. Health"
python3 -c "
import json,urllib.request
d=json.load(urllib.request.urlopen('$BASE/health'))
print('  mode:', d['mode'], '| payments:', d['paymentsEnabled'], '| settlement:', d['settlementEnabled'])
if d['missing']: print('  \033[33m!\033[0m still unset:', ', '.join(d['missing']))
" 2>/dev/null || bad "/health unreachable"

printf '\n\033[1m%d passed, %d failed\033[0m\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ] || echo "Fix the failures above before registering the ASP."
exit $([ "$FAIL" -eq 0 ] && echo 0 || echo 1)

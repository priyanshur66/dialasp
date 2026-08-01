#!/usr/bin/env bash
# Polls the OKX listing review until the verdict changes, then exits.
#
# Exit 0 = approved and live. Exit 2 = rejected (reason printed). Exit 3 = still pending when
# the watch window ran out. Writes every observation to /tmp/dial-listing-watch.log so a run
# that ends unattended can still be read afterwards.

export PATH="$HOME/.local/bin:$PATH"
AGENT_ID="${1:-9753}"
INTERVAL="${INTERVAL:-300}"     # seconds between checks
MAX_CHECKS="${MAX_CHECKS:-96}"  # 96 x 5min = 8 hours
LOG=/tmp/dial-listing-watch.log

say() { printf '%s  %s\n' "$(date -u '+%Y-%m-%d %H:%M:%SUTC')" "$1" | tee -a "$LOG"; }

say "watching agent #$AGENT_ID every ${INTERVAL}s (max $MAX_CHECKS checks)"

for i in $(seq 1 "$MAX_CHECKS"); do
  STATE=$(onchainos agent get-my-agents 2>/dev/null | python3 -c "
import sys,json
try:
    a=json.load(sys.stdin)['data']['list'][0]['agentList'][0]
    print('%s|%s|%s' % (a.get('approvalLabel') or '?', a.get('statusLabel') or '?', (a.get('approvalRemark') or '').replace('|',' ')))
except Exception as e:
    print('ERROR|%s|' % e)
" 2>/dev/null)

  LABEL="${STATE%%|*}"
  REST="${STATE#*|}"
  STATUS="${REST%%|*}"
  REMARK="${REST#*|}"
  PUBLIC=$(curl -s -o /dev/null -w '%{http_code}' -L "https://www.okx.ai/agents/$AGENT_ID" 2>/dev/null)

  say "check $i/$MAX_CHECKS — approval='$LABEL' status='$STATUS' public=$PUBLIC"

  case "$LABEL" in
    *"under review"*)
      ;;  # keep waiting
    *"rejected"*)
      say "REJECTED"
      say "reason: $REMARK"
      exit 2
      ;;
    ERROR)
      say "could not read status (transient) — continuing"
      ;;
    *)
      say "VERDICT CHANGED: approval='$LABEL' status='$STATUS' public=$PUBLIC"
      [ "$PUBLIC" = "200" ] && say "listing URL: https://www.okx.ai/agents/$AGENT_ID"
      exit 0
      ;;
  esac

  sleep "$INTERVAL"
done

say "still 'under review' after $MAX_CHECKS checks — watch window ended"
exit 3

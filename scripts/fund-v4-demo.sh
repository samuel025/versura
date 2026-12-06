#!/usr/bin/env bash
# Tops up the organizer and the DEMO wallets for the v4 demo round, using GNOT that earlier demo payouts left in the
# demo payout wallets (all held by the project author). No key password is needed: it uses the demo wallets' own password file.
#   bash scripts/fund-v4-demo.sh
# Demo wallets are held by the project author. Not organic usage.
set -uo pipefail
cd "$(dirname "$0")/.."
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; ORG="$NS"; CHAIN="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"; RPC="https://rpc.onyx.testnets.gno.land"
D="$HOME/.versura-demo"; PW="$(cat "$D/password")"; LOG="deployments/onyx.md"
ORG_TARGET="${ORG_TARGET:-12000000}"
addr() { awk -v k="$1" '$1==k{print $2}' "$D/addresses.txt"; }
bal() { python3 -I - "$RPC" "$1" <<'PY'
import json, sys, base64, urllib.request
r = json.load(urllib.request.urlopen(sys.argv[1] + '/abci_query?path=%22auth%2Faccounts%2F' + sys.argv[2] + '%22', timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data"); c = json.loads(base64.b64decode(d))["BaseAccount"]["coins"] if d else ""
print(c.split("ugnot")[0] or 0)
PY
}
send() { # from to amount
  local out; out=$(printf '%s\n' "$PW" | gnokey maketx send -home "$D/gnohome" -insecure-password-stdin -send "${3}ugnot" -to "$2" \
    -gas-fee 30000ugnot -gas-wanted 3000000 -broadcast -chainid "$CHAIN" -remote "$REMOTE" "$1" 2>&1)
  echo "$out" | grep -q "^OK!" || { echo "$out" | grep -m3 -E "Data:|rror"; return 1; }
  echo "- sent ${3}ugnot from $1 to $4, height $(echo "$out" | awk '/^HEIGHT:/{print $2}') tx \`$(echo "$out" | awk '/^TX HASH:/{print $3}')\`" >> "$LOG"
}
{ echo ""; echo "## Funding for the v4 demo $(date -u +%Y-%m-%dT%H:%MZ) (demo wallets, author-controlled)"; echo "GNOT moved between the author's own demo wallets so the organizer can deploy v4 and open a demo round."; } >> "$LOG"
have=$(bal "$ORG")
if [ "$have" -lt "$ORG_TARGET" ]; then
  need=$((ORG_TARGET - have)); echo "Organizer has $have, sending $need from demo-payout1"
  send demo-payout1 "$ORG" "$need" organizer || { echo "FAILED"; exit 1; }
else echo "Organizer already has enough ($have)"; fi
# wallet target balances (ugnot): enough for a few transactions (fee 0.3 GNOT each) plus storage deposits and gifts
TARGETS="1 2300000
2 2300000
4 2300000
5 1800000
6 1800000
7 2300000
8 1500000
9 2000000
10 2000000"
while read -r n target; do
  a=$(addr demo-donor$n); h=$(bal "$a")
  if [ "$h" -ge "$target" ]; then echo "donor $n has enough"; continue; fi
  need=$((target - h)); send demo-payout2 "$a" "$need" "demo-donor$n" && echo "donor $n +$need" || echo "donor $n FAILED (see above)"
done <<< "$TARGETS"
echo; echo "Done. Next: bash scripts/deploy-v4.sh (needs your key password), then bash scripts/lifecycle-v4-organizer.sh"

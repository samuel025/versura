#!/usr/bin/env bash
# Settle every unsettled sponsor challenge of a paid-out round. Anyone may settle; this uses demo-payout1 (it pays the fee).
#   bash scripts/settle-challenges.sh <roundId>
set -uo pipefail
cd "$(dirname "$0")/.."; export PATH="$PATH:$HOME/go/bin"
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; PKG="gno.land/r/$NS/versura/challenges"; CHAIN="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"; RPC="https://rpc.onyx.testnets.gno.land"
D="$HOME/.versura-demo"; PW="$(cat "$D/password")"; LOG="deployments/onyx.md"; RID="${1:?usage: settle-challenges.sh <round id>}"
ids=$(python3 -I - "$RPC" "$PKG" "$RID" <<'PY'
import json, sys, base64, urllib.request, re
R, P, rid = sys.argv[1:4]
u = R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + (P + ".ChallengesJSON(" + rid + ")").encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
t = base64.b64decode(r.get("ResponseBase", r)["Data"]).decode()
for m in re.finditer(r'\\"id\\":(\d+),.*?\\"settled\\":(\w+)', t):
    if m.group(2) == "false": print(m.group(1))
PY
)
[ -n "$ids" ] || { echo "Nothing to settle."; exit 0; }
for id in $ids; do
  out=$(printf '%s\n' "$PW" | gnokey maketx call -home "$D/gnohome" -insecure-password-stdin -pkgpath "$PKG" -func Settle -args "$id" -gas-fee 300000ugnot -gas-wanted 80000000 -broadcast -chainid "$CHAIN" -remote "$REMOTE" demo-payout1 2>&1)
  if echo "$out" | grep -q "^OK!"; then echo "settled challenge $id"; echo "- Settle challenge $id (round $RID), height $(echo "$out" | awk '/^HEIGHT:/{print $2}') tx \`$(echo "$out" | awk '/^TX HASH:/{print $3}')\`" >> "$LOG"; else echo "FAILED challenge $id: $(echo "$out" | grep -m1 'Data:')"; fi
done
python3 -I - "$RPC" "$PKG" "$RID" <<'PY'
import json, sys, base64, urllib.request
R, P, rid = sys.argv[1:4]
u = R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + (P + ".ChallengesJSON(" + rid + ")").encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
print(base64.b64decode(r.get("ResponseBase", r)["Data"]).decode())
PY

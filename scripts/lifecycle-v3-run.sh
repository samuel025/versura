#!/usr/bin/env bash
# Step 2 (no password from the author needed): demo wallets give, wait for the end, then anyone
# finalizes and pays out. Records every transaction hash in deployments/onyx.md.
# Demo wallets are held by the project author. Not organic usage.
set -uo pipefail
cd "$(dirname "$0")/.."
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; PKG="gno.land/r/$NS/versura/v3"; CHAIN="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"; RPC="https://rpc.onyx.testnets.gno.land"
D="$HOME/.versura-demo"; PW="$(cat $D/password)"; LOG="deployments/onyx.md"; RID="${1:?usage: lifecycle-run.sh <round id>}"
call() { local key=$1 fn=$2 send=$3; shift 3; local a=(); for x in "$@"; do a+=(-args "$x"); done; local s=(); [ -n "$send" ] && s=(-send "$send")
  printf '%s\n' "$PW" | gnokey maketx call -home "$D/gnohome" -insecure-password-stdin -pkgpath "$PKG" -func "$fn" "${a[@]}" "${s[@]}" \
    -gas-fee 300000ugnot -gas-wanted 80000000 -broadcast -chainid "$CHAIN" -remote "$REMOTE" "$key" 2>&1; }
hash_of() { echo "$1" | awk '/^TX HASH:/{print $3}'; }; height_of() { echo "$1" | awk '/^HEIGHT:/{print $2}'; }
q() { python3 -I - "$RPC" "$1" <<'PY'
import json, sys, base64, urllib.request
R, expr = sys.argv[1], sys.argv[2]
r = json.load(urllib.request.urlopen(R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + expr.encode().hex(), timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data"); print(base64.b64decode(d).decode() if d else "")
PY
}
height() { curl -s -m 20 "$RPC/status" | python3 -I -c "import sys,json;print(json.load(sys.stdin)['result']['sync_info']['latest_block_height'])"; }
END=$(q "$PKG.RoundJSON($RID)" | grep -oE 'endHeight\\?":[0-9]+' | grep -oE '[0-9]+' | head -1)
echo "Round $RID ends at block $END; now $(height)"
echo "" >> "$LOG"; echo "## Lifecycle run, round $RID $(date -u +%Y-%m-%dT%H:%MZ) (demo wallets, author-controlled)" >> "$LOG"
# Refuse to start if a wallet cannot afford its gift plus fees: a half-run round is worse than none.
bal() { python3 -I - "$RPC" "$1" <<'PY'
import json, sys, base64, urllib.request
r = json.load(urllib.request.urlopen(sys.argv[1] + '/abci_query?path=%22auth%2Faccounts%2F' + sys.argv[2] + '%22', timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data"); c = json.loads(base64.b64decode(d))["BaseAccount"]["coins"] if d else ""
print(c.split("ugnot")[0] or 0)
PY
}
GIVES="1 1 1000000
2 1 1000000
5 2 1000000
6 2 1000000
8 2 500000
4 3 1000000
7 3 2000000"
while read -r d p amt; do
  a=$(awk -v k="demo-donor$d" '$1==k{print $2}' "$D/addresses.txt"); need=$((amt + 800000)); have=$(bal "$a")
  if [ "$have" -lt "$need" ]; then echo "demo-donor$d has $have ugnot but needs about $need (gift + fees). Refill first: bash scripts/refill-demo-donors.sh"; exit 1; fi
done <<< "$GIVES"
while read -r d p amt; do
  out=$(call demo-donor$d Donate "${amt}ugnot" $RID $p)
  if echo "$out" | grep -q "^OK!"; then echo "donor $d -> project $p: $amt ugnot"; echo "- demo-donor$d gave ${amt}ugnot to project $p, height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
  else echo "donor $d -> project $p FAILED: $(echo "$out" | grep -m1 -E 'Data:|rror|timed')"; fi
done <<< "$GIVES"
echo "Waiting for block $END ..."
while [ "$(height)" -le "$END" ]; do sleep 20; done
echo "Round ended at height $(height)."
out=$(call demo-donor6 Finalize "" $RID); echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH|Data:"
echo "- Finalize (called by demo-donor6; anyone may), height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
echo "$out" | grep -q "^OK!" || { echo "Finalize did not succeed; stopping"; exit 1; }
out=$(call demo-donor5 Distribute "" $RID 25); echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH|Data:"
echo "- Distribute (called by demo-donor5; anyone may), height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
echo "Final state:"; q "$PKG.RoundJSON($RID)" | head -c 1200; echo

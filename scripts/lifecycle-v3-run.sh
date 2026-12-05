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
# --- Gifts. Half-scale amounts (the split between projects is the same) so the demo wallets can afford the storage deposits.
GIVES="1 1 500000
2 1 500000
5 2 500000
6 2 500000
8 2 250000
4 3 500000
7 3 1000000"
dtotal() { q "$PKG.DonorTotal($RID,$2,\"$1\")" | grep -oE '[0-9]+' | head -1; }
addr_of() { awk -v k="demo-donor$1" '$1==k{print $2}' "$D/addresses.txt"; }
# gnokey simulates every transaction first and refuses to broadcast if the simulation fails, so a failure here sends nothing.
sim() { local key=$1 fn=$2 send=$3; shift 3; local a=(); for x in "$@"; do a+=(-args "$x"); done
  printf '%s\n' "$PW" | gnokey maketx call -home "$D/gnohome" -insecure-password-stdin -pkgpath "$PKG" -func "$fn" "${a[@]}" -send "$send" \
    -gas-fee 300000ugnot -gas-wanted 80000000 -simulate only -chainid "$CHAIN" -remote "$REMOTE" "$key" 2>&1; }
echo "Checking every gift with a simulation first (nothing is sent)..."
while read -r d p amt; do
  [ "$(dtotal "$(addr_of $d)" $p)" -ge "$amt" ] 2>/dev/null && continue   # already given (re-run)
  out=$(sim demo-donor$d Donate "${amt}ugnot" $RID $p)
  if ! echo "$out" | grep -q "GAS USED" || echo "$out" | grep -q "Error"; then
    echo "demo-donor$d -> project $p would fail:"; echo "$out" | grep -m3 -E "Data:|insufficient|rror" ; echo "Nothing was sent. Fix that first (for example: bash scripts/refill-demo-donors.sh)."; exit 1; fi
done <<< "$GIVES"
echo "All gifts simulate fine."
while read -r d p amt; do
  if [ "$(dtotal "$(addr_of $d)" $p)" -ge "$amt" ] 2>/dev/null; then echo "donor $d -> project $p: already given, skipping"; continue; fi
  ok=0
  for try in 1 2 3; do
    out=$(call demo-donor$d Donate "${amt}ugnot" $RID $p)
    if echo "$out" | grep -q "^OK!"; then ok=1; break; fi
    echo "  donor $d attempt $try failed: $(echo "$out" | grep -m1 -E 'Data:' )"
    echo "$out" | grep -qE '^TX HASH: +[A-Za-z0-9+/=]+' && break   # it reached the chain: do not retry blindly
    sleep 6
  done
  if [ "$ok" = 1 ]; then echo "donor $d -> project $p: $amt ugnot"; echo "- demo-donor$d gave ${amt}ugnot to project $p, height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
  else echo "donor $d -> project $p FAILED after retries"; fi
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

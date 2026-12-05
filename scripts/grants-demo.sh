#!/usr/bin/env bash
# Demo run of the community-grants realm (needs no password from the author; uses the demo wallets).
# A demo wallet (donor8) opens a short round, another (donor10) proposes three invented projects, eight back them,
# then anyone settles and the engine pays out. Every hash is appended to deployments/onyx.md.
# All wallets are DEMO wallets held by the project author. Not organic usage.
# Usage: bash scripts/grants-demo.sh [minutes, default 8]
set -uo pipefail
cd "$(dirname "$0")/.."
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; PKG="gno.land/r/$NS/grants"; CHAIN="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"; RPC="https://rpc.onyx.testnets.gno.land"
D="$HOME/.versura-demo"; PW="$(cat $D/password)"; LOG="deployments/onyx.md"; MIN="${1:-8}"; POOL=3000000
addr() { awk -v k="$1" '$1==k{print $2}' "$D/addresses.txt"; }
call() { local key=$1 fn=$2 send=$3; shift 3; local a=(); for x in "$@"; do a+=(-args "$x"); done; local s=(); [ -n "$send" ] && s=(-send "$send")
  printf '%s\n' "$PW" | gnokey maketx call -home "$D/gnohome" -insecure-password-stdin -pkgpath "$PKG" -func "$fn" "${a[@]}" "${s[@]}" \
    -gas-fee 300000ugnot -gas-wanted 80000000 -broadcast -chainid "$CHAIN" -remote "$REMOTE" "$key" 2>&1; }
hash_of() { echo "$1" | awk '/^TX HASH:/{print $3}'; }; height_of() { echo "$1" | awk '/^HEIGHT:/{print $2}'; }
height() { curl -s -m 20 "$RPC/status" | python3 -I -c "import sys,json;print(json.load(sys.stdin)['result']['sync_info']['latest_block_height'])"; }
q() { python3 -I - "$RPC" "$1" <<'PY'
import json, sys, base64, urllib.request
R, expr = sys.argv[1], sys.argv[2]
r = json.load(urllib.request.urlopen(R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + expr.encode().hex(), timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data"); print(base64.b64decode(d).decode() if d else "")
PY
}
[ -n "$(q "$PKG.RoundCount()")" ] || { echo "Grants realm is not deployed yet. Run: bash scripts/deploy-grants.sh"; exit 1; }
END=$(( $(height) + MIN * 60 * 10 / 37 ))   # Onyx blocks are ~3.7 s
echo "" >> "$LOG"; echo "## Community-grants demo $(date -u +%Y-%m-%dT%H:%MZ) (demo wallets, author-controlled; realm $PKG)" >> "$LOG"
step() { # label, output
  if echo "$2" | grep -q "^OK!"; then echo "ok  $1"; echo "- $1, height $(height_of "$2") tx \`$(hash_of "$2")\`" >> "$LOG"; else echo "FAILED $1: $(echo "$2" | grep -m1 -E 'Data:|rror|timed')"; return 1; fi; }
out=$(call demo-donor8 OpenRound "${POOL}ugnot" "Community grants demo (invented projects)" "$END"); step "demo-donor8 OpenRound pool $((POOL/1000000)) GNOT, ends at block $END" "$out" || exit 1
RID=$(q "$PKG.RoundCount()" | tr -dc 0-9); echo "round $RID" ; echo "- round id $RID" >> "$LOG"
i=4; for t in "Lamplight Library Nights" "Tidewater Tool Share" "Orchard Row Radio"; do
  out=$(call demo-donor10 Propose "" "$RID" "$t" "$(addr demo-payout$i)"); step "demo-donor10 Propose \"$t\" (payout demo-payout$i)" "$out" || exit 1; i=$((i+1)); done
GIVES="1 1 1000000
2 1 1000000
3 1 1000000
4 2 1000000
5 2 1000000
6 2 500000
7 3 2000000
8 3 1000000"
while read -r d p amt; do out=$(call demo-donor$d Back "${amt}ugnot" "$RID" "$p"); step "demo-donor$d Back project $p with $amt ugnot" "$out"; done <<< "$GIVES"
echo "Waiting for block $END ..."; while [ "$(height)" -le "$END" ]; do sleep 15; done
out=$(call demo-donor1 Settle "" "$RID"); step "Settle (called by demo-donor1; anyone may)" "$out" || exit 1
echo "RoundInfo:"; q "$PKG.RoundInfo($RID)"
for p in 1 2 3; do echo -n "project $p (backers, donations, score, match): "; q "$PKG.ProjectInfo($RID,$p)"; done

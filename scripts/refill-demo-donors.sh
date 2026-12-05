#!/usr/bin/env bash
# Claim the organizer's refund from the first v3 demo round, then top up the DEMO donor wallets so the
# next demo round can finish. Run it yourself so only you type the key password:
#   bash scripts/refill-demo-donors.sh
# All wallets topped up here are DEMO wallets held by the project author. Not organic usage.
set -euo pipefail
cd "$(dirname "$0")/.."
KEY="${KEY:-versura-dev}"; NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"
PKG="gno.land/r/$NS/versura/v3"; CHAIN="onyx-1"; REMOTE="https://rpc.onyx.testnets.gno.land:443"; RPC="https://rpc.onyx.testnets.gno.land"
ADDRS="${DEMO_HOME:-$HOME/.versura-demo}/addresses.txt"; LOG="deployments/onyx.md"
CALL_FEE="${CALL_FEE:-300000ugnot}"; CALL_GAS=50000000; SEND_FEE="${SEND_FEE:-30000ugnot}"; SEND_GAS=3000000
addr() { awk -v k="$1" '$1==k{print $2}' "$ADDRS"; }
balance() { python3 -I - "$RPC" "$1" <<'PY'
import json, sys, base64, urllib.request
r = json.load(urllib.request.urlopen(sys.argv[1] + '/abci_query?path=%22auth%2Faccounts%2F' + sys.argv[2] + '%22', timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data"); c = json.loads(base64.b64decode(d))["BaseAccount"]["coins"] if d else ""
print(c.split("ugnot")[0] or 0)
PY
}
read -r -s -p "Password for key '$KEY' (typed here only, not stored): " PW; echo
run() { printf '%s\n' "$PW" | "$@" -insecure-password-stdin "$KEY" 2>&1 || true; }
ok_or_die() { echo "$1" | grep -q "^OK!" || { echo "$1"; echo "FAILED"; exit 1; }; }
hash_of() { echo "$1" | awk '/^TX HASH:/{print $3}'; }; height_of() { echo "$1" | awk '/^HEIGHT:/{print $2}'; }
{ echo ""; echo "## Refill of demo wallets $(date -u +%Y-%m-%dT%H:%MZ) (demo wallets, author-controlled)"; echo "Reason: gifts in the first two v3 allowlist demo rounds failed (wallets short of GNOT for gift, fee and storage deposit), so those rounds matched nothing and their pools were refunded in full."; } >> "$LOG"

for RID in 1 2; do
  echo "==> Claim the refund of v3 round $RID (nothing was matched, so the whole pool comes back)"
  out=$(run gnokey maketx call -pkgpath "$PKG" -func RefundRemainder -args $RID -gas-fee "$CALL_FEE" -gas-wanted "$CALL_GAS" -broadcast -chainid "$CHAIN" -remote "$REMOTE")
  if echo "$out" | grep -q "^OK!"; then echo "  refund claimed"; echo "- RefundRemainder v3 round $RID height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
  elif echo "$out" | grep -qE "refund already paid|distribute first|nothing"; then echo "  nothing to claim, skipping"; else echo "$out" | grep -m2 -E "Data:|rror"; echo "  (could not claim round $RID; continuing)"; fi
done

# target balance per demo donor, in ugnot: enough for the gift, fees and a margin
TARGETS="1 1700000
2 1700000
4 1700000
5 2000000
6 2000000
7 2200000
8 1500000"
echo "==> Top up demo donors"
while read -r n target; do
  have=$(balance "$(addr demo-donor$n)")
  if [ "$have" -ge "$target" ]; then echo "  donor $n has enough"; continue; fi
  need=$((target - have))
  out=$(run gnokey maketx send -send "${need}ugnot" -to "$(addr demo-donor$n)" -gas-fee "$SEND_FEE" -gas-wanted "$SEND_GAS" -broadcast -chainid "$CHAIN" -remote "$REMOTE")
  ok_or_die "$out"; echo "  donor $n +$((need/1000))k ugnot"
  echo "- sent ${need}ugnot to demo-donor$n height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
done <<< "$TARGETS"
unset PW
echo; echo "Done. Next: bash scripts/lifecycle-v3-organizer.sh   (it creates round 2), then tell Claude."

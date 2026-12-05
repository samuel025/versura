#!/usr/bin/env bash
# Step 1 of the full-lifecycle demo: open a SHORT round (default 12 minutes) with invented projects.
# Run it yourself so only you type the key password:   bash scripts/lifecycle-v3-organizer.sh
# Afterwards the demo wallets give, anyone finalizes and pays out (scripts/lifecycle-v3-run.sh).
# Demo wallets are held by the project author. Not organic usage.
set -euo pipefail
cd "$(dirname "$0")/.."
KEY="${KEY:-versura-dev}"; NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"
PKG="gno.land/r/$NS/versura/v3"; CHAIN="onyx-1"; REMOTE="https://rpc.onyx.testnets.gno.land:443"; RPC="https://rpc.onyx.testnets.gno.land"
DEMO_HOME="${DEMO_HOME:-$HOME/.versura-demo}"; ADDRS="$DEMO_HOME/addresses.txt"; LOG="deployments/onyx.md"
MINUTES="${MINUTES:-6}"; POOL="${POOL:-5000000}"
FEE="${CALL_FEE:-300000ugnot}"; GAS=50000000
addr() { awk -v k="$1" '$1==k{print $2}' "$ADDRS"; }
# Right after a deploy the node's query side can lag for a few seconds: wait until the realm answers.
for i in $(seq 1 30); do
  if python3 - "$RPC" "$PKG" <<'PY'
import json, sys, urllib.request
R, pkg = sys.argv[1], sys.argv[2]
u = R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + (pkg + ".RoundCount()").encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
sys.exit(0 if r.get("ResponseBase", r).get("Data") else 1)
PY
  then break; fi
  [ "$i" = 30 ] && { echo "The v3 realm is not answering yet. Deploy it first (bash scripts/deploy-v3.sh) or wait a minute."; exit 1; }
  echo "Waiting for the v3 realm to become queryable ($i)..."; sleep 4
done
# The organizer pays the pool plus a 0.3 GNOT fee for each of five transactions: check before asking for the password.
ORG_ADDR_CHECK="$(gnokey list 2>/dev/null | awk -v k="$KEY" '$2==k{for(i=1;i<=NF;i++) if($i=="addr:") print $(i+1)}')"
HAVE=$(python3 -I - "$RPC" "$ORG_ADDR_CHECK" <<'PY'
import json, sys, base64, urllib.request
r = json.load(urllib.request.urlopen(sys.argv[1] + '/abci_query?path=%22auth%2Faccounts%2F' + sys.argv[2] + '%22', timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data"); c = json.loads(base64.b64decode(d))["BaseAccount"]["coins"] if d else ""
print(c.split("ugnot")[0] or 0)
PY
)
NEED=$((POOL + 2500000))
if [ -n "$HAVE" ] && [ "$HAVE" -lt "$NEED" ]; then
  echo "The organizer has $((HAVE/1000)) milli-GNOT but needs about $((NEED/1000)) (pool + fees)."
  echo "Top it up first, for example:  bash scripts/fund-organizer-from-payouts.sh   (or use the faucet), then run this again."; exit 1
fi
read -r -s -p "Password for key '$KEY' (typed here only, not stored): " PW; echo
run() { printf '%s\n' "$PW" | "$@" -insecure-password-stdin "$KEY" 2>&1 || true; }
ok_or_die() { echo "$1" | grep -q "^OK!" || { echo "$1"; echo "FAILED (nothing further was sent)"; exit 1; }; }
hash_of() { echo "$1" | awk '/^TX HASH:/{print $3}'; }; height_of() { echo "$1" | awk '/^HEIGHT:/{print $2}'; }
END=$(python3 - "$RPC" "$MINUTES" <<'PY'
import json, sys, urllib.request, datetime
R, mins = sys.argv[1], float(sys.argv[2])
g = lambda p: json.load(urllib.request.urlopen(R + p, timeout=30))["result"]
st = g("/status"); h = int(st["sync_info"]["latest_block_height"]); t = st["sync_info"]["latest_block_time"]
b = g(f"/block?height={h-500}")["block"]["header"]["time"]
p = lambda s: datetime.datetime.fromisoformat(s.replace("Z", "+00:00")[:26] + "+00:00")
print(int(h + mins * 60 / ((p(t) - p(b)).total_seconds() / 500)))
PY
)
echo "Round will end at block $END (~$MINUTES minutes)."
{ echo ""; echo "## Allowlist demo round (short, v3) $(date -u +%Y-%m-%dT%H:%MZ)"; echo "Wallets other than the organizer are DEMO wallets held by the project author. Not organic usage."; } >> "$LOG"
echo "==> CreateRound"
out=$(run gnokey maketx call -pkgpath "$PKG" -func CreateRound \
  -args "Allowlist demo (short round)" \
  -args "A short demo of the organizer allowlist. Only 4 wallets are listed and unlisted wallets earn no match, so a project backed by three unlisted wallets gets none while listed backers do. Projects are invented and every wallet is held by the Versura author. Not organic usage." \
  -args "https://github.com/samuel025/versura" -args "$END" -args 100000 -args 2000000 -args 0 -args true -args false -args 0 \
  -send "${POOL}ugnot" -gas-fee "$FEE" -gas-wanted "$GAS" -broadcast -chainid "$CHAIN" -remote "$REMOTE")
ok_or_die "$out"; echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH"
echo "- CreateRound: pool $((POOL/1000000)) GNOT, ends at block $END, height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
RID=$(python3 - "$RPC" "$PKG" <<'PY'
import json, sys, base64, urllib.request
R, pkg = sys.argv[1], sys.argv[2]
u = R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + (pkg + ".RoundCount()").encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
print("".join(c for c in base64.b64decode(r.get("ResponseBase", r)["Data"]).decode() if c.isdigit()))
PY
)
echo "Round id: $RID"; echo "- round id $RID" >> "$LOG"
echo "==> ListWallets (demo-donor1, 2, 4 and 7 are the trusted wallets)"
LISTED="$(addr demo-donor1),$(addr demo-donor2),$(addr demo-donor4),$(addr demo-donor7)"
out=$(run gnokey maketx call -pkgpath "$PKG" -func ListWallets -args "$RID" -args "$LISTED" \
  -gas-fee "$FEE" -gas-wanted "$GAS" -broadcast -chainid "$CHAIN" -remote "$REMOTE")
ok_or_die "$out"; echo "- ListWallets (demo-donor1, 2, 4, 7) height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
NAMES=("Cinderfall Lantern Club" "Bramble Hill Seed Swap" "Nettlewick Radio")
DESCS=("Lanterns and lamplighting nights for the old quarter. Invented project; demo payout address held by the Versura author." "A seasonal swap of seeds and cuttings. Invented project; demo payout address held by the Versura author." "A one-room community radio station. Invented project; demo payout address held by the Versura author.")
for i in 0 1 2; do
  echo "==> AddProject ${NAMES[$i]}"
  out=$(run gnokey maketx call -pkgpath "$PKG" -func AddProject -args "$RID" -args "${NAMES[$i]}" -args "${DESCS[$i]}" -args "$(addr demo-payout$((i+1)))" \
    -gas-fee "$FEE" -gas-wanted "$GAS" -broadcast -chainid "$CHAIN" -remote "$REMOTE")
  ok_or_die "$out"; echo "- AddProject ${NAMES[$i]} height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
done
unset PW
echo; echo "Done. Round $RID ends at block $END. Tell Claude it finished: the demo wallets will give, then finalize and pay out."

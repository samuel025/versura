#!/usr/bin/env bash
# Seed Versura's demo round #2 on the v1 realm: the steps that need the organizer key.
# The 10 demo donor wallets were funded earlier, so this script no longer funds anyone.
# Run it yourself so only you type the key password:   bash scripts/seed-organizer.sh
#
# Honesty: every wallet funded here is a DEMO wallet held by the project author. The round is
# created with demo=true, so the app and Render() label it "Demo round seeded by the project
# author. Not organic usage." Demo wallets do not count as adoption or retention.
set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${KEY:-versura-dev}"
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"
PKG="gno.land/r/$NS/versura/v1"
CHAIN="onyx-1"; REMOTE="https://rpc.onyx.testnets.gno.land:443"; RPC="https://rpc.onyx.testnets.gno.land"
DEMO_HOME="${DEMO_HOME:-$HOME/.versura-demo}"
ADDRS="$DEMO_HOME/addresses.txt"
POOL="${POOL:-50000000}"          # ugnot: 50 GNOT matching pool
FUND="${FUND:-12000000}"          # ugnot given to each demo donor
DAYS="${DAYS:-8}"                 # round length
LOG="deployments/onyx.md"
CALL_FEE="${CALL_FEE:-200000ugnot}"; CALL_GAS=50000000
SEND_FEE="${SEND_FEE:-30000ugnot}"; SEND_GAS=3000000

[ -f "$ADDRS" ] || { echo "missing $ADDRS"; exit 1; }
addr() { awk -v k="$1" '$1==k{print $2}' "$ADDRS"; }
# The realm must be deployed first (bash scripts/deploy-v1.sh); fail early with a clear message.
if ! python3 - "$RPC" "$PKG" <<'PY'
import json, sys, urllib.request
R, pkg = sys.argv[1], sys.argv[2]
u = R + '/abci_query?path=%22vm%2Fqfile%22&data=0x' + pkg.encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
sys.exit(0 if r.get("ResponseBase", r).get("Data") else 1)
PY
then echo "The v1 realm ($PKG) is not deployed yet."; echo "Run this first:  bash scripts/deploy-v1.sh"; exit 1; fi

read -r -s -p "Password for key '$KEY' (typed here only, not stored): " PW; echo

# Never let a failed command end the script silently: capture its output and show it.
run() { printf '%s\n' "$PW" | "$@" -insecure-password-stdin "$KEY" 2>&1 || true; }
ok_or_die() { echo "$1" | grep -q "^OK!" || { echo "$1"; echo "FAILED (nothing further was sent)"; exit 1; }; }

# Read-only chain queries, so the script can be re-run safely after a failure.
qeval() { python3 - "$RPC" "$PKG.$1" <<'PY'
import json, sys, base64, urllib.request
R, expr = sys.argv[1], sys.argv[2]
u = R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + expr.encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data")
print(base64.b64decode(d).decode() if d else "")
PY
}
balance() { python3 - "$RPC" "$1" <<'PY'
import json, sys, base64, urllib.request
R, a = sys.argv[1], sys.argv[2]
r = json.load(urllib.request.urlopen(R + '/abci_query?path=%22auth%2Faccounts%2F' + a + '%22', timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data")
c = json.loads(base64.b64decode(d))["BaseAccount"]["coins"] if d else ""
print(c.split("ugnot")[0] or 0)
PY
}
hash_of() { echo "$1" | awk '/^TX HASH:/{print $3}'; }
height_of() { echo "$1" | awk '/^HEIGHT:/{print $2}'; }

# End height = current height + DAYS of blocks, from the measured block time.
END=$(python3 - "$RPC" "$DAYS" <<'PY'
import json, sys, urllib.request, datetime
R, days = sys.argv[1], float(sys.argv[2])
g = lambda p: json.load(urllib.request.urlopen(R + p, timeout=30))["result"]
st = g("/status"); h = int(st["sync_info"]["latest_block_height"]); t = st["sync_info"]["latest_block_time"]
b = g(f"/block?height={h-500}")["block"]["header"]["time"]
p = lambda s: datetime.datetime.fromisoformat(s.replace("Z", "+00:00")[:26] + "+00:00")
spb = (p(t) - p(b)).total_seconds() / 500
print(int(h + days * 86400 / spb))
PY
)
echo "Round will end at block $END (~$DAYS days)."

{ echo ""; echo "## Demo round #2 seeding (v1 realm) $(date -u +%Y-%m-%dT%H:%MZ)"; echo "All wallets below except the organizer are DEMO wallets held by the project author."; } >> "$LOG"

echo "==> Organizer name (Versura requires a registered name, free; see r/sys/namereg)"
ORG_ADDR="$(gnokey list 2>/dev/null | awk -v k="$KEY" '$2==k{for(i=1;i<=NF;i++) if($i=="addr:") print $(i+1)}')"
ORG_NAME="${ORG_NAME:-nym-versuraorg001}"
if python3 - "$RPC" "$ORG_ADDR" <<'PY'
import json, sys, base64, urllib.request
R, a = sys.argv[1], sys.argv[2]
u = R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + ('gno.land/r/sys/users.ResolveAddress("%s")' % a).encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data")
sys.exit(0 if d and b"(nil" not in base64.b64decode(d) else 1)
PY
then echo "  organizer already has a name, skipping"; else
  out=$(run gnokey maketx call -pkgpath "gno.land/r/sys/namereg/v0" -func Register -args "$ORG_NAME" \
    -gas-fee "$CALL_FEE" -gas-wanted "$CALL_GAS" -broadcast -chainid "$CHAIN" -remote "$REMOTE")
  ok_or_die "$out"; echo "  registered $ORG_NAME"
  echo "- registered organizer name $ORG_NAME height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
fi

echo "==> CreateRound"
if [ "$(qeval 'RoundCount()' | tr -dc 0-9 | sed 's/^$/0/')" -ge 1 ]; then echo "  a round already exists, skipping"; else
out=$(run gnokey maketx call -pkgpath "$PKG" -func CreateRound \
  -args "Demo Round #2 (invented projects)" -args "A demo round seeded by the Versura author to show how matching works. The projects are invented for this demo; none is a real submission and nothing here is organic usage." -args "https://github.com/samuel025/versura" -args "$END" -args 100000 -args 5000000 -args 0 -args true \
  -send "${POOL}ugnot" -gas-fee "$CALL_FEE" -gas-wanted "$CALL_GAS" -broadcast -chainid "$CHAIN" -remote "$REMOTE")
ok_or_die "$out"; echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH"
echo "- CreateRound: pool $((POOL/1000000)) GNOT, ends at block $END, height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
fi
HAVE=$(qeval 'RoundInfo(1)' | grep -oE '[0-9]+ int\)?' | tail -1 | tr -dc 0-9); HAVE=${HAVE:-0}
echo "  round 1 has $HAVE project(s)"

NAMES=("Mossgate Reading Room" "Harbor Lights Co-op" "Quillbrook Press" "Saltmarsh Weather Station" "Tinderbox Repair Cafe" "Wrenfield Orchard")
DESCS=("A neighborhood reading room with a shelf for every curious child. Invented project; demo payout address held by the Versura author." "A shared workshop and tool library for small boats. Invented project; demo payout address held by the Versura author." "A tiny press printing pocket-size poetry. Invented project; demo payout address held by the Versura author." "A volunteer weather station for the marsh. Invented project; demo payout address held by the Versura author." "A monthly cafe where neighbors mend what they own. Invented project; demo payout address held by the Versura author." "Replanting an old orchard, one tree at a time. Invented project; demo payout address held by the Versura author.")
for i in 0 1 2 3 4 5; do
  if [ "$i" -lt "$HAVE" ]; then continue; fi
  echo "==> AddProject ${NAMES[$i]}"
  out=$(run gnokey maketx call -pkgpath "$PKG" -func AddProject \
    -args 1 -args "${NAMES[$i]}" -args "${DESCS[$i]}" -args "$(addr demo-payout$((i+1)))" \
    -gas-fee "$CALL_FEE" -gas-wanted "$CALL_GAS" -broadcast -chainid "$CHAIN" -remote "$REMOTE")
  ok_or_die "$out"
  echo "- AddProject ${NAMES[$i]} -> demo payout \`$(addr demo-payout$((i+1)))\` height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
done
unset PW
echo; echo "Done. Round page: https://onyx.testnets.gno.land/r/$NS/versura/v1:round/1"
echo "Details appended to $LOG. Tell Claude it finished; the demo donors can now register and give."

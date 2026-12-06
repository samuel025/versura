#!/usr/bin/env bash
# One command for the whole v4 demo round: fund wallets, open the round, run the demo, verify.
#   bash scripts/demo-v4-all.sh        (asks for the organizer key password once; takes about 20 minutes)
# It checks balances first and stops before sending anything if a wallet is short.
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH="$PATH:$HOME/go/bin"
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; PKG="gno.land/r/$NS/versura/v4"; RPC="https://rpc.onyx.testnets.gno.land"
read -r -s -p "Password for key 'versura-dev' (typed here only, not stored): " PW; echo; export PW
echo "==> 1/4 Fund demo wallets"; bash scripts/fund-v4-demo.sh || { echo "Funding failed; nothing else was run."; exit 1; }
echo "==> 2/4 Open the round (12 minutes)"; MINUTES=12 bash scripts/lifecycle-v4-organizer.sh || { echo "Round was not opened."; exit 1; }
unset PW
RID=$(python3 -I - "$RPC" "$PKG" <<'PY'
import json, sys, base64, urllib.request
u = sys.argv[1] + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + (sys.argv[2] + ".RoundCount()").encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
print("".join(c for c in base64.b64decode(r.get("ResponseBase", r)["Data"]).decode() if c.isdigit()))
PY
)
echo "==> 3/4 Run the demo on round $RID"; EXTRAS=1 bash scripts/lifecycle-v4-run.sh "$RID"
echo "==> 4/4 Verify round $RID from chain data"; node scripts/verify.mjs "$RID" | tail -8; code=${PIPESTATUS[0]}
python3 -I - "$RPC" "$PKG" "$RID" <<'PY'
import json, sys, base64, urllib.request, re
R, P, rid = sys.argv[1:4]
u = R + '/abci_query?path=%22vm%2Fqeval%22&data=0x' + (P + ".RoundJSON(" + rid + ")").encode().hex()
r = json.load(urllib.request.urlopen(u, timeout=30))["result"]["response"]
t = base64.b64decode(r.get("ResponseBase", r)["Data"]).decode()
st = re.search(r'status\\":\\"(\w+)', t).group(1)
m = [int(x) for x in re.findall(r'\\"match\\":(\d+)', t)]
print("status", st, "matches", m)
good = st == "Distributed" and len(m) >= 3 and m[0] > 0 and m[1] > 0 and m[2] == 0
print("RESULT: GOOD ROUND" if good else "RESULT: INCOMPLETE ROUND. Tell Claude; it will hide round " + rid + " and look at why.")
sys.exit(0 if good else 1)
PY

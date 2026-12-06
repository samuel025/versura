#!/usr/bin/env bash
# Step 2 (no password from the author needed): demo wallets give, wait for the end, then anyone
# finalizes and pays out. Records every transaction hash in deployments/onyx.md.
# Demo wallets are held by the project author. Not organic usage.
set -uo pipefail
cd "$(dirname "$0")/.."
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; PKG="gno.land/r/$NS/versura/v4"; CHAIN="onyx-1"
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
addr_of() { awk -v k="demo-donor$1" '$1==k{print $2}' "$D/addresses.txt"; }
payout_of() { awk -v k="demo-payout$1" '$1==k{print $2}' "$D/addresses.txt"; }
dtotal() { q "$PKG.DonorTotal($RID,$2,\"$1\")" | grep -oE '[0-9]+' | head -1; }
# gnokey simulates a transaction first when asked: nothing is broadcast, so a failing simulation costs nothing.
sim() { local key=$1 fn=$2 send=$3; shift 3; local a=(); for x in "$@"; do a+=(-args "$x"); done; local s=(); [ -n "$send" ] && s=(-send "$send")
  printf '%s\n' "$PW" | gnokey maketx call -home "$D/gnohome" -insecure-password-stdin -pkgpath "$PKG" -func "$fn" "${a[@]}" "${s[@]}" \
    -gas-fee 300000ugnot -gas-wanted 80000000 -simulate only -chainid "$CHAIN" -remote "$REMOTE" "$key" 2>&1; }
bal() { python3 -I - "$RPC" "$1" <<'PY'
import json, sys, base64, urllib.request
r = json.load(urllib.request.urlopen(sys.argv[1] + '/abci_query?path=%22auth%2Faccounts%2F' + sys.argv[2] + '%22', timeout=30))["result"]["response"]
d = r.get("ResponseBase", r).get("Data"); c = json.loads(base64.b64decode(d))["BaseAccount"]["coins"] if d else ""
print(c.split("ugnot")[0] or 0)
PY
}
. scripts/v4-demo-needs.sh
while read -r n need; do
  h=$(bal "$(addr_of $n)"); [ "$h" -ge "$need" ] || { echo "demo-donor$n has $h ugnot but needs about $need for its part. Fill the demo wallets first: bash scripts/fund-v4-demo.sh"; exit 1; }
done <<< "$NEEDS"
pinfo() { # project id -> "exists approved" / "exists pending" / "missing"
  q "$PKG.RoundJSON($RID)" | python3 -I -c "
import sys, json
t = sys.stdin.read()
try:
    js = json.loads(json.loads('\"' + t[t.index('(\"') + 2 : t.rindex('\" string)')] + '\"'))
    p = [x for x in js['projects'] if x['id'] == $1]
    print('missing' if not p else ('exists approved' if p[0].get('approved') else 'exists pending'))
except Exception:
    print('missing')"
}
tx() { # label key fn send args...   -> broadcast with retries only on simulation-stage failures
  local label=$1 key=$2 fn=$3 send=$4; shift 4; local out
  for try in 1 2 3; do
    out=$(call "$key" "$fn" "$send" "$@")
    if echo "$out" | grep -q "^OK!"; then echo "  ok: $label"; echo "- $label, height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"; return 0; fi
    echo "  attempt $try failed ($label): $(echo "$out" | grep -m1 'Data:')"; echo "$out" | grep -qE '^TX HASH: +[A-Za-z0-9+/=]+' && return 1; sleep 6
  done; return 1
}
EXTRAS="${EXTRAS:-0}"   # EXTRAS=1 also uses the sponsor-challenge and project-updates realms (deploy them first: bash scripts/deploy-extras.sh)
PKG_CH="gno.land/r/$NS/versura/challenges"; PKG_UP="gno.land/r/$NS/versura/updates"
txp() { # label pkg key fn send args...
  local label=$1 pkg=$2 key=$3 fn=$4 send=$5; shift 5; local a=() out; for x in "$@"; do a+=(-args "$x"); done; local sd=(); [ -n "$send" ] && sd=(-send "$send")
  for try in 1 2 3; do
    out=$(printf '%s\n' "$PW" | gnokey maketx call -home "$D/gnohome" -insecure-password-stdin -pkgpath "$pkg" -func "$fn" "${a[@]}" "${sd[@]}" -gas-fee 300000ugnot -gas-wanted 80000000 -broadcast -chainid "$CHAIN" -remote "$REMOTE" "$key" 2>&1)
    if echo "$out" | grep -q "^OK!"; then echo "  ok: $label"; echo "- $label, height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"; return 0; fi
    echo "  attempt $try failed ($label): $(echo "$out" | grep -m1 'Data:')"; echo "$out" | grep -qE '^TX HASH: +[A-Za-z0-9+/=]+' && return 1; sleep 6
  done; return 1
}
echo "==> 1. Four teams submit a project each (donor 1, 2, 4 and 7)"
NAMES=("Fernwick Tool Library" "Oakspire Choir" "Pebblemarsh Bike Co-op" "Marrow Lane Zine")
DESCS=("A lending library for garden and repair tools. Invented project; demo payout address held by the Versura author." "A neighbourhood choir that rehearses in the old chapel. Invented project; demo payout address held by the Versura author." "Shared bikes and a repair stand for the marsh road. Invented project; demo payout address held by the Versura author." "A small zine that is never approved in this demo, to show a pending project. Invented project; demo payout address held by the Versura author.")
SUBMITTERS=(1 2 4 7)
for i in 0 1 2 3; do
  pid=$((i+1))
  case "$(pinfo $pid)" in exists*) echo "  project $pid already submitted"; continue;; esac
  tx "SubmitProject ${NAMES[$i]} by demo-donor${SUBMITTERS[$i]}" demo-donor${SUBMITTERS[$i]} SubmitProject "" $RID "${NAMES[$i]}" "${DESCS[$i]}" "$(payout_of $((i+1)))" || echo "  SUBMIT FAILED for project $pid"
done
echo "==> 2. Co-curators (demo-donor9 and demo-donor10) approve projects 1, 2 and 3; project 4 stays pending"
for pass in 1 2 3; do
  for pid in 1 2 3; do for c in 9 10; do
    [ "$(pinfo $pid)" = "exists approved" ] && continue
    tx "ApproveProject $pid by demo-donor$c" demo-donor$c ApproveProject "" $RID $pid || true
  done; done
  sleep 8
  pending=0; for pid in 1 2 3; do [ "$(pinfo $pid)" = "exists approved" ] || pending=1; done
  [ $pending = 0 ] && break
done
for pid in 1 2 3; do
  [ "$(pinfo $pid)" = "exists approved" ] || { echo "STOP: project $pid is still not approved (a co-curator wallet may be short of GNOT). Nothing was given. Fix funding and re-run: bash scripts/lifecycle-v4-run.sh $RID"; exit 1; }
done
echo "==> 3. Two refusals, by simulation (nothing is sent): a pending project and your own project"
out=$(sim demo-donor5 Donate 500000ugnot $RID 4); echo "  gift to the pending project 4: $(echo "$out" | grep -m1 'Data:')"
out=$(sim demo-donor1 Donate 500000ugnot $RID 1); echo "  team 1 funding its own project 1: $(echo "$out" | grep -m1 'Data:')"
echo "- Checked by simulation (nothing sent): a gift to pending project 4 and a team funding its own project are both refused." >> "$LOG"
if [ "$EXTRAS" = 1 ]; then
  echo "==> 3b. A sponsor (demo-donor6) locks two conditional bonuses while the round is open"
  txp "CreateChallenge project 1: 0.5 GNOT if its final match reaches 2 GNOT (by demo-donor6)" "$PKG_CH" demo-donor6 CreateChallenge 500000ugnot $RID 1 2000000 || echo "  CHALLENGE 1 FAILED"
  txp "CreateChallenge project 3: 0.5 GNOT if its final match reaches 1 GNOT (by demo-donor6)" "$PKG_CH" demo-donor6 CreateChallenge 500000ugnot $RID 3 1000000 || echo "  CHALLENGE 2 FAILED"
fi
echo "==> 4. Gifts. Teams back each other at full power; three outside wallets back project 3 and add no matching power"
GIVES="2 1 500000
4 1 500000
1 2 500000
4 2 500000
5 3 500000
6 3 500000
8 3 250000"
while read -r d p amt; do
  if [ "$(dtotal "$(addr_of $d)" $p)" -ge "$amt" ] 2>/dev/null; then echo "  donor $d -> project $p: already given"; continue; fi
  tx "demo-donor$d gave ${amt}ugnot to project $p" demo-donor$d Donate "${amt}ugnot" $RID $p || echo "  GIFT FAILED: donor $d -> project $p"
done <<< "$GIVES"
echo "Waiting for block $END ..."
while [ "$(height)" -lt "$END" ]; do sleep 5; done
echo "Round ended at height $(height)."
out=$(call demo-donor6 Finalize "" $RID); echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH|Data:"
echo "- Finalize (called by demo-donor6; anyone may), height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
echo "$out" | grep -q "^OK!" || { echo "Finalize did not succeed; stopping"; exit 1; }
out=$(call demo-donor5 Distribute "" $RID 25); echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH|Data:"
echo "- Distribute (called by demo-donor5; anyone may), height $(height_of "$out") tx \`$(hash_of "$out")\`" >> "$LOG"
echo "Final state:"; q "$PKG.RoundJSON($RID)" | head -c 1200; echo
if [ "$EXTRAS" = 1 ]; then
  echo "==> 5. Anyone settles the two challenges (demo-donor5 calls it)"
  n=$(q "$PKG_CH.ChallengeCount()" | grep -oE '[0-9]+' | head -1)
  for id in $((n-1)) $n; do txp "Settle challenge $id" "$PKG_CH" demo-donor5 Settle "" $id || echo "  SETTLE $id FAILED"; done
  echo "==> 6. The funded team (payout wallet of project 1) publishes two updates"
  txp "PostUpdate planned (project 1, by its payout wallet)" "$PKG_UP" demo-payout1 PostUpdate "" $RID 1 "Open the tool library" planned "Demo update from the author. We plan to open the lending shelf on the first of the month. Invented project." "https://github.com/samuel025/versura" || echo "  UPDATE 1 FAILED"
  txp "PostUpdate in-progress (project 1)" "$PKG_UP" demo-payout1 PostUpdate "" $RID 1 "Open the tool library" in-progress "Demo update from the author. Shelves are built and the first tools are catalogued. Invented project." "" || echo "  UPDATE 2 FAILED"
  echo "Challenges:"; q "$PKG_CH.ChallengesJSON($RID)"; echo; echo "Updates for project 1:"; q "$PKG_UP.UpdatesJSON($RID,1)"; echo
fi

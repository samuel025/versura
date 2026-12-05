#!/usr/bin/env bash
# Demo donors register a name and give. These are DEMO wallets funded by the project author.
# Not organic usage. Keys live in ~/.versura-demo (outside the repo).
set -uo pipefail
cd "$(dirname "$0")/.."
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; PKG="gno.land/r/$NS/versura"
CHAIN="onyx-1"; REMOTE="https://rpc.onyx.testnets.gno.land:443"
D="$HOME/.versura-demo"; PW="$(cat $D/password)"; LOG="deployments/onyx.md"
call() { # key pkg func send args...
  local key=$1 pkg=$2 fn=$3 send=$4; shift 4; local a=(); for x in "$@"; do a+=(-args "$x"); done
  local s=(); [ -n "$send" ] && s=(-send "$send")
  printf '%s\n' "$PW" | gnokey maketx call -home "$D/gnohome" -insecure-password-stdin -pkgpath "$pkg" -func "$fn" "${a[@]}" "${s[@]}" \
    -gas-fee 300000ugnot -gas-wanted 40000000 -broadcast -chainid "$CHAIN" -remote "$REMOTE" "$key" 2>&1
}
echo "" >> "$LOG"; echo "## Demo donations $(date -u +%Y-%m-%dT%H:%MZ) (demo wallets, author-controlled)" >> "$LOG"
for i in $(seq 1 10); do
  n=$(printf 'nym-demodonor%03d' $i)
  out=$(call demo-donor$i gno.land/r/sys/namereg/v0 Register "" $n)
  echo "$out" | grep -q "^OK!" && echo "registered $n" || echo "register $n: $(echo "$out" | grep -m1 -E 'Data:|rror')"
done
# donor project amount(ugnot)  -- deliberately uneven: many small gifts vs one large
GIVES="1 1 1000000
2 1 1000000
3 1 1000000
4 1 1000000
5 1 1000000
6 2 1000000
7 2 1000000
8 2 1000000
9 3 5000000
10 4 2000000
1 4 500000
2 4 500000
3 5 2000000"
while read -r d p amt; do
  out=$(call demo-donor$d "$PKG" Donate "${amt}ugnot" 1 $p)
  if echo "$out" | grep -q "^OK!"; then echo "donor $d -> project $p: $amt ugnot"
    echo "- demo-donor$d gave ${amt}ugnot to project $p, height $(echo "$out" | awk '/^HEIGHT:/{print $2}')" >> "$LOG"
  else echo "donor $d -> project $p FAILED: $(echo "$out" | grep -m1 -E 'Data:|rror')"; fi
done <<< "$GIVES"

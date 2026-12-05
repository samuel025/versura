#!/usr/bin/env bash
# Move GNOT from a DEMO payout wallet (it holds earlier demo payouts, all author-controlled) to the organizer,
# so the next demo round can be created. Uses the demo wallets' password file; run it yourself:
#   bash scripts/fund-organizer-from-payouts.sh            (sends 8 GNOT from demo-payout1)
#   AMOUNT=10000000 FROM=demo-payout2 bash scripts/fund-organizer-from-payouts.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ORG="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; FROM="${FROM:-demo-payout1}"; AMOUNT="${AMOUNT:-8000000}"
D="$HOME/.versura-demo"; LOG="deployments/onyx.md"
out=$(printf '%s\n' "$(cat "$D/password")" | gnokey maketx send -home "$D/gnohome" -insecure-password-stdin -send "${AMOUNT}ugnot" -to "$ORG" \
  -gas-fee 30000ugnot -gas-wanted 3000000 -broadcast -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 "$FROM" 2>&1) || true
echo "$out" | grep -q "^OK!" || { echo "$out" | grep -m3 -E "Data:|rror"; echo "FAILED"; exit 1; }
H=$(echo "$out" | awk '/^HEIGHT:/{print $2}'); T=$(echo "$out" | awk '/^TX HASH:/{print $3}')
printf '\n## Organizer top-up %s (demo wallets, author-controlled)\n- Sent %s ugnot from %s (earlier demo payouts) to the organizer so the next demo round can be created. Height %s tx `%s`\n' "$(date -u +%Y-%m-%dT%H:%MZ)" "$AMOUNT" "$FROM" "$H" "$T" >> "$LOG"
echo "Sent. Now run: bash scripts/lifecycle-v3-organizer.sh"

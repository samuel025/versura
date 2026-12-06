#!/usr/bin/env bash
# Deploy the two companion realms for Versura v4 to the Onyx testnet:
#   versura/updates     funded projects publish milestones and progress
#   versura/challenges  sponsors lock a conditional bonus behind a project
# Both read the v4 realm (already live) and are deployed without their test files.
# Run it yourself so only you type the key password:   bash scripts/deploy-extras.sh
set -euo pipefail
cd "$(dirname "$0")/.."
KEY="${KEY:-versura-dev}"; NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; CHAIN="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"; GAS_WANTED="${GAS_WANTED:-100000000}"; GAS_FEE="${GAS_FEE:-300000ugnot}"; LOG="deployments/onyx.md"
command -v gnokey >/dev/null || { echo "gnokey not found; add ~/go/bin to PATH"; exit 1; }
read -r -s -p "Password for key '$KEY' (typed here only, not stored): " PW; echo
deploy() { # $1 = package path, $2 = directory
  echo "==> addpkg $1"
  out=$(printf '%s\n' "$PW" | gnokey maketx addpkg -pkgpath "$1" -pkgdir "$2" -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" -broadcast -chainid "$CHAIN" -remote "$REMOTE" -insecure-password-stdin "$KEY" 2>&1) || { echo "$out"; echo "FAILED: $1"; exit 1; }
  echo "$out" | grep -q "^OK!" || { echo "$out" | grep -m4 -E "Data:|rror|out of gas"; echo "FAILED: $1"; exit 1; }
  echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH"
  { echo "- \`$1\`"; echo "  - block height: $(echo "$out" | awk '/^HEIGHT:/{print $2}')"; echo "  - gas used: $(echo "$out" | awk '/^GAS USED:/{print $3}')"; echo "  - tx hash: \`$(echo "$out" | awk '/^TX HASH:/{print $3}')\`"; } >> "$LOG"
}
echo "" >> "$LOG"; echo "## Deploy companion realms (updates, challenges) $(date -u +%Y-%m-%dT%H:%MZ)" >> "$LOG"
for name in updates challenges; do
  src="r/versura_$name"; STAGE="$(mktemp -d)"
  cp "$src/gnomod.toml" "$src/$name.gno" "$STAGE/"
  deploy "gno.land/r/$NS/versura/$name" "$STAGE"; rm -rf "$STAGE"
done
unset PW
echo; echo "Done. Next: bash scripts/fund-v4-demo.sh, then bash scripts/lifecycle-v4-organizer.sh, then tell Claude."

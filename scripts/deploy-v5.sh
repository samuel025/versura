#!/usr/bin/env bash
# Deploy Versura v5 and its two companion realms (updates/v2, challenges/v2) to the Onyx testnet, without test files.
# Run it yourself so only you type the key password:   bash scripts/deploy-v5.sh
set -euo pipefail
cd "$(dirname "$0")/.."
KEY="${KEY:-versura-dev}"; NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"; CHAIN="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"; GAS_WANTED="${GAS_WANTED:-200000000}"; GAS_FEE="${GAS_FEE:-300000ugnot}"; LOG="deployments/onyx.md"
command -v gnokey >/dev/null || { echo "gnokey not found; add ~/go/bin to PATH"; exit 1; }
read -r -s -p "Password for key '$KEY' (typed here only, not stored): " PW; echo
deploy() { # $1 = package path, $2 = directory
  echo "==> addpkg $1"
  out=$(printf '%s\n' "$PW" | gnokey maketx addpkg -pkgpath "$1" -pkgdir "$2" -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" -broadcast -chainid "$CHAIN" -remote "$REMOTE" -insecure-password-stdin "$KEY" 2>&1) || { echo "$out"; echo "FAILED: $1"; exit 1; }
  echo "$out" | grep -q "^OK!" || { echo "$out" | grep -m4 -E "Data:|rror|out of gas"; echo "FAILED: $1"; exit 1; }
  echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH"
  { echo "- \`$1\`"; echo "  - block height: $(echo "$out" | awk '/^HEIGHT:/{print $2}')"; echo "  - gas used: $(echo "$out" | awk '/^GAS USED:/{print $3}')"; echo "  - tx hash: \`$(echo "$out" | awk '/^TX HASH:/{print $3}')\`"; } >> "$LOG"
}
echo "" >> "$LOG"; echo "## Deploy v5 and companions $(date -u +%Y-%m-%dT%H:%MZ)" >> "$LOG"
for spec in "versura_v5:versura/v5:versura.gno render.gno" "versura_updates_v2:versura/updates/v2:updates.gno" "versura_challenges_v2:versura/challenges/v2:challenges.gno"; do
  IFS=: read -r dir path files <<< "$spec"
  [ -z "${ONLY:-}" ] || [ "$ONLY" = "$path" ] || continue   # ONLY=versura/updates/v2 redeploys one realm
  STAGE="$(mktemp -d)"; cp "r/$dir/gnomod.toml" "$STAGE/"; for f in $files; do cp "r/$dir/$f" "$STAGE/"; done
  deploy "gno.land/r/$NS/$path" "$STAGE"; rm -rf "$STAGE"
done
unset PW
echo; echo "Done. Details were appended to $LOG"

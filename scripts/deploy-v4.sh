#!/usr/bin/env bash
# Deploy Versura realm v4 (participants-only rounds, project approval, co-curators) to the Onyx testnet. The qf and qfw packages are already live.
# Run it yourself so only you type the key password:   bash scripts/deploy-v4.sh
# The password is read once, held in memory for this run, and never written anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${KEY:-versura-dev}"
NS="g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96"
CHAIN="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"
GAS_WANTED="${GAS_WANTED:-150000000}"
GAS_FEE="${GAS_FEE:-300000ugnot}"
LOG="deployments/onyx.md"

command -v gnokey >/dev/null || { echo "gnokey not found; add ~/go/bin to PATH"; exit 1; }
read -r -s -p "Password for key '$KEY' (typed here only, not stored): " PW; echo

deploy() { # $1 = package path, $2 = directory
  echo "==> addpkg $1"
  out=$(printf '%s\n' "$PW" | gnokey maketx addpkg -pkgpath "$1" -pkgdir "$2" \
    -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" -broadcast -chainid "$CHAIN" -remote "$REMOTE" \
    -insecure-password-stdin "$KEY" 2>&1) || { echo "$out"; echo "FAILED: $1"; exit 1; }
  echo "$out" | grep -E "OK!|GAS USED|HEIGHT|TX HASH|STORAGE|TOTAL" || echo "$out"
  { echo "- \`$1\`"; echo "  - block height: $(echo "$out" | awk '/^HEIGHT:/{print $2}')"; \
    echo "  - gas used: $(echo "$out" | awk '/^GAS USED:/{print $3}')"; \
    echo "  - tx hash: \`$(echo "$out" | awk '/^TX HASH:/{print $3}')\`"; } >> "$LOG"
}

[ -f "$LOG" ] || printf '# Deployments on Onyx (%s)\n\nDeployer: `%s`\n\n' "$CHAIN" "$NS" > "$LOG"
echo "" >> "$LOG"; echo "## Deploy v4 $(date -u +%Y-%m-%dT%H:%MZ)" >> "$LOG"
# Upload only the production files: the test files (large cross-check vectors) are not needed on-chain and cost gas and storage.
STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
cp r/versura_v4/gnomod.toml r/versura_v4/versura.gno r/versura_v4/render.gno "$STAGE/"
deploy "gno.land/r/$NS/versura/v4" "$STAGE"
unset PW
echo
echo "Done. Realm page: https://onyx.testnets.gno.land/r/$NS/versura/v4"
echo "Details were appended to $LOG"

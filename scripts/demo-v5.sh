#!/usr/bin/env bash
# The whole v5 demo in one command (about 20 minutes). Run it yourself so only you type the key password:
#   bash scripts/demo-v5.sh
# Demo wallets are held by the project author. Not organic usage.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PATH:$HOME/go/bin"
read -r -s -p "Password for key '${KEY:-versura-dev}' (typed here only, not stored): " PW; echo
PW="$PW" node scripts/demo-v5.mjs

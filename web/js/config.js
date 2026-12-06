// Network and realm settings. No keys belong in this repo.
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const q = new URLSearchParams(location.search);

export const CONFIG = {
  chainId: "onyx-1",
  rpc: "https://rpc.onyx.testnets.gno.land",
  realm: "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v4",
  updatesRealm: "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/updates",
  challengesRealm: "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/challenges",
  hiddenRounds: [1, 3], // failed demo attempts on v4 (wallets ran short; nothing was matched): kept on chain and in deployments/onyx.md, left out of the Rounds list
  showcase: 4, // the finished, verified demo round the home page and docs point at
  explorer: "https://onyx.testnets.gno.land",
  faucet: "https://faucet.gno.land",
  repo: "https://github.com/samuel025/versura",
  // A local node can be used only when this page itself is served from localhost.
  ...(local && q.get("rpc") ? { rpc: q.get("rpc") } : {}),
  ...(local && q.get("chain") ? { chainId: q.get("chain") } : {}),
  ...(local && q.get("realm") ? { realm: q.get("realm") } : {}),
  sample: q.has("sample"),       // ?sample shows clearly labeled fixture data (never on-chain)
  pollMs: 10000,
};

// Measured on a local node (docs/gas.md). Shown as approximate.
export const COSTS = { gasGnot: 0.02, storageGnot: 0.4 };

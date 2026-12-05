# DoraHacks submission text (you submit it)

**Name:** Versura

**One line:** Quadratic funding on Gno: a matching pool split by how many people back each project, computed and paid on-chain.

**Live:** https://versura-web.vercel.app · Realm: `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v1` (Onyx testnet) · Source: https://github.com/samuel025/versura

**What it is.** Anyone with a registered name can start a round, put up a matching pool and list projects. People give small amounts; the realm splits the pool by the number of different backers, not the size of the biggest gift. Anyone can finalize the round and pay out. Every figure comes from public on-chain state, so anyone can recompute it.

**What is built and deployed**
- A pure, tested integer math package (`.../versura/qf`) and a round realm with Finalize, Distribute, TopUpPool and Render pages.
- A static web app (no backend): live preview of what a gift unlocks, My support, All rounds, Start a round, and a public audit panel that flags wallets with identical donation patterns.
- A public verifier (web page and `node scripts/verify.mjs <round>`) that recomputes any round from chain data and checks the books to the last unit; the finished demo round passes 11 of 11 checks.
- A Fairness Lab that attacks the mechanism in public (Sybil, stealth Sybil, whale, collusion ring) and states what the on-chain rules do and do not stop.
- A second, independent realm (`r/grants`, deployed) that imports the `qf` engine for its own rounds and funds, with a settled demo round, to show the engine is reusable.
- A full lifecycle on Onyx: create, gifts, Finalize, Distribute. Pool 20 + gifts 9.5 = payouts 29.499999 + refund 0.000001 GNOT. Hashes: `deployments/onyx.md`.

**Honest data note.** The rounds shown are demo rounds seeded by the author with author-controlled wallets and invented projects. They are not organic usage and are labeled so on-chain and in the app. No other team's project is listed without consent.

**Limits we state openly.** Sybil mitigation, not Sybil resistance: a registered name is not proof of one human and collusion is not detected. The audit panel is a heuristic. Testnet GNOT has no monetary value.

**Gno-specific.** Crossing functions with `cur.Previous().IsUserCall()` guards, the `r/sys/users` name registry as a light identity gate, `chain/banker` payouts with effects before sends, sanitized `Render()` output, and a custom integer square root because `uint256` has no Sqrt.

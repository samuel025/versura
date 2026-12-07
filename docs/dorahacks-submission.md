# DoraHacks submission text (you submit it)

**Name:** Versura

**One line:** Quadratic funding on Gno: a matching pool split by how many people back each project, computed and paid on-chain.

**Live:** https://versura-web.vercel.app · Realm: `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5` (Onyx testnet) · Source: https://github.com/samuel025/versura

**What it is.** Anyone with a registered name can start a round, put up a matching pool and list projects or let teams add their own. People give small amounts; the realm splits the pool by the number of different backers, not the size of the biggest gift. Anyone can finalize the round and pay out. Every figure comes from public on-chain state, so anyone can recompute it.

**Built for the ways a round goes wrong**
- Spam projects: an optional refundable submission bond, and curators can reject a project that has no gifts.
- Suspicious wallets found late: an optional review window in which two curators can lower a wallet's matching weight, never raise it, with a public reason and one public reply. The gift still reaches the project in full.
- A bad round: curators can cancel it before it ends, and everyone takes their money back.
- Sponsors: each contributor gets back their share of any unused pool, and can lock a bonus that pays only if a project's final match reaches a threshold.
- Hackathon rounds: only approved teams count fully, and a team cannot fund its own project.

**Also in the repo**
- Pure, tested integer math packages (`qf`, and `qfw` for weighted matching) that any realm can import; a second realm (`r/grants`) does.
- A public verifier (web page and `node scripts/verify.mjs <round>`) that recomputes a round from chain data and checks the books to the last unit.
- A Fairness Lab and Round planner that attack the mechanism in public.
- An experimental command-line analyzer that flags donors from public on-chain records. It is advisory and its false-positive rate is not established.

**On Onyx.** Round 1 (v5): four projects, one rejected, two sponsor bonuses, three wallets cut by two curators, payout; the verifier passes 13 of 13. Round 2: cancelled, with the giver, organizer and sponsor refunded. Hashes: `deployments/onyx.md`.

**Honest data note.** These are demo rounds with author-controlled wallets and invented projects, marked as demo on-chain. They are not organic usage. The review cut is staged to show the mechanism; no detector chose those wallets.

**Limits we state openly.** Sybil mitigation, not Sybil resistance: a registered name is not proof of one human and collusion is not detected. Curators are trusted: two colluding curators could cut honest backers, and the organizer chooses them. Project updates are not available on v5 (their realm did not appear on Onyx after deployment reported success). Nothing has been independently audited. Testnet GNOT has no monetary value.

**Gno-specific.** Crossing functions with `cur.Previous().IsUserCall()` guards, the `r/sys/users` name registry as a light identity gate, `chain/banker` payouts with effects before sends, refusal of coins on calls that take none, sanitized `Render()` output, and a custom integer square root because `uint256` has no Sqrt.

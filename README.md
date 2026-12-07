# Versura

**Quadratic funding for Gno public goods.** Many small donors beat one big one: a matching pool is split by *how many different people* backed each project, not by how much money they gave.

Built in Gno, deployed on the Onyx testnet (`onyx-1`) for the Gnome Tavern hackathon.

- **Try it:** https://versura-web.vercel.app
- **A finished round, paid out on-chain:** https://onyx.testnets.gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5:round/1/results (review window, bond, rejection, sponsor bonuses; every transaction is in [`deployments/onyx.md`](deployments/onyx.md))
- **A cancelled round:** https://onyx.testnets.gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5:round/2
- **Realm (current, v5):** `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5`, with sponsor challenges in `…/versura/challenges/v2`
- **Realm v4 (kept):** `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v4` (participants-only rounds; round 4 is its demo)
- **Realm v3 (kept):** `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v3` (organizer allowlist; round 3 is the allowlist demo)
- **Realm v2 (kept):** `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v2` with a finished demo round
- **Realm v1 (kept, holds earlier demo rounds):** `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v1`
- **Earlier realm (v0, kept as history):** `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura` with its Demo Round #1
- **Second realm that reuses the engine:** `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/grants` (settled demo round: https://onyx.testnets.gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/grants:round/1)
- **Math package:** `gno.land/p/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/qf`
- **Web app (live):** https://versura-web.vercel.app (source in `web/`, plain static files). Pages: docs (in-app guides with worked examples and the starter code), submit a project (teams pick a round and prepare a message for its organizer), rounds, start a round, My support, How it works, **Fairness Lab**, and **Verify** for any round
- **Deployment record** (heights, tx hashes): [`deployments/onyx.md`](deployments/onyx.md)

## Earlier history on Onyx (v0 and v1)

1. Deployed the math package and the realm.
2. Seeded two demo rounds (author-controlled wallets, invented projects).
3. Ran a short third round end to end: create, 8 gifts plus one author test gift and one top-up, **Finalize**, **Distribute**. Pool 20 GNOT + gifts 9.5 GNOT = payouts 29.499999 GNOT + refund 0.000001 GNOT. Payouts arrived at the project wallets.

4. Deployed a second, independent realm (`r/grants`) that imports the same `qf` package, and settled a demo round on it: 3 GNOT pool, 7.5 GNOT backed, payouts 2.62132 + 4 + 3.878679 GNOT, rounding dust 0.000001 GNOT back to the sponsor.
5. Checked round 2 with the independent verifier (`node scripts/verify.mjs 2 --realm gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v1`): 11 of 11 checks pass.

Heights and transaction hashes: [`deployments/onyx.md`](deployments/onyx.md). The author's own Adena test wallet made one extra gift and one pool top-up in round 2; those are not organic usage either.

## Honest data note

Every demo round here was **seeded by the project author**. The donor wallets (`nym-demodonor001` to `010`), the payout wallets and the projects are invented, created and funded to show the mechanism. The v5 review cut is **staged**: three of the author's wallets stand in for a cluster funded by one source, and no detector chose them. An earlier v0 round has one gift from the author's own Adena test account. **None of it is organic usage**, and the demo rounds are marked `demo=true` on-chain. No other team's project is listed without their consent.

## What v5 adds

| Problem before | v5 |
|---|---|
| One curator or the organizer alone could hand out full matching weight in a participants-only round | Needs the round's approval count; the allowlist closes at the first gift |
| Unused sponsor money went to the organizer | Each contributor takes back their share |
| Project slots could be filled with spam | Optional refundable submission bond; curators can reject a project that has no gifts |
| Suspicious wallets found late could not be handled | Optional review window: two curators can lower a weight (never raise it) with a public reason, and the wallet can reply once |
| A bad round could not be stopped | Curators can cancel before the end; everyone takes their money back |
| Large rounds could not be verified in full | Donor totals are read in pages |
| Coins attached to a call that takes none stayed in the realm | The call refuses them |

**Demo on Onyx.** Round 1: four teams submitted with a 1 GNOT bond and one was rejected; two curators cut three wallets to zero and one wallet replied; the two other projects received 2.5 GNOT of matching each and the cut project none. A bonus on a project that reached its threshold was paid to it, the other was refunded, and the bonds were returned. Verifier: 13 of 13. Round 2 was cancelled and the giver, organizer and sponsor took their money back (7 checks pass; 2 do not apply to a cancelled round).

**Limits.** The review window gives two colluding curators the power to cut honest backers of a rival after seeing the gifts; the cut stays public but nothing on-chain reverses it. The organizer chooses the curators. See [`docs/threat-model.md`](docs/threat-model.md).

**Wallet analyzer (experimental).** [`analyzer/`](analyzer/) scores a round's donors from public on-chain records (shared funder, quick or identical gifts, age, variety). It is advisory, runs from the command line and changes nothing on-chain. Its false-positive rate is not established; read its README before relying on a flag.

## The idea in one example

A 50 GNOT pool, two projects:

| | Backers | Given | Result |
|---|---|---|---|
| Project A | 5 people × 1 GNOT | 5 GNOT | gets most of the pool |
| Project B | 1 person × 5 GNOT | 5 GNOT | gets no match |

Same money, very different breadth of support. Versura rewards breadth. On an earlier demo round, "Block explorer" took 5 GNOT from a single wallet and earns no match, while "Docs tooling" earns about 32 GNOT from five small gifts.

## How the math works

For each project, take the square root of every donor's total gift, add those up, and square the sum. Subtract the money actually given; the remainder is that project's *excess*. The pool is split in proportion to excess.

- Integer-only, no floats. Fixed-point scale `K = 1e6`, `uint256` in Gno, `BigInt` in JS.
- Rounding is always down. Leftover dust goes back with the unallocated remainder, to the pool contributors in proportion to what each put in.
- Optional per-project cap on the share of the pool, applied once without redistribution.
- If total excess is zero, the whole pool is refunded.
- The web app ports the same math ([`web/js/qf.js`](web/js/qf.js)) so its live preview matches what the realm pays. Both are tested against the same vectors.

## Organizer allowlist (Sybil mitigation, v3)

An organizer can list trusted wallets when creating a round and choose what unlisted wallets are worth: 100% (no allowlist, the default), 25%, or 0%. Each donor's weight is frozen at their first gift. The weight scales a backer's term in the quadratic sum (and their plain-money term by the weight squared), so fake wallets stop buying matching power while real gifts still reach projects in full. The math is the pure package [`p/versura/qfw`](p/versura/qfw), tested against 594 cross-checked vectors (`node scripts/gen-qfw-vectors.mjs --check`).

- Proof it works on-chain: round 3 on v3 ([results](https://onyx.testnets.gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v3:round/3/results)). Two listed backers earned a 2.07 GNOT match; three unlisted wallets backing another project earned none. The independent verifier recomputes it: 13 of 13 checks.
- Honest limits: an allowlist moves trust to the organizer, so it is only as good as the list. It does not stop collusion between real listed friends, and honest unlisted newcomers lose matching power. The Fairness Lab quantifies both.
- Demo rounds 1 and 2 on v3 were failed attempts (demo wallets ran out of GNOT); they are kept on-chain and noted in `deployments/onyx.md`.

## Participants-only rounds (v4)

For hackathons and peer funding. The organizer can name up to five **co-curators** and choose how many approvals (1 to 6) a submitted project needs. Teams submit a project; it is pending until it has enough approvals, then it can receive gifts and its team counts fully for matching. A team cannot fund its own project, cannot give until its own project is approved, and cannot give before submitting. Everyone else counts at the round's "unlisted" setting (0% makes it strict). Nobody can approve their own project or approve twice, and curators are fixed once the first gift is made.

- Proof on-chain: round 4 on v4 ([results](https://onyx.testnets.gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v4:round/4/results)). Four invented teams submitted, two co-curators approved three, and one project stayed pending. Two approved teams backing each of two projects earned 2.5 GNOT apiece; a project backed only by two outside wallets earned none. A gift to the pending project and a team funding its own project were refused. A sponsor locked two conditional bonuses: the one on a project whose match reached its threshold was paid to that project, the other was refunded in full. The funded team then posted two project updates. Verifier: 13 of 13. (One planned gift from the sponsor wallet failed for lack of GNOT; it is noted in `deployments/onyx.md`.)
- Honest limits: approvers are trusted people, collusion between real teams is not stopped, and the approvals are only as good as the curators. See [`docs/threat-model.md`](docs/threat-model.md).
- Rounds 1 and 3 on v4 were failed attempts (demo wallets ran out of GNOT for fees and storage deposits, so approvals or gifts did not land); they are kept on chain, left out of the app's Rounds list, and noted in `deployments/onyx.md`. Round 2 is an earlier clean run of the same demo.
- Cross-check: 60 random whole rounds are settled by the JavaScript engine and must match the realm exactly (`node scripts/gen-round-vectors.mjs --check`).

## Sponsor challenges (companion realm)
A sponsor locks a bonus behind one project before the round is finalized. After the payout anyone can settle it: the bonus goes to the project's payout address if its final match reached the threshold, otherwise back to the sponsor in full. On a cancelled round the sponsor is refunded. Source: `r/versura_challenges_v2`. Settle from the app's round page.

**Project updates are not available on v5.** The realm is written and tested (`r/versura_updates_v3`), but three `addpkg` transactions for it on Onyx reported success and left no package (details in [`deployments/onyx.md`](deployments/onyx.md)). The app hides the section. Project updates from the v4 demo remain on-chain in `…/versura/updates`.

## Round lifecycle

1. **`CreateRound`** (anyone with a registered name, sends the pool): name, description, optional https link, end block, min donation, per-donor cap, optional max match share.
2. **`AddProject`** (organizer) or **`SubmitProject`** (a team, if the round allows it, with the bond if one is set): name, description, payout address.
3. **`Donate`** (anyone with a registered name, sends ugnot): gifts to the same project add up per donor.
4. **`TopUpPool`** (anyone with a name, sends ugnot) adds to an open round's pool; money the matching does not use goes back to whoever put it in.
5. After the end block (and the review window, if the round has one), **`Finalize`** (anyone) locks the matching.
6. **`Distribute`** (anyone, batchable) pays every project its gifts plus its match.
7. **`RefundRemainder`** (each pool contributor) returns their share of what was not allocated; **`ClaimBond`** returns a submission bond.

Read helpers: `RoundInfo`, `ProjectInfo`, `DonorTotal`, `RoundCount`, `DonorPage`, `PayoutOf`, `MatchOf`, and `Render()` pages (`round/<id>`, `round/<id>/results`, `round/<id>/json`, `how`).

## Reuse the engine

The matching math is a pure Gno package that any realm can import. `r/grants` is a second, independent realm that does exactly that: its own rounds and funds, matching done by `qf`, and a test that replays the main realm's vector to show both give the same answer. It is deployed on Onyx at `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/grants` and has settled a demo round (hashes in [`deployments/onyx.md`](deployments/onyx.md)): https://onyx.testnets.gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/grants:round/1 . How to integrate, in four calls: [`docs/integrating-qf.md`](docs/integrating-qf.md).

A ready-made starter kit is in [`examples/qf-starter/`](examples/qf-starter/): a minimal realm that uses the engine, plus nine cross-implementation test vectors (expected values from the JavaScript engine, reproduced by the Gno engine, including the real settled Onyx round 2). The challenge is to build your own realm that passes them without changing Versura. It is a kit for developers, and no outside developer has used it yet.

## Verify a round yourself

Every round has a **Verify** page (`#/verify/<id>`) that reads each project's donor totals from the chain and recomputes the whole outcome with the same integer math the realm uses: scores, matches, refund, per-person limits, the payout-address rule and the books (`pool + donations = payouts + refund`). It reports PASS / FAIL / SKIP per check and never marks a check it could not run as a pass (for example when a donor list is too long to read in full).

The same checks run from the command line against the public RPC, without our website:

```
node scripts/verify.mjs 1 --replay   # round 1 on v5: 13 of 13 checks pass
node scripts/verify.mjs 4 --realm gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v4   # an older realm
```

Add `--replay` to print every donor's term, each project's S, D, excess and the final split, step by step (the Verify page shows the same replay under the checks, with each project expandable). It exits 1 on a mismatch. A pass means the numbers are consistent with the published rules. It does not prove donors are different people (see the limits above). The checks are tested against tampered rounds (changed match, score, refund, cap violations) in `web/test/verify.test.mjs`.

## Fairness Lab

`#/lab` tries to cheat the mechanism in public: an interactive "one person, many wallets" sandbox plus fixed scenarios (organic crowd, Sybil, stealth Sybil, whale, a ring of colluding friends). Each is run through the realm's own matching math under seven policies and reports where the 100 GNOT pool goes. Everything is simulated with invented wallets; nothing is read from the chain.

Findings it states plainly:
- Versura's on-chain rules (minimum, per-person cap, per-project cap, free names) **bound** a Sybil attack but do not stop it.
- A "count look-alike wallets as one" heuristic removes the plain attack but also merges honest single-project backers, and a stealth attacker slips past it.
- A ring of real, separate friends is not stopped by any policy here.
- The organizer allowlist (strict or 25%) is available in v3 rounds and is tagged that way; the other what-if policies are trust assumptions that are not in the realm. Logic: `web/js/lab.js`, tests: `web/test/lab.test.mjs`.

## Why quadratic? Compare mechanisms

On any finished or open round, **Compare the mechanisms** takes the round's real donations and pool and splits the same pool three ways: quadratic funding (what Versura pays), proportional to money, and equal. It then runs two stress tests on the largest single gift: how much that project's match rests on it, and what happens if the same money came from ten wallets. The honest finding it shows: splitting money across wallets changes nothing under proportional or equal allocation, but pays off under quadratic funding. That is the price of rewarding breadth and the reason identity safeguards matter. The Fairness Lab has the same comparison on its whale scenario. Logic: `web/js/compare.js`, tests: `web/test/compare.test.mjs`.

## Funding impact report

A results-page panel for organizers: wallets that gave, projects funded and matched, total given and matching distributed, matching per GNOT given, the largest wallet's share, median gift, payout concentration (HHI) and how much matching went to projects backed by three or more wallets. **Copy as text** gives a paste-ready summary. The wording says *wallets*, never people, and the report states that nothing in it shows donors are unique humans. Amounts are shown exactly (never rounded up). Logic: `web/js/report.js`, tests: `web/test/report.test.mjs`.

## Where would my gift help most?

On an open round, a panel ranks projects by how much matching your gift would add to each, using the realm's own math in the browser. It is an estimate: matches change as others give. An optional AI explanation (Gemini, through a server-side function with the key kept out of the browser) can put the numbers in plain words. The numbers are never computed by the AI. Setup: [`docs/gemini-setup.md`](docs/gemini-setup.md).

## Anyone can start a round

The web app has **Start a round** and **All rounds** pages. Organizers write what their round funds (up to 800 characters, plus an optional https link) and add projects with a payout address. Versura does not vet organizers, so read a round before giving. All organizer-written text is escaped in the app and sanitized in the realm's `Render()` pages.

## Guards and limits

Versura offers **Sybil mitigation, not Sybil resistance**. A registered name is not proof of one human, and collusion is not detected.

- Donating requires a name registered in `r/sys/users` (free, one transaction; names look like `nym-bluefox123`).
- Minimum donation and a per-donor-per-project cap, set per round.
- Only `ugnot`; only direct user calls (`maketx call`), not realm-to-realm.
- A project's own payout address cannot donate to it.
- Optional organizer allowlist with per-round weight for unlisted wallets (v3); at most 1000 listed wallets, 50 per call.
- Everything is public, so anyone can audit a round.
- Testnet GNOT has no monetary value.

## Give with `gnokey`

```sh
gnokey maketx call -pkgpath gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5 -func Donate \
  -args <ROUND_ID> -args <PROJECT_ID> -send 1000000ugnot \
  -gas-fee 300000ugnot -gas-wanted 40000000 \
  -broadcast -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <YOUR_KEY>
```

Register a name first (free):

```sh
gnokey maketx call -pkgpath gno.land/r/sys/namereg/v0 -func Register -args nym-yourname123 \
  -gas-fee 300000ugnot -gas-wanted 40000000 \
  -broadcast -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <YOUR_KEY>
```

The first gift to a project also locks a small refundable storage deposit (about 0.4 GNOT measured locally).

## Web app

Plain HTML, CSS and ES modules in [`web/`](web/): no build step, no backend. It reads the realm over RPC and sends transactions through the Adena wallet. See [`web/README.md`](web/README.md).

```sh
cd web && npm run dev     # http://localhost:8080 (also runs the optional AI-explanation function, reads web/.env.local)
cd web && npm run serve   # static files only
cd web && npm test        # 138 tests: math, audit, advisor, verifier, fairness lab, forms, explain function
```

Adena signing was tested with the real extension: a donation signed in Adena landed on Onyx and the preview matched the result. The app was also tested against a mock wallet and a local chain. Wallet flows for round creation, top-up and name registration use the same signing path. The v5 screens were run against a stand-in wallet on a local chain, **not yet with the real Adena extension**.

## Develop and test

```sh
cd p/versura/qf && gno test .
cd p/versura/qfw && gno test . && gno lint .
cd r/versura_v5 && gno test . && gno lint .
cd r/versura_challenges_v2 && gno test .
node --test analyzer/analyze.test.mjs
cd r/versura_v3 && gno test . && gno lint .
cd r/grants && gno test . && gno lint .
cd examples/qf-starter && gno test . && gno lint .
```

Gas measured on a local node **on an earlier version of the realm** (v5 was not re-measured) is in [`docs/gas.md`](docs/gas.md): Donate about 15 to 21M, Finalize 75M and Distribute 56M for 50 projects, against a 3B block limit.

## Repository layout

```
p/versura/qf     integer quadratic funding math (pure package, tested)
p/versura/qfw    weighted (allowlist) matching math
r/versura_v5     the current round realm and Render() pages
r/versura_challenges_v2  sponsor challenges for v5
r/versura_v4     v4: participants-only rounds
analyzer/        experimental wallet analyzer
r/versura_v3     v3: organizer allowlist
r/versura_v2     v2: open project submissions
r/versura_v1     v1 realm, kept as deployed history
r/versura        the first realm (v0), kept as deployed history
r/grants         a second realm that reuses the qf engine
examples/        qf-starter: starter realm + cross-language test vectors
web/             static front end, optional api/explain function, dev server
scripts/         deploy, demo and lifecycle scripts, and verify.mjs (read them before running)
deployments/     what was deployed on Onyx, with heights and tx hashes
docs/            gas.md, integrating-qf.md, gemini-setup.md, and submission/video/Discord drafts
```

## What's next (not built)
Ideas we considered and left out on purpose, so the scope stays honest:
- **Recurring rounds** with a carried-over pool and a season history.
- **Review workflow** for approvals: a shared comment trail or checklist per submitted project, instead of a bare approve button.
- **Delivery checks**: project updates are self-reported. Independent reviewers or on-chain milestone releases would need a trust model of their own.
- **Realm-to-realm donating** was deliberately not built: coins from a user call go to the called realm, so a second realm could record gifts it never received. Other realms can read Versura through its read functions and reuse the `qf` and `qfw` packages instead.
- **Stronger identity** (proof of humanity or social attestations) to complement the allowlist and approvals.

## License

MIT. See [LICENSE](LICENSE).

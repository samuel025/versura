# Versura threat model

What Versura protects, from whom, how, and what it does not protect. Written for people who want to judge the risk before putting funds in a round. Everything here is on Onyx testnet, where GNOT has no monetary value; the same reasoning applies if it ever holds real funds.

## What is at stake

1. **The matching pool**, held by the realm until `Distribute` / `RefundRemainder`.
2. **Donations**, held by the realm until `Distribute` pays them to each project's payout address.
3. **Fair allocation**: the split should be the published rule, applied to what was actually given.

## Who might attack, and what stops them

| Threat | Defence | Checked by |
|---|---|---|
| **Stealing or locking funds through the realm** | Only `ugnot`; one coin per call; state effects before the bank send; per-project `Paid` flag; payouts only after `Finalize` and the round end; refund once. | Gno tests, including failed-path tests that confirm state is unchanged. |
| **A realm calling `Donate` with coins it does not hold** | Every state-changing function requires a plain user call (`IsUserCall`). Coins from `maketx call` go to the called realm, not to a second realm in a call chain, so accepting realm callers would let a caller trigger gifts nobody funded. This is why other realms integrate through the read API and the `qf`/`qfw` packages, not through `Donate`. | Test that a non-user caller is refused. |
| **Rounding or overflow bugs in the matching** | Integer-only maths, floors everywhere, `perDonorCap` bounded so weighted maths stays far inside 64 bits. | 594 `qfw` cases and 60 random whole rounds checked against an independent JavaScript implementation (`scripts/gen-round-vectors.mjs`); the standalone verifier recomputes any live round. |
| **Paying more than the pool** | `Allocate` floors every share; a test checks pool + donations = payouts + refund to the last unit. | Tests and the verifier's last check. |
| **Many fake wallets inflating a project** | Quadratic funding rewards breadth, so this is the main attack. Mitigations, each optional per round: minimum gift, per-person cap per project, per-project cap, an organizer **allowlist** with reduced weight for unlisted wallets, and **participants-only** rounds where each project is approved by the organizer and optional co-curators. | The Fairness Lab simulates the attacks; round 3 on v3 is a live demonstration. |
| **A project funding itself** | A project's payout address and its submitter cannot donate to it. | Tests. |
| **A team gaining weight after the fact** | A donor's weight is frozen at their first gift, so listing or approving someone later cannot rewrite earlier gifts. In participants-only rounds a team that gave before submitting is refused, and a pending submitter cannot give until approved. | Tests. |
| **One organizer controlling eligibility** | Optional co-curators and an approvals-needed threshold up to 6; curators are fixed once the first gift is made; nobody can approve their own project or approve twice. | Tests, each guard mutation-checked (removing it makes a test fail). |
| **Round or project spam, expensive `Finalize`** | At most 100 projects per round, bounded text lengths, at most 1000 listed wallets and 50 per call, at most 5 curators. `Distribute` runs in batches. | Gas measured in `docs/gas.md`. |
| **Someone else posting updates as a project** (`versura/updates`) | Only the project's payout address can post, only after the round is Distributed and only for a project that received gifts. On v4 the payout address is read from the project page using its LAST marker, so a project description that imitates the payout line cannot redirect it; the v5 version reads it with `PayoutOf`. At most 50 updates per project; https links only. | Tests including the spoofed-description case; 8 guard mutations, all caught. |
| **Taking a sponsor's bonus** (`versura/challenges`) | The bonus is locked when the challenge is created and can leave the realm only through `Settle`: to the project's payout address if its final match reached the threshold (inclusive), otherwise back to the sponsor in full. `Settle` works once per challenge, only after Distributed, with state written before the bank send. Only user calls; only ugnot. | Tests including the exact-threshold edge, both outcomes with balances; 12 guard mutations, all caught. |
| **Script injection through organizer or project text** | Render output is sanitised; the web app escapes everything it shows. | Tests. |

## Changes in v5 (deployed on Onyx, not audited)

| Problem in v4 | v5 |
|---|---|
| In a participants-only round the organizer alone could approve a project they added, and one curator alone could list a wallet | Both need the round's approval count |
| The allowlist could change after gifts started | It closes at the first gift |
| Unused sponsor money went to the organizer | Each contributor takes back their share |
| Project slots could be filled with spam | Optional submission bond; curators can reject projects without gifts |
| Nothing could be done about suspicious wallets found late | Optional review window: two curators can lower a weight, never raise it, with a public reason and reply |
| A bad round could not be stopped | Curators can cancel before the end; everyone reclaims their money |
| Coins attached to a call that takes none stayed in the realm for good | Those calls refuse the coins (also in the challenge and update realms) |

The approval count protects only as far as the curators are independent: the organizer chooses them.

The review window adds a risk of its own: two colluding curators can cut honest backers of a rival project after
seeing the gifts. The cut, its reason and the reply stay public, but nothing on-chain reverses it.

## What Versura does not protect against

- **Collusion between real people.** Friends who each give to each other's projects are indistinguishable from honest backers. No allowlist or approval step stops this; only human review or a different mechanism could.
- **A bad or captured organizer or curator.** The allowlist and approvals move trust to the people who run them. A round is only as honest as its list. Versura makes their choices public (events, the audit trail, the verifier shows each donor's weight), it does not make them correct.
- **Unique humanity.** A verifier pass means the numbers are consistent with the published rules. It does not mean every backer is a distinct person. Registered names are free and prove nothing about identity.
- **Honest newcomers.** Down-weighting unlisted wallets also down-weights real people who are simply not on the list. The Lab quantifies the cost.
- **A project that takes the money and does nothing.** Versura allocates funding; it does not check delivery. Project updates make a team's promises and progress public, but they are the team's own statements and are not verified.
- **A challenge threshold being gamed.** A sponsor's condition uses the project's final match, which is only as sound as the round's eligibility rules. Colluding backers could earn a project its bonus.
- **Bugs in code we did not write.** The Gno runtime, `r/sys/users` and the bank module are assumed correct.
- **An independent audit.** None has been done. The tests, mutation checks and cross-implementation vectors reduce the risk; they are not a substitute.

## Operational notes

- Round settings are fixed at creation; on v5 the bond must be set before the first submission or gift, and the review window before the first gift. A wallet's weight is frozen at its first gift (only a review-window cut can lower it later). On v5 the allowlist closes at the first gift; project approvals can continue until the round ends.
- Anyone can call `Finalize` after the end and `Distribute` afterwards; the organizer does not have to cooperate for payouts.
- Unused pool (caps, rounding, rounds where nobody earns a match) goes back through `RefundRemainder`: on v5 to each pool contributor in proportion, on earlier versions to the organizer.
- The companion realms (updates, challenges) hold no pool. Challenges hold only unsettled bonuses; updates hold nothing. They read the round realm and cannot change it. The v5 updates realm is not live on Onyx (see `deployments/onyx.md`), so project updates exist only for v4 rounds.

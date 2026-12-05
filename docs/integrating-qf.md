# Using the Versura engine from your own realm

The matching math is a pure package: `gno.land/p/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/qf`.
Any realm can import it and run its own rounds with its own funds. `r/grants` in this repo is a complete,
small example (about 250 lines): its own rounds, projects, backers and payouts, no import of the Versura realm.

## The four calls you need

```go
import "gno.land/p/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/qf"

// 1. When a backer's total for a project goes from `before` to `after` (ugnot), add this to the project's score S:
delta := qf.ScoreDelta(before, after)      // floor(1e6*sqrt(after)) - floor(1e6*sqrt(before))
// 2. Keep D = the sum of the project's donations.
// 3. At settlement, each project's weight:
e := qf.Excess(score, donations)           // max(0, S^2/1e6^2 - D), integer
// 4. Split the pool (floors every division; optional per-project cap in basis points; 0 = none):
matches, refund := qf.Allocate(pool, excesses, 0)
```

Everything is `uint64` ugnot and integer-only, so any other realm or off-chain tool can recompute your result exactly.

## Rules to copy

- Total per backer per project before applying `ScoreDelta` (aggregate repeat gifts), never per gift.
- Finish all state changes before sending any coin (see `Settle` in `r/grants/grants.gno`).
- Guard payable entry points with `cur.Previous().IsUserCall()` and accept only `ugnot`.
- Sanitize user text in `Render` (`gno.land/p/nt/markdown/sanitize/v0`).
- `refund` is the unallocated remainder (rounding dust, cap excess, or the whole pool when no project has two backers): send it back to whoever funded the pool.

## Check your integration

`r/grants/grants_test.gno` replays the exact vector used by the Versura realm's own tests (4 backers vs 9 backers
over an 84 GNOT pool pays 12 and 72 GNOT) against the grants realm, so two independent realms are shown to give the
same answer from the same engine.

## Starter kit and vectors

`examples/qf-starter/` is a copy-and-go starter with nine test vectors (see its README). Passing them means your realm agrees with Versura's reference math.

## What `r/grants` is not

It has no name gate, no per-project cap, no top-up and no description fields. It exists to show reuse, not to replace
the main realm. The Verify page and `scripts/verify.mjs` read the main realm's `RoundJSON`; adapting them to your
realm means exposing a similar read function.

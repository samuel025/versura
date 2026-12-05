# qf-starter: build on the Versura engine

A tiny, working consumer of the quadratic-funding engine, plus test vectors you can use to check your own realm.
It is a starter kit, not a finished product, and nobody besides the author has used it yet.

## The challenge

Build a Gno realm that imports `gno.land/p/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/qf` and produces
the same allocation as Versura's reference engine on every vector, **without changing Versura**.

1. Copy this folder. In `gnomod.toml`, change the module path to a path in your own namespace
   (and keep the last path element equal to the package name, or `gno lint` will complain).
2. Run the tests: `gno test .` from this folder. They pass out of the box.
3. Build your own round logic on top of `Plan` (funds, projects, backers, payouts). `r/grants` in this repo is a complete example (about 250 lines).
4. Keep `vectors_test.gno` passing against your own code. If you replace `Plan`, those nine vectors tell you whether you still agree with the reference.

## What `Plan` does (four calls)

```go
score += qf.ScoreDelta(0, total)   // per backer: floor(1e6 * sqrt(total))
donated += total                   // D: money given
weight := qf.Excess(score, donated) // max(0, S^2/1e12 - D)
matches, refund := qf.Allocate(pool, weights, maxBps) // split the pool, rounding down
```

`total` is one backer's **total** for one project in ugnot: add repeat gifts together first.

## The vectors

`vectors.json` holds nine cases (crowd vs whale, the real settled Onyx round 2, a cap, empty projects, tiny and huge amounts).
Their expected values are produced by the **JavaScript** engine (`web/js/qf.js`) and checked by the **Gno** engine
(`p/versura/qf`) in `vectors_test.gno`: two independent implementations, one answer. You can check them in any
language: each case lists `pool`, `maxBps`, `totals` (one list of backer totals per project) and the expected `matches` and `refund`.

Regenerate or check them from the repo root:

```sh
node scripts/gen-vectors.mjs          # rewrite vectors.json and vectors_test.gno
node scripts/gen-vectors.mjs --check  # fail if they are out of date
```

## Check that the vectors can fail

Change `qf.Allocate(pool, excesses, maxBps)` to pass `0` for the cap, or break the score line, and `gno test .` fails
on the cap and crowd-vs-whale vectors. (This was checked when the kit was written.)

## Rules to copy into a real realm

Finish all state changes before sending any coin; guard payable functions with `cur.Previous().IsUserCall()`;
accept only `ugnot`; sanitize user text in `Render`. See `docs/integrating-qf.md`.

# Wallet Sybil analyzer (early, advisory only)

Reads public chain history from a Gno tx-indexer and scores the wallets that gave to a Versura round.
It changes nothing on-chain and no payout depends on it.

```
node analyzer/cli.mjs 4                  # round 4 on v4, up to the latest block
node analyzer/cli.mjs 4 --block 1695300  # same input block and rules give the same result
node analyzer/cli.mjs 4 --json
node --test analyzer/*.test.mjs
```

Rules and point values are in `rules.json`. The output records a hash of that file.

## How far to trust it (7 December 2026, Onyx, rules 0.3)

- It flags every donor wallet in rounds 1 to 4. These are the author's own demo wallets. That is **not an
  independent test**: two rules were changed after the first version missed them.
- Across all 1,668 wallets that have called any realm (last call treated as a gift) it flags **330 (20%)**.
- Among 612 wallets that have published code, a rough stand-in for honest users, it flags **29 (5%)**.
  Treat that as optimistic: developers tend to have varied activity, and one person may own several of them.
- Among the other 1,055 wallets it flags 301 (29%). How many of those are honest is unknown.
- Faucet handling matters most. With only one faucet excluded, the publisher figure was 25% (rules 0.2).
  All three entries in `excludedFunders` are inferred from behaviour, not confirmed.
- An attacker who funds through a faucet, or from unrelated sources, avoids the main signal.

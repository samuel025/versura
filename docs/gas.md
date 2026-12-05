# Gas and storage measurements (gnodev, local chain)

Measured 2026-12-05 on a local gnodev node running the realm as written at that date.
Scenario: 1 round, 50 projects, 200 registered donors (155 donations landed before the
round's end block; the remaining 45 were correctly rejected as "round is closed").

| Operation | Gas used | Notes |
|---|---|---|
| `r/sys/namereg/v0.Register` | 25M to 40M | Grows as more names exist. One-time per donor. Free in ugnot. |
| `CreateRound` | 8.9M | |
| `AddProject` | 8.8M to 12.2M | Grows with project count. |
| `Donate` | 15M to 21M | First gift to a project; about 7M of it is the name lookup. |
| `Finalize` (50 projects) | 75M | One transaction. |
| `Distribute` (50 projects, one batch) | 56M | `Distribute(roundID, batch)` supports batches. |
| `qf.SqrtScaled` (one call) | about 0.9M | Two calls per donation. |

Context: test13 max gas per block was 3,000,000,000 (Gno issue #5906). A GRC20 transfer
costs about 20M gas and a swap about 72M, so Versura's calls are in the normal range.
At the 1 ugnot per 1000 gas floor, 20M gas is about 0.02 GNOT.

Storage: a first donation stores about 4.1 KB, which costs about 0.41 GNOT as a refundable
storage deposit (100 ugnot per byte on the local chain). Tell donors in the README, and
consider dropping the per-round donor tree to save about a third of it.

Result check on chain: pool 1000 GNOT + donations 311 GNOT = payouts 1310.999965 GNOT +
refund 0.000035 GNOT (rounding dust). The invariant holds exactly.

Gate decision: GO.

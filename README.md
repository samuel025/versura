# Versura

**Quadratic funding for Gno public goods.** Many small donors beat one big one: a matching pool is split by *how many different people* backed each project, not by how much money they gave.

Built in Gno, deployed on the Onyx testnet (`onyx-1`) for the Gnome Tavern hackathon.

- **Live round (on-chain page):** https://onyx.testnets.gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura:round/1
- **Realm:** `gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura`
- **Math package:** `gno.land/p/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/qf`
- **Web app:** `web/` (plain static files; hosted link to be added here)
- **Deployment record** (heights, tx hashes): [`deployments/onyx.md`](deployments/onyx.md)

## Honest data note

The round linked above is a **demo round seeded by the project author**. Its 10 donor wallets (`nym-demodonor001` to `010`) and 6 placeholder "Example:" projects were created and funded by the author to show the mechanism. **It is not organic usage** and is labeled that way on-chain (the round has `demo=true`), in the app, and here. No other team's project is listed without their consent.

## The idea in one example

A 50 GNOT pool, two projects:

| | Backers | Given | Result |
|---|---|---|---|
| Project A | 5 people × 1 GNOT | 5 GNOT | gets most of the pool |
| Project B | 1 person × 5 GNOT | 5 GNOT | gets no match |

Same money, very different breadth of support. Versura rewards breadth. On the live round, "Block explorer" took 5 GNOT from a single wallet and earns no match, while "Docs tooling" earns about 32 GNOT from five small gifts.

## How the math works

For each project, take the square root of every donor's total gift, add those up, and square the sum. Subtract the money actually given; the remainder is that project's *excess*. The pool is split in proportion to excess.

- Integer-only, no floats. Fixed-point scale `K = 1e6`, `uint256` in Gno, `BigInt` in JS.
- Rounding is always down. Leftover dust is returned to the organizer with the unallocated remainder.
- Optional per-project cap on the share of the pool, applied once without redistribution.
- If total excess is zero, the whole pool is refunded.
- The web app ports the same math ([`web/js/qf.js`](web/js/qf.js)) so its live preview matches what the realm pays. Both are tested against the same vectors.

## Round lifecycle

1. **`CreateRound`** (organizer, sends the pool): name, end block, min donation, per-donor cap, optional max match share.
2. **`AddProject`** (organizer): name, description, payout address.
3. **`Donate`** (anyone with a registered name, sends ugnot): gifts to the same project add up per donor.
4. After the end block, **`Finalize`** (anyone) locks the matching.
5. **`Distribute`** (anyone, batchable) pays every project its gifts plus its match.
6. **`RefundRemainder`** (organizer) returns what was not allocated.

Read helpers: `RoundInfo`, `ProjectInfo`, `DonorTotal`, `RoundCount`, and `Render()` pages (`round/<id>`, `round/<id>/results`, `round/<id>/json`, `how`).

## Guards and limits

Versura offers **Sybil mitigation, not Sybil resistance**. A registered name is not proof of one human, and collusion is not detected.

- Donating requires a name registered in `r/sys/users` (free, one transaction; names look like `nym-bluefox123`).
- Minimum donation and a per-donor-per-project cap, set per round.
- Only `ugnot`; only direct user calls (`maketx call`), not realm-to-realm.
- A project's own payout address cannot donate to it.
- Everything is public, so anyone can audit a round.
- Testnet GNOT has no monetary value.

## Give with `gnokey`

```sh
gnokey maketx call -pkgpath gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura -func Donate \
  -args 1 -args <PROJECT_ID> -send 1000000ugnot \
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
cd web && npm run serve   # http://localhost:8080
cd web && npm test        # math tests
```

Adena signing has not yet been tested with the real extension; everything else was tested against a local chain and Onyx.

## Develop and test

```sh
cd p/versura/qf && gno test .
cd r/versura && gno test . && gno lint .
```

Measured gas (local node) is in [`docs/gas.md`](docs/gas.md): Donate about 15 to 21M, Finalize 75M and Distribute 56M for 50 projects, against a 3B block limit.

## Repository layout

```
p/versura/qf     integer quadratic funding math (pure package, tested)
r/versura        the round realm and Render() pages
web/             static front end
scripts/         deploy and demo-seeding scripts (read them before running)
deployments/     what was deployed on Onyx, with heights and tx hashes
docs/gas.md      gas and storage measurements
```

## License

MIT. See [LICENSE](LICENSE).

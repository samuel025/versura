// Round planner: "what happens if I launch a round with these settings?" Pure functions over the same integer
// engine the realm uses (qf.js). Nothing here is read from the chain; it is a what-if for organizers.
import { weightedScore, excess, allocate } from "./qf.js";

const G = 1_000_000n;

/** Split `total` donors across `n` projects with popularity skew `s` (0 = even, 1 = a few popular projects). Largest remainder. */
export function spreadDonors(total, n, s) {
  const w = Array.from({ length: n }, (_, i) => (s ? 1 / (i + 1) ** s : 1));
  const sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (x / sum) * total), out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return out;
}

function settle(pool, maxBps, projects) {
  const ex = projects.map((entries) => { const { s, d } = weightedScore(entries); return excess(s, d); });
  const { matches, refund } = allocate(pool, ex, BigInt(maxBps));
  return { matches, refund };
}

/**
 * cfg: { pool, min, cap, maxBps, unlistedBps, projects, donors, gift, skew, listedPct, attacker: { budget, wallets, listed } | null }
 * Amounts are ugnot BigInt. Returns the per-project table and the headline numbers, or { error } for unusable input.
 */
export function planRound(cfg) {
  const { pool, min, cap, maxBps = 0, unlistedBps = 10000, projects: n, donors, gift: rawGift, skew = 0, listedPct = 100 } = cfg;
  if (!(n >= 1 && n <= 30)) return { error: "Use between 1 and 30 projects." };
  if (!(donors >= 0 && donors <= 5000)) return { error: "Use between 0 and 5000 donors." };
  if (pool <= 0n) return { error: "The pool must be above zero." };
  if (rawGift < min) return { error: "The typical gift is below the smallest gift you set." };
  const gift = rawGift > cap ? cap : rawGift;
  const counts = spreadDonors(donors, n, skew), honest = [];
  counts.forEach((c, i) => {
    const listedHere = Math.round((c * listedPct) / 100), entries = [];
    for (let k = 0; k < c; k++) entries.push({ total: gift, bps: k < listedHere ? 10000 : unlistedBps });
    honest.push(entries);
  });
  const names = counts.map((_, i) => `Project ${i + 1}`);
  const asRef = honest.map((es) => es.map((e) => ({ total: e.total, bps: 10000 })));
  const ref = settle(pool, maxBps, asRef), base = settle(pool, maxBps, honest);
  let attack = null, spent = 0n, attackerWallets = 0;
  if (cfg.attacker && cfg.attacker.wallets >= 1 && cfg.attacker.budget > 0n) {
    const a = cfg.attacker, w = BigInt(a.wallets);
    let each = a.budget / w; if (each > cap) each = cap;
    if (each < min) return { error: "The attacker's budget split over that many wallets is below the smallest gift, so the gifts would be refused." };
    attackerWallets = a.wallets; spent = each * w;
    const entries = Array.from({ length: a.wallets }, () => ({ total: each, bps: a.listed ? 10000 : unlistedBps }));
    attack = settle(pool, maxBps, [...honest, entries]);
  }
  const sum = (xs) => xs.reduce((a, b) => a + b, 0n);
  const rows = names.map((name, i) => ({
    name, backers: counts[i], given: gift * BigInt(counts[i]),
    ref: ref.matches[i], base: base.matches[i], attack: attack ? attack.matches[i] : null,
  }));
  if (attack) rows.push({ name: "The attacker's project", backers: attackerWallets, given: spent, ref: 0n, base: 0n, attack: attack.matches[n], attacker: true });
  let dist = 0n; for (let i = 0; i < n; i++) dist += base.matches[i] > ref.matches[i] ? base.matches[i] - ref.matches[i] : ref.matches[i] - base.matches[i];
  const honestBase = sum(base.matches), honestAttack = attack ? sum(attack.matches.slice(0, n)) : null;
  return {
    rows, gift, counts, spent,
    refundBase: base.refund, refundRef: ref.refund,
    attackerGets: attack ? attack.matches[n] : 0n,
    honestLoss: attack ? honestBase - honestAttack : 0n,
    shiftedByRules: dist / 2n, // pool that lands on different projects than it would with no allowlist
    unmatchable: honest.filter((es) => es.filter((e) => e.bps > 0).length < 2).length, // projects with fewer than two backers whose gifts count for matching
    noMatch: counts.filter((c) => c < 2).length, // projects that cannot earn a match yet (fewer than two backers)
  };
}

export { G };

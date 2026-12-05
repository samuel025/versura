// Versura matching math, ported from p/versura/qf (Gno) to BigInt.
// Integer-only; checked against the same test vectors as the realm (see test/qf.test.mjs),
// so the live estimate in the app equals what the realm pays out.
// All amounts are ugnot as BigInt (1 GNOT = 1,000,000 ugnot).

export const K = 1_000_000n;
export const UGNOT = 1_000_000n;

/** floor(sqrt(n)) exactly, by Newton's method. */
export function isqrt(n) {
  if (n < 0n) throw new RangeError("isqrt of negative");
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

/** isqrt(amount * K^2) = floor(K * sqrt(amount)) */
export const sqrtScaled = (amount) => isqrt(amount * K * K);

/** Change to a project's score S when one donor's total goes from a to b. */
export function scoreDelta(a, b) {
  if (b < a) throw new RangeError("total cannot decrease");
  return sqrtScaled(b) - sqrtScaled(a);
}

/** max(0, S^2/K^2 - D), floored: a project's weight in the matching split. */
export function excess(s, d) {
  const e = (s * s) / (K * K) - d;
  return e > 0n ? e : 0n;
}

/**
 * Split `pool` across projects by excess, flooring every division.
 * If maxBps > 0 each match is capped once at pool*maxBps/10000 (no redistribution).
 * Returns each match and the refund (cap excess + dust, or the whole pool if nothing earns).
 */
export function allocate(pool, excesses, maxBps = 0n) {
  maxBps = BigInt(maxBps);
  if (maxBps > 10000n) throw new RangeError("maxBps above 10000");
  const matches = excesses.map(() => 0n);
  const total = excesses.reduce((a, b) => a + b, 0n);
  if (total === 0n) return { matches, refund: pool };
  const cap = maxBps > 0n ? (pool * maxBps) / 10000n : 0n;
  let allocated = 0n;
  excesses.forEach((e, i) => {
    let m = (pool * e) / total;
    if (maxBps > 0n && m > cap) m = cap;
    matches[i] = m;
    allocated += m;
  });
  return { matches, refund: pool - allocated };
}

/** Build S and D for a project from its donors' totals. */
export function projectScore(donorTotals) {
  let s = 0n, d = 0n;
  for (const t of donorTotals) { s += scoreDelta(0n, t); d += t; }
  return { s, d };
}

/**
 * Weighted score and money for one project (the organizer-allowlist design used by the v3 realm via p/versura/qfw).
 * entries: [{ total, bps }] with one entry per backer: that backer's TOTAL in ugnot and their weight in
 * basis points (0..10000, frozen when they first give). Each backer adds floor(floor(1e6*sqrt(total)) * bps / 1e4)
 * to S, and floor(total * bps^2 / 1e8) to D. With every weight at 10000 this equals projectScore exactly.
 * D carries the weight squared so that two half-weight backers are not treated as zero.
 */
export function weightedScore(entries) {
  let s = 0n, d = 0n;
  for (const { total, bps } of entries) {
    const w = BigInt(bps);
    if (w < 0n || w > 10000n) throw new RangeError("weight must be 0..10000 bps");
    s += (scoreDelta(0n, total) * w) / 10000n;
    d += (total * w * w) / 100_000_000n;
  }
  return { s, d };
}

/** Change to S and weighted D when one backer's total goes from `before` to `after` at weight `bps` (as the realm's Donate adds it). */
export function wDelta(before, after, bps = 10000) {
  const a = weightedScore([{ total: after, bps }]), b = weightedScore([{ total: before, bps }]);
  return { s: a.s - b.s, d: a.d - b.d };
}

/**
 * Same guards as the realm's Donate, in the same order, with the same wording,
 * so the app can explain a rejection before the wallet opens.
 * Returns an error string, or "" if the gift is acceptable.
 */
export function checkDonation({ amount, before = 0n, min, cap, open = true }) {
  if (!open) return "This round is closed.";
  if (amount <= 0n) return "Enter an amount to give.";
  if (amount < min) return `The minimum gift is ${fmtGnot(min)}.`;
  if (before + amount > cap) {
    const room = cap > before ? cap - before : 0n;
    return room === 0n
      ? `You have reached the ${fmtGnot(cap)} limit for this project.`
      : `The limit is ${fmtGnot(cap)} per person for each project. You can still give up to ${fmtGnot(room)} here.`;
  }
  return "";
}

/**
 * What a gift changes. `projects` = [{id, s, d}] as on chain now.
 * Returns the project's match and rank before and after, plus the matching the gift itself adds.
 */
export function previewDonation({ pool, maxBps = 0n, projects, projectId, before = 0n, amount, bps = 10000 }) {
  const rank = (ms, idx) => 1 + ms.filter((m, i) => m > ms[idx] || (m === ms[idx] && i < idx)).length;
  const idx = projects.findIndex((p) => p.id === projectId);
  if (idx < 0) throw new RangeError("unknown project");
  const now = allocate(pool, projects.map((p) => excess(p.s, p.d)), maxBps).matches;
  const next = projects.map((p, i) =>
    i === idx ? { ...p, s: p.s + wDelta(before, before + amount, bps).s, d: p.d + wDelta(before, before + amount, bps).d } : p);
  const after = allocate(pool, next.map((p) => excess(p.s, p.d)), maxBps).matches;
  return {
    matchBefore: now[idx], matchAfter: after[idx], added: after[idx] - now[idx],
    rankBefore: rank(now, idx), rankAfter: rank(after, idx), count: projects.length,
  };
}

/** What a plain proportional split (by money only) would pay: the "one rich donor" baseline. */
export function proportional(pool, donations) {
  const total = donations.reduce((a, b) => a + b, 0n);
  if (total === 0n) return donations.map(() => 0n);
  return donations.map((d) => (pool * d) / total);
}

/** "12.5 GNOT" from ugnot (BigInt or number). */
export function fmtGnot(u, { unit = true, maxFrac = 3 } = {}) {
  u = BigInt(u);
  const neg = u < 0n; if (neg) u = -u;
  const whole = u / UGNOT;
  let frac = (u % UGNOT).toString().padStart(6, "0").slice(0, maxFrac).replace(/0+$/, "");
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + w + (frac ? "." + frac : "") + (unit ? " GNOT" : "");
}

/** Parse "1.25" into ugnot BigInt; returns null if invalid. */
export function parseGnot(text) {
  const m = /^\s*(\d+)(?:\.(\d{1,6}))?\s*$/.exec(text || "");
  if (!m) return null;
  return BigInt(m[1]) * UGNOT + BigInt((m[2] || "").padEnd(6, "0") || "0");
}

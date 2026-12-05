// Funding impact report: plain arithmetic on a round's public data. Read-only.
// Language rule: these are registered WALLETS, not people. Nothing here measures unique humans or resists Sybil attacks.

const BROAD = 3; // a project counts as "broadly supported" with at least this many different backing wallets
const bps = (num, den) => (den > 0n ? Number((num * 10000n) / den) : 0);

/**
 * round: realm round (BigInt amounts). donors: Map(projectId -> Map(address -> ugnot total)).
 * `partial` marks that some donor lists were not read in full (figures that need every donor become approximate).
 */
export function impactReport(round, donors, partial = false) {
  const ps = round.projects, estimate = round.status === "Open";
  const wallet = new Map(); // address -> total across projects
  const gifts = []; // every wallet-project total
  for (const p of ps) for (const [a, u] of donors.get(p.id) ?? []) { wallet.set(a, (wallet.get(a) ?? 0n) + u); gifts.push(u); }
  const given = ps.reduce((a, p) => a + p.donations, 0n);
  const matched = ps.reduce((a, p) => a + p.match, 0n);
  const byWallet = [...wallet.values()].sort((a, b) => (b > a ? 1 : b < a ? -1 : 0));
  const walletSum = byWallet.reduce((a, b) => a + b, 0n);
  gifts.sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));
  const median = gifts.length ? (gifts.length % 2 ? gifts[(gifts.length - 1) / 2] : (gifts[gifts.length / 2 - 1] + gifts[gifts.length / 2]) / 2n) : 0n;
  const payouts = ps.map((p) => p.donations + p.match), payTotal = payouts.reduce((a, b) => a + b, 0n);
  const hhi = payTotal > 0n ? payouts.reduce((a, x) => a + (bps(x, payTotal) * bps(x, payTotal)) / 10000, 0) : 0; // 0..10000
  const broad = ps.filter((p) => p.donors >= BROAD), broadMatch = broad.reduce((a, p) => a + p.match, 0n);
  return {
    estimate, partial, pool: round.pool, toppedUp: round.toppedUp ?? 0n,
    wallets: wallet.size, projects: ps.length,
    projectsFunded: ps.filter((p) => p.donations > 0n).length, projectsMatched: ps.filter((p) => p.match > 0n).length,
    singleBacker: ps.filter((p) => p.donors === 1).length,
    given, matched, refund: round.status === "Open" ? round.pool - matched : round.refund,
    leverageMilli: given > 0n ? Number((matched * 1000n) / given) : 0, // matching per GNOT given, x1000
    topWalletBps: bps(byWallet[0] ?? 0n, walletSum), top3WalletBps: bps(byWallet.slice(0, 3).reduce((a, b) => a + b, 0n), walletSum),
    medianGift: median, largestGift: gifts[gifts.length - 1] ?? 0n,
    topProjectBps: bps(payouts.reduce((m, x) => (x > m ? x : m), 0n), payTotal), hhi,
    broadThreshold: BROAD, broadProjects: broad.length, broadMatchBps: bps(broadMatch, matched),
  };
}

const pct = (b) => `${(b / 100).toFixed(1)}%`;
// Exact, never rounded up: whole GNOT plus up to six decimals with trailing zeros trimmed.
const g = (u) => { const w = u / 1_000_000n, f = (u % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, ""); return `${w}${f ? "." + f : ""} GNOT`; };

/** A short plain-text version organizers can paste. Same figures as the panel, same caveat. */
export function reportText(r, name) {
  const lines = [
    `Funding impact report: ${name}${r.estimate ? " (round still open: matching figures are estimates)" : ""}`,
    `Registered wallets that gave: ${r.wallets}. Projects: ${r.projects} (${r.projectsFunded} received gifts, ${r.projectsMatched} earned matching, ${r.singleBacker} had a single backing wallet and earned none).`,
    `Given by wallets: ${g(r.given)}. Matching ${r.estimate ? "estimated" : "distributed"}: ${g(r.matched)} from a pool of ${g(r.pool)}${r.refund > 0n ? ` (${g(r.refund)} ${r.estimate ? "would be returned" : "returned"} to the organizer)` : ""}. Matching per GNOT given: ${(r.leverageMilli / 1000).toFixed(2)}.`,
    `Largest wallet: ${pct(r.topWalletBps)} of all gifts; top three: ${pct(r.top3WalletBps)}. Median gift: ${g(r.medianGift)}; largest: ${g(r.largestGift)}.`,
    `Payout concentration: largest project ${pct(r.topProjectBps)} of all payouts, HHI ${Math.round(r.hhi)} of 10000.`,
    `Projects backed by ${r.broadThreshold}+ wallets: ${r.broadProjects}, receiving ${pct(r.broadMatchBps)} of the matching.`,
    r.partial ? "Some donor lists were too long to read in full, so wallet figures are approximate." : "",
    "Caveat: wallets are not people. These figures do not show that donors are unique humans or resist Sybil attacks.",
  ];
  return lines.filter(Boolean).join("\n");
}

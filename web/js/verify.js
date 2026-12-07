// Independent round verifier. Pure and read-only: give it a round as the realm reports it plus every
// project's donor totals, and it recomputes everything with the same integer math and compares.
// It never changes anything. A pass means "the numbers are consistent with the published rules",
// not "the donors are real people".
import { K, sqrtScaled, weightedScore, excess, allocate } from "./qf.js";

const FULL = 10000n;
const bpsOf = (weights, pid, addr) => weights.get(pid)?.get(addr) ?? FULL;


/**
 * round: RoundJSON fields as BigInt where amounts (see chain.getRound).
 * donors: Map(projectId -> Map(address -> ugnot)); complete: Map(projectId -> boolean) whether the list was read in full;
 * weights: Map(projectId -> Map(address -> bps)) from the audit table (absent = full power, as on realms without allowlists).
 * Returns { checks: [{id, label, status: "pass"|"fail"|"skip", detail}], rows, ok, failed, skipped }.
 */
export function verifyRound(round, donors, complete = new Map(), weights = new Map()) {
  const checks = [], add = (id, label, status, detail = "") => checks.push({ id, label, status, detail });
  const cancelled = round.status === "Cancelled"; // nothing is matched, so the matching checks do not apply
  const closed = round.status !== "Open" && !cancelled;
  const ps = round.projects;
  const full = (p) => complete.get(p.id) !== false && donors.has(p.id) && (donors.get(p.id)?.size ?? 0) === p.donors;
  const allFull = ps.every(full);

  // Per-project recomputation from donor totals.
  const rows = ps.map((p) => {
    const entries = [...(donors.get(p.id) ?? [])].map(([addr, total]) => ({ addr, total, bps: bpsOf(weights, p.id, addr) }));
    const { s, d } = weightedScore(entries);
    return { id: p.id, name: p.name, listed: entries.length, reported: p.donors, s, d, money: entries.reduce((a, e) => a + e.total, 0n), entries, donorsComplete: full(p), p };
  });

  // 1. Donor lists were read in full.
  const partial = rows.filter((r) => !r.donorsComplete);
  add("lists", "Every donor list was read in full", partial.length ? "skip" : "pass",
    partial.length ? `${partial.map((r) => `${r.name} (read ${r.listed} of ${r.reported})`).join("; ")}. Checks that need every donor are skipped, not passed.` : `${rows.reduce((a, r) => a + r.listed, 0)} donor totals across ${rows.length} projects.`);

  // 2. Donations and scores per project.
  const cuts = new Map((round.cuts ?? []).map((c) => [c.donor, c])); // weights reduced in the review window
  const weighted = (round.unlistedBps ?? 10000) < 10000 || cuts.size > 0; // donors carry weights
  const dBad = rows.filter((r) => r.donorsComplete && r.listed === r.reported && r.money !== r.p.donations);
  add("donations", "Each project's donations equal the sum of its donors' totals", !allFull ? "skip" : dBad.length ? "fail" : "pass",
    dBad.map((r) => `${r.name}: donors sum to ${r.money}, realm says ${r.p.donations}`).join("; "));
  const sBad = rows.filter((r) => r.donorsComplete && r.listed === r.reported && r.s !== r.p.s);
  add("scores", weighted ? "Each project's score S equals the weighted sum of floor(1,000,000 × √donor total)" : "Each project's score S equals the sum of floor(1,000,000 × √donor total)", !allFull ? "skip" : sBad.length ? "fail" : "pass",
    sBad.map((r) => `${r.name}: recomputed ${r.s}, realm says ${r.p.s}`).join("; "));
  // Allowlist rounds only: weights must be one of the two the round allows, the same for a donor everywhere, and D must match.
  if (weighted) {
    const allowed = new Set([FULL, BigInt(round.unlistedBps)]), seen = new Map(), bad = [];
    for (const r of rows) for (const e of r.entries) {
      const cut = cuts.get(e.addr);
      const fine = cut ? e.bps === BigInt(cut.to) && cut.to < cut.from && allowed.has(BigInt(cut.from)) : allowed.has(e.bps);
      if (!fine) bad.push(`${r.name}: ${e.addr.slice(0, 8)}… has weight ${e.bps}`);
      if (seen.has(e.addr) && seen.get(e.addr) !== e.bps) bad.push(`${e.addr.slice(0, 8)}… has different weights on different projects`);
      seen.set(e.addr, e.bps);
    }
    add("weights", `Every donor's weight is 10000 (listed) or ${round.unlistedBps ?? 10000} (unlisted)${cuts.size ? ", or the recorded reduced value" : ""}, and the same on every project`, bad.length ? "fail" : allFull ? "pass" : "skip",
      !bad.length && !allFull ? "Some donor lists were not read in full." : bad.join("; "));
    const wBad = rows.filter((r) => r.donorsComplete && r.listed === r.reported && r.d !== r.p.d);
    add("wmoney", "Each project's weighted money D equals the sum of floor(total × weight² / 10⁸)", !allFull ? "skip" : wBad.length ? "fail" : "pass",
      wBad.map((r) => `${r.name}: recomputed ${r.d}, realm says ${r.p.d}`).join("; "));
  }
  const tot = ps.reduce((a, p) => a + p.donations, 0n);
  add("totalDonated", "Round total donated equals the sum over projects", tot === round.totalDonated ? "pass" : "fail",
    tot === round.totalDonated ? "" : `projects sum to ${tot}, round says ${round.totalDonated}`);

  // 3. Rules: per-donor limits and the payout-address rule.
  const over = [], under = [], selfFund = [];
  for (const r of rows) for (const [addr, u] of donors.get(r.id) ?? []) {
    if (u > round.perDonorCap) over.push(`${r.name}: ${addr.slice(0, 8)}…`);
    if (u < round.minDonation) under.push(`${r.name}: ${addr.slice(0, 8)}…`);
    if (addr === r.p.payout) selfFund.push(r.name);
  }
  // A violation among the donors we did read is a real failure; but "none found" is only a pass if we read every donor.
  const verdict = (found) => (found.length ? "fail" : allFull ? "pass" : "skip");
  const unseen = (found) => (!found.length && !allFull ? "Some donor lists were not read in full, so a violation could be hidden in the unread part." : found.join("; "));
  add("cap", "No donor is over the per-donor cap on any project", verdict(over), unseen(over));
  add("min", "No donor total is under the minimum donation", verdict(under), unseen(under));
  add("self", "No project's payout address gave to its own project", verdict(selfFund), unseen(selfFund));

  // 4. Matching: recompute from the donors (when complete) and compare.
  const ex = rows.map((r) => (allFull ? excess(r.s, r.d) : excess(r.p.s, r.p.d)));
  const { matches, refund } = allocate(round.pool, ex, round.maxMatchBps);
  const mBad = rows.filter((r, i) => r.p.match !== matches[i]);
  const basis = allFull ? "from the donor totals" : "from the realm's reported scores (donor lists incomplete)";
  add("match", closed ? `Every project's match equals the recomputed split (${basis})` : `Current estimates equal the recomputed split (${basis})`,
    cancelled ? "skip" : mBad.length ? "fail" : "pass", cancelled ? "The round was cancelled." : mBad.map((r) => `${r.name}: recomputed ${matches[rows.indexOf(r)]}, realm says ${r.p.match}`).join("; "));
  if (round.maxMatchBps > 0n && !cancelled) {
    const cap = (round.pool * round.maxMatchBps) / 10000n, hit = ps.filter((p) => p.match > cap);
    add("projcap", "No project's match is over the per-project cap", hit.length ? "fail" : "pass", hit.map((p) => p.name).join("; "));
  }

  // 5. Books.
  if (closed) {
    const paid = ps.reduce((a, p) => a + p.donations + p.match, 0n);
    add("refund", "Refund equals pool minus all matches (cap excess plus rounding dust)", round.refund === refund ? "pass" : "fail",
      round.refund === refund ? "" : `recomputed ${refund}, realm says ${round.refund}`);
    const ok = round.pool + round.totalDonated === paid + round.refund;
    add("books", "Pool + donations = payouts + refund, to the last unit", ok ? "pass" : "fail",
      `pool ${round.pool} + donations ${round.totalDonated} = payouts ${paid} + refund ${round.refund} (ugnot)`);
    add("state", "Distribution state is consistent", round.status === "Distributed" ? (round.paidProjects === ps.length ? "pass" : "fail") : "skip",
      round.status === "Distributed" ? `${round.paidProjects} of ${ps.length} projects paid` : `status is ${round.status}; payouts not complete yet`);
  } else if (cancelled) {
    add("books", "Pool + donations = payouts + refund", "skip", "The round was cancelled: gifts and pool money are taken back individually.");
  } else {
    add("books", "Pool + donations = payouts + refund", "skip", "The round is still open, so only estimates exist. Check again after it is finalized.");
  }

  const failed = checks.filter((c) => c.status === "fail").length, skipped = checks.filter((c) => c.status === "skip").length;
  return { checks, rows, ok: failed === 0, failed, skipped, passed: checks.length - failed - skipped, replay: replayRound(round, donors, complete, weights) };
}



/**
 * Step-by-step reconstruction of a round's matching from donor totals, using the same integer arithmetic as the realm.
 * For each project: every donor's term floor(K*sqrt(total)), S = sum of terms, S^2/K^2, D, excess = max(0, S^2/K^2 - D).
 * Then match = floor(pool * excess / total excess), capped once at pool*maxBps/10000 when a cap is set.
 * A project whose donor list is incomplete uses the realm's reported S and D and says so (`complete: false`).
 */
export function replayRound(round, donors, complete = new Map(), weights = new Map()) {
  const rows = round.projects.map((p) => {
    const list = [...(donors.get(p.id) ?? new Map())].map(([addr, total]) => {
      const bps = bpsOf(weights, p.id, addr), raw = sqrtScaled(total);
      return { addr, total, bps, rawTerm: raw, term: (raw * bps) / 10000n, money: (total * bps * bps) / 100_000_000n };
    });
    const read = complete.get(p.id) !== false && list.length === p.donors;
    const s = read ? list.reduce((a, x) => a + x.term, 0n) : p.s, d = read ? list.reduce((a, x) => a + x.money, 0n) : p.d;
    const sq = (s * s) / (K * K);
    return { id: p.id, name: p.name, donors: list, complete: read, s, d, sq, excess: excess(s, d), realmMatch: p.match };
  });
  const totalExcess = rows.reduce((a, r) => a + r.excess, 0n);
  const cap = round.maxMatchBps > 0n ? (round.pool * round.maxMatchBps) / 10000n : null;
  let allocated = 0n;
  for (const r of rows) {
    r.raw = totalExcess > 0n ? (round.pool * r.excess) / totalExcess : 0n;
    r.capped = cap !== null && r.raw > cap;
    r.match = r.capped ? cap : r.raw;
    r.agrees = r.match === r.realmMatch;
    allocated += r.match;
  }
  return { rows, pool: round.pool, totalExcess, cap, allocated, refund: round.pool - allocated, wholePoolReturned: totalExcess === 0n };
}

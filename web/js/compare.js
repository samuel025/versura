// Compare three ways to split one matching pool over the same donations. Pure, integer-only, read-only.
//  - Quadratic funding (what Versura pays): weight = excess of (sum of square roots)^2 over money given.
//  - Proportional: the pool follows the money.
//  - Equal: the pool is shared equally among projects that received any gift.
// Also measures two stress tests per method, because every mechanism trades something off.
import { projectScore, excess, allocate, proportional } from "./qf.js";

export const METHODS = [
  { id: "qf", name: "Quadratic funding", note: "Rewards how many people back a project." },
  { id: "prop", name: "Proportional to money", note: "Rewards how much money a project raised." },
  { id: "equal", name: "Equal split", note: "Ignores support entirely." },
];

/** Match for every project under one method. lists: array (per project) of donor-total arrays, in ugnot BigInt. */
export function split(method, pool, lists, maxBps = 0n) {
  const given = lists.map((l) => l.reduce((a, b) => a + b, 0n));
  if (method === "prop") return proportional(pool, given);
  if (method === "equal") {
    const live = given.filter((g) => g > 0n).length;
    return given.map((g) => (g > 0n ? pool / BigInt(live) : 0n));
  }
  const ex = lists.map((l) => { const { s, d } = projectScore(l); return excess(s, d); });
  return allocate(pool, ex, maxBps).matches;
}

/**
 * projects: [{ id, name, totals: [ugnot per donor] }]. Returns per-project matches for each method plus stress tests
 * run on the single largest donor total: what their project loses if that gift had not been made ("leave-out"), and what
 * it gains if the same money were split over `wallets` wallets ("split").
 */
export function compareMechanisms({ pool, projects, maxBps = 0n, wallets = 10 }) {
  const lists = projects.map((p) => p.totals);
  const rows = projects.map((p, i) => ({ id: p.id, name: p.name, backers: p.totals.length, given: lists[i].reduce((a, b) => a + b, 0n) }));
  const byMethod = {};
  for (const m of METHODS) { const mt = split(m.id, pool, lists, maxBps); byMethod[m.id] = mt; rows.forEach((r, i) => { r[m.id] = mt[i]; }); }

  // Largest single donor total across all projects.
  let top = null;
  projects.forEach((p, pi) => p.totals.forEach((t, di) => { if (!top || t > top.amount) top = { pi, di, amount: t }; }));
  let stress = null;
  if (top && top.amount >= BigInt(wallets)) {
    const n = BigInt(wallets), part = top.amount / n, rem = top.amount - part * n;
    const without = lists.map((l, i) => (i === top.pi ? l.filter((_, di) => di !== top.di) : l));
    const splitL = lists.map((l, i) => (i === top.pi ? [...l.filter((_, di) => di !== top.di), ...Array.from({ length: wallets }, (_, k) => (k === 0 ? part + rem : part))] : l));
    stress = { projectId: projects[top.pi].id, projectName: projects[top.pi].name, amount: top.amount, wallets, byMethod: {} };
    for (const m of METHODS) {
      const base = byMethod[m.id][top.pi];
      stress.byMethod[m.id] = {
        leaveOut: base - split(m.id, pool, without, maxBps)[top.pi],   // how much of its match depends on this one gift
        splitGain: split(m.id, pool, splitL, maxBps)[top.pi] - base,   // extra match from splitting the same money across wallets
      };
    }
  }
  const winner = {}; for (const m of METHODS) { let w = 0; rows.forEach((r, i) => { if (r[m.id] > rows[w][m.id]) w = i; }); winner[m.id] = rows[w][m.id] > 0n ? rows[w].name : "none"; }
  return { rows, winner, stress, pool };
}

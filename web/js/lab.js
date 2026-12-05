// Fairness Lab: deterministic, invented scenarios run through the realm's own matching math.
// Nothing here is read from the chain. Policies marked "what-if" are NOT implemented in the realm:
// they show what a different trust assumption would change, not a feature that exists.
import { projectScore, excess, allocate } from "./qf.js";

const G = 1_000_000n;
export const gn = (x) => BigInt(Math.round(x * 1e6));
export const POOL = 100n * G;

export const PROJECTS = [
  { id: 1, name: "Community Library" }, { id: 2, name: "Open-source Tools" }, { id: 3, name: "Garden Co-op" },
  { id: 4, name: "Neighborhood Radio" }, { id: 5, name: "Repair Workshop" },
];
const HONEST_IDS = [1, 2, 3, 4, 5];
const wallet = (id, owner, gifts) => ({ id, owner, gifts: new Map(Object.entries(gifts).map(([k, v]) => [Number(k), v])) });

/** 24 independent people, 1 GNOT each, spread over the five honest projects. */
export function honestCrowd() {
  return Array.from({ length: 24 }, (_, i) => wallet(`h${i + 1}`, `h${i + 1}`, { [HONEST_IDS[i % 5]]: G }));
}

/** One person controlling `n` wallets that all back project 6. With `stealth`, each wallet also gives
 *  0.1 GNOT to a different subset of honest projects so no two wallets share the same pattern. */
export function sybilScenario({ budget = 20, n = 10, stealth = false } = {}) {
  const each = gn(budget / n), atk = [];
  for (let i = 1; i <= n; i++) {
    const gifts = { 6: each };
    if (stealth) HONEST_IDS.forEach((pid, b) => { if ((i >> b) & 1) gifts[pid] = G / 10n; });
    atk.push(wallet(`a${i}`, "attacker", gifts));
  }
  return {
    id: "sybil" + (stealth ? "-stealth" : ""), boosted: [6], projects: [...PROJECTS, { id: 6, name: "Hilltop Booster Fund", boosted: true }],
    title: stealth ? "Stealth Sybil: wallets that look different" : "Sybil: one person, many wallets",
    story: stealth
      ? `The same ${budget} GNOT split over ${n} wallets, but each wallet also gives a little to a different mix of honest projects so no two share an identical pattern.`
      : `One person splits ${budget} GNOT over ${n} wallets that all back the same project. The honest alternative is one wallet giving ${budget} GNOT.`,
    wallets: [...honestCrowd(), ...atk],
    fair: [...honestCrowd(), wallet("a1", "attacker", { 6: gn(budget) })],
  };
}

export function whaleScenario() {
  return {
    id: "whale", boosted: [1], projects: PROJECTS,
    title: "Whale plus community",
    story: "One donor gives 50 GNOT to a project that already has five small backers. The fair version is the same donor giving the per-person limit.",
    wallets: [...honestCrowd(), wallet("whale", "whale", { 1: gn(50) })],
    fair: [...honestCrowd(), wallet("whale", "whale", { 1: gn(5) })],
  };
}

export function ringScenario() {
  const ids = [6, 7, 8, 9, 10, 11, 12, 13], ring = ids.map((own, k) => {
    const gifts = {}; ids.forEach((o) => { if (o !== own) gifts[o] = G; });
    return wallet(`f${k + 1}`, `f${k + 1}`, gifts);
  });
  return {
    id: "ring", boosted: ids, projects: [...PROJECTS, ...ids.map((id, k) => ({ id, name: `Friend project ${k + 1}`, boosted: true }))],
    title: "Collusion: eight friends back each other",
    story: "Eight different people each own a project and each give 1 GNOT to the other seven. Every wallet is a real, separate person, so this is not a Sybil attack.",
    wallets: [...honestCrowd(), ...ring], fair: honestCrowd(),
  };
}

export function organicScenario() {
  return { id: "organic", boosted: [], projects: PROJECTS, title: "Organic crowd (control)", story: "24 independent people give 1 GNOT each. Nothing suspicious, so every policy should agree.", wallets: honestCrowd(), fair: honestCrowd() };
}

export const SCENARIOS = () => [organicScenario(), sybilScenario(), sybilScenario({ stealth: true }), whaleScenario(), ringScenario()];

/* ---------- policies ---------- */
const sameSetKey = (w) => [...w.gifts.keys()].sort((a, b) => a - b).join(",");
const mergeGifts = (ws, id, owner) => { const g = new Map(); for (const w of ws) for (const [p, v] of w.gifts) g.set(p, (g.get(p) ?? 0n) + v); return { id, owner, gifts: g }; };

/** Wallets with an identical set of projects, in groups of 3 or more, count as one (the audit's heuristic). */
const clusterDiscount = (wallets) => {
  const groups = new Map();
  for (const w of wallets) { const k = sameSetKey(w); (groups.get(k) ?? groups.set(k, []).get(k)).push(w); }
  const out = [];
  for (const [k, g] of groups) g.length >= 3 ? out.push(mergeGifts(g, "merged:" + k, g[0].owner)) : out.push(...g);
  return out;
};
const onePerPerson = (wallets) => { const seen = new Set(); return wallets.filter((w) => (seen.has(w.owner) ? false : (seen.add(w.owner), true))); };
const perfectIdentity = (wallets) => { const by = new Map(); for (const w of wallets) (by.get(w.owner) ?? by.set(w.owner, []).get(w.owner)).push(w); return [...by].map(([o, ws]) => mergeGifts(ws, o, o)); };

export const POLICIES = [
  { id: "open", name: "No limits", tag: "baseline", note: "Anyone, any amount, no per-project cap.", cap: 1000n * G, maxBps: 0n, apply: (w) => w },
  { id: "today", name: "Versura rules as set on a round", tag: "on-chain today", note: "Per-person cap 5 GNOT per project, one project gets at most 40% of the pool. Free registered names do not stop extra wallets.", cap: 5n * G, maxBps: 4000n, apply: (w) => w },
  { id: "cluster", name: "…plus count look-alike wallets as one", tag: "what-if (off-chain heuristic)", note: "Groups of 3+ wallets that backed exactly the same projects count as one person (the audit panel's heuristic). Not applied by the realm.", cap: 5n * G, maxBps: 4000n, apply: clusterDiscount },
  { id: "approved", name: "…plus organizer approves one wallet per person", tag: "what-if (trust assumption)", note: "Someone vets people and approves one wallet each. Only as good as the vetting. Not implemented.", cap: 5n * G, maxBps: 4000n, apply: onePerPerson },
  { id: "ideal", name: "Perfect identity (reference)", tag: "reference, not available", note: "Every person counted exactly once. No such oracle exists; this is the yardstick for how far each policy is from it.", cap: 5n * G, maxBps: 4000n, apply: perfectIdentity },
];

/** Run one wallet list under one policy. Returns match per project id, the refund, and totals. */
export function evaluate(projects, wallets, policy) {
  const ws = policy.apply(wallets), per = new Map(projects.map((p) => [p.id, []]));
  for (const w of ws) for (const [pid, amt] of w.gifts) if (per.has(pid)) per.get(pid).push(amt > policy.cap ? policy.cap : amt); // a gift above the cap would be rejected; clamp
  const ex = projects.map((p) => { const { s, d } = projectScore(per.get(p.id)); return excess(s, d); });
  const { matches, refund } = allocate(POOL, ex, policy.maxBps);
  const byId = new Map(projects.map((p, i) => [p.id, matches[i]]));
  return { byId, refund, backers: new Map(projects.map((p) => [p.id, per.get(p.id).length])) };
}

const sum = (ids, byId) => ids.reduce((a, id) => a + (byId.get(id) ?? 0n), 0n);

/** For each policy: what the boosted projects get, what the others get, and two yardsticks:
 *  - delta: the boosted projects' match minus what the fair version of the same behavior earns (same rules);
 *  - distortion: how much of the pool lands differently than it would with perfect identity under the same rules
 *    (so a heuristic that wrongly merges honest donors is penalised here). Verdicts: gain / distorts / fair. */
export function runScenario(scn) {
  const boosted = scn.boosted, others = scn.projects.map((p) => p.id).filter((id) => !boosted.includes(id));
  const thr = POOL / 100n; // 1% of the pool
  const abs = (x) => (x < 0n ? -x : x);
  const rows = POLICIES.map((pol) => {
    const attack = evaluate(scn.projects, scn.wallets, pol), fair = evaluate(scn.projects, scn.fair, pol);
    const ideal = evaluate(scn.projects, scn.wallets, { ...pol, apply: perfectIdentity });
    const b = sum(boosted, attack.byId), bf = sum(boosted, fair.byId), o = sum(others, attack.byId);
    const delta = b - bf;
    let moved = abs(attack.refund - ideal.refund);
    for (const [id, m] of attack.byId) moved += abs(m - ideal.byId.get(id));
    const distortion = moved / 2n;
    const verdict = boosted.length && delta > thr ? "gain" : distortion > thr ? "distorts" : "fair";
    return { policy: pol, boosted: b, boostedFair: bf, others: o, refund: attack.refund, delta, distortion, verdict, attack };
  });
  return { scenario: scn, rows };
}

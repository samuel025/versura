// Fairness Lab: deterministic, invented scenarios run through the realm's own matching math.
// Nothing here is read from the chain. Policies marked "what-if" are NOT implemented in the realm:
// they show what a different trust assumption would change, not a feature that exists.
import { weightedScore, excess, allocate } from "./qf.js";

const G = 1_000_000n;
export const gn = (x) => BigInt(Math.round(x * 1e6));
export const POOL = 100n * G;

export const PROJECTS = [
  { id: 1, name: "Community Library" }, { id: 2, name: "Open-source Tools" }, { id: 3, name: "Garden Co-op" },
  { id: 4, name: "Neighborhood Radio" }, { id: 5, name: "Repair Workshop" },
];
const HONEST_IDS = [1, 2, 3, 4, 5];
// `listed`: whether the organizer put this wallet on an allowlist (only the allowlist policies look at it).
const wallet = (id, owner, gifts, listed = true) => ({ id, owner, listed, gifts: new Map(Object.entries(gifts).map(([k, v]) => [Number(k), v])) });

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
    atk.push(wallet(`a${i}`, "attacker", gifts, false));
  }
  return {
    id: "sybil" + (stealth ? "-stealth" : ""), boosted: [6], projects: [...PROJECTS, { id: 6, name: "Hilltop Booster Fund", boosted: true }],
    title: stealth ? "Stealth Sybil: wallets that look different" : "Sybil: one person, many wallets",
    story: stealth
      ? `The same ${budget} GNOT split over ${n} wallets, but each wallet also gives a little to a different mix of honest projects so no two share an identical pattern.`
      : `One person splits ${budget} GNOT over ${n} wallets that all back the same project. The honest alternative is one wallet giving ${budget} GNOT.`,
    wallets: [...honestCrowd(), ...atk],
    fair: [...honestCrowd(), wallet("a1", "attacker", { 6: gn(budget) }, false)],
    listing: "On the allowlist: the 24 honest wallets. Not on it: the attacker's wallets (the organizer does not know them).",
  };
}

export function whaleScenario() {
  return {
    id: "whale", boosted: [1], projects: PROJECTS,
    title: "Whale plus community",
    story: "One donor gives 50 GNOT to a project that already has five small backers. The fair version is the same donor giving the per-person limit.",
    wallets: [...honestCrowd(), wallet("whale", "whale", { 1: gn(50) }, false)],
    fair: [...honestCrowd(), wallet("whale", "whale", { 1: gn(5) }, false)],
    listing: "On the allowlist: the 24 honest wallets. Not on it: the whale.",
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
    listing: "On the allowlist: everyone, because the friends are real participants the organizer knows. This is why an allowlist cannot stop collusion.",
  };
}

export function organicScenario() {
  return { id: "organic", boosted: [], projects: PROJECTS, title: "Organic crowd (control)", story: "24 independent people give 1 GNOT each. Nothing suspicious, so every policy should agree.", wallets: honestCrowd(), fair: honestCrowd(), listing: "On the allowlist: all 24." };
}

/** The cost of an allowlist: real people the organizer simply has not listed yet. */
export function newcomersScenario() {
  const crowd = honestCrowd().map((w, i) => ({ ...w, listed: i < 12 }));
  return { id: "newcomers", boosted: [], projects: PROJECTS, title: "Honest newcomers (the cost of an allowlist)", story: "24 independent people give 1 GNOT each, but the organizer only knows 12 of them. Nothing is wrong, so a good policy should leave this alone.", wallets: crowd, fair: crowd, listing: "On the allowlist: 12 of the 24. The other 12 are real people who simply are not listed." };
}

export const SCENARIOS = () => [organicScenario(), sybilScenario(), sybilScenario({ stealth: true }), whaleScenario(), ringScenario(), newcomersScenario()];

/* ---------- policies ---------- */
const sameSetKey = (w) => [...w.gifts.keys()].sort((a, b) => a - b).join(",");
const mergeGifts = (ws, id, owner) => { const g = new Map(); for (const w of ws) for (const [p, v] of w.gifts) g.set(p, (g.get(p) ?? 0n) + v); return { id, owner, listed: ws.every((w) => w.listed), gifts: g }; };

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
  { id: "allow25", name: "…plus allowlist: unlisted wallets keep 25% of their matching power", tag: "available in v3 rounds", note: "The organizer lists trusted wallets. Listed wallets count fully; others count at 25% (their weight is frozen at their first gift). Direct gifts are unaffected. A real round using the strict setting is linked on the home page.", cap: 5n * G, maxBps: 4000n, apply: (w) => w, weight: (w) => (w.listed ? 10000n : 2500n) },
  { id: "allow0", name: "…plus allowlist: unlisted wallets get no matching power", tag: "available in v3 rounds", note: "Only listed wallets can earn a match. Unlisted wallets can still give directly. Strongest against unknown wallets, hardest on honest newcomers. A real round using this setting is linked on the home page.", cap: 5n * G, maxBps: 4000n, apply: (w) => w, weight: (w) => (w.listed ? 10000n : 0n) },
  { id: "ideal", name: "Perfect identity (reference)", tag: "reference, not available", note: "Every person counted exactly once. No such oracle exists; this is the yardstick for how far each policy is from it.", cap: 5n * G, maxBps: 4000n, apply: perfectIdentity },
];

/** Run one wallet list under one policy. Returns match per project id, the refund, and totals. */
export function evaluate(projects, wallets, policy) {
  const ws = policy.apply(wallets), per = new Map(projects.map((p) => [p.id, []]));
  for (const w of ws) for (const [pid, amt] of w.gifts) if (per.has(pid)) per.get(pid).push({ total: amt > policy.cap ? policy.cap : amt, bps: policy.weight ? policy.weight(w) : 10000n }); // a gift above the cap would be rejected; clamp
  const ex = projects.map((p) => { const { s, d } = weightedScore(per.get(p.id)); return excess(s, d); });
  const { matches, refund } = allocate(POOL, ex, policy.maxBps);
  const byId = new Map(projects.map((p, i) => [p.id, matches[i]]));
  return { byId, refund, backers: new Map(projects.map((p) => [p.id, per.get(p.id).filter((e) => e.bps > 0n).length])) };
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
    const ideal = evaluate(scn.projects, scn.wallets, { ...pol, apply: perfectIdentity, weight: undefined }); // the yardstick ignores weights: every person counted once, fully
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

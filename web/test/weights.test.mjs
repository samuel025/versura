import test from "node:test";
import assert from "node:assert/strict";
import { verifyRound, replayRound } from "../js/verify.js";
import { weightedScore, excess, allocate, previewDonation, projectScore } from "../js/qf.js";
import { parseDonorRows } from "../js/audit.js";

const G = 1_000_000n, A = (n) => "g1" + String(n).padStart(38, "a").slice(-38).replace(/[^a-z0-9]/g, "b");
// An allowlist round built independently of the verifier: lists[i] = [[gift GNOT, weight bps], ...] for project i+1.
function build({ unlisted = 2500, pool = 20n * G, lists }) {
  const donors = new Map(), weights = new Map(), projects = [];
  lists.forEach((gifts, i) => {
    const d = new Map(), w = new Map();
    gifts.forEach(([g, bps], j) => { const a = A(i * 100 + j); d.set(a, BigInt(Math.round(g * 1e6))); w.set(a, BigInt(bps)); });
    donors.set(i + 1, d); weights.set(i + 1, w);
    const { s, d: wm } = weightedScore([...d].map(([a, total]) => ({ total, bps: w.get(a) })));
    projects.push({ id: i + 1, name: "P" + (i + 1), payout: A(9000 + i), donors: d.size, donations: [...d.values()].reduce((a, b) => a + b, 0n), score: s, s, d: wm, match: 0n });
  });
  const { matches, refund } = allocate(pool, projects.map((p) => excess(p.s, p.d)), 0n);
  projects.forEach((p, i) => { p.match = matches[i]; });
  const totalDonated = projects.reduce((a, p) => a + p.donations, 0n);
  return { donors, weights, round: { id: 1, status: "Distributed", pool, minDonation: G / 10n, perDonorCap: 5n * G, maxMatchBps: 0n, unlistedBps: unlisted, totalDonated, refund, paidProjects: projects.length, projects } };
}
const by = (r) => Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
const lists = [[[1, 10000], [1, 10000], [1, 10000]], [[1, 2500], [1, 2500], [1, 2500], [1, 2500]], [[2, 2500]]];

test("an honest allowlist round passes every check, including the two weight checks", () => {
  const { round, donors, weights } = build({ lists });
  const r = verifyRound(round, donors, new Map(), weights);
  assert.equal(r.ok, true, JSON.stringify(r.checks.filter((c) => c.status !== "pass"))); assert.equal(r.skipped, 0);
  assert.equal(by(r).weights, "pass"); assert.equal(by(r).wmoney, "pass"); assert.equal(r.checks.length, 13);
});
test("a round without an allowlist keeps exactly the original 11 checks", () => {
  const { round, donors, weights } = build({ unlisted: 10000, lists: lists.map((l) => l.map(([g]) => [g, 10000])) });
  const r = verifyRound(round, donors, new Map(), weights);
  assert.equal(r.checks.length, 11); assert.equal(r.ok, true); assert.ok(!("weights" in by(r)));
});
test("reading an allowlist round as if nobody were down-weighted is caught (scores and matches disagree)", () => {
  const { round, donors } = build({ lists });
  const r = verifyRound(round, donors); // no weights supplied: everyone full power
  assert.equal(r.ok, false); assert.equal(by(r).scores, "fail");
});
test("a weight the round does not allow is caught", () => {
  const { round, donors, weights } = build({ lists });
  weights.get(2).set(A(100), 7000n);
  assert.equal(by(verifyRound(round, donors, new Map(), weights)).weights, "fail");
});
test("a donor with different weights on different projects is caught", () => {
  const { round, donors, weights } = build({ lists });
  donors.get(1).set(A(100), 1_000_000n); weights.get(1).set(A(100), 10000n); round.projects[0].donors += 1; // same wallet as project 2's first donor
  assert.equal(by(verifyRound(round, donors, new Map(), weights)).weights, "fail");
});
test("a tampered weighted-money figure is caught", () => {
  const { round, donors, weights } = build({ lists }); round.projects[1].d += 1n;
  assert.equal(by(verifyRound(round, donors, new Map(), weights)).wmoney, "fail");
});
test("an incomplete donor list skips the weight checks instead of passing them", () => {
  const { round, donors, weights } = build({ lists });
  const r = verifyRound(round, donors, new Map([[2, false]]), weights);
  assert.equal(by(r).weights, "skip"); assert.equal(by(r).wmoney, "skip");
});
test("replay shows each donor's weight and reproduces the realm's matches", () => {
  const { round, donors, weights } = build({ lists }), rp = replayRound(round, donors, new Map(), weights);
  assert.ok(rp.rows.every((r) => r.agrees)); assert.equal(rp.refund, round.refund);
  const quarter = rp.rows[1].donors[0]; assert.equal(quarter.bps, 2500n); assert.equal(quarter.term, quarter.rawTerm / 4n);
});
test("the audit table parser reads weights, and treats the old two-column table as full power", () => {
  const a = A(1), b = A(2);
  const withW = parseDonorRows(`| Donor | Total | Weight |\n|---|---|---|\n| \`${a}\` | 1 GNOT | 2500 |\n| \`${b}\` | 2.5 GNOT | 10000 |\n`);
  assert.deepEqual(withW.rows, [[a, 1_000_000n], [b, 2_500_000n]]); assert.equal(withW.weights.get(a), 2500n); assert.equal(withW.weights.get(b), 10000n);
  const old = parseDonorRows(`| Donor | Total |\n|---|---|\n| \`${a}\` | 1 GNOT |\n`);
  assert.equal(old.rows.length, 1); assert.equal(old.weights.get(a), 10000n);
});
test("a gift preview at a weight equals actually adding that gift and recomputing", () => {
  const { round } = build({ lists }), P = round.projects.map((p) => ({ id: p.id, s: p.s, d: p.d }));
  for (const bps of [2500, 10000]) {
    const pv = previewDonation({ pool: round.pool, projects: P, projectId: 1, before: 0n, amount: G, bps });
    const next = P.map((p) => (p.id === 1 ? { ...p, s: p.s + weightedScore([{ total: G, bps }]).s, d: p.d + weightedScore([{ total: G, bps }]).d } : p));
    assert.equal(pv.matchAfter, allocate(round.pool, next.map((p) => excess(p.s, p.d)), 0n).matches[0], `bps ${bps}`);
  }
  const full = previewDonation({ pool: round.pool, projects: P, projectId: 1, amount: G, bps: 10000 }), quarter = previewDonation({ pool: round.pool, projects: P, projectId: 1, amount: G, bps: 2500 });
  assert.ok(quarter.added < full.added);
  // default weight is full power, unchanged behaviour
  assert.equal(previewDonation({ pool: round.pool, projects: P, projectId: 1, amount: G }).matchAfter, full.matchAfter);
  assert.deepEqual(projectScore([G, G]).s, weightedScore([{ total: G, bps: 10000 }, { total: G, bps: 10000 }]).s);
});

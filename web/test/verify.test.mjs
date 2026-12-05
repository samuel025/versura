import test from "node:test";
import assert from "node:assert/strict";
import { verifyRound, replayRound } from "../js/verify.js";
import { projectScore, excess, allocate } from "../js/qf.js";

const G = 1_000_000n, A = (n) => "g1" + String(n).padStart(38, "a").slice(-38).replace(/[^a-z0-9]/g, "b");
// Build a self-consistent round from donor totals, exactly as the realm would after Finalize + Distribute.
function build({ status = "Distributed", pool = 20n * G, maxBps = 0n, cap = 5n * G, min = G / 10n, lists }) {
  const donors = new Map(), projects = [];
  lists.forEach((gifts, i) => {
    const m = new Map(gifts.map((g, j) => [A(i * 100 + j), BigInt(Math.round(g * 1e6))]));
    donors.set(i + 1, m);
    const { s, d } = projectScore([...m.values()]);
    projects.push({ id: i + 1, name: "P" + (i + 1), payout: A(9000 + i), donors: m.size, donations: d, score: s, s, d, match: 0n });
  });
  const closed = status !== "Open";
  const { matches, refund } = allocate(pool, projects.map((p) => excess(p.s, p.d)), maxBps);
  projects.forEach((p, i) => { p.match = matches[i]; });
  const totalDonated = projects.reduce((a, p) => a + p.d, 0n);
  return { donors, round: { id: 1, status, pool, minDonation: min, perDonorCap: cap, maxMatchBps: maxBps, totalDonated, refund: closed ? refund : 0n, paidProjects: status === "Distributed" ? projects.length : 0, projects } };
}
const by = (r) => Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
const lists = [[1, 1, 1, 1], [1, 1, 1, 0.5], [2]];

test("an honest finished round passes every check", () => {
  const { round, donors } = build({ lists });
  const r = verifyRound(round, donors);
  assert.equal(r.ok, true); assert.equal(r.failed, 0); assert.equal(r.skipped, 0);
  assert.equal(by(r).books, "pass"); assert.equal(by(r).refund, "pass");
});
test("a tampered match is caught", () => {
  const { round, donors } = build({ lists }); round.projects[2].match += 1n;
  const r = verifyRound(round, donors); assert.equal(r.ok, false); assert.equal(by(r).match, "fail");
});
test("a tampered score or donation total is caught", () => {
  const a = build({ lists }); a.round.projects[0].s += 1n;
  assert.equal(by(verifyRound(a.round, a.donors)).scores, "fail");
  const b = build({ lists }); b.round.projects[0].donations += 1n;
  assert.equal(by(verifyRound(b.round, b.donors)).donations, "fail");
});
test("a wrong refund or broken books are caught", () => {
  const { round, donors } = build({ lists }); round.refund += 5n;
  const r = verifyRound(round, donors); assert.equal(by(r).refund, "fail"); assert.equal(by(r).books, "fail");
});
test("a donor over the cap, and a project funding itself, are caught", () => {
  const a = build({ lists: [[1, 1, 6], [1, 1]], cap: 5n * G });
  assert.equal(by(verifyRound(a.round, a.donors)).cap, "fail");
  const b = build({ lists }); b.donors.get(1).set(b.round.projects[0].payout, G);
  assert.equal(by(verifyRound(b.round, b.donors)).self, "fail");
});
test("a per-project cap violation is caught", () => {
  const { round, donors } = build({ lists, maxBps: 4000n }); assert.equal(verifyRound(round, donors).ok, true);
  round.projects[0].match = round.pool; assert.equal(by(verifyRound(round, donors)).projcap, "fail");
});
test("an incomplete donor list is skipped, never passed", () => {
  const { round, donors } = build({ lists }); round.projects[0].donors = 60;
  const r = verifyRound(round, donors, new Map([[1, false]]));
  assert.equal(by(r).lists, "skip"); assert.equal(by(r).donations, "skip"); assert.equal(by(r).scores, "skip"); assert.equal(by(r).self, "skip");
  assert.ok(r.skipped >= 4); assert.equal(by(r).match, "pass"); // still checks the split from the realm's own scores
});
test("an open round compares estimates and skips the books", () => {
  const { round, donors } = build({ status: "Open", lists });
  const r = verifyRound(round, donors); assert.equal(r.ok, true); assert.equal(by(r).books, "skip"); assert.equal(by(r).refund, undefined);
});
test("a distributed round with unpaid projects fails the state check", () => {
  const { round, donors } = build({ lists }); round.paidProjects = 1;
  assert.equal(by(verifyRound(round, donors)).state, "fail");
});

test("an incomplete donor list can never produce a passing cap, minimum or self-funding check", () => {
  const { round, donors } = build({ lists });
  round.projects[0].donors = 60; // the realm reports more donors than we could read
  const r = verifyRound(round, donors, new Map([[1, false]]));
  for (const id of ["cap", "min", "self"]) assert.equal(by(r)[id], "skip", id);
  assert.ok(!r.checks.some((c) => ["cap", "min", "self"].includes(c.id) && c.status === "pass"));
});
test("a violation among the donors we did read still fails even when the list is incomplete", () => {
  const { round, donors } = build({ lists: [[1, 1, 6], [1, 1]], cap: 5n * G });
  round.projects[0].donors = 60;
  const r = verifyRound(round, donors, new Map([[1, false]]));
  assert.equal(by(r).cap, "fail");
  const b = build({ lists }); b.round.projects[0].donors = 60; b.donors.get(1).set(b.round.projects[0].payout, G);
  assert.equal(by(verifyRound(b.round, b.donors, new Map([[1, false]]))).self, "fail");
});
test("fewer donors listed than the realm reports counts as incomplete even if the reader said complete", () => {
  const { round, donors } = build({ lists }); round.projects[1].donors += 3; // reader claims complete (default) but sees 3 fewer
  const r = verifyRound(round, donors);
  assert.equal(by(r).lists, "skip"); for (const id of ["cap", "min", "self", "donations", "scores"]) assert.equal(by(r)[id], "skip", id);
  assert.equal(r.ok, true); assert.ok(r.skipped >= 5);
});

test("replay reproduces every project's match and the refund, step by step", () => {
  const { round, donors } = build({ lists });
  const rp = replayRound(round, donors);
  assert.ok(rp.rows.every((r) => r.agrees && r.complete)); assert.equal(rp.refund, round.refund);
  for (const r of rp.rows) { assert.equal(r.s, r.donors.reduce((a, x) => a + x.term, 0n)); assert.equal(r.excess, r.sq > r.d ? r.sq - r.d : 0n); }
  assert.equal(rp.totalExcess, rp.rows.reduce((a, r) => a + r.excess, 0n));
  assert.equal(verifyRound(round, donors).replay.allocated, rp.allocated);
});
test("replay applies the per-project cap once and reports it", () => {
  const { round, donors } = build({ lists, maxBps: 4000n });
  const rp = replayRound(round, donors); assert.equal(rp.cap, (round.pool * 4000n) / 10000n);
  assert.ok(rp.rows.some((r) => r.capped)); assert.ok(rp.rows.every((r) => r.agrees)); assert.equal(rp.refund, round.refund);
});
test("replay with no excess returns the whole pool, and flags a tampered match as disagreeing", () => {
  const solo = build({ lists: [[5], [5]] }); const rp = replayRound(solo.round, solo.donors);
  assert.equal(rp.wholePoolReturned, true); assert.equal(rp.refund, solo.round.pool);
  const { round, donors } = build({ lists }); round.projects[0].match += 1n;
  assert.equal(replayRound(round, donors).rows[0].agrees, false);
});
test("replay marks a project with an unread donor list and falls back to the realm's reported S and D", () => {
  const { round, donors } = build({ lists }); round.projects[0].donors = 60;
  const rp = replayRound(round, donors, new Map([[1, false]]));
  assert.equal(rp.rows[0].complete, false); assert.equal(rp.rows[0].s, round.projects[0].s); assert.equal(rp.rows[1].complete, true);
});

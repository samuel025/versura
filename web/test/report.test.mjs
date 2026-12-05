import test from "node:test";
import assert from "node:assert/strict";
import { impactReport, reportText } from "../js/report.js";
import { projectScore, excess, allocate } from "../js/qf.js";

const G = 1_000_000n, A = (n) => "g1" + String(n).padStart(38, "a").slice(-38).replace(/[^a-z0-9]/g, "b");
// Self-consistent round + donors: lists[i] = gifts (GNOT) by project i; `shared` wallet numbers give across projects.
function make(lists, { pool = 20n * G, status = "Distributed" } = {}) {
  const donors = new Map(), projects = [];
  lists.forEach((gs, i) => {
    const m = new Map(gs.map(([w, amt]) => [A(w), BigInt(Math.round(amt * 1e6))]));
    donors.set(i + 1, m);
    const { s, d } = projectScore([...m.values()]);
    projects.push({ id: i + 1, name: "P" + (i + 1), donors: m.size, donations: d, s, d, score: s, match: 0n });
  });
  const { matches, refund } = allocate(pool, projects.map((p) => excess(p.s, p.d)));
  projects.forEach((p, i) => { p.match = matches[i]; });
  return { round: { status, pool, toppedUp: 0n, refund, projects }, donors };
}

test("counts wallets across projects once, and reports totals that add up", () => {
  const { round, donors } = make([[[1, 1], [2, 1], [3, 1]], [[1, 1], [4, 2]], [[5, 3]]]);
  const r = impactReport(round, donors);
  assert.equal(r.wallets, 5); assert.equal(r.projects, 3); assert.equal(r.projectsFunded, 3);
  assert.equal(r.given, 9n * G); assert.equal(r.matched, round.projects.reduce((a, p) => a + p.match, 0n));
  assert.equal(r.matched + r.refund, round.pool); assert.equal(r.singleBacker, 1);
  assert.equal(r.projectsMatched, round.projects.filter((p) => p.match > 0n).length);
});
test("concentration: the largest wallet and top three shares", () => {
  const { round, donors } = make([[[1, 6], [2, 1], [3, 1], [4, 1], [5, 1]], [[6, 0.5], [7, 0.5]]]);
  const r = impactReport(round, donors);
  assert.equal(r.topWalletBps, 5454);   // 6 of 11 GNOT
  assert.equal(r.top3WalletBps, 7272);  // 6 + 1 + 1 of 11 GNOT assert.equal(r.largestGift, 6n * G);
});
test("median gift uses wallet-project totals", () => {
  const { round, donors } = make([[[1, 1], [2, 3], [3, 5]]]);
  assert.equal(impactReport(round, donors).medianGift, 3n * G);
  const even = make([[[1, 1], [2, 3]]]); assert.equal(impactReport(even.round, even.donors).medianGift, 2n * G);
});
test("equal payouts give the lowest concentration; one dominant project gives a high one", () => {
  const even = make([[[1, 1], [2, 1]], [[3, 1], [4, 1]]]), skew = make([[[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], [[6, 1]]]);
  assert.ok(impactReport(even.round, even.donors).hhi < impactReport(skew.round, skew.donors).hhi);
  assert.equal(Math.round(impactReport(even.round, even.donors).hhi), 5000); // two equal halves
});
test("share of matching that goes to broadly supported projects", () => {
  const { round, donors } = make([[[1, 1], [2, 1], [3, 1], [4, 1]], [[5, 1], [6, 1]]]);
  const r = impactReport(round, donors);
  assert.equal(r.broadProjects, 1); assert.ok(r.broadMatchBps > 0 && r.broadMatchBps <= 10000);
});
test("an open round is flagged as an estimate and no-gift rounds don't divide by zero", () => {
  const open = make([[[1, 1], [2, 1]]], { status: "Open" });
  assert.equal(impactReport(open.round, open.donors).estimate, true);
  const empty = { status: "Open", pool: 5n * G, projects: [{ id: 1, name: "X", donors: 0, donations: 0n, s: 0n, d: 0n, match: 0n }] };
  const r = impactReport(empty, new Map()); assert.equal(r.wallets, 0); assert.equal(r.topWalletBps, 0); assert.equal(r.hhi, 0); assert.equal(r.leverageMilli, 0);
});
test("the text version states the caveat and never calls wallets people", () => {
  const { round, donors } = make([[[1, 1], [2, 1], [3, 1]]]);
  const t = reportText(impactReport(round, donors, true), "Test");
  assert.ok(t.includes("wallets are not people")); assert.ok(t.includes("approximate")); assert.ok(!/\bunique donors\b|\bdistinct people\b/i.test(t));
});

test("the text never rounds an amount up and has no stray spaces", () => {
  const { round, donors } = make([[[1, 1], [2, 1], [3, 1], [4, 1]], [[5, 0.5], [6, 1], [7, 1], [8, 1]], [[9, 2]]], { pool: 20n * G });
  const r = impactReport(round, donors), t = reportText(r, "T");
  assert.ok(r.refund > 0n && r.refund < 1000n, "this round has rounding dust");
  const exact = (u) => { const f = (u % G).toString().padStart(6, "0").replace(/0+$/, ""); return `${u / G}${f ? "." + f : ""} GNOT`; };
  assert.ok(t.includes(`Matching distributed: ${exact(r.matched)} from a pool of 20 GNOT`), t);
  assert.ok(t.includes(`(${exact(r.refund)} returned to the organizer)`), t);
  assert.ok(!t.includes("Matching distributed: 20 GNOT")); assert.ok(!t.includes("  "));
});

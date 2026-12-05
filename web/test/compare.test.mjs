import test from "node:test";
import assert from "node:assert/strict";
import { split, compareMechanisms, METHODS } from "../js/compare.js";

const G = 1_000_000n, g = (...xs) => xs.map((x) => BigInt(Math.round(x * 1e6)));
const sum = (a) => a.reduce((x, y) => x + y, 0n);

test("crowd vs whale: quadratic rewards the crowd, proportional and equal do not", () => {
  const lists = [g(1, 1, 1, 1, 1), g(5)], pool = 50n * G;
  const q = split("qf", pool, lists), p = split("prop", pool, lists), e = split("equal", pool, lists);
  assert.equal(q[0], pool); assert.equal(q[1], 0n);               // all to the crowd, none to the single donor
  assert.deepEqual(p, [25n * G, 25n * G]); assert.deepEqual(e, [25n * G, 25n * G]);
});
test("no method pays out more than the pool", () => {
  const lists = [g(1, 2, 3), g(0.5, 0.5), g(4), []], pool = 30n * G;
  for (const m of METHODS) assert.ok(sum(split(m.id, pool, lists)) <= pool, m.id);
});
test("equal split ignores projects with no gifts; proportional pays nothing when there are no gifts", () => {
  assert.deepEqual(split("equal", 10n * G, [g(1), [], g(2)]), [5n * G, 0n, 5n * G]);
  assert.deepEqual(split("prop", 10n * G, [[], []]), [0n, 0n]);
});
test("stress test: splitting a big gift across wallets pays off under quadratic funding only", () => {
  const out = compareMechanisms({ pool: 100n * G, projects: [{ id: 1, name: "Crowd", totals: g(1, 1, 1, 1, 1, 1) }, { id: 2, name: "Whale", totals: g(1, 1, 20) }] });
  const s = out.stress; assert.equal(s.projectName, "Whale"); assert.equal(s.amount, 20n * G);
  assert.equal(s.byMethod.prop.splitGain, 0n); assert.equal(s.byMethod.equal.splitGain, 0n);
  assert.ok(s.byMethod.qf.splitGain > 10n * G);
});
test("stress test: leave-out shows how much of a project's match rests on its largest gift", () => {
  const out = compareMechanisms({ pool: 100n * G, projects: [{ id: 1, name: "A", totals: g(1, 1, 1) }, { id: 2, name: "B", totals: g(1, 20) }] });
  assert.equal(out.stress.byMethod.prop.leaveOut, 62_500_000n); // 87.5 with the gift, 25 without
  assert.ok(out.stress.byMethod.qf.leaveOut > 50n * G);        // alone, B has one backer and earns nothing
  assert.equal(out.stress.projectName, "B");
});
test("winners and rows are consistent with split()", () => {
  const projects = [{ id: 1, name: "A", totals: g(1, 1, 1, 1) }, { id: 2, name: "B", totals: g(8) }], pool = 40n * G;
  const out = compareMechanisms({ pool, projects });
  const q = split("qf", pool, projects.map((p) => p.totals));
  assert.deepEqual(out.rows.map((r) => r.qf), q); assert.equal(out.winner.qf, "A"); assert.equal(out.winner.prop, "B");
});
test("no stress test when the biggest gift is too small to split", () => {
  assert.equal(compareMechanisms({ pool: G, projects: [{ id: 1, name: "A", totals: [3n] }] }).stress, null);
});

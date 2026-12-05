import test from "node:test";
import assert from "node:assert/strict";
import { parseDonorRows, findClusters, clusterImpact } from "../js/audit.js";
const G = 1_000_000n, a = (n) => "g1" + String(n).padStart(38, "a");

test("parses the donor audit table and detects partial lists", () => {
  const md = `| Donor | Total |\n|---|---|\n| \`${a(1)}\` | 1 GNOT |\n| \`${a(2)}\` | 0.5 GNOT |\n\n…and 12 more donors.\n`;
  const { rows, partial } = parseDonorRows(md);
  assert.deepEqual(rows, [[a(1), G], [a(2), G / 2n]]); assert.equal(partial, true);
});
test("groups wallets that gave to exactly the same projects", () => {
  const by = new Map([[1, new Map([[a(1), G], [a(2), G], [a(3), G], [a(4), G]])], [2, new Map([[a(4), G], [a(5), G]])]]);
  const c = findClusters(by, 3);
  assert.equal(c.length, 1); assert.deepEqual(c[0].projects, [1]); assert.deepEqual(c[0].wallets.sort(), [a(1), a(2), a(3)]);
});
test("counting a cluster as one person lowers its project's match, and the pool is still fully allocated", () => {
  const by = new Map([[1, new Map([[a(1), G], [a(2), G], [a(3), G]])], [2, new Map([[a(7), G], [a(8), G]])]]);
  const [c] = findClusters(by, 3), imp = clusterImpact({ pool: 50n * G }, by, c);
  const p1 = imp.find((r) => r.projectId === 1), p2 = imp.find((r) => r.projectId === 2);
  assert.ok(p1.after < p1.before); assert.ok(p2.after > p2.before);
  assert.ok(p1.after + p2.after <= 50n * G && p1.after + p2.after > 49n * G);
});
test("no cluster, no impact rows from a merge of nothing", () => {
  assert.deepEqual(findClusters(new Map([[1, new Map([[a(1), G]])]]), 3), []);
});

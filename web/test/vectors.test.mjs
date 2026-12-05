import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { projectScore, excess, allocate } from "../js/qf.js";

const root = new URL("../../", import.meta.url).pathname;
const { vectors } = JSON.parse(readFileSync(root + "examples/qf-starter/vectors.json", "utf8"));

test("the starter kit has the advertised vectors", () => { assert.equal(vectors.length, 9); assert.ok(vectors.some((v) => v.name === "onyx-round-2")); });
for (const v of vectors) {
  test(`vector ${v.name}: recomputes from the inputs and conserves the pool`, () => {
    const lists = v.totals.map((l) => l.map(BigInt));
    const ex = lists.map((l) => { const { s, d } = projectScore(l); return excess(s, d); });
    const { matches, refund } = allocate(BigInt(v.pool), ex, BigInt(v.maxBps));
    assert.deepEqual(matches.map(String), v.matches); assert.equal(String(refund), v.refund);
    assert.equal(matches.reduce((a, b) => a + b, 0n) + refund, BigInt(v.pool));
  });
}
test("the real Onyx round 2 vector equals what the realm paid on-chain", () => {
  const v = vectors.find((x) => x.name === "onyx-round-2");
  assert.deepEqual(v.matches, ["10790086", "9209913", "0"]); assert.equal(v.refund, "1"); // read from chain after Distribute
});
test("the generated files on disk are up to date", () => {
  const r = spawnSync("node", [root + "scripts/gen-vectors.mjs", "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr + r.stdout);
});

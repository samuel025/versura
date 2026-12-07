import test from "node:test";
import assert from "node:assert/strict";
import { readAllDonors } from "../js/audit.js";

const addr = (i) => "g1" + String(i).padStart(38, "a");
const pages = (n) => async (offset, limit) => Array.from({ length: Math.max(0, Math.min(limit, n - offset)) }, (_, k) => `${addr(offset + k)},1000000,2500\n`).join("");

test("reads every donor of a list longer than one page", async () => {
  const r = await readAllDonors(pages(250), 250);
  assert.equal(r.rows.length, 250);
  assert.equal(r.weights.get(addr(249)), 2500n);
  assert.equal(r.partial, false);
});
test("a short read is marked partial", async () => {
  assert.equal((await readAllDonors(pages(40), 50)).partial, true);
});

import test from "node:test";
import assert from "node:assert/strict";
import { verifyRound } from "../js/verify.js";
import { weightedScore, excess, allocate } from "../js/qf.js";

// One project, two donors, the second cut to 0 in the review window.
function build(cuts) {
  const donors = new Map([[1, new Map([["g1a", 1_000_000n], ["g1b", 1_000_000n]])]]);
  const weights = new Map([[1, new Map([["g1a", 10000n], ["g1b", 0n]])]]);
  const { s, d } = weightedScore([{ total: 1_000_000n, bps: 10000n }, { total: 1_000_000n, bps: 0n }]);
  const { matches, refund } = allocate(5_000_000n, [excess(s, d)], 0n);
  const project = { id: 1, name: "A", payout: "g1p", donors: 2, donations: 2_000_000n, s, d, match: matches[0] };
  const round = { status: "Finalized", unlistedBps: 10000, pool: 5_000_000n, maxMatchBps: 0n, minDonation: 1n,
    perDonorCap: 10_000_000n, totalDonated: 2_000_000n, refund, projects: [project], cuts };
  return verifyRound(round, donors, new Map([[1, true]]), weights);
}
const weightCheck = (r) => r.checks.find((c) => c.id === "weights");

test("a recorded cut verifies", () => {
  const r = build([{ donor: "g1b", from: 10000, to: 0 }]);
  assert.equal(weightCheck(r).status, "pass");
  assert.equal(r.failed, 0);
});
test("a reduced weight with no recorded cut is not accepted", () => {
  const r = build([{ donor: "g1a", from: 10000, to: 5000 }]);
  assert.equal(weightCheck(r).status, "fail");
});

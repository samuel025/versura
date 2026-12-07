import test from "node:test";
import assert from "node:assert/strict";
import { outcomeSummary } from "../js/summary.js";

const P = (id, name, donations, match, approved = true) => ({ id, name, donations: BigInt(donations), match: BigInt(match), approved });
const base = { status: "Distributed", pool: 5000000n, totalDonated: 2750000n, refund: 0n, participantsOnly: true, unlistedBps: 0 };

test("open rounds have no summary", () => assert.equal(outcomeSummary({ ...base, status: "Open", projects: [] }), null));
test("the real round 4 numbers", () => {
  const s = outcomeSummary({ ...base, projects: [P(1, "Fernwick", 1000000, 2500000), P(2, "Oakspire", 1000000, 2500000), P(3, "Pebblemarsh", 750000, 0), P(4, "Marrow", 0, 0, false)] });
  assert.match(s.headline, /^7\.75 GNOT was paid out: 2\.75 GNOT given by backers plus 5 GNOT of matching from the 5 GNOT pool\.$/);
  assert.match(s.lines[0], /Fernwick and Oakspire earned matching \(2\.5 GNOT each\)/);
  assert.ok(s.lines.some((l) => /Pebblemarsh received gifts but no matching: its backers were not approved participants/.test(l)));
  assert.ok(s.lines.some((l) => /1 project was never approved \(Marrow\)/.test(l)));
  assert.ok(!s.lines.some((l) => /goes back/.test(l)));
});
test("nobody earns matching: says the pool returns", () => {
  const s = outcomeSummary({ ...base, refund: 5000000n, participantsOnly: false, unlistedBps: 10000, projects: [P(1, "A", 1000000, 0)] });
  assert.match(s.lines[0], /No project earned matching/);
  assert.ok(s.lines.some((l) => /5 GNOT of the pool was not matched/.test(l)));
});
test("different matches name the top project, finalized wording", () => {
  const s = outcomeSummary({ ...base, status: "Finalized", participantsOnly: false, unlistedBps: 10000, projects: [P(1, "A", 1, 3000000), P(2, "B", 1, 1000000)] });
  assert.match(s.headline, /is locked in for payout/);
  assert.match(s.lines[0], /the most, 3 GNOT, went to A/);
});

test("a rejected project is called rejected, and review cuts are mentioned", () => {
  const p = (id, over) => ({ id, name: `P${id}`, approved: true, rejected: false, donations: 1000000n, match: 0n, ...over });
  const out = outcomeSummary({ ...base, status: "Distributed", cuts: [{}, {}, {}], projects: [p(1, { match: 5000000n }), p(2), p(3, { rejected: true, approved: false, donations: 0n })] });
  const text = out.lines.join(" ");
  assert.match(text, /P3 was rejected by the curators/);
  assert.match(text, /lowered the weight of 3 wallets/);
  assert.doesNotMatch(text, /never approved/);
});

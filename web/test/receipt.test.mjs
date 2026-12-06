import test from "node:test";
import assert from "node:assert/strict";
import { receiptText } from "../js/receipt.js";

const G = 1_000_000n;
const p = (o) => ({ id: 1, name: "Lamp", donors: 3, match: 2_500_000n, est: 1_000_000n, approved: true, ...o });
const round = { id: 7, name: "Hack round", status: "Distributed", demo: false };
const links = { round: "https://x/r/a:round/7", results: "https://x/r/a:round/7/results", verify: "https://v/#/verify/7" };

test("a finished round shows the final match and every check link", () => {
  const t = receiptText({ round, rows: [{ p: p({}), given: G }], donor: "g1abc", name: "nym-fox", links });
  assert.match(t, /Round:   #7 Hack round/);
  assert.match(t, /nym-fox · g1abc/);
  assert.match(t, /You gave:\s+1 GNOT/);
  assert.match(t, /Final match:\s+2.5 GNOT \(for the whole project, not a share for one donor\)/);
  assert.match(t, /Total you gave: 1 GNOT across 1 project\b/);
  assert.match(t, /Results on-chain:/);
  assert.match(t, /does not prove every backer is a unique person/);
});

test("an open round says estimates and omits the results link", () => {
  const t = receiptText({ round: { ...round, status: "Open" }, rows: [{ p: p({}), given: 2n * G }], donor: "g1abc", links });
  assert.match(t, /still open, so matches below are estimates/);
  assert.match(t, /Estimated match: 1 GNOT/);
  assert.doesNotMatch(t, /Results on-chain/);
});

test("demo rounds and reduced weights are stated, never hidden", () => {
  const t = receiptText({ round: { ...round, demo: true }, rows: [], donor: "g1abc", bps: 2500, links });
  assert.match(t, /demo round, author-controlled wallets, not organic usage/);
  assert.match(t, /25% .*gifts reach projects in full/);
  assert.match(t, /No gifts from this wallet/);
});

test("pending projects are marked and totals add up", () => {
  const t = receiptText({ round, rows: [{ p: p({ approved: false }), given: G }, { p: p({ id: 2, name: "Choir" }), given: 3n * G }], donor: "g1abc", links });
  assert.match(t, /\[pending approval\]/);
  assert.match(t, /Total you gave: 4 GNOT across 2 projects/);
});

test("no round or donor yields an empty receipt", () => {
  assert.equal(receiptText({ round: null, rows: [], donor: "g1" }), "");
  assert.equal(receiptText({ round, rows: [], donor: "" }), "");
});

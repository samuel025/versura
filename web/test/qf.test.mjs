import test from "node:test";
import assert from "node:assert/strict";
import {
  isqrt, sqrtScaled, scoreDelta, excess, allocate, projectScore,
  checkDonation, previewDonation, proportional, fmtGnot, parseGnot, UGNOT,
} from "../js/qf.js";

const G = UGNOT;
const repeat = (v, n) => Array.from({ length: n }, () => v);
const exOf = (donors) => { const { s, d } = projectScore(donors); return excess(s, d); };

test("isqrt: edge cases around perfect squares and 10^24 scale", () => {
  const cases = [
    ["0", "0"], ["1", "1"], ["2", "1"], ["3", "1"], ["4", "2"], ["15", "3"], ["16", "4"], ["17", "4"],
    ["1000000000000", "1000000"], ["999999999999", "999999"], ["1000000000001", "1000000"],
    ["1000000000000000000000000", "1000000000000"], ["999999999999999999999999", "999999999999"],
    ["1000000000000000000000001", "1000000000000"],
    ["340282366920938463463374607431768211456", "18446744073709551616"],
    ["340282366920938463463374607431768211455", "18446744073709551615"],
  ];
  for (const [n, want] of cases) assert.equal(isqrt(BigInt(n)).toString(), want, n);
  for (let k = 1n; k < 3000n; k += 7n) {
    assert.equal(isqrt(k * k), k);
    assert.equal(isqrt(k * k - 1n), k - 1n);
    assert.equal(isqrt(k * k + 1n), k);
  }
});

test("vector 1: pool 100; A=10x1, B=1x10 -> A 100, B 0 (payouts 110 and 10)", () => {
  const eA = exOf(repeat(1n * G, 10)), eB = exOf([10n * G]);
  assert.equal(eA, 90n * G);
  assert.equal(eB, 0n);
  const { matches, refund } = allocate(100n * G, [eA, eB]);
  assert.deepEqual(matches, [100n * G, 0n]);
  assert.equal(refund, 0n);
});

test("vector 2: pool 84; A=4x1, C=9x1 -> 12 and 72, no dust", () => {
  const eA = exOf(repeat(G, 4)), eC = exOf(repeat(G, 9));
  assert.equal(eA, 12n * G);
  assert.equal(eC, 72n * G);
  const { matches, refund } = allocate(84n * G, [eA, eC]);
  assert.deepEqual(matches, [12n * G, 72n * G]);
  assert.equal(refund, 0n);
});

test("vector 3: cap 50% -> A 12, C 42, refund 30", () => {
  const { matches, refund } = allocate(84n * G, [12n * G, 72n * G], 5000n);
  assert.deepEqual(matches, [12n * G, 42n * G]);
  assert.equal(refund, 30n * G);
});

test("vector 4: two 1 GNOT gifts equal one 2 GNOT gift", () => {
  assert.equal(isqrt(2_000_000_000_000_000_000n), 1414213562n);
  assert.equal(scoreDelta(0n, G) + scoreDelta(G, 2n * G), sqrtScaled(2n * G));
  assert.equal(sqrtScaled(2n * G), 1414213562n);
});

test("vector 5: no donations -> all zero, whole pool refunded", () => {
  const { matches, refund } = allocate(50n * G, [0n, 0n, 0n]);
  assert.deepEqual(matches, [0n, 0n, 0n]);
  assert.equal(refund, 50n * G);
  assert.equal(allocate(50n * G, []).refund, 50n * G);
});

test("vector 6: over the per-donor cap is rejected with the realm's rule", () => {
  const cap = 5n * G, min = G / 10n;
  assert.match(checkDonation({ amount: 2n * G, before: 4n * G, min, cap }), /limit/);
  assert.equal(checkDonation({ amount: 1n * G, before: 4n * G, min, cap }), "");
  assert.match(checkDonation({ amount: 99_999n, min, cap }), /minimum/);
  assert.match(checkDonation({ amount: G, min, cap, open: false }), /closed/);
});

test("properties: matches never exceed the pool; matches + refund = pool", () => {
  const pools = [1n, 7n, 999n, 100n * G, 84n * G + 13n];
  const sets = [[12n * G, 72n * G], [1n, 1n, 1n], [5n, 0n, 9n, 3n], [333333n, 666667n, 1n], [90n * G, 0n, 17n]];
  for (const p of pools) for (const e of sets) for (const bps of [0n, 1n, 3333n, 5000n, 10000n]) {
    const { matches, refund } = allocate(p, e, bps);
    const sum = matches.reduce((a, b) => a + b, 0n);
    assert.ok(sum <= p);
    assert.equal(sum + refund, p);
  }
});

test("single donors never earn a match; a new distinct donor never lowers weight", () => {
  for (const a of [1n, 2n, 3n, 7n, 999999n, G, 3n * G, 7n * G, 123456789n, 1000n * G]) assert.equal(exOf([a]), 0n);
  const donors = []; let prev = 0n;
  for (let i = 0; i < 40; i++) {
    donors.push(BigInt(1 + ((i * 37) % 11)) * G);
    const e = exOf(donors);
    assert.ok(e >= prev); prev = e;
  }
});

test("known weakness: splitting one gift across names raises the weight", () => {
  assert.ok(exOf(repeat(2n * G, 5)) > exOf([10n * G]));
});

test("preview: a gift's added matching and rank shift are consistent with allocate", () => {
  const pa = projectScore(repeat(G, 4)), pc = projectScore(repeat(G, 9)), pd = projectScore(repeat(G, 2));
  const projects = [{ id: 1, ...pa }, { id: 2, ...pc }, { id: 3, ...pd }];
  const pv = previewDonation({ pool: 100n * G, projects, projectId: 3, amount: G });
  assert.ok(pv.added > 0n);
  assert.equal(pv.matchAfter - pv.matchBefore, pv.added);
  assert.ok(pv.rankAfter <= pv.rankBefore);
  // nothing changes if the gift is zero
  const z = previewDonation({ pool: 100n * G, projects, projectId: 1, amount: 0n });
  assert.equal(z.added, 0n);
});

test("proportional split is by money only (the rich-donor baseline)", () => {
  assert.deepEqual(proportional(100n * G, [10n * G, 10n * G]), [50n * G, 50n * G]);
  assert.deepEqual(proportional(100n * G, [0n, 0n]), [0n, 0n]);
});

test("formatting", () => {
  assert.equal(fmtGnot(12_500_000n), "12.5 GNOT");
  assert.equal(fmtGnot(1_000_000n, { unit: false }), "1");
  assert.equal(fmtGnot(1234567890n), "1,234.567 GNOT");
  assert.equal(parseGnot("1.25"), 1_250_000n);
  assert.equal(parseGnot("abc"), null);
  assert.equal(parseGnot("1.1234567"), null);
});


import { weightedScore, projectScore as _ps } from "../js/qf.js";
test("weightedScore with every weight at 1.0x equals projectScore exactly", () => {
  const totals = [1_000_000n, 2_345_678n, 5_000_000n, 100_000n, 7n];
  assert.deepEqual(weightedScore(totals.map((total) => ({ total, bps: 10000 }))), _ps(totals));
});
test("weightedScore: zero weight adds nothing to S or D; half weight scales S by 1/2 and D by 1/4", () => {
  assert.deepEqual(weightedScore([{ total: 4_000_000n, bps: 0 }]), { s: 0n, d: 0n });
  const full = weightedScore([{ total: 4_000_000n, bps: 10000 }]), half = weightedScore([{ total: 4_000_000n, bps: 5000 }]);
  assert.equal(half.s, full.s / 2n); assert.equal(half.d, full.d / 4n);
});
test("weightedScore: a lone backer at any weight earns no excess, and two half-weight backers are not treated as zero", () => {
  for (const bps of [1, 2500, 5000, 9999, 10000]) { const { s, d } = weightedScore([{ total: 3_000_000n, bps }]); assert.equal(excess(s, d), 0n, `bps ${bps}`); }
  const two = weightedScore([{ total: 1_000_000n, bps: 5000 }, { total: 1_000_000n, bps: 5000 }]);
  assert.ok(excess(two.s, two.d) > 0n);
});
test("weightedScore rejects weights outside 0..10000", () => {
  assert.throws(() => weightedScore([{ total: 1n, bps: 10001 }]), RangeError); assert.throws(() => weightedScore([{ total: 1n, bps: -1 }]), RangeError);
});

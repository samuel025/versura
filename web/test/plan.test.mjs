import test from "node:test";
import assert from "node:assert/strict";
import { planRound, spreadDonors } from "../js/plan.js";

const G = 1_000_000n;
const base = { pool: 20n * G, min: 100_000n, cap: 5n * G, maxBps: 0, unlistedBps: 10000, projects: 4, donors: 40, gift: G, skew: 0, listedPct: 100, attacker: null };

test("donors are spread without losing anyone", () => {
  for (const [d, n, s] of [[40, 4, 0], [41, 4, 1], [3, 5, 1], [0, 3, 0], [999, 7, 1]]) {
    const out = spreadDonors(d, n, s); assert.equal(out.reduce((a, b) => a + b, 0), d); assert.equal(out.length, n);
  }
  assert.deepEqual(spreadDonors(40, 4, 0), [10, 10, 10, 10]);
});

test("an even honest crowd splits the pool evenly and returns at most dust", () => {
  const r = planRound(base);
  assert.ok(!r.error);
  assert.equal(r.rows.length, 4);
  const m = r.rows.map((x) => x.base); assert.ok(m.every((x) => x === m[0]));
  assert.ok(r.refundBase < 10n);
  assert.equal(r.attackerGets, 0n);
});

test("an attacker with no limits captures a large share, and an allowlist at 0% removes it", () => {
  const atk = { budget: 20n * G, wallets: 10, listed: false };
  const open = planRound({ ...base, attacker: atk });
  assert.ok(open.attackerGets > open.rows[0].attack * 3n / 2n, "the attacker's project beats every honest project by a wide margin");
  assert.ok(open.honestLoss > 0n);
  const strict = planRound({ ...base, unlistedBps: 0, listedPct: 100, attacker: atk });
  assert.equal(strict.attackerGets, 0n);
});

test("a per-project cap bounds the attacker, a quarter-weight allowlist bounds it further", () => {
  const atk = { budget: 20n * G, wallets: 10, listed: false };
  const open = planRound({ ...base, attacker: atk });
  const capped = planRound({ ...base, maxBps: 1500, attacker: atk });
  assert.ok(capped.attackerGets <= (base.pool * 1500n) / 10000n);
  assert.ok(capped.attackerGets < open.attackerGets);
  const quarter = planRound({ ...base, unlistedBps: 2500, listedPct: 100, attacker: atk });
  assert.ok(quarter.attackerGets < open.attackerGets);
});

test("the allowlist costs honest unlisted donors: the shifted pool grows as fewer honest donors are listed", () => {
  const a = planRound({ ...base, unlistedBps: 0, listedPct: 100 });
  const b = planRound({ ...base, unlistedBps: 0, listedPct: 50, skew: 1 });
  assert.equal(a.shiftedByRules, 0n);
  assert.ok(b.shiftedByRules > 0n);
});

test("a listed attacker is not stopped by the allowlist (it moves trust, it does not remove it)", () => {
  const r = planRound({ ...base, unlistedBps: 0, attacker: { budget: 20n * G, wallets: 10, listed: true } });
  assert.ok(r.attackerGets > r.rows[0].attack);
});

test("the attacker's gifts are limited by the per-person cap", () => {
  const r = planRound({ ...base, cap: 1n * G, attacker: { budget: 50n * G, wallets: 2, listed: false } });
  assert.equal(r.spent, 2n * G);
});

test("unusable input is explained, not computed", () => {
  assert.match(planRound({ ...base, projects: 0 }).error, /1 and 30/);
  assert.match(planRound({ ...base, gift: 10n }).error, /below the smallest gift/);
  assert.match(planRound({ ...base, attacker: { budget: 1n * G, wallets: 50, listed: false } }).error, /below the smallest gift/);
  assert.match(planRound({ ...base, pool: 0n }).error, /pool/);
});

test("projects with fewer than two backers are flagged as unable to earn a match", () => {
  const r = planRound({ ...base, donors: 3, projects: 4 });
  assert.ok(r.noMatch >= 1);
});

test("unmatchable counts projects without two backers whose gifts count", () => {
  const r = planRound({ ...base, projects: 5, donors: 40, unlistedBps: 0, listedPct: 0 });
  assert.equal(r.unmatchable, 5);
  assert.equal(planRound({ ...base, unlistedBps: 0, listedPct: 100 }).unmatchable, 0);
});

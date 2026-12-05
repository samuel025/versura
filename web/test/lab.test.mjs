import test from "node:test";
import assert from "node:assert/strict";
import { SCENARIOS, sybilScenario, whaleScenario, ringScenario, organicScenario, newcomersScenario, runScenario, POOL, POLICIES, gn } from "../js/lab.js";

const G = 1_000_000n, row = (res, id) => res.rows.find((r) => r.policy.id === id);

test("every policy accounts for the whole pool in every scenario", () => {
  for (const scn of SCENARIOS()) for (const r of runScenario(scn).rows) assert.equal(r.boosted + r.others + r.refund, POOL, `${scn.id}/${r.policy.id}`);
});
test("organic control: rules that treat people alone leave it alone; the look-alike heuristic wrongly merges honest single-project backers", () => {
  const res = runScenario(organicScenario());
  for (const id of ["open", "today", "approved", "ideal"]) assert.equal(row(res, id).verdict, "fair", id);
  assert.equal(row(res, "cluster").verdict, "distorts"); // a real false-positive risk of the heuristic
  assert.ok(row(res, "cluster").distortion > 50n * G);
});
test("Sybil: without limits the splitter gains a lot; perfect identity and one-wallet-per-person remove it", () => {
  const res = runScenario(sybilScenario());
  assert.equal(row(res, "open").verdict, "gain"); assert.ok(row(res, "open").delta > 20n * G);
  assert.equal(row(res, "ideal").verdict, "fair"); assert.equal(row(res, "approved").verdict, "fair");
});
test("Sybil: Versura's on-chain caps alone do NOT stop it (the honest limit), they only bound it", () => {
  const r = row(runScenario(sybilScenario()), "today");
  assert.equal(r.verdict, "gain"); assert.equal(r.boosted, 40n * G); // held at the 40% per-project cap, not zero
});
test("look-alike discount removes the plain Sybil's gain only by also merging honest look-alikes; the stealth Sybil still gains", () => {
  const plain = row(runScenario(sybilScenario()), "cluster"); assert.equal(plain.verdict, "distorts"); assert.equal(plain.boosted, 0n);
  const stealth = runScenario(sybilScenario({ stealth: true }));
  assert.equal(row(stealth, "cluster").verdict, "gain");
  assert.notEqual(row(stealth, "approved").verdict, "gain");
});
test("whale: the per-person cap removes the advantage, no limits does not", () => {
  const res = runScenario(whaleScenario());
  assert.equal(row(res, "open").verdict, "gain"); assert.equal(row(res, "today").verdict, "fair");
});
test("collusion ring made of real, separate people is not stopped by any policy", () => {
  const res = runScenario(ringScenario());
  for (const id of ["open", "today", "cluster", "approved", "ideal"]) assert.equal(row(res, id).verdict, "gain", id);
});
test("a single wallet gives no match to its own project, so the honest Sybil baseline earns nothing", () => {
  assert.equal(row(runScenario(sybilScenario()), "open").boostedFair, 0n);
});
test("more wallets for the same money means more matching, monotonically", () => {
  const g = [1, 2, 5, 10, 20].map((n) => row(runScenario(sybilScenario({ n })), "open").boosted);
  for (let i = 1; i < g.length; i++) assert.ok(g[i] >= g[i - 1]);
  assert.equal(g[0], 0n);
});
test("results are deterministic", () => {
  const sig = () => JSON.stringify(runScenario(sybilScenario({ stealth: true })).rows.map((r) => [r.boosted, r.others, r.refund, r.distortion]), (_, v) => typeof v === "bigint" ? v.toString() : v);
  assert.equal(sig(), sig()); assert.ok(POLICIES.length === 7 && gn(1.5) === 1_500_000n);
});

test("allowlist (no power for unlisted wallets) removes the plain and the stealth Sybil's gain", () => {
  assert.equal(row(runScenario(sybilScenario()), "allow0").boosted, 0n);
  assert.equal(row(runScenario(sybilScenario({ stealth: true })), "allow0").boosted, 0n);
});
test("allowlist at 25% only bounds the Sybil: it still gains, but far less than with no limits", () => {
  for (const stealth of [false, true]) {
    const res = runScenario(sybilScenario({ stealth })), a = row(res, "allow25");
    assert.equal(a.verdict, "gain"); assert.ok(a.boosted > 0n && a.boosted * 3n < row(res, "open").boosted, `stealth=${stealth}`);
  }
});
test("an allowlist cannot stop collusion between listed, real people", () => {
  const res = runScenario(ringScenario());
  for (const id of ["allow25", "allow0"]) { assert.equal(row(res, id).verdict, "gain", id); assert.equal(row(res, id).boosted, row(res, "today").boosted, id); }
});
test("the cost of an allowlist: honest wallets that are simply not listed lose matching power, and the Lab says so", () => {
  const res = runScenario(newcomersScenario());
  for (const id of ["allow25", "allow0"]) assert.equal(row(res, id).verdict, "distorts", id);
  assert.ok(row(res, "allow0").distortion > row(res, "allow25").distortion);        // harsher setting, bigger cost
  assert.ok(row(res, "allow0").distortion > 20n * G);
  for (const id of ["open", "today", "approved", "ideal"]) assert.equal(row(res, id).verdict, "fair", id);
});
test("with everyone listed (organic control) an allowlist changes nothing", () => {
  const res = runScenario(organicScenario());
  for (const id of ["allow25", "allow0"]) { assert.equal(row(res, id).verdict, "fair", id); assert.equal(row(res, id).boosted + row(res, id).others + row(res, id).refund, POOL); }
});

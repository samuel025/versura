// node --test analyzer/analyze.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFacts, analyzeRound } from "./analyze.mjs";
import { fetchTransactions } from "./indexer.mjs";

const rules = JSON.parse(readFileSync(new URL("./rules.json", import.meta.url), "utf8"));
const REALM = "gno.land/r/x/versura/v4";
const FAUCET = Object.keys(rules.excludedFunders)[0];

const transfer = (block, from, to) => ({
  block_height: block, index: 0,
  messages: [{ value: { __typename: "BankMsgSend", from_address: from, to_address: to, amount: "1ugnot" } }],
  response: { events: [{ __typename: "TransferEvent", from, to, coins: "1ugnot" }] },
});
const call = (block, caller, pkg_path = REALM, func = "Donate", args = ["1", "1"], send = "1000000ugnot") => ({
  block_height: block, index: 0,
  messages: [{ value: { __typename: "MsgCall", caller, pkg_path, func, args, send } }],
  response: { events: [] },
});
const run = (txs) => analyzeRound(buildFacts(txs, REALM), 1, rules);
const codes = (r) => r.reasons.map((x) => x.code).sort();

const farm = (funder) => [1, 2, 3, 4, 5].flatMap((i) => [transfer(100 + i, funder, `w${i}`), call(200 + i, `w${i}`)]);

test("a farm funded by one wallet is flagged with its reasons", () => {
  const out = run(farm("boss"));
  assert.equal(out.length, 5);
  for (const r of out) {
    assert.ok(r.flagged);
    assert.deepEqual(codes(r), ["lockstep", "quick-gift", "shared-funder"]);
  }
});

test("an excluded faucet does not count as a shared funder", () => {
  for (const r of run(farm(FAUCET))) assert.ok(!codes(r).includes("shared-funder"));
});

test("an older wallet with varied activity is not flagged", () => {
  const txs = [
    transfer(10, "friend", "alice"), transfer(20, "alice", "b"), transfer(30, "c", "alice"), transfer(40, "d", "alice"), transfer(45, "e", "alice"),
    call(50, "alice", "gno.land/r/one/x", "F"), call(60, "alice", "gno.land/r/two/x", "F"), call(70, "alice", "gno.land/r/three/x", "F"),
    call(10 + rules.age.minBlocks, "alice"),
  ];
  const [r] = run(txs);
  assert.deepEqual(codes(r), ["age", "variety"]);
  assert.equal(r.score, 90);
});

test("transfers inside one funding group do not count as variety", () => {
  const txs = [
    ...["w", "a", "b", "c"].map((x, i) => transfer(1 + i, "boss", x)),
    ...["a", "b", "c"].map((x, i) => transfer(10 + i, "w", x)),
    transfer(13, "a", "second"), transfer(14, "second", "w"),
    call(20, "w", "gno.land/r/one/x", "F"), call(21, "w", "gno.land/r/two/x", "F"), call(50000, "w"),
  ];
  assert.ok(!codes(run(txs)[0]).includes("variety"));
});

test("sending money back to the funder is noticed", () => {
  const [r] = run([transfer(1, "boss", "w"), transfer(2, "w", "boss"), call(50000, "w")]);
  assert.deepEqual(codes(r), ["returns-to-funder"]);
});

test("gifts to another realm or round are ignored, and input order does not matter", () => {
  const txs = farm("boss");
  assert.deepEqual(run([...txs].reverse()), run(txs));
  assert.equal(run([call(5, "z", "r/other"), call(6, "z", REALM, "Donate", ["2", "1"])]).length, 0);
});

test("paging continues from the last complete block without duplicates", async () => {
  const pages = [
    { data: { getTransactions: [{ block_height: 5 }, { block_height: 9 }] }, errors: [{ message: "max", extensions: { code: "MAX_ELEMENTS_REACHED", lastCompleteBlockHeight: 5 } }] },
    { data: { getTransactions: [{ block_height: 9 }] } },
  ];
  const fake = async () => ({ ok: true, json: async () => pages.shift() });
  assert.deepEqual(await fetchTransactions(10, "u", fake), [{ block_height: 5 }, { block_height: 9 }]);
});

test("any other indexer error stops the run instead of scoring partial data", async () => {
  const fake = async () => ({ ok: true, json: async () => ({ data: null, errors: [{ message: "boom" }] }) });
  await assert.rejects(fetchTransactions(10, "u", fake), /boom/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DOCS, STARTER_GNO, docsView, workedExample } from "../js/docs.js";

const root = new URL("../../", import.meta.url).pathname;
const ctx = { realm: "gno.land/r/g1abc/versura/v2", chainId: "onyx-1", rpc: "https://rpc.example", explorer: "https://exp.example", faucet: "https://faucet.example", roundId: 1 };

test("the embedded starter code is exactly the file in the repo", () => {
  assert.equal(STARTER_GNO, readFileSync(root + "examples/qf-starter/starter.gno", "utf8"));
});
test("the worked example is the known result: breadth wins, one backer gets nothing, books balance", () => {
  const w = workedExample(), [a, b, c] = w.rows;
  assert.equal(c.match, 0n); assert.ok(a.match > b.match * 2n && b.match > 0n);
  assert.equal(a.match + b.match + c.match + w.refund, w.pool);
  // exact integer results (the square root is floored, so B is 3,999,999 and not 4,000,000)
  assert.deepEqual([a.e, b.e, a.match, b.match, w.refund], [12_000_000n, 3_999_999n, 37_500_002n, 12_499_997n, 1n]);
});
test("every docs page renders, is linked from the sidebar, and keeps links inside the app", () => {
  for (const d of DOCS) {
    const html = docsView(d.slug, ctx);
    assert.ok(html.includes(`<h1 class="h-md">${d.title}</h1>`), d.slug);
    assert.ok(DOCS.every((x) => html.includes(`href="#/docs/${x.slug}"`)), d.slug);
    assert.ok(!html.includes("github.com"), `${d.slug} sends people to GitHub`);
    assert.ok(!/undefined|\[object/.test(html), `${d.slug} has an unfilled value`);
    for (const m of html.matchAll(/href="([^"]+)"/g)) assert.ok(m[1].startsWith("#/") || m[1].startsWith("https://exp.example") || m[1].startsWith("https://faucet.example"), `${d.slug}: ${m[1]}`);
  }
});
test("code is escaped, and an unknown page falls back to the first", () => {
  const html = docsView("build", ctx); assert.ok(html.includes("&lt;your address&gt;")); assert.ok(!html.includes("<your address>"));
  assert.ok(docsView("nope", ctx).includes('<h1 class="h-md">Start here</h1>'));
});
test("the reference lists every state-changing function of the current (v3) realm", () => {
  const src = readFileSync(root + "r/versura_v3/versura.gno", "utf8"), html = docsView("reference", ctx);
  for (const m of src.matchAll(/^func ([A-Z]\w*)\(cur realm/gm)) assert.ok(html.includes(`<code>${m[1]}</code>`), m[1]);
});

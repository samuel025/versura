#!/usr/bin/env node
// node analyzer/cli.mjs <round> [--realm <pkgpath>] [--block <height>] [--rules <file>] [--indexer <url>] [--json]
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { DEFAULT_INDEXER, latestBlock, fetchTransactions } from "./indexer.mjs";
import { buildFacts, analyzeRound } from "./analyze.mjs";

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    realm: { type: "string", default: "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v4" },
    block: { type: "string" },
    rules: { type: "string" },
    indexer: { type: "string", default: DEFAULT_INDEXER },
    json: { type: "boolean", default: false },
  },
});
const round = Number(positionals[0]);
if (!Number.isInteger(round) || round < 1) {
  console.error("usage: node analyzer/cli.mjs <round> [--realm <pkgpath>] [--block <height>] [--rules <file>] [--indexer <url>] [--json]");
  process.exit(2);
}

const rulesText = readFileSync(o.rules ?? new URL("./rules.json", import.meta.url), "utf8");
const rules = JSON.parse(rulesText);
const rulesHash = createHash("sha256").update(rulesText).digest("hex");
const upToBlock = o.block ? Number(o.block) : await latestBlock(o.indexer);
const facts = buildFacts(await fetchTransactions(upToBlock, o.indexer), o.realm);
const results = analyzeRound(facts, round, rules);

if (o.json) {
  console.log(JSON.stringify({ realm: o.realm, round, upToBlock, rulesVersion: rules.version, rulesHash, results }, null, 2));
} else {
  console.log(`Round ${round}, read up to block ${upToBlock}, rules ${rules.version} (${rulesHash.slice(0, 12)})`);
  console.log(`${results.length} wallets gave, ${results.filter((r) => r.flagged).length} flagged (score below ${rules.flagBelow})\n`);
  for (const r of results) {
    console.log(`${r.flagged ? "FLAG" : "    "} ${String(r.score).padStart(3)}  ${r.address}`);
    for (const x of r.reasons) console.log(`            ${x.points > 0 ? "+" : ""}${x.points} ${x.code}: ${x.detail}`);
  }
  console.log("\nA flag is a reason to look, not proof that wallets share an owner. Point values are untested.");
}

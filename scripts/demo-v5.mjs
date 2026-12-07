// The v5 demo, run by scripts/demo-v5.sh (which asks for the organizer key password).
// Round A: bond, a rejected project, sponsor challenges, a review-window cut with a reply, payout.
// Round B: cancelled, and everyone takes their money back.
// Every wallet is held by the Versura author. The projects are invented. This is NOT organic usage.
// Safe to run again after a failure: finished steps are remembered in $DEMO_HOME/v5-demo.json.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";

const E = process.env;
const NS = "g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96";
const V = `gno.land/r/${NS}/versura/v5`, CH = `gno.land/r/${NS}/versura/challenges/v2`;
const RPC = E.RPC || "https://rpc.onyx.testnets.gno.land", CHAIN = E.CHAIN || "onyx-1";
const DEMO = E.DEMO_HOME || `${E.HOME}/.versura-demo`, LOG = E.LOG || "deployments/onyx.md";
const KEY = E.KEY || "versura-dev", FEE = E.FEE || "300000ugnot";
const MINUTES = Number(E.MINUTES || 8), REVIEW_MINUTES = Number(E.REVIEW_MINUTES || 6);
const GNOKEY = `${E.HOME}/go/bin/gnokey`;
const G = 1_000_000;

if (!E.PW) { console.error("Run this through: bash scripts/demo-v5.sh"); process.exit(2); }
const demoPw = readFileSync(`${DEMO}/password`, "utf8").trim();
const addr = Object.fromEntries(readFileSync(`${DEMO}/addresses.txt`, "utf8").trim().split("\n").map((l) => l.split(/\s+/)));
addr.organizer = NS;

const STATE = `${DEMO}/v5-demo.json`;
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { done: {} };
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 1));
const log = (line) => appendFileSync(LOG, line + "\n");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  for (let i = 1; ; i++) {
    try { return (await (await fetch(RPC + path, { signal: AbortSignal.timeout(30000) })).json()).result; }
    catch (e) { if (i >= 5) throw e; await sleep(3000 * i); }
  }
}
async function abci(path, data) {
  const r = await get(`/abci_query?path=%22${path}%22${data ? `&data=0x${Buffer.from(data).toString("hex")}` : ""}`);
  const b = r.response.ResponseBase;
  if (b.Error) throw new Error(b.Log.split("\n").slice(0, 3).join(" "));
  return b.Data ? Buffer.from(b.Data, "base64").toString() : "";
}
const qeval = (pkg, expr) => abci("vm/qeval", `${pkg}.${expr}`);
const num = async (pkg, expr) => Number(/\((\d+) /.exec(await qeval(pkg, expr))[1]);
const roundJSON = async (id) => {
  const out = (await qeval(V, `RoundJSON(${id})`)).trim();
  return JSON.parse(JSON.parse(out.slice(1, out.lastIndexOf(" string)"))));
};
const balance = async (a) => Number((await abci(`bank/balances/${a}`)).replace(/\D/g, "") || 0);
const height = async () => Number((await get("/status")).sync_info.latest_block_height);

function gnokey(who, args) {
  const org = who === "organizer";
  const home = org ? (E.ORG_HOME ? ["-home", E.ORG_HOME] : []) : ["-home", `${DEMO}/gnohome`];
  const r = spawnSync(GNOKEY, ["maketx", ...args, ...home, "-broadcast", "-chainid", CHAIN, "-remote", RPC, "-insecure-password-stdin", org ? KEY : who],
    { input: (org ? E.PW : demoPw) + "\n", encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  const field = (n) => new RegExp(`^${n}:\\s+(\\S+)`, "m").exec(out)?.[1];
  return { ok: /^OK!/m.test(out), out, height: field("HEIGHT"), hash: field("TX HASH") };
}

/** Run one transaction once. A step that already succeeded is skipped. A failure stops everything. */
async function step(label, who, args) {
  if (state.done[label]) return console.log(`  already done: ${label}`);
  const r = gnokey(who, args);
  if (!r.ok) {
    console.error(`  FAILED: ${label}\n${r.out.split("\n").filter((l) => /Data:|rror|versura:|challenges:/.test(l)).slice(0, 4).join("\n")}`);
    console.error("Nothing further was sent. Fix the cause and run the same command again, or paste this to Claude.");
    process.exit(1);
  }
  state.done[label] = true; save();
  log(`- ${label}, height ${r.height} tx \`${r.hash}\``);
  console.log(`  ok: ${label}`);
}
const call = (label, who, pkg, func, args, send = "") => step(label, who, ["call", "-pkgpath", pkg, "-func", func,
  ...args.flatMap((a) => ["-args", String(a)]), ...(send ? ["-send", send] : []), "-gas-fee", FEE, "-gas-wanted", "80000000"]);

async function secondsPerBlock() {
  const st = (await get("/status")).sync_info, h = Number(st.latest_block_height), back = Math.min(500, h - 1);
  const then = (await get(`/block?height=${h - back}`)).block.header.time;
  return Math.max(0.5, (Date.parse(st.latest_block_time) - Date.parse(then)) / 1000 / back);
}
async function waitFor(block, what) {
  for (let h = await height(); h < block; h = await height()) {
    console.log(`  waiting for ${what}: block ${h} of ${block}`);
    await sleep(Math.min(60000, Math.max(3000, (block - h) * 2000)));
  }
}

// --- checks before anything is sent ---
await num(V, "RoundCount()");
await num(CH, "ChallengeCount()");
const NEED = { organizer: 18 * G, "demo-donor1": 5 * G, "demo-donor2": 5 * G, "demo-donor3": 7 * G, "demo-donor4": 8 * G, "demo-donor5": 4 * G,
  "demo-donor6": 3 * G, "demo-donor7": 6 * G, "demo-donor8": 3 * G, "demo-donor9": 5 * G, "demo-donor10": 5 * G };

if (!state.done.funded) {
  console.log("==> Fund the wallets from the demo payout wallets");
  log(`\n## v5 demo ${new Date().toISOString().slice(0, 16)}Z (demo wallets, author-controlled; invented projects; not organic usage)`);
  const sources = [];
  for (let i = 1; i <= 6; i++) if (addr[`demo-payout${i}`]) sources.push({ name: `demo-payout${i}`, have: await balance(addr[`demo-payout${i}`]) });
  const wanted = [];
  for (const [who, target] of Object.entries(NEED)) { const have = await balance(addr[who]); if (have < target) wanted.push({ who, amount: target - have }); }
  const total = wanted.reduce((s, w) => s + w.amount, 0), spare = sources.reduce((s, x) => s + Math.max(0, x.have - 100000), 0);
  if (total > spare) { console.error(`Short of GNOT: need ${total / G}, the payout wallets can give ${spare / G}. Use the faucet first.`); process.exit(1); }
  for (const w of wanted) {
    let left = w.amount;
    for (const s of sources.sort((a, b) => b.have - a.have)) {
      const part = Math.min(left, s.have - 100000);
      if (part <= 0) continue;
      await step(`sent ${part}ugnot from ${s.name} to ${w.who} (${Date.now()})`, s.name, ["send", "-send", `${part}ugnot`, "-to", addr[w.who], "-gas-fee", "30000ugnot", "-gas-wanted", "3000000"]);
      s.have -= part + 30000; left -= part;
      if (left <= 0) break;
    }
  }
  state.done.funded = true; save();
}

// --- round A ---
console.log("==> Round A: open it");
const spb = await secondsPerBlock();
if (!state.a) {
  const end = (await height()) + Math.round((MINUTES * 60) / spb);
  await call("A CreateRound (pool 5 GNOT)", "organizer", V, "CreateRound", ["Review window demo",
    "A short demo. Teams add projects with a refundable bond, and after the round curators can lower the weight of suspicious wallets with a public reason. Projects are invented and every wallet is held by the Versura author. Not organic usage.",
    "https://github.com/samuel025/versura", end, 100000, 2000000, 0, true, true, 10000, false, 0], "5000000ugnot");
  state.a = await num(V, "RoundCount()"); save();
}
const A = state.a;
for (const c of [9, 10]) await call(`A AddCurator demo-donor${c}`, "organizer", V, "AddCurator", [A, addr[`demo-donor${c}`]]);
await call("A SetReviewWindow", "organizer", V, "SetReviewWindow", [A, Math.round((REVIEW_MINUTES * 60) / spb)]);
await call("A SetSubmissionBond 1 GNOT", "organizer", V, "SetSubmissionBond", [A, G]);

console.log("==> Round A: four teams add projects, each with the bond; one is rejected");
const projects = [["Fernwick Tool Library", 1, 1], ["Oakspire Choir", 2, 2], ["Pebblemarsh Bike Co-op", 4, 3], ["Free Token Giveaway", 7, 4]];
for (const [name, donor, payout] of projects) {
  await call(`A SubmitProject ${name}`, `demo-donor${donor}`, V, "SubmitProject",
    [A, name, "Invented project for the demo. Payout address held by the Versura author.", addr[`demo-payout${payout}`]], "1000000ugnot");
}
await call("A RejectProject 4", "organizer", V, "RejectProject", [A, 4]);

console.log("==> Round A: a sponsor locks two bonuses, then wallets give");
if (!state.chA) {
  await call("A CreateChallenge project 1", "demo-donor3", CH, "CreateChallenge", [A, 1, G], "500000ugnot");
  const first = await num(CH, "ChallengeCount()");
  await call("A CreateChallenge project 3", "demo-donor3", CH, "CreateChallenge", [A, 3, G], "500000ugnot");
  state.chA = [first, await num(CH, "ChallengeCount()")]; save();
}
for (const [d, p] of [[2, 1], [4, 1], [1, 2], [4, 2], [5, 3], [6, 3], [8, 3]]) {
  await call(`A demo-donor${d} gives 0.5 GNOT to project ${p}`, `demo-donor${d}`, V, "Donate", [A, p], "500000ugnot");
}
const round = await roundJSON(A);
if (!state.done.estimate) {
  state.done.estimate = true; save();
  log(`- Estimated matches before the review: ${round.projects.map((p) => `${p.name} ${p.match}`).join(", ")} (ugnot)`);
}

// --- round B runs while round A is still open ---
console.log("==> Round B: a round that gets cancelled");
if (!state.b) {
  const end = (await height()) + Math.round((60 * 60) / spb);
  await call("B CreateRound (pool 1 GNOT)", "organizer", V, "CreateRound", ["Cancellation demo",
    "A short demo of a cancelled round: every giver takes their money back. Invented project, author-held wallets. Not organic usage.",
    "https://github.com/samuel025/versura", end, 100000, 2000000, 0, true, false, 10000, false, 0], "1000000ugnot");
  state.b = await num(V, "RoundCount()"); save();
}
const B = state.b;
await call("B AddProject", "organizer", V, "AddProject", [B, "Marrow Lane Zine", "Invented project for the demo.", addr["demo-payout5"]]);
await call("B demo-donor7 gives 0.5 GNOT", "demo-donor7", V, "Donate", [B, 1], "500000ugnot");
if (!state.chB) {
  await call("B CreateChallenge", "demo-donor3", CH, "CreateChallenge", [B, 1, G], "500000ugnot");
  state.chB = await num(CH, "ChallengeCount()"); save();
}
await call("B CancelRound", "organizer", V, "CancelRound", [B]);
await call("B demo-donor7 takes the gift back", "demo-donor7", V, "ClaimDonation", [B, 1]);
await call("B organizer takes the pool back", "organizer", V, "RefundRemainder", [B]);
await call("B sponsor refunded (anyone may settle)", "demo-donor5", CH, "Settle", [state.chB]);

// --- round A: review and payout ---
const { endHeight, reviewBlocks } = await roundJSON(A);
await waitFor(endHeight + 1, "round A to end");
console.log("==> Round A: two curators cut three wallets, one of them replies");
const reason = "Demo: wallets 5, 6 and 8 stand in for a cluster funded by one source. All wallets here are the author's.";
for (const d of [5, 6, 8]) for (const c of [9, 10]) {
  await call(`A ReduceWeight demo-donor${d} to 0 (vote by demo-donor${c})`, `demo-donor${c}`, V, "ReduceWeight", [A, addr[`demo-donor${d}`], 0, reason]);
}
await call("A demo-donor5 replies", "demo-donor5", V, "ReplyToCut", [A, "Demo reply: a cut wallet answers once, and the answer stays public."]);
await waitFor(endHeight + reviewBlocks + 1, "the review window to close");

console.log("==> Round A: finalize, pay out, settle, return bonds");
await call("A Finalize (anyone may)", "demo-donor3", V, "Finalize", [A]);
await call("A Distribute (anyone may)", "demo-donor3", V, "Distribute", [A, 25]);
for (const id of state.chA) await call(`A Settle challenge ${id}`, "demo-donor3", CH, "Settle", [id]);
for (const [i, [, donor]] of projects.entries()) await call(`A demo-donor${donor} takes the bond back`, `demo-donor${donor}`, V, "ClaimBond", [A, i + 1]);

console.log("==> Verify both rounds from chain data");
let good = true;
for (const id of [A, B]) {
  const r = spawnSync(process.execPath, ["scripts/verify.mjs", String(id), "--rpc", RPC], { encoding: "utf8" });
  console.log(`round ${id}: ${r.stdout.trim().split("\n").slice(-2).join(" ")}`);
  good &&= r.status === 0;
}
const a = await roundJSON(A), b = await roundJSON(B);
const m = a.projects.map((p) => p.match);
console.log("round A", a.status, "matches", m, "| round B", b.status);
good &&= a.status === "Distributed" && b.status === "Cancelled" && m[0] > 0 && m[1] > 0 && m[2] === 0 && a.cuts.length === 3;
if (good) log(`- Result: round ${A} Distributed (matches ${m.join(", ")} ugnot), round ${B} Cancelled, verifier passed on both.`);
console.log(good ? `RESULT: GOOD (rounds ${A} and ${B})` : "RESULT: INCOMPLETE. Paste this output to Claude.");
process.exit(good ? 0 : 1);

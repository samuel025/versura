#!/usr/bin/env node
// Verify a Versura round from public chain data, without trusting the website.
//   node scripts/verify.mjs <roundId> [--replay] [--rpc URL] [--realm gno.land/r/...]
// Exit code 0 = every check that could run passed, 1 = a check failed, 2 = could not read the chain.
import { verifyRound } from "../web/js/verify.js";
import { readAllDonors, parseDonorRows } from "../web/js/audit.js";

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const id = Number(args.find((a) => /^\d+$/.test(a)));
const RPC = flag("--rpc", "https://rpc.onyx.testnets.gno.land");
const REALM = flag("--realm", "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5");
if (!id) { console.error("usage: node scripts/verify.mjs <roundId> [--rpc URL] [--realm PATH]"); process.exit(2); }

async function query(path, data) {
  const hex = Buffer.from(data).toString("hex");
  const r = await (await fetch(`${RPC}/abci_query?path=${encodeURIComponent(`"${path}"`)}&data=0x${hex}`)).json();
  const resp = r.result.response, b64 = resp.ResponseBase?.Data ?? resp.Data;
  if (resp.ResponseBase?.Error || resp.Error || b64 == null) throw new Error(`${path} failed`);
  return Buffer.from(b64, "base64").toString();
}
try {
  const out = await query("vm/qeval", `${REALM}.RoundJSON(${id})`);
  const raw = JSON.parse(JSON.parse(/^\(("(?:[^"\\]|\\.)*") string\)$/s.exec(out.trim())[1]));
  const B = (v) => BigInt(v);
  const round = { ...raw, unlistedBps: Number(raw.unlistedBps ?? 10000), pool: B(raw.pool), minDonation: B(raw.minDonation), perDonorCap: B(raw.perDonorCap), maxMatchBps: B(raw.maxMatchBps),
    totalDonated: B(raw.totalDonated), refund: B(raw.refund),
    projects: raw.projects.map((p) => ({ ...p, donations: B(p.donations), score: B(p.score), match: B(p.match), s: B(p.score), d: B(p.wmoney ?? p.donations) })) };
  const donors = new Map(), complete = new Map(), weights = new Map();
  for (const p of round.projects) {
    let rows, w, partial;
    if (/versura(\/v[1-4])?$/.test(REALM)) { // older realms have no DonorPage: read the rendered table
      ({ rows, weights: w, partial } = parseDonorRows(await query("vm/qrender", `${REALM}:round/${id}/project/${p.id}`)));
    } else {
      const page = async (offset, limit) => JSON.parse(/^\(("(?:[^"\\]|\\.)*") string\)$/s.exec((await query("vm/qeval", `${REALM}.DonorPage(${id},${p.id},${offset},${limit})`)).trim())[1]);
      ({ rows, weights: w, partial } = await readAllDonors(page, p.donors));
    }
    donors.set(p.id, new Map(rows)); weights.set(p.id, w); complete.set(p.id, !partial);
  }
  const rep = verifyRound(round, donors, complete, weights);
  console.log(`Round ${id}: ${round.name}  [${round.status}]  realm ${REALM}\n`);
  for (const c of rep.checks) console.log(`${{ pass: "PASS", fail: "FAIL", skip: "SKIP" }[c.status]}  ${c.label}${c.detail ? `\n      ${c.detail}` : ""}`);
  if (args.includes("--replay")) {
    const n = (b) => b.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","), rp = rep.replay;
    console.log(`\nReplay (integer math, rounded down). pool ${n(rp.pool)} ugnot, total excess ${n(rp.totalExcess)}${rp.cap !== null ? `, per-project cap ${n(rp.cap)}` : ""}`);
    for (const r of rp.rows) {
      console.log(`\n${r.name}${r.complete ? "" : "  [donor list incomplete: using the realm's reported S and D]"}`);
      for (const x of r.donors) console.log(`  ${x.addr}  gave ${n(x.total)}  ${x.bps < 10000n ? `weight ${x.bps}/10000  ` : ""}term floor(1e6*sqrt) = ${n(x.rawTerm)}${x.bps < 10000n ? ` -> weighted ${n(x.term)}` : ""}`);
      console.log(`  S = ${n(r.s)}   S^2/1e12 = ${n(r.sq)}   D = ${n(r.d)}   excess = ${n(r.excess)}`);
      console.log(`  match = floor(${n(rp.pool)} * ${n(r.excess)} / ${n(rp.totalExcess)}) = ${n(r.raw)}${r.capped ? `, capped to ${n(rp.cap)}` : ""}   realm says ${n(r.realmMatch)}   ${r.agrees ? "AGREES" : "DIFFERS"}`);
    }
    console.log(`\nallocated ${n(rp.allocated)}, refund ${n(rp.refund)}`);
  }
  console.log(`\n${rep.passed} passed, ${rep.failed} failed, ${rep.skipped} skipped.`);
  console.log(rep.ok ? (rep.skipped ? "No check failed. Some could not run (see SKIP)." : "Everything recomputes exactly.") : "MISMATCH: do not trust this round's numbers.");
  process.exit(rep.ok ? 0 : 1);
} catch (e) { console.error("Could not read the round:", e.message); process.exit(2); }

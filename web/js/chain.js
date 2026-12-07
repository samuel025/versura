// Read-only access to the realm over the node's RPC. No backend, no database:
// every number on screen is read from chain state.
import { CONFIG } from "./config.js";
import { parseChallenges, parseUpdates } from "./extras.js";
import { readAllDonors } from "./audit.js";

async function rpc(path) {
  const res = await fetch(CONFIG.rpc + path, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`RPC ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || "RPC error");
  return json.result;
}

/** Evaluate a Gno expression in a package, e.g. qeval("gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura", "RoundJSON(1)"). */
export async function qeval(pkg, expr) {
  const hex = Array.from(new TextEncoder().encode(`${pkg}.${expr}`), (b) => b.toString(16).padStart(2, "0")).join("");
  const r = await rpc(`/abci_query?path=${encodeURIComponent('"vm/qeval"')}&data=0x${hex}`);
  const resp = r.response;
  if (resp.ResponseBase?.Error || resp.Error) throw new Error("not found");
  const b64 = resp.ResponseBase?.Data ?? resp.Data;
  if (b64 == null) throw new Error("empty response");
  return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
}

/** qeval output looks like `("..." string)` or `(3 int)`; return the JS value. */
export function parseGno(out) {
  const s = out.trim();
  const str = /^\(("(?:[^"\\]|\\.)*") string\)$/s.exec(s);
  if (str) return JSON.parse(str[1]);
  const num = /^\((-?\d+) (?:u?int\d*)\)$/.exec(s);
  if (num) return BigInt(num[1]);
  const flag = /^\((true|false) bool\)$/.exec(s);
  if (flag) return flag[1] === "true";
  throw new Error("unexpected response");
}

const call = async (expr) => parseGno(await qeval(CONFIG.realm, expr));

/** Number of rounds; ids run from 1. */
export async function roundCount() { return Number(await call("RoundCount()")); }

/** One round with its projects, as built by the realm's RoundJSON. Amounts become BigInt. */
export async function getRound(id) {
  const raw = JSON.parse(await call(`RoundJSON(${Number(id)})`));
  const big = (v) => BigInt(v);
  return {
    ...raw,
    pool: big(raw.pool), minDonation: big(raw.minDonation), perDonorCap: big(raw.perDonorCap),
    maxMatchBps: big(raw.maxMatchBps), totalDonated: big(raw.totalDonated), refund: big(raw.refund),
    unlistedBps: Number(raw.unlistedBps ?? 10000), listedCount: Number(raw.listedCount ?? 0),
    participantsOnly: raw.participantsOnly === true, approvalsNeeded: Number(raw.approvalsNeeded ?? 0), curators: Number(raw.curators ?? 0),
    toppedUp: big(raw.toppedUp ?? 0), submissionBond: big(raw.submissionBond ?? 0), reviewBlocks: Number(raw.reviewBlocks ?? 0), cuts: raw.cuts ?? [], description: raw.description ?? "", link: raw.link ?? "", organizerName: raw.organizerName ?? "",
    projects: raw.projects.map((p) => ({
      ...p, approved: p.approved !== false, rejected: p.rejected === true, approvals: Number(p.approvals ?? 0), submitter: p.submitter ?? "",
      donations: big(p.donations), score: big(p.score), match: big(p.match),
      s: big(p.score), d: big(p.wmoney ?? p.donations), // d is the weighted money the matching uses (equal to donations when nobody is down-weighted)
    })),
  };
}

/** How much `donor` has already given to a project (ugnot BigInt). */
export async function donorTotal(round, project, donor) {
  if (!/^g1[a-z0-9]{38}$/.test(donor)) return 0n;
  return BigInt(await call(`DonorTotal(${Number(round)},${Number(project)},"${donor}")`));
}

/** A donor's matching power in bps for a round (frozen at their first gift, or what they would get now). 10000 on realms without allowlists. */
/** Whether `who` is the organizer or a co-curator of the round (v4+). */
export async function isCurator(round, who) {
  if (!/^g1[a-z0-9]{38}$/.test(who)) return false;
  try { return String(await call(`IsCurator(${Number(round)},"${who}")`)).includes("true"); } catch { return false; }
}

export async function donorWeight(round, donor) {
  if (!/^g1[a-z0-9]{38}$/.test(donor)) return 10000;
  try { return Number(await call(`DonorWeight(${Number(round)},"${donor}")`)); } catch { return 10000; }
}

/** Every donor of a project, read page by page. */
export function projectDonors(round, project, count) {
  return readAllDonors((offset, limit) => call(`DonorPage(${Number(round)},${Number(project)},${offset},${limit})`), count);
}

/** What `who` can take back from a round now: { pool, gifts: [[projectId, ugnot]], bonds: [[projectId, ugnot]] }. */
export async function getDue(round, who) {
  const due = { pool: 0n, gifts: [], bonds: [] };
  if (!/^g1[a-z0-9]{38}$/.test(who) || round.status === "Open") return due;
  due.pool = await call(`RefundDue(${round.id},"${who}")`);
  for (const p of round.projects) {
    if (round.status === "Cancelled") { const v = await call(`GiftDue(${round.id},${p.id},"${who}")`); if (v > 0n) due.gifts.push([p.id, v]); }
    if (p.submitter === who) { const v = await call(`BondDue(${round.id},${p.id})`); if (v > 0n) due.bonds.push([p.id, v]); }
  }
  return due;
}

/** Chain tip and an estimate of seconds per block (from the last 100 blocks). */
export async function getTip() {
  const st = await rpc("/status");
  const height = Number(st.sync_info.latest_block_height);
  const now = Date.parse(st.sync_info.latest_block_time);
  let secPerBlock = 4;
  try {
    const back = Math.max(1, height - 100);
    const b = await rpc(`/block?height=${back}`);
    const dt = (now - Date.parse(b.block.header.time)) / 1000;
    if (height > back && dt > 0) secPerBlock = Math.min(30, Math.max(0.5, dt / (height - back)));
  } catch { /* keep the default */ }
  return { height, secPerBlock, chainId: st.node_info.network };
}

/** Current GNOT balance (ugnot BigInt) of an address, via the auth account query. */
export async function balanceOf(addr) {
  const r = await rpc(`/abci_query?path=${encodeURIComponent(`"auth/accounts/${addr}"`)}`);
  const b64 = r.response.ResponseBase?.Data ?? r.response.Data;
  if (!b64) return 0n;
  const acc = JSON.parse(atob(b64));
  const coins = acc?.BaseAccount?.coins ?? "";
  const m = /(\d+)ugnot/.exec(coins);
  return m ? BigInt(m[1]) : 0n;
}

/** True when the address has a name registered in r/sys/users (Versura requires one to give). */
export async function hasName(addr) {
  const out = await qeval("gno.land/r/sys/users", `ResolveAddress("${addr}")`);
  return !/\(nil /.test(out);
}

/** Read a Render() page of the realm, e.g. qrender("round/1/project/2"). */
export async function qrender(path) {
  const hex = Array.from(new TextEncoder().encode(`${CONFIG.realm}:${path}`), (b) => b.toString(16).padStart(2, "0")).join("");
  const r = await rpc(`/abci_query?path=${encodeURIComponent('"vm/qrender"')}&data=0x${hex}`);
  const resp = r.response, b64 = resp.ResponseBase?.Data ?? resp.Data;
  if (resp.ResponseBase?.Error || resp.Error || b64 == null) throw new Error("not found");
  return new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));
}

/** Every round, newest first (capped so the list page stays quick). */
export async function getRounds(limit = 24) {
  const n = await roundCount(), ids = [];
  for (let i = n; i >= 1 && ids.length < limit; i--) if (!(CONFIG.hiddenRounds || []).includes(i)) ids.push(i);
  return Promise.all(ids.map((i) => getRound(i)));
}

/** Sponsor challenges on a round (companion realm). Returns [] if the realm has none or cannot be read. */
export async function getChallenges(roundId) {
  try { return parseChallenges(parseGno(await qeval(CONFIG.challengesRealm, `ChallengesJSON(${Number(roundId)})`))); } catch { return []; }
}
/** A project's published updates (companion realm), oldest first. Returns [] if none or unreadable. */
export async function getUpdates(roundId, projectId) {
  if (!CONFIG.updatesRealm) return [];
  try { return parseUpdates(parseGno(await qeval(CONFIG.updatesRealm, `UpdatesJSON(${Number(roundId)},${Number(projectId)})`))); } catch { return []; }
}

/** A wallet's ugnot balance. */
export async function getBalance(address) {
  if (!/^g1[a-z0-9]{38}$/.test(address)) return 0n;
  const r = await rpc(`/abci_query?path=${encodeURIComponent(`"bank/balances/${address}"`)}`);
  const b64 = r.response.ResponseBase?.Data ?? r.response.Data;
  const m = /(\d+)ugnot/.exec(b64 ? atob(b64) : "");
  return m ? BigInt(m[1]) : 0n;
}

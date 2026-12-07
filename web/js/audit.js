// Co-donation audit. Reads only public data (each project's donor audit trail) and never changes
// what the realm pays. It is a heuristic for humans to look at, not proof of anything.
import { projectScore, excess, allocate, parseGnot } from "./qf.js";

/** Parse the "Donor audit trail" table of a project page into [[address, ugnot], ...].
 *  `weights` maps address -> matching power in bps from the optional third column (absent on older realms: full power). */
export function parseDonorRows(md) {
  const rows = [], weights = new Map();
  for (const m of md.matchAll(/^\| `(g1[a-z0-9]{38})` \| ([\d.,]+) GNOT \|(?: (\d+) \|)?/gm)) {
    const u = parseGnot(m[2].replace(/,/g, ""));
    if (u != null) { rows.push([m[1], u]); weights.set(m[1], m[3] === undefined ? 10000n : BigInt(m[3])); }
  }
  return { rows, weights, partial: /…and \d+ more donors/.test(md) };
}

/** Parse the realm's DonorPage lines "address,ugnot,weightBps" into rows and weights. */
export function parseDonorPage(text) {
  const rows = [], weights = new Map();
  for (const line of text.split("\n")) {
    if (!line) continue;
    const [addr, total, bps] = line.split(",");
    rows.push([addr, BigInt(total)]); weights.set(addr, BigInt(bps));
  }
  return { rows, weights };
}

/** Read a project's whole donor list. page(offset, limit) returns one DonorPage string; `count` is what the realm reports. */
export async function readAllDonors(page, count, size = 100) {
  const rows = [], weights = new Map();
  for (let offset = 0; offset < count; offset += size) {
    const p = parseDonorPage(await page(offset, size));
    if (!p.rows.length) break;
    rows.push(...p.rows); for (const [a, w] of p.weights) weights.set(a, w);
  }
  return { rows, weights, partial: rows.length !== count };
}

/** byProject: Map(projectId -> Map(address -> ugnot)). Groups of >= min wallets with the identical set of projects. */
export function findClusters(byProject, min = 3) {
  const sets = new Map();
  for (const [pid, donors] of byProject) for (const addr of donors.keys()) {
    if (!sets.has(addr)) sets.set(addr, []);
    sets.get(addr).push(pid);
  }
  const groups = new Map();
  for (const [addr, pids] of sets) {
    const key = pids.slice().sort((a, b) => a - b).join(",");
    if (!groups.has(key)) groups.set(key, { projects: pids.slice().sort((a, b) => a - b), wallets: [] });
    groups.get(key).wallets.push(addr);
  }
  return [...groups.values()].filter((g) => g.wallets.length >= min).sort((a, b) => b.wallets.length - a.wallets.length);
}

function matches(pool, maxBps, byProject, ids, merge) {
  const ex = ids.map((pid) => {
    const donors = [...byProject.get(pid).entries()];
    let totals;
    if (merge && merge.projects.includes(pid)) {
      const inG = donors.filter(([a]) => merge.wallets.includes(a)), rest = donors.filter(([a]) => !merge.wallets.includes(a));
      totals = rest.map(([, u]) => u).concat([inG.reduce((s, [, u]) => s + u, 0n)]);
    } else totals = donors.map(([, u]) => u);
    const { s, d } = projectScore(totals);
    return excess(s, d);
  });
  return allocate(pool, ex, maxBps).matches;
}

/** Match per project as the realm computes it, and again if the cluster's wallets were one person. */
export function clusterImpact({ pool, maxBps = 0n }, byProject, cluster) {
  const ids = [...byProject.keys()], before = matches(pool, maxBps, byProject, ids, null), after = matches(pool, maxBps, byProject, ids, cluster);
  return ids.map((pid, i) => ({ projectId: pid, before: before[i], after: after[i] })).filter((r) => cluster.projects.includes(r.projectId) || r.before !== r.after);
}

// "Where would my gift help most?" Pure, deterministic, and read-only: it uses the same integer
// math as the realm. It is an estimate, because matches change as other people give.
import { previewDonation } from "./qf.js";

/** Rank projects by how much matching `amount` adds to each, as a new or returning donor.
 *  projects: [{id, name, s, d, donors}], mine: { [projectId]: ugnot this wallet already gave }. */
export function rankProjects({ pool, maxBps = 0n, min, cap, projects, mine = {}, amount, bps = 10000 }) {
  const base = projects.map((p) => ({ id: p.id, s: p.s, d: p.d }));
  const rows = [];
  for (const p of projects) {
    const before = mine[p.id] ?? 0n, room = cap - before, amt = amount < room ? amount : room;
    if (amt < min) { rows.push({ id: p.id, name: p.name, donors: p.donors, amount: 0n, added: 0n, backersAfter: p.donors, full: true }); continue; }
    const pv = previewDonation({ pool, maxBps, projects: base, projectId: p.id, before, amount: amt, bps });
    const backersAfter = p.donors + (before > 0n ? 0 : 1);
    rows.push({ id: p.id, name: p.name, donors: p.donors, amount: amt, added: pv.added, matchAfter: pv.matchAfter, backersAfter, full: false, needsSecond: backersAfter < 2 });
  }
  return rows.sort((a, b) => (b.added > a.added ? 1 : b.added < a.added ? -1 : a.id - b.id));
}

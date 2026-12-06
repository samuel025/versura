// A plain-text receipt for one donor's gifts in one round. Pure: everything comes from chain reads the app already has.
// It states what happened and where to check it. It does NOT attribute a share of a project's match to one donor:
// the match is computed per project from all its backers together.
import { fmtGnot } from "./qf.js";

export function receiptText({ round, rows, donor, name = "", bps = 10000, links }) {
  if (!round || !donor) return "";
  const done = round.status !== "Open", u = (v) => fmtGnot(v, { maxFrac: 3 });
  const total = rows.reduce((a, r) => a + r.given, 0n);
  const out = [];
  out.push("VERSURA RECEIPT");
  out.push("================");
  out.push(`Round:   #${round.id} ${round.name}${round.demo ? "  (demo round, author-controlled wallets, not organic usage)" : ""}`);
  out.push(`Status:  ${round.status}${done ? "" : " (the round is still open, so matches below are estimates)"}`);
  out.push(`Donor:   ${name ? `${name} · ` : ""}${donor}`);
  if (bps < 10000) out.push(`Matching power of this wallet in this round: ${bps / 100}% (gifts reach projects in full; only the matching weight is reduced)`);
  out.push("");
  if (!rows.length) out.push("No gifts from this wallet in this round.");
  rows.forEach(({ p, given }) => {
    const approved = p.approved === false ? "  [pending approval]" : "";
    out.push(`- ${p.name}${approved}`);
    out.push(`    You gave:        ${u(given)}`);
    out.push(`    Backers:         ${p.donors}`);
    out.push(`    ${done ? "Final match:     " : "Estimated match: "}${u(done ? p.match : p.est ?? 0n)} (for the whole project, not a share for one donor)`);
  });
  out.push("");
  out.push(`Total you gave: ${u(total)} across ${rows.length} ${rows.length === 1 ? "project" : "projects"}`);
  out.push("");
  out.push("Check it yourself:");
  if (links?.round) out.push(`  Round on-chain:   ${links.round}`);
  if (links?.results && done) out.push(`  Results on-chain: ${links.results}`);
  if (links?.verify) out.push(`  Recompute it:     ${links.verify}`);
  out.push("");
  out.push("A verifier pass means the numbers are consistent with the published rules. It does not prove every backer is a unique person.");
  return out.join("\n");
}

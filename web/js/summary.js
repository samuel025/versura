// A plain-words account of what a finished round did, computed only from the round's chain data.
// It never claims why a person gave or that backers are distinct people.
import { fmtGnot } from "./qf.js";

const list = (names) => (names.length <= 1 ? names[0] || "" : names.slice(0, -1).join(", ") + " and " + names[names.length - 1]);

/** { headline, lines[] } for a finalized or paid-out round. Returns null for an open round. */
export function outcomeSummary(round) {
  if (!round || round.status === "Open" || round.status === "Cancelled") return null;
  const approved = round.projects.filter((p) => p.approved !== false && !p.rejected);
  const matchTotal = round.projects.reduce((a, p) => a + p.match, 0n);
  const paidTotal = round.totalDonated + matchTotal;
  const winners = approved.filter((p) => p.match > 0n).sort((a, b) => (b.match > a.match ? 1 : b.match < a.match ? -1 : 0));
  const headline = `${fmtGnot(paidTotal)} ${round.status === "Distributed" ? "went to the projects" : "is ready to be sent to the projects"}: ${fmtGnot(round.totalDonated)} from people, plus ${fmtGnot(matchTotal)} from the ${fmtGnot(round.pool)} shared pool.`;
  const lines = [];
  if (winners.length) {
    const top = winners[0].match, tied = winners.filter((p) => p.match === top);
    lines.push(`${list(winners.map((p) => p.name))} got money from the pool${winners.length === tied.length ? ` (${fmtGnot(top)} each)` : `; the most, ${fmtGnot(top)}, went to ${list(tied.map((p) => p.name))}`}.`);
  } else lines.push("No project got money from the pool, so the whole pool goes back to those who put it in.");
  const gifted0 = approved.filter((p) => p.donations > 0n && p.match === 0n);
  if (winners.length && gifted0.length) {
    const cut = round.cuts?.length ?? 0;
    const rule = cut ? `it takes several people who count, and reviewers marked ${cut} ${cut === 1 ? "wallet" : "wallets"} in this round as doubtful`
      : round.participantsOnly ? "its givers were not approved participants, so they counted for less"
      : (round.unlistedBps ?? 10000) < 10000 ? "most of its givers were not on the organizer's list, so they counted for less"
      : "it takes at least two different people, counted by the round's rules";
    lines.push(`${list(gifted0.map((p) => p.name))} got gifts but nothing from the pool: ${rule}. The gifts still arrived in full.`);
  }
  const rejected = round.projects.filter((p) => p.rejected);
  if (rejected.length) lines.push(`${list(rejected.map((p) => p.name))} ${rejected.length === 1 ? "was" : "were"} rejected by the reviewers and could not receive gifts.`);
  const pending = round.projects.filter((p) => p.approved === false && !p.rejected);
  if (pending.length) lines.push(`${pending.length} ${pending.length === 1 ? "project was" : "projects were"} never approved (${list(pending.map((p) => p.name))}), so ${pending.length === 1 ? "it" : "they"} could not receive gifts.`);
  const quiet = approved.filter((p) => p.donations === 0n);
  if (quiet.length) lines.push(`${list(quiet.map((p) => p.name))} received no gifts.`);
  if (round.refund > 0n) lines.push(`${fmtGnot(round.refund)} of the pool was not used and goes back to those who put it in.`);
  return { headline, lines };
}

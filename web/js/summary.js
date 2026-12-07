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
  const headline = `${fmtGnot(paidTotal)} ${round.status === "Distributed" ? "was paid out" : "is locked in for payout"}: ${fmtGnot(round.totalDonated)} given by backers plus ${fmtGnot(matchTotal)} of matching from the ${fmtGnot(round.pool)} pool.`;
  const lines = [];
  if (winners.length) {
    const top = winners[0].match, tied = winners.filter((p) => p.match === top);
    lines.push(`${list(winners.map((p) => p.name))} earned matching${winners.length === tied.length ? ` (${fmtGnot(top)} each)` : `; the most, ${fmtGnot(top)}, went to ${list(tied.map((p) => p.name))}`}.`);
  } else lines.push("No project earned matching, so the whole pool went back to the organizer.");
  const gifted0 = approved.filter((p) => p.donations > 0n && p.match === 0n);
  if (winners.length && gifted0.length) {
    const cut = round.cuts?.length ?? 0;
    const rule = cut ? `matching rewards projects backed by several counted backers, and the curators lowered the weight of ${cut} ${cut === 1 ? "wallet" : "wallets"} in this round's review window`
      : round.participantsOnly ? "its backers were not approved participants, so they counted at the round's reduced weight"
      : (round.unlistedBps ?? 10000) < 10000 ? "most of its backers were not on the organizer's list, so they counted at reduced weight"
      : "matching rewards projects backed by several counted backers, and this one did not have enough";
    lines.push(`${list(gifted0.map((p) => p.name))} received ${gifted0.length === 1 ? "gifts" : "gifts"} but no matching: ${rule}. The gifts still went to the project in full.`);
  }
  const rejected = round.projects.filter((p) => p.rejected);
  if (rejected.length) lines.push(`${list(rejected.map((p) => p.name))} ${rejected.length === 1 ? "was" : "were"} rejected by the curators and could not receive gifts.`);
  const pending = round.projects.filter((p) => p.approved === false && !p.rejected);
  if (pending.length) lines.push(`${pending.length} ${pending.length === 1 ? "project was" : "projects were"} never approved (${list(pending.map((p) => p.name))}), so ${pending.length === 1 ? "it" : "they"} could not receive gifts.`);
  const quiet = approved.filter((p) => p.donations === 0n);
  if (quiet.length) lines.push(`${list(quiet.map((p) => p.name))} received no gifts.`);
  if (round.refund > 0n) lines.push(`${fmtGnot(round.refund)} of the pool was not matched and goes back to the pool contributors.`);
  return { headline, lines };
}

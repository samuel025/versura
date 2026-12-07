// Sponsor challenges and project updates (companion realms of Versura v4). Pure helpers, no DOM.
// Everything here is read from chain state; the limits mirror the realms (see r/versura_updates and r/versura_challenges).
import { parseGnot } from "./qf.js";

export const UPDATE_LIMITS = { milestone: 80, text: 600, link: 200 };
export const STATUSES = [["planned", "Planned"], ["in-progress", "In progress"], ["done", "Reported done"], ["dropped", "Dropped"], ["note", "Note"]];
export const statusLabel = (s) => (STATUSES.find(([k]) => k === s) || [0, "Note"])[1];

/** ChallengesJSON -> [{id, project, sponsor, bonus, minMatch, settled, met}] with BigInt amounts. */
export function parseChallenges(json) {
  const arr = JSON.parse(json);
  return arr.map((c) => ({ id: Number(c.id), project: Number(c.project), sponsor: String(c.sponsor), bonus: BigInt(c.bonus), minMatch: BigInt(c.minMatch), settled: c.settled === true, met: c.met === true }));
}

/** UpdatesJSON -> [{id, height, milestone, status, text, link}]; only https links are kept as links. */
export function parseUpdates(json) {
  return JSON.parse(json).map((u) => ({ id: Number(u.id), height: Number(u.height), milestone: String(u.milestone || ""), status: String(u.status || "note"), text: String(u.text || ""), link: /^https:\/\//.test(u.link || "") ? u.link : "" }));
}

/** Plain-words state of a challenge; `match` is that project's current or final match (BigInt) and `round` its round status. */
export function challengeState(c, match, roundStatus) {
  if (c.settled) return c.met ? "Paid to the project" : "Refunded to the sponsor";
  if (roundStatus === "Distributed") return match >= c.minMatch ? "Met. Waiting for someone to settle it" : "Not met. Waiting for someone to settle it";
  if (roundStatus === "Cancelled") return "Round cancelled. Settle to refund the sponsor";
  if (roundStatus === "Finalized") return "Waiting for the payout";
  return "Open: decided when the round is paid out";
}

/** Validate the "sponsor a project" form. Returns { ok, error, args, send }. */
export function validateChallenge({ projectId, bonus, minMatch }, round) {
  if (!round || round.status !== "Open") return { ok: false, error: "Challenges can only be created before the round is finalized." };
  if (!round.projects.some((p) => p.id === Number(projectId) && p.approved)) return { ok: false, error: "Choose an approved project." };
  const b = parseGnot(bonus), m = parseGnot(minMatch);
  if (b == null || b <= 0n) return { ok: false, error: "Enter a bonus like 1." };
  if (m == null || m <= 0n) return { ok: false, error: "Enter the match the project must reach, like 2." };
  return { ok: true, args: [round.id, Number(projectId), m.toString()], send: `${b}ugnot` };
}

/** Validate the "post an update" form against the realm's limits. */
export function validateUpdate({ milestone, status, text, link }) {
  if (!STATUSES.some(([k]) => k === status)) return { ok: false, error: "Choose a status." };
  if (status !== "note" && !milestone.trim()) return { ok: false, error: "Name the milestone, or choose Note." };
  if (milestone.length > UPDATE_LIMITS.milestone) return { ok: false, error: `The milestone is longer than ${UPDATE_LIMITS.milestone} characters.` };
  if (!text.trim() || text.length > UPDATE_LIMITS.text) return { ok: false, error: `Write an update of up to ${UPDATE_LIMITS.text} characters.` };
  if (link && (!/^https:\/\//.test(link) || link.length > UPDATE_LIMITS.link)) return { ok: false, error: `The link must start with https:// and be at most ${UPDATE_LIMITS.link} characters.` };
  return { ok: true, clean: { milestone: milestone.trim(), status, text: text.trim(), link: link.trim() } };
}

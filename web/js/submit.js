// "Submit your project": pure helpers. Nothing is stored or sent anywhere; the page only builds a message and
// a link that PRE-FILLS the organizer's Add-a-project form. Only the organizer can actually add a project.

export const LIMITS = { name: 80, desc: 400, contact: 80 };
export const ADDR = /^g1[a-z0-9]{38}$/;
const strip = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

/** sub: { name, desc, payout, contact, consent }. Returns { ok, errors: {field: message}, clean }. */
export function validateSubmission(sub, round = null) {
  const clean = { name: strip(sub.name), desc: strip(sub.desc), payout: String(sub.payout ?? "").trim(), contact: strip(sub.contact), consent: sub.consent === true };
  const errors = {};
  if (!clean.name) errors.name = "Give the project a name.";
  else if (clean.name.length > LIMITS.name) errors.name = `Keep the name to ${LIMITS.name} characters.`;
  if (clean.desc.length > LIMITS.desc) errors.desc = `Keep the description to ${LIMITS.desc} characters.`;
  if (!ADDR.test(clean.payout)) errors.payout = "The payout address should start with g1 and be 40 characters (lowercase letters and digits).";
  if (clean.contact.length > LIMITS.contact) errors.contact = `Keep the contact to ${LIMITS.contact} characters.`;
  if (!clean.consent) errors.consent = "Please confirm you control this address and agree to be listed.";
  if (round) {
    if (round.status !== "Open") errors.round = "That round is no longer open.";
    else if (round.projects.some((p) => p.payout === clean.payout)) errors.payout = "A project with this payout address is already in this round.";
  }
  return { ok: Object.keys(errors).length === 0, errors, clean };
}

/** Query string that carries a submission to the round page (values are re-validated on arrival). */
export function encodePrefill({ name, desc, payout }) {
  const q = new URLSearchParams();
  q.set("pn", strip(name).slice(0, LIMITS.name)); if (strip(desc)) q.set("pd", strip(desc).slice(0, LIMITS.desc)); q.set("pa", String(payout).trim());
  return q.toString();
}

/** Read a submission from a URLSearchParams. Returns null unless the payout address is well formed. Never trusts lengths or characters. */
export function decodePrefill(params) {
  const payout = String(params.get("pa") ?? "").trim(), name = strip(params.get("pn")).slice(0, LIMITS.name);
  if (!ADDR.test(payout) || !name) return null;
  return { name, desc: strip(params.get("pd")).slice(0, LIMITS.desc), payout };
}

/** The text the team sends to the organizer. `link` opens the organizer's pre-filled form. */
export function buildMessage({ round, sub, link }) {
  return [
    `Project submission for "${round.name}" (round #${round.id}${round.organizerName ? `, organizer ${round.organizerName}` : ""})`,
    "",
    `Project: ${sub.name}`,
    sub.desc ? `Description: ${sub.desc}` : "",
    `Payout address: ${sub.payout}`,
    sub.contact ? `Contact: ${sub.contact}` : "",
    "",
    "I confirm I control this payout address and agree to list this project in the round.",
    "",
    "Organizer: open this link while connected as the round's organizer to review and add it:",
    link,
  ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i < a.length - 1)).join("\n");
}

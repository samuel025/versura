import test from "node:test";
import assert from "node:assert/strict";
import { validateSubmission, encodePrefill, decodePrefill, buildMessage, LIMITS } from "../js/submit.js";

const ADDR = "g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96", good = { name: "  Lamp  Library ", desc: "Open nights.\n\n", payout: ADDR, contact: "@me#1", consent: true };

test("a good submission validates and is cleaned", () => {
  const v = validateSubmission(good); assert.equal(v.ok, true); assert.equal(v.clean.name, "Lamp Library"); assert.equal(v.clean.desc, "Open nights.");
});
test("each problem is reported on its own field", () => {
  const v = validateSubmission({ name: "", desc: "x".repeat(401), payout: "g1short", contact: "y".repeat(81), consent: false });
  assert.deepEqual(Object.keys(v.errors).sort(), ["consent", "contact", "desc", "name", "payout"]);
  assert.equal(validateSubmission({ ...good, payout: ADDR.toUpperCase() }).ok, false); // addresses are lowercase
  assert.equal(validateSubmission({ ...good, name: "n".repeat(LIMITS.name + 1) }).errors.name.includes("80"), true);
});
test("a round that is closed, or already lists the payout address, blocks the submission", () => {
  const round = { status: "Open", projects: [{ payout: ADDR }] };
  assert.ok(validateSubmission(good, round).errors.payout.includes("already"));
  assert.ok(validateSubmission(good, { status: "Finalized", projects: [] }).errors.round);
  assert.equal(validateSubmission(good, { status: "Open", projects: [] }).ok, true);
});
test("prefill round-trips, including awkward characters", () => {
  const sub = { name: "Café & <b>Co-op</b> 100%", desc: "A, B; C = D? yes/no #1", payout: ADDR };
  const back = decodePrefill(new URLSearchParams(encodePrefill(sub)));
  assert.equal(back.payout, ADDR); assert.equal(back.name, "Café & <b>Co-op</b> 100%"); assert.equal(back.desc, "A, B; C = D? yes/no #1");
});
test("prefill from a link is never trusted: bad address, missing name, huge or control-character values", () => {
  assert.equal(decodePrefill(new URLSearchParams("pn=X&pa=g1nope")), null);
  assert.equal(decodePrefill(new URLSearchParams(`pa=${ADDR}`)), null);
  const d = decodePrefill(new URLSearchParams({ pn: "a\u0000b\nc" + "z".repeat(500), pd: "q".repeat(5000), pa: ADDR }));
  assert.ok(d.name.length <= LIMITS.name && !/[\u0000-\u001f]/.test(d.name)); assert.ok(d.desc.length <= LIMITS.desc);
});
test("the message states the round, project, address, consent and the organizer link", () => {
  const m = buildMessage({ round: { id: 3, name: "Hack round", organizerName: "nym-orgone123" }, sub: validateSubmission(good).clean, link: "https://x.test/#/round/3?pn=a" });
  for (const part of ['"Hack round" (round #3, organizer nym-orgone123)', "Project: Lamp Library", "Description: Open nights.", `Payout address: ${ADDR}`, "Contact: @me#1", "I confirm I control this payout address", "https://x.test/#/round/3?pn=a"]) assert.ok(m.includes(part), part);
  assert.ok(!m.includes("\n\n\n"));
  const bare = buildMessage({ round: { id: 1, name: "R" }, sub: { name: "N", desc: "", payout: ADDR, contact: "" }, link: "L" });
  assert.ok(!bare.includes("Description:") && !bare.includes("Contact:") && !bare.includes("\n\n\n"));
});

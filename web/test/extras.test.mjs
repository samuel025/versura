import test from "node:test";
import assert from "node:assert/strict";
import { parseChallenges, parseUpdates, challengeState, validateChallenge, validateUpdate, statusLabel } from "../js/extras.js";

test("challenges parse with BigInt amounts", () => {
  const [c] = parseChallenges('[{"id":3,"project":1,"sponsor":"g1x","bonus":500000,"minMatch":2000000,"settled":true,"met":true}]');
  assert.equal(c.bonus, 500000n); assert.equal(c.minMatch, 2000000n); assert.equal(c.met, true);
  assert.deepEqual(parseChallenges("[]"), []);
});
test("updates keep only https links and label statuses", () => {
  const u = parseUpdates('[{"id":1,"height":9,"milestone":"m","status":"done","text":"t","link":"javascript:alert(1)"},{"id":2,"height":10,"milestone":"","status":"note","text":"t","link":"https://a.b"}]');
  assert.equal(u[0].link, ""); assert.equal(u[1].link, "https://a.b");
  assert.equal(statusLabel("done"), "Reported done"); assert.equal(statusLabel("weird"), "Note");
});
test("challenge state in plain words", () => {
  const c = { settled: false, met: false, minMatch: 2000000n };
  assert.match(challengeState(c, 0n, "Open"), /decided when the round is paid out/);
  assert.match(challengeState(c, 2000000n, "Distributed"), /^Met/);
  assert.match(challengeState(c, 1999999n, "Distributed"), /^Not met/);
  assert.equal(challengeState({ ...c, settled: true, met: true }, 0n, "Distributed"), "Paid to the project");
  assert.equal(challengeState({ ...c, settled: true, met: false }, 0n, "Distributed"), "Refunded to the sponsor");
});
test("challenge form: open round, approved project, positive amounts", () => {
  const round = { id: 4, status: "Open", projects: [{ id: 1, approved: true }, { id: 2, approved: false }] };
  assert.deepEqual(validateChallenge({ projectId: 1, bonus: "0.5", minMatch: "2" }, round), { ok: true, args: [4, 1, "2000000"], send: "500000ugnot" });
  assert.equal(validateChallenge({ projectId: 2, bonus: "1", minMatch: "1" }, round).ok, false);
  assert.equal(validateChallenge({ projectId: 1, bonus: "0", minMatch: "1" }, round).ok, false);
  assert.equal(validateChallenge({ projectId: 1, bonus: "1", minMatch: "" }, round).ok, false);
  assert.equal(validateChallenge({ projectId: 1, bonus: "1", minMatch: "1" }, { ...round, status: "Finalized" }).ok, false);
});
test("update form follows the realm's limits", () => {
  const ok = { milestone: "Print", status: "done", text: "Done.", link: "https://x.y" };
  assert.equal(validateUpdate(ok).ok, true);
  assert.equal(validateUpdate({ ...ok, status: "finished" }).ok, false);
  assert.equal(validateUpdate({ ...ok, milestone: "" }).ok, false);
  assert.equal(validateUpdate({ ...ok, milestone: "", status: "note" }).ok, true);
  assert.equal(validateUpdate({ ...ok, text: "x".repeat(601) }).ok, false);
  assert.equal(validateUpdate({ ...ok, link: "http://x.y" }).ok, false);
  assert.equal(validateUpdate({ ...ok, milestone: "m".repeat(81) }).ok, false);
});

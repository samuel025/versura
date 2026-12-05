import test from "node:test";
import assert from "node:assert/strict";
import { rankProjects } from "../js/advisor.js";
import { projectScore } from "../js/qf.js";
const G = 1_000_000n;
const mk = (id, name, gifts) => { const { s, d } = projectScore(gifts.map((g) => BigInt(g) * G)); return { id, name, s, d, donors: gifts.length }; };
const round = { pool: 50n * G, maxBps: 0n, min: G / 10n, cap: 5n * G };
const projects = [mk(1, "Crowd", [1, 1, 1, 1, 1]), mk(2, "Pair", [1, 1]), mk(3, "Lone", [5]), mk(4, "Empty", [])];

test("your gift adds most where it helps a project reach its second backer, and least where a crowd already shares the pool", () => {
  const rows = rankProjects({ ...round, projects, amount: 2n * G });
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  assert.ok(by.Lone.added > by.Crowd.added);
  assert.equal(rows[0].name, "Lone");
  assert.equal(by.Empty.added, 0n);
});
test("a second backer on a lone project is flagged correctly, an empty project needs a second backer", () => {
  const rows = Object.fromEntries(rankProjects({ ...round, projects, amount: 1n * G }).map((r) => [r.name, r]));
  assert.equal(rows.Lone.needsSecond, false); // 1 existing + you = 2 backers
  assert.equal(rows.Empty.needsSecond, true); // you would be the only backer
  assert.equal(rows.Empty.added, 0n);
});
test("per-person cap is respected using what the wallet already gave", () => {
  const rows = rankProjects({ ...round, projects, mine: { 1: 5n * G }, amount: 2n * G });
  assert.equal(rows.find((r) => r.id === 1).full, true);
});

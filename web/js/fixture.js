// SAMPLE DATA for design review only (?sample). It is fictional and never read from the chain.
// The app shows a permanent banner whenever this is in use.
import { projectScore, UGNOT } from "./qf.js";

const G = UGNOT;
const defs = [
  ["Open-source docs translator", "Machine-assisted translation of Gno docs into more languages.", [1, 1, 2, 1, 3, 1, 2, 1, 1, 2, 1, 1]],
  ["Realm test toolkit", "Fixtures and helpers that make realm tests shorter to write.", [2, 3, 1, 2, 1, 2, 1, 1]],
  ["Tiny block explorer", "A lightweight explorer for realm pages and events.", [1, 1, 1, 2, 1]],
  ["Gas profiler", "Shows where a realm call spends its gas.", [5, 4, 3]],
  ["Starter templates", "Copy-paste realm templates with filetests included.", [1, 1, 1, 1, 1, 1, 2, 1, 1]],
  ["Whale-funded experiment", "One generous backer.", [5]],
];

export function sampleRound() {
  const projects = defs.map(([name, description, gifts], i) => {
    const totals = gifts.map((g) => BigInt(g) * G);
    const { s, d } = projectScore(totals);
    return {
      id: i + 1, name, description, payout: "g1sample" + "0".repeat(32) + String(i).padStart(1, "0"),
      donors: totals.length, donations: d, score: s, match: 0n, s, d,
    };
  });
  return {
    id: 1, name: "Sample round", status: "Open", organizer: "g1sample" + "0".repeat(33),
    endHeight: 5000, pool: 400n * G, minDonation: G / 10n, perDonorCap: 5n * G, maxMatchBps: 0n,
    demo: true, donors: 35, totalDonated: projects.reduce((a, p) => a + p.d, 0n), refund: 0n,
    estimate: true, refundPaid: false, paidProjects: 0, projects,
  };
}
export const sampleTip = () => ({ height: 4000, secPerBlock: 3, chainId: "sample" });

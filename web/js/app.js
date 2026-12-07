import { CONFIG, COSTS } from "./config.js";
import { getChallenges, getUpdates, roundCount, getRound, getTip, donorTotal, hasName, donorWeight, isCurator, getRounds, projectDonors, getDue, getBalance } from "./chain.js";
import { hasWallet, connect, disconnect, onAccount, getAddress, callRealm, explain } from "./wallet.js";
import {
  fmtGnot, parseGnot, allocate, excess, proportional, projectScore,
  checkDonation, previewDonation, UGNOT,
} from "./qf.js";
import { iconGive, iconCrowd, iconCheck, logoMark, emptyArt } from "./art.js";
import { sampleRound, sampleTip } from "./fixture.js";
import { rankProjects } from "./advisor.js";
import { verifyRound } from "./verify.js";
import { planRound } from "./plan.js";
import { receiptText } from "./receipt.js";
import { outcomeSummary } from "./summary.js";
import { statusLabel, STATUSES, UPDATE_LIMITS, challengeState, validateChallenge, validateUpdate } from "./extras.js";
import { SCENARIOS, sybilScenario, runScenario, POOL, whaleScenario, newcomersScenario } from "./lab.js";
import { METHODS, compareMechanisms } from "./compare.js";
import { impactReport, reportText } from "./report.js";
import { docsView } from "./docs.js";
import { validateSubmission, encodePrefill, decodePrefill, buildMessage, LIMITS } from "./submit.js";
import { findClusters, clusterImpact } from "./audit.js";
import { enhance, snapshot, initGlobal, burst, demoSection } from "./motion.js";

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const REALM_VER = Number(/\/v(\d+)$/.exec(CONFIG.realm)?.[1] ?? 0);
const CAN_OPEN = REALM_VER >= 2;  // v2+: rounds can allow open submissions
const CAN_PART = REALM_VER >= 4;  // v4: participants-only rounds, project approval, co-curators
const CAN_ALLOW = REALM_VER >= 3; // v3: rounds can down-weight unlisted wallets (organizer allowlist)
const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "");
const app = $("#app");

const isStatic = (r) => r?.name === "how" || r?.name === "lab" || r?.name === "docs" || r?.name === "plan";
const state = { round: null, tip: null, count: 0, loading: true, error: "", route: null, me: "", name: "", fresh: true, sig: "", audit: null, mine: null, all: null, advice: null, verify: null, mech: null, report: null, donorCache: null, myW: null, sub: { roundId: null, name: "", desc: "", payout: "", contact: "", consent: false, errors: {}, out: null }, prefill: null };

/* ---------- data ---------- */
async function loadRound(id) {
  if (CONFIG.sample) return { round: sampleRound(), tip: sampleTip(), count: 1 };
  const [tip, count] = await Promise.all([getTip(), roundCount()]);
  const featured = !id;
  if (!id) id = count;
  if (!id || id < 1) return { round: null, tip, count };
  let round = await getRound(id);
  // With no round asked for, do not feature a cancelled one if an earlier round is not.
  while (featured && round.status === "Cancelled" && id > 1) { const earlier = await getRound(--id); if (earlier.status !== "Cancelled") round = earlier; }
  const [challenges, ...ups] = await Promise.all([getChallenges(id), ...round.projects.map((p) => (round.status === "Distributed" && p.donations > 0n ? getUpdates(id, p.id) : Promise.resolve([])))]);
  round.challenges = challenges; round.projects.forEach((p, i) => { p.updates = ups[i]; });
  round.due = await getDue(round, state.me).catch(() => null);
  return { round, tip, count };
}

function sorted(round) {
  const ex = round.projects.map((p) => excess(p.s, p.d));
  const est = round.status === "Open" ? allocate(round.pool, ex, round.maxMatchBps).matches : round.projects.map((p) => p.match);
  return round.projects.map((p, i) => ({ ...p, est: est[i] })).sort((a, b) => (b.est > a.est ? 1 : b.est < a.est ? -1 : a.id - b.id));
}

/** "about 8 minutes", "about 2 days": nobody thinks in blocks. */
function span(blocks, tip) {
  const sec = blocks * (tip?.secPerBlock || 5);
  const [n, unit] = sec >= 172800 ? [sec / 86400, "day"] : sec >= 5400 ? [sec / 3600, "hour"] : [sec / 60, "minute"];
  const v = Math.max(1, Math.round(n));
  return `about ${v} ${unit}${v === 1 ? "" : "s"}`;
}

function timeLeft(round, tip) {
  const blocks = round.endHeight - tip.height;
  if (blocks <= 0) return null;
  const sec = blocks * tip.secPerBlock;
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.max(1, Math.round((sec % 3600) / 60));
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

function phase(round, tip) {
  const left = timeLeft(round, tip);
  if (round.status === "Open" && !left && tip.height < round.endHeight + (round.reviewBlocks ?? 0)) return { key: "review", label: `Being checked · ${span(round.endHeight + round.reviewBlocks - tip.height, tip)} left` };
  if (round.status === "Open") return left ? { key: "open", label: `Open · ends in ~${left}` } : { key: "ended", label: "Ended · ready to count" };
  if (round.status === "Finalized") return { key: "final", label: "Counted · ready to pay out" };
  if (round.status === "Cancelled") return { key: "cancelled", label: "Cancelled · you can take your money back" };
  return { key: "done", label: "Finished and paid" };
}

const gk = (func, args, send) =>
  `gnokey maketx call -pkgpath ${CONFIG.realm} -func ${func} ${args.map((a) => `-args ${a}`).join(" ")} ${send ? `-send ${send} ` : ""}` +
  `-gas-fee 1000000ugnot -gas-wanted 100000000 -broadcast -chainid ${CONFIG.chainId} -remote ${CONFIG.rpc.replace(/^https?:\/\//, "")}:443 <YOUR_KEY>`;

/* ---------- shared pieces ---------- */
const demoBanner = (r) => (r && r.demo ? `<div class="demo-note" role="note"><strong>Demo round seeded by the project author. Not organic usage.</strong></div>` : "");

function header() {
  const a = state.me;
  return `
  <header class="site-header"><div class="wrap bar-row">
    <a class="brand" href="#/" aria-label="Versura home">${logoMark()}<span>Versura</span></a>
    <nav class="nav" aria-label="Main">
      <a href="#/rounds" data-nav="rounds">Rounds</a>
      <a href="#/submit" data-nav="submit">Submit</a>
      <a href="#/new" data-nav="new">Start a round</a>
      <a href="#/how" data-nav="how">How it works</a>
      <a href="#/me" data-nav="me">My gifts</a>
    </nav>
    <button class="btn btn-primary btn-sm" data-action="${a ? "wallet-menu" : "connect"}">${a ? `<span class="dot"></span>${esc(state.name || short(a))}` : "Connect wallet"}</button>
  </div></header>
  ${CONFIG.sample ? `<div class="sample-note" role="alert"><strong>Sample data.</strong> This view shows fictional numbers for design review. It is not read from the chain. <a href="${location.pathname}">Show live data</a></div>` : ""}`;
}

function footer() {
  return `
  <footer class="site-footer"><div class="wrap">
    <div class="foot-grid">
      <div><a class="brand" href="#/">${logoMark(28)}<span>Versura</span></a>
        <p class="muted small">Quadratic funding for Gno public goods. The matching is computed and paid on-chain, so anyone can recompute it. Built for the Gnome Tavern hackathon.</p></div>
      <div><h4>Product</h4><a href="#/">Current round</a><a href="#/submit">Submit a project</a><a href="#/plan">Round planner</a><a href="#/how">How it works</a><a href="#/docs">Docs</a><a href="#/lab">Fairness Lab</a><a href="${esc(CONFIG.faucet)}" target="_blank" rel="noopener">Testnet faucet</a></div>
      <div><h4>Verify</h4><a href="${esc(CONFIG.explorer)}/r/${esc(CONFIG.realm.replace("gno.land/r/", ""))}" target="_blank" rel="noopener">Realm page on Onyx</a>
        ${CONFIG.repo ? `<a href="${esc(CONFIG.repo)}" target="_blank" rel="noopener">Source code</a>` : ""}<a href="#/how">Limits we state openly</a></div>
    </div>
    <p class="fine">Versura is Sybil <em>mitigation</em>, not Sybil resistance: a registered name is not proof of one human, and collusion is not detected. Testnet GNOT has no monetary value.</p>
  </div></footer>`;
}

function stat(label, value) { return `<div class="stat"><div class="stat-v">${value}</div><div class="stat-l">${esc(label)}</div></div>`; }

function bar(p, max) {
  const pct = max > 0n ? Number((p.est * 1000n) / max) / 10 : 0;
  return `<div class="meter" role="img" aria-label="Estimated match ${esc(fmtGnot(p.est))}"><span style="width:${Math.max(pct, p.est > 0n ? 3 : 0)}%"></span></div>`;
}

function pendingBlock(round, p) {
  const need = round.approvalsNeeded, mine = state.me && (state.me === p.submitter || state.me === p.payout);
  const can = isStaff(round) && !mine;
  return `<p class="card-hint"><b>Pending approval:</b> ${p.approvals} of ${need}. It can receive gifts once approved.</p>${can ? `<button class="btn btn-primary btn-block" data-action="approve" data-project="${p.id}">Approve this project</button>` : ""}`;
}
// Take-back buttons for the connected wallet: pool share, cancelled gifts and submission bonds.
function dueBars(round) {
  const d = round.due; if (!d) return "";
  const bar = (title, note, action, label, pid) => `<div class="action-bar"><div><b>${esc(title)}</b><span>${esc(note)}</span></div><button class="btn btn-primary" data-action="${action}"${pid ? ` data-project="${pid}"` : ""}>${label}</button></div>`;
  const name = (id) => round.projects.find((p) => p.id === id)?.name ?? `Project ${id}`;
  return (d.pool > 0n ? bar(`Your pool money: ${fmtGnot(d.pool)}`, "Your share of the pool money that was not used.", "refund", "Take it back") : "")
    + d.gifts.map(([id, v]) => bar(`Your gift to ${name(id)}: ${fmtGnot(v)}`, "The round was cancelled.", "claim-gift", "Take it back", id)).join("")
    + d.bonds.map(([id, v]) => bar(`Your submission bond: ${fmtGnot(v)}`, `Locked when you submitted ${name(id)}.`, "claim-bond", "Claim bond", id)).join("");
}
function staffButtons(round, p) {
  if (round.status !== "Open" || p.rejected || p.donations > 0n || !isStaff(round)) return "";
  return `<button class="btn btn-ghost-light btn-block" data-action="reject" data-project="${p.id}">Reject this project</button>`;
}
// Review window: a one-line summary; wallet addresses and reasons sit behind "Show".
function reviewPanel(round, key) {
  const cuts = round.cuts ?? [];
  if (!round.reviewBlocks && !cuts.length) return "";
  const mine = cuts.find((c) => c.donor === state.me);
  const list = cuts.map((c) => `<li><code>${esc(short(c.donor))}</code> now counts at ${pct(c.to)} (was ${pct(c.from)}). ${esc(c.reason)}${c.reply ? `<br><span class="muted">Their reply: ${esc(c.reply)}</span>` : ""}</li>`).join("");
  const summary = cuts.length ? `<b>${cuts.length} ${cuts.length === 1 ? "wallet was" : "wallets were"} marked as doubtful</b> and count less when the pool is shared. Their gifts still reached the projects in full.`
    : `After giving closes, the round’s reviewers have ${span(round.reviewBlocks, state.tip)} to stop doubtful wallets from steering the pool. Gifts always reach the projects in full.`;
  const form = key === "review" && isStaff(round) ? `<form class="stack-form" data-form="reduce-weight"><input class="input mono" name="donor" placeholder="Wallet address (g1…)" required pattern="g1[a-z0-9]{38}" aria-label="Wallet address">
      <select class="input" name="bps" aria-label="How much it should count"><option value="0">Do not count it</option><option value="2500">Count a quarter</option><option value="5000">Count half</option></select>
      <input class="input" name="reason" maxlength="200" required placeholder="Why? (everyone can read this, forever)" aria-label="Reason"><button class="btn btn-primary btn-sm">Vote</button><small class="muted">Two reviewers must agree.</small></form>` : "";
  const reply = mine && !mine.reply ? `<form class="inline-form" data-form="reply-cut"><input class="input" name="reply" maxlength="200" required placeholder="Your wallet was marked. Reply (public)" aria-label="Your reply"><button class="btn btn-primary btn-sm">Reply</button></form>` : "";
  return `<section class="card-white tool"><div><h3>Fairness check</h3><p class="muted small">${summary}</p>${list ? fold("Which wallets, and why", `<div><ul>${list}</ul></div>`, "cuts") : ""}</div>${form}${reply}</section>`;
}
function projectCard(round, p, max, open) {
  const label = round.status === "Open" ? "Extra from the pool (so far)" : "Extra from the pool";
  return `
  <article class="card-navy project" data-project="${p.id}">
    <h3>${esc(p.name)}</h3>
    <p class="desc">${esc(p.description) || "&nbsp;"}</p>
    <div class="kv"><div><b>${p.donors}</b><span>${p.donors === 1 ? "backer" : "backers"}</span></div><div><b>${esc(fmtGnot(p.donations, { unit: false }))}</b><span>GNOT given</span></div></div>
    <div class="match"><div class="match-top"><span>${label}</span><b>${esc(fmtGnot(p.est))}</b></div>${bar(p, max)}</div>
    ${open && p.donors < 2 ? `<p class="card-hint">${p.donors === 0 ? "No one yet. It takes two different people to unlock money from the pool." : "One more person unlocks money from the pool."}</p>` : ""}
    ${p.rejected ? `<p class="card-hint"><b>Rejected by the curators.</b> It cannot receive gifts.</p>` : round.status === "Cancelled" ? `<p class="card-hint">The round was cancelled.</p>` : open && p.approved === false ? pendingBlock(round, p) : open ? `<button class="btn btn-primary btn-block" data-action="donate" data-project="${p.id}">Back this project</button>`
           : round.status === "Open" ? `<p class="card-hint">Giving has closed. Results come after the round is finalized.</p>` : `<a class="btn btn-ghost-light btn-block" href="#/round/${round.id}/results">See result</a>`}${staffButtons(round, p)}
  </article>`;
}

function liveCard(round, tip) {
  const ph = phase(round, tip), list = sorted(round).slice(0, 3), max = list[0]?.est ?? 0n;
  return `
  <div class="live-card" aria-label="Live round">
    <div class="live-top"><span class="pill pill-live"><i></i>${esc(ph.key === "open" ? "Live" : ph.key === "done" ? "Finished" : "Round")}</span><span class="muted small">${esc(round.name)}</span></div>
    <div class="live-label">Shared pool</div>
    <div class="live-num">${esc(fmtGnot(round.pool, { unit: false }))}<small> GNOT</small></div>
    <div class="live-sub">${esc(ph.label)}</div>
    <ul class="live-list">${list.map((p) => `<li><span>${esc(p.name)}</span>${bar(p, max)}</li>`).join("") || `<li class="muted small">No projects yet.</li>`}</ul>
    <div class="live-foot"><b>${round.projects.reduce((a, p) => a + p.donors, 0)}</b> backers across <b>${round.projects.length}</b> projects</div>
  </div>`;
}

const faq = [
  ["Why does my project with many small gifts beat one with a big gift?", "Matching is based on how many different people back a project, not how much money each gave. Ten people giving 1 GNOT show broader support than one person giving 10 GNOT, so the first earns the match."],
  ["Can someone cheat by splitting a gift across several names?", "They can raise a project's weight, and we say so openly. A registered name, a minimum gift and a per-person cap raise the cost of fake accounts, which is Sybil mitigation, not a cure. Everything is public, so anyone can audit a round."],
  ["Why does my project show a match of 0?", "A project earns a match only when at least two different people back it. Matching rewards how many people give, so one backer, even with a large gift, adds nothing to the match. The gift itself still reaches the project in full. Ask a friend to back it too."],
  ["Why is there a limit on how much I can give?", "Each round sets the most one person can give to one project. It stops a single wallet from swinging the result, which is the point of quadratic funding. The organizer picks the limit when the round starts."],
  ["Where does my money go?", "Gifts are held by the Versura realm on-chain. When the round ends, anyone can finalize it and pay out: each project receives its gifts plus its match. Unused matching pool goes back to the organizer."],
  ["What does it cost to give?", `About ${COSTS.gasGnot} GNOT in network fees, plus a refundable storage deposit of roughly ${COSTS.storageGnot} GNOT the first time you back a project (measured on a local network, approximate).`],
  ["Is this real money?", "No. This is a testnet: GNOT here has no monetary value. The rounds you see are demos seeded by the project author with invented projects, and they are labeled that way. The mechanism and the code are real, which is what you can check."],
  ["Why use this instead of just sending money to a project?", "A direct gift only counts as much as its size. Here, a shared matching pool adds to projects with broad support, so many small gifts together can outweigh one large one. You also get a public record you can recompute, which a plain transfer does not give you."],
  ["How do I get my project into a round?", "Open Submit a project, choose the round, and fill in your project name, a short description and the address that should receive the money. The page prepares a message and a link for the organizer, who reviews it and adds your project. Nothing is added automatically and Versura stores nothing about you."],
  ["Who can start a round?", "Anyone with a registered name. You put up the matching pool, write what the round funds, set the minimum gift and the per-person limit, and list projects with payout addresses. The rules are fixed once the round starts, and unused pool is returned to you at the end."],
  ["Can I check that a payout was fair?", "Yes. Open Verify on any round: your browser reads every donor's total from the chain and recomputes scores, matches, the refund and the books. There is also a one-line command that does the same without this website."],
  ["Do I need a name?", "Yes. Giving requires a name registered in the Gno user registry. It is free and takes one transaction; the app can do it for you."],
];
const faqHtml = () => `<div class="faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>`;

/* ---------- pages ---------- */
function skeleton() { return `<main class="wrap section"><div class="skeleton" style="height:320px"></div><div class="grid3" style="margin-top:28px">${"<div class=skeleton style='height:300px'></div>".repeat(3)}</div></main>`; }

function errorView(msg) {
  return `<main class="wrap section center"><div class="empty">${emptyArt()}<h2>We couldn’t reach the network</h2>
  <p class="muted">${esc(msg)}</p><button class="btn btn-primary" data-action="retry">Try again</button></div></main>`;
}

const NS = CONFIG.realm.split("/")[2];
const exp = (path) => `${esc(CONFIG.explorer)}/r/${esc(path)}`;

function whySection(round) {
  const card = (ico, h, body, extra = "") => `<div class="card-white why-card"><div class="why-ico" aria-hidden="true">${ico}</div><h3>${h}</h3><p>${body}</p>${extra}</div>`;
  return `<section class="wrap section why"><div class="center narrow"><span class="pill">Why Versura</span><h2>Funding that rewards who is <i>behind</i> a project, not who is loudest.</h2>
    <p class="lead">Public goods are usually funded by whoever has the biggest wallet, or by a small group behind closed doors. Versura lets many people decide, and lets anyone check the result.</p></div>
    <div class="why-grid">
      ${card("＋", "Your gift is amplified", "The shared pool adds money to projects that several people gave to. In our demo round, two projects with two backers each received 2.5 GNOT from the pool, and a third got nothing after reviewers stopped counting its three backers (a staged example).", `<a class="link small" href="#/round/${CONFIG.showcase}/results">See that round →</a><span class="tag">demo round, author-controlled wallets</span>`)}
      ${card("◎", "Breadth beats big checks", "One large gift can’t buy the pool. The square-root rule and a per-person limit mean support from many people counts for more than one deep pocket.")}
      ${card("⚖", "No committee, no black box", "Rules are fixed when a round starts. Funds sit in a Gno realm, payouts are computed by code, and anyone can finalize and pay out when it ends.")}
      ${card("✓", "Check every payout", "Open Verify and your browser recomputes the whole round from chain data: every donor total, score, match, the refund, and the books to the last unit.", `<a class="link small" href="#/verify/${round.id}">Verify this round →</a>`)}
      ${card("⚔", "Stress-tested in the open", "The Fairness Lab attacks the mechanism with Sybil wallets, whales and colluding friends, and shows what holds and what doesn’t. We would rather you see the limits first.", `<a class="link small" href="#/lab">Try to cheat it →</a>`)}
      ${card("⌘", "Built to be reused", "The matching math is a pure package any Gno realm can import. A second realm already does, and there is a starter kit with cross-checked test vectors.", `<a class="link small" href="#/docs/build">Starter kit and docs →</a>`)}
    </div></section>`;
}

function compareSection() {
  const row = (a, b, c, d) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td><td class="us">${d}</td></tr>`;
  return `<section class="wrap section narrow"><div class="center"><h2>Where Versura fits</h2><p class="lead">Compared with the usual ways of funding public goods.</p></div>
    <div class="cmp-wrap"><table class="cmp"><thead><tr><th></th><th>Direct gifts</th><th>Committee grants</th><th class="us">Versura</th></tr></thead><tbody>
      ${row("Who decides?", "Whoever gives most", "A small group", "Every backer, weighted by breadth")}
      ${row("Can one wallet dominate?", "Yes", "Depends on the committee", "Limited by a per-person cap and the square-root rule")}
      ${row("Can you check the payout?", "Only your own transfer", "Rarely", "Yes: recompute it from public data")}
      ${row("Biggest weakness", "Rewards size, not support", "Slow and opaque", "Fake wallets can inflate breadth: mitigated, not solved")}
    </tbody></table></div></section>`;
}

function proofSection(round) {
  const link = (h, t, href, ext = true) => `<a class="card-white proof" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ""}><b>${h}</b><span>${t}</span></a>`;
  return `<section class="band-sky"><div class="wrap section"><h2 class="center">Proof, not promises</h2>
    <div class="grid4 proofs">
      ${CONFIG.showcase >= 1 ? link("A round, paid out", "Create, give, finalize, distribute: on Onyx, with the transaction record.", `${exp(`${NS}/versura/v5:round/${CONFIG.showcase}/results`)}`) : ""}
      ${link("Recompute it yourself", "Every check, step by step, in your browser or one command.", `#/verify/${round.id}`, false)}
      ${link("A second realm, same engine", "An independent realm that settles a round with the shared math.", `${exp(`${NS}/grants:round/1`)}`)}
      ${link("Docs and deployments", "How it works, every function, and the realms on Onyx.", "#/docs/reference", false)}
    </div>
    <div class="card-white honest"><h3>What we don’t claim</h3><ul>
      <li>This is a <b>testnet</b>: GNOT here has no monetary value.</li>
      <li>The rounds you see are <b>demos seeded by the project author</b> with invented projects. They are not organic usage and are labeled that way.</li>
      <li>Versura offers <b>Sybil mitigation, not Sybil resistance</b>: a registered name is not proof of one human, and a determined attacker can still inflate breadth. The Fairness Lab shows exactly how.</li>
      <li>Counts of donors are counts of <b>wallets</b>, not people.</li></ul></div>
    </div></section>`;
}

function tryBand(round) {
  const open = phase(round, state.tip).key === "open";
  return `<section class="wrap section try"><div class="card-navy try-card"><div><h2>Try it in two minutes</h2>
    <ol><li>Get free testnet GNOT from the <a class="link" href="${esc(CONFIG.faucet)}" target="_blank" rel="noopener">faucet</a>.</li><li>Connect the Adena wallet (the app registers your free name in one click).</li><li>Back a project and watch the match update.</li></ol></div>
    <div class="cta-col"><a class="btn btn-primary btn-lg" href="#/round/${round.id}">${open ? "Back a project" : "See the round"}</a><a class="btn btn-ghost btn-lg" href="#/new">Start a round</a></div></div></section>`;
}

function homeView() {
  const { round, tip } = state;
  if (!round) {
    return `<main class="wrap section center"><div class="empty">${emptyArt()}<h2>No round is open yet</h2>
    <p class="muted">Rounds appear here as soon as an organizer opens one. Read how matching works while you wait.</p><a class="btn btn-primary" href="#/how">How it works</a></div></main>`;
  }
  const ph = phase(round, tip), ps = sorted(round), max = ps[0]?.est ?? 0n, open = ph.key === "open";
  const backers = round.projects.reduce((a, p) => a + p.donors, 0);
  return `
  <main>
    <section class="hero"><canvas class="hero-canvas" aria-hidden="true"></canvas>
      <div class="wrap hero-grid">
        <div class="hero-copy">
          <span class="pill"><span class="dot-sm"></span>Community funding for Gno projects</span>
          <h1>Many small gifts beat one big check.</h1>
          <p class="lead">Give a little to a project you like. A shared pool adds more, based on <b>how many people</b> gave, not how much.</p>
          <div class="cta-row">
            <a class="btn btn-primary btn-lg" href="#/round/${round.id}">${open ? "Back a project" : "See the round"}</a>
            <a class="btn btn-ghost btn-lg" href="#/how">How it works</a>
          </div>
          <p class="fine-left">${esc(ph.label)}</p>
        </div>
        <div class="hero-float">${liveCard(round, tip)}</div>
      </div>
      <a class="scroll-cue" href="#/" data-action="scroll-down" aria-label="Scroll to the projects"><span></span></a>
    </section>
    ${round.demo ? `<div class="wrap">${demoBanner(round)}</div>` : ""}
    <section class="band-cream"><div class="wrap stats">
      ${stat("in the shared pool", esc(fmtGnot(round.pool)))}${stat("backers", backers)}${stat("projects", round.projects.length)}${stat("given so far", esc(fmtGnot(round.totalDonated)))}
    </div></section>
    <section class="wrap section">
      <div class="section-head"><h2>${esc(round.name)}</h2><a class="link" href="#/round/${round.id}">All ${round.projects.length} projects →</a></div>
      ${ps.length ? `<div class="grid3">${ps.slice(0, 6).map((p) => projectCard(round, p, max, open)).join("")}</div>` : `<div class="empty small">${emptyArt()}<p class="muted">The organizer hasn’t added projects yet.</p></div>`}
    </section>
    ${demoSection()}
    <section class="band-sky"><div class="wrap section">
      <h2 class="center">How it works</h2>
      <div class="grid3 steps">
        <div class="card-navy step"><div class="ico">${iconGive()}</div><h3>1 · Give a little</h3><p>Pick a project and give any amount, even a small one.</p></div>
        <div class="card-navy step"><div class="ico">${iconCrowd()}</div><h3>2 · More people, more money</h3><p>The shared pool goes mostly to projects that many people gave to.</p></div>
        <div class="card-navy step"><div class="ico">${iconCheck()}</div><h3>3 · Everyone can check it</h3><p>The rules and every payment are public. Nobody can quietly change the result.</p></div>
      </div>
    </div></section>
    <section class="wrap section narrow center"><p class="muted">Testnet demo: the money here has no real value, and demo rounds are labelled. <a class="link" href="#/how">The details, limits and proof →</a></p></section>
    <section class="wrap section narrow"><h2 class="center">Questions, answered plainly</h2>${faqHtml()}</section>
    ${tryBand(round)}
  </main>`;
}

function roundView() {
  const { round, tip } = state;
  if (!round) return errorView("That round doesn’t exist yet.");
  const ph = phase(round, tip), ps = sorted(round), max = ps[0]?.est ?? 0n, open = ph.key === "open";
  const cap = round.maxMatchBps > 0n ? ` · one project gets at most ${Number(round.maxMatchBps) / 100}% of the pool` : "";
  let action = "";
  if (ph.key === "ended") action = `<div class="action-bar"><div><b>Giving has closed.</b><span>Anyone can count the result.</span></div><button class="btn btn-primary" data-action="finalize">Count the result</button></div>`;
  else if (ph.key === "final") action = `<div class="action-bar"><div><b>The result is counted.</b><span>Anyone can send the money to the projects. ${round.paidProjects}/${round.projects.length} paid.</span></div><button class="btn btn-primary" data-action="distribute">Pay out projects</button></div>`;
  action += dueBars(round) + reviewPanel(round, ph.key);
  return `
  <main class="wrap section">
    <a class="back" href="#/">← Home</a>
    <div class="round-head">
      <div><span class="pill ${open ? "pill-live" : ""}">${open ? "<i></i>" : ""}${esc(ph.label)}</span><h1 class="h-md">${esc(round.name)}</h1>
        <p class="muted">Give ${esc(fmtGnot(round.minDonation))} to ${esc(fmtGnot(round.perDonorCap))} per project${esc(cap)}.</p>${open ? `<p class="fine-left"><a class="link" href="#/submit/${round.id}">${round.openSubmissions ? "Add your project to this round →" : "Have a project? Submit it to this round →"}</a></p>` : ""}</div>
      <div class="round-stats">${stat("shared pool", esc(fmtGnot(round.pool)))}${stat("given so far", esc(fmtGnot(round.totalDonated)))}${stat("projects", round.projects.length)}</div>
    </div>
    ${demoBanner(round)}${open ? startSteps() : ""}${outcomeCard(round)}${roundDesc(round)}${round.demo ? "" : vetNote}${open ? partBanner(round) + allowlistBanner(round) : fold("How this round decides who counts", partBanner(round) + allowlistBanner(round), "rules")}${action}
    ${ps.length ? `<div class="grid3">${ps.map((p) => projectCard(round, p, max, open)).join("")}</div>` : `<div class="empty">${emptyArt()}<p class="muted">No projects have been added yet.</p></div>`}
    ${/* people come for the projects; tools follow, folded for anyone not running the round */ ""}
    ${isStaff(round) ? organizerTools(round, open) : ""}
    ${fold("Not sure where to give?", advisorPanel(round, open), "advice")}
    ${isStaff(round) ? "" : fold("Add a project, or add money to the pool", organizerTools(round, open), "tools")}
    ${open ? extrasSection(round) : ""}
    <p class="fine-left" style="margin-top:20px">${round.status === "Cancelled" ? "The pool is not shared out in a cancelled round." : "Amounts from the pool change as people give. They are final when the round is counted."} ${round.status !== "Open" && round.status !== "Cancelled" ? `<a class="link" href="#/round/${round.id}/results">See the results →</a>` : ""}</p>
    ${round.status === "Cancelled" && round.challenges?.length ? extrasSection(round) : ""}
    ${fold("For the curious: who gave to the same projects?", auditPanel(), "audit")}
  </main>`;
}

/* ---------- page structure helpers ---------- */
/** A collapsed group for secondary material. Its open state survives re-renders. */
function fold(title, inner, key) {
  if (!inner || !inner.trim()) return "";
  return `<details class="fold" data-fold="${key}" ${state.folds?.[key] ? "open" : ""}><summary>${esc(title)}</summary>${inner}</details>`;
}
document.addEventListener("toggle", (ev) => { const d = ev.target; if (d?.dataset?.fold) { state.folds = { ...(state.folds || {}), [d.dataset.fold]: d.open }; } }, true);
/** What happened in a finished round, in plain words, with the way to the results. */
function outcomeCard(round, onResults = false) {
  const s = outcomeSummary(round); if (!s) return "";
  return `<section class="outcome card-white"><h3>What happened</h3><p class="outcome-head">${esc(s.headline)}</p>
    <ul>${s.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
    ${onResults ? "" : `<a class="btn btn-primary" href="#/round/${round.id}/results">See the results and sponsor bonuses${CONFIG.updatesRealm ? " and project updates" : ""} →</a>`}</section>`;
}

/* ---------- sponsor challenges and project updates (companion realms) ---------- */
function extrasSection(round) {
  if (CONFIG.sample) return "";
  const byId = new Map(round.projects.map((p) => [p.id, p]));
  const ch = round.challenges || [];
  const me = state.me, done = round.status === "Distributed" || round.status === "Cancelled"; // a cancelled round refunds the sponsor
  const rows = ch.map((c) => { const p = byId.get(c.project);
    return `<li><b>${esc(fmtGnot(c.bonus))}</b> for <b>${esc(p?.name ?? "Project " + c.project)}</b> if its final match reaches ${esc(fmtGnot(c.minMatch))}. <span class="tag">${esc(challengeState(c, p?.match ?? 0n, round.status))}</span>${done && !c.settled ? ` <button class="btn btn-ghost btn-sm" data-action="settle" data-id="${c.id}">Settle</button>` : ""}</li>`; }).join("");
  const approved = round.projects.filter((p) => p.approved);
  const sponsor = round.status === "Open" && approved.length ? `<form class="inline-form" data-form="sponsor" style="margin-top:12px">
      <select class="input" name="project" aria-label="Project">${approved.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select>
      <input class="input" name="bonus" inputmode="decimal" value="1" aria-label="Bonus in GNOT" style="max-width:90px"><span class="muted small">GNOT bonus if its match reaches</span>
      <input class="input" name="minMatch" inputmode="decimal" value="2" aria-label="Match threshold in GNOT" style="max-width:90px"><span class="muted small">GNOT</span>
      <button class="btn btn-primary btn-sm" ${me ? "" : 'data-action="connect" type="button"'}>${me ? "Sponsor this project" : "Connect wallet"}</button></form>` : "";
  const chBlock = rows || sponsor ? `<section class="card-white extras"><h3>Sponsor challenges</h3>
    <p class="muted small">A sponsor locks a bonus behind one project. After the round is paid out (or cancelled, which refunds the sponsor), anyone can settle it: the bonus goes to the project if its final match reached the threshold, and otherwise comes back to the sponsor in full. The match already counts backers by this round’s rules, so it is not a head count. Nothing can move the bonus any other way.</p>
    ${rows ? `<ul class="plain-list">${rows}</ul>` : `<p class="muted small">No challenges yet.</p>`}${sponsor}</section>` : "";
  const withUpdates = round.projects.filter((p) => (p.updates || []).length);
  const mine = CONFIG.updatesRealm && round.status === "Distributed" && me ? round.projects.filter((p) => p.donations > 0n && p.payout === me) : [];
  const post = mine.length ? `<form class="update-form" data-form="post-update"><h4>Post an update as ${esc(mine.length === 1 ? mine[0].name : "your project")}</h4>
      ${mine.length > 1 ? `<select class="input" name="project">${mine.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select>` : `<input type="hidden" name="project" value="${mine[0].id}">`}
      <input class="input" name="milestone" maxlength="${UPDATE_LIMITS.milestone}" placeholder="Milestone (optional for a note)" aria-label="Milestone">
      <select class="input" name="status" aria-label="Status">${STATUSES.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select>
      <textarea class="input" name="text" maxlength="${UPDATE_LIMITS.text}" rows="3" placeholder="What happened, or what is planned" aria-label="Update text" required></textarea>
      <input class="input" name="link" maxlength="${UPDATE_LIMITS.link}" placeholder="https:// link to evidence (optional)" aria-label="Evidence link">
      <button class="btn btn-primary btn-sm">Publish update</button></form>` : "";
  const upBlock = withUpdates.length || post ? `<section class="card-white extras"><h3>Updates from funded projects</h3>
    <p class="muted small">Published by each project’s payout address after the payout. <b>Not independently verified:</b> an update shows what the team said, not that the work was done. Judge the evidence links yourself.</p>
    ${withUpdates.map((p) => `<div class="upd-proj"><h4>${esc(p.name)}</h4>${p.updates.map((u) => `<div class="upd"><span class="tag">${esc(statusLabel(u.status))}</span> <span class="muted small">block ${u.height}</span>${u.milestone ? ` <b>${esc(u.milestone)}</b>` : ""}<p>${esc(u.text)}</p>${u.link ? `<a class="link small" href="${esc(u.link)}" target="_blank" rel="noopener noreferrer">Evidence →</a>` : ""}</div>`).join("")}</div>`).join("")}${post}</section>` : "";
  return chBlock + upBlock;
}

// What a first-time giver still needs. Disappears once everything is in place.
function startSteps() {
  if (CONFIG.sample) return "";
  const r = state.ready?.me === state.me ? state.ready : null;
  const done = [!!state.me, !!r?.coins, !!r?.named];
  if (done.every(Boolean)) return "";
  const next = done.indexOf(false);
  const step = (i, title, body) => `<li class="${done[i] ? "done" : i === next ? "now" : ""}"><b>${done[i] ? "✓" : i + 1}</b><div><span>${title}</span>${!done[i] && i === next ? body : ""}</div></li>`;
  return `<section class="card-white start-steps"><h3>Before your first gift</h3><ol>
    ${step(0, "Connect a wallet", `<p class="muted small">New to this? Install the free <a class="link" href="https://adena.app" target="_blank" rel="noopener">Adena wallet</a>, then connect.</p><button class="btn btn-primary btn-sm" data-action="connect">Connect wallet</button>`)}
    ${step(1, "Get free test money", `<p class="muted small">Copy your address from Adena into the <a class="link" href="${esc(CONFIG.faucet)}" target="_blank" rel="noopener">faucet</a>. This page notices when it arrives.</p>`)}
    ${step(2, "Pick a name (once, free)", `<p class="muted small">Like <code>nym-bluefox123</code>: “nym-”, 5 to 13 letters, then 3 numbers.</p><form class="inline-form" data-form="register"><input class="input" name="nym" placeholder="nym-yourname123" autocomplete="off" aria-label="Your name" pattern="nym-[a-z]{5,13}[0-9]{3}" required><button class="btn btn-primary btn-sm">Save name</button></form>`)}
  </ol></section>`;
}
async function ensureReady() {
  const me = state.me;
  if (!me || CONFIG.sample || state.route?.name !== "round") return;
  if (state.ready?.me === me && state.ready.coins && state.ready.named) return;
  const [coins, named] = await Promise.all([getBalance(me).catch(() => 0n), hasName(me).catch(() => false)]);
  if (state.me !== me) return;
  const changed = state.ready?.me !== me || state.ready.coins !== coins > 0n || state.ready.named !== named;
  state.ready = { me, coins: coins > 0n, named };
  if (changed) render();
}

function nameHelp() {
  return `<section class="help card-white"><div><h3>Register your name (free)</h3>
    <p class="muted">Giving needs a name in the Gno registry: <code>nym-</code>, then 5–13 lowercase letters, then 3 digits, like <code>nym-bluefox123</code>. You only do this once.</p></div>
    <form class="inline-form" data-form="register"><input class="input" name="nym" placeholder="nym-yourname123" autocomplete="off" aria-label="Name to register" pattern="nym-[a-z]{5,13}[0-9]{3}" required><button class="btn btn-primary btn-sm">Register</button></form></section>`;
}

function resultsView() {
  const { round } = state;
  if (!round) return errorView("That round doesn’t exist yet.");
  if (round.status === "Open" || round.status === "Cancelled") return `<main class="wrap section center"><div class="empty">${emptyArt()}<h2>Results appear after the round is finalized</h2><a class="btn btn-primary" href="#/round/${round.id}">Back to the round</a></div></main>`;
  const ps = round.projects.map((p) => ({ ...p, payout: p.donations + p.match }));
  ps.sort((a, b) => (b.payout > a.payout ? 1 : -1));
  const maxPay = ps.reduce((m, p) => (p.payout > m ? p.payout : m), 1n);
  const prop = proportional(round.pool, round.projects.map((p) => p.donations));
  const propById = new Map(round.projects.map((p, i) => [p.id, prop[i]]));
  const totalPaid = ps.reduce((a, p) => a + p.payout, 0n);
  const compare = state.compare;
  return `
  <main class="wrap section">
    <a class="back" href="#/round/${round.id}">← Round</a>
    <div class="round-head"><div><span class="pill">${round.status === "Distributed" ? "Complete" : "Finalized"}</span><h1 class="h-md">Results: ${esc(round.name)}</h1>
      <p class="muted">Each project receives what it was given plus its share of the matching pool.</p></div>
      <div class="round-stats">${stat("paid to projects", esc(fmtGnot(totalPaid)))}${stat("returned to organizer", esc(fmtGnot(round.refund)))}</div></div>
    ${demoBanner(round)}${outcomeCard(round, true)}
    <div class="toolbar"><button class="btn btn-ghost btn-sm" data-action="toggle-compare">${compare ? "Hide" : "Show"}: what if money alone decided?</button>
      <a class="btn btn-ghost btn-sm" href="#/verify/${round.id}">Verify this round</a><button class="btn btn-ghost btn-sm" data-action="share">Share this page</button></div>
    <div class="legend res-legend"><span><i class="given"></i>Given by backers</span><span><i class="matched"></i>Matching</span><span class="muted small">Each row: given + matching = what the project receives</span></div>
    <div class="results">
      ${ps.map((p) => `
      <div class="res-row card-navy">
        <div class="res-name"><b>${esc(p.name)}</b><span>${p.donors} ${p.donors === 1 ? "backer" : "backers"}</span></div>
        <div class="stack" role="img" aria-label="${esc(p.name)}: ${esc(fmtGnot(p.donations))} given plus ${esc(fmtGnot(p.match))} match">
          <span class="seg given" style="width:${Number((p.donations * 1000n) / maxPay) / 10}%"></span><span class="seg matched" style="width:${Number((p.match * 1000n) / maxPay) / 10}%"></span></div>
        <div class="res-eq"><span>${esc(fmtGnot(p.donations))}</span> + <span class="m">${esc(fmtGnot(p.match))}</span> = <b>${esc(fmtGnot(p.payout))}</b></div>
        ${compare ? `<div class="res-cmp">Money-only split would give <b>${esc(fmtGnot(propById.get(p.id)))}</b> (${p.match >= propById.get(p.id) ? "+" : "−"}${esc(fmtGnot(p.match >= propById.get(p.id) ? p.match - propById.get(p.id) : propById.get(p.id) - p.match))} difference)</div>` : ""}
      </div>`).join("")}
    </div>
    ${extrasSection(round)}
    ${fold("More ways to check this round", reportPanel() + mechPanel() + auditPanel(), "more")}
    <div class="card-white check"><b>The books balance, to the last micro-GNOT.</b> Pool ${esc(fmtGnot(round.pool, { maxFrac: 6 }))} + gifts ${esc(fmtGnot(round.totalDonated, { maxFrac: 6 }))} = payouts ${esc(fmtGnot(totalPaid, { maxFrac: 6 }))} + returned ${esc(fmtGnot(round.refund, { maxFrac: 6 }))}.
      <a class="link" target="_blank" rel="noopener" href="${esc(CONFIG.explorer)}/r/${esc(CONFIG.realm.replace("gno.land/r/", ""))}:round/${round.id}/results">Verify on-chain →</a> <a class="link" href="#/verify/${round.id}">Recompute it yourself →</a></div>
  </main>`;
}


/* ---------- audit: wallets that gave to exactly the same projects ---------- */
const nameOf = (round, pid) => round.projects.find((p) => p.id === pid)?.name ?? `Project ${pid}`;
function auditPanel() {
  const round = state.round, a = state.audit;
  if (!round || !round.projects.length) return "";
  const head = `<h3>Audit: who gave to the same projects?</h3>
    <p class="muted small">Looks for groups of wallets that backed exactly the same projects, then shows what each project’s match would be if that group counted as one person. It reads only public data and does <b>not</b> change any payout. It is a heuristic: friends and teams also back the same things.</p>`;
  let body;
  if (!a || a.roundId !== round.id) body = `<button class="btn btn-ghost btn-sm" data-action="audit">Run the audit</button>`;
  else if (a.loading) body = `<p class="muted">Reading every project’s donor list…</p>`;
  else if (a.error) body = `<p class="help-line bad">${esc(a.error)}</p><button class="btn btn-ghost btn-sm" data-action="audit">Try again</button>`;
  else if (!a.clusters.length) body = `<p><b>Nothing to flag.</b> No group of three or more wallets backed exactly the same set of projects${a.partial ? " (some donor lists were too long to read in full)" : ""}.</p>`;
  else body = a.clusters.slice(0, 3).map((c) => `
      <div class="audit-group"><p><b>${c.wallets.length} wallets</b> gave only to ${c.projects.map((p) => `<b>${esc(nameOf(round, p))}</b>`).join(" and ")}.</p>
        <ul>${c.impact.map((r) => `<li>${esc(nameOf(round, r.projectId))}: match ${esc(fmtGnot(r.before))} → <b>${esc(fmtGnot(r.after))}</b> if counted as one person</li>`).join("")}</ul></div>`).join("")
      + `<p class="muted small">${a.partial ? "Some donor lists were too long to read in full, so figures are partial. " : ""}Everything here is recomputed in your browser from the realm’s public donor trail.</p>`;
  return `<section class="audit card-white">${head}${body}</section>`;
}

async function runAudit() {
  const round = state.round; if (!round) return;
  state.audit = { roundId: round.id, loading: true }; render();
  try {
    const byProject = new Map(); let partial = false;
    await Promise.all(round.projects.map(async (p) => {
      const { rows, partial: part } = await projectDonors(round.id, p.id, p.donors);
      partial ||= part; byProject.set(p.id, new Map(rows));
    }));
    const clusters = findClusters(byProject, 3).map((c) => ({ ...c, impact: clusterImpact({ pool: round.pool, maxBps: round.maxMatchBps }, byProject, c) }));
    state.audit = { roundId: round.id, loading: false, clusters, partial };
  } catch { state.audit = { roundId: round.id, loading: false, error: "Could not read the donor lists. Try again in a moment." }; }
  render();
}

/* ---------- allowlist: my matching power ---------- */
const isWeighted = (round) => (round?.unlistedBps ?? 10000) < 10000;
const pct = (bps) => `${Number(bps) / 100}%`;
/** My matching power for this round in bps: loaded from the realm when connected, else the round's unlisted weight. */
const myBps = (round) => (!isWeighted(round) ? 10000 : state.myW?.roundId === round.id && state.myW.me === state.me ? state.myW.bps : round.unlistedBps);
async function ensureCurator() {
  const round = state.round, me = state.me;
  if (!round || !me || CONFIG.sample) return; // any round can have co-curators
  if (state.cur?.roundId === round.id && state.cur.me === me) return;
  const v = await isCurator(round.id, me);
  if (state.round?.id === round.id && state.me === me) { state.cur = { roundId: round.id, me, v }; render(); }
}
const isStaff = (round) => !!state.me && (state.me === round.organizer || (state.cur?.roundId === round.id && state.cur.me === state.me && state.cur.v));
function partBanner(round) {
  if (!round.participantsOnly) return "";
  const n = round.approvalsNeeded;
  const known = state.me && state.myW?.roundId === round.id && state.myW.me === state.me, bps = known ? state.myW.bps : null;
  const you = !isWeighted(round) ? "" : !state.me ? " Connect your wallet to see how your gifts count."
    : !known ? " Checking your wallet…"
    : bps >= 10000 ? " <b>Your wallet counts fully</b> (you are a participant or listed)."
    : ` <b>Your wallet counts at ${pct(bps)}</b> for matching. Your gift still reaches the project in full, and the weight is fixed when you first give.`;
  return `<section class="card-white allow-note"><b>Participants-only round.</b> A submitted project needs ${n} ${n === 1 ? "approval" : "approvals"} from the organizer or the ${round.curators} co-${round.curators === 1 ? "curator" : "curators"} before it can receive gifts. Teams whose project is approved count fully for matching and cannot fund their own project; other wallets count at ${pct(round.unlistedBps)}. Their gifts still reach the project in full. This limits fake wallets, and it is only as good as the people approving.${you}</section>`;
}
async function ensureMyWeight() {
  const round = state.round, me = state.me;
  if (!round || !me || !isWeighted(round) || CONFIG.sample) return;
  if (state.myW?.roundId === round.id && state.myW.me === me) return;
  const bps = await donorWeight(round.id, me);
  if (state.round?.id === round.id && state.me === me) { state.myW = { roundId: round.id, me, bps }; render(); }
}
function allowlistBanner(round) {
  if (!isWeighted(round) || round.participantsOnly) return ""; // participants-only rounds have their own banner
  const known = state.me && state.myW?.roundId === round.id && state.myW.me === state.me, bps = known ? state.myW.bps : null;
  const you = !state.me ? "Connect your wallet to see whether you are on the list."
    : !known ? "Checking your wallet…"
    : bps >= 10000 ? "<b>Your wallet is on the list:</b> your gifts count fully for matching."
    : `<b>Your wallet is not on the list:</b> your gifts count at ${pct(bps)} for matching. Your gift still reaches the project in full. The weight is fixed when you first give to this round.`;
  return `<section class="card-white allow-note"><b>Allowlist round.</b> The organizer has listed ${round.listedCount} trusted ${round.listedCount === 1 ? "wallet" : "wallets"}. Any other wallet counts at <b>${pct(round.unlistedBps)}</b> for matching. This limits fake wallets, and it is only as good as the organizer’s list.<p class="small" style="margin:6px 0 0">${you}</p></section>`;
}

/* ---------- my support ---------- */
async function loadMine() {
  const round = state.round, me = state.me; if (!round || !me) return;
  state.mine = { roundId: round.id, me, loading: true }; render();
  try {
    const totals = await Promise.all(round.projects.map((p) => donorTotal(round.id, p.id, me)));
    state.mine = { roundId: round.id, me, loading: false, rows: round.projects.map((p, i) => ({ p, given: totals[i] })).filter((r) => r.given > 0n) };
  } catch { state.mine = { roundId: round.id, me, loading: false, error: "Could not read your gifts. Try again in a moment." }; }
  render();
}

function meView() {
  const { round } = state, m = state.mine;
  const shell = (inner) => `<main class="wrap section narrow"><div class="center"><span class="pill">My support</span><h1 class="h-md">What you’ve backed</h1>
    <p class="lead">A record of your gifts, read straight from the chain. Anyone can check it.</p></div>${inner}</main>`;
  if (!round) return shell(`<div class="empty">${emptyArt()}<p class="muted">There is no round to show yet.</p></div>`);
  if (!state.me) return shell(`<div class="empty">${emptyArt()}<p class="muted">Connect your wallet to see your gifts in ${esc(round.name)}.</p><button class="btn btn-primary" data-action="connect">Connect wallet</button></div>`);
  if (!m || m.roundId !== round.id || m.me !== state.me) { setTimeout(loadMine, 0); return shell(`<p class="center muted">Reading your gifts…</p>`); }
  if (m.loading) return shell(`<p class="center muted">Reading your gifts…</p>`);
  if (m.error) return shell(`<p class="center help-line bad">${esc(m.error)}</p><div class="center"><button class="btn btn-ghost btn-sm" data-action="reload-mine">Try again</button></div>`);
  const total = m.rows.reduce((a, r) => a + r.given, 0n), ranked = sorted(round);
  const rank = (id) => ranked.findIndex((p) => p.id === id) + 1;
  const done = round.status !== "Open";
  const list = m.rows.length ? m.rows.map(({ p, given }) => {
    const top = done && rank(p.id) <= 3 && p.match > 0n;
    return `<div class="res-row card-navy"><div class="res-name"><b>${esc(p.name)}</b><span>#${rank(p.id)} of ${round.projects.length}${top ? " · you backed a top project" : ""}</span></div>
      <div class="res-eq"><span>You gave</span> <b>${esc(fmtGnot(given))}</b></div>
      <div class="res-cmp">The project has ${p.donors} ${p.donors === 1 ? "backer" : "backers"} and a ${done ? "final" : "current estimated"} match of ${esc(fmtGnot(done ? p.match : (ranked.find((x) => x.id === p.id)?.est ?? 0n)))}.
        <a class="link" target="_blank" rel="noopener" href="${esc(CONFIG.explorer)}/r/${esc(CONFIG.realm.replace("gno.land/r/", ""))}:round/${round.id}/project/${p.id}">See the donor trail →</a></div></div>`;
  }).join("") : `<div class="empty small"><p class="muted">You haven’t given in this round yet.</p><a class="btn btn-primary" href="#/round/${round.id}">Back a project</a></div>`;
  return shell(`<div class="stat-strip"><div class="card-white check"><b>${esc(state.name || short(state.me))}</b> gave <b>${esc(fmtGnot(total))}</b> across <b>${m.rows.length}</b> ${m.rows.length === 1 ? "project" : "projects"} in <i>${esc(round.name)}</i>.${round.demo ? " This round is a demo round." : ""}</div></div>
    ${m.rows.length ? `<div class="center" style="margin-top:16px"><button class="btn btn-primary btn-sm" data-action="receipt-copy">Copy receipt</button> <button class="btn btn-ghost btn-sm" data-action="receipt-dl">Download receipt</button></div>` : ""}
    <div class="results" style="margin-top:20px">${list}</div>`);
}
function currentReceipt() {
  const { round } = state, m = state.mine; if (!round || !m || m.roundId !== round.id || !m.rows) return "";
  const ranked = sorted(round), base = `${CONFIG.explorer}/r/${CONFIG.realm.replace("gno.land/r/", "")}`;
  const rows = m.rows.map((r) => ({ ...r, p: { ...r.p, est: ranked.find((x) => x.id === r.p.id)?.est ?? 0n } }));
  return receiptText({ round, rows, donor: state.me, name: state.name, bps: myBps(round), links: { round: `${base}:round/${round.id}`, results: `${base}:round/${round.id}/results`, verify: `${location.origin}${location.pathname}#/verify/${round.id}` } });
}


/* ---------- rounds list, start a round, organizer tools ---------- */
const vetNote = `<p class="fine-left">Anyone can start a round, and Versura does not vet organizers. Read what a round funds before you give.</p>`;

function roundDesc(round) {
  const by = round.organizerName ? `Created by <b>${esc(round.organizerName)}</b>` : "";
  const link = round.link ? ` · <a class="link" target="_blank" rel="noopener noreferrer" href="${esc(round.link)}">More about this round →</a>` : "";
  const top = round.toppedUp > 0n ? ` · sponsors added ${esc(fmtGnot(round.toppedUp))}` : "";
  if (!round.description && !by) return "";
  return `<div class="round-desc">${round.description ? `<p>${esc(round.description)}</p>` : ""}<p class="fine-left">${by}${top}${link}</p></div>`;
}

function roundsView() {
  const all = state.all, { tip } = state;
  const head = `<div class="center narrow"><span class="pill">All rounds</span><h1 class="h-md">Every round on Versura</h1>
    <p class="lead">Anyone with a registered name can start one. Pick a round to see what it funds.</p><a class="btn btn-primary" href="#/new">Start a round</a></div>`;
  if (!all) return `<main class="wrap section">${head}<p class="center muted" style="margin-top:28px">Loading rounds…</p></main>`;
  if (!all.length) return `<main class="wrap section">${head}<div class="empty">${emptyArt()}<p class="muted">No rounds yet. Be the first.</p></div></main>`;
  return `<main class="wrap section">${head}${vetNote}<div class="grid3" style="margin-top:24px">${all.map((r) => {
    const ph = phase(r, tip), backers = r.donors ?? r.projects.reduce((a, p) => a + p.donors, 0);
    const blurb = (r.description || "").length > 150 ? r.description.slice(0, 150) + "…" : r.description || "";
    return `<a class="card-navy project round-card" href="#/round/${r.id}" style="text-decoration:none">
      <span class="pill ${ph.key === "open" ? "pill-live" : ""}">${ph.key === "open" ? "<i></i>" : ""}${esc(ph.label)}</span>
      <h3 style="margin-top:12px">${esc(r.name)}</h3>
      <p class="desc">${esc(blurb) || "&nbsp;"}</p>
      <div class="kv"><div><b>${esc(fmtGnot(r.pool, { unit: false }))}</b><span>GNOT pool</span></div><div><b>${r.projects.length}</b><span>${r.projects.length === 1 ? "project" : "projects"}</span></div></div>
      <p class="fine" style="color:var(--tint)">${r.organizerName ? `By ${esc(r.organizerName)}` : ""}${r.demo ? " · demo round" : ""}</p></a>`;
  }).join("")}</div></main>`;
}

function newRoundView() {
  const f = (id, label, input, help = "") => `<label class="field"><span>${label}</span>${input}${help ? `<small class="muted">${help}</small>` : ""}</label>`;
  const inp = (name, v, extra = "") => `<input class="input" name="${name}" value="${esc(v)}" ${extra} autocomplete="off">`;
  return `<main class="wrap section narrow"><div class="center"><span class="pill">Start a round</span><h1 class="h-md">Fund what matters to you</h1>
    <p class="lead">Put money in a shared pool, add projects, and let people’s small gifts decide how the pool is split.</p></div>
    <form class="card-white form-card" data-form="new-round" style="margin-top:24px">
      ${f("n", "Round name", inp("name", "", 'maxlength="80" required placeholder="e.g. Open-source tools round"'))}
      ${f("d", "What does this round fund?", `<textarea class="input" name="description" rows="4" maxlength="800" placeholder="Say who it is for and why. Donors read this before they give."></textarea>`, "Up to 800 characters.")}
      ${f("l", "Link (optional)", inp("link", "", 'type="url" placeholder="https://…"'), "Must start with https://.")}
      <div class="form-row">
        ${f("p", "Shared pool (GNOT)", inp("pool", "20", 'inputmode="decimal" required'), "You send this now. Anything not shared out comes back to you.")}
        ${f("t", "Open for (days)", inp("days", "7", 'inputmode="numeric" required'))}
      </div>
      ${CAN_OPEN ? `<label class="check opt-box"><input type="checkbox" name="open" checked> <span><b>Let teams add their own project</b><br><small class="muted">Anyone with a name can add one project. You can reject one that has no gifts yet.</small></span></label>` : ""}
      <details class="advanced" data-fold="adv" ${state.folds?.adv ? "open" : ""}><summary>Advanced settings (the defaults are fine)</summary>
      <p><a class="link small" href="#/plan">Try settings in the round planner →</a></p>
      <div class="form-row">
        ${f("m", "Smallest gift (GNOT)", inp("min", "0.1", 'inputmode="decimal" required'))}
        ${f("c", "Most one person gives per project (GNOT)", inp("cap", "5", 'inputmode="decimal" required'))}
      </div>
      ${f("s", "Cap on one project’s share of the pool (% , optional)", inp("share", "", 'inputmode="numeric" placeholder="e.g. 40"'), "Leave empty for no cap.")}
      ${CAN_ALLOW ? `<label class="field"><span>Matching power for wallets you have not listed</span><select class="input" name="unlisted"><option value="10000" selected>100%: no allowlist, everyone counts equally</option><option value="2500">25%: listed wallets count fully, others at a quarter</option><option value="0">0%: only listed wallets earn a match</option></select>
        <small class="muted">An optional guard against fake wallets. Gifts always reach the projects in full; this only changes how much a wallet adds to the <i>match</i>. You will list trusted wallets on the round page after creating it. Unlisted donors lose matching power, so only use it if you know your participants. A wallet’s weight is fixed at its first gift.</small></label>` : ""}
      ${CAN_PART ? `<label class="check opt-box"><input type="checkbox" name="part"> <span><b>Participants-only (peer funding)</b><br><small class="muted">For hackathons: teams add their projects, you (and optional co-curators) approve each one, and only approved teams count fully for matching. A team cannot fund its own project. Wallets that are not participants count at the “unlisted” setting above (choose 0% to make it strict).</small>
        <label class="field" style="margin-top:8px"><span>Approvals needed per project</span><select class="input" name="approvals"><option value="1" selected>1: you alone approve</option><option value="2">2: you plus one co-curator</option><option value="3">3: you plus two co-curators</option></select></label></span></label>` : ""}
      </details>
      <p class="fine-left">Each round needs a name registered in the Gno registry (free, one transaction). You will be able to add projects right after. ${state.me ? "" : "Connect your wallet first."}</p>
      ${vetNote}
      <div class="form-actions"><button class="btn btn-primary btn-lg" ${state.me ? "" : 'data-action="connect" type="button"'}>${state.me ? "Start the round" : "Connect wallet"}</button></div>
      <p id="new-err" class="help-line bad" role="alert"></p>
    </form></main>`;
}

function organizerTools(round, open) {
  if (!open) return "";
  const mine = state.me && state.me === round.organizer;
  const topup = `<section class="card-white tool"><div><h3>Add to the shared pool</h3><p class="muted small">A bigger pool means more extra money for projects. Anything not used comes back to you.</p></div>
    <form class="inline-form" data-form="topup"><input class="input" name="amount" inputmode="decimal" value="5" aria-label="Amount in GNOT"><button class="btn btn-primary btn-sm" ${state.me ? "" : 'data-action="connect" type="button"'}>${state.me ? "Add GNOT" : "Connect wallet"}</button></form></section>`;
  const add = mine ? `<section class="card-white tool"><div><h3>Add a project</h3><p class="muted small">You are the organizer. Projects can be added until the round ends. The payout address receives the project’s gifts and match.</p></div>
    <form class="stack-form" data-form="add-project"><input class="input" name="pname" placeholder="Project name" maxlength="80" required aria-label="Project name" value="${esc(state.prefill?.name ?? "")}">
      <textarea class="input" name="pdesc" rows="2" maxlength="400" placeholder="What will this project do? (up to 400 characters)" aria-label="Project description">${esc(state.prefill?.desc ?? "")}</textarea>
      <input class="input" name="payout" placeholder="Payout address (g1…)" value="${esc(state.prefill?.payout ?? state.me)}" required pattern="g1[a-z0-9]{38}" aria-label="Payout address">
      <button class="btn btn-primary btn-sm">Add project</button></form></section>` : "";
  const self = !mine && round.openSubmissions ? `<section class="card-white tool"><div><h3>Add your project</h3><p class="muted small">Anyone with a name can add one project. ${round.participantsOnly ? `It is listed as <b>pending</b> until ${round.approvalsNeeded} ${round.approvalsNeeded === 1 ? "approval" : "approvals"} from the organizer or a co-curator; you cannot give to this round until yours is approved, and you cannot fund your own project. ` : "It is listed straight away. "}${round.submissionBond > 0n ? `Adding it locks a ${esc(fmtGnot(round.submissionBond))} bond that you can claim after the round. ` : ""}It <b>can’t be edited</b>, so check the address below: your project’s money goes there.</p></div>
    <form class="stack-form" data-form="submit-project"><input class="input" name="pname" placeholder="Project name" maxlength="80" required aria-label="Project name" value="${esc(state.prefill?.name ?? "")}">
      <textarea class="input" name="pdesc" rows="2" maxlength="400" placeholder="What will this project do? (up to 400 characters)" aria-label="Project description">${esc(state.prefill?.desc ?? "")}</textarea>
      <input class="input mono" name="payout" placeholder="Payout address (g1…)" value="${esc(state.prefill?.payout ?? state.me)}" required pattern="g1[a-z0-9]{38}" aria-label="Payout address">
      <button class="btn btn-primary btn-sm" ${state.me ? "" : 'data-action="connect" type="button"'}>${state.me ? "Add my project" : "Connect wallet"}</button></form></section>` : "";
  const staff = isStaff(round);
  const curators = mine && round.donors === 0 ? `<section class="card-white tool"><div><h3>Add a co-curator</h3><p class="muted small">A co-curator can approve projects, list wallets and review weights, so you do not hold all the say. This round has ${round.curators} co-curator(s). Curators are fixed once the first gift is made. You can add up to 5.</p></div>
    <form class="inline-form" data-form="add-curator"><input class="input mono" name="curator" placeholder="g1…" required pattern="g1[a-z0-9]{38}" aria-label="Co-curator address"><button class="btn btn-primary btn-sm">Add curator</button></form></section>` : "";
  const trusted = staff && isWeighted(round) && round.donors === 0 ? `<section class="card-white tool"><div><h3>List trusted wallets</h3><p class="muted small">Wallets on the list count fully for matching; others count at ${pct(round.unlistedBps)}. Paste addresses separated by commas, spaces or new lines (up to 50 at a time). <b>The list closes at the first gift.</b>${round.participantsOnly && round.approvalsNeeded > 1 ? ` A wallet is listed once ${round.approvalsNeeded} curators have named it.` : ""} ${round.listedCount} listed so far.</p></div>
    <form class="stack-form" data-form="list-wallets"><textarea class="input mono" name="wallets" rows="3" placeholder="g1…, g1…" aria-label="Wallet addresses to list"></textarea>
      <button class="btn btn-primary btn-sm">List wallets</button></form></section>` : "";
  const bond = mine && round.openSubmissions && round.donors === 0 && !round.projects.some((p) => p.submitter) ? `<section class="card-white tool"><div><h3>Submission bond</h3><p class="muted small">Each team locks this much to add a project and takes it back after the round. It slows spam. Current bond: ${esc(fmtGnot(round.submissionBond))}.</p></div>
    <form class="inline-form" data-form="set-bond"><input class="input" name="amount" inputmode="decimal" value="1" aria-label="Bond in GNOT"><button class="btn btn-primary btn-sm">Set bond</button></form></section>` : "";
  const review = mine && round.donors === 0 ? `<section class="card-white tool"><div><h3>Fairness check</h3><p class="muted small">Time after the end in which two reviewers can stop doubtful wallets from steering the pool. Add a co-curator first. 0 turns it off. Now: ${round.reviewBlocks ? span(round.reviewBlocks, state.tip) : "off"}.</p></div>
    <form class="inline-form" data-form="set-review"><input class="input" name="hours" inputmode="decimal" value="24" aria-label="Hours for the check" style="max-width:90px"><span class="muted small">hours</span><button class="btn btn-primary btn-sm">Save</button></form></section>` : "";
  const cancel = staff ? `<section class="card-white tool"><div><h3>Cancel this round</h3><p class="muted small">Nothing is matched and everyone takes their money back. Needs ${round.participantsOnly ? round.approvalsNeeded : 1} curator vote(s), and only works before the round ends.</p></div>
    <button class="btn btn-ghost btn-sm" data-action="cancel-round">Vote to cancel</button></section>` : "";
  return `${prefillBanner(round)}<div class="tools">${add}${curators}${review}${bond}${trusted}${self}${topup}${cancel}</div>`;
}

/* ---------- advisor: where would my gift help most? ---------- */
const gn = (u) => Number(u) / 1e6;
function plainAdvice(a) {
  const top = a.rows.find((r) => r.added > 0n) ?? a.rows[0];
  if (!top || top.added === 0n) return "No project would gain matching from this gift right now. A project needs at least two different backers before it earns a match.";
  return `${top.name} gains the most, about ${fmtGnot(top.added)} of matching, because ${top.donors === 0 ? "your gift would be its first backer" : top.donors === 1 ? "you would be its second backer, which is what unlocks matching" : `its ${top.donors} backers plus you change how the pool is shared`}. These are estimates: matches change as others give, and the pool is a fixed amount, so more for one project means a little less for the others.`;
}
function advisorPanel(round, open) {
  if (!open || !round.projects.length) return "";
  const a = state.advice && state.advice.roundId === round.id ? state.advice : null;
  const def = a ? fmtGnot(a.amount, { unit: false }) : fmtGnot(round.perDonorCap < 5_000_000n ? round.perDonorCap : 5_000_000n, { unit: false });
  const table = a ? `<div class="adv-rows">${a.rows.map((r, i) => `<div class="adv-row ${i === 0 && r.added > 0n ? "top" : ""}"><b>${esc(r.name)}</b>
      <span class="muted small">${r.donors} ${r.donors === 1 ? "backer" : "backers"} now</span>
      <span class="adv-add">${r.full ? "at your limit here" : `adds about <b>${esc(fmtGnot(r.added))}</b>`}</span>
      ${!r.full && r.needsSecond ? `<span class="adv-tag">needs a second backer</span>` : ""}</div>`).join("")}</div>
    <p class="fine-left">${esc(plainAdvice(a))}</p>
    <div class="adv-ai">${a.ai?.loading ? `<p class="muted small">Asking for a plain-words explanation…</p>`
      : a.ai?.text ? `<p class="adv-text">${esc(a.ai.text)}</p><p class="fine-left">${a.ai.fallback ? "The AI explanation is not available here, so this is the built-in explanation. " : "Written by an AI model from the numbers above. "}The numbers themselves are computed by this app, not by the AI. This is an estimate, not advice.</p>`
      : `<button class="btn btn-ghost btn-sm" data-action="advisor-explain">Explain in plain words (AI)</button>`}</div>` : "";
  return `<section class="card-white advisor"><h3>Where would my gift help most?</h3>
    <p class="muted small">Type an amount to see how much extra each project would get from the pool if you gave it now. It counts what you already gave.</p>
    <form class="inline-form" data-form="advisor"><input class="input" name="amount" inputmode="decimal" value="${esc(def)}" aria-label="Gift amount in GNOT"><button class="btn btn-primary btn-sm">Show me</button></form>${table}</section>`;
}

async function runAdvisor(form) {
  const round = state.round; if (!round) return;
  const amount = parseGnot((form.elements.amount.value || "").trim());
  if (amount == null || amount < round.minDonation) return toast(`Enter an amount of at least ${fmtGnot(round.minDonation)}.`);
  const amt = amount > round.perDonorCap ? round.perDonorCap : amount, mine = {};
  if (state.me && !CONFIG.sample) {
    try { const t = await Promise.all(round.projects.map((p) => donorTotal(round.id, p.id, state.me))); round.projects.forEach((p, i) => { if (t[i] > 0n) mine[p.id] = t[i]; }); } catch { /* assume none */ }
  }
  const rows = rankProjects({ pool: round.pool, maxBps: round.maxMatchBps, min: round.minDonation, cap: round.perDonorCap, mine, amount: amt, bps: myBps(round),
    projects: round.projects.filter((p) => p.approved !== false).map((p) => ({ id: p.id, name: p.name, s: p.s, d: p.d, donors: p.donors })) });
  state.advice = { roundId: round.id, amount: amt, rows, ai: null }; render();
}

async function explainAdvice() {
  const a = state.advice, round = state.round; if (!a || !round) return;
  a.ai = { loading: true }; render();
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 18000);
    const res = await fetch("/api/explain", { method: "POST", headers: { "content-type": "application/json" }, signal: ctl.signal,
      body: JSON.stringify({ round: round.name, amount: gn(a.amount), rows: a.rows.slice(0, 8).map((r) => ({ name: r.name, backers: r.donors, added: gn(r.added), needsSecond: !!r.needsSecond })) }) });
    clearTimeout(t);
    if (!res.ok) throw new Error(String(res.status));
    const { text } = await res.json(); if (!text) throw new Error("empty");
    a.ai = { text };
  } catch { a.ai = { fallback: true, text: plainAdvice(a) }; }
  render();
}

/* ---------- verify: recompute a round from public data ---------- */
async function runVerify() {
  const round = state.round; if (!round) return;
  state.verify = { roundId: round.id, loading: true }; render();
  try {
    const donors = new Map(), complete = new Map(), weights = new Map();
    await Promise.all(round.projects.map(async (p) => {
      const { rows, weights: w, partial } = await projectDonors(round.id, p.id, p.donors);
      donors.set(p.id, new Map(rows)); weights.set(p.id, w); complete.set(p.id, !partial);
    }));
    state.verify = { roundId: round.id, loading: false, report: verifyRound(round, donors, complete, weights), at: round.endHeight };
  } catch { state.verify = { roundId: round.id, loading: false, error: "Could not read the donor lists from the chain. Try again in a moment." }; }
  render();
}

const nf = (b) => BigInt(b).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
function replaySection(rp, round) {
  const proj = rp.rows.map((r) => {
    const terms = r.donors.map((x) => `<tr><td class="mono">${esc(x.addr.slice(0, 10))}…${esc(x.addr.slice(-4))}</td><td>${esc(nf(x.total))}</td><td>${esc(nf(x.term))}</td></tr>`).join("");
    return `<details class="rp"><summary><b>${esc(r.name)}</b> <span class="muted">match ${esc(fmtGnot(r.match, { maxFrac: 6 }))}</span> <span class="rp-ok ${r.agrees ? "ok" : "bad"}">${r.agrees ? "matches the realm" : `realm says ${esc(fmtGnot(r.realmMatch, { maxFrac: 6 }))}`}</span></summary>
      ${r.complete ? "" : `<p class="help-line bad">Not every donor was read for this project, so S and D below are the realm’s reported values, not recomputed.</p>`}
      <table class="rp-t"><thead><tr><th>Donor</th><th>Gave (ugnot)</th><th>floor(10⁶ × √gave)</th></tr></thead><tbody>${terms || `<tr><td colspan="3">No donors</td></tr>`}</tbody></table>
      <ol class="rp-steps">
        <li>S = sum of the right-hand column = <b>${esc(nf(r.s))}</b></li>
        <li>S² ÷ 10¹² (rounded down) = <b>${esc(nf(r.sq))}</b></li>
        <li>D = money given = <b>${esc(nf(r.d))}</b> ugnot</li>
        <li>excess E = max(0, S² ÷ 10¹² − D) = <b>${esc(nf(r.excess))}</b></li>
        <li>match = floor(pool × E ÷ total E) = floor(${esc(nf(rp.pool))} × ${esc(nf(r.excess))} ÷ ${esc(nf(rp.totalExcess))}) = <b>${esc(nf(r.raw))}</b>${r.capped ? `, then capped to <b>${esc(nf(rp.cap))}</b>` : ""}</li>
      </ol></details>`;
  }).join("");
  return `<section class="card-white replay"><h3>Replay, step by step</h3>
    <p class="muted small">Everything below is integer arithmetic, rounded down, exactly as the realm does it. Pool ${esc(fmtGnot(rp.pool, { maxFrac: 6 }))} (${esc(nf(rp.pool))} ugnot), total excess ${esc(nf(rp.totalExcess))}${rp.cap !== null ? `, per-project cap ${esc(nf(rp.cap))} ugnot` : ""}. Open a project to see every term.</p>
    ${proj}
    <p class="fine-left">${state.round.status === "Cancelled" ? "This round was cancelled: nothing is matched. Donors take back their gifts and pool contributors take back their money." : `${rp.wholePoolReturned ? "No project has excess, so the whole pool is returned. " : ""}Allocated ${esc(nf(rp.allocated))} ugnot; unallocated remainder (rounding dust${rp.cap !== null ? " and cap excess" : ""}) ${esc(nf(rp.refund))} ugnot returns to the organizer.`}</p></section>`;
}

function verifyView() {
  const { round } = state, v = state.verify;
  if (!round) return errorView("That round doesn’t exist yet.");
  const cmd = `node scripts/verify.mjs ${round.id}`;
  const shell = (inner) => `<main class="wrap section narrow"><a class="back" href="#/round/${round.id}${["Open", "Cancelled"].includes(round.status) ? "" : "/results"}">← ${["Open", "Cancelled"].includes(round.status) ? "Round" : "Results"}</a>
    <div class="center"><span class="pill">Verify</span><h1 class="h-md">Check the numbers yourself</h1>
    <p class="lead">${esc(round.name)}: every donor’s total is read from the chain and the whole payout is recomputed in your browser with the same integer math the realm uses.</p></div>${demoBanner(round)}${inner}
    <section class="card-white verify-how"><h3>Do it without trusting this website</h3>
      <p class="muted small">The same checks run from a command line, straight against the public RPC. It exits with an error if anything does not match.</p>
      <pre class="code">git clone ${esc(CONFIG.repo)}\ncd versura\n${esc(cmd)}</pre>
      <p class="fine-left">A pass means the numbers are consistent with the published rules. It does not prove the donors are different people: that is the limit of any registered-name gate (Sybil mitigation, not Sybil resistance).
      The <a class="link" href="#/round/${round.id}">audit panel</a> looks at that side.</p></section></main>`;
  if (!v || v.roundId !== round.id || v.loading) return shell(`<p class="center muted">Reading every project’s donor list and recomputing…</p>`);
  if (v.error) return shell(`<p class="help-line bad center">${esc(v.error)}</p><div class="center"><button class="btn btn-ghost" data-action="verify">Try again</button></div>`);
  const r = v.report, tone = !r.ok ? "bad" : r.skipped ? "warn" : "good";
  const head = !r.ok ? `<b>Mismatch.</b> ${r.failed} check${r.failed === 1 ? "" : "s"} failed. Do not trust this round’s numbers until it is explained.`
    : r.skipped ? `<b>No check failed.</b> ${r.skipped} could not run (see below), so this is not a full pass.` : `<b>Everything recomputes exactly.</b> All ${r.passed} checks passed.`;
  const chip = { pass: "PASS", fail: "FAIL", skip: "SKIP" };
  const lines = r.checks.map((c) => `<li class="vc ${c.status}"><span class="vchip">${chip[c.status]}</span><div><b>${esc(c.label)}</b>${c.detail ? `<small>${esc(c.detail)}</small>` : ""}</div></li>`).join("");
  const table = `<div class="vtable"><div class="vt head"><span>Project</span><span>Backers</span><span>Given</span><span>Match (realm)</span><span>Payout address</span></div>${r.rows.map((x) =>
    `<div class="vt"><span>${esc(x.name)}</span><span>${x.reported}</span><span>${esc(fmtGnot(x.p.donations, { maxFrac: 6 }))}</span><span>${esc(fmtGnot(x.p.match, { maxFrac: 6 }))}</span><span class="mono">${esc(x.p.payout.slice(0, 10))}…${esc(x.p.payout.slice(-4))}</span></div>`).join("")}</div>`;
  return shell(`<div class="vbanner ${tone}">${head}</div><ul class="vlist">${lines}</ul>
    ${round.status === "Open" ? `<p class="fine-left">This round is still open, so the matches are estimates that change as people give. Check again after it is finalized.</p>` : ""}${table}
    ${replaySection(r.replay, round)}
    <div class="center" style="margin-top:14px"><button class="btn btn-ghost btn-sm" data-action="verify">Run it again</button></div>`);
}

/* ---------- fairness lab: invented scenarios through the realm's own math ---------- */
const labState = { budget: 20, wallets: 10, stealth: false };
const g1 = (u) => esc(fmtGnot(u, { maxFrac: 1 }));
function labTable(res) {
  const hasB = res.scenario.boosted.length > 0, pool = Number(POOL);
  const w = (x) => `${Math.max(0, Math.min(100, (Number(x) / pool) * 100)).toFixed(2)}%`;
  const verdict = (r) => r.verdict === "gain" ? `<span class="lab-v gain">Cheater gains ${g1(r.delta)} of matching</span>`
    : r.verdict === "distorts" ? `<span class="lab-v dist">${g1(r.distortion)} lands differently than with perfect identity</span>` : `<span class="lab-v fair">Matches perfect identity</span>`;
  return `<div class="lab-table">${res.rows.map((r) => `
    <div class="lab-row"><div class="lab-pol"><b>${esc(r.policy.name)}</b><span class="lab-tag ${/on-chain|available/.test(r.policy.tag) ? "real" : /baseline/.test(r.policy.tag) ? "" : "whatif"}">${esc(r.policy.tag)}</span><small>${esc(r.policy.note)}</small></div>
      <div class="lab-bar" role="img" aria-label="Boosted ${g1(r.boosted)}, others ${g1(r.others)}, returned ${g1(r.refund)}">
        ${hasB ? `<i class="b" style="width:${w(r.boosted)}"></i>` : ""}<i class="o" style="width:${w(r.others + (hasB ? 0n : 0n))}"></i><i class="r" style="width:${w(r.refund)}"></i></div>
      <div class="lab-nums">${hasB ? `<span class="nb">boosted ${g1(r.boosted)}</span>` : ""}<span class="no">others ${g1(r.others)}</span><span class="nr">returned ${g1(r.refund)}</span></div>
      <div class="lab-verdict">${verdict(r)}</div></div>`).join("")}</div>
    <div class="lab-legend">${hasB ? `<span><i class="b"></i>the cheater's (or boosted) projects</span>` : ""}<span><i class="o"></i>everyone else</span><span><i class="r"></i>returned to the organizer</span> of a 100 GNOT matching pool</div>`;
}
function sandboxOut() {
  const { budget, wallets, stealth } = labState, res = runScenario(sybilScenario({ budget, n: wallets, stealth }));
  const open = res.rows[0];
  return `<p class="lab-headline">${wallets === 1 ? `One wallet giving ${budget} GNOT earns <b>nothing</b>: a project needs two different backers.` : `Splitting ${budget} GNOT over <b>${wallets} wallets</b> earns <b>${g1(open.boosted)}</b> of matching with no limits (a single wallet earns ${g1(open.boostedFair)}).`}</p>${labTable(res)}`;
}
function allowlistCard() {
  const row = (scn, id) => runScenario(scn).rows.find((r) => r.policy.id === id);
  const syb = sybilScenario(), nc = newcomersScenario();
  const open = row(syb, "open"), a25 = row(syb, "allow25"), a0 = row(syb, "allow0"), c25 = row(nc, "allow25"), c0 = row(nc, "allow0");
  return `<section class="card-white lab-card"><h3>What an allowlist buys, and what it costs</h3>
    <p class="muted">An option on rounds created in the current realm (v3): the organizer lists trusted wallets, and wallets that are not listed earn less matching power (their direct gifts still reach the project in full). Each wallet’s weight is frozen on-chain at its first gift, so a round can still be recomputed exactly. These figures come from the scenarios on this page.</p>
    <div class="cmp-wrap"><table class="cmp doc-table"><thead><tr><th></th><th>Sybil attacker’s project gets</th><th>Honest newcomers: pool that lands wrongly</th></tr></thead><tbody>
      <tr><th scope="row">No allowlist (on-chain caps only)</th><td>${g1(row(syb, "today").boosted)} (held at the 40% cap)</td><td>${g1(row(nc, "today").distortion)}</td></tr>
      <tr><th scope="row">Unlisted keep 25% power</th><td>${g1(a25.boosted)}</td><td>${g1(c25.distortion)}</td></tr>
      <tr><th scope="row">Unlisted get no power</th><td>${g1(a0.boosted)}</td><td>${g1(c0.distortion)}</td></tr></tbody></table></div>
    <ul class="lab-limits"><li><b>It helps against unknown wallets.</b> With no limits the attacker’s project takes ${g1(open.boosted)}; a strict allowlist takes that to ${g1(a0.boosted)}.</li>
      <li><b>It costs real people who are not listed.</b> A stricter setting moves more of the pool away from honest, unlisted donors, so the setting is a trade-off the organizer chooses.</li>
      <li><b>It moves trust, it does not remove it.</b> The result is only as good as the person keeping the list, and who is on the list in each scenario is an <i>assumption</i> stated above, not a finding.</li>
      <li><b>It does not stop collusion</b> between listed, real people (see the ring).</li></ul></section>`;
}
function labView() {
  const cards = SCENARIOS().map((scn) => `<section class="card-white lab-card"><h3>${esc(scn.title)}</h3><p class="muted">${esc(scn.story)}</p>${scn.listing ? `<p class="lab-listing"><b>Allowlist assumption.</b> ${esc(scn.listing)}</p>` : ""}${labTable(runScenario(scn))}</section>`).join("");
  return `<main class="wrap section lab-page"><div class="center lab-head"><span class="pill">Fairness Lab</span><h1 class="h-md">Try to cheat quadratic funding</h1>
    <p class="lead">Quadratic funding rewards many independent backers, so the obvious attack is to look like many. These are simulations with <b>invented wallets</b>, run through the same integer math the realm uses. Nothing here is read from the chain.</p></div>
    <section class="card-white lab-card lab-wide"><h3>Sandbox: one person, many wallets</h3>
      <p class="muted small">The honest crowd is 24 people giving 1 GNOT each to five projects. The cheater backs a sixth project with a budget split over wallets.</p>
      <div class="lab-ctl"><label>Budget <b id="lab-bv">${labState.budget}</b> GNOT<input type="range" id="lab-budget" min="5" max="50" step="5" value="${labState.budget}"></label>
        <label>Wallets <b id="lab-wv">${labState.wallets}</b><input type="range" id="lab-wallets" min="1" max="30" value="${labState.wallets}"></label>
        <label class="lab-chk"><input type="checkbox" id="lab-stealth" ${labState.stealth ? "checked" : ""}> Stealth: each wallet also gives dust to a different mix of honest projects</label></div>
      <div id="lab-out">${sandboxOut()}</div></section>
    <div class="lab-grid lab-pair">${allowlistCard()}
    <section class="card-white lab-card"><h3>What this does not show</h3><ul class="lab-limits">
      <li><b>On-chain today</b> means the rules a Versura round really enforces: a minimum, a per-person cap per project, an optional per-project cap, free registered names, no gift from a project's own payout address, and (on v3 rounds, if the organizer chooses it) an allowlist that down-weights unlisted wallets. Everything tagged <b>what-if</b> or <b>reference</b> is not implemented in the realm.</li>
      <li>Free registered names do <b>not</b> make wallets cost anything, so the on-chain rules only <i>bound</i> a Sybil attack, they do not stop it.</li>
      <li>The look-alike discount is the audit panel's heuristic. It catches the plain attack but also merges honest people who each backed a single project, and the stealth version slips past it.</li>
      <li>A group of real, separate friends backing each other (the ring) is not a Sybil attack and no policy here stops it. Only human review or a different mechanism could.</li>
      <li>No policy proves unique humanity. Each row is a different trust assumption, with the cost of being wrong shown next to it.</li></ul></section></div>
    <div class="lab-grid">${cards}</div>
    ${labMechCard()}</main>`;
}
/* ---------- round planner: try your settings before you launch ---------- */
const planState = { pool: "20", min: "0.1", cap: "5", share: "", unlisted: "10000", projects: "5", donors: "40", gift: "1", skew: "0", listed: "100", atk: true, budget: "20", wallets: "10", atkListed: false };
function planInput() {
  const g = (v) => parseGnot(String(v).trim()), n = (v) => Number(String(v).trim());
  const pool = g(planState.pool), min = g(planState.min), cap = g(planState.cap), gift = g(planState.gift), budget = g(planState.budget);
  if ([pool, min, cap, gift].some((x) => x == null)) return { error: "Enter amounts like 20 or 0.5." };
  if (min <= 0n || cap < min) return { error: "The most one person can give must be at least the smallest gift." };
  const share = planState.share === "" ? 0 : n(planState.share);
  if (!(share >= 0 && share <= 100)) return { error: "The share cap is a percentage from 0 to 100." };
  const projects = Math.round(n(planState.projects)), donors = Math.round(n(planState.donors));
  const attacker = planState.atk ? { budget: budget ?? 0n, wallets: Math.round(n(planState.wallets)), listed: planState.atkListed } : null;
  if (planState.atk && (budget == null || !(attacker.wallets >= 1 && attacker.wallets <= 500))) return { error: "The attacker needs a budget like 20 and between 1 and 500 wallets." };
  return { cfg: { pool, min, cap, maxBps: Math.round(share * 100), unlistedBps: Number(planState.unlisted), projects, donors, gift, skew: Number(planState.skew), listedPct: Number(planState.listed), attacker } };
}
function planOut() {
  const inp = planInput(); if (inp.error) return `<p class="help-line bad">${esc(inp.error)}</p>`;
  const r = planRound(inp.cfg); if (r.error) return `<p class="help-line bad">${esc(r.error)}</p>`;
  const { cfg } = inp, pool = cfg.pool, a = cfg.attacker, gn = (v) => fmtGnot(v, { maxFrac: 2 });
  const pctOf = (v) => (pool > 0n ? `${(Number((v * 1000n) / pool) / 10).toFixed(1)}%` : "0%");
  const strict = cfg.unlistedBps < 10000;
  const lines = [];
  lines.push(`Your ${gn(pool)} pool is spread over ${cfg.projects} ${cfg.projects === 1 ? "project" : "projects"}; ${gn(r.refundBase)} would come back to you unused.`);
  if (r.noMatch > 0) lines.push(`${r.noMatch} of ${cfg.projects} projects would have fewer than two backers, and a project needs two different backers to earn any match.`);
  if (a) lines.push(r.attackerGets === 0n
    ? `An attacker spending ${gn(r.spent)} over ${a.wallets} wallets would capture <b>nothing</b> under these rules.`
    : `An attacker spending ${gn(r.spent)} over ${a.wallets} wallets would capture <b>${gn(r.attackerGets)}</b> of your pool (${pctOf(r.attackerGets)}), taking ${gn(r.honestLoss)} from honest projects.${a.listed && strict ? " They are on your list, which is the point: the allowlist is only as good as the list." : ""}`);
  if (strict && cfg.listedPct >= 100) lines.push("Every honest donor in this plan is listed, so the allowlist costs them nothing.");
  else if (strict) {
    if (r.unmatchable > r.noMatch) lines.push(`<b>${r.unmatchable - r.noMatch}</b> more ${r.unmatchable - r.noMatch === 1 ? "project has" : "projects have"} fewer than two backers whose gifts count for matching, so ${r.unmatchable - r.noMatch === 1 ? "it" : "they"} would earn nothing. That is the cost to honest newcomers.`);
    if (r.shiftedByRules > 0n) lines.push(`<b>${gn(r.shiftedByRules)}</b> of the pool lands on different projects than it would with no allowlist.`);
    if (r.unmatchable === r.noMatch && r.shiftedByRules === 0n) lines.push("With an even crowd every project is down-weighted alike, so none loses to another; with a lopsided crowd, popular projects with many unlisted backers would lose out.");
  }
  const max = r.rows.reduce((m, x) => { const v = x.attack ?? x.base; return v > m ? v : m; }, 1n);
  const w = (v) => `${Math.max(0, Math.min(100, Number((v * 1000n) / max) / 10))}%`;
  const head = `<div class="pl-row pl-head"><span>Project</span><span>Backers</span><span>No attack</span>${a ? "<span>With the attack</span>" : ""}</div>`;
  const rows = r.rows.map((x) => `<div class="pl-row ${x.attacker ? "atk" : ""}"><b>${esc(x.name)}</b><span class="muted">${x.backers}</span>
    <span class="pl-cell"><i style="width:${w(x.base)}"></i><em>${esc(gn(x.base))}</em></span>${a ? `<span class="pl-cell ${x.attacker ? "bad" : ""}"><i style="width:${w(x.attack ?? 0n)}"></i><em>${esc(gn(x.attack ?? 0n))}</em></span>` : ""}</div>`).join("");
  return `<ul class="pl-lines">${lines.map((l) => `<li>${l}</li>`).join("")}</ul><div class="pl-table">${head}${rows}</div>`;
}
function planView() {
  const f = (k, label, extra = "") => `<label class="field"><span>${label}</span><input class="input" data-plan="${k}" value="${esc(planState[k])}" inputmode="decimal" autocomplete="off" ${extra}></label>`;
  const sel = (k, label, opts) => `<label class="field"><span>${label}</span><select class="input" data-plan="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(planState[k]) === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>`;
  return `<main class="wrap section lab-page"><div class="center lab-head"><span class="pill">Round planner</span><h1 class="h-md">Try your settings before you launch</h1>
    <p class="lead">Set the pool, the limits and the allowlist, describe a crowd, and add an attacker if you like. You see where the pool would land. These are <b>invented donors</b> run through the same integer maths the realm uses; nothing is sent to the chain.</p></div>
    <div class="plan-grid"><section class="card-white lab-card"><h3>Your round</h3>
      <div class="form-row">${f("pool", "Matching pool (GNOT)")}${f("projects", "Projects")}</div>
      <div class="form-row">${f("min", "Smallest gift (GNOT)")}${f("cap", "Most one person gives per project (GNOT)")}</div>
      ${f("share", "Cap on one project’s share of the pool (%, optional)", 'placeholder="e.g. 40"')}
      ${sel("unlisted", "Matching power for wallets you have not listed", [["10000", "100%: no allowlist"], ["2500", "25%"], ["0", "0%: only listed wallets earn a match"]])}
      <h3 style="margin-top:14px">The honest crowd</h3>
      <div class="form-row">${f("donors", "Donors")}${f("gift", "Typical gift (GNOT)")}</div>
      <div class="form-row">${sel("skew", "Popularity", [["0", "Even across projects"], ["1", "A few projects are popular"]])}${sel("listed", "Honest donors you have listed", [["100", "All of them"], ["75", "75%"], ["50", "50%"], ["25", "25%"], ["0", "None"]])}</div>
      <h3 style="margin-top:14px">An attacker (optional)</h3>
      <label class="check opt-box"><input type="checkbox" data-plan="atk" ${planState.atk ? "checked" : ""}> <span><b>Add one person splitting their money over many wallets</b></span></label>
      <div class="form-row">${f("budget", "Their budget (GNOT)")}${f("wallets", "Wallets")}</div>
      <label class="check"><input type="checkbox" data-plan="atkListed" ${planState.atkListed ? "checked" : ""}> <span>Their wallets are on my list</span></label>
    </section>
    <section class="card-white lab-card"><h3>What would happen</h3><div id="plan-out">${planOut()}</div>
      <p class="fine-left">A what-if, not a forecast: real rounds depend on who actually gives. It does not model friends who coordinate, or fake identities that you list yourself. See the <a class="link" href="#/lab">Fairness Lab</a> for more attacks and <a class="link" href="#/new">start the round</a> when you are happy.</p></section></div></main>`;
}
function wirePlan() {
  const out = $("#plan-out"); if (!out) return;
  const upd = () => { out.innerHTML = planOut(); };
  app.querySelectorAll("[data-plan]").forEach((el) => {
    const ev = el.type === "checkbox" || el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(ev, () => { planState[el.dataset.plan] = el.type === "checkbox" ? el.checked : el.value; upd(); });
  });
}

function wireLab() {
  const out = $("#lab-out"); if (!out) return;
  const upd = () => { $("#lab-bv").textContent = labState.budget; $("#lab-wv").textContent = labState.wallets; out.innerHTML = sandboxOut(); };
  $("#lab-budget").addEventListener("input", (e) => { labState.budget = Number(e.target.value); upd(); });
  $("#lab-wallets").addEventListener("input", (e) => { labState.wallets = Number(e.target.value); upd(); });
  $("#lab-stealth").addEventListener("change", (e) => { labState.stealth = e.target.checked; upd(); });
}

/** Read every project's donor list once per round view and share it between panels. */
async function getDonors(round) {
  if (state.donorCache?.roundId === round.id) return state.donorCache;
  let partial = false; const byProject = new Map(), weights = new Map();
  await Promise.all(round.projects.map(async (p) => {
    const { rows, weights: w, partial: part } = await projectDonors(round.id, p.id, p.donors);
    partial ||= part || rows.length !== p.donors; byProject.set(p.id, new Map(rows)); weights.set(p.id, w);
  }));
  return (state.donorCache = { roundId: round.id, byProject, weights, partial });
}

/* ---------- compare mechanisms: same donations, three ways to split the pool ---------- */
function mechTable(out) {
  const pool = Number(out.pool), w = (x) => `${Math.max(0, Math.min(100, (Number(x) / pool) * 100)).toFixed(1)}%`;
  const head = `<div class="mc-row mc-head"><span>Project</span><span>Backers · given</span>${METHODS.map((m) => `<span>${esc(m.name)}</span>`).join("")}</div>`;
  const rows = out.rows.map((r) => `<div class="mc-row"><b>${esc(r.name)}</b><span class="muted small">${r.backers} · ${esc(fmtGnot(r.given))}</span>
    ${METHODS.map((m) => `<span class="mc-cell"><i class="mc-bar ${m.id}" style="width:${w(r[m.id])}"></i><em>${esc(fmtGnot(r[m.id], { maxFrac: 2 }))}</em></span>`).join("")}</div>`).join("");
  const st = out.stress, sg = (v) => (v === 0n ? "no change" : `${v > 0n ? "+" : "−"}${fmtGnot(v < 0n ? -v : v, { maxFrac: 2 })}`);
  const stress = st ? `<div class="mc-stress"><h4>Two stress tests on the largest single gift</h4>
    <p class="muted small">The largest gift is ${esc(fmtGnot(st.amount))} to <b>${esc(st.projectName)}</b>.</p>
    <div class="mc-row mc-head"><span></span><span></span>${METHODS.map((m) => `<span>${esc(m.name)}</span>`).join("")}</div>
    <div class="mc-row"><span>If that gift had not been made, ${esc(st.projectName)}’s match changes by</span><span></span>${METHODS.map((m) => `<span class="mc-cell"><em>${esc(sg(-st.byMethod[m.id].leaveOut).replace("−", "−"))}</em></span>`).join("")}</div>
    <div class="mc-row"><span>If the same money came from ${st.wallets} wallets instead, its match changes by</span><span></span>${METHODS.map((m) => `<span class="mc-cell"><em class="${st.byMethod[m.id].splitGain > 0n ? "warn" : ""}">${esc(sg(st.byMethod[m.id].splitGain))}</em></span>`).join("")}</div></div>` : "";
  return `<div class="mc">${head}${rows}${stress}
    <p class="fine-left">${METHODS.map((m) => `<b>${esc(m.name)}</b>: ${esc(m.note)}`).join(" ")} Quadratic funding is the only one that rewards <i>and</i> can be gamed by splitting money across wallets: that is the price of rewarding breadth, and why identity safeguards matter. Equal split is shown only as a reference point.</p></div>`;
}
function mechPanel() {
  const round = state.round, m = state.mech;
  if (!round || !round.projects.length) return "";
  const intro = `<h3>Same donations, three ways to split the pool</h3><p class="muted small">Takes this round’s real donations and pool and splits the same pool by quadratic funding (what Versura pays), by money alone, and equally. Computed in your browser from the public donor lists.</p>`;
  let body;
  if (!m || m.roundId !== round.id) body = `<button class="btn btn-ghost btn-sm" data-action="mech">Compare the mechanisms</button>`;
  else if (m.loading) body = `<p class="muted">Reading every project’s donor list…</p>`;
  else if (m.error) body = `<p class="help-line bad">${esc(m.error)}</p><button class="btn btn-ghost btn-sm" data-action="mech">Try again</button>`;
  else body = `${m.partial ? `<p class="help-line bad">Some donor lists were too long to read in full, so these figures are approximate.</p>` : ""}${mechTable(m.out)}`;
  if (isWeighted(round)) body = `<p class="help-line">This round uses an allowlist, so the realm’s match depends on each wallet’s weight. This comparison uses plain donor totals and would not equal the realm’s payout, so it is not shown here. The <a class="link" href="#/verify/${round.id}">Verify</a> page replays the weighted maths exactly.</p>`;
  return `<section class="card-white mech">${intro}${body}</section>`;
}
async function runMech() {
  const round = state.round; if (!round) return;
  state.mech = { roundId: round.id, loading: true }; render();
  try {
    const { byProject, partial } = await getDonors(round);
    const projects = round.projects.map((p) => ({ id: p.id, name: p.name, totals: [...byProject.get(p.id).values()] }));
    state.mech = { roundId: round.id, loading: false, partial, out: compareMechanisms({ pool: round.pool, projects, maxBps: round.maxMatchBps }) };
  } catch { state.mech = { roundId: round.id, loading: false, error: "Could not read the donor lists. Try again in a moment." }; }
  render();
}
/* ---------- funding impact report ---------- */
const pc = (b) => `${(b / 100).toFixed(1)}%`;
function reportPanel() {
  const round = state.round, m = state.report;
  if (!round || !round.projects.length) return "";
  const intro = `<h3>Funding impact report</h3><p class="muted small">Plain arithmetic on this round’s public data, for organizers to share. These are registered <b>wallets</b>, not people: nothing here shows that donors are unique humans.</p>`;
  let body;
  if (!m || m.roundId !== round.id) body = `<button class="btn btn-ghost btn-sm" data-action="report">Build the report</button>`;
  else if (m.loading) body = `<p class="muted">Reading every project’s donor list…</p>`;
  else if (m.error) body = `<p class="help-line bad">${esc(m.error)}</p><button class="btn btn-ghost btn-sm" data-action="report">Try again</button>`;
  else {
    const r = m.r, t = (label, value, sub = "") => `<div class="rp-tile"><span>${esc(label)}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
    body = `${r.estimate ? `<p class="fine-left">The round is still open, so matching figures are estimates.</p>` : ""}${r.partial ? `<p class="help-line bad">Some donor lists were too long to read in full, so wallet figures are approximate.</p>` : ""}
      <div class="rp-grid">
        ${t("Wallets that gave", r.wallets)}${t("Projects", `${r.projectsFunded}/${r.projects}`, `received gifts · ${r.projectsMatched} earned matching`)}
        ${t("Given by wallets", esc(fmtGnot(r.given)))}${t(r.estimate ? "Matching (estimate)" : "Matching distributed", esc(fmtGnot(r.matched, { maxFrac: 6 })), `of a ${esc(fmtGnot(r.pool))} pool`)}
        ${t("Matching per GNOT given", (r.leverageMilli / 1000).toFixed(2))}${t("Returned to organizer", esc(fmtGnot(r.refund, { maxFrac: 6 })))}
        ${t("Largest wallet", pc(r.topWalletBps), `of all gifts · top three ${pc(r.top3WalletBps)}`)}${t("Median gift", esc(fmtGnot(r.medianGift)), `largest ${esc(fmtGnot(r.largestGift))}`)}
        ${t("Payout concentration", `HHI ${Math.round(r.hhi)}`, `largest project ${pc(r.topProjectBps)} of payouts`)}${t(`Backed by ${r.broadThreshold}+ wallets`, `${r.broadProjects} project${r.broadProjects === 1 ? "" : "s"}`, `${pc(r.broadMatchBps)} of the matching`)}
      </div>
      <div class="center" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-action="report-copy">Copy as text</button></div>`;
  }
  return `<section class="card-white mech">${intro}${body}</section>`;
}
async function runReport() {
  const round = state.round; if (!round) return;
  state.report = { roundId: round.id, loading: true }; render();
  try { const { byProject, partial } = await getDonors(round); state.report = { roundId: round.id, loading: false, r: impactReport(round, byProject, partial) }; }
  catch { state.report = { roundId: round.id, loading: false, error: "Could not read the donor lists. Try again in a moment." }; }
  render();
}
async function copyReport() {
  const m = state.report, round = state.round; if (!m?.r || !round) return;
  try { await navigator.clipboard.writeText(reportText(m.r, round.name)); toast("Report copied."); } catch { toast("Could not copy. Select the figures and copy them by hand."); }
}

function labMechCard() {
  const scn = whaleScenario(), per = new Map(scn.projects.map((p) => [p.id, []]));
  for (const wl of scn.wallets) for (const [pid, amt] of wl.gifts) per.get(pid)?.push(amt);
  const out = compareMechanisms({ pool: POOL, projects: scn.projects.map((p) => ({ id: p.id, name: p.name, totals: per.get(p.id) })) });
  return `<section class="card-white lab-card"><h3>Why quadratic at all? Same donations, three mechanisms</h3>
    <p class="muted">The “whale plus community” donations, no limits, run through three ways to split 100 GNOT. Look at who wins under each, and at the stress tests below.</p>${mechTable(out)}</section>`;
}

/* ---------- submit your project ---------- */
function prefillBanner(round) {
  const pf = state.prefill; if (!pf) return "";
  const open = round.status === "Open", mine = state.me && state.me === round.organizer;
  const dup = round.projects.some((p) => p.payout === pf.payout);
  const who = round.organizerName || short(round.organizer);
  const next = !open ? `This round is no longer open, so the project can’t be added.`
    : dup ? `A project with this payout address is already in the round.`
    : mine ? `Check with the team that they control this payout address: <b>projects can’t be edited or removed</b> once added. Then press <b>Add project</b> below; the form is already filled in.`
    : state.me ? `Only the organizer (${esc(who)}) can add it. Send them this link.`
    : `Only the organizer (${esc(who)}) can add it. If that’s you, connect the organizer wallet to review and add it.`;
  return `<section class="card-white prefill"><span class="pill">Project submission</span><h3>${esc(pf.name)}</h3>${pf.desc ? `<p>${esc(pf.desc)}</p>` : ""}
    <p class="small">Payout address: <code>${esc(pf.payout)}</code></p><p class="${dup || !open ? "help-line bad" : "muted small"}">${next}</p>
    ${!state.me && open && !dup ? `<button class="btn btn-primary btn-sm" data-action="connect">Connect wallet</button>` : ""}
    <p class="fine-left">This came from a link, so treat it like any message from a stranger: it is not verified by Versura.</p></section>`;
}

function submitView() {
  const all = state.all, tip = state.tip, s = state.sub;
  const head = `<div class="center narrow"><span class="pill">Submit a project</span><h1 class="h-md">Get your project into a round</h1>
    <p class="lead">Pick the round, tell us about your project, and send the organizer the message this page prepares. <b>Only the round’s organizer can add a project</b>, so nothing is listed until they do it. Nothing you type here is stored or sent anywhere by Versura.</p></div>`;
  if (!all) return `<main class="wrap section narrow">${head}<p class="center muted" style="margin-top:28px">Loading rounds…</p></main>`;
  const open = all.filter((r) => phase(r, tip).key === "open");
  if (!open.length) return `<main class="wrap section narrow">${head}<div class="empty">${emptyArt()}<p class="muted">No round is open for projects right now. Rounds accept projects until they end.</p><a class="btn btn-primary" href="#/new">Start a round</a></div></main>`;
  const wanted = s.roundId ?? state.route.id, chosen = open.find((r) => r.id === wanted) ?? open[0];
  const missing = state.route.id && !open.some((r) => r.id === state.route.id) ? `<p class="help-line bad">Round #${state.route.id} isn’t open for submissions, so pick another below.</p>` : "";
  const err = (k) => (s.errors[k] ? `<small class="field-err">${esc(s.errors[k])}</small>` : "");
  const f = (label, input, k, help = "") => `<label class="field"><span>${label}</span>${input}${help ? `<small class="muted">${help}</small>` : ""}${err(k)}</label>`;
  const opts = open.map((r) => `<option value="${r.id}" ${r.id === chosen.id ? "selected" : ""}>#${r.id} · ${esc(r.name)}${r.organizerName ? ` · by ${esc(r.organizerName)}` : ""}${r.demo ? " · demo" : ""}${r.openSubmissions ? " · open submissions" : ""} · ${esc(phase(r, tip).label.replace("Open · ", ""))}</option>`).join("");
  const blurb = (chosen.description || "").length > 220 ? chosen.description.slice(0, 220) + "…" : chosen.description || "";
  const link = s.out ? s.out.link : "";
  const outBlock = s.out ? `<section class="card-white sub-out" id="sub-out"><h3>Ready to send</h3>
      <p class="muted small">Send this to the organizer (${esc(chosen.organizerName || short(chosen.organizer))}), for example where the round was announced. They open the link, check it, and add your project.</p>
      <textarea class="input" readonly rows="11" aria-label="Message for the organizer">${esc(s.out.message)}</textarea>
      <div class="cta-row"><button class="btn btn-primary btn-sm" data-action="sub-copy-msg">Copy message</button><button class="btn btn-ghost btn-sm" data-action="sub-copy-link">Copy organizer link only</button></div>
      <ol class="small sub-steps"><li>The organizer reviews your submission and adds the project.</li><li>Check the round page to see it listed, then tell people to back it.</li><li>Gifts and matching reach your payout address when the round is paid out. Double-check the address: <b>it can’t be changed afterwards</b>.</li></ol></section>` : "";
  return `<main class="wrap section narrow">${head}${missing}
    <form class="card-white form-card" data-form="submit" style="margin-top:24px" novalidate>
      ${f("Round", `<select class="input" data-sub="round" name="round">${opts}</select>`, "round", "Only rounds that are still open can take projects.")}
      <div class="sub-round"><b>${esc(chosen.name)}</b> <span class="muted small">· pool ${esc(fmtGnot(chosen.pool))} · gifts ${esc(fmtGnot(chosen.minDonation))} to ${esc(fmtGnot(chosen.perDonorCap))} per person · ${chosen.projects.length} ${chosen.projects.length === 1 ? "project" : "projects"} so far</span>
        ${blurb ? `<p class="muted small">${esc(blurb)}</p>` : ""}${chosen.demo ? demoBanner(chosen) : `<p class="fine-left">Versura does not vet organizers. Make sure you know who runs this round before you submit.</p>`}</div>
      ${f("Project name", `<input class="input" data-sub="name" name="name" maxlength="${LIMITS.name}" value="${esc(s.name)}" autocomplete="off" placeholder="e.g. Lamplight Library Nights">`, "name")}
      ${f("What will it do?", `<textarea class="input" data-sub="desc" name="desc" rows="3" maxlength="${LIMITS.desc}" placeholder="One or two sentences backers will read.">${esc(s.desc)}</textarea>`, "desc", `Up to ${LIMITS.desc} characters.`)}
      ${f("Payout address", `<input class="input mono" data-sub="payout" name="payout" value="${esc(s.payout)}" autocomplete="off" spellcheck="false" placeholder="g1…">`, "payout", "The address that receives your project’s gifts and matching. Use one you control; it can’t be changed after the project is added.")}
      ${state.me ? `<div><button type="button" class="btn btn-ghost btn-sm" data-action="sub-use-me">Use my connected wallet (${esc(short(state.me))})</button></div>` : ""}
      ${f("How can the organizer reach you? (optional)", `<input class="input" data-sub="contact" name="contact" maxlength="${LIMITS.contact}" value="${esc(s.contact)}" autocomplete="off" placeholder="e.g. a Discord handle">`, "contact", "Only included in the message you copy.")}
      <label class="check"><input type="checkbox" data-sub="consent" name="consent" ${s.consent ? "checked" : ""}> <span>I control this payout address and agree to my project being listed in this round.</span></label>${err("consent")}${err("round")}
      ${chosen.openSubmissions ? `<p class="help-line">This round lets teams add their own project. ${chosen.participantsOnly ? `It is listed as pending until ${chosen.approvalsNeeded} ${chosen.approvalsNeeded === 1 ? "approval" : "approvals"} from the organizer or a co-curator, and you cannot give to this round until it is approved.` : "It is listed on-chain straight away."} It <b>can’t be edited or removed</b>. Each name can add one project per round.</p>` : `<p class="fine-left">This round’s organizer adds projects, so you’ll prepare a message for them.</p>`}
      <button class="btn btn-primary btn-lg">${chosen.openSubmissions ? (state.me ? "Add my project now" : "Connect wallet to add my project") : "Prepare my submission"}</button></form>${outBlock}</main>`;
}

function prepareSubmission() {
  const s = state.sub, all = state.all || [], open = all.filter((r) => phase(r, state.tip).key === "open");
  const round = open.find((r) => r.id === (s.roundId ?? state.route.id)) ?? open[0];
  if (!round) return;
  const v = validateSubmission({ name: s.name, desc: s.desc, payout: s.payout, contact: s.contact, consent: s.consent }, round);
  s.roundId = round.id; s.errors = v.errors; s.out = null;
  if (v.ok && round.openSubmissions) { render(); return directSubmit(round, v.clean); }
  if (v.ok) {
    const link = `${location.origin}${location.pathname}#/round/${round.id}?${encodePrefill(v.clean)}`;
    s.out = { link, message: buildMessage({ round, sub: v.clean, link }) };
  }
  render();
  if (v.ok) $("#sub-out")?.scrollIntoView({ behavior: "smooth", block: "center" });
}
async function settleChallenge(id) {
  if (!state.me) { try { await connect(); } catch (e) { toast(e.message); } return; }
  try { await callRealm("Settle", [Number(id)], "", CONFIG.challengesRealm); toast("Settled."); setTimeout(() => refresh(true), 1500); } catch (e) { toast(explain(e.message)); }
}
async function approveProject(pid) {
  const round = state.round; if (!round) return;
  if (!state.me) { try { await connect(); } catch (e) { toast(e.message); } return; }
  try { await callRealm("ApproveProject", [round.id, Number(pid)]); toast("Approval recorded."); setTimeout(() => refresh(true), 1500); } catch (e) { toast(explain(e.message)); }
}
const bondSend = (round) => (round.submissionBond > 0n ? `${round.submissionBond}ugnot` : "");
async function directSubmit(round, clean) {
  if (!state.me) { try { await connect(); } catch (e) { return toast(e.message); } return; }
  if (!(await hasName(state.me).catch(() => true))) return toast("You need a registered name first. It is free: use “Register your name” on any round page.");
  try {
    await callRealm("SubmitProject", [round.id, clean.name, clean.desc, clean.payout], bondSend(round));
    toast(round.participantsOnly ? `Submitted. It needs ${round.approvalsNeeded} approval(s) before it can receive gifts.` : "Your project was added."); Object.assign(state.sub, { name: "", desc: "", payout: "", contact: "", consent: false, errors: {} });
    location.hash = `#/round/${round.id}`;
  } catch (e) { toast(explain(e.message)); }
}
async function copyText(text, ok) { try { await navigator.clipboard.writeText(text); toast(ok); } catch { toast("Could not copy. Select the text and copy it by hand."); } }

function howView() {
  return `
  <main class="wrap section">
    <div class="center narrow"><span class="pill">How it works</span><h1 class="h-md">Why many small gifts beat one big one</h1>
    <p class="lead">Quadratic funding asks a simple question: how many people care? Try it below.</p></div>
    <section class="explorer card-white" aria-label="Try quadratic matching">
      <div class="ex-grid">
        <div class="ex-col"><h3>Project A</h3><label>Backers <output id="ex-a-n">10</output><input type="range" id="ex-a-nr" min="1" max="30" value="10"></label>
          <label>Each gives <output id="ex-a-g">1</output> GNOT<input type="range" id="ex-a-gr" min="1" max="10" value="1"></label></div>
        <div class="ex-col"><h3>Project B</h3><label>Backers <output id="ex-b-n">1</output><input type="range" id="ex-b-nr" min="1" max="30" value="1"></label>
          <label>Each gives <output id="ex-b-g">10</output> GNOT<input type="range" id="ex-b-gr" min="1" max="30" value="10"></label></div>
      </div>
      <div id="ex-out" class="ex-out" aria-live="polite"></div>
    </section>
    <div class="grid3 steps" style="margin-top:36px">
      <div class="card-navy step"><div class="ico">${iconGive()}</div><h3>The round</h3><p>An organizer funds a matching pool and lists projects. People give within a minimum and a per-person limit.</p></div>
      <div class="card-navy step"><div class="ico">${iconCrowd()}</div><h3>The match</h3><p>For each project we add up the square roots of each person’s total, square that sum, and subtract the money given. The extra is its weight.</p></div>
      <div class="card-navy step"><div class="ico">${iconCheck()}</div><h3>The proof</h3><p>The same integer math runs in the realm and in this page. Everything rounds down, and the books always balance.</p></div>
    </div>
    <section class="card-white limits"><h3>Limits we state openly</h3><ul>
      <li>A registered name is not proof of one human. One person can register several names.</li>
      <li>Collusion between real donors is not detected.</li>
      <li>Caps and minimums reduce the damage but do not remove it. This is Sybil mitigation, not Sybil resistance.</li>
      <li>Anyone can recompute any round from on-chain state, so cheating leaves a public trail.</li></ul></section>
    <section class="narrow" style="margin-top:44px"><h2 class="center">Questions</h2>${faqHtml()}</section>
    <section class="narrow">${nameHelp()}</section>
    ${fold("For the curious: why it is built this way, proof, and developer links", `<div>${whySection({ id: CONFIG.showcase })}${compareSection()}${proofSection({ id: CONFIG.showcase })}<p class="center"><a class="link" href="#/lab">Fairness Lab</a> · <a class="link" href="#/plan">Round planner</a> · <a class="link" href="#/docs">Docs</a></p></div>`, "curious")}
  </main>`;
}

/* ---------- explorer (how page) ---------- */
/** One honest sentence about who wins the explorer, and why. */
function exSay(A, B, m) {
  if (m[0] === 0n && m[1] === 0n) return "Nobody has more than one backer, so nobody earns a match and the pool is returned.";
  if (m[0] === m[1]) return "Even support, so an even split.";
  const [w, l, wn, ln] = m[0] > m[1] ? ["Project A", "Project B", A, B] : ["Project B", "Project A", B, A];
  if (wn.n > ln.n) return `${w} gets more matching: more people backed it.`;
  if (wn.n === ln.n) return `${w} gets more matching: same number of backers, but each gave more.`;
  return `${w} gets more matching even though fewer people backed it. Matching grows with the number of people and also with how much each gives, so here ${wn.n} larger gifts outweigh ${ln.n} smaller ones. One person alone still earns nothing.`;
}

function wireExplorer() {
  if (!$("#ex-out")) return;
  const val = (id) => BigInt($(id).value);
  const update = () => {
    const A = { n: val("#ex-a-nr"), g: val("#ex-a-gr") }, B = { n: val("#ex-b-nr"), g: val("#ex-b-gr") };
    $("#ex-a-n").textContent = A.n; $("#ex-a-g").textContent = A.g; $("#ex-b-n").textContent = B.n; $("#ex-b-g").textContent = B.g;
    const mk = (x) => projectScore(Array.from({ length: Number(x.n) }, () => x.g * UGNOT));
    const sa = mk(A), sb = mk(B), pool = 100n * UGNOT;
    const { matches } = allocate(pool, [excess(sa.s, sa.d), excess(sb.s, sb.d)]);
    const total = (x, m) => x.n * x.g * UGNOT + m;
    const row = (name, x, m) => `<div class="ex-row"><b>${name}</b><span>${x.n} × ${x.g} GNOT = ${x.n * x.g} GNOT given</span><span class="m">+ ${esc(fmtGnot(m))} match</span><b>${esc(fmtGnot(total(x, m)))}</b></div>`;
    $("#ex-out").innerHTML = `<p class="muted small">Matching pool: 100 GNOT</p>${row("Project A", A, matches[0])}${row("Project B", B, matches[1])}
      <p class="ex-say">${exSay(A, B, matches)}</p>`;
  };
  document.querySelectorAll("#ex-out ~ *, .explorer input").forEach(() => {});
  document.querySelectorAll(".explorer input[type=range]").forEach((el) => el.addEventListener("input", update));
  update();
}

/* ---------- donate flow ---------- */
const dlg = $("#donate");
const dstate = { project: 0, amount: "1", before: 0n, busy: false, done: null, err: "", named: true, nym: "" };

async function openDonate(projectId) {
  const round = state.round;
  if (!round || phase(round, state.tip).key !== "open") return;
  dstate.project = projectId || sorted(round)[0]?.id; dstate.amount = "1"; dstate.done = null; dstate.err = ""; dstate.busy = false;
  renderDonate(); dlg.showModal();
  refreshBefore();
}

async function refreshBefore() {
  dstate.before = 0n;
  if (state.me && !CONFIG.sample) dstate.named = await hasName(state.me).catch(() => true);
  if (state.me && !CONFIG.sample && state.round) {
    try { dstate.before = await donorTotal(state.round.id, dstate.project, state.me); } catch { /* keep 0 */ }
  }
  renderDonate();
}

function renderDonate() {
  const round = state.round, d = dstate;
  if (!round) return;
  const proj = round.projects.find((p) => p.id === d.project);
  const amt = parseGnot(d.amount);
  const problem = amt == null ? "Enter an amount like 1 or 2.5." : checkDonation({ amount: amt, before: d.before, min: round.minDonation, cap: round.perDonorCap });
  let prev = null;
  if (amt != null && !problem && proj) {
    prev = previewDonation({ pool: round.pool, maxBps: round.maxMatchBps, projects: round.projects.map((p) => ({ id: p.id, s: p.s, d: p.d })), projectId: proj.id, before: d.before, amount: amt, bps: myBps(round) });
  }
  const backersAfter = proj ? proj.donors + (d.before > 0n ? 0 : 1) : 0;
  const send = amt != null ? `${amt}ugnot` : "";
  const content = d.done ? `
    <div class="success"><div class="check-big">✓</div><h2>Thank you!</h2>
      <p>Your gift of <b>${esc(fmtGnot(amt))}</b> to <b>${esc(proj?.name)}</b> is in.</p>
      <p class="muted small">The numbers on the page refresh in a moment.${d.done.hash ? ` Transaction <code>${esc(d.done.hash.slice(0, 10))}…</code>` : ""}</p>
      <button class="btn btn-primary" data-action="close-donate">Done</button></div>` : `
    <h2 id="donate-title">Back a project</h2>
    ${demoBanner(round)}
    <label class="field"><span>Project</span><select id="d-project" class="input">${sorted(round).map((p) => `<option value="${p.id}" ${p.id === d.project ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    <label class="field"><span>Amount (GNOT)</span><input id="d-amount" class="input" inputmode="decimal" value="${esc(d.amount)}" autocomplete="off" aria-describedby="d-help"></label>
    <div class="presets">${["1", "2", "5"].map((v) => `<button type="button" class="chip" data-action="preset" data-v="${v}">${v} GNOT</button>`).join("")}</div>
    <p id="d-help" class="help-line ${problem ? "bad" : ""}" role="status">${problem ? esc(problem) : d.before > 0n ? `You have already given ${esc(fmtGnot(d.before))} here.` : `Gifts from ${esc(fmtGnot(round.minDonation))} to ${esc(fmtGnot(round.perDonorCap))} per person for each project. The limit keeps any one wallet from deciding the result.`}</p>
    ${prev && backersAfter < 2 ? `<div class="preview preview-hint"><b>This project needs a second backer to earn a match</b>
      <span>${proj.donors === 0 ? "You would be its first backer." : "You would be its only backer."} Matching rewards how many different people give, so with one backer the match stays at 0. Your gift still reaches the project in full.</span></div>` : ""}
    ${prev && backersAfter >= 2 ? `<div class="preview"><b>Your ${esc(fmtGnot(amt))} adds about ${esc(fmtGnot(prev.added))} of matching</b>
      <span>${esc(proj.name)} goes from ${esc(fmtGnot(prev.matchBefore))} to ${esc(fmtGnot(prev.matchAfter))}${prev.rankAfter < prev.rankBefore ? ` and moves from #${prev.rankBefore} to #${prev.rankAfter} of ${prev.count}` : ` (#${prev.rankAfter} of ${prev.count})`}.</span>
      <em>An estimate: it changes as others give.</em></div>` : ""}
    ${isWeighted(round) ? `<p class="help-line">${myBps(round) >= 10000 ? "You are on this round’s allowlist: your gift counts fully for matching." : `This round has an allowlist and your wallet is not on it, so your gift counts at ${pct(myBps(round))} for matching (the preview above includes this). The project still receives your full gift.`}</p>` : ""}
    <p class="fees muted small">Network fee ≈ ${COSTS.gasGnot} GNOT, plus a refundable storage deposit of ≈ ${COSTS.storageGnot} GNOT the first time you back a project. Approximate.</p>
    ${state.me && d.named === false ? `<div class="reg-inline"><b>One quick step: pick a name (free)</b>
      <p class="muted small">Giving needs a name in the Gno registry, so each gift comes from a named account. You only do this once.</p>
      <div class="inline-form"><input class="input" id="d-nym" value="${esc(d.nym)}" placeholder="nym-yourname123" autocomplete="off" aria-label="Name to register">
      <button type="button" class="btn btn-primary btn-sm" data-action="register-inline" ${d.busy ? "disabled" : ""}>Register</button></div></div>` : ""}
    ${d.err ? `<p class="help-line bad" role="alert">${esc(d.err)}</p>` : ""}
    <div class="dlg-actions"><button class="btn btn-ghost" data-action="close-donate">Cancel</button>
      <button class="btn btn-primary" data-action="confirm-donate" ${problem || d.busy || (state.me && d.named === false) ? "disabled" : ""}>${d.busy ? "Waiting for wallet…" : state.me ? `Give ${esc(fmtGnot(amt ?? 0n))}` : "Connect wallet to give"}</button></div>
    <details class="cmd"><summary>No wallet? Use gnokey</summary><code>${esc(gk("Donate", [round.id, d.project], send))}</code></details>`;
  $("#donate-body").innerHTML = content;
}

async function registerInline() {
  const d = dstate, el = $("#d-nym"), nym = (el?.value || "").trim(); d.nym = nym;
  if (!/^nym-[a-z]{5,13}\d{3}$/.test(nym)) { d.err = "Use nym-, then 5–13 lowercase letters, then 3 digits, like nym-bluefox123."; return renderDonate(); }
  d.busy = true; d.err = ""; renderDonate();
  try { await callRealm("Register", [nym], "", "gno.land/r/sys/namereg/v0"); state.name = nym; d.named = true; toast(`Registered ${nym}.`); }
  catch (e) { d.err = explain(e.message); }
  d.busy = false; renderDonate();
}

async function confirmDonate() {
  const d = dstate, round = state.round, amt = parseGnot(d.amount);
  if (amt == null) return;
  if (CONFIG.sample) { d.err = "Sample mode is read-only."; return renderDonate(); }
  d.busy = true; d.err = ""; renderDonate();
  try {
    if (!state.me) await connect();
    if (!CONFIG.sample && !(await hasName(state.me).catch(() => true))) {
      d.named = false; d.err = ""; d.busy = false; renderDonate(); return;
    }
    const res = await callRealm("Donate", [round.id, d.project], `${amt}ugnot`);
    d.done = { hash: res?.data?.hash || "" }; toast("Gift sent. Thank you!");
    setTimeout(() => refresh(true), 1500);
  } catch (e) { d.err = explain(e.message); }
  d.busy = false; renderDonate();
  if (d.done) burst(dlg);
}

/* ---------- actions ---------- */
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3600);
}

async function chainAction(label, func, args) {
  if (CONFIG.sample) return toast("Sample mode is read-only.");
  try { await callRealm(func, args); toast(`${label} sent.`); setTimeout(() => refresh(true), 1500); }
  catch (e) { toast(explain(e.message)); }
}

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-action]"); if (!el) return;
  const a = el.dataset.action, round = state.round;
  if (a === "connect") { try { await connect(); } catch (e) { toast(e.message); } }
  else if (a === "wallet-menu") { if (confirm("Disconnect this wallet from Versura?")) disconnect(); }
  else if (a === "donate") openDonate(Number(el.dataset.project));
  else if (a === "close-donate") dlg.close();
  else if (a === "preset") { dstate.amount = el.dataset.v; renderDonate(); }
  else if (a === "confirm-donate") confirmDonate();
  else if (a === "retry") refresh(true);
  else if (a === "audit") runAudit();
  else if (a === "verify") runVerify();
  else if (a === "approve") approveProject(el.dataset.project);
  else if (a === "settle") settleChallenge(el.dataset.id);
  else if (a === "claim-gift") chainAction("Claim", "ClaimDonation", [round.id, Number(el.dataset.project)]);
  else if (a === "claim-bond") chainAction("Claim", "ClaimBond", [round.id, Number(el.dataset.project)]);
  else if (a === "reject") { if (confirm("Vote to reject this project? A rejection cannot be undone.")) chainAction("Rejection vote", "RejectProject", [round.id, Number(el.dataset.project)]); }
  else if (a === "cancel-round") { if (confirm("Vote to cancel this round? If it passes, it cannot be undone.")) chainAction("Cancel vote", "CancelRound", [round.id]); }
  else if (a === "mech") runMech();
  else if (a === "report") runReport();
  else if (a === "report-copy") copyReport();
  else if (a === "copy-code") { const pre = el.closest(".codebox")?.querySelector("pre"); if (pre) copyText(pre.textContent, "Copied."); }
  else if (a === "sub-use-me") { state.sub.payout = state.me; state.sub.out = null; render(); }
  else if (a === "sub-copy-msg") copyText(state.sub.out?.message ?? "", "Message copied.");
  else if (a === "sub-copy-link") copyText(state.sub.out?.link ?? "", "Link copied.");
  else if (a === "advisor-explain") explainAdvice();
  else if (a === "reload-mine") { state.mine = null; render(); }
  else if (a === "receipt-copy") { const t = currentReceipt(); if (t) copyText(t, "Receipt copied."); }
  else if (a === "receipt-dl") { const t = currentReceipt(); if (t) { const url = URL.createObjectURL(new Blob([t], { type: "text/plain" })), l = document.createElement("a"); l.href = url; l.download = `versura-receipt-round-${state.round.id}.txt`; l.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } }
  else if (a === "register-inline") registerInline();
  else if (a === "scroll-down") { ev.preventDefault(); document.querySelector(".band-cream")?.scrollIntoView({ behavior: "smooth" }); }
  else if (a === "finalize") chainAction("Finalize", "Finalize", [round.id]);
  else if (a === "distribute") chainAction("Payout", "Distribute", [round.id, 25]);
  else if (a === "refund") chainAction("Refund", "RefundRemainder", [round.id]);
  else if (a === "toggle-compare") { state.compare = !state.compare; render(); }
  else if (a === "share") {
    const url = location.href;
    try { if (navigator.share) await navigator.share({ title: "Versura results", url }); else { await navigator.clipboard.writeText(url); toast("Link copied."); } } catch { /* cancelled */ }
  }
});

document.addEventListener("input", (ev) => {
  const k = ev.target?.dataset?.sub; if (!k || k === "round") return;
  state.sub[k] = ev.target.type === "checkbox" ? ev.target.checked : ev.target.value;
  if (state.sub.out) { state.sub.out = null; $("#sub-out")?.remove(); } // edited after preparing: the old message is stale
  if (state.sub.errors[k]) { delete state.sub.errors[k]; ev.target.closest(".field")?.querySelector(".field-err")?.remove(); }
});
document.addEventListener("change", (ev) => {
  if (ev.target?.dataset?.sub !== "round") return;
  state.sub.roundId = Number(ev.target.value); state.sub.out = null; state.sub.errors = {}; render();
});
dlg.addEventListener("input", (ev) => {
  if (ev.target.id === "d-amount") { dstate.amount = ev.target.value; const pos = ev.target.selectionStart; renderDonate(); const i = $("#d-amount"); i.focus(); i.setSelectionRange(pos, pos); }
});
dlg.addEventListener("change", (ev) => { if (ev.target.id === "d-project") { dstate.project = Number(ev.target.value); renderDonate(); refreshBefore(); } });
dlg.addEventListener("click", (ev) => { if (ev.target === dlg) dlg.close(); });

async function handleForms(form) {
  const kind = form.dataset.form, v = (n) => (form.elements[n]?.value ?? "").trim();
  const fail = (m) => { const e = $("#new-err"); if (e && kind === "new-round") e.textContent = m; else toast(m); };
  if (CONFIG.sample) return toast("Sample mode is read-only.");
  if (!state.me) { try { await connect(); } catch (e) { toast(e.message); } return; }
  if (!(await hasName(state.me).catch(() => true))) return fail("You need a registered name first. It is free: use “Register your name” on any round page.");
  try {
    if (kind === "new-round") {
      const pool = parseGnot(v("pool")), min = parseGnot(v("min")), cap = parseGnot(v("cap")), days = Number(v("days"));
      if (!v("name")) return fail("Give the round a name.");
      if (pool == null || pool <= 0n) return fail("Enter a matching pool like 20.");
      if (min == null || min <= 0n || cap == null || cap < min) return fail("The most one person can give must be at least the smallest gift.");
      if (!(days >= 1 && days <= 60)) return fail("Choose between 1 and 60 days.");
      const share = v("share") ? Number(v("share")) : 0;
      if (!(share >= 0 && share <= 100)) return fail("The share cap is a percentage from 0 to 100.");
      if (v("link") && !/^https:\/\//.test(v("link"))) return fail("The link must start with https://");
      const tip = state.tip || (await getTip()), end = tip.height + Math.round((days * 86400) / tip.secPerBlock);
      const btn = form.querySelector("button"); btn.disabled = true; btn.textContent = "Waiting for wallet…";
      try { await callRealm("CreateRound", [v("name"), v("description"), v("link"), end, min, cap, Math.round(share * 100), "false", ...(CAN_OPEN ? [String(form.elements.open?.checked === true)] : []), ...(CAN_ALLOW ? [form.elements.unlisted?.value ?? "10000"] : []), ...(CAN_PART ? [String(form.elements.part?.checked === true), form.elements.part?.checked ? form.elements.approvals.value : "0"] : [])], `${pool}ugnot`); }
      finally { btn.disabled = false; btn.textContent = "Start the round"; }
      toast("Round created."); const n = await roundCount(); location.hash = `#/round/${n}`;
    } else if (kind === "topup") {
      const amt = parseGnot(v("amount")); if (amt == null || amt <= 0n) return toast("Enter an amount like 5.");
      await callRealm("TopUpPool", [state.round.id], `${amt}ugnot`); toast("Added to the pool. Thank you!"); setTimeout(() => refresh(true), 1500);
    } else if (kind === "sponsor") {
      const sv = validateChallenge({ projectId: v("project"), bonus: v("bonus"), minMatch: v("minMatch") }, state.round); if (!sv.ok) return toast(sv.error);
      await callRealm("CreateChallenge", sv.args, sv.send, CONFIG.challengesRealm); toast("Challenge created. The bonus is locked until the round is paid out."); setTimeout(() => refresh(true), 1500);
    } else if (kind === "post-update") {
      const uv = validateUpdate({ milestone: v("milestone"), status: v("status"), text: v("text"), link: v("link") }); if (!uv.ok) return toast(uv.error);
      const c = uv.clean; await callRealm("PostUpdate", [state.round.id, Number(v("project")), c.milestone, c.status, c.text, c.link], "", CONFIG.updatesRealm); toast("Update published."); form.reset(); setTimeout(() => refresh(true), 1500);
    } else if (kind === "set-review") {
      const hours = Number(v("hours"));
      if (!v("hours") || !(hours >= 0 && hours <= 720)) return toast("Enter the number of hours, from 0 to 720.");
      const blocks = Math.min(1000000, Math.round((hours * 3600) / (state.tip?.secPerBlock || 5)));
      await callRealm("SetReviewWindow", [state.round.id, blocks]); toast("Saved."); setTimeout(() => refresh(true), 1500);
    } else if (kind === "reduce-weight") {
      await callRealm("ReduceWeight", [state.round.id, v("donor"), v("bps"), v("reason")]); toast("Vote recorded. The weight changes once two curators agree."); form.reset(); setTimeout(() => refresh(true), 1500);
    } else if (kind === "reply-cut") {
      await callRealm("ReplyToCut", [state.round.id, v("reply")]); toast("Reply published."); setTimeout(() => refresh(true), 1500);
    } else if (kind === "set-bond") {
      const bond = parseGnot(v("amount"));
      if (bond == null) return toast("Enter an amount like 1 or 2.5.");
      await callRealm("SetSubmissionBond", [state.round.id, bond.toString()]); toast("Bond set."); setTimeout(() => refresh(true), 1500);
    } else if (kind === "add-curator") {
      const c = v("curator"); if (!/^g1[a-z0-9]{38}$/.test(c)) return toast("The address should start with g1 and be 40 characters.");
      await callRealm("AddCurator", [state.round.id, c]); toast("Co-curator added."); form.reset(); setTimeout(() => refresh(true), 1500);
    } else if (kind === "list-wallets") {
      const list = [...new Set(v("wallets").split(/[\s,;]+/).filter(Boolean))];
      if (!list.length) return toast("Paste at least one wallet address.");
      const badAddr = list.find((a) => !/^g1[a-z0-9]{38}$/.test(a)); if (badAddr) return toast(`“${badAddr.slice(0, 12)}…” is not a valid address.`);
      if (list.length > 50) return toast("List at most 50 wallets at a time.");
      await callRealm("ListWallets", [state.round.id, list.join(",")]); toast(state.round.participantsOnly && state.round.approvalsNeeded > 1 ? "Recorded. A wallet is listed once enough curators name it." : `Listed ${list.length} ${list.length === 1 ? "wallet" : "wallets"}.`); form.reset(); setTimeout(() => refresh(true), 1500);
    } else if (kind === "submit-project") {
      const sv = validateSubmission({ name: v("pname"), desc: v("pdesc"), payout: v("payout"), consent: true }, state.round); if (!sv.ok) return toast(Object.values(sv.errors)[0]);
      await callRealm("SubmitProject", [state.round.id, sv.clean.name, sv.clean.desc, sv.clean.payout], bondSend(state.round)); toast("Your project was added."); form.reset(); state.prefill = null; setTimeout(() => refresh(true), 1500);
    } else if (kind === "add-project") {
      if (!/^g1[a-z0-9]{38}$/.test(v("payout"))) return toast("The payout address should start with g1 and be 40 characters.");
      await callRealm("AddProject", [state.round.id, v("pname"), v("pdesc"), v("payout")]); toast("Project added."); form.reset(); if (state.prefill) { state.prefill = null; history.replaceState(null, "", `${location.pathname}#/round/${state.round.id}`); } setTimeout(() => refresh(true), 1500);
    }
  } catch (e) { fail(explain(e.message)); }
}

// Every form that sends a transaction. A form missing here would reload the page and send nothing.
const CHAIN_FORMS = ["new-round", "topup", "add-project", "submit-project", "list-wallets", "add-curator", "sponsor", "post-update", "set-bond", "set-review", "reduce-weight", "reply-cut"]
  .map((n) => `[data-form=${n}]`).join(", ");
document.addEventListener("submit", async (ev) => {
  const adv = ev.target.closest("[data-form=advisor]"); if (adv) { ev.preventDefault(); return runAdvisor(adv); }
  const sf = ev.target.closest("[data-form=submit]"); if (sf) { ev.preventDefault(); return prepareSubmission(); }
  const chainForm = ev.target.closest(CHAIN_FORMS);
  if (chainForm) { ev.preventDefault(); return handleForms(chainForm); }
  const f = ev.target.closest("[data-form=register]"); if (!f) return;
  ev.preventDefault();
  const nym = f.nym.value.trim();
  if (!/^nym-[a-z]{5,13}\d{3}$/.test(nym)) return toast("Use nym-, 5–13 lowercase letters, then 3 digits.");
  if (CONFIG.sample) return toast("Sample mode is read-only.");
  try { await callRealm("Register", [nym], "", "gno.land/r/sys/namereg/v0"); toast(`Registered ${nym}.`); state.name = nym; state.ready = null; render(); setTimeout(ensureReady, 1500); }
  catch (e) { toast(explain(e.message)); }
});

/* ---------- routing and render ---------- */
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, ""), qi = raw.indexOf("?");
  const parts = (qi < 0 ? raw : raw.slice(0, qi)).split("/").filter(Boolean);
  return { ...routeFor(parts), q: new URLSearchParams(qi < 0 ? "" : raw.slice(qi + 1)) };
}
function routeFor(parts) {
  if (parts[0] === "how") return { name: "how" };
  if (parts[0] === "docs") return { name: "docs", slug: parts[1] || "start" };
  if (parts[0] === "submit") return { name: "submit", id: Number(parts[1]) || 0 };
  if (parts[0] === "lab") return { name: "lab" };
  if (parts[0] === "plan") return { name: "plan" };
  if (parts[0] === "me") return { name: "me" };
  if (parts[0] === "rounds") return { name: "rounds" };
  if (parts[0] === "new") return { name: "new" };
  if (parts[0] === "verify" && parts[1]) return { name: "verify", id: Number(parts[1]) };
  if (parts[0] === "round" && parts[1]) return { name: parts[2] === "results" ? "results" : "round", id: Number(parts[1]) };
  return { name: "home" };
}

function render() {
  const r = state.route;
  let body;
  if (state.loading && !state.round && !isStatic(r)) body = skeleton();
  else if (state.error && !isStatic(r)) body = errorView(state.error);
  else body = r.name === "docs" ? docsView(r.slug, { realm: CONFIG.realm, chainId: CONFIG.chainId, rpc: CONFIG.rpc, explorer: CONFIG.explorer, faucet: CONFIG.faucet, roundId: state.count > 0 ? (state.round?.id ?? state.count) : 1 }) : r.name === "submit" ? submitView() : r.name === "lab" ? labView() : r.name === "plan" ? planView() : r.name === "how" ? howView() : r.name === "me" ? meView() : r.name === "rounds" ? roundsView() : r.name === "new" ? newRoundView() : r.name === "round" ? roundView() : r.name === "results" ? resultsView() : r.name === "verify" ? verifyView() : homeView();
  const skel = state.loading && !state.round && !isStatic(r);
  snapshot(app);
  app.innerHTML = header() + body + footer();
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === (["how", "me", "rounds", "new", "lab", "submit", "docs"].includes(r.name) ? r.name : r.name === "plan" ? "new" : "home")));
  if (r.name === "how") wireExplorer();
  if (r.name === "lab") wireLab();
  if (r.name === "plan") wirePlan();
  enhance(app, state.fresh && !skel);
  if (!skel) state.fresh = false;
  if (dlg.open) renderDonate();
}

async function refresh(force = false) {
  const r = state.route;
  if (isStatic(r)) return render();
  if (force) { state.loading = !state.round; render(); }
  try {
    const { round, tip, count } = await loadRound(["home", "me", "rounds", "new", "submit", "docs"].includes(r.name) ? 0 : r.id);
    if (r.name === "rounds" || r.name === "submit") state.all = await getRounds();
    // Background polls only redraw when the data really changed, and never while the visitor is typing.
    const sig = JSON.stringify([round, round ? phase(round, tip).key : "", count, state.all], (_, v) => (typeof v === "bigint" ? v.toString() : v));
    const typing = document.activeElement?.closest?.("#app") && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    const unchanged = !force && sig === state.sig && !state.error && !state.loading;
    Object.assign(state, { round, tip, count, error: "", loading: false });
    if (!typing) ensureReady();
    if (unchanged || (!force && typing)) return;
    state.sig = sig;
    ensureMyWeight(); ensureCurator();
    if (r.name === "verify" && round && !state.verify) { render(); return runVerify(); }
  } catch (e) {
    state.error = CONFIG.realm.includes("versura") ? "The network or realm didn’t answer. Check your connection and try again." : String(e.message);
    state.loading = false;
  }
  render();
}

function onRoute() {
  state.route = parseRoute(); state.round = null; state.compare = false; state.fresh = true; state.mine = null; state.audit = null; state.advice = null; state.verify = null; state.mech = null; state.report = null; state.donorCache = null;
  state.prefill = state.route.name === "round" ? decodePrefill(state.route.q) : null;
  if (state.route.name === "submit" && state.route.id) { state.sub.roundId = state.route.id; state.sub.out = null; }
  window.scrollTo(0, 0);
  refresh(true);
}

onAccount(async (acc) => {
  state.me = acc?.address || ""; state.name = ""; state.myW = null; state.cur = null;
  render(); ensureMyWeight(); ensureCurator(); ensureReady();
  if (dlg.open && state.me) refreshBefore();
});

window.addEventListener("hashchange", onRoute);
setInterval(() => { if (!document.hidden && !dlg.open && !isStatic(state.route)) refresh(false); }, CONFIG.pollMs);
initGlobal(app);
onRoute();

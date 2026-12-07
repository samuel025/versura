// In-app documentation. Pure functions that return HTML strings (callers pass the realm path and the
// explorer URL); worked numbers are computed with the same integer engine the realm uses, so they cannot
// drift from the real behaviour. STARTER_GNO is checked against examples/qf-starter/starter.gno by a test.
import { K, UGNOT, isqrt, excess, allocate, fmtGnot } from "./qf.js";

export const DOCS = [
  { slug: "start", title: "Start here", blurb: "What Versura is and the five-minute tour." },
  { slug: "matching", title: "How matching works", blurb: "The rule, with a worked example." },
  { slug: "give", title: "Back a project", blurb: "Steps, costs and what you see." },
  { slug: "run", title: "Run a round", blurb: "Every setting, and the round timeline." },
  { slug: "submit", title: "List your project", blurb: "Two ways in, depending on the round." },
  { slug: "verify", title: "Verify a payout", blurb: "Check the numbers without trusting us." },
  { slug: "build", title: "Build on the engine", blurb: "Import the math. Copy the starter." },
  { slug: "reference", title: "Contract reference", blurb: "Every function, rule and error." },
  { slug: "limits", title: "Limits and safety", blurb: "What it does not protect against." },
];

export const STARTER_GNO = String.raw`// Package starter is the smallest useful consumer of the Versura quadratic-funding engine.
// Copy this folder, change the module path in gnomod.toml to your own namespace, and build your
// rounds on top of Plan. r/grants shows a complete realm (funds, rounds, payouts) built the same way.
//
// Plan is a plain function, not a crossing one: it holds no state and moves no coins, so any realm
// or test can call it. Keep vectors_test.gno passing and your realm agrees with Versura's reference.
package starter

import (
	"strconv"

	"gno.land/p/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/qf"
)

// Plan splits pool across projects. totals[i] holds one entry per backer of project i: that backer's
// TOTAL for the project in ugnot (add repeat gifts together before calling). maxBps caps one project's
// match as basis points of the pool (0 = no cap). It returns each project's match and the refund.
func Plan(pool, maxBps uint64, totals [][]uint64) (matches []uint64, refund uint64) {
	excesses := make([]uint64, len(totals))
	for i, backers := range totals {
		var score, donated uint64
		for _, total := range backers {
			score += qf.ScoreDelta(0, total) // 1. each backer's term: floor(1e6 * sqrt(total))
			donated += total                 // 2. D: money actually given
		}
		excesses[i] = qf.Excess(score, donated) // 3. weight: max(0, S^2/1e12 - D)
	}
	return qf.Allocate(pool, excesses, maxBps) // 4. split the pool, rounding down
}

// Render shows one worked example so the realm page is not empty.
func Render(path string) string {
	m, r := Plan(50_000_000, 0, [][]uint64{{1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000}, {5_000_000}})
	return "# qf-starter\n\nFive backers giving 1 GNOT each versus one backer giving 5 GNOT, 50 GNOT pool:\n\n" +
		"| Project | Match (ugnot) |\n|---|---|\n| A (5 backers) | " + strconv.FormatUint(m[0], 10) +
		" |\n| B (1 backer) | " + strconv.FormatUint(m[1], 10) + " |\n\nRefund: " + strconv.FormatUint(r, 10) + " ugnot\n"
}
`;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const code = (text, lang = "") => `<div class="codebox"><button class="code-copy" data-action="copy-code" type="button" aria-label="Copy code">Copy</button><pre class="code" ${lang ? `data-lang="${lang}"` : ""}>${esc(text)}</pre></div>`;
const note = (html, kind = "") => `<div class="doc-note ${kind}">${html}</div>`;
const g = (u) => fmtGnot(u, { unit: false, maxFrac: 6 });

/** The worked example: three projects, each given 4 GNOT in total, pool 50 GNOT. */
export function workedExample() {
  const pool = 50n * UGNOT;
  const defs = [
    { name: "A", who: "4 people give 1 GNOT each", gifts: [1n, 1n, 1n, 1n].map((x) => x * UGNOT) },
    { name: "B", who: "2 people give 2 GNOT each", gifts: [2n, 2n].map((x) => x * UGNOT) },
    { name: "C", who: "1 person gives 4 GNOT", gifts: [4n * UGNOT] },
  ];
  const rows = defs.map((d) => {
    const terms = d.gifts.map((x) => isqrt(x * K * K)); // floor(1e6 * sqrt(gift in ugnot))
    const S = terms.reduce((a, b) => a + b, 0n), D = d.gifts.reduce((a, b) => a + b, 0n);
    return { ...d, terms, S, D, sq: (S * S) / (K * K), e: excess(S, D) };
  });
  const { matches, refund } = allocate(pool, rows.map((r) => r.e), 0n);
  rows.forEach((r, i) => (r.match = matches[i]));
  return { pool, rows, refund };
}

function matchingPage() {
  const w = workedExample();
  const tr = w.rows.map((r) => `<tr><th scope="row">${r.name}</th><td>${esc(r.who)}</td><td>${g(r.D)}</td><td>${g(r.sq)}</td><td>${g(r.e)}</td><td><b>${g(r.match)}</b></td></tr>`).join("");
  return `
  <p>Quadratic funding splits a shared <b>matching pool</b> by <i>how many people</i> back each project, not by how much money they give. Here is the whole rule.</p>
  <h3>The rule</h3>
  <ol class="steps-list">
    <li><b>Total per person.</b> Add up everything one person gave one project. Call it <code>d</code>.</li>
    <li><b>Score.</b> For each person take the square root of <code>d</code>. Add these up for the project to get <code>S</code>. Also add up the plain money: <code>D</code>.</li>
    <li><b>Weight.</b> <code>excess = max(0, S² − D)</code>. If everyone gave the same amount, this grows quickly with the number of people and slowly with the size of the gifts. One person on their own always gets <code>S² = D</code>, so zero.</li>
    <li><b>Split.</b> Each project gets <code>pool × its excess ÷ everyone's excess</code>, rounded down. Anything left over goes back to whoever funded the pool.</li>
  </ol>
  <h3>A worked example</h3>
  <p>Three projects each receive 4 GNOT in gifts, and the pool is ${g(w.pool)} GNOT. Only how the gifts are spread differs.</p>
  <div class="cmp-wrap"><table class="cmp doc-table"><thead><tr><th></th><th>Who gave</th><th>Given (D)</th><th>S² (GNOT)</th><th>Excess</th><th>Match (GNOT)</th></tr></thead><tbody>${tr}</tbody></table></div>
  <p class="muted small">Computed live in your browser with the same integer maths the realm uses. Unallocated remainder: ${w.refund.toString()} ugnot (rounding dust).</p>
  ${note("<b>Read it:</b> all three projects received the same money. A, with four backers, gets about three times B's match, and C, with one backer, gets nothing. That is the point: breadth of support is what the pool rewards. C's 4 GNOT still reaches C in full.")}
  <h3>The exact integer version</h3>
  <p>The realm uses only integers, so anyone can reproduce a result to the last unit. Each person's term is <code>floor(1,000,000 × √d)</code> with <code>d</code> in ugnot (1 GNOT = 1,000,000 ugnot), and <code>S²</code> is divided by 10¹² to get back to ugnot.</p>
  ${code(`term   = floor(1e6 * sqrt(d))          // one per person per project
S      = sum of terms
D      = sum of gifts
excess = max(0, S*S / 1e12 - D)
match  = floor(pool * excess / sum(all excess))
refund = pool - sum(match)`, "pseudocode")}
  <h3>Weights (optional, for allowlist rounds)</h3>
  <p>If the organizer turns on the allowlist, each backer carries a <b>weight</b> from 0% to 100%, fixed at their first gift to the round: listed wallets get 100% and the rest get the round's setting. Each backer's term is scaled by their weight, and the plain-money term <code>D</code> by the weight squared, so two half-weight backers are not treated as zero. The weights are stored on-chain and shown in each project's audit table, so a round can still be recomputed exactly. With every weight at 100% this is identical to the rule above.</p>
  ${code(`term   = floor( floor(1e6 * sqrt(d)) * weight_bps / 10000 )
money  = floor( d * weight_bps^2 / 1e8 )
S = sum of terms,  D = sum of money,  excess = max(0, S*S / 1e12 - D)`, "pseudocode")}
  <h3>Round settings that change the result</h3>
  <ul>
    <li><b>Per-person cap.</b> The most one person can give one project. It stops one wallet swinging a round.</li>
    <li><b>Project share cap (optional).</b> The most any one project can take, as a percentage of the pool. It is applied once and not redistributed, so the unused part goes to the refund.</li>
    <li><b>Two backers minimum.</b> A project needs at least two different people to earn any match.</li>
  </ul>`;
}

function startPage(ctx) {
  return `
  <p><b>Versura</b> runs quadratic funding rounds for Gno public goods. A matching pool is shared out by how many different people back each project. The payout is computed by a Gno realm on the Onyx testnet, so anyone can recompute it.</p>
  <div class="doc-cards">
    <a class="card-white doc-card" href="#/docs/give"><b>I want to give</b><span>Connect Adena, pick a project, sign once.</span></a>
    <a class="card-white doc-card" href="#/docs/submit"><b>I have a project</b><span>Add it to a round that accepts submissions.</span></a>
    <a class="card-white doc-card" href="#/docs/run"><b>I run a fund</b><span>Open a round with your own matching pool.</span></a>
    <a class="card-white doc-card" href="#/docs/build"><b>I build on Gno</b><span>Import the matching engine into your realm.</span></a>
  </div>
  <h3>The five-minute tour</h3>
  <ol class="steps-list">
    <li><b>Get testnet GNOT</b> from the faucet. It has no monetary value.</li>
    <li><b>Connect Adena.</b> Giving needs a name registered in the Gno registry. It is free, and the app registers it in one step.</li>
    <li><b>Back a project.</b> Before you sign, the app shows what your gift adds to the match.</li>
    <li><b>Wait for the round to end.</b> Anyone can then finalize it and pay out the projects. Each gets its gifts plus its match.</li>
    <li><b>Check it.</b> The <a class="link" href="#/verify/${ctx.roundId}">Verify</a> page recomputes the whole round from chain data.</li>
  </ol>
  ${note("<b>This is a testnet.</b> The rounds in the app are demos seeded by the project author with invented projects, labelled that way. They are not organic usage.", "warn")}
  <h3>Where to go next</h3>
  <ul><li><a class="link" href="#/docs/matching">How matching works</a>, if you want to know why breadth wins.</li><li><a class="link" href="#/how">The interactive explorer</a>, where you move the sliders and watch the match change.</li><li><a class="link" href="#/lab">Fairness Lab</a>, to try to cheat it.</li><li><a class="link" href="#/docs/reference">Contract reference</a>, for every function.</li></ul>`;
}

function givePage(ctx) {
  return `
  <h3>What you need</h3>
  <ul><li>The <b>Adena</b> wallet, set to the Onyx testnet (<code>${esc(ctx.chainId)}</code>). The app asks Adena to switch if needed.</li><li>A little testnet GNOT from the <a class="link" href="${esc(ctx.faucet)}" target="_blank" rel="noopener">faucet</a>.</li><li>A <b>registered name</b>. The app offers to register one for you: one transaction, free.</li></ul>
  <h3>Steps</h3>
  <ol class="steps-list"><li>Open a round and pick a project.</li><li>Choose an amount. The app checks it against the round's minimum and per-person limit, and previews how much match it adds.</li><li>Press <b>Give</b> and approve in Adena. The realm holds the money until the round ends.</li><li>Give again to the same project any time. Repeat gifts are added together before scoring, so splitting a gift into pieces gains nothing.</li></ol>
  <h3>What it costs</h3>
  <p>The gift, plus about 0.3 GNOT in network fees and a refundable storage deposit of a few tenths of a GNOT the first time you back a project (approximate, measured on a local network).</p>
  <h3>Rules you will meet</h3>
  <ul><li>Each round has a <b>minimum gift</b> and a <b>per-person limit per project</b>.</li><li>A project's own payout address <b>cannot</b> give to it.</li><li>A project needs <b>two or more backers</b> to earn a match. A single backer's gift still reaches the project in full.</li><li>Your gift is final: there is no refund of a gift.</li></ul>
  <h3>Giving from the command line</h3>
  ${code(`gnokey maketx call -pkgpath ${ctx.realm} -func Donate \\
  -args 1 -args <PROJECT_ID> -send 1000000ugnot \\
  -gas-fee 300000ugnot -gas-wanted 40000000 \\
  -broadcast -chainid ${ctx.chainId} -remote ${ctx.rpc}:443 <YOUR_KEY>`, "sh")}
  <p class="muted small">Replace <code>1</code> with the round id and <code>1000000ugnot</code> with your gift (1,000,000 ugnot = 1 GNOT).</p>`;
}

function runPage(ctx) {
  return `
  <p>Anyone with a registered name can open a round. You put up the matching pool; everything else is fixed when the round starts.</p>
  <h3>The settings</h3>
  <div class="cmp-wrap"><table class="cmp doc-table"><thead><tr><th>Setting</th><th>What it does</th></tr></thead><tbody>
    <tr><th scope="row">Name, description, link</th><td>What donors read before giving. Description up to 800 characters; the link must start with <code>https://</code>.</td></tr>
    <tr><th scope="row">Matching pool</th><td>GNOT you send when you create the round. Anything the matching does not use comes back to you.</td></tr>
    <tr><th scope="row">Open for (days)</th><td>1 to 60 days. Giving and listing stop at the end block.</td></tr>
    <tr><th scope="row">Smallest gift</th><td>Blocks dust gifts used to fake breadth.</td></tr>
    <tr><th scope="row">Most one person gives</th><td>Per project. Keeps one wallet from swinging the result.</td></tr>
    <tr><th scope="row">Share cap (optional)</th><td>The most any one project can take, as a % of the pool.</td></tr>
    <tr><th scope="row">Participants-only (realm v4)</th><td>For hackathons and peer funding. Teams submit their projects, you and up to five co-curators approve each one (you choose how many approvals it takes, 1 to 6), and only approved teams count fully for matching. A team cannot fund its own project, and a team cannot give to the round until its own project is approved. Everyone else counts at the "unlisted" setting. Set it to 0% for a strict round.</td></tr>
    <tr><th scope="row">Matching power for unlisted wallets</th><td>Optional allowlist (realm v3). 100% (default) means no allowlist. At 25% or 0%, wallets you have not listed add less (or nothing) to the <i>match</i>; their gifts still reach the project in full. You list trusted wallets on the round page. A wallet's weight is fixed at its first gift, so list people before they give.</td></tr>
    <tr><th scope="row">Let teams add their own project</th><td>When on, any registered name can add one project to the round with no message to you. You can still add projects yourself. Nothing is vetted and a project cannot be removed, so only enable it if you are comfortable with that.</td></tr>
  </tbody></table></div>
  <h3>Timeline</h3>
  <ol class="steps-list">
    <li><b>Try your settings</b> in the <a class="link" href="#/plan">round planner</a>: describe a crowd, add an attacker, and see where the pool would land before you commit any money.</li>
    <li><b>Create</b> the round on the <a class="link" href="#/new">Start a round</a> page. You sign once and send the pool.</li>
    <li><b>List projects.</b> Add them yourself (name, description, payout address), or let teams add their own. Projects cannot be edited or removed, so check payout addresses.</li>
    <li><b>Share the round link.</b> Backers give until the end block. Sponsors can top up the pool.</li>
    <li><b>Finalize.</b> After the end block, anyone can lock in the matching.</li>
    <li><b>Pay out.</b> Anyone can run Distribute. Each project receives its gifts plus its match at its payout address.</li>
    <li><b>Take the refund.</b> Unused pool goes back to you with Claim refund.</li>
  </ol>
  ${note("<b>Versura does not vet organizers.</b> Donors are told to read what a round funds before giving. Write the description for them, and say who the projects are.")}
  <h3>Impact report</h3>
  <p>When a round is complete, its results page can build a plain-text report (money in, who got what, the biggest and smallest matches, and honest caveats) that you can copy and share.</p>`;
}

function submitPage() {
  return `
  <p>There are two ways to get a project into a round. Which one applies is set by the round's organizer when they create it.</p>
  <h3>A. The round accepts open submissions</h3>
  <p>The round page shows <b>Add your project</b>, and the <a class="link" href="#/submit">Submit a project</a> page lists these rounds tagged "open submissions".</p>
  <ol class="steps-list"><li>Pick the round.</li><li>Enter the project name, a short description (up to 400 characters) and the payout address.</li><li>Tick the box confirming you control the address, press <b>Add my project now</b>, and sign.</li><li>The project is listed on-chain straight away.</li></ol>
  ${note("<b>Check the payout address.</b> It receives your project's gifts and match, and a project <b>cannot be edited or removed</b> once added. Each name can add <b>one project per round</b>.", "warn")}
  <h3>B. The organizer adds projects</h3>
  <p>If the round does not accept open submissions, fill in the same form. The page prepares a message and a link for the organizer. They open the link while connected as the organizer, review it, and add the project with a pre-filled form. Nothing is stored or sent by Versura.</p>
  <h3>What makes a good listing</h3>
  <ul><li>A name people can recognise and a one-line description of what the money will do.</li><li>A payout address you control and can reach, ideally a wallet you use for the project.</li><li>No promises about returns. This is a testnet.</li></ul>`;
}

function verifyPage(ctx) {
  return `
  <p>You should not have to trust Versura's website. Every round can be rechecked from public chain data.</p>
  <h3>In the app</h3>
  <p>Open <a class="link" href="#/verify/${ctx.roundId}">Verify</a> on a round. Your browser reads every donor's total from the chain and recomputes everything with the same integer maths. It reports each check as pass, fail or skipped.</p>
  <h3>What is checked</h3>
  <ul>
    <li><b>The lists.</b> Every donor of every project was read, and the count matches what the realm reports.</li>
    <li><b>Donations and totals.</b> Per-project donations and the round total add up.</li>
    <li><b>Rules.</b> No gift is over the per-person cap or under the minimum, and no project's own payout address gave to it.</li>
    <li><b>Scores and matches.</b> Each project's score is rebuilt from donor totals, then the match is recomputed.</li>
    <li><b>Weights (allowlist rounds only).</b> Every donor's weight is either 100% or the round's unlisted setting, the same on every project, and each project's weighted money matches. The list itself is not checked: the verifier shows who had which weight, so you can see whether the right people were down-weighted.</li>
    <li><b>Project share cap and refund.</b> The optional cap and the refund are recalculated.</li>
    <li><b>The books.</b> Pool plus donations equals payouts plus refund, to the last unit, and the round's state is consistent.</li>
  </ul>
  <p>If a list cannot be read in full, the checks that depend on it are <b>skipped</b>, never passed.</p>
  <h3>The replay</h3>
  <p>The Verify page also shows the replay: for each project, every donor's term, <code>S</code>, <code>D</code>, the excess and the match, beside the figure the realm stored, marked "agrees" or not.</p>
  <h3>Without this website</h3>
  <p>The same checks run from a terminal against the public RPC and exit with an error if anything differs. You need Node 18 or newer and a copy of the Versura repository.</p>
  ${code(`node scripts/verify.mjs <round id> --replay --realm ${ctx.realm}`, "sh")}
  ${note("<b>What a pass means.</b> The numbers are consistent with the published rules. It does <b>not</b> prove the donors are different people. That is the limit of any registered-name gate, and the audit panel on each round looks at that side.")}`;
}

function buildPage(ctx) {
  const pkg = ctx.pkg;
  return `
  <p>The matching maths is a <b>pure package</b>. Any realm can import it and run its own rounds with its own funds. It holds no state and moves no coins.</p>
  ${code(pkg, "package path")}
  <h3>The four calls</h3>
  ${code(`import "${pkg}"

// 1. When a backer's TOTAL for a project goes from before to after (ugnot), add this to the project's score S:
delta := qf.ScoreDelta(before, after)   // floor(1e6*sqrt(after)) - floor(1e6*sqrt(before))
// 2. Keep D = the sum of the project's donations.
// 3. At settlement, each project's weight:
e := qf.Excess(score, donations)        // max(0, S*S/1e12 - D), integer
// 4. Split the pool (floors every division; optional per-project cap in basis points; 0 = none):
matches, refund := qf.Allocate(pool, excesses, 0)`, "gno")}
  <p class="muted small">Everything is <code>uint64</code> ugnot and integer-only, so any other realm or off-chain tool can recompute your result exactly.</p>
  <h3>The starter kit</h3>
  <p>This is the whole starter realm: a <code>Plan</code> function that turns backer totals into matches, plus a <code>Render</code> that shows a worked example.</p>
  ${code(STARTER_GNO, "gno")}
  <h3>Using it</h3>
  <ol class="steps-list">
    <li>Create a folder with this file as <code>starter.gno</code> and a <code>gnomod.toml</code> (below) in your own namespace. The last path element must equal the package name, or <code>gno lint</code> complains.</li>
    <li>Run <code>gno test .</code>, then deploy with <code>gnokey maketx addpkg</code>.</li>
    <li>Build your own round logic around <code>Plan</code>: funds, projects, backers, payouts.</li>
  </ol>
  ${code(`module = "gno.land/r/<your address>/starter"\ngno = "0.9"`, "gnomod.toml")}
  <h3>Test vectors</h3>
  <p>The kit ships with nine cases (crowd vs whale, a real settled Onyx round, a cap, empty projects, tiny and huge amounts). Each lists the inputs and the expected result, computed by the JavaScript engine and checked by the Gno engine, so two independent implementations agree. Passing them means your realm agrees with Versura's reference maths. The shape is:</p>
  ${code(`{
  "name": "crowd-vs-whale",
  "pool": 50000000,           // ugnot
  "maxBps": 0,                // per-project cap in basis points, 0 = none
  "totals": [[1000000, 1000000, 1000000, 1000000, 1000000], [5000000]],   // backer totals per project
  "matches": [ ... ],         // expected match per project
  "refund": 0                 // expected unallocated remainder
}`, "json")}
  <h3>Rules to copy into a real realm</h3>
  <ul>
    <li>Total per backer per project <b>before</b> applying <code>ScoreDelta</code> (aggregate repeat gifts), never per gift.</li>
    <li>Finish all state changes <b>before</b> sending any coin.</li>
    <li>Guard payable functions with <code>cur.Previous().IsUserCall()</code> and accept only <code>ugnot</code>.</li>
    <li>Sanitize user text in <code>Render</code>.</li>
    <li><code>refund</code> is the unallocated remainder (rounding dust, cap excess, or the whole pool when no project has two backers). Send it back to whoever funded the pool.</li>
  </ul>
  <p>A second, complete realm already does this: its own rounds, projects, backers and payouts in about 250 lines, and it matches the main realm's results on the same inputs. <a class="link" href="${esc(ctx.grants)}" target="_blank" rel="noopener">See it on the explorer</a>.</p>`;
}

function referencePage(ctx) {
  const row = (fn, who, args, what) => `<tr><th scope="row"><code>${fn}</code></th><td>${who}</td><td><code>${args}</code></td><td>${what}</td></tr>`;
  return `
  <p>Realm: <code>${esc(ctx.realm)}</code> (<a class="link" href="${esc(ctx.realmUrl)}" target="_blank" rel="noopener">open on the explorer</a>). Amounts are ugnot (1 GNOT = 1,000,000 ugnot).</p>
  <h3>Functions that change state</h3>
  <div class="cmp-wrap"><table class="cmp doc-table"><thead><tr><th>Function</th><th>Who</th><th>Arguments</th><th>What it does</th></tr></thead><tbody>
    ${row("CreateRound", "Registered name", "name, description, link, endHeight, minDonation, perDonorCap, maxMatchBps, demo, openSubmissions, unlistedBps, participantsOnly, approvalsNeeded", "Opens a round. The attached ugnot is the matching pool. <code>maxMatchBps</code> 0 means no project cap. <code>unlistedBps</code> is the matching power of unlisted wallets: 10000 means no allowlist. <code>perDonorCap</code> is at most 100,000 GNOT.")}
    ${row("AddProject", "Organizer", "roundID, name, description, payout", "Lists a project while the round is open. In a participants-only round it still needs approvals. Returns its id.")}
    ${row("AddCurator", "Organizer", "roundID, curator", "Names a co-curator who can approve projects and list wallets (up to 5). Fixed once the first gift is made.")}
    ${row("ApproveProject", "Organizer or curator", "roundID, projectID", "Records your approval of a submitted project. Once the round's approvals-needed count is reached, the project can receive gifts and its submitter becomes a participant. You cannot approve your own project or approve twice.")}
    ${row("ListWallets", "Organizer or curator", "roundID, wallets", "Adds trusted wallets (comma-separated addresses, up to 50 per call) before the first gift. In a participants-only round a wallet needs the same number of curators as a project.")}
    ${row("SubmitProject", "Registered name", "roundID, name, description, payout", "Lists your own project if the round has open submissions. One per name per round.")}
    ${row("TopUpPool", "Registered name", "roundID", "Adds the attached ugnot to an open round's pool.")}
    ${row("Donate", "Registered name", "roundID, projectID", "Gives the attached ugnot to a project, within the minimum and per-person cap.")}
    ${row("Finalize", "Anyone", "roundID", "After the end block: locks in matches and the refund.")}
    ${row("Distribute", "Anyone", "roundID, batch", "Pays projects their gifts plus match, in batches.")}
    ${row("RefundRemainder", "Pool contributor", "roundID", "Pays you your share of the unused pool, or everything you put in if the round was cancelled.")}
    ${row("SetSubmissionBond", "Organizer", "roundID, bond", "Makes each submission lock this much ugnot until the round is over.")}
    ${row("RejectProject", "Organizer or curator", "roundID, projectID", "Votes to remove a project that has no gifts.")}
    ${row("SetReviewWindow", "Organizer", "roundID, blocks", "Adds a review period after the end, set before the first gift.")}
    ${row("ReduceWeight", "Organizer or curator", "roundID, donor, newBps, reason", "Votes to lower a donor's matching weight during the review window. At least two must agree.")}
    ${row("ReplyToCut", "Affected donor", "roundID, reply", "Answers a reduced weight publicly, once.")}
    ${row("CancelRound", "Organizer or curator", "roundID", "Votes to cancel a running round, before its end block.")}
    ${row("ClaimDonation", "Donor", "roundID, projectID", "Returns your gifts from a cancelled round.")}
    ${row("ClaimBond", "Submitter", "roundID, projectID", "Returns your submission bond after the round.")}
  </tbody></table></div>
  <h3>Read-only functions</h3>
  <ul>
    <li><code>RoundCount()</code>: how many rounds exist (ids run from 1).</li>
    <li><code>RoundInfo(roundID)</code>: status, pool, total donated, refund, donors, projects.</li>
    <li><code>ProjectInfo(roundID, projectID)</code>: donors, donations, score, match (an estimate while the round is open).</li>
    <li><code>DonorTotal(roundID, projectID, donor)</code>: one donor's total for a project.</li>
    <li><code>IsParticipant(roundID, wallet)</code>: whether a wallet counts as a participant of a participants-only round. <code>IsCurator(roundID, wallet)</code>: whether it is the organizer or a co-curator.</li>
    <li><code>DonorWeight(roundID, donor)</code>: a donor's matching power in basis points (frozen once they have given, otherwise what they would get now). <code>IsListed(roundID, wallet)</code>: whether a wallet is on the allowlist.</li>
    <li><code>RoundJSON(roundID)</code>: the whole round as JSON, which this app and the verifier read.</li>
    <li><code>Render(path)</code>: the realm's pages: <code>round/&lt;id&gt;</code>, <code>round/&lt;id&gt;/results</code>, <code>round/&lt;id&gt;/json</code>.</li>
  </ul>
  <p>Read a function from any terminal without a wallet:</p>
  ${code(`gnokey query vm/qeval -remote ${ctx.rpc}:443 \\
  -data '${ctx.realm}.RoundInfo(1)'`, "sh")}
  <h3>Round life cycle</h3>
  <p>Open, then Finalized, then Distributed. A round accepts gifts and projects only while open and before its end block.</p>
  <h3>Rules the realm enforces</h3>
  <ul>
    <li>Only plain user calls (a wallet signing a transaction). Another realm cannot call these functions.</li>
    <li>Only <code>ugnot</code>, one coin per call.</li>
    <li>A registered name (<code>r/sys/users</code>) is required to create, donate, submit or top up.</li>
    <li>A project's own payout address cannot donate to it.</li>
    <li>All state changes happen before any coin is sent.</li>
  </ul>
  <h3>Errors you may see</h3>
  <div class="cmp-wrap"><table class="cmp doc-table"><tbody>
    <tr><th scope="row"><code>register a name in r/sys/users first</code></th><td>The caller has no registered name.</td></tr>
    <tr><th scope="row"><code>below minimum donation</code></th><td>The gift is under the round's minimum.</td></tr>
    <tr><th scope="row"><code>over the per-donor cap</code></th><td>Your total for this project would exceed the limit.</td></tr>
    <tr><th scope="row"><code>round is closed</code></th><td>The round has ended or is no longer open.</td></tr>
    <tr><th scope="row"><code>payout address cannot donate</code></th><td>A project cannot be funded by its own payout address.</td></tr>
    <tr><th scope="row"><code>only the organizer can add projects</code></th><td>Use SubmitProject, if the round allows it.</td></tr>
    <tr><th scope="row"><code>you already submitted a project to this round</code></th><td>One project per name per round.</td></tr>
    <tr><th scope="row"><code>this round does not accept open submissions</code></th><td>The organizer adds the projects.</td></tr>
  </tbody></table></div>
  <h3>Deployments (Onyx testnet, ${esc(ctx.chainId)})</h3>
  <ul>
    <li><a class="link" href="${esc(ctx.explorer)}/r/${esc(ctx.realmPath)}" target="_blank" rel="noopener">Current realm</a>: open project submissions.</li>
    <li><a class="link" href="${esc(ctx.explorer)}/r/${esc(ctx.realmPath.replace(/\/v2$/, "/v1"))}" target="_blank" rel="noopener">Realm v1</a>: earlier demo rounds.</li>
    <li><a class="link" href="${esc(ctx.grants)}" target="_blank" rel="noopener">Grants realm</a>: a second realm using the same engine.</li>
    <li><a class="link" href="${esc(ctx.explorer)}/p/${esc(ctx.pkg.replace("gno.land/p/", ""))}" target="_blank" rel="noopener">The matching package</a>.</li>
  </ul>`;
}

function limitsPage() {
  return `
  <p>Versura is built to be checked, which includes being clear about what it does not do.</p>
  <h3>What it is, and is not</h3>
  <ul>
    <li><b>Sybil mitigation, not Sybil resistance.</b> A registered name, a minimum gift and a per-person cap make fake accounts cost something. They do not prove one human per wallet.</li>
    <li><b>Counts are wallets, not people.</b> A "backer" is a wallet.</li>
    <li><b>Collusion is not detected.</b> A ring of real, separate friends who coordinate is not stopped. The <a class="link" href="#/lab">Fairness Lab</a> shows what each defence does and does not catch, including its false positives.</li>
    <li><b>A pass on Verify means consistent with the rules</b>, not that donors are genuine.</li>
  </ul>
  <h3>The organizer allowlist (v3 rounds)</h3>
  <p>An organizer can list trusted wallets and give every other wallet less matching power (or none). In the <a class="link" href="#/lab">Fairness Lab</a> simulations the strict setting removes the plain and stealth Sybil's gain, and it costs honest people who are simply not listed. It does not stop collusion between listed people, and it is only as good as the list. A real round using it is on the home page: three outside wallets backing one project earned it no match, while two approved teams backing another earned 2.5 GNOT each.</p>
  <h3>For organizers</h3>
  <ul>
    <li><b>Projects cannot be edited or removed.</b> Check payout addresses before you add them.</li>
    <li><b>Open submissions are unvetted.</b> A round that accepts them can be filled with listings you did not choose. The one-project-per-name limit slows this; it does not stop it.</li>
    <li><b>Versura does not vet organizers.</b> Backers must read what a round funds.</li>
  </ul>
  <h3>For donors</h3>
  <ul>
    <li>Gifts are final and go to the project's payout address, which is set by whoever listed it.</li>
    <li>Match figures shown during a round are estimates and change as people give. They are final only after the round is finalized.</li>
    <li>This is a testnet. GNOT has no monetary value, and the demo rounds use invented projects and wallets held by the project author.</li>
  </ul>
  <h3>Honest status</h3>
  <p>The matching engine is tested in Gno and JavaScript against shared vectors, the realm has its own test suite, and finished rounds recompute exactly. It has not been audited by a third party.</p>`;
}

const PAGES = { start: startPage, matching: matchingPage, give: givePage, run: runPage, submit: submitPage, verify: verifyPage, build: buildPage, reference: referencePage, limits: limitsPage };

/** ctx: { realm, chainId, rpc, explorer, faucet, roundId } */
export function docsView(slug, ctx) {
  const idx = Math.max(0, DOCS.findIndex((d) => d.slug === slug)), cur = DOCS[idx];
  const realmPath = ctx.realm.replace("gno.land/r/", "");
  const ns = realmPath.split("/")[0];
  const full = {
    ...ctx, realmPath, realmUrl: `${ctx.explorer}/r/${realmPath}`,
    pkg: `gno.land/p/${ns}/versura/qf`, grants: `${ctx.explorer}/r/${ns}/grants`,
  };
  const side = DOCS.map((d) => `<a href="#/docs/${d.slug}" class="${d.slug === cur.slug ? "on" : ""}" ${d.slug === cur.slug ? 'aria-current="page"' : ""}>${esc(d.title)}</a>`).join("");
  const prev = DOCS[idx - 1], next = DOCS[idx + 1];
  return `<main class="wrap section docs"><nav class="docs-nav" aria-label="Documentation"><h4>Docs</h4>${side}</nav>
    <article class="docs-body"><span class="pill">Docs</span><h1 class="h-md">${esc(cur.title)}</h1><p class="lead">${esc(cur.blurb)}</p>${PAGES[cur.slug](full)}
      <div class="docs-pager">${prev ? `<a href="#/docs/${prev.slug}">← ${esc(prev.title)}</a>` : "<span></span>"}${next ? `<a href="#/docs/${next.slug}">${esc(next.title)} →</a>` : "<span></span>"}</div></article></main>`;
}

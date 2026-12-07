// Pure rules: the same transactions and the same rules always give the same result.
// A score describes behaviour. It does not show who owns a wallet.

/** Index transfers, activity and gifts from raw indexer transactions. */
export function buildFacts(txs, giftRealm) {
  const ordered = [...txs].sort((a, b) => a.block_height - b.block_height || a.index - b.index);
  const wallets = new Map(), gifts = [], funded = new Map(); // funded: funder -> [{wallet, block}]
  const get = (a) => {
    if (!wallets.has(a)) wallets.set(a, { firstSeen: null, funder: null, fundedAt: null, counterparties: new Set(), sentTo: new Set(), realms: new Set() });
    return wallets.get(a);
  };
  const seen = (a, block) => { const w = get(a); w.firstSeen ??= block; return w; };

  for (const t of ordered) {
    const block = t.block_height;
    for (const e of t.response?.events ?? []) {
      if (e.__typename !== "TransferEvent" || e.from === e.to) continue;
      const from = seen(e.from, block), to = seen(e.to, block);
      from.sentTo.add(e.to);
      from.counterparties.add(e.to);
      to.counterparties.add(e.from);
      if (to.funder === null) {
        to.funder = e.from;
        to.fundedAt = block;
        if (!funded.has(e.from)) funded.set(e.from, []);
        funded.get(e.from).push({ wallet: e.to, block });
      }
    }
    for (const { value: v } of t.messages) {
      const actor = v.caller ?? v.creator ?? v.from_address;
      if (!actor) continue;
      const w = seen(actor, block);
      if (v.__typename !== "MsgCall") continue;
      w.realms.add(v.pkg_path);
      if (v.pkg_path === giftRealm && v.func === "Donate") {
        gifts.push({ wallet: actor, round: Number(v.args[0]), project: Number(v.args[1]), amount: v.send, block });
      }
    }
  }
  return { wallets, gifts, funded };
}

/** Wallets whose whole set of gifts (project and amount) matches, with first gifts close together. */
function lockstepGroups(gifts, { windowBlocks, minWallets }) {
  const perWallet = new Map();
  for (const g of gifts) {
    if (!perWallet.has(g.wallet)) perWallet.set(g.wallet, { items: [], block: g.block });
    perWallet.get(g.wallet).items.push(`${g.project}:${g.amount}`);
  }
  const bySignature = new Map();
  for (const [wallet, { items, block }] of perWallet) {
    const key = items.sort().join("|");
    if (!bySignature.has(key)) bySignature.set(key, []);
    bySignature.get(key).push({ wallet, block });
  }
  const sizes = new Map();
  for (const list of bySignature.values()) {
    for (const a of list) {
      const near = list.filter((b) => Math.abs(a.block - b.block) <= windowBlocks).length;
      if (near >= minWallets) sizes.set(a.wallet, near);
    }
  }
  return sizes;
}

/** Follow first funding upwards until it reaches an excluded funder or a wallet nobody funded. */
export function fundingRoot(facts, address, rules) {
  const visited = new Set();
  let a = address;
  while (!visited.has(a)) {
    visited.add(a);
    const funder = facts.wallets.get(a)?.funder;
    if (!funder || Object.hasOwn(rules.excludedFunders, funder)) break;
    a = funder;
  }
  return a;
}

/** Score every wallet that gave to `round`. Returns results sorted by score, lowest first. */
export function analyzeRound(facts, round, rules) {
  const gifts = facts.gifts.filter((g) => g.round === round);
  const lockstep = lockstepGroups(gifts, rules.lockstep);
  const donors = [...new Set(gifts.map((g) => g.wallet))];

  return donors.map((address) => {
    const w = facts.wallets.get(address);
    const giftAt = Math.min(...gifts.filter((g) => g.wallet === address).map((g) => g.block));
    const reasons = [];
    const add = (code, points, detail) => reasons.push({ code, points, detail });
    const excluded = w.funder !== null && Object.hasOwn(rules.excludedFunders, w.funder);

    if (w.funder !== null && !excluded) {
      const r = rules.sharedFunder;
      const n = facts.funded.get(w.funder).filter((f) => Math.abs(f.block - w.fundedAt) <= r.windowBlocks).length;
      if (n >= r.minWallets) add("shared-funder", r.points, `${w.funder} first funded ${n} wallets within ${r.windowBlocks} blocks`);
      if (w.sentTo.has(w.funder)) add("returns-to-funder", rules.returnsToFunder.points, `sent money back to ${w.funder}`);
    }
    if (w.fundedAt !== null && giftAt >= w.fundedAt && giftAt - w.fundedAt <= rules.quickGift.maxBlocks) {
      add("quick-gift", rules.quickGift.points, `first gift ${giftAt - w.fundedAt} blocks after first funding`);
    }
    if (lockstep.has(address)) add("lockstep", rules.lockstep.points, `${lockstep.get(address)} wallets gave the same amounts to the same projects close together`);
    if (giftAt - w.firstSeen >= rules.age.minBlocks) add("age", rules.age.points, `active ${giftAt - w.firstSeen} blocks before the first gift`);
    // Money moving inside one funding group says nothing, and neither do several versions of one app.
    const group = fundingRoot(facts, address, rules);
    const others = [...w.counterparties].filter((c) => fundingRoot(facts, c, rules) !== group).length;
    const publishers = new Set([...w.realms].map((path) => path.split("/")[2])).size;
    if (others >= rules.variety.minCounterparties && publishers >= rules.variety.minPublishers) {
      add("variety", rules.variety.points, `${others} counterparties outside its funding group, realms from ${publishers} publishers`);
    }

    const score = Math.max(0, Math.min(100, reasons.reduce((s, r) => s + r.points, rules.baseScore)));
    return { address, score, flagged: score < rules.flagBelow, funder: w.funder, reasons };
  }).sort((a, b) => a.score - b.score || a.address.localeCompare(b.address));
}

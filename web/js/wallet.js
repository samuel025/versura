// Adena wallet bridge. Writing needs Adena; reading never does.
// API per https://docs.adena.app/integrations/ (detect, AddEstablish, GetAccount, DoContract).
import { CONFIG } from "./config.js";

export const hasWallet = () => typeof window !== "undefined" && !!window.adena;

let account = null;
const listeners = new Set();
export const onAccount = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn(account));
export const getAddress = () => account?.address ?? "";

/** Ask Adena to connect and return the account. Throws a plain-words Error. */
export async function connect() {
  if (!hasWallet()) throw new Error("Adena wallet not found. Install it from adena.app, then reload.");
  const est = await window.adena.AddEstablish("Versura");
  if (est && est.status === "failure") {
    // Adena answers "failure" with type ALREADY_CONNECTED when this site is already approved: that is fine.
    const kind = String(est.type || est.code || "");
    if (!/ALREADY_CONNECTED/i.test(kind)) {
      console.warn("Adena AddEstablish reply:", est);
      throw new Error(/REJECT|DENIED|CANCEL/i.test(kind) ? "Connection was declined in Adena." : `Adena could not connect (${kind || est.message || "unknown reason"}). Unlock Adena, then try again.`);
    }
  }
  const acc = await window.adena.GetAccount();
  if (!acc || acc.status === "failure") throw new Error("Could not read your Adena account.");
  account = acc.data;
  emit();
  return account;
}

export function disconnect() { account = null; emit(); }

/** Read the live network from Adena (the cached account can be stale after the user switches). */
async function liveChain() {
  const acc = await window.adena.GetAccount();
  if (acc && acc.status !== "failure" && acc.data) { account = acc.data; emit(); }
  return account?.chainId || "";
}

/** Switch Adena to this app's network if it is on another one. Adena's own Onyx entry may use a
 *  slightly different id, so any chain id starting with "onyx" is accepted on the Onyx testnet. */
const sameNet = (id) => id === CONFIG.chainId || (/^onyx/i.test(CONFIG.chainId) && /^onyx/i.test(id));
export async function ensureNetwork() {
  let id = await liveChain();
  if (!id || sameNet(id)) return;
  const r = await window.adena.SwitchNetwork(CONFIG.chainId);
  id = await liveChain();
  if (sameNet(id)) return;
  throw new Error(`Adena is on "${id}" but Versura needs ${CONFIG.chainId}. In Adena, open the network menu (globe icon) and choose Onyx, then try again.`);
}

/** Call a realm function (this app's realm unless `pkg` is given). `send` is e.g. "2000000ugnot" or "". */
export async function callRealm(func, args, send = "", pkg = CONFIG.realm) {
  if (!account) await connect();
  await ensureNetwork();
  const res = await window.adena.DoContract({
    messages: [{
      type: "/vm.m_call",
      value: { caller: account.address, send, pkg_path: pkg, func, args: args.map(String) },
    }],
  });
  if (!res || res.status === "failure" || (res.code && res.code !== 0)) {
    throw new Error(explain(res?.message || res?.data?.message || "The transaction was not completed."));
  }
  return res;
}

// Map the realm's panic text to plain words for the screen.
const PLAIN = [
  [/register a name/i, "You need a registered name first. It is free: see “Register your name” below."],
  [/below minimum donation/i, "That is below the minimum gift for this round."],
  [/over the per-donor cap/i, "That would go over the per-person limit for this project."],
  [/already submitted/i, "You already added a project to this round. Each name can add one."],
  [/does not accept open submissions/i, "This round’s organizer adds the projects. Prepare a message for them instead."],
  [/round is closed/i, "This round has closed."],
  [/only ugnot/i, "Only GNOT (ugnot) is accepted."],
  [/payout address cannot donate/i, "A project's own payout address cannot give to it."],
  [/round has not ended/i, "The round has not ended yet."],
  [/already finalized/i, "This round has already been counted."],
  [/not awaiting distribution/i, "Nothing left to pay out."],
  [/only the organizer/i, "Only the round's organizer can do that."],
  [/insufficient|not enough/i, "Your balance is too low for this gift plus fees."],
  [/reject|denied|cancel/i, "You declined the request in Adena."],
  [/name.*(taken|exists)|already (registered|taken)/i, "That name is already taken. Try another."],
  [/invalid.*(format|name)|nym/i, "Names look like nym-bluefox123: nym-, 5–13 lowercase letters, then 3 digits."],
];
export function explain(msg) {
  for (const [re, text] of PLAIN) if (re.test(msg)) return text;
  if (/--= Error =--|abci|panic/i.test(msg)) return "The network rejected the transaction. Check the details and try again.";
  return String(msg).replace(/^.*?versura: /i, "");
}

if (typeof window !== "undefined") {
  window.addEventListener("load", () => {
    // Adena tells pages when the account or network changes; refresh our copy.
    const refresh = async () => { if (account && hasWallet()) { try { account = (await window.adena.GetAccount()).data; emit(); } catch {} } };
    try { window.adena?.On?.("changedAccount", refresh); window.adena?.On?.("changedNetwork", refresh); } catch {}
  });
}

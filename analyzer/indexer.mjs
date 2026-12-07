// Reads successful transactions from a Gno tx-indexer, oldest first.
export const DEFAULT_INDEXER = "https://indexer.onyx.testnets.gno.land/graphql/query";

const query = (after, upTo) => `{ getTransactions(where:{success:{eq:true}, block_height:{gt:${after}, lt:${upTo + 1}}}) {
  index block_height
  messages { value { __typename
    ... on MsgCall { caller send pkg_path func args }
    ... on BankMsgSend { from_address to_address amount }
    ... on MsgRun { caller }
    ... on MsgAddPackage { creator } } }
  response { events { __typename ... on TransferEvent { from to coins } } } } }`;

async function post(url, q, fetchFn) {
  const res = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: q }) });
  if (!res.ok) throw new Error(`indexer answered HTTP ${res.status}`);
  return res.json();
}

export async function latestBlock(url = DEFAULT_INDEXER, fetchFn = fetch) {
  const d = await post(url, "{ latestBlockHeight }", fetchFn);
  return d.data.latestBlockHeight;
}

/** All successful transactions up to and including `upTo`. Throws rather than return partial data. */
export async function fetchTransactions(upTo, url = DEFAULT_INDEXER, fetchFn = fetch) {
  const out = [];
  let after = 0;
  for (;;) {
    const d = await post(url, query(after, upTo), fetchFn);
    const rows = d.data?.getTransactions ?? [];
    if (!d.errors?.length) return out.concat(rows);
    const ext = d.errors[0].extensions;
    const last = ext?.lastCompleteBlockHeight;
    if (ext?.code !== "MAX_ELEMENTS_REACHED" || !(last > after)) throw new Error("indexer error: " + d.errors[0].message);
    out.push(...rows.filter((t) => t.block_height <= last));
    after = last;
  }
}

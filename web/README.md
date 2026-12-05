# Versura web app

Plain static files: no build step, no backend, no database. It reads the realm over the node's
RPC and sends transactions through the Adena wallet.

```
web/
  index.html        page shell
  css/style.css     design tokens and components
  js/config.js      network + realm path (edit `realm` after deploying)
  js/chain.js       read-only RPC access (abci_query / status / block)
  js/wallet.js      Adena bridge (AddEstablish, GetAccount, DoContract) + plain-words errors
  js/qf.js          BigInt port of the realm's matching math
  js/app.js         routes, views, donate flow
  js/art.js         original SVG illustrations
  js/fixture.js     fictional data for ?sample (always bannered, never on-chain)
  test/qf.test.mjs  the six test vectors + properties, same as the realm's tests
```

Run locally: `npm run serve` then open http://localhost:8080 . Test the math: `npm test`.

Local node (served from localhost only): `index.html?rpc=http://127.0.0.1:26657&chain=dev`.

Deploy: any static host (GitHub Pages, Vercel). Before deploying set `realm` and `repo` in `js/config.js`.

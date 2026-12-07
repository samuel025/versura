# Versura web app

Plain static files: no build step, no database. It reads the realm over the node's RPC and sends
transactions through the Adena wallet. One optional serverless function (`api/explain.js`) can write a
plain-words explanation with Gemini; the app works fully without it.

```
web/
  index.html          page shell
  css/style.css       design tokens and components
  css/motion.css      animation, hero, and the newer panels (advisor, verify, lab, report)
  js/config.js        network + realm path (edit `realm` after deploying)
  js/chain.js         read-only RPC access (abci_query / status / block)
  js/wallet.js        Adena bridge (AddEstablish, GetAccount, DoContract) + plain-words errors
  js/qf.js            BigInt port of the realm's matching math
  js/app.js           routes, views, donate flow
  js/motion.js        hero canvas, count-ups, reveals
  js/art.js           original SVG illustrations
  js/fixture.js       fictional data for ?sample (always bannered, never on-chain)
  js/audit.js         co-donation audit (heuristic, changes no payout)
  js/advisor.js       "where would my gift help most?" ranking
  js/verify.js        independent round verifier + step-by-step replay
  js/lab.js           Fairness Lab scenarios and policies (simulated, invented wallets)
  js/compare.js       quadratic vs proportional vs equal, with stress tests
  js/report.js        funding impact report
  api/explain.js      optional Gemini explanation (key stays in server env vars)
  api/_core.js        validation, prompt and Gemini call for the function
  dev-server.mjs      local server that also runs api/explain.js (npm run dev)
  .env.example        names of the two env vars; copy to .env.local (never commit real values)
  test/               138 tests: math, audit, advisor, verifier, lab, compare, report, explain, forms, vectors
```

Routes: `#/` round, `#/rounds`, `#/new`, `#/me`, `#/how`, `#/lab`, `#/round/<id>`, `#/round/<id>/results`, `#/verify/<id>`.

Run locally: `npm run dev` (serves the site and the explain function; reads `web/.env.local`) or `npm run serve`
(static files only), then open http://localhost:8080 . Run the tests: `npm test`.

Local node (served from localhost only): `index.html?rpc=http://127.0.0.1:26657&chain=dev`.

Deploy: Vercel with Root Directory `web`, preset Other, no build. Add `GEMINI_API_KEY` and `GEMINI_MODEL`
(`gemini-2.5-flash`) in Vercel to enable the explanation; see `docs/gemini-setup.md`. A plain static host
works too, without the AI explanation. `realm` in `js/config.js` points at the v5 realm.

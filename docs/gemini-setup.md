# Optional: Gemini explanations for the "Where would my gift help most?" panel

The panel's numbers are computed in the browser with the realm's own integer math. Gemini is only used to
**explain** those numbers in plain words, through a small server-side function. If it is not set up, the panel
shows a built-in explanation and nothing else changes.

## Set up (on Vercel, by you)

1. Create an API key in Google AI Studio. Set a spending or quota limit on it there, because the endpoint is public.
2. In the Vercel project: Settings -> Environment Variables, add
   - `GEMINI_API_KEY` = your key
   - `GEMINI_MODEL` = `gemini-2.5-flash` (fastest in testing, see Limits)
3. Redeploy. The function is `web/api/explain.js` (the Vercel Root Directory is `web`).

The key lives only in Vercel's environment. It is never in the repo or sent to the browser.

## What is sent to Gemini

Only public numbers: the round name, the gift amount typed in the panel, and for each project its name,
current backer count and the matching the gift would add. Never a wallet address. Project names are organizer-written,
so they are passed as quoted JSON data and the prompt tells the model to ignore any instructions inside them.
The reply is shown as plain text (escaped), labelled as AI-written, with the note that the app computed the numbers.

## Limits

- One request per IP every 4 seconds (best effort), a short timeout, and a capped reply length.
- Local `python -m http.server` does not run the function, so use `npm run dev` in `web/` (a small dev server that serves the site and runs the function, reading `web/.env.local`; no Vercel login needed).
- Tested against the real API. Benchmark (real prompt, 3 runs each): `gemini-2.5-flash` 1.8-3.6s and always finished cleanly; `gemini-3.5-flash-lite` 3-5s; `gemini-3.1-flash-lite` 2-10s; `gemini-3.5-flash` about 5s but sometimes hung for 40s+; `gemini-3-flash-preview` 7-10s and cut replies off. So the recommended `GEMINI_MODEL` is `gemini-2.5-flash` (the function sets `thinkingBudget: 0` for 2.5 models and `thinkingLevel: low` for 3.x). If a call hangs or fails, the function gives up after 15 seconds and the page shows the built-in explanation.

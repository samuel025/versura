# Optional: Gemini explanations for the "Where would my gift help most?" panel

The panel's numbers are computed in the browser with the realm's own integer math. Gemini is only used to
**explain** those numbers in plain words, through a small server-side function. If it is not set up, the panel
shows a built-in explanation and nothing else changes.

## Set up (on Vercel, by you)

1. Create an API key in Google AI Studio. Set a spending or quota limit on it there, because the endpoint is public.
2. In the Vercel project: Settings -> Environment Variables, add
   - `GEMINI_API_KEY` = your key
   - `GEMINI_MODEL` = a current Gemini Flash model id from AI Studio (the app does not guess one)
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
- Tested against the real API with `gemini-3.5-flash`: the call needs `thinkingLevel: "low"` (without it the model spends its tokens thinking and the reply is cut off; `minimal` hung). A typical reply takes about 5 seconds, but some calls hang, so the function gives up after 15 seconds and the page shows the built-in explanation instead.

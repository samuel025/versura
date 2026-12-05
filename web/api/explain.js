// Vercel serverless function: POST /api/explain. Needs two environment variables, set in Vercel
// (never in the browser or the repo): GEMINI_API_KEY and GEMINI_MODEL (a current Gemini Flash model id).
import { validate, buildPrompt, askGemini } from "./_core.js";

const last = new Map(); // best-effort rate limit per instance: one call per IP every 4 seconds

export const config = { maxDuration: 20 };

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const key = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL;
  if (!key || !model) return res.status(503).json({ error: "not configured" });
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "anon", now = Date.now();
  if (now - (last.get(ip) ?? 0) < 4000) return res.status(429).json({ error: "slow down" });
  last.set(ip, now); if (last.size > 500) last.clear();
  const body = typeof req.body === "string" ? safeJson(req.body) : req.body;
  const v = validate(body);
  if (!v) return res.status(400).json({ error: "bad request" });
  try { return res.status(200).json({ text: await askGemini(buildPrompt(v), { key, model }) }); }
  catch { return res.status(502).json({ error: "the explanation service did not answer" }); }
}
function safeJson(s) { try { return JSON.parse(s); } catch { return null; } }

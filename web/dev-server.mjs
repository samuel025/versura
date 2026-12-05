// Local dev server: serves this folder and runs api/explain.js, reading .env.local. No login needed.
// Usage: npm run dev   (then open http://localhost:8080)
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)));
if (existsSync(join(root, ".env.local"))) {
  for (const l of readFileSync(join(root, ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if (m && m[2].trim() && !(m[1] in process.env)) process.env[m[1]] = m[2].trim();
  }
}
const { default: explain } = await import("./api/explain.js");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".md": "text/plain; charset=utf-8" };
const port = Number(process.env.PORT || 8080);

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/explain") {
    let raw = ""; for await (const c of req) { raw += c; if (raw.length > 20000) break; }
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
    req.body = raw; return explain(req, res);
  }
  let p = normalize(decodeURIComponent(url.pathname)); if (p.endsWith("/")) p += "index.html";
  const file = join(root, p);
  if (!file.startsWith(root) || /(^|[\\/])\.env/.test(p) || !existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; return res.end("not found"); }
  res.setHeader("content-type", types[extname(file)] || "application/octet-stream"); res.setHeader("cache-control", "no-store");
  res.end(readFileSync(file));
}).listen(port, () => console.log(`Versura dev server: http://localhost:${port}  (AI explainer ${process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL ? "configured" : "NOT configured: set web/.env.local"})`));

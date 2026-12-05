// Motion layer for Versura. Presentation only: it never changes data or sends transactions.
// Everything here is skipped when the visitor prefers reduced motion.
import { allocate, excess, projectScore, UGNOT } from "./qf.js";

export const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- count-up ---------- */
const fmtNum = (n, d) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
function numberNode(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (/\d/.test(n.nodeValue)) return n;
  return null;
}
export function countTo(el, ms = 1100, delay = 0) {
  const node = numberNode(el); if (!node) return;
  const m = node.nodeValue.match(/^(\D*)([\d,]*\.?\d+)(.*)$/s); if (!m) return;
  const [, pre, num, post] = m, target = parseFloat(num.replace(/,/g, "")), d = (num.split(".")[1] || "").length;
  if (reduce || !isFinite(target)) return;
  node.nodeValue = pre + fmtNum(0, d) + post;
  const t0 = performance.now() + delay;
  const tick = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / ms)), e = 1 - Math.pow(1 - k, 4);
    node.nodeValue = pre + fmtNum(target * e, d) + post;
    if (k < 1) requestAnimationFrame(tick); else node.nodeValue = pre + num + post;
  };
  requestAnimationFrame(tick);
}

/* ---------- reveal on scroll ---------- */
const REVEAL = ".hero-copy > :not(h1), .hero-art, .stat, .project, .step, .faq details, .res-row, .round-head, .action-bar, .help, .check, .explorer, .section-head, .band-sky h2, .demo-head, .demo-stage, .empty, .toolbar, .legend";
let io;
function observer() {
  if (io) return io;
  io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const el = en.target; io.unobserve(el);
      el.classList.add("in");
      if (el.matches(".meter span, .seg")) { el.style.width = el.dataset.w; }
      else $$(".stat-v, .kv b, .match-top b, .res-eq b, .live-num", el).forEach((c, i) => countTo(c, 1100, i * 60));
      if (el.matches(".live-num, .stat-v")) countTo(el);
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  return io;
}

function splitWords(h) {
  if (h.dataset.split) return; h.dataset.split = "1";
  const words = h.textContent.trim().split(/\s+/);
  h.setAttribute("aria-label", h.textContent.trim());
  h.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true"><span style="--i:${i}">${w}</span></span>`).join(" ");
}

/* ---------- snapshot / settle: keep poll refreshes calm ---------- */
let snap = new Map();
export function snapshot(root) {
  snap = new Map();
  $$("[data-project]", root).forEach((el) => {
    const r = el.getBoundingClientRect();
    snap.set(el.dataset.project, { x: r.left, y: r.top, v: el.querySelector(".match-top b")?.textContent + "|" + el.querySelector(".kv")?.textContent });
  });
}
function settle(root) {
  $$("[data-project]", root).forEach((el) => {
    const old = snap.get(el.dataset.project); if (!old) return;
    const r = el.getBoundingClientRect(), dx = old.x - r.left, dy = old.y - r.top;
    if (Math.abs(dx) + Math.abs(dy) > 2) {
      el.style.transition = "none"; el.style.transform = `translate(${dx}px, ${dy}px)`;
      el.getBoundingClientRect();
      el.style.transition = "transform .7s cubic-bezier(.2,.8,.2,1)"; el.style.transform = "";
      el.addEventListener("transitionend", () => { el.style.transition = ""; }, { once: true });
    }
    const now = el.querySelector(".match-top b")?.textContent + "|" + el.querySelector(".kv")?.textContent;
    if (now !== old.v) { el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1400); }
  });
}

/* ---------- main entry, called after every render ---------- */
export function enhance(root, fresh) {
  const animate = fresh && !reduce;
  $$(".hero-copy h1", root).forEach((h) => { if (animate) splitWords(h); });
  $$(REVEAL, root).forEach((el) => {
    el.classList.add("reveal");
    const sib = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0;
    el.style.setProperty("--i", Math.min(sib, 8));
    if (!animate) { el.classList.add("in", "instant"); return; }
    observer().observe(el);
  });
  $$(".meter span, .seg", root).forEach((el) => {
    if (!animate) return;
    el.dataset.w = el.style.width; el.style.width = "0%"; observer().observe(el);
  });
  const main = root.querySelector("main");
  if (animate && main) { main.classList.add("page-in"); }
  if (!animate) settle(root);
  $$(".demo[data-demo]", root).forEach((d) => mountDemo(d, animate ? "view" : "static"));
  root.classList.toggle("is-fresh", animate);
}

/* ---------- pointer effects ---------- */
export function initGlobal(app) {
  const bar = document.createElement("div"); bar.id = "progress"; document.body.append(bar);
  const hdr = () => document.querySelector(".site-header");
  const onScroll = () => {
    const h = document.documentElement, max = h.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    hdr()?.classList.toggle("scrolled", scrollY > 8);
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  if (reduce) return;
  startAmbient();
  if (!fine) return;
  app.addEventListener("pointermove", (ev) => {
    const art = ev.target.closest?.(".hero-art");
    if (art) { const r = art.getBoundingClientRect(); art.style.setProperty("--mx", ((ev.clientX - r.left) / r.width - 0.5).toFixed(3)); art.style.setProperty("--my", ((ev.clientY - r.top) / r.height - 0.5).toFixed(3)); }
    const c = ev.target.closest?.(".project, .step");
    if (c) { const r = c.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
      c.style.setProperty("--ry", ((x - 0.5) * 7).toFixed(2) + "deg"); c.style.setProperty("--rx", ((0.5 - y) * 6).toFixed(2) + "deg");
      c.style.setProperty("--gx", (x * 100).toFixed(1) + "%"); c.style.setProperty("--gy", (y * 100).toFixed(1) + "%"); c.classList.add("tilt"); }
  });
  app.addEventListener("pointerout", (ev) => {
    const c = ev.target.closest?.(".project, .step");
    if (c && !c.contains(ev.relatedTarget)) { c.classList.remove("tilt"); c.style.removeProperty("--rx"); c.style.removeProperty("--ry"); }
    const art = ev.target.closest?.(".hero-art");
    if (art && !art.contains(ev.relatedTarget)) { art.style.setProperty("--mx", 0); art.style.setProperty("--my", 0); }
  });
  document.addEventListener("click", (ev) => { const b = ev.target.closest("[data-action=replay-demo]"); if (b) mountDemo(b.closest(".demo"), "play"); });
}

/* ---------- drifting coins behind the page ---------- */
function drawCoin(g, x, y, r, flip, rot, a) {
  g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(rot); g.scale(Math.max(0.12, Math.abs(flip)), 1);
  g.fillStyle = "#c98a1c"; g.beginPath(); g.arc(0, r * 0.14, r, 0, 7); g.fill();
  g.fillStyle = "#f6c445"; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.strokeStyle = "#d9a02a"; g.lineWidth = Math.max(1.2, r * 0.14); g.beginPath(); g.arc(0, 0, r * 0.64, 0, 7); g.stroke();
  g.restore();
}
function startAmbient() {
  const cv = document.createElement("canvas"); cv.id = "ambient"; cv.setAttribute("aria-hidden", "true"); document.body.prepend(cv);
  const g = cv.getContext("2d"); let W = 0, H = 0, dpr = 1;
  const fit = () => { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
  fit(); addEventListener("resize", fit);
  const N = innerWidth < 700 ? 9 : 18;
  const coins = Array.from({ length: N }, (_, i) => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, ph: Math.random() * 6.28, sp: 0.4 + Math.random() * 0.8, i }));
  let last = performance.now(), my = 0;
  addEventListener("pointermove", (e) => { my = e.clientX / innerWidth - 0.5; }, { passive: true });
  const loop = (t) => {
    requestAnimationFrame(loop);
    if (document.hidden) { last = t; return; }
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    g.clearRect(0, 0, W, H);
    for (const c of coins) {
      c.y -= dt * 0.012 * c.z; c.ph += dt * c.sp * 1.6;
      if (c.y < -0.08) { c.y = 1.08; c.x = Math.random(); }
      const x = c.x * W + Math.sin(c.ph * 0.5) * 18 + my * 30 * c.z;
      const y = (((c.y * H - scrollY * 0.18 * c.z) % (H * 1.16)) + H * 1.16) % (H * 1.16) - H * 0.08;
      drawCoin(g, x, y, 6 + 10 * c.z, Math.cos(c.ph), Math.sin(c.ph * 0.4) * 0.5, 0.16 + 0.22 * c.z);
    }
  };
  requestAnimationFrame(loop);
}

/* ---------- coin burst (donation success) ---------- */
export function burst(host) {
  if (reduce) return;
  const cv = document.createElement("canvas"); cv.className = "burst"; cv.setAttribute("aria-hidden", "true"); host.append(cv);
  const g = cv.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ox = W / 2, oy = H * 0.42, cols = ["#2e96ff", "#73b9ff", "#bde1f9", "#13426f"];
  const ps = Array.from({ length: 70 }, (_, i) => { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 260 + Math.random() * 520;
    return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 5 + Math.random() * 8, ph: Math.random() * 6, coin: i % 2 === 0, c: cols[i % 4], life: 0 }; });
  let last = performance.now();
  const loop = (t) => {
    const dt = Math.min(0.04, (t - last) / 1000); last = t; g.clearRect(0, 0, W, H); let alive = 0;
    for (const p of ps) {
      p.life += dt; p.vy += 900 * dt; p.vx *= 0.992; p.x += p.vx * dt; p.y += p.vy * dt; p.ph += dt * 9;
      const a = Math.max(0, 1 - p.life / 2.1); if (a <= 0) continue; alive++;
      if (p.coin) drawCoin(g, p.x, p.y, p.r, Math.cos(p.ph), 0, a);
      else { g.save(); g.globalAlpha = a; g.translate(p.x, p.y); g.rotate(p.ph); g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore(); }
    }
    if (alive) requestAnimationFrame(loop); else cv.remove();
  };
  requestAnimationFrame(loop);
}

/* ---------- "Watch it work": the quadratic idea as a short animation ---------- */
const person = `<svg viewBox="0 0 40 44" aria-hidden="true"><circle cx="20" cy="12" r="9" fill="#2e96ff"/><path d="M4 42 a16 16 0 0 1 32 0z" fill="#73b9ff"/></svg>`;
const POOL = 50n * UGNOT;
function demoMath() {
  const a = projectScore([1, 1, 1, 1, 1].map((n) => BigInt(n) * UGNOT)), b = projectScore([5n * UGNOT]);
  const { matches } = allocate(POOL, [excess(a.s, a.d), excess(b.s, b.d)], 0n);
  return matches.map((m) => Number(m) / 1e6);
}
export function demoSection() {
  return `<section class="wrap section demo" data-demo>
    <div class="center narrow demo-head"><span class="pill">Watch it work</span><h2>Same money. Very different match.</h2>
      <p class="lead">Both projects receive 5 GNOT in gifts. One from five people, one from a single person. A 50 GNOT pool is shared out.</p></div>
    <div class="demo-stage" aria-live="polite"></div>
    <div class="center"><button class="btn btn-ghost btn-sm" data-action="replay-demo">↻ Replay</button></div>
  </section>`;
}
function mountDemo(el, mode = "play") {
  const stage = el.querySelector(".demo-stage"); if (!stage) return;
  if (reduce) mode = "static";
  const [ma, mb] = demoMath(), top = Math.max(5 + ma, 5 + mb), T = 4.4;
  const col = (name, gifts, match, tint) => {
    const big = gifts.length === 1;
    return `<div class="demo-col ${tint}"><h3>${name}</h3>
      <div class="dpeople">${gifts.map((g, i) => `<div class="dperson" style="--d:${(0.3 + i * 0.5).toFixed(2)}s">${person}<span>${g} GNOT</span></div>`).join("")}</div>
      <div class="dpot">${gifts.map((g, i) => `<i class="dcoin ${big ? "big" : ""}" style="--d:${(0.7 + i * 0.5).toFixed(2)}s;--x:${big ? 50 : 10 + i * 20}%"></i>`).join("")}</div>
      <div class="dmeter"><span style="--w:${((5 + match) / top) * 100}%;--d:${T}s"></span></div>
      <div class="dres" style="--d:${T}s"><span>Given <b>5</b></span><span class="m">Match <b data-to="${match}">${match.toFixed(match % 1 ? 3 : 0)}</b></span><span class="tot">${(5 + match).toFixed(match % 1 ? 3 : 0)} GNOT</span></div></div>`;
  };
  stage.innerHTML = col("Project A · five people", [1, 1, 1, 1, 1], ma, "a") + col("Project B · one person", [5], mb, "b");
  const run = () => { stage.classList.add("play"); stage.querySelectorAll(".dres .m b").forEach((b) => countTo(b, 1200, T * 1000)); };
  stage.classList.remove("play", "static");
  if (mode === "static") { stage.classList.add("static"); return; }
  if (mode === "play") { void stage.offsetWidth; run(); return; }
  const seen = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { seen.disconnect(); run(); } }, { threshold: 0.45 });
  seen.observe(stage);
}

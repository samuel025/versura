// Motion layer for Versura. Presentation only: it never changes data or sends transactions.
// Everything here is skipped when the visitor prefers reduced motion.
import { allocate, excess, projectScore, UGNOT } from "./qf.js";

export const ZOOM = 0.85;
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
  if (el.dataset.counted) return; // two reveal containers can both ask: count each number once
  const node = numberNode(el); if (!node) return;
  const m = node.nodeValue.match(/^(\D*)([\d,]*\.?\d+)(.*)$/s); if (!m) return;
  const [, pre, num, post] = m, target = parseFloat(num.replace(/,/g, "")), d = (num.split(".")[1] || "").length;
  if (reduce || !isFinite(target)) return;
  el.dataset.counted = "1";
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
const REVEAL = ".hero-copy > :not(h1), .stat, .project, .step, .faq details, .res-row, .round-head, .action-bar, .help, .check, .explorer, .section-head, .band-sky h2, .demo-head, .demo-stage, .empty, .toolbar, .legend";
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
    const r = el.getBoundingClientRect(), dx = (old.x - r.left) / ZOOM, dy = (old.y - r.top) / ZOOM;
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
  $$(".hero-canvas", root).forEach(mountHero);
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


/* ---------- hero: a crowd of small gifts filling one pool ---------- */
const HS = { cv: null, W: 0, H: 0, dpr: 1, crowd: null, coins: [], ripples: [], sparks: [], motes: [], clouds: [], mx: 0, my: 0, tx: 0, ty: 0, glow: 0, started: false, t0: 0 };
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function fitHero() {
  const cv = HS.cv; if (!cv || !cv.isConnected) return;
  const r = cv.getBoundingClientRect(); HS.dpr = Math.min(2, devicePixelRatio || 1);
  HS.W = Math.max(1, r.width); HS.H = Math.max(1, r.height);
  cv.width = Math.round(HS.W * HS.dpr); cv.height = Math.round(HS.H * HS.dpr);
}
function initHero() {
  const hues = ["#ffffff", "#bde1f9", "#73b9ff", "#ffffff", "#8fd0ff"];
  HS.crowd = Array.from({ length: 34 }, (_, i) => ({ x: (i + rnd(0.1, 0.9)) / 34, row: i % 3, c: hues[i % hues.length], next: rnd(0.4, 7), ph: rnd(0, 6), arm: 0 }));
  HS.clouds = Array.from({ length: 5 }, (_, i) => ({ x: i / 5 + rnd(0, 0.1), y: rnd(0.08, 0.4), s: rnd(0.7, 1.4), v: rnd(0.004, 0.011) }));
  HS.motes = Array.from({ length: 26 }, () => ({ a: rnd(0, 6.28), r: rnd(0, 1), y: rnd(0, 1), v: rnd(0.05, 0.16) }));
}
function pool() {
  const { W, H } = HS, narrow = W < 820;
  const rx = clamp(W * (narrow ? 0.26 : 0.15), 80, 250);
  return { x: W * (narrow ? 0.5 : 0.7), y: H * (narrow ? 0.8 : 0.79), rx, ry: rx * 0.2 };
}
const groundY = () => HS.H * 0.88;
function figure(g, x, y, s, col, arm, bob) {
  g.save(); g.translate(x, y - bob); g.scale(s, s);
  g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.ellipse(0, bob, 12, 3.2, 0, 0, 7); g.fill();
  g.fillStyle = col; g.beginPath(); g.moveTo(-11, 0); g.quadraticCurveTo(-11, -26, 0, -27); g.quadraticCurveTo(11, -26, 11, 0); g.closePath(); g.fill();
  g.beginPath(); g.arc(0, -35, 8.5, 0, 7); g.fill();
  if (arm > 0) { g.strokeStyle = col; g.lineWidth = 4.5; g.lineCap = "round"; g.beginPath(); g.moveTo(6, -22); g.lineTo(14, -22 - 18 * arm); g.stroke(); }
  g.restore();
}
function spawnCoin(f, fx, fy) {
  const p = pool();
  HS.coins.push({ x0: fx, y0: fy, x1: p.x + rnd(-p.rx * 0.35, p.rx * 0.35), y1: p.y + rnd(-2, 4), t: 0, dur: rnd(1.25, 1.9), peak: HS.H * rnd(0.28, 0.42), r: rnd(6, 9), ph: rnd(0, 6), trail: [] });
  f.arm = 1;
}
function drawHero(now) {
  const cv = HS.cv; if (!cv || !cv.isConnected) return;
  const g = cv.getContext("2d"), { W, H } = HS, dt = Math.min(0.05, (now - HS.t0) / 1000 || 0.016); HS.t0 = now;
  const time = now / 1000, motion = !reduce;
  HS.mx += (HS.tx - HS.mx) * 0.06; HS.my += (HS.ty - HS.my) * 0.06;
  const mx = HS.mx, my = HS.my, gy = groundY(), P = pool();
  g.setTransform(HS.dpr, 0, 0, HS.dpr, 0, 0); g.clearRect(0, 0, W, H);
  /* sky */
  const sky = g.createLinearGradient(0, 0, 0, gy); sky.addColorStop(0, "#9fd3ff"); sky.addColorStop(0.55, "#d3ebff"); sky.addColorStop(1, "#f9f7f0");
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const sun = g.createRadialGradient(W * 0.8 + mx * -20, H * 0.2, 0, W * 0.8, H * 0.2, H * 0.55); sun.addColorStop(0, "rgba(255,247,214,.95)"); sun.addColorStop(0.25, "rgba(255,240,190,.4)"); sun.addColorStop(1, "rgba(255,240,190,0)");
  g.fillStyle = sun; g.fillRect(0, 0, W, H);
  /* clouds */
  g.fillStyle = "rgba(255,255,255,.55)";
  for (const c of HS.clouds) {
    if (motion) c.x = (c.x + dt * c.v) % 1.2;
    const x = (c.x - 0.1) * W + mx * -26, y = c.y * H + my * -8, s = c.s * Math.max(0.7, W / 1300) * 60;
    g.beginPath(); g.ellipse(x, y + s * 0.3, s * 1.1, s * 0.32, 0, 0, 7); g.ellipse(x - s * 0.45, y, s * 0.4, s * 0.38, 0, 0, 7); g.ellipse(x + s * 0.1, y - s * 0.16, s * 0.5, s * 0.5, 0, 0, 7); g.ellipse(x + s * 0.6, y + s * 0.04, s * 0.34, s * 0.3, 0, 0, 7); g.fill();
  }
  /* hills */
  const hill = (col, base, amp, f, ph, par) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, base + Math.sin(x * f + ph + mx * par * 0.004) * amp); g.lineTo(W, H); g.fill(); };
  hill("#bfe0f8", H * 0.7, H * 0.035, 0.004, 1, -30); hill("#9ccdf1", H * 0.77, H * 0.03, 0.0055, 3, -55);
  /* pool: light column, basin, water */
  const glow = HS.glow; HS.glow = Math.max(0, HS.glow - dt * 1.4);
  const col = g.createLinearGradient(0, P.y, 0, H * 0.12); col.addColorStop(0, `rgba(143,208,255,${0.5 + glow * 0.3})`); col.addColorStop(1, "rgba(143,208,255,0)");
  g.fillStyle = col; g.beginPath(); g.moveTo(P.x - P.rx * 0.8, P.y); g.lineTo(P.x - P.rx * 0.22, H * 0.12); g.lineTo(P.x + P.rx * 0.22, H * 0.12); g.lineTo(P.x + P.rx * 0.8, P.y); g.fill();
  g.fillStyle = "#0f3659"; g.beginPath(); g.ellipse(P.x, P.y + P.ry * 0.55, P.rx * 1.08, P.ry * 1.25, 0, 0, 7); g.fill();
  g.fillStyle = "#13426f"; g.beginPath(); g.ellipse(P.x, P.y + P.ry * 0.2, P.rx * 1.08, P.ry * 1.2, 0, 0, 7); g.fill();
  const water = g.createLinearGradient(0, P.y - P.ry, 0, P.y + P.ry); water.addColorStop(0, "#8fd0ff"); water.addColorStop(1, "#2e96ff");
  g.fillStyle = water; g.beginPath(); g.ellipse(P.x, P.y, P.rx, P.ry, 0, 0, 7); g.fill();
  g.save(); g.beginPath(); g.ellipse(P.x, P.y, P.rx, P.ry, 0, 0, 7); g.clip();
  g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2;
  for (let i = 0; i < 3; i++) { g.beginPath(); for (let x = -P.rx; x <= P.rx; x += 6) g.lineTo(P.x + x, P.y + (i - 1) * P.ry * 0.45 + Math.sin(x * 0.05 + time * 1.6 + i * 2) * 2.2); g.stroke(); }
  if (glow > 0) { g.fillStyle = `rgba(255,255,255,${glow * 0.5})`; g.fillRect(P.x - P.rx, P.y - P.ry, P.rx * 2, P.ry * 2); }
  for (let i = HS.ripples.length - 1; i >= 0; i--) { const r = HS.ripples[i]; r.r += dt * P.rx * 0.9; r.a -= dt * 1.1; if (r.a <= 0) { HS.ripples.splice(i, 1); continue; }
    g.strokeStyle = `rgba(255,255,255,${r.a})`; g.lineWidth = 2; g.beginPath(); g.ellipse(r.x, r.y, r.r, r.r * 0.22, 0, 0, 7); g.stroke(); }
  g.restore();
  /* motes rising from the pool */
  for (const m of HS.motes) { if (motion) m.y += dt * m.v; if (m.y > 1) { m.y = 0; m.a = rnd(0, 6.28); m.r = rnd(0, 1); }
    const x = P.x + Math.cos(m.a + time * 0.4) * m.r * P.rx * (0.9 - m.y * 0.6), y = P.y - m.y * (P.y - H * 0.18);
    g.fillStyle = `rgba(246,196,69,${(1 - m.y) * 0.9})`; g.beginPath(); g.arc(x, y, 1.6 + (1 - m.y) * 1.8, 0, 7); g.fill(); }
  /* front ground */
  g.fillStyle = "#13426f"; g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, gy + Math.sin(x * 0.007 + 2 + mx * 0.01) * H * 0.012); g.lineTo(W, H); g.fill();
  /* crowd, back row first */
  const rows = [0.915, 0.955, 0.995];
  for (const row of [0, 1, 2]) for (const f of HS.crowd) {
    if (f.row !== row) continue;
    const s = (0.62 + row * 0.2) * clamp(W / 1280, 0.65, 1.2) * 1.15, x = f.x * W + mx * (6 + row * 4), y = H * rows[row] + my * 3;
    if (motion) { f.next -= dt; if (f.next <= 0) { f.next = rnd(2, 7); spawnCoin(f, x + 14 * s, y - 40 * s); } f.arm = Math.max(0, f.arm - dt * 2.2); }
    figure(g, x, y, s, f.c, f.arm, Math.max(0, Math.sin(time * 2 + f.ph)) * 2 * s);
  }
  /* coins in flight */
  for (let i = HS.coins.length - 1; i >= 0; i--) {
    const c = HS.coins[i]; c.t += dt / c.dur; const k = Math.min(1, c.t);
    const x = c.x0 + (c.x1 - c.x0) * k, y = c.y0 + (c.y1 - c.y0) * k - 4 * c.peak * k * (1 - k);
    c.trail.push([x, y]); if (c.trail.length > 7) c.trail.shift();
    c.trail.forEach(([tx, ty], j) => { g.fillStyle = `rgba(246,196,69,${(j / 7) * 0.35})`; g.beginPath(); g.arc(tx, ty, c.r * 0.5, 0, 7); g.fill(); });
    drawCoin(g, x, y, c.r, Math.cos(c.t * 14 + c.ph), 0, 1);
    if (k >= 1) { HS.coins.splice(i, 1); HS.ripples.push({ x: c.x1, y: c.y1, r: 4, a: 0.9 }); HS.glow = Math.min(1, HS.glow + 0.5);
      for (let j = 0; j < 5; j++) HS.sparks.push({ x: c.x1, y: c.y1, vx: rnd(-90, 90), vy: rnd(-170, -60), l: 0 }); }
  }
  for (let i = HS.sparks.length - 1; i >= 0; i--) { const s = HS.sparks[i]; s.l += dt; s.vy += 420 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.l > 0.7) { HS.sparks.splice(i, 1); continue; } g.fillStyle = `rgba(255,224,138,${1 - s.l / 0.7})`; g.beginPath(); g.arc(s.x, s.y, 2.2, 0, 7); g.fill(); }
}
function heroLoop(now) { requestAnimationFrame(heroLoop); if (document.hidden || !HS.cv?.isConnected) { HS.t0 = now; return; } drawHero(now); }
export function mountHero(cv) {
  HS.cv = cv; fitHero(); if (!HS.crowd) initHero();
  if (!HS.started) {
    HS.started = true; addEventListener("resize", fitHero);
    addEventListener("pointermove", (e) => { HS.tx = e.clientX / innerWidth - 0.5; HS.ty = e.clientY / innerHeight - 0.5; }, { passive: true });
    if (!reduce) requestAnimationFrame(heroLoop);
  }
  if (reduce) { for (let i = 0; i < 4; i++) { const f = HS.crowd[i * 7]; spawnCoin(f, 100, 100); HS.coins[i].t = 0.3 + i * 0.15; } drawHero(performance.now()); }
}

// Original inline illustrations for Versura. Flat shapes in the sky / navy / cream / gold palette.

const coin = (x, y, r = 14, rot = 0) => `
  <g transform="translate(${x} ${y}) rotate(${rot})">
    <ellipse cx="0" cy="${r * 0.18}" rx="${r}" ry="${r * 0.92}" fill="#c98a1c"/>
    <ellipse cx="0" cy="0" rx="${r}" ry="${r * 0.92}" fill="#f6c445"/>
    <ellipse cx="0" cy="0" rx="${r * 0.66}" ry="${r * 0.6}" fill="none" stroke="#d9a02a" stroke-width="2"/>
    <path d="M-${r * 0.22} -${r * 0.28} L0 ${r * 0.3} L${r * 0.22} -${r * 0.28}" fill="none" stroke="#b27812" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;

const cloud = (x, y, s = 1, o = 1) => `
  <g transform="translate(${x} ${y}) scale(${s})" opacity="${o}" fill="#fff">
    <ellipse cx="0" cy="12" rx="46" ry="14"/><circle cx="-16" cy="2" r="16"/><circle cx="8" cy="-6" r="20"/><circle cx="28" cy="4" r="13"/>
  </g>`;

/** Hero scene: many small coins flowing into one matching pool, under a soft sky. */
export function heroScene() {
  return `
  <svg viewBox="0 0 560 420" role="img" aria-label="Many small coins flowing into one shared matching pool" xmlns="http://www.w3.org/2000/svg">
    <rect width="560" height="420" rx="49" fill="#cde7fb"/>
    ${cloud(96, 70, 1.1)}${cloud(450, 52, 0.8, 0.9)}${cloud(380, 140, 0.6, 0.8)}
    <ellipse cx="190" cy="372" rx="190" ry="22" fill="#a9d3f3"/>
    <!-- pool jar -->
    <g transform="translate(-112 0)">
      <path d="M190 200 h180 v110 a52 52 0 0 1 -52 52 h-76 a52 52 0 0 1 -52 -52z" fill="#13426f"/>
      <rect x="180" y="184" width="200" height="26" rx="13" fill="#0f3659"/>
      <path d="M205 262 q75 -26 150 0 v48 a44 44 0 0 1 -44 44 h-62 a44 44 0 0 1 -44 -44z" fill="#1d5d95"/>
      ${coin(236, 300, 15, -12)}${coin(280, 316, 16, 8)}${coin(324, 298, 15, 14)}${coin(258, 276, 14, 4)}${coin(304, 276, 14, -8)}
      <text x="280" y="344" text-anchor="middle" font-family="Nunito, system-ui, sans-serif" font-weight="800" font-size="13" fill="#bde1f9" letter-spacing="1.5">MATCHING POOL</text>
    </g>
    <!-- small gifts falling in -->
    <g transform="translate(-112 0)">
    ${coin(120, 150, 12, -14)}${coin(168, 112, 11, 10)}${coin(150, 196, 10, -4)}
    ${coin(432, 160, 12, 12)}${coin(398, 108, 11, -10)}${coin(446, 214, 10, 6)}
    ${coin(280, 92, 12, 0)}${coin(246, 140, 10, 16)}${coin(318, 150, 11, -16)}
    <g fill="none" stroke="#2e96ff" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 10" opacity="0.8">
      <path d="M128 164 C 150 190, 190 200, 214 206"/><path d="M426 172 C 400 196, 366 204, 346 208"/><path d="M280 106 C 280 140, 280 168, 280 190"/>
    </g></g>
  </svg>`;
}

export function iconGive() {
  return `<svg viewBox="0 0 120 90" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${coin(30, 52, 15, -10)}${coin(60, 40, 17, 6)}${coin(90, 56, 15, 12)}<path d="M18 74h84" stroke="#73b9ff" stroke-width="5" stroke-linecap="round"/></svg>`;
}
export function iconCrowd() {
  const p = (x, c) => `<g transform="translate(${x} 0)"><circle cx="0" cy="34" r="11" fill="${c}"/><path d="M-17 74 a17 17 0 0 1 34 0z" fill="${c}"/></g>`;
  return `<svg viewBox="0 0 120 90" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${p(26, "#73b9ff")}${p(94, "#73b9ff")}${p(60, "#2e96ff")}</svg>`;
}
export function iconCheck() {
  return `<svg viewBox="0 0 120 90" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M60 10 l34 12 v26 c0 18 -14 30 -34 36 c-20 -6 -34 -18 -34 -36 V22z" fill="#2e96ff"/><path d="M44 48 l11 11 l22 -24" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/** Brand mark: a coin with a V, in the palette. */
export function logoMark(size = 34) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <circle cx="20" cy="22" r="17" fill="#0254a5"/><circle cx="20" cy="20" r="17" fill="#2e96ff"/>
    <path d="M11.5 13.5 L20 28 L28.5 13.5" fill="none" stroke="#fff" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

export function emptyArt() {
  return `<svg viewBox="0 0 200 120" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${cloud(60, 40, 0.9)}${cloud(150, 66, 0.7, 0.9)}<ellipse cx="100" cy="104" rx="70" ry="9" fill="#cde7fb"/>${coin(100, 80, 16, 8)}</svg>`;
}

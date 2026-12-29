/* «Гадание на валенке» — 003-valenok
 * 27.0 s · 1080×1920 · 30 fps · 810 frames
 * Deterministic 2D canvas film (no external assets). window.renderAt(t) draws time t (seconds).
 */
'use strict';

const W = 1080, H = 1920, FPS = 30, DUR = 27.0;
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');

/* ---------- math & helpers ---------- */
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };
const smoother = u => { u = clamp(u); return u * u * u * (u * (u * 6 - 15) + 10); };
const outCubic = u => { u = clamp(u); return 1 - Math.pow(1 - u, 3); };
const inCubic = u => { u = clamp(u); return u * u * u; };
const outQuad = u => { u = clamp(u); return 1 - (1 - u) * (1 - u); };
const inQuad = u => { u = clamp(u); return u * u; };
const outBack = (u, s = 1.70158) => { u = clamp(u); const p = u - 1; return 1 + (s + 1) * p * p * p + s * p * p; };
const range = (t, a, b) => clamp((t - a) / (b - a));
const seg = (t, a, b, ease = smooth) => ease(range(t, a, b));
function kf(t, keys, ease = smooth) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (t <= t1) { const u = (t - t0) / Math.max(1e-6, t1 - t0); return v0 + (v1 - v0) * ease(u); }
  }
  return keys[keys.length - 1][1];
}
function kfv(t, keys, ease = smooth) {
  if (t <= keys[0][0]) return keys[0][1].slice();
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (t <= t1) {
      const u = ease((t - t0) / Math.max(1e-6, t1 - t0));
      return v0.map((x, j) => lerp(x, v1[j], u));
    }
  }
  return keys[keys.length - 1][1].slice();
}
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const hexCache = {};
function hexToRgb(h) {
  if (hexCache[h]) return hexCache[h];
  const s = h.replace('#', '');
  const v = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  hexCache[h] = v; return v;
}
function rgba(h, a = 1) { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }
function lighten(h, k) {
  const [r, g, b] = hexToRgb(h);
  const m = c => Math.round(clamp(c + (k >= 0 ? (255 - c) * k : c * k), 0, 255));
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

/* ---------- timeline constants (seconds) ---------- */
const T = {
  titleIn: 0.05, titleFull: 0.45, titleOut0: 2.10, titleOut1: 2.55,
  windup0: 2.55, windupMax: 3.30, release1: 3.42, land1: 4.58,
  oi: 5.15, gate0: 6.35, gate1: 7.25, enter0: 6.98, arrive: 8.15,
  l02: 8.35, take0: 8.95, take1: 9.38, turnExit0: 9.68, exit0: 9.95, exit1: 11.85,
  idea: 10.95, windup2a: 11.18, release2: 12.12, hit2: 12.56, catch2: 12.86,
  turnBack0: 13.02, turnBack1: 13.28, walkBack0: 13.38, walkBack1: 14.42,
  l03: 13.50, l04: 14.95, l05: 16.05,
  sign0: 16.50, sign1: 16.92, shrug0: 17.25, offer0: 17.95, engage: 18.68,
  coupleWalk0: 19.25, coupleExit: 21.62, l06: 21.45,
  endCard0: 22.80, endCard1: 23.25, stamp: 23.85
};

/* ---------- drawing primitives ---------- */
function rr(c, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function poly(c, pts, fill, stroke, lw) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 2; c.stroke(); }
}
function dot(c, x, y, r, fill) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); }
function ell(c, x, y, rx, ry, rot, fill) {
  c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot || 0, 0, Math.PI * 2); c.fillStyle = fill; c.fill();
}
function caps(c, x1, y1, x2, y2, w, col) {
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}
function heart(c, x, y, s, fill) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.beginPath();
  c.moveTo(0, 5);
  c.bezierCurveTo(-10, -3, -8, -12, 0, -6);
  c.bezierCurveTo(8, -12, 10, -3, 0, 5);
  c.closePath(); c.fillStyle = fill; c.fill(); c.restore();
}
function star4(c, x, y, r, fill, rot = 0) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, rr2 = i % 2 === 0 ? r : r * 0.32;
    c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr2, Math.sin(a) * rr2);
  }
  c.closePath(); c.fillStyle = fill; c.fill(); c.restore();
}
function burst(c, x, y, r, n, inner, fill, stroke, lw, rot = 0) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = i * Math.PI / n, rr2 = i % 2 === 0 ? r : r * inner;
    c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr2, Math.sin(a) * rr2);
  }
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 4; c.lineJoin = 'round'; c.stroke(); }
  c.restore();
}

/* =====================================================================
 *  STATIC BACKGROUND (baked once into an offscreen canvas)
 * ===================================================================== */
const BG = document.createElement('canvas'); BG.width = W; BG.height = H;
const GATE = { x0: 552, x1: 848, y0: 604, y1: 936 };

function paintBackground() {
  const c = BG.getContext('2d');
  const rnd = mulberry32(20260103);

  // ---- sky ----
  let g = c.createLinearGradient(0, 0, 0, 780);
  g.addColorStop(0.00, '#6F8FAF');
  g.addColorStop(0.34, '#93AEC6');
  g.addColorStop(0.62, '#C2CED9');
  g.addColorStop(0.82, '#EEDCC9');
  g.addColorStop(1.00, '#F6D6B4');
  c.fillStyle = g; c.fillRect(0, 0, W, 980);

  // soft sunrise glow on the left horizon
  c.save(); c.translate(170, 590); c.scale(1.9, 1);
  let sg = c.createRadialGradient(0, 0, 10, 0, 0, 420);
  sg.addColorStop(0, 'rgba(255,226,178,0.85)');
  sg.addColorStop(0.35, 'rgba(255,214,165,0.42)');
  sg.addColorStop(1, 'rgba(255,210,160,0)');
  c.fillStyle = sg; c.beginPath(); c.arc(0, 0, 420, 0, Math.PI * 2); c.fill(); c.restore();
  dot(c, 150, 566, 44, 'rgba(255,242,214,0.95)');

  // overcast cloud bands
  const clouds = [
    [250, 150, 240, 34, 0.20], [700, 96, 300, 40, 0.16], [930, 220, 230, 30, 0.18],
    [510, 252, 190, 24, 0.14], [140, 320, 210, 26, 0.12], [820, 390, 260, 24, 0.13],
    [340, 420, 200, 20, 0.10]
  ];
  for (const [x, y, rx, ry, a] of clouds) {
    const cg = c.createLinearGradient(0, y - ry, 0, y + ry);
    cg.addColorStop(0, `rgba(246,244,240,${a * 1.15})`);
    cg.addColorStop(1, `rgba(206,216,228,${a * 0.55})`);
    ell(c, x, y, rx, ry, 0, cg);
  }

  // ---- distant forest band ----
  c.fillStyle = '#91A7BB';
  c.beginPath(); c.moveTo(0, 610);
  for (let x = 0; x <= W; x += 18) {
    const y = 592 + Math.sin(x * 0.011 + 1.2) * 14 + Math.sin(x * 0.031) * 7 + (rnd() - 0.5) * 10;
    c.lineTo(x, y);
  }
  c.lineTo(W, 760); c.lineTo(0, 760); c.closePath(); c.fill();
  // row of far fir silhouettes
  for (let i = 0; i < 26; i++) {
    const x = i * 44 + (rnd() - 0.5) * 20, h = 46 + rnd() * 52, base = 655 + rnd() * 14;
    poly(c, [[x, base - h], [x - h * 0.28, base], [x + h * 0.28, base]], 'rgba(108,132,156,0.82)');
  }

  // ---- distant snowy hills ----
  g = c.createLinearGradient(0, 620, 0, 820);
  g.addColorStop(0, '#DCE7F1'); g.addColorStop(1, '#C7D8E7');
  c.fillStyle = g;
  c.beginPath(); c.moveTo(0, 664);
  c.bezierCurveTo(180, 612, 340, 660, 520, 650);
  c.bezierCurveTo(720, 638, 880, 600, 1080, 652);
  c.lineTo(1080, 900); c.lineTo(0, 900); c.closePath(); c.fill();
  // subtle hill shading
  c.fillStyle = 'rgba(170,195,218,0.35)';
  c.beginPath(); c.moveTo(0, 720); c.bezierCurveTo(220, 668, 380, 706, 560, 694);
  c.bezierCurveTo(760, 682, 920, 660, 1080, 704); c.lineTo(1080, 790); c.lineTo(0, 790); c.closePath(); c.fill();

  // ---- far birches & firs behind the fence ----
  function birch(x, baseY, h, lean, shade) {
    c.save();
    const topX = x + lean;
    // trunk
    c.strokeStyle = shade ? '#E3EBF1' : '#F4F7F8'; c.lineCap = 'round';
    c.lineWidth = 10; c.beginPath(); c.moveTo(x, baseY);
    c.quadraticCurveTo(x + lean * 0.3, baseY - h * 0.5, topX, baseY - h); c.stroke();
    // dark dashes
    c.strokeStyle = shade ? '#6E8395' : '#59697A'; c.lineWidth = 3;
    for (let i = 1; i < 7; i++) {
      const u = i / 7, px = x + lean * u * u, py = baseY - h * u;
      c.beginPath(); c.moveTo(px - 4, py); c.lineTo(px + (i % 2 ? 4 : -2), py + 1); c.stroke();
    }
    // branches
    c.strokeStyle = shade ? '#8EA3B6' : '#7D93A7'; c.lineWidth = 3;
    const br = [[0.45, -46, -64], [0.55, 50, -58], [0.68, -40, -48], [0.78, 38, -42], [0.9, -24, -30]];
    for (const [u, dx, dy] of br) {
      const bx = x + lean * u * u, by = baseY - h * u;
      c.beginPath(); c.moveTo(bx, by);
      c.quadraticCurveTo(bx + dx * 0.5, by + dy * 0.3, bx + dx, by + dy); c.stroke();
      // twigs
      c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(bx + dx * 0.55, by + dy * 0.45); c.lineTo(bx + dx * 0.8 + 8, by + dy * 0.6 - 10); c.stroke();
      c.lineWidth = 3;
    }
    c.restore();
  }
  function fir(x, baseY, h, col, snowy) {
    for (let i = 0; i < 4; i++) {
      const u = i / 4, w = h * (0.34 - u * 0.16), y0 = baseY - h * (0.25 + 0.68 * u), y1 = baseY - h * (0.03 + 0.72 * u);
      poly(c, [[x, y0 - h * 0.14], [x - w, y1], [x + w, y1]], col);
      if (snowy) poly(c, [[x, y0 - h * 0.14], [x - w * 0.72, y0 + h * 0.07], [x + w * 0.72, y0 + h * 0.07]], snowy);
    }
    c.fillStyle = '#5B4A3C'; c.fillRect(x - 4, baseY - 4, 8, 22);
  }
  fir(468, 714, 150, '#557A74', 'rgba(240,246,250,0.86)');
  fir(1016, 736, 178, '#4F726E', 'rgba(240,246,250,0.86)');
  fir(392, 716, 112, '#628680', null);
  birch(420, 720, 250, -26, true);
  birch(905, 742, 330, 24, false);
  birch(984, 752, 250, -18, true);

  // ---- izba (left) ----
  function izba(x, y, w, wallH, roofH, tint, shade, litWin) {
    // wall
    const wg = c.createLinearGradient(x, y, x + w, y);
    wg.addColorStop(0, tint); wg.addColorStop(1, shade);
    c.fillStyle = wg; c.fillRect(x, y, w, wallH);
    // log lines
    c.strokeStyle = 'rgba(60,40,30,0.28)'; c.lineWidth = 2;
    for (let yy = y + 26; yy < y + wallH; yy += 28) {
      c.beginPath(); c.moveTo(x, yy); c.lineTo(x + w, yy); c.stroke();
      c.strokeStyle = 'rgba(255,235,210,0.10)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x, yy + 2); c.lineTo(x + w, yy + 2); c.stroke();
      c.strokeStyle = 'rgba(60,40,30,0.28)'; c.lineWidth = 2;
    }
    // roof: snowy slope
    c.beginPath();
    c.moveTo(x - 26, y + 8); c.lineTo(x + w * 0.5, y - roofH); c.lineTo(x + w + 26, y + 8); c.closePath();
    c.fillStyle = '#5B4A40'; c.fill();
    // snow cap on roof
    c.beginPath();
    c.moveTo(x - 34, y + 8);
    c.quadraticCurveTo(x + 4, y - 14, x + w * 0.5 - 10, y - roofH - 6);
    c.quadraticCurveTo(x + w * 0.5 + 10, y - roofH - 14, x + w * 0.5 + 22, y - roofH + 2);
    c.quadraticCurveTo(x + w - 10, y - 26, x + w + 36, y + 8);
    c.quadraticCurveTo(x + w * 0.55, y - 12, x + w * 0.5, y - roofH + 10);
    c.quadraticCurveTo(x + w * 0.3, y - 16, x - 34, y + 8);
    c.closePath();
    c.fillStyle = '#F2F7FA'; c.fill();
    c.fillStyle = 'rgba(160,188,212,0.55)';
    c.beginPath(); c.moveTo(x - 30, y + 8); c.quadraticCurveTo(x + 30, y - 8, x + w * 0.5 - 12, y - roofH + 16);
    c.quadraticCurveTo(x + w * 0.2, y + 6, x - 30, y + 8); c.closePath(); c.fill();
    // eave line
    c.strokeStyle = 'rgba(50,38,32,0.5)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(x - 22, y + 8); c.lineTo(x + w + 22, y + 8); c.stroke();
    // window(s)
    const wins = litWin || [];
    for (const [wx, wy, ww, wh] of wins) {
      // carved frame
      c.fillStyle = '#EDE0C8'; c.fillRect(wx - 14, wy - 16, ww + 28, wh + 32);
      c.fillStyle = '#B7423C'; c.fillRect(wx - 14, wy - 16, ww + 28, 9);
      c.fillStyle = '#F6D48C'; c.fillRect(wx, wy, ww, wh);
      const fg = c.createLinearGradient(wx, wy, wx, wy + wh);
      fg.addColorStop(0, 'rgba(255,245,210,0.9)'); fg.addColorStop(1, 'rgba(233,166,80,0.45)');
      c.fillStyle = fg; c.fillRect(wx, wy, ww, wh);
      c.strokeStyle = '#EFE3CC'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(wx + ww / 2, wy); c.lineTo(wx + ww / 2, wy + wh);
      c.moveTo(wx, wy + wh / 2); c.lineTo(wx + ww, wy + wh / 2); c.stroke();
      // carved bottom valance
      c.fillStyle = '#EDE0C8'; c.fillRect(wx - 14, wy + wh + 8, ww + 28, 8);
    }
  }
  izba(-40, 560, 356, 230, 118, '#8B6046', '#6F4C38', [[116, 632, 92, 92], [244, 640, 56, 62]]);
  // chimney + smoke for left izba
  c.fillStyle = '#7B5240'; c.fillRect(226, 438, 40, 62);
  c.fillStyle = '#F2F7FA'; c.fillRect(220, 430, 52, 14);
  for (let i = 0; i < 3; i++) {
    const a = 0.16 - i * 0.04;
    ell(c, 250 + i * 18, 402 - i * 30, 20 + i * 8, 13 + i * 5, 0, `rgba(235,240,245,${a})`);
  }
  izba(748, 588, 390, 224, 126, '#7C5743', '#624435', [[820, 660, 84, 84], [952, 668, 60, 60]]);
  // tiny far bell tower silhouette
  c.fillStyle = '#8DA2B5';
  c.fillRect(512, 560, 34, 110);
  poly(c, [[506, 560], [529, 512], [552, 560]], '#8DA2B5');
  c.fillStyle = '#8DA2B5'; c.fillRect(524, 486, 4, 30); c.fillRect(518, 494, 16, 4);
  c.fillStyle = '#E9F0F6';
  poly(c, [[506, 560], [529, 514], [552, 560]], 'rgba(238,245,250,0.72)');

  // ---- lane ground behind fence & gate opening ----
  g = c.createLinearGradient(0, 730, 0, 960);
  g.addColorStop(0, '#D7E4EE'); g.addColorStop(0.55, '#C9DBE9'); g.addColorStop(1, '#E2ECF4');
  c.fillStyle = g; c.fillRect(0, 730, W, 240);
  // distant lane path curving from gate
  c.save();
  c.beginPath(); c.moveTo(560, 936); c.bezierCurveTo(600, 860, 700, 800, 760, 744);
  c.lineTo(806, 744); c.bezierCurveTo(760, 812, 720, 870, 700, 936); c.closePath();
  const pg = c.createLinearGradient(0, 744, 0, 936);
  pg.addColorStop(0, 'rgba(246,236,224,0.85)'); pg.addColorStop(1, 'rgba(214,228,240,0.65)');
  c.fillStyle = pg; c.fill();
  // soft ruts
  c.strokeStyle = 'rgba(150,176,198,0.5)'; c.lineWidth = 5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(606, 930); c.bezierCurveTo(636, 866, 712, 812, 762, 752); c.stroke();
  c.beginPath(); c.moveTo(672, 932); c.bezierCurveTo(686, 876, 742, 822, 792, 756); c.stroke();
  c.restore();

  // ---- fence (static panels + posts) ----
  const fenceCol = '#557F7C', fenceDark = '#456C69', fenceHi = '#67928E';
  function fencePanel(x0, x1) {
    c.save();
    c.beginPath(); c.rect(x0, 620, x1 - x0, 350); c.clip();
    for (let x = x0; x < x1; x += 52) {
      const w = 46;
      const col = (Math.floor(x / 52) % 2 === 0) ? fenceCol : '#5B8682';
      c.fillStyle = col; c.fillRect(x, 640, w, 300);
      // vertical grain
      c.strokeStyle = 'rgba(30,55,55,0.22)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x + 12 + (x % 7), 660); c.lineTo(x + 10, 930); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.10)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x + 34, 660); c.lineTo(x + 36, 925); c.stroke();
      // pointed picket top
      c.fillStyle = col;
      c.beginPath(); c.moveTo(x, 646); c.lineTo(x + w / 2, 626); c.lineTo(x + w, 646); c.closePath(); c.fill();
    }
    // horizontal rails
    c.fillStyle = 'rgba(43,74,72,0.55)'; c.fillRect(x0, 696, x1 - x0, 16);
    c.fillStyle = 'rgba(43,74,72,0.45)'; c.fillRect(x0, 868, x1 - x0, 16);
    c.restore();
    // snow cap along picket tops
    c.fillStyle = '#F3F8FB';
    c.beginPath();
    c.moveTo(x0, 644);
    for (let x = x0; x <= x1; x += 26) {
      const yy = 630 + Math.sin(x * 0.06) * 5 + ((x / 26) % 2 ? -3 : 2);
      c.lineTo(x, yy);
    }
    c.lineTo(x1, 652); c.lineTo(x0, 650); c.closePath(); c.fill();
    c.fillStyle = 'rgba(164,190,213,0.55)'; c.fillRect(x0, 648, x1 - x0, 7);
  }
  fencePanel(-20, 536);
  fencePanel(866, 1100);

  // gate posts (static)
  for (const px of [530, 862]) {
    c.fillStyle = '#3E6360'; c.fillRect(px, 606, 34, 336);
    c.fillStyle = 'rgba(22,42,42,0.35)'; c.fillRect(px + 24, 606, 10, 336);
    c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(px + 4, 610, 6, 320);
    // post cap snow
    c.fillStyle = '#F4F9FC';
    c.beginPath(); c.ellipse(px + 17, 602, 27, 13, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(160,188,212,0.6)';
    c.beginPath(); c.ellipse(px + 17, 608, 24, 6, 0, 0, Math.PI * 2); c.fill();
  }

  // ---- yard snow foreground ----
  g = c.createLinearGradient(0, 930, 0, 1920);
  g.addColorStop(0, '#E8F0F7');
  g.addColorStop(0.28, '#E1ECF5');
  g.addColorStop(0.62, '#D2E1EE');
  g.addColorStop(1, '#C6D8E8');
  c.fillStyle = g; c.fillRect(0, 930, W, 990);

  // fence base drift & shadow
  c.fillStyle = 'rgba(150,177,201,0.42)';
  c.beginPath(); c.moveTo(0, 936);
  for (let x = 0; x <= W; x += 40) c.lineTo(x, 936 + Math.sin(x * 0.024) * 8 + (x > 900 ? 10 : 0));
  c.lineTo(W, 984); c.lineTo(0, 984); c.closePath(); c.fill();
  // soft snow bank against the fence
  c.fillStyle = 'rgba(247,251,253,0.86)';
  c.beginPath(); c.moveTo(0, 956);
  c.bezierCurveTo(160, 928, 310, 946, 470, 940);
  c.bezierCurveTo(640, 934, 820, 944, 1080, 930);
  c.lineTo(1080, 980); c.bezierCurveTo(760, 996, 300, 994, 0, 976); c.closePath(); c.fill();

  // big drifting ground contour (cool shadows)
  c.fillStyle = 'rgba(178,201,221,0.36)';
  c.beginPath(); c.moveTo(0, 1090);
  c.bezierCurveTo(240, 1020, 420, 1120, 700, 1050);
  c.bezierCurveTo(880, 1010, 1000, 1060, 1080, 1040);
  c.lineTo(1080, 1240); c.bezierCurveTo(760, 1300, 360, 1180, 0, 1260); c.closePath(); c.fill();
  // warm sunlit sweep on left foreground
  const warm = c.createLinearGradient(0, 1000, 780, 1560);
  warm.addColorStop(0, 'rgba(250,224,196,0.40)');
  warm.addColorStop(0.6, 'rgba(246,228,208,0.16)');
  warm.addColorStop(1, 'rgba(246,228,208,0)');
  c.fillStyle = warm;
  c.beginPath(); c.moveTo(0, 1000); c.bezierCurveTo(340, 1010, 640, 1120, 820, 1430);
  c.bezierCurveTo(520, 1500, 220, 1400, 0, 1450); c.closePath(); c.fill();

  // shadows cast by fence/gate toward viewer (soft blue)
  c.fillStyle = 'rgba(143,170,195,0.34)';
  c.beginPath(); c.moveTo(520, 946); c.lineTo(880, 946); c.lineTo(1010, 1042); c.lineTo(700, 1000); c.closePath(); c.fill();

  // trodden path from gate into yard, curving to the girl's spot
  c.save();
  c.beginPath();
  c.moveTo(566, 946); c.bezierCurveTo(560, 1070, 500, 1180, 420, 1330);
  c.lineTo(300, 1460); c.lineTo(470, 1470); c.bezierCurveTo(560, 1310, 680, 1130, 806, 946);
  c.closePath();
  const trap = c.createLinearGradient(0, 950, 0, 1470);
  trap.addColorStop(0, 'rgba(199,217,233,0.65)'); trap.addColorStop(1, 'rgba(214,228,240,0.25)');
  c.fillStyle = trap; c.fill();
  c.restore();

  // boot prints along the path and across foreground
  function print(x, y, s, rot, alpha) {
    c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
    c.fillStyle = `rgba(139,166,190,${alpha})`;
    c.beginPath(); c.ellipse(0, 0, 22, 11, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(26, -2, 10, 7, 0, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  // trail from lower left to girl, then toward gate
  const trail = [
    [40, 1760, 1.6, -0.5, 0.30], [150, 1680, 1.55, -0.5, 0.30], [110, 1620, 1.5, -0.9, 0.27],
    [255, 1540, 1.35, -0.55, 0.26], [225, 1470, 1.25, -1.0, 0.22],
    [400, 1480, 1.0, -0.2, 0.22], [455, 1410, 0.95, -0.6, 0.20], [500, 1330, 0.85, -0.7, 0.2],
    [530, 1250, 0.78, -0.75, 0.18], [560, 1170, 0.7, -0.7, 0.17], [590, 1100, 0.62, -0.65, 0.16],
    [610, 1035, 0.55, -0.55, 0.15], [645, 985, 0.48, -0.3, 0.13]
  ];
  for (const [x, y, s, rot, a] of trail) {
    print(x, y, s, rot, a); print(x + 24 * s, y - 12 * s, s * 0.9, rot + 0.1, a * 0.9);
  }
  // decorative drifted snow highlights
  for (let i = 0; i < 16; i++) {
    const x = rnd() * W, y = 1050 + rnd() * 800;
    c.strokeStyle = `rgba(255,255,255,${0.06 + rnd() * 0.08})`; c.lineWidth = 10 + rnd() * 18; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - 60, y); c.quadraticCurveTo(x, y - 14, x + 90, y - 2); c.stroke();
  }
  // sparse dry grass tufts near fence
  function twig(x, y, len, col) {
    c.strokeStyle = col; c.lineWidth = 3; c.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(x + i * len * 0.25, y - len * 0.55, x + i * len * 0.52, y - len * (0.85 + 0.1 * Math.abs(i) % 2)); c.stroke();
    }
  }
  twig(48, 1012, 84, '#8B7A64'); twig(492, 1004, 56, '#948570'); twig(1030, 1048, 72, '#7E7568');

  // tiny snow speckles baked on ground
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W, y = 960 + rnd() * 920;
    dot(c, x, y, 1 + rnd() * 2, `rgba(255,255,255,${0.12 + rnd() * 0.2})`);
  }

  // vignette (cool edges)
  const vg = c.createRadialGradient(W / 2, H * 0.44, H * 0.36, W / 2, H * 0.5, H * 0.82);
  vg.addColorStop(0, 'rgba(20,40,60,0)'); vg.addColorStop(1, 'rgba(24,48,74,0.24)');
  c.fillStyle = vg; c.fillRect(0, 0, W, H);
}
paintBackground();

/* =====================================================================
 *  GATE LEAF (animated)
 * ===================================================================== */
function drawGate(c, open, t) {
  // open: 0 closed .. 1 fully open (hinged on the left post x=552, swings inward away from camera)
  if (open >= 0.995) return;
  const ang = open * 78 * Math.PI / 180;
  const cosv = Math.cos(ang);
  const x0 = GATE.x0, y0 = GATE.y0, w = GATE.x1 - GATE.x0, h = GATE.y1 - GATE.y0;
  const vw = w * cosv;
  if (vw < 2) return;
  c.save();
  c.beginPath(); c.rect(x0, y0 - 30, vw + 4, h + 40); c.clip();
  const shade = 1 - open * 0.18;
  const base = `rgb(${Math.round(82 * shade)},${Math.round(124 * shade)},${Math.round(120 * shade)})`;
  const dark = `rgb(${Math.round(62 * shade)},${Math.round(100 * shade)},${Math.round(97 * shade)})`;
  // planks (scaled horizontally)
  const n = 6;
  for (let i = 0; i < n; i++) {
    const px = x0 + vw * i / n, pw = vw / n + 1;
    c.fillStyle = i % 2 ? base : `rgb(${Math.round(88 * shade)},${Math.round(131 * shade)},${Math.round(126 * shade)})`;
    c.fillRect(px, y0, pw, h);
    c.strokeStyle = 'rgba(24,46,45,0.35)'; c.lineWidth = Math.max(1, 3 * cosv);
    c.beginPath(); c.moveTo(px, y0); c.lineTo(px, y0 + h); c.stroke();
  }
  // rails & diagonal brace
  c.fillStyle = dark;
  c.fillRect(x0, y0 + 76, vw, 18);
  c.fillRect(x0, y0 + h - 96, vw, 18);
  c.strokeStyle = dark; c.lineWidth = Math.max(2, 16 * cosv);
  c.beginPath(); c.moveTo(x0, y0 + h - 90); c.lineTo(x0 + vw, y0 + 86); c.stroke();
  // iron hinges & ring handle
  c.fillStyle = '#2F383D';
  c.fillRect(x0, y0 + 70, Math.max(6, 34 * cosv), 26);
  c.fillRect(x0, y0 + h - 104, Math.max(6, 34 * cosv), 26);
  if (cosv > 0.5) {
    c.strokeStyle = '#2F383D'; c.lineWidth = 6;
    c.beginPath(); c.arc(x0 + vw - 34 * cosv, y0 + h * 0.52, 13, 0, Math.PI * 2); c.stroke();
  }
  // snow cap on top edge
  c.fillStyle = '#F3F8FB';
  c.beginPath();
  c.moveTo(x0 - 6, y0 + 2);
  c.quadraticCurveTo(x0 + vw * 0.4, y0 - 16, x0 + vw + 4, y0 - 2);
  c.lineTo(x0 + vw + 2, y0 + 14);
  c.quadraticCurveTo(x0 + vw * 0.5, y0 + 2, x0 - 4, y0 + 16);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(158,187,211,0.6)';
  c.beginPath(); c.moveTo(x0 - 4, y0 + 15); c.quadraticCurveTo(x0 + vw * 0.5, y0 + 4, x0 + vw + 2, y0 + 12);
  c.lineTo(x0 + vw + 2, y0 + 20); c.quadraticCurveTo(x0 + vw * 0.5, y0 + 12, x0 - 4, y0 + 22); c.closePath(); c.fill();
  c.restore();
}

/* =====================================================================
 *  CHARACTER RIGS
 * ===================================================================== */
const ARM = { upper: 60, fore: 56 };
function armPts(sx, sy, th1, th2) {
  const ex = sx + ARM.upper * Math.sin(th1), ey = sy + ARM.upper * Math.cos(th1);
  const hx = ex + ARM.fore * Math.sin(th1 + th2), hy = ey + ARM.fore * Math.cos(th1 + th2);
  return { sx, sy, ex, ey, hx, hy };
}
function drawArm(c, sx, sy, th1, th2, col, opts = {}) {
  const p = armPts(sx, sy, th1, th2);
  const wUp = opts.wUp || 38, wFore = opts.wFore || 34;
  caps(c, p.sx, p.sy, p.ex, p.ey, wUp, col);
  caps(c, p.ex, p.ey, p.hx, p.hy, wFore, col);
  // subtle shading underside
  caps(c, p.sx + 8, p.sy + 4, p.ex + 8, p.ey + 4, wUp * 0.28, 'rgba(20,30,45,0.18)');
  if (opts.cuff) {
    const u = 0.86;
    const cx = lerp(p.ex, p.hx, u), cy = lerp(p.ey, p.hy, u);
    dot(c, cx, cy, wFore * 0.62, opts.cuff);
  }
  if (opts.hand) {
    const r = opts.handR || 18;
    dot(c, p.hx, p.hy, r, opts.hand);
    dot(c, p.hx - r * 0.25, p.hy - r * 0.3, r * 0.45, 'rgba(255,255,255,0.20)');
  }
  return p;
}
function drawLegs(c, pose, cfg) {
  // pose: {near:[a,b], far:[a,b]}; cfg: {hipY, hipX, l1, l2, bootCol, sole, pant, bootW, bootH}
  const hipY = cfg.hipY || -148, hipX = cfg.hipX || 0;
  const l1 = cfg.l1 || 64, l2 = cfg.l2 || 58;
  const legs = [[pose.far, 1], [pose.near, 0]];
  for (const [leg, far] of legs) {
    if (!leg) continue;
    const [a, b] = leg;
    const hx = hipX + (far ? -6 : 6);
    const kx = hx + l1 * Math.sin(a), ky = hipY + l1 * Math.cos(a);
    const a2 = a - b;
    const fx = kx + l2 * Math.sin(a2), fy = ky + l2 * Math.cos(a2);
    const pant = far ? cfg.pantDark || cfg.pant : cfg.pant;
    caps(c, hx, hipY, kx, ky, 34, pant);
    caps(c, kx, ky, fx, fy, 30, pant);
    // boot
    const bootCol = far ? (cfg.bootDark || cfg.bootCol) : cfg.bootCol;
    const sole = far ? (cfg.soleDark || cfg.sole || '#2B2F34') : (cfg.sole || '#2B2F34');
    const rot = clamp((a2) * 0.55, -0.45, 0.45);
    c.save(); c.translate(fx, fy); c.rotate(rot);
    // ankle boot: rounded shape pointing forward (+x)
    rr(c, -16, -12, 58, 34, 15); c.fillStyle = bootCol; c.fill();
    dot(c, 36, 4, 16, bootCol);
    rr(c, -18, 12, 62, 12, 6); c.fillStyle = sole; c.fill();
    // highlight
    rr(c, -8, -8, 26, 7, 4); c.fillStyle = 'rgba(255,255,255,0.16)'; c.fill();
    c.restore();
  }
}

function drawShadow(c, x, y, rx, ry, a = 0.22) {
  ell(c, x, y, rx, ry, 0, `rgba(74,104,134,${a})`);
  ell(c, x + 4, y + 2, rx * 0.62, ry * 0.6, 0, `rgba(58,88,120,${a * 0.55})`);
}

/* ----- faces ----- */
function drawEye(c, x, y, st, col = '#2B2623') {
  // st: {open 0..1, wide, happy, lookX, lookY}
  if (st.happy) {
    c.strokeStyle = col; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - 9, y + 2); c.quadraticCurveTo(x, y - 9, x + 9, y + 2); c.stroke();
    return;
  }
  const open = st.open === undefined ? 1 : st.open;
  const wide = st.wide || 1;
  const rx = (st.rx || 5.2) * wide, ry = (st.ry || 7.2) * wide * Math.max(0.08, open);
  ell(c, x, y, rx, ry, 0, col);
  if (open > 0.35) dot(c, x + 1.6 + (st.lookX || 0) * 1.5, y - ry * 0.36, 1.9 * wide, 'rgba(255,255,255,0.92)');
}
function drawFace(c, cx, cy, st, cfg) {
  // cx,cy = face center; 3/4 view facing +x (right)
  const skin = cfg.skin, skinShade = cfg.skinShade || lighten(cfg.skin, -0.12);
  // face oval
  ell(c, cx + 4, cy, 43, 47, 0.03, skin);
  // cheek soft shading
  ell(c, cx + 8, cy + 20, 26, 16, 0, 'rgba(255,255,255,0.10)');
  // nose bump on the right (profile-ish)
  ell(c, cx + 44, cy + 4, 8, 9, 0.1, skin);
  ell(c, cx + 47, cy + 8, 4.5, 5, 0, 'rgba(190,120,95,0.35)');
  // ear
  ell(c, cx - 34, cy + 4, 8, 11, 0.1, skinShade);
  // blush
  if (st.blush > 0.02) {
    ell(c, cx + 24, cy + 19, 12, 8, 0.1, `rgba(232,110,100,${0.42 * st.blush})`);
    ell(c, cx - 12, cy + 21, 9, 6.5, 0.1, `rgba(232,110,100,${0.26 * st.blush})`);
  }
  // eyes
  const ex1 = cx + 16, ex2 = cx + 37, ey = cy - 2;
  const eyeSt = Object.assign({}, st.eye || {});
  drawEye(c, ex1, ey, eyeSt, cfg.eyeCol || '#2B2623');
  drawEye(c, ex2, ey + 0.5, Object.assign({}, eyeSt, { rx: (eyeSt.rx || 5.2) * 0.86, ry: (eyeSt.ry || 7.2) * 0.9 }), cfg.eyeCol || '#2B2623');
  // brows
  const browY = ey - 16 - (st.browUp || 0) * 5;
  const ba = (st.browAng || 0); // positive = angry/determined (inner ends down)
  c.strokeStyle = cfg.browCol || '#4A3730'; c.lineWidth = 4.4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(ex1 - 9, browY - ba * 5); c.lineTo(ex1 + 9, browY + ba * 4); c.stroke();
  c.beginPath(); c.moveTo(ex2 - 8, browY + ba * 4); c.lineTo(ex2 + 8, browY - ba * 5); c.stroke();
  // mouth
  const mx = cx + 27, my = cy + 24;
  c.strokeStyle = cfg.mouthCol || '#7C3A36'; c.lineWidth = 3.6; c.lineCap = 'round';
  const m = st.mouth || 'neutral';
  if (m === 'smile') { c.beginPath(); c.moveTo(mx - 11, my - 2); c.quadraticCurveTo(mx, my + 9, mx + 11, my - 3); c.stroke(); }
  else if (m === 'bigsmile') {
    c.beginPath(); c.moveTo(mx - 13, my - 3); c.quadraticCurveTo(mx, my + 16, mx + 13, my - 4); c.quadraticCurveTo(mx, my + 5, mx - 13, my - 3); c.closePath();
    c.fillStyle = '#7E3230'; c.fill();
    c.beginPath(); c.moveTo(mx - 9, my + 1); c.quadraticCurveTo(mx, my + 8, mx + 9, my); c.strokeStyle = '#F6EDE2'; c.lineWidth = 3; c.stroke();
  } else if (m === 'o') { ell(c, mx, my + 2, 6.5, 8.5, 0, '#7E3230'); }
  else if (m === 'flat') { c.beginPath(); c.moveTo(mx - 9, my + 2); c.lineTo(mx + 8, my + 2); c.stroke(); }
  else if (m === 'smirk') { c.beginPath(); c.moveTo(mx - 9, my + 1); c.quadraticCurveTo(mx + 1, my + 6, mx + 11, my - 4); c.stroke(); }
  else if (m === 'shy') { c.beginPath(); c.moveTo(mx - 7, my + 2); c.quadraticCurveTo(mx, my + 6, mx + 7, my + 1); c.stroke(); }
  else if (m === 'grim') { c.beginPath(); c.moveTo(mx - 10, my + 3); c.lineTo(mx + 10, my + 2); c.stroke(); }
  else { c.beginPath(); c.moveTo(mx - 8, my + 1); c.quadraticCurveTo(mx, my + 4, mx + 8, my + 1); c.stroke(); }
  // nose line
  c.strokeStyle = 'rgba(160,95,78,0.55)'; c.lineWidth = 2.6;
  c.beginPath(); c.moveTo(cx + 44, cy + 8); c.quadraticCurveTo(cx + 48, cy + 11, cx + 42, cy + 13); c.stroke();
}

/* ----- BOOT (валенок) prop ----- */
function drawValenok(c, x, y, rot, s, opts = {}) {
  // origin: bottom-center of the boot; upright ~178 tall, toe to the right
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  const body = '#8E989F', shade = '#737E86', dark = '#5F6971', hi = '#A8B2B8', sole = '#3C444B';
  // shaft
  c.beginPath();
  c.moveTo(-38, -58);
  c.lineTo(-30, -162);
  c.quadraticCurveTo(-26, -176, -8, -177);
  c.lineTo(14, -177);
  c.quadraticCurveTo(30, -176, 32, -160);
  c.lineTo(34, -70);
  c.closePath();
  const sg = c.createLinearGradient(-40, 0, 40, 0);
  sg.addColorStop(0, hi); sg.addColorStop(0.45, body); sg.addColorStop(1, shade);
  c.fillStyle = sg; c.fill();
  // foot / toe
  c.beginPath();
  c.moveTo(-42, -68);
  c.quadraticCurveTo(-48, -30, -44, -12);
  c.lineTo(50, -8);
  c.quadraticCurveTo(72, -12, 70, -34);
  c.quadraticCurveTo(68, -58, 44, -64);
  c.lineTo(30, -72);
  c.closePath();
  c.fillStyle = body; c.fill();
  // felt shading patches
  c.save();
  c.beginPath(); c.moveTo(-42, -68); c.quadraticCurveTo(-48, -30, -44, -12); c.lineTo(50, -8);
  c.quadraticCurveTo(72, -12, 70, -34); c.quadraticCurveTo(68, -58, 44, -64); c.lineTo(30, -72); c.closePath(); c.clip();
  c.fillStyle = 'rgba(49,58,66,0.28)';
  c.beginPath(); c.moveTo(18, -70); c.quadraticCurveTo(52, -64, 64, -34); c.quadraticCurveTo(50, -30, 30, -42); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.beginPath(); c.moveTo(-30, -66); c.quadraticCurveTo(-38, -40, -36, -20); c.quadraticCurveTo(-26, -36, -20, -62); c.closePath(); c.fill();
  c.restore();
  // sole
  c.fillStyle = sole;
  c.beginPath(); c.moveTo(-46, -14); c.quadraticCurveTo(0, -6, 50, -10); c.quadraticCurveTo(68, -12, 68, -22);
  c.quadraticCurveTo(60, -8, 48, -4); c.lineTo(-44, -6); c.quadraticCurveTo(-48, -8, -46, -14); c.closePath(); c.fill();
  // top cuff
  rr(c, -36, -178, 72, 20, 9); c.fillStyle = dark; c.fill();
  rr(c, -36, -178, 72, 7, 4); c.fillStyle = 'rgba(255,255,255,0.16)'; c.fill();
  // embroidered red band
  c.strokeStyle = '#C9473F'; c.lineWidth = 5; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-33, -146); c.lineTo(-16, -154); c.lineTo(2, -143); c.lineTo(18, -153); c.lineTo(32, -145); c.stroke();
  c.strokeStyle = 'rgba(246,236,218,0.85)'; c.lineWidth = 2.4;
  c.beginPath(); c.moveTo(-33, -137); c.lineTo(-16, -145); c.lineTo(2, -134); c.lineTo(18, -144); c.lineTo(32, -136); c.stroke();
  // little stitched patch on shaft
  rr(c, -24, -112, 30, 28, 5); c.fillStyle = '#9FA9AF'; c.fill();
  c.strokeStyle = '#6B757C'; c.lineWidth = 2; c.setLineDash([4, 4]);
  c.strokeRect(-21, -109, 24, 22); c.setLineDash([]);
  // felt texture dots
  const rnd = mulberry32(77);
  for (let i = 0; i < 26; i++) dot(c, -30 + rnd() * 62, -160 + rnd() * 140, 1 + rnd() * 1.4, `rgba(50,60,70,${0.10 + rnd() * 0.12})`);
  c.restore();
}

/* =====================================================================
 *  GIRL (Lida) — coral coat, cream fur, blue hat, yellow scarf
 * ===================================================================== */
const G_COL = {
  coat: '#D64B3C', coatLight: '#E4604F', coatDark: '#B73A31',
  fur: '#F4E8D3', furShade: '#E3D3B8',
  hat: '#4D8FBF', hatDark: '#3C77A4', hatLight: '#6CA9D2',
  scarf: '#F1B33F', scarfDark: '#D99A2B',
  mitten: '#4D8FBF', mittenDark: '#3C77A4',
  pant: '#2F3944', pantDark: '#242C35',
  boot: '#3B4752', bootDark: '#2E3841', sole: '#20252A',
  skin: '#F2C6A2', skinShade: '#E2AE86', hair: '#3F2E28', hairHi: '#5B4238',
  eyeCol: '#2B2623', browCol: '#4A3730', mouthCol: '#8A3B36'
};

function girlPose(t) {
  // returns pose parameters for the girl at time t
  const p = {
    x: 322, y: 1338, s: 0.98, face: 1,
    lean: 0, bob: 0, crouch: 0,
    legs: { near: [0.05, 0], far: [-0.06, 0] },
    armR: [0.62, 1.35], armL: [0.5, 1.5],
    handR: 'mitten', handL: 'mitten',
    headTilt: 0, headNod: 0, lookX: 0, lookY: 0,
    eye: { open: 1, wide: 1, happy: false },
    browAng: 0, browUp: 0, mouth: 'neutral', blush: 0.35,
    bootWorld: true, bootAt: 'hands', // where the boot is drawn
    scarfFlutter: 0.2, scarfAng: 0.55
  };
  // breathing idle
  const breath = Math.sin(t * 2.1) * 1.6;
  p.bob = breath * 0.5;
  // eye blinks
  const blinkAt = [1.15, 6.05, 9.62, 13.28, 17.55, 20.6, 24.9];
  for (const bt of blinkAt) if (t > bt && t < bt + 0.11) p.eye.open = Math.min(p.eye.open, 0.15);
  // default look forward-right toward gate
  p.lookX = 1; p.lookY = 0;

  if (t < 2.15) {
    // holding boot at chest, admiring it; glance at gate at ~1.4
    p.armR = [0.78, 1.42]; p.armL = [0.66, 1.58];
    p.headTilt = kf(t, [[0, -0.08], [0.9, -0.06], [1.35, 0.05], [2.0, 0.04]]);
    p.lookY = kf(t, [[0, 0.9], [0.9, 0.8], [1.3, -0.2], [1.9, -0.2]]);
    p.mouth = t < 1.2 ? 'smile' : 'neutral';
    p.blush = 0.4;
  } else if (t < T.windup0) {
    // steps into place
    const u = seg(t, 2.15, T.windup0, outCubic);
    p.x = lerp(322, 338, u);
    p.legs = { near: [0.16 * Math.sin(u * Math.PI), 0.14 * Math.sin(u * Math.PI)], far: [-0.16 * Math.sin(u * Math.PI), 0.14 * Math.sin(u * Math.PI)] };
    p.armR = [0.8, 1.45]; p.armL = [0.68, 1.58];
    p.mouth = 'smile'; p.browAng = 0.25;
    p.headTilt = 0.04;
  } else if (t < T.land1) {
    // wind-up #1 (boot raised by right shoulder), whip, release, follow-through
    if (t < T.release1 - 0.07) {
      const u = seg(t, T.windup0, T.windupMax, outCubic);
      const coil = seg(t, T.windupMax, T.release1 - 0.07, smooth);
      p.x = 338 - 10 * u;
      p.lean = lerp(0, -0.10, u) - 0.04 * coil;
      p.armR = [lerp(0.78, 2.62, u) - 0.06 * coil, lerp(1.42, 0.29, u)]; // boot raised at right shoulder
      p.armL = [lerp(0.5, 1.02, u), lerp(1.3, 0.38, u)]; // aiming arm
      p.legs = { near: [0.16, 0], far: [-0.18, 0.05] };
      p.headTilt = lerp(0.04, -0.05, u);
      p.eye = { open: lerp(1, 0.62, u), wide: 1 };
      p.browAng = 0.55 * u; p.mouth = 'grim';
      p.blush = 0.5;
      p.bootAt = 'handR';
      p.windupU = u;
      p.scarfAng = lerp(0.55, 0.9, u);
    } else if (t < T.release1 + 0.02) {
      // whip forward
      const w = range(t, T.release1 - 0.07, T.release1 + 0.01);
      const we = smooth(w);
      p.x = 328;
      p.lean = lerp(-0.14, 0.17, we);
      p.bob = -5 * Math.sin(we * Math.PI);
      p.armR = [lerp(2.56, 1.0, we), lerp(0.29, 0.15, we)];
      p.armL = [lerp(1.02, -0.35, we), lerp(0.38, 0.5, we)];
      p.legs = { near: [0.24, 0.02], far: [-0.26, 0.12] };
      p.eye = { open: 1, wide: 1 };
      p.browAng = 0.5; p.mouth = 'o';
      p.bootAt = t < T.release1 ? 'handR' : 'flying1';
      p.windupU = lerp(1, 0.65, we);
      p.scarfAng = 1.5; p.scarfFlutter = 1;
    } else {
      // follow-through, watching the boot arc
      const u = seg(t, T.release1 + 0.02, T.release1 + 0.24, outCubic);
      p.x = 338; p.lean = lerp(0.17, 0.06, u); p.bob = 0;
      p.armR = [lerp(1.0, 0.58, u), lerp(0.15, 0.5, u)];
      p.armL = [lerp(-0.35, 0.25, u), 0.5];
      p.legs = { near: [lerp(0.24, 0.16, u), 0], far: [lerp(-0.26, -0.15, u), 0.04] };
      p.headTilt = -0.12 * u;
      p.lookX = 1; p.lookY = -1;
      p.mouth = 'o'; p.browUp = 0.8;
      p.bootAt = 'flying1';
      p.scarfAng = lerp(1.5, 0.75, u); p.scarfFlutter = 1;
    }
  } else if (t < T.gate0) {
    // impact shock + worried wait
    const shock = seg(t, T.land1, T.land1 + 0.12, outBack);
    p.lean = 0.07 * (1 - seg(t, T.land1, T.land1 + 0.2));
    p.bob = -5 * Math.sin(seg(t, T.land1, T.land1 + 0.16) * Math.PI);
    const flinch = seg(t, T.oi, T.oi + 0.10, outBack) * (1 - seg(t, T.oi + 0.25, T.oi + 0.6));
    p.bob -= 7 * Math.sin(clamp(flinch) * Math.PI);
    // hands to cheeks, then clasp
    const uh = seg(t, T.land1, T.land1 + 0.22, outCubic);
    p.armR = [lerp(0.6, 1.95, uh), lerp(0.8, 2.15, uh)];
    p.armL = [lerp(0.25, 1.9, uh), lerp(0.5, 2.2, uh)];
    p.eye = { open: 1, wide: 1.28 + 0.1 * shock };
    p.browUp = 1.1; p.mouth = 'o'; p.blush = 0.3;
    p.headTilt = kf(t, [[T.land1, -0.1], [T.land1 + 0.3, 0.02], [5.15, 0.02], [5.25, -0.05], [5.8, 0.06]]);
    p.lookX = 1; p.lookY = kf(t, [[T.land1, -1], [T.land1 + 0.4, 0.1], [5.8, 0.0]]);
    const clasp = seg(t, T.land1 + 0.45, T.land1 + 0.8);
    p.armR = [lerp(p.armR[0], 0.85, clasp), lerp(p.armR[1], 1.5, clasp)];
    p.armL = [lerp(p.armL[0], 0.72, clasp), lerp(p.armL[1], 1.62, clasp)];
    p.bootAt = 'none';
    p.scarfAng = lerp(0.75, 0.5, seg(t, T.land1, T.land1 + 0.5)); p.scarfFlutter = 0.4;
  } else if (t < T.arrive + 0.02) {
    // gate creaks, stranger steps in; she shrinks shyly
    const shy = seg(t, T.gate0 + 0.4, T.arrive, smooth);
    p.x = 338 - 12 * shy; p.lean = -0.035 * shy;
    p.armR = [lerp(0.85, 0.35, shy), lerp(1.5, 1.05, shy)];
    p.armL = [lerp(0.72, 0.3, shy), lerp(1.62, 1.1, shy)];
    p.eye = { open: 1, wide: lerp(1.1, 1.22, shy) };
    p.browUp = lerp(1.0, 0.7, shy); p.mouth = 'o'; p.blush = 0.75;
    p.headTilt = lerp(0.06, -0.03, shy);
    p.lookX = 1; p.lookY = 0.05;
    p.bootAt = 'none';
    p.scarfAng = 0.45; p.scarfFlutter = 0.25;
  } else if (t < T.turnExit0 + 0.3) {
    // "Ваш?" exchange; she takes boot
    const reach = seg(t, T.take0, T.take0 + 0.28, outCubic);
    const hold = seg(t, T.take1, T.take1 + 0.25, smooth);
    const nod = Math.sin(seg(t, 8.78, 9.28) * Math.PI * 2);
    p.headNod = 5 * nod;
    p.bob = -3 * Math.sin(seg(t, 8.82, 9.15) * Math.PI);
    p.x = lerp(326, 340, reach);
    p.armR = [lerp(0.35, 1.15, reach), lerp(1.05, 0.42, reach)];
    p.armL = [lerp(0.3, 0.55, reach), lerp(1.1, 1.2, reach)];
    if (reach > 0.55) { p.armR = [lerp(p.armR[0], 0.78, hold), lerp(p.armR[1], 1.45, hold)]; p.armL = [lerp(p.armL[0], 0.66, hold), lerp(p.armL[1], 1.58, hold)]; }
    p.eye = { open: 1, wide: lerp(1.18, 1.0, hold) };
    p.browUp = lerp(0.6, 0.35, hold); p.mouth = t > 8.72 ? 'shy' : 'o'; p.blush = 0.85;
    p.headTilt = kf(t, [[T.arrive, -0.02], [8.75, -0.04], [9.0, 0.02], [9.5, -0.03]]);
    p.lookX = 1; p.lookY = kf(t, [[T.arrive, 0.05], [8.7, -0.1], [9.4, 0.15]]);
    p.bootAt = (t >= T.take1 - 0.04) ? 'hands' : 'none';
    p.scarfAng = 0.4; p.scarfFlutter = 0.2;
  } else if (t < T.windup2a) {
    // he turns & walks away; she is left holding boot, disappointed, then gets an idea
    const sad = seg(t, 9.95, 10.25, smooth);
    const idea = seg(t, T.idea, T.idea + 0.3, outBack);
    p.x = 340; p.armR = [0.78, 1.45]; p.armL = [0.66, 1.58];
    p.headTilt = kf(t, [[9.98, -0.03], [10.2, 0.12], [10.75, 0.12], [11.0, -0.03]]);
    p.lookX = 1;
    p.lookY = kf(t, [[9.98, -0.05], [10.15, 0.9], [10.6, 0.9], [10.82, -0.2], [11.05, 0.05]]);
    p.eye = { open: kf(t, [[9.98, 1], [10.15, 0.78], [10.7, 0.72], [10.9, 0.8], [11.08, 0.58]]), wide: 1 };
    p.browUp = kf(t, [[9.98, 0.35], [10.2, 0.75], [10.8, 0.35], [11.05, -0.1]]);
    p.browAng = kf(t, [[10.85, 0], [11.1, 0.6]]);
    p.mouth = t < 10.75 ? 'flat' : (t < 11.05 ? 'shy' : 'smirk');
    p.blush = kf(t, [[9.9, 0.85], [10.5, 0.55], [11.1, 0.62]]);
    p.bootAt = 'hands';
    p.scarfAng = 0.42; p.scarfFlutter = 0.2;
  } else if (t < T.turnBack1 + 0.1) {
    // wind-up #2 (same arm mechanics), release, follow-through & tense wait
    if (t < T.release2 - 0.07) {
      const u = seg(t, T.windup2a, 12.0, outCubic);
      const coil = seg(t, 12.0, T.release2 - 0.07, smooth);
      p.x = 340 - 12 * u;
      p.lean = -0.10 * u - 0.04 * coil;
      p.armR = [lerp(0.78, 2.62, u) - 0.06 * coil, lerp(1.42, 0.29, u)];
      p.armL = [lerp(0.66, 1.02, u), lerp(1.58, 0.38, u)];
      p.legs = { near: [0.16, 0], far: [-0.18, 0.06] };
      p.headTilt = lerp(0.02, -0.05, u);
      p.eye = { open: lerp(0.9, 0.6, u), wide: 1 };
      p.browAng = 0.62; p.mouth = 'smirk'; p.blush = 0.65;
      p.bootAt = 'handR';
      p.windupU = u;
      p.scarfAng = lerp(0.45, 0.95, u); p.scarfFlutter = 0.9;
    } else if (t < T.release2 + 0.02) {
      const w = range(t, T.release2 - 0.07, T.release2 + 0.01);
      const we = smooth(w);
      p.x = 328;
      p.lean = lerp(-0.14, 0.17, we); p.bob = -5 * Math.sin(we * Math.PI);
      p.armR = [lerp(2.56, 1.0, we), lerp(0.29, 0.15, we)];
      p.armL = [lerp(1.02, -0.4, we), lerp(0.38, 0.5, we)];
      p.legs = { near: [0.26, 0.02], far: [-0.28, 0.12] };
      p.eye = { open: 1, wide: 1.05 }; p.browAng = 0.55; p.mouth = 'o'; p.blush = 0.7;
      p.bootAt = t < T.release2 ? 'handR' : 'flying2';
      p.windupU = lerp(1, 0.65, we);
      p.scarfAng = 1.5; p.scarfFlutter = 1;
    } else {
      const u = seg(t, T.release2 + 0.02, T.release2 + 0.24, outCubic);
      p.x = 340; p.lean = lerp(0.17, 0.05, u); p.bob = 0;
      p.armR = [lerp(1.0, 0.58, u), lerp(0.15, 0.5, u)]; p.armL = [lerp(-0.4, 0.3, u), 0.5];
      p.legs = { near: [lerp(0.26, 0.14, u), 0], far: [lerp(-0.28, -0.14, u), 0.04] };
      p.headTilt = -0.07 * u; p.lookX = 1; p.lookY = -0.7;
      p.eye = { open: 1, wide: 1.12 }; p.browUp = 0.5; p.mouth = 'o'; p.blush = 0.7;
      p.bootAt = 'flying2';
      p.scarfAng = lerp(1.5, 0.6, u); p.scarfFlutter = 0.9;
      // after hit: clasp hands, hopeful
      const hope = seg(t, T.hit2 + 0.18, T.hit2 + 0.5);
      p.armR = [lerp(p.armR[0], 0.86, hope), lerp(p.armR[1], 1.5, hope)];
      p.armL = [lerp(p.armL[0], 0.72, hope), lerp(p.armL[1], 1.62, hope)];
      if (hope > 0.5) { p.bootAt = 'none'; p.eye = { open: 1, wide: 1.18 }; p.browUp = 0.85; p.lookY = -0.15; p.mouth = 'o'; }
    }
  } else if (t < T.l04 - 0.06) {
    // "Вы это нарочно?" — sheepish → resolute
    p.x = 340;
    const sheep = seg(t, T.turnBack1, T.turnBack1 + 0.35);
    const resolute = seg(t, 14.25, 14.8);
    p.armR = [lerp(0.86, 0.72, resolute), lerp(1.5, 1.25, resolute)];
    p.armL = [lerp(0.72, 0.62, resolute), lerp(1.62, 1.35, resolute)];
    p.headTilt = lerp(-0.05, 0.05, sheep) - 0.05 * resolute;
    p.lookX = 1; p.lookY = -0.05;
    p.eye = { open: 1, wide: lerp(1.15, 1.0, resolute), happy: false };
    p.browUp = lerp(0.8, 0.25, resolute); p.browAng = 0.3 * resolute;
    p.mouth = t < 14.35 ? 'shy' : 'smile'; p.blush = 0.8;
    p.bootAt = 'none'; p.scarfAng = 0.42; p.scarfFlutter = 0.2;
    const sh = Math.sin(seg(t, 13.75, 14.15) * Math.PI);
    p.headTilt += 0.06 * sh;
  } else if (t < T.l05 - 0.05) {
    // "Суженый!" — beams, points at him, little bounce
    p.x = 340;
    const pt = seg(t, T.l04 - 0.06, T.l04 + 0.12, outBack);
    const bounce = Math.abs(Math.sin(seg(t, T.l04 + 0.05, T.l04 + 0.42) * Math.PI * 2));
    p.bob = -6 * bounce;
    p.armR = [lerp(0.72, 1.52, pt), lerp(1.25, 0.02, pt)];
    p.armL = [lerp(0.62, 0.95, pt), lerp(1.35, 1.9, pt)];
    p.headTilt = 0.07; p.lookX = 1; p.lookY = 0;
    p.eye = { open: 1, wide: 1.05, happy: true };
    p.browUp = 0.75; p.mouth = 'bigsmile'; p.blush = 0.95;
    p.bootAt = 'none'; p.scarfAng = 0.5 + 0.15 * bounce; p.scarfFlutter = 0.5;
    p.legs = { near: [0.05 + 0.08 * bounce, 0.1 * bounce], far: [-0.06 - 0.08 * bounce, 0.1 * bounce] };
  } else if (t < T.sign0) {
    // "Я?" — eager nods
    const nod = Math.sin(seg(t, 16.08, 16.52) * Math.PI * 3);
    const tr = seg(t, 16.0, 16.2, smooth);
    p.x = 340; p.headNod = 7 * nod;
    p.armR = [lerp(1.52, 0.84, tr), lerp(0.02, 1.48, tr)];
    p.armL = [lerp(0.95, 0.72, tr), lerp(1.9, 1.6, tr)];
    p.headTilt = 0.05; p.lookX = 1; p.lookY = 0;
    p.eye = { open: 1, wide: 1.1, happy: true };
    p.mouth = 'bigsmile'; p.blush = 1;
    p.bootAt = 'none'; p.scarfAng = 0.48; p.scarfFlutter = 0.4;
  } else if (t < T.coupleWalk0) {
    // sign reveal, he reads, offers arm; she takes it
    const hop = Math.sin(seg(t, T.sign0 + 0.1, T.sign0 + 0.5) * Math.PI);
    p.bob = -5 * hop;
    const shy = seg(t, 17.1, 17.6, smooth);
    const step = seg(t, 18.05, T.engage, smooth);
    const link = seg(t, 18.38, T.engage + 0.12, smooth);
    p.x = lerp(340, 372, step);
    const pt = seg(t, T.sign0 - 0.15, T.sign0 + 0.15, smooth); // lowers pointing arm after «Я?»
    p.armR = [lerp(lerp(1.25, 0.95, pt), 1.02, link), lerp(lerp(0.35, 1.5, pt), 0.95, link)];
    p.armL = [lerp(lerp(0.95, 0.8, pt), 0.5, link), lerp(lerp(1.9, 1.65, pt), 1.25, link)];
    p.headTilt = lerp(0.05, 0.12, shy) * (1 - seg(t, 17.75, 18.1)) + 0.05 * seg(t, 18.8, 19.1);
    p.lookX = 1; p.lookY = kf(t, [[T.sign0, 0], [17.15, 0.6], [17.6, 0], [T.engage, 0]]);
    p.eye = { open: 1, wide: 1.05, happy: (t >= 16.5 && t < 17.15) || t > 18.72 };
    p.mouth = t < 17.2 ? 'bigsmile' : (t < 18.2 ? 'shy' : 'bigsmile');
    p.blush = 1; p.browUp = 0.5;
    p.bootAt = 'none'; p.scarfAng = 0.45; p.scarfFlutter = 0.3;
    // little step to his side
    const st = Math.sin(step * Math.PI) * 0.16;
    p.legs = { near: [0.05 + st, 0.1 * Math.abs(st)], far: [-0.06 - st, 0.1 * Math.abs(st)] };
  } else {
    // arm-in-arm & walking off right
    p.scarfAngleT = t;
    const walkU = range(t, T.coupleWalk0, T.coupleExit);
    const ph = (t - T.coupleWalk0) * Math.PI * 2 * 1.85; // cycles/sec
    // couple x path: 530 → 1400 (fully off-screen by coupleExit)
    const sx = lerp(530, 1400, clamp(walkU, 0, 1));
    p.x = sx - 158;
    p.face = 1;
    p.bob = -Math.abs(Math.sin(ph)) * 6;
    p.lean = 0.035;
    const ramp = seg(t, T.coupleWalk0, T.coupleWalk0 + 0.22, smooth);
    const A = 0.34 * ramp, B = 0.45 * ramp;
    const s1 = Math.sin(ph), s2 = Math.sin(ph + Math.PI);
    p.legs = { near: [A * s1, B * Math.max(0, Math.cos(ph))], far: [A * s2, B * Math.max(0, -Math.cos(ph))] };
    // her near arm (R) reaches toward him, linked at his elbow
    p.armR = [1.0 + 0.04 * s1, 0.98];
    p.armL = [0.45 + 0.1 * s2, 1.22];
    p.headTilt = 0.06 + 0.03 * Math.sin(ph * 0.5);
    p.lookX = 1; p.lookY = 0;
    p.eye = { open: 1, wide: 1.0, happy: (t % 1.5) > 0.28 };
    p.mouth = 'bigsmile'; p.blush = 1;
    p.bootAt = 'none';
    p.scarfAng = 0.9 + 0.18 * Math.sin(ph);
    p.scarfFlutter = 0.7;
  }
  return p;
}

function girlHandPos(p, which) {
  // local hand position → world
  const arm = which === 'R' ? p.armR : p.armL;
  const sx = which === 'R' ? 48 : -48, sy = -330;
  const pt = armPts(sx, sy, arm[0], arm[1]);
  // local → world with lean/bob (pivot around hips)
  const lx = pt.hx, ly = pt.hy;
  // apply lean rotation around (0,-160)
  const c = Math.cos(p.lean), s = Math.sin(p.lean);
  const rx = lx * c - (ly + 160) * s, ry = lx * s + (ly + 160) * c - 160;
  return [p.x + rx * p.s * p.face, p.y + (ry + p.bob) * p.s];
}

function drawGirlBody(c, p) {
  // shadow first in world space
  drawShadow(c, p.x, p.y + 4, 110 * p.s, 20 * p.s, 0.22);
  c.save();
  c.translate(p.x, p.y + p.bob);
  c.scale(p.s * p.face, p.s);
  // lean rotation around hip centre
  if (p.lean) { c.translate(0, -160); c.rotate(p.lean); c.translate(0, 160); }

  // --- scarf tail behind body ---
  const fl = p.scarfFlutter;
  function scarfTail() {
    const a0 = Math.PI * 0.92 + p.scarfAng * 0.25;
    let x = -34, y = -338;
    c.strokeStyle = G_COL.scarf; c.lineCap = 'round';
    const pts = [[x, y]];
    for (let i = 0; i < 3; i++) {
      const ang = 0.55 + p.scarfAng * 0.6 + i * 0.18 + Math.sin(p.scarfAngleT * 5 - i * 1.1) * 0.16 * fl;
      const len = 44;
      x += -Math.cos(ang) * len - 16;
      y += Math.sin(ang) * len;
      pts.push([x, y]);
    }
    c.lineWidth = 26; c.strokeStyle = G_COL.scarf;
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.stroke();
    c.lineWidth = 6; c.strokeStyle = G_COL.scarfDark;
    for (let i = 1; i < pts.length; i++) { c.beginPath(); c.moveTo(pts[i - 1][0], pts[i - 1][1] + 7); c.lineTo(pts[i][0], pts[i][1] + 7); c.stroke(); }
    // tassels
    const last = pts[pts.length - 1];
    c.strokeStyle = G_COL.scarf; c.lineWidth = 5;
    for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(last[0], last[1] + i * 7); c.lineTo(last[0] - 14, last[1] + i * 7 + 4); c.stroke(); }
  }
  scarfTail();

  // --- legs ---
  drawLegs(c, p.legs, {
    hipY: -150, hipX: 0, l1: 64, l2: 58,
    pant: G_COL.pant, pantDark: G_COL.pantDark,
    bootCol: G_COL.boot, bootDark: G_COL.bootDark, sole: G_COL.sole
  });

  // --- coat ---
  c.beginPath();
  c.moveTo(-56, -364);
  c.quadraticCurveTo(-92, -336, -88, -262);
  c.quadraticCurveTo(-104, -182, -132, -112);
  c.quadraticCurveTo(-70, -92, 0, -96);
  c.quadraticCurveTo(70, -92, 134, -116);
  c.quadraticCurveTo(106, -186, 88, -262);
  c.quadraticCurveTo(92, -336, 56, -364);
  c.quadraticCurveTo(0, -384, -56, -364);
  c.closePath();
  const cg = c.createLinearGradient(-120, -340, 120, -120);
  cg.addColorStop(0, G_COL.coatLight); cg.addColorStop(0.45, G_COL.coat); cg.addColorStop(1, G_COL.coatDark);
  c.fillStyle = cg; c.fill();
  // soft fold shadows
  c.strokeStyle = 'rgba(120,28,24,0.30)'; c.lineWidth = 7; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-18, -250); c.quadraticCurveTo(-30, -190, -48, -136); c.stroke();
  c.beginPath(); c.moveTo(46, -240); c.quadraticCurveTo(58, -190, 74, -140); c.stroke();
  // highlight edge
  c.strokeStyle = 'rgba(255,190,160,0.35)'; c.lineWidth = 6;
  c.beginPath(); c.moveTo(-74, -290); c.quadraticCurveTo(-88, -210, -112, -140); c.stroke();
  // fur hem (fluffy band)
  for (let i = -5; i <= 5; i++) {
    const x = i * 25, y = -104 - Math.cos(i / 5 * Math.PI / 2) * 6 + (i % 2 ? -2 : 2);
    dot(c, x, y, 20, G_COL.fur);
    dot(c, x - 3, y - 4, 13, '#FBF3E5');
  }
  rr(c, -130, -124, 260, 26, 13); c.fillStyle = G_COL.fur; c.fill();
  c.fillStyle = 'rgba(180,160,130,0.35)'; rr(c, -128, -104, 256, 8, 4); c.fill();
  // centre placket + toggles
  c.strokeStyle = G_COL.fur; c.lineWidth = 12;
  c.beginPath(); c.moveTo(6, -346); c.quadraticCurveTo(10, -230, 8, -112); c.stroke();
  c.strokeStyle = 'rgba(170,140,110,0.45)'; c.lineWidth = 2.4;
  c.beginPath(); c.moveTo(11, -342); c.quadraticCurveTo(15, -230, 13, -112); c.stroke();
  for (let i = 0; i < 4; i++) {
    const y = -306 + i * 52;
    dot(c, 0, y, 10, '#8A5B3A'); dot(c, -2, y - 2, 4, 'rgba(255,220,180,0.5)');
    c.strokeStyle = G_COL.fur; c.lineWidth = 7; c.beginPath(); c.moveTo(-12, y + 2); c.quadraticCurveTo(-24, y, -22, y - 8); c.stroke();
  }
  // fur collar / hood
  for (let i = -3; i <= 3; i++) {
    const x = i * 24, y = -358 - Math.cos(i / 3 * Math.PI / 2) * 12 + (i % 2 ? 3 : 0);
    dot(c, x, y, 24, G_COL.fur); dot(c, x - 4, y - 5, 15, '#FCF5E8');
  }
  c.fillStyle = 'rgba(190,170,140,0.35)'; rr(c, -54, -350, 108, 12, 6); c.fill();

  // --- arms & hands (front) ---
  // far/back arm = left (x=-48); near/front arm = right (x=48)
  drawArm(c, -48, -330, p.armL[0], p.armL[1], G_COL.coatDark, { cuff: G_COL.fur, hand: G_COL.mittenDark, handR: 17, wUp: 36, wFore: 32 });
  drawArm(c, 48, -330, p.armR[0], p.armR[1], G_COL.coat, { cuff: G_COL.fur, hand: G_COL.mitten, handR: 18, wUp: 38, wFore: 34 });

  // --- head ---
  c.save();
  c.translate(0, -372);
  c.rotate(p.headTilt);
  c.translate(0, p.headNod * 0.4);
  // back of hair
  ell(c, 0, -26, 47, 48, 0.05, G_COL.hair);
  // small ponytail tuft peeking behind her shoulder
  ell(c, -44, 8, 15, 24, -0.55, G_COL.hair);
  ell(c, -52, 26, 12, 20, -0.35, G_COL.hairHi);
  // face
  drawFace(c, 2, -12, {
    eye: p.eye, browAng: p.browAng, browUp: p.browUp, mouth: p.mouth, blush: p.blush,
    lookX: p.lookX, lookY: p.lookY
  }, G_COL);
  // bangs / hair over forehead
  c.fillStyle = G_COL.hair;
  c.beginPath(); c.moveTo(-38, -34); c.quadraticCurveTo(-30, -62, 12, -58);
  c.quadraticCurveTo(44, -56, 47, -22); c.quadraticCurveTo(30, -40, 8, -38);
  c.quadraticCurveTo(-14, -36, -24, -24); c.quadraticCurveTo(-32, -28, -38, -34); c.closePath(); c.fill();
  // hat: blue knitted beanie with cuff + pom-pom
  c.beginPath();
  c.moveTo(-48, -44);
  c.quadraticCurveTo(-52, -88, -8, -104);
  c.quadraticCurveTo(38, -106, 50, -52);
  c.quadraticCurveTo(10, -70, -48, -44);
  c.closePath();
  const hg = c.createLinearGradient(-45, -100, 45, -45);
  hg.addColorStop(0, G_COL.hatLight); hg.addColorStop(0.5, G_COL.hat); hg.addColorStop(1, G_COL.hatDark);
  c.fillStyle = hg; c.fill();
  // knit lines
  c.strokeStyle = 'rgba(30,70,100,0.35)'; c.lineWidth = 2.5;
  for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 16, -90 - Math.abs(i) * 2); c.lineTo(i * 16 + 2, -58); c.stroke(); }
  // folded cuff
  rr(c, -52, -58, 102, 26, 13); c.fillStyle = G_COL.hat; c.fill();
  rr(c, -52, -58, 102, 10, 6); c.fillStyle = G_COL.hatLight; c.fill();
  c.strokeStyle = 'rgba(25,65,95,0.4)'; c.lineWidth = 3;
  for (let i = 0; i < 9; i++) { const x = -42 + i * 11; c.beginPath(); c.moveTo(x, -50); c.lineTo(x + 1.5, -37); c.stroke(); }
  // pom-pom
  dot(c, 2, -108, 20, '#F6F1E7');
  dot(c, -4, -110, 14, '#FDFBF6'); dot(c, 9, -104, 9, '#E4DDD0');
  for (let i = 0; i < 6; i++) dot(c, 2 + Math.cos(i) * 16, -108 + Math.sin(i * 2) * 14, 6, '#F6F1E7');
  c.restore();

  // --- scarf wrap around neck ---
  c.save();
  rr(c, -44, -358, 92, 32, 16); c.fillStyle = G_COL.scarf; c.fill();
  c.strokeStyle = 'rgba(170,110,30,0.45)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-34, -346); c.quadraticCurveTo(0, -336, 40, -348); c.stroke();
  c.beginPath(); c.moveTo(-30, -334); c.quadraticCurveTo(4, -326, 42, -336); c.stroke();
  dot(c, 26, -342, 12, G_COL.scarfDark);
  c.restore();
  c.restore();
}

/* =====================================================================
 *  FRIEND (Zina) — emerald coat, lilac hat, glasses, book
 * ===================================================================== */
const F_COL = {
  coat: '#2E7B5C', coatLight: '#3A9270', coatDark: '#23624A',
  fur: '#EFE5D2', furShade: '#DDD0B8',
  hat: '#8770B4', hatDark: '#6F5A99', hatLight: '#A590CC',
  scarf: '#D9A441', scarfDark: '#BD8B30',
  mitten: '#8770B4', mittenDark: '#6F5A99',
  pant: '#33333F', pantDark: '#262631',
  boot: '#4A3B3A', bootDark: '#3A2E2E', sole: '#241E1E',
  skin: '#F4CDAE', skinShade: '#E4B491', hair: '#5B3D2E', hairHi: '#775340',
  eyeCol: '#2B2623', browCol: '#5B3D2E', mouthCol: '#8A3B36'
};

function friendPose(t) {
  const p = {
    x: 122, y: 1330, s: 0.86, face: 1,
    lean: 0, bob: Math.sin(t * 2.3 + 0.7) * 1.4, crouch: 0,
    legs: { near: [0.06, 0], far: [-0.06, 0] },
    armR: [0.78, 1.45], armL: [0.7, 1.55],
    headTilt: 0, headNod: 0, lookX: 1, lookY: 0,
    eye: { open: 1, wide: 1, happy: false },
    browAng: 0, browUp: 0.15, mouth: 'smile', blush: 0.6,
    prop: 'book', // 'book' | 'none' | 'sign'
    propLift: 0, // 0 chest .. 1 high
    scarfFlutter: 0.2, scarfAng: 0.4, scarfAngleT: t,
    duck: 0, wave: 0
  };
  const blinkAt = [0.8, 4.2, 7.7, 11.5, 15.2, 19.8, 24.3];
  for (const bt of blinkAt) if (t > bt && t < bt + 0.11) p.eye.open = Math.min(p.eye.open, 0.15);

  if (t < T.windup0) {
    // bouncing with anticipation, peeking at girl and book
    const bounce = Math.abs(Math.sin(t * 2.3)) * 2.5;
    p.bob = bounce;
    p.headTilt = kf(t, [[0, 0.05], [1.0, -0.04], [1.7, 0.06], [2.2, 0.04]]);
    p.lookY = 0.25;
    p.mouth = 'smile';
  } else if (t < T.land1) {
    // watching windup & flight with excitement/fear
    const peek = seg(t, T.windup0 + 0.2, 2.95);
    p.lean = -0.03 + 0.05 * peek;
    p.headTilt = lerp(0.02, -0.12, seg(t, T.release1, 3.9));
    p.lookY = kf(t, [[T.windup0, 0.15], [T.release1, -0.4], [3.9, -1], [T.land1, -0.6]]);
    p.eye = { open: 1, wide: 1.1, happy: false };
    p.browUp = 0.5; p.mouth = t < T.release1 ? 'smile' : 'o';
    p.armR = [0.8, 1.45]; p.armL = [0.7, 1.55];
    if (peek > 0.3) { p.armL = [1.4, 2.0]; } // hand up shielding eyes
  } else if (t < T.gate0) {
    // impact shock: ducks behind girl, peeks out
    const duck = seg(t, T.land1, T.land1 + 0.16, outCubic);
    const flinch = seg(t, T.oi, T.oi + 0.1, outBack) * (1 - seg(t, T.oi + 0.25, T.oi + 0.55));
    p.duck = duck;
    p.bob = -10 * duck - 6 * Math.sin(clamp(flinch) * Math.PI);
    p.x = lerp(122, 150, duck);
    p.s = 0.86 - 0.07 * duck;
    p.lean = lerp(0.03, -0.22, duck);
    p.headTilt = lerp(-0.1, 0.08, duck);
    p.armR = [lerp(0.78, 1.55, duck), lerp(1.45, 1.8, duck)]; // holding book up like shield
    p.armL = [lerp(0.7, 1.45, duck), lerp(1.55, 1.9, duck)];
    p.eye = { open: 1, wide: 1.3 }; p.browUp = 1.0; p.mouth = 'o';
    p.lookY = kf(t, [[T.land1, -1], [T.land1 + 0.3, -0.2], [5.7, 0.02]]);
    p.legs = { near: [0.14 * duck, 0.22 * duck], far: [-0.14 * duck, 0.22 * duck] };
    p.prop = 'book'; p.propLift = 0.2;
  } else if (t < T.arrive + 0.02) {
    // peeks out as stranger enters
    const out = seg(t, T.gate0 + 0.3, T.gate0 + 1.0, smooth);
    p.duck = 1 - out;
    p.x = lerp(150, 128, out);
    p.s = lerp(0.79, 0.86, out);
    p.lean = lerp(-0.22, 0.02, out) + 0.05 * out;
    p.bob = -10 * (1 - out);
    p.headTilt = lerp(0.08, 0.06, out);
    p.armR = [0.82, 1.45]; p.armL = [0.72, 1.58];
    p.eye = { open: 1, wide: lerp(1.2, 1.05, out) };
    p.browUp = 0.65; p.mouth = out > 0.5 ? 'smile' : 'o'; p.blush = 0.7;
    p.lookY = kf(t, [[T.gate0, 0.02], [T.gate0 + 0.5, 0.02], [7.6, -0.05]]);
    p.legs = { near: [0.06, 0], far: [-0.06, 0] };
    p.prop = 'book'; p.propLift = 0.1;
  } else if (t < T.turnExit0 + 0.4) {
    // watching the exchange, amused
    const nudge = Math.sin(seg(t, 8.1, 8.38) * Math.PI);
    p.x = 128 - 5 * nudge; p.lean = 0.03 + 0.04 * nudge;
    p.headTilt = 0.05 + 0.04 * nudge;
    p.armR = [0.82, 1.45]; p.armL = [0.72, 1.58];
    p.eye = { open: 1, wide: 1.02, happy: t > 8.6 && t < 9.1 };
    p.browUp = 0.25; p.mouth = 'smile'; p.blush = 0.6;
    p.lookY = 0.02;
    p.prop = 'book'; p.propLift = 0.1;
  } else if (t < T.windup2a) {
    // watches her idea; big grin; nods
    const excite = seg(t, T.idea, T.idea + 0.25, outBack);
    p.bob = Math.abs(Math.sin(seg(t, T.idea, T.idea + 0.6) * Math.PI * 2)) * 4;
    p.headTilt = 0.07;
    p.armR = [0.82, 1.45]; p.armL = [0.72, 1.58];
    p.eye = { open: 1, wide: 1.05, happy: t > 11.05 };
    p.browUp = 0.4; p.mouth = excite > 0.2 ? 'bigsmile' : 'smile';
    p.lookY = 0.05;
    const nod = Math.sin(seg(t, 11.05, 11.35) * Math.PI * 2);
    p.headNod = 5 * nod;
    p.prop = 'book'; p.propLift = 0.1;
  } else if (t < T.hit2 + 0.2) {
    // holding breath, covering mouth with book
    const u = seg(t, T.windup2a, 11.8);
    p.x = 128 - 10 * u; p.lean = -0.05 * u;
    p.headTilt = lerp(0.05, -0.08, u);
    p.armR = [lerp(0.82, 1.55, u), lerp(1.45, 2.25, u)]; // book up to mouth
    p.armL = [lerp(0.72, 1.4, u), lerp(1.58, 2.0, u)];
    p.eye = { open: lerp(1, 0.85, u), wide: 1.2 }; p.browUp = 0.9;
    p.mouth = 'o'; p.blush = 0.75;
    p.lookY = -0.15;
    p.prop = 'book'; p.propLift = 0.62;
  } else if (t < T.l04 - 0.45) {
    // stunned, then giggles; glances at girl
    const u = seg(t, T.hit2 + 0.2, T.hit2 + 0.6, outBack);
    const giggle = Math.sin(seg(t, 13.0, 13.5) * Math.PI * 4);
    p.x = 118 - 6 * u + 1.5 * giggle * (t > 13 && t < 13.7 ? 1 : 0);
    p.bob = -7 * Math.sin(seg(t, T.hit2 + 0.2, T.hit2 + 0.5) * Math.PI);
    p.lean = -0.04 * u + 0.02 * giggle * (t > 13 && t < 13.7 ? 1 : 0);
    p.headTilt = lerp(-0.08, 0.06, u);
    p.armR = [1.25, 1.85]; p.armL = [1.0, 1.75];
    p.eye = { open: 1, wide: 1.05, happy: (t > 12.95 && t < 13.65) };
    p.browUp = 0.5; p.mouth = t > 13.6 ? 'smile' : 'bigsmile'; p.blush = 0.85;
    p.lookY = kf(t, [[T.hit2 + 0.2, -0.1], [12.95, 0.05], [13.9, 0.02], [14.4, 0.02]]);
    p.prop = 'book'; p.propLift = 0.3;
  } else if (t < 18.35) {
    // anticipation; then pops the "СУЖЕНЫЙ" sign up at sign0..sign1
    const pop = seg(t, T.sign0, T.sign1, outBack);
    const up = clamp(pop, 0, 1);
    const calm = seg(t, T.l04 - 0.45, T.l04 - 0.2, smooth);
    const eager = Math.sin(seg(t, T.l04 - 0.05, T.l04 + 0.35) * Math.PI);
    p.x = lerp(112, 114, calm) - 4 * up;
    p.bob = -5 * eager - 6 * Math.sin(seg(t, T.sign0, T.sign1) * Math.PI);
    p.lean = 0.02 - 0.04 * up;
    p.headTilt = 0.04;
    // arms hold book, then thrust the sign up high
    const baseR = [lerp(1.25, 0.82, calm), lerp(1.85, 1.45, calm)];
    const baseL = [lerp(1.0, 0.72, calm), lerp(1.75, 1.58, calm)];
    p.armR = [lerp(baseR[0], 2.45, up), lerp(baseR[1], 0.35, up)];
    p.armL = [lerp(baseL[0], 2.35, up), lerp(baseL[1], 0.35, up)];
    if (pop <= 0.02) { p.prop = 'book'; p.propLift = 0.3; } else { p.prop = 'sign'; p.propLift = pop; }
    p.eye = { open: 1, wide: 1.05, happy: t > 14.95 };
    p.browUp = 0.6; p.mouth = 'bigsmile'; p.blush = 0.85;
    p.lookX = 1; p.lookY = -0.1;
  } else if (t < T.l06 - 0.05) {
    // lowers sign, hugs book, watches couple walk off, waves
    const lower = seg(t, 18.35, 18.85, smooth);
    const wave = seg(t, 19.2, 19.5) * (1 - seg(t, 21.15, 21.4));
    p.x = 110;
    p.bob = Math.abs(Math.sin(t * 2.5)) * 2.0;
    p.headTilt = 0.05;
    if (lower < 0.5) { p.prop = 'sign'; p.propLift = 1 - lower * 1.6; }
    else { p.prop = 'bookL'; p.propLift = 0.25; }
    p.armR = [lerp(2.4, 0.82, lower), lerp(0.35, 1.45, lower)];
    p.armL = [lerp(2.35, 0.72, lower), lerp(0.35, 1.58, lower)];
    if (wave > 0.01) {
      // right arm waves
      const wv = Math.sin((t - 19.2) * Math.PI * 2 * 2.2) * 0.35;
      p.armR = [lerp(p.armR[0], 2.35 + wv, wave), lerp(p.armR[1], 0.35, wave)];
    }
    p.eye = { open: 1, wide: 1.0, happy: true };
    p.browUp = 0.35; p.mouth = 'bigsmile'; p.blush = 0.8;
    p.lookY = 0.0;
  } else {
    // "Я же говорила!" — proud shrug, palms out, then thumbs up at end card
    const shrug = Math.sin(seg(t, T.l06, T.l06 + 0.7) * Math.PI);
    const proud = seg(t, T.l06 + 0.1, T.l06 + 0.5);
    p.x = 110; p.bob = 0;
    p.headTilt = 0.06 * shrug + 0.03;
    const nod = Math.sin(seg(t, T.l06 + 0.55, T.l06 + 1.05) * Math.PI * 2);
    p.headNod = 5 * nod;
    p.prop = 'bookL'; p.propLift = 0.2;
    // left arm hugs the book; right arm does a proud palm-up shrug
    p.armL = [0.62, 1.55];
    p.armR = [0.55 + 0.45 * shrug, 0.75 + 0.55 * shrug];
    // at end card: right hand gives a thumbs-up near shoulder
    const thumb = seg(t, T.endCard1, T.endCard1 + 0.45, outBack) * (0.6 + 0.4 * seg(t, T.stamp, T.stamp + 0.2) * (1 + 0.12 * Math.sin(seg(t, T.stamp, T.stamp + 0.3) * Math.PI)));
    if (thumb > 0.01) {
      p.armR = [lerp(p.armR[0], 2.05, clamp(thumb)), lerp(p.armR[1], 0.55 + 0.6 * clamp(thumb), clamp(thumb))];
    }
    p.eye = { open: 1, wide: 1.0, happy: t > T.endCard1 };
    p.browUp = 0.45 + 0.3 * shrug; p.mouth = t < T.endCard1 ? 'smirk' : 'bigsmile';
    p.blush = 0.8;
    p.lookX = 1; p.lookY = 0;
  }
  p.scarfAngleT = t;
  return p;
}

function drawBook(c, x, y, rot, s, open = 1) {
  // open book, cover red with cream pages
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  // pages
  rr(c, -48, -30, 48, 60, 5); c.fillStyle = '#F4EBDA'; c.fill();
  rr(c, 0, -30, 48, 60, 5); c.fillStyle = '#EFE3CC'; c.fill();
  // lines
  c.strokeStyle = 'rgba(90,80,70,0.45)'; c.lineWidth = 3;
  for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-38, -18 + i * 11); c.lineTo(-12, -18 + i * 11); c.stroke(); c.beginPath(); c.moveTo(12, -18 + i * 11); c.lineTo(38, -18 + i * 11); c.stroke(); }
  // cover peek
  c.fillStyle = '#B23B3B'; rr(c, -54, -34, 108, 68, 6); c.fill();
  rr(c, -49, -29, 46, 58, 4); c.fillStyle = '#F4EBDA'; c.fill();
  rr(c, 3, -29, 46, 58, 4); c.fillStyle = '#EFE3CC'; c.fill();
  c.strokeStyle = '#9A6F5A'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(0, -28); c.lineTo(0, 28); c.stroke();
  c.restore();
}
function drawSign(c, x, y, rot, s) {
  // big cream placard: СУЖЕНЫЙ with arrow →
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  c.shadowColor = 'rgba(30,40,60,0.30)'; c.shadowBlur = 16; c.shadowOffsetY = 8;
  rr(c, -122, -56, 244, 112, 12); c.fillStyle = '#F6EDDA'; c.fill();
  c.shadowColor = 'transparent';
  rr(c, -112, -46, 224, 92, 8); c.strokeStyle = '#C9463C'; c.lineWidth = 5; c.setLineDash([12, 7]); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#23364A';
  c.font = '700 44px "PT Sans Narrow", "Arial Narrow", sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('СУЖЕНЫЙ', -18, 2);
  // arrow
  c.strokeStyle = '#C9463C'; c.lineWidth = 8; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(80, 2); c.lineTo(106, 2); c.moveTo(96, -8); c.lineTo(106, 2); c.lineTo(96, 12); c.stroke();
  c.restore();
}

function drawFriendBody(c, p) {
  drawShadow(c, p.x, p.y + 3, 95 * p.s, 17 * p.s, 0.2);
  c.save();
  c.translate(p.x, p.y + p.bob);
  c.scale(p.s * p.face, p.s);
  if (p.lean) { c.translate(0, -150); c.rotate(p.lean); c.translate(0, 150); }

  // scarf tail
  {
    const fl = p.scarfFlutter;
    let x = -30, y = -330;
    c.strokeStyle = F_COL.scarf; c.lineCap = 'round'; c.lineWidth = 22;
    c.beginPath(); c.moveTo(x, y);
    for (let i = 1; i <= 3; i++) {
      const ang = 0.5 + p.scarfAng * 0.55 + i * 0.2 + Math.sin(p.scarfAngleT * 5 - i * 1.3) * 0.12 * fl;
      x += -Math.cos(ang) * 36; y += Math.sin(ang) * 36; c.lineTo(x, y);
    }
    c.stroke();
  }

  drawLegs(c, p.legs, {
    hipY: -148, hipX: 0, l1: 62, l2: 56,
    pant: F_COL.pant, pantDark: F_COL.pantDark,
    bootCol: F_COL.boot, bootDark: F_COL.bootDark, sole: F_COL.sole
  });

  // coat (shorter A-line, emerald)
  c.beginPath();
  c.moveTo(-52, -352);
  c.quadraticCurveTo(-86, -322, -82, -252);
  c.quadraticCurveTo(-96, -176, -120, -114);
  c.quadraticCurveTo(-62, -96, 0, -100);
  c.quadraticCurveTo(62, -96, 122, -118);
  c.quadraticCurveTo(96, -180, 82, -252);
  c.quadraticCurveTo(86, -322, 52, -352);
  c.quadraticCurveTo(0, -370, -52, -352);
  c.closePath();
  const cg = c.createLinearGradient(-110, -330, 110, -120);
  cg.addColorStop(0, F_COL.coatLight); cg.addColorStop(0.5, F_COL.coat); cg.addColorStop(1, F_COL.coatDark);
  c.fillStyle = cg; c.fill();
  c.strokeStyle = 'rgba(14,55,40,0.32)'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-16, -240); c.quadraticCurveTo(-26, -180, -40, -134); c.stroke();
  c.beginPath(); c.moveTo(42, -232); c.quadraticCurveTo(52, -184, 64, -140); c.stroke();
  // fur hem
  for (let i = -5; i <= 5; i++) {
    const x = i * 23, y = -108 - Math.cos(i / 5 * Math.PI / 2) * 5 + (i % 2 ? -2 : 2);
    dot(c, x, y, 18, F_COL.fur); dot(c, x - 3, y - 4, 11.5, '#FBF4E7');
  }
  rr(c, -118, -124, 236, 24, 12); c.fillStyle = F_COL.fur; c.fill();
  // buttons
  for (let i = 0; i < 4; i++) { dot(c, 2, -300 + i * 46, 9, F_COL.fur); dot(c, 0, -302 + i * 46, 3.5, 'rgba(160,140,110,0.5)'); }
  // fur collar
  for (let i = -3; i <= 3; i++) {
    const x = i * 22, y = -346 - Math.cos(i / 3 * Math.PI / 2) * 10 + (i % 2 ? 3 : 0);
    dot(c, x, y, 22, F_COL.fur); dot(c, x - 4, y - 5, 14, '#FCF6EA');
  }

  // arms (back arm left first, then front arm right)
  drawArm(c, -45, -320, p.armL[0], p.armL[1], F_COL.coatDark, { cuff: F_COL.fur, hand: F_COL.mittenDark, handR: 15, wUp: 33, wFore: 29 });
  const armR = drawArm(c, 45, -320, p.armR[0], p.armR[1], F_COL.coat, { cuff: F_COL.fur, hand: F_COL.mitten, handR: 16, wUp: 35, wFore: 31 });

  // prop: book (both hands) / bookL (tucked in left hand) / sign positioned near hands or above head
  if (p.prop === 'book') {
    const lift = p.propLift || 0;
    const hx = (armR.hx + armPts(-45, -320, p.armL[0], p.armL[1]).hx) / 2;
    const hy = (armR.hy + armPts(-45, -320, p.armL[0], p.armL[1]).hy) / 2;
    drawBook(c, hx + 4, hy - 10 - 6 * lift, -0.08, 0.94 + 0.1 * lift);
  } else if (p.prop === 'bookL') {
    const ah = armPts(-45, -320, p.armL[0], p.armL[1]);
    drawBook(c, ah.hx + 8, ah.hy - 14, -0.16, 0.92);
  }

  // head
  c.save();
  c.translate(0, -364);
  c.rotate(p.headTilt);
  c.translate(0, p.headNod * 0.4);
  ell(c, 0, -24, 44, 46, 0.05, F_COL.hair);
  // small bob curls both sides
  dot(c, -36, 2, 17, F_COL.hair); dot(c, -30, 22, 14, F_COL.hairHi);
  drawFace(c, 2, -10, {
    eye: p.eye, browAng: p.browAng, browUp: p.browUp, mouth: p.mouth, blush: p.blush, lookX: p.lookX, lookY: p.lookY
  }, F_COL);
  // glasses: two round frames + bridge
  c.strokeStyle = '#3A3A40'; c.lineWidth = 3.2;
  c.beginPath(); c.arc(18, -12, 13, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(39, -11.5, 11, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(30, -13); c.quadraticCurveTo(34, -16, 38, -14); c.stroke();
  c.beginPath(); c.moveTo(5, -13); c.lineTo(-8, -10); c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.beginPath(); c.arc(14, -16, 4.5, 0, Math.PI * 2); c.fill();
  // bangs
  c.fillStyle = F_COL.hair;
  c.beginPath(); c.moveTo(-36, -34); c.quadraticCurveTo(-26, -58, 12, -54);
  c.quadraticCurveTo(40, -52, 44, -22); c.quadraticCurveTo(26, -38, 6, -36);
  c.quadraticCurveTo(-14, -34, -24, -22); c.quadraticCurveTo(-30, -26, -36, -34); c.closePath(); c.fill();
  // lilac hat with two pom-poms
  c.beginPath();
  c.moveTo(-46, -40); c.quadraticCurveTo(-48, -82, -6, -98);
  c.quadraticCurveTo(36, -100, 46, -48); c.quadraticCurveTo(8, -64, -46, -40); c.closePath();
  const hg = c.createLinearGradient(-40, -95, 40, -42);
  hg.addColorStop(0, F_COL.hatLight); hg.addColorStop(0.5, F_COL.hat); hg.addColorStop(1, F_COL.hatDark);
  c.fillStyle = hg; c.fill();
  c.strokeStyle = 'rgba(60,40,100,0.35)'; c.lineWidth = 2.5;
  for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 15, -84 - Math.abs(i)); c.lineTo(i * 15 + 2, -52); c.stroke(); }
  rr(c, -49, -54, 96, 24, 12); c.fillStyle = F_COL.hat; c.fill();
  rr(c, -49, -54, 96, 9, 5); c.fillStyle = F_COL.hatLight; c.fill();
  dot(c, -26, -102, 15, '#F6F1E7'); dot(c, 24, -106, 15, '#F6F1E7');
  dot(c, -30, -106, 6, '#FFFFFF'); dot(c, 20, -110, 6, '#FFFFFF');
  c.restore();

  // scarf wrap
  rr(c, -38, -352, 82, 28, 14); c.fillStyle = F_COL.scarf; c.fill();
  c.strokeStyle = 'rgba(150,100,30,0.4)'; c.lineWidth = 2.5;
  c.beginPath(); c.moveTo(-28, -342); c.quadraticCurveTo(2, -334, 36, -344); c.stroke();
  c.restore();

  // sign drawn in local space when active (above head, unrotated with lean)
  if (p.prop === 'sign') {
    const lift = p.propLift || 1;
    const sy = lerp(-380, -500, lift);
    c.save();
    c.translate(p.x, p.y + p.bob);
    c.scale(p.s * p.face, p.s);
    c.rotate(p.lean * 0.4);
    drawSign(c, 58, sy, -0.08 + 0.04 * Math.sin(p.scarfAngleT * 2.2), 1.0);
    c.restore();
  }
}

/* =====================================================================
 *  STRANGER (Grisha) — navy peacoat, mustard beanie, olive scarf
 * ===================================================================== */
const S_COL = {
  coat: '#2C4764', coatLight: '#3A5B7F', coatDark: '#21364D', lapel: '#38587A',
  hat: '#D9A33F', hatDark: '#B9852C', hatLight: '#EEC066',
  scarf: '#6F8A56', scarfDark: '#566E42',
  skin: '#EBC0A0', skinShade: '#D9A987', hair: '#5A4636', hairHi: '#76604C',
  browCol: '#4B382B', mouthCol: '#7E3B36',
  pant: '#2F323C', pantDark: '#252830',
  boot: '#4B3A2E', bootDark: '#3A2C22', sole: '#211A15',
  mitten: '#EBC0A0', mittenDark: '#D9A987'
};

function strangerPose(t) {
  const p = {
    x: 680, y: 985, s: 0.76, face: -1, visible: false, back: false,
    lean: 0, bob: 0, turnScale: 1,
    legs: { near: [0.06, 0], far: [-0.06, 0] },
    armR: [0.18, 0.15], armL: [-0.18, 0.15],
    headTilt: 0, headNod: 0, lookX: 0, lookY: 0,
    eye: { open: 1, wide: 1, happy: false },
    browAng: 0, browUp: 0.15, mouth: 'smile', blush: 0.15,
    holdsBoot: false, bootHand: 'R', carrying: true,
    scarfAng: 0.35, scarfFlutter: 0.25, scarfAngleT: t,
    waveArm: 0, offer: 0
  };
  const blinkAt = [7.6, 10.0, 14.05, 15.25, 17.62, 20.4, 24.6];
  for (const bt of blinkAt) if (t > bt && t < bt + 0.11) p.eye.open = Math.min(p.eye.open, 0.15);

  if (t < T.enter0) { p.visible = false; return p; }
  p.visible = true;

  if (t < T.hit2) {
    // 1) walk in from gate, 2) present boot, 3) hand it over, 4) turn & walk away carrying nothing
    if (t < T.arrive) {
      const u = seg(t, T.enter0, T.arrive, outCubic);
      p.x = lerp(680, 562, u); p.y = lerp(985, 1300, u); p.s = lerp(0.76, 0.995, u);
      p.face = -1; p.back = false;
      const cyc = (t - T.enter0) * 2 * Math.PI * 1.75;
      const walkAmt = 1 - seg(t, T.arrive - 0.25, T.arrive);
      const A = 0.36 * walkAmt, B = 0.5 * walkAmt;
      const s1 = Math.sin(cyc), s2 = Math.sin(cyc + Math.PI);
      p.legs = { near: [A * s1, B * Math.max(0, Math.cos(cyc))], far: [A * s2, B * Math.max(0, -Math.cos(cyc))] };
      p.bob = -Math.abs(Math.sin(cyc)) * 5 * walkAmt;
      p.lean = 0.025 * walkAmt;
      p.armR = [0.25 + 0.28 * s2 * walkAmt, 0.35]; p.armL = [-0.25 - 0.2 * s1 * walkAmt, -0.35];
      p.holdsBoot = true; p.bootHand = 'R'; p.carrying = true;
      // raise boot as he reaches her
      const show = seg(t, T.arrive - 0.22, T.arrive - 0.02, outCubic);
      p.armR = [lerp(p.armR[0], 0.78, show), lerp(p.armR[1], 0.85, show)];
      p.headTilt = 0.03 * show; p.lookX = -0.2; p.lookY = 0.05;
      p.mouth = show > 0.4 ? 'neutral' : 'smile'; p.browUp = 0.35;
    } else if (t < T.take1 + 0.35) {
      // "Ваш?" holding the boot out, then handing it over, nod
      p.x = 562; p.y = 1300; p.s = 0.995; p.face = -1;
      const offer = seg(t, T.arrive, T.arrive + 0.18, smooth);
      const give = seg(t, T.take0, T.take1 - 0.08, smooth);
      const nod = Math.sin(seg(t, 9.35, 9.62) * Math.PI);
      p.headNod = 4.5 * nod;
      p.armR = [lerp(0.78, 0.98, offer) - 0.12 * give, lerp(0.85, 0.55, offer) - 0.1 * give];
      p.armL = [-0.24, -0.32];
      p.lean = 0.05 * offer;
      p.holdsBoot = t < T.take1 - 0.06; p.bootHand = 'R'; p.carrying = t < T.take1 - 0.06;
      p.browUp = 0.55; p.mouth = t < 9.0 ? 'smile' : 'smirk'; p.blush = 0.15;
      p.headTilt = lerp(0.02, -0.02, offer); p.lookX = -0.4; p.lookY = 0.08;
    } else if (t < T.exit0) {
      // turn around to leave
      p.x = 562; p.y = 1300; p.s = 0.995;
      const u = seg(t, T.turnExit0, T.exit0, smooth);
      p.turnScale = Math.abs(Math.cos(u * Math.PI)); // squashes through zero, then draw back view
      p.back = u >= 0.5;
      p.face = -1;
      p.armR = [0.2, 0.3]; p.armL = [-0.24, -0.32];
      p.holdsBoot = false; p.carrying = false;
      p.headTilt = 0; p.mouth = 'smile';
    } else if (t < T.turnBack0) {
      // walk back to gate, back view, hands in pockets / swinging
      const u = range(t, T.exit0, T.exit1);
      const ease = smooth(u);
      p.x = lerp(562, 680, ease); p.y = lerp(1300, 985, ease); p.s = lerp(0.995, 0.76, ease);
      p.face = 1; p.back = true;
      const cyc = (t - T.exit0) * 2 * Math.PI * 1.65;
      const amt = 1 - seg(t, T.exit1 - 0.45, T.exit1);
      const A = 0.34 * amt, B = 0.48 * amt;
      const s1 = Math.sin(cyc), s2 = Math.sin(cyc + Math.PI);
      p.legs = { near: [A * s1, B * Math.max(0, Math.cos(cyc))], far: [A * s2, B * Math.max(0, -Math.cos(cyc))] };
      p.bob = -Math.abs(Math.sin(cyc)) * 5 * amt;
      p.lean = 0.02 * amt;
      // arms mostly at sides with slight swing (pockets)
      p.armR = [0.1 + 0.2 * s2 * amt, 0.25]; p.armL = [-0.1 + 0.2 * s1 * amt, 0.25];
      p.holdsBoot = false; p.carrying = false;
      // after reaching gate, linger/half-step out of view
      if (t > T.exit1) {
        const out = seg(t, T.exit1, T.hit2, smooth);
        p.x = lerp(680, 704, out); p.y = lerp(985, 968, out); p.s = lerp(0.76, 0.725, out);
        p.legs = { near: [0.1 * (1 - out), 0], far: [-0.08 * (1 - out), 0] };
      }
    }
  } else if (t < T.turnBack0) {
    // impact + catch behind back (back view)
    const hit = seg(t, T.hit2, T.hit2 + 0.1, outCubic);
    const settle = seg(t, T.hit2 + 0.1, T.hit2 + 0.34, smooth);
    p.x = 704 + 10 * hit - 4 * settle; p.y = 968 + 2 * hit; p.s = 0.725; p.back = true; p.face = 1;
    p.lean = 0.12 * hit - 0.05 * settle;
    p.bob = -4 * Math.sin(seg(t, T.hit2, T.hit2 + 0.16) * Math.PI);
    p.legs = { near: [0.16 * hit, 0.12 * hit], far: [-0.12 * hit, 0.1 * hit] };
    p.armR = [0.1, 0.25]; p.armL = [-0.1, 0.25];
    p.holdsBoot = false; p.carrying = true;
    const c = seg(t, T.hit2 + 0.14, T.catch2 + 0.04, outCubic); // right arm swings behind back to catch
    p.armR = [lerp(0.15, 2.6, c), lerp(0.3, 2.15, c)];
    p.headTilt = -0.05 * hit - 0.05 * settle;
    p.scarfAng = 1.0 * hit; p.scarfFlutter = 0.9;
  } else if (t < T.l04 - 0.05) {
    // turn, walk back (boot carried on far side), stop; "Вы это нарочно?"
    if (t < T.turnBack1) {
      const u = seg(t, T.turnBack0, T.turnBack1, smooth);
      p.x = 710; p.y = 970; p.s = 0.73; p.face = -1;
      p.turnScale = Math.max(0.08, Math.abs(Math.cos(u * Math.PI))); p.back = u < 0.5;
      p.armL = [lerp(-0.2, -0.28, u), lerp(-0.3, -0.55, u)];
      p.armR = [lerp(2.6, 0.05, u), lerp(2.15, 0.3, u)];
      p.holdsBoot = true; p.bootHand = 'L'; p.carrying = true;
      p.headTilt = 0; p.mouth = 'flat'; p.browUp = 0.5;
    } else if (t < T.walkBack1) {
      const u = seg(t, T.walkBack0, T.walkBack1, outCubic);
      p.x = lerp(710, 606, u); p.y = lerp(970, 1298, u); p.s = lerp(0.73, 0.985, u);
      p.face = -1; p.back = false;
      const cyc = (t - T.walkBack0) * 2 * Math.PI * 1.7;
      const amt = 1 - seg(t, T.walkBack1 - 0.3, T.walkBack1);
      const A = 0.34 * amt, B = 0.46 * amt;
      const s1 = Math.sin(cyc), s2 = Math.sin(cyc + Math.PI);
      p.legs = { near: [A * s1, B * Math.max(0, Math.cos(cyc))], far: [A * s2, B * Math.max(0, -Math.cos(cyc))] };
      p.bob = -Math.abs(Math.sin(cyc)) * 5 * amt;
      p.lean = 0.025 * amt;
      p.armR = [0.18 + 0.22 * s1 * amt, 0.3];
      p.armL = [-0.28 + 0.06 * s2 * amt, -0.55];
      p.holdsBoot = true; p.bootHand = 'L'; p.carrying = true;
      p.browUp = 0.6; p.browAng = 0.15; p.mouth = 'flat'; p.lookX = -0.4;
      p.headTilt = -0.03;
    } else {
      // stands, deadpan line; free armR (towards her) gives a small palm-up gesture
      p.x = 606; p.y = 1298; p.s = 0.985; p.face = -1;
      const gesture = Math.sin(seg(t, T.l03 + 0.42, T.l03 + 1.02) * Math.PI);
      p.armR = [0.32 + 0.5 * gesture, 0.8 + 0.5 * gesture];
      p.armL = [-0.28, -0.55];
      p.holdsBoot = true; p.bootHand = 'L'; p.carrying = true;
      p.headTilt = -0.04 + 0.05 * gesture;
      p.browUp = 0.85; p.browAng = 0.25; p.mouth = 'flat'; p.blush = 0.15;
      p.lookX = -0.4; p.lookY = 0.05;
    }
  } else if (t < T.sign0) {
    // "Суженый!" -> glances over shoulder; "Я?" -> points at self with free armR
    p.x = 606; p.y = 1298; p.s = 0.985; p.face = -1;
    p.holdsBoot = true; p.bootHand = 'L'; p.carrying = true;
    const self = seg(t, T.l05 - 0.1, T.l05 + 0.1, outBack);
    p.armL = [-0.28, -0.55];
    p.armR = [lerp(0.3, 0.95, self), lerp(0.6, -1.95, self)];
    p.headTilt = lerp(-0.04, 0.07, self);
    p.headNod = 4 * Math.sin(seg(t, T.l05 - 0.05, T.l05 + 0.25) * Math.PI);
    p.lookX = kf(t, [[T.l04 - 0.05, -0.4], [T.l04 + 0.25, -0.35], [T.l04 + 0.55, 0.4], [T.l05 - 0.1, 0.35], [T.l05 + 0.1, -0.2]]);
    p.lookY = kf(t, [[T.l04, 0.05], [T.l05 - 0.1, 0.1], [T.l05 + 0.1, 0.1]]);
    p.eye = { open: 1, wide: 1.08 }; p.browUp = 1.0; p.browAng = 0.05; p.mouth = self > 0.4 ? 'o' : 'flat';
    p.blush = 0.2;
  } else if (t < 18.35) {
    // reads the sign, shrugs, steps to her (530), offers elbow with armR; she takes it
    p.face = -1; p.back = false;
    const read = seg(t, T.sign0 + 0.05, T.sign0 + 0.35, smooth);
    const shrug = seg(t, T.shrug0, T.shrug0 + 0.25, outBack) * (1 - seg(t, T.shrug0 + 0.55, T.shrug0 + 0.95));
    const stepU = seg(t, T.shrug0 + 0.3, T.offer0 + 0.05, smooth);
    p.x = lerp(606, 530, stepU); p.y = lerp(1298, 1320, stepU); p.s = lerp(0.985, 1.035, stepU);
    p.holdsBoot = true; p.bootHand = 'L'; p.carrying = true;
    const walkAmt = Math.abs(Math.sin(clamp(stepU) * Math.PI));
    const cyc = (t - T.shrug0) * Math.PI * 2 * 1.75;
    p.legs = { near: [0.26 * walkAmt * Math.sin(cyc), 0.34 * walkAmt * Math.max(0, Math.cos(cyc))], far: [-0.26 * walkAmt * Math.sin(cyc), 0.34 * walkAmt * Math.max(0, -Math.cos(cyc))] };
    p.bob = -Math.abs(Math.sin(cyc)) * 4 * walkAmt;
    const offer = seg(t, T.offer0, T.offer0 + 0.42, outBack);
    const eng = seg(t, T.engage, T.engage + 0.35, smooth);
    const armUp = seg(t, T.shrug0, T.shrug0 + 0.3);
    const readArm = read * (1 - armUp);
    const rA = [lerp(0.35, 1.2, readArm), lerp(0.8, 1.25, readArm)];
    const sA = [0.72 + 0.1 * shrug, 0.55 + 0.25 * shrug];
    const oA = [0.45, -1.5];
    const a1x = lerp(rA[0], sA[0], armUp), a1y = lerp(rA[1], sA[1], armUp);
    p.armR = [lerp(a1x, oA[0], offer), lerp(a1y, oA[1], offer)];
    p.armL = [-0.28 - 0.05 * shrug, -0.55];
    p.headTilt = kf(t, [[T.sign0, -0.03], [T.sign0 + 0.3, -0.1], [T.shrug0, -0.02], [T.shrug0 + 0.3, 0.06], [T.offer0, 0.03], [T.engage, 0.07]]);
    p.lookX = kf(t, [[T.sign0, -0.2], [T.sign0 + 0.2, -0.45], [T.shrug0 + 0.25, -0.3], [T.offer0, -0.35]]);
    p.lookY = kf(t, [[T.sign0, -0.25], [T.sign0 + 0.2, -0.35], [T.shrug0 + 0.2, 0.05], [T.offer0, 0.05]]);
    p.eye = { open: 1, wide: 1.0, happy: t > T.shrug0 + 0.5 };
    p.browUp = 0.6; p.browAng = 0.1 * shrug; p.mouth = t < T.shrug0 ? 'neutral' : (t < T.shrug0 + 0.6 ? 'smirk' : 'smile');
    p.blush = 0.25 + 0.2 * eng;
  } else {
    // arm in arm, turn right, walk off with her
    const walkU = clamp(range(t, T.coupleWalk0, T.coupleExit), 0, 1);
    const sx = lerp(530, 1400, walkU);
    const walking = t >= T.coupleWalk0;
    p.y = lerp(1320, 1338, seg(t, 18.3, 19.25)); p.s = lerp(1.035, 1.05, seg(t, 18.3, 19.25));
    if (walking) {
      p.x = sx; p.face = 1; p.turnScale = 1; p.bob = 0;
      const ph = (t - T.coupleWalk0) * Math.PI * 2 * 1.85 + 0.35;
      const ramp = seg(t, T.coupleWalk0, T.coupleWalk0 + 0.22, smooth);
      const A = 0.34 * ramp, B = 0.45 * ramp;
      p.legs = { near: [A * Math.sin(ph), B * Math.max(0, Math.cos(ph))], far: [A * Math.sin(ph + Math.PI), B * Math.max(0, -Math.cos(ph + Math.PI))] };
      p.bob = -Math.abs(Math.sin(ph)) * 6;
      p.lean = 0.03;
      p.holdsBoot = true; p.bootHand = 'R'; p.carrying = true;
      p.armL = [0.6, 1.27];                  // bent, linked with her
      p.armR = [0.22 + 0.08 * Math.sin(ph), 0.35]; // carries the boot on the far side
      p.headTilt = 0.06 + 0.03 * Math.sin(t * 3);
      p.eye = { open: 1, wide: 1.0, happy: (t % 1.5) > 0.3 };
      p.mouth = 'smile'; p.blush = 0.35;
      p.scarfAng = 0.8 + 0.15 * Math.sin(t * 6); p.scarfFlutter = 0.6;
    } else {
      p.x = 530; p.bob = 0; p.lean = 0;
      const turnU = seg(t, 18.82, 19.25, smooth);
      p.face = turnU < 0.5 ? -1 : 1;
      p.turnScale = Math.max(0.1, Math.abs(Math.cos(turnU * Math.PI)));
      p.legs = { near: [0.05, 0], far: [-0.06, 0] };
      p.holdsBoot = true; p.carrying = true;
      if (p.face === -1) {
        p.bootHand = 'L';
        p.armL = [-0.28, -0.55];
        p.armR = [0.45, -1.5];
      } else {
        p.bootHand = 'R';
        p.armL = [0.6, 1.27];
        p.armR = [0.25, 0.35];
      }
      p.headTilt = 0.06;
      p.eye = { open: 1, wide: 1.0, happy: t > 18.7 };
      p.mouth = 'smile'; p.blush = 0.35;
      p.scarfAng = 0.4; p.scarfFlutter = 0.25;
    }
    p.lookX = -0.35; p.lookY = 0.02;
    p.browUp = 0.45;
  }
  p.scarfAngleT = t;
  return p;
}

function drawStrangerBack(c, p, inWorldTransform) {
  // draw back view inside current transform (translated, scaled, facing = +1)
  // legs
  drawLegs(c, p.legs, {
    hipY: -150, hipX: 0, l1: 64, l2: 58,
    pant: S_COL.pant, pantDark: S_COL.pantDark,
    bootCol: S_COL.boot, bootDark: S_COL.bootDark, sole: S_COL.sole, bootW: 38
  });
  // coat back (slightly broader, with vent + belt)
  c.beginPath();
  c.moveTo(-64, -366);
  c.quadraticCurveTo(-96, -336, -90, -260);
  c.quadraticCurveTo(-108, -176, -128, -104);
  c.quadraticCurveTo(-64, -88, 0, -90);
  c.quadraticCurveTo(64, -88, 128, -104);
  c.quadraticCurveTo(108, -176, 90, -260);
  c.quadraticCurveTo(96, -336, 64, -366);
  c.quadraticCurveTo(0, -384, -64, -366);
  c.closePath();
  const cg = c.createLinearGradient(-120, -350, 120, -110);
  cg.addColorStop(0, S_COL.coatLight); cg.addColorStop(0.55, S_COL.coat); cg.addColorStop(1, S_COL.coatDark);
  c.fillStyle = cg; c.fill();
  // back vent & yoke seam
  c.strokeStyle = 'rgba(12,24,40,0.45)'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(0, -340); c.lineTo(0, -96); c.stroke();
  c.beginPath(); c.moveTo(-52, -300); c.quadraticCurveTo(0, -290, 52, -300); c.stroke();
  c.beginPath(); c.moveTo(0, -180); c.lineTo(0, -90); c.stroke();
  // half-belt
  rr(c, -70, -214, 140, 18, 7); c.fillStyle = S_COL.coatDark; c.fill();
  dot(c, -40, -205, 6, '#C9A85C'); dot(c, 40, -205, 6, '#C9A85C');
  // arms: left behind, right held behind back catching the boot
  drawArm(c, -58, -334, p.armL[0], p.armL[1], S_COL.coatDark, { cuff: S_COL.coatDark, hand: S_COL.skinShade, handR: 17, wUp: 40, wFore: 35 });
  drawArm(c, 58, -334, p.armR[0], p.armR[1], S_COL.coat, { cuff: S_COL.coatDark, hand: S_COL.skin, handR: 18, wUp: 42, wFore: 36 });
  // head from behind: hair + beanie
  c.save();
  c.translate(0, -382);
  c.rotate(p.headTilt || 0);
  // neck/hair
  ell(c, 0, -18, 46, 48, 0, S_COL.hair);
  ell(c, 0, -4, 38, 34, 0, S_COL.hair);
  // a bit of cheek/ear on the right showing 3/4 back
  ell(c, 40, -8, 9, 12, 0.1, S_COL.skin);
  // beanie back
  c.beginPath();
  c.moveTo(-48, -34); c.quadraticCurveTo(-52, -88, -4, -104);
  c.quadraticCurveTo(42, -104, 50, -46); c.quadraticCurveTo(6, -62, -48, -34); c.closePath();
  const hg = c.createLinearGradient(-44, -100, 44, -42);
  hg.addColorStop(0, S_COL.hatLight); hg.addColorStop(0.5, S_COL.hat); hg.addColorStop(1, S_COL.hatDark);
  c.fillStyle = hg; c.fill();
  c.strokeStyle = 'rgba(120,80,25,0.35)'; c.lineWidth = 2.5;
  for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 12, -88 - (4 - Math.abs(i)) * 2); c.lineTo(i * 13, -56); c.stroke(); }
  rr(c, -52, -52, 102, 28, 13); c.fillStyle = S_COL.hat; c.fill();
  rr(c, -52, -52, 102, 10, 6); c.fillStyle = S_COL.hatLight; c.fill();
  c.strokeStyle = 'rgba(110,72,20,0.4)'; c.lineWidth = 3;
  for (let i = 0; i < 8; i++) { const x = -44 + i * 12.5; c.beginPath(); c.moveTo(x, -44); c.lineTo(x + 1.5, -30); c.stroke(); }
  c.restore();
  // scarf around neck (back) with tail
  c.save();
  rr(c, -48, -372, 98, 34, 16); c.fillStyle = S_COL.scarf; c.fill();
  c.strokeStyle = 'rgba(40,60,30,0.4)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-38, -356); c.quadraticCurveTo(0, -346, 42, -358); c.stroke();
  // tail hanging down back
  c.strokeStyle = S_COL.scarf; c.lineWidth = 26; c.lineCap = 'round';
  const fl = Math.sin((p.scarfAngleT || 0) * 8) * 6 * (p.scarfFlutter || 0.3);
  c.beginPath(); c.moveTo(-10, -344); c.quadraticCurveTo(-24 + fl, -300, -16 + fl * 1.5, -252); c.stroke();
  c.strokeStyle = S_COL.scarfDark; c.lineWidth = 6;
  c.beginPath(); c.moveTo(-16, -342); c.quadraticCurveTo(-28 + fl, -300, -22 + fl * 1.5, -256); c.stroke();
  c.restore();
}

function drawStrangerBody(c, p) {
  if (!p.visible) return;
  drawShadow(c, p.x, p.y + 4, 112 * p.s, 20 * p.s, 0.22 * (p.y > 1030 ? 1 : 0.55));
  c.save();
  c.translate(p.x, p.y + p.bob);
  // turnScale squashes horizontally around center for flips; back view faces +1 (no mirror)
  const mir = p.back ? 1 : p.face;
  c.scale(p.s * mir * Math.max(0.06, p.turnScale), p.s);
  if (p.lean) { c.translate(0, -170); c.rotate(p.lean); c.translate(0, 170); }

  if (p.back) {
    drawStrangerBack(c, p);
    c.restore();
    return;
  }

  // --- front / 3-4 view ---
  // scarf tail behind
  {
    const fl = p.scarfFlutter;
    let x = 36, y = -330; // tail trails behind his back (screen-left since he faces left? local +x is forward; tail should go -x)
    x = -34;
    c.strokeStyle = S_COL.scarf; c.lineCap = 'round'; c.lineWidth = 26;
    c.beginPath(); c.moveTo(x, y);
    let px = x, py = y;
    for (let i = 1; i <= 3; i++) {
      const ang = 0.5 + p.scarfAng * 0.55 + i * 0.18 + Math.sin(p.scarfAngleT * 5 - i * 1.2) * 0.14 * fl;
      px += -Math.cos(ang) * 38; py += Math.sin(ang) * 38; c.lineTo(px, py);
    }
    c.stroke();
    c.strokeStyle = S_COL.scarfDark; c.lineWidth = 6;
    c.beginPath(); c.moveTo(x, y + 8); c.lineTo(px + 4, py + 8); c.stroke();
  }

  drawLegs(c, p.legs, {
    hipY: -152, hipX: 0, l1: 66, l2: 60,
    pant: S_COL.pant, pantDark: S_COL.pantDark,
    bootCol: S_COL.boot, bootDark: S_COL.bootDark, sole: S_COL.sole
  });

  // coat
  c.beginPath();
  c.moveTo(-64, -368);
  c.quadraticCurveTo(-98, -338, -92, -260);
  c.quadraticCurveTo(-110, -176, -130, -102);
  c.quadraticCurveTo(-64, -86, 0, -90);
  c.quadraticCurveTo(64, -86, 130, -100);
  c.quadraticCurveTo(110, -176, 92, -260);
  c.quadraticCurveTo(98, -338, 64, -368);
  c.quadraticCurveTo(0, -386, -64, -368);
  c.closePath();
  const cg = c.createLinearGradient(-120, -350, 120, -110);
  cg.addColorStop(0, S_COL.coatLight); cg.addColorStop(0.5, S_COL.coat); cg.addColorStop(1, S_COL.coatDark);
  c.fillStyle = cg; c.fill();
  // seam & fold shadows
  c.strokeStyle = 'rgba(12,24,40,0.35)'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-14, -250); c.quadraticCurveTo(-26, -180, -40, -116); c.stroke();
  c.beginPath(); c.moveTo(44, -240); c.quadraticCurveTo(54, -180, 68, -122); c.stroke();
  c.strokeStyle = 'rgba(140,180,220,0.22)'; c.lineWidth = 6;
  c.beginPath(); c.moveTo(-80, -300); c.quadraticCurveTo(-94, -220, -116, -132); c.stroke();
  // hem highlight
  c.strokeStyle = 'rgba(12,24,40,0.3)'; c.lineWidth = 5;
  c.beginPath(); c.moveTo(-128, -100); c.quadraticCurveTo(0, -84, 128, -98); c.stroke();
  // lapels (double-breasted)
  poly(c, [[-54, -362], [8, -330], [-4, -262], [-44, -292]], S_COL.lapel);
  poly(c, [[54, -362], [-2, -330], [12, -266], [46, -294]], S_COL.lapel);
  c.strokeStyle = 'rgba(12,24,40,0.4)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-52, -360); c.lineTo(-4, -292); c.stroke();
  c.beginPath(); c.moveTo(52, -360); c.lineTo(8, -294); c.stroke();
  // placket line
  c.strokeStyle = 'rgba(12,24,40,0.45)'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(2, -322); c.lineTo(4, -90); c.stroke();
  // brass buttons 2 columns x 3
  for (let i = 0; i < 3; i++) {
    const y = -286 + i * 54;
    for (const x of [-28, 34]) {
      dot(c, x, y, 9, '#D9B25A'); dot(c, x - 2.5, y - 2.5, 4, 'rgba(255,240,190,0.75)');
    }
  }
  // pocket flaps
  c.fillStyle = S_COL.coatDark;
  rr(c, -92, -196, 44, 14, 6); c.fill();
  rr(c, 48, -196, 44, 14, 6); c.fill();
  // scarf wrap around neck (front)
  rr(c, -52, -364, 104, 36, 17); c.fillStyle = S_COL.scarf; c.fill();
  c.strokeStyle = 'rgba(40,60,30,0.4)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-40, -348); c.quadraticCurveTo(0, -338, 44, -350); c.stroke();
  c.beginPath(); c.moveTo(-34, -334); c.quadraticCurveTo(4, -326, 44, -336); c.stroke();

  // arms: left = far (behind), right = near (front)? he faces left so local +x is screen-left; near arm to camera is the local -x (left) arm. We'll draw armL (far) then armR (near).
  drawArm(c, -54, -336, p.armL[0], p.armL[1], S_COL.coatDark, { cuff: S_COL.coatDark, hand: S_COL.skinShade, handR: 17, wUp: 40, wFore: 35 });
  const armR = drawArm(c, 54, -336, p.armR[0], p.armR[1], S_COL.coat, { cuff: S_COL.coatDark, hand: S_COL.skin, handR: 18, wUp: 42, wFore: 36 });

  // head
  c.save();
  c.translate(0, -380);
  c.rotate(p.headTilt || 0);
  c.translate(0, (p.headNod || 0) * 0.4);
  // hair back & sideburns
  ell(c, -2, -24, 48, 48, 0.02, S_COL.hair);
  // face
  drawFace(c, 2, -10, {
    eye: p.eye, browAng: p.browAng, browUp: p.browUp, mouth: p.mouth, blush: p.blush, lookX: p.lookX, lookY: p.lookY
  }, Object.assign({}, S_COL, { browCol: S_COL.browCol, mouthCol: S_COL.mouthCol }));
  // short beard / stubble along jaw
  c.fillStyle = 'rgba(90,70,54,0.55)';
  c.beginPath(); c.moveTo(-8, 12); c.quadraticCurveTo(14, 44, 44, 26); c.quadraticCurveTo(40, 44, 20, 48);
  c.quadraticCurveTo(-6, 46, -20, 22); c.closePath(); c.fill();
  // moustache hint
  c.strokeStyle = 'rgba(84,62,48,0.75)'; c.lineWidth = 4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(19, 20); c.quadraticCurveTo(28, 16, 37, 21); c.stroke();
  // hair fringe under beanie
  c.fillStyle = S_COL.hair;
  c.beginPath(); c.moveTo(-40, -30); c.quadraticCurveTo(-34, -50, 0, -50);
  c.quadraticCurveTo(30, -50, 42, -30); c.quadraticCurveTo(16, -42, -8, -38); c.quadraticCurveTo(-26, -36, -40, -30); c.closePath(); c.fill();
  // mustard beanie (no pom, folded cuff)
  c.beginPath();
  c.moveTo(-48, -40); c.quadraticCurveTo(-52, -90, -4, -108);
  c.quadraticCurveTo(40, -110, 50, -48); c.quadraticCurveTo(10, -66, -48, -40); c.closePath();
  const hg = c.createLinearGradient(-44, -104, 44, -44);
  hg.addColorStop(0, S_COL.hatLight); hg.addColorStop(0.5, S_COL.hat); hg.addColorStop(1, S_COL.hatDark);
  c.fillStyle = hg; c.fill();
  c.strokeStyle = 'rgba(120,80,25,0.35)'; c.lineWidth = 2.5;
  for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 12, -94 - (4 - Math.abs(i)) * 2); c.lineTo(i * 13, -60); c.stroke(); }
  rr(c, -52, -58, 102, 28, 13); c.fillStyle = S_COL.hat; c.fill();
  rr(c, -52, -58, 102, 10, 6); c.fillStyle = S_COL.hatLight; c.fill();
  c.strokeStyle = 'rgba(110,72,20,0.4)'; c.lineWidth = 3;
  for (let i = 0; i < 8; i++) { const x = -44 + i * 12.5; c.beginPath(); c.moveTo(x, -50); c.lineTo(x + 1.5, -36); c.stroke(); }
  c.restore();

  // boot in his hand (front view)
  if (p.holdsBoot && p.carrying) {
    if (p.bootHand === 'R') {
      drawValenok(c, armR.hx + 2, armR.hy + 34, -0.2 + (p.armR[0] - 0.8) * 0.4, 0.78);
    } else {
      const armL = armPts(-54, -336, p.armL[0], p.armL[1]);
      drawValenok(c, armL.hx - 2, armL.hy + 34, 0.2, 0.78);
    }
  }
  c.restore();
}

/* =====================================================================
 *  MAIN RENDER (world + UI) — timeline & effects assembled below
 * ===================================================================== */
const noiseTile = (() => {
  const c = document.createElement('canvas'); c.width = 180; c.height = 180;
  const nc = c.getContext('2d'); const img = nc.createImageData(180, 180);
  const rnd = mulberry32(4242);
  for (let i = 0; i < 180 * 180; i++) {
    const v = 128 + Math.floor((rnd() - 0.5) * 90);
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 34;
  }
  nc.putImageData(img, 0, 0);
  return c;
})();

function drawGrain(c, t) {
  const ox = Math.floor((t * 977) % 180), oy = Math.floor((t * 613) % 180);
  c.save();
  c.globalCompositeOperation = 'overlay';
  c.globalAlpha = 0.55;
  for (let y = -oy; y < H; y += 180) for (let x = -ox; x < W; x += 180) c.drawImage(noiseTile, x, y);
  c.restore();
}

window.renderAt = function (t) {
  renderFrame(t);
};
window.renderFrame = renderFrame;
function renderFrame(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  // world under camera
  ctx.save();
  applyCamera(ctx, t);
  ctx.drawImage(BG, 0, 0);

  // gate
  const gateOpen = t < T.gate0 ? 0 : t < T.gate1 ? seg(t, T.gate0, T.gate1, smooth) : 1;
  drawGate(ctx, gateOpen, t);

  // characters & props sorted (render order: friend, girl, stranger; boot/fx per layer)
  drawWorld(ctx, t);

  ctx.restore();

  // screen-space soft near snow
  drawForegroundSnow(ctx, t);

  // screen-space overlays (title, captions, end card)
  drawOverlays(ctx, t);
  drawGrain(ctx, t);
}

/* =====================================================================
 *  CAMERA
 * ===================================================================== */
function cameraAt(t) {
  const z = kf(t, [[0, 1], [5.55, 1], [7.45, 1.075], [12.35, 1.075], [13.65, 1.04], [17.0, 1.04], [18.3, 1.05], [19.45, 1.0], [27, 1.0]]);
  const px = kf(t, [[0, 0], [5.55, 0], [7.45, -26], [12.35, -26], [13.65, -10], [17.0, -16], [18.3, -6], [19.45, 0], [27, 0]], smooth);
  const py = kf(t, [[0, 0], [5.55, 0], [7.45, -16], [12.35, -16], [13.65, -4], [17.0, -8], [18.3, -2], [19.45, 0], [27, 0]], smooth);
  // clamp pans to avoid exposing edges
  const mx = (z - 1) * 520 - 4, my = (z - 1) * 940 - 4;
  return { z, px: clamp(px, -mx, mx), py: clamp(py, -my, my) };
}
function applyCamera(c, t) {
  const cam = cameraAt(t);
  c.translate(540 + cam.px, 960 + cam.py);
  c.scale(cam.z, cam.z);
  c.translate(-540, -960);
}

/* =====================================================================
 *  SNOW
 * ===================================================================== */
const SNOW_BG = (() => {
  const rnd = mulberry32(9917), arr = [];
  for (let i = 0; i < 72; i++) {
    arr.push({
      x: rnd() * (W + 160) - 80, y: rnd() * (H + 60) - 30,
      r: 1.6 + rnd() * 3.6, vy: 32 + rnd() * 70, vx: -10 + rnd() * 24,
      ph: rnd() * Math.PI * 2, sw: 8 + rnd() * 22, a: 0.35 + rnd() * 0.5, layer: i % 3
    });
  }
  return arr;
})();
const SNOW_FG = (() => {
  const rnd = mulberry32(5511), arr = [];
  for (let i = 0; i < 14; i++) {
    arr.push({
      x: rnd() * W, y: rnd() * (H + 120), r: 5 + rnd() * 9, vy: 70 + rnd() * 90, vx: -18 + rnd() * 36,
      ph: rnd() * Math.PI * 2, sw: 18 + rnd() * 30, a: 0.22 + rnd() * 0.24
    });
  }
  return arr;
})();
function drawSnowBG(c, t) {
  for (const f of SNOW_BG) {
    const y = ((f.y + f.vy * t) % (H + 60) + (H + 60)) % (H + 60) - 30;
    const x = ((f.x + f.vx * t + Math.sin(t * 0.7 + f.ph) * f.sw) % (W + 160) + (W + 160)) % (W + 160) - 80;
    c.globalAlpha = f.a;
    c.fillStyle = '#F7FBFF';
    c.beginPath(); c.arc(x, y, f.r, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
}
function drawForegroundSnow(c, t) {
  for (const f of SNOW_FG) {
    const y = ((f.y + f.vy * t) % (H + 120) + (H + 120)) % (H + 120) - 60;
    const x = ((f.x + f.vx * t + Math.sin(t * 0.5 + f.ph) * f.sw) % (W + 100) + (W + 100)) % (W + 100) - 50;
    c.save();
    c.globalAlpha = f.a;
    c.shadowColor = 'rgba(255,255,255,0.9)'; c.shadowBlur = 10;
    c.fillStyle = '#FFFFFF';
    c.beginPath(); c.arc(x, y, f.r, 0, Math.PI * 2); c.fill();
    c.restore();
  }
}

/* =====================================================================
 *  BIRD (снегирь)
 * ===================================================================== */
const BIRD_REST1 = { x: 879, y: 586 };
const BIRD_REST2 = { x: 938, y: 626 };
function birdAt(t) {
  // returns {x,y,visible,flap,dir}
  if (t < 3.44) {
    return { x: BIRD_REST1.x, y: BIRD_REST1.y + Math.sin(t * 2.6) * 1.5, vis: true, flap: 0, dir: -1, sit: true };
  }
  if (t < 4.75) {
    const u = range(t, 3.44, 4.75);
    const e = inQuad(u);
    return { x: lerp(BIRD_REST1.x, 1180, e), y: lerp(BIRD_REST1.y, -40, e) - Math.sin(u * Math.PI) * 40, vis: true, flap: Math.sin(t * 46) * 1, dir: 1, sit: false };
  }
  if (t < 20.25) return { vis: false };
  if (t < 21.0) {
    const u = range(t, 20.25, 21.0), e = outCubic(u);
    return {
      x: lerp(1180, BIRD_REST2.x, e), y: lerp(40, BIRD_REST2.y, e) - Math.sin(u * Math.PI) * 34,
      vis: true, flap: Math.sin(t * 46) * (1 - u * 0.5), dir: -1, sit: false
    };
  }
  return { x: BIRD_REST2.x, y: BIRD_REST2.y + Math.sin(t * 2.6 + 1) * 1.5, vis: true, flap: 0, dir: -1, sit: true };
}
function drawBird(c, b, t) {
  if (!b.vis) return;
  c.save();
  c.translate(b.x, b.y);
  c.scale(b.dir * 0.95, 0.95);
  if (b.sit) {
    // legs
    c.strokeStyle = '#3A2E2A'; c.lineWidth = 2.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-4, 16); c.lineTo(-6, 26); c.moveTo(5, 16); c.lineTo(6, 26); c.stroke();
    c.beginPath(); c.moveTo(-6, 26); c.lineTo(1, 26); c.moveTo(6, 26); c.lineTo(-1, 26); c.stroke();
  }
  // tail
  poly(c, [[14, 2], [40, 12 + (b.sit ? 0 : b.flap * 4)], [36, 22], [12, 12]], '#2B2D33');
  // body
  const bg = c.createLinearGradient(-20, -16, 18, 18);
  bg.addColorStop(0, '#F06A4B'); bg.addColorStop(0.55, '#DD4F3D'); bg.addColorStop(1, '#B93A33');
  ell(c, 0, 0, 24, 18, -0.08, '#E8573F');
  ell(c, -6, 5, 15, 10, -0.08, '#F4855F');
  // wing
  const wingA = b.sit ? 0 : -0.6 - b.flap * 0.7;
  c.save(); c.translate(4, -6); c.rotate(wingA);
  ell(c, 6, 2, 17, 9, 0.25, '#66707A');
  ell(c, 9, 4, 10, 4, 0.25, '#87919A');
  c.restore();
  // head cap
  dot(c, -16, -12, 13, '#2B2D33');
  // beak
  poly(c, [[-28, -9], [-38, -5], [-27, -3]], '#3B3632');
  // eye
  dot(c, -19, -12, 2.4, '#FFFFFF'); dot(c, -19.4, -12, 1.3, '#15171A');
  // breast highlight
  ell(c, -10, 8, 9, 6, 0.2, 'rgba(255,190,150,0.45)');
  c.restore();
}

/* =====================================================================
 *  BOOT / EFFECT HELPERS
 * ===================================================================== */
function vBootAtHand(c, hx, hy, rot, scale, pivotOffset = 112) {
  c.save();
  c.translate(hx, hy); c.rotate(rot);
  drawValenok(c, 0, pivotOffset * scale, 0, scale);
  c.restore();
}
function drawBootHeldBoth(c, pose, t) {
  const hr = girlHandPos(pose, 'R'), hl = girlHandPos(pose, 'L');
  const mx = (hr[0] + hl[0]) / 2, my = (hr[1] + hl[1]) / 2;
  c.save();
  c.translate(mx + 6, my + 22); c.rotate(-0.14);
  drawValenok(c, 0, 92, 0, 0.72);
  c.restore();
}
function bez2(p0, p1, p2, u) {
  const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d = u * u;
  return [a * p0[0] + b * p1[0] + d * p2[0], a * p0[1] + b * p1[1] + d * p2[1]];
}
function drawSwoosh(c, x, y, ang, len, alpha, col = 'rgba(255,255,255,') {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.strokeStyle = col + alpha + ')'; c.lineWidth = 5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -10, len, 0); c.stroke();
  c.beginPath(); c.moveTo(0, 16); c.quadraticCurveTo(len * 0.45, 8, len * 0.8, 16); c.stroke();
  c.restore();
}

/* =====================================================================
 *  WORLD ASSEMBLY
 * ===================================================================== */
function drawWorld(c, t) {
  drawSnowBG(c, t);

  // --- bird ---
  drawBird(c, birdAt(t), t);

  // --- characters ---
  const gp = girlPose(t);
  const fp = friendPose(t);
  const sp = strangerPose(t);

  drawFriendBody(c, fp);

  const drawGirlPart = () => {
    drawGirlBody(c, gp);
    // --- girl's boot and flight 1 ---
    const release1Pose = girlPose(T.release1 - 0.004);
    const start1 = girlHandPos(release1Pose, 'R');
    const end1 = [884, 648]; // crosses fence top here
    if (gp.bootAt === 'hands') {
      drawBootHeldBoth(c, gp, t);
    } else if (gp.bootAt === 'handR') {
      const hr = girlHandPos(gp, 'R');
      const wu = gp.windupU === undefined ? 1 : gp.windupU;
      vBootAtHand(c, hr[0], hr[1], lerp(-0.05, 0.22, wu), 0.74, 100);
    } else if (t >= T.release1 && t < 4.32) {
      // flight 1: start → high over gate → down behind fence
      const u = range(t, T.release1, 4.32);
      const p0 = start1, p1 = [655, -90], p2 = end1;
      const uu = Math.pow(u, 1.12);
      const [bx, by] = bez2(p0, p1, p2, uu);
      const s = lerp(0.74, 0.42, uu);
      const rot = -0.2 + uu * 9.2;
      c.save();
      for (let i = 1; i <= 4; i++) {
        const ut = clamp(uu - i * 0.045, 0, 1);
        const [tx, ty] = bez2(p0, p1, p2, ut);
        c.globalAlpha = 0.35 * (1 - i / 5) * Math.min(1, uu * 6);
        dot(c, tx, ty, 5 - i * 0.4, '#FFFFFF');
      }
      c.restore();
      drawValenok(c, bx, by, rot, s);
      if (u < 0.3) {
        const a = (1 - u / 0.3) * 0.9;
        drawSwoosh(c, start1[0] - 20, start1[1] - 40, -0.55, 90, a);
        drawSwoosh(c, start1[0] - 30, start1[1] - 10, -0.35, 70, a * 0.8);
      }
    }
  };
  // In the final act she stands on the near side of his arm, so draw her over him.
  if (t < 17.6) { drawGirlPart(); drawStrangerBody(c, sp); }
  else { drawStrangerBody(c, sp); drawGirlPart(); }

  // --- flight 2: low straight throw to his back, then catch ---
  const release2Pose = girlPose(T.release2 - 0.004);
  const start2 = girlHandPos(release2Pose, 'R');
  const hitPoint = [712, 784];
  if (t >= T.release2 && t < T.hit2) {
    const u = range(t, T.release2, T.hit2);
    const uu = Math.pow(u, 0.92);
    const p0 = start2, p1 = [560, 650], p2 = hitPoint;
    const [bx, by] = bez2(p0, p1, p2, uu);
    const s = lerp(0.74, 0.58, uu);
    const rot = -0.2 + uu * 6.4;
    for (let i = 1; i <= 3; i++) {
      const ut = clamp(uu - i * 0.07, 0, 1);
      const [tx, ty] = bez2(p0, p1, p2, ut);
      c.globalAlpha = 0.4 * (1 - i / 4) * Math.min(1, u * 5);
      dot(c, tx, ty, 4.5 - i * 0.4, '#FFFFFF');
    }
    c.globalAlpha = 1;
    drawValenok(c, bx, by, rot, s);
    if (u < 0.35) drawSwoosh(c, start2[0] - 16, start2[1] - 20, -0.3, 80, (1 - u / 0.35) * 0.9);
  }
  // caught boot (back view / turn) handled in world space
  if (t >= T.hit2 && sp.visible && (sp.back || t < T.turnBack0) && t < T.turnBack1) {
    const handW = strangerBackHandWorld(sp, 'R');
    let bx, by, rot, s = 0.74;
    if (t < T.catch2) {
      const u = seg(t, T.hit2, T.catch2, outCubic);
      bx = lerp(hitPoint[0], handW[0], u);
      by = lerp(hitPoint[1], handW[1], u) - Math.sin(u * Math.PI) * 26;
      rot = lerp(1.2, 2.95, u);
    } else {
      bx = handW[0]; by = handW[1] + 2;
      rot = 2.95 + (t > T.hit2 + 0.3 ? 0 : 0);
      // wobble on catch
      rot += Math.sin(seg(t, T.catch2, T.catch2 + 0.3) * Math.PI) * -0.25;
    }
    vBootAtHand(c, bx, by, rot, 0.78 * sp.s, 108);
    // catch pop lines
    if (t > T.catch2 && t < T.catch2 + 0.26) {
      const a = 1 - (t - T.catch2) / 0.26;
      c.save(); c.globalAlpha = a * 0.85; c.strokeStyle = '#FFF6DF'; c.lineWidth = 5; c.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const ang = -2.2 + i * 0.5;
        c.beginPath(); c.moveTo(handW[0] + Math.cos(ang) * 40, handW[1] + Math.sin(ang) * 40);
        c.lineTo(handW[0] + Math.cos(ang) * 64, handW[1] + Math.sin(ang) * 64); c.stroke();
      }
      c.restore();
    }
  }
  // front view boot handled inside drawStrangerBody via holdsBoot

  // --- breath puffs (subtle, periodic) ---
  drawBreathFor(c, gp, t, 0.4, gp.face);
  drawBreathFor(c, fp, t, 1.7, fp.face);
  if (sp.visible && !sp.back) drawBreathFor(c, sp, t + 1.2, 0.8, sp.face);

  // --- impact 1: БУМ! (behind fence, top right) ---
  if (t >= T.land1 && t < T.land1 + 1.15) {
    drawImpactBoom(c, t - T.land1);
  }
  // --- impact 2: ШЛЁП! on his back ---
  if (t >= T.hit2 && t < T.hit2 + 0.75) {
    drawImpactSlap(c, t - T.hit2);
    drawPuff(c, 704, 800, t - T.hit2, 8, 0.55, 90, 34, '#FFFFFF');
    drawPuff(c, 706, 838, t - T.hit2, 6, 0.45, 60, 26, '#EDF4FA');
  }
  // --- dust/snow from fence impact 1 ---
  if (t >= T.land1 && t < T.land1 + 0.7) {
    drawPuff(c, 890, 670, t - T.land1, 7, 0.5, 80, 30, '#FFFFFF');
    // trash-can clatter arcs
    const a = 1 - (t - T.land1) / 0.7;
    c.save(); c.globalAlpha = a * 0.8; c.strokeStyle = '#FFF4D8'; c.lineWidth = 5; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      c.beginPath(); c.arc(905, 720, 66 + i * 24, -2.5 + i * 0.1, -1.5 + i * 0.1); c.stroke();
    }
    c.restore();
  }

  // --- gate creak lines while opening ---
  if (t > T.gate0 && t < T.gate1 + 0.1) {
    const a = Math.sin(range(t, T.gate0, T.gate1 + 0.1) * Math.PI) * 0.7;
    c.save(); c.globalAlpha = a; c.strokeStyle = '#F6EFE0'; c.lineWidth = 4; c.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      c.beginPath(); c.arc(552, 700 + i * 100, 44 + i * 10, -0.9, -0.2); c.stroke();
    }
    c.restore();
  }

  // --- idea twinkle + hearts ---
  if (t > T.idea + 0.02 && t < T.idea + 0.55) {
    const u = (t - T.idea) / 0.55, a = Math.sin(u * Math.PI);
    star4(c, gp.x + 66, gp.y - 490, 22 + 10 * Math.sin(u * Math.PI * 2), `rgba(255,220,120,${a})`, u * 2);
    star4(c, gp.x + 90, gp.y - 520, 10, `rgba(255,255,255,${a})`, 0.4);
    star4(c, gp.x + 46, gp.y - 520, 7, `rgba(255,255,255,${a * 0.8})`, 0.9);
  }
  if (t > T.l04 - 0.05 && t < 17.5) {
    drawHearts(c, t);
  }
  // --- sign sparkle when it pops (16.5–16.95) ---
  if (t > T.sign0 && t < T.sign1 + 0.35) {
    const u = range(t, T.sign0, T.sign1 + 0.35);
    const a = Math.sin(u * Math.PI) * 0.9;
    const sx = 150, sy = 900;
    star4(c, sx - 118, sy - 54, 12, `rgba(255,235,160,${a})`, 0.3 + u);
    star4(c, sx + 128, sy - 50, 9, `rgba(255,235,160,${a})`, u * 2);
    star4(c, sx + 112, sy - 84, 7, `rgba(255,255,255,${a})`, 0.7);
  }
}

function strangerBackHandWorld(p, which) {
  // compute hand world position for back-view stranger
  const and = which === 'R' ? p.armR : p.armL;
  const sx = which === 'R' ? 58 : -58, sy = -334;
  const pt = armPts(sx, sy, and[0], and[1]);
  const lx = pt.hx, ly = pt.hy;
  const c0 = Math.cos(p.lean || 0), s0 = Math.sin(p.lean || 0);
  const rx = lx * c0 - (ly + 170) * s0, ry = lx * s0 + (ly + 170) * c0 - 170;
  return [p.x + rx * p.s, p.y + (p.bob || 0) + ry * p.s];
}

function drawBreathFor(c, p, t, phase, face) {
  if (!p || p.face === undefined) return;
  const period = 3.1, local = ((t + phase) % period + period) % period;
  const dur = 1.1;
  if (local > dur) return;
  const u = local / dur;
  // mouth world position
  const mouthLocal = [36, -356];
  const lx = mouthLocal[0] * face, ly = mouthLocal[1];
  const c0 = Math.cos(p.lean || 0), s0 = Math.sin(p.lean || 0);
  const rx = lx * c0 - (ly + 165) * s0, ry = lx * s0 + (ly + 165) * c0 - 165;
  const mx = p.x + rx * p.s, my = p.y + (p.bob || 0) + ry * p.s;
  c.save();
  const a = Math.sin(Math.min(1, u * 2.2) * Math.PI) * 0.42 * (1 - u * 0.6);
  for (let i = 0; i < 3; i++) {
    const v = clamp(u * 1.2 - i * 0.14);
    if (v <= 0) continue;
    const px = mx + face * (10 + v * 34 + i * 5);
    const py = my - v * (16 + i * 8) + Math.sin(v * 6 + i) * 3;
    dot(c, px, py, (5 + v * 13 - i * 1.5), `rgba(255,255,255,${a * (1 - i * 0.2)})`);
  }
  c.restore();
}

function drawPuff(c, x, y, dt, n, dur, spread, rise, col) {
  if (dt < 0 || dt > dur) return;
  const u = dt / dur;
  c.save();
  for (let i = 0; i < n; i++) {
    const ang = -Math.PI * 0.5 + (i - (n - 1) / 2) * 0.42;
    const d = spread * outCubic(u) * (0.55 + 0.45 * ((i * 37) % 10) / 10);
    const px = x + Math.cos(ang) * d;
    const py = y + Math.sin(ang) * d * 0.75 - rise * u;
    const r = lerp(10, 30 + i * 3, u);
    c.globalAlpha = Math.sin(Math.min(1, u * 1.15) * Math.PI) * 0.62;
    ell(c, px, py, r, r * 0.86, (i - n / 2) * 0.2, col);
  }
  c.restore();
}

function drawImpactBoom(c, dt) {
  const u = dt / 1.15;
  const pop = outBack(clamp(dt / 0.18));
  const fade = 1 - seg(dt, 0.78, 1.15);
  const alpha = clamp(pop) * fade;
  if (alpha <= 0.01) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(872, 738);
  c.rotate(-0.15 + Math.sin(dt * 14) * 0.02 * (1 - clamp(u * 3)));
  c.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
  burst(c, 0, -6, 138, 12, 0.62, '#FFF3D9', '#B6322C', 9, 0.1);
  burst(c, 0, -6, 102, 12, 0.68, '#FFD05C', null, 0, 0.1);
  c.font = '700 104px "PT Sans Narrow", "Arial Narrow", sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.strokeStyle = '#8F2723'; c.lineWidth = 18;
  c.strokeText('БУМ!', 0, -8);
  c.fillStyle = '#FFF7E4';
  c.fillText('БУМ!', 0, -8);
  c.restore();
}
function drawImpactSlap(c, dt) {
  const pop = outBack(clamp(dt / 0.14));
  const fade = 1 - seg(dt, 0.4, 0.72);
  const alpha = clamp(pop) * fade;
  if (alpha <= 0.01) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(832, 716);
  c.rotate(0.16);
  c.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
  burst(c, 0, 0, 96, 10, 0.58, '#FFF6E6', '#B6322C', 8, 0.3);
  c.font = '700 80px "PT Sans Narrow", "Arial Narrow", sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.strokeStyle = '#8F2723'; c.lineWidth = 15;
  c.strokeText('ШЛЁП!', 0, 0);
  c.fillStyle = '#FFE08A';
  c.fillText('ШЛЁП!', 0, 0);
  c.restore();
}
const HEARTS = [
  [452, 962, 0.0, 1.35], [498, 990, 0.12, 1.15], [418, 924, 0.26, 1.0], [528, 936, 0.42, 0.9], [472, 898, 0.6, 0.8]
];
function drawHearts(c, t) {
  for (const [x, y, del, sc] of HEARTS) {
    const dt = t - (T.l04 - 0.03 + del);
    if (dt < 0 || dt > 2.4) continue;
    const u = dt / 2.4;
    const a = Math.sin(clamp(u * 1.1) * Math.PI) * 0.95;
    const px = x + Math.sin(dt * 2.3 + x) * 14;
    const py = y - dt * 36;
    const size = sc * (0.9 + 0.25 * Math.sin(clamp(dt * 4) * Math.PI)) * (1 + u * 0.15);
    heart(c, px, py, size * 1.9, `rgba(244,112,104,${a})`);
    heart(c, px - 2, py - 2, size * 0.9, `rgba(255,220,210,${a * 0.8})`);
  }
  // small angel sparkles at 15.4-16.4
  for (let i = 0; i < 4; i++) {
    const dt = t - (T.l04 + 0.25 + i * 0.16);
    if (dt < 0 || dt > 0.8) continue;
    const a = Math.sin(dt / 0.8 * Math.PI) * 0.9;
    star4(c, 250 + i * 62 + Math.sin(i * 3) * 14, 980 - i * 22 - dt * 34, 9 + (i % 2) * 4, `rgba(255,240,190,${a})`, dt * 2 + i);
  }
}

/* =====================================================================
 *  SCREEN-SPACE OVERLAYS: title, captions, end card
 * ===================================================================== */
const CAPTIONS = [
  { t0: 5.15, dur: 0.379, text: 'Ой!', color: '#F2B544' },
  { t0: 8.35, dur: 0.559, text: 'Ваш?', color: '#F2B544' },
  { t0: 13.50, dur: 1.156, text: 'Вы это нарочно?', color: '#F2B544' },
  { t0: 14.95, dur: 0.662, text: 'Суженый!', color: '#F07A63' },
  { t0: 16.05, dur: 0.464, text: 'Я?', color: '#F2B544' },
  { t0: 21.45, dur: 1.045, text: 'Я же говорила!', color: '#A58AD6' }
];

function drawSpaced(c, text, x, y, spacing) {
  // draw text centered with per-char spacing
  c.save();
  c.textAlign = 'left';
  let total = 0;
  const ws = [];
  for (const ch of text) { const w = c.measureText(ch).width; ws.push(w); total += w + spacing; }
  total -= spacing;
  let cx = x - total / 2;
  let i = 0;
  for (const ch of text) { c.fillText(ch, cx, y); cx += ws[i++] + spacing; }
  c.restore();
}

function drawPaperCard(c, cx, cy, w, h, rot, drawContent, alpha, dy = 0) {
  if (alpha <= 0.001) return;
  c.save();
  c.globalAlpha = alpha;
  c.translate(cx, cy + dy);
  c.rotate(rot);
  // shadow
  c.save();
  c.shadowColor = 'rgba(22,38,58,0.42)'; c.shadowBlur = 36; c.shadowOffsetY = 18;
  rr(c, -w / 2, -h / 2, w, h, 26); c.fillStyle = '#F6EDDA'; c.fill();
  c.restore();
  // paper edge / inner frame
  rr(c, -w / 2 + 16, -h / 2 + 16, w - 32, h - 32, 16);
  c.strokeStyle = 'rgba(35,54,74,0.22)'; c.lineWidth = 3; c.stroke();
  // subtle paper fibres
  const rnd = mulberry32(808);
  for (let i = 0; i < 46; i++) {
    c.globalAlpha = alpha * 0.06;
    c.fillStyle = i % 2 ? '#8A7A62' : '#FFFFFF';
    c.beginPath(); c.arc(-w / 2 + 24 + rnd() * (w - 48), -h / 2 + 20 + rnd() * (h - 40), 1.5 + rnd() * 3, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = alpha;
  drawContent(c, w, h);
  c.restore();
}

function drawTitleCard(c, t) {
  const aIn = seg(t, T.titleIn, T.titleFull, smooth);
  const aOut = 1 - seg(t, T.titleOut0, T.titleOut1, smooth);
  const a = aIn * aOut;
  if (a <= 0.001) return;
  const dy = lerp(-26, 0, outCubic(range(t, T.titleIn, T.titleFull))) - 14 * (1 - aOut);
  drawPaperCard(c, 540, 430, 820, 452, -0.012, (cc, w, h) => {
    cc.textAlign = 'center'; cc.textBaseline = 'middle';
    // small top date
    cc.fillStyle = '#B5382F';
    cc.font = '700 38px "PT Sans Narrow", "Arial Narrow", sans-serif';
    drawSpaced(cc, '1 ЯНВАРЯ  ·  10:00', 0, -h / 2 + 62, 5);
    // thin rule
    cc.strokeStyle = 'rgba(35,54,74,0.35)'; cc.lineWidth = 3;
    cc.beginPath(); cc.moveTo(-250, -h / 2 + 92); cc.lineTo(250, -h / 2 + 92); cc.stroke();
    // main title
    cc.fillStyle = '#23364A';
    cc.font = '700 116px "PT Sans Narrow", "Arial Narrow", sans-serif';
    cc.fillText('ГАДАНИЕ', 0, -h / 2 + 164);
    cc.fillText('НА ВАЛЕНКЕ', 0, -h / 2 + 272);
    // subtitle
    cc.fillStyle = '#8C3A32';
    cc.font = '700 38px "PT Sans Narrow", "Arial Narrow", sans-serif';
    cc.fillText('Куда валенок — туда и суженый.', 0, -h / 2 + 364);
    cc.fillStyle = 'rgba(35,54,74,0.55)';
    cc.font = '700 28px "PT Mono", monospace';
    drawSpaced(cc, '· СТАРИННОЕ ГАДАНИЕ ·', 0, -h / 2 + 414, 3);
  }, a, dy);
}

function drawEndCard(c, t) {
  const aIn = seg(t, T.endCard0, T.endCard1, smooth);
  if (aIn <= 0.001) return;
  const dy = lerp(30, 0, outCubic(range(t, T.endCard0, T.endCard1)));
  drawPaperCard(c, 540, 448, 820, 420, 0.01, (cc, w, h) => {
    cc.textAlign = 'center'; cc.textBaseline = 'middle';
    cc.fillStyle = '#B5382F';
    cc.font = '700 38px "PT Sans Narrow", "Arial Narrow", sans-serif';
    drawSpaced(cc, '1 ЯНВАРЯ', 0, -h / 2 + 62, 6);
    cc.strokeStyle = 'rgba(35,54,74,0.35)'; cc.lineWidth = 3;
    cc.beginPath(); cc.moveTo(-250, -h / 2 + 92); cc.lineTo(250, -h / 2 + 92); cc.stroke();
    cc.fillStyle = '#23364A';
    cc.font = '700 92px "PT Sans Narrow", "Arial Narrow", sans-serif';
    cc.fillText('КУДА ВАЛЕНОК —', 0, -h / 2 + 160);
    cc.fillText('ТУДА И СУЖЕНЫЙ.', 0, -h / 2 + 252);
    cc.fillStyle = 'rgba(35,54,74,0.55)';
    cc.font = '700 28px "PT Mono", monospace';
    drawSpaced(cc, '· СТАРИННОЕ ГАДАНИЕ ·', -175, -h / 2 + 350, 2.4);
  }, aIn, dy);
  // red rubber stamp «СРАБОТАЛО» appearing at T.stamp
  const st = t - T.stamp;
  if (st > 0) {
    const pop = outBack(clamp(st / 0.16), 2.4);
    const settle = 1 - clamp(st / 0.25);
    const sa = clamp(st / 0.08);
    c.save();
    c.globalAlpha = sa;
    c.translate(706, 610);
    c.rotate(-0.16 + Math.sin(st * 28) * 0.02 * settle);
    c.scale(1.65 - 0.65 * pop + 0.05 * Math.sin(clamp(st / 0.3) * Math.PI), 1.65 - 0.65 * pop);
    // stamp frame
    c.fillStyle = 'rgba(246,237,218,0.86)';
    rr(c, -164, -52, 328, 104, 12); c.fill();
    c.strokeStyle = '#BE3B31'; c.lineWidth = 8;
    rr(c, -158, -46, 316, 92, 8); c.stroke();
    c.strokeStyle = 'rgba(190,59,49,0.55)'; c.lineWidth = 3;
    rr(c, -146, -34, 292, 68, 5); c.stroke();
    c.fillStyle = '#BE3B31';
    c.font = '700 64px "PT Sans Narrow", "Arial Narrow", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('СРАБОТАЛО', 0, 3);
    c.restore();
  }
}

function drawCaptions(c, t) {
  for (const cap of CAPTIONS) {
    const t0 = cap.t0, t1 = cap.t0 + cap.dur;
    const aIn = seg(t, t0 - 0.06, t0 + 0.08, smooth);
    const aOut = 1 - seg(t, t1 - 0.02, t1 + 0.13, smooth);
    const a = aIn * aOut;
    if (a <= 0.004) continue;
    c.save();
    c.globalAlpha = a;
    c.font = '700 46px "PT Sans Narrow", "Arial Narrow", sans-serif';
    c.textBaseline = 'middle';
    const tw = c.measureText(cap.text).width;
    const pw = clamp(tw + 150, 340, 900);
    const ph = 98, px = 540 - pw / 2, py = 1478;
    // pill (chamfered)
    const cut = 18;
    c.beginPath();
    c.moveTo(px + cut, py); c.lineTo(px + pw - cut, py); c.lineTo(px + pw, py + cut);
    c.lineTo(px + pw, py + ph - cut); c.lineTo(px + pw - cut, py + ph); c.lineTo(px + cut, py + ph);
    c.lineTo(px, py + ph - cut); c.lineTo(px, py + cut); c.closePath();
    c.fillStyle = 'rgba(17,27,40,0.86)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2; c.stroke();
    // accent bar
    rr(c, px + 26, py + 22, 10, ph - 44, 5); c.fillStyle = cap.color; c.fill();
    // text
    c.fillStyle = '#F7F2E8'; c.textAlign = 'center';
    c.fillText(cap.text, 540 + 12, py + ph / 2 + 3);
    c.restore();
  }
}

function drawOverlays(c, t) {
  drawTitleCard(c, t);
  drawCaptions(c, t);
  drawEndCard(c, t);
}

window.FILM_DURATION = DUR;
window.FILM_FPS = FPS;

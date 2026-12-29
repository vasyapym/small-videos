/* «Вы проспали.» — 004-overslept
 * 30.0 s · 1080×1920 · 30 fps · 900 frames
 * Deterministic 2D canvas film (no external assets). window.renderAt(t) draws film time t (seconds).
 */
'use strict';

const W = 1080, H = 1920, FPS = 30, DUR = 30.0, SEED = 20270101;
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');

/* ================= math & helpers ================= */
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const mod = (a, n) => ((a % n) + n) % n;

const EASE = {
  hold: u => (u >= 1 ? 1 : 0),
  linear: u => u,
  inOutSine: u => 0.5 - 0.5 * Math.cos(Math.PI * u),
  inQuad: u => u * u,
  outQuad: u => 1 - (1 - u) * (1 - u),
  inCubic: u => u * u * u,
  outCubic: u => 1 - Math.pow(1 - u, 3),
  inOutCubic: u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  outBack: u => { const p = u - 1; return 1 + 2.70158 * p * p * p + 1.70158 * p * p; },
  outBackSoft: u => { const p = u - 1; return 1 + 1.90 * p * p * p + 0.90 * p * p; },
  jump: u => u,
};
function ease(name, u) { const f = EASE[name] || EASE.linear; return f(clamp(u)); }
const easeU = (name, t, t0, dur) => (dur <= 0 ? (t >= t0 ? 1 : 0) : ease(name, (t - t0) / dur));

/* MOVE table: [t0,dur,ease,...values]; row starts at t0 from the current pose, reaches target at t0+dur, then holds. */
function evalMove(rows, t) {
  let i = rows.length - 1;
  while (i > 0 && rows[i][0] > t) i--;
  const cur = rows[i];
  const tgt = cur.slice(3);
  if (t >= cur[0] + cur[1] || cur[1] <= 0) return tgt.slice();
  const prev = (i > 0 ? rows[i - 1] : cur).slice(3);
  const u = ease(cur[2], (t - cur[0]) / cur[1]);
  const out = new Array(tgt.length);
  for (let j = 0; j < tgt.length; j++) {
    const a = prev[j], b = tgt[j];
    out[j] = (typeof a === 'number' && typeof b === 'number') ? a + (b - a) * u : (u < 1 ? a : b);
  }
  return out;
}
/* KEY table (camera): row is the state reached at t; interpolate from previous row with the arriving row's ease. */
function evalKey(rows, t) {
  const n = rows[0].length - 1; // last col is ease string
  if (t <= rows[0][0]) return rows[0].slice(1, 1 + n);
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], p = rows[i - 1];
    if (t <= r[0]) {
      const u = ease(r[r.length - 1], (t - p[0]) / (r[0] - p[0]));
      const out = new Array(n);
      for (let j = 0; j < n; j++) out[j] = lerp(p[1 + j], r[1 + j], u);
      return out;
    }
  }
  return rows[rows.length - 1].slice(1, 1 + n);
}

/* ================= seeded hash (motion.txt) ================= */
function m32(a) {
  a = (a + 0x6D2B79F5) >>> 0;
  let q = Math.imul(a ^ (a >>> 15), 1 | a);
  q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
  return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
}
function HS(i, c) { return m32((SEED + Math.imul(i | 0, 7919) + Math.imul(c | 0, 104729)) >>> 0); }
function rng(seed) { let a = seed >>> 0; return () => m32(a++); }
const BASE = { confetti: 0, streamer: 1000, moundTile: 2000, bokeh: 4000, dust: 5000, grain: 10000, wobble: 300000 };

/* ================= colour helpers ================= */
const hexCache = {};
function hexToRgb(h) {
  if (hexCache[h]) return hexCache[h];
  const s = h.replace('#', '');
  const v = [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  hexCache[h] = v; return v;
}
function rgba(h, a = 1) { const c = hexToRgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }
function mixHex(h1, h2, u) {
  const a = hexToRgb(h1), b = hexToRgb(h2);
  const c = [0, 1, 2].map(i => Math.round(lerp(a[i], b[i], u)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/* ================= palette ================= */
const C = {
  ink: '#1C1F26', inkSoft: '#3A3438', white: '#FFFFFF', paper: '#FFF6E3', cream: '#F4E2BF',
  wall: '#7E3440', wallPattern: '#97484F', wallDark: '#5A2430', trim: '#E9D2A8',
  floor: '#B9794A', floorDark: '#8A5234', floorLine: '#6F3F2A', rug: '#245A4C', rugTrim: '#E8CF9C',
  sofa: '#C4803A', sofaDark: '#965A28', sofaLight: '#DDA05A', tree: '#2E7D4F', treeDark: '#1D5539', treeLight: '#4B9B62',
  wood: '#7A452B', woodLight: '#A86A40', lamp: '#FFD28A', amber: '#FFB547',
  hall: '#8ED6E6', hallDark: '#4E9DB6', hallFloor: '#6FB4C6', glow: '#BDF3FF',
  yellow: '#FFC91F', yellowDark: '#DE9A10', yellowLight: '#FFE27A', beanie: '#2B3040', trousers: '#3B4254',
  boot: '#262932', cover: '#1FA4FF', coverLight: '#8AD6FF', coskin: '#E8B58E', coskinDark: '#C98C69',
  sweater: '#E5483D', sweaterDark: '#B32F30', deer: '#FFF0D2', pants: '#8B909C', pantsDark: '#696E7B',
  ciskin: '#F0BC96', ciskinDark: '#D08F6E', hair: '#5A3B2C', stubble: '#B9896F', slipperL: '#3D7EC2', slipperR: '#8C5736',
  blanket: '#5C8F86', blanketTrim: '#F0D9A8',
  fur: '#F08A32', furDark: '#BF5F1D', muzzle: '#FFF0DC', cateye: '#CFE36A', catnose: '#E77B7B',
  screen: '#173A4A', screenLight: '#5FC9DC', cardigan: '#6B8296', blouse: '#F1F3EE', clskin: '#E9BFA3', clhair: '#4A3A3C',
  kraft: '#C99A62', kraftDark: '#9B6D3F', kraftLight: '#E2BC86', gold: '#F2B632', goldDark: '#B87A16', goldLight: '#FFE79A',
  cord: '#E22D3B', enamel: '#FFF8E8', enamelRim: '#3672B8', salad: '#F3E7B5', pea: '#6DAA3F', carrot: '#F28A36', ham: '#F2A0A0',
  broom: '#FF72AE', broomDark: '#D74789', tangerine: '#FF8A1F', leaf: '#3E8C45',
  stampRed: '#C81E35', stampGreen: '#16834A', badgeRed: '#DE2F3E', starEmpty: '#E2DCD0', clockText: '#FFD07A', clockBack: '#241A20',
};
const CONFETTI = ['#F4E2BF', '#F2B632', '#FF6F61', '#27A79A', '#F7B7CB', '#1FA4FF', '#8BC34A', '#A66BD4'];
const SW_CHAR = 7, SW_PROP = 6, SW_SET = 4, SW_DET = 3;

/* ================= fonts ================= */
const FONT = {
  narrow: px => `700 ${px}px "PT Sans Narrow"`,
  mono: px => `700 ${px}px "PT Mono"`,
  black: px => `900 ${px}px "Arial Black"`,
};
/* fit text: widest line within maxW, not below min; returns px */
function fitPx(c, lines, fontName, px, minPx, maxW, tr = 0) {
  if (!Array.isArray(lines)) lines = [lines];
  let p = px;
  for (; p >= minPx; p--) {
    c.font = FONT[fontName](p);
    c.letterSpacing = tr + 'px';
    let w = 0;
    for (const l of lines) w = Math.max(w, c.measureText(l).width);
    if (w <= maxW) { c.letterSpacing = '0px'; return p; }
  }
  c.letterSpacing = '0px';
  return minPx;
}
/* text with optional stroke */
function txt(c, s, x, y, fontName, px, color, opt = {}) {
  c.save();
  c.font = FONT[fontName](px);
  c.textAlign = opt.align || 'center';
  c.textBaseline = opt.baseline || 'middle';
  if (opt.tr) c.letterSpacing = opt.tr + 'px';
  if (opt.stroke) {
    c.lineJoin = opt.join || 'round'; c.lineCap = 'round';
    c.strokeStyle = opt.stroke; c.lineWidth = opt.strokeW || 6;
    c.strokeText(s, x, y);
  }
  c.fillStyle = color;
  c.fillText(s, x, y);
  c.restore();
}

/* ================= path helpers ================= */
function rr(c, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r);
  c.closePath();
}
function rrTop(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h); c.lineTo(x, y + h);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r);
  c.closePath();
}
function ell(c, x, y, rx, ry, rot = 0) {
  c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, TAU);
}
function poly(c, pts, close = true) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  if (close) c.closePath();
}
function smoothPoly(c, pts, close = true) {
  // quadratic smoothing through midpoints
  const n = pts.length;
  if (n < 3) { poly(c, pts, close); return; }
  if (close) {
    const m0 = [(pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2];
    c.beginPath(); c.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    c.closePath();
  } else {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    c.lineTo(pts[n - 1][0], pts[n - 1][1]);
  }
}
/* fixed seed wobble per part+point, <= amp px, constant in time */
function wob(name, i, amp = 1.5, ch = 0) {
  let hsh = 0; for (let k = 0; k < name.length; k++) hsh = (hsh * 31 + name.charCodeAt(k)) & 0xffff;
  const v = HS(BASE.wobble + hsh % 50000 + i * 17, ch + 1);
  return (v - 0.5) * 2 * amp;
}
function wobPts(name, pts, amp = 1.5) {
  return pts.map((p, i) => [p[0] + wob(name, i, amp, 0), p[1] + wob(name, i, amp, 1)]);
}
function starPath(c, cx, cy, R, r, n = 5, rot = -Math.PI / 2) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? R : r;
    const a = rot + i * Math.PI / n;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.closePath();
}
/* fill + ink stroke + optional cel shade (multiply) via clip callback */
function fillStroke(c, fill, sw, stroke = C.ink) {
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (sw > 0) { c.strokeStyle = stroke; c.lineWidth = sw; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
}
/* multiply darkening clipped to current path */
function celShade(c, pathFn, shadeFn, alpha = 0.5, col = '#5B3350') {
  c.save();
  pathFn(); c.clip();
  c.globalCompositeOperation = 'multiply';
  c.globalAlpha *= alpha;
  c.fillStyle = col; shadeFn();
  c.restore();
}
function rrectPath(c, x, y, w, h, r) { rr(c, x, y, w, h, r); }

/* glyphs drawn as vector paths (never font glyphs) */
function glyphCheck(c, x, y, s = 1, color = C.ink, sw = 9) {
  c.save();
  c.translate(x, y); c.scale(s, s);
  c.beginPath(); c.moveTo(-18, 1); c.lineTo(-5, 15); c.lineTo(20, -18);
  c.strokeStyle = color; c.lineWidth = sw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
  c.restore();
}
function glyphStar(c, x, y, R, fill, stroke = C.ink, sw = 5) {
  starPath(c, x, y, R, R * 0.46, 5);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (sw > 0) { c.strokeStyle = stroke; c.lineWidth = sw; c.lineJoin = 'round'; c.stroke(); }
}
function glyphRuble(c, x, y, s = 1, color = C.stampRed, sw = 8) {
  c.save();
  c.translate(x, y); c.scale(s, s);
  c.strokeStyle = color; c.lineWidth = sw; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(-12, 25); c.lineTo(-12, -23);
  c.moveTo(-12, -23); c.lineTo(6, -23);
  c.bezierCurveTo(28, -23, 28, 5, 6, 5);
  c.lineTo(-20, 5);
  c.moveTo(-20, 14); c.lineTo(11, 14);
  c.stroke();
  c.restore();
}

/* offscreen canvas helper */
let _dpr = 1;
function mkCanvas(w, h) { const cv = document.createElement('canvas'); cv.width = Math.ceil(w); cv.height = Math.ceil(h); return cv; }

/* ================= timeline tables ================= */
const T_LOCK = 29.60;

const CAMERA_KEYS = [
  [0.00, 540, 960, 1.00, 0, 'hold'],
  [1.80, 540, 960, 1.00, 0, 'linear'],
  [5.25, 540, 960, 1.02, 0, 'inOutSine'],
  [6.05, 530, 945, 1.10, 0, 'inOutCubic'],
  [8.95, 530, 945, 1.10, 0, 'linear'],
  [9.60, 535, 945, 1.12, 0, 'inOutSine'],
  [11.15, 535, 945, 1.12, 0, 'linear'],
  [13.30, 540, 960, 1.00, 0, 'inOutCubic'],
  [15.60, 540, 960, 1.00, 0, 'linear'],
  [16.90, 545, 955, 1.03, 0, 'inOutSine'],
  [18.25, 550, 955, 1.05, 0, 'inOutSine'],
  [18.90, 550, 955, 1.05, 0, 'linear'],
  [19.35, 540, 960, 1.00, 0, 'outCubic'],
  [21.80, 540, 960, 1.00, 0, 'linear'],
  [22.70, 550, 965, 1.04, 0, 'inOutSine'],
  [24.00, 550, 965, 1.04, 0, 'linear'],
  [24.55, 540, 960, 1.00, 0, 'inOutSine'],
  [26.25, 540, 960, 1.00, 0, 'linear'],
  [27.10, 530, 950, 1.05, 0, 'inOutSine'],
  [28.40, 530, 950, 1.05, 0, 'linear'],
  [28.75, 540, 960, 1.00, 0, 'inOutCubic'],
  [30.00, 540, 960, 1.00, 0, 'linear'],
];

function cameraAt(t) {
  const k = evalKey(CAMERA_KEYS, t);
  const cam = { cx: k[0], cy: k[1], s: k[2], rot: k[3] * DEG, shx: 0, shy: 0, shrot: 0, mul: 1 };
  const u = t - 18.90;
  if (u >= 0 && u < 0.55) {
    const e = Math.exp(-u / 0.16);
    const fade = 1 - smooth((u - 0.45) / 0.10);
    cam.shx = 16 * e * Math.sin(TAU * 11 * u) * fade;
    cam.shy = 11 * e * Math.sin(TAU * 13 * u + 0.7) * fade;
    cam.shrot = 0.45 * e * Math.sin(TAU * 9 * u) * DEG * fade;
    cam.mul = 1 + 0.035 * Math.exp(-u / 0.14) * fade;
  }
  return cam;
}
function project(cam, x, y) {
  const s = cam.s * cam.mul;
  const dx = (x - cam.cx) * s, dy = (y - cam.cy) * s;
  const a = cam.rot + cam.shrot, cs = Math.cos(a), sn = Math.sin(a);
  return [540 + cam.shx + dx * cs - dy * sn, 960 + cam.shy + dx * sn + dy * cs];
}
function unproject(cam, sx, sy) {
  const s = cam.s * cam.mul;
  const a = cam.rot + cam.shrot, cs = Math.cos(a), sn = Math.sin(a);
  const dx = sx - 540 - cam.shx, dy = sy - 960 - cam.shy;
  return [cam.cx + (dx * cs + dy * sn) / s, cam.cy + (-dx * sn + dy * cs) / s];
}

/* ----- door ----- */
const DOOR_MOVES = [
  [0, 0, 'hold', 108],
  [28.42, 0.33, 'inCubic', 0],
];
function doorState(t) {
  let th = evalMove(DOOR_MOVES, t)[0];
  if (t >= 0.18 && t < 1.10) th += 2.2 * Math.exp(-(t - 0.18) / 0.22) * Math.sin(TAU * 3.2 * (t - 0.18));
  let fx = 0;
  if (t >= 28.75 && t < 28.93) fx = 3 * Math.exp(-(t - 28.75) / 0.04);
  return { th, fx };
}
function doorPoint(th, u, v) {
  const xf = 96 + 324 * Math.cos(th * DEG), flare = 46 * Math.sin(th * DEG);
  const A = [96, 540], B = [xf, 540 - flare], Cc = [xf, 1275 + flare], D = [96, 1275];
  const x = (1 - u) * (1 - v) * A[0] + u * (1 - v) * B[0] + u * v * Cc[0] + (1 - u) * v * D[0];
  const y = (1 - u) * (1 - v) * A[1] + u * (1 - v) * B[1] + u * v * Cc[1] + (1 - u) * v * D[1];
  return [x, y];
}

/* ----- tree swing ----- */
function treeSwing(t) {
  let sw = 0;
  if (t >= 15.80) { const u = t - 15.80; sw = 5 * Math.exp(-u / 0.35) * Math.sin(TAU * 2.1 * u); }
  if (t >= 18.90) { const u = t - 18.90; sw = 11 * Math.exp(-u / 0.65) * Math.sin(TAU * 1.7 * u); }
  if (t >= 28.80) { const u = t - 28.80; sw = 3 * Math.exp(-u / 0.20) * Math.sin(TAU * 2.5 * u); }
  return sw;
}
function starTilt(t) {
  // cat lands 15.80: tilt 12 deg over .18 s; returns when cat hops off at 28.80
  let k = easeU('outBackSoft', t, 15.80, 0.18);
  if (t > 28.80) k *= 1 - easeU('outCubic', t, 28.80, 0.30);
  return 12 * k;
}
const TREE = {
  pivot: [865, 1240], star: [860, 655], trunk: [846, 1160, 38, 100],
  tiers: [
    { top: [860, 680], left: [770, 830], right: [952, 830], sag: 16 },
    { top: [860, 750], left: [730, 930], right: [990, 930], sag: 20 },
    { top: [862, 835], left: [692, 1045], right: [1030, 1045], sag: 24 },
    { top: [865, 935], left: [660, 1180], right: [1070, 1180], sag: 26 },
  ],
};
const ORNAMENTS = [
  [828, 785, 14, '#FF6F61'], [892, 810, 12, '#F2B632'], [775, 900, 15, '#1FA4FF'], [858, 890, 14, '#F7B7CB'],
  [942, 905, 13, '#F2B632'], [738, 1010, 15, '#F2B632'], [820, 985, 14, '#27A79A'], [910, 1000, 16, '#FF6F61'],
  [985, 1018, 13, '#F4E2BF'], [770, 1120, 16, '#A66BD4'], [940, 1120, 16, '#F2B632'],
];
const GARLAND = { anchors: [[-60, 205], [210, 180], [510, 205], [790, 180], [1140, 205]], sag: 62, bulbs: 28, r: 9 };

/* ----- characters: moves ----- */
/* columns: t0,dur,ease,k,hipX,hipY,lean,headRot,hLx,hLy,hRx,hRy,fLx,fLy,fRx,fRy */
const COURIER_MOVES = [
  [0, 0, 'hold', 0.94, 365, 1052, 0, 0, 335, 905, 452, 925, 335, 1320, 398, 1320],
  [1.80, 0.25, 'inOutCubic', 1, 345, 1065, 0, 0, 318, 920, 430, 980, 310, 1350, 385, 1350],
  [2.05, 0.14, 'outCubic', 1, 330, 1110, 26, 8, 410, 1138, 438, 1140, 412, 1180, 345, 1350],
  [2.25, 0.07, 'outBack', 1, 330, 1105, 24, 6, 405, 1108, 442, 1110, 412, 1180, 345, 1350],
  [2.40, 0.19, 'inOutCubic', 1, 330, 1110, 26, 8, 410, 1138, 438, 1140, 300, 1350, 412, 1180],
  [2.65, 0.07, 'outBack', 1, 330, 1105, 24, 6, 405, 1108, 442, 1110, 300, 1350, 412, 1180],
  [2.82, 0.25, 'inOutCubic', 1, 335, 1065, 0, 0, 307, 985, 365, 1000, 300, 1350, 375, 1350],
  [5.23, 0.42, 'outCubic', 1, 262, 1065, 0, 4, 338, 940, 400, 1010, 225, 1350, 303, 1350],
  [8.98, 0.27, 'inOutCubic', 1, 285, 1065, 5, 5, 325, 1058, 410, 970, 240, 1350, 325, 1350],
  [9.35, 0.27, 'outBackSoft', 1, 285, 1065, 5, 5, 325, 1058, 574, 930, 240, 1350, 325, 1350],
  [10.68, 0.10, 'outCubic', 1, 285, 1065, 3, 3, 335, 1045, 574, 930, 240, 1350, 325, 1350],
  [11.12, 0.25, 'inOutCubic', 1, 285, 1065, 0, 8, 335, 1045, 440, 965, 240, 1350, 325, 1350],
  [13.72, 0.18, 'outCubic', 1, 262, 1065, 0, 3, 334, 955, 390, 1000, 225, 1350, 303, 1350],
  [14.28, 0.12, 'inOutSine', 1, 262, 1065, 0, -8, 200, 812, 390, 1000, 225, 1350, 303, 1350],
  [14.40, 0.22, 'linear', 1, 262, 1065, 0, -8, 40, 812, 390, 1000, 225, 1350, 303, 1350],
  [14.64, 0.26, 'inOutCubic', 1, 250, 1065, 0, 4, 190, 1040, 405, 1082, 210, 1350, 300, 1350],
  [16.55, 0.30, 'inOutSine', 1, 250, 1065, -3, 3, 137, 1092, 405, 1082, 210, 1350, 300, 1350],
  [18.86, 0.04, 'inCubic', 1, 250, 1065, -4, 3, 100, 1130, 405, 1082, 210, 1350, 300, 1350],
  [18.90, 0.10, 'outCubic', 1, 238, 1065, -6, 0, 105, 1120, 393, 1082, 198, 1350, 288, 1350],
  [19.20, 0.36, 'inOutSine', 1, 250, 1065, 0, 3, 180, 1080, 405, 1082, 210, 1350, 300, 1350],
  [20.05, 0.25, 'inOutCubic', 1, 250, 1065, 0, 4, 215, 960, 300, 1035, 210, 1350, 300, 1350],
  [21.77, 0.28, 'inOutCubic', 1, 395, 1065, 0, 5, 350, 1000, 500, 960, 350, 1350, 430, 1350],
  [22.05, 0.10, 'outCubic', 1, 395, 1065, 8, 9, 350, 1000, 555, 1055, 350, 1350, 430, 1350],
  [22.30, 0.24, 'inOutCubic', 1, 395, 1065, 2, 5, 370, 1000, 440, 1000, 350, 1350, 430, 1350],
  [22.72, 0.18, 'inCubic', 1, 420, 1065, 14, 10, 390, 1000, 650, 1060, 375, 1350, 460, 1350],
  [23.15, 0.28, 'inOutCubic', 1, 395, 1065, 0, 3, 360, 1010, 430, 1010, 350, 1350, 430, 1350],
  [24.15, 0.35, 'inOutCubic', 0.94, 340, 1052, 0, 3, 310, 985, 430, 860, 310, 1320, 380, 1320],
  [26.15, 0.24, 'inOutCubic', 0.94, 270, 1052, 0, 3, 345, 920, 400, 985, 240, 1320, 310, 1320],
  [28.25, 0.17, 'inOutCubic', 0.94, 250, 1052, 0, 0, 235, 930, 350, 950, 220, 1320, 290, 1320],
];
/* columns: t0,dur,ease,hipX,hipY,lean,headRot,headDx,headDy,hLx,hLy,hRx,hRy,fLx,fLy,fRx,fRy */
const CITIZEN_MOVES = [
  [0, 0, 'hold', 680, 1190, 2, -6, 0, -8, 615, 1110, 790, 1080, 640, 1385, 725, 1385],
  [1.80, 0.30, 'outCubic', 680, 1190, 0, -3, 0, 0, 622, 1130, 798, 1100, 640, 1385, 725, 1385],
  [3.98, 0.22, 'outBackSoft', 680, 1190, 5, -7, 0, 0, 652, 1060, 812, 1125, 640, 1385, 725, 1385],
  [4.42, 0.13, 'outCubic', 680, 1190, 2, -3, 0, 0, 652, 1060, 794, 1095, 640, 1385, 725, 1385],
  [4.55, 0.13, 'outBackSoft', 680, 1190, 5, -7, 0, 0, 652, 1060, 812, 1125, 640, 1385, 725, 1385],
  [5.25, 0.16, 'inCubic', 685, 1190, 4, -5, 0, 0, 622, 1120, 815, 1145, 645, 1385, 730, 1385],
  [5.46, 0.42, 'outBackSoft', 690, 1130, -2, -2, 0, -7, 612, 1110, 768, 1110, 650, 1385, 730, 1385],
  [5.90, 0.20, 'inOutSine', 690, 1140, 0, 0, 0, 0, 618, 1132, 762, 1132, 650, 1385, 730, 1385],
  [7.75, 0.23, 'outBackSoft', 690, 1142, -5, -8, 0, 3, 657, 1045, 690, 1044, 650, 1385, 730, 1385],
  [8.95, 0.25, 'outCubic', 690, 1140, 0, 0, 0, 0, 618, 1132, 762, 1132, 650, 1385, 730, 1385],
  [12.38, 0.45, 'inOutSine', 690, 1150, -3, 9, -5, 16, 625, 1140, 752, 1144, 650, 1385, 730, 1385],
  [14.60, 0.22, 'outBack', 705, 1140, 4, -4, 0, -5, 630, 1090, 785, 1090, 660, 1385, 745, 1385],
  [15.60, 0.15, 'inCubic', 735, 1160, 12, 3, 0, 0, 713, 1257, 917, 1257, 690, 1385, 775, 1385],
  [15.75, 0.25, 'outBackSoft', 750, 1150, 3, -3, 0, 0, 612, 1005, 818, 1005, 710, 1385, 790, 1385],
  [16.65, 0.30, 'inOutSine', 750, 1170, 2, 0, -15, 0, 612, 1005, 818, 1005, 710, 1385, 790, 1385],
  [18.90, 0.12, 'outCubic', 780, 1090, 18, 12, 0, -5, 656, 985, 864, 985, 720, 1300, 820, 1290],
  [19.02, 0.33, 'inCubic', 700, 1240, 2, -3, 0, 0, 597, 1115, 803, 1115, 650, 1385, 755, 1385],
  [19.35, 0.22, 'outBackSoft', 700, 1240, 0, 0, 0, 0, 597, 1115, 803, 1115, 650, 1385, 755, 1385],
  [21.80, 0.24, 'inOutCubic', 700, 1240, 0, -3, 0, 0, 545, 1070, 838, 1050, 650, 1385, 755, 1385],
  [22.15, 0.07, 'outCubic', 700, 1240, 0, -2, 0, 3, 545, 1080, 838, 1050, 650, 1385, 755, 1385],
  [22.22, 0.14, 'outCubic', 700, 1240, 0, 0, 0, 0, 545, 1070, 838, 1050, 650, 1385, 755, 1385],
  [22.90, 0.07, 'outCubic', 704, 1240, 2, 5, 6, 0, 545, 1070, 838, 1050, 650, 1385, 755, 1385],
  [22.97, 0.22, 'outBackSoft', 700, 1240, 0, 0, 0, 0, 545, 1070, 838, 1050, 650, 1385, 755, 1385],
  [29.03, 0.10, 'outCubic', 700, 1240, 0, 0, 0, 8, 545, 1072, 838, 1052, 650, 1385, 755, 1385],
];

/* ----- bowl / spoon / blanket ----- */
const BOWL_MOVES = [
  [0, 0, 'hold', 815, 1265, 0],
  [15.75, 0.25, 'outBackSoft', 715, 1005, -4],
  [16.65, 0.30, 'inOutSine', 715, 1005, -2],
  [18.90, 0.12, 'outCubic', 760, 985, 12],
  [19.02, 0.33, 'inCubic', 700, 1115, -3],
  [19.35, 0.20, 'outBackSoft', 700, 1115, 0],
  [21.80, 0.25, 'inOutCubic', 845, 1190, 5],
];
const SALAD_JIGGLE = [{ t: 3.30, A: 0.08, tau: 0.13, hz: 8 }, { t: 5.41, A: 0.06, tau: 0.12, hz: 8 }, { t: 19.35, A: 0.10, tau: 0.12, hz: 9 }];
function bowlAt(t) {
  const v = evalMove(BOWL_MOVES, t);
  // pose offset (within +-15 px): rest a little further right so the label reads past the receipt
  const dx = t > 21.80 ? 15 * smooth((t - 21.80) / 0.25) : 0;
  return { x: v[0] + dx, y: v[1], rot: v[2] };
}
function bowlLocalToWorld(b, lx, ly) {
  const a = b.rot * DEG, cs = Math.cos(a), sn = Math.sin(a);
  return [b.x + lx * cs - ly * sn, b.y + lx * sn + ly * cs];
}
function saladJiggle(t) {
  let k = 1;
  for (const j of SALAD_JIGGLE) {
    if (t >= j.t) k += j.A * Math.exp(-(t - j.t) / j.tau) * Math.sin(TAU * j.hz * (t - j.t));
  }
  // 1 px tremble during the B09 stillness 18.30..18.86
  if (t >= 18.30 && t < 18.86) k += 0.012 * Math.sin(TAU * 9 * (t - 18.30));
  return k;
}

/* ----- cat ----- */
const CAT_TRACK = [
  [0, 0, 'hold', 545, 1086, 'arch'], [3.95, 0.30, 'outCubic', 545, 1086, 'peek'], [5.25, 0.35, 'inOutSine', 538, 1086, 'peek'],
  [15.20, 0.16, 'outCubic', 538, 1086, 'crouch'], [15.38, 0.42, 'jump', 860, 632, 'leap'], [15.80, 0, 'hold', 860, 632, 'star'],
  [18.90, 0, 'hold', 860, 632, 'surf'], [21.80, 0.35, 'outCubic', 860, 632, 'star'], [28.80, 0.25, 'jump', 700, 872, 'leap'],
  [29.05, 0, 'hold', 700, 878, 'curl'],
];
function catAt(t) {
  // returns {x,y,pose,face,jumpU}
  let i = 0;
  for (let k = 0; k < CAT_TRACK.length; k++) if (CAT_TRACK[k][0] <= t) i = k;
  const cur = CAT_TRACK[i], prev = CAT_TRACK[Math.max(0, i - 1)];
  const p0 = prev.slice(3), p1 = cur.slice(3);
  const u = cur[1] > 0 ? clamp((t - cur[0]) / cur[1]) : 1;
  const e = ease(cur[2] === 'jump' ? 'linear' : cur[2], u);
  const x = lerp(p0[0], p1[0], e), y = lerp(p0[1], p1[1], e);
  let face = 1, pose = p1[2], poseT = t - cur[0], yy = y;
  if (cur[2] === 'jump' && t >= cur[0] && t < cur[0] + cur[1]) {
    const A = cur[0] < 20 ? 105 : 85;
    yy = y - A * 4 * u * (1 - u);
    pose = cur[0] < 20 ? 'leap' : 'leap';
    face = cur[0] < 20 ? 1 : -1;
  } else {
    face = (cur[0] >= 28.8) ? -1 : 1;
    poseT = 1;
  }
  return { x, y: yy, sy: y, pose, prevPose: p0[2], poseT, face, jump: cur[2] === 'jump' ? u : -1, moveT: t - cur[0] };
}

/* ----- tablet / clipboard / frame ----- */
/* [t0,dur,x,y,scale,rot,visible] */
const TABLET_MOVES = [
  [0, 0, 'hold', 280, 1010, 0.60, 0, 0],
  [5.23, 0.35, 'inOutCubic', 455, 860, 1, 0, 1],
  [8.98, 0.27, 'inOutCubic', 385, 985, 0.72, 2, 1],
  [10.68, 0.12, 'inOutCubic', 285, 915, 0.48, 0, 1],
  [13.72, 0.18, 'inOutCubic', 440, 880, 0.85, 0, 1],
  [14.75, 0.18, 'inOutCubic', 250, 905, 0.48, 0, 1],
  [21.77, 0.28, 'inOutCubic', 395, 905, 0.48, 0, 1],
  [22.72, 0.18, 'inOutCubic', 445, 905, 0.48, 8, 1],
  [23.15, 0.28, 'inOutCubic', 395, 905, 0.48, 0, 1],
  [24.15, 0.35, 'inOutCubic', 340, 895, 0.45, 0, 1],
  [26.15, 0.24, 'inOutCubic', 450, 850, 0.92, 0, 1],
  [28.25, 0.17, 'inOutCubic', 270, 900, 0.70, 0, 1],
];
const CLIPBOARD_MOVES = [
  [0, 0, 'hold', 462, 900, 1, -5, 1],
  [1.80, 0.24, 'inOutCubic', 375, 1020, 0.65, -8, 1],
  [2.04, 0, 'hold', 375, 1020, 0.65, -8, 0],
  [10.72, 0.13, 'outCubic', 400, 1010, 1.5, -3, 1],
  [13.67, 0.13, 'inOutCubic', 330, 1060, 0.65, -6, 1],
  [13.80, 0, 'hold', 330, 1060, 0.65, -6, 0],
];
const PHOTO_MOVES = [
  [9.12, 0.15, 'outCubic', 340, 1010, 0.45, -14],
  [9.35, 0.27, 'outBackSoft', 690, 848, 1, 0],
  [11.12, 0.23, 'inCubic', 270, 1120, 0.45, -18],
];
const POPPER_MOVES = [
  [14.55, 0, 'hold', 85, 970, -86, 1],
  [14.64, 0.26, 'inOutCubic', 175, 1060, -16, 1],
  [18.90, 0.10, 'outCubic', 145, 1065, -19, 1],
  [19.10, 0.25, 'outCubic', 175, 1060, -16, 1],
  [20.05, 0.25, 'inOutCubic', 82, 930, -86, 1],
  [20.30, 0, 'hold', 82, 930, -86, 0],
];
const POPPER_LOCKS = [[0, 14.95], [1, 15.25], [2, 15.55]];
const BROOM_MOVES = [
  [21.77, 0, 'hold', 500, 960, -12],
  [22.05, 0.10, 'outCubic', 555, 1055, -8],
  [22.15, 0.10, 'outCubic', 545, 1070, -10],
];

/* ----- citizen expressions ----- */
/* eye=[rx,ry], pupil=[r,dx,dy], brow=[la,ra,dy], mouth params */
const EXPR = {
  horror: { eye: [20, 26], pupil: [6, -4, 0], brow: [-12, 12, -9], mouth: { w: 18, h: 22, talk: 0, curve: 0, oval: 1 } },
  stare: { eye: [18, 21], pupil: [7, -6, 0], brow: [-6, 6, -3], mouth: { w: 25, h: 0, talk: 0, curve: 0.12, wavy: 1 } },
  outrage: { eye: [18, 18], pupil: [7, -5, -1], brow: [17, -17, 1], mouth: { w: 25, h: 6, talk: 21, curve: 0, oval: 1 } },
  attention: { eye: [20, 22], pupil: [6, 0, 0], brow: [-3, 3, -7], mouth: { w: 21, h: 0, talk: 0, curve: -0.1 } },
  plead: { eye: [20, 24], pupil: [9, -5, 2], brow: [-23, 23, -5], mouth: { w: 28, h: 0, talk: 14, curve: 0.75, talkEll: 1 } },
  terror: { eye: [21, 27], pupil: [5, 0, 0], brow: [-14, 14, -10], mouth: { w: 26, h: 0, talk: 0, curve: -0.2, wavy: 1, thin: 1 } },
  passport: { eye: [17, 17], pupil: [6, 0, 0], brow: [0, 0, 3], mouth: { w: 28, h: 0, talk: 0, curve: 0, straight: 1 } },
  defeated: { eye: [18, 14], pupil: [7, -1, 5], brow: [-18, 18, 3], mouth: { w: 27, h: 0, talk: 12, curve: -0.75, talkEll: 1 } },
  squeeze: { eye: [0, 0], pupil: [0, 0, 0], brow: [18, -18, 7], mouth: { w: 27, h: 0, talk: 0, curve: 0.05, grit: 1 }, chevron: 1 },
  blast: { eye: [23, 29], pupil: [4, 0, 0], brow: [-18, 18, -15], mouth: { w: 27, h: 31, talk: 0, curve: 0, oval: 1 } },
  blank: { eye: [19, 20], pupil: [6, 0, 1], brow: [0, 0, -2], mouth: { w: 21, h: 0, talk: 0, curve: 0, straight: 1 } },
};
const EXPR_AT = [[0, 'horror'], [1.80, 'stare'], [3.95, 'outrage'], [5.18, 'horror'], [5.90, 'attention'], [7.75, 'plead'], [8.95, 'terror'],
  [10.80, 'passport'], [11.40, 'attention'], [12.38, 'defeated'], [14.60, 'horror'], [16.72, 'squeeze'], [18.90, 'blast'], [19.42, 'blank']];
const EYES_AT = [[9.62, -7, 0], [9.95, 7, 0], [10.25, -7, 0], [10.55, 0, 0], [14.60, -8, 0], [22.05, -8, 5], [22.30, 0, 2], [22.76, -3, 7],
  [23.10, 0, 1], [24.60, -5, -7], [24.825, -2, -7], [25.05, 1, -7], [25.275, 4, -7], [25.50, 7, -7], [25.72, 0, 0], [29.05, 0, -7], [29.35, 0, 0]];
const CIZ_BLINK = [[0.70, 0.12], [0.92, 0.12], [2.75, 0.12], [6.65, 0.12], [8.55, 0.12], [13.25, 0.18], [21.10, 0.18], [23.65, 0.16], [25.70, 0.14], [27.45, 0.25], [29.35, 0.18]];
const COU_BLINK = [2.98, 4.72, 6.70, 8.45, 12.02, 15.98, 20.24, 21.72, 23.40, 25.90];
const CLERK_BLINK = [[5.65, 0.18], [7.05, 0.18], [8.55, 0.20], [9.72, 0.16], [10.55, 0.18], [13.78, 0.16], [14.72, 0.18], [16.98, 0.14], [18.15, 0.14], [26.70, 0.20], [28.05, 0.18]];
const CLERK_GAZE = [[5.28, 5, 1], [7.60, 4, 2], [9.05, 6, 0], [13.75, 0, 3], [16.90, 5, 0], [26.20, 0, 0]];
const CAT_BLINK = [5.95, 8.30, 12.80, 24.05];
const CAT_EARTWITCH = [0.72, 4.50, 10.88, 22.92];

/* ----- speech windows (audio.txt voices; for mouth envelopes only) ----- */
const VOICE_WINDOWS = {
  courier: [[0.25, 1.25], [1.85, 3.65], [11.25, 12.20], [14.95, 16.35], [20.40, 21.40], [21.95, 23.80], [24.30, 26.05]],
  citizen: [[4.05, 4.95], [7.85, 8.80], [12.50, 13.55]],
  clerk: [[5.35, 7.55], [9.10, 10.65], [13.85, 14.65], [16.90, 17.25], [17.90, 18.25], [26.35, 27.00], [27.25, 28.70]],
};
/* deterministic synthetic speech envelope, quantised to frame, 0..1 */
function voiceEnv(speaker, t) {
  const tq = Math.floor(t * FPS) / FPS;
  const wins = VOICE_WINDOWS[speaker];
  for (const w of wins) {
    if (tq >= w[0] - 0.02 && tq <= w[1] + 0.02) {
      const edge = Math.min(1, (tq - w[0] + 0.05) / 0.07, (w[1] - tq + 0.05) / 0.07);
      const syl = Math.abs(Math.sin(Math.PI * (tq - w[0]) * 3.6 + 0.4));
      const wob = 0.5 + 0.5 * Math.sin(TAU * 7.1 * tq + 1.2);
      return clamp(edge, 0, 1) * clamp(0.25 + 0.6 * syl * (0.55 + 0.45 * wob), 0, 1);
    }
  }
  return 0;
}

/* ----- bubbles ----- */
const BUBBLES = [
  ['L01', 0, 1.65, 90, 346, 640, 124, 'courier', ['ВЫ ПРОСПАЛИ.'], 'cover'],
  ['L02', 1.85, 3.80, 90, 346, 400, 152, 'courier', ['Госрасстрел.', 'Доставка на дом.'], 'narrow'],
  ['L03', 4.00, 5.15, 520, 390, 330, 100, 'citizen', ['Я оливье ем!'], 'narrow'],
  ['L04', 5.30, 7.65, 238, 346, 444, 152, 'tablet', ['Окно № 1 на связи.', 'Встаньте ровно.'], 'narrow'],
  ['L05', 7.80, 8.90, 540, 390, 354, 100, 'citizen', ['Может, завтра?'], 'narrow'],
  ['L06', 9.05, 10.70, 230, 390, 360, 100, 'tablet', ['Нет. Фото 3×4.'], 'narrow'],
  ['L07', 11.20, 12.35, 110, 390, 346, 100, 'courier', ['Ипотека есть?'], 'narrow'],
  ['L08', 12.45, 13.65, 560, 380, 300, 100, 'citizen', ['На 20 лет…'], 'narrow'],
  ['L09', 13.80, 14.80, 280, 390, 326, 100, 'tablet', ['Сочувствую.'], 'narrow'],
  ['L10', 14.90, 16.50, 90, 390, 482, 100, 'courier', ['Загадывайте желание.'], 'narrow'],
  ['L13', 20.35, 21.65, 90, 390, 346, 100, 'courier', ['С наступившим.'], 'narrow'],
  ['L14', 21.90, 24.00, 90, 346, 346, 152, 'courier', ['Уборка — ваша.', 'Плюс доставка.'], 'narrow'],
  ['L15', 24.25, 26.15, 90, 346, 370, 152, 'courier', ['Оцените курьера', 'на 5 звёзд.'], 'narrow'],
  ['L16', 26.30, 27.10, 322, 390, 264, 100, 'tablet', ['Живите.'], 'narrow'],
  ['L17', 27.20, 28.70, 260, 346, 382, 152, 'tablet', ['Одиннадцатого —', 'на работу.'], 'narrow'],
];

const APP_STARS = [24.60, 24.825, 25.05, 25.275, 25.50];
const NUMERALS = [
  { text: '3', on: [16.90, 17.65], screen: [560, 640], rot: -4 },
  { text: '2', on: [17.90, 18.65], screen: [560, 640], rot: 4 },
];

/* ----- tiny animation helpers ----- */
function blink01(t, start, dur) {
  if (t < start || t >= start + dur) return 0;
  return Math.sin(Math.PI * (t - start) / dur);
}
function pulseAt(t, times, dur) { // 0..1 current pulse value 1 at start, decaying
  let best = 0;
  for (const ts of times) { const a = t - ts; if (a >= 0 && a < dur) best = Math.max(best, 1 - a / dur); }
  return best;
}

/* ================= SCENE (world coordinates) ================= */
function drawWall(c, t) {
  c.fillStyle = C.wall; c.fillRect(-80, -80, 1240, 1355);
  // wallpaper stripes
  c.save();
  c.beginPath(); c.rect(-80, -80, 1240, 1326); c.clip();
  c.fillStyle = rgba(C.wallPattern, 0.22);
  for (let x = -80; x < 1160; x += 120) c.fillRect(x + 18, -80, 58, 1326);
  // motifs
  for (let row = 0; row < 10; row++) {
    const y = 20 + row * 150 + (row % 2 ? 60 : 0);
    if (y > 1230) continue;
    for (let col = 0; col < 12; col++) {
      const x = -20 + col * 120;
      c.fillStyle = rgba(C.wallPattern, 0.55);
      c.beginPath(); c.moveTo(x, y - 25); c.lineTo(x + 17, y); c.lineTo(x, y + 25); c.lineTo(x - 17, y); c.closePath(); c.fill();
      c.fillStyle = rgba(C.wallPattern, 0.45);
      for (let k = 0; k < 4; k++) {
        const a = (45 + 90 * k) * DEG;
        c.beginPath(); c.ellipse(x + Math.cos(a) * 25, y + Math.sin(a) * 25, 15, 7, a, 0, TAU); c.fill();
      }
      c.fillStyle = rgba(C.trim, 0.75);
      c.beginPath(); c.arc(x, y, 3, 0, TAU); c.fill();
    }
  }
  // ceiling shade
  const g = c.createLinearGradient(0, -80, 0, 300);
  g.addColorStop(0, rgba(C.wallDark, 0.55)); g.addColorStop(1, rgba(C.wallDark, 0));
  c.fillStyle = g; c.fillRect(-80, -80, 1240, 380);
  c.restore();
}

function drawBaseboard(c) {
  c.fillStyle = C.trim; c.fillRect(-80, 1246, 1240, 30);
  c.fillStyle = rgba(C.wood, 0.25); c.fillRect(-80, 1268, 1240, 8);
  c.strokeStyle = C.ink; c.lineWidth = SW_SET; c.strokeRect(-80, 1246, 1240, 30);
}

function drawFloor(c, t) {
  const hs = [54, 64, 76, 90, 108, 126, 150];
  let y = 1275, row = 0;
  c.save();
  c.beginPath(); c.rect(-80, 1275, 1240, 725); c.clip();
  while (y < 1990) {
    const h = hs[row % hs.length];
    c.fillStyle = row % 2 ? rgba(C.floorDark, 0.16) : C.floor;
    c.fillRect(-80, y, 1240, h + 1);
    if (row % 2) { c.fillStyle = C.floor; c.globalAlpha = 0.84; c.fillRect(-80, y, 1240, h + 1); c.globalAlpha = 1; }
    // seam line
    c.strokeStyle = C.floorLine; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-80, y); c.lineTo(1160, y); c.stroke();
    // joints
    for (let n = 0; n < 5; n++) {
      const jx = mod(row * 173 + n * 310, 1240) - 80;
      c.beginPath(); c.moveTo(jx, y); c.lineTo(jx, y + h); c.stroke();
    }
    // grain hairs
    c.strokeStyle = rgba(C.floorDark, 0.25); c.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const gx = -60 + 1180 * HS(51000 + row * 37 + k, 1), gy = y + 8 + (h - 16) * HS(51000 + row * 37 + k, 2);
      const len = 40 + 90 * HS(51000 + row * 37 + k, 3);
      c.beginPath(); c.moveTo(gx, gy);
      c.bezierCurveTo(gx + len * 0.3, gy + 4 * (HS(row + k, 4) - 0.5), gx + len * 0.6, gy + 5 * (HS(row + k, 5) - 0.5), gx + len, gy + 2 * (HS(row + k, 6) - 0.5));
      c.stroke();
    }
    y += h; row++;
  }
  c.restore();
}

function drawHallway(c, t) {
  c.save();
  c.beginPath(); c.rect(96, 540, 324, 735); c.clip();
  const g = c.createLinearGradient(0, 540, 0, 1275);
  g.addColorStop(0, C.glow); g.addColorStop(0.35, C.hall); g.addColorStop(1, C.hallDark);
  c.fillStyle = g; c.fillRect(96, 540, 324, 735);
  // back wall
  c.fillStyle = rgba(C.glow, 0.35); c.fillRect(150, 590, 215, 560);
  c.strokeStyle = rgba(C.inkSoft, 0.35); c.lineWidth = 3; c.strokeRect(150, 590, 215, 560);
  // neighbour door
  c.fillStyle = C.hallDark; c.fillRect(202, 760, 112, 390);
  c.strokeStyle = rgba(C.inkSoft, 0.7); c.lineWidth = 3; c.strokeRect(202, 760, 112, 390);
  c.strokeRect(216, 780, 84, 150); c.strokeRect(216, 950, 84, 180);
  c.fillStyle = rgba(C.inkSoft, 0.8); c.beginPath(); c.arc(224, 956, 6, 0, TAU); c.fill();
  // floor trap
  c.fillStyle = C.hallFloor;
  c.beginPath(); c.moveTo(96, 1275); c.lineTo(420, 1275); c.lineTo(365, 1150); c.lineTo(150, 1150); c.closePath(); c.fill();
  // ceiling lamp
  const lg = c.createRadialGradient(258, 592, 4, 258, 592, 120);
  lg.addColorStop(0, 'rgba(255,255,255,0.75)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = lg; c.fillRect(130, 470, 260, 240);
  c.fillStyle = '#FFFFFF'; c.beginPath(); c.ellipse(258, 592, 44, 13, 0, 0, TAU); c.fill();
  c.fillStyle = rgba(C.inkSoft, 0.35); c.beginPath(); c.ellipse(258, 590, 30, 7, 0, 0, TAU); c.fill();
  // haze
  c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(96, 540, 324, 735);
  c.restore();
}

function drawDoorFrame(c, dx) {
  c.save(); c.translate(dx, 0);
  // outer fill minus inner hole
  c.beginPath();
  c.rect(72, 516, 372, 759);
  c.rect(96, 540, 324, 735);
  c.fillStyle = C.trim; c.fill('evenodd');
  c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round';
  c.strokeRect(72, 516, 372, 759);
  c.strokeRect(96, 540, 324, 735);
  // frame inner bevel line
  c.strokeStyle = rgba(C.wood, 0.35); c.lineWidth = 3; c.strokeRect(84, 528, 348, 747);
  // inner reveal thickness on the left
  c.fillStyle = rgba(C.wallDark, 0.35); c.fillRect(96, 540, 12, 735);
  c.restore();
}

function drawDoorLeaf(c, t, dx) {
  const st = doorState(t);
  const th = st.th;
  c.save(); c.translate(dx, 0);
  const P = (u, v) => doorPoint(th, u, v);
  const quad = [P(0, 0), P(1, 0), P(1, 1), P(0, 1)];
  poly(c, quad);
  c.fillStyle = C.wood; c.fill();
  // shade lower-left plane
  c.save(); poly(c, quad); c.clip();
  const cs = Math.cos(th * DEG);
  // panel faces (two inset quads)
  for (const [v0, v1] of [[0.08, 0.45], [0.53, 0.92]]) {
    const q = [P(0.14, v0), P(0.86, v0), P(0.86, v1), P(0.14, v1)];
    poly(c, q); c.fillStyle = C.woodLight; c.fill();
    c.strokeStyle = rgba(C.ink, 0.55); c.lineWidth = 3; c.stroke();
    const q2 = [P(0.18, v0 + 0.03), P(0.82, v0 + 0.03), P(0.82, v1 - 0.03), P(0.18, v1 - 0.03)];
    poly(c, q2); c.strokeStyle = rgba(C.wood, 0.55); c.lineWidth = 2.5; c.stroke();
  }
  // wood grain
  c.strokeStyle = rgba(C.wood, 0.35); c.lineWidth = 2;
  for (let k = 0; k < 5; k++) {
    const u0 = 0.06 + 0.18 * k;
    const a = P(u0, 0.02), b = P(u0 + 0.02, 0.98);
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
  }
  c.restore();
  // inner shading (multiply) on the far side
  c.save(); poly(c, quad); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.35; c.fillStyle = C.wood;
  const s0 = P(0.5, 0), s1 = P(1, 0), s2 = P(1, 1), s3 = P(0.5, 1);
  poly(c, [s0, s1, s2, s3]); c.fill();
  c.restore();
  poly(c, quad);
  c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  // peephole
  const peep = P(0.5, 0.25);
  c.fillStyle = C.ink; c.beginPath(); c.ellipse(peep[0], peep[1], 7 * Math.max(0.25, Math.abs(cs)), 7, 0, 0, TAU); c.fill();
  c.strokeStyle = C.gold; c.lineWidth = 3; c.stroke();
  // handle
  const hp = P(0.88, 0.53);
  const hs = Math.max(0.2, Math.abs(cs));
  c.fillStyle = C.gold; c.beginPath(); c.ellipse(hp[0], hp[1], 16 * hs, 9, 0, 0, TAU); c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 3; c.stroke();
  c.fillStyle = C.goldLight; c.beginPath(); c.ellipse(hp[0] - 3 * hs, hp[1] - 3, 6 * hs, 3, 0, 0, TAU); c.fill();
  // wreath (only when th < 80)
  if (th < 80) {
    const wp = P(0.5, 0.27);
    const fade = clamp((80 - th) / 25);
    c.save();
    c.globalAlpha = fade;
    c.translate(wp[0], wp[1] + 20); c.scale(Math.max(0.2, Math.abs(cs)), 1);
    c.strokeStyle = C.tree; c.lineWidth = 17; c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, 38, 0, TAU); c.stroke();
    c.strokeStyle = C.treeLight; c.lineWidth = 5;
    for (let k = 0; k < 9; k++) { const a = k * 0.7; c.beginPath(); c.arc(Math.cos(a) * 10, Math.sin(a) * 10, 30, a, a + 0.5); c.stroke(); }
    for (let k = 0; k < 7; k++) {
      const a = k * TAU / 7 + 0.3;
      c.fillStyle = '#E5483D'; c.beginPath(); c.arc(Math.cos(a) * 38, Math.sin(a) * 38, 6, 0, TAU); c.fill();
      c.strokeStyle = C.ink; c.lineWidth = 2; c.stroke();
    }
    c.restore();
  }
  c.restore();
}

function drawHallWedge(c, t) {
  const th = doorState(t).th;
  const m = clamp(Math.abs(th) / 75, 0, 1);
  if (m <= 0.001) return;
  c.save();
  c.globalCompositeOperation = 'screen';
  // wall spill on the right jamb
  const sg = c.createLinearGradient(420, 0, 510, 0);
  sg.addColorStop(0, rgba(C.glow, 0.18 * m)); sg.addColorStop(1, rgba(C.glow, 0));
  c.fillStyle = sg; c.fillRect(420, 540, 90, 735);
  // floor wedge
  c.filter = 'blur(9px)';
  const wg = c.createLinearGradient(96, 1275, 420, 1700);
  wg.addColorStop(0, rgba(C.glow, 0.42 * m)); wg.addColorStop(1, rgba(C.glow, 0.26 * m));
  c.fillStyle = wg;
  c.beginPath(); c.moveTo(96, 1275); c.lineTo(420, 1275); c.lineTo(760, 1690); c.lineTo(120, 1770); c.closePath(); c.fill();
  c.restore();
}

function drawGarland(c, t) {
  const tq = t;
  const dim = tq < 18.90 ? (tq <= 18.25 ? 1 : lerp(1, 0.45, smooth((tq - 18.25) / 0.63))) : 1;
  let shakeY = 0;
  if (tq >= 18.90) { const u = tq - 18.90; shakeY = 9 * Math.exp(-u / 0.4) * Math.sin(TAU * 3 * u); }
  c.save(); c.translate(0, shakeY);
  const A = GARLAND.anchors;
  // wire
  c.strokeStyle = C.ink; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(A[0][0], A[0][1]);
  for (let i = 0; i < A.length - 1; i++) {
    const a = A[i], b = A[i + 1];
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2 + 2 * GARLAND.sag;
    c.quadraticCurveTo(cx, cy, b[0], b[1]);
  }
  c.stroke();
  // bulbs
  const cols = [C.lamp, '#FF6F61', '#27A79A', '#F7B7CB'];
  for (let i = 0; i < GARLAND.bulbs; i++) {
    const seg = Math.min(3, Math.floor(i / 7)), k = (i % 7 + 0.5) / 7;
    const a = A[seg], b = A[seg + 1];
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2 + 2 * GARLAND.sag;
    const x = (1 - k) * (1 - k) * a[0] + 2 * (1 - k) * k * cx + k * k * b[0];
    const y = (1 - k) * (1 - k) * a[1] + 2 * (1 - k) * k * cy + k * k * b[1] + 10;
    const h1 = HS(6100 + i, 1), h2 = HS(6100 + i, 2);
    const tw = 0.62 + 0.30 * Math.sin(TAU * (0.23 + 0.21 * h1) * tq + TAU * h2);
    const col = cols[i % 4];
    c.fillStyle = rgba(col, 0.24 * tw * dim);
    c.beginPath(); c.arc(x, y, 23, 0, TAU); c.fill();
    c.fillStyle = rgba(col, clamp(tw * dim * 1.05, 0, 1));
    c.beginPath(); c.ellipse(x, y, 8, 10, 0, 0, TAU); c.fill();
    c.strokeStyle = rgba(C.ink, 0.7 * dim); c.lineWidth = 2; c.stroke();
    c.fillStyle = rgba(C.ink, 0.8 * dim); c.fillRect(x - 4, y - 14, 8, 5);
    c.fillStyle = `rgba(255,255,255,${0.5 * tw * dim})`; c.beginPath(); c.ellipse(x - 2.5, y - 2, 2.6, 3.6, 0, 0, TAU); c.fill();
  }
  c.restore();
}

function drawSconce(c, t) {
  c.fillStyle = rgba(C.ink, 0.25); c.fillRect(482, 694, 28, 60);
  c.fillStyle = C.goldDark; rr(c, 475, 690, 28, 60, 6); c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
  c.beginPath(); c.moveTo(440, 690); c.lineTo(538, 690); c.lineTo(518, 622); c.lineTo(460, 622); c.closePath();
  c.fillStyle = C.lamp; c.fill();
  c.save(); c.clip();
  c.fillStyle = rgba(C.amber, 0.55); c.fillRect(440, 672, 100, 20);
  c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.ellipse(478, 660, 8, 26, 0.1, 0, TAU); c.fill();
  c.restore();
  c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
  // glow
  const g = c.createRadialGradient(489, 680, 10, 489, 680, 230);
  g.addColorStop(0, rgba(C.lamp, 0.35)); g.addColorStop(1, rgba(C.lamp, 0));
  c.fillStyle = g; c.beginPath(); c.arc(489, 680, 230, 0, TAU); c.fill();
}

function drawWallPicture(c) {
  c.fillStyle = rgba(C.ink, 0.25); rr(c, 559, 657, 122, 154, 4); c.fill();
  c.fillStyle = C.gold; rr(c, 552, 650, 122, 154, 4); c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  c.fillStyle = C.cream; c.fillRect(563, 661, 100, 132);
  c.strokeStyle = rgba(C.ink, 0.6); c.lineWidth = 2; c.strokeRect(563, 661, 100, 132);
  // art: spruce hill, white moon, deer silhouette
  c.save(); c.beginPath(); c.rect(563, 661, 100, 132); c.clip();
  c.fillStyle = rgba(C.tree, 0.85);
  c.beginPath(); c.moveTo(563, 793); c.quadraticCurveTo(613, 720, 663, 793); c.closePath(); c.fill();
  c.fillStyle = C.treeDark;
  c.beginPath(); c.moveTo(594, 742); c.lineTo(613, 696); c.lineTo(632, 742); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.92)'; c.beginPath(); c.arc(636, 690, 11, 0, TAU); c.fill();
  c.fillStyle = C.wood;
  // little deer
  c.beginPath(); c.ellipse(592, 772, 10, 6, 0, 0, TAU); c.fill();
  c.fillRect(596, 758, 3, 10); c.beginPath(); c.ellipse(598, 756, 4, 3, 0, 0, TAU); c.fill();
  c.fillRect(586, 776, 2, 10); c.fillRect(590, 776, 2, 10); c.fillRect(596, 776, 2, 10); c.fillRect(600, 776, 2, 10);
  c.restore();
  c.strokeStyle = C.ink; c.lineWidth = 5; c.strokeRect(552, 650, 122, 154);
  c.strokeStyle = rgba(C.goldLight, 0.9); c.lineWidth = 3; c.strokeRect(558, 656, 110, 142);
}

function drawBokeh(c, t) {
  const cols = [C.lamp, '#FF8E7A', '#A8F0D5'];
  c.save(); c.globalCompositeOperation = 'screen';
  for (let i = 0; i < 22; i++) {
    const b = BASE.bokeh + i;
    const x = 690 + 360 * HS(b, 1), y = 510 + 650 * HS(b, 2), r = 10 + 22 * HS(b, 3);
    const a = 0.10 + 0.22 * HS(b, 4), col = cols[i % 3];
    const dx = 5 * Math.sin(TAU * 0.05 * t + TAU * HS(b, 5));
    const g = c.createRadialGradient(x + dx, y, r * 0.2, x + dx, y, r);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(0.7, rgba(col, a * 0.75)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x + dx, y, r, 0, TAU); c.fill();
  }
  c.restore();
}

function tierPath(c, T, inflate = 0) {
  const [tx, ty] = T.top, L = T.left, R = T.right;
  c.beginPath();
  c.moveTo(tx, ty);
  c.lineTo(L[0], L[1]);
  const N = 6;
  for (let k = 0; k < N; k++) {
    const u0 = k / N, u1 = (k + 1) / N;
    const p0 = [lerp(L[0], R[0], u0), lerp(L[1], R[1], u0)];
    const p1 = [lerp(L[0], R[0], u1), lerp(L[1], R[1], u1)];
    const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2 + T.sag * 1.9;
    c.quadraticCurveTo(mx, my, p1[0], p1[1]);
  }
  c.lineTo(R[0], R[1]);
  c.lineTo(tx, ty);
  c.closePath();
}
function tierEdgeY(T, u) {
  const frac = mod(u * 6, 1);
  return lerp(T.left[1], T.right[1], u) + T.sag * 4 * frac * (1 - frac) * 0.475 + 4;
}

function treeTransform(t) {
  // returns function mapping tree-local point to world
  const sw = treeSwing(t) * DEG;
  const px = TREE.pivot[0], py = TREE.pivot[1];
  const cs = Math.cos(sw), sn = Math.sin(sw);
  return (x, y) => [px + (x - px) * cs - (y - py) * sn, py + (x - px) * sn + (y - py) * cs];
}

function drawTree(c, t) {
  c.save();
  c.translate(TREE.pivot[0], TREE.pivot[1]);
  c.rotate(treeSwing(t) * DEG);
  c.translate(-TREE.pivot[0], -TREE.pivot[1]);
  // trunk
  rr(c, 846, 1160, 38, 100, 8); c.fillStyle = C.wood; c.fill();
  c.save(); rr(c, 846, 1160, 38, 100, 8); c.clip(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.5; c.fillStyle = C.wood; c.fillRect(846, 1180, 20, 90); c.restore();
  rr(c, 846, 1160, 38, 100, 8); c.strokeStyle = C.ink; c.lineWidth = SW_SET + 1; c.stroke();
  // tiers bottom to top
  for (let i = TREE.tiers.length - 1; i >= 0; i--) {
    const T = TREE.tiers[i];
    tierPath(c, T); c.fillStyle = C.tree; c.fill();
    // lower shadow
    c.save(); tierPath(c, T); c.clip();
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.6; c.fillStyle = C.treeDark;
    const L = T.left, R = T.right;
    c.beginPath();
    c.moveTo(L[0], L[1] - 10);
    for (let k = 0; k <= 6; k++) {
      const u = k / 6;
      c.lineTo(lerp(L[0], R[0], u), lerp(L[1], R[1], u) - 18 + 10 * Math.sin(Math.PI * u));
    }
    c.lineTo(R[0] + 20, R[1] + 60); c.lineTo(L[0] - 20, L[1] + 60); c.closePath(); c.fill();
    c.restore();
    // needles
    c.strokeStyle = rgba(C.treeLight, 0.9); c.lineWidth = 3; c.lineCap = 'round';
    for (let k = 0; k < 9; k++) {
      const u = 0.12 + 0.76 * ((k + 0.5) / 9), hy = HS(6300 + i * 13 + k, 1), hy2 = HS(6300 + i * 13 + k, 2);
      const bx = lerp(L[0], R[0], u) * (1 - 0.35 * (T.top[1] - Math.min(L[1], R[1])) / (L[1] - T.top[1]) * -(T.top[1] - L[1]) / 160);
      const x0 = lerp(L[0], R[0], u) * 0.82 + T.top[0] * 0.18, y0 = lerp(L[1], R[1], u) * 0.72 + T.top[1] * 0.28 + 6;
      const ang = (60 + 60 * hy) * DEG, len = 22 + 16 * hy2;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + Math.cos(ang) * len * (u < 0.5 ? -1 : 1), y0 + Math.sin(ang) * len); c.stroke();
    }
    tierPath(c, T); c.strokeStyle = C.ink; c.lineWidth = SW_SET; c.lineJoin = 'round'; c.stroke();
  }
  // ornaments
  for (const o of ORNAMENTS) {
    c.fillStyle = o[3]; c.beginPath(); c.arc(o[0], o[1], o[2], 0, TAU); c.fill();
    c.save(); c.beginPath(); c.arc(o[0], o[1], o[2], 0, TAU); c.clip();
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.arc(o[0] - o[2] * 0.35, o[1] + o[2] * 0.45, o[2] * 0.8, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(o[0] - o[2] * 0.35, o[1] - o[2] * 0.38, o[2] * 0.26, o[2] * 0.2, -0.5, 0, TAU); c.fill();
    c.restore();
    c.strokeStyle = C.ink; c.lineWidth = 3; c.beginPath(); c.arc(o[0], o[1], o[2], 0, TAU); c.stroke();
    c.fillStyle = C.gold; c.fillRect(o[0] - 5, o[1] - o[2] - 4, 10, 7);
    c.strokeStyle = C.ink; c.lineWidth = 2; c.strokeRect(o[0] - 5, o[1] - o[2] - 4, 10, 7);
  }
  // lights
  const lightDim = t < 18.90 ? (t <= 18.25 ? 1 : lerp(1, 0.45, smooth((t - 18.25) / 0.63))) : 1;
  const lcols = [C.lamp, '#FF8E7A', '#A8F0D5', '#FFE79A'];
  for (let i = 0; i < 26; i++) {
    const ti = i % 4, k = Math.floor(i / 4);
    const T = TREE.tiers[ti];
    const u = 0.12 + 0.76 * (k / 6);
    const x = lerp(T.left[0], T.right[0], u) * 0.9 + T.top[0] * 0.1;
    const y = lerp(T.left[1], T.right[1], u) * 0.86 + T.top[1] * 0.14 + 10;
    const h1 = HS(6500 + i, 1), h2 = HS(6500 + i, 2);
    const tw = 0.62 + 0.30 * Math.sin(TAU * (0.23 + 0.21 * h1) * t + TAU * h2);
    const a = clamp(tw * lightDim, 0, 1);
    const col = lcols[i % 4];
    const g = c.createRadialGradient(x, y, 2, x, y, 25);
    g.addColorStop(0, rgba(col, 0.45 * a)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, 25, 0, TAU); c.fill();
    c.fillStyle = rgba(col, a); c.beginPath(); c.arc(x, y, 6, 0, TAU); c.fill();
    c.fillStyle = `rgba(255,255,255,${0.7 * a})`; c.beginPath(); c.arc(x - 1.8, y - 1.8, 2.2, 0, TAU); c.fill();
  }
  // star
  c.save();
  c.translate(TREE.star[0], TREE.star[1]); c.rotate(starTilt(t) * DEG);
  starPath(c, 0, 0, 44, 20, 5);
  c.fillStyle = C.gold; c.fill();
  c.save(); starPath(c, 0, 0, 44, 20, 5); c.clip();
  c.fillStyle = rgba(C.goldLight, 0.85); c.beginPath(); c.moveTo(0, 0); c.lineTo(26, -44); c.lineTo(48, -30); c.lineTo(8, 8); c.closePath(); c.fill();
  c.fillStyle = rgba(C.goldDark, 0.45); c.beginPath(); c.moveTo(0, 0); c.lineTo(-40, 20); c.lineTo(-20, 44); c.lineTo(4, 8); c.closePath(); c.fill();
  c.restore();
  starPath(c, 0, 0, 44, 20, 5); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  c.restore();
  c.restore();
}

/* ----- sofa ----- */
function dipAt(x, t) {
  // seat lowers near the seated citizen; landing at 19.35 adds a decaying 24 px dip
  const bump = Math.exp(-Math.pow((x - 690) / 85, 2));
  const seated = 1 - smooth((t - 5.3) / 0.45) * (1 - smooth((t - 18.95) / 0.2));
  let amt = 9 * seated;
  if (t >= 19.35) amt += 24 * Math.exp(-(t - 19.35) / 0.14);
  return bump * amt;
}
function drawSofa(c, t) {
  c.save();
  // contact shadow under sofa
  c.fillStyle = rgba(C.ink, 0.28); c.beginPath(); c.ellipse(805, 1378, 310, 25, 0, 0, TAU); c.fill();
  // back
  c.beginPath(); c.moveTo(515, 1210); c.lineTo(515, 1035);
  c.bezierCurveTo(515, 1000, 545, 985, 580, 985); c.lineTo(1080, 985);
  c.bezierCurveTo(1110, 985, 1130, 1005, 1130, 1040); c.lineTo(1130, 1210); c.closePath();
  c.fillStyle = C.sofa; c.fill();
  c.save(); c.clip(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.sofaDark;
  c.fillRect(515, 985, 60, 230); c.fillRect(515, 1150, 620, 70);
  c.restore();
  c.save(); c.clip();
  const bg = c.createLinearGradient(0, 985, 0, 1070); bg.addColorStop(0, rgba(C.sofaLight, 0.7)); bg.addColorStop(1, rgba(C.sofaLight, 0));
  c.fillStyle = bg; c.fillRect(540, 985, 590, 90);
  c.restore();
  // back cushions
  for (const [x, y, w, h, r] of [[535, 1012, 260, 190, 28], [806, 1012, 260, 190, 28]]) {
    rr(c, x, y, w, h, r); c.fillStyle = C.sofa; c.fill();
    c.save(); rr(c, x, y, w, h, r); c.clip();
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.4; c.fillStyle = C.sofaDark;
    c.fillRect(x, y + h - 34, w, 40); c.fillRect(x, y, 18, h);
    c.fillStyle = rgba(C.sofaLight, 0.75); c.fillRect(x + 22, y + 10, w - 44, 14);
    // corduroy
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.2; c.strokeStyle = C.ink; c.lineWidth = 2;
    for (let lx = x + 8; lx < x + w - 4; lx += 15) { c.beginPath(); c.moveTo(lx, y + 6); c.lineTo(lx, y + h - 6); c.stroke(); }
    c.restore();
    rr(c, x, y, w, h, r); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  }
  // seat (with dip near seated citizen)
  const seatPath = () => {
    const sx = 548, sw = 550, sy = 1180, sh = 86, r = 28;
    c.beginPath();
    c.moveTo(sx + r, sy + dipAt(sx + r, t));
    for (let x = sx + r; x <= sx + sw - r; x += 10) c.lineTo(x, sy + dipAt(x, t));
    c.quadraticCurveTo(sx + sw, sy + dipAt(sx + sw, t), sx + sw, sy + r + dipAt(sx + sw, t));
    c.lineTo(sx + sw, sy + sh - r + dipAt(sx + sw, t)); c.quadraticCurveTo(sx + sw, sy + sh, sx + sw - r, sy + sh);
    c.lineTo(sx + r, sy + sh); c.quadraticCurveTo(sx, sy + sh, sx, sy + sh - r);
    c.lineTo(sx, sy + r + dipAt(sx, t)); c.quadraticCurveTo(sx, sy + dipAt(sx, t), sx + r, sy + dipAt(sx + r, t));
    c.closePath();
  };
  seatPath(); c.fillStyle = C.sofa; c.fill();
  c.save(); seatPath(); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.sofaDark; c.fillRect(548, 1232, 550, 40);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.2; c.strokeStyle = C.ink; c.lineWidth = 2;
  for (let lx = 556; lx < 1096; lx += 15) { c.beginPath(); c.moveTo(lx, 1180); c.lineTo(lx, 1268); c.stroke(); }
  c.restore();
  seatPath(); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  // front
  rr(c, 548, 1258, 550, 92, 16); c.fillStyle = C.sofa; c.fill();
  c.save(); rr(c, 548, 1258, 550, 92, 16); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.5; c.fillStyle = C.sofaDark; c.fillRect(548, 1258, 40, 92); c.fillRect(548, 1322, 550, 30);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.2; c.strokeStyle = C.ink; c.lineWidth = 2;
  for (let lx = 560; lx < 1096; lx += 15) { c.beginPath(); c.moveTo(lx, 1262); c.lineTo(lx, 1348); c.stroke(); }
  c.restore();
  rr(c, 548, 1258, 550, 92, 16); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  // far arm
  rr(c, 1055, 1090, 90, 268, 34); c.fillStyle = C.sofa; c.fill();
  c.save(); rr(c, 1055, 1090, 90, 268, 34); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.sofaDark; c.fillRect(1055, 1090, 24, 268); c.fillRect(1055, 1310, 90, 50);
  c.fillStyle = rgba(C.sofaLight, 0.8); c.fillRect(1082, 1098, 50, 18);
  c.restore();
  rr(c, 1055, 1090, 90, 268, 34); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  // feet
  for (const [x, y, w, h] of [[522, 1350, 30, 26], [1050, 1350, 30, 26]]) {
    rr(c, x, y, w, h, 6); c.fillStyle = C.wood; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  }
  // near arm
  rr(c, 500, 1085, 85, 272, 34); c.fillStyle = C.sofa; c.fill();
  c.save(); rr(c, 500, 1085, 85, 272, 34); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.sofaDark; c.fillRect(560, 1085, 30, 272); c.fillRect(500, 1312, 85, 50);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.2; c.strokeStyle = C.ink; c.lineWidth = 2;
  for (let lx = 510; lx < 585; lx += 15) { c.beginPath(); c.moveTo(lx, 1092); c.lineTo(lx, 1350); c.stroke(); }
  c.restore();
  rr(c, 500, 1085, 85, 272, 34); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  rr(c, 512, 1094, 60, 20, 10); c.fillStyle = rgba(C.sofaLight, 0.8); c.fill();
  c.restore();
}
/* ----- rug ----- */
function drawRug(c) {
  c.save();
  c.beginPath(); c.ellipse(735, 1510, 430, 146, 0, 0, TAU);
  c.fillStyle = C.rug; c.fill();
  c.save(); c.clip();
  // subtle inner shade
  c.fillStyle = rgba('#0E2B26', 0.22); c.beginPath(); c.ellipse(735, 1535, 420, 140, 0, 0, TAU); c.fill();
  c.strokeStyle = rgba(C.trim, 0.35); c.lineWidth = 2;
  for (let k = 0; k < 9; k++) { c.beginPath(); c.ellipse(735, 1510, 390 - k * 40, 132 - k * 13, 0, 0, TAU); c.stroke(); }
  c.restore();
  for (const [k, w, a] of [[0.93, 7, 0.95], [0.80, 4, 0.6], [0.62, 3, 0.45]]) {
    c.strokeStyle = rgba(C.rugTrim, a); c.lineWidth = w;
    c.beginPath(); c.ellipse(735, 1510, 430 * k, 146 * k, 0, 0, TAU); c.stroke();
  }
  c.fillStyle = rgba(C.rugTrim, 0.88);
  for (let k = 0; k < 24; k++) {
    const a = k * TAU / 24 + 0.13;
    const x = 735 + Math.cos(a) * 430 * 0.71, y = 1510 + Math.sin(a) * 146 * 0.71;
    const rot = Math.atan2(Math.cos(a) * 146, -Math.sin(a) * 430);
    c.save(); c.translate(x, y); c.rotate(rot);
    c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 0); c.lineTo(0, 11); c.lineTo(-8, 0); c.closePath(); c.fill();
    c.restore();
  }
  c.strokeStyle = C.ink; c.lineWidth = 4;
  c.beginPath(); c.ellipse(735, 1510, 430, 146, 0, 0, TAU); c.stroke();
  c.restore();
}

/* ----- table ----- */
function drawTangerine(c, x, y, r, rot = 0, leaf = true) {
  c.save(); c.translate(x, y); c.rotate(rot);
  if (leaf) {
    c.save(); c.rotate(-0.5); c.beginPath(); c.ellipse(10 * r / 30, -r * 0.93, 13 * r / 30, 7 * r / 30, -0.35, 0, TAU);
    c.fillStyle = C.leaf; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 3; c.stroke(); c.restore();
  }
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = C.tangerine; c.fill();
  c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip();
  c.fillStyle = '#D85F13'; c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.55;
  c.beginPath(); c.arc(-r * 0.3, r * 0.42, r * 0.95, 0, TAU); c.fill();
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(r * 0.36, -r * 0.38, r * 0.24, r * 0.14, -0.6, 0, TAU); c.fill();
  // pores
  c.fillStyle = rgba('#B34A0C', 0.5);
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4 + 0.4, rr2 = r * (0.3 + 0.45 * HS(6900 + k, 1));
    c.beginPath(); c.arc(Math.cos(a) * rr2, Math.sin(a) * rr2 * 0.9, 1.8, 0, TAU); c.fill();
  }
  c.restore();
  c.strokeStyle = C.ink; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
  c.restore();
}
function drawTable(c, t) {
  // contact shadow
  c.fillStyle = rgba(C.ink, 0.28); c.beginPath(); c.ellipse(850, 1475, 150, 18, 0, 0, TAU); c.fill();
  // legs
  c.strokeStyle = C.ink; c.lineCap = 'round';
  c.lineWidth = 19 + 2 * 5; c.strokeStyle = C.ink;
  c.beginPath(); c.moveTo(850, 1360); c.lineTo(850, 1445); c.stroke();
  c.beginPath(); c.moveTo(770, 1350); c.lineTo(748, 1470); c.stroke();
  c.beginPath(); c.moveTo(928, 1350); c.lineTo(946, 1470); c.stroke();
  c.strokeStyle = C.wood; c.lineWidth = 19; c.lineCap = 'round';
  c.beginPath(); c.moveTo(850, 1360); c.lineTo(850, 1445); c.stroke();
  c.beginPath(); c.moveTo(770, 1350); c.lineTo(748, 1470); c.stroke();
  c.beginPath(); c.moveTo(928, 1350); c.lineTo(946, 1470); c.stroke();
  // top thickness
  c.beginPath(); c.ellipse(850, 1337 + 16, 145, 27, 0, 0, Math.PI); c.lineTo(705, 1337); c.lineTo(705, 1353); c.closePath();
  c.fillStyle = C.wood; c.fill();
  c.beginPath(); c.ellipse(850, 1353, 145, 27, 0, 0, Math.PI); c.fillStyle = C.wood; c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  c.fillStyle = C.woodLight; c.beginPath(); c.ellipse(850, 1337, 145, 27, 0, 0, TAU); c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  c.strokeStyle = rgba(C.wood, 0.5); c.lineWidth = 3;
  c.beginPath(); c.ellipse(850, 1337, 122, 20, 0, 0, TAU); c.stroke();
  // extras until 18.95
  if (t < 18.95) {
    // glass
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath(); c.moveTo(942, 1244); c.lineTo(986, 1244); c.lineTo(980, 1316); c.lineTo(948, 1316); c.closePath(); c.fill();
    c.strokeStyle = C.ink; c.lineWidth = 4; c.lineJoin = 'round'; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.65)'; c.fillRect(950, 1252, 6, 50);
    // peel
    c.save(); c.translate(890, 1329); c.rotate(-0.2);
    c.fillStyle = C.tangerine; c.beginPath(); c.ellipse(0, 0, 34, 9, 0, 0, TAU); c.fill();
    c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
    c.strokeStyle = '#D85F13'; c.lineWidth = 3; c.beginPath(); c.moveTo(-22, -3); c.quadraticCurveTo(0, 6, 24, -2); c.stroke();
    c.restore();
    drawTangerine(c, 930, 1314, 22, 0.2);
    drawTangerine(c, 963, 1320, 20, 1.1);
  }
}

function drawForeground(c, t) {
  // gifts
  for (const [x, y, w, h, fill, ribbon] of [[95, 1650, 145, 125, '#C64B55', C.gold], [205, 1705, 120, 86, '#4F9C91', C.cream]]) {
    c.fillStyle = 'rgba(28,31,38,0.25)'; rr(c, x + 8, y + 10, w, h, 8); c.fill();
    rr(c, x, y, w, h, 8); c.fillStyle = fill; c.fill();
    c.save(); rr(c, x, y, w, h, 8); c.clip();
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(x, y + h - 20, w, 24); c.fillRect(x + w - 22, y, 24, h);
    c.fillStyle = ribbon; c.fillRect(x + w / 2 - 11, y, 22, h); c.fillRect(x, y + h * 0.42 - 9, w, 18);
    c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x + w / 2 - 6, y, 5, h);
    c.restore();
    rr(c, x, y, w, h, 8); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
    // bow
    c.fillStyle = ribbon; c.strokeStyle = C.ink; c.lineWidth = 4;
    c.beginPath(); c.ellipse(x + w / 2 - 20, y - 4, 22, 13, -0.4, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(x + w / 2 + 20, y - 4, 22, 13, 0.4, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.arc(x + w / 2, y, 9, 0, TAU); c.fillStyle = ribbon; c.fill(); c.stroke();
  }
  drawTangerine(c, 850, 1690, 29, 0.4);
  drawTangerine(c, 901, 1722, 25, 2.0);
  // peel
  c.save(); c.translate(775, 1735); c.rotate(0.15);
  c.fillStyle = C.tangerine; c.beginPath(); c.ellipse(0, 0, 47, 14, 0, 0, TAU); c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  c.strokeStyle = '#D85F13'; c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(-32, -4); c.quadraticCurveTo(0, 9, 34, -3); c.stroke();
  c.beginPath(); c.moveTo(-20, 4); c.quadraticCurveTo(2, 10, 22, 4); c.stroke();
  c.restore();
}

function drawDust(c, t) {
  if (t < 0.18 || t >= 18.20) return;
  const fade = Math.min(smooth((t - 0.18) / 0.3), 1 - smooth((t - 17.7) / 0.5));
  for (let i = 0; i < 26; i++) {
    const b = BASE.dust + i;
    const h1 = HS(b, 1), h2 = HS(b, 2), h3 = HS(b, 3), h4 = HS(b, 4), h5 = HS(b, 5), h6 = HS(b, 6), h7 = HS(b, 7);
    const x = 100 + mod(h1 * 760 + (20 + 35 * h2) * t, 760);
    const y = 570 + 720 * h3 + 22 * Math.sin(TAU * (0.08 + 0.08 * h4) * t + TAU * h5);
    const r = 2 + 3 * h6;
    let a = (0.12 + 0.26 * h7) * (t > 4 ? 0.30 : 1);
    a *= fade * (0.7 + 0.3 * Math.sin(TAU * (0.4 + 0.5 * h1) * t + h5 * 6));
    c.fillStyle = rgba(C.glow, clamp(a, 0, 1));
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
}
function drawDraftStreaks(c, t) {
  if (t < 0.18 || t >= 1.75) return;
  const fade = Math.min(smooth((t - 0.18) / 0.25), 1 - smooth((t - 1.45) / 0.3));
  c.strokeStyle = `rgba(255,255,255,${0.35 * fade})`; c.lineWidth = 4; c.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const len = 100 + 90 * HS(6700 + i, 1);
    const x0 = 390 + 160 * Math.max(0, t - 0.18) - 40 + 30 * HS(6700 + i, 2);
    const y = 670 + 125 * i + 14 * Math.sin(TAU * 0.9 * t + i);
    c.beginPath();
    for (let k = 0; k <= 12; k++) {
      const u = k / 12, x = x0 + len * u, yy = y + 12 * Math.sin(u * TAU * 1.2 + t * 5 + i);
      if (k === 0) c.moveTo(x, yy); else c.lineTo(x, yy);
    }
    c.stroke();
  }
}

function drawLightPools(c, t) {
  c.save();
  c.globalCompositeOperation = 'screen';
  let g = c.createRadialGradient(489, 680, 10, 489, 680, 480);
  g.addColorStop(0, rgba(C.lamp, 0.30)); g.addColorStop(0.55, rgba(C.lamp, 0.12)); g.addColorStop(1, rgba(C.lamp, 0));
  c.fillStyle = g; c.fillRect(0, 200, 980, 960);
  g = c.createRadialGradient(860, 845, 25, 860, 845, 420);
  g.addColorStop(0, rgba(C.amber, 0.20)); g.addColorStop(1, rgba(C.amber, 0));
  c.fillStyle = g; c.fillRect(430, 415, 860, 860);
  const m = clamp(Math.abs(doorState(t).th) / 75, 0, 1);
  if (m > 0.001) {
    const lg = c.createLinearGradient(60, 0, 520, 0);
    lg.addColorStop(0, rgba(C.glow, 0.13 * m)); lg.addColorStop(1, rgba(C.glow, 0));
    c.fillStyle = lg; c.fillRect(60, 900, 460, 420);
  }
  c.restore();
}

/* ================= cached sprites (perf) ================= */
const SPR = { glow: {}, conf: [] };
function glowSprite(col) {
  if (SPR.glow[col]) return SPR.glow[col];
  const S = 64, cv = mkCanvas(S, S), g = cv.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 1, S / 2, S / 2, S / 2);
  gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(0.35, rgba(col, 0.55)); gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  SPR.glow[col] = cv; return cv;
}
function buildSprites() {
  // ----- confetti sprites: 8 colours x 3 shapes (rect, circle, triangle) -----
  for (let ci = 0; ci < 8; ci++) {
    SPR.conf.push([]);
    for (let kind = 0; kind < 3; kind++) {
      const S = 64, cv = mkCanvas(S, S), g = cv.getContext('2d');
      g.translate(S / 2, S / 2);
      g.fillStyle = CONFETTI[ci]; g.strokeStyle = 'rgba(28,31,38,0.45)'; g.lineWidth = 2.6; g.lineJoin = 'round';
      g.beginPath();
      if (kind === 0) g.rect(-20, -13, 40, 26);
      else if (kind === 1) g.ellipse(0, 0, 19, 13, 0, 0, TAU);
      else { g.moveTo(0, -16); g.lineTo(21, 13); g.lineTo(-21, 13); g.closePath(); }
      g.fill(); g.stroke();
      SPR.conf[ci].push(cv);
    }
  }
  // ----- static backdrop -----
  {
    const B = { x: -80, y: -80, w: 1240, h: 2000, S: 1.15 };
    const cv = mkCanvas(B.w * B.S, B.h * B.S), g = cv.getContext('2d');
    g.scale(B.S, B.S); g.translate(-B.x, -B.y);
    drawWall(g, 0); drawBaseboard(g); drawFloor(g, 0); drawHallway(g, 0);
    drawSconce(g, 0); drawWallPicture(g); drawRug(g); drawForeground(g, 0);
    SPR.bg = { cv, ...B };
    // 1:1 copy for the default wide camera (faster blit, no resampling)
    const cv1 = mkCanvas(1080, 1920), g1 = cv1.getContext('2d');
    g1.drawImage(cv, (0 - B.x) * B.S, (0 - B.y) * B.S, 1080 * B.S, 1920 * B.S, 0, 0, 1080, 1920);
    SPR.bg1 = cv1;
  }
  // ----- hall wedge (blurred, baked once) -----
  {
    const W = 720, Hh = 1280, cv = mkCanvas(W, Hh), g = cv.getContext('2d');
    g.translate(-80, -520);
    let sg = g.createLinearGradient(420, 0, 510, 0);
    sg.addColorStop(0, rgba(C.glow, 0.18)); sg.addColorStop(1, rgba(C.glow, 0));
    g.fillStyle = sg; g.fillRect(420, 540, 90, 735);
    g.filter = 'blur(9px)';
    let wg = g.createLinearGradient(96, 1275, 420, 1700);
    wg.addColorStop(0, rgba(C.glow, 0.42)); wg.addColorStop(1, rgba(C.glow, 0.26));
    g.fillStyle = wg;
    g.beginPath(); g.moveTo(96, 1275); g.lineTo(420, 1275); g.lineTo(760, 1690); g.lineTo(120, 1770); g.closePath(); g.fill();
    g.filter = 'none';
    SPR.wedge = cv;
  }
  // ----- tree body (trunk, tiers, needles, ornaments) -----
  {
    const R = { x: 600, y: 620, w: 510, h: 660, S: 1.2 };
    const cv = mkCanvas(R.w * R.S, R.h * R.S), g = cv.getContext('2d');
    g.scale(R.S, R.S); g.translate(-R.x, -R.y);
    drawTreeBodyOnly(g);
    SPR.tree = { cv, ...R };
  }
  // ----- sofa -----
  {
    const R = { x: 480, y: 960, w: 680, h: 440, S: 1.15 };
    const cv = mkCanvas(R.w * R.S, R.h * R.S), g = cv.getContext('2d');
    g.scale(R.S, R.S); g.translate(-R.x, -R.y);
    drawSofaBaked(g);
    SPR.sofa = { cv, ...R };
  }
  // ----- light pools (quarter res) -----
  {
    const R = { x: 0, y: 190, w: 1080, h: 1100 }, S = 0.25;
    const cv = mkCanvas(R.w * S, R.h * S), g = cv.getContext('2d');
    g.scale(S, S); g.translate(-R.x, -R.y);
    g.globalCompositeOperation = 'lighter';
    let gr = g.createRadialGradient(489, 680, 10, 489, 680, 480);
    gr.addColorStop(0, rgba(C.lamp, 0.30)); gr.addColorStop(0.55, rgba(C.lamp, 0.12)); gr.addColorStop(1, rgba(C.lamp, 0));
    g.fillStyle = gr; g.fillRect(0, 200, 980, 960);
    gr = g.createRadialGradient(860, 845, 25, 860, 845, 420);
    gr.addColorStop(0, rgba(C.amber, 0.20)); gr.addColorStop(1, rgba(C.amber, 0));
    g.fillStyle = gr; g.fillRect(430, 415, 860, 860);
    SPR.pool = { cv, ...R };
    // hall strip
    const R2 = { x: 60, y: 900, w: 460, h: 420 }, S2 = 0.5;
    const cv2 = mkCanvas(R2.w * S2, R2.h * S2), g2 = cv2.getContext('2d');
    g2.scale(S2, S2); g2.translate(-R2.x, -R2.y);
    const lg = g2.createLinearGradient(60, 0, 520, 0);
    lg.addColorStop(0, rgba(C.glow, 0.13)); lg.addColorStop(1, rgba(C.glow, 0));
    g2.fillStyle = lg; g2.fillRect(60, 900, 460, 420);
    SPR.hallStrip = { cv: cv2, ...R2 };
  }
  // ----- bloom (quarter res) -----
  {
    const S = 0.25, cv = mkCanvas(1080 * S, 1920 * S), g = cv.getContext('2d');
    g.scale(S, S);
    const gr = g.createRadialGradient(569, 947, 80, 569, 947, 1200);
    gr.addColorStop(0, rgba('#FFF1BE', 1)); gr.addColorStop(0.45, rgba('#FFD27A', 0.6)); gr.addColorStop(1, rgba('#FFB547', 0));
    g.fillStyle = gr; g.fillRect(0, 0, 1080, 1920);
    g.fillStyle = rgba('#FFB547', 0.22); g.fillRect(0, 0, 1080, 1920);
    SPR.bloom = cv;
  }
  // ----- vignette (quarter res) -----
  {
    const S = 0.25, cv = mkCanvas(1080 * S, 1920 * S), g = cv.getContext('2d');
    g.scale(S, S);
    const gr = g.createRadialGradient(540, 900, 520, 540, 900, 1240);
    gr.addColorStop(0, rgba('#2A111B', 0)); gr.addColorStop(0.55, rgba('#2A111B', 0.09)); gr.addColorStop(1, rgba('#2A111B', 0.26));
    g.fillStyle = gr; g.fillRect(0, 0, 1080, 1920);
    SPR.vig = cv;
  }
  // ----- static paper grain, full res RGBA (drawn once, never animated) -----
  {
    const S = 128, B = 2; // 2 px paper grain blocks (256 px period, compresses well)
    const tile = mkCanvas(S * B, S * B); const tctx = tile.getContext('2d');
    const small = mkCanvas(S, S); const sg = small.getContext('2d');
    const img = sg.createImageData(S, S), d = img.data;
    const r = rng(SEED + BASE.grain);
    for (let i = 0; i < S * S; i++) {
      const n = (r() - 0.5) * 2; // -1..1
      const a = Math.abs(n) * 0.050;
      if (n >= 0) { d[i * 4] = 255; d[i * 4 + 1] = 255; d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(a * 255); }
      else { d[i * 4] = 0; d[i * 4 + 1] = 0; d[i * 4 + 2] = 0; d[i * 4 + 3] = Math.round(a * 255); }
    }
    sg.putImageData(img, 0, 0);
    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(small, 0, 0, S * B, S * B);
    const cv = mkCanvas(1080, 1920), g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    for (let y = 0; y < 1920; y += S * B) for (let x = 0; x < 1080; x += S * B) g.drawImage(tile, x, y);
    SPR.grain = cv;
  }
  // ----- settled confetti (all 240 at rest; drawn as one layer from 25.45 s) -----
  {
    const R = { x: -45, y: 1130, w: 1180, h: 760 };
    const cv = mkCanvas(R.w, R.h), g = cv.getContext('2d');
    g.translate(-R.x, -R.y);
    for (const p of CONF) {
      const W = p.w * p.flipFlat * (64 / 40), Hh = p.hh * (64 / 26);
      g.save(); g.translate(p.tx, p.ty); g.rotate(p.rot0 + TAU * p.rotSpd * p.qs);
      g.drawImage(SPR.conf[p.colIdx][p.kind], -W / 2, -Hh / 2, W, Hh);
      g.restore();
    }
    SPR.confSettled = { cv, ...R };
  }
  // ----- streamer rest positions (drawn as one layer once settled at 20.72 s) -----
  {
    const R = { x: 10, y: 540, w: 1180, h: 1360 };
    const cv = mkCanvas(R.w, R.h), g = cv.getContext('2d');
    g.translate(-R.x, -R.y);
    for (const s of STREAMERS) {
      const pts = [];
      for (let k = 0; k <= 22; k++) {
        const ss = k / 22, u = ss - 0.5;
        const wave = s.amp * Math.sin(TAU * 1.0 * u + s.phase * 0.2);
        pts.push([s.cx + u * s.len * Math.cos(s.rang) - wave * Math.sin(s.rang), s.cy + u * s.len * Math.sin(s.rang) + wave * Math.cos(s.rang)]);
      }
      strokeRibbon(g, pts.map(p => [p[0] + 1, p[1] + 3.5]), rgba(C.inkSoft, 0.55), s.width + 4);
      strokeRibbon(g, pts, s.col, s.width);
      strokeRibbon(g, pts.map(p => [p[0] - 1.2, p[1] - 1.8]), 'rgba(255,255,255,0.42)', 2.4);
    }
    SPR.streamRest = { cv, ...R };
  }
}

function drawBackdrop(c, cam) {
  if (cam && Math.abs(cam.cx - 540) < 0.05 && Math.abs(cam.cy - 960) < 0.05 && Math.abs(cam.s * cam.mul - 1) < 0.0015 && cam.shx === 0 && cam.shy === 0 && cam.rot === 0) {
    c.drawImage(SPR.bg1, 0, 0);
    return;
  }
  const b = SPR.bg;
  c.drawImage(b.cv, b.x, b.y, b.w, b.h);
}
function drawVignette(c) {
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'multiply';
  c.drawImage(SPR.vig, 0, 0, 1080, 1920);
  c.restore();
}
function drawGrain(c) {
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(SPR.grain, 0, 0);
  c.restore();
}
function drawBloom(c, t) {
  const u = t - 18.90;
  if (u < 0 || u >= 0.75) return;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'screen';
  c.globalAlpha = 0.54 * Math.exp(-u / 0.16);
  c.drawImage(SPR.bloom, 0, 0, 1080, 1920);
  c.restore();
}
function drawHallWedgeFast(c, t) {
  const th = doorState(t).th;
  const m = clamp(Math.abs(th) / 75, 0, 1);
  if (m <= 0.001) return;
  c.save();
  c.globalCompositeOperation = 'screen';
  c.globalAlpha = m;
  c.drawImage(SPR.wedge, 80, 520, 720, 1280);
  c.restore();
}
function drawLightPoolsFast(c, t) {
  c.save();
  c.globalCompositeOperation = 'screen';
  const p = SPR.pool;
  c.drawImage(p.cv, p.x, p.y, p.w, p.h);
  const m = clamp(Math.abs(doorState(t).th) / 75, 0, 1);
  if (m > 0.001) {
    c.globalAlpha = m;
    const hs = SPR.hallStrip;
    c.drawImage(hs.cv, hs.x, hs.y, hs.w, hs.h);
  }
  c.restore();
}
function drawBokehFast(c, t) {
  const cols = [C.lamp, '#FF8E7A', '#A8F0D5'];
  c.save(); c.globalCompositeOperation = 'screen';
  for (let i = 0; i < 22; i++) {
    const b = BASE.bokeh + i;
    const x = 690 + 360 * HS(b, 1), y = 510 + 650 * HS(b, 2), r = 10 + 22 * HS(b, 3);
    const a = 0.10 + 0.22 * HS(b, 4), col = cols[i % 3];
    const dx = 5 * Math.sin(TAU * 0.05 * t + TAU * HS(b, 5));
    const d = r * 2.5;
    c.globalAlpha = Math.min(1, a * 1.9);
    c.drawImage(glowSprite(col), x + dx - d / 2, y - d / 2, d, d);
  }
  c.restore();
}

/* tree body drawn into the cached sprite (no lights, no star) */
function drawTreeBodyOnly(c) {
  rr(c, 846, 1160, 38, 100, 8); c.fillStyle = C.wood; c.fill();
  c.save(); rr(c, 846, 1160, 38, 100, 8); c.clip(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.5; c.fillStyle = C.wood; c.fillRect(846, 1180, 20, 90); c.restore();
  rr(c, 846, 1160, 38, 100, 8); c.strokeStyle = C.ink; c.lineWidth = SW_SET + 1; c.stroke();
  for (let i = TREE.tiers.length - 1; i >= 0; i--) {
    const T = TREE.tiers[i];
    tierPath(c, T); c.fillStyle = C.tree; c.fill();
    c.save(); tierPath(c, T); c.clip();
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.6; c.fillStyle = C.treeDark;
    const L = T.left, R = T.right;
    c.beginPath();
    c.moveTo(L[0], L[1] - 10);
    for (let k = 0; k <= 6; k++) { const u = k / 6; c.lineTo(lerp(L[0], R[0], u), lerp(L[1], R[1], u) - 18 + 10 * Math.sin(Math.PI * u)); }
    c.lineTo(R[0] + 20, R[1] + 60); c.lineTo(L[0] - 20, L[1] + 60); c.closePath(); c.fill();
    c.restore();
    c.strokeStyle = rgba(C.treeLight, 0.9); c.lineWidth = 3; c.lineCap = 'round';
    for (let k = 0; k < 9; k++) {
      const u = 0.12 + 0.76 * ((k + 0.5) / 9), hy = HS(6300 + i * 13 + k, 1), hy2 = HS(6300 + i * 13 + k, 2);
      const x0 = lerp(L[0], R[0], u) * 0.82 + T.top[0] * 0.18, y0 = lerp(L[1], R[1], u) * 0.72 + T.top[1] * 0.28 + 6;
      const ang = (60 + 60 * hy) * DEG, len = 22 + 16 * hy2;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + Math.cos(ang) * len * (u < 0.5 ? -1 : 1), y0 + Math.sin(ang) * len); c.stroke();
    }
    tierPath(c, T); c.strokeStyle = C.ink; c.lineWidth = SW_SET; c.lineJoin = 'round'; c.stroke();
  }
  for (const o of ORNAMENTS) {
    c.fillStyle = o[3]; c.beginPath(); c.arc(o[0], o[1], o[2], 0, TAU); c.fill();
    c.save(); c.beginPath(); c.arc(o[0], o[1], o[2], 0, TAU); c.clip();
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.arc(o[0] - o[2] * 0.35, o[1] + o[2] * 0.45, o[2] * 0.8, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(o[0] - o[2] * 0.35, o[1] - o[2] * 0.38, o[2] * 0.26, o[2] * 0.2, -0.5, 0, TAU); c.fill();
    c.restore();
    c.strokeStyle = C.ink; c.lineWidth = 3; c.beginPath(); c.arc(o[0], o[1], o[2], 0, TAU); c.stroke();
    c.fillStyle = C.gold; c.fillRect(o[0] - 5, o[1] - o[2] - 4, 10, 7);
    c.strokeStyle = C.ink; c.lineWidth = 2; c.strokeRect(o[0] - 5, o[1] - o[2] - 4, 10, 7);
  }
}
function drawTreeFast(c, t) {
  c.save();
  c.translate(TREE.pivot[0], TREE.pivot[1]);
  c.rotate(treeSwing(t) * DEG);
  c.translate(-TREE.pivot[0], -TREE.pivot[1]);
  const tr = SPR.tree;
  c.drawImage(tr.cv, tr.x, tr.y, tr.w, tr.h);
  // twinkling lights
  const lightDim = t < 18.90 ? (t <= 18.25 ? 1 : lerp(1, 0.45, smooth((t - 18.25) / 0.63))) : 1;
  const lcols = [C.lamp, '#FF8E7A', '#A8F0D5', '#FFE79A'];
  for (let i = 0; i < 26; i++) {
    const ti = i % 4, k = Math.floor(i / 4);
    const T = TREE.tiers[ti];
    const u = 0.12 + 0.76 * (k / 6);
    const x = lerp(T.left[0], T.right[0], u) * 0.9 + T.top[0] * 0.1;
    const y = lerp(T.left[1], T.right[1], u) * 0.86 + T.top[1] * 0.14 + 10;
    const h1 = HS(6500 + i, 1), h2 = HS(6500 + i, 2);
    const tw = 0.62 + 0.30 * Math.sin(TAU * (0.23 + 0.21 * h1) * t + TAU * h2);
    const a = clamp(tw * lightDim, 0, 1);
    const col = lcols[i % 4];
    c.globalAlpha = Math.min(1, a * 0.95);
    c.drawImage(glowSprite(col), x - 27, y - 27, 54, 54);
    c.globalAlpha = 1;
    c.fillStyle = rgba(col, a); c.beginPath(); c.arc(x, y, 6, 0, TAU); c.fill();
    c.fillStyle = `rgba(255,255,255,${0.7 * a})`; c.beginPath(); c.arc(x - 1.8, y - 1.8, 2.2, 0, TAU); c.fill();
  }
  // star
  c.save();
  c.translate(TREE.star[0], TREE.star[1]); c.rotate(starTilt(t) * DEG);
  starPath(c, 0, 0, 44, 20, 5);
  c.fillStyle = C.gold; c.fill();
  c.save(); starPath(c, 0, 0, 44, 20, 5); c.clip();
  c.fillStyle = rgba(C.goldLight, 0.85); c.beginPath(); c.moveTo(0, 0); c.lineTo(26, -44); c.lineTo(48, -30); c.lineTo(8, 8); c.closePath(); c.fill();
  c.fillStyle = rgba(C.goldDark, 0.45); c.beginPath(); c.moveTo(0, 0); c.lineTo(-40, 20); c.lineTo(-20, 44); c.lineTo(4, 8); c.closePath(); c.fill();
  c.restore();
  starPath(c, 0, 0, 44, 20, 5); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  c.restore();
  c.restore();
}

/* static sofa with the seated dip baked in */
function staticDip(x) { return 9 * Math.exp(-Math.pow((x - 690) / 85, 2)); }
function drawSofaBaked(c) {
  c.save();
  c.fillStyle = rgba(C.ink, 0.28); c.beginPath(); c.ellipse(805, 1378, 310, 25, 0, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(515, 1210); c.lineTo(515, 1035);
  c.bezierCurveTo(515, 1000, 545, 985, 580, 985); c.lineTo(1080, 985);
  c.bezierCurveTo(1110, 985, 1130, 1005, 1130, 1040); c.lineTo(1130, 1210); c.closePath();
  c.fillStyle = C.sofa; c.fill();
  c.save(); c.clip(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.sofaDark;
  c.fillRect(515, 985, 60, 230); c.fillRect(515, 1150, 620, 70);
  c.restore();
  c.save(); c.clip();
  const bg = c.createLinearGradient(0, 985, 0, 1070); bg.addColorStop(0, rgba(C.sofaLight, 0.7)); bg.addColorStop(1, rgba(C.sofaLight, 0));
  c.fillStyle = bg; c.fillRect(540, 985, 590, 90);
  c.restore();
  for (const [x, y, w, h, r] of [[535, 1012, 260, 190, 28], [806, 1012, 260, 190, 28]]) {
    rr(c, x, y, w, h, r); c.fillStyle = C.sofa; c.fill();
    c.save(); rr(c, x, y, w, h, r); c.clip();
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.4; c.fillStyle = C.sofaDark;
    c.fillRect(x, y + h - 34, w, 40); c.fillRect(x, y, 18, h);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = rgba(C.sofaLight, 0.75); c.fillRect(x + 22, y + 10, w - 44, 14);
    c.globalAlpha = 0.2; c.strokeStyle = C.ink; c.lineWidth = 2;
    for (let lx = x + 8; lx < x + w - 4; lx += 15) { c.beginPath(); c.moveTo(lx, y + 6); c.lineTo(lx, y + h - 6); c.stroke(); }
    c.restore();
    rr(c, x, y, w, h, r); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  }
  // seat (static seated dip)
  const dp = staticDip;
  const seatPath = () => {
    const sx = 548, sw = 550, sy = 1180, sh = 86, r = 28;
    c.beginPath();
    c.moveTo(sx + r, sy + dp(sx + r));
    for (let x = sx + r; x <= sx + sw - r; x += 10) c.lineTo(x, sy + dp(x));
    c.quadraticCurveTo(sx + sw, sy + dp(sx + sw), sx + sw, sy + r + dp(sx + sw));
    c.lineTo(sx + sw, sy + sh - r + dp(sx + sw)); c.quadraticCurveTo(sx + sw, sy + sh, sx + sw - r, sy + sh);
    c.lineTo(sx + r, sy + sh); c.quadraticCurveTo(sx, sy + sh, sx, sy + sh - r);
    c.lineTo(sx, sy + r + dp(sx)); c.quadraticCurveTo(sx, sy + dp(sx), sx + r, sy + dp(sx + r));
    c.closePath();
  };
  seatPath(); c.fillStyle = C.sofa; c.fill();
  c.save(); seatPath(); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.sofaDark; c.fillRect(548, 1232, 550, 40);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.2; c.strokeStyle = C.ink; c.lineWidth = 2;
  for (let lx = 556; lx < 1096; lx += 15) { c.beginPath(); c.moveTo(lx, 1180); c.lineTo(lx, 1268); c.stroke(); }
  c.restore();
  seatPath(); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  // front
  rr(c, 548, 1258, 550, 92, 16); c.fillStyle = C.sofa; c.fill();
  c.save(); rr(c, 548, 1258, 550, 92, 16); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.5; c.fillStyle = C.sofaDark; c.fillRect(548, 1258, 40, 92); c.fillRect(548, 1322, 550, 30);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.2; c.strokeStyle = C.ink; c.lineWidth = 2;
  for (let lx = 560; lx < 1096; lx += 15) { c.beginPath(); c.moveTo(lx, 1262); c.lineTo(lx, 1348); c.stroke(); }
  c.restore();
  rr(c, 548, 1258, 550, 92, 16); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  // far arm
  rr(c, 1055, 1090, 90, 268, 34); c.fillStyle = C.sofa; c.fill();
  c.save(); rr(c, 1055, 1090, 90, 268, 34); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.sofaDark; c.fillRect(1055, 1090, 24, 268); c.fillRect(1055, 1310, 90, 50);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.fillStyle = rgba(C.sofaLight, 0.8); c.fillRect(1082, 1098, 50, 18);
  c.restore();
  rr(c, 1055, 1090, 90, 268, 34); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  // feet
  for (const [x, y, w, h] of [[522, 1350, 30, 26], [1050, 1350, 30, 26]]) {
    rr(c, x, y, w, h, 6); c.fillStyle = C.wood; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  }
  // near arm
  rr(c, 500, 1085, 85, 272, 34); c.fillStyle = C.sofa; c.fill();
  c.save(); rr(c, 500, 1085, 85, 272, 34); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.sofaDark; c.fillRect(560, 1085, 30, 272); c.fillRect(500, 1312, 85, 50);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.2; c.strokeStyle = C.ink; c.lineWidth = 2;
  for (let lx = 510; lx < 585; lx += 15) { c.beginPath(); c.moveTo(lx, 1092); c.lineTo(lx, 1350); c.stroke(); }
  c.restore();
  rr(c, 500, 1085, 85, 272, 34); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  rr(c, 512, 1094, 60, 20, 10); c.fillStyle = rgba(C.sofaLight, 0.8); c.fill();
  c.restore();
}
function drawSofaFast(c, t) {
  const s = SPR.sofa;
  c.drawImage(s.cv, s.x, s.y, s.w, s.h);
}

/* ================= CHARACTERS ================= */
function ik2(sx, sy, hx, hy, u, v, bend) {
  let dx = hx - sx, dy = hy - sy;
  let d = Math.hypot(dx, dy) || 1e-4;
  const stretch = Math.min(1.15, Math.max(1, d / (u + v)));
  u *= stretch; v *= stretch;
  if (d > u + v) { const k = (u + v) / d; hx = sx + dx * k; hy = sy + dy * k; dx = hx - sx; dy = hy - sy; d = u + v; }
  const a = (d * d + u * u - v * v) / (2 * d);
  const h = Math.sqrt(Math.max(0, u * u - a * a));
  const ux = dx / d, uy = dy / d;
  return { jx: sx + ux * a + uy * h * bend, jy: sy + uy * a - ux * h * bend, hx, hy };
}
function capsulePath(c, ax, ay, bx, by, ra, rb) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1e-4;
  const nx = -dy / d, ny = dx / d;
  c.beginPath();
  c.arc(ax, ay, Math.max(0.1, ra), 0, TAU);
  c.arc(bx, by, Math.max(0.1, rb), 0, TAU);
  c.moveTo(ax + nx * ra, ay + ny * ra); c.lineTo(bx + nx * rb, by + ny * rb);
  c.lineTo(bx - nx * rb, by - ny * rb); c.lineTo(ax - nx * ra, ay - ny * ra); c.closePath();
}
function limb(c, ax, ay, bx, by, ra, rb, fill, ow = 3.5) {
  capsulePath(c, ax, ay, bx, by, ra + ow, rb + ow); c.fillStyle = C.ink; c.fill();
  capsulePath(c, ax, ay, bx, by, ra, rb); c.fillStyle = fill; c.fill();
}
function boneLeg(c, hx, hy, tx, ty, u, v, bend, w0, w1, w2, fill, ow = 3.5, footFill = null) {
  const r = ik2(hx, hy, tx, ty, u, v, bend);
  limb(c, hx, hy, r.jx, r.jy, w0 / 2, w1 / 2, fill, ow);
  limb(c, r.jx, r.jy, r.hx, r.hy, w1 / 2, w2 / 2, fill, ow);
  return r;
}
/* mitten hand: circle r21 + thumb 9x15; finger lines only when open */
function drawHand(c, x, y, ang, mode, fill, ow = 3.5, s = 1) {
  c.save(); c.translate(x, y); c.rotate(ang); c.scale(s, s);
  // outline passes then fill passes
  const thumbAng = -0.95;
  const tx = Math.cos(thumbAng) * 21, ty = Math.sin(thumbAng) * 21;
  const thumbP = mode === 'thumb';
  const drawShape = (grow, col) => {
    c.fillStyle = col;
    c.beginPath(); c.arc(0, 0, 21 + grow, 0, TAU); c.fill();
    if (thumbP) {
      // raised thumb (up in hand-local frame)
      c.beginPath(); c.ellipse(4, -26, 9.5 + grow, 18 + grow, 0.18, 0, TAU); c.fill();
    } else {
      c.beginPath(); c.ellipse(tx, ty, 9 + grow, 15 + grow, thumbAng + Math.PI / 2, 0, TAU); c.fill();
    }
    if (mode === 'point') { c.beginPath(); c.ellipse(27, -2, 8 + grow, 22 + grow, Math.PI / 2, 0, TAU); c.fill(); }
  };
  drawShape(ow, C.ink);
  drawShape(0, fill);
  if (mode === 'open' || mode === 'clasp') {
    c.strokeStyle = rgba(C.ink, 0.75); c.lineWidth = 3; c.lineCap = 'round';
    for (const k of [-7, 2, 11]) { c.beginPath(); c.moveTo(9, k); c.lineTo(20, k + 1); c.stroke(); }
  }
  if (thumbP) {
    // curled fingers across the fist
    c.strokeStyle = rgba(C.ink, 0.7); c.lineWidth = 3.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-14, -2); c.quadraticCurveTo(-2, 2, 10, -3); c.stroke();
    c.beginPath(); c.moveTo(-15, 6); c.quadraticCurveTo(-2, 10, 11, 5); c.stroke();
    c.beginPath(); c.moveTo(-11, 13); c.quadraticCurveTo(-1, 16, 8, 12); c.stroke();
    c.strokeStyle = rgba(C.ink, 0.55); c.lineWidth = 3;
    c.beginPath(); c.moveTo(-3, -24); c.lineTo(-2, -20); c.stroke();
  }
  // small highlight
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.beginPath(); c.ellipse(6, -9, 8, 5, -0.5, 0, TAU); c.fill();
  c.restore();
}
function limbAngle(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

/* ================= COURIER ================= */
function popperAt(t) {
  const v = evalMove(POPPER_MOVES, t);
  const x0 = v[0], y0 = v[1], rot = v[2], vis = v[3] > 0.5;
  let sc = 0.75 + 0.25 * ease('outCubic', clamp((t - 14.55) / 0.35));
  if (t > 20.05) sc = 1 - 0.25 * ease('inOutCubic', clamp((t - 20.05) / 0.25));
  let jx = 0;
  for (const [, lk] of POPPER_LOCKS) if (t >= lk) jx -= 5 * Math.exp(-(t - lk) / 0.035);
  const cs = Math.cos(rot * DEG), sn = Math.sin(rot * DEG);
  const x = x0 + jx * cs * sc, y = y0 + jx * sn * sc;
  return { x, y, rot, sc, vis, rotRad: rot * DEG };
}
function popperPoint(p, lx, ly) {
  const cs = Math.cos(p.rotRad), sn = Math.sin(p.rotRad);
  return [p.x + (lx * cs - ly * sn) * p.sc, p.y + (lx * sn + ly * cs) * p.sc];
}
function popperInverse(p, wx, wy) {
  const cs = Math.cos(-p.rotRad), sn = Math.sin(-p.rotRad);
  const dx = (wx - p.x) / p.sc, dy = (wy - p.y) / p.sc;
  return [dx * cs - dy * sn, dx * sn + dy * cs];
}

function courierState(t) {
  const v = evalMove(COURIER_MOVES, t);
  const s = {
    k: v[0], hx: v[1], hy: v[2], lean: v[3], headRot: v[4],
    hL: [v[5], v[6]], hR: [v[7], v[8]], fL: [v[9], v[10]], fR: [v[11], v[12]],
  };
  // pen taps (11.20, 11.45, 11.70): hR.y += 10*sin(pi*(t-tap)/.12)
  for (const tap of [11.20, 11.45, 11.70]) {
    const a = t - tap;
    if (a >= 0 && a < 0.12) s.hR[1] += 10 * Math.sin(Math.PI * a / 0.12);
  }
  const p = popperAt(t);
  if (p.vis) {
    if ((t >= 14.90 && t < 18.86) || (t >= 18.92 && t <= 20.05)) {
      s.hR = popperPoint(p, 215, 85);
      if (t < 18.86) s.hL = popperPoint(p, -45, 20);
    }
    // jolt: courier x same half
    let jx = 0;
    for (const [, lk] of POPPER_LOCKS) if (t >= lk) jx -= 2.5 * Math.exp(-(t - lk) / 0.035);
    s.hx += jx;
  }
  if (t >= 28.5) {
    const th = doorState(t).th;
    const hp = doorPoint(th, 0.88, 0.53);
    const k = smooth((t - 28.5) / 0.08);
    s.hR = [lerp(s.hR[0], hp[0], k), lerp(s.hR[1], hp[1], k)];
  }
  return s;
}

function courierGeom(t, st) {
  const k = st.k, lean = st.lean * DEG;
  const up = [Math.sin(lean), -Math.cos(lean)], right = [Math.cos(lean), Math.sin(lean)];
  const breath = -1 * Math.sin(TAU * 0.28 * t) * k * (t >= T_LOCK ? 1 : 1);
  const hip = [st.hx, st.hy];
  const torso = 240;
  const neck = [hip[0] + up[0] * (torso + breath) * k, hip[1] + up[1] * (torso + breath) * k];
  const sL = [hip[0] + up[0] * (torso - 8 + breath) * k - right[0] * 45 * k, hip[1] + up[1] * (torso - 8 + breath) * k - right[1] * 45 * k];
  const sR = [hip[0] + up[0] * (torso - 8 + breath) * k + right[0] * 45 * k, hip[1] + up[1] * (torso - 8 + breath) * k + right[1] * 45 * k];
  const hL = [hip[0] - right[0] * 30 * k, hip[1] - right[1] * 30 * k];
  const hR = [hip[0] + right[0] * 30 * k, hip[1] + right[1] * 30 * k];
  const hrot = lean + st.headRot * DEG;
  const hup = [-Math.sin(hrot), -Math.cos(hrot)];
  const headC = [neck[0] + hup[0] * 80 * k, neck[1] + hup[1] * 80 * k];
  return { k, lean, up, right, hip, neck, sL, sR, hL, hR, headC, hrot, breath };
}

function breathCourier(t) { return -1 * Math.sin(TAU * 0.28 * t); }

function drawCourierCoverBoot(c, fx, fy, scale, k) {
  c.save(); c.translate(fx, fy); c.scale(scale, scale);
  rr(c, -44, -22, 84, 52, 22); c.fillStyle = C.ink; c.fill();
  rr(c, -41, -19, 78, 46, 20); c.fillStyle = C.cover; c.fill();
  c.save(); rr(c, -41, -19, 78, 46, 20); c.clip();
  c.fillStyle = C.coverLight; c.fillRect(-41, -19, 78, 12); c.fillRect(-41, 10, 78, 20);
  c.fillStyle = 'rgba(255,255,255,0.4)'; c.globalCompositeOperation = 'screen';
  c.beginPath(); c.ellipse(-6, -8, 22, 6, -0.1, 0, TAU); c.fill();
  c.restore();
  // gathered upper cuff
  c.strokeStyle = C.ink; c.lineWidth = 4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-34, -15); c.quadraticCurveTo(0, -3, 34, -15); c.stroke();
  c.strokeStyle = rgba(C.ink, 0.5); c.lineWidth = 3;
  for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 12, -12); c.lineTo(i * 12 + 3, 2); c.stroke(); }
  c.restore();
}
function drawCourierBoot(c, fx, fy, k, coverOn, coverScale) {
  c.save(); c.translate(fx, fy); c.scale(k, k);
  // boot rounded shoe 65x36, toe right
  rr(c, -22, -10, 68, 38, 16); c.fillStyle = C.ink; c.fill();
  rr(c, -19, -7, 62, 32, 14); c.fillStyle = C.boot; c.fill();
  c.fillStyle = rgba('#5C6376', 0.8); rr(c, -14, 9, 52, 8, 4); c.fill();
  c.fillStyle = rgba(C.white, 0.2); c.beginPath(); c.ellipse(8, -2, 16, 4, -0.1, 0, TAU); c.fill();
  c.restore();
  if (coverOn) drawCourierCoverBoot(c, fx, fy + 2, k * coverScale, k);
}

function drawCourierLeg(c, t, st, g, which) {
  const isL = which === 'L';
  const hj = isL ? g.hL : g.hR, ft = isL ? st.fL : st.fR;
  const r = boneLeg(c, hj[0], hj[1], ft[0], ft[1], 145 * g.k, 145 * g.k, +1, 48 * g.k, 37 * g.k, 30 * g.k, C.trousers, 3.5 * g.k);
  // trouser cuff shadow
  const ang = limbAngle(r.jx, r.jy, r.hx, r.hy);
  c.fillStyle = rgba(C.ink, 0.25);
  c.beginPath(); c.arc(r.hx, r.hy, 16 * g.k, 0, TAU); c.fill();
  // boot + cover
  const snapT = isL ? 2.25 : 2.65;
  let cov = t >= snapT, cscale = 1;
  if (cov) {
    const kf = (t - snapT) * FPS;
    if (kf < 7) cscale = [1.25, 1.12, 0.94, 1.03, 1.0, 1.0, 1.0][Math.max(0, Math.floor(kf))];
  }
  drawCourierBoot(c, r.hx, r.hy, g.k, cov, cscale);
}

function drawCourierArm(c, t, st, g, which) {
  const isL = which === 'L';
  const S = isL ? g.sL : g.sR, H = isL ? st.hL : st.hR;
  const bendArm = isL ? +1 : -1;
  const r = ik2(S[0], S[1], H[0], H[1], 125 * g.k, 120 * g.k, bendArm);
  const fill = C.yellow;
  boneLeg(c, S[0], S[1], r.hx, r.hy, 125 * g.k, 120 * g.k, bendArm, 42 * g.k, 31 * g.k, 27 * g.k, fill, 3.5 * g.k);
  // sleeve cuff band
  const a = limbAngle(r.jx, r.jy, r.hx, r.hy);
  c.save(); c.translate(r.hx, r.hy); c.rotate(a);
  c.fillStyle = C.ink; rr(c, -16 * g.k, -15 * g.k, 12 * g.k, 30 * g.k, 4); c.fill();
  c.fillStyle = C.yellowLight; rr(c, -13.5 * g.k, -12.5 * g.k, 7 * g.k, 25 * g.k, 3); c.fill();
  c.restore();
  // hand
  let mode = 'grip';
  if (!isL) {
    if (t >= 24.42 && t < 26.2) mode = 'thumb';
    else if (t >= 9.3 && t < 11.15) mode = 'open';
  } else if (t >= 20.35 && t < 21.8) mode = 'open';
  drawHand(c, r.hx, r.hy, a, mode, C.coskin, 3.5 * g.k, g.k);
  return { r, a };
}

function drawCourierBag(c, t, st, g) {
  c.save();
  c.translate(g.hip[0], g.hip[1]); c.rotate(g.lean); c.scale(g.k, g.k);
  // drop shadow hint
  rr(c, -262, -250, 214, 258, 22); c.fillStyle = rgba(C.ink, 0.22); c.fill();
  // body
  rr(c, -269, -258, 214, 258, 22); c.fillStyle = C.yellow; c.fill();
  c.save(); rr(c, -269, -258, 214, 258, 22); c.clip();
  // cel shade left + bottom
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.55; c.fillStyle = C.yellowDark;
  c.fillRect(-269, -258, 30, 258); c.fillRect(-269, -22, 214, 30);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // highlight
  c.fillStyle = rgba(C.yellowLight, 0.75); rr(c, -224, -246, 150, 12, 6); c.fill();
  // reflective strip
  rr(c, -250, -54, 176, 20, 6); c.fillStyle = '#FFF3D6'; c.fill();
  c.fillStyle = rgba(C.ink, 0.35); for (let x = -246; x < -78; x += 24) c.fillRect(x, -54, 8, 20);
  c.strokeStyle = rgba(C.ink, 0.5); c.lineWidth = 3; rr(c, -250, -54, 176, 20, 6); c.stroke();
  c.restore();
  rr(c, -269, -258, 214, 258, 22); c.strokeStyle = C.ink; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();
  // side seam
  c.strokeStyle = rgba(C.ink, 0.35); c.lineWidth = 3;
  c.beginPath(); c.moveTo(-256, -200); c.lineTo(-256, -70); c.stroke();
  // label
  const lines = ['ГОСРАССТРЕЛ', 'ДОСТАВКА'];
  const px = fitPx(c, lines, 'narrow', 36, 31, 190);
  c.save(); c.translate(-162, -143); c.font = FONT.narrow(px); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = C.ink;
  c.fillText(lines[0], 0, -21); c.fillText(lines[1], 0, 21);
  c.restore();
  // top flap with opening animation
  const openK = smooth((t - 14.40) / 0.22) * (1 - smooth((t - 20.18) / 0.12));
  // dark opening
  c.save(); c.globalAlpha = openK; c.fillStyle = '#3B2A1A'; rr(c, -252, -272, 184, 26, 8); c.fill(); c.restore();
  c.save();
  c.translate(-262, -270 + 19); c.rotate(-65 * DEG * openK);
  rr(c, 0, -19, 200, 38, 13); c.fillStyle = C.yellow; c.fill();
  c.fillStyle = rgba(C.yellowLight, 0.8); rr(c, 12, -14, 150, 8, 4); c.fill();
  rr(c, 0, -19, 200, 38, 13); c.strokeStyle = C.ink; c.lineWidth = 7; c.stroke();
  c.restore();
  // tube stub on cover (0..14.64)
  if (t < 14.64) {
    const x = -203, w = 68, h = 177;
    rr(c, x - 17, -430, w, h, 14); c.fillStyle = C.kraft; c.fill();
    rr(c, x - 17, -430, w, 24, 12); c.fillStyle = C.gold; c.fill();
    c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
    c.strokeStyle = C.ink; rr(c, x - 17, -430, w, h, 14); c.lineWidth = 6; c.stroke();
    c.strokeStyle = rgba(C.kraftDark, 0.7); c.lineWidth = 4;
    c.beginPath(); c.moveTo(x - 14, -385); c.lineTo(x + 48, -360); c.stroke();
    c.beginPath(); c.moveTo(x - 14, -340); c.lineTo(x + 48, -315); c.stroke();
  }
  c.restore();
}

function drawCourierHead(c, t, st, g) {
  const k = g.k;
  c.save();
  c.translate(g.headC[0], g.headC[1]); c.rotate(g.hrot); c.scale(k, k);
  // ear
  ell(c, -43, 5, 11, 18); c.fillStyle = C.coskin; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  c.strokeStyle = rgba(C.coskinDark, 0.9); c.lineWidth = 3; c.beginPath(); c.arc(-43, 5, 7, 1.2, 4.6); c.stroke();
  // skull
  const skull = wobPts('couSkull', [[0, -64], [40, -58], [55, -25], [56, 15], [42, 48], [18, 62], [0, 64], [-24, 62], [-48, 42], [-55, 5], [-52, -32], [-30, -58]], 1.2);
  smoothPoly(c, skull); c.fillStyle = C.coskin; c.fill();
  c.save(); smoothPoly(c, skull); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.5; c.fillStyle = C.coskinDark;
  c.beginPath(); c.ellipse(-34, 26, 34, 46, 0.2, 0, TAU); c.fill();
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.ellipse(30, -2, 12, 22, -0.2, 0, TAU); c.fill();
  c.restore();
  smoothPoly(c, skull); c.strokeStyle = C.ink; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();
  // nose
  c.beginPath(); c.moveTo(42, 0); c.lineTo(69, 12); c.lineTo(43, 18); c.closePath();
  c.fillStyle = C.coskin; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  // beanie
  const cap = () => { c.beginPath(); c.moveTo(-61, -16); c.bezierCurveTo(-66, -70, -38, -92, 0, -92); c.bezierCurveTo(38, -92, 66, -70, 61, -16); c.closePath(); };
  cap(); c.fillStyle = C.beanie; c.fill();
  c.save(); cap(); c.clip();
  c.fillStyle = rgba('#454C63', 0.9); c.beginPath(); c.ellipse(-28, -58, 16, 30, 0.5, 0, TAU); c.fill();
  c.strokeStyle = rgba(C.ink, 0.4); c.lineWidth = 3;
  for (let x = -40; x <= 40; x += 16) { c.beginPath(); c.moveTo(x, -92); c.quadraticCurveTo(x * 0.6, -60, x * 0.5, -40); c.stroke(); }
  c.restore();
  cap(); c.strokeStyle = C.ink; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();
  // folded band
  rr(c, -64, -42, 128, 27, 9); c.fillStyle = '#373D52'; c.fill();
  c.strokeStyle = rgba(C.ink, 0.55); c.lineWidth = 3;
  for (let x = -50; x <= 50; x += 12) { c.beginPath(); c.moveTo(x, -38); c.lineTo(x, -19); c.stroke(); }
  rr(c, -64, -42, 128, 27, 9); c.strokeStyle = C.ink; c.lineWidth = 7; c.stroke();
  // eyes
  const blink = pulseAt(t, COU_BLINK, 0.13);
  const lift = smooth((t - 24.42) / 0.12) * (1 - smooth((t - 25.9) / 0.2)) * 5;
  for (const [ex, ey, isNear] of [[5, -7, false], [35, -7, true]]) {
    if (blink > 0.5) {
      c.strokeStyle = C.ink; c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(ex - 9, ey + 1); c.lineTo(ex + 9, ey + 1); c.stroke();
    } else {
      c.save();
      c.beginPath(); c.ellipse(ex, ey, 11, 8, 0, 0, TAU);
      c.fillStyle = '#FFF6E3'; c.fill(); c.clip();
      c.fillStyle = C.ink; c.beginPath(); c.arc(ex + 3, ey, 4, 0, TAU); c.fill();
      // top lid covers 45%
      c.fillStyle = C.coskin; c.fillRect(ex - 14, ey - 10, 28, 10 - 8 * 0.45 + 1);
      c.strokeStyle = C.ink; c.lineWidth = 4; c.beginPath(); c.moveTo(ex - 12, ey - 3.4); c.lineTo(ex + 12, ey - 3.4); c.stroke();
      c.restore();
      c.strokeStyle = C.ink; c.lineWidth = 4.5;
      c.beginPath(); c.ellipse(ex, ey, 11, 8, 0, 0, TAU); c.stroke();
    }
    // brow: straight 18 px
    c.save(); c.translate(ex + 1, -24 - (isNear ? lift : 0)); c.rotate(isNear ? -0.06 : 0.04);
    c.strokeStyle = C.ink; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-9, 0); c.lineTo(9, 0); c.stroke();
    c.restore();
  }
  // mouth
  const env = voiceEnv('courier', t);
  if (env > 0.10) {
    c.fillStyle = '#5A2A24'; ell(c, 29, 28, 9.5, 4 + 6.5 * env); c.fill();
    c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
  } else {
    c.strokeStyle = C.ink; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(19, 28); c.lineTo(39, 28); c.stroke();
  }
  // ear over beanie edge line
  c.restore();
}

function drawCourierConfetti(c, t, st, g) {
  if (t < 19.45 || t >= 28.75) return;
  const pts = [[-40, -226], [25, -231], [44, -205], [-15, -398], [14, -402], [39, -385]];
  c.save(); c.translate(g.hip[0], g.hip[1]); c.rotate(g.lean); c.scale(g.k, g.k);
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0], y = pts[i][1];
    c.save(); c.translate(x, y); c.rotate(i * 1.3 + 0.4);
    c.fillStyle = CONFETTI[(i * 3 + 2) % 8];
    if (i % 3 === 0) { c.beginPath(); c.arc(0, 0, 5.5, 0, TAU); c.fill(); }
    else if (i % 3 === 1) { c.fillRect(-6, -4.5, 12, 9); c.strokeStyle = 'rgba(28,31,38,0.5)'; c.lineWidth = 2; c.strokeRect(-6, -4.5, 12, 9); }
    else { c.beginPath(); c.moveTo(0, -6); c.lineTo(6, 5); c.lineTo(-6, 5); c.closePath(); c.fill(); }
    c.restore();
  }
  c.restore();
}

function drawCourierPen(c, t, st, g, armRes) {
  if (t < 11.15 || t >= 13.72 || !armRes) return;
  const { r, a } = armRes;
  c.save(); c.translate(r.hx, r.hy); c.rotate(a + 1.15); // pointing down-left from hand
  rr(c, 6, -5, 58, 10, 4); c.fillStyle = C.ink; c.fill();
  rr(c, 10, -2.5, 44, 5, 2); c.fillStyle = C.gold; c.fill();
  c.beginPath(); c.moveTo(62, -5); c.lineTo(74, 0); c.lineTo(62, 5); c.closePath(); c.fillStyle = C.ink; c.fill();
  c.restore();
}

function drawCourier(c, t, opts = {}) {
  if (t >= 28.75) return null;
  const st = courierState(t);
  const g = courierGeom(t, st);
  const nearSplit = (t >= 9.35 && t < 11.15) || (t >= 21.80 && t < 23.15);
  const liftedL = st.fL[1] < 1265, liftedR = st.fR[1] < 1265;
  if (!liftedL) drawCourierLeg(c, t, st, g, 'L');
  if (!liftedR) drawCourierLeg(c, t, st, g, 'R');
  drawCourierBag(c, t, st, g);
  drawCourierArm(c, t, st, g, 'L');
  drawCourierTorso(c, t, g);
  // neck
  limb(c, g.neck[0], g.neck[1], g.headC[0], g.headC[1], 22 * g.k, 20 * g.k, C.coskin, 3.5 * g.k);
  drawCourierHead(c, t, st, g);
  drawCourierConfetti(c, t, st, g);
  if (!nearSplit || opts.forceNear) {
    const r = drawCourierArm(c, t, st, g, 'R');
    drawCourierPen(c, t, st, g, r);
  }
  // raised legs + shoe covers pop in front so the blue covers read clearly
  if (liftedL) drawCourierLeg(c, t, st, g, 'L');
  if (liftedR) drawCourierLeg(c, t, st, g, 'R');
  return { st, g };
}
function drawCourierNearArm(c, t) {
  if (t >= 28.75) return;
  const st = courierState(t), g = courierGeom(t, st);
  const r = drawCourierArm(c, t, st, g, 'R');
  drawCourierPen(c, t, st, g, r);
}

function drawCourierTorso(c, t, g) {
  c.save();
  c.translate(g.hip[0], g.hip[1]); c.rotate(g.lean); c.scale(g.k, g.k);
  c.translate(0, g.breath);
  // torso rounded trapezoid: neck half 57, waist half 54, bottom 18 below hip
  const pts = wobPts('couTorso', [[-50, -244], [0, -248], [50, -244], [57, -226], [56, -150], [55, -70], [54, 6], [48, 19], [0, 22], [-48, 19], [-54, 6], [-55, -70], [-56, -150], [-57, -226]], 1.2);
  smoothPoly(c, pts); c.fillStyle = C.yellow; c.fill();
  c.save(); smoothPoly(c, pts); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.55; c.fillStyle = C.yellowDark;
  c.beginPath(); c.moveTo(-70, -250); c.lineTo(-34, -250); c.lineTo(-42, 30); c.lineTo(-70, 30); c.closePath(); c.fill();
  c.fillRect(-70, 8, 140, 20);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // straps
  c.fillStyle = '#3B4254'; c.fillRect(-36, -250, 11, 280); c.fillRect(30, -250, 11, 280);
  c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(-36, -250, 3, 280); c.fillRect(30, -250, 3, 280);
  // zip on right third
  c.strokeStyle = 'rgba(28,31,38,0.85)'; c.lineWidth = 5; c.setLineDash([7, 5]);
  c.beginPath(); c.moveTo(15, -244); c.lineTo(15, 20); c.stroke(); c.setLineDash([]);
  // reflective cream band
  c.fillStyle = '#FFF3D6'; c.fillRect(-70, -99, 140, 22);
  c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(-70, -99, 140, 5);
  c.fillStyle = 'rgba(28,31,38,0.25)'; c.fillRect(-70, -82, 140, 5);
  // light on right
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.beginPath(); c.moveTo(40, -244); c.lineTo(58, -220); c.lineTo(55, -20); c.lineTo(46, -20); c.closePath(); c.fill();
  c.restore();
  smoothPoly(c, pts); c.strokeStyle = C.ink; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();
  c.restore();
}

/* ================= CITIZEN ================= */
function exprAt(t) {
  let i = 0;
  for (let k = 0; k < EXPR_AT.length; k++) if (EXPR_AT[k][0] <= t) i = k;
  const cur = EXPR[EXPR_AT[i][1]];
  const ts = EXPR_AT[i][0];
  if (i > 0 && t < ts + 0.10 && EXPR_AT[i][1] !== 'passport') {
    const prev = EXPR[EXPR_AT[i - 1][1]];
    const u = smooth((t - ts) / 0.10);
    const mixArr = (a, b) => a.map((v, j) => lerp(v, b[j], u));
    const mk = (a, b) => { const o = {}; for (const key of Object.keys(a)) o[key] = lerp(a[key], b[key] || 0, u); return o; };
    return { eye: mixArr(prev.eye, cur.eye), pupil: mixArr(prev.pupil, cur.pupil), brow: mixArr(prev.brow, cur.brow), mouth: mk(prev.mouth, cur.mouth),
      chevron: lerp(prev.chevron || 0, cur.chevron || 0, u) };
  }
  return { eye: cur.eye.slice(), pupil: cur.pupil.slice(), brow: cur.brow.slice(), mouth: Object.assign({}, cur.mouth), chevron: cur.chevron || 0 };
}

function drawCitizen(c, t) {
  const v = evalMove(CITIZEN_MOVES, t);
  const st = {
    hx: v[0], hy: v[1], lean: v[2], headRot: v[3], headDx: v[4], headDy: v[5],
    hL: [v[6], v[7]], hR: [v[8], v[9]], fL: [v[10], v[11]], fR: [v[12], v[13]],
  };
  // spoon tremble .18-1.75
  if (t >= 0.18 && t < 1.75) st.hR[1] += 3 * Math.sin(TAU * 9 * t);
  // peek over the bowl shield: lift the head up to 13 px so eyes/brows read above the salad
  st.headDy += -13 * smooth((t - 16.02) / 0.18) * (1 - smooth((t - 18.82) / 0.08));
  // bowl anchor hands 15.60..21.80
  const b = bowlAt(t);
  if (t >= 15.60 && t <= 21.80) {
    st.hL = bowlLocalToWorld(b, -103, 0);
    st.hR = bowlLocalToWorld(b, 103, 0);
  }
  const lean = st.lean * DEG;
  const up = [Math.sin(lean), -Math.cos(lean)], right = [Math.cos(lean), Math.sin(lean)];
  const amp = ((t >= 10.80 && t < 11.40) || t >= 28.75) ? 1 : 2.5;
  const breath = -amp * Math.sin(TAU * 0.28 * t);
  const torso = 200;
  const hip = [st.hx, st.hy];
  const neck = [hip[0] + up[0] * (torso + breath), hip[1] + up[1] * (torso + breath)];
  const sL = [hip[0] + up[0] * (torso - 10 + breath) - right[0] * 62, hip[1] + up[1] * (torso - 10 + breath) - right[1] * 62];
  const sR = [hip[0] + up[0] * (torso - 10 + breath) + right[0] * 62, hip[1] + up[1] * (torso - 10 + breath) + right[1] * 62];
  const hipL = [hip[0] - right[0] * 38, hip[1] - right[1] * 38];
  const hipR = [hip[0] + right[0] * 38, hip[1] + right[1] * 38];
  const hrot = lean * 0.55 + st.headRot * DEG;
  const hup = [-Math.sin(hrot), -Math.cos(hrot)];
  const headC = [neck[0] + hup[0] * 92 + st.headDx, neck[1] + hup[1] * 92 + st.headDy + breath * 0.5];
  const g = { st, lean, up, right, hip, neck, sL, sR, hrot, headC, breath, b };

  // 1. legs (+ blanket: over thighs when seated, behind slippers once on the floor)
  const blanketEarly = (t >= 4.75 && t < 19.35);
  if (blanketEarly) drawBlanket(c, t, g);
  drawCitizenLeg(c, t, g, 'L');
  drawCitizenLeg(c, t, g, 'R');
  if (!blanketEarly) drawBlanket(c, t, g);
  // 3. far arm
  if (!(t >= 19.35)) {
    // far arm drawn behind torso; after 19.35 it is re-drawn in the forearms pass only (still draw here too for shoulder continuity)
  }
  drawCitizenArm(c, t, g, 'L', false);
  // 4. torso
  drawCitizenTorso(c, t, g);
  // 5. neck
  limb(c, neck[0] - up[0] * 4, neck[1] - up[1] * 4, headC[0] - hup[0] * 54, headC[1] - hup[1] * 54, 26, 25, C.ciskin, 3.5);
  // 6. head
  drawCitizenHead(c, t, g);
  // 7. near arm
  drawCitizenArm(c, t, g, 'R', false);
  return g;
}
function drawCitizenForearms(c, t) {
  // arms + hands redrawn above bowl/mound/receipt when hands hold something in front
  if (!((t >= 15.60 && t <= 21.80) || t >= 19.35)) return;
  const v = evalMove(CITIZEN_MOVES, t);
  const st = { hx: v[0], hy: v[1], lean: v[2], headRot: v[3], hL: [v[6], v[7]], hR: [v[8], v[9]] };
  const b = bowlAt(t);
  if (t >= 15.60 && t <= 21.80) { st.hL = bowlLocalToWorld(b, -103, 0); st.hR = bowlLocalToWorld(b, 103, 0); }
  const lean = st.lean * DEG;
  const up = [Math.sin(lean), -Math.cos(lean)], right = [Math.cos(lean), Math.sin(lean)];
  const amp = ((t >= 10.80 && t < 11.40) || t >= 28.75) ? 1 : 2.5;
  const breath = -amp * Math.sin(TAU * 0.28 * t);
  const hip = [st.hx, st.hy];
  const sL = [hip[0] + up[0] * (190 + breath) - right[0] * 62, hip[1] + up[1] * (190 + breath) - right[1] * 62];
  const sR = [hip[0] + up[0] * (190 + breath) + right[0] * 62, hip[1] + up[1] * (190 + breath) + right[1] * 62];
  const g = { st, sL, sR };
  drawCitizenArm(c, t, g, 'L', true);
  drawCitizenArm(c, t, g, 'R', true);
}

function drawCitizenLeg(c, t, g, which) {
  const isL = which === 'L';
  const hj = isL ? [g.hip[0] - g.right[0] * 38, g.hip[1] - g.right[1] * 38] : [g.hip[0] + g.right[0] * 38, g.hip[1] + g.right[1] * 38];
  const ft = isL ? g.st.fL : g.st.fR;
  const bend = isL ? -1 : +1;
  const fill = isL ? C.pants : mixHex(C.pants, C.pantsDark, 0.35);
  const r = boneLeg(c, hj[0], hj[1], ft[0], ft[1], 130, 130, bend, 54, 40, 32, fill, 3.5);
  // slipper
  drawSlipper(c, r.hx, r.hy + 8, isL ? -1 : 1, isL ? C.slipperL : C.slipperR);
}
function drawSlipper(c, x, y, side, fill) {
  c.save(); c.translate(x, y); c.rotate(side * 0.16);
  // fluffy cuff
  ell(c, 0, -13, 21, 10); c.fillStyle = C.deer; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  c.strokeStyle = rgba(C.ink, 0.3); c.lineWidth = 2.5;
  c.beginPath(); c.arc(-6, -11, 8, 0.3, 2.6); c.stroke(); c.beginPath(); c.arc(8, -10, 8, 0.2, 2.4); c.stroke();
  // slipper ell 38x20 with sole
  ell(c, 0, 6, 40, 21); c.fillStyle = C.ink; c.fill();
  ell(c, 0, 5, 36.5, 17.5); c.fillStyle = fill; c.fill();
  c.save(); ell(c, 0, 5, 36.5, 17.5); c.clip();
  if (side > 0) {
    // plaid pattern on right slipper
    c.strokeStyle = rgba('#F0D9A8', 0.55); c.lineWidth = 3;
    for (let i = -36; i <= 36; i += 13) { c.beginPath(); c.moveTo(i, -16); c.lineTo(i, 26); c.stroke(); }
    c.strokeStyle = rgba('#5A2E18', 0.55);
    for (let j = -10; j <= 24; j += 11) { c.beginPath(); c.moveTo(-40, j); c.lineTo(40, j); c.stroke(); }
  } else {
    c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.ellipse(-8, -1, 20, 5, -0.08, 0, TAU); c.fill();
  }
  c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(-40, 15, 80, 10);
  c.restore();
  c.restore();
}

function drawCitizenTorso(c, t, g) {
  c.save();
  c.translate(g.hip[0], g.hip[1]); c.rotate(g.lean);
  c.translate(0, g.breath);
  // pear: shoulder half 70, belly 75 at y-75, bottom 20 below hip
  const pts = wobPts('citTorso', [[-52, -193], [-24, -204], [0, -206], [24, -204], [52, -193], [68, -172], [73, -130], [75, -75], [70, -25], [59, 19], [30, 23], [0, 24], [-30, 23], [-59, 19], [-70, -25], [-75, -75], [-73, -130], [-68, -172]], 1.3);
  smoothPoly(c, pts); c.fillStyle = C.sweater; c.fill();
  c.save(); smoothPoly(c, pts); c.clip();
  // cel shadow lower-left
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.55; c.fillStyle = C.sweaterDark;
  c.beginPath(); c.moveTo(-90, -210); c.lineTo(-48, -210); c.quadraticCurveTo(-58, -100, -30, 30); c.lineTo(-90, 30); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-90, 2); c.quadraticCurveTo(0, 14, 90, -2); c.lineTo(90, 40); c.lineTo(-90, 40); c.closePath(); c.fill();
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // cream band (bandY -104, h 30)
  c.fillStyle = C.deer; c.fillRect(-90, -119, 180, 30);
  c.strokeStyle = rgba('#C9A273', 0.9); c.lineWidth = 3; c.setLineDash([6, 5]);
  c.beginPath(); c.moveTo(-90, -116); c.lineTo(90, -116); c.stroke();
  c.beginPath(); c.moveTo(-90, -92); c.lineTo(90, -92); c.stroke(); c.setLineDash([]);
  // deer pair
  drawDeer(c, -34, -68, 1.0, false); drawDeer(c, 32, -68, 1.0, true);
  // hem cream ribs 13 px
  c.fillStyle = C.deer; c.fillRect(-90, 10, 180, 18);
  c.strokeStyle = rgba('#C9A273', 0.9); c.lineWidth = 3;
  for (let x = -80; x <= 80; x += 11) { c.beginPath(); c.moveTo(x, 11); c.lineTo(x, 27); c.stroke(); }
  // highlight right shoulder
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.beginPath(); c.moveTo(40, -196); c.quadraticCurveTo(70, -170, 70, -110); c.lineTo(56, -112); c.quadraticCurveTo(56, -160, 32, -190); c.closePath(); c.fill();
  c.restore();
  smoothPoly(c, pts); c.strokeStyle = C.ink; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();
  c.restore();
}
function drawDeer(c, x, y, s, mirror) {
  c.save(); c.translate(x, y); c.scale(mirror ? -s : s, s);
  c.fillStyle = C.deer; c.strokeStyle = C.deer; c.lineWidth = 3.2; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.ellipse(0, 0, 14, 9, 0, 0, TAU); c.fill();
  // legs (13 px)
  c.beginPath();
  c.moveTo(-9, 6); c.lineTo(-10, 19); c.moveTo(-4, 7); c.lineTo(-4, 20);
  c.moveTo(4, 7); c.lineTo(4, 20); c.moveTo(9, 6); c.lineTo(11, 19); c.stroke();
  // neck up right 12
  c.beginPath(); c.moveTo(9, -4); c.lineTo(15, -17); c.stroke();
  // head 6x5
  c.beginPath(); c.ellipse(17, -20, 6.5, 5, 0.25, 0, TAU); c.fill();
  // antlers: two of three 8 px branches
  c.lineWidth = 2.6;
  c.beginPath();
  c.moveTo(15, -24); c.lineTo(12, -32); c.moveTo(13.5, -28); c.lineTo(18, -31); c.moveTo(13, -30); c.lineTo(8, -31);
  c.moveTo(19, -24); c.lineTo(23, -31); c.moveTo(21, -27.5); c.lineTo(26, -29);
  c.stroke();
  // tail
  c.beginPath(); c.moveTo(-13, -3); c.lineTo(-18, -7); c.stroke();
  c.restore();
}

function drawCitizenArm(c, t, g, which, front) {
  const isL = which === 'L';
  const S = isL ? g.sL : g.sR, H = isL ? g.st.hL : g.st.hR;
  const bend = +1;
  const fill = isL ? mixHex(C.sweater, C.sweaterDark, 0.32) : C.sweater;
  const r = ik2(S[0], S[1], H[0], H[1], 105, 100, bend);
  limb(c, S[0], S[1], r.jx, r.jy, 24.5, 18, fill, 3.5);
  limb(c, r.jx, r.jy, r.hx, r.hy, 18, 15, fill, 3.5);
  // cream cuff
  const a = limbAngle(r.jx, r.jy, r.hx, r.hy);
  c.save(); c.translate(r.hx, r.hy); c.rotate(a);
  c.fillStyle = C.ink; rr(c, -18, -17, 12, 34, 4); c.fill();
  c.fillStyle = C.deer; rr(c, -15.5, -14, 7, 28, 3); c.fill();
  c.restore();
  // hand (skin)
  let mode = 'grip';
  if (isL) {
    if (t >= 22.15) mode = 'open';
    else if (t >= 15.6 && t < 21.8) mode = 'grip';
  } else {
    if (t >= 3.95 && t < 4.2) mode = 'open';
  }
  drawHand(c, r.hx, r.hy, a, mode, C.ciskin, 3.5, 1);
  if (!front) g['arm' + which] = { r, a };
}

function drawCitizenHead(c, t, g) {
  const st = g.st;
  c.save();
  c.translate(g.headC[0], g.headC[1]); c.rotate(g.hrot);
  // ears
  for (const sx of [-75, 75]) {
    ell(c, sx, 2, 14, 19); c.fillStyle = C.ciskin; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 7; c.stroke();
    c.strokeStyle = rgba(C.ciskinDark, 0.95); c.lineWidth = 3.5; c.beginPath(); c.arc(sx, 3, 8, sx < 0 ? 1.6 : -1.4, sx < 0 ? 4.6 : 1.4, sx > 0); c.stroke();
  }
  // skull ell rx76 ry78 with wide jaw
  const skull = wobPts('citSkull', [[0, -80], [40, -74], [66, -48], [77, -10], [79, 16], [73, 44], [55, 66], [28, 80], [0, 82], [-28, 80], [-55, 66], [-73, 44], [-79, 16], [-77, -10], [-66, -48], [-40, -74]], 1.3);
  smoothPoly(c, skull); c.fillStyle = C.ciskin; c.fill();
  c.save(); smoothPoly(c, skull); c.clip();
  // cel shade left/lower
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.5; c.fillStyle = C.ciskinDark;
  c.beginPath(); c.ellipse(-66, 40, 46, 70, 0.25, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(0, 96, 100, 22, 0, 0, TAU); c.fill();
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // cheek patch (pale ellipse only)
  c.fillStyle = 'rgba(255,224,200,0.55)'; c.beginPath(); c.ellipse(40, 26, 16, 11, 0.2, 0, TAU); c.fill();
  // highlight
  c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.ellipse(36, -30, 18, 30, -0.45, 0, TAU); c.fill();
  // stubble: 26 fixed dots y 30..65
  c.fillStyle = rgba(C.stubble, 0.9);
  for (let k = 0; k < 26; k++) {
    const ax = -62 + 124 * HS(7100 + k, 1), ay = 32 + 36 * HS(7100 + k, 2);
    if (Math.abs(ax) < 20 && ay < 60) continue; // mouth zone
    if (Math.hypot(ax, ay - 17) < 17) continue; // nose zone
    if (Math.hypot(ax / 78, (ay - 10) / 78) > 0.93) continue;
    c.beginPath(); c.arc(ax, ay, 1.6 + 1.0 * HS(7100 + k, 3), 0, TAU); c.fill();
  }
  c.restore();
  smoothPoly(c, skull); c.strokeStyle = C.ink; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();

  // nose
  ell(c, 0, 17, 12.5, 14.5); c.fillStyle = C.ciskin; c.fill();
  c.save(); ell(c, 0, 17, 12.5, 14.5); c.clip();
  c.fillStyle = rgba(C.ciskinDark, 0.6); c.beginPath(); c.ellipse(-6, 22, 9, 12, 0.2, 0, TAU); c.fill(); c.restore();
  ell(c, 0, 17, 12.5, 14.5); c.strokeStyle = C.ink; c.lineWidth = 6.5; c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.4)'; c.beginPath(); c.ellipse(4, 11, 3.5, 4.5, -0.4, 0, TAU); c.fill();

  // ------- expression -------
  const ex = exprAt(t);
  // eye override
  let odx = 0, ody = 0;
  for (const row of EYES_AT) if (row[0] <= t) { odx = row[1]; ody = row[2]; }
  // blink
  let bl = 0;
  for (const [bs, bd] of CIZ_BLINK) bl = Math.max(bl, blink01(t, bs, bd));
  // pupils dart smooth: use target override directly
  const env = voiceEnv('citizen', t);
  for (const side of [-1, 1]) {
    const cx = side * 26, cy = -5;
    const rx = ex.eye[0], ry = ex.eye[1] * (1 - 0.93 * bl);
    if (ex.chevron > 0.5) {
      // squeeze: two inward chevrons 27 wide
      c.strokeStyle = C.ink; c.lineWidth = 8; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath();
      if (side < 0) { c.moveTo(cx - 13, cy - 12); c.lineTo(cx + 13, cy); c.lineTo(cx - 13, cy + 12); }
      else { c.moveTo(cx + 13, cy - 12); c.lineTo(cx - 13, cy); c.lineTo(cx + 13, cy + 12); }
      c.stroke();
    } else if (ry < 3.5) {
      c.strokeStyle = C.ink; c.lineWidth = 6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - rx, cy + 2); c.quadraticCurveTo(cx, cy + 8, cx + rx, cy + 2); c.stroke();
    } else {
      // sclera
      c.save();
      c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, TAU);
      c.fillStyle = '#FFFDF6'; c.fill(); c.clip();
      // subtle shade at top
      c.fillStyle = rgba('#C9B8B0', 0.35); c.beginPath(); c.ellipse(cx, cy - ry, rx * 1.1, ry * 0.45, 0, 0, TAU); c.fill();
      // pupil
      const pr = ex.pupil[0];
      const px = cx + ex.pupil[1] + odx + (ex.pupil[1] < 0 ? 0 : 0);
      const py = cy + ex.pupil[2] + ody;
      // clamp pupil inside eye
      const lim = 0.62;
      const ppx = cx + clamp(px - cx, -rx * lim - 2, rx * lim + 2), ppy = cy + clamp(py - cy, -ry * lim, ry * lim);
      c.fillStyle = '#2A1C1A'; c.beginPath(); c.arc(ppx, ppy, pr, 0, TAU); c.fill();
      c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(ppx - pr * 0.35, ppy - pr * 0.4, Math.max(1.4, pr * 0.32), 0, TAU); c.fill();
      c.restore();
      c.strokeStyle = C.ink; c.lineWidth = 5.5;
      c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, TAU); c.stroke();
      // heavy upper lid line
      c.strokeStyle = C.ink; c.lineWidth = 6; c.lineCap = 'round';
      c.beginPath(); c.ellipse(cx, cy, rx + 1, ry + 1, 0, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
    }
    // brow
    const bx = side * 28, by = -32 + ex.brow[2];
    const ang = (side < 0 ? ex.brow[0] : ex.brow[1]) * DEG;
    c.save(); c.translate(bx, by); c.rotate(ang);
    c.strokeStyle = C.ink; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-16, 0); c.lineTo(16, 0); c.stroke();
    c.restore();
  }
  // mouth
  drawCitizenMouth(c, ex.mouth, env, t);
  // hair: bedhead crown with 7 spikes
  const spikes = [[-65, -48], [-42, -85], [-17, -72], [5, -101], [24, -76], [53, -88], [68, -43]];
  const hairPts = [[-72, -18], [-70, -30]];
  for (const s of spikes) hairPts.push([s[0], s[1]]);
  hairPts.push([72, -16], [56, -46], [0, -58], [-56, -46]);
  // build sawtooth path: base left -> spikes -> base right -> crown along skull
  c.beginPath();
  c.moveTo(-76, -8);
  const valleys = [[-58, -36], [-31, -56], [-7, -52], [15, -60], [39, -55], [61, -38], [76, -20]];
  for (let i = 0; i < 7; i++) {
    c.lineTo(spikes[i][0], spikes[i][1]);
    c.lineTo(valleys[i][0], valleys[i][1]);
  }
  c.lineTo(77, -6);
  c.quadraticCurveTo(74, -30, 54, -42);
  c.quadraticCurveTo(0, -64, -54, -42);
  c.quadraticCurveTo(-74, -30, -76, -8);
  c.closePath();
  c.fillStyle = C.hair; c.fill();
  c.save(); c.clip();
  c.fillStyle = rgba('#7A543E', 0.85); c.beginPath(); c.ellipse(34, -70, 30, 12, -0.5, 0, TAU); c.fill();
  c.strokeStyle = rgba('#3A241A', 0.6); c.lineWidth = 3.5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-40, -36); c.quadraticCurveTo(-45, -55, -42, -74); c.stroke();
  c.beginPath(); c.moveTo(-8, -42); c.quadraticCurveTo(-12, -58, -17, -66); c.stroke();
  c.beginPath(); c.moveTo(22, -42); c.quadraticCurveTo(26, -58, 24, -68); c.stroke();
  c.beginPath(); c.moveTo(48, -38); c.quadraticCurveTo(52, -55, 53, -70); c.stroke();
  c.restore();
  c.strokeStyle = C.ink; c.lineWidth = 7; c.lineJoin = 'round'; c.stroke();
  c.restore();
}

function drawCitizenMouth(c, m, env, t) {
  const y0 = 45;
  const Hopen = (m.h || 0) + (m.talk || 0) * env;
  const w = m.w;
  if (Hopen >= 3.2) {
    const ry = Math.max(3, Hopen / 2);
    ell(c, 0, y0 + (ry > 8 ? 1 : 0), w / 2, ry);
    c.fillStyle = '#42191C'; c.fill();
    c.save(); c.clip();
    // tongue hint
    c.fillStyle = '#C2474B'; c.beginPath(); c.ellipse(0, y0 + ry * 0.75, w * 0.3, ry * 0.45, 0, 0, TAU); c.fill();
    // upper teeth
    if (ry > 6) { c.fillStyle = '#FFF6E3'; c.fillRect(-w * 0.36, y0 - ry, w * 0.72, Math.min(5, ry * 0.34)); }
    c.restore();
    ell(c, 0, y0 + (ry > 8 ? 1 : 0), w / 2, ry);
    c.strokeStyle = C.ink; c.lineWidth = 5.5; c.lineJoin = 'round'; c.stroke();
    return;
  }
  // stroke mouths
  c.strokeStyle = C.ink; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round';
  if (m.grit > 0.1) {
    c.lineWidth = 6.5;
    c.beginPath(); c.moveTo(-w / 2, y0); c.lineTo(w / 2, y0); c.stroke();
    c.lineWidth = 3.5;
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 5, y0 - 5); c.lineTo(i * 5, y0 + 5); c.stroke(); }
    return;
  }
  if (m.straight > 0.1) {
    c.beginPath(); c.moveTo(-w / 2, y0 + 2); c.lineTo(w / 2, y0 + 2); c.stroke();
    return;
  }
  const curve = (m.curve || 0) * 16;
  c.beginPath();
  c.moveTo(-w / 2, y0 - curve * 0.25);
  if (m.wavy > 0.1) {
    const n = 6;
    for (let i = 1; i <= n; i++) {
      const u = i / n, x = -w / 2 + w * u;
      const yy = y0 + Math.sin(u * TAU * 1.5 + 0.4) * 3.2 + curve * 0.3;
      c.lineTo(x, yy);
    }
  } else {
    c.quadraticCurveTo(0, y0 + curve + 4, w / 2, y0 - curve * 0.25);
  }
  c.stroke();
}

/* blanket */
function drawBlanket(c, t, g) {
  if (t >= 19.35) return;
  if (t >= 5.25) {
    // floor blanket
    const pts = [[590, 1435], [640, 1390], [700, 1410], [760, 1432], [728, 1452], [660, 1456], [624, 1448], [596, 1444]];
    smoothPoly(c, pts); c.fillStyle = C.blanket; c.fill();
    c.save(); smoothPoly(c, pts); c.clip();
    c.strokeStyle = rgba(C.blanketTrim, 0.6); c.lineWidth = 3;
    for (let i = -4; i < 12; i++) { c.beginPath(); c.moveTo(560 + i * 24, 1380); c.lineTo(590 + i * 24, 1480); c.stroke(); c.beginPath(); c.moveTo(560 + i * 24, 1480); c.lineTo(590 + i * 24, 1380); c.stroke(); }
    c.restore();
    smoothPoly(c, pts); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
    return;
  }
  const seated = [[595, 1135], [650, 1110], [735, 1112], [785, 1140], [798, 1270], [735, 1292], [655, 1288], [580, 1260]];
  const floor = [[590, 1435], [640, 1390], [700, 1410], [760, 1432], [728, 1452], [660, 1456], [624, 1448], [596, 1444]];
  let pts = seated, dx = 0, dy = 0, rot = 0;
  if (t >= 4.20) {
    const u = clamp((t - 4.20) / 1.05);
    const e = ease('inOutSine', u);
    pts = seated.map((p, i) => [lerp(p[0], floor[i][0], e), lerp(p[1], floor[i][1], e)]);
    dy = 0; rot = -8 * DEG * e;
  }
  // rotate around its center
  c.save();
  const cx = 690, cy = 1195;
  c.translate(cx, cy + dy); c.rotate(rot); c.translate(-cx, -cy);
  // make sure it follows the hip while seated
  c.translate(g.hip[0] - 680, g.hip[1] - 1190);
  smoothPoly(c, pts); c.fillStyle = g.lean ? C.blanket : C.blanket; c.fill();
  c.save(); smoothPoly(c, pts); c.clip();
  // grid pattern 42 px
  c.strokeStyle = rgba(C.blanketTrim, 0.65); c.lineWidth = 4;
  for (let i = -6; i < 10; i++) { c.beginPath(); c.moveTo(540 + i * 42, 1080); c.lineTo(540 + i * 42, 1320); c.stroke(); }
  for (let j = 0; j < 7; j++) { c.beginPath(); c.moveTo(540, 1110 + j * 42); c.lineTo(840, 1110 + j * 42); c.stroke(); }
  c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.moveTo(560, 1110); c.lineTo(640, 1108); c.lineTo(620, 1300); c.lineTo(560, 1300); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.beginPath(); c.ellipse(730, 1150, 40, 14, -0.1, 0, TAU); c.fill();
  c.restore();
  smoothPoly(c, pts); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  // fringe along bottom
  c.strokeStyle = rgba(C.blanketTrim, 0.95); c.lineWidth = 4; c.lineCap = 'round';
  for (let k = 0; k < 8; k++) {
    const p = pts[4 + (k % 4)], q = pts[4 + ((k + 1) % 4)];
    const u = (k % 4) / 3;
    const x = lerp(pts[4][0], pts[7][0], u), y = lerp(pts[4][1], pts[7][1], u);
  }
  c.restore();
}

/* ================= CAT ================= */
const CAT_POSE = {
  arch: { bx: 0, by: -64, brx: 58, bry: 36, back: 105, hx: 47, hy: -55, hr: 32, tail: 0, tailLen: 115, eyeOpen: 1, eyeR: 7, mouth: 0.25, earsBack: 0, spikes: 6, vbody: 0,
    paws: [[-42, 0], [-17, 0], [20, 0], [45, 0]] },
  peek: { bx: 0, by: -34, brx: 60, bry: 28, back: 18, hx: 35, hy: -57, hr: 32, tail: 3, tailLen: 95, eyeOpen: 1.25, eyeR: 9, mouth: 0, earsBack: 0, spikes: 0, vbody: 0,
    paws: [[-40, 0], [-16, 0], [18, 0], [42, 0]] },
  crouch: { bx: 0, by: -22, brx: 58, bry: 24, back: 6, hx: 39, hy: -35, hr: 32, tail: 1, tailLen: 100, eyeOpen: 0.5, eyeR: 6, mouth: 0, earsBack: 0.3, spikes: 0, vbody: 0,
    paws: [[-42, 0], [-16, 0], [20, 0], [44, 0]] },
  leap: { bx: 0, by: -30, brx: 80, bry: 25, back: 8, hx: 62, hy: -46, hr: 30, tail: 1, tailLen: 130, eyeOpen: 1.1, eyeR: 7, mouth: 0.7, earsBack: 1, spikes: 0, vbody: 0,
    paws: [[-65, 15], [-50, 10], [72, -18], [58, -10]] },
  star: { bx: 0, by: -28, brx: 38, bry: 54, back: 0, hx: 0, hy: -82, hr: 32, tail: 2, tailLen: 100, eyeOpen: 1, eyeR: 10, mouth: 0, earsBack: 0, spikes: 0, vbody: 1,
    paws: [[-34, -14], [34, -14], [-30, 26], [30, 26]] },
  surf: { bx: 0, by: -28, brx: 38, bry: 54, back: 0, hx: 0, hy: -82, hr: 32, tail: 2, tailLen: 100, eyeOpen: 1.3, eyeR: 11, mouth: 1, earsBack: 0.4, spikes: 0, vbody: 1,
    paws: [[-58, 4], [-20, -26], [58, 4], [20, -26]] },
  curl: { bx: 0, by: -28, brx: 75, bry: 34, back: 0, hx: 35, hy: -38, hr: 31, tail: 2, tailLen: 90, eyeOpen: 0.55, eyeR: 6, mouth: 0, earsBack: 0, spikes: 0, vbody: 0,
    paws: [[-30, 4], [-10, 8], [26, 8], [44, 2]] },
};
function mixPose(a, b, u) {
  const o = {};
  for (const k of Object.keys(a)) {
    if (k === 'paws') o.paws = a.paws.map((p, i) => [lerp(p[0], b.paws[i][0], u), lerp(p[1], b.paws[i][1], u)]);
    else o[k] = lerp(a[k], b[k] === undefined ? a[k] : b[k], u);
  }
  return o;
}
function catState(t) {
  let i = 0;
  for (let k = 0; k < CAT_TRACK.length; k++) if (CAT_TRACK[k][0] <= t) i = k;
  const cur = CAT_TRACK[i], prev = CAT_TRACK[Math.max(0, i - 1)];
  const p1 = cur.slice(3), p0 = prev.slice(3);
  const u = cur[1] > 0 ? clamp((t - cur[0]) / cur[1]) : 1;
  const isJump = cur[2] === 'jump';
  const e = ease(cur[2] === 'jump' ? 'linear' : cur[2], u);
  let x = lerp(p0[0], p1[0], e), y = lerp(p0[1], p1[1], e);
  let face = 1;
  const jumping = isJump && t >= cur[0] && t < cur[0] + cur[1];
  if (jumping) {
    const A = cur[0] < 20 ? 105 : 85;
    y -= A * 4 * u * (1 - u);
    face = cur[0] < 20 ? 1 : -1;
  } else if (cur[0] >= 28.8) face = -1;
  // pose crossfade .08s
  let pose;
  if (i === 0) pose = CAT_POSE[p1[2]];
  else {
    const pb = smooth(clamp((t - cur[0]) / 0.08));
    pose = mixPose(CAT_POSE[p0[2]], CAT_POSE[p1[2]], pb);
  }
  // landing squash .16s
  let sx = 1, sy = 1;
  for (const land of [15.80, 29.05]) {
    const a = t - land;
    if (a >= 0 && a < 0.16) { const k = Math.pow(1 - a / 0.16, 2); sx = 1 + 0.18 * k; sy = 1 - 0.22 * k; }
  }
  // mouth override
  let mouth = pose.mouth;
  if (t >= 15.76 && t < 16.00) mouth = Math.max(mouth, 0.9);
  return { i, x, y, sy: pose.by, pose, face, sx, syy: sy, jumping, mouth, trackT: cur[0], dur: cur[1] };
}

function drawCatTail(c, P, t) {
  let pts;
  const L = P.tailLen / 100;
  if (P.tail < 0.5) { // S upward
    pts = [[-46, -30], [-76, -52], [-92, -88], [-74, -120 * L]];
  } else if (P.tail < 1.5) { // straight trailing / up
    pts = [[-48, -26], [-82, -40], [-112 * L, -58], [-138 * L, -72]];
  } else if (P.tail < 2.5) { // curls around body/star
    const R = 48;
    pts = [[-26, -8], [-R - 4, -22], [-R - 2, -56], [-24, -82], [10, -92]];
    if (P.vbody < 0.5) pts = [[-40, -30], [-68, -26], [-74, -4], [-40, 2], [12, 6]];
  } else { // behind, low
    pts = [[-46, -16], [-78, -20], [-104, -16 * L - 10 * L]];
  }
  // outline
  for (let pass = 0; pass < 2; pass++) {
    const grow = pass === 0 ? 3.2 : 0;
    c.strokeStyle = pass === 0 ? C.ink : C.fur; c.lineWidth = (22 + grow * 2) * (pass === 0 ? 1 : 1); c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length - 1; k++) {
      const mx = (pts[k][0] + pts[k + 1][0]) / 2, my = (pts[k][1] + pts[k + 1][1]) / 2;
      c.quadraticCurveTo(pts[k][0], pts[k][1], mx, my);
    }
    const last = pts[pts.length - 1]; c.lineTo(last[0], last[1]);
    c.stroke();
  }
  // dark tip
  const tip = pts[pts.length - 1], pre = pts[pts.length - 2];
  c.strokeStyle = C.furDark; c.lineWidth = 22; c.lineCap = 'round';
  c.beginPath(); c.moveTo(lerp(pre[0], tip[0], 0.6), lerp(pre[1], tip[1], 0.6)); c.lineTo(tip[0], tip[1]); c.stroke();
}

function drawCat(c, t, st) {
  const P = st.pose, face = st.face;
  c.save();
  c.scale(face, 1);
  c.scale(st.sx, st.syy);
  // ---- tail behind ----
  drawCatTail(c, P, t);
  // ---- body ----
  const bodyPath = () => {
    if (P.vbody > 0.5) { c.beginPath(); c.ellipse(P.bx, P.by, P.brx, P.bry, 0, 0, TAU); return; }
    const rx = P.brx, topY = P.by - P.bry, by = P.by;
    const extra = Math.max(0, P.back - (Math.abs(by) + P.bry));
    smoothPoly(c, [
      [-rx * 0.98, -2], [-rx * 1.02, by * 0.75], [-rx * 0.86, topY * 0.82 - 4], [-rx * 0.45, topY - extra * 0.7 - 2],
      [0, topY - extra], [rx * 0.45, topY - extra * 0.7 - 2], [rx * 0.86, topY * 0.82 - 4], [rx * 1.0, by * 0.7], [rx * 0.92, -2],
      [rx * 0.4, -7], [-rx * 0.4, -7],
    ]);
  };
  // legs (rear + front) behind/under body
  const legPairs = [[[P.bx - P.brx * 0.55, P.by + P.bry * 0.45], P.paws[0]], [[P.bx - P.brx * 0.2, P.by + P.bry * 0.6], P.paws[1]],
    [[P.bx + P.brx * 0.45, P.by + P.bry * 0.5], P.paws[2]], [[P.bx + P.brx * 0.68, P.by + P.bry * 0.4], P.paws[3]]];
  for (const [a, b] of legPairs) {
    capsulePath(c, a[0], a[1], b[0], b[1], 9 + 3.2, 8 + 3.2); c.fillStyle = C.ink; c.fill();
    capsulePath(c, a[0], a[1], b[0], b[1], 9, 8); c.fillStyle = C.fur; c.fill();
    c.beginPath(); c.arc(b[0], b[1], 10 + 3.2, 0, TAU); c.fillStyle = C.ink; c.fill();
    c.beginPath(); c.arc(b[0], b[1], 10, 0, TAU); c.fillStyle = C.fur; c.fill();
    c.beginPath(); c.arc(b[0] + 2, b[1] + 1, 4, 0, TAU); c.fillStyle = rgba(C.furDark, 0.8); c.fill();
  }
  bodyPath(); c.fillStyle = C.fur; c.fill();
  c.save(); bodyPath(); c.clip();
  // cel shade lower
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.5; c.fillStyle = C.furDark;
  c.beginPath(); c.ellipse(P.bx - P.brx * 0.3, P.by + P.bry * 0.9, P.brx * 1.1, P.bry * 0.6, 0, 0, TAU); c.fill();
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // stripes 7 on back
  c.strokeStyle = C.furDark; c.lineWidth = 7; c.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    const sx = P.bx - P.brx * 0.56 + k * P.brx * 0.22;
    c.beginPath(); c.moveTo(sx, P.by - P.bry * 0.98);
    c.quadraticCurveTo(sx - 6, P.by - P.bry * 0.45, sx - 2, P.by - P.bry * 0.05); c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.ellipse(P.bx + P.brx * 0.35, P.by - P.bry * 0.55, P.brx * 0.3, P.bry * 0.2, -0.4, 0, TAU); c.fill();
  c.restore();
  bodyPath(); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  // arch fur spikes (6)
  const nSp = Math.round(P.spikes);
  if (nSp > 0) {
    const topY = P.by - P.bry;
    for (let k = 0; k < nSp; k++) {
      const u = (k + 0.5) / nSp;
      const x = P.bx - P.brx * 0.55 + u * P.brx * 1.1;
      const y = topY - 4 - 9 * Math.sin(Math.PI * u) - 2;
      c.beginPath(); c.moveTo(x - 9, y + 8); c.lineTo(x + 2, y - 8); c.lineTo(x + 10, y + 7); c.closePath();
      c.fillStyle = C.fur; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
    }
    bodyPath(); c.fillStyle = C.fur; c.fill();
    c.save(); bodyPath(); c.clip();
    c.strokeStyle = C.furDark; c.lineWidth = 7; c.lineCap = 'round';
    for (let k = 0; k < 4; k++) { const sx = P.bx - P.brx * 0.45 + k * P.brx * 0.3; c.beginPath(); c.moveTo(sx, P.by - P.bry + 6); c.lineTo(sx - 4, P.by - P.bry * 0.3); c.stroke(); }
    c.restore();
    bodyPath(); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  }
  // ---- head ----
  const hx = P.hx, hy = P.hy, hr = P.hr;
  // ears (behind head circle)
  for (const s of [-1, 1]) {
    const earBack = P.earsBack * 0.6 + (s > 0 && pulseAt(t, CAT_EARTWITCH, 0.16) > 0 && Math.sin(t * 40) > 0 ? -0.3 : 0);
    c.save(); c.translate(hx + s * hr * 0.55, hy - hr * 0.62); c.rotate(s * (0.18 - earBack));
    c.beginPath(); c.moveTo(-16, 10); c.lineTo(s * 4, -27); c.lineTo(17, 8); c.closePath();
    c.fillStyle = C.fur; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
    c.beginPath(); c.moveTo(-7, 6); c.lineTo(s * 3, -16); c.lineTo(9, 5); c.closePath(); c.fillStyle = '#F7B7CB'; c.fill();
    c.restore();
  }
  // head
  c.beginPath(); c.arc(hx, hy, hr, 0, TAU); c.fillStyle = C.fur; c.fill();
  c.save(); c.beginPath(); c.arc(hx, hy, hr, 0, TAU); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = C.furDark;
  c.beginPath(); c.ellipse(hx - hr * 0.35, hy + hr * 0.5, hr * 0.8, hr * 0.75, 0, 0, TAU); c.fill();
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // head stripes
  c.strokeStyle = C.furDark; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(hx - 2, hy - hr + 2); c.lineTo(hx - 2, hy - hr + 18); c.stroke();
  c.beginPath(); c.moveTo(hx + 11, hy - hr + 5); c.lineTo(hx + 9, hy - hr + 17); c.stroke();
  c.restore();
  c.beginPath(); c.arc(hx, hy, hr, 0, TAU); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  // muzzle (two ell 12x9) + nose
  for (const dx of [4, 24]) { c.beginPath(); c.ellipse(hx + dx, hy + 12, 13, 10, 0, 0, TAU); c.fillStyle = C.muzzle; c.fill(); }
  c.beginPath(); c.moveTo(hx + 8, hy + 4); c.lineTo(hx + 21, hy + 4); c.lineTo(hx + 14.5, hy + 11); c.closePath();
  c.fillStyle = C.catnose; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 3; c.lineJoin = 'round'; c.stroke();
  // mouth
  const mouthOpen = st.mouth;
  if (mouthOpen > 0.2) {
    c.beginPath(); c.ellipse(hx + 15, hy + 21, 7, 5 + 6 * mouthOpen, 0, 0, TAU);
    c.fillStyle = '#5A2530'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 3.5; c.stroke();
  } else {
    c.strokeStyle = C.ink; c.lineWidth = 3.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(hx + 14.5, hy + 11); c.lineTo(hx + 14.5, hy + 17);
    c.moveTo(hx + 14.5, hy + 17); c.quadraticCurveTo(hx + 9, hy + 21, hx + 5, hy + 17);
    c.moveTo(hx + 14.5, hy + 17); c.quadraticCurveTo(hx + 20, hy + 21, hx + 24, hy + 17); c.stroke();
  }
  // whiskers
  c.strokeStyle = rgba(C.ink, 0.85); c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(hx + 28, hy + 12); c.lineTo(hx + 52, hy + 7); c.moveTo(hx + 28, hy + 15); c.lineTo(hx + 54, hy + 16); c.moveTo(hx + 27, hy + 18); c.lineTo(hx + 50, hy + 25); c.stroke();
  c.beginPath(); c.moveTo(hx - 4, hy + 12); c.lineTo(hx - 24, hy + 6); c.moveTo(hx - 4, hy + 16); c.lineTo(hx - 26, hy + 18); c.stroke();
  // eyes
  const blink = pulseAt(t, CAT_BLINK, 0.13);
  const closed = blink > 0.45 || P.eyeOpen < 0.25 || (t >= 29.32 && P.vbody < 0.5 && P.hx > 20);
  const eyeR = P.eyeR * clamp(P.eyeOpen, 0.3, 1.3);
  for (const [ex, ey, er] of [[hx + 2, hy - 6, eyeR * 0.82], [hx + 22, hy - 8, eyeR]]) {
    if (closed) {
      c.strokeStyle = C.ink; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(ex - er, ey); c.quadraticCurveTo(ex, ey + 5, ex + er, ey); c.stroke();
    } else {
      c.beginPath(); c.ellipse(ex, ey, er + 1, er * (P.eyeOpen < 0.8 ? 0.62 : 0.92), 0, 0, TAU);
      c.fillStyle = C.cateye; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
      c.beginPath(); c.ellipse(ex + 1.5, ey, Math.max(2, er * 0.26), Math.min(er * 0.8, er * 1.05), 0, 0, TAU); c.fillStyle = C.ink; c.fill();
      c.beginPath(); c.arc(ex - er * 0.25, ey - er * 0.3, Math.max(1.2, er * 0.2), 0, TAU); c.fillStyle = '#FFFFFF'; c.fill();
    }
  }
  c.restore();
}

/* ================= CLERK (tablet local coords) ================= */
function clerkState(t) {
  let blink = 0;
  for (const [bs, bd] of CLERK_BLINK) blink = Math.max(blink, blink01(t, bs, bd));
  let gaze = [0, 0];
  for (const row of CLERK_GAZE) if (row[0] <= t) gaze = [row[1], row[2]];
  // B13: pupils centred on the lens
  if (t >= 26.20) gaze = [0, 0];
  let brow = 0;
  const bump = (t0, dur, v) => (t >= t0 && t < t0 + dur) ? v * Math.sin(Math.PI * (t - t0) / dur) : 0;
  brow += bump(6.40, 0.22, -4) + bump(9.10, 0.20, 3);
  if (t >= 27.20) brow += -2 * smooth((t - 27.20) / 0.2) * (1 - smooth((t - 28.6) / 0.15));
  let headY = 0;
  if (t >= 14.00 && t < 14.55) headY += 7 * Math.sin(Math.PI * (t - 14.00) / 0.55);
  headY += 1 * smooth((t - 26.35) / 0.25) * (1 - smooth((t - 27.20) / 0.3));
  const grilleOn = 1 - smooth((t - 26.35) / 0.12) * (1 - smooth((t - 27.20) / 0.15));
  const warm = 0.22 * smooth((t - 26.35) / 0.15) * (1 - smooth((t - 27.20) / 0.15));
  return { blink, gaze, brow, headY, grilleOn, warm };
}

function drawClerkBody(c, t) {
  const cs = clerkState(t);
  const env = voiceEnv('clerk', t);
  // soft glow behind head on the screen
  const gg = c.createRadialGradient(0, 0, 20, 0, 0, 150);
  gg.addColorStop(0, rgba(C.screenLight, 0.5)); gg.addColorStop(1, rgba(C.screenLight, 0));
  c.fillStyle = gg; c.fillRect(-113, -105, 226, 250);
  if (cs.warm > 0.001) { c.fillStyle = rgba('#FFB547', cs.warm); c.fillRect(-113, -105, 226, 250); }
  c.save();
  c.beginPath(); c.rect(-112, -102, 224, 246); c.clip();
  // bun
  ell(c, 0, -64, 33, 27); c.fillStyle = C.clhair; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  c.strokeStyle = rgba('#7A6468', 0.9); c.lineWidth = 3.5; c.beginPath(); c.arc(0, -64, 20, 3.4, 5.2); c.stroke();
  c.beginPath(); c.arc(-6, -66, 13, 3.3, 5.0); c.stroke();
  // hair back
  ell(c, 0, -22, 56, 48); c.fillStyle = C.clhair; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  // bust / cardigan trapezoid
  poly(c, [[-68, 88], [68, 88], [100, 152], [-100, 152]]); c.fillStyle = C.cardigan; c.fill();
  c.save(); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.45; c.fillStyle = '#3D5064'; c.fillRect(-100, 88, 34, 70); c.fillRect(-100, 132, 200, 30);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.25; c.strokeStyle = C.ink; c.lineWidth = 2.5;
  for (let x = -70; x <= 70; x += 12) { c.beginPath(); c.moveTo(x, 92); c.lineTo(x * 1.25, 142); c.stroke(); }
  c.restore();
  poly(c, [[-68, 88], [68, 88], [100, 152], [-100, 152]]); c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
  // blouse V
  poly(c, [[-24, 86], [24, 86], [0, 120]]); c.fillStyle = C.blouse; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
  c.strokeStyle = rgba(C.ink, 0.6); c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(-24, 86); c.lineTo(-2, 128); c.moveTo(24, 86); c.lineTo(2, 128); c.stroke();
  // neck
  rr(c, -17, 48, 34, 46, 8); c.fillStyle = C.clskin; c.fill();
  c.fillStyle = rgba(C.clskin, 0.001);
  c.save(); rr(c, -17, 48, 34, 46, 8); c.clip(); c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.4; c.fillStyle = '#B98C72'; c.fillRect(-17, 48, 34, 14); c.restore();
  rr(c, -17, 48, 34, 46, 8); c.strokeStyle = C.ink; c.lineWidth = 4.5; c.stroke();
  // head group
  c.save(); c.translate(0, cs.headY + 2.5 * env);
  // ears
  for (const sx of [-52, 52]) { ell(c, sx, 10, 8, 12); c.fillStyle = C.clskin; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 4.5; c.stroke(); }
  // head ell(0,8) rx52 ry63
  ell(c, 0, 8, 52, 63); c.fillStyle = C.clskin; c.fill();
  c.save(); ell(c, 0, 8, 52, 63); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.4; c.fillStyle = '#B98C72';
  c.beginPath(); c.ellipse(-34, 30, 26, 46, 0.2, 0, TAU); c.fill(); c.restore();
  ell(c, 0, 8, 52, 63); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  // hair cap with centre part
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(0, -56);
    c.bezierCurveTo(s * 34, -62, s * 58, -40, s * 55, -6);
    c.bezierCurveTo(s * 46, -26, s * 26, -38, s * 2, -42);
    c.closePath();
    c.fillStyle = C.clhair; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
  }
  c.strokeStyle = rgba('#8A7074', 0.9); c.lineWidth = 3;
  c.beginPath(); c.moveTo(-42, -38); c.quadraticCurveTo(-22, -48, -6, -50); c.stroke();
  c.beginPath(); c.moveTo(42, -38); c.quadraticCurveTo(22, -48, 6, -50); c.stroke();
  // eyes
  const gx = cs.gaze[0], gy = cs.gaze[1];
  for (const ex of [-25, 25]) {
    const ey = 7 + gy * 0.5;
    if (cs.blink > 0.5) {
      c.strokeStyle = C.ink; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(ex - 9, ey); c.lineTo(ex + 9, ey); c.stroke();
    } else {
      const eo = 1 - 0.85 * cs.blink;
      c.beginPath(); c.ellipse(ex, ey, 10.5, 7.5 * eo, 0, 0, TAU); c.fillStyle = '#FFFDF6'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 3; c.stroke();
      c.save(); c.beginPath(); c.ellipse(ex, ey, 10.5, 7.5 * eo, 0, 0, TAU); c.clip();
      c.beginPath(); c.arc(ex + gx * 0.8, ey + gy * 0.7, 4.3, 0, TAU); c.fillStyle = '#33231F'; c.fill();
      c.beginPath(); c.arc(ex + gx * 0.8 - 1.4, ey + gy * 0.7 - 1.6, 1.4, 0, TAU); c.fillStyle = '#FFFFFF'; c.fill();
      c.restore();
    }
    // brow
    c.save(); c.translate(ex - 1, -19 + cs.brow + gy * 0.25); c.rotate(ex < 0 ? -0.1 : 0.1);
    c.strokeStyle = C.clhair; c.lineWidth = 4.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-9, 0); c.lineTo(9, 0); c.stroke(); c.restore();
  }
  // glasses
  c.fillStyle = 'rgba(255,255,255,0.14)';
  for (const [x, y, w, h] of [[-43, -7, 36, 28], [7, -7, 36, 28]]) {
    rr(c, x, y, w, h, 6); c.fill();
  }
  c.strokeStyle = C.ink; c.lineWidth = 4.5; c.lineJoin = 'round';
  for (const [x, y, w, h] of [[-43, -7, 36, 28], [7, -7, 36, 28]]) { rr(c, x, y, w, h, 6); c.stroke(); }
  c.beginPath(); c.moveTo(-7, 4); c.quadraticCurveTo(0, 0, 7, 4); c.stroke();
  c.beginPath(); c.moveTo(-43, 2); c.lineTo(-52, 6); c.moveTo(43, 2); c.lineTo(52, 6); c.stroke();
  // glint on lenses
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-35, 2); c.lineTo(-28, -3); c.moveTo(15, 2); c.lineTo(22, -3); c.stroke();
  // nose
  c.strokeStyle = C.ink; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(0, 14); c.lineTo(-5, 28); c.lineTo(6, 28); c.stroke();
  // mouth (width 20, height 2+13*env)
  const mh = 2 + 13 * env;
  if (mh > 4) {
    c.beginPath(); c.ellipse(0, 42, 10, mh / 2, 0, 0, TAU); c.fillStyle = '#4A2226'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 3.5; c.stroke();
  } else {
    c.strokeStyle = C.ink; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(-10, 42); c.lineTo(10, 42); c.stroke();
  }
  c.restore();
  // intercom grille overlay rect [58,82,42,38]
  rr(c, 58, 82, 42, 38, 7); c.fillStyle = '#0F242C'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
  c.fillStyle = rgba(C.screenLight, 0.75);
  for (let i = 0; i < 12; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    c.beginPath(); c.arc(69 + col * 10, 92 + row * 7.2, 2.6, 0, TAU); c.fill();
  }
  // grille light
  const on = cs.grilleOn;
  c.beginPath(); c.arc(80, 75, 5, 0, TAU);
  c.fillStyle = mixHex('#4A4F55', '#FFE27A', on); c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 3; c.stroke();
  if (on > 0.05) { c.fillStyle = rgba('#FFE27A', 0.35 * on); c.beginPath(); c.arc(80, 75, 11, 0, TAU); c.fill(); }
  // reflection strip (never over eyes)
  c.fillStyle = 'rgba(255,255,255,0.08)';
  c.beginPath(); c.moveTo(-113, 96); c.lineTo(-72, 96); c.lineTo(-36, 144); c.lineTo(-77, 144); c.closePath(); c.fill();
  c.restore();
  // counter
  rr(c, -112, 125, 224, 20, 4); c.fillStyle = C.wood; c.fill();
  c.fillStyle = rgba(C.ink, 0.25); c.fillRect(-112, 125, 224, 5);
  rr(c, -112, 125, 224, 20, 4); c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
  c.strokeStyle = rgba(C.ink, 0.55); c.lineWidth = 3;
  for (let x = -86; x <= 86; x += 28) { c.beginPath(); c.moveTo(x, 131); c.lineTo(x, 139); c.stroke(); }
}

/* ================= PROPS ================= */
/* ----- bowl & salad ----- */
const BOWL_CUBES = [];
(function initSalad() {
  const r = rng(SEED ^ 0x51A7);
  const cols = [C.pea, C.carrot, C.ham, '#F7EED2'];
  let guard = 0;
  while (BOWL_CUBES.length < 34 && guard++ < 4000) {
    const x = -80 + 160 * r();
    const frac = clamp((x + 88) / 178);
    const topY = -65 - 55 * Math.pow(Math.sin(Math.PI * frac), 0.8);
    const yy = lerp(-72, topY + 10, r());
    const kind = Math.floor(r() * 4);
    const size = 8 + 6 * r(), rot = r() * Math.PI;
    BOWL_CUBES.push({ x, y: yy, size, rot, col: cols[kind], pea: kind === 0 });
  }
})();

function drawBowl(c, t) {
  const b = bowlAt(t);
  c.save();
  c.translate(b.x, b.y); c.rotate(b.rot * DEG);
  // contact shadow when on table
  // rim back
  ell(c, 0, -62, 105, 23); c.fillStyle = C.enamelRim; c.fill();
  ell(c, 0, -62, 96, 18); c.fillStyle = mixHex(C.salad, C.enamelRim, 0.55); c.fill();
  // salad (jiggle)
  const sq = saladJiggle(t);
  c.save();
  c.translate(0, -64); c.scale(1, sq); c.translate(0, 64);
  const mound = () => {
    c.beginPath(); c.moveTo(-88, -65);
    c.bezierCurveTo(-72, -103, -43, -94, -22, -113);
    c.bezierCurveTo(9, -128, 37, -102, 55, -103);
    c.bezierCurveTo(80, -91, 87, -78, 90, -65);
    c.closePath();
  };
  mound(); c.fillStyle = C.salad; c.fill();
  c.save(); mound(); c.clip();
  // shade
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.35; c.fillStyle = '#C9B27A';
  c.beginPath(); c.ellipse(-50, -78, 60, 30, 0.2, 0, TAU); c.fill();
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // cubes
  for (const q of BOWL_CUBES) {
    c.save(); c.translate(q.x, q.y + 2); c.rotate(q.rot);
    c.fillStyle = 'rgba(28,31,38,0.18)'; rr(c, -q.size / 2 + 1.5, -q.size / 2 + 1.5, q.size, q.size * 0.8, 2); c.fill();
    if (q.pea) { c.beginPath(); c.arc(0, 0, 5.2, 0, TAU); c.fillStyle = q.col; c.fill(); c.strokeStyle = 'rgba(28,31,38,0.45)'; c.lineWidth = 1.6; c.stroke(); }
    else { rr(c, -q.size / 2, -q.size / 2, q.size, q.size * 0.8, 2.5); c.fillStyle = q.col; c.fill(); c.strokeStyle = 'rgba(28,31,38,0.4)'; c.lineWidth = 1.8; c.stroke(); }
    c.restore();
  }
  c.restore();
  mound(); c.strokeStyle = 'rgba(28,31,38,0.55)'; c.lineWidth = 3; c.lineJoin = 'round'; c.stroke();
  c.restore();
  // bowl body
  const body = () => {
    c.beginPath(); c.moveTo(-103, -60);
    c.bezierCurveTo(-98, 25, -68, 61, -42, 63);
    c.lineTo(42, 63); c.bezierCurveTo(68, 61, 98, 25, 103, -60);
    c.closePath();
  };
  body(); c.fillStyle = C.enamel; c.fill();
  c.save(); body(); c.clip();
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.55; c.fillStyle = C.cream;
  c.beginPath(); c.moveTo(-110, -70); c.lineTo(-58, -70); c.quadraticCurveTo(-62, 20, -30, 70); c.lineTo(-110, 70); c.closePath(); c.fill();
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.ellipse(48, -8, 9, 30, 0.25, 0, TAU); c.fill();
  c.restore();
  // foot
  ell(c, 0, 58, 43, 13); c.fillStyle = C.cream; c.fill();
  // outline
  body(); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  c.beginPath(); c.moveTo(-43, 66); c.lineTo(43, 66); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineCap = 'round'; c.stroke();
  // rim front lip
  ell(c, 0, -62, 105, 23); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  c.beginPath(); c.ellipse(0, -62, 105, 23, 0, 0.06, Math.PI - 0.06); c.strokeStyle = C.enamelRim; c.lineWidth = 8; c.stroke();
  // label ОЛИВЬЕ
  const px = fitPx(c, 'ОЛИВЬЕ', 'black', 34, 29, 158);
  txt(c, 'ОЛИВЬЕ', 0, 8, 'black', px, C.ink);
  c.restore();
}

/* ----- spoon, gob, splash ----- */
function spoonAt(t, hand, bowl) {
  // returns {x,y,ang(deg),gob}
  const b = bowl;
  const bowlPt = (lx, ly) => bowlLocalToWorld(b, lx, ly);
  if (t < 5.25) return { x: hand[0], y: hand[1], ang: 34 };
  if (t < 5.41) {
    const e = smooth((t - 5.25) / 0.16);
    const h0 = evalCitizenHands(5.25).hR;
    const tgt = bowlPt(30, -88);
    return { x: lerp(h0[0], tgt[0], e), y: lerp(h0[1], tgt[1], e), ang: lerp(34, 0, e) };
  }
  if (t < 21.80) { const p = bowlPt(30, -100); return { x: p[0], y: p[1], ang: 0 }; }
  const p0 = bowlPt(30, -100);
  const e = smooth(clamp((t - 21.80) / 0.24));
  return { x: lerp(p0[0], hand[0], e), y: lerp(p0[1], hand[1], e), ang: 22 * e };
}
function evalCitizenHands(t) {
  const v = evalMove(CITIZEN_MOVES, t);
  return { hL: [v[6], v[7]], hR: [v[8], v[9]] };
}
function drawSpoonProp(c, x, y, angDeg, gobShift) {
  c.save(); c.translate(x, y); c.rotate(angDeg * DEG);
  // handle
  rr(c, -6.5, -88, 13, 96, 6); c.fillStyle = C.ink; c.fill();
  rr(c, -3.5, -85, 7, 90, 3.5); c.fillStyle = '#CFD5D8'; c.fill();
  rr(c, -3.5, -85, 3, 90, 1.5); c.fillStyle = '#EDF1F3'; c.fill();
  // bowl head
  ell(c, 0, -101, 21.5, 15.5); c.fillStyle = C.ink; c.fill();
  ell(c, 0, -101, 18.5, 12.5); c.fillStyle = '#CFD5D8'; c.fill();
  ell(c, -1, -100, 12, 8); c.fillStyle = '#8F999E'; c.fill();
  ell(c, 1, -103, 9, 5, -0.2); c.fillStyle = 'rgba(255,255,255,0.45)'; c.fill();
  if (gobShift !== null && gobShift !== undefined) {
    c.save(); c.translate(0, gobShift);
    // gob ell 23x16 with 3 cubes
    ell(c, 0, -106, 24, 17.5); c.fillStyle = C.ink; c.fill();
    ell(c, 0, -106, 21, 14.5); c.fillStyle = '#EADFB4'; c.fill();
    c.fillStyle = C.pea; c.beginPath(); c.arc(-8, -108, 5, 0, TAU); c.fill();
    c.fillStyle = C.carrot; rr(c, 1, -113, 9, 8, 2); c.fill();
    c.fillStyle = C.ham; rr(c, -3, -102, 9, 7, 2); c.fill();
    c.restore();
  }
  c.restore();
}
function drawGob(c, t, hand, bowl) {
  if (t >= 3.30) return;
  if (t < 2.95) {
    const s = spoonAt(t, hand, bowl);
    drawSpoonPropGobOnly(c, s.x, s.y, s.ang, 0);
    return;
  }
  const s0 = spoonAt(2.95, evalCitizenHands(2.95).hR, bowlAt(2.95));
  const s1 = spoonAt(3.12, evalCitizenHands(3.12).hR, bowlAt(3.12));
  if (t < 3.12) {
    const k = (t - 2.95) / 0.17;
    c.save(); c.translate(s0.x, s0.y); c.rotate(s0.ang * DEG); c.translate(0, 24 * k);
    drawGobShape(c, 0, -106);
    c.restore();
    return;
  }
  // fall 3.12 -> 3.30 inQuad to salad top [815,1170]
  c.save(); c.translate(s1.x, s1.y); c.rotate(s1.ang * DEG);
  const hx = 0, hy = -82; // slid 24 px
  const cs = Math.cos(s1.ang * DEG), sn = Math.sin(s1.ang * DEG);
  const wx = s1.x + hx * cs - hy * sn, wy = s1.y + hx * sn + hy * cs;
  c.restore();
  const u = clamp((t - 3.12) / 0.18), e = u * u;
  drawGobShape(c, lerp(wx, 815, e), lerp(wy, 1170, e) - 10 * Math.sin(Math.PI * u));
}
function drawGobShape(c, x, y) {
  c.save(); c.translate(x, y);
  ell(c, 0, 0, 24, 17.5); c.fillStyle = C.ink; c.fill();
  ell(c, 0, 0, 21, 14.5); c.fillStyle = '#EADFB4'; c.fill();
  c.fillStyle = C.pea; c.beginPath(); c.arc(-8, -2, 5, 0, TAU); c.fill();
  c.fillStyle = C.carrot; rr(c, 1, -7, 9, 8, 2); c.fill();
  c.fillStyle = C.ham; rr(c, -3, 4, 9, 7, 2); c.fill();
  c.restore();
}
function drawSpoonPropGobOnly(c, x, y, ang, extra) {
  c.save(); c.translate(x, y); c.rotate(ang * DEG); c.translate(0, extra);
  drawGobShape(c, 0, -106);
  c.restore();
}
function drawSplash(c, t) {
  const a = t - 3.30;
  if (a < 0 || a >= 0.22) return;
  const u = a / 0.22;
  const cols = [C.pea, C.carrot, C.ham, '#F7EED2', C.pea];
  for (let i = 0; i < 5; i++) {
    const ang = (-150 + i * 60) * DEG, d = 35 * u;
    const x = 815 + Math.cos(ang) * d, y = 1170 + Math.sin(ang) * d + 60 * u * u;
    c.save(); c.translate(x, y); c.rotate(i + u * 4);
    c.globalAlpha = 1 - u * 0.7;
    c.fillStyle = cols[i]; c.strokeStyle = C.ink; c.lineWidth = 3;
    if (i === 0) { c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fill(); c.stroke(); }
    else { rr(c, -5, -5, 10, 10, 2); c.fill(); c.stroke(); }
    c.restore();
  }
}

/* ----- tablet ----- */
let _tablet = { x: 0, y: 0, sc: 1, rot: 0, vis: false };
function tabletAt(t) {
  const v = evalMove(TABLET_MOVES, t);
  return { x: v[0], y: v[1], sc: v[2], rot: v[3], vis: v[4] > 0.5 && t < 28.75 };
}
function drawTablet(c, t) {
  const tb = tabletAt(t);
  if (!tb.vis) return;
  c.save(); c.translate(tb.x, tb.y); c.rotate(tb.rot * DEG); c.scale(tb.sc, tb.sc);
  // shadow
  rr(c, -121, -160, 250, 330, 25); c.fillStyle = 'rgba(28,31,38,0.25)'; c.fill();
  // body
  rr(c, -125, -165, 250, 330, 25); c.fillStyle = C.ink; c.fill();
  c.strokeStyle = '#596575'; c.lineWidth = 4; rr(c, -121, -161, 242, 322, 22); c.stroke();
  // screen bg
  const on = clamp((t - 5.28) / 0.07);
  rr(c, -113, -103, 226, 247, 10); c.fillStyle = '#0E2833'; c.fill();
  if (on > 0) {
    c.save();
    c.globalAlpha = on;
    rr(c, -113, -103, 226, 247, 10); c.clip();
    const g = c.createLinearGradient(-113, -103, 113, 144);
    g.addColorStop(0, C.screenLight); g.addColorStop(0.55, mixHex(C.screenLight, C.screen, 0.6)); g.addColorStop(1, C.screen);
    c.fillStyle = g; c.fillRect(-113, -103, 226, 247);
    drawClerkBody(c, t);
    c.restore();
  }
  // window frame (cream line around screen, w7, corners 8)
  rr(c, -110, -100, 220, 241, 9); c.strokeStyle = C.cream; c.lineWidth = 7; c.stroke();
  // header
  rrTop(c, -113, -151, 226, 44, 12); c.fillStyle = '#176982'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.12)'; rrTop(c, -113, -151, 226, 14, 12); c.fill();
  const hpx = fitPx(c, 'ОКНО № 1 · ОНЛАЙН', 'narrow', 32, 27, 212);
  txt(c, 'ОКНО № 1 · ОНЛАЙН', 0, -128, 'narrow', hpx, C.white);
  // camera dot
  c.beginPath(); c.arc(0, -158, 3.2, 0, TAU); c.fillStyle = '#0D1B22'; c.fill();
  c.strokeStyle = '#596575'; c.lineWidth = 1.5; c.stroke();
  // bezel highlight
  c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-98, 160); c.lineTo(40, 160); c.stroke();
  c.restore();
}

/* ----- clipboard ----- */
function drawClipboard(c, t) {
  const v = evalMove(CLIPBOARD_MOVES, t);
  if (v[4] < 0.5 || t >= 13.80) return;
  const x = v[0], y = v[1], sc = v[2], rot = v[3];
  c.save(); c.translate(x, y); c.rotate(rot * DEG); c.scale(sc, sc);
  rr(c, -54, -68, 120, 150, 10); c.fillStyle = 'rgba(28,31,38,0.25)'; c.fill();
  rr(c, -60, -75, 120, 150, 10); c.fillStyle = C.wood; c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  rr(c, -50, -61, 100, 124, 4); c.fillStyle = '#FFFDF6'; c.fill();
  c.strokeStyle = rgba(C.ink, 0.5); c.lineWidth = 3; c.stroke();
  const portrait = t >= 10.85;
  if (portrait) {
    c.save();
    c.beginPath(); c.rect(-39, -49, 54, 72); c.clip();
    c.fillStyle = '#C7E5E7'; c.fillRect(-39, -49, 54, 72);
    drawPassportFace(c, -12, -22, 0.36);
    c.restore();
    c.strokeStyle = C.ink; c.lineWidth = 3; c.strokeRect(-39, -49, 54, 72);
  } else {
    c.strokeStyle = '#B9B3A8'; c.lineWidth = 5; c.lineCap = 'round';
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(-36, -38 + i * 18); c.lineTo(36 - (i % 2) * 14, -38 + i * 18); c.stroke(); }
  }
  // clip
  rr(c, -24, -79, 48, 22, 6); c.fillStyle = '#6B7785'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  c.beginPath(); c.arc(0, -71, 4.5, 0, TAU); c.fillStyle = C.ink; c.fill();
  c.restore();
}

/* passport face used on mini portrait and receipt etc. */
function drawPassportFace(c, cx, cy, s) {
  c.save(); c.translate(cx, cy); c.scale(s, s);
  // shoulders
  rr(c, -130, 150, 260, 140, 60); c.fillStyle = C.sweater; c.fill();
  // neck
  rr(c, -26, 100, 52, 64, 10); c.fillStyle = C.ciskin; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 8; c.stroke();
  // head
  ell(c, 0, 0, 92, 96); c.fillStyle = C.ciskin; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 9; c.stroke();
  // hair flat
  c.beginPath(); c.moveTo(-90, -22); c.quadraticCurveTo(-70, -98, 0, -98); c.quadraticCurveTo(70, -98, 90, -22); c.quadraticCurveTo(0, -60, -90, -22); c.closePath();
  c.fillStyle = C.hair; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 9; c.stroke();
  // neutral eyes
  for (const ex of [-38, 38]) {
    ell(c, ex, 4, 24, 20); c.fillStyle = '#FFFDF6'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 7; c.stroke();
    c.beginPath(); c.arc(ex, 4, 8, 0, TAU); c.fillStyle = '#2A1C1A'; c.fill();
  }
  // brows 0,0,3
  c.strokeStyle = C.ink; c.lineWidth = 11; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-56, -34); c.lineTo(-20, -34); c.moveTo(20, -34); c.lineTo(56, -34); c.stroke();
  // nose
  ell(c, 0, 42, 14, 16); c.fillStyle = C.ciskin; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 8; c.stroke();
  // mouth straight 28
  c.beginPath(); c.moveTo(-22, 76); c.lineTo(22, 76); c.lineWidth = 10; c.stroke();
  c.restore();
}

/* ----- photo frame ----- */
function drawPhotoFrame(c, t) {
  if (t < 9.12 || t >= 11.35) return;
  const v = evalMove(PHOTO_MOVES, t);
  const x = v[0], y = v[1], sc = v[2], rot = v[3];
  c.save(); c.translate(x, y); c.rotate(rot * DEG); c.scale(sc, sc);
  const framePath = (ox, oy) => {
    c.beginPath();
    c.rect(-122 + ox, -152 + oy, 244, 338);
    c.moveTo(-54 + ox, -120 + oy); c.lineTo(54 + ox, -120 + oy); c.quadraticCurveTo(90 + ox, -120 + oy, 90 + ox, -84 + oy);
    c.lineTo(90 + ox, 84 + oy); c.quadraticCurveTo(90 + ox, 120 + oy, 54 + ox, 120 + oy);
    c.lineTo(-54 + ox, 120 + oy); c.quadraticCurveTo(-90 + ox, 120 + oy, -90 + ox, 84 + oy);
    c.lineTo(-90 + ox, -84 + oy); c.quadraticCurveTo(-90 + ox, -120 + oy, -54 + ox, -120 + oy);
    c.closePath();
  };
  if (sc > 0.6) { framePath(7, 9); c.fillStyle = 'rgba(28,31,38,0.24)'; c.fill('evenodd'); }
  framePath(0, 0); c.fillStyle = C.paper; c.fill('evenodd');
  framePath(0, 0); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  // inner bevel
  c.strokeStyle = rgba(C.ink, 0.3); c.lineWidth = 3;
  c.strokeRect(-95, -125, 190, 250);
  // corner marks
  c.strokeStyle = rgba(C.ink, 0.45); c.lineWidth = 4;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    c.beginPath(); c.moveTo(sx * 112, sy * 138); c.lineTo(sx * 112, sy * 124); c.moveTo(sx * 112, sy * 138); c.lineTo(sx * 98, sy * 138); c.stroke();
  }
  // bottom text
  const lines = ['ФОТО 3×4'];
  const px = fitPx(c, lines, 'narrow', 42, 36, 216, 1);
  c.save(); c.font = FONT.narrow(px); c.letterSpacing = '1px'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = C.ink;
  c.fillText('ФОТО 3×4', 0, 154);
  c.restore();
  c.restore();
  // flash mark rays at 10.80
  const fa = t - 10.80;
  if (fa >= 0 && fa < 0.12) {
    const u = fa / 0.12;
    c.save(); c.translate(690, 680); c.strokeStyle = rgba('#FFFFFF', 0.95 * (1 - u)); c.lineWidth = 9; c.lineCap = 'round';
    for (const ang of [-2.5, -0.65, 0.65, 2.5]) {
      const a = ang + (ang < -1 || ang > 1 ? -0.25 : 0.25);
      const r0 = 70 + 40 * u, r1 = 120 + 60 * u;
      c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke();
    }
    c.restore();
  }
}

/* ----- stamps (cached offscreen) ----- */
const _stampCache = {};
function drawStampShapeTo(g, w, h, color, opts) {
  // g: context with origin at stamp centre
  const hw = w / 2, hh = h / 2, r = 14;
  // backing paper
  if (opts.backing) { rr(g, -hw, -hh, w, h, r); g.fillStyle = rgba(C.paper, opts.backing); g.fill(); }
  // 12% ink tint interior
  rr(g, -hw, -hh, w, h, r); g.fillStyle = rgba(color, 0.12); g.fill();
  // double border
  rr(g, -hw + 6, -hh + 6, w - 12, h - 12, r - 3); g.strokeStyle = color; g.lineWidth = 8; g.lineJoin = 'round'; g.stroke();
  rr(g, -hw + 17, -hh + 17, w - 34, h - 34, r - 7); g.strokeStyle = color; g.lineWidth = 3; g.stroke();
  // texts
  for (const tl of opts.texts) {
    let px = tl.px;
    g.font = FONT[tl.font](px);
    g.letterSpacing = '0px';
    let tw = g.measureText(tl.s).width;
    while (tw > tl.maxW && px > tl.min) { px--; g.font = FONT[tl.font](px); tw = g.measureText(tl.s).width; }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
    g.fillText(tl.s, tl.x, tl.y);
  }
  // worn edge: remove 60 seeded specks
  g.save();
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
  const rr2 = rng(SEED ^ (opts.seed || 0x57A3));
  const per = 2 * (w + h);
  for (let i = 0; i < 60; i++) {
    let d = rr2() * per, x, y;
    if (d < w) { x = -hw + d; y = -hh; } else if (d < w + h) { x = hw; y = -hh + (d - w); } else if (d < 2 * w + h) { x = hw - (d - w - h); y = hh; } else { x = -hw; y = hh - (d - 2 * w - h); }
    const off = (rr2() - 0.5) * 14;
    const edge = Math.floor(rr2() * 4);
    if (edge === 0) y += off; else if (edge === 1) x += off; else if (edge === 2) y -= off; else x -= off;
    x += (rr2() - 0.5) * 6; y += (rr2() - 0.5) * 6;
    const rad = 1 + 2 * rr2();
    g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
  }
  // a few scuffs on the borders
  for (let i = 0; i < 14; i++) {
    const horiz = rr2() < 0.5;
    const x = (rr2() - 0.5) * w, y = (rr2() - 0.5) * h;
    g.beginPath(); g.ellipse(horiz ? (x > 0 ? hw - 8 : -hw + 8) : x, horiz ? y : (y > 0 ? hh - 8 : -hh + 8), 2 + 4 * rr2(), 1 + 1.5 * rr2(), rr2() * 3, 0, TAU); g.fill();
  }
  g.restore();
}
function getStamp(kind) {
  if (_stampCache[kind]) return _stampCache[kind];
  const defs = {
    shot: { w: 460, h: 156, color: C.stampRed, backing: 0.92, pad: 16, seed: 0x1001, texts: [
      { s: 'РАССТРЕЛЯН', font: 'black', px: 52, min: 46, maxW: 416, x: 0, y: -23 },
      { s: 'Выдано: хлопушка новогодняя, 1 шт.', font: 'narrow', px: 29, min: 27, maxW: 416, x: 0, y: 40 } ] },
    end: { w: 720, h: 226, color: C.stampGreen, backing: 0.92, pad: 16, seed: 0x2002, texts: [
      { s: 'УДОВЛЕТВОРЁННОСТЬ:', font: 'black', px: 45, min: 40, maxW: 660, x: 0, y: -58 },
      { s: '100%*', font: 'black', px: 112, min: 98, maxW: 660, x: 0, y: 34 } ] },
  };
  const d = defs[kind];
  const SS = 2;
  const cv = mkCanvas((d.w + 2 * d.pad) * SS, (d.h + 2 * d.pad) * SS);
  const g = cv.getContext('2d');
  g.scale(SS, SS); g.translate(d.w / 2 + d.pad, d.h / 2 + d.pad);
  drawStampShapeTo(g, d.w, d.h, d.color, d);
  const out = { cv, w: d.w + 2 * d.pad, h: d.h + 2 * d.pad, pad: d.pad };
  _stampCache[kind] = out;
  return out;
}
function stampLandScale(t, contact) {
  const k = Math.floor((t - contact) * FPS + 1e-6);
  if (k < 0) return 1.7;
  return [1.7, 1.26, 1.0, 0.97, 0.985, 1.0][Math.min(k, 5)];
}
function drawStampShot(c, t) {
  if (t < 19.90 || t >= 24.10) return;
  const st = getStamp('shot');
  const sc = stampLandScale(t, 19.90);
  let a = 1, ds = 1;
  if (t > 24.00) { const u = (t - 24.00) / 0.10; a = 1 - u; ds = 1 - 0.06 * u; }
  c.save(); c.globalAlpha = a;
  c.translate(684, 440); c.rotate(-4 * DEG); c.scale(sc * ds, sc * ds);
  c.drawImage(st.cv, -st.w / 2, -st.h / 2, st.w, st.h);
  c.restore();
}
function drawStampEnd(c, t) {
  if (t < 28.76) return;
  const st = getStamp('end');
  let sc, a = 1;
  if (t < 28.86) {
    // pre-roll: starts at 1.7, slams to 1.0 at contact 28.86
    const e = (t - 28.76) / 0.10;
    sc = lerp(1.7, 1.0, e * e);
    a = clamp(e / 0.45);
  } else {
    const k = Math.floor((t - 28.86) * FPS + 1e-6);
    sc = [0.97, 0.985, 1.0][Math.max(0, Math.min(2, k))];
  }
  c.save(); c.globalAlpha = a;
  c.translate(510, 474); c.rotate(-3 * DEG); c.scale(sc, sc);
  c.drawImage(st.cv, -st.w / 2, -st.h / 2, st.w, st.h);
  c.restore();
}
function drawPhotoStamp(c, t) {
  if (t < 10.85 || t >= 11.80) return;
  let sc = stampLandScale(t, 10.85);
  let a = 1;
  if (t > 11.70) a = 1 - (t - 11.70) / 0.10;
  c.save(); c.globalAlpha = a; c.translate(462, 1080); c.rotate(-8 * DEG); c.scale(sc, sc);
  const w = 172, h = 65;
  rr(c, -w / 2, -h / 2, w, h, 11); c.fillStyle = rgba(C.paper, 0.92); c.fill();
  rr(c, -w / 2, -h / 2, w, h, 11); c.fillStyle = rgba(C.stampRed, 0.12); c.fill();
  rr(c, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 8); c.strokeStyle = C.stampRed; c.lineWidth = 5; c.stroke();
  rr(c, -w / 2 + 10, -h / 2 + 10, w - 20, h - 20, 6); c.strokeStyle = C.stampRed; c.lineWidth = 2; c.stroke();
  txt(c, '3×4', -20, 0, 'black', 30, C.stampRed);
  glyphCheck(c, 54, 0, 0.72, C.stampRed, 9);
  c.restore();
}


/* ----- shoe-cover snap pop: six radial cyan lines for 5 frames ----- */
function drawShoePop(c, t) {
  for (const ts of [2.25, 2.65]) {
    const a = t - ts;
    if (a < 0 || a >= 0.17) continue;
    const u = a / 0.17;
    const r0 = lerp(48, 80, ease('outCubic', u)), r1 = r0 + 34;
    c.save(); c.translate(425, 1184);
    c.strokeStyle = rgba(C.coverLight, 1 - u * 0.85); c.lineWidth = 8; c.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const ang = k * TAU / 6 + 0.25 + u * 0.25;
      c.beginPath(); c.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0 * 0.92); c.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1 * 0.92); c.stroke();
    }
    c.restore();
  }
}
/* ----- popper ----- */
function drawPopperTube(c, oy, ext) {
  // sleeve
  rr(c, 0, oy - 34, 300, 68, 8); c.fillStyle = C.kraft; c.fill();
  c.save(); rr(c, 0, oy - 34, 300, 68, 8); c.clip();
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(0, oy - 32, 300, 9);
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.7; c.fillStyle = C.kraftDark; c.fillRect(0, oy + 8, 300, 30);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  // diagonal seams every 42 px
  for (let x = 18, k = 0; x < 300; x += 42, k++) {
    c.strokeStyle = k % 2 ? rgba(C.kraftLight, 0.85) : rgba(C.kraftDark, 0.8); c.lineWidth = 4;
    c.beginPath(); c.moveTo(x, oy - 34); c.lineTo(x + 24, oy + 34); c.stroke();
  }
  // folded lip
  c.fillStyle = C.kraftLight; c.fillRect(286, oy - 36, 14, 72);
  c.strokeStyle = rgba(C.ink, 0.6); c.lineWidth = 3; c.beginPath(); c.moveTo(286, oy - 34); c.lineTo(286, oy + 34); c.stroke();
  c.restore();
  rr(c, 0, oy - 34, 300, 68, 8); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
  // inner tube
  if (ext > 1) {
    rr(c, 296, oy - 28, ext, 56, 6); c.fillStyle = C.kraft; c.fill();
    c.save(); rr(c, 296, oy - 28, ext, 56, 6); c.clip();
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = 0.7; c.fillStyle = C.kraftDark; c.fillRect(296, oy + 8, ext + 4, 26);
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.strokeStyle = rgba(C.kraftLight, 0.8); c.lineWidth = 4;
    for (let x = 310; x < 296 + ext; x += 38) { c.beginPath(); c.moveTo(x, oy - 28); c.lineTo(x + 20, oy + 28); c.stroke(); }
    c.restore();
    rr(c, 296, oy - 28, ext, 56, 6); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
    c.fillStyle = C.kraftLight; c.fillRect(296 + ext - 6, oy - 31, 10, 62);
  }
  // crinkled gold rim
  const rx = 300 + ext;
  c.beginPath();
  for (let k = 0; k < 24; k++) {
    const a = k * TAU / 24 + 0.2, rad = k % 2 === 0 ? 35 : 30;
    const x = rx + Math.cos(a) * 9, y = oy + Math.sin(a) * rad;
    if (k === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.closePath(); c.fillStyle = C.gold; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
  c.beginPath();
  for (let k = 0; k < 24; k++) {
    const a = k * TAU / 24 + 0.2, rad = (k % 2 === 0 ? 31 : 27) * 0.66;
    const x = rx + Math.cos(a) * 6, y = oy + Math.sin(a) * rad;
    if (k === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.closePath(); c.fillStyle = C.goldLight; c.fill(); c.strokeStyle = rgba(C.goldDark, 0.8); c.lineWidth = 2.5; c.stroke();
  ell(c, rx, oy, 7, 27); c.fillStyle = '#6D472B'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
}
function drawPopper(c, t) {
  const p = popperAt(t);
  if (!p.vis || t < 14.60 || t >= 20.30) return;
  c.save();
  if (t < 14.82) { c.beginPath(); c.rect(198, 300, 760, 1500); c.clip(); }
  c.translate(p.x, p.y); c.rotate(p.rotRad); c.scale(p.sc, p.sc);
  for (const idx of [2, 1, 0]) {
    const oy = (idx - 1) * 56;
    const lk = POPPER_LOCKS[idx][1];
    const ext = 110 * ease('outBackSoft', clamp((t - (lk - 0.10)) / 0.10));
    drawPopperTube(c, oy, ext);
  }
  // ribbon band
  rr(c, 25, -96, 16, 192, 4); c.fillStyle = C.gold; c.fill();
  c.fillStyle = rgba(C.goldLight, 0.8); c.fillRect(28, -94, 4, 188);
  rr(c, 25, -96, 16, 192, 4); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  // bow at (34,-98)
  c.save(); c.translate(34, -98);
  for (const s of [-1, 1]) {
    // tails
    c.beginPath(); c.moveTo(0, 4); c.quadraticCurveTo(s * 14, 34, s * 26 + s * 6 * Math.sin(t * 1.3), 56);
    c.strokeStyle = C.ink; c.lineWidth = 13; c.lineCap = 'round'; c.stroke();
    c.strokeStyle = C.gold; c.lineWidth = 7; c.stroke();
    c.save(); c.rotate(s * 0.38);
    c.beginPath(); c.ellipse(s * 20, -4, 21, 12, 0, 0, TAU); c.fillStyle = C.gold; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
    c.beginPath(); c.ellipse(s * 22, -4, 11, 5, 0, 0, TAU); c.fillStyle = rgba(C.goldDark, 0.6); c.fill();
    c.restore();
  }
  c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fillStyle = C.gold; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  c.restore();
  // label over band
  rr(c, 15, -43, 280, 86, 7); c.fillStyle = C.paper; c.fill();
  c.save(); rr(c, 15, -43, 280, 86, 7); c.clip();
  c.fillStyle = rgba(C.kraft, 0.35); c.fillRect(15, 22, 280, 3);
  c.restore();
  rr(c, 15, -43, 280, 86, 7); c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
  const px1 = fitPx(c, 'ХЛОПУШКА · ГОСТ 2027', 'narrow', 34, 28, 262);
  txt(c, 'ХЛОПУШКА · ГОСТ 2027', 155, -13, 'narrow', px1, C.ink);
  const px2 = fitPx(c, 'ЗА СЧЁТ БЮДЖЕТА', 'narrow', 27, 24, 250);
  txt(c, 'ЗА СЧЁТ БЮДЖЕТА', 155, 22, 'narrow', px2, C.stampRed);
  // cord + ring
  let ring = [-45, 20];
  if (t >= 18.86) {
    const hw = courierState(t).hL;
    const lp = popperInverse(p, hw[0], hw[1]);
    if (t < 19.20) { const k = smooth(clamp((t - 18.86) / 0.04)); ring = [lerp(-45, lp[0], k), lerp(20, lp[1], k)]; }
    else ring = [-45, 57];
  }
  c.strokeStyle = C.cord; c.lineWidth = 10; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-9, 20); c.lineTo(ring[0], ring[1]); c.stroke();
  c.beginPath(); c.arc(ring[0], ring[1], 22, 0, TAU); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3;
  c.beginPath(); c.arc(ring[0], ring[1], 22, -2.2, -0.8); c.stroke();
  c.restore();
}
function drawPopperFx(c, t) {
  // smoke puffs
  if (t >= 18.93 && t <= 19.75) {
    const u = (t - 18.93) / 0.82;
    for (let j = 0; j < 7; j++) {
      const b = Math.min(1, Math.max(0, (t - 18.93 - 0.04 * (j % 3)) / 0.78));
      const ox = 554 + (j % 3) * 15 + (j - 3) * 6, oy = 893 + (j % 3) * 54 - (j % 2) * 10;
      const x = ox + 35 * b, y = oy - 65 * b;
      const r = 16 + 24 * b, a = 0.35 * (1 - b);
      c.fillStyle = rgba(C.paper, a * 0.85);
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      c.beginPath(); c.arc(x + r * 0.5, y - r * 0.3, r * 0.65, 0, TAU); c.fill();
    }
  }
  // paper star puffs at the three rims
  if (t >= 18.90 && t < 19.12) {
    const u = (t - 18.90) / 0.22, e = ease('outCubic', u);
    const cols = [C.goldLight, C.gold, C.paper];
    for (let j = 0; j < 3; j++) {
      const ox = 554 + j * 15, oy = 893 + j * 54;
      const r = lerp(18, 86, e);
      c.save(); c.globalAlpha = 1 - u * u;
      starPath(c, ox, oy, r, r * 0.62, 9, j * 0.3 - Math.PI / 2);
      c.fillStyle = cols[j]; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
      c.restore();
    }
  }
}

/* ----- mound (pre-rendered, static) ----- */
const MOUND = { pts: [], topY: () => 1450, cv: null, x0: 440, y0: 1130, w: 660, h: 340 };
(function initMound() {
  const segs = [
    [[455, 1450], [500, 1390], [516, 1270], [572, 1230]],
    [[572, 1230], [604, 1191], [642, 1201], [668, 1172]],
    [[668, 1172], [701, 1152], [739, 1186], [776, 1174]],
    [[776, 1174], [826, 1158], [867, 1201], [905, 1217]],
    [[905, 1217], [968, 1244], [986, 1361], [1072, 1450]],
  ];
  const pts = [];
  for (const [p0, p1, p2, p3] of segs) {
    for (let k = 0; k < 20; k++) {
      const u = k / 20, v = 1 - u;
      pts.push([v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0],
        v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1]]);
    }
  }
  pts.push([1072, 1450]);
  MOUND.pts = pts;
  MOUND.topY = x => {
    let best = 1e9, bx = 0, by = 0;
    for (const p of pts) { const d = Math.abs(p[0] - x); if (d < best) { best = d; bx = p[0]; by = p[1]; } }
    // refine with neighbours
    let y = by;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if ((x >= a[0] && x <= b[0]) || (x <= a[0] && x >= b[0])) {
        const u = Math.abs(b[0] - a[0]) < 1e-6 ? 0 : (x - a[0]) / (b[0] - a[0]);
        if (a[1] < 1300 || b[1] < 1300) y = Math.min(y, lerp(a[1], b[1], u));
      }
    }
    return y;
  };
  const moundPath = (c) => {
    c.beginPath(); c.moveTo(455, 1450);
    c.bezierCurveTo(500, 1390, 516, 1270, 572, 1230);
    c.bezierCurveTo(604, 1191, 642, 1201, 668, 1172);
    c.bezierCurveTo(701, 1152, 739, 1186, 776, 1174);
    c.bezierCurveTo(826, 1158, 867, 1201, 905, 1217);
    c.bezierCurveTo(968, 1244, 986, 1361, 1072, 1450);
    c.closePath();
  };
  const SS = 1.3;
  const { x0, y0, w, h } = MOUND;
  const cv = mkCanvas(w * SS, h * SS), g = cv.getContext('2d');
  g.scale(SS, SS); g.translate(-x0, -y0);
  moundPath(g); g.fillStyle = '#F4E2BF'; g.fill();
  g.save(); moundPath(g); g.clip();
  // lower shade
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.55; g.fillStyle = '#D9BC8E';
  g.beginPath(); g.moveTo(430, 1450); g.lineTo(430, 1330); g.quadraticCurveTo(600, 1290, 760, 1330); g.quadraticCurveTo(900, 1360, 1100, 1320); g.lineTo(1100, 1460); g.closePath(); g.fill();
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  g.restore();
  // tiles: 360 static seeded paper tiles
  const r = rng(SEED + 777);
  let placed = 0, guard = 0;
  while (placed < 360 && guard++ < 20000) {
    const x = x0 + 15 + (w - 30) * r(), y = y0 + 20 + (h - 35) * r();
    if (!inMound(g, x, y)) continue;
    // keep tiles inside the path (with small margin), 18% may protrude up to 8 px
    const outside = !(inMound(g, x - 6, y - 6) && inMound(g, x + 6, y - 6) && inMound(g, x - 6, y + 6) && inMound(g, x + 6, y + 6) && inMound(g, x, y - 7));
    const protrude = outside;
    if (protrude && r() > 0.18) continue;
    if (protrude) { if (inMound(g, x, y - 10)) continue; }
    // avoid the visible citizen torso silhouette
    if (Math.abs(x - 700) < 84 && y < 1190) continue;
    const s = 11 + 13 * r(), col = CONFETTI[Math.floor(r() * 8)], rot = r() * TAU, kind = Math.floor(r() * 3);
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = 'rgba(28,31,38,0.16)';
    g.beginPath(); g.ellipse(2, 2.5, s * 0.55, s * 0.42, 0, 0, TAU); g.fill();
    g.fillStyle = col; g.strokeStyle = 'rgba(28,31,38,0.35)'; g.lineWidth = 1.2;
    if (kind === 0) { g.beginPath(); g.rect(-s / 2, -s / 3, s, s * 0.66); g.fill(); g.stroke(); }
    else if (kind === 1) { g.beginPath(); g.arc(0, 0, s * 0.42, 0, TAU); g.fill(); g.stroke(); }
    else { g.beginPath(); g.moveTo(0, -s * 0.45); g.lineTo(s * 0.45, s * 0.35); g.lineTo(-s * 0.45, s * 0.35); g.closePath(); g.fill(); g.stroke(); }
    g.restore();
    placed++;
  }
  moundPath(g); g.strokeStyle = C.ink; g.lineWidth = 6; g.lineJoin = 'round'; g.stroke();
  MOUND.cv = cv;
})();
function inMound(g, x, y) { moundPathPath(g); return g.isPointInPath(x, y); }
function moundPathPath(g) {
  g.beginPath(); g.moveTo(455, 1450);
  g.bezierCurveTo(500, 1390, 516, 1270, 572, 1230);
  g.bezierCurveTo(604, 1191, 642, 1201, 668, 1172);
  g.bezierCurveTo(701, 1152, 739, 1186, 776, 1174);
  g.bezierCurveTo(826, 1158, 867, 1201, 905, 1217);
  g.bezierCurveTo(968, 1244, 986, 1361, 1072, 1450);
  g.closePath();
  return g;
}
function drawMound(c, t) {
  if (t < 19.05 || !MOUND.cv) return;
  const u = clamp((t - 19.05) / 0.70);
  const sy = ease('outBackSoft', u);
  if (sy <= 0.001) return;
  c.save();
  c.translate(0, 1450); c.scale(1, Math.max(0.001, sy)); c.translate(0, -1450);
  c.drawImage(MOUND.cv, MOUND.x0, MOUND.y0, MOUND.w, MOUND.h);
  c.restore();
}

/* ----- confetti ----- */
const CONF = [];
(function initConfetti() {
  const F = [];
  for (let i = 0; i < 240; i++) {
    const b = BASE.confetti + i, h = ch => HS(b, ch);
    const te = 18.90 + 0.10 * h(1) * h(1);
    const mi = i % 3;
    const x0 = [554, 569, 584][mi] + 12 * (h(2) - 0.5);
    const y0 = [893, 947, 1001][mi] + 22 * (h(3) - 0.5);
    const early = h(4);
    const back = i % 5 === 0;
    const ang = (back ? 180 + 80 * early : -16 + 124 * (early - 0.5)) * DEG;
    const speed = back ? 420 + 680 * h(5) : 820 + 1580 * Math.sqrt(h(5));
    const vx = speed * Math.cos(ang), vy = speed * Math.sin(ang);
    const k = 1.65 + 0.85 * h(6), vt = 160 + 150 * h(7);
    const ampX = 10 + 24 * h(8), freq = 0.7 + 1.1 * h(9), phase = TAU * h(10);
    const w = 10 + 12 * h(11), hh = 7 + 12 * h(12), col = CONFETTI[Math.floor(8 * h(13))];
    const kr = h(14), kind = kr < 0.70 ? 0 : kr < 0.88 ? 1 : 2;
    const depth = 0.75 + 0.50 * h(15);
    const rot0 = TAU * h(16), rotSpd = -1.8 + 3.6 * h(17);
    const flipF = 0.8 + 1.6 * h(18);
    const h20 = h(20), h21 = h(21), h22 = h(22);
    let tx, ty;
    if (i < 130) { tx = clamp(490 + 530 * h20, 490, 1020); ty = MOUND.topY(tx) + 4 + 150 * Math.pow(h21, 1.7); }
    else { tx = -40 + 1160 * h20; ty = 1290 + 580 * h21; }
    const yAt = q => y0 + vt * q + (vy - vt) * (1 - Math.exp(-k * q)) / k;
    let qa = 0; if (vy < vt) qa = Math.log((vt - vy) / vt) / k;
    let qs = null, prevQ = qa, prevY = yAt(qa);
    for (let s = 1; s < 900; s++) {
      const q = qa + s / 60; const y = yAt(q);
      if (y >= ty) { const f = (ty - prevY) / Math.max(1e-6, y - prevY); qs = prevQ + f / 60; break; }
      prevQ = q; prevY = y;
    }
    if (qs === null) qs = qa + 12;
    let win = 0.28;
    if (qs > 6.4) { qs = 6.4; win = 0.45; }
    if (qs < win + 0.05) win = Math.max(0.08, qs * 0.5);
    F.push({ i, x0, y0, te, vx, vy, k, vt, ampX, freq, phase, w, hh, col, colIdx: Math.floor(8 * h(13)), kind, depth, rot0, rotSpd, flipF, tx, ty, qs, win, flipFlat: 0.35 + 0.65 * h22, back });
  }
  CONF.push(...F);
})();
function foldX(x) {
  const P = 2240, off = -20;
  let v = mod(x - off, P);
  if (v > 1100) v = P - v;
  return v + off;
}
function confettiAt(p, q) {
  // q = time since emit
  if (q >= p.qs) return { x: p.tx, y: p.ty, angle: p.rot0 + TAU * p.rotSpd * p.qs, flip: p.flipFlat, alphaFlip: 1, settled: true, t: 1 };
  const E = (1 - Math.exp(-p.k * q)) / p.k;
  let x = foldX(p.x0 + p.vx * E + p.ampX * (Math.sin(TAU * p.freq * q + p.phase) - Math.sin(p.phase)) * Math.min(1, q / 0.7));
  const y = p.y0 + p.vt * q + (p.vy - p.vt) * E;
  const fl = Math.max(0.18, Math.abs(Math.cos(TAU * p.flipF * q + p.phase)));
  const q0 = p.qs - p.win;
  let blend = 0;
  if (q > q0) blend = smooth((q - q0) / p.win);
  x = lerp(x, p.tx, blend);
  const yy = lerp(y, p.ty, blend);
  const flip = lerp(fl, p.flipFlat, blend);
  const angle = p.rot0 + TAU * p.rotSpd * Math.min(q, p.qs);
  return { x, y: yy, angle, flip, blend, settled: false };
}
/* world boxes for readability alpha */
function inFaceOrLabel(x, y, t) {
  // citizen face (head centre approx)
  if (Math.abs(x - 698) < 108 && y > 740 && y < 1030 && t < 28.7) return true;
  // bowl
  const b = bowlAt(t);
  if (Math.abs(x - b.x) < 118 && Math.abs(y - b.y) < 95) return true;
  // receipt
  if (t >= 22.72 && Math.abs(x - 680) < 112 && Math.abs(y - 1175) < 148) return true;
  // tablet screen
  const tb = tabletAt(t);
  if (tb.vis) { const hw = 122 * tb.sc, hh = 160 * tb.sc; if (Math.abs(x - tb.x) < hw && Math.abs(y - tb.y) < hh) return true; }
  // clipboard
  const cb = evalMove(CLIPBOARD_MOVES, t);
  if (cb[4] > 0.5) { const s = cb[2]; if (Math.abs(x - cb[0]) < 68 * s && Math.abs(y - cb[1]) < 82 * s) return true; }
  // courier bag label
  const cs = courierState(t), g = courierGeom(t, cs);
  const lx = g.hip[0] - 162 * g.k, ly = g.hip[1] - 143 * g.k;
  if (Math.abs(x - lx) < 115 * g.k && Math.abs(y - ly) < 62 * g.k) return true;
  return false;
}
function drawConfettiGroup(c, t, front) {
  if (t < 18.90) return;
  if (t >= 25.45) {
    // every piece has settled: single cached layer, drawn with the front group
    if (!front) return;
    const S = SPR.confSettled;
    c.drawImage(S.cv, S.x, S.y, S.w, S.h);
    return;
  }
  const tt = t;
  for (const p of CONF) {
    const q = tt - p.te;
    if (q <= 0) continue;
    const st = confettiAt(p, q);
    const inFront = st.settled || p.depth >= 1;
    if (inFront !== front) continue;
    // readability alpha (flying pieces overlapping face/label, 19.90..26)
    let a = 1;
    if (!st.settled && tt >= 19.90 && tt <= 26.0) {
      const inside = inFaceOrLabel(st.x, st.y, tt) ? 0.25 : 1;
      const insidePrev = inFaceOrLabel3(st.x, st.y, tt - 0.08) ? 0.25 : 1;
      a = (inside + insidePrev) / 2;
      if (tt < 19.98) a = lerp(1, a, (tt - 19.90) / 0.08);
      if (tt > 25.92) a = lerp(a, 1, (tt - 25.92) / 0.08);
    }
    if (p.depth < 1 && !st.settled) a *= 0.95;
    const W = p.w * st.flip * (64 / 40), Hh = p.hh * (64 / 26);
    c.save(); c.globalAlpha = a;
    c.translate(st.x, st.y); c.rotate(st.angle);
    c.drawImage(SPR.conf[p.colIdx][p.kind], -W / 2, -Hh / 2, W, Hh);
    c.restore();
  }
}
function inFaceOrLabel3(x, y, t) { return inFaceOrLabel(x, y, t); }

/* ----- streamers ----- */
const STREAMERS = [];
(function initStreamers() {
  for (let i = 0; i < 18; i++) {
    const b = BASE.streamer + i, h = ch => HS(b, ch);
    const te = 18.90 + 0.045 * h(1);
    const mi = i % 3;
    const x0 = [554, 569, 584][mi], y0 = [893, 947, 1001][mi];
    const ang = (-78 + 132 * (i + 0.5) / 18 + 8 * (h(2) - 0.5)) * DEG;
    const speed = 1050 + 900 * h(3);
    const k = 1.45 + 0.45 * h(4), vt = 210 + 90 * h(5);
    const history = 0.38 + 0.18 * h(6), curl = 8 + 13 * h(7), waves = 2 + Math.floor(3 * h(8));
    const width = 8 + 4 * h(9), col = CONFETTI[(i * 3 + 1) % 8];
    let cx, cy;
    const zone = i % 5;
    if (i === 2) { cx = 870; cy = 820; }
    else if (i === 7) { cx = 565; cy = 1110; }
    else if (i === 13) { cx = 420; cy = 1260; }
    else if (zone === 0 || zone === 4) { cx = 860 + 170 * h(10); cy = 668 + 220 * h(11); }       // draped on the tree
    else if (zone === 1) { cx = 170 + 800 * h(10); cy = 1480 + 310 * h(11); }                    // rug / floor
    else if (zone === 2) { cx = 380 + 600 * h(10); cy = 1400 + 140 * h(11); }                    // floor by the mound base
    else { cx = 90 + 250 * h(10); cy = 1470 + 170 * h(11); }                                     // by the gifts
    const drape = (i === 2 || i === 7 || i === 13);
    const len = drape ? 165 + 45 * h(12) : (zone === 0 || zone === 4) && !drape ? 170 + 110 * h(12) : 210 + 170 * h(12);
    const amp = drape ? 13 + 10 * h(13) : 18 + 20 * h(13);
    const rang = drape ? (-35 + 70 * h(14)) * DEG : ((zone === 0 || zone === 4) ? (-72 + 46 * h(14)) : (-22 + 44 * h(14))) * DEG;
    const phase = TAU * h(15);
    STREAMERS.push({ i, te, x0, y0, vx: speed * Math.cos(ang), vy: speed * Math.sin(ang), k, vt, history, curl, waves, width, col, cx, cy, len, amp, rang, phase });
  }
})();
function streamerFlight(s, q) {
  const E = (1 - Math.exp(-s.k * q)) / s.k;
  return [s.x0 + s.vx * E, s.y0 + s.vt * q + (s.vy - s.vt) * E];
}
function streamerPoints(s, t) {
  const q = t - s.te;
  const pts = [];
  const N = 22;
  const b = q <= 1.10 ? 0 : clamp((1 - Math.exp(-(q - 1.10) / 0.16)) / (1 - Math.exp(-0.65 / 0.16)));
  const curlAmp = s.curl * (1 - Math.exp(-4 * Math.max(0, q)));
  for (let k = 0; k <= N; k++) {
    const ss = k / N;
    // flight point
    const qs = Math.max(0, q - s.history * ss);
    const p0 = streamerFlight(s, qs);
    const q2 = Math.max(0, qs - 0.02);
    const p1 = streamerFlight(s, Math.max(0, qs - 0.02));
    let tx = p0[0] - p1[0], ty = p0[1] - p1[1];
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const off = curlAmp * Math.sin(TAU * (s.waves * ss + 0.55 * q) + s.phase);
    const fx = p0[0] + (-ty) * off, fy = p0[1] + tx * off;
    // rest S-curve
    const u = ss - 0.5;
    const wave = s.amp * Math.sin(TAU * 1.0 * u + s.phase * 0.2);
    const rx = s.cx + u * s.len * Math.cos(s.rang) - wave * Math.sin(s.rang);
    const ry = s.cy + u * s.len * Math.sin(s.rang) + wave * Math.cos(s.rang);
    pts.push([lerp(fx, rx, b), lerp(fy, ry, b)]);
  }
  return pts;
}
function strokeRibbon(c, pts, color, width, close = false) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const last = pts[pts.length - 1]; c.lineTo(last[0], last[1]);
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
}
function drawStreamers(c, t) {
  if (t < 18.90) return;
  if (t >= 20.72) {
    const S = SPR.streamRest;
    c.drawImage(S.cv, S.x, S.y, S.w, S.h);
    return;
  }
  for (const s of STREAMERS) {
    if (t < s.te) continue;
    const pts = streamerPoints(s, t);
    // shadow
    strokeRibbon(c, pts.map(p => [p[0] + 1, p[1] + 3.5]), rgba(C.inkSoft, 0.55), s.width + 4);
    // body
    strokeRibbon(c, pts, s.col, s.width);
    // paper highlight 2px
    strokeRibbon(c, pts.map(p => [p[0] - 1.2, p[1] - 1.8]), 'rgba(255,255,255,0.42)', 2.4);
  }
}

/* ----- flying tangerines ----- */
function drawFlyingTangerines(c, t) {
  const u0 = t - 18.90;
  if (u0 < 0) return;
  // A
  {
    const A = { ox: 569, oy: 947, vx: 240, vy: -1150, g: 1900, iu: 1.4235, ix: 911, iy: 1235, rest: [911, 1230], spin: 300 };
    let x, y, ang;
    const RX = 921, RY = 1242; // rest point nudged so the tangerine sits beside the ОЛИВЬЕ label
    if (u0 < A.iu) { x = A.ox + A.vx * u0; y = A.oy + A.vy * u0 + 0.5 * A.g * u0 * u0; ang = A.spin * u0 * DEG; }
    else {
      const u = u0 - A.iu;
      ang = A.spin * A.iu * DEG;
      if (u < 0.22) { const w = u / 0.22; x = lerp(A.ix, RX, w); y = RY - 24 * 4 * w * (1 - w); } else { x = RX; y = RY; }
    }
    drawTangerine(c, x, y, 30, ang * 0.25 + 0.3);
  }
  // B
  {
    const B = { ox: 569, oy: 947, vx: -150, vy: -900, g: 1900, iu: 1.311, ix: 372, iy: 1400, rest: [300, 1402], spin: -260 };
    let x, y, ang;
    if (u0 < B.iu) { x = B.ox + B.vx * u0; y = B.oy + B.vy * u0 + 0.5 * B.g * u0 * u0; ang = B.spin * u0 * DEG; }
    else {
      const u = u0 - B.iu;
      ang = B.spin * Math.min(u0, B.iu + 0.6) * DEG;
      if (u < 0.24) { const w = u / 0.24; x = lerp(B.ix, 345, w); y = B.rest[1] - 28 * 4 * w * (1 - w); }
      else { const w = clamp((u - 0.24) / 0.42); x = lerp(345, 300, ease('outCubic', w)); y = B.rest[1]; ang = lerp(ang, ang - 1.2, w); }
    }
    drawTangerine(c, x, y, 30, ang * 0.25 + 0.3);
  }
}

/* ----- broom, dustpan, tag ----- */
function broomState(t) {
  let gx, gy, rot;
  if (t < 21.77) return null;
  if (t < 22.15) { const v = evalMove(BROOM_MOVES, t); gx = v[0]; gy = v[1]; rot = v[2]; }
  else {
    // attach to citizen hL: grip at hand; hold last pose with tiny life
    const v = evalMove(BROOM_MOVES, 22.15);
    const hv = evalCitizenHands(t);
    gx = hv.hL[0]; gy = hv.hL[1]; rot = -10;
    // small settle after handoff
    const a = t - 22.15;
    if (a >= 0 && a < 0.35) rot += 4 * Math.exp(-a / 0.10) * Math.sin(TAU * 2.5 * a);
  }
  const cs = Math.cos(rot * DEG), sn = Math.sin(rot * DEG);
  // origin such that local (0,-20) [grip] maps to (gx,gy)
  return { ox: gx - (0 * cs - (-20) * sn), oy: gy - (0 * sn + (-20) * cs), rot };
}
function drawBroom(c, t) {
  const bs = broomState(t);
  if (!bs) return;
  c.save(); c.translate(bs.ox, bs.oy); c.rotate(bs.rot * DEG);
  // handle
  rr(c, -8, -88, 16, 112, 6); c.fillStyle = C.broom; c.fill();
  c.fillStyle = rgba('#FFB3D4', 0.85); c.fillRect(-4, -84, 4, 102);
  rr(c, -8, -88, 16, 112, 6); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  // head
  c.beginPath(); c.moveTo(-29, 20); c.lineTo(29, 20); c.lineTo(43, 70); c.lineTo(-43, 70); c.closePath();
  c.fillStyle = C.broom; c.fill();
  c.save(); c.clip();
  c.fillStyle = rgba(C.broomDark, 0.8); c.fillRect(14, 20, 40, 60);
  // bristles 9
  c.strokeStyle = C.broomDark; c.lineWidth = 4; c.lineCap = 'round';
  for (let k = 0; k < 9; k++) { const u = (k + 0.5) / 9; c.beginPath(); c.moveTo(-27 + 54 * u, 24); c.lineTo(-40 + 80 * u, 68); c.stroke(); }
  c.restore();
  c.beginPath(); c.moveTo(-29, 20); c.lineTo(29, 20); c.lineTo(43, 70); c.lineTo(-43, 70); c.closePath();
  c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
  // band
  rr(c, -33, 33, 66, 13, 4); c.fillStyle = C.broomDark; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 4; c.stroke();
  // hang hole
  c.beginPath(); c.arc(0, -80, 4, 0, TAU); c.fillStyle = C.ink; c.fill();
  c.restore();
}
function drawDustpan(c, t) {
  if (t < 22.15) return;
  const u = clamp((t - 22.15) / 0.10);
  const sc = 0.3 + 0.7 * ease('outBack', u);
  c.save(); c.translate(551, 1168); c.scale(sc, sc);
  rr(c, -9, 25, 18, 38, 6); c.fillStyle = C.broomDark; c.fill(); c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  c.beginPath(); c.moveTo(-43, -28); c.lineTo(43, -28); c.lineTo(35, 29); c.lineTo(-35, 29); c.closePath();
  c.fillStyle = C.broom; c.fill();
  c.save(); c.clip(); c.fillStyle = rgba(C.broomDark, 0.8); c.beginPath(); c.moveTo(12, -28); c.lineTo(43, -28); c.lineTo(35, 29); c.lineTo(8, 29); c.closePath(); c.fill(); c.restore();
  c.beginPath(); c.moveTo(-43, -28); c.lineTo(43, -28); c.lineTo(35, 29); c.lineTo(-35, 29); c.closePath();
  c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
  c.strokeStyle = C.ink; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(-47, -28); c.lineTo(47, -28); c.stroke();
  c.restore();
}
function drawBroomTag(c, t) {
  if (t < 22.15) return;
  const bs = broomState(t);
  const rot = bs.rot * DEG;
  const hole = [bs.ox + 0 * Math.cos(rot) - (-80) * Math.sin(rot), bs.oy + 0 * Math.sin(rot) + (-80) * Math.cos(rot)];
  const pivot = [545, 1121];
  const swing = 9 * Math.exp(-(t - 22.15) / 0.30) * Math.sin(TAU * 2.2 * (t - 22.15)) * DEG;
  // string
  c.strokeStyle = C.inkSoft; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(hole[0], hole[1]); c.lineTo(pivot[0], pivot[1]); c.stroke();
  c.save(); c.translate(pivot[0], pivot[1]); c.rotate(swing); c.translate(-pivot[0], -pivot[1]);
  c.fillStyle = 'rgba(28,31,38,0.22)'; rr(c, 470 - 107 + 4, 1150 - 26 + 5, 214, 52, 8); c.fill();
  rr(c, 470 - 107, 1150 - 26, 214, 52, 8); c.fillStyle = C.paper; c.fill();
  c.strokeStyle = C.ink; c.lineWidth = 5; c.stroke();
  c.beginPath(); c.arc(545, 1124, 4.5, 0, TAU); c.fillStyle = C.ink; c.fill();
  const px = fitPx(c, 'УБОРКА — ВАША', 'narrow', 31, 28, 190);
  txt(c, 'УБОРКА — ВАША', 468, 1152, 'narrow', px, C.ink);
  c.restore();
}

/* ----- receipt ----- */
function drawReceipt(c, t) {
  if (t < 22.72) return;
  const u = clamp((t - 22.72) / 0.18);
  const e = ease('outCubic', u);
  const x = lerp(570, 680, e), y = lerp(1010, 1175, e);
  const sy = lerp(0.12, 1, ease('outBackSoft', clamp(u)));
  let rot = 0;
  const a = t - 22.90;
  if (a >= 0) rot = 4 * Math.exp(-a / 0.08) * Math.sin(TAU * 9 * a);
  c.save(); c.translate(x, y); c.rotate(rot * DEG);
  c.translate(0, -130); c.scale(1, sy); c.translate(0, 130);
  const paperPath = (ox, oy) => {
    c.beginPath();
    c.moveTo(-95 + ox, -130 + oy); c.lineTo(95 + ox, -130 + oy); c.lineTo(95 + ox, 128 + oy);
    for (let k = 0; k < 10; k++) {
      const x0 = 95 - k * 19, x1 = 95 - (k + 0.5) * 19, x2 = 95 - (k + 1) * 19;
      c.lineTo(x1 + ox, 136 + oy); c.lineTo(x2 + ox, 128 + oy);
    }
    c.lineTo(-95 + ox, -130 + oy); c.closePath();
  };
  paperPath(5, 7); c.fillStyle = 'rgba(28,31,38,0.22)'; c.fill();
  paperPath(0, 0); c.fillStyle = C.white; c.fill();
  // curl lower right corner
  c.beginPath(); c.moveTo(95, 88); c.quadraticCurveTo(82, 96, 74, 112); c.strokeStyle = rgba(C.ink, 0.35); c.lineWidth = 3; c.stroke();
  paperPath(0, 0); c.strokeStyle = C.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.stroke();
  // text
  const p1 = fitPx(c, 'ДОСТАВКА:', 'narrow', 36, 31, 166);
  txt(c, 'ДОСТАВКА:', 0, -67, 'narrow', p1, C.ink);
  const p2 = fitPx(c, '499', 'black', 54, 46, 140);
  txt(c, '499', -28, -7, 'black', p2, C.stampRed);
  glyphRuble(c, 57, -8, 0.76, C.stampRed, 8);
  c.strokeStyle = C.ink; c.lineWidth = 4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-75, 32); c.lineTo(75, 32); c.stroke();
  // barcode seeded 24 bars
  const r = rng(SEED ^ 0xBA4C);
  let bx = -72;
  for (let k = 0; k < 24; k++) {
    const bw = 1.5 + 3.5 * r(), gap = 1 + 2.5 * r();
    c.fillStyle = C.ink; c.fillRect(bx, 51, bw, 47);
    bx += bw + gap;
    if (bx > 72) break;
  }
  c.restore();
}


/* ----- one confetti piece falls from the bowl 29.10-29.55 (B14) ----- */
function drawEndConfetti(c, t) {
  if (t < 29.10) return;
  const u = clamp((t - 29.10) / 0.45);
  const x = 905 + 22 * Math.sin(u * TAU * 1.25) * (1 - u * 0.4);
  const y = lerp(1128, 1318, u * u * (3 - 2 * u) * 0.5 + u * 0.5);
  const rot = 1.5 + u * 5.5;
  c.save(); c.translate(x, y); c.rotate(rot);
  c.drawImage(SPR.conf[4][0], -16, -10.5, 32, 21); // pink rectangle
  c.restore();
}
/* ----- hair confetti (7 pieces from head at 22.20) ----- */
function drawHairConfetti(c, t) {
  if (t < 22.20) return;
  // head centre around 22.9 (static pose): from citizen moves
  const hcx = 700, hcy = 948;
  const cols = [CONFETTI[2], CONFETTI[4], CONFETTI[1], CONFETTI[5], CONFETTI[0], CONFETTI[6], CONFETTI[7]];
  for (let i = 0; i < 7; i++) {
    const t0 = 22.20 + 0.13 * i;
    if (t < t0) continue;
    const sign = i < 3 ? -1 : (i > 3 ? 1 : 1);
    const sx = -45 + 90 * i / 6, sy = -80;
    const ex = sign * 70, ey = 5;
    const a = t - t0;
    let lx, ly, rot = i * 1.1 + a * 3;
    if (a < 0.28) {
      const u = a / 0.28;
      // quadratic arc along scalp
      const cx0 = sign * 74, cy0 = -82;
      const v = 1 - u;
      lx = v * v * sx + 2 * v * u * cx0 + u * u * ex;
      ly = v * v * sy + 2 * v * u * cy0 + u * u * ey;
    } else {
      const u = clamp((a - 0.28) / 0.45);
      const e2 = u * u;
      lx = ex + sign * 10 * e2;
      ly = ey + 150 * e2;
      // rest on sweater/mound top
    }
    const x = hcx + lx, y = hcy + ly;
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = cols[i];
    if (i % 3 === 0) { c.beginPath(); c.moveTo(0, -7); c.lineTo(7, 6); c.lineTo(-7, 6); c.closePath(); c.fill(); }
    else if (i % 3 === 1) { c.beginPath(); c.arc(0, 0, 5.5, 0, TAU); c.fill(); }
    else { c.fillRect(-7, -5, 14, 10); }
    c.strokeStyle = 'rgba(28,31,38,0.5)'; c.lineWidth = 1.6; c.stroke();
    c.restore();
  }
}

/* ================= SCREEN-SPACE OVERLAYS ================= */
function drawFlash(c, t) {
  if (t < 10.80 || t >= 10.98) return;
  const u = (t - 10.80) / 0.18;
  const a = Math.min(0.65, 0.58 * Math.pow(1 - u, 2));
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = `rgba(255,255,255,${a})`; c.fillRect(0, 0, W, H);
  c.restore();
}
function drawClock(c) {
  const x = 90, y = 256, w = 578, h = 64;
  c.save();
  rr(c, x, y, w, h, 14); c.fillStyle = rgba(C.clockBack, 0.82); c.fill();
  c.strokeStyle = rgba(C.amber, 0.45); c.lineWidth = 3; c.stroke();
  const px = fitPx(c, '1 ЯНВАРЯ 2027 · 11:47', 'mono', 44, 40, w - 24);
  txt(c, '1 ЯНВАРЯ 2027 · 11:47', x + w / 2, y + h / 2 + 2, 'mono', px, C.clockText);
  c.restore();
}

/* speaker mouth in screen space */
function speakerMouthScreen(speaker, cam, t) {
  if (speaker === 'courier') {
    const st = courierState(t), g = courierGeom(t, st);
    const c0 = Math.cos(g.hrot), s0 = Math.sin(g.hrot);
    const lx = 29 * g.k, ly = 28 * g.k;
    const wx = g.headC[0] + lx * c0 - ly * s0, wy = g.headC[1] + lx * s0 + ly * c0;
    return project(cam, wx, wy);
  }
  if (speaker === 'citizen') {
    const v = evalMove(CITIZEN_MOVES, t);
    const lean = v[2] * DEG, up = [Math.sin(lean), -Math.cos(lean)];
    const amp = ((t >= 10.80 && t < 11.40) || t >= 28.75) ? 1 : 2.5;
    const breath = -amp * Math.sin(TAU * 0.28 * t);
    const neck = [v[0] + up[0] * (200 + breath), v[1] + up[1] * (200 + breath)];
    const hrot = lean * 0.55 + v[3] * DEG;
    const hup = [-Math.sin(hrot), -Math.cos(hrot)];
    const run = [Math.cos(hrot), Math.sin(hrot)];
    const hc = [neck[0] + hup[0] * 92 + v[4], neck[1] + hup[1] * 92 + v[5] + breath * 0.5];
    const wx = hc[0] + run[0] * 0 + (-hup[0]) * 46, wy = hc[1] + (-hup[1]) * 46;
    return project(cam, wx, wy);
  }
  // tablet: projected top edge centre
  const tb = tabletAt(t);
  const a = tb.rot * DEG;
  const tx = tb.x + (0 * Math.cos(a) - (-168) * Math.sin(a)) * tb.sc;
  const ty = tb.y + (0 * Math.sin(a) + (-168) * Math.cos(a)) * tb.sc;
  return project(cam, tx, ty);
}

function drawBubbles(c, cam, t) {
  for (const B of BUBBLES) {
    const [id, on, off, x, y, w, h, speaker, lines, style] = B;
    if (t < on || t >= off) continue;
    // pop-in (5 frames), out (3 frames)
    let sIn = 1, a = 1, sOut = 1;
    const inK = (t - on) * FPS;
    if (style !== 'cover') {
      if (inK < 4) {
        const ks = [0.82, 0.94, 1.05, 1.02, 1.0];
        const i0 = Math.max(0, Math.floor(inK)), f = inK - i0;
        sIn = i0 >= 4 ? 1 : lerp(ks[i0], ks[Math.min(4, i0 + 1)], f);
      }
    } else {
      // cover bubble: complete, static, fully opaque at frame 0; leaves in the common way
    }
    const remain = (off - t) * FPS;
    if (remain < 3) { a = clamp((remain - 1) / 2); sOut = 0.96 + 0.04 * clamp((remain - 1) / 2); }
    if (a <= 0.002) continue;
    const m = speakerMouthScreen(speaker, cam, t);
    const bx = clamp(m[0], x + 44, x + w - 44), by = y + h;
    let dx = m[0] - bx, dy = m[1] - by;
    const d = Math.hypot(dx, dy) || 1;
    const len = clamp(d - 24, 16, 110);
    dx /= d; dy /= d;
    const tip = [bx + dx * len, by + dy * len];
    const nb = [bx - dy * 30, by + dx * 30], nc = [bx + dy * 30, by - dx * 30];
    c.save();
    c.globalAlpha = a;
    c.translate(bx, by); c.scale(sIn * sOut, sIn * sOut); c.translate(-bx, -by);
    // soft shadow
    c.fillStyle = rgba(C.ink, 0.25);
    rr(c, x + 7, y + 9, w, h, 30); c.fill();
    poly(c, [[nb[0] + 7, nb[1] + 9], [tip[0] + 7, tip[1] + 9], [nc[0] + 7, nc[1] + 9]]); c.fill();
    // tail (ink stroke, then white fill); card covers the base
    poly(c, [nb, tip, nc]); c.strokeStyle = C.ink; c.lineWidth = 12; c.lineJoin = 'round'; c.stroke();
    poly(c, [nb, tip, nc]); c.fillStyle = C.white; c.fill();
    // card
    rr(c, x, y, w, h, 30); c.fillStyle = C.white; c.fill();
    c.strokeStyle = C.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.stroke();
    // text
    const isCover = style === 'cover';
    const padX = 28;
    const px = isCover ? fitPx(c, lines, 'black', 64, 50, w - 2 * padX) : fitPx(c, lines, 'narrow', 50, 44, w - 2 * padX);
    const lh = isCover ? 72 : 54;
    const y0 = y + h / 2 + (isCover ? 0 : -1) - (lines.length - 1) * lh / 2;
    c.font = FONT[isCover ? 'black' : 'narrow'](px);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = C.ink;
    for (let i = 0; i < lines.length; i++) c.fillText(lines[i], x + w / 2, y0 + i * lh + 2);
    c.restore();
  }
}

function drawTagBahily(c, t) {
  const on = 2.30, off = 3.70;
  if (t < on || t >= off) return;
  let sc = 1, a = 1;
  const u = (t - on) / 0.13;
  if (u < 1) sc = 0.3 + 0.7 * ease('outBack', u);
  if (t > off - 0.10) { const v = (t - (off - 0.10)) / 0.10; a = 1 - v; sc *= 1 - 0.05 * v; }
  const [x, y, w, h] = [100, 1372, 340, 80];
  c.save(); c.globalAlpha = a;
  c.translate(x + w / 2, y + h / 2); c.scale(sc, sc); c.translate(-(x + w / 2), -(y + h / 2));
  rr(c, x + 6, y + 8, w, h, 22); c.fillStyle = 'rgba(28,31,38,0.25)'; c.fill();
  rr(c, x, y, w, h, 22); c.fillStyle = C.cover; c.fill();
  c.save(); rr(c, x, y, w, h, 22); c.clip();
  c.fillStyle = 'rgba(255,255,255,0.28)'; rr(c, x + 14, y + 8, w - 28, 12, 6); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.15)'; c.fillRect(x, y + h - 14, w, 14);
  c.restore();
  rr(c, x, y, w, h, 22); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  const px = fitPx(c, 'БАХИЛЫ', 'black', 48, 42, 240);
  txt(c, 'БАХИЛЫ', 238, 1372 + 42, 'black', px, C.white);
  glyphCheck(c, 391, 1412, 1.05, C.white, 9);
  c.restore();
}

function drawBadgeBank(c, t) {
  const on = 12.40, off = 13.65;
  if (t < on || t >= off) return;
  let a = 0.90 + 0.10 * Math.cos(TAU * 1.2 * (t - on));
  let sc = 1;
  const u = (t - on) / 0.12;
  if (u < 1) { sc = 0.7 + 0.3 * ease('outBack', u); a *= clamp(u * 2); }
  if (t > off - 0.10) { const v = (t - (off - 0.10)) / 0.10; a *= 1 - v; }
  c.save(); c.globalAlpha = a;
  c.translate(655, 650); c.scale(sc, sc); c.translate(-655, -650);
  rr(c, 655 - 165 + 5, 650 - 29 + 6, 330, 58, 18); c.fillStyle = 'rgba(28,31,38,0.25)'; c.fill();
  rr(c, 655 - 165, 650 - 29, 330, 58, 18); c.fillStyle = C.badgeRed; c.fill();
  c.strokeStyle = C.white; c.lineWidth = 4; c.stroke();
  // bank card icon
  rr(c, 502, 641, 28, 19, 4); c.fillStyle = C.white; c.fill();
  c.fillStyle = C.gold; c.fillRect(502, 645, 28, 4);
  c.strokeStyle = C.white; c.lineWidth = 3; rr(c, 508, 652, 8, 5, 1); c.stroke();
  const px = fitPx(c, 'БАНК: АВТОПЛАТЁЖ', 'narrow', 33, 29, 280);
  txt(c, 'БАНК: АВТОПЛАТЁЖ', 655 + 16, 650 + 1, 'narrow', px, C.white);
  c.restore();
}

function drawNumerals(c, t) {
  for (const N of NUMERALS) {
    const [on, off] = N.on;
    if (t < on || t >= off) continue;
    let sc = 1, a = 1;
    const k = (t - on) * FPS;
    if (k < 5) {
      const ks = [1.45, 1.0, 1.08, 1.02, 1.0];
      const i0 = Math.max(0, Math.min(4, Math.floor(k))), f = k - i0;
      sc = i0 >= 4 ? 1 : lerp(ks[i0], ks[i0 + 1], f);
      a = clamp(k * 3);
    }
    const outT = off - 0.25;
    if (t > outT) { const u = (t - outT) / 0.25; sc *= lerp(1, 0.9, ease('inQuad', u)); a *= 1 - smooth(u); }
    c.save(); c.globalAlpha = a;
    c.translate(N.screen[0], N.screen[1]); c.rotate(N.rot * DEG); c.scale(sc, sc);
    c.font = FONT.black(260); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = C.ink; c.lineWidth = 18; c.strokeText(N.text, 0, 14);
    c.fillStyle = C.gold; c.fillText(N.text, 0, 14);
    c.fillStyle = 'rgba(255,255,255,0.25)';
    c.save(); c.beginPath(); c.rect(-200, -150, 400, 150); c.clip(); c.fillText(N.text, 0, 14); c.restore();
    c.restore();
  }
}

function drawBah(c, t) {
  const on = 18.90, off = 19.55;
  if (t < on || t >= off) return;
  const k = (t - on) * FPS;
  const ks = [0.65, 0.95, 1.08, 1.02, 1.0];
  let sc = 1;
  if (k < 4) { const i0 = Math.max(0, Math.floor(k)), f = k - i0; sc = lerp(ks[i0], ks[i0 + 1], f); }
  const rem = (off - t) * FPS;
  let a = 1; if (rem < 3) a = clamp(rem / 3);
  c.save(); c.globalAlpha = a;
  c.translate(540, 465); c.rotate(-4 * DEG); c.scale(sc, sc);
  // 14-point paper starburst, alternating radii 185/137 x 1.25
  starPath(c, 0, 0, 185 * 1.25, 137 * 1.25, 14, -Math.PI / 2 + 0.11);
  c.fillStyle = C.goldLight; c.fill();
  c.save(); starPath(c, 0, 0, 185 * 1.25, 137 * 1.25, 14, -Math.PI / 2 + 0.11); c.clip();
  c.fillStyle = rgba(C.gold, 0.55); starPath(c, 30, 34, 185 * 1.25, 137 * 1.25, 14, -Math.PI / 2 + 0.11); c.fill();
  c.restore();
  starPath(c, 0, 0, 185 * 1.25, 137 * 1.25, 14, -Math.PI / 2 + 0.11);
  c.strokeStyle = C.ink; c.lineWidth = 8; c.lineJoin = 'round'; c.stroke();
  // text
  const px = fitPx(c, 'БАХ!', 'black', 112, 98, 460);
  txt(c, 'БАХ!', 0, 2, 'black', px, C.stampRed, { stroke: C.white, strokeW: 12 });
  c.restore();
}

function drawAppCard(c, t) {
  const on = 24.25, off = 26.20;
  if (t < on || t >= off) return;
  let a = 1, sc = 1;
  const u = (t - on) / 0.18;
  if (u < 1) { sc = 0.55 + 0.45 * ease('outBack', u); a = clamp(u * 4); }
  if (t > off - 0.10) { const v = (t - (off - 0.10)) / 0.10; a *= 1 - smooth(v); sc *= 1 - 0.05 * smooth(v); }
  const x = 474, y = 340, w = 456, h = 246;
  c.save(); c.globalAlpha = a;
  c.translate(702, 463); c.scale(sc, sc); c.translate(-702, -463);
  // shadow
  rr(c, x + 8, y + 10, w, h, 26); c.fillStyle = rgba(C.ink, 0.28); c.fill();
  // card
  rr(c, x, y, w, h, 26); c.fillStyle = C.white; c.fill();
  c.save(); rr(c, x, y, w, h, 26); c.clip();
  c.fillStyle = C.yellow; c.fillRect(x, y, w, 62);
  c.fillStyle = rgba(C.yellowLight, 0.8); c.fillRect(x, y, w, 10);
  c.fillStyle = rgba(C.ink, 0.12); c.fillRect(x, y + 62, w, 3);
  // header text
  const p1 = fitPx(c, 'ГОСРАССТРЕЛ · ДОСТАВКА', 'narrow', 32, 28, 410);
  txt(c, 'ГОСРАССТРЕЛ · ДОСТАВКА', 702, 372 + 1, 'narrow', p1, C.ink);
  c.restore();
  rr(c, x, y, w, h, 26); c.strokeStyle = C.ink; c.lineWidth = 6; c.stroke();
  // line 2
  const p2 = fitPx(c, 'ОЦЕНИТЕ КУРЬЕРА', 'narrow', 44, 39, 410);
  txt(c, 'ОЦЕНИТЕ КУРЬЕРА', 702, 438, 'narrow', p2, C.ink);
  // stars
  const xs = [538, 620, 702, 784, 866];
  for (let i = 0; i < 5; i++) {
    const ts = APP_STARS[i], d = t - ts;
    let s = 1;
    if (d >= 0) s = 1 + 0.30 * Math.exp(-d / 0.07) * Math.sin(TAU * 5 * d);
    c.save(); c.translate(xs[i], 520); c.scale(s, s);
    glyphStar(c, 0, 0, 35, d >= 0 ? C.gold : C.starEmpty, C.ink, 5);
    if (d >= 0) {
      // small inner highlight
      c.fillStyle = rgba(C.goldLight, 0.55); starPath(c, -3, -3, 16, 7, 5); c.fill();
    }
    c.restore();
    if (d >= 0 && d < 0.13) {
      const g = 1 - d / 0.13;
      c.save(); c.translate(xs[i], 520); c.strokeStyle = rgba(C.gold, 0.9 * g + 0.1); c.lineWidth = 5; c.lineCap = 'round';
      for (let q = 0; q < 4; q++) {
        const ang = q * Math.PI / 2 + Math.PI / 4 + d * 4;
        c.beginPath(); c.moveTo(Math.cos(ang) * 45, Math.sin(ang) * 45); c.lineTo(Math.cos(ang) * 58, Math.sin(ang) * 58); c.stroke();
      }
      c.restore();
    }
  }
  c.restore();
}

function drawFinePrint(c, t) {
  const on = 28.86;
  if (t < on) return;
  const u = clamp((t - on) / 0.12);
  c.save(); c.globalAlpha = smooth(u);
  const dy = (1 - ease('outCubic', u)) * 14;
  rr(c, 118, 1400 + dy, 790, 52, 16); c.fillStyle = rgba(C.clockBack, 0.90); c.fill();
  const px = fitPx(c, 'Сатирический мультфильм · Конфетти за счёт заявителя', 'narrow', 34, 30, 760);
  txt(c, 'Сатирический мультфильм · Конфетти за счёт заявителя', 513, 1427 + dy, 'narrow', px, C.paper);
  c.restore();
}

/* ================= MAIN RENDER ================= */
function citizenHandR(t) {
  let h = [0, 0];
  if (t <= 21.80) {
    const v = evalMove(CITIZEN_MOVES, Math.min(t, 21.80));
    h = [v[8], v[9]];
    if (t >= 0.18 && t < 1.75) h[1] += 3 * Math.sin(TAU * 9 * t);
    if (t >= 15.60) h = bowlLocalToWorld(bowlAt(t), 103, 0);
  } else {
    const v = evalMove(CITIZEN_MOVES, t);
    h = [v[8], v[9]];
  }
  return h;
}
function drawSpoonAndGob(c, t) {
  const hand = citizenHandR(t);
  const bowl = bowlAt(t);
  const s = spoonAt(t, hand, bowl);
  if (t < 3.12) {
    const shift = t < 2.95 ? 0 : 24 * clamp((t - 2.95) / 0.17);
    drawSpoonProp(c, s.x, s.y, s.ang, shift);
  } else {
    drawSpoonProp(c, s.x, s.y, s.ang, null);
  }
  drawGob(c, t, hand, bowl);
  drawSplash(c, t);
}

function drawCatOnStar(c, t) {
  const st = catState(t);
  const sw = treeSwing(t) * DEG;
  const starC = treeTransform(t)(860, 655);
  const rotStar = sw + starTilt(t) * DEG;
  const cx = starC[0] + 23 * Math.sin(rotStar), cy = starC[1] - 23 * Math.cos(rotStar);
  let rot = sw;
  if (t >= 18.90 && t < 21.80) rot = sw * 0.5;
  c.save(); c.translate(cx, cy); c.rotate(rot);
  drawCat(c, t, st);
  c.restore();
}
function drawCatWorld(c, t) {
  const st = catState(t);
  c.save(); c.translate(st.x, st.y); c.rotate(st.face * 0.0);
  drawCat(c, t, st);
  c.restore();
}
function drawCatOnArm(c, t) {
  const st = catState(t);
  st.face = (t >= 3.95) ? -1 : 1;
  c.save(); c.translate(st.x, st.y);
  drawCat(c, t, st);
  c.restore();
}

function drawContactShadow(c, x, y, rx, ry) {
  c.fillStyle = rgba(C.ink, 0.28);
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill();
}

function renderWorld(c, t, cam) {
  const ds = doorState(t);
  // cached static backdrop: wall, wallpaper, baseboard, floor, hallway, sconce, picture, rug, foreground
  drawBackdrop(c, cam);
  c.save(); c.translate(ds.fx, 0); drawDoorFrame(c, 0); c.restore();
  const courierBehind = t >= 28.25;
  if (courierBehind) { drawCourier(c, t, {}); drawTablet(c, t); }
  c.save(); c.translate(ds.fx, 0); drawDoorLeaf(c, t, 0); c.restore();

  drawGarland(c, t);
  drawBokehFast(c, t);
  drawTreeFast(c, t);
  if (t >= 15.80 && t < 28.80) drawCatOnStar(c, t);
  drawSofaFast(c, t);
  if (t < 15.38) drawCatOnArm(c, t);
  drawHallWedgeFast(c, t);

  if (!courierBehind) {
    const cs0 = courierState(t);
    const ay = (cs0.fL[1] + cs0.fR[1]) / 2;
    drawContactShadow(c, (cs0.fL[0] + cs0.fR[0]) / 2 - 6, ay + 13, 100 * cs0.k, 17);
    drawCourier(c, t, {});
    drawShoePop(c, t);
  }
  if (!courierBehind) drawTablet(c, t);
  drawClipboard(c, t);
  drawPopper(c, t);
  drawConfettiGroup(c, t, false);

  // citizen contact shadow
  {
    const v = evalMove(CITIZEN_MOVES, t);
    drawContactShadow(c, (v[10] + v[12]) / 2, (v[11] + v[13]) / 2 + 13, 100, 17);
  }
  drawCitizen(c, t);
  drawTable(c, t);
  // Z exception: from 19.05 the bowl is drawn above the mound
  drawMound(c, t);
  drawBowl(c, t);
  drawCitizenForearms(c, t);
  drawReceipt(c, t);
  drawSpoonAndGob(c, t);
  drawDustpan(c, t);
  drawBroom(c, t);
  drawBroomTag(c, t);
  drawHairConfetti(c, t);
  drawEndConfetti(c, t);
  if ((t >= 15.38 && t < 15.80) || t >= 28.80) drawCatWorld(c, t);
  drawPhotoFrame(c, t);
  drawPhotoStamp(c, t);
  if ((t >= 9.35 && t < 11.15) || (t >= 21.80 && t < 23.15)) drawCourierNearArm(c, t);
  drawConfettiGroup(c, t, true);
  drawStreamers(c, t);
  drawPopperFx(c, t);
  drawFlyingTangerines(c, t);
  drawLightPoolsFast(c, t);
  drawDust(c, t);
  drawDraftStreaks(c, t);
}

function drawFrame(tIn) {
  let t = clamp(tIn, 0, DUR);
  // final lock: everything sampled at <= 29.60 so frames 888..899 are identical
  t = Math.min(t, T_LOCK);
  const cam = cameraAt(t);
  const c = ctx;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none';
  c.fillStyle = C.wall; c.fillRect(0, 0, W, H);
  // world through camera
  c.save();
  const s = cam.s * cam.mul;
  c.translate(540 + cam.shx, 960 + cam.shy);
  c.rotate(cam.rot + cam.shrot);
  c.scale(s, s);
  c.translate(-cam.cx, -cam.cy);
  renderWorld(c, t, cam);
  c.restore();

  // screen space overlays (never affected by camera)
  c.setTransform(1, 0, 0, 1, 0, 0);
  drawFlash(c, t);
  drawBloom(c, t);
  drawVignette(c);
  drawGrain(c);
  drawClock(c);
  drawTagBahily(c, t);
  drawBadgeBank(c, t);
  drawNumerals(c, t);
  drawBah(c, t);
  drawStampShot(c, t);
  drawAppCard(c, t);
  drawStampEnd(c, t);
  drawBubbles(c, cam, t);
  drawFinePrint(c, t);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none';
}

/* ---- boot ---- */
function initFilm() {
  buildSprites();
  // touch cached assets so first frame is not slower
  getStamp('shot'); getStamp('end');
}

window.renderAt = function (t) { drawFrame(t); };
window.FILM = { W, H, FPS, DUR, frames: 900 };
initFilm();
drawFrame(0);

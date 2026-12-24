// Pandemonium: the capital of Hell, as Milton named it and as a theater would build it. Every machine is a terrace of basalt in a river of
// lava. Claude is a smith with two horns, Codex a cook with long ears. `this` is the Holo, as in skins.js.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, faces, fill } from './shade.js';

export const look = {
  bad: [255, 62, 98], blend: 'source-over', wave: { holo: [255, 208, 178], claude: [255, 132, 72], codex: [150, 160, 255], blend: 'source-over' },
  quiet: '#e8d3c4', small: '#dcc4b5', wrong: '#ffa5b6', needs: '#ffe65a', shadow: '#0e0507', names: '#fdf0dd', says: '#dcc4b2', ui: 'Vollkorn',
  term: { background: '#0f090b', foreground: '#f1e0d0', cursor: '#ff9a6a', selectionBackground: '#ff9a6a44', black: '#2a1c1f', red: '#ff7088', green: '#a4d192', yellow: '#ffe65a', blue: '#a6b0ff', magenta: '#e79fd3', cyan: '#93d0ca', white: '#f8eadb',
    brightBlack: '#a8918a', brightRed: '#ff9fb0', brightGreen: '#c4e6b6', brightYellow: '#fff09a', brightBlue: '#c6ccff', brightMagenta: '#f3c4e6', brightCyan: '#bfe8e3', brightWhite: '#fffaf3' },
};

const FLOOR = -120, INK = [26, 11, 15], BONE = [246, 228, 204], IRON = [92, 86, 98], LAVA = [244, 78, 26], HOT = [255, 140, 74], ASH = [132, 122, 124], BASALT = [66, 53, 60], COLD = [104, 108, 122], SMOKE = [70, 54, 60];
let clock = 0;

// ---- the two imps, drawn like the figures of a paper theater: feet at 0, 0, and up is less ----

const paints = new Map();
// Light from the upper left, and the glow of the lava from below. The same paint serves every imp of that color.
function paint(g, c, y0, y1) { const key = c + '|' + y0; let f = paints.get(key); if (!f) { if (paints.size > 90) paints.clear(); f = g.createLinearGradient(-9, y0, 9, y1); f.addColorStop(0, rgba(tone(c, 1.34), 1)); f.addColorStop(.5, rgba(c, 1)); f.addColorStop(1, rgba(tone(c, .6), 1)); paints.set(key, f); } return f; }
const shape = (g, c, w, f) => { g.beginPath(); f(g); if (c) { g.fillStyle = Array.isArray(c) ? rgba(c, 1) : c; g.fill(); } if (w) { g.strokeStyle = rgba(INK, 1); g.lineWidth = w; g.stroke(); } };
const oval = (x, y, a, b, w = 0) => g => { g.moveTo(x + a * Math.cos(w), y + a * Math.sin(w)); g.ellipse(x, y, a, b, w, 0, TAU); };
const poly = (...p) => g => { p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
const limb = (g, c, w, ...p) => { for (const [q, l] of [[INK, w + 2.6], [c, w]]) { g.strokeStyle = rgba(q, 1); g.lineWidth = l; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); } };
const wing = (g, c, s, flap, y = -30) => shape(g, tone(c, .62), 1.8, g => { const h = -14 - 15 * flap; g.moveTo(s * 7, y); g.quadraticCurveTo(s * 18, y + h - 8, s * 37, y + h); g.quadraticCurveTo(s * 32, y + h + 9, s * 30, y + h + 17); g.quadraticCurveTo(s * 24, y + h + 13, s * 20, y + 7 + h * .3); g.quadraticCurveTo(s * 14, y + 3, s * 7, y + 12); g.closePath(); });
// The trumpet is for one thing only: somebody waits for you.
function trumpet(g, y, t) {
  g.save(); g.translate(5, y); g.rotate(-.5 + .07 * Math.sin(t * 9)); shape(g, C.ask, 2, g => { g.moveTo(0, -1.8); g.lineTo(29, -2.6); g.quadraticCurveTo(38, -4, 45, -12); g.lineTo(45, 12); g.quadraticCurveTo(38, 4, 29, 2.6); g.lineTo(0, 1.8); g.closePath(); }); shape(g, tone(C.ask, .72), 1.4, oval(45, 0, 3.4, 12));
  shape(g, C.ask, 1.4, poly([9, 2.4], [27, 2.4], [27, 17], [18, 13], [9, 17])); for (let i = 0; i < 3; i++) { const u = (t * 1.1 + i / 3) % 1; for (const [c, w] of [[INK, 4.6], [C.ask, 2.6]]) { g.strokeStyle = rgba(c, (1 - u) * (w > 4 ? .5 : 1)); g.lineWidth = w; g.beginPath(); g.arc(44, 0, 10 + 26 * u, -.62, .62); g.stroke(); } } g.restore();
}
const eyes = (g, x, y, r, mood, look, c, id) => {
  const shut = mood === 'sleep' || (clock * .31 + id) % 1 > .965;
  for (const s of [-1, 1]) {
    if (mood === 'out') { for (const o of [-1, 1]) { g.strokeStyle = rgba(INK, 1); g.lineWidth = 2; g.beginPath(); g.moveTo(s * x - 3, y - 3 * o); g.lineTo(s * x + 3, y + 3 * o); g.stroke(); } continue; }
    if (mood === 'dizzy') { shape(g, [255, 250, 242], 1.5, oval(s * x, y, r, r * 1.2)); g.strokeStyle = rgba(INK, 1); g.lineWidth = 1.3; g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * .75 + clock * 5 * s, q = i * r * .058; g.lineTo(s * x + q * Math.cos(a), y + q * Math.sin(a)); } g.stroke(); continue; }
    if (shut) { g.strokeStyle = rgba(INK, 1); g.lineWidth = 1.8; g.beginPath(); g.arc(s * x, y - 1, r * .8, .3, Math.PI - .3); g.stroke(); continue; }
    shape(g, [255, 250, 242], 1.5, oval(s * x, y, r, r * 1.2)); shape(g, INK, 0, oval(s * x + look * r * .4, y + r * .18, r * .5, r * .6));
    if (mood === 'rest') shape(g, tone(c, .85), 1.3, g => { g.ellipse(s * x, y, r, r * 1.2, 0, Math.PI, TAU); g.closePath(); });
  }
};
// How far the hammer is up: slowly, and then all at once.
const blow = (t, id) => { const u = (t * 1.35 + id) % 1; return u < .62 ? [.42 - 2.3 * Math.sin(u / .62 * Math.PI / 2), 0] : u < .74 ? [-1.88 + 2.3 * ((u - .62) / .12) ** 2, 0] : [.42, 1 - (u - .74) / .26]; };

function smith(g, c, mood, t, id, fine) {
  const fly = mood === 'fly', sit = mood === 'rest' || mood === 'sleep', work = mood === 'work' || mood === 'dizzy', [turn, hit] = work ? blow(t, id) : [sit ? 1.05 : .5, 0], d = sit ? 7 : 0, breath = sit ? .6 * Math.sin(t * 1.6 + id * 9) : 0;
  if (!fly && mood !== 'walk' && mood !== 'out') {                                                     // the anvil
    shape(g, [70, 64, 76], 2, g => { g.moveTo(17, -17); g.lineTo(46, -17); g.quadraticCurveTo(43, -11, 36, -10); g.lineTo(36, -6); g.lineTo(42, 0); g.lineTo(22, 0); g.lineTo(27, -6); g.lineTo(27, -10); g.quadraticCurveTo(20, -11, 17, -17); g.closePath(); }); g.strokeStyle = rgba([150, 140, 150], .9); g.lineWidth = 1.4; g.beginPath(); g.moveTo(19, -16); g.lineTo(44, -16); g.stroke();
    if (work) shape(g, mix(HOT, [255, 232, 214], hit), 1.2, g => g.rect(23, -21, 18, 4));
  }
  const wag = 5 * Math.sin(t * (work ? 5 : 1.4) + id * 7); limb(g, tone(c, .8), 2.6, [-9, -12 + d], [-20, -9 + d], [-26, -18 + d], [-25 + wag * .4, -29 + d]); shape(g, tone(c, .8), 1.5, poly([-25 + wag * .4, -39 + d], [-19 + wag * .4, -29 + d], [-31 + wag * .4, -29 + d]));
  const flap = fly ? Math.sin(t * 13 + id * 5) : -.75; for (const s of [-1, 1]) wing(g, c, s, flap, -29 + d);
  if (sit) for (const s of [-1, 1]) limb(g, tone(c, .82), 5, [s * 6, -5], [s * 15, -3]); else for (const s of [-1, 1]) limb(g, tone(c, .82), 5, [s * 6, -11], [s * (fly ? 9 : 7), fly ? 1 + 2 * Math.sin(t * 6 + s) : -2]);
  for (const s of [-1, 1]) shape(g, tone(c, .7), 1.5, oval(sit ? s * 17 : s * (fly ? 10 : 9), sit ? -4 : fly ? 3 : -2, 5.6, 3.2));
  shape(g, paint(g, c, -38, -4), 2, oval(0, -21 + d, 14.5 + breath, 15)); shape(g, [96, 54, 44], 1.4, g => { g.moveTo(-9, -29 + d); g.lineTo(9, -29 + d); g.lineTo(12, -13 + d); g.quadraticCurveTo(0, -4 + d, -12, -13 + d); g.closePath(); });
  if (fine) { g.strokeStyle = rgba([170, 110, 84], 1); g.lineWidth = 1; g.beginPath(); g.moveTo(-9, -24 + d); g.lineTo(9.6, -24 + d); g.stroke(); shape(g, [70, 38, 32], 1, g => g.rect(-5, -20 + d, 10, 7)); }
  const y = d - 46 - breath;                                                             // horns, ears, head
  for (const s of [-1, 1]) { shape(g, BONE, 1.8, g => { g.moveTo(s * 4, y - 9); g.quadraticCurveTo(s * 10, y - 15, s * 12, y - 28); g.quadraticCurveTo(s * 20, y - 14, s * 13, y - 5); g.closePath(); }); shape(g, tone(c, .85), 1.6, poly([s * 13, y - 4], [s * 24, y - 7], [s * 14, y + 5])); }
  if (fine) { g.strokeStyle = rgba([150, 118, 96], .9); g.lineWidth = 1; g.beginPath(); for (const s of [-1, 1]) for (const v of [11, 15, 19]) { g.moveTo(s * 8.6, y - v); g.lineTo(s * (16.6 - (v - 11) * .3), y - v - 1); } g.stroke(); }
  shape(g, paint(g, c, -62, -30), 2, oval(0, y, 15.5, 13.6)); eyes(g, 5.8, y - 1, 4.7, mood, work ? .7 : fly ? .8 : .1, c, id);
  if (work) { g.strokeStyle = rgba(INK, 1); g.lineWidth = 2; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(s * 2, y - 6.5); g.lineTo(s * 10, y - 9.5); } g.stroke(); }
  if (!fly) { g.strokeStyle = rgba(INK, 1); g.lineWidth = 1.7; g.beginPath(); if (mood === 'out') { g.arc(0, y + 10.5, 3.6, Math.PI, TAU); } else { g.moveTo(-6.5, y + 6); g.quadraticCurveTo(0, y + (sit ? 8.5 : 11.5), 6.5, y + 6); } g.stroke(); if (!sit && mood !== 'out') shape(g, [255, 250, 242], .8, poly([2.4, y + 8], [5.4, y + 7], [4.6, y + 11])); }
  limb(g, tone(c, .9), 4.6, [-12, -28 + d], [-19, -21 + d], [-12, -15 + d]);
  if (fly) { limb(g, tone(c, .9), 4.6, [12, -28], [18, -34], [15, -42]); return trumpet(g, y + 5, t); }
  if (mood === 'walk') { limb(g, tone(c, .9), 4.6, [12, -28], [21, -31]); return lantern(g, 24, -31); }
  g.save(); g.translate(11, -28 + d); g.rotate(turn); limb(g, [150, 98, 62], 2.8, [10, 0], [31, 0]); shape(g, [168, 164, 176], 1.8, g => g.roundRect(25, -8, 10, 16, 2)); limb(g, tone(c, .9), 4.8, [0, 0], [13, 0]); g.restore();
  if (hit > 0) for (let i = 0; i < 9; i++) { const a = -2.9 + i * .33, u = 1 - hit, q = 6 + 34 * u; shape(g, mix(HOT, [255, 236, 220], hit), 0, oval(32 + q * Math.cos(a), -20 + q * Math.sin(a) + 20 * u * u, 2.2 * hit + .4, 2.2 * hit + .4)); }
}
const lantern = (g, x, y) => { limb(g, IRON, 1.4, [x, y], [x + 2, y + 6]); shape(g, HOT, 1.8, g => g.roundRect(x - 3, y + 6, 10, 13, 2)); shape(g, [255, 214, 186], 0, oval(x + 2, y + 13, 2, 4)); };

function cook(g, c, mood, t, id, fine) {
  const fly = mood === 'fly', sit = mood === 'rest' || mood === 'sleep', work = mood === 'work' || mood === 'dizzy', d = sit ? 12 : 0, stir = t * 3.1 + id * 8, breath = sit ? .5 * Math.sin(t * 1.5 + id * 9) : 0;
  const tail = 5 * Math.sin(t * (work ? 3 : 1.2) + id * 5); limb(g, tone(c, .78), 2, [-6, -16 + d], [-16, -12 + d], [-21, -22 + d], [-28, -20 + d + tail * .5]); shape(g, BONE, 1.5, oval(-29, -21 + d + tail * .5, 4, 4));
  if (fly) for (const s of [-1, 1]) { const f = Math.sin(t * 17 + id * 3 + s); for (const o of [0, 1]) shape(g, tone(c, 1.35), 1.4, oval(s * 22, -38 + 10 * o - 5 * f, 16, 4, s * (-.35 + .5 * o - .3 * f))); }
  if (sit) for (const s of [-1, 1]) limb(g, tone(c, .78), 3.6, [s * 4, -4], [s * 10, -11], [s * 15, -2]); else for (const s of [-1, 1]) limb(g, tone(c, .78), 3.6, [s * 4, -15], [s * (fly ? 7 : 5), fly ? -1 + 2 * Math.sin(t * 5 + s) : -2]);
  for (const s of [-1, 1]) shape(g, tone(c, .66), 1.4, poly([s * (sit ? 12 : 2.5), 0], [s * (sit ? 22 : 13), 0], [s * (sit ? 15 : 5), -5]));
  shape(g, paint(g, c, -44, -12), 2, g => g.roundRect(-8.5 - breath, -42 + d, 17 + 2 * breath, 29, 6)); shape(g, BONE, 1.3, poly([-5.5, -40 + d], [5.5, -40 + d], [6.5, -17 + d], [-6.5, -17 + d])); if (fine) { g.strokeStyle = rgba([176, 134, 110], 1); g.lineWidth = 1; g.beginPath(); for (const v of [-33, -28, -23]) { g.moveTo(-4, v + d); g.lineTo(4, v + d); } g.stroke(); }
  const y = d - 54 - breath, droop = sit || mood === 'out' ? 11 : 0;                      // one long horn, long ears, goggles
  shape(g, BONE, 1.8, g => { g.moveTo(-4, y - 9); g.quadraticCurveTo(-3, y - 26, 9, y - 33); g.quadraticCurveTo(5, y - 22, 5, y - 9); g.closePath(); });
  for (const s of [-1, 1]) shape(g, tone(c, .85), 1.7, g => { g.moveTo(s * 10, y - 6); g.quadraticCurveTo(s * 20, y - 12 + droop, s * 31, y - 12 + 1.7 * droop + 2 * Math.sin(t * 2 + s + id)); g.quadraticCurveTo(s * 22, y + droop, s * 10, y + 4); g.closePath(); });
  shape(g, paint(g, c, -68, -40), 2, poly([-13, y], [-8, y - 11], [8, y - 11], [13, y], [8, y + 11], [-8, y + 11]));
  g.strokeStyle = rgba(INK, 1); g.lineWidth = 4; g.beginPath(); g.moveTo(-12, y - 2); g.lineTo(12, y - 2); g.stroke(); for (const s of [-1, 1]) shape(g, [196, 178, 164], 1.4, oval(s * 5.6, y - 2, 6.2, 6.2)); eyes(g, 5.6, y - 2, 4.1, mood, work ? .8 : fly ? .8 : 0, c, id);
  if (!fly) { g.strokeStyle = rgba(INK, 1); g.lineWidth = 1.5; g.beginPath(); if (mood === 'out') g.arc(0, y + 9, 2.6, Math.PI, TAU); else { g.moveTo(-3.5, y + 7); g.quadraticCurveTo(1, y + (sit ? 7 : 9.5), 4.5, y + 5.6); } g.stroke(); }
  limb(g, tone(c, .9), 3.4, [-8, -38 + d], [-15, -30 + d], [-9, -24 + d]);
  if (fly) { limb(g, tone(c, .9), 3.4, [8, -38], [15, -42], [14, -49]); return trumpet(g, y + 6, t); }
  if (mood === 'walk') { limb(g, tone(c, .9), 3.4, [8, -38], [20, -37]); return lantern(g, 23, -37); }
  if (mood === 'out') return limb(g, tone(c, .9), 3.4, [8, -38], [15, -30], [18, -22]);
  // The pot, and what is cooking.
  const hand = work ? [23 + 3 * Math.cos(stir), -34 + 1.5 * Math.sin(stir)] : [18, -28 + d]; shape(g, [58, 52, 64], 2, g => { g.moveTo(20, -17); g.quadraticCurveTo(17, 0, 34, 0); g.quadraticCurveTo(51, 0, 48, -17); g.closePath(); }); shape(g, [96, 88, 100], 1.8, oval(34, -17, 15.5, 5)); shape(g, work ? mix(LAVA, HOT, .5 + .5 * Math.sin(t * 4 + id)) : [44, 32, 38], 1.2, oval(34, -17, 12, 3.4));
  if (work) { limb(g, [150, 98, 62], 2, hand, [34 + 7 * Math.cos(stir), -17 + 2 * Math.sin(stir)]); for (let i = 0; i < 5; i++) { const u = (t * .9 + i / 5 + id) % 1, q = 3.4 * Math.sin(Math.PI * u) + .5; shape(g, i % 2 ? HOT : tone(c, 1.2), 1, oval(30 + 9 * rnd('b' + i) + 3 * Math.sin(u * 7 + i), -19 - 30 * u, q, q)); } } else limb(g, [150, 98, 62], 2, [44, -17], [52, -38]);
  limb(g, tone(c, .9), 3.4, [8, -38 + d], [14, -34 + d], hand);
}
// A figure on the stage. `side` is where it looks.
function imp(g, x, y, k, tool, c, mood, t, id, side = 1) { g.save(); g.translate(x, y); g.scale(side * k, k); g.lineJoin = g.lineCap = 'round'; if (mood === 'out') { g.translate(-26, -9); g.rotate(1.42); } (tool === 'claude' ? smith : cook)(g, c, mood, t, id, k > .62); g.restore(); }
// Its words, on a scrap of paper. From far away only a small light is left.
function says(g, x, y, k, word, c, ink) {
  if (k < .44) { const r = 6; for (const [q, w] of [[r + 2, INK], [r, c]]) { g.fillStyle = rgba(w, 1); g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill(); } return; }
  const s = Math.min(1, Math.max(.8, k / .66)); g.font = `italic 700 ${15 * s}px Vollkorn, serif`; g.textAlign = 'center'; const w = g.measureText(word).width / 2 + 9 * s, h = 11 * s; g.beginPath(); g.roundRect(x - w, y - h, 2 * w, 2 * h, 9 * s); g.moveTo(x - 5 * s, y + h - 1); g.lineTo(x + 1 * s, y + h + 9 * s); g.lineTo(x + 6 * s, y + h - 1); g.strokeStyle = rgba(INK, 1); g.lineWidth = 3.4; g.stroke(); g.fillStyle = rgba(c, 1); g.fill(); g.fillStyle = rgba(ink, 1); g.fillText(word, x, y + 5 * s);
}

// ---- fire ----

function flame(g, x, y, k, t, id, c = LAVA) {
  for (const [w, h, q] of [[1, 1, c], [.56, .62, mix(c, [255, 168, 104], .8)]]) { const a = 2.2 * k * w, l = k * 9 * h * (1 + .16 * Math.sin(t * 11 + id * 7) + .1 * Math.sin(t * 17 + id * 3)), s = 1.8 * k * Math.sin(t * 6 + id * 5); g.fillStyle = rgba(q, 1); g.beginPath(); g.moveTo(x - a * 1.4, y); g.quadraticCurveTo(x - a * 2, y - l * .45, x + s, y - l); g.quadraticCurveTo(x + a * 2, y - l * .45, x + a * 1.4, y); g.quadraticCurveTo(x, y + a, x - a * 1.4, y); g.fill(); }
}
function smoke(h, x, y, z, t, { n = 7, up = 90, r = 5, wide = 18, a = .6, c = SMOKE, side = 20, speed = .22, id = 0 } = {}) { const g = h.g; for (let i = n - 1; i >= 0; i--) { const u = (i / n + t * speed + id) % 1, e = h.pr(x + side * u * u + (3 + 5 * u) * Math.sin(i * 2.4 + id * 9), y + up * u, z); g.fillStyle = rgba(mix(c, tone(c, 1.3), i % 2), a * Math.min(1, u * 7) * (1 - u) ** 1.2); g.beginPath(); g.arc(e[0], e[1], (r + wide * u) * e[2], 0, TAU); g.fill(); } }

// ---- the plain: plates of rock, with lava between them ----

const CELL = 250, PLATES = (() => {
  const all = [], cut = (p, nx, nz, d) => { const out = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], u = a[0] * nx + a[1] * nz - d, v = b[0] * nx + b[1] * nz - d; if (u <= 0) out.push(a); if (u < 0 && v > 0 || u > 0 && v < 0) { const w = u / (u - v); out.push([a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]); } } return out; };
  for (let j = -5; j <= 7; j++) for (let i = -9; i <= 9; i++) all.push({ id: `${i},${j}`, x: (i + .8 * (rnd('px' + i + ':' + j) - .5)) * CELL, z: (j + .8 * (rnd('pz' + i + ':' + j) - .5)) * CELL });
  for (const a of all) {
    let p = [[-CELL, -CELL], [CELL, -CELL], [CELL, CELL], [-CELL, CELL]].map(([x, z]) => [a.x + x, a.z + z]);
    for (const b of all) { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (!d || d > 3 * CELL) continue; const gap = 7 + 40 * rnd(a.id < b.id ? a.id + b.id : b.id + a.id) ** 4; p = cut(p, dx / d, dz / d, (a.x * dx + a.z * dz) / d + d / 2 - gap); if (p.length < 3) break; }
    // Lines of the graver over one side of it.
    a.p = p; a.cuts = []; if (p.length < 3) continue; const w = .5 + .5 * rnd('w' + a.id), nx = Math.sin(w), nz = Math.cos(w), s = p.map(q => q[0] * nx + q[1] * nz), lo = Math.min(...s), hi = Math.max(...s);
    for (let d = lo + 9; d < lo + (hi - lo) * (.3 + .4 * rnd('q' + a.id)); d += 15) { const hits = []; p.forEach((q, i) => { const r = p[(i + 1) % p.length], u = q[0] * nx + q[1] * nz - d, v = r[0] * nx + r[1] * nz - d; if (u * v < 0) { const m = u / (u - v); hits.push([q[0] + (r[0] - q[0]) * m, q[1] + (r[1] - q[1]) * m]); } }); if (hits.length === 2) { const m = .1 + .3 * rnd(a.id + d); a.cuts.push([[hits[0][0] + (hits[1][0] - hits[0][0]) * .06, hits[0][1] + (hits[1][1] - hits[0][1]) * .06], [hits[1][0] + (hits[0][0] - hits[1][0]) * m, hits[1][1] + (hits[0][1] - hits[1][1]) * m]]); } }
  }
  return all.filter(a => a.p.length > 2);
})();

// ---- the palace at the back of the stage: flat pieces, one behind the other. A unit is a unit of the map ----

const arch = (p, x, y, w, h) => { p.moveTo(x - w, y); p.lineTo(x - w, y - h + w); p.arc(x, y - h + w, w, Math.PI, 0); p.lineTo(x + w, y); p.closePath(); };
const spire = (p, x, y, w, h, roof) => { p.rect(x - w, y - h, 2 * w, h); p.rect(x - w * 1.25, y - h - 5, w * 2.5, 6); p.moveTo(x - w * 1.15, y - h - 4); p.quadraticCurveTo(x - w * .2, y - h - roof * .4, x, y - h - roof); p.quadraticCurveTo(x + w * .2, y - h - roof * .4, x + w * 1.15, y - h - 4); p.closePath(); };
const SET = [
  (() => { const w = new Path2D(), l = new Path2D(); for (let i = -16; i <= 16; i++) { const h = 120 + 150 * rnd('fh' + i), q = 22 + 20 * rnd('fw' + i), x = i * 105 + 50 * rnd('fx' + i); spire(w, x, 0, q, h, 60 + 60 * rnd('fr' + i)); for (let y = 30; y < h - 12; y += 26) for (const o of [-.45, .45]) if (rnd('fl' + i + y + o) > .35) arch(l, x + o * q, -y, 3.2, 11); } w.rect(-2400, -70, 4800, 90); return { w, l, c: [92, 32, 32], lit: [255, 128, 74], a: .7, move: .82 }; })(),
  (() => {
    const w = new Path2D(), l = new Path2D(), d = new Path2D(), h = (x0, x1, y) => { d.moveTo(x0, y); d.lineTo(x1, y); };
    for (const y of [-150, -144, -120]) h(-298, 298, y); for (let i = -10; i < 10; i++) for (const o of [11, 14.5, 18]) { const x = i * 29 + o; d.moveTo(x, -116); d.lineTo(x, -16); } for (const y of [-14, -8]) h(-298, 298, y); for (const y of [-203, -198]) h(-198, 198, y); for (let i = -6; i < 6; i++) { d.moveTo(i * 29 + 14.5, -194); d.lineTo(i * 29 + 14.5, -160); }
    for (const u of [-.86, -.6, -.3, 0, .3, .6, .86]) { d.moveTo(0, -350); d.bezierCurveTo(60 * u, -348, 150 * u, -320, 150 * u, -252); } h(-146, 146, -252); h(-148, 148, -246); h(-149, 149, -212); for (const s of [-1, 1]) { for (const y of [-100, -94, -14, -8]) h(s * 352, s * 928, y); for (let i = 0; i < 17; i++) { d.moveTo(s * (388.5 + i * 33), -88); d.lineTo(s * (388.5 + i * 33), -18); } for (const [x, v, q] of [[318, 235, 34], [640, 178, 30], [930, 210, 36]]) for (let j = 1; j < 8; j++) { d.moveTo(s * x + q - j * j * .62, -10); d.lineTo(s * x + q - j * j * .62, 8 - v); } }
    w.rect(-300, -150, 600, 170); w.rect(-330, -158, 660, 12); w.rect(-200, -205, 400, 60); w.rect(-215, -211, 430, 9); w.moveTo(-150, -205); w.bezierCurveTo(-150, -330, -60, -350, 0, -352); w.bezierCurveTo(60, -350, 150, -330, 150, -205); w.closePath(); w.rect(-22, -380, 44, 40); spire(w, 0, -375, 16, 12, 48);
    for (const s of [-1, 1]) { spire(w, s * 318, 0, 34, 235, 92); spire(w, s * 205, -150, 17, 92, 60); w.rect(s > 0 ? 330 : -930, -104, 600, 124); w.rect(s > 0 ? 330 : -930, -112, 600, 9); spire(w, s * 640, 0, 30, 178, 80); spire(w, s * 930, 0, 36, 210, 88); }
    for (let i = -9; i <= 9; i++) if (i) arch(l, i * 29, -22, 8.5, 88); arch(l, 0, 0, 15, 104); for (let i = -6; i <= 6; i++) arch(l, i * 29, -158, 6.4, 34); for (let i = -4; i <= 4; i++) arch(l, i * 27, -226, 4.4, 26 - Math.abs(i));
    for (const s of [-1, 1]) { for (let i = 0; i < 17; i++) if (rnd('wl' + s + i) > .12) arch(l, s * (372 + i * 33), -24, 8, 58); for (const [x, h] of [[318, 235], [640, 178], [930, 210]]) for (let y = 120; y < h - 14; y += 34) arch(l, s * x, -y, 6, 21); } return { w, l, d, c: [52, 20, 25], lit: [255, 146, 86], a: 1, move: 1 };
  })(),
];
// Straight in front of the viewer, however the map turns: `a` to the right, `b` away.
const stage = (h, a, y, b) => { const k = h.F / (h.far + b * h.cp - y * h.sp); return [h.cx + a * k, h.cY - (y * h.cp + b * h.sp) * k, k]; };

const SAID = ['AWAKE, ARISE, OR BE FOR EVER FALL’N', 'THEY ALSO SERVE WHO ONLY STAND AND WAIT', 'THOUSANDS AT HIS BIDDING SPEED', 'LONG IS THE WAY, AND HARD', 'THE MIND IS ITS OWN PLACE', 'ALL IS NOT LOST'];         // John Milton, 1667 and 1673
const WORDS = { circles: 'again!', stopped: 'no coal', silent: 'zzz', left: 'hm…', waits: 'ahem', crowd: 'oi!', full: 'burp' };
const lift = new Map(), here = new Map();
let told = '', sites = [], order = new Map();

const pandemonium = {
  ground(t) {
    const g = this.g, big = this.far / 1500, back = 1330 * big, W = innerWidth, H = innerHeight, d = this.look(); clock = t; sites = d.machines.length ? Object.values(this.sites(d.machines)[0]) : []; order = new Map(d.machines.map((m, i) => [m.id, i]));
    const far = stage(this, 0, FLOOR, back), y0 = far[1], yaw = Math.atan2(this.sy, this.cy);
    let f = g.createLinearGradient(0, y0, 0, H); f.addColorStop(0, '#f56a34'); f.addColorStop(.3, '#de4a1c'); f.addColorStop(1, '#b93313'); g.fillStyle = f; g.fillRect(0, y0 - 2, W, H - y0 + 2);
    for (let i = 0; i < 44; i++) { const x = ((rnd('lx' + i) * 3600 + t * (9 + 16 * rnd('lv' + i))) % 3600 - 1800) * big, e = this.pr(x, FLOOR, (rnd('lz' + i) * 2500 - 1150) * big), q = (30 + 60 * rnd('lr' + i)) * e[2] * big; if (e[1] < y0) continue; g.fillStyle = i % 3 ? 'rgba(255,140,74,.6)' : 'rgba(110,22,12,.55)'; g.beginPath(); g.ellipse(e[0], e[1], q, q * (i % 3 ? .2 : .32), 0, 0, TAU); g.fill(); }
    // Plates of rock, the farther away the redder, and the side of them that you see.
    const low = new Path2D(), rims = new Path2D(), tops = [0, 1, 2, 3].map(() => new Path2D()), cuts = new Path2D(), add = (p, q) => { q.forEach((e, i) => i ? p.lineTo(e[0], e[1]) : p.moveTo(e[0], e[1])); p.closePath(); };
    for (const a of PLATES) { const q = a.p.map(([x, z]) => this.pr(x * big, FLOOR + 13, z * big)); if (q.every(e => e[1] < y0) || q.every(e => e[1] > H + 30) || q.every(e => e[0] < -30) || q.every(e => e[0] > W + 30)) continue; add(tops[Math.max(0, Math.min(3, (a.row + 4) >> 1))], q); add(rims, q); const under = a.p.map(([x, z]) => this.pr(x * big, FLOOR, z * big)); q.forEach((e, i) => { const j = (i + 1) % q.length; if (q[j][0] > e[0] === a.turns) add(low, [e, q[j], under[j], under[i]]); }); if (a.row < 4) for (const [v, w] of a.cuts) { const m = this.pr(v[0] * big, FLOOR + 13, v[1] * big), n = this.pr(w[0] * big, FLOOR + 13, w[1] * big); cuts.moveTo(m[0], m[1]); cuts.lineTo(n[0], n[1]); } }
    g.fillStyle = '#7c2016'; g.fill(low); tops.forEach((p, i) => { g.fillStyle = rgba(mix([44, 33, 39], [84, 38, 39], i / 3), 1); g.fill(p); }); g.strokeStyle = 'rgba(148,80,66,.75)'; g.lineWidth = 1; g.stroke(rims); g.strokeStyle = rgba([190, 140, 126], .2); g.stroke(cuts);
    SET.forEach((s, i) => { const e = stage(this, -Math.sin(yaw) * 1300 * big * s.move, FLOOR, back + (i ? 0 : 160 * big)), k = e[2] * big * (i ? 1.02 : 1.1); g.save(); g.translate(e[0], e[1] + 2); g.scale(k, k * this.cp); g.fillStyle = rgba(s.c, 1); g.fill(s.w); if (s.d) { g.strokeStyle = 'rgba(200,104,80,.4)'; g.lineWidth = 1.6; g.stroke(s.d); } g.fillStyle = rgba(s.lit, s.a * (.86 + .1 * Math.sin(t * 2.3 + i) + .04 * Math.sin(t * 7))); g.fill(s.l); g.restore(); });
    f = g.createLinearGradient(0, y0 - 26, 0, y0 + 90); f.addColorStop(0, 'rgba(255,96,48,0)'); f.addColorStop(.3, 'rgba(255,104,54,.34)'); f.addColorStop(1, 'rgba(200,50,30,0)'); g.fillStyle = f; g.fillRect(0, y0 - 26, W, 116);
    // Towers on the plain, wherever they hide nobody.
    for (const [x, z, w, h, id] of TOWERS) { const px = x * big, pz = z * big; if (sites.some(s => Math.abs(s.x - px) < R + 70 && pz > s.z - R - 60 - 1.5 * h && pz < s.z + R + 70)) continue; tower(this, px, FLOOR + 13, pz, w, h, 1, t, id); }
    for (let i = 0; i < 80; i++) { const o = rnd('ea' + i), u = (rnd('eu' + i) + t * (.03 + .05 * o)) % 1, e = this.pr((rnd('ex' + i) - .5) * 2300 * big + 26 * Math.sin(t * .7 + i), FLOOR + 430 * u, (rnd('ez' + i) - .4) * 1700 * big), a = Math.min(1, u * 8) * (1 - u) * (.6 + .4 * Math.sin(t * 5 + i)); g.fillStyle = rgba(i % 4 ? [255, 122, 58] : [255, 176, 128], a); g.beginPath(); g.arc(e[0], e[1], (1 + 1.5 * o) * Math.min(1.3, e[2] * 1.4), 0, TAU); g.fill(); }
  },

  // A bridge that hangs on chains. Where nobody is connected it has come down.
  road(a, b, up, t) {
    const g = this.g, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d, s0 = R * .97, s1 = d - s0, n = 26, wide = 15, at = (s, o, y) => this.pr(a.x + ux * s - uz * o, y, a.z + uz * s + ux * o), wood = up ? [126, 78, 60] : [92, 88, 96];
    const deck = u => up ? -12 - 26 * Math.sin(Math.PI * u) + 2 * Math.sin(t * 1.3 + u * 9) : -12 - 100 * Math.sin(Math.PI * Math.min(.5, Math.min(u, 1 - u) * 1.1)) ** 1.6, parts = up ? [[0, 1]] : [[0, .4], [.6, 1]];
    for (const [from, to] of parts) {
      const row = (o, dy) => Array.from({ length: n + 1 }, (_, i) => { const u = from + (to - from) * i / n; return at(s0 + (s1 - s0) * u, o, deck(u) + dy); }), l = row(-wide, 0), r = row(wide, 0);
      fill(g, [...row(-wide, -7), ...row(wide, -7).reverse()], INK); fill(g, [...l, ...r.slice().reverse()], tone(wood, .72)); g.beginPath(); const m = Math.round((s1 - s0) * (to - from) / 9); for (let i = 0; i <= m; i++) { const u = from + (to - from) * i / m, p = at(s0 + (s1 - s0) * u, -wide, deck(u)), q = at(s0 + (s1 - s0) * u, wide, deck(u)); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.strokeStyle = rgba(tone(wood, 1.12), 1); g.lineWidth = 2.6 * l[13][2]; g.stroke();
      for (const o of [-wide, wide]) {
        const chain = Array.from({ length: n + 1 }, (_, i) => { const u = from + (to - from) * i / n; return at(s0 + (s1 - s0) * u, o, up ? deck(u) + 9 + 42 * (2 * u - 1) ** 2 : deck(u) + 9 + 30 * (1 - Math.min(1, Math.min(u, 1 - u) * 3))); });
        g.beginPath(); for (let i = 0; i <= n; i += 2) { const u = from + (to - from) * i / n, p = at(s0 + (s1 - s0) * u, o, deck(u)); g.moveTo(p[0], p[1]); g.lineTo(chain[i][0], chain[i][1]); } g.strokeStyle = rgba(INK, .9); g.lineWidth = 1.2; g.stroke(); this.line(chain, INK, 1, 5); g.setLineDash([5, 4]); this.line(chain, up ? [198, 172, 158] : [136, 134, 144], 1, 2.6); g.setLineDash([]);
      }
    }
    if (up) for (let i = 0; i < 3; i++) { const u = (t * .09 + i / 3 + hash('' + b.x)) % 1, e = at(s0 + (s1 - s0) * u, 0, deck(u) + 9), k = e[2]; this.orb(e[0], e[1], 22 * k, HOT, .6); g.fillStyle = rgba(INK, 1); g.beginPath(); g.ellipse(e[0], e[1] + 3 * k, 4.6 * k, 7 * k, 0, 0, TAU); g.fill(); g.fillStyle = rgba(HOT, 1); g.beginPath(); g.arc(e[0] + 4 * k, e[1] + 1 * k, 3 * k, 0, TAU); g.fill(); }
    else { smoke(this, (a.x + b.x) / 2, FLOOR + 16, (a.z + b.z) / 2, t, { n: 8, up: 120, wide: 26, a: .7, c: [120, 112, 118] }); }
  },

  platform(m, machine, list, t) {
    const g = this.g, up = machine.up, id = hash(machine.id), pale = up ? c => c : c => mix(c, COLD, .62), work = up ? list.filter(busy).length : 0, hot = up && list.some(s => s.state === 'asks'), q = this.pr(m.x, 0, m.z), base = this.pr(m.x, FLOOR, m.z), on = (r, a, y = 0) => this.pr(m.x + r * Math.cos(a), y, m.z + r * Math.sin(a));
    // The lake it stands in.
    const lake = Array.from({ length: 40 }, (_, i) => on(R * (1.28 + .05 * Math.sin(i * TAU / 40 * 3 + id * 9) + .035 * Math.sin(i * TAU / 40 * 7 + id * 5) + .012 * Math.sin(t + i * TAU / 10)), i * TAU / 40, FLOOR + 14)); fill(g, lake, up ? [150, 36, 20] : [58, 44, 50]); fill(g, lake.map(([x, y]) => [base[0] + (x - base[0]) * .965, base[1] + (y - base[1]) * .955]), up ? LAVA : [84, 62, 66]); if (up) for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + t * .05, e = on(R * 1.2, a, FLOOR + 14); g.fillStyle = 'rgba(255,164,96,.65)'; g.beginPath(); g.ellipse(e[0], e[1], 20 * e[2], 4 * e[2], .5 * Math.cos(a), 0, TAU); g.fill(); }
    // Columns of basalt, lit from below.
    const glow = k => { const f = g.createLinearGradient(0, base[1] + R * this.sp * base[2], 0, q[1] + R * this.sp * q[2] * .9); if (up) { f.addColorStop(0, rgba(tone([255, 96, 42], k), 1)); f.addColorStop(.3, rgba(tone([150, 48, 36], k), 1)); f.addColorStop(.75, rgba(tone([84, 50, 54], k), 1)); f.addColorStop(1, rgba(tone([88, 70, 78], k), 1)); } else { f.addColorStop(0, rgba(tone([84, 80, 90], k), 1)); f.addColorStop(1, rgba(tone([112, 112, 124], k), 1)); } return f; }, tint = [glow(1.12), glow(.66)];
    const wall = (r, n, high) => { const side = [new Path2D(), new Path2D()], lid = new Path2D(), add = (p, v) => { v.forEach((e, i) => i ? p.lineTo(e[0], e[1]) : p.moveTo(e[0], e[1])); p.closePath(); }; for (let i = 0; i < n; i++) { const a = (i + .5) * TAU / n, w = TAU / n / 2; if (faces(this, Math.cos(a), 0, Math.sin(a)) < -.12) continue; const y = high(i), out = r + 9; [[a - w, a - w * .1], [a - w * .1, a + w]].forEach(([u, v], j) => add(side[j], [on(j ? out : r, u, FLOOR + 14), on(j ? r : out, v, FLOOR + 14), on(j ? r : out, v, y), on(j ? out : r, u, y)])); add(lid, [on(r, a - w, y), on(out, a - w * .1, y), on(r, a + w, y), on(r - 18, a, y)]); } side.forEach((p, j) => { g.fillStyle = tint[j]; g.fill(p); }); g.strokeStyle = rgba(INK, .55); g.lineWidth = 1; g.stroke(side[1]); g.fillStyle = rgba(pale([92, 72, 80]), 1); g.fill(lid); g.stroke(lid); };
    wall(R * 1.0, 44, () => -2); wall(R * 1.07, 38, i => -34 - 52 * rnd(machine.id + 'c' + i));
    // The terrace, with a line of the poet in the stone.
    const floor = this.ring(m, R, 0), w = R * q[2], f = g.createRadialGradient(q[0], q[1], .1 * w, q[0], q[1], w); f.addColorStop(0, rgba(pale(work ? [124, 72, 66] : [92, 72, 78]), 1)); f.addColorStop(.55, rgba(pale(BASALT), 1)); f.addColorStop(1, rgba(pale([54, 43, 50]), 1)); path(g, floor); g.fillStyle = f; g.fill(); this.line(floor, pale([176, 134, 122]), .95, 1.8);
    for (const r of [.86, .64, .4]) this.line(this.ring(m, R * r, 0), INK, .55, 1.4 * q[2] + .4); g.beginPath(); for (let i = 0; i < 24; i++) { const a = i * TAU / 24, p = on(R * .4, a), o = on(R * .86, a + .02); g.moveTo(p[0], p[1]); g.lineTo(o[0], o[1]); if (i % 2) for (let j = 1; j < 6; j++) { const u = on(R * .64, a + j * .021), v = on(R * (.84 - .03 * j), a + j * .021); g.moveTo(u[0], u[1]); g.lineTo(v[0], v[1]); } } g.strokeStyle = rgba(INK, .4); g.lineWidth = 1; g.stroke();
    const words = SAID[(order.get(machine.id) || 0) % SAID.length], full = words + '  ❦  ', turns = Math.max(1, Math.round(78 / full.length)), text = full.repeat(turns), step = TAU / text.length; g.font = '700 17px Vollkorn, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = rgba(pale([226, 186, 164]), .9);
    if (q[2] > .5) for (let i = 0; i < text.length; i++) { if (text[i] === ' ') continue; const a = -Math.PI / 2 + (i + .5) * step, x = m.x + R * .93 * Math.cos(a), z = m.z + R * .93 * Math.sin(a), e = this.pr(x, 0, z), r = this.pr(x - Math.sin(a), 0, z + Math.cos(a)), v = this.pr(x + Math.cos(a), 0, z + Math.sin(a)); g.save(); g.transform(r[0] - e[0], r[1] - e[1], v[0] - e[0], v[1] - e[1], e[0], e[1]); g.fillText(text[i], 0, 0); g.restore(); } g.textBaseline = 'alphabetic';
    if (hot) { const u = .5 + .5 * Math.sin(t * 3); this.line(this.ring(m, R * 1.01, 1), INK, .6, 7.5); this.line(this.ring(m, R * 1.01, 1), C.ask, .78 + .22 * u, 4.6); }
    // Bowls of fire at the edge burn as high as there is work, and then the hall with its towers.
    const bowls = Array.from({ length: 8 }, (_, i) => (i + .5) * TAU / 8).sort((a, b) => faces(this, Math.cos(a), 0, Math.sin(a)) - faces(this, Math.cos(b), 0, Math.sin(b))), bowl = a => { const e = on(R * .985, a, 14), foot = on(R * .985, a), k = e[2]; this.line([foot, e], INK, 1, 5 * k); if (up) { if (k > .5) this.orb(e[0], e[1] - 6 * k, (20 + 5 * Math.min(5, work)) * k, LAVA, .5); flame(g, e[0], e[1] - 1.5 * k, (work ? 1.5 + .34 * Math.min(5, work) : .8) * k, t, a + id); } g.fillStyle = rgba(up ? [58, 48, 56] : [96, 98, 110], 1); g.beginPath(); g.moveTo(e[0] - 8 * k, e[1] - 3 * k); g.lineTo(e[0] + 8 * k, e[1] - 3 * k); g.quadraticCurveTo(e[0], e[1] + 9 * k, e[0] - 8 * k, e[1] - 3 * k); g.fill(); g.strokeStyle = rgba(INK, 1); g.lineWidth = 1; g.stroke(); };
    bowls.forEach(bowl); const side = [0, 1, 2, 3].map(i => Math.PI / 4 + i * Math.PI / 2 + .12), lit = up ? work ? 1 : .55 : 0, tw = a => tower(this, m.x + 50 * Math.cos(a), 0, m.z + 50 * Math.sin(a), 9, 56, lit, t, 3, up);
    side.slice(0, 2).forEach(tw); hall(this, m, lit, work, up, t, id); side.slice(2).forEach(tw); if (hot) { const e = this.pr(m.x, 118, m.z), k = e[2]; for (const o of [0, Math.PI]) { const a = t * 1.5 + o, s = Math.cos(a), l = 190 * k * s, v = (8 + 24 * Math.abs(s)) * k, b = g.createLinearGradient(e[0], 0, e[0] + (l || 1), 0); b.addColorStop(0, rgba(C.ask, .8)); b.addColorStop(1, rgba(C.ask, 0)); fill(g, [[e[0], e[1] - 2 * k], [e[0] + l, e[1] - v], [e[0] + l, e[1] + v], [e[0], e[1] + 2 * k]], C.ask, 0); g.fillStyle = b; g.fill(); } this.orb(e[0], e[1], 26 * k, C.ask, 1); g.fillStyle = rgba(C.ask, 1); g.beginPath(); g.arc(e[0], e[1], 5.5 * k, 0, TAU); g.fill(); g.strokeStyle = rgba(INK, 1); g.lineWidth = 1; g.stroke(); }
  },

  // Who waits for you is up in the air, everybody else stands on the terrace.
  place(s, m, i, n, t) {
    const inner = n > 9 && i % 3 === 2, goal = (i + .5) / n * TAU + m.x * .002 + .4; let a = this.turn.get(s.key); a = a === undefined ? goal : a + (goal - a) * .06; this.turn.set(s.key, a);
    const want = s.state === 'asks' ? 104 : 34, old = lift.get(s.key), dt = old ? t - old[1] : 0, y = old && dt > 0 && dt < 1 ? old[0] + (want - old[0]) * Math.min(1, dt * 2) : want, r = R * (inner ? .42 : .74); if (lift.size > 400) lift.clear(); lift.set(s.key, [y, t]); if (here.size > 400) here.clear(); here.set(s.key, [t, Math.cos(a) > 0 ? 1 : -1]);
    return [m.x + r * Math.cos(a), y + (y > 60 ? 6 * Math.sin(t * 2.1 + i) : 0), m.z + r * Math.sin(a)];
  },

  agent(s, p, e, t) {
    const g = this.g, stood = here.get(s.key), walks = !stood || stood[0] !== t, asks = s.state === 'asks', failed = s.state === 'failed', on = busy(s), id = hash(s.key), c = mix(C[s.tool], failed ? [104, 96, 100] : ASH, failed ? .86 : s.quiet && !asks && !on ? .4 : 0), foot = this.pr(p[0], walks ? 1 : p[1] - 33, p[2]), k = e[2] * 1.06, side = walks ? 1 : stood[1];
    const kind = told, mood = walks ? 'walk' : asks ? 'fly' : failed ? 'out' : kind === 'silent' ? 'sleep' : kind === 'circles' ? 'dizzy' : on ? 'work' : s.quiet ? 'sleep' : 'rest'; told = '';
    fill(g, this.ring({ x: p[0] + 4, z: p[2] + 2 }, asks ? 17 : 27, 1, 0, TAU, 20), INK, asks ? .4 : .5); if (!walks) this.line(this.ring({ x: p[0], z: p[2] }, 33, 1, 0, TAU, 30), c, on || asks ? 1 : .6, 2.2 * k);
    if (on && !walks && kind !== 'silent') { const q = this.pr(p[0] + side * 34, 18, p[2]); this.orb(q[0], q[1], 42 * k, LAVA, .5 + .14 * Math.sin(t * 6 + id * 9)); }
    if (asks) { const at = { x: p[0], z: p[2] }; this.orb(e[0], e[1] - 8 * k, 96 * k, C.ask, .42 + .14 * Math.sin(t * 4)); for (let i = 0; i < 2; i++) { const u = (t * .42 + i / 2) % 1, ring = this.ring(at, 34 + 56 * u, p[1] - 20, 0, TAU, 40); this.line(ring, INK, .5 * (1 - u), 4.6); this.line(ring, C.ask, 1 - u, 2.7); } }
    imp(g, foot[0], foot[1], k, s.tool, c, mood, t, id, side); if (failed) smoke(this, p[0], 26, p[2], t, { n: 9, up: 96, wide: 20, a: .85, c: [58, 46, 50], id });
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) {                                                         // helpers are the little ones, and they never sit still
      const w = t * .8 + i * TAU / n, q = this.pr(p[0] + 56 * Math.cos(w), 62 + 12 * Math.sin(w * 1.7 + i), p[2] + 56 * Math.sin(w)), l = q[2], f = Math.sin(t * 16 + i * 2); g.save(); g.translate(q[0], q[1]); g.scale(l, l); for (const o of [-1, 1]) shape(g, tone(c, .6), 1.2, poly([o * 4, 0], [o * 15, -8 - 6 * f], [o * 12, 1 - 3 * f], [o * 5, 5])); for (const o of [-1, 1]) shape(g, BONE, 1, poly([o * 2, -6], [o * 6, -12], [o * 6, -4])); shape(g, c, 1.6, oval(0, 0, 7.4, 7)); for (const o of [-1, 1]) { shape(g, [255, 250, 242], 0, oval(o * 2.8, -1, 2.2, 2.6)); shape(g, INK, 0, oval(o * 2.8 + .5, -.6, 1.1, 1.3)); } g.restore();
    }
  },

  stuck(p, e, kind, t) {
    told = kind; const bad = kind === 'circles' || kind === 'stopped', c = bad ? C.bad : BONE; if (kind === 'circles') this.around({ x: p[0], z: p[2] }, C.bad, t); if (bad) this.orb(e[0], e[1], 60 * e[2], C.bad, .5 + .2 * Math.sin(t * 4)); says(this.g, e[0], e[1] - 62 * e[2] - 8, e[2], WORDS[kind] || 'hm…', c, INK);
  },
  tall: (s, kind, k) => kind ? 62 * k + 21 : s.state === 'asks' ? 64 * k : 46 * k + 4,

  // A pathfinder walks over pillars that come up out of the lava.
  trail(w, t) {
    const g = this.g, n = 20, all = []; for (let i = 1; i <= n * w.far; i++) { const [x, z] = w.at(i / n); if (sites.every(s => Math.hypot(s.x - x, s.z - z) > R + 4)) all.push([x, z, i]); } all.sort((a, b) => (b[0] * this.sy + b[1] * this.cy) - (a[0] * this.sy + a[1] * this.cy));
    for (const [x, z, i] of all) { const y = -4 + 3 * Math.sin(i * 2.1 + t), a = this.pr(x, FLOOR + 14, z), b = this.pr(x, y, z), k = b[2], r = 9.5 * k; for (const s of sites) { if ((x - s.x) * this.sy + (z - s.z) * this.cy < 0) continue; const c = this.pr(s.x, 0, s.z), w = R * 1.05 * c[2], u = (b[0] - c[0]) / w; if (Math.abs(u) < 1) a[1] = Math.max(b[1], Math.min(a[1], c[1] - w * this.sp * .93 * Math.sqrt(1 - u * u))); } const  f = g.createLinearGradient(0, a[1], 0, b[1]); f.addColorStop(0, '#ff6a30'); f.addColorStop(.35, '#7d2c25'); f.addColorStop(1, '#4e3e46'); g.fillStyle = f; g.fillRect(b[0] - r, b[1], 2 * r, a[1] - b[1]); g.fillStyle = rgba(INK, .35); g.fillRect(b[0] + .2 * r, b[1], .8 * r, a[1] - b[1]); const lit = w.flags || Math.abs((t * .5 % 1) * n * w.far - i) < 1; fill(g, Array.from({ length: 6 }, (_, j) => [b[0] + r * Math.cos(j * TAU / 6), b[1] + r * this.sp * Math.sin(j * TAU / 6)]), lit ? BONE : [150, 122, 118]); }
    for (let i = 1; i <= w.flags; i++) { const [x, z] = w.at(.3 + .7 * i / w.flags); SKINS.pandemonium.flag.call(this, x, z, i === w.flags ? 76 : 50, t + i, i === w.flags); }
  },
  flag(x, z, high, t, last) {
    const g = this.g, a = this.pr(x, 0, z), b = this.pr(x, high + 10, z), k = b[2], l = (last ? 36 : 27) * k, d = (last ? 19 : 14) * k, wave = u => 2.4 * k * Math.sin(t * 3 - u * 4) * u; this.line([a, b], INK, 1, 4.4 * k); this.line([a, b], BONE, 1, 2.2 * k);
    const cloth = [[b[0], b[1] + 2 * k], [b[0] + l * .5, b[1] + 2 * k + wave(.5)], [b[0] + l, b[1] + 3 * k + wave(1)], [b[0] + l * .72, b[1] + 2 * k + d / 2 + wave(.8)], [b[0] + l, b[1] + d + wave(1)], [b[0] + l * .5, b[1] + d + 1 * k + wave(.5)], [b[0], b[1] + d]]; fill(g, cloth, last ? C.ask : [150, 34, 52]); path(g, cloth); g.strokeStyle = rgba(INK, 1); g.lineWidth = 1.3; g.stroke(); g.fillStyle = rgba(last ? INK : BONE, 1); g.beginPath(); g.arc(b[0], b[1], 2.8 * k, 0, TAU); g.fill();
  },

  // Bats carry the messages.
  route: (p, q, y) => { const d = Math.hypot(p[0] - q[0], p[2] - q[2]), high = y + 90 + .3 * d; return u => { const v = 1 - u; return [v * p[0] + u * q[0], v * v * (p[1] + 20) + 2 * u * v * high + u * u * (q[1] + 20), v * p[2] + u * q[2]]; }; },
  pipe(pts, fresh) { const g = this.g, a = fresh === 1 ? 1 : .6; g.setLineDash([2, 7]); this.line(pts, INK, .7 * a, 4.4); this.line(pts, BONE, .95 * a, 2.2); g.setLineDash([]); },
  carry(e, was, c) {
    const g = this.g, side = e[0] < was[0] ? -1 : 1, f = Math.sin(clock * 15 + e[0] * .02); g.save(); g.translate(e[0], e[1]); g.scale(side * .92, .92); g.lineJoin = 'round';
    for (const s of [-1, 1]) shape(g, tone(c, .62), 1.5, g => { g.moveTo(s * 3, -2); g.quadraticCurveTo(s * 9, -13 - 5 * f, s * 20, -8 - 8 * f); g.quadraticCurveTo(s * 16, -3 - 4 * f, s * 15, 2 - 5 * f); g.quadraticCurveTo(s * 10, 0, s * 9, 5 - f); g.quadraticCurveTo(s * 6, 2, s * 3, 5); g.closePath(); });
    shape(g, [255, 246, 230], 1.4, g => g.rect(-7, 7, 14, 9.5)); g.strokeStyle = rgba(INK, .9); g.lineWidth = 1; g.beginPath(); g.moveTo(-7, 7); g.lineTo(0, 12.4); g.lineTo(7, 7); g.stroke(); shape(g, c, 0, oval(0, 12.4, 2.3, 2.3)); for (const s of [-1, 1]) shape(g, c, 1.2, poly([s * 1, -5], [s * 5, -11], [s * 5.4, -3])); shape(g, c, 1.5, oval(0, 0, 6, 6.4)); for (const s of [-1, 1]) shape(g, [255, 250, 242], 0, oval(s * 2.2 + .6, -1, 1.7, 2)); g.restore();
  },

  // A tablet of black stone, with the frame of an old title page.
  sign(x, y, w, up) {
    const g = this.g, h0 = 47, l = x - w - 14, r = 2 * w + 28, c = up ? [38, 25, 29] : [58, 58, 66], edge = up ? [214, 150, 118] : [140, 142, 154], cut = (o, q) => { const a = l - o, b = y - o, W = r + 2 * o, H = h0 + 2 * o; g.beginPath(); g.moveTo(a + q, b); g.lineTo(a + W - q, b); g.arc(a + W, b, q, Math.PI, Math.PI / 2, true); g.lineTo(a + W, b + H - q); g.arc(a + W, b + H, q, -Math.PI / 2, Math.PI, true); g.lineTo(a + q, b + H); g.arc(a, b + H, q, 0, -Math.PI / 2, true); g.lineTo(a, b + q); g.arc(a, b, q, Math.PI / 2, 0, true); g.closePath(); };
    g.save(); g.shadowColor = 'rgba(10,2,4,.8)'; g.shadowBlur = 12; g.shadowOffsetY = 4; cut(1, 8); const f = g.createLinearGradient(0, y, 0, y + h0); f.addColorStop(0, rgba(tone(c, 1.12), 1)); f.addColorStop(1, rgba(tone(c, .72), 1)); g.fillStyle = f; g.fill(); g.restore(); g.strokeStyle = rgba(edge, 1); g.lineWidth = 1.5; g.stroke(); cut(-3.5, 8); g.strokeStyle = rgba(edge, .6); g.lineWidth = .9; g.stroke(); return 4;
  },

  // The login: the gate of the city, and the two of them at work before it.
  iris(t, W, H) {
    const g = this.g, x = W / 2, tall = W < H, s = Math.max(H / 760, W / 1500), y = H * .8; clock = t; let f = g.createRadialGradient(x, H * .62, 20, x, H * .62, Math.max(W, H) * .62); f.addColorStop(0, 'rgba(255,120,62,.8)'); f.addColorStop(.4, 'rgba(196,52,34,.55)'); f.addColorStop(1, 'rgba(90,20,26,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H);
    SET.forEach((q, i) => { g.save(); g.translate(x, y - (i ? 0 : 20 * s)); g.scale(s * (i ? 1.27 : 1.2), s * (i ? 1.27 : 1.3)); g.fillStyle = rgba(q.c, 1); g.fill(q.w); if (q.d) { g.strokeStyle = 'rgba(214,120,92,.42)'; g.lineWidth = .9; g.stroke(q.d); } g.fillStyle = rgba(q.lit, .84 + .12 * Math.sin(t * 2.1 + i)); g.fill(q.l); g.restore(); });
    f = g.createLinearGradient(0, y, 0, H); f.addColorStop(0, '#ff8248'); f.addColorStop(.3, '#f0561f'); f.addColorStop(1, '#a82a14'); g.fillStyle = f; g.fillRect(0, y - 1, W, H - y + 1); for (let i = 0; i < 46; i++) { const u = rnd('gy' + i), q = (30 + 90 * u) * s, px = (rnd('gx' + i) * (W + 300) + t * (8 + 30 * u)) % (W + 300) - 150; g.fillStyle = i % 3 ? 'rgba(255,172,108,.5)' : 'rgba(96,20,14,.6)'; g.beginPath(); g.ellipse(px, y + (H - y) * u, q, (2 + 7 * u) * s, 0, 0, TAU); g.fill(); }
    // Two rocks in front, and an imp on each.
    for (const o of [-1, 1]) {
      const px = tall ? x + o * W * .29 : x + o * Math.min(W * .345, 560 * s), top = H * (tall ? .9 : .84), k = (tall ? 1.25 : 3.1) * s, r = (tall ? 80 : 205) * s; if (tall && H < 700) continue; const pts = Array.from({ length: 9 }, (_, i) => [px + r * (i / 4 - 1), top + (i % 8 ? 0 : 10 * s) + 5 * s * Math.sin(i * 2.7 + o)]), rock = [...pts, [px + r * 1.12, H + 20], [px - r * 1.12, H + 20]]; f = g.createLinearGradient(0, top, 0, H); f.addColorStop(0, '#4c3a42'); f.addColorStop(.5, '#38262c'); f.addColorStop(1, '#7c2a1e'); path(g, rock); g.fillStyle = f; g.fill(); g.strokeStyle = rgba([196, 124, 100], .9); g.lineWidth = 1.6; g.stroke();
      g.beginPath(); for (let i = 1; i < 26; i++) { const v = px + r * (i / 13 - 1); g.moveTo(v, top + 14 * s + 6 * s * (i % 3)); g.lineTo(v + 5 * s, H); } g.strokeStyle = rgba(INK, .4); g.lineWidth = 1.2; g.stroke(); this.orb(px - o * 34 * k, top - 20 * k, 90 * k, HOT, .55 + .1 * Math.sin(t * 7)); imp(g, px + o * 12 * k, top + 6 * s, k, o < 0 ? 'claude' : 'codex', o < 0 ? C.claude : C.codex, 'work', t, .3, -o);
    }
    for (let i = 0; i < 90; i++) { const o = rnd('ia' + i), u = (rnd('iu' + i) + t * (.04 + .06 * o)) % 1; g.fillStyle = rgba(i % 4 ? [255, 122, 58] : [255, 180, 132], Math.min(1, u * 8) * (1 - u)); g.beginPath(); g.arc(W * rnd('ix' + i) + 30 * Math.sin(t * .6 + i), H * (1.02 - u), (1 + 2 * o) * s, 0, TAU); g.fill(); }
  },
};

// ---- buildings ----

const TOWERS = Array.from({ length: 15 }, (_, i) => [(rnd('tx' + i) - .5) * 2500, -420 + 1500 * rnd('tz' + i), 13 + 8 * rnd('tw' + i), 60 + 70 * rnd('th' + i), i]).sort((a, b) => b[1] - a[1]);
for (const a of PLATES) { a.row = +a.id.split(',')[1]; a.turns = a.p.reduce((n, p, i) => { const q = a.p[(i + 1) % a.p.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0) > 0; }
// A round body: light on the left, dark on the right, and red where the lava shines on it.
const round = (g, x0, x1, c) => { const f = g.createLinearGradient(x0, 0, x1, 0); for (const [o, k] of [[0, .8], [.22, 1.28], [.55, .82], [.85, .46], [1, .62]]) f.addColorStop(o, rgba(tone(c, k), 1)); return f; };
function drum(h, x, z, r0, y0, r1, y1, c, lid) { const g = h.g, a = h.pr(x, y0, z), b = h.pr(x, y1, z), p = r0 * a[2], q = r1 * b[2], w = Math.max(p, q); g.beginPath(); g.ellipse(a[0], a[1], p, p * h.sp, 0, 0, Math.PI); g.lineTo(b[0] - q, b[1]); g.lineTo(b[0] + q, b[1]); g.closePath(); g.fillStyle = round(g, a[0] - w, a[0] + w, c); g.fill(); if (lid) { g.beginPath(); g.ellipse(b[0], b[1], q, q * h.sp, 0, 0, TAU); g.fillStyle = rgba(lid, 1); g.fill(); } }
function roof(h, x, z, r, y0, y1, c) { const g = h.g, a = h.pr(x, y0, z), b = h.pr(x, y1, z), p = r * a[2]; g.beginPath(); g.moveTo(b[0], b[1]); g.quadraticCurveTo(a[0] - .25 * p, a[1] - (a[1] - b[1]) * .42, a[0] - p, a[1]); g.ellipse(a[0], a[1], p, p * h.sp, 0, Math.PI, 0, true); g.quadraticCurveTo(a[0] + .25 * p, a[1] - (a[1] - b[1]) * .42, b[0], b[1]); g.fillStyle = round(g, a[0] - p, a[0] + p, c); g.fill(); }
const window_ = (h, x, z, r, a, y, w, high, c, al = 1) => { const n = [Math.cos(a), Math.sin(a)]; if (faces(h, n[0], 0, n[1]) < .1) return; const at = (u, v) => h.pr(x + r * n[0] - u * n[1], v, z + r * n[1] + u * n[0]); fill(h.g, [at(-w, y), at(-w, y + high * .66), at(-w * .6, y + high * .92), at(0, y + high), at(w * .6, y + high * .92), at(w, y + high * .66), at(w, y)], c, al); };
function tower(h, x, y, z, w, high, lit, t, id, up = true) { const c = up ? [78, 60, 68] : [112, 114, 126]; drum(h, x, z, w * 1.12, y, w, y + 10, c); drum(h, x, z, w, y + 8, w * .92, y + high, c); drum(h, x, z, w * 1.22, y + high - 5, w * 1.22, y + high + 2, tone(c, 1.2), tone(c, .7)); roof(h, x, z, w * 1.3, y + high + 1, y + high + w * 3.1, up ? [138, 40, 40] : [96, 98, 110]); const dark = [28, 20, 26]; for (let v = 14, i = 0; v < high - 14; v += 17, i++) for (const o of [-.62, .2, 1.02]) window_(h, x, z, w * .97, -Math.PI / 2 + o + .3 * (i % 2), y + v, w * .2, 9, lit && rnd(id + 'l' + i + o) < .25 + .7 * lit ? HOT : dark); }
// The hall in the middle: a ring of pillars, a dome, and a furnace. It is as hot as there is work.
function hall(h, m, lit, work, up, t, id) {
  const g = h.g, stone = up ? [122, 92, 98] : [126, 128, 140], dark = up ? [40, 24, 28] : [66, 68, 78], fire = up ? work ? mix(LAVA, [255, 176, 120], Math.min(1, .2 * work + .12 * Math.sin(t * 8))) : [132, 40, 28] : [48, 48, 56]; fill(g, h.ring({ x: m.x + 12, z: m.z + 6 }, 62, 1, 0, TAU, 28), INK, .45); if (work) { const e = h.pr(m.x, 20, m.z - 40); h.orb(e[0], e[1], (74 + 12 * Math.min(5, work)) * e[2], LAVA, .55); }
  drum(h, m.x, m.z, 46, 0, 44, 5, tone(stone, .8), tone(stone, .9)); drum(h, m.x, m.z, 35, 5, 35, 33, up ? mix(dark, fire, .35 * lit) : dark, null); for (let i = 0; i < 16; i++) window_(h, m.x, m.z, 35.6, i * TAU / 16 + .1, 7, 4.3, 23, i % 2 || lit > .9 ? fire : mix(dark, fire, .5 * lit));
  for (let i = 0; i < 16; i++) { const a = (i + .5) * TAU / 16 + .1; if (faces(h, Math.cos(a), 0, Math.sin(a)) < -.05) continue; const p = h.pr(m.x + 40 * Math.cos(a), 5, m.z + 40 * Math.sin(a)), q = h.pr(m.x + 40 * Math.cos(a), 34, m.z + 40 * Math.sin(a)); h.line([p, q], INK, 1, 7 * q[2]); h.line([p, q], tone(stone, 1.2 - .35 * Math.cos(a)), 1, 4.6 * q[2]); }
  drum(h, m.x, m.z, 45, 33, 45, 39, tone(stone, 1.25), tone(stone, .8)); drum(h, m.x, m.z, 31, 39, 30, 52, stone, null); for (let i = 0; i < 12; i++) window_(h, m.x, m.z, 31, i * TAU / 12, 41, 3, 9, lit ? HOT : dark, lit ? .4 + .6 * lit : 1); drum(h, m.x, m.z, 33, 51, 33, 54, tone(stone, 1.25), null);
  const b = h.pr(m.x, 54, m.z), r = 31 * b[2]; g.beginPath(); g.ellipse(b[0], b[1], r, r * h.sp, 0, 0, Math.PI); g.bezierCurveTo(b[0] - r, b[1] - 1.05 * r, b[0] - .5 * r, b[1] - 1.32 * r, b[0], b[1] - 1.36 * r); g.bezierCurveTo(b[0] + .5 * r, b[1] - 1.32 * r, b[0] + r, b[1] - 1.05 * r, b[0] + r, b[1]); g.fillStyle = round(g, b[0] - r, b[0] + r, up ? [176, 52, 46] : [104, 106, 118]); g.fill(); g.strokeStyle = rgba(INK, .55); g.lineWidth = 1; g.stroke(); g.beginPath(); for (const u of [-.66, -.25, .25, .66]) { g.moveTo(b[0], b[1] - 1.34 * r); g.quadraticCurveTo(b[0] + 1.3 * u * r, b[1] - r, b[0] + u * r, b[1] + r * h.sp * Math.sqrt(1 - u * u)); } g.stroke();
  drum(h, m.x, m.z, 6.5, 92, 6.5, 104, stone, tone(stone, .8)); roof(h, m.x, m.z, 8.5, 104, 124, up ? [138, 40, 40] : [96, 98, 110]); if (work) smoke(h, m.x, 122, m.z, t, { n: 7, up: 80 + 16 * Math.min(4, work), wide: 20, a: .5, c: [92, 62, 64], id });
}

// The roof of the cave: hanging rocks, cut like an old engraving, in the light from below.
function cave(c) {
  [c.width, c.height] = [1600, 1000]; const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#1b0d11'); f.addColorStop(.3, '#3d1519'); f.addColorStop(.62, '#6e2220'); f.addColorStop(1, '#33131a'); g.fillStyle = f; g.fillRect(0, 0, W, H); g.lineCap = 'round';
  const e = g.createRadialGradient(W / 2, H * .26, 20, W / 2, H * .26, W * .56); e.addColorStop(0, 'rgba(255,112,58,.6)'); e.addColorStop(.35, 'rgba(190,50,34,.4)'); e.addColorStop(1, 'rgba(90,20,24,0)'); g.fillStyle = e; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 64; i++) { const y = 20 + i * 11, a = .13 * (1 - i / 70); g.strokeStyle = `rgba(255,190,156,${a})`; g.lineWidth = .8; g.beginPath(); for (let x = -10; x <= W + 10; x += 20) { const v = y + 60 * ((x - W / 2) / W * 2) ** 2 * (1 + i / 30) + 4 * Math.sin(x * .013 + i * .4) + 2.6 * Math.sin(x * .041 + i); x < 0 ? g.moveTo(x, v) : g.lineTo(x, v); } g.stroke(); }
  for (const [n, color, deep, id] of [[26, '#2c1217', 210, 'a'], [20, '#1a0b0f', 150, 'b']]) for (let i = 0; i < n; i++) { const x = (i + rnd(id + i)) * W / n, w = 26 + 50 * rnd(id + 'w' + i), h = deep * (.35 + .75 * rnd(id + 'h' + i)) + 60 * Math.abs(x / W * 2 - 1); g.fillStyle = color; g.beginPath(); g.moveTo(x - w, -5); g.quadraticCurveTo(x - w * .3, h * .5, x, h); g.quadraticCurveTo(x + w * .25, h * .5, x + w, -5); g.fill(); g.strokeStyle = 'rgba(255,150,110,.2)'; g.lineWidth = .8; g.beginPath(); for (let j = 0; j < 7; j++) { const u = j / 7; g.moveTo(x + w * (u * .9 + .02), 4); g.quadraticCurveTo(x + w * .3 * u, h * .4, x + 1, h * (.9 - .3 * u)); } g.stroke(); }
}
SKINS.pandemonium = Object.assign(pandemonium, { sky: cave });

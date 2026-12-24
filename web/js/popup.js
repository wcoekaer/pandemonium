// Pop-up book: an open book on a pink table. Every machine is a scene that folds up from the page, Claude is a lion of paper and
// Codex an elephant. Who works stands up, who is done lies flat, and what was left halfway is folded up halfway.
// `this` is the Holo, as in skins.js. All sheets are flat shapes that are made once and then only turned into their place.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, fill } from './shade.js';

export const look = {
  pale: true,
  bad: [206, 24, 62], blend: 'source-over', wave: { holo: [16, 122, 128], claude: [214, 66, 24], codex: [54, 72, 208], blend: 'source-over' },
  quiet: '#4b4f78', small: '#3f4370', wrong: '#ad1036', needs: '#6b3f00', shadow: '#ffffff', names: '#ffffff', says: '#d9f2ef', ui: 'Andika',
  term: { background: '#fffdfe', foreground: '#1d2150', cursor: '#0d6b72', selectionBackground: '#0d6b7233', black: '#1d2150', red: '#ad1036', green: '#1d6e44', yellow: '#7c4b00', blue: '#3346c4', magenta: '#90308c', cyan: '#0d6b72', white: '#50547c',
    brightBlack: '#62668a', brightRed: '#c81e46', brightGreen: '#227c4e', brightYellow: '#8a5600', brightBlue: '#4357d6', brightMagenta: '#a23d9d', brightCyan: '#127a82', brightWhite: '#1d2150' },
};

const NAVY = [29, 33, 80], TEAL = [16, 122, 128], PINK = [246, 138, 166], LILAC = [178, 162, 236], MINT = [150, 214, 194], SKY = [140, 200, 234], WHITE = [255, 255, 255], GREY = [206, 205, 220], UP = Math.PI / 2;

// ---- paper ----

const shape = pts => { const p = new Path2D(); pts.forEach((v, i) => i ? p.lineTo(v[0], v[1]) : p.moveTo(v[0], v[1])); p.closePath(); return p; };
// The part of a sheet that is on one side of its fold.
const half = (pts, side) => { const out = []; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], ia = a[0] * side >= 0, ib = b[0] * side >= 0; if (ia) out.push(a); if (ia !== ib) { const u = a[0] / (a[0] - b[0]); out.push([0, a[1] + (b[1] - a[1]) * u]); } }); return out; };
const star = (n, r, in_, x = 0, y = 0, turn = 0) => Array.from({ length: 2 * n }, (_, i) => { const a = turn + i * Math.PI / n, q = i % 2 ? in_ : r; return [x + q * Math.sin(a), y + q * Math.cos(a)]; });
const disc = (x, y, rx, ry = rx, n = 28) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos(i * TAU / n), y + ry * Math.sin(i * TAU / n)]);
const box = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const both = left => [...left, ...left.slice().reverse().map(([x, y]) => [-x, y])];

// Where a sheet is that stands on the page: a is 0 when it lies flat and UP when it stands, turn is how far it is turned.
const SPAN = 40;
function plane(h, x, y, z, a, turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn), o = h.pr(x, y, z), u = h.pr(x + SPAN * c, y, z + SPAN * s), l = SPAN * Math.cos(a), v = h.pr(x - s * l, y + SPAN * Math.sin(a), z + c * l);
  return [(u[0] - o[0]) / SPAN, (u[1] - o[1]) / SPAN, (v[0] - o[0]) / SPAN, (v[1] - o[1]) / SPAN, o[0], o[1]];
}
// The same sheet as a shadow on the page; the light comes from the back, on the left.
function shade(h, x, y, z, a, turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn), o = h.pr(x, y, z), u = h.pr(x + SPAN * c, y, z + SPAN * s), l = SPAN * Math.cos(a), q = SPAN * Math.sin(a), v = h.pr(x - s * l + .5 * q, y, z + c * l - .3 * q);
  return [(u[0] - o[0]) / SPAN, (u[1] - o[1]) / SPAN, (v[0] - o[0]) / SPAN, (v[1] - o[1]) / SPAN, o[0], o[1]];
}
const on = (g, m, f) => { g.save(); g.transform(...m); f(g); g.restore(); };
const DARK = 'rgba(29,33,80,.16)', away = c => mix(c, [74, 62, 168], .2);                 // the half that is turned away from the light

// A layer of a scene: one sheet with a fold in its middle, and what is printed on it.
const layer = (z, c, pts, ...bits) => ({ z, c, sides: [-1, 1].map(s => shape(half(pts, s))), bits: bits.map(([col, ...all]) => [col, [-1, 1].map(s => { const p = new Path2D(); for (const q of all) { const v = half(q, s); if (v.length > 2) p.addPath(shape(v)); } return p; })]) });
function stand(h, x, y, z, l, a, k, paint = c => c, v = .2) {
  const g = h.g;
  if (a > .25) for (const i of [0, 1]) on(g, shade(h, x, y, z, a, i ? -v : v), () => { g.scale(k, k); g.fillStyle = DARK; g.fill(l.sides[i]); });
  for (const i of [0, 1]) on(g, plane(h, x, y, z, a, i ? -v : v), () => {
    g.scale(k, k); const dim = i ? away : c => c; g.fillStyle = rgba(dim(paint(l.c)), 1); g.fill(l.sides[i]);
    for (const [c, p] of l.bits) { g.fillStyle = rgba(dim(paint(c)), 1); g.fill(p[i]); }
    g.strokeStyle = rgba(tone(WHITE, i ? .95 : 1), 1); g.lineWidth = 3 / k; g.lineJoin = 'round'; g.stroke(l.sides[i]);
  });
}

// ---- the scenes ----

const pines = (list, w) => list.flatMap(([x, y]) => [[x - w, 0], [x - w * .95, y * .2], [x - w * .45, y * .56], [x - w * .72, y * .56], [x, y], [x + w * .72, y * .56], [x + w * .45, y * .56], [x + w * .95, y * .2], [x + w, 0]]);
const waves = (x0, x1, wide, low, high) => { const out = [[x0, 0]]; for (let x = x0; x < x1; x += wide) for (let i = 0; i <= 6; i++) out.push([x + wide * i / 6, low + (high - low) * Math.sin(Math.PI * i / 6)]); out.push([x1, 0]); return out; };
const wall = (x0, x1, y, step, high) => { const out = [[x0, 0]]; for (let x = x0, i = 0; x < x1 - .1; x += step, i++) out.push([x, y + (i % 2 ? 0 : high)], [x + step, y + (i % 2 ? 0 : high)]); out.push([x1, 0]); return out; };
const hills = (list, end) => { const out = [[-end, 0]]; for (let x = -end; x <= end; x += end / 26) out.push([x, list.reduce((y, [m, w, q]) => Math.max(y, q * Math.exp(-(((x - m) / w) ** 2))), 8)]); out.push([end, 0]); return out; };
const windows = (...at) => at.map(([x, y, w = 9, q = 12]) => box(x, x + w, y, y + q));
const SCENES = [
  { base: [214, 205, 247], layers: [                                       // a castle
    layer(126, LILAC, both([[-118, 0], [-118, 84], [-126, 84], [-102, 130], [-78, 84], [-86, 84], [-86, 58], [-40, 58], [-40, 106], [-48, 106], [0, 180]]), [[220, 74, 116], [[-126, 84], [-102, 130], [-78, 84]], [[126, 84], [102, 130], [78, 84]], [[-48, 106], [0, 180], [48, 106]]], [NAVY, ...windows([-107, 56], [97, 56], [-5, 76, 10, 18], [-30, 70], [21, 70])]),
    layer(88, [122, 106, 206], wall(-140, 140, 36, 20, 12), [NAVY, [[-20, 0], [-20, 22], [-14, 34], [0, 40], [14, 34], [20, 22], [20, 0]]], [[196, 184, 246], ...windows([-78, 14, 7, 12], [-54, 14, 7, 12], [47, 14, 7, 12], [71, 14, 7, 12])])] },
  { base: [196, 232, 218], layers: [                                       // a forest
    layer(130, MINT, pines([[-116, 128], [-66, 158], [-14, 176], [40, 150], [92, 166], [130, 116]], 32)),
    layer(98, [64, 164, 152], pines([[-132, 88], [-88, 116], [-36, 96], [70, 118], [118, 92]], 27)),
    layer(72, TEAL, pines([[-112, 66], [-70, 48], [96, 62], [136, 74]], 20))] },
  { base: [194, 226, 243], layers: [                                       // a harbor
    layer(124, NAVY, [[-78, 0], [-86, 48], [-5, 42], [-5, 170], [5, 170], [5, 42], [86, 48], [70, 0]], [[250, 250, 255], [[-72, 34], [-70, 28], [76, 28], [78, 34]]], [PINK, [[-9, 56], [-9, 164], [-74, 60]]], [LILAC, [[9, 56], [9, 148], [62, 60]]], [[220, 74, 116], [[5, 170], [5, 186], [34, 178]]]),
    layer(94, SKY, waves(-150, 150, 30, 20, 36)), layer(68, TEAL, waves(-138, 138, 27.6, 8, 22))] },
  { base: [252, 214, 224], layers: [                                       // a city
    layer(128, SKY, [[-130, 0], [-130, 94], [-96, 94], [-96, 134], [-62, 134], [-62, 74], [-30, 74], [-30, 156], [0, 184], [30, 156], [30, 98], [64, 98], [64, 142], [100, 142], [100, 66], [132, 66], [132, 0]], [[245, 250, 255], ...[0, 1, 2, 3].flatMap(j => windows([-122, 34 + 15 * j, 8, 8], [-109, 34 + 15 * j, 8, 8], [-88, 58 + 18 * j, 8, 9], [-76, 58 + 18 * j, 8, 9], [-18, 66 + 22 * j, 10, 12], [8, 66 + 22 * j, 10, 12], [72, 54 + 20 * j, 8, 10], [84, 54 + 20 * j, 8, 10]))]),
    layer(86, [226, 92, 130], [[-138, 0], [-138, 34], [-114, 60], [-90, 34], [-90, 28], [-64, 52], [-38, 28], [-38, 38], [-12, 64], [14, 38], [14, 28], [42, 54], [70, 28], [70, 34], [104, 62], [138, 34], [138, 0]], [NAVY, ...windows([-120, 0, 12, 20], [-70, 0, 12, 18], [-18, 0, 12, 22], [36, 0, 12, 18], [98, 0, 12, 20])], [WHITE, ...windows([-134, 14, 9, 10], [-102, 14, 9, 10], [-86, 10, 9, 10], [-52, 10, 9, 10], [0, 16, 9, 10], [22, 10, 9, 10], [54, 10, 9, 10], [80, 16, 9, 10], [116, 16, 9, 10])])] },
  { base: [205, 236, 228], layers: [                                       // a circus
    layer(120, [226, 70, 112], both([[-118, 0], [-118, 60], [-134, 60], [-72, 108], [-4, 164], [-4, 190]]), [WHITE, [[-96, 0], [-96, 60], [-72, 60], [-72, 0]], [[-48, 0], [-48, 60], [-22, 60], [-22, 0]], [[96, 0], [96, 60], [72, 60], [72, 0]], [[48, 0], [48, 60], [22, 60], [22, 0]], [[-108, 60], [-4, 158], [-80, 60]], [[-50, 60], [-2, 158], [-20, 60]], [[108, 60], [4, 158], [80, 60]], [[50, 60], [2, 158], [20, 60]]], [NAVY, [[-22, 0], [0, 54], [22, 0]]], [TEAL, [[4, 190], [4, 174], [32, 182]]]),
    layer(82, TEAL, Array.from({ length: 14 }, (_, i) => [[-140 + 20 * i, 0], [-140 + 20 * i, 18], [-131 + 20 * i, 30], [-122 + 20 * i, 18], [-122 + 20 * i, 9]]).flat().concat([[140, 0]]))] },
  { base: [222, 217, 249], layers: [                                       // high peaks
    layer(130, LILAC, [[-150, 0], [-92, 124], [-60, 76], [-10, 182], [44, 88], [84, 142], [150, 0]], [WHITE, [[-110, 86], [-92, 124], [-72, 94], [-84, 84], [-96, 94]], [[-32, 134], [-10, 182], [16, 136], [2, 126], [-10, 138], [-20, 126]], [[68, 120], [84, 142], [99, 111], [88, 118], [78, 108]]]),
    layer(94, MINT, hills([[-100, 46, 66], [20, 60, 52], [120, 40, 74]], 146)), layer(68, TEAL, hills([[-130, 34, 42], [100, 44, 34]], 142))] },
  { base: [204, 211, 243], layers: [                                       // the moon
    layer(130, [236, 232, 252], [[-30, 0], ...Array.from({ length: 29 }, (_, i) => { const a = -UP - .35 - i * (TAU - .7) / 28; return [84 * Math.cos(a), 92 + 84 * Math.sin(a)]; }), [30, 0]], [LILAC, disc(-34, 118, 17), disc(30, 134, 11), disc(42, 78, 20), disc(-20, 56, 12)]),
    layer(100, [226, 70, 112], both([[-40, 0], [-40, 18], [-21, 48], [-21, 96], [0, 142]]), [WHITE, box(-21, 21, 34, 96)], [NAVY, disc(0, 76, 11)], [SKY, disc(0, 76, 7)]),
    layer(70, [98, 94, 180], hills([[-110, 40, 36], [104, 46, 40], [0, 30, 14]], 142))] },
];
const scenes = new Map(), scene = id => { if (!scenes.has(id)) scenes.set(id, scenes.size % SCENES.length); return SCENES[scenes.get(id)]; };

// What stands behind them all, at the back of the book.
const bow = (r, w) => [...Array.from({ length: 33 }, (_, i) => [-r * Math.cos(i * Math.PI / 32), r * Math.sin(i * Math.PI / 32)]), ...Array.from({ length: 33 }, (_, i) => [(r - w) * Math.cos(i * Math.PI / 32), (r - w) * Math.sin(i * Math.PI / 32)])];
const RAINBOW = [[320, PINK], [280, LILAC], [240, SKY], [200, MINT]].map(([r, c]) => layer(0, c, bow(r, 40)));
const FAR = layer(0, [196, 184, 244], hills([[-560, 170, 190], [-250, 120, 120], [260, 150, 140], [600, 160, 210], [-820, 120, 150], [880, 120, 130]], 980));
const NEAR = layer(0, MINT, hills([[-700, 200, 120], [-330, 170, 78], [120, 260, 56], [460, 160, 96], [820, 150, 128]], 980));
const TREES = layer(0, TEAL, [[-960, 0], ...pines(Array.from({ length: 34 }, (_, i) => [-930 + i * 56, 38 + 40 * rnd('tree' + i)]), 27), [960, 0]]);
const CLOUD = (() => { const p = new Path2D(); for (const [x, y, r] of [[-46, 18, 22], [-16, 32, 32], [22, 28, 28], [50, 16, 20]]) { p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); } p.rect(-52, -4, 106, 24); return p; })();

function cloud(h, x, y, z, k, t) {
  const g = h.g, q = y + 7 * Math.sin(t * .7 + x); on(g, plane(h, x, 0, z, UP), () => { g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(-2.5, 0, 5, q); g.fillStyle = 'rgba(29,33,80,.14)'; g.translate(7, q - 7); g.scale(k, k); g.fill(CLOUD); g.translate(-7 / k, 7 / k); g.fillStyle = '#fff'; g.fill(CLOUD); });
}

// ---- the book ----

function book(h, q, wide, front, back) {
  const g = h.g, at = (x, y, z) => h.pr(x * q, y, z * q), flat = (x0, x1, z0, z1, y) => [at(x0, y, z0), at(x1, y, z0), at(x1, y, z1), at(x0, y, z1)];
  fill(g, flat(-wide - 10, wide + 80, front - 74, back, -44), NAVY, .22);
  fill(g, flat(-wide - 34, wide + 34, front - 34, back + 30, -40), [22, 92, 104]); fill(g, [at(-wide - 34, -40, front - 34), at(wide + 34, -40, front - 34), at(wide + 34, -50, front - 34), at(-wide - 34, -50, front - 34)], [12, 60, 72]);
  // The edges of all the pages below.
  for (let i = 0; i < 6; i++) fill(g, [at(-wide - 14 + 2 * i, -38 + 6 * i, front - 12 + 2 * i), at(wide + 14 - 2 * i, -38 + 6 * i, front - 12 + 2 * i), at(wide + 14 - 2 * i, -32 + 6 * i, front - 12 + 2 * i), at(-wide - 14 + 2 * i, -32 + 6 * i, front - 12 + 2 * i)], i % 2 ? [255, 255, 255] : [214, 208, 236]);
  fill(g, flat(-wide, wide, front, back, 0), [253, 251, 255]);
  // Printed on the page: a frame, and dots that fade.
  for (const s of [-1, 1]) { const o = [[s * 30, front + 34], [s * (wide - 34), front + 34], [s * (wide - 34), back - 30], [s * 30, back - 30]].map(([x, z]) => at(x, 0, z)); path(g, o); g.strokeStyle = rgba(PINK, .85); g.lineWidth = 2; g.stroke(); }
  g.beginPath(); for (let i = 0; i < 26; i++) for (let j = 0; j < 7; j++) for (const s of [-1, 1]) { const e = at(s * (60 + i * 30), 0, front + 58 + j * 26 + (i % 2) * 13), r = (7.4 - j * 1.05) * e[2] * q; if (r < .5 || e[1] > innerHeight + 10) continue; g.moveTo(e[0] + r, e[1]); g.ellipse(e[0], e[1], r, r * .66, 0, 0, TAU); } g.fillStyle = 'rgba(246,138,166,.34)'; g.fill();
  // The fold in the middle.
  for (const [w, a] of [[74, .035], [46, .045], [22, .07]]) fill(g, flat(-w * .6, w, front, back, 0), NAVY, a); h.line([at(0, 0, front), at(0, 0, back)], NAVY, .34, 1.4);
}

// How far everything is folded up; it opens again when somebody comes back to it.
const life = { from: 0, last: -99 };
function opening(t) {
  if (t === 4) return 1;
  if (t - life.last > 4) life.from = t; life.last = t;
  const u = Math.min(1, (t - life.from) / 1.1), s = 1.5; return 1 + (s + 1) * (u - 1) ** 3 + s * (u - 1) ** 2;                    // a little too far, and back
}

// ---- the lion and the elephant ----

const circle = (p, x, y, rx, ry = rx) => { p.moveTo(x + rx, y); p.ellipse(x, y, rx, ry, 0, 0, TAU); };
const draw = f => { const p = new Path2D(); f(p); return p; };
const MANE = star(13, 39, 28, 0, 68), LION = {
  all: draw(p => { p.addPath(shape(MANE)); circle(p, 0, 32, 25, 32); p.roundRect(-25, 0, 20, 14, 6); p.roundRect(5, 0, 20, 14, 6); circle(p, 43, 46, 9); }),
  tail: draw(p => { p.moveTo(18, 14); p.quadraticCurveTo(44, 12, 43, 44); }), tuft: draw(p => circle(p, 43, 46, 8)),
  body: draw(p => { circle(p, 0, 32, 24, 32); p.roundRect(-24, 0, 19, 13, 6); p.roundRect(5, 0, 19, 13, 6); }), belly: draw(p => circle(p, 0, 26, 13, 18)),
  mane: shape(MANE), fold: draw(p => { p.addPath(shape(half(MANE, 1))); p.moveTo(0, 0); p.ellipse(0, 32, 24, 32, 0, -UP, UP); }), ears: draw(p => { circle(p, -20, 90, 8); circle(p, 20, 90, 8); }),
  face: draw(p => circle(p, 0, 67, 23, 22)), snout: draw(p => circle(p, 0, 58, 12, 9)), ink: draw(p => { circle(p, -9, 72, 3.2); circle(p, 9, 72, 3.2); p.moveTo(-5.5, 64); p.lineTo(5.5, 64); p.lineTo(0, 58); p.closePath(); }), lines: draw(p => { p.moveTo(0, 58); p.lineTo(0, 54); p.moveTo(-6, 52.5); p.quadraticCurveTo(0, 49, 6, 52.5); }),
};
const TRUNK = draw(p => { p.moveTo(0, 62); p.quadraticCurveTo(-3, 36, 5, 27); p.quadraticCurveTo(12, 20, 19, 28); });
const ELEPHANT = {
  all: draw(p => { circle(p, -35, 70, 23, 28); circle(p, 35, 70, 23, 28); circle(p, 0, 70, 27, 27); p.roundRect(-29, 0, 58, 62, 20); }),
  body: draw(p => { p.roundRect(-28, 0, 56, 62, [22, 22, 6, 6]); }), toes: draw(p => { for (const x of [-21, -13, 13, 21]) circle(p, x, 3.4, 3.2, 3.4); }), gap: draw(p => { p.moveTo(-6, 0); p.lineTo(-6, 8); p.quadraticCurveTo(0, 15, 6, 8); p.lineTo(6, 0); p.closePath(); }),
  ears: draw(p => { circle(p, -35, 70, 22, 27); circle(p, 35, 70, 22, 27); }), inner: draw(p => { circle(p, -36, 69, 14, 18); circle(p, 36, 69, 14, 18); }), head: draw(p => circle(p, 0, 70, 26, 26)), fold: draw(p => { p.moveTo(0, 0); p.ellipse(0, 70, 26, 26, 0, -UP, UP); p.moveTo(0, 0); p.rect(0, 0, 27, 46); }),
  tusks: draw(p => { for (const s of [-1, 1]) { p.moveTo(s * 9, 53); p.quadraticCurveTo(s * 12, 41, s * 19, 43); p.quadraticCurveTo(s * 18, 50, s * 16, 55); p.closePath(); } }), ink: draw(p => { circle(p, -12, 76, 3.2); circle(p, 12, 76, 3.2); }),
};
const CLOSED = [9, 12].map((x, i) => draw(p => { for (const s of [-1, 1]) { p.moveTo(s * x - 4, 73 + 3 * i); p.quadraticCurveTo(s * x, 68 + 3 * i, s * x + 4, 73 + 3 * i); } }));
const BURST = shape(star(15, 76, 55, 0, 60)), BURST2 = shape(star(15, 96, 62, 0, 60, .21));

function figure(g, tool, c, ink, asleep) {
  const f = (p, k) => { g.fillStyle = rgba(k, 1); g.fill(p); }, s = (p, k, w, a = 1) => { g.strokeStyle = rgba(k, a); g.lineWidth = w; g.stroke(p); }, lion = tool === 'claude', a = lion ? LION : ELEPHANT;
  g.lineJoin = 'round'; g.lineCap = 'round'; if (lion) s(a.tail, WHITE, 9); s(a.all, ink, 8.4, .42); s(a.all, WHITE, 6);
  if (lion) {
    s(a.tail, c, 4.4); f(a.tuft, tone(c, .68)); f(a.body, tone(c, 1.2)); f(a.belly, tone(c, 1.62)); f(a.mane, tone(c, .9)); g.fillStyle = 'rgba(29,33,80,.13)'; g.fill(a.fold); f(a.ears, tone(c, 1.25)); f(a.face, tone(c, 1.55)); f(a.snout, WHITE); asleep ? s(CLOSED[0], ink, 2.2) : f(a.ink, ink); s(a.lines, ink, 1.8);
  } else {
    f(a.body, c); f(a.gap, tone(c, .6)); f(a.toes, tone(c, 1.7)); f(a.ears, tone(c, .86)); f(a.inner, tone(c, 1.58)); f(a.head, tone(c, 1.16)); g.fillStyle = 'rgba(29,33,80,.15)'; g.fill(a.fold); f(a.tusks, WHITE); s(TRUNK, tone(c, .66), 15); s(TRUNK, tone(c, 1.3), 12); asleep ? s(CLOSED[1], ink, 2.2) : f(a.ink, ink);
  }
}

// Somebody needs you: a yellow star shoots up behind it, with a question on a spring.
function burst(h, x, z, k, t) {
  const g = h.g, b = 1 + .05 * Math.sin(t * 5);
  on(g, plane(h, x, 0, z + 8, UP), () => {
    g.scale(k, k); g.translate(0, 60 * (1 - b)); g.scale(b, b); g.lineJoin = 'round';
    g.fillStyle = 'rgba(255,255,255,.95)'; g.fill(BURST2); g.strokeStyle = rgba(NAVY, .4); g.lineWidth = 1.6; g.stroke(BURST2); g.fillStyle = rgba(C.ask, 1); g.fill(BURST); g.strokeStyle = 'rgba(120,68,0,.9)'; g.lineWidth = 2; g.stroke(BURST);
  });
}
function question(h, x, z, k, t) {
  const g = h.g, high = 300 + 9 * Math.sin(t * 3), e = h.pr(x, high * k, z), f = h.pr(x, 100 * k, z), r = Math.max(13, 25 * k * e[2]);
  g.strokeStyle = rgba(NAVY, .9); g.lineWidth = 1.7; g.beginPath(); for (let i = 0; i <= 40; i++) { const u = i / 40, y = f[1] + (e[1] - f[1]) * u, w = 5 * e[2] * (i % 2 ? 1 : -1); i ? g.lineTo(f[0] + w, y) : g.moveTo(f[0], y); } g.stroke();
  g.beginPath(); g.arc(e[0], e[1], r, 0, TAU); g.fillStyle = rgba(C.ask, 1); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3.4; g.stroke(); g.beginPath(); g.arc(e[0], e[1], r + 2, 0, TAU); g.strokeStyle = rgba(NAVY, .95); g.lineWidth = 1.5; g.stroke();
  g.fillStyle = rgba(NAVY, 1); g.font = `900 ${Math.round(r * 1.7)}px "Londrina Solid", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', e[0], e[1] + r * .08); g.textBaseline = 'alphabetic';
}

function bird(h, x, y, z, c, w, size, way = 1) {
  const g = h.g, e = h.pr(x, y, z), k = size * e[2], f = Math.sin(w), at = (u, v) => [e[0] + way * u * k, e[1] - v * k];
  fill(g, [at(.3, .1), at(-.5, .1), at(-.15, .3 + 1.2 * f)], tone(c, .66));
  path(g, [at(-1.35, .5), at(-.9, 0), at(-.1, -.42), at(.62, -.12), at(.9, .22), at(1.4, .2), at(1, .52), at(.7, .5), at(.35, .14), at(-.5, .1)]); g.fillStyle = rgba(tone(c, 1.45), 1); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, .1 * k); g.lineJoin = 'round'; g.stroke();
  fill(g, [at(.42, .08), at(-.55, .04), at(-.35, .2 + 1.35 * f)], c); g.stroke();
}

// What patrol found: a note that somebody stuck on it.
const SAYS = { circles: '↻', stopped: '!', silent: '…', left: '½', crowd: '&', full: '↑' };
function note(h, x, y, z, kind) {
  const g = h.g, bad = kind === 'circles' || kind === 'stopped', e = h.pr(x, y, z), d = Math.max(9, 13.5 * e[2]);
  g.save(); g.translate(e[0], e[1]); g.rotate(-.1); g.fillStyle = 'rgba(29,33,80,.28)'; g.fillRect(-d + 2, -d + 3, 2 * d, 2 * d); g.fillStyle = bad ? rgba(C.bad, 1) : rgba(NAVY, 1); g.fillRect(-d, -d, 2 * d, 2 * d); path(g, [[d, d], [d - d * .55, d], [d, d - d * .55]]); g.fillStyle = bad ? '#ffb7c6' : '#b2a2ec'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.strokeRect(-d, -d, 2 * d, 2 * d);
  g.fillStyle = '#fff'; g.font = `700 ${Math.round(d * 1.5)}px Andika, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SAYS[kind] || '?', 0, kind === 'silent' ? -d * .25 : d * .1); g.textBaseline = 'alphabetic'; g.restore();
}

// ---- who stands where ----

const ROWS = n => n <= 4 ? [[n, -62]] : n <= 9 ? [[Math.floor(n / 2), -14], [Math.ceil(n / 2), -112]] : n <= 15 ? [[Math.floor(n / 3), 14], [Math.floor((n + 1) / 3), -58], [Math.ceil((n - 1) / 3), -130]] : [[Math.floor(n / 4), 20], [Math.floor((n + 1) / 4), -36], [Math.floor((n + 2) / 4), -92], [Math.ceil(n / 4), -148]];
const reach = (c, z) => Math.max(Math.sqrt(R * R - z * z), Math.min(R * 1.12, 38 * c)), spots = new Map(), stood = new WeakMap(), kinds = new WeakMap(), SIZE = .74, off = new Set();
function spot(n, i) { let k = i; const rows = ROWS(n); for (let j = 0; j < rows.length; j++) { const [c, z] = rows[j]; if (k < c) return [(k - (c - 1) / 2) * Math.min(100, 1.86 * reach(c, z) / c) + (rows.length > 1 ? (j % 2 ? 9 : -9) : 0), z]; k -= c; } return [0, 0]; }
const angle = (s, kind) => off.has(s.machine) ? .04 : s.state === 'asks' || busy(s) ? UP : s.state === 'failed' ? 1 : kind === 'left' ? UP : .1;

const popup = {
  place(s, m, i, n, t) {
    const [x, z] = spot(n, i), was = spots.get(s.key), want = [m.x + x, m.z + z, angle(s, popup.found.get(s.key))], now = !was || t === 4 ? want : was.map((v, j) => v + (want[j] - v) * (j === 2 ? .13 : .08)), a = now[2], w = hash(s.key) * TAU;
    spots.set(s.key, now); if (spots.size > 400) spots.delete(spots.keys().next().value);
    const p = [now[0] + (busy(s) && !off.has(s.machine) ? 6 * Math.sin(t * 1.4 + w) : 0), 8 + 58 * SIZE * Math.sin(a), now[1] + 58 * SIZE * Math.cos(a)];
    stood.set(p, [now[1], a]); return p;
  },
  found: new Map(),                                         // what patrol said in the picture before
  ground(t) {
    const q = this.far / 1500, k = popup.up = opening(t), a = Math.max(.02, UP * Math.min(1.12, k)), back = 690 * q, g = this.g;
    book(this, q, 900, -700, 760);
    for (const l of RAINBOW) stand(this, 0, 0, back + 34, l, a, q, undefined, .06);
    stand(this, 0, 0, back + 16, FAR, a, q, undefined, .04);
    for (const [x, y, z, s] of [[-430, 255, 8, .9], [-690, 200, 4, 1.1], [395, 270, 8, .8], [640, 215, 4, 1.15]]) if (k > .8) cloud(this, x * q, y * q, back + z, s * q, t);
    stand(this, 0, 0, back - 14, NEAR, a, q, undefined, .04); stand(this, 0, 0, back - 44, TREES, a, q, undefined, .04);
    g.lineCap = 'round'; popup.found = popup.next || new Map(); popup.next = new Map();
  },
  // A strip folded like an accordion. When nobody answers, it is torn.
  road(a, b, up, t) {
    const g = this.g, d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], from = R * .96, len = d - 2 * from, at = (s, o, y) => this.pr(a.x + u[0] * (from + s) - u[1] * o, y, a.z + u[1] * (from + s) + u[0] * o), n = 2 * Math.max(2, Math.round(len / 36));
    if (len < 20) return;
    const some = i => up || i < n * .3 || i >= n * .72, high = i => i % 2 ? (up ? 13 + 5 * Math.sin(t * 2.2 - i * .55) : 5) : 1;
    fill(g, [at(4, -10, 0), at(len, -10, 0), at(len, 24, 0), at(4, 24, 0)], NAVY, up ? .13 : .05);
    for (const odd of [0, 1]) {
      const p = new Path2D(); for (let i = odd; i < n; i += 2) if (some(i)) { const s0 = len * i / n, s1 = len * (i + 1) / n, q = [at(s0, -16, high(i)), at(s1, -16, high(i + 1)), at(s1, 16, high(i + 1)), at(s0, 16, high(i))]; p.moveTo(q[0][0], q[0][1]); for (const v of q.slice(1)) p.lineTo(v[0], v[1]); p.closePath(); }
      g.fillStyle = rgba(up ? odd ? [10, 98, 106] : [70, 178, 178] : odd ? [186, 184, 204] : [226, 225, 236], 1); g.fill(p); g.strokeStyle = '#fff'; g.lineWidth = 1.3; g.lineJoin = 'round'; g.stroke(p);
    }
    if (!up) { g.setLineDash([5, 6]); for (const o of [-16, 16]) this.line([at(len * .3, o, 0), at(len * .72, o, 0)], C.bad, .8, 1.4); g.setLineDash([]); }
  },
  platform(m, machine, list, t) {
    const g = this.g, up = machine.up, s = scene(machine.id), k = popup.up ?? 1, hot = list.some(x => x.state === 'asks'), pale = up ? c => c : c => mix(c, [232, 231, 240], .8), n = list.length;
    up ? off.delete(machine.id) : off.add(machine.id);
    fill(g, this.ring({ x: m.x + 13, z: m.z - 10 }, R * 1.05, 0, 0, TAU, 48), NAVY, .17);
    if (hot) { const u = 1 + .012 * Math.sin(t * 5), p = Array.from({ length: 72 }, (_, i) => { const a = i * TAU / 72, r = R * (i % 2 ? 1.05 : 1.17) * u; return this.pr(m.x + r * Math.cos(a), 1, m.z + r * Math.sin(a)); }); fill(g, p, C.ask); g.strokeStyle = 'rgba(120,68,0,.9)'; g.lineWidth = 1.3; g.stroke(); }
    fill(g, this.ring(m, R * 1.045, 3, 0, TAU, 48), WHITE); g.strokeStyle = rgba(NAVY, .3); g.lineWidth = 1; g.stroke(); fill(g, this.ring(m, R * .985, 5, 0, TAU, 48), pale(s.base));
    if (!up) { g.setLineDash([6, 6]); this.line(this.ring(m, R * .985, 5, 0, TAU, 48), C.bad, .75, 1.5); g.setLineDash([]); }
    else fill(g, this.ring({ x: m.x, z: m.z - 20 }, R * .8, 5, 0, TAU, 40), tone(s.base, 1.35));
    for (const l of s.layers) stand(this, m.x, 5, m.z + l.z - 4, l, up ? Math.max(.03, UP * Math.min(1.12, k)) : .06, 1.16, pale, .2);
    // The strips on which the figures stand, each with a tab to pull.
    for (const [c, z] of ROWS(n)) if (c) {
      const w = reach(c, z) * .96, slip = up && list.some(busy) ? 5 * Math.sin(t * 1.4 + z) : 0, at = (x, o) => this.pr(m.x + x, 6, m.z + z + o); fill(g, [at(-w + 4, -13), at(w + 6, -13), at(w + 6, 5), at(-w + 4, 5)], NAVY, .14); fill(g, [at(-w, -8), at(w, -8), at(w, 8), at(-w, 8)], WHITE); this.line([at(-w + 8, 0), at(w - 8, 0)], NAVY, .32, 1.2);
      const x = w + 14 + slip, tab = [at(x - 14, -11), at(x + 16, -11), at(x + 24, -5), at(x + 24, 5), at(x + 16, 11), at(x - 14, 11)]; fill(g, tab, up ? TEAL : GREY); g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.stroke(); this.line([at(x + 7, -5), at(x + 14, 0), at(x + 7, 5)], WHITE, 1, 1.6);
    }
  },
  stuck(p, e, kind) { kinds.set(p, kind); },                // the figure shows it itself, and that is drawn next
  agent(s, p, e, t) {
    const g = this.g, kind = kinds.get(p), here = stood.get(p), [z, a] = here || [p[2], UP], lost = off.has(s.machine), work = busy(s) && !lost, asks = s.state === 'asks' && !lost, dead = s.state === 'failed', w0 = hash(s.key) * TAU, base = here ? 7 : 1, x = p[0], k = asks ? SIZE * 1.12 : here ? SIZE : SIZE * .8;
    if (kind) popup.next?.set(s.key, kind);
    const c = lost ? mix(C[s.tool], [226, 225, 236], .74) : dead ? mix(C[s.tool], [150, 148, 166], .78) : kind === 'stopped' ? mix(C[s.tool], [190, 186, 204], .5) : s.quiet && !asks ? mix(C[s.tool], WHITE, .34) : C[s.tool], ink = lost || dead ? [96, 98, 128] : NAVY, down = here && !lost ? Math.max(0, 1 - a / .9) : 0, folded = kind === 'left' && !lost, side = hash(s.key) > .5 ? 1 : -1, tilt = work ? .075 * Math.sin(t * 3.1 + w0) : asks ? .05 * Math.sin(t * 6) : dead ? -.22 : 0;
    if (kind === 'circles') { const at = { x, z }; fill(g, this.ring(at, 50, base, 0, TAU, 32), WHITE); g.strokeStyle = rgba(C.bad, 1); g.lineWidth = 1.6; g.stroke(); this.around({ x, z }, C.bad, t); }
    const all = s.tool === 'claude' ? LION.all : ELEPHANT.all, lie = () => { if (down) { g.translate(0, 34 * down); g.rotate(1.32 * side * down); g.translate(0, -46 * down); } };      // whoever is done lies down on its side
    on(g, shade(this, x, base, z, a), () => { g.scale(k, k); g.rotate(tilt); g.fillStyle = a > .25 ? 'rgba(29,33,80,.2)' : 'rgba(29,33,80,.3)'; if (a <= .25) g.translate(4, -4); lie(); if (folded) { g.beginPath(); g.rect(-70, -9, 140, 61); g.clip(); } g.fill(all); });
    if (asks) burst(this, x, z, k, t);
    on(g, plane(this, x, base, z, a), () => {
      g.scale(k, k); g.rotate(tilt); lie();
      if (folded) {                                                      // folded over at the waist, so that the back of the paper shows
        g.save(); g.beginPath(); g.rect(-70, -9, 140, 61); g.clip(); figure(g, s.tool, c, ink); g.restore(); g.save(); g.translate(0, 52); g.transform(1, 0, -.14, -.56, 0, 0); g.translate(0, -52); g.beginPath(); g.rect(-70, 52, 140, 64); g.clip();
        g.strokeStyle = rgba(ink, .42); g.lineWidth = 8.4; g.stroke(all); g.strokeStyle = '#fff'; g.lineWidth = 6; g.stroke(all); g.fillStyle = rgba(tone(c, 1.72), 1); g.fill(all); g.restore(); g.strokeStyle = rgba(ink, .55); g.lineWidth = 1.6; g.beginPath(); g.moveTo(-34, 52); g.lineTo(34, 52); g.stroke();
      } else figure(g, s.tool, c, ink, down > .5);
      if (dead) { path(g, [[-52, 60], [-30, 52], [-22, 62], [-4, 46], [6, 58], [24, 40], [34, 50], [56, 34], [56, 41], [35, 57], [24, 48], [7, 66], [-4, 54], [-21, 70], [-31, 60], [-52, 68]]); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = rgba(C.bad, .95); g.lineWidth = 1.8; g.stroke(); }      // torn
    });
    if (asks) question(this, x, z, k, t);
    if (kind) note(this, x + 38 * SIZE, base + (folded ? 74 : 104) * SIZE * Math.sin(a) + 4, z + 84 * SIZE * Math.cos(a), kind);
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) { const w = t * .8 + i * TAU / n; bird(this, x + 60 * Math.cos(w), 74 + 14 * Math.sin(w * 1.7 + i), z + 46 * Math.sin(w), C[s.tool], t * 8 + i * 1.9, 14, Math.sin(w) > 0 ? -1 : 1); }
  },
  // The way of a pathfinder is a printed dotted line.
  trail(w, t) {
    const g = this.g, n = 26, dots = new Path2D(), run = !w.flags ? (t * .5 % 1) * n * w.far : -9;
    for (let i = 1; i <= n * w.far; i++) { const [x, z] = w.at(i / n), e = this.pr(x, 1, z), r = (Math.abs(run - i) < 1.2 ? 6.4 : 3.8) * e[2]; dots.moveTo(e[0] + r, e[1]); dots.ellipse(e[0], e[1], r, r * .74, 0, 0, TAU); }
    g.fillStyle = rgba(NAVY, 1); g.fill(dots);
    for (let i = 1; i <= w.flags; i++) { const [x, z] = w.at(.3 + .7 * i / w.flags); popup.flag.call(this, x, z, i === w.flags ? 84 : 56, t + i, i === w.flags); }
  },
  flag(x, z, high, t, last) {
    const g = this.g, foot = this.pr(x, 0, z), top = this.pr(x, high, z), k = top[2], long = (last ? 40 : 27) * k, d = (last ? 26 : 19) * k, y = 1.6 * k * Math.sin(t * 2.6), c = last ? C.ask : WHITE, far = this.pr(x + high * .4, 0, z - high * .24);
    this.line([foot, far], NAVY, .2, 2); this.line([foot, top], [150, 96, 70], 1, 2.4); fill(g, [top, [top[0] + long * .5, top[1] + d * .2 + y], [top[0] + long * .5, top[1] + d * .8 + y], [top[0], top[1] + d]], c); fill(g, [[top[0] + long * .5, top[1] + d * .2 + y], [top[0] + long, top[1] + d * .5], [top[0] + long * .5, top[1] + d * .8 + y]], tone(c, .84));
    path(g, [top, [top[0] + long * .5, top[1] + d * .2 + y], [top[0] + long, top[1] + d * .5], [top[0] + long * .5, top[1] + d * .8 + y], [top[0], top[1] + d]]); g.strokeStyle = rgba(NAVY, .95); g.lineWidth = 1.2; g.stroke();
  },
  // Messages are letters on a strip of paper, in a high bow.
  route(p, q, top) { const high = top + 235 + .2 * Math.hypot(p[0] - q[0], p[2] - q[2]); return u => [p[0] + (q[0] - p[0]) * u, (1 - u) * p[1] + u * q[1] + (high - top) * 4 * u * (1 - u) * .86, p[2] + (q[2] - p[2]) * u]; },
  pipe(pts, fresh) { const g = this.g; g.lineJoin = 'round'; this.line(pts, NAVY, .5 * fresh, 6.4); this.line(pts, WHITE, fresh === 1 ? 1 : .8, 4.6); },
  carry(e, was, c) {
    const g = this.g, k = 15 * (e[2] || .6) + 3.5, a = Math.max(-.5, Math.min(.5, Math.atan2(e[1] - was[1], Math.abs(e[0] - was[0]) + .01) * (e[0] < was[0] ? -1 : 1) * .5)); g.save(); g.translate(e[0], e[1]); g.rotate(a); g.fillStyle = 'rgba(29,33,80,.25)'; g.fillRect(-k + 2, -k * .66 + 3, 2 * k, 1.32 * k);
    g.fillStyle = '#fff'; g.fillRect(-k, -k * .66, 2 * k, 1.32 * k); path(g, [[-k, -k * .66], [k, -k * .66], [0, k * .22]]); g.fillStyle = rgba(c, 1); g.fill(); g.strokeStyle = rgba(NAVY, .95); g.lineWidth = 1.2; g.lineJoin = 'round'; g.stroke(); g.strokeRect(-k, -k * .66, 2 * k, 1.32 * k); g.restore();
  },
  // The name of a scene is on the tab at its foot.
  sign(x, y, w, up) {
    const g = this.g, tab = (dx, dy, o) => { g.beginPath(); g.roundRect(x - w - 9 - o + dx, y - 6 - o + dy, 2 * w + 18 + 2 * o, 53 + 2 * o, [3, 3, 16 + o, 16 + o]); };
    g.shadowBlur = 0; tab(3, 5, 2); g.fillStyle = 'rgba(29,33,80,.25)'; g.fill(); tab(0, 0, 3); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = rgba(NAVY, .3); g.lineWidth = 1; g.stroke(); tab(0, 0, 0);
    if (up) { g.fillStyle = '#0c5f68'; g.fill(); } else { g.fillStyle = '#fff'; g.fill(); g.setLineDash([5, 5]); g.strokeStyle = rgba(C.bad, .9); g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); }
  },
  // No name lies on a scene, only beside it.
  clear(m) { const a = this.pr(m.x, 120, m.z), b = this.pr(m.x, 0, m.z - R * .5), w = R * .52 * a[2]; return [a[0] - w, a[1], a[0] + w, b[1]]; },
  tag(r, side, title, line) {
    const g = this.g, w0 = g.measureText(title).width; g.font = '500 13px Andika, sans-serif'; const w = Math.max(w0, g.measureText(line).width), x = side === 'left' ? r[0] + 4 : side === 'right' ? r[2] - 4 - w : (r[0] + r[2] - w) / 2, y = r[1] - 3, q = r[3] - r[1] + 6;
    const blur = g.shadowBlur; g.shadowBlur = 0; g.fillStyle = 'rgba(29,33,80,.24)'; g.fillRect(x - 5, y + 4, w + 16, q); g.fillStyle = '#fff'; g.fillRect(x - 8, y, w + 16, q); g.strokeStyle = 'rgba(29,33,80,.28)'; g.lineWidth = 1; g.strokeRect(x - 8, y, w + 16, q); g.shadowBlur = blur;
  },
  // The login: the first page of the book, with the lion and the elephant at the sides.
  iris(t, W, H) {
    const g = this.g, pitch = .34 + this.py * .08, yaw = .05 * Math.sin(t * .2) + this.px * .14, k = opening(t), a = Math.max(.02, UP * Math.min(1.12, k));
    [this.sp, this.cp, this.sy, this.cy, this.far, this.cx, this.cY, this.F] = [Math.sin(pitch), Math.cos(pitch), Math.sin(yaw), Math.cos(yaw), 1500, W / 2, H * .66, Math.max(W * .86, H * 1.2)];
    book(this, 1, 860, -560, 520);
    RAINBOW.forEach(l => stand(this, 0, 0, 470, l, a, 2.1, undefined, .05)); stand(this, 0, 0, 440, FAR, a, 1, undefined, .05);
    for (const [x, y, s] of [[-620, 420, 1.3], [-330, 560, 1], [350, 540, 1.1], [660, 400, 1.4]]) if (k > .8) cloud(this, x, y, 430, s, t);
    stand(this, 0, 0, 400, NEAR, a, .92, undefined, .05); stand(this, 0, 0, 350, TREES, a, .9, undefined, .05);
    for (const [x, z, i, s] of [[-560, 190, 0, 1.75], [560, 190, 4, 1.7]]) for (const l of SCENES[i].layers) stand(this, x, 0, z + (l.z - 90) * 1.3, l, a, s, undefined, .25);
    for (const [tool, x, z] of [['claude', -455, -110], ['codex', 455, -110]]) {
      const size = 3.1, tilt = .05 * Math.sin(t * 1.7 + x), all = tool === 'claude' ? LION.all : ELEPHANT.all, w = 210, at = (u, o, y = 1) => this.pr(x + u, y, z + o);
      fill(g, [at(-w + 14, -34), at(w + 14, -34), at(w + 14, 10), at(-w + 14, 10)], NAVY, .15); fill(g, [at(-w, -20), at(w, -20), at(w, 20), at(-w, 20)], WHITE); g.strokeStyle = rgba(NAVY, .3); g.lineWidth = 1; g.stroke();
      on(g, shade(this, x, 2, z, a), () => { g.scale(size, size); g.rotate(tilt); g.fillStyle = 'rgba(29,33,80,.18)'; g.fill(all); }); on(g, plane(this, x, 2, z, a), () => { g.scale(size, size); g.rotate(tilt); figure(g, tool, C[tool], NAVY); });
    }
    for (let i = 0; i < 6; i++) { const w = t * (.18 + .05 * rnd('b' + i)) + i * 2.1; bird(this, 640 * Math.sin(w), 380 + 90 * Math.sin(w * 1.7 + i), 120 + 90 * Math.cos(w), [PINK, TEAL, LILAC][i % 3], t * 6 + i * 2, 30, Math.cos(w) > 0 ? 1 : -1); }
  },
};

// The table, printed in dots. A phone does not show the map, and gets a page of its own.
function table(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height;
  g.fillStyle = '#f9b4c4'; g.fillRect(0, 0, W, H); g.fillStyle = '#f49ab0'; g.beginPath();
  for (let j = 0; j < 72; j++) for (let i = 0; i < 116; i++) { const x = i * 14 + (j % 2) * 7, y = j * 14, r = 5.4 * Math.max(0, Math.hypot((x - W * .42) / W, (y - H * .3) / H) - .16); if (r > .5) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } } g.fill();
  if (innerWidth >= 820) return;
  const m = W / 2, sheet = (pts, col, y, k) => { g.save(); g.translate(m, y); g.scale(k, -k); g.shadowColor = 'rgba(29,33,80,.3)'; g.shadowBlur = 10; g.shadowOffsetY = 5; for (const i of [0, 1]) { g.fillStyle = rgba(i ? away(col) : col, 1); g.fill(pts.sides[i]); } g.restore(); };
  for (const l of RAINBOW) sheet(l, l.c, 300, .82); sheet(FAR, FAR.c, 1010, .9); sheet(NEAR, NEAR.c, 1010, .8); sheet(TREES, TREES.c, 1010, .8);
}
SKINS.popup = Object.assign(popup, { sky: table });

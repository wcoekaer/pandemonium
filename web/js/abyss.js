// Abyss: research stations on the sea floor. The only light down here is the light somebody brought: warm windows, the lamps of
// the submersibles (Claude) and the glow of the jellyfish (Codex). An agent sinks deeper as its context fills up.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, fill } from './shade.js';

const FLOOR = -92, LAMP = [255, 206, 166], WARM = [255, 176, 118], COLD = [150, 214, 208], NIGHT = [4, 17, 23], STEEL = [112, 138, 142], PAINT = [222, 230, 222], ROCK = [66, 84, 86], BONE = [176, 190, 178], RED = [255, 74, 84];

export const look = {
  bad: RED, blend: 'source-over', wave: { holo: [255, 201, 166], claude: [255, 122, 66], codex: [160, 146, 255], blend: 'lighter' },
  quiet: '#b3cccb', small: '#c3d8d5', wrong: '#ffb0a8', needs: '#ffe64a', shadow: '#01090d', names: '#0d2c35', says: '#2f4f55', ui: 'Outfit',
  term: { background: '#04141a', foreground: '#e9f3ee', cursor: '#ffc9a6', selectionBackground: '#1f5560', black: '#0b242c', red: '#ff7b80', green: '#7fd9a8', yellow: '#f3dc7a', blue: '#8fb4ff', magenta: '#d3a4ff', cyan: '#7fdcdc', white: '#dbe8e4', brightBlack: '#8aa5a8', brightRed: '#ffa3a5', brightGreen: '#a8efc6', brightYellow: '#fff0a6', brightBlue: '#b5cdff', brightMagenta: '#e5c8ff', brightCyan: '#b0f2ef', brightWhite: '#ffffff' },
};

// ---- light ----

const shine = (g, f) => { const was = g.globalCompositeOperation; g.globalCompositeOperation = 'lighter'; f(); g.globalCompositeOperation = was; };
const oval = (g, x, y, a, b, turn = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(.1, a), Math.max(.1, b), turn, 0, TAU); };
// A soft spot, as wide as a and as high as b.
function soft(g, x, y, a, b, c, al, hard = .3) {
  if (a < .5 || b < .3) return;
  g.save(); g.translate(x, y); g.scale(1, b / a);
  const q = g.createRadialGradient(0, 0, 0, 0, 0, a); q.addColorStop(0, rgba(c, al)); q.addColorStop(hard, rgba(c, al * .5)); q.addColorStop(.7, rgba(c, al * .12)); q.addColorStop(1, rgba(c, 0));
  g.fillStyle = q; g.fillRect(-a, -a, 2 * a, 2 * a); g.restore();
}
// The same light inside a shape that is already on the canvas as a path. Cheaper than cutting it out.
function fillSoft(g, x, y, a, b, c, al, hard) {
  g.save(); g.translate(x, y); g.scale(1, b / a); const q = g.createRadialGradient(0, 0, 0, 0, 0, a); q.addColorStop(0, rgba(c, al)); q.addColorStop(hard, rgba(c, al * .5)); q.addColorStop(.7, rgba(c, al * .12)); q.addColorStop(1, rgba(c, 0)); g.fillStyle = q; g.fill(); g.restore();
}
const pool = (h, x, y, z, r, c, a) => { const e = h.pr(x, y, z); shine(h.g, () => soft(h.g, e[0], e[1], r * e[2], r * e[2] * h.sp, c, a)); };
const glow = (g, x, y, r, c, a) => shine(g, () => soft(g, x, y, r, r, c, a));
// What is round: cold light from far above on the left, and a little of the warm deck from below.
function round(g, r, c, a, lx = -.42, ly = -.52, warm = .16) {
  const q = g.createRadialGradient(r * lx, r * ly, r * .05, r * lx * .3, r * ly * .3, r * 1.25), b = tone(c, .3);
  q.addColorStop(0, rgba(mix(tone(c, 1.45), COLD, .2), a)); q.addColorStop(.32, rgba(c, a)); q.addColorStop(.74, rgba(mix(tone(c, .5), NIGHT, .25), a)); q.addColorStop(1, rgba(mix(b, WARM, warm), a));
  return q;
}
function ball(g, x, y, r, c, a = 1) { g.save(); g.translate(x, y); oval(g, 0, 0, r, r); g.fillStyle = round(g, r, c, a); g.fill(); g.restore(); }
// A long round body: half as long as a, half as thick as b, pointing along u. Gives its place on the screen.
function pill(h, x, y, z, u, a, b, c, al = 1, warm) {
  const g = h.g, e = h.pr(x, y, z), n = h.pr(x + u[0] * 10, y + u[1] * 10, z + u[2] * 10), dx = (n[0] - e[0]) / 10 / e[2], dy = (n[1] - e[1]) / 10 / e[2], f = Math.min(1, dx * dx + dy * dy), turn = Math.atan2(dy, dx), A = Math.sqrt(a * a * f + b * b * (1 - f)) * e[2], B = b * e[2];
  g.save(); g.translate(e[0], e[1]); g.rotate(turn); g.scale(A / B, 1);
  const lx = -.42 * Math.cos(turn) - .52 * Math.sin(turn), ly = .42 * Math.sin(turn) - .52 * Math.cos(turn);
  oval(g, 0, 0, B, B); g.fillStyle = round(g, B, c, al, lx, ly, warm); g.fill(); g.restore();
  return { x: e[0], y: e[1], k: e[2], turn, A, B };
}
const deep = (h, x, z) => x * h.sy + z * h.cy;                // how far back, for what stands in front of what
const front = h => [Math.PI - Math.asin(h.sy), TAU - Math.asin(h.sy)];

// ---- stations ----

// A round wall with lit windows, and its roof.
function drum(h, x, y, z, r, high, c, on, n = 0, size = 7, roof = c) {
  const g = h.g, [a0, a1] = front(h), m = { x, z }, low = h.ring(m, r, y, a0, a1, 30), up = h.ring(m, r, y + high, a0, a1, 30), l = low[0][0], w = low[30][0];
  const q = g.createLinearGradient(l, 0, w, 0); q.addColorStop(0, rgba(tone(c, .72), 1)); q.addColorStop(.24, rgba(tone(c, 1.12), 1)); q.addColorStop(.55, rgba(tone(c, .66), 1)); q.addColorStop(1, rgba(tone(c, .3), 1));
  path(g, [...low, ...up.reverse()]); g.fillStyle = q; g.fill();
  const back = h.ring(m, r, y + high), t = g.createLinearGradient(l, 0, w, 0); t.addColorStop(0, rgba(tone(roof, 1.16), 1)); t.addColorStop(1, rgba(tone(roof, .6), 1)); path(g, back); g.fillStyle = t; g.fill(); g.strokeStyle = rgba(tone(c, 1.4), .55); g.lineWidth = 1; g.stroke();
  if (on && size >= 8) shine(g, () => { const mid = h.ring(m, r, y + high / 2, a0 + .1, a1 - .1, 30); for (const [w, a] of [[46, .07], [30, .1], [17, .16]]) h.line(mid, WARM, a, w * mid[15][2]); });          // the light of all its portholes together
  const eyes = []; for (let i = 0; i < n; i++) { const a = i * TAU / n + .13, nx = Math.cos(a), nz = Math.sin(a), f = -deep(h, nx, nz); if (f > .12) { const e = h.pr(x + r * nx, y + high / 2, z + r * nz); eyes.push([e[0], e[1], size * e[2] * f, size * e[2] * h.cp]); } }
  const all = (more, down, wide, tall, c) => { g.beginPath(); for (const [a, b, w, v] of eyes) { const A = w * wide + more, B = v * tall + more; g.moveTo(a + A, b + v * down); g.ellipse(a, b + v * down, A, B, 0, 0, TAU); } g.fillStyle = c; g.fill(); };
  if (!eyes.length) return;
  all(1.3, 0, 1, 1, rgba(tone(STEEL, on ? .5 : .35), 1)); if (!on) return all(0, 0, 1, 1, '#071a20');
  if (size < 8) shine(g, () => { all(0, 0, 2.4, 2.4, rgba(WARM, .09)); all(0, 0, 1.7, 1.7, rgba(WARM, .16)); });
  all(0, 0, 1, 1, 'rgb(255,214,176)'); all(0, .35, .8, .5, 'rgba(255,170,112,.8)');
}
// Half a ball of glass with a garden in it.
function dome(h, x, y, z, r, on, garden, t) {
  const g = h.g, e = h.pr(x, y, z), rr = r * e[2], lie = rr * h.sp, cup = () => { g.beginPath(); g.ellipse(e[0], e[1], rr, rr, 0, Math.PI, TAU); g.ellipse(e[0], e[1], rr, lie, 0, 0, Math.PI); g.closePath(); };
  if (on) glow(g, e[0], e[1] - rr * .25, rr * 2.1, WARM, .5);
  cup(); g.fillStyle = on ? '#2a2a26' : '#0a1b21'; g.fill();
  if (on) {
    cup(); fillSoft(g, e[0], e[1] + lie * .1, rr * 1.25, rr * 1.1, [255, 190, 136], 1, .45);
    const s = 'garden' + garden;
    for (let i = 0; i < 9; i++) {
      const a = rnd(s + i) * TAU, d = r * .72 * Math.sqrt(rnd(s + 'd' + i)), p = h.pr(x + d * Math.cos(a), y, z + d * Math.sin(a)), tall = r * (.26 + .34 * rnd(s + 'h' + i)) * p[2] * h.cp, w = tall * .5, c = mix([38, 86, 62], [92, 122, 66], rnd(s + 'c' + i));
      g.strokeStyle = 'rgba(58,40,30,.9)'; g.lineWidth = Math.max(1, 2.4 * p[2]); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0], p[1] - tall * .6); g.stroke();
      for (let j = 0; j < 3; j++) { oval(g, p[0] + (j - 1) * w * .5, p[1] - tall * (j === 1 ? .95 : .7), w * .55, w * .5); g.fillStyle = rgba(tone(c, j === 0 ? 1.2 : j === 1 ? 1.05 : .75), 1); g.fill(); }
    }
  }
  // the glass: ribs, the cold light above on the left, and a thin bright edge
  g.lineWidth = Math.max(.8, 1.7 * e[2]); g.strokeStyle = on ? 'rgba(46,60,60,.85)' : 'rgba(70,92,96,.7)'; g.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + .2, near = deep(h, Math.cos(a), Math.sin(a)) < .25; if (!near) continue; for (let j = 0; j <= 9; j++) { const u = j / 9 * Math.PI / 2, p = h.pr(x + r * Math.cos(u) * Math.cos(a), y + r * Math.sin(u), z + r * Math.cos(u) * Math.sin(a)); j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } }
  const [a0, a1] = front(h); h.ring({ x, z }, r * .8, y + r * .6, a0, a1, 24).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
  cup(); const q = g.createLinearGradient(e[0] - rr, e[1] - rr, e[0] + rr * .7, e[1] + lie); q.addColorStop(0, rgba(COLD, on ? .78 : .4)); q.addColorStop(.3, rgba(COLD, on ? .2 : .1)); q.addColorStop(.42, rgba(COLD, .03)); q.addColorStop(.7, rgba(NIGHT, .12)); q.addColorStop(1, rgba(NIGHT, .5)); g.fillStyle = q; g.fill();
  g.strokeStyle = rgba(mix(COLD, [255, 255, 255], on ? .45 : 0), on ? .95 : .45); g.lineWidth = Math.max(1.2, 3 * e[2]); g.stroke();
  g.lineCap = 'round'; for (const [a, b, r1, w, v] of [[1.13, 1.42, .84, 5, .85], [1.47, 1.53, .84, 5, .7], [1.2, 1.36, .7, 2.4, .5]]) { g.beginPath(); g.arc(e[0], e[1], rr * r1, Math.PI * a, Math.PI * b); g.strokeStyle = `rgba(240,255,250,${on ? v : v * .4})`; g.lineWidth = Math.max(1, w * e[2]); g.stroke(); }
}
function mast(h, x, y, z, high, on, t) {
  const g = h.g, a = h.pr(x, y, z), b = h.pr(x, y + high, z); h.line([a, b], tone(STEEL, 1.1), 1, Math.max(1, 3 * a[2]));
  const beat = on ? .55 + .45 * Math.sin(t * 1.4 + x) : .5 + .5 * Math.sin(t * 2.4), c = on ? COLD : RED; glow(g, b[0], b[1], 34 * b[2], c, .9 * beat); oval(g, b[0], b[1], 3.4 * b[2], 3.4 * b[2]); g.fillStyle = rgba(mix(c, [255, 255, 255], .5 * beat), 1); g.fill();
}
const HOUSES = [
  (h, m, on, t) => { drum(h, m.x, 0, m.z, 92, 16, STEEL, on, 0); dome(h, m.x, 16, m.z, 84, on, 'a', t); },
  (h, m, on, t) => {                                                   // a house like a starfish: long rooms around a ball
    const rooms = Array.from({ length: 5 }, (_, i) => i * TAU / 5 + .32).sort((a, b) => deep(h, Math.cos(b), Math.sin(b)) - deep(h, Math.cos(a), Math.sin(a)));
    const one = a => {
      const u = [Math.cos(a), 0, Math.sin(a)], c = [214, 118, 74]; pill(h, m.x + 62 * u[0], 24, m.z + 62 * u[2], u, 42, 23, on ? c : tone(mix(c, STEEL, .6), .5));
      for (const s of [-1, 1]) for (const d of [48, 72]) { const nx = -u[2] * s, nz = u[0] * s, f = -deep(h, nx, nz); if (f < .2) continue; const e = h.pr(m.x + d * u[0] + 20 * nx, 29, m.z + d * u[2] + 20 * nz); if (on) glow(h.g, e[0], e[1], 22 * e[2], WARM, .5); oval(h.g, e[0], e[1], 6.4 * e[2] * Math.max(.45, f), 6 * e[2]); h.g.fillStyle = on ? '#ffd8b2' : '#071a20'; h.g.fill(); }
    };
    rooms.filter(a => deep(h, Math.cos(a), Math.sin(a)) >= 0).forEach(one); dome(h, m.x, 18, m.z, 44, on, 'b', t); rooms.filter(a => deep(h, Math.cos(a), Math.sin(a)) < 0).forEach(one);
  },
  (h, m, on, t) => { drum(h, m.x, 0, m.z, 82, 34, PAINT, on, 14, 7.5, STEEL); drum(h, m.x, 34, m.z, 58, 30, [204, 112, 72], on, 11, 6.5, STEEL); dome(h, m.x, 64, m.z, 42, on, 'c', t); },
];

// Arms of something large that came up out of the dark, and holds on.
function arms(h, m, t) {
  for (let i = 0; i < 4; i++) {
    const a0 = [2.5, .55, 4.05, 5.35][i], way = i % 2 ? 1 : -1, n = 34, pts = [];
    for (let j = 0; j <= n; j++) {
      const u = j / n, a = a0 + way * (1.35 * Math.max(0, u - .22) ** 1.1 * 1.9 + .06 * Math.sin(t * .5 + i + u * 5)), r = u < .22 ? R * (1.34 - .34 * u / .22) : R * (1 - .5 * Math.sin(Math.min(1, (u - .22) / .78) * 1.5)), y = u < .22 ? FLOOR + (24 - FLOOR) * Math.sin(u / .22 * Math.PI / 2) : 24 + (18 + 10 * Math.sin(t * .4 + i * 2)) * Math.sin((u - .22) * 7) * (.5 + u);
      const e = h.pr(m.x + r * Math.cos(a), Math.max(y, u < .2 ? FLOOR : 9), m.z + r * Math.sin(a)); pts.push([e[0], e[1], e[2] * (23 * (1 - u) ** .8 + 3)]);
    }
    limb(h.g, pts, [104, 58, 74], [198, 132, 140]);
    for (let j = 0; j < 3; j++) soft(h.g, pts[0][0] + (j - 1) * 15 * pts[0][2] / 26, pts[0][1] + 4, pts[0][2] * 2.6, pts[0][2] * 1.7, [22, 44, 48], .95, .75);
  }
}
// A body that gets thinner towards its end: points with their half width.
function edges(pts) { return pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }); }
function limb(g, pts, c, cup) {
  const n = edges(pts), side = (s, w = 1) => pts.map((p, i) => [p[0] + s * n[i][0] * p[2] * w, p[1] + s * n[i][1] * p[2] * w]);
  path(g, [...side(1), ...side(-1).reverse()]); g.fillStyle = rgba(tone(c, .5), 1); g.fill(); g.strokeStyle = 'rgba(2,10,14,.8)'; g.lineWidth = 2; g.stroke();
  const lightUp = pts.map((p, i) => { const s = n[i][0] * -.4 + n[i][1] * -.6 > 0 ? 1 : -1; return [p[0] + s * n[i][0] * p[2] * .35, p[1] + s * n[i][1] * p[2] * .35]; });
  g.lineCap = 'round'; for (let i = 1; i < pts.length; i++) { g.strokeStyle = rgba(c, .9); g.lineWidth = pts[i][2] * .95; g.beginPath(); g.moveTo(...lightUp[i - 1]); g.lineTo(...lightUp[i]); g.stroke(); }
  g.fillStyle = rgba(cup, .8); for (let i = 5; i < pts.length - 1; i += 1) { const s = n[i][1] > 0 ? 1 : -1, w = pts[i][2]; oval(g, pts[i][0] + s * n[i][0] * w * .62, pts[i][1] + s * n[i][1] * w * .62, w * .24, w * .2); g.fill(); }
}

// ---- who lives here ----

// A submersible: a round hull, a ball of glass in front, two motors and a lamp.
function sub(h, x, y, z, u, S, t, o) {
  const g = h.g, a = o.a, side = [-u[2], 0, u[0]], at = (f, up, s) => [x + (f * u[0] + s * side[0]) * S, y + (up + f * (u[1] || 0)) * S, z + (f * u[2] + s * side[2]) * S], c = mix(C.claude, [70, 88, 92], o.gray || 0), white = mix(PAINT, [70, 88, 92], o.gray || 0), dir = [u[0], u[1] || 0, u[2]];
  const parts = [
    [at(-25, 0, 0), p => { const e = h.pr(...p), n = h.pr(p[0] + side[0] * 10 * S, p[1], p[2] + side[2] * 10 * S), w = Math.max(1.5, Math.abs(n[0] - e[0])), r = 10 * S * e[2]; oval(g, e[0], e[1], w, r); g.fillStyle = o.busy ? `rgba(196,222,218,${.42 * a})` : `rgba(14,32,38,${.8 * a})`; g.fill(); for (let i = 0; i < 4; i++) { const q = t * (o.busy ? 14 : .4) + i * TAU / 4; h.line([e, [e[0] + w * Math.cos(q), e[1] + r * Math.sin(q)]], [150, 164, 160], a, Math.max(1.2, 3 * S * e[2])); } oval(g, e[0], e[1], w, r); g.strokeStyle = rgba(white, a); g.lineWidth = Math.max(1.2, 3 * S * e[2]); g.stroke(); }],
    [at(-16, 0, 0), p => pill(h, ...p, dir, 13 * S, 8 * S, tone(c, .8), a)],
    [at(-19, 8, 0), p => { const f = h.pr(...at(-10, 9, 0)), b = h.pr(...at(-25, 9, 0)), q = h.pr(...at(-26, 22, 0)), r = h.pr(...at(-20, 21, 0)); fill(g, [f, b, q, r], mix(c, [255, 255, 255], .12), a); }],
    ...[-1, 1].map(s => [at(-3, -7, 15 * s), p => { pill(h, ...p, dir, 13 * S, 5 * S, white, a); }]),
    [at(0, 0, 0), p => { const e = pill(h, ...p, dir, 24 * S, 14.5 * S, c, a); g.save(); g.translate(e.x, e.y); g.rotate(e.turn); g.beginPath(); g.ellipse(0, 0, e.A, e.B, 0, 1.752, 1.918); g.ellipse(0, 0, e.A, e.B, 0, -1.918, -1.752); g.closePath(); g.fillStyle = rgba(white, .85 * a); g.fill(); g.restore(); }],
    [at(1, 14, 0), p => { pill(h, ...p, [0, 1, 0], 8 * S, 6.5 * S, white, a); const e = h.pr(p[0], p[1] + 8 * S, p[2]); oval(g, e[0], e[1], 5 * S * e[2], 3 * S * e[2]); g.fillStyle = rgba(tone(c, .75), a); g.fill(); }],
    [at(17, 1, 0), p => {
      const e = h.pr(...p), r = 12.5 * S * e[2]; if (o.lit) glow(g, e[0], e[1], r * 2.6, LAMP, .5 * a);
      g.save(); g.translate(e[0], e[1]); oval(g, 0, 0, r, r); const q = g.createRadialGradient(r * .1, r * .25, 0, 0, 0, r); if (o.lit) { q.addColorStop(0, rgba([255, 232, 208], a)); q.addColorStop(.6, rgba([240, 160, 108], a)); q.addColorStop(1, rgba([92, 60, 52], a)); } else { q.addColorStop(0, rgba([44, 74, 82], a)); q.addColorStop(1, rgba([12, 30, 38], a)); }
      g.fillStyle = q; g.fill(); g.strokeStyle = rgba(white, a); g.lineWidth = Math.max(1, 2.4 * S * e[2]); g.stroke();
      if (o.lit) { oval(g, 0, r * .42, r * .42, r * .4); g.fillStyle = rgba([70, 40, 40], .85 * a); g.fill(); oval(g, 0, -r * .06, r * .24, r * .25); g.fill(); }
      oval(g, -r * .38, -r * .42, r * .26, r * .15, -.7); g.fillStyle = `rgba(255,255,255,${.85 * a})`; g.fill(); g.restore();
    }],
    [at(20, -13, 0), p => { const e = h.pr(...p); oval(g, e[0], e[1], 3.6 * S * e[2], 3.2 * S * e[2]); g.fillStyle = rgba(o.lamp ? [255, 246, 234] : [60, 80, 84], a); g.fill(); if (o.lamp) glow(g, e[0], e[1], 16 * S * e[2], LAMP, .95 * a); }],
  ];
  if (S < .6) parts.splice(1, 4), parts.splice(-3, 1);
  parts.sort((p, q) => deep(h, q[0][0], q[0][2]) - q[0][1] * .02 - deep(h, p[0][0], p[0][2]) + p[0][1] * .02).forEach(([p, f]) => f(p));
}
// Light that falls out of a lamp onto the ground, and gets weaker on its way.
function cone(h, from, to, r, c, a, end = .08) {
  const g = h.g, e = h.pr(...from), q = h.pr(...to), rx = r * q[2], ry = rx * h.sp, l = Math.hypot(q[0] - e[0], q[1] - e[1]) || 1, nx = -(q[1] - e[1]) / l, ny = (q[0] - e[0]) / l, w = Math.hypot(rx * nx, ry * ny);
  shine(g, () => { const f = g.createLinearGradient(e[0], e[1], q[0], q[1]); f.addColorStop(0, rgba(c, a)); f.addColorStop(.35, rgba(c, a * .4)); f.addColorStop(1, rgba(c, a * end)); path(g, [[e[0] + nx, e[1] + ny], [q[0] + nx * w, q[1] + ny * w], [q[0] - nx * w, q[1] - ny * w], [e[0] - nx, e[1] - ny]]); g.fillStyle = f; g.fill(); if (end) soft(g, q[0], q[1], rx * 1.5, ry * 1.5, c, a * .8, .5); });
}
// A jellyfish: a bell that breathes, four bright loops in it, frills and long threads.
function jelly(h, x, y, z, S, t, o) {
  const g = h.g, e = h.pr(x, y, z), k = e[2] * S, c = mix(C.codex, [120, 142, 146], o.gray || 0), beat = Math.sin(t * (o.busy ? 3.1 : .9) + o.w), squeeze = (o.busy ? .13 : .05) * beat, w = 23 * k * (1 + squeeze), high = 21 * k * (1 - squeeze * .8), foot = 5 * k, a = o.a, X = e[0], Y = e[1], limp = o.limp;
  glow(g, X, Y, 58 * k, c, (o.gray > .8 ? .15 : .62) * a);
  g.lineCap = 'round';
  const hang = (n, long, at, wide, c0, a0) => {                             // all threads in one stroke, all frills in another
    g.beginPath(); for (let i = 0; i < n; i++) for (let j = 0; j <= 9; j++) { const [q, r] = at(i, j / 9); j ? g.lineTo(q, r) : g.moveTo(q, r); }
    const f = g.createLinearGradient(0, Y, 0, Y + long); f.addColorStop(0, rgba(c0, a0 * a)); f.addColorStop(.45, rgba(c0, a0 * a * .55)); f.addColorStop(1, rgba(c0, 0)); g.strokeStyle = f; g.lineWidth = wide; g.stroke();
  };
  const slow = o.busy ? 2.6 : .8, short = limp ? .45 : 1;
  hang(k < .3 ? 6 : 11, 68 * k * short, (i, v) => { const u = i / (k < .3 ? 5 : 10) * 2 - 1; return [X + u * w * .86 * (1 - .35 * v) + (3 + 5 * v) * k * Math.sin(t * slow - v * 4.4 + i * .9 + o.w) + (limp ? u * v * 26 * k : 0), Y + foot + (44 + 26 * rnd('l' + i)) * k * short * v]; }, Math.max(.8, 1.5 * k), tone(c, 1.35), .95);
  hang(4, 32 * k * short, (i, v) => [X + (i - 1.5) / 2.2 * w * .7 + 4.4 * k * Math.sin(v * 9 - t * (o.busy ? 3 : 1) + i) * (.4 + v), Y + 32 * k * short * v], Math.max(1.2, 4 * k), [240, 226, 255], .8);
  const bell = () => { g.beginPath(); g.moveTo(X - w, Y + foot * .4); g.bezierCurveTo(X - w * 1.04, Y - high * .75, X - w * .56, Y - high * 1.12, X, Y - high * 1.12); g.bezierCurveTo(X + w * .56, Y - high * 1.12, X + w * 1.04, Y - high * .75, X + w, Y + foot * .4); for (let i = 0; i < 6; i++) { const q = X + w - (i + 1) * w / 3; g.quadraticCurveTo(q + w / 6, Y + foot * (i % 2 ? 1.5 : 1.7), q, Y + foot * .5); } g.closePath(); };
  bell(); const q = g.createRadialGradient(X - w * .3, Y - high * .6, 0, X, Y - high * .2, w * 1.2); q.addColorStop(0, rgba(mix(c, [255, 255, 255], .62), .92 * a)); q.addColorStop(.45, rgba(c, .8 * a)); q.addColorStop(.85, rgba(tone(c, .62), .82 * a)); q.addColorStop(1, rgba(tone(c, .9), .9 * a)); g.fillStyle = q; g.fill();
  if (k > .3) shine(g, () => { for (let i = 0; i < 4; i++) { const u = (i - 1.5) / 1.5, v = o.busy ? .5 + .5 * Math.sin(t * 3.1 + i * 1.5) : .3; soft(g, X + u * w * .46, Y - high * (.44 - .1 * Math.abs(u)), w * .24, high * .34, [255, 206, 250], (.3 + .7 * v) * a, .5); } });
  bell(); g.strokeStyle = rgba(mix(c, [255, 255, 255], .6), .95 * a); g.lineWidth = Math.max(.9, 1.3 * k); g.stroke();
  oval(g, X - w * .42, Y - high * .74, w * .26, high * .11, -.62); g.fillStyle = `rgba(255,255,255,${.75 * a})`; g.fill();
  if (o.busy && k > .5) for (let i = 0; i < 9; i++) { const u = i / 8 * 2 - 1, v = .5 + .5 * Math.sin(t * 5 - i * .9); g.fillStyle = rgba([255, 240, 255], v * a); oval(g, X + u * w * .94, Y + foot * .4, 1.5 * k + .3, 1.5 * k + .3); g.fill(); }
}
function bubbles(h, x, y, z, t, s, n, high, a) {
  const g = h.g; g.lineWidth = 1;
  for (let i = 0; i < n; i++) { const u = (t * (.16 + .1 * rnd(s + i)) + rnd(s + 'u' + i)) % 1, e = h.pr(x + 9 * Math.sin(u * 9 + i * 2) * u, y + high * u, z), r = (1.6 + 4.2 * rnd(s + 'r' + i)) * (.6 + .7 * u) * e[2]; oval(g, e[0], e[1], r, r); g.strokeStyle = `rgba(206,240,236,${a * (1 - u) * Math.min(1, u * 8)})`; g.stroke(); g.fillStyle = `rgba(255,255,255,${.7 * a * (1 - u)})`; g.fillRect(e[0] - r * .5, e[1] - r * .55, 1.2, 1.2); }
}
// What swims around the stations when something is wrong. You see that it is there, and not much more.
function beast(h, t, q) {
  const g = h.g, n = 40, head = -.86 + t * .045, pts = [], at = u => { const a = head - u * 1.05, r = 1 + .035 * Math.sin(u * 7 - t * .8); return h.pr(880 * q * r * Math.cos(a), FLOOR + 60 + 16 * Math.sin(u * 5 - t * .6), (60 + 715 * r * Math.sin(a)) * q); };
  for (let i = 0; i <= n; i++) { const u = i / n, e = at(u); pts.push([e[0], e[1], q * e[2] * (u < .22 ? 40 + 32 * Math.sin(u / .22 * Math.PI / 2) : 4 + 68 * Math.cos((u - .22) / .78 * Math.PI / 2) ** 1.25)]); }
  const w = edges(pts), off = (i, s, l, back = 0) => { const p = pts[i], b = pts[Math.min(n, i + back)]; return [b[0] + s * w[i][0] * p[2] * l, b[1] + s * w[i][1] * p[2] * l]; }, a = pts.map((_, i) => off(i, 1, 1)), b = pts.map((_, i) => off(i, -1, 1)).reverse();
  const [x0, y0, r0] = pts[0], d = Math.atan2(y0 - pts[2][1], x0 - pts[2][0]), snout = Array.from({ length: 9 }, (_, i) => { const v = d + (i / 8 - .5) * Math.PI; return [x0 + r0 * 1.25 * Math.cos(v) * (.8 + .2 * Math.cos(v - d)), y0 + r0 * Math.sin(v) * (.8 + .2 * Math.cos(v - d))]; });
  if (Math.hypot(snout[0][0] - a[0][0], snout[0][1] - a[0][1]) < Math.hypot(snout[8][0] - a[0][0], snout[8][1] - a[0][1])) snout.reverse();
  const shape = [...snout, ...a, ...b];
  g.save(); g.translate(30 * q, 40 * q); path(g, shape); g.fillStyle = 'rgba(1,8,11,.28)'; g.fill(); g.restore();
  for (const s of [-1, 1]) {
    for (const [i, long, back, end] of [[10, 2.7, 7, 6], [38, 15, 2, 0]]) { const p = pts[i], tip = off(i, s, long, back), c1 = off(i, s, long * .62), z = end ? off(i + end, s, .8) : [pts[37][0], pts[37][1]]; g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(c1[0], c1[1], tip[0], tip[1]); const c2 = off(i, s, long * .45, back + 1); g.quadraticCurveTo(c2[0], c2[1], z[0], z[1]); g.closePath(); g.fillStyle = 'rgba(6,24,31,.96)'; g.fill(); g.strokeStyle = 'rgba(118,176,176,.28)'; g.lineWidth = 1.2; g.stroke(); }
  }
  path(g, shape); g.fillStyle = 'rgba(5,21,27,.96)'; g.fill();
  const up = a[n / 2][1] < b[n / 2][1] ? a : b; h.line(up, [128, 188, 186], .45, 1.5);
  shine(g, () => { for (let i = 2; i < n - 3; i++) for (const s of [-1, 1]) { const o = off(i, s, .56), v = .26 + .34 * Math.max(0, Math.sin(i * .55 + t * 1.3)); oval(g, o[0], o[1], 3.6 * q, 3.6 * q); g.fillStyle = rgba([120, 226, 206], v * .35); g.fill(); oval(g, o[0], o[1], 1.8 * q, 1.8 * q); g.fill(); } });
  for (const s of [-1, 1]) { const [x, y] = off(0, s, .74); glow(g, x, y, 24 * q, [190, 240, 214], .85); oval(g, x, y, 3.2 * q, 3.2 * q); g.fillStyle = '#eafff2'; g.fill(); }
}

// The bones of a whale, long since eaten.
function bones(h, q) {
  const g = h.g, x0 = -30 * q, z0 = 520 * q, a = .22, u = [Math.cos(a), Math.sin(a)], at = (f, y, s) => h.pr(x0 + (f * u[0] - s * u[1]) * q, FLOOR + y * q, z0 + (f * u[1] + s * u[0]) * q), k = h.pr(x0, 0, z0)[2] * q;
  const e = at(0, 0, 0); soft(g, e[0], e[1], 260 * k, 90 * k, [0, 8, 10], .5, .5);
  for (let i = 0; i < 17; i++) { const e1 = at(-150 + i * 22, 12, 0); oval(g, e1[0], e1[1], 8.5 * k * (1 - i * .03), 6.5 * k * (1 - i * .03)); g.fillStyle = rgba(tone(BONE, i % 2 ? .66 : .78), 1); g.fill(); }
  for (const s of [1, -1]) for (let i = 0; i < 9; i++) { const f = -128 + i * 22, l = 62 * Math.sin(.75 + i * .24), p = Array.from({ length: 9 }, (_, j) => { const v = j / 8 * 2.35; return at(f - 8 * v, 12 + l * Math.sin(v) * .95, s * l * (1 - Math.cos(v)) * .62); }); h.line(p, tone(BONE, .3), 1, 6.4 * k); h.line(p, tone(BONE, s > 0 ? .62 : .86), 1, 4.2 * k); }
  fill(g, [at(-160, 8, 26), at(-160, 26, 0), at(-160, 8, -26), at(-232, 6, -17), at(-292, 4, 0), at(-232, 6, 17)], tone(BONE, .78)); const o = at(-186, 16, -14); oval(g, o[0], o[1], 6.5 * k, 5 * k); g.fillStyle = '#0a2027'; g.fill(); h.line([at(-292, 4, 0), at(-190, 22, 0)], tone(BONE, 1.1), .8, 1.6);
}
// Chimneys of stone, hot from below.
function vent(h, x, z, t, s, q) {
  const g = h.g, base = h.pr(x, FLOOR, z); glow(g, base[0], base[1], 190 * q * base[2], [255, 116, 58], .3);
  for (let i = 0; i < 4; i++) {
    const cx = x + (i - 1.5) * 36 * q, cz = z + (i % 2 ? -18 : 16) * q, tall = (62 + 74 * rnd(s + i)) * q, a = h.pr(cx, FLOOR, cz), b = h.pr(cx + 6 * q, FLOOR + tall, cz), w = 25 * q * a[2], v = 9 * q * b[2], side = [];
    for (let j = 0; j <= 6; j++) { const f = j / 6, l = w + (v - w) * f ** .7; side.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, l * (.86 + .28 * rnd(s + i + j))]); }
    path(g, [...side.map(p => [p[0] - p[2], p[1]]), ...side.map(p => [p[0] + p[2], p[1]]).reverse()]); const f = g.createLinearGradient(a[0] - w, 0, a[0] + w, 0); f.addColorStop(0, '#5d6a62'); f.addColorStop(.4, '#37433f'); f.addColorStop(1, '#0c181b'); g.fillStyle = f; g.fill();
    oval(g, b[0], b[1], v * 1.05, v * .55); g.fillStyle = '#ff8a4c'; g.fill(); glow(g, b[0], b[1], 40 * q * b[2], [255, 110, 50], .9);
    for (let j = 0; j < 5; j++) { const u = (t * .09 + j / 5 + rnd(s + i)) % 1, e = h.pr(cx + 6 * q + 70 * u * u * q + 8 * Math.sin(u * 8 + j), FLOOR + tall + 230 * u * q, cz), r = (11 + 52 * u) * q * e[2]; soft(g, e[0], e[1], r, r, u < .12 ? [150, 82, 50] : [20, 30, 32], .72 * (1 - u) * Math.min(1, u * 9), .5); }
  }
}
// A question: a lamp that turns and a flare that climbs. Nothing else down here is yellow.
function flare(h, p, e, t, w) {
  const g = h.g, k = e[2]; pool(h, p[0], 0, p[2], 120, C.ask, .6);
  for (const o of [0, Math.PI]) { const a = t * .9 + w + o, l = 150, s = .3, m = h.pr(p[0] + l * Math.cos(a), p[1] - 14, p[2] + l * Math.sin(a)), b = h.pr(p[0] + l * Math.cos(a + s), p[1] - 14, p[2] + l * Math.sin(a + s)), c = h.pr(p[0] + l * Math.cos(a - s), p[1] - 14, p[2] + l * Math.sin(a - s)); shine(g, () => { const f = g.createRadialGradient(e[0], e[1], 0, e[0], e[1], Math.max(30, Math.hypot(m[0] - e[0], m[1] - e[1]))); f.addColorStop(0, rgba(C.ask, .85)); f.addColorStop(.5, rgba(C.ask, .3)); f.addColorStop(1, rgba(C.ask, 0)); path(g, [e, b, c]); g.fillStyle = f; g.fill(); }); }
  glow(g, e[0], e[1], 80 * k, C.ask, .6);
  const u = (t * .16 + w) % 1, high = 60 + 270 * u, at = v => h.pr(p[0] + 7 * Math.sin(v * .045 + w) * v / 200, p[1] + v, p[2]), top = at(high), pts = Array.from({ length: 22 }, (_, i) => at(high * i / 21));
  const f = g.createLinearGradient(0, e[1], 0, top[1]); f.addColorStop(0, rgba(C.ask, .15)); f.addColorStop(1, rgba(C.ask, .95)); g.lineWidth = 2.6; g.strokeStyle = f; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke();
  glow(g, top[0], top[1], 74 * k, C.ask, Math.min(.95, .15 + u * 4)); oval(g, top[0], top[1], 5.5 * k, 5.5 * k); g.fillStyle = '#fffbe0'; g.fill();
  for (let i = 0; i < 6; i++) { const v = (t * .8 + i / 6) % 1, x = top[0] + (rnd('f' + i) - .5) * 34 * k * v, y = top[1] + 44 * k * v; g.fillStyle = rgba(C.ask, 1 - v); g.fillRect(x, y, 2, 2); }
}

const lots = new Map();                                         // which house stands where: the first machine gets the first one, and so on
const abyss = {
  ground(t) {
    const g = this.g, q = this.far / 1500; this.lights = this.lit || []; this.lit = []; this.dark = new Set();
    // ripples in the sand
    g.lineCap = 'round';
    g.beginPath();
    for (let i = 0; i < 20; i++) for (let l = 0; l < 3; l++) {
      const x = (rnd('rx' + i) - .5) * 2300 * q, z = ((rnd('rz' + i) - .42) * 1650 + l * 24) * q, w = (70 + 90 * rnd('rw' + i)) * (1 - .16 * Math.abs(l - 1)), p = [0, 1, 2, 3, 4, 5, 6].map(j => this.pr(x + (j / 6 - .5) * w * 2 + l * 7, FLOOR, z + 7 * Math.sin(j * 1.07 + i + l * .2)));
      g.moveTo(p[0][0], p[0][1]); for (let j = 1; j < 6; j++) g.quadraticCurveTo(p[j][0], p[j][1], (p[j][0] + p[j + 1][0]) / 2, (p[j][1] + p[j + 1][1]) / 2);
    }
    g.strokeStyle = 'rgba(2,16,20,.16)'; g.lineWidth = 2.6; g.stroke(); g.save(); g.translate(0, 1.7); g.strokeStyle = 'rgba(168,204,190,.1)'; g.lineWidth = 1.4; g.stroke(); g.restore();
    // boulders and what grows on them
    for (let i = 0; i < 30; i++) {
      const a = rnd('ba' + i) * TAU, d = 560 + 620 * rnd('bd' + i), x = d * Math.cos(a) * 1.25 * q, z = (d * Math.sin(a) * .92 + 60) * q, r = (16 + 40 * rnd('br' + i) ** 2) * q, e = this.pr(x, FLOOR, z);
      if (this.lights.some(m => Math.hypot(m.x - x, m.z - z) < R * 1.35)) continue;
      soft(g, e[0] + r * .4 * e[2], e[1] + r * .12 * e[2], r * 1.7 * e[2], r * .8 * e[2], [0, 8, 10], .75, .5);
      for (let j = 0; j < 3; j++) { const s = 'b' + i + j, v = r * (j ? .5 + .2 * rnd(s) : 1), n = 8, cx = e[0] + (j ? (j - 1.5) * 2.1 : 0) * r * .75 * e[2], cy = e[1] - v * .36 * e[2] + (j ? r * .22 * e[2] : 0), o = Array.from({ length: n }, (_, l) => { const b = l * TAU / n + rnd(s + 't') * 2, w = v * e[2] * (.82 + .3 * rnd(s + 'o' + l)); return [cx + w * Math.cos(b), cy + w * .66 * Math.sin(b)]; }); path(g, o); const f = g.createLinearGradient(cx - v * e[2] * .6, cy - v * e[2] * .7, cx + v * e[2] * .5, cy + v * e[2] * .6); f.addColorStop(0, rgba(tone(ROCK, 1.22), 1)); f.addColorStop(.45, rgba(tone(ROCK, .62), 1)); f.addColorStop(1, rgba(tone(ROCK, .26), 1)); g.fillStyle = f; g.fill(); }
      if (i % 3 === 0) for (let j = 0; j < 7; j++) { const x1 = e[0] + (rnd('w' + i + j) - .5) * 2 * r * e[2], y1 = e[1] - r * .5 * e[2] * rnd('v' + i + j), l = (12 + 20 * rnd('m' + i + j)) * q * e[2], b = 3 * Math.sin(t * .8 + i + j); this.line([[x1, y1], [x1 + b * .5, y1 - l]], [204, 216, 204], .75, 2.6 * e[2]); g.fillStyle = 'rgba(232,96,104,.95)'; oval(g, x1 + b * .6, y1 - l - 2 * e[2], 3 * e[2], 4 * e[2]); g.fill(); }
    }
    bones(this, q); vent(this, -900 * q, 700 * q, t, 'a', q); vent(this, 60 * q, 1010 * q, t, 'b', q);
    if (Math.abs(t - (this.fear ?? -9)) < 1) beast(this, t, q);
    // snow: what is left of the life far above. Near a lamp you see it better
    for (let i = 0; i < 190; i++) {
      const s = 's' + i, x = (rnd(s) - .5) * 2300 * q + 26 * Math.sin(t * .13 + i), z = (rnd(s + 'z') - .42) * 1500 * q, y = 420 - ((rnd(s + 'y') * 520 + t * (6 + 9 * rnd(s + 'v'))) % 520) + FLOOR + 90, e = this.pr(x, y, z), near = this.lights.reduce((a, m) => Math.max(a, 1 - Math.hypot(m.x - x, m.z - z, (y - 40) * 1.3) / 420), 0), big = i % 19 === 0;
      if (big) { soft(g, e[0], e[1], 9, 9, near > .2 ? LAMP : COLD, .2 + .2 * near, .6); continue; }
      g.fillStyle = near > .12 ? rgba(LAMP, .25 + .6 * near) : `rgba(178,214,208,${.16 + .3 * rnd(s + 'a')})`; const r = i % 5 ? 1.3 : 2.1; g.fillRect(e[0], e[1], r, r);
    }
  },
  // A cable on the sea floor. Light runs through it as long as somebody answers at the other end.
  road(a, b, up, t) {
    const g = this.g, d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], from = R * .98, to = d - R * .98, w = hash(Math.round(b.x) + 'c') * TAU, at = s => { const v = (s - from) / (to - from), o = 26 * Math.sin(v * Math.PI) * Math.sin(v * 8 + w); return this.pr(a.x + u[0] * s - u[1] * o, FLOOR + 5, a.z + u[1] * s + u[0] * o); };
    const run = (s0, s1) => { const p = Array.from({ length: 33 }, (_, i) => at(s0 + (s1 - s0) * i / 32)), k = p[16][2]; this.line(p.map(e => [e[0] + 3 * k, e[1] + 5 * k]), [0, 8, 11], .7, 13 * k); this.line(p, [22, 34, 38], 1, 11 * k); this.line(p.map(e => [e[0], e[1] - 2.2 * k]), up ? [120, 150, 150] : [84, 98, 100], .9, 2.6 * k); return p; };
    if (up) {
      const p = run(from, to); for (let i = 4; i < 32; i += 6) { const e = p[i]; oval(g, e[0], e[1], 9 * e[2], 6.5 * e[2]); g.fillStyle = rgba(tone(STEEL, .82), 1); g.fill(); }
      for (let i = 0; i < 6; i++) { const e = at(from + (to - from) * ((i / 6 + t * .09) % 1)); glow(g, e[0], e[1], 27 * e[2], LAMP, .95); oval(g, e[0], e[1], 3.4 * e[2], 3 * e[2]); g.fillStyle = '#fff3e6'; g.fill(); }
      return;
    }
    const cut = from + (to - from) * .5; run(from, cut - 26); run(cut + 30, to);
    for (const [s, o] of [[cut - 26, 1], [cut + 30, -1]]) { const e = at(s); for (let i = 0; i < 4; i++) { const f = at(s + o * (10 + 6 * i)); this.line([e, [f[0], f[1] - (i * 5 - 6) * e[2]]], [200, 128, 84], 1, 1.6); } }
    const e = at(cut - 18), v = Math.max(0, Math.sin(t * 5) * Math.sin(t * 1.7 + 2)); glow(g, e[0], e[1], (30 + 34 * v) * e[2], C.bad, .5 + .5 * v);
  },
  platform(m, machine, list, t) {
    const g = this.g, on = machine.up, D = 34, [a0, a1] = front(this), skin = on ? [124, 148, 150] : [46, 62, 66]; if (!lots.has(machine.id)) lots.set(machine.id, lots.size % HOUSES.length);
    on ? this.lit.push(m) : this.dark.add(machine.id);
    const under = this.pr(m.x, FLOOR, m.z); soft(g, under[0] + 16 * under[2], under[1] + 12 * under[2], R * 1.5 * under[2], R * 1.45 * under[2] * this.sp, [0, 7, 10], .85, .62);
    if (on) { pool(this, m.x, FLOOR, m.z - 40, R * 2.05, WARM, .42); }
    for (let i = 0; i < 6; i++) {                                         // legs with feet
      const a = i * TAU / 6 + .52, c = Math.cos(a), s = Math.sin(a), up = this.pr(m.x + R * .84 * c, -D + 4, m.z + R * .84 * s), low = this.pr(m.x + R * 1.12 * c, FLOOR + 5, m.z + R * 1.12 * s), k = low[2];
      soft(g, low[0], low[1] + 4 * k, 36 * k, 20 * k, [0, 6, 8], .8, .5); oval(g, low[0], low[1], 21 * k, 12 * k); g.fillStyle = rgba(tone(skin, .5), 1); g.fill(); oval(g, low[0] - 1, low[1] - 3 * k, 18 * k, 9.5 * k); g.fillStyle = rgba(tone(skin, .82), 1); g.fill();
      this.line([up, low], tone(skin, .4), 1, 13 * k); this.line([[up[0] - 2 * k, up[1]], [low[0] - 2 * k, low[1] - 3 * k]], tone(skin, .95), 1, 5 * k);
    }
    drum(this, m.x, -D, m.z, R, D, skin, on, 26, 8, tone(skin, .5));
    // the deck: bright near the house, dark at its edge
    const e = this.pr(m.x, 0, m.z), small = e[2] < .45, n = small ? 40 : 72, top = this.ring(m, R, 0, 0, TAU, n);          // from far away it needs fewer strokes
    if (on) { path(g, top); fillSoft(g, e[0], e[1], R * 1.12 * e[2], R * 1.12 * e[2] * this.sp, [255, 186, 130], .85, .55); }
    for (const [r, w, al] of [[.985, 2.4, .8], [.76, 1.2, .5], [.52, 1, .35]].slice(0, small ? 1 : 3)) this.line(this.ring(m, R * r, .5, 0, TAU, n), on ? [226, 226, 210] : [90, 108, 110], al * (on ? .8 : .5), w);
    g.beginPath(); for (let i = 0; i < 18; i++) { const a = i * TAU / 18, p = this.pr(m.x + R * .52 * Math.cos(a), .5, m.z + R * .52 * Math.sin(a)), q = this.pr(m.x + R * .985 * Math.cos(a), .5, m.z + R * .985 * Math.sin(a)); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.strokeStyle = 'rgba(6,20,25,.4)'; g.lineWidth = 1; g.stroke();
    HOUSES[lots.get(machine.id)](this, m, on, t); mast(this, m.x + 104, 0, m.z + 74, 96, on, t);
    // the rail in front
    g.beginPath(); for (const y of small ? [17] : [9, 17]) this.ring(m, R * .985, y, a0, a1, small ? 24 : 40).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); for (let i = 0; i <= 16; i += small ? 2 : 1) { const a = a0 + (a1 - a0) * i / 16, p = this.pr(m.x + R * .985 * Math.cos(a), 0, m.z + R * .985 * Math.sin(a)), q = this.pr(m.x + R * .985 * Math.cos(a), 17, m.z + R * .985 * Math.sin(a)); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.strokeStyle = on ? 'rgba(214,226,220,.55)' : 'rgba(96,116,118,.5)'; g.lineWidth = 1; g.stroke();
    if (!on) { for (let i = 0; i < 6; i++) { const a = i * 1.05 + t * .05, c = this.pr(m.x + 150 * Math.cos(a), 24, m.z + 120 * Math.sin(a)); soft(g, c[0], c[1], 120 * c[2], 74 * c[2], [38, 48, 46], .55, .5); } arms(this, m, t); }
    else bubbles(this, m.x - 120, 6, m.z + 96, t, 'p' + machine.id, 7, 210, .8);
  },
  // Where an agent swims: around its station, and the deeper the fuller its context is.
  place(s, m, i, n, t) {
    const inner = n > 9 && i % 3 === 2, want = (i + .5) / n * TAU + m.x * .002 + .4, full = s.window_size || (s.context > 200000 || /fable|opus-5|sonnet-5/.test(s.model || '') ? 1000000 : 200000), used = Math.min(1, (s.context || 0) / full) || 0;
    let a = this.turn.get(s.key); a = a === undefined ? want : a + (want - a) * .06; this.turn.set(s.key, a);
    const w = hash(s.key) * TAU, r = R * (inner ? .46 : .8), q = a + .05 * Math.sin(t * .35 + w); (this.course ||= new Map()).set(s.key, q);
    const y = s.state === 'failed' ? 15 : (inner ? 172 - 40 * used : 142 - 92 * used) + (busy(s) ? 6 : 3) * Math.sin(t * 1.1 + w);
    return [m.x + r * Math.cos(q), y, m.z + r * Math.sin(q)];
  },
  agent(s, p, e, t) {
    const g = this.g, k = e[2], w = hash(s.key) * TAU, away = this.dark.has(s.machine), on = busy(s) && !away, down = s.state === 'failed', a = away ? .7 : s.quiet ? .78 : 1, gray = away ? .85 : down ? .72 : s.quiet ? .5 : 0, asks = s.state === 'asks', q = this.course?.get(s.key) ?? w, claude = s.tool === 'claude', c = C[s.tool];
    // its shadow and its light on the deck, and the line that shows how deep it is
    const low = p[1] < 70 && !this.course?.has(s.key) ? FLOOR : 0, d = this.pr(p[0], low, p[2]); soft(g, d[0], d[1], 30 * k, 30 * k * this.sp, [0, 8, 11], .7, .5);
    if (!down && !away) { pool(this, p[0], low, p[2], claude ? 34 : 62, claude ? LAMP : c, (claude ? .25 : .6) * a); g.setLineDash([2, 4]); this.line([d, e], c, .55 * a, 1.2); g.setLineDash([]); }
    if (asks) flare(this, p, e, t, w);
    if (claude) {
      const v = on ? q + Math.PI / 2 + .28 * Math.sin(t * .5 + w) : q + Math.PI / 2 + .1 * Math.sin(t * .2 + w), u = asks ? [Math.sin(.5 * Math.sin(t * .4 + w) - .5), 0, -Math.cos(.5 * Math.sin(t * .4 + w) - .5)] : [Math.cos(v), down ? -.32 : 0, Math.sin(v)];
      if (on) { const f = .45 * Math.sin(t * .9 + w), l = 86, z = [u[0] * Math.cos(f) - u[2] * Math.sin(f), u[0] * Math.sin(f) + u[2] * Math.cos(f)]; cone(this, [p[0] + 30 * u[0], p[1] - 16, p[2] + 30 * u[2]], [p[0] + l * z[0], low, p[2] + l * z[1]], 36, LAMP, .62); bubbles(this, p[0] - 40 * u[0], p[1], p[2] - 40 * u[2], t, s.key, 6, 80, .9); }
      sub(this, ...p, u, 1.32, t + w, { a, gray, busy: on, lit: !down && !s.quiet && !away, lamp: on || asks });
    } else jelly(this, ...p, 1.32, t, { a, gray, busy: on, w, limp: down });
    if (down) { const f = .5 + .5 * Math.sin(t * 3 + w); glow(g, e[0], e[1] - 20 * k, 44 * k, C.bad, .45 + .5 * f); oval(g, e[0], e[1] - 21 * k, 4 * k, 4 * k); g.fillStyle = rgba(mix(C.bad, [255, 255, 255], .4 * f), 1); g.fill(); bubbles(this, p[0], p[1] + 8, p[2], t, s.key, 5, 120, .9); }
    const n = away ? 0 : Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) {                                         // helpers: small ones of its own kind
      const b = t * .8 + i * TAU / n, h = [p[0] + 60 * Math.cos(b), p[1] + 14 + 12 * Math.sin(b * 1.3), p[2] + 60 * Math.sin(b)], f = this.pr(...h);
      if (claude) sub(this, ...h, [-Math.sin(b), 0, Math.cos(b)], .44, t + i, { a, busy: true, lit: true, lamp: true }); else jelly(this, ...h, .4, t, { a, busy: true, w: i });
      if (claude) glow(g, f[0], f[1], 16 * k, LAMP, .4);
    }
  },
  // Trouble: mud whirls up. Red when it turns in circles or has stopped; and then something large comes to look.
  stuck(p, e, kind, t) {
    const g = this.g, bad = kind === 'circles' || kind === 'stopped', n = bad ? 11 : 6; if (bad) this.fear = t;
    for (let i = 0; i < n; i++) { const a = i * TAU / n + t * (kind === 'circles' ? .9 : .16), r = (bad ? 46 : 36) + 10 * Math.sin(i * 2.3), q = this.pr(p[0] + r * Math.cos(a), Math.max(8, p[1] - 38 + 20 * Math.sin(i * 1.7 + t * .3)), p[2] + r * Math.sin(a)); soft(g, q[0], q[1], (bad ? 58 : 44) * q[2], (bad ? 42 : 30) * q[2], bad ? [88, 70, 54] : [104, 122, 114], bad ? .62 : .5, .55); }
    if (kind === 'circles') this.around({ x: p[0], z: p[2] }, C.bad, t);
    if (kind === 'stopped') { this.line(this.ring({ x: p[0], z: p[2] }, 46, 1, 0, TAU, 30), C.bad, .95, 2.4); for (const o of [.78, 2.35]) this.line([this.pr(p[0] - 46 * Math.cos(o), 1, p[2] - 46 * Math.sin(o)), this.pr(p[0] + 46 * Math.cos(o), 1, p[2] + 46 * Math.sin(o))], C.bad, .95, 2.4); }
    if (bad) glow(g, e[0], e[1], 70 * e[2], C.bad, .3 + .15 * Math.sin(t * 2));
  },
  // A buoy for every step of the way it would take.
  flag(x, z, high, t, last) {
    const g = this.g, foot = this.pr(x, FLOOR + 4, z), top = this.pr(x + 3 * Math.sin(t), high - 20, z), k = top[2], r = (last ? 13 : 9) * k; this.line([foot, top], [196, 210, 204], .8, 1.2); oval(g, foot[0], foot[1], 7 * k, 4 * k); g.fillStyle = '#31464a'; g.fill();
    glow(g, top[0], top[1], r * 4, C.ask, .8); ball(g, top[0], top[1], r, C.ask); this.line([[top[0] - r * .96, top[1]], [top[0] + r * .96, top[1]]], [40, 34, 10], .8, 2.2 * k); if (last) this.line([[top[0], top[1] - r], [top[0], top[1] - r - 12 * k]], C.ask, 1, 2);
  },
  pipe(pts, fresh) { const g = this.g; g.lineWidth = 1; pts.forEach((p, i) => { const r = (1.6 + 2 * rnd('q' + i)) * p[2] * 1.6; oval(g, p[0], p[1], r, r); g.strokeStyle = `rgba(190,234,228,${.75 * fresh})`; g.stroke(); }); },
  // A message is a lantern fish on its way.
  carry(e, was, c) {
    const g = this.g, a = Math.atan2(e[1] - was[1], e[0] - was[0]), k = e[2] * 1.5, w = Math.sin(performance.now() / 90) * .35; glow(g, e[0], e[1], 30 * k, c, .95);
    g.save(); g.translate(e[0], e[1]); g.rotate(a); if (Math.abs(a) > Math.PI / 2) g.scale(1, -1); g.fillStyle = rgba(mix(c, [255, 255, 255], .3), 1); path(g, [[-6 * k, 0], [-14 * k, (-6 + 8 * w) * k], [-14 * k, (6 + 8 * w) * k]]); g.fill(); oval(g, 0, 0, 9.5 * k, 5 * k); g.fill(); oval(g, 4.5 * k, -1.2 * k, 1.5 * k, 1.5 * k); g.fillStyle = '#0a1c22'; g.fill(); g.restore();
  },
  sign(x, y, w, up) {
    const g = this.g; g.shadowBlur = 0; const box = (d, c) => { g.beginPath(); g.roundRect(x - w - d, y - d, 2 * (w + d), 46 + 2 * d, 9 + d); g.fillStyle = c; g.fill(); };
    if (up) glow(g, x, y + 22, w * 1.5, WARM, .32);
    box(3.5, 'rgba(3,14,18,.85)'); box(1.5, up ? '#7f9494' : '#3a484a'); const q = g.createLinearGradient(0, y, 0, y + 46); q.addColorStop(0, up ? '#f6f3e8' : '#22292c'); q.addColorStop(1, up ? '#d9ddd0' : '#161c1f'); box(0, q);
    for (const [a, b] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { oval(g, x + a * (w - 6), y + 6 + b * 34, 1.7, 1.7); g.fillStyle = up ? '#6b7d7d' : '#4d5b5d'; g.fill(); }
  },
  // Login: you look out through a porthole.
  iris(t, W, H) {
    const g = this.g, x = W / 2, y = H / 2, r = Math.max(Math.min(W, H) * .43, 292); Object.assign(this, { cx: x, cY: y, far: 1500, F: Math.max(W, H) * 1.02, sy: 0, cy: 1, sp: Math.sin(.2), cp: Math.cos(.2) });
    g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip();
    const px = v => (v - .5) * 2 * r / this.F * 1500;
    beast(this, t * .8 + 30, .72);
    for (let i = 0; i < 90; i++) { const s = 'l' + i, e = [x + (rnd(s) - .5) * 2 * r + 12 * Math.sin(t * .2 + i), y - r + (rnd(s + 'y') * 2 * r + t * (5 + 12 * rnd(s + 'v'))) % (2 * r)]; i % 13 ? (g.fillStyle = `rgba(206,232,226,${.2 + .5 * rnd(s + 'a')})`, g.fillRect(e[0], e[1], i % 4 ? 1.5 : 2.6, i % 4 ? 1.5 : 2.6)) : soft(g, e[0], e[1], 13, 13, COLD, .26, .6); }
    for (let i = 0; i < 5; i++) { const u = [.1, .87, .2, .93, .72][i], v = [.3, .3, .8, .7, .1][i]; jelly(this, px(u) + 16 * Math.sin(t * .2 + i), px(v) * -1 + 24 * Math.sin(t * .3 + i * 2), 0, [2.5, 1.5, 1.7, 2.7, 1.2][i], t, { a: .95, busy: i % 2 === 0, w: i * 1.7 }); }
    for (let i = 0; i < 2; i++) { const f = ((t * .021 + i * .52) % 1.3) - .15, dir = i ? -1 : 1, p = [px(i ? 1 - f : f), px(i ? .13 : .86) * -1 + 10 * Math.sin(t * .7 + i), i ? 120 : -60], u = [dir * Math.cos(.35), 0, -Math.sin(.35)], S = i ? 1.7 : 3.1; cone(this, [p[0] + 24 * S * u[0], p[1] - 12 * S, p[2]], [p[0] + 190 * S * .6 * dir, p[1] - 40 * S, p[2]], 40 * S, LAMP, .7, 0); bubbles(this, p[0] - 30 * S * u[0], p[1], p[2], t, 'i' + i, 9, 130, .9); sub(this, ...p, u, S, t, { a: 1, busy: true, lit: true, lamp: true }); }
    g.restore();
    // the wall of the station, its ring and its bolts
    g.beginPath(); g.rect(0, 0, W, H); g.arc(x, y, r, 0, TAU, true); const q = g.createRadialGradient(x, y, r, x, y, Math.hypot(W, H) / 2); q.addColorStop(0, '#4a3a33'); q.addColorStop(.35, '#2b2523'); q.addColorStop(1, '#141415'); g.fillStyle = q; g.fill('evenodd');
    g.lineWidth = 1.4; for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + TAU / 24; g.strokeStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.moveTo(x + (r + 60) * Math.cos(a), y + (r + 60) * Math.sin(a)); g.lineTo(x + 2000 * Math.cos(a), y + 2000 * Math.sin(a)); g.stroke(); for (let j = 0; j < 14; j++) { const d = r + 86 + j * 38, z = a + 12 / d; ball(g, x + d * Math.cos(z), y + d * Math.sin(z), 3, [92, 76, 66]); } }
    for (const [d, w, a, b] of [[27, 54, '#e9ece2', '#4b5c5e'], [4, 12, '#25312f', '#0a1113'], [53, 5, '#5a6a6a', '#1b2527']]) { const f = g.createLinearGradient(x - r * .7, y - r * .7, x + r * .7, y + r * .7); f.addColorStop(0, a); f.addColorStop(.5, d === 27 ? '#93a5a3' : b); f.addColorStop(1, b); g.strokeStyle = f; g.lineWidth = w; g.beginPath(); g.arc(x, y, r + d, 0, TAU); g.stroke(); }
    for (let i = 0; i < 24; i++) { const a = i * TAU / 24, bx = x + (r + 30) * Math.cos(a), by = y + (r + 30) * Math.sin(a); soft(g, bx + 2, by + 3, 14, 14, [0, 0, 0], .5, .6); ball(g, bx, by, 8.5, [150, 166, 164]); fill(g, Array.from({ length: 6 }, (_, j) => [bx + 5 * Math.cos(j * TAU / 6 + i), by + 5 * Math.sin(j * TAU / 6 + i)]), [96, 112, 112]); }
  },
};

// The water: light from very far above, and a floor of sand that fades into the dark.
function sea(c) {
  const W = c.width = 1600, H = c.height = 1000, g = c.getContext('2d', { willReadFrequently: true });
  const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#134c54'); q.addColorStop(.14, '#0f404a'); q.addColorStop(.36, '#0b323c'); q.addColorStop(.7, '#08252e'); q.addColorStop(1, '#04141a'); g.fillStyle = q; g.fillRect(0, 0, W, H);
  soft(g, W * .3, -H * .06, W * .62, H * .5, [122, 196, 186], .42, .4); soft(g, W * .48, H * .6, W * .6, H * .42, [92, 118, 106], .26, .5);
  for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(0, H); const y0 = H * (.055 + .06 * j); for (let i = 0; i <= 60; i++) { const u = i / 60; g.lineTo(u * W, y0 + 40 * Math.sin(u * 7 + j * 2.1) * Math.sin(u * 17 + j) + 12 * Math.sin(u * 41 + j)); } g.lineTo(W, H); const f = g.createLinearGradient(0, y0 - 40, 0, y0 + 190); f.addColorStop(0, ['rgba(20,78,86,.75)', 'rgba(16,64,72,.75)', 'rgba(14,56,64,.8)'][j]); f.addColorStop(1, 'rgba(14,56,64,0)'); g.fillStyle = f; g.fill(); }
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {                                                   // shafts of light, soft at their sides because they are made of many
    const x = W * (.0 + .085 * i + .03 * rnd('x' + i)), w = 22 + 50 * rnd('w' + i), l = H * (.5 + .4 * rnd('l' + i)), al = (.05 + .075 * rnd('a' + i)) / 4;
    for (let s = 1; s > .02; s -= .1) { const f = g.createLinearGradient(x, 0, x + l * .36, l); f.addColorStop(0, `rgba(150,222,206,${al})`); f.addColorStop(.5, `rgba(150,222,206,${al * .45})`); f.addColorStop(1, 'rgba(150,222,206,0)'); g.fillStyle = f; g.beginPath(); g.moveTo(x - w * s, -10); g.lineTo(x + w * s, -10); g.lineTo(x + l * .36 + w * 2.8 * s, l); g.lineTo(x + l * .36 - w * 2 * s, l); g.fill(); }
  }
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 70; i++) { const x = W * rnd('mx' + i), y = H * (.2 + .8 * rnd('my' + i)), r = 40 + 130 * rnd('mr' + i); soft(g, x, y, r, r * .32, i % 2 ? [130, 158, 146] : [2, 14, 18], i % 2 ? .1 : .26, .5); }
  for (let i = 0; i < 5200; i++) { const y = H * (.18 + .82 * Math.random()), a = .16 * Math.random(); g.fillStyle = Math.random() < .5 ? `rgba(190,214,200,${a})` : `rgba(0,8,12,${a * 1.6})`; g.fillRect(W * Math.random(), y, 1.6, 1.2); }
  const v = g.createRadialGradient(W * .47, H * .5, H * .38, W * .5, H * .55, W * .66); v.addColorStop(0, 'rgba(2,12,17,0)'); v.addColorStop(1, 'rgba(2,12,17,.72)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
}
SKINS.abyss = Object.assign(abyss, { sky: sea });

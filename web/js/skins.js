// What the other themes put on the map in place of the holograms. `this` is the Holo, which knows how to draw in space.
import { C } from './themes.js';

export const R = 196, TAU = Math.PI * 2;
export const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;
export const hash = s => { let n = 7; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 9973; return n / 9973; };
export const tone = (c, k) => c.map(v => Math.round(k > 1 ? v + (255 - v) * (k - 1) : v * k)), sign = Math.sign;
const FIRE = [255, 146, 48];

// ---- shared ----

// From the edge of one platform to the edge of another, around a square corner when there is room for one.
function lane(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (Math.abs(dx) < R * 1.2 || Math.abs(dz) < R * 1.2) return [[a.x + dx / d * R, a.z + dz / d * R], [b.x - dx / d * R, b.z - dz / d * R]];
  return [[a.x + sign(dx) * R, a.z], [b.x, a.z], [b.x, b.z - sign(dz) * R]];
}
const long = p => p.slice(1).map((q, i) => Math.hypot(...q.map((v, j) => v - p[i][j])));
function along(p, u) {
  const l = long(p);
  let s = Math.max(0, Math.min(1, u)) * l.reduce((x, y) => x + y, 0);
  for (let i = 0; i < l.length; i++) { if (s <= l[i] || i === l.length - 1) return p[i].map((v, j) => v + (p[i + 1][j] - v) * (l[i] ? Math.min(1, s / l[i]) : 0)); s -= l[i]; }
}
function squares(h, step, c, a, w = 1) {
  const g = h.g, line = (p, q) => { g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); };
  for (let z = -1300; z < 2300; z += 400) {
    g.beginPath();
    for (let x = -Math.ceil(2300 / step) * step; x <= 2300; x += step) line(h.pr(x, -6, z), h.pr(x, -6, z + 400));
    for (let y = Math.ceil(z / step) * step; y < z + 400; y += step) line(h.pr(-2300, -6, y), h.pr(2300, -6, y));
    g.strokeStyle = rgba(c, a * Math.max(0, Math.min(1, z > 0 ? 1.02 - z / 2000 : 1.1 + z / 2600))); g.lineWidth = w; g.stroke();
  }
}
export const path = (g, pts) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
const blend = (h, mode, f) => { const was = h.g.globalCompositeOperation; h.g.globalCompositeOperation = mode; f(); h.g.globalCompositeOperation = was; };

// Somebody needs you: rings, and a light that can be seen from far away.
function flare(h, p, e, t) {
  const g = h.g, k = e[2], at = { x: p[0], z: p[2] };
  blend(h, 'lighter', () => {
    for (let i = 0; i < 3; i++) { const u = (t * .45 + i / 3) % 1; h.line(h.ring(at, 24 + 66 * u, p[1], 0, TAU, 36), C.ask, .95 * (1 - u), 1.8); }
    const up = h.pr(p[0], p[1] + 330, p[2]), q = g.createLinearGradient(0, e[1], 0, up[1]), w = (4 + 1.3 * Math.sin(t * 5)) * k;
    q.addColorStop(0, rgba(C.ask, .75)); q.addColorStop(1, rgba(C.ask, 0)); g.fillStyle = q; g.fillRect(e[0] - w, up[1], 2 * w, e[1] - up[1]); h.orb(e[0], e[1], 82 * k, C.ask, .5);
  });
}
const busy = s => s.state === 'working' || s.state === 'command', faint = s => s.state === 'failed' ? .4 : s.quiet ? .5 : 1;

// ---- grid: programs carry discs, and what moves leaves a wall of light ----

function wall(h, p, q, high, c, a) {
  const g = h.g, b0 = h.pr(p[0], 0, p[1]), b1 = h.pr(q[0], 0, q[1]), t1 = h.pr(q[0], high, q[1]), t0 = h.pr(p[0], high, p[1]), f = g.createLinearGradient(0, Math.min(t0[1], t1[1]), 0, Math.max(b0[1], b1[1]) + 1);
  f.addColorStop(0, rgba(c, .5 * a)); f.addColorStop(1, rgba(c, .1 * a)); path(g, [b0, b1, t1, t0]); g.fillStyle = f; g.fill();
  h.glow([t0, t1], c, .95 * a, 1.5); h.line([b0, b1], c, .5 * a, 1);
}

const grid = {
  ground() { squares(this, 130, C.holo, .2); squares(this, 650, C.holo, .34, 1.6); },
  road(a, b, up, t) {
    const p = lane(a, b), c = up ? C.holo : C.bad;
    for (let i = 1; i < p.length; i++) wall(this, p[i - 1], p[i], 30, c, up ? .55 : .25);
    if (up) for (let i = 0; i < 3; i++) { const u = (i / 3 + t * .1) % 1, e = along(p, u), s = this.pr(e[0], 30, e[1]); this.orb(s[0], s[1], 20, i % 2 ? C.claude : C.codex, 1); const f = along(p, Math.max(0, u - .07)), o = this.pr(f[0], 30, f[1]); this.glow([o, s], i % 2 ? C.claude : C.codex, .9, 2); }
  },
  platform(m, machine, list, t) {
    const g = this.g, a = machine.up ? 1 : .4, hot = list.some(s => s.state === 'asks'), c = !machine.up ? C.bad : hot ? C.ask : C.holo;
    path(g, this.ring(m, R, 0)); g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(0,4,8,.82)'; g.fill(); g.globalCompositeOperation = 'lighter';
    this.glow(this.ring(m, R, 0), c, a, 2.4); this.line(this.ring(m, R, -26), c, .3 * a, 1);
    // An identity disc: a broad band in three parts, and a hub.
    for (let j = 0; j < 3; j++) { const u = j * TAU / 3 + t * .12; this.line(this.ring(m, R * .9, 0, u, u + 1.5, 30), c, .5 * a, 7); this.line(this.ring(m, R * .8, 0, u + .3, u + 1.9, 30), c, .8 * a, 1.2); }
    this.glow(this.ring(m, R * .34, 0, 0, TAU, 40), c, .8 * a, 1.6); this.line(this.ring(m, R * .24, 0, 0, TAU, 36), c, .4 * a, 4);
  },
  flag(x, z, high, t, last) {
    const g = this.g, foot = this.pr(x, 0, z), top = this.pr(x, high, z), k = top[2], w = (last ? 17 : 11) * k;
    this.glow([foot, top], C.ask, 1, 1.6); g.fillStyle = rgba(C.ask, last ? .85 : .45); g.fillRect(top[0], top[1], w, w); g.strokeStyle = rgba(C.ask, 1); g.lineWidth = 1.2; g.strokeRect(top[0], top[1], w, w); this.orb(foot[0], foot[1], 18 * k, C.ask, .6);
  },
  route(p, q, high) { const y = high + 26; return u => along([p, [p[0], y, p[2]], [q[0], y, p[2]], [q[0], y, q[2]], q], u); },
  agent(s, p, e, t) {
    const c = C[s.tool], k = e[2], a = faint(s), w0 = hash(s.key) * TAU, rot = t * (busy(s) ? 1.7 : .22) + w0;
    const disc = (r, n = 40, u0 = 0) => Array.from({ length: n + 1 }, (_, i) => { const u = u0 + i * TAU / n; return this.pr(p[0] + r * Math.cos(u) * Math.cos(rot), p[1] + r * Math.sin(u), p[2] + r * Math.cos(u) * Math.sin(rot)); });
    this.line([this.pr(p[0], 0, p[2]), this.pr(p[0], p[1] - 27, p[2])], c, .4 * a, 1.2); this.orb(e[0], e[1], 62 * k, c, .45 * a);
    this.line(disc(23), c, .28 * a, 8 * k); this.glow(disc(27), c, a, 2); this.line(disc(18), c, .8 * a, 1.2);
    this.glow(s.tool === 'claude' ? disc(9, 4) : disc(9, 6, Math.PI / 6), [255, 255, 255], .9 * a, 1.2);
    if (busy(s)) for (let i = 0; i < 11; i++) {                 // a light cycle goes around whoever works
      const u = t * 2.2 + w0 - i * .24, f = v => [p[0] + 44 * Math.cos(v), p[2] + 44 * Math.sin(v)];
      wall(this, f(u), f(u - .24), 17, c, .9 * (1 - i / 11));
      if (!i) { const x = this.pr(f(u)[0], 9, f(u)[1]); this.orb(x[0], x[1], 15, [255, 255, 255], .9); }
    }
    if (s.state === 'asks') flare(this, p, e, t);
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) { const w = t * .9 + i * TAU / n, o = Array.from({ length: 13 }, (_, j) => this.pr(p[0] + 56 * Math.cos(w) + 5 * Math.cos(j * TAU / 12), p[1] + 5 * Math.sin(j * TAU / 12), p[2] + 56 * Math.sin(w))); this.glow(o, c, .9, 1.2); }
  },
};

// ---- dungeon: rooms and passages on graph paper, and every agent is a die ----

const G = (1 + Math.sqrt(5)) / 2, IL = Math.hypot(1, G);
const D20 = { v: [[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]].map(p => p.map(x => x / IL)),
  f: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]], n: [20, 8, 14, 2, 12, 18, 10, 16, 6, 4, 1, 13, 7, 19, 9, 3, 11, 5, 15, 17] };
const D8 = { v: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(p => p.map(x => x * 1.08)), f: [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [0, 4, 3], [4, 1, 3], [1, 5, 3], [5, 0, 3]], n: [8, 3, 6, 1, 2, 7, 4, 5] };
const D4 = { v: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(p => p.map(x => x * .62)), f: [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]] };

// A solid die. Turns around two axes; the number on the side that faces you can be read.
function die(h, o, p, r, spin, tip, c, a, numbers) {
  const g = h.g, cs = Math.cos(spin), sn = Math.sin(spin), ct = Math.cos(tip), st = Math.sin(tip);
  const w = o.v.map(([x, y, z]) => { const X = x * cs - z * sn, Z = x * sn + z * cs; return [X, y * ct - Z * st, y * st + Z * ct]; }), v = w.map(q => h.pr(p[0] + r * q[0], p[1] + r * q[1], p[2] + r * q[2]));
  let best = -1, top = 0;
  const seen = o.f.map((f, i) => {
    const [A, B, D] = f.map(j => v[j]), area = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]), m = [0, 1, 2].map(j => (w[f[0]][j] + w[f[1]][j] + w[f[2]][j]) / 3), l = Math.hypot(...m) || 1;
    const towards = (m[1] * h.sp - (m[0] * h.sy + m[2] * h.cy) * h.cp) / l;          // how much this side faces the camera
    if (towards > top) { top = towards; best = i; }
    return { f, towards, area, light: .62 + .5 * (m[1] / l) + .22 * (-m[0] / l) };
  });
  for (const s of seen) if (s.towards > 0) { path(g, s.f.map(j => v[j])); g.fillStyle = rgba(tone(c, Math.max(.35, s.light)), a); g.fill(); g.strokeStyle = rgba(tone(c, 1.55), .75 * a); g.lineWidth = .9; g.stroke(); }
  if (!numbers || best < 0) return;
  const f = o.f[best].map(j => v[j]), size = 15 * v[0][2] * r / 30;
  g.font = `700 ${Math.max(7, size).toFixed(1)}px Alegreya, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = rgba([255, 240, 205], a); g.fillText(o.n[best], (f[0][0] + f[1][0] + f[2][0]) / 3, (f[0][1] + f[1][1] + f[2][1]) / 3 + 1); g.textBaseline = 'alphabetic';
}
const torch = (h, x, y, z, t, i, big = 1) => { const e = h.pr(x, y, z), f = big * (1 + .16 * Math.sin(t * 11 + i * 5) + .1 * Math.sin(t * 17 + i * 3)); blend(h, 'lighter', () => { h.orb(e[0], e[1], 64 * e[2] * f, FIRE, .5); h.orb(e[0], e[1] - 3 * f, 15 * e[2] * f, [255, 226, 150], .95); }); };
const PAPER = [38, 72, 108], WALLS = [214, 232, 246];

const dungeon = {
  ground() { squares(this, 65, C.holo, .1); squares(this, 325, C.holo, .15); },
  road(a, b, up, t) {
    // A passage: its floor is lighter than the rock, and it has a door at each end.
    const g = this.g, p = lane(a, b), w = 30, side = o => p.map((q, i) => { const i0 = Math.max(0, i - 1), i1 = Math.min(p.length - 1, i + 1), n = (x, y) => { const l = Math.hypot(y[0] - x[0], y[1] - x[1]) || 1; return [-(y[1] - x[1]) / l, (y[0] - x[0]) / l]; }, n0 = n(p[i0], p[i0 + 1]), n1 = n(p[i1 - 1], p[i1]), k = i && i < p.length - 1 ? 1 : .5; return this.pr(q[0] + o * (n0[0] + n1[0]) * k, 0, q[1] + o * (n0[1] + n1[1]) * k); });
    const l = side(w), r = side(-w);
    path(g, [...l, ...r.slice().reverse()]); g.fillStyle = rgba(PAPER, up ? .9 : .4); g.fill();
    this.line(l, WALLS, up ? .85 : .3, 2.2); this.line(r, WALLS, up ? .85 : .3, 2.2);
    if (up) for (let i = 0; i < 3; i++) { const e = along(p, (i / 3 + t * .06) % 1); torch(this, e[0], 14, e[1], t, i, .7); }
  },
  platform(m, machine, list, t) {
    const g = this.g, a = machine.up ? 1 : .45, edge = this.ring(m, R, 0);
    path(g, this.ring(m, R + 13, 0)); g.fillStyle = 'rgba(6,14,24,.75)'; g.fill();
    path(g, edge); g.fillStyle = rgba(PAPER, a); g.fill();
    g.save(); path(g, edge); g.clip();                               // flagstones
    g.beginPath(); for (let i = -3; i <= 3; i++) { const o = i * 65, l = [this.pr(m.x + o, 0, m.z - R), this.pr(m.x + o, 0, m.z + R), this.pr(m.x - R, 0, m.z + o), this.pr(m.x + R, 0, m.z + o)]; g.moveTo(l[0][0], l[0][1]); g.lineTo(l[1][0], l[1][1]); g.moveTo(l[2][0], l[2][1]); g.lineTo(l[3][0], l[3][1]); }
    g.strokeStyle = rgba(C.holo, .3 * a); g.lineWidth = 1; g.stroke(); g.restore();
    this.line(edge, WALLS, .95 * a, 3); this.line(this.ring(m, R + 13, 0), WALLS, .4 * a, 1);
    // The circle on the floor: a seven-pointed star, drawn slowly around.
    const u = t * .05, star = Array.from({ length: 8 }, (_, i) => this.pr(m.x + R * .5 * Math.cos(u + i * 3 * TAU / 7), 0, m.z + R * .5 * Math.sin(u + i * 3 * TAU / 7))), c = machine.up ? list.some(s => s.state === 'asks') ? C.ask : [226, 180, 85] : C.bad;
    this.line(star, c, .5 * a, 1.3); this.line(this.ring(m, R * .5, 0, 0, TAU, 48), c, .6 * a, 1.6); this.line(this.ring(m, R * .56, 0, 0, TAU, 48), c, .3 * a, 1);
    if (machine.up) for (let i = 0; i < 5; i++) { const w = i * TAU / 5 + .95; torch(this, m.x + (R + 6) * Math.cos(w), 26, m.z + (R + 6) * Math.sin(w), t, i + m.x); }
  },
  agent(s, p, e, t) {
    const g = this.g, c = C[s.tool], a = faint(s), w0 = hash(s.key) * TAU, at = { x: p[0], z: p[2] }, low = [p[0], p[1] - 34, p[2]], on = busy(s);
    path(g, this.ring(at, 24, 0, 0, TAU, 20)); g.fillStyle = `rgba(4,10,18,${.5 * a})`; g.fill();
    if (on) blend(this, 'lighter', () => this.orb(...this.pr(...low).slice(0, 2), 78 * e[2], tone(c, 1.3), .55));
    if (s.state === 'asks') flare(this, low, this.pr(...low), t);
    die(this, s.tool === 'claude' ? D20 : D8, low, 36, on ? t * 1.5 + w0 : w0 + .1 * Math.sin(t * .4 + w0), on ? t * 1.15 + w0 : .5, c, a, true);
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) { const w = t * .8 + i * TAU / n; die(this, D4, [p[0] + 62 * Math.cos(w), low[1] + 10 * Math.sin(w * 1.7), p[2] + 62 * Math.sin(w)], 13, t * 2 + i, t + i, c, 1); }
  },
};

// A pennant on a stick; the last one of a way has a torch beside it.
const pennant = (h, x, z, high, t, cloth, wood, last, edge) => {
  const g = h.g, foot = h.pr(x, 0, z), top = h.pr(x, high, z), k = top[2], long = (last ? 30 : 21) * k, deep = (last ? 19 : 14) * k, tip = [top[0] + long, top[1] + deep / 2 + 1.6 * k * Math.sin(t * 2.6)];
  h.line([foot, top], wood, 1, 2.2 * Math.max(.8, k)); path(g, [top, tip, [top[0], top[1] + deep]]); g.fillStyle = rgba(cloth, .98); g.fill(); g.strokeStyle = rgba(edge, .9); g.lineWidth = 1; g.stroke();
};
// Around an agent that patrol found: drawn by hand on the map.
function inked(h, p, e, kind, c, t) {
  const g = h.g, r = 41 * e[2];
  g.strokeStyle = rgba(c, .95); g.lineWidth = 2.4; g.beginPath();
  for (let i = 0; i <= 44; i++) { const u = i / 44 * TAU * 1.07 - 1.2, o = r * (1 + .035 * Math.sin(u * 3 + 1) + .05 * i / 44); g.lineTo(e[0] + o * 1.08 * Math.cos(u), e[1] + o * .95 * Math.sin(u)); }
  g.stroke(); if (kind === 'circles') h.around({ x: p[0], z: p[2] }, c, t);
}
Object.assign(dungeon, {
  flag(x, z, high, t, last) { pennant(this, x, z, high, t, [196, 44, 30], [150, 104, 58], last, [255, 208, 150]); if (last) torch(this, x - 12, 22, z, t, x, .7); },
  stuck(p, e, kind, t) { const low = [p[0], p[1] - 34, p[2]]; inked(this, low, this.pr(...low), kind, kind === 'circles' || kind === 'stopped' ? [255, 96, 74] : C.ask, t); },
});

// ---- war room: every session is a squad with its flag, on a map with contour lines ----

// A little plastic soldier. x, y: where its feet are; k: how tall; step: how far through a stride, or null when it stands.
function soldier(g, x, y, k, c, a, face, step, wave) {
  const dark = rgba(tone(c, .5), a), main = rgba(c, a), lit = rgba(tone(c, 1.35), a), X = v => x + v * k * face, Y = v => y - v * k, s = step === null ? 0 : Math.sin(step) * .15;
  g.fillStyle = dark; g.beginPath(); g.ellipse(x, y, .3 * k, .1 * k, 0, 0, TAU); g.fill();                                  // its stand
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = dark; g.lineWidth = .15 * k; g.beginPath(); g.moveTo(X(.02), Y(.46)); g.lineTo(X(-.03 - s), Y(.24)); g.lineTo(X(-.07 - s * 1.3), Y(.03)); g.stroke();
  g.strokeStyle = main; g.beginPath(); g.moveTo(X(0), Y(.46)); g.lineTo(X(.07 + s), Y(.25)); g.lineTo(X(.06 + s * 1.2), Y(.03)); g.stroke();
  path(g, [[X(-.13), Y(.44)], [X(.12), Y(.44)], [X(.15), Y(.77)], [X(-.13), Y(.77)]]); g.fillStyle = main; g.fill(); g.strokeStyle = main; g.lineWidth = .05 * k; g.stroke();
  g.fillStyle = dark; g.fillRect(Math.min(X(-.24), X(-.12)), Y(.75), .12 * k, .25 * k);                                      // pack
  g.fillStyle = lit; g.beginPath(); g.arc(X(.03), Y(.87), .085 * k, 0, TAU); g.fill();
  g.fillStyle = main; g.beginPath(); g.ellipse(X(.02), Y(.91), .135 * k, .115 * k, 0, Math.PI, TAU); g.fill(); g.fillRect(x + (face > 0 ? -.12 : -.17) * k, Y(.925), .29 * k, .035 * k);   // helmet
  g.strokeStyle = dark; g.lineWidth = .055 * k; g.beginPath(); g.moveTo(X(-.17), Y(.5)); g.lineTo(X(.36), Y(.79)); g.stroke();   // rifle
  g.strokeStyle = lit; g.lineWidth = .08 * k; g.beginPath(); if (wave) { g.moveTo(X(-.1), Y(.74)); g.lineTo(X(-.2), Y(.95)); g.lineTo(X(-.16 + .05 * Math.sin(wave)), Y(1.18)); } else { g.moveTo(X(-.02), Y(.72)); g.lineTo(X(.05), Y(.57)); g.lineTo(X(.17), Y(.67)); } g.stroke();
}

const war = {
  ground() { squares(this, 260, C.holo, .13); },
  road(a, b, up, t) {
    const g = this.g, d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], q = (s, o = 0, y = 0) => this.pr(a.x + u[0] * s - u[1] * o, y, a.z + u[1] * s + u[0] * o), c = up ? C.holo : C.bad;
    g.setLineDash([13, 9]); this.line([q(R + 12), q(d - R - 12)], c, up ? .55 : .3, 2.4); g.setLineDash([]);
    if (up && d > 2 * R + 80) for (let i = 0; i < 3; i++) {                  // a convoy
      const s = R + 34 + (d - 2 * R - 68) * ((i * .11 + t * .05) % 1), box = (s0, s1, w, y0, y1, col) => { const p = [[s0, -w], [s1, -w], [s1, w], [s0, w]], low = p.map(([x, o]) => q(x, o, y0)), top = p.map(([x, o]) => q(x, o, y1)); for (const i of [0, 1, 2, 3].sort((m, n) => low[m][1] + low[(m + 1) % 4][1] - low[n][1] - low[(n + 1) % 4][1])) { const j = (i + 1) % 4; path(g, [low[i], low[j], top[j], top[i]]); g.fillStyle = rgba(tone(col, .62), 1); g.fill(); } path(g, top); g.fillStyle = rgba(tone(col, 1.12), 1); g.fill(); };
      box(s - 20, s + 8, 9, 4, 25, [112, 122, 74]); box(s + 10, s + 20, 8, 4, 18, [92, 101, 60]);
    }
  },
  platform(m, machine, list, t) {
    const g = this.g, a = machine.up ? 1 : .5, hot = list.some(s => s.state === 'asks'), c = machine.up ? C.holo : C.bad, eight = (r, y) => Array.from({ length: 9 }, (_, i) => this.pr(m.x + r * Math.cos((i + .5) * TAU / 8), y, m.z + r * Math.sin((i + .5) * TAU / 8)));
    path(g, eight(R + 4, 0)); g.fillStyle = `rgba(52,60,36,${.88 * a})`; g.fill();
    this.line(eight(R + 4, 0), c, .9 * a, 2.4); this.line(eight(R - 9, 0), c, .3 * a, 1);
    g.setLineDash([5, 8]); this.line(this.ring(m, R + 52, 0), c, .4 * a, 1.2); g.setLineDash([]);
    for (let i = 0; i < 4; i++) { const w = i * TAU / 4, o = r => this.pr(m.x + r * Math.cos(w), 0, m.z + r * Math.sin(w)); this.line([o(R + 44), o(R + 62)], c, .7 * a, 1.6); }
    if (hot) { const u = (t * .5) % 1; this.line(this.ring(m, R + 8 + 44 * u, 0), C.ask, .8 * (1 - u), 2.2); }
    // The flag of the base. It hangs halfway while the machine cannot be reached.
    const foot = this.pr(m.x, 0, m.z), top = this.pr(m.x, 150, m.z), high = machine.up ? 148 : 84, col = machine.up ? [96, 118, 62] : C.bad;
    this.line([foot, top], [220, 214, 184], .95, 2.2);
    const cloth = v => Array.from({ length: 9 }, (_, i) => { const u = i / 8, e = this.pr(m.x, high - v, m.z), k = e[2]; return [e[0] + 62 * u * k, e[1] + 6 * k * Math.sin(u * 5 - t * 3.4) * u + 3 * u * k]; });
    path(g, [...cloth(0), ...cloth(38).reverse()]); g.fillStyle = rgba(col, .98); g.fill(); g.strokeStyle = rgba(tone(col, 1.5), .8); g.lineWidth = 1; g.stroke();
    const mid = cloth(19)[4]; g.fillStyle = rgba([240, 236, 214], .95); g.beginPath(); for (let i = 0; i < 10; i++) { const r = (i % 2 ? 4.6 : 11) * foot[2], w = i * TAU / 10 - Math.PI / 2; g.lineTo(mid[0] + r * Math.cos(w), mid[1] + r * Math.sin(w)); } g.fill();
  },
  agent(s, p, e, t) {
    const g = this.g, c = s.quiet && s.state !== 'asks' ? tone(C[s.tool], .72) : C[s.tool], a = s.state === 'failed' ? .45 : 1, w0 = hash(s.key) * TAU, on = busy(s), n = 3 + Math.min(9, s.helpers.length), men = [];
    // Whoever works marches around the flag of the squad; whoever waits stands in rank.
    for (let i = 0; i < n; i++) {
      const w = on ? t * .55 + i * TAU / n + w0 : 0, col = i % 3 - 1, row = Math.floor(i / 3), r = n > 6 ? 46 : 36, x = on ? p[0] + r * Math.cos(w) : p[0] + col * 25, z = on ? p[2] + r * Math.sin(w) : p[2] - 16 - row * 21;
      men.push({ f: this.pr(x, 0, z), face: on ? Math.sin(w) > 0 ? -1 : 1 : 1, step: on ? t * 7 + i * 2.1 : null, wave: s.state === 'asks' && i === 1 ? t * 7 : 0 });
    }
    const pole = [this.pr(p[0], 0, p[2]), this.pr(p[0], p[1] - 8, p[2])], k = e[2], back = men.filter(m => m.f[2] < pole[0][2]);
    const draw = m => soldier(g, m.f[0], m.f[1], 58 * m.f[2], c, a, m.face, m.step, m.wave);
    back.sort((x, y) => x.f[2] - y.f[2]).forEach(draw);
    this.line(pole, [220, 214, 184], .9 * a, 1.6);
    if (s.state === 'asks') flare(this, p, e, t);
    // Its sign, as on a staff map: a cross for Claude, an oval for Codex.
    const w = 25 * k, h2 = 16 * k, y = e[1]; g.fillStyle = rgba(tone(c, .42), .96 * a); g.fillRect(e[0] - w, y - h2, 2 * w, 2 * h2); g.strokeStyle = rgba(tone(c, 1.25), a); g.lineWidth = 1.6; g.strokeRect(e[0] - w, y - h2, 2 * w, 2 * h2);
    g.beginPath(); if (s.tool === 'claude') { g.moveTo(e[0] - w, y - h2); g.lineTo(e[0] + w, y + h2); g.moveTo(e[0] + w, y - h2); g.lineTo(e[0] - w, y + h2); } else g.ellipse(e[0], y, w * .62, h2 * .52, 0, 0, TAU); g.stroke();
    men.filter(m => !back.includes(m)).sort((x, y) => x.f[2] - y.f[2]).forEach(draw);
  },
  flag(x, z, high, t, last) { pennant(this, x, z, high, t, last ? C.ask : [214, 84, 52], [220, 214, 184], last, [250, 240, 210]); },
  // The login: a radar.
  iris(t, W, H) {
    const g = this.g, x = W / 2, y = H / 2, m = Math.min(W, H), sweep = t * .7;
    for (const r of [.3, .48, .66, .84, 1.02]) { g.beginPath(); g.arc(x, y, m * r, 0, TAU); g.strokeStyle = rgba(C.holo, .3); g.lineWidth = 1.2; g.stroke(); }
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4; this.line([[x + m * .3 * Math.cos(a), y + m * .3 * Math.sin(a)], [x + m * 1.02 * Math.cos(a), y + m * 1.02 * Math.sin(a)]], C.holo, .3, 1.2); }
    for (let i = 0; i < 50; i++) { const a = sweep - i * .017; g.beginPath(); g.moveTo(x, y); g.arc(x, y, m * 1.02, a - .02, a); g.fillStyle = rgba(C.codex, .22 * (1 - i / 50)); g.fill(); }
    for (let i = 0; i < 16; i++) { const a = (i * 2.399) % TAU, r = m * (.36 + .6 * ((i * .618) % 1)), age = ((sweep - a) % TAU + TAU) % TAU / TAU; soldier(g, x + r * Math.cos(a), y + r * Math.sin(a), 34, i % 3 ? C.codex : C.claude, .2 + .8 * (1 - age), i % 2 ? 1 : -1, null, 0); }
  },
};

export const SKINS = { grid, dungeon, war };

// Steampunk: the hall of a great exhibition. Every machine is a turntable with a gauge and an engine, Claude is a diver's helmet and
// Codex a glass valve. `this` is the Holo, as in skins.js.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, faces, fill } from './shade.js';

export const look = {
  bad: [216, 58, 40], blend: 'source-over', wave: { holo: [12, 86, 82], claude: [176, 67, 15], codex: [47, 69, 172], blend: 'source-over' },
  quiet: '#dfe3cf', small: '#d6e0d0', wrong: '#ffb4a2', needs: '#ffe23c', shadow: '#0a2625', names: '#2a170f', says: '#3d2416', ui: 'Besley', 
  term: { background: '#10201f', foreground: '#efe6cf', cursor: '#e0b26a', selectionBackground: '#e0b26a44', black: '#1c3231', red: '#f0705a', green: '#8fcf9c', yellow: '#ffe23c', blue: '#93aaff', magenta: '#d9a0cf', cyan: '#7fcfc2', white: '#f3ead4',
    brightBlack: '#8ba29a', brightRed: '#ff9d8a', brightGreen: '#b4e6bb', brightYellow: '#fff08a', brightBlue: '#b9c7ff', brightMagenta: '#ecc4e5', brightCyan: '#aee6dc', brightWhite: '#fffaf0' },
};

// The floor of a hall with a glass roof: the light falls in from the upper left, between the ribs.
function hall(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height;
  let f = g.createRadialGradient(W * .46, H * .4, 60, W * .5, H * .5, W * .66); f.addColorStop(0, '#347069'); f.addColorStop(.42, '#2a625d'); f.addColorStop(1, '#143f3d'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) {
    const x = -260 + i * 215, w = 108 + 34 * Math.sin(i * 2.3), lean = 560 + i * 30; f = g.createLinearGradient(x, 0, x + lean, H); f.addColorStop(0, 'rgba(255,240,200,.15)'); f.addColorStop(.55, 'rgba(255,240,200,.06)'); f.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = f; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w, 0); g.lineTo(x + w * 1.5 + lean, H); g.lineTo(x + lean, H); g.fill();
  }
  f = g.createLinearGradient(0, 0, 0, 130); f.addColorStop(0, 'rgba(8,34,33,.72)'); f.addColorStop(1, 'rgba(8,34,33,0)'); g.fillStyle = f; g.fillRect(0, 0, W, 130);
}

const BRASS = [198, 146, 78], IRON = [52, 72, 72], GREEN = [34, 100, 78], IVORY = [250, 241, 220], INK = [34, 20, 14], FACE = [22, 42, 46], STEAM = [240, 246, 242], DULL = [118, 136, 132], FIRE = [255, 120, 62];
const FLOOR = -150;

// ---- metal ----

// What a round body shows from its left edge to its right one, and what a turned plate shows around its middle.
const SHINE = [[0, .5], [.13, .92], [.29, 1.5], [.43, 1.06], [.78, .52], [.92, .42], [1, .68]], TURNED = [1.3, .84, 1.12, .7, 1.02, .78, 1.24, .9, 1.3];
function metal(g, x0, x1, c, y0 = 0, y1 = 0) { const f = g.createLinearGradient(x0, y0, x1, y1); for (const [o, k] of SHINE) f.addColorStop(o, rgba(tone(c, k), 1)); return f; }
function turned(g, x, y, c, a = 0) { if (!g.createConicGradient) return rgba(c, 1); const f = g.createConicGradient(a, x, y); TURNED.forEach((k, i) => f.addColorStop(i / (TURNED.length - 1), rgba(tone(c, k), 1))); return f; }
function ball(g, x, y, r, c) {
  const f = g.createRadialGradient(x - .36 * r, y - .42 * r, .04 * r, x, y, r); f.addColorStop(0, rgba(tone(c, 1.8), 1)); f.addColorStop(.3, rgba(tone(c, 1.16), 1)); f.addColorStop(.74, rgba(tone(c, .72), 1)); f.addColorStop(1, rgba(tone(c, .4), 1));
  g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
// A standing cylinder or cone, from y0 up to y1.
function tube(h, x, z, r0, y0, r1, y1, c, lid = tone(c, 1.08)) {
  const g = h.g, a = h.pr(x, y0, z), b = h.pr(x, y1, z), p = r0 * a[2], q = r1 * b[2], w = Math.max(p, q);
  g.beginPath(); g.ellipse(a[0], a[1], p, p * h.sp, 0, 0, Math.PI); g.lineTo(b[0] - q, b[1]); g.lineTo(b[0] + q, b[1]); g.closePath(); g.fillStyle = metal(g, a[0] - w, a[0] + w, c); g.fill();
  if (lid) { g.beginPath(); g.ellipse(b[0], b[1], q, q * h.sp, 0, 0, TAU); g.fillStyle = Array.isArray(lid) ? rgba(lid, 1) : lid; g.fill(); }
}
// The outline of a gear wheel as radius and angle.
const cog = (r0, r1, n, turn) => Array.from({ length: n * 4 }, (_, i) => [i % 4 % 3 ? r1 : r0, turn + ((i >> 2) + [-.31, -.16, .16, .31][i % 4]) * TAU / n]);
const flat = (h, m, y, pts) => pts.map(([r, a]) => h.pr(m.x + r * Math.cos(a), y, m.z + r * Math.sin(a)));
const plain = (x, y, pts) => pts.map(([r, a]) => [x + r * Math.cos(a), y + r * Math.sin(a)]);
const add = (g, p) => { p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); };
// The openings between its arms.
const arms = (n, from, to, turn, w = .11) => Array.from({ length: n }, (_, i) => { const a0 = turn + i * TAU / n, d = TAU / n, side = (r, o) => [r, a0 + o]; const l = w * to / from, k = w; return [side(from, l), ...[0, .25, .5, .75, 1].map(u => side(to, k + (d - 2 * k) * u)), side(from, d - l), side(from, d / 2)]; });

// White steam, or smoke of another color.
function steam(h, x, y, z, t, { n = 7, up = 90, r = 5, wide = 20, a = .8, c = STEAM, side = 18, speed = .3, id = 0 } = {}) {
  const g = h.g;
  for (let i = n - 1; i >= 0; i--) {
    const u = (i / n + t * speed + id) % 1, e = h.pr(x + side * u * u + (3 + 6 * u) * Math.sin(i * 2.4 + id * 9), y + up * u, z), q = (r + wide * u) * e[2], v = a * Math.min(1, u * 8) * (1 - u) ** 1.2;
    g.fillStyle = rgba(tone(c, .84), v * .8); g.beginPath(); g.arc(e[0], e[1], q, 0, TAU); g.fill(); g.fillStyle = rgba(c, v); g.beginPath(); g.arc(e[0] - .18 * q, e[1] - .22 * q, .78 * q, 0, TAU); g.fill();
  }
}

// ---- the hall ----

// Wheels under the floor. Each turns the next one, so their teeth have to fit: a tooth of one stands in a gap of the other.
const PITCH = 6.6, TRAIN = [[44, null, 0], [28, 0, 1.12], [58, 1, .5], [24, 2, .2], [50, 3, -.22], [22, 4, -1.02], [40, 5, -1.5], [20, 0, -1.7], [26, 6, -1.75], [36, 2, 1.7], [30, 4, 1.2]].reduce((all, [n, from, way]) => {
  const a = all[from], r = n * PITCH; all.push(a ? { n, r, from, way, x: a.x + (a.r + r) * Math.cos(way), z: a.z + (a.r + r) * Math.sin(way) } : { n, r, x: -1010, z: 210 }); return all;
}, []);
const drives = (a, turn, way, n) => way + Math.PI + Math.PI / n - (turn - way) * a / n;

function engine(h, m, turn, work, pale, t) {
  const g = h.g, z = m.z + 8, at = (u, v, w = -30) => h.pr(m.x + u, v, m.z + w), brass = pale(BRASS), k = at(0, 0)[2];
  fill(g, h.ring({ x: m.x + 14, z: m.z + 4 }, 46, 1, 0, TAU, 28), [6, 18, 20], .5);
  tube(h, m.x + 4, z, 30, 0, 28, 8, pale(IRON)); tube(h, m.x + 4, z, 23, 8, 23, 60, pale(GREEN)); tube(h, m.x + 4, z, 24.5, 14, 24.5, 19, brass, null); tube(h, m.x + 4, z, 24.5, 50, 24.5, 56, brass, null);
  const top = h.pr(m.x + 4, 60, z), r = 23 * top[2]; g.save(); g.beginPath(); g.rect(top[0] - r, top[1] - r * 1.2, 2 * r, r * 1.2); g.clip(); g.translate(top[0], top[1]); g.scale(1, .86); ball(g, 0, 0, r, brass); g.restore();
  g.beginPath(); g.ellipse(top[0], top[1], r, r * h.sp, 0, 0, Math.PI); g.fillStyle = metal(g, top[0] - r, top[0] + r, brass); g.fill();
  tube(h, m.x + 16, z + 6, 6, 64, 5.4, 112, pale([40, 46, 48])); tube(h, m.x + 16, z + 6, 5.6, 110, 9, 119, brass, [14, 18, 20]);
  if (work) steam(h, m.x + 16, 120, z + 6, t, { n: 6 + 2 * Math.min(3, work), up: 120, speed: .16 + .05 * Math.min(4, work), r: 6, wide: 24, a: .82, side: 46 });
  // The flywheel with its rod.
  const hub = at(-30, 31), rim = 29 * k, pin = [-30 + 15 * Math.cos(turn), 31 + 15 * Math.sin(turn)], head = pin[0] + Math.sqrt(46 ** 2 - (pin[1] - 31) ** 2);
  const a = at(29, 40), b = at(62, 22); g.fillStyle = metal(g, 0, 0, pale(GREEN), a[1], b[1]); g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); g.fillStyle = metal(g, 0, 0, brass, a[1] - 2 * k, b[1] + 2 * k); for (const u of [27, 58]) { const e = at(u, 42), f = at(u + 5, 20); g.fillRect(e[0], e[1], f[0] - e[0], f[1] - e[1]); }
  h.line([at(head, 31), at(38, 31)], pale([206, 214, 212]), 1, 3.4 * k);
  g.lineWidth = 6.4 * k; g.strokeStyle = rgba(pale([86, 24, 20]), 1); g.beginPath(); g.arc(hub[0], hub[1], rim, 0, TAU); g.stroke(); g.lineWidth = 3.6 * k; g.strokeStyle = metal(g, hub[0] - rim, hub[0] + rim, pale([186, 52, 38]), hub[1] - rim, hub[1] + rim); g.stroke();
  for (let i = 0; i < 6; i++) { const u = turn + i * TAU / 6; h.line([[hub[0] + 5 * k * Math.cos(u), hub[1] - 5 * k * Math.sin(u)], [hub[0] + 27 * k * Math.cos(u), hub[1] - 27 * k * Math.sin(u)]], pale([176, 48, 36]), 1, 2.8 * k); }
  h.line([at(...pin), at(head, 31)], pale([70, 80, 80]), 1, 4.6 * k); h.line([at(...pin), at(head, 31)], pale([214, 222, 220]), 1, 2.6 * k);
  for (const [e, q] of [[hub, 6], [at(...pin), 3.6], [at(head, 31), 3.4]]) ball(g, e[0], e[1], q * k, brass);
}

// ---- the agents ----

// A round window on a round body: it gets narrow at the edge. Behind it there is light while the agent works.
function window_(h, p, r, a, light, brass, glass) {
  const x = Math.cos(a), z = Math.sin(a), f = faces(h, x, 0, z);
  if (f < .12) return;
  const g = h.g, e = h.pr(p[0] + .9 * r * x, p[1], p[2] + .9 * r * z), o = h.pr(...p), w = Math.atan2(e[1] - o[1], e[0] - o[0]), k = e[2] * r, s = Math.hypot(e[0] - o[0], e[1] - o[1]) < .5 ? 0 : w;
  const oval = (q, c) => { g.beginPath(); g.ellipse(e[0], e[1], Math.max(.4, q * k * f), q * k, s, 0, TAU); g.fillStyle = c; g.fill(); };
  oval(.56, rgba(tone(brass, .42), 1)); oval(.53, metal(g, e[0] - .5 * k, e[0] + .5 * k, brass, e[1] - .4 * k, e[1] + .4 * k)); oval(.37, rgba(mix(glass, [255, 240, 206], light), 1));
  // The bars before the glass are the star of Claude.
  g.save(); g.translate(e[0], e[1]); g.rotate(s); g.scale(f, 1); g.strokeStyle = rgba(tone(brass, .55), 1); g.lineWidth = .075 * k; g.beginPath(); for (const u of [0, Math.PI / 2]) { g.moveTo(-.38 * k * Math.cos(u), -.38 * k * Math.sin(u)); g.lineTo(.38 * k * Math.cos(u), .38 * k * Math.sin(u)); } g.stroke(); g.restore();
  if (light < .5) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = .05 * k; g.beginPath(); g.arc(e[0], e[1], .25 * k * Math.min(1, f + .1), 3.5, 4.6); g.stroke(); }
}
function helmet(h, x, y, z, r, a, c, brass, light) {
  const e = h.pr(x, y, z), k = e[2] * r;
  tube(h, x, z, .98 * r, y - 1.12 * r, .8 * r, y - .74 * r, brass); if (light > .3) h.orb(e[0], e[1], 2.5 * k, FIRE, .4 * light);
  for (let i = 0; i < 9; i++) { const u = -Math.PI + (i + .5) * Math.PI / 9, q = h.pr(x + .92 * r * Math.cos(u), y - .96 * r, z + .92 * r * Math.sin(u)); h.g.fillStyle = rgba(tone(brass, .45), 1); h.g.beginPath(); h.g.arc(q[0], q[1], .06 * k, 0, TAU); h.g.fill(); }
  ball(h.g, e[0], e[1], k, c);
  for (let i = 0; i < 4; i++) window_(h, [x, y, z], r, a + i * TAU / 4, light, brass, [46, 34, 36]);
  tube(h, x, z, .24 * r, y + .86 * r, .2 * r, y + 1.16 * r, brass); tube(h, x, z, .34 * r, y + 1.14 * r, .34 * r, y + 1.24 * r, brass);
}
function valve(h, x, y, z, r, c, brass, on, t, id) {
  const g = h.g, foot = h.pr(x, y - .7 * r, z), k = foot[2] * r, X = foot[0], Y = foot[1], six = v => Array.from({ length: 6 }, (_, i) => h.pr(x + .84 * r * Math.cos(i * TAU / 6 + id), v, z + .84 * r * Math.sin(i * TAU / 6 + id)));
  const lo = six(y - 1.3 * r), hi = six(y - .7 * r);
  for (let i = 0; i < 6; i++) { const u = (i + .5) * TAU / 6 + id; if (faces(h, Math.cos(u), 0, Math.sin(u)) > 0) fill(g, [lo[i], lo[(i + 1) % 6], hi[(i + 1) % 6], hi[i]], tone(brass, 1.02 - .5 * Math.cos(u))); }
  fill(g, hi, tone(brass, 1.12));
  if (on) h.orb(X, Y - 1.1 * k, 3 * k, c, .62);
  // The glass, and what glows in it.
  const w = .66 * k, high = 2.3 * k, body = () => { g.beginPath(); g.moveTo(X - .5 * w, Y); g.bezierCurveTo(X - .55 * w, Y - .3 * high, X - 1.25 * w, Y - .34 * high, X - 1.22 * w, Y - .62 * high); g.bezierCurveTo(X - 1.18 * w, Y - .92 * high, X - .4 * w, Y - .98 * high, X, Y - 1.08 * high); g.bezierCurveTo(X + .4 * w, Y - .98 * high, X + 1.18 * w, Y - .92 * high, X + 1.22 * w, Y - .62 * high); g.bezierCurveTo(X + 1.25 * w, Y - .34 * high, X + .55 * w, Y - .3 * high, X + .5 * w, Y); g.closePath(); };
  body(); const f = g.createLinearGradient(X - 1.2 * w, 0, X + 1.2 * w, 0); f.addColorStop(0, rgba(tone(c, 1.5), .8)); f.addColorStop(.3, rgba(c, on ? .62 : .5)); f.addColorStop(.75, rgba(tone(c, .62), .74)); f.addColorStop(1, rgba(tone(c, 1.2), .85)); g.fillStyle = f; g.fill();
  g.strokeStyle = rgba(tone(brass, .8), 1); g.lineWidth = .07 * k; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(X + s * .16 * k, Y); g.lineTo(X + s * .3 * k, Y - .66 * k); g.lineTo(X + s * .3 * k, Y - 1.62 * k); } g.stroke();
  g.lineJoin = 'round';
  for (const [lw, col, al] of on ? [[.24, c, .75], [.09, [240, 246, 255], 1]] : [[.08, tone(c, 1.5), .9]]) {
    g.strokeStyle = rgba(col, al); g.lineWidth = lw * k; g.beginPath();
    for (let j = 0; j < (on ? 2 : 1); j++) for (let i = 0; i <= 7; i++) { const u = i / 7, jump = on ? (rnd(id + ':' + i + j + Math.floor(t * 14)) - .5) * .42 : .1 * Math.sin(i * Math.PI) + (i % 2 ? .1 : -.1), px = X + (-.3 + .6 * u) * k, py = Y - (.8 + .62 * j + (on ? 0 : .4) + jump) * k; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.stroke();
  }
  body(); g.strokeStyle = rgba(tone(c, 1.72), .95); g.lineWidth = Math.max(.8, .06 * k); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = .1 * k; g.beginPath(); g.moveTo(X - .86 * w, Y - .5 * high); g.quadraticCurveTo(X - .92 * w, Y - .8 * high, X - .46 * w, Y - .9 * high); g.stroke();
}

// Somebody needs you: the whistle blows and the lamp turns.
function whistle(h, x, y, z, t) {
  const g = h.g, at = { x, z }, e = h.pr(x, y + 40, z), k = e[2];
  for (let i = 0; i < 3; i++) { const u = (t * .4 + i / 3) % 1, ring = h.ring(at, 26 + 66 * u, y - 8, 0, TAU, 40); h.line(ring, INK, .4 * (1 - u), 4.4); h.line(ring, C.ask, 1 - u, 2.8); }
  for (const o of [0, Math.PI]) {
    const a = t * 1.7 + o, s = Math.cos(a), long = 170 * k * s, wide = (10 + 26 * Math.abs(s)) * k, f = g.createLinearGradient(e[0], 0, e[0] + (long || 1), 0); f.addColorStop(0, rgba(C.ask, .85)); f.addColorStop(1, rgba(C.ask, 0));
    path(g, [[e[0], e[1] - 3 * k], [e[0] + long, e[1] - wide], [e[0] + long, e[1] + wide], [e[0], e[1] + 3 * k]]); g.fillStyle = f; g.fill();
  }
  steam(h, x, y + 50, z, t, { n: 12, up: 210, r: 5, wide: 26, a: .95, c: mix(STEAM, C.ask, .5), side: 34, speed: .5 });
  h.orb(e[0], e[1], 34 * k, C.ask, 1); g.fillStyle = rgba(C.ask, 1); g.beginPath(); g.arc(e[0], e[1], 7 * k, 0, TAU); g.fill(); g.strokeStyle = rgba(INK, .9); g.lineWidth = 1.2; g.stroke();
}

const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
function clock(h, x, z, r) {
  const g = h.g, y = FLOOR - 19, m = { x, z }, GLOW = [255, 240, 196], IRONWORK = [10, 44, 44], d = new Date(), min = d.getMinutes() + d.getSeconds() / 60, at = (q, a, o = 0) => h.pr(x + q * r * Math.sin(a) + o * Math.cos(a), y, z + q * r * Math.cos(a) - o * Math.sin(a)), k = h.pr(x, y, z)[2];
  fill(g, h.ring(m, r, y), GLOW, .15); for (const q of [1, .74, .3]) h.line(h.ring(m, r * q, y), IRONWORK, .5, (q === 1 ? 12 : 6) * k);
  g.beginPath(); for (let i = 0; i < 60; i++) { const p = at(.95, i * TAU / 60), q = at(i % 5 ? .975 : .92, i * TAU / 60); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } for (let i = 0; i < 12; i++) { const a = (i + .5) * TAU / 12, p = at(.3, a), q = at(.74, a); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.strokeStyle = rgba(IRONWORK, .45); g.lineWidth = 4 * k; g.stroke();
  g.fillStyle = rgba(IRONWORK, .62); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 104px Besley, serif';
  ROMAN.forEach((s, i) => { const a = i * TAU / 12, e = at(.84, a), p = at(.84, a, 1), q = at(.84 - 1 / r, a); g.save(); g.transform(p[0] - e[0], p[1] - e[1], q[0] - e[0], q[1] - e[1], e[0], e[1]); g.fillText(s, 0, 0); g.restore(); }); g.textBaseline = 'alphabetic';
  for (const [a, l, w] of [[(d.getHours() % 12 + min / 60) * TAU / 12, .52, 26], [min * TAU / 60, .8, 17]]) fill(g, [at(-.12, a, -w * .7), at(-.12, a, w * .7), at(l * .72, a, w * 1.1), at(l, a), at(l * .72, a, -w * 1.1)], IRONWORK, .6);
  fill(g, h.ring(m, 34, y), IRONWORK, .7);
}

const was = new Map();
const steampunk = {
  ground(t) {
    const g = this.g, turn = [t * .05], big = this.far / 1500;
    // Tiles, and on them the light of a great clock window. It shows the time.
    for (let far = 0; far < 9; far++) {                      // paler the farther away they are
      const z0 = -900 + far * 520, z1 = z0 + 520; g.beginPath();
      for (let i = -30; i <= 30; i++) for (const s of [1, -1]) { const at = z => this.pr(i * 190 + s * z, FLOOR - 20, z), x = (z0 + z1) / 2 * s + i * 190; if (Math.abs(x) > 3000) continue; const p = at(z0), q = at(z1); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
      g.strokeStyle = `rgba(8,38,38,${.36 * (1 - far / 9)})`; g.lineWidth = 1.2; g.stroke();
    }
    clock(this, 0, 70 * big, 640 * big);
    TRAIN.forEach((w, i) => { if (i) turn[i] = drives(TRAIN[w.from].n, turn[w.from], w.way, w.n); });
    TRAIN.map(w => ({ ...w, x: w.x * big, z: w.z * big, r: w.r * big })).forEach((w, i) => {
      const pit = this.ring(w, w.r + 26, FLOOR, 0, TAU, 60), wheel = (y, c, a) => { g.beginPath(); add(g, flat(this, w, y, cog(w.r - 9, w.r + 8, w.n, turn[i]))); for (const o of arms(w.n > 30 ? 7 : 5, w.r * .24, w.r * .78, turn[i])) add(g, flat(this, w, y, o)); g.fillStyle = Array.isArray(c) ? rgba(c, a) : c; g.fill('evenodd'); };
      fill(g, pit, [8, 26, 28], .62); this.line(pit, BRASS, .5, 1.4);
      const c = this.pr(w.x, FLOOR - 20, w.z), metal_ = i % 2 ? [122, 96, 62] : [92, 116, 108];
      wheel(FLOOR - 34, tone(metal_, .34), 1); wheel(FLOOR - 20, turned(g, c[0], c[1], tone(metal_, .78)), 1); fill(g, this.ring(w, w.r * .09, FLOOR - 18, 0, TAU, 18), [16, 30, 32]);
    });
    for (let i = 0; i < 90; i++) { const o = rnd('d' + i), e = this.pr((rnd('x' + i) - .5) * 2400, ((i * 53.3 - t * 7 * (.4 + o)) % 520 + 520) % 520 - 120, (rnd('z' + i) - .4) * 1500); g.fillStyle = rgba([255, 246, 214], .16 + .34 * o); g.beginPath(); g.arc(e[0], e[1], (.8 + 1.3 * o) * Math.min(1.4, e[2]), 0, TAU); g.fill(); }
  },
  // A steam pipe with flanges. Where nobody is connected it has burst.
  road(a, b, up, t) {
    const g = this.g, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), y = -74, at = u => this.pr(a.x + dx * u, y, a.z + dz * u), u0 = R * .8 / d, u1 = 1 - u0, c = up ? BRASS : DULL;
    const piece = (from, to, r, col, off = 0) => { const n = 10, l = [], m = []; for (let i = 0; i <= n; i++) { const p = at(from + (to - from) * i / n), q = at(from + (to - from) * i / n + .004), s = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / s, ny = (q[0] - p[0]) / s, v = nx * -.5 + ny * -.86 > 0 ? 1 : -1; l.push([p[0] + nx * v * (r + off) * p[2], p[1] + ny * v * (r + off) * p[2]]); m.unshift([p[0] + nx * v * (off - r) * p[2], p[1] + ny * v * (off - r) * p[2]]); } fill(g, [...l, ...m], col); };
    for (const [from, to] of up ? [[u0, u1]] : [[u0, .47], [.53, u1]]) { piece(from, to, 13, tone(c, .34)); piece(from, to, 11, tone(c, .74)); piece(from, to, 6.5, c, 3); piece(from, to, 1.8, tone(c, 1.6), 5.6); }
    for (const u of up ? [.02, .5, .98] : [.02, .98]) { const v = u0 + (u1 - u0) * u, w = 8 / d; piece(v - w, v + w, 19, tone(c, .3)); piece(v - w * .7, v + w * .7, 17, tone(c, .9)); piece(v - w * .7, v + w * .7, 3, tone(c, 1.6), 8); }
    if (up) for (let i = 0; i < 3; i++) { const v = u0 + (u1 - u0) * ((t * .16 + i / 3) % 1); if (v < u1 - .03) piece(v, Math.min(u1, v + 26 / d), 2.4, [255, 250, 228], 5.4); }
    else { const p = [a.x + dx * .5, a.z + dz * .5]; steam(this, p[0], y, p[1], t, { n: 9, up: 110, r: 6, wide: 30, a: .8, side: 26, speed: .35 }); }
  },
  platform(m, machine, list, t) {
    const g = this.g, id = machine.id, up = machine.up, pale = up ? c => c : c => mix(c, DULL, .72), work = up ? list.filter(busy).length : 0, hot = list.some(s => s.state === 'asks');
    const old = was.get(id) || { t, turn: hash(id) * TAU, load: 0 }, dt = Math.max(0, Math.min(.2, t - old.t)), load = list.length ? work / list.length : 0, now = { t, turn: old.turn + dt * (work ? 1.6 + 1.1 * Math.min(5, work) : 0), load: was.has(id) ? old.load + (load - old.load) * Math.min(1, dt * 2) : load }; was.set(id, now);
    const spin = now.turn * .05, brass = pale(BRASS), q = this.pr(m.x, 0, m.z);
    // The cast base, on the floor.
    fill(g, this.ring({ x: m.x + 34, z: m.z - 6 }, R * 1.02, FLOOR, 0, TAU, 48), [4, 16, 18], .42);
    tube(this, m.x, m.z, R * .95, FLOOR, R * .9, FLOOR + 14, pale(IRON)); tube(this, m.x, m.z, R * .83, FLOOR + 14, R * .83, -14, pale(GREEN), null);
    for (const y of [FLOOR + 22, -46]) { tube(this, m.x, m.z, R * .855, y, R * .855, y + 11, brass, null); g.fillStyle = rgba(tone(brass, .4), 1); g.beginPath(); for (let i = 0; i < 27; i++) { const a = -Math.PI + (i + .5) * Math.PI / 27, e = this.pr(m.x + R * .855 * Math.cos(a), y + 5.5, m.z + R * .855 * Math.sin(a)), r = 2.1 * e[2]; g.moveTo(e[0] + r, e[1]); g.arc(e[0], e[1], r, 0, TAU); } g.fill(); }
    for (const o of [-1.02, -.68, .68, 1.02]) {                                          // the doors of the furnace
      const a = -Math.PI / 2 + o, arch = (w, lo, hi) => [[-w, lo], [-w, hi], [-w * .72, hi + 7], [0, hi + 10], [w * .72, hi + 7], [w, hi], [w, lo]].map(([v, y]) => this.pr(m.x + R * .835 * Math.cos(a + v), y, m.z + R * .835 * Math.sin(a + v)));
      fill(g, arch(.115, -112, -74), brass); fill(g, arch(.088, -108, -76), work ? mix([120, 30, 18], [255, 176, 92], Math.min(1, .35 + .15 * work + .12 * Math.sin(t * 7 + o * 9))) : [22, 30, 30]);
      for (const v of [-.045, 0, .045]) this.line([-108, -68].map(y => this.pr(m.x + R * .84 * Math.cos(a + v), y, m.z + R * .84 * Math.sin(a + v))), tone(pale(IRON), .5), 1, 1.8 * q[2]);
    }
    // The turntable is a gear wheel.
    const teeth = cog(R - 3, R + 11, 44, spin), lo = flat(this, m, -15, teeth), hi = flat(this, m, 0, teeth);
    fill(g, lo, tone(brass, .3));
    for (const [from, to, k] of [[-1, -.3, .95], [-.3, .35, .66], [.35, 1.01, .42]]) { g.beginPath(); for (let i = 0; i < hi.length; i++) { const j = (i + 1) % hi.length, a = (teeth[i][1] + teeth[j][1] + (j ? 0 : TAU)) / 2, x = Math.cos(a); if (Math.sin(a) < .25 && x >= from && x < to) add(g, [hi[i], hi[j], lo[j], lo[i]]); } g.fillStyle = rgba(tone(brass, k), 1); g.fill(); }
    path(g, hi); g.fillStyle = turned(g, q[0], q[1], brass, .6); g.fill();
    fill(g, this.ring(m, R * .935, 0), tone(brass, .36)); const bezel = this.ring(m, R * .915, 0); path(g, bezel); g.fillStyle = turned(g, q[0], q[1], tone(brass, 1.12), 3.4); g.fill();
    // The gauge: how many of its agents are at work.
    const face = this.ring(m, R * .87, 0), w = R * q[2]; path(g, face); const f = g.createLinearGradient(q[0] - .7 * w, q[1] - .6 * w, q[0] + .6 * w, q[1] + .5 * w); f.addColorStop(0, rgba(pale([58, 92, 94]), 1)); f.addColorStop(.42, rgba(pale(FACE), 1)); f.addColorStop(1, rgba(pale(tone(FACE, .72)), 1)); g.fillStyle = f; g.fill();
    const dial = u => 1.25 * Math.PI - u * 1.5 * Math.PI, on = (r, a) => this.pr(m.x + r * R * Math.cos(a), 0, m.z + r * R * Math.sin(a)), mark = pale(IVORY);
    this.line(Array.from({ length: 13 }, (_, i) => on(.815, dial(.8 + .2 * i / 12))), pale([214, 60, 42]), 1, 6.5 * q[2]);
    for (const major of [0, 1]) { g.beginPath(); for (let i = 0; i <= 40; i++) if (i % 4 === 0 === !!major) { const a = dial(i / 40), p = on(.84, a), o = on(major ? .745 : .79, a); g.moveTo(p[0], p[1]); g.lineTo(o[0], o[1]); } g.strokeStyle = rgba(mark, major ? 1 : .75); g.lineWidth = (major ? 2.8 : 1.4) * q[2]; g.stroke(); }
    g.fillStyle = rgba(mark, .95); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 21px Besley, serif';
    for (let i = 0; i <= 10; i += 2) { const a = dial(i / 10), x = m.x + .645 * R * Math.cos(a), z = m.z + .645 * R * Math.sin(a), e = this.pr(x, 0, z), r = this.pr(x + 1, 0, z), d = this.pr(x, 0, z - 1); g.save(); g.transform(r[0] - e[0], r[1] - e[1], d[0] - e[0], d[1] - e[1], e[0], e[1]); g.fillText(String(i * 10), 0, 0); g.restore(); }
    g.textBaseline = 'alphabetic';
    const a = dial(now.load + (work ? .008 * Math.sin(t * 9) : 0)), hand = [[.73, 0], [.1, .24], [-.2, .34], [-.2, -.34], [.1, -.24]].map(([r, o]) => [m.x + R * (r * Math.cos(a) - .17 * o * Math.sin(a)), m.z + R * (r * Math.sin(a) + .17 * o * Math.cos(a))]);
    fill(g, hand.map(([x, z]) => this.pr(x + 5, 1, z - 5)), [0, 8, 10], .5); fill(g, hand.map(([x, z]) => this.pr(x, 5, z)), pale([232, 84, 58]));
    if (hot) { const u = .5 + .5 * Math.sin(t * 3); this.line(this.ring(m, R * .9, 1), INK, .5, 7); this.line(this.ring(m, R * .9, 1), C.ask, .78 + .22 * u, 4.4); }
    engine(this, m, now.turn, work, pale, t);
  },
  agent(s, p, e, t) {
    const g = this.g, on = busy(s), asks = s.state === 'asks', w0 = hash(s.key) * TAU, ahead = p[1] < 80, off = s.state === 'failed' ? .8 : s.quiet && !asks ? .4 : 0, c = mix(C[s.tool], DULL, off), brass = mix(BRASS, DULL, off * .8), x = p[0], z = p[2];
    const y = ahead ? 54 : p[1] - 14 + (on ? 11 * Math.sin(t * 2.6 + w0) : -16), r = 25, foot = y - (s.tool === 'claude' ? 1.12 : 1.3) * r;
    if (ahead) {                                                                            // a pathfinder goes ahead on a wheel
      const wheel = this.pr(x, 15, z), k = wheel[2]; fill(g, this.ring({ x: x + 8, z: z - 4 }, 22, FLOOR * .02, 0, TAU, 20), [4, 16, 18], .5);
      path(g, plain(wheel[0], wheel[1], cog(15 * k, 19 * k, 14, t * 2))); g.fillStyle = turned(g, wheel[0], wheel[1], brass, t * 2); g.fill(); g.strokeStyle = rgba(tone(brass, .4), 1); g.lineWidth = 1; g.stroke(); g.fillStyle = rgba(FACE, 1); g.beginPath(); g.arc(wheel[0], wheel[1], 5 * k, 0, TAU); g.fill();
    } else {                                                                                // the others stand on a piston, which moves while they work
      fill(g, this.ring({ x: x + 12, z: z - 2 }, 24, 1, 0, TAU, 20), [0, 10, 12], .42);
      tube(this, x, z, 15, 0, 13, 5, brass); tube(this, x, z, 8.5, 5, 8.5, 34, mix(IRON, DULL, off)); tube(this, x, z, 10, 31, 10, 36, brass); if (foot > 36) tube(this, x, z, 4.4, 36, 4.4, foot, [204, 214, 212]);
      if (on) steam(this, x + 8, 34, z - 6, t, { n: 4, up: 20, r: 2, wide: 11, a: .6, side: 26, speed: .8, id: w0 / TAU });
    }
    if (asks) whistle(this, x, y, z, t);
    if (s.tool === 'claude') helmet(this, x, y, z, r, on ? w0 + t * .55 : -Math.PI / 2 + .35 * Math.sin(t * .4 + w0), c, brass, s.state === 'failed' ? 0 : on ? .82 + .18 * Math.sin(t * 5 + w0) : asks ? .7 : .12);
    else valve(this, x, y, z, r, c, brass, on || asks, t, w0);
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) {                                                         // helpers are small wheels around it
      const w = t * .7 + i * TAU / n, q = this.pr(x + 60 * Math.cos(w), y + 9 * Math.sin(w * 1.7 + i), z + 60 * Math.sin(w)), k = q[2], pts = plain(q[0], q[1], cog(8.6 * k, 11.6 * k, 9, t * (i % 2 ? 2 : -2))); fill(g, pts, tone(c, .5)); path(g, pts.map(([u, v]) => [u - .9 * k, v - 1.1 * k])); g.fillStyle = turned(g, q[0], q[1], c, .4); g.fill(); g.fillStyle = rgba(INK, 1); g.beginPath(); g.arc(q[0] - .9 * k, q[1] - 1.1 * k, 2.9 * k, 0, TAU); g.fill();
    }
  },
  // Trouble makes smoke: black where nothing works any more, gray where it is only quiet.
  stuck(p, e, kind, t) {
    const bad = kind === 'circles' || kind === 'stopped', y = p[1] + 26;
    steam(this, p[0], y, p[2], t, { n: bad ? 12 : 7, up: bad ? 120 : 84, r: 6, wide: bad ? 30 : 18, a: bad ? .95 : .7, c: bad ? [58, 48, 50] : [172, 180, 176], side: 30, speed: .22 });
    if (bad) for (let i = 0; i < 9; i++) { const u = (t * .7 + rnd('s' + i)) % 1, q = this.pr(p[0] + (rnd('a' + i) - .5) * 90 * u, y + 66 * u - 60 * u * u, p[2] - 8); this.g.fillStyle = rgba(i % 2 ? C.bad : [255, 170, 120], 1 - u); this.g.beginPath(); this.g.arc(q[0], q[1], 2.4 * q[2], 0, TAU); this.g.fill(); }
    if (kind === 'circles') this.around({ x: p[0], z: p[2] }, C.bad, t);
  },
  // A signal arm for every step of a way.
  flag(x, z, high, t, last) {
    const g = this.g, top = high + 6, k = this.pr(x, top, z)[2], c = last ? C.ask : IVORY, tip = this.pr(x, top - 7, z), l = (last ? 30 : 23) * k, d = (last ? 9 : 7) * k, a = -.32 + .05 * Math.sin(t * 2);
    tube(this, x, z, 6, 0, 4, 5, IRON); tube(this, x, z, 2.1, 5, 1.7, top, [214, 220, 214]); const q = (u, v) => [tip[0] + u * Math.cos(a) - v * Math.sin(a), tip[1] + u * Math.sin(a) + v * Math.cos(a)];
    fill(g, [q(-7 * k, -d / 2), q(l, -d / 2), q(l - 4 * k, 0), q(l, d / 2), q(-7 * k, d / 2)], c); g.strokeStyle = rgba(INK, .9); g.lineWidth = 1; g.stroke(); fill(g, [q(l * .62, -d / 2), q(l * .8, -d / 2), q(l * .72, 0), q(l * .8, d / 2), q(l * .62, d / 2), q(l * .54, 0)], last ? INK : [196, 52, 38]); const e = this.pr(x, top, z); ball(g, e[0], e[1], 3.4 * k, BRASS);
  },
  // Messages go through glass pipes, which leave straight up and turn at the ceiling.
  route: (p, q, y) => { const high = y + 74; return u => { const v = Math.max(0, Math.min(1, (u - .13) / .74)), s = v * v * (3 - 2 * v), lift = 1 - (2 * u - 1) ** 8, low = p[1] + (q[1] - p[1]) * s; return [p[0] + (q[0] - p[0]) * s, low + (high - low) * lift, p[2] + (q[2] - p[2]) * s]; }; },
  pipe(pts, fresh) {
    const a = fresh === 1 ? 1 : .6; this.line(pts, [10, 34, 36], .5 * a, 10.5); this.line(pts, [178, 224, 220], .5 * a, 9); this.line(pts, [44, 104, 104], .62 * a, 6.4); this.line(pts.map(([x, y]) => [x - 1.4, y - 1.8]), [255, 255, 255], .75 * a, 1.2);
    for (const i of [4, 16, 28]) { const p = pts[i], q = pts[i + 1], w = Math.atan2(q[1] - p[1], q[0] - p[0]), g = this.g; g.save(); g.translate(p[0], p[1]); g.rotate(w); g.globalAlpha = a; g.fillStyle = metal(g, 0, 0, BRASS, -7, 7); g.fillRect(-3, -7, 6, 14); g.restore(); }
  },
  carry(e, was_, c) {
    const g = this.g, w = Math.atan2(e[1] - was_[1], e[0] - was_[0]); g.save(); g.translate(e[0], e[1]); g.rotate(w); g.fillStyle = metal(g, 0, 0, BRASS, -5, 5); g.beginPath(); g.roundRect(-13, -4.6, 26, 9.2, 4); g.fill(); g.fillStyle = metal(g, 0, 0, c, -5.5, 5.5); g.fillRect(-10, -5.2, 6, 10.4); g.fillRect(4, -5.2, 6, 10.4); g.restore();
  },
  // The name of a machine is engraved in brass.
  sign(x, y, w, up) {
    const g = this.g, h0 = 46, l = x - w - 12, r = 2 * w + 24, c = up ? [214, 168, 98] : [70, 84, 84]; g.save(); g.shadowColor = 'rgba(0,12,14,.6)'; g.shadowBlur = 10; g.shadowOffsetY = 4; g.fillStyle = rgba(tone(c, .34), 1); g.beginPath(); g.roundRect(l - 2, y - 2, r + 4, h0 + 4, 7); g.fill(); g.restore();
    const f = g.createLinearGradient(l, y, l + r * .8, y + h0); [1.36, 1.02, 1.3, .94, 1.12, .84].forEach((k, i) => f.addColorStop(i / 5, rgba(tone(c, k), 1))); g.fillStyle = f; g.beginPath(); g.roundRect(l, y, r, h0, 5); g.fill(); g.strokeStyle = rgba(tone(c, .5), .8); g.lineWidth = 1; g.beginPath(); g.roundRect(l + 3.5, y + 3.5, r - 7, h0 - 7, 3); g.stroke();
    for (const [u, v] of [[8, 8], [r - 8, 8], [8, h0 - 8], [r - 8, h0 - 8]]) { ball(g, l + u, y + v, 2.8, tone(c, .8)); g.strokeStyle = rgba(tone(c, .3), 1); g.lineWidth = .9; g.beginPath(); g.moveTo(l + u - 1.7, y + v + 1.1); g.lineTo(l + u + 1.7, y + v - 1.1); g.stroke(); }
  },
  // The login: a wheel, six wheels that go around it, and the ring that holds them.
  iris(t, W, H) {
    const g = this.g, x = W / 2, y = H / 2, S = 48, P = 24, F = S + 2 * P, r = Math.max(H * .265, 190), m = r / S, sun = t * .16, arm = sun * S / (S + F), wheel = (px, py, n, turn, c, holes) => {
      const outline = plain(px, py, cog((n - 1.25) * m, (n + 1) * m, n, turn)), open = holes ? arms(holes, n * m * .26, n * m * .74, turn, .14).map(o => plain(px, py, o)) : [];
      g.save(); g.shadowColor = 'rgba(0,14,16,.6)'; g.shadowBlur = 16; g.shadowOffsetX = 5; g.shadowOffsetY = 9; g.beginPath(); add(g, outline); open.forEach(o => add(g, o)); g.fillStyle = turned(g, px, py, c, .5); g.fill('evenodd'); g.restore(); g.strokeStyle = rgba(tone(c, .42), .9); g.lineWidth = 1.2; g.stroke();
      g.strokeStyle = rgba(tone(c, .5), .7); g.beginPath(); g.arc(px, py, n * m * .86, 0, TAU); g.stroke(); ball(g, px, py, n * m * .13, tone(c, 1.05));
    };
    const spots = Array.from({ length: 6 }, (_, i) => { const w = arm + i * TAU / 6; return [w, x + (S + P) * m * Math.cos(w), y + (S + P) * m * Math.sin(w), drives(S, sun, w, P)]; }), [w, , , turn] = spots[0], hold = w + (turn - w) * P / F + Math.PI / F;
    g.save(); g.shadowColor = 'rgba(0,14,16,.55)'; g.shadowBlur = 18; g.shadowOffsetY = 8; g.beginPath(); g.arc(x, y, (F + 9) * m, 0, TAU); g.closePath(); add(g, plain(x, y, cog((F + 1.25) * m, (F - 1) * m, F, hold))); g.fillStyle = turned(g, x, y, [58, 112, 100], 1); g.fill('evenodd'); g.restore();
    for (let i = 0; i < 48; i++) { const a = i * TAU / 48; ball(g, x + (F + 5.2) * m * Math.cos(a), y + (F + 5.2) * m * Math.sin(a), 1.25 * m, BRASS); }
    wheel(x, y, S, sun, [176, 128, 70], 8); spots.forEach(([, px, py, a], i) => wheel(px, py, P, a, i % 2 ? [204, 154, 88] : [190, 104, 70], 5));
    for (let i = 0; i < 26; i++) { const u = (rnd('i' + i) + t * (.02 + .03 * rnd('v' + i))) % 1, q = 70 + 190 * u, px = W * rnd('p' + i) + 50 * Math.sin(t * .2 + i), py = H * 1.08 - H * .5 * u; const f = g.createRadialGradient(px, py, 0, px, py, q); f.addColorStop(0, rgba(STEAM, .34 * Math.min(1, u * 5) * (1 - u))); f.addColorStop(1, rgba(STEAM, 0)); g.fillStyle = f; g.fillRect(px - q, py - q, 2 * q, 2 * q); }
  },
};
SKINS.steam = Object.assign(steampunk, { sky: hall });

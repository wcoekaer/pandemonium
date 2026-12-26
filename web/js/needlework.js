// Needlework: the whole console is one piece of indigo linen, seen from above. Every machine is a hoop, and every agent is a picture that
// stitches itself, Claude a fox and Codex a whale: the fuller its context, the more of the picture is there. The pattern in the cloth is
// hitomezashi, where every line of stitches starts either up or down. Here the names of your machines decide that one way, and today's
// date the other, so it is a new cloth every day. `this` is the Holo, as in skins.js.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone } from './skins.js';
import { rnd, mix, busy, fill, card, raise } from './shade.js';

export const look = {
  bad: [222, 62, 74], blend: 'source-over', wave: { holo: [240, 230, 208], claude: [255, 146, 86], codex: [128, 168, 255], blend: 'source-over' },
  quiet: '#b6bfdc', small: '#c5cde6', wrong: '#ffb0ae', needs: '#ffdf58', shadow: '#141b3a', names: '#22305f', says: '#4a5680', ui: 'Figtree',
  term: { background: '#0f1530', foreground: '#e9e6dc', cursor: '#f0e6d0', selectionBackground: '#f0e6d044', black: '#1c2548', red: '#ff7f84', green: '#9ad6ae', yellow: '#ffdc56', blue: '#93b4ff', magenta: '#e0a4d6', cyan: '#94d6dc', white: '#f4f0e4',
    brightBlack: '#808bb4', brightRed: '#ffb0ae', brightGreen: '#c0ead0', brightYellow: '#ffeb9a', brightBlue: '#bccfff', brightMagenta: '#efc8e8', brightCyan: '#bfe9ed', brightWhite: '#ffffff' },
};

const INDIGO = [34, 46, 92], NIGHT = [18, 25, 54], LINEN = [238, 229, 208], ECRU = [252, 247, 234], PENCIL = [112, 122, 162], OAK = [196, 146, 98], STEEL = [214, 220, 232], BRASS = [190, 158, 108], SAGE = [112, 146, 112], ROSE = [196, 108, 124], SLATE = [104, 122, 172];
const P = d => new Path2D(d), SIZE = 1.18, TILT = 1.13;
const pen = (g, p, c, w, a = 1) => { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = rgba(c, a); g.lineWidth = w; g.stroke(p); };
const thread = (g, p, c, w = 2.4) => { pen(g, p, tone(c, .55), w + 1.2); pen(g, p, c, w); };
const dot = (g, x, y, r, c, a = 1) => { g.fillStyle = rgba(c, a); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const turned = (g, x, y, a, f) => { g.save(); g.translate(x, y); g.rotate(a); f(); g.restore(); };

// ---- pictures made of stitches ----

// A closed line through these points, without corners.
const soft = q => q.flatMap((p1, i) => { const n = q.length, p0 = q[(i + n - 1) % n], p2 = q[(i + 1) % n], p3 = q[(i + 2) % n]; return Array.from({ length: 7 }, (_, j) => { const u = j / 7; return [0, 1].map(k => .5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u)); }); });
// Satin stitch: threads side by side that fill a shape. Where it is wide they are shorter, and do not all end at the same place.
function satin(pts, deg, role, seed) {
  const a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), q = pts.map(([x, y]) => [x * ca + y * sa, y * ca - x * sa]), top = Math.min(...q.map(p => p[1])), low = Math.max(...q.map(p => p[1])), out = [];
  for (let v = top + .9, row = 0; v < low; v += 1.95, row++) {
    const cut = []; q.forEach((p, i) => { const n = q[(i + 1) % q.length]; if (p[1] <= v !== n[1] <= v) cut.push(p[0] + (n[0] - p[0]) * (v - p[1]) / (n[1] - p[1])); }); cut.sort((x, y) => x - y);
    for (let i = 0; i + 1 < cut.length; i += 2) { const [s, e] = [cut[i], cut[i + 1]], n = Math.max(1, Math.round((e - s) / 15)), at = [s]; for (let j = 1; j < n; j++) at.push(s + (e - s) * (j + .34 * (row % 3 - 1)) / n); at.push(e); if (row % 2) at.reverse(); for (let j = 0; j + 1 < at.length; j++) { const [x, y] = [at[j], at[j + 1]]; if (Math.abs(x - y) > .8) out.push({ role, shade: Math.floor(3 * rnd(seed + row + ':' + j)), a: [x * ca - v * sa, x * sa + v * ca], b: [y * ca - v * sa, y * sa + v * ca] }); } }
  }
  return out;
}
const line = (pts, shut = true) => { const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(...q) : p.moveTo(...q)); if (shut) p.closePath(); return p; };
function picture(name, parts, knots, extra) {
  const list = [], shapes = [];
  parts.forEach(([role, deg, pts, sharp], i) => { const q = sharp ? pts : soft(pts); list.push(...satin(q, deg, role, name + i)); shapes.push({ p: line(q), upto: list.length }); });
  for (const [role, x1, y1, x2, y2] of extra) list.push({ role, shade: 2, a: [x1, y1], b: [x2, y2] });
  return { list, shapes, knots, made: new Map() };
}
const FOX = picture('fox', [
  ['c', 62, [[-31, -41], [-12, -31], [-20, -28.5], [-27, -19]], 1], ['c', 118, [[11, -41], [-8, -31], [0, -28.5], [7, -19]], 1], ['c', 90, [[-27, -20], [-20, -29], [-10, -31], [0, -29], [7, -20], [3, -9], [-10, 4], [-23, -9]]],
  ['w', 60, [[-27.500, -18], [-17, -14], [-10.500, 3.500], [-22, -7]], 1], ['w', 120, [[7.500, -18], [-3, -14], [-9.500, 3.500], [2, -7]], 1], ['c', 78, [[-13, 2], [-21, 16], [-21, 31], [-8, 36], [10, 36], [18, 30], [14, 12], [2, 1]]], ['w', 90, [[-10, 5], [-15, 14], [-8, 26], [0, 14], [-3, 5]]],
  ['d', 24, [[12, 35], [30, 36], [42, 23], [42, 4], [34, -8], [28, 2], [28, 14], [20, 24]]], ['w', 24, [[42, 6], [41, -9], [33, -21], [26, -9], [28, 3], [35, 4]]], ['k', 90, [[-17, 31], [-18, 37], [-6, 37], [-6, 31]]], ['k', 90, [[2, 31], [2, 37], [14, 37], [12, 31]]],
], [[-17, -14, 2.4], [-3, -14, 2.4], [-10, 2.500, 2.8]], []);
const WHALE = picture('whale', [
  ['c', 98, [[-46, 6], [-44, -9], [-32, -20], [-14, -23], [4, -16], [18, -4], [30, -8], [34, -2], [26, 12], [8, 22], [-16, 25], [-36, 19]]], ['w', 12, [[-45, 10], [-32, 12], [-10, 15], [12, 13], [20, 13], [6, 22], [-16, 25], [-36, 19]]],
  ['d', 52, [[30, -5], [20, -15], [14, -29], [27, -27], [34, -13]]], ['d', 126, [[31, -5], [34, -17], [42, -29], [51, -25], [44, -9]]], ['d', 60, [[-20, 9], [-9, 11], [-1, 28], [-13, 24]]],
], [[-33, -2, 2.6]], [['l', -26, -26, -26, -32], ['l', -27, -34, -31, -40], ['l', -33, -41, -39, -39], ['l', -40, -37, -41, -32], ['l', -25, -34, -21, -40], ['l', -19, -41, -13, -39], ['l', -12, -37, -11, -32]]);
const of = tool => tool === 'claude' ? FOX : WHALE;
// The first n stitches, in one path for every kind of thread.
function sewn(m, n) {
  let o = m.made.get(n); if (o) return o; o = new Map();
  for (let i = 0; i < n; i++) { const s = m.list[i]; if (!o.has(s.role)) o.set(s.role, { all: new Path2D(), by: [new Path2D(), new Path2D(), new Path2D()] }); const r = o.get(s.role); for (const p of [r.all, r.by[s.shade]]) { p.moveTo(...s.a); p.lineTo(...s.b); } }
  m.made.set(n, o); return o;
}
function stitched(g, m, n, c, old = 0) {
  const whole = m.list.length, age = v => old ? mix(v, LINEN, old) : v, dye = { c: age(c), d: age(tone(c, .78)), l: age(tone(c, 1.45)), w: age(ECRU), k: age(INDIGO) }; n = Math.max(0, Math.min(whole, Math.floor(n)));
  g.setLineDash([2.2, 2.6]); for (const s of m.shapes) if (n < s.upto) pen(g, s.p, PENCIL, 1.1, .85); g.setLineDash([]);      // what is still only drawn on the cloth
  for (const [role, { all, by }] of sewn(m, n)) { pen(g, all, tone(dye[role], role === 'w' ? .72 : .58), 2.7); by.forEach((p, i) => pen(g, p, tone(dye[role], role === 'w' ? [.93, .98, 1.03][i] : [.9, 1.04, 1.2][i]), 1.6)); }
  for (const s of m.shapes) if (n >= s.upto) pen(g, s.p, age(tone(c, .42)), 1.3);
  if (n >= m.shapes[Math.min(2, m.shapes.length - 1)].upto || m === WHALE && n >= m.shapes[0].upto) for (const [x, y, r] of m.knots) { dot(g, x, y, r, NIGHT); dot(g, x - .7, y - .8, r * .34, ECRU); }
}
// A needle whose point is at x, y; `a` is where the rest of it goes.
const NEEDLE = P('M0 0L9-1.500L35-2.200Q39-2.200 39 0Q39 2.200 35 2.200L9 1.500Z');
function needle(g, x, y, a, k = 1) { g.save(); g.translate(x + 3, y + 5); g.rotate(a); g.scale(k, k); g.fillStyle = rgba(NIGHT, .28); g.fill(NEEDLE); g.restore(); turned(g, x, y, a, () => { g.scale(k, k); pen(g, NEEDLE, [70, 78, 112], 1.6); g.fillStyle = rgba(STEEL, 1); g.fill(NEEDLE); pen(g, P('M31 0H36'), [70, 78, 112], 1.3); pen(g, P('M6-.4H26'), [255, 255, 255], .9); }); }
// It pulls the thread out of one hole and goes down in the next.
function sewing(g, from, to, u, c) { const up = Math.sin(Math.PI * u), v = u * u * (3 - 2 * u), a = -.95 + .3 * up, x = from[0] + (to[0] - from[0]) * v + 15 * up, y = from[1] + (to[1] - from[1]) * v - 21 * up, ex = x + 36 * Math.cos(a), ey = y + 36 * Math.sin(a); thread(g, P(`M${from[0]} ${from[1]}C${from[0] - 14} ${from[1] - 26 - 16 * up} ${ex - 26} ${ey - 16} ${ex} ${ey}`), c, 1.7); needle(g, x, y, a); }
const spool = (g, c, full = 1) => { pen(g, P('M-7-9H7M-7 9H7'), tone(OAK, .5), 6); g.fillStyle = rgba(tone(OAK, .8), 1); g.fillRect(-3.500, -8, 7, 16); if (full) { g.fillStyle = rgba(tone(c, .6), 1); g.fillRect(-6.500, -7, 13, 14); g.fillStyle = rgba(c, 1); g.fillRect(-5.500, -7, 11, 14); pen(g, P('M-5-4L5-5.500M-5 0L5-1.500M-5 4L5 2.500'), tone(c, 1.35), 1); } pen(g, P('M-7-9H7M-7 9H7'), OAK, 3.6); };
const SCISSORS = P('M-4 0L20-7M-4 0L20 7'), BOWS = [P('M-6 2a7 5 .4 1 1-12 6a7 5 .4 1 1 12-6Z'), P('M-6-2a7 5-.4 1 0-12-6a7 5-.4 1 0 12 6Z')], NEST = P('M-13 2C-22-16 12-22 14-4C16 14-18 16-14-2C-10-16 20-10 10 6C0 18-20 4-6-8C6-16 22 4 4 10C-10 14-16-4-2-6C10-6 8 8-2 6');

// ---- the cloth ----

const seen = new Set(); let bits = { key: '' };
function cloth(h, t) {
  const g = h.g, W = innerWidth, H = innerHeight, q = h.far / 1500, step = 54 * Math.max(1, q), nx = 34, nz = 26, d = new Date(), key = [...seen].sort().join() + '|' + d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  if (bits.key !== key) { const [a, b] = key.split('|'); bits = { key, x: Array.from({ length: 2 * nx + 1 }, (_, i) => rnd(a + 'x' + i) > .5 ? 1 : 0), z: Array.from({ length: 2 * nz + 1 }, (_, i) => rnd(b + 'z' + i) > .5 ? 1 : 0) }; }
  const dim = new Path2D(), lit = new Path2D(), sweep = (t * 60) % 5200 - 2600, spots = Object.values(h.under || {}), rows = [];
  for (let j = 0; j <= 2 * nz; j++) rows.push(Array.from({ length: 2 * nx + 1 }, (_, i) => h.pr((i - nx) * step, 0, (j - nz) * step)));
  const sew = (a, b, x, z) => { if (a[0] < -40 && b[0] < -40 || a[0] > W + 40 && b[0] > W + 40 || a[1] < -40 && b[1] < -40 || a[1] > H + 40 && b[1] > H + 40 || a[2] < 0 || spots.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < (R * 1.02) ** 2)) return; const p = Math.abs(x * .8 + z * .6 - sweep) < 90 ? lit : dim, u = .13; p.moveTo(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u); p.lineTo(b[0] - (b[0] - a[0]) * u, b[1] - (b[1] - a[1]) * u); };
  for (let j = 0; j <= 2 * nz; j++) for (let i = 0; i <= 2 * nx; i++) { const x = (i - nx) * step, z = (j - nz) * step; if (i < 2 * nx && (i + bits.z[j]) % 2) sew(rows[j][i], rows[j][i + 1], x + step / 2, z); if (j < 2 * nz && (j + bits.x[i]) % 2) sew(rows[j][i], rows[j + 1][i], x, z + step / 2); }
  const w = 4.6 * step / 54 * h.F / h.far; g.save(); g.translate(1, 1.600); pen(g, dim, NIGHT, w, .55); g.restore(); pen(g, dim, [186, 198, 232], w * .8, .42); pen(g, lit, ECRU, w * .9, .82);
  const f = g.createLinearGradient(0, 0, 0, 104); f.addColorStop(0, 'rgba(27,37,80,.95)'); f.addColorStop(.6, 'rgba(27,37,80,.7)'); f.addColorStop(1, 'rgba(27,37,80,0)'); g.fillStyle = f; g.fillRect(0, 0, W, 104);      // calm behind the bar at the top
}
function above(h) { const p = TILT + h.py * .1; h.sp = Math.sin(p); h.cp = Math.cos(p); }

// A hoop of oak with linen in it, and flowers around the edge that no other machine has.
function hoop(h, m, name, up, hot, t, share = 0) {
  const g = h.g, e = h.pr(m.x, 0, m.z), k = e[2], wood = up ? OAK : mix(OAK, SLATE, .55), linen = up ? LINEN : mix(LINEN, INDIGO, .52);
  fill(g, h.ring({ x: m.x + 13, z: m.z - 17 }, R * 1.13, 0, 0, TAU, 48), NIGHT, .5); fill(g, h.ring(m, R * 1.05, 0, 0, TAU, 60), linen);
  const weave = new Path2D(); for (let i = -11; i <= 11; i++) { const o = i * R / 11.500, l = Math.sqrt(R * R - o * o); for (const [a, b] of [[h.pr(m.x - l, 0, m.z + o), h.pr(m.x + l, 0, m.z + o)], [h.pr(m.x + o, 0, m.z - l), h.pr(m.x + o, 0, m.z + l)]]) { weave.moveTo(a[0], a[1]); weave.lineTo(b[0], b[1]); } } pen(g, weave, tone(linen, .86), 1, .5);
  const leaves = [new Path2D(), new Path2D(), new Path2D(), new Path2D()], holes = new Path2D(), n = 26 + Math.floor(8 * rnd(name + 'n')), kind = Math.floor(3 * rnd(name + 'k')), at = (r, a) => h.pr(m.x + r * Math.cos(a), 0, m.z + r * Math.sin(a)), put = (p, a, b) => { p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]); holes.moveTo(a[0] + 1.2, a[1]); holes.arc(a[0], a[1], 1.2, 0, TAU); };
  for (let i = 0; i < n; i++) { const a = i * TAU / n; if (i % 4 === kind) { const c = at(R * .905, a); for (let j = 0; j < 6; j++) { const u = j * TAU / 6, r = 12 * k; put(leaves[i % 8 < 4 ? 1 : 2], [c[0] + r * .3 * Math.cos(u), c[1] + r * .3 * Math.sin(u)], [c[0] + r * Math.cos(u), c[1] + r * Math.sin(u)]); } leaves[3].moveTo(c[0], c[1]); leaves[3].lineTo(c[0] + .1, c[1]); } else { const s = i % 2 ? 1 : -1; put(leaves[0], at(R * .905, a - .07), at(R * .905, a + .07)); put(leaves[0], at(R * .905, a), at(R * (.905 + .055 * s), a + .08)); } }
  if (up) { [SAGE, ROSE, SLATE].forEach((c, i) => { pen(g, leaves[i], tone(c, .6), 4.6 * k); pen(g, leaves[i], c, 3 * k); }); pen(g, leaves[3], INDIGO, 6 * k); } else { g.fillStyle = rgba(NIGHT, .75); g.fill(holes); }
  // In the middle a rosette. It has as many red threads as the machine is busy.
  const rays = [new Path2D(), new Path2D()]; for (let i = 0; i < 24; i++) { const a = Math.PI / 2 - i * TAU / 24, p = i < Math.round(24 * share) ? 1 : 0, l = i % 2 ? .13 : .18; rays[p].moveTo(...at(R * .06, a).slice(0, 2)); rays[p].lineTo(...at(R * l, a).slice(0, 2)); } if (up) { pen(g, rays[0], tone(SLATE, 1.25), 3 * k, .8); pen(g, rays[1], ROSE, 3.6 * k); }
  const ring = h.ring(m, R * 1.08, 0, 0, TAU, 72); h.line(ring, tone(wood, .45), 1, 25 * k); h.line(ring, wood, 1, 21 * k); h.line(h.ring({ x: m.x - 2, z: m.z + 3 }, R * 1.105, 0, 0, TAU, 72), tone(wood, 1.25), .9, 4 * k); h.line(h.ring(m, R * 1.055, 0, 0, TAU, 72), tone(wood, .62), 1, 2.2 * k);
  if (hot) { g.setLineDash([17 * k, 13 * k]); g.lineDashOffset = -t * 22 * k; g.lineCap = 'butt'; h.line(ring, tone(C.ask, .6), 1, 25 * k); h.line(ring, C.ask, 1, 21 * k); g.setLineDash([]); g.lineDashOffset = 0; g.lineCap = 'round'; }
  card(h, m.x, 0, m.z + R * 1.08, 1, g => { for (const x of [-11, 11]) { g.fillStyle = rgba(tone(BRASS, .5), 1); g.fillRect(x - 6, -17, 12, 27); g.fillStyle = rgba(BRASS, 1); g.fillRect(x - 4.500, -15.500, 9, 24); } const o = up ? 0 : 9; pen(g, P(`M${-20 - o}-8H${22 + o}`), tone(BRASS, .5), 7); pen(g, P(`M${-20 - o}-8H${22 + o}`), tone(BRASS, 1.2), 4); dot(g, 26 + o, -8, 7.500, tone(BRASS, .5)); dot(g, 26 + o, -8, 6, BRASS); });
}

const kinds = new WeakMap(), dark = new Set(), stood = new Map();
const full = s => Math.min(1, (s.context || 0) / (s.window_size || (s.context > 200000 || /fable|opus-5|sonnet-5/.test(s.model || '') ? 1e6 : 2e5)));
const needlework = {
  ground(t) { above(this); raise(this); this.far *= 1.05; this.cY -= this.F * .075; cloth(this, t); this.under = {}; },
  place(s, m, i, n, t) {
    const inner = n > 7 && i % 2 === 1, a = (i + .5) / n * TAU + m.x * .002 + .4, r = R * (n === 1 ? .5 : n > 7 ? inner ? .4 : .72 : .57), want = [m.x + r * Math.cos(a), 2, m.z + r * Math.sin(a)], was = stood.get(s.key), now = !was || t === 4 ? want : was.map((v, j) => v + (want[j] - v) * .06);
    stood.set(s.key, now); if (stood.size > 400) stood.delete(stood.keys().next().value); return Object.assign([...now], { size: n > 7 ? .74 : n > 5 ? .92 : 1 });
  },
  // Chain stitch from hoop to hoop. When a machine is gone somebody pulled it out: the holes are still there.
  road(a, b, up, t) {
    const g = this.g, d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], from = R * 1.15, len = d - 2 * from; if (len < 20) return; const at = (s, o) => this.pr(a.x + u[0] * (from + s) - u[1] * o, 0, a.z + u[1] * (from + s) + u[0] * o), n = Math.max(3, Math.round(len / 25)), run = (t * .55) % 1 * (n + 4) - 2, k = at(len / 2, 0)[2], loops = [new Path2D(), new Path2D()], holes = new Path2D();
    for (let i = 0; i < n; i++) { const s = len * i / n, e = at(s, 0), l = at(s + 16, -11), r = at(s + 16, 11), f = at(s + 29, 0), p = loops[up && Math.abs(i - run) < 1.6 ? 1 : 0]; p.moveTo(e[0], e[1]); p.quadraticCurveTo(l[0], l[1], f[0], f[1]); p.quadraticCurveTo(r[0], r[1], e[0], e[1]); holes.moveTo(e[0] + 2.4, e[1]); holes.arc(e[0], e[1], 2.4, 0, TAU); }
    if (up) { pen(g, loops[0], NIGHT, 7 * k, .7); pen(g, loops[0], [142, 190, 184], 4.4 * k); pen(g, loops[1], NIGHT, 7.500 * k, .7); pen(g, loops[1], ECRU, 5.4 * k); return; }
    g.fillStyle = rgba([8, 12, 32], .95); g.fill(holes); for (const [s, w] of [[0, 1], [len, -1]]) { const p = [0, 14, 30, 44, 58].map((v, i) => at(s + v * w, [0, 9, -11, 12, 26][i])), q = new Path2D(); q.moveTo(p[0][0], p[0][1]); q.bezierCurveTo(p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]); q.lineTo(p[4][0], p[4][1]); thread(g, q, C.bad, 3.4 * k); }
  },
  platform(m, machine, list, t) { seen.add(machine.name); this.under[machine.id] = m; machine.up ? dark.delete(machine.id) : dark.add(machine.id); hoop(this, m, machine.name, machine.up, list.some(s => s.state === 'asks'), t, Math.min(1, machine.load || 0)); },
  stuck(p, e, kind) { kinds.set(p, kind); },                // its own thread shows it, and that is drawn next
  agent(s, p, e, t) {
    const lost = dark.has(s.machine), kind = lost ? null : kinds.get(p), dead = s.state === 'failed', asks = s.state === 'asks' && !lost, work = busy(s) && !lost, w = hash(s.key), idle = s.quiet && !asks, m = of(s.tool), N = m.list.length, c = lost || dead ? mix(C[s.tool], [118, 118, 134], .78) : C[s.tool];
    const share = .34 + .66 * full(s) ** .6, calm = t === 4, sews = work && s.state === 'working' && !kind, j = sews ? calm ? 9.4 : (t * 1.25 + w * 10) % 10 : 0, n = Math.floor(sews ? N * share - 10 + j : N * share), at = m.list[Math.min(N - 1, Math.max(0, n))], last = m.list[Math.max(0, Math.min(N, n) - 1)];
    card(this, p[0], p[1], p[2], SIZE * (p.size || 1) * (asks ? 1.14 : 1), g => {
      if (asks) {                                           // on a patch of yellow felt, and yellow stitches spread over the cloth
        for (let i = 0; i < 3; i++) { const u = (t * .32 + i / 3) % 1, r = 56 + 66 * u; g.globalAlpha = 1 - u; g.setLineDash([9, 7]); const q = new Path2D(); q.arc(0, 0, r, 0, TAU); pen(g, q, tone(C.ask, .5), 5.400); pen(g, q, C.ask, 3.6); } g.setLineDash([]); g.globalAlpha = 1;
        const b = 55 + 1.6 * Math.sin(t * 5); dot(g, 2, 5, b + 1, NIGHT, .3); dot(g, 0, 0, b, tone(C.ask, .72)); dot(g, 0, 0, b - 1.6, C.ask); const q = new Path2D(); for (let i = 0; i < 40; i++) { const a = i * TAU / 40; q.moveTo(b * Math.cos(a), b * Math.sin(a)); q.lineTo((b - 7) * Math.cos(a), (b - 7) * Math.sin(a)); } q.moveTo(b, 0); q.arc(0, 0, b, 0, TAU); pen(g, q, INDIGO, 1.8);
      }
      if (kind === 'circles') { const q = new Path2D(), a = t * 2.6 + w * TAU, pt = a => { const r = 47 + 6 * Math.sin(a * 2.8); return [r * Math.cos(a), r * Math.sin(a)]; }; for (let i = 0; i <= 150; i++) { const v = pt(a - i * .125); i ? q.lineTo(...v) : q.moveTo(...v); } thread(g, q, C.bad, 2.4); stitched(g, m, n, c); needle(g, ...pt(a + .1), a - Math.PI / 2 + .1); return; }
      if (s.state === 'command' && work && !kind) { const a = calm ? 4.6 : (t * .62 + w * 5) % 1 * TAU, q = new Path2D(); for (let i = 0; i < 26; i++) { const b = i * TAU / 26; if (b > a) break; q.moveTo(47 * Math.cos(b), 47 * Math.sin(b)); q.lineTo(47 * Math.cos(b + .16), 47 * Math.sin(b + .16)); } thread(g, q, c, 2.6); stitched(g, m, n, c); const u = (a / TAU * 26) % 1; sewing(g, [47 * Math.cos(a), 47 * Math.sin(a)], [47 * Math.cos(a + .2), 47 * Math.sin(a + .2)], u, c); return; }
      stitched(g, m, n, c, idle ? .42 : 0);
      if (dead) {                                           // a tear, and somebody who tried to mend it
        const tear = P('M-34 14L-20 4L-24-2L-6-6L-9-13L12-16L8-23L32-30L20-14L23-8L4 0L7 6L-12 12L-9 18Z'); pen(g, tear, tone(LINEN, .7), 4); g.fillStyle = rgba(NIGHT, 1); g.fill(tear); pen(g, P('M-34 14l-7 5M-34 14l-8 0M32-30l7-5M32-30l8-1M-9 18l2 7M8-23l-3-7M23-8l7 3M-24-2l-7-3'), tone(LINEN, .8), 1.3); thread(g, P('M-27-2L-15 15M-15-8L-4 9M-1-16L9 2M12-25L20-9'), C.bad, 2.6); return;
      }
      if (kind === 'stopped') { g.save(); g.translate(...at.a); thread(g, NEST, C.bad, 2.6); thread(g, P('M10 4C24 10 20 24 34 26'), C.bad, 2.4); g.restore(); needle(g, at.a[0] + 24, at.a[1] + 44, -.95); return; }
      if (kind === 'silent') {                              // nobody has touched it, and there is a moth
        const f = Math.sin(t * .7 + w * 9) > .86 ? .35 + .65 * Math.abs(Math.sin(t * 16)) : 1, wing = P('M0-2C8-16 24-16 24-6C24 2 10 6 1 6Z'), low = P('M1 4C10 4 17 9 13 15C8 19 2 12 0 8Z'); turned(g, 14, -12, .5, () => { g.fillStyle = rgba(NIGHT, .25); g.beginPath(); g.ellipse(3, 6, 22 * f, 11, 0, 0, TAU); g.fill(); for (const v of [-1, 1]) { g.save(); g.scale(v * f * 1.1, 1.1); for (const [q, d] of [[low, [176, 164, 150]], [wing, [206, 194, 176]]]) { pen(g, q, [92, 82, 84], 1.8); g.fillStyle = rgba(d, 1); g.fill(q); } dot(g, 14, -6, 3.4, [92, 82, 84]); dot(g, 14, -6, 1.6, ECRU); g.restore(); } pen(g, P('M0-7V9'), [92, 82, 84], 5); pen(g, P('M-1-9Q-4-16-9-17M1-9Q4-16 9-17'), [92, 82, 84], 1.4); }); return;
      }
      if (kind === 'left') { thread(g, P(`M${last.b}C${last.b[0] + 20} ${last.b[1] + 6} ${last.b[0] + 12} ${last.b[1] + 22} ${last.b[0] + 26} ${last.b[1] + 24}`), c, 1.8); turned(g, 27, 32, .5, () => { for (const [q, v] of [[NIGHT, 5.500], [STEEL, 3.4]]) { pen(g, SCISSORS, q, v); for (const b of BOWS) pen(g, b, q === STEEL ? ROSE : q, v); } dot(g, 1, 0, 1.8, NIGHT); }); return; }
      if (sews) sewing(g, last.b, at.a, j % 1, c);
      else if (asks) { thread(g, P('M26 20C44 30 46 4 40-12'), c, 1.8); needle(g, 30, 14 + 4 * Math.sin(t * 5), -1.2, 1.1); }
      else if (!lost && !idle) { thread(g, P('M30 26C38 40 14 46 6 42'), c, 1.8); needle(g, -6, 44, -.12, .95); }      // done: the needle rests in the cloth
      if (kind === 'full') turned(g, 40, 28, .4, () => { g.scale(1.3, 1.3); spool(g, c, 0); }); else if (kind) { thread(g, P('M-46 30C-20 44 6 22 46 38M-46 40C-16 22 14 46 46 26'), C.bad, 2.4); }
    });
    const n1 = Math.min(12, s.helpers.length); for (let i = 0; i < n1; i++) { const a = t * .5 + i * TAU / n1 + w * TAU; card(this, p[0] + 64 * Math.cos(a), 3, p[2] + 64 * Math.sin(a), .92, g => { dot(g, 2, 4, 10, NIGHT, .25); turned(g, 0, 0, a * 2, () => spool(g, tone(c, 1.1))); }); }
  },
  // Pins with heads of glass.
  flag(x, z, high, t, last) { card(this, x, 0, z, last ? 1.35 : 1, g => { pen(g, P('M2 3L16-8'), NIGHT, 2, .4); pen(g, P('M0 0L9-27'), [70, 78, 112], 3); pen(g, P('M0 0L9-27'), STEEL, 1.6); if (last) dot(g, 10, -30, 15 + 2 * Math.sin(t * 4), C.ask, .3); dot(g, 10, -30, 8, NIGHT); dot(g, 10, -30, 6.600, last ? C.ask : ROSE); dot(g, 8, -32, 2, [255, 255, 255], .9); }); },
  // A thread through the cloth, from the one to the other, and a needle that pulls it.
  route(p, q) { const dx = q[0] - p[0], dz = q[2] - p[2], b = .2; return u => [p[0] + dx * u - dz * b * Math.sin(Math.PI * u), 3, p[2] + dz * u + dx * b * Math.sin(Math.PI * u)]; },
  pipe(pts, fresh) { const g = this.g, k = pts[16][2]; g.setLineDash([15 * k, 12 * k]); this.line(pts, NIGHT, .8 * fresh, 8 * k); this.line(pts, ECRU, fresh === 1 ? 1 : .8, 5 * k); g.setLineDash([]); },
  carry(e, was, c) { const g = this.g, k = (e[2] || .6) * 1.15 + .15, a = Math.atan2(e[1] - was[1], e[0] - was[0]), own = c[2] > c[0] ? tone(c, 1.35) : c; g.save(); g.translate(e[0], e[1]); g.rotate(a); thread(g, P(`M${-36 * k} 0C${-52 * k} ${-9 * k} ${-62 * k} ${10 * k} ${-80 * k} 0`), own, 3.2 * k); g.restore(); needle(g, e[0], e[1], a + Math.PI, k); },
  // A patch with a name, as on a shirt for work.
  sign(x, y, w, up) {
    const g = this.g, l = x - w - 16, v = 2 * w + 32, box = (o, r) => { const p = new Path2D(); p.roundRect(l + o, y - 5 + o, v - 2 * o, 54 - 2 * o, r); return p; }, rim = up ? ROSE : C.bad; g.shadowBlur = 0; g.fillStyle = rgba(NIGHT, .5); g.save(); g.translate(3, 5); g.fill(box(0, 27)); g.restore(); g.fillStyle = rgba(tone(rim, .7), 1); g.fill(box(0, 27)); g.setLineDash([2.4, 1.4]); g.lineCap = 'butt'; g.strokeStyle = rgba(rim, 1); g.lineWidth = 5; g.stroke(box(2.500, 24.500)); g.setLineDash([]); g.fillStyle = up ? rgba(ECRU, 1) : '#4c2240'; g.fill(box(5, 22));
    return 0;
  },
  tall: (s, kind, k) => (s.state === 'asks' ? 66 : 52) * k,
  broad: (s, kind, k) => (s.state === 'asks' ? 80 : kind === 'circles' || s.state === 'command' ? 72 : 62) * k - 16,
  tag(r, side, title, line) {
    const g = this.g, w0 = g.measureText(title).width; g.font = '500 13px Figtree, sans-serif'; const w = Math.max(w0, g.measureText(line).width), x = side === 'left' ? r[0] + 4 : side === 'right' ? r[2] - 4 - w : (r[0] + r[2] - w) / 2, blur = g.shadowBlur; g.shadowBlur = 0; g.fillStyle = 'rgba(22,30,64,.93)'; g.beginPath(); g.roundRect(x - 10, r[1] - 4, w + 20, r[3] - r[1] + 8, 6); g.fill(); g.setLineDash([4, 3]); g.lineCap = 'butt'; g.strokeStyle = 'rgba(240,230,208,.6)'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(x - 7.500, r[1] - 1.500, w + 15, r[3] - r[1] + 3, 4); g.stroke(); g.setLineDash([]); g.lineCap = 'round'; g.shadowBlur = blur;
  },
  // The login: both pictures are made while you type.
  iris(t, W, H) {
    const g = this.g; this.far = 1500; this.F = Math.max(W * .82, H * 1.15); this.cx = W / 2; this.cY = H * .52; this.sy = Math.sin(this.px * .12); this.cy = Math.cos(this.px * .12); above(this); const k = this.F / 1500, big = Math.min(1.35, H * .4 / (R * k * 1.08)), o = Math.max(W * .34 / k, 0), M = [{ x: -o / big, z: 0 }, { x: o / big, z: 0 }];
    this.under = {}; cloth(this, t); this.F *= big; g.setLineDash([16 * k, 12 * k]); const pts = Array.from({ length: 41 }, (_, i) => this.pr(M[0].x + 2 * M[1].x * i / 40, 0, 190 * Math.sin(i / 40 * TAU))); this.line(pts, NIGHT, .7, 9 * k); this.line(pts, ECRU, 1, 5.600 * k); g.setLineDash([]);
    ['claude', 'codex'].forEach((tool, i) => { hoop(this, M[i], tool, true, false, t); const m = of(tool), N = m.list.length, u = t === 4 ? 1 : Math.min(1, ((t * .032 + i * .37) % 1) * 1.35), v = N * u, n = Math.floor(v); fill(g, this.ring(M[i], R * .2, 0, 0, TAU, 24), LINEN); card(this, M[i].x, 0, M[i].z, 3, g => { stitched(g, m, n, C[tool]); if (n < N) { g.save(); const s = m.list[n], b = m.list[Math.max(0, n - 1)].b; g.translate(...b); g.scale(.6, .6); sewing(g, [0, 0], [(s.a[0] - b[0]) / .6, (s.a[1] - b[1]) / .6], v % 1, C[tool]); g.restore(); } }); });
  },
};

// The linen itself; on a phone with a little of the pattern, and both pictures.
function linen(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, f = g.createRadialGradient(W / 2, H * .46, 100, W / 2, H * .5, W * .66); f.addColorStop(0, '#33437f'); f.addColorStop(.6, '#28356a'); f.addColorStop(1, '#1b2550'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (let i = 0; i < H; i += 3) { g.fillStyle = `rgba(150,170,230,${.03 + .05 * rnd('ly' + i)})`; g.fillRect(0, i, W, 1.2); } for (let i = 0; i < W; i += 3) { g.fillStyle = `rgba(8,12,36,${.06 + .1 * rnd('lx' + i)})`; g.fillRect(i, 0, 1.2, H); }
  if (innerWidth >= 820) return;
  const day = new Date().toDateString(), s = 34, p = new Path2D(); for (let j = 0; j <= H / s; j++) for (let i = 0; i <= W / s; i++) { if ((i + (rnd(day + j) > .5 ? 1 : 0)) % 2) { p.moveTo(i * s + 4, j * s); p.lineTo(i * s + s - 4, j * s); } if ((j + (rnd('col' + i) > .5 ? 1 : 0)) % 2) { p.moveTo(i * s, j * s + 4); p.lineTo(i * s, j * s + s - 4); } } pen(g, p, [186, 198, 232], 2.6, .3);
  for (const [m, x, col] of [[FOX, 690, [236, 108, 44]], [WHALE, 910, [66, 108, 220]]]) { g.save(); g.translate(x, 880); dot(g, 0, 0, 99, tone(OAK, .5)); dot(g, 0, 0, 96, OAK); dot(g, 0, 0, 86, LINEN); g.scale(1.45, 1.45); stitched(g, m, m.list.length, col); g.restore(); }
}
SKINS.needlework = Object.assign(needlework, { sky: linen });

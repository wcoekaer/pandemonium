// Moonshot: July 1969, seen from above the Moon. Every machine is a landing site that says Go, Hold or No go. Claude is a lander with
// four legs, Codex a capsule on top of its engine. `this` is the Holo, as in skins.js.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, faces, fill, solid } from './shade.js';

export const look = {
  bad: [240, 72, 56], blend: 'source-over', wave: { holo: [28, 92, 74], claude: [178, 66, 14], codex: [38, 70, 178], blend: 'source-over' },
  quiet: '#dfe3da', small: '#d3d8d0', wrong: '#ffb0a0', needs: '#ffe45c', shadow: '#0a0c0d', names: '#131b17', says: '#26332c', ui: '"National Park"',
  term: { background: '#07110d', foreground: '#cfe8d6', cursor: '#a8f0c0', selectionBackground: '#a8f0c044', black: '#14241c', red: '#ff7a66', green: '#7fe3a0', yellow: '#ffe45c', blue: '#8fb2ff', magenta: '#dba6e8', cyan: '#86dcd6', white: '#e8f4ea',
    brightBlack: '#86a092', brightRed: '#ffa596', brightGreen: '#aef2c2', brightYellow: '#fff09a', brightBlue: '#b7ceff', brightMagenta: '#ecc8f4', brightCyan: '#b4efea', brightWhite: '#ffffff' },
};

const FLOOR = -30, WHITE = [222, 226, 218], STEEL = [126, 136, 132], DARK = [30, 34, 36], INK = [16, 20, 20], DUST = [206, 202, 188], DULL = [128, 132, 130], ORANGE = [238, 98, 40];
const GO = [92, 232, 142], LIT = [255, 238, 196];

// ---- light: one hard sun on the left, and next to nothing from anywhere else ----

const SUN = [-.74, .5, -.45], FAR = [.86, .51];                              // where it stands, and where shadows fall
const light = (c, x, y, z, k = 1) => { const l = x * SUN[0] + y * SUN[1] + z * SUN[2]; return tone(c, Math.min(1.5, k * (l > 0 ? .52 + .72 * l : .52 + .3 * l))); };
const SHINE = [[0, .8], [.14, 1.3], [.34, 1.12], [.58, .58], [.84, .28], [1, .4]];
const across = (g, x0, x1, c) => { const f = g.createLinearGradient(x0, 0, x1, 0); for (const [o, k] of SHINE) f.addColorStop(o, rgba(tone(c, k), 1)); return f; };
const shadow = (h, x, z, r, l, y = 1, a = .6) => { const w = Math.atan2(FAR[1], FAR[0]), at = (u, d) => h.pr(x + r * Math.cos(u) + d * FAR[0], y, z + r * Math.sin(u) + d * FAR[1]); fill(h.g, Array.from({ length: 20 }, (_, i) => { const u = w + Math.PI / 2 + i * Math.PI / 9.5 ; return at(u, i < 10 ? 0 : l); }), INK, a); };

// ---- parts of a craft: `o` is where it stands, how it is turned and how much it leans ----

const spot = (h, o, r, a, v) => h.pr(o.x + r * Math.cos(a + o.rot) + o.lean * v, o.y + v, o.z + r * Math.sin(a + o.rot));
function drum(h, o, n, r0, v0, r1, v1, c, lid = c, foil = 0) {
  const g = h.g, lo = [], hi = [], up = (r0 - r1) / (v1 - v0), l = Math.hypot(1, up);
  for (let i = 0; i < n; i++) { lo.push(spot(h, o, r0, i * TAU / n, v0)); hi.push(spot(h, o, r1, i * TAU / n, v1)); }
  for (let i = 0; i < n; i++) { const a = (i + .5) * TAU / n + o.rot, x = Math.cos(a) / l, z = Math.sin(a) / l, j = (i + 1) % n; if (faces(h, x, up / l, z) > 0) solid(g, [lo[i], lo[j], hi[j], hi[i]], light(c, x, up / l, z, 1 + foil * ((i * 7 % 5) / 2 - 1))); }
  if (lid) fill(g, hi, light(lid, 0, 1, 0));
}
function tube(h, o, r0, v0, r1, v1, c, lid = c) {
  const g = h.g, a = spot(h, o, 0, 0, v0), b = spot(h, o, 0, 0, v1), p = r0 * a[2], q = r1 * b[2], w = Math.max(p, q);
  g.beginPath(); g.ellipse(a[0], a[1], p, p * h.sp, 0, 0, Math.PI); g.lineTo(b[0] - q, b[1]); g.lineTo(b[0] + q, b[1]); g.closePath(); g.fillStyle = across(g, (a[0] + b[0]) / 2 - w, (a[0] + b[0]) / 2 + w, c); g.fill();
  if (lid) { g.beginPath(); g.ellipse(b[0], b[1], q, q * h.sp, 0, 0, TAU); g.fillStyle = rgba(light(lid, 0, 1, 0), 1); g.fill(); }
}
function ball(g, x, y, r, c) { const f = g.createRadialGradient(x - .42 * r, y - .4 * r, .05 * r, x, y, r * 1.04); f.addColorStop(0, rgba(tone(c, 1.5), 1)); f.addColorStop(.45, rgba(c, 1)); f.addColorStop(.8, rgba(tone(c, .42), 1)); f.addColorStop(1, rgba(tone(c, .22), 1)); g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
// A dish of twelve plates. It looks where `a` (around) and `e` (up) say.
function dish(h, x, y, z, r, a, e, c) {
  const g = h.g, n = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], u = [-Math.sin(a), 0, Math.cos(a)], v = [-Math.sin(e) * Math.cos(a), Math.cos(e), -Math.sin(e) * Math.sin(a)], see = faces(h, ...n) > 0;
  const at = (q, w, d) => [0, 1, 2].map(i => [x, y, z][i] + q * (u[i] * Math.cos(w) + v[i] * Math.sin(w)) + d * n[i]), rim = Array.from({ length: 12 }, (_, i) => h.pr(...at(r, i * TAU / 12, .34 * r))), mid = h.pr(x, y, z);
  const plates = s => { for (let i = 0; i < 12; i++) { const w = (i + .5) * TAU / 12, m = [0, 1, 2].map(j => s * (.86 * n[j] - .5 * (u[j] * Math.cos(w) + v[j] * Math.sin(w)))); if (faces(h, ...m) > 0) solid(g, [mid, rim[i], rim[(i + 1) % 12]], light(c, ...m, s > 0 ? 1.08 : .8)); } };
  plates(-1); if (see) { plates(1); const f = h.pr(...at(0, 0, .8 * r)); for (const i of [1, 5, 9]) h.line([rim[i], f], INK, .8, .035 * r * f[2]); g.fillStyle = rgba(ORANGE, 1); g.beginPath(); g.arc(f[0], f[1], .1 * r * f[2], 0, TAU); g.fill(); }
  path(g, rim); g.strokeStyle = rgba(tone(c, 1.3), .9); g.lineWidth = 1; g.stroke();
}
// A lit box with a word in it, as on the panel in front of a pilot.
function box(g, x, y, k, word, c, ink = INK) {
  g.font = `800 ${Math.round(13 * k)}px "National Park", sans-serif`; g.textAlign = 'center'; const w = g.measureText(word).width / 2 + 7 * k, d = 9.5 * k;
  g.fillStyle = rgba(INK, .95); g.beginPath(); g.roundRect(x - w - 2.5 * k, y - d - 2.5 * k, 2 * w + 5 * k, 2 * d + 5 * k, 4 * k); g.fill();
  const f = g.createLinearGradient(0, y - d, 0, y + d); f.addColorStop(0, rgba(tone(c, 1.35), 1)); f.addColorStop(.5, rgba(c, 1)); f.addColorStop(1, rgba(tone(c, .86), 1)); g.fillStyle = f; g.beginPath(); g.roundRect(x - w, y - d, 2 * w, 2 * d, 2.4 * k); g.fill();
  g.fillStyle = rgba(ink, 1); g.fillText(word, x, y + 4.7 * k);
}

// From far away there is no room for the word: then it is only a lamp.
const size = (k, big, least) => Math.min(big, Math.max(least, big * k / .7));
function note(g, x, y, k, word, c, ink) { if (k > .44) return box(g, x, y, size(k, .92, .7), word, c, ink); const r = 7.5 * Math.max(.75, k / .5); for (const [q, w] of [[r + 2, INK], [r, c], [r * .5, tone(c, 1.5)]]) { g.fillStyle = rgba(w, 1); g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill(); } }

// ---- the two craft ----

function lander(h, o, s, c, on, gray, small) {
  const g = h.g, k = h.pr(o.x, o.y, o.z)[2] * s, silver = mix([204, 208, 202], DULL, gray), legs = [0, 1, 2, 3].map(i => ({ a: (i + .5) * TAU / 4, d: 0 }));
  for (const l of legs) l.d = Math.cos(l.a + o.rot) * h.sy + Math.sin(l.a + o.rot) * h.cy;
  const leg = ({ a }) => { const foot = spot(h, o, 28 * s, a, -25 * s), hip = spot(h, o, 14.5 * s, a, 0), low = spot(h, o, 14 * s, a, -10 * s), knee = spot(h, o, 21 * s, a, -12.5 * s);
    for (const [w, q] of [[4, INK], [2.4, tone(c, 1.1)]]) { h.line([hip, foot], q, 1, w * k); h.line([low, knee], q, 1, w * .7 * k); }
    g.fillStyle = rgba(INK, 1); g.beginPath(); g.ellipse(foot[0], foot[1], 6.4 * k, 4.2 * k, 0, 0, TAU); g.fill(); g.fillStyle = rgba(silver, 1); g.beginPath(); g.ellipse(foot[0] - .5 * k, foot[1] - 1.1 * k, 5.4 * k, 3.2 * k, 0, 0, TAU); g.fill(); };
  legs.filter(l => l.d > 0).forEach(leg);
  tube(h, o, 7 * s, -17 * s, 4 * s, -9 * s, STEEL, null);
  drum(h, o, 8, 16 * s, -10 * s, 16 * s, 2 * s, c, tone(c, .9), .2);
  legs.filter(l => l.d <= 0).forEach(leg);
  // The cabin, with the two windows it looks out of.
  drum(h, o, 8, 9 * s, 2 * s, 12.5 * s, 7 * s, tone(silver, .8), null); drum(h, o, 8, 12.5 * s, 7 * s, 11.5 * s, 14 * s, silver, null); drum(h, o, 8, 11.5 * s, 14 * s, 6 * s, 19 * s, silver, c);
  const a = -Math.PI / 2, n = a + o.rot;
  if (faces(h, Math.cos(n), 0, Math.sin(n)) > .12) for (const w of [-1, 1]) fill(g, [[.62, 14], [.12, 13], [.3, 7.6]].map(([u, v]) => spot(h, o, 12.4 * s, a + w * u, v * s)), on ? LIT : [26, 32, 40]);
  if (small) return;
  const m = spot(h, o, 9 * s, .5, 17 * s), e = spot(h, o, 12 * s, .5, 27 * s); h.line([m, e], STEEL, 1, 1.5 * k); g.fillStyle = rgba(silver, 1); g.beginPath(); g.ellipse(e[0], e[1], 5.4 * k, 3.8 * k, -.5, 0, TAU); g.fill(); g.strokeStyle = rgba(INK, .8); g.lineWidth = .8; g.stroke();
}
function capsule(h, o, s, c, on, gray, small) {
  const g = h.g, k = h.pr(o.x, o.y, o.z)[2] * s, silver = mix([206, 212, 214], DULL, gray);
  if (!small) for (const i of [0, 1, 2]) h.line([spot(h, o, 9 * s, i * TAU / 3 + .5, -10 * s), spot(h, o, 17 * s, i * TAU / 3 + .5, -20 * s)], on ? STEEL : [150, 158, 154], 1, 2 * k);
  tube(h, o, 8 * s, -20 * s, 4 * s, -12 * s, STEEL, null);
  tube(h, o, 10.5 * s, -13 * s, 10.5 * s, 11 * s, silver, null); tube(h, o, 10.9 * s, -10 * s, 10.9 * s, -5.5 * s, c, null); tube(h, o, 10.9 * s, 7 * s, 10.9 * s, 11 * s, c, null);
  for (const i of [0, 1, 2, 3]) { const a = i * TAU / 4 + .3; if (faces(h, Math.cos(a + o.rot), 0, Math.sin(a + o.rot)) < .1) continue; const e = spot(h, o, 11.6 * s, a, 1.5 * s); g.fillStyle = rgba(INK, 1); g.fillRect(e[0] - 2.6 * k, e[1] - .9 * k, 5.2 * k, 1.8 * k); g.fillRect(e[0] - .9 * k, e[1] - 2.8 * k, 1.8 * k, 5.6 * k); }
  tube(h, o, 11.4 * s, 11 * s, 3.4 * s, 25 * s, c, null); tube(h, o, 3.4 * s, 24.5 * s, 3 * s, 28 * s, silver);
  const a = -Math.PI / 2; if (faces(h, Math.cos(a + o.rot), 0, Math.sin(a + o.rot)) > .1) for (const w of [-.42, .42]) fill(g, [[-.16, 15], [.16, 15], [.18, 19.5], [-.18, 19.5]].map(([u, v]) => spot(h, o, (17.6 - .55 * v) * s, a + w + u, v * s)), on ? LIT : [20, 26, 44]);
}
// The fire under an engine, and the dust it blows over the ground.
function burn(h, o, v, s, t, id) {
  const g = h.g, a = spot(h, o, 0, 0, v), f = .82 + .1 * Math.sin(t * 31 + id * 9) + .08 * Math.sin(t * 47 + id), l = Math.min(o.y + v, 74 * s) * f, b = spot(h, o, 0, 0, v - l), k = a[2] * s;
  for (const [w, c, q] of [[12, [255, 150, 70], .5], [6, [255, 232, 190], .95]]) { const p = g.createLinearGradient(0, a[1], 0, b[1]); p.addColorStop(0, rgba(c, q)); p.addColorStop(1, rgba(c, 0)); g.fillStyle = p; g.beginPath(); g.moveTo(a[0] - 4.4 * k, a[1]); g.quadraticCurveTo(a[0] - w * k, (a[1] + b[1]) / 2, b[0], b[1]); g.quadraticCurveTo(a[0] + w * k, (a[1] + b[1]) / 2, a[0] + 4.4 * k, a[1]); g.fill(); }
  for (let i = 0; i < 3; i++) { const u = (t * .8 + i / 3 + id) % 1; h.line(h.ring({ x: o.x, z: o.z }, 8 + 34 * u, 1 + 3 * u, 0, TAU, 22), DUST, .55 * (1 - u), (1.6 + 4 * u) * a[2]); }
}
// It drives. `load` is what stands on it: somebody in a white suit, or an agent.
function rover(h, x, y, z, way, c, s = 1, turn = 0, rider = true) {
  const g = h.g, cs = Math.cos(way), sn = Math.sin(way), at = (u, v, w) => h.pr(x + s * (u * cs - w * sn), y + s * v, z + s * (u * sn + w * cs)), k = at(0, 0, 0)[2] * s, side = -sn * h.sy + cs * h.cy > 0 ? 1 : -1;
  shadow(h, x + 4 * s, z + 2 * s, 14 * s, 16 * s, y + .5, .55);
  const wheel = (u, w) => { const pts = Array.from({ length: 12 }, (_, i) => at(u + 6 * Math.cos(i * TAU / 12), 6 + 6 * Math.sin(i * TAU / 12), w)); fill(g, pts, [40, 44, 46]); path(g, pts); g.strokeStyle = rgba([198, 202, 196], 1); g.lineWidth = 1.3 * k; g.stroke(); const m = at(u, 6, w); for (const o of [0, 1.05, 2.1]) h.line([m, at(u + 5 * Math.cos(o + turn), 6 + 5 * Math.sin(o + turn), w)], [170, 176, 170], .9, .8 * k); };
  for (const u of [-13, 13]) wheel(u, 9 * side);
  const lo = [[-18, -7], [18, -7], [18, 7], [-18, 7]].map(([u, w]) => at(u, 8, w)), hi = [[-18, -7], [18, -7], [18, 7], [-18, 7]].map(([u, w]) => at(u, 12, w));
  [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([u, w], i) => { const nx = u * cs - w * sn, nz = u * sn + w * cs; if (faces(h, nx, 0, nz) > 0) solid(g, [lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]], light(c, nx, 0, nz)); }); fill(g, hi, light(WHITE, 0, 1, 0));
  for (const u of [-13, 13]) wheel(u, -9 * side);
  if (rider) { const b = at(-3, 16, 0), e = at(-3, 25, 0), mast = [at(14, 12, 0), at(14, 30, 0)]; h.line([at(-10, 12, 0), at(-10, 24, 0)], STEEL, 1, 5 * k); ball(g, b[0], b[1], 6 * k, WHITE); ball(g, e[0], e[1], 5.2 * k, WHITE); const v = at(1.6, 25, -side * 1); g.fillStyle = rgba([120, 66, 30], 1); g.beginPath(); g.ellipse(v[0], v[1], 3 * k, 2.6 * k, 0, 0, TAU); g.fill(); h.line(mast, STEEL, 1, 1.2 * k); dish(h, x + s * 14 * cs, y + 32 * s, z + s * 14 * sn, 7 * s, 1.2, .8, ORANGE); }
  return at;
}

// ---- Earth and Moon ----

const some = (n, f) => { const p = new Path2D(); for (let i = 0; i < n; i++) f(p, i); return p; };
// A coast, or the edge of a cloud: a round shape that is not quite round.
const blob = (p, x, y, r, id, wide = 1, n = 11, rough = .6) => { const q = Array.from({ length: n }, (_, i) => { const a = i * TAU / n, d = r * (1 - rough / 2 + rough * rnd(id + i)); return [x + wide * d * Math.cos(a), y + d * Math.sin(a)]; }), m = i => [(q[i % n][0] + q[(i + 1) % n][0]) / 2, (q[i % n][1] + q[(i + 1) % n][1]) / 2]; p.moveTo(...m(0)); for (let i = 1; i <= n; i++) p.quadraticCurveTo(...q[i % n], ...m(i)); p.closePath(); };
const land = some(7, (p, i) => { const x = -1.8 + .56 * i, y = .34 * Math.sin(i * 2.1 + .6), r = .24 + .1 * rnd('g' + i); blob(p, x, y, r, 'e' + i, .8, 26, .7); blob(p, x + .1, y + 1.2 * r, .7 * r, 'f' + i, .6, 20, .7); blob(p, x + 1.4 * r, y - .6 * r, .5 * r, 'k' + i, 1.1, 17, .8); });
const bands = i => { const y = [-.78, -.5, -.22, .08, .36, .62, .84][i % 7], x = -1.8 + 3.6 * rnd('cx' + i); return [x, y + .09 * Math.sin(x * 5 + i % 7 * 1.7) + .07 * (rnd('cy' + i) - .5)]; };
const clouds = [some(150, (p, i) => blob(p, ...bands(i), .02 + .04 * rnd('ch' + i), 'cb' + i, 2.4 + 2.6 * rnd('cw' + i), 9, .9)), some(110, (p, i) => blob(p, ...bands(i + 40), .012 + .024 * rnd('dh' + i), 'db' + i, 2 + 2 * rnd('dw' + i), 7, .9))];
for (let i = 0; i < 4; i++) for (const o of [0, 2.1, 4.2]) for (let j = 0; j < 9; j++) { const a = j * .34 + o, r = .035 + .021 * j; blob(clouds[1], -1.25 + .8 * i + 1.3 * r * Math.cos(a), (i % 2 ? .3 : -.36) + r * Math.sin(a), .045 - .004 * j, 's' + i + o + j, 1.5, 7, .7); }
function earth(h, x, y, r, t) {
  const g = h.g, slide = ((t * .012) % 1.24) - .62; h.orb(x, y, 1.5 * r, [110, 168, 255], .5);
  g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip(); g.fillStyle = '#1d59b8'; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.translate(x, y); g.rotate(-.35); g.scale(r, r);
  g.save(); g.translate(slide, 0); g.strokeStyle = '#b3a472'; g.lineWidth = .05; g.stroke(land); g.fillStyle = '#5d7f4c'; g.fill(land); g.restore();
  g.fillStyle = 'rgba(244,249,255,.95)'; for (const o of [-1, 1]) { g.beginPath(); g.ellipse(0, .99 * o, .46, .13, 0, 0, TAU); g.fill(); }
  g.translate(slide * .8, 0); g.fillStyle = 'rgba(255,255,255,.5)'; g.fill(clouds[0]); g.fillStyle = 'rgba(255,255,255,.82)'; g.fill(clouds[1]); g.restore();
  g.save(); g.beginPath(); g.arc(x, y, r + .6, 0, TAU); g.clip(); const f = g.createRadialGradient(x - .55 * r, y - .45 * r, .3 * r, x - .35 * r, y - .28 * r, 1.42 * r); f.addColorStop(0, 'rgba(255,255,255,.1)'); f.addColorStop(.42, 'rgba(6,16,44,.12)'); f.addColorStop(.72, 'rgba(2,6,20,.78)'); f.addColorStop(1, 'rgba(1,3,8,.97)'); g.fillStyle = f; g.fillRect(x - r - 1, y - r - 1, 2 * r + 2, 2 * r + 2); g.restore();
}
function moon(h, x, y, r) {
  const g = h.g; ball(g, x, y, r, [176, 173, 163]); g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip();
  for (const [u, v, q] of [[-.3, -.35, .3], [.05, -.2, .24], [-.45, .1, .26], [-.1, .3, .2]]) { g.fillStyle = 'rgba(70,70,70,.32)'; g.beginPath(); g.ellipse(x + u * r, y + v * r, q * r, q * .8 * r, u, 0, TAU); g.fill(); }
  for (let i = 0; i < 26; i++) { const a = rnd('ma' + i) * TAU, d = .92 * Math.sqrt(rnd('md' + i)), q = (.03 + .07 * rnd('mq' + i) ** 2) * r, cx = x + d * r * Math.cos(a), cy = y + d * r * Math.sin(a), s = Math.sqrt(1 - d * d * .9); g.save(); g.translate(cx, cy); g.rotate(a); g.scale(s, 1); g.fillStyle = 'rgba(255,252,240,.3)'; g.beginPath(); g.arc(.14 * q, .14 * q, q * 1.15, 0, TAU); g.fill(); g.fillStyle = 'rgba(30,30,32,.42)'; g.beginPath(); g.arc(0, 0, q, 0, TAU); g.fill(); g.restore(); }
  g.restore();
}

// ---- the plain ----

const HOLES = Array.from({ length: 74 }, (_, i) => { const far = i > 26, a = far ? (rnd('ca' + i) - .5) * 1.5 : rnd('ca' + i) * TAU, d = far ? 1050 + 1500 * rnd('cd' + i) : 1150 * Math.sqrt(rnd('cd' + i)); return { x: far ? d * Math.sin(a) * 1.3 : d * Math.cos(a) * 1.25, z: far ? d * Math.cos(a) - 200 : d * Math.sin(a), r: (far ? 46 : 26) + (far ? 170 : 110) * rnd('cr' + i) ** 3 }; }).sort((a, b) => b.z - a.z);
const PITS = Array.from({ length: 70 }, (_, i) => [(rnd('ux' + i) - .5) * 2600, (rnd('uz' + i) - .4) * 2000, 5 + 9 * rnd('ur' + i) ** 2]);
const STONES = Array.from({ length: 240 }, (_, i) => [(rnd('sx' + i) - .5) * 2700, (rnd('sz' + i) - .42) * 2300, 1 + 2.6 * rnd('sr' + i) ** 4]);
// The ground is flat where the machines stand and bends away behind them.
function bend(h) {
  const tilt = Math.max(.12, .62 - Math.atan(.66 * h.cY / h.F)), H = h.far * .581 - FLOOR, d0 = h.far * .8139, T = Math.tan(tilt), q = Math.max(500, 2 * (H - d0 * T) / T ** 2);
  return { tilt, at: (x, z) => { const a = x * h.cy - z * h.sy, b = x * h.sy + z * h.cy + d0, d = Math.hypot(a, b); return h.pr(x, FLOOR - Math.max(0, d - d0) ** 2 / (2 * q), z); }, end: d0 + .9 * q * T };
}
// What is too far away for its place to matter: `a` around and `e` up, in radians.
const heaven = (h, a, e) => { const x = Math.cos(e) * Math.sin(a), b = Math.cos(e) * Math.cos(a), y = Math.sin(e), k = h.F / Math.max(.05, b * h.cp - y * h.sp); return [h.cx + x * k, h.cY - (y * h.cp + b * h.sp) * k]; };

let wrong = new Set();
const said = [], lift = new Map(), stands = new Map(), SAY = { go: ['GO', GO], hold: ['HOLD', null], no: ['NO GO', null] };
const TROUBLE = { circles: '1202', stopped: 'NO GO', silent: 'LOS', left: 'PAUSE', waits: 'LATE', crowd: 'TRAFFIC', full: 'FUEL' };

const moonshot = {
  ground(t) {
    const g = this.g, big = this.far / 1500, B = bend(this), yaw = Math.atan2(this.sy, this.cy), H = innerHeight; said.length = 0; const seen = this.look().stuck; wrong = seen ? new Set([...seen].filter(([, kind]) => kind === 'circles' || kind === 'stopped').map(([key]) => key)) : new Set();
    const [ex, ey] = heaven(this, .2 - yaw, -B.tilt + .036); earth(this, ex, ey, .056 * this.F, t);
    // Hills along the horizon, and the plain in front of them.
    const edge = up => Array.from({ length: 81 }, (_, i) => { const a = -1 + i / 40; return heaven(this, a, -B.tilt + up(a + yaw)); }), close = pts => { path(g, [[-60, H + 60], [-60, pts[0][1]], ...pts, [innerWidth + 60, pts[80][1]], [innerWidth + 60, H + 60]]); };
    close(edge(a => .012 + .017 * Math.sin(a * 9 + 1) + .009 * Math.sin(a * 23) + .003 * Math.sin(a * 61))); g.fillStyle = '#5d5c57'; g.fill();
    close(edge(a => .004 * Math.sin(a * 17 + 2) + .0016 * Math.sin(a * 53))); const top = heaven(this, 0, -B.tilt)[1], f = g.createLinearGradient(0, top, 0, H); f.addColorStop(0, '#8e8c84'); f.addColorStop(.16, '#74736d'); f.addColorStop(.55, '#565755'); f.addColorStop(1, '#3a3c3d'); g.fillStyle = f; g.fill(); g.strokeStyle = 'rgba(255,252,238,.5)'; g.lineWidth = 1.4; g.stroke();
    for (const o of HOLES) {
      const x = o.x * big, z = o.z * big, r = o.r * big, d = Math.hypot(x, z + this.far * .814); if (d > B.end) continue;
      const m = B.at(x, z), ring = (q, u = 0, v = 0) => Array.from({ length: 24 }, (_, i) => { const w = i * TAU / 24, j = 1 + .05 * Math.sin(w * 3 + o.r); return B.at(x + u * r + q * j * r * Math.cos(w), z + v * r + q * j * r * Math.sin(w)); }), k = r * m[2];
      if (m[0] < -k || m[0] > innerWidth + k || k < 2) continue;
      fill(g, ring(1.16, .1, .06), [22, 24, 25], .32); fill(g, ring(1.12), [176, 173, 162], .42);
      const s = g.createLinearGradient(m[0] - k, m[1] + .3 * k, m[0] + k, m[1] - .3 * k); s.addColorStop(0, 'rgba(12,14,15,.92)'); s.addColorStop(.42, 'rgba(34,36,37,.8)'); s.addColorStop(.75, 'rgba(120,118,110,.8)'); s.addColorStop(1, 'rgba(214,210,196,.92)'); path(g, ring(1)); g.fillStyle = s; g.fill();
      fill(g, ring(.62, .06, .02), [70, 71, 69], .8);
    }
    for (const [q, c, a] of [[1.2, '#b9b6a9', .4], [1, '#2a2d2e', .85], [.8, '#5c5d5a', .75]]) { g.fillStyle = c; g.globalAlpha = a; g.beginPath(); for (const [x, z, r] of PITS) { const e = B.at(x * big, z * big), k = r * big * e[2] * q, u = e[0] + (q === .8 ? .25 * k : 0); g.moveTo(u + k, e[1]); g.ellipse(u, e[1], k, .55 * k, 0, 0, TAU); } g.fill(); }
    for (const [q, c, a] of [[1, '#17191a', .8], [0, '#c9c6b9', .9]]) { g.fillStyle = c; g.globalAlpha = a; g.beginPath(); for (const [x, z, r] of STONES) { const e = B.at(x * big, z * big), k = r * Math.min(1.1, e[2] * 1.2), u = e[0] + q * 1.1 * k, v = e[1] + q * .3 * k; g.moveTo(u + k, v); g.ellipse(u, v, (1 + .5 * q) * k, .72 * k, 0, 0, TAU); } g.fill(); } g.globalAlpha = 1;
    // The orbit around all of it, with a mark for every minute, and who flies there.
    const way = a => { const x = 1060 * big * Math.cos(a), z = 840 * big * Math.sin(a); return this.pr(x, 250 * big + .2 * x + .1 * z, z + 60); };
    this.line(Array.from({ length: 97 }, (_, i) => way(i * TAU / 96)), WHITE, .34, 1);
    g.beginPath(); for (let i = 0; i < 120; i++) { const a = i * TAU / 120, p = way(a), l = i % 10 ? 3 : 8; g.moveTo(p[0], p[1] - l); g.lineTo(p[0], p[1] + (i % 10 ? 0 : l)); } g.strokeStyle = rgba(WHITE, .5); g.lineWidth = 1; g.stroke();
    const u = t * .05, p = way(u), n = way(u + .02), w = Math.atan2(n[1] - p[1], n[0] - p[0]); this.line(Array.from({ length: 16 }, (_, i) => way(u - i * .02)), [255, 255, 255], .8, 1.8);
    g.save(); g.translate(p[0], p[1]); g.rotate(w); g.fillStyle = rgba(STEEL, 1); g.fillRect(-9, -4, 13, 8); g.fillStyle = rgba(WHITE, 1); g.fillRect(-9, -4, 13, 3.4); g.beginPath(); g.moveTo(4, -4); g.lineTo(11, 0); g.lineTo(4, 4); g.fill(); g.fillStyle = rgba(DARK, 1); g.fillRect(-13, -2.4, 4, 4.8); g.restore();
  },

  // The tracks of a rover. Where nobody is connected they stop halfway, and so does the rover.
  road(a, b, up, t) {
    const g = this.g, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d, y = FLOOR + 1, s0 = R * 1.12, s1 = up ? d - s0 : s0 + (d - 2 * s0) * .55, sway = s => 16 * Math.sin((s - s0) / (d - 2 * s0) * Math.PI * 2), at = (s, o) => this.pr(a.x + ux * s - uz * (o + sway(s)), y, a.z + uz * s + ux * (o + sway(s))), n = 30;
    for (const o of [-10, 10]) { const pts = Array.from({ length: n + 1 }, (_, i) => at(s0 + (s1 - s0) * i / n, o)); this.line(pts.map(([x, v]) => [x + 1, v + 1.4]), [190, 187, 175], .42, 7.5 * pts[15][2]); this.line(pts, [34, 36, 37], .62, 7 * pts[15][2]); }
    g.beginPath(); for (let s = s0; s < s1; s += 5) for (const o of [-10, 10]) { const p = at(s, o - 1.6), q = at(s + 1.6, o + 1.6); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.strokeStyle = 'rgba(150,148,140,.5)'; g.lineWidth = .8; g.stroke();
    const back = (t * .035 + hash('' + b.x)) % 2, v = up ? (back > 1 ? 2 - back : back) : 1, s = s0 + 16 + (s1 - s0 - 32) * v, e = s + (back > 1 ? -4 : 4), o0 = sway(s), o1 = sway(e), x = a.x + ux * s - uz * o0, z = a.z + uz * s + ux * o0;
    rover(this, x, y, z, up ? Math.atan2(a.z + uz * e + ux * o1 - z, a.x + ux * e - uz * o1 - x) : Math.atan2(uz, ux) + .5, up ? ORANGE : DULL, 1.25, up ? -s * .12 : 0);
    if (!up) { const p = this.pr(x, y + 62, z); this.line([this.pr(x, y + 16, z), p], STEEL, 1, 1.4); this.orb(p[0], p[1], 20, C.bad, .5 + .4 * Math.sin(t * 4)); g.fillStyle = rgba(C.bad, 1); g.beginPath(); g.arc(p[0], p[1], 3.6, 0, TAU); g.fill(); }
  },

  platform(m, machine, list, t) {
    const g = this.g, up = machine.up, pale = up ? c => c : c => mix(c, DULL, .6), work = up ? list.filter(busy).length : 0, hot = up && list.some(s => s.state === 'asks'), no = !up || list.some(s => s.state === 'failed' || wrong.has(s.key)), say = hot ? 'hold' : no ? 'no' : 'go', lamp = hot ? C.ask : no ? C.bad : GO, q = this.pr(m.x, 0, m.z), on = (r, a, y = 0) => this.pr(m.x + r * Math.cos(a), y, m.z + r * Math.sin(a));
    said.push(say);
    shadow(this, m.x, m.z, R * 1.04, 60, FLOOR, .55);
    // Heaped-up dust around the pad, and its edge in black and white blocks.
    const berm = this.ring(m, R * 1.12, FLOOR), w = R * q[2]; path(g, berm); let f = g.createLinearGradient(q[0] - w, 0, q[0] + w, 0); f.addColorStop(0, '#b3b0a5'); f.addColorStop(.5, '#7c7b75'); f.addColorStop(1, '#3f4040'); g.fillStyle = f; g.fill();
    for (let i = 0; i < 48; i++) { const a = (i + .5) * TAU / 48, x = Math.cos(a), z = Math.sin(a); if (faces(this, x, 0, z) <= 0) continue; const b = i * TAU / 48, c = (i + 1) * TAU / 48; solid(g, [on(R, b, FLOOR + 2), on(R, c, FLOOR + 2), on(R, c), on(R, b)], light(pale(i % 4 < 2 ? WHITE : [44, 48, 50]), x, 0, z, 1.1)); }
    const plate = this.ring(m, R, 0); path(g, plate); f = g.createLinearGradient(q[0] - w, q[1] + .3 * w, q[0] + w, q[1] - .3 * w); f.addColorStop(0, rgba(pale([88, 100, 98]), 1)); f.addColorStop(.5, rgba(pale([62, 72, 72]), 1)); f.addColorStop(1, rgba(pale([46, 54, 55]), 1)); g.fillStyle = f; g.fill(); this.line(plate, pale(WHITE), .9, 1.6);
    // What is painted on it: degrees, as on a plotting table, and a target.
    const paint = pale([226, 230, 220]); for (const major of [0, 1]) { g.beginPath(); for (let i = 0; i < 72; i++) if (i % 6 === 0 === !!major) { const a = i * TAU / 72, p = on(R * .965, a), o = on(R * (major ? .9 : .935), a); g.moveTo(p[0], p[1]); g.lineTo(o[0], o[1]); } g.strokeStyle = rgba(paint, major ? .95 : .6); g.lineWidth = (major ? 2.4 : 1.3) * q[2]; g.stroke(); }
    this.line(this.ring(m, R * .56, 0), pale(ORANGE), .95, 5 * q[2]); this.line(this.ring(m, R * .52, 0), paint, .55, 1.2 * q[2]);
    g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * TAU / 4, p = on(R * .56, a), o = on(R * .84, a); g.moveTo(p[0], p[1]); g.lineTo(o[0], o[1]); } g.strokeStyle = rgba(paint, .4); g.lineWidth = 1.4 * q[2]; g.stroke();
    g.fillStyle = rgba(paint, .85); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 13px "National Park", sans-serif';
    for (let i = 0; i < 12; i++) { const a = -Math.PI / 2 + i * TAU / 12, x = m.x + .855 * R * Math.cos(a), z = m.z + .855 * R * Math.sin(a), e = this.pr(x, 0, z), r = this.pr(x + 1, 0, z), d = this.pr(x, 0, z - 1); g.save(); g.transform(r[0] - e[0], r[1] - e[1], d[0] - e[0], d[1] - e[1], e[0], e[1]); g.fillText(String(i * 30).padStart(3, '0'), 0, 0); g.restore(); } g.textBaseline = 'alphabetic';
    // The lamps along the edge say what the site reports. A light runs along them while somebody works.
    for (let i = 0; i < 24; i++) { const a = i * TAU / 24, e = on(R * .985, a, 3), run = work && (i - Math.floor(t * (3 + work)) % 24 + 24) % 24 < 3, k = e[2]; if (up || i % 3 === 0) { if (run || hot) this.orb(e[0], e[1], 13 * k, lamp, .8); g.fillStyle = rgba(INK, 1); g.beginPath(); g.arc(e[0], e[1], 4.4 * k, 0, TAU); g.fill(); g.fillStyle = rgba(run ? tone(lamp, 1.6) : tone(lamp, up ? .95 : .6), 1); g.beginPath(); g.arc(e[0], e[1], 3.1 * k, 0, TAU); g.fill(); } }
    if (hot) { const u = .5 + .5 * Math.sin(t * 3); this.line(this.ring(m, R * 1.05, FLOOR + 2), INK, .5, 7); this.line(this.ring(m, R * 1.05, FLOOR + 2), C.ask, .75 + .25 * u, 4.2); }
    // The station in the middle, with a window for everyone at work, and its dish.
    const o = { x: m.x, y: 0, z: m.z, rot: .26, lean: 0 }, wall = pale([196, 202, 192]); shadow(this, m.x, m.z, 34, 44); drum(this, o, 12, 36, 0, 36, 15, wall, null); tube(this, o, 36.4, 1.5, 36.4, 4, pale(ORANGE), null); drum(this, o, 12, 36, 15, 20, 27, wall);
    for (let i = 0; i < 12; i++) { const a = (i + .5) * TAU / 12 + .26, x = Math.cos(a), z = Math.sin(a); if (faces(this, x, 0, z) < .15) continue; const n = (i + 3) % 12, lit = n < Math.min(12, work * 2), at = (s, v) => this.pr(m.x + 35.2 * x - s * z, v, m.z + 35.2 * z + s * x); fill(g, [at(-5, 6.5), at(5, 6.5), at(5, 12), at(-5, 12)], lit ? LIT : [30, 36, 38]); }
    tube(this, o, 5, 26, 4, 50, pale(STEEL)); const turn = t * (work ? .22 : .04) + hash(machine.id) * TAU; dish(this, m.x, 50, m.z, 34, up ? Math.PI / 2 + 1.25 * Math.sin(turn) : .7, up ? 1.08 + .1 * Math.sin(t * .3) : -.5, pale([212, 218, 210]));
  },

  // Who works flies, who waits for you hovers, everybody else has landed.
  place(s, m, i, n, t) {
    const inner = n > 9 && i % 3 === 2, goal = (i + .5) / n * TAU + m.x * .002 + .4; let a = this.turn.get(s.key); a = a === undefined ? goal : a + (goal - a) * .06; this.turn.set(s.key, a);
    const w = hash(s.key) * TAU, air = busy(s) || s.state === 'asks', want = air ? (inner ? 128 : 96) : 32, old = lift.get(s.key), dt = old ? t - old[1] : 0, y = old && dt > 0 && dt < 1 ? old[0] + (want - old[0]) * Math.min(1, dt * 1.6) : want, r = R * (inner ? .4 : .76), q = a + (air ? .04 * Math.sin(t * .35 + w) : 0);
    if (lift.size > 400) lift.clear(); lift.set(s.key, [y, t]); stands.set(s.key, t); if (stands.size > 400) stands.clear();
    return [m.x + r * Math.cos(q), y + (y > 60 ? 5 * Math.sin(t * 1.1 + w) : 0), m.z + r * Math.sin(q)];
  },

  agent(s, p, e, t) {
    const on = busy(s), asks = s.state === 'asks', failed = s.state === 'failed', id = hash(s.key), gray = failed ? .72 : s.quiet && !asks ? .42 : 0, c = mix(C[s.tool], DULL, gray), claude = s.tool === 'claude', draw = claude ? lander : capsule, k = e[2], air = p[1] > 40;
    if (stands.get(s.key) !== t) {                                                          // a pathfinder has gone ahead, on wheels
      const y = FLOOR + 2, way = -Math.PI / 2 + .5 * Math.sin(t * .4 + id * 6); rover(this, p[0], y, p[2], way, c, 1.5, t * 2, false);
      return draw(this, { x: p[0], y: y + (claude ? 26 : 34), z: p[2], rot: way + Math.PI / 2, lean: 0 }, .82, c, true, gray, true);
    }
    const o = { x: p[0], y: p[1], z: p[2], rot: on ? .7 * Math.sin(t * .5 + id * 9) : .5 * Math.sin(id * 40), lean: failed ? .42 : on ? .07 * Math.sin(t * .9 + id * 7) : 0 };
    shadow(this, p[0] + .5 * p[1] - 12, p[2] + .3 * p[1] - 8, claude ? 20 : 13, air ? 6 : claude ? 26 : 34, 1, air ? .42 : .62);
    this.line(this.ring({ x: p[0], z: p[2] }, 33, 1, 0, TAU, 28), c, gray ? .6 : 1, 2.4 * k);
    if (on || asks) burn(this, o, claude ? -21 : -25, 1.2, t, id);
    draw(this, o, 1.25, c, on || asks, gray);
    if (asks) {                                                                              // it holds, and calls down
      const at = { x: p[0], z: p[2] }; for (let i = 0; i < 3; i++) { const u = (t * .42 + i / 3) % 1, ring = this.ring(at, 34 + 58 * u, p[1], 0, TAU, 40); this.line(ring, INK, .5 * (1 - u), 4.4); this.line(ring, C.ask, 1 - u, 2.6); }
      const y = e[1] - 58 * k; this.orb(e[0], y, 62 * k, C.ask, .55 + .3 * Math.sin(t * 4)); box(this.g, e[0], y, size(k, 1.12, .84), 'HOLD', C.ask);
    } else if (failed) { const y = e[1] - 50 * k; this.orb(e[0], y, 40 * k, C.bad, .4 + .3 * Math.sin(t * 4)); note(this.g, e[0], y, k, 'ABORT', C.bad, [255, 255, 255]); }
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) {                                                         // helpers are small satellites
      const w = t * .7 + i * TAU / n, q = this.pr(p[0] + 58 * Math.cos(w), p[1] + 6 + 11 * Math.sin(w * 1.3 + i), p[2] + 58 * Math.sin(w)), l = q[2]; for (const a of [2.5, 2.9, 3.4, 3.8]) this.line([[q[0], q[1]], [q[0] - 15 * l * Math.cos(a), q[1] - 15 * l * Math.sin(a) + 3 * l]], WHITE, .9, 1); ball(this.g, q[0], q[1], 5.4 * l, c);
    }
  },

  // What patrol found stands in a lit box: red when nothing works any more, white when it is only quiet.
  stuck(p, e, kind, t) {
    const bad = kind === 'circles' || kind === 'stopped', c = bad ? C.bad : [226, 230, 220], y = e[1] - 54 * e[2]; if (bad) this.orb(e[0], y, 46 * e[2], c, .45 + .3 * Math.sin(t * 4)); this.line([[e[0], y], e], bad ? c : WHITE, .7, 1.2);
    note(this.g, e[0], y, e[2], TROUBLE[kind] || 'CHECK', c, bad ? [255, 255, 255] : INK); if (kind === 'circles') this.around({ x: p[0], z: p[2] }, C.bad, t);
  },

  // A flag for every step of a way. There is no wind: a rod along the top holds it up.
  flag(x, z, high, t, last) {
    const g = this.g, top = high + 8, a = this.pr(x, 0, z), b = this.pr(x, top, z), k = b[2], l = (last ? 34 : 26) * k, d = (last ? 21 : 16) * k; shadow(this, x, z, 2, 30, 1, .5); this.line([a, b], INK, .9, 3.6 * k); this.line([a, b], WHITE, 1, 2 * k); this.line([b, [b[0] + l, b[1]]], WHITE, 1, 1.6 * k);
    const bottom = u => b[1] + d + 1.6 * k * Math.sin(u * 9 + x), cloth = [[b[0], b[1]], [b[0] + l, b[1]], ...[1, .75, .5, .25, 0].map(u => [b[0] + l * u, bottom(u)])]; fill(g, cloth, last ? C.ask : WHITE); if (!last) fill(g, [[b[0], b[1]], [b[0] + l * .34, b[1]], [b[0] + l * .34, bottom(.34)], [b[0], bottom(0)]], ORANGE); path(g, cloth); g.strokeStyle = rgba(INK, .85); g.lineWidth = 1; g.stroke();
  },

  // Messages fly a trajectory, with a mark for every minute.
  route: (p, q, y) => { const d = Math.hypot(p[0] - q[0], p[2] - q[2]), high = y + 96 + .34 * d; return u => { const v = 1 - u; return [v * p[0] + u * q[0], v * v * p[1] + 2 * u * v * (2 * high - (p[1] + q[1]) / 2) * .62 + u * u * q[1], v * p[2] + u * q[2]]; }; },
  pipe(pts, fresh) {
    const g = this.g, a = fresh === 1 ? 1 : .6; this.line(pts, INK, .55 * a, 4); this.line(pts, [255, 255, 255], .92 * a, 1.5); g.beginPath();
    for (let i = 2; i < 31; i += 2) { const [x, y] = pts[i], n = pts[i + 1], l = Math.hypot(n[0] - x, n[1] - y) || 1, w = (i % 8 ? 4 : 8) / l; g.moveTo(x - (n[1] - y) * w, y + (n[0] - x) * w); g.lineTo(x + (n[1] - y) * w, y - (n[0] - x) * w); } g.strokeStyle = rgba([255, 255, 255], .85 * a); g.lineWidth = 1.2; g.stroke();
  },
  carry(e, was, c) {
    const g = this.g; g.save(); g.translate(e[0], e[1]); g.rotate(Math.atan2(e[1] - was[1], e[0] - was[0])); for (const [w, q] of [[4.6, INK], [2.6, tone(c, 1.2)]]) { g.strokeStyle = rgba(q, 1); g.lineWidth = w; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(-10 + 4.6 * i, 0, 3 + 2.6 * i, -.9, .9); g.stroke(); } } g.restore();
  },

  // An enamel plate from the front of a console. The lamp on it is what the site reports.
  sign(x, y, w, up) {
    const g = this.g, l = x - w - 12, r = 2 * w + 24, c = up ? [178, 192, 176] : [62, 70, 68], [word, lamp] = SAY[said.shift() || 'go'];
    g.save(); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 12; g.shadowOffsetY = 4; g.fillStyle = rgba(INK, 1); g.beginPath(); g.roundRect(l - 2, y - 2, r + 4, 50, 8); g.fill(); g.restore();
    const f = g.createLinearGradient(0, y, 0, y + 46); f.addColorStop(0, rgba(tone(c, 1.35), 1)); f.addColorStop(.12, rgba(tone(c, 1.06), 1)); f.addColorStop(1, rgba(tone(c, .88), 1)); g.fillStyle = f; g.beginPath(); g.roundRect(l, y, r, 46, 6); g.fill();
    for (const [u, v] of [[7, 7], [r - 7, 7], [7, 39], [r - 7, 39]]) { g.fillStyle = rgba(tone(c, .5), 1); g.beginPath(); g.arc(l + u, y + v, 2.5, 0, TAU); g.fill(); g.strokeStyle = rgba(tone(c, 1.5), .9); g.lineWidth = .9; g.beginPath(); g.moveTo(l + u - 1.5, y + v + 1); g.lineTo(l + u + 1.5, y + v - 1); g.stroke(); }
    g.save(); g.shadowBlur = 0; box(g, x, y - 11, 1, word, lamp || (word === 'HOLD' ? C.ask : C.bad), word === 'NO GO' ? [255, 255, 255] : INK); g.restore(); g.font = C.wide + ', sans-serif'; g.textAlign = 'center'; return 26;
  },
  tall: (s, kind, k) => s.state === 'asks' || s.state === 'failed' || kind ? 58 * k + 13 : 0,

  // The login: the way there and back, a figure of eight around Earth and Moon.
  iris(t, W, H) {
    const g = this.g, tall = W < H, E = tall ? [W * .24, H * .86] : [W * .195, H * .6], M = tall ? [W * .8, H * .12] : [W * .845, H * .33], m = Math.min(W, H), re = m * (tall ? .28 : .165), rm = m * (tall ? .15 : .115), dx = M[0] - E[0], dy = M[1] - E[1], d = Math.hypot(dx, dy), nx = -dy / d, ny = dx / d, a = d / 2 + (re + rm) * .5 + m * .07;
    const mid = [(E[0] + M[0]) / 2 + (rm - re) * .5 * dx / d, (E[1] + M[1]) / 2 + (rm - re) * .5 * dy / d], way = u => { const c = -Math.cos(u), s = Math.sin(u), w = (c < 0 ? re : rm) * 1.5 + m * .04; return [mid[0] + a * c * dx / d + w * 2 * s * c * nx, mid[1] + a * c * dy / d + w * 2 * s * c * ny]; };
    const pts = Array.from({ length: 181 }, (_, i) => way(i * TAU / 180)), u = t * .11;
    earth(this, ...E, re, t); moon(this, ...M, rm);
    this.line(pts, [255, 255, 255], .3, 1.2); g.beginPath(); for (let i = 0; i < 180; i += 1.5) { const j = i * TAU / 180, p = way(j), q = way(j + .01), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, k = (i % 15 ? 5 : 12) / l; g.moveTo(p[0], p[1]); g.lineTo(p[0] - (q[1] - p[1]) * k, p[1] + (q[0] - p[0]) * k); } g.strokeStyle = 'rgba(255,255,255,.62)'; g.lineWidth = 1.1; g.stroke();
    g.font = '600 13px "National Park", sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(232,238,230,.9)'; for (let i = 0; i < 12; i++) { const j = i * TAU / 12, p = way(j), q = way(j + .01), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; g.fillText(i ? `T+${i * 12} h` : 'T+0', p[0] - (q[1] - p[1]) / l * 28, p[1] + (q[0] - p[0]) / l * 28 + 4); }
    this.line(Array.from({ length: 40 }, (_, i) => way(u - i * .02)), ORANGE, .95, 2.6);
    const p = way(u), q = way(u + .01), s = tall ? 1.1 : 1.5; g.save(); g.translate(...p); g.rotate(Math.atan2(q[1] - p[1], q[0] - p[0])); g.scale(s, s); this.orb(0, 0, 30, [255, 255, 255], .35); const f = g.createLinearGradient(0, -8, 0, 8); f.addColorStop(0, '#f4f6f0'); f.addColorStop(.6, '#8f9694'); f.addColorStop(1, '#34393a');
    g.fillStyle = '#23282a'; g.beginPath(); g.moveTo(-22, -6); g.lineTo(-14, -3); g.lineTo(-14, 3); g.lineTo(-22, 6); g.fill(); g.fillStyle = f; g.fillRect(-15, -7, 22, 14); g.fillStyle = rgba(C.codex, 1); g.fillRect(3, -7, 4, 14); g.beginPath(); g.moveTo(7, -7); g.lineTo(18, -2); g.lineTo(18, 2); g.lineTo(7, 7); g.fill(); g.fillStyle = rgba(C.claude, 1); g.beginPath(); g.moveTo(19, -5); g.lineTo(25, -8); g.lineTo(31, -8); g.lineTo(31, 8); g.lineTo(25, 8); g.lineTo(19, 5); g.fill(); g.strokeStyle = rgba(C.claude, 1); g.lineWidth = 1.6; g.beginPath(); g.moveTo(31, -7); g.lineTo(38, -12); g.moveTo(31, 7); g.lineTo(38, 12); g.stroke(); g.restore();
  },
};

// Black, and more stars than you can count.
function space(c) {
  [c.width, c.height] = [1600, 1000]; const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, f = g.createLinearGradient(0, 0, W, H); f.addColorStop(0, '#07090c'); f.addColorStop(.5, '#0a0d12'); f.addColorStop(1, '#050608'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1500; i++) { const u = rnd('kx' + i), band = i % 3 ? rnd('ky' + i) : .62 - .5 * u + .16 * (rnd('ky' + i) + rnd('kz' + i) - 1), r = .35 + 1.1 * rnd('kr' + i) ** 5; g.fillStyle = `rgba(${i % 7 ? '232,238,248' : '255,214,176'},${.25 + .7 * rnd('ka' + i) ** 2})`; g.beginPath(); g.arc(u * W, band * H, r, 0, TAU); g.fill(); }
}
SKINS.moonshot = Object.assign(moonshot, { sky: space });

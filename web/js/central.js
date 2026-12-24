// Grand Central: dusk over a great railroad yard. Every machine is a station, Claude is a streamlined express under steam, Codex an electric with
// its arm on the wire. The clock over each station is right. `this` is the Holo, as in skins.js.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, lit, busy, fill } from './shade.js';

export const look = {
  bad: [232, 52, 72], blend: 'source-over', wave: { holo: [125, 29, 51], claude: [188, 62, 22], codex: [52, 72, 182], blend: 'source-over' },
  quiet: '#cfc3d3', small: '#d3c6d4', wrong: '#ff9da6', needs: '#ffdc48', shadow: '#1a1026', names: '#fbf2e4', says: '#ecdccb', ui: 'Barlow',
  term: { background: '#141219', foreground: '#efe5d8', cursor: '#f4b99a', selectionBackground: '#f4b99a44', black: '#25212c', red: '#ff6b78', green: '#8fd3a5', yellow: '#ffdc48', blue: '#9db0ff', magenta: '#dba3d6', cyan: '#8ccbd4', white: '#f3eadc',
    brightBlack: '#94889c', brightRed: '#ff9da6', brightGreen: '#b3e6c2', brightYellow: '#ffea8c', brightBlue: '#c0ccff', brightMagenta: '#ecc5e9', brightCyan: '#b6e2e8', brightWhite: '#fffaf2' },
};

const IVORY = [251, 240, 222], STONE = [196, 176, 170], EDGE = [240, 224, 208], BALLAST = [74, 60, 88], WALL = [122, 98, 116], STEEL = [206, 200, 214], NIGHT = [30, 20, 44], PLUM = [92, 34, 62], COPPER = [96, 158, 150], LAMP = [255, 232, 204], DULL = [98, 90, 106];
const LOW = -36, OUTER = R * .8, INNER = R * .5, HALL = 50;
const at = (h, m, r, a, y = 0) => h.pr(m.x + r * Math.cos(a), y, m.z + r * Math.sin(a));

// The city in the last light, and the ground under it. Painted once.
function dusk(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height;
  let seed = 23; const some = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#3b2a5c'); f.addColorStop(.1, '#7a4468'); f.addColorStop(.2, '#c9705f'); f.addColorStop(.255, '#e99b72'); f.addColorStop(.26, '#57395f'); f.addColorStop(.5, '#3f2e55'); f.addColorStop(1, '#251b38'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  // Rays from where the sun has gone down, as on an old poster.
  for (let i = 0; i < 26; i++) { const a = Math.PI + i * Math.PI / 25, w = Math.PI / 52; if (i % 2) continue; g.fillStyle = 'rgba(255,214,170,.075)'; g.beginPath(); g.moveTo(W * .43, 262); g.lineTo(W * .43 + 1900 * Math.cos(a - w), 262 + 1900 * Math.sin(a - w)); g.lineTo(W * .43 + 1900 * Math.cos(a + w), 262 + 1900 * Math.sin(a + w)); g.fill(); }
  // Three rows of towers, the nearest the darkest.
  [['#a85c69', 118, .5], ['#7b4767', 96, .62], ['#4c3059', 66, .8]].forEach(([col, high, near], row) => {
    for (let x = -30; x < W + 30;) {
      const w = 26 + 46 * some(), mid = 1 - Math.min(1, Math.abs(x / W - .43) * 1.7), hh = high * (.3 + .55 * some() + .75 * mid * some()), y = 262 - hh; g.fillStyle = col; g.fillRect(x, y, w, hh + 2);
      if (some() > .45) { g.fillRect(x + w * .16, y - 11, w * .68, 12); g.fillRect(x + w * .32, y - 21, w * .36, 12); if (some() > .5) g.fillRect(x + w * .48, y - 48, 2.4, 30); }
      g.fillStyle = `rgba(255,226,196,${.28 + .3 * near})`; for (let v = y + 7; v < 256; v += 8) for (let u = x + 5; u < x + w - 5; u += 7) if (some() > .66) g.fillRect(u, v, 2.6, 3.6);
      x += w + (row === 2 ? 3 : 1);
    }
  });
  // Haze where the city ends.
  f = g.createLinearGradient(0, 214, 0, 420); f.addColorStop(0, 'rgba(120,74,104,0)'); f.addColorStop(.24, 'rgba(120,74,104,.85)'); f.addColorStop(1, 'rgba(120,74,104,0)'); g.fillStyle = f; g.fillRect(0, 214, W, 206);
  f = g.createLinearGradient(0, 0, 0, 104); f.addColorStop(0, 'rgba(30,18,46,.9)'); f.addColorStop(.62, 'rgba(30,18,46,.6)'); f.addColorStop(1, 'rgba(30,18,46,0)'); g.fillStyle = f; g.fillRect(0, 0, W, 104);
  f = g.createRadialGradient(W * .48, H * .52, 120, W * .48, H * .56, 900); f.addColorStop(0, 'rgba(132,88,132,.34)'); f.addColorStop(1, 'rgba(132,88,132,0)'); g.fillStyle = f; g.fillRect(0, 262, W, H - 262);
}

// ---- trains ----

const PROFILE = [[-1, 0], [-1, .6], [-.8, .87], [-.36, 1], [.36, 1], [.8, .87], [1, .6], [1, 0]], NORMAL = [[-1, .05], [-.8, .6], [-.28, .96], [0, 1], [.28, .96], [.8, .6], [1, .05]];
// Shapes along the way it goes: [where, how wide, how high], from its back to its front.
const EXPRESS = [[-.5, 1, .94], [.12, 1, .94], [.3, .95, .88], [.41, .78, .7], [.475, .5, .48], [.5, .2, .24]], ELECTRIC = [[-.5, .86, .56], [-.4, 1, 1], [.4, 1, 1], [.5, .86, .56]], COACH = [[-.5, .95, .92], [-.46, 1, .95], [.46, 1, .95], [.5, .95, .92]];

function car(h, x, y, z, a, long, wide, high, shape, paint, glass, windows) {
  const g = h.g, A = [Math.cos(a), Math.sin(a)], q = (u, w, v) => h.pr(x + A[0] * u * long - A[1] * w * wide, y + v * high, z + A[1] * u * long + A[0] * w * wide), rows = shape.map(([u, w, v]) => PROFILE.map(([p, o]) => q(u, p * w, o * v)));
  const seen = p => { let s = 0; for (let i = 0; i < p.length; i++) { const b = p[(i + 1) % p.length]; s += p[i][0] * b[1] - b[0] * p[i][1]; } return s; };
  const side = (p, c) => { path(g, p); g.fillStyle = g.strokeStyle = rgba(c, 1); g.fill(); g.lineWidth = .7; g.stroke(); };
  for (let i = 0; i < rows.length - 1; i++) {
    const [u0, w0, v0] = shape[i], [u1, w1, v1] = shape[i + 1], lean = Math.min(1.4, ((w0 - w1) * wide + (v0 - v1) * high) / Math.max(1, (u1 - u0) * long));
    for (let j = 0; j < 7; j++) { const p = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]]; if (seen(p) >= 0) continue; const [n, up] = NORMAL[j]; side(p, lit(paint(j, i), -A[1] * n + A[0] * lean * .6, up, A[0] * n + A[1] * lean * .6)); }
  }
  for (const [p, s] of [[rows[rows.length - 1], 1], [rows[0].slice().reverse(), -1]]) if (seen(p) > 0) side(p, lit(paint(7, 0), A[0] * s, .1, A[1] * s));
  for (const s of [-1, 1]) {                                     // on the side that is seen: a light line and a row of windows
    const edge = v => [q(-.47, s * 1.01, v), q(windows[1] + .03, s * 1.01, v)], e = [q(-.4, s, .1), q(.1, s, .1), q(.1, s, .5), q(-.4, s, .5)]; if ((seen(e) > 0) !== (s > 0)) continue;
    h.line(edge(.14), IVORY, .95, Math.max(.8, 1.5 * e[0][2]));
    g.beginPath(); for (let i = 0, n = windows[2], w = (windows[1] - windows[0]) / n; i < n; i++) { const u = windows[0] + i * w, p = [q(u + w * .16, s * 1.01, .28), q(u + w * .84, s * 1.01, .28), q(u + w * .84, s * 1.01, .52), q(u + w * .16, s * 1.01, .52)]; p.forEach((o, k) => k ? g.lineTo(o[0], o[1]) : g.moveTo(o[0], o[1])); g.closePath(); } g.fillStyle = rgba(glass, 1); g.fill();
  }
  return q;
}

function puffs(h, x, y, z, t, { n = 8, up = 90, r = 7, c = [236, 222, 226], a = .8, drift = 34, speed = .22 }) {
  const g = h.g;
  for (let i = n - 1; i >= 0; i--) { const u = (i / n + t * speed) % 1, e = h.pr(x + drift * u + 4 * Math.sin(i * 2.7 + t), y + up * u, z + 6 * Math.sin(i * 1.9)), k = (r + r * 2.3 * u) * e[2]; g.beginPath(); g.arc(e[0], e[1], k, 0, TAU); g.fillStyle = rgba(tone(c, .84), a * Math.min(1, u * 8) * (1 - u) ** 1.3); g.fill(); g.beginPath(); g.arc(e[0] - .2 * k, e[1] - .24 * k, .7 * k, 0, TAU); g.fillStyle = rgba(c, a * Math.min(1, u * 8) * (1 - u) ** 1.3); g.fill(); }
}

function train(h, s, x, y, z, a, c, on, dim, cars, t, ring) {
  const g = h.g, claude = s.tool === 'claude', long = claude ? 66 : 58, glass = dim ? [70, 62, 84] : on ? mix(LAMP, [255, 255, 255], .3 + .3 * Math.sin(t * 9 + x)) : [214, 188, 178], roof = claude ? tone(c, .62) : [150, 156, 184];
  // Where each part stands: behind the engine, on the same bend.
  const parts = [{ x, z, a, front: true }]; for (let i = 0; i < cars; i++) { const w = ring.a - ring.way * (long / 2 + 25 + 48 * i) / ring.r; parts.push({ x: ring.m.x + ring.r * Math.cos(w), z: ring.m.z + ring.r * Math.sin(w), a: w + ring.way * Math.PI / 2 }); }
  for (const p of parts) { const l = p.front ? long / 2 : 23, A = [Math.cos(p.a), Math.sin(p.a)]; fill(g, [[-l, -15], [l + 3, -15], [l + 3, 13], [-l, 13]].map(([u, w]) => h.pr(p.x + A[0] * u - A[1] * w + 5, y - .5, p.z + A[1] * u + A[0] * w - 4)), NIGHT, .5); }
  if (on) {                                                      // the light ahead of it
    const A = [Math.cos(a), Math.sin(a)], o = (u, w) => h.pr(x + A[0] * u - A[1] * w, y + 1, z + A[1] * u + A[0] * w), p = o(long / 2, 0), q = o(long / 2 + 96, 0), f = g.createLinearGradient(p[0], p[1], q[0], q[1]); f.addColorStop(0, rgba(LAMP, .62)); f.addColorStop(1, rgba(LAMP, 0)); path(g, [o(long / 2 - 4, 4), o(long / 2 + 96, 34), o(long / 2 + 96, -34), o(long / 2 - 4, -4)]); g.fillStyle = f; g.fill();
  }
  parts.sort((p, q) => (q.x - p.x) * h.sy + (q.z - p.z) * h.cy);
  for (const p of parts) {
    if (!p.front) { car(h, p.x, y + 3, p.z, p.a, 45, 11.5, 24, COACH, j => j > 1 && j < 5 ? roof : tone(c, .9), glass, [-.44, .44, 6]); continue; }
    const q = car(h, x, y + 3, z, a, long, claude ? 12.5 : 13, claude ? 28 : 27, claude ? EXPRESS : ELECTRIC, claude ? (j, i) => j === 3 || i > 3 && j > 1 && j < 5 ? IVORY : c : (j, i) => j > 1 && j < 5 ? i === 1 ? roof : c : c, glass, claude ? [-.44, .02, 4] : [-.34, .34, 5]);
    const nose = q(claude ? .49 : .5, 0, claude ? .3 : .3), k = nose[2];
    if (Math.cos(a) * h.sy + Math.sin(a) * h.cy < .3) { g.fillStyle = rgba(dim ? DULL : [255, 250, 240], 1); g.beginPath(); if (claude) g.arc(nose[0], nose[1], 3.3 * k, 0, TAU); else for (const w of [-.55, .55]) { const e = q(.505, w, .28); g.moveTo(e[0] + 2.4 * k, e[1]); g.arc(e[0], e[1], 2.4 * k, 0, TAU); } g.fill(); if (on) h.orb(nose[0], nose[1], 20 * k, LAMP, .9); }
    if (!claude) {                                               // its arm on the wire
      const top = s.state === 'failed' || dim ? 1.22 : 1.78, l = [q(-.2, 0, 1), q(.05, 0, (1 + top) / 2), q(-.16, 0, top)], bar = [q(-.16, -.8, top), q(-.16, .8, top)]; h.line(l, [44, 36, 60], 1, 1.7 * k); h.line(bar, [226, 220, 232], 1, 2.2 * k);
      if (on && Math.sin(t * 13 + x) > .2) { const e = q(-.16, .2 * Math.sin(t * 7), top); h.orb(e[0], e[1], 15 * k, [196, 214, 255], 1); }
    } else if (on) { const e = [.06, 1.02]; const u = Math.cos(a) * e[0] * long, w = Math.sin(a) * e[0] * long; puffs(h, x + u, y + 31, z + w, t + hash(s.key) * 9, {}); }
  }
}

// ---- stations ----

function rail(h, m, r, y, c, a) {                                // two rails on sleepers, round and round
  const g = h.g, n = Math.round(r * .42), k = h.pr(m.x, y, m.z)[2]; g.beginPath();
  for (let i = 0; i < n; i++) { const w = i * TAU / n, p = at(h, m, r - 11, w, y), q = at(h, m, r + 11, w, y); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
  g.strokeStyle = rgba(tone(BALLAST, .56), a); g.lineWidth = 3.6 * k; g.lineCap = 'butt'; g.stroke(); g.lineCap = 'round';
  for (const o of [-6.5, 6.5]) h.line(h.ring(m, r + o, y + 1, 0, TAU, 64), c, a, Math.max(1, 1.7 * k));
}
function band(h, m, r0, r1, y, c) { const g = h.g; g.beginPath(); for (const r of [r1, r0]) { h.ring(m, r, y, 0, TAU, 64).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); } g.fillStyle = rgba(c, 1); g.fill('evenodd'); }
function drum(h, m, r0, y0, r1, y1, c, lid) {                    // a round wall, lighter where the last light falls on it
  const g = h.g, a = h.pr(m.x, y0, m.z), b = h.pr(m.x, y1, m.z), p = r0 * a[2], q = r1 * b[2], w = Math.max(p, q), f = g.createLinearGradient(a[0] - w, 0, a[0] + w, 0); f.addColorStop(0, rgba(tone(c, .92), 1)); f.addColorStop(.26, rgba(tone(c, 1.22), 1)); f.addColorStop(.62, rgba(tone(c, .8), 1)); f.addColorStop(1, rgba(tone(c, .48), 1));
  g.beginPath(); g.ellipse(a[0], a[1], p, p * h.sp, 0, 0, Math.PI); g.lineTo(b[0] - q, b[1]); g.lineTo(b[0] + q, b[1]); g.closePath(); g.fillStyle = f; g.fill(); if (lid) { g.beginPath(); g.ellipse(b[0], b[1], q, q * h.sp, 0, 0, TAU); g.fillStyle = rgba(lid, 1); g.fill(); }
}
// An arch in a round wall.
const arch = (h, m, r, a, w, lo, hi) => [[-w, lo], [-w, hi], [-w * .7, hi + w * r * .62], [0, hi + w * r * .9], [w * .7, hi + w * r * .62], [w, hi], [w, lo]].map(([o, y]) => at(h, m, r, a + o, y));

// A round clock that shows what time it is.
function clock(h, x, y, r, rim, ring, face, ink) {
  const g = h.g, d = new Date(), min = d.getMinutes() + d.getSeconds() / 60, hour = d.getHours() % 12 + min / 60;
  for (const [q, c] of [[1.2, rim], [1.08, ring], [.98, face]]) { g.fillStyle = rgba(c, 1); g.beginPath(); g.arc(x, y, r * q, 0, TAU); g.fill(); }
  g.beginPath(); for (let i = 0; i < 12; i++) { const a = i * TAU / 12, l = i % 3 ? .82 : .7; g.moveTo(x + r * .92 * Math.cos(a), y + r * .92 * Math.sin(a)); g.lineTo(x + r * l * Math.cos(a), y + r * l * Math.sin(a)); } g.strokeStyle = rgba(ink, .9); g.lineWidth = Math.max(.8, .07 * r); g.lineCap = 'butt'; g.stroke(); g.lineCap = 'round';
  for (const [u, l, w] of [[hour / 12, .5, .17], [min / 60, .78, .1]]) { const a = u * TAU - Math.PI / 2; h.line([[x - .12 * r * Math.cos(a), y - .12 * r * Math.sin(a)], [x + l * r * Math.cos(a), y + l * r * Math.sin(a)]], ink, 1, Math.max(1, w * r)); }
}

function hall(h, m, share, up, pale, hot, t) {
  const g = h.g, k = h.pr(m.x, 0, m.z)[2], stone = pale(STONE), roof = pale(COPPER);
  if (up) h.orb(...h.pr(m.x, 0, m.z - 20).slice(0, 2), 130 * k, LAMP, .5);
  fill(g, h.ring({ x: m.x + 22, z: m.z - 8 }, HALL + 10, .5, 0, TAU, 30), NIGHT, .45);
  drum(h, m, HALL + 9, 0, HALL + 9, 5, tone(stone, .9), tone(stone, 1.2)); drum(h, m, HALL, 5, HALL, 31, stone);
  const n = 13, open = Math.round(share * n);                    // as many windows are lit as agents work, of all that stand here
  for (let i = 0; i < n; i++) { const a = -Math.PI + (i + .5) * Math.PI / n, order = (i * 5) % n; fill(g, arch(h, m, HALL + .5, a, .083, 7, 19), tone(stone, .55)); fill(g, arch(h, m, HALL + 1, a, .062, 7, 19), up ? order < open ? mix(LAMP, [255, 255, 255], .2) : [104, 72, 96] : [44, 38, 54]); }
  drum(h, m, HALL + 5, 31, HALL + 5, 36, tone(stone, 1.1), tone(stone, 1.26));
  const dome = [[43, 36], [41, 45], [33, 54], [20, 60], [8, 62]]; for (let i = 0; i < 4; i++) drum(h, m, dome[i][0], dome[i][1], dome[i + 1][0], dome[i + 1][1], roof, i === 3 ? tone(roof, 1.2) : tone(roof, .9));
  for (let i = 0; i < 9; i++) { const a = -Math.PI * .96 + i * Math.PI * .92 / 8; h.line(dome.map(([r, y]) => at(h, m, r, a, y)), tone(roof, .66), .8, 1); }
  // The clock over the roof.
  const e = h.pr(m.x, 82, m.z), foot = h.pr(m.x, 62, m.z), r = 17 * e[2];
  h.line([foot, e], tone(pale(PLUM), .7), 1, 5 * k); if (up) h.orb(e[0], e[1], r * 2.3, LAMP, .5);
  clock(h, e[0], e[1], r, pale(PLUM), pale([232, 196, 170]), up ? [255, 251, 243] : [150, 142, 156], up ? NIGHT : [70, 62, 80]);
}

// A mast with a lamp, beside the track.
function mast(h, x, z, c, high, glow) {
  const g = h.g, foot = h.pr(x, 0, z), top = h.pr(x, high, z), k = top[2]; h.line([foot, top], [36, 26, 50], 1, 3 * k); h.line([foot, top], [150, 136, 160], 1, 1.1 * k);
  if (glow) h.orb(top[0], top[1], 30 * k, c, glow); g.fillStyle = rgba([30, 22, 42], 1); g.beginPath(); g.arc(top[0], top[1], 8.4 * k, 0, TAU); g.fill(); g.fillStyle = rgba(c, 1); g.beginPath(); g.arc(top[0], top[1], 5.6 * k, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(top[0] - 1.6 * k, top[1] - 1.8 * k, 1.6 * k, 0, TAU); g.fill();
}

// Lines that lead past the stations: [height on the map, how much it bends, where its bend is].
const YARD = [[1240, .00012, -300], [1130, .00012, -300], [860, .0002, 200], [-640, -.00016, -200], [-740, -.00016, -200], [-880, -.0002, 300]];
const bend = ([z, b, x0], x) => z - b * (x - x0) ** 2;

const central = {
  // What the board says about a train.
  board: (s, stuck, ago) => s.state === 'asks' ? 'now boarding' : s.state === 'failed' ? 'canceled' : stuck ? 'delayed' : s.state === 'turn' ? ago ? 'arrived ' + ago : 'arrived' : ago ? 'en route ' + ago : 'departs',
  sky: dusk, where: new Map(), slots: new Map(), dark: new Set(),
  // Trains stand on the rails: on the outer ring, and on the inner one when there are many.
  place(s, m, i, n, t) {
    const many = n > 7, inner = many && i % 3 === 2, all = many ? inner ? Math.floor(n / 3) : n - Math.floor(n / 3) : n, k = many ? inner ? Math.floor(i / 3) : i - Math.floor(i / 3) : i, want = (k + .5) / all * TAU + m.x * .002 + .4 + (inner ? .5 : 0);
    let a = this.turn.get(s.key); a = a === undefined ? want : a + (want - a) * .06; this.turn.set(s.key, a);
    const r = inner ? INNER : OUTER, room = r * TAU / all, w = hash(s.key) * TAU, q = a + (busy(s) ? Math.min(.16, room / r * .16) * Math.sin(t * .42 + w) : 0), way = hash(s.key + 'way') > .5 ? 1 : -1;
    central.slots.set(s.key, { m, r, a: q, room, way }); return [m.x + r * Math.cos(q), 15, m.z + r * Math.sin(q)];
  },
  ground(t) {
    const g = this.g, wide = 2600, big = this.far / 1500;
    for (const [i, y] of YARD.entries()) {
      const line = y.map((v, j) => j === 1 ? v / big : v * big), pts = o => Array.from({ length: 31 }, (_, n) => { const x = (-wide + 2 * wide * n / 30) * big; return this.pr(x, LOW, bend(line, x) + o); }).filter(p => p[2] > 0), a = i < 3 ? .3 : .42;
      this.line(pts(0), [34, 24, 48], .5, 17 * pts(0)[15][2]); for (const o of [-7, 7]) this.line(pts(o), STEEL, a, 1.1);
    }
    // One long night train far out, with light in its windows.
    for (const [row, speed, n, from] of [[0, 62, 13, 0], [4, -48, 10, 900]]) {
      const line = YARD[row].map((v, j) => j === 1 ? v / big : v * big), x0 = ((t * speed + from) % (2 * wide + 900) + 2 * wide + 900) % (2 * wide + 900) - wide - 450;
      for (let i = 0; i < n; i++) { const x = (x0 - i * 66) * big, z = bend(line, x), p = this.pr(x - 28 * big, LOW + 3, z), q = this.pr(x + 28 * big, LOW + 3, bend(line, x + 28 * big)), k = p[2] * big; if (p[2] <= 0 || q[0] < -60 || p[0] > innerWidth + 60) continue; fill(g, [p, q, [q[0], q[1] - 19 * k], [p[0], p[1] - 19 * k]], [58, 36, 70]); fill(g, [[p[0], p[1] - 19 * k], [q[0], q[1] - 19 * k], [q[0], q[1] - 25 * k], [p[0], p[1] - 25 * k]], [104, 74, 108]); g.fillStyle = rgba(LAMP, .92); for (let j = 0; j < 5; j++) { const u = (j + .5) / 5, X = p[0] + (q[0] - p[0]) * u, Y = p[1] + (q[1] - p[1]) * u; g.fillRect(X - 3 * k, Y - 14 * k, 6 * k, 6 * k); } }
    }
    // The lamps of the yard.
    for (let i = 0; i < 74; i++) { const line = YARD[i % 6].map((v, j) => j === 1 ? v / big : v * big), x = (rnd('lamp' + i) - .5) * 4200 * big, e = this.pr(x, LOW + 12, bend(line, x) + (i % 2 ? 24 : -24)), c = [LAMP, [150, 176, 255], [255, 128, 140]][i % 7 === 3 ? 2 : i % 3 === 1 ? 1 : 0]; if (e[2] <= 0) continue; this.orb(e[0], e[1], 10 * e[2], c, .55); g.fillStyle = rgba(c, .95); g.beginPath(); g.arc(e[0], e[1], 1.7 * e[2], 0, TAU); g.fill(); }
  },
  // A viaduct with two tracks. Where nobody is connected, the middle is missing.
  road(a, b, up, t) {
    const g = this.g, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), u = [dx / d, dz / d], from = R - 6, to = d - R + 6, q = (s, o, y) => this.pr(a.x + u[0] * s - u[1] * o, y, a.z + u[1] * s + u[0] * o), c = up ? STONE : DULL;
    if (to - from < 20) return;
    for (const [s0, s1] of up ? [[from, to]] : [[from, from + (to - from) * .36], [from + (to - from) * .64, to]]) {
      fill(g, [q(s0, -20, LOW), q(s1, -20, LOW), q(s1, 34, LOW), q(s0, 34, LOW)], NIGHT, .4);
      const face = (-u[1] * this.sy + u[0] * this.cy) > 0 ? -1 : 1, n = Math.max(1, Math.round((s1 - s0) / 42)), w = (s1 - s0) / n; fill(g, [q(s0, 17 * face, LOW), q(s1, 17 * face, LOW), q(s1, 17 * face, 0), q(s0, 17 * face, 0)], tone(c, .62));
      for (let i = 0; i < n; i++) { const m = s0 + (i + .5) * w; fill(g, [[-.33, LOW], [-.33, -22], [-.24, -13], [0, -8], [.24, -13], [.33, -22], [.33, LOW]].map(([o, y]) => q(m + o * w, 17 * face, y)), NIGHT, .85); }
      fill(g, [q(s0, -17, 0), q(s1, -17, 0), q(s1, 17, 0), q(s0, 17, 0)], tone(BALLAST, .92)); this.line([q(s0, 17 * face, 0), q(s1, 17 * face, 0)], tone(c, 1.3), 1, 1.8);
      for (const o of [-8, 8]) { g.beginPath(); for (let s = s0 + 5; s < s1; s += 11) { const p = q(s, o - 6, .5), r = q(s, o + 6, .5); g.moveTo(p[0], p[1]); g.lineTo(r[0], r[1]); } g.strokeStyle = rgba(tone(BALLAST, .56), 1); g.lineWidth = 2.4 * this.pr(a.x, 0, a.z)[2]; g.stroke(); for (const w of [-3.6, 3.6]) this.line([q(s0, o + w, 1), q(s1, o + w, 1)], up ? STEEL : DULL, .95, 1); }
    }
    if (!up) for (const s of [.37, .63]) mast(this, a.x + u[0] * (from + (to - from) * s), a.z + u[1] * (from + (to - from) * s), C.bad, 34, .9);
    else for (const [o, way] of [[-8, 1], [8, -1]]) for (let i = 0; i < 2; i++) { const v = (t * .07 + i / 2 + (o > 0 ? .2 : 0)) % 1, s = from + (to - from) * (way > 0 ? v : 1 - v), e = q(s, o, 7); this.orb(e[0], e[1], 13 * e[2], LAMP, .8); g.fillStyle = rgba([255, 250, 240], 1); g.beginPath(); g.arc(e[0], e[1], 2.4 * e[2], 0, TAU); g.fill(); }
  },
  platform(m, machine, list, t) {
    const g = this.g, up = machine.up, id = machine.id, pale = up ? c => c : c => mix(c, DULL, .68), work = up ? list.filter(busy).length : 0, hot = list.some(s => s.state === 'asks'), old = central.where.get(id), share = list.length ? work / list.length : 0, now = old === undefined ? share : old + (share - old) * .04; central.where.set(id, now); central.dark[up ? 'delete' : 'add'](id);
    fill(g, this.ring({ x: m.x + 30, z: m.z - 10 }, R * 1.04, LOW, 0, TAU, 48), NIGHT, .5);
    drum(this, m, R * 1.02, LOW, R * 1.02, -4, pale(WALL)); for (let i = 0; i < 25; i++) { const a = -Math.PI + (i + .5) * Math.PI / 25; fill(g, arch(this, m, R * 1.022, a, .042, LOW, LOW + 14), up ? i % 4 === 1 ? mix(LAMP, [220, 130, 110], .35) : [44, 30, 58] : [40, 34, 50]); }
    drum(this, m, R * 1.045, -5, R * 1.045, 0, pale(STONE)); fill(g, this.ring(m, R * 1.045, 0), pale(EDGE)); fill(g, this.ring(m, R * .985, 0), pale(BALLAST));
    band(this, m, OUTER - 41, OUTER - 14, 2, pale(STONE)); band(this, m, OUTER - 18, OUTER - 14, 2.5, pale(EDGE)); band(this, m, INNER - 32, INNER - 14, 2, pale(STONE)); band(this, m, INNER - 18, INNER - 14, 2.5, pale(EDGE)); band(this, m, OUTER - 41, OUTER - 38, 2.5, pale(EDGE));
    rail(this, m, OUTER, 0, pale(STEEL), 1); rail(this, m, INNER, 0, pale(STEEL), .9);
    if (up) for (let i = 0; i < 10; i++) { const a = (i + .5) * TAU / 10 + hash(id), e = at(this, m, OUTER - 27, a, 26), f = at(this, m, OUTER - 27, a, 2); this.orb(f[0], f[1], 34 * f[2], LAMP, .3); this.line([f, e], [64, 46, 78], 1, 1.4); this.orb(e[0], e[1], 11 * e[2], LAMP, .8); g.fillStyle = rgba([255, 248, 236], 1); g.beginPath(); g.arc(e[0], e[1], 2.2 * e[2], 0, TAU); g.fill(); }
    if (hot) { const u = .5 + .5 * Math.sin(t * 3); this.line(this.ring(m, R * 1.045, 1), NIGHT, .6, 6); this.line(this.ring(m, R * 1.045, 1), C.ask, .75 + .25 * u, 3.4); }
    hall(this, m, now, up, pale, hot, t);
    if (!up) for (const a of [-2.5, -1.57, -.64]) { const p = o => at(this, m, R * .93, a + o, 0), e = (o, y) => at(this, m, R * .93, a + o, y); for (const o of [-.13, .13]) this.line([p(o), e(o, 20)], [60, 48, 70], 1, 2); for (let i = 0; i < 6; i++) fill(g, [e(-.15 + i * .05, 11), e(-.1 + i * .05, 11), e(-.1 + i * .05, 20), e(-.15 + i * .05, 20)], i % 2 ? C.bad : IVORY); }
  },
  agent(s, p, e, t) {
    const g = this.g, slot = central.slots.get(s.key), ahead = p[1] > 20, cold = central.dark.has(s.machine), on = busy(s) && !cold, asks = s.state === 'asks' && !cold, off = s.state === 'failed', base = C[s.tool], c = cold ? mix(base, DULL, .6) : off ? mix(base, DULL, .84) : s.quiet && !asks ? mix(base, [116, 96, 126], .5) : base;
    const at_ = { x: p[0], z: p[2] }, m = slot?.m || at_, a = ahead || !slot ? hash(s.key) * TAU : slot.a + slot.way * Math.PI / 2, out = slot ? [Math.cos(slot.a), Math.sin(slot.a)] : [0, -1];
    if (asks) for (let i = 0; i < 3; i++) { const u = (t * .45 + i / 3) % 1; this.line(this.ring(at_, 26 + 62 * u, 2, 0, TAU, 36), C.ask, 1 - u, 2.6); }
    const helpers = Math.min(12, s.helpers.length), cars = ahead || !slot ? 0 : Math.max(0, Math.min(1 + helpers, 4, Math.floor((slot.room - 78) / 48)));
    train(this, s, p[0], ahead ? LOW : 0, p[2], a, c, on, cold || off || s.quiet && !asks, cars, t, slot ? { ...slot } : { m, r: 100, a: 0, way: 1 });
    // Helpers are porters with a red cap, on the platform beside their train.
    for (let i = 0; i < helpers && slot && !ahead; i++) { const w = slot.a + (i - (helpers - 1) / 2) * 13 / slot.r + .02 * Math.sin(t * 1.4 + i * 2), q = at(this, m, slot.r - 24 - 5 * (i % 2), w, 2), k = q[2], y = Math.abs(Math.sin(t * 5 + i)) * 1.6 * k; g.fillStyle = rgba([48, 32, 62], 1); g.beginPath(); g.roundRect(q[0] - 2.7 * k, q[1] - 12 * k - y, 5.4 * k, 12 * k, 2 * k); g.fill(); g.fillStyle = rgba([238, 196, 168], 1); g.beginPath(); g.arc(q[0], q[1] - 14.4 * k - y, 2.7 * k, 0, TAU); g.fill(); g.fillStyle = rgba([222, 48, 62], 1); g.fillRect(q[0] - 3 * k, q[1] - 18 * k - y, 6 * k, 2.8 * k); }
    if (asks) {                                                  // the signal is yellow, and so is the light over it
      const x = p[0] + out[0] * 25, z = p[2] + out[1] * 25, top = this.pr(x, 92, z), sky = this.pr(x, 360, z), k = top[2], w = (4 + 1.4 * Math.sin(t * 5)) * k, f = g.createLinearGradient(0, top[1], 0, sky[1]); f.addColorStop(0, rgba(C.ask, .85)); f.addColorStop(1, rgba(C.ask, 0)); g.fillStyle = f; g.beginPath(); g.moveTo(top[0] - w, top[1]); g.lineTo(top[0] + w, top[1]); g.lineTo(sky[0] + 3 * w, sky[1]); g.lineTo(sky[0] - 3 * w, sky[1]); g.fill(); mast(this, x, z, C.ask, 92, .95);
    }
    if (off) mast(this, p[0] + out[0] * 25, p[2] + out[1] * 25, C.bad, 52, .5 + .4 * Math.sin(t * 3));
  },
  // Who does not get on has a signal against it: red when it went wrong, white when it only stands still.
  stuck(p, e, kind, t) {
    const g = this.g, bad = kind === 'circles' || kind === 'stopped', slot = [...central.slots.values()].find(s => Math.hypot(s.m.x + s.r * Math.cos(s.a) - p[0], s.m.z + s.r * Math.sin(s.a) - p[2]) < 1), c = bad ? C.bad : [236, 232, 246];
    if (kind === 'circles') this.around({ x: p[0], z: p[2] }, C.bad, t);
    if (!slot) return;
    const a = slot.a + slot.way * 47 / slot.r, q = (r, y, o = 0) => at(this, slot.m, slot.r + r, a + o, y);
    mast(this, slot.m.x + (slot.r + 19) * Math.cos(a), slot.m.z + (slot.r + 19) * Math.sin(a), c, 48, bad ? .55 + .4 * Math.sin(t * 4) : .5);
    if (bad) { for (const r of [-13, 13]) this.line([q(r, 0), q(r, 15)], [60, 44, 72], 1, 2.4); for (let i = 0; i < 6; i++) { const r = -15 + i * 5; fill(g, [q(r, 8), q(r + 5, 8), q(r + 5, 17), q(r, 17)], i % 2 ? C.bad : IVORY); } }
  },
  // Milestones on the way that a pathfinder has found.
  flag(x, z, high, t, last) {
    const g = this.g, foot = this.pr(x, LOW + 34, z), top = this.pr(x, high, z), k = top[2], w = (last ? 13 : 9) * k; this.line([foot, top], [40, 28, 54], 1, 3 * k); this.line([foot, top], IVORY, 1, 1.2 * k);
    g.fillStyle = rgba([40, 28, 54], 1); g.beginPath(); g.arc(top[0], top[1], w * 1.2, 0, TAU); g.fill(); g.fillStyle = rgba(last ? C.ask : IVORY, 1); g.beginPath(); g.arc(top[0], top[1], w, 0, TAU); g.fill(); g.fillStyle = rgba(last ? [40, 28, 54] : [125, 29, 51], 1); g.fillRect(top[0] - w * .74, top[1] - w * .2, w * 1.48, w * .4);
  },
  // A message is a mail car. Its track comes out of the dark and goes back into it.
  route: (p, q) => { const d = Math.hypot(p[0] - q[0], p[2] - q[2]), n = [-(q[2] - p[2]) / (d || 1), (q[0] - p[0]) / (d || 1)], o = Math.min(70, d * .16); return u => { const s = Math.sin(Math.PI * u); return [p[0] + (q[0] - p[0]) * u + n[0] * o * s, 12 + Math.min(120, 30 + d * .16) * s, p[2] + (q[2] - p[2]) * u + n[1] * o * s]; }; },
  pipe(pts, fresh) {
    const g = this.g, side = (i, o) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(32, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [pts[i][0] - (b[1] - a[1]) / l * o * pts[i][2], pts[i][1] + (b[0] - a[0]) / l * o * pts[i][2]]; }, a = fresh === 1 ? 1 : .5;
    g.beginPath(); for (let i = 1; i < 32; i++) { const p = side(i, -7), q = side(i, 7); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.strokeStyle = rgba([46, 32, 62], .85 * a); g.lineWidth = 2.6; g.stroke();
    for (const o of [-4.6, 4.6]) { const l = pts.map((_, i) => side(i, o)); this.line(l, NIGHT, .7 * a, 2.8); this.line(l, IVORY, .9 * a, 1.1); }
  },
  carry(e, was, c) {
    const g = this.g, a = Math.atan2(e[1] - was[1], e[0] - was[0]), k = (e[2] || .6) * 1.15; this.orb(e[0], e[1], 26 * k, c, .6); g.save(); g.translate(e[0], e[1] - 5 * k); g.rotate(a);
    g.fillStyle = rgba(NIGHT, .9); g.beginPath(); g.roundRect(-14 * k, -7.6 * k, 28 * k, 15.2 * k, 5 * k); g.fill(); g.fillStyle = rgba(c, 1); g.beginPath(); g.roundRect(-13 * k, -6.6 * k, 26 * k, 13.2 * k, 4.4 * k); g.fill(); g.fillStyle = rgba(IVORY, 1); g.fillRect(-7 * k, -4 * k, 14 * k, 8 * k); this.line([[-7 * k, -4 * k], [0, 1 * k], [7 * k, -4 * k]], [125, 29, 51], 1, 1.1 * k); g.restore();
  },
  // The name stands on an enamel board, as over every platform.
  sign(x, y, w, up) {
    const g = this.g; g.save(); g.shadowColor = 'rgba(16,8,28,.6)'; g.shadowBlur = 10; g.shadowOffsetY = 3; g.fillStyle = rgba(up ? PLUM : [84, 74, 92], 1); g.beginPath(); g.roundRect(x - w - 7, y - 10, 2 * w + 14, 60, 6); g.fill(); g.restore();
    g.strokeStyle = rgba(IVORY, .92); g.lineWidth = 1.5; g.beginPath(); g.roundRect(x - w - 3.5, y - 6.5, 2 * w + 7, 53, 3.5); g.stroke();
  },
  // The login: under the roof of the hall, with a train to each side.
  iris(t, W, H) {
    const g = this.g, x = W / 2 + this.px * 22, y = H * .47 + this.py * 14, big = Math.max(W, H * 1.35);
    let f = g.createRadialGradient(x, y, 0, x, y, big * .75); f.addColorStop(0, '#ffe3c2'); f.addColorStop(.1, '#f3aa80'); f.addColorStop(.3, '#a4526a'); f.addColorStop(.62, '#4a2c5a'); f.addColorStop(1, '#1f1430'); g.fillStyle = f; g.fillRect(0, 0, W, H);
    const deep = [.075, .11, .16, .235, .345, .5, .73, 1.06], floor = r => y + r * big * .42;
    // The floor, with a shine down the middle.
    g.fillStyle = '#2a1b3c'; g.beginPath(); g.moveTo(x - big * .05, y + big * .02); g.lineTo(x + big * .05, y + big * .02); g.lineTo(x + big * 1.4, H + 200); g.lineTo(x - big * 1.4, H + 200); g.fill();
    f = g.createLinearGradient(0, y, 0, H); f.addColorStop(0, 'rgba(255,206,164,.6)'); f.addColorStop(1, 'rgba(255,206,164,.06)'); g.fillStyle = f; g.beginPath(); g.moveTo(x - big * .016, y + big * .02); g.lineTo(x + big * .016, y + big * .02); g.lineTo(x + big * .26, H + 100); g.lineTo(x - big * .26, H + 100); g.fill();
    for (const s of [-1, 1]) for (const o of [.62, .92]) this.line([[x + s * big * .02 * o * 2, y + big * .021], [x + s * big * 1.25 * o, H + 160]], STEEL, .75, 1.6);
    // Arches, each one nearer and darker.
    g.lineCap = 'butt';
    deep.forEach((r, i) => { const rx = r * big * .56, ry = r * big * .5, w = r * big * .055, c = mix([214, 116, 104], [40, 24, 58], (i + 1) / deep.length); for (const [o, k] of [[0, c], [w * .55, tone(c, .74)]]) { g.strokeStyle = rgba(k, 1); g.lineWidth = w; g.beginPath(); g.moveTo(x - rx - o, floor(r)); g.lineTo(x - rx - o, y); g.ellipse(x, y, rx + o, ry + o, 0, Math.PI, TAU); g.lineTo(x + rx + o, floor(r)); g.stroke(); }
      for (let j = 1; j < 12; j++) { const a = Math.PI + j * Math.PI / 12, q = .5 + .5 * Math.sin(t * .8 + j + i); g.fillStyle = rgba([255, 240, 220], .55 + .4 * q); g.beginPath(); g.arc(x + (rx - w * .6) * Math.cos(a), y + (ry - w * .6) * Math.sin(a), Math.max(.8, w * .1), 0, TAU); g.fill(); } });
    { const r = Math.min(H * .06, W * .1), cx = x, cy = Math.max(r * 1.5, y - big * .27); this.line([[cx, -10], [cx, cy]], [40, 24, 58], 1, r * .12); this.orb(cx, cy, r * 2.6, LAMP, .6); clock(this, cx, cy, r, PLUM, [232, 196, 170], [255, 251, 243], NIGHT); }
    g.lineCap = 'round';
    // The trains, side by side with you.
    for (const [s, c, claude] of [[-1, C.claude, true], [1, C.codex, false]]) {
      const n = .3 + .035 * Math.sin(t * .35 + s), far = .05, q = (r, u, v) => [x + s * r * big * u, y + r * big * v]; const wall = (u0, v0, u1, v1, col) => fill(g, [q(far, u0, v0), q(n, u0, v0), q(n, u1, v1), q(far, u1, v1)], col);
      wall(.42, .4, .42, -.06, tone(c, .62));
      for (let i = 0; i < 15; i++) { const r0 = far * (n / far) ** (i / 15), r1 = far * (n / far) ** ((i + .72) / 15); fill(g, [q(r0, .418, .04), q(r1, .418, .04), q(r1, .418, .17), q(r0, .418, .17)], LAMP); }
      wall(.417, .25, .417, .28, IVORY);
      const face = claude ? [[.42, .4], [.42, .02], [.47, -.1], [.6, -.15], [.73, -.1], [.78, .02], [.78, .4]] : [[.42, .4], [.42, -.06], [.47, -.13], [.73, -.13], [.78, -.06], [.78, .4]]; fill(g, face.map(([u, v]) => q(n, u, v)), c); fill(g, face.map(([u, v]) => q(n * 1.02, .6 + (u - .6) * .82, v < .3 ? v * .82 + .04 : .3)), tone(c, 1.14));
      const pane = claude ? [[.5, .06], [.52, -.03], [.6, -.06], [.68, -.03], [.7, .06]] : [[.47, .07], [.47, -.05], [.73, -.05], [.73, .07]]; fill(g, pane.map(([u, v]) => q(n * 1.03, u, v)), [52, 34, 66]); fill(g, [[.44, .22], [.76, .22], [.76, .25], [.44, .25]].map(([u, v]) => q(n * 1.03, u, v)), IVORY);
      for (const u of claude ? [.6] : [.49, .71]) { const e = q(n * 1.03, u, .17), r = n * big * (claude ? .036 : .025); this.orb(e[0], e[1], r * 7, [255, 240, 220], .9); g.fillStyle = '#fffaf2'; g.beginPath(); g.arc(e[0], e[1], r, 0, TAU); g.fill(); }
      if (claude) for (let i = 9; i >= 0; i--) { const u = (i / 10 + t * .06) % 1, e = q(n, .6 - .1 * u, -.16 - .5 * u), r = n * big * (.05 + .16 * u); g.fillStyle = `rgba(246,222,220,${.5 * Math.min(1, u * 8) * (1 - u)})`; g.beginPath(); g.arc(e[0], e[1], r, 0, TAU); g.fill(); }
    }
  },
};
SKINS.central = central;

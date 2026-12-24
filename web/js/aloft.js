// Aloft: a bright day above the clouds. Every machine is an island in the sky, Claude flies in balloons and Codex in airships.
// `this` is the Holo, as in skins.js. The sun stands up on the left, and all light comes from there.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, lit, busy, faces, fill, solid } from './shade.js';

export const look = {
  pale: true,
  bad: [214, 32, 62], blend: 'source-over', wave: { holo: [4, 105, 122], claude: [205, 66, 24], codex: [52, 80, 196], blend: 'source-over' },
  quiet: '#2f5272', small: '#274a69', wrong: '#b3123a', needs: '#8a4b00', shadow: '#ffffff', names: '#0d2f4e', ui: 'Jost', 
  term: { background: '#fafdff', foreground: '#12304a', cursor: '#04697a', selectionBackground: '#04697a33', black: '#12304a', red: '#b3123a', green: '#1c7040', yellow: '#855000', blue: '#2f4fc4', magenta: '#8d3699', cyan: '#04697a', white: '#4d6980',
    brightBlack: '#5b7488', brightRed: '#cc2348', brightGreen: '#23804b', brightYellow: '#945c00', brightBlue: '#4263d8', brightMagenta: '#a044ad', brightCyan: '#0b7b8d', brightWhite: '#12304a' },
};

// By day: haze above, blue below, and rays from a sun that is where it is at this hour. At night the moon is out, and it still does not get dark.
const DAY = [[0, '#b9bfee', '#a9b4ea', '#8c9fe0', '#fdf6e4'], [6, '#ffe0c4', '#ffc9cf', '#8cbdea', '#fff4e4'], [10, '#e6f6fb', '#9ed8f1', '#57b9e8', '#fffdf4'], [16, '#eaf7f8', '#a0d8ee', '#52b4e2', '#fffbea'], [19, '#ffd795', '#ffb8a6', '#8fa6e2', '#fff3d0'], [22, '#dcc4ee', '#c0b6ec', '#8a9fdf', '#fdf0e6'], [24, '#b9bfee', '#a9b4ea', '#8c9fe0', '#fdf6e4']];
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
function daylight(c, hour = new Date().getHours() + new Date().getMinutes() / 60) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, i = DAY.findIndex(d => d[0] > hour), a = DAY[i - 1], b = DAY[i], u = (hour - a[0]) / (b[0] - a[0]);
  const at = (n, k = 1) => { const p = rgb(a[n]), q = rgb(b[n]); return `rgba(${p.map((v, j) => Math.round(v + (q[j] - v) * u))},${k})`; };
  let f = g.createLinearGradient(0, 0, 0, H);
  f.addColorStop(0, at(1)); f.addColorStop(.3, at(2)); f.addColorStop(.72, at(3)); f.addColorStop(1, at(3)); g.fillStyle = f; g.fillRect(0, 0, W, H);
  const night = Math.max(0, Math.min(1, Math.max((6 - hour) / 1.5, (hour - 20.5) / 1.5)));                  // 1 from ten in the evening until half past four
  if (night > 0) {
    let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) { const u = rnd() * W, v = rnd() ** 1.4 * H, r = .8 + 1.9 * rnd() ** 3; g.fillStyle = `rgba(255,255,255,${night * (.35 + .6 * rnd())})`; g.beginPath(); g.arc(u, v, r, 0, 7); g.fill(); }
    const u = W * .71, v = H * .17; f = g.createRadialGradient(u, v, 0, u, v, 330); f.addColorStop(0, `rgba(255,252,238,${.62 * night})`); f.addColorStop(1, 'rgba(255,252,238,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H);
    g.fillStyle = `rgba(255,252,240,${night})`; g.beginPath(); g.arc(u, v, 54, 0, 7); g.fill();
    for (const [a, b, r] of [[-18, -12, 13], [14, 10, 17], [-12, 24, 8], [22, -20, 7]]) { g.fillStyle = `rgba(214,212,226,${.6 * night})`; g.beginPath(); g.arc(u + a, v + b, r, 0, 7); g.fill(); }
  }
  g.globalAlpha = 1 - night;
  const day = Math.max(0, Math.min(1, (hour - 5) / 16)), x = W * (.24 + .52 * day), y = H * (.2 - .12 * Math.sin(Math.PI * day));
  for (let n = 0; n < 40; n += 2) { const w = (n + .5) * Math.PI / 20; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2200 * Math.cos(w), y + 2200 * Math.sin(w)); g.lineTo(x + 2200 * Math.cos(w + Math.PI / 20), y + 2200 * Math.sin(w + Math.PI / 20)); f = g.createRadialGradient(x, y, 60, x, y, 1500); f.addColorStop(0, at(4, .46)); f.addColorStop(1, at(4, .02)); g.fillStyle = f; g.fill(); }
  f = g.createRadialGradient(x, y, 0, x, y, 430); f.addColorStop(0, at(4)); f.addColorStop(.16, at(4)); f.addColorStop(.17, at(4, .55)); f.addColorStop(1, at(4, 0)); g.fillStyle = f; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
}

const NAVY = [18, 52, 86], CLOTH = [255, 249, 236], GREY = [150, 166, 182];

// ---- clouds: three sheets of white paper on each other ----

// They are shapes and no pictures, because a browser that is short of memory leaves out what is copied from another canvas.
const LIGHT = ['#c3def0', '#e3f1fa', '#ffffff'], DARK = ['#55657d', '#74859d', '#8d9db3'], WIDE = 440, FLOOR = 158;
const paper = Array.from({ length: 5 }, (_, n) => {
  const some = i => rnd('cloud' + n + ':' + i), heaps = [];
  for (let i = 0; i < 9; i++) { const u = (i + .5) / 9, r = (24 + 50 * Math.sin(Math.PI * u)) * (.72 + .5 * some(i)); heaps.push([52 + u * (WIDE - 104), FLOOR - r * (.35 + .5 * some(i + 20)), r]); }
  return [0, .13, .27].map((in_, j) => {                                              // each sheet is smaller, and touches the edge where the light comes from
    const s = new Path2D();
    for (const [x, y, r] of heaps) { const k = r * (1 - in_), a = x - .62 * r * in_, o = y - .78 * r * in_; s.moveTo(a + k, o); s.arc(a, o, k, 0, TAU); }
    s.roundRect(34 + 5 * j, FLOOR - 34, WIDE - 68 - 18 * j, 34 - 7 * j, 17 - 3 * j);
    return s;
  });
});
function drift(h, n, x, y, z, wide, a = 1, dark = false) {
  const e = h.pr(x, y, z), k = wide * e[2] / WIDE, g = h.g, l = e[0] - WIDE / 2 * k, o = e[1] - 119 * k;
  if (e[2] <= 0 || l + WIDE * k < 0 || l > innerWidth || o > innerHeight || o + FLOOR * k < 0) return;
  g.save(); g.translate(l, o); g.scale(k, k); g.beginPath(); g.rect(0, -60, WIDE, 60 + FLOOR); g.clip(); g.globalAlpha = a;
  paper[n].forEach((s, j) => { g.fillStyle = (dark ? DARK : LIGHT)[j]; g.fill(s); });
  g.restore();
}

// ---- what flies ----

const ENVELOPE = [[.15, -1.34], [.36, -1.06], [.68, -.62], [.92, -.14], [1, .22], [.93, .52], [.72, .8], [.4, .98], [.1, 1.05]];

// A balloon is a solid body made of strips of cloth, so its stripes turn with it.
function balloon(h, x, y, z, r, spin, c, n, fire, t) {
  const g = h.g, at = (a, [w, v]) => h.pr(x + r * w * Math.cos(a), y + r * v, z + r * w * Math.sin(a)), mouth = h.pr(x, y - 1.3 * r, z), k = mouth[2] * r;
  // The basket on its ropes.
  const b = h.pr(x, y - 2.12 * r, z), w = .25 * k, d = .3 * k;
  g.strokeStyle = rgba([92, 66, 52], .9); g.lineWidth = Math.max(.7, .035 * k); g.beginPath();
  for (const s of [-1, -.35, .35, 1]) { g.moveTo(mouth[0] + s * .15 * k, mouth[1]); g.lineTo(b[0] + s * w, b[1]); }
  g.stroke();
  fill(g, [[b[0] - w, b[1]], [b[0] + w, b[1]], [b[0] + w * .8, b[1] + d], [b[0] - w * .8, b[1] + d]], [176, 112, 62]);
  fill(g, [[b[0] + w * .1, b[1]], [b[0] + w, b[1]], [b[0] + w * .8, b[1] + d], [b[0] + w * .1, b[1] + d]], [128, 76, 44]);
  g.fillStyle = rgba([92, 54, 34], 1); g.fillRect(b[0] - w * 1.08, b[1] - .05 * k, 2.16 * w, .09 * k);
  const strips = Array.from({ length: n }, (_, i) => { const a = spin + (i + .5) * TAU / n; return { i, a, d: Math.cos(a) * h.sy + Math.sin(a) * h.cy }; }).sort((p, q) => q.d - p.d);
  const cut = (i, a, from, to) => { const p = ENVELOPE.slice(from, to), side = o => p.map(q => at(o, q)); return [...side(a - Math.PI / n), ...side(a + Math.PI / n).reverse()]; }, cloth = i => i % 2 ? CLOTH : c;
  for (const { i, a } of strips) {
    solid(g, cut(i, a, 0, 7), lit(cloth(i), Math.cos(a), .25, Math.sin(a)));
    solid(g, cut(i, a, 0, 4), mix(lit(cloth(i), Math.cos(a), -.55, Math.sin(a)), [255, 214, 140], fire * .5));     // the lower half looks down, away from the sun
  }
  // From above the whole crown is seen, also its far side.
  for (const { i, a } of strips) solid(g, cut(i, a, 6, 9), lit(cloth(i), .5 * Math.cos(a), .85, .5 * Math.sin(a)));
  fill(g, Array.from({ length: 13 }, (_, i) => at(i * TAU / 12, [.17, 1.03])), tone(c, .8));
  if (fire > .05) { const f = k * (.3 + .32 * fire) * (1 + .12 * Math.sin(t * 37)), y0 = mouth[1] + .52 * k; for (const [q, col] of [[1, [255, 142, 46]], [.55, [255, 240, 205]]]) { g.beginPath(); g.moveTo(mouth[0], y0 - f * 1.5 * q); g.quadraticCurveTo(mouth[0] + f * .52 * q, y0 - f * .3 * q, mouth[0], y0); g.quadraticCurveTo(mouth[0] - f * .52 * q, y0 - f * .3 * q, mouth[0], y0 - f * 1.5 * q); g.fillStyle = rgba(col, .95); g.fill(); } }
  return b[1] + d;
}

const HULL = [[-1, .03], [-.88, .4], [-.62, .76], [-.24, .98], [.2, 1], [.58, .82], [.84, .5], [.97, .18], [1.01, .02]];

function airship(h, x, y, z, r, head, c, on, t) {
  const g = h.g, A = [Math.cos(head), Math.sin(head)], S = [-A[1], A[0]], long = 2.75 * r, n = 12, at = (u, w, q) => h.pr(x + A[0] * u * long + S[0] * w * r, y + q * r, z + A[1] * u * long + S[1] * w * r);
  const fins = [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([w, q]) => ({ w, q, f: faces(h, S[0] * w, q, S[1] * w) })), fin = ({ w, q }) => { const p = [[-.52, .8], [-.98, 1.75], [-1.2, 1.75], [-1.04, .3]].map(([u, v]) => at(u, w * v, q * v)); solid(g, p, lit(tone(c, .86), S[0] * w, q ? .2 : .8, S[1] * w)); };
  fins.filter(f => f.f < 0).forEach(fin);
  if (on) { const e = at(-1.24, 0, 0), k = e[2] * r; g.strokeStyle = rgba(NAVY, .5); g.lineWidth = 1.4; g.beginPath(); g.ellipse(e[0], e[1], .16 * k + .1 * k * Math.abs(Math.sin(t * 23)), .62 * k, head, 0, TAU); g.stroke(); }
  const car = [[-.3, 1.05], [.34, 1.05], [.26, 1.5], [-.22, 1.5]].map(([u, v]) => at(u, 0, -v)); solid(g, car, [92, 66, 52]);
  const sides = Array.from({ length: n }, (_, i) => { const a = (i + .5) * TAU / n, w = Math.cos(a), q = Math.sin(a); return { i, a, w, q, f: faces(h, S[0] * w, q, S[1] * w) }; }).sort((p, q) => p.f - q.f);
  for (const { i, a, w, q } of sides) {
    const strip = o => HULL.map(([u, v]) => at(u, v * Math.cos(o), v * Math.sin(o))), l = strip(a - Math.PI / n), m = strip(a + Math.PI / n);
    solid(g, [...l, ...m.slice().reverse()], lit(i % 3 === 1 ? CLOTH : c, S[0] * w, q, S[1] * w));
  }
  fins.filter(f => f.f >= 0).forEach(fin);
}

// Somebody needs you: yellow smoke, which can be seen from every island.
function signal(h, x, y, z, t) {
  const at = { x, z }, k = h.pr(x, y, z)[2], g = h.g;
  for (let i = 0; i < 3; i++) { const u = (t * .4 + i / 3) % 1, ring = h.ring(at, 26 + 66 * u, y - 8, 0, TAU, 40); h.line(ring, [150, 92, 0], .35 * (1 - u), 4.4); h.line(ring, C.ask, 1 - u, 2.8); }
  for (let i = 11; i >= 0; i--) {
    const u = (i / 12 + t * .07) % 1, e = h.pr(x + 34 * u * Math.sin(u * 5 + 1) + 5 * Math.sin(i * 2.4), y + 24 + 250 * u, z), r = (7 + 27 * u) * k, a = Math.min(1, u * 9) * (1 - u) ** .8;
    g.beginPath(); g.arc(e[0], e[1], r, 0, TAU); g.fillStyle = rgba(tone(C.ask, .86), a); g.fill(); g.beginPath(); g.arc(e[0] - r * .2, e[1] - r * .22, r * .74, 0, TAU); g.fillStyle = rgba(tone(C.ask, 1.3), a); g.fill();
  }
}

// ---- the islands ----

const DEPTH = [[-3, 1.012], [-19, .99], [-84, .9], [-158, .68], [-236, .38], [-318, .05]], N = 30;
const GRASS = [131, 201, 84], TURF = [74, 158, 84], ROCK = [[196, 146, 112], [176, 122, 104], [150, 104, 110], [122, 90, 116]];

const coast = (id, u) => R * (1 + .028 * Math.sin(3 * u + 9 * hash(id)) + .02 * Math.sin(5 * u + 17 * hash(id)));

function trees(h, m, id, a, pale) {
  const g = h.g, all = Array.from({ length: 9 }, (_, i) => { const u = rnd(id + 't' + i) * TAU, r = R * (.36 + .16 * rnd(id + 'r' + i)); return [m.x + r * Math.cos(u), m.z + r * Math.sin(u), 10 + 6 * rnd(id + 's' + i), i % 3]; }).sort((p, q) => (q[1] - p[1]) * h.cy + (q[0] - p[0]) * h.sy);
  for (const [x, z, r, kind] of all) {
    fill(g, h.ring({ x: x + 9, z: z + 5 }, r * .95, 0, 0, TAU, 14), [40, 112, 74], .4 * a);
    const e = h.pr(x, 0, z), k = e[2], dark = pale(kind ? [38, 130, 92] : [66, 150, 78]), bright = pale(kind ? [70, 168, 110] : [116, 190, 92]);
    g.strokeStyle = rgba(pale([116, 78, 56]), a); g.lineWidth = 2.6 * k; g.beginPath(); g.moveTo(e[0], e[1]); g.lineTo(e[0], e[1] - 9 * k); g.stroke();
    if (kind === 1) { for (const [y, w] of [[5, 1], [15, .74], [24, .46]]) { fill(g, [[e[0] - r * w * k, e[1] - y * k], [e[0] + r * w * k, e[1] - y * k], [e[0], e[1] - (y + 17) * k]], dark, a); fill(g, [[e[0] - r * w * k, e[1] - y * k], [e[0], e[1] - y * k], [e[0], e[1] - (y + 17) * k]], bright, a); } }
    else { g.fillStyle = rgba(dark, a); g.beginPath(); g.arc(e[0], e[1] - (7 + r) * k, r * k, 0, TAU); g.fill(); g.fillStyle = rgba(bright, a); g.beginPath(); g.arc(e[0] - r * .24 * k, e[1] - (7 + r * 1.22) * k, r * .7 * k, 0, TAU); g.fill(); }
  }
}

// It turns while somebody works here, and faster when more do.
function mill(h, m, turn, up, pale, hot, t) {
  const g = h.g, f = h.pr(m.x, 0, m.z), k = f[2], X = v => f[0] + v * k, Y = v => f[1] - v * h.cp * k;
  fill(g, h.ring({ x: m.x + 20, z: m.z + 10 }, 25, 0, 0, TAU, 20), [40, 112, 74], .38);
  fill(g, [[X(-19), Y(0)], [X(19), Y(0)], [X(12), Y(76)], [X(-12), Y(76)]], pale([255, 252, 244])); g.beginPath(); g.ellipse(f[0], f[1], 19 * k, 19 * h.sp * k, 0, 0, Math.PI); g.fill();
  fill(g, [[X(3), Y(-13)], [X(19), Y(0)], [X(12), Y(76)], [X(2), Y(76)]], pale([190, 210, 226]));
  g.fillStyle = rgba(pale([24, 92, 108]), 1); g.beginPath(); g.ellipse(f[0], Y(75), 14.5 * k, 17 * k, 0, Math.PI, TAU); g.fill(); g.fillRect(X(-14.5), Y(75.5), 29 * k, 4 * k);
  g.fillStyle = rgba(pale([24, 92, 108]), 1); g.beginPath(); g.roundRect(X(-10), Y(14), 9 * k, 17 * k, [5 * k, 5 * k, 0, 0]); g.fill();
  if (hot) { const top = [X(0), Y(97)], q = Math.sin(t * 5) * 2 * k; g.strokeStyle = rgba(NAVY, 1); g.lineWidth = 1.4; g.beginPath(); g.moveTo(...top); g.lineTo(X(0), Y(126)); g.stroke(); fill(g, [[X(0), Y(126)], [X(26), Y(119) + q], [X(0), Y(110)]], C.ask); }
  const n = [-.32, -.95], hub = [m.x + 16 * n[0], 72, m.z + 16 * n[1]], right = [-n[1], n[0]], at = (r, w) => h.pr(hub[0] + r * Math.cos(w) * right[0], hub[1] + r * Math.sin(w), hub[2] + r * Math.cos(w) * right[1]);
  for (let i = 0; i < 4; i++) {
    const w = turn + i * TAU / 4, p = (r, o) => { const q = Math.hypot(r, o); return at(q, w + Math.atan2(o, r)); };
    fill(g, [p(12, 1), p(52, 1), p(52, 15), p(12, 12)], pale(i % 2 ? [255, 255, 255] : [246, 226, 206]), .97); h.line([p(12, 12), p(52, 15), p(52, 1)], pale(NAVY), .55, .8); for (const r of [25, 38]) h.line([p(r, 1), p(r, 13)], pale(NAVY), .35, .7); h.line([p(0, 0), p(54, 0)], pale(NAVY), .95, 1.7);
  }
  const c = at(0, 0); g.fillStyle = rgba(pale(NAVY), 1); g.beginPath(); g.arc(c[0], c[1], 3.4 * k, 0, TAU); g.fill();
}

// Where a cable begins and ends, and how it hangs.
function cable(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), u = [dx / d, dz / d], from = R - 16, len = d - 2 * from;
  return { len, at: (v, side = 0, low = 0) => [a.x + u[0] * (from + len * v) - u[1] * side, 47 - low - Math.min(60, len * .16) * 4 * v * (1 - v), a.z + u[1] * (from + len * v) + u[0] * side] };
}

const aloft = {
  turns: new Map(),
  ground(t) {
    const far = i => rnd('sky' + i), wide = 3100;
    for (let i = 0; i < 17; i++) { const z = 1500 - i * 138, x = (((i * .382 + .12 * far(i)) % 1 * wide + t * (5 + 7 * far(i + 40))) % wide) - wide / 2; drift(this, i % 5, x, -430 + 90 * far(i + 60), z, 250 + 270 * far(i + 80), .7 + .28 * (1 - i / 17)); }
    // A few birds on their way.
    const g = this.g, x0 = ((t * 46) % 3400) - 1700; g.strokeStyle = rgba(NAVY, .62); g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i < 7; i++) { const row = Math.ceil(i / 2), e = this.pr(x0 - row * 34, -90 + 5 * Math.sin(t + i), 470 + (i % 2 ? 1 : -1) * row * 26), w = 9 * e[2], up = 5 * e[2] * Math.sin(t * 6 + i * 1.3); g.moveTo(e[0] - w, e[1] - up); g.quadraticCurveTo(e[0] - w * .4, e[1] - up * .6 - 2, e[0], e[1]); g.quadraticCurveTo(e[0] + w * .4, e[1] - up * .6 - 2, e[0] + w, e[1] - up); }
    g.stroke();
  },
  // A cable railway.
  road(a, b, up, t) {
    const g = this.g, { at, len } = cable(a, b), c = up ? NAVY : GREY, wire = side => Array.from({ length: 25 }, (_, i) => this.pr(...at(i / 24, side)));
    if (!up) g.setLineDash([7, 8]);
    for (const s of [-9, 9]) this.line(wire(s), c, up ? .8 : .9, 1.3);
    g.setLineDash([]);
    if (up && len > 60) for (const s of [-9, 9]) {
      const v = s > 0 ? (t * .045) % 1 : 1 - (t * .045 + .5) % 1, p = this.pr(...at(v, s)), k = p[2], x = p[0], y = p[1] + 9 * k; g.strokeStyle = rgba(NAVY, 1); g.lineWidth = 1.3; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(x, y); g.stroke();
      g.fillStyle = rgba([255, 255, 255], 1); g.beginPath(); g.roundRect(x - 12 * k, y, 24 * k, 19 * k, 4 * k); g.fill(); g.fillStyle = rgba([24, 120, 134], 1); g.beginPath(); g.roundRect(x - 13 * k, y - k, 26 * k, 5 * k, 2 * k); g.fill(); g.fillRect(x - 12 * k, y + 12 * k, 24 * k, 4 * k);
      g.fillStyle = rgba([92, 150, 186], 1); for (const o of [-9, -2.6, 3.8]) g.fillRect(x + o * k, y + 5 * k, 5 * k, 5.6 * k);
    }
    (this.ends ||= []).push([at(0), c], [at(1), c]);
  },
  platform(m, machine, list, t) {
    const g = this.g, id = machine.id, pale = machine.up ? c => c : c => mix(c, [176, 190, 204], .72), rim = (y, k, wild = 0) => Array.from({ length: N + 1 }, (_, i) => { const u = (i % N) * TAU / N, r = coast(id, u) * k * (1 + wild * (rnd(id + y + ':' + i % N) - .5)); return this.pr(m.x + r * Math.cos(u), y, m.z + r * Math.sin(u)); });
    const work = list.filter(busy).length, hot = list.some(s => s.state === 'asks'), was = aloft.turns.get(id) || [t, hash(id) * TAU], turn = was[1] + Math.max(0, Math.min(.2, t - was[0])) * (machine.up && work ? .5 + .4 * Math.min(6, work) : machine.up ? .1 : 0);
    aloft.turns.set(id, [t, turn]);
    drift(this, hash(id) > .5 ? 1 : 3, m.x + 40, -380, m.z + 90, 440, .92);                                      // it rests on a cloud
    // The rock below, side by side.
    const rings = DEPTH.map(([y, k], j) => rim(y, k, j > 1 ? .22 : .015));
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < N; i++) {
      const u = (i + .5) * TAU / N, fall = (DEPTH[j][1] - DEPTH[j + 1][1]) * R, drop = DEPTH[j][0] - DEPTH[j + 1][0], l = Math.hypot(fall, drop), x = Math.cos(u) * drop / l, y = -fall / l, z = Math.sin(u) * drop / l;
      if (faces(this, x, y, z) > -.12) solid(g, [rings[j][i], rings[j][i + 1], rings[j + 1][i + 1], rings[j + 1][i]], pale(j ? tone(lit(ROCK[j - 1], x, y * .4, z), .94 + .14 * rnd(id + i + '/' + j)) : lit(TURF, x, 0, z)));
    }
    // The meadow, with fields and a stream that falls over the edge.
    const top = rim(0, 1); fill(g, top, pale(GRASS));
    g.save(); path(g, top); g.clip();
    fill(g, this.ring({ x: m.x - 26, z: m.z + 30 }, R * .8, 0), pale([158, 216, 98]), .85);
    for (let i = 0; i < 3; i++) {
      const u = rnd(id + 'f' + i) * .8 + i * TAU / 3 + .5, s = [Math.cos(u), Math.sin(u)], q = (r, o) => this.pr(m.x + s[0] * r - s[1] * o, 0, m.z + s[1] * r + s[0] * o), c = [[178, 152, 226], [92, 182, 116], [214, 232, 150]][(i + Math.floor(hash(id) * 3)) % 3];
      fill(g, [q(R * .52, -44), q(R * .52, 40), q(R * .97, 58), q(R * .97, -62)], pale(c), .95);
      for (let o = -4; o <= 4; o++) this.line([q(R * .52, o * 10), q(R * .97, o * 13.6)], pale(tone(c, .82)), .8, 1);
    }
    const side = rnd(id + 'w') > .5 ? 1 : -1, w = -Math.PI / 2 + side * .86, r1 = coast(id, w), stream = [[.2, .5], [.45, .2], [.72, -.12], [1.02, 0]].map(([r, o]) => [m.x + r1 * r * Math.cos(w + o), m.z + r1 * r * Math.sin(w + o)]);
    const water = o => stream.map(([x, z], i) => this.pr(x + o * (5 + 2.4 * i) * Math.sin(-w), 0, z + o * (5 + 2.4 * i) * Math.cos(w)));
    fill(g, [...water(-1), ...water(1).reverse()], pale([92, 196, 232])); fill(g, this.ring({ x: stream[0][0], z: stream[0][1] }, 20, 0, 0, TAU, 20), pale([92, 196, 232]));
    g.restore();
    if (machine.up) {
      const lip = v => this.pr(stream[3][0] * .985 + m.x * .015 + v * 12 * Math.sin(-w), 0, stream[3][1] * .985 + m.z * .015 + v * 12 * Math.cos(w)), a = lip(-1), b = lip(1), k = a[2], deep = 176 * k, f = g.createLinearGradient(0, a[1], 0, a[1] + deep);
      f.addColorStop(0, 'rgba(140,216,240,.98)'); f.addColorStop(.55, 'rgba(214,241,250,.85)'); f.addColorStop(1, 'rgba(255,255,255,0)'); path(g, [a, b, [b[0] + 7 * k, b[1] + deep], [a[0] - 7 * k, a[1] + deep]]); g.fillStyle = f; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.5; g.setLineDash([15 * k, 12 * k]); for (let i = 0; i < 4; i++) { g.lineDashOffset = -t * 95 * k - i * 9; const u = (i + .5) / 4, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (u - .5) * 13 * k, y + deep * .82); g.stroke(); } g.setLineDash([]);
    }
    this.line(top, pale([206, 240, 150]), .9, 1.6);
    if (hot) { const u = .5 + .5 * Math.sin(t * 3); this.line(rim(1, 1.03), [150, 92, 0], .4, 5); this.line(rim(1, 1.03), C.ask, .75 + .25 * u, 3); }
    for (const [[x, y, z], c] of (this.ends || []).filter(([p]) => Math.hypot(p[0] - m.x, p[2] - m.z) < R)) { const e = this.pr(x, 0, z), p = this.pr(x, y + 4, z), k = e[2]; this.line([[e[0] - 7 * k, e[1]], p, [e[0] + 7 * k, e[1]]], c, 1, 2.2); this.line([[p[0] - 11 * k, p[1] + 2 * k], [p[0] + 11 * k, p[1] + 2 * k]], c, 1, 2.4); }
    trees(this, m, id, 1, pale); mill(this, m, turn, machine.up, pale, hot, t);
    if (!machine.up) drift(this, 2, m.x, 150, m.z, 260, .96, true);
  },
  agent(s, p, e, t) {
    const g = this.g, on = busy(s), asks = s.state === 'asks', w0 = hash(s.key) * TAU, base = C[s.tool], ahead = p[1] < 80, c = s.state === 'failed' ? mix(base, GREY, .8) : s.quiet && !asks ? mix(base, [214, 226, 236], .42) : base;
    const y = p[1] + (on ? 9 + 4 * Math.sin(t * .9 + w0) : ahead ? 20 : -5), r = 29;
    if (!ahead) fill(g, this.ring({ x: p[0] + 16, z: p[2] + 8 }, 23, 1, 0, TAU, 20), [28, 96, 70], .34);
    if (!on && !ahead) this.line([this.pr(p[0], 0, p[2]), this.pr(p[0], y - 2.2 * r, p[2])], [92, 66, 52], .8, 1.2);                       // moored
    if (asks) signal(this, p[0], y, p[2], t);
    if (s.tool === 'claude') balloon(this, p[0], y, p[2], r, w0 + t * (on ? .5 : .08), c, [12, 16, 10][Math.floor(hash(s.key + 'n') * 3)], on ? Math.max(0, Math.min(1, 1.5 * Math.sin(t * 1.9 + w0) + .55)) : 0, t);
    else airship(this, p[0], y, p[2], 17, w0 + (on ? t * .32 : .12 * Math.sin(t * .3)), c, on, t);
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) {                                                     // helpers are small balloons around it
      const w = t * .7 + i * TAU / n, q = this.pr(p[0] + 58 * Math.cos(w), y + 9 * Math.sin(w * 1.7 + i), p[2] + 58 * Math.sin(w)), k = 9.5 * q[2];
      g.strokeStyle = rgba([92, 66, 52], .9); g.lineWidth = 1; g.beginPath(); g.moveTo(q[0] - .4 * k, q[1] + .7 * k); g.lineTo(q[0] - .2 * k, q[1] + 1.7 * k); g.moveTo(q[0] + .4 * k, q[1] + .7 * k); g.lineTo(q[0] + .2 * k, q[1] + 1.7 * k); g.stroke(); g.fillStyle = rgba([128, 76, 44], 1); g.fillRect(q[0] - .32 * k, q[1] + 1.6 * k, .64 * k, .5 * k);
      g.fillStyle = rgba(tone(c, .84), 1); g.beginPath(); g.arc(q[0], q[1], k, 0, TAU); g.fill(); g.fillStyle = rgba(CLOTH, 1); g.beginPath(); g.ellipse(q[0], q[1], .42 * k, k, 0, 0, TAU); g.fill(); g.fillStyle = rgba(tone(c, 1.12), 1); g.beginPath(); g.ellipse(q[0] - .62 * k, q[1] - .08 * k, .24 * k, .7 * k, .1, 0, TAU); g.fill();
    }
  },
  // Trouble is weather: a dark cloud hangs over whoever does not get on.
  stuck(p, e, kind, t) {
    const g = this.g, bad = kind === 'circles' || kind === 'stopped', x = p[0], y = p[1] + 58, z = p[2], q = this.pr(x, y, z), k = q[2];
    if (!bad) return drift(this, 4, x + 16, y + 6, z, 86, .95);
    g.strokeStyle = rgba([62, 92, 130], .75); g.lineWidth = 1.4; g.beginPath(); for (let i = 0; i < 9; i++) { const u = (t * 1.3 + i * .37) % 1, a = q[0] + (i - 4) * 9 * k - 7 * k * u, b = q[1] + (8 + 74 * u) * k; g.moveTo(a, b); g.lineTo(a - 2.6 * k, b + 9 * k); } g.stroke();
    drift(this, 4, x, y + 14, z, 112, .97, true);
    if (bad) { const a = [q[0] + 24 * k, q[1] + 2 * k], f = Math.sin(t * 2.1) > -.6 ? 1 : .55; fill(g, [[0, 0], [13, 0], [6, 14], [15, 14], [-5, 40], [0, 21], [-8, 21]].map(([u, v]) => [a[0] + u * k, a[1] + v * k]), C.bad, f); }
    if (kind === 'circles') this.around({ x, z }, C.bad, t);
  },
  // A flag for each step of a way, each on a small cloud.
  flag(x, z, high, t, last) {
    const g = this.g, foot = this.pr(x, 4, z), top = this.pr(x, high + 8, z), k = top[2], long = (last ? 31 : 22) * k, deep = (last ? 20 : 15) * k;
    this.line([foot, top], NAVY, 1, 1.9); fill(g, [top, [top[0] + long, top[1] + deep / 2 + 1.8 * k * Math.sin(t * 2.6)], [top[0], top[1] + deep]], last ? C.ask : [255, 255, 255]); g.strokeStyle = rgba(NAVY, .85); g.lineWidth = 1; g.stroke(); drift(this, last ? 1 : 0, x, 2, z, last ? 74 : 54);
  },
  // Messages are paper planes.
  carry(e, was, c) {
    const g = this.g, a = Math.atan2(e[1] - was[1], e[0] - was[0]), k = 15 * (e[2] || .6) + 3, q = (x, y) => [e[0] + k * (x * Math.cos(a) - y * Math.sin(a)), e[1] + k * (x * Math.sin(a) + y * Math.cos(a))];
    fill(g, [q(1.05, 0), q(-.8, -.66), q(-.5, -.06)], [255, 255, 255]); fill(g, [q(1.05, 0), q(-.5, -.06), q(-.74, .22)], tone(c, .8)); fill(g, [q(1.05, 0), q(-.5, .06), q(-.8, .6)], [226, 238, 247]); g.strokeStyle = rgba(c, .95); g.lineWidth = 1.1; path(g, [q(1.05, 0), q(-.8, -.66), q(-.5, 0), q(-.8, .6)]); g.stroke();
  },
  // The name of an island hangs on a banner before its rock.
  sign(x, y, w, up) {
    const g = this.g, h0 = 44, l = x - w, r = x + w; g.save(); g.shadowColor = 'rgba(24,64,104,.34)'; g.shadowBlur = 9; g.shadowOffsetY = 3;
    for (const s of [-1, 1]) { const o = x + s * w; fill(g, [[o - s * 8, y + 7], [o + s * 17, y + 7], [o + s * 9, y + 7 + h0 / 2], [o + s * 17, y + 7 + h0], [o - s * 8, y + 7 + h0]], up ? [24, 120, 134] : GREY); }
    fill(g, [[l, y], [r, y], [r, y + h0], [l, y + h0]], up ? [255, 255, 255] : [232, 238, 243]); g.restore();
  },
  // The login: the sun comes up, and the first balloons with it.
  iris(t, W, H) {
    const g = this.g, x = W / 2, y = H * .56, far = Math.hypot(W, H);
    for (let i = 0; i < 18; i++) { const a = i * TAU / 18 + t * .012; path(g, [[x, y], [x + far * Math.cos(a), y + far * Math.sin(a)], [x + far * Math.cos(a + TAU / 36), y + far * Math.sin(a + TAU / 36)]]); g.fillStyle = 'rgba(255,255,255,.3)'; g.fill(); }
    this.orb(x, y, Math.min(W, H) * .75, [255, 250, 232], .95);
    for (let i = 0; i < 9; i++) drift(this, i % 5, ((rnd('i' + i) * 2600 + t * (6 + i)) % 2600) - 1300, -420 + 40 * (i % 3), 260 - i * 50, 520 + 60 * (i % 4), .96);
    const all = Array.from({ length: 13 }, (_, i) => ({ i, z: 900 * rnd('z' + i) - 260 })).sort((a, b) => b.z - a.z);
    for (const { i, z } of all) { const u = (rnd('u' + i) + t * (.008 + .008 * rnd('v' + i))) % 1, side = i % 2 ? 1 : -1, px = side * (330 + 620 * rnd('x' + i)) + 24 * Math.sin(t * .3 + i), py = -620 + 1500 * u; if (i % 4 === 3) airship(this, px, py, z, 26, .25 * Math.sin(t * .1 + i) + (side > 0 ? 3 : 0), C.codex, true, t); else balloon(this, px, py, z, 48 + 14 * rnd('r' + i), t * .2 + i, [C.claude, [24, 132, 140], [226, 92, 132], C.claude][i % 4], 12, Math.max(0, Math.sin(t * 1.4 + i * 2)), t); }
    for (let i = 0; i < 4; i++) drift(this, i, ((i * 760 + t * 14) % 3000) - 1500, -560, -330, 760, .97);
  },
};
// Its sky knows what time it is, so it is painted again now and then.
SKINS.aloft = Object.assign(aloft, { sky: c => daylight(c), hourly: true });

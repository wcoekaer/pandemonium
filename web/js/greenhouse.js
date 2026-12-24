// Greenhouse: a glasshouse in the morning sun. Every machine is a round bed, Claude is a flower on a stem and Codex an agave,
// and they grow with their context. Who works stands in the sun, who needs you is in full yellow bloom.
// `this` is the Holo, as in skins.js. The sun stands up on the left, and all light comes from there.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, fill } from './shade.js';

export const look = {
  pale: true,
  bad: [196, 30, 58], blend: 'source-over', wave: { holo: [27, 98, 70], claude: [196, 66, 22], codex: [84, 72, 200], blend: 'source-over' },
  quiet: '#4a5f52', small: '#3b5548', wrong: '#a3142f', needs: '#6b3f00', shadow: '#fffef4', names: '#fdfbe9', says: '#d9ead0', ui: 'Literata',
  term: { background: '#fbfcf3', foreground: '#18382c', cursor: '#1b6246', selectionBackground: '#1b624633', black: '#18382c', red: '#a3142f', green: '#1f6f3b', yellow: '#7c4f00', blue: '#3a4fb8', magenta: '#8a3286', cyan: '#0c6a70', white: '#51685c',
    brightBlack: '#5b7166', brightRed: '#c02544', brightGreen: '#267c45', brightYellow: '#8a5a00', brightBlue: '#4a60cc', brightMagenta: '#9d4199', brightCyan: '#13777d', brightWhite: '#18382c' },
};

const IRON = [250, 252, 246], CLAY = [203, 104, 66], SOIL = [92, 60, 44], LEAF = [58, 138, 78], FERN = [30, 98, 66], WATER = [112, 196, 206], STONE = [214, 220, 204], DEEP = [18, 66, 48], DRY = [196, 188, 168], BARK = [116, 82, 54];
const FLOOR = -62;

// How full the context is, from 0 to 1.
const grown = s => Math.min(1, (s.context || 0) / (s.window_size || (s.context > 200000 || /fable|opus-5|sonnet-5/.test(s.model || '') ? 1e6 : 2e5)));

// ---- the garden outside, seen through the glass ----

function morning(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height;
  let f = g.createLinearGradient(0, 0, 0, H);
  for (const [u, k] of [[0, '#bfe3e8'], [.16, '#e4f3ea'], [.34, '#fdf6df'], [1, '#e6efd8']]) f.addColorStop(u, k);
  g.fillStyle = f; g.fillRect(0, 0, W, H);
  f = g.createRadialGradient(W * .22, 0, 0, W * .22, 0, 760); f.addColorStop(0, 'rgba(255,253,240,1)'); f.addColorStop(.25, 'rgba(255,248,222,.85)'); f.addColorStop(1, 'rgba(255,248,222,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (const [y, r, k] of [[190, 74, '#cfe5cf'], [226, 62, '#b4d6b8'], [262, 52, '#97c5a0']]) { g.fillStyle = k; g.beginPath(); for (let i = 0; i < 34; i++) { const x = i * 50 + 30 * rnd(k + i), q = r * (.6 + .7 * rnd(i + k)); g.moveTo(x + q, y); g.arc(x, y + 26 * rnd('h' + i + k), q, 0, TAU); } g.rect(0, y, W, H); g.fill(); }
  // A lawn, and ferns before it: this is all that a phone shows of the house.
  f = g.createLinearGradient(0, 300, 0, H); f.addColorStop(0, '#a9d0ab'); f.addColorStop(.5, '#d9ebcf'); f.addColorStop(1, '#eef4e0'); g.fillStyle = f; g.fillRect(0, 300, W, H);
  for (let i = 0; i < 34; i++) for (let j = 0; j < 11; j++) {
    const x = 24 + i * 48, l = 150 + 90 * rnd('f' + i), a = -Math.PI * (.1 + .8 * (j + .5) / 11), dx = Math.cos(a), dy = Math.sin(a), y = H + 20, w = l * .1, u = x + l * dx, v = y + l * dy * .8 + l * .2 * Math.abs(dx);
    g.fillStyle = (i + j) % 2 ? '#2f7d55' : '#4c9a68'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * .5 * dx - dy * w, y + l * .85 * dy + dx * w, u, v); g.quadraticCurveTo(x + l * .5 * dx + dy * w, y + l * .85 * dy - dx * w, x, y); g.fill();
  }
}

// ---- the house: floor, glass, and what grows along the wall ----

function tiles(h, x0, x1, z0, z1, size, y) {
  const g = h.g, dots = new Path2D(), lines = new Path2D(), n0 = Math.ceil(x0 / size), n1 = Math.floor(x1 / size), m0 = Math.ceil(z0 / size), m1 = Math.floor(z1 / size), q = size * .13;
  for (let j = m0; j <= m1; j++) { const a = h.pr(x0, y, j * size), b = h.pr(x1, y, j * size); lines.moveTo(a[0], a[1]); lines.lineTo(b[0], b[1]); }
  for (let i = n0; i <= n1; i++) { const a = h.pr(i * size, y, z0), b = h.pr(i * size, y, z1); lines.moveTo(a[0], a[1]); lines.lineTo(b[0], b[1]); }
  for (let i = n0; i <= n1; i++) for (let j = m0; j <= m1; j++) { const x = i * size, z = j * size, e = h.pr(x, y, z); if (e[0] < -30 || e[0] > innerWidth + 30 || e[1] > innerHeight + 30) continue; const p = [h.pr(x - q, y, z), h.pr(x, y, z + q), h.pr(x + q, y, z), h.pr(x, y, z - q)]; dots.moveTo(p[0][0], p[0][1]); for (const v of p.slice(1)) dots.lineTo(v[0], v[1]); dots.closePath(); }
  g.strokeStyle = '#b9cab4'; g.lineWidth = 1; g.stroke(lines); g.fillStyle = '#48806a'; g.fill(dots);
}

// The sun through the panes, on the floor: long strips of light, and the shadows of the bars across them.
function panes(h, q, y, z0) {
  const g = h.g, light = new Path2D(), bars = new Path2D(), wide = 72 * q, top = z0 - 40 * q, low = z0 - 1960 * q, lean = 44 / 107, at = (x, z) => h.pr(x + (top - z) * -lean + (top - z) * .03, y, z);
  for (let i = -7; i < 13; i++) for (const o of [0, 1, 2]) {
    const x = i * 330 * q + o * (wide + 11 * q), p = [at(x, top), at(x + wide, top), at(x + wide, low), at(x, low)];
    if (Math.max(p[1][0], p[2][0]) < -40 || Math.min(p[0][0], p[3][0]) > innerWidth + 40) continue;
    light.moveTo(p[0][0], p[0][1]); for (const v of p.slice(1)) light.lineTo(v[0], v[1]); light.closePath();
  }
  g.fillStyle = '#f8f9e9'; g.fill(light);
  for (let z = top - 98 * q; z > low; z -= 107 * q) { const a = h.pr(-2600 * q, y, z), b = h.pr(2600 * q, y, z), c = h.pr(2600 * q, y, z - 11 * q), d = h.pr(-2600 * q, y, z - 11 * q); if (a[1] > innerHeight + 200 && b[1] > innerHeight + 200) break; bars.moveTo(a[0], a[1]); for (const v of [b, c, d]) bars.lineTo(v[0], v[1]); bars.closePath(); }
  g.fillStyle = '#ecf1e1'; g.fill(bars);
}

// A palm or a fern: fronds that hang over, in two greens.
function frond(h, x, y, z, size, n, id, t, c = FERN) {
  const g = h.g, e = h.pr(x, y, z), k = e[2] * size, dark = new Path2D(), pale = new Path2D();
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * (.08 + .84 * (i + .5) / n) + .1 * Math.sin(t * .5 + i + 9 * hash(id)), l = k * (.75 + .4 * rnd(id + i)), dx = Math.cos(a), dy = Math.sin(a), tip = [e[0] + l * dx, e[1] + l * dy * .72 + l * .22 * Math.abs(dx)], mid = [e[0] + l * .5 * dx, e[1] + l * .82 * dy], w = l * .13;
    const p = i % 2 ? pale : dark; p.moveTo(e[0], e[1]); p.quadraticCurveTo(mid[0] - dy * w, mid[1] + dx * w, tip[0], tip[1]); p.quadraticCurveTo(mid[0] + dy * w, mid[1] - dx * w, e[0], e[1]);
  }
  g.fillStyle = rgba(c, 1); g.fill(dark); g.fillStyle = rgba(tone(c, 1.22), 1); g.fill(pale);
}

function wall(h, q, z, t) {
  const g = h.g, bay = 300 * q, high = 640 * q, thin = new Path2D(), thick = new Path2D(), line = (p, a, b) => { p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]); }, at = (x, y) => h.pr(x, y, z);
  for (let i = -10; i <= 10; i++) {
    const x = i * bay, c = at(x + bay / 2, 0); if (c[0] < -bay || c[0] > innerWidth + bay) continue;
    line(thick, at(x, FLOOR), at(x, high));
    for (let j = 1; j < 5; j++) line(thin, at(x + j * bay / 5, 0), at(x + j * bay / 5, 210 * q));
    for (const y of [70, 140, 210]) line(thin, at(x, y * q), at(x + bay, y * q));
    // A round fan above every bay.
    for (const r of [.5, .27]) for (let j = 0; j <= 10; j++) { const a = at(x + bay * (.5 - r * Math.cos(j * Math.PI / 10)), (210 + 300 * r * Math.sin(j * Math.PI / 10)) * q); (r === .5 ? thick : thin)[j ? 'lineTo' : 'moveTo'](a[0], a[1]); }
    for (let j = 1; j < 6; j++) { const a = j * Math.PI / 6; line(thin, at(x + bay / 2, 210 * q), at(x + bay * (.5 - .5 * Math.cos(a)), (210 + 150 * Math.sin(a)) * q)); }
  }
  g.strokeStyle = '#a9c9b4'; g.lineWidth = 1.1; g.stroke(thin); g.strokeStyle = '#8fb79f'; g.lineWidth = 6.4; g.stroke(thick); g.strokeStyle = rgba(IRON, 1); g.lineWidth = 4; g.stroke(thick);
  fill(g, [at(-11 * bay, FLOOR), at(11 * bay, FLOOR), at(11 * bay, 6), at(-11 * bay, 6)], [64, 124, 96]); fill(g, [at(-11 * bay, 6), at(11 * bay, 6), at(11 * bay, 15), at(-11 * bay, 15)], IRON);
}

// ---- the beds ----

const N = 40;

// Pots in front of the wall, and what the gardener left there.
function pots(h, q, z, t) {
  const g = h.g;
  for (let i = -9; i <= 9; i++) {
    const x = (i * 210 + 60 * (rnd('px' + i) - .5)) * q, zz = z - (46 + 40 * rnd('pz' + i)) * q, e = h.pr(x, FLOOR, zz), k = e[2] * q; if (e[0] < -120 || e[0] > innerWidth + 120) continue;
    const w = (24 + 10 * rnd('pw' + i)) * k, u = (46 + 12 * rnd('ph' + i)) * k * h.cp;
    g.fillStyle = 'rgba(40,84,62,.24)'; g.beginPath(); g.ellipse(e[0] + w * .7, e[1] + 2, w * 1.7, w * .5, 0, 0, TAU); g.fill();
    fill(g, [[e[0] - w * .72, e[1]], [e[0] + w * .72, e[1]], [e[0] + w, e[1] - u], [e[0] - w, e[1] - u]], CLAY); fill(g, [[e[0] + w * .1, e[1]], [e[0] + w * .72, e[1]], [e[0] + w, e[1] - u], [e[0] + w * .2, e[1] - u]], tone(CLAY, .82)); fill(g, [[e[0] - w * 1.14, e[1] - u], [e[0] + w * 1.14, e[1] - u], [e[0] + w * 1.14, e[1] - u * 1.24], [e[0] - w * 1.14, e[1] - u * 1.24]], tone(CLAY, 1.12));
    frond(h, x, FLOOR + 56 * q, zz, (118 + 70 * rnd('ps' + i)) * q, 11, 'p' + i, t, [FERN, [44, 122, 78], [22, 104, 88]][((i % 3) + 3) % 3]);
  }
}

// Low green between the plants: tufts, all of one color in one go.
function cover(h, m, id, color, n, seed, size) {
  const g = h.g, k = h.pr(m.x, 0, m.z)[2] * size; if (h.far > 1700) n = Math.round(n * .6);
  g.beginPath();
  for (let i = 0; i < n; i++) { const u = rnd(id + seed + i) * TAU, r = R * (.24 + .62 * Math.sqrt(rnd(id + seed + 'r' + i))), e = h.pr(m.x + r * Math.cos(u), 0, m.z + r * Math.sin(u)); for (const [a, b] of [[-.8, -.75], [0, -1.1], [.8, -.75]]) { g.moveTo(e[0], e[1]); g.lineTo(e[0] + a * k, e[1] + b * k); } }
  g.strokeStyle = rgba(color, 1); g.lineWidth = .52 * k; g.stroke();
}

// Its water jumps while somebody works here, and higher when more do.
function fountain(h, m, work, up, pale, t) {
  const g = h.g, stone = pale(STONE), disc = (r, y, c) => fill(g, h.ring(m, r, y, 0, TAU, 18), c), k = h.pr(m.x, 0, m.z)[2], side = (r, a, b, c) => { const o = h.ring(m, r, a, Math.PI, TAU, 10), i = h.ring(m, r, b, Math.PI, TAU, 10); fill(g, [...o, ...i.reverse()], c); };
  fill(g, h.ring({ x: m.x + 12, z: m.z - 8 }, 44, 0, 0, TAU, 24), [30, 62, 44], .3);
  side(40, 0, 15, tone(stone, .8)); disc(40, 15, stone); disc(34, 15, up ? WATER : tone(DRY, .8)); if (up) disc(24, 15, [150, 216, 222]);
  side(6, 12, 40, tone(stone, .86)); side(17, 38, 45, tone(stone, .8)); disc(17, 45, stone); disc(14, 45, up ? WATER : tone(DRY, .8));
  if (!up) return;
  const top = h.pr(m.x, 46, m.z), high = (work ? 20 + 6 * Math.min(5, work) : 6) * k;
  for (const [c, w] of [['#6fb6c4', 3], ['#ffffff', 1.7]]) { if (w < 2) { g.setLineDash([5 * k, 5 * k]); g.lineDashOffset = -t * 60 * k; } g.strokeStyle = c; g.lineWidth = w * Math.max(.8, k * 1.4); g.beginPath(); for (let i = 0; i < 7; i++) { const a = i * TAU / 7 + .3, x = Math.cos(a) * 27 * k, y = 26 * k + Math.sin(a) * 17 * k; g.moveTo(top[0], top[1]); g.quadraticCurveTo(top[0] + x * .55, top[1] - high * 2, top[0] + x, top[1] + y); } g.stroke(); }
  g.setLineDash([]);
}

// ---- the plants ----

const leaf = (p, q, x, y, a, l, w) => {                    // the dark half goes into p, the pale one into q
  const c = Math.cos(a), s = Math.sin(a), tx = x + l * c, ty = y + l * s, mx = x + l * .45 * c, my = y + l * .45 * s;
  p.moveTo(x, y); p.quadraticCurveTo(mx - s * w, my + c * w, tx, ty); p.lineTo(x, y); q.moveTo(x, y); q.quadraticCurveTo(mx + s * w, my - c * w, tx, ty); q.lineTo(x, y);
};
const petals = (x, y, r, n, w, turn, squash = .9, from = .2) => {
  const p = new Path2D();
  for (let i = 0; i < n; i++) { const a = turn + i * TAU / n, c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + r * (u * c - v * s), y + r * (u * s + v * c) * squash], o = at(from, 0), l = at(.62, -w), m = at(.62, w), e = at(1, 0); p.moveTo(...o); p.quadraticCurveTo(...l, ...e); p.quadraticCurveTo(...m, ...o); }
  return p;
};

// Claude: a dahlia with pointed petals all around, on a stem with leaves.
function dahlia(h, b, e, k, o, c, green, full, id, t, wilt, dead) {
  const g = h.g, sway = (wilt ? 0 : Math.sin(t * 1.1 + 9 * hash(id))) * 3 * k, dark = new Path2D(), pale = new Path2D(), head = [e[0] + sway + (wilt ? 17 * k : 0), e[1] + (wilt ? 26 * k : 0)], bend = wilt ? [e[0] - 4 * k, e[1] - 20 * k] : [b[0] - 7 * k, (b[1] + e[1]) / 2];
  g.strokeStyle = rgba(tone(green, .72), 1); g.lineWidth = 4.2 * k; g.beginPath(); g.moveTo(b[0], b[1]); g.quadraticCurveTo(bend[0], bend[1], head[0], head[1]); g.stroke(); g.strokeStyle = rgba(green, 1); g.lineWidth = 2 * k; g.stroke();
  const n = 4 + Math.round(8 * full), tall = b[1] - e[1];
  for (let i = 0; i < n; i++) { const u = .04 + .66 * i / n, side = i % 2 ? 1 : -1, l = (34 - 15 * i / n) * k * (.9 + .3 * full), a = side > 0 ? -.5 + (wilt ? 1.3 : 0) + .1 * Math.sin(t * .9 + i) : Math.PI + .5 - (wilt ? 1.3 : 0) - .1 * Math.sin(t * .9 + i); leaf(dark, pale, b[0] - 5 * k * Math.sin(Math.PI * u), b[1] - tall * u, a, l, 13 * k); }
  g.fillStyle = rgba(tone(green, .78), 1); g.fill(dark); g.fillStyle = rgba(tone(green, 1.2), 1); g.fill(pale);
  const [x, y] = head;
  if (dead) { g.fillStyle = rgba([120, 92, 70], 1); g.fill(petals(x, y, 17 * k, 7, .16, .4, .8)); g.fillStyle = rgba([84, 62, 50], 1); g.beginPath(); g.arc(x, y, 7 * k, 0, TAU); g.fill(); return; }
  if (o < .6) {                                                     // a bud, with the color at its tip
    const r = (16 + 10 * o) * k; for (const [dx, s, q] of [[-.42, .9, .8], [.42, .9, .84], [0, 1.18, 1.1]]) { g.fillStyle = rgba(tone(c, q), 1); g.beginPath(); g.moveTo(x + dx * r * .4, y + r * .8); g.quadraticCurveTo(x + (dx - .85) * r, y - r * .1, x + dx * r * 1.3, y - r * s); g.quadraticCurveTo(x + (dx + .85) * r, y - r * .1, x + dx * r * .4, y + r * .8); g.fill(); }
    const p = new Path2D(), q = new Path2D(); for (const a of [-2.3, -1.57, -.84]) leaf(p, q, x, y + r, a, r * 1.25, r * .42); g.fillStyle = rgba(tone(green, .8), 1); g.fill(p); g.fillStyle = rgba(tone(green, 1.12), 1); g.fill(q); return;
  }
  const r = (20 + 13 * o) * k, turn = .15 * Math.sin(t * .5 + 9 * hash(id));
  g.fillStyle = rgba(tone(c, .72), 1); g.fill(petals(x, y, r * 1.06, 14, .2, turn + .22)); g.fillStyle = rgba(c, 1); g.fill(petals(x - .02 * r, y - .03 * r, r * .92, 14, .19, turn)); g.fillStyle = rgba(tone(c, 1.32), 1); g.fill(petals(x - .04 * r, y - .06 * r, r * .62, 10, .2, turn + .3));
  g.fillStyle = rgba(mix(c, [70, 20, 24], .72), 1); g.beginPath(); g.ellipse(x - .05 * r, y - .07 * r, r * .2, r * .18, 0, 0, TAU); g.fill();
}

// Codex: an agave, a star of blue swords on the ground.
function agave(h, x, y0, z, r, o, c, id, t, wilt, dead) {
  const g = h.g, w0 = hash(id) * TAU, line = (p, a, b) => { p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]); };
  [[11, 1, .3], [9, .76, .62], [6, .44, .95]].forEach(([n, len, up], j) => {
    const l = r * (wilt || dead ? len * 1.1 : len * (1 - .34 * (1 - o))), high = r * (wilt || dead ? -.12 + .16 * j : up * (1 + .5 * (1 - o)) + .05 * Math.sin(t * 1.3 + j + w0) * o), w = r * (dead ? .07 : .15), k = .92 + .16 * j;
    for (const back of [true, false]) {                         // first the swords that point away
      const dark = new Path2D(), pale = new Path2D(), edge = new Path2D();
      for (let i = 0; i < n; i++) {
        const a = w0 + j * .3 + i * TAU / n, s = Math.sin(a), q = Math.cos(a); if (s * h.cy + q * h.sy > 0 !== back) continue;
        const at = (u, v, y) => h.pr(x + q * u - s * v, y0 + y, z + s * u + q * v), b = at(r * .05, 0, r * .1), m1 = at(l * .52, -w, high * .62), m2 = at(l * .52, w, high * .62), tip = at(l, 0, high), left = m1[0] < m2[0];
        for (const [p, m] of [[pale, left ? m1 : m2], [dark, left ? m2 : m1]]) { line(p, b, m); p.lineTo(tip[0], tip[1]); p.closePath(); }
        line(edge, b, tip); line(edge, tip, m2); line(edge, tip, m1);
      }
      g.fillStyle = rgba(tone(c, k * (back ? .74 : .82)), 1); g.fill(dark); g.fillStyle = rgba(tone(c, k * (back ? 1.06 : 1.2)), 1); g.fill(pale); g.strokeStyle = rgba(tone(c, 1.72), .75); g.lineWidth = .8; g.stroke(edge);
    }
  });
}

// Its flower comes once, on a tall stem, and everybody sees it.
function spike(h, x, y, z, high, t) {
  const g = h.g, a = h.pr(x, y, z), b = h.pr(x, y + high, z), k = b[2], bells = new Path2D(), rim = new Path2D();
  g.strokeStyle = rgba(tone(LEAF, .8), 1); g.lineWidth = 4 * k; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  for (let i = 0; i < 9; i++) {                                       // branches to both sides, each with a flat bunch at its end
    const u = .3 + .7 * i / 8, side = i === 8 ? 0 : i % 2 ? 1 : -1, px = a[0] + (b[0] - a[0]) * u, py = a[1] + (b[1] - a[1]) * u, cx = px + side * (37 - 27 * (u - .3)) * k + Math.sin(t * 1.6 + i) * k, cy = py - 9 * k, w = (13 - 4 * u) * k;
    g.strokeStyle = rgba(LEAF, 1); g.lineWidth = 2.2 * k; g.beginPath(); g.moveTo(px, py + 3 * k); g.quadraticCurveTo(cx, py + 2 * k, cx, cy); g.stroke();
    for (const [p, r] of [[rim, 1.5], [bells, 0]]) for (const [o, v, q] of [[-.75, .12, .5], [.75, .12, .5], [0, -.2, .62]]) { p.moveTo(cx + o * w + q * w + r, cy + v * w); p.arc(cx + o * w, cy + v * w, q * w + r, 0, TAU); }
  }
  g.fillStyle = 'rgba(122,70,0,.9)'; g.fill(rim); g.fillStyle = rgba(C.ask, 1); g.fill(bells);
}

// Who works stands in the sun.
function sunbeam(h, x, z, t, w0) {
  const g = h.g, b = h.pr(x, 2, z), k = b[2], a = [b[0] - 170 * k, b[1] - 330 * k], f = g.createLinearGradient(a[0], a[1], b[0], b[1]);
  f.addColorStop(0, 'rgba(255,254,240,0)'); f.addColorStop(.5, 'rgba(255,254,240,.16)'); f.addColorStop(1, 'rgba(255,254,240,.5)');
  g.fillStyle = f; path(g, [[a[0] - 16 * k, a[1] + 10 * k], [a[0] + 22 * k, a[1] - 12 * k], [b[0] + 42 * k, b[1]], [b[0] - 42 * k, b[1]]]); g.fill();
  g.fillStyle = 'rgba(255,254,240,.5)'; g.beginPath(); g.ellipse(b[0], b[1], 42 * k, 42 * k * h.sp, 0, 0, Math.PI); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 6; i++) { const u = (rnd('m' + i) + t * .05 * (1 + rnd('n' + i)) + w0) % 1, px = a[0] + (b[0] - a[0]) * u + 24 * k * Math.sin(t * .6 + i * 2 + w0), py = a[1] + (b[1] - a[1]) * u; g.moveTo(px + 2, py); g.arc(px, py, 1.6, 0, TAU); } g.fill();
}

// Somebody needs you: rings of pollen, and a cloud of it that rises to the roof.
function pollen(h, x, y, z, t) {
  const g = h.g, at = { x, z };
  for (let i = 0; i < 3; i++) { const u = (t * .4 + i / 3) % 1, ring = h.ring(at, 30 + 68 * u, y, 0, TAU, 40); h.line(ring, [128, 74, 0], .5 * (1 - u), 4.6); h.line(ring, C.ask, 1 - u, 3); }
  const out = new Path2D(), in_ = new Path2D();
  for (let i = 0; i < 40; i++) { const u = (i / 40 + t * .07 * (1 + rnd('pv' + i))) % 1, e = h.pr(x + (16 + 50 * u) * Math.sin(i * 2.4 + t * .4), y + 20 + 250 * u, z + 20 * Math.cos(i * 1.7)), r = (1.4 + 3 * rnd('po' + i)) * e[2] * (1 - u * .5) + .5; out.moveTo(e[0] + r + .7, e[1]); out.arc(e[0], e[1], r + .7, 0, TAU); in_.moveTo(e[0] + r, e[1]); in_.arc(e[0], e[1], r, 0, TAU); }
  g.fillStyle = 'rgba(176,108,0,.8)'; g.fill(out); g.fillStyle = rgba(C.ask, 1); g.fill(in_);
}

function butterfly(h, x, y, z, c, w, size) {
  const g = h.g, e = h.pr(x, y, z), k = size * e[2], f = .35 + .65 * Math.abs(Math.sin(w)), p = new Path2D(), q = new Path2D();
  for (const s of [-1, 1]) { p.moveTo(e[0], e[1]); p.quadraticCurveTo(e[0] + s * k * 1.1 * f, e[1] - k * 1.5, e[0] + s * k * 1.35 * f, e[1] - k * .5); p.quadraticCurveTo(e[0] + s * k * 1.1 * f, e[1], e[0], e[1]); q.moveTo(e[0], e[1]); q.quadraticCurveTo(e[0] + s * k * 1.2 * f, e[1] + k * .1, e[0] + s * k * .8 * f, e[1] + k * .9); q.quadraticCurveTo(e[0] + s * k * .2 * f, e[1] + k * .8, e[0], e[1]); }
  g.fillStyle = rgba(c, 1); g.fill(p); g.fillStyle = rgba(tone(c, 1.35), 1); g.fill(q); g.strokeStyle = rgba(tone(c, .5), .9); g.lineWidth = .9; g.stroke(p); g.stroke(q); g.strokeStyle = 'rgba(48,34,30,1)'; g.lineWidth = Math.max(1.2, k * .13); g.beginPath(); g.moveTo(e[0], e[1] - k * .55); g.lineTo(e[0], e[1] + k * .55); g.stroke();
}

// What patrol found stands on a label in the ground, as gardeners do it.
const SAYS = { circles: '↻', stopped: '!', silent: '…', left: '½', crowd: '&', full: '↑' };
function label(h, x, z, kind, high) {
  const g = h.g, bad = kind === 'circles' || kind === 'stopped', foot = h.pr(x - 36, 0, z - 6), k = foot[2], y = foot[1] - high * k * h.cp, w = Math.max(9.5, 15 * k), d = Math.max(9.5, 14 * k);
  g.strokeStyle = rgba(BARK, 1); g.lineWidth = Math.max(1.6, 3 * k); g.beginPath(); g.moveTo(foot[0], foot[1]); g.lineTo(foot[0], y); g.stroke();
  g.beginPath(); g.roundRect(foot[0] - w, y - d, 2 * w, 2 * d, 3); g.fillStyle = bad ? rgba(C.bad, 1) : '#fffef4'; g.fill(); g.strokeStyle = bad ? '#fffef4' : rgba(DEEP, 1); g.lineWidth = 1.5; g.stroke();
  g.fillStyle = bad ? '#fff' : rgba(DEEP, 1); g.font = `700 ${Math.round(d * 1.45)}px Literata, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SAYS[kind] || '?', foot[0], y + (kind === 'silent' ? -d * .22 : d * .08)); g.textBaseline = 'alphabetic';
}

const kinds = new WeakMap(), open = new Map();
// How far a flower is open; it opens and closes slowly, and at once when nothing moves.
function opened(s, t) {
  const want = s.state === 'asks' ? 1.6 : busy(s) ? 1 : s.quiet ? .1 : .4, was = open.get(s.key), now = was === undefined || t === 4 ? want : was + (want - was) * .06;
  open.set(s.key, now); if (open.size > 400) open.delete(open.keys().next().value);
  return now;
}

const greenhouse = {
  place(s, m, i, n, t) {
    // Around the fountain, the flowers of Claude at the height that they have grown to.
    const inner = n > 9 && i % 3 === 2, want = (i + .5) / n * TAU + m.x * .002 + .4, was = this.turn.get(s.key), a = was === undefined ? want : was + (want - was) * .06, r = R * (inner ? .44 : .74), full = grown(s);
    this.turn.set(s.key, a);
    return [m.x + r * Math.cos(a), s.tool === 'claude' ? 68 + 70 * full : 30 + 16 * full, m.z + r * Math.sin(a)];
  },
  ground(t) {
    const g = this.g, q = this.far / 1500, z = 900 * q, a = this.pr(-3300 * q, FLOOR, z), b = this.pr(3300 * q, FLOOR, z);
    path(g, [a, b, [innerWidth + 60, innerHeight + 60], [-60, innerHeight + 60]]); g.fillStyle = '#e9efdf'; g.fill();                       // flat and opaque: a large area that lets something through takes long to paint
    g.lineCap = 'butt'; panes(this, q, FLOOR, z); tiles(this, -1900 * q, 1900 * q, -920 * q, z, 150 * q, FLOOR);
    wall(this, q, z, t); pots(this, q, z, t);
  },
  // Water in stone, from the fountain of one bed to the next. No water comes from where nobody answers.
  road(a, b, up, t) {
    const g = this.g, d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], at = (s, o, y = FLOOR) => this.pr(a.x + u[0] * s - u[1] * o, y, a.z + u[1] * s + u[0] * o), from = R * .9, to = d - R * .9, band = (o, c, al = 1) => fill(g, [at(from, -o), at(to, -o), at(to, o), at(from, o)], c, al);
    if (to <= from) return;
    band(33, [70, 104, 82], .22); band(29, up ? STONE : [206, 204, 190]); band(27, up ? tone(STONE, 1.5) : [218, 214, 200]); band(18, up ? [66, 146, 160] : [150, 128, 104]); if (up) fill(g, [at(from, -13), at(to, -13), at(to, 18), at(from, 18)], WATER);
    for (let s = from; s < to; s += 46) for (const o of [-1, 1]) this.line([at(s, o * 19), at(s, o * 29)], [150, 170, 150], .7, 1);
    if (up) {
      g.setLineDash([]); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.6; g.beginPath();
      for (let i = 0; i < Math.floor((to - from) / 34); i++) { const s = from + ((i * 34 + t * 42) % (to - from)), o = -9 + 22 * rnd('w' + i), p = at(s, o), q = at(Math.min(to, s + 15), o + 2 * Math.sin(t + i)); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); } g.stroke();
      for (let i = 0; i < 3; i++) { const e = at(from + (to - from) * (.24 + .26 * i), 6 * (i - 1)), k = e[2] * 9; g.fillStyle = rgba([52, 130, 82], 1); g.beginPath(); g.moveTo(e[0], e[1]); g.ellipse(e[0], e[1], k, k * .6, 0, .5 + i, .5 + i + TAU * .88); g.fill(); g.fillStyle = 'rgba(255,214,226,1)'; if (i === 1) { g.beginPath(); g.arc(e[0] + k * .4, e[1] - k * .3, k * .36, 0, TAU); g.fill(); } }
    } else for (let s = from + 20; s < to; s += 30) this.line([at(s, -14 + 8 * rnd('c' + s)), at(s + 8, 0), at(s + 2, 14)], [112, 92, 74], .8, 1.1);
  },
  platform(m, machine, list, t) {
    const g = this.g, id = machine.id, up = machine.up, pale = up ? c => c : c => mix(c, [204, 200, 184], .66), ring = (y, k) => this.ring(m, R * k, y, 0, TAU, N), hot = list.some(s => s.state === 'asks');
    fill(g, this.ring({ x: m.x + 34, z: m.z - 22 }, R * 1.02, FLOOR, 0, TAU, 40), [44, 84, 62], .26);
    // The pot: the half that faces the viewer, lighter on the left, with a thick rim.
    const turned = Math.atan2(this.sy, this.cy), front = (y, k) => this.ring(m, R * k, y, Math.PI - turned, TAU - turned, 26), l = this.pr(m.x - R * this.cy, 0, m.z)[0], w0 = this.pr(m.x + R * this.cy, 0, m.z)[0], shine = (from, to) => { const f = g.createLinearGradient(l, 0, w0, 0); f.addColorStop(0, rgba(pale(tone(CLAY, from)), 1)); f.addColorStop(.3, rgba(pale(tone(CLAY, from * 1.02)), 1)); f.addColorStop(1, rgba(pale(tone(CLAY, to)), 1)); return f; };
    for (const [y0, k0, y1, k1, from, to] of [[-17, .985, FLOOR, .945, 1.02, .8], [-15, 1.03, -22, .985, .74, .6], [0, 1.035, -16, 1.03, 1.12, .92]]) { path(g, [...front(y0, k0), ...front(y1, k1).reverse()]); g.fillStyle = shine(from, to); g.fill(); }
    const relief = new Path2D(), flutes = new Path2D(); for (let i = 1; i < 18; i++) { const u = Math.PI - turned + i * Math.PI / 18, a = this.pr(m.x + R * .984 * Math.cos(u), -24, m.z + R * .984 * Math.sin(u)), b = this.pr(m.x + R * .95 * Math.cos(u), -60, m.z + R * .95 * Math.sin(u)); if (i % 2) { flutes.moveTo(a[0], a[1]); flutes.lineTo(b[0], b[1]); } else { const w = 7.5 * a[2] * Math.max(.25, Math.sin(i * Math.PI / 18)), y = (a[1] + b[1]) / 2; relief.moveTo((a[0] + b[0]) / 2 + w, y); relief.ellipse((a[0] + b[0]) / 2, y, w, 8.5 * a[2], 0, 0, TAU); } }
    g.strokeStyle = rgba(pale(tone(CLAY, .76)), .6); g.lineWidth = 1.2; g.stroke(flutes); g.strokeStyle = rgba(pale(tone(CLAY, 1.36)), .9); g.stroke(relief);
    fill(g, ring(0, 1.035), pale(tone(CLAY, 1.3))); fill(g, ring(0, .945), pale(tone(CLAY, .62))); fill(g, ring(0, .925), up ? SOIL : [168, 150, 128]);
    g.save(); path(g, ring(0, .925)); g.clip();
    if (up) { fill(g, ring(0, .89), [104, 160, 92]); fill(g, this.ring({ x: m.x - 14, z: m.z + 16 }, R * .8, 0), [122, 176, 102]); cover(this, m, id, [84, 142, 82], 46, 'a', 9); cover(this, m, id, [158, 204, 122], 40, 'b', 8); }
    else { cover(this, m, id, [146, 122, 88], 24, 'a', 9); for (let i = 0; i < 26; i++) { const u = rnd(id + 'k' + i) * TAU, r = R * .85 * Math.sqrt(rnd(id + 'q' + i)), x = m.x + r * Math.cos(u), z = m.z + r * Math.sin(u); this.line([this.pr(x, 0, z), this.pr(x + 16, 0, z + 9), this.pr(x + 20, 0, z + 24)], [122, 102, 84], .8, 1.1); } }
    g.restore();
    if (up) {                                                           // small flowers along the edge; yellow ones when somebody here needs you
      const bloom = new Path2D(), eye = new Path2D(); for (let i = 0; i < 40; i++) { const u = i * TAU / 40, e = this.pr(m.x + R * .885 * Math.cos(u), 5, m.z + R * .885 * Math.sin(u)), r = (hot ? 7.4 + Math.sin(t * 3 + i * .9) : i % 3 ? 3.4 : 4.6) * e[2]; bloom.moveTo(e[0] + r, e[1]); bloom.arc(e[0], e[1], r, 0, TAU); eye.moveTo(e[0] + r * .4, e[1]); eye.arc(e[0], e[1], r * .4, 0, TAU); }
      if (hot) { g.strokeStyle = 'rgba(112,64,0,.95)'; g.lineWidth = 2.2; g.stroke(bloom); } g.fillStyle = hot ? rgba(C.ask, 1) : '#fff'; g.fill(bloom); g.fillStyle = hot ? 'rgba(134,72,0,1)' : 'rgba(236,150,180,1)'; g.fill(eye);
    }
    fountain(this, m, list.filter(busy).length, up, pale, t);
  },
  stuck(p, e, kind) { kinds.set(p, kind); },                // the plant shows it itself, and that is drawn next
  agent(s, p, e, t) {
    const g = this.g, kind = kinds.get(p), on = busy(s), asks = s.state === 'asks', dead = s.state === 'failed', wilt = kind === 'stopped', claude = s.tool === 'claude', w0 = hash(s.key), full = grown(s), walks = p[1] > 50 && p[1] < 64, y0 = walks ? FLOOR + 34 : 0, o = opened(s, t);
    const c = asks && claude ? C.ask : dead ? [138, 108, 84] : wilt ? mix(C[s.tool], [150, 126, 92], .5) : s.quiet ? mix(C[s.tool], [206, 212, 190], .34) : C[s.tool], green = dead ? [142, 120, 78] : wilt ? [150, 146, 78] : LEAF, b = this.pr(p[0], y0, p[2]), k = e[2];
    g.lineCap = 'round';
    if (on && !walks && !wilt) sunbeam(this, p[0], p[2], t, w0);
    if (walks) {                                                        // a pathfinder is still in its pot, and goes ahead over the floor
      const f = this.pr(p[0], FLOOR, p[2]), w = 19 * k, u = b[1] - f[1]; g.fillStyle = 'rgba(40,84,62,.3)'; g.beginPath(); g.ellipse(f[0] + w * .6, f[1] + 2, w * 1.5, w * .55, 0, 0, TAU); g.fill();
      fill(g, [[f[0] - w * .7, f[1]], [f[0] + w * .7, f[1]], [f[0] + w, b[1]], [f[0] - w, b[1]]], CLAY); fill(g, [[f[0] + w * .15, f[1]], [f[0] + w * .7, f[1]], [f[0] + w, b[1]], [f[0] + w * .25, b[1]]], tone(CLAY, .8)); fill(g, [[f[0] - w * 1.15, b[1]], [f[0] + w * 1.15, b[1]], [f[0] + w * 1.15, b[1] + u * .28], [f[0] - w * 1.15, b[1] + u * .28]], tone(CLAY, 1.15));
    } else { g.fillStyle = 'rgba(20,44,30,.34)'; g.beginPath(); g.ellipse(b[0] + 9 * k, b[1] + 3 * k, 30 * k, 16 * k, 0, 0, TAU); g.fill(); g.fillStyle = rgba(tone(SOIL, .84), 1); g.beginPath(); g.ellipse(b[0], b[1], 15 * k, 8 * k, 0, 0, TAU); g.fill(); }
    if (asks) pollen(this, p[0], p[1] + (claude ? 0 : 96), p[2], t);
    if (claude) dahlia(this, b, e, k, o, c, green, full, s.key, t, wilt, dead);
    else { agave(this, p[0], y0, p[2], (37 + 21 * full) * (walks ? .7 : 1), Math.min(1, o), c, s.key, t, wilt, dead); if (asks) spike(this, p[0], y0 + 14, p[2], 158, t); }
    if (kind === 'circles') this.around({ x: p[0], z: p[2] }, C.bad, t);
    if (kind) label(this, p[0], p[2], kind, claude ? 34 : 40);
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) { const w = t * .7 + i * TAU / n; butterfly(this, p[0] + 56 * Math.cos(w), Math.max(p[1], 60) + 12 * Math.sin(w * 1.7 + i), p[2] + 56 * Math.sin(w), tone(C[s.tool], 1.25), t * 9 + i * 1.7, 11); }
  },
  // The steps of a way are bamboo with a paper label.
  flag(x, z, high, t, last) {
    const g = this.g, foot = this.pr(x, FLOOR, z), top = this.pr(x, FLOOR + high + 24, z), k = top[2], w = (last ? 34 : 24) * k, d = (last ? 22 : 16) * k;
    this.line([foot, top], [120, 128, 62], 1, Math.max(2, 4 * k)); path(g, [[top[0] - 2 * k, top[1]], [top[0] + w, top[1]], [top[0] + w + 8 * k, top[1] + d / 2], [top[0] + w, top[1] + d], [top[0] - 2 * k, top[1] + d]]); g.fillStyle = last ? rgba(C.ask, 1) : '#fffef4'; g.fill(); g.strokeStyle = rgba(last ? [112, 64, 0] : DEEP, .9); g.lineWidth = 1.2; g.stroke();
  },
  // Messages are packets of seed on a string.
  pipe(pts, fresh) { this.line(pts, [255, 254, 240], .55 * fresh, 3.4); this.line(pts, BARK, .9 * fresh, 1.5); },
  carry(e, was, c) {
    const g = this.g, k = 13 * (e[2] || .6) + 3, a = .22 * Math.sin(e[0] * .05); g.save(); g.translate(e[0], e[1]); g.rotate(a);
    g.fillStyle = 'rgba(30,60,44,.25)'; g.fillRect(-k * .62 + 2, 3, k * 1.3, k * 1.7); g.fillStyle = '#fffdf0'; g.fillRect(-k * .65, 0, k * 1.3, k * 1.7); g.fillStyle = rgba(c, 1); g.fillRect(-k * .65, 0, k * 1.3, k * .42); g.fill(petals(0, k * 1.06, k * .5, 6, .34, 0, 1, 0)); g.strokeStyle = rgba(DEEP, .9); g.lineWidth = 1; g.strokeRect(-k * .65, 0, k * 1.3, k * 1.7);
    g.fillStyle = rgba(BARK, 1); g.fillRect(-k * .12, -k * .3, k * .24, k * .55); g.restore();
  },
  // The name of a bed is on an enamel plate.
  sign(x, y, w, up) {
    const g = this.g; g.save(); g.shadowColor = 'rgba(20,56,40,.4)'; g.shadowBlur = 8; g.shadowOffsetY = 3; g.fillStyle = up ? rgba(DEEP, 1) : '#f6f3e6'; g.beginPath(); g.roundRect(x - w - 9, y - 7, 2 * w + 18, 54, 27); g.fill(); g.restore();
    g.strokeStyle = up ? 'rgba(253,251,233,.85)' : 'rgba(163,20,47,.7)'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(x - w - 5, y - 3, 2 * w + 10, 46, 23); g.stroke();
  },
  // The name of a plant is on a label of paper.
  tag(r, side, title, line) {
    const g = this.g, w0 = g.measureText(title).width; g.font = '500 13px Literata, serif'; const w = Math.max(w0, g.measureText(line).width), x = side === 'left' ? r[0] + 4 : side === 'right' ? r[2] - 4 - w : (r[0] + r[2] - w) / 2;
    g.save(); g.shadowColor = 'rgba(20,56,40,.35)'; g.shadowBlur = 5; g.shadowOffsetY = 1.5; g.fillStyle = 'rgba(254,253,243,.94)'; g.beginPath(); g.roundRect(x - 7, r[1] - 2, w + 14, r[3] - r[1] + 5, 4); g.fill(); g.restore();
  },
  // The login: down the middle of the long house, with the beds on both sides.
  iris(t, W, H) {
    const g = this.g, pitch = .13 + this.py * .05, yaw = .05 * Math.sin(t * .12) + this.px * .12;
    [this.sp, this.cp, this.sy, this.cy, this.far, this.cx, this.cY, this.F] = [Math.sin(pitch), Math.cos(pitch), Math.sin(yaw), Math.cos(yaw), 1500, W / 2, H * .46, Math.max(W * .92, H * 1.15)];
    const wide = 640, low = -330, spring = 130, end = 2700, arch = (z, r = wide) => [this.pr(-r, low, z), ...Array.from({ length: 25 }, (_, i) => { const a = Math.PI - i * Math.PI / 24; return this.pr(r * Math.cos(a), spring + r * .86 * Math.sin(a), z); }), this.pr(r, low, z)];
    const back = arch(end), far = this.pr(0, low, end)[1], f = g.createLinearGradient(0, far, 0, H); f.addColorStop(0, '#dbe8d2'); f.addColorStop(1, '#f6f6ea');
    // Outside.
    fill(g, back, [214, 236, 224]); const m = this.pr(0, spring, end), k = m[2]; g.save(); path(g, back); g.clip(); for (const [y, r, c] of [[90, 210, [176, 212, 182]], [-60, 180, [138, 190, 150]], [-170, 150, [98, 160, 118]]]) { g.fillStyle = rgba(c, 1); g.beginPath(); for (let i = -5; i <= 5; i++) { const q = r * k * (.7 + .5 * rnd('o' + i + y)), x = m[0] + i * 140 * k; g.moveTo(x + q, m[1] - y * k); g.arc(x, m[1] - y * k + q * .4, q, 0, TAU); } g.fill(); } g.restore();
    path(g, [this.pr(-3000, low, end), this.pr(3000, low, end), [W + 80, H + 80], [-80, H + 80]]); g.fillStyle = f; g.fill(); tiles(this, -480, 480, -1000, end, 120, low);
    // Glass between the ribs.
    const zs = Array.from({ length: 12 }, (_, i) => end - i * 320), ribs = zs.map(z => arch(z));
    for (let i = 0; i < zs.length - 1; i++) for (let j = 1; j < 25; j++) { path(g, [ribs[i][j], ribs[i][j + 1], ribs[i + 1][j + 1], ribs[i + 1][j]]); g.fillStyle = `rgba(${(i + j) % 2 ? '236,250,246' : '214,240,234'},${.2 + .24 * rnd('g' + i + '/' + j)})`; g.fill(); }
    const bars = new Path2D(), iron = new Path2D(), add = (p, q) => q.forEach((v, i) => i ? p.lineTo(v[0], v[1]) : p.moveTo(v[0], v[1]));
    for (let j = 1; j <= 25; j += 2) add(bars, ribs.map(r => r[j])); for (let i = 0; i < zs.length - 1; i++) add(bars, arch(zs[i] - 160)); ribs.forEach(r => add(iron, r)); for (const j of [1, 7, 13, 19, 25]) add(iron, ribs.map(r => r[j]));
    for (let i = -3; i <= 3; i++) { const x = i * 160; add(bars, [this.pr(x, low, end), this.pr(x, spring + .86 * Math.sqrt(Math.max(0, wide * wide - x * x)), end)]); } add(iron, [this.pr(-wide, spring, end), this.pr(wide, spring, end)]);
    g.strokeStyle = 'rgba(146,184,164,.75)'; g.lineWidth = 1.2; g.stroke(bars); g.strokeStyle = 'rgba(92,142,118,.6)'; g.lineWidth = 7; g.stroke(iron); g.strokeStyle = rgba(IRON, 1); g.lineWidth = 4.4; g.stroke(iron);
    // The sun comes in from the left.
    for (let i = 0; i < 6; i++) { const a = this.pr(-520, 560, 2100 - i * 480), b = this.pr(330, low, 1700 - i * 480), w = 90 * b[2], q = g.createLinearGradient(a[0], a[1], b[0], b[1]); q.addColorStop(0, 'rgba(255,253,234,.62)'); q.addColorStop(1, 'rgba(255,253,234,.06)'); g.fillStyle = q; path(g, [[a[0] - w * .4, a[1]], [a[0] + w * .4, a[1]], [b[0] + w, b[1]], [b[0] - w, b[1]]]); g.fill(); }
    // The beds, from the far end to here.
    const all = []; for (let i = 0; i < 9; i++) for (const s of [-1, 1]) all.push({ z: 2350 - i * 350 + (s > 0 ? 90 : 0), s, i });
    for (const { z, s, i } of all) {
      const x = s * 430, box = (a, b, y0, y1) => [this.pr(a, y0, z - 130), this.pr(b, y0, z - 130), this.pr(b, y1, z - 130), this.pr(a, y1, z - 130)];
      fill(g, [this.pr(s * 330, low, z - 130), this.pr(s * 330, low, z + 130), this.pr(s * 330, low + 80, z + 130), this.pr(s * 330, low + 80, z - 130)], tone(CLAY, s > 0 ? 1.12 : .8)); fill(g, box(x - s * 100, x + s * 200, low, low + 80), tone(CLAY, .94)); fill(g, [this.pr(s * 322, low + 80, z - 138), this.pr(s * 640, low + 80, z - 138), this.pr(s * 640, low + 80, z + 130), this.pr(s * 322, low + 80, z + 130)], [70, 142, 80]);
      frond(this, x + s * 130, low + 90, z + 40, 300, 13, 'l' + i + s, t, i % 2 ? FERN : [44, 122, 78]);
      if ((i + (s > 0)) % 2) { const y = low + 250 + 60 * rnd('y' + i), b = this.pr(x - s * 20, low + 80, z - 60), e = this.pr(x - s * 20, y, z - 60); dahlia(this, b, e, e[2] * 2.1, 1, i % 3 ? C.claude : [232, 104, 138], LEAF, .7, 'l' + i, t); }
      else agave(this, x - s * 10, low + 84, z - 50, 112, 1, C.codex, 'l' + i + s, t);
    }
    for (let i = 0; i < 7; i++) { const w = t * (.12 + .05 * rnd('b' + i)) + i * 2; butterfly(this, 420 * Math.sin(w * 1.3 + i), 60 + 170 * Math.sin(w * 1.9), -200 + 500 * Math.cos(w), i % 2 ? tone(C.claude, 1.25) : tone(C.codex, 1.25), t * 8 + i * 2, 26); }
  },
};
SKINS.greenhouse = Object.assign(greenhouse, { sky: morning });

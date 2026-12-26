// Rascals: a workshop inside a hill that nobody was supposed to find. Every machine is a contraption on a round of planks. Claude is
// a ball of fuzz with long ears, Codex a pear with its eyes on feelers, and both make a mess of it: a wheel to run in, a cable to get
// tangled in, a cup to sleep in. `this` is the Holo, as in skins.js. The figures are flat and always face you.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, fill, card, apron, raise } from './shade.js';

export const look = {
  bad: [255, 92, 118], blend: 'source-over', wave: { holo: [172, 226, 160], claude: [255, 142, 82], codex: [126, 158, 255], blend: 'source-over' },
  quiet: '#c9bdd6', small: '#cfc4da', wrong: '#ff9db0', needs: '#ffe26a', shadow: '#1d1229', names: '#fbf5ea', says: '#d6e8c8', ui: 'Nunito',
  term: { background: '#1a1025', foreground: '#efe6f2', cursor: '#ace2a0', selectionBackground: '#ace2a044', black: '#2a1c39', red: '#ff7d94', green: '#9fdc92', yellow: '#ffdf60', blue: '#93abff', magenta: '#e59be0', cyan: '#84d8cc', white: '#f6eff6',
    brightBlack: '#94849f', brightRed: '#ff9db0', brightGreen: '#c0efb4', brightYellow: '#ffec9c', brightBlue: '#b8c7ff', brightMagenta: '#f3c0ef', brightCyan: '#b2ece4', brightWhite: '#ffffff' },
};

const INK = [38, 22, 54], PLUM = [74, 48, 98], WALL = [52, 33, 72], WOOD = [158, 110, 96], MOSS = [104, 156, 88], MINT = [160, 222, 176], ROSE = [228, 116, 150], LILAC = [180, 154, 232], TEAL = [66, 160, 152], CREAM = [246, 234, 220], TIN = [176, 178, 200], ASH = [104, 96, 114], UP = Math.PI / 2;
const P = d => new Path2D(d), PLACE = 44, SIZE = .98;
const ink = (g, p, c, w = 3) => { g.strokeStyle = rgba(INK, 1); g.lineWidth = w * 2; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(p); g.fillStyle = rgba(c, 1); g.fill(p); };
const dot = (g, x, y, rx, c, ry = rx) => { g.fillStyle = rgba(c, 1); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill(); };
const rope = (g, p, c, w) => { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = rgba(INK, 1); g.lineWidth = w + 4; g.stroke(p); g.strokeStyle = rgba(c, 1); g.lineWidth = w; g.stroke(p); };
const turned = (g, x, y, a, f) => { g.save(); g.translate(x, y); g.rotate(a); f(); g.restore(); };

// ---- the two of them ----

const FUZZ = (() => { const p = new Path2D(), n = 30; for (let i = 0; i < 2 * n; i++) { const a = i * TAU / n / 2, r = i % 2 ? 24.5 : 28 + 5 * rnd('fuzz' + i), x = r * 1.04 * Math.cos(a), y = -31 + r * Math.sin(a); i ? p.lineTo(x, y) : p.moveTo(x, y); } p.closePath(); return p; })();
const EAR = P('M4 6C-8-14-34-16-40 14C-43 32-30 40-25 26C-22 14-14 10-2 12Z'), EARIN = P('M-6 4C-16-6-31-5-34 15C-35 25-30 27-28 20C-25 8-16 4-6 4Z'), QUIFF = P('M-7-56Q-13-72-20-72M-1-58Q-2-76 4-80M5-57Q12-69 20-67');
const PEAR = P('M0-66C15-66 15-47 23-30C35-5 21 0 0 0C-21 0-35-5-23-30C-15-47-15-66 0-66Z'), CURL = P('M20-9C42-2 50-26 36-29C26-31 25-17 35-18');
const SHUT = P('M-15-38Q-10-33-5-38M5-38Q10-33 15-38'), CUP = P('M-37-31L37-31C37-6 25 3 0 3C-25 3-37-6-37-31Z'), HANDLE = P('M35-25C56-28 54-4 29-7'), CRATE = P('M-36-29H36V3H-36Z');
const TANGLE = P('M-40-6C-20-34 34-42 30-20C26 0-34-10-28-34C-22-58 30-56 27-36C24-18-38-16-34-46'), TAIL = P('M-40-6C-54 0-60 2-68 0');

const eye = (g, x, y, r, dx, dy) => { dot(g, x, y, r + 2, INK); dot(g, x, y, r, [255, 255, 255]); dot(g, x + dx, y + dy, r * .46, INK); };
function arm(g, x, y, a, c, long, f) { turned(g, x, y, a, () => { rope(g, P(`M0 0L${long} 0`), c, 7); if (f) { g.translate(long, 0); f(); } }); }
const hammer = g => { rope(g, P('M-6 0L20 0'), WOOD, 3.4); ink(g, P('M15-11H28V11H15Z'), TIN, 2); };

// mood: shut (eyes), run (feet), wild (hair), arms: [left angle, right angle], hold: what is in the right hand
function rascal(g, tool, c, t, w, mood = {}) {
  const { shut, run, arms, hold, wild } = mood, lift = i => run ? 7 * Math.max(0, Math.sin(run + i * Math.PI)) : 0, side = run ? 5 * Math.cos(run) : 0, blink = shut || Math.sin(t * .9 + w) > .985, dx = 2.6 * Math.sin(t * .7 + w), sock = mix(c, MINT, .82);
  const foot = (x, i) => { const y = -3 - lift(i); ink(g, P(`M${x - 10 + (i ? -side : side)} ${y + 4}a10 6.500 0 0 1 20 0Z`), sock, 2.4); };
  if (tool === 'claude') {
    for (const s of [-1, 1]) { g.save(); g.scale(s, 1); g.translate(-9, -52); g.rotate(.09 * Math.sin(t * (run ? 9 : 1.6) + w + s) + (wild ? .9 : shut ? -.22 : 0)); ink(g, EAR, tone(c, .86), 2.6); g.fillStyle = rgba(tone(c, 1.6), 1); g.fill(EARIN); g.restore(); }
    foot(-12, 0); foot(12, 1); if (arms) arm(g, -23, -30, arms[0], tone(c, .9), 15);
    rope(g, QUIFF, tone(c, .9), 2.6); ink(g, FUZZ, c, 2.6); dot(g, 0, -20, 16, tone(c, 1.55), 14);
    if (blink) { g.strokeStyle = rgba(INK, 1); g.lineWidth = 3; g.stroke(SHUT); } else { eye(g, -10, -40, 9, dx, 1); eye(g, 10, -42, 6.6, dx, 1); }
    dot(g, 0, -29, 5.4, INK, 3.8); g.strokeStyle = rgba(INK, 1); g.lineWidth = 2; g.stroke(P('M-7-22Q0-17 8-23')); if (!shut) { g.fillStyle = '#fff'; g.fillRect(1, -20.500, 4.400, 5); }
  } else {
    rope(g, CURL, tone(c, .84), 5); foot(-11, 0); foot(11, 1); if (arms) arm(g, -21, -30, arms[0], tone(c, .84), 15);
    for (const [s, x, y, r] of [[-1, -17, -88, 7.6], [1, 18, -82, 6.4]]) { const o = 3 * Math.sin(t * 1.9 + w + s) + (wild ? 8 * s : 0), low = shut ? 16 : 0; rope(g, P(`M${5 * s}-61Q${7 * s} ${y + 14 + low} ${x + o} ${y + low}`), tone(c, .84), 4.4); if (blink) { dot(g, x + o, y + low, r + 2, INK); dot(g, x + o, y + low, r, tone(c, 1.1)); g.strokeStyle = rgba(INK, 1); g.lineWidth = 2; g.stroke(P(`M${x + o - r + 1} ${y + low}h${2 * r - 2}`)); } else eye(g, x + o, y, r, dx, 1); }
    ink(g, PEAR, c, 2.6); dot(g, 0, -15, 16, tone(c, 1.55), 12); for (const [x, y, r] of [[-15, -33, 3.6], [15, -37, 3], [18, -25, 4]]) dot(g, x, y, r, tone(c, 1.4));
    g.strokeStyle = rgba(INK, 1); g.lineWidth = 2.4; g.stroke(P(shut ? 'M-5-44Q0-41 5-44' : 'M-10-47Q0-35 10-47')); if (!shut) { g.fillStyle = '#fff'; g.fillRect(-4.500, -42.500, 4, 4); }
  }
  if (arms) arm(g, tool === 'claude' ? 23 : 21, -30, arms[1], tone(c, .9), 16, hold && (() => hold(g)));
}

// Clouds of soot, or steam.
function puffs(g, x, y, r, c, t, n = 4, high = 58, a = .85) { for (let i = 0; i < n; i++) { const u = (t * .34 + i / n) % 1; g.fillStyle = rgba(c, a * (1 - u)); g.beginPath(); g.arc(x + 9 * Math.sin(i * 2.4 + 3 * u), y - high * u, r * (.45 + u), 0, TAU); g.fill(); } }
const words = (g, s, x, y, size, c) => { g.font = `400 ${size}px Chango, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = rgba(INK, 1); g.lineWidth = size * .28; g.strokeText(s, x, y); g.fillStyle = rgba(c, 1); g.fillText(s, x, y); };
const plank = (g, s, c) => { rope(g, P('M43 0V-34'), WOOD, 4); ink(g, P('M27-62L61-59L59-32L28-34Z'), c, 2.4); words(g, s, 44, -40, 19, CREAM); };

// ---- the contraptions ----

function gear(g, x, y, r, n, a, c) {
  const p = new Path2D(); for (let i = 0; i < 4 * n; i++) { const u = a + (i + .5) * TAU / n / 4, q = i % 4 < 2 ? r : r * .8; i ? p.lineTo(x + q * Math.cos(u), y + q * Math.sin(u)) : p.moveTo(x + q * Math.cos(u), y + q * Math.sin(u)); } p.closePath();
  ink(g, p, c, 2.4); dot(g, x, y, r * .42, tone(c, .6)); dot(g, x, y, r * .16, CREAM);
}
const box = (x, y, w, q, r = 4) => { const p = new Path2D(); p.roundRect(x, y, w, q, r); return p; };
const MADE = [
  (g, k, t, on) => {                                       // a teapot on stilts, which has opinions
    const j = on ? 1.6 * Math.sin(t * 17) : 0;
    for (const x of [-46, -16, 18, 44]) rope(g, P(`M${x * .7}-46L${x} 0`), k(WOOD), 6); rope(g, P('M-40-20L38-30'), k(WOOD), 4); gear(g, -58, -30, 24, 9, t * on, k(TIN)); gear(g, -88, -54, 15, 7, -t * on * 1.6, k(TEAL));
    turned(g, j, -84, .02 * j, () => { rope(g, P('M-40-14C-78-26-74 26-36 16'), k(ROSE), 8); ink(g, P('M34 12C62 12 58-26 82-36L88-26C76-14 76 30 36 30Z'), k(ROSE)); ink(g, P('M-46 4C-46-34 46-34 46 4C46 40-46 40-46 4Z'), k(ROSE)); for (const [x, y] of [[-24, 4], [0, 14], [24, 4], [-12, -12], [12, -12]]) dot(g, x, y, 5.4, k(CREAM)); ink(g, P(`M-24-${25 + 2 * Math.abs(j)}C-20-42 20-42 24-${25 + 2 * Math.abs(j)}Z`), k(LILAC)); dot(g, 0, -45 - 2 * Math.abs(j), 8, INK); dot(g, 0, -45 - 2 * Math.abs(j), 5.6, k(MINT)); });
    if (on) puffs(g, 88, -124, 13, CREAM, t * on, 5, 62, .7);
  },
  (g, k, t, on) => {                                       // an organ that is blown by a bellows
    const b = on ? .5 + .5 * Math.sin(t * 2.6 * on) : .15;
    [[-52, 88, TEAL], [-30, 116, MINT], [-8, 140, LILAC], [14, 112, ROSE], [36, 84, TEAL]].forEach(([x, q, c], i) => { const up = on ? 3 * Math.max(0, Math.sin(t * 5 + i * 1.7)) : 0; ink(g, box(x, -q - up, 18, q, 3), k(c)); g.fillStyle = rgba(INK, 1); g.fillRect(x + 4, -q * .55 - up, 10, 9); dot(g, x + 9, -q - up, 11, INK, 5); if (on) puffs(g, x + 9, -q - 6, 5, CREAM, t * on * .8 + i * .37, 2, 34, .6); });
    ink(g, box(-64, -40, 128, 40), k(WOOD)); for (let i = 0; i < 6; i++) dot(g, -50 + 20 * i, -20, 5, i % 2 ? k(CREAM) : k(ROSE));
    turned(g, 70, -8, 0, () => { const q = 26 + 30 * b; ink(g, P(`M0 0H44L38 ${-q * .33}L44 ${-q * .66}L38 ${-q}H4L-2 ${-q * .66}L4 ${-q * .33}Z`), k(ROSE)); ink(g, box(-6, -q - 9, 56, 9, 3), k(WOOD)); rope(g, P(`M22 ${-q - 10}V${-q - 26}`), k(TIN), 4); });
  },
  (g, k, t, on) => {                                       // umbrellas around a mast, with buckets that go up and down
    rope(g, P('M0 0V-150'), k(WOOD), 9); rope(g, P('M-34 0L0-44L34 0'), k(WOOD), 6);
    for (const [y, r, c, s] of [[-52, 74, TEAL, 1], [-104, 56, ROSE, -1], [-146, 38, LILAC, 1]]) {
      const w = t * on * 1.1 * s, wave = i => -y / 90 + w + i * TAU / 4; for (let i = 0; i < 4; i++) { const x = r * .86 * Math.cos(wave(i)), q = 18 + 8 * Math.sin(wave(i)); rope(g, P(`M${x} ${y + 2}V${y + q}`), k(TIN), 1.6); ink(g, P(`M${x - 7} ${y + q}h14l-3 12h-8Z`), k(TIN), 2); }
      ink(g, P(`M${-r} ${y}C${-r * .8} ${y - r * .7} ${r * .8} ${y - r * .7} ${r} ${y}Q${r * .75} ${y - 9} ${r * .5} ${y}Q${r * .25} ${y - 9} 0 ${y}Q${-r * .25} ${y - 9} ${-r * .5} ${y}Q${-r * .75} ${y - 9} ${-r} ${y}Z`), k(c));
      g.strokeStyle = rgba(tone(k(c), 1.4), 1); g.lineWidth = 3; for (let i = 0; i < 3; i++) { const u = ((w / TAU * 2 + i / 3) % 1 + 1) % 1 * 2 - 1; g.beginPath(); g.moveTo(0, y - r * .5); g.quadraticCurveTo(r * u * .7, y - r * .44, r * u * .94, y - 4); g.stroke(); }
    }
  },
  (g, k, t, on) => {                                       // a bathtub that would like to fly
    const y = on ? -30 - 7 * Math.sin(t * 2.2) : -12;
    turned(g, 0, y, on ? .05 * Math.sin(t * 1.7) : 0, () => {
      rope(g, P('M18-46V-96H42'), k(TIN), 8); dot(g, 46, -96, 11, INK); dot(g, 46, -96, 8, k(MINT)); rope(g, P('M-40-46L-40-92'), k(WOOD), 5); ink(g, P('M-40-92L-12-82L-40-70Z'), k(ROSE), 2.4);
      for (const x of [-42, 38]) ink(g, P(`M${x - 8} 0q-7 14 4 14h8q9 0 2-14Z`), k(TIN), 2.4); ink(g, P('M-76-50H72C70-12 52 4 28 4H-34C-58 4-74-12-76-50Z'), k(CREAM)); ink(g, box(-84, -58, 164, 12, 6), k(LILAC)); for (const x of [-40, -8, 24]) { dot(g, x, -24, 9.6, INK); dot(g, x, -24, 7, k(TEAL)); }
      rope(g, P('M74-28H92'), k(TIN), 6); const s = on ? Math.sin(t * 16 * on) : .9; ink(g, P(`M92-28C${92 - 9}-${50} ${92 + 9}-70 92-${28 + 42 * Math.abs(s)}Z`), k(ROSE), 2.4); ink(g, P(`M92-28C${92 + 9}-10 ${92 - 9} 8 92 ${-28 + 42 * Math.abs(s)}Z`), k(ROSE), 2.4); dot(g, 92, -28, 6, INK);
    });
    if (on) for (let i = 0; i < 6; i++) { const u = (t * .3 * on + i / 6) % 1; g.strokeStyle = rgba(CREAM, .9 * (1 - u)); g.lineWidth = 2; g.beginPath(); g.arc(-50 + 20 * i + 8 * Math.sin(5 * u + i), y - 58 - 60 * u, 3 + (i % 3) * 2, 0, TAU); g.stroke(); }
  },
];
const given = new Map(), made = id => { if (!given.has(id)) given.set(id, given.size % MADE.length); return MADE[given.get(id)]; };

// ---- the cave ----

const JARS = [MINT, ROSE, LILAC, TEAL];
function jar(g, x, y, s, c, t, i) { g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = rgba(c, .16 + .05 * Math.sin(t * 1.3 + i)); g.beginPath(); g.arc(0, -16, 32, 0, TAU); g.fill(); ink(g, box(-12, -32, 24, 32, 6), mix(c, WALL, .25), 2); g.fillStyle = rgba(tone(c, 1.35), .9); g.fillRect(-8, -26 + 3 * Math.sin(t + i), 5, 14); ink(g, box(-10, -39, 20, 7, 2), WOOD, 2); g.restore(); }
function cave(h, q, t) {
  const g = h.g, z = 700 * q, a = h.pr(-2600 * q, 0, z), b = h.pr(2600 * q, 0, z), wall = [a, b, [b[0], -60], [a[0], -60]];
  const f = g.createLinearGradient(0, 0, 0, a[1]); f.addColorStop(0, '#24163a'); f.addColorStop(1, '#4a2f63'); path(g, wall); g.fillStyle = f; g.fill();
  for (let i = -5; i <= 5; i++) {                                  // props of wood, and what stands on the shelves between them
    const x = i * 330 * q, e = h.pr(x, 0, z - 6); if (e[0] < -240 || e[0] > innerWidth + 240) continue;
    card(h, x, 0, z - 6, q, g => {
      const id = 'shelf' + i; ink(g, P('M-13 0V-470H13V0Z'), [112, 74, 84], 2); ink(g, P('M-13-250L-120-360M13-250L120-360'), WOOD, 5); rope(g, P('M-9-250L-110-352M9-250L110-352'), [112, 74, 84], 12);
      for (const [y, n] of [[-96, 4], [-190, 3]]) { ink(g, box(32, y, 270, 11, 3), [128, 86, 92], 2); for (let j = 0; j < n; j++) { const u = rnd(id + y + j); if (u < .22) gear(g, 72 + j * 66, y - 23, 20, 8, t * .3 * (j % 2 ? 1 : -1), TIN); else jar(g, 66 + j * 68 + 14 * u, y, 1.05 + .5 * u, JARS[Math.floor(u * 97) % 4], t, i * 5 + j); } }
      g.fillStyle = rgba(MOSS, 1); for (let j = 0; j < 7; j++) { g.beginPath(); g.ellipse(-140 + j * 48, 2, 34, 12 + 9 * rnd(id + j), 0, 0, TAU); g.fill(); }
    });
  }
  // Roots of what grows on the hill.
  g.lineCap = 'round'; for (let i = 0; i < 26; i++) { const x = (i + .5) * innerWidth / 26 + 20 * rnd('root' + i), l = 40 + 90 * rnd('rl' + i), s = 7 * Math.sin(t * .5 + i); g.strokeStyle = i % 3 ? '#3a2550' : '#5b7c4c'; g.lineWidth = 3 + 4 * rnd('rw' + i); g.beginPath(); g.moveTo(x, -5); g.quadraticCurveTo(x + 16 * (rnd('rc' + i) - .5), l * .6, x + s + 22 * (rnd('rd' + i) - .5), l); g.stroke(); }
  // Cobbles and moss on the floor.
  const stone = new Path2D(), moss = new Path2D();
  for (let i = 0; i < 150; i++) { const e = h.pr((rnd('sx' + i) - .5) * 3000 * q, -30, (rnd('sz' + i) - .56) * 1900 * q), r = (8 + 20 * rnd('sr' + i)) * e[2], p = i % 4 ? stone : moss; if (e[1] < a[1] + 4 || e[0] < -40 || e[0] > innerWidth + 40) continue; p.moveTo(e[0] + r, e[1]); p.ellipse(e[0], e[1], r, r * .55, 0, 0, TAU); }
  g.fillStyle = 'rgba(38,22,54,.34)'; g.fill(stone); g.fillStyle = 'rgba(104,156,88,.42)'; g.fill(moss);
}

const kinds = new WeakMap(), dark = new Set();
const rascals = {
  place(s, m, i, n, t) { return apron(s, m, i, n, PLACE, t); },
  ground(t) { raise(this); cave(this, this.far / 1500, t); },
  // Rails, with a cart that somebody forgot to stop.
  road(a, b, up, t) {
    const g = this.g, d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], from = R * 1.02, len = d - 2 * from, at = (s, o, y = 0) => this.pr(a.x + u[0] * (from + s) - u[1] * o, y - 6, a.z + u[1] * (from + s) + u[0] * o), n = Math.max(3, Math.round(len / 26)), gone = i => !up && i > n * .32 && i < n * .7; if (len < 20) return;
    for (let i = 0; i <= n; i++) if (!gone(i)) { const s = len * i / n; this.line([at(s, -21), at(s, 21)], INK, .9, 8 * at(s, 0)[2] + 3); this.line([at(s, -20), at(s, 20)], up ? WOOD : ASH, 1, 8 * at(s, 0)[2]); }
    for (const o of [-12, 12]) for (const [x, y] of up ? [[0, len]] : [[0, len * .32], [len * .7, len]]) { this.line([at(x, o, 5), at(y, o, 5)], INK, 1, 4.6); this.line([at(x, o, 5), at(y, o, 5)], up ? TIN : ASH, 1, 2.4); }
    if (!up) { g.setLineDash([5, 7]); this.line([at(len * .34, 0), at(len * .68, 0)], C.bad, .95, 2.2); g.setLineDash([]); return; }
    const v = (t * .07 + hash(String(b.x))) % 2, s = len * (v > 1 ? 2 - v : v), [x, z] = [a.x + u[0] * (from + s), a.z + u[1] * (from + s)];
    card(this, x, 4, z, .9, g => { ink(g, P('M-20-26H20L15-5H-15Z'), TEAL, 2.4); for (const [i, c] of [[-9, ROSE], [3, LILAC], [12, MINT]]) { dot(g, i, -28, 8, INK); dot(g, i, -28, 6, c); } ink(g, P('M-22-28H22V-21H-22Z'), TIN, 2); for (const w of [-10, 10]) { dot(g, w, -3, 6.5, INK); dot(g, w, -3, 3.6, TIN); } });
  },
  platform(m, machine, list, t) {
    const g = this.g, up = machine.up, work = list.filter(busy).length, hot = list.some(s => s.state === 'asks'), k = up ? c => c : c => mix(c, [96, 82, 112], .78); up ? dark.delete(machine.id) : dark.add(machine.id);
    fill(g, this.ring({ x: m.x + 14, z: m.z - 16 }, R * 1.1, -34, 0, TAU, 40), INK, .45);
    const top = this.ring(m, R * 1.04, 0, 0, TAU, 56), low = this.ring(m, R * 1.04, -30, 0, TAU, 56); fill(g, low, k([92, 60, 74])); path(g, [...this.ring(m, R * 1.04, 0, -Math.PI, 0, 30), ...this.ring(m, R * 1.04, -30, -Math.PI, 0, 30).reverse()]); g.fillStyle = rgba(k([108, 70, 80]), 1); g.fill();
    fill(g, top, k([174, 126, 110])); g.save(); path(g, top); g.clip(); g.beginPath(); for (let i = -6; i <= 6; i++) { const x = m.x + i * 33, a = this.pr(x, 0, m.z - R * 1.1), b = this.pr(x, 0, m.z + R * 1.1); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } g.strokeStyle = rgba(k([122, 80, 84]), 1); g.lineWidth = 2; g.stroke();
    fill(g, this.ring({ x: m.x + 30, z: m.z - 40 }, 58, 0, 0, TAU, 20), k([146, 100, 98]), .8); g.restore();
    // Moss at the edge, and a string of lamps. All of them turn yellow when somebody here needs you.
    const rim = new Path2D(); for (let i = 0; i < 44; i++) { const a = i * TAU / 44, e = this.pr(m.x + R * 1.03 * Math.cos(a), 0, m.z + R * 1.03 * Math.sin(a)), r = (10 + 9 * rnd(machine.id + 'm' + i)) * e[2]; rim.moveTo(e[0] + r, e[1]); rim.ellipse(e[0], e[1], r, r * .62, 0, 0, TAU); } g.fillStyle = rgba(k(MOSS), 1); g.fill(rim);
    for (let i = 0; i < 14; i++) { const a = i * TAU / 14 + .2, e = this.pr(m.x + R * 1.05 * Math.cos(a), 15, m.z + R * 1.05 * Math.sin(a)), f = this.pr(m.x + R * 1.05 * Math.cos(a), 0, m.z + R * 1.05 * Math.sin(a)), r = 5.6 * e[2], c = hot ? C.ask : [MINT, ROSE, LILAC][i % 3], lit = up && (hot ? Math.sin(t * 6 + i) > -.5 : true); this.line([f, e], INK, 1, 2); if (lit) { g.fillStyle = rgba(c, hot ? .34 : .18); g.beginPath(); g.arc(e[0], e[1], r * 2.7, 0, TAU); g.fill(); } g.fillStyle = rgba(lit ? c : tone(k(c), .7), 1); g.beginPath(); g.arc(e[0], e[1], r, 0, TAU); g.fill(); g.strokeStyle = rgba(INK, 1); g.lineWidth = 1.2; g.stroke(); }
    const make = made(machine.id); fill(g, this.ring({ x: m.x + 8, z: m.z + 74 }, 78, 0, 0, TAU, 24), INK, .3); card(this, m.x, 0, m.z + 84, 1.05, g => make(g, k, t + Math.abs(m.x), up && work ? Math.min(2, .8 + .25 * work) : 0));
    if (!up) card(this, m.x, 0, m.z - 20, 1.3, g => { rope(g, P('M-34 0V-34M34 0V-34'), WOOD, 5); ink(g, P('M-50-58L50-54L48-28L-49-31Z'), [150, 66, 92], 3); words(g, 'oops', 0, -36, 20, CREAM); });
  },
  stuck(p, e, kind) { kinds.set(p, kind); },                // the figure shows it itself, and that is drawn next
  agent(s, p, e, t) {
    const lost = dark.has(s.machine), kind = lost ? null : kinds.get(p), dead = s.state === 'failed', asks = s.state === 'asks' && !lost, work = busy(s) && !lost, w = hash(s.key) * TAU, g = this.g, foot = Math.max(0, p[1] - PLACE), idle = s.quiet && !asks;
    const c = lost ? mix(C[s.tool], [120, 108, 134], .76) : dead ? mix(C[s.tool], [58, 50, 66], .82) : idle ? mix(C[s.tool], PLUM, .34) : C[s.tool], hop = asks ? 17 * Math.abs(Math.sin(t * 4.4 + w)) : 0;
    fill(g, this.ring({ x: p[0], z: p[2] }, asks ? 26 - hop * .4 : 28, foot + 1, 0, TAU, 18), INK, .42);
    if (asks) { for (let i = 0; i < 2; i++) { const u = (t * .5 + i / 2) % 1; this.line(this.ring({ x: p[0], z: p[2] }, 26 + 56 * u, foot + 1, 0, TAU, 30), C.ask, 1 - u, 3); } this.orb(e[0], e[1] - 10 * e[2], 92 * e[2], C.ask, .55); }
    card(this, p[0], foot, p[2], asks ? SIZE * 1.12 : SIZE, g => {
      if (kind === 'circles') {                                       // it runs, and gets nowhere
        const wheel = P('M0-94A47 47 0 1 1-.1-94Z'); rope(g, P('M-40 2L0-47L40 2'), WOOD, 6); g.strokeStyle = rgba(INK, 1); g.lineWidth = 12; g.stroke(wheel); g.strokeStyle = rgba(C.bad, 1); g.lineWidth = 7; g.stroke(wheel);
        turned(g, 0, -47, t * 4, () => { g.strokeStyle = rgba(CREAM, .75); g.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = i * TAU / 12; g.beginPath(); g.moveTo(40 * Math.cos(a), 40 * Math.sin(a)); g.lineTo(47 * Math.cos(a), 47 * Math.sin(a)); g.stroke(); } });
        g.save(); g.translate(0, -5); g.scale(.86, .86); rascal(g, s.tool, c, t, w, { run: t * 13, arms: [2.6 + .5 * Math.sin(t * 13), .5 + .5 * Math.sin(t * 13)] }); g.restore(); return;
      }
      if (kind === 'silent' || kind === 'left') {                      // asleep in a cup, or not quite out of its crate
        const cup = kind === 'silent'; g.save(); g.translate(0, cup ? -14 + 1.5 * Math.sin(t * 1.6) : -12); g.scale(.92, .92); rascal(g, s.tool, c, t, w, { shut: cup }); g.restore();
        if (cup) { rope(g, HANDLE, LILAC, 6); ink(g, CUP, LILAC); for (const x of [-20, 0, 20]) dot(g, x, -15, 4.6, CREAM); for (let i = 0; i < 2; i++) { const u = (t * .3 + i / 2) % 1; g.globalAlpha = 1 - u; words(g, 'z', 34 + 12 * u, -74 - 30 * u, 13 + 8 * u, CREAM); } g.globalAlpha = 1; }
        else { ink(g, CRATE, WOOD); g.strokeStyle = rgba(tone(WOOD, .7), 1); g.lineWidth = 2; g.stroke(P('M-36-13H36')); words(g, '½', 0, -6, 19, CREAM); } return;
      }
      if (dead) { turned(g, 0, 0, -.12, () => rascal(g, s.tool, c, t, w, { wild: true })); puffs(g, 0, -58, 13, [150, 140, 158], t + w, 5, 62, .75); return; }
      if (work && s.state === 'command') {                             // it pulls a lever
        const a = .55 * Math.sin(t * 3.2 + w); turned(g, 42, 0, a, () => { rope(g, P('M0 0V-44'), TIN, 5); dot(g, 0, -46, 8.500, INK); dot(g, 0, -46, 6, ROSE); }); ink(g, P('M30 3a12 11 0 0 1 24 0Z'), TEAL, 2.4);
        turned(g, 0, 0, a * .16, () => rascal(g, s.tool, c, t, w, { arms: [2.5, -.42 + a * .7] })); return;
      }
      g.translate(0, -hop);
      if (work) { const u = (t * 1.7 + w) % 1, hit = u < .35 ? u / .35 : 1 - (u - .35) / .65; rascal(g, s.tool, c, t, w, { arms: [2.5, -1.5 + 1.75 * hit * hit], hold: hammer }); ink(g, P('M30 2h34l-5-10h-24Z'), TIN, 2.4); if (u > .33 && u < .55) { g.strokeStyle = rgba(CREAM, 1); g.lineWidth = 2.6; for (let i = 0; i < 5; i++) { const a = -2.6 + i * .52, r = 60 * (u - .28); g.beginPath(); g.moveTo(50 + r * Math.cos(a), -10 + r * Math.sin(a)); g.lineTo(50 + (r + 7) * Math.cos(a), -10 + (r + 7) * Math.sin(a)); g.stroke(); } } }
      else if (asks) rascal(g, s.tool, c, t, w, { arms: [-2.2 + .5 * Math.sin(t * 9), -1.15], hold: g => turned(g, 0, 0, 1.15, () => { const f = 3 * Math.sin(t * 7); rope(g, P('M0 8V-58'), WOOD, 3.6); ink(g, P(`M2-58Q16-${64 + f} 42-${54 - f}Q34-44 42-${32 - f}Q16-${38 + f} 2-34Z`), C.ask, 2.4); }) });
      else rascal(g, s.tool, c, t, w, { shut: idle || lost, arms: idle || lost ? null : [2.1 + .1 * Math.sin(t + w), 1 - .1 * Math.sin(t + w)] });
      if (kind === 'stopped') { rope(g, TANGLE, C.bad, 5); rope(g, TAIL, C.bad, 5); ink(g, P('M-68-8h-12v16h12Z'), CREAM, 2); g.strokeStyle = rgba(INK, 1); g.lineWidth = 6; g.stroke(P('M-82-4h-6M-82 4h-6')); }
      else if (kind) plank(g, kind === 'full' ? '↑' : '&', PLUM);
    });
    // Its helpers are smaller, and no better.
    const n = Math.min(12, s.helpers.length); for (let i = 0; i < n; i++) { const a = t * .7 + i * TAU / n + w; card(this, p[0] + 58 * Math.cos(a), foot + 9 * Math.abs(Math.sin(t * 5 + i * 1.7)), p[2] + 50 * Math.sin(a), .33, g => rascal(g, s.tool, tone(c, 1.18), t + i, i, { run: t * 9 + i })); }
  },
  flag(x, z, high, t, last) { card(this, x, 0, z, 1, g => { const c = last ? C.ask : ROSE, w = last ? 34 : 25, f = 2.4 * Math.sin(t * 3); rope(g, P(`M0 0V${-high}`), WOOD, 3.4); ink(g, P(`M1 ${-high}L${w} ${-high + 8 + f}L1 ${-high + 18}Z`), c, 2); }); },
  // Tins on a string: what one says into it arrives at the other end.
  route(p, q, top) { const high = top + 92 + .14 * Math.hypot(p[0] - q[0], p[2] - q[2]); return u => [p[0] + (q[0] - p[0]) * u, (1 - u) * p[1] + u * q[1] + (high - top) * 4 * u * (1 - u) + 5, p[2] + (q[2] - p[2]) * u]; },
  pipe(pts, fresh) { this.line(pts, INK, .7 * fresh, 5); this.line(pts, CREAM, fresh === 1 ? .95 : .7, 2); },
  carry(e, was, c) { const g = this.g, k = 11 * (e[2] || .6) + 4; g.save(); g.translate(e[0], e[1]); g.rotate(.25 * Math.sin(e[0] * .05)); g.scale(k / 12, k / 12); ink(g, box(-9, -4, 18, 19, 3), c, 2); g.fillStyle = rgba(CREAM, 1); g.fillRect(-9, 2, 18, 6); dot(g, 0, -4, 9, INK, 4); dot(g, 0, -4, 7, TIN, 2.6); g.restore(); },
  sign(x, y, w, up) {
    const g = this.g, q = P(`M${x - w - 12} ${y - 4}L${x + w + 10} ${y - 7}L${x + w + 13} ${y + 45}L${x - w - 9} ${y + 48}Z`); g.shadowBlur = 0; ink(g, q, up ? [70, 104, 62] : [116, 48, 76], 2.4); g.strokeStyle = rgba(up ? [120, 164, 100] : [176, 92, 118], 1); g.lineWidth = 1.4; g.stroke(P(`M${x - w - 5} ${y + 1}L${x + w + 4} ${y - 2}`)); for (const [a, b] of [[-w - 4, 4], [w + 4, 2], [-w - 2, 40], [w + 6, 38]]) dot(g, x + a, y + b, 2, TIN);
  },
  clear(m) { const a = this.pr(m.x, 110, m.z + 84), b = this.pr(m.x, 0, m.z + 20), w = 78 * a[2]; return [a[0] - w, a[1], a[0] + w, b[1]]; },
  tall: (s, kind, k) => (s.state === 'asks' ? 78 : 56) * k,
  tag(r, side, title, line) {
    const g = this.g, w0 = g.measureText(title).width; g.font = '500 13px Nunito, sans-serif'; const w = Math.max(w0, g.measureText(line).width), x = side === 'left' ? r[0] + 4 : side === 'right' ? r[2] - 4 - w : (r[0] + r[2] - w) / 2;
    const blur = g.shadowBlur; g.shadowBlur = 0; g.fillStyle = 'rgba(38,22,54,.9)'; g.beginPath(); g.roundRect(x - 9, r[1] - 3, w + 18, r[3] - r[1] + 6, 9); g.fill(); g.strokeStyle = 'rgba(180,154,232,.45)'; g.lineWidth = 1.2; g.stroke(); g.shadowBlur = blur;
  },
  // The login: both of them at the door, and it was not them.
  iris(t, W, H) {
    const g = this.g, k = Math.min(W / 1500, H / 900), f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, '#24163a'); f.addColorStop(.72, '#55376f'); f.addColorStop(1, '#3a2550'); g.fillStyle = f; g.fillRect(0, 0, W, H);
    const at = (x, y, s, d) => { g.save(); g.translate(W / 2 + x * k + this.px * 18 * s, H * .8 + y * k); g.scale(s * k, s * k); d(); g.restore(); };
    g.fillStyle = '#4c3166'; g.beginPath(); g.ellipse(W / 2, H * 1.06, W * .74, H * .34, 0, 0, TAU); g.fill(); g.fillStyle = rgba(MOSS, .9); for (let i = 0; i < 40; i++) { const a = Math.PI + (i + .5) * Math.PI / 40; g.beginPath(); g.ellipse(W / 2 + W * .74 * Math.cos(a), H * 1.06 + H * .34 * Math.sin(a), 34 * k + 22 * k * rnd('i' + i), 12 * k + 9 * k * rnd('j' + i), 0, 0, TAU); g.fill(); }
    MADE.forEach((m, i) => at([-600, -330, 340, 610][i], [-20, -90, -90, -20][i], 1.5, () => m(g, c => mix(c, PLUM, .3), t, .8)));
    for (let i = 0; i < 16; i++) at(-720 + 96 * i, -560 + 26 * Math.sin(i * 1.3), 1.2, () => { rope(g, P('M0-90V-38'), TIN, 1.6); jar(g, 0, 0, 1, JARS[i % 4], t, i); });
    at(-440, 96, 3.1, () => rascal(g, 'claude', C.claude, t, 1, { arms: [2.3, -.5 + .3 * Math.sin(t * 2)], hold: hammer })); at(440, 96, 3.1, () => rascal(g, 'codex', C.codex, t, 4, { arms: [-2.4 + .25 * Math.sin(t * 5), 1] }));
    for (let i = 0; i < 5; i++) at(-250 + 125 * i, 150, .9, () => { g.translate(0, -12 * Math.abs(Math.sin(t * 4 + i))); rascal(g, i % 2 ? 'codex' : 'claude', tone(C[i % 2 ? 'codex' : 'claude'], 1.15), t + i, i, { run: t * 8 + i }); });
  },
};

// What a phone shows, and what is behind the other pages: the cave with its lamps.
function hill(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, f = g.createLinearGradient(0, 0, 0, H); for (const [u, k] of [[0, '#24163a'], [.3, '#4a2f63'], [.31, '#5a3b76'], [1, '#3b2552']]) f.addColorStop(u, k); g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { const x = W * rnd('hx' + i), y = 330 + 680 * rnd('hy' + i), r = 10 + 34 * rnd('hr' + i) * y / H; g.fillStyle = i % 4 ? 'rgba(38,22,54,.26)' : 'rgba(104,156,88,.34)'; g.beginPath(); g.ellipse(x, y, r, r * .5, 0, 0, TAU); g.fill(); }
  if (innerWidth >= 820) return;
  g.lineCap = 'round'; for (let i = 0; i < 40; i++) { g.strokeStyle = i % 3 ? '#3a2550' : '#5b7c4c'; g.lineWidth = 4 + 7 * rnd('w' + i); const x = i * 41 + 20 * rnd('x' + i), l = 60 + 150 * rnd('l' + i); g.beginPath(); g.moveTo(x, -9); g.quadraticCurveTo(x + 12, l * .6, x - 14 + 28 * rnd('q' + i), l); g.stroke(); }
  for (let i = 0; i < 9; i++) jar(g, 440 + i * 92, 300 + 30 * Math.sin(i), 1.5, JARS[i % 4], 1, i);
  for (const [tool, x] of [['claude', 700], ['codex', 910]]) { g.save(); g.translate(x, 960); g.scale(2.1, 2.1); rascal(g, tool, C[tool] || [255, 142, 82], 1, 1, { arms: [2.3, .8] }); g.restore(); }
}
SKINS.rascals = Object.assign(rascals, { sky: hill });

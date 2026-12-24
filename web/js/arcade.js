// Arcade: a map of levels in real pixels. Every machine is an island with a world of its own; Claude is a gnome with a pointed hat
// and a hammer, Codex a square robot on tracks. Everything on the map stands on one coarse grid; only the names are written fine.
// The little pictures live in canvases that the browser keeps in ordinary memory, so none of them can get lost.
import { C } from './themes.js';
import { SKINS, TAU, rgba, hash } from './skins.js';
import { rnd, busy } from './shade.js';

const INK = { k: '#140d2b', w: '#f9f5ff', s: '#bdb8dc', d: '#746da3', e: '#332c5e', o: '#ff9a3d', O: '#d4591c', b: '#8c98ff', B: '#4d55d6', c: '#86ecff', C: '#3aa6d8', p: '#ff8ad0', P: '#bd3f8d', r: '#ff4057', R: '#9c1a3a', g: '#5fdc78', G: '#27955c', h: '#14604a', n: '#b06b41', N: '#6b392e', t: '#ffd3ae', T: '#dc9a72', Y: '#ffe62e', y: '#b98a10', l: '#d9a8ff', L: '#8a4fd0', f: '#ff6a2e' };
const RED = [255, 64, 87];
export const look = {
  bad: RED, blend: 'source-over', wave: { holo: [255, 138, 208], claude: [255, 154, 61], codex: [140, 152, 255], blend: 'source-over' },
  quiet: '#c9c3e6', small: '#d6d0f2', wrong: '#ff9aa8', needs: '#ffe62e', shadow: '#0a0620', names: '#ffffff', says: '#c9c3e6', ui: 'Rubik',
  term: { background: '#0b0720', foreground: '#f3efff', cursor: '#ff8ad0', selectionBackground: '#4a3d96', black: '#1d1642', red: '#ff6b7e', green: '#6fe387', yellow: '#ffe66b', blue: '#93a0ff', magenta: '#ff9ad8', cyan: '#86ecff', white: '#e6e1fa', brightBlack: '#9a92c6', brightRed: '#ff98a5', brightGreen: '#9cf3ae', brightYellow: '#fff3a3', brightBlue: '#b9c1ff', brightMagenta: '#ffc0e8', brightCyan: '#b8f5ff', brightWhite: '#ffffff' },
};

// ---- pictures made of letters ----

const still = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true }), c); return c; };
const from = (rows, swap = {}) => still(Math.max(...rows.map(r => r.length)), rows.length, g => rows.forEach((r, y) => [...r].forEach((q, x) => { const c = swap[q] || INK[q]; if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); } })));
// The same picture without its colors: in five tones of slate, or in one color only.
const pale = (c, tones = ['#171230', '#2c2650', '#4a4472', '#6f6996', '#9d97bd']) => still(c.width, c.height, g => { g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3]) { const v = (d.data[i] * .3 + d.data[i + 1] * .59 + d.data[i + 2] * .11) / 256, q = tones[Math.floor(v * tones.length)]; for (let j = 0; j < 3; j++) d.data[i + j] = parseInt(q.slice(1 + 2 * j, 3 + 2 * j), 16); } g.putImageData(d, 0, 0); });
const lying = c => still(c.height, c.width, g => { g.translate(0, c.width); g.rotate(-Math.PI / 2); g.drawImage(c, 0, 0); });
const mirror = c => still(c.width, c.height, g => { g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0); });

const GNOME = [
  '.......kk......', '......kook.....', '......kooOk....', '.....koooOk....', '....koooooOk...', '...koooooooOk..', '..koooooooooOk.', '..kwwwwwwwwwsk.', '...kttkttkttk..', '...kttkttktTk..', '..kwwtTppTtwsk.', '..kwwwwwwwwwsk.', '.kokwwwwwwwskOk', '.kookwwwwwskOOk', '.kttkkwwwskkttk', '..kkooowsOOOkk.', '....kNNkkNNk...', '....kkkk.kkkk..'];
const ROBOT = [
  '.......c.......', '.......k.......', '..kkkkkkkkkkk..', '.kbbbbbbbbbBBk.', '.kbkkkkkkkkkBk.', '.kbkeeeeeeekBk.', 'kkbkecceccekBkk', 'kBbkecceccekBBk', 'kkbkeeeeeeekBkk', '.kbkkkkkkkkkBk.', '.kBBBBBBBBBBBk.', '..kkkkkkkkkkk..', '.kskbsssssBksk.', '.kskbspgcsBksk.', '.kkkbsssssBkkk.', '..kkkkkkkkkkk..', '.kdekdekdekdek.', '.kkkkkkkkkkkkk.'];
const part = (rows, y, ...lines) => rows.map((r, i) => lines[i - y] ?? r);
const HAMMER = ['kkkkk.', 'ksddk.', 'kkkkk.', '..nk..', '..nk..', '..nk..'], LITTLE = { claude: ['...k...', '..kok..', '.koook.', '.kwwwk.', '.kttTk.', '.kwwwk.', '.koOOk.', '..k.k..'], codex: ['...c...', '.kkkkk.', '.kbbBk.', '.kcecBk', '.kbbBk.', '.kkkkk.', '.kdedk.', '.kkkkk.'] };
const COINS = [['..kkkkk..', '.kYYYYYk.', 'kYYwYYYyk', 'kYwYyYYyk', 'kYwYyYYyk', 'kYwYyYYyk', 'kYYYYYYyk', '.kYYYyyk.', '..kkkkk..'], ['...kkk...', '..kYYyk..', '.kYwYYyk.', '.kYwyYyk.', '.kYwyYyk.', '.kYwyYyk.', '.kYYYYyk.', '..kYYyk..', '...kkk...'], ['....k....', '...kYk...', '...kYk...', '...kYk...', '...kYk...', '...kYk...', '...kYk...', '...kYk...', '....k....']];
const LETTER = ['kkkkkkkkk', 'k##www##k', 'kw##w##wk', 'kwww#wwwk', 'kkkkkkkkk'], LOCK = ['...kkkkkk...', '..kssssssk..', '..kskkkksk..', '..ksk..ksk..', '..ksk..ksk..', 'kkkkkkkkkkkk', 'kpppppppppPk', 'kppppkkpppPk', 'kpppkkkkppPk', 'kppppkkpppPk', 'kppppkkpppPk', 'kpPPPPPPPPPk', 'kkkkkkkkkkkk'];
const HALT = ['...kkkkk...', '..krrrrrk..', '.krrrrrrrk.', 'krrrrrrrrrk', 'krwwwwwwwrk', 'krwwwwwwwrk', 'krrrrrrrrrk', 'krrrrrrrrRk', '.krrrrrrRk.', '..kRRRRRk..', '...kkkkk...'], BOAT = ['.....k......', '.....kwk....', '.....kwwk...', '...kkkwwwk..', '..kpkkwwwwk.', '.kppkkkkkkk.', '..kkkk......', 'kkkkkkkkkkkk', 'kntnnnnnnnNk', '.kNNNNNNNNk.', '..kkkkkkkk..'];
// Letters of three by five.
const ABC = { A: '375755', B: '365656', C: '374447', D: '365556', E: '374647', F: '374644', G: '374557', H: '355755', I: '372227', J: '311157', K: '355655', L: '344447', M: '5hrlhh', N: '49db99', O: '375557', P: '375744', Q: '375571', R: '365655', S: '374717', T: '372222', U: '355557', V: '355552', W: '5hhlrh', X: '355255', Y: '355222', Z: '371247', 0: '375557', 1: '326227', 2: '371747', 3: '371717', 4: '355711', 5: '374717', 6: '374757', 7: '371111', 8: '375757', 9: '375717', '+': '302720', '=': '555555'.replace('5', '3'), '!': '111101', '.': '100001', ' ': '200000' };
const words = new Map();
function word(text, c) {
  const key = text + c; if (words.has(key)) return words.get(key);
  const l = [...text].map(q => ABC[q] || ABC[' ']), w = l.reduce((a, q) => a + +q[0] + 1, -1), s = still(w, 5, g => { let x = 0; g.fillStyle = c; for (const q of l) { const n = +q[0]; for (let y = 0; y < 5; y++) { const v = parseInt(q[y + 1], 32); for (let i = 0; i < n; i++) if (v >> n - 1 - i & 1) g.fillRect(x + i, y, 1, 1); } x += n + 1; } });
  words.set(key, s); return s;
}

// ---- the islands ----

const WORLDS = [
  { a: '#74d46c', b: '#5fc263', lip: '#b4f08c', low: '#3c9a58', cliff: ['#b06b41', '#8a4c33', '#5d3029'], dots: ['#b4f08c', '#f9f5ff', '#ff8ad0'] },        // meadow
  { a: '#f3f7ff', b: '#dbe6fd', lip: '#ffffff', low: '#a9bdec', cliff: ['#8399d2', '#5f74b3', '#41528c'], dots: ['#b9caf3', '#ffffff', '#b9caf3'] },        // snow
  { a: '#f3c8a0', b: '#e6b58c', lip: '#ffe3c6', low: '#c08463', cliff: ['#c9805a', '#a26047', '#6f3f3a'], dots: ['#c99270', '#ffe3c6', '#5fbf73'] },        // desert
  { a: '#665470', b: '#574662', lip: '#8d7a98', low: '#3a2c45', cliff: ['#47364f', '#33253c', '#211729'], dots: ['#ff6a2e', '#8d7a98', '#3a2c45'] },        // fire
  { a: '#a6aed0', b: '#949cc0', lip: '#d4daf0', low: '#69719a', cliff: ['#626b94', '#4b5279', '#333859'], dots: ['#69719a', '#d4daf0', '#69719a'] },        // steel
  { a: '#c08aea', b: '#ae76dc', lip: '#e6c2ff', low: '#7c49b4', cliff: ['#7446aa', '#573484', '#3a225e'], dots: ['#86ecff', '#e6c2ff', '#7c49b4'] },        // crystal
  { a: '#46b081', b: '#3a9c73', lip: '#7fdcaa', low: '#236b56', cliff: ['#86583f', '#623d35', '#42272b'], dots: ['#7fdcaa', '#236b56', '#ff8ad0'] },        // forest
];
const MX = 42, MY = 46, HW = 39, HD = 25, TALL = 11, edge = x => Math.round(HD * (1 - Math.abs(x / (HW + .5)) ** 3.4) ** (1 / 3.4)), side = y => Math.round(HW * (1 - Math.abs(y / (HD + .5)) ** 3.4) ** (1 / 3.4));
const box = (r, x, y, w, h, [a, b, c]) => { r(x - 1, y - 1, w + 2, h + 2, INK.k); r(x, y, w, h, b); r(x, y, Math.max(1, Math.round(w * .28)), h, a); r(x + w - Math.max(1, Math.round(w * .28)), y, Math.max(1, Math.round(w * .28)), h, c); };
const roof = (r, x, y, w, h, [a, b]) => { for (let i = 0; i < h; i++) { const v = Math.max(1, Math.round(w * (i + 1) / h)), l = x + Math.floor((w - v) / 2); r(l - 1, y + i, v + 2, 1, INK.k); r(l, y + i, v, 1, b); r(l, y + i, Math.ceil(v * .5), 1, a); } r(x - 1, y + h, w + 2, 1, INK.k); };
const pine = (r, x, y, snow) => { r(x - 1, y - 3, 3, 4, INK.k); r(x, y - 3, 1, 3, INK.N); for (const [d, w] of [[13, 5], [9, 7], [5, 9]]) roof(r, x - (w >> 1), y - d - 2, w, 5, snow ? ['#f9f5ff', '#4c9a86'] : [INK.g, INK.G]); };
const BUILT = [
  r => {                                                             // a keep with two towers
    box(r, -9, -19, 18, 18, ['#dcd8f2', '#a9a3cd', '#746da3']); for (let i = 0; i < 4; i++) { r(-10 + i * 5, -23, 4, 4, INK.k); r(-9 + i * 5, -22, 2, 3, '#dcd8f2'); }
    for (const x of [-17, 11]) { box(r, x, -24, 6, 24, ['#dcd8f2', '#a9a3cd', '#746da3']); roof(r, x - 2, -34, 10, 9, [INK.p, INK.P]); r(x + 2, -18, 2, 4, INK.k); }
    r(-4, -9, 8, 9, INK.k); r(-3, -8, 6, 8, INK.N); r(-3, -8, 2, 8, INK.n); r(1, -4, 1, 1, INK.w); for (const x of [-6, 4]) { r(x, -16, 2, 3, INK.k); }
  },
  r => { pine(r, -20, -3, true); pine(r, 19, -5, true); pine(r, 25, 0, true); box(r, -9, -12, 18, 12, [INK.n, '#8f5237', INK.N]); for (let i = 0; i < 3; i++) r(-9, -9 + i * 4, 18, 1, INK.N); box(r, 5, -26, 4, 8, ['#8399d2', '#5f74b3', '#41528c']); roof(r, -13, -22, 26, 10, ['#ffffff', '#cfdcfb']); r(-3, -8, 6, 8, INK.k); r(-2, -7, 4, 7, INK.N); r(4, -8, 4, 4, INK.k); r(5, -7, 2, 2, INK.t); },
  r => { for (let i = 0; i < 26; i++) { const v = 2 + i * 1.5 | 0; r(-v / 2 - 1 | 0, -28 + i, v + 2, 1, INK.k); r(-v / 2 | 0, -28 + i, v, 1, i % 5 === 4 ? '#c98f66' : '#f7cda6'); r(1, -28 + i, v / 2 | 0, 1, i % 5 === 4 ? '#8f5540' : '#b87854'); } r(-21, -2, 42, 1, INK.k); r(-4, -10, 7, 8, INK.k); r(-3, -9, 5, 1, '#8f5540');
    for (const [x, y] of [[-26, 2], [26, 0]]) { for (let i = 0; i < 11; i++) { r(x + (i > 6 ? 1 : 0) - 1, y - i, 4, 1, INK.k); r(x + (i > 6 ? 1 : 0), y - i, 2, 1, i % 3 ? INK.n : INK.N); } for (const [a, b, w] of [[-6, -13, 7], [2, -13, 7], [-4, -16, 6], [1, -16, 6], [-7, -11, 3], [8, -11, 3]]) { r(x + a - 1, y + b - 1, w + 2, 4, INK.k); } for (const [a, b, w] of [[-6, -13, 7], [2, -13, 7], [-4, -16, 6], [1, -16, 6], [-7, -11, 3], [8, -11, 3]]) { r(x + a, y + b, w, 2, INK.G); r(x + a, y + b, w, 1, INK.g); } } },
  r => { for (let i = 0; i < 25; i++) { const v = 13 + i * 1.25 | 0; r(-v / 2 - 1 | 0, -26 + i, v + 2, 1, INK.k); r(-v / 2 | 0, -26 + i, v, 1, '#6d5876'); r(-v / 2 | 0, -26 + i, Math.max(2, v * .3 | 0), 1, '#8d7a98'); r(v / 6 | 0, -26 + i, v / 3 | 0, 1, '#46344f'); } r(-6, -27, 12, 3, INK.k); r(-5, -26, 10, 2, INK.f); for (const [x, h] of [[-4, 12], [0, 18], [3, 8]]) { r(x, -25, 2, h, INK.f); r(x, -25, 1, h - 3, '#ffb27a'); } for (const [x, y] of [[-24, 0], [24, -3]]) { r(x - 3, y - 3, 7, 4, INK.k); r(x - 2, y - 2, 5, 2, '#8d7a98'); } },
  r => { box(r, 6, -33, 5, 20, ['#d4daf0', '#949cc0', '#626b94']); r(6, -30, 5, 2, INK.p); box(r, -15, -15, 30, 14, ['#d4daf0', '#949cc0', '#626b94']); for (let i = 0; i < 3; i++) { roof(r, -15 + i * 10, -21, 10, 6, ['#86ecff', '#3aa6d8']); } for (let i = 0; i < 4; i++) { r(-13 + i * 7, -11, 5, 4, INK.k); r(-12 + i * 7, -10, 3, 2, INK.c); } r(-4, -6, 8, 6, INK.k); r(-3, -5, 6, 5, '#4b5279'); for (const x of [-25, 21]) { box(r, x, -8, 6, 8, [INK.p, INK.P, '#7a2560']); r(x, -5, 6, 1, INK.k); } },
  r => { for (const [x, h, w, a, b] of [[-13, 18, 7, '#b8f5ff', '#3aa6d8'], [9, 21, 7, '#ffc0e8', '#bd3f8d'], [-3, 31, 9, '#e6fbff', '#5fc6ee'], [17, 11, 5, '#b8f5ff', '#3aa6d8'], [-21, 10, 5, '#ffc0e8', '#bd3f8d']]) { for (let i = 0; i < h; i++) { const v = Math.min(w, 1 + i); r(x + (w - v >> 1) - 1, -h + i, v + 2, 1, INK.k); r(x + (w - v >> 1), -h + i, v, 1, b); r(x + (w - v >> 1), -h + i, Math.ceil(v * .45), 1, a); } r(x, 0, w, 1, INK.k); } },
  r => { r(-6, -18, 12, 18, INK.k); r(-5, -18, 10, 18, INK.n); r(1, -18, 4, 18, INK.N); r(-9, -2, 5, 3, INK.k); r(-8, -2, 4, 2, INK.n); r(4, -2, 6, 3, INK.k); r(4, -2, 5, 2, INK.N); r(-3, -7, 6, 7, INK.k); r(-2, -6, 4, 6, INK.p); for (const [x, y, q] of [[0, -28, 10], [-11, -22, 8], [11, -22, 8], [-5, -20, 7], [6, -19, 7]]) for (let i = -q; i <= q; i++) { const v = Math.round(Math.sqrt(q * q - i * i) * 1.15); r(x - v - 1, y + Math.round(i * .78), 2 * v + 2, 1, INK.k); } for (const [x, y, q] of [[0, -28, 9], [-11, -22, 7], [11, -22, 7], [-5, -20, 6], [6, -19, 6]]) for (let i = -q; i <= q; i++) { const v = Math.round(Math.sqrt(q * q - i * i) * 1.15); r(x - v, y + Math.round(i * .78), 2 * v, 1, '#27955c'); r(x - v, y + Math.round(i * .78), Math.round(v * .9), 1, i < q * .2 ? '#5fdc78' : '#3bb869'); } r(-3, -15, 5, 4, INK.k); r(-2, -14, 3, 2, INK.t); },
];
function island(n, foam) {
  const W = WORLDS[n], id = 'isle' + n;
  return still(2 * MX, MY + HD + TALL + 6, g => {
    const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(MX + x, MY + y, w, h); };
    for (let x = -HW - 2; x <= HW + 2; x++) {                              // the dark water around it, and the line of foam
      const e = Math.abs(x) <= HW ? edge(x) : -4; r(x, e + TALL, 1, 4 - (x & 1), '#120d3a'); if (Math.abs(x) <= HW) { r(x, e + TALL, 1, 1, (x + foam * 2 + 90) % 5 < 3 ? '#e6fbff' : '#86b8f0'); if ((x + foam * 3 + 90) % 11 < 4) r(x, e + TALL + 2, 1, 1, '#5f7fd0'); }
    }
    for (let x = -HW; x <= HW; x++) {
      const e = edge(x), z = x < -HW * .45 ? 0 : x < HW * .5 ? 1 : 2, light = W.cliff[z], dark = W.cliff[Math.min(2, z + 1)];
      for (let y = 0; y < TALL; y++) r(x, e + y, 1, 1, y % 4 === 3 || (x + (y >> 2) * 3 + 90) % 7 === 0 ? dark : light);
      r(x, e + TALL - 1, 1, 1, INK.k); if (Math.abs(x) === HW) r(x, -4, 1, e + 4 + TALL, INK.k);
    }
    for (let y = -HD; y <= HD; y++) { const v = side(y); r(-v - 1, y, 1, 1, INK.k); r(v + 1, y, 1, 1, INK.k); for (let x = -v; x <= v; x++) r(x, y, 1, 1, (Math.floor((x + 96) / 8) + Math.floor((y + 96) / 6)) % 2 ? W.a : W.b); }
    for (let x = -HW; x <= HW; x++) { const e = edge(x), l = [3, 2, 4, 3, 2, 5, 3][(x + 98) % 7]; r(x, -e - 1, 1, 1, INK.k); r(x, -e, 1, 1, W.lip); r(x, e - 1, 1, 1, W.lip); r(x, e, 1, l - 1, W.low); r(x, e + l - 1, 1, 1, INK.k); }
    for (let i = 0; i < 26; i++) { const x = Math.round((rnd(id + i) - .5) * 68), y = Math.round((rnd(id + 'y' + i) - .3) * 34), c = W.dots[i % 3]; if (Math.abs(y) > edge(x) - 4) continue; if (n === 4) { r(x, y, 2, 1, c); continue; } r(x, y, 1, 1, c); r(x + 2, y, 1, 1, c); r(x + 1, y + 1, 1, 1, i % 3 ? W.low : c); }
    g.save(); g.translate(0, -5); BUILT[n](r); g.restore();
  });
}

// Everything small, made once, when the theme is worn for the first time.
let kept;
function make() {
  const swap = { claude: { '#': INK.O }, codex: { '#': INK.B } }, shut = part(GNOME, 8, '...ktttttttTk..', '...kkktktkktk..'), off = part(ROBOT, 6, 'kkbkeeeeeeekBkk', 'kBbkddkkkddkBBk'.replace('kkk', 'eee')), pic = rows => { const c = from(rows); return { c, m: mirror(c) }; };
  const step = part(GNOME, 16, '...kNNk.kNNk...', '...kkkk.kkkk...'), look_ = part(ROBOT, 6, 'kkbkeecceccBBkk'.replace('BB', 'kB'), 'kBbkeecceccBBBk'.replace('BBB', 'kBB')), roll = part(look_, 16, '.kedkedkedkedk.');
  const all = { claude: { idle: pic(GNOME), work: pic(step), shut: pic(shut) }, codex: { idle: pic(ROBOT), work: pic(roll), shut: pic(part(off, 0, '.......d.......')) } };
  for (const q of Object.values(all)) { q.gray = { c: pale(q.shut.c), m: pale(q.shut.m) }; q.down = lying(pale(q.shut.c, ['#2a2350', '#5a5388', '#8a83b4', '#b5aed6', '#dcd7f2'])); }
  return { ...all, hammer: from(HAMMER), hammerM: mirror(from(HAMMER)), little: { claude: from(LITTLE.claude), codex: from(LITTLE.codex) }, coins: COINS.map(q => from(q)), letter: { claude: from(LETTER, swap.claude), codex: from(LETTER, swap.codex) }, lock: from(LOCK), halt: from(HALT), boat: from(BOAT), boatM: mirror(from(BOAT)), isles: new Map() };
}
const pics = () => kept ||= make();
function isle(n, frame) { const k = pics().isles, key = n + '/' + frame; if (!k.has(key)) k.set(key, frame === 'gray' ? pale(island(n, 0), ['#171230', '#241e46', '#342d5c', '#474070', '#5d5688']) : island(n, frame)); return k.get(key); }

// ---- drawing on the grid: x and y count big pixels ----

let P = 3, U = 6;                                                // how large a big pixel is on the screen, and in the space of the map
const PITCH = .95;
const grid = e => [Math.round(e[0] / P), Math.round(e[1] / P)];
const put = (g, c, x, y, a = 1) => { g.imageSmoothingEnabled = false; if (a !== 1) g.globalAlpha = a; g.drawImage(c, x * P, y * P, c.width * P, c.height * P); if (a !== 1) g.globalAlpha = 1; };
const dot = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * P, y * P, w * P, h * P); };
const mid = (g, c, x, y, a) => put(g, c, x - (c.width >> 1), y - (c.height >> 1), a);
// A line in steps, as a machine from then would draw it.
function steps(g, a, b, c, w = 1, gap = 0, shift = 0) {
  const [x0, y0] = grid(a), [x1, y1] = grid(b), n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); g.fillStyle = c;
  for (let i = 0; i <= n; i++) if (!gap || (i + shift) % gap < gap / 2) g.fillRect(Math.round(x0 + (x1 - x0) * i / n) * P, Math.round(y0 + (y1 - y0) * i / n) * P, w * P, w * P);
}
function plate(g, x, y, w, h, line, back = '#140d2b') { dot(g, x + 1, y, w - 2, h, line); dot(g, x, y + 1, w, h - 2, line); dot(g, x + 1, y + 1, w - 2, h - 2, back); }
// A small word in a frame, with a point below it: what somebody has to say.
function bubble(g, x, y, text, c, line = c, turned = false, aside = 0) { const s = word(text, turned ? INK.k : c), w = s.width + 6, l = x - (w >> 1) + aside; plate(g, l, y - 10, w, 11, line, turned ? c : '#140d2b'); dot(g, x - 1, y + 1, 3, 1, line); dot(g, x, y + 2, 1, 1, line); put(g, s, l + 3, y - 7); return [l * P - 6, (y - 10) * P - 6, (l + w) * P + 6, (y + 13) * P]; }
const over = (g, x, y) => { const at = bubble(g, x, y, 'OVER', INK.r); const s = word('GAME', INK.r), l = x - (s.width >> 1) - 3; dot(g, l + 1, y - 16, s.width + 4, 1, INK.r); dot(g, l, y - 15, s.width + 6, 7, INK.r); dot(g, l + 1, y - 15, s.width + 4, 7, INK.k); put(g, s, l + 3, y - 13); at[1] -= 6 * P; return at; };
const shade = (g, x, y, w) => { g.fillStyle = 'rgba(16,8,40,.36)'; g.fillRect((x - w) * P, (y - 1) * P, (2 * w + 1) * P, 2 * P); g.fillRect((x - w + 2) * P, (y - 2) * P, (2 * w - 3) * P, 4 * P); };

const lots = new Map();                                         // which world is where: the first machine gets the first one, and so on
const LIVE = [
  (g, x, y, f) => { for (const s of [-14, 14]) { dot(g, x + s, y - 45, 1, 6, INK.k); dot(g, x + s + 1, y - 45 + f % 2, 4, 2, INK.p); dot(g, x + s + 5, y - 45 + (f + 1) % 2, 2, 2, INK.P); } },
  (g, x, y, f, t) => puffs(g, x + 7, y - 33, t, ['#dbe6fd', '#a9bdec']),
  (g, x, y, f) => { if (f % 4 < 2) { dot(g, x - 1, y - 14, 3, 1, INK.c); dot(g, x, y - 15, 1, 3, INK.c); } },
  (g, x, y, f, t) => { dot(g, x - 5, y - 31, 10, 2, f % 2 ? '#ffb27a' : INK.f); for (let i = 0; i < 6; i++) { const u = (t * .7 + i / 6) % 1, a = (i - 2.5) * 5; dot(g, Math.round(x + a * u), Math.round(y - 32 - 26 * u + 34 * u * u), u < .5 ? 2 : 1, u < .5 ? 2 : 1, i % 2 ? INK.f : '#ffb27a'); } },
  (g, x, y, f, t) => puffs(g, x + 8, y - 40, t, ['#8d86b8', '#5b5488']),
  (g, x, y, f) => { const [a, b] = [[0, -34], [12, -22], [-10, -18], [1, -20]][Math.floor(f / 2) % 4]; dot(g, x + a - 1, y + b, 3, 1, INK.w); dot(g, x + a, y + b - 1, 1, 3, INK.w); },
  (g, x, y, f, t) => { for (let i = 0; i < 4; i++) { const u = (t * .16 + i / 4) % 1; dot(g, Math.round(x - 14 + i * 9 + 3 * Math.sin(u * 9 + i)), Math.round(y - 26 + 26 * u), 2, 1, i % 2 ? INK.p : INK.g); } },
];
function puffs(g, x, y, t, [a, b]) { for (let i = 0; i < 4; i++) { const u = (t * .22 + i / 4) % 1, s = 3 + Math.floor(u * 5), q = Math.round(x + 9 * u * u + 2 * Math.sin(u * 6)), r = Math.round(y - 22 * u); if (u > .9) continue; dot(g, q - (s >> 1), r - (s >> 1) + 1, s, s - 1, b); dot(g, q - (s >> 1) + 1, r - (s >> 1), s - 2, s - 1, a); } }

const arcade = {
  // The map lies still and is seen from straight ahead, so that nothing falls between two pixels.
  ground(t) {
    const g = this.g, k0 = this.F / this.far; P = k0 < .42 ? 2 : k0 < .63 ? 3 : k0 < 1 ? 4 : 5; const k = Math.max(.18 * P, Math.min(k0, .225 * P)); U = P / k;
    this.sy = 0; this.cy = 1; this.sp = Math.sin(PITCH); this.cp = Math.cos(PITCH); this.far *= 60; this.F = k * this.far;
    this.cx = (Math.round(this.cx / P) - Math.round(this.px * 10)) * P; this.cY = (Math.round(this.cY / P) - Math.round(this.py * 8) - 3) * P; this.away = new Set(); this.sold = []; this.keep = [];
    const [X, Y] = grid([this.cx, this.cY]), W = Math.ceil(innerWidth / P), H = Math.ceil(innerHeight / P), f = Math.floor(t * 2);
    for (let i = 0; i < 70; i++) {                                        // waves
      const s = 'w' + i, x = Math.floor(rnd(s) * W), y = Math.floor(rnd(s + 'y') * H), q = (f + i) % 6; if (q > 3) continue;
      const c = q === 1 || q === 2 ? '#6f8ae6' : '#4055b4'; dot(g, x, y + 1, 2, 1, c); dot(g, x + 2, y, 3, 1, c); dot(g, x + 5, y + 1, 2, 1, c);
    }
    const u = (t * .012 + .3) % 2, back = u > 1, x = Math.round(X + (back ? 2 - u : u) * 150 - 75), y = Math.round(Y - 10 + 5 * Math.sin(t * .12)); put(g, back ? pics().boatM : pics().boat, x, y + (f >> 1) % 2); dot(g, x - (back ? -10 : 5), y + 10, 5, 1, '#e6fbff');
  },
  // Planks from island to island. A light runs over them; where nobody answers, the middle has sunk.
  road(a, b, up, t) {
    const g = this.g, [x0, y0] = grid(this.pr(a.x, 0, a.z)), [x1, y1] = grid(this.pr(b.x, 0, b.z)), d = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(d / 5), f = Math.floor(t * 7);
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = Math.round(x0 + (x1 - x0) * u), y = Math.round(y0 + (y1 - y0) * u) + 7, off = Math.abs(u - .5) < .12; if (!up && off && i % 2) continue;
      const s = !up && off ? 2 : 0, on = up && (i + 400 - f) % 9 === 0; dot(g, x - 3, y - 1 + s, 7, 5, '#120d3a'); dot(g, x - 2, y - 1 + s, 5, 3, up ? on ? INK.w : INK.n : INK.d); dot(g, x - 2, y + 2 + s, 5, 1, up ? on ? INK.p : INK.N : INK.e); if (on) { dot(g, x - 3, y, 1, 1, INK.p); dot(g, x + 3, y, 1, 1, INK.p); }
    }
    if (!up) { const x = Math.round((x0 + x1) / 2), y = Math.round((y0 + y1) / 2) + 5 + (Math.floor(t * 1.5) % 2); for (let i = -3; i <= 3; i++) for (const q of [i, -i]) { dot(g, x + i - 1, y + q - 1, 3, 3, INK.k); } for (let i = -3; i <= 3; i++) for (const q of [i, -i]) dot(g, x + i, y + q, 1, 1, INK.r); }
  },
  platform(m, machine, list, t) {
    const g = this.g, [x, y] = grid(this.pr(m.x, 0, m.z)), f = Math.floor(t * 3); if (!lots.has(machine.id)) lots.set(machine.id, lots.size % WORLDS.length); const n = lots.get(machine.id);
    if (!machine.up) { this.away.add(machine.id); put(g, isle(n, 'gray'), x - MX, y - MY); for (let i = 0; i < 26; i++) { const q = 'n' + i + f; dot(g, Math.round(x + (rnd(q) - .5) * 64), Math.round(y + (rnd(q + 'y') - .5) * 38), 2 + (i % 3), 1, i % 2 ? '#8a83b4' : '#171230'); } mid(g, pics().lock, x, y - 16); return; }
    put(g, isle(n, f >> 1 & 1), x - MX, y - MY); LIVE[n](g, x, y - 5, f, t);
  },
  // The house stands at the back of the island, the agents in front of it.
  place(s, m, i, n, t) {
    const inner = n > 6 && i % 3 === 1, out = n > 6 ? i - Math.floor((i + 1) / 3) : i, many = n > 6 ? n - Math.floor((n + 1) / 3) : n, few = Math.floor((n + 1) / 3), from = Math.PI - .5, wide = Math.PI + 1;
    const want = inner ? Math.PI + (Math.floor(i / 3) + .5) / few * Math.PI : from + (out + .5) / many * wide; let a = this.turn.get(s.key); a = a === undefined || Math.abs(want - a) > 7 ? want : a + (want - a) * .1; this.turn.set(s.key, a);
    (this.side ||= new Map()).set(s.key, Math.abs(Math.cos(a)) < .3 ? 0 : -Math.sign(Math.cos(a)));                       // what it says leans towards the middle of its island
    const r = U * (inner ? 12 : 28.5); return [m.x + r * Math.cos(a), 9 * U / Math.cos(PITCH), m.z + r * .6 * Math.sin(a) - U];
  },
  agent(s, p, e, t) {
    const g = this.g, all = pics(), me = all[s.tool] || all.codex, [x, y] = grid(e), foot = y + 9, w = hash(s.key), f = Math.floor(t * 5 + w * 8), away = this.away.has(s.machine), on = busy(s) && !away, down = s.state === 'failed', asks = s.state === 'asks' && !away, left = p[0] > 0, claude = s.tool === 'claude';
    shade(g, x, foot, down ? 9 : 7);
    if (asks) { const q = 10 + f % 4 / 2 | 0, c = INK.Y; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { dot(g, x + a * q - (a > 0 ? 3 : 0), foot + b * 4, 4, 1, c); dot(g, x + a * q, foot + b * 4 - (b > 0 ? 2 : 0), 1, 3, c); } }
    if (down) { put(g, me.down, x - 9, foot - 13); this.keep.push(P > 2 ? over(g, x, y - 9) : bubble(g, x, y - 9, 'KO', INK.r)); }
    else {
      const hit = on && claude && f % 4 < 2, up = on && f % 2 ? 1 : 0, pose = away ? me.gray : on ? f % 4 < 2 ? me.idle : me.work : asks ? me.idle : me.shut, X = x - 7, Y = y - 9 - (on && !hit ? up : 0) - (asks && f % 6 < 2 ? 2 : 0);
      if (s.quiet && !asks && !on && !away) put(g, (left ? me.gray.m : me.gray.c), X, Y); else put(g, left ? pose.m : pose.c, X, Y);
      if (on && claude) {                                                 // the hammer goes up and comes down
        const d = left ? -1 : 1, hx = x + d * 9 - 2; if (hit) { put(g, left ? all.hammerM : all.hammer, hx, y + 1); for (const [a, b] of [[-3, -2], [4, -3], [6, 1], [-4, 2]]) dot(g, hx + 2 + a, y + 7 + b, 1, 1, f % 2 ? INK.w : INK.o); } else put(g, left ? all.hammerM : all.hammer, hx, y - 8);
      }
      if (on && !claude) for (let i = 0; i < 3; i++) { const u = (t * .8 + i / 3 + w) % 1; dot(g, x + [-6, 1, 6][i], Math.round(y - 11 - 9 * u), 1 + (i + f) % 2, 2, u < .7 ? INK.c : INK.C); }                // bits
      if (!on && !asks && !away) { const u = (t * .3 + w) % 1; for (const v of [u, (u + .5) % 1]) put(g, word('Z', v < .75 ? INK.w : INK.s), Math.round(x + 7 + 5 * v), Math.round(y - 9 - 8 * v)); }
      const full = s.window_size || (s.context > 200000 || /fable|opus-5|sonnet-5/.test(s.model || '') ? 1000000 : 200000), used = Math.min(1, (s.context || 0) / full) || 0;              // energy: how much room is left in its context
      if (s.context && !away) { const l = Math.max(1, Math.round(11 * (1 - used))); dot(g, x - 7, foot + 3, 15, 4, INK.k); dot(g, x - 6, foot + 4, 13, 2, INK.e); dot(g, x - 6, foot + 4, l + 2, 2, used > .85 ? INK.r : used > .6 ? INK.p : INK.g); dot(g, x - 6, foot + 4, l + 2, 1, used > .85 ? '#ff98a5' : used > .6 ? '#ffc0e8' : '#b4f5bd'); }
      const n = away ? 0 : Math.min(12, s.helpers.length); for (let i = 0; i < n; i++) { const a = t * .9 + i * TAU / n, h = all.little[s.tool]; mid(g, h, Math.round(x + 13 * Math.cos(a)), Math.round(foot - 3 + 6 * Math.sin(a)) - (f + i) % 2); }
    }
    if (asks) { const say = () => { mid(g, all.coins[[0, 1, 2, 1][Math.floor(t * 6 + w * 4) % 4]], x, y - 15 - (f % 4 < 2 ? 1 : 0)); return bubble(g, x, y - 24, 'INSERT COIN', INK.Y, INK.Y, Math.floor(t * 1.6) % 2 === 1, 13 * (this.side?.get(s.key) || 0)); }; this.keep.push(say()); this.sold.push(say); }                                  // said once more when all others stand there, so that nobody hides it
  },
  // What patrol found, in one word above its head; a question has its coin already.
  stuck(p, e, kind, t) {
    const g = this.g, [x, y] = grid(e), foot = y + 9, f = Math.floor(t * 5);
    if (kind === 'waits') return;
    if (kind === 'circles') {
      for (const o of [0, Math.PI]) { for (let i = 0; i < 13; i++) { const a = t * 1.6 + o + i * .18; dot(g, Math.round(x + 14 * Math.cos(a)) - 1, Math.round(foot + 7 * Math.sin(a)) - 1, i > 9 ? 3 : 2, i > 9 ? 3 : 2, i < 3 ? INK.R : INK.r); } const a = t * 1.6 + o + 13 * .18, X = Math.round(x + 14 * Math.cos(a)), Y = Math.round(foot + 7 * Math.sin(a)); dot(g, X - 2, Y - 2, 5, 5, INK.r); dot(g, X - 1, Y - 1, 3, 3, INK.w); }
      return;
    }
    if (kind === 'stopped') return mid(g, pics().halt, x, y - 16 - (f % 6 < 3 ? 1 : 0));
    bubble(g, x, y - 12, { silent: '...', left: '=', crowd: '2P', full: 'LOW' }[kind] || '!', INK.w, INK.s);
  },
  trail(w, t) {
    const g = this.g, n = 26, c = w.flags ? INK.Y : INK.p; for (let i = 1; i <= n * w.far; i++) { const [x, z] = w.at(i / n), [X, Y] = grid(this.pr(x, 0, z)), lit = !w.flags && Math.abs((t * .5 % 1) * n * w.far - i) < 1.2; dot(g, X - 1, Y, 3, 2, INK.k); dot(g, X - 1, Y - 1, 2, 2, lit ? INK.w : c); }
    for (let i = 1; i <= w.flags; i++) { const [x, z] = w.at(.3 + .7 * i / w.flags); arcade.flag.call(this, x, z, i === w.flags ? 76 : 50, t + i, i === w.flags); }
  },
  flag(x, z, high, t, last) { const g = this.g, [X, Y] = grid(this.pr(x, 0, z)), h = last ? 17 : 12, w = last ? 9 : 7, f = Math.floor(t * 4) % 2; dot(g, X - 2, Y, 5, 2, INK.k); dot(g, X - 1, Y - h, 3, h, INK.k); dot(g, X, Y - h, 1, h, INK.w); dot(g, X + 1, Y - h - 1, w + 1, 7, INK.k); dot(g, X + 1, Y - h, w >> 1, 5, INK.Y); dot(g, X + 1 + (w >> 1), Y - h + f, w - (w >> 1), 5, INK.Y); dot(g, X + 1, Y - h + 4, w >> 1, 1, INK.y); },
  pipe(pts, fresh) { const g = this.g; pts.forEach((p, i) => { if (i % 2) return; const [x, y] = grid(p); dot(g, x, y + 1, 2, 2, INK.k); dot(g, x, y, 2, 2, fresh === 1 ? INK.w : INK.d); }); },
  // A message is a letter with wings.
  carry(e, was, c) { const g = this.g, all = pics(), [x, y] = grid(e), up = Math.floor(performance.now() / 130) % 2, claude = c === C.claude; for (const s of [-1, 1]) { dot(g, x + s * 5 - 2, y - (up ? 5 : 1), 5, 4, INK.k); dot(g, x + s * 5 - 1, y - (up ? 4 : 0), 3, 2, INK.w); } mid(g, all.letter[claude ? 'claude' : 'codex'], x, y); },
  // The lines of a drag and of two agents in one file, in steps as well.
  glow(pts, c, a) { for (let i = 1; i < pts.length; i++) { steps(this.g, [pts[i - 1][0], pts[i - 1][1] + P], [pts[i][0], pts[i][1] + P], INK.k, 2); steps(this.g, pts[i - 1], pts[i], rgba(c, Math.max(.7, a)), 2); } },
  orb(x, y, r, c) { const g = this.g, [X, Y] = grid([x, y]); if (r < 40) { dot(g, X - 1, Y - 2, 3, 5, INK.k); dot(g, X - 2, Y - 1, 5, 3, INK.k); dot(g, X - 1, Y - 1, 3, 3, rgba(c, 1)); return; } for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { dot(g, X + a * 13 - (a > 0 ? 4 : 0), Y + b * 13, 5, 1, rgba(c, 1)); dot(g, X + a * 13, Y + b * 13 - (b > 0 ? 4 : 0), 1, 5, rgba(c, 1)); } },
  // It never covers a question or the end of a game: then it goes somewhere else.
  tag(r, side, title, line, x, y, must) {
    const g = this.g; g.font = `600 15px ${C.ui}, sans-serif`; let w = g.measureText(title).width; g.font = `500 13px ${C.ui}, sans-serif`; w = Math.max(w, g.measureText(line).width);
    const x0 = side === 'left' ? x : side === 'right' ? x - w : x - w / 2; if (!must && this.keep.some(k => x0 - 6 < k[2] && x0 + w + 6 > k[0] && y - 17 < k[3] && y + 25 > k[1])) return false;
    const X = Math.floor(x0 / P) - 2, W = Math.ceil(w / P) + 4, Y = Math.round((y - 17) / P), H = Math.ceil(42 / P); g.shadowBlur = 0; dot(g, X + 1, Y, W - 2, H, 'rgba(15,9,40,.82)'); dot(g, X, Y + 1, 1, H - 2, 'rgba(15,9,40,.82)'); dot(g, X + W - 1, Y + 1, 1, H - 2, 'rgba(15,9,40,.82)');
  },
  sign(x, y, w, up) {
    const g = this.g; g.shadowBlur = 0; for (const say of this.sold.splice(0)) say(); const W = Math.ceil(2 * w / P) + 4, H = Math.ceil(48 / P) + 2, X = Math.round(x / P - W / 2), Y = Math.floor(y / P) - 1;
    dot(g, X + 1, Y + 2, W, H, 'rgba(10,6,32,.6)'); plate(g, X, Y, W, H, up ? INK.w : INK.d, '#1b1440'); dot(g, X + 1, Y + H - 2, W - 2, 1, up ? '#4a3d96' : '#2a2348');
  },
  // Login: a cabinet in a dark hall. What you type stands on its screen.
  iris(t, W, H) {
    const g = this.g; P = W > 900 ? 4 : 3; const all = pics(), w = Math.ceil(W / P), h = Math.ceil(H / P), x = Math.round(w / 2), y = Math.round(h / 2), f = Math.floor(t * 4), half = 66;
    dot(g, 0, 0, w, h, '#14103c'); for (let i = 0; i < w; i += 16) dot(g, i, 0, 1, h, '#1b1550'); for (let i = 0; i < 9; i++) { const v = Math.floor(rnd('s' + i) * w); dot(g, v, 10 + (i % 3) * 7, 9, 5, '#1f1960'); dot(g, v + 1, 11 + (i % 3) * 7, 7, 3, (f + i) % 5 ? '#5a2a6e' : '#8a3a86'); }
    dot(g, 0, Math.floor(h * .72), w, h, '#171040'); for (let j = 0; j < h; j++) if (j > h * .72) for (let i = (j >> 2) % 2 * 6; i < w; i += 12) { const q = (i / 12 + (j >> 2)) % 3 | 0; if (j % 4 === 0) { dot(g, i, j, 4, 2, ['#3b2a7a', '#5a2a6e', '#26407e'][q]); dot(g, i + 1, j + 2, 2, 1, ['#2a1d5c', '#421d53', '#1b2f60'][q]); } }
    dot(g, 0, Math.floor(h * .72), w, 1, '#4a3d96');
    for (const d of [-3, 3, -2, 2, -1, 1]) cabinet(g, x + d * (Math.abs(d) === 1 ? 104 : Math.abs(d) === 2 ? 84 : 80), Math.floor(h * .72) + 14 - Math.abs(d) * 4, d, t, all);
    // the big one
    const top = y - 98, low = h + 2, body = ['#5a2f9e', '#7a44cc', '#3a1d72']; dot(g, x - half - 10, top - 1, 2 * half + 20, low - top, INK.k); dot(g, x - half - 9, top, 2 * half + 18, low - top, body[1]); dot(g, x - half - 9, top, 5, low - top, '#a06cf0'); dot(g, x + half + 4, top, 5, low - top, body[2]);
    plate(g, x - half, top + 4, 2 * half, 26, INK.k, '#2b1a66'); for (let i = 0; i < 2 * half - 4; i++) { const v = Math.floor(5 * Math.sin(i * .13 + f * .2) + 5); dot(g, x - half + 2 + i, top + 27 - v, 1, v + 1, i % 2 ? '#ff8ad0' : '#bd3f8d'); } put(g, (f % 4 < 2 ? all.claude.idle : all.claude.work).c, x - 44, top + 8 + f % 2); put(g, (f % 4 < 2 ? all.codex.idle : all.codex.work).m, x + 30, top + 8 + (f + 1) % 2); for (let i = 0; i < 3; i++) mid(g, all.little[i % 2 ? 'codex' : 'claude'], x - 14 + 14 * i, top + 18 - (f + i) % 2);
    for (let i = 0; i < 16; i++) { const on = (i + f) % 4 === 0; for (const v of [top + 5, top + 28]) dot(g, x - half + 5 + i * 8, v, 2, 1, on ? INK.w : INK.p); }
    dot(g, x - half - 2, top + 34, 2 * half + 4, 130, INK.k); dot(g, x - half + 2, top + 38, 2 * half - 4, 122, '#0d0826'); for (let i = 0; i < 122; i += 3) dot(g, x - half + 2, top + 38 + i, 2 * half - 4, 1, '#150e38');
    const deck = top + 166; dot(g, x - half - 13, deck, 2 * half + 26, 22, INK.k); dot(g, x - half - 12, deck + 1, 2 * half + 24, 14, '#3b2a7a'); dot(g, x - half - 12, deck + 1, 2 * half + 24, 2, '#6a55c8'); dot(g, x - half - 12, deck + 15, 2 * half + 24, 6, '#241858');
    for (const q of [-46, 12]) { const s = Math.round(2 * Math.sin(t * 1.3 + q)); dot(g, x + q - 5, deck + 7, 11, 5, INK.k); dot(g, x + q - 4, deck + 8, 9, 3, '#746da3'); steps(g, [(x + q) * P, (deck + 8) * P], [(x + q + s) * P, (deck - 2) * P], INK.s, 2); dot(g, x + q + s - 2, deck - 7, 6, 6, INK.k); dot(g, x + q + s - 1, deck - 6, 4, 4, q < 0 ? INK.o : INK.b); dot(g, x + q + s - 1, deck - 6, 1, 1, INK.w); for (let i = 0; i < 3; i++) { const v = (f + i) % 5 === 0 ? 1 : 0; dot(g, x + q + 12 + i * 9, deck + 5 - i % 2 * 2, 7, 5, INK.k); dot(g, x + q + 13 + i * 9, deck + 5 - i % 2 * 2 + v, 5, 3 - v, [INK.p, INK.c, INK.g][i]); } }
    if (f % 4 !== 3) mid(g, word('PRESS START', INK.w), x, deck + 18);
  },
};
// One of the machines further back, with a small world on its screen.
function cabinet(g, x, y, n, t, all) {
  const c = [['#1f6a8a', '#2f8fb0', '#144a63'], ['#8a2a62', '#b03c80', '#5c1a42'], ['#2c6a4c', '#3c8f66', '#1c4833']][Math.abs(n) - 1], w = 46, h = 104, l = x - 23, top = y - h, f = Math.floor(t * 3 + n * 2);
  dot(g, l - 1, top - 1, w + 2, h + 2, INK.k); dot(g, l, top, w, h, c[0]); dot(g, l, top, 3, h, c[1]); dot(g, l + w - 3, top, 3, h, c[2]); plate(g, l + 3, top + 3, w - 6, 12, INK.k, c[1]); for (let i = 0; i < 8; i++) dot(g, l + 7 + i * 4, top + 6 + (i + f) % 3, 2, 5 - (i + f) % 3, INK.w);
  dot(g, l + 4, top + 20, w - 8, 34, INK.k); dot(g, l + 6, top + 22, w - 12, 30, '#1d1f66'); for (let i = 0; i < 6; i++) dot(g, l + 8 + (i * 13 + f) % 28, top + 24 + i * 4, 3, 1, '#4055b4'); dot(g, l + 10, top + 41, 26, 6, [INK.g, INK.p, INK.l][Math.abs(n) - 1]); dot(g, l + 10, top + 46, 26, 3, INK.N); mid(g, all.little[n % 2 ? 'claude' : 'codex'], l + 16 + (f % 12 < 6 ? f % 12 : 12 - f % 12) * 2, top + 37 - f % 2);
  dot(g, l - 2, top + 60, w + 4, 9, INK.k); dot(g, l - 1, top + 61, w + 2, 5, c[1]); dot(g, l + 8, top + 58, 3, 5, INK.k); dot(g, l + 8, top + 57, 3, 2, INK.p); for (let i = 0; i < 3; i++) dot(g, l + 20 + i * 7, top + 62, 4, 2, [INK.c, INK.w, INK.p][i]);
  plate(g, l + 14, top + 78, 18, 18, INK.k, c[2]); dot(g, l + 18, top + 83, 3, 6, INK.k); dot(g, l + 25, top + 83, 3, 6, INK.k);
}

// The sea by night: four colors, and between them the pattern that makes them look like more.
const MESH = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], WATER = ['#0f0b33', '#151248', '#1b1c60', '#232c7a', '#2b3d92'];
function sea(c) {
  const W = c.width = Math.max(320, Math.ceil(innerWidth / 3)), H = c.height = Math.max(220, Math.ceil(innerHeight / 3)), g = c.getContext('2d', { willReadFrequently: true });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x / W - .47) * 1.5, v = (y / H - .52) * 1.7, d = Math.min(1, Math.hypot(u, v)), q = Math.max(0, Math.min(3.99, 4 * (1 - d) ** .8 + .32 * Math.sin(x * .045 + 2 * Math.sin(y * .05)) * Math.sin(y * .07))), n = Math.floor(q); g.fillStyle = WATER[(q - n) * 16 > MESH[(y & 3) * 4 + (x & 3)] ? n + 1 : n]; g.fillRect(x, y, 1, 1);
  }
  for (let i = 0; i < 16; i++) { const x = Math.floor(W * rnd('ix' + i)), y = Math.floor(H * rnd('iy' + i)); if (y < 50 || Math.hypot(x / W - .47, y / H - .5) < .34) continue; const w = 7 + Math.floor(9 * rnd('iw' + i)), l = (a, b, n, c) => { g.fillStyle = c; g.fillRect(x + a, y + b, n, 1); }; l(-1, 4, w + 2, '#6f8ae6'); l(0, 0, w, INK.k); l(1, 1, w - 2, '#74d46c'); l(0, 2, w, '#5fc263'); l(0, 3, w, INK.N); if (i % 2) { g.fillStyle = INK.k; g.fillRect(x + (w >> 1) - 2, y - 6, 5, 7); g.fillStyle = INK.G; g.fillRect(x + (w >> 1) - 1, y - 5, 3, 4); g.fillStyle = INK.g; g.fillRect(x + (w >> 1) - 1, y - 5, 1, 3); g.fillStyle = INK.n; g.fillRect(x + (w >> 1), y - 1, 1, 2); } }
}
SKINS.arcade = Object.assign(arcade, { sky: sea });

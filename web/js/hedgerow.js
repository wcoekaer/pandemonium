// Hedgerow: a village along a hedge, on an evening in autumn. The people are about as tall as a turnip. Claude is the baker, stout, in
// a coat of orange patches and a hat of straw; Codex keeps the bees, a beanpole in a long blue coat and a felt cap that went its own way.
// Every machine is a home that somebody made out of what lay around. `this` is the Holo, as in skins.js. The figures always face you.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, fill, card, apron, raise } from './shade.js';

export const look = {
  bad: [232, 78, 66], blend: 'source-over', wave: { holo: [206, 222, 168], claude: [255, 148, 84], codex: [132, 170, 244], blend: 'source-over' },
  quiet: '#cbbfa6', small: '#d8ccb4', wrong: '#ffa694', needs: '#ffe06a', shadow: '#1f1a14', names: '#fdf3de', says: '#dccfae', ui: 'Bitter',
  term: { background: '#1c1812', foreground: '#efe5d0', cursor: '#cede9f', selectionBackground: '#cede9f44', black: '#2e271d', red: '#ff8570', green: '#b4d08a', yellow: '#ffdc62', blue: '#9dbcf2', magenta: '#dea6c6', cyan: '#9fd2c4', white: '#f7eedc',
    brightBlack: '#9b8d74', brightRed: '#ffa694', brightGreen: '#cfe4ac', brightYellow: '#ffea9c', brightBlue: '#c0d5fa', brightMagenta: '#eec6de', brightCyan: '#c3e6db', brightWhite: '#ffffff' },
};

const EARTH = [52, 40, 32], WOOD = [128, 88, 58], BARK = [104, 72, 52], STRAW = [214, 170, 112], CREAM = [250, 238, 214], SKIN = [240, 192, 156], LEAF = [96, 118, 62], DARK = [58, 74, 48], GRASS = [122, 134, 72], RUST = [186, 88, 48], BERRY = [178, 52, 58], STONE = [156, 146, 134], WARM = [255, 206, 148], UP = Math.PI / 2;
const P = d => new Path2D(d), PLACE = 44, SIZE = 1;
const put = (g, p, c, a = 1) => { g.fillStyle = rgba(c, a); g.fill(p); };
const edge = (g, p, c, w = 1.6) => { put(g, p, c); g.strokeStyle = rgba(tone(c, .5), 1); g.lineWidth = w; g.lineJoin = 'round'; g.stroke(p); };      // a shape with its own darker line, as in a picture book
const rod = (g, p, c, w) => { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = rgba(tone(c, .5), 1); g.lineWidth = w + 2.4; g.stroke(p); g.strokeStyle = rgba(c, 1); g.lineWidth = w; g.stroke(p); };
const pen = (g, p, c, w = 1.6, a = 1) => { g.lineCap = 'round'; g.strokeStyle = rgba(c, a); g.lineWidth = w; g.stroke(p); };
const dot = (g, x, y, rx, c, ry = rx, a = 1) => { g.fillStyle = rgba(c, a); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill(); };
const turned = (g, x, y, a, f) => { g.save(); g.translate(x, y); g.rotate(a); f(); g.restore(); };
const words = (g, s, x, y, size, c) => { g.font = `400 ${size}px "Berkshire Swash", serif`; g.textAlign = 'center'; g.fillStyle = rgba(c, 1); g.fillText(s, x, y); };
const smoke = (g, x, y, r, c, t, n = 4, high = 60, a = .6) => { for (let i = 0; i < n; i++) { const u = (t * .22 + i / n) % 1; dot(g, x + 14 * u * u + 5 * Math.sin(i * 2.4 + 5 * u), y - high * u, r * (.4 + u), c, r * (.4 + u), a * (1 - u)); } };

// ---- the baker and the beekeeper ----

const BAKER = {
  coat: P('M-19-46C-29-36-33-16-29-3C-14 2 14 2 29-3C33-16 29-36 19-46C10-51-10-51-19-46Z'), shade: P('M19-46C29-36 33-16 29-3C22-1 15 0 8 .5C18-14 18-34 10-49Z'), apron: P('M-12-40H12L17-6C8-2-8-2-17-6Z'), ties: P('M-12-40C-10-46-6-48-3-48M12-40C10-46 6-48 3-48'), pocket: P('M-8-20H8C8-11-8-11-8-20Z'),
  patches: [['M-28-24L-18-27L-16-16L-29-14Z', 1.35], ['M17-34L25-31L25-21L16-23Z', .72], ['M-24-39L-15-43L-14-34L-25-31Z', .74], ['M18-15L29-17L28-6L19-5Z', 1.3]].map(([d, k]) => [P(d), k]), braid: P('M14-58C21-54 22-44 19-36'), crown: P('M-15-71C-15-90-7-92 0-91C8-92 15-90 15-71Z'), band: P('M-15.500-76H15.500V-70H-15.500Z'), weave: P('M-12-80Q0-77 12-80M-11-86Q0-83 11-86M-30-70Q0-62 30-70'),
};
const KEEPER = {
  coat: P('M-11-66C-14-44-20-18-19-4C-8 1 8 1 19-4C20-18 14-44 11-66Z'), shade: P('M11-66C14-44 20-18 19-4C14-1 9 0 4 .3C10-18 9-46 5-67Z'), seam: P('M0-60V-5'), scarf: P('M-12-67C-6-60 6-60 12-67L11-60C5-55-5-55-11-60Z'), end: P('M5-60L12-40L4-38L1-58Z'), cap: P('M-13-83C-12-98-9-112 4-118C12-121 21-116 25-107C16-111 11-104 13-83Z'), brim: P('M-16-84Q0-78 16-84Q15-90 0-87Q-15-90-16-84Z'), fold: P('M-6-98Q2-94 10-99M-3-108Q4-104 11-108'),
};
const SHUT = P('M-8 0Q-5.500 2.500-3 0M3 0Q5.500 2.500 8 0');
function arm(g, x, y, a, c, w, long, f) { turned(g, x, y, a, () => { rod(g, P(`M0 0H${long}`), c, w); dot(g, long + 4, 0, w * .5, SKIN); if (f) { g.translate(long + 4, 0); f(g); } }); }
// mood: shut (eyes), run (feet), arms: [left angle, right angle], hold: in the right hand, nap (the hat over the eyes), soot
function folk(g, tool, c, t, w, { shut, run, arms, hold, nap, soot } = {}) {
  const baker = tool === 'claude', a = baker ? BAKER : KEEPER, skin = soot ? mix(SKIN, EARTH, .62) : SKIN, blink = shut || nap || Math.sin(t * .8 + w * 3) > .985, look = 1.2 * Math.sin(t * .6 + w), nod = nap ? 3 : .7 * Math.sin(t * 1.5 + w), y = baker ? -58 : -75;
  for (const i of [0, 1]) { const x = (i ? 1 : -1) * (baker ? 11 : 7) + (run ? 5 * Math.cos(run + i * Math.PI) : 0), u = run ? 6 * Math.max(0, Math.sin(run + i * Math.PI)) : 0; dot(g, x + (i ? 2 : -2), -u, 8, tone(BARK, .62), 5); }
  if (arms) arm(g, baker ? -22 : -10, baker ? -40 : -58, arms[0], tone(c, .92), baker ? 9 : 7, baker ? 13 : 19);
  edge(g, a.coat, c); put(g, a.shade, tone(c, .76), .8);
  if (baker) { for (const [p, k] of BAKER.patches) { put(g, p, tone(c, k)); g.setLineDash([2.4, 2]); pen(g, p, CREAM, 1, .9); g.setLineDash([]); } edge(g, a.apron, CREAM, 1.2); pen(g, a.ties, CREAM, 2.4); pen(g, a.pocket, tone(CREAM, .7), 1.2); }
  else { pen(g, a.seam, tone(c, .6), 1.4); for (const q of [-48, -34, -20]) dot(g, 4, q, 2, CREAM); }
  g.save(); g.translate(0, nod);
  if (baker) for (const s of [-1, 1]) { g.save(); g.scale(s, 1); rod(g, a.braid, RUST, 5.5); dot(g, 19, -35, 3.2, BERRY); g.restore(); }
  if (baker) { dot(g, 0, y, 15.8, tone(skin, .5), 14.3); dot(g, 0, y, 14.8, skin, 13.3); } else { dot(g, 0, y, 11.8, tone(skin, .5), 13.3); dot(g, 0, y, 10.8, skin, 12.3); }
  for (const s of [-1, 1]) { dot(g, s * (baker ? 9 : 7), y + 4, 3.4, [226, 120, 100], 2.6, .6); if (!blink) { dot(g, s * 5 + look, y - 2, 2, EARTH, 2.6); dot(g, s * 5 + look + .7, y - 3, .7, [255, 255, 255]); } }
  if (blink) turned(g, 0, y - 1, 0, () => pen(g, SHUT, EARTH, 1.8));
  dot(g, 0, y + 3, baker ? 3.6 : 3, tone(skin, .86), baker ? 3 : 5); pen(g, P(soot ? `M-4 ${y + 10}Q0 ${y + 7} 4 ${y + 10}` : `M-5 ${y + 7}Q0 ${y + 11} 5 ${y + 7}`), tone(skin, .45), 1.6);
  turned(g, 0, nap ? 9 : 0, nap ? .06 : 0, () => {
    if (baker) { dot(g, 0, -69, 32, tone(STRAW, .5), 7.8); dot(g, 0, -69.500, 31, STRAW, 6.8); edge(g, a.crown, STRAW); put(g, a.band, c); pen(g, a.weave, tone(STRAW, .74), 1.2); }
    else { edge(g, a.cap, tone(c, .62)); pen(g, a.fold, tone(c, .4), 1.4); edge(g, a.brim, tone(c, .82)); dot(g, 25, -106, 4.6, CREAM); }
  });
  g.restore();
  if (!baker) { edge(g, a.scarf, CREAM, 1.2); edge(g, a.end, CREAM, 1.2); pen(g, P('M5-46L11-44M4-42L11-41'), BERRY, 1.6); }
  if (arms) arm(g, baker ? 22 : 10, baker ? -40 : -58, arms[1], c, baker ? 9 : 7, baker ? 13 : 19, hold);
}
const bee = (g, x, y, t) => { const f = Math.abs(Math.sin(t * 40)); dot(g, x - 1, y - 3, 3, [255, 255, 255], 1 + 2.4 * f, .8); dot(g, x, y, 3.8, EARTH, 2.8); g.fillStyle = rgba(STRAW, 1); g.fillRect(x - 1, y - 2.500, 1.700, 5); };
const spade = g => turned(g, 0, 0, .3, () => { rod(g, P('M-14 0H22'), WOOD, 3); edge(g, P('M22-6H33Q40 0 33 6H22Z'), STONE); });
const lantern = (g, y, c) => { pen(g, P(`M0 ${y - 8}V${y}`), EARTH, 1.6); edge(g, P(`M-7 ${y}H7L9 ${y + 16}H-9Z`), c); edge(g, P(`M-9 ${y}L0 ${y - 7}L9 ${y}Z`), BARK); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(-2.500, y + 4, 5, 8); };
const mouse = (g, c, t) => { const u = Math.abs(Math.sin(t * 9)); pen(g, P('M-11-4C-20-2-18-12-25-10'), [196, 150, 130], 2); dot(g, 0, -7 - u, 12, tone(STONE, .5), 8.6); dot(g, 0, -7 - u, 11, STONE, 7.6); dot(g, 10, -10 - u, 6.6, STONE, 5.6); dot(g, 7, -16 - u, 4, tone(STONE, .8)); dot(g, 12, -11 - u, 1.2, EARTH); put(g, P(`M-7 ${-14 - u}H5L3 ${-3 - u}H-7Z`), c); };

// ---- the homes ----

const glow = (g, p, k, on) => { put(g, p, on ? WARM : k(tone(EARTH, 1.2))); pen(g, p, tone(WOOD, .55), 2.2); };
const door = (g, x, k, c) => { edge(g, P(`M${x - 13} 0V-29Q${x}-40 ${x + 13}-29V0Z`), k(c), 2); pen(g, P(`M${x - 4} 0V-33M${x + 5} 0V-32`), k(tone(c, .7)), 1.4); dot(g, x + 8, -15, 1.8, k(CREAM)); };
const HOMES = [
  (g, k, t, on) => {                                       // a gourd, hollowed out
    if (on) smoke(g, 44, -128, 11, CREAM, t); rod(g, P('M34-84L44-120'), k(STONE), 9); edge(g, P('M-10-120C-34-120-38-96-30-84C-66-78-78-46-68-22C-60 0-34 2 0 2C34 2 62 0 70-22C80-48 62-80 28-84C36-100 26-121 6-121C10-130 20-132 28-130C20-142 0-138-2-121Z'), k([204, 122, 62]), 2.2);
    put(g, P('M28-84C62-80 80-48 70-22C62 0 34 2 14 2C50-14 50-62 14-82C26-94 24-112 10-121C28-120 36-100 28-84Z'), k([164, 88, 48]), .75); pen(g, P('M-22-80C-46-58-44-18-28 0M2-82C-4-54-4-26 0 2'), k([160, 88, 46]), 2, .8); door(g, 0, k, [96, 118, 104]); for (const x of [-42, 40]) glow(g, P(`M${x - 10}-34a10 11 0 1 1 20 0a10 11 0 1 1-20 0Z`), k, on); glow(g, P('M-10-100a9 9 0 1 1 18 0a9 9 0 1 1-18 0Z'), k, on);
  },
  (g, k, t, on) => {                                       // the stump of an oak, with a roof of leaves
    edge(g, P('M-52-86C-48-50-56-22-84 0C-60 6-40-4-26 2C-8 6 12-4 30 2C50 6 70 2 88 0C58-20 50-50 54-86Z'), k([132, 98, 72]), 2.2); put(g, P('M54-86C50-50 58-20 88 0C70 2 50 6 34 3C28-30 34-60 30-86Z'), k([98, 70, 54]), .8); pen(g, P('M-34-74C-32-48-38-24-48-10M-14-80C-16-60-14-50-18-40M40-70C38-44 46-26 56-12'), k(BARK), 2);
    for (const [x, y, r, c] of [[-48, -90, 26, [170, 84, 46]], [48, -92, 28, [150, 72, 44]], [-20, -104, 30, [192, 104, 54]], [22, -108, 30, [176, 88, 46]], [0, -122, 24, [206, 124, 62]]]) { dot(g, x, y, r + 1.500, k(tone(c, .55)), r * .72 + 1.500); dot(g, x, y, r, k(c), r * .72); dot(g, x - 6, y - 5, r * .6, k(tone(c, 1.16)), r * .34); }
    if (on) smoke(g, 14, -142, 11, CREAM, t); door(g, -4, k, [150, 70, 58]); glow(g, P('M22-52H42V-30H22Z'), k, on); pen(g, P('M32-52V-30M22-41H42'), k(WOOD), 2); glow(g, P('M-40-60a8 9 0 1 1 16 0a8 9 0 1 1-16 0Z'), k, on); for (const [x, s] of [[66, 1], [78, .7]]) { put(g, P(`M${x - 3 * s} 0V${-13 * s}h${6 * s}V0Z`), k(CREAM)); edge(g, P(`M${x - 11 * s} ${-12 * s}Q${x} ${-28 * s} ${x + 11 * s} ${-12 * s}Z`), k(BERRY), 1.4); }
  },
  (g, k, t, on) => {                                       // a beehive of straw; the bees moved up
    edge(g, P('M-60 0C-66-26-58-50-46-68C-34-92-18-116 0-118C18-116 34-92 46-68C58-50 66-26 60 0Z'), k(STRAW), 2.2); put(g, P('M60 0C66-26 58-50 46-68C34-92 18-116 4-118C22-86 34-40 26 0Z'), k(tone(STRAW, .74)), .8);
    const p = new Path2D(); for (let i = 1; i < 9; i++) { const y = -13 * i, w = [62, 61, 58, 53, 46, 39, 31, 21, 11][i]; p.moveTo(-w, y); p.quadraticCurveTo(0, y + 9, w, y); } pen(g, p, k(tone(STRAW, .62)), 2); door(g, 0, k, [92, 104, 136]); for (const x of [-34, 34]) glow(g, P(`M${x - 8}-40a8 9 0 1 1 16 0a8 9 0 1 1-16 0Z`), k, on); glow(g, P('M-6-90a6 6 0 1 1 12 0a6 6 0 1 1-12 0Z'), k, on);
    if (on) for (let i = 0; i < 5; i++) bee(g, 46 * Math.cos(t * 1.3 + i * 1.3), -112 + 18 * Math.sin(t * 2.1 + i * 2), t + i);
  },
  (g, k, t, on) => {                                       // a small mill at the brook
    edge(g, P('M-44 0V-62H44V0Z'), k([206, 190, 164]), 2); put(g, P('M16 0V-62H44V0Z'), k([164, 146, 126]), .8); pen(g, P('M-44-30H-20M-30-62V-30M20-40H44M8-14H44M26-40V-14'), k([140, 122, 104]), 1.4); edge(g, P('M-58-58L-8-112H12L58-58Q0-66-58-58Z'), k([140, 78, 52]), 2.2); pen(g, P('M-42-66Q0-74 42-66M-28-82Q0-88 28-82M-16-98Q2-102 18-98'), k([102, 56, 42]), 2);
    if (on) smoke(g, 24, -112, 10, CREAM, t); door(g, -20, k, [104, 78, 58]); glow(g, P('M4-46H24V-26H4Z'), k, on); pen(g, P('M14-46V-26M4-36H24'), k(WOOD), 2);
    turned(g, 68, -30, on ? t * .8 : .2, () => { g.strokeStyle = rgba(k(tone(WOOD, .55)), 1); g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 31, 0, TAU); g.stroke(); g.strokeStyle = rgba(k(WOOD), 1); g.lineWidth = 4.4; g.stroke(); for (let i = 0; i < 8; i++) turned(g, 0, 0, i * TAU / 8, () => { pen(g, P('M0 0H30'), k(WOOD), 3); edge(g, P('M26-6H38V6H26Z'), k(tone(WOOD, 1.2)), 1.2); }); dot(g, 0, 0, 6, k(BARK)); });
    put(g, P('M38 4Q68-6 104 4Q72 12 38 4Z'), k([120, 160, 170])); if (on) for (let i = 0; i < 4; i++) dot(g, 84 + 6 * Math.sin(i * 3), -18 + 22 * ((t * 1.1 + i / 4) % 1), 2, [214, 232, 236]);
  },
  (g, k, t, on) => {                                       // a hayrick with a ladder
    edge(g, P('M-62 0C-72-30-64-54-40-78C-24-94-10-104 0-118C10-104 26-94 42-78C66-54 72-30 62 0Z'), k([198, 150, 92]), 2.2); put(g, P('M62 0C72-30 66-54 42-78C26-94 10-104 2-116C16-80 40-40 22 0Z'), k([156, 112, 70]), .8); const p = new Path2D(); for (let i = 0; i < 26; i++) { const x = -52 + 104 * rnd('hay' + i), y = -8 - 70 * rnd('yah' + i) * (1 - Math.abs(x) / 90); p.moveTo(x, y); p.lineTo(x + 5 * Math.sign(x), y + 13); } pen(g, p, k([140, 100, 62]), 1.6);
    if (on) smoke(g, -20, -112, 10, CREAM, t); rod(g, P('M0-116V-134'), k(WOOD), 4); door(g, -8, k, [124, 86, 100]); glow(g, P('M22-50a9 9 0 1 1 18 0a9 9 0 1 1-18 0Z'), k, on); rod(g, P('M48 0L34-76M62 0L46-78'), k(WOOD), 3); pen(g, P('M47-12H60M44-28H57M41-44H54M38-60H50'), k(WOOD), 3);
  },
];
const given = new Map(), home = id => { if (!given.has(id)) given.set(id, given.size % HOMES.length); return HOMES[given.get(id)]; };

// ---- the evening ----

function country(h, q, t) {
  const g = h.g, z = 700 * q, a = h.pr(-2600 * q, 0, z), b = h.pr(2600 * q, 0, z), W = innerWidth, y0 = Math.min(a[1], b[1]);
  const hill = (up, high, seed, c) => { g.beginPath(); g.moveTo(0, y0 + 60); for (let x = 0; x <= W + 40; x += 40) g.lineTo(x, y0 - up - high * (.5 + .5 * Math.sin(x * .0042 + seed + h.sy * 2)) - high * .3 * Math.sin(x * .011 + seed * 2)); g.lineTo(W, y0 + 60); g.closePath(); g.fillStyle = c; g.fill(); };
  hill(58, 46, 1, '#8c6672'); hill(30, 38, 3.4, '#75605a');
  // Fields, each with its hedge.
  hill(8, 26, 5.2, '#6d6844'); const f = g.createLinearGradient(0, y0, 0, innerHeight); f.addColorStop(0, '#6e7043'); f.addColorStop(.45, '#535a37'); f.addColorStop(1, '#3a412c'); path(g, [a, b, [W + 60, innerHeight], [-60, innerHeight]]); g.fillStyle = f; g.fill(); g.fillRect(0, Math.max(a[1], b[1]), W, innerHeight);
  // The hedge, with berries, and lights in it.
  for (const [n, r0, c] of [[46, 34, [84, 66, 42]], [52, 28, [118, 78, 44]], [50, 22, [140, 100, 52]]]) { const p = new Path2D(); for (let i = 0; i < n; i++) { const u = (i + .5) / n, x = (u - .5) * 3400 * q, e = h.pr(x, r0 * .6 + 10 * rnd('hh' + i + n), z - 20), r = (r0 + 12 * rnd('hr' + i + n)) * q * e[2] * 1.4; if (e[0] < -60 || e[0] > W + 60) continue; p.moveTo(e[0] + r, e[1]); p.ellipse(e[0], e[1], r * 1.2, r, 0, 0, TAU); } put(g, p, c); }
  for (let i = 0; i < 90; i++) { const e = h.pr((rnd('bx' + i) - .5) * 3300 * q, 10 + 44 * rnd('by' + i), z - 24); if (e[0] > -9 && e[0] < W + 9) dot(g, e[0], e[1], 1.6 + 1.4 * rnd('bs' + i), i % 5 ? BERRY : CREAM); }
  // Grass and leaves that fell.
  const grass = new Path2D(), leaf = [new Path2D(), new Path2D()];
  for (let i = 0; i < 190; i++) { const e = h.pr((rnd('gx' + i) - .5) * 3000 * q, 0, (rnd('gz' + i) - .56) * 1900 * q), k = e[2] * 1.3; if (e[1] < y0 + 8 || e[0] < -20 || e[0] > W + 20) continue; if (i % 3) { const s = 2 * Math.sin(t * 1.2 + i); grass.moveTo(e[0] - 6 * k, e[1]); grass.lineTo(e[0] - 8 * k + s * k, e[1] - 14 * k); grass.moveTo(e[0], e[1]); grass.lineTo(e[0] + s * k, e[1] - 18 * k); grass.moveTo(e[0] + 6 * k, e[1]); grass.lineTo(e[0] + 9 * k + s * k, e[1] - 13 * k); } else { const p = leaf[i % 2]; p.moveTo(e[0] + 7 * k, e[1]); p.ellipse(e[0], e[1], 8 * k, 4 * k, rnd('ga' + i) * 3, 0, TAU); } }
  pen(g, grass, [128, 134, 74], 1.5, .7); put(g, leaf[0], [190, 98, 50], .85); put(g, leaf[1], [150, 62, 48], .85);
}
const falling = (h, t) => { const g = h.g; for (let i = 0; i < 16; i++) { const u = (t * .035 * (1 + .5 * rnd('fs' + i)) + rnd('fu' + i)) % 1, x = innerWidth * rnd('fx' + i) + 60 * Math.sin(u * 9 + i), y = -20 + (innerHeight + 40) * u; turned(g, x, y, 3 * Math.sin(u * 14 + i), () => { put(g, P('M-6 0Q0-5 7 0Q0 5-6 0Z'), i % 3 ? [204, 110, 54] : [164, 66, 48], .9); }); } };

const kinds = new WeakMap(), dark = new Set();
const hedgerow = {
  place(s, m, i, n, t) { return apron(s, m, i, n, PLACE, t); },
  ground(t) { raise(this); country(this, this.far / 1500, t); falling(this, t); },
  // A lane of stepping stones, and a snail with a lamp who carries the post.
  road(a, b, up, t) {
    const g = this.g, d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], from = R * 1.04, len = d - 2 * from, at = (s, o) => [a.x + u[0] * (from + s) - u[1] * o, a.z + u[1] * (from + s) + u[0] * o], on = (s, o) => { const [x, z] = at(s, o); return this.pr(x, 0, z); }; if (len < 20) return;
    const bend = s => 16 * Math.sin(s * .021 + a.x), side = [], back = []; for (let i = 0; i <= 14; i++) { const s = len * i / 14; side.push(on(s, bend(s) - 27)); back.unshift(on(s, bend(s) + 27)); } fill(g, [...side, ...back], up ? [150, 116, 80] : [92, 80, 62], up ? .95 : .8);
    const n = Math.max(3, Math.round(len / 25)); for (let i = 0; i <= n; i++) { const s = len * i / n; if (!up && i > n * .3 && i < n * .72) continue; const e = on(s, bend(s) + 7 * (i % 2 ? 1 : -1)), r = (11 + 3 * rnd('st' + i)) * e[2]; dot(g, e[0], e[1] + 2, r, [84, 62, 48], r * .6); dot(g, e[0], e[1], r, up ? [196, 176, 146] : [124, 112, 94], r * .58); }
    if (!up) { const s = len * .5, [x, z] = at(s, bend(s)); card(this, x, 0, z, 1.1, g => { dot(g, 0, -2, 40, [74, 92, 104], 13); rod(g, P('M-34 2L30-16M-6-6L-14-24M8-10L20-28'), BARK, 9); dot(g, -34, 2, 5, [190, 156, 116]); }); return; }
    const v = (t * .035 + hash(String(b.x))) % 2, s = len * (v > 1 ? 2 - v : v), [x, z] = at(s, bend(s)), flip = (v > 1 ? -1 : 1) * (u[0] >= 0 ? 1 : -1);
    card(this, x, 0, z, .95, g => { g.scale(flip, 1); edge(g, P('M-26 0C-20-8 12-6 18-14C20-24 30-22 29-12C28-2 20 0 12 0Z'), [206, 172, 136]); pen(g, P('M24-20L22-30M27-20L31-29'), [206, 172, 136], 2.2); dot(g, -4, -16, 15.500, tone(RUST, .5)); dot(g, -4, -16, 14, RUST); pen(g, P('M-4-16a3 3 0 0 1 5 2a7 7 0 0 1-12 1a10 10 0 0 1 17-9'), tone(RUST, .55), 2); edge(g, P('M-14-40H6V-29H-14Z'), CREAM, 1.4); pen(g, P('M-14-40L-4-33L6-40'), BERRY, 1.4); });
  },
  platform(m, machine, list, t) {
    const g = this.g, up = machine.up, work = list.filter(busy).length, hot = list.some(s => s.state === 'asks'), k = up ? c => c : c => mix(c, [86, 82, 76], .74); up ? dark.delete(machine.id) : dark.add(machine.id);
    fill(g, this.ring({ x: m.x + 16, z: m.z - 18 }, R * 1.12, -30, 0, TAU, 40), [30, 32, 22], .42);
    path(g, [...this.ring(m, R * 1.03, 0, -Math.PI, 0, 34), ...this.ring(m, R * 1.09, -30, -Math.PI, 0, 34).reverse()]); g.fillStyle = rgba(k([112, 80, 54]), 1); g.fill(); path(g, [...this.ring(m, R * 1.03, 0, -Math.PI, 0, 34), ...this.ring(m, R * 1.05, -10, -Math.PI, 0, 34).reverse()]); g.fillStyle = rgba(k([92, 110, 56]), 1); g.fill();
    fill(g, this.ring(m, R * 1.03, 0, 0, TAU, 56), k([134, 146, 78])); fill(g, this.ring({ x: m.x - 20, z: m.z + 16 }, R * .8, 0, 0, TAU, 40), k([152, 162, 90]), .7); fill(g, this.ring({ x: m.x, z: m.z + 10 }, 74, 0, 0, TAU, 30), k([184, 150, 106]), .8);
    // The hedge around the back, and pickets along the front.
    for (const [n, r0, c, lift] of [[26, 24, [74, 88, 48], 10], [24, 19, [108, 112, 56], 20], [18, 13, [178, 104, 52], 27]]) { const p = new Path2D(); for (let i = 0; i < n; i++) { const a = -.25 + (i + .5) / n * (Math.PI + .5), e = this.pr(m.x + R * .99 * Math.cos(a), lift, m.z + R * .99 * Math.sin(a)), r = (r0 + 8 * rnd(machine.id + n + i)) * e[2]; p.moveTo(e[0] + r, e[1]); p.ellipse(e[0], e[1], r, r * .86, 0, 0, TAU); } put(g, p, k(c)); }
    const post = new Path2D(), rail = this.ring(m, R * 1.01, 12, -Math.PI + .42, -.42, 26); this.line(rail, k(tone(CREAM, .62)), 1, 3.4 * rail[13][2]); for (let i = 0; i <= 26; i++) { const a = -Math.PI + .42 + i * (Math.PI - .84) / 26, x = m.x + R * 1.01 * Math.cos(a), z = m.z + R * 1.01 * Math.sin(a), e = this.pr(x, -2, z), f = this.pr(x, 21, z), v = 3 * e[2]; post.moveTo(e[0] - v, e[1]); post.lineTo(f[0] - v, f[1]); post.lineTo(f[0], f[1] - 1.6 * v); post.lineTo(f[0] + v, f[1]); post.lineTo(e[0] + v, e[1]); post.closePath(); } put(g, post, k(CREAM)); pen(g, post, k(tone(CREAM, .55)), .9);
    // Paper lanterns over the hedge. All of them turn yellow when somebody here needs you.
    const wire = Array.from({ length: 41 }, (_, i) => { const a = .1 + i / 40 * (Math.PI - .2); return this.pr(m.x + R * Math.cos(a), 74 - 16 * Math.abs(Math.sin(i / 40 * Math.PI * 5)), m.z + R * Math.sin(a)); }); for (const i of [0, 8, 16, 24, 32, 40]) { const a = .1 + i / 40 * (Math.PI - .2), x = m.x + R * Math.cos(a), z = m.z + R * Math.sin(a); this.line([this.pr(x, 0, z), this.pr(x, 78, z)], k(BARK), 1, 3); } this.line(wire, k(EARTH), 1, 1.4);
    for (let i = 4; i < 40; i += 4) if (i % 8) { const e = wire[i], r = 7 * e[2], c = hot ? C.ask : [WARM, [232, 150, 126], [206, 222, 168]][i % 3], lit = up && (!hot || Math.sin(t * 6 + i) > -.5); if (lit) dot(g, e[0], e[1] + r, r * 2.6, c, r * 2.6, .24); dot(g, e[0], e[1] + r, r, lit ? c : k(tone(c, .7)), r * 1.15); }
    fill(g, this.ring({ x: m.x + 10, z: m.z + 74 }, 76, 0, 0, TAU, 24), [44, 46, 26], .34); const make = home(machine.id); card(this, m.x, 0, m.z + 82, 1.05, g => make(g, k, t + Math.abs(m.x), up && work ? 1 : 0));
    if (!up) card(this, m.x, 0, m.z - 24, 1.25, g => { rod(g, P('M-30 0V-40M30 0V-40'), WOOD, 5); edge(g, P('M-52-58L50-55L48-28L-50-31Z'), [122, 62, 50], 2.2); words(g, 'nobody home', 0, -38, 17, CREAM); });
  },
  stuck(p, e, kind) { kinds.set(p, kind); },                // you see it from what they do, and that is drawn next
  agent(s, p, e, t) {
    const g = this.g, lost = dark.has(s.machine), kind = lost ? null : kinds.get(p), dead = s.state === 'failed', asks = s.state === 'asks' && !lost, work = busy(s) && !lost, w = hash(s.key) * TAU, foot = Math.max(0, p[1] - PLACE), idle = s.quiet && !asks, baker = s.tool === 'claude';
    const c = lost ? mix(C[s.tool], [112, 104, 96], .74) : dead ? mix(C[s.tool], [70, 62, 56], .6) : idle ? mix(C[s.tool], [116, 104, 84], .42) : C[s.tool], hop = asks ? 9 * Math.abs(Math.sin(t * 4 + w)) : 0;
    fill(g, this.ring({ x: p[0], z: p[2] }, 27, foot + 1, 0, TAU, 18), [44, 46, 26], .42);
    if (asks) { for (let i = 0; i < 2; i++) { const u = (t * .5 + i / 2) % 1; this.line(this.ring({ x: p[0], z: p[2] }, 26 + 58 * u, foot + 1, 0, TAU, 30), C.ask, 1 - u, 3); } this.orb(e[0], e[1] - 20 * e[2], 100 * e[2], C.ask, .55); }
    card(this, p[0], foot, p[2], asks ? SIZE * 1.12 : SIZE, g => {
      if (kind === 'circles') {                             // around the maypole, and around
        const a = t * 2 + w, x = 40 * Math.cos(a), y = 10 * Math.sin(a), pole = () => { rod(g, P('M0 0V-128'), CREAM, 5); for (let i = 0; i < 5; i++) pen(g, P(`M-3 ${-18 - 22 * i}L3 ${-26 - 22 * i}`), C.bad, 3); dot(g, 0, -130, 7, C.bad); }, man = () => { g.save(); g.translate(x, y); g.scale(.86, .86); folk(g, s.tool, c, t, w, { run: t * 11, arms: [2.4, -1.2] }); g.restore(); };
        for (let i = 0; i < 5; i++) { const b = a + i * TAU / 5; pen(g, P(`M0-126Q${22 * Math.cos(b)}-110 ${(i ? 54 : 44) * Math.cos(b)} ${-66 + 12 * Math.sin(b)}`), i % 2 ? CREAM : C.bad, 2.6); } if (y < 0) man(); pole(); if (y >= 0) man(); return;
      }
      if (kind === 'stopped') {                             // the cart lost a wheel
        edge(g, P('M8-20L70-30L66-52L10-44Z'), WOOD); rod(g, P('M12-22L-20-6'), WOOD, 4); for (const [x, y] of [[24, -50], [38, -53], [52, -55]]) dot(g, x, y, 8, C.bad); const wheel = (x, y, r) => turned(g, x, y, .3, () => { g.strokeStyle = rgba(tone(BARK, .6), 1); g.lineWidth = 6; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); g.strokeStyle = rgba(WOOD, 1); g.lineWidth = 3.4; g.stroke(); pen(g, P(`M${-r} 0H${r}M0 ${-r}V${r}`), WOOD, 3); }); wheel(58, -15, 14); g.save(); g.translate(26, 4); g.scale(1, .4); wheel(0, 0, 16); g.restore();
        g.save(); g.translate(-24, 0); g.scale(.92, .92); folk(g, s.tool, c, t, w, { arms: [-2.3, -.75] }); g.restore(); words(g, '?', -24, baker ? -92 : -118, 24, CREAM); return;
      }
      if (kind === 'silent') { turned(g, 0, 0, -.1, () => { g.save(); g.scale(1, .9); folk(g, s.tool, c, t * .4, w, { nap: true }); g.restore(); }); edge(g, P('M-40 4Q-34-14-14-10Q0-16 16-9Q36-14 40 4Z'), [188, 142, 88], 1.6); for (let i = 0; i < 2; i++) { const u = (t * .28 + i / 2) % 1; g.globalAlpha = 1 - u; words(g, 'z', 32 + 14 * u, -66 - 32 * u, 16 + 9 * u, CREAM); } g.globalAlpha = 1; return; }
      if (dead) { folk(g, s.tool, c, t, w, { soot: true, arms: [2, 1.1] }); smoke(g, 34, -20, 11, [66, 58, 54], t + w, 5, 78, .8); rod(g, P('M20 2V-10M50 2V-10'), WOOD, 4); edge(g, P('M12-15H58V-9H12Z'), WOOD); edge(g, P('M17-15L22-24Q35-34 48-24L53-15Z'), [58, 46, 42]); pen(g, P('M27-24L31-18M35-27V-20M43-24L39-18'), [214, 92, 54], 2); return; }
      if (work && s.state === 'command') {                  // digging
        const u = Math.sin(t * 3.6 + w); turned(g, 0, 0, .05 * u, () => folk(g, s.tool, c, t, w, { arms: [.9 + .25 * u, .5 + .4 * u], hold: spade })); edge(g, P('M34 3Q50-14 70 3Z'), [98, 70, 48]); for (let i = 0; i < 4; i++) { const v = (t * 1.15 + i / 4) % 1; dot(g, 44 + 22 * v, -8 - 60 * v + 70 * v * v, 3, [98, 70, 48]); } return;
      }
      g.translate(0, -hop);
      if (work && baker) {                                  // rolling dough
        const u = 9 * Math.sin(t * 4.4 + w); folk(g, s.tool, c, t, w, { arms: [.95 + u * .012, 1.75 + u * .02] }); rod(g, P('M-30 4V-12M30 4V-12'), WOOD, 4); edge(g, P('M-38-20H38V-12H-38Z'), WOOD); dot(g, 0, -21, 23 + u * .3, tone(CREAM, .7), 5.4); dot(g, 0, -22, 22 + u * .3, CREAM, 4.6); rod(g, P(`M${-20 + u}-27H${20 + u}`), [206, 160, 112], 7); smoke(g, 20, -24, 4, [255, 255, 255], t * 2 + w, 3, 24, .7);
      } else if (work) {                                    // smoking out the bees
        const u = .12 * Math.sin(t * 3 + w); folk(g, s.tool, c, t, w, { arms: [2, .3 + u], hold: g => { edge(g, P('M0-9H13V7H0Z'), STONE); edge(g, P('M13-9L22-5L13 0Z'), STONE); } }); smoke(g, 40, -48, 7, CREAM, t * 1.8 + w, 4, 30, .6); edge(g, P('M30 3C28-20 38-32 47-32C56-32 66-20 64 3Z'), STRAW); pen(g, P('M32-8Q47-4 62-8M34-18Q47-14 60-18'), tone(STRAW, .62), 1.8); dot(g, 47, -1, 5, EARTH, 4); for (let i = 0; i < 4; i++) bee(g, 47 + 24 * Math.cos(t * 2 + i * 1.6), -34 + 14 * Math.sin(t * 3 + i * 2.3), t + i);
      } else if (asks) {                                    // it rings, under a yellow light
        rod(g, P('M-34 4V-106H-16'), WOOD, 4); g.save(); g.translate(-16, 0); lantern(g, -98, C.ask); g.restore(); const a = .5 * Math.sin(t * 13); folk(g, s.tool, c, t, w, { arms: [2.2, -1.1 + .12 * a], hold: g => turned(g, 0, 0, 1.1 + a, () => { rod(g, P('M0 2V-7'), WOOD, 3); edge(g, P('M-6-8Q-6-18 0-20Q6-18 6-8L10-3H-10Z'), C.ask); g.scale(1, -1); }) }); g.strokeStyle = rgba(C.ask, 1); g.lineWidth = 2.6; for (const r of [12, 19]) { g.beginPath(); g.arc(baker ? 34 : 26, baker ? -70 : -92, r, -1, .3); g.stroke(); }
      } else folk(g, s.tool, c, t, w, { shut: idle || lost, arms: idle || lost ? [1.75, 1.4] : baker ? [2, 1.1] : [1.8, 1.05], hold: idle || lost ? null : g => turned(g, 2, 0, -1.05, () => { edge(g, P('M-10 0H10L7 14H-7Z'), WOOD, 1.4); pen(g, P('M-10 0Q0-17 10 0'), WOOD, 2); for (const [x, y] of [[-5, -2], [1, -4], [6, -1]]) dot(g, x, y, 3.8, i2(x)); }) });
      if (kind === 'left') { for (const x of [-34, -22]) edge(g, P(`M${x - 4} 6V-22L${x}-28L${x + 4}-22V6Z`), CREAM, 1.4); rod(g, P('M-42-10H-10'), CREAM, 3); g.setLineDash([4, 4]); pen(g, P('M-4 6V-24M8 6V-24M-8-10H30'), CREAM, 2, .9); g.setLineDash([]); edge(g, P('M20-30H48V-6H20Z'), [92, 66, 48]); words(g, '½', 34, -12, 18, CREAM); }
      else if (kind) { rod(g, P('M40 4V-30'), WOOD, 4); edge(g, P('M26-56L56-54V-30L27-31Z'), [92, 66, 48]); words(g, kind === 'full' ? '↑' : '&', 41, -36, 19, CREAM); }
    });
    const n = Math.min(12, s.helpers.length); for (let i = 0; i < n; i++) { const a = -(t * .55 + i * TAU / n + w), x = p[0] + 60 * Math.cos(a), z = p[2] + 50 * Math.sin(a); card(this, x, foot, z, .62, g => { if (Math.sin(a) < 0) g.scale(-1, 1); mouse(g, c, t + i); }); }
  },
  // Little signposts, and a lantern at the last.
  flag(x, z, high, t, last) { card(this, x, 0, z, 1, g => { rod(g, P(`M0 0V${-high}`), WOOD, 3.4); if (last) { dot(g, 10, 14 - high, 22, C.ask, 22, .3); rod(g, P(`M0 ${-high}H10`), WOOD, 3); g.translate(10, 0); lantern(g, 8 - high, C.ask); } else edge(g, P(`M-6 ${-high + 2}H16L24 ${-high + 9}L16 ${-high + 16}H-6Z`), BERRY); }); },
  // Robins bring what they tell each other.
  route(p, q, top) { const high = top + 96 + .16 * Math.hypot(p[0] - q[0], p[2] - q[2]); return u => [p[0] + (q[0] - p[0]) * u, (1 - u) * p[1] + u * q[1] + (high - top) * 4 * u * (1 - u) + 7 * Math.sin(u * 14), p[2] + (q[2] - p[2]) * u]; },
  pipe(pts, fresh) { const g = this.g; g.setLineDash([1, 9]); this.line(pts, CREAM, .9 * fresh, 3); g.setLineDash([]); },
  carry(e, was, c) { const g = this.g, k = (e[2] || .6) * 1.05 + .2, f = Math.sin(performance.now() / 70 + e[0] * .02); g.save(); g.translate(e[0], e[1]); g.scale(e[0] < was[0] ? -k : k, k); edge(g, P('M-9-2L-19-5L-18 3L-9 3Z'), BARK, 1); dot(g, 0, 0, 10.800, tone(BARK, .5), 8.300); dot(g, 0, 0, 10, [136, 102, 76], 7.500); dot(g, 4, 2, 6.500, c, 5.500); dot(g, 5, -3, 1.3, [20, 16, 14]); put(g, P('M9-2L15 0L9 2Z'), STRAW); edge(g, P(`M-4-2Q-8 ${-16 * f} 3 ${-18 * f}Q6 ${-8 * f} 4-2Z`), BARK, 1); edge(g, P('M8 3H21V12H8Z'), CREAM, 1); pen(g, P('M8 3L14.500 8L21 3'), BERRY, 1); g.restore(); },
  sign(x, y, w, up) {
    const g = this.g, c = up ? [88, 62, 44] : [124, 52, 44], l = x - w - 12, r = x + w + 12; g.shadowBlur = 0; edge(g, P(`M${l + 3} ${y - 6}Q${x} ${y - 9} ${r - 2} ${y - 5}Q${r + 3} ${y + 20} ${r - 1} ${y + 47}Q${x} ${y + 50} ${l + 2} ${y + 46}Q${l - 3} ${y + 20} ${l + 3} ${y - 6}Z`), c, 2.4); pen(g, P(`M${l + 9} ${y + 1}Q${x} ${y - 3} ${r - 14} ${y + 1}M${l + 16} ${y + 44}Q${x} ${y + 45} ${r - 10} ${y + 42}`), tone(c, 1.35), 1.3);
    for (const s of [-1, 1]) for (const [dx, dy, q, k] of [[0, 0, 7, LEAF], [-7 * s, 5, 6, GRASS], [-3 * s, -5, 5, [190, 98, 50]]]) dot(g, (s < 0 ? l + 5 : r - 5) + dx, y - 4 + dy, q, up ? k : mix(k, STONE, .6), q * .62); for (const s of [-1, 1]) dot(g, s < 0 ? l + 7 : r - 7, y - 3, 2.4, BERRY);
  },
  clear(m) { const a = this.pr(m.x, 116, m.z + 82), b = this.pr(m.x, 0, m.z + 20), w = 76 * a[2]; return [a[0] - w, a[1], a[0] + w, b[1]]; },
  tall: (s, kind, k) => (s.state === 'asks' ? 92 : kind === 'circles' ? 96 : s.tool === 'claude' ? 58 : 80) * k,
  tag(r, side, title, line) {
    const g = this.g, w0 = g.measureText(title).width; g.font = '500 13px Bitter, serif'; const w = Math.max(w0, g.measureText(line).width), x = side === 'left' ? r[0] + 4 : side === 'right' ? r[2] - 4 - w : (r[0] + r[2] - w) / 2, blur = g.shadowBlur; g.shadowBlur = 0; g.fillStyle = 'rgba(44,36,27,.92)'; g.beginPath(); g.roundRect(x - 9, r[1] - 3, w + 18, r[3] - r[1] + 6, [4, 9, 4, 9]); g.fill(); g.strokeStyle = 'rgba(214,170,112,.55)'; g.lineWidth = 1.2; g.stroke(); g.shadowBlur = blur;
  },
  // The login: both of them at the gate, with the lamps lit.
  iris(t, W, H) {
    const g = this.g, k = Math.min(W / 1500, H / 900); this.sp = .3; this.cp = .95; this.sy = this.px * .1; this.cy = 1; this.far = 1500; this.cx = W / 2; this.F = Math.max(W * .8, H); this.cY = H * .395 + this.F * .097; country(this, 1, t);
    const at = (x, y, s, d) => { g.save(); g.translate(W / 2 + x * k + this.px * 18 * s, H * .84 + y * k); g.scale(s * k, s * k); d(); g.restore(); };
    [[-640, -70, 1], [-300, -120, 0], [330, -120, 3], [650, -70, 2]].forEach(([x, y, i]) => at(x, y, 1.7, () => { dot(g, 0, 2, 92, [40, 42, 26], 12, .4); HOMES[i](g, c => c, t + i, 1); }));
    at(-430, 90, 2.9, () => { dot(g, 0, 2, 36, [40, 42, 26], 6, .45); folk(g, 'claude', C.claude, t, 1, { arms: [2.1, .5 + .1 * Math.sin(t * 2)], hold: g => { dot(g, 14, -2, 17, STONE, 4); dot(g, 14, -9, 14, tone([214, 142, 78], .6), 9); dot(g, 14, -10, 13, [214, 142, 78], 8); } }); });
    at(430, 90, 2.9, () => { dot(g, 0, 2, 28, [40, 42, 26], 6, .45); folk(g, 'codex', C.codex, t, 4, { arms: [-2.5 + .25 * Math.sin(t * 5), 1.2] }); for (let i = 0; i < 5; i++) bee(g, 52 + 26 * Math.cos(t * 1.1 + i * 1.3), -84 + 26 * Math.sin(t * 1.7 + i * 2), t + i); });
    falling(this, t);
  },
};
const i2 = x => x < 0 ? BERRY : x > 3 ? [204, 122, 62] : [150, 160, 80];      // what is in the basket

// The sky when the lamps are lit; on a phone also the village.
function evening(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height; let f = g.createLinearGradient(0, 0, 0, H);
  for (const [u, k] of [[0, '#2a3b4c'], [.1, '#48566a'], [.19, '#96717a'], [.27, '#d99a74'], [.32, '#e8b48a'], [.33, '#6d6844'], [1, '#3a412c']]) f.addColorStop(u, k); g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) dot(g, W * rnd('ex' + i), 130 * rnd('ey' + i), .8 + rnd('er' + i), [255, 246, 226], undefined, .5); f = g.createRadialGradient(1010, 175, 20, 1010, 175, 220); f.addColorStop(0, 'rgba(255,240,214,.5)'); f.addColorStop(1, 'rgba(255,240,214,0)'); g.fillStyle = f; g.fillRect(780, 0, 460, 330); dot(g, 1010, 175, 42, [255, 242, 220]); dot(g, 998, 165, 8, [238, 218, 190]); dot(g, 1022, 186, 6, [238, 218, 190]);
  for (let j = 0; j < 6; j++) dot(g, W * rnd('cl' + j), 120 + 28 * j, 200 + 160 * rnd('cw' + j), [255, 214, 180], 5 + 3 * (j % 3), .2); for (let i = 0; i < 9; i++) { const x = 560 + 34 * i + 20 * rnd('sw' + i), y = 105 + 40 * rnd('sv' + i); pen(g, P(`M${x - 9} ${y - 3}Q${x - 4} ${y - 7} ${x} ${y}Q${x + 4} ${y - 7} ${x + 9} ${y - 3}`), [60, 52, 60], 2); }
  if (innerWidth >= 820) return;
  for (const [y, h, k] of [[330, 40, '#75605a'], [365, 34, '#6d6844'], [420, 26, '#5d6340']]) { g.fillStyle = k; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 40) g.lineTo(x, y - h * Math.sin(x * .007 + y)); g.lineTo(W, H); g.fill(); }
  [[600, 470, 2, .8], [800, 455, 0, .9], [1000, 470, 1, .8]].forEach(([x, y, i, s]) => { g.save(); g.translate(x, y); g.scale(s, s); HOMES[i](g, c => c, 1, 1); g.restore(); });
  for (const [tool, x] of [['claude', 690], ['codex', 910]]) { g.save(); g.translate(x, 965); g.scale(1.9, 1.9); folk(g, tool, tool === 'claude' ? [226, 108, 48] : [78, 118, 214], 1, 1, { arms: [2, 1.1] }); g.restore(); }
}
SKINS.hedgerow = Object.assign(hedgerow, { sky: evening });

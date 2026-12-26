// Sortie: decks that float above the clouds at dawn, and small pilots in armor who start from them. Claude wears the beetle, broad, with
// a horn and wing cases that open; Codex wears the kite, slim, with folding sails. Who works is in the air, who is done has landed.
// `this` is the Holo, as in skins.js. The pilots are flat and always face you.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash, tone, path } from './skins.js';
import { rnd, mix, busy, fill, card, apron, raise } from './shade.js';

export const look = {
  bad: [255, 78, 96], blend: 'source-over', wave: { holo: [255, 214, 196], claude: [255, 138, 84], codex: [122, 160, 255], blend: 'source-over' },
  quiet: '#c0c4de', small: '#cdd2ea', wrong: '#ffa3ab', needs: '#ffe56c', shadow: '#141736', names: '#fff8f0', says: '#cfd8f4', ui: '"Exo 2"',
  term: { background: '#0d1029', foreground: '#e6e8f6', cursor: '#ffd6c4', selectionBackground: '#ffd6c444', black: '#1a1e42', red: '#ff6e7e', green: '#8fe0b4', yellow: '#ffe05c', blue: '#8fb0ff', magenta: '#e2a0e6', cyan: '#94e6f2', white: '#f2f3fb',
    brightBlack: '#7f87ae', brightRed: '#ffa3ab', brightGreen: '#b8f0d0', brightYellow: '#ffee9e', brightBlue: '#b8ccff', brightMagenta: '#f0c4f2', brightCyan: '#c0f3fa', brightWhite: '#ffffff' },
};

const NIGHT = [22, 25, 58], SLATE = [74, 82, 126], DECK = [92, 101, 148], IVORY = [247, 240, 230], SILVER = [208, 216, 234], STEEL = [140, 150, 184], ICE = [168, 238, 250], ROSE = [244, 164, 164], DOWN = -34;
const P = d => new Path2D(d), AIR = 118, LAND = 46, SIZE = .92;
const ink = (g, p, c, w = 2.2) => { g.strokeStyle = rgba(NIGHT, 1); g.lineWidth = w * 2; g.lineJoin = g.lineCap = 'round'; g.stroke(p); g.fillStyle = rgba(c, 1); g.fill(p); };
const bar = (g, p, c, w) => { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = rgba(NIGHT, 1); g.lineWidth = w + 4; g.stroke(p); g.strokeStyle = rgba(c, 1); g.lineWidth = w; g.stroke(p); };
const paint = (g, p, c, a = 1) => { g.fillStyle = rgba(c, a); g.fill(p); };
const mirror = (g, f) => { for (const s of [-1, 1]) { g.save(); g.scale(s, 1); f(s); g.restore(); } };
const box = (x, y, w, q, r = 2) => { const p = new Path2D(); p.roundRect(x, y, w, q, r); return p; };

// ---- the pilots ----

const BEETLE = {
  fan: P('M8-66C34-104 78-96 84-70C70-60 58-44 34-34C22-40 12-52 8-66Z'), rib: P('M8-66C34-84 60-82 84-70M8-64C30-66 46-56 56-46'), shell: P('M4-72C34-82 52-54 42-18C26-22 8-42 4-60Z'), stripe: P('M12-69C32-68 42-50 39-30C36-46 26-58 12-62Z'),
  leg: P('M3-36H19L21-14L24 0H3L4-14Z'), boot: P('M3-13H22L25 0H3Z'), body: P('M-22-68H22L18-34H-18Z'), plate: P('M-22-68L0-46L22-68L20-56L0-36L-20-56Z'), pad: P('M14-70C18-84 42-80 40-58C32-54 20-56 14-62Z'),
  head: P('M-16-68C-20-96 20-96 16-68Z'), horn: P('M-4-88C-4-106 8-118 24-114C14-108 8-100 7-87Z'), jaw: P('M-13-73H13L9-66H-9Z'), band: box(-14, -83, 28, 8, 4), glow: box(-11, -81, 22, 3.6, 2),
};
const KITE = {
  sail: P('M4-66L64-100L50-58L30-34L8-40Z'), low: P('M8-44L36-34L24-12Z'), ribs: P('M6-60L56-78M8-50L46-54'), leg: P('M1-42H11L10-16L13 0H2L2-16Z'), shin: P('M2-18H10.500L13 0H2Z'), body: P('M-15-70H15L9-40H-9Z'), sash: P('M-15-70H-6L10-44L9-40H3Z'), fin: P('M11-71L31-82L22-60Z'),
  head: P('M-10-70L-12-84L0-96L12-84L10-70Z'), crest: P('M4-95L-34-112L-10-84Z'), lens: P('M-9-83L0-88L9-83L0-77Z'), glow: P('M-6-83L0-86L6-83L0-80Z'),
};
// how: open (wings, 0 to 1), jet (0 to 1), dark (no light behind the visor), arms: [left, right], part: only this half
function pilot(g, tool, c, t, w, { open = 0, jet = 0, dim, arms = [1.9, 1.24], wild } = {}) {
  const beetle = tool === 'claude', a = beetle ? BEETLE : KITE, shine = dim ? [70, 78, 112] : wild ? C.bad : ICE, flap = open * (.06 * Math.sin(t * (beetle ? 23 : 3) + w));
  mirror(g, s => {
    if (beetle) {
      if (open > .05) { g.save(); g.translate(8, -66); g.rotate(flap * 2.4); g.scale(open, open); g.translate(-8, 66); paint(g, a.fan, ICE, .5); g.strokeStyle = rgba([255, 255, 255], .85); g.lineWidth = 1.6; g.stroke(a.fan); g.stroke(a.rib); g.restore(); }
      g.save(); g.translate(6, -70); g.rotate(-.95 * open + .28); g.translate(-6, 70); ink(g, a.shell, tone(c, s < 0 ? 1.08 : .88)); paint(g, a.stripe, IVORY); g.restore();
    } else { g.save(); g.translate(5, -62); g.rotate((1 - open) * .95 + flap); g.scale(.5 + .5 * open, .8 + .2 * open); g.translate(-5, 62); ink(g, a.low, tone(c, .74)); ink(g, a.sail, tone(c, s < 0 ? 1.12 : .92)); g.strokeStyle = rgba(SILVER, .95); g.lineWidth = 2; g.stroke(a.ribs); g.restore(); }
  });
  if (jet) for (const x of beetle ? [-13, 13] : [-7, 7]) { const l = (26 + 9 * Math.sin(t * 31 + x)) * jet, y = 2; g.fillStyle = rgba(ICE, .55); g.beginPath(); g.moveTo(x - 8, y); g.quadraticCurveTo(x - 5, y + l * .7, x, y + l * 1.35); g.quadraticCurveTo(x + 5, y + l * .7, x + 8, y); g.fill(); g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x, y + l * .8); g.lineTo(x + 4, y); g.fill(); }
  mirror(g, () => { ink(g, a.leg, beetle ? IVORY : SILVER); paint(g, beetle ? a.boot : a.shin, tone(c, .84)); });
  arms.forEach((v, i) => { const x = (i ? 1 : -1) * (beetle ? 25 : 17); g.save(); g.translate(x, -63); g.rotate(v); bar(g, P('M0 0H13'), beetle ? IVORY : SILVER, beetle ? 9 : 6); bar(g, P('M15 0H25'), tone(c, .9), beetle ? 11 : 7); g.restore(); });
  ink(g, a.body, c); paint(g, beetle ? a.plate : a.sash, beetle ? IVORY : SILVER); mirror(g, s => { ink(g, beetle ? a.pad : a.fin, beetle ? tone(c, s < 0 ? 1.12 : .95) : SILVER); });
  if (beetle) { ink(g, a.horn, IVORY); ink(g, a.head, c); paint(g, a.jaw, IVORY); paint(g, a.band, NIGHT); paint(g, a.glow, shine); }
  else { ink(g, a.crest, c); ink(g, a.head, SILVER); paint(g, a.lens, NIGHT); paint(g, a.glow, shine); }
}

const smoke = (g, x, y, r, c, t, n, dx, dy, a = .8) => { for (let i = 0; i < n; i++) { const u = (t * .3 + i / n) % 1; g.fillStyle = rgba(c, a * (1 - u)); g.beginPath(); g.arc(x + dx * u + 6 * Math.sin(i * 2 + 5 * u), y + dy * u, r * (.45 + u), 0, TAU); g.fill(); } };
const words = (g, s, x, y, size, c) => { g.font = `700 ${size}px Oxanium, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = rgba(NIGHT, 1); g.lineWidth = size * .3; g.strokeText(s, x, y); g.fillStyle = rgba(c, 1); g.fillText(s, x, y); };

// A small drone: the helpers, and the one that carries things between the decks.
function drone(g, c, t) { g.fillStyle = 'rgba(168,238,250,.55)'; for (const x of [-17, 17]) { g.beginPath(); g.ellipse(x, -9, 12 * Math.abs(Math.cos(t * 19 + x)) + 3, 2.6, 0, 0, TAU); g.fill(); } bar(g, P('M-17-6H17'), SILVER, 3); ink(g, P('M-9-9H9L6 5H-6Z'), c); paint(g, box(-5, -4, 10, 3.6), ICE); }

// ---- what stands on the decks ----

const lamp = (g, x, y, r, c, a) => { g.fillStyle = rgba(c, .26 * a); g.beginPath(); g.arc(x, y, r * 2.8, 0, TAU); g.fill(); g.fillStyle = rgba(c, a); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const BUILT = [
  (g, k, t, on) => {                                       // a tower with a radar that turns
    ink(g, P('M-17 0L-11-84H11L17 0Z'), k(STEEL)); paint(g, P('M2 0V-84H11L17 0Z'), k(SLATE)); ink(g, P('M-38-116H38L26-84H-26Z'), k(IVORY)); paint(g, P('M-33-111H33L26-92H-26Z'), on ? mix(ICE, SLATE, .25) : k(NIGHT)); g.strokeStyle = rgba(k(IVORY), 1); g.lineWidth = 2.4; g.stroke(P('M-11-112V-90M11-112V-90')); ink(g, P('M-42-122H42V-115H-42Z'), k([214, 112, 96]));
    bar(g, P('M0-124V-140'), k(STEEL), 4); const s = Math.cos(t * 1.3 * (on ? 1 : 0) + .4); ink(g, P(`M${-34 * s}-156Q0-${132} ${34 * s}-156Q0-${146} ${-34 * s}-156Z`), k(SILVER)); lamp(g, 0, -144, 3.4, on ? C.bad : k(STEEL), on ? .5 + .5 * Math.sin(t * 4) : .6); ink(g, box(-58, -26, 34, 26), k(DECK)); ink(g, box(26, -34, 40, 34), k(STEEL)); paint(g, box(32, -27, 28, 9), k(NIGHT));
  },
  (g, k, t, on) => {                                       // a hangar, with somebody's light on inside
    ink(g, P('M-88 0V-34C-84-104 84-104 88-34V0Z'), k(STEEL)); g.strokeStyle = rgba(k(SLATE), 1); g.lineWidth = 3; g.stroke(P('M-74-56C-50-88 50-88 74-56M-84-34H84')); ink(g, P('M-56 0V-28C-52-68 52-68 56-28V0Z'), on ? [120, 104, 150] : k(NIGHT)); if (on) paint(g, P('M-56 0L-26-58H26L56 0Z'), [255, 222, 206], .5); for (const x of [-34, 0, 34]) bar(g, P(`M${x} 0V-13`), k(SILVER), 4); ink(g, P('M-22-92H22L16-80H-16Z'), k([214, 112, 96])); lamp(g, 0, -98, 3.4, on ? ICE : k(STEEL), 1);
  },
  (g, k, t, on) => {                                       // tanks, and a crane that swings
    for (const [x, q] of [[-70, 58], [-36, 72]]) { ink(g, box(x, -q, 32, q, 14), k(IVORY)); paint(g, box(x + 18, -q + 3, 11, q - 5, 7), k(SILVER)); paint(g, box(x, -q * .6, 32, 9, 0), k([214, 112, 96])); }
    const a = on ? 30 * Math.sin(t * .6) : 18; bar(g, P('M34 0V-126M20 0L34-40L48 0'), k(STEEL), 6); bar(g, P(`M${8 - a * .2}-118L${84 + a * .3}-132`), k(STEEL), 5); bar(g, P(`M34-146L${80 + a * .3}-132M34-146L10-118`), k(SILVER), 1.6); bar(g, P(`M${74 + a * .3}-130V${-72 - a * .6}`), k(SILVER), 1.6); ink(g, box(60 + a * .3, -74 - a * .6, 28, 20), k(DECK));
  },
];
const given = new Map(), built = id => { if (!given.has(id)) given.set(id, given.size % BUILT.length); return BUILT[given.get(id)]; };

// ---- the clouds ----

const PUFF = P('M-92 14C-120 10-116-24-84-20C-80-52-36-58-24-32C-10-66 44-62 48-28C74-46 108-18 88 6C84 18 40 16 20 16C-10 20-60 20-92 14Z'), LIT = P('M-84-14C-76-44-38-50-26-26C-10-58 40-54 44-22C22-36 4-24-10-12C-34-28-62-24-84-14Z');
function clouds(h, q, t) {
  const g = h.g; let z = 760 * q;
  for (let j = 0; j < 9; j++) {
    const u = j / 8, y = -150 + 60 * (1 - u), c = mix([236, 160, 170], [116, 110, 176], u), top = mix([255, 208, 196], [156, 148, 208], u), n = 8, wide = 400 * q, slip = t * (4 + 5 * u) * (j % 2 ? 1 : .7) + j * 170;
    for (let i = 0; i < n; i++) { const x = (((i * wide + slip + 150 * rnd('c' + j + i)) % (n * wide)) + n * wide) % (n * wide) - n * wide / 2, e = h.pr(x, y, z), k = e[2] * q * (1.5 + .9 * rnd('k' + j + i)); if (e[0] < -170 * k || e[0] > innerWidth + 170 * k || e[1] > innerHeight + 90 * k) continue; g.save(); g.translate(e[0], e[1]); g.scale(k * (i % 2 ? 1 : -1), k); g.fillStyle = rgba(c, j ? .55 : .95); g.fill(PUFF); if (i % 2) { g.fillStyle = rgba(top, .6); g.fill(LIT); } else { g.scale(-1, 1); g.fillStyle = rgba(top, .6); g.translate(8, 0); g.fill(LIT); } g.restore(); }
    z -= 205 * q;
  }
}

const kinds = new WeakMap(), dark = new Set(), flies = (s, kind) => !dark.has(s.machine) && (s.state === 'asks' || kind === 'circles' || busy(s) && !['stopped', 'silent', 'left'].includes(kind));
const sortie = {
  found: new Map(),                                         // what patrol said in the picture before
  place(s, m, i, n, t) { const up = flies(s, sortie.found.get(s.key)), p = apron(s, m, i, n, (up ? AIR : LAND) + (dark.has(s.machine) ? DOWN : 0), t), w = hash(s.key) * TAU; if (up) p[1] += 7 * Math.sin(t * 1.5 + w); return p; },
  ground(t) { raise(this); clouds(this, this.far / 1500, t); sortie.found = sortie.next || new Map(); sortie.next = new Map(); },
  // Buoys with lights show the way from deck to deck, and a drone flies along with a crate.
  road(a, b, up, t) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], from = R * 1.08, len = d - 2 * from, n = Math.max(2, Math.round(len / (46 * Math.max(1, (this.far / 1550) ** 1.8)))); if (len < 20) return;
    const at = (s, o) => [a.x + u[0] * (from + s) - u[1] * o, a.z + u[1] * (from + s) + u[0] * o], run = (t * .7) % 1 * (n + 3);
    for (let i = 0; i <= n; i++) for (const o of [-24, 24]) { const [x, z] = at(len * i / n, o), hot = up && Math.abs(run - i) < 1; if (!up && i % 2) continue; card(this, x, (up ? -4 : -26) + 3 * Math.sin(t * 1.6 + i + o), z, .8, g => { ink(g, P('M-7-4H7L4 7H-4Z'), up ? STEEL : SLATE); lamp(g, 0, -8, hot ? 5 : 3.6, up ? hot ? [255, 255, 255] : ICE : C.bad, up || Math.sin(t * 3 + i) > 0 ? 1 : .3); }); }
    if (up) { const v = (t * .06 + hash(String(b.x))) % 2, [x, z] = at(len * (v > 1 ? 2 - v : v), 0); card(this, x, 22 + 4 * Math.sin(t * 2), z, 1, g => { ink(g, box(-9, 4, 18, 13), [214, 112, 96]); drone(g, SLATE, t); }); }
  },
  platform(m, machine, list, t) {
    const g = this.g, up = machine.up, y = up ? 0 : DOWN, work = list.filter(busy).length, hot = list.some(s => s.state === 'asks'), k = up ? c => c : c => mix(c, [58, 62, 104], .72); up ? dark.delete(machine.id) : dark.add(machine.id);
    const ten = (r, y, from = 0, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI + .157 + (from + i) * TAU / 10; return this.pr(m.x + r * Math.cos(a), y, m.z + r * Math.sin(a)); });
    // Its engines, below.
    for (const [x, z] of [[-110, -60], [110, -60], [0, -140]]) { const e = this.pr(m.x + x, y - 62, m.z + z), r = (30 + 4 * Math.sin(t * 9 + x)) * e[2]; g.fillStyle = rgba(up ? ICE : C.bad, up ? .2 : .1); g.beginPath(); g.ellipse(e[0], e[1] + r * .4, r * 1.5, r, 0, 0, TAU); g.fill(); fill(g, [[-20, -30], [20, -30], [14, -54], [-14, -54]].map(([a, b]) => this.pr(m.x + x + a, y + b, m.z + z)), k(SLATE)); if (up) { g.fillStyle = rgba([240, 253, 255], .95); g.beginPath(); g.ellipse(e[0], e[1], r * .42, r * .2, 0, 0, TAU); g.fill(); } }
    path(g, [...ten(R * 1.07, y, 0, 5), ...ten(R * .96, y - 36, 0, 5).reverse()]); g.fillStyle = rgba(k([50, 56, 98]), 1); g.fill(); path(g, [...ten(R * 1.07, y, 0, 5), ...ten(R * 1.05, y - 9, 0, 5).reverse()]); g.fillStyle = rgba(k([214, 112, 96]), 1); g.fill();
    fill(g, ten(R * 1.07, y), k(SILVER)); fill(g, ten(R * 1.03, y), k(DECK)); fill(g, this.ring({ x: m.x - 26, z: m.z + 24 }, R * .72, y, 0, TAU, 36), k([106, 116, 164]), .7);
    const mark = k(IVORY); this.line(this.ring(m, R * .8, y, 0, TAU, 60), mark, up ? .55 : .25, 2.4); g.setLineDash([9, 9]); this.line(this.ring(m, R * .5, y, 0, TAU, 48), mark, up ? .5 : .2, 1.8); g.setLineDash([]);
    for (let i = 0; i < 4; i++) { const a = -Math.PI / 2 + (i - 1.5) * .8, o = (r, v) => this.pr(m.x + r * Math.cos(a) - v * Math.sin(a), y, m.z + r * Math.sin(a) + v * Math.cos(a)); this.line([o(R * .9, -11), o(R * .98, 0), o(R * .9, 11)], mark, up ? .8 : .3, 2.6); }
    for (let i = 0; i < 20; i++) { const a = i * TAU / 20, e = this.pr(m.x + R * 1.035 * Math.cos(a), y + 5, m.z + R * 1.035 * Math.sin(a)), on = up ? hot ? Math.sin(t * 7 - i * .6) > -.2 : Math.abs((t * 5) % 20 - i) < 1.4 || i % 2 : i % 5 === 0 && Math.sin(t * 2.4) > 0; if (on) lamp(g, e[0], e[1], (hot ? 5.4 : 3.6) * e[2] + .6, up ? hot ? C.ask : ICE : C.bad, 1); }
    fill(g, this.ring({ x: m.x + 14, z: m.z + 78 }, 74, y, 0, TAU, 22), NIGHT, .3); const make = built(machine.id); card(this, m.x, y, m.z + 88, 1.02, g => make(g, k, t + Math.abs(m.x), up ? 1 + work : 0));
    if (!up) card(this, m.x, y, m.z - 30, 1.3, g => { ink(g, P('M-44-6L-38-30H38L44-6Z'), C.bad); words(g, 'NO SIGNAL', 0, -13, 12.5, IVORY); });
  },
  stuck(p, e, kind) { kinds.set(p, kind); },                // the pilot shows it itself, and that is drawn next
  agent(s, p, e, t) {
    const g = this.g, lost = dark.has(s.machine), kind = lost ? null : kinds.get(p), dead = s.state === 'failed', asks = s.state === 'asks' && !lost, w = hash(s.key) * TAU, idle = s.quiet && !asks, deck = lost ? DOWN : 0; if (kind) sortie.next?.set(s.key, kind);
    const c = lost ? mix(C[s.tool], [92, 96, 138], .74) : dead ? mix(C[s.tool], [66, 66, 84], .7) : idle || kind === 'silent' ? mix(C[s.tool], SLATE, .42) : C[s.tool], air = Math.max(0, Math.min(1, (p[1] - LAND - deck) / (AIR - LAND)));
    let [x, y, z] = p; if (kind === 'circles') { const a = t * 1.5 + w; x += 42 * Math.cos(a); z += 42 * Math.sin(a); }
    fill(g, this.ring({ x: x + 6 * air, z }, 27 - 8 * air, deck + 1, 0, TAU, 18), NIGHT, .42 - .18 * air);
    if (asks) {                                             // a beacon on the deck, and its light up to the sky
      const a = this.pr(p[0], deck, p[2]), b = this.pr(p[0], 430, p[2]), v = (30 + 4 * Math.sin(t * 5)) * e[2], q = g.createLinearGradient(0, a[1], 0, b[1]); q.addColorStop(0, rgba(C.ask, .78)); q.addColorStop(1, rgba(C.ask, 0)); g.fillStyle = q; g.beginPath(); g.moveTo(a[0] - v * .7, a[1]); g.lineTo(a[0] + v * .7, a[1]); g.lineTo(b[0] + v * 1.5, b[1]); g.lineTo(b[0] - v * 1.5, b[1]); g.fill();
      for (let i = 0; i < 3; i++) { const u = (t * .5 + i / 3) % 1; this.line(this.ring({ x: p[0], z: p[2] }, 22 + 62 * u, deck + 1, 0, TAU, 32), C.ask, 1 - u, 3.2); }
    }
    if (kind === 'circles') { const at = { x: p[0], z: p[2] }; g.setLineDash([7, 7]); this.line(this.ring(at, 42, p[1] - 34, 0, TAU, 36), IVORY, .8, 2); g.setLineDash([]); this.around({ x: p[0], z: p[2] }, C.bad, t); }
    const half = p => { g.save(); g.beginPath(); g.rect(-110, p ? -47 : -160, 220, p ? 80 : 113); g.clip(); };
    card(this, x, y - 46, z, asks ? SIZE * 1.1 : SIZE, g => {
      if (dead) { smoke(g, 14, -62, 14, [62, 60, 82], t + w, 6, 34, -84, .8); g.rotate(.2); pilot(g, s.tool, c, t, w, { wild: true, arms: [1.75, 1.45] }); g.fillStyle = rgba([255, 226, 214], .9); for (let i = 0; i < 4; i++) { const u = (t * 1.3 + i / 4) % 1; g.fillRect(12 + 24 * u * (i % 2 ? 1 : -.6), -56 - 30 * u + 60 * u * u, 3, 3); } return; }
      if (kind === 'stopped') {                             // on one knee, with its panels open
        g.save(); g.translate(0, 13); g.scale(1, .86); pilot(g, s.tool, c, t, w, { dim: Math.sin(t * 9) > -.6, open: .25, arms: [1.9, .8] }); g.restore(); ink(g, P('M-34-34L-19-46L-15-26L-30-16Z'), SILVER); ink(g, P('M20-30H48V0H20Z'), C.bad); paint(g, P('M29-23H39V-17H29Z'), IVORY); g.strokeStyle = rgba(C.bad, 1); g.lineWidth = 3; g.stroke(P('M-6-44C-26-60-44-30-30-8M4-42C20-52 36-46 34-30')); if (Math.sin(t * 13) > .3) { g.strokeStyle = rgba(IVORY, 1); g.lineWidth = 2.4; g.stroke(P('M-8-54L-2-46L-9-44L-1-34M8-58L4-50L11-47')); } return;
      }
      if (kind === 'left') {                                // the upper half still hangs in its frame
        bar(g, P('M-44 2V-128H44V2'), STEEL, 5); half(true); pilot(g, s.tool, c, t, w, { arms: [1.7, 1.45] }); g.restore(); const q = 17 + 2 * Math.sin(t * 1.2); bar(g, P(`M-14-126V${-88 - q * .3}M14-126V${-88 - q * .3}`), SILVER, 2); g.save(); g.translate(0, -q); half(false); g.globalAlpha = .42; pilot(g, s.tool, mix(c, IVORY, .3), t, w, { dim: true, arms: [1.7, 1.45] }); g.globalAlpha = 1; g.restore(); g.restore(); words(g, '½', 58, -58, 23, IVORY); return;
      }
      if (kind === 'silent') { ink(g, P('M22 0V-30H50V0Z'), STEEL); lamp(g, 36, -21, 4, [130, 142, 190], .5 + .4 * Math.sin(t * 1.4)); pilot(g, s.tool, c, t, w, { dim: true, arms: [1.68, 1.46] }); bar(g, P('M10-40C34-44 24-20 30-14'), SLATE, 3.4); words(g, '...', 0, -124, 26, IVORY); return; }
      const lean = air * (asks ? .04 * Math.sin(t * 6) : .13 * Math.sin(t * .9 + w)); g.translate(0, -40); g.rotate(kind === 'circles' ? .3 : lean); g.translate(0, 40);
      const go = busy(s) && air > .3, wave = -.95 + .4 * Math.sin(t * 8); pilot(g, s.tool, c, t, w, { open: air, jet: air, dim: idle || lost, arms: asks ? [1.9, wave] : go ? s.state === 'command' ? [.1 + Math.PI, .05] : [2.5 + .2 * Math.sin(t * 3 + w), .5 + .3 * Math.sin(t * 3.4 + w)] : [1.76, 1.38] });
      if (go && s.state === 'command') { g.strokeStyle = rgba(ICE, .95); g.lineWidth = 2.4; for (let i = 0; i < 3; i++) { const r = 9 + 11 * ((t * 1.3 + i / 3) % 1); g.beginPath(); g.arc(44, -63, r, -.8, .8); g.stroke(); } }
      if (kind && kind !== 'circles') words(g, kind === 'full' ? '↑' : '&', 44, -98, 25, IVORY);
    });
    const n = Math.min(12, s.helpers.length); for (let i = 0; i < n; i++) { const a = t * .9 + i * TAU / n + w; card(this, x + 66 * Math.cos(a), y + 8 * Math.sin(a * 2 + i), z + 52 * Math.sin(a), .62, g => drone(g, c, t + i)); }
  },
  flag(x, z, high, t, last) { card(this, x, 0, z, 1, g => { bar(g, P(`M0 0V${-high}`), SILVER, 3); ink(g, P('M-9 0L-5-9H5L9 0Z'), STEEL); lamp(g, 0, -high, last ? 9 : 6, last ? C.ask : ICE, .7 + .3 * Math.sin(t * 4)); }); },
  // What they tell each other leaves a trail in the cold air.
  route(p, q, top) { const high = top + 150 + .18 * Math.hypot(p[0] - q[0], p[2] - q[2]); return u => [p[0] + (q[0] - p[0]) * u, (1 - u) * p[1] + u * q[1] + (high - top) * 4 * u * (1 - u), p[2] + (q[2] - p[2]) * u]; },
  pipe(pts, fresh) { const c = [255, 250, 246]; this.line(pts, c, .16 * fresh, 11); this.line(pts, c, .28 * fresh, 6); this.line(pts, c, .85 * fresh, 2); },
  carry(e, was, c) { const g = this.g, k = (e[2] || .6) * 1.25 + .3; g.save(); g.translate(e[0], e[1]); g.rotate(Math.atan2(e[1] - was[1], e[0] - was[0])); g.scale(k, k); ink(g, P('M17 0L-11-11L-5 0L-11 11Z'), c, 1.8); paint(g, P('M17 0L-11-11L-5 0Z'), tone(c, 1.4)); g.restore(); },
  sign(x, y, w, up) { const g = this.g, l = x - w - 16, r = x + w + 16; g.shadowBlur = 0; ink(g, P(`M${l + 10} ${y - 5}H${r}L${r - 10} ${y + 47}H${l}Z`), up ? [40, 46, 92] : [112, 34, 62], 2); fill(g, [[l + 10, y - 5], [l + 17, y - 5], [l + 7, y + 47], [l, y + 47]], up ? [255, 176, 150] : C.bad); g.strokeStyle = rgba(up ? STEEL : [220, 120, 140], .8); g.lineWidth = 1.2; g.stroke(P(`M${l + 24} ${y - 1}H${r - 6}`)); },
  clear(m) { const a = this.pr(m.x, 118, m.z + 88), b = this.pr(m.x, 0, m.z + 20), w = 76 * a[2]; return [a[0] - w, a[1], a[0] + w, b[1]]; },
  tall: (s, kind, k) => (s.state === 'asks' || busy(s) ? 72 : 60) * k,
  tag(r, side, title, line) {
    const g = this.g, w0 = g.measureText(title).width; g.font = '500 13px "Exo 2", sans-serif'; const w = Math.max(w0, g.measureText(line).width), x = side === 'left' ? r[0] + 4 : side === 'right' ? r[2] - 4 - w : (r[0] + r[2] - w) / 2, y0 = r[1] - 3, y1 = r[3] + 3;
    const blur = g.shadowBlur; g.shadowBlur = 0; path(g, [[x - 5, y0], [x + w + 13, y0], [x + w + 6, y1], [x - 12, y1]]); g.fillStyle = 'rgba(22,25,58,.9)'; g.fill(); g.strokeStyle = 'rgba(168,186,236,.5)'; g.lineWidth = 1.1; g.stroke(); g.shadowBlur = blur;
  },
  // The login: both of them hover in front of the sun.
  iris(t, W, H) {
    const g = this.g, k = Math.min(W / 1500, H / 900); this.sp = .3; this.cp = .95; this.sy = this.px * .1; this.cy = 1; this.far = 1500; this.cx = W / 2; this.cY = H * .52; this.F = Math.max(W * .8, H); clouds(this, 1, t);
    const at = (x, y, s, d) => { g.save(); g.translate(W / 2 + x * k + this.px * 20 * s, H * .72 + y * k + 10 * k * Math.sin(t * 1.2 + x)); g.scale(s * k, s * k); d(); g.restore(); };
    for (let i = 0; i < 6; i++) at(-640 + 256 * i, -430 + 60 * Math.sin(i * 2.2), .62, () => pilot(g, i % 2 ? 'codex' : 'claude', mix(C[i % 2 ? 'codex' : 'claude'], [170, 140, 190], .35), t, i, { open: 1, jet: 1, arms: [2.4, .6] }));
    at(-440, 60, 3, () => { g.rotate(.05); pilot(g, 'claude', C.claude, t, 1, { open: 1, jet: 1, arms: [2.2, .2 + .2 * Math.sin(t * 2)] }); }); at(440, 60, 3, () => { g.rotate(-.05); pilot(g, 'codex', C.codex, t, 4, { open: 1, jet: 1, arms: [2.9 + .2 * Math.sin(t * 2), .8] }); });
  },
};

// The sky before the sun is quite up.
function dawn(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height; let f = g.createLinearGradient(0, 0, 0, H);
  for (const [u, k] of [[0, '#1b1e4c'], [.13, '#3f3b78'], [.22, '#8c6296'], [.3, '#ea9f9f'], [.35, '#c98aa6'], [.55, '#8579b4'], [1, '#4b4c8e']]) f.addColorStop(u, k); g.fillStyle = f; g.fillRect(0, 0, W, H);
  f = g.createRadialGradient(W * .56, 290, 0, W * .56, 290, 520); f.addColorStop(0, 'rgba(255,238,226,.95)'); f.addColorStop(.12, 'rgba(255,214,196,.7)'); f.addColorStop(1, 'rgba(255,190,180,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H * .5);
  g.fillStyle = '#fff'; for (let i = 0; i < 120; i++) { const y = 190 * rnd('sy' + i) ** 1.6; g.globalAlpha = (1 - y / 200) * (.3 + .7 * rnd('sa' + i)); g.beginPath(); g.arc(W * rnd('sx' + i), y, .7 + rnd('sr' + i), 0, TAU); g.fill(); } g.globalAlpha = 1;
  for (let j = 0; j < 7; j++) { g.fillStyle = `rgba(${[255, 205, 195]},${.1 + .05 * (j % 3)})`; const y = 130 + j * 24, x = W * rnd('bx' + j); g.beginPath(); g.ellipse(x, y, 380 + 200 * rnd('bw' + j), 5 + 3 * (j % 3), 0, 0, TAU); g.fill(); }
  if (innerWidth >= 820) return;
  for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) { g.save(); g.translate(i * 330 - 60 + 140 * rnd('p' + i + j), 400 + j * 100); g.scale(1.7, 1.7); g.fillStyle = rgba(mix([240, 176, 178], [116, 110, 176], j / 6), .7); g.fill(PUFF); g.fillStyle = rgba([255, 226, 216], .3); g.fill(LIT); g.restore(); }
  for (const [tool, x] of [['claude', 690], ['codex', 920]]) { g.save(); g.translate(x, 900); g.scale(1.7, 1.7); pilot(g, tool, tool === 'claude' ? [255, 124, 58] : [84, 128, 255], 1, 1, { open: 1, jet: 1 }); g.restore(); }
}
SKINS.sortie = Object.assign(sortie, { sky: dawn });

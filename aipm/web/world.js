// The living picture behind everything. Each project this person may see is something in it, and what Claude reads shows there at once.
// This file keeps the places, the movement and the names; how it looks is up to a world (murmur, mercury, relief, skyline, strings).
import { h } from './util.js';

export const hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); x ^= x >>> 15; x = Math.imul(x, 2246822507); return ((x ^ x >>> 13) >>> 0) / 4294967296; };
export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
export const rgba = (hex, a) => `rgba(${rgb(hex).map(x => Math.round(x * 255)).join(',')},${a})`;
export const mix = (a, b, k) => '#' + rgb(a).map((x, i) => Math.round((x + (rgb(b)[i] - x) * k) * 255).toString(16).padStart(2, '0')).join('');
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const MOST = 64;                                   // so many projects fit into a picture

export function program(gl, vertex, fragment) {
  const p = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const at = {};
  return { p, u: name => at[name] ??= gl.getUniformLocation(p, name) };
}

// Circles that do not touch, those of one group close to each other, as large as the room allows, with a line below each for its name.
export function pack(items, room, name = 30) {
  const W = room.w - 24, H = Math.max(30, room.h - name), wide = clamp(W / H, .4, 4), groups = [...new Set(items.map(i => i.group))], G = new Map(), start = Math.sqrt(items.length) * 16;
  groups.forEach((g, n) => { const a = n / groups.length * 6.283 + .6; G.set(g, { x: Math.cos(a) * start * Math.sqrt(wide), y: Math.sin(a) * start / Math.sqrt(wide) }); });
  for (const i of items) { i.pr = 5.5 + 2 * i.files ** .3; const g = G.get(i.group), a = i.seed * 6.283; i.px = g.x + Math.cos(a) * 20 * i.seed; i.py = g.y + Math.sin(a) * 20 * i.seed; }
  let below = name ? 9 : 0, k = 1, box;
  for (let round = 0; round < 3; round++) {
    const steps = round ? 110 : 200;
    for (let step = 0; step < steps; step++) {
      const cool = 1 - step / steps;
      for (const g of G.values()) g.sx = g.sy = g.n = 0;
      for (const i of items) { const g = G.get(i.group); g.sx += i.px; g.sy += i.py; g.n++; }
      for (const i of items) {
        const g = G.get(i.group);
        i.px += ((g.sx / g.n - i.px) * .035 - i.px * .02 / wide) * cool; i.py += ((g.sy / g.n - i.py) * .035 - i.py * .02 * wide) * cool;
      }
      for (let turn = 0; turn < 3; turn++) for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
        const A = items[a], B = items[b], dx = B.px - A.px || .01, dy = B.py - A.py || .01, d = Math.hypot(dx, dy), least = A.pr + B.pr + (name ? 4 : 2) + (A.group === B.group ? 0 : 5) + below * (dy / d) ** 2;
        if (d < least) { const m = (least - d) / d / 2; A.px -= dx * m; A.py -= dy * m; B.px += dx * m; B.py += dy * m; }
      }
    }
    box = [Math.min(...items.map(i => i.px - i.pr)), Math.max(...items.map(i => i.px + i.pr)), Math.min(...items.map(i => i.py - i.pr)), Math.max(...items.map(i => i.py + i.pr))];
    k = Math.min(W / (box[1] - box[0]), H / (box[3] - box[2]), Math.min(W, H) * .36 / Math.max(...items.map(i => i.pr)));
    if (name) below = clamp(20 / k, 0, 34);                // now it is known how much a name takes
  }
  // What is left over is shared out between them, so that they fill the room.
  const [x0, x1, y0, y1] = box, sx = clamp(W * .97 / ((x1 - x0) * k), 1, 1.35), sy = clamp(H / ((y1 - y0) * k), 1, 1.25);
  for (const i of items) {
    const far = Math.max(0, W / 2 - i.pr * k), up = Math.max(0, H / 2 - i.pr * k);
    i.tx = room.x + room.w / 2 + clamp((i.px - (x0 + x1) / 2) * k * sx, -far, far); i.ty = room.y + H / 2 + clamp((i.py - (y0 + y1) / 2) * k * sy, -up, up); i.tr = i.pr * k;
    i.nx = 0; i.ny = 1; i.turn_ = 0;                      // the name stands below it
  }
}

export class Stage {
  constructor(box, { small = false, pick } = {}) {
    Object.assign(this, { box, small, pick, items: [], flights: [], t: 0, last: 0, flow: 0, thinking: false, gather: small ? 1 : 0, open: small, call: { x: 0, y: 0, r: 40, k: 0, until: 0 }, trail: [], ptr: { x: -9999, y: -9999, vx: 0, on: 0 },
      from: { x: 0, y: 0 }, room: { x: 0, y: 0, w: 100, h: 100 }, fine: 1, slow: 0, dirty: 9 });
    this.names = small ? null : h('div', { class: 'names', role: 'group', 'aria-label': 'Your projects' });
    this.calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
    this.frame = this.frame.bind(this);
    if (!small) {
      addEventListener('pointermove', e => { const p = this.ptr; p.vx = e.clientX - p.x; p.x = e.clientX; p.y = e.clientY; p.on = e.pointerType === 'mouse' ? 1 : p.on; this.world?.move?.(e); this.dirty = 3; }, { passive: true });
      document.documentElement.addEventListener('pointerleave', () => { this.ptr.x = this.ptr.y = -9999; });
      addEventListener('resize', () => this.size());
    }
    this.raf = requestAnimationFrame(this.frame);
  }

  end() { cancelAnimationFrame(this.raf); this.world?.end?.(); this.gone = true; }

  wear(World, colors, light) {
    if (this.World === World && this.world.recolor) { this.c = colors; this.light = light; this.world.recolor(); this.dirty = 9; return; }
    this.world?.end?.();
    Object.assign(this, { c: colors, light, World, fine: 1 });
    this.canvas = h('canvas', { 'aria-hidden': 'true' });
    this.over = h('canvas', { 'aria-hidden': 'true' });
    this.box.replaceChildren(this.canvas, this.over, ...this.names ? [this.names] : []);
    this.pen = this.over.getContext('2d');
    this.size();
    this.world = new World(this);
    this.settle(this.items.some(i => i.x === undefined));
  }

  gl(options) {
    const gl = this.canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true, powerPreference: 'low-power', ...options });
    if (!gl) throw new Error('no webgl');
    return gl;
  }

  size() {
    const b = this.box.getBoundingClientRect();
    this.w = Math.max(1, b.width); this.h = Math.max(1, b.height); this.dpr = Math.min(devicePixelRatio || 1, 2);
    if (this.over) { this.over.width = this.w * this.dpr; this.over.height = this.h * this.dpr; }
    if (this.canvas) this.sharp();
    this.dirty = 9;
  }

  sharp() {                                                // a world that asks much of the machine is drawn less finely until it is fast enough
    const k = this.dpr * this.fine * (this.World?.rough || 1);
    this.canvas.width = Math.round(this.w * k); this.canvas.height = Math.round(this.h * k); this.k = k;
  }

  set(projects) {
    const was = new Map(this.items.map(i => [i.name, i]));
    this.items = projects.slice(0, MOST).map(p => Object.assign(was.get(p.name) || { heat: 0, lit: new Map(), focus: 0, dim: 0, seed: hash(p.name) }, { name: p.name, group: p.group || '', files: p.files || 1, about: p.about || '' }));
    this.items.forEach((i, n) => { i.n = n; });
    if (this.names) this.names.replaceChildren(...this.items.map(i => i.tag = h('button', { class: 'name', type: 'button', title: i.about, 'aria-pressed': 'false', onclick: () => this.pick?.(i.name) }, h('b', null, i.name.replace(/-/g, ' ')), i.file = h('i'))));
    if (this.world) this.settle(true);
    this.world?.fill?.();
  }

  into(room, from) { this.room = room; this.from = from; if (this.world) this.settle(false); }

  settle(now) {
    if (!this.items.length) return;
    (this.world.layout || pack)(this.items, this.room, this.small ? 0 : 30, this);
    for (const i of this.items) if (now || i.x === undefined || this.calm) { i.x = i.tx; i.y = i.ty; i.r = i.tr; }
    if (this.names) this.shy();
    this.dirty = 9;
  }

  shy() {                                                  // names that would lie on others wait until somebody points at them
    const taken = [], pen = this.pen;
    pen.font = '500 13px "Arcwell Sans",sans-serif';
    for (const i of [...this.items].sort((a, b) => b.tr - a.tr)) {
      const w = pen.measureText(i.name).width + 14, x = i.tx + i.nx * i.tr, y = i.ty + i.ny * i.tr + (i.turn_ ? 0 : 5), box = i.turn_ ? [x - 9, y, x + 9, y + w] : [x - w / 2, y, x + w / 2, y + 19];
      const free = !taken.some(b => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1]);
      if (free) taken.push(box);
      i.tag.classList.toggle('shy', !free);
      i.tag.classList.toggle('turned', !!i.turn_);
      i.lx = undefined;
    }
  }

  focus(names) {
    for (const i of this.items) { i.focused = names.has(i.name); i.dimmed = names.size > 0 && !i.focused; i.tag?.setAttribute('aria-pressed', i.focused); }
    this.dirty = 60;
  }

  think(on) { this.thinking = on; if (!on) this.call.until = 0; this.dirty = 60; }
  rest() { for (const i of this.items) i.lit.clear(); this.world?.dark?.(); this.dirty = 9; }

  read(name, path, at_once) {
    const item = this.items.find(i => i.name === name);
    if (!item) return;
    const spot = { a: hash(path), b: hash(path + '/'), path };
    if (at_once || this.calm) return this.land(item, spot, at_once);
    this.flights.push({ item, spot, u: 0, bend: (hash(path + '!') - .5) * 1.1, x0: this.from.x, y0: this.from.y });
    if (this.flights.length > 24) { const f = this.flights.shift(); this.land(f.item, f.spot); }
    Object.assign(this.call, { item, until: this.t + 3.2 });
  }

  land(item, spot, quiet) {
    if (item.lit.size < 400) item.lit.set(spot.path, { ...spot, at: quiet ? -99 : this.t });
    if (!quiet) {
      item.heat = 1;
      if (item.file) { item.file.textContent = spot.path.split('/').pop().slice(0, 34); item.tag.classList.add('read'); clearTimeout(item.timer); item.timer = setTimeout(() => item.tag.classList.remove('read'), 2600); }
    }
    this.world?.land?.(item, spot, quiet);
    this.dirty = 60;
  }

  frame(now) {
    if (this.gone) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(.05, (now - this.last) / 1000 || .016);
    this.last = now;
    if (!this.world || document.hidden) return;
    if (this.calm && this.dirty-- <= 0) return;
    if (!this.calm) this.t += dt;
    if (!this.small && dt > .03 && this.World.rough) { if (++this.slow > 25 && this.fine > .45) { this.fine *= .8; this.slow = 0; this.sharp(); } } else this.slow = Math.max(0, this.slow - .5);
    const near = k => this.calm ? 1 : 1 - Math.exp(-dt * k);
    this.flow += ((this.thinking ? 1 : 0) - this.flow) * near(1.6);
    this.gather += ((this.open ? 1 : 0) - this.gather) * near(1.5);
    this.ptr.vx *= .9;
    for (const i of this.items) {
      i.x += (i.tx - i.x) * near(4.2 + i.seed * 2.5); i.y += (i.ty - i.y) * near(4.2 + i.seed * 2.5); i.r += (i.tr - i.r) * near(4.5);
      i.heat *= Math.exp(-dt * .75); i.focus += ((i.focused ? 1 : 0) - i.focus) * near(7); i.dim += ((i.dimmed ? 1 : 0) - i.dim) * near(7);
      if (i.tag && (i.lx === undefined || Math.abs(i.lx - i.x) + Math.abs(i.ly - i.y) + Math.abs(i.lr - i.r) > .25)) {
        i.lx = i.x; i.ly = i.y; i.lr = i.r;
        i.tag.style.transform = `translate(${(i.x + i.nx * i.r).toFixed(1)}px,${(i.y + i.ny * i.r).toFixed(1)}px)` + (i.turn_ ? ` rotate(${i.turn_}deg)` : ' translate(-50%,5px)');
      }
    }
    for (const f of [...this.flights]) if ((f.u += dt * 1.25) >= 1) { this.flights.splice(this.flights.indexOf(f), 1); this.land(f.item, f.spot); }
    const c = this.call, on = c.item && this.t < c.until;
    c.k += ((on ? 1 : 0) - c.k) * near(on ? 3 : 1.2);
    if (c.item) { if (c.k < .02) { c.x = this.from.x; c.y = this.from.y; } c.x += (c.item.x - c.x) * near(3.4); c.y += (c.item.y - c.y) * near(3.4); c.r += (c.item.r - c.r) * near(4); }
    this.trail.unshift([c.x, c.y]); this.trail.length = Math.min(this.trail.length, 64);
    this.pen.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.pen.clearRect(0, 0, this.w, this.h);
    this.world.draw(this.t, dt);
  }

  // Where something on its way is now: a bow from the question to the project.
  way(f, u = f.u) {
    const e = u < .5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2, [x1, y1] = this.world.goal?.(f.item, f.spot) || [f.item.x, f.item.y], dx = x1 - f.x0, dy = y1 - f.y0, s = Math.sin(e * Math.PI) * f.bend * .5;
    return [f.x0 + dx * e - dy * s, f.y0 + dy * e + dx * s];
  }

  comet(color, width = 2.4, length = .22) {
    const p = this.pen;
    p.lineCap = 'round';
    for (const f of this.flights) for (let n = 14; n >= 0; n--) {
      const u = f.u - length * n / 14;
      if (u <= 0) continue;
      const [x, y] = this.way(f, u), [a, b] = this.way(f, Math.max(0, u - length / 14));
      p.strokeStyle = rgba(color, (1 - n / 15) ** 2 * (1 - f.u ** 6)); p.lineWidth = width * (1 - n / 20);
      p.beginPath(); p.moveTo(a, b); p.lineTo(x, y); p.stroke();
    }
  }
}

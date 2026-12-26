// The map: every machine is a platform, every session stands on one, and messages fly between them.
import { C } from './themes.js';
import { SKINS, R, TAU, rgba, hash } from './skins.js';

const OCT = { v: [[1, 0, 0], [-1, 0, 0], [0, 1.7, 0], [0, -1.7, 0], [0, 0, 1], [0, 0, -1]], f: [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [0, 3, 4], [4, 3, 1], [1, 3, 5], [5, 3, 0]] };
const HEX = { v: [], f: [[0, 2, 4, 6, 8, 10], [1, 3, 5, 7, 9, 11]] };
for (let i = 0; i < 6; i++) { const t = i * TAU / 6, j = (i + 1) % 6; HEX.v.push([1.1 * Math.cos(t), .75, 1.1 * Math.sin(t)], [1.1 * Math.cos(t), -.75, 1.1 * Math.sin(t)]); HEX.f.push([2 * i, 2 * j, 2 * j + 1, 2 * i + 1]); }

// How fine the map is drawn. A computer that cannot keep up gets a coarser one, as long as that makes it faster, and later the fine one again.
export class Pace {
  constructor() { Object.assign(this, { share: 1, gap: 17, slow: 0, good: 0, wait: 30000, rest: 0, before: 0 }); }
  set(share) { Object.assign(this, { share, gap: 17, slow: 0, good: 0 }); return true; }
  // gap: milliseconds since the picture before, or 0 when it was slow on purpose. True when the share has changed.
  step(gap) {
    if (!(gap > 0 && gap < 250)) { this.slow = this.good = 0; return false; }
    this.gap += (gap - this.gap) * .05; this.rest -= gap;
    this.slow = this.gap > 24 ? this.slow + gap : 0; this.good = this.gap < 19 ? this.good + gap : 0;
    if (this.slow > 2500 && this.rest <= 0) {
      if (this.before && this.gap > this.before * .92) { this.before = 0; this.rest = 600000; return this.share < 1 && this.set(1); }      // it was not the fineness
      if (this.share > .7) { this.before = this.gap; if (this.up) this.wait = Math.min(this.wait * 2, 600000); this.up = false; return this.set(this.share === 1 ? .75 : .625); }
    }
    if (this.good > this.wait && this.share < 1) { this.before = 0; this.up = true; return this.set(this.share === .625 ? .75 : 1); }
    return false;
  }
}

export class Holo {
  // look(): {machines, sessions, links, view, calm, still, now}; space(): the free area of the map in the window
  // pick(session), land(machine), drop(session, on session, on machine): what a click and a drag do; free(): whether things can be moved now
  constructor(canvas, { look, space, pick, label, land, drop, free }) {
    Object.assign(this, { c: canvas, g: canvas.getContext('2d'), look, space, pick, label, land, drop, free, floors: [], drag: null, px: 0, py: 0, mx: 0, my: 0, turn: new Map(), hits: [], last: 0, cost: 0, pace: new Pace() });
    const size = () => { const full = Math.min(2, devicePixelRatio || 1); this.dpr = Math.max(Math.min(full, 1.25), full * this.pace.share); canvas.width = innerWidth * this.dpr; canvas.height = innerHeight * this.dpr; this.last = 0; };
    size();
    addEventListener('resize', size);
    addEventListener('pointermove', e => { this.mx = e.clientX / innerWidth - .5; this.my = e.clientY / innerHeight - .5; this.at = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointermove', e => {
      const d = this.drag;
      if (d && !d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.on = true;
      canvas.style.cursor = d?.on ? 'grabbing' : this.near() || this.free() && this.floor() ? 'pointer' : '';
    });
    canvas.addEventListener('pointerdown', e => { this.at = [e.clientX, e.clientY]; const s = e.button === 0 && this.free() && this.near(); if (s) { this.drag = { s, x: e.clientX, y: e.clientY, on: false }; canvas.setPointerCapture?.(e.pointerId); } });
    canvas.addEventListener('pointerup', () => { const d = this.drag; this.drag = null; canvas.style.cursor = ''; if (d?.on) { this.moved = performance.now(); const to = this.near(), m = !to && this.floor(); if (to ? to.key !== d.s.key : m) drop(d.s, to, m); } });
    canvas.addEventListener('pointercancel', () => { this.drag = null; });
    addEventListener('keydown', e => { if (e.key === 'Escape') this.drag = null; });
    canvas.addEventListener('click', () => { if (performance.now() - (this.moved || -1e4) < 300) return; const s = this.near(), m = !s && this.free() && this.floor(); if (s) pick(s); else if (m) land(m); });
    const tick = ms => {
      requestAnimationFrame(tick);
      const d = this.look(), quick = /bridge|login/.test(d.view) && !d.calm && !d.still;
      if (document.hidden || ms - this.last < (d.still || d.calm ? 400 : quick ? (this.cost > 9 ? 30 : 14) : 60)) return;
      if (this.dpr > 1 && this.pace.step(quick && this.cost <= 9 ? ms - this.last : 0)) size();
      this.last = ms;
      const began = performance.now();
      this.draw(d, d.still || d.calm ? 4 : ms / 1000 + 3);
      this.cost += (performance.now() - began - this.cost) * .1;
    };
    requestAnimationFrame(tick);
  }

  near() {
    if (!this.at) return null;
    let best = null, d = 34;
    for (const h of this.hits) { const x = Math.hypot(h.x - this.at[0], h.y - this.at[1]); if (x < d) { d = x; best = h.s; } }
    return best;
  }

  // The platform under the pointer.
  floor() { return (this.at && this.floors.find(f => ((this.at[0] - f.x) / f.w) ** 2 + ((this.at[1] - f.y) / f.h) ** 2 < 1)?.m) || null; }

  pr(x, y, z) { const a = x * this.cy - z * this.sy, b = x * this.sy + z * this.cy, up = y * this.cp + b * this.sp, k = this.F / (this.far + b * this.cp - y * this.sp); return [this.cx + a * k, this.cY - up * k, k]; }
  line(pts, c, a, w) { const g = this.g; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.strokeStyle = rgba(c, a); g.lineWidth = w; g.stroke(); }
  glow(pts, c, a, w = 1.2) { const own = SKINS[C.id]?.glow; if (own) return own.call(this, pts, c, a, w); this.line(pts, c, a * .16, w * 7); this.line(pts, c, a * .35, w * 3); this.line(pts, c, a, w); }
  ring(m, r, y, a0 = 0, a1 = TAU, n = 72) { return Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (a1 - a0) * i / n; return this.pr(m.x + r * Math.cos(t), y, m.z + r * Math.sin(t)); }); }
  orb(x, y, r, c, a) { const own = SKINS[C.id]?.orb; if (own) return own.call(this, x, y, r, c, a); const g = this.g, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, rgba(c, a)); q.addColorStop(.35, rgba(c, a * .35)); q.addColorStop(1, rgba(c, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }

  body(o, p, r, rot, c, a) {
    const g = this.g, v = o.v.map(([x, y, z]) => this.pr(p[0] + r * (x * Math.cos(rot) - z * Math.sin(rot)), p[1] + r * y, p[2] + r * (x * Math.sin(rot) + z * Math.cos(rot))));
    for (const f of o.f) { g.beginPath(); f.forEach((i, n) => n ? g.lineTo(v[i][0], v[i][1]) : g.moveTo(v[i][0], v[i][1])); g.closePath(); g.fillStyle = rgba(c, .16 * a); g.fill(); g.strokeStyle = rgba(c, .95 * a); g.lineWidth = 1.3; g.stroke(); }
  }

  // Where each machine stands: this Mac at the back, the others around the front.
  sites(machines) {
    const n = machines.length, out = {}, local = Math.max(0, machines.findIndex(m => m.local)), rest = machines.filter((_, i) => i !== local);
    if (n === 1) { out[machines[0].id] = { x: 0, z: 0 }; return [out, 1150]; }
    if (n === 2) { out[machines[local].id] = { x: -300, z: 60 }; out[rest[0].id] = { x: 300, z: 60 }; return [out, 1350]; }
    if (n === 3) { out[machines[local].id] = { x: 0, z: -360 }; rest.forEach((m, i) => { out[m.id] = { x: i ? 430 : -430, z: 230 }; }); return [out, 1500]; }
    const r = Math.max(470, 270 * n / Math.PI);
    [machines[local], ...rest].forEach((m, i) => { const a = -Math.PI / 2 + i * TAU / n; out[m.id] = { x: r * 1.12 * Math.cos(a), z: r * (n > 5 ? 1.06 : .9) * Math.sin(a) }; });
    return [out, 1000 + r * (n > 5 ? 1.75 : 1.25)];                   // from farther away when there are many, so that none stands behind the lists
  }

  place(s, m, i, n, t) {
    // Sessions stand evenly around the platform and glide to their new place when one is added.
    const inner = n > 9 && i % 3 === 2, want = (i + .5) / n * TAU + m.x * .002 + .4;
    let a = this.turn.get(s.key);
    a = a === undefined ? want : a + (want - a) * .06;
    this.turn.set(s.key, a);
    const w = hash(s.key) * TAU, r = R * (inner ? .42 : .76), q = a + .05 * Math.sin(t * .35 + w);
    return [m.x + r * Math.cos(q), (inner ? 138 : 100) + 7 * Math.sin(t * 1.1 + w), m.z + r * Math.sin(q)];
  }

  draw(d, t) {
    const g = this.g, W = innerWidth, H = innerHeight;
    this.px += (this.mx - this.px) * .05; this.py += (this.my - this.py) * .05;
    const yaw = .10 * Math.sin(t * .09) + this.px * .35, pitch = .62 + this.py * .14;
    this.sy = Math.sin(yaw); this.cy = Math.cos(yaw); this.sp = Math.sin(pitch); this.cp = Math.cos(pitch);
    const [M, far] = d.machines.length ? this.sites(d.machines) : [{}, 1500], box = this.space();
    this.far = far; this.cx = box.x + box.w / 2; this.cY = box.y + box.h * .48; this.F = Math.min(box.w * 1.06, box.h * 1.3);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, W, H); g.globalCompositeOperation = C.blend; g.lineCap = 'round';
    const own = (what, ...with_) => (SKINS[C.id]?.[what] || this[what]).apply(this, with_);
    if (d.view === 'login') return own('iris', t, W, H);
    this.hits = [];
    const home = Object.values(M)[Math.max(0, d.machines.findIndex(m => m.local))] || { x: 0, z: 0 };
    this.ends = [];
    own('ground', t);
    const on = Object.fromEntries(d.machines.map(m => [m.id, d.sessions.filter(s => s.machine === m.id)]));
    for (const m of d.machines) if (M[m.id] !== home) own('road', home, M[m.id], m.up, t);
    for (const m of d.machines) own('platform', M[m.id], m, on[m.id], t);
    const pos = new Map();
    // A pathfinder does not stand on the platform: it walks ahead.
    const scouts = new Map((d.paths || []).filter(p => p.by).map(p => [p.machine + '/' + p.by, p]));
    for (const m of d.machines) { const here = on[m.id].filter(s => !scouts.has(s.key)); here.forEach((s, i) => pos.set(s.key, own('place', s, M[m.id], i, here.length, t))); }
    const ways = (d.paths || []).filter(p => M[p.machine] && (p.state === 'goes' || p.state === 'back')).map(p => this.way(p, M[p.machine], pos.get(p.machine + '/' + p.session), d.now));
    for (const w of ways) { const s = p => p.machine + '/' + p.by; if (w.p.by && d.sessions.some(x => x.key === s(w.p))) { const e = w.at(w.far); pos.set(s(w.p), [e[0], 58 + 5 * Math.sin(t * 1.6), e[1]]); } }
    for (const m of d.machines) { const lost = on[m.id].filter(s => !pos.has(s.key)); lost.forEach((s, i) => pos.set(s.key, own('place', s, M[m.id], i, lost.length, t))); }
    for (const k of this.turn.keys()) if (!pos.has(k)) this.turn.delete(k);
    for (const w of ways) own('trail', w, t);
    this.messages(d, pos, t);
    const list = d.sessions.filter(s => pos.has(s.key)).map(s => [s, pos.get(s.key), this.pr(...pos.get(s.key))]).sort((a, b) => a[2][2] - b[2][2]);
    for (const x of list) { if (d.stuck?.has(x[0].key)) own('stuck', x[1], x[2], d.stuck.get(x[0].key), t); own('agent', ...x, t); }
    this.hits = list.map(([s, , e]) => ({ s, x: e[0], y: e[1] }));
    this.floors = d.view === 'bridge' ? d.machines.map(m => { const c = M[m.id], e = this.pr(c.x, 0, c.z), a = this.pr(c.x + R, 0, c.z), b = this.pr(c.x, 0, c.z + R), f = this.pr(c.x, 0, c.z - R); return { m, x: e[0], y: (b[1] + f[1]) / 2, w: Math.hypot(a[0] - e[0], a[1] - e[1]) * 1.05, h: Math.abs(b[1] - f[1]) / 2 * 1.05 }; }) : [];
    if (this.drag?.on) this.pull(this.drag, list, M, t);
    if (d.view === 'bridge') this.names(d, M, on, list, box);
  }

  // The way of a pathfinder: from the stuck agent over the edge of its platform and around it, towards the back, where no name stands.
  way(p, m, from, now) {
    const r0 = from ? Math.hypot(from[0] - m.x, from[2] - m.z) : R * .2, a0 = from ? Math.atan2(from[2] - m.z, from[0] - m.x) : hash(p.id) * TAU, turn = Math.cos(a0) >= 0 ? 1 : -1, out = R + 46 + 26 * hash(p.id);
    const at = u => { const v = Math.min(1, u / .3), r = r0 + (out - r0) * v * (2 - v) + 95 * Math.max(0, u - .3), a = a0 + turn * 1.15 * u * u; return [m.x + r * Math.cos(a), m.z + r * Math.sin(a)]; };
    return { p, at, far: p.state === 'back' ? 1 : Math.min(1, .34 + Math.max(0, now - p.at) / 420), flags: p.state === 'back' ? Math.max(1, p.flags) : 0 };
  }

  // Dots on the ground, and a flag for every step of the way it would take.
  trail(w, t) {
    const own = SKINS[C.id]?.flag || this.flag, g = this.g, n = 26;
    for (let i = 1; i <= n * w.far; i++) { const e = this.pr(...[w.at(i / n)].flatMap(([x, z]) => [x, 2, z])), lit = !w.flags && Math.abs((t * .5 % 1) * n * w.far - i) < 1.2; g.fillStyle = rgba(w.flags ? C.ask : C.holo, lit ? 1 : .75); g.beginPath(); g.arc(e[0], e[1], (lit ? 4.4 : 3) * e[2], 0, TAU); g.fill(); }
    for (let i = 1; i <= w.flags; i++) { const [x, z] = w.at(.3 + .7 * i / w.flags); own.call(this, x, z, i === w.flags ? 76 : 50, t + i, i === w.flags); }
  }
  flag(x, z, high, t, last) {
    const g = this.g, foot = this.pr(x, 0, z), top = this.pr(x, high, z), k = top[2], long = (last ? 27 : 18) * k, deep = (last ? 17 : 12) * k;
    this.glow([foot, top], C.ask, .9, 1.4); this.orb(foot[0], foot[1], 16 * k, C.ask, .6);
    g.beginPath(); g.moveTo(top[0], top[1]); g.lineTo(top[0] + long, top[1] + deep / 2 + 1.5 * k * Math.sin(t * 3)); g.lineTo(top[0], top[1] + deep); g.closePath(); g.fillStyle = rgba(C.ask, .5); g.fill(); this.line([top, [top[0] + long, top[1] + deep / 2 + 1.5 * k * Math.sin(t * 3)], [top[0], top[1] + deep]], C.ask, 1, 1.3);
  }

  // What patrol found: brackets close in on the agent, and one that goes in circles has its circle on the ground.
  stuck(p, e, kind, t) {
    const at = { x: p[0], z: p[2] }, bad = kind === 'circles' || kind === 'stopped', c = bad ? C.bad : C.ask, w = 34 * e[2], l = 11 * e[2], y = e[1];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.glow([[e[0] + a * w, y + b * (w - l)], [e[0] + a * w, y + b * w], [e[0] + a * (w - l), y + b * w]], c, bad ? 1 : .8, 1.8);
    if (kind === 'circles') this.around(at, c, t);
  }
  // Two arrows that chase each other.
  around(at, c, t) {
    for (const o of [0, Math.PI]) { const a = t * .9 + o, pts = this.ring(at, 44, 1, a, a + 2.4, 22), end = a + 2.4; this.line(pts, c, .95, 2.4); this.line([this.pr(at.x + 35 * Math.cos(end - .26), 1, at.z + 35 * Math.sin(end - .26)), pts[pts.length - 1], this.pr(at.x + 53 * Math.cos(end - .26), 1, at.z + 53 * Math.sin(end - .26))], c, .95, 2.4); }
  }

  // The line you draw from an agent to where the pointer is, and what is under it.
  pull(d, list, M, t) {
    const from = list.find(([s]) => s.key === d.s.key)?.[2], to = this.near(), on = to && to.key !== d.s.key && list.find(([s]) => s.key === to.key), m = !on && this.floor();
    if (!from) return;
    const end = on ? on[2] : this.at, mid = [(from[0] + end[0]) / 2, Math.min(from[1], end[1]) - 60], f = u => [(1 - u) ** 2 * from[0] + 2 * u * (1 - u) * mid[0] + u * u * end[0], (1 - u) ** 2 * from[1] + 2 * u * (1 - u) * mid[1] + u * u * end[1]];
    this.glow(Array.from({ length: 25 }, (_, i) => f(i / 24)), on || m ? C.ask : C.holo, .95, 1.8);
    for (let i = 0; i < 4; i++) { const e = f((t * .8 + i / 4) % 1); this.orb(e[0], e[1], 14, on || m ? C.ask : C.holo, .9); }
    if (on) this.orb(end[0], end[1], 60, C.ask, .8);
    if (m?.up) this.glow(this.ring(M[m.id], R + 6, 0), C.ask, 1, 2.4);
  }

  ground(t) {
    const g = this.g;
    for (let i = 0; i < 9; i++) { const r = ((i + t * .12) % 9) * 135 + 40; this.line(this.ring({ x: 0, z: 0 }, r, -6), C.holo, .13 * (1 - r / 1260), 1); }
    for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; this.line([this.pr(260 * Math.cos(a), -6, 260 * Math.sin(a)), this.pr(1150 * Math.cos(a), -6, 1150 * Math.sin(a))], C.holo, .045, 1); }
    for (let i = 0; i < 130; i++) { const o = (i * .37) % 1, p = this.pr(Math.sin(i * 91.7) * 1100, ((((i * 53.3) % 420) - 30) + t * 9 * (.4 + o)) % 420 - 20, Math.cos(i * 47.1) * 760); g.fillStyle = rgba(C.holo, .18 + .3 * o); g.fillRect(p[0], p[1], 1.5, 1.5); }
    for (const [r, tx, tz, speed, n] of [[900, .5, .25, .05, 72], [1010, -.42, .5, -.035, 48]]) {
      const q = u => { const x = r * Math.cos(u), z = r * Math.sin(u); return this.pr(x, 60 + x * tx * .55 + z * tz * .55, z); };
      this.line(Array.from({ length: 121 }, (_, i) => q(i * TAU / 120)), C.holo, .2, 1);
      for (let i = 0; i < n; i++) { const u = i * TAU / n + t * speed; this.line([q(u), q(u + (i % 6 ? .012 : .05))], C.holo, i % 6 ? .4 : .85, i % 6 ? 2 : 3); }
      const e = q(t * speed * 4); this.orb(e[0], e[1], 26, C.holo, .9);
    }
  }

  road(a, b, up, t) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), u = [(b.x - a.x) / d, (b.z - a.z) / d], q = s => this.pr(a.x + u[0] * s, 0, a.z + u[1] * s), c = up ? C.holo : C.bad;
    for (const o of [-9, 9]) this.line([this.pr(a.x + u[0] * R - u[1] * o, 0, a.z + u[1] * R + u[0] * o), this.pr(b.x - u[0] * R - u[1] * o, 0, b.z - u[1] * R + u[0] * o)], c, up ? .4 : .18, 1);
    if (up && d > 2 * R) for (let i = 0; i < 8; i++) { const s = R + (d - 2 * R) * ((i / 8 + t * .12) % 1); this.line([q(s), q(Math.min(d - R, s + 13))], C.holo, .85, 2.6); }
  }

  platform(m, machine, list, t) {
    const g = this.g, a = machine.up ? 1 : .35, c = machine.up ? C.holo : C.bad, hot = list.some(s => s.state === 'asks');
    g.beginPath(); this.ring(m, R, 0).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.fillStyle = rgba(c, .05 * a); g.fill();
    this.glow(this.ring(m, R, 0), c, .85 * a, 1.3); this.line(this.ring(m, R, -22), c, .28 * a, 1); this.line(this.ring(m, R * .42, 0), c, .4 * a, 1);
    for (let i = 0; i < 60; i++) { const u = i * TAU / 60, l = i % 5 ? 8 : 17; this.line([this.pr(m.x + (R - l) * Math.cos(u), 0, m.z + (R - l) * Math.sin(u)), this.pr(m.x + R * Math.cos(u), 0, m.z + R * Math.sin(u))], c, (i % 5 ? .28 : .6) * a, 1); }
    if (!machine.up) return;
    for (let j = 0; j < 3; j++) { const u = t * (.25 + .12 * j) * (j % 2 ? -1 : 1) + j * 2; this.glow(this.ring(m, R + 16 + 13 * j, 8 + 16 * j, u, u + 1.25 - .25 * j, 26), hot && j === 0 ? C.ask : C.holo, .6 - .13 * j, 1.4); }
    const e = this.pr(m.x, 0, m.z), top = this.pr(m.x, 150, m.z), q = g.createLinearGradient(0, e[1], 0, top[1]), w = 20 * e[2];
    q.addColorStop(0, rgba(C.holo, .5)); q.addColorStop(1, rgba(C.holo, 0)); g.fillStyle = q;
    g.beginPath(); g.moveTo(e[0] - w, e[1]); g.lineTo(e[0] + w, e[1]); g.lineTo(top[0] + w * 2.4, top[1]); g.lineTo(top[0] - w * 2.4, top[1]); g.fill();
    this.orb(e[0], e[1], 70 * e[2], C.holo, .55);
  }

  messages(d, pos, t) {
    const g = this.g, tool = Object.fromEntries(d.sessions.map(s => [s.key, s.tool])), pairs = new Map();
    for (const l of d.links) { const a = l.machine + '/' + l.from, b = (l.there || l.machine) + '/' + l.to; if (pos.has(a) && pos.has(b)) { const k = a < b ? a + b : b + a, old = pairs.get(k); if (!old || old.at < l.at) pairs.set(k, { a, b, at: l.at }); } }
    for (const c of d.clashes || []) {                     // both changed the same file
      const p = pos.get(c.machine + '/' + c.a), q = pos.get(c.machine + '/' + c.b);
      if (p && q) for (let i = 0; i < 14; i++) if ((i + Math.floor(t * 3)) % 2) { const f = u => this.pr(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u - 40 * Math.sin(Math.PI * u), p[2] + (q[2] - p[2]) * u); this.glow([f(i / 14), f((i + 1) / 14)], C.bad, .9, 1.6); }
    }
    let n = 0;
    for (const { a, b, at } of pairs.values()) {
      n++;
      const p = pos.get(a), q = pos.get(b), dist = Math.hypot(p[0] - q[0], p[2] - q[2]), top = Math.max(p[1], q[1]) + 60 + dist * .32, fresh = d.now - at < 900 ? 1 : .45;
      const way = SKINS[C.id]?.route?.(p, q, Math.max(p[1], q[1])), f = u => { if (way) return this.pr(...way(u)); const v = 1 - u; return this.pr(v * v * p[0] + u * v * (p[0] + q[0]) + u * u * q[0], v * v * p[1] + 2 * u * v * top + u * u * q[1], v * v * p[2] + u * v * (p[2] + q[2]) + u * u * q[2]); };
      const pts = Array.from({ length: 33 }, (_, i) => f(i / 32));
      if (SKINS[C.id]?.pipe) SKINS[C.id].pipe.call(this, pts, fresh); else { this.line(pts, C.holo, .1 * fresh, 6); this.line(pts, C.holo, .5 * fresh, 1.1); }
      for (let k = 0; k < (fresh === 1 ? 3 : 1); k++) {
        const u = (t * .17 + k / 3 + n * .13) % 1, back = k === 1, c = C[tool[back ? b : a]], carry = SKINS[C.id]?.carry;
        if (carry) { carry.call(this, f(back ? 1 - u : u), f(back ? 1 - u + .02 : u - .02), c); continue; }
        for (let i = 0; i < 9; i++) { const z = back ? 1 - u + i * .012 : u - i * .012; if (z < 0 || z > 1) continue; const e = f(z); if (!i) this.orb(e[0], e[1], 15, c, .95); g.fillStyle = rgba(c, .9 * (1 - i / 9)); g.beginPath(); g.arc(e[0], e[1], 2.7 * (1 - i / 11), 0, 7); g.fill(); }
      }
    }
  }

  agent(s, p, e, t) {
    const g = this.g, c = C[s.tool], k = e[2], a = s.state === 'failed' ? .4 : s.quiet ? .5 : 1, at = { x: p[0], z: p[2] }, w0 = hash(s.key) * TAU;
    this.line([this.pr(p[0], 0, p[2]), e], c, .32 * a, 1); this.line(this.ring(at, 15, 0, 0, TAU, 20), c, .55 * a, 1); this.orb(e[0], e[1], 66 * k, c, .6 * a);
    const busy = s.state === 'working' || s.state === 'command';
    this.body(s.tool === 'claude' ? OCT : HEX, p, 20, t * (busy ? 1.3 : .3) + w0, c, a);
    if (busy) for (let i = 0; i < 2; i++) { const w = t * 2.4 + i * 3.14 + w0; this.glow(this.ring(at, 36, p[1] + 7 * Math.sin(w), w, w + 1.7, 16), c, .8, 1.3); }
    if (s.state === 'asks') {
      for (let i = 0; i < 3; i++) { const u = (t * .45 + i / 3) % 1; this.line(this.ring(at, 24 + 66 * u, p[1], 0, TAU, 36), C.ask, .95 * (1 - u), 1.8); }
      const up = this.pr(p[0], p[1] + 330, p[2]), q = g.createLinearGradient(0, e[1], 0, up[1]), bw = (4 + 1.3 * Math.sin(t * 5)) * k;
      q.addColorStop(0, rgba(C.ask, .75)); q.addColorStop(1, rgba(C.ask, 0)); g.fillStyle = q; g.fillRect(e[0] - bw, up[1], 2 * bw, e[1] - up[1]); this.orb(e[0], e[1], 82 * k, C.ask, .5);
    }
    const n = Math.min(12, s.helpers.length);
    for (let i = 0; i < n; i++) { const w = t * .9 + i * TAU / n, h = this.pr(p[0] + 52 * Math.cos(w), p[1] + 16 * Math.sin(w * 1.3), p[2] + 52 * Math.sin(w)); this.orb(h[0], h[1], 13, c, .8); g.fillStyle = '#fff'; g.beginPath(); g.arc(h[0], h[1], 2, 0, 7); g.fill(); }
  }

  // Names, readable on top of everything. When there is no room, the ones that matter most win; hovering shows the rest.
  names(d, M, on, list, box) {
    const g = this.g, taken = [], hover = this.near(), small = box.w < 640, land = !hover && this.free() && this.floor();
    g.globalCompositeOperation = 'source-over'; g.shadowColor = C.shadow; g.shadowBlur = 8;
    const scenes = d.machines.map(m => SKINS[C.id]?.clear?.call(this, M[m.id])).filter(Boolean);      // where a theme wants no names, except the one that matters most
    const free = (r, first) => r[0] > box.x - 6 && r[2] < box.x + box.w + 6 && r[1] > box.y && !taken.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]) && (first || !scenes.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]));
    for (const m of d.machines) {
      const s = M[m.id], e = this.pr(s.x, -22, s.z - R - 12), n = on[m.id].length;
      g.textAlign = 'center'; g.font = C.wide + ', Saira, sans-serif'; const sign = SKINS[C.id]?.sign, say = !m.up ? 'not connected' : m === land ? this.drag?.on ? 'go on here with its answer' : 'start something here' : n + (n === 1 ? ' session' : ' sessions');
      let over = 0;
      if (sign) { over = sign.call(this, e[0], e[1] + 4, Math.max(52, g.measureText(m.name).width / 2 + 13, say.length * 3.6 + 8), m.up) || 0; g.shadowBlur = 0; }
      g.fillStyle = m.up ? C.names || rgba(C.holo, 1) : C.wrong; g.fillText(m.name, e[0], e[1] + 22);
      g.font = `500 14px ${C.ui}, sans-serif`; g.fillStyle = m.up && C.says || C.small; g.fillText(say, e[0], e[1] + 41); g.shadowBlur = 8;
      const w = Math.max(70, m.name.length * 7); taken.push([e[0] - w, e[1] + 4 - over, e[0] + w, e[1] + 48]);
    }
    const tall = (s, e) => SKINS[C.id]?.tall?.(s, d.stuck?.get(s.key), e[2]) || 24;      // how far the marks of a theme reach above an agent
    for (const [s, , e] of list) taken.push([e[0] - 15, e[1] - tall(s, e), e[0] + 15, e[1] + 24]);
    const broad = (s, e) => SKINS[C.id]?.broad?.(s, d.stuck?.get(s.key), e[2]) || 0;      // and how much wider than usual it is
    const weight = s => s === hover ? 0 : s.state === 'asks' ? .5 : d.stuck?.has(s.key) ? 1 : s.state === 'working' ? 2 : 3;
    for (const [s, , e] of [...list].sort((a, b) => weight(a[0]) - weight(b[0]))) {
      if (small && weight(s) > 1) continue;
      const [title, line] = this.label(s);
      g.font = `600 15px ${C.ui}, sans-serif`;
      const w = Math.max(g.measureText(title).width, 60 + line.length * 5.2);
      const o = broad(s, e), spots = [['left', e[0] + 30 + o, e[1] - 2], ['right', e[0] - 30 - o, e[1] - 2], ['center', e[0], e[1] - 28 - tall(s, e)], ['center', e[0], e[1] + 44 + o], ['left', e[0] + 24 + o, e[1] - 34], ['right', e[0] - 24 - o, e[1] - 34], ['left', e[0] + 24 + o, e[1] + 32], ['right', e[0] - 24 - o, e[1] + 32]];
      for (const [side, x, y] of spots) {
        const x0 = side === 'left' ? x : side === 'right' ? x - w : x - w / 2, r = [x0 - 4, y - 15, x0 + w + 4, y + 22];
        const must = weight(s) < 1 && side === spots[7][0] && y === spots[7][2];      // there is a place for this one, whatever is there
        if (!free(r, weight(s) < 1) && !must) continue;
        if (SKINS[C.id]?.tag?.call(this, r, side, title, line, x, y, must) === false) continue;      // a theme may put something behind a name, or not want it here
        taken.push(r); g.textAlign = side;
        g.font = `600 15px ${C.ui}, sans-serif`; g.fillStyle = s.state === 'asks' ? C.needs : s.quiet ? C.quiet : C.ink; g.fillText(title, x, y); g.fillText(title, x, y);
        g.font = `500 13px ${C.ui}, sans-serif`; g.fillStyle = C.small; g.fillText(line, x, y + 17); g.fillText(line, x, y + 17);
        break;
      }
    }
    g.shadowBlur = 0;
  }

  iris(t, W, H) {
    const x = W / 2 + this.px * 26, y = H / 2 + this.py * 26, m = Math.min(W, H);
    const arc = (r, a, b, c, al, w) => this.glow(Array.from({ length: 61 }, (_, i) => { const q = a + (b - a) * i / 60; return [x + r * Math.cos(q), y + r * Math.sin(q)]; }), c, al, w);
    this.orb(x, y, m * .62, C.holo, .3);
    [.4, .47, .6, .72, .9].forEach((k, j) => { const r = m * k, s = (j % 2 ? -1 : 1) * t * (.09 + .05 * j), n = [3, 5, 2, 4, 3][j]; arc(r, 0, TAU, C.holo, .16, 1); for (let i = 0; i < n; i++) { const a = s + i * TAU / n; arc(r, a, a + (1.2 - .13 * j) * (3 / n + .3), j === 1 ? C.claude : j === 3 ? C.codex : C.holo, .85 - .09 * j, 1.6); } });
    for (let i = 0; i < 180; i++) { const a = i * Math.PI / 90 - t * .03, l = i % 15 ? m * .012 : m * .034, r = m * .535; this.line([[x + r * Math.cos(a), y + r * Math.sin(a)], [x + (r + l) * Math.cos(a), y + (r + l) * Math.sin(a)]], C.holo, i % 15 ? .35 : .9, i % 15 ? 1 : 2); }
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .22 * Math.sin(t * .3); this.line([[x + m * .4 * Math.cos(a), y + m * .4 * Math.sin(a)], [x + m * .9 * Math.cos(a + .75), y + m * .9 * Math.sin(a + .75)]], C.holo, .26, 1); }
    for (let i = 0; i < 26; i++) { const u = (t * .09 + i / 26) % 1, a = i * 2.4 + t * .1, r = m * (1.05 - .62 * u); this.orb(x + r * Math.cos(a + u), y + r * Math.sin(a + u), 9, i % 3 ? C.holo : i % 2 ? C.claude : C.codex, .9 * u); }
  }
}

export function wave(c, t, tool) {
  const x = c.getContext('2d'), w = c.width, h = c.height;
  x.clearRect(0, 0, w, h); x.globalCompositeOperation = C.wave.blend;
  for (let k = 0; k < 4; k++) {
    x.beginPath();
    for (let i = 0; i <= w; i += 6) { const u = i / w, y = h / 2 + h * .42 * Math.sin(Math.PI * u) * Math.sin(u * (13 + k * 4) + t * (2.6 + k * .7) + k) * Math.sin(t * .8 + k + u * 3); i ? x.lineTo(i, y) : x.moveTo(i, y); }
    x.strokeStyle = rgba(k % 2 ? C.wave.holo : C.wave[tool], .75 - .13 * k); x.lineWidth = 2.2; x.stroke();
  }
}

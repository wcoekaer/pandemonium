// Strings: every project is a string. Claude plucks it where the file lies; so can you, with the pointer. With sound, if you want it.
import { clamp, hash, rgba } from './world.js';

const SCALE = [0, 2, 4, 7, 9];
export const sound = { on: false };
let ear;

function note(k, loud) {
  if (!sound.on) return;
  ear ||= new AudioContext();
  const now = ear.currentTime, hz = 130.81 * 2 ** ((SCALE[k % 5] + 12 * Math.floor(k / 5)) / 12), out = ear.createGain(), soft = ear.createBiquadFilter();
  out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(.11 * loud, now + .006); out.gain.exponentialRampToValueAtTime(.0001, now + 2.2);
  soft.type = 'lowpass'; soft.frequency.setValueAtTime(hz * 7, now); soft.frequency.exponentialRampToValueAtTime(hz * 1.5, now + 1.2);
  for (const [m, a, type] of [[1, 1, 'triangle'], [2.003, .35, 'sine'], [3.01, .14, 'sine']]) { const o = ear.createOscillator(), g = ear.createGain(); o.type = type; o.frequency.value = hz * m; g.gain.value = a; o.connect(g).connect(soft); o.start(now); o.stop(now + 2.3); }
  soft.connect(out).connect(ear.destination);
}

export default class Strings {
  constructor(stage) { this.s = stage; this.g = stage.canvas.getContext('2d'); this.layout = this.layout.bind(this); this.recolor(); }
  recolor() { this.back = null; }
  end() { /* nothing to give back */ }

  layout(items, room, name) {
    const order = [...items].sort((a, b) => a.group.localeCompare(b.group) || b.files - a.files), groups = new Set(items.map(i => i.group)).size, gap = 1.1, step = (room.w - 56) / Math.max(1, items.length - 1 + (groups - 1) * gap);
    const w = Math.min(step, 74), all = w * (items.length - 1 + (groups - 1) * gap);
    let x = room.x + (room.w - all) / 2 - 6, was = order[0]?.group;
    order.forEach((i, k) => {
      if (k) x += w * (i.group !== was ? 1 + gap : 1);
      was = i.group;
      // The more files, the longer the string: so the row is a harp.
      const len = (room.h - 8) * (.56 + .44 * clamp(Math.log10(1 + i.files) / 4.4));
      i.tx = x; i.tr = len / 2; i.ty = room.y + room.h - 4 - len / 2 + (name ? 0 : 0); i.nx = 0; i.ny = -1; i.turn_ = 90; i.k = Math.round((1 - i.files ** .25 / 16) * 14); i.wave ||= { a: 0, at: 0, p: .5 };
    });
    this.step = w;
  }

  pluck(i, p, loud) { const w = i.wave; w.a = clamp(w.a * Math.exp(-(this.s.t - w.at) * 1.5) + loud, 0, 1.4); w.at = this.s.t; w.p = clamp(p, .08, .92); note(Math.max(0, i.k ?? 5), loud); }
  land(i, x, quiet) { if (!quiet && i.wave) this.pluck(i, x.a, .9); }
  goal(i, x) { return [i.x, i.y - i.r + i.r * 2 * (.06 + .88 * x.a)]; }

  move(e) {
    const { s } = this, x = e.clientX, y = e.clientY, was = this.px ?? x;
    this.px = x;
    if (s.gather < .9 || e.target.closest?.('.sheet, .dock, .panel, header, dialog') || Math.abs(x - was) > 260) return;
    for (const i of s.items) if ((i.x - was) * (i.x - x) < 0 && Math.abs(y - i.y) < i.r) this.pluck(i, (y - i.y + i.r) / (2 * i.r), clamp(Math.abs(x - was) / 50, .25, .8));
  }

  draw(t) {
    const { s, g: p } = this, c = s.c;
    if (this.back?.of !== s.w + 'x' + s.h || this.back.width !== s.canvas.width) {
      const b = this.back = document.createElement('canvas'); b.width = s.canvas.width; b.height = s.canvas.height; b.of = s.w + 'x' + s.h;
      const q = b.getContext('2d'), g = q.createRadialGradient(b.width * .5, b.height * 1.05, 0, b.width * .5, b.height * 1.05, Math.hypot(b.width, b.height) * .85);
      c.sky.forEach((x, i) => g.addColorStop(i / (c.sky.length - 1), x)); q.fillStyle = g; q.fillRect(0, 0, b.width, b.height);
    }
    p.setTransform(1, 0, 0, 1, 0, 0); p.drawImage(this.back, 0, 0); p.setTransform(s.k, 0, 0, s.k, 0, 0);
    p.lineJoin = 'round';
    const wild = s.items.length ? s.items : this.ghosts ||= Array.from({ length: 28 }, (_, n) => ({ n, seed: hash('g' + n), files: 10, heat: 0, focus: 0, dim: 0, lit: new Map(), wave: { a: 0, at: 0, p: .5 }, ghost: true }));
    for (const i of wild) {
      if (i.ghost) { i.x = s.w * (.04 + .92 * i.n / 27); i.y = s.h / 2; i.r = s.h * .54; }
      const g = i.ghost ? 1 : s.gather, w = i.wave, age = t - w.at, own = w.a * Math.exp(-age * 1.5), air = (.0 + s.flow * .5 + (i.ghost || g < .99 ? .55 * (i.ghost ? 1 : 1 - g) : 0)), top = i.y - i.r * g - (1 - g) * i.y, len = i.r * 2 * g + (1 - g) * s.h, hot = Math.max(i.heat, i.focus * .7, own * .6), reach = Math.min(15, (this.step || 30) * .42);
      const N = 46, path = () => { p.beginPath(); for (let k = 0; k <= N; k++) {
        const u = k / N; let y = 0;
        if (own > .004) for (let m = 1; m < 6; m++) y += Math.sin(m * Math.PI * w.p) * Math.sin(m * Math.PI * u) * Math.cos(age * m * (21 + i.seed * 9)) * Math.exp(-age * m * .5) / m;
        y = y * own * reach + air * reach * .8 * Math.sin(Math.PI * u) * Math.sin(u * 9 - t * (2.2 + i.seed) + i.x * .012) * Math.sin(t * .7 + i.x * .006);
        k ? p.lineTo(i.x + y, top + len * u) : p.moveTo(i.x + y, top);
      } };
      const thick = clamp(.9 + Math.log10(1 + i.files) * .55, 1, 3.2), a = (1 - .75 * i.dim);
      if (hot > .04) { path(); p.strokeStyle = rgba(c.lit, .22 * hot * a); p.lineWidth = thick + 15 * hot; p.stroke(); path(); p.strokeStyle = rgba(c.lit, .35 * hot * a); p.lineWidth = thick + 6 * hot; p.stroke(); }
      path(); p.strokeStyle = rgba(c.grain, (i.ghost ? .55 : .8) * a); p.lineWidth = thick; p.stroke();
      if (hot > .04) { path(); p.strokeStyle = rgba(c.lit, Math.min(1, hot * 1.3) * a); p.lineWidth = thick; p.stroke(); }
      if (!i.ghost) for (const y of [top, top + len]) { p.fillStyle = rgba(c.grain, a); p.beginPath(); p.arc(i.x, y, thick * .5 + 1.8, 0, 7); p.fill(); }
      for (const x of i.lit.values()) {
        const [bx, by] = this.goal(i, x), young = Math.exp(-(t - x.at) * 1.3);
        p.fillStyle = rgba(c.lit, .25 + .3 * young); p.beginPath(); p.arc(bx, by, 6 + 16 * young, 0, 7); p.fill(); p.fillStyle = c.lit; p.beginPath(); p.arc(bx, by, 3.4 + 2 * young, 0, 7); p.fill();
      }
    }
    s.comet(c.lit, 3.4, .2);
  }
}

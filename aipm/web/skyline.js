// Skyline: a small city. Every project is a tower with a window for each file, as far as they fit, and a light goes on where Claude reads.
import { clamp, hash, mix, rgba } from './world.js';

export default class Skyline {
  constructor(stage) {
    this.s = stage; this.g = stage.canvas.getContext('2d'); this.towers = new Map(); this.cars = Array.from({ length: 70 }, (_, i) => ({ a: hash('car' + i), b: hash('lane' + i), v: .5 + hash('v' + i) })); this.recolor();
    this.layout = this.layout.bind(this);
  }

  recolor() { this.towers.clear(); this.back = null; }
  fill() { this.towers.clear(); }
  end() { /* nothing to give back */ }

  layout(items, room, name) {
    const n = items.length, order = [...items].sort((a, b) => a.group.localeCompare(b.group) || b.files - a.files);
    let cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * room.w / Math.max(60, room.h) * .78))));
    const rows = Math.ceil(n / cols), tw = Math.min(room.w / (cols + .55), (room.h - name) / (rows * .56 + 1.1), 230), th = Math.min((room.h - name - tw * 1.2) / Math.max(1, rows - .5), tw * .9);
    const x0 = room.x + (room.w - tw * (cols + (rows > 1 ? .5 : 0))) / 2 + tw / 2, y0 = room.y + Math.max(tw * 1.15, (room.h - name - (rows - 1) * th) / 2 + tw * .5);
    this.tw = tw;
    const full = Math.ceil(n / rows), short = full * rows - n;                      // the first rows have one tower more, so none stands alone
    let row = 0, col = -1;
    order.forEach(i => {
      const has = r => full - (r >= rows - short ? 1 : 0);
      if (++col >= has(row)) { row++; col = 0; }
      const here = has(row);
      i.tx = x0 + (col + (cols - here) / 2 + (row % 2 ? .5 : 0)) * tw; i.ty = y0 + row * th; i.tr = tw * .37; i.nx = 0; i.ny = .4; i.turn_ = 0;
    });
  }

  // One tower on a picture of its own: it is drawn once, and then only put in its place.
  tower(i) {
    const R = Math.round(i.tr), key = i.name + R, was = this.towers.get(i.name);
    if (was?.key === key) return was;
    const { s } = this, c = s.c, w = R, d = R * .5, H = R * (.5 + 2.5 * clamp((Math.log10(1 + i.files) - 1.2) / 3.1) ** 1.35), k = s.dpr, pic = document.createElement('canvas'), rows = Math.max(3, Math.round(H / 7.5)), cols = Math.max(3, Math.round(w / 8));
    pic.width = (w * 2 + 8) * k; pic.height = (H + d * 2 + 44) * k;
    const p = pic.getContext('2d'), cx = w + 4, foot = H + d * 2 + 40, windows = [];
    p.scale(k, k);
    const all = [...new Set(s.items.map(x => x.group))].sort(), wall = c.walls[all.indexOf(i.group) % c.walls.length], left = mix(wall, c.roof, s.light ? .12 : .06), right = mix(wall, c.shade, s.light ? .34 : .5), roof = mix(wall, c.roof, s.light ? .62 : .42);
    // Up to three blocks on top of each other, each a little smaller.
    const parts = i.seed < .33 ? [[0, 1, 1]] : i.seed < .7 ? [[0, .62, 1], [.62, 1, .72]] : [[0, .45, 1], [.45, .78, .8], [.78, 1, .52]];
    for (const [a, b, z] of parts) {
      const ww = w * z, dd = d * z, y0 = foot - d - H * a, y1 = foot - d - H * b;
      const face = (sx, color) => { p.fillStyle = color; p.beginPath(); p.moveTo(cx, y0 + dd); p.lineTo(cx + sx * ww, y0); p.lineTo(cx + sx * ww, y1); p.lineTo(cx, y1 + dd); p.closePath(); p.fill(); };
      face(-1, left); face(1, right);
      p.fillStyle = roof; p.beginPath(); p.moveTo(cx, y1 + dd); p.lineTo(cx + ww, y1); p.lineTo(cx, y1 - dd); p.lineTo(cx - ww, y1); p.closePath(); p.fill();
      p.strokeStyle = rgba(c.roof, .5); p.lineWidth = .7; p.stroke();
      const from = Math.round(rows * a), to = Math.round(rows * b), n = Math.max(2, Math.round(cols * z));
      for (let r = from; r < to; r++) for (const side of [-1, 1]) for (let q = 0; q < n; q++) {
        const u0 = (q + .24) / n, u1 = (q + .76) / n, hh = H / rows, y = y => foot - d - hh * (r + y), X = u => cx + side * ww * u, Y = (u, v) => y(v) + dd * (1 - u);
        windows.push([X(u0), Y(u0, .24), X(u1), Y(u1, .24), X(u1), Y(u1, .74), X(u0), Y(u0, .74), side]);
      }
    }
    const pane = (win, color) => { p.fillStyle = color; p.beginPath(); p.moveTo(win[0], win[1]); p.lineTo(win[2], win[3]); p.lineTo(win[4], win[5]); p.lineTo(win[6], win[7]); p.closePath(); p.fill(); };
    windows.forEach((win, n) => pane(win, hash(i.name + n) < c.awake ? rgba(c.pane2, .35 + .5 * hash(n + i.name)) : rgba(c.pane, win[8] < 0 ? .55 : .38)));
    const top = foot - d - H;
    if (i.seed > .55) { p.strokeStyle = c.roof; p.lineWidth = 1.3; p.beginPath(); p.moveTo(cx, top); p.lineTo(cx, top - 16 - 16 * i.seed); p.stroke(); }
    else if (i.seed > .25) { p.fillStyle = right; p.fillRect(cx - 5, top - 9, 10, 9); p.fillStyle = roof; p.beginPath(); p.moveTo(cx - 6, top - 9); p.lineTo(cx, top - 14); p.lineTo(cx + 6, top - 9); p.fill(); }
    const out = { key, pic, windows, cx, foot, d, H, top, w: w * 2 + 8, h: foot + 4, mast: i.seed > .55 ? 16 + 16 * i.seed : 0 };
    this.towers.set(i.name, out);
    return out;
  }

  window(i, x) { const b = this.tower(i), w = b.windows[Math.floor(x.a * b.windows.length)], k = i.r / Math.max(1, Math.round(i.tr)); return { b, w, k, at: (px, py) => [i.x + (px - b.cx) * k, i.y + (py - (b.foot - b.d)) * k] }; }
  goal(i, x) { const { w, at } = this.window(i, x); return at((w[0] + w[4]) / 2, (w[1] + w[5]) / 2); }

  sky() {
    const { s } = this, c = s.c, pic = this.back = document.createElement('canvas');
    pic.width = s.canvas.width; pic.height = s.canvas.height; pic.of = s.w + 'x' + s.h;
    const p = pic.getContext('2d'); p.scale(s.k, s.k);
    const g = p.createLinearGradient(0, 0, 0, s.h); c.sky.forEach((x, i) => g.addColorStop(i / (c.sky.length - 1), x)); p.fillStyle = g; p.fillRect(0, 0, s.w, s.h);
    const R = Math.min(s.w, s.h) * (s.light ? .3 : .09), x = s.w * (s.light ? .3 : .16), y = s.h * (s.light ? .36 : .17);
    const halo = p.createRadialGradient(x, y, R * .9, x, y, R * 3.4); halo.addColorStop(0, rgba(c.orb, s.light ? .5 : .28)); halo.addColorStop(1, rgba(c.orb, 0)); p.fillStyle = halo; p.fillRect(0, 0, s.w, s.h);
    p.fillStyle = c.orb; p.beginPath(); p.arc(x, y, R, 0, 7); p.fill();
    if (!s.light) for (let i = 0; i < s.w * s.h / 5200; i++) { p.fillStyle = rgba('#ffffff', .15 + .6 * hash('m' + i)); p.fillRect(hash('sx' + i) * s.w, hash('sy' + i) ** 1.5 * s.h * .75, 1.3, 1.3); }
    // Two rows of far houses at the edge of the city.
    for (const [z, y0, a] of [[34, .62, .35], [22, .72, .55]]) { p.fillStyle = rgba(c.shade, a * (s.light ? .35 : .5)); for (let x = -10; x < s.w; x += z) { const h = s.h * (.06 + .17 * hash('far' + z + x)); p.fillRect(x, s.h * y0 - h, z * .86, s.h - s.h * y0 + h); } }
    const low = p.createLinearGradient(0, s.h * .5, 0, s.h); low.addColorStop(0, rgba(c.sky.at(-1), 0)); low.addColorStop(.6, rgba(c.sky.at(-1), .92)); low.addColorStop(1, c.sky.at(-1)); p.fillStyle = low; p.fillRect(0, s.h * .5, s.w, s.h * .5);
  }

  draw(t) {
    const { s, g: p } = this, c = s.c;
    if (this.back?.of !== s.w + 'x' + s.h || this.back.width !== s.canvas.width) this.sky();
    p.setTransform(1, 0, 0, 1, 0, 0); p.drawImage(this.back, 0, 0); p.setTransform(s.k, 0, 0, s.k, 0, 0);
    const all = [...s.items].sort((a, b) => a.y - b.y), rise = i => clamp(s.gather * 1.6 - i.seed * .6);
    // Streets, and what drives on them while Claude thinks.
    p.lineCap = 'round';
    if (s.items.length) for (const car of this.cars) {
      const i = all[Math.floor(car.a * all.length)], way = car.b < .5 ? 1 : -1, u = ((t * .16 * car.v * (.35 + s.flow * 2.2) + car.a * 7) % 1) * 2 - 1, L = this.tw * .9, x = i.x + this.tw * .5 * (car.b < .25 || car.b > .75 ? 1 : -1) * .5 + u * L * .5, y = i.y + i.r * .27 + way * u * L * .25 + 4;
      p.strokeStyle = rgba(car.b < .5 ? c.lit : c.made, (.25 + .7 * s.flow) * s.gather * (1 - u * u)); p.lineWidth = 2; p.beginPath(); p.moveTo(x, y); p.lineTo(x - 6 * (.4 + s.flow), y - way * 3 * (.4 + s.flow)); p.stroke();
    }
    for (const i of all) {
      const b = this.tower(i), k = i.r / Math.round(i.tr), up = rise(i), hot = Math.max(i.heat, i.focus * .6), x = i.x - b.cx * k, y = i.y - (b.foot - b.d) * k + (1 - up) * b.H * k * .9;
      p.fillStyle = rgba(c.shade, s.light ? .16 : .4); p.beginPath(); p.ellipse(i.x + i.r * .35, i.y + 3, i.r * 1.25, i.r * .55, 0, 0, 7); p.fill();
      if (hot > .03) {
        const beam = p.createLinearGradient(0, i.y, 0, i.y - b.H * k - 190); beam.addColorStop(0, rgba(c.lit, .55 * hot)); beam.addColorStop(1, rgba(c.lit, 0));
        p.fillStyle = beam; p.beginPath(); p.moveTo(i.x - i.r * .5, i.y - b.H * k * .8); p.lineTo(i.x - i.r * 1.2, i.y - b.H * k - 190); p.lineTo(i.x + i.r * 1.2, i.y - b.H * k - 190); p.lineTo(i.x + i.r * .5, i.y - b.H * k * .8); p.fill();
      }
      p.globalAlpha = (1 - .72 * i.dim) * clamp(up * 3);
      p.drawImage(b.pic, x, y, b.pic.width / s.dpr * k, b.pic.height / s.dpr * k);
      p.globalAlpha = 1;
      if (b.mast && up > .9) { p.fillStyle = rgba(c.lit, .35 + .65 * Math.max(0, Math.sin(t * 2 + i.seed * 20)) ** 6); p.beginPath(); p.arc(i.x, i.y - (b.H + b.mast) * k, 1.9, 0, 7); p.fill(); }
      for (const f of i.lit.values()) {
        const { w, at } = this.window(i, f), young = Math.exp(-(t - f.at) * 1.1), pts = [0, 2, 4, 6].map(q => at(w[q], w[q + 1])), mx = (pts[0][0] + pts[2][0]) / 2, my = (pts[0][1] + pts[2][1]) / 2, R = 9 + 34 * young, glow = p.createRadialGradient(mx, my, 0, mx, my, R);
        glow.addColorStop(0, rgba(c.lit, .5 + .45 * young)); glow.addColorStop(1, rgba(c.lit, 0)); p.fillStyle = glow; p.fillRect(mx - R, my - R, R * 2, R * 2);
        p.fillStyle = mix(c.lit, '#ffffff', .35 + .5 * young); p.beginPath(); pts.forEach(([a, b], n) => n ? p.lineTo(a, b) : p.moveTo(a, b)); p.closePath(); p.fill();
      }
    }
    s.comet(c.lit, 3, .16);
  }
}

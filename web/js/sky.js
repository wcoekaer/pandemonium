// By day: haze above, blue below, and rays from a sun that is where it is at this hour. At night the moon is out, and it still does not get dark.
const DAY = [[0, '#b9bfee', '#a9b4ea', '#8c9fe0', '#fdf6e4'], [6, '#ffe0c4', '#ffc9cf', '#8cbdea', '#fff4e4'], [10, '#e6f6fb', '#9ed8f1', '#57b9e8', '#fffdf4'], [16, '#eaf7f8', '#a0d8ee', '#52b4e2', '#fffbea'], [19, '#ffd795', '#ffb8a6', '#8fa6e2', '#fff3d0'], [22, '#dcc4ee', '#c0b6ec', '#8a9fdf', '#fdf0e6'], [24, '#b9bfee', '#a9b4ea', '#8c9fe0', '#fdf6e4']];
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
export function daylight(c, hour = new Date().getHours() + new Date().getMinutes() / 60) {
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

// The floor of a hall with a glass roof: the light falls in from the upper left, between the ribs.
function hall(c) {
  [c.width, c.height] = [1600, 1000];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height;
  let f = g.createRadialGradient(W * .46, H * .4, 60, W * .5, H * .5, W * .66); f.addColorStop(0, '#347069'); f.addColorStop(.42, '#2a625d'); f.addColorStop(1, '#143f3d'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) {
    const x = -260 + i * 215, w = 108 + 34 * Math.sin(i * 2.3), lean = 560 + i * 30; f = g.createLinearGradient(x, 0, x + lean, H); f.addColorStop(0, 'rgba(255,240,200,.15)'); f.addColorStop(.55, 'rgba(255,240,200,.06)'); f.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = f; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w, 0); g.lineTo(x + w * 1.5 + lean, H); g.lineTo(x + lean, H); g.fill();
  }
  f = g.createLinearGradient(0, 0, 0, 130); f.addColorStop(0, 'rgba(8,34,33,.72)'); f.addColorStop(1, 'rgba(8,34,33,0)'); g.fillStyle = f; g.fillRect(0, 0, W, 130);
}

// The nebula behind everything: painted once, moved by CSS.
export function sky(c, theme = 'scifi') {
  if (theme === 'aloft') return daylight(c);
  if (theme === 'steam') return hall(c);
  [c.width, c.height] = theme === 'war' ? [1600, 1000] : [480, 300];
  const g = c.getContext('2d', { willReadFrequently: true }), W = c.width, H = c.height, im = g.createImageData(W, H);
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, N = 64, lat = Array.from({ length: N * N }, rnd);
  const at = (x, y) => lat[(y & 63) * N + (x & 63)], sm = t => t * t * (3 - 2 * t);
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  const fbm = (x, y) => { let a = .5, s = 0; for (let k = 0; k < 5; k++) { s += a * noise(x, y); x = x * 2.03 + 9; y = y * 2.03 + 4; a *= .5; } return s; };
  const paint = f => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = f(x, y), p = (y * W + x) * 4; im.data[p] = v[0]; im.data[p + 1] = v[1]; im.data[p + 2] = v[2]; im.data[p + 3] = 255; } g.putImageData(im, 0, 0); };
  const edge = (x, y) => Math.min(1, Math.hypot(x / W - .5, (y / H - .5) * .9) * 1.5) ** 2;
  if (theme === 'dungeon') return paint((x, y) => { const n = fbm(x / 60, y / 60) - .5 + .06 * rnd(), k = 1 - .72 * edge(x, y) + .5 * n; return [21 * k, 42 * k, 66 * k]; });
  if (theme === 'grid') return paint((x, y) => { const k = Math.max(0, 1 - Math.hypot((x / W - .5) * 1.5, y / H - .42) * 1.5) ** 2; return [0, 15 * k, 24 * k]; });
  if (theme === 'war') {                                  // a map with contour lines
    const w = 201, high = Array.from({ length: w * 127 }, (_, i) => 15 * fbm((i % w) / 34 + 3, Math.floor(i / w) / 34 + 5));
    const at_ = (x, y) => { const i = Math.floor(x / 8), j = Math.floor(y / 8), u = x / 8 - i, v = y / 8 - j, q = j * w + i; return (high[q] * (1 - u) + high[q + 1] * u) * (1 - v) + (high[q + w] * (1 - u) + high[q + w + 1] * u) * v; };
    return paint((x, y) => { const a = at_(x, y), slope = Math.hypot(at_(x + 1, y) - a, at_(x, y + 1) - a) + 1e-4, n = Math.round(a), line = Math.max(0, 1 - Math.abs(a - n) / slope / (n % 5 ? .8 : 1.5)) * (n % 5 ? .5 : .95), k = (1 - .55 * edge(x, y)) * (.82 + .035 * a); return [24 * k + 58 * line * k, 29 * k + 54 * line * k, 17 * k + 26 * line * k]; });
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / 90, v = y / 90, q = fbm(u, v), r = fbm(u + 3 * q + 1.7, v + 3 * q + 9.2), k = Math.max(0, r - .38) * 2.1, m = Math.max(0, q - .45) * 2, p = (y * W + x) * 4;
    im.data[p] = 4 + 70 * k * m + 26 * m; im.data[p + 1] = 6 + 66 * k * (1 - m * .6); im.data[p + 2] = 11 + 74 * k + 44 * m; im.data[p + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${.12 + .6 * rnd() ** 4})`; g.fillRect(rnd() * W, rnd() * H, .7, .7); }
}

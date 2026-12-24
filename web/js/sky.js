// What is behind everything: painted once, moved by CSS.
import { SKINS } from './skins.js';

export function sky(c, theme = 'scifi') {
  if (SKINS[theme]?.sky) return SKINS[theme].sky(c);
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

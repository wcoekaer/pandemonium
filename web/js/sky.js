// The nebula behind everything: painted once, moved by CSS.
export function sky(c) {
  const g = c.getContext('2d'), W = c.width, H = c.height, im = g.createImageData(W, H);
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, N = 64, lat = Array.from({ length: N * N }, rnd);
  const at = (x, y) => lat[(y & 63) * N + (x & 63)], sm = t => t * t * (3 - 2 * t);
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  const fbm = (x, y) => { let a = .5, s = 0; for (let k = 0; k < 5; k++) { s += a * noise(x, y); x = x * 2.03 + 9; y = y * 2.03 + 4; a *= .5; } return s; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / 90, v = y / 90, q = fbm(u, v), r = fbm(u + 3 * q + 1.7, v + 3 * q + 9.2), k = Math.max(0, r - .38) * 2.1, m = Math.max(0, q - .45) * 2, p = (y * W + x) * 4;
    im.data[p] = 4 + 70 * k * m + 26 * m; im.data[p + 1] = 6 + 66 * k * (1 - m * .6); im.data[p + 2] = 11 + 74 * k + 44 * m; im.data[p + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${.12 + .6 * rnd() ** 4})`; g.fillRect(rnd() * W, rnd() * H, .7, .7); }
}

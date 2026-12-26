// Light for things that are solid. `h` is the Holo. The sun stands up on the left, and all light comes from there.
import { R, rgba, hash, tone, path } from './skins.js';

const SUN = [-.56, .72, -.41];
export const rnd = s => { const v = Math.sin((hash(s) + s.length) * 7919.3) * 43758.5; return v - Math.floor(v); };      // names that are nearly the same give numbers that are not
export const mix = (a, b, u) => a.map((v, i) => Math.round(v + (b[i] - v) * u));
export const lit = (c, x, y, z) => { const l = x * SUN[0] + y * SUN[1] + z * SUN[2]; return tone(c, l > 0 ? 1 + .26 * l : 1 + .42 * l); };
export const busy = s => s.state === 'working' || s.state === 'command';
// How much a surface with this normal faces the viewer.
export const faces = (h, x, y, z) => y * h.sp - (x * h.sy + z * h.cy) * h.cp;
export const fill = (g, pts, c, a = 1) => { path(g, pts); g.fillStyle = rgba(c, a); g.fill(); };
export const solid = (g, pts, c) => { fill(g, pts, c); g.strokeStyle = rgba(c, 1); g.lineWidth = .8; g.stroke(); };        // its own edge, so that no gap shows between two sides
// A sheet that always faces the viewer. `f` draws on it in units of the map: its foot is at 0,0, and up is negative.
export const card = (h, x, y, z, size, f) => { const g = h.g, e = h.pr(x, y, z), k = e[2] * size; g.save(); g.translate(e[0], e[1]); g.scale(k, k); f(g, k); g.restore(); };
// With many machines the one in front stands low. This lifts all of them, so that its name stays above the line of hints.
export const raise = h => { h.cY -= h.F * .06 * Math.max(0, Math.min(1, (h.far - 1600) / 700)); };
// Where agents stand when something big is at the back of a platform: around its front and its sides. They glide to a new place.
const stood = new Map();
export function apron(s, m, i, n, y, t) {
  const inner = n > 7 && i % 2 === 1, span = Math.min(4.3, .98 * (n - 1)), a = -Math.PI / 2 + (n > 1 ? span * (i / (n - 1) - .5) : 0) * (inner ? .8 : 1), r = R * (n === 1 ? .5 : inner ? .42 : .8);
  const want = [m.x + r * Math.cos(a), y, m.z + r * Math.sin(a)], was = stood.get(s.key), now = !was || t === 4 ? want : was.map((v, j) => v + (want[j] - v) * .07);
  stood.set(s.key, now); if (stood.size > 400) stood.delete(stood.keys().next().value);
  return [...now];
}

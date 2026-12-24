// Light for things that are solid. `h` is the Holo. The sun stands up on the left, and all light comes from there.
import { rgba, hash, tone, path } from './skins.js';

const SUN = [-.56, .72, -.41];
export const rnd = s => { const v = Math.sin((hash(s) + s.length) * 7919.3) * 43758.5; return v - Math.floor(v); };      // names that are nearly the same give numbers that are not
export const mix = (a, b, u) => a.map((v, i) => Math.round(v + (b[i] - v) * u));
export const lit = (c, x, y, z) => { const l = x * SUN[0] + y * SUN[1] + z * SUN[2]; return tone(c, l > 0 ? 1 + .26 * l : 1 + .42 * l); };
export const busy = s => s.state === 'working' || s.state === 'command';
// How much a surface with this normal faces the viewer.
export const faces = (h, x, y, z) => y * h.sp - (x * h.sy + z * h.cy) * h.cp;
export const fill = (g, pts, c, a = 1) => { path(g, pts); g.fillStyle = rgba(c, a); g.fill(); };
export const solid = (g, pts, c) => { fill(g, pts, c); g.strokeStyle = rgba(c, 1); g.lineWidth = .8; g.stroke(); };        // its own edge, so that no gap shows between two sides

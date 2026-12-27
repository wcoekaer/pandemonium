// Mercury: every project is a drop of liquid metal. Drops run together when they meet, also with the one under the pointer.
import { MOST, hash, program, rgb } from './world.js';

const FRAGMENT = `out vec4 o;
uniform vec4 b[${MOST + 28}]; uniform vec4 ring[6]; uniform int n; uniform vec2 size; uniform float k, t, dark, gather; uniform vec3 stage, hot, sky, floor_, tone;
vec3 room(vec3 r, float film) {                                          // the studio that the metal shows: a dark floor, a bright sky, two lamps
  float y = r.y + .12 * sin(r.x * 3. + t * .22) + .05 * sin(r.x * 7. - t * .31);
  vec3 c = mix(floor_, sky, smoothstep(-.55, .75, y));
  c = mix(c, floor_ * .55, smoothstep(.10, .0, abs(y + .02)) * .85);
  c += (1. - .35 * dark) * smoothstep(.16, .05, abs(y - .52 - .1 * r.x)) * vec3(1.) * .75;
  c += smoothstep(.985, .998, dot(r, normalize(vec3(-.5, .62, .6)))) * 1.4;
  vec3 rainbow = .5 + .5 * cos(6.283 * (film * 1.15 + vec3(.0, .33, .67)) + r.x * 2. + t * .15);
  return mix(c, c * (.55 + rainbow), .42);
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * k - gl_FragCoord.y) / k;
  float f = 0., heat = 0.; vec2 g = vec2(0.);
  for (int i = 0; i < n; i++) {
    vec2 d = p - b[i].xy; float r2 = b[i].z * b[i].z, d2 = dot(d, d) + .5, x = r2 / d2, w = x * x;
    f += w; g -= d * (w / d2) * 4.; heat += w * b[i].w;
  }
  heat /= max(f, .001);
  float q = pow(max(f, 1e-6), -.25), edge = fwidth(q) * 1.2 + .001, in_ = smoothstep(1. + edge, 1. - edge, q);
  vec2 way = -g / max(length(g), 1e-6);
  float shade = smoothstep(1.9, .95, pow(max(f * .9, 1e-6), -.25));
  vec3 back = stage * (1. - .07 * dark) + (dark > .5 ? .035 : .06) * (1. - p.y / size.y);
  back = mix(back, back * mix(.80, .55, dark), shade * .8);
  back += hot * heat * smoothstep(2.6, 1., q) * (1. - in_) * .5;
  float wave = 0.;
  for (int i = 0; i < 6; i++) { float d = length(p - ring[i].xy), age = ring[i].z; wave += ring[i].w * exp(-age * 1.7) * sin(d * .22 - age * 15.) * smoothstep(0., .25, age) * exp(-d / 130.); }
  q = clamp(q, 0., 1.);
  vec3 nn = normalize(vec3(way * q + way * wave * .5 + .02 * vec2(sin(p.y * .03 + t), cos(p.x * .03 - t)), sqrt(max(0., 1. - q * q)) + .04)); nn.y = -nn.y;
  vec3 c = room(reflect(vec3(0., 0., -1.), nn), nn.z + p.x / size.x * .5) * tone;
  float rim = pow(1. - nn.z, 3.);
  c = mix(c, hot * (.55 + 1.1 * dot(c, vec3(.33))), clamp(heat * .95, 0., .92)); c += rim * mix(vec3(.12), hot, clamp(heat * 1.5, 0., 1.)) * .8;
  o = vec4(mix(back, c, in_), 1.);
}`;

export default class Mercury {
  static rough = .6;

  constructor(stage) {
    this.s = stage; this.rings = [];
    const gl = this.g = stage.gl();
    this.q = program(gl, 'void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0., 1.); }', FRAGMENT);
  }

  recolor() { /* the colors are given anew with each picture */ }
  end() { this.g.getExtension('WEBGL_lose_context')?.loseContext(); }
  land(item, spot, quiet) { if (!quiet) this.rings = [...this.rings.slice(-5), { item, at: this.s.t }]; }

  draw(t) {
    const { s, g: gl, q: { u } } = this, a = new Float32Array((MOST + 28) * 4), r = new Float32Array(24);
    let n = 0;
    const drop = (x, y, r, heat) => { if (n < MOST + 28) a.set([x, y, Math.max(.1, r), heat], n++ * 4); };
    const g = s.gather, wild = (seed, k) => [s.w * (.5 + .42 * Math.sin(t * (.1 + .08 * seed) + seed * 40 + k)), s.h * (.5 + .4 * Math.cos(t * (.12 + .07 * seed) + seed * 71 + k))];
    for (const i of s.items) {
      const [x, y] = g < .995 ? wild(i.seed, 0) : [i.x, i.y], wob = .035 * i.r;
      drop(x + (i.x - x) * g + wob * Math.sin(t * .9 + i.seed * 30), y + (i.y - y) * g + wob * Math.cos(t * .8 + i.seed * 50), i.r * (.8 + .06 * Math.sin(t + i.seed * 9) + .12 * i.heat + .07 * i.focus - .22 * i.dim), Math.max(i.heat, i.focus * .5));
    }
    if (!s.items.length) for (let k = 0; k < 9; k++) drop(...wild(hash('d' + k), k), 40 + 60 * hash('r' + k), 0);
    // While Claude thinks, small drops wander from one project to another.
    if (s.flow > .03 && s.items.length > 1) for (let k = 0; k < 14; k++) {
      const x = t * (.16 + .1 * hash('v' + k)) + hash('p' + k) * 9, turn = Math.floor(x), e = x - turn, m = e * e * (3 - 2 * e), A = s.items[Math.floor(hash(k + 'a' + turn) * s.items.length)], B = s.items[Math.floor(hash(k + 'a' + (turn + 1)) * s.items.length)];
      drop(A.x + (B.x - A.x) * m + Math.sin(e * Math.PI) * 40 * (hash('b' + k) - .5), A.y + (B.y - A.y) * m - Math.sin(e * Math.PI) * 50 * hash('c' + k), (4 + 7 * hash('s' + k)) * s.flow, .35 * s.flow);
    }
    for (const f of s.flights) { const [x, y] = s.way(f); drop(x, y, 11 * Math.min(1, f.u * 6), 1); const [x2, y2] = s.way(f, Math.max(0, f.u - .06)); drop(x2, y2, 7 * Math.min(1, f.u * 6), 1); }
    if (s.ptr.on && !s.small) { this.px = (this.px ?? s.ptr.x) + (s.ptr.x - (this.px ?? s.ptr.x)) * .16; this.py = (this.py ?? s.ptr.y) + (s.ptr.y - (this.py ?? s.ptr.y)) * .16; if (s.ptr.x > -999) drop(this.px, this.py, 17, .0); else this.px = undefined; }
    this.rings.forEach((x, i) => r.set([x.item.x, x.item.y, t - x.at, 1], i * 4));
    gl.viewport(0, 0, s.canvas.width, s.canvas.height);
    gl.uniform4fv(u('b'), a); gl.uniform4fv(u('ring'), r); gl.uniform1i(u('n'), n); gl.uniform2f(u('size'), s.w, s.canvas.height / s.k); gl.uniform1f(u('k'), s.k); gl.uniform1f(u('t'), t); gl.uniform1f(u('dark'), s.light ? 0 : 1); gl.uniform1f(u('gather'), g);
    for (const [k, v] of Object.entries({ stage: s.c.stage, hot: s.c.lit, sky: s.c.grain, floor_: s.c.grain2 })) gl.uniform3fv(u(k), rgb(v));
    gl.uniform3f(u('tone'), 1, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Files that were read stay in the metal as small sparks.
    const p = s.pen;
    for (const i of s.items) for (const x of i.lit.values()) {
      const a = x.a * 6.283, d = i.r * .62 * Math.sqrt(x.b), young = Math.exp(-(t - x.at) * 1.2);
      p.fillStyle = s.c.lit; p.globalAlpha = .9 * g; p.beginPath(); p.arc(i.x + Math.cos(a) * d, i.y + Math.sin(a) * d, 1.8 + 4 * young, 0, 7); p.fill();
    }
    p.globalAlpha = 1;
  }
}

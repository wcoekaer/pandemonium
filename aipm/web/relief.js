// Relief: a map of a country that does not exist. Every project is a mountain, and each file that was read gets a beacon.
import { MOST, program, rgb, rgba } from './world.js';

const FRAGMENT = `out vec4 o;
uniform vec4 m[${MOST}]; uniform vec4 e[${MOST}]; uniform int n; uniform vec2 size; uniform vec3 ptr; uniform float k, t, dark, gather, flow; uniform vec3 stage, line, hot, water, high;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * k - gl_FragCoord.y) / k;
  float rough = noise(p * .012 + 3.) * .55 + noise(p * .03) * .28 + noise(p * .07) * .12;
  vec2 bent = p + 16. * vec2(noise(p * .017) - .5, noise(p * .017 + 40.) - .5);
  float hill = 0., heat = 0., pale = 0.;
  for (int i = 0; i < n; i++) {
    vec2 d = bent - m[i].xy; float r = m[i].z, x = dot(d, d) / (r * r), w = exp(-x * 1.15) + .35 * exp(-x * .32);
    hill += w * e[i].y * gather; heat += exp(-x * .8) * m[i].w; pale += exp(-x * .5) * e[i].x;
  }
  hill += .10 * rough + .12 * rough * smoothstep(.08, .4, hill) + (1. - gather) * .75 * noise(p * .006 + t * .04);
  hill += .16 * exp(-dot(p - ptr.xy, p - ptr.xy) / 5200.) * ptr.z;                    // the ground rises a little under the pointer
  float sea = .235, land = smoothstep(sea - .004, sea + .004, hill), lift = max(0., hill - sea);
  vec2 slope = vec2(dFdx(hill), dFdy(hill)) * k * 34.;
  float sun = clamp(.5 + dot(slope, normalize(vec2(.8, -.6))) * mix(.9, .7, dark), 0., 1.);
  vec3 ground = mix(stage, high, smoothstep(0., 1.25, lift)); ground *= mix(.80, 1.16, sun);
  float deep = hill - .10 * rough, wv = deep * 21. + .06 * sin(t * .5); vec3 wet = mix(water, stage, smoothstep(0., sea, deep) * .55); wet = mix(wet, line, (1. - smoothstep(0., 1.4, abs(fract(wv - .5) - .5) / max(fwidth(wv), 1e-4))) * .16 * smoothstep(.0, .06, deep));
  vec3 c = mix(wet, ground, land);
  float lv = lift * 15., f = abs(fract(lv - .5) - .5) / max(fwidth(lv), 1e-4), thick = mod(floor(lv + .5), 5.) < .5 ? 1.5 : .75;
  float ln = (1. - smoothstep(thick * .5, thick * .5 + 1., f / k * 1.)) * land * (mod(floor(lv + .5), 5.) < .5 ? .9 : .5);
  float climb = smoothstep(.75, 1., sin(lift * 17. - t * 5.) * .5 + .5) * clamp(heat, 0., 1.);
  float drift = smoothstep(.9, 1., sin(hill * 26. - t * 1.7) * .5 + .5) * flow * land * .5;
  vec3 ink = mix(line, hot, clamp(heat * 1.2 + drift, 0., 1.));
  c = mix(c, ink, clamp(ln * (1. - .6 * clamp(pale, 0., 1.)), 0., 1.)); c = mix(c, hot, climb * .30 * land + clamp(heat, 0., 1.) * .10);
  float shore = 1. - smoothstep(0., 1.6, abs(hill - sea) / max(fwidth(hill), 1e-5)); c = mix(c, line, shore * .85);
  c = mix(c, stage, .45 * clamp(pale, 0., 1.) * land);
  vec2 net = abs(fract(p / 120.) - .5); float grid = smoothstep(.496, .4995, max(net.x, net.y)); c = mix(c, line, grid * .13);
  o = vec4(c, 1.);
}`;

export default class Relief {
  static rough = .75;

  constructor(stage) {
    this.s = stage;
    const gl = this.g = stage.gl();
    this.q = program(gl, 'void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0., 1.); }', FRAGMENT);
  }

  recolor() { /* the colors are given anew with each picture */ }
  end() { this.g.getExtension('WEBGL_lose_context')?.loseContext(); }
  goal(i, x) { const a = x.a * 6.283, d = i.r * .78 * Math.sqrt(x.b); return [i.x + Math.cos(a) * d, i.y + Math.sin(a) * d]; }

  draw(t) {
    const { s, g: gl, q: { u } } = this, a = new Float32Array(MOST * 4), e = new Float32Array(MOST * 4), p = s.pen;
    s.items.forEach((i, n) => { a.set([i.x, i.y, i.r * 1.02, Math.max(i.heat, i.focus * .55)], n * 4); e.set([i.dim, .62 + .5 * Math.min(1, Math.log10(1 + i.files) / 4) + .12 * i.focus, 0, 0], n * 4); });
    gl.viewport(0, 0, s.canvas.width, s.canvas.height);
    gl.uniform4fv(u('m'), a); gl.uniform4fv(u('e'), e); gl.uniform1i(u('n'), s.items.length); gl.uniform2f(u('size'), s.w, s.canvas.height / s.k); gl.uniform3f(u('ptr'), s.ptr.x, s.ptr.y, s.ptr.on);
    for (const [k, v] of Object.entries({ k: s.k, t, dark: s.light ? 0 : 1, gather: s.gather, flow: s.flow })) gl.uniform1f(u(k), v);
    for (const [k, v] of Object.entries({ stage: s.c.stage, line: s.c.grain, hot: s.c.lit, water: s.c.grain2, high: s.c.high })) gl.uniform3fv(u(k), rgb(v));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // The way to a file is a dotted route, as on a map of an expedition.
    for (const f of s.flights) {
      p.strokeStyle = rgba(s.c.lit, .95); p.lineWidth = 2; p.setLineDash([2, 6]); p.lineCap = 'round'; p.beginPath();
      for (let k = 0; k <= 24; k++) { const [x, y] = s.way(f, f.u * k / 24); k ? p.lineTo(x, y) : p.moveTo(x, y); }
      p.stroke(); p.setLineDash([]);
    }
    for (const i of s.items) for (const x of i.lit.values()) {
      const [bx, by] = this.goal(i, x), age = t - x.at, pop = Math.min(1, age * 4), z = 4.6 * (age < .4 ? 1 + Math.sin(pop * Math.PI) * .8 : 1);
      p.globalAlpha = s.gather;
      if (age < 1.6) { p.strokeStyle = rgba(s.c.lit, 1 - age / 1.6); p.lineWidth = 1.6; p.beginPath(); p.arc(bx, by, 6 + age * 26, 0, 7); p.stroke(); }
      p.fillStyle = s.c.lit; p.strokeStyle = s.c.stage; p.lineWidth = 1.2; p.beginPath(); p.moveTo(bx, by - z); p.lineTo(bx + z * .9, by + z * .7); p.lineTo(bx - z * .9, by + z * .7); p.closePath(); p.fill(); p.stroke();
    }
    p.globalAlpha = 1;
  }
}

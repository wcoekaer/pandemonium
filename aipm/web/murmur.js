// Murmur: every project is a flock. While Claude reads, birds from everywhere sweep over to the project it is in, and the file it read stays lit.
import { MOST, clamp, program, rgb } from './world.js';

const VERTEX = `
layout(location=0) in vec3 dir; layout(location=1) in vec4 seed; layout(location=2) in float who; layout(location=3) in float lit;
uniform vec4 item[${MOST}]; uniform vec4 more[${MOST}]; uniform vec2 trail[32]; uniform vec4 call; uniform vec2 size; uniform vec3 ptr; uniform float t, gather, flow, dpr, count, big, dark;
uniform vec3 plain, deep, hot;
out vec4 tint; out float soft;
vec2 turn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
void main() {
  vec4 it = item[int(who)], m = more[int(who)];
  float spin = t * (.14 + .1 * m.y) + m.y * 6.3 + it.w * 1.5;
  vec3 d = dir; d.xz = turn(d.xz, spin); d.xy = turn(d.xy, m.y * 2. - 1.);
  float shell = seed.x < .72 ? .97 + .06 * seed.y : .25 + .7 * seed.y;
  float beat = 1. + .035 * sin(t * 1.3 + m.y * 20.) + it.w * .14 * sin(t * 9. - shell * 7.);
  vec3 p = d * it.z * shell * beat;
  p.xy += it.z * .05 * vec2(sin(t * .9 + seed.z * 40.), cos(t * 1.1 + seed.w * 40.));
  vec2 pos = it.xy + p.xy; float z = d.z * shell, lone = 0.;
  // Before anybody has signed in there is one great flock, and no names.
  float u = seed.x * 6.283 + t * (.05 + .09 * seed.y), w = seed.z * 2. - 1.;
  vec2 wild = size * .5 + vec2(sin(u) + .35 * sin(u * 2. + t * .3 + w), .62 * cos(u * 1.5 + t * .11) + .3 * w * sin(u + t * .4)) * size * vec2(.36, .42) + vec2(sin(seed.w * 60. + t * .6), cos(seed.y * 60. + t * .5)) * 46. * (1. + seed.w);
  float g = smoothstep(0., 1., clamp(gather * 1.7 - seed.w * .7, 0., 1.));
  pos = mix(wild, pos, g); z = mix(w, z, g);
  // Thinking: some leave for another project and come back.
  float go = smoothstep(.0, .25, flow - .75 * seed.y - .1) * step(seed.y, .3) * g;
  if (go > 0.) {
    vec4 b = item[int(mod(who + 1. + floor(seed.z * (count - 1.)), count))];
    float k = fract(t * (.1 + .08 * seed.w) + seed.x), e = smoothstep(0., 1., k);
    vec2 a = it.xy + d.xy * it.z, c = b.xy + d.yx * b.z, v = c - a;
    vec2 path = mix(a, c, e) + vec2(-v.y, v.x) * sin(e * 3.1416) * (seed.w - .5) * .55 + 9. * vec2(sin(t * 3. + seed.z * 50.), cos(t * 2.6 + seed.y * 50.)) * sin(e * 3.1416);
    pos = mix(pos, path, go * step(1.5, count)); lone = go * sin(k * 3.1416);
  }
  // Reading: the flock that was called. Each bird follows a little later than the one before it.
  float called = step(1. - .3 * call.w, seed.z) * smoothstep(0., .5, call.w) * g;
  if (called > 0.) {
    float late = seed.w * 30.; vec2 c = mix(trail[int(late)], trail[min(int(late) + 1, 31)], fract(late));
    float a = seed.x * 6.283 + t * (1.6 + 1.4 * seed.y), r = call.z * (1.12 + .55 * seed.y * seed.y) + 8.;
    vec2 ring = vec2(cos(a), sin(a) * (.45 + .4 * seed.w)); ring = turn(ring, .6 * sin(t * .7) + seed.y);
    pos = mix(pos, c + ring * r + 5. * vec2(sin(t * 5. + seed.w * 60.), cos(t * 4. + seed.x * 60.)), called); lone = max(lone, called);
  }
  vec2 away = pos - ptr.xy; float near = length(away);
  pos += away / max(near, 1.) * 34. * exp(-near * near / 5200.) * ptr.z;
  float shown = lit > -900. ? 1. : 0., fresh = shown * exp(-max(0., t - lit) * .8);
  gl_Position = vec4(pos.x / size.x * 2. - 1., 1. - pos.y / size.y * 2., 0., 1.);
  float far = .5 + .5 * z;
  gl_PointSize = dpr * big * (mix(1.15, 2.7, far * far) + shown * 8. + fresh * 12. + lone * .7 + it.w * .5);
  vec3 c = mix(deep, plain, .25 + .75 * far); c = mix(c, hot, clamp(max(shown, called * .95 + lone * .25) + it.w * .35 * far + more[int(who)].x * .55, 0., 1.));
  float alpha = mix(.28, .95, far) * mix(.55, 1., g);
  alpha = max(alpha * (1. - .78 * m.z * (1. - lone)), shown);
  tint = vec4(c, alpha); soft = shown;
}`;
const FRAGMENT = `in vec4 tint; in float soft; out vec4 o; uniform float dark;
void main() { float d = length(gl_PointCoord - .5); float a = mix(smoothstep(.5, .32, d), smoothstep(.5, .0, d) * 1.1 + smoothstep(.22, .16, d), soft) * tint.a; a = min(a, 1.); o = vec4(tint.rgb * a, a * mix(1., .35, dark)); }`;

export default class Murmur {
  constructor(stage) {
    this.s = stage;
    const gl = this.g = stage.gl();
    this.q = program(gl, VERTEX, FRAGMENT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.fill();
  }

  fill() {
    const { s, g: gl } = this, all = s.items, n = s.small ? 1500 : s.w < 700 ? 9000 : 26000, weight = all.map(i => (i.tr || 20) ** 2 + 60 || 1), sum = weight.reduce((a, b) => a + b, 0) || 1;
    const dir = new Float32Array(n * 3), seed = new Float32Array(n * 4), who = new Float32Array(n);
    this.lit = new Float32Array(n).fill(-999); this.parts = []; this.n = n;
    let k = 0, at = 0;
    for (let j = 0; j < Math.max(1, all.length); j++) {
      const share = j >= all.length - 1 ? n - at : Math.round(n * weight[j] / sum);
      this.parts.push([at, share]);
      for (let i = 0; i < share; i++, k++) {
        const y = 1 - 2 * (i + .5) / share, r = Math.sqrt(1 - y * y), a = i * 2.39996;
        dir.set([Math.cos(a) * r, y, Math.sin(a) * r], k * 3); seed.set([Math.random(), Math.random(), Math.random(), Math.random()], k * 4); who[k] = j;
      }
      at += share;
    }
    [[dir, 3], [seed, 4], [who, 1], [this.lit, 1]].forEach(([data, width], i) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, i === 3 ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, width, gl.FLOAT, false, 0, 0);
      this.litBuffer = b;
    });
    for (const i of all) for (const x of i.lit.values()) this.land(i, x, true);
  }

  land(item, spot, quiet) {
    const [at, n] = this.parts[item.n] || [0, 1], k = at + Math.floor(spot.a * n), { g: gl } = this;
    this.lit[k] = quiet ? this.s.t - 60 : this.s.t;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.litBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, k * 4, this.lit, k, 1);
  }

  dark() { this.lit.fill(-999); this.g.bindBuffer(this.g.ARRAY_BUFFER, this.litBuffer); this.g.bufferData(this.g.ARRAY_BUFFER, this.lit, this.g.DYNAMIC_DRAW); }
  recolor() { /* the colors are given anew with each picture */ }
  end() { this.g.getExtension('WEBGL_lose_context')?.loseContext(); }

  draw(t) {
    const { s, g: gl, q: { u } } = this, a = new Float32Array(MOST * 4), b = new Float32Array(MOST * 4), tr = new Float32Array(64), dark = s.light ? 0 : 1;
    s.items.forEach((i, n) => { a.set([i.x, i.y, i.r * (1 + .08 * i.focus), i.heat], n * 4); b.set([i.focus, i.seed, i.dim, 0], n * 4); });
    for (let i = 0; i < 32; i++) tr.set(s.trail[Math.min(i * 2, s.trail.length - 1)] || [0, 0], i * 2);
    gl.viewport(0, 0, s.canvas.width, s.canvas.height);
    const c = rgb(s.c.stage); gl.clearColor(...c, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4fv(u('item'), a); gl.uniform4fv(u('more'), b); gl.uniform2fv(u('trail'), tr); gl.uniform4f(u('call'), s.call.x, s.call.y, s.call.r, s.call.k); gl.uniform2f(u('size'), s.w, s.h);
    gl.uniform3f(u('ptr'), s.ptr.x, s.ptr.y, s.ptr.on); gl.uniform1f(u('big'), s.small ? .8 : clamp(s.w / 1100, .85, 1.25));
    for (const [k, v] of Object.entries({ t, gather: s.gather, flow: s.flow, dpr: s.k, count: Math.max(1, s.items.length), dark })) gl.uniform1f(u(k), v);
    gl.uniform3fv(u('plain'), rgb(s.c.grain)); gl.uniform3fv(u('deep'), rgb(s.c.grain2)); gl.uniform3fv(u('hot'), rgb(s.c.lit));
    gl.drawArrays(gl.POINTS, 0, this.n);
    s.comet(s.c.lit, 2, .3);
  }
}

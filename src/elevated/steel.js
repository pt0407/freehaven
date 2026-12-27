// What the elevated railway is made of: a mesher that bends along the track, the
// shapes of the viaduct, its stations and its trains, and one material that draws
// riveted plate, tarred timber, rail, concrete, glass and lamp from how far along
// and up each face a point is.
import * as THREE from 'three';
import { NIGHT } from '../world.js';
import { NOISE_GLSL } from '../shade.js';

// what a face is made of; LIT is added where a row of lamps hangs over it
export const PAINT = 0, PLATE = 1, TIMBER = 2, RAIL = 3, CONCRETE = 4, TACTILE = 5, PANE = 6, LAMP = 7, CARD = 8, INSIDE = 9, FLUTED = 10, DARK = 11, HEAD = 12, TAIL = 13, SHELL = 14, TREAD = 15, LIT = 32;

export const TRACKS = [-4.4, 0, 4.4];
export const LEGS = 7.2;            // columns stand this far either side of the middle
export const DECK = -0.35;          // top of the girders, below the top of the rail
export const DEEP = 1.15;           // how deep they are
export const FLOOR = 1.08;          // train floors and platforms, above the rail
export const EDGE = 6.02, BACK = 10.1;      // a platform's two sides, from the middle
export const HALF = 54;             // half as long as a platform
export const CAR = { half: 8.6, long: 17.9, wide: 1.5, doors: [-5.6, 0, 5.6], door: 0.66 };

const srgb = new Map();
const tone = (hex) => {
  if (!srgb.has(hex)) srgb.set(hex, new THREE.Color(hex).toArray().map((v) => Math.round(v * 255)));
  return srgb.get(hex);
};

// `where(s, o, y)` puts a point so far along, across and up into the world, less
// the piece's own origin
export class Mesh3 {
  constructor(where, origin = [0, 0, 0]) {
    this.where = where;
    this.origin = origin;
    this.pos = []; this.nor = []; this.col = []; this.uv = []; this.at = []; this.slide = null;
    this.n = 0;
  }

  // four corners counter-clockwise from the front, in the world
  face(a, b, c, d, colour, kind, u0, v0, u1, v1, slide = 0) {
    const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    let x = e[1] * f[2] - e[2] * f[1], y = e[2] * f[0] - e[0] * f[2], z = e[0] * f[1] - e[1] * f[0];
    const l = Math.hypot(x, y, z) || 1;
    x = Math.round(x / l * 127); y = Math.round(y / l * 127); z = Math.round(z / l * 127);
    const [r, g, bl] = Array.isArray(colour) ? colour : tone(colour);
    for (const [p, u, v] of [[a, u0, v0], [b, u1, v0], [c, u1, v1], [d, u0, v1]]) {
      this.pos.push(p[0] - this.origin[0], p[1] - this.origin[1], p[2] - this.origin[2]);
      this.nor.push(x, y, z, 0);
      this.col.push(r, g, bl, kind);
      this.uv.push(u, v);
      this.slide?.push(slide);
    }
    this.at.push(this.n, this.n + 1, this.n + 2, this.n, this.n + 2, this.n + 3);
    this.n += 4;
  }

  // the same, given clockwise
  back(a, b, c, d, colour, kind, u0, v0, u1, v1, slide = 0) { this.face(b, a, d, c, colour, kind, u1, v0, u0, v1, slide); }

  // a member between two places along the track. `skip` names sides not drawn:
  // b(ottom) t(op) l(eft) r(ight) s(tart) e(nd). y1 and Y1 are its height at the far end
  bar(s0, s1, o0, o1, y0, y1, colour, kind = PAINT, skip = '', { Y0 = y0, Y1 = y1, O0 = o0, O1 = o1, slide = 0 } = {}) {
    const w = this.where, long = Math.abs(s1 - s0);
    const a = w(s0, o0, y0), b = w(s0, o1, y0), c = w(s0, o1, y1), d = w(s0, o0, y1);
    const A = w(s1, O0, Y0), B = w(s1, O1, Y0), C = w(s1, O1, Y1), D = w(s1, O0, Y1);
    const has = (k) => !skip.includes(k);
    if (has('l')) this.back(a, A, D, d, colour, kind, s0, 0, s0 + long, y1 - y0, slide);
    if (has('r')) this.back(B, b, c, C, colour, kind, s0 + long, 0, s0, y1 - y0, slide);
    if (has('t')) this.back(d, D, C, c, colour, kind === PLATE ? PAINT : kind, s0, o0, s0 + long, o1, slide);
    if (has('b')) this.back(b, B, A, a, colour, kind === PLATE ? PAINT : kind, s0, o1, s0 + long, o0, slide);
    if (has('s')) this.back(b, a, d, c, colour, kind, o1, 0, o0, y1 - y0, slide);
    if (has('e')) this.back(A, B, C, D, colour, kind, o0, 0, o1, y1 - y0, slide);
  }

  // a thin round rod between two places
  rod(from, to, r, colour, kind = PAINT, sides = 5) {
    const a = this.where(...from), b = this.where(...to);
    const w = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...w) || 1;
    w[0] /= l; w[1] /= l; w[2] /= l;
    const up = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = [up[1] * w[2] - up[2] * w[1], up[2] * w[0] - up[0] * w[2], up[0] * w[1] - up[1] * w[0]];
    const m = Math.hypot(...u); u = u.map((k) => k / m);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const ring = (p, i) => { const t = i / sides * 6.28319, c = Math.cos(t) * r, s = Math.sin(t) * r; return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]; };
    for (let i = 0; i < sides; i++) this.face(ring(a, i), ring(a, i + 1), ring(b, i + 1), ring(b, i), colour, kind, i * 0.1, 0, i * 0.1 + 0.1, l);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.nor), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    if (this.slide) g.setAttribute('slide', new THREE.BufferAttribute(new Int8Array(this.slide), 1));
    g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(this.at) : new Uint16Array(this.at), 1));
    return g;
  }
}

// ---- the material -----------------------------------------------------------

const LOOK = `
float px = length(fwidth(vMet)), code = floor(vColor.a * 255.0 + 0.5), lit = step(31.5, code), kind = code - 32.0 * lit;
vec3 c = vColor.rgb, glow = vec3(0.0);
float rough = 0.7, metal = 0.0, near = 1.0 - smoothstep(0.03, 0.12, px);
vec2 seed = vMet + floor(vColor.rg * 37.0);
if (kind < 1.5) {
  // paint over rust: it lets go along the edges and runs down
  float wear = shNoise(seed * vec2(0.55, 0.4)) * 0.6 + shNoise(seed * vec2(5.0, 0.9)) * 0.28 + shNoise(seed * 14.0) * 0.12 * near;
  float bare = smoothstep(0.6, 0.86, wear + (kind > 0.5 ? 0.1 * (1.0 - smoothstep(0.0, 0.16, vMet.y)) : 0.0)) * RUST;
  c *= 0.78 + 0.4 * shNoise(seed * vec2(0.7, 0.2));
  c = mix(c, vec3(0.125, 0.052, 0.026) * (0.6 + 0.8 * shNoise(seed * 9.0)), bare * 0.82);
  rough = mix(0.52, 0.92, bare);
  if (kind > 0.5) {
    // two rows of rivets top and bottom, and one up each stiffener
    vec2 q = vec2(fract(vMet.x / 0.17) - 0.5, 0.0) * 0.17, up = vec2(fract(vMet.y / 0.17) - 0.5, 0.0) * 0.17;
    float d = min(length(vec2(q.x, vMet.y - 0.09)), length(vec2(q.x, vMet.y - ${(DEEP - 0.09).toFixed(2)})));
    d = min(d, length(vec2(up.x, (fract(vMet.x / 1.5) - 0.06) * 1.5)));
    float head = 1.0 - smoothstep(0.019, 0.024 + px, d);
    c *= 1.0 + near * (head * 0.35 - (1.0 - smoothstep(0.024, 0.04 + px, d)) * (1.0 - head) * 0.4);
  }
} else if (kind < 2.5) {
  c *= 0.6 + 0.75 * shNoise(vec2(seed.x * 1.2, seed.y * 21.0)) * near + 0.3 * (1.0 - near);
  rough = 0.95;
} else if (kind < 3.5) {
  c *= 0.8 + 0.4 * shNoise(seed * vec2(1.5, 30.0));
  rough = 0.32; metal = 0.75;
} else if (kind < 4.5) {
  c *= 0.74 + 0.3 * shNoise(seed * 0.7) + 0.14 * shNoise(seed * 6.0) + 0.08 * shNoise(seed * 40.0) * near;
  float gum = smoothstep(0.87, 0.9, shNoise(seed * 17.0));
  c *= 1.0 - gum * 0.4 * near;
  rough = 0.88;
} else if (kind < 5.5) {
  vec2 b = fract(vMet / 0.06) - 0.5;
  c *= (0.72 + 0.4 * shNoise(seed * 3.0)) * (1.0 + near * 0.6 * (0.45 - smoothstep(0.18, 0.34, length(b))));
} else if (kind < 6.5) {
  // wired glass gone cloudy
  c *= 0.8 + 0.3 * shNoise(seed * vec2(3.0, 0.7));
  vec2 w = abs(fract(vMet / 0.09) - 0.5);
  c *= 1.0 - 0.25 * near * step(0.46, max(w.x, w.y));
  rough = 0.16;
} else if (kind < 7.5) {
  glow = c * (0.5 + 3.2 * night);
} else if (kind < 9.5) {
  if (kind < 8.5) {
    // a card: a headline, a line or two under it, something round to sell
    vec2 q = vMet / vec2(0.6, 0.25);
    float which = fract(dot(vColor.rgb, vec3(17.3, 31.7, 11.9))), flip = step(0.5, which);
    q.x = mix(q.x, 1.0 - q.x, flip);
    float head = step(0.08, q.x) * step(q.x, 0.42 + 0.2 * which) * step(0.56, q.y) * step(q.y, 0.8);
    head *= 1.0 - near * 0.8 * step(0.7, fract(q.x * 14.0));
    float small = step(0.08, q.x) * step(q.x, 0.5) * step(0.2, q.y) * step(q.y, 0.42) * step(0.45, fract(q.y * 9.0)) * 0.7;
    float disc = 1.0 - smoothstep(0.3, 0.33, length((q - vec2(0.8, 0.5)) * vec2(2.4, 1.0)));
    float pale = step(0.45, dot(c, vec3(0.3, 0.5, 0.2)));
    c = mix(c, mix(vec3(0.92), vec3(0.06), pale), max(head, small));
    c = mix(c, c.brg * 0.8 + 0.12, disc);
  }
  c *= 0.9 + 0.12 * shNoise(seed * 3.0);
  glow = c * vec3(1.0, 0.97, 0.88) * mix(0.36, 0.5, night);
  rough = 0.5;
} else if (kind < 10.5) {
  float rib = fract(vMet.y / 0.075);
  c *= 1.0 - near * 0.35 * smoothstep(0.3, 0.0, abs(rib - 0.5)) + 0.06 * (shNoise(seed * vec2(0.8, 14.0)) - 0.5);
  c *= 1.0 - 0.35 * smoothstep(0.35, 0.0, vMet.y) * shNoise(seed * vec2(1.2, 2.0));
  rough = 0.36; metal = 0.85;
} else if (kind < 11.5) {
  rough = 0.08;
} else if (kind < 12.5) {
  glow = vec3(1.0, 0.93, 0.78) * 6.0 * step(0.5, vEnds);
  c *= 0.6;
} else if (kind < 13.5) {
  glow = vec3(1.0, 0.03, 0.015) * 3.2 * step(vEnds, -0.5);
  c *= 0.4;
} else if (kind < 14.5) {
  // a train too far off to be more than its windows
  float bay = abs(fract((vMet.x + 1.4) / 2.8) - 0.5) * 2.0, open = step(bay, 0.62) * step(1.25, vMet.y) * step(vMet.y, 2.2);
  c = mix(c, vec3(0.03, 0.035, 0.04), open);
  glow = open * vec3(0.95, 0.9, 0.74) * mix(0.2, 0.75, night);
  rough = 0.36; metal = 0.75 * (1.0 - open);
} else {
  // a steel tread, chequered, its edge worn bright
  vec2 k = vMet / 0.05; k = vec2(k.x + k.y, k.x - k.y);
  c *= 0.8 + 0.3 * shNoise(seed * 4.0) + near * 0.35 * step(0.36, abs(fract(k.x) - 0.5)) * step(0.2, abs(fract(k.y) - 0.5));
  rough = 0.55; metal = 0.3;
}
// lamps hang every six metres over whatever is marked as under them
if (lit > 0.5) {
  float off = (fract(vMet.x / 6.0) - 0.5) * 6.0;
  glow += c * vec3(1.0, 0.86, 0.62) * night * (0.1 + 0.42 * exp(-off * off * 0.24));
}
diffuseColor = vec4(c, 1.0);`;

// `train` ones have doors that slide and lamps that know which end leads
export function steelMaterial(train = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: train ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.night = NIGHT;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vMet;\nvarying float vEnds;${train ? '\nattribute vec4 state;\nattribute float slide;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vMet = uv;
vEnds = ${train ? 'position.x > 0.0 ? state.z : state.w' : '0.0'};
${train ? `transformed.x += slide * ${(CAR.door * 0.94).toFixed(3)} * (position.z > 0.0 ? state.x : state.y);` : ''}`)
      .replace('#include <uv_vertex>', '');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float night;\nvarying vec2 vMet;\nvarying float vEnds;\n${NOISE_GLSL.replaceAll('shHash', 'elHash').replaceAll('shNoise', 'elNoise')}`)
      .replace('#include <color_fragment>', LOOK.replaceAll('shNoise', 'elNoise').replace('RUST', train ? '0.0' : '1.0'))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <emissivemap_fragment>', `// in a car the light comes down from the strips: seats and floor catch it, the ceiling less
if (kind > 7.5 && kind < 9.5) glow *= 0.72 + 0.5 * dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
totalEmissiveRadiance += glow;`);
  };
  m.customProgramCacheKey = () => `steel${train ? ' train' : ''}`;
  return m;
}

// ---- the viaduct ------------------------------------------------------------

const TIE = 0.6;

// one column: a boxed web between two flanged channels, laced on the open sides
function column(m, s, o, foot, top, paint) {
  const w = 0.24, d = 0.21;
  m.bar(s - d, s + d, o - w, o - w + 0.03, foot, top, paint, PAINT, 'tb');
  m.bar(s - d, s + d, o + w - 0.03, o + w, foot, top, paint, PAINT, 'tb');
  m.bar(s - 0.02, s + 0.02, o - w, o + w, foot, top, paint, PAINT, 'tblr');
  for (let y = foot + 0.9, k = 0; y < top - 0.7; y += 0.62, k++) {
    const e = k % 2 ? w - 0.03 : -w + 0.03;
    for (const side of [-1, 1]) m.bar(s + side * d - 0.012, s + side * d + 0.012, o - e - 0.035, o - e + 0.035, y, y + 0.62, paint, PAINT, 'tb', { O0: o - e - 0.035, O1: o - e + 0.035 });
  }
  // its shoe, on a stone kept clear of the wheels
  m.bar(s - 0.42, s + 0.42, o - 0.42, o + 0.42, foot - 0.6, foot + 0.34, '#8b867b', CONCRETE, 'b');
  m.bar(s - 0.3, s + 0.3, o - 0.32, o + 0.32, foot + 0.34, foot + 0.5, paint, PAINT, 'b');
}

// A length of viaduct from point i0 to i1 of its line, drawn close to. A
// generator, so it can be spread over frames.
export function* viaduct(line, i0, i1, m, footing) {
  const { step, paint } = line, a = i0 * step, b = i1 * step;
  const low = DECK - DEEP;
  let n = 0;
  for (let i = i0; i < i1; i++) {
    const s = i * step, e = s + step;
    // long girders, the outside pair with their stiffeners
    for (const o of [-LEGS, -2.2, 2.2, LEGS]) {
      m.bar(s, e, o - 0.02, o + 0.02, low, DECK, paint, PLATE, 'tbse');
      m.bar(s, e, o - 0.17, o + 0.17, DECK - 0.04, DECK, paint, PAINT, 'se');
      m.bar(s, e, o - 0.17, o + 0.17, low, low + 0.04, paint, PAINT, 'se');
      if (Math.abs(o) === LEGS) for (let k = 0; k < step / 1.5; k++) {
        const at = s + k * 1.5 + 0.09, out = Math.sign(o);
        m.bar(at - 0.015, at + 0.015, Math.min(o, o + out * 0.13), Math.max(o, o + out * 0.13), low + 0.04, DECK - 0.04, paint, PAINT, 'tb');
      }
    }
    // braces laid flat between them
    m.rod([s, -LEGS + 0.2, low + 0.25], [e, -2.4, low + 0.25], 0.045, paint, PAINT, 4);
    m.rod([s, LEGS - 0.2, low + 0.25], [e, 2.4, low + 0.25], 0.045, paint, PAINT, 4);
    // rails, and the live one under its board
    for (const t of TRACKS) {
      for (const r of [-0.72, 0.72]) {
        m.bar(s, e, t + r - 0.036, t + r + 0.036, -0.05, 0, '#a7a49d', RAIL, 'bse');
        m.bar(s, e, t + r - 0.07, t + r + 0.07, -0.16, -0.05, '#4a3328', PAINT, 'bse');
      }
      const third = t + (t > 0 ? -1.32 : 1.32);
      m.bar(s, e, third - 0.05, third + 0.05, -0.08, 0.06, '#5b5148', RAIL, 'bse');
      m.bar(s, e, third - 0.14, third + 0.14, 0.14, 0.18, '#7a705c', TIMBER, 'se');
    }
    // over the points past the last platform, from one track to the other
    for (const [stop, way] of [[line.stops[0], 1], [line.stops[line.stops.length - 1], -1]]) {
      const across = (at) => { const k = Math.max(0, Math.min(1, ((at - stop.s) * way - HALF - 6) / 74)); return way * 4.4 * (k * k * (3 - 2 * k) * 2 - 1); };
      const from = (s - stop.s) * way, to = (e - stop.s) * way;
      if (Math.max(from, to) < HALF + 6 || Math.min(from, to) > HALF + 80) continue;
      for (const r of [-0.72, 0.72]) m.bar(s, e, across(s) + r - 0.036, across(s) + r + 0.036, -0.05, 0.004, '#a7a49d', RAIL, 'bse', { O0: across(e) + r - 0.036, O1: across(e) + r + 0.036 });
    }
    // a plank walk down each side, with a pipe rail
    for (const side of [-1, 1]) {
      const o = side * 7.05;
      for (let k = 0; k < 3; k++) m.bar(s, e, o + (k - 1) * 0.26 - 0.11, o + (k - 1) * 0.26 + 0.11, -0.12, -0.06, '#57483a', TIMBER, 'se');
      if (!line.stationAt(s + step / 2, HALF)) {
        const rail = side * 7.62;
        for (const y of [0.45, 0.98]) m.rod([s, rail, y], [e, rail, y], 0.026, paint, PAINT, 4);
        for (const p of [0, step / 2]) m.bar(s + p - 0.03, s + p + 0.03, rail - 0.03, rail + 0.03, DECK, 1, paint, PAINT, 'b');
      }
    }
    if (++n % 3 === 0) yield;
  }
  // sleepers, no two sawn quite alike, with the sky between them
  for (let s = Math.ceil(a / TIE) * TIE; s < b; s += TIE) {
    const k = Math.round(s / TIE);
    for (const t of TRACKS) {
      const h = Math.abs(Math.sin(k * 12.99 + t * 78.2) * 43758.5) % 1, shade = 0.75 + h * 0.5;
      const tint = [Math.round(27 * shade), Math.round(21 * shade), Math.round(16 * shade)];
      m.bar(s - 0.12, s + 0.12, t - 1.36 - h * 0.12, t + 1.36 + h * 0.1, DECK, -0.15, tint, TIMBER, '');
    }
    if (k % 40 === 0) yield;
  }
  // what holds it up
  for (const i of line.bents) {
    if (i < i0 || i >= i1) continue;
    const s = i * step, wide = line.stationAt(s, HALF) ? BACK : LEGS + 0.45;
    m.bar(s - 0.02, s + 0.02, -wide, wide, low + 0.02, DECK - 0.05, paint, PLATE, 'tblr');
    for (const y of [low, DECK - 0.09]) m.bar(s - 0.2, s + 0.2, -wide, wide, y, y + 0.05, paint, PAINT, '');
    for (const side of [-1, 1]) {
      const o = side * LEGS, foot = footing(s, o) - line.height(s);
      column(m, s, o, foot, low, paint);
      // a knee either way, cut to a curve
      for (const way of [-1, 1]) m.bar(s - 0.015, s + 0.015, Math.min(o + way * 0.24, o + way * 1.3), Math.max(o + way * 0.24, o + way * 1.3), low - 0.02, low, paint, PAINT, 'tb');
      for (let k = 0; k < 4; k++) {
        const u0 = 0.24 + k * 0.27, u1 = u0 + 0.27, drop = (u) => 1.15 * ((1.32 - u) / 1.08) ** 2;
        for (const way of [-1, 1]) {
          const p = (u, y) => m.where(s, o + way * u, y);
          m.face(p(u0, low - drop(u0)), p(u1, low - drop(u1)), p(u1, low), p(u0, low), paint, PAINT, u0, 0, u1, 0.5);
          m.face(p(u1, low - drop(u1)), p(u0, low - drop(u0)), p(u0, low), p(u1, low), paint, PAINT, u1, 0, u0, 0.5);
        }
      }
    }
    yield;
  }
}

// the same length from far away: its outline and its legs
export function outline(line, i0, i1, m, footing) {
  const { step, paint } = line, low = DECK - DEEP;
  const deck = [22, 19, 17];
  for (let i = i0; i < i1; i += 2) {
    const s = i * step, e = Math.min(i1, i + 2) * step;
    m.bar(s, e, -LEGS, LEGS, low, DECK, paint, PLATE, 'tbse');
    m.bar(s, e, -LEGS, LEGS, low, -0.1, deck, TIMBER, 'lrse');
  }
  for (const i of line.bents) {
    if (i < i0 || i >= i1) continue;
    for (const o of [-LEGS, LEGS]) m.bar(i * step - 0.24, i * step + 0.24, o - 0.24, o + 0.24, footing(i * step, o) - line.height(i * step) - 0.5, low, paint, PAINT, 'tb');
  }
  for (const stop of line.stops) {
    const a = Math.max(i0 * step, stop.s - HALF), b = Math.min(i1 * step, stop.s + HALF);
    if (b - a < 1) continue;
    for (const side of [-1, 1]) {
      const [o0, o1] = side > 0 ? [EDGE, BACK] : [-BACK, -EDGE];
      m.bar(a, b, o0, o1, FLOOR - 0.35, FLOOR, '#8a857a', CONCRETE, 'se');
      const back = side * (BACK - 0.05);
      m.bar(a, b, back - 0.04, back + 0.04, FLOOR, FLOOR + 2.3, paint, PAINT, 'tbse');
      const ra = Math.max(a, stop.s - 33), rb = Math.min(b, stop.s + 33);
      if (rb > ra) m.bar(ra, rb, o0 - 0.3, o1 + 0.3, FLOOR + 3.2, FLOOR + 3.4, '#4e4a45', PAINT, 'se');
    }
  }
}

// ---- a station --------------------------------------------------------------

// both platforms of a stop. `gaps` are where a bridge leaves: { side, s }
export function* platforms(line, stop, m) {
  const { paint } = line, y = FLOOR;
  const cream = '#c9c2ab';
  for (const side of [-1, 1]) {
    const out = (o0, o1) => (side > 0 ? [o0, o1] : [-o1, -o0]);
    const gaps = stop.ways.filter((w) => w.side === side).map((w) => w.s);
    for (let s = stop.s - HALF; s < stop.s + HALF - 0.1; s += 3) {
      const e = s + 3, mid = s + 1.5, roofed = Math.abs(mid - stop.s) < 33;
      const lit = LIT;
      const [a, b] = out(EDGE + 0.62, BACK), [c, d] = out(EDGE, EDGE + 0.62);
      m.bar(s, e, a, b, y - 0.22, y, '#8f8a7f', CONCRETE + lit, 'se');
      m.bar(s, e, c, d, y - 0.22, y, '#c79a12', TACTILE + lit, 'se');
      const [g, h] = out(EDGE + 0.4, EDGE + 0.62);
      m.bar(s, e, g, h, DECK, y - 0.22, paint, PAINT, 'tbse');
      if (Math.abs(((s - stop.s + HALF) / 6) % 1) < 0.01) {
        const [p, q] = out(EDGE + 0.5, BACK);
        m.bar(s - 0.06, s + 0.06, p, q, y - 0.55, y - 0.22, paint, PAINT, 't');
      }
      // the screen along the back, left open where a bridge goes off
      const open = gaps.some((k) => Math.abs(k - mid) < 1.6);
      const back = side * (BACK - 0.06);
      if (!open) {
        m.bar(s, e, back - 0.03, back + 0.03, y, y + 1.05, cream, PAINT + lit, 'bse');
        if (roofed) m.bar(s + 0.08, e - 0.08, back - 0.015, back + 0.015, y + 1.12, y + 2.2, '#6f8a88', PANE + lit, 'tbse');
        else m.rod([s, back, y + 1.35], [e, back, y + 1.35], 0.03, paint, PAINT, 4);
        for (const k of [0, 1.5]) m.bar(s + k - 0.04, s + k + 0.04, back - 0.05, back + 0.05, y, y + (roofed ? 2.3 : 1.4), paint, PAINT + lit, 'b');
        if (roofed) m.bar(s, e, back - 0.05, back + 0.05, y + 2.2, y + 2.3, paint, PAINT + lit, 'se');
      } else for (const k of [0, 3]) m.bar(s + k - 0.05, s + k + 0.05, back - 0.05, back + 0.05, y, y + (roofed ? 3.1 : 1.6), paint, PAINT + lit, 'b');
      if (roofed) {
        // a roof falling to the back, scalloped along its front edge
        const [f, k] = side > 0 ? [EDGE - 0.35, BACK + 0.35] : [-BACK - 0.35, -EDGE + 0.35];
        const high = y + 3.5, low = y + 3.05, fl = side > 0 ? high : low, fr = side > 0 ? low : high;
        const p = (at, o, up) => m.where(at, o, up);
        m.back(p(s, f, fl + 0.09), p(e, f, fl + 0.09), p(e, k, fr + 0.09), p(s, k, fr + 0.09), '#4c4843', PAINT, s, 0, e, 4.8);
        m.back(p(s, k, fr), p(e, k, fr), p(e, f, fl), p(s, f, fl), cream, PAINT + lit, s, 0, e, 4.8);
        const front = side * (EDGE - 0.35);
        for (let t = 0; t < 10; t++) m.bar(s + t * 0.3 + 0.01, s + t * 0.3 + 0.29, front - 0.012, front + 0.012, high - 0.2 - (t % 2) * 0.05, high + 0.11, paint, PAINT, 'tb');
        if (Math.abs(((s - stop.s + 33) / 6) % 1) < 0.01) {
          // a post, and the arm it holds the roof with
          const post = side * (EDGE + 2.55);
          m.bar(s - 0.07, s + 0.07, post - 0.07, post + 0.07, y, y + 3.3, paint, PAINT + lit, 'tb');
          m.bar(s - 0.05, s + 0.05, ...out(EDGE - 0.2, BACK + 0.2), y + 3.02, y + 3.12, paint, PAINT + lit, '');
          m.rod([s, post, y + 2.3], [s, post - side * 0.95, y + 3.05], 0.035, paint, PAINT + lit, 4);
          m.rod([s, post, y + 2.3], [s, post + side * 0.95, y + 3.05], 0.035, paint, PAINT + lit, 4);
        }
        if (Math.abs(((s - stop.s + 33) / 6) % 1 - 0.5) < 0.01) {
          const o = side * (EDGE + 1.7);
          m.bar(s - 0.62, s + 0.62, o - 0.07, o + 0.07, y + 2.86, y + 2.94, '#fff1d6', LAMP, 't');
          m.bar(s - 0.66, s + 0.66, o - 0.1, o + 0.1, y + 2.94, y + 3.02, '#3a3835', PAINT, 'b');
        }
      } else if (Math.abs(((s - stop.s + HALF) / 6) % 1) < 0.01) {
        const o = side * (BACK - 0.25);
        m.rod([s + 3, o, y], [s + 3, o, y + 3.6], 0.045, paint, PAINT, 6);
        m.rod([s + 3, o, y + 3.6], [s + 3, o - side * 1.1, y + 3.75], 0.035, paint, PAINT, 5);
        m.bar(s + 2.8, s + 3.2, o - side * 1.1 - 0.12, o - side * 1.1 + 0.12, y + 3.62, y + 3.7, '#fff1d6', LAMP, 't');
      }
      yield;
    }
    // slatted benches and bins
    for (const k of [-24, -12, 9, 21]) {
      const s = stop.s + k, o = side * (BACK - 0.55);
      if (gaps.some((g) => Math.abs(g - s) < 3)) continue;
      for (let t = 0; t < 4; t++) m.bar(s - 0.9, s + 0.9, o - 0.21 + t * 0.11, o - 0.12 + t * 0.11, y + 0.42, y + 0.46, '#6e4a2c', TIMBER + LIT, '');
      const rest = side * (BACK - 0.3);
      for (let t = 0; t < 3; t++) m.bar(s - 0.9, s + 0.9, rest - 0.02, rest + 0.02, y + 0.56 + t * 0.12, y + 0.65 + t * 0.12, '#6e4a2c', TIMBER + LIT, '');
      for (const l of [-0.8, 0, 0.8]) m.bar(s + l - 0.03, s + l + 0.03, Math.min(o - side * 0.18, rest), Math.max(o - side * 0.18, rest), y, y + 0.42, '#2d2b29', PAINT + LIT, 'b');
      m.rod([s + 1.6, o, y], [s + 1.6, o, y + 0.8], 0.25, '#3b4038', PAINT + LIT, 9);
    }
    yield;
  }
}

// the way down from a platform to the pavement: a bridge over the kerb side, then
// a covered stair along the front of the shops
export function way(line, stop, w, m) {
  const { paint } = line, y = FLOOR, { side, s, out, dir, run, drop } = w;
  const cream = '#c9c2ab', half = 1.5;
  const [o0, o1] = side > 0 ? [BACK, out + 1.1] : [-out - 1.1, -BACK];
  // the bridge
  m.bar(s - half, s + half, o0, o1, y - 0.2, y, '#8f8a7f', CONCRETE + LIT, '');
  for (const k of [-1, 1]) m.bar(s + k * half - 0.09, s + k * half + 0.09, o0, o1, y - 0.75, y - 0.12, paint, PLATE, '');
  const stairSide = dir, wall = (at, a, b) => {
    m.bar(at - 0.03, at + 0.03, a, b, y, y + 1.1, cream, PAINT + LIT, 'b');
    m.bar(at - 0.015, at + 0.015, a, b, y + 1.15, y + 2.25, '#6f8a88', PANE + LIT, 'tb');
    for (let o = a; o <= b + 0.01; o += (b - a) / Math.max(1, Math.round((b - a) / 1.5))) m.bar(at - 0.05, at + 0.05, o - 0.045, o + 0.045, y, y + 2.75, paint, PAINT + LIT, 'tb');
    m.bar(at - 0.05, at + 0.05, a, b, y + 2.25, y + 2.33, paint, PAINT + LIT, '');
  };
  const inner = side > 0 ? [o0, out - 1.1] : [-out + 1.1, o1];
  wall(s - stairSide * half, o0, o1);
  wall(s + stairSide * half, ...inner);
  // its outer end
  const end = side * (out + 1.1);
  m.bar(s - half, s + half, end - 0.03, end + 0.03, y, y + 1.1, cream, PAINT + LIT, 'b');
  m.bar(s - half, s + half, end - 0.015, end + 0.015, y + 1.15, y + 2.25, '#6f8a88', PANE + LIT, 'tb');
  m.bar(s - half - 0.3, s + half + 0.3, o0 - 0.1, o1 + 0.25, y + 2.75, y + 2.87, '#4c4843', PAINT, '');
  m.bar(s - half, s + half, o0, o1, y + 2.72, y + 2.75, cream, PAINT + LIT, 'tlrse');
  m.bar(s - 0.6, s + 0.6, (o0 + o1) / 2 - 0.07, (o0 + o1) / 2 + 0.07, y + 2.6, y + 2.68, '#fff1d6', LAMP, 't');
  // fare gates
  const gate = side * (BACK + 1.3);
  for (const k of [-1.05, -0.35, 0.35, 1.05]) m.bar(s + k - 0.1, s + k + 0.1, gate - 0.5, gate + 0.5, y, y + 1, '#8d9196', FLUTED, 'b');
  for (const k of [-0.7, 0, 0.7]) m.rod([s + k - 0.26, gate, y + 0.82], [s + k + 0.02, gate, y + 0.8], 0.02, '#b8bbbf', RAIL, 5);
  // the two legs at the kerb
  for (const k of [-1, 1]) m.bar(s + k * (half - 0.15) - 0.12, s + k * (half - 0.15) + 0.12, side * (out - 1.35) - 0.12, side * (out - 1.35) + 0.12, -drop + y - 0.4, y - 0.7, paint, PAINT, 'tb');
  // the stair
  const top = s + dir * half, steps = Math.round(drop / 0.178), rise = drop / steps, go = run / steps;
  const [a, b] = side > 0 ? [out - 1.05, out + 1.05] : [-out - 1.05, -out + 1.05];
  const span = (from, to) => (dir > 0 ? [top + from, top + to] : [top - to, top - from]);
  for (let i = 0; i < steps; i++) {
    const [s0, s1] = span(i * go, (i + 1) * go + 0.03), h = y - (i + 1) * rise;
    m.bar(s0, s1, a, b, h - 0.05, h, '#77736b', TREAD, 'lr');
    m.bar(...span(i * go - 0.02, i * go), a, b, h, h + rise - 0.05, '#4b4742', PAINT, 'tblr');
  }
  for (const o of [a - 0.05, b + 0.05]) {
    const s0 = top, s1 = top + dir * run;
    const slab = (y0, y1, wide, colour, kind) => {
      const p = [s0, o - wide, o + wide];
      if (dir > 0) m.bar(s0, s1, p[1], p[2], y + y0, y + y1, colour, kind, '', { Y0: y - drop + y0, Y1: y - drop + y1 });
      else m.bar(s1, s0, p[1], p[2], y - drop + y0, y - drop + y1, colour, kind, '', { Y0: y + y0, Y1: y + y1 });
    };
    slab(-0.42, 0.04, 0.03, paint, PLATE);
    slab(0.1, 1.0, 0.012, cream, PAINT);
    slab(1.04, 1.1, 0.035, paint, PAINT);
    slab(1.16, 2.1, 0.008, '#6f8a88', PANE);
    slab(2.62, 2.7, 0.045, paint, PAINT);
    for (let k = 0; k <= 5; k++) {
      const at = s0 + dir * run * k / 5, h = y - drop * k / 5;
      m.bar(at - 0.05, at + 0.05, o - 0.05, o + 0.05, h - 0.3, h + 2.65, paint, PAINT, 'tb');
    }
  }
  const lid = (y0, y1, wide, colour, kind) => {
    const mid = (a + b) / 2, s1 = top + dir * (run + 0.7), fall = drop * (run + 0.7) / run;
    if (dir > 0) m.bar(top, s1, mid - wide, mid + wide, y + y0, y + y1, colour, kind, '', { Y0: y - fall + y0, Y1: y - fall + y1 });
    else m.bar(s1, top, mid - wide, mid + wide, y - fall + y0, y - fall + y1, colour, kind, '', { Y0: y + y0, Y1: y + y1 });
  };
  lid(2.7, 2.78, 1.35, '#4c4843', PAINT);
  // two lit globes at the foot
  const foot = top + dir * (run + 0.25), ground = y - drop;
  for (const o of [a - 0.15, b + 0.15]) {
    m.rod([foot, o, ground - 0.2], [foot, o, ground + 2.5], 0.05, paint, PAINT, 7);
    for (let k = 0; k < 3; k++) {
      const r = [0.1, 0.17, 0.1][k], h = ground + 2.5 + k * 0.11;
      m.bar(foot - r, foot + r, o - r, o + r, h, h + 0.11, line.colour, LAMP, '');
    }
  }
}

// ---- a train ----------------------------------------------------------------

// One car about its own middle: x along, y up from its floor, z across.
export function car(line = '#8a8f96') {
  const m = new Mesh3((s, o, y) => [s, y, o]), glass = new Mesh3((s, o, y) => [s, y, o]);
  m.slide = [];
  const steel = '#b9bdc2', L = CAR.half, W = CAR.wide, IN = W - 0.11;
  const wall = '#d9d4c6', floor = '#4b4a4c', dark = '#23262b';
  // what each stretch of the side is: door, window or plain
  const spans = [];
  let at = -L;
  const windows = [[-7.9, -6.85], [-4.55, -3.05], [-2.55, -1.05], [1.05, 2.55], [3.05, 4.55], [6.85, 7.9]];
  const cuts = [...windows.map((w) => [...w, 'window']), ...CAR.doors.map((d) => [d - CAR.door, d + CAR.door, 'door'])].sort((a, b) => a[0] - b[0]);
  for (const [a, b, what] of cuts) { spans.push([at, a, 'wall'], [a, b, what]); at = b; }
  spans.push([at, L, 'wall']);
  for (const side of [-1, 1]) {
    // a panel of the side, seen from without and within
    const panel = (a, b, y0, y1, out, inn, kindOut = FLUTED) => {
      if (out) m.bar(a, b, side * W - 0.004, side * W + 0.004, y0, y1, out, kindOut, side > 0 ? 'ltbse' : 'rtbse');
      if (inn) m.bar(a, b, side * IN - 0.004, side * IN + 0.004, y0, y1, inn, INSIDE, side > 0 ? 'rtbse' : 'ltbse');
    };
    for (const [a, b, what] of spans) {
      if (what === 'wall') {
        panel(a, b, 0, 2.2, steel, wall);
        panel(a, b, 0.02, 0.4, null, dark);
      } else if (what === 'window') {
        panel(a, b, 0, 0.95, steel, wall);
        panel(a, b, 1.86, 2.2, steel, wall);
        glass.bar(a, b, side * (W - 0.03) - 0.003, side * (W - 0.03) + 0.003, 0.95, 1.86, '#0e1416', DARK, side > 0 ? 'ltbse' : 'rtbse');
        const sill = side > 0 ? [IN, W] : [-W, -IN];
        m.bar(a, b, ...sill, 0.93, 0.95, dark, INSIDE, 'blr'); m.bar(a, b, ...sill, 1.86, 1.88, dark, INSIDE, 'tlr');
        m.bar(a - 0.03, a, ...sill, 0.93, 1.88, dark, PAINT, 'tb'); m.bar(b, b + 0.03, ...sill, 0.93, 1.88, dark, PAINT, 'tb');
      } else {
        panel(a, b, 2.0, 2.2, steel, wall);
        const jamb = side > 0 ? [IN, W] : [-W, -IN];
        m.bar(a, a + 0.015, ...jamb, 0, 2, dark, PAINT, 'tb'); m.bar(b - 0.015, b, ...jamb, 0, 2, dark, PAINT, 'tb');
        m.bar(a, b, side > 0 ? IN : -W - 0.1, side > 0 ? W + 0.1 : -IN, -0.05, 0.004, '#8b7a2a', TREAD, 'se');
        // two leaves, which part by the shader's hand
        const mid = (a + b) / 2, o = side * (W - 0.055);
        for (const way of [-1, 1]) {
          const [p, q] = way < 0 ? [a, mid - 0.006] : [mid + 0.006, b], c = (p + q) / 2, k = { slide: way };
          m.bar(p, q, o - 0.02, o + 0.02, 0.01, 0.98, steel, PAINT + 0, 'tb', k);
          m.bar(p, q, o - 0.02, o + 0.02, 1.8, 2.0, steel, PAINT, 'tb', k);
          m.bar(p, c - 0.19, o - 0.02, o + 0.02, 0.98, 1.8, steel, PAINT, 'tb', k);
          m.bar(c + 0.19, q, o - 0.02, o + 0.02, 0.98, 1.8, steel, PAINT, 'tb', k);
          m.bar(c - 0.19, c + 0.19, o - 0.006, o + 0.006, 0.98, 1.8, '#10171a', DARK, 'tbse', k);
        }
      }
    }
    // the line's colour under the windows
    for (const [a, b] of [[-L, -6.26], [-4.94, -0.66], [0.66, 4.94], [6.26, L]]) m.bar(a, b, side * (W + 0.006) - 0.003, side * (W + 0.006) + 0.003, 0.7, 0.86, line, PAINT, side > 0 ? 'ltbse' : 'rtbse');
    // the sill beam, and the side's top turning into the roof
    m.bar(-L, L, side * (W - 0.05) - 0.06, side * (W - 0.05) + 0.06, -0.3, 0, '#6d7074', FLUTED, 't');
    const arc = [[W, 2.2], [W - 0.08, 2.42], [W - 0.32, 2.6], [W - 0.75, 2.71], [0, 2.77]];
    for (let i = 1; i < arc.length; i++) {
      const [z0, y0] = arc[i - 1], [z1, y1] = arc[i];
      const p = [[-L, y0, side * z0], [L, y0, side * z0], [L, y1, side * z1], [-L, y1, side * z1]];
      if (side > 0) m.face(p[0], p[1], p[2], p[3], '#a3a6aa', FLUTED, -L, i * 0.3, L, i * 0.3 + 0.3);
      else m.face(p[1], p[0], p[3], p[2], '#a3a6aa', FLUTED, L, i * 0.3, -L, i * 0.3 + 0.3);
    }
    // seats, back to the wall, between the doors
    for (const [a, b] of [[-4.75, -0.9], [0.9, 4.75], [6.5, 8.2], [-8.2, -6.5]]) {
      const n = Math.round((b - a) / 0.48);
      for (let i = 0; i < n; i++) {
        const u = a + (b - a) * i / n, e = u + (b - a) / n - 0.025, colour = i % 3 ? '#c2622a' : '#c99a35';
        const back = side * IN, front = side * (IN - 0.46);
        m.bar(u, e, Math.min(back, front), Math.max(back, front), 0.4, 0.46, colour, INSIDE, '');
        m.bar(u, e, Math.min(back, side * (IN - 0.07)), Math.max(back, side * (IN - 0.07)), 0.46, 0.9, colour, INSIDE, 'b');
      }
      m.bar(a, b, Math.min(side * IN, side * (IN - 0.3)), Math.max(side * IN, side * (IN - 0.3)), 0.02, 0.38, '#3c3f45', INSIDE, 'b');
      for (const u of [a - 0.05, b + 0.05]) m.rod([u, side * (IN - 0.46), 0], [u, side * (IN - 0.46), 2.2], 0.018, '#c9ccd0', RAIL, 6);
      m.rod([a - 0.05, side * (IN - 0.5), 1.85], [b + 0.05, side * (IN - 0.5), 1.85], 0.016, '#c9ccd0', RAIL, 6);
    }
    // cards over the windows, where the ceiling turns down
    const cards = ['#2f6f8f', '#b8432f', '#d8b24a', '#3d7a4d', '#e3ddcd', '#6a4a86', '#d47a3a', '#24344d'];
    for (let i = 0; i < 26; i++) {
      const u = -8.3 + i * 0.64;
      const p = [[u, 1.93, side * (IN - 0.01)], [u + 0.6, 1.93, side * (IN - 0.01)], [u + 0.6, 2.17, side * (IN - 0.13)], [u, 2.17, side * (IN - 0.13)]];
      if (side > 0) m.face(p[1], p[0], p[3], p[2], cards[(i * 5 + (side > 0 ? 3 : 0)) % 8], CARD, 0, 0, 0.6, 0.25);
      else m.face(p[0], p[1], p[2], p[3], cards[(i * 5) % 8], CARD, 0, 0, 0.6, 0.25);
    }
    m.bar(-L + 0.1, L - 0.1, side * 0.62 - 0.09, side * 0.62 + 0.09, 2.2, 2.225, '#fffaf0', LAMP, 't');
  }
  m.bar(-L, L, -IN, IN, -0.1, 0, floor, INSIDE, 'lrse');
  m.bar(-L, L, -IN, IN, 2.23, 2.27, '#e6e2d6', INSIDE, 'tlrse');
  // poles down the middle
  for (const u of [-5.6, -2.8, 0, 2.8, 5.6]) m.rod([u, 0, 0], [u, 0, 2.23], 0.019, '#c9ccd0', RAIL, 6);
  // the ends: a door between the cars, two panes, the lamps
  for (const end of [-1, 1]) {
    const x = end * L, inside = end * (L - 0.1);
    const plate = (o0, o1, y0, y1, colour, kind, off = 0, inn = false) => {
      const e = (inn ? inside : x) + end * off * (inn ? -1 : 1), out = (end > 0) !== inn;
      if (out) m.face([e, y0, o1], [e, y0, o0], [e, y1, o0], [e, y1, o1], colour, kind, o1, 0, o0, y1 - y0);
      else m.face([e, y0, o0], [e, y0, o1], [e, y1, o1], [e, y1, o0], colour, kind, o0, 0, o1, y1 - y0);
    };
    for (const inn of [false, true]) {
      const skin = inn ? wall : steel, kind = inn ? INSIDE : FLUTED;
      plate(-W, W, 0, 1.0, skin, kind, 0, inn); plate(-W, W, 1.85, 2.42, skin, kind, 0, inn);
      for (const [a, b] of [[-W, -1.2], [-0.62, -0.28], [0.28, 0.62], [1.2, W]]) plate(a, b, 1.0, 1.85, skin, kind, 0, inn);
      for (const [a, b] of [[-1.2, -0.62], [-0.28, 0.28], [0.62, 1.2]]) plate(a, b, 1.0, 1.85, '#0d1316', DARK, -0.02, inn);
      plate(-0.42, -0.4, 0.02, 1.95, dark, inn ? INSIDE : PAINT, 0.004, inn); plate(0.4, 0.42, 0.02, 1.95, dark, inn ? INSIDE : PAINT, 0.004, inn);
    }
    const crown = [[W - 0.08, 2.42], [W - 0.32, 2.6], [W - 0.75, 2.71]];
    plate(-crown[0][0], crown[0][0], 2.42, 2.6, steel, FLUTED); plate(-crown[1][0] + 0.1, crown[1][0] - 0.1, 2.6, 2.7, steel, FLUTED);
    for (const o of [-1.02, 1.02]) { plate(o - 0.12, o + 0.12, 0.34, 0.5, '#e8e4d6', HEAD, 0.01); plate(o - 0.09, o + 0.09, 0.6, 0.68, '#801010', TAIL, 0.01); }
    plate(-0.95, 0.95, 1.95, 2.2, '#17181a', PAINT, 0.012);
    plate(-0.2, 0.2, 1.98, 2.17, line, LAMP, 0.02);
    // coupler, step plate and the gate chains
    m.bar(Math.min(x, x + end * 0.36), Math.max(x, x + end * 0.36), -0.16, 0.16, -0.42, -0.2, '#2a2a2b', PAINT);
    m.bar(Math.min(x, x + end * 0.3), Math.max(x, x + end * 0.3), -0.45, 0.45, -0.06, 0, '#4a4b4d', TREAD);
  }
  // underneath: trucks, wheels, and what hangs between them
  for (const u of [-5.9, 5.9]) {
    for (const o of [-1, 1]) {
      m.bar(u - 1.5, u + 1.5, o * 0.98 - 0.08, o * 0.98 + 0.08, -0.78, -0.45, '#2b2a29', PAINT);
      for (const w of [-1.02, 1.02]) {
        for (let i = 0; i < 14; i++) {
          const a = i / 14 * 6.28319, b = (i + 1) / 14 * 6.28319, r = 0.42, y = -FLOOR + r;
          const p = [u + w + Math.cos(a) * r, y + Math.sin(a) * r], q = [u + w + Math.cos(b) * r, y + Math.sin(b) * r];
          const z0 = o * 0.72 - 0.06, z1 = o * 0.72 + 0.06;
          m.face([p[0], p[1], z1], [q[0], q[1], z1], [q[0], q[1], z0], [p[0], p[1], z0], '#6b6964', RAIL, a, 0, b, 0.12);
          const z = o > 0 ? z1 : z0, hub = [u + w, y, z];
          if (o > 0) m.face(hub, [p[0], p[1], z], [q[0], q[1], z], hub, '#3b3937', PAINT, 0, 0, 0.4, 0.4);
          else m.face(hub, [q[0], q[1], z], [p[0], p[1], z], hub, '#3b3937', PAINT, 0, 0, 0.4, 0.4);
        }
      }
    }
    m.bar(u - 0.3, u + 0.3, -0.95, 0.95, -0.7, -0.35, '#2b2a29', PAINT);
  }
  for (const [a, b, o0, o1, d] of [[-3.6, -1.6, 0.4, 1.3, 0.55], [-1.3, 0.8, -1.3, -0.3, 0.6], [1.2, 3.4, 0.2, 1.3, 0.5], [1.4, 3.2, -1.25, -0.5, 0.42], [-3.4, -1.9, -1.2, -0.4, 0.5]]) m.bar(a, b, o0, o1, -0.3 - d, -0.28, '#33322f', PAINT);
  m.bar(-L, L, -W + 0.1, W - 0.1, -0.3, -0.1, '#2f2e2c', PAINT, 'tlr');
  // on the roof
  for (const u of [-5, 5]) m.bar(u - 1.1, u + 1.1, -0.7, 0.7, 2.74, 2.98, '#8d9094', PAINT, 'b');
  return { solid: m.geometry(), glass: glass.geometry() };
}

// a car from across the river
export function plainCar() {
  const m = new Mesh3((s, o, y) => [s, y, o]);
  m.slide = [];
  const { half: L, wide: W } = CAR;
  m.bar(-L, L, -W, W, -0.3, 2.55, '#a9adb2', SHELL, 'tb');
  m.bar(-L, L, -W, W, 2.4, 2.7, '#8f9296', FLUTED, 'b');
  m.bar(-L + 0.6, L - 0.6, -1.1, 1.1, -FLOOR, -0.3, '#2b2a29', PAINT, 'tb');
  return m.geometry();
}

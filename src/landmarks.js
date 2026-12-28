// New York's landmarks, modelled one by one at their real places and sizes. Each
// is a single mesh that is always in the scene, so it stands on the skyline from
// across the city, and they share one material that draws windows, stone joints,
// steel and copper from how far along and up a face each point is.
import * as THREE from 'three';
import { NIGHT } from './world.js';
import { SITES } from './sites.js';

// what a face is made of
export const STONE = 0, WINDOWS = 1, PIERS = 2, GLASS = 3, STEEL = 4, COPPER = 5, PLAIN = 6, LAMP = 7, LIT_PIERS = 8;

const TAU = Math.PI * 2;
const tones = new Map();
const tone = (hex) => tones.get(hex) || tones.set(hex, new THREE.Color(hex)).get(hex);

const rect = (u, v, w, d) => [[u - w / 2, v - d / 2], [u + w / 2, v - d / 2], [u + w / 2, v + d / 2], [u - w / 2, v + d / 2]];
const circle = (u, v, r, n, from = 0) => Array.from({ length: n }, (_, i) => [u + Math.cos(from + (i / n) * TAU) * r, v + Math.sin(from + (i / n) * TAU) * r]);
const winding = (ring) => ring.reduce((a, p, i) => { const q = ring[(i + 1) % ring.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
const ccw = (ring) => (winding(ring) < 0 ? [...ring].reverse() : ring);

// a ring pushed out by `d` all round
function grow(ring, d) {
  const r = ccw(ring), n = r.length;
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n], b = r[(i + 1) % n];
    const normal = (s, e) => { const l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1; return [(e[1] - s[1]) / l, -(e[0] - s[0]) / l]; };
    const m = normal(a, p), k = normal(p, b);
    const s = d / Math.max(0.35, 1 + m[0] * k[0] + m[1] * k[1]);
    return [p[0] + (m[0] + k[0]) * s, p[1] + (m[1] + k[1]) * s];
  });
}

// Builds in a plot's own measure: u across, y up from its ground, v along.
export class Kit {
  constructor(site) {
    this.site = site;
    const a = site.turn * Math.PI / 180;
    this.c = Math.cos(a);
    this.s = Math.sin(a);
    this.pos = []; this.nor = []; this.col = []; this.face = []; this.kind = [];
    this.walls = [];
  }

  // plot measure to the world
  at(u, y, v) {
    const { x, z, ground, sx, sy, sz } = this.site;
    u *= sx; v *= sz;
    return [x + u * this.c + v * this.s, ground + y * sy, z + u * this.s - v * this.c];
  }

  // three corners given in plot measure, seen from the side `out` points to
  tri(a, b, c, colour, kind, out, fa = [0, a[1]], fb = [0, b[1]], fc = [0, c[1]]) {
    // a bridge has fifty thousand of these: nothing is made here only to be thrown away
    const p = this.at(a[0], a[1], a[2]);
    let q = this.at(b[0], b[1], b[2]), r = this.at(c[0], c[1], c[2]);
    const ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], fx = r[0] - p[0], fy = r[1] - p[1], fz = r[2] - p[2];
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (length < 1e-6) return;
    nx /= length; ny /= length; nz /= length;
    if (nx * (out[0] * this.c + out[2] * this.s) + ny * out[1] + nz * (out[0] * this.s - out[2] * this.c) < 0) {
      let swap = q; q = r; r = swap;
      swap = fb; fb = fc; fc = swap;
      nx = -nx; ny = -ny; nz = -nz;
    }
    const t = tone(colour), { sx, sy } = this.site;
    this.pos.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]);
    this.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.col.push(t.r, t.g, t.b, t.r, t.g, t.b, t.r, t.g, t.b);
    this.face.push(fa[0] * sx, fa[1] * sy, fb[0] * sx, fb[1] * sy, fc[0] * sx, fc[1] * sy);     // windows stay their own size
    this.kind.push(kind, kind, kind);
  }

  quad(a, b, c, d, colour, kind, out, fa, fb, fc, fd) {
    this.tri(a, b, c, colour, kind, out, fa, fb, fc);
    this.tri(a, c, d, colour, kind, out, fa, fc, fd);
  }

  flat(ring, y, colour, kind = PLAIN, up = 1) {
    const points = ring.map((p) => new THREE.Vector2(p[0], p[1]));
    for (const t of THREE.ShapeUtils.triangulateShape(points, [])) {
      const [a, b, c] = t.map((i) => [ring[i][0], y, ring[i][1]]);
      this.tri(a, b, c, colour, kind, [0, up, 0]);
    }
  }

  // an outline stood up from y0 to y1; `top` is the outline it ends at, if it tapers
  prism(ring, y0, y1, colour, kind = STONE, { top, roof = colour } = {}) {
    const lower = ccw(ring), upper = top ? ccw(top) : lower;
    let along = 0;
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length;
      const a = lower[i], b = lower[j], c = upper[j], d = upper[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 1e-4) continue;
      const out = [(b[1] - a[1]) / length, 0, -(b[0] - a[0]) / length];
      this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], colour, kind, out,
        [along, y0], [along + length, y0], [along + length, y1], [along, y1]);
      along += length;
    }
    if (roof !== null) this.flat(upper, y1, roof);
  }

  box(u, v, w, d, y0, y1, colour, kind = STONE, extra) { this.prism(rect(u, v, w, d), y0, y1, colour, kind, extra); }

  // a ledge standing proud of an outline
  band(ring, y0, y1, reach, colour) {
    const out = grow(ring, reach);
    this.prism(out, y0, y1, colour, PLAIN);
    this.flat(out, y0, colour, PLAIN, -1);
  }

  cone(u, v, r0, r1, y0, y1, n, colour, kind = PLAIN, roof = colour) {
    this.prism(circle(u, v, r0, n), y0, y1, colour, kind, { top: circle(u, v, Math.max(0.02, r1), n), roof });
  }

  // a rod from a to b
  rod(a, b, r, colour, sides = 5, kind = PLAIN, r1 = r) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, k = d.map((x) => x / l);
    let e = Math.abs(k[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    e = [k[1] * e[2] - k[2] * e[1], k[2] * e[0] - k[0] * e[2], k[0] * e[1] - k[1] * e[0]];
    const el = Math.hypot(...e);
    e = e.map((x) => x / el);
    const f = [k[1] * e[2] - k[2] * e[1], k[2] * e[0] - k[0] * e[2], k[0] * e[1] - k[1] * e[0]];
    const side = (t) => e.map((x, i) => x * Math.cos(t) + f[i] * Math.sin(t));
    for (let i = 0; i < sides; i++) {
      const s = side((i / sides) * TAU), t = side(((i + 1) / sides) * TAU);
      const p = (o, at, radius) => [at[0] + o[0] * radius, at[1] + o[1] * radius, at[2] + o[2] * radius];
      this.quad(p(s, a, r), p(t, a, r), p(t, b, r1), p(s, b, r1), colour, kind, side(((i + 0.5) / sides) * TAU));
    }
  }

  // walls people and cars run into
  solid(ring, top) {
    for (let i = 0; i < ring.length; i++) {
      const a = this.at(ring[i][0], 0, ring[i][1]), b = this.at(ring[(i + 1) % ring.length][0], 0, ring[(i + 1) % ring.length][1]);
      this.walls.push(a[0], a[2], b[0], b[2], this.site.ground + top * this.site.sy);
    }
  }

  geometry() { const work = this.making(); let step; do step = work.next(); while (!step.done); return step.value; }

  // the same with a pause between its parts, for big ones made as he goes
  *making() {
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['face', this.face, 2], ['kind', this.kind, 1]]) {
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
      yield;
    }
    g.computeBoundingSphere();
    yield;
    g.computeBoundingBox();
    return g;
  }
}

// ---- the models -------------------------------------------------------------

// Stanford White's marble arch: 23 m high, a 9 m opening 14 m to its crown
function arch(k) {
  const marble = '#d9d5c8', shade = '#bdb8a9', dark = '#8d897d';
  const half = 4.55, spring = 9.45, deep = 4.4, wide = 9.6;
  for (const side of [-1, 1]) {
    const u = side * (half + wide) / 2, w = wide - half;
    k.box(u, 0, w, deep * 2, -2, spring, marble, STONE, { roof: null });
    k.box(u, 0, w, deep * 2, spring, 15.6, marble, STONE, { roof: null });    // beside the curve
    k.band(rect(u, 0, w, deep * 2), -2, 1.3, 0.3, shade);
    k.band(rect(u, 0, w, deep * 2), spring - 0.5, spring, 0.22, shade);
    for (const face of [-1, 1]) {
      // the niche and the figure standing in it
      k.box(u, face * (deep + 0.02), 2.4, 0.06, 3.2, 8.2, dark, PLAIN);
      k.box(u, face * (deep + 0.3), 0.9, 0.5, 3.2, 6.6, marble, PLAIN);
      k.box(u, face * (deep + 0.3), 0.45, 0.45, 6.6, 7.2, marble, PLAIN);
    }
    k.solid(rect(u, 0, w, deep * 2), 23);
  }
  const n = 24;
  for (let i = 0; i < n; i++) {
    const a = Math.PI - (i / n) * Math.PI, b = Math.PI - ((i + 1) / n) * Math.PI;
    const p = [Math.cos(a) * half, spring + Math.sin(a) * half], q = [Math.cos(b) * half, spring + Math.sin(b) * half];
    // under the vault
    k.quad([p[0], p[1], -deep], [q[0], q[1], -deep], [q[0], q[1], deep], [p[0], p[1], deep], shade, STONE,
      [-Math.cos((a + b) / 2), -Math.sin((a + b) / 2), 0], [0, p[0]], [0, q[0]], [deep * 2, q[0]], [deep * 2, p[0]]);
    for (const face of [-1, 1]) {
      const v = face * deep;
      k.quad([p[0], p[1], v], [q[0], q[1], v], [q[0], 15.6, v], [p[0], 15.6, v], marble, STONE, [0, 0, face],
        [p[0], p[1]], [q[0], q[1]], [q[0], 15.6], [p[0], 15.6]);
      // the moulded ring round the opening
      const r = (t, at) => [Math.cos(t) * at, spring + Math.sin(t) * at, v + face * 0.14];
      k.quad(r(a, half), r(b, half), r(b, half + 0.8), r(a, half + 0.8), shade, PLAIN, [0, 0, face]);
    }
  }
  for (const face of [-1, 1]) {
    k.box(0, face * (deep + 0.3), 0.9, 0.6, 13.6, 15.4, shade);       // keystone
    for (const side of [-1, 1]) {
      // the winged figures in the corners
      k.quad([side * 2.2, 14.9, face * (deep + 0.05)], [side * 4.6, 12.6, face * (deep + 0.05)], [side * 6.6, 14.7, face * (deep + 0.05)],
        [side * 4.4, 15.4, face * (deep + 0.05)], shade, PLAIN, [0, 0, face]);
      k.box(side * 4.55, face * (deep + 0.03), 0.1, 0.06, 13, 14, shade);
    }
  }
  const body = rect(0, 0, wide * 2, deep * 2);
  k.prism(body, 15.6, 17, marble, STONE);
  k.band(body, 15.6, 16, 0.25, shade);
  k.band(body, 17, 17.5, 0.55, marble);
  k.band(body, 17.5, 18.1, 0.95, marble);
  k.box(0, 0, wide * 2 - 1, deep * 2 - 1, 18.1, 21.8, marble);
  for (const face of [-1, 1]) {
    const v = face * (deep - 0.47);
    k.box(0, v, 10.5, 0.08, 18.9, 21.1, shade, PLAIN);
    for (let row = 0; row < 3; row++) k.box(0, v + face * 0.06, 9 - row, 0.03, 20.6 - row * 0.55, 20.75 - row * 0.55, dark, PLAIN);
    for (const side of [-1, 1]) k.box(side * 7.3, v, 2.1, 0.1, 19, 21, shade, PLAIN);
  }
  k.band(rect(0, 0, wide * 2 - 1, deep * 2 - 1), 21.8, 22.4, 0.5, marble);
  k.box(0, 0, wide * 2 - 2.4, deep * 2 - 2.4, 22.4, 23.3, marble);
}

// The Flatiron: the city's own triangle, in three bands of terracotta with a
// heavy cornice
function flatiron(k) {
  const survey = [[-297.7, -1340.7], [-298.6, -1340.8], [-319.5, -1352.7], [-320.5, -1354.3], [-320.4, -1356.3], [-296.4, -1399.5],
    [-295.2, -1400.4], [-293.2, -1400.9], [-291.3, -1400.3], [-289.9, -1398.9], [-289.4, -1396.9], [-295.2, -1342.6], [-295.8, -1341.5]];
  const ring = ccw(survey.map(([x, z]) => [x - k.site.real[0], k.site.real[1] - z]));
  const base = '#c9bfa6', shaft = '#c2a886', crown = '#d0c4a8', ledge = '#ded3b8';
  k.prism(ring, -4, 6, '#a89d88', WINDOWS, { roof: null });
  k.band(ring, 6, 6.8, 0.4, ledge);
  k.prism(ring, 6.8, 15, base, WINDOWS, { roof: null });
  k.band(ring, 15, 16, 0.55, ledge);
  k.prism(ring, 16, 70, shaft, WINDOWS, { roof: null });
  k.band(ring, 70, 71, 0.5, ledge);
  k.prism(ring, 71, 82, crown, PIERS, { roof: null });
  k.band(ring, 82, 83, 0.7, ledge);
  k.prism(ring, 83, 84.4, crown, STONE, { roof: null });
  k.band(ring, 84.4, 85.2, 1.1, ledge);
  k.band(ring, 85.2, 86, 1.8, ledge);
  k.prism(ring, 86, 87.4, base, STONE, { roof: '#6e6a63' });
  // the swelling bays on the two long sides
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dv = b[1] - a[1], length = Math.hypot(dx, dv);
    if (length < 40) continue;
    const n = [dv / length, -dx / length];
    for (const t of [0.34, 0.66]) {
      const p = (along, out) => [a[0] + dx * along / length + n[0] * out, a[1] + dv * along / length + n[1] * out];
      const mid = t * length;
      k.prism([p(mid - 4, -0.2), p(mid - 2.4, 0.9), p(mid + 2.4, 0.9), p(mid + 4, -0.2)], 16, 66, shaft, WINDOWS, { roof: ledge });
    }
  }
  k.box(9.5, 38, 4, 7, 87.4, 91, base);
  k.solid(ring, 87);
}

// 381 m of limestone piers in setbacks, the mooring mast, then the antenna
function empire(k) {
  const stone = '#cdc4ae', metal = '#aeb4b8', ledge = '#d8d0bc';
  const tier = (w, d, y0, y1, kind = PIERS) => {
    k.box(0, 0, w, d, y0, y1, stone, kind, { roof: '#8d877b' });
    k.band(rect(0, 0, w, d), y1 - 1.2, y1 + 0.4, 0.35, ledge);
  };
  tier(129, 57, -4, 25);
  k.solid(rect(0, 0, 129, 57), 25);
  tier(84, 46, 25, 82);
  tier(70, 42, 82, 101);
  tier(60, 36, 101, 116);
  tier(44, 28, 116, 268);
  // the middle of the long sides stands forward and runs on up
  tier(22, 32, 116, 292);
  for (const side of [-1, 1]) k.box(side * 25, 0, 6, 22, 116, 244, stone, PIERS, { roof: '#8d877b' });
  // ways in: a tall bay of steel and glass over the doors, on Fifth Avenue and
  // on both side streets. `p` puts (along the face, out from it) on the plot.
  const doorway = (p, wide, tall) => {
    const slab = (a0, a1, out, y0, y1, colour, kind) => {
      const [u0, v0] = p(a0, 0), [u1, v1] = p(a1, out);
      k.box((u0 + u1) / 2, (v0 + v1) / 2, Math.abs(u1 - u0), Math.abs(v1 - v0), y0, y1, colour, kind);
    };
    const half = wide / 2;
    slab(-half, half, 0.3, 0, tall, '#54585e', GLASS);
    for (const side of [-1, 1]) slab(side * half, side * (half + 1.6), 0.9, 0, tall + 1, ledge, STONE);
    slab(-half - 2.2, half + 2.2, 1.1, tall + 1, tall + 2.6, ledge, PLAIN);
    for (let a = -half; a <= half + 0.01; a += wide / 4) slab(a - 0.12, a + 0.12, 0.5, 4.2, tall, '#b9bfc4', STEEL);
    for (let a = -half + 0.2; a < half; a += 1.9) {
      slab(a, a + 1.5, 0.42, 0, 3.4, '#ffd9a0', LAMP);              // the lit lobby
      for (const x of [a, a + 0.71, a + 1.42]) slab(x, x + 0.08, 0.5, 0, 3.4, '#c9a45c', STEEL);
    }
    slab(-half - 0.6, half + 0.6, 2.6, 3.7, 4.2, '#b9bfc4', STEEL);
    // the pair of eagles on the piers
    for (const side of [-1, 1]) slab(side * (half + 0.1), side * (half + 1.5), 1.6, tall - 2.4, tall - 0.4, '#d9d2c2', PLAIN);
  };
  doorway((a, out) => [64.5 + out, a], 9.5, 16);
  for (const side of [-1, 1]) doorway((a, out) => [a, side * (28.5 + out)], 7.6, 11);
  tier(38, 26, 268, 284, LIT_PIERS);
  tier(32, 23, 284, 300, LIT_PIERS);
  tier(27, 19, 300, 320, LIT_PIERS);
  k.box(0, 0, 29, 21, 320, 321.6, metal, STEEL);
  // the mast, with its four winged buttresses
  k.cone(0, 0, 7, 6.4, 321.6, 350, 8, metal, STEEL);
  for (const [su, sv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    k.box(su * 7.2, sv * 7.2, su ? 3 : 2, sv ? 3 : 2, 321.6, 341, metal, STEEL, { top: rect(su * 6, sv * 6, su ? 0.6 : 2, sv ? 0.6 : 2) });
  }
  k.cone(0, 0, 5.6, 5, 350, 366, 12, '#c7cdd2', LIT_PIERS);
  k.cone(0, 0, 6, 6, 366, 368, 12, metal, STEEL);
  k.cone(0, 0, 5, 1.6, 368, 381, 12, metal, STEEL);
  k.cone(0, 0, 1.5, 1.1, 381, 410, 8, '#8b9095');
  k.cone(0, 0, 0.8, 0.3, 410, 443, 6, '#8b9095');
  for (const y of [386, 392, 398, 404]) k.box(0, 0, 4, 4, y, y + 1.6, '#6f747a', PLAIN);
  k.box(0, 0, 0.9, 0.9, 443, 444, '#ff5a4a', LAMP);
}

// white brick, the steel crown of seven stacked sunbursts, the needle
function chrysler(k) {
  const brick = '#d6d3ca', black = '#4b4a48', steel = '#c3cad1';
  const tier = (w, d, y0, y1, kind = PIERS) => {
    k.box(0, 0, w, d, y0, y1, brick, kind, { roof: '#77736b' });
    k.band(rect(0, 0, w, d), y1 - 1, y1, 0.25, black);
  };
  tier(62, 61, -4, 62, WINDOWS);
  k.solid(rect(0, 0, 62, 61), 62);
  k.band(rect(0, 0, 62, 61), 9, 10, 0.4, black);
  tier(46, 46, 62, 90, WINDOWS);
  tier(36, 36, 90, 112);
  // wings of the winged radiator cap at the corners of the thirtieth floor
  for (const su of [-1, 1]) {
    for (const sv of [-1, 1]) {
      k.cone(su * 18, sv * 18, 0.9, 1.6, 112, 115, 8, steel, STEEL);
      k.rod([su * 18, 114, sv * 18], [su * 22.5, 117, sv * 18], 0.5, steel, 5, STEEL, 0.1);
      k.rod([su * 18, 114, sv * 18], [su * 18, 117, sv * 22.5], 0.5, steel, 5, STEEL, 0.1);
    }
  }
  tier(30, 30, 112, 205);
  for (const side of [-1, 1]) {
    k.box(side * 15.2, 0, 0.5, 9, 112, 205, black, PIERS);
    k.box(0, side * 15.2, 9, 0.5, 112, 205, black, PIERS);
  }
  tier(27, 27, 205, 238);
  // the eagles leaning out over the corners
  for (const su of [-1, 1]) {
    for (const sv of [-1, 1]) {
      k.rod([su * 12.6, 228, sv * 12.6], [su * 17.5, 229.4, sv * 17.5], 1.1, steel, 6, STEEL, 0.35);
      k.rod([su * 17.5, 229.4, sv * 17.5], [su * 19, 228.6, sv * 19], 0.35, steel, 5, STEEL, 0.05);
    }
  }
  // the crown: two barrel vaults crossing, seven times, each narrower
  const tiers = [[12.6, 238, 15], [11, 246, 13.5], [9.4, 253.5, 12], [7.8, 260.5, 10.5], [6.2, 267, 9], [4.6, 273, 8], [3, 278.5, 7]];
  for (const [w, y, h] of tiers) {
    const n = 12;
    const curve = (i) => { const t = Math.PI - (i / n) * Math.PI; return [Math.cos(t) * w, y + Math.sin(t) * h]; };
    for (const across of [0, 1]) {
      const p = (s, height, d) => (across ? [d, height, s] : [s, height, d]);
      const dir = (s, up, d) => (across ? [d, up, s] : [s, up, d]);
      for (let i = 0; i < n; i++) {
        const [s0, y0] = curve(i), [s1, y1] = curve(i + 1), mid = Math.PI - ((i + 0.5) / n) * Math.PI;
        k.quad(p(s0, y0, -w), p(s1, y1, -w), p(s1, y1, w), p(s0, y0, w), steel, STEEL, dir(Math.cos(mid), Math.sin(mid), 0),
          [0, i], [0, i], [w * 2, i], [w * 2, i]);
        for (const face of [-1, 1]) k.tri(p(0, y, face * w), p(s0, y0, face * w), p(s1, y1, face * w), '#aab3bb', STEEL, dir(0, 0, face));
      }
      // triangular windows fanned round each arch, lit at night
      const lights = w > 6 ? 6 : 4;
      for (let i = 0; i < lights; i++) {
        const t = ((i + 0.5) / lights) * Math.PI, spread = 0.11;
        const q = (angle, r, face) => p(Math.cos(angle) * w * r, y + Math.sin(angle) * h * r, face * (w + 0.12));
        for (const face of [-1, 1]) k.tri(q(t - spread, 0.6, face), q(t + spread, 0.6, face), q(t, 0.91, face), '#f5e9b8', LAMP, dir(0, 0, face));
      }
    }
  }
  k.cone(0, 0, 2.6, 0.9, 283, 298, 8, steel, STEEL);
  k.cone(0, 0, 0.9, 0.05, 298, 319, 8, steel, STEEL);
}

// a square base that turns, triangle by triangle, into a smaller square set at
// 45 degrees to it, then the mast
function wtc(k) {
  const glass = '#5f7f9e', podium = '#a9bccb';
  k.box(0, 0, 61, 61, -4, 57, podium, GLASS);
  k.solid(rect(0, 0, 61, 61), 57);
  const low = circle(0, 0, 61 / Math.SQRT2, 4, -3 * Math.PI / 4), high = circle(0, 0, 44 / Math.SQRT2, 4, -Math.PI / 2);
  // low corner i sits between high corners i and i + 1
  for (let i = 0; i < 4; i++) {
    const a = low[i], b = low[(i + 1) % 4], c = high[i], d = high[(i + 1) % 4];
    const up = [a, b, d], down = [d, c, a];
    const outward = (points) => { const m = points.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]); const l = Math.hypot(...m) || 1; return [m[0] / l, 0, m[1] / l]; };
    k.tri([a[0], 57, a[1]], [b[0], 57, b[1]], [d[0], 417, d[1]], glass, GLASS, outward(up), [0, 57], [61, 57], [30.5, 417]);
    k.tri([d[0], 417, d[1]], [c[0], 417, c[1]], [a[0], 57, a[1]], '#6d8caa', GLASS, outward(down), [44, 417], [0, 417], [22, 57]);
    k.rod([a[0], 57, a[1]], [d[0], 417, d[1]], 0.45, '#c9d6e0', 4, STEEL);
    k.rod([a[0], 57, a[1]], [c[0], 417, c[1]], 0.45, '#c9d6e0', 4, STEEL);
  }
  k.prism(high, 417, 421, '#c4d2dc', GLASS, { roof: '#60656b' });
  k.cone(0, 0, 11, 11, 421, 424, 16, '#8f979f', STEEL);
  k.cone(0, 0, 15, 15, 428, 430.5, 24, '#c9d0d6', STEEL, null);
  for (let i = 0; i < 8; i++) {
    const t = (i / 8) * TAU;
    k.rod([Math.cos(t) * 10, 424, Math.sin(t) * 10], [Math.cos(t) * 15, 429, Math.sin(t) * 15], 0.25, '#8f979f', 4);
  }
  k.cone(0, 0, 2.6, 1.6, 424, 470, 8, '#d5dbe0', STEEL);
  k.cone(0, 0, 1.6, 0.9, 470, 510, 8, '#d5dbe0', STEEL);
  k.cone(0, 0, 0.9, 0.2, 510, 541, 6, '#d5dbe0', STEEL);
  k.box(0, 0, 1, 1, 541, 542, '#ff5a4a', LAMP);
}

// the star fort, the granite pedestal and the copper figure: 93 m to the flame
function liberty(k) {
  const granite = '#b7ad9b', trim = '#cbc2b0', copper = '#6fa593', fold = '#5d9180', gold = '#ffc44d';
  const star = Array.from({ length: 22 }, (_, i) => {
    const t = (i / 22) * TAU, r = i % 2 ? 33 : 47;
    return [Math.cos(t) * r, Math.sin(t) * r];
  });
  k.prism(star, -4, 7, granite, STONE, { roof: '#8f8a7e' });
  k.band(star, 6.2, 7.6, 0.5, trim);
  k.solid(star, 7);
  k.box(0, 0, 30, 30, 7, 13, granite, STONE);
  k.band(rect(0, 0, 30, 30), 13, 14, 0.8, trim);
  k.box(0, 0, 22, 22, 14, 19, granite, STONE);
  k.box(0, 0, 18, 18, 19, 31, granite, STONE, { top: rect(0, 0, 16, 16) });
  k.band(rect(0, 0, 16, 16), 31, 32, 0.9, trim);
  // the open gallery: dark behind its columns
  k.box(0, 0, 13, 13, 32, 39, '#57524a', PLAIN);
  for (let i = -2; i <= 2; i++) {
    for (const side of [-1, 1]) {
      k.cone(i * 3, side * 7.2, 0.6, 0.5, 32, 39, 8, trim);
      k.cone(side * 7.2, i * 3, 0.6, 0.5, 32, 39, 8, trim);
    }
  }
  k.band(rect(0, 0, 16, 16), 39, 40.4, 0.9, trim);
  k.box(0, 0, 13.6, 13.6, 40.4, 45.5, granite, STONE);
  k.band(rect(0, 0, 13.6, 13.6), 45.5, 47, 0.7, trim);
  // the robe: rings whose folds wander, stacked to the shoulders
  const n = 28;
  const robe = (r, deep, turn, squash = 0.82) => Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const radius = r + (i % 2 ? -deep : deep) * (0.6 + 0.4 * Math.sin(i * 2.3 + turn));
    return [Math.cos(t + turn * 0.06) * radius, Math.sin(t + turn * 0.06) * radius * squash];
  });
  const levels = [[47, 6.4, 0.5], [50, 5.6, 0.55], [55, 4.9, 0.5], [60, 4.4, 0.45], [64, 3.8, 0.35], [68, 3.9, 0.25], [72, 4.1, 0.15], [74.5, 2.4, 0.05], [76, 1.2, 0]];
  for (let i = 0; i + 1 < levels.length; i++) {
    const [y0, r0, d0] = levels[i], [y1, r1, d1] = levels[i + 1];
    k.prism(robe(r0, d0, i), y0, y1, i % 2 ? fold : copper, COPPER, { top: robe(r1, d1, i + 1), roof: i + 2 === levels.length ? copper : null });
  }
  k.cone(0, 0.2, 1.1, 1.0, 75.8, 77.4, 10, copper, COPPER);
  // head, face turned forward
  const head = [[77.4, 1.3], [78.4, 2.0], [79.8, 2.1], [81, 1.7], [81.8, 0.6]];
  for (let i = 0; i + 1 < head.length; i++) k.cone(0, 0.3, head[i][1], head[i + 1][1], head[i][0], head[i + 1][0], 12, copper, COPPER);
  k.box(0, 2.35, 0.45, 0.6, 79, 80, fold, COPPER);
  k.cone(0, 0.2, 2.35, 2.25, 80.6, 81.4, 14, fold, COPPER);
  for (let i = 0; i < 7; i++) {
    const t = (i / 6) * Math.PI;
    k.rod([Math.cos(t) * 2, 81.1, 0.4], [Math.cos(t) * 5.4, 81.4 + Math.sin(t) * 3.2, 0.4], 0.34, copper, 4, COPPER, 0.04);
  }
  // her right arm up with the torch
  k.rod([2.9, 71.5, 0], [5, 78, 0.3], 1.35, copper, 9, COPPER, 0.95);
  k.rod([5, 78, 0.3], [5.6, 85.2, 0.5], 0.95, copper, 9, COPPER, 0.55);
  k.cone(5.65, 0.5, 0.45, 0.8, 85.2, 87.4, 8, fold, COPPER);
  k.cone(5.65, 0.5, 1.7, 1.7, 87.4, 87.9, 12, copper, COPPER);
  k.cone(5.65, 0.5, 0.9, 1.15, 87.9, 89.6, 8, gold, LAMP);
  k.cone(5.65, 0.5, 1.15, 0.1, 89.6, 93, 8, gold, LAMP);
  // and the left holding the tablet
  k.rod([-2.8, 71, 0.4], [-3.9, 65.5, 1.6], 1.2, copper, 8, COPPER, 0.85);
  k.rod([-3.9, 65.5, 1.6], [-2.7, 66.5, 3.2], 0.75, copper, 7, COPPER, 0.55);
  k.box(-3.5, 2.9, 2.6, 0.8, 63.8, 70.6, '#77ad9b', COPPER);
}

// the deck: highest mid-river, down to the streets at each end (src/spans.js drives on it)
export function brooklyn(v) {
  const a = Math.abs(v), span = 243, anchor = 526, end = 850;
  if (a <= span) return 41 - 4 * (a / span) ** 2;
  if (a <= anchor) return 37 - 10 * (a - span) / (anchor - span);
  return Math.max(0, 27 - 27 * (a - anchor) / (end - anchor));
}

// two granite towers with pointed arches, four great cables and the web of stays
function bridge(k) {
  const granite = '#a99c86', trim = '#bcb09a', steel = '#8a7f6c', truss = '#6b5d4c', plank = '#8a6a48', road = '#3c3e42', brick = '#8d6f5a';
  const span = 243, anchor = 526, end = 850, top = 82, deck = brooklyn;
  for (const at of [-span, span]) {
    k.box(0, at, 46, 20, -4, 6, granite, STONE);
    k.box(0, at, 43, 17, 6, 36, granite, STONE, { top: rect(0, at, 42, 16) });
    for (const u of [-17.25, 0, 17.25]) {
      const w = u ? 7.5 : 6.4;
      k.box(u, at, w, 16, 36, 72, granite, STONE, { roof: null });
      for (const face of [-1, 1]) k.box(u, at + face * 8.3, u ? 3 : 2.6, 1, 36, 70, trim, STONE);
    }
    // the two pointed arches
    for (const u of [-8.4, 8.4]) {
      const a = 5.2, spring = 58, n = 16;
      const curve = (s) => spring + Math.sqrt(Math.max(0, (2 * a) ** 2 - (2 * a - (a - Math.abs(s))) ** 2));
      for (let i = 0; i < n; i++) {
        const s0 = -a + (2 * a * i) / n, s1 = -a + (2 * a * (i + 1)) / n;
        for (const face of [-1, 1]) {
          const v = at + face * 8;
          k.quad([u + s0, curve(s0), v], [u + s1, curve(s1), v], [u + s1, 72, v], [u + s0, 72, v], granite, STONE, [0, 0, face],
            [u + s0, curve(s0)], [u + s1, curve(s1)], [u + s1, 72], [u + s0, 72]);
        }
        k.quad([u + s0, curve(s0), at - 8], [u + s1, curve(s1), at - 8], [u + s1, curve(s1), at + 8], [u + s0, curve(s0), at + 8], trim, STONE, [0, -1, 0],
          [0, s0], [0, s1], [16, s1], [16, s0]);
      }
    }
    const crown = rect(0, at, 42, 16);
    k.prism(crown, 72, 79, granite, STONE, { roof: null });
    k.band(crown, 72, 73.2, 0.5, trim);
    k.band(crown, 79, 80.6, 1.3, trim);
    k.band(crown, 80.6, 82, 2, trim);
    k.box(0, at, 36, 12, 82, 84.5, granite, STONE);
    k.solid(rect(0, at, 46, 20), 36);
  }
  // deck, side trusses, the raised walk down the middle
  const step = 12;
  for (let v = -end; v < end - 0.1; v += step) {
    const w = Math.min(end, v + step), a = deck(v), b = deck(w);
    const strip = (u0, u1, da, colour, kind, out) => k.quad([u0, a + da, v], [u1, a + da, v], [u1, b + da, w], [u0, b + da, w], colour, kind, out,
      [u0, v], [u1, v], [u1, w], [u0, w]);
    strip(-13, 13, 0, road, PLAIN, [0, 1, 0]);
    strip(-13, 13, -1.6, truss, PLAIN, [0, -1, 0]);
    strip(-2.2, 2.2, 2.6, plank, PLAIN, [0, 1, 0]);
    for (const side of [-1, 1]) {
      k.quad([side * 13, a - 1.6, v], [side * 13, b - 1.6, w], [side * 13, b + 0.4, w], [side * 13, a + 0.4, v], truss, PLAIN, [side, 0, 0]);
      k.rod([side * 13, a + 1.6, v], [side * 13, b + 1.6, w], 0.14, truss, 4);
      k.rod([side * 13, a, v], [side * 13, b + 1.6, w], 0.09, truss, 4);
      k.rod([side * 2.2, a + 3.6, v], [side * 2.2, b + 3.6, w], 0.05, steel, 3);
    }
  }
  // anchorages, then piers that leave the streets under the approaches open
  for (const side of [-1, 1]) {
    k.box(0, side * anchor, 36, 39, -4, deck(anchor) - 1.6, granite, STONE);
    k.solid(rect(0, side * anchor, 36, 39), deck(anchor) - 1.6);
    for (let v = anchor + 40; v < end - 30; v += 34) {
      for (const u of [-9, 9]) {
        k.box(u, side * v, 5, 7, -4, deck(v) - 1.6, brick, STONE);
        k.solid(rect(u, side * v, 5, 7), deck(v) - 1.6);
      }
    }
  }
  // the cables
  const height = (v) => {
    const a = Math.abs(v);
    if (a <= span) return deck(0) + 2.6 + (top - deck(0) - 2.6) * (a / span) ** 2;
    const t = (a - span) / (anchor - span);
    return top + (deck(anchor) + 0.6 - top) * t - 9 * t * (1 - t);
  };
  for (const u of [-12.4, -3.6, 3.6, 12.4]) {
    for (let v = -anchor; v < anchor - 0.1;) {
      // a segment ends at a tower top, where the cable turns
      let w = Math.min(anchor, v + 16);
      for (const t of [-span, span]) if (v < t - 0.01 && w > t) w = t;
      k.rod([u, height(v), v], [u, height(w), w], 0.32, steel, 5);
      v = w;
    }
    for (let v = -anchor + 10; v < anchor; v += 10) {
      if (height(v) - deck(v) > 2 && Math.abs(Math.abs(v) - span) > 11) k.rod([u, deck(v), v], [u, height(v), v], 0.06, steel, 3);
    }
    for (const at of [-span, span]) {
      for (const side of [-1, 1]) {
        for (let reach = 20; reach <= 132; reach += 16) k.rod([u, top - 2, at + side * 6], [u, deck(at + side * reach), at + side * reach], 0.07, steel, 3);
      }
    }
  }
}

const MODELS = { arch, flatiron, empire, chrysler, wtc, liberty, bridge };

export function material() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.night = NIGHT;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 face;\nattribute float kind;\nvarying vec2 vFace;\nvarying float vKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = face; vKind = kind;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float night;
varying vec2 vFace;
varying float vKind;
float pane = 0.0, shine = 0.0, metal = 0.0;
float chance(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
int what = int(vKind + 0.5);
// patterns finer than a pixel or two give way to their average
float fine = clamp(1.4 - max(fwidth(vFace.x), fwidth(vFace.y)) * 0.9, 0.0, 1.0);
if (what == ${STONE}) {
  float x = vFace.x + 0.9 * step(1.2, mod(vFace.y, 2.4));
  float joint = max(step(mod(vFace.y, 1.2), 0.07), step(mod(x, 1.8), 0.07));
  diffuseColor.rgb *= 1.0 - fine * (joint * 0.22 + (chance(floor(vec2(x / 1.8, vFace.y / 1.2))) - 0.5) * 0.14);
} else if (what == ${WINDOWS} || what == ${PIERS} || what == ${LIT_PIERS}) {
  bool tall = what != ${WINDOWS};
  vec2 bay = tall ? vec2(3.0, 3.8) : vec2(2.6, 3.8);
  vec2 f = fract(vFace / bay);
  float open = tall ? step(0.25, f.x) * step(f.x, 0.75) : step(0.24, f.x) * step(f.x, 0.76) * step(0.2, f.y) * step(f.y, 0.8);
  float panel = tall ? step(f.y, 0.3) : 0.0;
  float share = tall ? 0.45 : 0.3;
  vec3 dark = vec3(0.04, 0.055, 0.08);
  vec3 near = mix(diffuseColor.rgb, mix(dark, diffuseColor.rgb * 0.42, panel), open);
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, dark, share * 0.75), near, fine);
  pane = mix(share * 0.6, open * (1.0 - panel), fine);
  shine = pane;
} else if (what == ${GLASS}) {
  float frame = max(step(mod(vFace.x, 1.5), 0.09), step(mod(vFace.y, 4.1), 0.3));
  diffuseColor.rgb *= 1.0 + fine * (frame * 0.8 - 0.07 + (chance(floor(vFace / vec2(1.5, 4.1))) - 0.5) * 0.3);
  pane = 1.0 - frame * fine;
  shine = 1.0;
  metal = 0.7;
} else if (what == ${STEEL}) {
  diffuseColor.rgb *= 1.0 - fine * step(mod(vFace.x, 1.1), 0.09) * 0.22;
  shine = 0.75;
  metal = 0.75;
} else if (what == ${COPPER}) {
  diffuseColor.rgb *= 0.86 + 0.28 * chance(floor(vFace * vec2(1.0, 0.5)));
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, shine);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (what == ${LAMP}) totalEmissiveRadiance += diffuseColor.rgb * (0.12 + 1.6 * night);
if (night > 0.0) {
  totalEmissiveRadiance += vec3(1.0, 0.68, 0.34) * pane * step(0.66, chance(floor(vFace / vec2(2.8, 3.8)))) * night;
  if (what == ${LIT_PIERS}) totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.82, 0.55) * night;
}`)
      ;
    // they stay on the skyline through the haze on a clear day
    shader.fragmentShader = `#define LANDMARK\n${shader.fragmentShader}`;
  };
  m.customProgramCacheKey = () => 'landmarks';
  return m;
}

export class Landmarks {
  constructor(world) {
    this.group = new THREE.Group();
    this.seen = new Set();
    const shared = material();
    for (const site of SITES) {
      const kit = new Kit(site);
      MODELS[site.id](kit);
      const mesh = new THREE.Mesh(kit.geometry(), shared);
      mesh.name = site.id;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      world.addWalls(`landmark:${site.id}`, kit.walls);
    }
  }

  // names each one the first time he comes up to it
  update(at, hud) {
    for (const site of SITES) {
      if (this.seen.has(site.id) || Math.hypot(at.x - site.x, at.z - site.z) > 160) continue;
      this.seen.add(site.id);
      hud.toast(site.name);
    }
  }
}

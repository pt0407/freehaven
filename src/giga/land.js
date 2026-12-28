// The ground of the giga map: how high, how wet and how warm it is anywhere, in
// metres from the East Village. Worked out from a small baked sheet
// (data/giga/land.bin, tools/giga.mjs) and noise, so no land is stored at all.
// No three.js in here: the map workers and the baking tool use it too.

import { LEVEL, outside } from './sights.js';

export const SHEET = { cell: 4, x0: -3260, z0: -780, w: 976, h: 570 };      // kilometres
export const LAYERS = 8;       // sea, lake, base, amp, wet, state, flat, which lake

export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const hash = (i, j, s) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2147483647 - 58);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return h ^ (h >>> 16);
};
export const chance = (i, j, s) => (hash(i, j, s) >>> 0) / 4294967296;
const slope = (h, x, z) => { const a = (h & 255) * 0.02454369; return Math.cos(a) * x + Math.sin(a) * z; };
// smooth noise, about -1 to 1
// the height of the ground at column `c`, row `r` of a square's grid (parts of a cell
// allowed). Each cell is drawn as two flat triangles that meet along the line from
// its far left to its near right corner, so it is measured on those: smoothed between
// four corners it would be a metre out on a hillside, and roads would sink or float
export function lie(heights, grid, c, r) {
  const i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j, k = j * grid + i, b = heights[k + 1], d = heights[k + grid];
  if (u + v <= 1) { const a = heights[k]; return a + (b - a) * u + (d - a) * v; }
  const e = heights[k + grid + 1]; return e + (d - e) * (1 - u) + (b - e) * (1 - v);
}

export function noise(x, z, s = 0) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10);
  const p = slope(hash(i, j, s), u, v), q = slope(hash(i + 1, j, s), u - 1, v), r = slope(hash(i, j + 1, s), u, v - 1), t = slope(hash(i + 1, j + 1, s), u - 1, v - 1);
  return 1.45 * (p + (q - p) * a + (r - p + (p - q - r + t) * a) * b);
}
const ridge = (x, z, s) => { const n = 1 - Math.abs(noise(x, z, s)); return n * n; };

// how far the nearest piece of a set of lines is; they are filed by square
export class Lines {
  constructor(cell) { this.cell = cell; this.at = new Map(); }

  add(ax, az, bx, bz, reach, about) {
    const s = { ax, az, dx: bx - ax, dz: bz - az, about }, c = this.cell;
    s.l2 = s.dx * s.dx + s.dz * s.dz || 1;
    for (let i = Math.floor((Math.min(ax, bx) - reach) / c); i <= Math.floor((Math.max(ax, bx) + reach) / c); i++) {
      for (let j = Math.floor((Math.min(az, bz) - reach) / c); j <= Math.floor((Math.max(az, bz) + reach) / c); j++) {
        const k = i * 65536 + j;
        if (!this.at.has(k)) this.at.set(k, []);
        this.at.get(k).push(s);
      }
    }
  }

  near(x, z) { return this.at.get(Math.floor(x / this.cell) * 65536 + Math.floor(z / this.cell)); }
}

// how far a spot is read from where it lies, so that what was drawn with a ruler
// wanders: the land, and the rivers. The baking tool undoes it where it must be exact
const DRIFT = [0, 0];
export function drift(kx, kz, out) {
  out[0] = noise(kx / 46, kz / 46, 1) * 10 + noise(kx / 11, kz / 11, 2) * 3.2 + noise(kx / 2.7, kz / 2.7, 3) * 0.75;
  out[1] = noise(kx / 46, kz / 46, 5) * 10 + noise(kx / 11, kz / 11, 6) * 3.2 + noise(kx / 2.7, kz / 2.7, 7) * 0.75;
  return out;
}
export function meander(kx, kz, out) {
  out[0] = noise(kx / 13, kz / 13, 41) * 3.4 + noise(kx / 3.6, kz / 3.6, 42) * 1.1;
  out[1] = noise(kx / 13, kz / 13, 43) * 3.4 + noise(kx / 3.6, kz / 3.6, 44) * 1.1;
  return out;
}

const TAPS = [0, 0, 0, 0, 0, 0];
const PAD = 4;              // kilometres to a square of the index of levelled ground
export class Land {
  // `sheet` is the baked Int16Array, LAYERS numbers a cell. `isles` lie off a shore with
  // marsh behind them, `swamps` stand in their own water and `domes` are bare rock
  constructor(sheet, { rivers = [], peaks = [], lakes = [], isles = [], swamps = [], domes = [] } = {}) {
    this.sheet = sheet;
    this.lakes = lakes;
    this.peaks = peaks;
    this.isles = isles; this.swamps = swamps; this.domes = domes;
    this.shore = isles.reduce((b, { a, b: c, half }) => [Math.min(b[0], a[0] - half - 14, c[0] - half - 14), Math.min(b[1], a[1] - 8, c[1] - 8), Math.max(b[2], a[0] + half + 3, c[0] + half + 3), Math.max(b[3], a[1] + 8, c[1] + 8)], [1e9, 1e9, -1e9, -1e9]);
    this.rivers = new Lines(12);
    for (const r of rivers) {
      let run = 0, all = 0;
      for (let i = 1; i < r.pts.length; i++) all += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
      for (let i = 1; i < r.pts.length; i++) {
        const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const wide = (s) => (r.from ? r.from + (r.w - r.from) * (s / all) ** 1.1 : (0.08 + 0.92 * (s / all) ** 1.3) * r.w) / 1000, l0 = r.lake?.[i - 1] || 0, l1 = r.lake?.[i] || 0;
        this.rivers.add(a[0], a[1], b[0], b[1], 7 + Math.max(l0, l1), { r, w0: l0 || wide(run), w1: l1 || wide(run + len), y0: r.y?.[i - 1] ?? 0, y1: r.y?.[i] ?? 0, lake: l0 && l1 ? 1 : 0 });
        run += len;
      }
    }
  }

  // ground levelled for the sights of a city (sights.js)
  level(sights) {
    this.pads = new Map();
    for (const s of sights) {
      const kx = s.x / 1000, kz = s.z / 1000, r = (Math.hypot(s.w, s.d) / 2 + LEVEL + s.ease) / 1000;
      for (let i = Math.floor((kx - r) / PAD); i <= Math.floor((kx + r) / PAD); i++) for (let j = Math.floor((kz - r) / PAD); j <= Math.floor((kz + r) / PAD); j++) { const k = i * 8192 + j; if (!this.pads.has(k)) this.pads.set(k, []); this.pads.get(k).push(s); }
    }
    return this;
  }

  // the sheet at a spot, smoothly: a quadratic spline over nine cells
  #read(kx, kz, out) {
    const { cell, x0, z0, w, h } = SHEET, d = this.sheet;
    const fx = clamp((kx - x0) / cell, 1, w - 2.001), fz = clamp((kz - z0) / cell, 1, h - 2.001);
    const i = Math.round(fx), j = Math.round(fz), u = fx - i, v = fz - j;
    const a = [0.5 * (0.5 - u) ** 2, 0.75 - u * u, 0.5 * (0.5 + u) ** 2], b = [0.5 * (0.5 - v) ** 2, 0.75 - v * v, 0.5 * (0.5 + v) ** 2];
    for (let k = 0; k < 6; k++) out[k] = 0;
    for (let m = 0; m < 3; m++) for (let n = 0; n < 3; n++) {
      const o = ((j + m - 1) * w + i + n - 1) * LAYERS, t = a[n] * b[m];
      out[0] += d[o] * t; out[1] += d[o + 1] * t; out[2] += d[o + 2] * t; out[3] += d[o + 3] * t; out[4] += d[o + 4] * t; out[5] += d[o + 6] * t;
    }
    out.which = d[(j * w + i) * LAYERS + 7];
    return out;
  }

  // everything about a spot. `y` the ground, `water` the level of any water over
  // it (or null), `sea` kilometres inland, `wet` 0 to 1, `amp` how mountainous
  at(x, z, out = {}) {
    const kx = x / 1000, kz = z / 1000;
    // coasts and ranges are only drawn roughly: noise makes them wander. Round New
    // York City, whose shore is surveyed, they keep still
    const free = step(66, 150, Math.max(Math.abs(kx), Math.abs(kz - 4)));
    drift(kx, kz, DRIFT);
    const wx = DRIFT[0] * free + noise(kx / 0.7, kz / 0.7, 4) * 0.12;
    const wz = DRIFT[1] * free + noise(kx / 0.7, kz / 0.7, 8) * 0.12;
    const t = this.#read(kx + wx, kz + wz, TAPS);
    const sea = t[0] / 100, lake = t[1] / 100, base = t[2], amp = Math.max(0, t[3]), flat = clamp(t[5] / 1000, 0, 1);
    out.wet = clamp(t[4] / 1000, 0, 1); out.amp = amp; out.sea = sea; out.flat = flat; out.marsh = 0; out.bare = 0; out.bog = 0;
    const inland = step(0.2, 18, sea), wild = 1 - flat * 0.96;
    let y = mix(3.2 + Math.min(4, Math.max(0, sea) * 5), Math.max(6, base), step(0.4, 26, sea));
    // country that rolls, then hills, then mountains
    y += (noise(kx / 7, kz / 7, 11) * 26 + noise(kx / 2.2, kz / 2.2, 12) * 11 + noise(kx / 0.6, kz / 0.6, 13) * 2.6) * inland * wild * (0.35 + 0.65 * step(20, 200, base + amp));
    if (amp > 4) {
      const a = ridge(kx / 21, kz / 21, 21), b = ridge(kx / 8.3 + 3, kz / 8.3, 22), c = ridge(kx / 3.1, kz / 3.1 + 9, 23), e = ridge(kx / 1.15, kz / 1.15, 24), f = noise(kx / 0.4, kz / 0.4, 25);
      const m = a * 0.42 + a * b * 0.4 + b * c * 0.2 + c * e * 0.09 + f * 0.012;
      y += amp * (m * 1.1 - 0.08) * inland * wild;
    }
    for (const [px, pz, h, r] of this.peaks) {
      const d = Math.hypot(kx - px, kz - pz) / r;
      if (d < 2.4) y = Math.max(y, mix(y, h * (1 - 0.72 * d ** 0.8) * (1 + 0.05 * noise(kx / 1.4, kz / 1.4, 31)) + (ridge(kx / 2, kz / 2, 32) - 0.5) * 160 * d, step(2.4, 0.9, d)));
    }
    for (const [px, pz, r, h] of this.domes) {
      const u = (kx - px) / r, v = (kz - pz) / r; if (Math.abs(u) > 1.6 || Math.abs(v) > 1.6) continue;
      // steep on its north face, and a long back that people walk up from the west
      const d = Math.hypot(u * (u < 0 ? 0.72 : 1), v * (v < 0 ? 1.25 : 1)) + noise(kx / 0.5, kz / 0.5, 33) * 0.05;
      if (d < 1) { y += h * (1 - d * d) ** 0.7; out.bare = step(1, 0.9, d) * step(-0.55, -0.35, noise(kx / 0.17, kz / 0.17, 34) - step(0.75, 1, d) * 0.5); }
    }
    let water = null, river = false, tidal = 0;
    for (const [px, pz, r, level] of this.swamps) {
      if (Math.abs(kx - px) > r * 1.3 || Math.abs(kz - pz) > r * 1.6) continue;
      const k = step(1.04, 0.86, Math.hypot((kx - px) / r, (kz - pz) / r / 1.3) + noise(kx / 6, kz / 6, 35) * 0.16);
      if (!k) continue;
      // cypress islands and open water, never more than knee deep
      y = mix(y, level + 0.32 + noise(kx / 1.7, kz / 1.7, 36) * 0.9 + noise(kx / 0.4, kz / 0.4, 37) * 0.5, k); out.wet = mix(out.wet, 0.98, k);
      if (k > 0.6 && y < level) water = level;
      out.bog = k * step(level + 0.5, level + 0.05, y);
    }
    // rivers run in their valleys
    const near = this.rivers.near(kx, kz);
    if (near) {
      meander(kx, kz, DRIFT);
      const mx = kx + DRIFT[0] * free, mz = kz + DRIFT[1] * free;
      let best = null, far = 1e9, along = 0;
      for (const s of near) {
        const k = clamp(((mx - s.ax) * s.dx + (mz - s.az) * s.dz) / s.l2, 0, 1), d = Math.hypot(mx - s.ax - s.dx * k, mz - s.az - s.dz * k);
        if (d < far) { far = d; best = s; along = k; }
      }
      const { about } = best, level = mix(about.y0, about.y1, along);
      let half = mix(about.w0, about.w1, along) / 2;
      const valley = 1.2 + amp / 260;
      // a drowned valley: coves up every creek, and nothing round it lower than the water
      if (about.lake) { half *= 1 + 0.7 * noise(kx / 1.9, kz / 1.9, 45); const arm = Math.abs(noise(kx / 2.3, kz / 2.3, 46)); if (far > half && far < half + 2.4) half = Math.max(half, far - 0.02 + (0.07 * (1 - (far - half) / 2.4) - arm) * 2.2); y = Math.max(y, mix(level + 0.8, y, step(half + 0.3, half + valley * 2, far))); }
      if (far < half + valley) {
        y = mix(Math.min(y, level + 1.4), y, step(half, half + valley, far));
        // the tide comes up the rivers, and its grass stands along both banks
        if (level < 0.8 && !about.lake && far < half + 0.3) tidal = step(half + 0.3, half + 0.17, far + noise(kx / 0.35, kz / 0.35, 51) * 0.07);
        if (far < half + 0.02) { y = Math.min(y, level - 5 * step(half + 0.02, half * 0.5, far)); water = level; river = true; }
      }
    }
    if (out.lake = lake > -6 && t.which > 0 ? this.lakes[t.which - 1] : null) {
      const level = out.lake.y;
      y = lake > 0 ? level - 0.4 - Math.min(24, lake * 14) : mix(Math.max(level + 0.6, Math.min(y, level + 9)), Math.max(level + 0.6, y), step(0, 6, -lake));
      if (lake > -0.02) water = level;
    }
    if (sea < 0.03) { y = Math.min(y, 1.5 + (sea - 0.03) * 60, 0.4 + sea * 30 - 0.2); if (y < 0) water = 0; y = Math.max(y, -60); }
    if (sea < 0.4 && !river && kx > this.shore[0] && kx < this.shore[2] && kz > this.shore[1] && kz < this.shore[3]) { y = this.#coast(kx, kz, sea, y, out); water = y < 0 ? 0 : null; }
    if (tidal && !river && y > 0 && y < 2 && kx > this.shore[0] && kx < this.shore[2] && kz > this.shore[1] && kz < this.shore[3]) out.marsh = Math.max(out.marsh, tidal * step(2, 1.75, y));
    const pads = this.pads?.get(Math.floor(kx / PAD) * 8192 + Math.floor(kz / PAD));
    if (pads) for (const s of pads) { const d = outside(s, x, z) - LEVEL; if (d < s.ease) { y = mix(s.y, y, step(0, s.ease, d)); if (d < 0) { water = null; out.marsh = out.bog = out.bare = 0; } } }
    out.y = y; out.water = water != null && y < water ? water : null;
    return out;
  }

  // a shore with islands before it: beach and dunes to seaward, and between them and
  // the mainland grass that the tide floods, cut by winding creeks
  #coast(kx, kz, sea, y, out) {
    let edge = 1e9, front = false, behind = false;
    for (const { a, b, half } of this.isles) {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), t = ((kx - a[0]) * dx + (kz - a[1]) * dz) / (l * l), k = clamp(t, 0, 1), d = Math.hypot(kx - a[0] - dx * k, kz - a[1] - dz * k);
      // to the left, going south, is the open sea
      const out1 = ((kx - a[0]) * dz - (kz - a[1]) * dx) / l > 0, e = d - half * (0.86 + 0.28 * noise(kx / 1.4, kz / 1.4, 47));
      if (e < edge) { edge = e; front = out1; }
      if (!out1 && d < 13 && t * l > -0.6 && (t - 1) * l < 0.6) behind = true;
    }
    if (edge < 0) {
      const inland = -edge; out.sea = front ? inland : inland + 0.75; out.amp = 0; out.wet = 0.8;
      return Math.min(front ? 0.1 + inland * 11 : 0.5 + inland * 16, 4.4 + noise(kx / 0.5, kz / 0.5, 50) * 1.6 * step(0.3, 0.9, inland));
    }
    if (sea < 0.02 && (behind || sea > -0.7)) {
      const creek = Math.min(Math.abs(noise(kx / 1.9, kz / 1.9, 48)) * 1.9, Math.abs(noise(kx / 0.62, kz / 0.62, 49)) * 0.62 + 0.012), wide = step(0.075, 0.03, creek);
      out.marsh = 1 - wide;
      return mix(0.5 + noise(kx / 0.2, kz / 0.2, 38) * 0.12, -2.4, wide);
    }
    return sea < 0.03 ? Math.max(y, -0.15 - edge * 5) : y;
  }

  height(x, z) { return this.at(x, z, SCRATCH).y; }

  // which state, by its place in the atlas; borders wander a little
  state(x, z) {
    const { cell, x0, z0, w, h } = SHEET, kx = x / 1000, kz = z / 1000;
    const i = clamp(Math.round((kx + noise(kx / 30, kz / 30, 51) * 6 - x0) / cell), 0, w - 1), j = clamp(Math.round((kz + noise(kx / 30, kz / 30, 52) * 6 - z0) / cell), 0, h - 1);
    return this.sheet[(j * w + i) * LAYERS + 5];
  }
}
const SCRATCH = {};

// how warm, 0 the far north to 1 the Keys, colder with height
export const warmth = (z, y) => clamp((z / 1000 + 900) / 2200, 0, 1) - Math.max(0, y) / 6800;

// how red the earth is: a belt along the foot of the southern mountains
export function clay(kx, kz) {
  if (kx < -860 || kx > -330 || kz < 560 || kz > 830) return 0;
  const u = (kx + 640) / 100, mid = 712 - u * 24 - u * u * 3 + noise(kx / 40, kz / 40, 67) * 10, d = Math.abs(kz - mid);
  return step(64, 42, d) * step(-860, -800, kx) * step(-330, -400, kx);
}
// the colour of the ground with nothing built on it, 0 to 255
export function ground(x, z, a, steep, out = []) {
  const kx = x / 1000, kz = z / 1000, warm = warmth(z, a.y), rough = noise(kx / 1.1, kz / 1.1, 61) * 0.5 + noise(kx / 0.23, kz / 0.23, 62) * 0.3 + noise(kx / 0.06, kz / 0.06, 63) * 0.2;
  const wet = clamp(a.wet + rough * 0.16, 0, 1), dry = 1 - step(0.3, 0.52, wet);
  // grass by how wet it is, straw and then red desert as it dries
  let r = mix(74, 96, 1 - wet), g = mix(92, 104, 1 - wet), b = mix(48, 56, 1 - wet);
  r = mix(r, 164, dry); g = mix(g, 142, dry); b = mix(b, 98, dry);
  const red = step(0.24, 0.1, wet) * step(0.42, 0.62, warm + a.y / 6800);
  r = mix(r, 178, red); g = mix(g, 118, red); b = mix(b, 82, red);
  // fields, each its own shade, where it is flat enough to plough
  const farm = step(0.3, 0.45, wet) * step(90, 20, a.amp) * step(3, 9, a.sea) * (1 - a.flat);
  if (farm > 0) {
    const i = Math.floor(kx / 0.42), j = Math.floor(kz / 0.42), one = chance(i, j, 71), two = chance(i, j, 72);
    const f = farm * step(0.42, 0.5, one + noise(kx / 9, kz / 9, 73) * 0.4);
    r = mix(r, 92 + two * 78, f * 0.8); g = mix(g, 98 + two * 38, f * 0.8); b = mix(b, 50 + two * 26, f * 0.8);
  }
  // red clay: the soil of the southern Piedmont, wherever the grass has worn off
  const red2 = clay(kx, kz);
  if (red2 > 0) { const worn = red2 * step(0.3, 0.75, noise(kx / 0.31, kz / 0.31, 64) * 0.7 + noise(kx / 0.08, kz / 0.08, 65) * 0.5 + farm * 0.18 + steep * 0.5) * 0.8 * (1 - a.flat * 0.5); r = mix(r, 156, worn); g = mix(g, 84, worn); b = mix(b, 52, worn); }
  if (a.marsh > 0) { const gold = 0.5 + 0.5 * noise(kx / 0.7, kz / 0.7, 66); r = mix(r, mix(104, 148, gold), a.marsh); g = mix(g, mix(116, 134, gold), a.marsh); b = mix(b, mix(56, 70, gold), a.marsh); const mud = step(0.02, 0.2, a.marsh) * step(0.85, 0.5, a.marsh); r = mix(r, 92, mud); g = mix(g, 80, mud); b = mix(b, 60, mud); }
  // black peat under a swamp's water and along the edge of it
  if (a.bog > 0) { r = mix(r, 30, a.bog); g = mix(g, 25, a.bog); b = mix(b, 16, a.bog); }
  if (a.bare > 0) { r = mix(r, 146 + rough * 18, a.bare); g = mix(g, 142 + rough * 18, a.bare); b = mix(b, 136 + rough * 18, a.bare); }
  const rock = step(0.42, 0.8, steep + rough * 0.12) * (0.4 + 0.6 * step(150, 900, a.amp));
  const stone = red > 0.4 ? [156, 98, 70] : [116, 110, 102];
  r = mix(r, stone[0], rock); g = mix(g, stone[1], rock); b = mix(b, stone[2], rock);
  const snow = step(0.08, -0.06, warm + rough * 0.07) * (1 - rock * 0.6);
  r = mix(r, 232, snow); g = mix(g, 236, snow); b = mix(b, 242, snow);
  // a beach, wider where it is warm
  const sand = a.sea < 1 && a.water == null ? step(5.2, 3.4, a.y) * step(0.7, 0.2, a.sea) * (1 - Math.min(1, a.marsh * 7)) : 0;
  r = mix(r, 201, sand); g = mix(g, 184, sand); b = mix(b, 148, sand);
  const k = 1 + rough * 0.12;
  out[0] = r * k; out[1] = g * k; out[2] = b * k;
  return out;
}
// how thick the woods are, 0 to 1
export function woods(x, z, a, steep) {
  const kx = x / 1000, kz = z / 1000, warm = warmth(z, a.y);
  if (a.water != null || a.y < 2.5 || warm < 0.03 || a.marsh > 0.3) return 0;
  const patch = noise(kx / 3.4, kz / 3.4, 81) * 0.55 + noise(kx / 0.8, kz / 0.8, 82) * 0.35;
  return clamp(step(0.36, 0.72, a.wet + patch * 0.32 + a.amp / 2600) * (0.35 + 0.65 * step(-0.35, 0.25, patch + a.amp / 700)), 0, 1) * step(0.95, 0.7, steep) * step(0.03, 0.09, warm) * (1 - a.flat * 0.8) * (1 - (a.bare || 0));
}

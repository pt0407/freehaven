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

// how clear and green the sea is: over the sand of the far south, and off the panhandle. In metres
export const tropic = (x, z) => (x > -1000000 && x < -250000 ? Math.max(step(1070000, 1240000, z), 0.85 * step(-625000, -690000, x) * step(905000, 935000, z)) : 0);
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

// lines with the ground on their right: how many kilometres on that side of the nearest one a
// spot is, less than nothing on the other. For a shore, or the edge of a piece of country
export class Rings {
  constructor(lists, reach = 7) {
    this.lines = new Lines(6); this.closed = lists.filter((l) => l.closed).map((l) => l.pts); this.whole = new Map();
    for (const { pts, closed } of lists) {
      const n = pts.length, m = closed ? n : n - 1, face = (i) => { const a = pts[(i + n) % n], b = pts[(i + 1 + n) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(a[1] - b[1]) / l, (b[0] - a[0]) / l]; };
      for (let i = 0; i < m; i++) { const a = pts[i], b = pts[(i + 1) % n], f = face(i), p = closed || i ? face(i - 1) : f, q = closed || i < m - 1 ? face(i + 1) : f; this.lines.add(a[0], a[1], b[0], b[1], reach, [f, [f[0] + p[0], f[1] + p[1]], [f[0] + q[0], f[1] + q[1]]]); }
    }
  }

  // null where none is near
  at(x, z) {
    const near = this.lines.near(x, z); if (!near) return null;
    let far = 1e9, side = 1;
    for (const s of near) { const k = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2, 0, 1), u = x - s.ax - s.dx * k, v = z - s.az - s.dz * k, d = u * u + v * v; if (d < far) { far = d; const f = s.about[k === 0 ? 1 : k === 1 ? 2 : 0]; side = u * f[0] + v * f[1] < 0 ? -1 : 1; } }
    return Math.sqrt(far) * side;
  }

  // the same for closed ones, and 99 deep inside
  within(x, z) {
    const d = this.at(x, z); if (d != null) return d;
    const k = Math.floor(x / 6) * 65536 + Math.floor(z / 6); let v = this.whole.get(k);
    if (v == null) { v = -99; for (const ring of this.closed) { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if ((az > z) !== (bz > z) && x < ax + ((z - az) / (bz - az)) * (bx - ax)) hit = !hit; } if (hit) v = 99; } this.whole.set(k, v); }
    return v;
  }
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
  // marsh behind them (or a `bay`, or they are a `key`: coral, no higher than a man), `swamps`
  // stand in their own water and `domes` are bare rock. `shores` are drawn to the metre where
  // the sheet is too coarse, `glades` a plain of sawgrass under a hand of water: [ring, its
  // level at the top and the bottom], and `ponds` small round lakes: x, z, radius, level
  constructor(sheet, { rivers = [], peaks = [], lakes = [], isles = [], swamps = [], domes = [], shores = [], glades = null, ponds = [] } = {}) {
    this.sheet = sheet;
    this.lakes = lakes;
    this.peaks = peaks;
    this.isles = isles; this.swamps = swamps; this.domes = domes;
    this.near = new Map(); for (const i of isles) { const reach = i.half ? i.half + 14 : i.reach, { a, b } = i, c = 6; for (let m = Math.floor((Math.min(a[0], b[0]) - reach) / c); m <= Math.floor((Math.max(a[0], b[0]) + reach) / c); m++) for (let n = Math.floor((Math.min(a[1], b[1]) - reach) / c); n <= Math.floor((Math.max(a[1], b[1]) + reach) / c); n++) { const k = m * 65536 + n; if (!this.near.has(k)) this.near.set(k, []); this.near.get(k).push(i); } }
    this.shores = shores.length ? new Rings(shores, 7.5) : null;
    this.glades = glades && { ring: new Rings([{ pts: glades.ring, closed: true }], 3), top: Math.min(...glades.ring.map((p) => p[1])), foot: Math.max(...glades.ring.map((p) => p[1])), level: glades.level };
    this.pools = new Map(); for (const p of ponds) for (let i = Math.floor((p[0] - p[2] - 0.6) / PAD); i <= Math.floor((p[0] + p[2] + 0.6) / PAD); i++) for (let j = Math.floor((p[1] - p[2] - 0.6) / PAD); j <= Math.floor((p[1] + p[2] + 0.6) / PAD); j++) { const k = i * 8192 + j; if (!this.pools.has(k)) this.pools.set(k, []); this.pools.get(k).push(p); }
    this.rivers = new Lines(12);
    for (const r of rivers) {
      let run = 0, all = 0;
      for (let i = 1; i < r.pts.length; i++) all += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
      for (let i = 1; i < r.pts.length; i++) {
        const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const wide = (s) => (r.from ? r.from + (r.w - r.from) * (s / all) ** 1.1 : (0.08 + 0.92 * (s / all) ** 1.3) * r.w) / 1000, l0 = r.lake?.[i - 1] || 0, l1 = r.lake?.[i] || 0, m0 = r.wide?.[i - 1], m1 = r.wide?.[i];
        this.rivers.add(a[0], a[1], b[0], b[1], 7 + Math.max(l0, l1, m0 || 0, m1 || 0), { r, w0: l0 || m0 || wide(run), w1: l1 || m1 || wide(run + len), y0: r.y?.[i - 1] ?? 0, y1: r.y?.[i] ?? 0, lake: l0 && l1 ? 1 : 0 });
        run += len;
      }
    }
  }

  // ground levelled for the sights of a city (sights.js)
  level(sights) {
    this.pads = new Map();
    for (const s of sights) {
      if (s.sea) continue; const kx = s.x / 1000, kz = s.z / 1000, r = (Math.hypot(s.w, s.d) / 2 + LEVEL + s.ease) / 1000;
      if (!s.over) for (const [k, list] of this.pools) if (list.some((p) => Math.hypot(p[0] - kx, p[1] - kz) < p[2] + r)) this.pools.set(k, list.filter((p) => Math.hypot(p[0] - kx, p[1] - kz) >= p[2] + r));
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
    let sea = t[0] / 100; const lake = t[1] / 100, base = t[2], amp = Math.max(0, t[3]), calm = clamp(-t[3] / 1000, 0, 1), flat = clamp(t[5] / 1000, 0, 1);
    out.wet = clamp(t[4] / 1000, 0, 1); out.amp = amp; out.sea = sea; out.flat = flat; out.marsh = 0; out.bare = 0; out.bog = 0; out.grove = 0; out.wood = 0;
    const exact = this.shores?.at(kx + noise(kx / 2.6, kz / 2.6, 71) * 0.24 + noise(kx / 0.5, kz / 0.5, 72) * 0.05, kz + noise(kx / 2.6, kz / 2.6, 73) * 0.24 + noise(kx / 0.5, kz / 0.5, 74) * 0.05); if (exact != null) { sea = mix(sea, exact, step(7, 4.5, Math.abs(exact))); out.sea = sea; }
    const inland = step(0.2, 18, sea), wild = 1 - flat * 0.96;
    let y = mix(3.2 + Math.min(4, Math.max(0, sea) * 5), Math.max(6 - 3.4 * calm, base), step(0.4, 26, sea));
    // country that rolls, then hills, then mountains
    y += (noise(kx / 7, kz / 7, 11) * 26 + noise(kx / 2.2, kz / 2.2, 12) * 11 + noise(kx / 0.6, kz / 0.6, 13) * 2.6) * inland * wild * (0.35 + 0.65 * step(20, 200, base + amp)) * (1 - 0.93 * calm);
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
    if (this.glades) {
      const g = this.glades, k = step(-0.7, 0.7, g.ring.within(kx + noise(kx / 3.4, kz / 3.4, 75) * 1.3, kz + noise(kx / 3.4, kz / 3.4, 76) * 1.3));
      // a river fifty miles wide and up to the knee: ridges of sawgrass and sloughs of open
      // water, drawn out the way it flows, and islands of trees shaped like drops
      if (k) {
        const level = mix(g.level[0], g.level[1], clamp((kz - g.top) / (g.foot - g.top), 0, 1)), slough = step(0.2, 0.36, noise(kx / 0.3, kz / 1.15, 77) + 0.3 * noise(kx / 0.09, kz / 0.3, 78)), isle = Math.max(step(0.3, 0.44, noise(kx / 0.42, kz / 0.95, 79) + 0.22 * noise(kx / 0.12, kz / 0.16, 80)), step(0.5, 0.6, noise(kx / 0.11, kz / 0.2, 83)));
        y = mix(y, level + 0.1 - 0.7 * slough * (1 - isle) + 0.95 * isle, k); out.wet = mix(out.wet, 0.97, k);
        out.grove = k * isle; out.marsh = k * (1 - isle) * (1 - slough); if (k > 0.5 && y < level) water = level;
      }
    }
    const pools = this.pools.size ? this.pools.get(Math.floor(kx / PAD) * 8192 + Math.floor(kz / PAD)) : null;
    if (pools) for (const [px, pz, r, level] of pools) { const d = Math.hypot(kx - px, kz - pz) - r * (1 + 0.24 * noise(kx / r / 0.9, kz / r / 0.9, 83)); if (d < 0.32) { y = d < 0 ? level - 0.35 - Math.min(5, -d * 26) : mix(level + 0.3, y, step(-0.02, 0.32, d)); if (d < 0) { water = level; river = true; } } }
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
        y = mix(Math.min(y, level + (about.r.bank || 1.4)), y, step(half, half + valley, far));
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
    const isles = sea < 3.2 ? this.near.get(Math.floor(kx / 6) * 65536 + Math.floor(kz / 6)) : null;
    if (isles && !river) { const mud = isles.some((i) => i.sort === 'mangrove'), salty = isles.some((i) => !i.sort); if (sea < 0.4 || mud || !salty) { y = this.#coast(kx, kz, sea, y, out, isles, exact == null); if (y < 0) water = 0; else if (sea < 0.4 || water === 0) water = null; } }
    if (tidal && !river && y > 0 && y < 2 && isles) out.marsh = Math.max(out.marsh, tidal * step(2, 1.75, y));
    const pads = this.pads?.get(Math.floor(kx / PAD) * 8192 + Math.floor(kz / PAD));
    if (pads) for (const s of pads) { const d = outside(s, x, z) - LEVEL; if (d < s.ease) { y = mix(s.y, y, step(0, s.ease, d)); if (d < 0) { water = null; out.marsh = out.bog = out.bare = 0; } } }
    out.y = y; out.water = water != null && y < water ? water : null;
    return out;
  }

  // a shore with islands before it: beach and dunes to seaward, and between them and
  // the mainland grass that the tide floods, cut by winding creeks
  #coast(kx, kz, sea, y, out, isles, rough) {
    let edge = 1e9, front = false, behind = 0, key = false, swamp = 0, salt = false, floor = -60;
    for (const { a, b, half, sort, reach } of isles) {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), t = ((kx - a[0]) * dx + (kz - a[1]) * dz) / (l * l), k = clamp(t, 0, 1), d = Math.hypot(kx - a[0] - dx * k, kz - a[1] - dz * k);
      // a shore that is grass or mangrove, with no islands before it
      if (!half) { if (sort === 'mangrove') swamp = Math.max(swamp, step(reach, reach * 0.7, d)); else if (d < reach && !behind && sea > -1.1 - 0.9 * noise(kx / 2.7, kz / 2.7, 55)) behind = 1; floor = Math.max(floor, -1.6 - 9 * step(reach * 0.6, reach, d) + Math.min(0, sea + 1.5) * 1.6 - 50 * step(reach, reach * 1.6, d)); continue; }
      if (!sort) salt = true;
      // to the left, going south, is the open sea
      const wide = ((kx - a[0]) * dz - (kz - a[1]) * dx) / l, out1 = wide > 0, e = d - half * (0.86 + 0.28 * noise(kx / 1.4, kz / 1.4, 47));
      if (e < edge) { edge = e; front = out1; key = sort === 'key'; }
      // a lagoon over sand and turtle grass behind it, nowhere deeper than a house; to seaward it shelves
      if (sort) floor = Math.max(floor, mix(-2.6 - noise(kx / 0.9, kz / 0.9, 54) * 1.1 - 58 * step(8.5, 13.5, d), -0.15 - Math.max(0, e) * (sort === 'key' ? 2.2 : 5), step(-0.7, 0.9, wide))); else if (!out1 && d < 13 && t * l > -0.6 && (t - 1) * l < 0.6) behind = 1;
    }
    if (edge < 0) {
      const inland = -edge; out.sea = front && !key ? inland : inland + 0.75; out.amp = 0; out.wet = 0.8;
      if (key) { const wild = noise(kx / 0.6, kz / 0.6, 52); out.grove = step(0.16, 0.07, inland) * step(-0.15, 0.1, wild); out.wood = step(0.1, 0.24, inland) * (0.25 + 0.6 * step(-0.3, 0.2, noise(kx / 0.33, kz / 0.33, 56))); return Math.min(0.35 + inland * 13, 2.7 + noise(kx / 0.7, kz / 0.7, 50) * 0.8 * step(0.2, 0.7, inland)); }
      return Math.min(front ? 0.1 + inland * 11 : 0.5 + inland * 16, 4.4 + noise(kx / 0.5, kz / 0.5, 50) * 1.6 * step(0.3, 0.9, inland));
    }
    // mangroves on their roots, cut up by creeks, and out from the shore in ten thousand islands
    if (swamp && sea > -4) {
      const creek = Math.min(Math.abs(noise(kx / 1.7, kz / 1.7, 48)) * 1.7, Math.abs(noise(kx / 0.5, kz / 0.5, 49)) * 0.5 + 0.03), wide = step(0.1, 0.045, creek), land = step(-0.1, 0.12, sea + noise(kx / 1.1, kz / 1.1, 53) * 2.4 * step(0.4, -0.2, sea) - 0.9 * step(-1, -4, sea)), k = swamp * step(3.1, 2.3, sea) * land * (1 - wide);
      if (sea > 0.4) { const low = mix(y, mix(0.45, -1.7, wide), swamp * step(3.1, 2.3, sea)); if (k > 0.3) { out.grove = k; out.marsh = 0; } return low; }
      if (k > 0.3) { out.grove = k; return 0.45 + noise(kx / 0.2, kz / 0.2, 38) * 0.1; }
      return Math.max(Math.min(y, -0.5), -2.4 - noise(kx / 0.8, kz / 0.8, 54) * 0.8);
    }
    if (behind === 1 && sea < 0.02 || (sea < 0.02 && sea > -0.7 && !behind && salt && rough)) {
      const creek = Math.min(Math.abs(noise(kx / 1.9, kz / 1.9, 48)) * 1.9, Math.abs(noise(kx / 0.62, kz / 0.62, 49)) * 0.62 + 0.012), wide = step(0.075, 0.03, creek);
      out.marsh = 1 - wide;
      return mix(0.5 + noise(kx / 0.2, kz / 0.2, 38) * 0.12, -2.4, wide);
    }
    if (floor > -60) { if (sea > 0) out.sea = Math.max(sea, mix(0.75, sea, step(7, 9, edge))); return sea < 0.03 ? Math.max(y, floor) : y; }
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
  if (a.grove > 0.3 && a.y > 0.1) return clamp(a.grove * 1.1, 0, 1);
  if (a.wood > 0.05 && a.water == null) return clamp(a.wood, 0, 1) * (1 - a.flat * 0.8) * (1 - (a.bare || 0));      // the low woods of a coral island
  if (a.water != null || a.y < (z > 1e6 && x > -1e6 && x < -3e5 ? 1.5 : 2.5) || warm < 0.03 || a.marsh > 0.3) return 0;
  const patch = noise(kx / 3.4, kz / 3.4, 81) * 0.55 + noise(kx / 0.8, kz / 0.8, 82) * 0.35;
  return clamp(step(0.36, 0.72, a.wet + patch * 0.32 + a.amp / 2600) * (0.35 + 0.65 * step(-0.35, 0.25, patch + a.amp / 700)), 0, 1) * step(0.95, 0.7, steep) * step(0.03, 0.09, warm) * (1 - a.flat * 0.8) * (1 - (a.bare || 0));
}

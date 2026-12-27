// The ground of the giga map: how high, how wet and how warm it is anywhere, in
// metres from the East Village. Worked out from a small baked sheet
// (data/giga/land.bin, tools/giga.mjs) and noise, so no land is stored at all.
// No three.js in here: the map workers and the baking tool use it too.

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

const TAPS = [0, 0, 0, 0, 0, 0];
export class Land {
  // `sheet` is the baked Int16Array, LAYERS numbers a cell
  constructor(sheet, { rivers = [], peaks = [], lakes = [] } = {}) {
    this.sheet = sheet;
    this.lakes = lakes;
    this.peaks = peaks;
    this.rivers = new Lines(12);
    for (const r of rivers) {
      let run = 0, all = 0;
      for (let i = 1; i < r.pts.length; i++) all += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
      for (let i = 1; i < r.pts.length; i++) {
        const [a, b] = [r.pts[i - 1], r.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const wide = (s) => (0.08 + 0.92 * (s / all) ** 1.3) * r.w / 1000;
        this.rivers.add(a[0], a[1], b[0], b[1], 7, { r, w0: wide(run), w1: wide(run + len), y0: r.y?.[i - 1] ?? 0, y1: r.y?.[i] ?? 0 });
        run += len;
      }
    }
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
    const wx = (noise(kx / 46, kz / 46, 1) * 10 + noise(kx / 11, kz / 11, 2) * 3.2 + noise(kx / 2.7, kz / 2.7, 3) * 0.75) * free + noise(kx / 0.7, kz / 0.7, 4) * 0.12;
    const wz = (noise(kx / 46, kz / 46, 5) * 10 + noise(kx / 11, kz / 11, 6) * 3.2 + noise(kx / 2.7, kz / 2.7, 7) * 0.75) * free + noise(kx / 0.7, kz / 0.7, 8) * 0.12;
    const t = this.#read(kx + wx, kz + wz, TAPS);
    const sea = t[0] / 100, lake = t[1] / 100, base = t[2], amp = Math.max(0, t[3]), flat = clamp(t[5] / 1000, 0, 1);
    out.wet = clamp(t[4] / 1000, 0, 1); out.amp = amp; out.sea = sea; out.flat = flat;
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
    let water = null;
    // rivers run in their valleys
    const near = this.rivers.near(kx, kz);
    if (near) {
      const mx = kx + (noise(kx / 13, kz / 13, 41) * 3.4 + noise(kx / 3.6, kz / 3.6, 42) * 1.1) * free, mz = kz + (noise(kx / 13, kz / 13, 43) * 3.4 + noise(kx / 3.6, kz / 3.6, 44) * 1.1) * free;
      let best = null, far = 1e9, along = 0;
      for (const s of near) {
        const k = clamp(((mx - s.ax) * s.dx + (mz - s.az) * s.dz) / s.l2, 0, 1), d = Math.hypot(mx - s.ax - s.dx * k, mz - s.az - s.dz * k);
        if (d < far) { far = d; best = s; along = k; }
      }
      const { about } = best, half = mix(about.w0, about.w1, along) / 2, level = mix(about.y0, about.y1, along);
      const valley = 1.2 + amp / 260;
      if (far < half + valley) {
        y = mix(Math.min(y, level + 1.4), y, step(half, half + valley, far));
        if (far < half + 0.02) { y = Math.min(y, level - 5 * step(half + 0.02, half * 0.5, far)); water = level; }
      }
    }
    if (out.lake = lake > -6 && t.which > 0 ? this.lakes[t.which - 1] : null) {
      const level = out.lake.y;
      y = lake > 0 ? level - 0.4 - Math.min(24, lake * 14) : mix(Math.max(level + 0.6, Math.min(y, level + 9)), Math.max(level + 0.6, y), step(0, 6, -lake));
      if (lake > -0.02) water = level;
    }
    if (sea < 0.03) { y = Math.min(y, 1.5 + (sea - 0.03) * 60, 0.4 + sea * 30 - 0.2); if (y < 0) water = 0; y = Math.max(y, -60); }
    out.y = y; out.water = water != null && y < water ? water : null;
    return out;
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
  const rock = step(0.42, 0.8, steep + rough * 0.12) * (0.4 + 0.6 * step(150, 900, a.amp));
  const stone = red > 0.4 ? [156, 98, 70] : [116, 110, 102];
  r = mix(r, stone[0], rock); g = mix(g, stone[1], rock); b = mix(b, stone[2], rock);
  const snow = step(0.08, -0.06, warm + rough * 0.07) * (1 - rock * 0.6);
  r = mix(r, 232, snow); g = mix(g, 236, snow); b = mix(b, 242, snow);
  // a beach, wider where it is warm
  const sand = a.sea < 1 && a.water == null ? step(5.2, 3.4, a.y) * step(0.7, 0.2, a.sea) : 0;
  r = mix(r, 201, sand); g = mix(g, 184, sand); b = mix(b, 148, sand);
  const k = 1 + rough * 0.12;
  out[0] = r * k; out[1] = g * k; out[2] = b * k;
  return out;
}
// how thick the woods are, 0 to 1
export function woods(x, z, a, steep) {
  const kx = x / 1000, kz = z / 1000, warm = warmth(z, a.y);
  if (a.water != null || a.y < 2.5 || warm < 0.03) return 0;
  const patch = noise(kx / 3.4, kz / 3.4, 81) * 0.55 + noise(kx / 0.8, kz / 0.8, 82) * 0.35;
  return clamp(step(0.36, 0.72, a.wet + patch * 0.32 + a.amp / 2600) * (0.35 + 0.65 * step(-0.35, 0.25, patch + a.amp / 700)), 0, 1) * step(0.95, 0.7, steep) * step(0.03, 0.09, warm) * (1 - a.flat * 0.8);
}

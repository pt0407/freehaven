// Where an interstate goes through a town it stands on columns, and the streets
// go under it. tools/giga-decks.mjs works out how high it stands all along and
// bakes data/giga/decks.bin; exits there are ramps down to an avenue.
// No three.js in here: the map workers use it.
import { step, mix, clamp } from './land.js';
import { beside, SIDE } from './junctions.js';

export const RISE = 6.6, EDGE = 15.1;            // above the ground, and from the middle to the edge of the deck
export const OUT = 20.4;                         // the middle of a ramp once it runs beside the deck
export const START = 250, SPLIT = 172, FLAT = 36;     // metres before the avenue: it leaves the deck, starts down, and is down
const STEP = 22, LANE = 11.6;

// how many pieces a length of the fine line is cut into
const cuts = (a, b) => Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));

// the way a line runs at each of its points, as `beside` has it: [right x, right z]
function rights(pts, first, last) {
  const moved = beside(pts, 1), out = pts.map((p, i) => [moved[i][0] - p[0], moved[i][1] - p[1]]);
  if (first) out[0] = [-first[1], first[0]]; if (last) out[out.length - 1] = [-last[1], last[0]];
  return out;
}

// the stations along one length of an interstate. `first` and `last`: its heading at its own marks
export function stations(pts, first, last) {
  const n = rights(pts, first, last), out = []; let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), q = cuts(a, b);
    for (let k = i > 1 ? 1 : 0; k <= q; k++) { const t = k / q; out.push({ x: mix(a[0], b[0], t), z: mix(a[1], b[1], t), nx: mix(n[i - 1][0], n[i][0], t), nz: mix(n[i - 1][1], n[i][1], t), s: s + l * t, part: i - 1 + t }); }
    s += l;
  }
  return out;
}

// which way a road is heading at its mark `k`: the same from both sides of it
export function headed(road, k) {
  const f = road.flat, n = f.length / 2, p = Math.max(0, k - 1) * 2, q = Math.min(n - 1, k + 1) * 2, dx = f[q] - f[p], dz = f[q + 1] - f[p + 1], l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

export class Decks {
  // [road, length, how many stations, then for each its height in cm * 256 + how far up it is, or -1]
  constructor(list = new Int32Array(0), spans = []) {
    this.spans = spans;                   // the great bridges
    this.of = new Map();
    for (let i = 0; i < list.length;) { const n = list[i + 2]; this.of.set(list[i] * 4096 + list[i + 1], list.subarray(i + 3, i + 3 + n)); i += 3 + n; }
  }

  // the stations of one length of road with their heights, or null where it lies on the ground
  line({ road, i, pts }) {
    const had = !road.kind && this.of.get(road.id * 4096 + i); if (!had) return null;
    const out = stations(pts, headed(road, i), headed(road, i + 1));
    out.forEach((p, k) => { const v = had[k]; p.up = v > 0 ? (v % 256) / 255 : 0; p.y = v > 0 ? Math.floor(v / 256) / 100 : null; });
    return out;
  }
}

// how far up the road is (0 to 1) at the spot of a deck's line nearest to (x, z)
export function upAt(line, x, z) {
  let best = 1e18, up = 0, y = null;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1], b = line[k], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
    if (d < best) { best = d; up = mix(a.up, b.up, t); y = a.y == null || b.y == null ? a.y ?? b.y : mix(a.y, b.y, t); }
  }
  return { up, y, off: Math.sqrt(best) };
}

// where a deck starts and stops: spots on its line
export function edges(line) {
  const out = [];
  for (let k = 1; k < line.length; k++) if ((line[k].y == null) !== (line[k - 1].y == null)) { const p = line[k].y == null ? line[k - 1] : line[k]; out.push([p.x, p.z]); }
  return out;
}
// is the middle of this bit of road on one
export function aloft(line, x, z) {
  let best = 1e18, on = false;
  for (let k = 1; k < line.length; k++) { const a = line[k - 1], b = line[k], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2; if (d < best) { best = d; on = a.y != null && b.y != null; } }
  return on;
}

// a baked exit in a town: [x, z, interstate, lesser road or -1, fx, fz, gx, gz, y, end on the right, end on the left, number, avenue, place, mark]
export const readDown = ([x, z, big, small, fx, fz, gx, gz, y, right, left, no, name, place, mark], id) => ({ id: `d${id}`, x, z, big, small, down: true, fx, fz, gx, gz, y, right, left, no, name, ends: [name, place], place, mark, ramps: null });

// how far down a ramp is, `u` metres from the avenue: 0 level with the deck, 1 on the ground
export const drop = (u) => { const t = clamp((SPLIT - u) / (SPLIT - FLAT), 0, 1), e = 0.16; return t < e ? t * t / (2 * e * (1 - e)) : t > 1 - e ? 1 - (1 - t) * (1 - t) / (2 * e * (1 - e)) : (t - e / 2) / (1 - e); };

// its four ramps, as junctions.js gives them for a bridge, each with `u` and the
// stations it is built from. `side`: which end of the avenue
export function downs(j, towns) {
  if (j.ramps) return j.ramps;
  const r = towns.roads[j.big], i = Math.floor(j.mark), n = r.flat.length / 2; let a = i, b = i + 1;
  for (let run = 0; a > 0 && run < START + 330; a--) run += Math.hypot(r.flat[a * 2] - r.flat[a * 2 - 2], r.flat[a * 2 + 1] - r.flat[a * 2 - 1]);
  for (let run = 0; b < n - 1 && run < START + 330; b++) run += Math.hypot(r.flat[b * 2 + 2] - r.flat[b * 2], r.flat[b * 2 + 3] - r.flat[b * 2 + 1]);
  const pts = towns.line(r, a, b), right = rights(pts), len = [0]; for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const at = (s) => { let k = 1; while (k < pts.length - 1 && len[k] < s) k++; const t = clamp((s - len[k - 1]) / (len[k] - len[k - 1] || 1), 0, 1), p = pts[k - 1], q = pts[k], l = len[k] - len[k - 1] || 1; return { x: mix(p[0], q[0], t), z: mix(p[1], q[1], t), nx: mix(right[k - 1][0], right[k][0], t), nz: mix(right[k - 1][1], right[k][1], t), tx: (q[0] - p[0]) / l, tz: (q[1] - p[1]) / l }; };
  const onto = ([x, z]) => { let best = 1e18, s = 0; for (let k = 1; k < pts.length; k++) { const [px, pz] = pts[k - 1], dx = pts[k][0] - px, dz = pts[k][1] - pz, t = clamp(((x - px) * dx + (z - pz) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(x - px - dx * t, z - pz - dz * t); if (d < best) { best = d; s = len[k - 1] + (len[k] - len[k - 1]) * t; } } return { s, off: best }; };
  const out = []; j.spots = [];
  for (const way of [1, -1]) {
    const end = way > 0 ? j.right : j.left, { s: st, off } = onto(end);
    for (const leave of [true, false]) {
      // measured from the avenue: against the way it is driven for the way off
      const dir = leave ? -way : way, us = [...new Set([START, 235, 220, 205, 190, 180, SPLIT, 160, 148, 136, 124, 112, 100, 88, 76, 64, 52, 44, FLAT, 34, 24, 12, 0])], list = us.map((u) => {
        const p = at(st + dir * u), o = mix(LANE, off, step(START, 164, u)) * way;
        return { u, x: u ? p.x + p.nx * o : end[0], z: u ? p.z + p.nz * o : end[1], nx: p.nx * way, nz: p.nz * way, o: Math.abs(o), cx: p.x, cz: p.z };
      });
      const p = at(st + dir * START), join = [p.x - p.tz * SIDE * way, p.z + p.tx * SIDE * way]; j.spots.push([p.x, p.z]);
      if (!leave) list.reverse();
      // signs for it: a quarter of a kilometre before, and where it leaves
      const signs = leave ? [START + 240, START - 6].map((u) => { const q = at(st + dir * u); return { x: q.x - q.tz * 8.6 * way, z: q.z + q.tx * 8.6 * way, tx: q.tx * way, tz: q.tz * way }; }) : [];
      out.push({ off: leave, way, side: way, signs, list, pts: list.map((q) => [q.x, q.z]), from: leave ? join : end, to: leave ? end : join, foot: end });
    }
  }
  return (j.ramps = out);
}

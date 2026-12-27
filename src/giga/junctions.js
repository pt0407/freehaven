// Where the country's roads meet. An interstate is two carriageways with a wall
// between them; a lesser road goes over it on a bridge, and four ramps join the
// two. tools/giga-exits.mjs works out where they are and bakes data/giga/exits.json.
// No three.js in here: the map workers use it.
import { step, mix } from './land.js';

export const SIDE = 7.55, CARRIAGE = 14.4;      // the middle of a carriageway, off the middle of the road, and its width
export const RAMP = 7.4;                        // the width of a ramp
export const RUN = 190, FOOT = 174, HIGH = 6.6; // the ramps meet the lesser road this far out; its bridge starts here; and is this high
export const FAR = 330, EASE = 440;             // ramps leave the interstate this far back; the lesser road is straightened this far out
const LANE = 11.6, CELL = 4000;

// a baked record: [x, z, big, small, over, fx, fz, gx, gz, y, [lo], [hi], exit, start, end]
// lo and hi are spots on the interstate FAR before and after: x, z, heading x, heading z, height
export const read = ([x, z, big, small, over, fx, fz, gx, gz, y, lo, hi, no, from, to], id) => ({ id, x, z, big, small, over: !!over, fx, fz, gx, gz, y, lo, hi, no, ends: [from, to] });

export class Junctions {
  // `downs`: the exits in towns, where it is the interstate that is up (decks.js)
  constructor(list = [], downs = []) {
    this.all = list.map(read); this.downs = downs; this.at = new Map(); this.low = new Map();
    for (const [list2, at] of [[this.all, this.at], [downs, this.low]]) for (const j of list2) { const k = this.#key(j.x, j.z); if (!at.has(k)) at.set(k, []); at.get(k).push(j); }
  }

  #key(x, z) { return Math.floor(x / CELL) * 65536 + Math.floor(z / CELL); }

  // those within `m` of a square
  near(x0, z0, x1, z1, m = 0, at = this.at) {
    const out = [];
    for (let i = Math.floor((x0 - m) / CELL); i <= Math.floor((x1 + m) / CELL); i++) for (let k = Math.floor((z0 - m) / CELL); k <= Math.floor((z1 + m) / CELL); k++) for (const j of at.get(i * 65536 + k) || []) if (j.x > x0 - m && j.x < x1 + m && j.z > z0 - m && j.z < z1 + m) out.push(j);
    return out;
  }
}

// the lesser road runs straight over the bridge and eases back to its own line
export function straighten([x, z], j) {
  const s = (x - j.x) * j.gx + (z - j.z) * j.gz, k = step(RUN + 6, EASE, Math.abs(s));
  return k >= 1 ? [x, z] : [mix(j.x + j.gx * s, x, k), mix(j.z + j.gz * s, z, k)];
}

// how high the bridge stands above the interstate, `s` metres along from the middle
export const rise = (s) => HIGH * step(FOOT, 34, Math.abs(s));

// half the open span: clear of both carriageways, however askew the crossing is
export function span(j, width) {
  const sin = Math.abs(j.gz * j.fx - j.gx * j.fz), cos = Math.abs(j.gx * j.fx + j.gz * j.fz);
  return (15 + 2.4) / sin + width / 2 * cos / sin;
}

const right = (tx, tz) => [-tz, tx];
function bow(a, b, c, d, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([0, 1].map((m) => u * u * u * a[m] + 3 * u * u * t * b[m] + 3 * u * t * t * c[m] + t * t * t * d[m])); }
  return out;
}

// the four ramps, each the way it is driven. `from` and `to` are where they join
// the road at either end, `y0` and `y1` the heights there, `side` which end of the
// lesser road (1 is the way g points), `way` which carriageway (1 with the road's own line)
export function ramps(j) {
  const out = [], n = right(j.gx, j.gz);
  if (n[0] * j.fx + n[1] * j.fz < 0) { n[0] = -n[0]; n[1] = -n[1]; }        // the way the interstate runs, square to the lesser road
  for (const way of [1, -1]) {
    const [off, on] = way > 0 ? [j.lo, j.hi] : [j.hi, j.lo], end = [j.x + j.gx * RUN * way, j.z + j.gz * RUN * way];
    const at = ([x, z, tx, tz], o) => [x - tz * o * way, z + tx * o * way], along = ([, , tx, tz], p, d) => [p[0] + tx * d * way, p[1] + tz * d * way];
    const a = at(off, LANE), b = at(on, LANE), q = (d) => [end[0] + n[0] * d * way, end[1] + n[1] * d * way];
    out.push({ off: true, way, side: way, pts: bow(a, along(off, a, 160), q(-105), end), from: at(off, SIDE), to: end, y0: off[4], y1: j.y });
    out.push({ off: false, way, side: way, pts: bow(end, q(105), along(on, b, -160), b), from: end, to: at(on, SIDE), y0: j.y, y1: on[4] });
  }
  return out;
}

export const exitName = (j) => `EXIT ${j.no} RAMP`;

// a line moved `off` to the right of itself
export function beside(pts, off) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
    let tx = u[0] / lu + v[0] / lv, tz = u[1] / lu + v[1] / lv; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return [p[0] - tz * off, p[1] + tx * off];
  });
}

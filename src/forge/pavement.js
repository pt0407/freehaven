// What stands on the pavements of New York. The street plan (street/index.js) and
// the city's own survey (boroughs.js) say what is where, by name; here each name is
// given its made model and turned the right way. `furnish` then fills in what no
// survey records: signs, bicycles, stalls, tables, cartons, scaffolding.
import { dice, hash } from './form.js';

const PI = Math.PI, Q = PI / 2;
// seen from a long way off; the rest shows within a block
export const TALL = new Set(['shelter', 'newsstand', 'infokiosk', 'roadlamp', 'crooklamp', 'shedbay', 'diningshed', 'foodtruck', 'foodcart', 'subwaystair', 'bikedock']);

// one thing of the street plan: which model, how it is turned from the plan's way of
// facing, and how many different ones a neighbourhood has
const AS = {
  basket: () => [{ kind: 'wirebasket', few: 5 }],
  newsboxes: () => [{ kind: 'newsbox', few: 4 }],
  parking: () => [{ kind: 'parksign', few: 7 }],
  meter: () => [{ kind: 'parkmeter', few: 2 }],
  bags: () => [{ kind: 'trashbags', turn: -Q, few: 8 }],
  foodcart: () => [{ kind: 'foodcart', few: 6 }],
  fruitstand: () => [{ kind: 'fruitstall', few: 4 }],
  flowers: () => [{ kind: 'flowerstall', few: 4 }],
  tables: ({ v }) => [-1.05, 1.05].map((side) => ({ kind: 'cafeset', side, few: 5, words: v === 1 ? 'umbrella' : '' })),
  planter: () => [{ kind: 'planterbox', few: 6 }],
  cellar: ({ v }) => [{ kind: 'cellardoors', few: 3, words: v % 7 === 3 ? 'open' : '' }],
  chalk: () => [{ kind: 'aboard', few: 8 }],
  standpipe: () => [{ kind: 'standpipe', few: 3 }],
  shed: ({ l }) => [{ kind: 'shedbay', out: 1.45, few: 2, words: String(Math.round(l / 2.4) * 2.4) }],
  pit: () => [{ kind: 'treepit', few: 6 }],
  rack: ({ v }) => [{ kind: 'bikehoop', few: 5, words: v ? 'bike' : '' }],
  dock: () => [{ kind: 'bikedock', few: 3, words: '7', turn: Q }],
  subway: () => [{ kind: 'subwaystair', turn: PI, few: 3 }],
  busstop: ({ v }) => (v ? [{ kind: 'shelter', turn: Q, few: 3 }, { kind: 'busstop', out: 2.75, few: 2 }] : [{ kind: 'busstop', few: 2 }]),
  mailbox: () => [{ kind: 'letterbox', turn: PI, few: 3 }],
  kiosk: () => [{ kind: 'infokiosk', few: 3 }],
  stack: () => [{ kind: 'steamstack', few: 3 }],
  hydrant: () => [{ kind: 'hydrant', few: 2 }],
  newsstand: () => [{ kind: 'newsstand', turn: PI, few: 4 }],
  seat: () => [{ kind: 'bench', turn: PI, few: 3 }],
};

export function asMade(o) {
  const list = AS[o.type]?.(o); if (!list) return null;
  const s = Math.sin(o.yaw || 0), c = Math.cos(o.yaw || 0);
  return list.map(({ kind, turn = 0, side = 0, out = 0, few, words = '' }) => ({ kind, x: o.x + s * out + c * side, z: o.z + c * out - s * side, y: o.y, yaw: (o.yaw || 0) + turn, few, words }));
}

// half as wide and half as deep as the ground a thing takes up, as it faces
const ROOM = {
  parksign: [0.15, 0.1], bikehoop: [0.4, 0.8], ebike: [0.35, 0.85], bicycle: [0.35, 0.85], moped: [0.4, 1.1], parkmeter: [0.2, 0.16], letterbox: [0.3, 0.3], relaybox: [0.3, 0.3], firebox: [0.2, 0.2], newsbox: [1.0, 0.25],
  planterbox: [0.75, 0.3], bales: [1.2, 0.4], delivery: [0.6, 0.5], handtruck: [0.3, 0.45], payphone: [0.38, 0.24], bollard: [0.12, 0.12], diningshed: [2.65, 1.25], boxes: [0.85, 0.62], trashbags: [1.1, 0.6], shopping: [0.25, 0.2],
  foodcart: [1.75, 1.3], fruitstall: [1.2, 0.5], flowerstall: [0.95, 0.5], cafeset: [0.95, 0.85], aboard: [0.3, 0.27], milkcrates: [0.55, 0.22], cellardoors: [0.85, 0.7], standpipe: [0.25, 0.1], shedbay: [3.6, 1.3], bikedock: [2.9, 1.2],
};
// what is found along a kerb, by how busy the street is: [kind, how often, 1 if it lies along the street]
const BUSY = [['parksign', 5], ['bikehoop', 5, 1], ['ebike', 2.6, 1], ['bicycle', 2.4, 1], ['moped', 1.4, 1], ['parkmeter', 1.4], ['letterbox', 0.7], ['relaybox', 0.5], ['firebox', 0.5], ['newsbox', 1.1], ['planterbox', 1.6], ['bales', 1.6], ['delivery', 0.9], ['payphone', 0.3], ['boxes', 1.1], ['trashbags', 1.4], ['bollard', 0.5], ['diningshed', 0.8]];
const QUIET = [['parksign', 6], ['bicycle', 3, 1], ['bikehoop', 2.4, 1], ['moped', 0.9, 1], ['planterbox', 1.5], ['firebox', 0.5], ['letterbox', 0.4], ['bales', 0.9], ['trashbags', 1.6], ['boxes', 0.7], ['shopping', 0.3], ['ebike', 0.6, 1]];
const EATS = new Set(['restaurant', 'cafe', 'bakery', 'fastfood', 'bar']), FRESH = new Set(['deli', 'grocery', 'shop', 'flowers', 'wine', 'pharmacy']);

// `on(x, z)`: is that pavement. `ground(x, z)`: how high. `taken`: spoken for by a station.
// `spots`: [x, z, r] of what stands there already
export function* furnish(cell, { on, ground, taken, spots }) {
  const r = dice(hash((cell.i * 73856093) ^ (cell.j * 19349663)) >>> 0), out = [], shops = cell.shops || [], busy = shops.length > 3;
  const put = (kind, x, z, yaw, { few = 4, words = '', wide = 1, gap = 0, wall = false, ...more } = {}) => {
    const [hw, hd] = ROOM[kind], w = hw * wide, s = Math.sin(yaw), c = Math.cos(yaw), size = Math.max(w, hd);
    if (taken?.(x, z)) return false;
    // all of it on the pavement; what stands at a wall is let off at its back
    for (const [a, b] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { const v = wall && b < 0 ? 0 : b; if (!on(x + c * w * a + s * hd * v, z - s * w * a + c * hd * v)) return false; }
    for (const [px, pz, q] of spots) { const dx = px - x, dz = pz - z, u = Math.max(0, Math.abs(dx * c - dz * s) - w), v = Math.max(0, Math.abs(dx * s + dz * c) - hd); if (u * u + v * v < (q + gap) * (q + gap)) return false; }
    spots.push([x, z, Math.min(size, 0.9)]); if (w > 1.2) for (const k of [-0.6, 0.6]) spots.push([x + c * w * k, z - s * w * k, 0.8]);
    out.push({ kind, x, z, y: ground(x, z), yaw, few, words, ...more });
    return true;
  };
  // against the shop fronts
  let last = null, sheds = 0;
  for (const [n, p] of shops.entries()) {
    if (n % 4 === 3) yield;
    const yaw = Math.atan2(p.nx, p.nz), at = (d, side = 0) => [p.x + p.nx * d + p.nz * side, p.z + p.nz * d - p.nx * side], wall = { wall: true };
    // scaffolding over the pavement, a run of it along one front
    if (!sheds && r.chance(0.05)) { const bays = r.i(2, 5), long = bays * 2.4 * 1.5; if (put('shedbay', ...at(1.5), yaw, { few: 2, words: String(Math.round(long / 2.4) * 2.4), wide: long / 7.2, wall: true })) { sheds++; continue; } }
    if (FRESH.has(p.kind) && p.kind !== last) {
      if (p.kind === 'deli' || p.kind === 'grocery') { if (r.chance(0.7)) put('fruitstall', ...at(0.62, 0.5), yaw, wall); if (r.chance(0.55)) put('flowerstall', ...at(0.6, -1.9), yaw, wall); else if (r.chance(0.5)) put('milkcrates', ...at(0.3, -2), yaw, wall); }
      else if (p.kind === 'flowers') { put('flowerstall', ...at(0.6, 1.4), yaw, wall); put('flowerstall', ...at(0.6, -1.4), yaw, wall); }
      else if (r.chance(0.3)) put('aboard', ...at(1.2, 1.5), yaw + Q, { few: 8 });
    } else if (EATS.has(p.kind) && r.chance(0.75)) {
      const shade = r.chance(0.4) ? 'umbrella' : '';
      if (r.chance(0.55)) for (const s of [-2, 0, 2]) put('cafeset', ...at(1.05, s), yaw, { ...wall, few: 5, words: shade });
      else for (const s of [-1.7, 1.7]) put('planterbox', ...at(0.42, s), yaw, wall);
      put('aboard', ...at(2.2, 2.6), yaw + Q, { few: 8 });
    }
    last = p.kind;
    if (r.chance(0.22)) put('cellardoors', ...at(0.75, 2), yaw, { ...wall, few: 3, words: r.chance(0.12) ? 'open' : '' });
    if (r.chance(0.2)) put('standpipe', ...at(0.02, -2.6), yaw, { ...wall, few: 3 });
    if (r.chance(0.05) && put('delivery', ...at(1.1, -1), yaw, { few: 6 })) put('handtruck', ...at(1.2, -2.1), yaw + r.n(-0.4, 0.4), { few: 3 });
    if (r.chance(0.08)) put('shopping', ...at(0.5, 2.4), yaw + r.n(-0.5, 0.5));
  }
  // and along the kerbs
  const list = busy ? BUSY : QUIET, all = list.reduce((n, k) => n + k[1], 0);
  for (const { road, from, to } of cell.roads) {
    if (road.width < 5 || (road.out && road.walk < 3)) continue;
    const { pts, width } = road; let before = 0, total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / len, tz = (bz - az) / len, start = before; before += len;
      for (const side of [1, -1]) {
        yield;
        // `d`: how far in from the kerb. Fronts look across the pavement, away from the road
        const at = (s, d) => [ax + tx * s - tz * side * (width / 2 + d), az + tz * s + tx * side * (width / 2 + d)], along = Math.atan2(tx, tz), face = Math.atan2(-tz * side, tx * side);
        for (let s = 5 + r() * 5; s < len; s += 5 + r() * 6) {
          const far = start + s; if (far < from || far >= to || far < 11 || far > total - 11 || !r.chance(busy ? 0.72 : 0.5)) continue;
          // the cart waits near the corner
          if (busy && width >= 9 && (far < 24 || far > total - 24) && r.chance(0.16)) { if (put('foodcart', ...at(s, 1.55), face, { few: 6, gap: 0.6 })) continue; }
          let q = r() * all, k = list[0]; for (const o of list) { q -= o[1]; if (q <= 0) { k = o; break; } }
          const [kind, , flat] = k, hd = flat ? ROOM[kind][0] : ROOM[kind][1];
          if (kind === 'bollard') { for (let b = 0; b < 5; b++) put('bollard', ...at(s + b * 1.5, 0.4), face, { few: 1 }); continue; }
          if (kind === 'bikehoop') { for (let b = 0, n = r.i(1, 4); b < n; b++) put(kind, ...at(s + b * 1.9, 0.75), along, { few: 6, words: r.chance(0.65) ? 'bike' : '' }); continue; }
          put(kind, ...at(s, 0.35 + hd), kind === 'parksign' ? along + (r.chance(0.5) ? PI : 0) : flat ? along + (r.chance(0.5) ? PI : 0) : face, { few: kind === 'parksign' || kind === 'trashbags' ? 8 : 5, gap: 0.15 });
        }
      }
    }
  }
  return out;
}

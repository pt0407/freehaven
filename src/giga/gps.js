// The way from anywhere in the country to anywhere else, by road. Runs in a map
// worker, which has every road already; New York City's streets are read when first
// wanted (tools/gps-city.mjs). Gives back the line to follow, in the whole
// country's metres, and what to do along it. No three.js in here.
import { net } from './net.js';
import { ramps, beside, exitName, SIDE, RUN } from './junctions.js';
import { downs } from './decks.js';

const SPEED = [30, 23, 19], TOP = 31, S = 2048 * 2.4;
const TURN = 7;                          // seconds lost turning into another road
const RAW = 150;                         // and crossing the traffic of an interstate where it has no ramps: go by an exit if there is one
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, value) { const { k, v } = this; let i = k.length; k.push(key); v.push(value); while (i) { const up = (i - 1) >> 1; if (k[up] <= key) break; k[i] = k[up]; v[i] = v[up]; i = up; } k[i] = key; v[i] = value; }
  pop() {
    const { k, v } = this, top = v[0], key = k.pop(), value = v.pop(), n = k.length;
    if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = key; v[i] = value; }
    return top;
  }
}

const measure = (pts) => { const out = [0]; for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + far(pts[i - 1], pts[i])); return out; };
// the spot on a line nearest to `p`: how far along, and how far off
function onto(pts, p, len = measure(pts)) {
  let off = 1e18, s = 0, k = 1;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2)), d = Math.hypot(p[0] - ax - dx * t, p[1] - az - dz * t);
    if (d < off) { off = d; s = len[i - 1] + Math.sqrt(l2) * t; k = i - 1 + t; }
  }
  return { off, s, k, long: len.at(-1) };
}
// the part of a line between two lengths along it
function part(pts, from, to) {
  const len = measure(pts), out = [], at = (s) => { let i = 1; while (i < pts.length - 1 && len[i] < s) i++; const t = Math.max(0, Math.min(1, (s - len[i - 1]) / (len[i] - len[i - 1] || 1))); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
  if (to <= from) return [at(from)];
  out.push(at(from)); for (let i = 0; i < pts.length; i++) if (len[i] > from + 0.01 && len[i] < to - 0.01) out.push(pts[i]); out.push(at(to));
  return out;
}

// the same line with fewer points, for maps drawn small: which points to keep, for
// each distance the line may stray
export function coarser(line, offs = [8, 60, 400, 2500]) {
  const n = line.length / 2; let from = Array.from({ length: n }, (_, i) => i);
  return offs.map((off) => {
    const keep = new Uint8Array(from.length), todo = [[0, from.length - 1]]; keep[0] = keep[from.length - 1] = 1;
    while (todo.length) {
      const [a, b] = todo.pop(), ax = line[from[a] * 2], az = line[from[a] * 2 + 1], dx = line[from[b] * 2] - ax, dz = line[from[b] * 2 + 1] - az, l2 = dx * dx + dz * dz || 1; let far = off, at = -1;
      for (let i = a + 1; i < b; i++) { const x = line[from[i] * 2] - ax, z = line[from[i] * 2 + 1] - az, t = Math.max(0, Math.min(1, (x * dx + z * dz) / l2)), d = Math.hypot(x - dx * t, z - dz * t); if (d > far) { far = d; at = i; } }
      if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    from = from.filter((_, i) => keep[i]);
    return { off, at: Uint32Array.from(from) };
  });
}

export class Router {
  constructor(towns, meets, links = 0, decks = undefined) {
    this.towns = towns; this.decks = decks; this.city = null; this.links = links;
    this.xs = []; this.zs = []; this.at = []; this.byPlace = new Map();
    this.roads = towns.roads; this.exits = towns.junctions.all.concat(towns.junctions.downs);
    // every road, cut where it can be left
    const stops = towns.roads.map((r) => { const n = r.flat.length / 2; return [[0, this.#node(r.flat[0], r.flat[1])], [n - 1, this.#node(r.flat[n * 2 - 2], r.flat[n * 2 - 1])]]; });
    for (const r of towns.roads) if (!r.kind) for (let i = 1; i < r.flat.length / 2 - 1; i++) { const k = `${r.flat[i * 2]},${r.flat[i * 2 + 1]}`; if (towns.forks.has(k)) stops[r.id].push([i, this.#node(r.flat[i * 2], r.flat[i * 2 + 1])]); }
    for (let i = 0; i < meets.length; i += 7) { const [a, ka, b, kb, x, z, exit] = meets.slice(i, i + 7); if (exit === -2) continue; const n = this.#fresh(x, z);      // -2: one passes under the other
      this.at[n].exit = exit; stops[a].push([ka, n]); stops[b].push([kb, n]); }
    this.stops = stops.map((list) => list.sort((p, q) => p[0] - q[0]));
    // how far along itself each road's own marks are
    this.runs = towns.roads.map((r) => { const f = r.flat, out = new Float64Array(f.length / 2); for (let i = 1; i < out.length; i++) out[i] = out[i - 1] + Math.hypot(f[i * 2] - f[i * 2 - 2], f[i * 2 + 1] - f[i * 2 - 1]); return out; });
    for (const r of towns.roads) { const list = this.stops[r.id]; for (let i = 1; i < list.length; i++) this.#join(r, list[i - 1], list[i]); }
  }

  #fresh(x, z) { this.xs.push(x); this.zs.push(z); this.at.push([]); return this.xs.length - 1; }
  #node(x, z) { const k = `${Math.round(x)},${Math.round(z)}`; let n = this.byPlace.get(k); if (n == null) { n = this.#fresh(x, z); this.byPlace.set(k, n); } return n; }
  #run(r, k) { const run = this.runs[r.id], i = Math.min(run.length - 2, Math.floor(k)); return run[i] + (run[i + 1] - run[i]) * (k - i); }
  #join(r, [ka, a], [kb, b]) {
    const long = Math.abs(this.#run(r, kb) - this.#run(r, ka)), time = long / SPEED[r.kind];
    this.at[a].push({ to: b, time, road: r, from: ka, till: kb }); this.at[b].push({ to: a, time, road: r, from: kb, till: ka });
  }

  // New York City's own streets
  open(buffer) {
    const [n, e, bends, text] = new Int32Array(buffer, 0, 4); let at = 16;
    const nodes = new Int32Array(buffer, at, n * 2); at += n * 8;
    const wide = new Int32Array(buffer, at, e * 4); at += e * 16;
    const names = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, at, text))); at += text;
    const mid = new Int16Array(buffer, at, bends * 2); at += bends * 4;
    const slim = new Uint16Array(buffer, at, e * 3), base = this.xs.length;
    for (let i = 0; i < n; i++) { this.xs.push(nodes[i * 2] / 10); this.zs.push(nodes[i * 2 + 1] / 10); }
    this.at.length = this.xs.length;
    this.grid = new Map();
    this.city = { base, wide, slim, names, mid, nodes, n };
    for (let i = 0; i < e; i++) {
      for (const [x, z] of this.#shape(i)) { const k = Math.floor(x / 400) * 65536 + Math.floor(z / 400); let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); if (l.at(-1) !== i) l.push(i); }
    }
    // which streets leave each corner: street * 2, and one more for backwards
    const head = new Int32Array(n + 1), lone = (i) => slim[i * 3 + 1] & 0x8000;
    for (let i = 0; i < e; i++) { head[wide[i * 4] + 1]++; if (!lone(i)) head[wide[i * 4 + 1] + 1]++; }
    for (let i = 0; i < n; i++) head[i + 1] += head[i];
    const fill = head.slice(0, n), ways = new Int32Array(head[n]);
    for (let i = 0; i < e; i++) { ways[fill[wide[i * 4]]++] = i * 2; if (!lone(i)) ways[fill[wide[i * 4 + 1]]++] = i * 2 + 1; }
    Object.assign(this.city, { head, ways });
    // and which corners the rest of the city can be got to from, and got to: the others are dead ends
    const go = new Uint8Array(n); let seed = 0; for (let i = 0, best = 1e18; i < n; i++) { const d = Math.hypot(nodes[i * 2] - 3000, nodes[i * 2 + 1] + 40000); if (d < best && head[i + 1] - head[i] > 2) { best = d; seed = i; } }
    { const todo = [seed]; go[seed] = 1; while (todo.length) { const k = todo.pop(); for (let w = head[k]; w < head[k + 1]; w++) { const to = wide[(ways[w] >> 1) * 4 + (ways[w] & 1 ? 0 : 1)]; if (!go[to]) { go[to] = 1; todo.push(to); } } } }
    { const back = new Int32Array(n + 1), each = (f) => { for (let i = 0; i < e; i++) { f(wide[i * 4 + 1], wide[i * 4]); if (!lone(i)) f(wide[i * 4], wide[i * 4 + 1]); } }; each((to) => back[to + 1]++); for (let i = 0; i < n; i++) back[i + 1] += back[i]; const at2 = back.slice(0, n), from = new Int32Array(back[n]); each((to, a) => { from[at2[to]++] = a; }); const todo = [seed]; go[seed] |= 2; while (todo.length) { const k = todo.pop(); for (let w = back[k]; w < back[k + 1]; w++) if (!(go[from[w]] & 2)) { go[from[w]] |= 2; todo.push(from[w]); } } }
    this.city.go = go;
    // the roads that lead out of it start at the end of a street
    for (const r of this.roads.slice(-this.links)) {
      const [first] = this.stops[r.id], x = r.flat[0], z = r.flat[1]; let best = 4, to = null;
      for (let i = 0; i < n; i++) { const d = Math.hypot(nodes[i * 2] / 10 - x, nodes[i * 2 + 1] / 10 - z); if (d < best) { best = d; to = i + base; } }
      if (to != null) { this.at[first[1]].push({ to, time: 0, gap: true }); (this.at[to] ||= []).push({ to: first[1], time: 0, gap: true }); }
    }
  }

  #shape(i) {
    const { wide, slim, mid, nodes } = this.city, a = wide[i * 4], b = wide[i * 4 + 1], at = wide[i * 4 + 3], n = slim[i * 3 + 1] & 0x7fff; let x = nodes[a * 2], z = nodes[a * 2 + 1]; const out = [[x / 10, z / 10]];
    for (let k = at; k < at + n; k++) { x += mid[k * 2] * 5; z += mid[k * 2 + 1] * 5; out.push([x / 10, z / 10]); }
    out.push([nodes[b * 2] / 10, nodes[b * 2 + 1] / 10]); return out;
  }

  // ---- from the door to the first real road ----

  // ways on to the network from a spot: { node or road and mark, cost, pts from the spot to there, name }
  #reach(p, yaw, out) {
    const { towns } = this, real = towns.real(p[0], p[1]);
    if (real && this.city) return this.#street(p, yaw, out);
    const list = [], heavy = towns.highways(p[0] - 1500, p[1] - 1500, p[0] + 1500, p[1] + 1500, 0).map((h) => ({ ...h, ...onto(h.pts, p) })).sort((a, b) => a.off - b.off);
    const mark = (h) => h.i + h.k / (h.pts.length - 1);
    // on a road between towns already. On an interstate only the way he is going
    if (heavy[0] && heavy[0].off < (heavy[0].road.kind ? 14 : 24)) {
      const h = heavy[0]; let way = 0;
      if (!h.road.kind && yaw != null) { const i = Math.min(h.pts.length - 2, Math.floor(h.k)), a = h.pts[i], b = h.pts[i + 1]; way = Math.sign(Math.sin(yaw) * (b[0] - a[0]) + Math.cos(yaw) * (b[1] - a[1])) || 1; }
      return [{ road: h.road, mark: mark(h), way, cost: 0, pts: [p] }];
    }
    // otherwise by the streets of the town
    const streets = this.#local(p), start = streets && this.#nearest(streets, p);
    if (start && start.off < 260) {
      const { nodes, at, gates } = streets, cost = new Map(), came = new Map(), heap = new Heap(), done = new Set(), e = start.e;
      for (const [n, s] of [[e.a, start.s], [e.b, e.len - start.s]]) { cost.set(n, s / e.pace); came.set(n, { e, n: null, dir: n === e.a ? -1 : 1 }); heap.push(s / e.pace, n); }
      let limit = 1e9;
      while (heap.size) {
        const n = heap.pop(), c = cost.get(n); if (done.has(n)) continue; done.add(n); if (c > limit) break;
        // the streets walked from the door to a corner
        const walked = (m) => { const [x, z] = nodes[m], pts = [[x, z]], names = []; for (let step = came.get(m); step; step = came.get(m)) { const line = step.n == null ? part(step.e.pts, ...(step.dir > 0 ? [start.s, step.e.len] : [0, start.s])) : step.e.pts, fwd = step.dir > 0 ? line : [...line].reverse(); pts.unshift(...fwd.slice(0, -1)); names.unshift([step.e.name, fwd]); if (step.n == null) break; m = step.n; } return { pts, names }; };
        // a ramp up to an interstate, or down from one
        for (const { j, r } of gates.get(n) || []) if (r.off !== out) {
          const road = towns.roads[j.big], [ex, ez] = r.off ? r.from : r.to, h = towns.highways(ex - 30, ez - 30, ex + 30, ez + 30, 0).filter((q) => q.road === road).map((q) => ({ ...q, ...onto(q.pts, [ex, ez]) })).sort((a, b) => a.off - b.off)[0]; if (!h || h.off > 30) continue;
          const { pts, names } = walked(n), fwd = out ? r.pts : [...r.pts].reverse(); pts.push(...fwd.slice(1)); names.push([exitName(j), fwd, { ramp: true, off: r.off, exit: j, side: r.side }]);
          list.push({ road, mark: mark(h), way: r.way, gate: true, cost: c + 16, pts: [p, ...pts], names }); limit = Math.min(limit, c + 300);
        }
        const big = at[n].find((q) => q.e.big);
        if (big) {
          const name = big.e.name, x = nodes[n][0], z = nodes[n][1];
          for (const h of towns.highways(x - 60, z - 60, x + 60, z + 60, 0)) {
            const q = onto(h.pts, [x, z]); if (q.off > 24 || list.some((l) => l.road === h.road && Math.abs(l.mark - (h.i + q.k / (h.pts.length - 1))) < 0.4)) continue;
            const { pts, names } = walked(n);
            list.push({ road: h.road, mark: h.i + q.k / (h.pts.length - 1), way: 0, cost: c, pts: [p, ...pts], names }); limit = Math.min(limit, c + 300);
          }
          void name; if (list.length > 16) break;
        }
        for (const q of at[n]) { if (q.e.big) continue; const t = c + q.e.len / q.e.pace; if (!(cost.get(q.to) <= t)) { cost.set(q.to, t); came.set(q.to, { e: q.e, n, dir: q.dir }); heap.push(t, q.to); } }
      }
    }
    // or across country to whatever is nearest
    if (!list.length) for (const span of [1500, 6000, 25000]) {
      const near = span === 1500 ? heavy : towns.highways(p[0] - span, p[1] - span, p[0] + span, p[1] + span, 0).map((h) => ({ ...h, ...onto(h.pts, p) })).sort((a, b) => a.off - b.off);
      for (const h of near.filter((q) => q.road.kind).slice(0, 3)) { const q = part(h.pts, h.s, h.s)[0]; list.push({ road: h.road, mark: mark(h), way: 0, cost: h.off / 6, pts: [p, q] }); }
      if (list.length) break;
    }
    return list;
  }

  // the streets about a spot, joined up: what giga/net.js lays there
  #local(p) {
    const { towns } = this, x0 = Math.floor((p[0] - 1700) / S), x1 = Math.floor((p[0] + 1700) / S), z0 = Math.floor((p[1] - 1700) / S), z1 = Math.floor((p[1] + 1700) / S), nodes = [], at = [], ids = new Map(), edges = [], gates = new Map(), seen = new Set();
    if (!towns.near(p[0], p[1], 2500).length) return null;
    const id = (x, z) => { for (let i = Math.floor((x - 1) / 4); i <= Math.floor((x + 1) / 4); i++) for (let k = Math.floor((z - 1) / 4); k <= Math.floor((z + 1) / 4); k++) for (const n of ids.get(i * 65536 * 16 + k) || []) if (Math.abs(nodes[n][0] - x) < 1 && Math.abs(nodes[n][1] - z) < 1) return n; const k = Math.floor(x / 4) * 65536 * 16 + Math.floor(z / 4); if (!ids.has(k)) ids.set(k, []); ids.get(k).push(nodes.length); nodes.push([x, z]); at.push([]); return nodes.length - 1; };
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
      if (towns.real((i + 0.5) * S, (k + 0.5) * S)) continue;
      const a = i * S, b = k * S, over = towns.junctions.near(a, b, a + S, b + S, 700).filter((j) => j.over), drops = towns.junctions.near(a, b, a + S, b + S, 700, towns.junctions.low), heavy = towns.highways(a, b, a + S, b + S, 260);
      for (const [, , oneway, name, flat, , , more] of net({ towns, roads: heavy, streets: towns.streets(a, b, a + S, b + S), over, drops, decks: this.decks, x0: a, z0: b, size: S, fx: 0, fz: 0 })) {
        if (more?.ramp) continue;
        const pts = Array.from({ length: flat.length / 2 }, (_, m) => [flat[m * 2], flat[m * 2 + 1]]), u = more?.a || pts[0], v = more?.b || pts.at(-1), e = { a: id(...u), b: id(...v), pts, name, big: !!more?.pace, oneway, len: measure(pts).at(-1), pace: 11 };
        edges.push(e); at[e.a].push({ e, to: e.b, dir: 1 }); at[e.b].push({ e, to: e.a, dir: -1 });
      }
      for (const j of drops) if (!seen.has(j.id)) { seen.add(j.id); for (const r of downs(j, towns)) { const n = id(...r.foot); if (!gates.has(n)) gates.set(n, []); gates.get(n).push({ j, r }); } }
    }
    return { nodes, at, edges, gates };
  }

  #nearest({ edges }, p) { let best = null; for (const e of edges) { if (e.big) continue; const q = onto(e.pts, p); if (!best || q.off < best.off) best = { ...q, e }; } return best; }

  // the same in New York City
  #street(p, yaw, out) {
    const near = new Set(), ci = Math.floor(p[0] / 400), ck = Math.floor(p[1] / 400), { wide, slim, names, base, go } = this.city, need = out ? 2 : 1; let found = [];
    for (let ring = 1; ring <= 8 && !found.length; ring++) {
      for (let i = -ring; i <= ring; i++) for (let k = -ring; k <= ring; k++) for (const e of this.grid.get((ci + i) * 65536 + ck + k) || []) if (go[wide[e * 4]] & go[wide[e * 4 + 1]] & need) near.add(e);
      found = [...near].map((e) => { const pts = this.#shape(e); return { e, pts, ...onto(pts, p) }; }).sort((a, b) => a.off - b.off);
    }
    const list = [], pick = found.filter((f) => f.off < found[0].off + 26).slice(0, 4);
    for (const f of pick) {
      const lone = slim[f.e * 3 + 1] & 0x8000, name = names[slim[f.e * 3]], pace = slim[f.e * 3 + 2] / 10, i = Math.min(f.pts.length - 2, Math.floor(f.k)), along = yaw == null ? 0 : Math.sin(yaw) * (f.pts[i + 1][0] - f.pts[i][0]) + Math.cos(yaw) * (f.pts[i + 1][1] - f.pts[i][1]);
      // off the end of it, unless that is against the traffic; turning round costs
      if (!lone || out) list.push({ node: wide[f.e * 4 + 1] + base, cost: (f.long - f.s) / pace + f.off / 4 + (along < 0 ? 12 : 0), pts: [p, ...part(f.pts, f.s, f.long)], names: [[name, f.pts]] });
      if (!lone || !out) list.push({ node: wide[f.e * 4] + base, cost: f.s / pace + f.off / 4 + (along > 0 ? 12 : 0), pts: [p, ...part(f.pts, 0, f.s).reverse()], names: [[name, f.pts]] });
    }
    return list;
  }

  // ---- the way ----

  find(from, to, yaw = null) {
    const goal = [to.x, to.z], A = this.#reach([from.x, from.z], yaw, true), B = this.#reach(goal, null, false);
    if (!A.length || !B.length) return null;
    // where a road is joined part way along, a corner is made there for the while
    const spare = this.xs.length, extra = new Map(), add = (n, e) => { if (!extra.has(n)) extra.set(n, []); extra.get(n).push(e); };
    const drop = (l) => {
      if (l.node != null) return l.node;
      const list = this.stops[l.road.id], i = Math.max(1, list.findIndex((s) => s[0] >= l.mark)), [ka, a] = list[i - 1], [kb, b] = list[i], x = l.pts.at(-1), n = this.#fresh(x[0], x[1]), pace = SPEED[l.road.kind], t = (k) => Math.abs(this.#run(l.road, k) - this.#run(l.road, l.mark)) / pace;
      if (l.way >= 0) add(n, { to: b, time: t(kb), road: l.road, from: l.mark, till: kb }); if (l.way <= 0) add(n, { to: a, time: t(ka), road: l.road, from: l.mark, till: ka });
      // off by a ramp only from the side it is on
      if (!l.gate || l.way > 0) add(a, { to: n, time: t(ka), road: l.road, from: ka, till: l.mark }); if (!l.gate || l.way < 0) add(b, { to: n, time: t(kb), road: l.road, from: kb, till: l.mark });
      return n;
    };
    const starts = A.map((l) => ({ l, n: drop(l) })), ends = new Map(); for (const l of B) { const n = drop(l); if (!ends.has(n) || ends.get(n).cost > l.cost) ends.set(n, l); }
    // both on one road with nothing between
    for (const { l, n } of starts) if (l.road) for (const m of B) if (m.road === l.road) { const e = [...ends].find(([, q]) => q === m)?.[0]; if (e == null || (l.way && Math.sign(m.mark - l.mark) !== l.way) || (m.gate && Math.sign(m.mark - l.mark) !== m.way)) continue; add(n, { to: e, time: Math.abs(this.#run(l.road, m.mark) - this.#run(l.road, l.mark)) / SPEED[l.road.kind], road: l.road, from: l.mark, till: m.mark }); }
    const N = this.xs.length, cost = new Float64Array(N).fill(1e18), came = new Array(N), done = new Uint8Array(N), heap = new Heap(), left = (n) => Math.hypot(this.xs[n] - goal[0], this.zs[n] - goal[1]) / TOP;
    for (const { l, n } of starts) if (l.cost < cost[n]) { cost[n] = l.cost; came[n] = { start: l }; heap.push(l.cost + left(n), n); }
    let best = 1e18, last = null; const town = this.city;
    while (heap.size) {
      const n = heap.pop(); if (done[n]) continue; done[n] = 1;
      if (cost[n] + left(n) >= best) break;
      const l = ends.get(n); if (l && cost[n] + l.cost < best) { best = cost[n] + l.cost; last = n; }
      const was = came[n].e;
      for (const list of [this.at[n], extra.get(n)]) if (list) for (const e of list) {
        if (was && was.road && e.road === was.road && e.to === came[n].n) continue;
        const c = cost[n] + e.time + (was && !e.gap && was.road !== e.road ? TURN + (e.road && was.road && e.road.kind !== was.road.kind && !(e.road.kind && was.road.kind) && !(this.at[n]?.exit >= 0) ? RAW : 0) : 0);
        if (c < cost[e.to]) { cost[e.to] = c; came[e.to] = { e, n }; heap.push(c + left(e.to), e.to); }
      }
      if (!town || n < town.base || n >= town.base + town.n) continue;
      const { head, ways, wide, slim, base } = town, now = was?.street != null ? slim[was.street * 3] : -1;
      for (let w = head[n - base]; w < head[n - base + 1]; w++) {
        const i = ways[w] >> 1, dir = ways[w] & 1 ? -1 : 1; if (was?.street === i) continue;
        const to = base + wide[i * 4 + (dir > 0 ? 1 : 0)], c = cost[n] + wide[i * 4 + 2] / slim[i * 3 + 2] + (was && slim[i * 3] !== now ? TURN : 0);
        if (c < cost[to]) { cost[to] = c; came[to] = { e: { to, street: i, dir }, n }; heap.push(c + left(to), to); }
      }
    }
    const legs = []; let first = null;
    if (last != null) for (let n = last; ; n = came[n].n) { if (came[n].start) { first = came[n].start; break; } legs.unshift({ ...came[n].e, node: came[n].n }); }
    const out = last == null ? null : this.#line(first, legs, ends.get(last), best);
    this.xs.length = this.zs.length = this.at.length = spare;
    return out;
  }

  // the legs laid end to end, by the ramps where there are any
  #line(first, legs, end, time) {
    const pieces = [], put = (pts, name, more = {}) => { if (pts.length > 1 || more.keep) pieces.push({ pts, name, ...more }); };
    const town = (l, back) => { const names = l.names || []; if (names.length < 2) { put(back ? [...l.pts].reverse() : l.pts, names[0]?.[0] || ''); return; } const runs = []; for (const [n, pts, more] of names) { if (runs.at(-1)?.name === n) runs.at(-1).pts.push(...pts.slice(1)); else runs.push({ name: n, pts: [...pts], more }); } if (back) for (const r of [...runs].reverse()) put([...r.pts].reverse(), r.name, r.more); else for (const r of runs) put(r.pts, r.name, r.more); };
    town(first, false);
    for (const l of legs) {
      const was = pieces.at(-1);
      if (l.gap) continue;
      if (l.street != null) { const pts = this.#shape(l.street), name = this.city.names[this.city.slim[l.street * 3]]; if (l.dir < 0) pts.reverse(); if (was?.name === name && !was.road) was.pts.push(...pts.slice(1)); else put(pts, name, { city: true }); continue; }
      if (was?.road === l.road && Math.sign(was.till - was.from) === Math.sign(l.till - l.from)) { was.till = l.till; continue; }
      pieces.push({ road: l.road, name: l.road.name.toUpperCase(), from: l.from, till: l.till, exit: this.at[l.node]?.exit ?? -1, pts: null });
    }
    for (const p of pieces) if (p.road) {
      const lo = Math.min(p.from, p.till), hi = Math.max(p.from, p.till), i = Math.min(p.road.flat.length / 2 - 2, Math.floor(lo)), k = Math.min(p.road.flat.length / 2 - 1, Math.ceil(hi) || 1), fine = this.towns.line(p.road, i, Math.max(i + 1, k)), len = measure(fine), one = (m) => { const f = p.road.flat, a = Math.min(f.length / 2 - 2, Math.floor(m)), t = m - a; return [f[a * 2] + (f[a * 2 + 2] - f[a * 2]) * t, f[a * 2 + 1] + (f[a * 2 + 3] - f[a * 2 + 1]) * t]; };
      const at = (m) => (m === i ? 0 : m === k ? len.at(-1) : onto(fine, one(m), len).s);
      p.pts = part(fine, at(lo), at(hi)); p.way = p.till >= p.from ? 1 : -1; if (p.way < 0) p.pts.reverse();
    }
    // on and off the interstates by their ramps
    const out = [], turns = [];
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i], q = pieces[i + 1], j = q?.road && p.road && q.exit >= 0 ? this.exits[q.exit] : null;
      if (j) {
        const big = p.road.id === j.big ? p : q, small = big === p ? q : p, off = big === p, r = (j.down ? downs(j, this.towns) : ramps(j)).find((v) => v.off === off && v.way === big.way), side = r.side;
        const b = measure(big.pts).at(-1), s = measure(small.pts).at(-1), away = off ? small.pts[Math.min(small.pts.length - 1, 3)] : small.pts.at(-Math.min(small.pts.length, 4)), dir = Math.sign((away[0] - j.x) * j.gx + (away[1] - j.z) * j.gz) || 1;
        const edge = onto(big.pts, off ? r.pts[0] : r.pts.at(-1)), foot = r.foot || [j.x + j.gx * RUN * side, j.z + j.gz * RUN * side], way2 = r.foot ? far(foot, [j.x, j.z]) : RUN;
        if (off) { big.pts = part(big.pts, 0, Math.min(b, edge.s)); small.pts = dir === side ? part(small.pts, Math.min(s, way2), s) : [foot, ...small.pts]; } else { big.pts = part(big.pts, Math.min(b, edge.s), b); small.pts = dir === side ? part(small.pts, 0, Math.max(0, s - way2)) : [...small.pts, foot]; }
        p.next = { pts: r.pts, name: exitName(j), ramp: true, off, exit: j, side };
      }
    }
    const all = pieces.flatMap((p) => (p.next ? [p, p.next] : [p]));
    town(end, true); all.push(...pieces.slice(pieces.indexOf(all.at(-1)?.ramp ? all.at(-2) : all.at(-1)) + 1));
    let s = 0; const line = [], add = (v) => { const w = line.at(-1); if (w) { const d = far(w, v); if (d < 0.3) return; s += d; } line.push(v); };
    all.forEach((p, i) => {
      const pts = p.road && !p.road.kind ? beside(p.pts, SIDE) : p.pts, was = all[i - 1];
      if (was && pts.length) { const u = line.length > 1 ? this.#heading(line, true) : null, v = pts.length > 1 ? this.#heading(pts, false) : null, turn = u && v ? Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) : 0; turns.push(this.#say(s, turn, was, p)); }
      // where two carriageways meet at an angle the inside one starts a few steps back
      let from = 0; const end = line.at(-1);
      if (end && pts.length > 1) { const h = this.#heading(pts, false); while (from < pts.length - 1 && far(pts[from], end) < 45 && (pts[from][0] - end[0]) * h[0] + (pts[from][1] - end[1]) * h[1] < 2) from++; }
      for (let k = from; k < pts.length; k++) add(pts[k]);
    });
    const flat = new Float64Array(line.length * 2); line.forEach(([x, z], i) => { flat[i * 2] = x; flat[i * 2 + 1] = z; });
    return { line: flat, long: s, time, steps: this.#tidy(turns.filter(Boolean)) };
  }

  // two things to do within a few metres are one
  #tidy(steps) {
    const out = [], dull = (t) => t.turn === 'straight';
    for (const t of steps) { const was = out.at(-1); if (was && t.s - was.s < 45 && !was.ramp && !was.exit) { if (dull(t) && !dull(was)) Object.assign(was, { road: t.road, toward: t.toward }); else Object.assign(was, t, { s: was.s }); } else out.push({ ...t }); }
    return out;
  }

  // which way a line runs at one end of it, over its last or first forty metres
  #heading(pts, end) {
    const a = end ? pts.at(-1) : pts[0]; let b = a, run = 0;
    for (let i = 1; i < pts.length && run < 40; i++) { b = end ? pts[pts.length - 1 - i] : pts[i]; run = far(a, b); }
    const l = far(a, b) || 1; return end ? [(a[0] - b[0]) / l, (a[1] - b[1]) / l] : [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }

  // what is said where one road is left for another
  #say(s, turn, was, now) {
    const deg = turn * 180 / Math.PI, sharp = Math.abs(deg), side = deg > 0 ? 'right' : 'left';
    if (now.ramp) { const j = now.exit, to = [...new Set(j.ends.filter(Boolean))]; return now.off ? { s, turn: 'exit', exit: j.no, road: (this.roads[j.small]?.name || j.name).toUpperCase(), toward: (j.down ? [j.place] : to).join(', ') } : { s, turn: side, road: this.roads[j.big].name.toUpperCase(), ramp: true }; }
    if (was.ramp) return was.off ? { s, turn: sharp < 25 ? 'straight' : side, road: now.name } : { s, turn: 'merge', road: now.name };
    if (/RAMP|EXIT| EN\b| ET\b|ENTRANCE/.test(now.name) && now.city) return sharp < 12 && /RAMP|EXIT| EN\b| ET\b|ENTRANCE/.test(was.name) ? null : { s, turn: sharp < 40 ? `slight ${side}` : side, road: now.name, ramp: true };
    if (now.name === was.name && sharp < (now.road && was.road ? 110 : 45)) return null;
    // where interstates part he keeps to one side, however far it bends
    if (now.road && !now.road.kind && was.road && !was.road.kind) return { s, turn: sharp < 12 ? 'straight' : `slight ${side}`, road: now.name };
    return { s, turn: sharp < 22 ? 'straight' : sharp < 48 ? `slight ${side}` : sharp > 155 ? 'back' : side, road: now.name };
  }
}

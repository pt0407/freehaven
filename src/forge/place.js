// Where the forge's models stand in the country: gardens, yards, shop fronts,
// loading docks, street corners, highways, farms and the wild ground between.
// The map is cut into plots, each worth a handful of things. A plot is worked out
// when he comes near and forgotten when he goes, always the same way for the same
// spot. Models are shared along a neighbourhood, so a street is cheap to draw and
// still has its own look.
import * as THREE from 'three';
import { dice, hash, word, PANEL } from './form.js';
import { noise } from '../giga/land.js';
import { RUN } from '../giga/junctions.js';
import { crop, drained } from '../giga/crops.js';
import { Shelf } from './shelf.js';
import { TALL } from './pavement.js';

const CELL = 96, REACH = [92, 235, 980], SOLID = 46, LIT = 95;      // small things, large ones, and what stands on the skyline
// how many panels go up as one piece where the ground is level
const TOGETHER = { picket: 3, plankfence: 3, ironfence: 3, chainlink: 2, gardenwall: 3, railfence: 3, wirefence: 3, hedge: 3, guardrail: 4, jersey: 4 };
// what a car goes through rather than into
const SOFT = new Set(['picket', 'plankfence', 'chainlink', 'railfence', 'wirefence', 'mailbox', 'pathlight', 'wheeliebin', 'bench', 'adirondack', 'patioset', 'wickersofa', 'kettlebbq', 'gasbbq', 'swingset', 'trampoline', 'doghouse', 'wheelbarrow', 'kayaks', 'saleboard', 'kidsbike', 'toys', 'hoop', 'stopsign', 'streetname', 'cone', 'worksdrum', 'barricade', 'milemarker', 'trashbags', 'boxes', 'cart', 'newsbox', 'litterbin', 'picnictable', 'beehives', 'scarecrow', 'coop', 'trellis', 'topiary', 'urn', 'birdbath', 'farmgate', 'crates', 'tyres', 'hydrant', 'pallets', 'mower', 'gate', 'squarebales', 'barrel', 'drums', 'flagpole', 'trough', 'firepit', 'lamppost',
  // and in the city
  'wirebasket', 'aboard', 'cafeset', 'milkcrates', 'bales', 'fruitstall', 'flowerstall', 'planterbox', 'bicycle', 'ebike', 'moped', 'handtruck', 'delivery', 'shopping', 'parksign', 'parkmeter', 'letterbox', 'relaybox', 'firebox', 'payphone', 'busstop', 'foodcart', 'steamstack', 'rocker', 'porchswing', 'headstone', 'plaque', 'churchsign', 'peachstand', 'crabtraps', 'smoker', 'bikehoop', 'hirescooter', 'hirebike', 'skateboard']);
// what stands on a post stops him at the post, this far round it; under these he walks
const POST = { roadlamp: 0.16, crooklamp: 0.24, parksign: 0.06, busstop: 0.07, stopsign: 0.12, streetname: 0.12, lamppost: 0.16, lightmast: 0.35, flagpole: 0.12, hoop: 0.15, milemarker: 0.08, billboard: 0.6, windpump: 1.1, watertower: 2.6, turbine: 2.1 };
const HIGH = { lightmast: 11.5, overhead: 9, roadlamp: 8.9, crooklamp: 7.1, lamppost: 5, flagpole: 9, utilitypole: 11, billboard: 14, watertower: 30, windpump: 12, turbine: 90, palm: 12 };        // metres
const UNDER = new Set(['pergola', 'lagoon', 'shelter', 'shedbay']);
// Georgia's working water: the container port, and where the shrimpers tie up
const QUAYS = { Savannah: { crane: true, many: 9, gap: 97, from: 1900 }, Brunswick: { many: 9, gap: 34 }, Darien: { many: 8, gap: 26 }, 'Tybee Island': { many: 4, gap: 40 }, 'St. Marys': { many: 6, gap: 30 }, 'St. Simons': { many: 3, gap: 40 }, 'Richmond Hill': { many: 2, gap: 40 } };
const upper = (s) => s.toUpperCase().replace(/[^A-Z0-9 .&'/-]/g, '');

export class Places {
  constructor(game) {
    this.game = game;
    this.shelf = new Shelf(game.scene, game.night, { solid: 1200000, leaf: 340000, most: 6000, workers: 2, patches: true });
    this.shelf.wanted = (key) => this.using.has(key);
    this.using = new Map();           // model -> how many plots have asked for it
    this.squares = new Map(); this.grid = [0, 1, 2].map(() => new Map());        // cell -> plots
    this.live = new Set(); this.todo = [];
    this.solid = new Map();           // 8 m square -> things a body or a car can run into
    this.at = new THREE.Vector3(1e9, 0, 0); this.near = new THREE.Vector3(1e9, 0, 0);
    this.many = 0; this.lit = new Set(); this.hard = new Set();
  }

  // ---- what the map hands over ----

  addSquare(key, tile, roads, woods, lots, over = [], decks = [], greens = []) {
    const { fx, fz } = this.game.state, plots = [], put = (ring, x, z, work, about) => { const base = hash(Math.round((x + fx) * 4) * 31 + Math.round((z + fz) * 4)); plots.push({ ring, x, z, work, about, tile, base, seed: hash(base + ring * 7919 + 1) }); };
    for (const h of lots) for (const ring of [0, 1, 2]) put(ring, h.x, h.z, this.#lot, h);
    const ends = new Map();
    for (const [, width, , name, flat, walk, main] of roads) {
      const pts = Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]]);
      if (!walk) { this.#highway(put, pts, width, name); continue; }
      for (const [a, b] of [[pts[0], pts[1]], [pts.at(-1), pts.at(-2)]]) { const k = `${Math.round(a[0])},${Math.round(a[1])}`; if (!ends.has(k)) ends.set(k, { x: a[0], z: a[1], arms: [] }); const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; ends.get(k).arms.push({ x: (b[0] - a[0]) / l, z: (b[1] - a[1]) / l, width, walk, name, main }); }
      put(0, (pts[0][0] + pts.at(-1)[0]) / 2, (pts[0][1] + pts.at(-1)[1]) / 2, this.#kerb, { pts, width, walk, main });
    }
    for (const j of over) for (const way of [1, -1]) { const [x, z] = way > 0 ? j.lo : j.hi; put(2, x - fx, z - fz, this.#exit, { j, way }); }
    // up on the viaducts: lights, and signs for what is ahead and for the ways off
    for (const c of decks) for (const m of c.masts) put(2, m.x, m.z, this.#aloft, m);
    for (const e of ends.values()) if (e.arms.length > 1) put(1, e.x, e.z, this.#corner, e);
    // the wild ground, a patch at a time
    const n = Math.round(tile.size / 48), square = { tile, woods, side: Math.sqrt(woods.length) };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = tile.x0 + (i + 0.5) * 48, z = tile.z0 + (j + 0.5) * 48; put(0, x, z, this.#wild, square); }
    for (const g of greens) for (const ring of [0, 1]) put(ring, g.x, g.z, this.#green, g);
    this.#skyline(put, tile);
    this.#docks(put, tile);
    for (const p of plots) { const g = this.grid[p.ring], k = this.#key(p.x, p.z); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
    this.squares.set(key, plots);
    this.at.x = 1e9;
  }

  // things of a city street, each with its place already: { kind, x, y, z, yaw, few, words }
  addItems(key, items) {
    if (this.squares.has(key)) this.removeSquare(key);
    const plots = new Map(), tile = {}, { fx, fz } = this.game.state;
    for (const t of items) { const ring = t.far || TALL.has(t.kind) ? 1 : 0, i = Math.floor(t.x / 24), j = Math.floor(t.z / 24), k = `${ring}|${i}|${j}`; let p = plots.get(k); if (!p) plots.set(k, p = { ring, x: (i + 0.5) * 24, z: (j + 0.5) * 24, work: this.#set, about: [], tile, base: 0, seed: hash(Math.round((i * 24 + fx) / 8) * 31 + Math.round((j * 24 + fz) / 8) + ring * 7919) }); p.about.push(t); }
    for (const p of plots.values()) { const g = this.grid[p.ring], k = this.#key(p.x, p.z); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
    this.squares.set(key, [...plots.values()]);
    this.at.x = 1e9;
  }
  #set(items) { for (const t of items) this.put(t.kind, t.x, t.z, t.yaw, { few: t.few, seed: t.seed ?? null, words: t.words, y: t.y, k: t.k ?? 1, road: true, flat: true, sink: 0.004 }); }

  removeSquare(key) {
    for (const p of this.squares.get(key) || []) { this.#clear(p); const g = this.grid[p.ring], k = this.#key(p.x, p.z), left = g.get(k)?.filter((q) => q.tile !== p.tile); if (left?.length) g.set(k, left); else g.delete(k); }
    this.squares.delete(key);
    this.at.x = 1e9;
  }

  #key(x, z) { return Math.floor(x / CELL) * 65536 + Math.floor(z / CELL); }

  // the recipes were changed under us: every plot afresh
  remake() { for (const p of [...this.live]) this.#clear(p); this.at.x = 1e9; }

  // ---- as he moves ----

  update(at, budget = 1.5) {
    if (!this.shelf.solid) return;
    if (Math.hypot(at.x - this.at.x, at.z - this.at.z) > 9) {
      this.at.copy(at); this.todo = [];
      for (const p of [...this.live]) if (Math.hypot(p.x - at.x, p.z - at.z) > REACH[p.ring] * 1.16 + 10) this.#clear(p);
      REACH.forEach((reach, ring) => {
        const n = Math.ceil(reach / CELL), ci = Math.floor(at.x / CELL), cj = Math.floor(at.z / CELL);
        for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const p of this.grid[ring].get((ci + a) * 65536 + cj + b) || []) { if (p.things) continue; const d = Math.hypot(p.x - at.x, p.z - at.z); if (d < reach) this.todo.push([d + ring * 30, p]); }
      });
      this.todo.sort((p, q) => q[0] - p[0]);
    }
    // bare ground close by (he has just arrived, or the machine is busy) is worth more of a frame
    const until = performance.now() + (this.todo.length && this.todo[this.todo.length - 1][0] < 60 ? Math.max(budget, 3) : budget);
    while (this.todo.length && performance.now() < until) { const [, p] = this.todo.pop(); if (!p.things) this.#stand(p); }
    this.shelf.update(at);
    if (this.stirred || Math.hypot(at.x - this.near.x, at.z - this.near.z) > 5) this.#touch(at);
    if ((this.tick = (this.tick || 0) + 1) % 600 === 0) this.shelf.tidy(520);
  }

  #stand(p) {
    p.things = []; this.live.add(p);
    this.plot = p; this.r = dice(p.seed);
    p.work.call(this, p.about, p, this.r);
    this.stirred = true;
  }

  #clear(p) {
    if (!p.things) return;
    for (const t of p.things) this.#lift(t);
    p.things = null; this.live.delete(p);
  }

  #lift(t) {
    if (t.gone) return;
    t.gone = true;
    this.#let(t); this.shelf.remove(t);
    const n = this.using.get(t.key) - 1; if (n) this.using.set(t.key, n); else this.using.delete(t.key);
  }

  // out of the way of feet and wheels, and dark
  #let(t) {
    if (t.walls) { this.game.world.dropSegments(t.walls); t.walls = null; for (const k of t.cells) { const l = this.solid.get(k); l.splice(l.indexOf(t), 1); if (!l.length) this.solid.delete(k); } this.hard.delete(t); }
    if (t.tag) { this.game.lamps.drop(t.tag); t.tag = null; this.lit.delete(t); }
  }

  // what is close enough to walk into, and which lamps are lit
  #touch(at) {
    this.near.copy(at); this.stirred = false; let work = 0;
    for (const t of [...this.hard]) if (Math.hypot(t.x - at.x, t.z - at.z) > SOLID + 22 + t.size) this.#let(t);
    for (const t of [...this.lit]) if (!t.walls && Math.hypot(t.x - at.x, t.z - at.z) > LIT + 25) this.#let(t);
    for (const p of this.live) {
      if (Math.abs(p.x - at.x) > 190 || Math.abs(p.z - at.z) > 190) { if (p.ring < 2) continue; }
      for (const t of p.things) {
        if (t.walls || t.gone) continue;
        const d = Math.hypot(t.x - at.x, t.z - at.z); if (d > LIT + (t.size || 0)) continue;
        const m = t.model; if (!m) { this.stirred ||= d < SOLID; continue; }
        t.size = m.size;
        if ((m.stop || SOFT.has(t.kind)) && d < SOLID + m.size * 0.5 && !UNDER.has(t.kind)) { if (++work > 40) { this.stirred = true; return; } this.#wall(t, m); }
        if (m.lights.length && !t.tag && d < LIT) { t.tag = `forge${++this.many}`; this.lit.add(t); const c = Math.cos(t.yaw), s = Math.sin(t.yaw); for (const [x, y, z, rgb, reach] of m.lights) this.game.lamps.add(t.tag, t.x + x * c + z * s, t.y + y, t.z - x * s + z * c, reach, rgb.map((v) => v * 1.15), 0.12, null, y); }
      }
    }
  }

  #wall(t, m) {
    const [x0, y0, z0, x1, y1, z1] = m.box, c = Math.cos(t.yaw), s = Math.sin(t.yaw), k = t.k, w = t.wide * k, thin = z1 - z0 < 0.42, leafy = t.kind === 'hedge' ? 0.8 : 0.92;
    const at = (x, z) => [t.x + x * w * c + z * k * s, t.z - x * w * s + z * k * c], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2 * (thin ? 1 : leafy), hz = (z1 - z0) / 2 * leafy;
    const post = POST[t.kind], thinnish = post < 0.5;
    const ring = t.kind === 'overhead' ? [at(x1 - 0.7, -0.3), at(x1 - 0.2, 0.3)] : post ? (thinnish ? [at(-post, 0), at(post, 0)] : [at(-post, -post), at(post, -post), at(post, post), at(-post, post)]) : thin ? [at(cx - hx, cz), at(cx + hx, cz)] : [at(cx - hx, cz - hz), at(cx + hx, cz - hz), at(cx + hx, cz + hz), at(cx - hx, cz + hz)];
    // a light thing only gives way to a car; it does not hold anyone up. A thing on a roof is no wall downstairs
    t.walls = !m.stop ? [] : ring.length === 2 ? [this.game.world.addWall(...ring[0], ...ring[1], t.y + y1)] : ring.map((a, i) => this.game.world.addWall(...a, ...ring[(i + 1) % 4], t.y + y1));
    for (const w of t.walls) w.base = t.y + y0 * k - 0.9;
    t.cells = new Set(ring.map(([x, z]) => Math.floor(x / 8) * 65536 + Math.floor(z / 8)));
    for (const q of t.cells) { if (!this.solid.has(q)) this.solid.set(q, []); this.solid.get(q).push(t); }
    this.hard.add(t);
  }

  // what a car moving this fast is about to go through; it leaves its place and comes back loose
  *struck(car, dt) {
    if (!this.solid.size) return;
    const lead = 0.06 + dt, x = car.pos.x + car.vel.x * lead, z = car.pos.z + car.vel.y * lead, ci = Math.floor(x / 8), cj = Math.floor(z / 8), seen = new Set();
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const t of [...(this.solid.get(i * 65536 + j) || [])]) {
      if (seen.has(t) || !SOFT.has(t.kind) || !t.walls) continue;
      seen.add(t);
      if (Math.abs(t.y - car.pos.y) > 2.5) continue;
      const [x0, , z0, x1, , z1] = t.model.box, c = Math.cos(t.yaw), s = Math.sin(t.yaw);
      // the nearest spot of it to the car, from the car's side
      const dx = x - t.x, dz = z - t.z, u = Math.max(x0 * t.wide, Math.min(x1 * t.wide, dx * c - dz * s)), v = Math.max(z0, Math.min(z1, dx * s + dz * c)), l = car.local(t.x + u * c + v * s - car.vel.x * lead, t.z - u * s + v * c - car.vel.y * lead);
      if (Math.abs(l.x) > car.halfW + 0.25 || Math.abs(l.z) > car.halfL + 0.3) continue;
      const loose = this.#loose(t), { size } = t.model; this.#lift(t); yield { loose, x: t.x + u * c + v * s, z: t.z - u * s + v * c, y: t.y, kind: t.kind, heavy: ['lamppost', 'patioset', 'trampoline', 'swingset', 'crates', 'drums', 'squarebales', 'coop', 'pallets'].includes(t.kind) ? 0.84 : 0.94, size };
    }
  }

  #loose(t) {
    const g = new THREE.Group(), { box, out } = t.model, mid = new THREE.Vector3((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2);
    ['solid', 'leaf'].forEach((part, i) => { const p = out[1][part] || (i ? null : out[0].solid); if (!p) return; const m = new THREE.Mesh(Shelf.geometry(p), this.shelf.loose()[i]); m.position.copy(mid).negate(); m.castShadow = m.receiveShadow = true; g.add(m); });
    g.rotation.y = t.yaw; g.scale.set(t.k * t.wide, t.k, t.k);
    g.position.copy(mid).applyAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw).add(new THREE.Vector3(t.x, t.y, t.z));
    return g;
  }

  // ---- putting things down ----

  // the number of a model: one of a few this neighbourhood uses
  seed(kind, few = 3, r = this.r) { const { fx, fz } = this.game.state, { x, z } = this.plot; return (hash(Math.floor((x + fx) / 900) * 73 + Math.floor((z + fz) / 900) * 9173 + word(kind)) % 12000) * 8 + r.i(0, few - 1); }

  height(x, z) { return this.game.state.height(x, z); }

  // one thing on the ground. Nothing stands in a road or on a pavement unless told to
  put(kind, x, z, yaw = 0, { few = 3, seed = null, up = 0, y = null, k = 1, wide = 1, words = '', road = false, flat = false, sink = 0.03 } = {}) {
    const { state, boroughs } = this.game;
    if (!road && boroughs.surfaceAt(x, z)) return null;
    const ground = y ?? state.height(x, z); if (ground == null || (y == null && state.water(x, z))) return null;
    // nothing taller than the room there is under an interstate: its top would stand in the road above
    const high = HIGH[kind]; if (high && this.game.viaducts?.over(x, z, ground + up, high * k + 1.6)) return null;
    if (kind === 'flagpole' && !words) words = state.flag(x, z, this.seed(kind, 9) / 9);
    const n = seed ?? this.seed(kind, few), key = Shelf.key(kind, n, words);
    this.using.set(key, (this.using.get(key) || 0) + 1);
    const t = this.shelf.add(kind, n, x, ground + up - sink + (road && !flat ? boroughs.lift(x, z) : 0), z, yaw, { k, wide, words });
    this.plot.things.push(t);
    return t;
  }

  // a run of panels from one spot to another, its fronts to the right of the way it goes
  run(kind, ax, az, bx, bz, o = {}) {
    const l = Math.hypot(bx - ax, bz - az), w = PANEL[kind], n = Math.max(1, Math.round(l / w)); if (l < w * 0.6) return;
    const seed = o.seed ?? this.seed(kind, o.few ?? 3), yaw = Math.atan2(az - bz, bx - ax);
    this.lay(kind, n, (t) => [ax + (bx - ax) * t, az + (bz - az) * t], () => yaw, { ...o, seed, wide: l / n / w });
  }

  // `n` panels along a line: a few at a time where the ground is level, one by one
  // where it is not. `shut`: where none may stand
  lay(kind, n, at, yaw, o, shut) {
    const most = TOGETHER[kind] || 1, open = this.game.boroughs, stop = (i) => { const [x, z] = at((i + 0.5) / n); return shut?.(x, z) || (!o.road && open.surfaceAt(x, z)); };
    for (let i = 0; i < n;) {
      if (stop(i)) { i++; continue; }
      let m = 1;
      for (; m < most && i + m < n && !stop(i + m); m++) { /* another beside it */ }
      if (m === most) { const [p, q, r] = [i, i + m / 2, i + m].map((k) => at(k / n)), a = this.height(...p), b = this.height(...q), c = this.height(...r); if (a == null || b == null || c == null || Math.max(a, b, c) - Math.min(a, b, c) > 0.11 || Math.hypot((p[0] + r[0]) / 2 - q[0], (p[1] + r[1]) / 2 - q[1]) > 0.06) m = 1; } else m = 1;
      const t = (i + m / 2) / n, [x, z] = at(t); this.put(kind, x, z, yaw(t), m > 1 ? { ...o, words: `*${m}` } : o); i += m;
    }
  }

  // ---- houses and shops ----

  #lot(h, p, dr) {
    const { homes, state } = this.game, m = homes.library.list[h.id], model = homes.models[h.id]; if (!model) return;
    const { plan } = model, own = dice(hash(p.base + 5)), c = Math.cos(h.yaw), s = Math.sin(h.yaw), ring = p.ring;
    const wx = h.x + state.fx, wz = h.z + state.fz, { warm = 0.5, damp = 0.5 } = p.tile.climate || {}, sun = warm > 0.76, dry = damp < 0.34, cold = warm < 0.55;
    const rich = noise(wx / 1500, wz / 1500, 71) * 0.5 + 0.5 + (h.zone === 1 ? -0.2 : 0) + (own() - 0.5) * 0.3;
    const side = m.flip ? -1 : 1, home = -((m.garage + m.wing) / 2) * side, hw = m.w / 2, hd = m.d / 2, left = -m.wide / 2, right = m.wide / 2;
    const W = (u, v) => [h.x + u * c + v * s, h.z - u * s + v * c], put = (kind, u, v, yaw = 0, o) => this.put(kind, ...W(u, v), h.yaw + yaw, o), run = (kind, u0, v0, u1, v1, o) => this.run(kind, ...W(u0, v0), ...W(u1, v1), o);
    // where the building ends at each spot along it, steps and porches counted
    const front = (u) => plan.floors.reduce((n, f) => (f[0] - 0.35 < u && f[1] + 0.35 > u ? Math.max(n, f[3]) : n), Math.abs(u - home) < hw ? hd : m.garage ? hd - 0.6 : hd * 0.4), rear = (u) => plan.floors.reduce((n, f) => (f[0] - 0.35 < u && f[1] + 0.35 > u ? Math.min(n, f[2]) : n), -hd);
    const doors = plan.doors.map((d) => ({ u: d.x + d.tx * d.w / 2, v: d.z + d.tz * d.w / 2 })), door = doors.filter((d) => d.v > hd - 1.2).sort((a, b) => b.v - a.v)[0], back = doors.filter((d) => d.v < -hd + 1.2)[0];
    const about = { h, m, p, ring, own, r: dr, put, run, W, side, home, hw, hd, left, right, front, rear, door, back, sun, dry, cold, warm, damp, rich, plan, south: p.tile.climate?.south, pave: hd + h.back, gu: home + side * (hw + m.garage / 2), roof: h.y + m.base + m.floors * m.high };
    // what is on a flat roof
    if (ring === 1 && m.roof.type === 'flat' && h.zone > 1) { const n = m.wide > 30 ? 4 : m.wide > 14 ? 2 : 1; for (let i = 0; i < n; i++) put('rooftopac', left + m.wide * (i + 0.5) / n + dr.n(-1, 1), dr.n(-hd * 0.4, hd * 0.2), dr.pick([0, Math.PI / 2]), { y: h.y + m.eave - 0.72, sink: 0 }); }
    if (h.zone === 0 || h.zone === 1 || h.zone === 6) this.#garden(about); else if (h.zone === 7) this.#barnyard(about); else if (h.zone === 5) this.#church(about); else if (h.zone === 8) this.#courthouse(about); else this.#trade(about);
  }

  #garden(a) {
    const { h, m, ring, own, r, put, run, side, home, hw, hd, left, right, front, rear, door, back, sun, dry, cold, rich, gu, pave, south } = a, PI = Math.PI, inner = h.zone === 1, rural = h.zone === 6, wealthy = rich > 0.72, poor = rich < 0.3, trailer = m.kind === 'trailer';
    if (ring === 2) { if (rural && own.chance(0.3)) put('windpump', left - 16, -hd - 22, own() * 6); return; }
    const lx = left - h.gap / 2 + 0.2, rx = right + h.gap / 2 - 0.2, deep = Math.min(h.rear - 0.4, inner ? 13 : 17 + own() * 4), bz = -hd - deep, drive = m.garage ? [gu - 2.9, gu + 2.9] : null, onDrive = (u, k = 0) => drive && u > drive[0] - k && u < drive[1] + k, atDoor = (u, k = 1.1) => door && Math.abs(u - door.u) < k;
    // ---- which fence, hedge and planting this household has ----
    const fence = rural ? (own.chance(0.5) ? 'railfence' : null) : deep < 5 ? null : own.chance(poor ? 0.75 : 0.82) ? (sun || dry ? own.pick(['gardenwall', 'plankfence', 'plankfence', wealthy ? 'gardenwall' : 'chainlink']) : poor ? own.pick(['chainlink', 'chainlink', 'plankfence']) : own.pick(['plankfence', 'plankfence', 'picket', wealthy ? 'ironfence' : 'plankfence'])) : null;
    const edge = rural ? null : own.chance(wealthy ? 0.62 : 0.26) ? (wealthy ? (sun ? own.pick(['gardenwall', 'hedge', 'hedge']) : own.pick(['ironfence', 'hedge', 'gardenwall'])) : poor ? 'chainlink' : own.pick(['picket', 'hedge', 'picket', 'ironfence'])) : null;
    const plants = south ? (south.low === 'FL' ? ['palmetto', 'shrub', 'agave', 'flowerbed', 'palmetto', 'fern'] : south.region === 'lowcountry' ? ['palmetto', 'shrub', 'fern', 'flowerbed', 'shrub'] : ['shrub', 'shrub', 'fern', 'flowerbed', 'hedge']) : dry ? ['agave', 'shrub', 'boulder', 'tallgrass'] : sun ? ['shrub', 'palmetto', 'fern', 'agave', 'shrub'] : cold ? ['shrub', 'fern', 'shrub', 'tallgrass'] : ['shrub', 'shrub', 'fern', 'tallgrass'];
    const extras = own.i(0, 9), swim = !inner && !rural && deep > 12 && m.wide > 12 && own.chance(sun ? 0.55 : dry ? 0.4 : wealthy ? 0.35 : 0.06), seedF = this.seed(fence || 'x', 3, own);

    if (ring === 1) {
      // round the back: fence, shed, pool, pergola
      if (fence) {
        const v0 = -hd + (inner ? 1 : 3), o = { seed: seedF };
        run(fence, lx, bz, lx, v0, o); run(fence, rx, v0, rx, bz, o); if (!rural || own.chance(0.5)) run(fence, rx, bz, lx, bz, o);
        if (!rural) { if (left - lx > 1.6) run(fence, lx, v0, left - 0.2, v0, o); if (rx - right > 1.6) run(fence, right + 0.2, v0, rx, v0, o); }
      }
      if (edge) {
        const v = pave - 0.35, o = { seed: this.seed(edge, 2, own) };
        const cuts = [[lx, lx]]; for (const [p, q] of [drive && [drive[0] - 0.4, drive[1] + 0.4], door && [door.u - 1, door.u + 1]].filter(Boolean).sort((x, y) => x[0] - y[0])) { if (p < cuts.at(-1)[1] + 0.5) cuts.at(-1)[1] = Math.max(q, cuts.at(-1)[1]); else cuts.push([p, q]); } cuts.push([rx, rx]);
        for (let i = 1; i < cuts.length; i++) run(edge, cuts[i - 1][1], v, cuts[i][0], v, o);
        if (edge === 'gardenwall' || edge === 'ironfence' || (wealthy && edge === 'hedge')) { const seed = this.seed('pillar', 2, own); for (const [p, q] of cuts.slice(1, -1)) for (const u of [p, q]) put('pillar', u, v, 0, { seed }); if (drive && wealthy && own.chance(0.6)) { const w = drive[1] - drive[0] - 0.2; put('gate', (drive[0] + drive[1]) / 2, v, 0, { seed: this.seed('gate', 2, own), words: w.toFixed(1) }); } }
      }
      const yard = [];           // what stands where, so that nothing overlaps
      const free = (u, v, q) => u > lx + q && u < rx - q && v > bz + q && v < -hd - 1.2 - q * 0.5 && !yard.some(([a, b, c]) => Math.hypot(a - u, b - v) < c + q), spot = (kind, q, yaw = 0, o, tries = 8) => { for (let i = 0; i < tries; i++) { const u = r.n(lx + q, rx - q), v = r.n(bz + q, -hd - 1 - q); if (!free(u, v, q)) continue; yard.push([u, v, q]); return put(kind, u, v, yaw, o); } return null; };
      if (back) yard.push([back.u, -hd - 3, 2.6]);
      if (swim) { const v = Math.max(bz + 4.2, -hd - 8.4); yard.push([home, v, 6]); put('lagoon', home, v, 0, { few: 4, sink: 0.02 }); }
      if (deep > 7 && own.chance(rural ? 0.6 : sun ? 0.25 : 0.45)) { const u = own.chance(0.5) ? lx + 2.6 : rx - 2.6; yard.push([u, bz + 2.2, 2.6]); put('shed', u, bz + 2.2, u < 0 ? PI / 2 * 0 : 0); }
      if (!swim && deep > 8 && !poor && own.chance(0.24)) spot('pergola', 2.8);
      if (!inner && deep > 9) { if (extras === 1) spot('trampoline', 2.3); if (extras === 2) spot('swingset', 2.7, r() * 6); if (extras === 3 && !swim && !cold) spot('pool', 3.2); }
      if (extras === 4 && m.garage && rx - right > 3) put('boattrailer', side > 0 ? right + 1.7 : left - 1.7, hd - 5.5, 0);
      if (extras === 5 && (rural || rx - right > 3.4)) put('camper', side > 0 ? right + 2 : left - 2, hd - 5, 0);
      if (rural || (dry && extras === 6)) put('propane', left - 3.5, -hd * 0.3, PI / 2);
      for (let i = 0, n = rural ? 4 : r.i(2, 5); i < n; i++) { const u = r.chance(0.5) ? lx + 1 : rx - 1; put(r.pick(plants), u, r.n(bz + 1, -hd), r() * 6); }
      // a clipped hedge or a border right under the front windows
      const under = own.pick(wealthy ? ['hedge', 'hedge', 'shrub'] : dry ? ['agave', 'shrub', null] : ['hedge', 'shrub', 'shrub', null]), seed = this.seed(under || 'x', 2, own);
      if (under && !trailer) { const step = under === 'hedge' ? 2 : 1.5; for (let u = home - hw + step * 0.55; u < home + hw - step * 0.4; u += step) if (!atDoor(u, under === 'hedge' ? 2.1 : 1.8) && !onDrive(u, 0.8)) { const v = front(u) + (under === 'hedge' ? 0.62 : 0.85); if (v < pave - 1.4) put(under, u, v, under === 'hedge' ? 0 : r() * 6, { seed, k: under === 'hedge' ? 0.62 : r.n(0.6, 0.85) }); } }
      if (rural) { if (own.chance(0.4)) put('watertrough', left - 9, -hd - 9, own()); if (own.chance(0.3)) put('coop', right + 9, -hd - 7, own() * 6); if (own.chance(0.25)) put('beehives', left - 12, -hd - 14, 0.3); if (own.chance(0.25)) put('well', left - 5, hd + 3, 0); if (own.chance(0.35)) put('tractor', right + 7, -hd - 13, own() * 6); if (poor) { put('tyres', right + 4, -hd - 4); put('drums', right + 6, -hd - 6); } }
      if (own.chance(0.05) && !inner) put('saleboard', lx + 3, pave - 1.2, PI);
      return;
    }

    // ---- small things, seen from close by ----
    if (door && !trailer) {
      const f = front(door.u) + 0.72, end = pave + 0.3, n = Math.max(1, Math.round((end - f) / 1.5)), seed = this.seed('walkway', 3, own);
      for (let i = 0; i < n; i++) put('walkway', door.u, f + (i + 0.5) * (end - f) / n, 0, { seed, k: 1, sink: 0.02, road: i === n - 1 ? false : false });
      if (!poor && own.chance(wealthy ? 0.95 : 0.55)) { const q = this.seed('pathlight', 2, own); for (let v = f + 0.4, i = 0; v < end - 0.7; v += 1.9, i++) for (const g of wealthy ? [-1, 1] : [i % 2 ? 1 : -1]) put('pathlight', door.u + g * 0.92, v, 0, { seed: q }); }
      const at = front(door.u) + 0.42, pot = own.i(0, 3), q = this.seed(pot === 1 ? 'topiary' : 'urn', 3, own); if (pot < 2) for (const g of [-1, 1]) put(pot === 1 ? 'topiary' : 'urn', door.u + g * 1.25, at, 0, { seed: q });
      // beds along the walk and at the corner of the lawn
      if (own.chance(dry ? 0.25 : 0.62)) { const q2 = this.seed('flowerbed', 3, own); for (const g of [-1, 1]) if (!onDrive(door.u + g * 2.6, 1)) put('flowerbed', door.u + g * 2.5, (f + end) / 2 + g * 0.6, PI / 2, { seed: q2, k: 0.85 }); }
      if (wealthy && end - f > 5 && own.chance(0.4)) { const u = door.u + (onDrive(door.u + 4.5, 2) ? -4.4 : 4.4); put(own.pick(['fountain', 'fountain', 'birdbath', 'urn']), u, (f + end) / 2, 0); for (let i = 0; i < 5; i++) put('flowerbed', u + Math.cos(i * 1.257) * 2.5, (f + end) / 2 + Math.sin(i * 1.257) * 2.2, PI / 2 - i * 1.257, { k: 0.62 }); }
    }
    // somebody sits out here of an evening
    const sits = south && door && { full: 1, deep: 1, piers: 1, stacked: 1, columns: 1, deck: 1 }[m.recipe.porch];
    if (sits && own.chance(0.85)) { const y = h.y + m.base, v = hd + 0.85, seed = this.seed('rocker', 3, own), away = door.u < home ? 1 : -1; for (let i = 0; i < (m.kind === 'antebellum' ? 4 : 2); i++) { const u = m.kind === 'antebellum' ? door.u + (i % 2 ? 1 : -1) * (2.4 + (i >> 1) * 1.5) : door.u + away * (1.5 + i * 1.05); if (front(u) > hd + 1) put('rocker', u, v, own.n(-0.2, 0.2), { seed, y, sink: 0 }); } if (own.chance(0.4) && front(door.u - away * 2) > hd + 1 && hw > 4) put('porchswing', door.u - away * 2.1, v - 0.1, 0, { y, sink: 0 }); }
    if (!inner) put('mailbox', drive ? drive[0] - 0.7 : (door?.u ?? 0) + 1.8, rural ? pave - 1 : pave - 0.5, 0, { few: 5 });
    if (m.garage) { const u = gu + side * (m.garage / 2 + 0.6); put('wheeliebin', u, hd - 1.8, side * PI / 2, { few: 4 }); if (own.chance(0.16)) put('hoop', gu - side * 3.3, hd + 1.4, 0); if (own.chance(0.4)) put('shrub', gu + side * 3.7, hd + 0.6, r() * 6, { k: 0.75 }); } else put('wheeliebin', home - side * (hw + 0.55), hd * 0.2, -side * PI / 2, { few: 4 });
    const wall = home - side * (hw + (m.wing && 0)); put('acunit', wall - side * 0.95, -hd * 0.45, 0); if (own.chance(0.6)) put('hosereel', wall - side * 0.4, hd * 0.45, -side * PI / 2); if (own.chance(0.3)) put('trellis', wall - side * 0.22, -hd * 0.05, -side * PI / 2);
    if (cold && own.chance(0.4)) put('logpile', wall - side * 0.6, -hd * 0.85, -side * PI / 2);
    // the terrace
    const bu = back?.u ?? home, bv = rear(bu) - 2.6;
    if (deep > 5 && !trailer) { put(own.pick(['patioset', 'patioset', 'picnictable', 'wickersofa']), bu + r.n(-0.6, 0.6), bv, r() * 6, { few: 4 }); put(own.pick(['kettlebbq', 'gasbbq', 'kettlebbq']), bu + own.pick([-2.6, 2.6]), bv + 0.9, PI + r.n(-0.4, 0.4)); if (own.chance(0.35)) for (const g of [-1, 1]) put('adirondack', bu + 4 + g * 0.6, bv - 1, PI + g * 0.3); if (own.chance(0.25)) put('firepit', bu - 4, bv - 1.8); }
    const kids = own.i(0, 7); if (kids === 0) put('toys', home + r.n(-3, 3), -hd - 6, r() * 6); if (kids < 2) put('kidsbike', (door?.u ?? 0) + 2.4, front(home) + 1.7, r() * 6); if (kids === 2) put('doghouse', rx - 1.4, bz + 1.6, r.n(-0.5, 0.5)); if (kids === 3) put('wheelbarrow', lx + 1.4, -hd - 5, r() * 6); if (kids === 4) put('mower', rx - 1.8, -hd - 4, r() * 6); if (kids === 5 && sun) put('kayaks', wall - side * 1.2, -hd * 0.8, PI / 2);
    if (own.chance(0.08) && !inner) put('flagpole', lx + 2.4, pave - 2, 0);
    // the lawn's own planting, thickest at the corners
    for (let i = 0, n = wealthy ? 9 : poor ? 2 : 5; i < n; i++) { const u = r.chance(0.6) ? (r.chance(0.5) ? lx + r.n(0.4, 1.6) : rx - r.n(0.4, 1.6)) : r.n(lx + 1, rx - 1), v = r.n(hd + 1.6, pave - 0.9); if (onDrive(u, 1.1) || atDoor(u, 1.9) || v < front(u) + 1.2) continue; put(r.pick(plants), u, v, r() * 6, { k: r.n(0.5, 0.9) }); }
    if (own.chance(0.45)) for (let i = 0; i < 2; i++) put('uplight', home + r.n(-hw, hw), front(home) + 1.9 + r(), PI);
    if (south && !inner && own.chance(0.1)) put('smoker', home + 2, -hd - 5.5, r() * 6);
    if (rural) { put('logpile', left - 2, -hd - 2, r() * 6); if (own.chance(0.4)) put('wheelbarrow', left - 4, -hd - 4, r() * 6); }
  }

  #barnyard({ ring, own, r, put, hd, left, right, m, dry, damp, south }) {
    if (south?.low && ring === 1) { if (own.chance(0.5)) put('tobaccobarn', left - 13, -hd - 8, own.n(-0.3, 0.3)); if (own.chance(0.6)) for (let i = 0; i < 5; i++) put('cottonmodule', right + 13, -8 + i * 2.7, Math.PI / 2, { few: 2 }); }
    if (ring === 2) { if (own.chance(0.62)) put('grainbin', right + 9, own.n(-4, 4), 0, { few: 4 }); if (own.chance(0.35)) put('silo', left - 6, -hd + 3, 0, { few: 3 }); if (dry && own.chance(0.4)) put('windpump', left - 14, 6, own() * 6); return; }
    if (ring === 1) {
      if (own.chance(0.75)) put('tractor', r.n(-3, 3), hd + 6, r.n(-0.6, 0.6), { few: 4 }); put('plough', left - 3, hd - 4, r() * 6); put('squarebales', right + 2.6, hd - 3, Math.PI / 2, { few: 4 });
      for (let i = 0; i < 5; i++) put('roundbale', left - 5 - (i % 3) * 1.8, -hd * 0.4 + Math.floor(i / 3) * 1.7, Math.PI / 2, { few: 4 }); put('watertrough', right + 5, -hd - 5, r());
      if (own.chance(0.4)) put('coop', left - 6, hd + 5, r() * 6); if (own.chance(0.5)) put('drums', right + 1.4, 1, 0); return;
    }
    put('pallets', right + 1.6, -2, r()); put('crates', right + 1.6, -5, Math.PI / 2); put('barrel', left - 0.9, hd - 1); put('tyres', left - 1.2, 0); put('wheelbarrow', r.n(-3, 3), hd + 3, r() * 6); if (damp > 0.4) put('trough', left - 1, -3, Math.PI / 2); void m;
  }

  #church({ ring, own, r, put, run, hd, left, right, door, pave, h, south }) {
    if (ring === 2) return;
    if (south && ring === 1) { put('churchsign', (door?.u ?? 0) - 5.2, pave - 1.6, 0.25); if (own.chance(0.6)) for (let i = 0; i < 3; i++) put('graves', right + 6 + (i % 2) * 7.4, -hd + 4 + Math.floor(i / 2) * 7.4, 0); }
    if (ring === 1) { run('hedge', left - 3, pave - 0.6, (door?.u ?? 0) - 1.6, pave - 0.6, { k: 0.7 }); run('hedge', (door?.u ?? 0) + 1.6, pave - 0.6, right + 3, pave - 0.6, { k: 0.7 }); for (let i = 0; i < 6; i++) put('shrub', (i % 2 ? left - 1 : right + 1), -hd + i * 3, r() * 6); return; }
    const u = door?.u ?? 0; for (let v = hd + 1; v < pave; v += 1.5) put('walkway', u, v, 0, { seed: this.seed('walkway', 1, own), sink: 0.02 });
    for (const g of [-1, 1]) { put('lamppost', u + g * 1.7, pave - 1.4, 0, { seed: this.seed('lamppost', 1, own) }); put('urn', u + g * 1.5, hd + 1.3, 0, { seed: this.seed('urn', 1, own) }); put('flowerbed', u + g * 3.4, hd + 1.1, 0); } put('bench', u + 4.5, hd + 4, Math.PI); if (own.chance(0.5)) put('flagpole', left, hd + 4, 0); void h;
  }

  // the county's courthouse on its lawn: walks to the door, a soldier in stone, plaques
  #courthouse({ ring, own, put, hd, left, right, door, pave }) {
    const PI = Math.PI, u = door?.u ?? 0; if (ring === 2) return;
    if (ring === 1) { put('statue', u, pave - 5, 0); put('flagpole', u - 5.5, hd + 6, 0); put('flagpole', u + 5.5, hd + 6, 0); for (let q = left; q < right; q += 1.7) if (Math.abs(q - u) > 6.6) put('shrub', q, hd + 1, q * 7, { k: 0.72, seed: this.seed('shrub', 1, own) }); return; }
    for (let v = hd + 4.6; v < pave + 1; v += 3) if (Math.abs(v - pave + 5) > 2.4) put('brickwalk', u, v, 0, { few: 1, sink: 0.02 });
    for (const g of [-1, 1]) { for (const v of [hd + 7, pave - 2]) put('lamppost', u + g * 2.1, v, 0, { few: 1 }); put('bench', u + g * 2.6, pave - 7.5, -g * PI / 2, { few: 1 }); put('bench', u + g * 9, hd + 5, 0, { few: 1 }); put('flowerbed', u + g * 3.2, pave - 4.8, PI / 2, { few: 1 }); put('urn', u + g * 4.4, hd + 3.8, 0, { few: 1 }); }
    put('plaque', u + 4.4, pave - 0.9, 0); put('newsbox', u - 4.4, pave + 0.2, 0, { road: true }); put('bench', left - 5, 0, -PI / 2); put('bench', right + 5, 0, PI / 2);
  }

  // a square nobody built on: walks that cross under the oaks to something in the middle
  #green(g, p, r) {
    const PI = Math.PI, c = Math.cos(g.yaw), s = Math.sin(g.yaw), hw = g.w / 2, hh = g.h / 2, own = dice(hash(g.seed + 3)), put = (kind, u, v, yaw = 0, o) => this.put(kind, g.x + u * c - v * s, g.z + u * s + v * c, yaw - g.yaw, o), one = { few: 1 };
    if (g.sort === 'court') { if (p.ring === 0) { put('plaque', -hw + 3, hh - 1.2, 0); put('bench', hw - 4, hh - 5, PI); for (const e of [-1, 1]) { for (let u = 16; u < hw; u += 3) put('brickwalk', e * u, 0, PI / 2, one); for (const u of [22, hw - 14]) { put('lamppost', e * u, 2.1, 0, one); put('bench', e * (u + 5), -2.5, 0, one); } put('litterbin', e * (hw - 9), 2.2, 0, one); } } return; }
    if (g.sort === 'graves') {
      if (p.ring) { for (let i = 0, n = Math.floor(g.w / 8.4); i < n; i++) for (let j = 0, m = Math.floor(g.h / 8.6); j < m; j++) { const u = -hw + (i + 0.5) * g.w / n, v = -hh + (j + 0.5) * g.h / m; if (Math.abs(u) > 3 && Math.abs(v) > 3 && own.chance(0.62)) put('graves', u, v, own.pick([0, PI / 2, PI]), { few: 6 }); } for (const e of [-1, 1]) { const at = (u, v) => [g.x + u * c - v * s, g.z + u * s + v * c], o = { few: 1 }; this.run('ironfence', ...at(-hw, e * hh), ...at(-2, e * hh), o); this.run('ironfence', ...at(2, e * hh), ...at(hw, e * hh), o); this.run('ironfence', ...at(e * hw, -hh), ...at(e * hw, hh), o); } return; }
      for (let v = -hh + 1.5; v < hh; v += 3) put('brickwalk', 0, v, 0, one); for (let i = 0; i < 26; i++) { const u = r.n(-hw + 2, hw - 2), v = r.n(-hh + 2, hh - 2); if (Math.abs(u) > 2.4) put('headstone', u, v, own.pick([0, 0, PI]), { few: 9 }); } put('plaque', 3, hh - 1, 0); return;
    }
    const park = g.sort === 'park', big = park && g.seed % 3 === 0, middle = big ? 'fountain' : own.pick(['statue', 'statue', 'fountain', 'plaque']);
    if (p.ring) {
      if (!park || big) put(middle, 0, 0, 0, { ...one, k: big ? 1.7 : 1.15 });
      // clipped box and azaleas round the middle
      for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * PI * 2, q = big ? 10.5 : 7.4; if (Math.min(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) < 0.26) continue; put(i % 4 === 1 ? 'shrub' : 'hedge', Math.cos(a) * q, Math.sin(a) * q, PI / 2 - a, { few: 1, k: 0.62 }); }
      for (const a of [-1, 1]) for (const b of [-1, 1]) { put('lamppost', a * 2.2, b * hh * 0.55, 0, one); put('lamppost', a * hw * 0.55, b * 2.2, 0, one); for (let i = 0; i < 3; i++) put('shrub', a * (hw - 2 - i * 1.7), b * (hh - 1.8), i, { few: 2, k: 0.9 }); }
      return;
    }
    // the walks: one each way, and a ring about the middle
    const inner = big ? 7.4 : 4.6; for (let v = inner + 1.5; v < hh; v += 3) for (const e of [-1, 1]) put('brickwalk', 0, v * e, 0, one); for (let u = inner + 1.5; u < hw; u += 3) for (const e of [-1, 1]) put('brickwalk', u * e, 0, PI / 2, one);
    for (let i = 0, n = Math.round(inner * 2 * PI / 2.9); i < n; i++) { const a = i / n * PI * 2; put('brickwalk', Math.cos(a) * inner, Math.sin(a) * inner, -a, { few: 1, wide: 0.92 }); }
    // benches along them, with their backs to the grass
    const seat = this.seed('bench', 1, own); for (let v = inner + 4; v < hh - 3; v += 8.5) for (const e of [-1, 1]) for (const f of [-1, 1]) if (own.chance(0.8)) put('bench', f * 1.95, v * e, -f * PI / 2, { seed: seat }); for (let u = inner + 5; u < hw - 3; u += 9) for (const e of [-1, 1]) if (own.chance(0.7)) put('bench', u * e, 1.95, PI, { seed: seat });
    for (const e of [-1, 1]) { put('plaque', 3.1, e * (hh - 0.9), e > 0 ? 0 : PI, { few: 4 }); put('wirebasket', -1.9, e * (hh - 2.4), 0, one); for (let i = 0; i < 4; i++) put('flowerbed', e * (inner + 1.6 + i * 1.2), (i % 2 ? 1 : -1) * (inner + 1.4), 0, { few: 2 }); }
    for (let i = 0; i < 12; i++) { const u = r.n(-hw + 2, hw - 2), v = r.n(-hh + 2, hh - 2); if (Math.min(Math.abs(u), Math.abs(v)) > 4) put(r.pick(['shrub', 'flowerbed', 'shrub']), u, v, r() * 6, { k: r.n(0.7, 1) }); }
  }

  // shops, filling stations, motels, warehouses
  #trade({ h, m, ring, own, r, put, run, hd, left, right, pave, door, sun, dry }) {
    const PI = Math.PI, zone = h.zone, works = zone === 4 || m.kind === 'warehouse', main = zone === 2;
    if (ring === 2) { if (works && own.chance(0.4)) put('container', left - 6, -hd + 4, 0); return; }
    if (main) {
      if (ring) return;
      const u = door?.u ?? 0; if (own.chance(0.6)) for (const g of [-1, 1]) put(own.chance(0.5) ? 'topiary' : 'trough', u + g * 1.4, hd + 0.55, 0, { road: true, k: 0.85, seed: this.seed('topiary', 2, own) });
      if (own.chance(0.35)) put('bench', u + 2.8, hd + 0.5, 0, { road: true }); if (own.chance(0.3)) put('newsbox', left + 1, hd + 0.45, 0, { road: true }); if (own.chance(0.2)) put('vending', right - 1, hd + 0.5, 0, { road: true }); put('dumpster', 0, -hd - 1.6, PI, { few: 4 }); put('trashbags', 2.4, -hd - 1, 0, { few: 5 }); put('boxes', -2.2, -hd - 0.8); return;
    }
    if (ring === 1) {
      for (let i = 0, n = m.wide > 30 ? 3 : 1; i < n; i++) put('dumpster', left + 3 + i * m.wide * 0.3, -hd - 2, PI, { few: 4 });
      if (m.wide > 24 || works) { const n = Math.max(2, Math.round(m.wide / 24)); for (let i = 0; i < n; i++) put('lightmast', left + m.wide * (i + 0.5) / n, pave - 5, PI, { seed: this.seed('lightmast', 1, own) }); }
      if (works) { run('chainlink', left - 5, -hd - 9, left - 5, hd + 6, { seed: this.seed('chainlink', 1, own) }); run('chainlink', right + 5, hd + 6, right + 5, -hd - 9, { seed: this.seed('chainlink', 1, own) }); run('chainlink', right + 5, -hd - 9, left - 5, -hd - 9, { seed: this.seed('chainlink', 1, own) }); for (let i = 0; i < 3; i++) if (own.chance(0.7)) put('container', left + 6 + i * 13, -hd - 5, PI / 2, { few: 5 }); put('pipes', right - 6, -hd - 5, PI / 2); put('spool', right + 2.4, 0); put('generator', right + 2.2, -6, PI / 2); }
      // a planted strip between the car park and the pavement
      const strip = dry ? ['agave', 'boulder', 'shrub'] : sun ? ['palmetto', 'shrub', 'hedge'] : ['hedge', 'shrub', 'hedge'], kind = own.pick(strip); for (let u = left - 2; u < right + 2; u += kind === 'hedge' ? 2 : 3.2) if (Math.abs(u) > 5.5) put(kind, u, pave - 1.1, 0, { k: kind === 'hedge' ? 0.6 : 0.7, seed: this.seed(kind, 2, own) });
      put('cabinet', right + 2.4, -hd * 0.2, PI / 2); if (m.kind === 'gas') put('propane', right + 3, hd - 4, PI / 2); return;
    }
    const f = hd + 0.75, u0 = door?.u ?? 0;
    if (works) { for (let i = 0; i < 6; i++) put(r.pick(['pallets', 'crates', 'drums', 'pallets', 'boxes', 'cone', 'spool', 'tyres']), left + r() * m.wide, -hd - r.n(1.2, 3), r() * 6, { few: 5 }); put('barrel', left - 0.8, 0); put('worksdrum', left - 2, hd + 3); return; }
    put('litterbin', u0 + 2, f, 0, { few: 2 }); if (m.kind === 'gas' || m.kind === 'strip') { put('icebox', u0 - 3.6, f - 0.1, 0); put('newsbox', u0 + 3.4, f - 0.1, 0); } if (m.kind === 'gas' || m.kind === 'motel') put('vending', u0 + 5, f - 0.15, 0, { few: 4 });
    if (m.kind === 'strip' || m.kind === 'bigbox') { for (let i = 0; i < 3; i++) put('cart', u0 - 6 - i * 1.4, f + 0.8 + r(), r.n(-0.3, 0.3), { few: 4 }); for (let i = 0; i < 4; i++) put('cart', left + r() * m.wide, hd + r.n(6, 15), r() * 6, { few: 4 }); put('bikerack', u0 + 6.5, f + 0.2, 0); put('bench', u0 + 9, f, 0); }
    if (m.kind === 'diner' || m.kind === 'burger') { put('picnictable', right + 2.6, hd - 2, r()); put('bench', u0 - 2.6, f, 0); } for (const g of [-1, 1]) put(own.chance(0.5) ? 'urn' : 'topiary', u0 + g * 1.6, f - 0.1, 0, { seed: this.seed('urn', 2, own) });
    put('trashbags', left + 5.4, -hd - 1.4, 0, { few: 5 }); put('boxes', left + 7.2, -hd - 1); put('pallets', right - 2, -hd - 1.4); if (own.chance(0.3)) put('cone', u0 + r.n(-6, 6), hd + 7);
  }

  // ---- streets ----

  // names on the corner post, and who gives way
  #corner({ x, z, arms }, p, r) {
    const names = [...new Set(arms.map((a) => a.name))].filter(Boolean); if (arms.length < 2) return;
    const a = arms[0], b = arms.find((q) => Math.abs(q.x * a.x + q.z * a.z) < 0.6); if (!b) return;
    // the corner between two arms: out along the bisector to the back of the pavement
    const at = (p, q, d = 0) => { const s = p.x * q.z - p.z * q.x, k = (e, f) => (f.width / 2 + f.walk + d) / Math.abs(s) , u = k(p, q), v = k(q, p); return [x + p.x * u + q.x * v, z + p.z * u + q.z * v]; };
    const [px, pz] = at(a, b, -0.6); if (names.length > 1) this.put('streetname', px, pz, Math.atan2(a.z, -a.x) + Math.PI / 2 * 0, { few: 1, road: true, words: `${upper(a.name)};${upper(b.name)}` });
    const lights = arms.length > 2 && arms.some((q) => q.width >= 12.8);        // as signals.js has it
    if (!lights && arms.length > 2) for (const q of arms) {
      const across = arms.filter((o) => Math.abs(o.x * q.x + o.z * q.z) < 0.6); if (!across.length) continue;
      const wide = Math.max(...across.map((o) => o.width / 2 + o.walk)), d = wide + 0.6, off = q.width / 2 + 0.55;
      // traffic comes in along the arm, so its right is the other way about; the face looks back up the road
      this.put('stopsign', x + q.x * d + q.z * off, z + q.z * d - q.x * off, Math.atan2(q.x, q.z), { road: true, seed: this.#stop() });
    }
    if (r.chance(0.5)) { const [hx, hz] = at(b, a, -b.walk + 0.45); this.put('hydrant', hx + a.x * 3.4, hz + a.z * 3.4, r() * 6, { road: true, few: 2 }); }
  }
  // a stop sign: the first number of its family that comes out as one
  #stop() { if (this.stop == null) for (let s = 0; ; s++) { const r = dice(hash(word('stopsign') + Math.imul(s + 1, 2654435761))); r.n(2.1, 2.35); if (r.i(0, 4) < 2) { this.stop = s; break; } } return this.stop; }

  // along the kerb between two corners
  #kerb({ pts, width, walk, main }, p, r) {
    const [ax, az] = pts[0], [bx, bz] = pts.at(-1), l = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / l, tz = (bz - az) / l, spot = (s, side, out) => [ax + tx * s - tz * side * out, az + tz * s + tx * side * out], face = (side) => Math.atan2(tz * side, -tx * side);
    const n = main ? 4 : 1; for (let i = 0; i < n; i++) { const side = r.chance(0.5) ? 1 : -1, s = r.n(24, Math.max(26, l - 24)), kind = main ? r.pick(['litterbin', 'cabinet', 'newsbox', 'bench', 'hydrant', 'litterbin', 'shelter']) : r.pick(['cabinet', 'trashbags', 'litterbin', 'hydrant', 'cone']), deep = kind === 'shelter' ? walk - 1.1 : kind === 'cabinet' ? walk + 0.7 : 0.5; this.put(kind, ...spot(s, side, width / 2 + deep), face(side), { road: true, few: 3 }); }
    // the bins are out, or the street is up
    if (!main && r.chance(0.25)) for (let s = 18, side = r.chance(0.5) ? 1 : -1; s < l - 16; s += r.n(14, 26)) this.put('wheeliebin', ...spot(s, side, width / 2 + 0.55), face(side) + Math.PI, { road: true, few: 5 });
    if (r.chance(0.07)) { const s = l / 2, side = r.chance(0.5) ? 1 : -1; for (let i = 0; i < 6; i++) this.put(i % 3 ? 'cone' : 'worksdrum', ...spot(s + (i - 3) * 2.2, side, width / 2 - 1.6), 0, { road: true, few: 2 }); this.put('barricade', ...spot(s - 8.4, side, width / 2 - 1), Math.atan2(tx, tz), { road: true }); }
  }

  // ---- highways ----

  #highway(put, pts, width, name) {
    const wide = width > 20, len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = len.at(-1); if (total < 60) return;
    let i = 1; const at = (s) => { while (i > 1 && len[i - 1] > s) i--; while (i < pts.length - 1 && len[i] < s) i++; const k = (s - len[i - 1]) / (len[i] - len[i - 1] || 1), [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az) || 1; return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, tx: (bx - ax) / l, tz: (bz - az) / l }; };
    const road = { width, name, wide, at }, n = Math.max(1, Math.round(total / 61)), step = total / n;
    for (let k = 0; k < n; k++) { const m = at((k + 0.5) * step), about = { road, from: k * step, to: (k + 1) * step }; for (const ring of [0, 1, 2]) put(ring, m.x, m.z, this.#road, about); }
  }

  #road({ road, from, to }, p, r) {
    const { width, name, wide, at } = road, { state, nav, homes } = this.game, half = width / 2, { fx, fz } = state;
    const spot = (s, off) => { const m = at(s); return [m.x - m.tz * off, m.z + m.tx * off, m]; }, mid = at((from + to) / 2), wx = p.x + fx, wz = p.z + fz, town = state.town(p.x, p.z), open = !town || town.share > 1.02, { damp = 0.5, warm = 0.5 } = p.tile.climate || {};
    // side roads meet it here: leave them room
    const cross = (x, z, q = 13) => nav.around(x, z, q).some((e) => e.name !== name && !(e.air && wide));
    const mile = (wx * Math.abs(mid.tx) + wz * Math.abs(mid.tz)) / 1609.34, nearMile = Math.abs(mile - Math.round(mile)) * 1609 < (to - from) / 2;
    if (p.ring === 2) {
      // the hoardings, thickest on the way into somewhere
      if (r.chance(wide ? (open ? 0.1 : 0.16) : 0.045)) { const side = r.chance(0.5) ? 1 : -1, off = half + r.n(9, 15), [x, z, m] = spot((from + to) / 2, off * side); if (!homes.covers(x, z) && !cross(x, z, 12)) this.put('billboard', x, z, Math.atan2(-m.tx * side, -m.tz * side) + side * 0.22, { few: 8 }); }
      if (wide && !open) for (let s = from + 15; s < to; s += 46) { const side = Math.round(s / 46) % 2 ? 1 : -1, [x, z, m] = spot(s, side * (half + 1.7)); if (!cross(x, z, 7)) this.put('lightmast', x, z, Math.atan2(-m.tx * side, -m.tz * side) + (side > 0 ? 0 : 0), { road: true, seed: this.seed('lightmast', 1) }); }
      if (wide) for (const side of [1, -1]) if (r.chance(0.09)) { const words = this.#ahead(wx, wz, mid.tx * side, mid.tz * side, name); if (!words) continue; const [x, z, m] = spot((from + to) / 2, side * half * 0.56); if (!cross(x, z, 22)) this.put('overhead', x, z, Math.atan2(-m.tx * side, -m.tz * side), { road: true, few: 1, words }); }
      return;
    }
    if (p.ring === 1) {
      for (const side of [1, -1]) {
        // a rail wherever the ground falls away, there is water, or the road is fast
        const o = half + 1.15; let drop = 0; for (const s of [from + 8, to - 8]) { const [x, z] = spot(s, side * o), [ox, oz] = spot(s, side * (o + 13)); const y0 = state.height(x, z), y1 = state.height(ox, oz); if (y0 == null || y1 == null) return; drop = Math.max(drop, state.water(ox, oz) ? 9 : y0 - y1); }
        if (drop > 1.5 || (wide && noise(wx / 700, wz / 700, 31 + side) > -0.1)) { const [ax, az] = spot(from, side * o), [bx, bz] = spot(to, side * o), l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / PANEL.guardrail)), seed = this.seed('guardrail', 1); const where = (t) => spot(from + t * (to - from), side * o); this.lay('guardrail', n, where, (t) => { const [, , m] = where(t); return Math.atan2(m.tz * side, -m.tx * side); }, { road: true, seed, wide: l / n / PANEL.guardrail * 1.004 }, (x, z) => cross(x, z, 11)); }
        else if (open && !wide && p.tile.climate?.south) this.#southfield(p, r, side, road, from, to, p.tile.climate.south);
        else if (open && !wide && damp > 0.2) this.#field(p, r, side, road, from, to, damp, warm);
      }
      if (wide) { const n = Math.round((to - from) / PANEL.jersey), seed = this.seed('jersey', 1); const where = (t) => spot(from + t * (to - from), 0); this.lay('jersey', n, where, (t) => { const [, , m] = where(t); return Math.atan2(-m.tz, m.tx); }, { road: true, seed, wide: (to - from) / n / PANEL.jersey }, (x, z) => cross(x, z, 17)); }
      return;
    }
    if (nearMile) for (const side of [1, -1]) { const [x, z, m] = spot((from + to) / 2, side * (half + 1.9)); this.put('milemarker', x, z, Math.atan2(-m.tx * side, -m.tz * side), { road: true, few: 1, words: String(Math.abs(Math.round(mile)) % 900) }); }
    if (!wide && r.chance(0.05)) { const side = r.chance(0.5) ? 1 : -1, [x, z, m] = spot((from + to) / 2, side * (half + 1.6)); this.put('stopsign', x, z, Math.atan2(-m.tx * side, -m.tz * side), { road: true, seed: r.pick([3, 4, 5, 6, 7, 8, 9]) }); }
  }

  // the signs for an exit: a gantry well before it, one over the ramp, and where the
  // road it leads to goes, at the top
  #exit({ j, way }) {
    const { fx, fz } = this.game.state, [x, z, tx0, tz0] = way > 0 ? j.lo : j.hi, tx = tx0 * way, tz = tz0 * way, at = (s, o) => [x - fx + tx * s - tz * o, z - fz + tz * s + tx * o], yaw = Math.atan2(-tx, -tz);
    const ends = j.ends.filter(Boolean), to = [...new Set(ends)].slice(0, 2).map(upper), road = upper(j.name.replace('County Road', 'CR'));
    const show = (s, o, words) => this.put('overhead', ...at(s, o), yaw, { road: true, few: 1, words: words.join(';') });
    show(-240, 8.4, [`EXIT ${j.no}`, road, ...to.slice(0, 1), '1000 FEET']); show(-18, 8.8, [`EXIT ${j.no}`, road, ...to]);
    // at the top of the ramp, where it gives way: which road this is
    const g = [j.gx * way, j.gz * way], turn = Math.sign(-j.gz * j.fx + j.gx * j.fz) * way, n = [-j.gz * turn, j.gx * turn], end = [j.x + j.gx * RUN * way - fx, j.z + j.gz * RUN * way - fz], face = Math.atan2(-n[0], -n[1]);
    const by = (back, off) => [end[0] - n[0] * back - n[1] * off, end[1] - n[1] * back + n[0] * off];
    this.put('stopsign', ...by(8.4, 5), face, { road: true, seed: this.#stop() });
    if (to.length) this.put('streetname', ...by(-8, 6 * Math.sign(-n[1] * g[0] + n[0] * g[1])), face, { few: 1, road: true, words: `${road};${to[0]}` });
  }

  #aloft(m) {
    if (m.kind === 'lightmast') { this.put('lightmast', m.x, m.z, m.yaw, { y: m.y, road: true, seed: this.seed('lightmast', 1) }); return; }
    const { fx, fz } = this.game.state, words = m.kind === 'ahead' ? this.#ahead(m.x + fx, m.z + fz, m.tx, m.tz, m.name) : [`EXIT ${m.no}`, upper(m.name), upper(m.place), ...(m.kind === 'soon' ? ['1000 FEET'] : [])].join(';'); if (words) this.put('overhead', m.x, m.z, Math.atan2(-m.tx, -m.tz), { y: m.y, road: true, few: 1, words });
  }

  // what lies ahead on this road: the next town and the next city, with the real way to go
  #ahead(x, z, tx, tz, name) {
    let town = null, city = null;
    for (const [n, px, pz, r, , big] of this.game.state.giga.places) { const dx = px * 1000 - x, dz = pz * 1000 - z, d = Math.hypot(dx, dz), along = (dx * tx + dz * tz) / d; if (d < r * 700 || along < (big ? 0.72 : 0.93)) continue; const q = { n, d: d * 1.12 }; if (big) { if (d < 900000 && (!city || d < city.d)) city = q; } else if (d < 70000 && (!town || d < town.d)) town = q; }
    if (!city && !town) return null;
    const way = Math.abs(tx) > Math.abs(tz) ? (tx > 0 ? 'EAST' : 'WEST') : tz > 0 ? 'SOUTH' : 'NORTH', line = (q) => `${upper(q.n)} ${Math.max(1, Math.round(q.d / 1609))}`;
    return [`${name.replace('INTERSTATE ', 'I-')} ${way}`, ...[town, city].filter(Boolean).sort((a, b) => a.d - b.d).map(line)].join(';');
  }

  // cotton, peanuts and corn behind the wire; the orchards are woods.js's
  #southfield(p, r, side, { width, at }, from, to, { low, region }) {
    const { state, homes, nav } = this.game, half = width / 2, wx = p.x + state.fx, wz = p.z + state.fz, spot = (s, off) => { const m = at(s); return [m.x - m.tz * off * side, m.z + m.tx * off * side, m]; };
    // fruit off the back of a trailer, on the wide bit of the verge
    if (r.chance(0.035) && region !== 'highland') { const [x, z, m] = spot((from + to) / 2, half + 5.4); if (!homes.covers(x, z) && !state.water(x, z) && !nav.around(x, z, 9).some((e) => e.width < width - 1)) this.put('peachstand', x, z, Math.atan2(m.tz * side, -m.tx * side), { few: 7, words: low === 'FL' ? r.pick(['ORANGES', 'ORANGES', 'CITRUS', 'MANGOES', 'STRAWBERRIES', 'BOILED PEANUTS', 'HONEY', 'KEY LIME PIE']) : '' }); return; }
    const sort = noise(wx / 620, wz / 620, 41 + side); if (sort >= 0.36 || state.height(p.x, p.z) < drained(low)) return;
    const [cx, cz] = spot((from + to) / 2, half + 30); if (this.#woods(p.tile, cx, cz) > 0.3 || homes.covers(cx, cz) || state.water(cx, cz)) return;
    const kind = crop(wx, wz, side, sort, low), [ax, az] = spot(from, half + 7), [bx, bz] = spot(to, half + 7);
    if (kind === 'pasture' || kind === 'hay') this.run(sort < 0 ? 'railfence' : 'wirefence', side > 0 ? bx : ax, side > 0 ? bz : az, side > 0 ? ax : bx, side > 0 ? az : bz, { few: 1 });
    if (kind === 'hay') { for (let i = 0; i < 7; i++) { const [x, z, m] = spot(r.n(from, to), half + r.n(14, 58)); this.put('roundbale', x, z, Math.atan2(m.tx, m.tz) + r.n(-0.2, 0.2), { few: 4 }); } return; }
    if (kind === 'corn') { for (let off = half + 11; off < half + 28; off += 1.05) for (let s = from; s < to; s += 2.4) { const [x, z, m] = spot(s + r.n(-0.1, 0.1), off); if (!homes.covers(x, z)) this.put('corn', x, z, Math.atan2(m.tx, m.tz) + (r.chance(0.5) ? Math.PI : 0), { few: 3, sink: 0.05, k: r.n(0.88, 1.12) }); } return; }
    if (kind === 'cane') { for (let off = half + 11; off < half + 46; off += 1.9) for (let s = from; s < to; s += 2.4) { const [x, z, m] = spot(s + r.n(-0.1, 0.1), off); if (!homes.covers(x, z)) this.put('cane', x, z, Math.atan2(m.tx, m.tz) + (r.chance(0.5) ? Math.PI : 0), { few: 3, sink: 0.05, k: r.n(0.88, 1.12) }); } return; }
    if (!['cotton', 'peanuts', 'strawberry'].includes(kind)) return;
    const rows = kind === 'cotton' ? 4.85 : kind === 'strawberry' ? 3.95 : 5.46; for (let off = half + 10 + rows / 2; off < half + 52; off += rows) for (let s = from + 4; s < to - 1; s += 8) { const [x, z, m] = spot(s, off); if (!homes.covers(x, z) && !nav.around(x, z, 7).length) this.put(kind, x, z, Math.atan2(m.tx, m.tz), { few: 2, sink: 0.05 }); }
    if (kind === 'cotton' && r.chance(0.12)) for (let i = 0; i < 4; i++) { const [x, z, m] = spot((from + to) / 2 + i * 2.6, half + 8); this.put('cottonmodule', x, z, Math.atan2(m.tx, m.tz) + Math.PI / 2, { few: 2 }); }
  }

  // a farmer's field beside a country road
  #field(p, r, side, { width, at }, from, to, damp, warm) {
    const { state, homes } = this.game, half = width / 2, wx = p.x + state.fx, wz = p.z + state.fz, thick = (x, z) => this.#woods(p.tile, x, z), spot = (s, off) => { const m = at(s); return [m.x - m.tz * off * side, m.z + m.tx * off * side, m]; };
    const [cx, cz] = spot((from + to) / 2, half + 30); if (thick(cx, cz) > 0.3 || homes.covers(cx, cz) || state.water(cx, cz)) return;
    const [ax, az] = spot(from, half + 8), [bx, bz] = spot(to, half + 8), sort = noise(wx / 620, wz / 620, 41 + side); this.run(sort > 0.25 ? 'railfence' : 'wirefence', side > 0 ? bx : ax, side > 0 ? bz : az, side > 0 ? ax : bx, side > 0 ? az : bz, { few: 1 });
    if (sort > 0.05) return;                                    // pasture
    if (sort > -0.22) { for (let i = 0; i < 7; i++) { const [x, z, m] = spot(r.n(from, to), half + r.n(14, 58)); if (thick(x, z) < 0.3) this.put('roundbale', x, z, Math.atan2(m.tx, m.tz) + r.n(-0.2, 0.2), { few: 4 }); } return; }
    const kind = warm < 0.8 && sort < -0.42 && damp > 0.35 ? 'corn' : 'wheat', gap = kind === 'corn' ? [1.05, 2.4] : [1.35, 1.35];
    for (let off = half + 11; off < half + (kind === 'corn' ? 30 : 32); off += gap[0]) for (let s = from; s < to; s += gap[1]) { const [x, z, m] = spot(s + r.n(-0.1, 0.1), off); if (homes.covers(x, z)) continue; this.put(kind, x, z, kind === 'corn' ? Math.atan2(m.tx, m.tz) + (r.chance(0.5) ? Math.PI : 0) : r() * 6.28, { few: 3, sink: 0.05, k: kind === 'corn' ? r.n(0.88, 1.12) : r.n(1.15, 1.4) }); }
  }

  // ---- the country ----

  // how thick the trees stand at a spot, 0 to 1
  #woods(tile, x, z) { const q = this.squareOf(tile); if (!q) return 0; const i = Math.min(q.side - 1, Math.max(0, Math.floor((x - tile.x0) / tile.size * q.side))), j = Math.min(q.side - 1, Math.max(0, Math.floor((z - tile.z0) / tile.size * q.side))); return q.woods[j * q.side + i] / 255; }
  squareOf(tile) { return (tile.wild ||= [...this.squares.values()].flat().find((p) => p.tile === tile && p.about.woods)?.about); }

  // undergrowth, stones and fallen timber where nobody has cleared the ground
  #wild({ tile }, p, r) {
    const { state, homes, nav } = this.game, { warm = 0.5, damp = 0.5 } = tile.climate || {}, town = state.town(p.x, p.z); if (town?.city && town.share < 0.5) return;
    // cordgrass on the salt marsh, as far as there is any
    if (tile.marsh) { const n = tile.grid, salt = (x, z) => tile.marsh[Math.min(n - 1, Math.max(0, Math.round((z - tile.z0) / tile.size * (n - 1)))) * n + Math.min(n - 1, Math.max(0, Math.round((x - tile.x0) / tile.size * (n - 1))))]; if (salt(p.x, p.z) > 90) { for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const x = p.x + (i - 5.5) * 4 + r.n(-0.8, 0.8), z = p.z + (j - 5.5) * 4 + r.n(-0.8, 0.8); if (salt(x, z) < 130 || homes.covers(x, z) || nav.around(x, z, 9).length) continue; this.put('cordgrass', x, z, r.i(0, 3) * 1.571 + r.n(-0.3, 0.3), { few: 4, k: r.n(0.85, 1.15), sink: 0.1 }); } return; } }
    const list = tile.climate?.south?.low === 'FL' ? ['palmetto', 'palmetto', 'fern', 'palmetto', 'tallgrass', 'log'] : tile.climate?.south ? ['fern', 'fern', 'shrub', 'tallgrass', 'log', tile.climate.south.low ? 'palmetto' : 'stump'] : warm > 0.8 ? ['palmetto', 'palmetto', 'fern', 'tallgrass', 'shrub', 'log'] : damp < 0.3 ? ['agave', 'boulder', 'tallgrass', 'boulder', 'shrub'] : warm < 0.5 ? ['fern', 'boulder', 'log', 'shrub', 'stump', 'fern'] : ['fern', 'shrub', 'log', 'tallgrass', 'stump', 'boulder'];
    // it grows in drifts: a middle for each, and a few of a kind round it
    const bare = damp < 0.3; let cx = 0, cz = 0, kind = list[0];
    for (let i = 0; i < (bare ? 12 : 40); i++) {
      if (i % 4 === 0) { cx = r.n(-24, 24); cz = r.n(-24, 24); kind = r.pick(list); }
      const x = p.x + cx + r.n(-3.4, 3.4), z = p.z + cz + r.n(-3.4, 3.4), thick = this.#woods(tile, x, z); if (r() > (bare ? 0.55 : thick * 1.1 - 0.06)) continue;
      if (homes.covers(x, z) || nav.around(x, z, 14).length) continue;
      this.put(['log', 'boulder', 'stump'].includes(kind) && i % 4 ? list[0] : kind, x, z, r() * 6.28, { k: r.n(0.7, 1.35), few: 4, sink: 0.08 });
    }
    // reeds stand in the shallows
    for (let i = 0; i < 8; i++) { const x = p.x + r.n(-24, 24), z = p.z + r.n(-24, 24); if (state.water(x, z)) continue; const wet = [[6, 0], [-6, 0], [0, 6], [0, -6]].some(([a, b]) => state.water(x + a, z + b)); if (wet && !nav.around(x, z, 16).length) this.put('reeds', x, z, r() * 6, { few: 4, k: r.n(0.7, 1.1), sink: 0.2 }); }
  }

  // a working waterfront: cranes over the river at a port, shrimpers tied up everywhere else
  #docks(put, tile) {
    const { state } = this.game, { fx, fz } = state; if (!tile.climate?.south || !tile.water) return;
    const n = tile.wetPixels, wet = (x, z) => { const i = Math.floor((x - tile.x0) / tile.size * n), j = Math.floor((z - tile.z0) / tile.size * n); return i >= 0 && j >= 0 && i < n && j < n && tile.water[j * n + i] === 1; };
    for (const [name, px, pz] of state.giga.places) {
      const kind = QUAYS[name]; if (!kind) continue;
      const x = px * 1000 - fx, z = pz * 1000 - fz; if (Math.abs(x - tile.x0 - tile.size / 2) > tile.size / 2 + 5000 || Math.abs(z - tile.z0 - tile.size / 2) > tile.size / 2 + 5000) continue;
      // the banks within reach, nearest the town first, each with room before it
      const banks = []; for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) { if (tile.water[j * n + i]) continue; const bx = tile.x0 + (i + 0.5) / n * tile.size, bz = tile.z0 + (j + 0.5) / n * tile.size, d = Math.hypot(bx - x, bz - z); if (d > (kind.crane ? 3400 : 2100) || d < (kind.from || 0)) continue; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (wet(bx + a * 22, bz + b * 22) && wet(bx + a * 48, bz + b * 48) && wet(bx + a * 75, bz + b * 75) && wet(bx + a * 48 + b * 24, bz + b * 48 + a * 24) && wet(bx + a * 48 - b * 24, bz + b * 48 - a * 24)) { banks.push([d, bx, bz, a, b]); break; } }
      banks.sort((p, q) => p[0] - q[0]); const had = []; for (const [, bx, bz, a, b] of banks) { if (had.length >= kind.many) break; if (had.some(([u, v, g, h]) => Math.hypot(u - bx, v - bz) < (g === a && h === b ? kind.gap : 190))) continue; had.push([bx, bz, a, b]); put(kind.crane ? 2 : 1, bx, bz, this.#quay, { kind, a, b }); }
    }
  }
  #quay({ kind, a, b }, p, r) {
    const { state, homes, nav } = this.game, yaw = Math.atan2(a, b), at = (d, s) => [p.x + a * d + b * s, p.z + b * d + a * s], high = (d, s = 0) => state.height(...at(d, s)) ?? 9;
    // to where the bank ends and to where a hull floats: the sea stands at nothing
    let edge = null, deep = null; for (let d = -30; d < 130 && deep == null; d++) { const y = high(d); if (edge == null && y < 0.35) edge = d; if (edge != null && y < -1.15) deep = d; }
    if (deep == null || homes.covers(p.x, p.z) || nav.around(...at(edge, 0), 24).length) return;
    if (kind.crane) {
      const top = Math.max(1.3, ...[-46, -30, -14, -2].map((d) => high(edge + d))) + 0.15, spot = (kindOf, d, s, turn = 0, o = {}) => this.put(kindOf, ...at(edge + d, s), yaw + turn, { y: top, sink: 0, road: true, ...o });
      for (let i = -2; i < 2; i++) spot('apron', -21, (i + 0.5) * 24, 0, { few: 2 });
      spot('portcrane', -10, 0, 0, { few: 3 });
      for (let i = 0; i < 6; i++) for (let k = 0, n = r.i(0, 3); k < n; k++) spot('container', -36, (i - 2.5) * 15, Math.PI / 2, { few: 6, y: top + 0.1 + k * 2.6 }); return;
    }
    for (let d = edge - 3; d < deep + 9; d += 6) this.put('jetty', ...at(d, 0), yaw, { few: 3, y: 0.25, sink: 0, road: true });
    this.put('shrimpboat', ...at(deep + 3, 4.1), yaw + (r.chance(0.5) ? Math.PI : 0), { few: 4, y: -0.05, sink: 0, road: true });
    for (let i = 0; i < 3; i++) this.put('crabtraps', ...at(edge - 5, 2.4 + i * 2.2), yaw, { few: 3 }); this.put('crates', ...at(edge - 6, -3), yaw + 0.3);
  }

  // what is seen from the next town: water towers, wind farms, oil
  #skyline(put, tile) {
    const { state } = this.game, { fx, fz } = state, { damp = 0.5, warm = 0.5 } = tile.climate || {};
    for (const [name, px, pz, r, , big] of state.giga.places) {
      const x = px * 1000 - fx, z = pz * 1000 - fz; if (x < tile.x0 - 3000 || z < tile.z0 - 3000 || x > tile.x0 + tile.size + 3000 || z > tile.z0 + tile.size + 3000) continue;
      const d = dice(hash(word(name))), a = d() * 6.28, q = r * 1000 * (big ? 0.3 : 0.62), tx = x + Math.cos(a) * q, tz = z + Math.sin(a) * q;
      if (tx >= tile.x0 && tz >= tile.z0 && tx < tile.x0 + tile.size && tz < tile.z0 + tile.size) put(2, tx, tz, this.#tower, name);
    }
    if (damp > 0.62 || !tile.heights) return;
    const n = 14, kind = noise((tile.x0 + fx) / 30000, (tile.z0 + fz) / 30000, 91); if (Math.abs(kind) < 0.12) return;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const gap = tile.size / n, x = tile.x0 + (i + 0.5) * gap, z = tile.z0 + (j + 0.5) * gap; if (kind > 0.12 ? noise((x + fx) / 5200, (z + fz) / 5200, 92) > 0.15 : warm > 0.5 && noise((x + fx) / 3000, (z + fz) / 3000, 93) > 0.12) put(2, x, z, this.#machine, kind > 0.12 ? 'turbine' : 'pumpjack'); }
  }
  #clearing(p, r, q) { const { homes, nav, state } = this.game; for (let i = 0; i < 14; i++) { const x = p.x + r.n(-60, 60), z = p.z + r.n(-60, 60); if (!homes.covers(x, z) && !homes.covers(x + q, z) && !homes.covers(x - q, z) && !homes.covers(x, z + q) && !homes.covers(x, z - q) && !nav.around(x, z, q + 14).length && !state.water(x, z)) return [x, z]; } return null; }
  #tower(name, p, r) { const at = this.#clearing(p, r, 9); if (at) this.put('watertower', ...at, r() * 6, { few: 1, seed: hash(word(name)) % 9999, words: upper(name), sink: 0.4 }); }
  #machine(kind, p, r) { const { state } = this.game; if (state.town(p.x, p.z)) return; const at = this.#clearing(p, r, 12); if (at) this.put(kind, ...at, kind === 'turbine' ? 2.2 : r() * 6, { few: 2, sink: 0.3 }); }
}

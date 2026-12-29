// The rest of New York City, made as full as the East Village round the player.
// Each building's record from the state map goes through the same generator, its
// flat box is hidden, and the street gets a roadway, pavements, paint, the
// city's own trees and what it keeps on its pavements.
import { settings } from './settings.js';
import * as THREE from 'three';
import { Buildings } from './bldgen/index.js';
import { make, Works } from './bldgen/make.js';
import { recordOf } from './bldgen/lots.js';
import { pace, settled, through } from './pace.js';
import { BUILT, CITY } from './state.js';
import { WIDE, GROW } from './scale.js';
import { Mesher, tint } from './street/kit.js';
import { THINGS } from './street/things.js';
import { asMade, furnish } from './forge/pavement.js';
import { word } from './forge/form.js';
import { abroad } from './day.js';
import { Field, pave, pavingMaterial, fast, KERB, ROADWAY, WALKWAY } from './paving.js';
import { rng } from './util.js';

const CELL = 64, NEAR = 72 * GROW, PAVED = 230, KEEP = 40;
const PIECE = 40;           // the longest length of street drawn as one
const KINDS = ['trees', 'hydrants', 'shelters', 'baskets', 'seats', 'racks', 'newsstands', 'links'];
const NAMES = [['DELI & GRILL', 'deli'], ['PIZZA', 'fastfood'], ['NAILS & SPA', 'nails'], ['LAUNDROMAT', 'laundry'], ['PHARMACY', 'pharmacy'],
  ['99¢ PLUS', 'shop'], ['BARBER SHOP', 'barber'], ['WINE & LIQUOR', 'wine'], ['GOLDEN KITCHEN', 'restaurant'], ['BAKERY', 'bakery'],
  ['SMOKE SHOP', 'smoke'], ['DRY CLEANERS', 'cleaners'], ['HARDWARE', 'hardware'], ['COFFEE', 'cafe'], ['FLOWERS', 'flowers'], ['OPTICAL', 'optician']];

const key = (i, j) => `${i}|${j}`;
const cellAt = (x, z) => key(Math.floor(x / CELL), Math.floor(z / CELL));
const area = (ring) => {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
};
const within = (ring, x, z) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < ax + ((z - az) / (bz - az)) * (bx - ax)) hit = !hit;
  }
  return hit;
};

export class Boroughs {
  constructor(world, state, roadside, night) {
    this.world = world;
    this.state = state;
    this.roadside = roadside;          // its three materials draw the street things
    this.night = night;
    this.group = new THREE.Group();
    this.cells = new Map();            // key -> what is known of a 64 m square
    this.squares = new Map();          // state square -> the cells it filled
    this.roads = new Map();            // cell key -> road segments that reach it
    this.ends = new Map();             // junction -> the roads that end there
    this.traces = new Map();           // state square -> the keys of both that its streets are under
    this.jobs = [];            // squares being made
    this.works = new Works();
    this.material = pavingMaterial();
    this.fields = new Map();           // cell key -> how far it is to each road, worked out when asked
    this.many = 0;
    this.paving = null;
  }

  #cell(i, j) {
    const k = key(i, j);
    if (!this.cells.has(k)) this.cells.set(k, { k, i, j, buildings: [], things: [], roads: [], meshes: null, trees: null });
    return this.cells.get(k);
  }

  // ---- what the state map hands over ----

  // `made`: a square of the giga map, which has no record of what stands in its streets
  // Gives way now and then, being run a little each frame
  *addSquare(tag, pieces, ix, iz, size, made) {
    const filled = new Set();
    this.squares.set(tag, filled);
    let many = 0;
    for (const list of pieces || []) {
      for (let at = 0; at < list.length;) {
        if (++many % 120 === 0) yield 'plots';
        const [i, j, height, floors, style, r, g, b, seed, n] = list.subarray(at, at + 10);
        const ring = [];
        for (let k = 0; k < n; k++) ring.push([list[at + 10 + k * 2], list[at + 11 + k * 2]]);
        at += 10 + n * 2;
        const cell = this.#cell(i, j);
        cell.buildings.push({ tag, ring, height, floors, style, rgb: [r, g, b], seed });
        filled.add(cell);
      }
    }
    if (!made) this.#objects(tag, ix, iz, size);
  }

  async #objects(tag, ix, iz, size) {
    const response = await fetch(`/freehaven/state/objects/${ix}_${iz}.bin`);
    if (!response.ok) return;
    const unpacked = response.body.pipeThrough(new DecompressionStream('gzip'));
    const view = new DataView(await new Response(unpacked).arrayBuffer());
    const filled = this.squares.get(tag);
    if (!filled) return;               // dropped while it was coming
    const unit = size / 60000;
    for (let at = 0; at + 6 <= view.byteLength; at += 6) {
      const kind = KINDS[view.getUint8(at)];
      const x = (ix + 0.5) * size + view.getInt16(at + 1, true) * unit, z = (iz + 0.5) * size + view.getInt16(at + 3, true) * unit;
      const cell = this.#cell(Math.floor(x / CELL), Math.floor(z / CELL));
      cell.things.push({ tag, kind, x, z, value: view.getUint8(at + 5) });
      filled.add(cell);
    }
    // a square raised, or half raised, before these arrived is raised again
    for (const cell of filled) this.#drop(cell);
  }

  addRoads(tag, roads) { through(this.laying(tag, roads)); }

  *laying(tag, roads) {
    const filled = this.squares.get(tag);
    if (!filled) return;
    const stale = new Set(), nodes = new Set();
    const before = this.traces.get(tag) || [[], []];
    let many = 0;
    for (const [drive, width, oneway, name, flat, walk, , more] of roads) {
      if (++many % 24 === 0) yield 'roads';
      if (!drive || more?.air) continue;       // a bridge has its own surface (giga/bridges.js)
      const pts = [];
      for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
      const road = { tag, pts, width, oneway, name, walk: walk ?? this.#paved(pts, name), out: walk != null, tread: more?.quick ? 5.55 : undefined };
      // a block can be hundreds of metres long, so each short length of it is
      // drawn with the square it lies in
      const lengths = [0];
      for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = lengths[lengths.length - 1], count = Math.max(1, Math.ceil(total / PIECE));
      for (let n = 0; n < count; n++) {
        const from = total * n / count, to = total * (n + 1) / count, s = (from + to) / 2;
        let i = 1;
        while (i < pts.length - 1 && lengths[i] < s) i++;
        const k = (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
        const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k;
        // the hand-made city has its own streets
        if (Math.abs(x) < CITY.x && Math.abs(z) < CITY.z) continue;
        const home = this.#cell(Math.floor(x / CELL), Math.floor(z / CELL));
        home.roads.push({ tag, road, from, to });
        filled.add(home);
      }
      for (const end of [pts[0], pts[pts.length - 1]]) {
        const k = `${Math.round(end[0])}|${Math.round(end[1])}`;
        if (!this.ends.has(k)) this.ends.set(k, []);
        this.ends.get(k).push(road);
        nodes.add(k);
      }
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
        const piece = { tag, ax, az, bx, bz, half: width / 2, road, s: lengths[i - 1], bend: i > 1 };
        const reach = width / 2 + 12 * WIDE;
        for (let ci = Math.floor((Math.min(ax, bx) - reach) / CELL); ci <= Math.floor((Math.max(ax, bx) + reach) / CELL); ci++) {
          for (let cj = Math.floor((Math.min(az, bz) - reach) / CELL); cj <= Math.floor((Math.max(az, bz) + reach) / CELL); cj++) {
            const k = key(ci, cj);
            if (!this.roads.has(k)) this.roads.set(k, []);
            this.roads.get(k).push(piece);
            stale.add(k);
          }
        }
      }
    }
    this.traces.set(tag, [new Set([...before[0], ...stale]), new Set([...before[1], ...nodes])]);
    for (const k of nodes) { if (++many % 60 === 0) yield 'joins'; this.#join(k); }
    yield 'joins';
    for (const k of stale) { this.fields.delete(k); if (this.cells.has(k)) this.#unpave(this.cells.get(k)); }
    // and likewise before its streets arrived
    for (const cell of filled) this.#drop(cell);
  }

  removeSquare(tag) {
    const filled = this.squares.get(tag);
    if (!filled) return;
    this.squares.delete(tag);
    for (const cell of filled) {
      this.#drop(cell);
      for (const list of ['buildings', 'things', 'roads']) cell[list] = cell[list].filter((o) => o.tag !== tag);
      if (!cell.buildings.length && !cell.things.length && !cell.roads.length) { this.#unpave(cell); this.cells.delete(cell.k); }
    }
    // only where its own streets ran: the map has tens of thousands of these
    const traces = this.traces.get(tag) || [];
    this.traces.delete(tag);
    for (const [n, map] of [this.roads, this.ends].entries()) {
      for (const k of traces[n] || []) {
        const list = map.get(k);
        if (!list) continue;
        const rest = list.filter((o) => o.tag !== tag);
        if (rest.length === list.length) continue;
        if (rest.length) map.set(k, rest); else map.delete(k);
        if (map === this.roads) { this.fields.delete(k); if (this.cells.has(k)) this.#unpave(this.cells.get(k)); }
      }
    }
  }

  // ---- what is underfoot out here ----

  // 0 yard, 1 road, 2 pavement
  surfaceAt(x, z) {
    const k = cellAt(x, z);
    if (!this.roads.has(k)) return 0;
    const { f, s } = this.#field(k).at(x, z);
    return f <= 0 ? 1 : s <= 0 ? 2 : 0;
  }

  // how far the road or pavement stands above the terrain, where they are built
  lift(x, z) {
    if (!this.cells.get(cellAt(x, z))?.paved) return 0;
    return [0, ROADWAY, KERB][this.surfaceAt(x, z)];
  }

  #ground(x, z) { return this.state.height(x, z) ?? 0; }

  // ---- making a square ----

  // the buildings to draw: pieces stacked on one footprint become one building
  #records(cell) {
    const all = cell.buildings.map((b) => ({ ...b, size: area(b.ring) })).sort((a, b) => b.size - a.size);
    const kept = [];
    for (const b of all) {
      let cx = 0, cz = 0;
      for (const [x, z] of b.ring) { cx += x / b.ring.length; cz += z / b.ring.length; }
      const under = kept.find((k) => within(k.ring, cx, cz));
      if (under) { if (b.size > under.size * 0.4) under.height = Math.max(under.height, b.height); continue; }
      if (b.size > 12) kept.push(b);
    }
    return kept;
  }

  *#plan(cell) {
    const kept = this.#records(cell);
    yield;
    const around = [];
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) around.push(...(this.cells.get(key(cell.i + a, cell.j + c))?.buildings || []));
    const blocks = around.map((b) => {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const [x, z] of b.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      return { polygon: b.ring, x0, x1, z0, z1 };
    });
    const here = {
      blocks,
      inBuilding: (x, z, margin) => this.world.inBuilding.call(here, x, z, margin),
      surfaceAt: (x, z) => this.surfaceAt(x, z),
      addWalls() {}, dropWalls() {},
    };
    const places = [], shops = cell.shops = [];
    const records = kept.map((b) => {
      const record = recordOf(b);
      if (record.retail) {
        b.ring.forEach(([ax, az], i) => {
          const [bx, bz] = b.ring[(i + 1) % b.ring.length];
          const long = Math.hypot(bx - ax, bz - az), many = Math.floor(long / 6);
          // the way it looks: whichever side of the wall the pavement is
          const nx = (bz - az) / (long || 1), nz = (ax - bx) / (long || 1), mx = (ax + bx) / 2, mz = (az + bz) / 2, way = many && (this.surfaceAt(mx + nx * 1.4, mz + nz * 1.4) === 2 ? 1 : this.surfaceAt(mx - nx * 1.4, mz - nz * 1.4) === 2 ? -1 : 0);
          for (let s = 0; s < many; s++) {
            const t = (s + 0.5) / many;
            const [name, kind] = NAMES[Math.floor((b.seed * 7 + i * 3 + s * 5) % NAMES.length)];
            places.push({ name, kind, x: ax + (bx - ax) * t, z: az + (bz - az) * t });
            if (way) shops.push({ kind, x: ax + (bx - ax) * t, z: az + (bz - az) * t, nx: nx * way, nz: nz * way });
          }
        });
      }
      return { ...record, tower: b.height > 30, walls: b.height > 30 ? b.ring.map(() => ({ street: true, trades: [] })) : [] };
    });
    yield;
    const made = new Buildings(here, records, places, this.night, true), plans = yield* made.work;
    cell.fronts = { shops: made.shops, doors: plans.filter((q) => q.door).map((q) => q.door) };       // the ways in: branch.js
    return plans;
  }

  // plans the square and has a worker make it
  *#begin(job, now) {
    const { cell } = job, plans = yield* this.#plan(cell);
    yield;
    const floors = plans.map((plan) => Math.min(...plan.b.polygon.map(([x, z]) => this.#ground(x, z))));
    job.order = { plans, floors, x: (cell.i + 0.5) * CELL, z: (cell.j + 0.5) * CELL };
    yield;
    if (!now) this.works.ask(cell.k, job.order);
    job.begin = null;
  }

  // a little at a time; true once it all stands
  #raise(job) {
    const { cell, meshes, order } = job;
    if (job.stage === 0) {
      meshes.push(...this.world.buildings.meshes(job.made, order));
      job.sign = meshes.find((m) => m.userData.signs) || null;
      job.stage = 1;
      job.things = this.#things(cell, (geometry, material, cast) => {
        const mesh = new THREE.Mesh(settled(geometry), material);
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        meshes.push(mesh);
      });
      return false;
    }
    if (!job.things.next().done) return false;
    for (const mesh of meshes) this.group.add(mesh);
    cell.meshes = meshes;
    if (cell.made?.length) { this.dressing.addItems(`street:${cell.k}`, cell.made); cell.made = null; }
    cell.signs = job.sign;
    this.#mark(cell, order.plans.length ? 255 : 0);
    this.onRaise?.(cell);
    return true;
  }

  #dispose(meshes, sign) {
    for (const mesh of meshes) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
      if (mesh === sign) { mesh.material.map.dispose(); mesh.material.dispose(); }
    }
  }

  #mark(cell, value) {
    const wrap = (v) => ((v % 128) + 128) % 128;
    BUILT.image.data[wrap(cell.j) * 128 + wrap(cell.i)] = value;
    BUILT.needsUpdate = true;
  }

  // ---- the streets ----

  // every roadway near a square, for finding out how far off the kerb is
  #field(k) {
    let field = this.fields.get(k);
    if (field) return field;
    field = new Field();
    const seen = new Set();
    for (const p of this.roads.get(k) || []) {
      const { road } = p, { walk } = road, group = this.#street(road);
      field.stretch(p.ax, p.az, p.bx, p.bz, p.half, walk, group, road, p.s);
      if (p.bend) field.round(p.ax, p.az, p.half, walk, group, road, p.s);
      if (seen.has(road)) continue;
      seen.add(road);
      for (const end of [road.pts[0], road.pts.at(-1)]) {
        const key2 = `${Math.round(end[0])}|${Math.round(end[1])}`, all = this.ends.get(key2) || [];
        if (all.length < 2 || seen.has(key2)) continue;
        seen.add(key2);
        const widest = all.reduce((a, b) => (b.width > a.width ? b : a));
        field.round(end[0], end[1], Math.min(...all.map((r) => r.width)) / 2, Math.max(...all.map((r) => r.walk)), this.#street(widest), widest, 0);
      }
    }
    this.fields.set(k, field);
    return field;
  }

  // between tall houses it is paved right up to the walls; elsewhere there are front yards
  #paved(pts, name) {
    if (fast(name)) return 0;
    const [x, z] = pts[pts.length >> 1], ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let floors = 0, many = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of this.cells.get(key(ci + a, cj + b))?.buildings || []) { floors += o.floors; many++; }
    return many && floors / many >= 3.6 ? 17 : WALKWAY;
  }

  // roads that run on into each other are one street, and are not rounded where they join
  #street(road) {
    while (road.same) { if (road.same.same) road.same = road.same.same; road = road.same; }
    return (road.id ??= ++this.many);
  }

  #join(node) {
    const all = this.ends.get(node), way = (r) => {
      const first = `${Math.round(r.pts[0][0])}|${Math.round(r.pts[0][1])}` === node, [a, b] = first ? [r.pts[0], r.pts[1]] : [r.pts.at(-1), r.pts.at(-2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
      const p = way(all[i]), q = way(all[j]);
      const turn = p[0] * q[0] + p[1] * q[1];
      // straight on, or the very same road handed over twice by neighbouring squares
      if (turn > (all.length === 2 ? 0.2 : -0.8) && !(turn > 0.95 && all[i].name === all[j].name)) continue;
      const root = (r) => { while (r.same) r = r.same; return r; }, a = root(all[i]), b = root(all[j]);
      if (a !== b) a.same = b;
    }
  }

  // how much of each end of a road belongs to the junction there
  #trims(road) {
    const count = [road.pts[0], road.pts.at(-1)].map((p) => this.ends.get(`${Math.round(p[0])}|${Math.round(p[1])}`)?.length || 0);
    if (road.trim && road.trim.count.join() === count.join()) return road.trim;
    const { pts } = road, half = road.width / 2, lengths = [0], mine = this.#street(road);
    for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = lengths.at(-1), out = [0, 0];
    count.forEach((n, end) => {
      if (n < 3) return;
      const line = end ? [...pts].reverse() : pts;
      for (let s = 0, i = 1, before = 0; s < Math.min(total * 0.45, 60); s += 0.5) {
        let len = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        while (s > before + len && i < line.length - 1) { before += len; i++; len = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); }
        const dx = (line[i][0] - line[i - 1][0]) / len, dz = (line[i][1] - line[i - 1][1]) / len, x = line[i - 1][0] + dx * (s - before), z = line[i - 1][1] + dz * (s - before);
        const clear = [-0.9, 0, 0.9].every((k) => this.#others(x - dz * half * k, z + dx * half * k, mine) > 0.1);
        out[end] = s;
        if (clear) break;
      }
    });
    return (road.trim = { lengths, a: out[0], b: out[1], quick: fast(road.name), count });
  }

  // how far the nearest roadway is that is not this street
  #others(x, z, mine) {
    let far = 1e9;
    for (const p of this.#field(cellAt(x, z)).list) {
      if (p.group === mine || p.len === 0) continue;
      const rx = x - p.ax, rz = z - p.az, u = rx * p.dx + rz * p.dz, du = u < 0 ? -u : u - p.len, dv = Math.abs(rz * p.dx - rx * p.dz) - p.half;
      far = Math.min(far, du > 0 && dv > 0 ? Math.hypot(du, dv) : Math.max(du, dv));
    }
    return far;
  }

  #paver(cell) {
    return pave({
      x0: cell.i * CELL, z0: cell.j * CELL, wide: CELL, field: this.#field(cell.k), pieces: cell.roads,
      ground: (x, z) => this.#ground(x, z), trims: (road) => this.#trims(road),
      skip: (x, z) => Math.abs(x) < CITY.x && Math.abs(z) < CITY.z,
    });
  }

  #unpave(cell) {
    if (this.paving?.cell === cell) this.paving = null;
    if (!cell.paved) return;
    if (cell.paved.geometry) { this.group.remove(cell.paved); cell.paved.geometry.dispose(); }
    cell.paved = null;
  }

  // the streets are laid well before the houses along them go up
  #pave(at, until) {
    const reach = PAVED * settings.values.detail;
    for (const cell of this.cells.values()) if (cell.paved && this.#gap(cell, at) > reach + KEEP) this.#unpave(cell);
    do {
      if (!this.paving) {
        let next = null, far = reach;
        const ci = Math.floor(at.x / CELL), cj = Math.floor(at.z / CELL), n = Math.ceil(reach / CELL);
        for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
          const k = key(ci + a, cj + b);
          if (!this.roads.has(k)) continue;
          const cell = this.#cell(ci + a, cj + b);
          if (cell.paved) continue;
          const d = this.#gap(cell, at);
          if (d <= far) { far = d; next = cell; }
        }
        if (!next) return true;
        this.paving = { cell: next, work: this.#paver(next) };
      }
      const { done, value } = pace.timed('paving', () => this.paving.work.next());
      if (!done) continue;
      const { cell } = this.paving;
      this.paving = null;
      cell.paved = {};
      if (value) {
        cell.paved = new THREE.Mesh(settled(value), this.material);
        cell.paved.receiveShadow = true;
        cell.paved.matrixAutoUpdate = false;
        this.group.add(cell.paved);
      }
    } while (performance.now() < until);
    return false;
  }

  // the direction of the nearest street, and the way to its roadway
  #facing(x, z) {
    let best = null, far = 1e9;
    for (const p of this.roads.get(cellAt(x, z)) || []) {
      const dx = p.bx - p.ax, dz = p.bz - p.az;
      const k = Math.max(0, Math.min(1, ((x - p.ax) * dx + (z - p.az) * dz) / (dx * dx + dz * dz || 1)));
      const gx = p.ax + dx * k - x, gz = p.az + dz * k - z, gap = Math.hypot(gx, gz);
      if (gap < far) { far = gap; best = { along: Math.atan2(dx, dz), road: Math.atan2(gx, gz) }; }
    }
    return best || { along: 0, road: 0 };
  }

  *#things(cell, add) {
    const m = { paint: new Mesher(), solid: new Mesher(), glow: new Mesher() };
    const random = rng((cell.i * 73856093 ^ cell.j * 19349663) >>> 0 || 1), { dressing } = this, made = [];
    // a made model for it where there is one, else the plain drawing
    const stand = (type, o) => { const list = dressing && asMade({ ...o, type }); if (list) made.push(...list); else THINGS[type]?.(m, o); };
    cell.trees = [];
    const taken = this.world.taken;       // a station's stair, or what stands under the railway
    for (const [n, t] of cell.things.entries()) {
      if (n % 10 === 9) yield;
      if (taken?.(t.x, t.z)) continue;
      const y = this.#ground(t.x, t.z) + (this.surfaceAt(t.x, t.z) === 2 ? KERB : 0);
      const face = this.#facing(t.x, t.z);
      const o = { x: t.x, z: t.z, y, yaw: face.along, v: 0 };
      if (t.kind === 'trees') { cell.trees.push({ x: t.x, z: t.z, dbh: t.value }); if (dressing && this.surfaceAt(t.x, t.z) === 2) stand('pit', o); }
      else if (dressing && t.kind === 'hydrants') stand('hydrant', { ...o, yaw: face.road });
      else if (dressing && t.kind === 'newsstands') stand('newsstand', { ...o, yaw: face.road });
      else if (dressing && t.kind === 'seats') stand('seat', { ...o, yaw: face.road });
      else if (t.kind === 'hydrants') {
        m.solid.post(t.x, y, t.z, 0.56, 0.13, '#17191c', 8);
        m.solid.post(t.x, y + 0.56, t.z, 0.14, 0.15, '#c2c6c9', 8);
        m.solid.box(t.x, y + 0.34, t.z, 0.44, 0.12, 0.12, face.along, '#c2c6c9');
      } else if (t.kind === 'shelters') {
        const side = Math.cos(face.road - (face.along + Math.PI / 2));
        stand('busstop', { ...o, yaw: side > 0 ? face.along : face.along + Math.PI, v: 1 + (n % 3) });
      } else if (t.kind === 'baskets') stand('basket', { ...o, v: n % 2 });
      else if (t.kind === 'racks') stand('rack', { ...o, v: n % 3 ? 0 : 1 + (n % 9) });
      else if (t.kind === 'links') stand('kiosk', o);
      else if (t.kind === 'newsstands') {
        m.solid.box(t.x, y, t.z, 2.6, 2.3, 1.5, face.road, '#2f4a3c');
        m.solid.box(t.x, y + 2.3, t.z, 2.9, 0.12, 1.8, face.road, '#c9ced3');
        m.glow.panel(t.x + Math.sin(face.road) * 0.76, y + 0.9, t.z + Math.cos(face.road) * 0.76, 2.0, 1.1, face.road, 'screen', tint('#e8d9b0'));
      } else if (t.kind === 'seats') {
        m.solid.box(t.x, y + 0.42, t.z, 1.7, 0.08, 0.5, face.road, '#5b3a24');
        m.solid.box(t.x - Math.sin(face.road) * 0.24, y + 0.5, t.z - Math.cos(face.road) * 0.24, 1.7, 0.45, 0.07, face.road, '#5b3a24');
      }
    }
    // lamps down both sides, turn about, each leaning out over the road
    const lamps = this.world.lights;
    lamps?.drop(cell.k);
    for (const { road, from, to } of cell.roads) {
      if (road.width < 6) continue;
      if (road.out && road.walk < 4 && abroad.at?.(road.pts[0][0], road.pts[0][1])?.kind !== 'work') { if (!fast(road.name)) yield* this.#wires(cell, road, from, to, m, taken); continue; }
      // an avenue has taller ones, and a pair at a time
      const wide = road.width > 24, step = wide ? 32 : 27, tall = wide ? 8.4 : 6.6, arm = wide ? 2.6 : 1.5;
      let before = 0;
      for (let i = 1; i < road.pts.length; i++) {
        const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i], len = Math.hypot(bx - ax, bz - az);
        const start = before;
        before += len;
        yield;
        for (let n = Math.ceil((start - 9) / step) * (wide ? 2 : 1); ; n++) {
          const s = 9 + (wide ? n >> 1 : n) * step - start;
          if (s >= len) break;
          if (s < 0 || start + s < from || start + s >= to) continue;
          const side = n % 2 ? 1 : -1, off = road.width / 2 + 0.7, dx = (bx - ax) / len, dz = (bz - az) / len;
          const x = ax + dx * s - dz * side * off, z = az + dz * s + dx * side * off, y = this.#ground(x, z) + KERB;
          if (taken?.(x, z) || this.world.roofed?.(x, z, y, tall + 1.6)) continue;
          const ix = dz * side, iz = -dx * side;                  // toward the road
          if (dressing) {
            // the old iron ones with a crook at the top keep to some of the smaller streets
            const crook = !wide && word(road.name || '') % 5 === 0, out = crook ? 0.86 : arm + 0.34, high = crook ? 6.0 : tall + 0.42;
            made.push({ kind: crook ? 'crooklamp' : 'roadlamp', x, z, y, yaw: Math.atan2(ix, iz), few: 1, words: crook ? '' : `${tall} ${arm}` });
            lamps?.add(cell.k, x + ix * out, y + high - 0.05, z + iz * out, wide ? 48 : 40, wide ? [5.2, 3.85, 2.3] : [4.4, 3.25, 1.95], 0.62, null, high);
            continue;
          }
          m.solid.post(x, y, z, 0.5, 0.16, '#4c5054', 8);
          m.solid.tube([x, y + 0.5, z], [x, y + tall, z], 0.1, '#5a5f64', 7, 0.065);
          m.solid.tube([x, y + tall, z], [x + ix * arm * 0.55, y + tall + 0.4, z + iz * arm * 0.55], 0.055, '#5a5f64', 6, 0.05);
          m.solid.tube([x + ix * arm * 0.55, y + tall + 0.4, z + iz * arm * 0.55], [x + ix * arm, y + tall + 0.5, z + iz * arm], 0.05, '#5a5f64', 6, 0.045);
          const yaw = Math.atan2(ix, iz);
          const hx = x + ix * (arm + 0.3), hz = z + iz * (arm + 0.3), hy = y + tall + 0.42;
          m.solid.box(hx, hy + 0.04, hz, 0.26, 0.12, 0.7, yaw, '#6a7076');
          m.glow.box(hx, hy, hz, 0.2, 0.04, 0.46, yaw, '#ffe9c8');
          lamps?.add(cell.k, hx, hy - 0.05, hz, wide ? 48 : 40, wide ? [5.2, 3.85, 2.3] : [4.4, 3.25, 1.95], 0.62, null, tall + 0.4);
        }
      }
    }
    // and the rubbish put out along the kerb
    for (const { road, from, to } of cell.roads) {
      if (road.out && random() < (road.walk > 4 ? 0.7 : 1)) continue;
      let before = 0;
      for (let i = 1; i < road.pts.length; i++) {
        const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i], len = Math.hypot(bx - ax, bz - az);
        const start = before;
        before += len;
        yield;
        for (let s = 8 + random() * 30; s < len - 8; s += 18 + random() * 40) {
          if (start + s < from || start + s >= to) continue;
          const side = random() < 0.5 ? 1 : -1, off = road.width / 2 + 0.6;
          const x = ax + ((bx - ax) * s - (bz - az) * side * off) / len, z = az + ((bz - az) * s + (bx - ax) * side * off) / len;
          if (taken?.(x, z)) continue;
          stand('bags', { x, z, y: this.#ground(x, z) + KERB, yaw: Math.atan2(bx - ax, bz - az) - Math.PI / 2, v: 2 + Math.floor(random() * 5) });
        }
      }
    }
    if (dressing) {
      // and what no survey tells of. A town of the wider country is seen to by the dressing itself
      const city = cell.roads.some((q) => !q.road.out);
      if (city) made.push(...yield* furnish({ i: cell.i, j: cell.j, shops: cell.shops, roads: cell.roads.filter((q) => !q.road.out) }, {
        on: (x, z) => this.surfaceAt(x, z) === 2, ground: (x, z) => this.#ground(x, z) + KERB, taken, spots: [...made.map((t) => [t.x, t.z, t.kind === 'shelter' ? 2.2 : t.kind === 'newsstand' ? 1.8 : 0.6]), ...cell.trees.map((t) => [t.x, t.z, 0.9])],
      }));
      cell.made = made;
    }
    for (const name of ['solid', 'glow']) {
      yield;
      if (!m[name].empty) add(m[name].geometry(), this.roadside.materials[name], name === 'solid');
    }
    if (cell.trees.length) {
      this.world.trees.push(...cell.trees);
      this.world.treeAt.set(1e9, 0, 0);       // choose which to draw again
    }
  }

  // out of town the wires go from pole to pole down one side, and every other
  // pole in a street of houses carries the lamp
  *#wires(cell, road, from, to, m, taken) {
    const step = 40, wood = '#5d4a38', wire = '#17181a', off = road.width / 2 + (road.walk ? 0.55 : 2.4), side = (Math.round(road.pts[0][0] + road.pts[0][1]) & 1) ? 1 : -1;
    const lengths = [0], { pts } = road;
    for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = lengths.at(-1), spot = (s) => {
      let i = 1;
      while (i < pts.length - 1 && lengths[i] < s) i++;
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / len, dz = (bz - az) / len, t = s - lengths[i - 1];
      const x = ax + dx * t - dz * side * off, z = az + dz * t + dx * side * off;
      return { x, z, y: this.#ground(x, z), dx, dz, ix: dz * side, iz: -dx * side };
    };
    if (total < 24) return;
    const many = Math.max(1, Math.round((total - 16) / step)), gap = (total - 16) / many;
    for (let n = 0; n <= many; n++) {
      const s = 8 + n * gap;
      if (s < from || s >= to) continue;
      yield;
      const p = spot(s), tall = 9.4, yaw = Math.atan2(p.ix, p.iz);
      if (taken?.(p.x, p.z) || this.world.roofed?.(p.x, p.z, p.y, tall + 1.6)) continue;
      m.solid.tube([p.x, p.y - 0.3, p.z], [p.x, p.y + tall, p.z], 0.15, wood, 8, 0.105);
      m.solid.box(p.x, p.y + tall - 0.62, p.z, 0.1, 0.12, 2.3, yaw, '#54432f');
      for (const k of [-1, -0.45, 1]) m.solid.post(p.x + p.ix * k, p.y + tall - 0.5, p.z + p.iz * k, 0.16, 0.045, '#8d9296', 6);
      const barrel = (n * 7 + Math.round(p.x)) % 4 === 0;
      if (barrel) m.solid.post(p.x + p.dx * 0.34, p.y + tall - 2.4, p.z + p.dz * 0.34, 0.95, 0.24, '#80868a', 10);
      if (n < many) {
        // sagging a little between them; one thick cable lower down
        const q = spot(s + gap);
        // under an interstate they go underground
        if ([0.15, 0.3, 0.5, 0.7, 0.85, 1].some((t) => this.world.roofed?.(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t, p.y, tall + 1.6))) continue;
        for (const [k, drop, thick, sag] of [[-1, 0.34, 0.013, 0.5], [-0.45, 0.34, 0.013, 0.5], [1, 0.34, 0.013, 0.5], [0.12, 2.75, 0.03, 0.75]]) {
          let last = null;
          for (let u = 0; u <= 6; u++) {
            const t = u / 6, dip = sag * 4 * t * (1 - t), a = [p.x + p.ix * k + (q.x + q.ix * k - p.x - p.ix * k) * t, p.y + tall - drop + (q.y - p.y) * t - dip, p.z + p.iz * k + (q.z + q.iz * k - p.z - p.iz * k) * t];
            if (last) m.solid.tube(last, a, thick, wire, 3);
            last = a;
          }
        }
      }
      if (!road.walk || n % 2) continue;
      const reach = 2.1, hx = p.x + p.ix * reach, hz = p.z + p.iz * reach, hy = p.y + 7.1;
      m.solid.tube([p.x, hy - 0.5, p.z], [hx, hy + 0.06, hz], 0.035, '#8b9094', 6);
      m.solid.box(hx, hy + 0.04, hz, 0.24, 0.12, 0.62, yaw, '#8b9094');
      m.glow.box(hx, hy, hz, 0.18, 0.04, 0.42, yaw, '#ffd9a0');
      this.world.lights?.add(cell.k, hx, hy - 0.05, hz, 27, [4.3, 2.9, 1.5], 0.62, null, 7.4);
    }
  }

  #drop(cell) {
    const job = this.jobs.find((j) => j.cell === cell);
    if (job) {
      this.works.forget(cell.k);
      this.#dispose(job.meshes, job.sign);
      this.jobs.splice(this.jobs.indexOf(job), 1);
    }
    if (!cell.meshes) return;
    this.onDrop?.(cell);
    this.dressing?.removeSquare(`street:${cell.k}`);
    this.world.lights?.drop(cell.k);
    this.#dispose(cell.meshes, cell.signs);
    cell.meshes = cell.signs = null;
    this.#mark(cell, 0);
    if (cell.trees?.length) {
      const gone = new Set(cell.trees);
      const list = this.world.trees;
      for (let i = list.length - 1; i >= 0; i--) if (gone.has(list[i])) list.splice(i, 1);
      this.world.treeAt.set(1e9, 0, 0);
    }
  }

  #gap(cell, at) {
    return Math.hypot(Math.max(cell.i * CELL - at.x, 0, at.x - (cell.i + 1) * CELL), Math.max(cell.j * CELL - at.z, 0, at.z - (cell.j + 1) * CELL));
  }

  // put up what has come near, a step at a time within `budget` milliseconds;
  // a worker makes the models. `now` waits for everything
  update(at, budget = 3, now = false) {
    if (!this.cells.size) return;
    const until = performance.now() + budget;
    if (!this.#pave(at, until)) return;
    const near = NEAR * settings.values.detail;
    for (const cell of this.cells.values()) if (cell.meshes && this.#gap(cell, at) > near + KEEP) this.#drop(cell);
    const ci = Math.floor(at.x / CELL), cj = Math.floor(at.z / CELL);
    do {
      while (this.jobs.length < 2) {
        let next = null, far = near;
        for (let a = -2; a <= 2; a++) {
          for (let b = -2; b <= 2; b++) {
            const cell = this.cells.get(key(ci + a, cj + b));
            if (!cell || cell.meshes || this.jobs.some((j) => j.cell === cell)) continue;
            const d = this.#gap(cell, at);
            if (d <= far) { far = d; next = cell; }
          }
        }
        if (!next) break;
        const job = { cell: next, begin: null, order: null, made: null, stage: 0, meshes: [], sign: null };
        job.begin = this.#begin(job, now);
        this.jobs.push(job);
      }
      const planned = this.jobs.find((j) => j.begin);
      if (planned) { pace.timed('plan', () => planned.begin.next()); continue; }
      const job = this.jobs.find((j) => (j.made ||= now ? make(j.order) : this.works.take(j.cell.k)));
      if (!job) return;
      if (pace.timed('raise', () => this.#raise(job))) this.jobs.splice(this.jobs.indexOf(job), 1);
    } while (performance.now() < until);
  }

  // everything round a spot, now
  prime(at) { this.update(at, 1e9, true); }
}

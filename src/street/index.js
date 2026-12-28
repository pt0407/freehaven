// The small things that make a street New York: what is painted and dug into
// the road, and what stands on the sidewalk. Where the survey knows a thing is
// there (subway stairs, bus stops, bike hoops, mailboxes, trees) it goes there;
// the rest follows the kerbs and corners. Everything is listed once, then each
// square of the map is turned into three meshes as he comes near.
import { settings } from '../settings.js';
import * as THREE from 'three';
import { rng } from '../util.js';
import { atlas } from './atlas.js';
import { Mesher } from './kit.js';
import { THINGS, WALK, ROAD } from './things.js';
import { asMade } from '../forge/pavement.js';

import { WIDE, GROW } from '../scale.js';

const CELL = 48, NEAR = 68 * GROW, KEEP = 26, EDGE = 700 * WIDE;
const BUS = new Set(['1st Avenue', '2nd Avenue']);
const PROTECTED = new Set(['1st Avenue', '2nd Avenue']);
const PAINTED = new Set(['East 9th Street', 'East 10th Street']);

export class Roadside {
  constructor(world, streets, survey, docks, night) {
    this.world = world;
    this.cells = new Map();
    this.group = new THREE.Group();
    this.random = rng(9127);
    this.#index(streets);
    this.#road(streets);
    this.#corners();
    this.#kerbs(streets);
    this.#frontages();
    this.#surveyed(survey, docks);
    const map = atlas();
    this.materials = {
      paint: new THREE.MeshStandardMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      solid: new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.62, metalness: 0.25 }),
      glow: new THREE.MeshStandardMaterial({ map, vertexColors: true, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.5, roughness: 0.4 }),
    };
    this.night = night;
    this.last = new THREE.Vector3(1e9, 0, 0);
  }

  // ---- the roads as lines to walk along ----

  #index(streets) {
    this.near = new Map();
    for (const road of streets.roads) {
      for (let i = 1; i < road.points.length; i++) {
        const [ax, az] = road.points[i - 1], [bx, bz] = road.points[i];
        const piece = { ax, az, bx, bz, road };
        for (let x = Math.floor(Math.min(ax, bx) / 30) - 1; x <= Math.floor(Math.max(ax, bx) / 30) + 1; x++) {
          for (let z = Math.floor(Math.min(az, bz) / 30) - 1; z <= Math.floor(Math.max(az, bz) / 30) + 1; z++) {
            const key = `${x}|${z}`;
            if (!this.near.has(key)) this.near.set(key, []);
            this.near.get(key).push(piece);
          }
        }
      }
    }
    // the roads that meet at each junction, by the survey's junction number
    this.meets = new Map();
    for (const road of streets.roads) {
      if (road.class === 'pedestrian') continue;
      for (const [node, first] of [[road.a, true], [road.b, false]]) {
        if (!this.meets.has(node)) this.meets.set(node, { x: streets.nodes[node][0], z: streets.nodes[node][1], roads: [] });
        this.meets.get(node).roads.push({ road, first });
      }
    }
  }

  // the closest road: which way it runs, how far off, and where its middle is
  #nearest(x, z) {
    let best = null;
    for (const p of this.near.get(`${Math.floor(x / 30)}|${Math.floor(z / 30)}`) || []) {
      const dx = p.bx - p.ax, dz = p.bz - p.az, len = dx * dx + dz * dz || 1;
      const k = Math.max(0, Math.min(1, ((x - p.ax) * dx + (z - p.az) * dz) / len));
      const gap = Math.hypot(x - p.ax - dx * k, z - p.az - dz * k);
      if (!best || gap < best.gap) best = { gap, road: p.road, dx: dx / Math.sqrt(len), dz: dz / Math.sqrt(len), px: p.ax + dx * k, pz: p.az + dz * k };
    }
    return best;
  }

  #walker(road) {
    const pts = road.points, lengths = [0];
    for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = lengths[lengths.length - 1];
    const at = (s, offset = 0) => {
      let i = 1;
      while (i < pts.length - 1 && lengths[i] < s) i++;
      const len = lengths[i] - lengths[i - 1] || 1, k = (s - lengths[i - 1]) / len;
      const dx = (pts[i][0] - pts[i - 1][0]) / len, dz = (pts[i][1] - pts[i - 1][1]) / len;
      // offset is to the right of travel
      return { x: pts[i - 1][0] + dx * len * k - dz * offset, z: pts[i - 1][1] + dz * len * k + dx * offset, dx, dz, yaw: Math.atan2(dx, dz) };
    };
    return { total, at };
  }

  // half the width of the widest street crossing at an end, or 0 if none does
  #crossed(road, first) {
    const meet = this.meets.get(first ? road.a : road.b);
    return Math.max(0, ...(meet?.roads.filter((r) => r.road.name !== road.name).map((r) => r.road.width / 2) || []));
  }

  add(type, x, z, more = {}) {
    if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) return null;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = `${i}|${j}`;
    if (!this.cells.has(key)) this.cells.set(key, { i, j, items: [], walls: [], meshes: null });
    const item = { type, x, z, y: WALK, yaw: 0, v: 0, ...more };
    this.cells.get(key).items.push(item);
    return item;
  }

  // a box he and his car cannot pass through
  #block(item, half, long) {
    if (!item) return;
    const s = Math.sin(item.yaw), c = Math.cos(item.yaw);
    // `long` runs across the way it faces, `half` along it
    const p = [[-half, -long], [half, -long], [half, long], [-half, long]].map(([f, side]) => [item.x + s * f + c * side, item.z + c * f - s * side]);
    const cell = this.cells.get(`${Math.floor(item.x / CELL)}|${Math.floor(item.z / CELL)}`);
    for (let i = 0; i < 4; i++) cell.walls.push(p[i][0], p[i][1], p[(i + 1) % 4][0], p[(i + 1) % 4][1], 1.2);
  }

  // ---- in the road ----

  #road(streets) {
    const rnd = this.random;
    let sinceStack = 0;
    for (const road of streets.roads) {
      if (road.class === 'pedestrian') continue;
      const { total, at } = this.#walker(road);
      const width = road.width, parks = Math.min(2, road.parking || 0), lanes = Math.max(1, road.travel || 1);
      const low = -width / 2 + (parks >= 2 && width > 9 ? 2.4 : 0), high = width / 2 - (parks >= 1 && width > 7.5 ? 2.4 : 0);
      const trimA = this.#crossed(road, true), trimB = this.#crossed(road, false);
      const from = trimA ? trimA + 6.2 : 0, to = total - (trimB ? trimB + 6.2 : 0);
      const any = () => low + 0.6 + rnd() * Math.max(0.1, high - low - 1.2);
      const every = (start, end, gap, spread, go) => { for (let s = start + rnd() * gap; s < end; s += gap + rnd() * spread) go(s); };
      const drop = (type, s, offset, more) => { const p = at(s, offset); return this.add(type, p.x, p.z, { yaw: p.yaw, y: ROAD, ...more }); };

      every(0, total, 8, 15, (s) => drop('cover', s, any(), { v: Math.floor(rnd() * 4), w: rnd() < 0.75 ? 0.78 : 0.4 }));
      every(0, total, 11, 26, (s) => drop('patch', s, any(), { v: Math.floor(rnd() * 3), w: 0.7 + rnd() * 1.8, l: 0.8 + rnd() * rnd() * 7 }));
      every(0, total, 5, 11, (s) => {
        const p = at(s, any());
        this.add('tar', p.x, p.z, { yaw: p.yaw + (rnd() < 0.45 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.2, l: 1.5 + rnd() * 4 });
      });
      for (const [side, there] of [[low - 1.2, low > -width / 2], [high + 1.2, high < width / 2]]) {
        if (there) every(from, to, 4, 7, (s) => drop('oil', s, side + (rnd() - 0.5) * 0.5, { w: 0.6 + rnd() * 0.9 }));
      }
      sinceStack += total;
      if (width >= 15 && sinceStack > 420 && total > 30) { sinceStack = 0; drop('stack', total * 0.5, any(), {}); }

      // bus lane on the right, bike lane on the left, as on 1st and 2nd Avenue
      const stretch = (step, go) => { for (let s = from; s < to - 0.5; s += step) go(s + Math.min(step, to - s) / 2, Math.min(step, to - s)); };
      if (BUS.has(road.name) && lanes >= 3) {
        const offset = high - 1.6;
        stretch(5, (s, l) => drop('lane', s, offset, { v: 'red', w: 3.0, l }));
        stretch(5, (s, l) => drop('mark', s, offset - 1.6, { v: 'paint', w: 0.16, l }));
        for (let s = from + 9; s < to - 4; s += 42) drop('mark', s, offset, { v: 'busonly', w: 2.5, l: 4.6 });
      }
      const protect = PROTECTED.has(road.name), painted = PAINTED.has(road.name);
      if (protect || painted) {
        const offset = protect ? low + 0.95 : high - 0.85, w = protect ? 1.7 : 1.4;
        stretch(5, (s, l) => drop('lane', s, offset, { v: 'green', w, l }));
        for (let s = from + 6; s < to - 3; s += 28) drop('mark', s, offset, { v: 'bikemark', w: 0.8, l: 1.8 });
        if (protect) {
          stretch(4, (s, l) => drop('mark', s, offset + w / 2 + 0.32, { v: 'hatch', w: 0.6, l }));
          stretch(6, (s) => drop('delineator', s, offset + w / 2 + 0.32, {}));
        }
      }
      // turn arrows before a corner
      if (lanes >= 2 && trimB && to - from > 14) {
        const each = (high - low) / lanes;
        for (let k = 0; k < lanes; k++) {
          if (!road.oneway && k < lanes / 2) continue;
          if (BUS.has(road.name) && k === lanes - 1) continue;
          drop('mark', to - 4, low + each * (k + 0.5), { v: k === 0 ? 'left' : k === lanes - 1 ? 'right' : 'ahead', w: 1.0, l: 2.6 });
        }
      }
      // catch basins and warning pads where each crosswalk lands
      for (const [trim, first] of [[trimA, true], [trimB, false]]) {
        if (!trim || total < trim + 7) continue;
        const cross = first ? trim + 2.3 : total - trim - 2.3, past = first ? trim + 5.4 : total - trim - 5.4;
        for (const side of [-1, 1]) {
          const pad = at(cross, side * (width / 2 + 0.6));
          if (this.world.surfaceAt(pad.x, pad.z) === 2) this.add('pad', pad.x, pad.z, { yaw: pad.yaw, w: 0.85, l: 1.9 });
          // nearer or farther, to sit on the kerb wherever the survey drew it
          for (const near of [0.28, 0.9, 1.5]) {
            const g = at(past, side * (width / 2 - near));
            const beyond = at(past, side * (width / 2 - near + 0.5));
            if (this.world.surfaceAt(g.x, g.z) === 1 && this.world.surfaceAt(beyond.x, beyond.z) === 2) {
              // v says which side of the grate the kerb is on
              this.add('grate', g.x, g.z, { yaw: g.yaw, y: ROAD, v: -side });
              break;
            }
          }
        }
      }
    }
  }

  // ---- where streets cross ----

  #corners() {
    const rnd = this.random, world = this.world;
    for (const meet of this.meets.values()) {
      const legs = [];
      for (const { road, first } of meet.roads) {
        // head far enough along to be sure of the direction
        const p = first ? road.points : [...road.points].reverse(), a = p[0];
        const b = p.find((q) => Math.hypot(q[0] - a[0], q[1] - a[1]) > 8) || p[p.length - 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const leg = { road, first, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len };
        if (!legs.some((l) => l.dx * leg.dx + l.dz * leg.dz > 0.9)) legs.push(leg);
      }
      if (legs.length < 3) continue;
      legs.sort((a, b) => Math.atan2(a.dz, a.dx) - Math.atan2(b.dz, b.dx));
      let corner = 0;
      for (let i = 0; i < legs.length; i++) {
        const a = legs[i], b = legs[(i + 1) % legs.length];
        if (Math.abs(a.dx * b.dx + a.dz * b.dz) > 0.6) continue;
        const spot = (ka, kb) => ({
          x: meet.x + a.dx * (b.road.width / 2 + ka) + b.dx * (a.road.width / 2 + kb),
          z: meet.z + a.dz * (b.road.width / 2 + ka) + b.dz * (a.road.width / 2 + kb),
        });
        const free = (p) => world.surfaceAt(p.x, p.z) === 2 && !world.inBuilding(p.x, p.z, 0.35);
        const place = (type, ka, kb, more) => { const p = spot(ka, kb); if (free(p)) this.add(type, p.x, p.z, more); };
        // the arrow points the way the traffic goes, which is the way the points run
        const way = a.road.oneway ? { yaw: Math.atan2(a.dx, a.dz) + (a.first ? 0 : Math.PI) } : null;
        if (way && corner % 2 === 0) place('oneway', 1.7, 0.6, way);
        const toward = Math.atan2(-b.dx, -b.dz);
        if (corner % 2 === 1) place('basket', 0.7, 0.7, { v: rnd() < 0.5 ? 1 : 0 });
        if (rnd() < 0.3) place('newsboxes', 5.2, 0.65, { yaw: toward + Math.PI, v: Math.floor(rnd() * 15) });
        corner++;
      }
    }
  }

  // ---- along the kerbs ----

  #kerbs(streets) {
    const rnd = this.random, world = this.world, c = streets.curbs;
    // one of a kind no closer than `apart` to the last of it
    const taken = new Map();
    const clear = (kind, x, z, apart) => {
      const i = Math.floor(x / 40), j = Math.floor(z / 40);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (taken.get(`${kind}|${i + a}|${j + b}`)?.some(([px, pz]) => Math.hypot(px - x, pz - z) < apart)) return false;
      const key = `${kind}|${i}|${j}`;
      if (!taken.has(key)) taken.set(key, []);
      taken.get(key).push([x, z]);
      return true;
    };
    const crossings = [...this.meets.values()].filter((m) => m.roads.length > 2);
    const corner = (x, z, r) => crossings.some((m) => Math.abs(m.x - x) < r && Math.abs(m.z - z) < r);
    for (let k = 0; k < c.length; k += 5) {
      const [ax, az, bx, bz, side] = [c[k], c[k + 1], c[k + 2], c[k + 3], c[k + 4]];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.3 || Math.abs(ax) > EDGE || Math.abs(az) > EDGE) continue;
      const tx = (bx - ax) / len, tz = (bz - az) / len;
      const ox = -tz * side, oz = tx * side;                 // toward the road
      const yaw = Math.atan2(tx, tz);
      // the grime strip's dense edge (its top) faces the kerb; short lengths,
      // each a little different, so it never reads as a dashed line
      for (let s = 0; s < len - 0.05;) {
        const piece = Math.min(len - s, 2.2 + rnd() * 2.6), mid = s + piece / 2;
        this.add('grime', ax + tx * mid + ox * 0.27, az + tz * mid + oz * 0.27, { yaw: Math.atan2(-ox, -oz), w: piece, v: rnd() < 0.5 ? 1 : 0 });
        s += piece;
      }
      for (let s = rnd() * 2.2; s < len; s += 0.8 + rnd() * 2.6) {
        const off = 0.08 + rnd() * rnd() * 0.7, gutter = rnd() < 0.72;
        const x = ax + tx * s + ox * (gutter ? off : -off * 3), z = az + tz * s + oz * (gutter ? off : -off * 3);
        this.add('litter', x, z, { y: gutter ? ROAD : WALK, v: Math.floor(rnd() * 6), w: 0.07 + rnd() * 0.11, yaw: rnd() * 6.28 });
      }
      const back = (s, d) => ({ x: ax + tx * s - ox * d, z: az + tz * s - oz * d });
      const free = (p) => world.surfaceAt(p.x, p.z) === 2 && !world.inBuilding(p.x, p.z, 0.3);
      const maybe = (chance, d, apart, kind, more) => {
        if (rnd() > chance) return;
        const p = back(rnd() * len, d);
        if (free(p) && clear(kind, p.x, p.z, apart) && !corner(p.x, p.z, 11)) this.add(kind, p.x, p.z, more());
      };
      // plates face along the street
      // the cart stands near the corner, window side to the pavement
      if (rnd() < len / 70) {
        const p = back(rnd() * len, 1.25);
        if (free(p) && corner(p.x, p.z, 30) && !corner(p.x, p.z, 13) && clear('cart', p.x, p.z, 70)) this.#block(this.add('foodcart', p.x, p.z, { yaw: Math.atan2(-ox, -oz), v: Math.floor(rnd() * 6) }), 0.55, 1.05);
      }
      if (rnd() < len / 30) {
        const p = back(rnd() * len, 0.7);
        if (free(p) && !corner(p.x, p.z, 14) && clear('planter', p.x, p.z, 34)) this.#block(this.add('planter', p.x, p.z, { yaw: Math.atan2(ox, oz), v: Math.floor(rnd() * 4) }), 0.28, 0.66);
      }
      maybe(len / 9, 0.45, 23, 'parking', () => ({ yaw, v: Math.floor(rnd() * 4) }));
      maybe(len / 25, 0.5, 55, 'meter', () => ({ yaw: Math.atan2(-ox, -oz) }));
      maybe(len / 13, 0.55, 19, 'bags', () => ({ yaw: Math.atan2(ox, oz) + Math.PI / 2, v: 2 + Math.floor(rnd() * 6) }));
    }
  }

  // ---- against the buildings ----

  #frontages() {
    const rnd = this.random, world = this.world, buildings = world.buildings;
    const free = (x, z) => world.surfaceAt(x, z) === 2 && !world.inBuilding(x, z, 0.1);
    for (const shop of buildings.shops) {
      const yaw = Math.atan2(shop.nx, shop.nz), tx = shop.nz, tz = -shop.nx;
      const spot = (out, side) => [shop.x + shop.nx * out + tx * side, shop.z + shop.nz * out + tz * side];
      if (rnd() < 0.34) {
        const [x, z] = spot(0.72, (rnd() < 0.5 ? -1 : 1) * 1.6);
        if (free(x, z)) this.add('cellar', x, z, { yaw });
      }
      if ((shop.kind === 'cafe' || shop.kind === 'bar' || shop.kind === 'restaurant') && rnd() < 0.35) {
        const [x, z] = spot(1.15, -1.1);
        if (free(x, z)) this.add('chalk', x, z, { yaw: yaw + Math.PI / 2 });
      }
      // what each kind of shop puts out on the pavement
      if ((shop.kind === 'deli' || shop.kind === 'grocery') && rnd() < 0.85) {
        const [x, z] = spot(0.62, 0.4);
        if (free(x, z)) this.#block(this.add('fruitstand', x, z, { yaw, v: Math.floor(rnd() * 6) }), 0.3, 1.24);
        const [a, b] = spot(0.55, -1.75);
        if (rnd() < 0.6 && free(a, b)) this.add('flowers', a, b, { yaw, v: Math.floor(rnd() * 6) });
      } else if (shop.kind === 'flowers') {
        const [x, z] = spot(0.6, 0);
        if (free(x, z)) this.add('flowers', x, z, { yaw, v: Math.floor(rnd() * 6) });
      }
      if (['cafe', 'bakery', 'restaurant', 'bar', 'icecream'].includes(shop.kind) && rnd() < 0.45) {
        const [x, z] = spot(1.35, 0);
        const [a, b] = spot(2.0, 1.4), [c, d] = spot(2.0, -1.4);
        if (free(x, z) && free(a, b) && free(c, d)) this.#block(this.add('tables', x, z, { yaw, v: Math.floor(rnd() * 3) }), 0.36, 1.6);
      }
    }
    const sheds = [];
    for (const plan of buildings.plans) {
      const door = plan.door;
      if (!door) continue;
      const yaw = Math.atan2(door.nx, door.nz);
      if (rnd() < 0.3) {
        const x = door.x + door.nz * 1.7, z = door.z - door.nx * 1.7;
        if (free(x + door.nx * 0.3, z + door.nz * 0.3)) this.add('standpipe', x, z, { yaw });
      }
      if (door.len >= 11 && rnd() < 0.045 && !sheds.some(([x, z]) => Math.hypot(x - door.x, z - door.z) < 90)) {
        const l = Math.min(20, door.len);
        if (![-0.4, 0, 0.4].every((k) => free(door.x + door.nz * l * k + door.nx * 2.7, door.z - door.nx * l * k + door.nz * 2.7))) continue;
        sheds.push([door.x, door.z]);
        this.add('shed', door.x, door.z, { yaw, l });
      }
    }
  }

  // ---- what the survey says is there ----

  #surveyed(survey, docks) {
    const rnd = this.random, world = this.world;
    // square to the nearest street, moved back onto the sidewalk if needed
    const settle = (x, z, room) => {
      const near = this.#nearest(x, z);
      if (!near) return null;
      let nx = -near.dz, nz = near.dx;                       // from the road outward
      if ((x - near.px) * nx + (z - near.pz) * nz < 0) { nx = -nx; nz = -nz; }
      const half = near.road.width / 2;
      let off = Math.max(near.gap, half + room);
      for (let i = 0; i < 8; i++, off += 0.4) {
        const px = near.px + nx * off, pz = near.pz + nz * off;
        if (world.surfaceAt(px, pz) === 2 && !world.inBuilding(px, pz, Math.min(0.9, room * 0.8))) {
          return { x: px, z: pz, along: Math.atan2(near.dx, near.dz), toRoad: Math.atan2(-nx, -nz) };
        }
      }
      return null;
    };
    const solid = (item, half, long) => {
      // a box he and his car cannot pass through
      const s = Math.sin(item.yaw), c = Math.cos(item.yaw);
      const p = [[-long, -half], [long, -half], [long, half], [-long, half]].map(([f, side]) => [item.x + s * f + c * side, item.z + c * f - s * side]);
      const cell = this.cells.get(`${Math.floor(item.x / CELL)}|${Math.floor(item.z / CELL)}`);
      for (let i = 0; i < 4; i++) cell.walls.push(p[i][0], p[i][1], p[(i + 1) % 4][0], p[(i + 1) % 4][1], 1.6);
    };
    for (const [x, z] of survey.subway || []) {
      const at = settle(x, z, 1.7);
      if (at) { const it = this.add('subway', at.x, at.z, { yaw: at.along }); if (it) solid(it, 1.0, 2.0); }
    }
    (survey.bus_stops || []).forEach(([x, z], i) => {
      const shelter = settle(x, z, 1.6);
      const at = shelter || settle(x, z, 0.45);
      if (!at) return;
      // the shelter's back is away from the road
      const side = Math.cos(at.toRoad - (at.along + Math.PI / 2));
      const it = this.add('busstop', at.x, at.z, { yaw: side > 0 ? at.along : at.along + Math.PI, v: shelter && i % 3 !== 2 ? 1 + i % 3 : 0 });
      if (it?.v) solid(it, 0.75, 2.0);
    });
    for (const [x, z] of survey.bike_racks || []) {
      const at = settle(x, z, 0.6);
      if (at) this.add('rack', at.x, at.z, { yaw: at.along, v: rnd() < 0.4 ? 1 + Math.floor(rnd() * 9) : 0 });
    }
    for (const [x, z] of survey.post_boxes || []) {
      const at = settle(x, z, 0.6);
      if (at) this.add('mailbox', at.x, at.z, { yaw: at.toRoad });
    }
    (docks || []).forEach(([x, z], i) => {
      const at = settle(x, z, 1.0);
      if (at) this.add('dock', at.x, at.z, { yaw: at.along, v: i });
    });
    for (const t of world.trees || []) {
      const near = this.#nearest(t.x, t.z);
      if (near && world.surfaceAt(t.x, t.z) === 2) this.add('pit', t.x, t.z, { yaw: Math.atan2(near.dx, near.dz) });
    }
    // tall screens along the avenues
    let last = [];
    for (const piece of new Set([...this.near.values()].flat())) {
      if (piece.road.width < 15) continue;
      const x = (piece.ax + piece.bx) / 2, z = (piece.az + piece.bz) / 2;
      if (last.some(([px, pz]) => Math.hypot(px - x, pz - z) < 130)) continue;
      last.push([x, z]);
      const at = settle(x + (piece.bz - piece.az) * 0.001, z - (piece.bx - piece.ax) * 0.001, 0.8);
      if (at) { const it = this.add('kiosk', at.x, at.z, { yaw: at.along }); if (it) solid(it, 0.2, 0.55); }
    }
  }

  // ---- turning a square's list into meshes ----

  // draws as many of the square's things as fit before `until`, so a full
  // square is spread over several frames; true once it is standing
  #raise(job, until) {
    const { cell, m } = job;
    while (job.at < cell.items.length) {
      const item = cell.items[job.at++], made = this.dressing && asMade(item);
      if (made) { job.made.push(...made); continue; }
      THINGS[item.type](m, item);
      if ((job.at & 7) === 0 && performance.now() > until) return false;
    }
    cell.meshes = [];
    this.dressing?.addItems(`road:${cell.i}|${cell.j}`, job.made);
    for (const name of ['paint', 'solid', 'glow']) {
      if (m[name].empty) continue;
      const mesh = new THREE.Mesh(m[name].geometry(), this.materials[name]);
      mesh.castShadow = name === 'solid';
      mesh.receiveShadow = name !== 'glow';
      if (name === 'paint') mesh.renderOrder = 2;
      this.group.add(mesh);
      cell.meshes.push(mesh);
    }
    if (cell.walls.length) this.world.addWalls(`road:${cell.i}|${cell.j}`, cell.walls);
    return true;
  }

  #drop(cell) {
    for (const mesh of cell.meshes) { this.group.remove(mesh); mesh.geometry.dispose(); }
    cell.meshes = null;
    this.dressing?.removeSquare(`road:${cell.i}|${cell.j}`);
    if (cell.walls.length) this.world.dropWalls(`road:${cell.i}|${cell.j}`);
  }

  #gap(cell, at) {
    const dx = Math.max(cell.i * CELL - at.x, 0, at.x - (cell.i + 1) * CELL);
    const dz = Math.max(cell.j * CELL - at.z, 0, at.z - (cell.j + 1) * CELL);
    return Math.hypot(dx, dz);
  }

  // build what has come near, a square at a time within `budget` milliseconds
  update(at, budget = 2) {
    this.materials.glow.emissiveIntensity = 0.35 + this.night.value * 1.3;
    const until = performance.now() + budget;
    if (at.distanceTo(this.last) > 8) {
      this.last.copy(at);
      this.wanted = [];
      for (const cell of this.cells.values()) {
        const gap = this.#gap(cell, at);
        if (cell.meshes && gap > NEAR * settings.values.detail + KEEP) this.#drop(cell);
        else if (!cell.meshes && gap <= NEAR * settings.values.detail) this.wanted.push(cell);
      }
      this.wanted.sort((a, b) => this.#gap(b, at) - this.#gap(a, at));
    }
    while (this.job || this.wanted?.length) {
      if (!this.job) {
        const cell = this.wanted.pop();
        if (cell.meshes) continue;
        this.job = { cell, at: 0, made: [], m: { paint: new Mesher(), solid: new Mesher(), glow: new Mesher() } };
      }
      if (this.#raise(this.job, until)) this.job = null;
      if (performance.now() > until) break;
    }
  }

  prime(at) { this.job = null; this.last.set(1e9, 0, 0); this.update(at, 1e9); }
}

// The junctions: which have lights, what they show, the poles and walk signs
// round the player, and how someone on foot gets over the road at one. Read off
// the street graph, so every corner of the map has them, not only the old city.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY } from './state.js';
import { clamp } from './util.js';

// a long green, because the streets are wide; then a moment with everyone stopped
const GREEN = 20, AMBER = 3, CLEAR = 3;
export const HALF = GREEN + AMBER + CLEAR;
const WALK = 8;                  // seconds of the white man, then the flashing hand
const RANGE = 190;               // how far off the poles are put up
const MOST = 700;                // of any one part

// where the painted crosswalk lies, past the kerb of the street it runs beside
const inTown = (x, z) => Math.abs(x) < CITY.x && Math.abs(z) < CITY.z;
const stripes = (x, z) => (inTown(x, z) ? 6.5 : 2.4);
const behind = (x, z) => (inTown(x, z) ? 11 : 4.8);        // and where a car stops short of it

const UP = new THREE.Vector3(0, 1, 0);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tinted = (g, hex) => {
  const c = new THREE.Color(hex), n = g.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat()), 3));
  return g;
};

// the orange hand and the white walking figure
function sign(walk) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = g.strokeStyle = walk ? '#f4f6ff' : '#ff7a1a';
  g.lineCap = g.lineJoin = 'round';
  if (walk) {
    g.beginPath(); g.arc(36, 11, 6, 0, 7); g.fill();
    g.lineWidth = 8;
    for (const way of [[[34, 21], [29, 38]], [[29, 38], [39, 47], [41, 58]], [[29, 38], [24, 49], [16, 57]], [[33, 24], [43, 32], [50, 33]], [[33, 24], [23, 28], [20, 37]]]) {
      g.beginPath();
      way.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
  } else {
    g.lineWidth = 7;
    for (const [x, top] of [[23, 14], [31, 9], [39, 11], [47, 17]]) { g.beginPath(); g.moveTo(x, 36); g.lineTo(x, top); g.stroke(); }
    g.lineWidth = 8;
    g.beginPath(); g.moveTo(22, 44); g.lineTo(13, 32); g.stroke();
    g.fillRect(19, 32, 32, 24);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export class Signals {
  constructor(game) {
    this.game = game;
    this.time = 0;
    this.cache = new Map();
    this.stamp = 0;
    this.centre = null;
    this.heads = [];               // where each set of lamps hangs, and which way it looks
    this.lit = [];                 // the junctions standing round him
    this.#models();
  }

  #models() {
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.45 });
    const part = (geometry, material, shadow = false) => {
      const mesh = new THREE.InstancedMesh(geometry, material, MOST);
      mesh.count = 0;
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.game.scene.add(mesh);
      return mesh;
    };
    const DARK = 0x34383d, YELLOW = 0xc79a12;
    this.poles = part(mergeGeometries([tinted(new THREE.CylinderGeometry(0.09, 0.14, 5.9, 8).translate(0, 2.95, 0), DARK),
      tinted(new THREE.CylinderGeometry(0.2, 0.24, 0.5, 8).translate(0, 0.25, 0), DARK)]), metal, true);
    // the arm reaches to -x from the pole; the lamps face +z, at the drivers
    this.arms = part(mergeGeometries([tinted(box(6, 0.12, 0.12, -3, 5.8, 0), DARK), tinted(box(0.5, 1.4, 0.42, -6, 5.65, 0), YELLOW),
      ...[0.42, 0, -0.42].map((dy) => tinted(box(0.4, 0.06, 0.22, -6, 5.65 + dy + 0.17, 0.3), DARK))]), metal);
    this.cases = part(tinted(box(0.56, 0.56, 0.2, 0, 0, 0.2), DARK), metal);
    this.lamps = [0, 1].map(() => [[0.42, 0xff2a1a], [0, 0xffb020], [-0.42, 0x23e06a]].map(([dy, color]) =>
      part(box(0.3, 0.3, 0.06, -6, 5.65 + dy, 0.23), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 0.05 }))));
    const faces = [sign(false), sign(true)];
    this.walkers = [0, 1].map(() => faces.map((map) =>
      part(new THREE.PlaneGeometry(0.46, 0.46).translate(0, 0, 0.31), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.05 }))));
  }

  // ---- the lights ----

  // seconds into its own cycle, for traffic on one of a junction's two axes
  #phase(axis) { return (this.time + axis * HALF) % (HALF * 2); }

  state(axis) {
    const t = this.#phase(axis);
    return t < GREEN ? 'green' : t < GREEN + AMBER ? 'amber' : 'red';
  }

  // for someone walking the same way as that traffic
  walk(axis) {
    const t = this.#phase(axis);
    return t < WALK ? 'walk' : t < GREEN ? 'flash' : 'stop';
  }

  axisOf(j, fx, fz) { return Math.abs(fx * j.rx + fz * j.rz) > 0.707 ? 0 : 1; }

  junction(node) {
    const { nav } = this.game;
    if (this.stamp !== nav.edges.size) { this.stamp = nav.edges.size; this.cache.clear(); }
    let j = this.cache.get(node);
    if (j) return j;
    const [x, z] = nav.nodes[node];
    const arms = (nav.at[node] || []).map(({ edge, dir }) => {
      const p = nav.point(edge, dir, Math.min(14, edge.len));
      const d = Math.hypot(p.x - x, p.z - z) || 1;
      return { edge, dir, gx: (p.x - x) / d, gz: (p.z - z) / d, half: edge.width / 2, drive: edge.drive };
    });
    const roads = arms.filter((a) => a.drive && a.half >= 4.5 && a.edge.name !== 'Shipyard Road');
    // two streets actually crossing, not one street bending
    let lit = roads.length >= 3 && roads.some((a) => roads.some((b) => Math.abs(a.gx * b.gx + a.gz * b.gz) < 0.6));
    // where an interstate parts there are none
    if (roads.every((a) => a.edge.quick)) lit = false;
    // past the city two side streets only have stop signs (forge/place.js)
    if (lit && this.game.state?.giga && !roads.some((a) => a.half >= 6.4)) { const s = this.game.state, size = s.sizes[0]; if (!s.surveyed(Math.floor(x / size), Math.floor(z / size))) lit = false; }
    const wide = roads.reduce((a, b) => (b.half > a.half ? b : a), roads[0]);
    j = { node, x, z, arms, roads, lit, rx: wide?.gx ?? 1, rz: wide?.gz ?? 0 };
    this.cache.set(node, j);
    return j;
  }

  // how far back from the middle of a junction a car heading (fx, fz) stops
  stopLine(j, fx, fz) {
    let cross = 4;
    for (const a of j.roads) if (Math.abs(a.gx * fx + a.gz * fz) < 0.7) cross = Math.max(cross, a.half);
    return cross + behind(j.x, j.z);
  }

  // ---- on foot ----

  // what someone on the pavement does at the end of this block: round the
  // corner, over the street ahead, or over their own
  plan(edge, dir, side, over = false) {
    const { nav } = this.game;
    const j = this.junction(dir > 0 ? edge.b : edge.a);
    const end = nav.point(edge, dir, edge.len);
    const fx = end.fx, fz = end.fz, rx = -fz * side, rz = fx * side;      // ahead, and out toward their pavement
    let ahead = null, near = null, far = null, best = 0.7;
    for (const a of j.arms) {
      if (a.edge === edge) continue;
      const on = a.gx * fx + a.gz * fz, out = a.gx * rx + a.gz * rz;
      if (on > best) { best = on; ahead = a; } else if (Math.abs(on) <= 0.7) { if (out > 0.6) near = a; else if (out < -0.6) far = a; }
    }
    const set = stripes(j.x, j.z), half = edge.width / 2, jitter = (Math.random() - 0.5) * 2.2;
    const spot = (along, out) => [j.x + fx * along + rx * out, j.z + fz * along + rz * out];
    const crossing = (from, to, axis) => ({ x0: from[0], z0: from[1], x1: to[0], z1: to[1], axis, lit: j.lit, go: false });
    const ways = [];
    if (near) ways.push([3, { at: edge.len - near.half - 1.7, next: { edge: near.edge, dir: near.dir, s: half + 1.7, side, over: false } }]);
    if (ahead) {
      const next = { edge: ahead.edge, dir: ahead.dir, s: 0, side, over: false };
      if (near?.drive) {
        const kerb = near.half + 0.8;
        ways.push([6, {
          at: edge.len - near.half - 7,
          cross: crossing(spot(-kerb, half + set + jitter), spot(kerb, ahead.half + set + jitter), this.axisOf(j, fx, fz)),
          next: { ...next, s: kerb },
        }]);
      } else ways.push([6, { at: edge.len, next }]);
    }
    const back = (far ? far.half : 0) + set;
    if (j.lit && far?.drive && !over && edge.len > back + 4) {
      ways.push([1.5, {
        at: edge.len - back - 1,
        cross: crossing(spot(-back - jitter, half + 0.8), spot(-back - jitter, -half - 0.8), this.axisOf(j, rx, rz)),
        next: { edge, dir, s: edge.len - back, side: -side, over: true },
      }]);
    }
    // nowhere else to go: back the way they came, on the same pavement
    let pick = { at: edge.len, next: { edge, dir: -dir, s: 0, side: -side, over: false } };
    let roll = Math.random() * ways.reduce((sum, w) => sum + w[0], 0);
    for (const [weight, way] of ways) if ((roll -= weight) <= 0) { pick = way; break; }
    pick.from = edge;
    pick.dir = dir;
    this.#clear(j, pick, edge, dir, side);
    return pick;
  }

  // the distances above are right where streets meet square on. At a skewed
  // junction they can fall inside another street, so leave the pavement and come
  // back to it only where it is clear of every road
  #clear(j, pick, edge, dir, side) {
    const { nav } = this.game, n = pick.next;
    const on = (e, d, s, sd) => nav.point(e, d, clamp(s, 0, e.len), sd * e.walk);
    let at = Math.min(pick.at, edge.len), from = on(edge, dir, at, side);
    for (let i = 0; i < 20 && at > 0 && nav.inRoad(from.x, from.z); i++) from = on(edge, dir, at -= 2, side);
    let s = n.s, to = on(n.edge, n.dir, s, n.side);
    for (let i = 0; i < 20 && s < n.edge.len && nav.inRoad(to.x, to.z); i++) to = on(n.edge, n.dir, s += 2, n.side);
    pick.at = at;
    pick.next = { ...n, s };
    const c = pick.cross;
    // the painted stripes, unless either end of them is out in traffic here
    if (c && !nav.inRoad(c.x0, c.z0) && !nav.inRoad(c.x1, c.z1)) return;
    const long = Math.hypot(to.x - from.x, to.z - from.z), steps = Math.ceil(long / 2.5);
    for (let i = 1; i < steps; i++) {
      if (!nav.inRoad(from.x + (to.x - from.x) * i / steps, from.z + (to.z - from.z) * i / steps)) continue;
      pick.cross = { x0: from.x, z0: from.z, x1: to.x, z1: to.z, axis: this.axisOf(j, (to.x - from.x) / long, (to.z - from.z) / long), lit: j.lit, go: false };
      return;
    }
    if (c) delete pick.cross;
  }

  // carry someone `step` metres along their pavement
  advance(w, step) {
    if (w.plan && (w.plan.from !== w.edge || w.plan.dir !== w.dir)) w.plan = null;
    w.s += step;
    if (!w.plan && w.s >= w.edge.len - 45) w.plan = this.plan(w.edge, w.dir, w.side, w.over);
    const plan = w.plan;
    if (!plan || w.s < plan.at) return;
    w.plan = null;
    if (plan.cross) w.cross = { ...plan.cross, next: plan.next };
    else Object.assign(w, plan.next);
  }

  mayGo(cross) { return !cross.lit || this.walk(cross.axis) === 'walk'; }

  // brisk enough to be over before the cars are let go
  hurry(cross, x, z, speed) {
    if (!cross.lit) return speed;
    const left = HALF - this.#phase(cross.axis) - 1.5;
    return left > 0 ? clamp(Math.hypot(cross.x1 - x, cross.z1 - z) / left, speed, 3.2) : 3.2;
  }

  // one of the far-off crowd at a kerb; false while they stand and wait
  walkOver(w, speed, dt) {
    const c = w.cross;
    const toward = (x, z, v) => {
      const dx = x - w.x, dz = z - w.z, d = Math.hypot(dx, dz);
      if (d < 0.4) return true;
      const k = Math.min(1, v * dt / d);
      w.x += dx * k;
      w.z += dz * k;
      w.yaw = Math.atan2(dx, dz);
      return false;
    };
    if (!c.go) {
      if (!toward(c.x0, c.z0, speed)) return true;
      w.yaw = Math.atan2(c.x1 - c.x0, c.z1 - c.z0);
      if (!this.mayGo(c)) return false;
      c.go = true;
    }
    if (toward(c.x1, c.z1, this.hurry(c, w.x, w.z, speed))) {
      Object.assign(w, c.next);
      w.cross = null;
    }
    return true;
  }

  // ---- every frame ----

  update(dt, at) {
    this.time += dt;
    for (let axis = 0; axis < 2; axis++) {
      const lit = ['red', 'amber', 'green'].indexOf(this.state(axis));
      this.lamps[axis].forEach((mesh, i) => { mesh.material.emissiveIntensity = i === lit ? 2.6 : 0.05; });
      const walk = this.walk(axis), blink = this.time % 1 < 0.55;
      this.walkers[axis][0].material.emissiveIntensity = walk === 'stop' || walk === 'flash' && blink ? 3 : 0.04;
      this.walkers[axis][1].material.emissiveIntensity = walk === 'walk' ? 2.8 : 0.04;
    }
    if (!this.centre || Math.hypot(at.x - this.centre.x, at.z - this.centre.z) > 30 || this.built !== this.game.nav.edges.size) this.#raise(at);
  }

  // put up the poles round a spot
  #raise(at) {
    const { nav, world } = this.game;
    this.centre = { x: at.x, z: at.z };
    this.built = nav.edges.size;
    const nodes = new Set();
    for (const e of nav.around(at.x, at.z, RANGE, true)) nodes.add(e.a).add(e.b);
    this.lit.length = this.heads.length = 0;
    const all = [this.poles, this.arms, this.cases, ...this.lamps.flat(), ...this.walkers.flat()];
    for (const mesh of all) mesh.count = 0;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const put = (mesh, x, y, z, yaw) => { if (mesh.count < MOST) mesh.setMatrixAt(mesh.count++, m.compose(p.set(x, y, z), q.setFromAxisAngle(UP, yaw), one)); };
    const stops = [], taken = [];
    for (const node of nodes) {
      const j = this.junction(node);
      if (!j.lit || Math.hypot(j.x - at.x, j.z - at.z) > RANGE) continue;
      this.lit.push(j);
      const round = [...j.roads].sort((a, b) => Math.atan2(a.gz, a.gx) - Math.atan2(b.gz, b.gx));
      for (let i = 0; i < round.length; i++) {
        const a = round[i], b = round[(i + 1) % round.length];
        const sin = a.gx * b.gz - a.gz * b.gx;          // b lies this far round from a
        if (sin < 0.5) continue;
        const ka = (b.half + 0.9) / sin, kb = (a.half + 0.9) / sin;
        let x = j.x + a.gx * ka + b.gx * kb, z = j.z + a.gz * ka + b.gz * kb;
        // the kerbs are drawn a little wider than the survey has the street: step back onto the pavement
        const d = Math.hypot(x - j.x, z - j.z), ox = (x - j.x) / d, oz = (z - j.z) / d;
        for (let back = 0; back < 6 && world.surfaceAt(x, z) === 1; back += 0.5) { x += ox * 0.5; z += oz * 0.5; }
        if (world.surfaceAt(x, z) === 1 || taken.some(([tx, tz]) => Math.abs(tx - x) < 3 && Math.abs(tz - z) < 3)) continue;
        taken.push([x, z]);
        const y = world.floorAt(x, z);
        put(this.poles, x, y, z, 0);
        // the near-right corner for whoever is coming in along b
        if (!b.edge.oneway || b.dir < 0) {
          const yaw = Math.atan2(b.gx, b.gz), axis = this.axisOf(j, b.gx, b.gz);
          for (const mesh of [this.arms, ...this.lamps[axis]]) put(mesh, x, y, z, yaw);
          const fx = Math.sin(yaw), fz = Math.cos(yaw);
          this.heads.push({ x: x - 6 * fz + fx * 0.4, y: y + 5.65, z: z + 6 * fx + fz * 0.4, fx, fz, axis });
        }
        // and a walk sign for each street to be crossed from here, facing whoever is coming over
        for (const [away, height] of [[a, 2.95], [b, 2.35]]) {
          const yaw = Math.atan2(-away.gx, -away.gz), axis = this.axisOf(j, away.gx, away.gz);
          for (const mesh of [this.cases, ...this.walkers[axis]]) put(mesh, x, y + height, z, yaw);
        }
        const r = 0.14;
        stops.push(x - r, z - r, x + r, z - r, 6, x + r, z - r, x + r, z + r, 6, x + r, z + r, x - r, z + r, 6, x - r, z + r, x - r, z - r, 6);
      }
    }
    for (const mesh of all) mesh.instanceMatrix.needsUpdate = true;
    world.dropWalls('signals');
    world.addWalls('signals', stops);
  }
}

// New York's elevated railways: steel viaducts over the avenues they really run
// above, stations with a stair down to the pavement, and trains that keep a
// timetable and can be walked into and ridden.
//
// Everything about a line is worked out from how far along it something is.
// Trains are never moved step by step: where each one is follows from the clock,
// so a line of forty trains costs nothing until one of them is in sight.
import * as THREE from 'three';
import { WIDE } from './scale.js';
import { once, pace, settled } from './pace.js';
import { KERB, ROADWAY } from './paving.js';
import { Riders } from './elevated/riders.js';
import { Mesh3, steelMaterial, viaduct, outline, platforms, way, car, plainCar, CAR, DECK, DEEP, LEGS, FLOOR, EDGE, BACK, HALF } from './elevated/steel.js';

const PIECE = 16;                    // points of a line drawn together
const NEAR = 210, SIGHT = 1700;      // how far off its detail and its outline are seen
const PAINTS = { Flushing: '#47595e', Jamaica: '#4d5642', Jerome: '#3b4d42', Westchester: '#574a3d', 'White Plains': '#465459', Pelham: '#3f4d48',
  Astoria: '#474f59', 'West End': '#4d4d43', Culver: '#58453d', 'New Lots': '#404b56', Liberty: '#434f43', Broadway: '#424c45' };
const SPEED = 18, PULL = 1.15, DWELL = 15, CARS = 6, HEADWAY = 95;
const CROSS = 74;                    // the crossover beyond the last platform's end
const FARE = 3;

const smooth = (t) => t * t * (3 - 2 * t);
const clamp = THREE.MathUtils.clamp;
const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), face = new THREE.Euler(0, 0, 0, 'YZX');

// how long it takes to go `d` from rest to rest, and how far one is after `t`
const trip = (d) => (d > SPEED * SPEED / PULL ? d / SPEED + SPEED / PULL : 2 * Math.sqrt(d / PULL));
const along = (d, t) => {
  const T = trip(d), ramp = Math.min(SPEED / PULL, T / 2);
  if (t >= T) return d;
  if (t < ramp) return PULL * t * t / 2;
  if (t > T - ramp) return d - PULL * (T - t) ** 2 / 2;
  return PULL * ramp * ramp / 2 + PULL * ramp * (t - ramp);
};

class Line {
  constructor({ name, colour, step, pts, land, bents, wide, stations }) {
    this.name = name;
    this.colour = colour;
    this.paint = PAINTS[name] || '#55605a';
    this.step = step * WIDE;
    this.n = land.length;
    this.x = new Float32Array(this.n); this.z = new Float32Array(this.n); this.y = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.x[i] = pts[i * 2] * WIDE; this.z[i] = pts[i * 2 + 1] * WIDE; this.y[i] = land[i] + 7.5; }
    this.length = (this.n - 1) * this.step;
    this.bents = [];
    // they are set closer in life, on shorter streets
    for (const i of bents) if (!this.bents.length || (i - this.bents[this.bents.length - 1]) * this.step >= 14) this.bents.push(i);
    this.stops = stations.map(([title, s], i) => ({ title, s: clamp(s * WIDE, HALF + 20, this.length - HALF - 20), half: wide[i] * WIDE / 2, line: this, ways: null, i }));
    this.stops = this.stops.filter((a, i, all) => !i || a.s - all[i - 1].s > HALF * 2 + 40);
    this.stops.forEach((a, i) => { a.i = i; });
    this.#timetable();
    this.pieces = [];
    for (let i = 0; i + 1 < this.n; i += PIECE) {
      const to = Math.min(this.n - 1, i + PIECE), mid = (i + to) >> 1;
      this.pieces.push({ line: this, i0: i, i1: to, x: this.x[mid], y: this.y[mid], z: this.z[mid], near: null, far: null });
    }
  }

  // there and back: what a train is doing at every moment of its round
  #timetable() {
    const legs = [], { stops } = this;
    let t = 0;
    const round = [...stops.keys()].map((i) => [i, 1]).concat([...stops.keys()].reverse().map((i) => [i, -1]));
    round.forEach(([i, dir], k) => {
      const [next] = round[(k + 1) % round.length], stay = i === next ? 0 : DWELL;
      if (stay) { legs.push({ t, stop: i, dir, wait: stay }); t += stay; }
      const d = Math.abs(stops[next].s - stops[i].s);
      if (d) { legs.push({ t, from: stops[i].s, d, dir, to: next }); t += trip(d); }
    });
    // at each end it stands once, then goes back the way it came
    this.legs = legs;
    this.round = t;
    this.trains = Math.max(1, Math.round(t / HEADWAY));
  }

  height(s) {
    const f = clamp(s / this.step, 0, this.n - 1.001), i = Math.floor(f);
    return this.y[i] + (this.y[i + 1] - this.y[i]) * (f - i);
  }

  // the middle of the line at `s`, and which way it runs
  point(s, out = {}) {
    const f = clamp(s / this.step, 0, this.n - 1.001), i = Math.floor(f), k = f - i, { x, z } = this;
    out.x = x[i] + (x[i + 1] - x[i]) * k;
    out.z = z[i] + (z[i + 1] - z[i]) * k;
    // the heading turns evenly between the points, so nothing jerks on a bend
    const a = Math.max(0, i - 1), b = Math.min(this.n - 1, i + 2);
    const ax = x[i + 1] - x[a], az = z[i + 1] - z[a], bx = x[b] - x[i], bz = z[b] - z[i];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    let tx = ax / la * (1 - k) + bx / lb * k, tz = az / la * (1 - k) + bz / lb * k;
    const l = Math.hypot(tx, tz) || 1;
    out.tx = tx / l; out.tz = tz / l;
    out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * k;
    return out;
  }

  at(s, o, y = 0) {
    const p = this.point(s);
    return [p.x - p.tz * o, p.y + y, p.z + p.tx * o];
  }

  stationAt(s, half) { return this.stops.find((p) => Math.abs(p.s - s) <= half) || null; }

  // the nearest place on the line, looking only about `hint` if there is one
  find(x, z, from = 0, to = this.n - 1) {
    let best = null, far = 1e18;
    for (let i = Math.max(0, from); i < Math.min(this.n - 1, to); i++) {
      const dx = this.x[i + 1] - this.x[i], dz = this.z[i + 1] - this.z[i], l2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - this.x[i]) * dx + (z - this.z[i]) * dz) / l2, 0, 1);
      const px = x - this.x[i] - dx * t, pz = z - this.z[i] - dz * t, d = px * px + pz * pz;
      if (d >= far) continue;
      far = d;
      const l = Math.sqrt(l2);
      best = { s: (i + t) * this.step, o: (-px * dz + pz * dx) / l, i };
    }
    return best;
  }
}

export class Elevated {
  constructor(game) {
    this.game = game;
    this.lines = [];
    this.time = 0;
    this.group = new THREE.Group();
    this.group.name = 'elevated';
    game.scene.add(this.group);
    this.material = steelMaterial();
    this.skin = steelMaterial(true);
    this.pane = new THREE.MeshStandardMaterial({ color: 0x0c1214, transparent: true, opacity: 0.42, roughness: 0.06, metalness: 0.2 });
    this.signs = new Map();
    this.trains = [];              // those in sight: { line, k, s, o, dir, stop, open, cars }
    this.inside = null;            // the train he is in: { id, car }
    this.beat = 0;
    this.riders = new Riders(game, this);
  }

  async load() {
    const response = await fetch('/freehaven/state/el.json');
    if (!response.ok) return false;
    this.lines = (await response.json()).map((l) => new Line(l));
    this.far = new THREE.BatchedMesh(48, 48 * 900, 48 * 1400, this.material);
    this.far.frustumCulled = false;
    this.far.perObjectFrustumCulled = true;
    this.far.sortObjects = false;
    this.group.add(this.far);
    const shape = car(), count = CARS * 5;
    const set = (geometry, material, shadows) => {
      const state = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
      state.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('state', state);
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.cars = set(shape.solid, this.skin, true);
    this.glass = set(shape.glass, this.pane, false);
    this.plain = set(plainCar(), this.skin, false);
    return true;
  }

  // what is drawn once at the start, so that it is ready
  samples() {
    const m = new Mesh3((s, o, y) => [s, y, o]);
    m.bar(0, 0.01, 0, 0.01, 0, 0.01, '#808080');
    const mesh = new THREE.Mesh(m.geometry(), this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    for (const all of [this.cars, this.glass, this.plain]) { all.count = 1; all.setMatrixAt(0, m4.makeScale(0, 0, 0)); all.instanceMatrix.needsUpdate = true; }
    // and as the length of it far off is drawn, many in one
    const far = new THREE.BatchedMesh(1, 48, 72, this.material);
    far.addInstance(far.addGeometry(mesh.geometry));
    far.receiveShadow = true;
    return [mesh, far];
  }

  // ---- the ground under it ----

  #footing(x, z) {
    const { world, state } = this.game;
    const h = state.height(x, z);
    return h == null ? world.heightAt(x, z) : h + ROADWAY;
  }

  // where the stairs come down: clear of the cross streets, one toward each end of
  // each platform
  #ways(stop) {
    if (stop.ways) return stop.ways;
    const { nav } = this.game, { line } = stop;
    const roads = nav.around(...[0, 2].map((k) => line.at(stop.s, 0)[k]), 130, true);
    if (!roads.length) return null;
    // on a pavement, clear of every roadway by a stride
    const clear = (s, o) => {
      const [x, , z] = line.at(s, o);
      let gap = 1e9;
      for (const e of roads) {
        for (let i = 1; i < e.pts.length; i++) {
          const [ax, az] = e.pts[i - 1], dx = e.pts[i][0] - ax, dz = e.pts[i][1] - az;
          const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          gap = Math.min(gap, Math.hypot(ax + dx * t - x, az + dz * t - z) - e.width / 2);
        }
      }
      return gap;
    };
    const out = Math.max(stop.half + 2.6, BACK + 3.4);
    stop.ways = [];
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        let best = null;
        for (let k = 12; k <= 48; k += 3) {
          for (const dir of [end, -end]) {
            const s = stop.s + end * k, o = side * out;
            const [x, y, z] = line.at(s + dir * 14, o), drop = y + FLOOR - (this.#footing(x, z) - ROADWAY + KERB), run = drop / 0.66;
            let gap = 1e9;
            for (const t of [-0.1, 0.25, 0.5, 0.75, 1, 1.15]) gap = Math.min(gap, clear(s + dir * (1.5 + run * t), o));
            const score = Math.min(gap, 1.5) * 10 - Math.abs(k - 36) * 0.05 - (dir === end ? 0 : 0.4);
            if (!best || score > best.score) best = { score, gap, side, s, out, dir, run, drop };
          }
        }
        if (best && best.gap > 0.6) stop.ways.push(best);
      }
    }
    // never a platform with no way down
    return stop.ways;
  }

  // is this spot of pavement under a stair, so nothing else should stand there
  taken(x, z) {
    for (const line of this.lines) {
      for (const stop of line.stops) {
        const p = line.point(stop.s);
        if (Math.abs(p.x - x) > 110 || Math.abs(p.z - z) > 110) continue;
        const i = Math.floor(stop.s / line.step), at = line.find(x, z, i - 18, i + 18);
        if (Math.abs(at.o) < LEGS + 1.4) return true;
        for (const w of this.#ways(stop) || []) {
          const from = w.s, to = w.s + w.dir * (w.run + 4);
          if (Math.abs(at.o - w.side * w.out) < 2.2 && at.s > Math.min(from, to) - 2.4 && at.s < Math.max(from, to) + 2.4) return true;
        }
      }
    }
    return false;
  }

  // ---- building ----

  // the detail of a piece, over as many frames as it needs
  *#raise(piece) {
    const { line, i0, i1 } = piece, origin = [piece.x, piece.y, piece.z];
    const where = (s, o, y) => line.at(s, o, y);
    const m = new Mesh3(where, origin), foot = (s, o) => { const [x, , z] = line.at(s, o); return this.#footing(x, z); };
    yield* viaduct(line, i0, i1, m, foot);
    const { world } = this.game, walls = [], a = i0 * line.step, b = i1 * line.step;
    const wall = (s0, o0, s1, o1, top, base) => {
      const p = line.at(s0, o0), q = line.at(s1, o1);
      walls.push([p[0], p[2], q[0], q[2], top, base]);
    };
    for (const i of line.bents) {
      if (i < i0 || i >= i1) continue;
      const s = i * line.step, top = line.height(s) + DECK - DEEP;
      for (const o of [-LEGS, LEGS]) { wall(s - 0.36, o - 0.36, s + 0.36, o + 0.36, top); wall(s - 0.36, o + 0.36, s + 0.36, o - 0.36, top); }
    }
    for (let i = i0; i < i1; i++) {
      const s = i * line.step, y = line.height(s);
      if (!line.stationAt(s + line.step / 2, HALF)) for (const o of [-7.62, 7.62]) wall(s, o, s + line.step, o, y + 1.2, y - 0.6);
    }
    const stop = line.stops.find((p) => p.s >= a && p.s < b);
    let sign = null;
    if (stop) {
      const ways = this.#ways(stop) || [];
      stop.ways = ways;
      yield* platforms(line, stop, m);
      for (const w of ways) {
        way(line, stop, w, m);
        this.#fence(line, w, wall);
        yield;
      }
      const y = line.height(stop.s) + FLOOR;
      for (const side of [-1, 1]) {
        // the back of the platform, with its gaps
        let from = stop.s - HALF;
        const gaps = ways.filter((w) => w.side === side).map((w) => w.s).sort((p, q) => p - q);
        for (const g of [...gaps, null]) {
          const to = g == null ? stop.s + HALF : g - 1.4;
          for (let s = from; s < to - 0.1; s += 6) wall(s, side * (BACK - 0.1), Math.min(to, s + 6), side * (BACK - 0.1), y + 2.4, y - 0.5);
          from = g + 1.4;
        }
        for (const e of [-HALF, HALF]) wall(stop.s + e, side * (EDGE + 0.6), stop.s + e, side * BACK, y + 1.2, y - 0.5);
      }
      sign = this.#sign(stop, origin);
    }
    yield;
    const mesh = new THREE.Mesh(settled(m.geometry()), this.material);
    mesh.position.set(...origin);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    piece.near = { mesh, sign, stop };
    this.group.add(mesh);
    if (sign) this.group.add(sign);
    if (piece.far != null) this.far.setVisibleAt(piece.far, false);
    piece.tag = `el ${line.name} ${i0}`;
    world.addWalls(piece.tag, walls.flatMap((w) => w.slice(0, 5)));
    world.tagged.get(piece.tag).forEach((s, k) => { if (walls[k][5] != null) s.base = walls[k][5]; });
    if (stop) this.#shine(piece.tag, line, stop);
  }

  // rails either side of a bridge and its stair
  #fence(line, w, wall) {
    const y = line.height(w.s) + FLOOR, { side, s, out, dir, run, drop } = w, end = side * (out + 1.05);
    wall(s - dir * 1.45, side * BACK, s - dir * 1.45, end, y + 2.4, y - 0.5);
    wall(s + dir * 1.45, side * BACK, s + dir * 1.45, side * (out - 1.05), y + 2.4, y - 0.5);
    wall(s - dir * 1.45, end, s + dir * 1.5, end, y + 2.4, y - 0.5);
    for (const o of [out - 1.08, out + 1.08]) {
      for (let k = 0; k < 6; k++) {
        const a = k / 6, b = (k + 1) / 6, high = y - drop * a, low = y - drop * b;
        wall(s + dir * (1.5 + run * a), side * o, s + dir * (1.5 + run * b), side * o, high + 1.3, low - 0.3);
      }
    }
    // the kerb legs, and the shut-off space under the lowest steps
    const q = s + dir * (1.5 + run * 0.72), g = y - drop;
    wall(q, side * (out - 1.05), q, side * (out + 1.05), y - drop * 0.72 - 0.75, g - 1);
  }

  #sign(stop, origin) {
    const { line } = stop, c = document.createElement('canvas');
    c.width = 512; c.height = 72;
    const g = c.getContext('2d');
    g.fillStyle = '#15171a'; g.fillRect(0, 0, 512, 72);
    g.fillStyle = '#e9e6dc'; g.fillRect(0, 5, 512, 3);
    g.fillStyle = line.colour; g.beginPath(); g.arc(38, 41, 23, 0, 7); g.fill();
    g.font = '700 40px Helvetica, Arial, sans-serif'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(line.name[0], 38, 43);
    g.textAlign = 'left'; g.fillText(stop.title, 78, 43, 420);
    const map = once(new THREE.CanvasTexture(c));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const pos = [], uv = [], nor = [];
    const board = (s, o, y, w, h, side) => {
      // read from the track
      const a = line.at(s - w / 2, o, y), b = line.at(s + w / 2, o, y), p = line.point(s);
      const [l, r] = side > 0 ? [a, b] : [b, a];
      const q = [[l, 0, 0], [r, 1, 0], [r, 1, 1], [l, 0, 0], [r, 1, 1], [l, 0, 1]];
      for (const [k, u, v] of q) { pos.push(k[0] - origin[0], k[1] + v * h - origin[1], k[2] - origin[2]); uv.push(u, v); nor.push(p.tz * side, 0, -p.tx * side); }
    };
    for (const side of [-1, 1]) {
      const gaps = stop.ways.filter((w) => w.side === side).map((w) => w.s);
      for (let k = -45; k <= 45; k += 15) if (!gaps.some((s) => Math.abs(s - stop.s - k) < 3.4)) board(stop.s + k, side * (BACK - 0.13), FLOOR + (Math.abs(k) < 32 ? 1.5 : 1.45), 3, 0.42, side);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }));
    mesh.position.set(...origin);
    return mesh;
  }

  // the lamps' light on the street and pavement below
  #shine(tag, line, stop) {
    const { lamps } = this.game;
    for (const w of stop.ways) {
      const foot = line.at(w.s + w.dir * (1.8 + w.run), w.side * w.out);
      lamps.add(tag, foot[0], foot[1] + FLOOR - w.drop + 2.7, foot[2], 11, [3.4, 2.7, 1.7], 0.5);
    }
    for (let k = -45; k <= 45; k += 18) for (const side of [-1, 1]) {
      const p = line.at(stop.s + k, side * (EDGE + 1.7));
      lamps.add(tag, p[0], p[1] + FLOOR + 2.8, p[2], 13, [0.8, 0.62, 0.4], 0.4);
    }
  }

  #drop(piece) {
    const { near } = piece;
    piece.near = null;
    if (!near) return;
    this.group.remove(near.mesh);
    near.mesh.geometry.dispose();
    if (near.sign) { this.group.remove(near.sign); near.sign.geometry.dispose(); near.sign.material.map.dispose(); near.sign.material.dispose(); }
    this.game.world.dropWalls(piece.tag);
    this.game.lamps.drop(piece.tag);
    if (piece.far != null) this.far.setVisibleAt(piece.far, true);
  }

  #sketch(piece) {
    const { line, i0, i1 } = piece, m = new Mesh3((s, o, y) => line.at(s, o, y), [piece.x, piece.y, piece.z]);
    outline(line, i0, i1, m, (s, o) => { const [x, , z] = line.at(s, o); return this.#footing(x, z); });
    const g = m.geometry();
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(m.at), 1));
    let shape;
    try { shape = this.far.addGeometry(g); } catch {
      this.far.optimize();
      try { shape = this.far.addGeometry(g); } catch { this.far.setGeometrySize(this.far._maxVertexCount * 1.5 | 0, this.far._maxIndexCount * 1.5 | 0); shape = this.far.addGeometry(g); }
    }
    if (this.far.instanceCount >= this.far.maxInstanceCount) this.far.setInstanceCount(this.far.maxInstanceCount * 2);
    piece.shape = shape;
    piece.far = this.far.addInstance(shape);
    this.far.setMatrixAt(piece.far, m4.makeTranslation(piece.x, piece.y, piece.z));
    this.far.setVisibleAt(piece.far, !piece.near);
  }

  // what should be standing about here. A few times a second
  survey(at, now = false) {
    let next = null, close = 1e9, drawn = 0;
    this.about = [];
    for (const line of this.lines) {
      let seen = false;
      for (const piece of line.pieces) {
        const d = Math.hypot(piece.x - at.x, piece.z - at.z);
        if (d < SIGHT) seen = true;
        if (d < SIGHT && piece.far == null && (now || drawn < 2) && this.game.state.height(piece.x, piece.z) != null) { this.#sketch(piece); drawn++; }
        else if (d > SIGHT * 1.15 && piece.far != null) { this.far.deleteGeometry(piece.shape); piece.far = null; }
        if (piece.near && d > NEAR * 1.3) this.#drop(piece);
        else if (!piece.near && d < NEAR) {
          if (now) for (const _ of this.#raise(piece));
          else if (d < close && this.game.state.height(piece.x, piece.z) != null) { close = d; next = piece; }
        }
      }
      if (seen) this.about.push(line);
    }
    if (next && !pace.busy('elevated')) pace.queue('elevated', this.#raise(next));
  }

  // ---- the trains ----

  // where train k of a line is at a moment
  #train(line, k, time) {
    const t = (time + k * line.round / line.trains) % line.round, { legs } = line;
    let a = 0, b = legs.length - 1;
    while (a < b) { const mid = (a + b + 1) >> 1; if (legs[mid].t <= t) a = mid; else b = mid - 1; }
    const leg = legs[a], into = t - leg.t;
    let s, open = 0, stop = null, speed = 0, { dir } = leg;
    if (leg.wait) {
      stop = line.stops[leg.stop];
      s = stop.s;
      open = smooth(clamp((into - 0.8) / 1.1, 0, 1)) * smooth(clamp((leg.wait - 1.6 - into) / 1.1, 0, 1));
    } else {
      const went = along(leg.d, into);
      s = leg.from + dir * went;
      speed = (along(leg.d, into + 0.05) - went) / 0.05;
    }
    // it keeps right; after turning back it crosses over just past the platform
    let o = dir * 4.4;
    const from = dir > 0 ? s - line.stops[0].s : line.stops[line.stops.length - 1].s - s;
    const last = line.stops[dir > 0 ? 0 : line.stops.length - 1];
    if (stop === last) o = -o;
    return { line, k, s, o, dir, stop, open, speed, from, leg, into, id: `${line.name} ${k}` };
  }

  // a car's middle and heading. It sits on its two trucks. They are numbered from
  // the low end of the line, whichever way the train is going
  #pose(train, i, out) {
    const { line } = train, s = train.s + (i - (CARS - 1) / 2) * CAR.long;
    const side = (at) => {
      // over the points beyond the end of the line, from one track to the other
      const gone = train.dir > 0 ? at - line.stops[0].s : line.stops[line.stops.length - 1].s - at;
      const k = smooth(clamp((gone - HALF - 6) / CROSS, 0, 1));
      return train.dir * 4.4 * (k * 2 - 1);
    };
    const a = line.at(s - 5.9, side(s - 5.9)), b = line.at(s + 5.9, side(s + 5.9));
    out.x = (a[0] + b[0]) / 2; out.y = (a[1] + b[1]) / 2 + FLOOR; out.z = (a[2] + b[2]) / 2;
    out.yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);         // its own x along the line
    out.tilt = Math.atan2(b[1] - a[1], 11.8);
    out.c = Math.cos(out.yaw); out.s = Math.sin(out.yaw);
    return out;
  }

  step(dt) {
    if (!this.lines.length) return;
    const p = this.game.player, at = p.at;
    this.time += dt;
    if ((this.beat -= dt) <= 0) { this.beat = 0.25; this.survey(at); }
    const was = this.inside ? this.trains.find((t) => t.id === this.inside.id) : null;
    const carWas = was?.cars[this.inside.car];
    const trains = [];
    for (const line of this.about || []) {
      for (let k = 0; k < line.trains; k++) {
        const t = this.#train(line, k, this.time), q = line.point(t.s);
        t.d = Math.hypot(q.x - at.x, q.z - at.z);
        if (t.d > 900) continue;
        t.cars = [];
        for (let i = 0; i < CARS; i++) t.cars.push(this.#pose(t, i, {}));
        trains.push(t);
      }
    }
    trains.sort((a, b) => a.d - b.d);
    this.trains = trains;
    // he goes where the floor goes
    if (this.inside) {
      const now = trains.find((t) => t.id === this.inside.id)?.cars[this.inside.car];
      if (!now || !carWas || p.car || p.dead) this.inside = null;
      else {
        const dx = p.pos.x - carWas.x, dz = p.pos.z - carWas.z;
        const u = dx * carWas.c - dz * carWas.s, v = dx * carWas.s + dz * carWas.c;
        p.pos.x = now.x + u * now.c + v * now.s;
        p.pos.z = now.z - u * now.s + v * now.c;
        p.pos.y += now.y - carWas.y;
        const turn = Math.atan2(Math.sin(now.yaw - carWas.yaw), Math.cos(now.yaw - carWas.yaw));
        p.yaw += turn; p.camYaw += turn;
        if (p.eyeY != null) p.eyeY += now.y - carWas.y;
      }
    }
    this.riders.update(dt);
    this.#noise(dt, at);
  }

  // which side of the line's middle a train is on, and so its platform
  side(t) {
    const p = t.line.point(t.s), c = t.cars[2];
    return Math.sign((c.x - p.x) * -p.tz + (c.z - p.z) * p.tx) || 1;
  }

  // after he has moved: walls of the cars, their floors, and being in the way of one
  hold(p) {
    if (!this.trains?.length || p.car) return;
    let found = null;
    for (const t of this.trains) {
      if (t.d > CARS * CAR.long) break;
      for (let i = 0; i < CARS; i++) {
        const c = t.cars[i], dx = p.pos.x - c.x, dz = p.pos.z - c.z, y = p.pos.y - c.y;
        let u = dx * c.c - dz * c.s, v = dx * c.s + dz * c.c;
        if (Math.abs(u) > CAR.long / 2 + 0.4 || Math.abs(v) > CAR.wide + 0.5 || y > 2.6 || y < -2.4) continue;
        const wasIn = this.inside?.id === t.id;
        const door = t.open > 0.55 && this.#doorSide(t, c) === Math.sign(v) && CAR.doors.some((d) => Math.abs(u - d) < CAR.door - 0.12);
        if (wasIn || (Math.abs(v) < CAR.wide - 0.2 && y > -0.75 && Math.abs(u) < CAR.half)) {
          // aboard: off the walls and seats, out only by an open door
          const nook = CAR.doors.some((d) => Math.abs(u - d) < 0.78);
          const most = door ? 9 : nook ? CAR.wide - 0.42 : CAR.wide - 0.86;
          if (Math.abs(v) > most) v = Math.sign(v) * most;
          // through the end doors, from car to car
          const end = u > 0 ? i < CARS - 1 : i > 0, gang = end && Math.abs(v) < 0.42;
          if (!gang) u = clamp(u, -CAR.half + 0.45, CAR.half - 0.45);
          else if (Math.abs(u) > CAR.half - 0.5) v = clamp(v, -0.2, 0.2);
          if (Math.abs(v) < CAR.wide + 0.08) found = { id: t.id, car: i, train: t, u, v };
        } else {
          // outside it: a wall, or if it is moving, the last thing he sees
          if (t.speed > 2.5 && y < 0.6 && Math.abs(v) < CAR.wide + 0.05) { this.#struck(p, t, c); return; }
          if (!door && Math.abs(v) < CAR.wide + 0.34) v = Math.sign(v || 1) * (CAR.wide + 0.34);
        }
        p.pos.x = c.x + u * c.c + v * c.s;
        p.pos.z = c.z - u * c.s + v * c.c;
        if (found) break;
      }
      if (found) break;
    }
    if (found && !this.inside) this.#boarded(found.train);
    else if (!found && this.inside) this.#alighted();
    this.inside = found;
  }

  // which side of a car the platform is, in its own measure
  #doorSide(t, c) {
    if (!t.stop) return 0;
    const p = t.line.point(t.s), out = Math.sign((c.x - p.x) * -p.tz + (c.z - p.z) * p.tx) || 1;
    // a car's z is the line's right-hand side, since its x runs along the line
    return out;
  }

  #struck(p, t, c) {
    const way = t.dir;
    this.game.sound.sample(this.game.sound.thud, 1, 0.8);
    p.vel.set(c.c * way * 9, 3, -c.s * way * 9);
    p.hurt(400, { part: 'chest', kind: 'force' });
    this.game.fx.blood(p.pos.x, p.pos.y + 1.1, p.pos.z);
  }

  #boarded(t) {
    const { hud } = this.game;
    hud.toast(`${t.line.name} line to ${t.line.stops[t.dir > 0 ? t.line.stops.length - 1 : 0].title}`);
  }

  #alighted() { this.game.hud.toast(this.last ? this.last : 'Mind the gap'); this.last = null; }

  // the floor he could be standing on up here, or null
  // the railway right overhead
  over(x, z, y) {
    for (const line of this.about || []) {
      const at = this.#place(line, x, z);
      if (at && Math.abs(at.o) < 8 && line.height(at.s) > y + 2) return line;
    }
    return null;
  }

  floor(x, z, y) {
    let best = null;
    const take = (h) => { if (h != null && y > h - 0.72 && (best == null || h > best)) best = h; };
    for (const t of this.trains) {
      if (t.d > CARS * CAR.long) break;
      for (const c of t.cars) {
        const dx = x - c.x, dz = z - c.z;
        if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue;
        const u = dx * c.c - dz * c.s, v = dx * c.s + dz * c.c;
        if (Math.abs(u) < CAR.long / 2 && Math.abs(v) < 1.66) take(c.y);
      }
    }
    for (const line of this.about || []) {
      const at = this.#place(line, x, z);
      if (!at || Math.abs(at.o) > 40) continue;
      const rail = line.height(at.s), o = Math.abs(at.o), side = Math.sign(at.o);
      if (o < 7.75) take(rail - 0.1);
      const stop = line.stationAt(at.s, HALF + 42);
      if (!stop) continue;
      const deck = rail + FLOOR;
      if (Math.abs(at.s - stop.s) <= HALF && o >= EDGE - 0.02 && o <= BACK + 0.1) take(deck);
      for (const w of stop.ways || []) {
        if (w.side !== side) continue;
        const top = line.height(w.s) + FLOOR, on = (at.s - w.s) * w.dir;
        if (Math.abs(at.s - w.s) < 1.55 && o > BACK - 0.2 && o < w.out + 1.1) take(top);
        if (Math.abs(o - w.out) < 1.12 && on > 1.4 && on < 1.5 + w.run) take(top - w.drop * clamp((on - 1.5) / w.run, 0, 1));
      }
    }
    return best;
  }

  // where a point is along and across a line, found again from where it last was
  #place(line, x, z) {
    let piece = null, close = 90 * 90;
    for (const p of line.pieces) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < close) { close = d; piece = p; }
    }
    return piece ? line.find(x, z, piece.i0 - 3, piece.i1 + 3) : null;
  }

  // in a car the view stays inside it: how far back it can stand
  room(from, back, most) {
    if (!this.inside) return most;
    const c = this.trains.find((t) => t.id === this.inside.id)?.cars[this.inside.car];
    if (!c) return most;
    const dx = from.x - c.x, dz = from.z - c.z, u = dx * c.c - dz * c.s, v = dx * c.s + dz * c.c, y = from.y - c.y;
    const bu = back.x * c.c - back.z * c.s, bv = back.x * c.s + back.z * c.c;
    const reach = (at, by, lo, hi) => (by > 1e-4 ? (hi - at) / by : by < -1e-4 ? (lo - at) / by : 1e9);
    return Math.max(0.25, Math.min(most, reach(u, bu, -CAR.half + 0.2, CAR.half - 0.2), reach(v, bv, -CAR.wide + 0.26, CAR.wide - 0.26), reach(y, back.y, 0.2, 2.1)));
  }

  // ---- what is seen and heard ----

  draw() {
    if (!this.cars) return;
    let full = 0, plain = 0;
    const most = this.cars.instanceMatrix.count;
    const put = (mesh, n, t, c, i) => {
      mesh.setMatrixAt(n, m4.compose(v3.set(c.x, c.y, c.z), quat.setFromEuler(face.set(0, c.yaw, c.tilt)), one));
      // white at the end that leads, red at the other
      const side = this.#doorSide(t, c), plus = i === CARS - 1 ? t.dir : 0, minus = i === 0 ? -t.dir : 0;
      mesh.geometry.attributes.state.setXYZW(n, side > 0 ? t.open : 0, side < 0 ? t.open : 0, plus, minus);
    };
    const night = this.game.look.night ?? 0;
    for (const t of this.trains) {
      t.cars.forEach((c, i) => {
        const d = Math.hypot(c.x - this.game.camera.position.x, c.z - this.game.camera.position.z);
        if (d < 170 && full < most) { put(this.cars, full, t, c, i); put(this.glass, full, t, c, i); full++; }
        else if (plain < most) put(this.plain, plain++, t, c, i);
        // its windows run along the walls and the roadway
        if (d < 120) for (const side of [-1, 1]) this.game.lamps.flash(c.x + c.s * side * 3.4, c.y + 0.6, c.z + c.c * side * 3.4, 13, 0.75 * night, 0.68 * night, 0.5 * night);
      });
    }
    for (const [mesh, n] of [[this.cars, full], [this.glass, full], [this.plain, plain]]) {
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.attributes.state.needsUpdate = true;
    }
  }

  #noise(dt, at) {
    const { sound, player: p } = this.game;
    let loud = 0, quick = 0;
    for (const t of this.trains) {
      if (t.d > 420) break;
      let d = 1e9;
      for (const c of t.cars) d = Math.min(d, Math.hypot(c.x - at.x, c.z - at.z, (c.y - at.y) * 0.6));
      const v = Math.min(1, t.speed / 14) / (1 + (d / 16) ** 1.35);
      if (v > loud) { loud = v; quick = t.speed / SPEED; }
      // sparks off the live rail
      if (d < 90 && t.speed > 6 && Math.random() < dt * 0.9) {
        const c = t.cars[Math.floor(Math.random() * CARS)], side = Math.random() < 0.5 ? -1 : 1;
        this.game.fx.sparks(c.x + c.s * side * 1.3, c.y - 0.95, c.z + c.c * side * 1.3, 5);
        this.game.lamps.flash(c.x, c.y - 1, c.z, 12, 1.4, 1.8, 2.6);
      }
      // the doors, and the chime before they shut
      if (d < 30 && t.leg.wait) {
        const left = t.leg.wait - t.into;
        if (left < 3.4 && left + dt >= 3.4) { sound.tone(740, 0.08, 0.5, 740); sound.tone(587, 0.08, 0.6, 587, 0.45); }
        if ((t.into > 0.8 && t.into - dt <= 0.8) || (left < 1.6 && left + dt >= 1.6)) sound.burst(0.1, 0.7, 1800, 400, 'bandpass');
      }
    }
    if (this.inside) loud = Math.max(loud * 0.6, 0.12);
    sound.rumble?.(loud, quick);
    // under one, he feels it
    if (loud > 0.45 && !this.inside) p.shake = Math.max(p.shake, loud * 0.22);
    this.#talk();
  }

  // the board in the car
  #talk() {
    const t = this.inside && this.trains.find((q) => q.id === this.inside.id);
    if (!t) { this.said = null; return; }
    const next = t.leg.wait ? null : t.line.stops[t.leg.to], left = next ? t.leg.d - Math.abs(t.s - t.leg.from) : 0;
    const words = t.leg.wait ? `This is ${t.stop.title}` : left < 190 ? `Arriving at ${next.title}` : `Next stop, ${next.title}`;
    if (words === this.said) return;
    this.said = words;
    this.game.hud.toast(words);
  }

  // stepping on to a platform from the stair costs a fare
  toll(p) {
    const was = this.paid;
    let through = false;
    if (!this.inside && !p.car) for (const line of this.about || []) {
      const stop = line.stops.find((q) => Math.hypot(line.x[Math.floor(q.s / line.step)] - p.pos.x, line.z[Math.floor(q.s / line.step)] - p.pos.z) < 90);
      if (!stop?.ways) continue;
      const at = this.#place(line, p.pos.x, p.pos.z);
      if (!at || p.pos.y < line.height(at.s) + 0.2) continue;
      const o = Math.abs(at.o);
      if (o < BACK + 1.3) through = true;
      else if (o < BACK + 6) { this.paid = false; return; }
    }
    if (!through || was) return;
    this.paid = true;
    const { hud, sound } = this.game;
    if (this.game.money >= FARE) { this.game.earn(-FARE, 'Fare'); sound.tone(1200, 0.06, 0.09, 1200); }
    else { hud.toast('Over the gate. No fare paid'); sound.tone(300, 0.08, 0.2, 260); }
  }
}

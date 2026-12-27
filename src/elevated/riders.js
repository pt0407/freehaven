// The people of the railway: those waiting on the platform he can see, those in
// the seats and hanging on by the poles, and the coming and going when the doors
// open. The nearest few are whole people; the rest are the flat ones the
// pavements use far off, which is all a window ever shows of them.
import * as THREE from 'three';
import { hire, dismiss } from '../routines.js';
import { CAR, FLOOR, EDGE, BACK, HALF } from './steel.js';

const PEOPLE = 9;                    // whole ones at a time, over platform and train
const TWO_PI = Math.PI * 2;
const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const hips = new THREE.Vector3();
const WAIT = ['phone', 'waiting', 'look_around', 'newspaper', 'loaf', 'idle', 'drink'];

// every place in a car: seats along both walls, and somewhere to stand by each pole
const PLACES = [];
for (const [a, b] of [[-4.75, -0.9], [0.9, 4.75], [6.5, 8.2], [-8.2, -6.5]]) {
  const n = Math.round((b - a) / 0.48);
  for (let i = 0; i < n; i += 1) for (const side of [-1, 1]) PLACES.push({ u: a + (b - a) * (i + 0.5) / n, v: side * (CAR.wide - 0.4), way: -side, sits: true });
}
for (const u of [-5.6, -2.8, 0, 2.8, 5.6]) for (const side of [-1, 1]) PLACES.push({ u: u + side * 0.3, v: side * 0.32, way: side, sits: false });

export class Riders {
  constructor(game, el) {
    this.game = game;
    this.el = el;
    this.all = [];               // whole people: { ped, kind: 'wait' | 'ride' | 'in' | 'out', ... }
    this.stop = null;
    this.met = new Set();        // trains whose doors have been dealt with here
    this.gone = new Map();       // places whose rider has got off, by train
    this.beat = 0;
  }

  clear() {
    for (const r of this.all) dismiss(this.game, r.ped);
    this.all = [];
    this.stop = null;
  }

  // is a place on a train taken, at this hour
  #taken(train, car, i) {
    const place = PLACES[i], busy = this.game.density?.busy ?? 0.5;
    const n = train.k * 977 + car * 131 + i * 17 + train.line.length;
    if (this.gone.get(train.id)?.has(car * 100 + i)) return 0;
    const full = place.sits ? 0.12 + busy * 0.62 : Math.max(0, busy - 0.45) * 0.9;
    const h = hash(n);
    return h < full ? 1 + Math.floor(hash(n + 0.5) * 1000) : 0;
  }

  #where(car, place, out = {}) {
    out.x = car.x + place.u * car.c + place.v * car.s;
    out.z = car.z - place.u * car.s + place.v * car.c;
    out.y = car.y;
    out.yaw = Math.atan2(car.s * place.way, car.c * place.way);
    return out;
  }

  #hire(at) {
    const ped = hire(this.game, null, at.x, at.z);
    ped.pos.set(at.x, at.y, at.z);
    ped.yaw = at.yaw || 0;
    ped.up = true;
    // whatever starts a fuss makes him one of the crowd's own again
    return ped;
  }

  update(dt) {
    const { el } = this, p = this.game.player, at = p.at;
    // anyone hit, frightened or fighting is left to it
    this.all = this.all.filter((r) => {
      const { ped } = r;
      if (ped.alive && !ped.ragdoll && !ped.rising && ped.state === 'walk') return true;
      ped.keep = false; ped.brain = ped.post = null;
      return false;
    });
    for (const r of this.all) if (r.kind === 'ride') this.#carry(r);
    if ((this.beat -= dt) > 0) return;
    this.beat = 0.2;
    this.#platform(at);
    this.#seats(at);
    this.#doors();
    for (const r of [...this.all]) {
      const far = Math.hypot(r.ped.pos.x - at.x, r.ped.pos.z - at.z);
      if (far > 95 || r.done) { this.all.splice(this.all.indexOf(r), 1); dismiss(this.game, r.ped); }
    }
  }

  // a rider goes where the car goes
  #carry(r) {
    const train = this.el.trains.find((t) => t.id === r.id), car = train?.cars[r.car];
    if (!car) { r.done = true; return; }
    const { ped } = r, w = this.#where(car, r.place, r.spot ||= {});
    ped.pos.set(w.x, w.y + (r.sunk || 0), w.z);
    ped.yaw = w.yaw;
    ped.post.x = w.x; ped.post.z = w.z; ped.post.yaw = w.yaw;
  }

  // those waiting: more of them when the streets are busy
  #platform(at) {
    let stop = null, close = 85;
    for (const line of this.el.about || []) for (const s of line.stops) {
      const q = line.point(s.s), d = Math.hypot(q.x - at.x, q.z - at.z);
      if (s.ways && d < close) { close = d; stop = s; }
    }
    if (stop !== this.stop) {
      for (const r of this.all) if (r.kind !== 'ride') r.done = true;
      this.stop = stop;
      this.met.clear();
      this.came = false;
      this.later = 0;
      this.due = stop ? Array.from({ length: Math.round(2 + (this.game.density?.busy ?? 0.5) * 5) }, () => 0) : [];
    }
    if ((this.later = (this.later || 0) - 0.2) > 0) return;
    if (!stop || this.all.length >= PEOPLE || !this.due.length) return;
    this.due.pop();
    // after a train has gone the next lot come in one by one off the bridge
    if (this.met.size || this.came) { this.came = true; this.later = 2 + Math.random() * 6; }
    this.#wait(stop, Math.random() < 0.5 ? 1 : -1, this.came);
  }

  #wait(stop, side, walks) {
    const { line } = stop, p = this.game.player.at;
    for (let tries = 0; tries < 6; tries++) {
      const s = stop.s + (Math.random() - 0.5) * 66, o = side * (EDGE + 1.1 + Math.random() * 2.2), at = line.at(s, o, FLOOR);
      if (Math.hypot(at[0] - p.x, at[2] - p.z) < 7 || this.all.some((r) => Math.hypot(r.ped.pos.x - at[0], r.ped.pos.z - at[2]) < 1.3)) continue;
      const q = line.point(s), yaw = Math.atan2(q.tz * side, -q.tx * side) + (Math.random() - 0.5) * 1.4;
      const gate = walks && stop.ways.find((w) => w.side === side), from = gate ? line.at(gate.s, side * (BACK + 0.9), FLOOR) : at;
      const ped = this.#hire({ x: from[0], y: from[1], z: from[2], yaw });
      ped.post = { x: at[0], z: at[2], yaw, clips: WAIT, next: 0 };
      this.all.push({ ped, kind: 'wait', side, stop });
      return;
    }
  }

  // whole people for the seats of the car he is in or beside
  #seats(at) {
    const cars = [];
    for (const t of this.el.trains) {
      if (t.d > 90) break;
      t.cars.forEach((c, i) => { const d = Math.hypot(c.x - at.x, c.z - at.z, (c.y - at.y) * 2); if (d < 13) cars.push({ t, i, d }); });
    }
    cars.sort((a, b) => a.d - b.d);
    for (const r of this.all) if (r.kind === 'ride' && !cars.some((c) => c.t.id === r.id && c.i === r.car)) r.done = true;
    if (!cars.length || this.all.filter((r) => !r.done).length >= PEOPLE + (this.el.inside ? 3 : 0)) return;
    const { t, i } = cars[0];
    let best = -1, near = 1e9;
    PLACES.forEach((place, k) => {
      if (!this.#taken(t, i, k) || this.all.some((r) => r.id === t.id && r.car === i && r.k === k)) return;
      const w = this.#where(t.cars[i], place), d = Math.hypot(w.x - at.x, w.z - at.z);
      if (d < near && (d > 0.9 || place.sits)) { near = d; best = k; }
    });
    if (best < 0) return;
    const place = PLACES[best], w = this.#where(t.cars[i], place), ped = this.#hire(w);
    // nobody sits next to his own double
    if (this.all.some((r) => r.ped.person.name === ped.person.name && Math.hypot(r.ped.pos.x - w.x, r.ped.pos.z - w.z) < 3)) { dismiss(this.game, ped); return; }
    const clip = place.sits ? (hash(best + t.k) < 0.5 ? 'sit' : 'sit_b') : 'idle';
    let sunk = 0;
    if (place.sits) {
      // however tall, his hips come down on the seat
      ped.person.play(clip, 0);
      ped.person.tick(Math.random() * 6);
      ped.person.root.updateWorldMatrix(true, true);
      sunk = 0.5 - (ped.person.bones.Pelvis.getWorldPosition(hips).y - ped.person.root.position.y);
    }
    ped.post = { x: w.x, z: w.z, yaw: w.yaw, clips: [clip], seat: true };
    this.all.push({ ped, kind: 'ride', id: t.id, car: i, k: best, place, sunk, spot: null });
    this.#carry(this.all[this.all.length - 1]);
  }

  // when a train stands with its doors open: those waiting get on, some get off
  #doors() {
    const { stop } = this;
    if (!stop) return;
    for (const t of this.el.trains) {
      if (t.stop !== stop) { this.met.delete(t.id); continue; }
      const side = Math.sign(this.el.side(t)), key = t.id;
      if (t.open < 0.95) continue;
      if (!this.met.has(key)) {
        this.met.add(key);
        for (const r of this.all) if (r.kind === 'wait' && r.side === side && Math.random() < 0.85) this.#board(r, t);
        let off = 0;
        for (const r of this.all) if (r.kind === 'ride' && r.id === t.id && off < 3 && Math.random() < 0.4) { this.#alight(r, t, side); off++; }
        // others come up the stair before the next one
        this.due = Array.from({ length: 1 + Math.round((this.game.density?.busy ?? 0.5) * 5) }, () => 0);
        this.later = 12;
      }
    }
  }

  #door(t, at) {
    let best = null, near = 1e9;
    for (const c of t.cars) for (const d of CAR.doors) {
      const x = c.x + d * c.c, z = c.z - d * c.s, far = Math.hypot(x - at.x, z - at.z);
      if (far < near) { near = far; best = { car: t.cars.indexOf(c), d, x, z, c }; }
    }
    return best;
  }

  #board(r, t) {
    const door = this.#door(t, r.ped.pos), { c } = door, out = Math.sign((r.ped.pos.x - c.x) * c.s + (r.ped.pos.z - c.z) * c.c);
    const path = [[door.x + c.s * out * 2.1, door.z + c.c * out * 2.1], [door.x + c.s * out * 0.2, door.z + c.c * out * 0.2]];
    let leg = 0;
    r.kind = 'in';
    r.ped.post = null;
    r.ped.brain = (ped, dt) => {
      const now = this.el.trains.find((q) => q.id === t.id);
      // too late
      if (leg < 1 && (!now || now.open < 0.6)) { this.#stay(r); return; }
      const [x, z] = path[Math.min(leg, 1)];
      if (leg < 2 && ped.walkTo(x, z, 1.5, dt, this.game.world) < 0.35) leg++;
      if (leg < 2) return;
      // aboard: he takes hold of the pole
      const k = PLACES.findIndex((q, i) => !q.sits && Math.abs(q.u - door.d) < 0.6 && !this.all.some((o) => o.id === t.id && o.car === door.car && o.k === i));
      ped.brain = null;
      if (k < 0 || !now) { r.done = true; return; }
      Object.assign(r, { kind: 'ride', id: t.id, car: door.car, k, place: PLACES[k] });
      ped.post = { x: ped.pos.x, z: ped.pos.z, yaw: ped.yaw, clips: ['idle'], seat: true };
    };
  }

  #stay(r) {
    const { ped } = r;
    r.kind = 'wait';
    ped.brain = null;
    ped.post = { x: ped.pos.x, z: ped.pos.z, yaw: ped.yaw, clips: WAIT, next: 0 };
  }

  #alight(r, t, side) {
    const { stop } = this, { line } = stop, door = this.#door(t, r.ped.pos), { c } = door;
    const v = side, spots = [[door.x, door.z], [door.x + c.s * v * 2.4, door.z + c.c * v * 2.4]];
    if (!this.gone.has(t.id)) this.gone.set(t.id, new Set());
    this.gone.get(t.id).add(r.car * 100 + r.k);
    // and off along the platform to a way down
    const ways = stop.ways.filter((w) => w.side === side), way = ways[Math.floor(Math.random() * ways.length)];
    if (way) {
      for (const [s, o] of [[way.s, BACK - 1.8], [way.s, way.out], [way.s + way.dir * (way.run + 3), way.out]]) { const q = line.at(s, side * o); spots.push([q[0], q[2]]); }
    }
    let leg = 0;
    r.kind = 'out'; r.id = null;
    r.ped.post = null;
    r.ped.brain = (ped, dt) => {
      if (leg >= spots.length) { r.done = !way; if (way) { this.all.splice(this.all.indexOf(r), 1); ped.up = false; dismiss(this.game, ped, true); } return; }
      if (ped.walkTo(...spots[leg], 1.45, dt, this.game.world) < 0.4) leg++;
    };
  }

  // the flat ones, for the pavements' own picture: every window too far for a face
  flats(add) {
    const { camera, density } = this.game, faces = density?.faces?.length || 1, w = {};
    let n = 0;
    for (const t of this.el.trains) {
      if (t.d > 190) break;
      for (let i = 0; i < t.cars.length && n < 150; i++) {
        const c = t.cars[i], d = Math.hypot(c.x - camera.position.x, c.z - camera.position.z);
        if (d > 120) continue;
        PLACES.forEach((place, k) => {
          const who = this.#taken(t, i, k);
          if (!who || (d > 50 && k % 2) || this.all.some((r) => r.id === t.id && r.car === i && r.k === k)) return;
          this.#where(c, place, w);
          // sat down, only his top half is over the back of the seat
          add(w.x, w.y - (place.sits ? 0.5 : 0), w.z, (w.yaw + TWO_PI) % TWO_PI, who % faces, 0.97);
          n++;
        });
      }
    }
  }
}

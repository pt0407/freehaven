// The work of the day, on the street: deliveries in the morning, the rubbish put
// out at night and taken away at dawn, the sweeper, food carts and their lines
// at lunch and late, and dogs walked before and after work. Each job turns up
// round the player in its own hours and goes when they are over.
import { sackGeometry } from './street/kit.js';
import * as THREE from 'three';
import { MODELS } from './cargen/index.js';
import { made } from './forge/own.js';
import { DOGS, hip, legs } from './forge/dogs.js';
import { isOpen } from './day.js';
import { pick } from './util.js';
import { serve } from './acts/scenes.js';

const BOX = () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.36), new THREE.MeshStandardMaterial({ color: 0xa8804f, roughness: 0.9 })); m.castShadow = true; return m; };

// ---- people with a job to do ----

// gives them back to the ordinary crowd if anything happens to them
function untouched(ped) {
  return ped && ped.alive && !ped.ragdoll && !ped.rising && ped.state === 'walk' && ped.hp >= 100;
}
export function hire(game, model, x, z) {
  const { crowd } = game;
  const person = model ? crowd.named(model) : crowd.somebody();
  const ped = crowd.add(person, x, z);
  ped.keep = true;
  ped.cop = ped.role === 'police';
  person.style = null;
  return ped;
}
export function dismiss(game, ped, loose = false) {
  if (!ped) return;
  ped.brain = ped.post = null;
  ped.keep = false;
  ped.edge = null;
  if (!loose) game.crowd.remove(ped);
}

// a line of people, the front one served now and then
export class Line {
  // `spot(i)` gives where the i-th in line stands: { x, z, yaw }
  // `serve(first, next)` if serving is something to see: true when it has begun
  constructor(game, spot, length, serve = null) {
    Object.assign(this, { game, spot, length, serve, peds: [], wait: 4 });
    for (let i = 0; i < length; i++) this.#join(true);
  }

  #join(there) {
    const i = this.peds.length, at = this.spot(there ? i : i + 1.4);
    const ped = hire(this.game, null, at.x, at.z);
    ped.yaw = at.yaw;
    ped.speed = 1.2;
    this.peds.push(ped);
    this.#stand(ped, i);
  }

  #stand(ped, i) {
    const at = this.spot(i);
    ped.post = { x: at.x, z: at.z, yaw: at.yaw, close: 0.45, speed: 1.1, clips: ['waiting', 'phone', 'waiting', 'look_around', 'listen'] };
  }

  update(dt) {
    for (const ped of [...this.peds]) {
      if (this.game.crowd.peds.includes(ped) && untouched(ped)) continue;
      this.peds.splice(this.peds.indexOf(ped), 1);
      if (this.game.crowd.peds.includes(ped)) dismiss(this.game, ped, true);
    }
    if (this.held || (this.wait -= dt) > 0) return;
    this.wait = this.serve ? 1.5 + Math.random() * 2 : 6 + Math.random() * 7;
    if (this.peds[0] && this.serve?.(this.peds[0], () => { this.held = false; this.#next(); })) { this.held = true; return; }
    if (this.serve) this.wait += 5;
    this.#next();
  }

  #next() {
    // served: off down the street, and someone else comes up behind
    const first = this.peds.shift();
    if (first) dismiss(this.game, first, true);
    this.peds.forEach((ped, i) => this.#stand(ped, i));
    if (this.peds.length < this.length) this.#join(false);
  }

  remove() {
    for (const ped of this.peds) dismiss(this.game, ped);
    this.peds = [];
  }
}

// ---- the jobs ----

// a truck that works its way along the kerb
class Round {
  constructor(game, at, shape, halfL) {
    const { fleet, garage, world } = game;
    Object.assign(this, { game, edge: at.edge, dir: at.dir, s: at.s, halfL });
    const car = fleet.add(garage.make('hauler', MODELS.hauler.colours[0]));
    // the van underneath does the colliding; what is seen is the truck
    car.rig.near.scale.setScalar(0);
    car.rig.far.scale.setScalar(0);
    this.body = shape;
    car.mesh.add(this.body);
    Object.assign(car, { type: 'script', keep: true });
    this.car = car;
    const p = this.#at(this.s);
    car.place(p.x, p.z, Math.atan2(p.fx, p.fz), world);
    car.ai = () => {};
  }

  get pos() { return this.car.pos; }

  #lane(edge) { return Math.max(1.4, edge.width / 2 - 3.3); }
  #at(s) { return this.game.nav.point(this.edge, this.dir, s, this.#lane(this.edge)); }

  // still his own truck, or has someone taken it?
  get taken() { return this.car.type !== 'script' || !this.game.fleet.cars.includes(this.car); }

  drive(dt, speed) {
    if (this.taken) return;
    const car = this.car;
    car.pace = speed;
    this.s += speed * dt;
    if (this.s >= this.edge.len) {
      const next = this.game.nav.next(this.edge, this.dir, true, 0.9);
      this.s -= this.edge.len;
      this.edge = next.edge;
      this.dir = next.dir;
    }
    const p = this.#at(this.s), k = Math.min(1, dt * 3);
    car.pos.x += (p.x - car.pos.x) * k;
    car.pos.z += (p.z - car.pos.z) * k;
    car.pos.y = this.game.world.floorAt(car.pos.x, car.pos.z);
    const yaw = Math.atan2(p.fx, p.fz);
    car.yaw += Math.atan2(Math.sin(yaw - car.yaw), Math.cos(yaw - car.yaw)) * Math.min(1, dt * 2.5);
  }

  remove() {
    this.body.removeFromParent();
    if (!this.taken) this.game.fleet.remove(this.car);
    else { this.car.rig.near.scale.setScalar(1); this.car.rig.far.scale.setScalar(1); this.car.keep = false; }
  }
}

class Sweeper extends Round {
  constructor(game, at, body = made(game, 'sweeper', Math.floor(Math.random() * 3), '', [26, 70]), half = 2.6) { super(game, at, body, half); }
  update(dt) { this.drive(dt, this.halt() ? 0 : 3.6); }
  // he waits for whoever is in front of him
  halt() {
    const p = this.game.player.at, car = this.car;
    const dx = p.x - car.pos.x, dz = p.z - car.pos.z, ahead = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw);
    return ahead > 0 && ahead < 7 && Math.abs(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)) < 2;
  }
}

// the rubbish truck and its two, who walk ahead to the bags and sling them in
class Rubbish extends Sweeper {
  constructor(game, at, heap) {
    super(game, at, made(game, 'binlorry', Math.floor(Math.random() * 3), '', [30, 80]), 4.1);
    this.heap = heap;
    this.crew = [];
    for (const side of [-1, 1]) {
      const p = this.behind(side);
      const ped = hire(game, 'construction_male_01', p.x, p.z);
      ped.brain = (who, dt) => this.work(who, dt, side);
      this.crew.push(ped);
    }
  }

  behind(side) {
    const car = this.car, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), out = 1.55;
    return { x: car.pos.x - fx * (this.halfL + 0.3) - fz * out + side * 0.5 * fx, z: car.pos.z - fz * (this.halfL + 0.3) + fx * out + side * 0.5 * fz };
  }

  work(ped, dt, side) {
    if (ped.busy > 0) { ped.busy -= dt; ped.person.play('work_mid', 0.3); return; }
    const goal = ped.bag || (ped.bag = this.heap.claim(this.car.pos, side));
    const target = ped.carrying || !goal ? this.behind(side) : goal;
    const far = ped.walkTo(target.x, target.z, 2.1, dt, this.game.world);
    if (far > 0.9) return;
    if (ped.carrying) { ped.carrying = false; ped.busy = 0.8; ped.sack.visible = false; } else if (goal) {
      this.heap.take(goal);
      ped.bag = null;
      ped.carrying = true;
      ped.busy = 0.9;
      if (!ped.sack) {
        ped.sack = new THREE.Mesh(this.heap.shape, this.heap.black);
        ped.sack.position.set(0.28, 0.45, 0.05);
        ped.person.root.add(ped.sack);
      }
      ped.sack.visible = true;
    } else ped.person.play('idle', 0.3);
  }

  update(dt) {
    for (const ped of [...this.crew]) {
      if (this.game.crowd.peds.includes(ped) && untouched(ped)) continue;
      ped.sack?.removeFromParent();
      if (this.game.crowd.peds.includes(ped)) dismiss(this.game, ped, true);
      this.crew.splice(this.crew.indexOf(ped), 1);
    }
    // on only once both are back at his tail
    const waiting = this.crew.some((ped) => ped.carrying || ped.busy > 0 || (ped.bag && Math.hypot(ped.bag.x - this.car.pos.x, ped.bag.z - this.car.pos.z) < 12)
      || Math.hypot(ped.pos.x - this.car.pos.x, ped.pos.z - this.car.pos.z) > 13);
    this.drive(dt, waiting || this.halt() || !this.crew.length ? 0 : 3.2);
  }

  remove() {
    for (const ped of this.crew) { ped.sack?.removeFromParent(); dismiss(this.game, ped); }
    super.remove();
  }
}

// a van at the kerb and a courier taking boxes from it to a door
class Delivery {
  constructor(game, at) {
    const { nav, fleet, garage, world, density } = game;
    this.game = game;
    const { edge, dir, s } = at;
    const park = nav.point(edge, dir, s, at.kerb - 1.15);
    this.yaw = Math.atan2(park.fx, park.fz);
    density.vacate(park.x, park.z, 6);
    const colours = MODELS.hauler.colours;
    this.car = fleet.add(garage.make('hauler', colours[colours.length > 1 ? 1 : 0]));
    this.car.place(park.x, park.z, this.yaw, world);
    this.car.keep = true;
    this.pos = this.car.pos;
    this.from = { x: park.x - park.fx * 3.6 - park.fz * 1.25, z: park.z - park.fz * 3.6 + park.fx * 1.25 };
    const to = nav.point(edge, dir, s + 3, at.kerb + 3.6);
    this.to = { x: to.x, z: to.z };
    this.ped = hire(game, 'delivery_male_01', this.from.x, this.from.z);
    this.box = BOX();
    this.box.position.set(0, 1.05, 0.33);
    this.ped.person.root.add(this.box);
    this.box.visible = false;
    this.stack = [];
    this.going = false;
    this.busy = 1;
    this.ped.brain = (who, dt) => this.work(who, dt);
  }

  work(ped, dt) {
    if ((this.busy -= dt) > 0) { ped.person.play('work_mid', 0.3); return; }
    const target = this.going ? this.to : this.from;
    if (ped.walkTo(target.x, target.z, 1.35, dt, this.game.world) > 0.8) {
      // round the van rather than through it
      if ((this.stuck = (this.stuck || 0) + dt) > 9) { ped.pos.set(target.x, ped.pos.y, target.z); this.stuck = 0; }
      return;
    }
    this.stuck = 0;
    this.busy = 1.1;
    if (this.going) {
      const box = BOX();
      const n = this.stack.length;
      box.position.set(this.to.x + (n % 2) * 0.46, this.game.world.floorAt(this.to.x, this.to.z) + 0.17 + Math.floor(n / 2) * 0.35, this.to.z);
      this.game.scene.add(box);
      this.stack.push(box);
      if (this.stack.length > 6) for (const b of this.stack.splice(0)) this.#drop(b);
    }
    this.going = !this.going;
    this.box.visible = this.going;
  }

  #drop(box) { box.removeFromParent(); box.geometry.dispose(); box.material.dispose(); }

  update() {
    if (this.ped && !(this.game.crowd.peds.includes(this.ped) && untouched(this.ped))) {
      this.box.removeFromParent();
      if (this.game.crowd.peds.includes(this.ped)) dismiss(this.game, this.ped, true);
      this.ped = null;
    }
  }

  remove() {
    this.#drop(this.box);
    for (const b of this.stack) this.#drop(b);
    if (this.ped) dismiss(this.game, this.ped);
    if (this.game.fleet.cars.includes(this.car)) {
      if (this.car.type === 'parked') this.game.fleet.remove(this.car);
      else this.car.keep = false;
    }
  }
}

// a cart on the pavement, the one who runs it, and the line
class Cart {
  constructor(game, at, menu) {
    const { nav, world, density } = game;
    Object.assign(this, { game, menu });
    const { edge, dir, s } = at;
    const p = nav.point(edge, dir, s, at.kerb + 1.35);
    this.pos = new THREE.Vector3(p.x, world.floorAt(p.x, p.z), p.z);
    // its counter faces the pavement side
    const nx = -p.fz, nz = p.fx;
    this.front = { x: p.x + nx * 0.86, z: p.z + nz * 0.86 };
    this.key = `cart:${Math.round(p.x)},${Math.round(p.z)}`;
    game.dressing?.addItems(this.key, [{ kind: 'foodcart', x: p.x, y: this.pos.y, z: p.z, yaw: Math.atan2(nx, nz), few: 4, words: menu.sign }]);
    density.vacate(p.x, p.z, 3);
    this.vendor = hire(game, 'delivery_male_01', p.x - nx * 0.8, p.z - nz * 0.8);
    this.vendor.post = { x: p.x - nx * 0.8, z: p.z - nz * 0.8, yaw: Math.atan2(nx, nz), clips: ['work_table', 'waiting', 'listen', 'work_table'] };
    const back = Math.atan2(-nx, -nz);
    this.line = new Line(game, (i) => (i === 0 ? { x: this.front.x, z: this.front.z, yaw: back }
      : { x: this.front.x + p.fx * i * 0.95 + nx * 0.25, z: this.front.z + p.fz * i * 0.95 + nz * 0.25, yaw: Math.atan2(-p.fx, -p.fz) }),
    2 + Math.floor(Math.random() * 3), (first, next) => this.#serve(first, next));
  }

  // near enough to be watched, the one in front is really served
  #serve(first, next) {
    const { game, menu, vendor } = this;
    if (vendor.deed || !vendor.alive || vendor.ragdoll || first.deed || !game.doing.near(first.pos, 26) || Math.hypot(first.pos.x - this.front.x, first.pos.z - this.front.z) > 0.7) return false;
    const act = game.doing.give(first, function* (a) { const item = yield* serve(a, { server: vendor, kind: menu.kind, cost: menu.cost, ask: menu.ask }); a.got = item; });
    if (act) act.next = next;
    this.serving = act;
    return !!act;
  }

  update(dt) {
    this.line.update(dt);
    const act = this.serving;
    if (act?.over) { this.serving = null; act.next(); if (act.got && act.who.alive) this.game.doing.off(act.who, act.got); }
  }

  remove() {
    this.serving?.stop(false);
    this.line.remove();
    dismiss(this.game, this.vendor);
    this.game.dressing?.removeSquare(this.key);
  }
}

// someone out with their dog
class Walk {
  constructor(game, at) {
    const { kerbs, scene } = game;
    this.game = game;
    const p = kerbs.walk(at.edge, at.dir, at.s, at.side, 0.5);
    this.ped = hire(game, null, p.x, p.z);
    Object.assign(this.ped, { edge: at.edge, dir: at.dir, s: at.s, side: at.side, speed: 1.05 });
    // a body with four legs hung on it
    const sort = Math.floor(Math.random() * DOGS.length), breed = DOGS[sort], seed = Math.floor(Math.random() * 6), near = [9, 26];
    this.dog = new THREE.Group();
    this.dog.scale.setScalar(0.92 + Math.random() * 0.16);
    this.trunk = made(game, 'dog', seed, `${sort} body`, near);
    this.dog.add(this.trunk);
    this.legs = legs(breed).map(([x, z, fore]) => { const leg = made(game, 'dog', seed, `${sort} ${fore ? 'fore' : 'hind'}`, near); leg.position.set(x, hip(breed), z); this.dog.add(leg); return leg; });
    this.reach = 7 / breed.leg / breed.size ** 0.5;
    this.dog.position.set(p.x + 0.7, this.ped.pos.y, p.z);
    scene.add(this.dog);
    this.pos = this.ped.pos;
    this.hop = 0;
  }

  update(dt) {
    const ped = this.ped;
    if (!this.game.crowd.peds.includes(ped)) { this.gone = true; return; }
    const d = this.dog.position;
    const x = ped.pos.x - Math.cos(ped.yaw) * 0.65 + Math.sin(ped.yaw) * 0.55, z = ped.pos.z + Math.sin(ped.yaw) * 0.65 + Math.cos(ped.yaw) * 0.55;
    const dx = x - d.x, dz = z - d.z, far = Math.hypot(dx, dz);
    if (far > 0.08) {
      const step = Math.min(far, (untouched(ped) ? 1.9 : 3.5) * dt);
      d.x += dx / far * step;
      d.z += dz / far * step;
      this.hop += dt * this.reach * Math.min(2, step / dt);
      this.dog.rotation.y = Math.atan2(dx, dz);
    }
    d.y = this.game.world.floorAt(d.x, d.z);
    // it trots: a fore leg goes with the hind one across from it
    const swing = (this.swing = (this.swing || 0) + ((far > 0.08 ? 0.5 : 0) - (this.swing || 0)) * Math.min(1, dt * 8));
    this.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(this.hop + (i === 0 || i === 3 ? 0 : Math.PI)) * swing; });
    this.trunk.position.y = Math.abs(Math.sin(this.hop)) * 0.012 * swing * 2;
  }

  remove() {
    this.dog.removeFromParent();
    if (this.game.crowd.peds.includes(this.ped)) dismiss(this.game, this.ped, !untouched(this.ped));
  }
}

// ---- the rubbish on the kerb ----

const HEAPS = 90;
class Heaps {
  constructor(game) {
    this.game = game;
    this.shape = sackGeometry(0.26, 0.1);
    this.black = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.35 });
    this.out = new Map();        // heap -> what it is stood by
    this.list = [];
    this.taken = new Set();
    this.claims = new Map();     // heap -> which of the two is after it
    this.day = -1;
  }

  // out from seven in the evening until the truck has been
  lay(at) {
    const { nav, world, clock } = this.game;
    const night = clock.hour >= 19 || clock.hour < 9;
    const tonight = clock.hour >= 12 ? clock.day : clock.day - 1;
    if (tonight !== this.day) { this.day = tonight; this.taken.clear(); this.claims.clear(); }
    const list = [];
    if (night) {
      for (const edge of nav.around(at.x, at.z, 75, true)) {
        if (edge.fast) continue;
        if (edge.width < 9 || edge.name === 'Shipyard Road') continue;
        for (let s = 9, k = 0; s < edge.len - 8 && list.length < HEAPS; s += 11, k++) {
          const n = Math.abs(Math.round(edge.pts[0][0] * 13 + edge.pts[0][1] * 7)) + k * 31;
          if (n % 7 > 3) continue;
          const side = n % 2 ? 1 : -1;
          const kerb = this.game.kerbs.berth(edge, s, side);
          if (kerb == null) continue;
          const q = nav.point(edge, 1, s, side * (kerb + 0.55));
          const key = `${Math.round(q.x)},${Math.round(q.z)}`;
          if (this.taken.has(key) || Math.hypot(q.x - at.x, q.z - at.z) > 75 || world.inBuilding(q.x, q.z, 0.5) || nav.inRoad(q.x, q.z)) continue;
          list.push({ x: q.x, z: q.z, key, yaw: Math.atan2(q.fx, q.fz) + Math.PI / 2 });
        }
      }
    }
    this.list = list;
    this.#draw();
  }

  #draw() {
    const { world, dressing } = this.game; if (!dressing) return;
    const want = new Map(this.list.filter((bag) => !this.taken.has(bag.key)).map((bag) => [bag.key, bag]));
    for (const [key, mark] of this.out) if (!want.has(key)) { dressing.removeSquare(mark); this.out.delete(key); }
    for (const [key, bag] of want) if (!this.out.has(key)) { this.out.set(key, `heap:${key}`); dressing.addItems(`heap:${key}`, [{ kind: 'trashbags', x: bag.x, y: world.floorAt(bag.x, bag.z), z: bag.z, yaw: bag.yaw, few: 6 }]); }
  }

  // the nearest heap to a truck that nobody is after yet
  claim(truck, side) {
    let best = null, far = 13;
    for (const bag of this.list) {
      if (this.taken.has(bag.key) || (this.claims.has(bag.key) && this.claims.get(bag.key) !== side)) continue;
      const d = Math.hypot(bag.x - truck.x, bag.z - truck.z);
      if (d < far) { far = d; best = bag; }
    }
    if (best) this.claims.set(best.key, side);
    return best;
  }

  take(bag) { this.taken.add(bag.key); this.#draw(); }
  clear() { this.list = []; this.#draw(); }
}

const CARTS = {
  lunch: [
    { name: 'HALAL BROTHERS', sign: 'HALAL', colour: 0xf2b21c, what: 'Chicken wrap', kind: 'wrap', ask: 'Chicken wrap, white sauce.', cost: 9 },
    { name: 'SABRETTI HOT DOGS', sign: 'HOT DOGS', colour: 0x1d5fb4, what: 'Hot dog with everything', kind: 'hotdog', ask: 'One, with everything.', cost: 4 },
    { name: 'DOSA ON WHEELS', sign: 'DOSA', colour: 0xc8452f, what: 'Dosa roll', kind: 'wrap', ask: 'A masala roll, please.', cost: 10 },
  ],
  night: [
    { name: 'HALAL BROTHERS', sign: 'HALAL', colour: 0xf2b21c, what: 'Lamb wrap, white sauce', kind: 'wrap', ask: 'Lamb wrap. Extra white sauce.', cost: 10 },
    { name: 'EL REY TACOS', sign: 'TACOS', colour: 0x2f8f4a, what: 'Taco, carnitas', kind: 'taco', ask: 'One carnitas.', cost: 4 },
  ],
};

// what there is to be done and when: [from, to], how many at once, and how far off
const JOBS = [
  { id: 'delivery', hours: [[7, 11.5], [14, 16]], many: 2, near: 28, far: 75, make: (g, at) => new Delivery(g, at) },
  { id: 'rubbish', hours: [[5, 9]], many: 1, near: 35, far: 80, make: (g, at, self) => new Rubbish(g, at, self.heaps) },
  { id: 'sweeper', hours: [[9, 11]], many: 1, near: 35, far: 90, make: (g, at) => new Sweeper(g, at) },
  { id: 'lunch', hours: [[11, 15]], many: 2, near: 18, far: 70, make: (g, at) => new Cart(g, at, pick(CARTS.lunch)) },
  { id: 'late', hours: [[21, 3]], many: 1, near: 18, far: 70, make: (g, at) => new Cart(g, at, pick(CARTS.night)) },
  { id: 'dog', hours: [[6, 9.5], [17, 22]], many: 2, near: 14, far: 60, make: (g, at) => new Walk(g, at) },
];

export class Routines {
  constructor(game) {
    this.game = game;
    this.all = [];
    this.wait = 1;
    this.heaps = new Heaps(game);
  }

  clear() {
    for (const job of this.all) job.thing.remove();
    this.all = [];
    this.heaps.clear();
  }

  // a stretch of kerb round the player that he is not looking at, if near
  #where(near, far) {
    const { nav, player, camera, world } = this.game, p = player.at;
    const look = camera.getWorldDirection(this.eye ||= new THREE.Vector3());
    const edges = nav.around(p.x, p.z, far, true).filter((e) => !e.fast);
    for (let tries = 0; edges.length && tries < 30; tries++) {
      const edge = pick(edges);
      if (edge.len < 30 || edge.width < 9 || edge.name === 'Shipyard Road') continue;
      const s = 10 + Math.random() * (edge.len - 20), dir = edge.oneway || (Math.random() < 0.5 ? 1 : -1);
      const kerb = this.game.kerbs.berth(edge, dir > 0 ? s : edge.len - s, dir);
      if (kerb == null) continue;
      const q = nav.point(edge, dir, s, kerb + 1.4);
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < near || d > far || (d < 55 && (dx * look.x + dz * look.z) / d > 0.5)) continue;
      if (world.inBuilding(q.x, q.z, 1) || world.deckAt(q.x, q.z) || nav.inRoad(q.x, q.z)) continue;
      if (this.all.some((o) => Math.hypot(o.thing.pos.x - q.x, o.thing.pos.z - q.z) < 25) || !this.game.fleet.free(q.x, q.z, 6)) continue;
      return { edge, s, dir, kerb, side: Math.random() < 0.5 ? 1 : -1 };
    }
    return null;
  }

  update(dt) {
    const g = this.game, { clock, player } = g;
    for (const job of this.all) job.thing.update(dt);
    if ((this.wait -= dt) > 0) return;
    this.wait = 1.2;
    const p = player.at;
    const jumped = this.then != null && Math.abs(clock.total - this.then) > 30;
    this.then = clock.total;
    this.heaps.lay(p);
    const due = (job) => job.hours.some((h) => isOpen(h, clock.minutes / 60));
    for (const one of [...this.all]) {
      const d = Math.hypot(one.thing.pos.x - p.x, one.thing.pos.z - p.z);
      if (one.thing.gone || d > 150 || (!due(one.job) && (jumped || d > 45))) {
        one.thing.remove();
        this.all.splice(this.all.indexOf(one), 1);
      }
    }
    // one new thing at a time, so that nothing stalls
    const short = JOBS.filter((job) => due(job) && this.all.filter((o) => o.job === job).length < job.many);
    if (!short.length) return;
    const job = pick(short);
    const at = this.#where(job.near, job.far);
    if (at) this.all.push({ job, thing: job.make(g, at, this) });
  }

  // E at a cart
  // the cart he is standing at
  #stall() {
    const { pos } = this.game.player;
    return this.all.find((o) => o.thing instanceof Cart && Math.hypot(o.thing.front.x - pos.x, o.thing.front.z - pos.z) < 2.2);
  }
  words() { const stall = this.#stall(); return stall ? `E   ${stall.thing.menu.what}, $${stall.thing.menu.cost}` : ''; }

  use() {
    const g = this.game, p = g.player;
    if (p.car) return false;
    const stall = this.#stall();
    if (!stall) return false;
    const { menu, vendor, front } = stall.thing;
    if (vendor.deed) g.hud.toast('He is serving someone. Yours next');
    else if (!vendor.alive || vendor.ragdoll || vendor.state !== 'walk') g.hud.toast('Nobody is serving');
    else if (g.money < menu.cost) g.hud.toast('Not enough money');
    else g.doing.buy(vendor, { kind: menu.kind, what: menu.what, cost: menu.cost, ask: menu.ask }, { stand: front });
    return true;
  }
}

// The work of the day, on the street: deliveries in the morning, the rubbish put
// out at night and taken away at dawn, the sweeper, food carts and their lines
// at lunch and late, and dogs walked before and after work. Each job turns up
// round the player in its own hours and goes when they are over.
import { sackGeometry } from './street/kit.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODELS } from './cargen/index.js';
import { Kit } from './yardkit.js';
import { isOpen } from './day.js';
import { pick } from './util.js';

const PAINTED = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 });
let paint = null;
const solid = (geometry) => {
  const mesh = new THREE.Mesh(geometry, (paint ||= PAINTED()));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

// ---- what they are made of ----

const wheel = (kit, x, z, r = 0.48) => {
  kit.bar(r, 0x0c0c0e, [x - 0.17, r, z], [x + 0.17, r, z], 14);
  kit.bar(r * 0.45, 0x8d9096, [x - 0.18, r, z], [x + 0.18, r, z], 8);
};

// the white rubbish truck: a cab, a ribbed body and the hopper at the back
function rubbishTruck() {
  const k = new Kit();
  k.box(2.4, 0.35, 7.4, 0x1c1d20, 0, 0.75, -0.2);
  k.box(2.45, 1.9, 1.7, 0xe9ebe8, 0, 1.9, 2.75);                  // cab
  k.box(2.3, 0.8, 0.08, 0x1a2430, 0, 2.3, 3.62);
  k.box(2.47, 0.7, 0.9, 0x1a2430, 0, 2.3, 2.85);
  k.box(2.5, 0.18, 0.3, 0x2b2d31, 0, 0.95, 3.65);
  for (const x of [-0.85, 0.85]) { k.box(0.34, 0.2, 0.06, 0xfff1c0, x, 1.25, 3.62); k.box(0.22, 0.14, 0.3, 0xf0a020, x, 2.93, 2.9); }
  k.box(2.5, 2.3, 3.9, 0xdfe2de, 0, 2.15, -0.35);                 // body
  for (let z = -1.9; z <= 1.3; z += 0.8) k.box(2.58, 2.2, 0.1, 0xc4c8c4, 0, 2.15, z);
  k.box(2.52, 0.5, 3.92, 0x2e6b46, 0, 1.35, -0.35);
  k.box(2.5, 2.0, 1.3, 0xc9ccc8, 0, 2.05, -2.95);                 // hopper
  k.box(2.2, 0.9, 0.2, 0x14151a, 0, 1.45, -3.6);
  k.box(2.4, 0.16, 0.5, 0x3a3d42, 0, 0.9, -3.7);
  for (const x of [-1.05, 1.05]) { wheel(k, x, 2.55); wheel(k, x, -1.4); wheel(k, x, -2.55); }
  return k.done();
}

function sweeper() {
  const k = new Kit();
  k.box(1.9, 1.2, 3.2, 0xe9ebe8, 0, 1.35, -0.3);
  k.box(1.8, 1.0, 1.2, 0xe9ebe8, 0, 1.75, 1.75);
  k.box(1.82, 0.6, 0.9, 0x1a2430, 0, 1.95, 1.85);
  k.box(1.92, 0.3, 3.22, 0x2e6b46, 0, 1.05, -0.3);
  k.box(0.3, 0.16, 0.3, 0xf0a020, 0, 2.35, 1.5);
  for (const x of [-0.95, 0.95]) {
    k.bar(0.55, 0x4a4f36, [x, 0.02, 1.0], [x, 0.16, 1.0], 16);
    wheel(k, x * 0.82, 1.9, 0.4);
    wheel(k, x * 0.82, -1.3, 0.4);
  }
  return k.done();
}

function cart(umbrella) {
  const k = new Kit();
  k.box(1.9, 0.75, 0.9, 0xb8bcc2, 0, 0.95, 0);
  k.box(1.94, 0.06, 0.94, 0xe3e5e8, 0, 1.36, 0);
  k.box(1.86, 0.34, 0.02, umbrella, 0, 1.0, 0.46);
  for (const x of [-0.8, 0.8]) wheel(k, x, 0, 0.3);
  k.box(0.5, 0.28, 0.5, 0x8d9096, -0.45, 1.53, 0);                // griddle and pots
  for (const x of [0.15, 0.42, 0.69]) k.bar(0.1, 0xd9dbde, [x, 1.39, 0], [x, 1.62, 0], 10);
  for (let i = 0; i < 8; i++) k.box(0.07, 0.16, 0.07, pick([0xc8452f, 0xe3a233, 0x4f9a53]), 0.1 + i * 0.09, 1.47, 0.32);
  k.bar(0.03, 0x55585c, [0.2, 1.36, -0.1], [0.2, 2.45, -0.1], 6);
  const top = new THREE.ConeGeometry(1.35, 0.45, 8);
  k.add(top.translate(0.2, 2.62, -0.1), umbrella);
  k.add(new THREE.CylinderGeometry(1.35, 1.35, 0.14, 8, 1, true).translate(0.2, 2.33, -0.1), 0xf2f0e8);
  return k.done();
}

function dog(coat) {
  const k = new Kit();
  k.box(0.2, 0.2, 0.5, coat, 0, 0.36, 0);
  k.box(0.17, 0.17, 0.2, coat, 0, 0.53, 0.3);
  k.box(0.09, 0.08, 0.12, coat, 0, 0.5, 0.45);
  k.box(0.03, 0.03, 0.03, 0x0b0b0b, 0, 0.52, 0.52);
  for (const x of [-0.07, 0.07]) {
    k.box(0.04, 0.09, 0.04, coat, x, 0.66, 0.27);
    for (const z of [-0.18, 0.18]) k.box(0.055, 0.28, 0.055, coat, x, 0.14, z);
  }
  k.bar(0.022, coat, [0, 0.43, -0.25], [0, 0.6, -0.4], 5);
  return k.done();
}

function bags() {
  return mergeGeometries([[0, 0, 0, 0.31], [0.5, 0, 0.08, 0.27], [0.18, 0, 0.46, 0.25], [0.22, 0.36, 0.14, 0.23]].map(([x, y, z, r], i) =>
    sackGeometry(r, i * 0.1).rotateY(i * 1.9).translate(x, y, z)));
}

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
  constructor(game, spot, length) {
    Object.assign(this, { game, spot, length, peds: [], wait: 4 });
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
    if ((this.wait -= dt) > 0) return;
    this.wait = 6 + Math.random() * 7;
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
    this.body = solid(shape);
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
    this.body.geometry.dispose();
    if (!this.taken) this.game.fleet.remove(this.car);
    else { this.car.rig.near.scale.setScalar(1); this.car.rig.far.scale.setScalar(1); this.car.keep = false; }
  }
}

class Sweeper extends Round {
  constructor(game, at) { super(game, at, sweeper(), 2.2); }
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
    super(game, at);
    this.body.geometry.dispose();
    this.body.geometry = rubbishTruck();
    this.halfL = 3.8;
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
        ped.sack.scale.setScalar(0.7);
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
    const park = nav.point(edge, dir, s, edge.width / 2 - 1.15);
    this.yaw = Math.atan2(park.fx, park.fz);
    density.vacate(park.x, park.z, 6);
    const colours = MODELS.hauler.colours;
    this.car = fleet.add(garage.make('hauler', colours[colours.length > 1 ? 1 : 0]));
    this.car.place(park.x, park.z, this.yaw, world);
    this.car.keep = true;
    this.pos = this.car.pos;
    this.from = { x: park.x - park.fx * 3.6 - park.fz * 1.25, z: park.z - park.fz * 3.6 + park.fx * 1.25 };
    const to = nav.point(edge, dir, s + 3, edge.width / 2 + 3.6);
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
    const { nav, world, scene, density } = game;
    Object.assign(this, { game, menu });
    const { edge, dir, s } = at;
    const w = edge.width / 2;
    const p = nav.point(edge, dir, s, w + 1.35);
    this.pos = new THREE.Vector3(p.x, world.floorAt(p.x, p.z), p.z);
    // its counter faces the pavement side
    const nx = -p.fz, nz = p.fx;
    this.front = { x: p.x + nx * 1.1, z: p.z + nz * 1.1 };
    this.mesh = solid(cart(menu.colour));
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = Math.atan2(nx, nz);
    scene.add(this.mesh);
    density.vacate(p.x, p.z, 3);
    this.vendor = hire(game, 'delivery_male_01', p.x - nx * 0.85, p.z - nz * 0.85);
    this.vendor.post = { x: p.x - nx * 0.85, z: p.z - nz * 0.85, yaw: Math.atan2(nx, nz), clips: ['work_table', 'waiting', 'listen', 'work_table'] };
    const back = Math.atan2(-nx, -nz);
    this.line = new Line(game, (i) => (i === 0 ? { x: this.front.x, z: this.front.z, yaw: back }
      : { x: this.front.x + p.fx * i * 0.95 + nx * 0.25, z: this.front.z + p.fz * i * 0.95 + nz * 0.25, yaw: Math.atan2(-p.fx, -p.fz) }),
    2 + Math.floor(Math.random() * 3));
  }

  update(dt) { this.line.update(dt); }

  remove() {
    this.line.remove();
    dismiss(this.game, this.vendor);
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

// someone out with their dog
class Walk {
  constructor(game, at) {
    const { nav, scene } = game;
    this.game = game;
    const p = nav.point(at.edge, at.dir, at.s, at.side * at.edge.walk);
    this.ped = hire(game, null, p.x, p.z);
    Object.assign(this.ped, { edge: at.edge, dir: at.dir, s: at.s, side: at.side, speed: 1.05 });
    this.dog = solid(dog(pick([0xb98a4e, 0x2b2622, 0xe8e2d4, 0x7a4a2c, 0x8d8a86])));
    this.dog.scale.setScalar(0.85 + Math.random() * 0.45);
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
      this.hop += dt * 11;
      this.dog.rotation.y = Math.atan2(dx, dz);
    }
    d.y = this.game.world.floorAt(d.x, d.z) + (far > 0.08 ? Math.abs(Math.sin(this.hop)) * 0.05 : 0);
  }

  remove() {
    this.dog.removeFromParent();
    this.dog.geometry.dispose();
    if (this.game.crowd.peds.includes(this.ped)) dismiss(this.game, this.ped, !untouched(this.ped));
  }
}

// ---- the rubbish on the kerb ----

const HEAPS = 90;
class Heaps {
  constructor(game) {
    this.game = game;
    this.shape = bags();
    this.black = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.35 });
    this.mesh = new THREE.InstancedMesh(this.shape, this.black, HEAPS);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    game.scene.add(this.mesh);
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
          const q = nav.point(edge, 1, s, side * (edge.width / 2 + 0.55));
          const key = `${Math.round(q.x)},${Math.round(q.z)}`;
          if (this.taken.has(key) || Math.hypot(q.x - at.x, q.z - at.z) > 75 || world.inBuilding(q.x, q.z, 0.5) || nav.inRoad(q.x, q.z)) continue;
          list.push({ x: q.x, z: q.z, key, turn: n % 6 });
        }
      }
    }
    this.list = list;
    this.#draw();
  }

  #draw() {
    const m = new THREE.Matrix4(), world = this.game.world;
    let n = 0;
    for (const bag of this.list) {
      if (this.taken.has(bag.key)) continue;
      this.mesh.setMatrixAt(n++, m.makeRotationY(bag.turn).setPosition(bag.x, world.floorAt(bag.x, bag.z), bag.z));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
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
}

const CARTS = {
  lunch: [
    { name: 'HALAL BROTHERS', colour: 0xf2b21c, what: 'Chicken over rice', cost: 9, food: 55 },
    { name: 'SABRETTI HOT DOGS', colour: 0x1d5fb4, what: 'Hot dog with everything', cost: 4, food: 22 },
    { name: 'DOSA ON WHEELS', colour: 0xc8452f, what: 'Masala dosa', cost: 10, food: 50 },
  ],
  night: [
    { name: 'HALAL BROTHERS', colour: 0xf2b21c, what: 'Combo platter, white sauce', cost: 10, food: 60 },
    { name: 'EL REY TACOS', colour: 0x2f8f4a, what: 'Three tacos', cost: 9, food: 45 },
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
    this.heaps.mesh.count = 0;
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
      const q = nav.point(edge, dir, s, edge.width / 2 + 1.4);
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < near || d > far || (d < 55 && (dx * look.x + dz * look.z) / d > 0.5)) continue;
      if (world.inBuilding(q.x, q.z, 1) || world.deckAt(q.x, q.z) || nav.inRoad(q.x, q.z)) continue;
      if (this.all.some((o) => Math.hypot(o.thing.pos.x - q.x, o.thing.pos.z - q.z) < 25) || !this.game.fleet.free(q.x, q.z, 6)) continue;
      return { edge, s, dir, side: Math.random() < 0.5 ? 1 : -1 };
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
  use() {
    const g = this.game, p = g.player;
    if (p.car) return false;
    const stall = this.all.find((o) => o.thing instanceof Cart && Math.hypot(o.thing.front.x - p.pos.x, o.thing.front.z - p.pos.z) < 2.2);
    if (!stall) return false;
    const { what, cost, food, name } = stall.thing.menu;
    g.town.bite(cost, food, `${what} from ${name}`);
    return true;
  }
}

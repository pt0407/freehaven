// Ordinary life: doors that lead into rooms, the places with something to do in
// them, work, college, a place of your own, food and sleep, and somewhere to
// take the car.
import { GROW } from './scale.js';
import * as THREE from 'three';
import { once } from './pace.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick } from './util.js';
import { KINDS } from './cars.js';
import { Home } from './home.js';
import { buildRoom, CEILING } from './interiors.js';
import { isOpen, clockText } from './day.js';

const $ = (id) => document.getElementById(id);

// named places, each set near a spot so many metres from where he lives
// `real` picks the business on the map to stand in for each; `name` is only
// used where the map has none
export const PLACES = [
  { id: 'grocery', name: 'KEY FEAST', room: 'grocery', off: [45, 35], colour: 0x4ade80, letter: 'M', real: ['grocery'] },
  { id: 'diner', name: 'VESELA', room: 'diner', off: [-55, 25], colour: 0xfb923c, letter: 'D', real: ['restaurant'], like: /vesela/i },
  { id: 'rental', name: 'STOOP & KEY RENTALS', room: 'rental', off: [20, -60], colour: 0x93c5fd, letter: 'R', real: ['rental'] },
  { id: 'college', name: 'THE COOPER UNION', room: 'college', off: [120, 70], colour: 0xc084fc, letter: 'U', landmark: /cooper square/i },
  { id: 'office', name: 'PURSUIT BANK', room: 'office', off: [-120, -70], colour: 0xe2e8f0, letter: 'O', real: ['bank'], like: /pursuit/i },
  { id: 'clinic', name: 'CITYDOC', room: 'clinic', off: [80, -110], colour: 0xf87171, letter: 'S', real: ['clinic'], like: /citydoc/i },
  { id: 'gym', name: 'IRON WORKS GYM', room: 'gym', off: [-90, 100], colour: 0xfacc15, letter: 'G', real: ['gym'] },
];
// the small shops the player can walk into, by what the map says they are
export const SHOPS = {
  deli: { id: 'deli', room: 'grocery', colour: 0x3fae6a }, grocery: { id: 'deli', room: 'grocery', colour: 0x3fae6a },
  cafe: { id: 'cafe', room: 'diner', colour: 0xd9812e }, restaurant: { id: 'cafe', room: 'diner', colour: 0xd9812e },
  fastfood: { id: 'cafe', room: 'diner', colour: 0xd9812e }, bakery: { id: 'cafe', room: 'diner', colour: 0xd9812e },
  icecream: { id: 'cafe', room: 'diner', colour: 0xd9812e }, pharmacy: { id: 'pharmacy', room: 'grocery', colour: 0x3b9bd1 },
  laundry: { id: 'laundry', room: 'laundry', colour: 0x7c6fd1 }, cleaners: { id: 'laundry', room: 'laundry', colour: 0x7c6fd1 },
  barber: { id: 'barber', room: 'barber', colour: 0xc8453c },
};
// drive-in ones, at the kerb
const BAYS = [
  { id: 'wash', name: 'SUDS CAR WASH', off: [70, -20], colour: 0x38bdf8, letter: 'W' },
  { id: 'garage', name: 'TEO’S REPAIR', off: [-30, -100], colour: 0xf59e0b, letter: 'T' },
  { id: 'gas', name: 'SOLARCO FUEL', off: [-100, 220], colour: 0xf7b915, letter: 'F' },
];

export const DEGREES = {
  business: { name: 'Business', classes: 3, fee: 180 },
  nursing: { name: 'Nursing', classes: 4, fee: 220 },
  engineering: { name: 'Engineering', classes: 5, fee: 260 },
  law: { name: 'Law', classes: 6, fee: 340 },
};

// pay is for an eight-hour shift
const JOBS = {
  grocery: [{ id: 'cashier', title: 'Cashier', pay: 96, clip: 'work_table' }],
  diner: [{ id: 'cook', title: 'Line cook', pay: 118, clip: 'work_table' }],
  garage: [{ id: 'mechanic', title: 'Mechanic', pay: 140, clip: 'work_mid' }],
  office: [
    { id: 'analyst', title: 'Analyst', pay: 260, degree: 'business', clip: 'work_table' },
    { id: 'engineer', title: 'Engineer', pay: 340, degree: 'engineering', clip: 'work_table' },
    { id: 'lawyer', title: 'Lawyer', pay: 430, degree: 'law', clip: 'documents' },
  ],
  retail: [{ id: 'sales', title: 'Sales assistant', pay: 104, clip: 'work_table' }],
  kitchen: [{ id: 'counter', title: 'Counter hand', pay: 98, clip: 'work_mid' }],
  clinic: [{ id: 'nurse', title: 'Nurse', pay: 300, degree: 'nursing', clip: 'work_mid' }],
};

export const APARTMENTS = [
  { id: 'room', name: 'Your room', price: 0 },
  { id: 'studio', name: 'Studio on Seventh', price: 2500 },
  { id: 'two', name: 'Two-bedroom by the park', price: 9000 },
  { id: 'loft', name: 'Corner loft', price: 28000 },
];

export class Town {
  constructor(game, places, saved = {}) {
    this.game = game;
    this.life = {
      food: 80, energy: 90, meals: 0, degrees: [], credits: {}, shifts: {}, home: null, fitness: 0, dirt: 0,
      ...saved,
    };
    if (!this.life.home) {
      this.life.home = 'room';       // somewhere to sleep from the start
      this.life.meals ||= 5;
    }
    this.home = new Home(this);
    this.room = null;         // the one he is standing in
    this.inside = null;       // and what led there
    this.menu = null;
    this.busy = null;         // at work, in class or asleep
    this.visits = 0;
    this.washing = 0;
    this.prompted = false;
    this.anchor = places.home;
    this.doors = this.#doors();
    this.#places();
    game.world.venues?.finish();
    this.#bays();
    this.#parade();
  }

  save() { return this.life; }

  // ---- the doors ----

  // one for every building with a wall on a pavement, where its model puts it
  #doors() {
    const { world } = this.game;
    return world.buildings.plans.filter((p) => p.door && !world.inBuilding(p.door.x, p.door.z, 0.25))
      .map((p) => ({ id: p.id, ...p.door }));
  }

  // the way into one business
  #shopDoor(shop) {
    const x = shop.x + shop.nx * 0.75, z = shop.z + shop.nz * 0.75;
    let door = this.doorNear(x, z, 1.1);
    if (!door) {
      door = { id: shop.id, x, z, nx: shop.nx, nz: shop.nz, len: shop.len, out: 0.75 };
      this.doors.push(door);
    }
    return door;
  }

  doorNear(x, z, reach = 1.5) {
    let best = null, far = reach;
    for (const d of this.doors) {
      const gap = Math.hypot(d.x - x, d.z - z);
      if (gap < far) { far = gap; best = d; }
    }
    return best;
  }

  // the free door nearest a spot
  #claim(x, z, apart = 22) {
    let best = null, far = 1e9;
    for (const d of this.doors) {
      if (d.place || Math.hypot(d.x - x, d.z - z) >= far) continue;
      if (this.doors.some((o) => o.place && Math.hypot(o.x - d.x, o.z - d.z) < apart)) continue;
      far = Math.hypot(d.x - x, d.z - z);
      best = d;
    }
    return best;
  }

  #places() {
    this.places = [];
    const { world } = this.game, { buildings } = world;
    for (const spec of PLACES) {
      const want = { x: this.anchor.x + spec.off[0] * GROW, z: this.anchor.z + spec.off[1] * GROW };
      const gap = (q) => Math.hypot(q.x - want.x, q.z - want.z);
      let door = null, name = spec.name;
      if (spec.landmark) {
        const hall = buildings.plans.filter((p) => p.door && p.b.style === 'school' && spec.landmark.test(p.b.name || ''))
          .sort((p, q) => (q.box.x1 - q.box.x0) * (q.box.z1 - q.box.z0) - (p.box.x1 - p.box.x0) * (p.box.z1 - p.box.z0))[0];
        if (hall) door = this.doors.find((d) => d.id === hall.id && !d.place);
      }
      if (!door && spec.real) {
        const open = buildings.shops.filter((q) => spec.real.includes(q.kind));
        const known = open.filter((q) => spec.like?.test(q.name)).sort((p, q) => gap(p) - gap(q))[0];
        const shop = known || open.sort((p, q) => gap(p) - gap(q))[0];
        if (shop) {
          door = this.#shopDoor(shop);
          name = shop.name;
        }
      }
      door ||= this.#claim(want.x, want.z);
      if (!door) continue;
      door.place = { ...spec, name };
      this.places.push({ ...door.place, door, x: door.x, z: door.z });
      world.venues?.dress(spec.id, door);
    }
    this.apartments = [];
    APARTMENTS.forEach((flat, i) => {
      const door = this.#claim(this.anchor.x + [8, -25, 60, -150][i], this.anchor.z + [-10, -30, 90, 40][i], i ? 12 : 3);
      if (!door) return;
      door.flat = flat;
      this.apartments.push({ ...flat, door });
    });
  }

  #sign(words, colour, x, y, z, yaw, width = 3.4) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 80;
    const g = c.getContext('2d');
    g.fillStyle = '#17181c';
    g.fillRect(0, 0, 512, 80);
    g.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 72, 512, 8);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 42px system-ui, sans-serif';
    g.fillText(words, 256, 39, 490);
    const map = once(new THREE.CanvasTexture(c));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 80 / 512), new THREE.MeshBasicMaterial({ map }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    this.game.scene.add(mesh);
    return mesh;
  }

  // every real shop that can be gone into, and what stands on the pavement
  #parade() {
    const { world, scene } = this.game;
    const bits = [];
    const colour = new THREE.Color();
    let dressed = 0;
    for (const shop of world.buildings.shops) {
      const kind = SHOPS[shop.kind];
      if (!kind) continue;
      const door = this.#shopDoor(shop);
      if (door.place) continue;
      door.place = { id: kind.id, name: shop.name, room: kind.room, colour: kind.colour, minor: true };
      // something put out by the door, near home
      if (dressed >= 70 || Math.hypot(door.x - this.anchor.x, door.z - this.anchor.z) > 220) continue;
      dressed++;
      const yaw = Math.atan2(door.nx, door.nz), y = world.heightAt(door.x, door.z);
      const wx = door.x - door.nx * 0.6, wz = door.z - door.nz * 0.6;
      const part = (w, h, d, tint, x, up, out) => {
        const box = new THREE.BoxGeometry(w, h, d);
        const n = box.attributes.position.count, col = new Float32Array(n * 3);
        colour.set(tint);
        for (let k = 0; k < n; k++) colour.toArray(col, k * 3);
        box.setAttribute('color', new THREE.BufferAttribute(col, 3));
        bits.push(box.translate(x, up, out).rotateY(yaw).translate(wx, y, wz));
      };
      if (kind.id === 'deli') {
        for (const [k, tint] of [0xd9481f, 0x7cae3a, 0xf0b31c].entries()) {
          part(0.42, 0.55, 0.36, 0x7a5230, 0.75 + k * 0.44, 0.28, 0.22);
          part(0.38, 0.12, 0.32, tint, 0.75 + k * 0.44, 0.6, 0.22);
        }
      } else if (shop.kind === 'cafe') {
        part(0.6, 0.04, 0.6, 0xd9d4c8, 1.35, 0.74, 0.45);
        part(0.05, 0.74, 0.05, 0x2a2a2c, 1.35, 0.37, 0.45);
        for (const side of [0.85, 1.85]) {
          part(0.36, 0.05, 0.36, 0x2f3b44, side, 0.45, 0.45);
          part(0.05, 0.45, 0.05, 0x2a2a2c, side, 0.22, 0.45);
          part(0.05, 0.4, 0.34, 0x2f3b44, side + (side < 1.35 ? -0.16 : 0.16), 0.66, 0.45);
        }
      }
    }
    if (!bits.length) return;
    const dressing = new THREE.Mesh(mergeGeometries(bits), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 }));
    dressing.castShadow = dressing.receiveShadow = true;
    scene.add(dressing);
    for (const geometry of bits) geometry.dispose();
  }

  // ---- the drive-in places ----

  #bays() {
    const { nav, world, scene } = this.game;
    this.bays = [];
    for (const spec of BAYS) {
      // those with a building of their own stand where it is
      const venue = world.venues?.byId[spec.id];
      if (venue) {
        const bay = { ...spec, ...venue.bay };
        this.bays.push(bay);
        if (bay.lift && this.game.garage) {
          // someone else's car, up on the lift
          const car = this.game.garage.make(Object.keys(KINDS)[0]);
          car.mesh.position.set(bay.lift.x, bay.lift.y, bay.lift.z);
          car.mesh.rotation.y = bay.lift.yaw;
          scene.add(car.mesh);
        }
        continue;
      }
      const want = { x: this.anchor.x + spec.off[0] * GROW, z: this.anchor.z + spec.off[1] * GROW };
      const n = nav.nearest(want.x, want.z, (e) => e.drive && e.len > 30 && e.width > 8);
      if (!n) continue;
      const s = Math.max(12, Math.min(n.edge.len - 12, n.s));
      const p = nav.point(n.edge, 1, s, n.edge.width / 2 - 1.5);
      const yaw = Math.atan2(p.fx, p.fz), y = world.heightAt(p.x, p.z);
      const bay = { ...spec, x: p.x, z: p.z, yaw, y, brushes: [] };
      // an arch over the lane, open both ends
      const group = new THREE.Group();
      group.position.set(p.x, y, p.z);
      group.rotation.y = yaw;
      const steel = new THREE.MeshStandardMaterial({ color: 0x8d949c, metalness: 0.8, roughness: 0.35 });
      const paint = new THREE.MeshStandardMaterial({ color: spec.colour, roughness: 0.55 });
      const beams = [], roof = [];
      for (const x of [-1.75, 1.75]) for (const z of [-2.6, 2.6]) beams.push(new THREE.BoxGeometry(0.16, 3, 0.16).translate(x, 1.5, z));
      for (const x of [-1.75, 1.75]) beams.push(new THREE.BoxGeometry(0.12, 0.14, 5.4).translate(x, 3, 0));
      roof.push(new THREE.BoxGeometry(3.9, 0.14, 5.6).translate(0, 3.15, 0));
      for (const [list, material] of [[beams, steel], [roof, paint]]) {
        const mesh = new THREE.Mesh(mergeGeometries(list), material);
        mesh.castShadow = true;
        group.add(mesh);
      }
      if (spec.id === 'wash') {
        const bristles = new THREE.MeshStandardMaterial({ color: 0x1d6fb8, roughness: 0.95 });
        for (const x of [-1.5, 1.5]) {
          const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.7, 9, 1), bristles);
          brush.position.set(x, 1.1, 0);
          group.add(brush);
          bay.brushes.push(brush);
        }
      }
      scene.add(group);
      const out = 1.95;
      for (const turn of [0, Math.PI]) {
        this.#sign(spec.name, spec.colour, p.x + Math.sin(yaw + turn) * 2.75, y + 3.5, p.z + Math.cos(yaw + turn) * 2.75, yaw + turn, out * 2);
      }
      this.bays.push(bay);
    }
    if (this.game.fleet) this.game.fleet.clear = [...this.bays, ...(world.venues?.fronts || [])];
  }

  // ---- what there is on the map ----

  // a door set aside for something else
  reserve(x, z, place) {
    let best = null, far = 1e9;
    for (const d of this.doors) {
      const gap = Math.hypot(d.x - x, d.z - z);
      if (!d.place && !d.flat && gap < far) { far = gap; best = d; }
    }
    if (best) best.place = place;
    return best;
  }

  menuAt(title, options, at) { this.#show(title, options, at); }

  // into one of the maps that are not the city; leave() brings him back
  enterMap(room, back) {
    const g = this.game, p = g.player, { crowd, world } = g;
    this.#fade();
    this.#close();
    for (const ped of [...crowd.peds]) if (!ped.keep) crowd.remove(ped);
    g.gore.clear();
    g.scene.add(room.group);
    g.famous?.hush();
    g.routines?.clear();
    world.addWalls('room', room.walls);
    world.decks.push(...(room.decks || []));
    this.room = room;
    this.owner = null;
    this.inside = { back };
    p.pos.set(room.spawn.x, room.spawn.y || 0, room.spawn.z);
    p.vel.set(0, 0, 0);
    p.yaw = p.camYaw = room.spawn.yaw;
    p.camPitch = 0.16;
    if (!room.open) { g.scene.background = null; g.look.enter(room); }
  }

  marks() {
    if (this.room) return [];
    const list = [...this.places, ...this.bays].map((p) => ({ x: p.x, z: p.z, colour: p.colour, letter: p.letter, name: p.name, here: true }));
    const home = this.#homeDoor();
    if (home) list.push({ x: home.x, z: home.z, colour: 0x22c55e, letter: '⌂', name: 'HOME', here: true });
    list.push(...(this.game.ops?.marks() || []));
    return list;
  }

  #homeDoor() { return this.apartments.find((a) => a.id === this.life.home)?.door || null; }

  // ---- in and out ----

  // E at a door, or at something in a room
  use() {
    const g = this.game, p = g.player;
    if (this.home.seated && this.menu) { this.#close(); return true; }
    if (p.car || p.dead || this.busy) return false;
    if (g.run) return g.run.use();
    if (this.room) {
      const spot = this.#spot();
      if (this.#atDoor(spot)) { this.leave(); return true; }
      if (spot) { this.#open(spot); return true; }
      return false;
    }
    if (!this.room && g.ops.atYard() && !g.story.inPrologue) {
      if (g.police.level) g.hud.toast('Not with the police after you');
      else if (g.story.busy || g.jobs.job) g.hud.toast('Finish what you are doing first');
      else g.ops.approach(g.ops.sites.find((s) => s.id === 'shipyard').door);
      return true;
    }
    const door = g.famous?.doorAt(p.pos) || this.doorNear(p.pos.x, p.pos.z);
    if (!door || g.story.inPrologue) return false;
    const hours = door.place?.hours;
    if (hours && !isOpen(hours, g.clock.hour)) { g.hud.toast(`${door.place.name} is shut. It opens at ${clockText(hours[0])}`); return true; }
    if (g.police.level) g.hud.toast('Not with the police after you');
    else if (g.story.busy || g.jobs.job) g.hud.toast('Finish what you are doing first');
    else if (door.place?.heist) { if (g.story.inPrologue) return false; g.ops.approach(door); }
    else this.enter(door);
    return true;
  }

  // black, and back again once `ready` is (or after three seconds, come what may)
  #fade(ready = null) {
    const el = $('fade'), turn = (this.turn = (this.turn || 0) + 1);
    el.style.transition = 'none';
    el.style.opacity = '1';
    const lift = () => {
      if (turn !== this.turn) return;
      void el.offsetWidth;
      el.style.transition = 'opacity .45s';
      el.style.opacity = '0';
    };
    if (ready) Promise.race([ready, new Promise((late) => setTimeout(late, 3000))]).then(lift); else lift();
  }

  enter(door) {
    const g = this.game, p = g.player, { crowd, world } = g;
    this.#fade();
    this.#close();
    // the street is left as it was; its people are made again on the way out
    for (const ped of [...crowd.peds]) if (!ped.keep) crowd.remove(ped);
    g.gore.clear();
    // each visit is built on fresh ground, far from the city
    const cx = 9000 + (this.visits++ % 40) * 60, cz = 9000;
    const flat = !door.place || door.place.room === 'home';
    g.look.glimpse(door, flat ? 9 : 0);
    const room = buildRoom(door.place?.room || 'home', door.id + 3, cx, cz);
    if (room.type === 'home') this.home.furnish(room, !!door.flat && door.flat.id === this.life.home);
    this.#fade(room.ready);
    g.scene.add(room.group);
    g.famous?.hush();
    g.routines?.clear();
    world.addWalls('room', room.walls);
    world.decks.push(...(room.decks || []));
    this.room = room;
    this.called911 = false;
    this.inside = { door, back: { x: door.x, z: door.z, yaw: Math.atan2(door.nx, door.nz) } };
    p.pos.set(room.door.x, 0, room.door.z);
    p.vel.set(0, 0, 0);
    p.yaw = p.camYaw = 0;
    p.camPitch = 0.12;
    g.scene.background = null;
    g.look.enter(room, door);
    this.#fill(room, door);
    const owner = door.place?.name || (door.flat?.id === this.life.home && this.life.home ? 'Home' : null);
    g.hud.banner(owner || 'Someone’s apartment', owner ? '' : 'You were not asked in', '#e8e6df', 2);
  }

  // who is in there
  #fill(room, door) {
    const g = this.game, { crowd, clock, cast } = g;
    const open = door.place?.hours ? isOpen(door.place.hours, clock.hour) : clock.hour >= 7 && clock.hour < 23;
    const add = (who, at) => {
      const person = who === 'any' || !who ? crowd.somebody() : crowd.named(who);
      const ped = crowd.add(person, at.x, at.z);
      ped.pos.y = 0;
      ped.yaw = at.yaw;
      return ped;
    };
    if (room.type === 'home') {
      const mine = door.flat && door.flat.id === this.life.home;
      const evening = clock.hour < 8 || clock.hour > 17;
      if (!mine && !door.flat && ((door.id * 7 + clock.day) % 10) < (evening ? 6 : 2)) {
        const at = { x: room.cx - 1, z: room.cz + 3.4, yaw: Math.PI };
        const ped = add('any', at);
        ped.post = { x: at.x, z: at.z, yaw: at.yaw, clips: ['waiting', 'phone', 'look_around'] };
        this.owner = ped;
        this.warned = 0;
      }
      return;
    }
    if (!open && room.type !== 'clinic') return;
    for (const s of room.stands) {
      const ped = add(s.who, s);
      ped.post = { x: s.x, z: s.z, yaw: s.yaw, clips: s.clips };
    }
    for (const s of room.seats) {
      const ped = add('any', s);
      const clip = pick(['sit', 'sit', 'sit_b', 'sit_look']);
      ped.person.play(clip, 0);
      ped.person.tick(Math.random() * 6);
      ped.person.root.updateWorldMatrix(true, true);
      const hips = ped.person.bones.Pelvis.getWorldPosition(new THREE.Vector3()).y - ped.person.root.position.y;
      ped.pos.y = s.height + 0.1 - hips;
      ped.post = { x: s.x, z: s.z, yaw: s.yaw, clips: [clip], seat: true };
    }
  }

  // back out on to the pavement
  leave() {
    if (!this.room) return;
    const g = this.game, p = g.player, { crowd, world } = g;
    this.#fade();
    this.#close();
    this.busy = null;
    this.home.leave();
    for (const ped of [...crowd.peds]) if (!ped.keep) crowd.remove(ped);
    g.gore.clear();
    world.dropWalls('room');
    const { decks } = this.room;
    if (decks?.length) world.decks = world.decks.filter((k) => !decks.includes(k));
    this.room.dispose();
    g.look.leave();
    this.room = null;
    this.owner = null;
    const { back } = this.inside;
    this.inside = null;
    p.pos.set(back.x, world.floorAt(back.x, back.z), back.z);
    p.vel.set(0, 0, 0);
    p.yaw = p.camYaw = back.yaw;
    crowd.fill(p.at, 6, 999);
    g.hud.prompt('');
    this.prompted = false;
  }

  // ---- menus ----

  // at the way out, and not nearer to something to be used
  #atDoor(spot) {
    const p = this.game.player.pos, door = this.room.door;
    const gap = Math.hypot(p.x - door.x, p.z - door.z);
    return gap < 1.1 && (!spot || gap < Math.hypot(p.x - spot.x, p.z - spot.z));
  }

  #spot() {
    const p = this.game.player;
    // the nearest one in reach
    let best = null, gap = 1.3;
    for (const s of this.room?.spots || []) {
      const d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
      if (d < gap) { gap = d; best = s; }
    }
    return best;
  }

  // options are [words, note, what it does]
  #show(title, options, at) {
    this.menu = { title, options, at };
    const el = $('shop');
    el.hidden = false;
    el.textContent = '';
    const head = document.createElement('b');
    head.textContent = title;
    el.append(head);
    options.forEach(([words, note], i) => {
      const row = document.createElement('div');
      row.innerHTML = `<kbd>${i + 1}</kbd><i></i>`;
      row.lastChild.textContent = words;
      const price = document.createElement('span');
      price.textContent = note || '';
      row.append(price);
      el.append(row);
    });
  }

  #close() {
    if (!this.menu) return;
    this.menu = null;
    $('shop').hidden = true;
    this.home.closed();
  }

  close() { this.#close(); }

  // something that takes a moment and drives itself: `run(dt)` until it is true
  act(job) {
    this.busy = job;
    this.game.keys.clear();
    this.game.hud.prompt('');
  }

  // a number key while a menu is up
  choose(n) {
    if (!this.menu) return false;
    const option = this.menu.options[n - 1];
    if (!option) return true;
    const { at } = this.menu;
    option[2]();
    // prices and counts change once something has been done
    if (this.menu && !this.busy && !at.yaw && this.room) this.#open(at);
    return true;
  }

  #pay(cost) {
    const g = this.game;
    if (g.money < cost) { g.hud.toast('Not enough money'); return false; }
    g.money -= cost;
    g.sound.cash();
    g.keep();
    return true;
  }

  #feed(food, energy = 0) {
    this.life.food = Math.min(100, this.life.food + food);
    this.life.energy = Math.min(100, this.life.energy + energy);
  }

  fed(food, energy = 0) { this.#feed(food, energy); }

  // something eaten standing up
  bite(cost, food, words) {
    if (!this.#pay(cost)) return;
    this.#feed(food, 4);
    this.game.player.health = Math.min(100, this.game.player.health + 6);
    this.game.hud.toast(words);
  }

  // who is behind the counter he is standing at
  #server(spot) {
    let best = null, near = 3.4;
    for (const ped of this.game.crowd.peds) {
      if (!ped.post || ped.post.seat || !ped.alive || ped.ragdoll || ped.state !== 'walk') continue;
      const dx = spot.x - ped.post.x, dz = spot.z - ped.post.z, d = Math.hypot(dx, dz);
      // facing him across it, not in the line beside him
      if (d > near || d < 0.7 || Math.cos(Math.atan2(dx, dz) - ped.post.yaw) < 0.4) continue;
      near = d; best = ped;
    }
    return best;
  }

  // asked for at the counter, paid for by hand, taken from theirs
  #order(spot, kind, cost, ask, gives = null) {
    const g = this.game, server = this.#server(spot);
    if (!server) return g.hud.toast('Nobody at the counter');
    if (server.deed) return g.hud.toast('One moment: they are serving someone');
    if (g.money < cost) return g.hud.toast('Not enough money');
    this.#close();
    g.doing.buy(server, { kind, cost, ask }, { stand: spot, done: (item) => { item.gives = gives; } });
  }

  #stock(id, cost, name) {
    const g = this.game;
    if (g.money < cost) return g.hud.toast('Not enough money');
    if (!g.player.stock(id)) return g.hud.toast('You cannot carry more');
    this.#pay(cost);
    g.hud.toast(`${name}, in the bag`);
  }

  // the shifts going at a place; `before` runs once a shift is really on
  #jobs(id, before) {
    const me = this.life;
    return (JOBS[id] || []).map((job) => {
      const level = Math.floor((me.shifts[job.id] || 0) / 5);
      const pay = Math.round(job.pay * (1 + 0.15 * level));
      const short = job.degree && !me.degrees.includes(job.degree);
      return [`Work a shift: ${job.title}${level ? `, level ${level + 1}` : ''}`, short ? `needs ${DEGREES[job.degree].name}` : `$${pay}`,
        () => this.#shift(job, pay, before)];
    });
  }

  #open(spot) {
    if (spot.kind === 'switch') { this.game.look.flick(); this.game.sound.burst(0.12, 0.03, 3000, 900, 'highpass'); return; }
    const g = this.game, me = this.life, place = this.inside?.door.place;
    if (this.room.type === 'home') {
      if (spot.kind === 'bed' && !(this.inside.door.flat?.id === me.home)) return this.#rob();
      const menu = this.home.use(spot);
      if (menu) this.#show(menu.title, menu.options, spot);
      return;
    }
    const jobs = (id) => this.#jobs(id);
    let title = place?.name || 'Home', options = [];
    if (place?.id === 'spot') { [title, options] = this.#famous(place, spot); } else if (place?.id === 'deli') {
      options = [
        ['Snack', '$6', () => this.#stock('food', 6, 'Snack')],
        ['Energy drink', '$4', () => this.#stock('drink', 4, 'Energy drink')],
        ['Sandwich', '$9', () => this.#order(spot, 'sandwich', 9, 'Ham and Swiss on a roll, please.')],
        ['Coffee, regular', '$2', () => this.#order(spot, 'delicup', 2, 'Coffee, regular.')],
        ['Can of cola', '$2', () => this.#order(spot, 'soda', 2, 'Just the cola.')],
      ];
    } else if (place?.id === 'cafe') {
      options = [
        ['Coffee', '$3', () => this.#order(spot, 'coffee', 3, 'A large coffee, please.')],
        ['Doughnut, pink icing', '$3', () => this.#order(spot, 'doughnut', 3, 'One of the pink ones.')],
        ['Hot sandwich', '$11', () => this.#order(spot, 'sandwich', 11, 'Can I get the hot sandwich?', { food: 50, energy: 6 })],
      ];
    } else if (place?.id === 'pharmacy') {
      options = [
        ['Bandage', '$25', () => this.#stock('bandage', 25, 'Bandage')],
        ['First aid kit', '$120', () => this.#stock('medkit', 120, 'First aid kit')],
        ['Painkillers', '$45', () => this.#stock('painkillers', 45, 'Painkillers')],
      ];
    } else if (place?.id === 'laundry') {
      options = [
        ['Wash your clothes', '$8', () => this.#pay(8) && this.#do(3, 45, 'phone', () => g.hud.toast('Clean and folded'), 'Waiting on the machine')],
        ['Help yourself to another jacket', '$10', () => this.#pay(10) && g.hud.toast(`${g.disguise.next()} on`)],
      ];
    } else if (place?.id === 'barber') {
      options = [['Haircut and a shave', '$25', () => this.#pay(25) && this.#do(3, 30, 'idle', () => { g.disguise.haircut++; g.hud.toast('Looking sharp. Not much like before'); }, 'In the chair')]];
    } else if (place?.id === 'grocery') {
      options = [
        ['Snack', '$6', () => this.#stock('food', 6, 'Snack')],
        ['Energy drink', '$4', () => this.#stock('drink', 4, 'Energy drink')],
        ['Bandage', '$22', () => this.#stock('bandage', 22, 'Bandage')],
        ['A week of groceries', '$45', () => {
          if (!me.home) return g.hud.toast('You need a place of your own to keep them');
          if (this.#pay(45)) { me.meals += 8; g.hud.toast(`Sent home. ${me.meals} meals in the fridge`); }
        }],
        ...jobs('grocery'),
      ];
    } else if (place?.id === 'diner') {
      options = [
        ['Cheeseburger', '$14', () => this.#order(spot, 'burger', 14, 'Cheeseburger, everything on it.', { food: 65, energy: 8 })],
        ['Coffee to go', '$3', () => this.#order(spot, 'coffee', 3, 'Coffee to go.')],
        ...jobs('diner'),
      ];
    } else if (place?.id === 'college') {
      options = Object.entries(DEGREES).map(([id, d]) => {
        const done = me.credits[id] || 0;
        return me.degrees.includes(id) ? [`${d.name}`, 'graduated', () => g.hud.toast(`You already hold the ${d.name} degree`)]
          : [`${d.name} class ${done + 1} of ${d.classes}`, `$${d.fee}`, () => this.#class(id, d)];
      });
    } else if (place?.id === 'office') options = jobs('office');
    else if (place?.id === 'clinic') {
      options = [
        ['See a doctor', '$60', () => {
          const p = g.player;
          if (this.#pay(60)) { Object.assign(p, { health: 100, bleeding: 0, limp: 0, armHurt: 0 }); g.hud.toast('Patched up'); }
        }],
        ...jobs('clinic'),
      ];
    } else if (place?.id === 'gym') {
      options = [['Work out for an hour', '$10', () => this.#workout()]];
    } else if (place?.id === 'rental') {
      options = this.apartments.filter((flat) => flat.price || me.home === flat.id).map((flat) => (me.home === flat.id ? [`${flat.name}`, 'yours', () => g.hud.toast('You live there')]
        : [`${flat.name}`, `$${flat.price.toLocaleString('en-US')}`, () => {
          if (!this.#pay(flat.price)) return;
          me.home = flat.id;
          g.keep();
          g.hud.banner('YOUR OWN PLACE', `${flat.name}  ·  marked ⌂ on the map`, '#22c55e', 4);
        }]));
    }
    this.#show(title, options, spot);
  }

  // at a counter in one of the famous places, or a shop in a mall
  #famous(place, spot) {
    const g = this.game, me = this.life, p = g.player;
    const jobs = (id) => this.#jobs(id);
    const eat = (words, cost, food, energy = 0, kind = 'sandwich', ask = `${words}, please.`) => [words, `$${cost}`, () => this.#order(spot, kind, cost, ask, { food, energy })];
    const title = spot.label && !/counter|till/i.test(spot.label) ? spot.label : place.name;
    switch (spot.kind) {
      case 'clothes': return [title, [
        ['A new jacket, worn out of the shop', '$60', () => this.#pay(60) && g.hud.toast(`${g.disguise.next()} on`)],
        ['The full makeover: jacket and a haircut', '$140', () => { if (!this.#pay(140)) return; g.disguise.haircut++; g.hud.toast(`${g.disguise.next()} on. Nobody would know you`); }],
        ...jobs('retail'),
      ]];
      case 'beauty': return [title, [
        ['Cut, colour and shave', '$80', () => this.#pay(80) && this.#do(3, 40, 'idle', () => { g.disguise.haircut++; g.hud.toast('Not much like the description any more'); }, 'In the chair')],
        ['First aid kit', '$120', () => this.#stock('medkit', 120, 'First aid kit')],
        ['Bandage', '$22', () => this.#stock('bandage', 22, 'Bandage')],
      ]];
      case 'tech': return [title, [
        ['Call jammer, stops the next call to the police', '$220', () => {
          if ((me.jammers || 0) >= 3) return g.hud.toast('Three is all you can carry');
          if (this.#pay(220)) { me.jammers = (me.jammers || 0) + 1; g.hud.toast(`Jammer in the pocket. ${me.jammers} held`); }
        }],
        me.scanner ? ['Police scanner', 'yours', () => g.hud.toast('It is already in your ear')]
          : ['Police scanner, hear what they are told', '$350', () => { if (this.#pay(350)) { me.scanner = true; g.keep(); g.hud.toast('Scanner on. You will hear what they hear'); } }],
        ...jobs('retail'),
      ]];
      case 'sport': return [title, [
        p.vest ? ['Soft vest', 'worn', () => { if (p.vest.hp >= 100) return g.hud.toast('Yours is as good as new'); if (this.#pay(260)) { p.vest.hp = 100; g.hud.toast('Vest made good'); } }]
          : ['Soft vest', '$420', () => { if (this.#pay(420)) { p.vest = { kind: 'soft', hp: 100 }; g.hud.toast('Vest on, under the jacket'); } }],
        me.shoes ? ['Running shoes', 'yours', () => g.hud.toast('Plenty of tread left')]
          : ['Running shoes', '$130', () => { if (this.#pay(130)) { me.shoes = true; me.fitness = Math.min(10, me.fitness + 2); g.keep(); g.hud.toast('Lighter on your feet'); } }],
        ['Energy drink', '$4', () => this.#stock('drink', 4, 'Energy drink')],
        ...jobs('retail'),
      ]];
      case 'books': return [title, [
        ...Object.entries(DEGREES).filter(([id, d]) => !me.degrees.includes(id) && (me.credits[id] || 0) < d.classes - 1).map(([id, d]) => [`${d.name} textbook, worth a class`, `$${Math.round(d.fee * 0.6)}`, () => {
          if (me.studied === g.clock.day) return g.hud.toast('One a day is all that goes in');
          if (!this.#pay(Math.round(d.fee * 0.6))) return;
          this.#do(4, 150, 'documents', () => { me.studied = g.clock.day; me.credits[id] = (me.credits[id] || 0) + 1; g.keep(); g.hud.toast(`${d.name}: ${me.credits[id]} of ${d.classes} done`); }, `Reading: ${d.name}`);
        }]),
        ['A paperback and an hour with it', '$12', () => this.#pay(12) && this.#do(3, 60, 'documents', () => { this.#feed(0, 12); g.hud.toast('Good book'); }, 'Reading')],
        ...jobs('retail'),
      ]];
      case 'read': return ['Reading chair', [['Read for an hour', '', () => this.#do(3, 60, 'documents', () => this.#feed(0, 9), 'Reading')]]];
      case 'case': return ['Under the glass', [
        ['Look', '', () => g.hud.toast('“That one is forty-two thousand, sir.”')],
        ['Smash it and grab', '⚠', () => this.#smash(place)],
      ]];
      case 'gems': return [title, [['Ask what something costs', '', () => g.hud.toast('“If you have to ask,” says the look on his face')], ...jobs('retail')]];
      case 'piano': return ['Floor piano', [['Play it with your feet', '', () => {
        [262, 294, 330, 392, 330, 294, 262, 392, 440, 523].forEach((f, i) => g.sound.tone(f, 0.18, 0.32, f, i * 0.3));
        this.#do(3.2, 5, 'laugh', () => { this.#feed(0, 5); g.hud.toast('People clapped'); }, 'Playing');
      }]]];
      case 'toys': return [title, [['Something for a kid you know', '$25', () => this.#pay(25) && g.hud.toast('Wrapped, with a bow')], ...jobs('retail')]];
      case 'show': return ['Box office', [['A seat for tonight', '$35', () => this.#pay(35) && this.#do(5, 110, 'laugh', () => { this.#feed(0, 25); g.hud.toast('What a night'); }, 'Watching the show')]]];
      case 'bar': return ['Bar', [eat('Burger off the bar menu', 14, 40, 0, 'burger', 'The burger, when you get a second.'), eat('Cola', 4, 4, 6, 'soda', 'Just a cola.')]];
      case 'deli': return [title, [eat('Pastrami on rye', 24, 80, 6, 'sandwich', 'Pastrami on rye. Mustard.'), eat('Frankfurter, all beef', 7, 30, 4, 'hotdog', 'A frank, kraut and mustard.'), eat('Coffee, regular', 2, 3, 16, 'delicup', 'Coffee, regular.'), ...jobs('kitchen')]];
      case 'pizza': return [title, [eat('A slice, pepperoni', 4, 30, 0, 'pizza', 'Pepperoni slice, to go.'), eat('Cola', 2, 4, 6, 'soda', 'And a cola.'), ...jobs('kitchen')]];
      case 'sweets': return [title, [eat('Iced doughnut, sprinkles', 5, 14, 14, 'doughnut', 'One with the sprinkles.'), ...jobs('kitchen')]];
      case 'groceries': return [title, [
        ['Groceries for the week, sent home', '$48', () => { if (this.#pay(48)) { me.meals += 8; g.hud.toast(`${me.meals} meals at home`); } }],
        ['Snack', '$6', () => this.#stock('food', 6, 'Snack')],
      ]];
      default: return [title, [eat('Chicken wrap', 13, 55, 6, 'wrap', 'Whatever is good today.'), eat('Tacos', 9, 30, 4, 'taco', 'Let me get a taco.'), eat('Coffee', 3, 3, 18, 'coffee', 'Large coffee.'), ...jobs('kitchen')]];
    }
  }

  // glass everywhere, an alarm, and a few seconds' head start
  #smash(place) {
    const g = this.game, room = this.room;
    if (room.robbed) return g.hud.toast('Nothing left but glass');
    room.robbed = true;
    this.#close();
    const rich = room.type === 'gems';
    g.sound.burst?.(0.5, 0.35, 6000, 1800, 'highpass');
    g.earn(Math.round((rich ? 2600 : 1100) + Math.random() * (rich ? 2400 : 900)), `Jewellery, ${place.name}`);
    g.police.offence('robbery', { victim: g.crowd.peds.find((q) => q.alive && q.post && q.role !== 'security') });
    g.police.alarm('robbery', { at: new THREE.Vector3(this.inside.door.x, g.player.pos.y, this.inside.door.z), delay: 9, words: 'The alarm is ringing. Get out' });
    for (const q of g.crowd.peds) if (q.post && !q.brain && q.role !== 'security') { q.post = null; q.state = 'flee'; q.timer = 12; q.threat.copy(g.player.pos); }
  }

  // drawers in a home that is not his
  #rob() {
    const g = this.game;
    if (this.room.robbed) return g.hud.toast('Nothing left worth taking');
    this.room.robbed = true;
    const flat = this.inside.door.flat;
    if (flat) return g.hud.toast('This one is to let. Ask at the rental desk');
    g.earn(Math.round(20 + Math.random() * 180), 'Taken from the drawer');
    if (this.owner?.alive) {
      g.police.offence('robbery', { victim: this.owner });
      g.hud.toast('“Hey! I’m calling the police!”');
    } else if (Math.random() < 0.35) {
      // nobody in, but the walls are thin: an address and no description
      g.police.alarm('robbery', { at: new THREE.Vector3(this.inside.door.x, g.player.pos.y, this.inside.door.z), delay: 8, words: 'A neighbour heard you' });
    }
  }

  // ---- things that take time ----

  // `seconds` of watching it, `minutes` of the city's time
  #do(seconds, minutes, clip, done, words = '') {
    this.#close();
    this.busy = { left: seconds, all: seconds, minutes, clip, done, words };
    this.game.keys.clear();
  }

  #shift(job, pay, before) {
    const g = this.game, me = this.life, { hour, workday } = g.clock;
    if (job.degree && !me.degrees.includes(job.degree)) return g.hud.toast(`Study ${DEGREES[job.degree].name} at the college first`);
    if (hour < 5.5 || hour > 15) return g.hud.toast('Shifts start between 6 and 3');
    if (!workday && job.degree) return g.hud.toast('Closed for the weekend');
    if (me.energy < 25) return g.hud.toast('Too tired to work. Get some sleep');
    before?.();
    this.#do(6, 480, job.clip, () => {
      const before = Math.floor((me.shifts[job.id] || 0) / 5);
      me.shifts[job.id] = (me.shifts[job.id] || 0) + 1;
      me.energy = Math.max(0, me.energy - 30);
      me.food = Math.max(0, me.food - 12);
      g.earn(pay, `${job.title} shift`);
      if (Math.floor(me.shifts[job.id] / 5) > before) g.hud.banner('PROMOTED', `${job.title}: pay up 15%`, '#4ade80', 3);
      g.keep();
    }, `Working: ${job.title}`);
  }

  #class(id, d) {
    const g = this.game, me = this.life;
    if (g.clock.hour < 7 || g.clock.hour > 19) return g.hud.toast('Classes run from 7 to 7');
    if (me.energy < 15) return g.hud.toast('You would sleep through it');
    if (!this.#pay(d.fee)) return;
    this.#do(5, 180, 'documents', () => {
      me.credits[id] = (me.credits[id] || 0) + 1;
      me.energy = Math.max(0, me.energy - 14);
      if (me.credits[id] >= d.classes) {
        me.degrees.push(id);
        g.hud.banner('GRADUATED', `${d.name} degree`, '#c084fc', 4);
        g.sound.ping();
      } else g.hud.toast(`${d.name}: ${me.credits[id]} of ${d.classes} classes done`);
      g.keep();
    }, `In class: ${d.name}`);
  }

  #workout() {
    const g = this.game, me = this.life;
    if (me.energy < 20) return g.hud.toast('Too tired to train');
    if (!this.#pay(10)) return;
    this.#do(5, 60, 'work_mid', () => {
      me.energy = Math.max(0, me.energy - 16);
      me.food = Math.max(0, me.food - 8);
      me.fitness = Math.min(10, me.fitness + 1);
      g.hud.toast(`Fitness ${me.fitness} of 10`);
      g.keep();
    }, 'Training');
  }

  // at work, in class or asleep: the clock runs on while he is at it
  working(dt) {
    const job = this.busy;
    if (!job) return false;
    if (job.run) {
      if (job.run(dt)) {
        this.busy = null;
        job.done?.();
        // back to the menu that started it, if he is still there
        const spot = this.#spot();
        if (spot && this.home.open) this.#open(spot);
      }
      return true;
    }
    const g = this.game, step = Math.min(dt, job.left);
    job.left -= step;
    g.clock.skip(job.minutes * step / job.all);
    g.hud.prompt(`${job.words}…  ${Math.round((1 - job.left / job.all) * 100)}%`);
    const person = g.player.person;
    person.play(job.clip, 0.3);
    person.tick(dt);
    if (job.left <= 0) {
      this.busy = null;
      g.hud.prompt('');
      job.done();
    }
    return true;
  }

  // ---- the car ----

  #bayUpdate(dt) {
    const g = this.game, car = g.player.car;
    for (const bay of this.bays) {
      for (const [i, brush] of bay.brushes.entries()) brush.rotation.y += dt * (this.washing > 0 ? 14 : 0) * (i ? -1 : 1);
    }
    if (this.washing > 0) {
      this.washing -= dt;
      const bay = this.bays.find((b) => b.id === 'wash');
      for (let i = 0; i < 5; i++) {
        g.fx.smoke.emit(bay.x + (Math.random() - 0.5) * 2.6, bay.y + 2.9, bay.z + (Math.random() - 0.5) * 2.6,
          { vy: -3 - Math.random() * 2, life: 0.8, size: 0.14, grow: 0.7, color: Math.random() < 0.5 ? 0xffffff : 0xbfe3f7, alpha: 0.6, gravity: -7 });
      }
      if (this.washing <= 0) { this.#clean(g.player.car); g.hud.toast('Gleaming'); }
    }
    const bay = car && car.speed < 0.6 ? this.bays.find((b) => Math.hypot(car.pos.x - b.x, car.pos.z - b.z) < 2.4) : null;
    if (bay === this.atBay) return;
    this.atBay = bay;
    if (!bay) return this.#close();
    if (bay.id === 'wash') {
      this.#show(bay.name, [['Wash and rinse', '$15', () => { if (this.washing > 0 || !this.#pay(15)) return; this.washing = 4; }]], bay);
    } else if (bay.id === 'gas') {
      this.#show(bay.name, [
        ['Coffee and a roll', '$4', () => { if (!this.#pay(4)) return; this.#feed(18, 12); g.hud.toast('That helps'); }],
        ['Groceries for the fridge', '$24', () => { if (!this.#pay(24)) return; this.life.meals += 3; g.hud.toast('Three meals in the bag'); }],
      ], bay);
    } else {
      this.#show(bay.name, [
        ['Repair everything', '$150', () => this.#repair()],
        ['Respray and parts', '', () => { this.#close(); g.openEditor(); }],
        ...this.#jobs('garage', () => g.leave()),
      ], bay);
    }
  }

  #repair() {
    const g = this.game, old = g.player.car;
    if (!old || !this.#pay(150)) return;
    const { x, z } = old.pos, yaw = old.yaw, kind = old.kind, config = { ...old.rig.config };
    g.leave();
    g.fleet.remove(old);
    const car = g.fleet.add(g.garage.make(kind, config));
    car.place(x, z, yaw, g.world);
    car.keep = true;
    g.called = car;
    this.life.dirt = 0;
    this.#fade();
    this.#close();
    this.atBay = null;
    g.hud.toast('Good as new. Get back in');
  }

  // road dirt: the paint dulls and browns with the miles until it is washed
  #paint(car) {
    const material = car?.rig.materials.plain;
    if (!material?.color) return null;
    material.userData.clean ||= { color: material.color.clone(), roughness: material.roughness };
    return material;
  }

  #clean(car) {
    this.life.dirt = 0;
    this.shownDirt = -1;
    if (car) this.#grime(car);
  }

  #grime(car) {
    const level = Math.round(this.life.dirt * 12) / 12;
    if (level === this.shownDirt && car === this.dirtyCar) return;
    this.shownDirt = level;
    this.dirtyCar = car;
    const m = this.#paint(car);
    if (!m) return;
    const { clean } = m.userData;
    m.color.copy(clean.color).lerp(new THREE.Color(0x6b5a43), level * 0.55);
    m.roughness = clean.roughness + (0.9 - clean.roughness) * level;
  }

  // ---- every step ----

  // hunger and tiredness, by the city's clock
  needs(dt) {
    const g = this.game, me = this.life, p = g.player;
    me.food = Math.max(0, me.food - dt / 14);
    me.energy = Math.max(0, me.energy - dt / 12);
    const poor = me.food < 8 || me.energy < 8;
    if (poor) p.stamina = Math.min(p.stamina, 40);
    else if (me.fitness && p.stamina < 100 && !p.winded) p.stamina = Math.min(100, p.stamina + dt * me.fitness * 0.6);
    if (p.car) {
      me.dirt = Math.min(1, me.dirt + p.car.speed * dt / 9000);
      this.#grime(p.car);
    }
  }

  update(dt) {
    const g = this.game, p = g.player;
    this.needs(dt);
    if (this.room?.run) { this.room.run.update(dt); return; }
    if (!this.room) {
      // walking away from a heist's door puts its menu away
      const at = this.menu?.at;
      if (at?.place?.heist && Math.hypot(p.pos.x - at.x, p.pos.z - at.z) > 2.5) this.#close();
      this.#bayUpdate(dt);
      let door = !p.car && !p.dead ? g.famous?.doorAt(p.pos) || this.doorNear(p.pos.x, p.pos.z) : null;
      if (g.story.inPrologue) door = null;
      const shut = door?.place?.hours && !isOpen(door.place.hours, g.clock.hour);
      const words = shut ? `${door.place.name}   ·   opens at ${clockText(door.place.hours[0])}` : door ? `E   ${door.place ? door.place.name : door.flat && door.flat.id === this.life.home ? 'Home' : 'Go inside'}` : '';
      if (words) g.hud.prompt(words);
      else if (this.prompted) g.hud.prompt('');
      this.prompted = !!words;
      return;
    }
    this.home.update(dt);
    // at the open fridge he has stepped aside from the spot, not left it
    const spot = this.home.open && this.menu && Math.hypot(p.pos.x - this.menu.at.x, p.pos.z - this.menu.at.z) < 1.4 ? this.menu.at : this.#spot();
    if (this.menu && this.menu.at !== spot) this.#close();
    const out = this.#atDoor(spot);
    g.hud.prompt(out ? 'E   Leave' : spot && !this.menu ? `E   ${spot.label}` : '');
    // someone who finds a stranger in their home has something to say
    const owner = this.owner;
    if (owner?.alive && owner.state === 'walk' && (this.warned += dt) > 1.5) {
      if (this.warned - dt <= 1.5) g.hud.toast('“Who the hell are you? Get out!”');
      if (this.warned > 9 && !this.called911) { this.called911 = true; g.police.offence('trespass', { victim: owner }); g.hud.toast('“That’s it, I’m calling it in.”'); }
    }
  }

  // the camera is not to go up through the ceiling
  contain(camera) {
    if (this.room?.run) return this.room.run.contain(camera);
    if (this.busy?.camera) return this.busy.camera(camera);
    if (this.home.open) return this.home.camera(camera);
    if (this.room) camera.position.y = Math.min(camera.position.y, (this.room.tall || CEILING) - 0.18);
  }
}

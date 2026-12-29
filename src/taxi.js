// A car with a driver. Either booked on the phone (Vrooma: a stranger's own car,
// a price named beforehand), or a yellow cab waved down in the street, with the
// meter running. Both come in to the kerb, backing into a space if there is one,
// and neither stops where nobody may. E gets in and out, Backspace skips the ride.
import * as THREE from 'three';
import { hipsOf, seatOf, seatPose } from './occupants.js';
import { FLEET, MODELS } from './cargen/index.js';
import { backIn, empty, errand, release } from './park.js';
import { ROLES } from './people.js';

const CABBIES = ['male_adult_04', 'male_adult_09', 'male_adult_12', 'female_adult_05', 'male_adult_01'];
const WAIT = 90;               // how long it sits at the kerb before giving up
const NAMES = ['Amara', 'Dev', 'Luis', 'Priya', 'Marcus', 'Ines', 'Yusuf', 'Grace', 'Tomasz', 'Kayla', 'Omar', 'Bea', 'Andre', 'Mei', 'Curtis', 'Noor'];
const of = (...classes) => Object.keys(MODELS).filter((k) => classes.includes(MODELS[k].class) && !MODELS[k].cabOnly);
// what can be booked: whose car it is, and what it costs beside the plain one
export const TIERS = [
  { id: 'go', name: 'Vrooma Go', about: 'An everyday car, up to 3 of you', rate: 1, kinds: of('saloon', 'hatchback', 'estate', 'electric saloon', 'city car') },
  { id: 'xl', name: 'Vrooma XL', about: 'Room for 6, or a sofa', rate: 1.5, kinds: of('people carrier', 'pickup', 'estate') },
  { id: 'noir', name: 'Vrooma Noir', about: 'Black car, quiet driver', rate: 2.5, kinds: of('luxury saloon', 'executive saloon'), colour: [0x08090b, 1] },
  { id: 'solo', name: 'Vrooma Solo', about: 'Nobody at the wheel', rate: 1.2, kinds: Object.keys(FLEET).filter((k) => MODELS[FLEET[k].model]?.pilotless || FLEET[k].auto) },
];
const some = (list) => list[Math.floor(Math.random() * list.length)];
const LAST = 300;              // metres of a ride he sits through: the rest goes by in a blink

export class Taxi {
  constructor(game) {
    this.game = game;
    this.now = null;
    this.eye = new THREE.Vector3();
  }

  get riding() { return this.now?.state === 'riding'; }

  // busier hours and bad weather cost more
  get surge() {
    const { clock, weather } = this.game, h = clock.hour, now = weather?.now || {};
    return Math.round((1 + ((now.rain || 0) > 0.2 || (now.snow || 0) > 0.2 ? 0.4 : 0) + (h > 22 || h < 4 ? 0.3 : (h > 7.5 && h < 9.5) || (h > 16.5 && h < 19) ? 0.25 : 0)) * 100) / 100;
  }

  fare(to, tier = TIERS[0]) {
    const at = this.game.player.at;
    return Math.round((4 + Math.hypot(to.x - at.x, to.z - at.z) * 0.019) * tier.rate * this.surge);
  }

  // ---- where a car may stop ----

  // the nearest place at a kerb: an empty space if there is one, or beside the
  // parked cars with its lights flashing. Null on an interstate, a ramp, a field
  #stop(at, reach = 130) {
    const { nav, density } = this.game;
    const edges = nav.around(at.x, at.z, reach, true).filter((e) => !e.quick && !e.ramp && !e.fast && !(e.pace > 18) && !e.air);
    let best = null, near = 1e9;
    for (const edge of edges) for (const s of density?.curbs.get(edge) || []) {
      if (!empty(s)) continue;
      const d = Math.hypot(s.x - at.x, s.z - at.z);
      // not at the very end of a block, where there is no pulling past it, nor where something else has been left
      if (d >= near || d > 70 || (s.face > 0 ? edge.len - s.s : s.s) < 15 || (edge.oneway && s.face < 0) || !this.#clear(s)) continue;
      near = d;
      best = { edge, slot: s };
    }
    if (best) {
      const { slot, edge } = best, right = slot.side * slot.face, s = slot.face > 0 ? slot.s : edge.len - slot.s;
      return { edge, dir: slot.face, s, right, slot, lateral: right * (slot.kerb - 1.2), x: slot.x, z: slot.z, yaw: slot.yaw };
    }
    for (const edge of edges) {
      const q = nav.nearest(at.x, at.z, (e) => e === edge);
      if (!q) continue;
      const d = Math.hypot(q.x - at.x, q.z - at.z);
      if (d < near) { near = d; best = { edge, q }; }
    }
    if (!best) return null;
    const { edge, q } = best, side = (at.x - q.x) * -q.fz + (at.z - q.z) * q.fx >= 0 ? 1 : -1, dir = edge.oneway ? 1 : side;
    return this.#beside(edge, dir, dir > 0 ? q.s : edge.len - q.s, side * dir);
  }

  // is nothing standing in a space that the kerb does not know of
  #clear(s, mine = null) { return !this.game.fleet.cars.some((c) => c !== mine && Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < c.halfL + 1.6 && c.speed < 1); }

  // up against the kerb, or against whoever is parked along it
  #beside(edge, dir, s, right, halfW = 0.95) {
    const { nav, density } = this.game, room = nav.sides(edge), side = right * dir, kerb = side > 0 ? room.right : room.left;
    s = Math.max(9, Math.min(edge.len - 13, s));
    const parked = (density?.curbs.get(edge) || []).some((o) => o.side === side && !empty(o) && Math.abs((dir > 0 ? o.s : edge.len - o.s) - s) < 5.5);
    const lateral = right * Math.max(1.4, kerb - halfW - (parked ? 2.75 : 0.35)), p = nav.point(edge, dir, s, lateral);
    return { edge, dir, s, right, slot: null, lateral, x: p.x, z: p.z, yaw: Math.atan2(p.fx, p.fz) };
  }

  // why one cannot be had just now, or nothing
  refusal() {
    const g = this.game;
    if (this.now) return 'Your cab is already booked';
    if (g.police.level) return 'No driver will stop with the police after you';
    if (g.story.inPrologue) return 'Teo is driving tonight';
    if (g.player.car || g.town.room || g.ops.job || g.story.busy || g.jobs.job) return 'Not from here, not now';
    const { at } = g.player, lane = g.nav.nearest(at.x, at.z, (e) => e.drive);
    if (lane && (lane.edge.quick || lane.edge.ramp) && Math.hypot(lane.x - at.x, lane.z - at.z) < lane.edge.width / 2 + 14) return 'No pickups on the highway. Get to a street first';
    if (at.y > g.world.heightAt(at.x, at.z) + 2.6) return 'Come down to the street first';
    if (!this.#stop(at)) return 'No street a car can stop on near here. Walk to a road';
    return '';
  }

  call(to, tier = TIERS[0]) {
    const g = this.game, at = g.player.at;
    const why = this.refusal();
    if (why) { g.hud.toast(why); return false; }
    const fare = this.fare(to, tier);
    if (g.money < fare) { g.hud.toast(`That ride is $${fare}. You do not have it`); return false; }
    if (!this.#stop(to, 400)) { g.hud.toast('No car may stop there. Pick a street nearby'); return false; }
    if (g.nav.route(at, to, undefined, { legal: true }).lost) { g.hud.toast('No way there yet. Try again in a moment'); return false; }
    this.now = { car: null, to, fare, tier, state: 'finding', t: 0, look: 1.8 + Math.random() * 2, who: some(NAMES), stars: (4.6 + Math.random() * 0.4).toFixed(2) };
    g.hud.toast('Finding you a driver');
    return true;
  }

  // somebody has taken it: their car, from round the corner
  #found(n) {
    const g = this.game, stop = this.#stop(g.player.at), from = stop && this.#start(stop);
    if (!from) { this.now = null; g.hud.toast('Nobody is free just now. Try again, or nearer a street'); return; }
    const car = g.fleet.add(g.garage.make(some(n.tier.kinds), n.tier.colour));
    car.keep = car.taken = true;
    car.riders = car.auto ? [] : [{ seat: 'driver', name: some(ROLES.civilian), tint: null, person: null, stays: true }];
    car.place(from.x, from.z, from.yaw, g.world);
    if (stop.slot) stop.slot.busy = true; else stop.lateral = this.#beside(stop.edge, stop.dir, stop.s, stop.right, car.halfW).lateral;
    Object.assign(n, { car, stop, state: 'coming', t: 0, drive: errand(g, car, stop, { top: 12 }) });
    if (n.drive.lost) { this.cancel(); g.hud.toast('Nobody is free just now. Try again, or nearer a street'); return; }
    car.pace = 6;
    const far = Math.round(Math.hypot(stop.x - g.player.at.x, stop.z - g.player.at.z));
    g.hud.toast(`${car.auto ? 'Your car' : n.who} is on the way: ${this.looks(car)}${far > 25 ? `. Pickup ${far} m from you, marked on the map` : ''}`);
  }

  // what to look out for
  looks(car) { const m = MODELS[FLEET[car.kind]?.model || car.kind]; return `${m?.name || 'a car'}`.replace(/\b\w/g, (c) => c.toUpperCase()); }

  // ---- waving one down ----

  // an empty yellow cab coming his way, near enough to see his arm
  passing() {
    const g = this.game, p = g.player, at = p.at;
    if (this.now || p.car || p.dead || p.parkour?.busy || g.town.room || g.ops.job || g.story.busy || g.police.level) return null;
    let best = null, near = 46;
    for (const car of g.fleet.cars) {
      if (car.type !== 'traffic' || !FLEET[car.kind]?.cab || car.auto || car.berth || car.damage > 25 || !car.edge || car.edge.quick || car.edge.ramp) continue;
      if ((car.riders || []).some((r) => r.seat !== 'driver')) continue;
      const dx = at.x - car.pos.x, dz = at.z - car.pos.z, d = Math.hypot(dx, dz), ahead = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw), across = Math.abs(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw));
      if (d < near && ahead > -6 && across < 16) { near = d; best = car; }
    }
    return best;
  }

  hail() {
    const g = this.game, p = g.player, car = this.passing();
    if (!car) return false;
    p.hailing = 2;
    p.yaw = Math.atan2(car.pos.x - p.pos.x, car.pos.z - p.pos.z);
    // in to the side a little beyond him, or beside whatever is parked there
    const { edge, dir } = car, q = g.nav.nearest(p.at.x, p.at.z, (e) => e === edge), side = q && (p.at.x - q.x) * -q.fz + (p.at.z - q.z) * q.fx >= 0 ? 1 : -1;
    const right = edge.oneway ? side * dir : 1, s = Math.max(car.s + 10, (dir > 0 ? q.s : edge.len - q.s) + 3), stop = this.#beside(edge, dir, s, right, car.halfW);
    if (stop.s < car.s + 6) return false;                      // too late, he has gone by
    car.keep = car.taken = true;
    const pace = car.pace;
    this.now = { car, to: null, fare: 0, meter: true, state: 'coming', t: 0, stop, drive: errand(g, car, stop, { top: 9 }) };
    car.pace = pace;
    g.sound.sample(g.sound.step, 0.01);
    return true;
  }

  // a lane some way off, where he is not looking if one can be found
  #start(kerb) {
    const g = this.game, { nav } = g, look = g.camera.getWorldDirection(new THREE.Vector3());
    const edges = nav.around(kerb.x, kerb.z, 190, true).filter((e) => !e.quick && !e.ramp && e.len > 25);
    const spots = [];
    for (let i = 0; i < 70 && edges.length; i++) {
      const edge = edges[Math.floor(Math.random() * edges.length)], dir = edge.oneway || Math.random() < 0.5 ? 1 : -1;
      const p = nav.point(edge, dir, 6 + Math.random() * (edge.len - 20), nav.laneAt(edge, nav.lanes(edge) - 1), {});
      const dx = p.x - kerb.x, dz = p.z - kerb.z, d = Math.hypot(dx, dz);
      if (d < 60 || d > 200 || !g.fleet.free(p.x, p.z, 7)) continue;
      const yaw = Math.atan2(p.fx, p.fz), seen = (dx * look.x + dz * look.z) / d;
      spots.push({ x: p.x, z: p.z, yaw, dir, bad: (d < 130 && seen > 0.2 ? 200 : 0) + Math.abs(d - 100) });
    }
    // the shortest way there, of the few that will not be seen to appear
    let best = null, least = 1e9;
    for (const s of spots.sort((a, b) => a.bad - b.bad).slice(0, 8)) {
      const route = nav.route(s, kerb, (e) => e.drive, { legal: true, yaw: s.yaw, turn: 2500, arrive: kerb.dir });
      if (route.lost) continue;
      let long = s.bad, x = s.x, z = s.z;
      for (const [bx, bz] of route) { long += Math.hypot(bx - x, bz - z); x = bx; z = bz; }
      if (long < least) { least = long; best = s; }
    }
    return best;
  }

  // E: in while it waits, out while it drives
  use() {
    const n = this.now;
    if (!n) return false;
    if (n.state === 'riding') { this.#out(false); return true; }
    if (!n.car || n.state !== 'waiting' || this.game.player.car || this.game.player.at.distanceTo(n.car.pos) > n.car.halfL + 2.2) return false;
    this.#in();
    return true;
  }

  #in() {
    const g = this.game, p = g.player, n = this.now, person = p.person;
    n.state = 'riding';
    n.ridden = 0;
    if (n.stop?.slot) n.stop.slot.busy = false;
    n.car.blink = 0;
    if (n.to) { this.#drive(n); n.hop = 0; }
    else { n.car.type = 'script'; n.car.ai = () => { n.car.pace = 0; n.car.vel.set(0, 0); }; n.drive = { done: false, end: n.car.pos }; }
    n.car.openDoor?.();
    p.riding = n.car;
    n.car.rig.body.add(person.root);
    person.halt();
    person.play('idle', 0);
    this.eye.copy(g.camera.position);
    if (!n.to) { g.hud.toast('“Where to?”'); if (!g.phone.open) g.phone.toggle(); g.phone.go('where'); return; }
    g.hud.toast(n.car.auto ? `Doors closing. Next stop: ${n.to.name}.   E gets out, Backspace skips` : `“${n.to.name}. You got it.”   E gets out, Backspace skips`);
  }

  #drive(n) {
    const g = this.game, stop = this.#stop(n.to, 400);
    // set down beside the parked cars, not among them
    n.stop = stop ? this.#beside(stop.edge, stop.dir, stop.s, stop.right, n.car.halfW) : null;
    n.drive = n.stop ? errand(g, n.car, n.stop, { top: 13 }) : { lost: true, done: false, end: n.to, route: [[n.to.x, n.to.z]] };
    n.route = n.drive.route;
  }

  // a different place, named from the back seat or before it gets there
  redirect(to) {
    const g = this.game, n = this.now;
    if (!n) return false;
    if (!this.#stop(to, 400)) { g.hud.toast('No car may stop there. Pick a street nearby'); return false; }
    const fare = (n.meter ? Math.round(3.5 + Math.hypot(to.x - g.player.at.x, to.z - g.player.at.z) * 0.021) : this.fare(to, n.tier)) + (n.state === 'riding' ? Math.round((n.ridden || 0) * 0.02) : 0), first = !n.to;
    if (g.money < fare) { g.hud.toast(`The fare is $${fare}. You do not have it`); return false; }
    if (g.nav.route(n.car.pos, to, undefined, { legal: true }).lost) { g.hud.toast('No way there yet. Try again in a moment'); return false; }
    n.to = to;
    n.fare = fare;
    if (n.state === 'riding') {
      this.#drive(n);
      this.#light(n);
      n.hop = 0;                    // and if that is a long way off, jump again
    }
    g.hud.toast(first ? `“${to.name}? Sure.” About $${fare} on the meter` : `Now going to ${to.name}: $${fare}`);
    return true;
  }

  // most of a long ride is not sat through: it is seen to pull away, the screen
  // goes dark, and they are nearly there
  #hop(n, dt) {
    if (n.hop == null) return;
    const was = n.hop, fade = document.getElementById('fade');
    n.hop += dt;
    if (was < 1.6 && n.hop >= 1.6) {
      this.#drive(n);                // the way from where it has got to
      if (this.#length(n) <= LAST * 2) { n.hop = null; return; }   // not worth it for a short way
      fade.style.transition = 'opacity .4s';
      fade.style.opacity = '1';
    }
    if (was < 2.1 && n.hop >= 2.1) this.#jump(n);
    // held dark a moment longer, while the streets there are put up
    if (n.hop >= 3.2) { this.#light(n); n.hop = null; }
  }

  #light(n) {
    if (n.hop == null || n.hop < 1.6) return;
    const fade = document.getElementById('fade');
    fade.style.transition = 'opacity .6s';
    fade.style.opacity = '0';
  }

  #length(n) {
    let long = 0, x = n.car.pos.x, z = n.car.pos.z;
    for (const [bx, bz] of n.route) { long += Math.hypot(bx - x, bz - z); x = bx; z = bz; }
    return long;
  }

  // set down on the route, LAST metres short of the end of it
  #jump(n) {
    const g = this.game, car = n.car, way = [[car.pos.x, car.pos.z], ...n.route], skipped = this.#length(n) - LAST;
    let left = LAST, i = way.length - 1, long = 0;
    for (; i > 0; i--) {
      long = Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]);
      if (long >= left) break;
      left -= long;
    }
    if (i < 1) return;
    const [ax, az] = way[i - 1], [bx, bz] = way[i];
    const fx = (bx - ax) / long, fz = (bz - az) / long, x = bx - fx * left, z = bz - fz * left;
    // nothing is left standing where it comes out
    for (const other of [...g.fleet.cars]) {
      if (other !== car && other.type === 'traffic' && !other.keep && Math.hypot(other.pos.x - x, other.pos.z - z) < 16) g.fleet.remove(other);
    }
    // on the right of the street, where it drives
    car.place(x - fz * 2, z + fx * 2, Math.atan2(fx, fz), g.world);
    car.type = 'script';
    this.#drive(n);
    car.pace = 7;
    n.ridden += skipped;              // the meter ran all the way
    g.world.buildings.prime(car.pos);
    g.clock.skip(skipped / 400);
    g.player.pos.copy(car.pos);
  }

  // sent away before he has got in
  dismiss() {
    if (!this.now || this.riding) return;
    if (this.now.car) this.#leave(); else this.now = null;
    this.game.hud.toast('Ride cancelled');
  }

  skip() {
    const n = this.now;
    if (n?.state !== 'riding' || n.skip != null || !n.to) return false;
    n.skip = 0.5;
    n.hop = null;
    const fade = document.getElementById('fade');
    fade.style.transition = 'opacity .3s';
    fade.style.opacity = '1';
    return true;
  }

  #out(arrived) {
    const g = this.game, p = g.player, n = this.now, car = n.car;
    this.#light(n);
    g.boarding.unseat();
    p.riding = null;
    const back = car.rig.t.seats.rearZ != null, out = g.occupants.beside(car, back ? 'rear1' : 'passenger', 0.8);
    p.pos.set(out.x, g.world.floorAt(out.x, out.z), out.z);
    p.person.root.position.copy(p.pos);
    p.eyeY = null;
    car.swing(back ? 'door3' : 'door1', 1, 0.8);
    // the meter is paid for as far as he went
    const fare = !n.to ? 0 : arrived ? n.fare : Math.min(n.fare, 3 + Math.round(n.ridden * 0.02));
    if (fare) g.earn(-fare, n.meter ? 'Cab' : 'Vrooma');
    if (!n.to) g.hud.toast('“Changed your mind? Fine.”');
    else if (!arrived) g.hud.toast(car.auto ? `Trip ended early: $${fare}` : '“Here? Your money.”');
    else { g.hud.toast(`${n.to.name}. $${fare}`); if (!n.meter && !car.auto) this.rate = { who: n.who, fare }; }
    this.#leave();
  }

  // and it goes about its business
  #leave() {
    const g = this.game, n = this.now;
    this.now = null;
    if (n.stop?.slot) n.stop.slot.busy = false;
    const { car } = n;
    car.blink = 0;
    release(g, car);
    car.keep = false;
    car.taken = false;
  }

  // gone without him: he was arrested, shot, or went indoors
  cancel() {
    const n = this.now;
    if (!n) return;
    if (n.state === 'riding') { this.#light(n); this.game.boarding.unseat(); this.game.player.riding = null; }
    this.now = null;
    if (n.stop?.slot) n.stop.slot.busy = false;
    if (n.car) this.game.fleet.remove(n.car);
  }

  update(dt) {
    const n = this.now;
    if (!n) return;
    const g = this.game, p = g.player;
    if (n.state === 'finding') {
      n.t += dt;
      if (p.dead || g.capture.active || g.town.room || p.car) this.now = null;
      else if (n.t > n.look) this.#found(n);
      return;
    }
    if (p.dead || g.capture.active || g.town.room || n.car.type === 'wreck' || !g.fleet.cars.includes(n.car)) { this.cancel(); return; }
    n.t += dt;
    n.drive?.tick?.(dt);
    if (n.state === 'coming' && (n.drive.done || n.drive.lost || n.t > 100)) {
      // let off the last of the way if he cannot get through
      if (!n.drive.done) { n.car.place(n.stop.x, n.stop.z, n.stop.yaw, g.world); n.car.plan = n.car.berth = null; n.car.type = 'script'; this.#here(n); return; }
      // somebody else got there first: he waits beside it
      if (n.stop.slot && !this.#clear(n.stop.slot, n.car)) { n.stop.slot.busy = false; n.stop = { ...n.stop, slot: null, x: n.car.pos.x, z: n.car.pos.z }; }
      n.t = 0;
      if (n.stop.slot) { n.state = 'parking'; n.drive = backIn(g, n.car, n.stop, n.stop.right); }
      else this.#here(n);
    } else if (n.state === 'parking') {
      if (n.drive.done || n.t > 25) this.#here(n);
    } else if (n.state === 'waiting') {
      if (n.t > WAIT) { g.hud.toast(n.meter ? 'The cab drives off' : 'Your driver gave up waiting'); this.#leave(); }
    } else if (n.state === 'riding') {
      const car = n.car, person = p.person, root = person.root, seat = seatOf(car, car.rig.t.seats.rearZ != null ? 'rear1' : 'passenger');
      root.position.set(seat.x, seat.y - hipsOf(person), seat.z);
      root.rotation.set(0, 0, 0);
      root.visible = true;
      person.tick(dt);
      seatPose(person, car, seat);
      p.pos.copy(car.pos);
      p.yaw = car.yaw;
      n.ridden += car.speed * dt;
      this.#hop(n, dt);
      if (n.skip != null && (n.skip -= dt) <= 0) {
        const end = n.drive.end;
        const far = Math.hypot(end.x - car.pos.x, end.z - car.pos.z);
        car.place(end.x, end.z, n.stop?.yaw ?? car.yaw, g.world);
        g.world.buildings.prime(car.pos);
        g.clock.skip(far / 400);
        const fade = document.getElementById('fade');
        fade.style.transition = 'opacity .6s';
        fade.style.opacity = '0';
        p.pos.copy(car.pos);
        this.#out(true);
      } else if (n.drive.done) this.#out(true);
    }
  }

  // at the kerb, with the flashers going if it is not in a space
  #here(n) {
    const g = this.game, { car } = n;
    n.state = 'waiting';
    n.t = 0;
    car.ai = () => { car.pace = 0; car.vel.set(0, 0); car.blink = n.stop.slot ? 0 : 3; };
    if (n.meter) { g.hud.toast('A cab pulls over. E to get in'); return; }
    g.sound.tone(380, 0.25, 0.2, 380);
    g.hud.toast(`${car.auto ? 'Your car' : n.who} is here. E beside the car`);
  }

  // from off one shoulder of the car
  frame(camera) {
    const n = this.now;
    if (n?.state !== 'riding') return;
    const car = n.car, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const want = new THREE.Vector3(car.pos.x - fx * 6.5 - fz * 1.6, car.pos.y + 2.6, car.pos.z - fz * 6.5 + fx * 1.6);
    if (this.eye.distanceTo(want) > 14) this.eye.copy(want);
    else this.eye.lerp(want, 0.09);
    camera.position.copy(this.eye);
    camera.lookAt(car.pos.x + fx * 3, car.pos.y + 1.1, car.pos.z + fz * 3);
    this.game.player.camYaw = car.yaw;
  }
}

// The cab he calls on the phone: a yellow one that drives to where he is,
// waits at the kerb, and takes him where he said. E gets in and out,
// Backspace skips to the other end.
import * as THREE from 'three';
import { cruise } from './laststop.js';
import { hipsOf, seatOf, seatPose } from './occupants.js';

const WAIT = 90;               // how long it sits at the kerb before giving up
const LAST = 300;              // metres of a ride he sits through: the rest goes by in a blink

export class Taxi {
  constructor(game) {
    this.game = game;
    this.now = null;
    this.eye = new THREE.Vector3();
  }

  get riding() { return this.now?.state === 'riding'; }

  fare(to) {
    const at = this.game.player.at;
    return Math.round(3 + Math.hypot(to.x - at.x, to.z - at.z) * 0.02);
  }

  // why one cannot be had just now, or nothing
  refusal() {
    const g = this.game;
    if (this.now) return 'Your cab is already booked';
    if (g.police.level) return 'No driver will stop with the police after you';
    if (g.story.inPrologue) return 'Teo is driving tonight';
    if (g.player.car || g.town.room || g.ops.job || g.story.busy || g.jobs.job) return 'Not from here, not now';
    return '';
  }

  call(to) {
    const g = this.game, at = g.player.at;
    const why = this.refusal();
    if (why) { g.hud.toast(why); return false; }
    const fare = this.fare(to);
    if (g.money < fare) { g.hud.toast(`The fare is $${fare}. You do not have it`); return false; }
    const lane = g.nav.nearest(at.x, at.z, (e) => e.drive);
    if (!lane) return false;
    if (g.nav.route(at, to, undefined, { legal: true }).lost) { g.hud.toast('No way there yet. Try again in a moment'); return false; }
    // the side of the road he is on
    const side = (at.x - lane.x) * -lane.fz + (at.z - lane.z) * lane.fx >= 0 ? 1 : -1;
    const kerb = g.nav.point(lane.edge, 1, lane.s, side * (lane.edge.width / 2 - 1.3));
    const from = this.#start(kerb);
    if (!from) { g.hud.toast('No cabs about. Try nearer a road'); return false; }
    const car = g.fleet.add(g.garage.make('taxi', { paint_color: 'yellow' }));
    car.keep = true;
    car.taken = true;
    car.riders = [{ seat: 'driver', name: 'male_adult_04', tint: null, person: null, stays: true }];
    const route = g.nav.route(from, kerb, undefined, { legal: true });
    route.push([kerb.x, kerb.z]);
    const next = route.find((q) => Math.hypot(q[0] - from.x, q[1] - from.z) > 4) || [kerb.x, kerb.z];
    car.place(from.x, from.z, Math.atan2(next[0] - from.x, next[1] - from.z), g.world);
    this.now = { car, to, fare, state: 'coming', drive: cruise(g, car, route, { top: 12, side: 0.5 }), t: 0 };
    g.hud.toast(`Cab booked to ${to.name}: $${fare}. It is on its way`);
    return true;
  }

  // a lane some way off, where he is not looking if one can be found
  #start(kerb) {
    const g = this.game, look = g.camera.getWorldDirection(new THREE.Vector3());
    const edges = g.nav.around(kerb.x, kerb.z, 130, true);
    let best = null, score = -1e9;
    for (let i = 0; i < 60 && edges.length; i++) {
      const edge = edges[Math.floor(Math.random() * edges.length)];
      const p = g.nav.point(edge, 1, Math.random() * edge.len, 0);
      const dx = p.x - kerb.x, dz = p.z - kerb.z, d = Math.hypot(dx, dz);
      if (d < 55 || d > 140) continue;
      const behind = -(dx * look.x + dz * look.z) / d;
      const value = behind - Math.abs(d - 85) / 90;
      if (value > score) { score = value; best = { x: p.x, z: p.z }; }
    }
    return best;
  }

  // E: in while it waits, out while it drives
  use() {
    const n = this.now;
    if (!n) return false;
    if (n.state === 'riding') { this.#out(false); return true; }
    if (n.state !== 'waiting' || this.game.player.car || this.game.player.at.distanceTo(n.car.pos) > n.car.halfL + 2.2) return false;
    this.#in();
    return true;
  }

  #in() {
    const g = this.game, p = g.player, n = this.now, person = p.person;
    this.#drive(n);
    n.state = 'riding';
    n.ridden = 0;
    n.hop = 0;
    n.car.openDoor?.();
    p.riding = n.car;
    n.car.rig.body.add(person.root);
    person.halt();
    person.play('idle', 0);
    this.eye.copy(g.camera.position);
    g.hud.toast(`“${n.to.name}. You got it.”   E gets out, Backspace skips`);
  }

  #drive(n) {
    const g = this.game;
    const lane = g.nav.nearest(n.to.x, n.to.z, (e) => e.drive || e.service);
    const kerb = lane ? g.nav.point(lane.edge, 1, lane.s, 0) : n.to;
    const route = g.nav.route(n.car.pos, kerb, undefined, { legal: true, yaw: n.car.yaw });
    route.push([kerb.x, kerb.z]);
    n.route = route;
    n.drive = cruise(g, n.car, route, { top: 12.5, side: 2 });
  }

  // a different place, named from the back seat or before it gets there
  redirect(to) {
    const g = this.game, n = this.now;
    if (!n) return false;
    const fare = this.fare(to) + (n.state === 'riding' ? Math.round(n.ridden * 0.02) : 0);
    if (g.money < fare) { g.hud.toast(`The fare is $${fare}. You do not have it`); return false; }
    if (g.nav.route(n.car.pos, to, undefined, { legal: true }).lost) { g.hud.toast('No way there yet. Try again in a moment'); return false; }
    n.to = to;
    n.fare = fare;
    if (n.state === 'riding') {
      this.#drive(n);
      this.#light(n);
      n.hop = 0;                    // and if that is a long way off, jump again
    }
    g.hud.toast(`Now going to ${to.name}: $${fare}`);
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
    n.route = [[x, z], ...way.slice(i)];
    n.drive = cruise(g, car, n.route, { top: 12.5, side: 2 });
    n.ridden += skipped;              // the meter ran all the way
    g.world.buildings.prime(car.pos);
    g.clock.skip(skipped / 400);
    g.player.pos.copy(car.pos);
  }

  // sent away before he has got in
  dismiss() {
    if (!this.now || this.riding) return;
    this.#leave();
    this.game.hud.toast('Cab cancelled');
  }

  skip() {
    const n = this.now;
    if (n?.state !== 'riding' || n.skip != null) return false;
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
    const out = g.occupants.beside(car, 'rear1', 0.8);
    p.pos.set(out.x, g.world.floorAt(out.x, out.z), out.z);
    p.person.root.position.copy(p.pos);
    p.eyeY = null;
    car.swing('door3', 1, 0.8);
    // the meter is paid for as far as he went
    const fare = arrived ? n.fare : Math.min(n.fare, 3 + Math.round(n.ridden * 0.02));
    g.earn(-fare, 'Cab');
    if (!arrived) g.hud.toast('“Here? Your money.”');
    else g.hud.toast(`${n.to.name}. $${fare}`);
    this.#leave();
  }

  // and it goes about its business
  #leave() {
    const g = this.game, n = this.now;
    this.now = null;
    const { car } = n;
    const lane = g.nav.nearest(car.pos.x, car.pos.z, (e) => e.drive);
    if (lane) {
      const s = (Math.sin(car.yaw) * lane.fx + Math.cos(car.yaw) * lane.fz >= 0 ? 1 : -1);
      const off = { x: car.pos.x + lane.fx * s * 120, z: car.pos.z + lane.fz * s * 120 };
      cruise(g, car, g.nav.route(car.pos, off, undefined, { legal: true, yaw: car.yaw }), { top: 10, side: 2 });
    }
    car.keep = false;
    car.taken = false;
  }

  // gone without him: he was arrested, shot, or went indoors
  cancel() {
    const n = this.now;
    if (!n) return;
    if (n.state === 'riding') { this.#light(n); this.game.boarding.unseat(); this.game.player.riding = null; }
    this.now = null;
    this.game.fleet.remove(n.car);
  }

  update(dt) {
    const n = this.now;
    if (!n) return;
    const g = this.game, p = g.player;
    if (p.dead || g.capture.active || g.town.room || n.car.type === 'wreck' || !g.fleet.cars.includes(n.car)) { this.cancel(); return; }
    n.t += dt;
    if (n.state === 'coming' && (n.drive.done || n.t > 45)) {
      n.state = 'waiting';
      n.t = 0;
      // a driver who cannot get through is let off the last of it
      if (!n.drive.done) n.car.place(n.drive.end.x, n.drive.end.z, n.car.yaw, g.world);
      n.car.ai = () => { n.car.pace = 0; n.car.vel.set(0, 0); };
      g.sound.tone(380, 0.25, 0.2, 380);
      g.hud.toast('Your cab is here. E beside it');
    } else if (n.state === 'waiting') {
      if (n.t > WAIT) { g.hud.toast('Your cab gave up waiting'); this.#leave(); }
    } else if (n.state === 'riding') {
      const car = n.car, person = p.person, root = person.root, seat = seatOf(car, 'rear1');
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
        const route = n.route, before = route[route.length - 2] || route[0], end = n.drive.end;
        const far = Math.hypot(end.x - car.pos.x, end.z - car.pos.z);
        car.place(end.x, end.z, Math.atan2(end.x - before[0], end.z - before[1]), g.world);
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

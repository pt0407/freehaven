// Getting in and out: walk round to the door, pull it open, haul out whoever
// is there, drop into the seat. And out again, stepping or tumbling.
import { carWords } from './police.js';
import * as THREE from 'three';
import { hipsOf, seatOf, seatPose } from './occupants.js';
import { GetUp, Ragdoll } from './ragdoll.js';
import { damp, wrap } from './util.js';

const smooth = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const v = new THREE.Vector3(), way = new THREE.Vector3();

export class Boarding {
  constructor(game) {
    this.game = game;
    this.act = null;
  }

  get busy() { return !!this.act; }

  // a point in the car's frame, in the world
  #world(car, x, z) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
    const wx = car.pos.x + x * c + z * s, wz = car.pos.z - x * s + z * c;
    return new THREE.Vector3(wx, this.game.world.floorAt(wx, wz), wz);
  }

  #blocked(car, side) {
    const p = this.#world(car, side * (car.halfW + 0.6), car.rig.t.seats.z);
    return this.game.world.inBuilding(p.x, p.z, 0.2);
  }

  enter(car) {
    const p = this.game.player;
    if (this.act || p.dead || car.type === 'wreck') return;
    if (car.pilotless) { this.game.hud.toast('No wheel and no pedals in there. Call one on the phone to ride in it'); return; }
    // lying on its side: heave it back over
    if (Math.abs(car.tip.a) > 0.6) {
      car.tip.v = -Math.sign(car.tip.a) * 6;
      this.game.sound.sample(this.game.sound.crashed, 0.3, 0.7);
      return;
    }
    this.game.doing.clear();
    const l = car.local(p.pos.x, p.pos.z);
    let side = l.x >= 0 ? 1 : -1;
    // with a friend in the passenger seat, he goes to the wheel's door
    const friend = car.riders?.some((r) => r.stays);
    if (friend) side = 1;
    if (this.#blocked(car, side)) side = -side;
    const out = side * (car.halfW + 0.45), z = car.rig.t.seats.z - 0.25;
    const path = [];
    // from the nose or the tail, go round the corner first
    if (Math.abs(l.x) < car.halfW && Math.abs(l.z) > car.halfL * 0.7) path.push([side * (car.halfW + 0.6), Math.sign(l.z) * (car.halfL + 0.45)]);
    if (friend && l.x < 0) path.push([-(car.halfW + 0.6), car.halfL + 0.55], [car.halfW + 0.6, car.halfL + 0.55]);
    path.push([out, z]);
    this.game.occupants.assign(car);
    this.act = { kind: 'enter', car, side, path, phase: 'walk', t: 0, was: car.type };
    car.type = 'held';
    car.vel.set(0, 0);
    car.ai = null;
    car.keep = true;
    p.vel.set(0, 0, 0);
  }

  exit() {
    const p = this.game.player, car = p.car;
    if (this.act || !car || p.dead) return;
    let side = 1;
    if (this.#blocked(car, side)) side = -1;
    if (car.speed > 7 || Math.abs(car.tip.a) > 0.6) { this.#bail(car, side); return; }
    car.type = 'held';
    car.vel.multiplyScalar(0.3);
    car.braking = false;
    this.act = { kind: 'exit', car, side, phase: 'open', t: 0 };
    car.swing(side > 0 ? 'door' : 'door1', 1, 0.75);
  }

  // out of the seat and on to the road, without stopping
  #bail(car, side) {
    const p = this.game.player, speed = car.speed;
    const spot = this.#world(car, side * (car.halfW + 0.4), car.rig.t.seats.z);
    this.unseat();
    p.car = null;
    car.type = 'loose';
    car.keep = false;
    car.braking = false;
    car.swing(side > 0 ? 'door' : 'door1', 1, 1.6);
    p.pos.set(spot.x, car.pos.y + 0.15, spot.z);
    p.person.root.rotation.set(0, car.yaw, 0);
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    this.knock(new THREE.Vector3(car.vel.x * 0.85 + c * side * 3, 2.4, car.vel.y * 0.85 - s * side * 3));
    if (speed > 9) p.hurt((speed - 9) * 1.2);
  }

  // off their feet: tumble, then get up
  knock(push) {
    const p = this.game.player;
    if (p.car) return;
    this.act = { kind: 'down', doll: new Ragdoll(p.person, push, { height: 0.6 }), rising: null };
  }

  // out of the seat at once, standing
  unseat() {
    const p = this.game.player, root = p.person.root;
    this.game.scene.add(root);
    root.rotation.set(0, p.yaw, 0);
    p.person.halt();
    p.person.play('idle', 0);
    this.seated = null;
  }

  cancel() {
    if (this.act?.car?.type === 'held') this.act.car.type = 'loose';
    this.act = null;
  }

  // a victim is pulled out of one of the seats
  #jack(car, id, side) {
    const { occupants, police, crowd, sound } = this.game;
    if (!occupants.assign(car).some((r) => r.seat === id)) return false;
    const cop = car.riders.find((r) => r.seat === id).tint != null;
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
    const push = new THREE.Vector3(c * side * 3.4 - s * 0.8, 2, -s * side * 3.4 - c * 0.8);
    const victim = occupants.throw(car, id, 0, push, !cop && Math.random() < 0.4 ? 'fight' : 'flee');
    sound.sample(sound.thud, 0.7);
    crowd.scare(car.pos, 14);
    if (cop) {
      // a patrol car reports itself
      police.drop(car);
      police.alarm('copcar', { delay: 6, seen: { face: null, outfit: null, car: police.describe(99).car || { kind: car.kind, paint: car.rig.config.paint_color, words: 'patrol car' }, weapon: false, cctv: false } });
      police.offence('copcar');
    } else police.offence('carjack', { victim });
    return true;
  }

  #next(phase) {
    this.act.phase = phase;
    this.act.t = 0;
  }

  update(dt) {
    const p = this.game.player, act = this.act;
    if (!act) {
      if (p.car) this.#drive(p.car, dt);
      return;
    }
    if (act.kind === 'down') { this.#down(dt); return; }
    const { car, side } = act;
    if (p.dead || car.type === 'wreck' || !this.game.fleet.cars.includes(car)) {
      if (p.car === car) { this.unseat(); p.car = null; }
      this.cancel();
      return;
    }
    act.t += dt;
    if (act.kind === 'enter') this.#enter(dt, act, car, side);
    else this.#exit(dt, act, car, side);
  }

  #enter(dt, act, car, side) {
    const p = this.game.player, person = p.person;
    const door = side > 0 ? 'door' : 'door1', seat = side > 0 ? 'driver' : 'passenger';
    const face = car.yaw - side * Math.PI / 2;           // looking in at the door
    if (act.phase === 'walk') {
      const target = this.#world(car, act.path[0][0], act.path[0][1]);
      const dx = target.x - p.pos.x, dz = target.z - p.pos.z, far = Math.hypot(dx, dz);
      const step = Math.min(far, 4.2 * dt);
      if (far > 0.05) {
        p.pos.x += dx / far * step;
        p.pos.z += dz / far * step;
        p.yaw += wrap(Math.atan2(dx, dz) - p.yaw) * damp(16, dt);
        person.play('run', 0.12, 1.1);
      }
      p.pos.y += (this.game.world.floorAt(p.pos.x, p.pos.z) - p.pos.y) * damp(18, dt);
      person.root.rotation.y = p.yaw;
      person.tick(dt);
      if (far < 0.12 || act.t > 1.4) {
        act.path.shift();
        act.t = 0;
        if (!act.path.length) this.#next('open');
      }
    } else if (act.phase === 'open') {
      p.yaw += wrap(face - p.yaw) * damp(18, dt);
      person.root.rotation.y = p.yaw;
      person.play('idle', 0.1);
      person.tick(dt);
      way.set(Math.sin(p.yaw), -0.25, Math.cos(p.yaw)).normalize();
      person.point('R_UpperArm', 'R_Forearm', way, smooth(act.t / 0.15));
      person.point('R_Forearm', 'R_Hand', way, smooth(act.t / 0.15));
      if (act.t > 0.1) car.swing(door, 1, 9);
      if (act.t > 0.32) {
        const riders = this.game.occupants.assign(car);
        if (riders.some((r) => !r.stays && (r.seat === seat || r.seat === 'driver'))) {
          // a step back and to the rear, to make room
          const back = this.#world(car, side * (car.halfW + 0.55), car.rig.t.seats.z - 0.85);
          act.from = p.pos.clone();
          act.to = back;
          this.#next('pull');
        } else this.#next('sit');
      }
    } else if (act.phase === 'pull') {
      p.pos.lerpVectors(act.from, act.to, smooth(act.t / 0.22));
      person.tick(dt);
      if (!act.pulled && act.t > 0.18) {
        act.pulled = true;
        this.#jack(car, seat, side);
        // in by the passenger's door: the driver goes out of their own
        const driver = side < 0 && this.game.occupants.climbOut(car, 'driver', 'flee');
        if (driver) this.game.police.offence('carjack', { victim: driver });
      }
      const reach = this.#world(car, side * car.halfW * 0.5, car.rig.t.seats.z);
      way.set(reach.x - p.pos.x, -0.1, reach.z - p.pos.z).normalize();
      for (const hand of ['L', 'R']) {
        person.point(`${hand}_UpperArm`, `${hand}_Forearm`, way);
        person.point(`${hand}_Forearm`, `${hand}_Hand`, way);
      }
      if (act.t > 0.62) this.#next('sit');
    } else if (act.phase === 'sit') {
      if (!p.car) {
        // into the car's own frame from here on
        const root = person.root;
        car.rig.body.attach(root);
        act.from = root.position.clone();
        act.turn = wrap(p.yaw - car.yaw);
        root.rotation.set(0, act.turn, 0);
        person.halt();
        person.play('idle', 0);
        p.car = car;
        this.seated = car;
        p.camYaw = car.yaw;
      }
      const w = smooth(act.t / 0.46);
      this.#sit(car, seatOf(car, seat), w, dt, act.from, act.turn);
      if (act.t > 0.46) this.#next(side < 0 ? 'slide' : 'close');
    } else if (act.phase === 'slide') {
      const a = seatOf(car, 'passenger'), b = seatOf(car, 'driver');
      const w = smooth(act.t / 0.3);
      const mid = { x: a.x + (b.x - a.x) * w, y: b.y + Math.sin(w * Math.PI) * 0.12, z: b.z, driver: w > 0.5 };
      this.#sit(car, mid, 1, dt);
      if (act.t > 0.3) this.#next('close');
    } else {
      car.swing(door, 0);
      // anyone else in there does not fancy the ride
      for (const rider of [...(car.riders || [])]) if (!rider.stays) this.game.occupants.climbOut(car, rider.seat, 'flee');
      // a car off the kerb that was never his
      if (act.was === 'parked' && car !== this.game.called && !car.taken) this.#took(car);
      car.taken = true;
      car.type = 'player';
      car.keep = false;
      this.act = null;
      this.#drive(car, dt);
    }
  }

  // someone may see it, and some cars shout about it themselves
  #took(car) {
    const { police, sound } = this.game;
    police.offence('theft');
    if (Math.random() < 0.3) {
      for (let i = 0; i < 6; i++) sound.tone(i % 2 ? 740 : 980, 0.18, 0.08, i % 2 ? 740 : 980, i * 0.2);
      police.alarm('theft', { delay: 9, seen: { face: null, outfit: null, car: { kind: car.kind, paint: car.rig.config.paint_color, words: carWords(car) }, weapon: false, cctv: false }, words: 'Car alarm' });
    }
  }

  // place the player in a seat, `w` of the way from standing at `from`
  #sit(car, seat, w, dt, from = null, turn = 0) {
    const p = this.game.player, person = p.person, root = person.root;
    v.set(seat.x, seat.y - hipsOf(person), seat.z);
    if (from) {
      root.position.lerpVectors(from, v, w);
      root.rotation.set(0, turn * (1 - w), 0);
    } else {
      root.position.copy(v);
      root.rotation.set(0, 0, 0);
    }
    root.visible = true;
    person.tick(dt);
    seatPose(person, car, seat, w, car.steer);
  }

  #drive(car, dt) {
    const p = this.game.player, root = p.person.root;
    if (this.seated !== car) {
      car.rig.body.add(root);
      p.person.halt();
      p.person.play('idle', 0);
      this.seated = car;
    }
    this.#sit(car, seatOf(car, 'driver'), 1, dt);
  }

  #exit(dt, act, car, side) {
    const p = this.game.player, person = p.person, root = person.root;
    const seat = seatOf(car, side > 0 ? 'driver' : 'passenger');
    if (act.phase === 'open') {
      this.#sit(car, seatOf(car, 'driver'), 1, dt);
      if (act.t > 0.16) this.#next('out');
      return;
    }
    const w = 1 - smooth(act.t / 0.48);
    const spot = this.#world(car, side * (car.halfW + 0.55), seat.z - 0.15);
    const local = car.rig.body.worldToLocal(spot.clone());
    this.#sit(car, seat, w, dt, local, side * Math.PI / 2);
    if (act.t < 0.48) return;
    this.unseat();
    p.car = null;
    car.type = 'loose';
    p.pos.copy(spot);
    p.yaw = car.yaw + side * Math.PI / 2;
    root.rotation.set(0, p.yaw, 0);
    this.act = null;
  }

  #down(dt) {
    const p = this.game.player, act = this.act;
    if (act.rising) {
      if (!act.rising.step(dt)) return;
      p.yaw = act.rising.yaw;
      this.act = null;
      return;
    }
    act.doll.step(dt, this.game.world);
    act.doll.apply();
    if (p.dead) { if (act.doll.gone || act.doll.still > 1) { p.doll = act.doll; this.act = null; } return; }
    if (act.doll.gone || (act.doll.settled && act.doll.time > 0.7)) act.rising = new GetUp(p.person, this.game.world);
  }
}

// The people in the cars. Those close enough to be seen are the same scanned
// people who walk the streets, sat with their hands on the wheel; any of them
// can climb out, be hauled out or be thrown out.
import { FLEET } from './cargen/index.js';
import { curl, setHand, WRAP } from './holds.js';
import * as THREE from 'three';
import { GetUp } from './ragdoll.js';
import { pick } from './util.js';
import { ROLES } from './people.js';

const MOST = 9;               // people sat at once
const NEAR = 28;
const to = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3(), q = new THREE.Quaternion(), v = new THREE.Vector3(), eye = new THREE.Vector3();

// how high the hips are when standing
export function hipsOf(person) {
  if (person.hips) return person.hips;
  person.play('idle', 0);
  person.tick(0);
  person.root.updateWorldMatrix(true, true);
  person.hips = person.bones.Pelvis.getWorldPosition(v).y - person.root.getWorldPosition(to).y;
  return person.hips;
}

export function seatOf(car, id) {
  const s = car.rig.t.seats;
  if (id === 'driver') return { x: s.x, y: s.y, z: s.z, driver: true };
  if (id === 'passenger') return { x: -s.x, y: s.y, z: s.z };
  const k = Number(id.slice(4));
  return { x: (k % 2 ? -1 : 1) * s.rearX, y: s.y, z: s.rearZ - Math.floor(k / 2) * 0.95 };
}

// bend the limbs into a sitting position, `w` of the way
export function seatPose(person, car, seat, w = 1, steer = 0) {
  const body = car.rig.body;
  body.updateWorldMatrix(true, false);
  body.getWorldQuaternion(q);
  const way = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyQuaternion(q);
  // sat up it is 0.92 from the hips to the top of the hair; under a low roof they lie back instead
  const short = 0.92 - ((car.rig.t.seats.roof ?? car.rig.t.seats.H) - seat.y);
  const lean = Math.max(0.14, Math.acos(Math.max(0.72, 0.99 - Math.max(0, short) / 0.36)));
  if (person.bones.Spine) person.point('Spine', 'Spine1', way(0, Math.cos(lean * 0.9), -Math.sin(lean * 0.9)), w);
  person.point('Spine1', 'Spine2', way(0, Math.cos(lean), -Math.sin(lean)), w);
  person.point('Neck', 'Head', way(0, 1, 0.12), w);
  const low = seat.y < 0.48, bound = !seat.driver && person.body?.cuffs;
  for (const [hand, s] of [['L', 1], ['R', -1]]) {
    person.point(`${hand}_Thigh`, `${hand}_Calf`, way(s * 0.12, low ? 0.2 : 0.05, 1), w);
    person.point(`${hand}_Calf`, `${hand}_Foot`, way(s * 0.02, low ? -0.3 : -0.85, low ? 1 : 0.45), w);
    if (seat.driver) {
      const wheel = car.rig.t.seats.wheel;
      // the hands go round with the wheel
      const round = car.helm ?? -steer * 1.1, turn = s * 1.35 + 1.3 * Math.tanh(round / 1.3), high = Math.cos(turn) * 0.172;
      // the heel of the hand on the driver's side of the rim, the fingers over it and closed
      const out = way(Math.sin(turn), Math.cos(turn) * 0.94, -Math.cos(turn) * 0.34), on = way(0, 0.34, 0.94);
      to.set(wheel[0] + Math.sin(turn) * 0.172, wheel[1] + high * 0.94, wheel[2] - high * 0.34);
      // over the top the back of the hand faces him, the wrist below the rim: at the sides it is the heel that rests on it
      const top = THREE.MathUtils.smoothstep(Math.cos(turn), 0.3, 0.8);
      body.localToWorld(to).addScaledVector(on, -0.062 - 0.016 * top).addScaledVector(out, 0.022 - 0.05 * top);
      const reach = on.clone().multiplyScalar(0.8 + 0.04 * top).addScaledVector(out, -0.35 + 0.83 * top).normalize();
      setHand(person, hand, to, reach, out.clone().multiplyScalar(-1 + 0.18 * top).addScaledVector(on, 0.48 * top).normalize(), way(s * (0.5 + 0.5 * top), -1, -0.15), w);
      curl(person, hand, WRAP, w);
    } else if (bound) {
      // cuffed: both arms behind
      person.point(`${hand}_UpperArm`, `${hand}_Forearm`, way(s * 0.3, -1, -0.42), w);
      person.point(`${hand}_Forearm`, `${hand}_Hand`, way(-s * 0.62, -0.72, -0.3), w);
    } else {
      person.point(`${hand}_UpperArm`, `${hand}_Forearm`, way(s * 0.12, -1, 0.15), w);
      person.point(`${hand}_Forearm`, `${hand}_Hand`, way(-s * 0.2, -0.25, 1), w);
    }
  }
}

export class Occupants {
  constructor(game) {
    this.game = game;
    this.pool = new Map();
    this.frame = 0;
  }

  // who is in a car, decided the first time it matters
  assign(car) {
    if (car.riders) return car.riders;
    car.riders = [];
    if (car.type !== 'traffic' && car.type !== 'police') return car.riders;
    const cop = car.type === 'police';
    const add = (seat) => car.riders.push({ seat, name: pick(cop ? ROLES.police : ROLES.civilian), tint: null, person: null });
    const rows = car.rig.t.seats.rearZ != null;
    if (!car.auto) add('driver');
    if (car.kind === 'transit') { for (const k of [0, 1, 3]) add(`rear${k}`); }
    else if (FLEET[car.kind]?.cab) {
      // a fare in the back, sometimes a pair; with no driver there is nobody at all in many of them
      if (Math.random() < 0.45) { const [a, b] = rows ? ['rear1', 'rear0'] : ['passenger', 'driver']; add(a); if (Math.random() < 0.35) add(b); }
    }
    else {
      if (Math.random() < (cop ? 0.7 : 0.3)) add('passenger');
      if (rows && !cop && Math.random() < 0.1) add('rear1');
    }
    return car.riders;
  }

  // sit a rider down in their car
  seatRider(car, rider) {
    if (rider.person) return rider.person;
    const key = `${rider.name}|${rider.tint}`;
    const person = this.pool.get(key)?.pop() || this.game.cast.make(rider.name, rider.tint);
    person.key = key;
    const root = person.root;
    root.quaternion.identity();
    root.visible = true;
    person.mixer.timeScale = 1;
    person.halt();
    car.rig.body.add(root);
    const hips = hipsOf(person), seat = seatOf(car, rider.seat);
    root.position.set(seat.x, seat.y - hips, seat.z);
    person.play('idle', 0);
    person.tick(Math.random() * 4);
    for (const mesh of person.meshes) mesh.castShadow = false;
    seatPose(person, car, seat);
    rider.person = person;
    return person;
  }

  release(rider) {
    const person = rider.person;
    if (!person) return;
    rider.person = null;
    person.body?.empty();
    person.root.removeFromParent();
    if (!this.pool.has(person.key)) this.pool.set(person.key, []);
    this.pool.get(person.key).push(person);
  }

  clear(car) {
    for (const rider of car.riders || []) this.release(rider);
    car.riders = [];
  }

  // take someone out of their seat and hand them to the crowd
  #out(car, id) {
    const rider = this.assign(car).find((r) => r.seat === id);
    if (!rider) return null;
    const person = this.seatRider(car, rider);
    car.riders.splice(car.riders.indexOf(rider), 1);
    const ped = this.game.crowd.adopt(person);
    ped.cop = ped.role === 'police';
    return ped;
  }

  // beside the door of a seat, in the world
  beside(car, id, out = 0.55) {
    const seat = seatOf(car, id);
    const x = Math.sign(seat.x) * (car.halfW + out), s = Math.sin(car.yaw), c = Math.cos(car.yaw);
    return new THREE.Vector3(car.pos.x + x * c + seat.z * s, car.pos.y, car.pos.z - x * s + seat.z * c);
  }

  doorOf(id) {
    return { driver: 'door', passenger: 'door1' }[id] || (Number(id.slice(4)) % 2 ? 'door3' : 'door2');
  }

  // get out on their own feet
  climbOut(car, id, mood = 'flee') {
    const spot = this.beside(car, id, 0.7);
    const ped = this.#out(car, id);
    if (!ped) return null;
    car.swing(this.doorOf(id), 1, 1.1);
    ped.rising = new GetUp(ped.person, this.game.world, { upright: true });
    spot.y = this.game.world.floorAt(spot.x, spot.z);
    ped.rising.to.p.copy(spot);
    this.#mood(ped, car, mood);
    return ped;
  }

  // hauled out, or flung out: `push` is the way they go
  throw(car, id, hard = 0, push = null, mood = 'flee') {
    const ped = this.#out(car, id);
    if (!ped) return null;
    if (!push) {
      // forwards, the way the car was going
      push = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw)).multiplyScalar(Math.max(5, hard * 0.45));
      push.y = 2.5;
      ped.person.root.position.y += 0.35;
    }
    ped.fling(push, 0, null, 0.9);
    if (hard > 30) ped.hit(200);
    this.#mood(ped, car, mood);
    return ped;
  }

  #mood(ped, car, mood) {
    ped.threat.copy(car.pos);
    ped.hostile = mood === 'fight';
    ped.grudge = mood === 'fight' ? 14 : 0;
    if (ped.cop && ped.alive) this.game.police.join(ped);
  }

  update(dt, camera) {
    this.frame++;
    camera.getWorldDirection(eye);
    const near = [];
    for (const car of this.game.fleet.cars) {
      if (car.type === 'wreck') continue;
      const riders = car.riders || (car.type === 'traffic' || car.type === 'police' ? this.assign(car) : null);
      const d = camera.position.distanceTo(car.pos);
      const seen = d < NEAR && car.mesh.visible && !car.plain && (d < 9 || to.copy(car.pos).sub(camera.position).dot(eye) > 0);
      if (seen && riders?.length) near.push([d, car]);
      else if (riders) for (const rider of riders) this.release(rider);
      // past the reach of the real people, a plain figure holds the wheel
      car.rig.driver.visible = !seen && car.mesh.visible && !!riders?.some((r) => r.seat === 'driver');
    }
    near.sort((a, b) => a[0] - b[0]);
    let count = 0;
    near.forEach(([, car], n) => {
      for (const rider of car.riders) {
        if (count >= MOST) { this.release(rider); continue; }
        count++;
        if (!rider.person) this.seatRider(car, rider);
        else if ((this.frame + n) % 3 === 0) {
          rider.person.tick(dt * 3);
          seatPose(rider.person, car, seatOf(car, rider.seat), 1, car.steer);
        }
      }
    });
  }
}

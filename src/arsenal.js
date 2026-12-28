// What Rafa carries: nine weapons, swinging them, throwing
// axes that fly and stick, and the finger he shows people.
import * as THREE from 'three';
import { Arms } from './arms.js';
import { curl } from './holds.js';
import { onceAll } from './pace.js';

// bite: how much of a hit counts toward taking something off
export const WEAPONS = [
  { id: 'fists', name: 'Fists', kind: 'fists', damage: 24, rate: 0.36, time: 0.34, reach: 1.7, force: 3, bite: 0, auto: true },
  // spread from the hip and aimed, what each shot adds to it and the most; kick and side sway; damage falls from near to far
  { id: 'pistol', name: 'Pistol', kind: 'gun', damage: 34, rate: 0.17, mag: 12, reserve: 60, most_: 150, reload: 1.15, pellets: 1, bite: 0.3,
    spread: 0.018, tight: 0.004, bloom: 0.012, most: 0.05, kick: 0.017, sway: 0.008, range: [20, 60, 0.5], head: 3.5 },
  { id: 'rifle', name: 'Rifle', kind: 'gun', damage: 31, rate: 0.092, mag: 30, reserve: 120, most_: 300, reload: 1.9, pellets: 1, auto: true, bite: 0.8,
    spread: 0.028, tight: 0.006, bloom: 0.006, most: 0.042, kick: 0.011, sway: 0.01, range: [40, 130, 0.6], head: 3 },
  { id: 'shotgun', name: 'Shotgun', kind: 'gun', damage: 22, rate: 0.78, mag: 7, reserve: 28, most_: 60, reload: 2.2, pellets: 8, bite: 1,
    spread: 0.058, tight: 0.042, bloom: 0, most: 0, kick: 0.06, sway: 0.022, range: [8, 34, 0.22], head: 1.7 },
  { id: 'bat', name: 'Bat', kind: 'blunt', damage: 48, rate: 0.62, time: 0.58, reach: 2.1, force: 6, bite: 0, two: true, swings: ['slash', 'chop'] },
  { id: 'crowbar', name: 'Crowbar', kind: 'blunt', damage: 52, rate: 0.6, time: 0.55, reach: 2.0, force: 5, bite: 0, swings: ['slash', 'chop'] },
  { id: 'knife', name: 'Knife', kind: 'blade', damage: 42, rate: 0.36, time: 0.34, reach: 1.7, force: 1.6, bite: 0.6, auto: true, swings: ['stab', 'slash'] },
  { id: 'machete', name: 'Machete', kind: 'blade', damage: 62, rate: 0.52, time: 0.48, reach: 2.0, force: 3, bite: 1.1, auto: true, swings: ['slash', 'chop'] },
  { id: 'axe', name: 'Fire axe', kind: 'blade', damage: 95, rate: 0.84, time: 0.76, reach: 2.2, force: 5, bite: 1.4, two: true, swings: ['chop', 'slash'] },
  { id: 'hatchet', name: 'Throwing axes', kind: 'throw', damage: 85, rate: 0.6, time: 0.46, count: 6, force: 4, bite: 1.2 },
];
export const isGun = (w) => w.kind === 'gun';

const UP = new THREE.Vector3(0, 1, 0);
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), hand = new THREE.Vector3(), elbow = new THREE.Vector3();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
const q = new THREE.Quaternion(), qp = new THREE.Quaternion(), basis = new THREE.Matrix4();

export class Arsenal {
  constructor(game) {
    this.game = game;
    this.models = {};
    this.counts = 6;          // throwing axes in hand
    this.swing = null;
    this.flying = [];
    this.finger = 0;          // how far up the hand is
  }

  async load(gltf) {
    for (const w of WEAPONS.slice(1)) {
      const g = await gltf.loadAsync(`/freehaven/assets/models/weapons/${w.id}.glb`);
      g.scene.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      g.scene.visible = false;
      onceAll(g.scene);
      this.game.scene.add(g.scene);
      this.models[w.id] = g.scene;
    }
    this.arms = new Arms(this);
  }

  reset() {
    this.counts = 6;
    this.swing = null;
    for (const f of this.flying) f.object.removeFromParent();
    this.flying.length = 0;
    this.arms?.reset();
  }

  hide() {
    for (const m of Object.values(this.models)) m.visible = false;
    this.arms?.hide();
  }

  // ---- attacking ----

  attack(w) {
    const p = this.game.player;
    if (w.kind === 'throw') {
      if (this.counts <= 0) { this.game.hud.toast('No axes left. Walk over the thrown ones.'); return false; }
      this.counts--;
      this.swing = { w, t: 0, type: 'hurl', done: false };
      return true;
    }
    const type = w.kind === 'fists' ? 'punch' : w.swings[(this.turn = (this.turn || 0) + 1) % w.swings.length];
    this.swing = { w, t: 0, type, done: false, left: !this.swing?.left };
    // face, and step in on, whoever is in front
    const ped = this.#front(w.reach + 0.8)[0];
    if (ped) {
      const dx = ped.pos.x - p.pos.x, dz = ped.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1;
      p.yaw = Math.atan2(dx, dz);
      const step = Math.min(3.4, Math.max(0, d - w.reach * 0.55) * 7);
      p.vel.x = dx / d * step;
      p.vel.z = dz / d * step;
    }
    this.game.sound.burst(0.14, 0.13, w.kind === 'blade' ? 2600 : 900, 260, 'bandpass');
    return true;
  }

  // people ahead of him, nearest first
  #front(reach) {
    const p = this.game.player;
    const heading = this.game.camera.getWorldDirection(a).setY(0).normalize();
    return this.game.crowd.peds.map((ped) => {
      const dx = ped.pos.x - p.pos.x, dz = ped.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      return ped.alive && d < reach && Math.abs(ped.pos.y - p.pos.y) < 1.4 && (dx * heading.x + dz * heading.z) / (d || 1) > 0.35 ? [d, ped] : null;
    }).filter(Boolean).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  }

  // the moment the blow arrives
  #land(swing) {
    const { game } = this, p = game.player, w = swing.w;
    if (swing.type === 'hurl') { this.#release(w); return; }
    const forward = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const many = swing.type === 'slash' && w.kind !== 'fists' ? 3 : 1;
    const struck = this.#front(w.reach).slice(0, many);
    for (const ped of struck) {
      const bone = swing.type === 'stab' ? 'Spine1'
        : swing.type === 'chop' ? ['Head', 'Head', 'L_UpperArm', 'R_UpperArm'][Math.floor(Math.random() * 4)]
          : swing.type === 'slash' ? ['Head', 'L_UpperArm', 'L_Forearm', 'R_UpperArm', 'Spine2', 'L_Thigh'][Math.floor(Math.random() * 6)]
            : ['Head', 'Spine2', 'Spine1'][Math.floor(Math.random() * 3)];
      const push = forward.clone().multiplyScalar(w.force).setY(w.force * 0.35 + 0.6);
      game.sound.sample(game.sound.thud, 0.8, w.kind === 'blade' ? 1.3 : 0.8);
      if (w.kind === 'blunt') game.sound.burst(0.3, 0.07, 500, 90);
      game.hurtPed(ped, w.damage, push, { weapon: w, bone, dir: forward });
      if (ped.fighting && !ped.ragdoll && !ped.brain) {
        // some hit back
        const nerve = ped.role === 'business' ? 0.25 : ped.role === 'civilian' ? 0.45 : 0.75;
        if (w.kind === 'fists' && (ped.state === 'fight' || Math.random() < nerve)) { ped.state = 'fight'; ped.grudge = 10; ped.hostile = true; }
        else { ped.state = 'flee'; ped.timer = 8; ped.threat.copy(p.pos); }
        game.crowd.scare(ped.pos, 9, ped);
      }
      if (!ped.hostile) game.police.offence(w.kind === 'fists' ? 'assault' : 'armed', { victim: ped });
      p.shake = Math.min(1, p.shake + 0.18);
      game.hitstop = w.kind === 'fists' ? 0.03 : 0.06;
    }
    if (struck.length) return;
    // or it lands on a car
    for (const car of game.fleet.cars) {
      const at = c.copy(p.pos).addScaledVector(forward, w.reach * 0.7);
      const l = car.local(at.x, at.z);
      if (Math.abs(l.x) > car.halfW + 0.15 || Math.abs(l.z) > car.halfL + 0.15) continue;
      const s = Math.sin(car.yaw), co = Math.cos(car.yaw);
      const hard = w.kind === 'fists' ? 0 : w.kind === 'blunt' ? 0.11 : 0.06;
      if (hard) {
        const point = new THREE.Vector3(THREE.MathUtils.clamp(l.x, -car.halfW, car.halfW), 0.95, THREE.MathUtils.clamp(l.z, -car.halfL, car.halfL));
        const dir = new THREE.Vector3(forward.x * co - forward.z * s, 0, forward.x * s + forward.z * co);
        const broke = game.damage.dent(car, point, dir, 0.55, hard, 0.7);
        const world = car.rig.body.localToWorld(point.clone());
        if (broke) game.damage.shards(world, Math.min(18, broke));
        game.fx.sparks(world.x, world.y, world.z, 5);
        car.byPlayer = true;
        car.blame = game.fleet.time;
        game.harm(car, w.damage * 0.4);
      }
      game.sound.sample(game.sound.thud, 0.7, 1.6);
      p.shake = Math.min(1, p.shake + 0.12);
      break;
    }
  }

  #release(w) {
    const { game } = this, p = game.player;
    const object = this.models[w.id].clone();
    object.visible = true;
    game.scene.add(object);
    const dir = game.camera.getWorldDirection(new THREE.Vector3());
    p.person.bones.R_Hand.getWorldPosition(object.position);
    // at what the middle of the screen is on
    const eye = game.camera.position.clone().addScaledVector(dir, Math.max(0, a.copy(p.pos).setY(p.pos.y + 1.4).sub(game.camera.position).dot(dir) + 0.3));
    const hit = p.trace(eye, dir, 45);
    const aim = eye.addScaledVector(dir, hit.type ? hit.t : 45).sub(object.position);
    const flight = aim.length() / 24;
    const vel = aim.normalize().multiplyScalar(24);
    vel.y += 4.9 * flight;                       // lift for the drop
    this.flying.push({ object, vel, w, spin: 0, yaw: Math.atan2(vel.x, vel.z), stuck: false, life: 0 });
    game.sound.burst(0.2, 0.2, 1400, 300, 'bandpass');
  }

  #fly(dt) {
    const { game } = this, p = game.player;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i], o = f.object;
      f.life += dt;
      if (f.stuck) {
        if (Math.hypot(o.position.x - p.pos.x, o.position.z - p.pos.z) < 1.2 && !p.car && this.counts < 6) {
          this.counts++;
          game.sound.tone(520, 0.12, 0.1, 780);
          o.removeFromParent();
          this.flying.splice(i, 1);
        } else if (f.life > 90) { o.removeFromParent(); this.flying.splice(i, 1); }
        continue;
      }
      f.vel.y -= 9.8 * dt;
      const speed = f.vel.length(), dir = b.copy(f.vel).divideScalar(speed || 1);
      const reach = speed * dt;
      const hit = p.trace(o.position, dir, reach + 0.25);
      if (hit.type === 'ped' && hit.target.alive) {
        const ped = hit.target;
        const at = o.position.clone().addScaledVector(dir, hit.t);
        game.hurtPed(ped, f.w.damage * (hit.head ? 2 : 1), a.copy(dir).multiplyScalar(f.w.force).setY(1.5).clone(), { weapon: f.w, point: at, dir: dir.clone() });
        game.sound.sample(game.sound.thud, 1, 1.2);
        game.police.offence('armed', { at: ped.pos, victim: ped });
        f.vel.multiplyScalar(0.12);
        o.position.copy(at);
        continue;
      }
      if (hit.type === 'car' || hit.type === 'wall') {
        o.position.addScaledVector(dir, Math.max(0, hit.t - 0.12));
        f.stuck = true;
        game.fx.sparks(o.position.x, o.position.y, o.position.z, 6);
        game.sound.sample(game.sound.thud, 0.5, 1.8);
        if (hit.type === 'car') { hit.target.byPlayer = true; hit.target.blame = game.fleet.time; game.harm(hit.target, 40); f.vel.set(0, 0, 0); }
        continue;
      }
      o.position.addScaledVector(f.vel, dt);
      f.spin += dt * 17;
      o.rotation.set(f.spin, f.yaw, 0, 'YXZ');
      const floor = game.world.floorAt(o.position.x, o.position.z) + 0.06;
      if (o.position.y <= floor) {
        o.position.y = floor + 0.1;
        o.rotation.set(2.2, f.yaw, 0, 'YXZ');
        f.stuck = true;
        game.fx.dust(o.position.x, floor, o.position.z, 0x9a948a, 3);
      }
      if (f.life > 8) { o.removeFromParent(); this.flying.splice(i, 1); }
    }
  }

  // ---- the arms, set over the motion capture ----

  // [ahead, right, up] in the world
  #way(v, out) {
    return out.set(0, 0, 0).addScaledVector(fwd, v[0]).addScaledVector(right, v[1]).addScaledVector(UP, v[2]).normalize();
  }

  pose(dt, w, gunUp, aiming) {
    const p = this.game.player, person = p.person;
    fwd.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    right.set(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
    this.hide();
    this.finger += ((aiming && w.kind === 'fists' && !this.swing ? 1 : 0) - this.finger) * Math.min(1, dt * 11);
    const s = this.swing;
    if (s) {
      s.t += dt / (s.w.time || 0.4);
      if (!s.done && s.t >= 0.46) { s.done = true; this.#land(s); }
      if (s.t >= 1) this.swing = null;
    }
    this.arms.update(dt, w, gunUp);
    if (this.finger > 0.02) this.#showFinger(this.finger);
  }

  // arm up, back of the hand to them, one finger standing
  #showFinger(k) {
    const person = this.game.player.person, bones = person.bones;
    person.point('R_UpperArm', 'R_Forearm', this.#way([0.75, 0.3, -0.25], a), k);
    person.point('R_Forearm', 'R_Hand', this.#way([0.3, -0.05, 1], a), k);
    person.point('R_Hand', 'R_Finger2', this.#way([0.05, 0, 1], a), k);
    if (bones.R_Finger1 && bones.R_Finger4) {
      // roll the wrist until the thumb side is outward: the palm then faces him
      bones.R_Finger1.getWorldPosition(a);
      bones.R_Finger4.getWorldPosition(b);
      a.sub(b);
      bones.R_Forearm.getWorldPosition(elbow);
      bones.R_Hand.getWorldPosition(hand);
      const axis = hand.sub(elbow).normalize();
      a.addScaledVector(axis, -a.dot(axis)).normalize();
      c.copy(right).addScaledVector(axis, -right.dot(axis)).normalize();
      const angle = Math.atan2(b.crossVectors(a, c).dot(axis), a.dot(c)) * k;
      const bone = bones.R_Forearm;
      bone.getWorldQuaternion(q).premultiply(qp.setFromAxisAngle(axis, angle));
      bone.parent.getWorldQuaternion(qp).invert();
      bone.quaternion.copy(qp.multiply(q));
      bone.updateWorldMatrix(false, true);
    }
    // the other fingers folded down into the palm, from how they lay before
    curl(person, 'R', [1, 1.3, 0, 1.3, 1.3], k);
    bones.R_Forearm.updateWorldMatrix(false, true);
  }

  // the longer it is up, the more people take it badly
  #provoke(dt) {
    const { game } = this, p = game.player;
    const up = this.finger > 0.6 && !p.car && !p.dead;
    for (const ped of game.crowd.peds) {
      if (!ped.alive || ped.ragdoll || ped.rising || ped.state === 'fight') continue;
      const dx = p.pos.x - ped.pos.x, dz = p.pos.z - ped.pos.z, d = Math.hypot(dx, dz);
      if (up && d < 16 && (dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw)) / (d || 1) > 0.3) {
        ped.anger = (ped.anger || 0) + dt * (1.4 - d / 20);
        ped.temper ??= 0.7 + Math.random() * 2.6;
        if (ped.anger > ped.temper) {
          ped.anger = 0;
          if (ped.cop) game.police.offence('insult', { victim: ped });
          else if (Math.random() < 0.72) {
            ped.brain = null;
            ped.state = 'fight';
            ped.grudge = 14;
            ped.hostile = true;
            game.hud.toast('“You want some?”');
          } else {
            ped.state = 'flee';
            ped.timer = 5;
            ped.threat.copy(p.pos);
          }
        } else if (ped.state === 'walk' && !ped.brain && ped.anger > ped.temper * 0.4) {
          // stops to stare
          ped.stare = 0.3;
          ped.yaw = Math.atan2(dx, dz);
        }
      } else ped.anger = Math.max(0, (ped.anger || 0) - dt * 0.3);
    }
  }

  update(dt) {
    this.#fly(dt);
    this.#provoke(dt);
  }
}

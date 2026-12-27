// Staying on their feet. A person is seventy-odd kilos that does not want to
// fall: a shove sends them back a few steps with their arms out, a punch turns
// the head or folds them over, someone squared up to him covers up, and anyone
// who sees a car coming gets out of the way.
import * as THREE from 'three';
import { reach } from './ragdoll.js';
import { clamp } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
const head = new THREE.Vector3(), at = new THREE.Vector3(), pole = new THREE.Vector3();

const standing = (ped) => ped.alive && !ped.ragdoll && !ped.rising;

// thrown off balance: (x, z) is the way the shove goes, strength 0..1
export function stagger(ped, x, z, strength) {
  const d = Math.hypot(x, z);
  if (!standing(ped) || d < 0.001) return;
  const s = clamp(strength, 0.1, 1), time = 0.3 + s * 0.85;
  if (ped.reel && ped.reel.s * ped.reel.left > s * time) return;
  ped.reel = { x: x / d, z: z / d, s, time, left: time };
  ped.chat = ped.act = null;
}

// where the blow landed decides what the body does about it
export function react(ped, part = 'chest') {
  if (!standing(ped)) return;
  const kind = part === 'head' ? 'face' : part === 'chest' || part === 'belly' ? 'gut' : part.startsWith('arm') ? 'arm' : null;
  if (kind) ped.sore = { kind, time: kind === 'face' ? 1.1 : 1.3, left: kind === 'face' ? 1.1 : 1.3 };
}

// move someone who is off balance or leaping clear; true if that is all they can do
export function carry(ped, dt, world) {
  const r = ped.reel;
  if (r) {
    r.left -= dt;
    const k = Math.max(0, r.left / r.time), v = r.s * 3.6 * k * k;
    ped.pos.x += r.x * v * dt;
    ped.pos.z += r.z * v * dt;
    world.pushCircle(ped.pos, 0.32);
    ped.person.backwards = r.x * Math.sin(ped.yaw) + r.z * Math.cos(ped.yaw) < 0;
    ped.person.move(v > 0.3 ? Math.max(v, 0.9) : 0);
    ped.pos.y += (world.floorAt(ped.pos.x, ped.pos.z) - ped.pos.y) * Math.min(1, dt * 18);
    if (r.left <= 0) { ped.reel = null; ped.person.backwards = false; }
    return true;
  }
  const d = ped.dodge;
  if (d) {
    if (d.wait > 0) {
      d.wait -= dt;
      ped.person.move(0);
    } else {
      d.left -= dt;
      ped.walkTo(ped.pos.x + d.x * 3, ped.pos.z + d.z * 3, 5.6, dt, world);
      if (d.left <= 0) { ped.dodge = null; ped.stare = 1.2; ped.edge = null; }
    }
    return true;
  }
  return false;
}

// arms, back and head, laid over the step that has just been written
export function pose(ped, dt, player) {
  const { person, yaw } = ped;
  const r = ped.reel, sore = ped.sore;
  fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
  right.set(-Math.cos(yaw), 0, Math.sin(yaw));
  if (r) {
    // the top of them lags behind their feet, arms flung out to catch it
    const k = Math.sin(Math.min(1, (r.time - r.left) / r.time * 1.6) * Math.PI) * r.s;
    axis.set(r.x, 0, r.z).crossVectors(UP, axis);
    person.lean('Spine1', axis, k * 0.34);
    person.lean('Spine2', axis, k * 0.18);
    person.lean('R_UpperArm', fwd, -k * 1.0);
    person.lean('L_UpperArm', fwd, k * 1.0);
    person.lean('R_UpperArm', right, -k * 0.35);
    person.lean('L_UpperArm', right, -k * 0.35);
  }
  if (sore) {
    sore.left -= dt;
    if (sore.left <= 0) ped.sore = null;
  }
  const guard = !sore && !r && ped.state === 'fight' && ped.swing < 0.7 && player && Math.hypot(player.x - ped.pos.x, player.z - ped.pos.z) < 2.6;
  if (!guard && !ped.sore) return;
  const bone = person.bones.Head;
  if (!bone) return;
  bone.updateWorldMatrix(true, false);
  bone.getWorldPosition(head);
  const hands = (ahead, out, drop, only = null) => {
    for (const [side, s] of [['R', 1], ['L', -1]]) {
      if (only && only !== side) continue;
      at.copy(head).addScaledVector(fwd, ahead).addScaledVector(right, out * s);
      at.y -= drop;
      pole.copy(right).multiplyScalar(0.5 * s).addScaledVector(UP, -1);
      reach(person, `${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`, at, pole);
    }
  };
  if (guard) {
    person.lean('Spine1', right, -0.12);
    hands(0.3, 0.09, 0.1);
  } else if (sore.kind === 'face') {
    const k = Math.min(1, sore.left / 0.5);
    person.lean('Neck', right, -0.3 * k);
    hands(0.14, 0.05, 0.03);
  } else if (sore.kind === 'gut') {
    const k = Math.sin(Math.min(1, sore.left / sore.time) * Math.PI);
    person.lean('Spine1', right, -0.5 * k);
    person.lean('Spine2', right, -0.3 * k);
    hands(0.3, 0.07, 0.62 + 0.1 * k);
  } else hands(0.14, -0.14, 0.42, 'R');
}

// whoever is in the path of a car coming at them gets out of it, if they see it
export function dodge(peds, cars) {
  for (const car of cars) {
    const speed = car.speed;
    if (speed < 4.5) continue;
    const vx = car.vel.x, vz = car.vel.y;
    for (const ped of peds) {
      if (!standing(ped) || ped.dodge || ped.reel || ped.missed === car) continue;
      const rx = ped.pos.x - car.pos.x, rz = ped.pos.z - car.pos.z;
      const along = (rx * vx + rz * vz) / speed;
      if (along < 0 || along > speed * 1.1 + car.halfL) continue;
      const wide = (rx * vz - rz * vx) / speed;
      if (Math.abs(wide) > car.halfW + 0.7) continue;
      // not everyone is looking
      if (ped.drunk || Math.random() < 0.18) { ped.missed = car; continue; }
      const s = wide >= 0 ? 1 : -1;
      ped.dodge = { x: vz / speed * s, z: -vx / speed * s, wait: 0.1 + Math.random() * 0.2, left: 0.45 };
      ped.yaw = Math.atan2(-rx, -rz);
      ped.chat = ped.act = null;
    }
  }
}

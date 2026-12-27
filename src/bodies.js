// A man on the ground can be moved: hauled along by the arms, or slung over a
// shoulder, carried off and put down or dropped in a skip.
import * as THREE from 'three';
import { physics } from './physics.js';
import { Ragdoll } from './ragdoll.js';
import { setHand, curl, WRAP } from './holds.js';
import { bone } from './takedown.js';

const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const v = new THREE.Vector3(), aim = new THREE.Vector3(), now = new THREE.Vector3();

export class Bodies {
  constructor(game) {
    this.game = game;
    this.held = null;          // { ped, mode: 'drag' | 'carry' }
  }

  get carrying() { return this.held?.mode === 'carry'; }

  // one he could take hold of
  near() {
    const p = this.game.player;
    if (p.car || p.dead) return null;
    let best = null, gap = 1.6;
    for (const ped of this.game.crowd.peds) {
      if (ped.fighting || (!ped.ragdoll && ped.alive)) continue;
      const at = ped.ragdoll ? ped.ragdoll.at : ped.pos;
      const d = Math.hypot(at.x - p.pos.x, at.z - p.pos.z);
      if (d < gap) { gap = d; best = ped; }
    }
    return best;
  }

  hint() {
    if (this.held) return this.carrying ? 'G   Put him down      F   Drag him' : 'F   Let go      G   Over your shoulder';
    return this.near() ? 'F   Drag by the arms      G   Carry over your shoulder' : '';
  }

  // F drags and G carries; true if the key was for a body
  key(code) {
    const g = this.game;
    if (g.takedown.active || g.gore.held) return false;
    const want = code === 'KeyF' ? 'drag' : 'carry';
    if (this.held) {
      if (this.held.mode === want) { this.drop(); return true; }
      const { ped } = this.held;
      this.drop();
      this.#take(ped, want);
      return true;
    }
    const ped = this.near();
    if (!ped) return false;
    this.#take(ped, want);
    return true;
  }

  #take(ped, mode) {
    const g = this.game, p = g.player;
    if (mode === 'drag' && !ped.ragdoll) return;
    this.held = { ped, mode };
    ped.held = true;
    ped.timer = 0;
    ped.after = null;
    p.select(0);
    p.low = false;
    p.using = null;
    if (mode === 'carry') {
      ped.ragdoll?.dispose();
      ped.ragdoll = ped.rising = null;
      ped.person.halt();
      ped.person.play('idle', 0);
    }
    g.sound.sample(g.sound.thud, 0.3, 0.7);
  }

  drop() {
    const held = this.held;
    if (!held) return;
    this.held = null;
    const { ped, mode } = held, g = this.game, p = g.player;
    ped.held = false;
    ped.timer = 0;
    if (mode !== 'carry' || !g.crowd.peds.includes(ped)) return;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const root = ped.person.root;
    // laid down ahead of him, clear of walls
    now.set(p.pos.x + fx * 0.75, p.pos.y, p.pos.z + fz * 0.75);
    g.world.pushCircle(now, 0.35);
    const hips = bone(ped.person, 'Pelvis');
    root.position.x += now.x - hips.x;
    root.position.y += p.pos.y + 0.8 - hips.y;
    root.position.z += now.z - hips.z;
    ped.ragdoll = new Ragdoll(ped.person, new THREE.Vector3(fx * 0.4, -0.6, fz * 0.4), { height: 0.9 });
    ped.state = ped.health.dead ? 'down' : 'ragdoll';
    g.sound.sample(g.sound.thud, 0.45, 0.8);
  }

  dump(spot) {
    if (!this.carrying) return;
    const g = this.game, { ped } = this.held;
    this.held = null;
    g.crowd.remove(ped);
    g.sound.sample(g.sound.thud, 0.8, 0.6);
    g.ops.din(0.5);
    g.hud.toast('Out of sight');
  }

  reset() {
    if (this.held) this.held.ped.held = false;
    this.held = null;
  }

  // after he has moved and been animated, before the frame is drawn
  update(dt) {
    const held = this.held;
    if (!held) return;
    const g = this.game, p = g.player;
    if (p.car || p.dead || g.boarding.busy || !g.crowd.peds.includes(held.ped)) { this.drop(); return; }
    held.ped.timer = 0;
    if (held.mode === 'drag') this.#drag(dt, held.ped);
    else this.#carry(dt, held.ped);
  }

  #drag(dt, ped) {
    const p = this.game.player, doll = ped.ragdoll;
    if (!doll || doll.gone) { this.drop(); return; }
    const person = p.person;
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const right = new THREE.Vector3(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
    doll.asleep = false;
    doll.still = 0;
    const arms = ['fore_l', 'fore_r'].map((n) => doll.parts.get(n)).filter(Boolean);
    for (const thing of doll.parts.values()) physics.wake(thing);
    // snagged on something: bring him along
    const chest = doll.parts.get('chest') || arms[0];
    if (chest) {
      physics.read(chest, now);
      const far = Math.hypot(now.x - p.pos.x, now.z - p.pos.z);
      if (far > 1.9) {
        aim.set(p.pos.x + fwd.x * 1 - now.x, 0, p.pos.z + fwd.z * 1 - now.z);
        for (const thing of doll.parts.values()) physics.setPosition(thing, physics.read(thing, v).add(aim));
      }
    }
    // each wrist is drawn to the hand on its own side
    const order = arms.map((thing) => [physics.read(thing, v).sub(p.pos).dot(right), thing]).sort((a, b) => a[0] - b[0]);
    order.forEach(([, thing], i) => {
      const side = order.length > 1 ? (i ? 1 : -1) : 0;
      aim.copy(p.pos).addScaledVector(fwd, 0.62).addScaledVector(right, side * 0.17).addScaledVector(UP, 0.52);
      physics.read(thing, now);
      v.copy(aim).sub(now).multiplyScalar(15);
      if (v.length() > 6) v.setLength(6);
      physics.setVelocity(thing, v);
    });
    doll.step(dt, this.game.world);
    doll.apply();
    // bent over, a fist round each wrist
    person.lean('Spine', right, -0.3);
    person.lean('Spine1', right, -0.28);
    person.lean('Head', right, 0.3);
    const theirs = ['L_Hand', 'R_Hand'].map((n) => bone(ped.person, n)).sort((a, b) => a.clone().sub(p.pos).dot(right) - b.clone().sub(p.pos).dot(right));
    for (const [side, s, at] of [['L', -1, theirs[0]], ['R', 1, theirs[1]]]) {
      const wrist = at.clone().addScaledVector(UP, 0.07).addScaledVector(fwd, -0.05);
      setHand(person, side, wrist, fwd.clone().addScaledVector(UP, -1.4), DOWN, right.clone().multiplyScalar(s).addScaledVector(fwd, -0.6));
      curl(person, side, WRAP);
    }
  }

  #carry(dt, ped) {
    const p = this.game.player, person = p.person, them = ped.person;
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const right = new THREE.Vector3(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
    const way = (f, up, r = 0) => new THREE.Vector3().addScaledVector(fwd, f).addScaledVector(UP, up).addScaledVector(right, r).normalize();
    person.lean('Spine1', right, -0.14);
    them.play('idle', 0);
    them.tick(dt);
    them.root.rotation.set(0, p.yaw + Math.PI, 0);
    them.root.visible = true;
    // folded at the hips: trunk and arms down his back, legs down his front
    them.point('Pelvis', 'Spine', way(-1, 0.15));
    them.point('Spine', 'Spine1', way(-0.75, -0.65));
    them.point('Spine1', 'Spine2', way(-0.4, -1));
    them.point('Spine2', 'Neck', way(-0.15, -1));
    them.point('Neck', 'Head', way(-0.05, -1));
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      them.point(`${side}_Thigh`, `${side}_Calf`, way(0.75, -0.66, s * 0.06));
      them.point(`${side}_Calf`, `${side}_Foot`, way(0.12, -1));
      them.point(`${side}_UpperArm`, `${side}_Forearm`, way(-0.2, -1, s * -0.2));
      them.point(`${side}_Forearm`, `${side}_Hand`, way(0.05, -1));
    }
    // hips on his right shoulder
    const shoulder = bone(person, 'R_UpperArm').addScaledVector(UP, 0.13).addScaledVector(right, -0.02).addScaledVector(fwd, 0.04);
    const hips = bone(them, 'Pelvis');
    them.root.position.add(shoulder.sub(hips));
    them.root.updateWorldMatrix(true, true);
    const knee = bone(them, 'L_Calf').addScaledVector(fwd, 0.09);
    setHand(person, 'R', knee, way(-0.2, 0.3, -1), way(-1, 0), way(0.1, -1, 0.5));
    curl(person, 'R', WRAP);
  }
}

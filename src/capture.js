// Fully caught: his hands go up, he goes down on his knees, whoever has him
// steps round behind and takes his wrists, and the screen goes. Used by guards
// on a job and by the police in the street.
import * as THREE from 'three';
import { reach } from './ragdoll.js';
import { setHand, curl, surrender, OPEN } from './holds.js';
import { clamp, wrap } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);
const ease = (t, from, to) => { const k = clamp((t - from) / (to - from), 0, 1); return k * k * (3 - 2 * k); };
const at = new THREE.Vector3(), hip = new THREE.Vector3(), knee = new THREE.Vector3(), ankle = new THREE.Vector3();

// down onto both knees, 0 standing to 1 knelt
export function kneel(person, yaw, floor, k) {
  person.model.position.y = -0.46 * k;
  if (k <= 0.01) return;
  person.model.updateWorldMatrix(true, true);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  for (const side of ['L', 'R']) {
    const thigh = person.bones[`${side}_Thigh`], foot = person.bones[`${side}_Foot`];
    if (!thigh || !foot) return;
    thigh.getWorldPosition(hip);
    foot.getWorldPosition(ankle);
    // the shins end up flat behind him
    at.set(hip.x - fx * 0.4, floor + 0.11, hip.z - fz * 0.4);
    ankle.lerp(at, k);
    knee.set(fx, -0.7, fz).normalize();
    reach(person, `${side}_Thigh`, `${side}_Calf`, `${side}_Foot`, ankle, knee.clone());
  }
}

export class Capture {
  constructor(game) {
    this.game = game;
    this.now = null;
  }

  get active() { return !!this.now; }

  // `by` is the man who has him, if there is one in reach; `done` is what follows
  start(by, words, done) {
    if (this.now) return;
    const g = this.game, p = g.player;
    g.takedown.cancel();
    p.low = false;
    p.reloading = 0;
    p.using = null;
    p.doing = null;
    // turned round, so that the man comes up behind him
    const yaw = by ? Math.atan2(p.pos.x - by.pos.x, p.pos.z - by.pos.z) : p.yaw;
    this.now = { by, done, words, t: 0, yaw, was: p.yaw, brain: by?.brain, after: by?.after, card: false, armed: p.weapon };
    // whatever he had is out of his hand
    p.select(0);
    if (by) {
      by.brain = (o, dt) => this.#guard(o, dt);
      by.after = () => this.#cuff(by.person);
    }
    g.sound.tone(220, 0.25, 0.25, 140);
    g.hud.toast(words);
  }

  cancel() {
    const n = this.now;
    if (!n) return;
    this.now = null;
    this.game.player.select(n.armed);
    this.game.player.person.model.position.y = 0;
    if (n.by) { n.by.brain = n.brain; n.by.after = n.after; }
    if (n.card && !n.over) this.game.story.uncut();
  }

  // he walks round behind
  #guard(o, dt) {
    const g = this.game, p = g.player, n = this.now;
    if (!n) return;
    const x = p.pos.x - Math.sin(n.yaw) * 0.62, z = p.pos.z - Math.cos(n.yaw) * 0.62;
    const d = Math.hypot(x - o.pos.x, z - o.pos.z);
    if (d > 0.18 && n.t < 2.6) o.walkTo(x, z, Math.min(2.6, 0.6 + d), dt, g.world);
    else {
      o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world);
      o.yaw += wrap(Math.atan2(p.pos.x - o.pos.x, p.pos.z - o.pos.z) - o.yaw) * Math.min(1, dt * 8);
      o.person.move(0, ease(n.t, 2.1, 2.7) * 0.7);
    }
  }

  // his hands on the other's wrists
  #cuff(person) {
    const n = this.now;
    if (!n || n.t < 2.4) return;
    const k = ease(n.t, 2.4, 2.9), mine = this.game.player.person;
    for (const side of ['L', 'R']) {
      const wrist = mine.bones[`${side}_Hand`];
      wrist.updateWorldMatrix(true, false);
      wrist.getWorldPosition(at);
      const fx = Math.sin(n.yaw), fz = Math.cos(n.yaw);
      setHand(person, side, at.clone().addScaledVector(UP, 0.05), new THREE.Vector3(fx, -0.4, fz).normalize(), UP.clone().negate(), new THREE.Vector3(-fz, -0.3, fx), k);
      curl(person, side, [0.5, 0.7, 0.8, 0.8, 0.8], k);
    }
  }

  // round to the side of him, to watch it happen
  frame(camera) {
    const n = this.now;
    if (!n || n.card) return;
    const g = this.game, p = g.player;
    if (!n.eye) n.eye = camera.position.clone();
    if (n.t < 2.35) {
      const a = n.yaw + 1.05 - n.t * 0.09, k = ease(n.t, 0, 1);
      at.set(p.pos.x + Math.sin(a) * 2.7, p.pos.y + 1.2, p.pos.z + Math.cos(a) * 2.7);
      camera.position.lerpVectors(n.eye, at, k);
      camera.lookAt(p.pos.x, p.pos.y + 0.95 - 0.2 * ease(n.t, 0.9, 1.7), p.pos.z);
    } else if (n.t < 3.7) {
      // close, over the back of him: the cuffs going on
      const a = n.yaw + Math.PI - 0.95 + (n.t - 2.35) * 0.05, far = 1.05;
      camera.position.set(p.pos.x + Math.sin(a) * far, p.pos.y + 0.92, p.pos.z + Math.cos(a) * far);
      camera.lookAt(p.pos.x - Math.sin(n.yaw) * 0.16, p.pos.y + 0.52, p.pos.z - Math.cos(n.yaw) * 0.16);
    } else {
      // and back, from low down in front, both of them against the street
      const a = n.yaw - 0.4, far = 2.5 + (n.t - 3.7) * 0.25;
      camera.position.set(p.pos.x + Math.sin(a) * far, p.pos.y + 0.55, p.pos.z + Math.cos(a) * far);
      camera.lookAt(p.pos.x, p.pos.y + 1.05, p.pos.z);
    }
  }

  // after his own animation has had its say
  update(dt) {
    const n = this.now;
    if (!n) return;
    const g = this.game, p = g.player, person = p.person;
    n.t += dt;
    p.vel.set(0, 0, 0);
    p.yaw = n.was + wrap(n.yaw - n.was) * ease(n.t, 0, 0.6);
    person.root.rotation.y = p.yaw;
    const down = ease(n.t, 0.9, 1.7);
    person.move(0, 0);
    kneel(person, p.yaw, p.pos.y, down);
    // up, and then drawn round to the small of his back
    const back = ease(n.t, 2.3, 2.9);
    surrender(person, p.yaw, ease(n.t, 0, 0.55) * (1 - back));
    if (back > 0) {
      const fx = Math.sin(n.yaw), fz = Math.cos(n.yaw);
      person.bones.Pelvis.updateWorldMatrix(true, false);
      person.bones.Pelvis.getWorldPosition(hip);
      for (const [side, s] of [['R', 1], ['L', -1]]) {
        at.set(hip.x - fx * 0.2 - fz * 0.05 * s, hip.y + 0.12, hip.z - fz * 0.2 + fx * 0.05 * s);
        setHand(person, side, at, new THREE.Vector3(fz * s, -0.5, -fx * s).normalize(), new THREE.Vector3(-fx, 0, -fz), new THREE.Vector3(-fz * s - fx, 0, fx * s - fz), back);
        curl(person, side, OPEN, back);
      }
    }
    if (!n.card && n.t > 5.3) {
      n.card = true;
      g.story.cut('CAUGHT', n.words);
    }
    if (n.t > 6.4) {
      const { done } = n;
      n.over = !!done;           // whoever is next takes the card down
      this.cancel();
      done?.();
    }
  }
}

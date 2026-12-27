// The knife from behind: a hand over his mouth and the blade in his back, or one
// fast blow down into the neck. Both bodies are posed by hand over the motion
// capture, the two of them locked together until he is lowered.
import * as THREE from 'three';
import { setHand, curl, inHand, WRAP } from './holds.js';
import { WEAPONS } from './arsenal.js';
import { clamp, wrap } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);
const KNIFE = WEAPONS.findIndex((w) => w.id === 'knife');
const ease = (t, from, to) => { const k = clamp((t - from) / (to - from), 0, 1); return k * k * (3 - 2 * k); };
const CLASP = [0.25, 0.35, 0.4, 0.4, 0.45];

export function bone(person, name, out = new THREE.Vector3()) {
  const b = person.bones[name];
  b.updateWorldMatrix(true, false);
  return b.getWorldPosition(out);
}

export class Takedown {
  constructor(game) {
    this.game = game;
    this.now = null;
  }

  get active() { return !!this.now; }

  // someone close whose back is to him, out in the city
  unaware() {
    const p = this.game.player.pos;
    return this.game.crowd.peds.find((o) => {
      if (!o.fighting || o.ragdoll || o.held || o.hostile || o.state === 'flee' || o.cop || o.post?.seat || Math.hypot(o.pos.x - p.x, o.pos.z - p.z) > 1.5) return false;
      return Math.abs(wrap(Math.atan2(p.x - o.pos.x, p.z - o.pos.z) - o.yaw)) > 2;
    });
  }

  // out in the city, crouched with the knife in hand. true if it happened
  street(kind) {
    const g = this.game, p = g.player;
    if (this.now || g.ops.job || p.car || p.dead || !p.low || p.weapon !== KNIFE) return false;      // a job has its own
    const ped = this.unaware();
    if (!ped) return false;
    this.start(ped, kind, true, () => g.police.offence('killing', { victim: ped }));
    return true;
  }

  // `kind`: grab (silent), quick, or front; without a knife a grab is a choke hold
  start(ped, kind, knife, done) {
    const g = this.game, p = g.player;
    const front = kind === 'front';
    if (front) { knife = false; ped.yaw = Math.atan2(p.pos.x - ped.pos.x, p.pos.z - ped.pos.z); }
    const quick = kind === 'quick' && knife;
    const yaw = ped.yaw;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
    const stand = ped.pos.clone().addScaledVector(fwd, front ? 0.72 : quick ? -0.46 : -0.36);
    const n = this.now = { ped, quick, front, knife, done, yaw, face: front ? yaw + Math.PI : yaw, fwd, right, stand, from: p.pos.clone(), turn: p.yaw, t: 0, hit: false, time: front ? 0.75 : quick ? 1 : knife ? 2.35 : 2.8, sag: 0, brain: ped.brain };
    ped.chat = ped.act = null;
    ped.brain = (o) => { o.person.move(0, n.sag); o.pos.y = g.world.floorAt(o.pos.x, o.pos.z); };
    ped.after = () => this.#victim(n);
    p.low = false;
    p.reloading = 0;
    p.using = null;
    if (knife) p.weapon = KNIFE;
    g.arsenal.swing = null;
    g.sound.burst(0.14, 0.12, 900, 250, 'bandpass');
  }

  cancel() {
    const n = this.now;
    if (!n) return;
    this.now = null;
    n.ped.brain = n.brain;
    n.ped.after = null;
  }

  // moves him instead of the sticks, while it lasts
  step(dt) {
    const n = this.now;
    if (!n) return false;
    const g = this.game, p = g.player, person = p.person;
    const { ped, t } = n;
    if (p.dead || !g.crowd.peds.includes(ped) || ped.ragdoll) { this.cancel(); return false; }
    n.t += dt;
    const k = ease(n.t, 0, 0.2);
    p.pos.lerpVectors(n.from, n.stand, k);
    p.pos.y = g.world.floorAt(p.pos.x, p.pos.z);
    p.yaw = n.turn + wrap(n.face - n.turn) * k;
    p.vel.set(0, 0, 0);
    person.root.rotation.set(0, p.yaw, 0);
    n.sag = n.quick || n.front ? 0 : ease(n.t, 1.15, n.time - 0.15);
    person.move(0, n.sag * 0.85);
    person.root.visible = true;
    person.tick(dt);
    this.#attacker(n);

    const strike = n.front ? 0.3 : n.quick ? 0.42 : n.knife ? 0.95 : 1.5;
    if (!n.hit && t + dt >= strike) this.#land(n);
    if (n.t >= n.time) this.#finish(n);
    return true;
  }

  #attacker(n) {
    const g = this.game, person = g.player.person, { fwd, right, t } = n;
    const them = n.ped.person;
    const back = fwd.clone().negate();
    const left = right.clone().negate();
    g.arsenal.hide();
    if (n.front) {
      // the right hand back past the ear and through the point of the jaw
      const jaw = bone(them, 'Head').addScaledVector(fwd, 0.07).addScaledVector(UP, -0.05);
      const wind = jaw.clone().addScaledVector(right, -0.34).addScaledVector(fwd, 0.6).addScaledVector(UP, -0.08);
      const through = jaw.clone().addScaledVector(right, 0.14).addScaledVector(fwd, -0.06);
      const at = wind.lerp(t < 0.3 ? jaw : through, ease(t, 0.16, 0.3));
      const w = ease(t, 0.02, 0.16) * (1 - ease(t, 0.42, 0.7));
      setHand(person, 'R', at, back, UP.clone().negate(), left.clone().addScaledVector(UP, -0.6), w);
      curl(person, 'R', WRAP, w);
      return;
    }
    if (n.quick) {
      // left hand takes his shoulder, the right comes up and drives down
      const w = ease(t, 0.06, 0.24) * (1 - ease(t, 0.7, 0.95));
      const shoulder = bone(them, 'L_UpperArm').addScaledVector(UP, 0.07).addScaledVector(fwd, -0.07);
      setHand(person, 'L', shoulder, fwd, UP.clone().negate(), left.clone().addScaledVector(UP, -0.7), w);
      curl(person, 'L', CLASP, w);
      const neck = bone(them, 'Neck');
      const high = neck.clone().addScaledVector(right, 0.2).addScaledVector(fwd, -0.22).addScaledVector(UP, 0.34);
      const down = neck.clone().addScaledVector(right, 0.09).addScaledVector(fwd, -0.1).addScaledVector(UP, 0.07);
      const at = high.lerp(down, ease(t, 0.34, 0.43)).addScaledVector(UP, ease(t, 0.62, 0.8) * 0.18);
      setHand(person, 'R', at, fwd, right, right.clone().addScaledVector(back, 0.4), ease(t, 0.08, 0.3) * (1 - ease(t, 0.75, 0.98)));
    } else {
      // an arm round, the hand over his mouth
      const w = ease(t, 0.14, 0.42) * (1 - ease(t, n.time - 0.4, n.time - 0.05));
      const mouth = bone(them, 'Head').addScaledVector(fwd, 0.105).addScaledVector(UP, 0.035);
      const wrist = mouth.clone().addScaledVector(left, 0.078).addScaledVector(fwd, 0.028);
      setHand(person, 'L', wrist, right, back, left.clone().addScaledVector(UP, -0.55), w);
      curl(person, 'L', CLASP, w);
      const spine = bone(them, 'Spine1');
      if (n.knife) {
        // drawn back, then in under the ribs
        const drawn = spine.clone().addScaledVector(right, 0.22).addScaledVector(fwd, -0.44);
        const home = spine.clone().addScaledVector(right, 0.08).addScaledVector(fwd, -0.22);
        const at = drawn.lerp(home, ease(t, 0.86, 0.97) - ease(t, 1.45, 1.75) * 0.8);
        setHand(person, 'R', at, UP.clone().negate(), left, right.clone().addScaledVector(back, 0.6), ease(t, 0.45, 0.75) * (1 - ease(t, 1.8, 2.2)));
      } else {
        // the other arm locks it off behind his neck
        const at = bone(them, 'Neck').addScaledVector(right, 0.1).addScaledVector(fwd, -0.09).addScaledVector(UP, 0.04);
        setHand(person, 'R', at, UP, fwd, right.clone().addScaledVector(UP, -0.5), ease(t, 0.3, 0.6) * (1 - ease(t, n.time - 0.4, n.time - 0.05)));
      }
    }
    if (n.knife) {
      const model = g.arsenal.models.knife;
      model.visible = true;
      curl(person, 'R', WRAP);
      inHand(person, 'knife', model, 'R');
    }
  }

  // what it does to him, over his own standing pose
  #victim(n) {
    const them = n.ped.person, { fwd, right, t } = n;
    if (n.front) {
      // the head goes round with it, and the knees go
      const k = ease(t, 0.29, 0.4);
      them.lean('Head', UP, -0.9 * k);
      them.lean('Head', right, 0.35 * k);
      them.lean('Spine1', right, 0.3 * ease(t, 0.34, 0.6));
      return;
    }
    if (n.quick) {
      const k = ease(t, 0.41, 0.55);
      them.lean('Spine1', right, -0.4 * k);
      them.lean('Head', right, -0.5 * k);
      return;
    }
    const taken = ease(t, 0.2, 0.45);
    const limp = ease(t, 1.1, 1.7);
    const fight = taken * (1 - limp) * Math.sin(t * 23) * 0.06;
    them.lean('Head', right, taken * 0.36 - limp * 0.6 + fight);
    them.lean('Spine2', right, taken * 0.2 - limp * 0.34 - fight);
    them.lean('Spine', fwd, fight);
    // both his hands come up to pull the arm off
    const grip = ease(t, 0.34, 0.6) * (1 - limp);
    if (grip <= 0) return;
    const mouth = bone(them, 'Head').addScaledVector(fwd, 0.14).addScaledVector(UP, -0.07 - Math.abs(fight));
    const back = fwd.clone().negate();
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const out = right.clone().multiplyScalar(s);
      setHand(them, side, mouth.clone().addScaledVector(out, 0.11), out.clone().negate().addScaledVector(UP, 0.5), back, out.clone().addScaledVector(UP, -1), grip);
      curl(them, side, CLASP, grip);
    }
  }

  #land(n) {
    const g = this.game, them = n.ped.person;
    n.hit = true;
    if (n.knife) {
      const at = bone(them, n.quick ? 'Neck' : 'Spine1').addScaledVector(n.fwd, -0.1);
      g.gore.spray(at, n.fwd.clone().negate(), n.quick ? 16 : 9, n.quick ? 0.55 : 0.4);
      g.sound.sample(g.sound.thud, 0.55, 1.35);
    } else g.sound.sample(g.sound.thud, n.front ? 0.7 : 0.35, n.front ? 1.1 : 0.8);
    g.ops.din(n.front ? 0.4 : n.quick ? 0.52 : 0.12);
    g.player.shake = Math.min(1, g.player.shake + (n.quick ? 0.16 : 0.06));
  }

  #finish(n) {
    const g = this.game, { ped, fwd } = n;
    this.now = null;
    ped.brain = n.brain;
    ped.after = null;
    ped.hostile = false;
    const push = fwd.clone().multiplyScalar(n.front ? -1.7 : n.quick ? 1.3 : -0.1).setY(n.front ? 0.3 : n.quick ? 0.1 : -0.2);
    if (n.knife) {
      ped.die(push, 0.9);
      g.gore.splash(ped.pos.x, ped.pos.z, 0.35, 0.8);
    } else {
      ped.health.outCold = 900;
      ped.fling(push);
    }
    n.done?.();
  }
}

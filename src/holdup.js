// What people do when a gun is pointed at them: most put their hands up, some
// run, and now and then one has a gun of their own. Police are far likelier to
// draw than anyone else.
import * as THREE from 'three';
import { clamp, damp, wrap } from './util.js';
import { surrender } from './holds.js';
import { WEAPONS } from './arsenal.js';

const RANGE = 22;
const aim = new THREE.Vector3(), to = new THREE.Vector3();
// chance of drawing, and of giving up; whatever is left, they run
const NERVE = { police: [0.72, 0.28], tactical: [0.85, 0.15], security: [0.45, 0.45], other: [0.11, 0.76] };

export class Holdup {
  constructor(game) {
    this.game = game;
    this.aimed = null;
    this.long = 0;
  }

  update(dt) {
    const { game } = this, p = game.player;
    const armed = p.aiming && !p.car && !p.dead && WEAPONS[p.weapon].kind === 'gun';
    game.crowd.armed = armed;
    const on = armed ? this.#under() : null;
    if (on !== this.aimed) { this.aimed = on; this.long = 0; }
    if (!on) return;
    this.long += dt;
    // a moment to take in what they are looking at
    if (this.long > 0.3) this.#react(on);
  }

  // whoever the sights are on
  #under() {
    const { game } = this, cam = game.camera;
    cam.getWorldDirection(aim);
    let best = null, close = 1;
    for (const ped of game.crowd.peds) {
      if (!ped.fighting || ped.ragdoll || ped.rising) continue;
      to.set(ped.pos.x, ped.pos.y + 1.2, ped.pos.z).sub(cam.position);
      const far = to.length();
      if (far > RANGE) continue;
      const off = Math.acos(clamp(to.dot(aim) / far, -1, 1)) / (Math.atan(0.5 / far) + 0.015);
      if (off < close && game.police.sees(game.player.pos, ped.pos)) { close = off; best = ped; }
    }
    return best;
  }

  #react(ped) {
    const { game } = this;
    if (ped.held || ped.gunman || ped.protected) return;
    // somebody with business of their own, or an officer already on the job
    if (ped.brain && !ped.cop) return;
    if (ped.cop && game.police.level >= 2) return;
    const [draw, give] = NERVE[ped.cop && ped.role !== 'tactical' ? 'police' : ped.role] || NERVE.other;
    ped.nerve ??= Math.random();
    ped.chat = ped.act = ped.react = null;
    ped.stare = 0;
    if (ped.nerve < draw) this.#draw(ped);
    else if (ped.nerve < draw + give) this.#yield(ped);
    else {
      ped.state = 'flee';
      ped.timer = 9;
      ped.threat.copy(game.player.pos);
    }
  }

  #face(ped, dt, rate) {
    const at = this.game.player.at;
    ped.yaw += wrap(Math.atan2(at.x - ped.pos.x, at.z - ped.pos.z) - ped.yaw) * damp(rate, dt);
  }

  // hands up, and they stay up while the gun is on them
  #yield(ped) {
    const { game } = this;
    const was = ped.brain;
    let up = 0, left = 2.5, long = 0;
    ped.held = true;
    ped.state = 'walk';
    game.hud.toast(ped.cop ? '“Easy. Nobody has to get hurt.”' : '“Don’t shoot! Please!”');
    ped.brain = (o, dt) => {
      const aimed = this.aimed === o;
      left = aimed ? 2.5 : left - dt;
      if (aimed && (long += dt) > 4 && !o.told) { o.told = true; game.police.offence('brandish', { victim: o }); }
      up = clamp(up + (left > 0 ? dt * 3.5 : -dt * 2), 0, 1);
      this.#face(o, dt, 7);
      o.walkTo(o.pos.x, o.pos.z, 0, dt, game.world);
      o.after = (q) => surrender(q.person, q.yaw, up, q.cop);
      if (up > 0 || left > 0) return;
      o.held = false;
      o.brain = was;
      o.after = null;
      if (!was) {
        o.state = 'flee';
        o.timer = 8;
        o.threat.copy(game.player.pos);
        o.edge = null;
      }
    };
  }

  #draw(ped) {
    const { game } = this;
    ped.gunman = true;
    ped.state = 'walk';
    if (ped.cop) {
      game.hud.toast('“Drop the weapon! Now!”');
      // they are looking right at him
      game.police.report({ kind: 'armed', id: ++game.police.event, at: game.player.at.clone(), seen: game.police.describe(6), police: true });
      game.police.join(ped);
      return;
    }
    game.hud.toast('They have a gun!');
    ped.hostile = ped.keep = true;
    const way = new THREE.Vector3();
    let time = 0, shot = 1.1;
    ped.brain = (o, dt) => {
      const p = game.player, at = p.at;
      const d = Math.hypot(at.x - o.pos.x, at.z - o.pos.z);
      time += dt;
      this.#face(o, dt, 9);
      // close enough to hit, not so close as to be grabbed
      const step = d > 15 ? 2.6 : d < 3.5 ? -1.4 : 0;
      o.walkTo(o.pos.x + (at.x - o.pos.x) / (d || 1) * step, o.pos.z + (at.z - o.pos.z) / (d || 1) * step, Math.abs(step), dt, game.world);
      this.#face(o, dt, 14);
      way.set(at.x - o.pos.x, at.y - o.pos.y - 0.2, at.z - o.pos.z).normalize();
      // reaching for it, then it is out
      o.after = time > 0.3 ? (q) => game.guns.arm(q, way) : null;
      if (time > 1 && (shot -= dt) <= 0 && game.police.sees(o.pos, at)) {
        shot = 1 + Math.random() * 0.9;
        game.enemyShot(o, d, 7);
        game.crowd.scare(o.pos);
      }
      if (p.dead || d > 40 || time > 45) {
        o.brain = o.after = null;
        o.hostile = o.keep = o.gunman = false;
        o.state = 'flee';
        o.timer = 8;
        o.threat.copy(p.pos);
        o.edge = null;
      }
    };
  }
}

// Shots and beatings that are not all about him. A bullet from anyone's gun goes
// where the barrel points and stops in whatever it meets first: a car, a wall, or
// somebody who was only walking past. A crew holding a block picks on people who
// come by; somebody rings it in, and the officers who turn up shoot back.
import * as THREE from 'three';
import { ROLES } from './people.js';
import { clamp, pick, wrap } from './util.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const PISTOL = { id: 'pistol', kind: 'gun' };
const UP = new THREE.Vector3(0, 1, 0);

export class Crossfire {
  constructor(game) {
    this.game = game;
    this.law = [];            // officers sent to a crew, not to him
    this.fight = null;        // { x, z, foes, rung }
    this.seen = { shots: 0, bystanders: 0, beaten: 0, sent: 0 };
  }

  // one bullet. foe: the player or a ped. true if it reached whoever it was meant for
  shot(who, foe, { damage = 8, power = 34, far = 0 } = {}) {
    const g = this.game, p = g.player, him = foe === p, at = him ? p.at : foe.pos;
    const d = far || flat(who.pos, at), pace = him ? (p.car ? p.car.speed : Math.hypot(p.vel.x, p.vel.z)) : foe.person.gait?.speed || 0;
    const true_ = Math.random() < clamp(0.75 - d * 0.022 - pace * 0.025, 0.07, 0.8) * (1 - 0.55 * (who.health?.arm || 0));
    const from = who.pos.clone().add(new THREE.Vector3(Math.sin(who.yaw) * 0.6, 1.45, Math.cos(who.yaw) * 0.6));
    const to = new THREE.Vector3(at.x, at.y + (him && p.low ? 0.7 : 1.1), at.z);
    // a miss goes by him, not into the air beside the gun
    if (!true_) { const s = (Math.random() < 0.5 ? -1 : 1) * (0.55 + Math.random() * (0.5 + d * 0.05)), nx = -(at.z - who.pos.z) / (d || 1), nz = (at.x - who.pos.x) / (d || 1); to.x += nx * s; to.z += nz * s; to.y += Math.random() * 1.1 - 0.5; }
    const dir = to.clone().sub(from), reach = dir.length();
    dir.divideScalar(reach || 1);
    const hit = p.trace(from, dir, true_ && him ? reach : 90, who);
    const met = hit.type && (hit.t < reach - 0.5 || !(true_ && him));
    const end = met ? from.clone().addScaledVector(dir, hit.t) : him && true_ ? to : from.clone().addScaledVector(dir, 90);
    if (!g.guns.enemy(who, end)) { g.fx.tracer(from, end); g.fx.flash(from, 4, 0xffc27a); }
    g.sound.shot('pistol', from.distanceTo(g.camera.position));
    g.crowd.scare(who.pos, 30, who);
    this.seen.shots++;
    const his = him && p.car && hit.target === p.car;
    if (his || him && true_ && !p.car && !(met && hit.type !== 'ground')) { this.#reached(who, his ? end : to, from, damage); return true; }
    if (!met) return false;
    if (hit.type === 'ped') {
      const other = hit.target, was = other.alive;
      g.hurtPed(other, power * (hit.head ? 2.2 : 1), dir.clone().multiplyScalar(1.4).setY(1), { weapon: PISTOL, point: end, dir }, false);
      if (other !== foe && !other.cop && !other.hostile) { this.seen.bystanders++; if (was && other.alive) { other.threat.copy(who.pos); } }
      return other === foe;
    }
    if (hit.type === 'car') { g.harm(hit.target, damage * 1.6); g.bullets.car(hit.target, end, dir, power); g.fx.sparks(end.x, end.y, end.z, 3); return false; }
    g.fx.dust(end.x, end.y, end.z, 0x9a948a, 2);
    g.gore.hole(end, hit.type === 'ground' ? UP : hit.normal || g.bullets.facing(dir));
    return false;
  }

  // it is the player it hit: where on him, and which way to turn
  #reached(who, to, from, damage) {
    const g = this.game, p = g.player, r = Math.random();
    g.hud.from(who.pos);
    const part = r < 0.08 ? 'head' : r < 0.45 ? 'chest' : r < 0.62 ? 'belly' : r < 0.72 ? 'arm_l' : r < 0.82 ? 'arm_r' : r < 0.91 ? 'leg_l' : 'leg_r';
    if (p.car) {
      g.harm(p.car, damage * 1.4);
      g.bullets.car(p.car, to, to.clone().sub(from).normalize(), damage);
      if (Math.random() < 0.3) p.hurt(damage * 0.6, { part, kind: 'bullet', weapon: 'pistol' });
      return;
    }
    p.person.flinch(part, to.clone().sub(from).normalize(), 4.5);
    p.hurt(damage, { part, kind: 'bullet', weapon: 'pistol' });
  }

  // ---- a crew on a corner ----

  // whoever is nearest and has done nothing to deserve it
  prey(from, reach = 11) {
    let best = null, near = reach;
    for (const q of this.game.crowd.peds) {
      if (!q.fighting || q.hostile || q.cop || q.keep || q.brain || q.held || q.role === 'gang') continue;
      const d = flat(q.pos, from);
      if (d < near && this.game.police.sees(from, q.pos)) { near = d; best = q; }
    }
    return best;
  }

  begin(x, z, foes) {
    this.fight = { x, z, foes, wait: 3 + Math.random() * 4, hurt: 0, rung: -1 };
    // somebody is on their way past, whether or not he is there to see it
    const { crowd, cast } = this.game, a = Math.random() * 6.3, px = x + Math.cos(a) * 7, pz = z + Math.sin(a) * 7;
    if (!this.game.world.inBuilding(px, pz, 0.4)) crowd.add(cast.make(pick(ROLES.civilian)), px, pz);
  }

  // standing about, until somebody comes past
  loiter(armed) {
    const rough = this.game.jobs.thug(armed), g = this.game;
    return (t, dt) => {
      if (t.prey && !(t.prey.fighting && flat(t.prey.pos, t.pos) < 26 && g.crowd.peds.includes(t.prey))) { t.prey = null; t.after = null; }
      if (t.prey) { rough(t, dt); return; }
      const f = this.fight, back = f && flat(t.pos, f) > 3;
      if (back) t.walkTo(f.x, f.z, 1.3, dt, g.world); else t.walkTo(t.pos.x, t.pos.z, 0, dt, g.world);
    };
  }

  // two officers on foot from round the corner, whose business is the crew
  #send(f) {
    const g = this.game;
    this.seen.sent++;
    for (let i = 0; i < 2; i++) {
      const spot = g.crowd.spot({ x: f.x, z: f.z }, 38, 62);
      if (!spot) continue;
      const o = g.crowd.add(g.cast.make(pick(ROLES.police)), spot.x, spot.z);
      o.keep = true; o.cop = true; o.role = 'police'; o.hp = 90;
      o.brain = this.#lawman(f);
      this.law.push(o);
    }
  }

  #lawman(f) {
    const g = this.game, aim = new THREE.Vector3();
    let shot = 0.8 + Math.random(), path = [], aimed = null, stuck = 0, last = 1e9;
    return (o, dt) => {
      let foe = null, near = 1e9;
      for (const q of f.foes) { const d = flat(q.pos, o.pos); if (q.fighting && d < near) { near = d; foe = q; } }
      o.after = null;
      if (!foe) { o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world); return; }
      shot -= dt;
      if (near < 20 && g.police.sees(o.pos, foe.pos)) {
        if (!foe.prey || foe.prey.cop !== true) foe.prey = o;
        o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world);
        o.yaw += wrap(Math.atan2(foe.pos.x - o.pos.x, foe.pos.z - o.pos.z) - o.yaw) * Math.min(1, dt * 9);
        aim.set(foe.pos.x - o.pos.x, 0, foe.pos.z - o.pos.z).normalize();
        o.after = (p) => g.guns.arm(p, aim);
        if (shot <= 0) { shot = 1 + Math.random() * 0.9; this.shot(o, foe); }
        return;
      }
      // the same way round until they have moved off, or it is getting him nowhere
      if (near < last - 0.5) { last = near; stuck = 0; } else stuck += dt;
      if (!aimed || flat(aimed, foe.pos) > 14 || stuck > 7) {
        aimed = { x: foe.pos.x, z: foe.pos.z }; last = near; stuck = 0;
        path = g.nav.route(o.pos, foe.pos);
        // (not back to a corner he is already past)
        if (path.length > 1 && Math.hypot(path[1][0] - o.pos.x, path[1][1] - o.pos.z) < Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1]) + 1.5) path.shift();
      }
      while (path.length > 1 && Math.hypot(path[0][0] - o.pos.x, path[0][1] - o.pos.z) < 3.2) path.shift();
      const [x, z] = path.length > 1 ? path[0] : [foe.pos.x, foe.pos.z];
      o.walkTo(x, z, 4.2, dt, g.world);
    };
  }

  end() {
    this.fight = null;
    for (const o of this.law) { o.keep = false; o.brain = null; o.after = null; }
    this.law.length = 0;
  }

  update(dt) {
    const f = this.fight, g = this.game;
    if (!f) return;
    const able = f.foes.filter((q) => q.fighting);
    if (!able.length) { if ((f.over = (f.over || 0) + dt) > 5) this.end(); return; }
    if ((f.wait -= dt) <= 0) {
      f.wait = 5 + Math.random() * 7;
      const who = this.prey(able[0].pos, 13);
      if (who) for (const q of able) if (!q.prey && !q.hostile && (q === able[0] || Math.random() < 0.6)) q.prey = who;
    }
    if (able.some((q) => q.prey && !q.prey.cop)) f.hurt += dt;
    // someone across the street is already on the phone
    if (f.rung < 0 && f.hurt > 5) f.rung = 14 + Math.random() * 10;
    if (f.rung > 0 && (f.rung -= dt) <= 0) { f.rung = 0; if (!g.police.level) this.#send(f); }
  }
}

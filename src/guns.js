// Shooting: spread that grows as you hold the trigger, recoil, range, headshots,
// the flash and shell from the barrel, the crosshair, a soft lock for a
// trackpad, and the pistols in other people's hands.
import * as THREE from 'three';
import { clamp, damp, wrap } from './util.js';
import { WEAPONS } from './arsenal.js';
import { aimPistol } from './arms.js';

const CASES = 48;
const UP = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3(), w2 = new THREE.Vector3(), way = new THREE.Vector3();
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
const $ = (id) => document.getElementById(id);

export class Guns {
  constructor(game) {
    this.game = game;
    this.pending = null;
    this.held = new Map();       // ped -> the pistol in their hand
    this.mark = 0;
    this.tips = {};
    for (const [id, model] of Object.entries(game.arsenal.models)) {
      const box = new THREE.Box3().setFromObject(model);
      // guns point down -z, with the barrel along the top
      this.tips[id] = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y - 0.035, box.min.z);
    }
    const brass = new THREE.CylinderGeometry(0.009, 0.009, 0.038, 6).rotateX(Math.PI / 2);
    this.shells = new THREE.InstancedMesh(brass, new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.9, roughness: 0.35 }), CASES);
    this.shells.frustumCulled = false;
    this.shells.count = 0;
    game.scene.add(this.shells);
    this.cases = [];
    this.next = 0;
  }

  reset() {
    for (const c of this.cases) c.life = 0;
    this.pending = null;
  }

  // ---- the player's trigger ----

  fire(gun) {
    const { game } = this, p = game.player, cam = game.camera;
    const dir = cam.getWorldDirection(new THREE.Vector3());
    // nothing between the eye and him counts
    const skip = Math.max(0, p.pos.clone().setY(p.pos.y + 1.4).sub(cam.position).dot(dir) + 0.3);
    const eye = cam.position.clone().addScaledVector(dir, skip);
    const speed = Math.hypot(p.vel.x, p.vel.z);
    const steady = (p.aiming ? gun.tight : gun.spread) * (1 + Math.min(1.4, speed * 0.3)) * (p.grounded ? 1 : 2.2) * (p.low ? 0.65 : 1);
    const cone = (steady + (p.bloom || 0)) * (1 + 1.4 * p.shaky);
    const ends = [];
    let landed = false, killed = false;
    for (let i = 0; i < gun.pellets; i++) {
      const d = dir.clone();
      d.x += (Math.random() - 0.5) * cone * 2;
      d.y += (Math.random() - 0.5) * cone * 2;
      d.z += (Math.random() - 0.5) * cone * 2;
      d.normalize();
      const hit = p.trace(eye, d, 180);
      const at = eye.clone().addScaledVector(d, hit.t);
      ends.push(at);
      game.police.shot(eye, d, hit.t);
      this.#loose(eye, d, hit.t, gun);
      const [near, far, least] = gun.range;
      const power = gun.damage * clamp(1 - (hit.t - near) / (far - near) * (1 - least), least, 1);
      if (hit.type === 'ped') {
        const ped = hit.target, was = ped.alive;
        game.hurtPed(ped, power * (hit.head ? gun.head : 1), d.clone().multiplyScalar(gun.id === 'shotgun' ? 2.4 : 1.5).setY(1.2), { weapon: gun, point: at, dir: d });
        landed = true;
        if (was && !ped.alive) { killed = true; if (hit.head) this.head = true; }
      } else if (hit.type === 'car') {
        hit.target.byPlayer = true;
        hit.target.blame = game.fleet.time;
        game.harm(hit.target, power);
        game.bullets.car(hit.target, at, d, power);
        game.fx.sparks(at.x, at.y, at.z, 4);
        if (i < 2) game.sound.tone(2400 + Math.random() * 900, 0.04, 0.05, 700);
      } else if (hit.type) {
        game.fx.dust(at.x, at.y, at.z, 0x9a948a, 2);
        if (hit.type === 'wall' && Math.random() < 0.5) game.fx.sparks(at.x, at.y, at.z, 2);
        game.gore.hole(at, hit.type === 'ground' ? UP.clone() : hit.normal || game.bullets.facing(d));
      }
    }
    this.pending = { gun, ends };
    // the kick: some of it settles back, the rest he has to pull down
    const hard = p.aiming ? 0.75 : 1;
    const kick = gun.kick * hard * (p.low ? 0.7 : 1);
    p.camPitch -= kick;
    p.camYaw += (Math.random() - 0.5) * gun.sway * hard;
    p.recoil = (p.recoil || 0) + kick * 0.7;
    p.bloom = Math.min(gun.most, (p.bloom || 0) + gun.bloom);
    p.shake = Math.min(1, p.shake + (gun.id === 'shotgun' ? 0.35 : 0.07));
    if (landed) this.#marker(killed);
    game.sound.shot(gun.id);
    game.crowd.scare(p.pos);
    if (!game.police.quiet) {
      game.police.quiet = 4;
      game.police.offence('shots');
    }
  }

  // loose things on the ground are thrown about by a hit
  #loose(eye, dir, reach, gun) {
    for (const d of this.game.damage.debris) {
      v.copy(d.object.position).sub(eye);
      const along = v.dot(dir);
      if (along < 0 || along > reach) continue;
      if (v.addScaledVector(dir, -along).length() > d.radius + 0.15) continue;
      d.vel.addScaledVector(dir, gun.id === 'shotgun' ? 1.4 : 3);
      d.vel.y += 1.2;
      this.game.physics.setVelocity(d.thing, d.vel);
    }
  }

  // where the barrel ends, as the gun is held this frame
  #muzzle(id, model, out) {
    model.updateMatrixWorld(true);
    return out.copy(this.tips[id]).applyMatrix4(model.matrixWorld);
  }

  // called once the arms are posed, so the flash sits on the barrel
  effects() {
    const shot = this.pending;
    if (!shot) return;
    this.pending = null;
    const { game } = this, { gun } = shot;
    const model = game.arsenal.models[gun.id];
    const tip = this.#muzzle(gun.id, model, new THREE.Vector3());
    way.set(0, 0, -1).applyQuaternion(model.quaternion);
    this.#flash(tip, way, gun.id === 'shotgun' ? 1.7 : 1);
    shot.ends.slice(0, 4).forEach((end) => game.fx.tracer(tip, end));
    // the spent case flicks out to the right
    const p = game.player;
    const rx = -Math.cos(p.yaw), rz = Math.sin(p.yaw);
    const from = tip.clone().addScaledVector(way, gun.id === 'pistol' ? -0.16 : -0.45);
    this.#case(from, new THREE.Vector3(rx * (1.6 + Math.random()) + p.vel.x, 1.6 + Math.random(), rz * (1.6 + Math.random()) + p.vel.z), gun.id === 'shotgun' ? 1.8 : 1);
  }

  #flash(at, dir, size) {
    const { fx } = this.game;
    fx.flash(at, 7 * size, 0xffc27a);
    for (let i = 0; i < 3; i++) {
      v.copy(at).addScaledVector(dir, i * 0.09 * size);
      fx.fire.emit(v.x, v.y, v.z, { life: 0.045, size: (0.42 - i * 0.11) * size, color: i ? 0xff9a30 : 0xffe2a0, alpha: 0.95 });
    }
    fx.smoke.emit(at.x, at.y, at.z, { vx: dir.x * 1.2, vy: 0.5, vz: dir.z * 1.2, life: 0.7, size: 0.1 * size, grow: 0.7, color: 0x9a9894, alpha: 0.28, drag: 2 });
  }

  #case(at, vel, size) {
    const c = this.cases[this.next] || (this.cases[this.next] = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), turn: new THREE.Euler() });
    this.next = (this.next + 1) % CASES;
    c.pos.copy(at);
    c.vel.copy(vel);
    c.spin.set(Math.random() * 20, Math.random() * 20, Math.random() * 20);
    c.size = size;
    c.life = 9;
    c.rang = false;
  }

  #shellsStep(dt) {
    const world = this.game.world;
    let n = 0;
    for (const c of this.cases) {
      if (!c || c.life <= 0) continue;
      c.life -= dt;
      if (c.vel.lengthSq() > 0) {
        c.vel.y -= 11 * dt;
        c.pos.addScaledVector(c.vel, dt);
        c.turn.x += c.spin.x * dt; c.turn.y += c.spin.y * dt;
        const floor = world.floorAt(c.pos.x, c.pos.z) + 0.01;
        if (c.pos.y < floor) {
          c.pos.y = floor;
          if (!c.rang) { c.rang = true; this.game.sound.tone(4200 + Math.random() * 900, 0.015, 0.05); }
          if (c.vel.y < -1.2) { c.vel.y *= -0.35; c.vel.x *= 0.6; c.vel.z *= 0.6; } else { c.vel.set(0, 0, 0); c.turn.x = 0; }
        }
      }
      m.compose(c.pos, q.setFromEuler(c.turn), one.setScalar(c.size));
      this.shells.setMatrixAt(n++, m);
    }
    this.shells.count = n;
    this.shells.instanceMatrix.needsUpdate = true;
  }

  #marker(killed) {
    this.mark = killed ? 0.28 : 0.12;
    const el = $('hitmark');
    el.hidden = false;
    el.classList.toggle('kill', killed);
    this.game.sound.tone(killed ? 900 : 1600, 0.09, 0.05, killed ? 500 : 1600);
  }

  // ---- other people's pistols ----

  // a pistol in this person's hands, pointed `aim`; call every frame it should show
  arm(ped, aim) {
    let gun = this.held.get(ped);
    if (!gun) {
      gun = { model: this.game.arsenal.models.pistol.clone(), used: true, up: 0, kick: 0 };
      this.game.scene.add(gun.model);
      this.held.set(ped, gun);
    }
    gun.model.visible = ped.person.root.visible;
    aimPistol(ped.person, gun.model, aim, gun.up, gun.kick * gun.kick);
    gun.used = true;
  }

  // the flash and tracer of a shot from that pistol
  enemy(ped, to) {
    const gun = this.held.get(ped);
    if (!gun?.model.visible) return false;
    const tip = this.#muzzle('pistol', gun.model, new THREE.Vector3());
    way.copy(to).sub(tip).normalize();
    this.#flash(tip, way, 1);
    this.game.fx.tracer(tip, to);
    gun.kick = 1;
    return true;
  }

  // ---- every step ----

  update(dt) {
    const { game } = this, p = game.player;
    // recoil settling and the spread closing up
    if (p.recoil > 0) {
      const back = Math.min(p.recoil, p.recoil * dt * 9 + dt * 0.02);
      p.camPitch += back;
      p.recoil -= back;
    }
    p.bloom = Math.max(0, (p.bloom || 0) - dt * (p.aiming ? 0.14 : 0.09));
    this.#lock(dt);
    this.#shellsStep(dt);
    if (this.mark > 0 && (this.mark -= dt) <= 0) $('hitmark').hidden = true;
    const gun = WEAPONS[p.weapon];
    const down = p.sightK > 0.5;
    $('cross').classList.toggle('sights', down);
    $('cross').classList.toggle('dot', down && gun.id === 'rifle');
    if (gun.kind === 'gun' && !p.car) {
      const speed = Math.hypot(p.vel.x, p.vel.z);
      const cone = (p.aiming ? gun.tight : gun.spread) * (1 + Math.min(1.4, speed * 0.3)) * (p.low ? 0.65 : 1) + (p.bloom || 0);
      const gap = clamp(cone / Math.tan(game.camera.fov * Math.PI / 360) * innerHeight / 2, 3, 70);
      $('cross').style.setProperty('--gap', `${gap.toFixed(1)}px`);
    }
    for (const [ped, held] of this.held) {
      if (!game.crowd.peds.includes(ped)) { held.model.removeFromParent(); this.held.delete(ped); continue; }
      if (!ped.alive) {
        // it drops, and whatever is left in it can be picked up
        game.pickups?.drop('ammo', ped.pos.x + 0.4, ped.pos.z + 0.3, 1);
        held.model.removeFromParent();
        this.held.delete(ped);
        continue;
      }
      if (!held.used) { held.model.visible = false; held.up = 0; } else held.up = Math.min(1, held.up + dt * 6);
      held.kick = Math.max(0, held.kick - dt * 8);
      held.used = false;
    }
  }

  // drawing on someone: the sights settle on whoever is nearly under them
  #lock(dt) {
    const { game } = this, p = game.player, cam = game.camera;
    const aiming = p.aiming && !p.car && !p.dead;
    if (aiming && !this.was) {
      let best = null, close = 0.16;
      cam.getWorldDirection(way);
      for (const ped of game.crowd.peds) {
        if (!ped.alive || !(ped.hostile || ped.cop)) continue;
        v.set(ped.pos.x, ped.pos.y + 1.25, ped.pos.z).sub(cam.position);
        const far = v.length();
        if (far > 45) continue;
        const off = Math.acos(clamp(v.dot(way) / far, -1, 1));
        if (off < close && game.police.sees(p.pos, ped.pos)) { close = off; best = ped; }
      }
      this.on = best;
      this.pull = best ? 0.3 : 0;
    }
    this.was = aiming;
    if (aiming && this.pull > 0 && this.on?.alive) {
      this.pull -= dt;
      v.set(this.on.pos.x, this.on.pos.y + 1.25, this.on.pos.z).sub(cam.position).normalize();
      cam.getWorldDirection(way);
      const k = damp(14, dt);
      p.camYaw += wrap(Math.atan2(v.x, v.z) - Math.atan2(way.x, way.z)) * k;
      p.camPitch += (Math.asin(clamp(way.y, -1, 1)) - Math.asin(clamp(v.y, -1, 1))) * k;
    }
  }
}

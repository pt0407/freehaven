// Getting over things. Space at something in the way: low and thin, he puts a
// hand on it and swings his legs over; chest high and more, he takes hold of the
// edge, hauls himself up and stands on it; an iron ladder he climbs, rung by
// rung, to the roof. Running and then crouching, he slides. What he stands on up
// there (a wall, a car, a roof) holds him until he walks off it, and a long drop
// has to be rolled out of.
import * as THREE from 'three';
import { setHand } from './holds.js';
import { reach } from './ragdoll.js';
import { clamp, damp, wrap } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const span = (t, a, b) => smooth((t - a) / (b - a));
const HIGH = 3.05, STEP = 0.36;        // as high as he can catch hold of, and what he just walks up

export class Parkour {
  constructor(player) {
    this.player = player;
    this.act = null;
    this.perch = null;
    this.seen = { vault: 0, mantle: 0, ladder: 0, slide: 0, hurt: 0 };
  }

  get game() { return this.player.game; }
  get busy() { return !!this.act; }

  // ---- what is in front of him ----

  // every wall line crossed within `far` of him the way he faces, nearest first
  #lines(x, z, fx, fz, far, y) {
    const out = [];
    for (const s of this.game.world.near(x + fx * far / 2, z + fz * far / 2, far / 2 + 1)) {
      const ex = s.bx - s.ax, ez = s.bz - s.az, cross = fx * ez - fz * ex;
      if (Math.abs(cross) < 1e-9 || s.top < y + STEP || s.base != null && s.base > y + 1.2) continue;
      const t = ((s.ax - x) * ez - (s.az - z) * ex) / cross, u = ((s.ax - x) * fz - (s.az - z) * fx) / cross;
      if (t > 0 && t < far && u >= -0.02 && u <= 1.02) out.push({ t, top: s.top, s });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  // is a spot inside a closed ring of walls that all end at the same height
  #inside(list, x, z) {
    let hit = false;
    for (const s of list) if ((s.az > z) !== (s.bz > z) && x < s.ax + (z - s.az) / (s.bz - s.az) * (s.bx - s.ax)) hit = !hit;
    return hit;
  }

  #ring(x, z, top, r = 44) { return [...this.game.world.near(x, z, r)].filter((s) => Math.abs(s.top - top) < 0.08); }

  // how high a car stands at a spot along it: bonnet, cabin, boot
  carTop(car, l) {
    const t = car.rig.t, k = l.z / car.halfL, tall = car.height > 1.75;
    if (tall) return car.height - 0.02;
    return k > 0.42 || k < -0.72 ? car.height * 0.66 : car.height - 0.03;
  }

  #car(x, z, fx, fz, far, y) {
    let best = null;
    for (const car of this.game.fleet.cars) {
      if (Math.abs(car.pos.x - x) > 9 || Math.abs(car.pos.z - z) > 9 || Math.abs(car.pos.y - y) > 1.5 || car.speed > 2) continue;
      for (let t = 0.1; t < far; t += 0.08) {
        const l = car.local(x + fx * t, z + fz * t);
        if (Math.abs(l.x) > car.halfW || Math.abs(l.z) > car.halfL) continue;
        const top = car.pos.y + this.carTop(car, l);
        if (!best || t < best.t) best = { t, top, car, l };
        break;
      }
    }
    return best;
  }

  // Space: true if there was something to do about it
  jump() {
    const p = this.player, { world } = this.game;
    if (this.act || p.rolling || this.slide || p.game.bodies.held || p.hobble > 0.6) return false;
    const speed = Math.hypot(p.vel.x, p.vel.z), yaw = p.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), { x, y, z } = p.pos;
    if (this.#ladder(x, y, z, fx, fz)) return true;
    const far = 0.95 + speed * 0.16, lines = this.#lines(x, z, fx, fz, far + 2.4, y), car = this.#car(x, z, fx, fz, far, y);
    const first = lines[0]?.t < far ? lines[0] : null;
    if (!first && !car) return false;
    if (car && (!first || car.t < first.t)) {
      const over = car.top - car.car.pos.y < car.car.height * 0.8 && Math.abs(car.l.x) > car.car.halfW - 0.2;
      return over ? this.#vault(car.t, car.top - y, car.car.halfW * 2, car.top, true) : this.#mantle(car.t, car.top, fx, fz, { car: car.car });
    }
    const rise = first.top - y;
    if (rise > HIGH) return false;
    // is it a thing to land on, or only an edge with the ground again behind it
    const ring = this.#ring(x, z, first.top), solid = this.#inside(ring, x + fx * (first.t + 0.45), z + fz * (first.t + 0.45));
    let deep = 0.12;
    if (solid) { deep = 9; for (const l of lines) if (l.t > first.t + 0.05 && Math.abs(l.top - first.top) < 0.08) { deep = l.t - first.t; break; } }
    // square to it, so the hands meet the edge
    const s = first.s, ex = s.bx - s.ax, ez = s.bz - s.az, l = Math.hypot(ex, ez), sign = (ez * fx - ex * fz) > 0 ? 1 : -1, nx = ez / l * sign, nz = -ex / l * sign;
    if (rise < 1.3 && deep < 1.1) return this.#vault(first.t, rise, deep, first.top);
    return this.#mantle(first.t * Math.max(0.3, fx * nx + fz * nz), first.top, nx, nz, { ring, thin: !solid });
  }

  // ---- over, up, and along ----

  #vault(t, rise, deep, top, car = false) {
    const p = this.player, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), far = t + deep + 0.65;
    // nothing on the other side to land in
    if (this.#lines(p.pos.x + fx * (t + deep + 0.1), p.pos.z + fz * (t + deep + 0.1), fx, fz, 0.7, p.pos.y).length) return false;
    const speed = Math.max(3, Math.hypot(p.vel.x, p.vel.z));
    this.act = { kind: 'vault', t: 0, long: clamp(far / speed + 0.18, 0.46, 1), from: p.pos.clone(), fx, fz, far, edge: t, rise, deep, top, speed, side: car ? -1 : 1 };
    this.seen.vault++;
    this.#sound(0.3);
    return true;
  }

  #mantle(t, top, fx, fz, on) {
    const p = this.player, rise = top - p.pos.y;
    this.act = { kind: 'mantle', t: 0, long: 0.42 + clamp(rise, 0.4, 3.1) * 0.27, from: p.pos.clone(), fx, fz, edge: t, rise, top, on, yaw: Math.atan2(fx, fz) };
    this.seen.mantle++;
    this.#sound(0.35);
    return true;
  }

  #ladder(x, y, z, fx, fz) {
    const sets = this.game.world.ladders;
    if (!sets) return false;
    let best = null, near = 1.7;
    for (const list of sets.values()) for (const l of list) {
      const d = Math.hypot(l[0] - x, l[1] - z);
      if (d < near && y < l[5] - 1 && fx * -l[2] + fz * -l[3] > 0.2) { near = d; best = l; }
    }
    if (!best) return false;
    const [lx, lz, nx, nz, low, high] = best;
    this.act = { kind: 'ladder', t: 0, x: lx + nx * 0.36, z: lz + nz * 0.36, nx, nz, low, high, from: this.player.pos.clone(), h: Math.max(this.player.pos.y, low - 0.9), on: 0, reach: 0 };
    this.seen.ladder++;
    this.game.hud.toast('W to climb, S to go down, C to let go');
    return true;
  }

  // running and dropping to the ground, feet first
  skid() {
    const p = this.player, speed = Math.hypot(p.vel.x, p.vel.z);
    if (this.act || this.slide || !p.grounded || speed < 4.2 || p.hobble > 0.4) return false;
    this.slide = { t: 0, x: p.vel.x / speed, z: p.vel.z / speed, speed: Math.max(speed, 6.6), hit: new Set() };
    this.seen.slide++;
    this.game.sound.sample(this.game.sound.step, 0.5, 0.5);
    return true;
  }

  #sound(k) { this.game.sound.sample(this.game.sound.step, k, 0.7); }

  // what holds him up when he is on top of something, or null
  floor(x, z, y) {
    let h = null;
    for (const car of this.game.fleet.cars) {
      if (Math.abs(car.pos.x - x) > 9 || Math.abs(car.pos.z - z) > 9 || y < car.pos.y + 0.5) continue;
      const l = car.local(x, z);
      if (Math.abs(l.x) > car.halfW - 0.05 || Math.abs(l.z) > car.halfL - 0.05) continue;
      const top = car.pos.y + this.carTop(car, l);
      if (y > top - 0.45) h = Math.max(h ?? -1e9, top);
    }
    const o = this.perch;
    if (o && y > o.top - 0.5) {
      let on = this.#inside(o.ring, x, z);
      if (!on) for (const s of o.ring) {
        const dx = s.bx - s.ax, dz = s.bz - s.az, t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < 0.24) { on = true; break; }
      }
      if (on) h = Math.max(h ?? -1e9, o.top + 0.02);
    }
    if (o && (y < o.top - 1.2 || this.player.car)) this.perch = null;
    return h;
  }

  // came down on something: from how fast, and whether he was moving to roll with it
  landed(fall, moving) {
    const p = this.player, soft = p.soft;
    p.soft = false;
    if (soft || fall < 8.4) return;
    if (fall < 11.5 && moving > 2) {
      p.rolling = { t: 0, x: p.vel.x / moving, z: p.vel.z / moving };
      if (fall > 9.5) p.hurt((fall - 9.5) * 5, { part: 'leg_l', kind: 'force' });
      return;
    }
    this.seen.hurt++;
    p.hurt((fall - 6.5) ** 2 * 1.9, { part: Math.random() < 0.5 ? 'leg_l' : 'leg_r', kind: 'force' });
    p.shake = Math.min(1, p.shake + 0.5);
  }

  // ---- every step ----

  // true while he is being moved from here
  step(dt, input) {
    const a = this.act, p = this.player;
    if (!a) return false;
    if (p.dead) { this.act = null; return false; }
    p.ads = p.aiming = false;
    p.low = false;
    p.vel.set(0, 0, 0);
    this.game.arsenal.hide();
    p.grounded = true;
    this[a.kind](a, dt, input);
    return true;
  }

  #body(a, pitch = 0, roll = 0) {
    const p = this.player, { person } = p, { root } = person;
    root.position.copy(p.pos);
    root.rotation.set(0, p.yaw, 0);
    root.visible = true;
    person.root.rotation.order = 'YXZ';
    root.rotation.x = pitch;
    root.rotation.z = roll;
    p.leaning = true;
    return person;
  }

  // hand on a spot of the top, palm down, fingers the way he is going
  #hold(person, side, at, fx, fz, w) {
    if (w <= 0.01) return;
    const s = side === 'L' ? 1 : -1, out = V(fz * s, -0.4, -fx * s);
    setHand(person, side, at, V(fx, 0.05, fz).normalize(), V(0, -1, 0), out, w);
  }

  #leg(person, side, thigh, shin, w) {
    person.point(`${side}_Thigh`, `${side}_Calf`, thigh.normalize(), w);
    person.point(`${side}_Calf`, `${side}_Foot`, shin.normalize(), w);
  }

  vault(a, dt) {
    const p = this.player, { fx, fz } = a, right = V(-fz, 0, fx);
    a.t = Math.min(1, a.t + dt / a.long);
    const k = a.t, along = mix(0, a.far, k), over = clamp((along - a.edge + 0.35) / (a.deep + 0.7), 0, 1), up = Math.sin(Math.PI * clamp((along - a.edge + 0.75) / (a.deep + 1.4), 0, 1));
    // the seat clears the top by a hand; the legs go round beside him
    p.pos.set(a.from.x + fx * along, a.from.y + up * Math.max(0.12, a.rise - 0.5), a.from.z + fz * along);
    const person = this.#body(a, up * 0.22, up * 0.42 * a.side);
    person.move(0, 0);
    person.tick(dt);
    person.lean('Spine1', right, -up * 0.3);
    const legs = clamp(up * 1.5, 0, 1), swing = V(fx, 0, fz);
    this.#leg(person, 'L', swing.clone().multiplyScalar(0.9).addScaledVector(right, 0.55 * a.side).setY(0.1), swing.clone().multiplyScalar(0.8).addScaledVector(right, 0.3 * a.side).setY(-0.25), legs);
    this.#leg(person, 'R', swing.clone().multiplyScalar(0.75).addScaledVector(right, 0.75 * a.side).setY(-0.08), swing.clone().multiplyScalar(0.5).addScaledVector(right, 0.4 * a.side).setY(-0.6), legs);
    const hand = a.side > 0 ? 'L' : 'R', off = a.side > 0 ? -0.26 : 0.26, at = a.edge + Math.min(0.5, a.deep / 2);
    this.#hold(person, hand, V(a.from.x + fx * at + right.x * off, a.top + 0.03, a.from.z + fz * at + right.z * off), fx, fz, span(over, 0, 0.2) * (1 - span(over, 0.6, 0.9)));
    person.finishing(dt);
    if (k >= 1) this.#done(a.speed, fx, fz);
  }

  mantle(a, dt) {
    const p = this.player, { fx, fz } = a, right = V(-fz, 0, fx), low = a.rise < 1.35;
    a.t = Math.min(1, a.t + dt / a.long);
    const k = a.t;
    p.yaw += wrap(a.yaw - p.yaw) * damp(20, dt);
    const hang = Math.max(0, a.rise - 1.78), y = k < 0.3 ? mix(0, hang, span(k, 0, 0.3)) : k < 0.74 ? mix(hang, a.rise - (low ? 0.3 : 0.62), span(k, 0.3, 0.74)) : mix(a.rise - (low ? 0.3 : 0.62), a.rise, span(k, 0.7, 0.92));
    const near = a.edge - 0.33, along = k < 0.3 ? mix(0, near, span(k, 0, 0.26)) : mix(near, a.edge + (a.on.thin ? 0.02 : 0.34), span(k, 0.58, 0.96));
    p.pos.set(a.from.x + fx * along, a.from.y + y, a.from.z + fz * along);
    const pull = span(k, 0.22, 0.6) * (1 - span(k, 0.8, 1)), person = this.#body(a, pull * 0.2);
    person.move(0, span(k, 0.6, 0.75) * (1 - span(k, 0.82, 1)));
    person.tick(dt);
    person.lean('Spine1', right, -pull * 0.45);
    person.lean('Spine', right, -pull * 0.25);
    // one foot against the face of it, then the other knee over the edge
    const kick = span(k, 0.15, 0.32) * (1 - span(k, 0.6, 0.8)), knee = span(k, 0.42, 0.62) * (1 - span(k, 0.9, 1));
    this.#leg(person, 'L', V(fx * 0.55, -0.8, fz * 0.55), V(fx * 0.1, -1, fz * 0.1), kick);
    if (knee > 0.01) {
      const foot = V(a.from.x + fx * (a.edge + 0.2), a.top + 0.1, a.from.z + fz * (a.edge + 0.2)).addScaledVector(right, 0.14);
      reach(person, 'R_Thigh', 'R_Calf', 'R_Foot', person.bones.R_Foot.getWorldPosition(V()).lerp(foot, knee), V(fx * 0.8 + right.x * 0.4, 0.9, fz * 0.8 + right.z * 0.4));
    }
    const grip = span(k, 0.08, 0.26) * (1 - span(k, 0.8, 0.95)), at = a.edge + 0.07;
    for (const [side, off] of [['L', -0.25], ['R', 0.25]]) this.#hold(person, side, V(a.from.x + fx * at + right.x * off, a.top + 0.03, a.from.z + fz * at + right.z * off), fx, fz, grip);
    person.finishing(dt);
    if (k >= 1) {
      this.perch = a.on.ring ? { top: a.top, ring: a.on.ring } : this.perch;
      p.pos.y = a.top + 0.02;
      this.#done(0.6, fx, fz);
    }
  }

  ladder(a, dt, input) {
    const p = this.player, person = p.person, fx = -a.nx, fz = -a.nz, right = V(-fz, 0, fx);
    a.on = Math.min(1, a.on + dt / 0.35);
    p.yaw += wrap(Math.atan2(fx, fz) - p.yaw) * damp(14, dt);
    if (a.over == null) {
      const way = input.y > 0.3 ? 1 : input.y < -0.3 ? -1 : 0, pace = way > 0 ? (input.sprint && !p.winded ? 2.1 : 1.25) : 1.6;
      a.h += way * pace * dt * a.on;
      a.reach += Math.abs(way) * pace * dt;
      if (a.h >= a.high - 1.05) a.over = 0;
      else if (p.low || this.letGo || a.h < a.from.y + 0.02 && way < 0) { this.letGo = false; this.act = null; p.pos.x += a.nx * 0.1; p.pos.z += a.nz * 0.1; p.grounded = false; return; }
      const w = smooth(a.on);
      p.pos.set(mix(a.from.x, a.x, w), mix(a.from.y, a.h, w), mix(a.from.z, a.z, w));
    } else {
      // over the edge and on to the roof
      a.over = Math.min(1, a.over + dt / 0.95);
      const w = span(a.over, 0.35, 1), up = span(a.over, 0, 0.7);
      p.pos.set(a.x + fx * 2.2 * w, mix(a.h, a.high + 0.25 * Math.sin(Math.PI * a.over), up), a.z + fz * 2.2 * w);
    }
    this.#body(a, 0.08);
    person.move(0, 0);
    person.tick(dt);
    person.lean('Spine1', right, -0.12);
    // hand over hand, a rung apart, the feet the opposite way about
    const RUNG = 0.28, beat = a.h / (RUNG * 2), w = smooth(a.on) * (a.over == null ? 1 : 1 - span(a.over, 0.3, 0.6)), face = 0.34;
    for (const [side, off, phase] of [['L', -0.17, 0], ['R', 0.17, 0.5]]) {
      const step = (n) => { const b = beat + n, f = b - Math.floor(b), lift = f < 0.5 ? 0 : smooth((f - 0.5) * 2); return (Math.floor(b) + lift - n) * RUNG * 2; };
      const hy = Math.min(a.high + 0.05, step(phase) + 1.62), fy = step(phase + 0.5) + 0.24;
      setHand(person, side, V(p.pos.x + fx * face + right.x * off, hy, p.pos.z + fz * face + right.z * off), V(fx * 0.4, 0.9, fz * 0.4).normalize(), V(fx, 0, fz), V(right.x * Math.sign(off), -0.8, right.z * Math.sign(off)), w);
      reach(person, `${side}_Thigh`, `${side}_Calf`, `${side}_Foot`, person.bones[`${side}_Foot`].getWorldPosition(V()).lerp(V(p.pos.x + fx * (face - 0.12) + right.x * off * 0.7, fy, p.pos.z + fz * (face - 0.12) + right.z * off * 0.7), w), V(fx + right.x * Math.sign(off) * 0.4, 0.3, fz + right.z * Math.sign(off) * 0.4));
    }
    person.finishing(dt);
    const rung = Math.floor(beat * 2);
    if (rung !== a.rung) { a.rung = rung; this.#sound(0.16); }
    if (a.over >= 1) {
      const all = [...this.game.world.near(p.pos.x, p.pos.z, 12)].sort((s, t) => Math.abs(s.top - a.high) - Math.abs(t.top - a.high));
      for (const s of all.slice(0, 6)) {
        const ring = this.#ring(p.pos.x, p.pos.z, s.top);
        if (this.#inside(ring, p.pos.x, p.pos.z)) { this.perch = { top: s.top, ring }; p.pos.y = s.top + 0.02; break; }
      }
      this.#done(0.8, fx, fz);
    }
  }

  // legs first along the ground; drawn over the crouch
  sliding(dt, input) {
    const s = this.slide, p = this.player;
    if (!s) return false;
    s.t += dt;
    s.speed -= dt * (3.2 + s.t * 5);
    s.air = p.grounded ? 0 : (s.air || 0) + dt;             // a kerb does not end it
    if (s.speed < 2.2 || s.air > 0.3 || input.jump) { this.slide = null; p.low = !input.sprint && !input.jump; return false; }
    for (const ped of this.game.crowd.peds) {
      if (s.hit.has(ped) || !ped.alive || ped.ragdoll || Math.hypot(ped.pos.x - p.pos.x, ped.pos.z - p.pos.z) > 0.95) continue;
      s.hit.add(ped);
      ped.fling(V(s.x * s.speed * 0.35, 1.1, s.z * s.speed * 0.35));
      this.game.bumped(ped, s.speed);
      s.speed *= 0.8;
    }
    if (Math.random() < dt * 40) this.game.fx.dust(p.pos.x - s.x * 0.2, p.pos.y + 0.05, p.pos.z - s.z * 0.2, 0x9a948a, 1);
    return true;
  }

  slidePose() {
    const s = this.slide, p = this.player, { person } = p, k = smooth(s.t / 0.16), ahead = V(s.x, 0, s.z), right = V(-s.z, 0, s.x);
    person.root.rotation.x = -0.5 * k;
    // seat on the ground, whatever the crouch under it was doing
    const down = (person.bones.Pelvis.getWorldPosition(V()).y - p.pos.y - 0.2) * k;
    p.drawn = { x: 0, y: -down, z: 0 };
    person.root.position.y -= down;
    person.root.updateWorldMatrix(false, true);
    person.lean('Spine1', right, -0.28 * k);
    this.#leg(person, 'L', ahead.clone().setY(-0.12), ahead.clone().setY(-0.16), k);
    this.#leg(person, 'R', ahead.clone().addScaledVector(right, 0.5).setY(0.12), ahead.clone().multiplyScalar(-0.35).addScaledVector(right, 0.2).setY(-0.75), k);
    const at = p.pos.clone().addScaledVector(ahead, -0.42).addScaledVector(right, -0.34);
    at.y += 0.06 + down;
    this.#hold(person, 'L', at, -s.x, -s.z, k);
  }

  #done(speed, fx, fz) {
    const p = this.player;
    this.act = null;
    p.vel.set(fx * speed, 0, fz * speed);
    p.person.root.rotation.x = p.person.root.rotation.z = 0;
    p.crouch = 0.35;
    this.#sound(0.3);
  }
}

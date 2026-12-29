// The cheats with something to them: flying, looking round without his body, and
// the speed of time. They are turned on in the Cheats app on his phone; what is
// only a yes or a no (guns anywhere, never hurt) is looked up there where it matters.
import * as THREE from 'three';
import { settings } from './settings.js';
import { clamp, damp, wrap } from './util.js';

const $ = (id) => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const PACES = [0.1, 0.25, 0.5, 1, 2, 4], CLOCKS = [1, 10, 60, 0];
const SLOWED = 0.12, STOPPED = 0.002;  // of his own pace: not quite nothing, so nothing is ever divided by it
const MID = 0.95, CEILING = 900;       // he turns about his middle; and no higher than this over the ground
const ahead = V(), right = V(), want = V(), up = V(), front = V(), dir = V(), side = V(), eye = V();
const inside = (walls, x, z) => { let hit = false; for (const s of walls) if ((s.az > z) !== (s.bz > z) && x < s.ax + (z - s.az) / (s.bz - s.az) * (s.bx - s.ax)) hit = !hit; return hit; };
const said = (n) => ({ 0.1: 'a tenth', 0.25: 'a quarter', 0.5: 'half', 1: 'normal', 2: 'double', 4: 'four times' })[n];

export class Cheats {
  constructor(game) {
    this.game = game;
    this.flying = false;
    this.ghost = false;
    this.speed = 1;                    // of the whole game
    this.rest = 1;                     // of everyone but him
    this.clock = 1;                    // of the time of day alone
    this.lift = 0; this.boost = false; this.boosted = 0;
    this.pitch = 0; this.bank = 0; this.beat = 0;
    this.under = V();                  // the ground below him, for whatever is laid round where he is
    this.cam = { at: V(), vel: V(), yaw: 0, pitch: 0, pace: 14 };
    this.follow = null;
  }

  on(id) { return !!this.game.phone?.cheats[id]; }

  // ---- keys: true if one was meant for here ----

  press(code) {
    const g = this.game, p = g.player;
    if (this.on('time')) {
      const step = code === 'BracketLeft' ? -1 : code === 'BracketRight' ? 1 : 0;
      if (step) { this.pace(PACES[clamp(PACES.indexOf(this.speed) + step, 0, PACES.length - 1)]); return true; }
      if (code === 'Backslash') { this.others(this.rest === STOPPED ? 1 : STOPPED); return true; }
    }
    if (code === 'KeyJ' && (this.ghost || this.on('spectate'))) { if (this.ghost) this.back(); else this.leave(); return true; }
    if (this.ghost) {
      if (code === 'KeyE') this.stay();
      else if (code === 'Backspace') this.back();
      else if (['Escape', 'KeyO', 'KeyM', 'KeyK', 'KeyU', 'KeyT', 'F3'].includes(code) || g.phone.open) return false;
      return true;
    }
    if (this.flying) {
      if (code === 'KeyC' || code === 'KeyX') return true;
      // nothing down there is within reach
      return code === 'KeyE' && p.pos.y - this.under.y > 2.2;
    }
    if (code === 'Space' && this.on('fly') && !p.grounded && this.free() && !p.parkour.act) { this.takeOff(); return true; }
    return false;
  }

  // on his own feet, out of doors and not in the middle of something
  free(driving = false) {
    const g = this.game, p = g.player;
    return !(p.dead || p.riding || p.wheels || (p.car && !driving) || g.boarding.busy || g.capture.active || g.booking.active || g.town.room || g.ops.field || g.ops.job
      || g.story.inPrologue || g.story.busy || g.trip.on || g.frames.busy || g.takedown.active);
  }

  // ---- flying ----

  takeOff() {
    const p = this.game.player;
    this.flying = true;
    this.pitch = this.bank = 0;
    p.parkour.perch = null; p.parkour.slide = null;
    p.rolling = null; p.low = false; p.grounded = false;
    p.vel.y = Math.max(p.vel.y, 3);
  }

  // what he is pressing means something else in the air
  steer(input) {
    if (!this.flying) return;
    const { player: p, keys } = this.game;
    if (p.dead || p.car || p.riding || p.wheels || this.game.boarding.busy || this.game.town.room) { this.drop(); return; }
    this.lift = (input.jump ? 1 : 0) - (keys.has('KeyC') ? 1 : 0);
    this.boost = !!input.sprint;
    input.jump = input.sprint = input.roll = false;
  }

  // let go of: whatever height he is at, he comes to no harm by it
  drop() { this.flying = false; this.game.player.soft = true; }

  // the flat roof he is over, no higher than `y`: walls all of one height that go
  // right round him. A big building's are not all near, so then it looks further
  roof(x, z, y, reach = 46) {
    const { world } = this.game, ground = world.heightAt(x, z), tops = new Map();
    for (const s of world.near(x, z, reach)) {
      if (s.thin || s.top > y || s.top < ground + 3.2) continue;
      const k = Math.round(s.top * 20);
      if (tops.has(k)) tops.get(k).push(s); else tops.set(k, [s]);
    }
    let open = false;
    for (const k of [...tops.keys()].sort((a, b) => b - a)) {
      const { rings, broken } = this.#rings(tops.get(k));
      if (inside(rings, x, z)) return { top: rings[0].top, ring: rings };
      if (broken.length) open = true;
    }
    return open && reach < 100 ? this.roof(x, z, y, 170) : null;
  }

  // walls joined end to end: those that come round to where they began, and the rest
  #rings(walls) {
    const ends = new Map(), key = (x, z) => `${Math.round(x * 5)},${Math.round(z * 5)}`, seen = new Set(), rings = [], broken = [];
    const add = (k, s) => { const l = ends.get(k); if (l) l.push(s); else ends.set(k, [s]); };
    for (const s of walls) { add(key(s.ax, s.az), s); add(key(s.bx, s.bz), s); }
    for (const first of walls) {
      if (seen.has(first)) continue;
      const all = [first];
      let closed = true;
      seen.add(first);
      for (let i = 0; i < all.length; i++) for (const k of [key(all[i].ax, all[i].az), key(all[i].bx, all[i].bz)]) {
        const l = ends.get(k);
        if (l.length % 2) closed = false;
        for (const s of l) if (!seen.has(s)) { seen.add(s); all.push(s); }
      }
      (closed ? rings : broken).push(...all);
    }
    return { rings, broken };
  }

  // one step of him in the air: Player.update hands over to this
  fly(dt, input, weapon) {
    const g = this.game, p = g.player, { world } = g, { person, pos, vel } = p, { root } = person;
    const aiming = p.aiming || p.shooting > 0, tilt = p.camPitch - (p.first ? 0 : 0.14), flat = Math.cos(tilt), sy = Math.sin(p.camYaw), cy = Math.cos(p.camYaw);
    this.beat += dt;
    // forwards is where he looks, up and down too
    const fast = this.boost && !aiming, top = aiming ? 9 : fast ? 62 : 17;
    ahead.set(sy * flat, -Math.sin(tilt), cy * flat);
    right.set(-cy, 0, sy);
    want.set(0, 0, 0).addScaledVector(ahead, input.y).addScaledVector(right, input.x);
    if (want.lengthSq() > 1) want.normalize();
    want.multiplyScalar(top);
    want.y += this.lift * (fast ? 34 : 11);
    vel.lerp(want, damp(want.lengthSq() > vel.lengthSq() ? 2.4 : 3.2, dt));
    // in short steps, so that no wall is passed through at speed
    const n = Math.max(1, Math.ceil(vel.length() * dt / 0.35)), wide = 0.45 + 0.7 * Math.abs(Math.sin(this.pitch)); // lying flat, his head is well ahead of his middle
    for (let i = 0; i < n; i++) {
      pos.addScaledVector(vel, dt / n);
      const hit = world.pushCircle(pos, wide, pos.y);
      if (!hit) continue;
      const l = Math.hypot(hit.x, hit.z) || 1, into = (vel.x * hit.x + vel.z * hit.z) / l;
      if (into < 0) { vel.x -= hit.x / l * into; vel.z -= hit.z / l * into; }
    }
    const roof = this.roof(pos.x, pos.z, pos.y + 0.7), ground = world.floorAt(pos.x, pos.z, pos.y);
    const floor = Math.max(ground, roof?.top ?? -1e9, p.parkour.floor(pos.x, pos.z, pos.y) ?? -1e9), wet = floor === ground && g.wet(pos);
    this.under.set(pos.x, floor, pos.z);
    if (pos.y > ground + CEILING) { pos.y = ground + CEILING; vel.y = Math.min(0, vel.y); }
    const least = floor + (wet ? 0.7 : 0.02);
    if (pos.y <= least) {
      pos.y = least;
      // down when he means to be, or has all but stopped
      if (!wet && this.lift <= 0 && (this.lift < 0 || Math.hypot(vel.x, vel.z) < 3.5)) { this.land(roof && roof.top >= floor - 0.01 ? roof : null); }
      vel.y = Math.max(0, vel.y);
    }
    const speed = vel.length(), going = Math.hypot(vel.x, vel.z), was = p.yaw;
    // through his own eyes he faces the way he looks, or he would have himself in the picture
    if (aiming || p.first || going < 1.6) p.yaw += wrap(p.camYaw - p.yaw) * damp(aiming || p.first ? 18 : 4, dt);
    else p.yaw += wrap(Math.atan2(vel.x, vel.z) - p.yaw) * damp(7, dt);
    // the faster, the more he lies along the way he is going: flat out, straight up, or head first down
    const on = p.first ? clamp((vel.x * sy + vel.z * cy) / (going || 1), 0, 1) : 1;
    const lie = this.flying && !aiming ? smooth(speed, 2, 34) * Math.acos(clamp(vel.y / (speed || 1), -1, 1)) * on : aiming ? 0.1 : 0;
    this.pitch += (Math.min(2.5, lie) - this.pitch) * damp(5, dt);
    this.bank += (clamp(-wrap(p.yaw - was) / Math.max(dt, 1e-3) * speed * 0.012, -0.7, 0.7) - this.bank) * damp(4, dt);
    this.boosted += ((fast && speed > 24 ? 1 : 0) - this.boosted) * damp(5, dt);
    p.grounded = !this.flying;
    p.lastSpeed = 0; p.crouch = 0; p.legs = 0;
    person.backwards = false; person.limping = false;
    person.move(0);
    root.visible = true;
    root.rotation.order = 'YXZ';
    root.rotation.set(this.pitch, p.yaw, this.bank);
    p.leaning = true;
    person.tick(dt);
    const out = -Math.sin(this.pitch) * MID;
    p.drawn = { x: Math.sin(p.yaw) * out, y: MID - Math.cos(this.pitch) * MID + (this.flying ? Math.sin(this.beat * 1.7) * 0.05 : 0), z: Math.cos(p.yaw) * out };
    root.position.x += p.drawn.x; root.position.y += p.drawn.y; root.position.z += p.drawn.z;
    this.#limbs(person, p.yaw, smooth(speed, 3, 20), aiming);
    if (aiming) g.arsenal.pose(dt, weapon, true, input.aim); else g.arsenal.hide();
    g.guns.effects();
    person.finishing(dt);
  }

  // hanging in the air with a knee up, or stretched out; at full tilt a fist goes first
  #limbs(person, yaw, k, aiming) {
    const sp = Math.sin(this.pitch), cp = Math.cos(this.pitch), sy = Math.sin(yaw), cy = Math.cos(yaw), idle = 1 - k, b = this.boosted;
    up.set(sy * sp, cp, cy * sp);
    front.set(sy * cp, -sp, cy * cp);
    const aim = (a, c, o, u, f, w = 0.92) => person.point(a, c, dir.set(0, 0, 0).addScaledVector(side, o).addScaledVector(up, u).addScaledVector(front, f).normalize(), w);
    for (const [s, way] of [['L', -1], ['R', 1]]) {
      side.set(-cy * way, 0, sy * way);
      const sway = Math.sin(this.beat * 1.7 + way) * 0.05, knee = s === 'L' ? 1 : 0.25, first = s === 'R' ? b : 0;
      aim(`${s}_Thigh`, `${s}_Calf`, 0.07 + 0.03 * idle, -1, (0.42 * knee + sway) * idle);
      aim(`${s}_Calf`, `${s}_Foot`, 0.03, -1, -(0.75 * knee + 0.12 - sway) * idle - 0.05 * k);
      if (aiming) continue;
      aim(`${s}_UpperArm`, `${s}_Forearm`, 0.62 * idle + 0.24 * k * (1 - first), (-0.8 * (1 - first) + first) , 0.05 * idle - 0.1 * k * (1 - first) + 0.12 * first);
      aim(`${s}_Forearm`, `${s}_Hand`, 0.3 * idle + 0.1 * k * (1 - first), (-0.8 * (1 - first) + first), 0.5 * idle);
    }
    // his eyes stay on where he is going
    side.set(cy, 0, -sy);
    person.lean('Neck', side, -Math.min(1.3, this.pitch) * 0.36);
    person.lean('Head', side, -Math.min(1.3, this.pitch) * 0.36);
  }

  // where his eyes are, from the joint his head sits on: past the end of him, whichever way he lies
  eyes(at) {
    const p = this.game.player;
    at.addScaledVector(up, 0.13);
    at.x += Math.sin(p.camYaw) * 0.09; at.z += Math.cos(p.camYaw) * 0.09;
    // never on the far side of a wall
    eye.copy(p.pos); eye.y += MID;
    const far = dir.copy(at).sub(eye).length(), clear = this.game.world.rayWalls(eye, dir.divideScalar(far || 1), far + 0.2) - 0.2;
    if (clear < far) at.copy(eye).addScaledVector(dir, Math.max(0, clear));
  }

  land(roof) {
    const p = this.game.player;
    this.flying = false;
    p.grounded = true;
    p.vel.set(p.vel.x * 0.4, 0, p.vel.z * 0.4);
    p.land = 0.7;
    p.parkour.perch = roof;
    this.game.sound.sample(this.game.sound.step, 0.5, 0.7);
  }

  // ---- out of his body ----

  leave() {
    const g = this.game, p = g.player;
    if (!this.free(true)) { g.hud.toast('Not here, and not in the middle of something'); return; }
    if (g.phone.open) g.phone.toggle();
    const { cam } = this;
    this.ghost = true;
    this.follow = null;
    this.home = { ...g.frames.whole(p.at), y: p.at.y, yaw: p.car ? p.car.yaw : p.yaw, perch: p.parkour.perch };
    cam.at.copy(g.camera.position);
    cam.vel.set(0, 0, 0);
    g.camera.getWorldDirection(dir);
    cam.yaw = Math.atan2(dir.x, dir.z);
    cam.pitch = -Math.asin(clamp(dir.y, -1, 1));
    p.away = V().copy(p.at);
    p.vel.set(0, 0, 0);
    p.ads = p.aiming = false;
    p.shooting = 0;
    p.person.bones.Head.scale.setScalar(1);
    g.mouse.fire = g.mouse.aim = false;
    document.body.classList.add('ghost');
    const el = $('ghost');
    el.textContent = settings.hint(`W A S D  move    Space  up    C  down    ${settings.name('ShiftLeft')}  faster    wheel  speed\nclick  follow someone    E  come out here    J  back to him`);
    el.classList.remove('gone');
    clearTimeout(this.hint);
    this.hint = setTimeout(() => el.classList.add('gone'), 9000);
  }

  #return() {
    const p = this.game.player;
    this.ghost = false;
    this.follow = null;
    p.away = null;
    p.eyeY = null;
    p.reach = null;
    p.idleLook = 0;
    p.person.root.visible = true;
    if (p.first) p.person.bones.Head.scale.setScalar(0.001);
    document.body.classList.remove('ghost');
  }

  // to where he has been standing all along
  async back() {
    const g = this.game, p = g.player, { home } = this, f = g.state, car = p.car;
    if (g.frames.busy) return;
    const here = () => [home.x - f.fx, home.z - f.fz], far = Math.hypot(p.away.x - here()[0], p.away.z - here()[1]);
    // from far off, the place is made round him again before he is in it
    if (far > 260) await g.frames.go(home.x, home.z);
    this.#return();
    const [x, z] = here();
    if (far > 260) {
      if (car) car.place(x, z, home.yaw, g.world);
      else { p.pos.set(x, Math.max(home.y, g.world.floorAt(x, z, home.y)), z); p.parkour.perch = home.perch; p.soft = true; }
      p.camYaw = home.yaw;
    } else if (far < 90) { p.seen = !!car; p.swing = { from: g.camera.position.clone(), t: 0 }; }
  }

  // his body comes to where he is looking from
  stay() {
    const g = this.game, p = g.player, { cam } = this, { x, y, z } = cam.at;
    if (p.car) { g.hud.toast('He is sitting in a car. J goes back to him'); return; }
    const roof = this.roof(x, z, 1e9), ground = g.world.floorAt(x, z, y), floor = Math.max(ground, roof?.top ?? -1e9), high = this.on('fly') && y > floor + 6;
    if (!high && floor === ground && g.wet({ x, y, z })) { g.hud.toast('Not in the water'); return; }
    this.#return();
    p.pos.set(x, high ? y - 1 : floor, z);
    p.vel.set(0, 0, 0);
    p.yaw = p.camYaw = cam.yaw;
    p.camPitch = clamp(cam.pitch, -0.6, 1);
    p.parkour.perch = null;
    g.dry = null;
    if (high) { this.takeOff(); p.vel.y = 0; } else { p.parkour.perch = roof; p.grounded = true; }
  }

  look(dx, dy) {
    const v = settings.values, { cam } = this;
    cam.yaw -= dx * 0.0026 * v.sensX;
    cam.pitch = clamp(cam.pitch + dy * 0.0022 * v.sensY * (v.invertY ? -1 : 1), -1.5, 1.5);
  }

  wheel(notch) {
    if (this.follow) { this.follow.dist = clamp(this.follow.dist * (notch > 0 ? 1.15 : 0.87), 1.5, 40); return; }
    this.cam.pace = clamp(this.cam.pace * (notch > 0 ? 0.8 : 1.25), 1, 160);
  }

  // whoever is nearest the middle of the picture, on foot or at the wheel
  click() {
    if (this.follow) { this.follow = null; return; }
    const g = this.game, { cam } = this;
    this.#way();
    let best = null, near = 1e9;
    const take = (thing, car, wide, high) => {
      const dx = thing.pos.x - cam.at.x, dy = thing.pos.y + high - cam.at.y, dz = thing.pos.z - cam.at.z, along = dx * dir.x + dy * dir.y + dz * dir.z;
      if (along < 1 || along > 180) return;
      const miss = Math.hypot(dx - dir.x * along, dy - dir.y * along, dz - dir.z * along);
      if (miss < wide + along * 0.03 && along + miss * 6 < near) { near = along + miss * 6; best = { thing, car }; }
    };
    for (const ped of g.crowd.peds) if (!ped.ragdoll) take(ped, false, 0.6, 1);
    for (const car of g.fleet.cars) take(car, true, 1.6, 0.8);
    if (!best) { g.hud.toast('Nobody there to follow'); return; }
    this.follow = { ...best, dist: best.car ? 7.5 : 3.6, yaw: best.thing.yaw, at: V().copy(best.thing.pos) };
    g.hud.toast(best.car ? 'Following a car. Click to let go' : 'Following someone. Click to let go');
  }

  #way() { const { cam } = this, f = Math.cos(cam.pitch); return dir.set(Math.sin(cam.yaw) * f, -Math.sin(cam.pitch), Math.cos(cam.yaw) * f); }

  // moves at its own pace, whatever time is doing: once a picture
  frame(real) {
    if (!this.ghost) return;
    const g = this.game, p = g.player, { cam, follow } = this, { world } = g, dt = Math.min(0.05, real);
    if (g.hud.big || g.frames.busy) { this.late = g.frames.busy; return; }
    // somewhere else on the map now: the picture went with it, and stands as high over the ground there
    if (this.late) { this.late = false; cam.at.x = p.away.x; cam.at.z = p.away.z; cam.at.y = world.floorAt(p.away.x, p.away.z) + (this.high || 2); }
    const k = (c) => (g.keys.has(c) ? 1 : 0), typing = g.phone.open;
    const x = typing ? 0 : k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), y = typing ? 0 : k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'), h = typing ? 0 : k('Space') - k('KeyC');
    this.#way();
    if (follow && (x || y || h || !(follow.car ? g.fleet.cars : g.crowd.peds).includes(follow.thing))) this.follow = null;
    if (this.follow) {
      const { thing } = follow, turn = wrap(thing.yaw - follow.yaw) * (follow.car ? 1 : 0.6) * damp(3, dt);
      // round with it as it turns
      follow.yaw += turn; cam.yaw += turn;
      follow.at.lerp(eye.copy(thing.ragdoll?.at || thing.pos), damp(18, dt));
      const target = up.copy(follow.at); target.y += follow.car ? 1.3 : 1.45;
      const back = front.copy(dir).multiplyScalar(-1), room = Math.max(0.8, Math.min(follow.dist, world.rayWalls(target, back, follow.dist + 0.3) - 0.3));
      cam.at.copy(target).addScaledVector(back, room);
      cam.vel.set(0, 0, 0);
    } else {
      right.set(-Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
      want.set(0, h, 0).addScaledVector(dir, y).addScaledVector(right, x);
      if (want.lengthSq() > 1) want.normalize();
      want.multiplyScalar(cam.pace * (k('ShiftLeft') || k('ShiftRight') ? 3.5 : 1));
      cam.vel.lerp(want, damp(7, dt));
      cam.at.addScaledVector(cam.vel, dt);
    }
    const floor = world.floorAt(cam.at.x, cam.at.z, cam.at.y);
    cam.at.y = clamp(cam.at.y, floor + 0.25, floor + CEILING);
    this.high = cam.at.y - floor;
    // everything that is made round him is made round here instead
    p.away.set(cam.at.x, floor, cam.at.z);
    const body = p.car ? p.car.pos : p.pos;
    p.person.root.visible = Math.hypot(body.x - cam.at.x, body.z - cam.at.z) < 260;
  }

  view(camera) {
    const { cam } = this;
    camera.position.copy(cam.at);
    camera.lookAt(eye.copy(cam.at).add(this.#way()));
    if (camera.fov !== settings.values.fov || camera.near !== 0.15) { camera.fov = settings.values.fov; camera.near = 0.15; camera.updateProjectionMatrix(); }
  }

  // his body, left standing
  stand(dt) {
    const p = this.game.player, { person } = p;
    p.vel.set(0, 0, 0);
    if (this.flying) { this.lift = 0; this.boost = false; p.camYaw = p.yaw; this.fly(dt, { x: 0, y: 0 }, null); return; }
    person.move(0);
    person.root.rotation.set(0, p.yaw, 0);
    person.tick(dt);
    this.game.arsenal.hide();
    person.finishing(dt);
  }

  // how fast he is going without a car, for whatever has to be ready before he arrives
  get going() { return this.ghost ? (this.follow ? 14 : this.cam.vel.length()) : this.flying ? this.game.player.vel.length() : 0; }

  // ---- time ----

  pace(n) { this.speed = n; this.#tell(`Game speed: ${said(n)}`); }

  others(n) { this.rest = n; this.#tell(n === STOPPED ? 'Time has stopped for everyone else' : n === SLOWED ? 'Everyone else is slowed down' : 'Everyone moves again'); }

  #tell(words) {
    const g = this.game, el = $('tempo'), list = [];
    if (words) g.hud.toast(words);
    if (this.rest === STOPPED) list.push('Time stopped'); else if (this.rest !== 1) list.push('Others slowed');
    if (this.speed !== 1) list.push(`Speed ×${this.speed}`);
    if (this.clock !== 1) list.push(this.clock ? `Clock ×${this.clock}` : 'Clock stopped');
    el.textContent = list.join('  ·  ');
    el.hidden = !list.length;
  }

  normal() { this.speed = this.rest = this.clock = 1; this.#tell('Time is back to normal'); }

  // the page of the phone: [what, how it stands, what a tap does]
  rows() {
    const next = (list, now) => list[(list.indexOf(now) + 1) % list.length], g = this.game, at = (name, hour) => [name, `${hour}:00`, () => { g.clock.until(hour); g.hud.toast(`It is ${g.clock.text()}`); }];
    return [
      ['Game speed', `×${this.speed}`, () => this.pace(next(PACES, this.speed))],
      ['Slow everyone else', this.rest === SLOWED ? 'ON' : 'off', () => this.others(this.rest === SLOWED ? 1 : SLOWED)],
      ['Stop everyone else', this.rest === STOPPED ? 'ON' : 'off', () => this.others(this.rest === STOPPED ? 1 : STOPPED)],
      ['Speed of the day', this.clock ? `×${this.clock}` : 'stopped', () => { this.clock = next(CLOCKS, this.clock); this.#tell(); }],
      at('Morning', 7), at('Noon', 12), at('Sunset', 19), at('Midnight', 0),
      ['Back to normal', '', () => this.normal()],
      ['Skip a whole day', '', () => { g.clock.skip(1440); g.hud.toast(`It is ${g.clock.text()}`); }],
    ];
  }
}

// Small wheels: rental scooters, the city's share bikes and skateboards, left
// along the pavements for him to take, and other people already out on them.
import { abroad } from './day.js';
import * as THREE from 'three';
import { made } from './forge/own.js';
import { reach } from './ragdoll.js';
import { settings } from './settings.js';

// top: metres a second; hard: with Shift down; turn: radians a second
export const RIDES = {
  scooter: { name: 'ZIPPY scooter', price: 2, top: 6.5, hard: 8.5, pick: 4, turn: 2.6 },
  bike: { name: 'City Cycle bike', price: 3, top: 5.5, hard: 9.5, pick: 3, turn: 2.0 },
  board: { name: 'skateboard', price: 1, top: 4.5, hard: 6.5, pick: 2.5, turn: 2.3 },
};
const RIDERS = 16;                 // other people out on them at the busiest

const hash = (n) => {
  let t = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  t = Math.imul(t ^ (t >>> 16), 0x45d9f3b);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
};

// ---- the things themselves (forge/kinds/city.js) ----

// what each is made from, and where its wheels go
const PARTS = {
  scooter: { kind: 'hirescooter', at: [[0, 0.125, 0.47], [0, 0.125, -0.4]] },
  bike: { kind: 'hirebike', at: [[0, 0.343, 0.51], [0, 0.343, -0.51]] },
  board: { kind: 'skateboard', at: [[-0.092, 0.028, 0.22], [0.092, 0.028, 0.22], [-0.092, 0.028, -0.22], [0.092, 0.028, -0.22]] },
};

export class Rides {
  constructor(game) {
    this.game = game;
    this.racks = new Map();        // a row of them -> what it looked like when last put out
    this.spots = [];               // where one stands waiting
    this.gone = new Set();         // taken from there
    this.left = [];                // set down by him
    this.riders = [];
    this.on = null;
    this.wait = 0;
    this.near = null;
  }

  #make(kind) {
    const { kind: name, at } = PARTS[kind], group = new THREE.Group(), seed = Math.floor(Math.random() * 3);
    group.rotation.order = 'YXZ';
    group.add(made(this.game, name, seed, 'frame', [14, 40]));
    group.userData.wheels = at.map((p) => { const w = made(this.game, name, seed, 'wheel', [14, 40]); w.position.set(...p); group.add(w); return w; });
    this.game.scene.add(group);
    return group;
  }

  // ---- the rank on the pavement ----

  // by the corners of the streets round him: scooters in threes, a bike dock,
  // now and then a rack of boards
  #stock(at) {
    const { nav, world } = this.game;
    this.spots.length = 0;
    if ((abroad.at?.(at.x, at.z)?.feet ?? 1) < 0.2) return;      // nobody hires them out in a small town
    for (const edge of nav.around(at.x, at.z, 110, true)) {
      if (edge.width < 9 || edge.len < 40 || edge.fast || edge.air || edge.name === 'Shipyard Road') continue;
      const seed = Math.round(edge.pts[0][0] * 17 + edge.pts[0][1] * 613);
      const clear = edge.width / 2 + 6;          // back from the crossing
      // every so often down the block, on either side
      for (let n = 0, from = clear + 8; from < edge.len - clear - 6; n++, from += 48) {
        if (Math.hypot(...((q) => [q.x - at.x, q.z - at.z])(nav.point(edge, 1, from, 0))) > 100) continue;
        for (const side of [-1, 1]) {
          const key = seed + n * 7919 + side * 271;
          const roll = hash(key);
          const kind = roll < 0.3 ? 'scooter' : roll < 0.43 ? 'bike' : roll < 0.51 ? 'board' : null;
          if (!kind) continue;
          const kerb = this.game.kerbs.berth(edge, from, side);
          if (kerb == null) continue;
          const many = kind === 'bike' ? 7 : kind === 'board' ? 3 : 2 + Math.floor(hash(key + 5) * 3);
          const gap = kind === 'board' ? 0.45 : 0.75;
          for (let k = 0; k < many; k++) {
            const id = `${key}:${k}`;
            if (this.gone.has(id)) continue;
            const q = nav.point(edge, 1, from + k * gap, side * (kerb + 0.95));
            if (world.inBuilding(q.x, q.z, 0.3) || nav.inRoad(q.x, q.z)) continue;
            // across the kerb, noses to the road
            const yaw = Math.atan2(q.fx, q.fz) + side * Math.PI / 2;
            this.spots.push({ id, kind, x: q.x, z: q.z, y: world.floorAt(q.x, q.z), yaw });
          }
        }
      }
    }
    this.#draw();
  }

  // set out with everything else on the pavement; only a row that has changed is put out again
  #draw() {
    const { dressing } = this.game; if (!dressing) return;
    const rows = new Map(), put = (row, s) => { if (!rows.has(row)) rows.set(row, []); rows.get(row).push(s); };
    for (const s of this.spots) put(s.id.split(':')[0], s);
    this.left.forEach((s) => put(`left${Math.round(s.x * 10)},${Math.round(s.z * 10)}`, s));
    for (const [row, list] of rows) {
      const now = list.map((s) => s.id ?? 'x').join(); if (this.racks.get(row) === now) continue;
      this.racks.set(row, now);
      dressing.addItems(`hire:${row}`, list.map((s) => ({ kind: PARTS[s.kind].kind, x: s.x, y: s.y, z: s.z, yaw: s.yaw, few: 3 })));
    }
    for (const row of this.racks.keys()) if (!rows.has(row)) { dressing.removeSquare(`hire:${row}`); this.racks.delete(row); }
  }
  // a car has been through them
  lost(x, z) {
    for (const list of [this.spots, this.left]) { const i = list.findIndex((s) => Math.hypot(s.x - x, s.z - z) < 1.2); if (i >= 0) { const [s] = list.splice(i, 1); if (s.id != null) { this.gone.add(s.id); this.racks.set(s.id.split(':')[0], this.spots.filter((o) => o.id.split(':')[0] === s.id.split(':')[0]).map((o) => o.id).join()); } return; } }
  }

  // ---- him ----

  // E: get off, or take the one at his feet
  use() {
    const g = this.game, p = g.player;
    if (this.on) { this.off(); return true; }
    const s = this.near;
    if (!s || p.car || p.riding || p.dead) return false;
    const spec = RIDES[s.kind];
    if (!s.paid && g.money < spec.price) { g.hud.toast(`${spec.name}: $${spec.price}`); return true; }
    if (!s.paid) { g.money -= spec.price; g.hud.toast(`${spec.name}  ·  $${spec.price}     E to get off`); }
    if (s.id != null) this.gone.add(s.id);
    for (const list of [this.spots, this.left]) { const i = list.indexOf(s); if (i >= 0) list.splice(i, 1); }
    this.on = { kind: s.kind, yaw: p.yaw, speed: 0, group: this.#make(s.kind), turned: 0, roll: 0, phase: 0 };
    p.wheels = this.on;
    p.camYaw = p.yaw;
    this.near = null;
    g.hud.prompt('');
    this.#draw();
    return true;
  }

  // step off and leave it where it is
  off(thrown = false) {
    const on = this.on;
    if (!on) return;
    const g = this.game, p = g.player;
    if (p.drawn) { p.pos.x -= p.drawn.x; p.pos.y -= p.drawn.y; p.pos.z -= p.drawn.z; p.drawn = null; }
    on.group.removeFromParent();
    this.left.push({ kind: on.kind, x: p.pos.x, z: p.pos.z, y: g.world.floorAt(p.pos.x, p.pos.z), yaw: on.yaw, paid: !thrown });
    if (this.left.length > 12) this.left.shift();
    // beside it, not inside it
    p.pos.x += -Math.cos(on.yaw) * -0.55;
    p.pos.z += Math.sin(on.yaw) * -0.55;
    p.yaw = on.yaw;
    p.person.root.rotation.set(0, on.yaw, 0);
    p.vel.set(0, 0, 0);
    p.wheels = null;
    this.on = null;
    this.#draw();
  }

  // W to go, S to slow, A and D to steer
  drive(dt, input) {
    const on = this.on;
    if (!on) return;
    const g = this.game, p = g.player, spec = RIDES[on.kind];
    if (p.dead || p.car || p.riding) { this.off(); return; }
    const top = input.sprint ? spec.hard : spec.top;
    const want = input.y > 0 ? top : input.y < 0 ? 0 : on.speed * Math.exp(-0.25 * dt);
    const rate = want < on.speed ? (input.y < 0 ? 7 : 1.5) : spec.pick;
    on.speed += Math.sign(want - on.speed) * Math.min(Math.abs(want - on.speed), rate * dt);
    const steer = -input.x * spec.turn * (on.speed < 0.3 ? 0.5 : 1);
    on.yaw += steer * dt;
    p.camYaw += steer * dt;
    const fx = Math.sin(on.yaw), fz = Math.cos(on.yaw);
    const nx = p.pos.x + fx * on.speed * dt, nz = p.pos.z + fz * on.speed * dt;
    p.pos.x = nx;
    p.pos.z = nz;
    g.world.pushCircle(p.pos, 0.42, p.pos.y);
    // into a wall or a car at speed, and off he comes
    let hit = Math.hypot(p.pos.x - nx, p.pos.z - nz) > Math.max(0.02, on.speed * dt * 0.6) && on.speed > 3.5;
    for (const car of g.fleet.cars) {
      const dx = p.pos.x - car.pos.x, dz = p.pos.z - car.pos.z;
      if (dx * dx + dz * dz > 40) continue;
      const along = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw), side = dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw);
      if (Math.abs(along) > car.halfL + 0.3 || Math.abs(side) > car.halfW + 0.3) continue;
      if (on.speed + car.speed > 4) hit = true;
      const push = car.halfW + 0.32 - Math.abs(side);
      if (push > 0) { p.pos.x += Math.cos(car.yaw) * Math.sign(side) * push; p.pos.z -= Math.sin(car.yaw) * Math.sign(side) * push; }
      on.speed *= 0.3;
    }
    // people step out of the way of a slow one; a fast one knocks them down
    for (const q of g.crowd.peds) {
      if (!q.alive || q.ragdoll) continue;
      const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.75 || d < 0.001) continue;
      if (on.speed > 4.5 && d < 0.6) {
        q.fling(new THREE.Vector3(fx * on.speed * 0.6, 1.4, fz * on.speed * 0.6));
        on.speed *= 0.45;
      } else {
        q.pos.x += dx / d * (0.75 - d);
        q.pos.z += dz / d * (0.75 - d);
      }
    }
    if (hit) {
      const hurt = Math.min(30, on.speed * 3);
      this.off(true);
      p.hurt?.(hurt);
      p.shake = 1;
      return;
    }
    p.pos.y = g.world.floorAt(p.pos.x, p.pos.z);
    p.yaw = on.yaw;
    p.vel.set(0, 0, 0);
    on.roll += (Math.max(-0.28, Math.min(0.28, -steer * on.speed * 0.05)) - on.roll) * Math.min(1, dt * 6);
    const x = p.pos.x, y = p.pos.y, z = p.pos.z;
    this.#pose(dt, p.person, on, x, y, z, on.yaw, input.y > 0);
    p.drawn = { x: p.pos.x - x, y: p.pos.y - y, z: p.pos.z - z };
  }

  // ---- anyone on one ----

  // set the thing under them, then put their feet and hands where they belong
  #pose(dt, person, on, x, y, z, yaw, pushing) {
    const g = on.group, kind = on.kind;
    g.position.set(x, y, z);
    g.rotation.set(0, yaw, on.roll);
    for (const w of g.userData.wheels) w.rotation.x += on.speed * dt / PARTS[kind].at[0][1];
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;      // ahead, and to their right
    const spot = (ahead, right, up) => new THREE.Vector3(x + fx * ahead + rx * right, y + up, z + fz * ahead + rz * right);
    const fwd = new THREE.Vector3(fx, 0, fz), out = new THREE.Vector3(rx, -0.4, rz);
    const root = person.root;
    const arm = (side, s, at) => reach(person, `${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`, at, out.clone().set(rx * s - fx * 0.3, -0.8, rz * s - fz * 0.3));
    const leg = (side, at) => reach(person, `${side}_Thigh`, `${side}_Calf`, `${side}_Foot`, at, fwd);
    person.play('idle', 0.25);
    root.rotation.set(0, kind === 'board' ? yaw + Math.PI / 2 : yaw, 0);
    if (kind === 'scooter') {
      root.position.set(x - fx * 0.05, y + 0.12, z - fz * 0.05);
      person.tick(dt);
      root.updateMatrixWorld(true);
      leg('R', spot(0.06, 0.05, 0.27));
      leg('L', spot(-0.2, -0.05, 0.27));
      arm('R', 1, spot(0.31, 0.21, 1.1));
      arm('L', -1, spot(0.31, -0.21, 1.1));
    } else if (kind === 'board') {
      root.position.set(x, y - 0.05, z);
      person.tick(dt);
      root.updateMatrixWorld(true);
      // stood across it, knees soft
      leg('R', spot(-0.24, 0.02, 0.18));
      leg('L', spot(0.24, 0.02, 0.18));
    } else {
      root.position.set(x - fx * 0.2, y + 0.04, z - fz * 0.2);
      person.tick(dt);
      root.updateMatrixWorld(true);
      // bent over the bars
      const axis = new THREE.Vector3(fz, 0, -fx);
      for (const bone of ['Spine', 'Spine1', 'Spine2']) person.lean(bone, axis, 0.08);
      person.lean('Head', axis, -0.14);
      root.updateMatrixWorld(true);
      if (pushing || on.speed > 0.5 && on.phase !== undefined) on.phase += dt * (pushing ? on.speed * 1.3 : 0);
      const turn = on.phase;
      leg('R', spot(-0.08 + Math.sin(turn) * 0.16, 0.12, 0.37 + Math.cos(turn) * 0.16));
      leg('L', spot(-0.08 - Math.sin(turn) * 0.16, -0.12, 0.37 - Math.cos(turn) * 0.16));
      arm('R', 1, spot(0.13, 0.28, 1.08));
      arm('L', -1, spot(0.13, -0.28, 1.08));
    }
  }

  // ---- everyone else ----

  #spawn(at, look, near) {
    const g = this.game, { nav, crowd } = g;
    const edges = nav.around(at.x, at.z, 95, true).filter((e) => e.len > 30 && e.width >= 9 && !e.fast);
    for (let tries = 0; edges.length && tries < 8; tries++) {
      const edge = edges[Math.floor(Math.random() * edges.length)];
      const dir = edge.oneway || (Math.random() < 0.5 ? 1 : -1);
      const s = Math.random() * edge.len;
      const roll = Math.random();
      const kind = roll < 0.45 ? 'bike' : roll < 0.8 ? 'scooter' : 'board';
      // bikes and scooters keep inside the parked cars; boards take the pavement
      const offset = kind === 'board' ? g.kerbs.lateral(edge, dir, s, 1, -0.6) : edge.width / 2 - 3.1;
      const q = nav.point(edge, dir, s, offset);
      const d = Math.hypot(q.x - at.x, q.z - at.z);
      if (d < near || d > 90) continue;
      if (d < 45 && this.riders.length > 5 && ((q.x - at.x) * look.x + (q.z - at.z) * look.z) / d > 0.4) continue;
      const person = crowd.somebody();
      g.scene.add(person.root);
      const rider = { kind, edge, dir, s, offset, person, group: this.#make(kind), x: q.x, z: q.z, yaw: Math.atan2(q.fx, q.fz),
        speed: 0, cruise: RIDES[kind].top * (0.6 + Math.random() * 0.3), pace: 0, roll: 0, phase: Math.random() * 6 };
      rider.speed = rider.cruise;
      this.riders.push(rider);
      return;
    }
  }

  #drop(rider, keepPerson = false) {
    rider.group.removeFromParent();
    if (!keepPerson) {
      rider.person.root.removeFromParent();
      if (rider.person.clean && this.game.crowd.spare.length < 64) this.game.crowd.spare.push(rider.person);
      else rider.person.dispose();
    }
    this.riders.splice(this.riders.indexOf(rider), 1);
  }

  // knocked off: from here on they are one more person in the street
  #spill(rider, push) {
    const { crowd } = this.game;
    this.left.push({ kind: rider.kind, x: rider.x, z: rider.z, y: this.game.world.floorAt(rider.x, rider.z), yaw: rider.yaw + 1.3, paid: false });
    if (this.left.length > 12) this.left.shift();
    rider.person.root.position.y = this.game.world.floorAt(rider.x, rider.z);
    const ped = crowd.adopt(rider.person);
    ped.yaw = rider.yaw;
    if (push) ped.fling(push, 0, null, 0.9);
    else { ped.state = 'flee'; ped.timer = 8; ped.threat.copy(this.game.player.at); }
    this.#drop(rider, true);
    this.#draw();
  }

  // a shot or a bang near them
  scare(at, radius) {
    for (const r of [...this.riders]) if (Math.hypot(r.x - at.x, r.z - at.z) < radius * 0.6) this.#spill(r, null);
  }

  // something stood in their way: round it if there is room, or wait behind it
  #clear(r) {
    const g = this.game, fx = Math.sin(r.yaw), fz = Math.cos(r.yaw), board = r.kind === 'board', reach = (board ? 2.5 : 4) + r.speed * 1.5, now = r.shift || 0, most = board ? 1.5 : 3.4;
    let left = 0, right = 0, first = Infinity, pace = 0;
    const seen = (x, z, wide, long, v) => {
      const dx = x - r.x, dz = z - r.z, along = dx * fx + dz * fz;
      if (along < -long - 0.4 || along > reach + long || v > r.cruise) return;
      const c = dz * fx - dx * fz + now, room = wide + (board ? 0.4 : 0.55);
      if (c - room >= Math.max(0, now) + 0.02 || c + room <= Math.min(0, now) - 0.02) return;
      left = Math.min(left, c - room);
      right = Math.max(right, c + room);
      const gap = along - long - 1.1;
      if (gap < first) { first = gap; pace = v; }
    };
    for (const o of this.riders) if (o !== r) { const d = Math.abs(o.x - r.x) + Math.abs(o.z - r.z); if (d < 14 && Math.cos(o.yaw - r.yaw) > 0.3) seen(o.x, o.z, 0.3, 0.8, o.speed); }
    if (!board) for (const o of g.fleet.cars) {
      if (Math.abs(o.pos.x - r.x) > 16 || Math.abs(o.pos.z - r.z) > 16) continue;
      const s = Math.abs(Math.sin(o.yaw - r.yaw)), c = Math.abs(Math.cos(o.yaw - r.yaw));
      seen(o.pos.x, o.pos.z, o.halfW * c + o.halfL * s, o.halfL * c + o.halfW * s, Math.abs(o.speed || 0) * Math.max(0, Math.cos(o.yaw - r.yaw)));
    }
    for (const q of g.crowd.peds) if (Math.abs(q.pos.x - r.x) < 11 && Math.abs(q.pos.z - r.z) < 11) seen(q.pos.x, q.pos.z, 0.32, 0.3, 0);
    // on the pavement either side will do; on the road only out past it, never in among the parked cars
    const to = board && right < -left ? right : left;
    r.aside = Math.abs(to) <= most ? to : 0;
    const off = Math.abs(r.aside - now);
    r.most = first === Infinity ? null : Math.abs(to) > most ? Math.max(pace, Math.sqrt(Math.max(0, first) * 4)) : off > 0.35 && first < 3 + off * 2 ? Math.max(1.3, Math.sqrt(Math.max(0, first) * 4)) : null;
  }

  #others(dt, at, busy) {
    const g = this.game, look = g.camera.getWorldDirection(this.eye ||= new THREE.Vector3());
    const want = Math.round(RIDERS * busy * settings.values.riders);
    if (this.riders.length > want + (settings.values.riders ? 2 : 0)) this.#drop(this.riders.at(-1));
    if (this.riders.length < want) this.#spawn(at, look, this.riders.length < want / 2 ? 14 : 45);
    for (let i = this.riders.length - 1; i >= 0; i--) {
      const r = this.riders[i];
      let d = Math.hypot(r.x - at.x, r.z - at.z);
      if (d > 110) { this.#drop(r); continue; }
      // they stop for the lights like anyone on the road
      let speed = r.cruise;
      const red = g.traffic.limit(r, Math.sin(r.yaw), Math.cos(r.yaw));
      if (red != null) speed = Math.min(speed, red);
      if ((r.think = (r.think || 0) - dt) <= 0) { r.think = d < 60 ? 0.12 : 0.5; this.#clear(r); }
      if (r.most != null) speed = Math.min(speed, r.most);
      const way = (r.aside || 0) - (r.shift || 0);
      r.shift = (r.shift || 0) + Math.max(-1, Math.min(1, way * 2)) * Math.min(1.7, 0.3 + r.speed * 0.4) * dt;
      r.speed += Math.max(-6 * dt, Math.min(2.5 * dt, speed - r.speed));
      r.pace = r.speed;
      r.s += r.speed * dt;
      if (r.s >= r.edge.len) {
        const next = g.nav.next(r.edge, r.dir, r.kind !== 'board', 0.75);
        Object.assign(r, { edge: next.edge, dir: next.dir, s: 0 });
        r.offset = r.kind === 'board' ? next.edge.width / 2 + 1.6 : next.edge.width / 2 - 3.1;
      }
      const q = g.nav.point(r.edge, r.dir, r.s, (r.kind === 'board' ? g.kerbs.lateral(r.edge, r.dir, r.s, 1, -0.6) : r.offset) + (r.shift || 0));
      const k = Math.min(1, dt * 4);
      r.x += (q.x - r.x) * k;
      r.z += (q.z - r.z) * k;
      let turn = Math.atan2(q.fx, q.fz) - r.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      r.yaw += turn * Math.min(1, dt * 5);
      // run into them and they go over
      const mine = g.player.car;
      if (mine && mine.speed > 3 && Math.hypot(r.x - mine.pos.x, r.z - mine.pos.z) < mine.halfW + 0.9) {
        this.#spill(r, new THREE.Vector3(mine.vel.x, 2.5, mine.vel.y));
        continue;
      }
      if (this.on && this.on.speed > 3 && Math.hypot(r.x - g.player.pos.x, r.z - g.player.pos.z) < 0.9) { this.#spill(r, null); continue; }
      d = Math.hypot(r.x - at.x, r.z - at.z);
      const shown = d < 75 && (d < 9 || (r.x - g.camera.position.x) * look.x + (r.z - g.camera.position.z) * look.z > 0);
      r.group.visible = r.person.root.visible = shown;
      for (const m of r.person.meshes) m.castShadow = d < 13;
      // the further off, the less often hands and feet are put back where they go
      r.held = (r.held || 0) + dt;
      if (shown && r.held > (d < 20 ? 0 : d < 40 ? 0.03 : 0.07)) {
        this.#pose(r.held, r.person, r, r.x, g.world.floorAt(r.x, r.z), r.z, r.yaw, true);
        r.held = 0;
      }
    }
  }

  // ---- every frame ----

  update(dt, busy) {
    const g = this.game, p = g.player;
    const at = p.at;
    if ((this.wait -= dt) <= 0) {
      this.wait = 1;
      this.#stock(at);
    }
    this.#others(dt, at, busy);
    let near = null;
    if (!this.on && !p.car && !p.riding && !p.dead) {
      let best = 1.5;
      for (const list of [this.spots, this.left]) {
        for (const s of list) {
          const d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z);
          if (d < best) { best = d; near = s; }
        }
      }
    }
    if (near !== this.near) {
      this.near = near;
      if (near) { this.prompting = true; g.hud.prompt(`E   ${near.paid ? 'Get back on' : 'Rent'} ${RIDES[near.kind].name}${near.paid ? '' : `  $${RIDES[near.kind].price}`}`); }
      else if (this.prompting) { this.prompting = false; g.hud.prompt(''); }
    }
  }
}

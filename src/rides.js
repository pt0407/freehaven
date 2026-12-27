// Small wheels: rental scooters, the city's share bikes and skateboards, left
// along the pavements for him to take, and other people already out on them.
import { abroad } from './day.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { reach } from './ragdoll.js';
import { settings } from './settings.js';

// top: metres a second; hard: with Shift down; turn: radians a second
export const RIDES = {
  scooter: { name: 'ZIPPY scooter', price: 2, top: 6.5, hard: 8.5, pick: 4, turn: 2.6 },
  bike: { name: 'City Cycle bike', price: 3, top: 5.5, hard: 9.5, pick: 3, turn: 2.0 },
  board: { name: 'skateboard', price: 1, top: 4.5, hard: 6.5, pick: 2.5, turn: 2.3 },
};
const KINDS = Object.keys(RIDES);
const RIDERS = 16;                 // other people out on them at the busiest

const hash = (n) => {
  let t = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  t = Math.imul(t ^ (t >>> 16), 0x45d9f3b);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
};
const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);

// ---- the things themselves: x to the side, y up, z forward ----

function paint(geometry, hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const box = (w, h, d, x, y, z, hex, tilt = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), hex);
// a tube from one point to another
function tube(a, b, r, hex) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), way = to.clone().sub(from);
  const g = new THREE.CylinderGeometry(r, r, way.length(), 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return paint(g, hex);
}
function wheel(radius, thick, spokes) {
  const list = [paint(new THREE.TorusGeometry(radius - thick, thick, 8, 24).rotateY(Math.PI / 2), 0x101114),
    paint(new THREE.CylinderGeometry(0.025, 0.025, thick * 3, 8).rotateZ(Math.PI / 2), 0x9aa0a8)];
  if (spokes) {
    list.push(paint(new THREE.TorusGeometry(radius - thick * 2.2, 0.008, 4, 24).rotateY(Math.PI / 2), 0xb9c0c8));
    for (let i = 0; i < 6; i++) list.push(paint(new THREE.BoxGeometry(0.006, (radius - thick * 2) * 2, 0.006).rotateX(i * Math.PI / 6), 0xb9c0c8));
  } else list.push(paint(new THREE.CylinderGeometry(radius - thick * 1.6, radius - thick * 1.6, thick * 1.4, 16).rotateZ(Math.PI / 2), 0x3b4048));
  return mergeGeometries(list);
}

// each is its frame, and where its wheels go
function scooter() {
  const green = 0x2fd1a6, dark = 0x1b1e23;
  return {
    frame: mergeGeometries([box(0.19, 0.05, 0.62, 0, 0.13, 0.02, dark), box(0.17, 0.012, 0.56, 0, 0.16, 0.02, 0x2a2e35), box(0.195, 0.035, 0.5, 0, 0.11, 0.02, green),
      tube([0, 0.13, 0.33], [0, 0.24, 0.45], 0.033, dark), tube([0, 0.2, 0.46], [0, 1.08, 0.36], 0.026, green), tube([-0.25, 1.09, 0.36], [0.25, 1.09, 0.36], 0.018, dark),
      tube([-0.27, 1.09, 0.36], [-0.17, 1.09, 0.36], 0.024, 0x0c0d0f), tube([0.17, 1.09, 0.36], [0.27, 1.09, 0.36], 0.024, 0x0c0d0f),
      box(0.09, 0.07, 0.05, 0, 1.06, 0.4, 0xf4f6f8), box(0.1, 0.02, 0.19, 0, 0.245, -0.36, dark), box(0.07, 0.035, 0.015, 0, 0.21, -0.46, 0xd4342a),
      tube([0.02, 0.12, -0.1], [0.13, 0.01, -0.13], 0.011, dark)]),
    wheel: wheel(0.12, 0.035, false),
    at: [[0, 0.12, 0.47], [0, 0.12, -0.38]],
  };
}
function bike() {
  const blue = 0x1565c8, dark = 0x1b1e23, steel = 0xb9c0c8;
  const head = [0, 0.82, 0.4], seat = [0, 0.8, -0.2], crank = [0, 0.3, -0.04], back = [0, 0.33, -0.55], front = [0, 0.33, 0.57];
  return {
    frame: mergeGeometries([tube(crank, head, 0.03, blue), tube(crank, seat, 0.027, blue), tube([0, 0.66, -0.16], head, 0.022, blue), tube(crank, back, 0.018, blue),
      tube(seat, back, 0.018, blue), tube(front, head, 0.024, steel), tube(head, [0, 1.02, 0.37], 0.02, steel), tube([-0.27, 1.02, 0.33], [0.27, 1.02, 0.33], 0.016, dark),
      tube(seat, [0, 0.92, -0.23], 0.016, steel), box(0.13, 0.05, 0.27, 0, 0.93, -0.24, dark),
      box(0.3, 0.2, 0.22, 0, 0.84, 0.62, dark), box(0.34, 0.015, 0.26, 0, 0.95, 0.62, steel),       // the basket
      box(0.09, 0.03, 0.55, 0, 0.69, -0.55, blue), box(0.13, 0.11, 0.3, 0, 0.5, -0.56, blue),           // guard and skirt
      paint(new THREE.TorusGeometry(0.11, 0.01, 4, 20).rotateY(Math.PI / 2).translate(0.05, 0.3, -0.04), dark), box(0.06, 0.05, 0.03, 0, 0.73, -0.82, 0xd4342a)]),
    wheel: wheel(0.33, 0.028, true),
    at: [[0, 0.33, 0.57], [0, 0.33, -0.55]],
  };
}
function board() {
  const deck = 0x8a5a2e, grip = 0x17181b, steel = 0xb9c0c8;
  const list = [box(0.2, 0.014, 0.56, 0, 0.09, 0, deck), box(0.195, 0.004, 0.55, 0, 0.099, 0, grip),
    box(0.2, 0.014, 0.14, 0, 0.108, 0.343, deck, -0.28), box(0.2, 0.014, 0.14, 0, 0.108, -0.343, deck, 0.28)];
  for (const z of [-0.24, 0.24]) list.push(box(0.05, 0.035, 0.06, 0, 0.068, z, steel), tube([-0.1, 0.048, z], [0.1, 0.048, z], 0.008, steel));
  const small = paint(new THREE.CylinderGeometry(0.028, 0.028, 0.035, 12).rotateZ(Math.PI / 2), 0xf1ead8);
  return { frame: mergeGeometries(list), wheel: small, at: [[-0.1, 0.028, 0.24], [0.1, 0.028, 0.24], [-0.1, 0.028, -0.24], [0.1, 0.028, -0.24]] };
}

export class Rides {
  constructor(game) {
    this.game = game;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 });
    this.shapes = { scooter: scooter(), bike: bike(), board: board() };
    this.parked = {};
    for (const kind of KINDS) {
      const s = this.shapes[kind];
      // left standing, the wheels need not turn: one piece
      const whole = mergeGeometries([s.frame, ...s.at.map((p) => s.wheel.clone().translate(...p))]);
      const mesh = new THREE.InstancedMesh(whole, this.material, 220);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.count = 0;
      game.scene.add(mesh);
      this.parked[kind] = mesh;
    }
    this.spots = [];               // where one stands waiting
    this.gone = new Set();         // taken from there
    this.left = [];                // set down by him
    this.riders = [];
    this.on = null;
    this.wait = 0;
    this.near = null;
  }

  #make(kind) {
    const s = this.shapes[kind], group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const mesh = new THREE.Mesh(s.frame, this.material);
    mesh.castShadow = true;
    group.add(mesh);
    group.userData.wheels = s.at.map((p) => {
      const w = new THREE.Mesh(s.wheel, this.material);
      w.position.set(...p);
      group.add(w);
      return w;
    });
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
          const many = kind === 'bike' ? 7 : kind === 'board' ? 3 : 2 + Math.floor(hash(key + 5) * 3);
          const gap = kind === 'board' ? 0.45 : 0.75;
          for (let k = 0; k < many; k++) {
            const id = `${key}:${k}`;
            if (this.gone.has(id)) continue;
            const q = nav.point(edge, 1, from + k * gap, side * (edge.width / 2 + 0.95));
            if (world.inBuilding(q.x, q.z, 0.3)) continue;
            // across the kerb, noses to the road
            const yaw = Math.atan2(q.fx, q.fz) + side * Math.PI / 2;
            this.spots.push({ id, kind, x: q.x, z: q.z, y: world.floorAt(q.x, q.z), yaw });
          }
        }
      }
    }
    this.#draw();
  }

  #draw() {
    const counts = Object.fromEntries(KINDS.map((k) => [k, 0]));
    for (const s of [...this.spots, ...this.left]) {
      const mesh = this.parked[s.kind];
      if (counts[s.kind] >= 220) continue;
      mesh.setMatrixAt(counts[s.kind]++, m4.compose(v.set(s.x, s.y, s.z), quat.setFromAxisAngle(UP, s.yaw), one));
    }
    for (const kind of KINDS) {
      this.parked[kind].count = counts[kind];
      this.parked[kind].instanceMatrix.needsUpdate = true;
    }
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
    for (const w of g.userData.wheels) w.rotation.x += on.speed * dt / (kind === 'bike' ? 0.33 : kind === 'scooter' ? 0.12 : 0.028);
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
      leg('R', spot(0.06, 0.05, 0.25));
      leg('L', spot(-0.22, -0.05, 0.25));
      arm('R', 1, spot(0.34, 0.22, 1.11));
      arm('L', -1, spot(0.34, -0.22, 1.11));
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
      for (const bone of ['Spine', 'Spine1', 'Spine2']) person.lean(bone, axis, 0.17);
      person.lean('Head', axis, -0.3);
      root.updateMatrixWorld(true);
      if (pushing || on.speed > 0.5 && on.phase !== undefined) on.phase += dt * (pushing ? on.speed * 1.3 : 0);
      const turn = on.phase;
      leg('R', spot(-0.04 + Math.sin(turn) * 0.17, 0.11, 0.39 + Math.cos(turn) * 0.17));
      leg('L', spot(-0.04 - Math.sin(turn) * 0.17, -0.11, 0.39 - Math.cos(turn) * 0.17));
      arm('R', 1, spot(0.33, 0.23, 1.04));
      arm('L', -1, spot(0.33, -0.23, 1.04));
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
      const offset = kind === 'board' ? edge.width / 2 + 1.6 : edge.width / 2 - 3.1;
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
      if (r.kind !== 'board') {
        const red = g.traffic.limit(r, Math.sin(r.yaw), Math.cos(r.yaw));
        if (red != null) speed = Math.min(speed, red);
      }
      r.speed += Math.max(-6 * dt, Math.min(2.5 * dt, speed - r.speed));
      r.pace = r.speed;
      r.s += r.speed * dt;
      if (r.s >= r.edge.len) {
        const next = g.nav.next(r.edge, r.dir, r.kind !== 'board', 0.75);
        Object.assign(r, { edge: next.edge, dir: next.dir, s: 0 });
        r.offset = r.kind === 'board' ? next.edge.width / 2 + 1.6 : next.edge.width / 2 - 3.1;
      }
      const q = g.nav.point(r.edge, r.dir, r.s, r.offset);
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

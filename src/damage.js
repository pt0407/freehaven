// What crashes do to a car: panels crumple where they were struck, glass
// shatters, doors and the bonnet swing loose or tear off, wheels come away,
// and the pieces bounce about on the road.
import * as THREE from 'three';
import { clamp } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rnd = (k) => (Math.random() - 0.5) * k;
// the same corner always crumples the same way, so panels do not split apart
const grain = (x, y, z) => {
  const n = Math.sin(Math.round(x * 14) * 12.99 + Math.round(y * 14) * 78.23 + Math.round(z * 14) * 37.72) * 43758.55;
  return n - Math.floor(n);
};
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), a_ = new THREE.Matrix4();
const MASS = { door: 16, bonnet: 12, wheel: 18, post: 35, chunk: 0.35 };

// push a geometry in round a point; `point` and `dir` are in the geometry's own space
function crumple(geometry, point, dir, radius, depth) {
  const p = geometry.attributes.position, normal = geometry.attributes.normal;
  const list = p.array, moved = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = list[i * 3], y = list[i * 3 + 1], z = list[i * 3 + 2];
    const d = Math.hypot(x - point.x, y - point.y, z - point.z);
    if (d >= radius) continue;
    const g = grain(x, y, z);
    const k = (1 - d / radius) ** 1.5 * depth * (0.45 + g * 1.1);
    list[i * 3] = x + dir.x * k;
    list[i * 3 + 1] = y + dir.y * k + (g - 0.5) * k * (dir.y ? 0.25 : 0.55);
    list[i * 3 + 2] = z + dir.z * k;
    moved[i] = k;
  }
  // creased faces catch the light one by one
  for (let i = 0; i < p.count; i += 3) {
    if (Math.max(moved[i], moved[i + 1], moved[i + 2]) < 0.02) continue;
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    n.crossVectors(b, c).normalize();
    a.fromBufferAttribute(normal, i);
    if (n.dot(a) < 0) n.negate();
    n.lerp(a, 0.35).normalize();
    for (let j = 0; j < 3; j++) normal.setXYZ(i + j, n.x, n.y, n.z);
  }
  p.needsUpdate = normal.needsUpdate = true;
}

const burnt = new Map();
export function charred(paint) {
  const key = paint.getHexString();
  if (burnt.has(key)) return burnt.get(key);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.3, side: THREE.DoubleSide });
  const left = paint.clone();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.paint = { value: left };
    shader.vertexShader = 'varying vec3 vBurn; varying float vTop;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvBurn = position; vTop = normalize(mat3(modelMatrix) * objectNormal).y;');
    shader.fragmentShader = `uniform vec3 paint; varying vec3 vBurn; varying float vTop;
float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float big = vn(vBurn * 1.7) * 0.65 + vn(vBurn * 5.0) * 0.35, fine = vn(vBurn * 24.0);
  vec3 burn = mix(vec3(0.014, 0.012, 0.011), vec3(0.12, 0.1, 0.09), smoothstep(0.4, 0.66, big));
  float scale = vn(vBurn * 2.6 + 9.0) * 0.6 + vn(vBurn * 8.0 + 3.0) * 0.3 + fine * 0.1;
  burn = mix(burn, vec3(0.095, 0.042, 0.02), smoothstep(0.55, 0.72, scale));
  burn = mix(burn, paint * 0.3, smoothstep(0.6, 0.74, vn(vBurn * 1.2 + 31.0)) * smoothstep(-0.3, -1.5, vBurn.z));
  burn = mix(burn, vec3(0.27, 0.26, 0.24), smoothstep(0.66, 0.86, vn(vBurn * 3.6 + 57.0) + fine * 0.18) * clamp(vTop, 0.0, 1.0));
  diffuseColor.rgb = burn * (0.75 + fine * 0.5);`);
  };
  material.customProgramCacheKey = () => 'charred';
  burnt.set(key, material);
  return material;
}

// the sills and middle pillars a burnt car keeps when its doors go; the rest of
// its insides are part of the car itself
function gutted(car) {
  const t = car.rig.t, w = car.halfW, parts = [];
  const box = (x, y, z, sx, sy, sz) => parts.push(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z));
  const front = t.zF - 0.5, rear = t.zR + 0.35, mid = (front + rear) / 2;
  for (const s of [-1, 1]) {
    box(s * (w - 0.14), 0.34, mid, 0.14, 0.16, front - rear);
    box(s * (w - 0.17), 0.7, mid - 0.05, 0.06, 0.75, 0.08);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts));
  parts.forEach((g) => g.dispose());
  mesh.userData.own = true;
  return mesh;
}

// take out the glass round a point
function smash(geometry, point, radius) {
  const p = geometry.attributes.position;
  let broke = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.copy(a).add(b).add(c).divideScalar(3);
    if (n.distanceTo(point) > radius * (0.8 + grain(n.x, n.y, n.z) * 0.5)) continue;
    p.setXYZ(i + 1, a.x, a.y, a.z);
    p.setXYZ(i + 2, a.x, a.y, a.z);
    broke++;
  }
  p.needsUpdate = true;
  return broke;
}

export class Damage {
  constructor(game) {
    this.game = game;
    this.debris = [];
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.trim = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.55, metalness: 0.2 });
  }

  // every mesh of the body, with its own copy of the shape to bend
  #pieces(car) {
    const rig = car.rig;
    this.game.garage.works.split(rig);
    rig.damaged = true;
    const list = Object.values(rig.meshes).filter((m) => m.visible).map((mesh) => ({ mesh, at: null }));
    for (const leaf of Object.values(rig.leaves)) {
      if (leaf.gone) continue;
      for (const mesh of leaf.group.children) if (mesh.userData.part) list.push({ mesh, at: leaf.group.position });
    }
    for (const { mesh } of list) {
      if (mesh.userData.own) continue;
      // bending and breaking work face by face, so each needs corners of its own
      mesh.geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      mesh.userData.own = true;
    }
    return list;
  }

  // `point` and `dir` are in the car's frame
  dent(car, point, dir, radius, depth, glass = 0) {
    let broke = 0;
    for (const { mesh, at } of this.#pieces(car)) {
      const local = at ? point.clone().sub(at) : point;
      if (mesh.userData.part === 'glass') {
        if (glass) broke += smash(mesh.geometry, local.clone().setY(local.y + 0.45), glass);
        continue;
      }
      crumple(mesh.geometry, local, dir, radius, depth);
    }
    return broke;
  }

  // a knock: `contact` is where it landed and which way it pushed
  hit(car, impact) {
    const contact = car.contact;
    car.contact = null;
    if (car.type === 'wreck' || impact < 7 || !contact) return;
    const l = car.local(contact.x, contact.z);
    const point = new THREE.Vector3(clamp(l.x, -car.halfW, car.halfW), 0.66, clamp(l.z, -car.halfL, car.halfL));
    const s = Math.sin(car.yaw), co = Math.cos(car.yaw);
    const dir = new THREE.Vector3(contact.nx * co - contact.nz * s, 0, contact.nx * s + contact.nz * co).normalize();
    const hard = impact - 6;
    const broke = this.dent(car, point, dir, Math.min(1.35, 0.5 + hard * 0.04), Math.min(0.36, 0.04 + hard * 0.017),
      impact > 11 ? Math.min(1.5, 0.5 + hard * 0.05) : 0);
    const at = car.rig.body.localToWorld(point.clone());
    this.game.fx.sparks(at.x, at.y, at.z, Math.min(24, impact));
    if (broke) this.shards(at, Math.min(30, broke));
    this.chunks(car, at, Math.min(7, Math.floor(impact / 4)));

    if (point.z > 0) this.game.bullets.crash(car, impact);

    const front = point.z > car.halfL - 0.8, rear = point.z < -car.halfL + 0.8;
    const side = Math.sign(point.x) || 1;
    if (front && impact > 11) this.loosen(car, 'hood', impact > 23);
    if (!front && !rear && impact > 11) {
      const forward = !car.rig.t.door.rearZ || point.z > (car.rig.t.door.z + car.rig.t.door.rearZ) / 2;
      this.loosen(car, forward ? (side > 0 ? 'door' : 'door1') : (side > 0 ? 'door2' : 'door3'), impact > 22);
    }
    if (front || rear) car.bent = clamp(car.bent + side * (front ? 0.035 : -0.02) * (hard / 8), -0.15, 0.15);
    if (impact > 24) {
      car.pivots.forEach((w, i) => {
        if (!car.lost[i] && Math.hypot(w.position.x - point.x, w.position.z - point.z) < 1.15) this.wheel(car, i);
      });
    }
    // no belt: out through the windscreen
    if (impact > 23 && front && car.type !== 'player') this.game.occupants.throw(car, 'driver', impact);
  }

  // a door or the bonnet comes unlatched, or comes off altogether
  loosen(car, name, off = false) {
    this.game.garage.works.split(car.rig);
    const leaf = car.rig.leaves[name];
    if (!leaf || leaf.gone) return;
    car.rig.damaged = true;
    if (off) this.tear(car, name);
    else car.doors[name] = { at: leaf.open || 0.05, want: 0, vel: 2.5, hold: 0, loose: true };
  }

  tear(car, name, push = 0) {
    this.game.garage.works.split(car.rig);
    const leaf = car.rig.leaves[name];
    if (!leaf || leaf.gone) return;
    car.rig.damaged = true;
    const group = leaf.group;
    // turn it about its own middle, not about its hinge
    const box = new THREE.Box3();
    for (const mesh of group.children) {
      if (!mesh.userData.part) continue;
      mesh.geometry.computeBoundingBox();
      box.union(mesh.geometry.boundingBox);
    }
    group.updateWorldMatrix(true, false);
    const holder = new THREE.Group();
    holder.position.copy(group.localToWorld(box.getCenter(new THREE.Vector3())));
    group.getWorldQuaternion(holder.quaternion);
    this.game.scene.add(holder);
    holder.updateMatrixWorld();
    holder.attach(group);
    for (const mesh of group.children) mesh.castShadow = true;
    leaf.gone = true;
    delete car.doors[name];
    const out = holder.position.clone().sub(car.pos).setY(0).normalize();
    this.add(holder, new THREE.Vector3(car.vel.x * 0.8 + out.x * (2.5 + push) + rnd(2), 2.5 + Math.random() * 2 + push * 0.5, car.vel.y * 0.8 + out.z * (2.5 + push) + rnd(2)),
      new THREE.Vector3(rnd(8), rnd(5), rnd(8)), name === 'hood' ? 0.08 : 0.14, name === 'hood' ? 'bonnet' : 'door');
  }

  wheel(car, i, push = 0) {
    if (car.lost[i]) return;
    car.lost[i] = true;
    const pivot = car.pivots[i];
    pivot.updateWorldMatrix(true, false);
    this.game.garage.works.split(car.rig);
    car.rig.damaged = true;
    const loose = pivot.clone(true);
    pivot.getWorldPosition(loose.position);
    pivot.getWorldQuaternion(loose.quaternion);
    for (const mesh of loose.children) mesh.castShadow = true;
    pivot.visible = false;
    this.game.scene.add(loose);
    const out = loose.position.clone().sub(car.pos).setY(0).normalize();
    this.add(loose, new THREE.Vector3(car.vel.x + out.x * (2 + push), 2 + push, car.vel.y + out.z * (2 + push)), new THREE.Vector3(), car.radius, 'wheel');
  }

  chunks(car, at, count) {
    for (let i = 0; i < count; i++) {
      const paint = i % 2 === 0;
      const mesh = new THREE.Mesh(this.box, paint ? car.rig.materials.plain : this.trim);
      mesh.scale.set(0.05 + Math.random() * 0.22, 0.015 + Math.random() * 0.05, 0.05 + Math.random() * 0.18);
      mesh.position.copy(at);
      this.game.scene.add(mesh);
      this.add(mesh, new THREE.Vector3(car.vel.x * 0.5 + rnd(7), 1.5 + Math.random() * 4, car.vel.y * 0.5 + rnd(7)), new THREE.Vector3(rnd(16), rnd(16), rnd(16)), 0.02, 'chunk');
    }
  }

  shards(at, n) {
    for (let i = 0; i < n; i++) {
      this.game.fx.fire.emit(at.x + rnd(0.5), at.y + 0.35 + rnd(0.3), at.z + rnd(0.5),
        { vx: rnd(5), vy: Math.random() * 2.5, vz: rnd(5), life: 0.35 + Math.random() * 0.4, size: 0.045, color: 0x9fc4d8, alpha: 0.8, gravity: -12 });
    }
  }

  // hand a loose thing to the physics. `extra` gives its shape and weight
  add(object, vel, spin, radius, kind, extra = null) {
    const physics = this.game.physics;
    const parts = extra?.parts || (kind === 'wheel'
      ? [{ kind: 'wheel', size: [0.11, radius], turn: new THREE.Quaternion().setFromUnitVectors(Y, X) }]
      : [this.#boxed(object)]);
    const wheel = kind === 'wheel';
    const thing = physics.body(physics.compound(parts), object.position, object.quaternion, {
      mass: extra?.mass ?? MASS[kind] ?? 2, friction: wheel || kind === 'limb' ? 0.9 : 0.6, bounce: wheel ? 0.35 : kind === 'limb' ? 0.05 : 0.15,
      linear: kind === 'limb' ? 0.15 : 0.05, angular: kind === 'limb' ? 1.6 : wheel ? 0.05 : 0.3, fast: kind !== 'chunk',
    });
    physics.setVelocity(thing, vel);
    physics.setSpin(thing, spin);
    const made = { object, vel: vel.clone(), radius, kind, extra, thing, life: 0 };
    this.debris.push(made);
    while (this.debris.length > 80) this.drop(this.debris.shift());
    return made;
  }

  // a box about what is drawn, in its own frame
  #boxed(object) {
    object.updateWorldMatrix(true, true);
    const inverse = new THREE.Matrix4().compose(object.position, object.quaternion, ONE).invert();
    const box = new THREE.Box3(), one = new THREE.Box3();
    object.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(one.copy(o.geometry.boundingBox).applyMatrix4(a_.multiplyMatrices(inverse, o.matrixWorld)));
    });
    const size = box.getSize(new THREE.Vector3()), at = box.getCenter(new THREE.Vector3());
    return { kind: 'box', size: [Math.max(0.015, size.x / 2), Math.max(0.015, size.y / 2), Math.max(0.015, size.z / 2)], at };
  }

  // off the physics, still in the world: somebody has picked it up
  take(i) {
    const [d] = this.debris.splice(i, 1);
    this.game.physics.remove(d.thing);
    return d;
  }

  // gone for good: free any shape made just for it
  drop(d) {
    this.game.physics.remove(d.thing);
    d.object.removeFromParent();
    d.object.traverse((o) => { if (o.userData.own) o.geometry.dispose(); });
  }

  // burnt out: crushed, glassless, the bonnet sprung and maybe a door off, but a car still
  wreck(car, burnt) {
    this.game.garage.works.split(car.rig);
    const { halfW: w, halfL: l, height } = car;
    const side = Math.random() < 0.5 ? -1 : 1;
    // nose in, one flank caved, roof sagging
    this.dent(car, new THREE.Vector3(rnd(w), 0.72, l * 0.92), new THREE.Vector3(rnd(0.3), 0, -1).normalize(), 1.15, 0.22, 9);
    this.dent(car, new THREE.Vector3(side * w, 0.7, rnd(l * 0.7)), new THREE.Vector3(-side, 0, rnd(0.3)).normalize(), 0.95, 0.13);
    this.dent(car, new THREE.Vector3(rnd(w * 0.5), height * 0.96, rnd(l * 0.4) - 0.2), new THREE.Vector3(0, -1, 0), 1.25, 0.12);
    const before = this.debris.length;
    const doors = Object.keys(car.rig.leaves).filter((name) => name.startsWith('door') && !car.rig.leaves[name].gone);
    if (doors.length && Math.random() < 0.6) this.tear(car, doors[Math.floor(Math.random() * doors.length)], 3 + Math.random() * 3);
    // the bonnet springs up and stays buckled there
    if (car.rig.leaves.hood && !car.rig.leaves.hood.gone) car.doors.hood = { at: 0.3 + Math.random() * 0.45, want: 0, vel: 0, hold: 0, loose: true };
    if (Math.random() < 0.4) this.wheel(car, Math.floor(Math.random() * 4), 3);
    this.chunks(car, car.pos.clone().setY(car.pos.y + 0.8), 8);
    for (const piece of this.debris.slice(before)) piece.object.traverse((o) => { if (o.isMesh) o.material = burnt; });
    const inside = gutted(car);
    inside.material = burnt;
    car.rig.body.add(inside);
    // no air left in the tyres: it sits down on its rims
    car.sag = 0.07;
    car.rig.body.position.y -= car.sag;
  }

  // a car is gone from the world: free what was made just for it
  release(car) {
    car.mesh.traverse((o) => { if (o.userData.own) o.geometry.dispose(); });
  }

  // a blast lifts everything near it
  blast(at, reach) {
    const physics = this.game.physics;
    for (const d of this.debris) {
      const gap = d.object.position.distanceTo(at);
      if (gap > reach) continue;
      const share = 1 - gap / reach;
      d.vel.add(d.object.position.clone().sub(at).setY(0).normalize().multiplyScalar(13 * share));
      d.vel.y += 7 * share;
      physics.setVelocity(d.thing, d.vel);
      physics.setSpin(d.thing, n.set(rnd(12), rnd(12), rnd(12)));
    }
  }

  update(dt) {
    const { physics, world } = this.game;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i], o = d.object;
      d.life += dt;
      if (d.life > (d.kind === 'limb' ? 90 : 25)) { this.drop(d); this.debris.splice(i, 1); continue; }
      if (!physics.awake(d.thing)) continue;
      const fall = d.vel.y;
      physics.read(d.thing, o.position, o.quaternion);
      physics.velocity(d.thing, d.vel);
      const floor = world.floorAt(o.position.x, o.position.z);
      if (o.position.y < floor - 0.3) { o.position.y = floor + 0.2; physics.setPosition(d.thing, o.position); }
      if (fall < -3 && d.vel.y > fall + 2 && d.kind !== 'chunk' && d.kind !== 'limb') this.game.fx.dust(o.position.x, floor, o.position.z, 0x9a948a, 3);
    }
  }
}

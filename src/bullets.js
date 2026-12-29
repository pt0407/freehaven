// What a bullet leaves behind it. In a car's skin: a dark hole in a ring of bare
// metal, on the panel it went through, so it moves with the car and swings with
// the door. In its glass: the windscreen stars and whitens and gives way in the
// end; the side windows go all at once. Whoever sits behind it may be hit. In a
// building: a crater with the paint blown off round it.
import * as THREE from 'three';
import { clamp } from './util.js';

const Z = new THREE.Vector3(0, 0, 1);
const p = new THREE.Vector3(), n = new THREE.Vector3(), s = new THREE.Vector3(), v = new THREE.Vector3();
const q = new THREE.Quaternion(), spin = new THREE.Quaternion(), m = new THREE.Matrix4(), back = new THREE.Matrix4();
const ray = new THREE.Raycaster();
const MOST = 40, SCREEN = 9;              // marks on one panel; the windscreen's number in the glass
const rnd = Math.random;

function canvas(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// torn outline round a middle
function blob(g, x, y, r, rough, points = 26) {
  g.beginPath();
  for (let i = 0; i <= points; i++) {
    const a = i / points * Math.PI * 2, k = r * (1 - rough + rnd() * rough * 2);
    g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  g.closePath();
}

const metal = () => canvas(128, (g) => {
  const soot = g.createRadialGradient(64, 64, 10, 64, 64, 62);
  soot.addColorStop(0, 'rgba(10,9,8,0.75)'); soot.addColorStop(0.5, 'rgba(20,18,16,0.28)'); soot.addColorStop(1, 'rgba(20,18,16,0)');
  g.fillStyle = soot; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(64,60,57,0.95)'; blob(g, 64, 64, 34, 0.16); g.fill();       // primer, where the paint flaked
  g.fillStyle = '#b9bcbf'; blob(g, 64, 64, 27, 0.13); g.fill();                    // bare steel, pushed in
  const lip = g.createLinearGradient(44, 44, 84, 84);
  lip.addColorStop(0, 'rgba(30,30,32,0.9)'); lip.addColorStop(0.55, 'rgba(120,122,126,0.2)'); lip.addColorStop(1, 'rgba(255,255,255,0.95)');
  g.fillStyle = lip; blob(g, 64, 64, 23, 0.08); g.fill();
  g.fillStyle = '#050505'; blob(g, 64, 64, 14, 0.12); g.fill();
});

// cracks running out from the hole, rings broken between them, crushed white at the middle
const star = (seed) => canvas(256, (g) => {
  const c = 128, arms = 15 + seed * 3, at = [];
  const mist = g.createRadialGradient(c, c, 4, c, c, 120);
  mist.addColorStop(0, 'rgba(236,244,246,0.72)'); mist.addColorStop(0.22, 'rgba(226,236,240,0.3)'); mist.addColorStop(1, 'rgba(226,236,240,0)');
  g.fillStyle = mist; g.fillRect(0, 0, 256, 256);
  g.lineCap = 'round';
  for (let i = 0; i < arms; i++) {
    let a = (i + rnd() * 0.7) / arms * Math.PI * 2, r = 9;
    const far = 48 + rnd() * 76, line = [[c + Math.cos(a) * r, c + Math.sin(a) * r]];
    while (r < far) { r += 9 + rnd() * 9; a += (rnd() - 0.5) * 0.13; line.push([c + Math.cos(a) * r, c + Math.sin(a) * r]); }
    at.push(line);
    for (let k = 1; k < line.length; k++) {
      const fade = 1 - k / line.length * 0.65;
      g.strokeStyle = `rgba(20,28,32,${0.4 * fade})`; g.lineWidth = 2.6 * fade; g.beginPath(); g.moveTo(line[k - 1][0] + 1, line[k - 1][1] + 1); g.lineTo(line[k][0] + 1, line[k][1] + 1); g.stroke();
      g.strokeStyle = `rgba(244,250,252,${0.95 * fade})`; g.lineWidth = 1.5 * fade; g.beginPath(); g.moveTo(...line[k - 1]); g.lineTo(...line[k]); g.stroke();
    }
  }
  for (let ring = 1; ring < 7; ring++) for (let i = 0; i < arms; i++) {
    const a = at[i][ring], b = at[(i + 1) % arms][ring];
    if (!a || !b || rnd() < 0.24 + ring * 0.09) continue;
    g.strokeStyle = `rgba(240,248,250,${0.75 - ring * 0.08})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
  }
  g.fillStyle = 'rgba(244,250,250,0.9)'; blob(g, c, c, 13, 0.3); g.fill();
  g.fillStyle = 'rgba(8,10,12,0.96)'; blob(g, c, c, 6, 0.2); g.fill();
});

export const crater = () => canvas(128, (g) => {
  const dust = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  dust.addColorStop(0, 'rgba(186,178,166,0.8)'); dust.addColorStop(0.45, 'rgba(168,160,148,0.34)'); dust.addColorStop(1, 'rgba(150,142,130,0)');
  g.fillStyle = dust; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(176,168,156,0.96)'; blob(g, 64, 64, 33, 0.24); g.fill();
  g.fillStyle = 'rgba(112,104,95,0.95)'; blob(g, 63, 62, 23, 0.2); g.fill();
  g.fillStyle = 'rgba(20,17,15,0.97)'; blob(g, 62, 61, 13, 0.18); g.fill();
});

export class Bullets {
  constructor(game) {
    this.game = game;
    this.flat = new THREE.PlaneGeometry(1, 1);
    const skin = (map, more) => {
      const out = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...more });
      return out;
    };
    this.steel = skin(metal(), { roughness: 0.42, metalness: 0.55 });
    this.stars = [0, 1, 2].map((i) => skin(star(i), { roughness: 0.25, side: THREE.DoubleSide }));
    this.seen = { holes: 0, stars: 0, panes: 0, riders: 0 };
    this.busy = 0;
  }

  // for the warm-up at the start, so the first shot costs nothing
  samples() {
    return [this.steel, this.stars[0]].map((material) => {
      const mesh = new THREE.InstancedMesh(this.flat, material, 1);
      mesh.setMatrixAt(0, new THREE.Matrix4());
      return mesh;
    });
  }

  // one round at a car: from outside, along `dir`. `at` is where its box was met
  car(car, at, dir, power = 30) {
    const { works } = this.game.garage, rig = car.rig;
    if (!rig?.t || car.plain || car.type === 'wreck' || this.busy > 3) return null;
    this.busy++;
    works.split(rig);
    rig.damaged = true;
    car.mesh.updateWorldMatrix(true, true);
    const list = [];
    rig.body.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.visible && o.userData.part && o.userData.part !== 'badge') list.push(o); });
    for (const pivot of rig.pivots) if (pivot.visible) list.push(...pivot.children.filter((o) => o.isMesh && o.userData.part));
    ray.set(p.copy(at).addScaledVector(dir, -0.6), dir);
    ray.far = 7;
    const met = ray.intersectObjects(list, false), first = met[0];
    if (!first) return null;
    let glass = 0;
    for (const hit of met) {
      if (hit.object.userData.part !== 'glass') { if (hit === first || hit.distance - first.distance < 0.6 && !glass) this.#mark(hit, dir, this.steel, 0.075 + rnd() * 0.03, 'steel'); break; }
      if (glass++ > 1) break;
      this.#pane(car, hit, dir);
      if (hit.object.userData.part === 'glass') this.#rider(car, hit.point, dir, power);
    }
    return first;
  }

  // a mark on a panel, kept in the panel's own space
  #mark(hit, dir, material, size, kind) {
    const mesh = hit.object, on = mesh.parent;
    const marks = (on.userData.marks ||= {});
    let set = marks[kind];
    if (!set) {
      set = marks[kind] = new THREE.InstancedMesh(this.flat, material, MOST);
      set.count = 0;
      set.next = 0;
      set.frustumCulled = false;
      set.renderOrder = 3;
      set.receiveShadow = true;
      on.add(set);
    }
    const i = set.next;
    set.next = (i + 1) % MOST;
    set.count = Math.min(MOST, set.count + 1);
    n.copy(hit.face.normal);
    if (hit.normal) n.copy(hit.normal);
    v.copy(dir).transformDirection(back.copy(mesh.matrixWorld).invert());
    if (n.dot(v) > 0) n.negate();
    mesh.worldToLocal(p.copy(hit.point)).addScaledVector(n, 0.004);
    p.applyMatrix4(mesh.matrix);
    n.transformDirection(mesh.matrix);
    q.setFromUnitVectors(Z, n).multiply(spin.setFromAxisAngle(Z, rnd() * 6.3));
    set.setMatrixAt(i, m.compose(p, q, s.set(size, size, 1)));
    set.instanceMatrix.needsUpdate = true;
    this.seen[kind === 'steel' ? 'holes' : 'stars']++;
    return set;
  }

  // which sheet of glass each face belongs to: faces that share a corner are one pane
  #panes(mesh) {
    if (!mesh.userData.own) {
      mesh.geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      mesh.userData.own = true;
    }
    const g = mesh.geometry;
    if (g.userData.panes) return g.userData.panes;
    const at = g.attributes.position, faces = at.count / 3, up = Int32Array.from({ length: faces }, (_, i) => i), first = new Map();
    const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < at.count; i++) {
      const key = `${Math.round(at.getX(i) * 500)},${Math.round(at.getY(i) * 500)},${Math.round(at.getZ(i) * 500)}`, f = Math.floor(i / 3), was = first.get(key);
      if (was == null) first.set(key, f); else up[root(f)] = root(was);
    }
    return (g.userData.panes = Int32Array.from(up, (_, i) => root(i)));
  }

  #pane(car, hit, dir) {
    const mesh = hit.object, kind = mesh.geometry.attributes.surf ? Math.round(mesh.geometry.attributes.surf.getZ(hit.face.a) * 10) : 0;
    const panes = this.#panes(mesh), id = panes[hit.faceIndex], count = (car.shotGlass ||= new Map()), key = `${mesh.uuid}|${id}`;
    const hits = (count.get(key) || 0) + 1, front = kind === SCREEN;
    count.set(key, hits);
    if (kind === 7 || kind === 8) { this.shatter(car, mesh, id, hit.point, 8); return; }
    // laminated in front: it stars and holds, until there is little left to hold
    if (front ? hits < 7 : hits < 2 && rnd() < 0.3) {
      this.#mark(hit, dir, this.stars[Math.floor(rnd() * 3)], front ? 0.34 + rnd() * 0.3 + hits * 0.05 : 0.5, `star${Math.floor(rnd() * 2)}`);
      this.#chime(hit.point, 6);
      return;
    }
    this.shatter(car, mesh, id, hit.point, front ? 34 : 24);
  }

  // the whole pane goes, and the cracks that were in it
  shatter(car, mesh, id, point, bits) {
    const g = mesh.geometry, at = g.attributes.position, panes = g.userData.panes, box = new THREE.Box3();
    for (let f = 0; f < panes.length; f++) {
      if (panes[f] !== id) continue;
      const i = f * 3, x = at.getX(i), y = at.getY(i), z = at.getZ(i);
      box.expandByPoint(v.set(x, y, z));
      at.setXYZ(i + 1, x, y, z);
      at.setXYZ(i + 2, x, y, z);
    }
    at.needsUpdate = true;
    box.expandByScalar(0.12);
    for (const [kind, set] of Object.entries(mesh.parent.userData.marks || {})) {
      if (kind === 'steel') continue;
      for (let i = 0; i < set.count; i++) {
        set.getMatrixAt(i, m);
        if (box.containsPoint(v.setFromMatrixPosition(m).sub(mesh.position))) { set.setMatrixAt(i, m.makeScale(0, 0, 0)); set.instanceMatrix.needsUpdate = true; }
      }
    }
    this.seen.panes++;
    this.#chime(point, bits, 0.55);
  }

  #chime(at, bits, loud = 0.25) {
    const { game } = this;
    game.damage.shards(v.copy(at).setY(at.y - 0.35), bits);
    const near = clamp(1 - at.distanceTo(game.camera.position) / 45, 0, 1);
    if (near) for (let i = 0; i < 3; i++) game.sound.tone(3200 + rnd() * 3800, 0.05 + rnd() * 0.09, 0.05 * loud * near * 2, 900);
  }

  // a crash stars the windscreen without anyone shooting at it
  crash(car, impact) {
    if (impact < 9 || !car.rig?.t || car.plain) return;
    const { works } = this.game.garage;
    works.split(car.rig);
    car.mesh.updateWorldMatrix(true, true);
    const c = Math.cos(car.yaw), sn = Math.sin(car.yaw), dir = new THREE.Vector3(-sn, -0.35, -c).normalize();
    for (let k = 0; k < Math.min(3, Math.floor(impact / 8)); k++) {
      const x = (rnd() - 0.5) * car.halfW, y = car.height * 0.72;
      ray.set(p.set(car.pos.x + x * c + sn * car.halfL * 1.3, car.pos.y + y + 0.4, car.pos.z - x * sn + c * car.halfL * 1.3), dir);
      ray.far = 9;
      const glass = [];
      car.rig.body.traverse((o) => { if (o.isMesh && o.userData.part === 'glass' && o.visible) glass.push(o); });
      const hit = ray.intersectObjects(glass, false).find((h) => Math.round((h.object.geometry.attributes.surf?.getZ(h.face.a) || 0) * 10) === SCREEN);
      if (hit) this.#mark(hit, dir, this.stars[k % 3], 0.5 + Math.min(0.6, impact * 0.02), `star${k % 2}`);
    }
  }

  // somebody sitting in the way of it
  #rider(car, point, dir, power) {
    for (const rider of [...(car.riders || [])]) {
      const head = rider.person?.bones.Head;
      if (!head || rider.shot) continue;
      head.getWorldPosition(v);
      for (const [drop, reach] of [[0, 0.17], [0.38, 0.26]]) {
        s.copy(v).setY(v.y - drop).sub(point);
        const along = s.dot(dir);
        if (along < 0 || s.lengthSq() - along * along > reach * reach) continue;
        rider.hp = (rider.hp ?? 100) - power * (drop ? 1.2 : 3);
        this.game.fx.blood(v.x, v.y - drop, v.z);
        this.seen.riders++;
        if (rider.hp <= 0) this.#slumped(car, rider);
        return;
      }
    }
  }

  // dead at the wheel: out of the door in a heap, and the car rolls on by itself
  #slumped(car, rider) {
    const id = rider.seat;
    const side = this.game.occupants.beside(car, id, 0.2).sub(car.pos).setY(0).normalize().multiplyScalar(1.6);
    side.y = 0.3;
    if (id === 'driver' && car.type === 'traffic') car.type = 'loose';
    car.swing?.(this.game.occupants.doorOf(id), 1, 1.4);
    const ped = this.game.occupants.throw(car, id, 1, side, 'flee');
    if (ped) { ped.hit(400, side, { part: 'head', kind: 'bullet' }); this.game.bledOut(ped); if (car.byPlayer) this.game.police.offence(ped.cop ? 'copkill' : 'killing', { victim: ped }); }
  }

  // the way a wall faces, towards whoever shot at it
  facing(dir) {
    const w = this.game.world.hitWall;
    if (!w) return n.set(-dir.x, 0, -dir.z).normalize().clone();
    const x = w.bz - w.az, z = w.ax - w.bx, l = Math.hypot(x, z) || 1, k = x * dir.x + z * dir.z > 0 ? -1 : 1;
    return new THREE.Vector3(x / l * k, 0, z / l * k);
  }

  update() { this.busy = 0; }
}

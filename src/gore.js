// Gore as in the Godot game. A bullet leaves a wound going in and a ragged one
// coming out, on the skin and clothes, the cloth soaking round them. When
// enough has hit one place the body is cut across there: the triangles the cut
// passes through are split, both ends are closed with flesh and bone, and what
// came off becomes a loose thing with a physics body of its own. F picks it up.
import * as THREE from 'three';
import { CUTS, STRUCK, FAR_END, share } from './cuts.js';

// the solid shape of a person: [from, to, radius, part, bone a wound stays on]
const SOLID = [
  ['Head', 'Head', 0.115, 'head', 'Head'], ['Spine1', 'Neck', 0.15, 'chest', 'Spine2'], ['Pelvis', 'Spine1', 0.14, 'belly', 'Spine'],
  ['L_UpperArm', 'L_Forearm', 0.058, 'arm_l', 'L_UpperArm'], ['L_Forearm', 'L_Hand', 0.045, 'arm_l', 'L_Forearm'],
  ['R_UpperArm', 'R_Forearm', 0.058, 'arm_r', 'R_UpperArm'], ['R_Forearm', 'R_Hand', 0.045, 'arm_r', 'R_Forearm'],
  ['L_Thigh', 'L_Calf', 0.088, 'leg_l', 'L_Thigh'], ['L_Calf', 'L_Foot', 0.062, 'leg_l', 'L_Calf'],
  ['R_Thigh', 'R_Calf', 0.088, 'leg_r', 'R_Thigh'], ['R_Calf', 'R_Foot', 0.062, 'leg_r', 'R_Calf'],
  ['L_Hand', 'L_Finger2', 0.04, 'arm_l', 'L_Hand'], ['R_Hand', 'R_Finger2', 0.04, 'arm_r', 'R_Hand'],
  ['L_Foot', 'L_Toe0', 0.055, 'leg_l', 'L_Foot'], ['R_Foot', 'R_Toe0', 0.055, 'leg_r', 'R_Foot'],
];
const MARKS = 260, WOUNDS = 20;
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vd = new THREE.Vector3();
const m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4(), quat = new THREE.Quaternion(), turn = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const rnd = (k = 1) => (Math.random() - 0.5) * k;

function canvas(width, height, draw) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  draw(c.getContext('2d'), width, height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// an irregular spill with drops flung round it
const splat = (seed, pool) => canvas(256, 256, (g) => {
  const random = seeded(seed);
  const blob = (x, y, r, alpha) => {
    g.fillStyle = `rgba(${74 + random() * 24 | 0},2,3,${alpha})`;
    g.beginPath();
    for (let i = 0; i <= 14; i++) {
      const at = i / 14 * Math.PI * 2, k = r * (pool ? 0.86 + random() * 0.2 : 0.55 + random() * 0.6);
      g[i ? 'lineTo' : 'moveTo'](x + Math.cos(at) * k, y + Math.sin(at) * k);
    }
    g.fill();
  };
  blob(128, 128, pool ? 100 : 52, pool ? 0.93 : 0.9);
  blob(128, 128, pool ? 70 : 34, 0.8);
  if (!pool) for (let i = 0; i < 34; i++) { const at = random() * 6.3, far = 45 + random() * 75; blob(128 + Math.cos(at) * far, 128 + Math.sin(at) * far, 2 + random() * 9 * (1 - far / 140), 0.85); }
});

// trickles down a wall
const trickle = () => canvas(128, 256, (g) => {
  const random = seeded(71);
  for (let i = 0; i < 6; i++) {
    let x = 20 + random() * 88;
    const long = 80 + random() * 170, wide = 3 + random() * 5;
    g.strokeStyle = 'rgba(78,2,3,0.9)';
    g.lineWidth = wide;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, 2);
    for (let y = 2; y < long; y += 14) g.lineTo(x += (random() - 0.5) * 3, y);
    g.stroke();
    g.fillStyle = 'rgba(70,1,2,0.95)';
    g.beginPath();
    g.arc(x, long, wide * 0.75, 0, 7);
    g.fill();
  }
});

const sole = () => canvas(64, 128, (g) => {
  g.fillStyle = 'rgba(72,3,4,0.8)';
  g.beginPath(); g.ellipse(32, 42, 17, 30, 0, 0, 7); g.fill();
  g.beginPath(); g.ellipse(32, 98, 13, 17, 0, 0, 7); g.fill();
});

// the cut end: skin, fat, meat and bone, in rings
const flesh = () => canvas(128, 128, (g) => {
  const random = seeded(5);
  const ring = (r, colour) => { g.fillStyle = colour; g.beginPath(); g.arc(64, 64, r, 0, 7); g.fill(); };
  g.fillStyle = '#4a0505'; g.fillRect(0, 0, 128, 128);
  ring(62, '#b9806a'); ring(57, '#c9a25e'); ring(51, '#7d0b0b');
  for (let i = 0; i < 300; i++) { const at = random() * 6.3, far = Math.sqrt(random()) * 49; g.fillStyle = `rgba(${random() < 0.5 ? '40,0,0' : '170,30,25'},0.55)`; g.fillRect(64 + Math.cos(at) * far, 64 + Math.sin(at) * far, 2 + random() * 7, 2 + random() * 4); }
  ring(15, '#7a2b22');
});

// ---- wounds painted on the body, in the shape as modelled so they move with it ----

const GLSL = `
uniform vec4 uWound[${WOUNDS}]; uniform float uKind[${WOUNDS}]; uniform int uCount; uniform vec3 uDown; varying vec3 vBind;
float goreHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float goreNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(goreHash(i), goreHash(i + vec3(1, 0, 0)), f.x), mix(goreHash(i + vec3(0, 1, 0)), goreHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(goreHash(i + vec3(0, 0, 1)), goreHash(i + vec3(1, 0, 1)), f.x), mix(goreHash(i + vec3(0, 1, 1)), goreHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float wounds(inout vec3 colour) {
  float wet = 0.0;
  for (int i = 0; i < ${WOUNDS}; i++) {
    if (i >= uCount) break;
    vec4 w = uWound[i];
    vec3 d = vBind - w.xyz;
    if (uKind[i] > 0.5 && uKind[i] < 1.5) d -= uDown * max(0.0, dot(d, uDown)) * 0.55;   // blood soaks downward
    float far = length(d) / max(w.w, 0.0001);
    if (far > 2.0) continue;
    far += (goreNoise(d / w.w * 3.1 + w.xyz) + 0.5 * goreNoise(d / w.w * 7.0) - 0.75) * 0.7;
    if (uKind[i] < 0.5) {
      float raw = smoothstep(1.15, 0.7, far);
      colour = mix(colour, vec3(0.13, 0.004, 0.003), raw);
      colour = mix(colour, vec3(0.006, 0.0, 0.0), smoothstep(0.6, 0.35, far));
      wet = max(wet, raw);
    } else if (uKind[i] < 1.5) {
      float soak = smoothstep(1.05, 0.75, far);
      colour = mix(colour, colour * vec3(0.3, 0.015, 0.012) + vec3(0.028, 0.0, 0.0), soak * 0.95);
      wet = max(wet, soak * 0.7);
    } else {
      colour = mix(colour, colour * vec3(0.5, 0.3, 0.45), smoothstep(1.1, 0.3, far) * 0.8);
    }
  }
  return wet;
}`;

function dress(material, uniforms, loose) {
  const made = material.clone();
  if (loose) made.defines = { ...made.defines, BIND_ATTRIBUTE: '' };
  made.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBind;\n#ifdef BIND_ATTRIBUTE\nattribute vec3 bindAt;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef BIND_ATTRIBUTE\nvBind = bindAt;\n#else\nvBind = position;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat wet = wounds(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.22, wet);');
  };
  made.customProgramCacheKey = () => 'wounded';
  return made;
}

// where a bone sits in the mesh as modelled. (mesh.bindMatrixInverse is no
// use: three.js overwrites it with wherever the mesh is standing now)
export function modelled(mesh, i) {
  return new THREE.Vector3().setFromMatrixPosition(m4.copy(mesh.skeleton.boneInverses[i]).invert()).applyMatrix4(m5.copy(mesh.bindMatrix).invert());
}

// how near a ray passes a stretch of bone: { along: on the ray, miss }
function pass(origin, dir, a, b) {
  const ab = vc.subVectors(b, a), ao = vd.subVectors(origin, a);
  const len = ab.lengthSq(), k = dir.dot(ab), c = dir.dot(ao), f = ab.dot(ao);
  let t = 0;
  if (len > 1e-6) t = THREE.MathUtils.clamp((f - k * c) / (len - k * k || 1e-6), 0, 1);
  const along = Math.max(0, t * k - c);
  if (len > 1e-6) t = THREE.MathUtils.clamp((f + along * k) / len, 0, 1);
  const miss = vb.copy(origin).addScaledVector(dir, along).distanceTo(va.copy(a).addScaledVector(ab, t));
  return { along, miss, t };
}

export class Gore {
  constructor(game) {
    this.game = game;
    this.held = null;
    this.bleeding = [];
    this.pools = [];
    this.wet = [];          // pools that can be walked through
    this.walkers = new WeakMap();
    this.growing = [];
    this.runs = [];
    this.on = true;
    const flat = new THREE.PlaneGeometry(1, 1);
    const marks = (map, count, geometry = flat) => {
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.55,
        metalness: 0, envMapIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), count);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = 2;
      mesh.userData.next = 0;
      game.scene.add(mesh);
      return mesh;
    };
    this.splats = [marks(splat(11, false), MARKS), marks(splat(97, false), MARKS), marks(splat(513, false), MARKS)];
    this.puddles = marks(splat(31, true), 40);
    this.prints = marks(sole(), 120);
    this.drips = marks(trickle(), 60, new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0));
    this.holes = marks(canvas(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      r.addColorStop(0, 'rgba(8,7,6,0.95)'); r.addColorStop(0.3, 'rgba(14,12,10,0.85)'); r.addColorStop(0.45, 'rgba(120,112,100,0.5)'); r.addColorStop(1, 'rgba(60,55,50,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    }), 200);
    this.meat = new THREE.MeshStandardMaterial({ map: flesh(), roughness: 0.26, side: THREE.DoubleSide });
    this.bone = new THREE.MeshStandardMaterial({ color: 0xd6c9ab, roughness: 0.45, side: THREE.DoubleSide });
    this.meat.userData.gore = this.bone.userData.gore = true;
    this.queue = [];        // bodies blown apart, still being cut up
    this.#larder();
  }

  // ---- blown apart ----

  // torn meat, rag and splinters of bone: instanced, so a street full of them
  // is two draws, and thrown by simple sums rather than the physics
  #larder() {
    const lump = new THREE.IcosahedronGeometry(1, 1);
    const p = lump.attributes.position;
    for (let i = 0; i < p.count; i++) {
      va.fromBufferAttribute(p, i);
      const h = Math.sin(va.x * 12.9898 + va.y * 78.233 + va.z * 37.719) * 43758.5453;
      va.multiplyScalar(0.55 + 0.9 * (h - Math.floor(h)));
      p.setXYZ(i, va.x, va.y, va.z);
    }
    lump.computeVertexNormals();
    const make = (geometry, material, count) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      for (let i = 0; i < count; i++) mesh.setColorAt(i, new THREE.Color(1, 1, 1));
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      this.game.scene.add(mesh);
      return { mesh, list: [], next: 0 };
    };
    this.lumps = make(lump, new THREE.MeshStandardMaterial({ map: this.meat.map, roughness: 0.24 }), 240);
    this.shards = make(new THREE.CylinderGeometry(0.25, 0.55, 2.6, 5), new THREE.MeshStandardMaterial({ color: 0xd6c9ab, roughness: 0.4 }), 60);
  }

  #fling(kind, at, velocity, size, colour) {
    const slot = kind.next;
    kind.next = (slot + 1) % kind.mesh.instanceMatrix.count;
    kind.mesh.count = Math.max(kind.mesh.count, slot + 1);
    kind.mesh.setColorAt(slot, colour);
    kind.mesh.instanceColor.needsUpdate = true;
    kind.list[slot] = {
      p: at.clone(), v: velocity, size: new THREE.Vector3(size * (0.7 + Math.random() * 0.8), size * (0.5 + Math.random() * 0.6), size * (0.7 + Math.random() * 0.8)),
      q: new THREE.Quaternion().random(), axis: new THREE.Vector3().randomDirection(), rate: 4 + Math.random() * 16, rest: false, marked: false,
    };
  }

  // meat, mist and blood out from a point, `out` being away from the blast
  burst(at, out, amount = 1) {
    if (!this.on) return;
    const world = this.game.world;
    const red = new THREE.Color(), cloth = [0x23252b, 0x2c3650, 0x4a3b2c, 0x5a1518];
    const throwOne = () => new THREE.Vector3(out.x * (1 + Math.random() * 4) + rnd(7), 1.5 + Math.random() * 6.5, out.z * (1 + Math.random() * 4) + rnd(7));
    for (let i = 0; i < 34 * amount; i++) {
      const rag = i % 6 === 5;
      red.set(rag ? cloth[i % cloth.length] : 0xffffff).multiplyScalar(rag ? 1 : 0.28 + Math.random() * 0.45);
      this.#fling(this.lumps, at.clone().add(va.set(rnd(0.3), rnd(0.8), rnd(0.3))), throwOne(), i < 4 ? 0.1 + Math.random() * 0.05 : 0.022 + Math.random() * 0.05, red);
    }
    for (let i = 0; i < 8 * amount; i++) this.#fling(this.shards, at.clone().add(va.set(rnd(0.3), rnd(0.8), rnd(0.3))), throwOne(), 0.014 + Math.random() * 0.022, red.set(0xffffff));
    this.spray(at, UP, 90 * amount, 2.3);
    this.spray(at, out, 70 * amount, 2.8);
    const smoke = this.game.fx.smoke;
    for (let i = 0; i < 16 * amount; i++) {
      smoke.emit(at.x + rnd(0.5), at.y + rnd(0.9), at.z + rnd(0.5), { vx: out.x * 2 + rnd(5), vy: 0.6 + rnd(3), vz: out.z * 2 + rnd(5),
        life: 0.55 + Math.random() * 0.7, size: 0.5 + Math.random() * 0.8, grow: 1.9, color: i % 3 ? 0x5c0808 : 0x87100e, alpha: 0.6, drag: 3.4, gravity: -1.5 });
    }
    // what lands: a wide wet patch, spatter round it, and the walls
    const y = world.floorAt(at.x, at.z) + 0.032;
    const size = 1.5 + Math.random() * 0.9;
    this.#put(this.puddles, vb.set(at.x, y, at.z), UP, size, Math.random() * 6.3);
    this.wet.push({ x: at.x, z: at.z, size });
    if (this.wet.length > 40) this.wet.shift();
    for (let i = 0; i < 16 * amount; i++) {
      const a = Math.random() * 6.3, far = 0.4 + Math.random() ** 2 * 4;
      this.splash(at.x + Math.cos(a) * far + out.x * far * 0.5, at.z + Math.sin(a) * far + out.z * far * 0.5, 0.35 + Math.random() * 0.9);
    }
    const way = new THREE.Vector3();
    for (let i = 0; i < 9; i++) {
      way.set(Math.cos(i * 0.7) + out.x, rnd(0.25), Math.sin(i * 0.7) + out.z).normalize();
      this.#behind(at.clone().add(va.set(0, rnd(0.8), 0)), way, 1.4);
    }
  }

  // a person ceases to be: meat at once, then limbs and head, a cut a frame so
  // that no frame is held up
  gib(person, from) {
    if (!this.on) return false;
    person.root.updateMatrixWorld(true);
    const hips = person.bones.Pelvis.getWorldPosition(new THREE.Vector3());
    const out = hips.clone().sub(from).setY(0).normalize();
    this.burst(hips, out);
    person.doll?.dispose();
    person.doll = null;
    person.root.visible = false;
    const limbs = ['head', 'arm_l', 'arm_r', 'fore_l', 'fore_r', 'thigh_l', 'thigh_r', 'shin_l', 'shin_r'];
    const cuts = [];
    while (cuts.length < 4 && limbs.length) cuts.push(limbs.splice(Math.floor(Math.random() * limbs.length), 1)[0]);
    this.queue.push({ person, cuts, out });
    return true;
  }

  #butcher() {
    const job = this.queue[0];
    if (!job) return;
    const cut = job.cuts.pop();
    if (cut) {
      const way = job.out.clone().add(va.set(rnd(1.4), 0, rnd(1.4))).normalize();
      this.quiet = true;
      this.sever({ person: job.person, yaw: 0 }, cut, way, 4);
      this.quiet = false;
    }
    if (!job.cuts.length) {
      this.queue.shift();
      job.person.dispose();
    }
  }

  #settle(dt) {
    const world = this.game.world;
    for (const kind of [this.lumps, this.shards]) {
      let moved = false;
      kind.list.forEach((c, i) => {
        if (c.rest) return;
        moved = true;
        c.v.y -= 9.8 * dt;
        const flat = Math.hypot(c.v.x, c.v.z);
        if (flat > 2) {
          vc.set(c.v.x / flat, 0, c.v.z / flat);
          const reach = flat * dt + c.size.x;
          const far = world.rayWalls(c.p, vc, reach);
          const seg = world.hitWall;
          if (far < reach && seg) {
            const normal = new THREE.Vector3(seg.az - seg.bz, 0, seg.bx - seg.ax).normalize();
            if (normal.dot(vc) > 0) normal.negate();
            this.#put(this.splats[i % 3], c.p.clone().addScaledVector(vc, far).addScaledVector(normal, 0.04), normal, c.size.x * 7, Math.random() * 6.3);
            c.v.x *= -0.12; c.v.z *= -0.12;
          }
        }
        c.p.addScaledVector(c.v, dt);
        const floor = world.floorAt(c.p.x, c.p.z) + c.size.y * 0.6;
        if (c.p.y < floor) {
          c.p.y = floor;
          if (!c.marked) { c.marked = true; if (i % 2 === 0) this.splash(c.p.x, c.p.z, 0.1 + c.size.x * 5); }
          if (c.v.y > -1.2 && flat < 1) c.rest = true;
          c.v.y *= -0.2; c.v.x *= 0.5; c.v.z *= 0.5; c.rate *= 0.45;
        }
        if (!c.rest) c.q.premultiply(turn.setFromAxisAngle(c.axis, c.rate * dt));
        kind.mesh.setMatrixAt(i, m4.compose(c.p, c.q, c.size));
      });
      if (moved) kind.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // shaders for wounded skin take a moment to build: do it while loading, not
  // at the first shot. the body is kept so the built programs are kept too
  samples(person) {
    const skin = this.#skin(person);
    const loose = new THREE.Group();
    for (const { mesh, uniforms } of skin.meshes) {
      const geometry = new THREE.PlaneGeometry(0.1, 0.1);
      geometry.setAttribute('bindAt', geometry.attributes.position.clone());
      for (const m of [mesh.material].flat()) {
        const made = dress(m, uniforms, true);
        skin.materials.push(made);
        loose.add(new THREE.Mesh(geometry, made));
      }
    }
    loose.add(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), this.meat), new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), this.bone));
    // and a stump, which bends with whoever it is on
    const { mesh } = skin.meshes[0];
    for (const m of [this.meat, this.bone]) { const stump = new THREE.SkinnedMesh(mesh.geometry, m); stump.bind(mesh.skeleton, mesh.bindMatrix); loose.add(stump); }
    this.warmed = person;
    return [person.root, loose];
  }

  // ---- marks on the world ----

  #put(mesh, at, normal, width, spin, slot, height = width) {
    const i = slot ?? mesh.userData.next;
    if (slot == null) {
      mesh.userData.next = (i + 1) % mesh.instanceMatrix.count;
      mesh.count = Math.min(mesh.instanceMatrix.count, mesh.count + 1);
    }
    quat.setFromUnitVectors(Z, normal).multiply(turn.setFromAxisAngle(Z, spin));
    mesh.setMatrixAt(i, m4.compose(at, quat, vd.set(width, height, 1)));
    mesh.instanceMatrix.needsUpdate = true;
    return i;
  }

  splash(x, z, size, spread = 0) {
    if (!this.on) return;
    const px = x + rnd(spread), pz = z + rnd(spread);
    const y = this.game.world.floorAt(px, pz) + 0.035 + Math.random() * 0.004;
    this.#put(this.splats[Math.floor(Math.random() * 3)], new THREE.Vector3(px, y, pz), UP, size, Math.random() * 6.3);
  }

  // what a bullet carries on with it lands on the wall behind, and runs
  #behind(from, way, force) {
    const world = this.game.world;
    const dir = new THREE.Vector3(way.x + rnd(0.24), way.y - 0.05 + rnd(0.2), way.z + rnd(0.24)).normalize();
    const far = world.rayWalls(from, dir, 3.2);
    const seg = world.hitWall;
    if (far < 3.2 && seg && force > 0.35) {
      const normal = new THREE.Vector3(seg.az - seg.bz, 0, seg.bx - seg.ax).normalize();
      if (normal.dot(dir) > 0) normal.negate();
      const at = from.clone().addScaledVector(dir, far).addScaledVector(normal, 0.04);
      const wide = THREE.MathUtils.clamp(0.22 + far * 0.2, 0.2, 0.75) * THREE.MathUtils.clamp(0.6 + force * 0.25, 0.5, 1.3);
      this.#put(this.splats[Math.floor(Math.random() * 3)], at, normal, wide, Math.random() * 6.3);
      if (force > 0.9) {
        // upright, whatever way the wall faces
        const spin = 0;
        this.runs.push({ at: at.clone().addScaledVector(UP, -wide * 0.1), normal, wide: wide * 0.6, long: wide * 1.5, t: 0, slot: this.#put(this.drips, at, normal, wide * 0.6, spin, undefined, 0.01) });
      }
    }
    this.splash(from.x + way.x * (0.2 + Math.random() * 1.2), from.z + way.z * (0.2 + Math.random() * 1.2), 0.18 + Math.random() * 0.25 * force, 0.4);
  }

  // a pool that spreads under someone who is down
  pool(person, size) {
    if (!this.on || this.pools.some((p) => p.person === person)) return;
    this.pools.push({ person, size, t: 0, slot: null, spin: Math.random() * 6.3 });
  }

  // a bullet into stone or road
  hole(at, normal) {
    this.#put(this.holes, vc.copy(at).addScaledVector(normal, 0.025), normal, 0.11 + Math.random() * 0.05, Math.random() * 6.3);
  }

  // ---- wounds on people ----

  #skin(person) {
    if (person.skin) return person.skin;
    const skin = person.skin = { materials: [], meshes: [] };
    for (const mesh of person.meshes) {
      if (!mesh.isSkinnedMesh) continue;
      const at = (name) => modelled(mesh, mesh.skeleton.bones.indexOf(person.bones[name]));
      const uniforms = {
        uWound: { value: Array.from({ length: WOUNDS }, () => new THREE.Vector4()) },
        uKind: { value: new Array(WOUNDS).fill(0) },
        uCount: { value: 0 },
        uDown: { value: at('Pelvis').sub(at('Head')).normalize() },
      };
      const made = new Map();
      const wear = (m) => {
        if (m.userData.gore) return m;
        if (!made.has(m)) { made.set(m, dress(m, uniforms, false)); skin.materials.push(made.get(m)); }
        return made.get(m);
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(wear) : wear(mesh.material);
      skin.meshes.push({ mesh, uniforms, next: 0 });
    }
    return skin;
  }

  // one mark at a world point, held by `bone`. kind: 0 hole, 1 soaking, 2 bruise
  #paint(person, bone, point, radius, kind, grow = 0, seconds = 0) {
    for (const entry of this.#skin(person).meshes) {
      const { mesh, uniforms } = entry;
      const i = mesh.skeleton.bones.indexOf(bone);
      if (i < 0) continue;
      m4.multiplyMatrices(bone.matrixWorld, mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix);
      const unit = 1 / (m4.getMaxScaleOnAxis() || 1);
      const local = va.copy(point).applyMatrix4(m4.invert());
      const slot = entry.next++ % WOUNDS;
      uniforms.uWound.value[slot].set(local.x, local.y, local.z, radius * unit);
      uniforms.uKind.value[slot] = kind;
      uniforms.uCount.value = Math.min(WOUNDS, entry.next);
      if (grow) this.growing.push({ entry: uniforms.uWound.value[slot], from: radius * unit, to: grow * unit, t: 0, seconds });
    }
  }

  // where on them a blow landed
  find(person, blow) {
    person.root.updateMatrixWorld(true);
    const bones = person.bones;
    const dir = blow.dir;
    let best = null, score = 1e9;
    for (const [from, to, radius, part, stick] of SOLID) {
      if (!bones[from] || !bones[to]) continue;
      const left = share(person, from);
      if (left <= 0) continue;
      const a = bones[from].getWorldPosition(new THREE.Vector3()), b = bones[to].getWorldPosition(new THREE.Vector3());
      if (from === 'Head') { a.y += 0.07; b.copy(a); }
      else b.lerpVectors(a, b, left);
      let found;
      if (blow.bone) {
        // a swung weapon was aimed at a bone
        if (from !== blow.bone && stick !== blow.bone) continue;
        const at = a.clone().lerp(b, 0.3 + Math.random() * 0.4).addScaledVector(dir, -radius * 0.9);
        found = { part, bone: stick, point: at, radius };
        best = found;
        break;
      }
      const origin = blow.point.clone().addScaledVector(dir, -0.6);
      const { along, miss } = pass(origin, dir, a, b);
      const inside = miss < radius;
      const value = inside ? along - Math.sqrt(radius * radius - miss * miss) : 100 + miss - radius;
      if (value >= score) continue;
      score = value;
      const depth = inside ? along - Math.sqrt(radius * radius - miss * miss) : along - radius * 0.8;
      best = { part, bone: stick, point: origin.addScaledVector(dir, depth), radius };
    }
    return best;
  }

  // called for every blow on a person, before their health is taken.
  // returns { part, point, cut } with the cut it has just made, if any
  strike(ped, damage, blow) {
    if (!blow?.weapon || !blow.dir) return null;
    const person = ped.person;
    const found = this.find(person, blow);
    if (!found) return null;
    const result = { part: found.part, point: found.point, cut: null };
    if (!this.on) return result;
    const w = blow.weapon, dir = blow.dir.clone().normalize();
    const bone = person.bones[found.bone];
    const force = w.force || (w.id === 'shotgun' ? 2.4 : w.id === 'rifle' ? 1.6 : 1);
    const head = found.part === 'head';
    const point = found.point;
    if (w.kind === 'blunt' || w.kind === 'fists') {
      if (w.kind === 'blunt' || head) {
        this.#paint(person, bone, point, head ? 0.045 : 0.07, 2);
        if (head && Math.random() < 0.5) this.#paint(person, bone, point.clone().addScaledVector(UP, -0.05), 0.014, 1, 0.05, 6);
      }
      if (w.kind === 'blunt') { this.spray(point, dir, 7, 0.45); this.splash(point.x + dir.x * 0.5, point.z + dir.z * 0.5, 0.25, 0.3); }
      return result;
    }
    const small = head ? 0.6 : 1;
    if (w.kind === 'blade' || w.kind === 'throw') {
      // a long cut: marks laid along one line
      const along = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(rnd(1), 1, rnd(1)).normalize()).normalize();
      for (let k = -2; k <= 2; k++) this.#paint(person, bone, point.clone().addScaledVector(along, k * 0.022 * small), 0.014 * small, 0);
      this.#paint(person, bone, point.clone().addScaledVector(UP, -0.04), 0.035 * small, 1, (0.1 + force * 0.015) * small, 7);
      this.spray(point, dir.clone().negate().setY(0.4).normalize(), 10 + force * 5, 0.7);
      this.spray(point, dir, 6 + force * 4, 0.6);
    } else {
      this.#paint(person, bone, point, 0.019 * small, 0);
      this.#paint(person, bone, point.clone().addScaledVector(UP, -0.02 * small), 0.028 * small, 1, (0.075 + force * 0.018) * small, 9);
      const out = point.clone().addScaledVector(dir, found.radius * 1.9);
      // out the other side, larger and ragged
      if (force > 0.7) {
        this.#paint(person, bone, out, (0.032 + force * 0.008) * small, 0);
        this.#paint(person, bone, out.clone().addScaledVector(UP, -0.04 * small), 0.05 * small, 1, (0.11 + force * 0.02) * small, 8);
      }
      this.spray(point, dir.clone().negate(), 8 + force * 4, 0.5);
      this.spray(out, dir, (14 + force * 14) * (head ? 2 : 1), 1);
      this.#behind(out, dir, force * (head ? 1.6 : 1));
    }
    result.cut = this.#count(ped, found, damage, w, dir, force);
    return result;
  }

  // enough in one place takes it off
  #count(ped, found, damage, w, dir, force) {
    const person = ped.person;
    let cut = STRUCK[found.bone];
    if (!cut || !w.bite || share(person, found.bone) <= 0) return null;
    if (FAR_END[cut]) {
      const a = person.bones[found.bone].getWorldPosition(va), b = person.bones[CUTS[cut].to].getWorldPosition(vb);
      const ab = vc.subVectors(b, a);
      if (vd.subVectors(found.point, a).dot(ab) / (ab.lengthSq() || 1) > 0.76) cut = FAR_END[cut];
    }
    if (person.severed?.has(cut)) return null;
    // among guns only a charge of shot close up takes a head, or a body in two
    if ((cut === 'head' || cut === 'torso') && w.kind === 'gun' && w.id !== 'shotgun') return null;
    if (w.id === 'shotgun' && damage < 14) return null;
    const bitten = (person.bitten ||= {});
    bitten[cut] = (bitten[cut] || 0) + damage * w.bite;
    if (bitten[cut] < CUTS[cut].need) return null;
    return this.sever(ped, cut, dir, force) ? cut : null;
  }

  // a fine spray and heavier drops
  spray(at, way, count, pace) {
    if (!this.on) return;
    const smoke = this.game.fx.smoke;
    for (let i = 0; i < count; i++) {
      const fine = i % 4 === 0;
      const speed = (fine ? 0.3 + Math.random() : 1 + Math.random() * 4) * pace;
      smoke.emit(at.x, at.y, at.z, { vx: (way.x + rnd(0.7)) * speed, vy: (way.y + rnd(0.7)) * speed + 0.3, vz: (way.z + rnd(0.7)) * speed,
        life: fine ? 0.35 : 0.3 + Math.random() * 0.35, size: fine ? 0.09 : 0.018 + Math.random() * 0.035, color: fine ? 0x7a0d0d : 0xa30f0f,
        alpha: fine ? 0.55 : 0.95, gravity: fine ? -1 : -9.8 });
    }
  }

  // ---- taking things off ----

  sever(ped, name, way, force) {
    const person = ped.person, cut = CUTS[name], bones = person.bones;
    const severed = person.severed || new Set();
    if (!this.on || severed.has(name) || share(person, cut.bone) < cut.at) return false;
    const from = bones[cut.bone], to = bones[cut.to];
    if (!from || !to) return false;
    this.#skin(person);
    person.root.updateMatrixWorld(true);
    const before = Object.fromEntries(['L_', 'R_'].flatMap((s) => ['UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot'].map((b) => [s + b, share(person, s + b)])));

    // the bones that go with it (the collar bones hang from the neck here, so
    // arms are left out of a head)
    const below = (bone, without) => {
      const found = new Set();
      const queue = [bone];
      while (queue.length) {
        const b = queue.pop();
        found.add(b);
        for (const child of b.children) if (child.isBone && !(without && child.name.endsWith(without))) queue.push(child);
      }
      return found;
    };
    const head = name === 'head', torso = name === 'torso';
    const members = head ? below(from, 'Clavicle') : below(torso ? to : from);
    const skull = head ? below(bones.Head) : torso ? below(bones.Neck) : new Set();

    const pieces = [];
    let done = false;
    for (const entry of person.skin.meshes) {
      const made = this.#split(person, entry, name, members, skull);
      if (!made) continue;
      done = true;
      if (made.piece) pieces.push(made.piece);
    }
    if (!done) return false;
    (person.severed ||= new Set()).add(name);
    person.doll?.drop(name);

    const a = from.getWorldPosition(new THREE.Vector3()), b = to.getWorldPosition(new THREE.Vector3());
    const joint = a.clone().lerp(b, cut.at);
    const along = b.clone().sub(a).normalize();
    this.#hang(from, joint, along, head || name.startsWith('thigh') || torso ? 1.5 : 1, 0);

    if (pieces.length) this.#loose(person, cut, name, pieces, before, joint, along, way, force, ped);
    this.spray(joint, along, 46, 1.1);
    this.spray(joint, way, 30, 0.9);
    this.#behind(joint, way, 1.7);
    this.#behind(joint, along, 1.1);
    // the cloth round the stump soaks
    const wide = cut.radius * 2.2;
    this.#paint(person, from, joint.clone().addScaledVector(along, -0.04), wide * 0.6, 1, wide * 1.1, 5);
    this.splash(joint.x, joint.z, 0.9, 0.5);
    if (this.quiet) return true;
    this.game.sound.burst(0.5, 0.18, 900, 90);
    this.game.sound.sample(this.game.sound.thud, 0.9, 0.7);
    this.game.hitstop = 0.09;
    return true;
  }

  // a stump that pumps while there is pressure behind it
  #hang(node, at, way, hard, wait) {
    node.updateWorldMatrix(true, false);
    const inverse = node.matrixWorld.clone().invert();
    this.bleeding.push({ node, at: at.clone().applyMatrix4(inverse), way: way.clone().transformDirection(inverse), t: wait, hard });
  }

  // one mesh cut in two. the body keeps its side; the rest is returned
  #split(person, entry, name, members, skull) {
    const { mesh } = entry, cut = CUTS[name], torso = name === 'torso', headCut = name === 'head';
    const geo = mesh.geometry, skeleton = mesh.skeleton, index = geo.index;
    if (!index) return null;
    const fromBone = person.bones[cut.bone], toBone = person.bones[cut.to];
    const fi = skeleton.bones.indexOf(fromBone), ti = skeleton.bones.indexOf(toBone);
    if (fi < 0 || ti < 0) return null;
    // the joints as modelled, in the mesh's own measure
    const a = modelled(mesh, fi), b = modelled(mesh, ti);
    const normal = b.clone().sub(a).normalize();
    const middle = a.clone().lerp(b, cut.at);
    const unit = a.distanceTo(b) / (fromBone.getWorldPosition(va).distanceTo(toBone.getWorldPosition(vb)) || 1);

    const member = skeleton.bones.map((bone) => members.has(bone));
    const inSkull = skeleton.bones.map((bone) => skull.has(bone));
    const skinI = geo.attributes.skinIndex, skinW = geo.attributes.skinWeight, pos = geo.attributes.position;
    const materials = Array.isArray(mesh.material) ? [...mesh.material] : [mesh.material];
    const hairs = materials.map((m) => m.transparent || m.alphaTest > 0);
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: index.count, materialIndex: 0 }];
    const hairy = new Set();
    if (headCut) for (const g of groups) if (hairs[g.materialIndex]) for (let f = g.start; f < g.start + g.count; f++) hairy.add(index.getX(f));
    const side = new Array(pos.count);
    let taken = 0;
    for (let v = 0; v < pos.count; v++) {
      let belongs = 0, ofSkull = 0;
      for (let k = 0; k < 4; k++) {
        const w = skinW.getComponent(v, k), bone = skinI.getComponent(v, k);
        if (member[bone]) belongs += w;
        if (inSkull[bone]) ofSkull += w;
      }
      const beyond = va.fromBufferAttribute(pos, v).sub(middle).dot(normal);
      // hair, chin and ponytail go with the head however low they hang
      if (belongs > 0.5) side[v] = ofSkull > 0.75 || hairy.has(v) ? Math.max(beyond, (0.003 + (ofSkull - 0.75) * 0.02) * unit) : beyond;
      else side[v] = Math.min(beyond, -0.004 * unit);
      if (side[v] > 0) taken++;
    }
    if (!taken || taken === pos.count) return null;

    // every attribute as plain lists, so that points can be added along the cut
    const names = Object.keys(geo.attributes), data = {}, size = {};
    for (const key of names) {
      const attribute = geo.attributes[key];
      size[key] = attribute.itemSize;
      const list = data[key] = new Array(attribute.count * attribute.itemSize);
      for (let i = 0; i < attribute.count; i++) for (let k = 0; k < attribute.itemSize; k++) list[i * attribute.itemSize + k] = attribute.getComponent(i, k);
    }
    let count = pos.count;
    const append = (values) => { for (const key of names) for (let k = 0; k < size[key]; k++) data[key].push(values[key]?.[k] ?? (key === 'color' ? 1 : 0)); return count++; };
    const read = (i) => Object.fromEntries(names.map((key) => [key, data[key].slice(i * size[key], (i + 1) * size[key])]));
    const made = new Map();
    // a new point where the cut crosses the edge between two others
    const between = (i, j) => {
      const key = i < j ? i * 1e7 + j : j * 1e7 + i;
      let found = made.get(key);
      if (found != null) return found;
      const low = Math.min(i, j), high = Math.max(i, j);
      const t = THREE.MathUtils.clamp(side[low] / (side[low] - side[high]), 0.02, 0.98);
      const one = read(low), two = read(high), values = {};
      for (const attr of names) values[attr] = one[attr].map((v, k) => v + (two[attr][k] - v) * t);
      for (const attr of ['normal', 'tangent']) {
        if (!values[attr]) continue;
        const len = Math.hypot(values[attr][0], values[attr][1], values[attr][2]) || 1;
        for (let k = 0; k < 3; k++) values[attr][k] /= len;
        if (attr === 'tangent') values[attr][3] = one[attr][3];
      }
      // the heaviest pulls of the two ends, mixed
      const pull = new Map();
      for (let k = 0; k < 4; k++) {
        pull.set(one.skinIndex[k], (pull.get(one.skinIndex[k]) || 0) + one.skinWeight[k] * (1 - t));
        pull.set(two.skinIndex[k], (pull.get(two.skinIndex[k]) || 0) + two.skinWeight[k] * t);
      }
      const order = [...pull].sort((x, y) => y[1] - x[1]).slice(0, 4);
      const total = order.reduce((sum, p) => sum + p[1], 0) || 1;
      values.skinIndex = [0, 1, 2, 3].map((k) => order[k]?.[0] ?? 0);
      values.skinWeight = [0, 1, 2, 3].map((k) => (order[k]?.[1] ?? 0) / total);
      found = append(values);
      made.set(key, found);
      return found;
    };

    const keep = materials.map(() => []), gone = materials.map(() => []);
    for (const group of groups) {
      const stay = keep[group.materialIndex], go = gone[group.materialIndex];
      for (let f = group.start; f < group.start + group.count; f += 3) {
        const i = [index.getX(f), index.getX(f + 1), index.getX(f + 2)];
        const s = i.map((v) => side[v] > 0);
        if (s[0] === s[1] && s[1] === s[2]) { (s[0] ? go : stay).push(...i); continue; }
        // turn the triangle so the odd corner comes first, winding unchanged
        const c = s[1] !== s[0] && s[1] !== s[2] ? [i[1], i[2], i[0]] : s[2] !== s[0] && s[2] !== s[1] ? [i[2], i[0], i[1]] : i;
        const p = between(c[0], c[1]), q = between(c[0], c[2]);
        const lone = [c[0], p, q], pair = [p, c[1], c[2], p, c[2], q];
        if (side[c[0]] > 0) { go.push(...lone); stay.push(...pair); } else { stay.push(...lone); go.push(...pair); }
      }
    }

    const twins = new Map();
    const bindOf = { from: fi, to: ti };
    if (torso) {
      // the two halves part company: each gets its own copy of the edge, and
      // neither is pulled by the other's bones
      for (const i of made.values()) twins.set(i, append(read(i)));
      const rebind = (lists, upper, bind) => {
        const seen = new Set();
        for (const list of lists) for (const i of list) {
          if (seen.has(i)) continue;
          seen.add(i);
          for (let k = 0; k < 4; k++) if (data.skinWeight[i * 4 + k] > 0 && member[data.skinIndex[i * 4 + k]] !== upper) data.skinIndex[i * 4 + k] = bind;
        }
      };
      for (const list of gone) for (let k = 0; k < list.length; k++) list[k] = twins.get(list[k]) ?? list[k];
      rebind(gone, true, bindOf.to);
      rebind(keep, false, bindOf.from);
    }

    // the outline of the cut: the outermost point in each of a fan of directions
    const u = new THREE.Vector3().crossVectors(normal, Math.abs(normal.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(normal, u);
    const ringOf = (list) => {
      const near = [];
      const centre = new THREE.Vector3();
      for (const i of list) {
        const point = new THREE.Vector3(data.position[i * 3], data.position[i * 3 + 1], data.position[i * 3 + 2]);
        const r = point.clone().sub(middle);
        if (r.addScaledVector(normal, -r.dot(normal)).length() < cut.radius * unit * 1.5) { near.push([i, point]); centre.add(point); }
      }
      if (near.length < 5) return null;
      centre.divideScalar(near.length);
      const best = new Array(18).fill(null), far = new Array(18).fill(0);
      for (const [i, point] of near) {
        const r = point.clone().sub(centre);
        const spoke = Math.floor(((Math.atan2(r.dot(v), r.dot(u)) / (Math.PI * 2) + 1) % 1) * 18) % 18;
        const out = Math.hypot(r.dot(u), r.dot(v));
        if (!best[spoke] || out > far[spoke]) { best[spoke] = i; far[spoke] = out; }
      }
      const ring = best.filter((i) => i != null);
      return ring.length >= 5 ? ring : null;
    };
    const point = (i) => new THREE.Vector3(data.position[i * 3], data.position[i * 3 + 1], data.position[i * 3 + 2]);
    const rigid = (bind) => ({ skinIndex: [bind, 0, 0, 0], skinWeight: [1, 0, 0, 0] });
    const vertex = (position, normal_, uv, skin) => append({
      position: position.toArray(), normal: normal_.toArray(), uv, tangent: [1, 0, 0, 1], bindAt: null, ...skin,
    });
    // the cross-section: meat between the outline and a centre set back a little
    const cap = (ring, out, bind) => {
      const centre = ring.reduce((sum, i) => sum.add(point(i)), new THREE.Vector3()).divideScalar(ring.length);
      const n = ring.length, ids = [], tris = [];
      for (const [layer, lumps] of [[1, 0], [0.55, 0.006]]) {
        for (const i of ring) {
          const lump = (lumps * (Math.random() * 2.6 - 1) - lumps * 0.8) * unit;
          const at = centre.clone().lerp(point(i), layer).addScaledVector(out, lump);
          const tilt = out.clone().addScaledVector(at.clone().sub(centre), (Math.random() * 12 - 6) / unit).normalize();
          const r = point(i).sub(centre);
          const angle = Math.atan2(r.dot(v), r.dot(u));
          ids.push(vertex(at, tilt, [0.5 + Math.cos(angle) * 0.49 * layer, 0.5 + Math.sin(angle) * 0.49 * layer], { skinIndex: read(i).skinIndex, skinWeight: read(i).skinWeight }));
        }
      }
      ids.push(vertex(centre.clone().addScaledVector(out, -0.012 * unit), out, [0.5, 0.5], rigid(bind)));
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        tris.push(ids[i], ids[j], ids[n + j], ids[i], ids[n + j], ids[n + i], ids[n + i], ids[n + j], ids[n * 2]);
      }
      return tris;
    };
    // a broken end of bone standing out of the middle
    const stub = (ring, out, bind) => {
      const thick = cut.bony * unit;
      const centre = ring.reduce((sum, i) => sum.add(point(i)), new THREE.Vector3()).divideScalar(ring.length).addScaledVector(u, thick * 0.4);
      const ids = [], tris = [], sides = 7;
      for (let layer = 0; layer < 2; layer++) {
        for (let i = 0; i < sides; i++) {
          const round = Math.PI * 2 * i / sides;
          const away = u.clone().multiplyScalar(Math.cos(round)).addScaledVector(v, Math.sin(round));
          const long = (layer === 0 ? -0.03 : 0.004 + Math.random() * 0.028) * unit;
          ids.push(vertex(centre.clone().addScaledVector(away, thick * (layer === 0 ? 1 : 0.8)).addScaledVector(out, long), away, [i / sides, layer], rigid(bind)));
        }
      }
      ids.push(vertex(centre.clone().addScaledVector(out, 0.006 * unit), out, [0.5, 1], rigid(bind)));
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        tris.push(ids[i], ids[j], ids[sides + j], ids[i], ids[sides + j], ids[sides + i], ids[sides + i], ids[sides + j], ids[sides * 2]);
      }
      return tris;
    };
    const slot = (material) => {
      let at = materials.indexOf(material);
      if (at < 0) { at = materials.push(material) - 1; keep.push([]); gone.push([]); }
      return at;
    };
    const inner = materials.map((m) => !!m.userData.gore);
    const edge = [...made.values()];
    const solid = edge.length && groups.some((g) => !inner[g.materialIndex] && !hairs[g.materialIndex]);
    const ring = solid ? ringOf(edge) : null;
    if (ring) {
      const top = torso ? ringOf([...twins.values()]) || ring : ring;
      const meat = slot(this.meat), bone = slot(this.bone);
      // the stump's end faces what was taken; the piece's end faces the body
      keep[meat].push(...cap(ring, normal, fi));
      if (cut.bony) keep[bone].push(...stub(ring, normal, fi));
      const other = normal.clone().negate();
      (torso ? keep : gone)[meat].push(...cap(top, other, torso ? ti : fi));
      if (cut.bony) (torso ? keep : gone)[bone].push(...stub(top, other, torso ? ti : fi));
    }
    if (torso) for (let m = 0; m < gone.length; m++) { keep[m].push(...gone[m]); gone[m] = []; }

    const build = (lists, extra) => {
      const out = new THREE.BufferGeometry();
      for (const key of names) {
        const array = key === 'skinIndex' ? new Uint8Array(data[key]) : new Float32Array(data[key]);      // (bytes, as on a whole body: another layout would be another shader)
        out.setAttribute(key, new THREE.BufferAttribute(array, size[key]));
      }
      for (const [key, value] of Object.entries(extra || {})) out.setAttribute(key, value);
      const all = [];
      lists.forEach((list, m) => { if (list.length) { out.addGroup(all.length, list.length, m); for (const i of list) all.push(i); } });
      out.setIndex(all);
      return out;
    };
    const left = build(keep);
    left.boundingSphere = geo.boundingSphere?.clone() || null;
    if (mesh.userData.own) geo.dispose();
    mesh.geometry = left;
    mesh.userData.own = true;
    mesh.material = materials;
    mesh.morphTargetInfluences = undefined;
    mesh.morphTargetDictionary = undefined;

    if (torso || !gone.some((list) => list.length)) return { piece: null };
    // the piece, shaped as the skeleton holds it now, in the world
    const held = skeleton.bones.map((bone, i) => new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i]).multiply(mesh.bindMatrix));
    const map = new Map(), lists = gone.map((list) => list.map((i) => { if (!map.has(i)) map.set(i, map.size); return map.get(i); }));
    const positions = new Float32Array(map.size * 3), normals = new Float32Array(map.size * 3), bind = new Float32Array(map.size * 3);
    const uvs = data.uv ? new Float32Array(map.size * 2) : null;
    const local = new THREE.Vector3(), lean = new THREE.Vector3(), sum = new THREE.Vector3(), nsum = new THREE.Vector3();
    for (const [old, now] of map) {
      local.fromArray(data.position, old * 3);
      local.toArray(bind, now * 3);
      lean.fromArray(data.normal, old * 3);
      sum.set(0, 0, 0);
      nsum.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = data.skinWeight[old * 4 + k];
        if (w <= 0) continue;
        const by = held[data.skinIndex[old * 4 + k]];
        sum.addScaledVector(va.copy(local).applyMatrix4(by), w);
        nsum.addScaledVector(va.copy(lean).transformDirection(by), w);
      }
      sum.toArray(positions, now * 3);
      nsum.normalize().toArray(normals, now * 3);
      if (uvs) { uvs[now * 2] = data.uv[old * 2]; uvs[now * 2 + 1] = data.uv[old * 2 + 1]; }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('bindAt', new THREE.BufferAttribute(bind, 3));
    if (uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const all = [];
    lists.forEach((list, m) => { if (list.length) { geometry.addGroup(all.length, list.length, m); for (const i of list) all.push(i); } });
    geometry.setIndex(all);
    const worn = materials.map((m, i) => (m.userData.gore || !gone[i].length ? m : dress(m, entry.uniforms, true)));
    for (const m of worn) if (!materials.includes(m)) person.skin.materials.push(m);
    return { piece: new THREE.Mesh(geometry, worn) };
  }

  // what came off: one loose thing, with capsules along the bones that went
  #loose(person, cut, name, pieces, before, joint, along, way, force, ped) {
    const centre = new THREE.Vector3();
    let count = 0;
    for (const piece of pieces) {
      const p = piece.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) centre.add(va.fromBufferAttribute(p, i));
      count += p.count;
    }
    centre.divideScalar(count || 1);
    const group = new THREE.Group();
    for (const piece of pieces) {
      piece.geometry.translate(-centre.x, -centre.y, -centre.z);
      piece.geometry.computeBoundingSphere();
      piece.castShadow = true;
      piece.userData.own = true;
      group.add(piece);
    }
    group.position.copy(centre);
    group.userData.limb = true;
    this.game.scene.add(group);

    const at = (bone) => person.bones[bone].getWorldPosition(new THREE.Vector3());
    const chain = [];
    if (cut.bone === 'Neck') {
      const skull = at('Head'), up = skull.clone().sub(at('Neck')).normalize();
      chain.push([skull.clone().addScaledVector(up, -0.02), skull.clone().addScaledVector(up, 0.08), 0.095]);
    } else {
      const side = cut.bone.slice(0, 2);
      const arm = /UpperArm|Forearm/.test(cut.bone);
      const stretches = arm ? [['UpperArm', 'Forearm', 0.05], ['Forearm', 'Hand', 0.036], ['Hand', 'Finger2', 0.03]]
        : [['Thigh', 'Calf', 0.072], ['Calf', 'Foot', 0.052], ['Foot', 'Toe0', 0.045]];
      let started = false;
      for (const [one, two, radius] of stretches) {
        const bone = side + one;
        let low = 0;
        if (bone === cut.bone) { started = true; low = cut.at; }
        const high = before[bone] ?? 1;
        if (!started || high <= low) continue;
        const a = at(bone), b = at(side + two);
        if (one === 'Hand') b.addScaledVector(b.clone().sub(a).normalize(), 0.06);
        chain.push([a.clone().lerp(b, low), a.clone().lerp(b, high), radius]);
      }
      if (!chain.length) chain.push([at(side + stretches[2][0]), at(side + stretches[2][1]), stretches[2][2]]);
    }
    const parts = chain.map(([a, b, radius]) => ({
      kind: 'capsule', size: [Math.max(a.distanceTo(b), radius * 2.05), radius],
      at: a.clone().add(b).multiplyScalar(0.5).sub(centre), turn: new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()),
    }));
    const mass = cut.bone.endsWith('Thigh') || cut.bone === 'Neck' ? 4 : chain.length === 1 && chain[0][2] < 0.05 ? 0.8 : 2;
    const push = new THREE.Vector3(way.x, 0, way.z).normalize();
    const vel = push.multiplyScalar(THREE.MathUtils.clamp(force * 1.1, 1, 3.2)).addScaledVector(along, 0.7).addScaledVector(UP, 0.8 + Math.random() * 1.2);
    if (ped.person.gait) vel.add(va.set(Math.sin(ped.yaw), 0, Math.cos(ped.yaw)).multiplyScalar(ped.person.gait.speed));
    this.game.damage.add(group, vel, new THREE.Vector3(rnd(10), rnd(10), rnd(10)), name === 'head' ? 0.1 : 0.06, 'limb', { parts, mass });
    this.#hang(group, joint, along.clone().negate(), 0.4, 2.2);
  }

  // ---- picking pieces up ----

  grab() {
    const p = this.game.player, debris = this.game.damage.debris;
    if (this.held) { this.throw(); return; }
    if (p.car || p.dead) return;
    let best = -1, far = 1.8;
    debris.forEach((d, i) => {
      if (!d.object.userData.limb) return;
      const dist = Math.hypot(d.object.position.x - p.pos.x, d.object.position.z - p.pos.z);
      if (dist < far) { far = dist; best = i; }
    });
    if (best < 0) return;
    this.held = this.game.damage.take(best);
    p.select(0);
    this.game.sound.sample(this.game.sound.step, 0.5, 0.6);
  }

  throw() {
    const d = this.held, p = this.game.player;
    if (!d) return;
    this.held = null;
    const dir = this.game.camera.getWorldDirection(new THREE.Vector3());
    // from in front of him, so it does not start inside his own body
    d.object.position.set(p.pos.x + dir.x * 0.6, p.pos.y + 1.45, p.pos.z + dir.z * 0.6);
    const vel = dir.clone().multiplyScalar(11).add(vb.set(0, 2.5, 0));
    const thrown = this.game.damage.add(d.object, vel, new THREE.Vector3(rnd(12), rnd(8), rnd(12)), d.radius, d.kind, d.extra);
    thrown.thrown = 1.8;
    p.yaw = Math.atan2(dir.x, dir.z);
    this.game.arsenal.swing = { w: { kind: 'blunt', time: 0.4, two: false }, t: 0.34, type: 'hurl', done: true };
    this.game.sound.burst(0.2, 0.2, 1200, 300, 'bandpass');
  }

  clear() {
    this.held?.object.removeFromParent();
    this.held = null;
    this.bleeding.length = 0;
    for (const job of this.queue) job.person.dispose();
    this.queue.length = 0;
    for (const kind of [this.lumps, this.shards]) { kind.mesh.count = kind.next = 0; kind.list.length = 0; }
  }

  update(dt) {
    const { game } = this, p = game.player;
    this.#butcher();
    this.#settle(dt);
    if (this.held) {
      if (p.car || p.dead) this.throw();
      else {
        p.person.bones.R_Hand.getWorldPosition(this.held.object.position);
        this.held.object.position.y -= 0.06;
      }
    }
    // a thrown piece that reaches someone
    for (const d of game.damage.debris) {
      if (!(d.thrown > 0)) continue;
      d.thrown -= dt;
      if (d.vel.length() < 3) continue;
      for (const ped of game.crowd.peds) {
        const at = d.object.position;
        if (!ped.alive || ped.ragdoll || Math.hypot(at.x - ped.pos.x, at.z - ped.pos.z) > 0.55 || at.y - ped.pos.y > 1.9) continue;
        d.thrown = 0;
        game.sound.sample(game.sound.thud, 0.9);
        this.spray(at, va.copy(d.vel).normalize().negate(), 12, 0.5);
        ped.hit(3 + (d.extra?.mass || 1) * 2.4, d.vel.clone().multiplyScalar(0.35).setY(1.5), { part: at.y - ped.pos.y > 1.45 ? 'head' : 'chest', kind: 'melee' });
        game.physics.setVelocity(d.thing, d.vel.multiplyScalar(-0.18).setY(0.6));
        game.crowd.scare(ped.pos, 25);
        game.police.offence(ped.cop ? 'cop' : 'armed', { victim: ped });
        break;
      }
    }
    for (let i = this.bleeding.length - 1; i >= 0; i--) {
      const b = this.bleeding[i];
      b.t += dt;
      if (b.t > 5 || !b.node.parent) { this.bleeding.splice(i, 1); continue; }
      // pumps out in beats, weaker as it goes
      const beat = Math.max(0, Math.sin(b.t * 9)) * (1 - b.t / 5) * b.hard;
      if (Math.random() < beat * dt * 80) {
        const at = va.copy(b.at).applyMatrix4(b.node.matrixWorld).clone();
        const way = vb.copy(b.way).transformDirection(b.node.matrixWorld).clone();
        way.y += 0.25;
        this.spray(at, way, 3, 0.3 + beat * 0.6);
        if (Math.random() < 0.14) this.splash(at.x + way.x * 0.4, at.z + way.z * 0.4, 0.1 + Math.random() * 0.25, 0.2);
      }
    }
    // the hurt drip as they go
    for (const ped of game.crowd.peds) {
      if (!ped.alive || ped.health.bleeding <= 0.4) continue;
      ped.drip = (ped.drip ?? 0.5) - dt;
      if (ped.drip > 0) continue;
      ped.drip = THREE.MathUtils.clamp(1.8 / ped.health.bleeding, 0.3, 1.8);
      this.splash(ped.pos.x, ped.pos.z, 0.07 + Math.random() * 0.1, 0.25);
    }
    for (let i = this.growing.length - 1; i >= 0; i--) {
      const g = this.growing[i];
      g.t += dt;
      const k = Math.min(1, g.t / g.seconds);
      g.entry.w = g.from + (g.to - g.from) * (1 - (1 - k) ** 3);
      if (k >= 1) this.growing.splice(i, 1);
    }
    for (let i = this.runs.length - 1; i >= 0; i--) {
      const run = this.runs[i];
      run.t += dt;
      const k = Math.min(1, run.t / 7);
      this.#put(this.drips, run.at, run.normal, run.wide, 0, run.slot, 0.01 + run.long * Math.sin(k * Math.PI / 2));
      if (k >= 1) this.runs.splice(i, 1);
    }
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const pool = this.pools[i];
      pool.t += dt;
      if (!pool.person.root.parent) { this.pools.splice(i, 1); continue; }
      if (pool.t < 1.4) continue;         // after they have stopped moving
      const hips = pool.person.bones.Pelvis.getWorldPosition(va);
      if (pool.slot == null) {
        pool.x = hips.x;
        pool.z = hips.z;
        pool.puddle = { x: hips.x, z: hips.z, size: 0 };
        this.wet.push(pool.puddle);
        if (this.wet.length > 40) this.wet.shift();
      }
      const y = game.world.floorAt(pool.x, pool.z) + 0.031;
      const size = pool.size * Math.min(1, 0.2 + (pool.t - 1.4) / 14);
      pool.puddle.size = size;
      pool.slot = this.#put(this.puddles, vb.set(pool.x, y, pool.z), UP, size, pool.spin, pool.slot ?? undefined);
      if (pool.t > 15.4) this.pools.splice(i, 1);
    }
    this.#footprints();
  }

  // out of a pool and along the street
  #footprints() {
    if (!this.wet.length) return;
    const p = this.game.player;
    const walking = this.game.crowd.peds.filter((q) => q.alive && !q.ragdoll && !q.rising && Math.abs(q.pos.x - p.pos.x) < 28 && Math.abs(q.pos.z - p.pos.z) < 28);
    if (!p.car && !p.dead) walking.push(p);
    for (const who of walking) {
      const at = who.pos;
      let state = this.walkers.get(who);
      if (this.wet.some((w) => Math.hypot(at.x - w.x, at.z - w.z) < w.size * 0.38)) {
        if (!state) this.walkers.set(who, state = { left: 9, x: at.x, z: at.z, foot: 1 });
        state.left = 9;
        state.x = at.x; state.z = at.z;
        continue;
      }
      if (!state) continue;
      const dx = at.x - state.x, dz = at.z - state.z, gone = Math.hypot(dx, dz);
      if (gone < 0.65) continue;
      state.foot = -state.foot;
      const heading = Math.atan2(dx, dz);
      const x = at.x + Math.cos(heading) * 0.11 * state.foot, z = at.z - Math.sin(heading) * 0.11 * state.foot;
      const size = 0.55 + 0.45 * state.left / 9;
      this.#put(this.prints, vb.set(x, this.game.world.floorAt(x, z) + 0.033, z), UP, 0.12 * size, heading, undefined, 0.29 * size);
      state.x = at.x; state.z = at.z;
      if (--state.left <= 0) this.walkers.delete(who);
    }
  }
}

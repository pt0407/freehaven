// What Ultra adds to the street: wet patches that mirror the buildings, wear and
// grime, leaves in the air and on the ground, steam off the manholes, light
// through the foliage and bare trees in the parks. All of it is switched by one
// uniform, so the normal mode pays nothing for it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GROUND = 0.02;            // the height the mirror sits at
const FALLING = 260, LITTER = 700;

const U = {
  ultra: { value: 0 },
  time: { value: 0 },
  mirror: { value: null },
  toMirror: { value: new THREE.Matrix4() },
  sunView: { value: new THREE.Vector3(0, 1, 0) },
  sunLight: { value: new THREE.Color() },
  bounce: { value: new THREE.Color() },
};

// value noise, its sum over octaves, and the folded sort that reads as cracks
const NOISE = `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm2(vec2 p) { return noise2(p) * 0.55 + noise2(p * 2.17 + 7.3) * 0.3 + noise2(p * 4.6 + 1.9) * 0.15; }
float turb2(vec2 p) { return abs(noise2(p) * 2.0 - 1.0) * 0.65 + abs(noise2(p * 2.3 + 5.1) * 2.0 - 1.0) * 0.35; }
`;

// which of it is in the shaders at all: normal mode is compiled without, since
// even code that is never run makes the rest slower
const patched = new Set();
function patch(material, key, change) {
  const before = material.onBeforeCompile;
  patched.add(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    for (const name in U) shader.uniforms[name] = U[name];
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nuniform float ultra;\nuniform float time;');
    change(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 at = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  at = instanceMatrix * at;
#endif
  vAt = (modelMatrix * at).xyz; }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt;\nuniform float ultra;\nuniform float time;\nuniform sampler2D mirror;\nuniform mat4 toMirror;\nuniform vec3 sunView;\nuniform vec3 sunLight;\nuniform vec3 bounce;\n${NOISE}`);
    const on = U.ultra.value > 0.5 ? 'true' : 'false';
    for (const part of ['vertexShader', 'fragmentShader']) shader[part] = shader[part].replaceAll('ultra > 0.5', on);
  };
  material.customProgramCacheKey = () => `ultra-${key}-${U.ultra.value > 0.5}`;
  material.needsUpdate = true;
}

// asphalt and paving: patched, stained, cracked, and wet in the hollows
function groundPatch(shader, paved) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_fragment>', `#include <map_fragment>
float puddle = 0.0, damp = 0.0, crack = 0.0;
if (ultra > 0.5) {
  vec2 p = vAt.xz;
  float near = 1.0 - smoothstep(35.0, 80.0, length(vViewPosition));
  // splatted patches of newer and older surface, and oil where cars stand
  diffuseColor.rgb *= 1.0 - smoothstep(0.56, 0.6, fbm2(p * 0.11)) * ${paved ? '0.1' : '0.26'};
  diffuseColor.rgb *= 1.0 - smoothstep(0.68, 0.82, fbm2(p * 0.83 + 31.0)) * 0.4;
  crack = (1.0 - smoothstep(0.012, 0.05, turb2(p * ${paved ? '0.7' : '0.42'} + noise2(p * 2.6) * 0.5))) * smoothstep(0.42, 0.66, noise2(p * 0.19 + 9.0)) * near;
  diffuseColor.rgb *= 1.0 - crack * 0.5;
  ${paved ? `vec2 slab = abs(fract(p / 1.5) - 0.5);
  float grout = smoothstep(0.482, 0.496, max(slab.x, slab.y)) * near;
  diffuseColor.rgb *= 1.0 - grout * 0.35;
  diffuseColor.rgb *= 0.9 + 0.2 * hash21(floor(p / 1.5 + 0.5));` : ''}
  float low = fbm2(p * 0.085 + 5.0);
  puddle = smoothstep(${paved ? '0.66, 0.69' : '0.6, 0.635'}, low);
  damp = smoothstep(${paved ? '0.55, 0.68' : '0.47, 0.63'}, low);
  diffuseColor.rgb *= 1.0 - damp * 0.3 - puddle * 0.2;
}`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.45, damp * 0.8), 0.06, puddle);')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (ultra > 0.5) {
  vec3 flatN = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  // water flattens the grain, and moves a little as it drains
  vec2 flow = vAt.xz * 2.3 + vec2(time * 0.35, -time * 0.22) + noise2(vAt.xz * 0.9 + time * 0.1) * 1.5;
  vec2 ripple = vec2(noise2(flow + vec2(0.11, 0.0)) - noise2(flow - vec2(0.11, 0.0)), noise2(flow + vec2(0.0, 0.11)) - noise2(flow - vec2(0.0, 0.11)));
  normal = normalize(mix(normal, flatN + (viewMatrix * vec4(ripple.x, 0.0, ripple.y, 0.0)).xyz * 0.12, puddle));
  normal = normalize(normal + (viewMatrix * vec4(dFdx(crack), 0.0, dFdy(crack), 0.0)).xyz * 0.4);
}`)
    .replace('#include <opaque_fragment>', `puddle = max(puddle, shPool);
if (ultra > 0.5 && puddle > 0.001) {
  vec4 spot = toMirror * vec4(vAt, 1.0);
  vec2 wobble = vec2(noise2(vAt.xz * 3.0 + time * 0.6), noise2(vAt.xz * 3.0 - time * 0.5)) - 0.5;
  vec3 image = texture2D(mirror, spot.xy / spot.w + wobble * 0.008).rgb;
  float graze = 1.0 - clamp(dot(normalize(vViewPosition), normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0, 1.0);
  outgoingLight = mix(outgoingLight, image, puddle * (0.22 + 0.7 * pow(graze, 2.5)));
}
#include <opaque_fragment>`);
}

// walls: splashed and streaked, worn at the foot, and lit back up off the street
function facadePatch(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <normal_fragment_begin>', `if (ultra > 0.5 && wall >= 0) {
  float along = vAt.x + vAt.z;
  float grime = (1.0 - smoothstep(0.1, 2.4, vAt.y)) * (0.45 + 0.55 * fbm2(vec2(along * 1.3, vAt.y * 2.0)));
  float streak = smoothstep(0.55, 0.85, noise2(vec2(along * 5.0, vAt.y * 0.22))) * noise2(vec2(along * 0.4, vAt.y * 0.35));
  float chips = step(0.79, noise2(vec2(along * 11.0, vAt.y * 13.0))) * (1.0 - smoothstep(0.05, 0.9, vAt.y));
  diffuseColor.rgb *= 1.0 - grime * 0.4 - streak * 0.22;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.31, 0.27), chips * 0.6);
}
#include <normal_fragment_begin>`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
if (ultra > 0.5) reflectedLight.indirectDiffuse += diffuseColor.rgb * bounce * exp(-max(vAt.y, 0.0) * 0.28);`);
}

// leaves: the sun comes through them, and they stir
function leafPatch(shader) {
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
if (ultra > 0.5) {
  float gust = sin(time * 1.3 + position.x * 1.7 + position.z * 1.3) + 0.5 * sin(time * 3.1 + position.y * 4.0 + position.x * 5.0);
  transformed.x += gust * 0.025;
  transformed.z += gust * 0.018;
}`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (ultra > 0.5) {
  float through = pow(clamp(dot(normalize(-vViewPosition), sunView), 0.0, 1.0), 3.0);
  totalEmissiveRadiance += diffuseColor.rgb * sunLight * (0.04 + through * 0.45);
}`);
}

function leafTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(32, 2);
  for (const [x, y] of [[42, 18], [60, 20], [50, 34], [56, 48], [38, 46], [32, 62], [26, 46], [8, 48], [14, 34], [4, 20], [22, 18]]) g.lineTo(x, y);
  g.fill();
  g.strokeStyle = '#b9b9b9';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(32, 8); g.lineTo(32, 60);
  g.moveTo(32, 34); g.lineTo(50, 24);
  g.moveTo(32, 34); g.lineTo(14, 24);
  g.stroke();
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

const LEAF_COLOURS = [0xc9962a, 0xb06a1f, 0x8a4b22, 0xd4b13c, 0x6e5a2a, 0x9c3f1e];

// a tree grown by splitting: each limb throws three smaller ones
function fractalTree() {
  const limbs = [];
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const up = new THREE.Vector3(0, 1, 0);
  const grow = (from, way, length, radius, depth) => {
    const to = from.clone().addScaledVector(way, length);
    const limb = new THREE.CylinderGeometry(radius * 0.68, radius, length, depth > 2 ? 6 : 3, 1, true).translate(0, length / 2, 0);
    limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, way)).translate(from.x, from.y, from.z);
    limbs.push(limb);
    if (!depth) return;
    const turn = random() * Math.PI * 2;
    for (let i = 0; i < 3; i++) {
      const a = turn + i * 2.094;
      const next = way.clone().add(new THREE.Vector3(Math.cos(a), random() * 0.3, Math.sin(a)).multiplyScalar(0.55 + random() * 0.35)).normalize();
      grow(to, next, length * (0.66 + random() * 0.14), radius * 0.58, depth - 1);
    }
  };
  grow(new THREE.Vector3(), up.clone(), 2.3, 0.2, 5);
  const tree = mergeGeometries(limbs);
  for (const g of limbs) g.dispose();
  return tree;
}

export class Ultra {
  constructor(game) {
    this.game = game;
    this.on = false;
    const { world, scene } = game;
    for (const [name, material] of Object.entries(world.ground)) patch(material, `ground-${name}`, (s) => groundPatch(s, name === 'sidewalk' || name === 'median'));
    patch(world.facade, 'facade', facadePatch);
    // (near and far trees share a material: patch each one once)
    for (const material of new Set(world.treeParts.map((part) => part.material))) if (/leaves|twig/i.test(material.name)) patch(material, 'leaf', leafPatch);

    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    U.mirror.value = this.target.texture;
    this.eye = new THREE.PerspectiveCamera();
    this.eye.layers.set(1);
    // only the buildings, the sky and the light are seen in the water
    world.group.traverse((o) => { if (o.material === world.facade) o.layers.enable(1); });
    for (const o of scene.children) if (o.isLight) o.layers.enable(1);

    this.extras = new THREE.Group();
    this.extras.visible = false;
    scene.add(this.extras);
    this.#leaves();
    this.#steam();
    this.#parks();
  }

  set(on) {
    this.on = on;
    const was = U.ultra.value;
    U.ultra.value = on ? 1 : 0;
    if (was !== U.ultra.value) for (const material of patched) material.needsUpdate = true;
    this.extras.visible = on;
    this.game.sun.shadow.radius = on ? 4.5 : 2.5;       // softer edges, on the finer map
    this.littered.set(1e9, 0, 0);
  }

  #leaves() {
    const material = new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 });
    const make = (count) => {
      const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
      const colour = new THREE.Color();
      for (let i = 0; i < count; i++) mesh.setColorAt(i, colour.set(LEAF_COLOURS[Math.floor(Math.random() * LEAF_COLOURS.length)]));
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.extras.add(mesh);
      return mesh;
    };
    this.falling = make(FALLING);
    this.litter = make(LITTER);
    this.litter.count = 0;
    this.littered = new THREE.Vector3(1e9, 0, 0);
    this.drops = Array.from({ length: FALLING }, () => ({ p: new THREE.Vector3(0, -1, 0), seed: Math.random() * 100 }));
  }

  // fallen leaves, spread so no two lie on top of each other (Poisson disks),
  // thick under the trees and thin along the pavement
  #scatter(at) {
    const { world } = this.game;
    const cell = 0.16, taken = new Set();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let n = 0;
    const drop = (x, z) => {
      if (n >= LITTER) return;
      const i = Math.floor(x / cell), k = Math.floor(z / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (taken.has((i + a) * 100003 + k + b)) return;
      if (world.inBuilding(x, z, 0.05)) return;
      taken.add(i * 100003 + k);
      const size = 0.09 + Math.random() * 0.08;
      turn.set(-Math.PI / 2 + (Math.random() - 0.5) * 0.3, 0, Math.random() * 6.28, 'XYZ');
      this.litter.setMatrixAt(n++, m.compose(p.set(x, world.heightAt(x, z) + 0.012 + Math.random() * 0.01, z), q.setFromEuler(turn), s.set(size, size, size)));
    };
    const trees = world.trees.filter((t) => Math.hypot(t.x - at.x, t.z - at.z) < 24);
    for (const t of trees) {
      for (let i = 0; i < 60; i++) {
        const r = Math.sqrt(Math.random()) * 2.6, a = Math.random() * 6.28;
        drop(t.x + Math.cos(a) * r, t.z + Math.sin(a) * r);
      }
    }
    for (let i = 0; i < 2400 && n < LITTER; i++) {
      const x = at.x + (Math.random() - 0.5) * 36, z = at.z + (Math.random() - 0.5) * 36;
      if (world.surfaceAt(x, z) === 2) drop(x, z);
    }
    this.litter.count = n;
    this.litter.instanceMatrix.needsUpdate = true;
    this.littered.copy(at);
  }

  // covers in the road that breathe
  #steam() {
    this.covers = new THREE.InstancedMesh(new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x34322f, metalness: 0.7, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4 }), 6);
    this.covers.count = 0;
    this.covers.frustumCulled = false;
    this.extras.add(this.covers);
    this.vents = [];
    this.ventAt = new THREE.Vector3(1e9, 0, 0);
    this.breath = 0;
  }

  #vent(at) {
    const { nav, world } = this.game;
    this.vents = [];
    for (const e of nav.around(at.x, at.z, 45, true)) {
      const roll = Math.abs(Math.sin(e.len * 91.7) * 43758.5453) % 1;
      if (roll > 0.4 || this.vents.length >= 6) continue;
      const p = nav.point(e, 1, e.len * (0.2 + roll), nav.laneOffset(e) * 0.4);
      if (world.onRoad(p.x, p.z)) this.vents.push({ x: p.x, z: p.z, y: world.heightAt(p.x, p.z) });
    }
    const m = new THREE.Matrix4();
    this.vents.forEach((v, i) => this.covers.setMatrixAt(i, m.makeTranslation(v.x, v.y + 0.008, v.z)));
    this.covers.count = this.vents.length;
    this.covers.instanceMatrix.needsUpdate = true;
    this.ventAt.copy(at);
  }

  // bare fractal trees about the parks, spaced out the same way as the leaves
  #parks() {
    const { world } = this.game;
    const spots = [];
    const inside = (p, x, z) => {
      let hit = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
      }
      return hit;
    };
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const park of world.parks) {
      const xs = park.polygon.map((p) => p[0]), zs = park.polygon.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      for (let i = 0; i < 500 && spots.length < 70; i++) {
        const x = x0 + random() * (x1 - x0), z = z0 + random() * (z1 - z0);
        if (inside(park.polygon, x, z) && world.surfaceAt(x, z) !== 1 && !world.inBuilding(x, z, 2) && spots.every((o) => Math.hypot(o[0] - x, o[1] - z) > 8)) spots.push([x, z]);
      }
    }
    const mesh = new THREE.InstancedMesh(fractalTree(), new THREE.MeshStandardMaterial({ color: 0x4a3b30, roughness: 0.95 }), Math.max(1, spots.length));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
    spots.forEach(([x, z], i) => {
      const size = 0.75 + random() * 0.45;
      mesh.setMatrixAt(i, m.compose(p.set(x, world.heightAt(x, z), z), q.setFromAxisAngle(up, random() * 6.28), s.set(size, size, size)));
    });
    mesh.count = spots.length;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    this.extras.add(mesh);
  }

  update(dt, at) {
    if (!this.on) return;
    const { game } = this;
    this.extras.visible = !game.town.room;
    U.time.value = (U.time.value + dt) % 1000;
    // where the sun is from the eye, and what it throws back up off the street
    const { sun, camera } = game;
    U.sunView.value.copy(sun.position).sub(sun.target.position).normalize().transformDirection(camera.matrixWorldInverse);
    U.sunLight.value.copy(sun.color).multiplyScalar(sun.intensity * 0.3);
    U.bounce.value.copy(sun.color).multiply(tmpColour.set(0x8a7a66)).multiplyScalar(sun.intensity * 0.22);
    if (game.town.room) return;

    if (this.littered.distanceTo(at) > 9) this.#scatter(at);
    const t = U.time.value;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), s = new THREE.Vector3(0.1, 0.1, 0.1);
    this.drops.forEach((leaf, i) => {
      const { p, seed } = leaf;
      p.y -= dt * (0.55 + (seed % 0.6));
      // a breeze with gusts and eddies in it
      p.x += dt * (0.7 + Math.sin(t * 0.6 + seed) * 0.5 + Math.sin(t * 2.3 + seed * 3) * 0.35);
      p.z += dt * (Math.cos(t * 0.8 + seed * 2) * 0.55);
      if (p.y < game.world.heightAt(p.x, p.z) || Math.abs(p.x - at.x) > 22 || Math.abs(p.z - at.z) > 22) {
        p.set(at.x + (Math.random() - 0.5) * 40, at.y + 2 + Math.random() * 8, at.z + (Math.random() - 0.5) * 40);
      }
      turn.set(t * 2.1 + seed, t * 1.3 + seed * 2, Math.sin(t * 3 + seed));
      this.falling.setMatrixAt(i, m.compose(p, q.setFromEuler(turn), s));
    });
    this.falling.instanceMatrix.needsUpdate = true;

    if (this.ventAt.distanceTo(at) > 20) this.#vent(at);
    if ((this.breath -= dt) <= 0) {
      this.breath = 0.09;
      for (const v of this.vents) {
        game.fx.smoke.emit(v.x + (Math.random() - 0.5) * 0.3, v.y + 0.05, v.z + (Math.random() - 0.5) * 0.3,
          { vx: 0.35 + Math.random() * 0.3, vy: 0.55 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.45, life: 2.6, size: 0.25, grow: 0.75, color: 0xd9dde0, alpha: 0.16 });
      }
    }
  }

  // the buildings as the puddles see them: the eye reflected under the road
  reflect() {
    const { renderer, scene, camera, town } = this.game;
    if (!this.on || town.room) return;
    const w = Math.ceil(innerWidth / 3), h = Math.ceil(innerHeight / 3);
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const eye = this.eye;
    camera.updateMatrixWorld();
    eye.position.setFromMatrixPosition(camera.matrixWorld);
    const ahead = camera.getWorldDirection(new THREE.Vector3()).add(eye.position);
    eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    eye.up.y *= -1;
    eye.position.y = 2 * GROUND - eye.position.y;
    ahead.y = 2 * GROUND - ahead.y;
    eye.lookAt(ahead);
    Object.assign(eye, { fov: camera.fov, aspect: camera.aspect, near: camera.near, far: camera.far, coordinateSystem: camera.coordinateSystem });
    // the renderer rebuilds the projection if these disagree
    eye._reversedDepth = camera.reversedDepth;
    eye.updateProjectionMatrix();
    eye.updateMatrixWorld();
    U.toMirror.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    const shadows = renderer.shadowMap.autoUpdate, was = renderer.getRenderTarget();
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, eye);
    renderer.setRenderTarget(was);
    renderer.shadowMap.autoUpdate = shadows;
  }
}

const tmpColour = new THREE.Color();

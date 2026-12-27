// What a person can wear and carry: body armour that protects where it covers,
// a helmet, medical supplies, food. The vest is cut from the body's own torso,
// pushed out a couple of centimetres, so it fits whoever wears it and bends
// with them.
import * as THREE from 'three';
import { modelled } from './gore.js';

export const ITEMS = {
  bandage: { name: 'Bandage', time: 2.2, most: 8 },
  medkit: { name: 'First aid kit', time: 4.2, most: 3 },
  painkillers: { name: 'Painkillers', time: 1.2, most: 6 },
  food: { name: 'Hot dog', time: 2.6, most: 4 },
  drink: { name: 'Energy drink', time: 1.8, most: 4 },
};

// the share of a blow each stops, over the parts it covers
export const VESTS = {
  soft: { name: 'Soft vest', stops: { pistol: 0.85, shotgun: 0.75, rifle: 0.2, blade: 0.35, melee: 0.25, force: 0.2 }, pace: 1 },
  plate: { name: 'Plate carrier', stops: { pistol: 0.96, shotgun: 0.92, rifle: 0.82, blade: 0.75, melee: 0.45, force: 0.3 }, pace: 0.93 },
};
export const HELMET = { name: 'Ballistic helmet', stops: { pistol: 0.8, shotgun: 0.7, rifle: 0.25, blade: 0.6, melee: 0.6, force: 0.3 } };

// takes what the armour stops off the armour; returns it
export function soak(wearer, part, kind, weapon, damage) {
  const trunk = part === 'chest' || part === 'belly';
  let worn = null, stops = null;
  if (part === 'head' && wearer.helmet) { worn = wearer.helmet; stops = HELMET.stops; }
  else if ((trunk || kind === 'force') && wearer.vest) { worn = wearer.vest; stops = VESTS[worn.kind].stops; }
  if (!worn) return 0;
  const share = stops[kind === 'bullet' ? (stops[weapon] === undefined ? 'pistol' : weapon) : kind] || 0;
  // a nearly ruined vest stops less
  const soaked = damage * share * Math.min(1, worn.hp / 25);
  worn.hp = Math.max(0, worn.hp - soaked * (weapon === 'rifle' ? 1.8 : 1.1));
  return soaked;
}

// ---- what is seen on them ----

const TORSO = ['Spine', 'Spine1', 'Spine2', 'Pelvis', 'L_Clavicle', 'R_Clavicle'];

// the body as modelled: which way is up, across and ahead, and how big
export function frame(person, mesh) {
  const at = (name) => modelled(mesh, mesh.skeleton.bones.indexOf(person.bones[name]));
  const world = (name) => person.bones[name].getWorldPosition(new THREE.Vector3());
  person.root.updateWorldMatrix(true, true);
  const pelvis = at('Pelvis'), neck = at('Neck');
  const long = neck.distanceTo(pelvis);
  const unit = long / (world('Neck').distanceTo(world('Pelvis')) || 1);
  const up = neck.clone().sub(pelvis).normalize();
  const lateral = at('R_Thigh').sub(at('L_Thigh'));
  lateral.addScaledVector(up, -lateral.dot(up)).normalize();
  const forward = new THREE.Vector3().crossVectors(up, lateral).normalize();
  const toes = at('L_Toe0').sub(at('L_Foot'));
  if (forward.dot(toes) < 0) forward.negate();
  return { at, pelvis, neck, long, unit, up, lateral, forward };
}

function cloth(color, plate) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: plate ? 0.82 : 0.9, metalness: 0, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 vestAt; varying vec3 vVest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVest = vestAt;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vVest;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float across = abs(vVest.x), high = vVest.y;
        if (high < ${plate ? '0.30' : '0.24'} || high > 1.04) discard;
        // shoulder straps above the armpits, a neck opening between them
        if (high > ${plate ? '0.76' : '0.80'}) { if (across < 0.052 || across > 0.125) discard; }
        else if (across > 0.2) discard;
        float seam = min(high - ${plate ? '0.30' : '0.24'}, abs(high - 0.55) * 1.4);
        diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.004, 0.03, seam);
        ${plate ? 'if (high < 0.62) diffuseColor.rgb *= 0.72 + 0.28 * step(0.3, fract(high * 17.0));' : ''}
        // weave
        diffuseColor.rgb *= 0.9 + 0.2 * fract(sin(dot(floor(vVest.xy * vec2(420.0, 240.0)), vec2(12.9898, 78.233))) * 43758.5453);`);
  };
  material.customProgramCacheKey = () => (plate ? 'plate' : 'soft');
  return material;
}

function shell(person, body, f, color, plate) {
  const geo = body.geometry, skeleton = body.skeleton, index = geo.index;
  const torso = skeleton.bones.map((bone) => TORSO.includes(bone.name.replace('Bip01_', '')));
  const skinI = geo.attributes.skinIndex, skinW = geo.attributes.skinWeight, pos = geo.attributes.position, nor = geo.attributes.normal;
  const used = new Map(), list = [];
  const inside = (v) => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (torso[skinI.getComponent(v, k)]) w += skinW.getComponent(v, k);
    return w > 0.45;
  };
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!tri.every(inside)) continue;
    for (const v of tri) { if (!used.has(v)) used.set(v, used.size); list.push(used.get(v)); }
  }
  const n = used.size;
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), bones = new Uint16Array(n * 4), weights = new Float32Array(n * 4), at = new Float32Array(n * 3);
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  const off = (plate ? 0.038 : 0.024) * f.unit;
  for (const [v, i] of used) {
    p.fromBufferAttribute(pos, v);
    q.fromBufferAttribute(nor, v).normalize();
    const d = p.clone().sub(f.pelvis);
    at.set([d.dot(f.lateral) / f.unit, d.dot(f.up) / f.long, d.dot(f.forward) / f.unit], i * 3);
    p.addScaledVector(q, off).toArray(positions, i * 3);
    q.toArray(normals, i * 3);
    for (let k = 0; k < 4; k++) { bones[i * 4 + k] = skinI.getComponent(v, k); weights[i * 4 + k] = skinW.getComponent(v, k); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geometry.setAttribute('vestAt', new THREE.BufferAttribute(at, 3));
  geometry.setIndex(list);
  const mesh = new THREE.SkinnedMesh(geometry, cloth(color, plate));
  mesh.position.copy(body.position);
  mesh.quaternion.copy(body.quaternion);
  mesh.scale.copy(body.scale);
  mesh.bind(skeleton, body.bindMatrix);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  body.parent.add(mesh);
  // how far out the chest comes at a height, for hanging things on it
  const front = (high) => {
    let far = 0;
    for (let i = 0; i < n; i++) if (Math.abs(at[i * 3 + 1] - high) < 0.09 && Math.abs(at[i * 3]) < 0.12) far = Math.max(far, at[i * 3 + 2]);
    return far || 0.14;
  };
  return { mesh, front };
}

// something solid carried rigidly by one bone, placed in the body as modelled
export function hang(person, body, f, bone, geometry, material, at, scale = null) {
  const i = body.skeleton.bones.indexOf(person.bones[bone]);
  const mesh = new THREE.Mesh(geometry, material);
  const place = new THREE.Matrix4().makeBasis(f.lateral, f.up, f.forward);
  // the basis may be left handed; keep the thing the right way out
  if (place.determinant() < 0) place.makeBasis(f.lateral.clone().negate(), f.up, f.forward);
  place.setPosition(at);
  place.scale(new THREE.Vector3(f.unit, f.unit, f.unit));
  if (scale) place.scale(scale);
  mesh.matrixAutoUpdate = false;
  mesh.matrix.multiplyMatrices(body.skeleton.boneInverses[i], body.bindMatrix).multiply(place);
  mesh.castShadow = true;
  person.bones[bone].add(mesh);
  return mesh;
}

export function wear(person, vest, helmet) {
  for (const o of person.gear || []) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); }
  person.gear = [];
  const body = person.meshes.find((m) => m.isSkinnedMesh && [m.material].flat().some((x) => /body$/.test(x.name)));
  if (!body || (!vest && !helmet)) return;
  const f = frame(person, body);
  const spot = (high, across, out) => f.pelvis.clone().addScaledVector(f.up, high * f.long)
    .addScaledVector(f.lateral, across * f.unit).addScaledVector(f.forward, out * f.unit);
  if (vest) {
    const plate = vest === 'plate';
    const { mesh, front } = shell(person, body, f, plate ? 0x4c4a35 : 0x17191d, plate);
    person.gear.push(mesh);
    if (plate) {
      const fabric = () => new THREE.MeshStandardMaterial({ color: 0x45432f, roughness: 0.85 });
      const pouch = front(0.42) + 0.03;
      for (const x of [-0.085, 0, 0.085]) person.gear.push(hang(person, body, f, 'Spine1', new THREE.BoxGeometry(0.072, 0.13, 0.045), fabric(), spot(0.42, x, pouch)));
      person.gear.push(hang(person, body, f, 'Spine2', new THREE.BoxGeometry(0.11, 0.075, 0.03), fabric(), spot(0.68, -0.055, front(0.68) + 0.02)));
      person.gear.push(hang(person, body, f, 'Spine2', new THREE.BoxGeometry(0.045, 0.1, 0.035),
        new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.5 }), spot(0.74, 0.09, front(0.72) + 0.02)));
    }
  }
  if (helmet) {
    const head = f.at('Head').addScaledVector(f.up, 0.122 * f.unit).addScaledVector(f.forward, 0.004 * f.unit);
    const shellGeo = new THREE.SphereGeometry(0.122, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.53).rotateX(-0.24);
    const paint = new THREE.MeshStandardMaterial({ color: 0x3d4030, roughness: 0.65, metalness: 0.15, side: THREE.DoubleSide });
    person.gear.push(hang(person, body, f, 'Head', shellGeo, paint, head, new THREE.Vector3(0.95, 1, 1.12)));
  }
}

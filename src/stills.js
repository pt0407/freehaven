// Pictures of things, taken of the things themselves: whatever is in the bag or on
// the weapon wheel is shown by a photograph of its own model, on nothing. Taken one
// at a time in the quiet after loading, and kept.
import * as THREE from 'three';
import { Item } from './acts/items.js';
import { made } from './forge/own.js';

const SIZE = 224;
// how each is turned to its best side: yaw, pitch of the camera above it, roll
const POSE = {
  weapon: [Math.PI / 2, 0.12, 0], long: [Math.PI / 2, 0.1, 0.72], flat: [0.5, 0.95, 0], stand: [0.42, 0.28, 0], plan: [0.32, 1.12, 0],
};
const SET = {
  bandage: ['stand', 'bandage'], medkit: ['stand', 'medkit'], painkillers: ['stand', 'painkillers'], softvest: ['plan', 'softvest'], platevest: ['plan', 'platevest'], helmet: ['stand', 'helmet'],
  cutters: ['plan', 'cutters'], spoon: ['flat', 'spoon'], gate: ['plan', 'keyring'], card: ['plan', 'keycard'], rope: ['flat', 'sheetrope'], sack: ['stand', 'laundrysack'], uniform: ['flat', 'uniform'],
  wallet: ['flat', 'wallet'], phone: ['flat', 'phone'], carkey: ['plan', 'carkey'], cash: ['flat', 'cashbundle'], gold: ['flat', 'goldbar'], jewels: ['flat', 'jewels'], diploma: ['flat', 'diploma'], mask: ['stand', 'mask'],
};

export class Stills {
  constructor(game) {
    this.game = game;
    this.kept = new Map();      // id -> a promise of a canvas
    this.done = new Map();
    this.line = Promise.resolve();
  }

  // ids: 'pistol' and the rest of the arsenal, 'food', 'drink', or one of SET
  get(id) {
    if (!this.kept.has(id)) this.kept.set(id, (this.line = this.line.then(() => this.#take(id)).catch((e) => { console.warn('no picture of', id, e); return null; })));
    return this.kept.get(id);
  }

  // a copy to put on the page, if it has been taken; asked for if not
  copy(id, then) {
    const from = this.done.get(id);
    if (!from) { this.get(id).then((c) => c && then?.()); return null; }
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    c.getContext('2d').drawImage(from, 0, 0);
    return c;
  }

  async #thing(id) {
    const { arsenal } = this.game;
    if (arsenal.models[id]) { const o = arsenal.models[id].clone(true); o.visible = true; o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.traverse((q) => { q.visible = true; }); return [o, ['pistol', 'rifle', 'shotgun'].includes(id) ? 'weapon' : 'long']; }
    if (id === 'food' || id === 'drink') return [new Item(id === 'food' ? 'hotdog' : 'energy').object, id === 'food' ? 'flat' : 'stand'];
    const [pose, kind] = SET[id] || ['stand', id], lod = made(this.game, kind, 0);
    for (let i = 0; i < 100 && !lod.levels.length; i++) await new Promise((r) => setTimeout(r, 60));
    if (!lod.levels.length) throw new Error('never made');
    return [lod.levels[0].object, pose];
  }

  async #take(id) {
    await new Promise((r) => setTimeout(r, 90));
    const [thing, pose] = await this.#thing(id), { renderer } = this.game, [yaw, pitch, roll] = POSE[pose];
    if (!this.scene) {
      this.scene = new THREE.Scene();
      const key = new THREE.DirectionalLight(0xfff1de, 3.4), rim = new THREE.DirectionalLight(0xbfd4ff, 2.6);
      key.position.set(-1.2, 2, 1.6); rim.position.set(1.8, 1.1, -1.7);
      this.scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x8a8076, 1.5));
      this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
      this.near = new THREE.OrthographicCamera(-0.3, 0.3, 0.3, -0.3, 0.01, 20); this.near.position.set(1.6, 1.6, 4); this.near.lookAt(0, 0, 0);
      this.card = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.9 })); this.card.visible = false; this.scene.add(this.card);
      this.swatch = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
      this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
    }
    const { scene, camera, target } = this, holder = new THREE.Group();
    holder.add(thing);
    scene.add(holder);
    holder.updateMatrixWorld(true);
    // fitted to the frame whichever way it is turned
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(6);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.rotateZ(roll);
    camera.updateMatrixWorld(true);
    const box = new THREE.Box3(), p = new THREE.Vector3();
    holder.traverse((o) => {
      if (!o.isMesh) return;
      const at = o.geometry.attributes.position, step = Math.max(1, Math.floor(at.count / 900));
      for (let i = 0; i < at.count; i += step) box.expandByPoint(p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
    });
    const half = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) * 0.54, cx = (box.min.x + box.max.x) / 2, cy = (box.min.y + box.max.y) / 2;
    Object.assign(camera, { left: cx - half, right: cx + half, top: cy + half, bottom: cy - half });
    camera.updateProjectionMatrix();
    await renderer.compileAsync(scene, camera);
    const was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, alpha = renderer.getClearAlpha(), colour = renderer.getClearColor(new THREE.Color());
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    // and a grey card in the same light, so that a dark thing stays dark
    holder.visible = false; this.card.visible = true;
    renderer.setRenderTarget(this.swatch); renderer.clear(); renderer.render(scene, this.near);
    this.card.visible = false;
    renderer.setRenderTarget(was);
    renderer.setClearColor(colour, alpha);
    renderer.shadowMap.autoUpdate = auto;
    scene.remove(holder);
    const raw = await renderer.readRenderTargetPixelsAsync(target, 0, 0, SIZE, SIZE, new Uint16Array(SIZE * SIZE * 4));
    const grey = await renderer.readRenderTargetPixelsAsync(this.swatch, 0, 0, 4, 4, new Uint16Array(64)), h = THREE.DataUtils.fromHalfFloat;
    const c = this.#print(raw, h(grey[40]) * 0.3 + h(grey[41]) * 0.55 + h(grey[42]) * 0.15);
    this.done.set(id, c);
    return c;
  }

  // developed: the exposure is whatever suits the thing, day or night outside
  #print(raw, grey) {
    const n = SIZE * SIZE, f = new Float32Array(n * 4), lit = [];
    for (let i = 0; i < n * 4; i++) f[i] = THREE.DataUtils.fromHalfFloat(raw[i]);
    for (let i = 0; i < n; i += 3) if (f[i * 4 + 3] > 0.9) lit.push(f[i * 4] * 0.3 + f[i * 4 + 1] * 0.55 + f[i * 4 + 2] * 0.15);
    lit.sort((a, b) => a - b);
    const mid = lit[lit.length >> 1] || 1, high = lit[Math.floor(lit.length * 0.96)] || 1, fit = Math.min(0.24 / Math.max(mid, 1e-6), 1.5 / Math.max(high, 1e-6)), k = grey > 0 ? Math.min(fit, fit ** 0.35 * (0.3 / grey) ** 0.65) : fit;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = SIZE;
    const out = g.createImageData(SIZE, SIZE), tone = (v) => { const x = v * k; return 255 * Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2); };
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = ((SIZE - 1 - y) * SIZE + x) * 4, o = (y * SIZE + x) * 4, a = Math.min(1, f[i + 3]), q = a || 1;
      out.data[o] = tone(f[i] / q); out.data[o + 1] = tone(f[i + 1] / q); out.data[o + 2] = tone(f[i + 2] / q); out.data[o + 3] = a * 255;
    }
    g.putImageData(out, 0, 0);
    return c;
  }
}
export const PICTURED = Object.keys(SET);

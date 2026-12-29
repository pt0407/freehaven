// The trees of the giga map: forests, hedgerows and the ones in front yards.
// Beyond a stone's throw each is a picture of itself, all of them one draw; the
// nearest are the real models.
import * as THREE from 'three';
import { nursery, WIND } from './trees.js';
import { lie } from './land.js';

const CHUNK = 96, REACH = 1050, REAL = 82, STEP = 8.6, MOST = 56000, EACH = 230, SOLID = 46;
const MAPLE = 0, SPRUCE = 1, PALM = 2, OAK = 3, BIRCH = 4, PINE = 5, LIVEOAK = 6, LOBLOLLY = 7, CYPRESS = 8, SABAL = 9, ROYAL = 10, COCONUT = 11, MANGROVE = 12, CITRUS = 13;
const TALLER = [1, 1, 1, 1, 1, 1, 1.12, 1.6, 1.45, 0.76, 1.25, 0.95, 0.5, 0.36], SHADE = [1, 1.75, 1.1, 1, 1, 1.5, 1.05, 1.35, 1.1, 1.15, 1.1, 1.1, 1.15, 1.05], SET = { [LIVEOAK]: 1.1, [SABAL]: 1.15, [ROYAL]: 1.8, [COCONUT]: 1.35 }, KINDS = TALLER.length;
const h = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };

export class Woods {
  // `palm`: the model of one; the rest are grown (trees.js)
  constructor(scene, world, renderer, palm) {
    this.scene = scene; this.world = world;
    this.squares = new Map(); this.chunks = new Map(); this.free = []; this.top = 0;
    this.at = new THREE.Vector3(1e9, 0, 0); this.eye = { value: new THREE.Vector3() };
    const { maple, spruce, oak, birch, pine, liveoak, loblolly, cypress, sabal, royal, coconut, mangrove, citrus } = nursery(), models = [maple, spruce, palm, oak, birch, pine, liveoak, loblolly, cypress, sabal, royal, coconut, mangrove, citrus];
    this.kinds = models.map((model, k) => {
      const parts = [], box = new THREE.Box3();
      model.updateMatrixWorld(true);
      model.traverse((o) => {
        if (!o.isMesh) return;
        const { material } = o;
        if (k === PALM && (material.transparent || material.alphaTest)) { material.transparent = false; material.depthWrite = true; material.alphaTest = Math.max(0.42, material.alphaTest); material.side = THREE.DoubleSide; }
        const mesh = new THREE.InstancedMesh(o.geometry.clone().applyMatrix4(o.matrixWorld), material, k === PALM ? 50 : EACH);
        mesh.tinted = o.name === 'leaves';
        if (mesh.tinted) mesh.setColorAt(0, new THREE.Color(1, 1, 1));        // from the start: a tint makes it another shader
        mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
        mesh.geometry.computeBoundingBox(); box.union(mesh.geometry.boundingBox);
        scene.add(mesh); parts.push(mesh);
      });
      return { parts, tall: box.max.y };
    });
    this.#cards(this.#pictures(renderer, models));
  }

  // each kind of tree from the side, in even light
  #pictures(renderer, models) {
    const N = 256, target = new THREE.WebGLRenderTarget(N * KINDS, N, { colorSpace: THREE.NoColorSpace, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const scene = new THREE.Scene(), was = renderer.getRenderTarget(), clear = renderer.getClearAlpha(), tone = renderer.toneMapping, shade = renderer.shadowMap.enabled, colour = renderer.getClearColor(new THREE.Color());
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8f8f8f, 3.0));
    this.shape = [];
    renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(target); renderer.setClearColor(0x2c3320, 0); renderer.clear();
    models.forEach((m, k) => {
      const own = m, box = new THREE.Box3().setFromObject(own), tall = box.max.y, wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, tall * 0.4), cam = new THREE.OrthographicCamera(-wide / 2, wide / 2, tall, 0, 0.1, 200);
      cam.position.set((box.min.x + box.max.x) / 2, 0, 100); scene.add(own);
      target.viewport.set(k * N, 0, N, N); target.scissor.set(k * N, 0, N, N); target.scissorTest = true; renderer.setRenderTarget(target);
      renderer.render(scene, cam); scene.remove(own);
      this.shape.push([wide / tall, tall]);
    });
    renderer.setRenderTarget(was); renderer.setClearColor(colour, clear); renderer.toneMapping = tone; renderer.shadowMap.enabled = shade;
    return target.texture;
  }

  #cards(map) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); this.sorts = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2);
    g.setAttribute('spot', this.spots); g.setAttribute('sort', this.sorts);
    g.instanceCount = 0;
    const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.38, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { eye: this.eye, wides: { value: this.shape.map((s) => s[0]) }, gains: { value: SHADE } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 spot;\nattribute vec2 sort;\nuniform vec3 eye;\nuniform float wides[${KINDS}];\nuniform float gains[${KINDS}];\nvarying float vTone;`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vec2((sort.x + (sort.y > 0.5 ? uv.x : 1.0 - uv.x) * 0.98 + 0.01) / ${KINDS}.0, uv.y * 0.99 + 0.005);\nvTone = (0.78 + sort.y * 0.44) * gains[int(sort.x)];`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(0.0, 0.8, 0.0) + normalize(vec3(eye.x - spot.x, 0.0, eye.z - spot.z)) * 0.5 + vec3(position.x, 0.0, 0.0));')
        .replace('#include <begin_vertex>', `vec2 toward = normalize(eye.xz - spot.xz);
float away = distance(eye.xz, spot.xz), tall = spot.w * step(${(REAL - 4).toFixed(1)}, away) * step(away, ${REACH.toFixed(1)});
vec3 transformed = vec3(spot.x + toward.y * position.x * wides[int(sort.x)] * tall, spot.y + position.y * tall - 0.15, spot.z - toward.x * position.x * wides[int(sort.x)] * tall);`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTone;').replace('#include <map_fragment>', '#include <map_fragment>\n// the picture has nothing, black, round its leaves: take that back out or every crown has a dark line round it\ndiffuseColor.rgb *= vTone * 0.66 / max(diffuseColor.a, 0.3); diffuseColor.a *= 1.25;');
    };
    this.cards = new THREE.Mesh(g, m);
    this.cards.frustumCulled = false; this.cards.receiveShadow = false; this.cards.name = 'far trees';
    this.scene.add(this.cards);
  }

  // `woods` how thick they are over the square, `trees` the planted ones [x, z, y, size]
  addSquare(key, tile, woods, trees) {
    const ox = tile.x0 + tile.size / 2, oz = tile.z0 + tile.size / 2, planted = new Map();
    for (let i = 0; i < trees.length; i += 4) { const x = trees[i] + ox, z = trees[i + 1] + oz, k = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`; if (!planted.has(k)) planted.set(k, []); planted.get(k).push([x, z, trees[i + 2], trees[i + 3]]); }
    this.squares.set(key, { tile, woods, planted });
    this.at.set(1e9, 0, 0);
  }

  removeSquare(key) {
    const s = this.squares.get(key);
    this.squares.delete(key);
    for (const [k, c] of this.chunks) if (c.square === s) this.#fell(k, c);
  }

  #square(x, z) { for (const s of this.squares.values()) { const t = s.tile; if (x >= t.x0 && z >= t.z0 && x < t.x0 + t.size && z < t.z0 + t.size) return s; } return null; }

  #grow(k, i, j, square) {
    const { tile, woods, planted } = square, list = [], n = tile.grid - 1, wide = Math.sqrt(woods.length), climate = tile.climate || { pine: 0.2, spruce: 0.5, birch: 0.1, palm: 0 };
    const y = (x, z) => { const c = Math.min(n - 0.001, (x - tile.x0) / tile.size * n), r = Math.min(n - 0.001, (z - tile.z0) / tile.size * n); return lie(tile.heights, tile.grid, c, r); };
    const { south, mix } = climate, kind = (p, own) => { if (mix) { for (const [k, s] of own ? mix.own : mix.wild) if ((p -= s) < 0) return k; return (own ? mix.own : mix.wild)[0][0]; } if (south) { const a = own ? south.own : south.cyp, b = a + (own ? south.ownlob : south.lob), c = b + (own ? 0 : south.live); if (p < c) return p < a ? (own ? LIVEOAK : CYPRESS) : p < b ? LOBLOLLY : LIVEOAK; p = Math.min(0.999, h(Math.round(p * 1e6), 3, 5)); } if (p > 1 - (own ? climate.palm : climate.wild ?? 0)) return PALM; if (p < climate.pine) return p < climate.pine * climate.spruce ? SPRUCE : PINE; const q = Math.floor(p * 977) % 10; return q < climate.birch * 10 ? BIRCH : q % 2 ? MAPLE : OAK; }, roads = this.world.fleet?.nav || this.nav;
    for (let a = 0; a < CHUNK / STEP; a++) for (let b = 0; b < CHUNK / STEP; b++) {
      const gi = i * 12 + a, gj = j * 12 + b, x = i * CHUNK + (a + 0.1 + 0.8 * h(gi, gj, 1)) * STEP, z = j * CHUNK + (b + 0.1 + 0.8 * h(gi, gj, 2)) * STEP;
      if (x >= tile.x0 + tile.size || z >= tile.z0 + tile.size || x < tile.x0 || z < tile.z0) continue;
      const thick = woods[Math.min(wide - 1, Math.floor((z - tile.z0) / tile.size * wide)) * wide + Math.min(wide - 1, Math.floor((x - tile.x0) / tile.size * wide))] / 255;
      if (h(gi, gj, 3) > thick * 1.05 - 0.04) continue;
      const yy = y(x, z), which = mix?.tide && yy < 1.05 ? MANGROVE : kind(h(gi >> 2, gj >> 2, 5) * 0.6 + h(gi, gj, 4) * 0.4);
      list.push([x, z, yy, which, (9 + 8 * h(gi, gj, 6)) * TALLER[which], h(gi, gj, 7)]);
    }
    for (const [x, z, yy, size] of planted.get(k) || []) { const p = h(Math.round(x), Math.round(z), 8), which = size > 10 ? Math.floor(size / 10) - 1 : kind(p, true); list.push([x, z, yy, which, 8.5 * (size > 10 ? size % 10 * (0.88 + 0.24 * p) * (SET[which] || 1) : size * TALLER[which]), h(Math.round(z), Math.round(x), 9), size > 10 ? 0.7 : 2.4]); }      // over ten: an orchard's, and the tens say which tree
    // nothing grows in the road or through a roof
    const kept = [];
    for (const t of list) { const near = roads?.around(t[0], t[1], 16) || []; if (near.some((e) => this.#off(e, t[0], t[1]) < e.width / 2 + (t[6] ?? 2.4))) continue; if (this.homes?.covers(t[0], t[1])) continue; kept.push(t); }
    const c = { square, list: kept, i, j, from: null };
    this.chunks.set(k, c);
    this.#place(c);
  }

  #off(e, x, z) { let best = 1e9; for (let k = 1; k < e.pts.length; k++) { const [ax, az] = e.pts[k - 1], [bx, bz] = e.pts[k], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return best; }

  // a chunk's trees take a run of the one buffer, reused when it is gone
  #place(c) {
    const need = c.list.length; if (!need) return;
    let slot = this.free.findIndex((f) => f.size >= need && f.size < need * 1.6 + 12);
    if (slot >= 0) c.from = this.free.splice(slot, 1)[0]; else { const size = Math.ceil(need / 16) * 16; if (this.top + size > MOST) return; c.from = { at: this.top, size }; this.top += size; this.cards.geometry.instanceCount = this.top; }
    const { at, size } = c.from, a = this.spots.array, b = this.sorts.array;
    a.fill(0, at * 4, (at + size) * 4);
    c.list.forEach(([x, z, y, kind, tall, r], n) => { a.set([x, y, z, tall], (at + n) * 4); b.set([kind, r], (at + n) * 2); });
    this.spots.addUpdateRange(at * 4, size * 4); this.sorts.addUpdateRange(at * 2, size * 2);
    this.spots.needsUpdate = this.sorts.needsUpdate = true;
  }

  #fell(k, c) {
    this.chunks.delete(k);
    if (!c.from) return;
    this.spots.array.fill(0, c.from.at * 4, (c.from.at + c.from.size) * 4);
    this.spots.addUpdateRange(c.from.at * 4, c.from.size * 4); this.spots.needsUpdate = true;
    this.free.push(c.from);
  }

  // the trunks near him are solid: a cross of two short walls in each
  #trunks(at, lists) {
    const { world } = this, had = this.stems ||= new Map(), gone = [];
    for (const [t, walls] of had) if (Math.hypot(t[0] - at.x, t[1] - at.z) > SOLID + 14 || !this.chunks.has(`${Math.floor(t[0] / CHUNK)},${Math.floor(t[1] / CHUNK)}`)) { gone.push(...walls); had.delete(t); }
    if (gone.length) world.dropSegments(gone);
    for (const list of lists) for (const [d, t] of list) {
      if (d > SOLID || had.has(t)) continue;
      const r = t[4] * (t[3] === PALM || (t[3] >= SABAL && t[3] < MANGROVE) ? 0.014 : 0.019), k = t[2] + 6;
      had.set(t, [world.addWall(t[0] - r, t[1] - r, t[0] + r, t[1] + r, k), world.addWall(t[0] - r, t[1] + r, t[0] + r, t[1] - r, k)]);
    }
  }

  // `budget` milliseconds of planting
  update(at, camera, budget = 1.5) {
    this.eye.value.copy(camera.position);
    WIND.value = performance.now() / 1000 % 3600;
    if (!this.squares.size) { this.cards.visible = false; if (this.stems?.size) this.#trunks(at, []); return; }
    this.cards.visible = true;
    const until = performance.now() + budget, ci = Math.floor(at.x / CHUNK), cj = Math.floor(at.z / CHUNK), far = Math.ceil(REACH / CHUNK);
    const gap = (i, j) => Math.hypot(Math.max(i * CHUNK - at.x, 0, at.x - (i + 1) * CHUNK), Math.max(j * CHUNK - at.z, 0, at.z - (j + 1) * CHUNK));
    if (this.ci !== ci || this.cj !== cj || this.at.x > 1e8) {
      this.ci = ci; this.cj = cj; this.at.copy(at);
      for (const [k, c] of this.chunks) if (gap(c.i, c.j) > REACH + CHUNK) this.#fell(k, c);
      this.todo = [];
      for (let a = -far; a <= far; a++) for (let b = -far; b <= far; b++) { const i = ci + a, j = cj + b, d = gap(i, j); if (d < REACH && !this.chunks.has(`${i},${j}`)) this.todo.push([d, i, j]); }
      this.todo.sort((p, q) => q[0] - p[0]);
      this.stirred = true;
    }
    while (this.todo?.length && performance.now() < until) { const [d, i, j] = this.todo.pop(), k = `${i},${j}`, s = this.#square((i + 0.5) * CHUNK, (j + 0.5) * CHUNK); if (s && !this.chunks.has(k)) { this.#grow(k, i, j, s); if (d < REAL + 20) this.stirred = true; } }
    if (!this.stirred && Math.hypot(at.x - this.seen?.x, at.z - this.seen?.z) < 6) return;
    this.stirred = false; (this.seen ||= new THREE.Vector3()).copy(at);
    const lists = TALLER.map(() => []), hue = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), k = new THREE.Vector3();
    for (const c of this.chunks.values()) if (gap(c.i, c.j) < REAL + 2) for (const t of c.list) { const d = Math.hypot(t[0] - at.x, t[1] - at.z); if (d < REAL + 2) lists[t[3]].push([d, t]); }
    this.#trunks(at, lists);
    this.kinds.forEach(({ parts, tall }, n) => {
      const list = lists[n];
      if (list.length > parts[0].instanceMatrix.count) list.sort((a, b) => a[0] - b[0]);
      for (const mesh of parts) {
        mesh.count = Math.min(mesh.instanceMatrix.count, list.length); mesh.visible = mesh.count > 0;
        for (let i = 0; i < mesh.count; i++) { const t = list[i][1], s = t[4] / tall, w = s * (0.85 + t[5] * 0.3); mesh.setMatrixAt(i, m.compose(p.set(t[0], t[2] - 0.1, t[1]), q.setFromAxisAngle(up, t[5] * 6.28), k.set(w, s, w))); if (mesh.tinted) { const g = 0.82 + ((t[5] * 57) % 1) * 0.36, y = ((t[5] * 131) % 1) * 0.2; mesh.setColorAt(i, hue.setRGB(g + y, g + y * 0.4, g * 0.9)); } }
        mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    });
  }
}

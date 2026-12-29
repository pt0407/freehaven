// New York's numbers. Whoever and whatever is near him is the real thing; the
// rest are drawn in one go each, and swapped for the real thing as he comes up
// to them: kerbs parked solid, avenues full, pavements crowded, all by the hour.
import { settings } from './settings.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLEET, HIRE, MODELS } from './cargen/index.js';
import { GROW } from './scale.js';
import { levels } from './day.js';
import { behind } from './signals.js';

const PEOPLE = 430, CARS = 90;           // at the busiest, round about him

const WALK_R = 135, CURB_R = 170;        // how far out people and parked cars go
const REAL_R = 23, REAL_MOST = 34;       // people in the flesh
const CLOSE = 14;                        // nearer than this, nobody is a flat picture
const SWAP_PARKED = 15, FAR_DRIVER = 44, DETAIL_R = 60;
const SLOT = 6.3;
const KERBSIDE = 0.4;            // how much of the kerb is ever taken: a lined street hides everything on it                        // a parked car and the gap behind it

const FACES = ['female_adult_01', 'female_adult_03', 'female_adult_05', 'female_adult_07', 'male_adult_01', 'male_adult_03',
  'male_adult_11', 'male_adult_05'];
const TRADES = ['business', 'construction', 'delivery'];   // and one of each of these
const ANGLES = 8, STEPS = 8, FRAMES = STEPS + 1;           // the last frame stands
const CW = 48, CH = 96, ACROSS = 42;

// the same spot gives the same answer every time he passes it
const chance = (n) => {
  let t = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  t = Math.imul(t ^ (t >>> 16), 0x45d9f3b);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
};
const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
const tint = new THREE.Color(), spot = {};

// geometry for the batch: a colour of its own, or the car's paint
function coat(source, painted) {
  const g = source.clone();
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  const n = g.attributes.position.count;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'surf'].includes(name)) g.deleteAttribute(name);
  // the car shapes are packed in small numbers: the batch wants plain ones
  const plain = (from) => { const out = new Float32Array(n * 3); for (let i = 0; i < n; i++) { out[i * 3] = from.getX(i); out[i * 3 + 1] = from.getY(i); out[i * 3 + 2] = from.getZ(i); } return new THREE.BufferAttribute(out, 3); };
  for (const name of ['normal', 'color', 'surf']) if (g.attributes[name] && g.attributes[name].itemSize !== 3) g.setAttribute(name, plain(g.attributes[name]));
  if (painted) {
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    g.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [0.3, 0.45, 0]).flat()), 3));
  }
  g.setAttribute('painted', new THREE.BufferAttribute(new Float32Array(n).fill(painted ? 1 : 0), 1));
  return g;
}

// a car a long way off: a body, a cabin and four wheels
function block(w, h, L) {
  const part = (bw, bh, bl, x, y, z, hex, painted) => {
    const g = new THREE.BoxGeometry(bw, bh, bl).toNonIndexed().translate(x, y, z);
    const n = g.attributes.position.count;
    const c = new THREE.Color(hex);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat()), 3));
    g.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [0.35, 0.4, 0]).flat()), 3));
    const out = coat(g, painted);
    if (!painted) out.setAttribute('surf', g.attributes.surf);
    return out;
  };
  const list = [part(w, h * 0.38, L, 0, h * 0.42, 0, 0xffffff, true), part(w * 0.86, h * 0.3, L * 0.52, 0, h * 0.74, -L * 0.04, 0x11161c, false),
    part(w * 0.8, h * 0.05, L * 0.4, 0, h * 0.915, -L * 0.06, 0xffffff, true)];
  for (const x of [-1, 1]) for (const z of [-1, 1]) list.push(part(0.24, 0.62, 0.66, x * (w / 2 - 0.12), 0.31, z * L * 0.31, 0x0c0c0e, false));
  return mergeGeometries(list);
}

export class Density {
  constructor(game) {
    this.game = game;
    this.walkers = [];
    this.curbs = new Map();      // street -> its parking spaces
    this.yards = new Map();      // car parks off the street (sights/index.js): name -> plots of forty metres
    this.moving = new Map();     // a distant driver -> its place in the batch
    this.wait = 0;
    this.stamp = 0;
    this.#cars();
    this.#people();
    game.crowd.onScare = (where, radius) => { this.#scare(where, radius); game.rides?.scare(where, radius); };
  }

  // ---- what they are drawn with ----

  #cars() {
    const { garage, world } = this.game;
    const works = garage.works;
    this.shapes = new Map();
    const kinds = [...Object.keys(MODELS).filter((k) => !MODELS[k].cabOnly), ...HIRE];
    const made = [];
    for (const kind of kinds) {
      const spec = FLEET[kind] || { model: kind };
      const t = works.template(spec.model, spec.livery || null);
      const parts = ['paint', 'paint2', 'detail'].filter((p) => t.far[p]).map((p) => coat(t.far[p], p === 'paint'));
      if (t.extras.taxi_sign && FLEET[kind]?.cab && !FLEET[kind].auto) {
        const sign = block(0.5, 0.2, 0.3).translate(0, t.height - 0.02, -0.2);
        parts.push(sign);
      }
      made.push({ kind, close: mergeGeometries(parts), far: block(t.halfW * 2, t.height, t.halfL * 2), t });
    }
    const verts = made.reduce((s, m) => s + m.close.attributes.position.count + m.far.attributes.position.count, 0);
    const corners = made.reduce((s, m) => s + m.close.index.count + m.far.index.count, 0);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 surf;\nattribute float painted;\nvarying vec3 vSurf;')
        .replace('#include <color_vertex>', `vColor = vec4(1.0);
vColor.rgb *= color;
#ifdef USE_BATCHING_COLOR
vColor.rgb *= mix(vec3(1.0), getBatchingColor(getIndirectIndex(gl_DrawID)).rgb, painted);
#endif
vSurf = surf;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSurf;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
    };
    material.customProgramCacheKey = () => 'farcar';
    const batch = new THREE.BatchedMesh(1900, verts, corners, material);
    batch.castShadow = batch.receiveShadow = true;
    batch.sortObjects = false;
    batch.frustumCulled = false;             // each car is culled on its own
    for (const m of made) this.shapes.set(m.kind, { close: batch.addGeometry(m.close), far: batch.addGeometry(m.far), halfW: m.t.halfW, halfL: m.t.halfL });
    this.batch = batch;
    this.spare = [];
    this.made = 0;
    this.game.scene.add(batch);

    // the soft dark under each one
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.filter = 'blur(7px)';
    g.fillStyle = 'rgba(0,0,0,.72)';
    g.fillRect(13, 10, 38, 44);
    const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), 260);
    shade.frustumCulled = false;
    shade.count = 0;
    this.shade = shade;
    this.game.scene.add(shade);
    this.lamp = world;
  }

  // each face walked through eight steps from eight sides, onto one sheet
  #people() {
    const { renderer, crowd, scene } = this.game;
    const cast = crowd.cast;
    const trade = TRADES.map((role) => Object.keys(cast.templates).find((n) => n.startsWith(role))).filter(Boolean);
    this.faces = [...FACES.filter((n) => cast.templates[n]), ...trade];
    const rows = Math.ceil(this.faces.length * ANGLES * FRAMES / ACROSS);
    const sheet = new THREE.WebGLRenderTarget(ACROSS * CW, rows * CH, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const stage = new THREE.Scene();
    const eye = new THREE.OrthographicCamera(-0.52, 0.52, 2.02, -0.06, 0.1, 20);
    eye.position.set(0, 0, 6);
    const before = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = false;
    sheet.scissorTest = false;
    renderer.setRenderTarget(sheet);
    renderer.clear();
    sheet.scissorTest = true;
    for (const [f, name] of this.faces.entries()) {
      const person = cast.make(name);
      // its own colours only: the street's light falls on the sheet later
      const flat = new Map();
      for (const mesh of person.meshes) {
        const swap = (m) => flat.get(m) || flat.set(m, new THREE.MeshBasicMaterial({ map: m.map, color: m.color, alphaTest: m.alphaTest })).get(m);
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
      }
      stage.add(person.root);
      for (let frame = 0; frame < FRAMES; frame++) {
        const clip = person.clips.get(frame < STEPS ? 'walk' : 'idle');
        person.mixer.stopAllAction();
        person.mixer.clipAction(clip).play();
        person.mixer.setTime(frame < STEPS ? clip.duration * frame / STEPS : 0.4);
        for (let a = 0; a < ANGLES; a++) {
          const cell = (f * FRAMES + frame) * ANGLES + a;
          const x = (cell % ACROSS) * CW, y = Math.floor(cell / ACROSS) * CH;
          sheet.viewport.set(x, y, CW, CH);
          sheet.scissor.set(x, y, CW, CH);
          renderer.setRenderTarget(sheet);
          person.root.rotation.set(0, a / ANGLES * Math.PI * 2, 0);
          person.root.updateMatrixWorld(true);
          renderer.render(stage, eye);
        }
      }
      stage.remove(person.root);
      for (const m of flat.values()) m.dispose();
      person.dispose();
      // bodies kept ready, so that walking up to one does not stall
      crowd.spare.push(cast.make(name), cast.make(name));
    }
    renderer.setRenderTarget(null);
    renderer.autoClear = auto;
    renderer.setClearColor(before, alpha);
    this.sheet = sheet;

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.52, -0.06, 0, 0.52, -0.06, 0, 0.52, 2.02, 0, -0.52, 2.02, 0], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.where = new THREE.InstancedBufferAttribute(new Float32Array(600 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(600 * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.where);
    geo.setAttribute('iData', this.data);
    geo.instanceCount = 0;
    const material = new THREE.MeshLambertMaterial({ map: sheet.texture, alphaTest: 0.45 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 iPos;\nattribute vec4 iData;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
vec2 toCam = normalize(cameraPosition.xz - iPos.xz);
float side = mod(floor((iData.x - atan(toCam.x, toCam.y)) / ${(Math.PI * 2 / ANGLES).toFixed(8)} + 0.5), ${ANGLES}.0);
float cell = iData.y + iData.z * ${ANGLES}.0 + side;
float row = floor((cell + 0.5) / ${ACROSS}.0);
vMapUv = vec2((cell - row * ${ACROSS}.0 + uv.x) / ${ACROSS}.0, (row + uv.y) / ${rows}.0);`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(normalize(cameraPosition.xz - iPos.xz), 0.8).xzy);')
        .replace('#include <begin_vertex>', `vec2 face = normalize(cameraPosition.xz - iPos.xz);
vec3 transformed = iPos + vec3(face.y, 0.0, -face.x) * position.x * iData.w + vec3(0.0, position.y * iData.w, 0.0);`);
      // the sheet is black where nobody is: taken back out, or everyone far off has a dark line round them
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb /= max(diffuseColor.a, 0.3);');
    };
    material.customProgramCacheKey = () => 'walker2';
    this.flat = new THREE.Mesh(geo, material);
    this.flat.frustumCulled = false;
    this.flat.receiveShadow = true;
    scene.add(this.flat);
  }

  // ---- every frame ----

  // what is out round him at this hour
  get now() {
    const p = this.game.player.at;
    return levels(p.x, p.z, this.game.clock);
  }

  // how busy the pavements are, 0 to 1
  get busy() { return this.now.feet; }

  // how many should be driving now; the fleet keeps them so
  get driving() { return Math.round(CARS * this.now.roads * settings.values.cars); }

  // start the pavements and kerbs over, as when the settings change
  reset() {
    for (const [, slots] of this.curbs) for (const s of slots) this.#empty(s);
    this.curbs.clear();
    for (const plots of this.yards.values()) for (const p of plots) { for (const s of p.slots || []) this.#empty(s); p.slots = null; }
    this.walkers.length = 0;
  }

  // nothing parks within `r` of here: something else is using the kerb
  vacate(x, z, r) {
    for (const slots of this.curbs.values()) {
      for (const s of slots) {
        if (s.car || Math.hypot(s.x - x, s.z - z) > r) continue;
        if (s.id != null) this.#give(s.id);
        s.id = null;
        s.gone = true;
      }
    }
  }

  // `mine`: he may be quicker than the street (cheats.js), and it has to be there before him
  update(dt, mine = dt) {
    const g = this.game, p = g.player.at;
    // slept, waited or served time: the street is made up afresh at once
    const jumped = this.then != null && Math.abs(g.clock.total - this.then) > 30;
    this.then = g.clock.total;
    if (jumped) { this.walkers.length = 0; this.wait = 0; this.jumped = true; }
    this.wait -= mine;
    const beat = this.wait <= 0;
    if (beat) {
      this.wait = 0.3;
      // only those whose pavements have been worked out, a few at a time
      const all = g.nav.around(p.x, p.z, WALK_R, false).filter((e) => !e.fast && !e.quick);
      g.kerbs.ready(all, this.jumped || !this.streets?.length ? 40 : 2);
      this.streets = all.filter((e) => e.kerbs);
      this.#kerbs(p);
      this.jumped = false;
    }
    this.#swapParked(p);
    this.#drivers(p);
    this.#walk(dt, p, beat);
    this.#draw();
    this.#shadows(p);
  }

  #take() {
    const id = this.spare.length ? this.spare.pop() : this.made < 1880 ? this.made++ : null;
    if (id == null) return null;
    if (id >= (this.added || 0)) { this.batch.addInstance(0); this.added = id + 1; }
    this.batch.setVisibleAt(id, true);
    return id;
  }

  #give(id) {
    this.batch.setVisibleAt(id, false);
    this.spare.push(id);
  }

  #place(id, shape, close, x, y, z, yaw) {
    this.batch.setGeometryIdAt(id, close ? shape.close : shape.far);
    this.batch.setMatrixAt(id, m4.compose(v3.set(x, y, z), quat.setFromAxisAngle(UP, yaw), one));
  }

  // the parking spaces of the streets round him, filled as the hour would have it
  #kerbs(p) {
    const g = this.game;
    const near = new Set(g.nav.around(p.x, p.z, CURB_R, true));
    for (const [edge, slots] of this.curbs) {
      if (near.has(edge)) continue;
      for (const s of slots) this.#empty(s);
      this.curbs.delete(edge);
    }
    const kinds = [...this.shapes.keys()].filter((k) => !FLEET[k]?.cab && k !== 'transit');
    const weights = kinds.map((k) => MODELS[k].weight ?? 1), total = weights.reduce((a, b) => a + b, 0);
    this.#lots(p, kinds, weights, total);
    let fresh = 0;
    const began = performance.now();
    for (const edge of near) {
      if (this.curbs.has(edge) || fresh > 14) continue;
      if (!edge.kerbs && !this.jumped && performance.now() - began > 2.5) break;
      fresh++;
      const slots = [];
      this.curbs.set(edge, slots);
      if (edge.width < 9 || edge.fast || edge.open || edge.name === 'Shipyard Road') continue;
      const seed = Math.round(edge.pts[0][0] * 31 + edge.pts[0][1] * 977);
      const full = this.#full(edge);
      for (const side of [-1, 1]) {
        // nobody parks on a crossing: stay back the width of the street that crosses
        // a narrow street going both ways has room for them along one side only
        if (side < 0 && !edge.oneway && edge.width < 11.5) continue;
        for (let s = this.#corner(edge, edge.a), end = edge.len - this.#corner(edge, edge.b), k = 0; s < end; s += SLOT, k++) {
          const n = seed + side * 7919 + k * 131, at = s + (chance(n + 1) - 0.5) * 0.5, kerb = g.kerbs.berth(edge, at, side);
          if (kerb == null) continue;
          const q = g.nav.point(edge, 1, at, side * (kerb - 1.15));
          if (g.kerbs.surface(q.x, q.z) !== 1 || g.fleet.clear?.some((c) => Math.hypot(q.x - c.x, q.z - c.z) < 8)) continue;
          let roll = chance(n + 2) * total, i = 0;
          while (i < kinds.length - 1 && (roll -= weights[i]) > 0) i++;
          const kind = kinds[i], colours = MODELS[kind].colours;
          const colour = colours[Math.floor(chance(n + 3) * colours.length)];
          // on a two-way street each kerb faces its own way
          const face = edge.oneway ? 1 : side;
          // every space is remembered; who is in it depends on the hour
          const slot = { x: q.x, z: q.z, y: g.world.floorAt(q.x, q.z, null, -1e4), yaw: Math.atan2(q.fx * face, q.fz * face), kind, colour, roll: chance(n), id: null, car: null, gone: false, edge, s: at, side, face, kerb };
          if (slot.roll <= full) this.#arrive(slot, p);
          slots.push(slot);
        }
      }
    }
    // cars come and go as the day does, out of his sight; nearer ones get their
    // shape back, farther ones lose it
    const look = g.camera.getWorldDirection(this.eye ||= new THREE.Vector3());
    let moves = this.jumped ? 1e9 : 6;
    for (const [edge, slots] of this.curbs) {
      const full = this.#full(edge);
      for (const s of slots) {
        if (s.car || s.gone || s.busy) continue;
        const want = s.roll <= full;
        if (want !== (s.id != null) && moves > 0) {
          const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz) || 1;
          if (this.jumped || d > 60 || (d > 16 && (dx * look.x + dz * look.z) / d < 0.3)) {
            moves--;
            if (want) this.#arrive(s, p);
            else { this.#give(s.id); s.id = null; }
          }
        }
        if (s.id != null) this.#show(s, p);
      }
    }
  }

  // a car park: `spots` { x, z, y, yaw }, every one with a car in it
  park(name, spots) {
    this.unpark(name);
    const plots = new Map();
    for (const s of spots) { const k = `${Math.floor(s.x / 40)}|${Math.floor(s.z / 40)}`; if (!plots.has(k)) plots.set(k, { x: (Math.floor(s.x / 40) + 0.5) * 40, z: (Math.floor(s.z / 40) + 0.5) * 40, spots: [], slots: null }); plots.get(k).spots.push(s); }
    this.yards.set(name, [...plots.values()]);
  }
  unpark(name) { for (const p of this.yards.get(name) || []) for (const s of p.slots || []) this.#empty(s); this.yards.delete(name); }

  #lots(p, kinds, weights, total) {
    for (const plots of this.yards.values()) for (const plot of plots) {
      const d = Math.hypot(plot.x - p.x, plot.z - p.z);
      if (d > CURB_R + 60) { if (plot.slots) { for (const s of plot.slots) this.#empty(s); plot.slots = null; } continue; }
      if (!plot.slots && d < CURB_R + 30) {
        plot.slots = plot.spots.map((q) => {
          const n = Math.round(q.x * 7 + q.z * 131); let roll = chance(n + 2) * total, i = 0; while (i < kinds.length - 1 && (roll -= weights[i]) > 0) i++;
          const colours = MODELS[kinds[i]].colours, slot = { ...q, kind: kinds[i], colour: colours[Math.floor(chance(n + 3) * colours.length)], id: null, car: null, gone: false }; this.#arrive(slot, p); return slot;
        });
      }
      if (plot.slots) for (const s of plot.slots) if (s.id != null && !s.car && !s.gone) this.#show(s, p);
    }
  }

  // the share of the spaces taken on this street at this hour
  #full(edge) {
    const mid = edge.pts[edge.pts.length >> 1];
    return levels(mid[0], mid[1], this.game.clock).parked * settings.values.parked * KERBSIDE;
  }

  #arrive(slot, p) {
    slot.id = this.#take();
    if (slot.id == null) return;
    slot.close = undefined;
    this.batch.setColorAt(slot.id, tint.set(slot.colour[0]));
    this.#show(slot, p);
  }

  #corner(edge, node) {
    // nor on the stripes or at the line behind them, where drivers need to see
    let wide = 0;
    for (const { edge: other } of this.game.nav.at[node] || []) if (other !== edge && other.drive && other.name !== edge.name) wide = Math.max(wide, other.width);
    const [x, z] = this.game.nav.nodes[node];
    return wide ? wide / 2 + (wide < 8 ? 4 : behind(x, z) + 3) : 3.5;
  }

  #show(slot, p) {
    const close = Math.hypot(slot.x - p.x, slot.z - p.z) < DETAIL_R;
    if (slot.close === close) return;
    slot.close = close;
    this.#place(slot.id, this.shapes.get(slot.kind), close, slot.x, slot.y, slot.z, slot.yaw);
  }

  #empty(slot) {
    if (slot.id != null) this.#give(slot.id);
    slot.id = null;
    // an untouched one goes with its street; one he has moved stays where it is
    if (slot.car && slot.car.type === 'parked' && !slot.car.keep && !this.moved(slot)) this.game.fleet.remove(slot.car);
    slot.car = null;
  }

  // the car in a space, made real if it was only a picture
  flesh(slot) {
    if (slot.car || slot.id == null) return slot.car;
    const g = this.game;
    if (!g.fleet.free(slot.x, slot.z, 3.5)) return null;
    const car = g.fleet.add(g.garage.make(slot.kind, slot.colour));
    car.place(slot.x, slot.z, slot.yaw, g.world, slot.y);
    slot.car = car;
    this.batch.setVisibleAt(slot.id, false);
    return car;
  }

  // it has been driven away: the space is free for the next one
  vacate(slot) {
    if (slot.id != null) this.#give(slot.id);
    Object.assign(slot, { id: null, car: null, busy: false });
  }

  // somebody has parked in it
  occupy(slot, car) {
    const paint = car.rig.config.paint_color;
    slot.id = this.#take();
    Object.assign(slot, { car, kind: car.kind, x: car.pos.x, z: car.pos.z, y: car.pos.y, yaw: car.yaw, close: undefined,
      colour: Array.isArray(paint) ? paint : [typeof paint === 'string' ? this.game.garage.works.colour(paint, 'paint', 0x888888) : paint ?? 0x888888, 0] });
    if (slot.id == null || !this.shapes.has(slot.kind)) { if (slot.id != null) this.#give(slot.id); slot.id = null; slot.gone = true; return; }
    this.batch.setColorAt(slot.id, tint.set(slot.colour[0]));
    this.#show(slot, this.game.player.at);
    this.batch.setVisibleAt(slot.id, false);
  }

  // one of the far-off crowd, in the flesh
  promote(i) {
    const w = this.walkers[i], { crowd } = this.game, person = crowd.named(this.faces[w.face]), ped = crowd.add(person, w.x, w.z);
    Object.assign(ped, { edge: w.edge, s: w.s, side: w.side, dir: w.dir, off: w.off, cross: w.cross, plan: w.plan, over: w.over });
    if (w.edge.up != null) { ped.up = true; ped.pos.y = w.y; }
    ped.speed = w.speed || 1.3;
    ped.yaw = w.yaw;
    ped.cop = ped.role === 'police';
    person.style = Math.random() < 0.2 ? 'walk_stroll' : null;
    if (!w.speed) ped.act = { clip: Math.random() < 0.5 ? 'phone' : 'idle', left: 5 + Math.random() * 20 };
    this.walkers.splice(i, 1);
    return ped;
  }

  moved(slot) {
    const c = slot.car;
    return c.type !== 'parked' || Math.hypot(c.pos.x - slot.x, c.pos.z - slot.z) > 0.6 || c.damage > 0;
  }

  *#rows() { yield* this.curbs.values(); for (const plots of this.yards.values()) for (const p of plots) if (p.slots) yield p.slots; }

  // a parked one becomes a car he can open as he comes to it
  #swapParked(p) {
    const g = this.game, fleet = g.fleet;
    const reach = SWAP_PARKED + Math.min(30, (g.player.car?.speed || 0) * 1.3);
    const here = new Set(fleet.cars);
    let make = 3;
    for (const slots of this.#rows()) {
      for (const s of slots) {
        if (s.gone || s.id == null || s.busy) continue;
        const d = Math.hypot(s.x - p.x, s.z - p.z);
        if (s.car) {
          if (!here.has(s.car)) {
            // cleared away from afar, or taken off altogether
            if (d < reach) s.gone = true; else { s.car = null; this.batch.setVisibleAt(s.id, true); }
          } else if (this.moved(s)) s.gone = true;
          else if (d > reach + 9) {
            fleet.remove(s.car);
            s.car = null;
            this.batch.setVisibleAt(s.id, true);
          }
        } else if (d < reach && make > 0) {
          // something else is already standing there
          if (!fleet.free(s.x, s.z, 3.5)) { s.gone = true; this.batch.setVisibleAt(s.id, false); continue; }
          const car = fleet.add(g.garage.make(s.kind, s.colour));
          car.place(s.x, s.z, s.yaw, g.world, s.y);       // (where it stood, not up on a road that crosses over)
          s.car = car;
          this.batch.setVisibleAt(s.id, false);
          make--;
        }
      }
    }
  }

  // traffic far enough off is drawn with the parked cars
  #drivers(p) {
    this.stamp++;
    for (const car of this.game.fleet.cars) {
      if (car.type !== 'traffic' || car.damage > 0) continue;
      const d = Math.hypot(car.pos.x - p.x, car.pos.z - p.z);
      let m = this.moving.get(car);
      if (d < (m ? FAR_DRIVER : FAR_DRIVER + 4)) continue;
      const shape = this.shapes.get(car.kind);
      if (!shape) continue;
      if (!m) {
        const id = this.#take();
        if (id == null) continue;
        car.colour ||= car.rig.config.paint_color;
        this.batch.setColorAt(id, tint.set(typeof car.colour === 'string' ? this.game.garage.works.colour(car.colour, 'paint', 0x888888) : car.colour));
        this.moving.set(car, (m = { id }));
      }
      m.stamp = this.stamp;
      car.mesh.visible = false;
      this.#place(m.id, shape, d < DETAIL_R, car.pos.x, car.pos.y, car.pos.z, car.yaw);
    }
    for (const [car, m] of this.moving) {
      if (m.stamp === this.stamp) continue;
      this.#give(m.id);
      this.moving.delete(car);
      car.mesh.visible = true;
    }
  }

  #shadows(p) {
    let n = 0;
    const lay = (x, y, z, yaw, shape) => {
      if (n >= 260 || Math.hypot(x - p.x, z - p.z) > DETAIL_R) return;
      this.shade.setMatrixAt(n++, m4.compose(v3.set(x, y + 0.015, z), quat.setFromAxisAngle(UP, yaw), one.clone().set(shape.halfW * 2.9, 1, shape.halfL * 2.6)));
    };
    for (const slots of this.#rows()) for (const s of slots) if (!s.car && !s.gone && s.id != null) lay(s.x, s.y, s.z, s.yaw, this.shapes.get(s.kind));
    for (const car of this.moving.keys()) lay(car.pos.x, car.pos.y, car.pos.z, car.yaw, this.shapes.get(car.kind));
    this.shade.count = n;
    this.shade.instanceMatrix.needsUpdate = true;
  }

  // ---- the people ----

  #scare(where, radius) {
    for (const w of this.walkers) {
      const d = Math.hypot(w.x - where.x, w.z - where.z);
      if (d > radius * 1.6) continue;
      // away from it, along the pavement
      const q = this.game.nav.point(w.edge, w.dir, w.s);
      if (w.cross) w.cross.go = true;          // no waiting for any light now
      else if ((where.x - w.x) * q.fx + (where.z - w.z) * q.fz > 0) { w.dir = -w.dir; w.s = w.edge.len - w.s; w.side = -w.side; }
      w.hurry = 7;
    }
  }

  #spawn(p, near) {
    const g = this.game;
    // at a landmark most of them are there for it, not for the street outside
    const own = g.sights?.ways(), list = own?.length && this.there < this.fits && Math.random() < 0.65 ? own : this.streets;
    for (let tries = 0; list.length && tries < (list === own ? 24 : 12); tries++) {
      const edge = list[Math.floor(Math.random() * list.length)];
      if (list !== own && this.paths?.has(edge)) continue;
      // the avenues draw the crowds, long blocks more than short
      if (Math.random() > Math.min(1, edge.len / 90) * (edge.width > 17 * GROW ? 1 : 0.65) || edge.name === 'Shipyard Road') continue;
      const w = { edge, s: Math.random() * edge.len, dir: Math.random() < 0.5 ? 1 : -1, side: Math.random() < 0.5 ? 1 : -1,
        off: Math.random() * 3.8 - 1.2, face: Math.floor(Math.random() * this.faces.length), speed: this.#pace(),
        step: Math.random() * STEPS, size: 0.94 + Math.random() * 0.1, hurry: 0, yaw: 0, x: 0, y: 0, z: 0 };
      if (!g.kerbs.has(edge, w.dir, w.side)) continue;
      const [from, to] = g.kerbs.ends(edge, w.dir, w.side);
      if (w.s < from || w.s > to) continue;
      this.#stand(w, true);
      const d = Math.hypot(w.x - p.x, w.z - p.z);
      // there is far more ground far off than near, and it is the near that is seen
      if (d < near || d > WALK_R || Math.random() > 40 / d || g.world.inBuilding(w.x, w.z, 0.3) || g.world.deckAt(w.x, w.z) || g.kerbs.surface(w.x, w.z) === 1) continue;
      // nobody turns up out of thin air close in front of him
      if (this.look && d < 48 && this.walkers.length > 60 && ((w.x - p.x) * this.look.x + (w.z - p.z) * this.look.z) / d > 0.4) continue;
      this.walkers.push(w); if (list === own) this.there++;
      return true;
    }
    return false;
  }

  // how somebody walks at this time of day: hurrying to work, stopping at
  // lunch, out for a run, or standing about outside a bar
  #pace() {
    const { hour, district: where } = this.mood, work = this.game.clock.workday, r = Math.random();
    const rush = work && (hour >= 7 && hour < 9.5 || hour >= 17 && hour < 18.5);
    if ((hour >= 6 && hour < 8.5 || hour >= 17.5 && hour < 20) && r < 0.06) return 2.9;
    if (rush) return r < 0.1 ? 0 : 1.5 + Math.random() * 0.6;
    if (hour >= 12 && hour < 14) return r < 0.22 ? 0 : 1.05 + Math.random() * 0.5;
    if (hour >= 21 || hour < 5) return r < (where === 'night' ? 0.28 : 0.08) ? 0 : 0.85 + Math.random() * 0.45;
    return r < 0.12 ? 0 : 1.05 + Math.random() * 0.6;
  }

  // where he is on his pavement, and which way he faces
  #stand(w, snap, dt = 0) {
    const q = this.game.kerbs.walk(w.edge, w.dir, w.s, w.side, w.off, spot);
    if (snap) { w.x = q.x; w.z = q.z; w.y = w.edge.up ?? this.game.world.floorAt(q.x, q.z, null, -1e4); } else {
      // rounding a corner without a jump
      const k = Math.min(1, dt * 3.5);
      w.x += (q.x - w.x) * k;
      w.z += (q.z - w.z) * k;
    }
    w.yaw = w.speed ? Math.atan2(q.fx, q.fz) : w.yaw || Math.random() * 6.28;
  }

  #walk(dt, p, beat) {
    const g = this.game, crowd = g.crowd;
    this.mood = levels(p.x, p.z, g.clock);
    const real = crowd.peds.filter((q) => !q.brain && !q.post && !q.route), inside = g.sights?.ways();
    // a short path holds a few people, not a column of them
    this.fits = 0; this.there = 0; this.paths = inside?.length ? new Set(inside) : null;
    if (this.paths) { this.fits = inside.reduce((n, e) => n + e.len, 0) / 4.5; for (const w of this.walkers) if (this.paths.has(w.edge)) this.there++; for (const q of real) if (this.paths.has(q.edge)) this.there++; }
    const want = Math.round(Math.max(PEOPLE * this.mood.feet, Math.min(PEOPLE * (g.sights?.busy(g.clock) || 0), inside?.length ? this.fits / 0.65 : 1e9)) * settings.values.people);
    this.look = g.camera.getWorldDirection(this.eye ||= new THREE.Vector3());
    if (beat) {
      // someone in the flesh left behind goes back to being one of the crowd
      // with every body in use, they are given up sooner to those nearer
      const keep = real.length >= REAL_MOST - 4 ? REAL_R + 1 : REAL_R + 9;
      for (const ped of real) {
        const d = Math.hypot(ped.pos.x - p.x, ped.pos.z - p.z);
        if (d < keep || ped.keep || ped.ragdoll || ped.rising || ped.chat || ped.hostile || ped.state !== 'walk' || !ped.alive || ped.hp < 100 || !ped.edge) continue;
        const face = this.faces.indexOf(ped.person.name);
        if (face < 0 && d < 60) continue;
        this.walkers.push({ edge: ped.edge, s: ped.s, dir: ped.dir, side: ped.side, off: ped.off || 0, cross: ped.cross, plan: ped.plan, over: ped.over, face: face < 0 ? Math.floor(Math.random() * this.faces.length) : face,
          speed: ped.speed, step: 0, size: 1, hurry: 0, yaw: ped.yaw, x: ped.pos.x, y: ped.pos.y, z: ped.pos.z });
        crowd.remove(ped);
      }
    }
    // the street is made up to what the hour calls for
    const total = this.walkers.length + real.length;
    if (total < want) {
      const empty = total < want * 0.4;
      for (let i = 0; i < (empty ? 60 : 5) && this.walkers.length + real.length < want; i++) this.#spawn(p, 9);
    }
    // whoever he is pointing a gun down the street at has to be there to be hit
    const aiming = g.player.aiming;
    const reach = REAL_R + Math.min(25, (g.player.car?.speed || 0) * 1.3);
    let flesh = real.length, make = 4;
    // come to a landmark, the crowd of the street gives way to the crowd inside, little by little
    const own = beat && g.sights?.ways(); let there = 0;
    if (own?.length) for (const w of this.walkers) if (!w.edge.drive) there++;
    const yields = own?.length && there < this.walkers.length * 0.5;
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      const dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz);
      if (d > WALK_R + 12 || (beat && total > want + 20 && d > 60 && Math.random() < 0.15) || (yields && w.edge.drive && d > 38 && Math.random() < 0.12)) { this.walkers.splice(i, 1); continue; }
      if (w.speed) {
        const speed = w.hurry > 0 ? 3.8 : w.speed;
        w.hurry -= dt;
        w.step = (w.step + dt * speed * 5.6) % STEPS;
        if (w.cross) w.waits = !g.signals.walkOver(w, speed, dt);
        if (w.cross) {
          if (d < 70) w.y = w.edge.up ?? g.world.floorAt(w.x, w.z, null, -1e4);
        } else {
          w.waits = false;
          g.signals.advance(w, speed * dt);
          // the far ones need not be worked out every frame
          if (d < 70 || (i + this.stamp) % 4 === 0) this.#stand(w, false, d < 70 ? dt : dt * 4);
        }
      }
      const sighted = aiming && d < 90 && (dx * this.look.x + dz * this.look.z) / (d || 1) > 0.995;
      if (d < CLOSE || (make > 0 && (sighted || (d < reach && flesh < REAL_MOST)))) {
        this.promote(i);
        flesh++;
        make--;
      }
    }
  }

  #draw() {
    const pos = this.where.array, data = this.data.array;
    const n = Math.min(600, this.walkers.length);
    for (let i = 0; i < n; i++) {
      const w = this.walkers[i];
      pos[i * 3] = w.x;
      pos[i * 3 + 1] = w.y;
      pos[i * 3 + 2] = w.z;
      data[i * 4] = w.yaw;
      data[i * 4 + 1] = w.face * FRAMES * ANGLES;
      data[i * 4 + 2] = w.speed && !w.waits ? Math.floor(w.step) : STEPS;
      data[i * 4 + 3] = w.size;
    }
    // and whoever is in a train's windows
    let k = n;
    this.game.elevated?.riders.flats((x, y, z, yaw, face, size) => {
      if (k >= 600) return;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      data[k * 4] = yaw; data[k * 4 + 1] = face * FRAMES * ANGLES; data[k * 4 + 2] = STEPS; data[k * 4 + 3] = size;
      k++;
    });
    this.where.needsUpdate = this.data.needsUpdate = true;
    this.flat.geometry.instanceCount = k;
  }
}

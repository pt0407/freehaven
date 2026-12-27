// The rooms behind the doors. One is built when he walks in and thrown away when
// he leaves, from boxes and cylinders merged by finish, so a furnished room is
// only four draws.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { shell } from './shell.js';
import { BIG_ROOMS, BIG_SIZES, BIG_HEIGHTS, BIG_SHELL } from './bigrooms.js';

export const CEILING = 3.3;

function seeded(n) {
  let s = (n * 2654435761) % 2147483647 || 1;
  if (s < 0) s += 2147483647;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// boards, tiles or carpet, drawn once each
const FLOORS = {};
export function floorMap(kind) {
  if (FLOORS[kind]) return FLOORS[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const random = seeded(kind.length * 977);
  if (kind === 'boards') {
    for (let i = 0; i < 8; i++) {
      for (let y = -random() * 200; y < 256; y += 110 + random() * 90) {
        const v = 92 + random() * 45;
        g.fillStyle = `rgb(${v + 38},${v},${v - 34})`;
        g.fillRect(i * 32 + 1, y + 1, 30, 200);
      }
    }
  } else if (kind === 'checks' || kind === 'tiles') {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const v = kind === 'checks' ? ((i + j) % 2 ? 40 : 215) : 196 + random() * 18;
        g.fillStyle = `rgb(${v},${v},${v - 4})`;
        g.fillRect(i * 64 + 1, j * 64 + 1, 62, 62);
      }
    }
  } else {
    g.fillStyle = kind === 'rubber' ? '#2f3033' : '#6c6f78';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = `rgba(${random() < 0.5 ? '0,0,0' : '255,255,255'},0.08)`;
      g.fillRect(random() * 256, random() * 256, 2, 2);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return (FLOORS[kind] = map);
}

// One material for everything solid. What each part is made of rides along with
// it: grain down the length of anything wooden, weave on cloth, brushing on steel.
const WOOD = 1, CLOTH = 2, STEEL = 3, PLAIN = 0;
function solidMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 stuff;\nattribute vec3 grain;\nvarying vec4 vStuff;\nvarying vec3 vGrain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStuff = stuff; vGrain = grain;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vStuff; varying vec3 vGrain;
float fnHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fnNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fnHash(i), fnHash(i + vec2(1.0, 0.0)), f.x), mix(fnHash(i + vec2(0.0, 1.0)), fnHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fnBump = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
int what = int(vStuff.x + 0.5);
float seed = vStuff.w * 37.0, wear = fnNoise(vGrain.xy * 5.0 + seed) * 0.6 + fnNoise(vGrain.zy * 13.0 + seed) * 0.4;
// each pattern is let go before it gets finer than the picture can show
if (what == ${WOOD}) {
  vec2 q = vec2(vGrain.x, vGrain.y + vGrain.z * 1.3) + seed;
  float bend = fnNoise(q * vec2(1.1, 5.0)) * 0.16, fine = clamp(1.3 - fwidth(q.y) * 90.0, 0.0, 1.0);
  float ring = 0.5 + 0.5 * sin((q.y + bend) * 105.0), pores = fnNoise(q * vec2(9.0, 330.0));
  float figure = fnNoise((q + bend) * vec2(1.6, 17.0));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.74, 0.68), (figure * 0.75 + ring * 0.25 * fine) * 0.85) * (1.0 - 0.22 * fine * smoothstep(0.62, 0.9, pores)) * 1.12;
  fnBump = (pores * 0.4 + ring * 0.25) * fine * 0.00016;
} else if (what == ${CLOTH}) {
  vec2 q = vGrain.xy + vGrain.zx * vec2(0.71, 0.93);
  float fine = clamp(1.4 - max(fwidth(q.x), fwidth(q.y)) * 420.0, 0.0, 1.0);
  float over = sin(q.x * 1250.0) * sin(q.y * 1250.0);
  diffuseColor.rgb *= 0.92 + 0.16 * wear + fine * over * 0.10;
  fnBump = over * fine * 0.00022 + fnNoise(q * 22.0) * 0.0006;
} else if (what == ${STEEL}) {
  float lines = fnNoise(vec2(vGrain.x * 3.0, (vGrain.y + vGrain.z) * 420.0) + seed);
  diffuseColor.rgb *= 0.95 + 0.08 * lines * clamp(1.3 - fwidth(vGrain.y) * 160.0, 0.0, 1.0);
} else diffuseColor.rgb *= 0.965 + 0.06 * wear;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
if (vStuff.y > 0.0) roughnessFactor = clamp(vStuff.y * (0.82 + 0.36 * wear), 0.05, 1.0);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vStuff.y > 0.0) metalnessFactor = vStuff.z;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (fnBump != 0.0) {
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
  float det = dot(px, r1);
  vec3 lean = sign(det) * (dFdx(fnBump) * r1 + dFdy(fnBump) * r2);
  normal = normalize(abs(det) * normal - lean);
}`);
  };
  m.customProgramCacheKey = () => 'room-solid';
  return m;
}

let FINISH = null;
export const finishes = () => {
  if (!FINISH) {
    const solid = solidMaterial();
    FINISH = { matte: solid, shine: solid, glow: new THREE.MeshBasicMaterial({ vertexColors: true }) };
  }
  return FINISH;
};

// a box with its edges eased: the faces keep their own light and the narrow
// strips between them turn from one to the next, as if rounded over
export function eased(w, h, d, ease = 0.012) {
  const e = Math.min(ease, w * 0.3, h * 0.3, d * 0.3), x = w / 2, y = h / 2, z = d / 2;
  const pos = [], nor = [], at = {}, index = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [1, -1]) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const p = [0, 0, 0], n = [0, 0, 0], big = [x, y, z], u = (axis + 1) % 3, v = (axis + 2) % 3;
    n[axis] = s; p[axis] = s * big[axis]; p[u] = a * (big[u] - e); p[v] = b * (big[v] - e);
    const sign = [0, 0, 0];
    sign[axis] = s; sign[u] = a; sign[v] = b;
    at[`${axis}${sign.join()}`] = pos.length / 3;
    pos.push(...p); nor.push(...n);
  }
  const id = (axis, sx, sy, sz) => at[`${axis}${[sx, sy, sz].join()}`];
  const tri = (a, b, c) => {
    // wound to face outward, whichever way round they came
    const A = pos.slice(a * 3, a * 3 + 3), B = pos.slice(b * 3, b * 3 + 3), C = pos.slice(c * 3, c * 3 + 3);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const out = (uy * vz - uz * vy) * (A[0] + B[0] + C[0]) + (uz * vx - ux * vz) * (A[1] + B[1] + C[1]) + (ux * vy - uy * vx) * (A[2] + B[2] + C[2]);
    if (out >= 0) index.push(a, b, c); else index.push(a, c, b);
  };
  const quad = (a, b, c, d2) => { tri(a, b, c); tri(b, d2, c); };
  for (const s of [1, -1]) {
    quad(id(0, s, -1, -1), id(0, s, 1, -1), id(0, s, -1, 1), id(0, s, 1, 1));
    quad(id(1, -1, s, -1), id(1, 1, s, -1), id(1, -1, s, 1), id(1, 1, s, 1));
    quad(id(2, -1, -1, s), id(2, 1, -1, s), id(2, -1, 1, s), id(2, 1, 1, s));
    for (const t of [1, -1]) {
      quad(id(0, s, t, -1), id(0, s, t, 1), id(1, s, t, -1), id(1, s, t, 1));
      quad(id(1, -1, s, t), id(1, 1, s, t), id(2, -1, s, t), id(2, 1, s, t));
      quad(id(0, s, -1, t), id(0, s, 1, t), id(2, s, -1, t), id(2, s, 1, t));
      for (const r of [1, -1]) tri(id(0, s, t, r), id(1, s, t, r), id(2, s, t, r));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

const hsl = {};
// what a part is made of, told from its colour and how it was asked for
function make(finish, c) {
  c.getHSL(hsl);
  if (finish === 'wood') return [WOOD, 0.52, 0];
  if (finish === 'cloth') return [CLOTH, 0.95, 0];
  if (finish === 'shine') {
    if (hsl.s > 0.24) return hsl.h > 0.09 && hsl.h < 0.16 && hsl.l > 0.2 ? [STEEL, 0.28, 0.95] : [PLAIN, 0.22, 0];    // brass, or gloss paint
    if (hsl.l > 0.62) return [PLAIN, 0.2, 0];            // enamel
    if (hsl.l < 0.045) return [PLAIN, 0.34, 0];          // black plastic
    return [STEEL, 0.32, 0.92];
  }
  if (hsl.h > 0.035 && hsl.h < 0.13 && hsl.s > 0.28 && hsl.l > 0.02 && hsl.l < 0.42) return [WOOD, 0.55, 0];
  return [PLAIN, 0.74, 0];
}

const colour = new THREE.Color();

// the drawing board: x across (0 in the middle), z in from the door, y up
export class Plan {
  constructor(cx, cz, w, d, seed) {
    Object.assign(this, { cx, cz, w, d, random: seeded(seed) });
    this.lists = { matte: [], shine: [], glow: [] };
    this.walls = [];          // collision: five numbers each
    this.seats = [];          // { x, z, yaw, height }
    this.stands = [];         // { x, z, yaw, clips, who }
    this.spots = [];          // { x, z, kind, label }
    this.labels = [];         // lettering: see label()
    this.decks = [];          // floors above the floor, as a stage
    this.parts = [];          // the space each part takes up and its colour, for the light: roomlight.js
    this.windows = [];        // { x, y, w, h, far }
  }

  pick(list) { return list[Math.floor(this.random() * list.length)]; }

  add(geometry, color, x, y, z, yaw = 0, finish = 'matte') {
    const g = geometry, n = g.attributes.position.count;
    for (const name in g.attributes) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (!g.index) g.setIndex([...Array(n).keys()]);
    colour.set(color);
    const [kind, rough, metal] = make(finish, colour), list = finish === 'glow' ? 'glow' : finish === 'shine' ? 'shine' : 'matte';
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colour.toArray(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (list !== 'glow') {
      // where each corner is in the part itself, the longest way first: the grain runs along it
      g.computeBoundingBox();
      const size = g.boundingBox.getSize(new THREE.Vector3()), p = g.attributes.position;
      const long = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2, own = new Float32Array(n * 3), what = new Float32Array(n * 4), seed = this.random ? (this.odd = ((this.odd || 0) * 1.37 + 0.618) % 1) : 0;
      for (let i = 0; i < n; i++) {
        own[i * 3] = p.getComponent(i, long); own[i * 3 + 1] = p.getComponent(i, (long + 1) % 3); own[i * 3 + 2] = p.getComponent(i, (long + 2) % 3);
        what[i * 4] = kind; what[i * 4 + 1] = rough; what[i * 4 + 2] = metal; what[i * 4 + 3] = seed;
      }
      g.setAttribute('grain', new THREE.BufferAttribute(own, 3));
      g.setAttribute('stuff', new THREE.BufferAttribute(what, 4));
    }
    if (yaw) g.rotateY(yaw);
    g.translate(this.cx + x, y, this.cz + z);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    this.parts.push([min.x, min.y, min.z, max.x, max.y, max.z, colour.r, colour.g, colour.b, finish === 'glow' ? 1 : 0]);
    this.lists[list].push(g);
  }

  // a box standing on height y
  box(w, h, d, color, x, y, z, yaw = 0, finish = 'matte') {
    this.add(finish === 'glow' ? new THREE.BoxGeometry(w, h, d) : eased(w, h, d), color, x, y + h / 2, z, yaw, finish);
  }

  rod(r, h, color, x, y, z, finish = 'matte', sides = 10) {
    if (r > 0.02) sides = Math.max(sides, r > 0.12 ? 28 : 18);
    this.add(new THREE.CylinderGeometry(r, r, h, sides), color, x, y + h / 2, z, 0, finish);
  }

  ball(r, color, x, y, z, finish = 'matte') {
    this.add(new THREE.SphereGeometry(r, 16, 11), color, x, y, z, 0, finish);
  }

  // something not to be walked through
  solid(x, z, w, d, top) {
    const x0 = this.cx + x - w / 2, x1 = this.cx + x + w / 2, z0 = this.cz + z - d / 2, z1 = this.cz + z + d / 2;
    this.walls.push(x0, z0, x1, z0, top, x1, z0, x1, z1, top, x1, z1, x0, z1, top, x0, z1, x0, z0, top);
  }

  block(w, h, d, color, x, z, finish = 'matte') {
    this.box(w, h, d, color, x, 0, z, 0, finish);
    this.solid(x, z, w, d, h);
  }

  spot(kind, x, z, label) { this.spots.push({ kind, x: this.cx + x, z: this.cz + z, label }); }

  stand(x, z, yaw, clips, who = null) { this.stands.push({ x: this.cx + x, z: this.cz + z, yaw, clips, who }); }

  seat(x, z, yaw, height = 0.48) { this.seats.push({ x: this.cx + x, z: this.cz + z, yaw, height }); }

  // ---- furniture ----

  table(x, z, w = 1.4, d = 0.8, color = 0x8a5a34, h = 0.74) {
    this.box(w, 0.05, d, color, x, h, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(0.06, h, 0.06, 0x3a3a3c, x + sx * (w / 2 - 0.08), 0, z + sz * (d / 2 - 0.08), 0, 'shine');
    this.solid(x, z, w, d, h);
  }

  // facing `yaw`: 0 looks away from the door
  chair(x, z, yaw, color = 0x3d4a5c) {
    const back = { x: -Math.sin(yaw) * 0.22, z: -Math.cos(yaw) * 0.22 };
    this.box(0.46, 0.065, 0.46, color, x, 0.42, z, yaw, 'cloth');
    this.box(0.46, 0.5, 0.05, color, x + back.x, 0.46, z + back.z, yaw, 'cloth');
    this.rod(0.03, 0.42, 0x2a2a2c, x, 0, z, 'shine', 6);
    this.box(0.42, 0.04, 0.42, 0x2a2a2c, x, 0, z, yaw, 'shine');
  }

  plant(x, z, big = 1) {
    const pot = new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.13, 0.02], [0.17, 0.3], [0.185, 0.3], [0.185, 0.34], [0.16, 0.34], [0.155, 0.3], [0, 0.29]].map(([r, y]) => new THREE.Vector2(r * big, y * big)), 26);
    this.add(pot, this.pick([0x9a4f32, 0xd8d3c8, 0x3a3f45]), x, 0, z, 0, 'shine');
    this.rod(0.15 * big, 0.01, 0x2a1d14, x, 0.29 * big, z);
    // long blades arching out, or broad leaves on stalks
    const tall = this.random() < 0.5, many = tall ? 17 : 22;
    for (let i = 0; i < many; i++) {
      const a = i * 2.4 + this.random(), len = (tall ? 0.6 + this.random() * 0.55 : 0.34 + this.random() * 0.2) * big, wide = (tall ? 0.034 : 0.085) * big;
      const lift = tall ? 0.95 + this.random() * 0.5 : 0.35 + this.random() * 0.4, from = tall ? 0.3 * big : (0.35 + (i / many) * 0.62) * big, pos = [], index = [];
      const rows = 6;
      for (let k = 0; k <= rows; k++) {
        const t = k / rows, out = len * t * Math.cos(lift * (1 - t * 0.9)), up = len * (Math.sin(lift) * t - (tall ? 0.62 : 0.8) * t * t * Math.sin(lift) * 0.8);
        const half = wide * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.05)) ** (tall ? 0.6 : 0.8);
        for (const s of [-1, 0, 1]) pos.push(out, up + Math.abs(s) * half * 0.35, s * half);
        if (k < rows) for (const c of [0, 1]) { const q = k * 3 + c; index.push(q, q + 1, q + 3, q + 1, q + 4, q + 3, q, q + 3, q + 1, q + 1, q + 3, q + 4); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index.slice());
      // both faces take the light from above
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, j) => (j % 3 === 1 ? 0.94 : j % 3 === 0 ? 0.34 : 0)), 3));
      this.add(g, this.pick(tall ? [0x2c5a30, 0x3a6b38, 0x4a7a42] : [0x23552a, 0x2f6b34, 0x3c8040]), x, from, z, a, 'shine');
      if (!tall) this.rod(0.006 * big, from, 0x3a5a2c, x, 0, z, 'matte', 5);
    }
    this.solid(x, z, 0.4 * big, 0.4 * big, 1);
  }

  // shelves along x, filled with goods on both faces
  shelves(x, z, length, goods, height = 1.7, both = true) {
    this.box(length, height, 0.06, 0xd9d6cf, x, 0, z);
    for (const side of both ? [-1, 1] : [1]) {
      for (let level = 0; level < 4; level++) {
        const y = 0.12 + level * (height - 0.3) / 3.4;
        this.box(length, 0.03, 0.34, 0xbfbcb4, x, y, z + side * 0.2);
        for (let at = -length / 2 + 0.08; at < length / 2 - 0.08;) {
          const w = 0.08 + this.random() * 0.14, h = 0.13 + this.random() * 0.2;
          if (this.random() < 0.9) this.box(w * 0.92, h, 0.2, this.pick(goods), x + at + w / 2, y + 0.03, z + side * 0.24);
          at += w + 0.012;
        }
      }
    }
    this.solid(x, z, length, both ? 0.76 : 0.42, height);
  }

  counter(x, z, w, color = 0x6a4a34) {
    this.block(w, 1.02, 0.62, color, x, z);
    this.box(w + 0.08, 0.05, 0.7, 0xd8d5cd, x, 1.02, z, 0, 'shine');
  }

  register(x, z) {
    this.box(0.34, 0.12, 0.34, 0x222428, x, 1.07, z, 0, 'shine');
    this.box(0.3, 0.2, 0.03, 0x1a1c20, x, 1.19, z + 0.08, 0, 'shine');
    this.box(0.26, 0.16, 0.005, 0x6fd0ff, x, 1.21, z + 0.1, 0, 'glow');
  }

  screen(x, y, z, w, h, yaw = 0, color = 0x5aa7e0) {
    this.box(w, h, 0.04, 0x141518, x, y, z, yaw, 'shine');
    this.box(w - 0.05, h - 0.05, 0.005, color, x - Math.sin(yaw) * 0.024, y + 0.025, z - Math.cos(yaw) * 0.024, yaw, 'glow');
  }

  picture(x, y, z, yaw, w = 0.7, h = 0.5) {
    this.box(w, h, 0.03, 0x2b211a, x, y, z, yaw);
    const off = (k, out) => [x - Math.sin(yaw) * out + Math.cos(yaw) * k, z - Math.cos(yaw) * out - Math.sin(yaw) * k];
    for (let i = 0; i < 4; i++) {
      const [px, pz] = off((this.random() - 0.5) * w * 0.5, 0.018 + i * 0.001);
      this.box(w * (0.2 + this.random() * 0.45), h * (0.15 + this.random() * 0.4), 0.004, this.pick([0xd9a05b, 0x4f7f9f, 0xc65b4a, 0xe8e1d0, 0x5f7a4a]),
        px, y + h * (0.08 + this.random() * 0.4), pz, yaw);
    }
  }

  // words on a board, looking the way `yaw` does; all of a room's share one sheet
  label(text, ink, back, x, y, z, yaw, w, h) { this.labels.push({ text, ink, back, x: this.cx + x, y, z: this.cz + z, yaw, w, h }); }

  // a sign on the far wall, in blocks of light
  banner(y, z, w, color) { this.box(w, 0.36, 0.04, color, 0, y, z, 0, 'glow'); }
}

// ---- the rooms ----

const GOODS = [0xc8452f, 0xe3a233, 0x3f7cc0, 0x4f9a53, 0xe9e4d8, 0x8a4f9e, 0xd96c8c, 0x2f8f8a];

const ROOMS = {
  home(p) {
    const { w, d } = p;
    const sofa = p.pick([0x7a3b32, 0x35506b, 0x55604a, 0x6b6660]);
    const wood = p.pick([0x8a5a34, 0x5b3a26, 0xb08a5a]);
    // bedroom corner
    p.block(1.7, 0.42, 2.1, wood, -w / 2 + 1.05, d - 1.25);
    p.box(1.62, 0.18, 2.0, 0xeeeae0, -w / 2 + 1.05, 0.42, d - 1.25, 0, 'cloth');
    p.box(1.64, 0.08, 1.35, p.pick([0x3c5a7a, 0x7a4a4a, 0x4a6a55]), -w / 2 + 1.05, 0.56, d - 1.6, 0, 'cloth');
    p.box(0.6, 0.12, 0.36, 0xf4f1ea, -w / 2 + 0.7, 0.58, d - 0.5, 0, 'cloth');
    p.box(0.6, 0.12, 0.36, 0xf4f1ea, -w / 2 + 1.4, 0.58, d - 0.5, 0, 'cloth');
    p.block(0.45, 0.5, 0.42, wood, -w / 2 + 2.2, d - 0.4);
    p.rod(0.02, 0.3, 0x55585c, -w / 2 + 2.2, 0.5, d - 0.4, 'shine', 6);
    p.rod(0.13, 0.2, 0xffd9a0, -w / 2 + 2.2, 0.8, d - 0.4, 'glow');
    p.spot('bed', -w / 2 + 2.3, d - 1.5, 'Bed');
    // somewhere to sit
    p.box(3.0, 0.012, 2.2, p.pick([0x8f4438, 0x3b5c70, 0xb3a187]), w / 2 - 1.9, 0, 2.6, 0, 'cloth');
    p.block(0.85, 0.3, 2.1, sofa, w / 2 - 0.55, 2.6, 'cloth');
    for (const s of [-0.48, 0.48]) p.box(0.66, 0.15, 0.94, sofa, w / 2 - 0.64, 0.3, 2.6 + s, 0, 'cloth');
    p.box(0.22, 0.45, 2.1, sofa, w / 2 - 0.23, 0.42, 2.6, 0, 'cloth');
    for (const end of [-1.02, 1.02]) p.box(0.85, 0.24, 0.18, sofa, w / 2 - 0.55, 0.38, 2.6 + end, 0, 'cloth');
    p.table(w / 2 - 1.8, 2.6, 0.55, 1.1, wood, 0.4);
    p.block(0.45, 0.45, 1.8, wood, w / 2 - 3.6, 2.6);
    p.screen(w / 2 - 3.6, 0.55, 2.6, 1.25, 0.72, -Math.PI / 2);
    // kitchen along the back
    for (let i = 0; i < 4; i++) {
      p.block(0.68, 0.9, 0.62, 0xe6e2d8, w / 2 - 0.45 - i * 0.7, d - 0.36);
      p.box(0.7, 0.05, 0.66, 0x3a3c40, w / 2 - 0.45 - i * 0.7, 0.9, d - 0.36, 0, 'shine');
      p.box(0.68, 0.7, 0.36, 0xd8d3c8, w / 2 - 0.45 - i * 0.7, 1.55, d - 0.22);
    }
    p.box(0.5, 0.02, 0.45, 0x17181a, w / 2 - 1.15, 0.95, d - 0.36, 0, 'shine');
    p.solid(w / 2 - 3.35, d - 0.4, 0.75, 0.7, 1.9);      // the fridge itself opens: home.js
    p.spot('fridge', w / 2 - 3.35, d - 1.3, 'Fridge');
    // a table to eat at, and something to read
    p.table(0.2, d - 2.1, 1.1, 0.8, wood);
    p.chair(0.2, d - 2.75, 0, sofa);
    p.chair(0.2, d - 1.45, Math.PI, sofa);
    p.shelves(-w / 2 + 0.24, 2.2, 0.1, GOODS, 1.9, false);
    for (let k = 0; k < 4; k++) {
      p.box(0.32, 0.03, 1.5, wood, -w / 2 + 0.2, 0.3 + k * 0.48, 2.2);
      for (let at = -0.7; at < 0.68; at += 0.07) if (p.random() < 0.8) p.box(0.2, 0.22 + p.random() * 0.12, 0.055, p.pick(GOODS), -w / 2 + 0.2, 0.33 + k * 0.48, 2.2 + at);
    }
    p.solid(-w / 2 + 0.2, 2.2, 0.34, 1.5, 1.9);
    p.plant(w / 2 - 0.5, 0.6);
    p.picture(-w / 2 + 0.03, 1.5, d - 3.3, -Math.PI / 2);
    p.picture(w / 2 - 0.03, 1.5, 2.6, Math.PI / 2, 1.1, 0.7);
  },

  grocery(p) {
    const { w, d } = p;
    for (const z of [3.6, 5.8, 8]) for (const x of [-w / 2 + 2.6, w / 2 - 2.6]) p.shelves(x, z, 3.2, GOODS);
    // cold cases along the back
    for (let x = -w / 2 + 0.7; x < w / 2 - 0.5; x += 1.15) {
      p.block(1.1, 2.1, 0.5, 0xdfe4e8, x, d - 0.28, 'shine');
      p.box(0.96, 1.7, 0.01, 0xbfe6ff, x, 0.25, d - 0.54, 0, 'glow');
      for (let k = 0; k < 4; k++) for (let b = -0.38; b < 0.4; b += 0.13) p.rod(0.045, 0.22, p.pick(GOODS), x + b, 0.3 + k * 0.42, d - 0.6);
    }
    // fruit and greens by the door
    for (const [x, c] of [[-w / 2 + 1.1, 0xd9481f], [-w / 2 + 2.4, 0x7cae3a], [w / 2 - 2.4, 0xf0b31c]]) {
      p.block(1.1, 0.72, 0.8, 0x7a5230, x, 1.5);
      for (let i = 0; i < 46; i++) p.ball(0.07, c, x + (p.random() - 0.5) * 0.95, 0.76 + p.random() * 0.07, 1.5 + (p.random() - 0.5) * 0.66);
    }
    p.counter(w / 2 - 1.3, 1.9, 1.9);
    p.register(w / 2 - 1.3, 1.9);
    p.stand(w / 2 - 1.3, 2.6, Math.PI, ['waiting', 'listen', 'look_around']);
    p.spot('till', w / 2 - 1.3, 1.1, 'Checkout');
    p.stand(0, 4.7, Math.PI / 2, ['waiting', 'look_around', 'phone'], 'any');
    p.stand(-1.2, 6.9, -Math.PI / 2, ['look_around', 'waiting'], 'any');
    p.banner(2.55, d - 0.05, 5, 0x4ade80);
  },

  diner(p) {
    const { w, d } = p;
    // booths down one side
    for (let z = 2; z < d - 2.2; z += 2.1) {
      for (const [dz, yaw] of [[-0.62, 0], [0.62, Math.PI]]) {
        p.block(1.3, 0.45, 0.42, 0xa8322c, -w / 2 + 0.75, z + dz);
        p.box(1.3, 0.62, 0.12, 0xa8322c, -w / 2 + 0.75, 0.45, z + dz + (yaw ? 0.2 : -0.2));
        if (p.random() < 0.55) p.seat(-w / 2 + 0.75, z + dz, yaw, 0.46);
      }
      p.table(-w / 2 + 0.75, z, 1.2, 0.62, 0xe6e0d2);
      p.rod(0.04, 0.09, 0xf2f2f2, -w / 2 + 0.6, 0.79, z);
      p.rod(0.025, 0.14, 0xc8342a, -w / 2 + 0.9, 0.79, z);
    }
    p.counter(w / 2 - 1.9, d / 2, 0.01);
    for (let z = 1.8; z < d - 1.8; z += 0.62) {
      p.block(0.55, 1.02, 0.63, 0x8c9096, w / 2 - 1.9, z, 'shine');
      p.box(0.66, 0.05, 0.66, 0xe6e0d2, w / 2 - 1.9, 1.02, z, 0, 'shine');
      p.rod(0.17, 0.08, 0xa8322c, w / 2 - 2.55, 0.68, z);
      p.rod(0.03, 0.68, 0xc9ccd1, w / 2 - 2.55, 0, z, 'shine', 6);
    }
    p.block(0.6, 0.9, 4.2, 0xc9ccd1, w / 2 - 0.34, d / 2, 'shine');
    p.box(0.34, 0.4, 0.4, 0x222428, w / 2 - 0.36, 0.9, d / 2 - 1.3, 0, 'shine');
    p.box(0.5, 0.06, 1.2, 0x2a2b2e, w / 2 - 0.36, 0.9, d / 2 + 0.6, 0, 'shine');
    p.stand(w / 2 - 1.15, d / 2 - 0.6, -Math.PI / 2, ['waiting', 'listen', 'work_table']);
    p.stand(w / 2 - 1.15, d / 2 + 1.4, -Math.PI / 2, ['work_table', 'look_around']);
    p.spot('till', w / 2 - 2.9, d / 2 - 0.6, 'Counter');
    p.banner(2.5, d - 0.05, 3.4, 0xff8a5a);
  },

  college(p) {
    const { w, d } = p;
    p.box(w * 0.62, 1.3, 0.05, 0x1f4d3a, 0, 0.95, d - 0.06);
    p.box(w * 0.64, 0.05, 0.12, 0xb9bec4, 0, 0.92, d - 0.1, 0, 'shine');
    for (let i = 0; i < 26; i++) p.box(0.1 + p.random() * 0.5, 0.025, 0.004, 0xdfe8e2, -w * 0.27 + p.random() * w * 0.5, 1.2 + Math.floor(p.random() * 6) * 0.16, d - 0.092, 0, 'glow');
    p.table(1.6, d - 1.5, 1.5, 0.7, 0x5b3a26, 0.76);
    p.screen(1.3, 0.8, d - 1.45, 0.45, 0.3);
    p.stand(-0.4, d - 1.1, Math.PI, ['talk', 'explain', 'documents', 'listen']);
    for (let row = 0; row < 4; row++) {
      for (const x of [-3.2, -1.9, -0.6, 0.6, 1.9, 3.2]) {
        const z = 2.3 + row * 1.45;
        p.table(x, z + 0.38, 0.75, 0.45, 0xb08a5a, 0.72);
        p.chair(x, z - 0.12, 0);
        if (p.random() < 0.5 && !(row === 0 && x === -0.6)) p.seat(x, z - 0.12, 0, 0.45);
        if (p.random() < 0.6) p.box(0.22, 0.02, 0.3, p.pick(GOODS), x, 0.77, z + 0.34);
      }
    }
    p.spot('desk', -0.6, 1.4, 'Your desk');
    p.shelves(-w / 2 + 0.24, d / 2, 0.1, GOODS, 2, false);
    p.picture(-w / 2 + 0.03, 1.6, d / 2, -Math.PI / 2, 1.2, 0.8);
    p.picture(w / 2 - 0.03, 1.6, d / 2 - 2, Math.PI / 2, 1.2, 0.8);
    p.picture(w / 2 - 0.03, 1.6, d / 2 + 2, Math.PI / 2, 1.2, 0.8);
  },

  office(p) {
    const { w, d } = p;
    for (const z of [3, 5.4]) {
      for (const x of [-3.2, -1.2, 1.2, 3.2]) {
        p.table(x, z, 1.5, 0.75, 0xd6d0c4);
        p.screen(x, 0.85, z + 0.18, 0.55, 0.34);
        p.box(0.42, 0.02, 0.15, 0x222428, x, 0.79, z - 0.12);
        p.chair(x, z - 0.68, 0);
        if (p.random() < 0.55) p.seat(x, z - 0.68, 0, 0.45);
        p.box(0.05, 0.5, 0.75, 0x6f7f90, x + 0.8, 0.77, z);
      }
    }
    p.table(0, d - 1.7, 3, 1.1, 0x5b3a26);
    for (const x of [-1, 0, 1]) { p.chair(x, d - 0.85, Math.PI); p.chair(x, d - 2.55, 0); }
    p.block(0.4, 1.1, 0.4, 0xe8edf2, w / 2 - 0.4, 1.4);
    p.rod(0.15, 0.34, 0x8fd0f0, w / 2 - 0.4, 1.1, 1.4, 'shine');
    p.plant(-w / 2 + 0.5, 0.7, 1.4);
    p.plant(w / 2 - 0.5, d - 0.6, 1.4);
    p.screen(0, 1.3, d - 0.06, 1.8, 1, 0, 0x3f6f9a);
    p.stand(2.4, d - 2.3, -Math.PI / 2, ['talk', 'documents', 'listen']);
    p.spot('work', 1.2, 1.5, 'Your desk');
  },

  clinic(p) {
    const { w, d } = p;
    p.counter(-w / 2 + 1.6, 2.4, 2.2, 0x9fb8c8);
    p.register(-w / 2 + 1.6, 2.4);
    p.stand(-w / 2 + 1.6, 3.1, Math.PI, ['documents', 'listen', 'waiting'], 'medical_female_01');
    p.spot('till', -w / 2 + 1.6, 1.6, 'Reception');
    for (let x = w / 2 - 0.5; x > 0.8; x -= 0.62) { p.chair(x, 1.1, 0, 0x3f7cc0); if (p.random() < 0.4) p.seat(x, 1.1, 0, 0.45); }
    for (const x of [-w / 2 + 1.3, 0, w / 2 - 1.3]) {
      p.block(0.95, 0.55, 2, 0xc9ccd1, x, d - 1.2, 'shine');
      p.box(0.9, 0.12, 1.95, 0xf4f6f8, x, 0.55, d - 1.2);
      p.box(0.6, 0.1, 0.35, 0xffffff, x, 0.67, d - 0.45);
      p.box(0.04, 1.5, 1.7, 0x8fc7c0, x + 0.85, 0.35, d - 1.3);
      p.screen(x - 0.55, 1.15, d - 0.2, 0.34, 0.26, 0, 0x4ade80);
      p.rod(0.015, 1.7, 0xc9ccd1, x - 0.6, 0, d - 0.9, 'shine', 6);
    }
    p.stand(1.3, d - 2.6, 0, ['waiting', 'documents'], 'medical_female_01');
    p.box(0.7, 0.2, 0.04, 0xe23b3b, 0, 2.3, d - 0.05, 0, 'glow');
    p.box(0.2, 0.7, 0.04, 0xe23b3b, 0, 2.05, d - 0.052, 0, 'glow');
  },

  gym(p) {
    const { w, d } = p;
    for (const x of [-3, -1.4, 0.2]) {
      p.block(0.75, 0.22, 1.8, 0x26282b, x, d - 1.4);
      for (const sx of [-0.33, 0.33]) p.box(0.05, 1.0, 0.05, 0x8c9096, x + sx, 0.22, d - 0.6, 0, 'shine');
      p.screen(x, 1.2, d - 0.6, 0.55, 0.26, 0, 0x4ade80);
    }
    p.box(w * 0.4, 1.9, 0.02, 0x9fc4d8, w / 4, 0.25, d - 0.03, 0, 'shine');
    for (const z of [2.6, 4.6]) {
      p.block(0.42, 0.45, 1.2, 0x8a1f1f, w / 2 - 1.6, z);
      for (const sx of [-0.55, 0.55]) p.rod(0.03, 1.1, 0x8c9096, w / 2 - 1.6 + sx, 0, z + 0.45, 'shine', 6);
      p.box(1.9, 0.035, 0.035, 0xc9ccd1, w / 2 - 1.6, 1.08, z + 0.45, 0, 'shine');
      for (const sx of [-0.82, 0.82]) p.box(0.09, 0.42, 0.42, 0x17181a, w / 2 - 1.6 + sx, 0.88, z + 0.45, 0, 'shine');
    }
    for (let k = 0; k < 2; k++) {
      p.block(0.5, 0.05, 3, 0x3a3c40, -w / 2 + 0.4, 3.4);
      for (let z = 2.1; z < 4.8; z += 0.34) {
        p.ball(0.09 + k * 0.01, 0x222428, -w / 2 + 0.25, 0.55 + k * 0.4, z, 'shine');
        p.ball(0.09 + k * 0.01, 0x222428, -w / 2 + 0.55, 0.55 + k * 0.4, z, 'shine');
      }
      p.box(0.5, 0.04, 3, 0x55585c, -w / 2 + 0.4, 0.44 + k * 0.4, 3.4, 0, 'shine');
    }
    p.stand(-1, 3.4, Math.PI / 2, ['waiting', 'look_around', 'scratch_head'], 'any');
    p.stand(1.6, 5.4, Math.PI, ['talk', 'waiting', 'drink'], 'any');
    p.spot('train', 0, 2.2, 'Training floor');
  },

  laundry(p) {
    const { w, d } = p;
    for (let x = -w / 2 + 0.55; x < w / 2 - 0.3; x += 0.82) {
      for (const [z, face] of [[d - 0.42, -1], [3.7, -1]]) {
        if (z < d - 1 && Math.abs(x) > w / 2 - 2) continue;
        p.block(0.76, 0.95, 0.66, 0xe9ecef, x, z, 'shine');
        p.add(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 16).rotateX(Math.PI / 2), 0x3a5568, x, 0.48, z + face * 0.35, 0, 'shine');
        p.add(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 16).rotateX(Math.PI / 2), p.pick([0x6fa8c8, 0x9a6f8f, 0xb9a06a]), x, 0.48, z + face * 0.355);
        p.box(0.5, 0.08, 0.02, 0x4ade80, x, 0.83, z + face * 0.34, 0, 'glow');
      }
    }
    for (const x of [-1.2, -0.55, 0.1]) { p.chair(x, 1.0, 0, 0xd9812e); if (p.random() < 0.4) p.seat(x, 1.0, 0, 0.45); }
    p.table(w / 2 - 1.1, 1.8, 1.4, 0.7, 0xd9d4c8, 0.85);
    for (let i = 0; i < 4; i++) p.box(0.34, 0.07, 0.28, p.pick(GOODS), w / 2 - 1.5 + i * 0.28, 0.9 + (i % 2) * 0.07, 1.8);
    p.stand(w / 2 - 1.1, 2.5, Math.PI, ['work_table', 'waiting', 'phone'], 'any');
    p.spot('till', w / 2 - 2.4, 1.9, 'Washers');
    p.banner(2.5, d - 0.05, 3, 0x38bdf8);
  },

  barber(p) {
    const { w, d } = p;
    for (const [i, z] of [1.9, 3.5, 5.1].entries()) {
      p.box(0.04, 1.2, 1.0, 0xaed4e6, -w / 2 + 0.03, 1.0, z, 0, 'shine');
      p.block(0.34, 0.85, 1.1, 0x4a3426, -w / 2 + 0.2, z);
      for (let k = 0; k < 4; k++) p.rod(0.035, 0.16, p.pick(GOODS), -w / 2 + 0.22, 0.85, z - 0.35 + k * 0.22);
      p.rod(0.26, 0.08, 0xc9ccd1, -w / 2 + 1.25, 0, z, 'shine', 14);
      p.rod(0.06, 0.45, 0xc9ccd1, -w / 2 + 1.25, 0.08, z, 'shine');
      p.block(0.56, 0.14, 0.56, 0x8a1f1f, -w / 2 + 1.25, z);
      p.box(0.56, 0.14, 0.56, 0x8a1f1f, -w / 2 + 1.25, 0.5, z);
      p.box(0.14, 0.62, 0.56, 0x8a1f1f, -w / 2 + 1.58, 0.6, z);
      if (i < 2) p.stand(-w / 2 + 0.85, z + 0.1, Math.PI / 2, ['work_table', 'talk', 'listen'], 'any');
    }
    for (const z of [2, 2.62, 3.24]) { p.chair(w / 2 - 0.45, z, -Math.PI / 2, 0x55604a); if (p.random() < 0.5) p.seat(w / 2 - 0.45, z, -Math.PI / 2, 0.45); }
    p.plant(w / 2 - 0.5, d - 0.6, 1.2);
    p.picture(w / 2 - 0.03, 1.6, 4.6, Math.PI / 2, 0.9, 0.7);
    p.spot('till', 0.2, d - 2, 'Barber chair');
    p.banner(2.5, d - 0.05, 2.6, 0xf87171);
  },

  rental(p) {
    const { w, d } = p;
    p.table(0, d - 2, 1.8, 0.85, 0x5b3a26);
    p.screen(0.5, 0.82, d - 1.85, 0.5, 0.32);
    p.chair(0, d - 1.2, Math.PI);
    p.chair(-0.45, d - 2.8, 0);
    p.chair(0.45, d - 2.8, 0);
    p.stand(0, d - 1.2, Math.PI, ['documents', 'listen', 'talk']);
    p.spot('till', 0, d - 3.4, 'Rental desk');
    for (let i = 0; i < 4; i++) {
      p.picture(-w / 2 + 0.03, 1.3, 1.4 + i * 1.3, -Math.PI / 2, 0.9, 0.65);
      p.picture(w / 2 - 0.03, 1.3, 1.4 + i * 1.3, Math.PI / 2, 0.9, 0.65);
    }
    p.plant(-w / 2 + 0.5, d - 0.6, 1.3);
    p.plant(w / 2 - 0.5, 0.6);
    p.banner(2.4, d - 0.05, 3, 0x7db8ff);
  },
};

// every word in the room on one texture, one draw
function lettering(list) {
  const c = document.createElement('canvas'), row = 72, cols = 2, rows = Math.ceil(list.length / cols);
  c.width = 1024; c.height = rows * row;
  const g = c.getContext('2d'), parts = [];
  list.forEach((l, i) => {
    const cw = 1024 / cols, x = (i % cols) * cw, y = Math.floor(i / cols) * row;
    g.fillStyle = `#${new THREE.Color(l.back).getHexString()}`;
    g.fillRect(x, y, cw, row);
    g.fillStyle = l.ink;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // drawn squeezed or stretched so that it comes out right on its board
    const k = (l.w / l.h) / (cw / row);
    g.save(); g.translate(x + cw / 2, y + row / 2 + 2); g.scale(1 / k, 1);
    g.font = '700 44px Arial, sans-serif';
    g.fillText(l.text, 0, 0, cw * k * 0.92);
    g.restore();
    const plane = new THREE.PlaneGeometry(l.w, l.h), uv = plane.attributes.uv;
    for (let v = 0; v < uv.count; v++) uv.setXY(v, (x + 2 + uv.getX(v) * (cw - 4)) / c.width, 1 - (y + 2 + (1 - uv.getY(v)) * (row - 4)) / c.height);
    parts.push(plane.rotateY(l.yaw).translate(l.x, l.y, l.z));
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ map }));
  for (const g2 of parts) g2.dispose();
  return mesh;
}

const SIZES = { ...BIG_SIZES, home: [8.4, 7.2], grocery: [11, 10], diner: [8.6, 9], college: [10, 9.2], office: [10, 8.4], clinic: [9, 7.6], gym: [10, 8], rental: [7, 7], laundry: [8, 6.6], barber: [6.8, 6.6] };
const SHELL = {
  ...BIG_SHELL,
  home: ['boards', [0xd9cdb8, 0xc3cfd0, 0xd8c3b8, 0xc9cdb4]],
  grocery: ['tiles', [0xe4e6e0]], diner: ['checks', [0xd8c9a8]], college: ['carpet', [0xd5d0bc]],
  office: ['carpet', [0xd4d8dc]], clinic: ['tiles', [0xdce8ea]], gym: ['rubber', [0x9aa0a8]], rental: ['boards', [0xd9d4c8]],
  laundry: ['checks', [0xc8dce4]], barber: ['boards', [0x46585a, 0x6a4a44]],
};

// build one at (cx, cz), door in the middle of the near wall
export function buildRoom(type, seed, cx, cz) {
  const [w, d] = SIZES[type] || SIZES.home, tall = BIG_HEIGHTS[type] || CEILING;
  const plan = new Plan(cx, cz, w, d, seed);
  const [floor, paints] = SHELL[type] || SHELL.home;
  const paint = plan.pick(paints);
  const box = shell(plan, type, tall, paint, floorMap);
  plan.walls.push(
    cx - w / 2, cz, cx - w / 2, cz + d, tall, cx + w / 2, cz, cx + w / 2, cz + d, tall,
    cx - w / 2, cz + d, cx + w / 2, cz + d, tall, cx - w / 2, cz, cx + w / 2, cz, tall);
  (BIG_ROOMS[type] || ROOMS[type])(plan);

  const group = new THREE.Group(), mats = finishes();
  group.add(box.group);
  const glow = mats.glow.clone();
  for (const [list, material] of [[[...plan.lists.matte, ...plan.lists.shine], mats.matte], [plan.over || [], mats.matte], [plan.lists.glow, glow]]) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.receiveShadow = material !== glow;
    mesh.castShadow = mesh.receiveShadow && list !== plan.over;
    group.add(mesh);
    for (const g of list) g.dispose();
  }
  const words = plan.labels.length ? lettering(plan.labels) : null;
  if (words) group.add(words);
  const dispose = () => {
    group.removeFromParent();
    group.traverse((o) => o.geometry?.dispose());
    box.dispose();
    glow.dispose();
    if (words) { words.material.map.dispose(); words.material.dispose(); }
  };
  return { type, group, dispose, w, d, cx, cz, tall, glow, parts: plan.parts, windows: box.windows, skins: box.skins, view: box.view, solid: box.solid, upstairs: box.far, walls: plan.walls, seats: plan.seats, stands: plan.stands, spots: plan.spots, decks: plan.decks,
    door: { x: cx, z: cz + 0.7 } };
}

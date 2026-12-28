// The bridges that carry a lesser road over an interstate (junctions.js says
// where): a deck between concrete parapets, walled ramps up to it, beams and a
// pier over the wall between the carriageways. Two draws each.
import * as THREE from 'three';
import { ROADWAY } from '../paving.js';
import { RUN, FOOT, rise, span } from './junctions.js';
import { step, mix } from './land.js';

const SEEN = 2600, SOLID = 260, LIP = 0.82, DEEP = 1.32;       // the parapet's height, and how thick the deck and its beams are
const TAR = 0, WHITE = 3, YELLOW = 4;

function concrete() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 mould;\nvarying vec3 vCast;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCast = mould;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vCast;
float cg(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cb(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cg(i), cg(i + vec2(1.0, 0.0)), f.x), mix(cg(i + vec2(0.0, 1.0)), cg(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `{
  vec2 q = vCast.xy; float px = max(length(fwidth(q)), 0.002), kind = vCast.z;
  vec3 c = vec3(0.33, 0.318, 0.292) * (0.82 + 0.2 * cb(q * 0.5) + 0.12 * cb(q * 3.1) + 0.08 * cb(q * 17.0) * (1.0 - smoothstep(0.02, 0.1, px)));
  if (kind > 0.5 && kind < 1.5) {
    // cast panels, each its own shade, with a shadowed joint between
    float row = floor(q.y / 1.5); vec2 cell = vec2(floor(q.x / 1.8 + 0.5 * mod(row, 2.0)), row), e = vec2(abs(fract(q.x / 1.8 + 0.5 * mod(row, 2.0)) - 0.5) * 1.8, abs(fract(q.y / 1.5) - 0.5) * 1.5);
    c *= 0.88 + 0.2 * cg(cell);
    c *= 1.0 - 0.55 * max(smoothstep(0.875 - px, 0.89, e.x), smoothstep(0.725 - px, 0.74, e.y));
    // ribbed faces
    c *= 1.0 - 0.16 * smoothstep(0.32, 0.5, abs(fract(q.x / 0.3) - 0.5)) * (1.0 - smoothstep(0.03, 0.12, px));
  }
  if (kind > 1.5 && kind < 2.5) c = mix(c * 0.62, vec3(0.16, 0.085, 0.05), 0.35 * cb(q * vec2(0.6, 4.0)));      // the beams, weathered
  // the underside of a deck, where little light gets to: concrete with the marks of its forms, and painted steel
  if (kind > 2.5 && kind < 3.5) c *= 0.4 * (0.86 + 0.14 * smoothstep(0.02, 0.05 + px, abs(fract(q.x / 1.2) - 0.5)));
  if (kind > 3.5) { c = vec3(0.075, 0.088, 0.086) * (0.8 + 0.3 * cb(q * 0.7)); c = mix(c, vec3(0.12, 0.055, 0.03), 0.7 * smoothstep(0.68, 0.9, cb(vec2(q.x * 0.9, q.y * 2.6)))); }
  // rain has run down it
  c *= 1.0 - 0.34 * smoothstep(0.5, 0.95, cb(vec2(q.x * 1.7, q.y * 0.12))) * (kind < 1.5 ? 1.0 : 0.0);
  diffuseColor.rgb = c;
}`);
  };
  m.customProgramCacheKey = () => 'bridge concrete';
  return m;
}

export class Bridges {
  constructor(game) {
    this.game = game; this.squares = new Map(); this.near = []; this.tick = 0;
    this.stone = concrete();
    this.stone.side = THREE.DoubleSide;
  }

  // a speck of it, to have its shader made while the game loads
  samples() {
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'mould']) g.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    const mesh = new THREE.Mesh(g, this.stone);
    mesh.castShadow = mesh.receiveShadow = true;
    return [mesh];
  }

  addSquare(key, over) {
    if (!over?.length) return;
    const { fx, fz } = this.game.state, roads = this.game.state;
    this.squares.set(key, over.map((j) => ({ ...j, x: j.x - fx, z: j.z - fz, tag: `bridge:${j.id}`, width: j.wide, meshes: null, solid: false, roads })));
  }

  removeSquare(key) {
    for (const b of this.squares.get(key) || []) this.#drop(b);
    this.squares.delete(key);
    this.near = this.near.filter((b) => b.meshes);
  }

  #drop(b) {
    if (b.solid) this.game.world.dropWalls(b.tag);
    b.solid = false;
    for (const m of b.meshes || []) { this.game.scene.remove(m); m.geometry.dispose(); }
    b.meshes = null;
  }

  update(dt, at) {
    if (!this.squares.size || (this.tick -= dt) > 0) return;
    this.tick = 0.25; this.near = [];
    for (const list of this.squares.values()) for (const b of list) {
      const d = Math.hypot(b.x - at.x, b.z - at.z);
      if (d < SEEN && !b.meshes) { if (this.game.state.height(b.x, b.z) != null) { this.#build(b); return; } } else if (d > SEEN * 1.2 && b.meshes) this.#drop(b);
      if (!b.meshes) continue;
      if (d < SOLID) this.near.push(b);
      if (d < SOLID && !b.solid) this.#wall(b); else if (d > SOLID + 60 && b.solid) { this.game.world.dropWalls(b.tag); b.solid = false; }
    }
  }

  // how high the road over it is at a spot `s` along and `o` to the right
  #top(b, s, o) {
    const k = step(FOOT, 112, Math.abs(s)), y = k >= 1 ? b.y : mix(this.game.state.height(b.x + b.gx * s - b.gz * o, b.z + b.gz * s + b.gx * o) ?? b.y, b.y, k);
    return y + rise(s) + ROADWAY;
  }

  // the deck under a wheel or a foot at height `y`, or null. With no height given it
  // is wherever the player is, over or under
  floor(x, z, y = null) {
    for (const b of this.near) {
      const dx = x - b.x, dz = z - b.z, s = dx * b.gx + dz * b.gz, o = dz * b.gx - dx * b.gz;
      if (Math.abs(s) > RUN || Math.abs(o) > b.width / 2 + 0.75) continue;
      const top = this.#top(b, s, o);
      if (Math.abs(s) > b.open) return top;
      if ((y ?? this.game.player.at.y) > top - 2.6) return top;
    }
    return null;
  }

  // is he on the way up to one or on it
  on(x, z) { return this.near.some((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.gx + dz * b.gz) < RUN && Math.abs(dz * b.gx - dx * b.gz) < b.width / 2 + 0.8; }); }

  #build(b) {
    const { state, scene, boroughs } = this.game, half = b.width / 2, open = (b.open = span(b, b.width)), pos = [], nor = [], flat = [], pave = [];
    const at = (s, o) => [b.x + b.gx * s - b.gz * o, b.z + b.gz * s + b.gx * o];
    // ---- the road ----
    const strip = (kind, o0, o1, lift, from = -RUN, to = RUN, gap = 0) => {
      for (let s = from; s < to - 0.01; s += 5) {
        if (gap && Math.floor(s / 5) % gap) continue;
        const e = Math.min(to, s + 5), q = [[s, o0], [e, o0], [e, o1], [s, o1]].map(([a, o]) => { const [x, z] = at(a, o); return [x, this.#top(b, a, o) + lift, z, a, o]; });
        for (const i of [0, 2, 1, 0, 3, 2]) { pos.push(q[i][0], q[i][1], q[i][2]); nor.push(0, 1, 0); flat.push(q[i][3], q[i][4]); pave.push(kind, kind === TAR ? half : half); }
      }
    };
    strip(TAR, -half - 0.6, half + 0.6, 0);
    strip(YELLOW, -0.17, -0.06, 0.012, -RUN + 12, RUN - 12); strip(YELLOW, 0.06, 0.17, 0.012, -RUN + 12, RUN - 12);
    for (const side of [-1, 1]) strip(WHITE, side * (half - 0.45) - 0.07, side * (half - 0.45) + 0.07, 0.012, -RUN + 12, RUN - 12);
    const road = new THREE.BufferGeometry();
    road.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); road.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    road.setAttribute('flat2', new THREE.Float32BufferAttribute(flat, 2)); road.setAttribute('pave', new THREE.Float32BufferAttribute(pave, 2));
    // turned the right way up, whichever way round it was put down
    { const p = road.attributes.position.array, u = [p[3] - p[0], p[5] - p[2]], v = [p[6] - p[0], p[8] - p[2]]; if (u[1] * v[0] - u[0] * v[1] < 0) for (const a of Object.values(road.attributes)) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) { const m = (i + 1) * a.itemSize + k, n = (i + 2) * a.itemSize + k, t = a.array[m]; a.array[m] = a.array[n]; a.array[n] = t; } }

    // ---- the concrete ----
    const P = [], N = [], C = [], push = (p, n, c) => { P.push(...p); N.push(...n); C.push(...c); };
    const quad = (a, c, d, e, kind, ua, uc) => {
      // corners in order; faces the side its order says
      const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; n.forEach((_, i) => { n[i] /= l; });
      const w = [[a, ua[0], ua[1]], [c, uc[0], ua[1]], [d, uc[0], uc[1]], [e, ua[0], uc[1]]];
      for (const i of [0, 1, 2, 0, 2, 3]) push(w[i][0], n, [w[i][1], w[i][2], kind]);
    };
    const p3 = (s, o, y) => { const [x, z] = at(s, o); return [x, y, z]; };
    const marks = [-FOOT]; for (let s = -FOOT + 6; s < FOOT; s += 6) marks.push(s); marks.push(FOOT, -open, open); marks.sort((p, q) => p - q);
    const floor = (s, o) => { const [x, z] = at(s, o); return (state.height(x, z) ?? b.y) - 0.7; };
    for (const side of [-1, 1]) for (let i = 1; i < marks.length; i++) {
      const s0 = marks[i - 1], s1 = marks[i]; if (s1 - s0 < 0.05) continue;
      const y0 = this.#top(b, s0, 0), y1 = this.#top(b, s1, 0), solid = Math.abs((s0 + s1) / 2) > open, lip = (s) => LIP * step(FOOT + 0.5, FOOT - 7, Math.abs(s)) + 0.05;
      const line = [[half + 0.2, 0], [half + 0.2, 0.08], [half + 0.33, 0.33], [half + 0.4, 1], [half + 0.62, 1]];      // the last two at the top of the lip
      const [a, z] = side > 0 ? [s0, s1] : [s1, s0], [ya, yz] = side > 0 ? [y0, y1] : [y1, y0], h = (k, s) => (line[k][1] === 1 ? lip(s) : Math.min(line[k][1], lip(s)));
      for (let k = 1; k < line.length; k++) quad(p3(a, side * line[k - 1][0], ya + h(k - 1, a)), p3(a, side * line[k][0], ya + h(k, a)), p3(z, side * line[k][0], yz + h(k, z)), p3(z, side * line[k - 1][0], yz + h(k - 1, z)), 0, [0, a], [0.4, z]);
      // outside: panels down to the ground, or the edge of the deck
      const o = side * (half + 0.62), g0 = solid ? floor(a, o) : ya - 0.62, g1 = solid ? floor(z, o) : yz - 0.62;
      const wall = [p3(a, o, ya + lip(a)), p3(a, o, g0), p3(z, o, g1), p3(z, o, yz + lip(z))];
      const u = [z - a, 0], n = [side * -b.gz, 0, side * b.gx]; void u;
      for (const m of [0, 1, 2, 0, 2, 3]) push(wall[m], n, [m === 0 || m === 1 ? a : z, wall[m][1] - b.y, solid ? 1 : 0]);
      if (!solid) quad(p3(a, side * (half + 0.62), ya - 0.62), p3(a, side * (half - 0.2), ya - 0.62), p3(z, side * (half - 0.2), yz - 0.62), p3(z, side * (half + 0.62), yz - 0.62), 0, [0, a], [0.8, z]);
    }
    const box = (s0, s1, o0, o1, lo, hi, kind) => {        // lo and hi: heights at s0 and at s1
      const f = (s, o, y) => p3(s, o, y), [a, c] = lo, [d, e] = hi;
      quad(f(s0, o0, a), f(s1, o0, c), f(s1, o0, e), f(s0, o0, d), kind, [s0, a], [s1, d]); quad(f(s1, o1, c), f(s0, o1, a), f(s0, o1, d), f(s1, o1, e), kind, [s1, c], [s0, e]);
      quad(f(s0, o0, a), f(s0, o1, a), f(s1, o1, c), f(s1, o0, c), kind, [o0, s0], [o1, s1]);
      quad(f(s0, o1, a), f(s0, o0, a), f(s0, o0, d), f(s0, o1, d), kind, [o1, a], [o0, d]); quad(f(s1, o0, c), f(s1, o1, c), f(s1, o1, e), f(s1, o0, e), kind, [o0, c], [o1, e]);
    };
    const many = Math.max(4, Math.round(b.width / 2.1)), under = (s) => this.#top(b, s, 0) - 0.25;
    // the slab, and the beams it lies on; two spans, meeting at the pier
    for (const [s0, s1] of [[-open, 0], [0, open]]) {
      quad(p3(s0, -half - 0.6, under(s0)), p3(s0, half + 0.6, under(s0)), p3(s1, half + 0.6, under(s1)), p3(s1, -half - 0.6, under(s1)), 0, [-half, s0], [half, s1]);
      for (let i = 0; i < many; i++) { const o = -half + 0.35 + (b.width - 0.7) * i / (many - 1); box(s0 + 0.05, s1 - 0.05, o - 0.09, o + 0.09, [under(s0) - 0.86, under(s1) - 0.86], [under(s0), under(s1)], 2); box(s0 + 0.05, s1 - 0.05, o - 0.26, o + 0.26, [under(s0) - 0.95, under(s1) - 0.95], [under(s0) - 0.86, under(s1) - 0.86], 2); }
    }
    for (const side of [-1, 1]) { const s = side * open, y = this.#top(b, s, 0); box(side > 0 ? s : s - 1.2, side > 0 ? s + 1.2 : s, -half - 0.6, half + 0.6, [b.y - 1, b.y - 1], [y - DEEP + 0.1, y - DEEP + 0.1], 1); }
    // the pier runs with the interstate, whatever the angle
    const top = this.#top(b, 0, 0) - DEEP + 0.12, sin = Math.abs(b.gz * b.fx - b.gx * b.fz), long = (half + 0.5) / sin, posts = b.width > 10 ? [-0.72, 0, 0.72] : [-0.6, 0.6], q = (u, v, y) => [b.x + b.fx * u - b.fz * v, y, b.z + b.fz * u + b.fx * v];
    const slab = (u0, u1, v0, v1, y0, y1) => { const k = (u, v, y) => q(u, v, y); quad(k(u0, v0, y0), k(u0, v0, y1), k(u1, v0, y1), k(u1, v0, y0), 0, [u0, y0], [u1, y1]); quad(k(u1, v1, y0), k(u1, v1, y1), k(u0, v1, y1), k(u0, v1, y0), 0, [u1, y0], [u0, y1]); quad(k(u0, v1, y0), k(u0, v0, y0), k(u1, v0, y0), k(u1, v1, y0), 0, [v1, u0], [v0, u1]); quad(k(u0, v1, y0), k(u0, v1, y1), k(u0, v0, y1), k(u0, v0, y0), 0, [v1, y0], [v0, y1]); quad(k(u1, v0, y0), k(u1, v0, y1), k(u1, v1, y1), k(u1, v1, y0), 0, [v0, y0], [v1, y1]); };
    slab(-long, long, -0.55, 0.55, top - 1.05, top);
    b.posts = posts.map((k) => q(k * long, 0, 0));
    for (const [x, , z] of b.posts) for (let i = 0; i < 14; i++) {
      const a = i / 14 * 6.2832, c = (i + 1) / 14 * 6.2832, r = 0.46, low = (state.height(x, z) ?? b.y) - 0.6;
      const w = [[x + Math.cos(a) * r, low, z + Math.sin(a) * r], [x + Math.cos(a) * r, top - 1, z + Math.sin(a) * r], [x + Math.cos(c) * r, top - 1, z + Math.sin(c) * r], [x + Math.cos(c) * r, low, z + Math.sin(c) * r]], n = [[Math.cos(a), 0, Math.sin(a)], [Math.cos(c), 0, Math.sin(c)]];
      for (const m of [0, 1, 2, 0, 2, 3]) push(w[m], n[m === 0 || m === 1 ? 0 : 1], [(m === 0 || m === 1 ? a : c) * r, w[m][1], 0]);
    }
    const stone = new THREE.BufferGeometry();
    stone.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); stone.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); stone.setAttribute('mould', new THREE.Float32BufferAttribute(C, 3));
    b.meshes = [new THREE.Mesh(road, boroughs.material), new THREE.Mesh(stone, this.stone)];
    for (const m of b.meshes) { m.name = 'bridge'; m.receiveShadow = true; m.castShadow = m === b.meshes[1]; m.matrixAutoUpdate = false; m.geometry.computeBoundingSphere(); scene.add(m); }
  }

  #wall(b) {
    const list = [], low = [], at = (s, o) => [b.x + b.gx * s - b.gz * o, b.z + b.gz * s + b.gx * o], half = b.width / 2 + 0.36, { open } = b;
    const put = (p, q, top, base) => { list.push(p[0], p[1], q[0], q[1], top); low.push(base); };
    for (const side of [-1, 1]) {
      for (let s = open; s < FOOT - 1; s += 14) for (const e of [-1, 1]) { const z = Math.min(FOOT - 1, s + 14); put(at(e * s, side * half), at(e * z, side * half), Math.min(this.#top(b, e * s, 0), this.#top(b, e * z, 0)) + LIP + 0.35); }
      put(at(-open, side * half), at(open, side * half), this.#top(b, open, 0) + LIP + 0.3, this.#top(b, open, 0) - 1.6);
      put(at(side * open, -half), at(side * open, half), this.#top(b, open, 0) - 1.7);
    }
    for (const [x, , z] of b.posts) { const r = 0.42, top = b.y + 4.4; put([x - r, z - r], [x + r, z - r], top); put([x + r, z - r], [x + r, z + r], top); put([x + r, z + r], [x - r, z + r], top); put([x - r, z + r], [x - r, z - r], top); }
    this.game.world.addWalls(b.tag, list);
    this.game.world.tagged.get(b.tag).forEach((s, i) => { if (low[i] != null) s.base = low[i]; });
    b.solid = true;
  }
}

// New York's river bridges, from bank to bank: the road one drives, the piers it
// stands on, and what holds it up. Where they are comes from tools/spans.mjs; the
// Brooklyn Bridge is a landmark already (landmarks.js), so that only gets its road.
import * as THREE from 'three';
import { Kit, material, brooklyn, STONE, STEEL, PLAIN, LAMP } from './landmarks.js';
import { SITES } from './sites.js';
import { ROADWAY } from './paving.js';
import { HIGH, WIDE } from './scale.js';
import { settled, through } from './pace.js';

const SEEN = 11000, NEAR = 1700, SOLID = 500;
const TAR = 0, WHITE = 3, YELLOW = 4, LANES = 13;      // the paving's own sorts; how wide each way is
const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const CONCRETE = '#a7a399', DARK = '#77736b';

export class Spans {
  constructor(game) {
    this.game = game; this.all = []; this.near = []; this.tick = 0; this.job = null;
    this.steel = material();
    this.ready = fetch('/freehaven/giga/spans.json').then((r) => (r.ok ? r.json() : [])).then((list) => { this.all = list.map((b, i) => this.#lay(b, i)); }).catch(() => {});
  }

  #lay(b, i) {
    const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]), t = [(b.b[0] - b.a[0]) / L, (b.b[1] - b.a[1]) / L], half = b.q + LANES / 2 + 1.2;
    const site = SITES.find((s) => s.id === 'bridge'), rise = Math.min(L * 0.42, b.high * 21);
    // the height of the road, from the bank up over the water and down again
    const deck = b.kind === 'brooklyn'
      ? (s) => { const x = b.a[0] + t[0] * s - site.x, z = b.a[1] + t[1] * s - site.z; return Math.max(b.ya + (b.yb - b.ya) * s / L, brooklyn(Math.hypot(x, z) / WIDE) * HIGH + 0.06); }
      : (s) => b.ya + (b.yb - b.ya) * s / L + b.high * step(0, rise, s) * step(0, rise, L - s);
    const at = (s, o) => [b.a[0] + t[0] * s - t[1] * o, b.a[1] + t[1] * s + t[0] * o];
    const o = { ...b, L, t, half, deck, at, id: `span:${i}`, meshes: null, joined: false, solid: false, walls: [] };
    // what traffic follows: on at one end, over, and off at the other
    o.roads = b.lanes.flatMap(({ way, on, off }) => {
      const p = way > 0 ? at(0, b.q) : at(L, -b.q), q = way > 0 ? at(L, b.q) : at(0, -b.q), mid = [];
      for (let k = 0; k <= 24; k++) mid.push(at(way > 0 ? L * k / 24 : L * (1 - k / 24), b.q * way));
      const road = (pts, name, more) => [1, more ? LANES : 9, 1, name, pts.flat(), 0, 0, more];
      return [[on, p], [q, off]].filter(([u, v]) => Math.hypot(u[0] - v[0], u[1] - v[1]) > 1.5).map((pts) => road(pts, `${b.name} RAMP`)).concat([road(mid, b.name, { air: true, quick: true, pace: 21, a: Math.hypot(on[0] - p[0], on[1] - p[1]) > 1.5 ? p : on, b: Math.hypot(off[0] - q[0], off[1] - q[1]) > 1.5 ? q : off })]);
    });
    return o;
  }

  #far(b, x, z) { const dx = x - b.a[0], dz = z - b.a[1], s = Math.max(0, Math.min(b.L, dx * b.t[0] + dz * b.t[1])); return Math.hypot(dx - b.t[0] * s, dz - b.t[1] * s); }

  update(dt, at, budget = 2) {
    if (this.job) { const until = performance.now() + budget; while (performance.now() < until) if (this.job.next().done) { this.job = this.making = null; break; } }
    else if (this.join) { const until = performance.now() + budget; while (performance.now() < until) if (this.join.next().done) { this.join = null; break; } }
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.3; this.near = [];
    const { game } = this, home = game.frames.home;
    for (const b of this.all) {
      const d = home ? this.#far(b, at.x, at.z) : 1e9;
      if (d < SEEN && !b.meshes && !this.job) { b.meshes = []; this.job = this.#build(b); this.making = b; } else if (d > SEEN * 1.25 && b.meshes?.length) { if (this.making === b) this.job = this.making = null; for (const m of b.meshes) { game.scene.remove(m); m.geometry.dispose(); } b.meshes = null; }
      if (d < NEAR && !b.joined && !this.join) { b.joined = true; this.join = this.#joining(b); } else if (d > NEAR * 1.2 && b.joined) { if (this.join) { through(this.join); this.join = null; } b.joined = false; game.nav.dropChunk(b.id); game.boroughs.removeSquare(b.id); }
      if (d < SOLID && b.meshes?.length) { this.near.push(b); if (!b.solid) this.#wall(b); } else if (b.solid) { b.solid = false; game.world.dropWalls(b.id); }
    }
  }

  // its roads into the map of streets, a little at a time
  *#joining(b) {
    const { nav, boroughs } = this.game;
    yield* nav.adding(b.id, b.roads);
    boroughs.squares.set(b.id, new Set());
    yield* boroughs.laying(b.id, b.roads);
  }

  // the deck under a spot for whoever is up there, as giga/bridges.js has it
  floor(x, z, y = null) {
    for (const b of this.near) {
      const dx = x - b.a[0], dz = z - b.a[1], s = dx * b.t[0] + dz * b.t[1], o = dz * b.t[0] - dx * b.t[1];
      if (s < 0 || s > b.L || Math.abs(o) > b.half + 0.4) continue;
      const top = b.deck(s) + ROADWAY;
      if ((y ?? this.game.player.at.y) > top - 2.6 || top < b.ya + (b.yb - b.ya) * s / b.L + 2.4) return top;
    }
    return null;
  }

  // up on one, clear of the water
  on(p) { const top = this.floor(p.x, p.z, p.y); return top != null && p.y > top - 1.5; }

  *#build(b) {
    const { game } = this, { deck, at, L, half, t } = b, H = b.high;
    // ---- the road ----
    const pos = [], nor = [], flat = [], pave = [];
    const strip = function* (kind, o0, o1, lift, dash = 0) {
      const long = dash || 12;
      for (let s = 0; s < L - 0.01; s += 12) {
        const e = Math.min(L, s + long), q = [[s, o0], [e, o0], [e, o1], [s, o1]].map(([a, o]) => { const [x, z] = at(a, o); return [x, deck(a) + ROADWAY + lift, z, a, o]; });
        for (const i of [0, 2, 1, 0, 3, 2]) { pos.push(q[i][0], q[i][1], q[i][2]); nor.push(0, 1, 0); flat.push(q[i][3], q[i][4]); pave.push(kind, LANES); }
        if (s % 480 === 468) yield;
      }
      yield;
    };
    const ways = b.lanes.length > 1 ? [1, -1] : [1];
    if (b.kind === 'brooklyn') for (const w of ways) yield* strip(TAR, w * 14 - 7.6, w * 14 + 7.6, 0); else yield* strip(TAR, -half, half, 0);
    for (const w of ways) {
      const c = b.q * w, inner = c - w * 5.6, outer = c + w * 5.6;
      yield* strip(YELLOW, inner - 0.08, inner + 0.08, 0.012); yield* strip(WHITE, outer - 0.08, outer + 0.08, 0.012);
      for (const o of [-1.85, 1.85]) yield* strip(WHITE, c + o - 0.07, c + o + 0.07, 0.012, 3.4);
    }
    yield;
    const road = new THREE.BufferGeometry();
    for (const [n, a, k] of [['position', pos, 3], ['normal', nor, 3], ['flat2', flat, 2], ['pave', pave, 2]]) { road.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); yield; }
    const show = (mesh, name) => { mesh.name = name; mesh.receiveShadow = true; mesh.castShadow = name !== 'span road'; mesh.matrixAutoUpdate = false; settled(mesh.geometry); game.scene.add(mesh); b.meshes.push(mesh); };
    b.walls = [];
    // the rails one runs into, a length at a time
    const rail = (o) => { for (let s = 0; s < L; s += 36) { const e = Math.min(L, s + 36), p = at(s, o), q = at(e, o), y = Math.min(deck(s), deck(e)), low = Math.max(deck(s), deck(e)) < b.ya + (b.yb - b.ya) * s / L + 3; b.walls.push([p[0], p[1], q[0], q[1], Math.max(deck(s), deck(e)) + 1.4, low ? null : y - 2]); } };
    if (b.kind === 'brooklyn') { for (const o of [6.2, -6.2, 21.8, -21.8]) rail(o); show(new THREE.Mesh(road, game.boroughs.material), 'span road'); return; }
    rail(half); rail(-half); if (ways.length > 1) rail(0);

    // ---- what it stands on, `u` across to the right, `v` along ----
    const k = new Kit({ x: b.a[0], z: b.a[1], ground: 0, sx: 1, sy: 1, sz: 1, turn: Math.atan2(t[0], -t[1]) * 180 / Math.PI });
    const bank = (s) => b.ya + (b.yb - b.ya) * s / L, side = (s, e, u, lo, hi, colour, kind, out) => k.quad([u, deck(s) + lo, s], [u, deck(e) + lo, e], [u, deck(e) + hi, e], [u, deck(s) + hi, s], colour, kind, [out, 0, 0], [s, lo], [e, lo], [e, hi], [s, hi]);
    const lid = (s, e, u0, u1, y, colour, up = 1) => k.quad([u0, deck(s) + y, s], [u1, deck(s) + y, s], [u1, deck(e) + y, e], [u0, deck(e) + y, e], colour, PLAIN, [0, up, 0], [u0, s], [u1, s], [u1, e], [u0, e]);
    let n = 0;
    for (let s = 0; s < L - 0.01; s += 12) {
      const e = Math.min(L, s + 12), low = deck((s + e) / 2) - bank(s) < 5;
      for (const g of [-1, 1]) {
        side(s, e, g * half, 0, 1.02, CONCRETE, PLAIN, -g); lid(s, e, g * half, g * (half + 0.36), 1.02, CONCRETE);
        if (low) { const y = bank(s) - 2; k.quad([g * (half + 0.36), y, s], [g * (half + 0.36), y, e], [g * (half + 0.36), deck(e) + 1.02, e], [g * (half + 0.36), deck(s) + 1.02, s], CONCRETE, STONE, [g, 0, 0], [s, y], [e, y], [e, deck(e)], [s, deck(s)]); } else {
          side(s, e, g * (half + 0.36), -0.5, 1.02, CONCRETE, PLAIN, g); side(s, e, g * (half + 0.2), -2.7, -0.5, b.colour, STEEL, g);
          for (const y of [1.5]) k.rod([g * (half + 0.18), deck(s) + y, s], [g * (half + 0.18), deck(e) + y, e], 0.06, b.colour, 3);
          k.rod([g * (half + 0.18), deck(s) + 1, s], [g * (half + 0.18), deck(s) + 1.5, s], 0.05, b.colour, 3);
        }
      }
      if (ways.length > 1) { for (const g of [-1, 1]) side(s, e, g * 0.3, 0, 0.88, CONCRETE, PLAIN, g); lid(s, e, -0.3, 0.3, 0.88, CONCRETE); }
      if (!low) lid(s, e, -half - 0.3, half + 0.3, -2.7, DARK, -1);
      // lamps over the road
      if (n % 4 === 2) for (const g of [-1, 1]) { const y = deck(s), u = g * (half + 0.2); k.rod([u, y + 1, s], [u, y + 9.6, s], 0.11, '#8d9195', 4, PLAIN, 0.07); k.rod([u, y + 9.6, s], [u - g * 2.6, y + 10, s], 0.06, '#8d9195', 3); k.box(u - g * 2.7, s, 0.9, 0.34, y + 9.86, y + 10, '#ffe2b0', LAMP); }
      if (++n % 6 === 0) yield;
    }
    const legs = (s, w = 2.6, colour = CONCRETE) => { const y = deck(s) - 2.7, g = -8; for (const u of [-half * 0.62, half * 0.62]) { k.box(u, s, w, w * 1.25, g, y - 1.6, colour, STONE, { roof: null }); k.solid([[u - w / 2, s - w * 0.62], [u + w / 2, s - w * 0.62], [u + w / 2, s + w * 0.62], [u - w / 2, s + w * 0.62]], y - 1.6); } k.box(0, s, half * 2 - 1, w * 1.1, y - 1.7, y, colour, STONE); };
    const spots = (from, to, gap) => { const c = Math.max(1, Math.round((to - from) / gap)); for (let i = 0; i <= c; i++) { const s = from + (to - from) * i / c; if (deck(s) - bank(s) > 6) legs(s); } };
    const model = { suspension: () => this.#hung(b, k, spots), truss: () => this.#truss(b, k, spots, [0.21, 0.42, 0.58, 0.79], 34), swing: () => this.#truss(b, k, spots, [0.5], 13, 0.26), lift: () => this.#lift(b, k, spots), girder: () => { spots(20, L - 20, 46); return []; } }[b.kind];
    for (const _ of model()) yield;
    yield;
    const mesh = new THREE.Mesh(yield* k.making(), this.steel);
    yield;
    for (let i = 0; i < k.walls.length; i += 5) b.walls.push([...k.walls.slice(i, i + 5), null]);
    show(new THREE.Mesh(road, game.boroughs.material), 'span road');
    yield;
    show(mesh, 'span');
  }

  // two towers, the cables over them, and the road hung from those
  *#hung(b, k, spots) {
    const { L, half, deck, tower: T, colour } = b, s1 = L * 0.27, s2 = L * 0.73, far = (s2 - s1) * 0.42, a0 = s1 - far, a1 = s2 + far, u = half + 2.7, mid = (s1 + s2) / 2, great = T > 250;
    spots(24, a0 - 30, 58); spots(a1 + 30, L - 24, 58);
    for (const s of [a0, a1]) { const y = deck(s); k.box(0, s, u * 2 + 9, 44, -6, y - 0.4, '#a39d90', STONE, { roof: null }); k.solid([[-u - 4.5, s - 22], [u + 4.5, s - 22], [u + 4.5, s + 22], [-u - 4.5, s + 22]], y - 3); }
    for (const s of [s1, s2]) {
      const y = deck(s), w = great ? 9 : 5.4, d = great ? 12 : 8, waist = (v) => 1 - 0.28 * v / T;
      k.box(0, s, u * 2 + w + 9, d + 12, -10, 7, '#a39d90', STONE);
      for (const g of [-1, 1]) {
        const n = 7; for (let i = 0; i < n; i++) { const v0 = 7 + (T - 7) * i / n, v1 = 7 + (T - 7) * (i + 1) / n, r = (v) => [[g * u - w / 2 * waist(v), s - d / 2 * waist(v)], [g * u + w / 2 * waist(v), s - d / 2 * waist(v)], [g * u + w / 2 * waist(v), s + d / 2 * waist(v)], [g * u - w / 2 * waist(v), s + d / 2 * waist(v)]]; k.prism(r(v0), v0, v1, colour, STEEL, { top: r(v1), roof: i === n - 1 ? colour : null }); }
        k.box(g * u, s, w * 0.9, d * 0.95, T, T + 2.6, colour, STEEL); k.box(g * u, s, 0.9, 0.9, T + 2.6, T + 4.4, '#ff5040', LAMP);
      }
      // portals: under the road, and well over it, braced crosswise where it is latticed
      const portal = (y0, y1) => k.box(0, s, u * 2 - w * 0.6, d * 0.55, y0, y1, colour, STEEL);
      portal(y - 9, y - 3.2); portal(T - (great ? 26 : 10), T - 2);
      if (great) for (const g of [-1, 1]) { const y0 = y + 24; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI / 2, c = (i + 1) / 6 * Math.PI / 2; k.rod([g * (u - w / 2) * Math.cos(a), y0 + 16 * Math.sin(a), s], [g * (u - w / 2) * Math.cos(c), y0 + 16 * Math.sin(c), s], 1.6, colour, 4, STEEL); } }
      else {
        const n = Math.max(2, Math.round((T - 14 - (y + 18)) / 30)), h = (T - 12 - (y + 18)) / n; portal(y + 13, y + 18);
        for (let i = 0; i < n; i++) { const y0 = y + 18 + h * i, y1 = y0 + h; for (const g of [-1, 1]) k.rod([-g * (u - w / 2), y0, s], [g * (u - w / 2), y1, s], 0.95, colour, 4, STEEL); if (i) portal(y0 - 1.2, y0 + 1.2); }
        for (const g of [-1, 1]) k.rod([-g * (u - w / 2), 9, s], [g * (u - w / 2), y - 9, s], 0.95, colour, 4, STEEL);
      }
      yield;
    }
    const cable = (s) => { if (s < s1) { const v = (s - a0) / (s1 - a0); return deck(a0) + 1 + (T + 1 - deck(a0) - 1) * v - far * 0.055 * 4 * v * (1 - v); } if (s > s2) { const v = (a1 - s) / (a1 - s2); return deck(a1) + 1 + (T + 1 - deck(a1) - 1) * v - far * 0.055 * 4 * v * (1 - v); } const low = deck(mid) + 4; return low + (T + 1 - low) * ((s - mid) / (s2 - mid)) ** 2; };
    let n = 0;
    for (const g of [-1, 1]) for (let s = a0; s < a1 - 0.1;) {
      let e = Math.min(a1, s + 24); for (const m of [s1, s2]) if (s < m - 0.1 && e > m) e = m;
      k.rod([g * u, cable(s), s], [g * u, cable(e), e], great ? 0.75 : 0.5, colour, 5); k.rod([g * u, cable(e), e], [g * u, cable(e) + 0.9, e], 0.34, '#fff0cc', 4, LAMP);
      s = e; if (++n % 6 === 0) yield;
    }
    // hangers, and the truss that keeps the road from swaying
    const gap = 15, count = Math.round((a1 - a0) / gap);
    for (let i = 0; i < count; i++) {
      const s = a0 + (a1 - a0) * i / count, e = a0 + (a1 - a0) * (i + 1) / count, y = deck(s) - 2.7, z = deck(e) - 2.7;
      for (const g of [-1, 1]) {
        if (cable(s) - deck(s) > 2.5 && Math.min(Math.abs(s - s1), Math.abs(s - s2)) > 6) k.rod([g * u, deck(s) - 1, s], [g * u, cable(s), s], 0.09, '#9aa0a3', 3);
        const o = g * (half + 0.5); k.rod([o, y - 5, s], [o, z - 5, e], 0.32, colour, 4); k.rod([o, i % 2 ? y : y - 5, s], [o, i % 2 ? z - 5 : z, e], 0.2, colour, 3); k.rod([o, y, s], [o, y - 5, s], 0.16, colour, 3);
      }
      k.rod([-half - 0.5, y - 5, s], [half + 0.5, y - 5, s], 0.24, colour, 3);
      if (i % 6 === 5) yield;
    }
  }

  // steel overhead: a cantilever with a peak over each pier, or a hump over the channel
  *#truss(b, k, spots, piers, peak, reach = 0.12) {
    const { L, half, deck, colour } = b, u = half + 1, one = piers.length === 1, from = one ? L * (0.5 - reach) : L * (piers[0] - 0.13), to = one ? L * (0.5 + reach) : L * (piers.at(-1) + 0.13), gap = one ? 11 : 17, n = Math.round((to - from) / gap);
    spots(24, from - 8, 50); spots(to + 8, L - 24, 50);
    const over = (s) => { const f = s / L; if (one) return 7.4 + peak * Math.max(0, 1 - ((f - 0.5) / reach) ** 2); const d = Math.min(...piers.map((p) => Math.abs(f - p))); return 11 + peak * Math.max(0, 1 - d / 0.105) ** 1.5; };
    const r = one ? 0.26 : 0.55;
    for (let i = 0; i <= n; i++) {
      const s = from + (to - from) * i / n, e = from + (to - from) * (i + 1) / n, y = deck(s), top = y + over(s), last = i === n;
      for (const g of [-1, 1]) {
        k.rod([g * u, y - 2.6, s], [g * u, top, s], r * 0.8, colour, 4, STEEL);
        if (last) continue;
        const z = deck(e), end = z + over(e);
        k.rod([g * u, top, s], [g * u, end, e], r, colour, 4, STEEL); k.rod([g * u, y - 2.6, s], [g * u, z - 2.6, e], r, colour, 4, STEEL);
        if (i % 2) k.rod([g * u, y - 2.6, s], [g * u, end, e], r * 0.62, colour, 4, STEEL); else k.rod([g * u, top, s], [g * u, z - 2.6, e], r * 0.62, colour, 4, STEEL);
      }
      k.rod([-u, top, s], [u, top, s], r * 0.6, colour, 4, STEEL); if (!last && i % 2) k.rod([-u, top, s], [u, deck(e) + over(e), e], r * 0.4, colour, 3);
      if (i % 5 === 4) yield;
    }
    for (const p of piers) {
      const s = p * L, y = deck(s) - 2.7;
      if (one) { k.cone(0, s, 11, 10, -8, y, 24, '#a39d90', STONE); k.box(half + 4.2, s, 5, 7, y, y + 8.5, '#8c8272', PLAIN); k.box(half + 4.2, s, 6, 8, y + 8.5, y + 9, '#5b6660', PLAIN); continue; }
      for (const g of [-1, 1]) { k.box(g * u, s, 9, 14, -10, y - 6, '#a39d90', STONE); k.solid([[g * u - 4.5, s - 7], [g * u + 4.5, s - 7], [g * u + 4.5, s + 7], [g * u - 4.5, s + 7]], y - 6); k.box(g * u, s, 3.4, 5, y - 6, deck(s) + over(s), colour, STEEL); k.cone(g * u, s, 1.5, 0.05, deck(s) + over(s), deck(s) + over(s) + 11, 6, colour, STEEL); }
      k.box(0, s, u * 2, 3.4, deck(s) + over(s) - 5, deck(s) + over(s) - 1, colour, STEEL);
    }
  }

  // a middle span that goes up between two towers, with steel either side
  *#lift(b, k, spots) {
    yield* this.#truss(b, k, spots, [0.4, 0.6], 9);
    const { L, half, deck, tower: T, colour } = b, u = half + 1;
    for (const s of [L * 0.4, L * 0.6]) {
      const y = deck(s); for (const g of [-1, 1]) for (const d of [-4, 4]) k.box(g * u, s + d, 1.7, 1.7, y, T, colour, STEEL);
      for (let h = y + 12; h < T - 6; h += 13) { for (const g of [-1, 1]) { k.rod([g * u, h, s - 4], [g * u, h + 13, s + 4], 0.35, colour, 4, STEEL); k.rod([g * u, h, s + 4], [g * u, h + 13, s - 4], 0.35, colour, 4, STEEL); } if (h > y + 12) k.rod([-u, h, s], [u, h, s], 0.5, colour, 4, STEEL); }
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI, c = (i + 1) / 8 * Math.PI; k.rod([Math.cos(a) * u, T + Math.sin(a) * 9, s], [Math.cos(c) * u, T + Math.sin(c) * 9, s], 0.9, colour, 4, STEEL); }
      k.box(0, s, u * 2 + 2, 9.6, T - 2, T, colour, STEEL); yield;
    }
  }

  #wall(b) {
    const { world } = this.game;
    world.addWalls(b.id, b.walls.flatMap((w) => w.slice(0, 5)));
    world.tagged.get(b.id).forEach((s, i) => { if (b.walls[i][5] != null) s.base = b.walls[i][5]; });
    b.solid = true;
  }
}

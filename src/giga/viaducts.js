// Puts the raised interstates on the screen (giga/viaduct.js, in the map workers,
// has made them already) and says what is underfoot on them. Two draws a stretch.
import * as THREE from 'three';
import { mix, clamp } from './land.js';

const SEEN = 2600, SOLID = 240, CELL = 32, N = 17;         // N: numbers to a length of deck
const key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

export class Viaducts {
  constructor(game, stone) {
    this.game = game; this.stone = stone; this.squares = new Map(); this.cells = new Map(); this.tick = 0; this.turn = 0;
  }

  addSquare(tag, chunks) {
    if (!chunks?.length) return;
    this.squares.set(tag, chunks.map((c, n) => ({ ...c, tag: `viaduct:${tag}:${n}`, meshes: null, solid: false })));
    this.tick = 0;
  }

  removeSquare(tag) { for (const c of this.squares.get(tag) || []) this.#drop(c); this.squares.delete(tag); }

  #drop(c) {
    this.#soften(c);
    for (const m of c.meshes || []) { this.game.scene.remove(m); m.geometry.dispose(); }
    c.meshes = null;
  }

  update(dt, at) {
    if (!this.squares.size || (this.tick -= dt) > 0) return;
    this.tick = 0.2; let made = 0;
    for (const list of this.squares.values()) for (const c of list) {
      const d = Math.hypot(c.x - at.x, c.z - at.z) - c.r;
      if (d < SEEN && !c.meshes) { if (made < 3) { this.#show(c); made++; } } else if (d > SEEN * 1.15 && c.meshes) this.#drop(c);
      if (d < SOLID) this.#harden(c); else if (d > SOLID + 80) this.#soften(c);
    }
    if (made) this.tick = 0;
  }

  #show(c) {
    const { scene, boroughs } = this.game, shape = (list, sizes) => { const g = new THREE.BufferGeometry(); for (const [name, n] of Object.entries(sizes)) g.setAttribute(name, new THREE.BufferAttribute(list[name], n)); g.computeBoundingSphere(); return g; };
    c.meshes = [];
    if (c.road.position.length) c.meshes.push(new THREE.Mesh(shape(c.road, { position: 3, normal: 3, flat2: 2, pave: 2 }), boroughs.material));
    if (c.stone.position.length) c.meshes.push(new THREE.Mesh(shape(c.stone, { position: 3, normal: 3, mould: 3 }), this.stone));
    for (const m of c.meshes) { m.name = 'viaduct'; m.receiveShadow = true; m.castShadow = m.material === this.stone; m.matrixAutoUpdate = false; scene.add(m); }
  }

  // near enough to touch: its walls, and where each length of it lies
  #harden(c) {
    if (c.solid) return;
    c.solid = true; const { world } = this.game, w = c.walls, list = [], low = [];
    for (let i = 0; i < w.length; i += 6) { list.push(w[i], w[i + 1], w[i + 2], w[i + 3], w[i + 4]); low.push(w[i + 5]); }
    if (list.length) { world.addWalls(c.tag, list); world.tagged.get(c.tag).forEach((s, i) => { if (low[i] > -1e5) s.base = low[i]; }); }
    c.keys = [];
    const file = (x0, z0, x1, z1, q) => { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let k = Math.floor(z0 / CELL); k <= Math.floor(z1 / CELL); k++) { const at = i * 65536 + k; if (!this.cells.has(at)) this.cells.set(at, []); this.cells.get(at).push(q); c.keys.push(at); } };
    const s = c.strips; for (let i = 0; i < s.length; i += N) file(Math.min(s[i], s[i + 8]) - 16, Math.min(s[i + 1], s[i + 9]) - 16, Math.max(s[i], s[i + 8]) + 16, Math.max(s[i + 1], s[i + 9]) + 16, { c, i });
    for (const d of c.discs) file(d[0] - d[2], d[1] - d[2], d[0] + d[2], d[1] + d[2], { c, d });
  }

  #soften(c) {
    if (!c.solid) return;
    c.solid = false; this.game.world.dropWalls(c.tag);
    for (const k of new Set(c.keys)) { const rest = this.cells.get(k)?.filter((q) => q.c !== c); if (rest?.length) this.cells.set(k, rest); else this.cells.delete(k); }
    c.keys = null;
  }

  // the deck under a wheel or a foot at height `y`, or null. With no height given,
  // it is the deck only close to a player who is on it
  floor(x, z, y = null) {
    const list = this.cells.get(key(x, z)); if (!list) return null;
    if (y == null) { const p = this.game.player.at; y = Math.hypot(p.x - x, p.z - z) < 14 ? p.y : -1e4; }
    let best = null;
    for (const q of list) {
      if (q.d) { const [dx, dz, r, top] = q.d; if (Math.hypot(x - dx, z - dz) < r && y > top - 2.6 && !(best > top)) best = top; continue; }
      const s = q.c.strips, i = q.i, dx = s[i + 8] - s[i], dz = s[i + 9] - s[i + 1], l2 = dx * dx + dz * dz || 1, t = ((x - s[i]) * dx + (z - s[i + 1]) * dz) / l2; if (t < -0.02 || t > 1.02) continue;
      const k = clamp(t, 0, 1), o = ((z - s[i + 1]) * dx - (x - s[i]) * dz) / Math.sqrt(l2), l = mix(s[i + 4], s[i + 12], k), r = mix(s[i + 5], s[i + 13], k); if (o < -l - 0.42 || o > r + 0.42) continue;
      const m = clamp((o + l) / (l + r || 1), 0, 1), top = mix(mix(s[i + 6], s[i + 7], m), mix(s[i + 14], s[i + 15], m), k);
      if ((y > top - 2.6 || s[i + 16]) && !(best > top)) best = top;
    }
    return best;
  }

  // the deck of the road that runs this way: where two cross, a car stays on its own
  along(x, z, fx, fz) {
    let best = null, fit = 0;
    for (const { c, i, d } of this.cells.get(key(x, z)) || []) {
      if (d) { if (best == null && Math.hypot(x - d[0], z - d[1]) < d[2]) best = d[3]; continue; }
      const s = c.strips, dx = s[i + 8] - s[i], dz = s[i + 9] - s[i + 1], l = Math.hypot(dx, dz) || 1, t = ((x - s[i]) * dx + (z - s[i + 1]) * dz) / l / l; if (t < -0.02 || t > 1.02) continue;
      const k = clamp(t, 0, 1), o = ((z - s[i + 1]) * dx - (x - s[i]) * dz) / l, a = mix(s[i + 4], s[i + 12], k), b = mix(s[i + 5], s[i + 13], k); if (o < -a - 0.42 || o > b + 0.42) continue;
      const m = clamp((o + a) / (a + b || 1), 0, 1), top = mix(mix(s[i + 6], s[i + 7], m), mix(s[i + 14], s[i + 15], m), k), how = Math.abs(fx * dx + fz * dz) / l;
      if (best == null || how > fit + 0.05 || (how > fit - 0.05 && top > best)) { best = top; fit = Math.max(fit, how); }
    }
    return best;
  }

  // is there a deck over this spot, near or far, less than `room` above height `y`?
  over(x, z, y, room) {
    for (const list of this.squares.values()) for (const c of list) {
      if (Math.abs(x - c.x) > c.r + 16 || Math.abs(z - c.z) > c.r + 16) continue;
      const s = c.strips;
      for (let i = 0; i < s.length; i += N) {
        const dx = s[i + 8] - s[i], dz = s[i + 9] - s[i + 1], l2 = dx * dx + dz * dz || 1, t = ((x - s[i]) * dx + (z - s[i + 1]) * dz) / l2; if (t < -0.1 || t > 1.1) continue;
        const o = ((z - s[i + 1]) * dx - (x - s[i]) * dz) / Math.sqrt(l2), k = clamp(t, 0, 1), top = Math.min(s[i + 6], s[i + 7], s[i + 14], s[i + 15]);
        if (o > -mix(s[i + 4], s[i + 12], k) - 1.2 && o < mix(s[i + 5], s[i + 13], k) + 1.2 && top > y + 1.5 && top < y + room) return true;
      }
      for (const [a, b, r, top] of c.discs) if (Math.hypot(x - a, z - b) < r + 1.2 && top > y + 1.5 && top < y + room) return true;
    }
    return false;
  }

  on(p) { const top = this.floor(p.x, p.z, p.y); return top != null && p.y > top - 1.5; }
}

// Where the pavements really are. The street graph knows a middle line and a
// width; what is drawn has wider stretches, islands and rounded corners, so
// whoever walks or parks by the width alone ends up out among the cars. This
// reads the kerbs off the road as it is drawn, once for each street, and says
// where on it to walk, where to leave a car and where a crossing comes ashore.
import { CITY } from './state.js';
import { clamp } from './util.js';

const STEP = 3;                 // metres between one look and the next
const REACH = 15;               // how far past the street's width a kerb is looked for
const DEEP = 5.2;               // people use this much of a pavement, however wide it is
const EDGE = 0.6;               // and keep this far back from the kerb

export class Kerbs {
  constructor(game) {
    this.game = game;
    this.read = 0;
  }

  // 0 yard, 1 road, 2 pavement: whatever is drawn there
  surface(x, z) {
    const { world, boroughs } = this.game;
    if (Math.abs(x) < CITY.x && Math.abs(z) < CITY.z || !boroughs) return world.surfaceAt(x, z);
    return boroughs.surfaceAt(x, z) || (Math.abs(x) < CITY.ground && Math.abs(z) < CITY.ground ? world.surfaceAt(x, z) : 0);
  }

  // the kerbs of a street, worked out the first time somebody wants them. Its
  // two sides are kept apart: `right` of the way its points run, and `left`
  of(edge) {
    // the squares either side of it may not have come in yet: look again when they do
    const tiles = this.game.state?.tiles.size || 0;
    if (edge.kerbs && (edge.kerbs.sure || edge.kerbs.tiles === tiles)) return edge.kerbs;
    this.read++;
    const n = Math.max(2, Math.ceil(edge.len / STEP) + 1), kerbs = { n, tiles, sure: true, right: this.#side(edge, 1, n), left: this.#side(edge, -1, n) };
    if (edge.drive && !edge.open && kerbs.right.none && kerbs.left.none) kerbs.sure = false;
    // no more room to drive in than there is between them: `room` is how far out
    // from the middle line the road really goes, on the tighter stretches
    if (edge.drive && !edge.open) {
      const tight = (k) => {
        if (k.none) return edge.width / 2;
        const all = [...k.kerb].slice(k.first, k.last + 1).sort((a, b) => a - b);
        return clamp(all[Math.floor(all.length * 0.12)], Math.min(3, edge.width / 2), edge.width / 2);
      };
      edge.room = { right: tight(kerbs.right), left: tight(kerbs.left) };
      // a road in two halves, drawn side by side: each keeps to its own
      if (edge.oneway && !edge.pace && edge.len > 12) {
        const { nav } = this.game, q = nav.point(edge, 1, edge.len / 2, 0, {});
        for (const e of nav.around(q.x, q.z, edge.width / 2 + 14, false)) {
          if (e === edge || !e.drive || e.pace || e.name !== edge.name) continue;
          const n = nav.nearest(q.x, q.z, (o) => o === e);
          if (!n || Math.abs(n.fx * q.fx + n.fz * q.fz) < 0.9 || n.distance > (edge.width + e.width) / 2 || n.distance < 2) continue;
          const side = (n.z - q.z) * q.fx - (n.x - q.x) * q.fz > 0 ? 'right' : 'left', mine = Math.max(1.8, n.distance * edge.width / (edge.width + e.width) + 1.6);
          edge.room[side] = Math.min(edge.room[side], mine);
        }
      }
    }
    return (edge.kerbs = kerbs);
  }

  // read some that are not known yet, for no longer than `ms`; true once all are
  ready(edges, ms = 2) {
    const start = performance.now();
    for (const edge of edges) {
      if (edge.kerbs && (edge.kerbs.sure || edge.kerbs.tiles === (this.game.state?.tiles.size || 0))) continue;
      if (performance.now() - start > ms) return false;
      this.of(edge);
    }
    return true;
  }

  #side(edge, side, n) {
    const { nav } = this.game, half = edge.width / 2, q = {};
    const kerb = new Float32Array(n).fill(NaN), back = new Float32Array(n).fill(NaN), isle = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const s = i / (n - 1) * edge.len;
      if (!edge.drive) {
        // a footpath: all of it, but for where it runs out into a street
        nav.point(edge, 1, s, side * 0.5, q);
        if (this.surface(q.x, q.z) === 1) continue;
        kerb[i] = -EDGE; back[i] = 1.9;
      } else if (!edge.open) {
        nav.point(edge, 1, s, 0, q);
        const { x, z, fx, fz } = q, at = (o) => this.surface(x - fz * side * o, z + fx * side * o);
        // out from the traffic to the pavement. One with a bit more road beyond it
        // is only an island: the farthest that is not a whole street away is his
        let from = -1, road = 0, best = -1, end = 0;
        for (let o = Math.max(0, half - 5); o < half + REACH; o++) {
          const what = at(o);
          if (what === 2) { if (from < 0) from = o; if (o - from > 14) break; road = 0; continue; }
          if (from >= 0) {
            if (best >= 0) isle[i] = 1;
            if (o - from > 1) { best = from; end = o; }
            from = -1;
          }
          if (what === 1) { if (best >= 0 && ++road > 11) break; } else if (o > half + 2 && best >= 0) break;
        }
        if (from >= 0) { if (best >= 0) isle[i] = 1; best = from; end = Math.min(from + DEEP + 2, half + REACH); }
        if (best < 0) continue;
        // to a quarter of a metre
        let k = best;
        while (k > best - 1 && at(k - 0.25) === 2) k -= 0.25;
        kerb[i] = k;
        back[i] = Math.max(k + 0.9, end - 0.5);
      }
    }
    // one pavement, not two: where the kerb leaps, or stops for longer than an
    // alley's mouth, it is another one that starts. He keeps to the longest
    const step = edge.len / (n - 1), on = (j, k) => kerb[k] === kerb[k] && Math.abs(kerb[k] - kerb[j]) < 1.2 + 0.7 * Math.min(3, step * (k - j));
    let first = -1, last = -1;
    for (let i = 0; i < n; i++) {
      if (kerb[i] !== kerb[i]) continue;
      let j = i, k = i + 1;
      for (; k < n && (k - j) * step < 16; k++) if (on(j, k)) j = k;
      if (first < 0 || j - i > last - first) { first = i; last = j; }
      i = j;
    }
    if (first < 0) return { none: true, first: 0, last: 0, kerb, back, isle };
    // across an alley or a drive he keeps the line he was on
    for (let i = first, j = first; j < last; i = j) {
      for (j = i + 1; j < last && !on(i, j); j++);
      for (let k = i + 1; k < j; k++) { const t = (k - i) / (j - i); kerb[k] = kerb[i] + (kerb[j] - kerb[i]) * t; back[k] = back[i] + (back[j] - back[i]) * t; isle[k] = 2; }
    }
    // the line people keep never cuts across a bulge in the kerb
    const line = kerb.slice(), deep = back.slice();
    for (let i = first; i <= last; i++) {
      for (let k = Math.max(first, i - 1); k <= Math.min(last, i + 1); k++) { line[i] = Math.max(line[i], kerb[k]); deep[i] = Math.min(deep[i], back[k]); }
      if (deep[i] < line[i] + 1) { line[i] = kerb[i]; deep[i] = Math.max(back[i], kerb[i] + 1); }
    }
    for (let i = 0; i < first; i++) { line[i] = line[first]; deep[i] = deep[first]; kerb[i] = kerb[first]; }
    for (let i = last + 1; i < n; i++) { line[i] = line[last]; deep[i] = deep[last]; kerb[i] = kerb[last]; }
    return { none: false, first, last, kerb, back, isle, line, deep };
  }

  // is there a pavement at all on that side of somebody going `dir`
  has(edge, dir, side) {
    const k = this.of(edge);
    return !(side * dir > 0 ? k.right : k.left).none;
  }

  // how far out from the middle somebody walks there. `off` runs from -1.2, by
  // the kerb, to 2.6, along the shop fronts
  lateral(edge, dir, s, side, off = 0) {
    const all = this.of(edge), k = side * dir > 0 ? all.right : all.left;
    if (k.none) return edge.drive ? edge.width / 2 + 1 : 0.5;
    const at = clamp((dir > 0 ? s : edge.len - s) / edge.len, 0, 1) * (all.n - 1), i = Math.min(all.n - 2, Math.floor(at)), t = at - i;
    const kerb = k.line[i] + (k.line[i + 1] - k.line[i]) * t, back = k.deep[i] + (k.deep[i + 1] - k.deep[i]) * t - 0.45;
    // where there is room, clear of the baskets, signs and bicycles along the kerb
    const near = kerb + clamp((back - kerb - 1) * 0.5, EDGE, 1.5), far = Math.min(back, near + DEEP);
    return near + Math.max(0, far - near) * clamp((off + 1.2) / 3.8, 0, 1);
  }

  // the spot on the pavement `s` metres along it
  walk(edge, dir, s, side, off = 0, out = {}) {
    return this.game.nav.point(edge, dir, s, side * this.lateral(edge, dir, s, side, off), out);
  }

  // the stretch of an edge that has pavement on that side, as distances the way he is going
  ends(edge, dir, side) {
    const all = this.of(edge), k = side * dir > 0 ? all.right : all.left, step = edge.len / (all.n - 1);
    const a = k.none ? 0 : k.first * step, b = k.none ? edge.len : k.last * step;
    return dir > 0 ? [a, b] : [edge.len - b, edge.len - a];
  }

  // how far out the kerb is where a car might stand, or null where one could not:
  // by an island, at an alley's mouth, on a bulge
  berth(edge, s, side) {
    const all = this.of(edge), k = side > 0 ? all.right : all.left;
    if (k.none) return null;
    const step = edge.len / (all.n - 1), a = Math.floor((s - 3) / step), b = Math.ceil((s + 3) / step);
    if (a < k.first || b > k.last) return null;
    let least = 1e9, most = 0;
    for (let i = a; i <= b; i++) { if (k.isle[i]) return null; least = Math.min(least, k.kerb[i]); most = Math.max(most, k.kerb[i]); }
    return most - least < 0.8 ? least : null;
  }

  // from out in the road, straight on to the first real pavement: { x, z } or null
  ashore(x, z, dx, dz, most) {
    let wet = false;
    for (let d = 0; d < most; d += 0.5) {
      const what = this.surface(x + dx * d, z + dz * d);
      if (what === 1) { wet = true; continue; }
      if (!wet && d < most / 2 && what !== 2) continue;
      // an island is walked over, not stopped on
      if (this.surface(x + dx * (d + 2), z + dz * (d + 2)) === 1 || this.surface(x + dx * (d + 4), z + dz * (d + 4)) === 1) continue;
      return what === 2 ? { x: x + dx * (d + 0.45), z: z + dz * (d + 0.45) } : null;
    }
    return null;
  }

  // is any of the straight way between two spots out on the road
  crosses(ax, az, bx, bz) {
    const long = Math.hypot(bx - ax, bz - az), n = Math.ceil(long / 0.8);
    let wet = 0;
    for (let i = 1; i < n; i++) if (this.surface(ax + (bx - ax) * i / n, az + (bz - az) * i / n) === 1) wet++;
    return wet * 0.8 > 1;
  }
}

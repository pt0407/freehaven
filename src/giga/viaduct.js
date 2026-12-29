// Builds the raised interstates of one square of the map (decks.js says where and
// how high): the roadway, parapets and median, girders, columns, the walls where
// it comes down, and the ramps. Worked out in the map workers; giga/viaducts.js
// puts it on the screen. No three.js in here.
import { mix, clamp } from './land.js';
import { EDGE, downs, drop, upAt } from './decks.js';
import { SIDE, RAMP } from './junctions.js';

const TAR = 0, WHITE = 3, YELLOW = 4;                       // paving.js
const CAST = 0, PANEL = 1, JOINT = 2, UNDER = 3, STEEL = 4, COLUMN = 0;           // what the concrete's shader makes of it (viaducts.js)
const LIP = 0.92, WALL = 0.42, SLAB = 0.3, GIRDER = 1.38, CAP = 1.3, LOW = 3.0, CHUNK = 18, TOP = 0.125;
const CELL = 48, HALF = RAMP / 2;

export function raise({ roads, drops, towns, decks, streets, ground, x0, z0, size, fx, fz }) {
  const strips = [], mine = (x, z) => x >= x0 && x < x0 + size && z >= z0 && z < z0 + size;
  for (const seg of roads) {
    const line = decks.line(seg); if (!line) continue;
    let run = []; const put = () => { if (run.length > 1) strips.push({ st: run, road: seg.road, lift: (seg.road.id % 3) * 0.004 }); run = []; };
    for (const p of line) { if (p.y == null) { put(); continue; } run.push({ x: p.x, z: p.z, nx: p.nx, nz: p.nz, y: p.y, up: p.up, l: EDGE, r: EDGE, s: p.s }); }
    put();
  }
  const forks = []; for (const s of strips) for (const p of [s.st[0], s.st.at(-1)]) if (p.up === 1 && towns.forks.has(`${p.x},${p.z}`) && !forks.some((f) => f.x === p.x && f.z === p.z)) forks.push({ x: p.x, z: p.z, y: p.y });
  for (const j of drops) {
    const main = roads.filter((r) => r.road.id === j.big).map((r) => decks.line(r)).filter(Boolean), high = (x, z) => { let best = null; for (const l of main) { const q = upAt(l, x, z); if (!best || q.off < best.off) best = q; } return best && best.off < 30 ? best.y : null; };
    for (const r of downs(j, towns)) {
      let s = 0; const st = [];
      r.list.forEach((p, i) => {
        if (i) s += Math.hypot(p.x - r.list[i - 1].x, p.z - r.list[i - 1].z);
        if (p.u < 34) return;
        // the inside edge starts where the deck ends, till there is room for a wall of its own
        const gap = p.o - HALF - EDGE, g = ground(p.x, p.z), y = high(p.cx, p.cz) ?? g, d = drop(p.u);
        // its right hand is the outer side, whichever way it is driven
        st.push({ x: p.x, z: p.z, nx: p.nx, nz: p.nz, y: mix(y, g, d), up: 1 - d, l: gap < 0.85 ? Math.min(HALF, p.o - EDGE) : HALF, r: HALF, s, u: p.u, apart: gap >= 0.85 });
      });
      strips.push({ st, ramp: r, j, lift: 0.002, signs: r.signs.filter((q) => !forks.some((f) => Math.hypot(f.x - q.x, f.z - q.z) < 130)).map((q) => ({ kind: q === r.signs.at(-1) ? 'exit' : 'soon', x: q.x - fx, z: q.z - fz, y: Math.max(high(q.x, q.z) ?? -1e9, ground(q.x, q.z)) + TOP, tx: q.tx, tz: q.tz, no: j.no, name: j.name, place: j.place })) });
    }
  }
  if (!strips.length) return null;

  // heights at both edges; at its ends it lies on the ground, whatever that does
  for (const s of strips) for (const p of s.st) {
    const g = ground(p.x, p.z); p.g = g; p.h = p.y - g;
    p.y = Math.max(p.y, g) + TOP + s.lift; const at = (o) => { const e = ground(p.x + p.nx * o, p.z + p.nz * o) + TOP + 0.02; return p.h < 1.2 ? Math.max(p.y, e) : p.y; };
    p.yl = at(-p.l); p.yr = at(p.r);
    p.solid = p.h < LOW;
  }

  // ---- who covers what ----
  const cells = new Map(), key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
  for (const s of strips) for (let k = 1; k < s.st.length; k++) { const a = s.st[k - 1], b = s.st[k], m = EDGE + 1; for (let i = Math.floor((Math.min(a.x, b.x) - m) / CELL); i <= Math.floor((Math.max(a.x, b.x) + m) / CELL); i++) for (let n = Math.floor((Math.min(a.z, b.z) - m) / CELL); n <= Math.floor((Math.max(a.z, b.z) + m) / CELL); n++) { const c = i * 65536 + n; if (!cells.has(c)) cells.set(c, []); cells.get(c).push([s, k]); } }
  // `y`: how high the asker is. An interstate that goes over another covers none of it
  const covered = (x, z, own, y) => {
    if (forks.some((f) => Math.hypot(f.x - x, f.z - z) < EDGE && Math.abs(f.y - y) < 3)) return true;
    for (const [s, k] of cells.get(key(x, z)) || []) {
      if (s === own) continue;
      const a = s.st[k - 1], b = s.st[k], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = ((x - a.x) * dx + (z - a.z) * dz) / l2; if (t < -0.01 || t > 1.01) continue;
      const o = ((z - a.z) * dx - (x - a.x) * dz) / Math.sqrt(l2); const k2 = clamp(t, 0, 1); if (o > -mix(a.l, b.l, k2) && o < mix(a.r, b.r, k2) && Math.abs(mix(a.y, b.y, k2) - y) < 3) return true;
    }
    return false;
  };
  // is another interstate, or a ramp, running below this spot
  const across = (x, z, own, y, r) => (cells.get(key(x, z)) || []).some(([s, k]) => {
    if (s === own) return false;
    const a = s.st[k - 1], b = s.st[k], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = ((x - a.x) * dx + (z - a.z) * dz) / l2; if (t < -0.05 || t > 1.05) return false;
    const o = ((z - a.z) * dx - (x - a.x) * dz) / Math.sqrt(l2), k2 = clamp(t, 0, 1); return o > -mix(a.l, b.l, k2) - r && o < mix(a.r, b.r, k2) + r && mix(a.y, b.y, k2) < y - 3;
  });

  // ---- what runs underneath, which the columns keep clear of ----
  const below = []; for (const s of streets) below.push([s.a.x, s.a.z, s.b.x, s.b.z, s.width / 2 + s.walk + 0.9]); for (const { road, pts } of roads) if (road.kind) for (let i = 1; i < pts.length; i++) below.push([...pts[i - 1], ...pts[i], road.width / 2 + 1.8]);
  const free = (x, z, r) => !below.some(([ax, az, bx, bz, w]) => { const dx = bx - ax, dz = bz - az; if (Math.abs(x - (ax + bx) / 2) > Math.abs(dx) / 2 + w + r || Math.abs(z - (az + bz) / 2) > Math.abs(dz) / 2 + w + r) return false; const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t) < w + r; });

  // under a great bridge nothing stands but its towers
  const held = (p, road) => decks.spans.some((q) => q.road === road.name && Math.hypot(p.x - q.x, p.z - q.z) < q.long / 2 + (q.kind === 'cable' || q.kind === 'suspension' ? Math.min(q.long * 0.45, q.w / 2 - q.long / 2 - 14) : 0));

  // ---- the shapes ----
  const chunks = []; let C = null;
  const open = () => { C = { pos: [], nor: [], flat: [], pave: [], P: [], N: [], M: [], walls: [], strips: [], discs: [], masts: [] }; };
  const close = () => { if (C && (C.pos.length || C.P.length)) { let a = 1e12, b = 1e12, c = -1e12, d = -1e12; for (let i = 0; i < C.pos.length; i += 3) { a = Math.min(a, C.pos[i]); c = Math.max(c, C.pos[i]); b = Math.min(b, C.pos[i + 2]); d = Math.max(d, C.pos[i + 2]); } const f = (l) => new Float32Array(l); chunks.push({ x: (a + c) / 2, z: (b + d) / 2, r: Math.hypot(c - a, d - b) / 2, road: { position: f(C.pos), normal: f(C.nor), flat2: f(C.flat), pave: f(C.pave) }, stone: { position: f(C.P), normal: f(C.N), mould: f(C.M) }, walls: new Float64Array(C.walls), strips: new Float64Array(C.strips), discs: C.discs, masts: C.masts }); } C = null; };
  const tar = (q, kind, half) => { for (const i of [0, 1, 2, 0, 2, 3]) { const [x, y, z, s, o] = q[i]; C.pos.push(x - fx, y, z - fz); C.nor.push(0, 1, 0); C.flat.push(s, o); C.pave.push(kind, half); } };
  const quad = (a, b, c, d, kind, ua, uc) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, w = [[a, ua[0], ua[1]], [b, ua[0], uc[1]], [c, uc[0], uc[1]], [d, uc[0], ua[1]]];      // up or down the face first, then along it
    for (const i of [0, 1, 2, 0, 2, 3]) { const [p, e, f] = w[i]; C.P.push(p[0] - fx, p[1], p[2] - fz); C.N.push(n[0] / l, n[1] / l, n[2] / l); C.M.push(e, f, kind); }
  };
  const wall = (p, q, top, base = -1e6) => C.walls.push(p[0] - fx, p[2] - fz, q[0] - fx, q[2] - fz, top, base);
  const lerp = (a, b, t) => { const o = {}; for (const k of ['x', 'z', 'nx', 'nz', 'y', 'l', 'r', 'yl', 'yr', 's', 'g', 'h']) o[k] = mix(a[k], b[k], t); return o; };
  // a spot of the deck `o` to the right of its line, `y` above its surface there
  const at = (p, o, y = 0) => [p.x + p.nx * o, mix(p.yl, p.yr, clamp((o + p.l) / (p.l + p.r || 1), 0, 1)) + y, p.z + p.nz * o];
  const strip = (a, b, o0, o1, kind, half, mid = 0, lift = 0) => { const f = (p, o) => { const [x, y, z] = at(p, o, lift); return [x, y, z, p.s, o - mid]; }; tar([f(a, o0(a)), f(a, o1(a)), f(b, o1(b)), f(b, o0(b))], kind, half); };
  const line = (a, b, o, kind, half, mid, w = 0.07) => strip(a, b, () => o - w, () => o + w, kind, half, mid, 0.014);
  const dashes = (a, b, o, half, mid) => { const l = b.s - a.s; if (Math.abs(l) < 0.01) return; const lo = Math.min(a.s, b.s), hi = Math.max(a.s, b.s); for (let s = Math.floor(lo / 12) * 12; s < hi; s += 12) { const s0 = Math.max(lo, s), s1 = Math.min(hi, s + 3); if (s1 - s0 > 0.05) line(lerp(a, b, (s0 - a.s) / l), lerp(a, b, (s1 - a.s) / l), o, WHITE, half, mid); } };

  const RAIL = [[0, 0], [0, 0.08], [0.13, 0.33], [0.2, LIP], [WALL, LIP]], MEDIAN = [[-0.3, 0], [-0.3, 0.08], [-0.17, 0.33], [-0.1, 1.07], [0.1, 1.07], [0.17, 0.33], [0.3, 0.08], [0.3, 0]];
  // one side of one short length: the parapet, and what is outside it
  const side = (a, b, sign, solid, rail) => {
    const e = (p) => (sign > 0 ? p.r : p.l), low = (p) => { const [x, , z] = at(p, sign * (e(p) + WALL)); return ground(x, z) - 0.8; }, small = (p) => clamp((p.y - p.g - TOP) / 0.8, 0.02, 1);
    const go = (p, q) => {
      if (rail) for (let k = 1; k < RAIL.length; k++) { const f = (v, n) => at(v, sign * (e(v) + RAIL[n][0]), RAIL[n][1] * small(v)); quad(f(p, k - 1), f(p, k), f(q, k), f(q, k - 1), CAST, [p.s, RAIL[k - 1][1]], [q.s, RAIL[k][1] + 0.1]); }
      const w = rail ? WALL : 0, top = (v) => at(v, sign * (e(v) + w), rail ? LIP * small(v) : 0), end = (v) => { const t = at(v, sign * (e(v) + w)); return [t[0], solid ? Math.min(t[1], low(v)) : t[1] - 0.8, t[2]]; };
      const A = top(p), B = end(p), D = end(q), E = top(q); quad(A, B, D, E, solid ? PANEL : CAST, [p.s, A[1] - p.y], [q.s, B[1] - p.y]);
    };
    if (sign > 0) go(a, b); else go(b, a);
    if (rail) { const p = at(a, sign * (e(a) + 0.2)), q = at(b, sign * (e(b) + 0.2)); wall(p, q, Math.max(p[1], q[1]) + 1.25, solid ? undefined : Math.min(p[1], q[1]) - 1.4); }
  };
  const barrel = (x, z, r, y0, y1) => { const n = 10; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, f = (v, y) => [x + Math.cos(v) * r, y, z + Math.sin(v) * r]; quad(f(a, y0), f(a, y1), f(b, y1), f(b, y0), COLUMN, [a * r, y0], [b * r, y1]); } wall([x - r * 0.7, 0, z - r * 0.7], [x + r * 0.7, 0, z + r * 0.7], y1); wall([x + r * 0.7, 0, z - r * 0.7], [x - r * 0.7, 0, z + r * 0.7], y1); };
  // columns under a beam, square to the road
  const bent = (p, ramp, own) => {
    const posts = ramp ? [0] : [-10.6, -3.6, 3.6, 10.6], r = ramp ? 0.78 : 0.62, reach = ramp ? 3.3 : 14.4, foot = ramp ? 0.95 : 11.6, half = ramp ? 0.8 : 0.75; if (!posts.every((o) => free(p.x + p.nx * o, p.z + p.nz * o, r) && !across(p.x + p.nx * o, p.z + p.nz * o, own, p.y, r + 1))) return false;
    const tx = p.nz, tz = -p.nx, f = (o, v, y) => { const q = at(p, o); return [q[0] + tx * v, q[1] - SLAB - GIRDER + y, q[2] + tz * v]; }, deep = ramp ? 1.5 : CAP;
    // the beam, thinner toward its ends
    for (const v of [-1, 1]) for (const [a, b] of [[-reach, -foot], [-foot, foot], [foot, reach]]) { const da = Math.abs(a) > foot ? 0.55 : deep, db = Math.abs(b) > foot ? 0.55 : deep, q = [f(a, v * half, 0), f(a, v * half, -da), f(b, v * half, -db), f(b, v * half, 0)]; if (v > 0) q.reverse(); quad(...q, CAST, [a, 0], [b, -da]); }
    for (const [a, b] of [[-reach, -foot], [-foot, foot], [foot, reach]]) { const da = Math.abs(a) > foot ? 0.55 : deep, db = Math.abs(b) > foot ? 0.55 : deep; quad(f(a, -half, -da), f(a, half, -da), f(b, half, -db), f(b, -half, -db), CAST, [a, 0], [b, 1.5]); quad(f(a, half, 0), f(a, -half, 0), f(b, -half, 0), f(b, half, 0), CAST, [a, 0], [b, 1.5]); }
    for (const s of [-1, 1]) quad(f(s * reach, -half * s, 0), f(s * reach, -half * s, -0.55), f(s * reach, half * s, -0.55), f(s * reach, half * s, 0), CAST, [0, 0], [1.5, 0.55]);
    for (const o of posts) { const [x, y, z] = f(o, 0, -deep + 0.05); barrel(x, z, r, ground(x, z) - 0.6, y); }
    // the pipe that drains the deck
    if (!ramp) { const c = f(10.6, 0, 0), x = c[0] + tx * 0.75, z = c[2] + tz * 0.75, g = ground(x, z); for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const m = [x + (u - v) * 0.07, z + (v + u) * 0.07], n = [x + (u + v) * 0.07, z + (v - u) * 0.07]; quad([m[0], g, m[1]], [m[0], c[1], m[1]], [n[0], c[1], n[1]], [n[0], g, n[1]], STEEL, [0, 0], [0.1, 5]); } }
    return true;
  };

  for (const s of strips) {
    const { st, ramp } = s, busy = new Set();
    if (ramp ? !mine(s.j.x, s.j.z) : false) continue;
    let count = 0; open(); if (s.signs) C.masts.push(...s.signs);
    for (let k = 1; k < st.length; k++) {
      const a = st[k - 1], b = st[k];
      if (!ramp && !mine((a.x + b.x) / 2, (a.z + b.z) / 2)) { if (count) { close(); open(); count = 0; } continue; }
      if (count++ >= CHUNK) { close(); open(); count = 1; }
      const solid = a.solid && b.solid || (a.solid !== b.solid && Math.min(a.h, b.h) < 1.6), beside = ramp || drops.some((j) => Math.hypot(j.x - a.x, j.z - a.z) < 330) || forks.some((f) => Math.hypot(f.x - a.x, f.z - a.z) < 260), parts = beside ? (ramp ? 2 : 4) : 1;
      C.strips.push(...[a, b].flatMap((p) => [p.x - fx, p.z - fz, p.nx, p.nz, p.l, p.r, p.yl, p.yr]), solid ? 1 : 0);
      // the roadway
      if (ramp) { strip(a, b, (p) => -p.l, (p) => p.r, TAR, HALF); line(a, b, HALF - 0.45, WHITE, HALF, 0); if (a.apart && b.apart) line(a, b, -HALF + 0.45, YELLOW, HALF, 0); } else for (const way of [1, -1]) {
        const mid = SIDE * way; strip(a, b, () => (way > 0 ? 0 : -EDGE), () => (way > 0 ? EDGE : 0), TAR, 7.2, mid);
        const near = beside && !covered(a.x + a.nx * way * 15.6, a.z + a.nz * way * 15.6, s, a.y) && !covered(b.x + b.nx * way * 15.6, b.z + b.nz * way * 15.6, s, b.y); if (!beside || near) line(a, b, mid + 5.55 * way, WHITE, 7.2, mid); line(a, b, mid - 5.55 * way, YELLOW, 7.2, mid); for (const o of [-1.85, 1.85]) dashes(a, b, mid + o, 7.2, mid);
      }
      for (let n = 0; n < parts; n++) {
        const p = parts > 1 ? lerp(a, b, n / parts) : a, q = parts > 1 ? lerp(a, b, (n + 1) / parts) : b, m = lerp(p, q, 0.5);
        for (const sign of [1, -1]) { const e = (sign > 0 ? m.r : m.l) + 0.35, over = beside && covered(m.x + m.nx * sign * e, m.z + m.nz * sign * e, s, m.y); if (!over) side(p, q, sign, solid, true); }
        if (!ramp && !(beside && forks.some((f) => Math.hypot(f.x - m.x, f.z - m.z) < 75)) && !(beside && [...cells.get(key(m.x, m.z)) || []].some(([o]) => o !== s && !o.ramp && o.road !== s.road) && covered(m.x, m.z, s, m.y))) {
          const go = (u, v) => { for (let i = 1; i < MEDIAN.length; i++) { const f = (w, c) => at(w, MEDIAN[c][0], MEDIAN[c][1]); quad(f(v, i - 1), f(v, i), f(u, i), f(u, i - 1), CAST, [v.s, MEDIAN[i - 1][1]], [u.s, MEDIAN[i][1] + 0.1]); } }; go(q, p);
          const u = at(p, 0), v = at(q, 0); wall(u, v, Math.max(u[1], v[1]) + 1.3, solid ? undefined : Math.min(u[1], v[1]) - 1.4);
        }
      }
      if (!solid) {
        // the slab, and the girders it lies on
        const w = (p, sign) => (sign > 0 ? p.r : -p.l) + sign * 0.35, y = -SLAB; quad(at(a, w(a, -1), y), at(b, w(b, -1), y), at(b, w(b, 1), y), at(a, w(a, 1), y), UNDER, [-15, a.s], [15, b.s]);
        const beams = ramp ? [-2.7, 0, 2.7].filter((o) => o > -a.l + 0.3 && o > -b.l + 0.3) : [-13.2, -8.8, -4.4, 0, 4.4, 8.8, 13.2];
        for (const o of beams) {
          for (const v of [-1, 1]) { const f = (p, y2) => at(p, o + v * 0.05, y2), q = [f(a, -SLAB), f(a, -SLAB - GIRDER), f(b, -SLAB - GIRDER), f(b, -SLAB)]; if (v < 0) q.reverse(); quad(...q, STEEL, [a.s, 0], [b.s, GIRDER]); }
          const f = (p, v, y2) => at(p, o + v * 0.25, -SLAB - GIRDER + y2); quad(f(a, -1, 0), f(b, -1, 0), f(b, 1, 0), f(a, 1, 0), STEEL, [0, a.s], [0.5, b.s]); quad(f(a, 1, 0.06), f(b, 1, 0.06), f(b, -1, 0.06), f(a, -1, 0.06), STEEL, [0, a.s], [0.5, b.s]);
        }
        // it stands on columns wherever there is room between the streets
        for (const t of ramp ? [0.5] : [0.5, 0.35, 0.65, 0.2, 0.8, 0.05]) { if (ramp && (k % 3 || !a.apart)) break; const p = lerp(a, b, t); if (p.h < LOW - 0.2 || busy.has(k) || (!ramp && held(p, s.road))) break; if (bent(p, ramp, s)) { busy.add(k); const j = lerp(a, b, clamp(t, 0.02, 0.98)), u = { ...j }, v = lerp(a, b, clamp(t + 0.25 / 22, 0, 1)); quad(at(u, -u.l, 0.006), at(u, u.r, 0.006), at(v, v.r, 0.006), at(v, -v.l, 0.006), JOINT, [0, 0], [30, 0.2]); break; } }
        // where the walls end, a face across
        for (const [p, o, sign] of [[a, st[k - 2], 1], [b, st[k + 1], -1]]) { const before = p === a ? k - 1 : k + 1, c = st[before - 1], d = st[before]; if (!o || !c || !d) continue; const was = c.solid && d.solid || (c.solid !== d.solid && Math.min(c.h, d.h) < 1.6); if (!was) continue; const L = at(p, -p.l - WALL, -0.2), R = at(p, p.r + WALL, -0.2), low = (v) => [v[0], ground(v[0], v[2]) - 0.8, v[2]], q = [L, low(L), low(R), R]; if (sign > 0) q.reverse(); quad(...q, PANEL, [0, 0], [30, -p.h]); wall(L, R, L[1] - 1.6); }
      }
      if (!ramp && k % 2 === 0) { const way = k % 4 ? 1 : -1, p = lerp(a, b, 0.5), [x, y, z] = at(p, way * (EDGE + 0.2), LIP); if (!beside || !covered(p.x + p.nx * way * (EDGE + 0.6), p.z + p.nz * way * (EDGE + 0.6), s, p.y)) C.masts.push({ kind: 'lightmast', x: x - fx, z: z - fz, y, yaw: Math.atan2(-p.nz * way, p.nx * way) }); }
      if (!ramp && b.up === 1 && a.up === 1 && k % 40 === 9) for (const way of [1, -1]) { const [x, y, z] = at(a, way * EDGE * 0.56); C.masts.push({ kind: 'ahead', x: x - fx, z: z - fz, y, tx: a.nz * way, tz: -a.nx * way, name: s.road.name }); }
    }
    close();
  }
  // where they part, a round of deck that fills the gaps between the arms
  for (const f of forks) if (mine(f.x, f.z)) {
    open(); const n = 36, g = ground(f.x, f.z), y = Math.max(f.y, g) + TOP - 0.003, spot = (i, r, h = 0) => [f.x + Math.cos(i / n * 6.28318) * r, y + h, f.z + Math.sin(i / n * 6.28318) * r];
    for (let i = 0; i < n; i++) {
      const a = spot(i + 1, EDGE), b = spot(i, EDGE); tar([[f.x, y, f.z, 0, 0], [...a, a[0] - f.x, a[2] - f.z], [...b, b[0] - f.x, b[2] - f.z], [...b, b[0] - f.x, b[2] - f.z]], TAR, 7.2);
      quad([f.x, y - SLAB, f.z], spot(i, EDGE, -SLAB), spot(i + 1, EDGE, -SLAB), spot(i + 1, EDGE, -SLAB), CAST, [0, 0], [3, 3]);
      const m = spot(i + 0.5, EDGE + 0.4); let over = false; for (const [s, k] of cells.get(key(m[0], m[2])) || []) { const p = s.st[k - 1], q = s.st[k], dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz || 1, t = ((m[0] - p.x) * dx + (m[2] - p.z) * dz) / l2, o = Math.abs((m[2] - p.z) * dx - (m[0] - p.x) * dz) / Math.sqrt(l2); if (t > -0.02 && t < 1.02 && o < EDGE) over = true; }
      if (over) continue;
      for (let k = 1; k < RAIL.length; k++) quad(spot(i + 1, EDGE + RAIL[k - 1][0], RAIL[k - 1][1]), spot(i + 1, EDGE + RAIL[k][0], RAIL[k][1]), spot(i, EDGE + RAIL[k][0], RAIL[k][1]), spot(i, EDGE + RAIL[k - 1][0], RAIL[k - 1][1]), CAST, [i, 0], [i + 1, 1]);
      quad(spot(i + 1, EDGE + WALL, LIP), spot(i + 1, EDGE + WALL, -0.8), spot(i, EDGE + WALL, -0.8), spot(i, EDGE + WALL, LIP), CAST, [i * 2.6, 0], [i * 2.6 + 2.6, 1.7]); wall(spot(i, EDGE + 0.2), spot(i + 1, EDGE + 0.2), y + 1.25, y - 1.4);
    }
    C.discs.push([f.x - fx, f.z - fz, EDGE, y]); close();
  }
  return chunks;
}

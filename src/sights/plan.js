// What lies on a landmark's ground: lawns, paving, water, footpaths and trees, in
// its own measure (u east, v south of its middle). No three.js in here: the map
// workers paint it on the ground and plant it (giga/tile.js), and the models lay
// the same thing down properly from close by (Kit.grounds).
//   { base, areas: [{ kind, ring }], paths: [{ wide, line, kind }], trees: [[u, v, size]] }
const TAU = Math.PI * 2;
export const PAINT = { grass: '#5f7038', lawn: '#5a6d34', paved: '#9c9184', stone: '#a8a194', asphalt: '#4b4d50', runway: '#5b5c5b', apron: '#8d8b84', concrete: '#97948b', water: '#3c5a60', sand: '#a88a5c', clay: '#9c5a3a', turf: '#3b6b34', gravel: '#998d78' };
const OAK = 40, MAPLE = 10, LIVEOAK = 70, PINE = 80, BIRCH = 50;
const rnd = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const box = (u, v, w, d) => [[u - w / 2, v - d / 2], [u + w / 2, v - d / 2], [u + w / 2, v + d / 2], [u - w / 2, v + d / 2]];
const disc = (u, v, r, n = 28, r2 = r) => Array.from({ length: n }, (_, i) => [u + Math.cos(i / n * TAU) * r, v + Math.sin(i / n * TAU) * r2]);
// a lake shore, or a wandering path: smooth through its marks
export function curve(pts, closed = false, parts = 6) {
  const n = pts.length, out = [], at = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) { const [p, a, b, q] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; for (let k = 0; k < parts; k++) { const t = k / parts; out.push([0, 1].map((m) => 0.5 * (2 * a[m] + (b[m] - p[m]) * t + (2 * p[m] - 5 * a[m] + 4 * b[m] - q[m]) * t * t + (3 * a[m] - p[m] - 3 * b[m] + q[m]) * t ** 3))); } }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
export const within = (ring, u, v) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [d, e] = ring[j]; if ((b > v) !== (e > v) && u < (d - a) * (v - b) / (e - b) + a) c = !c; } return c; };
const off = (line, u, v) => { let best = 1e9; for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, k = Math.max(0, Math.min(1, ((u - ax) * dx + (v - az) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(u - ax - dx * k, v - az - dz * k)); } return best; };

class Ground {
  constructor(site, base) { this.site = site; this.w = site.w; this.d = site.d; this.base = base; this.areas = []; this.paths = []; this.trees = []; this.kept = []; }
  // no tree here: something stands on it
  keep(...rings) { this.kept.push(...rings); return this; }
  area(kind, ring) { this.areas.push({ kind, ring }); return this; }
  path(wide, line, kind = 'concrete') { this.paths.push({ wide, line, kind }); return this; }
  // may a tree stand here?
  free(u, v, r = 1.6) { return Math.abs(u) < this.w / 2 - 2 && Math.abs(v) < this.d / 2 - 2 && !this.kept.some((r) => within(r, u, v)) && !this.areas.some((a) => a.kind !== 'lawn' && a.kind !== 'grass' && within(a.ring, u, v)) && !this.paths.some((p) => off(p.line, u, v) < p.wide / 2 + r); }
  tree(u, v, kind = OAK, size = 1) { this.trees.push([u, v, kind + size]); return this; }
  row(u0, v0, u1, v1, gap, kind = OAK, size = 0.9) { const l = Math.hypot(u1 - u0, v1 - v0), n = Math.round(l / gap); for (let i = 0; i <= n; i++) { const k = n ? i / n : 0; if (v0 === v1 && v0 > 0 && Math.abs(u0 + (u1 - u0) * k) < 5.5) continue; this.tree(u0 + (u1 - u0) * k, v0 + (v1 - v0) * k, kind, size * (0.88 + 0.24 * rnd(i, u0, v0))); } return this; }
  // scattered, thicker where `thick(u, v)` is nearer 1
  scatter(gap, thick, kinds = [OAK, MAPLE], size = [0.8, 1.5]) {
    for (let u = -this.w / 2 + gap / 2, i = 0; u < this.w / 2; u += gap, i++) for (let v = -this.d / 2 + gap / 2, j = 0; v < this.d / 2; v += gap, j++) {
      const x = u + (rnd(i, j, 1) - 0.5) * gap * 0.9, z = v + (rnd(i, j, 2) - 0.5) * gap * 0.9;
      if (rnd(i, j, 3) < thick(x, z) && this.free(x, z, 2.4)) this.tree(x, z, kinds[Math.floor(rnd(i, j, 4) * kinds.length)], size[0] + (size[1] - size[0]) * rnd(i, j, 5));
    }
    return this;
  }
}

const PLANS = {
  stadium(g) {
    const { w, d } = g, side = w / 2 - 152;
    g.area('asphalt', box(-w / 2 + side / 2 + 2, 0, side, d - 16));
    for (const s of [-1, 1]) g.row(150, s * 58, w / 2 - 8, s * 58, 11, MAPLE, 0.75).row(-110, s * (d / 2 - 6), 130, s * (d / 2 - 6), 15, OAK, 0.8);
  },
  ballpark(g) { const { w, d } = g; g.area('asphalt', box(w / 2 - 62, 0, 116, d - 14)); g.row(-w / 2 + 8, -d / 2 + 8, -w / 2 + 8, d / 2 - 8, 14, OAK, 0.85).row(-w / 2 + 22, d / 2 - 6, 90, d / 2 - 6, 14, MAPLE, 0.8); },
  arena(g) { const { w, d } = g; for (const s of [-1, 1]) g.row(s * (w / 2 - 6), -d / 2 + 10, s * (w / 2 - 6), d / 2 - 10, 13, MAPLE, 0.75); },
  capitol(g) {
    const { w, d } = g;
    g.area('stone', box(0, 0, 110, 72));
    g.path(9, [[-w / 2, 0], [-52, 0]], 'stone').path(9, [[52, 0], [w / 2, 0]], 'stone').path(6, [[0, -d / 2], [0, -34]], 'stone').path(6, [[0, 34], [0, d / 2]], 'stone');
    for (const s of [-1, 1]) for (const t of [-1, 1]) g.path(3, curve([[s * w / 2, t * d / 2], [s * (w / 2 - 22), t * 48], [s * 58, t * 20]]));
    g.scatter(17, (u, v) => (Math.abs(u) < 64 && Math.abs(v) < 44 ? 0 : Math.abs(v) < 16 ? 0.1 : 0.62), [OAK, OAK, MAPLE], [0.95, 1.55]);
  },
  campus(g) {
    const { w, d } = g;
    // walks from corner to corner, meeting under the tower
    g.area('paved', disc(0, 0, 26)).area('paved', box(0, d / 2 - 46, 150, 70));
    g.path(5, [[0, -d / 2], [0, d / 2]], 'paved').path(5, [[-w / 2, 0], [w / 2, 0]], 'paved');
    for (const s of [-1, 1]) for (const t of [-1, 1]) g.path(3.4, [[0, 0], [s * 150, t * 110], [s * w / 2, t * 150]]).path(3, [[s * 150, t * 110], [s * 160, t * d / 2]]);
    g.keep(...HALLS.map(([, u, v, a, b]) => box(u, v, a + 9, b + 9))); g.scatter(19, () => 0.5, [OAK, OAK, MAPLE, PINE], [0.8, 1.5]);
  },
  aquarium(g) { const { w, d } = g; g.area('lawn', box(-w / 2 + 26, d / 2 - 22, 44, 34)).area('lawn', box(w / 2 - 26, d / 2 - 22, 44, 34)); g.row(-w / 2 + 8, d / 2 - 8, w / 2 - 8, d / 2 - 8, 12, MAPLE, 0.8); for (const s of [-1, 1]) g.row(s * (w / 2 - 36), d / 2 - 30, s * (w / 2 - 12), d / 2 - 30, 12, OAK, 0.8); },
  gallery(g) { const { w, d } = g; g.area('stone', box(8, 6, 150, 120)); g.path(5, [[-w / 2, 40], [-60, 40]], 'stone'); g.scatter(15, (u, v) => (Math.abs(u - 8) < 82 && Math.abs(v - 6) < 68 ? 0 : 0.7), [OAK, MAPLE], [0.8, 1.35]); },
  hall(g) { const { w, d } = g; g.row(-w / 2 + 10, d / 2 - 7, w / 2 - 10, d / 2 - 7, 14, OAK, 0.85); },
  tower(g) {
    const { w, d } = g;
    if (g.site.kind === 'crowns') { g.area('water', curve([[-120, 48], [-60, 66], [10, 58], [80, 70], [128, 52], [90, 34], [20, 40], [-70, 30]], true)); g.area('asphalt', box(0, -d / 2 + 24, w - 30, 40)).area('stone', box(-70, -8, 74, 60)).area('stone', box(70, -8, 74, 60)); g.keep(box(-150, -8, 74, 72), box(150, -8, 74, 72)); g.path(5, [[-w / 2, 12], [w / 2, 12]]).scatter(18, () => 0.55, [OAK, PINE, MAPLE], [0.8, 1.5]); return; }
    for (const s of [-1, 1]) g.area('lawn', box(s * (w / 2 - 26), 0, 40, d - 20)).row(s * (w / 2 - 38), -d / 2 + 14, s * (w / 2 - 38), d / 2 - 14, 11, MAPLE, 0.8).row(s * (w / 2 - 14), -d / 2 + 14, s * (w / 2 - 14), d / 2 - 14, 11, OAK, 0.85);
  },
  station(g) { const { w, d } = g; for (const s of [-1, 1]) g.row(s * (w / 2 - 8), -d / 2 + 8, s * (w / 2 - 8), d / 2 - 8, 11, MAPLE, 0.7); },
  mall(g) { const { w, d } = g; g.row(-w / 2 + 6, -d / 2 + 6, w / 2 - 6, -d / 2 + 6, 16, OAK, 0.9).row(-w / 2 + 6, d / 2 - 6, w / 2 - 6, d / 2 - 6, 16, OAK, 0.9); for (const s of [-1, 1]) g.row(s * (w / 2 - 6), -d / 2 + 20, s * (w / 2 - 6), d / 2 - 20, 16, OAK, 0.9); },
  wheel(g) { const { w, d } = g; for (const s of [-1, 1]) g.area('lawn', box(s * (w / 2 - 22), 0, 34, d - 18)).row(s * (w / 2 - 12), -d / 2 + 14, s * (w / 2 - 12), d / 2 - 14, 10, MAPLE, 0.75).row(s * (w / 2 - 32), -d / 2 + 14, s * (w / 2 - 32), d / 2 - 14, 12, OAK, 0.8); },
  theatre(g) { const { w } = g; g.area('asphalt', box(w / 2 - 24, 0, 42, g.d - 12)); g.row(-w / 2 + 8, g.d / 2 - 5, w / 2 - 50, g.d / 2 - 5, 12, OAK, 0.75); },
  airport(g) {
    const { w, d } = g, y = airfield(g.site);
    for (const r of y.runways) { g.area('runway', box(0, r.v, y.long, 60)); g.area('apron', box(0, r.taxi, y.long, 28)); for (let k = 0; k <= 6; k++) g.path(26, [[(k / 6 - 0.5) * (y.long - 40), r.v + Math.sign(r.taxi - r.v) * 29.5], [(k / 6 - 0.5) * (y.long - 40), r.taxi]], 'apron'); }
    // from the outer runway's taxiway over to the inner runway, at both ends
    for (const [a, b] of [[0, 1], [3, 2]]) for (const s of [-1, 1]) if (y.runways[a] && y.runways[b]) g.path(30, [[s * (y.long / 2 - 20), y.runways[a].taxi], [s * (y.long / 2 - 20), y.runways[b].v + Math.sign(y.runways[a].taxi - y.runways[b].v) * 29.5]], 'apron');
    g.area('apron', box(y.apron.u, 0, y.apron.w, y.apron.d));
    g.area('asphalt', box(-w / 2 + 120, 0, 220, y.apron.d - 60));
    for (const s of [-1, 1]) for (const r of [0, 1]) g.path(26, [[y.apron.u + s * (y.apron.w / 2 - 20), (r ? 1 : -1) * y.apron.d / 2], [y.apron.u + s * (y.apron.w / 2 - 20), (r ? 1 : -1) * (Math.abs(y.runways[r ? 2 : 1].v))]], 'apron');
    void d;
  },
  park(g) {
    const { w, d, site } = g;
    if (site.kind === 'games') {
      // a plaza with the fountain at its south end, a great lawn, walks of brick
      g.area('paved', box(0, d / 2 - 46, w, 92)).area('stone', disc(-34, d / 2 - 46, 27, 40)).area('water', box(56, d / 2 - 30, 46, 14));
      g.path(8, [[-w / 2, d / 2 - 96], [w / 2, d / 2 - 96]], 'paved').path(6, [[-w / 2 + 14, -d / 2], [-w / 2 + 14, d / 2 - 90]], 'paved').path(6, [[w / 2 - 14, -d / 2], [w / 2 - 14, d / 2 - 90]], 'paved').path(5, [[-w / 2, -d / 2 + 16], [w / 2, -d / 2 + 16]], 'paved');
      g.area('stone', box(0, -d / 2 + 44, 40, 24));
      g.row(-w / 2 + 6, -d / 2 + 26, -w / 2 + 6, d / 2 - 104, 11, OAK, 1).row(w / 2 - 6, -d / 2 + 26, w / 2 - 6, d / 2 - 104, 11, OAK, 1).row(-w / 2 + 22, -d / 2 + 26, -w / 2 + 22, d / 2 - 104, 13, MAPLE, 0.9).row(w / 2 - 22, -d / 2 + 26, w / 2 - 22, d / 2 - 104, 13, MAPLE, 0.9);
      for (const s of [-1, 1]) g.row(s * (w / 2 - 7), d / 2 - 84, s * (w / 2 - 7), d / 2 - 8, 11, OAK, 0.85);
      return;
    }
    if (site.kind === 'graves') {
      for (let i = -2; i <= 2; i++) g.path(3.4, curve([[i * w / 5.4, -d / 2 + 6], [i * w / 5.4 + 7, -d / 6], [i * w / 5.4 - 6, d / 6], [i * w / 5.4, d / 2 - 6]]), 'gravel');
      for (let j = -2; j <= 2; j++) g.path(j ? 3 : 5, [[-w / 2 + 6, j * d / 5.4], [w / 2 - 6, j * d / 5.4]], j ? 'gravel' : 'paved');
      g.keep(...TOMBS.map(([u, v]) => box(u, v, 11, 11)), box(0, -d / 2 + 34, 26, 22)); g.area('paved', disc(0, 0, 13)); g.scatter(17, (u, v) => (Math.hypot(u, v) < 20 ? 0 : 0.34), [OAK, OAK, MAPLE, LIVEOAK], [1, 1.7]);
      return;
    }
    // the meadow, the lake with its boathouse, the oval, and paths that wander between
    const lake = curve([[70, 250], [150, 214], [230, 250], [280, 200], [262, 120], [190, 90], [120, 120], [64, 160], [30, 214]], true).map(([u, v]) => [u * w / 667, v * d / 835]);
    g.area('water', lake).area('sand', box(-w / 2 + 92, d / 2 - 90, 34, 18));
    const s = (l) => curve(l.map(([u, v]) => [u * w / 667, v * d / 835]));
    g.path(7, s([[-333, 60], [-210, 40], [-90, 72], [10, 40], [120, 40], [230, 30], [333, 56]]), 'asphalt').path(5, s([[-150, 417], [-170, 300], [-110, 190], [-90, 72], [-130, -60], [-110, -190], [-20, -290], [40, -417]]), 'asphalt');
    g.path(4, s([[20, 417], [24, 320], [0, 240], [8, 150], [60, 84], [120, 40]])).path(4, s([[333, 330], [230, 300], [110, 290], [24, 320]])).path(4, s([[230, 30], [250, -90], [190, -220], [60, -260], [-20, -290]])).path(4, s([[-333, -230], [-230, -200], [-110, -190]])).path(3.5, s([[333, -200], [260, -170], [250, -90]]));
    g.keep(box(212, 78, 46, 30), box(-60, 118, 40, 26), box(180, -290, 60, 44), box(-20, 330, 34, 24)); g.area('clay', disc(-230 * w / 667, 300 * d / 835, 34)).area('asphalt', box(-232 * w / 667, 160 * d / 835, 76, 74));
    const meadow = (u, v) => Math.hypot((u - 70 * w / 667) / 130, (v + 100 * d / 835) / 120) < 1 || Math.hypot((u + 235 * w / 667) / 80, (v + 70 * d / 835) / 110) < 1;
    g.scatter(15.5, (u, v) => (meadow(u, v) ? 0.015 : 0.22 + 0.5 * (0.5 + 0.5 * Math.sin(u / 47 + 2) * Math.cos(v / 61))), [OAK, OAK, OAK, MAPLE, PINE, BIRCH], [0.85, 1.7]);
  },
};
// the halls of a campus: [kind, u, v, across, deep, high, name]
export const HALLS = [
  ['tower', -72, -140, 52, 40, 15, 'ADMINISTRATION'], ['brick', -72, -232, 110, 44, 17, 'CHEMISTRY'], ['brick', -226, -48, 128, 40, 16, 'MECHANICAL ENGINEERING'], ['modern', -246, -236, 130, 76, 24, 'INSTITUTE OF MATERIALS'],
  ['brick', 78, -140, 92, 40, 16, 'PHYSICS'], ['brick', 78, -232, 104, 44, 17, 'MATHEMATICS'], ['brick', 226, -48, 128, 40, 16, 'CIVIL ENGINEERING'], ['modern', 246, -236, 130, 76, 28, 'COMPUTING'],
  ['library', -78, 132, 92, 44, 19, 'LIBRARY'], ['brick', -226, 48, 128, 40, 15, 'AEROSPACE'], ['modern', -246, 236, 130, 76, 20, 'STUDENT CENTER'], ['brick', -117, 246, 54, 90, 14, 'GLENN HALL'],
  ['brick', 78, 132, 92, 44, 16, 'ELECTRICAL ENGINEERING'], ['brick', 226, 48, 128, 40, 15, 'BIOLOGY'], ['brick', 246, 236, 130, 60, 18, 'TOWERS HALL'], ['brick', 117, 246, 54, 90, 14, 'HARRIS HALL'],
];
// where the family tombs of a cemetery stand
export const TOMBS = Array.from({ length: 22 }, (_, i) => [(i % 6 - 2.5) * 68 + 16, (Math.floor(i / 6) - 1.5) * 74 + (i % 2) * 14 + 10]);
const BASE = { park: 'grass', campus: 'grass', capitol: 'lawn', gallery: 'lawn', airport: 'grass', mall: 'asphalt', tower: 'stone', arena: 'stone', hall: 'concrete' };

// where the runways, taxiways and apron of an airport lie: the model draws the same
export function airfield(site) {
  const { w, d } = site, long = w - 120, n = site.runways.length, out = d / 2 - 90, runways = [-out, -out + 305, out - 305, out].slice(0, 4).filter((_, i) => i < n).map((v, i) => ({ v, taxi: v + (i % 2 ? 1 : i === 0 ? 1 : -1) * 0, names: site.runways[i] }));
  runways.forEach((r, i) => { r.taxi = i < 2 ? (i ? r.v + 130 : r.v + 150) : i === 2 ? r.v - 130 : r.v - 150; });
  return { long, runways, apron: { u: 120, w: w - 420, d: (out - 305) * 2 - 330 } };
}

const made = new Map();
export function plan(site) {
  if (!made.has(site.id)) { const g = new Ground(site, site.kind === 'crowns' ? 'lawn' : BASE[site.model] || 'paved'); PLANS[site.model]?.(g); made.set(site.id, g); }
  return made.get(site.id);
}

// all of it, on a canvas already set to metres
export function paint(g, site) {
  const p = plan(site), [w, n, e, s] = site.rim || [3, 3, 3, 3];
  g.save(); g.translate(site.x, site.z); g.rotate(site.turn); g.fillStyle = PAINT[p.base]; g.fillRect(-site.w / 2 - w, -site.d / 2 - n, site.w + w + e, site.d + n + s);
  for (const a of p.areas) { g.beginPath(); a.ring.forEach(([u, v], i) => (i ? g.lineTo(u, v) : g.moveTo(u, v))); g.closePath(); g.fillStyle = PAINT[a.kind]; g.fill(); }
  g.lineCap = 'butt'; g.lineJoin = 'round';
  for (const a of p.paths) { g.beginPath(); a.line.forEach(([u, v], i) => (i ? g.lineTo(u, v) : g.moveTo(u, v))); g.lineWidth = a.wide; g.strokeStyle = PAINT[a.kind]; g.stroke(); }
  g.restore();
}

// its trees on the map: [x, z, size]
export function* planted(site) { const c = Math.cos(site.turn), s = Math.sin(site.turn); for (const [u, v, size] of plan(site).trees) yield [site.x + u * c - v * s, site.z + u * s + v * c, size]; }

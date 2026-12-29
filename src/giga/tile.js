// A square of the giga map, made from nothing: ground, water, roads, lots and
// towers. Runs in the map workers and hands back the same shape of thing as a
// square read from the survey (state-worker.js).
import { clip } from './clip.js';
import { Land, step, mix, clamp, noise, chance, ground, woods, warmth, Lines, lie, tropic } from './land.js';
import { crop, drained, ORCHARD, TILLED, TILTH } from './crops.js';
import { Towns } from './towns.js';
import { Library } from '../homes/library.js';
import { Soup, block, boxed } from '../bldgen/stand.js';
import { HIGH } from '../scale.js';
import { net } from './net.js';
import { ramps, RAMP, RUN, EASE } from './junctions.js';
import { Decks, upAt } from './decks.js';
import { raise } from './viaduct.js';
import { outside } from './sights.js';
import { paint, planted } from '../sights/plan.js';

// how far a spot is from the drive that leads up to a landmark
const drive = (s, x, z) => { const c = Math.cos(s.turn), n = Math.sin(s.turn), u = (x - s.x) * c + (z - s.z) * n, v = (z - s.z) * c - (x - s.x) * n; return Math.hypot(u, Math.max(0, s.d / 2 - v, v - s.d / 2 - s.drive)); };
const LOT = 9;             // numbers to a lot (towns.js)
const GRID = 129, PIECES = 6, CELLS = 8, PIXELS = 256, FAR_PIXELS = 256;
let land = null, towns = null, decks = null, waiting = null, REAL = new Set(), LINKS = [], SIZE = 1, SIGHTS = [];

export const ready = () => (waiting ||= (async () => {
  const [sheet, up, giga, recipes, real, links, exits, sights, spans] = await Promise.all([...['/freehaven/giga/land.bin', '/freehaven/giga/decks.bin'].map((u) => fetch(u).then((r) => r.arrayBuffer())), ...['/freehaven/giga/giga.json', '/freehaven/recipes/buildings.json', '/freehaven/giga/real.json', '/freehaven/giga/links.json', '/freehaven/giga/exits.json', '/freehaven/giga/sights.json', '/freehaven/giga/spans.json'].map((u) => fetch(u).then((r) => r.json()))]);
  giga.roads.push(...links);
  LINKS = links.map(([, , f]) => Array.from({ length: f.length / 2 }, (_, i) => [f[i * 2], f[i * 2 + 1]]));
  SIGHTS = sights; land = new Land(new Int16Array(sheet), giga).level(sights); decks = new Decks(new Int32Array(up), spans);
  REAL = new Set(real.map((k) => k.join()));
  SIZE = 2048 * 2.4;
  towns = new Towns(giga, land, new Library(recipes), (x, z) => REAL.has(`${Math.floor(x / SIZE)},${Math.floor(z / SIZE)}`), exits, sights);
})());
export const plan = () => ({ towns, land, decks, links: LINKS });

// the building recipes were changed: other sizes, other streets
export async function recipes(all) { await ready(); towns.library = new Library(all); }

// the roads out of the city, where they cross the survey's own squares: level
// enough to drive, on a bank through the water
export function bank(heights, grid, ix, iz, size) {
  const x0 = ix * size, z0 = iz * size, gap = size / (grid - 1), at = (x, z) => heights[clamp(Math.round((z - z0) / gap), 0, grid - 1) * grid + clamp(Math.round((x - x0) / gap), 0, grid - 1)];
  const near = new Lines(200);
  for (const pts of LINKS) {
    if (!pts.some(([x, z]) => x > x0 - 100 && z > z0 - 100 && x < x0 + size + 100 && z < z0 + size + 100)) continue;
    const y = pts.map(([x, z]) => Math.max(at(x, z), 2.2));
    for (let i = 1; i < pts.length; i++) near.add(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], 80, { y0: y[i - 1], y1: y[i] });
  }
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
    const x = x0 + i * gap, z = z0 + j * gap;
    let best = 1e9, bed = 0;
    for (const s of near.near(x, z) || []) { const k = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2, 0, 1), d = Math.hypot(x - s.ax - s.dx * k, z - s.az - s.dz * k); if (d < best) { best = d; bed = mix(s.about.y0, s.about.y1, k); } }
    if (best < 80) heights[j * grid + i] = mix(bed, heights[j * grid + i], step(42, 78, best));
  }
}

// the outermost ground of a surveyed square, eased into the country next to it.
// `edge` says which sides are open: west, east, north, south
export function join(heights, grid, ix, iz, size, [w, e, n, s]) {
  const gap = size / (grid - 1), reach = 190;
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
    const d = Math.min(w ? i * gap : 1e9, e ? (grid - 1 - i) * gap : 1e9, n ? j * gap : 1e9, s ? (grid - 1 - j) * gap : 1e9);
    if (d >= reach) continue;
    const a = land.at(ix * size + i * gap, iz * size + j * gap, {}), y = a.water != null ? a.water - 0.4 : a.y;
    heights[j * grid + i] = mix(y, heights[j * grid + i], step(0, reach, d));
  }
}

// how high a road lies: the ground along it, smoothed so that it neither dips nor kicks
function graded(lines) {
  return lines.map((l) => {
    const y = l.pts.map(([x, z]) => { const a = land.at(x, z, {}); return a.water != null ? Math.max(a.y, a.water + 2.4) : a.y; });
    return { ...l, y: y.map((v, i) => { let sum = 0, n = 0; for (let k = -3; k <= 3; k++) { const at = clamp(i + k, 0, y.length - 1), w = 4 - Math.abs(k); sum += y[at] * w; n += w; } return Math.max(sum / n, l.road.kind ? 1.6 : 2); }) };
  }).map((l) => {
    // level with the interstate where it is about to go over one
    for (const j of towns.bent.get(l.road.id * 4096 + l.i) || []) l.y = l.y.map((v, k) => mix(j.y, v, step(RUN + 20, EASE, Math.abs((l.pts[k][0] - j.x) * j.gx + (l.pts[k][1] - j.z) * j.gz))));
    return l;
  });
}

export async function tile(data, survey) {
  await ready();
  return data.level ? farther(data, survey) : near(data);
}

function near({ level, ix, iz, size, fx = 0, fz = 0, beside }) {
  const grid = GRID, half = size / 2, gap = size / (grid - 1), x0 = ix * size + fx, z0 = iz * size + fz, ox = x0 + half, oz = z0 + half;
  const heights = new Float32Array(grid * grid), spots = new Array(grid * grid), roads = graded(towns.highways(x0, z0, x0 + size, z0 + size, 380));
  const near = new Lines(200);
  // a road on columns needs no bank through the water
  const drowned = ([x, z]) => land.at(x, z, {}).water != null, afloat = (r, p, q) => { const up = r.deck && upAt(r.deck, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); return up && up.up > 0.6 && (drowned(p) || drowned(q) || drowned([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])); };
  for (const r of roads) r.deck = decks.line(r);
  for (const r of roads) for (let i = 1, { pts, y, road } = r; i < pts.length; i++) if (!afloat(r, pts[i - 1], pts[i])) near.add(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], 190, { y0: y[i - 1], y1: y[i], half: road.width / 2 + 9 });
  const over = towns.junctions.near(x0, z0, x0 + size, z0 + size, 700).filter((j) => j.over), drops = towns.junctions.near(x0, z0, x0 + size, z0 + size, 700, towns.junctions.low);
  for (const j of over) for (const r of ramps(j)) for (let i = 1, n = r.pts.length - 1; i <= n; i++) near.add(...r.pts[i - 1], ...r.pts[i], 190, { y0: mix(r.y0, r.y1, (i - 1) / n), y1: mix(r.y0, r.y1, i / n), half: RAMP / 2 + 7 });
  let wet = false;
  // the ground at a spot, levelled where a road runs
  const lay = (x, z, a) => {
    let y = a.y, best = 1e9, bed = 0, wide = 0;
    for (const s of near.near(x, z) || []) { const k = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2, 0, 1), d = Math.hypot(x - s.ax - s.dx * k, z - s.az - s.dz * k); if (d < best) { best = d; bed = mix(s.about.y0, s.about.y1, k); wide = s.about.half; } }
    if (best < 190) y = mix(bed - 0.05, y, step(wide + 24, wide + 40 + Math.min(110, Math.abs(y - bed) * 2.2), best));
    return y;
  };
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
    const x = x0 + i * gap, z = z0 + j * gap, a = (spots[j * grid + i] = land.at(x, z, {}));
    let y = lay(x, z, a);
    if (a.water != null) { if (y > a.water) a.water = null; else wet = true; }
    // shallow where it meets the survey's painted rivers
    if (beside && a.water != null) { const d = Math.min(beside[0] ? i * gap : 1e9, beside[1] ? (grid - 1 - i) * gap : 1e9, beside[2] ? j * gap : 1e9, beside[3] ? (grid - 1 - j) * gap : 1e9); if (d < 190) y = mix(a.water - 0.4, y, step(0, 190, d)); }
    heights[j * grid + i] = a.y = y;
  }
  const sample = (x, z) => {
    const c = clamp((x + half) / gap, 0, grid - 1.001), r = clamp((z + half) / gap, 0, grid - 1.001);
    return lie(heights, grid, c, r);
  };
  const side = size / PIECES, cellOf = (x, z) => clamp(Math.floor((z + half) / side), 0, PIECES - 1) * PIECES + clamp(Math.floor((x + half) / side), 0, PIECES - 1);
  const full = Array.from({ length: 36 }, () => new Soup()), far = Array.from({ length: 36 }, () => new Soup()), walls = Array.from({ length: 36 }, () => []), records = Array.from({ length: 36 }, () => []), lots = Array.from({ length: 36 }, () => []);

  // the highways, cut at the edge of the square, and the streets
  const lines = [], put = (pts, width, name, walk, main) => { if (pts.length > 1) lines.push([1, +width.toFixed(1), 0, name.toUpperCase(), pts.flatMap(([x, z]) => [x - fx, z - fz]), walk, main]); };
  // the lesser road is left out where it is a bridge or the way up to one
  const beyond = (pts, road) => { const own = over.filter((j) => j.small === road.id); if (!own.length) return [pts]; const runs = [[]]; for (const p of pts) { if (own.some((j) => Math.hypot(p[0] - j.x, p[1] - j.z) < RUN + 8)) { if (runs.at(-1).length) runs.push([]); } else runs.at(-1).push(p); } return runs.filter((r) => r.length > 1); };
  const raised = new Map(roads.map((r) => [r, r.deck])), high = [];
  const down = (r) => { const line = raised.get(r); if (!line) return beyond(r.pts, r.road); const runs = [[]], up = []; line.forEach((p, k) => { const v = [p.x, p.z], next = line[k + 1]; if (p.y == null) { runs.at(-1).push(v); return; } if (k && line[k - 1].y == null) { runs.at(-1).push(v); up.push([]); } else if (!k) up.push([]); up.at(-1).push(v); if (next && next.y == null) { runs.push([v]); } }); high.push(...up.filter((l) => l.length > 1)); return runs.filter((l) => l.length > 1); };
  for (const r of roads) for (const part of down(r)) for (const run of clip(part, x0, z0, size)) put(run, r.road.width, r.road.name, 0, 1);
  let streets = towns.streets(x0, z0, x0 + size, z0 + size);
  const built = towns.built(x0, z0, x0 + size, z0 + size);
  streets = streets.filter((s) => {
    const mx = (s.a.x + s.b.x) / 2, mz = (s.a.z + s.b.z) / 2;
    // the little ones stop short of an interstate
    if (!s.main && roads.some((r) => !r.road.kind && r.pts.some(([x, z]) => Math.hypot(x - mx, z - mz) < 130) && !(raised.get(r) && [[s.a.x, s.a.z], [mx, mz], [s.b.x, s.b.z]].every(([x, z]) => { const q = upAt(raised.get(r), x, z); return q.up > 0.97 || q.off > 180; })))) return false;
    // nor through the foot of a ramp
    if (!s.main && drops.some((j) => Math.hypot(j.x - mx, j.z - mz) < 235)) return false;
    if (over.some((j) => Math.hypot(j.x - mx, j.z - mz) < 300)) return false;
    put([[s.a.x, s.a.z], [s.b.x, s.b.z]], s.width, s.name, s.walk, s.main ? 1 : 0);
    return true;
  });
  // the grounds of whatever this city is known by
  const sights = SIGHTS.filter((s) => outside(s, ox, oz) < half * 1.5 + (s.drive || 0));
  // nobody lives on the ground of a landmark out in the country, or under a pier
  const free = SIGHTS.filter((s) => s.wild && outside(s, ox, oz) < half * 1.5 + 60);
  if (free.length) { const { lots } = built; let n = 0; for (let i = 0; i < lots.length; i += LOT) if (!free.some((s) => outside(s, lots[i], lots[i + 1]) < (s.sea ? 9 : 18) || (s.drive && drive(s, lots[i], lots[i + 1]) < 16))) { if (n !== i) for (let k = 0; k < LOT; k++) lots[n + k] = lots[i + k]; n += LOT; } lots.length = n; const t = built.trees; n = 0; for (let i = 0; i < t.length; i += 3) if (!free.some((s) => outside(s, t[i], t[i + 1]) < 3 || (s.drive && drive(s, t[i], t[i + 1]) < 6))) { t[n] = t[i]; t[n + 1] = t[i + 1]; t[n + 2] = t[i + 2]; n += 3; } t.length = n; }
  for (const s of sights) if (!s.sea) for (const [x, z, size_] of planted(s)) if (x >= x0 && x < x0 + size && z >= z0 && z < z0 + size) built.trees.push(x, z, size_);
  const paths = net({ towns, roads, streets, over, drops, decks, x0, z0, size, fx, fz });
  const viaducts = raise({ roads, drops, towns, decks, streets, ground: (x, z) => (x >= x0 && x <= x0 + size && z >= z0 && z <= z0 + size ? sample(x - ox, z - oz) : lay(x, z, land.at(x, z, {}))), x0, z0, size, fx, fz });

  // library models, a few numbers each: where, how high, which way, which, its colours
  const { lots: L, trees: T } = built;
  for (let i = 0; i < L.length; i += LOT) { const x = L[i] - ox, z = L[i + 1] - oz; const m = towns.library.list[L[i + 3]], c = Math.cos(L[i + 2]) , s = Math.sin(L[i + 2]), hw = m.wide / 2, hd = m.d / 2; let y = -1e9; for (const [a, b] of [[0, 0], [-hw, hd], [hw, hd], [-hw, -hd], [hw, -hd], [0, hd + 3]]) y = Math.max(y, sample(x + a * c + b * s, z - a * s + b * c)); lots[cellOf(x, z)].push(x, z, y - 0.04, L[i + 2], L[i + 3], L[i + 4], L[i + 5], L[i + 6], L[i + 7], L[i + 8]); }
  // a square on the state line is Georgia's if any of it is: Columbus and St. Marys stand on the river that makes it
  const [hx, hz] = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.9], [0, 1.9], [-1.9, 0], [1.9, 0], [-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]].map(([a, b]) => [ox + a * size / 4, oz + b * size / 4]).reduce((best, [x, z]) => { const s = land.state(x, z), of = s === towns.deep ? 2 : s === towns.sunny ? 1 : 0; return of > best[2] ? [x, z, of] : best; }, [ox, oz, 0]);
  const middle = land.at(hx, hz, {}), region = towns.region(land.state(hx, hz), hx, hz), south = ['georgia', 'lowcountry', 'highland'].includes(region) ? { region, low: middle.y < 135, clay: region !== 'lowcountry' } : ['florida', 'northflorida', 'keys'].includes(region) ? { region, low: 'FL' } : null;
  if (south) orchards(T, roads, land, x0, z0, size, south.low);
  const trees = new Float32Array(T.length / 3 * 4);
  for (let i = 0, n = 0; i < T.length; i += 3) { const x = T[i] - ox, z = T[i + 1] - oz; trees[n++] = x; trees[n++] = z; trees[n++] = sample(x, z); trees[n++] = T[i + 2]; }
  // the middles of cities go through the city's own generator
  for (const t of built.towers) {
    const ring = t.ring.map(([x, z]) => [x - ox, z - oz]), cx = t.x - ox, cz = t.z - oz, floor = Math.min(...ring.map(([x, z]) => sample(x, z))), cell = cellOf(cx, cz), lot = { ...t, ring }, home = [Math.floor((t.x - fx) / 64), Math.floor((t.z - fz) / 64)];
    records[cell].push(home[0], home[1], t.height, t.floors, t.style, ...t.rgb, t.seed, ring.length, ...ring.flatMap(([x, z]) => [x + ox - fx, z + oz - fz]));
    block(full[cell], lot, floor - 1.5, floor, home, (x, z, nx, nz) => t.style >= 128);
    if (t.height >= 24) block(far[cell], lot, floor - 1.5, floor, home, null);
    ring.forEach((a, i) => { const e = ring[(i + 1) % ring.length]; walls[cell].push(a[0] + ox - fx, a[1] + oz - fz, e[0] + ox - fx, e[1] + oz - fz, floor + t.height); });
  }

  // ---- the ground as it is seen ----
  const px = PIXELS, image = new Uint8ClampedArray(px * px * 4), col = [], a = {}, woodsAt = new Uint8Array(px * px);
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
    const c = (i + 0.5) / px * (grid - 1), r = (j + 0.5) / px * (grid - 1), m = Math.floor(c), n = Math.floor(r), u = c - m, v = r - n, k = n * grid + m, p = spots[k], q = spots[k + 1], s = spots[k + grid], t = spots[k + grid + 1];
    for (const f of ['y', 'wet', 'amp', 'sea', 'flat', 'marsh', 'bare', 'bog', 'grove', 'wood']) a[f] = (p[f] * (1 - u) + q[f] * u) * (1 - v) + (s[f] * (1 - u) + t[f] * u) * v;
    a.water = null;
    const x = x0 + (i + 0.5) / px * size, z = z0 + (j + 0.5) / px * size, steep = Math.hypot(q.y - p.y, s.y - p.y) / gap;
    ground(x, z, a, steep, col);
    // cypress stand in a swamp, but nothing grows in a lake
    const level = Math.max(p.water ?? -1e9, q.water ?? -1e9, s.water ?? -1e9, t.water ?? -1e9);
    const w = a.y < level + 0.35 && a.bog < 0.2 && a.grove < 0.3 ? 0 : woods(x, z, a, steep), o = (j * px + i) * 4;
    woodsAt[j * px + i] = w * 255;
    const dark = step(0.3, 0.8, w) * 0.8, leaf = 0.86 + 0.28 * chance(i, j, ix * 7 + iz);
    image[o] = mix(col[0], 54 * leaf, dark); image[o + 1] = mix(col[1], 68 * leaf, dark); image[o + 2] = mix(col[2], 38 * leaf, dark); image[o + 3] = 255;
  }
  const canvas = new OffscreenCanvas(1024, 1024), g = canvas.getContext('2d', { willReadFrequently: true }), small = new OffscreenCanvas(px, px);
  small.getContext('2d').putImageData(new ImageData(image, px, px), 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, 1024, 1024);
  const k = 1024 / size;
  g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
  // the middle of a city is paved from wall to wall
  for (const p of towns.near(ox, oz, half * 1.5)) if (p.city) { const wash = g.createRadialGradient(p.x, p.z, p.core * 0.75, p.x, p.z, p.core * 2.6); wash.addColorStop(0, 'rgba(138,135,128,.94)'); wash.addColorStop(0.45, 'rgba(136,133,124,.6)'); wash.addColorStop(1, 'rgba(130,130,112,0)'); g.fillStyle = wash; g.beginPath(); for (const ring of towns.paved(p, x0, z0, x0 + size, z0 + size, p.core * 2.8)) { ring.forEach((c, i) => (i ? g.lineTo(c.x, c.z) : g.moveTo(c.x, c.z))); g.closePath(); } g.fill(); }
  // fields along the country roads, and what is on them: pasture, hay, wheat, corn
  const here = middle, heat = warmth(oz, here.y), fields = [], tilled = south ? (here.amp < 200 ? TILLED : here.amp < 420 ? 0 : -0.4) : here.wet <= 0.2 ? -9 : here.amp < 160 ? 0.25 : here.amp < 420 ? -0.05 : -0.4;
  for (const { road, pts } of roads) if (road.kind) for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az) || 1;
    for (const side of [1, -1]) {
      const sort = noise((ax + bx) / 1240, (az + bz) / 1240, 41 + side); if (sort >= tilled) continue;
      const q = { x: ax, z: az, l, side, half: road.width / 2, turn: Math.atan2(bz - az, bx - ax) }; fields.push(q);
      if (south) { if (land.at((ax + bx) / 2, (az + bz) / 2, {}).y < drained(south.low)) continue; const kind = crop((ax + bx) / 2, (az + bz) / 2, side, sort, south.low), [ink, deep] = TILTH[kind] || []; if (ink) { g.save(); g.translate(q.x, q.z); g.rotate(q.turn); g.fillStyle = ink; g.fillRect(-0.5, side > 0 ? q.half + 8 : -q.half - 8 - deep, l + 1, deep); g.restore(); } continue; }
      if (sort > 0.05) continue;
      const ink = sort > -0.22 ? 'rgba(158,146,88,.75)' : heat < 0.8 && sort < -0.42 && here.wet > 0.35 ? 'rgba(92,84,52,.9)' : 'rgba(172,148,88,.9)', deep = sort > -0.22 ? 52 : 23;
      g.save(); g.translate(q.x, q.z); g.rotate(q.turn); g.fillStyle = ink; g.fillRect(-0.5, side > 0 ? q.half + 10 : -q.half - 10 - deep, l + 1, deep); g.restore();
    }
  }
  for (const q of built.greens) { g.save(); g.translate(q.x, q.z); g.rotate(q.yaw); g.fillStyle = q.sort === 'graves' ? 'rgb(112,118,78)' : 'rgb(98,114,60)'; g.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); g.restore(); }
  // lawns and car parks round what is built, then the roads. Where it is dry they are half straw
  const damp = clamp(spots[Math.floor(spots.length / 2)].wet * 1.6 + 0.3, 0, 1), lawn = `rgba(${mix(150, 88, damp) | 0},${mix(136, 112, damp) | 0},${mix(92, 50, damp) | 0},.86)`;
  for (let i = 0; i < L.length; i += LOT) {
    const m = towns.library.list[L[i + 3]];
    g.save(); g.translate(L[i], L[i + 1]); g.rotate(-L[i + 2]);
    if (m.lot || m.party) { g.fillStyle = m.party ? '#77746d' : '#4c4d50'; g.fillRect(-m.wide / 2 - 4, -m.d / 2 - 4, m.wide + 8, m.d + 8 + L[i + 5]); } else { g.fillStyle = lawn; g.fillRect(-m.wide / 2 - 4, -m.d / 2 - 12, m.wide + 8, m.d + 14 + L[i + 5]); }
    g.fillStyle = '#5d5853'; g.fillRect(-m.w / 2, -m.d / 2, m.w, m.d);
    g.restore();
  }
  for (const t of built.towers) { g.beginPath(); t.ring.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.fillStyle = '#6d6a66'; g.fill(); }
  for (const s of sights) if (!s.sea) paint(g, s);
  g.lineCap = 'butt'; g.lineJoin = 'round';
  // bare earth under a viaduct, where no rain falls
  for (const [wide, colour] of [[38, 'rgba(118,112,99,.8)'], [30, 'rgba(104,99,90,.9)']]) { g.lineWidth = wide; g.strokeStyle = colour; for (const l of high) { g.beginPath(); l.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.stroke(); } }
  g.lineCap = 'round';
  // red clay shows along the edge of a country road
  if (south?.clay) for (const [grow, colour] of [[9, 'rgba(168,104,68,.35)'], [4.5, 'rgba(162,92,58,.6)']]) for (const [, width, , , flat, walk] of lines) { if (walk || width > 14) continue; g.beginPath(); for (let i = 0; i < flat.length; i += 2) (i ? g.lineTo(flat[i] + fx, flat[i + 1] + fz) : g.moveTo(flat[i] + fx, flat[i + 1] + fz)); g.lineWidth = width + grow; g.strokeStyle = colour; g.stroke(); }
  for (const [grow, colour] of [[1, '#8f8d86'], [0, '#46484c']]) for (const [, width, , , flat, walk] of lines) {
    if (grow && !walk) continue;
    g.beginPath();
    for (let i = 0; i < flat.length; i += 2) (i ? g.lineTo(flat[i] + fx, flat[i + 1] + fz) : g.moveTo(flat[i] + fx, flat[i + 1] + fz));
    g.lineWidth = width + grow * walk * 2; g.strokeStyle = colour; g.stroke();
  }
  g.strokeStyle = '#46484c'; g.lineWidth = RAMP; for (const j of over) for (const { pts } of ramps(j)) { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.stroke(); }
  const picture = g.getImageData(0, 0, 1024, 1024).data;

  // what grows here: conifers in the cold, palms where it never freezes
  const mid = land.at(ox, oz, {}), warm = warmth(oz, mid.y), climate = { warm, home: towns.states[land.state(hx, hz)]?.id, damp: mid.wet, spruce: clamp(step(0.62, 0.35, warm) * 0.9 + 0.05, 0, 0.95), birch: step(0.6, 0.3, warm) * 0.3, pine: clamp(step(0.5, 0.2, warm) * 0.9 + step(200, 900, mid.amp) * 0.5, 0.04, 1), palm: step(0.76, 0.86, warm) * 0.75, wild: step(0.8, 0.9, warm) * step(0.5, 0.2, mid.sea) * 0.3 + 0.02 };
  // Georgia: loblolly over red clay, live oaks by the sea, cypress where it is under water
  if (south?.low === 'FL') {
    const kz = oz / 1000, by = mid.sea < 14 || (land.isles || []).some((i) => i.sort && Math.hypot((i.a[0] + i.b[0]) / 2 - ox / 1000, (i.a[1] + i.b[1]) / 2 - kz) < 12), bog = land.swamps.some(([px, pz, r]) => Math.hypot(ox / 1000 - px, kz - pz) < r * 1.1) || spots.some((s) => s.grove > 0.3 && s.y > 1.1), hot = step(1040, 1200, kz);
    climate.south = south; climate.mix = FLORA(south.region, hot, by, bog); climate.mix.tide = kz > 1058;
  } else if (south) {
    const shore = step(75, 30, mid.sea), bog = land.swamps.some(([px, pz, r]) => Math.hypot(ox / 1000 - px, (oz / 1000 - pz) / 1.3) < r * 1.05), { region: at } = south;
    climate.south = { ...south, lob: at === 'highland' ? 0.12 : bog ? 0.3 : 0.52 - 0.12 * shore, live: 0.02 + 0.2 * shore + (south.low ? 0.03 : 0), cyp: bog ? 0.42 : south.low ? 0.03 : 0, own: at === 'highland' ? 0 : 0.12 + 0.6 * shore, ownlob: 0.14 };
    climate.pine = at === 'highland' ? 0.18 : 0.02; climate.spruce = 0.3; climate.birch = 0.04; climate.palm = at === 'lowcountry' ? 0.12 * step(50, 20, mid.sea) : 0; climate.wild = at === 'lowcountry' ? 0.05 * step(40, 12, mid.sea) : 0;
  }
  // how thick the woods stand, with the yards cleared
  const cover = new OffscreenCanvas(1024, 1024), h = cover.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < px * px; i++) { image[i * 4] = woodsAt[i]; image[i * 4 + 3] = 255; }
  small.getContext('2d').putImageData(new ImageData(image, px, px), 0, 0);
  h.drawImage(small, 0, 0, 1024, 1024);
  h.setTransform(k, 0, 0, k, -x0 * k, -z0 * k); h.fillStyle = '#000';
  for (let i = 0; i < L.length; i += LOT) { const m = towns.library.list[L[i + 3]]; h.save(); h.translate(L[i], L[i + 1]); h.rotate(-L[i + 2]); h.fillRect(-m.wide / 2 - 5, -m.d / 2 - (m.lot ? 6 : 13), m.wide + 10, m.d + (m.lot ? 10 : 17) + L[i + 5]); h.restore(); }
  // round a farm the ground is open, and so are the fields along a country road (forge/place.js fills them)
  for (let i = 0; i < L.length; i += LOT) if (L[i + 8] > 5) { const r = L[i + 8] === 7 ? 46 : 34, wash = h.createRadialGradient(L[i], L[i + 1], r * 0.72, L[i], L[i + 1], r); wash.addColorStop(0, '#000'); wash.addColorStop(1, 'rgba(0,0,0,0)'); h.fillStyle = wash; h.beginPath(); h.arc(L[i], L[i + 1], r, 0, 7); h.fill(); }
  h.fillStyle = '#000';
  // no wild woods in the middle of a city: what grows there was planted
  for (const p of towns.near(x0 + size / 2, z0 + size / 2, size)) if (p.city) { h.beginPath(); for (const ring of towns.paved(p, x0, z0, x0 + size, z0 + size, p.core * 1.1)) { ring.forEach((c, i) => (i ? h.lineTo(c.x, c.z) : h.moveTo(c.x, c.z))); h.closePath(); } h.fill(); }
  h.beginPath(); for (const t of built.towers) { t.ring.forEach(([x, z], i) => (i ? h.lineTo(x, z) : h.moveTo(x, z))); h.closePath(); } h.fill(); h.strokeStyle = '#000'; h.lineWidth = 14; h.stroke();
  for (const q of built.greens) { h.save(); h.translate(q.x, q.z); h.rotate(q.yaw); h.fillRect(-q.w / 2 - 6, -q.h / 2 - 6, q.w + 12, q.h + 12); h.restore(); }
  for (const s of sights) { h.save(); h.translate(s.x, s.z); h.rotate(s.turn); h.fillRect(-s.w / 2 - 16, -s.d / 2 - 16, s.w + 32, s.d + 32); if (s.drive) h.fillRect(-7, s.d / 2, 14, s.drive); h.restore(); }
  for (const q of fields) { h.save(); h.translate(q.x, q.z); h.rotate(q.turn); h.fillRect(-1, q.side > 0 ? q.half + 4 : -q.half - 66, q.l + 2, 62); h.restore(); }
  // an interchange is mown: grass between the ramps, and nothing against the walls
  h.strokeStyle = '#000'; h.lineJoin = 'round'; h.lineWidth = 62; for (const l of high) { h.beginPath(); l.forEach(([x, z], i) => (i ? h.lineTo(x, z) : h.moveTo(x, z))); h.stroke(); }
  for (const j of over) {
    for (const { pts } of ramps(j)) { h.beginPath(); pts.forEach(([x, z], i) => (i ? h.lineTo(x, z) : h.moveTo(x, z))); h.lineWidth = 30; h.stroke(); h.lineTo(j.x, j.z); h.closePath(); h.fill(); }
    h.lineWidth = 34; h.beginPath(); h.moveTo(j.x - j.gx * RUN, j.z - j.gz * RUN); h.lineTo(j.x + j.gx * RUN, j.z + j.gz * RUN); h.stroke();
  }
  const seen = h.getImageData(0, 0, 1024, 1024).data, wooded = new Uint8Array(1024 * 1024);
  for (let i = 0; i < wooded.length; i++) wooded[i] = seen[i * 4];
  const water = new Uint8Array(px * px);
  if (wet) for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) { const s = spots[Math.round(j / px * (grid - 1)) * grid + Math.round(i / px * (grid - 1))]; water[j * px + i] = s.water != null ? 1 : 0; }
  return { level, ix, iz, size, grid, heights, ...terrain(grid, size, heights), image: new Uint8Array(picture.buffer), pixels: 1024, water, wetPixels: px, bitmap: null, buildings: built.towers.length + L.length / LOT,
    full: full.map((s) => s.done()), far: far.map((s) => s.done()), walls: walls.map((w) => new Float64Array(w)), records: records.map((r) => new Float64Array(r)), lots: lots.map((l) => new Float32Array(l)), roads: paths, dress: lines, viaducts, greens: built.greens.map((q) => ({ ...q, x: q.x - fx, z: q.z - fz })), marsh: spots.some((s) => s.marsh > 0.35) ? Uint8Array.from(spots, (s) => (s.marsh || 0) * 255) : null, over: over.filter((j) => j.x >= x0 && j.x < x0 + size && j.z >= z0 && j.z < z0 + size).map((j) => ({ ...j, wide: towns.roads[j.small].width, name: towns.roads[j.small].name })), trees, woods: wooded, climate,
    pond: wet ? pond(grid, size, spots, heights) : null };
}

// what grows in Florida, as woods.js numbers it: on its own, and round a house
function FLORA(region, hot, by, bog) {
  const OAK = 3, MAPLE = 0, PALM = 2, LIVE = 6, PINE = 7, CYPRESS = 8, SABAL = 9, ROYAL = 10, COCO = 11, CITRUS = 13;
  if (region === 'keys') return { wild: [[MAPLE, 0.36], [SABAL, 0.24], [COCO, 0.2], [PALM, 0.2]], own: [[COCO, 0.44], [SABAL, 0.15], [ROYAL, 0.13], [PALM, 0.14], [MAPLE, 0.14]] };
  const wild = bog ? [[CYPRESS, 0.5], [SABAL, 0.22], [LIVE, 0.16], [PINE, 0.12]] : [[PINE, 0.54 - 0.2 * hot], [LIVE, 0.18], [SABAL, 0.13 + 0.2 * hot], [CYPRESS, 0.06], [OAK, 0.09 - 0.05 * hot], [PALM, 0.05 * hot]];
  const own = region === 'northflorida' ? [[LIVE, 0.4], [SABAL, 0.22], [PINE, 0.15], [OAK, 0.13], [MAPLE, 0.1]] : [[SABAL, 0.24], [ROYAL, 0.1 + 0.1 * hot], [COCO, by ? 0.26 * hot : 0.05 * hot], [PALM, 0.12], [CITRUS, 0.08], [LIVE, 0.2], [MAPLE, 0.08], [SABAL, 1]];
  return { wild, own };
}

// pecans and peaches stand in rows behind the fence of a country road
function orchards(trees, roads, land, x0, z0, size, low) {
  for (const { road, pts } of roads) if (road.kind) for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / l, tz = (bz - az) / l;
    for (const side of [1, -1]) {
      const sort = noise((ax + bx) / 1240, (az + bz) / 1240, 41 + side); if (sort >= TILLED) continue;
      const o = ORCHARD[crop((ax + bx) / 2, (az + bz) / 2, side, sort, low)]; if (!o || land.at((ax + bx) / 2, (az + bz) / 2, {}).y < drained(low)) continue;
      const [gap, tall, kind] = o, n = Math.max(1, Math.round(l / gap));
      for (let off = road.width / 2 + 14; off < road.width / 2 + 62; off += gap) for (let k = 0; k < n; k++) { const s = (k + 0.5) / n * l, x = ax + tx * s - tz * off * side, z = az + tz * s + tx * off * side; if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue; trees.push(x, z, (kind + 1) * 10 + tall / 8.5); }
    }
  }
}

function terrain(grid, size, heights) {
  const position = new Float32Array(grid * grid * 3), uv = new Float32Array(grid * grid * 2);
  for (let j = 0, k = 0; j < grid; j++) for (let i = 0; i < grid; i++, k++) { position.set([(i / (grid - 1) - 0.5) * size, heights[k], (j / (grid - 1) - 0.5) * size], k * 3); uv.set([i / (grid - 1), j / (grid - 1)], k * 2); }
  return { position, uv };
}

// the surface of whatever water lies over the ground
function pond(grid, size, spots, heights) {
  const position = [], index = [], at = new Map(), level = (i, j) => { let best = null; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const s = spots[clamp(j + b, 0, grid - 1) * grid + clamp(i + a, 0, grid - 1)]; if (s.water != null && (best == null || s.water < best)) best = s.water; } return best; };
  const put = (i, j) => { const k = j * grid + i; if (!at.has(k)) { at.set(k, position.length / 4); position.push((i / (grid - 1) - 0.5) * size, level(i, j) ?? 0, (j / (grid - 1) - 0.5) * size, heights[k]); } return at.get(k); };
  for (let j = 0; j < grid - 1; j++) for (let i = 0; i < grid - 1; i++) {
    if (![[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => spots[(j + b) * grid + i + a].water != null)) continue;
    const a = put(i, j), b = put(i + 1, j), c = put(i + 1, j + 1), d = put(i, j + 1);
    index.push(a, d, b, b, d, c);
  }
  return { position: new Float32Array(position), index: new Uint32Array(index) };
}

// what is seen from kilometres off: the lie of the land, water, and tall buildings.
// Round New York City the survey's own squares are laid in
async function farther(data, survey) {
  const { level, ix, iz, size, fx = 0, fz = 0, realCells } = data, grid = 65, half = size / 2, x0 = ix * size + fx, z0 = iz * size + fz, ox = x0 + half, oz = z0 + half, gap = size / (grid - 1);
  const heights = new Float32Array(grid * grid), spots = [], per = size / CELLS;
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) { const a = land.at(x0 + i * gap, z0 + j * gap, {}); if (a.water != null) a.y = Math.min(a.y, a.water - 3); spots.push(a); heights[j * grid + i] = a.y; }
  const px = FAR_PIXELS, image = new Uint8ClampedArray(px * px * 4), col = [], a = {};
  for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
    const x = x0 + (i + 0.5) / px * size, z = z0 + (j + 0.5) / px * size, c = (i + 0.5) / px * (grid - 1), r = (j + 0.5) / px * (grid - 1), o = (j * px + i) * 4;
    land.at(x, z, a);
    const steep = Math.abs(heights[Math.floor(r) * grid + Math.floor(c)] - heights[Math.floor(r) * grid + Math.floor(c) + 1]) / gap * 1.8;
    if (a.water != null) { const t = a.water < 1 ? tropic(x, z) : 0, d = clamp((a.water - a.y) / 10, 0, 1); image[o] = mix(34, mix(104, 22, d), t); image[o + 1] = mix(62, mix(176, 78, d), t); image[o + 2] = mix(82, mix(166, 108, d), t); image[o + 3] = 255; continue; }
    ground(x, z, a, steep, col);
    const dark = step(0.3, 0.8, woods(x, z, a, steep)) * 0.8;
    image[o] = mix(col[0], 54, dark); image[o + 1] = mix(col[1], 68, dark); image[o + 2] = mix(col[2], 38, dark); image[o + 3] = 255;
  }
  const canvas = new OffscreenCanvas(512, 512), g = canvas.getContext('2d', { willReadFrequently: true }), small = new OffscreenCanvas(px, px);
  small.getContext('2d').putImageData(new ImageData(image, px, px), 0, 0);
  g.drawImage(small, 0, 0, 512, 512);
  const k = 512 / size;
  g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
  for (const p of towns.near(ox, oz, half * 1.5)) { const wash = g.createRadialGradient(p.x, p.z, 0, p.x, p.z, p.r); wash.addColorStop(0, 'rgba(118,114,108,.85)'); wash.addColorStop(0.6, 'rgba(112,112,100,.6)'); wash.addColorStop(1, 'rgba(110,112,96,0)'); g.fillStyle = wash; g.beginPath(); g.arc(p.x, p.z, p.r, 0, 7); g.fill(); }
  for (const { road, pts } of towns.highways(x0, z0, x0 + size, z0 + size)) { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.lineWidth = road.kind ? 45 : 90; g.strokeStyle = road.kind ? 'rgba(112,110,104,.7)' : '#77777a'; g.stroke(); }
  for (const s of SIGHTS) if (outside(s, ox, oz) < half * 1.5) paint(g, s);
  const picture = g.getImageData(0, 0, 512, 512).data, full = Array.from({ length: CELLS * CELLS }, () => new Soup());
  for (const t of towns.built(x0, z0, x0 + size, z0 + size, { towersOnly: true }).towers) {
    if (t.height < 28) continue;
    const ring = t.ring.map(([x, z]) => [x - ox, z - oz]), cell = clamp(Math.floor((t.z - z0) / per), 0, 7) * CELLS + clamp(Math.floor((t.x - x0) / per), 0, 7), floor = land.height(t.x, t.z);
    block(full[cell], { ...t, ring }, floor - 6, floor, undefined, null);
  }
  const done = full.map((s) => s.done());
  // and the survey's cells over ours
  if (realCells?.length && survey) {
    const real = new Set(realCells), old = await survey({ ...data, giga: false }), is = (i, j) => real.has(j * CELLS + i), q = (grid - 1) / CELLS;
    for (const c of real) done[c] = old.full[c];
    for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) {
      const cells = [[(i - 1) / q, (j - 1) / q], [i / q, (j - 1) / q], [(i - 1) / q, j / q], [i / q, j / q]].map((v) => v.map(Math.floor));
      if (cells.every(([m, n]) => m < 0 || n < 0 || m >= CELLS || n >= CELLS || is(m, n))) heights[j * grid + i] = old.heights[j * old.grid + i];
    }
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) if (is(i >> 6, j >> 6)) { const from = ((j * old.pixels / 512 | 0) * old.pixels + (i * old.pixels / 512 | 0)) * 4, to = (j * 512 + i) * 4; for (let c = 0; c < 3; c++) picture[to + c] = old.image[from + c]; }
  }
  return { level, ix, iz, size, grid, heights, ...terrain(grid, size, heights), image: new Uint8Array(picture.buffer), pixels: 512, water: new Uint8Array(1), bitmap: null, buildings: 0, full: done };
}

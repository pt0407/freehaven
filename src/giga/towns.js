// Where the streets run and what stands on each lot, for every city and town of
// the giga map. Nothing is stored: a street corner is worked out from its number,
// so two squares of the map that share a street agree on it to the millimetre.
// Metres, measured from the East Village.
import { chance, noise, step, mix, clamp, Lines } from './land.js';
import { DRIVE, REGIONS } from '../homes/library.js';
import { Junctions, straighten, ramps, EASE } from './junctions.js';
import { readDown } from './decks.js';
import { holds, blocksOff } from './sights.js';

export const GRID = { grid: [200, 100, 8], old: [150, 92, 52], sprawl: [232, 108, 66], hills: [170, 96, 44], beach: [200, 100, 10], delta: [180, 96, 40], ward: [112, 96, 34], town: [176, 104, 12] };
const SOUTH = { trees: ['Oak', 'Magnolia', 'Pecan', 'Pine', 'Peachtree', 'Dogwood', 'Hickory', 'Sweetgum', 'Cedar', 'Poplar', 'Azalea', 'Camellia', 'Walnut', 'Mimosa', 'Holly', 'Sycamore', 'Cherokee', 'Myrtle', 'Willow', 'Laurel'], middle: ['Court', 'Church', 'College', 'Broad', 'Jackson', 'Jefferson', 'Depot', 'Lee', 'Forsyth', 'Commerce'],
  people: ['Oglethorpe', 'Troup', 'Pulaski', 'Crawford', 'Washington', 'Gwinnett', 'Hall', 'Walton', 'Early', 'Jackson', 'Baldwin', 'Clayton', 'Carver', 'Abernathy', 'Clarke', 'Lamar', 'Greene', 'Habersham', 'Telfair', 'Bacon'] };
const FLORIDA = { trees: ['Palm', 'Palmetto', 'Orange', 'Oak', 'Magnolia', 'Hibiscus', 'Citrus', 'Pine', 'Mango', 'Coconut', 'Royal Palm', 'Cypress', 'Seagrape', 'Jasmine', 'Lime', 'Banyan', 'Poinciana', 'Camphor', 'Tangelo', 'Bougainvillea'],
  middle: ['Ocean', 'Bay', 'Central', 'Orange', 'Park', 'Citrus', 'Flagler', 'Lake', 'Church', 'Commerce'],
  people: ['Flagler', 'Plant', 'DeSoto', 'Ponce de Leon', 'Menendez', 'Osceola', 'Jackson', 'Gilchrist', 'Collier', 'Hendry', 'Call', 'Broward', 'Gadsden', 'Marion', 'Bethune', 'Tuttle', 'Brickell', 'Bloxham', 'Dade', 'Hernando'] };
// Savannah's squares, row by row: which street each row lies below, and from the west
const WARDS = new Map([[1, 'Franklin,Ellis,Johnson,Reynolds,Warren'], [4, 'Liberty,Telfair,Wright,Oglethorpe,Columbia'], [7, 'Elbert,Orleans,Chippewa,Crawford,=Colonial Park'], [9, ',Pulaski,Madison,Lafayette,Troup'], [11, ',Chatham,Monterey,Calhoun,Whitefield']].map(([j, s]) => [j, s.split(',')]));
const TREES = ['Oak', 'Maple', 'Elm', 'Pine', 'Cedar', 'Walnut', 'Chestnut', 'Birch', 'Spruce', 'Willow', 'Ash', 'Cherry', 'Poplar', 'Magnolia', 'Laurel', 'Hickory', 'Sycamore', 'Linden', 'Dogwood', 'Juniper'];
const PEOPLE = ['Washington', 'Jefferson', 'Lincoln', 'Franklin', 'Madison', 'Jackson', 'Monroe', 'Adams', 'Grant', 'Harrison', 'Douglas', 'Sherman', 'Clinton', 'Hamilton', 'Marshall', 'Warren', 'Greene', 'Wayne', 'Perry', 'Lafayette'];
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const WIDTHS = [30, 11.5, 8.4];           // interstate, highway, country road

// how high a downtown goes, by thousands of people: a city of half a million has a
// few buildings of ten floors, not a skyline
const peakOf = (pop) => 6 + Math.sqrt(pop) * (1.15 + 1.45 * Math.max(0, Math.min(1, (pop - 400) / 3600)));
const TANKS = new Set(['NY', 'IL']);      // where a roof has a wooden water tank
export class Towns {
  // `exits` are the baked junctions (junctions.js)
  constructor(giga, land, library, real = () => false, { exits = [], forks = [], downs = [] } = {}, sights = []) {
    this.land = land;
    this.library = library;
    this.real = real;
    this.states = giga.states;
    this.places = [];
    this.index = new Map();
    this.deep = giga.states.findIndex((s) => s.id === 'GA'); this.sunny = giga.states.findIndex((s) => s.id === 'FL'); this.own = new Map([[this.deep, SOUTH], [this.sunny, FLORIDA]]);
    for (const c of giga.cities) {
      const state = giga.states.findIndex((s) => s.id === c.state);
      this.#file({ name: c.name, city: true, kind: c.kind, x: c.x * 1000, z: c.z * 1000, r: c.r * 1000, pop: c.pop, state, region: this.region(state, c.x * 1000, c.z * 1000), core: 320 + 10.5 * Math.sqrt(c.pop), peak: c.peak || peakOf(c.pop), turn: c.turn, names: c.names,
        // the other skylines a big one has: [name, x, z, core, height]
        centres: c.centres?.map(([name, x, z, core, peak]) => ({ name, u: x * 1000, v: z * 1000, x: (c.x + x) * 1000, z: (c.z + z) * 1000, core, peak })) });
    }
    // `sort` s has a courthouse on its square; `turn` is which way its main street runs
    for (const [name, x, z, pop, state, sort, turn] of giga.towns) this.#file({ name, kind: 'town', x: x * 1000, z: z * 1000, r: Math.min(2700, 300 + 460 * Math.sqrt(pop)), pop, state, region: this.region(state, x * 1000, z * 1000), core: Math.max(sort === 's' ? 190 : 0, Math.min(340, 95 + 14 * pop)), peak: 9, sort, turn });
    // the highways, filed by where they run
    this.roads = giga.roads.map(([name, kind, flat], id) => ({ id, name: kind ? name : name.replace('I-', 'INTERSTATE '), kind, width: WIDTHS[kind], flat }));
    this.ways = new Map();
    const laid = new Set();        // where two routes run together there is one road, under the first one's number
    for (const r of this.roads) for (let i = 2; i < r.flat.length; i += 2) {
      const [ax, az, bx, bz] = [r.flat[i - 2], r.flat[i - 1], r.flat[i], r.flat[i + 1]], one = ax < bx || (ax === bx && az < bz) ? `${ax},${az},${bx},${bz}` : `${bx},${bz},${ax},${az}`;
      if (laid.has(one)) continue;
      laid.add(one);
      for (let a = Math.floor((Math.min(ax, bx) - 400) / 8000); a <= Math.floor((Math.max(ax, bx) + 400) / 8000); a++) for (let b = Math.floor((Math.min(az, bz) - 400) / 8000); b <= Math.floor((Math.max(az, bz) + 400) / 8000); b++) {
        const k = a * 8192 + b;
        if (!this.ways.has(k)) this.ways.set(k, []);
        this.ways.get(k).push([r, i / 2 - 1]);
      }
    }
    // a road that goes over an interstate is straightened there
    this.junctions = new Junctions(exits, downs.map(readDown)); this.bent = new Map(); this.forks = new Set(forks.map((p) => p.join()));
    for (const j of this.junctions.all) if (j.over) for (const [r, i] of this.ways.get(Math.floor(j.x / 8000) * 8192 + Math.floor(j.z / 8000)) || []) if (r.id === j.small) for (const n of [i - 1, i, i + 1]) {
      const [ax, az, bx, bz] = r.flat.slice(n * 2, n * 2 + 4), k = r.id * 4096 + n;
      if (n < 0 || bx == null || Math.max(ax, bx) < j.x - EASE || Math.min(ax, bx) > j.x + EASE || Math.max(az, bz) < j.z - EASE || Math.min(az, bz) > j.z + EASE) continue;
      const had = this.bent.get(k); if (!had) this.bent.set(k, [j]); else if (!had.includes(j)) had.push(j);
    }
    // a town's main street is the highway that comes through it
    for (const r of this.roads) if (r.kind) for (const [x, z, qx, qz] of [r.flat.slice(0, 4), [...r.flat.slice(-2), ...r.flat.slice(-4, -2)]]) {
      const p = this.near(x, z, 60).find((q) => Math.hypot(q.x - x, q.z - z) < 60);
      if (p && p.turn == null) p.turn = Math.atan2(qz - z, qx - x);
    }
    for (const p of this.places) { p.turn ??= p.city && p.kind !== 'old' ? 0 : chance(Math.round(p.x), Math.round(p.z), 3) * 3; p.seed = (Math.round(p.x) * 31 + Math.round(p.z)) | 0; p.cos = Math.cos(p.turn); p.sin = Math.sin(p.turn); [p.bu, p.bv, p.bend] = GRID[p.kind]; p.nodes = new Map(); }
    // the places a city is known by have blocks of their own
    this.sights = sights;
    for (const s of sights) { if (s.wild) continue; const p = this.places.find((q) => q.city && q.name === s.city && this.states[q.state].id === s.state); if (p) (p.sights ||= []).push(s); }
  }

  // what people build there: by the state, in Georgia by the lie of the land too, in Florida by how far south
  region(state, x, z) {
    if (state === this.sunny) return z > 1336000 ? 'keys' : z < 1012000 ? 'northflorida' : 'florida';
    if (state !== this.deep) return REGIONS[this.states[state].id] || 'midwest';
    const a = this.land.at(x, z, {}); return a.sea < 42 ? 'lowcountry' : a.amp > 200 || (a.amp > 40 && a.y > 430) ? 'highland' : 'georgia';
  }
  // how far a spot is from a middle of a city, as if it had only the one
  #from(p, x, z) { let d = Math.hypot(x - p.x, z - p.z), peak = p.peak; for (const c of p.centres || []) { const q = Math.hypot(x - c.x, z - c.z) * p.core / c.core; if (q < d) { d = q; peak = c.peak; } } this.peak = peak; return d; }
  #main(p, way, line) { return p.kind === 'ward' ? (way ? (line + 5) % 7 === 0 : line % 8 === 0) : p.city ? line % (way ? 4 : 6) === 0 : line === 0; }

  // a block that nobody built on: a square, the courthouse green, a big park. null if none
  green(p, i, j) {
    if (p.kind === 'ward') { if (j >= 12 && j < 16 && (i === 0 || i === -1)) return { sort: 'park', name: 'Forsyth Park' }; if (i % 2 || i < -4 || i > 4) return null; const n = WARDS.get(j)?.[(i + 4) / 2]; return n ? { sort: n[0] === '=' ? 'graves' : 'ward', name: n[0] === '=' ? n.slice(1) : `${n} Square` } : null; }
    if (p.sort === 's') return i === 0 && j === 0 ? { sort: 'court', name: `${p.name} Square` } : null;
    return null;
  }

  #file(p) {
    this.places.push(p);
    for (let i = Math.floor((p.x - p.r) / 20000); i <= Math.floor((p.x + p.r) / 20000); i++) for (let j = Math.floor((p.z - p.r) / 20000); j <= Math.floor((p.z + p.r) / 20000); j++) {
      const k = i * 8192 + j;
      if (!this.index.has(k)) this.index.set(k, []);
      this.index.get(k).push(p);
    }
  }

  // the places that reach within `r` metres of a spot
  near(x, z, r) {
    const out = new Set();
    for (let i = Math.floor((x - r) / 20000); i <= Math.floor((x + r) / 20000); i++) for (let j = Math.floor((z - r) / 20000); j <= Math.floor((z + r) / 20000); j++) for (const p of this.index.get(i * 8192 + j) || []) if (Math.hypot(p.x - x, p.z - z) < p.r + r) out.add(p);
    return [...out];
  }

  // ---- highways ----

  // the stretches that pass near a square, each a fine line [x, z, x, z...]
  highways(x0, z0, x1, z1, margin = 0) {
    const seen = new Set(), out = [];
    for (let a = Math.floor((x0 - margin) / 8000); a <= Math.floor((x1 + margin) / 8000); a++) for (let b = Math.floor((z0 - margin) / 8000); b <= Math.floor((z1 + margin) / 8000); b++) for (const [r, i] of this.ways.get(a * 8192 + b) || []) {
      const k = r.id * 4096 + i;
      if (seen.has(k)) continue;
      seen.add(k);
      const pts = this.#fine(r, i);
      let lo = [1e12, 1e12], hi = [-1e12, -1e12];
      for (const [x, z] of pts) { lo = [Math.min(lo[0], x), Math.min(lo[1], z)]; hi = [Math.max(hi[0], x), Math.max(hi[1], z)]; }
      if (hi[0] < x0 - margin || lo[0] > x1 + margin || hi[1] < z0 - margin || lo[1] > z1 + margin) continue;
      out.push({ road: r, i, pts });
    }
    return out;
  }

  // one length of highway between two of its marks, eased into a curve
  #fine(r, i) {
    const f = r.flat, n = f.length / 2, at = (k) => { const q = clamp(k, 0, n - 1) * 2; return [f[q], f[q + 1]]; };
    const p = at(i - 1), a = at(i), b = at(i + 1), q = at(i + 2), bent = this.bent?.get(r.id * 4096 + i), parts = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (bent ? 25 : 80))), out = [a];
    for (let k = 1; k <= parts; k++) { const t = k / parts, t2 = t * t, t3 = t2 * t; out.push(k === parts ? b : [0, 1].map((m) => 0.5 * (2 * a[m] + (b[m] - p[m]) * t + (2 * p[m] - 5 * a[m] + 4 * b[m] - q[m]) * t2 + (3 * a[m] - p[m] - 3 * b[m] + q[m]) * t3))); }
    return bent ? out.map((v) => bent.reduce(straighten, v)) : out;
  }

  // the lengths from mark `i` to mark `k` of a road, as one line
  line(r, i, k) { const out = []; for (let n = Math.max(0, i); n < Math.min(k, r.flat.length / 2 - 1); n++) { const p = this.#fine(r, n); out.push(...(out.length ? p.slice(1) : p)); } return out; }

  // ---- streets ----

  // a street corner, by number
  corner(p, i, j) {
    const k = i * 4096 + j, had = p.nodes.get(k);
    if (had) return had;
    if (p.nodes.size > 30000) p.nodes.clear();
    let u = i * p.bu, v = j * p.bv;
    const far = Math.hypot(u, v); let d = far; for (const c of p.centres || []) d = Math.min(d, Math.hypot(u - c.u, v - c.v) * p.core / c.core);
    let bend = p.bend * step(p.core * 0.8, p.core * 0.8 + 700, d) + (p.kind === 'old' ? 16 : 0), kept = false;
    // straight round a sight
    for (const s of p.sights || []) if (!blocksOff(s, i, j)) { bend = 0; kept = true; }
    const du = noise(u / 940, v / 940, p.seed) * bend, dv = noise(u / 940 + 7.3, v / 940, p.seed + 1) * bend;
    u += du; v += dv;
    const x = p.x + p.cos * u - p.sin * v, z = p.z + p.sin * u + p.cos * v;
    // built up out to a ragged edge, more broken the further out
    const a = Math.atan2(v, u), edge = p.r * (0.8 + 0.3 * noise(Math.cos(a) * 1.7 + 5, Math.sin(a) * 1.7, p.seed + 2)), t = far / edge;
    let inside = (t < 1 || (p.centres && d < p.core * 2.2)) && (!p.city || t < 0.55 || d < p.core * 3 || noise(x / 3400, z / 3400, 5) > mix(-1, 0.25, (t - 0.55) / 0.45)) && !this.real(x, z);
    let y = 0;
    if (inside) { const s = this.land.at(x, z, {}); y = s.y; inside = s.water == null && y > 1.5 && s.sea > 0.05 && s.amp < 420; }
    if (kept) { inside = true; y = this.land.height(x, z); }
    const node = { x, z, y, d, t, inside };
    p.nodes.set(k, node);
    return node;
  }

  // is there a street from corner (i, j) along (`way` 0) or across (1)
  street(p, i, j, way) {
    const a = this.corner(p, i, j), b = way ? this.corner(p, i, j + 1) : this.corner(p, i + 1, j);
    if (!a.inside || !b.inside || Math.abs(a.y - b.y) > 34) return null;
    const line = way ? i : j, main = this.#main(p, way, line), out = a.d > p.core * 1.6;
    // round a sight, and never through it
    let round = false;
    for (const s of p.sights || []) { const [i0, j0, i1, j1] = s.blocks; if (way ? j < j0 || j >= j1 || i < i0 || i > i1 : i < i0 || i >= i1 || j < j0 || j > j1) continue; if (way ? i > i0 && i < i1 : j > j0 && j < j1) return null; round = true; }
    if (!main && out && !round && chance(i * 2 + way, j, p.seed) < (way ? 0.3 : 0.05)) return null;
    const width = main ? (p.city ? 20 : 13) : a.d < p.core ? 14 : p.city && a.d < p.core * 3 ? 11 : 9.4;
    // round Forsyth Park, and nothing through it
    if (p.kind === 'ward' && ((way && i === 0 && j >= 12 && j < 16) || (!way && (i === 0 || i === -1) && j > 12 && j < 16))) return null;
    const south = this.own.get(p.state), n = Math.abs(line), name = p.names?.[way ? 'v' : 'h']?.[line] || (south ? this.#southern(p, way, line, main, n, south) : way ? `${main && p.city ? 'N ' : ''}${line ? TREES[(n * 7 + (line < 0 ? 3 : 0) + p.seed % 7 + 7) % 20] : 'Center'} ${main ? 'Ave' : n % 3 ? 'St' : 'Ln'}`
      : line === 0 ? 'Main St' : main ? `${PEOPLE[(n / 6 * 3 + (line < 0 ? 1 : 0) + Math.abs(p.seed)) % 20]} Blvd` : `${line < 0 ? 'S ' : ''}${nth(n)} St`);
    return { a, b, width, main, name, walk: a.d < p.core * 1.3 ? 4.2 : 2.2 };
  }

  // what a Georgia town plants along its pavements, as the tens of a tree's size (woods.js):
  // live oaks and palms by the sea, willow oaks and maples elsewhere
  // live oaks still in the north of Florida, then royal palms, sabals, and coconuts by the sea
  #shade(p, r1, r2) {
    if (p.state === this.sunny) { const sea = p.kind === 'beach' || p.sort === 'b'; return p.region === 'northflorida' ? (r1 < 0.52 ? 70 : r1 < 0.84 ? 100 : 40) : p.region === 'keys' ? (r1 < 0.55 ? 120 : r1 < 0.75 ? 100 : r1 < 0.88 ? 110 : 30) : sea ? (r1 < 0.34 ? 120 : r1 < 0.62 ? 110 : r1 < 0.86 ? 100 : 70) : r1 < 0.32 ? 110 : r1 < 0.6 ? 100 : r1 < 0.86 ? 70 : 30; }
    return p.state !== this.deep ? 0 : p.region === 'lowcountry' ? (r1 < 0.72 ? 70 : r1 < 0.86 ? 30 : 40) : r2 < 0.66 ? 40 : 10;
  }

  // the names a Georgia town gives its streets
  #southern(p, way, line, main, n, { trees, middle, people }) {
    const s = Math.abs(p.seed);
    if (way) return line === 0 ? `${middle[s % 10]} St` : main ? `${people[(n * 3 + s + (line < 0 ? 7 : 0)) % 20]} Ave` : `${trees[(n * 7 + (line < 0 ? 3 : 0) + s % 7) % 20]} ${n % 3 ? 'St' : 'Ln'}`;
    if (line === 0) return s % 5 ? 'Main St' : 'Broad St';
    if (Math.abs(line) === 1 && !p.city) return line > 0 ? 'Martin Luther King Jr Dr' : `${middle[(s + 3) % 10]} St`;
    return main ? `${people[(n / 3 + s + (line < 0 ? 9 : 0)) % 20 | 0]} ${n % 4 ? 'Rd' : 'Blvd'}` : n % 2 ? `${people[(n * 5 + s) % 20]} St` : `${line < 0 ? 'N ' : ''}${nth(n)} St`;
  }

  // calls `street` and `block` for each whose middle lies in the square
  *grid(p, x0, z0, x1, z1) {
    let i0 = 1e9, i1 = -1e9, j0 = 1e9, j1 = -1e9;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      const dx = x - p.x, dz = z - p.z, u = (dx * p.cos + dz * p.sin) / p.bu, v = (dz * p.cos - dx * p.sin) / p.bv;
      i0 = Math.min(i0, u); i1 = Math.max(i1, u); j0 = Math.min(j0, v); j1 = Math.max(j1, v);
    }
    const far = p.r * 1.12;
    i0 = Math.max(Math.floor(i0) - 2, -Math.ceil(far / p.bu)); i1 = Math.min(Math.ceil(i1) + 2, Math.ceil(far / p.bu));
    j0 = Math.max(Math.floor(j0) - 2, -Math.ceil(far / p.bv)); j1 = Math.min(Math.ceil(j1) + 2, Math.ceil(far / p.bv));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) yield [i, j];
  }

  // the blocks of a city's middle that are really built on, corner by corner, out to `far` from it
  *paved(p, x0, z0, x1, z1, far) {
    for (const [i, j] of this.grid(p, x0, z0, x1, z1)) {
      const ring = [this.corner(p, i, j), this.corner(p, i + 1, j), this.corner(p, i + 1, j + 1), this.corner(p, i, j + 1)];
      if (ring.every((c) => c.inside) && Math.hypot(ring[0].x - p.x, ring[0].z - p.z) < far) yield ring;
    }
  }

  streets(x0, z0, x1, z1) {
    const out = [];
    for (const p of this.near((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) * 0.75)) for (const [i, j] of this.grid(p, x0, z0, x1, z1)) for (const way of [0, 1]) {
      const a = this.corner(p, i, j), b = way ? this.corner(p, i, j + 1) : this.corner(p, i + 1, j), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      if (mx < x0 || mx >= x1 || mz < z0 || mz >= z1) continue;
      const s = this.street(p, i, j, way);
      if (s) out.push(s);
    }
    return out;
  }

  // everything standing in a square. `lots` are library models, nine numbers each:
  // where, which way, which one, its colours, how far back from the pavement, the gap
  // to its neighbours, the ground behind it, and the sort of street. `towers` are
  // planned one by one as the city's are, `trees` line the streets
  built(x0, z0, x1, z1, { towersOnly = false } = {}) {
    const lots = [], towers = [], trees = [], greens = [], lib = this.library;
    const wide = new Lines(400);
    for (const { road, pts } of this.highways(x0, z0, x1, z1, 120)) for (let k = 1; k < pts.length; k++) wide.add(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], 80, road);
    const over = this.junctions.near(x0, z0, x1, z1, 600).filter((j) => j.over);
    for (const j of over) for (const { pts } of ramps(j)) for (let k = 1; k < pts.length; k++) wide.add(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], 80, { width: 12, kind: 1 });
    const clear = (x, z, r) => { if (over.some((j) => Math.hypot(j.x - x, j.z - z) < 215 + r)) return false; for (const s of wide.near(x, z) || []) { const k = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2, 0, 1); if (Math.hypot(x - s.ax - s.dx * k, z - s.az - s.dz * k) < r + s.about.width / 2 + (s.about.kind ? 2 : 14)) return false; } return true; };
    for (const p of this.near((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) * 0.75)) {
      if (towersOnly && !p.city) continue;
      const tall = p.core * 3.2;
      for (const [i, j] of this.grid(p, x0, z0, x1, z1)) {
        const a = this.corner(p, i, j), b = this.corner(p, i + 1, j), c = this.corner(p, i + 1, j + 1), d = this.corner(p, i, j + 1);
        const mx = (a.x + b.x + c.x + d.x) / 4, mz = (a.z + b.z + c.z + d.z) / 4;
        if (mx < x0 || mx >= x1 || mz < z0 || mz >= z1 || !(a.inside && b.inside && c.inside && d.inside)) continue;
        const from = this.#from(p, mx, mz), peak = this.peak, wide1 = p.centres ? Math.hypot(mx - p.x, mz - p.z) : from, dice = chance(i, j, p.seed + 9);
        if (towersOnly && from > tall) continue;
        if (p.sights?.some((s) => holds(s, i, j))) continue;
        const green = this.green(p, i, j); if (green) { if (!towersOnly) this.#green(p, green, [a, b, c, d], i, j, greens, trees, lots); continue; }
        if (dice < 0.03 && from > p.core * 0.4) { for (let n = 0; n < 26; n++) { const s = 0.12 + 0.76 * chance(i * 31 + n, j, p.seed + 4), t = 0.14 + 0.72 * chance(i, j * 31 + n, p.seed + 5); trees.push(mix(mix(a.x, b.x, s), mix(d.x, c.x, s), t), mix(mix(a.z, b.z, s), mix(d.z, c.z, s), t), (p.city ? this.#shade(p, chance(n, i, j + 9), chance(n, i + 9, j)) : 0) + 0.8 + chance(n, i, j) * 0.5); } continue; }
        const works = p.city && from > tall && p.kind !== 'ward' && noise(mx / 2300, mz / 2300, 8) > 0.42;
        const top = this.street(p, i, j, 0), low = this.street(p, i, j + 1, 0), left = this.street(p, i, j, 1), right = this.street(p, i + 1, j, 1);
        // old Savannah: shops along three streets, and row houses with their steps on the pavement
        const ward = p.kind === 'ward' && from < tall, trading = ward && [top, low].some((s) => s && /^(River|Bay|Congress|Broughton) St/.test(s.name));
        if (p.city && from < tall && (ward ? trading : from < p.core || chance(i, j, p.seed + 10) < 0.55)) { this.#parcels(p, towers, [a, b, c, d], [top, right, low, left], from, i, j, clear, peak, towersOnly ? null : trees); continue; }
        if (towersOnly) continue;
        // both long sides of the block: from `s` to `e`, looking out at the street
        const sides = [[a, b, top], [c, d, low]];
        let filled = false;
        sides.forEach(([s, e, street], side) => {
          if (!street || filled) return;
          const L = Math.hypot(e.x - s.x, e.z - s.z), tx = (e.x - s.x) / L, tz = (e.z - s.z) / L, nx = tz, nz = -tx, yaw = Math.atan2(nx, nz);      // n points to the street
          const deep = p.bv / 2, half = street.width / 2 + street.walk, end = (side ? left : right), start = (side ? right : left), key = i * 977 + side;
          const inner = ward || (p.city ? wide1 < p.r * 0.24 : from < p.r * 0.45), shops = !p.city && from < p.core && (street.main || (p.sort === 's' && i === 0 && ((j === 1 && !side) || j === -1)));
          const trade = !ward && street.main && p.city && chance(key, j, p.seed + 11) < (p.kind === 'sprawl' ? 0.82 : 0.6) || (!p.city && street.main && from > p.core && from < p.core + 420 && p.pop > 0.7 && chance(key, j, p.seed + 11) < 0.7);
          let at = (start ? start.width / 2 + start.walk : 2) + (shops || ward ? 1 : 4), stop = L - (end ? end.width / 2 + end.walk : 2) - (shops || ward ? 1 : 4);
          for (let n = 0; n < 24 && at < stop - 7; n++) {
            const r1 = chance(key * 37 + n, j, p.seed + 12), r2 = chance(key * 37 + n, j, p.seed + 13), r3 = chance(key * 37 + n, j, p.seed + 14);
            let id = null, back = DRIVE, gap = 0;
            if (shops) { const alps = p.name === 'Helen' && p.state === this.deep && lib.of.alpine, list = alps || lib.of.store; id = list[Math.floor(r1 * list.length)]; back = alps ? 0.5 : 0.15; if (alps) gap = 1.4; if (r2 < 0.06) { at += 9; continue; } }
            else if (works) { id = lib.of[r1 < 0.8 ? 'warehouse' : 'bigbox'][Math.floor(r2 * 2)]; back = 16; gap = 14; }
            else if (trade) { id = !p.city || r3 < 0.93 ? lib.choose('strip', p.region, r1, r2) : lib.of.bigbox[0]; back = 21; gap = 9; }
            else if (r3 < 0.012 && !ward) { id = lib.choose('church', p.region, r2, r1); back = 9; gap = 12; }
            else if (ward) { id = lib.choose('ward', p.region, r1, r2); back = 3.95; gap = lib.list[id].party ? (r3 < 0.13 ? 3.4 : 0.04) : 3; }
            else { id = lib.choose(inner ? 'inner' : 'suburb', p.region, r1, r2); back = inner ? 5.2 : DRIVE + (r3 < 0.2 ? 1.6 : 0); gap = inner ? 3.4 + r3 * 2.4 : 7 + r3 * 7; }
            let m = lib.list[id];
            // too long for what is left of the block: something smaller
            if (at + m.wide > stop) { if (shops) { m = lib.list[(id = lib.of.store[0])]; if (at + m.wide > stop) break; } else if (trade || works) { m = lib.list[(id = lib.of.gas[Math.floor(r2 * 2)])]; back = 21; if (at + m.wide > stop) break; } else break; }
            const s0 = at + m.wide / 2 + gap / 2, out = half + back + m.d / 2, x = s.x + tx * s0 - nx * out, z = s.z + tz * s0 - nz * out;
            at += m.wide + gap;
            if (!clear(x, z, Math.hypot(m.wide, m.d) / 2)) continue;
            if (half + back + m.d > deep - 2) filled = true;
            lots.push(x, z, yaw, id, r2 * 0.61 + r3 * 0.39, back, gap, Math.max(0, deep - half - back - m.d), shops ? 2 : works ? 4 : trade ? 3 : m.recipe.use === 'church' ? 5 : inner ? 1 : 0);
            if (!shops && !trade && !works && r3 < 0.7) { const q = s0 + (r1 - 0.5) * m.wide, o = ward ? half - 1.7 : half + 2.4 + r2 * 2; trees.push(s.x + tx * q - nx * o, s.z + tz * q - nz * o, this.#shade(p, r1, r2) + 0.75 + r3 * 0.55); if (r2 < 0.55) trees.push(s.x + tx * (s0 + 3) - nx * (out + m.d / 2 + 7), s.z + tz * (s0 + 3) - nz * (out + m.d / 2 + 7), 0.9 + r1 * 0.5); }
          }
        });
      }
    }
    if (!towersOnly) this.#farms(lots, trees, x0, z0, x1, z1);
    return { lots, towers, trees, clear, greens };
  }

  // what grows and stands on a green block. forge/place.js puts the benches, paths and bronze men
  #green(p, green, [a, b, c, d], i, j, greens, trees, lots) {
    const top = this.street(p, i, j, 0), low = this.street(p, i, j + 1, 0), left = this.street(p, i, j, 1), right = this.street(p, i + 1, j, 1), set = (s) => (s ? s.width / 2 + s.walk : 0.5);
    const L = Math.hypot(b.x - a.x, b.z - a.z), D = Math.hypot(d.x - a.x, d.z - a.z), s0 = set(left) / L, s1 = 1 - set(right) / L, t0 = set(top) / D, t1 = 1 - set(low) / D, at = (s, t) => [mix(mix(a.x, b.x, s), mix(d.x, c.x, s), t), mix(mix(a.z, b.z, s), mix(d.z, c.z, s), t)];
    const [x, z] = at((s0 + s1) / 2, (t0 + t1) / 2), w = (s1 - s0) * L, h = (t1 - t0) * D, yaw = Math.atan2((b.z - a.z) / L, (b.x - a.x) / L), { sort, name } = green, spot = (u, v) => at(mix(s0, s1, u / w + 0.5), mix(t0, t1, v / h + 0.5));
    greens.push({ x, z, w, h, yaw, sort, name, seed: Math.floor(chance(i, j, p.seed + 31) * 9999) });
    const put = (u, v, k) => { const [q, r] = spot(u, v); trees.push(q, r, this.#shade(p, chance(i * 7 + u * 97, j, 61), chance(i, j * 7 + v * 97, 62)) + k); };
    if (sort === 'court') {
      // the courthouse in the middle, looking at Main Street, under old oaks
      const id = this.library.of.courthouse?.[Math.floor(chance(i + 5, j, p.seed) * this.library.of.courthouse.length)];
      if (id != null) lots.push(x, z, Math.atan2(a.x - d.x, a.z - d.z), id, chance(i, j + 3, p.seed), 14, 20, 10, 8);
      for (const g of [-1, 1]) for (const v of [-0.36, 0.02, 0.38]) put(g * w * (v ? 0.4 : 0.44), v * h, 1.25 + 0.5 * chance(g + 2, Math.round(v * 9), p.seed + 33));
      // and a broken row of them along the pavement front and back
      for (const e of [-1, 1]) for (let u = -w / 2 + 20, n = 0; u < w / 2 - 18; u += 15, n++) if (Math.abs(u) > 7 && chance(n, e + 5, p.seed + 36) < 0.8) put(u + 5 * chance(n, e + 7, p.seed + 37), e * (h / 2 - 7.5), 1.0 + 0.6 * chance(n, e + 9, p.seed + 38)); return;
    }
    // rows of live oaks that meet overhead, clear of the middle
    const gap = sort === 'park' ? 17 : 13.5, nu = Math.max(2, Math.round(w / gap)), nv = Math.max(2, Math.round(h / gap));
    for (let m = 0; m < nu; m++) for (let n = 0; n < nv; n++) { const u = ((m + 0.5) / nu - 0.5) * w, v = ((n + 0.5) / nv - 0.5) * h, r = chance(i * 31 + m, j * 17 + n, p.seed + 34); if (Math.hypot(u, v) < 9 || Math.abs(u) < 2.6 || Math.abs(v) < 2.6 || r < (sort === 'graves' ? 0.45 : 0.12)) continue; put(u + (r - 0.5) * 3, v + (chance(m, n, p.seed + 35) - 0.5) * 3, 1.15 + r * 0.55); }
  }

  // the middle of a city: a block cut into parcels, taller toward the centre
  #parcels(p, towers, [a, b, c, d], [top, right, low, left], from, i, j, clear, peak = p.peak, trees = null) {
    const spot = (s, t) => [mix(mix(a.x, b.x, s), mix(d.x, c.x, s), t), mix(mix(a.z, b.z, s), mix(d.z, c.z, s), t)];
    const L = Math.hypot(b.x - a.x, b.z - a.z), D = Math.hypot(d.x - a.x, d.z - a.z), set = (s) => (s ? s.width / 2 + s.walk + 0.3 : 1.5);
    const s0 = set(left) / L, s1 = 1 - set(right) / L, t0 = set(top) / D, t1 = 1 - set(low) / D, rise = Math.max(0, 1 - from / (p.core * 1.15));
    const south = this.own.has(p.state), sunny = p.state === this.sunny, small = p.kind === 'ward' ? 13 : south && rise < 0.62 && peak < 150 ? 17 : 0, big = Math.min(1, peak / 60), many = Math.max(1, Math.round((s1 - s0) * L / (small || (rise > 0.35 ? 44 : 30)))), rows = rise > 0.6 && chance(i, j, p.seed + 20) < 0.4 ? 1 : 2;
    // a tree every few yards along the kerb, most of them still standing
    if (trees) [[a, b, top], [b, c, right], [c, d, low], [d, a, left]].forEach(([e, f, s], q) => {
      if (!s || s.walk < 4.2) return;
      const l = Math.hypot(f.x - e.x, f.z - e.z), tx = (f.x - e.x) / l, tz = (f.z - e.z) / l, o = s.width / 2 + 1.15, step = 11 + 6 * chance(i, j, p.seed + 40 + q), kind = this.#shade(p, chance(i, j, p.seed + 50 + q), chance(i, j, p.seed + 60 + q));
      for (let g = o + 14, n = 0; g < l - o - 12; g += step, n++) if (chance(i * 31 + n, j * 17 + q, p.seed + 41) < 0.72) trees.push(e.x + tx * g - tz * o, e.z + tz * g + tx * o, kind + 0.62 + 0.3 * chance(i * 13 + n, j * 7 + q, p.seed + 42));
    });
    for (let n = 0; n < many; n++) for (let m = 0; m < rows; m++) {
      const r = (k) => chance(i * 53 + n * 7 + m, j * 11 + k, p.seed + 21);
      if (r(0) < 0.07) { if (trees) for (let k = 0; k < 7; k++) { const [x, z] = spot(mix(mix(s0, s1, n / many), mix(s0, s1, (n + 1) / many), 0.15 + 0.7 * r(30 + k)), mix(t0, t1, rows === 1 ? 0.1 + 0.8 * r(40 + k) : (m + 0.12 + 0.76 * r(40 + k)) / 2)); trees.push(x, z, this.#shade(p, r(50 + k), r(60 + k)) + 0.7 + 0.4 * r(70 + k)); } continue; }           // a green corner between them
      const gap = r(1) < 0.3 ? 2 / L : 0.02 / L, u0 = mix(s0, s1, n / many) + gap, u1 = mix(s0, s1, (n + 1) / many) - gap, v0 = rows === 1 ? t0 : m ? mix(t0, t1, 0.52) : t0, v1 = rows === 1 ? t1 : m ? t1 : mix(t0, t1, 0.48);
      const ring = [spot(u0, v0), spot(u1, v0), spot(u1, v1), spot(u0, v1)], x = (ring[0][0] + ring[2][0]) / 2, z = (ring[0][1] + ring[2][1]) / 2;
      if (!clear(x, z, 24)) continue;
      const tall = small ? 7.4 + 8.5 * r(2) + (r(3) > 0.965 ? peak : 0) : mix(6, 10, big) + mix(5, 12, big) * r(2) + peak * rise ** 1.3 * (0.25 + 1.15 * r(3) ** 2.2) + (rise > 0.72 && r(4) < 0.12 ? peak * 0.7 : 0), floors = Math.max(2, Math.round(tall / 3.5));
      const old = p.kind === 'old' || p.kind === 'delta' || p.kind === 'ward', style = (TANKS.has(this.states[p.state]?.id) ? 0 : 64) | (floors > 14 ? [7, 8, 7, 6, 3][Math.floor(r(5) * 5)] : floors > 7 ? [6, 8, 3, 0, 7][Math.floor(r(5) * 5)] : [0, 1, 4, old ? 5 : 6, 9][Math.floor(r(5) * 5)]), look = sunny ? 64 | (floors > 13 ? [13, 13, 7, 13, 8][Math.floor(r(5) * 5)] : floors > 6 ? [13, 8, 6, 13, 7][Math.floor(r(5) * 5)] : [8, 6, 1, 8, 4][Math.floor(r(5) * 5)]) : style;
      const tone = sunny ? (floors > 6 ? [[238, 236, 230], [230, 224, 210], [242, 241, 236], [218, 204, 182], [224, 230, 232]] : [[240, 226, 200], [236, 204, 186], [204, 224, 214], [244, 236, 214], [226, 190, 160], [206, 222, 230], [240, 240, 234]])[Math.floor(r(6) * (floors > 6 ? 5 : 7))] : [[150, 84, 66], [176, 160, 134], [196, 188, 170], [128, 72, 58], [146, 150, 152], [108, 116, 126], [204, 196, 178]][floors > 15 || (style & 63) > 5 ? [1, 2, 4, 5, 5, 6, 4][Math.floor(r(6) * 7)] : Math.floor(r(6) * 7)];
      // the tallest step in toward the top
      if (floors > 36 && r(9) < 0.75) for (const [k, up] of [[0.86, 0.9], [0.66, 1]]) towers.push({ ring: ring.map(([a, b]) => [mix(x, a, k), mix(z, b, k)]), height: Math.round(floors * up) * 3.5 + 1, floors: Math.round(floors * up), style: look, rgb: tone, seed: Math.floor(r(8) * 99991), x, z });
      const top1 = floors > 36 && r(9) < 0.75 ? Math.round(floors * 0.78) : floors;
      towers.push({ ring, height: top1 * 3.5 + 1, floors: top1, style: look | (r(7) < (floors < 9 ? 0.7 : 0.6) ? 128 : 0), rgb: tone, seed: Math.floor(r(8) * 99991), x, z });
    }
  }

  // out in the country: a farm or a house on its own, back from the road
  #farms(lots, trees, x0, z0, x1, z1) {
    const lib = this.library;
    for (const { road, i, pts } of this.highways(x0, z0, x1, z1)) {
      if (!road.kind) continue;
      let run = 0;
      for (let k = 1; k < pts.length; k++) {
        const [ax, az] = pts[k - 1], [bx, bz] = pts[k], l = Math.hypot(bx - ax, bz - az), key = road.id * 7 + i * 131 + k, r = (q) => chance(key, road.id, 30 + q);
        run += l;
        if (r(0) > (road.kind === 1 ? 0.2 : 0.27)) continue;
        const side = r(1) < 0.5 ? 1 : -1, tx = (bx - ax) / l, tz = (bz - az) / l, nx = -tz * side, nz = tx * side, off = 24 + r(2) * 38, x = (ax + bx) / 2 + nx * off, z = (az + bz) / 2 + nz * off;
        if (x < x0 || x >= x1 || z < z0 || z >= z1 || this.real(x, z)) continue;
        const s = this.land.at(x, z, {});
        if (s.water != null || s.y < 2.5 || s.wet < 0.12 || s.amp > 900 || r(3) > 0.35 + s.wet) continue;
        if (this.junctions.near(x, z, x, z, 290).some((j) => j.over && Math.hypot(j.x - x, j.z - z) < 290) || this.near(x, z, 60).some((p) => Math.hypot(p.x - x, p.z - z) < (p.city ? p.r * 0.95 : p.r * 1.02))) continue;
        const region = this.region(this.land.state(x, z), x, z), yaw = Math.atan2(-nx, -nz);
        const id = lib.choose('rural', region, r(4), r(5));
        lots.push(x, z, yaw, id, r(6), off - lib.list[id].d / 2 - road.width / 2, 34, 30, 6);
        for (let n = 0; n < 5; n++) { const a = r(10 + n) * 6.283, q = 13 + r(20 + n) * 14; trees.push(x + Math.cos(a) * q, z + Math.sin(a) * q, 0.9 + r(30 + n) * 0.6); }
        if (lib.list[id].kind === 'farmhouse' && r(7) < 0.75) {
          const bx2 = x + nx * 34 + tx * (24 + r(8) * 10), bz2 = z + nz * 34 + tz * (24 + r(8) * 10);
          lots.push(bx2, bz2, yaw + Math.PI / 2 * Math.floor(r(9) * 2), lib.of.barn[Math.floor(r(9) * 7919) % lib.of.barn.length], r(11), 0, 20, 20, 7);
        }
      }
    }
  }
}

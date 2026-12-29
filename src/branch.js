// Doors past the first blocks. Every square of a city that is put up names its
// own shops and front doors; here they become doors that open, for as long as the
// square stands. And one city is home: Atlanta, where he wakes up, with a flat,
// a diner, a bank and the rest of what a town is for within a few streets.
import { SHOPS, PLACES, APARTMENTS } from './town.js';

export const HOME = 'Atlanta';
const OFF = { x: 260, z: -620 };             // from the middle of town, metres: off Peachtree Street
// the same trades, by the names they go by down here
const LOCAL = {
  grocery: 'PEACH BASKET MARKET', diner: 'WAFFLE MANOR', rental: 'PEACHTREE KEYS', college: 'GEORGIA POLYTECHNIC', office: 'SUNTRUSS BANK', clinic: 'PIEDMONT CLINIC', gym: 'IRON WORKS GYM',
};
const FLATS = { studio: 'Studio on Peachtree', two: 'Two-bedroom by the park', loft: 'Loft on Auburn Avenue' };
const REACH = 520;
const number = (x, z) => Math.abs(Math.imul(Math.round(x * 3) ^ 0x5bd1e995, 73856093) ^ Math.imul(Math.round(z * 3), 19349663)) % 1e6;

export class Branches {
  constructor(game) {
    this.game = game;
    this.claims = [];                         // { spec, flat, x, z } in the whole country's metres
    this.city = null;                         // where home is, likewise
    this.first = null;                        // New York's own places, put by
    const { boroughs } = game;
    boroughs.onRaise = (cell) => this.raise(cell);
    boroughs.onDrop = (cell) => this.drop(cell);
    for (const cell of boroughs.cells.values()) if (cell.meshes) this.raise(cell);
  }

  // the way home, on this piece of the map; New York's if he is there
  get home() {
    const g = this.game, s = g.state;
    if (g.frames.home || !this.city) return g.places.home;
    const flat = this.claims.find((c) => c.flat?.id === g.town.life.home) || this.city;
    return { x: flat.x - s.fx, y: 0, z: flat.z - s.fz };
  }

  // is home a short way off, or another state?
  get near() { const h = this.home, p = this.game.player.at; return Math.hypot(h.x - p.x, h.z - p.z) < 40000; }

  raise(cell) {
    const { fronts } = cell, { town, state } = this.game;
    if (!fronts || cell.doored) return;
    cell.doored = true;
    const add = (d, out, place) => {
      const x = d.x + d.nx * out, z = d.z + d.nz * out;
      if (town.doorNear(x, z, 1)) return;
      const door = { id: number(x + state.fx, z + state.fz), x, z, nx: d.nx, nz: d.nz, len: d.len, out: d.out ?? out, cell: cell.k };
      if (place) door.place = place;
      const claim = this.claims.find((c) => Math.hypot(c.x - state.fx - x, c.z - state.fz - z) < 1.2);
      if (claim) this.#give(door, claim);
      town.doors.push(door);
    };
    for (const shop of fronts.shops) {
      const kind = SHOPS[shop.kind];
      if (kind) add(shop, 0.75, { id: kind.id, name: shop.name, room: kind.room, colour: kind.colour, minor: true });
    }
    for (const d of fronts.doors) add(d, 0);
  }

  drop(cell) {
    if (!cell.doored) return;
    cell.doored = false;
    this.game.town.doors = this.game.town.doors.filter((d) => d.cell !== cell.k);
  }

  #give(door, claim) { if (claim.flat) { door.flat = claim.flat; delete door.place; } else door.place = { ...claim.spec }; claim.door = door; }

  // to the home city, with what he needs near his door
  async arrive() {
    const g = this.game, { state, frames, town } = g, at = state.giga?.places.find((p) => p[0] === HOME);
    if (!at) return false;
    const x = at[1] * 1000 + OFF.x, z = at[2] * 1000 + OFF.z;
    await frames.go(x, z, { land: true, quiet: true });
    this.#settle();
    // out on the pavement by his own door
    const h = this.home, flat = this.claims.find((c) => c.flat?.id === town.life.home)?.door, p = g.player;
    if (flat) { p.pos.set(flat.x + flat.nx * 1.4, g.world.floorAt(flat.x, flat.z), flat.z + flat.nz * 1.4); p.yaw = p.camYaw = Math.atan2(flat.nx, flat.nz) + 0.5; } else p.pos.set(h.x, g.world.floorAt(h.x, h.z), h.z);
    p.at.copy(p.pos);
    return true;
  }

  // who has which door: the nearest to where each ought to be
  #settle() {
    const { town, state, player } = this.game, near = (d) => Math.hypot(d.x - player.at.x, d.z - player.at.z);
    this.city = { x: player.at.x + state.fx, z: player.at.z + state.fz };
    const claim = (want, flat, spec, apart, ok) => {
      let best = null, far = REACH;
      for (const d of town.doors) {
        if (!d.cell || !ok(d) || d.claimed || near(d) > REACH) continue;
        if (this.claims.some((c) => Math.hypot(c.door.x - d.x, c.door.z - d.z) < apart)) continue;
        const gap = Math.hypot(d.x - want[0], d.z - want[1]);
        if (gap < far) { far = gap; best = d; }
      }
      if (!best) return;
      best.claimed = true;
      const c = { spec, flat, x: best.x + state.fx, z: best.z + state.fz };
      this.#give(best, c);
      this.claims.push(c);
    };
    const { x, z } = player.at;
    APARTMENTS.forEach((flat, i) => claim([x + [8, -90, 170, -240][i], z + [-10, -60, 120, 60][i]], { ...flat, name: FLATS[flat.id] || flat.name }, null, 10, (d) => !d.place));
    for (const spec of PLACES) claim([x + spec.off[0] * 1.8, z + spec.off[1] * 1.8], null, { ...spec, name: LOCAL[spec.id] || spec.name }, 26, (d) => !d.flat);
    this.swap();
  }

  // the town's own lists follow the map he is on
  swap() {
    const { town, frames, state } = this.game;
    this.first ||= { places: town.places, apartments: town.apartments, bays: town.bays };
    if (frames.home) { Object.assign(town, this.first); return; }
    const here = (c) => ({ x: c.x - state.fx, z: c.z - state.fz });
    for (const c of this.claims) if (c.door && !town.doors.includes(c.door)) Object.assign(c.door, here(c));
    town.places = this.claims.filter((c) => c.spec).map((c) => ({ ...c.spec, door: c.door, ...here(c) }));
    town.apartments = this.claims.filter((c) => c.flat).map((c) => ({ ...c.flat, door: c.door }));
    town.bays = [];
  }
}

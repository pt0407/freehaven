// The country is 4,000 km across, and the graphics chip only counts finely to
// about a hundred. So the map in the game's hands is always a piece of it, with
// a zero of its own (state.fx, state.fz); crossing out of the piece moves the
// zero. Away from New York City he is kept in the empty north-west of the map,
// where nothing that belongs to the city stands.
import { abroad } from '../day.js';

const STEP = 24576;                      // whole near squares and whole 64 m cells
const EDGE = 112000, INNER = 14000, HOME = 110000, BACK = 84000, MIDDLE = -63000;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export class Frames {
  constructor(game) {
    this.game = game; this.busy = false; this.tick = 0; this.last = undefined;
    this.known = new Map();
    if (game.state.giga) abroad.at = (x, z) => this.#sort(x, z);
  }

  // how much goes on at a spot, against the busiest of New York City
  #sort(x, z) {
    const s = this.game.state, size = s.sizes[0];
    if (s.surveyed(Math.floor(x / size), Math.floor(z / size))) return null;
    const key = `${Math.floor(x / 200)},${Math.floor(z / 200)}`, had = this.known.get(key);
    if (had) return had;
    const t = s.town(x, z), fast = this.game.nav.around(x, z, 70, true).some((e) => e.fast);
    const [kind, feet, parked, roads] = !t ? ['home', 0.002, 0, 0.13] : t.city ? (t.share < 0.16 ? ['work', 0.7, 0.9, 0.85] : t.share < 0.45 ? ['home', 0.26, 0.55, 0.55] : ['home', 0.08, 0.24, 0.32]) : t.share < 0.3 ? ['shops', 0.14, 0.6, 0.34] : ['home', 0.05, 0.2, 0.18];
    const out = { kind, feet, parked, roads: fast ? Math.max(roads, 0.62) : roads };
    if (this.known.size > 4000) this.known.clear();
    this.known.set(key, out);
    return out;
  }

  get home() { const s = this.game.state; return !s.fx && !s.fz; }

  // where he is in the whole country, in metres from the East Village
  whole(p = this.game.player.at) { const s = this.game.state; return { x: p.x + s.fx, z: p.z + s.fz }; }

  update(dt) {
    const g = this.game, s = g.state;
    if (!s.giga || this.busy || g.town?.room || (this.tick += dt) < 0.5) return;
    this.tick = 0;
    const p = g.player.at, w = this.whole(p), far = Math.max(Math.abs(w.x), Math.abs(w.z));
    if (this.home ? far > HOME : far < BACK || p.x < -EDGE || p.x > -INNER || p.z < -EDGE || p.z > -INNER) { this.go(w.x, w.z); return; }
    // a sign as he comes into a town, and at a state line
    const town = s.town(p.x, p.z), name = s.surveyed(Math.floor(p.x / s.sizes[0]), Math.floor(p.z / s.sizes[0])) ? 'New York City' : town?.name || null;
    if (this.last === undefined) this.last = name;
    if (name && name !== this.last) { this.last = name; if (name !== 'New York City' && !g.story.cine) g.hud.banner(name.toUpperCase(), town.state.name, '#f3ead2', 3.2); }
    if (!name && this.last && town == null) this.last = null;
  }

  // to a spot in the country, by car if he is in one. The screen is dark while it is made
  async go(x, z, { yaw = null, land = false, quiet = false } = {}) {
    const g = this.game, s = g.state, p = g.player, fade = document.getElementById('fade');
    if (this.busy) return;
    this.busy = true;
    // `quiet`: something else is over the picture already (trip.js)
    if (!quiet) { fade.style.transition = 'opacity .25s'; fade.style.opacity = '1'; await wait(260); }
    const near = Math.max(Math.abs(x), Math.abs(z)) < 100000, whole = (v) => (near ? 0 : Math.round((v - MIDDLE) / STEP) * STEP), fx = whole(x), fz = whole(z), dx = x - fx - p.at.x, dz = z - fz - p.at.z;
    // whoever was round him stays behind
    for (const car of [...g.fleet.cars]) if (car !== p.car) g.fleet.remove(car);
    for (const ped of [...g.crowd.peds]) g.crowd.remove(ped);
    const { phone } = g;
    if (phone?.way) phone.way = { ...phone.way, x: phone.way.x + s.fx - fx, z: phone.way.z + s.fz - fz };
    const sx = s.fx - fx, sz = s.fz - fz;
    if (fx !== s.fx || fz !== s.fz) s.shift(fx, fz);
    // (out of his body, that stays at its place in the country, and only he goes: cheats.js)
    if (p.away) { p.away.x += dx; p.away.z += dz; }
    for (const v of new Set([p.pos, p.car?.pos].filter(Boolean))) { v.x += p.away ? sx : dx; v.z += p.away ? sz : dz; }
    g.camera.position.x += dx; g.camera.position.z += dz;
    p.eyeY = null; g.dry = null; this.known.clear();
    // the ground, then what stands on it
    // what is far off may come later, but never before the streets round him: a busy Mac takes its time
    const from = performance.now(), all = () => !s.pending.size && !s.ready.length && !s.job && !s.todo.length;
    for (;;) {
      s.update(0.3, p.at, document.hidden ? 400 : 30);
      const under = s.height(p.at.x, p.at.z) != null, gone = performance.now() - from;
      if (under && (all() || (gone > 12000 && s.settled(p.at)))) break;
      if (gone > 90000) { console.warn('the streets here never came'); break; }
      await wait(30);
    }
    // set down in the lane of a plain street, part of the way along it, never in the middle of a crossing
    const plain = (e) => e.drive && !e.fast && !e.quick && !e.ramp;
    if (land) { const spot = g.nav.nearest(p.at.x, p.at.z, (e) => plain(e) && e.len > 45 && !/^(US|SR|INTERSTATE|COUNTY)/i.test(e.name || '')) || g.nav.nearest(p.at.x, p.at.z, plain); if (spot) spot.s = Math.min(Math.max(spot.s, Math.min(spot.edge.len / 2, 34)), Math.max(spot.edge.len / 2, spot.edge.len - 34)); if (spot?.edge && Math.hypot(...(({ x, z }) => [x - p.at.x, z - p.at.z])(g.nav.point(spot.edge, 1, spot.s, 0))) < 3500) { const q = g.nav.point(spot.edge, 1, spot.s, p.car ? 2 : spot.edge.width / 2 + 1.4); p.at.x = q.x; p.at.z = q.z; yaw ??= Math.atan2(spot.edge.pts.at(-1)[0] - spot.edge.pts[0][0], spot.edge.pts.at(-1)[1] - spot.edge.pts[0][1]); } }
    if (p.car && !p.away) p.car.place(p.at.x, p.at.z, yaw ?? p.car.yaw, g.world);
    p.at.y = g.world.floorAt(p.at.x, p.at.z);
    if (!p.away) p.pos.copy(p.at);
    if (yaw != null) p.yaw = p.camYaw = yaw;
    for (let i = 0; i < 40; i++) { g.homes.update(0.05, p.at); g.woods.update(p.at, g.camera, 30); }
    g.boroughs.prime(p.at);
    g.density.reset(); g.density.jumped = true;
    this.last = undefined;
    g.branches?.swap();
    if (!quiet) { fade.style.transition = 'opacity .6s'; fade.style.opacity = '0'; }
    this.busy = false;
  }

  // New York City's zero again, at once: something there is about to place him
  bring() {
    if (this.home) return;
    const g = this.game;
    for (const car of [...g.fleet.cars]) if (car !== g.player.car) g.fleet.remove(car);
    for (const ped of [...g.crowd.peds]) g.crowd.remove(ped);
    g.state.shift(0, 0);
    if (g.phone?.way) g.phone.way = null;
    this.known.clear(); this.last = undefined; g.density.jumped = true;
    g.branches?.swap();
  }

  // by name, for the map, tickets and tests: "Chicago", or [km east, km south]
  travel(to) {
    const s = this.game.state, at = typeof to === 'string' ? s.giga.places.find((p) => p[0].toLowerCase() === to.toLowerCase()) : [to, ...to];
    if (!at) return null;
    return this.go(at[1] * 1000, at[2] * 1000, { land: true });
  }
}

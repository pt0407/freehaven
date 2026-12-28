// A few cars nobody else drives, each left at the kerb in one place: to be come
// across, looked at, and taken by whoever does not mind the police hearing of it.
import { MODELS } from './cargen/index.js';

const NEAR = 170, FAR = 240, BACK = 700;      // put there, taken away, and out again after he has had it

export class Finds {
  // `list`: { kind, x, z (in the whole country), from, to (metres from there) }
  constructor(game, list) {
    this.game = game;
    this.list = list.map((f) => ({ from: 0, to: 60, ...f, car: null, had: false }));
    this.wait = 0;
  }

  add(f) { this.list.push({ from: 0, to: 60, ...f, car: null, had: false }); }

  update(dt) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.6;
    const g = this.game, me = g.frames.whole();
    for (const f of this.list) {
      const far = Math.hypot(f.x - me.x, f.z - me.z);
      if (f.car) {
        // his now, or a wreck: no longer looked after
        if (f.car.type !== 'parked' || f.car.taken || !g.fleet.cars.includes(f.car)) { f.car.keep = false; f.car = null; f.had = true; } else if (far > FAR + f.to) { g.fleet.remove(f.car); f.car = null; } else g.density.vacate(f.car.pos.x, f.car.pos.z, 6.5);
      } else if (f.had) { if (far > BACK && !g.fleet.cars.some((c) => c.kind === f.kind)) f.had = false; } else if (far < NEAR + f.to) this.#leave(f);
    }
  }

  // at the first stretch of kerb with room for it
  #leave(f) {
    const g = this.game, { nav, kerbs, fleet } = g, x = f.x - g.state.fx, z = f.z - g.state.fz;
    const off = (e) => { const m = e.pts[e.pts.length >> 1]; return Math.hypot(m[0] - x, m[1] - z); };
    const streets = nav.around(x, z, f.to + 60, true).filter((e) => e.drive && e.width >= 9 && !e.fast && !e.quick && !e.ramp && !e.open && e.len > 40).sort((a, b) => off(a) - off(b));
    for (const edge of streets) for (const side of [1, -1]) for (let s = 14; s < edge.len - 14; s += 5) {
      const kerb = kerbs.berth(edge, s, side);
      if (kerb == null) continue;
      const q = nav.point(edge, 1, s, side * (kerb - 1.2)), d = Math.hypot(q.x - x, q.z - z);
      if (d < f.from || d > f.to || kerbs.surface(q.x, q.z) !== 1) continue;
      const face = edge.oneway ? 1 : side;
      for (const o of [...fleet.cars]) if (o.type === 'parked' && !o.keep && Math.hypot(o.pos.x - q.x, o.pos.z - q.z) < 6.5) fleet.remove(o);
      g.density.vacate(q.x, q.z, 6.5);
      const car = f.car = fleet.add(g.garage.make(f.kind, MODELS[f.kind].colours[0]));
      car.place(q.x, q.z, Math.atan2(q.fx * face, q.fz * face), g.world);
      car.keep = true;
      return;
    }
  }
}

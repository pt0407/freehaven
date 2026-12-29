// The kerb is alive: somebody walks up to a parked car, goes round to the door,
// gets in, waits for a gap and drives off into the traffic, and others pull in
// where there is a space, get out and walk away. The spaces belong to density.js,
// the driving to drivers.js; this is what goes on between the two.
import { HIRE } from './cargen/index.js';
import { hipsOf, seatOf, seatPose } from './occupants.js';
import { backIn, lead } from './park.js';
import { clamp, damp, wrap } from './util.js';

const MOST = 4;                 // comings and goings at once
const FAR = 85, NEAR = 10;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// these have business of their own at the kerb
const NOT = new Set([...HIRE, 'transit', 'ambulance', 'icecream', 'police', 'patrol']);

export class Kerbside {
  constructor(game) {
    this.game = game;
    this.jobs = [];
    this.wait = 2;
    this.seen = { off: 0, in: 0, dropped: 0 };
  }

  get busy() {
    const g = this.game;
    return g.story?.cine || g.story?.dark || g.ops?.job || g.town?.room || g.trip?.on;
  }

  update(dt) {
    const g = this.game;
    for (let i = this.jobs.length - 1; i >= 0; i--) {
      const job = this.jobs[i];
      if (!this.#sound(job)) { this.#drop(job); this.jobs.splice(i, 1); continue; }
      job.t += dt;
      if (this[job.kind](job, dt)) this.jobs.splice(i, 1);
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.8;
    if (this.jobs.length >= MOST || this.busy) return;
    const p = g.player.at;
    if (Math.random() < 0.5 ? this.#leaving(p) || this.#arriving(p) : this.#arriving(p) || this.#leaving(p)) this.wait = 3 + Math.random() * 4;
  }

  // is everyone and everything still as this left it
  #sound(job) {
    const g = this.game, { car, ped } = job;
    if (!g.fleet.cars.includes(car) || car.damage > 0 || car.impact > 3 || car.byPlayer) return false;
    if (Math.hypot(car.pos.x - g.player.at.x, car.pos.z - g.player.at.z) > 140) return false;
    if (job.kind === 'arrive') return car.type === 'traffic' && !car.shaken;
    if (job.kind !== 'alight' && car.type !== 'parked') return false;
    return !ped || job.sat || g.crowd.peds.includes(ped) && ped.alive && ped.state === 'walk' && !ped.ragdoll && !ped.hostile && !ped.held && ped.brain === job.brain;
  }

  // let go of it, wherever it had got to
  #drop(job) {
    const { car, ped, slot } = job;
    this.seen.dropped++;
    if (ped && !job.sat && ped.brain === job.brain) { ped.brain = null; ped.keep = false; ped.edge = null; }
    // halfway into the seat: he is in it
    if (job.sat && !car.riders?.some((r) => r.person === ped.person)) this.#seat(job);
    slot.busy = false;
    if (car.berth) { car.berth = null; car.slideTo = 0; }
    if (car.type === 'parked' && !car.riders?.length) car.keep = false;
    else if (slot.car === car) this.game.density.vacate(slot);
    if (job.kind !== 'arrive') { car.blink = 0; if (car.riders?.length) car.keep = false; }
  }

  // ---- off to the car, and away ----

  #leaving(p) {
    const g = this.game, d = g.density, found = [];
    for (const [edge, slots] of d.curbs) {
      if (edge.pace) continue;
      for (const s of slots) {
        if (s.id == null || s.gone || s.busy || NOT.has(s.kind)) continue;
        const far = Math.hypot(s.x - p.x, s.z - p.z);
        if (far < NEAR || far > FAR || s.car && (d.moved(s) || s.car.riders?.length || s.car.keep)) continue;
        // it needs the space in front of it to swing out through
        if (slots.some((o) => o !== s && o.side === s.side && (o.id != null || o.busy) && (o.s - s.s) * s.face > 0 && (o.s - s.s) * s.face < 11)) continue;
        if ((s.face > 0 ? edge.len - s.s : s.s) < 24) continue;
        found.push([far + Math.random() * 40, s]);
      }
    }
    found.sort((a, b) => a[0] - b[0]);
    for (const [, slot] of found.slice(0, 8)) {
      const ped = this.#somebody(slot);
      if (!ped) continue;
      const car = d.flesh(slot);
      if (!car) return false;
      slot.busy = true;
      car.keep = true;
      const job = { kind: 'leave', slot, car, ped, phase: 'walk', t: 0, kerb: -slot.side * slot.face };
      const l = car.halfL, w = car.halfW, k = job.kerb, z = seatOf(car, 'driver').z;
      // along the pavement to it, then round behind it when its door is on the road side
      job.path = k > 0 ? [[w + 1.5, z, 1.4], [w + 0.5, z]] : [[-(w + 1.5), -l - 0.75, 1.4], [0, -l - 0.75], [w + 0.6, -l - 0.75], [w + 0.55, z]];
      this.#lead(job);
      this.jobs.push(job);
      return true;
    }
    return false;
  }

  // someone already walking on that bit of pavement
  #somebody(slot) {
    const g = this.game, d = g.density;
    const near = (w, x, z) => !w.cross && w.edge === slot.edge && w.side * w.dir === slot.side && Math.abs((w.dir > 0 ? w.s : w.edge.len - w.s) - slot.s) < 48 && Math.hypot(x - slot.x, z - slot.z) > 5;
    const ped = g.crowd.peds.find((q) => q.alive && !q.brain && !q.post && !q.route && !q.chat && !q.keep && !q.cop && !q.hostile && !q.ragdoll && q.state === 'walk' && q.role !== 'security' && near(q, q.pos.x, q.pos.z));
    if (ped) return ped;
    const i = d.walkers.findIndex((w) => near(w, w.x, w.z));
    return i < 0 ? null : d.promote(i);
  }

  // he has somewhere to be from now on
  #lead(job) {
    const { ped } = job;
    ped.cross = ped.plan = ped.act = ped.chat = null;
    ped.keep = true;
    ped.speed = Math.max(1.25, ped.speed || 0);
    job.brain = (q, dt) => this.#walk(job, q, dt);
    ped.brain = job.brain;
  }

  #at(car, x, z) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
    return { x: car.pos.x + x * c + z * s, z: car.pos.z - x * s + z * c };
  }

  // from one corner of the car to the next
  #walk(job, ped, dt) {
    const { car, path } = job, w = this.game.world, stand = () => { ped.person.move(0); ped.pos.y += (w.floorAt(ped.pos.x, ped.pos.z) - ped.pos.y) * damp(18, dt); };
    if (!path.length || job.phase !== 'walk') { stand(); return; }
    const [x, z, near = 0.3] = path[0], t = this.#at(car, x, z);
    // not round into the road in front of somebody
    const out = x > car.halfW && job.kerb < 0;
    if (out && !job.clear) {
      const a = this.#at(car, 0, z), b = this.#at(car, car.halfW + 1.4, z);
      if ((job.look = (job.look || 0) + dt) < 9 && this.game.signals.coming({ x0: a.x, z0: a.z, x1: b.x, z1: b.z }, 3.4)) {
        ped.yaw += wrap(car.yaw + Math.PI - ped.yaw) * damp(6, dt);
        stand();
        return;
      }
      job.clear = true;
    }
    // to the start of it he keeps to the pavement
    if (near > 1 && ped.edge && Math.hypot(t.x - ped.pos.x, t.z - ped.pos.z) > 4) {
      const k = this.game.kerbs, n = this.game.nav.nearest(ped.pos.x, ped.pos.z, (e) => e === ped.edge), goal = this.game.nav.nearest(t.x, t.z, (e) => e === ped.edge);
      if (n && goal) {
        const q = k.walk(ped.edge, 1, n.s + Math.sign(goal.s - n.s) * Math.min(3, Math.abs(goal.s - n.s)), job.slot.side, -0.9);
        ped.walkTo(q.x, q.z, ped.speed, dt, w);
        return;
      }
    }
    if (ped.walkTo(t.x, t.z, ped.speed, dt, w) < near) { path.shift(); job.stuck = 0; } else if ((job.stuck = (job.stuck || 0) + dt) > 40) job.lost = true;
  }

  leave(job, dt) {
    const { car, ped, slot } = job, g = this.game;
    if (job.lost) { this.#drop(job); return true; }
    if (job.phase === 'walk') {
      if (job.path.length) return false;
      job.phase = 'open';
      job.t = 0;
    } else if (job.phase === 'open') {
      ped.yaw += wrap(car.yaw - Math.PI / 2 - ped.yaw) * damp(12, dt);
      if (job.t > 0.35) car.swing('door', 1, 9);
      if (job.t < 0.85) return false;
      // into the car's own frame from here on
      const { person } = ped, root = person.root;
      job.sat = true;
      g.crowd.take(ped);
      ped.brain = null;
      car.rig.body.attach(root);
      job.from = root.position.clone();
      job.turn = wrap(ped.yaw - car.yaw);
      person.halt();
      person.play('idle', 0);
      job.phase = 'sit';
      job.t = 0;
    } else if (job.phase === 'sit') {
      const { person } = ped, seat = seatOf(car, 'driver'), w = smooth(job.t / 0.75);
      person.root.position.set(seat.x, seat.y - hipsOf(person), seat.z).lerp(job.from, 1 - w);
      person.root.rotation.set(0, job.turn * (1 - w), 0);
      person.tick(dt);
      seatPose(person, car, seat, w);
      if (job.t < 0.75) return false;
      car.swing('door', 0);
      this.#seat(job);
      job.phase = 'belt';
      job.t = 0;
      job.need = 1.6 + Math.random() * 1.6;
    } else if (job.phase === 'belt') {
      if (job.t < job.need) return false;
      this.#join(car, slot);
      car.blink = car.slide > 0 ? 1 : 2;
      car.starting = true;
      job.phase = 'gap';
      job.t = 0;
    } else {
      // out when there is room, less fussy the longer it takes
      const lane = g.nav.laneAt(car.edge, car.lane);
      if (job.t < 1.2 || !g.fleet.drivers.room(car, lane, job.t > 14 ? 1.6 : 3.4)) return false;
      g.density.vacate(slot);
      Object.assign(car, { type: 'traffic', keep: false, starting: false, slideTo: 0, keen: true });
      this.seen.off++;
      return true;
    }
    return false;
  }

  // he is one of its riders now: occupants.js sees to him
  #seat(job) {
    const { car, ped } = job, { person } = ped;
    person.key ||= `${person.name}|${null}`;
    for (const m of person.meshes) m.castShadow = false;
    car.riders = [{ seat: 'driver', name: person.name, tint: null, person }];
  }

  // where a car at the kerb is, as a driver in the street sees it
  #join(car, slot) {
    const { nav } = this.game, { edge, side, face } = slot, right = side * face;
    const lane = right > 0 ? nav.lanes(edge) - 1 : 0, lateral = right * (slot.kerb - 1.15);
    Object.assign(car, { edge, dir: face, s: face > 0 ? slot.s : edge.len - slot.s, lane, cruise: 8.5 + Math.random() * 3, held: 0, pace: 0, off: null, ahead: null, bend: null, round: null, turn: 0, berth: null, passing: null, blocked: 0 });
    car.slide = car.slideTo = lateral - nav.laneAt(edge, lane);
  }

  // ---- in to the kerb, and out of the car ----

  #arriving(p) {
    const g = this.game, { nav, density: d } = g;
    for (const car of g.fleet.cars) {
      if (car.type !== 'traffic' || NOT.has(car.kind) || car.berth || car.round != null || car.passing || car.pulled || car.damage > 0 || !(car.pace > 3)) continue;
      const far = Math.hypot(car.pos.x - p.x, car.pos.z - p.z);
      if (far > FAR + 20 || far < NEAR) continue;
      const slots = d.curbs.get(car.edge), lanes = nav.lanes(car.edge), lane = (car.lane || 0) % lanes;
      if (!slots) continue;
      for (const s of slots) {
        const right = s.side * s.face;
        if (s.face !== car.dir || s.id != null || s.car || s.gone || s.busy || lane !== (right > 0 ? lanes - 1 : 0)) continue;
        const at = s.face > 0 ? s.s : car.edge.len - s.s, to = at - car.s;
        if (to < 24 || to > 70 || car.edge.len - at < 12 || car.halfL > 2.9) continue;
        if (!g.fleet.free(s.x, s.z, 3)) continue;
        // room to run in to it nose first, or a space to be backed into
        const tight = slots.some((o) => o !== s && o.side === s.side && (o.id != null || o.busy) && (s.s - o.s) * s.face > -7 && (s.s - o.s) * s.face < 11), lateral = right * (s.kerb - car.halfW - 0.25);
        if (tight && (this.jobs.some((j) => j.back) || at + 8 > car.edge.len - 8)) continue;
        s.busy = true;
        const own = nav.laneAt(car.edge, car.lane || 0);
        car.berth = tight ? { s: at + lead(Math.abs(lateral - own)), lateral: own, slot: s, back: right } : { s: at, lateral, slot: s };
        this.jobs.push({ kind: 'arrive', slot: s, car, t: 0, back: tight ? right : 0 });
        return true;
      }
    }
    return false;
  }

  arrive(job) {
    const { car, slot } = job, g = this.game;
    if (job.move) { if (!job.move.done && job.t < 60) return false; }
    else if (!car.berth || job.t > 45 || car.edge !== slot.edge || car.s > car.berth.s + 3) { this.#drop(job); return true; }
    else if (car.pace > 0.25 || car.berth.s - car.s > 0.9) return false;
    else if (job.back) { job.move = backIn(g, car, { x: slot.x, z: slot.z, yaw: slot.yaw }, job.back); this.seen.back = (this.seen.back || 0) + 1; return false; }
    car.ai = null;
    // there. The space is his
    car.vel.set(0, 0);
    Object.assign(car, { type: 'parked', pace: 0, berth: null, braking: false, blink: 0, slide: 0, slideTo: 0, steer: 0, keep: true });
    g.density.occupy(slot, car);
    this.seen.in++;
    job.kind = 'alight';
    job.t = 0;
    job.need = 1.2 + Math.random();
    return false;
  }

  // out they get, one after another, and off along the pavement
  alight(job) {
    const { car, slot } = job, g = this.game;
    if (job.ped) {
      if (job.path.length && !job.lost) return false;
      const { ped } = job;
      Object.assign(ped, { brain: null, keep: false, edge: null, cross: null });
      job.ped = null;
      job.t = 0;
      job.need = 0;
    }
    const rider = g.occupants.assign(car)[0];
    if (!rider) { slot.busy = false; car.keep = false; return true; }
    if (job.t < job.need) return false;
    const seat = seatOf(car, rider.seat), left = seat.x > 0, w = car.halfW, l = car.halfL, kerb = -slot.side * slot.face;
    // not out into the road in front of somebody
    if (left === kerb < 0) {
      const a = this.#at(car, left ? w : -w, seat.z), b = this.#at(car, left ? w + 1.2 : -w - 1.2, seat.z);
      if (job.t < 9 && g.signals.coming({ x0: a.x, z0: a.z, x1: b.x, z1: b.z }, 3)) return false;
    }
    const ped = g.occupants.climbOut(car, rider.seat, 'calm');
    if (!ped) return false;
    const o = left ? 1 : -1;
    Object.assign(job, { ped, phase: 'walk', kerb: 1, stuck: 0, lost: false });
    job.path = o === kerb ? [[o * (w + 1.7), seat.z]] : [[o * (w + 0.6), -l - 0.75], [0, -l - 0.75], [kerb * (w + 1.7), -l - 0.75]];
    this.#lead(job);
    return false;
  }
}

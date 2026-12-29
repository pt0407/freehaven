// Crime that has nothing to do with him. Somebody has their phone snatched, the
// thief runs for it, a patrol car comes down the street with its siren on, and
// two officers get out: one makes the arrest, cuffs, search and all, and puts
// them in the back; the other takes down what happened. Then they drive away.
// The handiwork is in acts/custody.js. This is who, where and when.
import * as THREE from 'three';
import { Run } from './acts/act.js';
import { arrest, escort, filming, grab, handback, pocketed, robbed, snatch, statement, texting } from './acts/custody.js';
import { Item } from './acts/items.js';
import { hipsOf, seatOf, seatPose } from './occupants.js';
import { ROLES } from './people.js';
import { clamp, damp, pick, wrap } from './util.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class Arrests {
  constructor(game) {
    this.game = game;
    this.now = null;
    this.wait = 60 + Math.random() * 90;
    this.left = [];
    this.seen = { begun: 0, done: 0, dropped: [] };
  }

  get busy() {
    const g = this.game;
    return g.story?.cine || g.story?.dark || g.story?.inPrologue || g.ops?.job || g.ops?.field || g.town?.room || g.trip?.on || g.police.level > 0 || g.police.calls.length;
  }

  // the patrol car on its way, for the traffic to make room for
  get siren() { const n = this.now; return n?.car && !n.stopped ? n.car : null; }

  // a car they had to leave behind goes once it is out of sight
  #tidy() {
    const { fleet, camera, player } = this.game, look = camera.getWorldDirection(V());
    for (const car of [...this.left]) {
      const dx = car.pos.x - camera.position.x, dz = car.pos.z - camera.position.z, far = Math.hypot(dx, dz);
      if (!fleet.cars.includes(car) || car === player.car) this.left.splice(this.left.indexOf(car), 1);
      else if (far > 110 || far > 26 && (dx * look.x + dz * look.z) / far < 0.3) { this.left.splice(this.left.indexOf(car), 1); fleet.remove(car); }
    }
  }

  update(dt) {
    const n = this.now, g = this.game;
    if (this.left.length && Math.random() < dt * 2) this.#tidy();
    g.police.elsewhere = this.siren ? clamp(1.05 - flat(this.siren.pos, g.player.at) / 130, 0, 0.75) : 0;
    if (!n) {
      if ((this.wait -= dt) > 0) return;
      this.wait = 3;
      if (!this.busy) this.begin();
      return;
    }
    n.t += dt;
    const wrong = this.#wrong(n);
    if (wrong) { this.#end(wrong); return; }
    if (n.run.step(dt)) { this.seen.done++; this.#end(); }
  }

  // ---- where it is to happen ----

  begin(near = 15, far = 48) {
    const g = this.game, { crowd, player } = g, at = player.at;
    const free = (q) => q.alive && q.state === 'walk' && !q.brain && !q.post && !q.route && !q.chat && !q.cross && !q.keep && !q.cop && !q.hostile && !q.ragdoll && !q.rising && !q.deed && !q.act && !q.drunk
      && q.role !== 'security' && q.edge?.drive && !q.edge.quick && !q.edge.ramp && q.edge.len > 60;
    const look = g.camera.getWorldDirection(V());
    const all = crowd.peds.filter((q) => free(q) && flat(q.pos, at) < far + 25);
    const ahead = (q) => ((q.pos.x - at.x) * look.x + (q.pos.z - at.z) * look.z) / (flat(q.pos, at) || 1);
    const victims = all.filter((q) => { const d = flat(q.pos, at); return d > near && d < far; }).sort((a, b) => ahead(b) - ahead(a));
    for (const victim of victims.slice(0, 8)) {
      const thief = all.filter((q) => q !== victim && q.role === 'civilian' && q.person.name !== victim.person.name && q.edge === victim.edge && q.side * q.dir === victim.side * victim.dir && flat(q.pos, victim.pos) < 26).sort((a, b) => flat(a.pos, victim.pos) - flat(b.pos, victim.pos))[0];
      if (!thief) continue;
      const edge = victim.edge, side = victim.side * victim.dir, s = this.#along(edge, victim.pos);
      const plan = this.#plan(edge, side, s, 1) || this.#plan(edge, side, s, -1);
      if (!plan) continue;
      const n = this.now = { ...plan, victim, thief, edge, side, t: 0, cops: [], items: [], people: new Set([victim, thief]), seated: new Set() };
      victim.keep = thief.keep = true;
      n.run = new Run(this.#play(n));
      this.seen.begun++;
      return n;
    }
    return null;
  }

  #along(edge, p) { return this.game.nav.nearest(p.x, p.z, (e) => e === edge)?.s ?? 0; }

  // a place `along` a street and `out` from its middle, on one side of it
  #place(edge, side, along, out) { return this.game.nav.point(edge, 1, clamp(along, 0, edge.len), side * out); }
  #walkway(edge, side, along, off = 0) { return this.game.kerbs.walk(edge, 1, clamp(along, 0.5, edge.len - 0.5), side, off); }

  // `run`: which way the thief goes. There has to be a way through the parked cars where the patrol car stops
  #plan(edge, side, s, run) {
    const g = this.game, { nav, kerbs } = g, dir = edge.oneway || side > 0 ? 1 : -1, right = side * dir;
    for (const far of [26, 30, 22, 34, 38, 19, 43]) {
      const gap = s + run * far;
      if (gap < 15 || gap > edge.len - 15) continue;
      const kerb = kerbs.berth(edge, gap, side);
      if (kerb == null || !this.#through(edge, side, gap, kerb)) continue;
      const at = dir > 0 ? gap : edge.len - gap, from = this.#approach(edge, dir, at, right);
      if (from) return { flight: run, gap, kerb, dir, right, from };
    }
    return null;
  }

  // nothing stood in the way between the road and the pavement here
  #through(edge, side, along, kerb, except = null) {
    const g = this.game;
    if (g.density.curbs?.get(edge)?.some((o) => o.side === side && (o.id != null || o.car || o.busy) && o.car !== except && Math.abs(o.s - along) < 3.1)) return false;
    for (let out = kerb - 3.2; out < kerb + 1.4; out += 0.6) {
      const p = this.#place(edge, side, along, out);
      for (const car of g.fleet.cars) {
        if (car === except || car.type === 'traffic' && car.pace > 0.5 || Math.abs(car.pos.x - p.x) > 9 || Math.abs(car.pos.z - p.z) > 9) continue;
        const l = car.local(p.x, p.z);
        if (Math.abs(l.x) < car.halfW + 0.45 && Math.abs(l.z) < car.halfL + 0.45) return false;
      }
      if (out > kerb - 0.5) { const q = { x: p.x, y: 0, z: p.z }; g.world.pushCircle(q, 0.3, g.world.floorAt(p.x, p.z) + 0.2); if (Math.hypot(q.x - p.x, q.z - p.z) > 0.05) return false; }
    }
    return true;
  }

  // where the patrol car comes from: back along this street, or the one before it
  #approach(edge, dir, stop, right) {
    const g = this.game, { nav, fleet } = g, lane = (e) => (right > 0 ? nav.lanes(e) - 1 : 0), eye = g.camera.position, look = g.camera.getWorldDirection(V());
    const good = (e, d, s) => {
      const p = nav.point(e, d, s, nav.laneAt(e, lane(e))), dx = p.x - eye.x, dz = p.z - eye.z, far = Math.hypot(dx, dz);
      return fleet.free(p.x, p.z, 6) && (far > 75 || far > 16 && (dx * look.x + dz * look.z) / far < 0.35) ? { edge: e, dir: d, s, lane: lane(e), x: p.x, z: p.z, yaw: Math.atan2(p.fx, p.fz) } : null;
    };
    for (const back of [64, 78, 92, 52]) if (stop - back > 5) { const p = good(edge, dir, stop - back); if (p) return p; }
    const node = dir > 0 ? edge.a : edge.b, into = nav.point(edge, dir, 0, 0), fx = into.fx, fz = into.fz;
    const before = (nav.at[node] || []).filter((c) => c.edge !== edge && c.edge.drive && !c.edge.quick && !(c.edge.oneway && c.dir > 0) && c.edge.len > 24)
      .map((c) => { const q = nav.point(c.edge, -c.dir, c.edge.len, 0); return { c, on: q.fx * fx + q.fz * fz, turn: q.fx * fz - q.fz * fx }; }).sort((a, b) => b.on - a.on);
    for (const { c, on, turn } of before) for (const back of [68, 84, 100, 54]) {
      const s = c.edge.len - Math.max(12, back - stop);
      if (s < 5) continue;
      const p = good(c.edge, -c.dir, s);
      if (p) return { ...p, ahead: { edge, dir }, turn: on > 0.7 ? 0 : Math.sign(turn) };
    }
    return null;
  }

  // ---- what happens ----

  *#play(n) {
    const g = this.game, { doing, crowd, occupants, sound } = g, { victim, thief, edge, side } = n;
    // eyes on the phone, and someone coming up behind
    const phone = new Item('phone');
    n.items.push(phone);
    victim.speed = Math.min(victim.speed, 1.15);
    doing.give(victim, function* (a) { yield* texting(a, phone); }, {}, { lock: false, brave: true });
    thief.brain = (q, dt) => {
      const { yaw, pos } = victim, x = pos.x - Math.sin(yaw) * 0.5 - Math.cos(yaw) * 0.42, z = pos.z - Math.cos(yaw) * 0.5 + Math.sin(yaw) * 0.42;
      q.walkTo(x, z, Math.min(2.6, victim.speed + 0.35 + flat(q.pos, { x, z }) * 0.25), dt, g.world);
    };
    yield () => flat(thief.pos, victim.pos) < 0.95 || n.t > 30;
    if (n.t > 30) return;
    victim.deed.lock = true;
    victim.brain = (q) => q.person.move(0);
    yield this.#wait(doing.give(thief, function* (a) { yield a.turn(Math.atan2(victim.pos.x - a.pos.x, victim.pos.z - a.pos.z)); yield* snatch(a, phone); }, {}, { brave: true }));
    // gone, and into a pocket on the run
    thief.deed = null;
    doing.give(thief, function* (a) { yield 0.9; yield* pocketed(a, phone); }, {}, { lock: false, brave: true });
    sound.burst(0.1, 0.1, 900, 300);
    n.crime = true;
    thief.outlaw = true;
    victim.deed?.stop(false);
    victim.deed = null;
    const at = () => thief.pos.clone().add(V(0, 1.4, 0));
    doing.give(victim, function* (a) { yield* robbed(a, at); }, {}, { brave: true });
    this.#heads(victim.pos, 12, 5);
    const end = n.gap - n.flight * 4.5;
    let s = this.#along(edge, thief.pos), blown = 0;
    thief.brain = (q, dt) => {
      if (n.caught) { q.person.move(0); return; }
      if ((end - s) * n.flight > 0.6) {
        const p = this.#walkway(edge, side, s + n.flight * 3, 0);
        q.walkTo(p.x, p.z, 4.5 - Math.min(0.9, (blown += dt) * 0.08), dt, g.world);
        s = this.#along(edge, q.pos);
      } else { n.cornered = true; q.person.play('look_around', 0.4); }
    };
    this.#patrol(n);
    yield () => { const { car } = n; return car.pace < 0.25 && n.t > 2 && (car.berth && Math.abs(car.berth.s - car.s) < 1.6 && car.edge === edge || (car.still || 0) > 5 && flat(car.pos, thief.pos) < 55) || car.gone; };
    const { car } = n;
    n.stopped = true;
    // held up on the way: they get out where they are, and it stays there
    n.berth.s = Math.min(n.berth.s, car.s);
    if (Math.abs(n.berth.s - car.s) > 0.2 || car.edge !== edge) n.berth.s = car.s;
    n.berth.lateral = this.game.nav.laneAt(car.edge, car.lane || 0) + (car.slide || 0);
    car.berth = n.berth;
    car.slideTo = car.slide || 0;
    n.tick = () => { car.berth = n.berth; };
    sound.sample?.(sound.thud, 0.15, 1.4);
    // out, the one on the pavement side first
    yield 0.35;
    const [near, off] = n.right > 0 ? ['passenger', 'driver'] : ['driver', 'passenger'];
    const one = this.#out(n, near);
    yield 0.5;
    const two = this.#out(n, off);
    yield () => !one.rising;
    const cross = this.#crossing(n);
    const stepOut = this.#lead(one, [cross.road, cross.walk], 3.4);
    yield () => !two.rising || flat(one.pos, thief.pos) < 6;
    const w = car.halfW + 0.7, l = car.halfL + 0.75, away = -n.right;
    // the driver comes round the back of the car, and stands off with a hand on the belt
    const round = this.#lead(two, [() => this.#at(car, -away * w, -l), () => this.#at(car, away * w, -l), cross.road, cross.walk], 3.2);
    yield stepOut;
    // after them, if they have not run into the officers' arms
    const chase = this.#lead(one, [() => thief.pos], 5.3, 3.1);
    let shout = 0;
    yield (dt) => {
      if ((shout -= dt) < 0) { shout = 3.5; doing.say(pick(['Stop! Police!', 'Police! Don’t move!', 'Stay right there!']), one); }
      return chase() || flat(one.pos, thief.pos) < 3.2;
    };
    yield () => !thief.ragdoll && !thief.rising;
    n.caught = true;
    n.stage = 'cuffs';
    one.brain = (q) => q.person.move(0);
    this.#heads(thief.pos, 11, 4, true);
    const mine = this;
    let loaded = false;
    const held = doing.give(one, function* (a) {
      yield* arrest(a, {
        suspect: thief, carry: 'phone', click: (k) => { if (doing.near(thief.pos, 14)) for (let i = 0; i < 4; i++) sound.tone(2100 + k * 200, 0.02, 0.05, 1500, i * 0.035); },
        walk: function* (o, them) {
          o.say('You have the right to remain silent.', 2.2);
          yield* mine.#load(n, o, them);
        },
      });
      loaded = true;
    }, {}, { brave: true });
    // meanwhile the other one talks to whoever was robbed
    yield () => round() || held.over;
    const spot = this.#walkway(edge, side, n.gap - n.flight * 11, 0.3);
    yield () => !victim.deed || victim.deed.over || held.over;
    const come = this.#lead(victim, [() => spot], 1.7), meet = this.#lead(two, [() => ({ x: spot.x + Math.sin(this.#way(n)) * 1.1, z: spot.z + Math.cos(this.#way(n)) * 1.1 })], 1.7);
    yield () => (come() && meet()) || n.t > 110;
    const told = doing.give(two, function* (a) { yield* statement(a, { victim, lines: 3 }); yield* handback(a, victim); }, {}, { brave: true });
    yield () => loaded || held.over;
    if (!loaded) return;
    n.stage = 'leave';
    // round to the front, and in
    one.deed = null;
    yield this.#lead(one, [() => this.#at(car, n.right * -(car.halfW + 0.62), seatOf(car, near).z - 0.1)], 1.5);
    yield this.#board(n, one, near);
    n.stage = 'statement';
    yield this.#wait(told);
    n.stage = 'back';
    this.#free(n, victim);
    const back = this.#crossing(n);
    yield this.#lead(two, [back.walk, back.road, () => this.#at(car, away * w, -l), () => this.#at(car, -away * w, -l), () => this.#at(car, -away * (car.halfW + 0.62), seatOf(car, off).z - 0.1)], 1.7);
    yield this.#board(n, two, off);
    yield 1.6;
    // off to the precinct, no hurry about it
    n.tick = null;
    car.trick.siren = false;
    Object.assign(car, { berth: null, slideTo: 0, keep: false, cruise: 9.5, keen: true });
    n.car = null;
    yield 1;
  }

  // the way from the officers to whoever they are asking
  #way(n) { const a = this.#walkway(n.edge, n.side, n.gap - n.flight * 11), b = this.#walkway(n.edge, n.side, n.gap); return Math.atan2(b.x - a.x, b.z - a.z); }

  #wait(act) { return () => !act || act.over; }

  #patrol(n) {
    const g = this.game, { fleet, garage } = g, f = n.from, car = fleet.add(garage.make(Math.random() < 0.5 ? 'patrol' : 'police'));
    const one = pick(ROLES.police), names = [one, ROLES.police.find((q) => q !== one) || one];
    const seat = seatOf(car, n.right > 0 ? 'rear1' : 'rear0');
    // so that its back door comes to rest beside the way through
    const stop = (n.dir > 0 ? n.gap : n.edge.len - n.gap) - seat.z;
    Object.assign(car, { type: 'traffic', edge: f.edge, dir: f.dir, s: f.s, lane: f.lane, cruise: 15.5, held: 0, pace: 12, off: null, ahead: f.ahead || null, turn: f.turn || 0, keep: true, keen: true, trick: { siren: true, auto: true } });
    car.riders = ['driver', 'passenger'].map((id, i) => ({ seat: id, name: names[i], tint: null, person: null }));
    car.place(f.x, f.z, f.yaw, g.world);
    const berth = { s: stop, lateral: n.right * Math.max(0.4, n.kerb - 3.15 - car.halfW), slot: null };
    n.car = car;
    // told to stop only once it is in the right street
    n.tick = () => { if (!car.berth && car.edge === n.edge) car.berth = berth; };
    n.berth = berth;
    if (car.edge === n.edge) car.berth = berth;
    else car.berth = null;
    car.gone = false;
    return car;
  }

  #out(n, id) {
    const ped = this.game.occupants.climbOut(n.car, id, 'calm');
    ped.keep = ped.cop = true;
    ped.hostile = false;
    ped.brain = (q) => q.person.move(0);
    n.cops.push(ped);
    n.people.add(ped);
    return ped;
  }

  // through the parked cars, as near the back door as may be
  #crossing(n) {
    const { car, edge, side } = n, seat = seatOf(car, n.right > 0 ? 'rear1' : 'rear0'), door = this.#at(car, -n.right * car.halfW, seat.z), s = this.#along(edge, door);
    let best = n.gap;
    for (const off of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6.5, -6.5, 8, -8, 10, -10]) if (this.#through(edge, side, s + off, n.kerb, car)) { best = s + off; break; }
    const out = flat(this.#place(edge, side, s, 0), door) + 0.75;
    return { along: best, road: () => this.#place(edge, side, best, Math.min(out, n.kerb - 0.4)), walk: () => this.#walkway(edge, side, best, 0) };
  }

  #at(car, x, z) { const s = Math.sin(car.yaw), c = Math.cos(car.yaw); return V(car.pos.x + x * c + z * s, car.pos.y, car.pos.z - x * s + z * c); }

  // on foot from place to place; true once there. `close` is near enough to the last
  #lead(ped, path, pace, close = 0.3) {
    const { world } = this.game, left = [...path];
    let done = false, stuck = 0;
    ped.brain = (q, dt) => {
      const to = left[0]?.();
      if (!to || done) { q.person.move(0); q.pos.y += (world.floorAt(q.pos.x, q.pos.z) - q.pos.y) * damp(18, dt); done = true; return; }
      const far = q.walkTo(to.x, to.z, pace, dt, world);
      if (far < (left.length > 1 ? 0.5 : close)) { left.shift(); stuck = 0; } else if ((stuck += dt) > 16) { left.shift(); stuck = 0; }
      if (!left.length) done = true;
    };
    return () => done || !!ped.deed;
  }

  // ---- into the back ----

  *#load(n, a, s) {
    n.stage = 'walk';
    const g = this.game, { car } = n, id = n.right > 0 ? 'rear1' : 'rear0', seat = seatOf(car, id), x = Math.sign(seat.x), door = g.occupants.doorOf(id), w = car.halfW, them = s.who;
    const cross = this.#crossing(n), stand = this.#at(car, x * (w + 0.95), seat.z - 0.55);
    yield* escort(a, s, [cross.walk(), cross.road(), stand].map((p) => [p.x, p.z]));
    // the door, with the free hand
    const face = car.yaw - x * Math.PI / 2;
    n.stage = 'door';
    yield s.turn(face);
    const handle = this.#at(car, x * (w + 0.02), seat.z - 0.28).setY(car.pos.y + 0.94);
    a.look(handle);
    yield a.to('L', handle, [1, 0, -0.15], [0, 0.2, 1], 0.45);
    car.swing(door, 1, 60);
    g.sound.sample?.(g.sound.thud, 0.12, 1.7);
    yield [a.to('L', this.#at(car, x * (w + 0.5), seat.z - 0.2).setY(car.pos.y + 1.02), [0.9, 0, 0.3], [0.3, 0, -1], 0.5), 0.55];
    const by = this.#at(car, x * (w + 0.5), seat.z + 0.02);
    a.look(them);
    a.say('Watch your head.', 1.1);
    yield [s.go(by.x, by.z, face, 0.8), a.go(...this.#flat(this.#at(car, x * (w + 0.78), seat.z - 0.72)), face + x * 0.5, 0.9)];
    // a hand on the head, down and in
    const top = () => { const h = them.person.bones.Head; h.updateWorldMatrix(true, false); return h.getWorldPosition(V()).add(V(0, 0.17, 0)); };
    yield [grab(a, 'L', top, [0.95, -0.25, 0.1], [-0.2, -1, 0], { r: 0.02, seconds: 0.4, close: 0.35 }), a.free('R', 0.4)];
    n.stage = 'seat';
    const sit = this.#sit(n, them, id, 1.25);
    let t = 0;
    yield (dt) => { t += dt; if (t > 0.75 && !a.let) { a.let = true; a.free('L', 0.5)(0); a.look(null); } return sit(dt); };
    s.over = true;
    // and shut it
    const edgeOf = () => this.#at(car, x * (w + 0.62), seat.z + 0.3).setY(car.pos.y + 1.0);
    yield a.to('R', edgeOf, [0.8, 0, 0.5], [0.5, 0, 0.8], 0.45);
    car.swing(door, 0);
    yield [a.to('R', () => this.#at(car, x * (w + 0.06), seat.z + 0.05).setY(car.pos.y + 1.0), [0.4, 0, 0.9], [0.9, 0, 0], 0.32), 0.35];
    g.sound.sample?.(g.sound.thud, 0.35, 1.15);
    yield a.free('R', 0.4);
    // called in, on the set at the shoulder
    a.look(() => a.body.spot(0.5, -0.4, 0.1));
    yield a.hold('L', [0.13, -0.15, 0.0], [-0.3, 0.25, 0.9], [-0.9, 0, -0.3], 0.45);
    g.sound.tone(1250, 0.05, 0.05, 1250);
    yield a.say(pick(['Central, one in custody. Heading in.', 'Central, show us with one under arrest.']), 2);
    g.sound.tone(900, 0.05, 0.04, 900);
    a.look(null);
    yield a.free('L', 0.4);
  }
  #flat(p) { return [p.x, p.z]; }

  // from standing at the door to sitting in the seat, and one of its riders from then on
  #sit(n, ped, id, long) {
    const g = this.game, { car } = n, { person } = ped, seat = seatOf(car, id), root = person.root, bound = !!person.body?.cuffs;
    let t = 0, from = null, turn = 0;
    return (dt) => {
      if (!from) {
        g.crowd.take(ped);
        n.seated.add(ped);
        ped.brain = null;
        car.rig.body.attach(root);
        from = root.position.clone();
        turn = wrap(ped.yaw - car.yaw);
        person.halt();
        person.play('idle', 0);
      }
      t += dt;
      const w = smooth(t / long);
      root.position.set(seat.x, seat.y - hipsOf(person), seat.z).lerp(from, 1 - w);
      root.rotation.set(0, turn * (1 - w), 0);
      // the hands stay where the cuffs have them: worked out from the way he faces in the world
      if (person.body) person.body.yaw = car.yaw + turn * (1 - w);
      person.tick(dt);
      seatPose(person, car, seat, w);
      // ducked under the edge of the roof
      const low = Math.sin(Math.PI * Math.min(1, w * 1.05)) * 0.55, yaw = car.yaw + turn * (1 - w);
      if (low > 0.01) for (const name of ['Spine1', 'Neck']) person.lean(name, V(Math.cos(yaw), 0, -Math.sin(yaw)), low * 0.5);
      if (t < long) return false;
      if (person.body) {
        for (const side of ['L', 'R']) Object.assign(person.body.hands[side], { goal: null, last: null, weight: 0, wantFingers: null });
        person.body.yaw = null;
        person.body.awake = false;
      }
      seatPose(person, car, seat, 1);
      if (bound) person.body.cuffs?.tick();
      person.key ||= `${person.name}|${null}`;
      for (const m of person.meshes) m.castShadow = false;
      car.riders.push({ seat: id, name: person.name, tint: null, person });
      return true;
    };
  }

  // an officer back into the car
  *#board(n, ped, id) {
    const { car } = n, seat = seatOf(car, id), x = Math.sign(seat.x), door = this.game.occupants.doorOf(id), face = car.yaw - x * Math.PI / 2;
    let t = 0;
    ped.brain = (q, dt) => { q.person.move(0); q.yaw += wrap(face - q.yaw) * damp(12, dt); };
    yield (dt) => { t += dt; if (t > 0.35) car.swing(door, 1, 9); return t > 0.85; };
    yield this.#sit(n, ped, id, 0.75);
    car.swing(door, 0);
  }

  // ---- those looking on ----

  #heads(at, reach, most, film = false) {
    const { crowd, doing } = this.game, n = this.now;
    let k = 0;
    for (const q of crowd.peds) {
      if (k >= most || q.deed || q.brain || q.post || q.cop || !q.alive || q.state !== 'walk' || q.ragdoll || n.people.has(q)) continue;
      const far = flat(q.pos, at);
      if (far > reach || far < 1.5) continue;
      k++;
      if (film && far > 2.6 && k <= 2) doing.give(q, function* (a) { yield* filming(a, () => at.clone().add(V(0, 1.2, 0)), 7 + Math.random() * 6); });
      else { q.stare = 1.4 + Math.random() * 2.4; q.yaw = Math.atan2(at.x - q.pos.x, at.z - q.pos.z); }
    }
  }

  // ---- when it goes wrong ----

  #wrong(n) {
    const g = this.game, { crowd, fleet } = g;
    n.tick?.();
    if (g.police.level > 0) return 'wanted';
    if (g.town.room || g.trip?.on) return 'away';
    if (n.t > 200) return 'too long';
    if (flat(n.car && (n.seated.size || n.stopped) ? n.car.pos : n.victim.pos, g.player.at) > 170) return 'far';
    for (const q of n.people) {
      if (n.seated.has(q)) continue;
      if (!crowd.peds.includes(q)) return 'lost someone';
      if (!q.alive) return 'dead';
      // the thief brought down on the way: somebody has done the officers' work for them
      if (q.ragdoll || q.rising) { if (q === n.thief && n.crime && !n.caught) { this.#helped(n); continue; } if (q.ragdoll) return 'knocked down'; }
      if (q.state === 'fight' || q.hostile) return 'fight';
    }
    const { car } = n;
    if (car && (!fleet.cars.includes(car) || car.type !== 'traffic' || car.damage > 25)) return 'car';
    if (car && !n.stopped && n.t > 75) return 'stuck';
    return null;
  }

  // he stopped them: they are grateful, and stay where they fell
  #helped(n) {
    const g = this.game, { thief, victim } = n;
    if (n.helped || flat(thief.pos, g.player.at) > 5) return;
    n.helped = true;
    n.gap0 = n.gap;
    thief.brain = (q) => q.person.play('waiting', 0.4);
    g.doing.say('You got them! Thank you!', victim);
    g.earn?.(60, 'For stopping a thief');
  }

  #free(n, ped) { if (!ped || n.seated.has(ped)) return; ped.brain = null; ped.keep = false; ped.edge = ped.cross = ped.plan = null; ped.sated = true; n.people.delete(ped); }

  #end(why = null) {
    const n = this.now, g = this.game;
    this.now = null;
    this.wait = 150 + Math.random() * 200;
    if (why) this.seen.dropped.push(`${why} ${n.t.toFixed(0)} in ${n.stage || 'chase'}`);
    n.run.gen.return?.();
    for (const q of [...n.people]) {
      if (q.deed) { q.deed.stop(false); q.deed = null; }
      q.person.body?.cuffs?.remove();
      this.#free(n, q);
      if (q === n.thief && q.alive && n.crime && !n.seated.has(q) && !q.ragdoll) { q.state = 'flee'; q.timer = 14; q.threat.copy(n.cops[0]?.pos || g.player.pos); }
    }
    n.thief.outlaw = false;
    for (const q of n.cops) if (g.police.level > 0 && q.alive && !n.seated.has(q)) g.police.join(q);
    for (const item of n.items) if (!item.owner) item.dispose();
    const { car } = n;
    if (car && g.fleet.cars.includes(car)) {
      if (car.trick) car.trick.siren = false;
      car.keep = false;
      car.berth = null;
      // with nobody at the wheel it stays where it is
      if (car.type === 'traffic') { if (car.riders?.some((r) => r.seat === 'driver')) Object.assign(car, { cruise: 9.5, slideTo: 0 }); else { car.type = 'loose'; car.vel.set(0, 0); this.left.push(car); } }
    }
  }

  samples() { return []; }
}

// People with a day to get through. Each has a name, a home and a week: work,
// lunch, an errand or a drink after, home; a slower round at the weekend. They
// walk between the real doors, and you meet whoever is out as you pass.
import { pick } from './util.js';

const MANY = 96, SHOWN = 12;
const PACE = 1.35;          // metres a second, and so metres a minute of city time
const FIRST = ['Dana', 'Luis', 'Priya', 'Marcus', 'Yuki', 'Sofia', 'Omar', 'Grace', 'Andre', 'Nina', 'Tomasz', 'Bea', 'Kwame', 'Irene', 'Mateo', 'Leah', 'Sam', 'Ruth', 'Dev', 'Carmen', 'Oleg', 'Fay', 'Jamal', 'Ana', 'Theo', 'Mei', 'Pat', 'Ravi', 'Nadia', 'Cole', 'Ines', 'Hank'];
const LAST = ['Rivera', 'Kowalski', 'Chen', 'Baptiste', 'Okafor', 'Shapiro', 'Reyes', 'Novak', 'Haddad', 'Grant', 'Petrov', 'Diaz', 'Lindqvist', 'Amari', 'Moretti', 'Singh', 'Walsh', 'Tanaka', 'Boyd', 'Castillo'];

export class Residents {
  constructor(game, home) {
    this.game = game;
    this.clock = 0;
    this.all = [];
    const { town, world } = game;
    const doors = town.doors, anchor = (this.anchor = home || town.anchor);
    if (doors.length < 8) return;
    const near = doors.filter((d) => Math.hypot(d.x - anchor.x, d.z - anchor.z) < 300);
    if (!near.length) return;
    // where there is to go, by what it is
    this.shops = world.buildings.shops.filter((s) => s.name).map((s) => ({ kind: s.kind, name: s.name, x: s.x + s.nx * 0.75, z: s.z + s.nz * 0.75 }));
    let seed = 41;
    const random = (this.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const from = (list) => list[Math.floor(random() * list.length)];
    const work = town.places.map((p) => ({ name: p.name, x: p.x, z: p.z }));
    for (let i = 0; i < MANY; i++) {
      const home = from(near), r = random();
      const sort = r < 0.6 ? 'days' : r < 0.72 ? 'nights' : r < 0.86 ? 'student' : 'retired';
      // most work at one of the places, the rest in a shop or behind some other door
      const close = (list, reach) => list.filter((d) => Math.hypot(d.x - home.x, d.z - home.z) < reach && d !== home);
      const job = (sort === 'student' && town.places.find((p) => p.id === 'college')) || from(close(random() < 0.4 ? work : this.shops, 260)) || from(near);
      this.all.push({ id: i, name: `${from(FIRST)} ${from(LAST)}`, sort, home, job, body: null, ped: null, day: -1, legs: [], slack: random() });
    }
  }

  // the nearest few places of a kind to a spot, and one of them
  #place(kinds, at, reach, dice) {
    const list = this.shops.filter((s) => kinds.includes(s.kind) && Math.hypot(s.x - at.x, s.z - at.z) < reach);
    return list.length ? list[Math.floor(dice * list.length)] : null;
  }

  // today, as a list of walks: from where, to where, when, and why
  #plan(r, clock) {
    const legs = [], { home, job } = r;
    let where = home, free = 0;
    const dice = (n) => { const v = Math.sin((r.id * 97.3 + clock.day * 13.7 + n * 41.1)) * 43758.5; return v - Math.floor(v); };
    const go = (hour, to, why) => {
      if (!to || to === where) return;
      const start = Math.max(hour * 60, free);
      legs.push({ from: where, to, start, why });
      // the way is not worked out until it is needed: this is near enough
      free = start + Math.hypot(to.x - where.x, to.z - where.z) * 1.35 / PACE + 12;
      where = to;
    };
    const lunch = () => this.#place(['restaurant', 'fastfood', 'cafe', 'deli', 'bakery'], where, 95, dice(1));
    const at = (place, words) => (place ? `${words} ${place.name}` : words);
    if (!clock.workday) {
      const a = this.#place(['cafe', 'bakery', 'restaurant'], home, 150, dice(2)), b = this.#place(['clothing', 'vintage', 'books', 'records', 'grocery', 'flowers', 'shop'], home, 190, dice(3));
      go(9.4 + dice(4) * 2.4, a, at(a, 'getting brunch at'));
      go(12.6 + dice(5) * 2, b, at(b, 'shopping at'));
      go(15.5 + dice(6) * 2, home, 'heading home');
      if (dice(7) < 0.55 && r.sort !== 'retired') { const c = this.#place(['bar', 'restaurant', 'theatre'], home, 190, dice(8)); go(19.6 + dice(9) * 2, c, at(c, 'going out to')); go(23.1, home, 'heading home'); }
    } else if (r.sort === 'nights') {
      go(3.6, home, 'home from the night shift');
      const c = this.#place(['grocery', 'laundry', 'deli', 'pharmacy'], home, 150, dice(2));
      go(14 + dice(3) * 2, c, at(c, 'running errands at'));
      go(16.4, home, 'heading home');
      go(18.8 + dice(4), job, job.name ? at(job, 'on nights at') : 'off to the night shift');
    } else if (r.sort === 'retired') {
      const a = this.#place(['bakery', 'cafe', 'deli'], home, 150, dice(2)), b = this.#place(['grocery', 'pharmacy', 'bank', 'library', 'worship'], home, 190, dice(3));
      go(7.6 + dice(4) * 1.6, a, at(a, 'out for coffee at'));
      go(10.6 + dice(5), home, 'heading home');
      go(14 + dice(6) * 1.5, b, at(b, 'going to'));
      go(16.6 + dice(7), home, 'heading home');
    } else {
      const student = r.sort === 'student';
      go((student ? 8 : 6.6) + r.slack * 2.1, job, student ? 'late for class' : job.name ? at(job, 'going to work at') : 'going to work');
      const eat = lunch();
      if (eat && dice(10) < 0.75) { const back = where; go(11.7 + dice(11) * 1.2, eat, at(eat, 'getting lunch at')); go(13 + dice(12) * 0.6, back, student ? 'back to class' : 'back to work'); }
      const after = dice(13);
      const stop = after < 0.25 ? [['grocery', 'deli'], 'picking up dinner at'] : after < 0.4 ? [['gym'], 'going to'] : after < 0.62 ? [['bar', 'restaurant'], 'meeting friends at'] : after < 0.72 ? [['laundry', 'cleaners', 'pharmacy'], 'stopping by'] : null;
      const off = 16.4 + r.slack * 1.8 + dice(14) * 0.6;
      if (stop) { const s = this.#place(stop[0], home, 170, dice(15)); go(off, s, at(s, stop[1])); go(off + 1.6 + (after > 0.4 ? 1.6 : 0), home, 'heading home'); } else go(off, home, 'heading home');
    }
    r.day = clock.day;
    r.legs = legs;
    r.done = -1;
  }

  // along the pavements: which streets, and how far down each
  #way(leg) {
    const { nav, kerbs } = this.game, { from, to } = leg;
    const way = nav.route(from, to, (e) => !e.fast && !e.quick && !e.ramp);
    leg.way = [];
    leg.length = 1;
    if (!way.steps || way.lost) return;
    const { from: a, to: b } = way, side = (n, p) => ((p.x - n.x) * -n.fz + (p.z - n.z) * n.fx > 0 ? 1 : -1);
    let length = 0;
    leg.way = way.steps.map(({ edge, dir }, k) => {
      const start = k ? 0 : dir > 0 ? a.s : edge.len - a.s, stop = k < way.steps.length - 1 ? edge.len : dir > 0 ? b.s : edge.len - b.s;
      const step = { edge, dir, start, long: Math.max(0, stop - start) };
      length += step.long;
      return step;
    });
    leg.length = Math.max(1, length);
    leg.side = side(a, from) * leg.way[0].dir;          // the pavement his own door is on
    // the door he is going to: which street, how far down it and on which side
    leg.goal = { edge: b.edge, s: b.s, side: side(b, to), x: to.x, z: to.z };
    if (leg.way.some((step) => !kerbs.has(step.edge, step.dir, leg.side))) leg.way = [];
  }

  // how far along that is, and which street of the way it is on
  #along(leg, share) {
    const { kerbs } = this.game;
    let left = leg.length * share;
    for (let k = 0; k < leg.way.length; k++) {
      const { edge, dir, start, long } = leg.way[k];
      if (left > long && k < leg.way.length - 1) { left -= long; continue; }
      const [lo, hi] = kerbs.ends(edge, dir, leg.side), s = Math.max(lo, Math.min(hi, start + Math.min(left, long)));
      if (share < 0.02) return { x: leg.from.x, z: leg.from.z, leg: k, s };
      const q = kerbs.walk(edge, dir, s, leg.side, 0.6);
      return { x: q.x, z: q.z, leg: k, s };
    }
    return null;
  }

  update(dt) {
    this.#tag();
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.7;
    const { crowd, player, clock, world, story } = this.game;
    const at = player.at;
    if (Math.hypot(at.x - this.anchor.x, at.z - this.anchor.z) > 700) return;
    // slept, or skipped ahead: whoever was out has long since got there
    const jumped = this.then != null && Math.abs(clock.total - this.then) > 30;
    this.then = clock.total;
    if (jumped) for (const r of this.all) if (r.ped) { if (r.ped.alive && crowd.peds.includes(r.ped)) crowd.remove(r.ped); r.ped = null; }
    let out = 0, routes = 3;
    for (const r of this.all) {
      if (r.ped && !crowd.peds.includes(r.ped)) r.ped = null;
      if (r.ped) {
        out++;
        if (r.ped.arrived) { crowd.remove(r.ped); r.ped = null; r.done = r.now; }
      }
    }
    for (const r of this.all) {
      if (r.ped || out >= SHOWN || r.gone) continue;
      if (r.day !== clock.day) this.#plan(r, clock);
      const i = r.legs.findIndex((leg, k) => clock.minutes >= leg.start && k > r.done && clock.minutes < leg.start + (leg.length ?? 500) / PACE);
      if (i < 0) continue;
      const leg = r.legs[i];
      if (!leg.way) { if (routes-- <= 0) continue; this.#way(leg); }
      if (!leg.way.length) { r.done = i; continue; }
      const share = (clock.minutes - leg.start) / (leg.length / PACE);
      if (share >= 1) { r.done = i; continue; }
      const spot = this.#along(leg, share);
      if (!spot) continue;
      const far = Math.hypot(spot.x - at.x, spot.z - at.z);
      // nobody appears under his nose, unless it is out of a doorway
      if (far > 80 || (far < 16 && share > 0.08) || world.inBuilding(spot.x, spot.z, 0.1)) continue;
      const person = r.body ? crowd.named(r.body) : crowd.somebody();
      if (person.name.startsWith('police')) { crowd.spare.push(person); continue; }
      r.body = person.name;
      const ped = crowd.add(person, spot.x, spot.z);
      ped.route = { ...leg.goal, steps: leg.way, leg: spot.leg };
      Object.assign(ped, { edge: leg.way[spot.leg].edge, dir: leg.way[spot.leg].dir, s: spot.s, side: leg.side, off: Math.random() * 2.4 - 0.6 });
      ped.speed = PACE * (/late|work at/.test(leg.why) ? 1.18 : 0.92 + Math.random() * 0.2);
      ped.person.style = Math.random() < 0.2 ? pick(['walk_stroll', 'walk_cool']) : null;
      ped.resident = r;
      r.ped = ped;
      r.now = i;
      out++;
    }
    // whoever is killed does not turn up again tomorrow
    if (!story.inPrologue) for (const r of this.all) if (r.ped && !r.ped.alive) r.gone = true;
  }

  // who that is and what they are up to, over whoever he is close to and facing
  #tag() {
    const { player: p, camera, crowd, hud } = this.game;
    let best = null, near = 7;
    if (!p.car && !p.dead && !this.game.story.busy) {
      const yaw = p.camYaw;
      for (const r of this.all) {
        const ped = r.ped;
        if (!ped || !ped.route || ped.state !== 'walk' || !crowd.peds.includes(ped)) continue;
        const dx = ped.pos.x - p.pos.x, dz = ped.pos.z - p.pos.z, d = Math.hypot(dx, dz);
        if (d < near && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (d || 1) > 0.5) { near = d; best = r; }
      }
    }
    hud.over(best && best.ped, best ? [best.name, best.legs[best.now]?.why || ''] : null, camera);
  }
}

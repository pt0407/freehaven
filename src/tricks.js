// What some cars can do that the others cannot. A model's sheet (cargen/brands.js)
// lists its `tricks`: the first with a key is worked with F, the second with X,
// and the rest are simply how that car is.
import { FLEET, MODELS, swingDoor } from './cargen/index.js';
import { abroad } from './day.js';
import { clamp, damp, lerp, pick, wrap } from './util.js';

const $ = (id) => document.getElementById(id);
const KEYS = ['F', 'X'];
// what each is called on the screen; `key` ones take a key, `hold` while it is down
export const TRICKS = {
  roof: { name: 'Roof', key: true }, wing: { name: 'Wing', key: true }, sport: { name: 'Sport mode', key: true }, air: { name: 'Ride height', key: true },
  auto: { name: 'Autopilot', key: true }, low: { name: 'Low range', key: true }, tow: { name: 'Tow hook', key: true }, siren: { name: 'Siren', key: true },
  chime: { name: 'Sell ice cream', key: true }, aid: { name: 'First aid', key: true }, nitro: { name: 'Nitrous', key: true, hold: true }, surge: { name: 'Overboost', key: true, hold: true },
  hop: { name: 'Hydraulics', key: true, hold: true },
  launch: { name: 'Launch control' }, guard: { name: 'Collision guard' }, armour: { name: 'Armoured' }, tune: { name: 'Musical horn' },
};
const modelOf = (car) => MODELS[FLEET[car.kind]?.model || car.kind];
export const tricksOf = (car) => FLEET[car.kind]?.tricks || modelOf(car).tricks || [];
// how much grip is left off the tarmac
const ROUGH = { 'off-roader': 0.95, pickup: 0.88, 'luxury SUV': 0.88, 'family SUV': 0.84, 'compact SUV': 0.8, estate: 0.78, supercar: 0.58, 'electric hypercar': 0.58, 'sports car': 0.62, roadster: 0.62 };
const TUNES = {
  // two that are nobody's: a street song a century old, and a nursery one
  tune: [[392, 0.12], [392, 0.12], [392, 0.12], [523, 0.3], [659, 0.2], [392, 0.12], [392, 0.12], [392, 0.12], [523, 0.3], [659, 0.3]],
  chime: [[784, 0.26], [784, 0.26], [1175, 0.26], [1175, 0.26], [1319, 0.26], [1319, 0.26], [1175, 0.5], [1047, 0.26], [1047, 0.26], [988, 0.26], [988, 0.26], [880, 0.26], [880, 0.26], [784, 0.5]],
};

export class Tricks {
  constructor(game) {
    this.game = game;
    this.car = null;
    this.known = new Set();      // kinds he has been told about
    this.moving = new Set();     // cars with a roof or a wing on the move, or something on the hook
    this.shown = '';
  }

  // which trick a key works in the car he is in
  at(key) { return this.car ? tricksOf(this.car).filter((t) => TRICKS[t].key)[KEYS.indexOf(key)] : null; }

  // a car's own state, made when first wanted
  #of(car) {
    return car.trick ||= { gas: 1, roof: 0, roofTo: 0, wing: 0, wingUp: false, level: 0, sport: false, low: false, siren: false, chime: false, auto: false, charge: 0, launch: 0, pose: { y: 0, pitch: 0, roll: 0 }, held: 0, aid: -1e9 };
  }

  // ---- the keys ----

  press(key) {
    const car = this.car, id = this.at(key), { hud, sound, player: p, gps } = this.game;
    if (!id) return false;
    const s = this.#of(car);
    if (id === 'roof') {
      if (car.speed > 14) { hud.toast('Too fast for the roof'); return true; }
      s.roofTo = s.roofTo ? 0 : 1;
      this.moving.add(car);
      sound.tone(140, 0.12, 1.6, s.roofTo ? 170 : 115);
    } else if (id === 'wing') { s.wingUp = !s.wingUp; hud.toast(s.wingUp ? 'Wing up' : 'Wing automatic'); } else if (id === 'sport') {
      s.sport = !s.sport;
      hud.toast(s.sport ? 'Sport: sharper and lower' : 'Comfort');
    } else if (id === 'air') {
      s.level = s.level === 0 ? 1 : s.level === 1 ? -1 : 0;
      sound.burst(0.25, 0.9, 2600, 500, 'bandpass');
      hud.toast(['Lowered', 'Normal height', 'Raised for rough ground'][s.level + 1]);
    } else if (id === 'low') { s.low = !s.low; sound.tone(90, 0.3, 0.12, 60); hud.toast(s.low ? 'Low range, all wheels locked' : 'High range'); } else if (id === 'auto') {
      if (s.auto) this.#wheel('You have the wheel');
      else if (!gps.route) hud.toast('Pick a place on the map or phone first');
      else { s.auto = true; s.lost = s.stuck = s.back = s.round = 0; s.flip = null; sound.ping(); hud.toast(car.kind === 'sovereign' ? 'Chauffeur is driving' : 'Autopilot on. Steer or brake to take over'); }
    } else if (id === 'tow') { if (car.tow) this.drop(car); else this.#hook(car); } else if (id === 'siren') { s.siren = !s.siren; hud.toast(s.siren ? 'Siren on' : 'Siren off'); if (!s.siren) sound.wail(0); } else if (id === 'chime') {
      s.chime = !s.chime;
      s.next = 0;
      hud.toast(s.chime ? 'Chimes on. Park up and wait for a queue' : 'Chimes off');
    } else if (id === 'aid') {
      if (car.speed > 1) hud.toast('Pull over first');
      else if (this.game.time - s.aid < 90) hud.toast(`Restocking, ${Math.ceil(90 - (this.game.time - s.aid))} s`);
      else if (p.health >= 100 && p.bleeding < 0.05 && p.limp < 0.05 && p.armHurt < 0.05) hud.toast('Nothing to treat');
      else { s.aid = this.game.time; p.health = 100; p.bleeding = p.limp = p.armHurt = 0; sound.ping(); hud.toast('Patched up in the back'); }
    } else if (id === 'hop') { s.jump = true; }
    return true;
  }

  // the horn, where the car has one of its own
  horn() {
    if (!this.car || !tricksOf(this.car).includes('tune')) return false;
    this.#play('tune', 0.4);
    return true;
  }

  #play(name, volume) {
    let at = 0;
    for (const [f, long] of TUNES[name]) { this.game.sound.tone(f, volume, long * 1.6, f, at); at += long; }
    return at;
  }

  #wheel(words) {
    const s = this.#of(this.car);
    if (!s.auto) return;
    s.auto = false;
    this.game.hud.toast(words);
  }

  // ---- what reaches the wheels: his hands, or the car's own ----

  steer(dt, input) {
    const { game } = this, p = game.player, car = p.car;
    if (car !== this.car) this.#change(car);
    if (!car || car.type !== 'player') return input;
    const list = tricksOf(car), s = this.#of(car), keys = game.keys;
    let out = input;
    const tune = { power: 1, top: 1, side: 1, brake: 1, grip: 1, turn: 1, lean: 1 };
    this.#ground(car, s, dt, tune, list);

    // a shot of gas while it lasts
    const boost = list.includes('nitro') ? 'nitro' : list.includes('surge') ? 'surge' : null;
    s.boosting = false;
    if (boost) {
      const down = keys.has(this.at('X') === boost ? 'KeyX' : 'KeyF');
      if (down && input?.throttle > 0 && s.gas > 0.02 && !s.dry) {
        s.boosting = true;
        s.gas = Math.max(0, s.gas - dt / (boost === 'surge' ? 5 : 4));
        s.dry = s.gas <= 0.02;
        tune.power *= boost === 'surge' ? 1.7 : 1.9;
        tune.top *= 1.14;
      } else {
        s.gas = Math.min(1, s.gas + dt / (boost === 'surge' ? 16 : 24));
        if (s.gas > 0.2) s.dry = false;
      }
    }

    // both pedals down and let go: away without a wheel turning in vain
    if (list.includes('launch')) {
      if (input?.hand && input.throttle > 0 && car.speed < 1.5) {
        s.charge = Math.min(1, s.charge + dt / 1.1);
        out = { ...input, throttle: 0, hand: true };
        car.revs = 0.4 + s.charge * 0.6;
        if (Math.random() < dt * 26 * s.charge) this.#smoke(car, 1);
      } else {
        car.revs = 0;
        if (s.charge > 0.35 && input?.throttle > 0 && !input.hand) { s.launch = 2.4 * s.charge; s.sent = s.charge; game.hud.toast(s.charge > 0.98 ? 'Perfect launch' : 'Launch'); }
        s.charge = 0;
      }
      if (s.launch > 0) {
        s.launch -= dt;
        if (!(input?.throttle > 0)) s.launch = 0;
        tune.power *= 1 + 0.85 * s.sent;
      }
    }

    if (list.includes('wing')) {
      const want = s.wingUp || car.speed > 24 ? 1 : 0, air = car.braking && car.speed > 18 ? 1 : 0;
      s.wing += (want - s.wing) * damp(3, dt);
      s.tilt = (s.tilt || 0) + (air * want - (s.tilt || 0)) * damp(9, dt);
      tune.side *= 1 + 0.08 * s.wing;
      tune.brake *= 1 + 0.2 * s.tilt;
      this.#wing(car, s);
    }
    if (s.sport) { tune.turn *= 1.25; tune.side *= 1.07; tune.lean *= 0.6; tune.power *= 1.08; }
    if (car.tow) { tune.power *= 0.72; tune.top *= 0.8; tune.brake *= 0.8; }
    if (s.level < 0) { tune.side *= 1.05; tune.lean *= 0.8; }

    if (list.includes('hop')) this.#hop(car, s, dt, input);
    if (s.auto) out = this.#pilot(car, s, dt, input) || out;
    if (list.includes('guard') && !s.auto) out = this.#guard(car, s, dt, out);
    car.tune = tune;
    // it signals for him: a wheel held over at a crawl
    const way = Math.abs(out?.steer || 0) > 0.6 && car.speed < 13 && car.speed > 0.8 ? Math.sign(out.steer) : 0;
    s.turning = way && way === s.way ? s.turning + dt : 0;
    s.way = way;
    if (s.turning > 0.25) { car.blink = way < 0 ? 1 : 2; s.off = 0.9; } else if ((s.off = (s.off || 0) - dt) <= 0) car.blink = 0;
    return out;
  }

  // on to another car, or none
  #change(car) {
    const was = this.car;
    if (was) {
      was.tune = null;
      was.revs = 0;
      was.blink = 0;
      if (was.trick) { was.trick.auto = false; if (was.trick.siren) this.game.sound.wail(0); was.trick.siren = false; }
    }
    this.car = car || null;
    if (!car) return;
    const list = tricksOf(car);
    if (!list.length || this.known.has(car.kind) || this.game.story.busy) return;
    this.known.add(car.kind);
    const words = list.filter((t) => TRICKS[t].key).map((t, i) => `${KEYS[i]}  ${TRICKS[t].name}`);
    if (list.includes('launch')) words.push('Space + W  Launch');
    const own = list.filter((t) => ['guard', 'armour', 'tune'].includes(t)).map((t) => TRICKS[t].name);
    this.game.hud.toast(`${modelOf(car).name}: ${[...words, ...own].join('   ')}`);
  }

  // tarmac or not, looked at a few times a second
  #ground(car, s, dt, tune, list) {
    const g = this.game;
    if ((s.look = (s.look || 0) - dt) <= 0) {
      s.look = 0.25;
      const out = abroad.at?.(car.pos.x, car.pos.z), n = !out || out.feet > 0.02 || car.airborne ? null : g.nav.nearest(car.pos.x, car.pos.z, (e) => e.drive || e.service);
      s.rough = !!n && Math.hypot(n.x - car.pos.x, n.z - car.pos.z) > n.edge.width / 2 + 2.5 && g.world.bridge?.(car.pos.x, car.pos.z, car.pos.y) == null;
    }
    if (s.low) { tune.power *= 1.45; tune.top *= 0.52; }
    if (!s.rough) return;
    let hold = ROUGH[modelOf(car).class] ?? 0.7;
    if (list.includes('low') && s.low) hold = 1; else if (s.level > 0) hold = Math.max(hold, 0.96);
    tune.grip *= hold;
    tune.power *= lerp(0.6, 1, hold);
    tune.top *= lerp(0.35, 1, hold);
    if (car.speed > 3 && !car.airborne) {
      car.sway.lift[1] += (Math.random() - 0.5) * Math.min(1, car.speed / 16) * (1.35 - hold) * dt * 60 * 0.12;
      if (Math.random() < dt * Math.min(20, car.speed)) g.fx.dust(car.pos.x - Math.sin(car.yaw) * car.halfL * 0.8, car.pos.y + 0.15, car.pos.z - Math.cos(car.yaw) * car.halfL * 0.8, 0x8d7d62, 1);
    }
  }

  #smoke(car, n) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw), back = -car.wheelbase / 2;
    for (const side of [-1, 1]) this.game.fx.dust(car.pos.x + s * back + c * side * car.halfW * 0.8, car.pos.y + 0.15, car.pos.z + c * back - s * side * car.halfW * 0.8, 0xd6d4d0, n);
  }

  // the rams under each corner
  #hop(car, s, dt, input) {
    const down = this.at('X') === 'hop' ? this.game.keys.has('KeyX') : this.game.keys.has('KeyF'), { pose } = s;
    s.held = down ? s.held + dt : 0;
    if (s.jump) {
      s.jump = false;
      if (!car.airborne && car.speed < 12) { s.bounce = 0.9; this.game.sound.burst(0.3, 0.25, 1800, 300, 'bandpass'); }
    }
    s.bounce = s.bounce > 0.02 ? s.bounce * Math.exp(-3.2 * dt) : 0;
    const beat = Math.abs(Math.sin((this.game.time * 9) % (Math.PI * 2))) * (s.bounce || 0), up = down && s.held > 0.18;
    const want = { y: up ? 0.12 : beat * 0.2, pitch: up ? clamp(-(input?.throttle || 0) * 0.07, -0.07, 0.07) : beat * -0.05, roll: up ? clamp(-(input?.steer || 0) * 0.09, -0.09, 0.09) : 0 };
    for (const k of ['y', 'pitch', 'roll']) pose[k] += (want[k] - pose[k]) * damp(up ? 9 : 16, dt);
  }

  // ---- it drives itself ----

  // what is in the way, and how fast he may go for it
  #ahead(car, reach, limit) {
    const g = this.game, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), bend = car.yawRate / Math.max(4, car.speed);
    this.block = null;
    const look = (x, z, half, wide, along0, what) => {
      const dx = x - car.pos.x, dz = z - car.pos.z, along = dx * fx + dz * fz;
      if (along < 0 || along > reach) return;
      // the road ahead curves the way the car is turning
      const across = dx * fz - dz * fx - bend * along * along / 2;
      if (Math.abs(across) > car.halfW + wide) return;
      const gap = along - car.halfL - half;
      const room = car.trick.round > 0 ? 0.7 : 2.2, most = Math.max(0, Math.max(0, along0) + Math.sqrt(Math.max(0, gap - room) * 2 * 5.5));
      if (most < limit) { limit = most; this.block = what; }
    };
    for (const o of g.fleet.cars) if (o !== car && o !== car.tow && Math.abs(o.pos.y - car.pos.y) < 2.5) look(o.pos.x, o.pos.z, o.halfL * (0.4 + 0.6 * Math.abs(Math.cos(o.yaw - car.yaw))), o.halfW * 0.9 + 0.15, o.vel.x * fx + o.vel.y * fz, o);
    for (const q of g.crowd.peds) if (q.alive) look(q.pos.x, q.pos.z, 0.6, 0.75, 0, q);
    return limit;
  }

  // facing the wrong way: a U-turn, in as many goes as the road needs
  #about(car, s, dt, here) {
    const g = this.game, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), way = here.fx * fx + here.fz * fz;
    if (!s.flip) {
      const own = way < -0.35 && g.nav.nearest(car.pos.x, car.pos.z, (q) => q.drive);
      if (!own || own.edge.oneway || Math.hypot(own.x - car.pos.x, own.z - car.pos.z) > own.edge.width / 2 + 1) return null;
      s.flip = { x: own.x, z: own.z, fx: own.fx, fz: own.fz, half: own.edge.width / 2 - 0.7, gear: 1, goes: 0, wait: 0, still: 0 };
    }
    const f = s.flip;
    if (way > 0.72) { s.flip = null; s.back = s.stuck = 0; return null; }
    if (f.goes > 9) { s.flip = null; this.#wheel('No room to turn round. You have the wheel'); return { throttle: 0, steer: 0, hand: true }; }
    // let whoever is coming go by first
    if (!f.goes && f.gear > 0 && f.wait < 9 && !f.off) {
      f.wait += dt;
      if (car.speed > 1.2 || g.fleet.cars.some((o) => o !== car && o.speed > 2 && Math.abs((o.pos.x - car.pos.x) * f.fz - (o.pos.z - car.pos.z) * f.fx) < 12 && Math.abs((o.pos.x - car.pos.x) * f.fx + (o.pos.z - car.pos.z) * f.fz) < 42)) return { throttle: 0, steer: 0, hand: true };
      f.off = true;
    }
    // the end that leads must stay on the road, and off whatever is parked there
    const e = (car.halfL + 0.5) * f.gear, side = (x, z) => (x - f.x) * f.fz - (z - f.z) * f.fx, lat = side(car.pos.x + fx * e, car.pos.z + fz * e), out = (fx * f.fz - fz * f.fx) * f.gear * Math.sign(lat);
    s.round = 0.5;
    const shut = Math.abs(lat) > f.half && out > 0.1 || (f.gear > 0 ? this.#ahead(car, 9, 9) < 0.5 : !this.#behind(car));
    f.still = car.speed < 0.3 ? f.still + dt : 0;
    if (shut || f.still > 1.6) {
      if (car.speed > 0.5) return { throttle: 0, steer: 0, hand: true };
      f.gear = -f.gear; f.goes++; f.still = 0;
    }
    const over = 3.2 - car.forward * f.gear;
    return { throttle: clamp(over / 2, -0.4, 0.5) * f.gear, steer: -f.gear, hand: false };      // always round to the left
  }

  // is there room to back up
  #behind(car) {
    const g = this.game, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    const hit = (x, z, r) => { const dx = x - car.pos.x, dz = z - car.pos.z, back = -(dx * fx + dz * fz) - car.halfL - r; return back > -1 && back < 1.6 && Math.abs(dx * fz - dz * fx) < car.halfW + 0.7; };
    return !g.fleet.cars.some((o) => o !== car && o !== car.tow && hit(o.pos.x, o.pos.z, o.halfL * (0.4 + 0.6 * Math.abs(Math.cos(o.yaw - car.yaw))))) && !g.crowd.peds.some((q) => q.alive && hit(q.pos.x, q.pos.z, 0.5));
  }

  #pilot(car, s, dt, input) {
    const g = this.game, r = g.gps.route;
    if (input && (Math.abs(input.steer) > 0.1 || input.throttle < 0 || input.hand)) { this.#wheel('You have the wheel'); return null; }
    if (!r && s.close) { s.close = false; this.#wheel('You have arrived'); g.sound.ping(); return { throttle: 0, steer: 0, hand: true }; }
    s.close = !!r && g.gps.left < 70;
    if (!r || r.gap > 45) { if ((s.lost += dt) > 4) this.#wheel('No way to follow. You have the wheel'); return { throttle: 0, steer: 0, hand: car.speed > 0.5 }; }
    s.lost = 0;
    if (g.gps.left < 9) { this.#wheel('You have arrived'); g.sound.ping(); return { throttle: 0, steer: 0, hand: true }; }
    const { line, run } = r, { fx: ox, fz: oz } = g.state, last = run.length - 1;
    let from = r.i;
    const at = (d) => {
      const want = Math.min(r.long, r.s + d);
      let i = Math.max(1, from);
      while (i < last && run[i] < want) i++;
      const t = clamp((want - run[i - 1]) / (run[i] - run[i - 1] || 1), 0, 1), dx = line[i * 2] - line[i * 2 - 2], dz = line[i * 2 + 1] - line[i * 2 - 1], l = Math.hypot(dx, dz) || 1;
      return { x: line[i * 2 - 2] + dx * t - ox, z: line[i * 2 - 1] + dz * t - oz, fx: dx / l, fz: dz / l };
    };
    const see = clamp(5 + car.speed * 0.62, 6.5, 34), to = at(see), here = at(0);
    const about = this.#about(car, s, dt, here);
    if (about) return about;
    if ((s.think = (s.think || 0) - dt) <= 0) {
      s.think = 0.2;
      // which side of the line is his
      const near = g.nav.nearest(to.x, to.z, (e) => e.drive), e = near?.edge;
      s.edge = e && Math.hypot(near.x - to.x, near.z - to.z) < 8 ? e : null;
      const n = s.edge ? g.nav.lanes(e) : 1;
      s.side = !s.edge ? 0 : g.nav.laneAt(e, e.oneway ? n >> 1 : e.quick ? 1 : 0);
      const own = g.nav.nearest(car.pos.x, car.pos.z, (q) => q.drive);
      s.on = own && Math.hypot(own.x - car.pos.x, own.z - car.pos.z) < own.edge.width / 2 ? own : null;
    }
    s.keep = (s.keep ?? s.side) + clamp(s.side - (s.keep ?? s.side), -2 * dt, 2 * dt);
    // past something in the way: over towards the middle of the road for a moment
    if (s.round > 0) s.round -= dt;
    s.wide = (s.wide || 0) + clamp((s.round > 0 ? 2.7 : 0) - (s.wide || 0), -1.6 * dt, 3 * dt);
    const side = s.keep - s.wide, tx = to.x - to.fz * side, tz = to.z + to.fx * side;
    // as fast as the road is, slower for what is round the bend
    let limit = s.edge?.pace ? s.edge.pace * 1.02 : 11.5;
    if (input?.throttle > 0) limit *= 1.3;
    for (let d = 4; d < 30 + car.speed * 4; d += 6 + d * 0.12) {
      const a = at(Math.max(0, d - 5)), b = at(d + 5), turn = Math.abs(wrap(Math.atan2(b.fx, b.fz) - Math.atan2(a.fx, a.fz)));
      if (turn > 0.06) { const v = clamp(4.2 / turn, 4.2, 70); limit = Math.min(limit, Math.sqrt(v * v + 2 * 4 * Math.max(0, d - 6))); }
    }
    limit = Math.min(limit, Math.sqrt(2 * 3.5 * Math.max(0, g.gps.left - 6)) + 0.6);
    // the light that counts is the one it is facing
    if (s.on && here.fx * Math.sin(car.yaw) + here.fz * Math.cos(car.yaw) > 0.3) {
      const e = s.on.edge, dir = here.fx * s.on.fx + here.fz * s.on.fz > 0 ? 1 : -1;
      const red = g.traffic.limit({ edge: e, dir, s: dir > 0 ? s.on.s : e.len - s.on.s, halfL: car.halfL, pace: car.speed }, Math.sin(car.yaw), Math.cos(car.yaw));
      if (red != null) limit = Math.min(limit, red);
    }
    const open = limit;
    limit = this.#ahead(car, 14 + car.speed * 2.6, limit);
    const turn = wrap(Math.atan2(tx - car.pos.x, tz - car.pos.z) - car.yaw), gap = Math.max(4, Math.hypot(tx - car.pos.x, tz - car.pos.z));
    const lock = lerp(0.62, 0.15, clamp(car.speed / 34, 0, 1)), steer = clamp(-Math.atan(2 * car.wheelbase * Math.sin(turn) / gap) / lock, -1, 1);
    // stood still with the road open: a queue is waited for, a parked car or a wall is backed away from and gone round
    const b = this.block, patient = !b ? 1.6 : b.type === 'traffic' || b.type === 'police' ? 11 : b.type ? 1.1 : 6;
    s.stuck = open > 1 && car.speed < 0.6 && !(s.back > 0) ? (s.stuck || 0) + dt : 0;
    if (s.stuck > patient) { s.stuck = 0; s.back = 2.1; s.round = 7; }
    if (s.back > 0) {
      s.back -= dt;
      if (!this.#behind(car)) s.back = 0;
      else return { throttle: car.forward < -3 ? 0 : -0.55, steer: Math.abs(turn) > 0.25 ? Math.sign(turn) : 0, hand: false };
    }
    if (limit < 0.6 && car.speed < 0.7) return { throttle: 0, steer, hand: true };
    const over = car.speed - limit;
    return { steer, hand: false, throttle: over > 0.4 ? -clamp(over / 4, 0.12, 1) : over < -0.4 ? clamp(-over / 3, 0.15, 0.85) : 0.05 };
  }

  // it brakes for whoever he has not seen
  #guard(car, s, dt, input) {
    if (!input || car.speed < 1.5 || car.forward < 0 || Math.abs(input.steer) > 0.75) { s.saving = 0; return input; }
    const safe = this.#ahead(car, 6 + car.speed * 1.5, 99);
    if (safe < car.speed - Math.min(1.5, car.speed * 0.25)) {
      if (!s.saving) { this.game.sound.tone(1400, 0.25, 0.1); this.game.sound.tone(1400, 0.25, 0.1, 1400, 0.16); this.game.hud.toast('Collision guard'); }
      s.saving = 0.25;
    } else s.saving = Math.max(0, (s.saving || 0) - dt);
    return s.saving > 0 && safe < car.speed ? { ...input, throttle: -1 } : input;
  }

  // ---- roof, wing, hook ----

  #wing(car, s) {
    for (const part of car.rig.bolted.children) {
      if (!part.userData.wing) continue;
      if (!part.userData.mid) { part.geometry.computeBoundingBox(); const b = part.geometry.boundingBox; part.userData.mid = [(b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2]; }
      const [y, z] = part.userData.mid, a = -0.1 * s.wing - 0.55 * (s.tilt || 0), sn = Math.sin(a), cs = Math.cos(a);
      part.rotation.x = a;
      part.position.set(0, 0.11 * s.wing + y - (y * cs - z * sn), z - (y * sn + z * cs));
    }
  }

  #hook(car) {
    const g = this.game, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), hx = car.pos.x - fx * (car.halfL + 0.35), hz = car.pos.z - fz * (car.halfL + 0.35);
    if (car.speed > 2) { g.hud.toast('Stop first, then hook up'); return; }
    let best = null, far = 3.6;
    for (const o of g.fleet.cars) {
      if (o === car || o.kind === 'transit' || o.speed > 1 || o.type === 'police' || o.type === 'script' || o.type === 'held' || Math.abs(o.tip.a) > 0.6 || Math.abs(o.pos.y - car.pos.y) > 1.5) continue;
      for (const end of [1, -1]) {
        const d = Math.hypot(o.pos.x + Math.sin(o.yaw) * o.halfL * end - hx, o.pos.z + Math.cos(o.yaw) * o.halfL * end - hz);
        if (d < far) { far = d; best = { o, end }; }
      }
    }
    if (!best) { g.hud.toast('Back up to a car to hook it'); return; }
    const { o, end } = best;
    if (o.riders?.length && o.type === 'traffic') g.occupants.climbOut?.(o, 'driver');
    Object.assign(o, { type: 'script', ai: null, keep: true, towed: car, end, pace: 0 });
    car.tow = o;
    this.moving.add(car);
    g.sound.tone(160, 0.4, 0.12, 90);
    g.hud.toast('Hooked up');
  }

  drop(car) {
    const o = car.tow;
    car.tow = null;
    if (!o) return;
    o.towed = null;
    if (o.type === 'script') { o.type = 'loose'; o.keep = false; o.vel.set(car.vel.x, car.vel.y); o.mesh.rotation.x = 0; }
    this.game.sound.tone(120, 0.3, 0.1, 80);
    this.game.hud.toast('Dropped');
  }

  // what hangs behind follows the hook
  #trail(car, dt) {
    const o = car.tow, g = this.game;
    if (o.type !== 'script' || !g.fleet.cars.includes(o) || Math.abs(car.tip.a) > 0.8) { this.drop(car); return; }
    const hx = car.pos.x - Math.sin(car.yaw) * (car.halfL + 0.3), hz = car.pos.z - Math.cos(car.yaw) * (car.halfL + 0.3), long = o.halfL + 0.35;
    let dx = hx - o.pos.x, dz = hz - o.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    // it cannot fold flat against the truck
    const bend = wrap(Math.atan2(dx, dz) - car.yaw);
    if (Math.abs(bend) > 1.25) { const a = car.yaw + Math.sign(bend) * 1.25; dx = Math.sin(a); dz = Math.cos(a); }
    const x = hx - dx * long, z = hz - dz * long, k = d > long + 1.2 || d < long - 1.2 ? damp(6, dt) : 1;
    const nx = o.pos.x + (x - o.pos.x) * k, nz = o.pos.z + (z - o.pos.z) * k;
    o.vel.set((nx - o.pos.x) / Math.max(dt, 1e-3), (nz - o.pos.z) / Math.max(dt, 1e-3));
    o.pos.x = nx;
    o.pos.z = nz;
    o.pos.y += (g.world.floorAt(nx, nz, car.pos.y) - o.pos.y) * damp(14, dt);
    o.yaw = Math.atan2(dx, dz) + (o.end < 0 ? Math.PI : 0);
    o.pace = car.forward * o.end;
    // its near wheels are off the ground
    o.mesh.rotation.set(-0.075 * o.end, o.yaw, 0);
    o.mesh.position.y = o.pos.y + 0.12;
  }

  // ---- every frame ----

  update(dt) {
    const g = this.game, car = this.car;
    for (const c of this.moving) {
      const s = c.trick;
      if (!g.fleet.cars.includes(c)) { if (c.tow) this.drop(c); this.moving.delete(c); continue; }
      if (c.tow) this.#trail(c, dt);
      const leaf = c.rig.t.leaves.roof;
      if (s && leaf && s.roof !== s.roofTo && !c.rig.leaves.roof?.gone) {
        s.roof = clamp(s.roof + Math.sign(s.roofTo - s.roof) * dt / 2.2, 0, 1);
        swingDoor(c.works, c.rig, s.roof, 'roof');
      } else if (!c.tow) this.moving.delete(c);
    }
    // people get out of the way of a siren
    const s = car?.trick;
    g.fleet.siren = s?.siren ? car : null;
    if (s?.siren) g.sound.wail(0.9);
    if (s?.boosting) {
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), blue = modelOf(car).electric;
      if (!blue) for (const side of [-1, 1]) if (Math.random() < dt * 60) g.fx.fire.emit(car.pos.x - fx * (car.halfL + 0.1) + fz * side * car.halfW * 0.5, car.pos.y + 0.32, car.pos.z - fz * (car.halfL + 0.1) - fx * side * car.halfW * 0.5, { vx: car.vel.x * 0.75 - fx * 5, vy: 0.2, vz: car.vel.y * 0.75 - fz * 5, life: 0.13, size: 0.34, grow: -0.8, color: Math.random() < 0.6 ? 0x4a7dff : 0xff9a50, alpha: 0.9 });
    }
    if (s?.chime) this.#sell(car, s, dt);
    this.#show(car, s);
  }

  // parked with the chimes going, a queue forms at the hatch
  #sell(car, s, dt) {
    const g = this.game;
    if ((s.next -= dt) <= 0) s.next = this.#play('chime', 0.14) + 7;
    if (car.speed > 0.6) { for (const q of s.queue || []) if (q.post?.van === car) q.post = null; s.queue = []; return; }
    s.queue = (s.queue || []).filter((q) => q.alive && q.post?.van === car && q.state === 'walk');
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), side = -(car.halfW + 0.85);
    if (s.queue.length < 4 && (s.call = (s.call || 0) - dt) <= 0) {
      s.call = 1.5 + Math.random() * 3;
      const some = g.crowd.peds.filter((q) => q.alive && q.state === 'walk' && !q.cop && !q.brain && !q.post && !q.chat && !q.fed && Math.hypot(q.pos.x - car.pos.x, q.pos.z - car.pos.z) < 26);
      if (some.length) { const q = pick(some); q.act = null; q.post = { van: car, x: 0, z: 0, yaw: 0, clips: ['idle'], speed: 1.5 }; s.queue.push(q); }
    }
    // whoever is there comes before whoever is still on the way, and one who cannot get there gives up
    const near = (q) => q.post.set && Math.hypot(q.post.x - q.pos.x, q.post.z - q.pos.z) < 1.3;
    for (const q of s.queue) if (near(q)) q.post.here = true; else if ((q.post.wait = (q.post.wait || 0) + dt) > 14 && !q.post.here) { q.fed = true; q.post = null; }
    s.queue = s.queue.filter((q) => q.post).sort((a, b) => (b.post.here ? 1 : 0) - (a.post.here ? 1 : 0));
    s.queue.forEach((q, i) => {
      q.post.set = true;
      const along = -0.55 - i * 0.85;
      q.post.x = car.pos.x + fx * along + fz * side;
      q.post.z = car.pos.z + fz * along - fx * side;
      q.post.yaw = i ? car.yaw : car.yaw + Math.PI / 2;
    });
    const first = s.queue[0];
    if (first && Math.hypot(first.post.x - first.pos.x, first.post.z - first.pos.z) < 0.8 && (s.serve = (s.serve || 0) + dt) > 2.2) {
      s.serve = 0;
      first.fed = true;
      first.post = null;
      first.act = { clip: 'talk', left: 0.8 };
      g.earn(3 + Math.floor(Math.random() * 5), pick(['Soft serve', 'Two scoops', 'Sundae', 'Shake', 'Cone with sprinkles']));
    }
  }

  // the line under his speed
  #show(car, s) {
    const box = $('trick'), list = car ? tricksOf(car).filter((t) => TRICKS[t].key) : [];
    const on = (t) => (t === 'roof' ? s?.roofTo : t === 'wing' ? s?.wing > 0.5 : t === 'air' ? s?.level : t === 'low' ? s?.low : t === 'tow' ? car.tow : t === 'nitro' || t === 'surge' ? s?.boosting : t === 'hop' ? s?.held > 0.18 : t === 'aid' ? 0 : s?.[t]);
    const boost = list.find((t) => t === 'nitro' || t === 'surge');
    const html = !list.length || this.game.story.cine || car.type !== 'player' ? '' : list.map((t, i) => `<span class="${on(t) ? 'on' : ''}"><b>${KEYS[i]}</b> ${TRICKS[t].name}</span>`).join('') + (boost ? '<i><u></u></i>' : '');
    if (html !== this.shown) { this.shown = html; box.innerHTML = html; box.hidden = !html; this.bar = box.querySelector('u'); }
    if (this.bar && s) this.bar.style.width = `${Math.round(s.gas * 100)}%`;
  }
}

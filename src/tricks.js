// What some cars can do that the others cannot. A model's sheet (cargen/brands.js)
// lists its `tricks`: the first with a key is worked with F, the second with X,
// and the rest are simply how that car is.
import { FLEET, MODELS, swingDoor } from './cargen/index.js';
import { abroad } from './day.js';
import { Way, safe } from './drivers.js';
import { Flight, Plumes } from './thrusters.js';
import { clamp, damp, lerp, pick, wrap } from './util.js';

const $ = (id) => document.getElementById(id);
const KEYS = ['F', 'X'];
const HOLD = 0.16;                       // a press longer than this is held, not tapped
// what each is called on the screen; `key` ones take a key, `hold` while it is down
export const TRICKS = {
  roof: { name: 'Roof', key: true }, wing: { name: 'Wing', key: true }, sport: { name: 'Sport mode', key: true }, air: { name: 'Ride height', key: true },
  auto: { name: 'Autopilot', key: true }, low: { name: 'Low range', key: true }, tow: { name: 'Tow hook', key: true }, siren: { name: 'Siren', key: true },
  chime: { name: 'Sell ice cream', key: true }, aid: { name: 'First aid', key: true }, nitro: { name: 'Nitrous', key: true, hold: true }, surge: { name: 'Overboost', key: true, hold: true },
  hop: { name: 'Hydraulics', key: true, hold: true }, thrust: { name: 'Thrusters', key: true, hold: true }, lift: { name: 'Lift', key: true, hold: true },
  launch: { name: 'Launch control' }, guard: { name: 'Collision guard' }, armour: { name: 'Armoured' }, tune: { name: 'Musical horn' }, fans: { name: 'Suction fans' },
};
// the ones with a key of their own: two of them, whatever else the car has
export const keyed = (list) => list.filter((t) => TRICKS[t].key).slice(0, KEYS.length);
const way = new Way(), LOOK = [3, 6.5, 10, 14, 19, 25, 32, 41, 52, 66, 84, 106];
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
    this.plumes = new Plumes(game);
  }

  // which trick a key works in the car he is in
  at(key) { return this.car ? keyed(tricksOf(this.car))[KEYS.indexOf(key)] : null; }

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
      else { s.auto = true; s.lane = s.on1 = s.park = s.bend = null; s.slow = 0; s.lost = s.stuck = s.back = s.round = 0; s.flip = null; sound.ping(); hud.toast(car.kind === 'sovereign' ? 'Chauffeur is driving' : 'Autopilot on. Steer or brake to take over'); }
    } else if (id === 'tow') { if (car.tow) this.drop(car); else this.#hook(car); } else if (id === 'siren') { s.siren = !s.siren; hud.toast(s.siren ? 'Siren on' : 'Siren off'); if (!s.siren) sound.wail(0); } else if (id === 'chime') {
      s.chime = !s.chime;
      s.next = 0;
      hud.toast(s.chime ? 'Chimes on. Park up and wait for a queue' : 'Chimes off');
    } else if (id === 'aid') {
      if (car.speed > 1) hud.toast('Pull over first');
      else if (this.game.time - s.aid < 90) hud.toast(`Restocking, ${Math.ceil(90 - (this.game.time - s.aid))} s`);
      else if (p.health >= 100 && p.bleeding < 0.05 && p.limp < 0.05 && p.armHurt < 0.05) hud.toast('Nothing to treat');
      else { s.aid = this.game.time; p.health = 100; p.bleeding = p.limp = p.armHurt = 0; sound.ping(); hud.toast('Patched up in the back'); }
    } else if (id === 'hop') { s.jump = true; } else if (id === 'lift') { if (car.flight && !car.flight.hop() && car.flight.gas < 0.06) hud.toast('Bottle empty. It fills on the road'); }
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
    if (list.includes('thrust')) this.#fly(car, s, dt, tune, list);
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
      was.flight?.rest();
      if (was.trick) { was.trick.auto = false; if (was.trick.siren) this.game.sound.wail(0); was.trick.siren = false; }
    }
    this.car = car || null;
    if (!car) return;
    const list = tricksOf(car);
    if (!list.length || this.known.has(car.kind) || this.game.story.busy) return;
    this.known.add(car.kind);
    const words = keyed(list).map((t, i) => `${KEYS[i]}  ${TRICKS[t].name}`);
    if (list.includes('lift')) words.push('Hold X to climb', 'In the air: A / D roll, S nose up');
    if (list.includes('launch')) words.push('Space + W  Launch');
    const own = list.filter((t) => ['guard', 'armour', 'tune', 'fans'].includes(t)).map((t) => TRICKS[t].name);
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

  // the bottle and what is let out of it: thrusters.js
  #fly(car, s, dt, tune, list) {
    const f = car.flight ||= new Flight(car), { keys } = this.game, down = (t) => keys.has(this.at('X') === t ? 'KeyX' : 'KeyF');
    f.want.back = down('thrust');
    s.press = down('lift') ? (s.press || 0) + dt : 0;
    // held on the way up from a hop, or caught in mid-air; on the road it is the press that jumps
    f.want.lift = s.press > HOLD && f.up;
    s.gas = f.gas;
    s.boosting = f.show.back > 0;
    if (s.boosting) tune.top *= 1.25;
    // the fans under it pull it on to the road, where there is a road to pull on
    if (list.includes('fans') && !f.up && !s.rough) { tune.side *= 1.35; tune.brake *= 1.25; tune.grip *= 1.08; }
    if (f.done) {
      this.game.jobs.pop(120 * f.done, f.done > 1 ? `Barrel roll ×${f.done}` : 'Barrel roll');
      f.done = 0;
    }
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
    for (const q of g.crowd.peds) if (q.alive && Math.abs(q.pos.y - car.pos.y) < 2.5) look(q.pos.x, q.pos.z, 0.6, 0.75, 0, q);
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
  // clear to back up: nothing there, and nothing about to be
  #behind(car) {
    const g = this.game, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), room = 1.6 + Math.max(0, -car.forward) * 0.7;
    const hit = (x, z, along, across) => { const dx = x - car.pos.x, dz = z - car.pos.z, back = -(dx * fx + dz * fz) - car.halfL - along; return back > -1.5 - along && back < room && Math.abs(dx * fz - dz * fx) < car.halfW + 0.45 + across; };
    for (const o of g.fleet.cars) {
      if (o === car || o === car.tow || Math.abs(o.pos.x - car.pos.x) > 26 || Math.abs(o.pos.z - car.pos.z) > 26) continue;
      const c = Math.abs(Math.cos(o.yaw - car.yaw)), n = Math.abs(Math.sin(o.yaw - car.yaw)), along = o.halfL * c + o.halfW * n, across = o.halfL * n + o.halfW * c;
      for (const t of o.speed > 0.5 ? [0, 0.6, 1.3] : [0]) if (hit(o.pos.x + o.vel.x * t, o.pos.z + o.vel.y * t, along, across)) return false;
    }
    return !g.crowd.peds.some((q) => q.alive && (hit(q.pos.x, q.pos.z, 0.6, 0.6) || hit(q.pos.x + (q.vel?.x || 0) * 0.8, q.pos.z + (q.vel?.z || 0) * 0.8, 0.6, 0.6)));
  }

  // what is on the way it is going to take, round the corner and all, and how
  // fast it may go for that
  #watch(car, limit, at, side, going) {
    const g = this.game, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), reach = 14 + car.speed * 3;
    this.block = null;
    this.gap = 1e9;
    way.start(car.pos.x, car.pos.z);
    // from where it is now, across to where it means to be no faster than it can steer
    const o = at(0), now = (car.pos.z - o.z) * o.fx - (car.pos.x - o.x) * o.fz, over = Math.max(7, Math.abs(side - now) * 3.6);
    for (const d of LOOK) { const q = at(d), t = Math.min(1, d / over), w = now + (side - now) * t * t * (3 - 2 * t); way.add(q.x - q.fz * w, q.z + q.fx * w); if (d > reach) break; }
    for (const o of g.fleet.cars) {
      if (o === car || o === car.tow || Math.abs(o.pos.y - car.pos.y) > 2.5) continue;
      const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z;
      if (Math.abs(dx) > reach + 12 || Math.abs(dz) > reach + 12) continue;
      const sn = Math.abs(Math.sin(o.yaw) * fz - Math.cos(o.yaw) * fx), cs = Math.sqrt(Math.max(0, 1 - sn * sn));
      let d = way.meets(o.pos.x, o.pos.z, car.halfW + 0.25 + o.halfW * cs + (sn > 0.12 ? o.halfL * sn * 0.9 : 0)), lead = 0;
      if (d >= 0) {
        if (d < car.halfL * 0.5 && dx * fx + dz * fz < car.halfL * 0.5) continue;
        lead = Math.max(0, o.vel.x * way.fx + o.vel.y * way.fz);
      } else if (o.speed > 1.5) {
        // about to come across in front of it
        d = way.meets(o.pos.x + o.vel.x * 1.1, o.pos.z + o.vel.y * 1.1, car.halfW + 0.5 + o.halfW * cs + o.halfL * sn * 0.8);
        if (d < car.halfL || sn < 0.4) continue;
      } else continue;
      const gap = d - car.halfL - o.halfL * cs - o.halfW * sn, v = safe(gap - (going ? 0.9 : o.speed < 0.3 && o.type !== 'traffic' ? 3.6 : 2.2), lead, 4.6, 0.3);
      if (v < limit) { limit = v; this.block = o; this.gap = gap; }
    }
    for (const q of g.people || []) {
      if (Math.abs(q.y - car.pos.y) > 2.5 || Math.abs(q.x - car.pos.x) > reach || Math.abs(q.z - car.pos.z) > reach) continue;
      const d = way.meets(q.x, q.z, car.halfW + (q.soon ? 0.6 : 0.9));
      if (d < 0) continue;
      const v = safe(d - car.halfL - 2.4, 0, 5.2, 0.3);
      if (v < limit) { limit = v; this.block = q; this.gap = d; }
    }
    return limit;
  }

  // how far to the right of the middle it should be: in the lane for the next
  // turn, or past somebody slow
  #lane(car, s, near, dir, at) {
    const g = this.game, { nav, drivers } = g.fleet, e = s.edge, n = nav.lanes(e), b = this.block;
    if (n < 2) return nav.laneAt(e, 0);
    if (s.on1 !== e) { s.on1 = e; s.lane = clamp(s.lane ?? (e.oneway ? n >> 1 : e.quick ? 1 : 0), 0, n - 1); }
    const here = at(0), then = at(clamp(24 + car.speed * 4, 34, 90)), turn = here.fx * then.fz - here.fz * then.fx;
    const open = (l) => l >= 0 && l < n && drivers.beside(car, nav.laneAt(e, l) - s.keep, car.speed);
    if (Math.abs(turn) > 0.5) {
      const next = s.lane + Math.sign((turn > 0 ? n - 1 : 0) - s.lane);
      if (next !== s.lane && open(next)) s.lane = next;
    } else if (b?.type && this.gap < 12 + car.speed * 2.4 && b.speed < s.free * 0.6 && !(b.waiting && b.speed < 0.5)) {
      // someone slow, or stopped for good: past them on the side there is room
      if ((s.slow = (s.slow || 0) + 0.2) > 0.6) for (const l of [s.lane - 1, s.lane + 1]) if (open(l)) { s.lane = l; s.slow = -2; break; }
    } else s.slow = Math.min(0, (s.slow || 0) + 0.2);
    return nav.laneAt(e, s.lane);
  }

  // the way round the next corner, from the lane it is in to the one it wants
  // after it, worked out once and then followed
  #bend(car, s, at) {
    const g = this.game, { nav } = g;
    let far = 0, most = 0.55;
    for (let d = 3; d < 36; d += 2) {
      const a = at(Math.max(0, d - 8)), b = at(d + 8), t = Math.abs(wrap(Math.atan2(b.fx, b.fz) - Math.atan2(a.fx, a.fz)));
      if (t > most + 0.02) { most = t; far = d; }
    }
    if (!far || most > 2.5) return null;
    const a = at(Math.max(0, far - 11)), b = at(far + 12), det = a.fx * b.fz - a.fz * b.fx, way = Math.sign(det);
    if (Math.abs(det) < 0.35) return null;
    const n = nav.nearest(b.x, b.z, (e) => e.drive), e = n && n.distance < 9 ? n.edge : null, lanes = e ? nav.lanes(e) : 1, lane = way > 0 ? lanes - 1 : 0;
    const L = s.keep, N = e ? nav.laneAt(e, lane) : L;
    // where the two lanes cross
    const px = b.x - b.fz * N - (a.x - a.fz * L), pz = b.z + b.fx * N - (a.z + a.fx * L), u = (px * b.fz - pz * b.fx) / det, X = a.x - a.fz * L + a.fx * u, Z = a.z + a.fx * L + a.fz * u;
    const half = Math.tan(Math.min(1.2, most / 2)), r = clamp(way > 0 ? 8.5 : 12, 6, Math.max(6, (u - 1) / half)), back = Math.min(r * half, Math.max(3, u - 0.5));
    if (u < 3 || Math.hypot(X - car.pos.x, Z - car.pos.z) > back + 30) return null;
    const A = [X - a.fx * back, Z - a.fz * back], B = [X + b.fx * back, Z + b.fz * back], h = back * 0.6, x = [car.pos.x], z = [car.pos.z], run = [0];
    const add = (px2, pz2) => { const i = x.length - 1, l = Math.hypot(px2 - x[i], pz2 - z[i]); if (l < 0.25) return; x.push(px2); z.push(pz2); run.push(run[i] + l); };
    // still coming into its lane as it gets there
    const lead = Math.hypot(A[0] - car.pos.x, A[1] - car.pos.z);
    if (lead > 8) add(A[0] - a.fx * lead * 0.35, A[1] - a.fz * lead * 0.35);
    const from = (add(A[0], A[1]), run.at(-1));
    for (let i = 1; i <= 10; i++) {
      const t = i / 10, k = 1 - t, a3 = k * k * k, b3 = 3 * k * k * t, c3 = 3 * k * t * t, d3 = t * t * t;
      add(a3 * A[0] + b3 * (A[0] + a.fx * h) + c3 * (B[0] - b.fx * h) + d3 * B[0], a3 * A[1] + b3 * (A[1] + a.fz * h) + c3 * (B[1] - b.fz * h) + d3 * B[1]);
    }
    const end = run.at(-1);
    add(B[0] + b.fx * 40, B[1] + b.fz * 40);
    return { x, z, run, from, end, now: 0, i: 1, edge: e, lane, keep: N, way, pace: Math.sqrt(2.7 * r), t: 0 };
  }

  // so far along it, and the spot some metres farther on
  #along(bend, car) {
    const { x, z, run } = bend;
    let best = 1e9;
    for (let i = Math.max(1, bend.i - 1); i < Math.min(x.length, bend.i + 4); i++) {
      const dx = x[i] - x[i - 1], dz = z[i] - z[i - 1], l = run[i] - run[i - 1], t = clamp(((car.pos.x - x[i - 1]) * dx + (car.pos.z - z[i - 1]) * dz) / (l * l), 0, 1), d = Math.hypot(x[i - 1] + dx * t - car.pos.x, z[i - 1] + dz * t - car.pos.z);
      if (d < best - 0.01) { best = d; bend.i = i; bend.now = Math.max(bend.now, run[i - 1] + l * t); }
    }
    bend.off = best;
    return (d) => {
      const want = Math.min(run.at(-1), bend.now + d);
      let i = 1;
      while (i < x.length - 1 && run[i] < want) i++;
      const l = run[i] - run[i - 1], t = (want - run[i - 1]) / l, dx = x[i] - x[i - 1], dz = z[i] - z[i - 1];
      return { x: x[i - 1] + dx * t, z: z[i - 1] + dz * t, fx: dx / l, fz: dz / l };
    };
  }

  // there: in to the kerb at the first gap, and only then is the ride over
  #park(car, s, dt) {
    const g = this.game, { nav } = g, p = s.park, n = nav.nearest(car.pos.x, car.pos.z, (q) => q === p.edge);
    const now = p.dir > 0 ? n.s : p.edge.len - n.s, left = p.at - now, lat = ((car.pos.z - n.z) * n.fx - (car.pos.x - n.x) * n.fz) * p.dir;
    p.t += dt;
    p.still = car.speed < 0.25 ? p.still + dt : 0;
    if (left < 0.5 || p.t > 16 || p.still > 2.5) {
      if (car.speed < 0.4 || p.t > 18) { s.park = null; this.#wheel('You have arrived'); g.sound.ping(); }
      return { throttle: car.speed > 0.4 ? -0.5 : 0, steer: 0, hand: car.speed < 1 };
    }
    const at = (d) => { const t = clamp(d / Math.max(9, Math.min(left, 20)), 0, 1); return nav.point(p.edge, p.dir, Math.min(p.edge.len, now + d), lat + (p.lat - lat) * t * t * (3 - 2 * t)); };
    const to = at(clamp(3.5 + car.speed * 0.45, 4, 9)), turn = wrap(Math.atan2(to.x - car.pos.x, to.z - car.pos.z) - car.yaw), gap = Math.max(4, Math.hypot(to.x - car.pos.x, to.z - car.pos.z));
    const limit = this.#watch(car, Math.min(8, Math.sqrt(2 * 2.2 * Math.max(0, left - 0.4)) + 0.4), at, 0, true), over = car.speed - limit;
    car.blink = 2;
    s.off = 0.4;
    return { steer: clamp(-Math.atan(2 * car.wheelbase * Math.sin(turn) / gap) / lerp(0.62, 0.15, clamp(car.speed / 34, 0, 1)), -1, 1), hand: false, throttle: over > 0.3 ? -clamp(over / 3, 0.1, 1) : over < -0.3 ? 0.3 : 0.03 };
  }

  // is there anywhere to leave it just ahead
  #space(car) {
    const g = this.game, { nav } = g, n = nav.nearest(car.pos.x, car.pos.z, (q) => q.drive), e = n?.edge;
    if (!e || e.pace || e.open || n.distance > e.width / 2) return null;
    const dir = n.fx * Math.sin(car.yaw) + n.fz * Math.cos(car.yaw) >= 0 ? 1 : -1, now = dir > 0 ? n.s : e.len - n.s, slots = g.density.curbs.get(e) || [];
    for (let d = 9 + car.speed * car.speed / 5; d < 60; d += 3) {
      const at = now + d, s = dir > 0 ? at : e.len - at, kerb = at < e.len - 9 ? g.kerbs.berth(e, s, dir) : null;
      if (kerb == null) continue;
      const lat = kerb - car.halfW - 0.35, q = nav.point(e, dir, at, lat);
      if (slots.some((o) => o.id != null && Math.hypot(o.x - q.x, o.z - q.z) < 7.5) || g.fleet.cars.some((o) => o !== car && o.speed < 1 && Math.hypot(o.pos.x - q.x, o.pos.z - q.z) < 6.5)) continue;
      return { edge: e, dir, at, lat, t: 0, still: 0 };
    }
    return null;
  }

  #pilot(car, s, dt, input) {
    const g = this.game, r = g.gps.route;
    if (input && (Math.abs(input.steer) > 0.1 || input.throttle < 0 || input.hand)) { this.#wheel('You have the wheel'); return null; }
    if (s.park) return this.#park(car, s, dt);
    if (s.close && (!r || g.gps.left < 30)) {
      s.close = false;
      s.park = this.#space(car);
      if (s.park) return this.#park(car, s, dt);
      if (!r) { this.#wheel('You have arrived'); g.sound.ping(); return { throttle: 0, steer: 0, hand: true }; }
    }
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
      s.keep ??= 0;
      if (!s.bend) s.side = s.edge ? this.#lane(car, s, near, to.fx * near.fx + to.fz * near.fz >= 0 ? 1 : -1, at) : 0;
      const own = g.nav.nearest(car.pos.x, car.pos.z, (q) => q.drive);
      s.on = own && Math.hypot(own.x - car.pos.x, own.z - car.pos.z) < own.edge.width / 2 ? own : null;
    }
    // how far off the line it is now, and over to its lane no faster than it rolls
    const o = at(0), off = (car.pos.z - o.z) * o.fx - (car.pos.x - o.x) * o.fz, slide = Math.min(2, 0.4 + car.speed * 0.25) * dt;
    s.keep = (s.keep ?? s.side) + clamp(s.side - (s.keep ?? s.side), -slide, slide);
    // past something in the way: over towards the middle of the road for a moment
    if (s.round > 0) s.round -= dt;
    // and only while nobody is coming past on that side
    const pass = s.round > 0 && ((s.wide || 0) > 1.8 || g.fleet.drivers.beside(car, -2.7, 2));
    s.wide = (s.wide || 0) + clamp((pass ? 2.7 : 0) - (s.wide || 0), -1.6 * dt, 3 * dt);
    const side = clamp(s.keep - s.wide, off - 3.4, off + 3.4);
    // a corner coming: the curve through it
    if (s.bend && ((s.bend.t += dt) > 40 || s.bend.now > s.bend.end + 1 || s.bend.off > 6 || s.back > 0)) {
      if (s.bend.now > s.bend.end - 1 && s.bend.edge) { s.on1 = s.edge = s.bend.edge; s.lane = s.bend.lane; s.side = s.bend.keep; s.keep = off; s.think = 0.2; }
      s.bend = null;
      s.wide = 0;
    }
    if (!s.bend && !(s.back > 0) && !s.flip) s.bend = this.#bend(car, s, at);
    const curve = s.bend ? this.#along(s.bend, car) : null, near = curve && curve(clamp(3 + car.speed * 0.5, 4, 14));
    const tx = near ? near.x + near.fz * s.wide : to.x - to.fz * side, tz = near ? near.z - near.fx * s.wide : to.z + to.fx * side;
    // as fast as the road is, slower for what is round the bend
    let limit = s.edge?.pace ? s.edge.pace * 1.02 : 11.5;
    if (input?.throttle > 0) limit *= 1.3;
    if (curve) limit = Math.min(limit, s.bend.now < s.bend.from ? Math.sqrt(s.bend.pace ** 2 + 2 * 3 * (s.bend.from - s.bend.now)) : s.bend.now < s.bend.end - 1.5 ? s.bend.pace : 9);
    else for (let d = 4; d < 30 + car.speed * 4; d += 6 + d * 0.12) {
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
    // past something with a hand's breadth to spare: gently
    if (s.round > 0) limit = Math.min(limit, 5.5);
    const open = s.free = limit;
    limit = this.#watch(car, limit, curve || at, curve ? -s.wide : side, s.round > 0);
    if (curve) { car.blink = s.bend.way > 0 ? 2 : 1; s.off = 0.4; }
    const turn = wrap(Math.atan2(tx - car.pos.x, tz - car.pos.z) - car.yaw), gap = Math.max(4, Math.hypot(tx - car.pos.x, tz - car.pos.z));
    const lock = lerp(0.62, 0.15, clamp(car.speed / 34, 0, 1)), steer = clamp(-Math.atan(2 * car.wheelbase * Math.sin(turn) / gap) / lock, -1, 1);
    // stood still with the road open: a queue is waited for, a parked car or a wall is backed away from and gone round
    const b = this.block, patient = !b ? 1.6 : b.type === 'traffic' || b.type === 'police' ? (b.waiting ? 100 : 14) : b.type ? 1.1 : 6;
    s.stuck = open > 1 && car.speed < 0.6 && !(s.back > 0) ? (s.stuck || 0) + dt : 0;
    // something that is not going to move, with room left in front of it: straight round
    if (s.stuck > 0.8 && !(s.round > 0) && b?.type && b.speed < 0.3 && this.gap > 2 && !(b.type === 'traffic' && (b.waiting || !(b.held > 4)))
      && g.fleet.drivers.beside(car, -2.7, 1) && (s.edge?.oneway || !g.fleet.drivers.oncoming(car, 40))) { s.stuck = 0; s.round = 6; }
    if (s.stuck > patient) { if (this.#behind(car)) { s.stuck = 0; s.back = 2.1; s.round = 7; } else s.stuck = patient - 1; }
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
    this.plumes.update(dt, car, car?.type === 'player' ? car.flight : null);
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
    const box = $('trick'), list = car ? keyed(tricksOf(car)) : [];
    const on = (t) => (t === 'roof' ? s?.roofTo : t === 'wing' ? s?.wing > 0.5 : t === 'air' ? s?.level : t === 'low' ? s?.low : t === 'tow' ? car.tow : t === 'nitro' || t === 'surge' ? s?.boosting : t === 'thrust' ? s?.boosting : t === 'lift' ? car.flight?.up : t === 'hop' ? s?.held > 0.18 : t === 'aid' ? 0 : s?.[t]);
    const boost = list.find((t) => t === 'nitro' || t === 'surge' || t === 'thrust');
    const html = !list.length || this.game.story.cine || car.type !== 'player' ? '' : list.map((t, i) => `<span class="${on(t) ? 'on' : ''}"><b>${KEYS[i]}</b> ${TRICKS[t].name}</span>`).join('') + (boost ? '<i><u></u></i>' : '');
    if (html !== this.shown) { this.shown = html; box.innerHTML = html; box.hidden = !html; this.bar = box.querySelector('u'); }
    if (this.bar && s) this.bar.style.width = `${Math.round(s.gas * 100)}%`;
  }
}

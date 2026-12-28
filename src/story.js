// Chapter One: Holdouts. Rafa comes home to East 7th Street because Sable
// Holdings is emptying the block. Mission one is the Godot game's, brought
// across; two more follow from the chapter plan (CHAPTER_ONE_STORY.md).
import * as THREE from 'three';
import { pick, wrap } from './util.js';
import { prologue } from './prologue.js';
import { lastStop } from './laststop.js';

const NAMES = { voicemail: 'Voicemail', rafa: 'Rafa', marisol: 'Marisol', kurt: 'Kurt', donnie: 'Donnie', crane: 'Crane', brick: 'Brick', dee: 'Dee', teo: 'Teo', cabbie: 'Cab driver' };
const COLOURS = { rafa: '#ffcf3f', marisol: '#ff9ec4', crane: '#ff6a5a', kurt: '#8fd3a8', donnie: '#8fd3a8', brick: '#8fd3a8', dee: '#c9a6ff', teo: '#7fd0ff', voicemail: '#ff9ec4', cabbie: '#ffe08a' };
// Set aside on 2026-12-28 at the user's word: no prologue, no missions, nobody of
// theirs on the phone. Free roam only. true brings all of it back.
export const STORY = false;
export const CAST = ['Marisol', 'Teo', 'Dee'];
const MISSIONS = !STORY ? [] : [
  { id: 'lastStop', name: 'Last Stop', at: 'walkup', about: 'Come home to East 7th Street' },
  { id: 'borrowed', name: 'Borrowed', at: 'garage', about: 'Find out where the van goes' },
  { id: 'stoopNight', name: 'Stoop Night', at: 'walkup', about: 'Hold the walk-up until morning' },
];
const PROLOGUE = { id: 'prologue', name: 'Prologue: The Last Night', at: 'home' };
const MOVERS = ['male_adult_03', 'male_adult_05', 'male_adult_11', 'male_adult_01'];
const GREEN = 0x2f6b4a;
const $ = (id) => document.getElementById(id);

export class Story {
  constructor(game, places) {
    this.game = game;
    this.places = places;
    this.done = game.save.chapter || 0;
    this.run = null;
    this.queue = [];
    this.line = null;
    this.offers = [];
    this.people = [];
    this.cars = [];
    this.destination = null;
    this.goal = '';
    this.note = '';
    this.fighting = false;
    this.dwell = 0;
    this.ring = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 3, 28, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffb21f, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    wall.position.y = 1.5;
    this.ring.add(wall);
    game.scene.add(this.ring);
    this.#placeRing();
    // the first time he plays, it starts four years early
    this.inPrologue = false;
    this.pending = STORY && !game.save.prologue && this.done === 0;
    this.checkpoint = 0;
    this.retry = null;
    this.cine = false;
    this.actors = {};
    this.props = [];
  }

  // ---- the prologue ----

  // from the top, or again from the last checkpoint
  playPrologue(fresh = false) {
    if (!STORY) return;
    if (this.run) this.#clear();
    if (fresh) this.checkpoint = 0;
    if (!this.inPrologue) this.before = { day: this.game.clock.day, minutes: this.game.clock.minutes, money: this.game.money };
    this.inPrologue = true;
    this.pending = false;
    this.retry = null;
    if (this.game.town.room) this.game.town.leave();
    // that night was in New York, wherever in the country he is now
    if (!this.game.frames.home) { if (this.game.player.car) this.game.leave(); this.game.frames.bring(); }
    this.game.player.select(0);
    this.game.player.weapon = 0;
    this.begin(PROLOGUE);
    // no street trouble left over from the present
    const { crowd, pickups, police } = this.game;
    for (const ped of [...crowd.peds]) if (ped.hostile && !police.officers.includes(ped)) crowd.remove(ped);
    pickups.gang = null;
  }

  skipPrologue() {
    if (!this.inPrologue) return;
    this.#clear();
    this.finishPrologue();
  }

  // the card has gone black by now: set the morning, and on into mission one
  finishPrologue() {
    const g = this.game, first = !g.save.prologue;
    this.#clear();
    this.game.alley.unstage();
    this.game.backlot.unstage();
    this.inPrologue = false;
    this.retry = null;
    g.save.prologue = true;
    g.weather.force = null;
    // the first time it is ten in the morning; played again, the clock goes back to where it was
    Object.assign(g.clock, { day: this.before?.day ?? 0, minutes: first ? 600 : this.before?.minutes ?? 600 });
    // nothing earned that night is carried over four years
    if (this.before) g.money = this.before.money;
    // except what was lifted on the side, the first time round
    if (first && this.kept) { g.money += this.kept; g.hud.toast(`You kept $${this.kept.toLocaleString('en-US')} from that night`); }
    this.kept = 0;
    g.police.clear();
    if (g.player.car) g.leave();
    // a dry morning, and none of that night's injuries
    Object.assign(g.weather.now, { sun: 1, fog: 1, sky: 1, rain: 0 });
    Object.assign(g.player, { health: 100, bleeding: 0, limp: 0, armHurt: 0, numb: 0 });
    g.keep();
    if (this.done === 0) {
      this.said = true;            // the voicemail has played over the black
      this.cut('CHAPTER ONE', 'Holdouts');
      this.begin();
    } else {
      const home = this.spotAt('walkup', 3);
      this.place(home.x, home.z, Math.atan2(home.fx, home.fz));
      this.uncut();
    }
  }

  // the pier job went wrong, or he took the box, or he is out of the gate
  caught(why) { this.fail(why); }
  took() { this.boxTaken = true; }
  left() { this.gotOut = true; }

  // a black card over everything
  cut(title, under) {
    const el = $('cut');
    el.firstElementChild.textContent = title;
    el.lastElementChild.textContent = under;
    el.classList.add('on');
    document.body.classList.add('dark');
    this.dark = true;
  }

  uncut() {
    $('cut').classList.remove('on');
    document.body.classList.remove('dark');
    this.dark = false;
  }

  wait(seconds) {
    let left = seconds;
    return (dt) => (left -= dt) <= 0;
  }

  // bars top and bottom, the camera on whoever is talking, and nothing to steer
  cinema(on, actors = {}) {
    this.cine = on;
    this.actors = actors;
    this.shot = null;
    document.body.classList.toggle('cine', on);
  }

  // called after the player's camera has had its say
  frame(camera) {
    if (!this.cine) return;
    const p = this.game.player, who = this.line?.who;
    // riding: the camera trails the car, off one shoulder
    const car = this.follow;
    if (car) {
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const want = new THREE.Vector3(car.pos.x - fx * 6.5 - fz * 2.4, car.pos.y + 2.5, car.pos.z - fz * 6.5 + fx * 2.4);
      if (!this.eye || this.eye.distanceTo(want) > 12) this.eye = want.clone();
      else this.eye.lerp(want, 0.08);
      camera.position.copy(this.eye);
      camera.lookAt(car.pos.x + fx * 3, car.pos.y + 1.1, car.pos.z + fz * 3);
      return;
    }
    const speaker = who === 'rafa' ? p : this.actors[who];
    if (speaker) {
      const others = Object.entries(this.actors).filter(([k]) => k !== who);
      const listener = who === 'rafa' ? this.actors[this.lastWho] || others[0]?.[1] : p;
      if (who !== 'rafa') this.lastWho = who;
      // whoever is talking turns to the one they are talking to
      if (speaker !== p && listener && speaker.brain === speaker.idle) {
        speaker.yaw += wrap(Math.atan2(listener.pos.x - speaker.pos.x, listener.pos.z - speaker.pos.z) - speaker.yaw) * 0.12;
      }
      const a = speaker.pos, b = listener?.pos || p.pos;
      let dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      // over the listener's shoulder
      const from = new THREE.Vector3(a.x + dx * 2.3 - dz * 0.75, a.y + 1.66, a.z + dz * 2.3 + dx * 0.75);
      const eye = new THREE.Vector3(a.x, a.y + 1.5, a.z), way = from.clone().sub(eye);
      const far = way.length();
      way.divideScalar(far);
      const room = this.game.world.rayWalls(eye, way, far);
      if (room < far) from.copy(eye).addScaledVector(way, Math.max(0.7, room - 0.15));
      this.shot = { from, at: eye.set(a.x + dx * 0.2, a.y + 1.45, a.z + dz * 0.2) };
    }
    if (!this.shot) return;
    camera.position.copy(this.shot.from);
    camera.lookAt(this.shot.at);
  }

  get busy() { return !!this.run; }

  // the pavement beside a named place, and which way the street runs
  spotAt(name, along = 0, out = 0) {
    const { nav } = this.game;
    // Marisol's front door is the one beside the alley of that night
    const { alley } = this.game;
    const at = name === 'walkup' ? { x: alley.mx - alley.nz * 11, z: alley.mz + alley.nx * 11 } : this.places[name];
    const n = nav.nearest(at.x, at.z, (e) => e.drive && e.len > 24);
    const s = Math.max(12, Math.min(n.edge.len - 12, n.s));
    const kerb = n.edge.width / 2;
    const p = nav.point(n.edge, 1, s, kerb + 2.3);
    const c = nav.point(n.edge, 1, s, 0);
    const ox = c.x - p.x, oz = c.z - p.z, l = Math.hypot(ox, oz) || 1;
    return { x: p.x + p.fx * along + ox / l * out, z: p.z + p.fz * along + oz / l * out, edge: n.edge, s: s + along, fx: p.fx, fz: p.fz, kerb };
  }

  #placeRing() {
    const m = MISSIONS[this.done];
    this.start = m ? this.spotAt(m.at, m.at === 'walkup' ? -7 : 0) : null;
    if (this.start) this.ring.position.set(this.start.x, this.game.world.heightAt(this.start.x, this.start.z), this.start.z);
  }

  // ---- what the screen and the map show ----

  marks() {
    const list = [];
    const m = MISSIONS[this.done];
    if (!this.run && m && this.start && !this.game.jobs.job) list.push({ x: this.start.x, z: this.start.z, colour: 0xffb21f, letter: '!', name: m.name.toUpperCase(), about: m.about });
    if (this.hunter) list.push({ x: this.hunter.pos.x, z: this.hunter.pos.z, colour: 0xff4436, letter: '!', name: '', big: true });
    if (this.destination) list.push({ x: this.destination.x, z: this.destination.z, colour: 0xffcf3f, letter: '●', name: '', big: true });
    return list;
  }

  objective(text) {
    if (this.goal === text) return;
    this.goal = text;
    this.game.hud.set('objective', text);
    if (text) this.game.sound.ping();
  }

  // ---- talking ----

  say(...lines) {
    this.queue.push(...lines);
    return () => !this.line && !this.queue.length;
  }

  // drop whatever was being said
  quiet() {
    this.queue.length = 0;
    this.line = null;
    $('talk').hidden = true;
  }

  // Backspace on the way there
  skipRide() {
    if (!this.follow) return false;
    this.skipped = true;
    return true;
  }

  skip() {
    if (!this.line) return false;
    this.line.left = 0;
    return true;
  }

  #talk(dt) {
    if (this.line && (this.line.left -= dt) > 0) return;
    const next = this.queue.shift();
    if (!next) {
      if (this.line) { this.line = null; $('talk').hidden = true; }
      return;
    }
    const [who, text] = next;
    this.line = { who, left: 1.5 + text.length * 0.048 };
    const el = $('talk');
    el.hidden = false;
    el.firstElementChild.textContent = NAMES[who] || who;
    el.firstElementChild.style.color = COLOURS[who] || '#fff';
    el.children[1].textContent = text;
    this.game.sound.tone(who === 'marisol' || who === 'dee' || who === 'voicemail' ? 520 : 300, 0.05, 0.07);
    el.lastElementChild.textContent = this.follow ? 'Enter to skip the line · Backspace skips the ride' : this.inPrologue ? 'Enter to skip the line · Backspace skips the prologue' : 'Enter to skip';
  }

  // ---- props a mission sets out ----

  person(model, x, z, yaw, { tint = null, hp = 100, hostile = false, armed = false } = {}) {
    const { crowd, cast, jobs } = this.game;
    const ped = crowd.add(cast.make(model, tint), x, z);
    ped.keep = true;
    ped.yaw = yaw;
    ped.hp = hp;
    ped.person.root.rotation.y = yaw;
    ped.idle = (p, dt) => {
      if (this.line && this.actors[this.line.who] === p) p.person.play('talk_relaxed', 0.35);
      else p.walkTo(p.pos.x, p.pos.z, 0, dt, this.game.world);
    };
    ped.brain = ped.idle;
    if (hostile) { ped.hostile = true; ped.brain = jobs.thug(armed); }
    this.people.push(ped);
    return ped;
  }

  provoke(ped, armed = false) {
    ped.hostile = true;
    ped.brain = this.game.jobs.thug(armed);
  }

  car(kind, x, z, yaw, how) {
    const { fleet, garage, world } = this.game;
    for (const other of [...fleet.cars]) if (other !== this.game.player.car && Math.hypot(other.pos.x - x, other.pos.z - z) < 6) fleet.remove(other);
    const car = fleet.add(garage.make(kind, how));
    car.place(x, z, yaw, world);
    car.keep = true;
    this.cars.push(car);
    return car;
  }

  offer(at, reach, label, act) {
    const offer = { x: at.x, z: at.z, reach, label, act };
    this.offers.push(offer);
    return offer;
  }

  withdraw(offer) {
    const i = this.offers.indexOf(offer);
    if (i >= 0) this.offers.splice(i, 1);
  }

  // the E key: true if a story offer took it
  use() {
    const p = this.game.player;
    if (p.car) return false;
    const offer = this.offers.find((o) => Math.hypot(o.x - p.pos.x, o.z - p.pos.z) < o.reach);
    if (!offer) return false;
    this.withdraw(offer);
    offer.act();
    return true;
  }

  // wait until Rafa is there
  reach(at, radius) {
    this.destination = { x: at.x, z: at.z };
    return () => {
      if (Math.hypot(at.x - this.game.player.at.x, at.z - this.game.player.at.z) > radius) return false;
      this.destination = null;
      return true;
    };
  }

  // stand him somewhere, out of any car
  place(x, z, yaw) {
    const g = this.game, p = g.player;
    if (p.car) g.leave();
    g.boarding.cancel?.();
    p.pos.set(x, g.world.floorAt(x, z), z);
    p.vel.set(0, 0, 0);
    p.yaw = p.camYaw = yaw;
    p.eyeY = null;
    g.crowd.fill(p.at, 8, 40);
  }

  // ---- running a mission ----

  begin(m = MISSIONS[this.done]) {
    if (!m || this.run) return;
    this.game.jobs.job = null;
    this.game.police.clear();
    this.run = { def: m, steps: this[m.id](), wait: null, watch: null };
    this.ring.visible = false;
    this.game.hud.prompt('');
  }

  fail(why) {
    if (!this.run) return;
    const early = this.run.def === PROLOGUE;
    this.game.hud.banner(early ? 'TRY AGAIN' : 'MISSION FAILED', early ? why : `${why}. Go back to the gold ring to try again`, '#ff5240', early ? 2.6 : 5);
    this.game.sound.lose();
    this.#clear();
    if (early) this.retry = 2.6;
  }

  pass(cash) {
    const name = this.run.def.name;
    this.done++;
    this.game.save.chapter = this.done;
    this.#clear();
    this.game.hud.banner('MISSION PASSED', name, '#ffcf3f', 5);
    this.game.sound.win();
    if (cash) this.game.earn(cash, name);
    this.game.keep();
    this.#placeRing();
    if (!MISSIONS[this.done]) this.game.hud.toast('Chapter One is done. The city is yours.');
  }

  #clear() {
    const g = this.game;
    g.capture.cancel();
    this.run?.after?.();
    if (this.run?.def === PROLOGUE) {
      // nothing of that night stays in the street
      g.ops.abort();
      g.takedown.cancel();
      g.bodies.reset();
      if (g.town.room) g.town.leave();
      if (g.player.car && this.cars.includes(g.player.car)) g.leave();
      for (const ped of this.people) if (g.crowd.peds.includes(ped)) g.crowd.remove(ped);
      for (const car of this.cars) if (g.fleet.cars.includes(car)) g.fleet.remove(car);
      this.people.length = this.cars.length = 0;
    }
    this.run = null;
    this.cinema(false);
    this.uncut();
    this.queue.length = 0;
    this.line = null;
    $('talk').hidden = true;
    this.offers.length = 0;
    this.destination = null;
    this.fighting = false;
    this.note = '';
    this.objective('');
    for (const ped of this.people) { ped.keep = false; ped.brain = null; ped.hostile = false; ped.after = null; }
    this.people.length = 0;
    for (const mesh of this.props) mesh.removeFromParent();
    this.props.length = 0;
    this.hunter = null;
    this.follow = null;
    this.note = '';
    if (g.player.riding) {
      g.player.riding = null;
      g.boarding.unseat();
    }
    for (const car of this.cars) { car.keep = false; if (car.type === 'script') { car.type = 'parked'; car.vel.set(0, 0); } }
    this.cars.length = 0;
    this.ring.visible = !!this.start;
    g.hud.prompt('');
  }

  update(dt) {
    const g = this.game, p = g.player;
    this.#talk(dt);
    this.ring.rotation.y += dt;
    if (this.retry != null && !this.run) {
      if (!p.dead && (this.retry -= dt) <= 0) this.playPrologue();
      return;
    }
    if (this.pending && !this.run && !g.town.room) this.playPrologue(true);
    const offer = !p.car && !g.town.room && this.offers.find((o) => Math.hypot(o.x - p.pos.x, o.z - p.pos.z) < o.reach);
    if (offer) g.hud.prompt(`E   ${offer.label}`);
    else if (this.offered) g.hud.prompt('');
    this.offered = !!offer;
    if (!this.run) {
      this.ring.visible = !!this.start && !g.jobs.job;
      if (!this.ring.visible) return;
      const near = !p.car && !p.dead && Math.hypot(this.start.x - p.pos.x, this.start.z - p.pos.z) < 2.2;
      if (!near) { if (this.dwell) g.hud.prompt(''); this.dwell = 0; return; }
      if (g.police.level) { g.hud.prompt('Lose the police first'); return; }
      this.dwell += dt;
      g.hud.prompt(`${MISSIONS[this.done].name}: ${MISSIONS[this.done].about}. Stay…`);
      if (this.dwell > 1.4) { this.dwell = 0; this.begin(); }
      return;
    }
    const run = this.run;
    if (p.dead) { this.fail('Rafa went down'); return; }
    const broke = run.watch?.(dt);
    if (broke) { this.fail(broke); return; }
    if (run.wait && !run.wait(dt)) return;
    const step = run.steps.next();
    if (this.run === run) run.wait = step.value || null;
  }

  *prologue() { yield* prologue(this); }

  // ---- mission one ----

  *lastStop() { yield* lastStop(this); }

  // ---- mission two: tail the van ----

  *borrowed() {
    const g = this.game, p = g.player;
    const garage = this.spotAt('garage');
    const face = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
    const teo = this.person('male_adult_05', garage.x, garage.z, face(garage, this.spotAt('garage', 0, 4)));
    yield this.say(['teo', 'Marisol called. Crane’s van just loaded up half of a third floor.'],
      ['rafa', 'Where’s he taking it?'],
      ['teo', 'That’s what you find out. Take the loaner. Stay with him, not on him.']);
    const kerb = g.nav.point(garage.edge, 1, garage.s + 7, garage.kerb - 1.2);
    const mine = this.car('sora', kerb.x, kerb.z, Math.atan2(garage.fx, garage.fz));
    mine.taken = true;
    this.objective('Get in the loaner');
    this.destination = { x: kerb.x, z: kerb.z };
    yield () => p.car;
    this.destination = null;
    run_watch(this, () => (mine.type === 'wreck' ? 'The car is gone' : null));

    // the van comes by and heads for the yard
    const start = { x: kerb.x + garage.fx * 26, z: kerb.z + garage.fz * 26 };
    const route = g.nav.route(start, this.places.movers, undefined, { legal: true });
    const van = this.car('hauler', route[0][0], route[0][1], face(start, { x: route[1][0], z: route[1][1] }), { paint_color: 'green' });
    van.type = 'script';
    let i = 1, wary = 0, lost = 0;
    van.pace = 0;
    van.ai = (dt) => {
      if (i >= route.length || van.type !== 'script') { van.pace = 0; return; }
      const tx = route[i][0], tz = route[i][1];
      const d = Math.hypot(tx - van.pos.x, tz - van.pos.z);
      if (d < 3.5) { i++; return; }
      // easing off for corners and for whatever is in front
      let want = 11;
      van.yaw += wrap(Math.atan2(tx - van.pos.x, tz - van.pos.z) - van.yaw) * Math.min(1, dt * 4);
      if (Math.abs(wrap(Math.atan2(tx - van.pos.x, tz - van.pos.z) - van.yaw)) > 0.3) want = 5;
      van.pace += Math.max(-9 * dt, Math.min(3 * dt, want - van.pace));
      van.pos.x += Math.sin(van.yaw) * van.pace * dt;
      van.pos.z += Math.cos(van.yaw) * van.pace * dt;
      van.pos.y = g.world.floorAt(van.pos.x, van.pos.z);
      van.mesh.rotation.y = van.yaw;
    };
    this.objective('Tail the green van. Not too close, not too far');
    yield (dt) => {
      const d = van.pos.distanceTo(p.at);
      wary = Math.max(0, wary + (d < 11 ? dt * 0.34 : -dt * 0.2));
      lost = d > 85 ? lost + dt : 0;
      this.destination = d > 45 ? { x: van.pos.x, z: van.pos.z } : null;
      this.note = `${Math.round(d)} m    suspicion ${'▮'.repeat(Math.min(5, Math.ceil(wary * 5)))}${'▯'.repeat(Math.max(0, 5 - Math.ceil(wary * 5)))}`;
      if (wary >= 1) this.fail('They made you');
      else if (lost > 9) this.fail('You lost the van');
      else if (van.type !== 'script' || van.damage > 30) this.fail('You hit the van');
      return i >= route.length;
    };
    this.note = '';
    this.destination = null;
    this.objective('');
    yield this.say(['rafa', 'Teo. He went into a yard off the Bowery. There’s boxes stacked to the roof.'],
      ['teo', 'People’s whole lives. Don’t go in. Not yet.'],
      ['rafa', 'Not yet.'],
      ['teo', 'Keep the loaner till the weekend. Marisol’s going to want you home tonight.']);
    teo.keep = false;
    this.pass(500);
  }

  // ---- mission three: hold the walk-up ----

  *stoopNight() {
    const g = this.game, p = g.player;
    const stoop = this.spotAt('walkup', 0);
    const along = Math.atan2(stoop.fx, stoop.fz);
    // it happens after dark
    if (g.clock.hour > 6 && g.clock.hour < 20) g.clock.until(21);
    const marisol = this.person('female_adult_11', stoop.x - stoop.fx * 1.5, stoop.z - stoop.fz * 1.5, along);
    run_watch(this, () => (!marisol.alive ? 'Marisol was hurt'
      : Math.hypot(p.at.x - stoop.x, p.at.z - stoop.z) > 70 ? 'You left her alone' : null));
    const lead = this.spotAt('walkup', 6);
    this.place(lead.x, lead.z, along);
    yield this.say(['marisol', 'They cut the hall lights an hour ago. That is how it starts.'],
      ['rafa', 'Go inside.'],
      ['marisol', 'Forty years I have been going inside. Tonight I am watching.'],
      ['rafa', 'Then stay behind me.']);
    p.armor = 100;
    p.give(1, 48);
    p.give(3, 14);
    const waves = [[3, 0], [4, 1], [5, 2]];
    for (let w = 0; w < waves.length; w++) {
      const [n, guns] = waves[w];
      const foes = [];
      this.fighting = true;
      for (let i = 0; i < n; i++) {
        const spot = g.crowd.spot(marisol.pos, 14, 34) || { x: stoop.x + stoop.fx * (14 + i * 2), z: stoop.z + stoop.fz * (14 + i * 2) };
        foes.push(this.person(pick(MOVERS), spot.x, spot.z, 0, { tint: GREEN, hp: 75 + w * 15, hostile: true, armed: i < guns }));
      }
      this.objective(`Hold the stoop: wave ${w + 1} of ${waves.length}`);
      yield () => {
        this.note = `${foes.filter((f) => f.fighting).length} left`;
        return foes.every((f) => !f.fighting);
      };
      this.fighting = false;
      this.note = '';
      this.objective('');
      if (w === 0) {
        g.pickups.drop('health', lead.x, lead.z, 1);
        yield this.say(['marisol', 'Those were the cheap ones.']);
      } else if (w === 1) {
        g.pickups.drop('health', lead.x, lead.z, 1);
        g.pickups.drop('armor', lead.x + stoop.fx, lead.z + stoop.fz, 1);
        yield this.say(['crane', 'You think this is about one building? I’ve got all night.'], ['rafa', 'So have I.']);
      }
    }
    yield this.say(['marisol', 'Listen. Sirens, going the other way. They are done for tonight.'],
      ['rafa', 'He’ll come with paper next time.'],
      ['marisol', 'Good. Paper, I am ready for.']);
    this.pass(900);
  }
}

// one thing that ends the mission if it happens
function run_watch(story, check) {
  if (story.run) story.run.watch = check;
}

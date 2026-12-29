// Things done by hand, in the game: buying, carrying, eating, drinking, and
// whatever else is written as an act (acts/scenes.js). One of these runs his,
// and those of the people round him.
import * as THREE from 'three';
import { Act } from './acts/act.js';
import { Body } from './acts/body.js';
import { Item, KINDS } from './acts/items.js';
import { along, bite, pocket, ready, serve, sip, stow } from './acts/scenes.js';
import { pick } from './util.js';

const $ = (id) => document.getElementById(id);
const v = new THREE.Vector3();

// what people are seen with, by the hour: [from, to, share of those walking, what]
const HABITS = [
  [6, 10.5, 0.16, ['coffee', 'delicup', 'delicup', 'coffee', 'doughnut']],
  [10.5, 14.5, 0.12, ['hotdog', 'wrap', 'pizza', 'soda', 'coffee', 'sandwich', 'taco']],
  [14.5, 18, 0.07, ['coffee', 'soda', 'apple', 'pizza', 'energy']],
  [18, 26, 0.09, ['pizza', 'soda', 'taco', 'wrap', 'burger']],
];

export class Doing {
  constructor(game) {
    this.game = game;
    this.fallen = [];
    this.lines = new Map();          // what is being said, and by whom
    this.wait = 1;
    this.busy = new Set();           // people with something in hand
    const p = game.player;
    // he moves as the crowd does as far as an act is concerned
    this.me = { player: p, get person() { return p.person; }, get pos() { return p.pos; }, get yaw() { return p.yaw; }, set yaw(y) { p.yaw = y; } };
    this.world = {
      get scene() { return game.scene; },
      floor: (x, z) => game.world.floorAt(x, z, null),
      say: (words, who) => this.say(words, who),
      drop: (item, who) => this.drop(item, who),
      touch: (item, down) => { if (this.near(item.object)) game.sound.burst(0.05, 0.05, down ? 900 : 1600, 300); },
      tasted: (item) => this.tasted(item),
      bitten: (lips, item) => { if (this.near(lips.at)) game.sound.burst(item.kind === 'apple' ? 0.16 : 0.07, 0.07, item.kind === 'apple' ? 3200 : 1300, 500); },
    };
  }

  near(what, far = 9) { const at = what.isObject3D ? what.getWorldPosition(v) : what; return at.distanceTo(this.game.player.at) < far; }

  // ---- him ----

  // `lock`: his feet are the act's until it is over, or until he walks away from it
  begin(make, how = {}, { lock = true, quit = true } = {}) {
    const p = this.game.player;
    if (p.dead || p.car || p.riding || p.deed) return null;
    p.deed = new Act(this.me, this.world, make, how);
    Object.assign(p.deed, { lock, quit, off: 0 });
    p.person.late = true;
    p.reloading = 0;
    p.using = null;
    if (lock) p.vel.set(0, 0, 0);
    return p.deed;
  }

  get hand() { return this.game.player.person.body?.hands.R.held || null; }

  // left click with food or drink in his hand
  mouthful() {
    const p = this.game.player, item = this.hand;
    if (!item || p.deed) return !!item;
    if (item.spec.litter) { this.toss(); return true; }
    const make = item.spec.drink ? sip : bite;
    this.begin(function* (a) { yield* make(a, 'R', { chew: 1.7, taste: (it) => a.world.tasted(it) }); }, {}, { lock: false });
    return true;
  }

  // what each mouthful does for him
  tasted(item) {
    const { town, player: p } = this.game, n = item.spec.bites || item.spec.sips, gives = item.gives || item.spec;
    town.fed((gives.food || 0) / n, (gives.energy || 0) / n);
    p.health = Math.min(100, p.health + (item.heals || (gives.food || 0) / 4) / n);
    p.stamina = Math.min(100, p.stamina + 30 / n);
    if (item.spec.energy > 20) { p.winded = false; p.boost = Math.max(p.boost, 45 * item.taken / n); }
  }

  // out of his bag and into his hand
  unpack(kind) {
    const p = this.game.player;
    if (this.hand || p.deed) return false;
    const item = new Item(kind);
    item.heals = 25;
    this.begin(function* (a) { yield* pocket(a, 'R', item); yield* ready(a, 'R', 0.45); }, {}, { lock: false });
    return true;
  }

  // let go of: into the nearest bin if one is in reach, or on the ground
  toss() {
    const p = this.game.player, { body } = p.person, item = this.hand;
    if (!item) return false;
    p.deed?.stop(false);
    p.deed = null;
    body.detach('R', this.game.scene);
    body.rest(0.4);
    this.drop(item, this.me, 1.6);
    return true;
  }

  // both hands wanted for something else
  clear() { if (this.hand) this.toss(); const p = this.game.player; if (p.deed) { p.deed.stop(); p.deed = null; } }

  // before he is moved. true if the act has his feet
  step(dt, input) {
    const p = this.game.player, act = p.deed;
    p.person.late = true;
    if (!act) { p.person.deeds = false; return false; }
    p.person.deeds = true;
    // walking off is how anything is broken off
    if (act.lock && act.quit) {
      act.off = Math.hypot(input.x, input.y) > 0.3 ? act.off + dt : 0;
      if (act.off > 0.35) act.stop();
    }
    act.step(dt);
    if (act.over) { p.deed = null; act.done?.(); return false; }
    return !!act.lock;
  }

  // ---- everyone ----

  give(ped, make, how = {}, { lock = true, brave = false } = {}) {
    if (!ped || ped.deed || !ped.alive || ped.ragdoll) return null;
    ped.deed = new Act(ped, this.world, make, how);
    Object.assign(ped.deed, { lock, brave });
    return ped.deed;
  }

  // buying over a counter: he is the one buying
  buy(server, order, { stand = null, done = null } = {}) {
    if (!server || server.deed) return null;
    this.clear();
    const { game } = this;
    const act = this.begin(function* (a, how) { const got = yield* serve(a, how); if (got) done?.(got); }, {
      server, stand, ...order,
      paid: () => { if (game.money < order.cost) return false; game.money -= order.cost; game.sound.cash(); game.keep(); return true; },
    });
    if (act) game.hud.prompt('');
    return act;
  }

  // ---- said out loud ----

  say(words, who) {
    let line = this.lines.get(who);
    if (!line) {
      const el = document.createElement('div');
      el.className = 'said';
      $('marks').parentNode.append(el);
      this.lines.set(who, line = { el });
    }
    line.el.textContent = words;
    line.left = 1.1 + words.length * 0.06;
  }

  // ---- what falls ----

  drop(item, who, push = 0) {
    const { object } = item, yaw = who?.yaw || 0;
    item.vel = new THREE.Vector3(Math.sin(yaw) * push, push * 0.5, Math.cos(yaw) * push);
    item.spin = new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3);
    item.left = 70;
    if (object.parent !== this.game.scene) this.game.scene.attach(object);
    this.fallen.push(item);
  }

  #fall(dt) {
    const { world } = this.game;
    for (const item of [...this.fallen]) {
      const at = item.object.position;
      if (!item.lies) {
        item.vel.y -= 9.8 * dt;
        at.addScaledVector(item.vel, dt);
        item.object.rotation.x += item.spin.x * dt; item.object.rotation.z += item.spin.z * dt;
        const low = item.spec.drink ? 0.03 : 0.024, floor = world.floorAt(at.x, at.z, at.y) + low;
        if (at.y < floor) {
          at.y = floor;
          item.lies = true;
          item.object.rotation.set(item.spec.drink ? Math.PI / 2 : 0, item.object.rotation.y, item.spec.eat ? 0.5 : 0);
          if (this.near(item.object, 14)) this.game.sound.burst(0.09, 0.07, 700, 200);
        }
      } else if ((item.left -= dt) < 0 || !this.near(item.object, 60)) { item.dispose(); this.fallen.splice(this.fallen.indexOf(item), 1); }
    }
  }

  // the city out to lunch: some of those going by have something with them
  #habits() {
    const { game } = this, { crowd, clock, player } = game;
    for (const ped of this.busy) if (!ped.deed || !crowd.peds.includes(ped)) this.busy.delete(ped);
    if (game.town.room || this.busy.size > 5) return;
    const hour = clock.hour < 2 ? clock.hour + 24 : clock.hour, habit = HABITS.find(([from, to]) => hour >= from && hour < to);
    if (!habit) return;
    for (const ped of crowd.peds) {
      if (ped.sated || ped.deed || ped.brain || ped.post || ped.chat || ped.cop || ped.hostile || ped.state !== 'walk' || ped.act || ped.sat) continue;
      const far = ped.pos.distanceTo(player.at);
      if (far > 32) continue;
      ped.sated = true;
      if (far < 7 || Math.random() > habit[2] || this.busy.size > 5) continue;
      const item = new Item(pick(habit[3])), n = item.spec.bites || item.spec.sips;
      if (this.give(ped, function* (a) { yield* along(a, item, Math.floor(Math.random() * (n - 2))); }, {}, { lock: false })) this.busy.add(ped); else item.dispose();
    }
  }

  // someone who has just been served goes off with it
  off(ped, item) {
    if (this.give(ped, function* (a) { yield* along(a, item, item.taken); }, {}, { lock: false })) { ped.sated = true; this.busy.add(ped); }
  }

  update(dt) {
    const { game } = this, p = game.player;
    this.#fall(dt);
    if ((this.wait -= dt) < 0) { this.wait = 0.7; this.#habits(); }
    for (const [who, line] of this.lines) {
      if ((line.left -= dt) < 0 || (who.person && !who.person.root.parent)) { line.el.remove(); this.lines.delete(who); continue; }
      v.copy(who.pos); v.y += who === this.me ? 1.98 : 2.02;
      const far = v.distanceTo(game.camera.position);
      v.project(game.camera);
      line.el.hidden = v.z > 1 || far > 16;
      line.el.style.translate = `${((v.x + 1) / 2 * innerWidth).toFixed(1)}px ${((1 - v.y) / 2 * innerHeight).toFixed(1)}px`;
      line.el.style.opacity = Math.min(1, line.left * 3);
    }
    // how to go on with what he has
    const item = this.hand, words = !item || p.deed?.lock || p.car ? '' : item.spec.litter ? 'Click to throw the wrapper away' : `${item.name || KINDS[item.kind].name}   ·   Click to ${item.spec.drink ? 'drink' : 'take a bite'}   ·   G to throw it away`;
    if (words !== this.shown) { this.shown = words; const el = $('holding'); el.textContent = words; el.hidden = !words; }
  }

  // one of each in every hand it might be in, so nothing is made the first time it is wanted
  samples() { return Object.keys(KINDS).map((k) => new Item(k).object); }
}
Doing.ready = (person) => (person.body ||= new Body(person));

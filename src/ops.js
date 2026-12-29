// Jail and heists: what happens inside the maps of maps.js. Guards walk their
// rounds and see in a cone, cameras sweep, beams come and go, and whatever is
// taken is only his once he is out of the door.
import { GROW } from './scale.js';
import * as THREE from 'three';
import { buildMap } from './maps.js';
import { made } from './forge/own.js';
import { YARD, PIER } from './shipyard.js';
import { YardActivity } from './activity.js';
import { CEILING } from './interiors.js';
import { SHARED } from './shade.js';
import { WEAPONS } from './arsenal.js';
import { OUTFITS } from './disguise.js';
import { clamp, pick, wrap } from './util.js';
import { prison, ROUTES } from './prison/plan.js';
import { charge, down, mend, plans } from './prison/sentence.js';

export const HEISTS = [
  { id: 'bank', name: 'Pursuit Bank vault', take: 12300, off: [-190, -40],
    preps: [{ id: 'card', name: 'Buy the manager’s keycard', cost: 800 }, { id: 'bribe', name: 'Pay off the lobby guard', cost: 1500 }] },
  { id: 'jeweller', name: 'Kassab Diamonds', take: 10600, off: [150, -90],
    preps: [{ id: 'blind', name: 'Buy the alarm code', cost: 900 }, { id: 'cutter', name: 'Buy a glass cutter', cost: 400 }] },
  { id: 'museum', name: 'Halloran Museum', take: 24000, off: [60, 170],
    preps: [{ id: 'nolaser', name: 'Buy the fuse map', cost: 1200 }, { id: 'slow', name: 'Slip the guards a late dinner', cost: 700 }] },
  { id: 'shipyard', name: 'Harbor Point Shipyard', take: 7000, off: [230, 40],
    preps: [{ id: 'key', name: 'Buy a copy of the store key', cost: 1500 }, { id: 'thin', name: 'Call two of them away', cost: 900 }] },
];
const NAMES = { ...Object.fromEntries(HEISTS.map((h) => [h.id, h.name])) };
// how long a guard who has him takes to get the word out, and how long a
// hand on the collar takes to stick
const REACT = 3.6, GRAB = 0.55;
const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const eye = new THREE.Vector3(), way = new THREE.Vector3();

export class Ops {
  constructor(game, saved = {}) {
    this.game = game;
    this.done = saved.done || {};          // heist -> the day it was last hit
    this.prep = saved.prep || {};
    this.sentence = mend(saved.sentence);
    this.owed = saved.owed || 0;           // to the bondsman, a piece of it a day
    this.job = null;
    this.visits = 0;
    this.yard = this.#raiseYard();
    this.sites = this.#doors();
    const el = document.createElement('div');
    el.id = 'op';
    el.hidden = true;
    el.innerHTML = '<div></div><i><b></b></i>';
    document.getElementById('hud').append(el);
    this.el = el;
    const list = this.listEl = document.createElement('div');
    list.hidden = true;
    list.style.cssText = 'position:absolute;left:22px;top:92px;white-space:pre;font:600 12.5px/1.65 system-ui,sans-serif;color:#e8e6df;text-shadow:0 1px 3px #000;pointer-events:none';
    document.getElementById('hud').append(list);
    // how much noise he is making, as a sound bar
    const noise = this.noiseEl = document.createElement('div');
    noise.id = 'noise';
    noise.hidden = true;
    noise.innerHTML = `<span>NOISE</span><div>${'<i></i>'.repeat(28)}</div><em></em>`;
    document.getElementById('hud').append(noise);
    // the name over the man he is after
    const foe = this.foeEl = document.createElement('div');
    foe.id = 'foe';
    foe.hidden = true;
    document.getElementById('hud').append(foe);
    // what is over each guard's head: a question, or how long is left
    this.marksEl = document.createElement('div');
    this.marksEl.id = 'alerts';
    document.getElementById('hud').append(this.marksEl);
  }

  // the shipyard is built once and stays: a place, not a room
  #raiseYard() {
    const { world, scene, nav } = this.game;
    const room = buildMap('shipyard', YARD.x, YARD.z);
    scene.add(room.group);
    for (const l of room.lamps) world.lights.add('shipyard', l.x, 6.4, l.z, Math.max(14, l.r * 2.2), l.colour.map((v) => v * 4.2), 0.9);
    world.addWalls('shipyard', room.walls);
    for (const door of room.doors) world.addWalls(`op-${door.id}`, door.walls);
    world.decks.push({ x0: YARD.x - 0.5, x1: YARD.x + YARD.length + 0.6, z0: YARD.z - YARD.half - 0.6, z1: YARD.z + YARD.half + 0.6, y: 0 });
    // so a cab and the map both find the way to the gate; traffic keeps off it
    nav.addChunk('shipyard', [[0, 9, 0, 'Shipyard Road', [YARD.road, YARD.z, YARD.x - 3, YARD.z]]]);
    nav.chunks.get('shipyard')[0].service = true;           // no traffic, but the map goes down it
    nav.clearWalks(YARD.x - 4, YARD.x + YARD.length + 4, YARD.z - YARD.half - 4, YARD.z + YARD.half + 4);
    world.decks.push({ x0: YARD.x + PIER.x0, x1: YARD.x + PIER.x1 + 0.4, z0: YARD.z + PIER.z - PIER.half - 0.2, z1: YARD.z + PIER.z + PIER.half + 0.2, y: 0 });
    // the map takes in the pier; only the part up to the quay is land
    room.floor = [YARD.x, YARD.z - YARD.half, PIER.x1 + 4, YARD.half * 2];
    room.land = YARD.length;
    this.activity = new YardActivity(this.game, room);
    return room;
  }

  save() { return { done: this.done, prep: this.prep, sentence: this.sentence, owed: this.owed }; }

  // ---- in the city ----

  #doors() {
    const { town } = this.game;
    return HEISTS.map((h) => {
      const place = { id: h.id, heist: h.id, name: h.name, colour: 0xf43f5e, letter: '$' };
      // the shipyard's way in, uninvited, is the cut in its wire
      if (h.id === 'shipyard') {
        const door = { x: YARD.x - 1.5, z: YARD.z + YARD.cut, nx: -1, nz: 0, place };
        return { ...place, door, x: door.x, z: door.z };
      }
      const door = town.reserve(town.anchor.x + h.off[0] * GROW, town.anchor.z + h.off[1] * GROW, place);
      return door && { ...place, door, x: door.x, z: door.z };
    }).filter(Boolean);
  }

  marks() { return this.sites.map((s) => ({ x: s.x, z: s.z, colour: s.colour, letter: s.letter, name: s.name })); }

  // E at a heist's door: go in, or buy something first
  approach(door) {
    const g = this.game, heist = HEISTS.find((h) => h.id === door.place.heist);
    const since = g.clock.day - (this.done[heist.id] ?? -9);
    if (since < 2) { g.hud.toast(`${heist.name}: too hot. Come back in ${2 - since} day${since === 1 ? '' : 's'}`); return; }
    const options = [['Go in', `about ${money(heist.take)}`, () => this.#start(heist, door)]];
    for (const prep of heist.preps) {
      const key = `${heist.id}.${prep.id}`;
      if (this.prep[key]) options.push([`${prep.name}`, 'bought', () => {}]);
      else options.push([prep.name, money(prep.cost), () => {
        if (g.money < prep.cost) { g.hud.toast('Not enough money'); return; }
        g.earn(-prep.cost, `${heist.name}: ${prep.name.toLowerCase()}`);
        this.prep[key] = true;
        g.keep();
        this.approach(door);
      }]);
    }
    g.town.menuAt(heist.name, options, door);
  }

  #start(heist, door) {
    const bought = (id) => !!this.prep[`${heist.id}.${id}`];
    this.#enter(heist.id, { x: door.x, z: door.z, yaw: Math.atan2(door.nx, door.nz) }, heist, bought);
  }

  // ---- the prologue's night at the yard ----

  storyYard(story) {
    this.#enter('shipyard', null, null, () => false, story);
  }

  get field() { return this.job?.room.field ? this.job : null; }

  atYard() {
    const { door } = this.sites.find((s) => s.id === 'shipyard'), p = this.game.player;
    return !this.job && !p.car && Math.hypot(p.pos.x - door.x, p.pos.z - door.z) < 2.8;
  }

  // drop whatever is going on out there: he died, was taken, or started again
  abort() { if (this.field) this.#end(this.job); }

  // every step while a job is out in the city
  step(dt) {
    const job = this.field;
    this.#debt();
    // the yard is some forty draws: not worth it from the other side of town
    const at = this.game.player.at;
    this.yard.group.visible = !!job || Math.hypot(at.x - YARD.x - YARD.length / 2, at.z - YARD.z) < 520;
    if (this.yard.group.visible) this.activity.update(dt, job);
    if (!job) {
      const near = !this.game.story.inPrologue && this.atYard();
      if (near) this.game.hud.prompt('E   Harbor Point Shipyard');
      else if (this.asked) this.game.hud.prompt('');
      this.asked = near;
      return;
    }
    this.update(dt);
    if (this.job !== job) return;
    const p = this.game.player.pos, u = p.x - YARD.x, v = p.z - YARD.z;
    // out on the pier is still in
    const out = u > YARD.length - 1 && u < PIER.x1 + 1 && Math.abs(v - PIER.z) < PIER.half + 1 ? 0 : Math.max(-u, u - YARD.length, Math.abs(v) - YARD.half);
    if (out < 2.5) return;
    if (job.story ? job.took : job.bag > 0) this.#exit();
    else if (!job.story && out > 45) this.#end(job);
  }

  // the box is his, and they know it
  storyAlarm() { this.raise('“Hey! HEY!”'); }

  // ---- arrest ----

  // what he has done, before anything is decided about it: booking.js
  charge(stars) { return charge(stars, this.game.police.rap, !this.game.frames?.home); }

  // sent down
  arrest(sentence) {
    this.sentence = sentence;
    this.game.sound.lose();
    this.game.keep();
  }

  // whenever he has time to serve and is not in there
  resume() {
    const g = this.game;
    if (g.player.car) g.leave();
    this.#enter('jail', this.steps());
  }

  // let out: on the steps of the county jail when it is near enough, or else on the street
  steps() {
    const g = this.game, at = g.player.at, { fx = 0, fz = 0 } = g.state || {};
    for (const { site: s } of g.sights?.sites || []) {
      if (s.model !== 'jailhouse' || Math.hypot(s.x - fx - at.x, s.z - fz - at.z) > 1000) continue;
      const c = Math.cos(s.turn || 0), n = Math.sin(s.turn || 0), u = 3, v = s.d / 2 - 5;
      return { x: s.x - fx + u * c - v * n, z: s.z - fz + u * n + v * c, yaw: -(s.turn || 0) };
    }
    return this.kerb(25);
  }

  // the edge of a street about so far from where he is
  kerb(away) {
    const g = this.game, at = g.player.at;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.28, n = g.nav.nearest(at.x + Math.sin(a) * away, at.z + Math.cos(a) * away, (e) => e.drive);
      if (!n) continue;
      const s = g.nav.point(n.edge, 1, n.s, n.edge.width / 2 + 1.8);
      if (Math.hypot(s.x - at.x, s.z - at.z) < away + 160) return { x: s.x, z: s.z, yaw: Math.random() * 6.28 };
    }
    return { x: at.x, z: at.z, yaw: 0 };
  }

  // the upper floor, the stairs, the lamps
  #raise(room) {
    const { world } = this.game;
    this.lofty = world.lofty = true;
    if (!world.upper?.mine) {
      const was = world.upper;
      world.upper = (x, z, y) => this.#floor(x, z, y) ?? was?.(x, z, y) ?? null;
      world.upper.mine = true;
    }
    world.tagged.set('op-up', room.uppers.map(([a, b, c, d, top, base, thin]) => Object.assign(world.addWall(a, b, c, d, top), { base, thin })));
    world.ramps.push(...room.ramps);
    const roofs = SHARED.shRoof.value.fill(0);
    room.lids.slice(0, 3).forEach(([x0, z0, x1, z1, h, y], i) => roofs.set([x0, z0, x1, z1, y - 0.3, h + 0.1, 1, 0], i * 8));
    this.#lamps(1);
    for (const l of room.lamps) world.lights.add('prison', l.x, l.y || 3, l.z, l.r * 1.5, l.colour.map((v) => v * 2.6), 0);
    if (this.sentence.dug) this.job.spots = this.job.spots.filter((s) => {
      if (s.do !== 'dig' || this.sentence.dug < s.all) return true;
      this.job.have.dug = true;
      room.pieces[s.piece].visible = false;
      return false;
    });
  }

  #raze(room) {
    const { world } = this.game;
    this.lofty = world.lofty = false;
    world.dropWalls('op-up');
    world.ramps = world.ramps.filter((r) => !room.ramps.includes(r));
    world.lights.drop('prison');
    SHARED.shRoofLit.value.set(0, 0, 0, 0);
  }

  // the floor under someone at height y, or none of these
  #floor(x, z, y) {
    let best = null;
    if (this.lofty) for (const [x0, z0, x1, z1, h] of this.job.room.floors) if (x > x0 && x < x1 && z > z0 && z < z1 && y > h - 0.75 && (best === null || h > best)) best = h;
    return best;
  }

  // the lamps indoors: full by day, a few left on once it is lights out
  #lamps(dt) {
    const h = this.game.clock.hour, want = h >= 22 || h < 6 ? 0.012 : 0.1, v = SHARED.shRoofLit.value;
    const k = v.w ? v.x + (want - v.x) * Math.min(1, dt * 1.4) : want;
    v.set(k, k * 1.0, k * 0.93, 1);
  }

  // the laundry calls morning and afternoon
  vanIn() { return !!this.job?.van; }
  #van() {
    const g = this.game, job = this.job, c = job.room.cars.find((q) => q.hours);
    if (!c) return;
    const due = c.hours.some(([a, b]) => g.clock.hour >= a && g.clock.hour < b);
    if (due === !!job.van) return;
    if (!due) { g.fleet.remove(job.van); job.cars.splice(job.cars.indexOf(job.van), 1); job.van = null; return; }
    job.van = g.fleet.add(g.garage.make(c.kind));
    job.van.place(c.x, c.z, c.yaw, g.world);
    job.van.keep = true;
    job.cars.push(job.van);
    if (this.sentence.known > job.room.ways.indexOf('van')) g.hud.toast('The laundry van has backed in');
  }

  digging() {
    const t = this.sentence, all = this.job.room.prison.dig;
    if (!this.job.have.spoon) return t.dug ? `The vent is ${Math.round(t.dug / all * 100)}% loose: it wants the spoon` : 'The vent: old mortar round it. A spoon would do it';
    return t.dug ? `Go on at the vent   ${Math.round(t.dug / all * 100)}%` : 'Dig at the mortar with the spoon';
  }

  // ---- bail ----

  bailWords() {
    const s = this.sentence;
    return !s ? '' : this.game.money >= s.bail ? `Ring the bondsman: bail ${money(s.bail)}` : `Ring the bondsman: ${money(down(s))} down, the rest a piece at a time`;
  }

  // paid in full, or so much down and the rest owed. true if he is out
  bail(s = this.sentence, inside = true) {
    const g = this.game, first = g.money >= s.bail ? s.bail : down(s);
    if (g.money < first) { g.hud.toast(`The bondsman wants ${money(first)} down. You have ${money(g.money)}`); return false; }
    g.earn(-first, first === s.bail ? 'Bail' : 'Bail bond');
    this.owed += s.bail - first;
    if (inside) this.#release(this.owed ? `Out on a bond. ${money(this.owed)} still owed` : 'Bail posted');
    return true;
  }

  // the bondsman has his hand out every morning until it is paid
  #debt() {
    const g = this.game;
    if (!this.owed || this.paid === g.clock.day) return;
    if (this.paid == null) { this.paid = g.clock.day; return; }
    this.paid = g.clock.day;
    const piece = Math.min(g.money, this.owed, Math.max(100, Math.ceil(this.owed / 5)));
    this.owed -= piece;
    if (piece) g.earn(-piece, this.owed ? `Bondsman, ${money(this.owed)} to go` : 'Bondsman, paid off');
  }

  // ---- in and out ----

  #enter(id, back, heist = null, bought = () => false, story = null) {
    const g = this.game, p = g.player, { world, scene } = g;
    const field = id === 'shipyard';
    const s = id === 'jail' ? this.sentence : null;
    const room = field ? this.yard : buildMap(id, 9000 + (this.visits++ % 12) * 120, 9000, s ? prison(s.tier, s.seed, s) : undefined);
    for (const t of room.things || []) { const o = made(g, t.kind, 0, '', [12, 34]); o.position.set(t.x, t.y, t.z); o.rotation.y = t.yaw; room.pieces[t.piece].add(o); }
    if (s) room.decks = [{ x0: room.cx - 270, x1: room.cx + 270, z0: room.cz - 230, z1: room.cz + 340, y: 0 }];
    const job = this.job = {
      id, heist, room, bought, have: {}, bag: 0, alarm: null, shots: false, task: null, t: 0, grace: 3,
      blind: bought('blind'), dark: bought('nolaser'), story, took: false, guards: [], cameras: [], lasers: [], extras: [], cones: [], pending: null,
      spots: room.spots.slice(), props: [], cars: [], quiet: 0, noise: 0, burst: 0, knows: false,
      // what he may hold in here: that night he starts with the knife Teo gave him
      arms: story ? new Set(['knife']) : null,
    };
    if (bought('card')) job.have.card = true;
    if (bought('key')) job.have.key = true;
    if (!field) {
      room.run = this;
      const remove = room.dispose;
      room.dispose = () => { this.#end(job); remove(); };
    }
    if (id === 'jail') {
      p.select(0);
      job.outfit = g.disguise.outfit;
      g.disguise.wear(OUTFITS.findIndex((o) => o.id === 'jail'));
    }
    for (const piece of room.pieces) piece.visible = true;
    if (field) {
      g.pickups.near = null;
      for (const door of room.doors) { world.dropWalls(`op-${door.id}`); world.addWalls(`op-${door.id}`, door.walls); }
    } else {
      g.town.enterMap(room, back);
      this.#hideCity(true);
      for (const door of room.doors) world.addWalls(`op-${door.id}`, door.walls);
      if (s) this.#raise(room);
    }
    // the things lying about that he can arm himself with
    for (const spot of job.spots) {
      const model = spot.do === 'arm' && g.arsenal.models[spot.weapon];
      if (!model) continue;
      const prop = model.clone(true);
      prop.visible = true;
      prop.position.set(spot.x, spot.weapon === 'crowbar' ? 0.98 : 0.95, spot.z);
      prop.rotation.set(0, 0.6, Math.PI / 2);
      scene.add(prop);
      job.props.push({ spot, prop });
    }
    let list = room.guards;
    if (bought('bribe')) list = list.slice(1);
    if (bought('thin')) list = id === 'shipyard' ? list.filter((s) => !s.tag) : list.slice(0, 1).concat(list.slice(3));
    for (const spec of list) this.#post({ ...spec, slow: spec.slow || bought('slow') });
    // what stands parked in the yard
    for (const c of room.cars || []) {
      if (c.hours) continue;
      if (!g.fleet.free(c.x, c.z, 2)) continue;
      const car = g.fleet.add(g.garage.make(c.kind));
      car.place(c.x, c.z, c.yaw, world);
      car.keep = true;
      job.cars.push(car);
    }
    for (const who of room.crowd) {
      const ped = g.crowd.add(g.cast.make(pick(['male_adult_02', 'male_adult_03', 'male_adult_04', 'male_adult_05', 'male_adult_06', 'male_adult_08', 'male_adult_09', 'male_adult_10', 'male_adult_11', 'male_adult_12', 'male_adult_14', 'male_adult_17', 'male_adult_20']), who.tint), who.x, who.z);
      ped.yaw = who.yaw;
      ped.keep = true;
      if (this.lofty) { ped.up = true; ped.pos.y = who.y || 0; }
      ped.post = { x: who.x, z: who.z, yaw: who.yaw, clips: who.clips };
      job.extras.push(ped);
    }
    for (const spec of room.cameras) job.cameras.push({ ...spec, meter: 0, cone: this.#cone(scene) });
    for (const spec of room.lasers) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(spec.x1 - spec.x0, spec.z1 - spec.z0), 0.025, 0.025), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
      mesh.position.set((spec.x0 + spec.x1) / 2, spec.y, (spec.z0 + spec.z1) / 2);
      mesh.rotation.y = Math.atan2(-(spec.z1 - spec.z0), spec.x1 - spec.x0);
      scene.add(mesh);
      job.lasers.push({ ...spec, mesh });
    }
    this.#link();
    this.el.hidden = false;
    this.noiseEl.hidden = false;
    g.hud.banner(NAMES[id] || this.sentence.name, id === 'jail' ? `${this.sentence.level.toLowerCase()}. Serve it, make bail, or find a way out` : 'Crouch with C. Seen? Drop him before he calls it in', '#e8e6df', story ? 2.5 : 4);
  }

  #end(job) {
    const g = this.game;
    for (const ped of [...job.guards.map((gd) => gd.ped), ...job.extras]) if (g.crowd.peds.includes(ped)) g.crowd.remove(ped);
    for (const c of job.cameras) this.#dropCone(c.cone);
    for (const gd of job.guards) this.#dropCone(gd.cone);
    for (const l of job.lasers) { l.mesh.removeFromParent(); l.mesh.geometry.dispose(); l.mesh.material.dispose(); }
    for (const { prop } of job.props) prop.removeFromParent();
    for (const car of job.cars) if (car !== g.player.car) g.fleet.remove(car); else car.keep = false;
    for (const gd of job.guards) gd.mark?.remove();
    if (job.room.prison) this.#raze(job.room);
    for (const door of job.room.doors) {
      g.world.dropWalls(`op-${door.id}`);
      if (job.room.field) g.world.addWalls(`op-${door.id}`, door.walls);
    }
    for (const piece of job.room.pieces) piece.visible = true;
    g.takedown.cancel();
    g.bodies.reset();
    if (job.outfit != null) g.disguise.wear(job.outfit);
    g.player.doing = null;
    if (!job.room.field) this.#hideCity(false);
    this.el.hidden = this.noiseEl.hidden = this.foeEl.hidden = this.listEl.hidden = true;
    if (job.room.field) g.hud.prompt('');
    if (this.job === job) this.job = null;
  }

  // none of the city is to be seen from in here, nor drawn
  #hideCity(hide) {
    const g = this.game;
    for (const group of [g.boroughs?.group, g.roadside?.group, g.landmarks?.group]) if (group) group.visible = !hide;
    for (const tile of g.state.tiles.values()) for (const mesh of tile.meshes || []) mesh.visible = !hide;
  }

  get unarmed() { return this.job?.id === 'jail'; }
  get busy() { return !!this.job?.task; }

  // ---- the people ----

  #post(spec, alert = false) {
    const g = this.game, job = this.job;
    const names = { officer: ['police_male_01', 'police_male_04'], police: ['police_male_02', 'police_female_01'], guard: ['security_male_01'], thug: ['male_adult_03', 'male_adult_09', 'male_adult_11'], foreman: ['construction_male_03'], welder: ['male_adult_03', 'male_adult_11'], docker: ['male_adult_01', 'male_adult_05', 'male_adult_09'] };
    // start at the end of the round farthest from the way in
    let start = 0;
    spec.path.forEach(([x, z], i) => {
      if (Math.hypot(x - job.room.spawn.x, z - job.room.spawn.z) > Math.hypot(spec.path[start][0] - job.room.spawn.x, spec.path[start][1] - job.room.spawn.z)) start = i;
    });
    const [x, z, y = 0] = spec.path[start];
    const who = pick(names[spec.kind]);
    const tint = { thug: 'leather', welder: 'coverall', docker: 'hivis' }[spec.kind] || null;
    const ped = g.crowd.add(g.cast.make(who, tint), x, z);
    if (spec.kind === 'foreman') ped.cop = false;
    ped.keep = true;
    if (this.lofty) { ped.up = true; ped.pos.y = y; }
    ped.yaw = Math.atan2(job.room.cx - x, job.room.cz + job.room.d / 2 - z);
    // a man with a routine begins it at the beginning, and takes his time over it
    const gd = { ...spec, ped, i: start, wait: spec.routine?.[start % spec.routine.length].stay ?? 1.5, state: alert ? 'alert' : 'round', meter: 0, seen: null, sees: false, hp: ped.hp, shot: 1.2, timer: 0, found: 0, cone: this.#cone(g.scene) };
    ped.brain = (o, dt) => this.#walk(gd, o, dt);
    job.guards.push(gd);
    return gd;
  }

  #walk(gd, o, dt) {
    const g = this.game, job = this.job;
    if (!job || !o.fighting || gd.held) return;
    o.after = null;
    if (gd.state === 'alert') { this.#hunt(gd, o, dt); return; }
    // on the radio: rooted, and not looking about
    if (gd.hold > 0 && gd.state === 'round') {
      gd.hold -= dt;
      o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world);
      o.person.play('phone', 0.3);
      return;
    }
    if (gd.state === 'react') {
      // rooted, eyes on him, fumbling the radio up
      o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world);
      const to = gd.body ? gd.body.ped.pos : gd.seen;
      if (to) o.yaw += wrap(Math.atan2(to.x - o.pos.x, to.z - o.pos.z) - o.yaw) * Math.min(1, dt * 6);
      o.person.play(gd.kind === 'welder' ? 'angry' : 'phone', 0.25);
      return;
    }
    if (gd.state === 'look') {
      const to = this.#route(o.pos, gd.seen);
      const far = Math.hypot(gd.seen.x - o.pos.x, gd.seen.z - o.pos.z);
      o.walkTo(to.x, to.z, far > 1.4 ? 1.3 : 0, dt, g.world);
      if (far <= 1.4) o.person.play('look_around', 0.3);
      if ((gd.timer -= dt) <= 0) gd.state = 'round';
      return;
    }
    if (gd.routine) { this.#routine(gd, o, dt); return; }
    const [x, z, y] = gd.path[gd.i];
    // someone with one place to be: there, facing the work
    if (gd.clip && gd.path.length === 1) {
      if (Math.hypot(x - o.pos.x, z - o.pos.z) > 0.35) { const to = this.#route(o.pos, { x, z }); o.walkTo(to.x, to.z, 1.1, dt, g.world); return; }
      o.yaw += wrap(gd.face - o.yaw) * Math.min(1, dt * 6);
      o.person.play(gd.clip, 0.4);
      return;
    }
    if (gd.wait > 0) {
      gd.wait -= dt;
      o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world);
      o.person.play('look_around', 0.4);
      return;
    }
    if (!gd.to || (gd.think -= dt) <= 0) { gd.to = this.#route(o.pos, { x, z, y }); gd.think = 0.35; }
    o.walkTo(gd.to.x, gd.to.z, gd.slow ? 0.75 : 1.15, dt, g.world);
    // arrived, or stuck against something: on to the next
    gd.stuck = (gd.stuck || 0) + dt;
    if (!gd.from || Math.hypot(o.pos.x - gd.from.x, o.pos.z - gd.from.z) > 0.4) { gd.from = o.pos.clone(); gd.stuck = 0; }
    if (Math.hypot(x - o.pos.x, z - o.pos.z) < 0.4 || gd.stuck > 2) {
      gd.i = (gd.i + 1) % gd.path.length;
      gd.wait = 0.8 + Math.random() * 2;
      gd.stuck = 0;
      gd.to = null;
    }
  }

  // a man with a night of his own: here for a while, then there
  #routine(gd, o, dt) {
    const g = this.game, step = gd.routine[gd.i % gd.routine.length], [x, z] = step.at;
    if (Math.hypot(x - o.pos.x, z - o.pos.z) > 0.35) {
      const to = this.#route(o.pos, { x, z });
      o.walkTo(to.x, to.z, 0.95, dt, g.world);
      gd.wait = step.stay;
      return;
    }
    o.yaw += wrap(step.face - o.yaw) * Math.min(1, dt * 6);
    o.person.play(step.clip, 0.4);
    if ((gd.wait -= dt) <= 0) gd.i++;
  }

  // after him, and shooting if he has something to shoot with
  #hunt(gd, o, dt) {
    const g = this.game, p = g.player, job = this.job;
    const target = gd.sees ? p.pos : job.last || p.pos;
    const d = Math.hypot(target.x - o.pos.x, target.z - o.pos.z);
    // hired guards and welders lay hands on him; guns are for when guns are out
    const armed = gd.kind !== 'officer' && gd.kind !== 'welder' && gd.kind !== 'docker' && (job.id !== 'shipyard' || job.shots);
    if (g.capture.active) { o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world); return; }
    if (gd.sees && armed && d < 14) {
      const step = d > 9 ? 2.2 : d < 3 ? -1.2 : 0;
      o.walkTo(o.pos.x + (target.x - o.pos.x) / (d || 1) * step, o.pos.z + (target.z - o.pos.z) / (d || 1) * step, Math.abs(step), dt, g.world);
      o.yaw = Math.atan2(p.pos.x - o.pos.x, p.pos.z - o.pos.z);
      way.set(p.pos.x - o.pos.x, p.pos.y - o.pos.y - 0.2, p.pos.z - o.pos.z).normalize();
      o.after = (q) => g.guns.arm(q, way);
      if ((gd.shot -= dt) <= 0 && !p.dead) {
        gd.shot = 1.1 + Math.random() * 1.1;
        g.enemyShot(o, d, job.story ? 3 : gd.kind === 'police' ? 8 : 6);
      }
    } else {
      const to = this.#route(o.pos, target);
      o.walkTo(to.x, to.z, d > 0.9 ? (gd.kind === 'welder' ? 2.4 : 3.4) : 0, dt, g.world);
    }
  }

  // ---- getting about ----

  #clear(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), ya = this.lofty ? a.y ?? b.y ?? 0 : 0, yb = this.lofty ? b.y ?? ya : 0;
    if (Math.abs(ya - yb) > 2.2) return false;
    if (d < 0.3) return true;
    eye.set(a.x, ya + 0.4, a.z);
    way.set(dx / d, (yb - ya) / d, dz / d);
    return this.game.world.rayWalls(eye, way, d) >= d - 0.05;
  }

  #link() {
    const nodes = this.job.room.nodes;
    this.job.links = nodes.map((a) => nodes.map((b, j) => j).filter((j) => a !== nodes[j] && this.#clear(a, nodes[j])));
  }

  // the next spot to walk to on the way there
  #route(from, to) {
    if (this.#clear(from, to)) return to;
    const { nodes } = this.job.room, links = this.job.links;
    const came = new Map(), queue = [];
    nodes.forEach((n, i) => { if (this.#clear(from, n)) { came.set(i, -1); queue.push(i); } });
    for (let k = 0; k < queue.length; k++) {
      let i = queue[k];
      if (this.#clear(nodes[i], to)) {
        const path = [];
        for (; i >= 0; i = came.get(i)) path.push(i);
        path.reverse();
        const next = path.find((j) => Math.hypot(nodes[j].x - from.x, nodes[j].z - from.z) > 0.6);
        return next == null ? to : nodes[next];
      }
      for (const j of links[i]) if (!came.has(j)) { came.set(j, i); queue.push(j); }
    }
    return to;
  }

  // ---- what is seen ----

  // from 0 (nothing) to 1 (right in front): a cone, stopped by walls
  #sight(x, y, z, yaw, range, half, at, height) {
    const dx = at.x - x, dz = at.z - z, d = Math.hypot(dx, dz);
    if (d > range) return 0;
    // right on top of him he feels it from any side, unless it is someone creeping
    if (d > (height < 1 ? 0.7 : 1.1) && Math.abs(wrap(Math.atan2(dx, dz) - yaw)) > half) return 0;
    eye.set(x, y, z);
    way.set(dx, at.y + height - y, dz);
    const length = way.length();
    way.divideScalar(length || 1);
    // a floor between them
    if (this.lofty) for (const [x0, z0, x1, z1, h] of this.job.room.floors) {
      const t = (h - eye.y) / ((way.y * length) || 1e-6), px = eye.x + dx * t, pz = eye.z + dz * t;
      if (t > 0 && t < 1 && px > x0 && px < x1 && pz > z0 && pz < z1) return 0;
    }
    return this.game.world.rayWalls(eye, way, length, true) >= length - 0.35 ? 1 - d / range * 0.7 : 0;
  }

  // the fan on the floor that shows what each can see
  #cone(scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 3), 3));
    const index = [];
    for (let i = 1; i < 13; i++) index.push(0, i + 1, i);
    g.setIndex(index);
    // paint on the floor, so that it is as bright as the floor is and no more
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(14 * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x46d17f, transparent: true, opacity: 0.17, depthWrite: false, roughness: 1 }));
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }

  #fan(mesh, x, z, yaw, range, half, meter, y = 0) {
    const at = mesh.geometry.attributes.position;
    at.setXYZ(0, x, y + 0.04, z);
    for (let i = 0; i < 13; i++) {
      const a = yaw - half + half * 2 * i / 12;
      eye.set(x, y + 0.5, z);
      way.set(Math.sin(a), 0, Math.cos(a));
      const t = this.game.world.rayWalls(eye, way, range);
      at.setXYZ(i + 1, x + way.x * t, y + 0.04, z + way.z * t);
    }
    at.needsUpdate = true;
    mesh.material.color.setHex(meter > 0.66 ? 0xff3b30 : meter > 0.25 ? 0xffc53d : 0x46d17f);
  }

  #dropCone(mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }

  #within(list, p) { return list.some(([x0, z0, x1, z1, y = -9]) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1 && p.y > y); }

  // is being seen, here and now, something to worry about
  #wrong() {
    const g = this.game, p = g.player, job = this.job;
    if (job.id !== 'jail') return true;
    const night = g.clock.hour >= 22 || g.clock.hour < 6;
    if (job.task && job.task.spot.sly) return true;
    // in their uniform only a face close to, or running, gives him away
    if (job.have.uniform) return Math.hypot(p.vel.x, p.vel.z) > 4.6 || job.guards.some((gd) => gd.sees && gd.ped.pos.distanceTo(p.pos) < 2.4);
    return this.#within(job.room.restricted, p.pos) || (night && !this.#within(job.room.roofs, p.pos));
  }

  noise(at, radius) {
    for (const gd of this.job.guards) {
      if (gd.state === 'alert' || !gd.ped.fighting || Math.hypot(gd.ped.pos.x - at.x, gd.ped.pos.z - at.z) > radius) continue;
      gd.state = 'look';
      gd.seen = { x: at.x, z: at.z };
      gd.timer = 7;
    }
  }

  // somebody has him, or something has gone off
  raise(why) {
    const g = this.game, job = this.job;
    if (!job) return;
    job.last = g.player.pos.clone();
    job.quiet = 0;
    for (const gd of job.guards) gd.state = 'alert';
    if (job.alarm) return;
    // nobody in the yard waits for the police: they see to it themselves
    job.alarm = { left: 45, came: job.id === 'shipyard' || job.id === 'jail' };
    g.hud.toast(why);
    for (let i = 0; i < 3; i++) g.sound.tone(880, 0.2, 0.3, 620, i * 0.4);
  }

  // the radio is coming up: a few seconds to stop him
  #react(gd, why, body = null) {
    const g = this.game;
    if (this.job.alarm) { this.raise(why); return; }
    gd.state = 'react';
    gd.why = why;
    gd.body = body;
    gd.count = gd.kind === 'welder' ? 2.8 : REACT;
    gd.saw = this.job.t;
    g.hud.toast(body ? 'He has found him. Stop him before he calls it in' : 'Spotted! Drop him before he calls it in');
    g.sound.tone(660, 0.12, 0.25, 990);
    g.sound.tone(990, 0.16, 0.2, 990, 0.14);
  }

  // close enough to have hold of him, or hands up in front of them
  #arrest(dt) {
    const g = this.game, p = g.player, job = this.job;
    if (g.capture.active || p.dead || p.car || g.takedown.active) return;
    const giving = g.police.hands > 0.8;
    for (const gd of job.guards) {
      const o = gd.ped;
      if ((gd.state !== 'alert' && !(giving && gd.state === 'react')) || !o.fighting || o.ragdoll || gd.kind === 'welder') { gd.grab = 0; continue; }
      const d = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) + (Math.abs(o.pos.y - p.pos.y) > 1.3 ? 9 : 0);
      gd.grab = gd.sees && d < (giving ? 3.5 : 1.25) && !p.rolling ? (gd.grab || 0) + dt : 0;
      if (gd.grab < GRAB) continue;
      job.task = null;
      p.doing = null;
      const why = job.id === 'jail' ? 'Back to your cell' : gd.name ? `${gd.name} has you` : 'Security has you';
      g.capture.start(o, why, () => { if (this.job === job) this.#taken(why); });
      return;
    }
  }

  // and what comes of it
  #taken(why) {
    const g = this.game, job = this.job;
    if (job.story) { job.story.caught(why); return; }
    if (job.id === 'jail') { this.#caught(why); return; }
    job.bag = 0;
    if (job.room.field) this.#end(job); else g.town.leave();
    if (g.player.car) g.leave();
    // what the job itself comes to, on top of whatever he did getting in
    const rap = g.police.rap;
    rap.trespass = (rap.trespass || 0) + 1;
    if (/vault|jewel|depot|bank/.test(job.id)) rap.burglary = (rap.burglary || 0) + 1;
    g.booking.start(2);
  }

  #caught(why) {
    const g = this.game;
    this.sentence.days += 1;
    // whatever he was at when they found him is put right
    if (this.job.task?.spot.do === 'dig' || this.job.have.dug) this.sentence.dug = 0;
    g.hud.toast(`${why}. Everything on you is gone, and a day added`);
    g.town.leave();             // and straight back in, everything locked again
    this.resume();
    g.keep();
  }

  // what would be a crime outside, done in here
  crime(kind) {
    const job = this.job, g = this.game;
    if (!job) return;
    if (kind === 'shots' || kind === 'explosion') {
      job.shots = true;
      this.raise('Shots fired');
    } else if (kind === 'assault' || kind === 'armed' || kind === 'cop' || kind === 'killing' || kind === 'copkill') {
      if (job.id === 'jail') this.raise('Fighting');
      else this.noise(g.player.pos, 7);
    }
  }

  // ---- every step ----

  update(dt) {
    const g = this.game, p = g.player, job = this.job;
    if (!job) return;
    job.t += dt;
    job.grace -= dt;
    const wrong = !!job.alarm || this.#wrong();
    const loud = this.#listen(dt);
    let most = 0;
    for (const gd of job.guards) {
      const o = gd.ped, up = o.fighting && !o.ragdoll;
      gd.cone.visible = up && gd.state !== 'alert';
      if (!up) { gd.sees = false; continue; }
      if (gd.held) { gd.cone.visible = false; gd.sees = false; continue; }
      const height = p.low ? 0.65 : 1.45;
      const dim = job.room.field ? this.activity.sight : 1;
      const range = (gd.state === 'alert' ? 22 : gd.range || 12) * dim, wide = gd.state === 'alert' ? 2.4 : gd.state === 'react' ? 1.4 : 0.85;
      const see = job.grace > 0 || p.dead ? 0 : this.#sight(o.pos.x, o.pos.y + 1.6, o.pos.z, o.yaw, range, wide, p.pos, height);
      gd.sees = see > 0;
      if (gd.sees) job.last = p.pos.clone();
      // a wall between takes much of the noise
      const gap = o.pos.distanceTo(p.pos);
      const covered = job.room.field ? this.activity.cover(o.pos) : 1;
      const heard = wrong && job.grace <= 0 && loud.reach > 0 && gap < loud.reach * covered * (this.#clear(o.pos, p.pos) ? 1 : 0.55);
      if (see && wrong) gd.meter += dt * (gd.jumpy ? 1.3 : 1) * (0.3 + see * 1.1) * (loud.level > 0.6 ? 1.7 : 1) * (p.low ? 0.6 : 1) * (p.aiming ? 3 : 1);
      else if (heard) {
        // noise turns him to look; only right on top of him does it give the game away
        gd.meter = Math.max(gd.meter, Math.min(gap < 2.5 && loud.level > 0.6 ? 1 : 0.7, gd.meter + dt * loud.level * (1.6 - gap / loud.reach)));
        gd.seen = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      } else gd.meter = Math.max(0, gd.meter - dt * 0.3);
      // hurt, and still standing
      if (o.hp < gd.hp - 1) { gd.hp = o.hp; gd.meter = 1; }
      const busy = gd.state === 'alert' || gd.state === 'react';
      if (gd.state === 'react') {
        if (gd.sees) { gd.saw = job.t; gd.seen = { x: p.pos.x, y: p.pos.y, z: p.pos.z }; }
        gd.meter = 1;
        if ((gd.count -= dt) <= 0) {
          // out of his sight long enough, he is not sure what he saw
          if (gd.body || job.t - gd.saw < 1.4) { if (gd.body) gd.body.noticed = true; this.raise(gd.why); }
          else { gd.state = 'look'; gd.meter = 0.6; gd.timer = 9; gd.jumpy = true; g.hud.toast('He lost sight of you'); }
        }
      } else if (gd.meter >= 1) {
        gd.meter = 1;
        if (!busy) this.#react(gd, job.id === 'jail' ? 'A guard has seen you' : 'They have seen you');
      } else if (gd.meter > 0.3 && !busy) {
        gd.state = 'look';
        if (gd.sees) gd.seen = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
        gd.timer = 5;
      }
      // a colleague on the floor
      for (const other of job.guards) {
        if (busy || gd.state === 'react' || other === gd || other.ped.fighting && !other.ped.ragdoll || other.noticed || !g.crowd.peds.includes(other.ped)) continue;
        if (job.guards.some((q) => q.state === 'react' && q.body === other && q.ped.fighting && !q.ped.ragdoll)) continue;
        if (this.#sight(o.pos.x, o.pos.y + 1.6, o.pos.z, o.yaw, 9, 0.85, other.ped.pos, 0.3) && (gd.found += dt) > 1.2) {
          gd.found = 0;
          this.#react(gd, 'A guard has been found on the floor', other);
        }
      }
      most = Math.max(most, gd.meter);
      if (gd.cone.visible) this.#fan(gd.cone, o.pos.x, o.pos.z, o.yaw, gd.range || 12, 0.85, gd.meter, this.lofty ? o.pos.y : 0);
    }
    const night = g.clock.hour >= 20 || g.clock.hour < 6;
    job.cameras.forEach((c, i) => {
      const live = !job.blind && (!c.night || night);
      c.cone.visible = live;
      if (!live) return;
      const yaw = c.yaw + Math.sin(job.t * 0.45 + i * 2) * c.sweep;
      const see = job.grace > 0 ? 0 : this.#sight(c.x, c.night ? 4.6 : 2.8, c.z, yaw, c.range, 0.4, p.pos, p.low ? 0.65 : 1.3);
      c.meter = see && wrong ? c.meter + dt * (0.45 + see) : Math.max(0, c.meter - dt * 0.4);
      // a moment to get out of the picture before anyone looks at the screen
      c.held = c.meter >= 1 ? (c.held || 0) + dt : 0;
      if (c.meter >= 1) c.meter = 1;
      if (c.held > 1.6) this.raise(c.night ? 'The searchlight has you' : 'A camera has you');
      most = Math.max(most, c.meter);
      this.#fan(c.cone, c.x, c.z, yaw, c.range, 0.4, c.meter);
    });
    for (const l of job.lasers) {
      const on = !job.dark && (job.t + l.phase) % l.period < l.period * l.share;
      l.mesh.visible = on;
      if (!on || job.alarm || p.dead) continue;
      const dx = l.x1 - l.x0, dz = l.z1 - l.z0;
      const t = clamp(((p.pos.x - l.x0) * dx + (p.pos.z - l.z0) * dz) / (dx * dx + dz * dz), 0, 1);
      if (Math.hypot(p.pos.x - l.x0 - dx * t, p.pos.z - l.z0 - dz * t) > 0.24) continue;
      // jump the low ones, duck the high ones
      if (l.y < 1 ? p.pos.y < 0.3 : !p.low && !p.rolling) this.raise('You broke a beam');
    }
    if (job.alarm && !job.alarm.came && (job.alarm.left -= dt) <= 0) {
      job.alarm.came = true;
      const { cx, cz } = job.room;
      for (const x of [-1, 0, 1]) this.#post({ kind: 'police', path: [[cx + x * 0.8, cz + 1.2], [cx + x * 3, cz + 6]] }, true);
      g.hud.toast(job.id === 'jail' ? 'Every officer on the shift is coming' : 'The police are in');
    }
    // nobody has set eyes on him for a while: back to the rounds, warier
    if (job.alarm) {
      job.quiet = job.guards.some((gd) => gd.sees) ? 0 : job.quiet + dt;
      if (job.quiet > 20) {
        job.alarm = null;
        for (const gd of job.guards) if (gd.state === 'alert') Object.assign(gd, { state: 'look', meter: 0.4, seen: { x: job.last.x, z: job.last.z }, timer: 8, jumpy: true, to: null });
        g.hud.toast('They have lost you');
      }
    }
    this.#arrest(dt);
    this.#tags();
    this.#task(dt);
    if (this.job !== job) return;       // what he was doing got him out
    this.#words(most);
    this.#hunted();
    if (this.lofty) this.#lamps(dt);
    if (this.lofty && (job.look = (job.look || 0) - dt) <= 0) { job.look = 1.5; this.#van(); }
    if (job.pending) { const run = job.pending; job.pending = null; run(); }
  }

  // a sudden sound on top of the steady one, 0 to 1
  din(level) { if (this.job) this.job.burst = Math.max(this.job.burst, level); }

  // how much noise he is making now, and how far that carries
  #listen(dt) {
    const g = this.game, p = g.player, job = this.job;
    const speed = Math.hypot(p.vel.x, p.vel.z);
    let n = 0;
    if (speed > 0.3 && p.grounded !== false) n = p.low ? 0.13 : speed > 4.5 ? 0.85 : speed > 2 ? 0.46 : 0.24;
    if (p.rolling) n = 0.55;
    if (p.land > 0.4) n = Math.max(n, 0.75);
    if (g.bodies.held && speed > 0.3) n = Math.max(n, g.bodies.held.mode === 'drag' ? 0.42 : 0.34);
    const footing = speed > 0.3 && job.room.loud?.length && this.#within(job.room.loud, p.pos) ? 1.6 : 1;
    n = Math.min(1, n * footing);
    job.burst = Math.max(0, job.burst - dt * 1.3);
    n = Math.max(n, job.burst);
    job.noise += (n - job.noise) * Math.min(1, dt * (n > job.noise ? 14 : 4));
    const level = job.noise;
    // rain covers a lot of it
    const reach = level > 0.3 ? level * 14 * (g.weather.force === 'rain' ? 0.75 : 1) : 0;

    const bars = this.noiseEl.children[1].children, mid = bars.length / 2;
    const colour = level > 0.66 ? '#ff453a' : level > 0.3 ? '#ffc53d' : '#46d17f';
    for (let i = 0; i < bars.length; i++) {
      const shape = 1 - Math.abs(i - mid + 0.5) / mid * 0.55;
      const wave = 0.6 + 0.4 * Math.abs(Math.sin(job.t * 13 + i * 1.7) * Math.sin(job.t * 7 - i * 0.9));
      bars[i].style.height = `${Math.round(2 + level * 30 * shape * wave)}px`;
      bars[i].style.background = colour;
    }
    const words = level < 0.08 ? 'silent' : reach === 0 ? 'quiet' : `heard at ${Math.round(reach)} m${footing > 1 ? ' · loud footing' : ''}`;
    const said = this.noiseEl.children[2];
    if (said.textContent !== words) said.textContent = words;
    return { level, reach };
  }

  // over each head: a question while he wonders, a countdown once he is sure
  #tags() {
    const g = this.game;
    for (const gd of this.job.guards) {
      const o = gd.ped, up = o.fighting && !o.ragdoll && !gd.held;
      const near = Math.hypot(o.pos.x - g.player.pos.x, o.pos.z - g.player.pos.z) < 34;
      // no markers over the arrest itself
      const want = !up || g.capture.active ? '' : gd.state === 'react' ? 'react' : !near ? '' : gd.state === 'alert' ? 'alert' : gd.meter > 0.12 ? 'look' : '';
      let show = !!want;
      if (show) {
        way.copy(o.pos);
        way.y += 2.12;
        way.project(g.camera);
        show = way.z < 1 && Math.abs(way.x) < 1.02 && Math.abs(way.y) < 1.02;
      }
      if (!show) { if (gd.mark) gd.mark.hidden = true; continue; }
      if (!gd.mark) { gd.mark = document.createElement('div'); this.marksEl.append(gd.mark); }
      gd.mark.hidden = false;
      gd.mark.className = want;
      gd.mark.textContent = want === 'look' ? '?' : '!';
      gd.mark.style.left = `${(way.x * 0.5 + 0.5) * 100}%`;
      gd.mark.style.top = `${(0.5 - way.y * 0.5) * 100}%`;
      gd.mark.style.setProperty('--fill', `${Math.round((want === 'react' ? gd.count / (gd.kind === 'welder' ? 2.8 : REACT) : want === 'look' ? gd.meter : 1) * 100)}%`);
    }
  }

  // the man with a name: a tag over him once he is known or close
  #hunted() {
    const g = this.game, job = this.job, foe = job.guards.find((gd) => gd.name);
    let show = false;
    if (foe && foe.ped.fighting && !foe.ped.ragdoll && !job.have[foe.keys]) {
      const far = foe.ped.pos.distanceTo(g.player.pos);
      if (far < (job.knows || job.story ? 60 : 14)) {
        way.copy(foe.ped.pos);
        way.y += 2.15;
        way.project(g.camera);
        if (way.z < 1 && Math.abs(way.x) < 1 && Math.abs(way.y) < 1) {
          show = true;
          this.foeEl.style.left = `${(way.x * 0.5 + 0.5) * 100}%`;
          this.foeEl.style.top = `${(0.5 - way.y * 0.5) * 100}%`;
          const words = `${foe.name.toUpperCase()}  ${Math.round(far)} m`;
          if (this.foeEl.textContent !== words) this.foeEl.textContent = words;
        }
      }
    }
    this.foeEl.hidden = !show;
  }

  // a timed thing: stand still until it is done
  #task(dt) {
    const g = this.game, p = g.player, job = this.job, task = job.task;
    if (!task) return;
    const mark = task.spot.gd;       // a man being robbed does not have to stay
    const gone = mark && (mark.state !== 'round' || mark.ped.pos.distanceTo(p.pos) > 1.9);
    const stop = gone || p.dead || p.health < task.health - 1 || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some((k) => g.keys.has(k));
    if (stop) { job.task = null; p.doing = null; return; }
    task.left -= dt;
    p.doing = task.spot.clip || 'work_mid';
    if (task.spot.noise && (task.beat = (task.beat || 0) - dt) <= 0) {
      task.beat = 1.4;
      this.noise(p.pos, task.spot.noise);
      g.sound.burst(0.2, 0.2, 2400, 600, 'bandpass');
    }
    if (task.left <= 0) {
      job.task = null;
      p.doing = null;
      this.#finish(task.spot);
    }
  }

  // ---- E ----

  #behind() {
    const p = this.game.player.pos;
    return this.job.guards.find((gd) => {
      const o = gd.ped;
      if (!o.fighting || o.ragdoll || gd.state === 'alert' || Math.hypot(o.pos.x - p.x, o.pos.z - p.z) > (gd.state === 'react' ? 2.1 : 1.6)) return false;
      // one who has just seen him can be floored from any side
      if (gd.state === 'react') return true;
      return gd.meter <= 0.6 && Math.abs(wrap(Math.atan2(p.x - o.pos.x, p.z - o.pos.z) - o.yaw)) > 1.8;
    });
  }

  // from behind it is the knife or a choke; face to face it is a fist to the jaw
  #way(gd, kind) {
    const p = this.game.player.pos, o = gd.ped;
    return gd.state === 'react' && Math.abs(wrap(Math.atan2(p.x - o.pos.x, p.z - o.pos.z) - o.yaw)) <= 1.8 ? 'front' : kind;
  }

  #near() {
    const p = this.game.player.pos;
    let best = null, gap = 1.35;
    for (const s of this.job.spots) {
      if (s.do === 'dump' && !this.game.bodies.carrying) continue;
      if (this.lofty && (Math.abs((s.y || 0) - p.y) > 1.5 || (s.when && !s.when(this)))) continue;
      const d = Math.hypot(p.x - s.x, p.z - s.z) - (s.do === 'dump' ? 0.9 : 0);
      if (d >= gap) continue;
      // not through the wall between one cell and the next
      if (this.lofty && d > 0.4 && ['escape', 'through', 'dig'].includes(s.do) && !this.#clear({ x: p.x, z: p.z, y: s.y || 0 }, s)) continue;
      gap = d; best = s;
    }
    return best;
  }

  #atExit() {
    const { exit } = this.job.room, p = this.game.player.pos;
    return !!exit && Math.hypot(p.x - exit.x, p.z - exit.z) < 1.2;
  }

  loud() { return WEAPONS[this.game.player.weapon].kind !== 'fists'; }
  get have() { return this.job?.have || {}; }
  get knife() { return !!this.job && this.job.id !== 'jail'; }

  use() {
    const g = this.game, job = this.job;
    if (!job || job.task || g.player.dead || g.takedown.active) return true;
    const behind = !g.bodies.held && this.#behind(), spot = this.#near();
    const down = this.#pockets();
    if (down) this.#key(down);
    else if (behind && this.#liftable(behind)) this.#act({ do: 'pick', gd: behind, time: 2, clip: 'crouch', label: 'Lifting the key off his belt' });
    else if (behind) this.#takedown(behind, this.#way(behind, 'grab'));
    else if (spot) this.#act(spot);
    else if (this.#atExit()) this.#exit();
    return true;
  }

  // the fast way with the knife: a click from behind. true if it was one
  quick() {
    const g = this.game;
    if (!this.knife || this.job.task || g.player.dead || g.takedown.active || g.bodies.held) return false;
    const behind = this.#behind();
    if (behind) this.#takedown(behind, this.#way(behind, 'quick'));
    return !!behind;
  }

  #takedown(gd, kind) {
    const g = this.game, job = this.job, o = gd.ped;
    gd.held = true;
    gd.meter = 0;
    gd.cone.visible = false;
    gd.state = 'round';
    gd.body = null;
    if (gd.mark) gd.mark.hidden = true;
    g.takedown.start(o, kind, this.knife, () => {
      gd.held = false;
      if (this.job !== job) return;
      if (gd.keys) {
        job.have[gd.keys] = true;
        g.hud.toast(`You took ${gd.hint} off ${gd.name || 'him'}`);
      }
    });
  }

  // whoever has the key, off his feet however he went down
  #pockets() {
    const job = this.job, g = this.game, p = g.player.pos;
    return job.guards.find((gd) => {
      const o = gd.ped;
      if (!gd.keys || job.have[gd.keys] || (o.fighting && !o.ragdoll && g.crowd.peds.includes(o))) return false;
      const at = o.ragdoll?.at || o.pos;
      return g.bodies.held?.ped === o || Math.hypot(at.x - p.x, at.z - p.z) < 1.9;
    });
  }

  // crouched at his back, and he none the wiser
  // only off a man who is staying put: nobody picks a belt that is walking away
  #liftable(gd) {
    const step = gd.routine?.[gd.i % gd.routine.length];
    const still = !step || Math.hypot(step.at[0] - gd.ped.pos.x, step.at[1] - gd.ped.pos.z) <= 0.35;
    return still && !!gd.keys && !this.job.have[gd.keys] && this.game.player.low && gd.state === 'round' && gd.meter < 0.35;
  }

  #key(gd) {
    const g = this.game;
    this.job.have[gd.keys] = true;
    g.hud.toast(`You took ${gd.hint} off ${gd.name || 'him'}`);
    g.sound.tone(1500, 0.05, 0.1, 2200);
  }

  #act(spot) {
    const g = this.game, job = this.job;
    if (spot.need && !job.have[spot.need]) { g.hud.toast(spot.need === 'card' ? 'It wants a keycard' : 'You do not have what it needs'); return; }
    let { time } = spot;
    if (spot.do === 'case') time = this.loud() ? 0.6 : job.bought('cutter') ? 3 : 6;
    if (!time) { this.#finish(spot); return; }
    job.task = { spot: { ...spot, source: spot, sly: spot.do === 'open' && job.id === 'jail' }, left: time, all: time, health: g.player.health };
    g.keys.clear();
  }

  #finish(spot) {
    const g = this.game, p = g.player, job = this.job, room = job.room;
    const source = spot.source || spot;
    const gone = () => {
      job.spots.splice(job.spots.indexOf(source), 1);
      if (spot.piece != null) room.pieces[spot.piece].visible = false;
    };
    switch (spot.do) {
      case 'arm': {
        const i = WEAPONS.findIndex((w) => w.id === spot.weapon);
        job.arms?.add(spot.weapon);
        job.props.find((q) => q.spot === source)?.prop.removeFromParent();
        gone();
        p.select(i);
        g.hud.toast(`${WEAPONS[i].name}: yours. Hold Tab to choose`);
        g.sound.tone(520, 0.08, 0.1, 340);
        break;
      }
      case 'board':
      job.knows = true;
        g.hud.toast('A. KESSLER, night manager, yellow vest. NIGHT OFFICE: south side, past security. Smokes out the back');
        g.sound.ping();
        break;
      case 'pick': this.#key(spot.gd); break;
      case 'dump': {
        // and the key is not to go in the skip with him
        const held = job.guards.find((gd) => gd.ped === g.bodies.held?.ped);
        if (held?.keys && !job.have[held.keys]) this.#key(held);
        g.bodies.dump(spot);
        break;
      }
      case 'take':
        job.have[spot.key] = true;
        g.hud.toast({ card: 'You have the keycard', spoon: 'A spoon, up your sleeve', sack: 'A laundry sack', rope: 'Four sheets, knotted. It will hold' }[spot.key] || 'You have the bolt cutters');
        gone();
        break;
      case 'cameras': job.blind = true; g.hud.toast('Cameras off'); gone(); break;
      case 'fuse': job.dark = true; g.hud.toast('The beams are dead'); gone(); break;
      case 'open': {
        const door = room.doors.find((d) => d.id === spot.door);
        if (!door || !room.pieces[door.piece].visible) { gone(); break; }
        room.pieces[door.piece].visible = false;
        g.world.dropWalls(`op-${door.id}`);
        this.#link();
        g.sound.tone(180, 0.2, 0.4, 90);
        gone();
        job.spots = job.spots.filter((q) => q.door !== spot.door);
        if (spot.door.startsWith('cut') && !job.spots.some((q) => q.door?.startsWith('cut'))) job.have.fence = true;
        break;
      }
      case 'case':
        if (this.loud()) {
          this.noise(p.pos, 14);
          g.sound.burst(0.7, 0.35, 8000, 2000, 'highpass');
          if (!job.blind) this.raise('The case was alarmed');
        }
        // fall through: the jewels are his either way
      case 'loot':
        if (job.story && !spot.extra) { job.took = true; gone(); job.story.took(); break; }
        job.bag += spot.worth;
        if (spot.extra) (job.extra ||= new Set()).add(spot.extra);
        if (spot.noise) this.noise(p.pos, spot.noise);
        g.sound.cash();
        g.hud.toast(`${spot.words ? `${spot.words}. ` : ''}In the bag: ${money(job.bag)}`);
        gone();
        break;
      case 'sleep': this.#serve(1); if (this.sentence) { g.clock.skip(((31 - g.clock.hour) % 24 || 24) * 60); g.hud.toast(`Morning.  ${this.sentence.days} to go`); } break;
      case 'laundry': g.earn(12, 'Laundry shift'); g.clock.skip(240); this.#serve(0.5); break;
      case 'lift': g.town.life.fitness = Math.min(1, (g.town.life.fitness || 0) + 0.05); g.clock.skip(60); g.hud.toast('Stronger'); break;
      case 'bail': this.bail(); break;
      case 'dig': {
        const t = this.sentence;
        t.dug += spot.time;
        g.sound.burst(0.12, 0.2, 1800, 500, 'bandpass');
        if (t.dug < spot.all) { g.hud.toast(`Mortar down the pan.  ${Math.round(t.dug / spot.all * 100)}% loose`); g.keep(); break; }
        job.have.dug = true;
        g.hud.toast('The grille comes away in your hands');
        gone();
        break;
      }
      case 'climb': job.have.hatch = true;
      // fall through: either way he comes out somewhere else
      case 'through': p.pos.set(spot.to[0], spot.to[2], spot.to[1]); p.vel.set(0, 0, 0); break;
      case 'talk': {
        const t = this.sentence, more = room.ways[t.known];
        gone();
        if (!more) { g.hud.toast(pick(['“You know everything I know.”', '“Keep your head down and do your time.”', '“Not in front of him.”'])); break; }
        t.known++;
        g.hud.toast(`“${ROUTES[more].name}. ${ROUTES[more].steps[0][1]}, that’s where you start.”`);
        g.sound.ping();
        break;
      }
      case 'uniform':
        job.have.uniform = true;
        g.disguise.wear(OUTFITS.findIndex((o) => o.id === 'officer'));
        g.hud.toast('Walk, do not run, and do not let them look you in the face');
        gone();
        break;
      case 'heal': p.health = 100; g.clock.skip(45); g.hud.toast('Patched up'); break;
      case 'escape': this.#escape(spot); break;
    }
  }

  #serve(days) {
    this.sentence.days -= days;
    if (this.sentence.days <= 0) this.#release('Time served');
    else this.game.keep();
  }

  #release(words) {
    const g = this.game;
    this.sentence = null;
    g.town.leave();
    g.hud.banner('RELEASED', words, '#4ade80', 4);
    g.keep();
  }

  #escape(spot) {
    const g = this.game;
    this.sentence = null;
    g.town.leave();
    // some way off from where they took him, with the alarm just going up
    const s = this.kerb(170);
    g.player.pos.set(s.x, g.world.floorAt(s.x, s.z), s.z);
    g.crowd.fill(g.player.at, 6, 999);
    g.police.report({ kind: 'escape', id: ++g.police.event, at: g.player.at.clone(), seen: g.police.describe(8), police: false });
    g.hud.banner('OUT', `${spot?.from || 'You are out'}. They know by now`, '#f87171', 5);
    g.sound.win();
    g.keep();
  }

  // out of a heist's door with whatever is in the bag
  #exit() {
    const g = this.game, job = this.job, heist = job.heist;
    const away = () => (job.room.field ? this.#end(job) : g.town.leave());
    if (job.story) {
      if (!job.took) { g.hud.toast('Not without the box'); return; }
      away();
      // what he helped himself to on the side stays in his pocket
      job.story.kept = job.bag;
      job.story.left();
      return;
    }
    const loud = !!job.alarm || job.shots;
    if (job.bag > 0 || loud) {
      this.done[heist.id] = g.clock.day;
      for (const prep of heist.preps) delete this.prep[`${heist.id}.${prep.id}`];
    }
    away();
    if (job.bag > 0) {
      const total = Math.round(job.bag * (loud ? 1 : 1.25));
      g.earn(total, loud ? `${heist.name}: got away` : `${heist.name}: clean job`);
      g.hud.banner(money(total), loud ? 'Got away with it' : 'Nobody saw a thing: a quarter extra', '#4ade80', 5);
      g.sound.win();
    }
    if (loud) {
      const kinds = heist.id === 'shipyard' ? ['shots'] : ['robbery', 'armed'];
      for (const kind of kinds) g.police.report({ kind, id: ++g.police.event, at: g.player.at.clone(), seen: g.police.describe(8), police: true });
    }
    g.keep();
  }

  // ---- what is on the screen ----

  #words(most) {
    const g = this.game, job = this.job;
    const busy = job.task || g.takedown.active;
    const behind = !busy && !g.bodies.held && this.#behind(), spot = !busy && this.#near();
    const down = !busy && this.#pockets();
    let prompt = '';
    if (job.task) prompt = `${typeof job.task.spot.label === 'function' ? job.task.spot.label(this) : job.task.spot.label}…  ${Math.round((1 - job.task.left / job.task.all) * 100)}%   (move to stop)`;
    else if (down) prompt = `E   Take ${down.hint} off ${down.name || 'him'}${g.bodies.held ? '' : '      G   Carry him'}`;
    else if (behind && this.#liftable(behind)) prompt = 'E   Lift the key off his belt      Click   Knock him out';
    else if (behind) prompt = this.#way(behind, '') === 'front' ? 'E   Knock him out' : this.knife ? 'E   Cover his mouth (silent)      Click   Quick strike (fast, heard)' : 'E   Choke him out';
    else if (spot) prompt = `E   ${typeof spot.label === 'function' ? spot.label(this) : spot.label}`;
    else if (this.#atExit()) prompt = job.story ? (job.took ? 'E   Get out' : '') : job.bag ? `E   Get out with ${money(job.bag)}` : 'E   Leave';
    if (!prompt && !busy) prompt = g.bodies.hint();
    g.hud.prompt(prompt);
    let text = NAMES[job.id] || this.sentence?.name || '';
    if (job.id === 'jail' && this.sentence) text += `   ·   ${Math.ceil(this.sentence.days)} day${this.sentence.days <= 1 ? '' : 's'} left   ·   bail ${money(this.sentence.bail)}`;
    else if (!job.story || job.bag) text += `   ·   bag ${money(job.bag)}`;
    this.#list();
    const carried = Object.keys(job.have).map((k) => ({ card: 'keycard', gate: 'gate keys', cutters: 'bolt cutters', key: 'store key', fuse: 'fuse map', uniform: 'an officer’s uniform' }[k] ?? k)).filter((w) => !['dug', 'fence', 'hatch'].includes(w));
    if (carried.length) text += `   ·   ${carried.join(', ')}`;
    if (job.alarm) text += job.alarm.came ? '   ·   ALARM: break line of sight' : `   ·   ALARM: police in ${Math.ceil(job.alarm.left)} s`;
    const [line, meter] = this.el.children;
    if (line.textContent !== text) line.textContent = text;
    meter.style.visibility = most > 0.02 ? 'visible' : 'hidden';
    meter.dataset.words = job.guards.some((gd) => gd.state === 'react') ? 'STOP HIM' : most > 0.66 ? 'SEEN' : 'SUSPICIOUS';
    meter.firstChild.style.width = `${Math.round(most * 100)}%`;
    meter.firstChild.style.background = most > 0.66 ? '#ff3b30' : '#ffc53d';
  }

  // the night's work, ticked off
  #list() {
    const job = this.job, el = this.listEl;
    el.hidden = job.id !== 'shipyard' && !this.lofty;
    if (el.hidden) return;
    if (this.lofty) { const words = this.sentence ? plans(this.sentence, job) : ''; if (el.textContent !== words) el.textContent = words; return; }
    const done = (spot) => !job.spots.some(spot);
    const lines = [
      [job.have.key, 'Kessler’s key'],
      [done((s) => s.door === 'cage'), 'Bonded store open'],
      [done((s) => s.main), job.story ? 'Crane’s box' : 'Lockbox'],
      [job.blind, 'Cameras off', 'if you like'],
      [job.extra?.has('payroll'), 'Payroll safe, night office', '$3,500'],
      [job.extra?.has('cargo'), 'Sealed box, end of Pier 2', '$4,500'],
    ];
    const words = lines.map(([ok, what, note]) => `${ok ? '✔' : '○'}  ${what}${note && !ok ? `  · ${note}` : ''}`).join('\n');
    if (el.textContent !== words) el.textContent = words;
  }

  // the camera stays under whatever roof he is under
  contain(camera) {
    const job = this.job;
    if (!job) return;
    if (this.lofty) {
      const p = this.game.player.pos, c = camera.position, over = ([x0, z0, x1, z1], q, m = 0) => q.x > x0 - m && q.x < x1 + m && q.z > z0 - m && q.z < z1 + m;
      for (const lid of job.room.lids) if (over(lid, p) && p.y < lid[4] - 1 && p.y > lid[5] - 0.6) c.y = Math.min(c.y, lid[4] - 0.22);
      for (const f of job.room.floors) if (over(f, c, 0.1)) { if (p.y > f[4] - 0.4) c.y = Math.max(c.y, f[4] + 0.2); else if (p.y < f[4] - 1) c.y = Math.min(c.y, f[4] - 0.36); }
      return;
    }
    if (job.room.ceiling || this.#within(job.room.roofs, this.game.player.pos)) camera.position.y = Math.min(camera.position.y, CEILING - 0.2);
    // and under the hull
    if (job.room.low?.length && this.#within(job.room.low, this.game.player.pos)) camera.position.y = Math.min(camera.position.y, 2.05);
  }
}

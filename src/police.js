// The law runs on what people saw. A crime reaches the police only if someone
// lives to phone it in (or an alarm or a camera does), and they know only what
// that report told them: a face, a jacket, a car, a gun.
//
//   reported  hollow stars: units are coming to the scene to look for him
//   chase     solid: an officer has recognised him and can see him
//   search    flashing: lost him, combing the streets round where he was
//   then the scene stays hot for a while, and remembers the description
import { settings } from './settings.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, pick, wrap } from './util.js';
import { ROLES } from './people.js';
import { FLEET, MODELS } from './cargen/models.js';
import { OUTFITS } from './disguise.js';

export const TOP = 6;
const CARS = [0, 1, 2, 3, 4, 5, 6];
const OFFICERS = [0, 2, 3, 4, 5, 6, 7];

// `stars` it is worth, `add` on top if he was already wanted, `hear` how far
// off it can be heard by someone who sees nothing
// `stars` it is worth on its own, never past three; `heat` it adds towards the
// stars above that, which only a long spree builds
const CRIMES = {
  brandish: { stars: 1, heat: 0.3, words: 'a man waving a weapon' },
  insult: { stars: 1, heat: 0.3, words: 'a man abusing an officer' },
  trespass: { stars: 1, heat: 0.3, words: 'a stranger who will not leave' },
  loot: { stars: 1, heat: 0.5, words: 'someone going through a body' },
  assault: { stars: 1, heat: 0.8, words: 'an assault' },
  hitrun: { stars: 1, heat: 1, words: 'a hit and run' },
  theft: { stars: 1, heat: 0.8, words: 'a car being stolen' },
  carjack: { stars: 2, heat: 2, words: 'a carjacking' },
  armed: { stars: 2, heat: 2, words: 'an attack with a weapon' },
  robbery: { stars: 2, heat: 3, words: 'a robbery' },
  shots: { stars: 2, heat: 1.5, hear: 60, words: 'shots fired' },
  manslaughter: { stars: 2, heat: 3, words: 'someone run down and killed' },
  killing: { stars: 2, heat: 4, words: 'a killing' },
  explosion: { stars: 3, heat: 5, hear: 110, words: 'an explosion' },
  cop: { stars: 2, heat: 4, words: 'an officer attacked' },
  copkill: { stars: 3, heat: 10, words: 'an officer down' },
  copcar: { stars: 2, heat: 4, words: 'a patrol car taken' },
  escape: { stars: 3, heat: 10, words: 'a prisoner on the run' },
  reckless: { stars: 1, heat: 0.6, words: 'a car being driven like a maniac' },
};
// the heat it takes to hold each number of stars
const LADDER = [0, 0, 6, 16, 45, 100, 180];

const eye = new THREE.Vector3(), way = new THREE.Vector3();
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// near enough what a witness would call a colour
function colourName(hex) {
  const c = new THREE.Color(hex), hsl = c.getHSL({}, THREE.SRGBColorSpace);
  if (hsl.l < 0.13) return 'black';
  if (hsl.l > 0.8) return 'white';
  if (hsl.s < 0.16) return hsl.l > 0.55 ? 'silver' : 'grey';
  const h = hsl.h * 360;
  return h < 14 || h > 340 ? 'red' : h < 42 ? 'orange' : h < 68 ? 'yellow' : h < 165 ? 'green' : h < 255 ? 'blue' : h < 290 ? 'purple' : 'pink';
}

export function carWords(car) {
  const model = MODELS[FLEET[car.kind]?.model || car.kind];
  const paint = car.rig?.config?.paint_color;
  return `${paint != null ? `${colourName(paint)} ` : ''}${model?.class || 'car'}`;
}

export class Police {
  constructor(game) {
    this.game = game;
    this.cars = [];
    this.officers = [];
    this.leaving = [];       // units stood down, gone once out of sight
    this.calls = [];         // witnesses on the phone
    this.alarms = [];        // alarms and cameras, a few seconds behind
    this.areas = [];         // scenes still hot
    this.cameras = null;
    this.air = null;         // the helicopter
    this.clock = 0;
    this.event = 0;
    this.#reset();
  }

  headlines = [];          // what the news has to report

  #reset() {
    this.level = 0;
    this.heat = 0;
    this.rap = {};           // how many times he did what, for the charge sheet
    this.state = 'none';
    this.file = null;        // what has been reported
    this.known = new THREE.Vector3();
    this.unseen = 0;
    this.notice = 0;         // how close an officer is to being sure it is him
    this.contact = false;
    this.timer = 0;
    this.wait = 0;
    this.hold = 0;
    this.look = 0;
    this.quiet = 0;          // so one burst of fire is one crime
    this.radius = 30;
    this.counted = new Set();
  }

  // ---- what he looks like now ----

  get armed() {
    const p = this.game.player;
    return !p.car && p.weapon !== 0;
  }

  // the parts of him a witness can take in from `d` metres off
  describe(d = 0) {
    const g = this.game, p = g.player, who = g.disguise;
    const seen = { face: null, outfit: null, car: null, weapon: false, cctv: false };
    if (d < 17 && !who.masked && (!p.car || d < 10)) seen.face = who.haircut;
    if (d < 32) seen.outfit = who.outfit;
    if (p.car) seen.car = { kind: p.car.kind, paint: p.car.rig.config.paint_color, words: carWords(p.car) };
    seen.weapon = this.armed;
    return seen;
  }

  // how much he, as he is this moment, answers to a description
  matches(file) {
    if (!file) return 0;
    const g = this.game, p = g.player, who = g.disguise;
    const inCar = !!p.car;
    let score = 0;
    if (file.face != null && !who.masked) score += (file.face === who.haircut ? 1 : 0.3) * (inCar ? 0.5 : 1);
    if (file.outfit === who.outfit) score += inCar ? 0.3 : 0.75;
    if (file.car && inCar && p.car.kind === file.car.kind && p.car.rig.config.paint_color === file.car.paint) score += 1.1;
    if (this.armed && (file.weapon || score > 0)) score += 0.8;
    // nothing to go on but the noise: a man with a gun out near it will do
    if (!score && this.armed && file.face == null && file.outfit == null && !file.car) score = 0.7;
    return score;
  }

  // the pieces of the file, and whether each still fits him
  clues() {
    const f = this.file;
    if (!f) return [];
    const g = this.game, who = g.disguise, car = g.player.car, out = [];
    if (f.face != null) out.push({ words: 'FACE', fits: !who.masked && f.face === who.haircut });
    if (f.outfit != null) out.push({ words: OUTFITS[f.outfit].words.toUpperCase(), fits: f.outfit === who.outfit });
    if (f.car) out.push({ words: f.car.words.toUpperCase(), fits: !!car && car.kind === f.car.kind && car.rig.config.paint_color === f.car.paint });
    if (f.weapon) out.push({ words: 'ARMED', fits: this.armed });
    if (f.cctv) out.push({ words: 'ON CAMERA', fits: true });
    return out;
  }

  // ---- crimes and who saw them ----

  offence(kind, { at = null, victim = null } = {}) {
    const g = this.game, spec = CRIMES[kind], p = g.player;
    if (!spec || p.dead) return;
    // stopping a thief is not an assault
    if (victim?.outlaw && kind === 'assault') return;
    if (g.run) { g.run.crime(kind); return; }
    if (g.story?.fighting || (g.jobs.job?.id === 'crew' && kind === 'shots')) return;
    const where = (at || p.at).clone();
    const id = ++this.event;
    // an officer who sees it needs no phone
    if (victim?.cop && victim.alive && !victim.health.down || this.#policeSee(where, spec)) {
      this.report({ kind, id, at: p.at.clone(), seen: this.describe(8), police: true });
      return;
    }
    let someone = false;
    for (const call of this.calls) {
      // already on the line: they add what they have just seen
      if (call.ped && this.#witnessed(call.ped, where, spec, victim)) {
        someone = true;
        if (spec.stars > CRIMES[call.kind].stars) { call.kind = kind; call.id = id; }
        this.#gather(call, this.#witnessed(call.ped, where, spec, victim), where);
      }
    }
    const room = 3 - this.calls.length;
    if (room > 0) {
      const found = [];
      for (const ped of g.crowd.peds) {
        if (ped.cop || this.calls.some((c) => c.ped === ped)) continue;
        const how = this.#witnessed(ped, where, spec, victim);
        if (how) found.push({ ped, how, d: flat(ped.pos, p.at) - (ped === victim ? 100 : 0) });
      }
      found.sort((a, b) => a.d - b.d);
      for (const f of found.slice(0, Math.min(room, someone ? 1 : 2))) { this.#call(f.ped, kind, id, f.how, where); someone = true; }
    }
    if (!someone && !this.calls.length) {
      // nobody on foot: now and then a driver going by is the one who rings
      const car = g.fleet.cars.find((c) => c.type === 'traffic' && flat(c.pos, p.at) < 26 && this.sees(c.pos, p.at));
      if (car && Math.random() < 0.3) {
        this.calls.push({ ped: null, car, kind, id, seen: this.describe(flat(car.pos, p.at) + 8), at: where, t: 0, delay: 0, need: 7, spoke: 0 });
        someone = true;
      }
    }
    if (this.#filmed(where, kind, id)) someone = true;
    if (!someone && (kind === 'killing' || kind === 'manslaughter') && !this.level) g.hud.toast('No witnesses');
  }

  // an alarm, a tracker or a neighbour: it cannot be talked out of it
  alarm(kind, { at = null, delay = 5, seen = null, words = '' } = {}) {
    const p = this.game.player;
    this.alarms.push({ kind, id: ++this.event, at: (at || p.at).clone(), left: delay, seen: seen || { face: null, outfit: null, car: null, weapon: false, cctv: false } });
    if (words) this.game.hud.toast(words);
  }

  // did this person see it, or only hear it?
  #witnessed(ped, where, spec, victim) {
    if (!ped.alive || ped.hostile || ped.held || ped.health.down || ped.health.outCold > 0) return null;
    if (ped === victim) return 'sight';
    if (ped.ragdoll) return null;
    const p = this.game.player;
    const d = flat(ped.pos, p.at);
    const hour = this.game.clock.hour, dark = hour < 6 || hour > 20;
    if (d < (dark ? 24 : 38) && !this.game.town.room) {
      const facing = (Math.sin(ped.yaw) * (p.at.x - ped.pos.x) + Math.cos(ped.yaw) * (p.at.z - ped.pos.z)) / (d || 1);
      if ((facing > -0.15 || d < 7) && this.sees(ped.pos, p.at)) return 'sight';
    }
    return spec.hear && flat(ped.pos, where) < spec.hear ? 'sound' : null;
  }

  #gather(call, how, where) {
    const seen = how === 'sight' ? this.describe(call.ped ? flat(call.ped.pos, this.game.player.at) : 20) : null;
    for (const key of ['face', 'outfit', 'car']) if (seen?.[key] != null) call.seen[key] = seen[key];
    if (seen?.weapon) call.seen.weapon = true;
    call.at = where;
  }

  #call(ped, kind, id, how, where) {
    const call = {
      ped, car: null, kind, id, at: where, t: 0, spoke: 0, kept: ped.keep,
      seen: how === 'sight' ? this.describe(flat(ped.pos, this.game.player.at)) : { face: null, outfit: null, car: null, weapon: false, cctv: false },
      delay: 0.8 + Math.random() * 1.2, need: how === 'sight' ? 4.5 + Math.random() * 2.5 : 3.5,
      phone: null,
    };
    ped.keep = true;
    ped.chat = ped.act = ped.post = null;
    ped.brain = call.brain = (o, dt) => this.#phone(call, o, dt);
    this.calls.push(call);
  }

  // back away until it feels safe, then get the phone out and talk
  #phone(call, ped, dt) {
    const p = this.game.player;
    if (call.gone) { ped.brain = null; ped.state = 'flee'; ped.timer = 8; ped.threat.copy(p.at); return; }
    call.t += dt;
    const d = flat(ped.pos, p.at);
    const running = call.t < call.delay || d < 6.5 || (d < 12 && call.spoke === 0 && call.t < 5);
    ped.state = 'walk';
    if (running) {
      const dx = ped.pos.x - p.at.x, dz = ped.pos.z - p.at.z, len = Math.hypot(dx, dz) || 1;
      ped.walkTo(ped.pos.x + dx / len * 4, ped.pos.z + dz / len * 4, call.t < 0.5 ? 0 : 4, dt, this.game.world);
      if (call.phone) call.phone.visible = false;
      return;
    }
    ped.yaw += wrap(Math.atan2(p.at.x - ped.pos.x, p.at.z - ped.pos.z) - ped.yaw) * Math.min(1, dt * 6);
    ped.walkTo(ped.pos.x, ped.pos.z, 0, dt, this.game.world);
    ped.person.play('phone', 0.35);
    call.spoke += dt;
    this.#handset(call);
  }

  // the telephone itself, in the right hand
  #handset(call) {
    if (!call.phone) {
      const hand = call.ped.person.bones.R_Hand;
      if (!hand) return;
      this.slab ||= new THREE.BoxGeometry(0.072, 0.15, 0.012);
      this.screen ||= new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.25, metalness: 0.4 });
      call.phone = new THREE.Mesh(this.slab, this.screen);
      hand.updateWorldMatrix(true, false);
      const size = hand.getWorldScale(way).x || 1;
      call.phone.scale.setScalar(1 / size);
      call.phone.position.set(0.085, 0.015, -0.025).divideScalar(size);
      call.phone.rotation.z = Math.PI / 2;
      hand.add(call.phone);
    }
    call.phone.visible = true;
  }

  #hangUp(call) {
    call.gone = true;
    call.phone?.removeFromParent();
    const i = this.calls.indexOf(call);
    if (i >= 0) this.calls.splice(i, 1);
    const ped = call.ped;
    if (!ped) return;
    ped.keep = call.kept;
    if (ped.brain === call.brain) { ped.brain = null; ped.state = ped.state === 'walk' ? 'flee' : ped.state; ped.timer = 7; ped.threat.copy(this.game.player.at); }
  }

  // the calls in progress: silenced, threatened, or finally put through
  #lines(dt) {
    const g = this.game;
    for (const call of [...this.calls]) {
      const ped = call.ped;
      if (ped) {
        if (!g.crowd.peds.includes(ped)) { this.#hangUp(call); continue; }
        if (!ped.alive || ped.health.down || ped.health.outCold > 0) { this.#hangUp(call); g.hud.toast('That call never got through'); continue; }
        if (ped.held || g.holdup.aimed === ped) { this.#hangUp(call); g.hud.toast('“All right! I didn’t see a thing!”'); continue; }
        // something else took hold of them
        if (ped.brain !== call.brain) ped.brain = call.brain;
      } else {
        call.spoke += dt;
      }
      // a jammer in his pocket eats the first call to get that far
      if (call.spoke >= call.need && ped && g.town.life.jammers > 0) {
        const left = --g.town.life.jammers;
        this.#hangUp(call);
        g.hud.toast(`The call drops. ${left || 'No'} jammer${left === 1 ? '' : 's'} left`);
        continue;
      }
      if (call.spoke >= call.need) {
        this.report(call);
        this.#hangUp(call);
      }
    }
    for (let i = this.alarms.length - 1; i >= 0; i--) {
      const a = this.alarms[i];
      if ((a.left -= dt) > 0) continue;
      this.alarms.splice(i, 1);
      this.report(a);
    }
  }

  // a report reaches the desk
  report({ kind, id, at, seen, police = false }) {
    // the setting that leaves him alone: the story's own chase still happens
    if (!settings.values.police && !this.game.story.inPrologue) return;
    const g = this.game, spec = CRIMES[kind];
    const fresh = this.state === 'none';
    const news = !this.counted.has(id);
    this.file ||= { face: null, outfit: null, car: null, weapon: false, cctv: false };
    for (const key of ['face', 'outfit', 'car']) if (seen[key] != null) this.file[key] = seen[key];
    this.file.weapon ||= seen.weapon;
    this.file.cctv ||= seen.cctv;
    // three people ringing about one thing is still one thing
    if (!this.counted.has(id)) {
      this.counted.add(id);
      const who = [this.file.outfit != null ? OUTFITS[this.file.outfit].words : '', this.file.car?.words || ''].filter(Boolean).join(', ');
      this.headlines.unshift({ words: spec.words[0].toUpperCase() + spec.words.slice(1), where: g.streets?.at(at.x, at.z) || '', at: g.clock.text(), about: who });
      this.headlines.length = Math.min(this.headlines.length, 8);
      this.heat += spec.heat;
      this.rap[kind] = (this.rap[kind] || 0) + 1;
      let earned = 1;
      while (earned < TOP && this.heat >= LADDER[earned + 1]) earned++;
      this.level = clamp(Math.max(spec.stars, earned, this.level), 1, TOP);
    }
    if (police) {
      if (this.state !== 'chase') this.game.hud.toast('“Police! Don’t move!”');
      this.state = 'chase';
      this.known.copy(g.player.at);
      this.unseen = 0;
      if (fresh) this.wait = 1.5;
      return;
    }
    const about = [this.file.outfit != null ? OUTFITS[this.file.outfit].words : '', this.file.car?.words || ''].filter(Boolean).join(', ');
    if (news) {
      g.hud.toast(`911: ${spec.words}${about ? ` — ${about}` : ''}`);
      g.sound.tone(880, 0.12, 0.06, 660);
    }
    if (this.state === 'chase') return;
    if (fresh) this.wait = 2.5;
    this.state = 'reported';
    this.known.copy(at);
    this.timer = 0;
    this.radius = 28 + this.level * 7;
  }

  // ---- cameras over some of the shop doors ----

  #fit() {
    const { town, scene, world } = this.game;
    const doors = town.doors.filter((d) => d.place).filter((_, i) => i % 7 === 1);
    const bits = [
      new THREE.BoxGeometry(0.04, 0.04, 0.22).translate(0, 0.07, 0.08),
      new THREE.BoxGeometry(0.11, 0.1, 0.22).translate(0, 0, 0.22),
      new THREE.CylinderGeometry(0.036, 0.036, 0.04, 10).rotateX(Math.PI / 2).translate(0, 0, 0.34),
    ];
    const mesh = new THREE.InstancedMesh(mergeGeometries(bits), new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.45, metalness: 0.5 }), Math.max(1, doors.length));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    this.cameras = doors.map((d, i) => {
      const back = (d.out ?? 0.7) - 0.02;
      const at = new THREE.Vector3(d.x - d.nx * back, world.heightAt(d.x, d.z) + 4.1, d.z - d.nz * back);
      q.setFromEuler(new THREE.Euler(0.35, Math.atan2(d.nx, d.nz), 0, 'YXZ'));
      mesh.setMatrixAt(i, m.compose(at, q, one));
      return { at, nx: d.nx, nz: d.nz, broken: false, mesh, i };
    });
    mesh.count = doors.length;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }

  #filmed(where, kind, id) {
    const p = this.game.player;
    if (!this.cameras || this.game.town.room) return false;
    const cam = this.cameras.find((c) => {
      const dx = p.at.x - c.at.x, dz = p.at.z - c.at.z, d = Math.hypot(dx, dz);
      return !c.broken && d < 20 && (dx * c.nx + dz * c.nz) / (d || 1) > 0.25 && this.sees({ x: c.at.x + c.nx * 0.4, y: c.at.y - 2.65, z: c.at.z + c.nz * 0.4 }, p.at);
    });
    if (!cam) return false;
    const seen = this.describe(12);
    seen.cctv = true;
    this.alarms.push({ kind, id, at: where.clone(), left: 14, seen });
    return true;
  }

  // a shot that passes through a camera puts it out
  shot(from, dir, reach) {
    for (const c of this.cameras || []) {
      if (c.broken) continue;
      way.copy(c.at).addScaledVector(eye.set(c.nx, 0, c.nz), 0.22).sub(from);
      const t = way.dot(dir);
      if (t < 0 || t > reach + 0.3 || way.lengthSq() - t * t > 0.06) continue;
      c.broken = true;
      c.mesh.setMatrixAt(c.i, new THREE.Matrix4().makeScale(0, 0, 0));
      c.mesh.instanceMatrix.needsUpdate = true;
      this.game.fx.sparks(c.at.x + c.nx * 0.25, c.at.y, c.at.z + c.nz * 0.25, 12);
      // and takes what it had not yet sent with it
      this.alarms = this.alarms.filter((a) => !a.seen.cctv);
    }
  }

  // ---- standing down ----

  // everything forgotten: after an arrest, a hospital bed or the story
  clear() {
    for (const call of [...this.calls]) this.#hangUp(call);
    for (const car of [...this.cars, ...this.leaving.filter((u) => u.car).map((u) => u.car)]) this.game.fleet.remove(car);
    for (const o of [...this.officers, ...this.leaving.filter((u) => u.ped).map((u) => u.ped)]) this.game.crowd.remove(o);
    this.cars = [];
    this.officers = [];
    this.leaving = [];
    this.alarms = [];
    this.areas = [];
    if (this.air) this.air.visible = false;
    this.#reset();
    this.game.sound.wail(0);
  }

  // the trail has gone cold: the scene stays hot and keeps the description
  #cool(escaped) {
    const g = this.game, level = this.level;
    this.areas.push({ x: this.known.x, z: this.known.z, radius: this.radius + 12, level, file: this.file, left: 50 + level * 30, all: 50 + level * 30, chatter: 0 });
    if (this.areas.length > 3) this.areas.shift();
    if (escaped) g.earn(level * 150, `Escaped ${'★'.repeat(level)}`);
    else g.hud.toast('The search has been called off');
    g.hud.toast('The area is still hot');
    for (const car of this.cars) {
      const flee = car.pos.clone().sub(g.player.at).setY(0).normalize().multiplyScalar(160).add(car.pos);
      car.ai = this.#driver(car, flee);
      this.leaving.push({ car, left: 30 });
    }
    for (const o of this.officers) {
      o.brain = null;
      o.after = null;
      o.keep = false;
      this.leaving.push({ ped: o, left: 40 });
    }
    this.cars = [];
    this.officers = [];
    this.#reset();
  }

  drop(car) {
    const i = this.cars.indexOf(car);
    if (i >= 0) this.cars.splice(i, 1);
    this.leaving = this.leaving.filter((u) => u.car !== car);
  }

  sees(from, target) {
    if (this.game.player.away === target) return false;
    eye.set(from.x, from.y + 1.6, from.z);
    way.set(target.x - eye.x, target.y + 1.2 - eye.y, target.z - eye.z);
    const d = way.length();
    way.divideScalar(d || 1);
    return this.game.world.rayWalls(eye, way, d) >= d - 0.5;
  }

  // ---- who can see him ----

  // is there a police officer in a position to see this, right now
  #policeSee(where, spec) {
    const g = this.game, p = g.player;
    if (g.town.room) return false;
    for (const ped of g.crowd.peds) {
      if (!ped.cop || !ped.alive || ped.health.down || ped.health.outCold > 0 || ped.ragdoll) continue;
      const d = flat(ped.pos, p.at);
      if (spec.hear && d < spec.hear * 0.5 && flat(ped.pos, where) < spec.hear * 0.5) return true;
      if (d > 34) continue;
      const facing = (Math.sin(ped.yaw) * (p.at.x - ped.pos.x) + Math.cos(ped.yaw) * (p.at.z - ped.pos.z)) / (d || 1);
      if ((facing > 0 || d < 7) && this.sees(ped.pos, p.at)) return true;
    }
    return [...this.cars, ...g.fleet.cars.filter((c) => c.type === 'traffic' && (c.kind === 'police' || c.kind === 'patrol'))]
      .some((c) => flat(c.pos, p.at) < 34 && this.sees(c.pos, p.at));
  }

  // the nearest officer, car or helicopter with him in view: distance, or null
  #spotted() {
    const g = this.game, p = g.player, at = p.at;
    if (g.town.room || p.away) return null;
    const chasing = this.state === 'chase';
    let best = null;
    const take = (d) => { if (best === null || d < best) best = d; };
    for (const car of this.cars) {
      const d = flat(car.pos, at);
      car.sees = d < (chasing ? 75 : 48) && this.sees(car.pos, at);
      if (car.sees) take(d);
    }
    for (const ped of g.crowd.peds) {
      if (!ped.cop || !ped.fighting || ped.ragdoll) continue;
      const d = flat(ped.pos, at);
      const facing = (Math.sin(ped.yaw) * (at.x - ped.pos.x) + Math.cos(ped.yaw) * (at.z - ped.pos.z)) / (d || 1);
      ped.sees = d < (chasing ? 55 : 36) && (facing > 0.2 || d < 9 || chasing && facing > -0.5) && this.sees(ped.pos, at);
      if (ped.sees) take(d);
    }
    for (const car of g.fleet.cars) {
      if ((car.kind !== 'police' && car.kind !== 'patrol') || car.type !== 'traffic') continue;
      const d = flat(car.pos, at);
      if (d < 36 && this.sees(car.pos, at)) take(d);
    }
    if (this.air?.visible && Math.hypot(this.air.spot.x - at.x, this.air.spot.z - at.z) < 6.5) take(18);
    return best;
  }

  // ---- every frame ----

  update(dt) {
    const g = this.game, player = g.player;
    this.clock += dt;
    if (!this.cameras && g.town?.doors) this.#fit();
    this.quiet = Math.max(0, this.quiet - dt);
    if (player.dead) { g.sound.wail(0); return; }
    this.#lines(dt);
    this.#surrender(dt);
    this.#depart(dt);
    this.#fly(dt);
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.2;
      this.near = this.level || this.areas.length ? this.#spotted() : null;
    }
    this.contact = this.near !== null;
    this.#hot(dt);
    if (!this.level) { g.sound.wail(this.elsewhere || 0); return; }
    const at = player.at;

    let nearest = 1e9;
    for (const car of this.cars) nearest = Math.min(nearest, flat(car.pos, at));
    for (let i = this.officers.length - 1; i >= 0; i--) {
      const o = this.officers[i];
      if (!g.crowd.peds.includes(o)) { this.officers.splice(i, 1); continue; }
      // gone only when far from him and from where they were sent to look
      const lost = flat(o.pos, at) > 110 && flat(o.pos, this.known) > this.radius + 45;
      if (!o.alive || lost) { o.keep = false; o.brain = null; this.officers.splice(i, 1); if (lost) g.crowd.remove(o); }
    }
    g.sound.wail(this.cars.length ? clamp(1.3 - nearest / 90, 0, 1) : 0);

    if (this.state === 'chase') {
      if (this.contact) { this.known.copy(at); this.unseen = 0; }
      else if ((this.unseen += dt) > 2.5) {
        this.state = 'search';
        this.timer = 0;
        this.notice = 0;
        this.radius = 30 + this.level * 8;
        g.hud.toast('They have lost sight of you');
      }
    } else {
      // they have a description: is that him?
      const score = this.contact ? this.matches(this.file) : 0;
      if (score > 0) {
        const close = clamp(1.6 - this.near / 30, 0.25, 1.4);
        this.notice += dt * score * close / (this.state === 'search' ? 0.8 : 1.7);
      } else this.notice = Math.max(0, this.notice - dt * 0.5);
      if (this.notice >= 1) {
        this.state = 'chase';
        this.notice = 0;
        this.unseen = 0;
        this.known.copy(at);
        g.hud.toast('“That’s him!”');
        g.sound.tone(520, 0.2, 0.08, 940);
      }
      // the clock runs once someone has got there to look
      const there = this.cars.some((c) => flat(c.pos, this.known) < this.radius + 15) || this.officers.some((o) => flat(o.pos, this.known) < this.radius + 10);
      this.timer += there ? dt : dt * 0.35;
      this.unseen += dt;
      const limit = this.state === 'search' ? 20 + this.level * 8 : 26 + this.level * 8;
      const away = flat(at, this.known) > this.radius;
      if (this.timer > (away ? limit : limit * 1.8)) { this.#cool(this.state === 'search'); return; }
    }

    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = Math.max(1.2, 4 - this.level * 0.45);
      const aim = this.state === 'chase' ? at : this.known;
      if (this.cars.length < CARS[this.level]) this.#sendCar(aim);
      if (!(player.car && this.state === 'chase') && this.officers.filter((o) => o.fighting).length < OFFICERS[this.level]) this.#sendOfficer(aim);
    }

    // taken in: hands up, a hand on him while he stands still, or a car boxed in
    const close = this.officers.some((o) => o.fighting && flat(o.pos, at) < 1.9);
    const boxed = this.state === 'chase' && (player.car ? player.car.speed < 1.5 && nearest < 6.5
      : Math.hypot(player.vel.x, player.vel.z) < 1.3 && close && !this.armed);
    const yields = this.hands > 0.8 && (close || nearest < 7);
    this.hold = !player.away && (yields || boxed && this.level <= 3) ? this.hold + dt : 0;
    if (this.hold > (yields ? 0.9 : 2.2)) { this.hold = 0; g.busted(); }
  }

  // he is behind a door: nobody can see him, but reports still arrive
  inside(dt) {
    this.clock += dt;
    this.contact = false;
    this.near = null;
    this.quiet = Math.max(0, this.quiet - dt);
    this.#lines(dt);
  }

  // B held: hands where they can see them
  #surrender(dt) {
    const g = this.game, p = g.player;
    const up = g.keys.has('KeyB') && !p.car && !p.dead && !g.boarding.busy;
    this.hands = this.game.capture.active ? 1 : clamp((this.hands || 0) + (up ? dt * 3 : -dt * 4), 0, 1);
    if (up && this.level && this.near !== null && this.state !== 'chase') { this.state = 'chase'; this.unseen = 0; }
  }

  // units that have been stood down drive or walk off, and are cleared once far
  #depart(dt) {
    const g = this.game, at = g.player.at;
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const u = this.leaving[i], it = u.car || u.ped;
      u.left -= dt;
      const d = flat(it.pos, at);
      if (d > 85 || (u.left <= 0 && d > 40)) {
        if (u.car) g.fleet.remove(u.car);
        else g.crowd.remove(u.ped);
        this.leaving.splice(i, 1);
      }
    }
  }

  // scenes that are still hot: stroll back in looking the same and it starts again
  #hot(dt) {
    const g = this.game, p = g.player, at = p.at;
    for (let i = this.areas.length - 1; i >= 0; i--) {
      const area = this.areas[i];
      if ((area.left -= dt) <= 0) { this.areas.splice(i, 1); continue; }
      if (this.level || g.town.room || Math.hypot(at.x - area.x, at.z - area.z) > area.radius) continue;
      const score = this.matches(area.file);
      if (this.contact && score > 0) {
        this.notice += dt * score * clamp(1.6 - this.near / 30, 0.25, 1.4) / 1.5;
        if (this.notice >= 1) {
          this.areas.splice(i, 1);
          this.file = area.file;
          this.level = area.level;
          this.heat = Math.max(this.heat, LADDER[area.level]);
          this.state = 'chase';
          this.known.copy(at);
          this.notice = 0;
          this.wait = 1.5;
          g.hud.toast('“That’s the one from earlier!”');
        }
        continue;
      }
      this.notice = Math.max(0, this.notice - dt * 0.5);
      // somebody on the street remembers
      area.chatter += dt;
      if (area.chatter > 1 && score > 1.2 && this.calls.length < 1) {
        area.chatter = 0;
        const ped = g.crowd.peds.find((q) => !q.cop && !q.brain && flat(q.pos, at) < 11 && this.#witnessed(q, at, CRIMES.loot, null) === 'sight');
        if (ped && Math.random() < 0.07) {
          this.#call(ped, 'loot', ++this.event, 'sight', at.clone());
          g.hud.toast('Someone has recognised you');
        }
      }
    }
    if (!this.level && !this.areas.length) this.notice = 0;
  }

  // ---- the units ----

  #searchPoint() {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * this.radius;
    return { x: this.known.x + Math.sin(a) * d, z: this.known.z + Math.cos(a) * d };
  }

  #sendCar(at) {
    const { nav, fleet, garage, world, camera, state, player } = this.game;
    const edges = nav.around(at.x, at.z, 110, true);
    for (let tries = 0; tries < 40; tries++) {
      let p;
      if (edges.length) {
        const edge = pick(edges);
        p = nav.point(edge, 1, Math.random() * edge.len, 0);
      } else {
        // out of town: they come across country
        const angle = Math.random() * Math.PI * 2;
        p = { x: at.x + Math.sin(angle) * 70, z: at.z + Math.cos(angle) * 70 };
        if (state.water(p.x, p.z) || world.pushCircle({ ...p }, 3, world.heightAt(p.x, p.z) + 0.5)) continue;
      }
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < 45 || d > 110 || Math.hypot(p.x - player.at.x, p.z - player.at.z) < 45 || !fleet.free(p.x, p.z, 8)) continue;
      way.set(p.x - camera.position.x, 0, p.z - camera.position.z).normalize();
      if (tries < 30 && d < 70 && way.dot(camera.getWorldDirection(eye)) > 0.6) continue;
      const car = fleet.add(garage.make(Math.random() < 0.35 ? 'patrol' : 'police'));
      car.type = 'police';
      car.keep = true;
      car.place(p.x, p.z, Math.atan2(at.x - p.x, at.z - p.z), world);
      car.ai = this.#driver(car);
      this.cars.push(car);
      return;
    }
  }

  // to the search, or at him; `away` is a car that has been sent home
  #driver(car, away = null) {
    let path = [], think = 0, stuck = 0, back = 0, goal = null, linger = 0;
    return (dt) => {
      const g = this.game, player = g.player;
      const chasing = !away && this.state === 'chase';
      think -= dt;
      linger += dt;
      let at = away || (chasing ? (this.contact ? player.at : this.known) : goal);
      if (!at || (!chasing && !away && (flat(car.pos, at) < 9 || linger > 16))) { goal = this.#searchPoint(); at = chasing ? this.known : goal; linger = 0; think = 0; }
      const d = Math.hypot(at.x - car.pos.x, at.z - car.pos.z);
      const direct = chasing && car.sees && d < 30;
      if (think <= 0) {
        think = 0.6;
        if (!direct) path = g.nav.route(car.pos, at);
      }
      let tx = at.x, tz = at.z;
      if (chasing && player.car && car.sees) {
        // head for where they are going to be
        const lead = clamp(d / 30, 0, 1);
        tx += player.car.vel.x * lead;
        tz += player.car.vel.y * lead;
      }
      if (!direct && path.length > 1) {
        while (path.length > 1 && Math.hypot(path[0][0] - car.pos.x, path[0][1] - car.pos.z) < 9) path.shift();
        [tx, tz] = path[0];
      }
      const turn = wrap(Math.atan2(tx - car.pos.x, tz - car.pos.z) - car.yaw);
      const steer = Math.abs(turn) > 1.1 ? -Math.sign(turn) : car.chassis.wheel(-2 * Math.sin(turn) / Math.max(4, Math.hypot(tx - car.pos.x, tz - car.pos.z)), car.speed);
      const top = chasing ? 17 + this.level * 3 : away ? 13 : this.state === 'reported' && flat(car.pos, this.known) > this.radius + 25 ? 19 : 8;
      let throttle = car.speed < top * clamp(1.15 - Math.abs(turn), 0.35, 1) ? 1 : Math.abs(turn) > 0.7 && car.speed > 14 ? -1 : 0;
      // pull up alongside someone on foot or stopped, rather than ploughing in
      if (chasing && car.sees && d < 30 && (!player.car || player.car.speed < 2.5)) {
        const ease = Math.max(0, (d - (player.car ? 5 : 9)) * 0.8);
        throttle = car.speed > ease + 0.8 ? -1 : car.speed < ease ? 0.6 : 0;
      }
      if (back > 0) { back -= dt; return { throttle: -1, steer: -steer }; }
      stuck = throttle > 0 && car.speed < 1.5 ? stuck + dt : 0;
      if (stuck > 1.1) { stuck = 0; back = 1.2; }
      if (!away && flat(car.pos, player.at) > 200 && flat(car.pos, this.known) > 200) { g.fleet.remove(car); this.drop(car); }
      return { throttle, steer };
    };
  }

  #sendOfficer(at) {
    const { crowd, cast, occupants } = this.game;
    // out of a squad car if one has pulled up near the scene
    for (const c of this.cars) {
      if (c.speed < 3 && flat(c.pos, at) < 35 && occupants.assign(c).some((r) => r.seat === 'passenger')) {
        occupants.climbOut(c, 'passenger');
        return;
      }
    }
    const car = this.cars.find((c) => c.speed < 3 && flat(c.pos, at) < 35);
    const spot = car ? { x: car.pos.x + Math.cos(car.yaw) * 1.8, z: car.pos.z - Math.sin(car.yaw) * 1.8 } : crowd.spot(at, 22, 45);
    if (!spot || flat(spot, this.game.player.at) < 16) return;
    car?.openDoor();
    const o = crowd.add(cast.make(pick(this.level >= 4 ? ROLES.tactical : ROLES.police)), spot.x, spot.z);
    o.keep = true;
    o.cop = true;
    o.hp = 90;
    o.brain = this.#officer();
    this.officers.push(o);
  }

  // someone in uniform who is now on foot
  join(ped) {
    if (this.officers.includes(ped) || !this.level) return;
    this.leaving = this.leaving.filter((u) => u.ped !== ped);
    ped.keep = true;
    ped.cop = true;
    ped.hp = Math.min(ped.hp, 90);
    ped.brain = this.#officer();
    this.officers.push(ped);
  }

  #officer() {
    let think = 0, shot = 1.6, path = [], goal = null, pause = 0, linger = 0;
    const aim = new THREE.Vector3();
    return (o, dt) => {
      const g = this.game, player = g.player, at = player.at;
      const chasing = this.state === 'chase';
      const d = flat(o.pos, at);
      think -= dt;
      linger += dt;
      if (!chasing && (!goal || linger > 14)) { goal = this.#searchPoint(); linger = 0; think = 0; }
      const to = chasing ? (o.sees ? at : this.known) : goal;
      if (think <= 0) {
        think = 0.6;
        if (!(o.sees && chasing)) path = g.nav.route(o.pos, to);
      }
      shot -= dt;
      // guns come out for an armed man or a bad enough one, never for raised hands
      o.aiming = chasing && !player.dead && !this.hands && o.sees && d < 20 && (this.armed || this.level >= 3 || player.shooting > 0);
      const holding = chasing && o.sees && d < 6 && (this.hands > 0 || !o.aiming && d < 2);
      if (o.aiming || holding && d > 1.4) {
        o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world);
        if (holding && !o.aiming) o.walkTo(at.x, at.z, 1.1, dt, g.world);
        o.yaw += wrap(Math.atan2(at.x - o.pos.x, at.z - o.pos.z) - o.yaw) * Math.min(1, dt * 9);
        aim.set(at.x - o.pos.x, 0, at.z - o.pos.z).normalize();
        o.after = o.aiming ? (p) => g.guns.arm(p, aim) : null;
        if (o.aiming && shot <= 0) {
          shot = 1.6 - this.level * 0.15 + Math.random() * 0.7;
          g.enemyShot(o, d, 4 + this.level);
        }
        return;
      }
      o.after = null;
      // reached the spot: have a look about before the next one
      if (!chasing && flat(o.pos, goal) < 2.5) {
        o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world);
        o.person.play('look_around', 0.4);
        if ((pause += dt) > 3.5) { pause = 0; goal = null; }
        return;
      }
      let tx = to.x, tz = to.z;
      if (!(o.sees && chasing) && path.length > 1) {
        while (path.length > 1 && Math.hypot(path[0][0] - o.pos.x, path[0][1] - o.pos.z) < 2.5) path.shift();
        [tx, tz] = path[0];
      }
      const run = chasing ? (d > 4 ? 4.4 : 1.5) : this.state === 'search' ? 2.4 : 1.6;
      o.walkTo(tx, tz, flat(o.pos, to) > 1.3 && !player.dead ? run : 0, dt, g.world);
    };
  }

  // ---- the helicopter, from four stars ----

  #helicopter() {
    const air = new THREE.Group();
    const bits = [
      new THREE.SphereGeometry(1.1, 14, 10).scale(1, 0.95, 1.7),
      new THREE.CylinderGeometry(0.16, 0.34, 3.6, 8).rotateX(Math.PI / 2).translate(0, 0.25, -3.3),
      new THREE.BoxGeometry(0.08, 1.1, 0.5).translate(0, 0.7, -5),
      new THREE.CylinderGeometry(0.1, 0.1, 0.5, 6).translate(0, 1.2, 0),
      ...[-0.8, 0.8].map((x) => new THREE.BoxGeometry(0.09, 0.09, 3).translate(x, -1.35, 0)),
      ...[-0.8, 0.8].flatMap((x) => [-0.7, 0.7].map((z) => new THREE.BoxGeometry(0.07, 0.6, 0.07).translate(x, -1.05, z))),
    ];
    const paint = new THREE.MeshStandardMaterial({ color: 0x14213d, roughness: 0.4, metalness: 0.5 });
    air.add(new THREE.Mesh(mergeGeometries(bits), paint));
    air.rotor = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(9, 0.03, 0.28), new THREE.BoxGeometry(0.28, 0.03, 9)]), paint);
    air.rotor.position.y = 1.45;
    air.add(air.rotor);
    const glow = (opacity) => new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    // the searchlight: a faint cone and the pool it makes on the ground
    air.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 5.5, 1, 24, 1, true).translate(0, -0.5, 0), glow(0.045));
    air.pool = new THREE.Mesh(new THREE.CircleGeometry(5.5, 32).rotateX(-Math.PI / 2), glow(0.16));
    air.spot = new THREE.Vector3();
    air.angle = 0;
    this.game.scene.add(air, air.beam, air.pool);
    return air;
  }

  #fly(dt) {
    const g = this.game, wanted = this.level >= 4;
    if (!wanted) {
      if (this.air?.visible) this.air.visible = this.air.beam.visible = this.air.pool.visible = false;
      return;
    }
    const air = (this.air ||= this.#helicopter());
    const at = g.player.at;
    const over = this.state === 'chase' ? at : this.known;
    if (!air.visible) {
      air.visible = air.beam.visible = air.pool.visible = true;
      air.position.set(over.x + 70, 45, over.z + 70);
      air.spot.copy(over);
    }
    air.angle += dt * 0.35;
    way.set(over.x + Math.sin(air.angle) * 22, (g.world.heightAt(over.x, over.z) || 0) + 34, over.z + Math.cos(air.angle) * 22).sub(air.position);
    const step = Math.min(1, dt * 24 / (way.length() || 1));
    air.position.addScaledVector(way, step);
    // the light holds on him while they can see him, and sweeps when they cannot
    let tx = over.x, tz = over.z;
    if (!(this.state === 'chase' && this.contact)) {
      const sweep = this.radius * (0.45 + 0.4 * Math.sin(this.clock * 0.23));
      tx += Math.sin(this.clock * 0.6) * sweep;
      tz += Math.cos(this.clock * 0.6) * sweep;
    }
    const follow = Math.min(1, dt * (this.state === 'chase' ? 2.2 : 1.2));
    air.spot.x += (tx - air.spot.x) * follow;
    air.spot.z += (tz - air.spot.z) * follow;
    air.spot.y = g.world.heightAt(air.spot.x, air.spot.z) || 0;
    air.rotation.y = -air.angle - Math.PI / 2;
    air.rotor.rotation.y += dt * 28;
    way.copy(air.position).sub(air.spot);
    air.beam.position.copy(air.position).y -= 1;
    air.beam.scale.set(1, way.length() - 1, 1);
    air.beam.quaternion.setFromUnitVectors(eye.set(0, 1, 0), way.normalize());
    air.pool.position.copy(air.spot).y += 0.09;
  }
}

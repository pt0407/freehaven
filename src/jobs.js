// Things to do: a street race, courier runs, a wrecking spree and fights with
// Sable's movers, started from coloured rings; and cash for driving with style.
import { WIDE } from './scale.js';
import { jab } from './holds.js';
import * as THREE from 'three';
import { pick, wrap } from './util.js';
import { WEAPONS } from './arsenal.js';

const START = [
  { id: 'race', name: 'STREET RACE', colour: 0xffcf3f, letter: 'R', place: 'garage', car: true, about: 'Beat the clock round the Village' },
  { id: 'courier', name: 'COURIER RUN', colour: 0x46c8ff, letter: 'C', place: 'pawn', car: true, about: 'Five drops, more money each time' },
  { id: 'wreck', name: 'WRECKING SPREE', colour: 0xff5436, letter: 'W', place: 'gym', car: false, about: 'Blow up as many cars as you can' },
  { id: 'crew', name: 'CLEAN SLATE CREW', colour: 0xb86bff, letter: 'F', place: 'park', car: false, about: 'Four waves of a crew that wants the block' },
];
const RAMPS = [['home', 70], ['garage', -60], ['pawn', 80], ['square', 40], ['movers', 0], ['convoy', 0]];

function ring(colour, radius) {
  const group = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 2.6, 28, 1, true),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  wall.position.y = 1.3;
  const flat = new THREE.Mesh(new THREE.RingGeometry(radius - 0.35, radius, 36).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.9, depthWrite: false }));
  flat.position.y = 0.06;
  group.add(wall, flat);
  return group;
}

export class Jobs {
  constructor(game, places) {
    this.game = game;
    this.places = places;
    this.job = null;
    this.dwell = 0;
    this.armed = true;        // must leave a ring before it starts again
    this.combo = { total: 0, count: 0, left: 0 };
    this.passing = new Map();
    this.drifting = 0;
    this.flying = 0;
    this.best = game.save.best || {};
    this.spots = START.map((s) => {
      const near = game.nav.nearest(places[s.place].x, places[s.place].z, (e) => e.drive);
      const off = s.car ? 0 : near.edge.width / 2 + 2.2;
      const p = game.nav.point(near.edge, 1, near.s, off);
      const spot = { ...s, x: p.x, z: p.z, mesh: ring(s.colour, s.car ? 3.6 : 2.2) };
      spot.mesh.position.set(p.x, game.world.heightAt(p.x, p.z), p.z);
      game.scene.add(spot.mesh);
      return spot;
    });
    this.target = ring(0xffffff, 4.5);
    this.target.visible = false;
    game.scene.add(this.target);
    // jumps along the wider streets
    for (const [name, shift] of RAMPS) {
      const at = places[name];
      if (!at) continue;
      const n = game.nav.nearest(at.x, at.z, (e) => e.drive && e.width > 8 && e.len > 50);
      const s = Math.max(10, Math.min(n.edge.len - 20, n.s + shift));
      const p = game.nav.point(n.edge, 1, s, n.edge.width > 11 ? n.edge.width * 0.2 : 0);
      game.world.addRamp(p.x, p.z, Math.atan2(p.fx, p.fz));
    }
  }

  // ---- what the screen and the map show ----

  marks() {
    if (!this.job) return this.spots.map((s) => ({ x: s.x, z: s.z, colour: s.colour, letter: s.letter, name: s.name, about: s.about }));
    const t = this.job.target;
    return t ? [{ x: t.x, z: t.z, colour: 0xffffff, letter: '●', name: '', big: true }] : [];
  }

  get line() {
    const j = this.job;
    if (!j) return '';
    const time = j.time != null ? `   ${Math.max(0, Math.ceil(j.time))} s` : '';
    return `${j.name}   ${j.status}${time}`;
  }

  // ---- every step ----

  update(dt) {
    const player = this.game.player;
    for (const s of this.spots) {
      s.mesh.visible = !this.job && Math.hypot(s.x - player.at.x, s.z - player.at.z) < 180;
      s.mesh.rotation.y += dt * 0.5;
    }
    this.#style(dt);
    if (player.dead) return;
    if (this.job) { this.#run(dt); return; }
    if (this.game.story.busy) { for (const s of this.spots) s.mesh.visible = false; return; }
    const spot = this.spots.find((s) => Math.hypot(s.x - player.at.x, s.z - player.at.z) < (s.car ? 3.8 : 2.4));
    if (!spot) { this.dwell = 0; this.armed = true; this.game.hud.prompt(''); return; }
    if (!this.armed) return;
    const best = this.best[spot.id] ? `   best ${this.best[spot.id]}` : '';
    if (spot.car && !player.car) { this.game.hud.prompt(`${spot.name}: bring a car  (P calls one)${best}`); return; }
    if (!spot.car && player.car) { this.game.hud.prompt(`${spot.name}: get out of the car (E)${best}`); return; }
    if (this.game.police.level) { this.game.hud.prompt(`${spot.name}: lose the police first`); return; }
    this.dwell += dt;
    this.game.hud.prompt(`${spot.name}: ${spot.about}. Stay…${best}`);
    if (this.dwell > 1.6) this.start(spot.id);
  }

  start(id) {
    const spot = this.spots.find((s) => s.id === id);
    const player = this.game.player;
    this.armed = false;
    this.dwell = 0;
    this.game.hud.prompt('');
    this.game.sound.ping();
    const job = (this.job = { id, name: spot.name, status: '', step: 0, paid: 0, target: null, clock: 0 });
    if (id === 'race') {
      const loop = ['garage', 'square', 'lawyer', 'tower', 'home', 'garage'].map((n) => this.places[n]);
      let way = [];
      for (let i = 1; i < loop.length; i++) way = way.concat(this.game.nav.route(loop[i - 1], loop[i]));
      job.points = [];
      let run = 0;
      for (let i = 1; i < way.length; i++) {
        run += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]);
        if (run > 85 || i === way.length - 1) { job.points.push({ x: way[i][0], z: way[i][1], gap: run }); run = 0; }
      }
      job.time = 16 * WIDE;
      this.#next();
    } else if (id === 'courier') {
      job.time = 20 * WIDE;
      this.#next();
    } else if (id === 'wreck') {
      job.time = 75 * WIDE;
      job.status = 'cars: 0';
      player.select(3);
      for (const i of [1, 2, 3]) { player.mags[i] = WEAPONS[i].mag; player.give(i, WEAPONS[i].reserve); }
      player.armor = 100;
    } else {
      job.wave = 0;
      job.thugs = [];
      player.armor = 50;
      this.#wave();
    }
    this.game.hud.banner(spot.name, spot.about, '#ffcf3f', 3);
  }

  #next() {
    const j = this.job;
    if (j.id === 'race') {
      j.target = j.points[j.step];
      j.time += j.target.gap / 13 + 1.2;
      j.status = `${j.step}/${j.points.length}`;
    } else {
      const at = this.game.player.at;
      let spot = null;
      for (let tries = 0; tries < 60 && !spot; tries++) {
        const n = pick(this.game.nav.nodes);
        const d = Math.hypot(n[0] - at.x, n[1] - at.z);
        if (d > 130 && d < 320 && Math.abs(n[0]) < 690 && Math.abs(n[1]) < 690) spot = { x: n[0], z: n[1], gap: d };
      }
      j.target = spot || { x: this.places.home.x, z: this.places.home.z, gap: 200 };
      j.time += j.target.gap / 9 + 6;
      j.status = `drop ${j.step + 1}/5`;
    }
  }

  #run(dt) {
    const j = this.job;
    const player = this.game.player;
    j.clock += dt;
    if (j.time != null) {
      j.time -= dt;
      if (j.time <= 0) {
        if (j.id === 'wreck') this.finish(true, `${j.step} cars`, j.step);
        else this.finish(false, 'Out of time');
        return;
      }
    }
    if (j.target) {
      this.target.visible = true;
      this.target.position.set(j.target.x, this.game.world.heightAt(j.target.x, j.target.z), j.target.z);
      const here = Math.hypot(j.target.x - player.at.x, j.target.z - player.at.z);
      const stopped = j.id !== 'courier' || (player.car && player.car.speed < 9);
      if (here < 7.5 && player.car && stopped) {
        j.step++;
        this.game.sound.ping();
        if (j.id === 'courier') this.game.earn([80, 130, 190, 260, 380][j.step - 1], `Drop ${j.step}`);
        const total = j.id === 'race' ? j.points.length : 5;
        if (j.step >= total) {
          if (j.id === 'race') {
            const secs = Math.round(j.clock);
            this.game.earn(600 + Math.ceil(j.time) * 8, 'Race won');
            this.finish(true, `${secs} seconds`, this.best.race ? Math.min(this.best.race, secs) : secs);
          } else this.finish(true, 'All delivered', 5);
        } else this.#next();
      }
    }
    if (j.id === 'crew') {
      const left = j.thugs.filter((t) => t.fighting && this.game.crowd.peds.includes(t)).length;
      j.status = `wave ${j.wave}/4   ${left} left`;
      if (!left) {
        j.pause = (j.pause || 0) + dt;
        if (j.pause > 2) {
          j.pause = 0;
          this.game.earn(j.wave * 200, `Wave ${j.wave}`);
          if (j.wave >= 4) this.finish(true, 'They will think twice', 4);
          else this.#wave();
        }
      }
      if (Math.hypot(player.at.x - j.at.x, player.at.z - j.at.z) > 110) this.finish(false, 'You ran');
    }
  }

  // a car went up while the spree was on
  wrecked() {
    if (this.job?.id === 'wreck') {
      this.job.step++;
      this.job.time += 6;
      this.job.status = `cars: ${this.job.step}`;
      this.game.earn(200, 'Wreck');
    }
  }

  #wave() {
    const j = this.job;
    const { crowd, cast, player } = this.game;
    j.wave++;
    j.at = j.at || { x: player.at.x, z: player.at.z };
    for (let i = 0; i < 2 + j.wave; i++) {
      const spot = crowd.spot(player.at, 9, 30) || { x: player.at.x + 8 + i, z: player.at.z + 6 };
      const t = crowd.add(cast.make(pick(['male_adult_01', 'male_adult_03', 'male_adult_05', 'male_adult_09']), 0x2f6b4a), spot.x, spot.z);
      t.keep = true;
      t.hostile = true;
      t.hp = 70 + j.wave * 10;
      t.brain = this.thug(j.wave >= 3 && i % 3 === 0);
      j.thugs.push(t);
    }
    this.game.hud.toast(`Wave ${j.wave}`);
  }

  // movers: close in and swing, or stand off, shoot and shift about
  thug(armed) {
    let hit = 0.6, shot = 1.4 + Math.random(), dodge = 0, way = 1;
    const aim = new THREE.Vector3();
    return (t, dt) => {
      const player = this.game.player, prey = t.prey?.fighting ? t.prey : null;
      const at = prey ? prey.pos : player.at, over = prey ? false : player.dead;
      const d = Math.hypot(at.x - t.pos.x, at.z - t.pos.z);
      hit -= dt;
      shot -= dt;
      t.after = null;
      if (armed && d > 3 && d < 24 && !over && this.game.police.sees(t.pos, at)) {
        // a shot, then a few quick steps to one side
        dodge -= dt;
        if (dodge > 0) {
          const sx = -(at.z - t.pos.z) / d * way, sz = (at.x - t.pos.x) / d * way;
          t.walkTo(t.pos.x + sx * 3, t.pos.z + sz * 3, 2.6, dt, this.game.world);
        } else t.walkTo(t.pos.x, t.pos.z, 0, dt, this.game.world);
        t.yaw += wrap(Math.atan2(at.x - t.pos.x, at.z - t.pos.z) - t.yaw) * Math.min(1, dt * 8);
        aim.set(at.x - t.pos.x, 0, at.z - t.pos.z).normalize();
        t.after = (p) => this.game.guns.arm(p, aim);
        if (shot <= 0) {
          shot = 1.3 + Math.random() * 1.1;
          this.game.enemyShot(t, d, 8, prey || player);
          if (Math.random() < 0.6) { dodge = 0.5 + Math.random() * 0.5; way = Math.random() < 0.5 ? -1 : 1; }
        }
        return;
      }
      t.walkTo(at.x, at.z, d > 1.1 && !over ? 3.6 : 0, dt, this.game.world);
      if (d <= 1.4 && (prey || !player.car) && !over) {
        aim.set(at.x - t.pos.x, 0.1, at.z - t.pos.z).normalize();
        if (hit < 0.2) { const k = 1 - Math.max(0, hit) / 0.2; t.after = (p) => jab(p.person, p.yaw, k); }
        if (hit <= 0) {
          hit = 1.1 + Math.random() * 0.5;
          if (prey) this.game.hurtPed(prey, 14, aim.clone().multiplyScalar(1.6), { weapon: { id: 'fists', kind: 'fists' }, bone: Math.random() < 0.4 ? 'Head' : 'Spine2', dir: aim }, false);
          else player.hurt(7, { part: Math.random() < 0.3 ? 'head' : 'chest', kind: 'melee' });
          this.game.sound.sample(this.game.sound.thud, 0.6);
        }
      }
    };
  }

  finish(won, detail, best) {
    const j = this.job;
    if (!j) return;
    this.job = null;
    this.target.visible = false;
    for (const t of j.thugs || []) { t.keep = false; t.brain = null; t.after = null; }
    if (won && best != null) {
      this.best[j.id] = j.id === 'race' ? best : Math.max(this.best[j.id] || 0, best);
      this.game.keep();
    }
    this.game.hud.banner(won ? 'JOB DONE' : 'JOB FAILED', `${j.name}: ${detail}`, won ? '#ffcf3f' : '#ff5240', 4);
    if (won) this.game.sound.win();
    else this.game.sound.lose();
  }

  // ---- style ----

  pop(cash, words) {
    const c = this.combo;
    c.total += Math.round(cash);
    c.count = Math.min(6, c.count + 1);
    c.left = 3.6;
    c.words = words;
    this.game.sound.tone(520 + c.count * 120, 0.1, 0.09);
  }

  crash(impact) {
    if (impact > 7 && this.combo.total) {
      this.combo = { total: 0, count: 0, left: 0 };
      this.game.hud.toast('Combo lost');
    }
  }

  #style(dt) {
    const car = this.game.player.car;
    const c = this.combo;
    if (c.left > 0) {
      c.left -= dt;
      if (c.left <= 0) {
        this.game.earn(c.total * c.count, `Style ×${c.count}`);
        this.combo = { total: 0, count: 0, left: 0 };
      }
    }
    if (!car) { this.drifting = 0; this.flying = 0; return; }
    if (car.drift && car.speed > 9) this.drifting += dt;
    else {
      if (this.drifting > 0.7) this.pop(this.drifting * 22, `Drift ${this.drifting.toFixed(1)} s`);
      this.drifting = 0;
    }
    if (car.airborne > 0.05) this.flying += dt;
    else {
      if (this.flying > 0.45) this.pop(this.flying * 90, `Air ${this.flying.toFixed(1)} s`);
      this.flying = 0;
    }
    // a car passed close and fast without touching it
    const seen = new Set();
    for (const other of this.game.fleet.cars) {
      if (other === car) continue;
      const l = car.local(other.pos.x, other.pos.z);
      if (Math.abs(l.z) > 14 || Math.abs(l.x) > 6) continue;
      seen.add(other);
      const was = this.passing.get(other);
      if (was != null && Math.sign(was) !== Math.sign(l.z) && Math.abs(l.x) < car.halfW + other.halfW + 1.1
          && car.speed > 15 && !car.impact) this.pop(15 + car.speed, 'Near miss');
      this.passing.set(other, l.z);
    }
    for (const k of this.passing.keys()) if (!seen.has(k)) this.passing.delete(k);
  }
}

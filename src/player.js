// Rafa: walking, jumping, punching and shooting, and the camera behind him.
import { hail } from './holds.js';
import { Parkour } from './parkour.js';
import { stagger } from './balance.js';
import * as THREE from 'three';
import { clamp, damp, rayCapsule, wrap } from './util.js';
import { Ragdoll, reach } from './ragdoll.js';
import { settings } from './settings.js';
import { ITEMS, VESTS, soak, wear } from './gear.js';
import { WEAPONS, isGun } from './arsenal.js';
import { SIGHTS, eyeOf } from './arms.js';

export { WEAPONS };
const UP = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), side = new THREE.Vector3();

// how far the view closes in over the shoulder, gun by gun
const AIM_FOV = { pistol: 46, rifle: 38, shotgun: 50 };

export class Player {
  constructor(game, person) {
    this.parkour = new Parkour(this);
    this.game = game;
    this.person = person;
    this.pos = person.root.position;
    this.yaw = 0;
    this.vel = new THREE.Vector3();
    this.health = 100;
    this.vest = null;            // { kind, hp }
    this.helmet = null;          // { hp }
    this.items = { bandage: 2, medkit: 0, painkillers: 0, food: 1, drink: 0 };
    this.bleeding = 0;           // health lost a second
    this.limp = 0;               // 0 sound .. 1
    this.armHurt = 0;
    this.numb = 0;               // seconds the painkillers last
    this.boost = 0;
    this.stamina = 100;
    this.winded = false;
    this.using = null;
    this.car = null;
    this.dead = false;
    this.weapon = 0;
    this.mags = WEAPONS.map((w) => w.mag || 0);
    this.ammo = WEAPONS.map((w) => w.reserve || 0);
    this.cooldown = 0;
    this.reloading = 0;
    this.kick = 0;
    this.shooting = 0;
    this.aiming = false;
    this.stride = 0;
    this.camYaw = 0;
    this.camPitch = 0.14;
    this.idleLook = 0;
    this.shake = 0;
    this.aimPoint = new THREE.Vector3();
  }

  // (`away`: he is looking round without his body, and that is where it all happens: cheats.js)
  get at() { return this.away || (this.car ? this.car.pos : this.pos); }

  // the vest, as the rest of the game speaks of it
  get armor() { return this.vest ? this.vest.hp : 0; }
  set armor(v) { this.vest = v > 0 ? { kind: this.vest?.kind || 'soft', hp: Math.min(100, v) } : null; }

  // how much of a sound body's pace and aim is left
  get hobble() { return this.numb > 0 ? this.limp * 0.25 : this.limp; }
  get shaky() { return this.numb > 0 ? this.armHurt * 0.3 : this.armHurt; }

  stock(id, n = 1) {
    if ((this.items[id] || 0) >= ITEMS[id].most) return false;
    this.items[id] = Math.min(ITEMS[id].most, (this.items[id] || 0) + n);
    return true;
  }

  // start using something from the bag; it takes a moment and both hands
  consume(id) {
    if (this.dead || this.using || this.game.boarding.busy) return false;
    // food and drink come out of the bag and into his hand
    if (this.items[id] && (id === 'food' || id === 'drink') && !this.car) {
      if (!this.game.doing.unpack(id === 'food' ? 'hotdog' : 'energy')) return false;
      this.items[id]--;
      return true;
    }
    if (!this.items[id]) { this.game.hud.toast(`No ${ITEMS[id].name.toLowerCase()}`); return false; }
    this.reloading = 0;
    this.using = { id, t: 0, time: ITEMS[id].time, words: ITEMS[id].name };
    return true;
  }

  // the right medical thing for what is wrong
  treat() {
    const hurtLimbs = this.limp > 0.05 || this.armHurt > 0.05;
    const have = (id) => this.items[id] > 0;
    if (this.bleeding > 0.05 && have('bandage')) return this.consume('bandage');
    if ((this.health < 80 || hurtLimbs || this.bleeding > 0.05) && have('medkit')) return this.consume('medkit');
    if (hurtLimbs && this.numb <= 0 && have('painkillers')) return this.consume('painkillers');
    this.game.hud.toast(this.health < 100 || this.bleeding > 0 || hurtLimbs ? 'Nothing that would help' : 'Nothing to treat');
    return false;
  }

  refresh() {
    if (this.game.doing.hand) return this.game.doing.toss();
    if (this.health < 100 && this.items.food) return this.consume('food');
    if (this.items.drink) return this.consume('drink');
    if (this.items.food) return this.consume('food');
    this.game.hud.toast('Nothing to eat or drink');
    return false;
  }

  #used(id) {
    this.items[id]--;
    if (id === 'bandage') this.bleeding = 0;
    else if (id === 'medkit') { this.bleeding = 0; this.limp = 0; this.armHurt = 0; this.health = Math.min(100, this.health + 65); }
    else if (id === 'painkillers') { this.numb = 75; this.health = Math.min(100, this.health + 10); }
    else if (id === 'food') { this.health = Math.min(100, this.health + 25); this.stamina = Math.min(100, this.stamina + 30); }
    else { this.stamina = 100; this.winded = false; this.boost = 45; }
    this.game.sound.tone(660, 0.1, 0.06, 990);
  }

  // hands to what they are doing
  #handle() {
    const { person, using } = this, b = person.bones;
    if (!using || !b.R_Hand) return;
    person.root.updateWorldMatrix(true, true);
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const at = (bone) => b[bone].getWorldPosition(new THREE.Vector3());
    const pole = right.clone().addScaledVector(UP, -0.8);
    const work = Math.sin(using.t * 9) * 0.035;
    if (using.id === 'food' || using.id === 'drink' || using.id === 'painkillers') {
      const mouth = at('Head').addScaledVector(forward, 0.12).addScaledVector(UP, 0.01 + Math.max(0, work));
      reach(person, 'R_UpperArm', 'R_Forearm', 'R_Hand', mouth, pole);
    } else {
      // both hands working at the sore place, or over a body
      const spot = using.id === 'search' ? using.at.clone().addScaledVector(UP, 0.12) : at(this.limp > this.armHurt ? 'L_Thigh' : 'Spine1').addScaledVector(forward, 0.18);
      reach(person, 'R_UpperArm', 'R_Forearm', 'R_Hand', spot.clone().addScaledVector(right, 0.08 + work), pole);
      reach(person, 'L_UpperArm', 'L_Forearm', 'L_Hand', spot.clone().addScaledVector(right, -0.08 + work), right.clone().negate().addScaledVector(UP, -0.8));
    }
  }

  // bleeding, wind and whatever is in hand
  #body(dt, input) {
    this.numb = Math.max(0, this.numb - dt);
    this.boost = Math.max(0, this.boost - dt);
    if (this.bleeding > 0) {
      this.health -= this.bleeding * dt;
      this.bleeding = Math.max(0, this.bleeding - dt * (this.bleeding < 0.6 ? 0.05 : 0.012));
      this.drip = (this.drip || 0) - dt;
      if (this.drip <= 0 && !this.car) { this.drip = 1.6 / Math.max(0.4, this.bleeding); this.game.gore.splash(this.pos.x, this.pos.z, 0.09, 0.2); }
      if (this.health <= 0) this.#die();
    }
    const moving = !this.car && Math.hypot(this.vel.x, this.vel.z) > 4;
    if (moving && input.sprint) {
      this.stamina -= dt * (this.boost > 0 ? 2.5 : 5);
      if (this.stamina <= 0) { this.stamina = 0; this.winded = true; }
    } else this.stamina = Math.min(100, this.stamina + dt * (moving ? 6 : 14));
    if (this.winded && this.stamina > 30) this.winded = false;
    const using = this.using;
    if (!using) return;
    // running, shooting or a car door puts an end to it
    if ((input.sprint && moving) || input.fire || (using.id === 'search' && Math.hypot(this.vel.x, this.vel.z) > 1.5)) { this.using = null; return; }
    if ((using.t += dt) < using.time) return;
    this.using = null;
    if (using.id === 'search') using.done();
    else this.#used(using.id);
  }

  // why that one cannot be taken up just now, or null if it can
  locked(i) {
    const w = WEAPONS[i];
    if (!w || !i) return null;
    const g = this.game, job = g.ops?.job;
    if (g.bodies?.held) return 'Your hands are full: put the body down first';
    if (isGun(w) && g.phone?.cheats.guns) return null;
    if (job?.id === 'jail') return `Taken off you at the gate of ${job.room.prison?.name?.[0] || 'the jail'}`;
    if (job?.arms) {                                   // the night at the yard
      if (isGun(w)) return 'No guns tonight: one shot brings the harbour police';
      if (w.kind === 'throw') return 'Nothing to throw tonight';
      if (!job.arms.has(w.id)) return `Not found yet: ${{ bat: 'there is one in the gatehouse', crowbar: 'there is one on a crate in the scrap yard', axe: 'there is a fire axe down by the water' }[w.id] || 'nothing like it in this yard'}`;
      return null;
    }
    if (g.story?.inPrologue) return 'Nothing on you: Teo hands you a knife at the shipyard';
    if (w.kind === 'throw' && !g.arsenal.counts) return 'No axes left: walk over the ones you threw';
    return null;
  }

  select(i) {
    if (i === this.weapon || !WEAPONS[i]) return;
    const why = this.locked(i);
    if (why) {
      this.game.hud.toast(`${WEAPONS[i].name} locked. ${why}`);
      this.game.sound.tone(200, 0.09, 0.12, 140);
      return;
    }
    if (i) this.game.doing.clear();
    this.game.lastWeapon = this.weapon;
    this.weapon = i;
    this.reloading = 0;
    this.cooldown = 0.2;
    this.game.arsenal.swing = null;
  }

  reload() {
    const w = WEAPONS[this.weapon];
    if (!w.mag || this.reloading || this.mags[this.weapon] >= w.mag) return;
    if (!this.ammo[this.weapon]) return;
    this.reloading = w.reload;
    this.game.sound.tone(1900, 0.05, 0.04);
    this.game.sound.tone(700, 0.07, 0.05, 500, w.reload * 0.35);
  }

  // rounds from a pickup or the counter; returns false if there is no room
  give(i, rounds) {
    const w = WEAPONS[i];
    if (!w?.reserve || this.ammo[i] >= w.most_) return false;
    this.ammo[i] = Math.min(w.most_, this.ammo[i] + rounds);
    return true;
  }

  // blow: { part, kind: bullet|blade|melee|force, weapon }
  hurt(damage, blow = {}) {
    if (this.dead || this.away || this.game.phone?.cheats.health) return;
    this.calm = 0;
    const { part = 'belly', kind = 'force', weapon } = blow;
    const stopped = soak(this, part, kind, weapon, damage);
    const through = damage - stopped;
    const open = (kind === 'bullet' || kind === 'blade') && stopped < damage * 0.6;
    this.health -= through * (part === 'head' && kind === 'bullet' ? 2.2 : 1);
    if (open) {
      this.bleeding = Math.min(6, this.bleeding + through * (part === 'chest' || part === 'belly' ? 0.04 : 0.02));
      if (part.startsWith('leg')) this.limp = Math.min(1, this.limp + 0.45);
      if (part.startsWith('arm')) this.armHurt = Math.min(1, this.armHurt + 0.45);
      this.game.fx.blood(this.at.x, this.at.y + (part.startsWith('leg') ? 0.6 : part === 'head' ? 1.65 : 1.2), this.at.z);
    } else if (kind === 'force' && damage > 30) this.limp = Math.min(1, this.limp + 0.25);
    // being hit breaks off whatever was being done
    if (this.using && through > 3) this.using = null;
    this.game.hud.hurt();
    this.shake = Math.min(1, this.shake + damage / 60);
    if (this.health <= 0) this.#die();
  }

  #die() {
    if (this.dead) return;
    this.health = 0;
    this.dead = true;
    this.using = null;
    this.game.doing.clear();
    this.bleeding = 0;
    // falls where they stand; in a car, or already falling, stays as they are
    if (!this.car && !this.game.boarding.busy) this.doll = new Ragdoll(this.person, new THREE.Vector3(0, 0.6, 0), { motion: this.vel.clone() });
    this.game.wasted();
  }

  revive(x, z) {
    if (this.game.boarding) { this.game.boarding.act = null; this.game.boarding.unseat(); }
    this.doll = null;
    this.person.reset();
    this.dead = this.gibbed = false;
    this.health = 100;
    this.vest = this.helmet = null;
    this.bleeding = this.limp = this.armHurt = this.numb = this.boost = 0;
    this.stamina = 100;
    this.winded = false;
    this.using = null;
    this.car = null;
    this.person.mixer.timeScale = 1;
    this.person.root.visible = true;
    this.person.root.rotation.set(0, 0, 0);
    this.pos.set(x, this.game.world.heightAt(x, z), z);
    this.vel.set(0, 0, 0);
    this.mags = WEAPONS.map((w) => w.mag || 0);
    this.ammo = this.ammo.map((n, i) => Math.max(n, WEAPONS[i].reserve || 0));
    this.recoil = this.bloom = 0;
    this.ammo = this.ammo.map((n, i) => Math.max(n, WEAPONS[i].reserve || 0));
    this.recoil = this.bloom = 0;
    this.game.arsenal?.reset();
  }

  update(dt, input) {
    const { world } = this.game;
    // the tumble only moves what is drawn: take it back before moving him
    if (this.drawn) { this.pos.x -= this.drawn.x; this.pos.y -= this.drawn.y; this.pos.z -= this.drawn.z; this.drawn = null; }
    if (this.away) { if (!this.car) this.game.cheats.stand(dt); return; }
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.cooldown -= dt;
    this.kick = Math.max(0, this.kick - dt * 9);
    // left alone, he gets some of his wind back
    this.calm = (this.calm || 0) + dt;
    if (!this.dead && this.calm > 6 && this.health < 50 && this.bleeding <= 0) this.health = Math.min(50, this.health + dt * 5);
    // what is worn is what is seen
    const worn = `${this.vest?.kind || ''}|${this.helmet ? 1 : ''}`;
    if (worn !== this.worn) { this.worn = worn; wear(this.person, this.vest?.kind, this.helmet); }
    if (!this.dead) this.#body(dt, input);
    this.shooting = Math.max(0, this.shooting - dt);
    if (this.after > 0 && (this.after -= dt) <= 0) this.reload();
    if (this.dead) {
      if (this.doll) { this.doll.step(dt, world); this.doll.apply(); }
      this.game.arsenal.hide();
      return;
    }
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        const i = this.weapon, take = Math.min(WEAPONS[i].mag - this.mags[i], this.ammo[i]);
        this.reloading = 0;
        this.mags[i] += take;
        this.ammo[i] -= take;
        this.game.sound.tone(1300, 0.09, 0.05, 900);
      }
    }
    // getting in, getting out and tumbling are moved from elsewhere
    if (this.car || this.riding || this.wheels || this.game.boarding.busy) {
      this.ads = false;
      this.sightK = 0;
      this.game.arsenal.hide();
      if (this.leaning) { this.person.root.rotation.x = this.person.root.rotation.z = 0; this.leaning = false; }
      this.low = false;
      this.rolling = null;
      return;
    }
    // something being done by hand, with his feet given over to it
    if (this.game.doing.step(dt, input)) {
      this.ads = this.aiming = false;
      this.rolling = null;
      this.low = false;
      this.vel.set(0, 0, 0);
      this.game.arsenal.hide();
      const { root } = this.person;
      root.rotation.set(0, this.yaw, 0);
      root.visible = true;
      this.leaning = false;
      if (!this.deed.legs) this.person.move(0);
      this.person.tick(dt);
      this.person.finishing(dt);
      return;
    }
    if (this.game.takedown.step(dt)) { this.ads = false; this.aiming = false; this.rolling = null; return; }
    if (this.parkour.step(dt, input)) { this.sightK = 0; this.rolling = null; return; }
    const held = this.game.bodies.held;
    if (held) Object.assign(input, { fire: false, aim: false, jump: false, sprint: false, roll: false });
    const w = WEAPONS[this.weapon];
    if (!isGun(w) || this.rolling || (input.sprint && !this.ads0) || this.using) this.ads = false;
    this.ads0 = this.ads;
    this.aiming = (input.aim || this.ads) && isGun(w);
    // only through his own eyes does the gun come up to the eye; from behind it is the camera that closes in
    this.sightK = (this.sightK || 0) + ((this.ads && this.first ? 1 : 0) - (this.sightK || 0)) * damp(14, dt);
    if (this.sightK < 0.002) this.sightK = 0;
    if (this.game.doing.hand) {
      // a click is a mouthful, not a blow
      if (input.fire && this.cooldown <= 0) { this.cooldown = 0.3; this.game.doing.mouthful(); }
      if (input.sprint && this.deed) { this.deed.stop(false); this.deed = null; }
    } else if (input.fire && this.cooldown <= 0 && !this.reloading && !this.using) this.#attack(w, input);
    if (this.game.cheats.flying) { this.game.cheats.fly(dt, input, w); this.#barge(); return; }

    // movement, relative to where the camera looks
    const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
    let mx = fx * input.y - fz * input.x, mz = fz * input.y + fx * input.x;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const gunUp = this.aiming || this.shooting > 0;
    if (input.roll && this.grounded && !this.rolling && len > 0.1) this.rolling = { t: 0, x: mx / (len || 1), z: mz / (len || 1) };
    if (input.jump || input.sprint) this.low = false;
    const run = input.sprint && !this.winded;
    const top = (held ? (held.mode === 'drag' ? 1.15 : 1.75) : this.low ? 1.7 : gunUp ? 2.4 : this.using ? 1.4 : run ? 6 : !!input.walk !== (settings.values.pace === 'jog') ? 3.1 : 1.6)
      * (1 - 0.55 * this.hobble) * (this.vest ? VESTS[this.vest.kind].pace : 1);
    if (this.rolling) { mx = this.rolling.x; mz = this.rolling.z; }
    const slide = this.parkour.sliding(dt, input) ? this.parkour.slide : null;
    if (slide) { mx = slide.x; mz = slide.z; }
    const ease = damp(this.grounded ? (this.rolling || slide ? 30 : 10) : 2, dt);
    const rate = slide ? slide.speed : this.rolling ? 5.4 : top;
    this.vel.x += (mx * rate - this.vel.x) * ease;
    this.vel.z += (mz * rate - this.vel.z) * ease;
    // something in the way of a jump is climbed; in the air there is still a moment to catch hold
    if (input.jump && (this.grounded || this.vel.y > -4)) {
      if (this.parkour.jump()) { this.parkour.step(dt, input); return; }
      if (this.grounded) this.vel.y = 4.6;
    }
    this.vel.y -= 14 * dt;
    this.pos.addScaledVector(this.vel, dt);
    const floor = Math.max(world.floorAt(this.pos.x, this.pos.z, this.pos.y), this.parkour.floor(this.pos.x, this.pos.z, this.pos.y) ?? -1e9);
    // knees give on landing, harder from higher
    const was = this.grounded;
    this.grounded = this.pos.y <= floor + 0.06 && this.vel.y <= 0;
    if (this.grounded && !was && this.vel.y < -3.5) this.land = Math.min(1, -this.vel.y / 8);
    this.land = Math.max(0, (this.land || 0) - dt * 3.2);
    if (this.pos.y < floor) this.pos.y = floor;
    if (this.grounded) {
      if (!was) this.parkour.landed(-this.vel.y, Math.hypot(this.vel.x, this.vel.z));
      this.vel.y = 0;
      this.pos.y += (floor - this.pos.y) * damp(20, dt);
    }
    world.pushCircle(this.pos, 0.34, this.pos.y);
    this.game.elevated?.hold(this);
    this.#clearCars();

    const speed = Math.hypot(this.vel.x, this.vel.z);
    const yawWas = this.yaw;
    const haul = held?.mode === 'drag' && held.ped.ragdoll;
    if (haul) {
      // he faces the body and walks backwards with it
      this.yaw += wrap(Math.atan2(haul.at.x - this.pos.x, haul.at.z - this.pos.z) - this.yaw) * damp(9, dt);
    } else if (this.rolling) this.yaw += wrap(Math.atan2(this.rolling.x, this.rolling.z) - this.yaw) * damp(22, dt);
    else if (gunUp || this.game.arsenal.swing || (input.aim && w.kind === 'fists')) this.yaw += wrap(this.camYaw - this.yaw) * damp(18, dt);
    else if (speed > 0.4) this.yaw += wrap(Math.atan2(this.vel.x, this.vel.z) - this.yaw) * damp(11, dt);
    // with something raised he faces the sights; the legs turn to where he is going, forwards or backing
    let legs = 0;
    const squared = gunUp || (input.aim && w.kind === 'fists');
    if (squared && speed > 0.4) {
      legs = wrap(Math.atan2(this.vel.x, this.vel.z) - this.yaw);
      this.backing = Math.abs(legs) > (this.backing ? 1.65 : 1.95);
      if (this.backing) legs = wrap(legs - Math.PI);
      legs = clamp(legs, -1.35, 1.35);
    } else this.backing = false;
    if (haul) this.backing = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw) < -0.2;
    this.legs = (this.legs || 0) + (legs - (this.legs || 0)) * damp(12, dt);
    this.person.backwards = this.backing;
    this.person.root.rotation.y = this.yaw + this.legs;
    const kneel = this.using && (this.using.id === 'search' || this.using.id === 'medkit');
    this.crouch = (this.crouch || 0) + ((this.low || this.rolling || slide || kneel ? 1 : haul ? 0.55 : 0) - (this.crouch || 0)) * damp(10, dt);
    this.person.limping = this.hobble > 0.3;
    if (this.doing) this.person.play(this.doing, 0.3);
    else this.person.move(slide ? 0 : this.rolling ? 1.4 : speed, Math.max(this.crouch, this.land * 0.8));
    this.person.root.visible = true;
    this.person.tick(dt);
    this.#handle();
    if (this.hailing > 0) { this.hailing -= dt; hail(this.person, this.yaw, Math.min(1, this.hailing * 3, (2 - this.hailing) * 4), this.hailing); }
    // the hips go one way, so the back turns the other
    if (Math.abs(this.legs) > 0.02) {
      this.person.lean('Spine', UP, -this.legs * 0.5);
      this.person.lean('Spine1', UP, -this.legs * 0.5);
    }
    // into turns, and forward as he picks up speed
    const turning = wrap(this.yaw - yawWas) / Math.max(1e-3, dt);
    const pushing = (speed - (this.lastSpeed || 0)) / Math.max(1e-3, dt);
    this.lastSpeed = speed;
    this.bank = (this.bank || 0) + (clamp(-turning * speed * 0.009, -0.16, 0.16) - (this.bank || 0)) * damp(7, dt);
    this.tilt = (this.tilt || 0) + (clamp(pushing * 0.008 + speed * 0.003, -0.07, 0.08) - (this.tilt || 0)) * damp(6, dt);
    this.person.root.rotation.z = gunUp ? 0 : this.bank;
    this.person.root.rotation.x = gunUp ? 0 : this.tilt;
    this.leaning = true;
    if (!this.grounded) {
      // knees up in the air
      const ahead = tmp.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      for (const [leg, high] of [['L', 0.75], ['R', 0.3]]) {
        this.person.point(`${leg}_Thigh`, `${leg}_Calf`, side.copy(ahead).multiplyScalar(high).setY(-0.7).normalize(), 0.85);
        this.person.point(`${leg}_Calf`, `${leg}_Foot`, side.copy(ahead).multiplyScalar(-0.45).setY(-0.85).normalize(), 0.85);
      }
    }
    if (this.rolling) this.#tumble(dt);
    else if (slide) { this.game.arsenal.hide(); this.parkour.slidePose(); }
    else this.game.arsenal.pose(dt, w, gunUp, input.aim);
    this.game.guns.effects();
    // the head follows the eye
    const turn = wrap(this.camYaw - this.yaw);
    this.glance = (this.glance || 0) + ((Math.abs(turn) < 1.5 && !gunUp ? turn : 0) - (this.glance || 0)) * damp(7, dt);
    this.person.lean('Neck', UP, this.glance * 0.35);
    this.person.lean('Head', UP, this.glance * 0.3);
    this.person.finishing(dt);
    this.#barge();
    this.stride += speed * dt;
    if (this.grounded && speed > 0.8 && this.stride > (speed > 3 ? 1.5 : 0.8)) {
      this.stride = 0;
      this.game.sound.sample(this.game.sound.step, speed > 3 ? 0.35 : 0.18, 0.9 + Math.random() * 0.2);
    }
  }

  // walking into people moves them; running into them staggers them both, and
  // only a flat-out charge into someone who never saw it takes them down
  #barge() {
    for (const ped of this.game.crowd.peds) {
      if (!ped.alive || ped.ragdoll || ped.rising) continue;
      const dx = ped.pos.x - this.pos.x, dz = ped.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
      if (d > 0.62 || Math.abs(ped.pos.y - this.pos.y) > 1) continue;
      const nx = dx / d, nz = dz / d, gap = 0.62 - d;
      const closing = this.vel.x * nx + this.vel.z * nz;
      ped.pos.x += nx * gap * 0.6;
      ped.pos.z += nz * gap * 0.6;
      this.pos.x -= nx * gap * 0.4;
      this.pos.z -= nz * gap * 0.4;
      if (closing < 1.2 || this.game.time - (ped.bumped || 0) < 0.8) continue;
      ped.bumped = this.game.time;
      const hard = Math.min(1, closing / 6.4);
      const unseen = Math.sin(ped.yaw) * nx + Math.cos(ped.yaw) * nz > 0.4;
      if (closing > 5.6 && (ped.drunk || Math.random() < (unseen ? 0.3 : 0.06))) {
        ped.fling(tmp.set(this.vel.x * 0.3, 0.5, this.vel.z * 0.3).clone());
      } else if (closing > 2.6) stagger(ped, this.vel.x, this.vel.z, hard * hard * 0.85);
      // he does not go through them for nothing either
      this.vel.x *= 1 - hard * 0.55;
      this.vel.z *= 1 - hard * 0.55;
      this.shake = Math.min(1, this.shake + hard * 0.25);
      this.game.bumped(ped, closing);
    }
  }

  // over his own shoulder: the whole body turns about its middle
  #tumble(dt) {
    const roll = this.rolling;
    roll.t += dt / 0.62;
    this.game.arsenal.hide();
    const k = Math.min(1, roll.t), turn = k * k * (3 - 2 * k) * Math.PI * 2;
    const root = this.person.root, mid = 0.62;
    const tuck = Math.sin(k * Math.PI);
    for (const leg of ['L', 'R']) {
      const ahead = tmp.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this.person.point(`${leg}_Thigh`, `${leg}_Calf`, side.copy(ahead).setY(0.15).normalize(), tuck);
      this.person.point(`${leg}_Calf`, `${leg}_Foot`, side.copy(ahead).multiplyScalar(-0.3).setY(-1).normalize(), tuck);
    }
    this.person.lean('Spine1', side.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), tuck * 0.9);
    root.rotation.x = turn;
    // the feet are the model's origin: put them where the turn would carry them
    const low = mid - tuck * 0.22;
    const forward = -Math.sin(turn) * mid, up = low - Math.cos(turn) * mid;
    this.drawn = { x: Math.sin(this.yaw) * forward, y: up, z: Math.cos(this.yaw) * forward };
    root.position.x += this.drawn.x;
    root.position.y += this.drawn.y;
    root.position.z += this.drawn.z;
    if (roll.t >= 1) { this.rolling = null; root.rotation.x = 0; }
  }

  // swap between over the shoulder and through his eyes
  view() {
    this.first = !this.first;
    this.person.bones.Head.scale.setScalar(this.first ? 0.001 : 1);
    return this.first;
  }

  #clearCars() {
    for (const car of this.game.fleet.cars) {
      const l = car.local(this.pos.x, this.pos.z);
      const wx = car.halfW + 0.3, wz = car.halfL + 0.3;
      if (Math.abs(l.x) >= wx || Math.abs(l.z) >= wz || this.pos.y > car.pos.y + this.parkour.carTop(car, l) - 0.2) continue;
      const outX = wx - Math.abs(l.x), outZ = wz - Math.abs(l.z);
      const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
      if (outX < outZ) {
        const k = outX * Math.sign(l.x || 1);
        this.pos.x += c * k; this.pos.z -= s * k;
      } else {
        const k = outZ * Math.sign(l.z || 1);
        this.pos.x += s * k; this.pos.z += c * k;
      }
    }
  }

  #attack(w) {
    this.cooldown = w.rate;
    if (w.kind !== 'gun') {
      this.game.arsenal.attack(w);
      return;
    }
    if (this.mags[this.weapon] <= 0) {
      if (!this.ammo[this.weapon]) { this.game.sound.tone(2600, 0.05, 0.03); this.game.hud.toast('Out of ammo: buy at Dee’s or take it off someone'); this.cooldown = 0.6; }
      else this.reload();
      return;
    }
    if (!this.game.phone?.cheats.ammo) this.mags[this.weapon]--;
    this.shooting = 1.4;
    this.kick = 1;
    this.game.guns.fire(w);
    // run it dry and it loads itself
    if (!this.mags[this.weapon]) this.after = 0.25;
  }

  // mouse, and the camera that follows
  look(dx, dy) {
    const v = settings.values, aim = this.aiming || this.ads ? v.aimSens : 1;
    this.camYaw -= dx * 0.0026 * v.sensX * aim;
    this.camPitch = clamp(this.camPitch + dy * 0.0022 * v.sensY * aim * (v.invertY ? -1 : 1), -0.75, 1.15);
    this.idleLook = 0;
  }

  camera(dt, camera) {
    if (this.away) { this.game.cheats.view(camera); return; }
    this.#view(dt, camera);
    this.#down(dt, camera);
  }

  #view(dt, camera) {
    const { world } = this.game;
    const car = this.car;
    this.idleLook += dt;
    if (this.first && !this.dead && !this.game.boarding.busy) { this.#eyes(dt, camera); return; }
    if (car && this.idleLook > (car.speed > 16 ? 0.45 : 1.2) && car.speed > 3) {
      const behind = car.forward < -1 ? car.yaw + Math.PI : car.yaw;
      this.camYaw += wrap(behind - this.camYaw) * damp(2.6 + car.speed * 0.09, dt);
      this.camPitch += (0.17 - this.camPitch) * damp(1.5, dt);
    }
    const aim = !car && (this.aiming || this.shooting > 0) ? 1 : 0;
    this.aimBlend = (this.aimBlend || 0) + (aim - (this.aimBlend || 0)) * damp(10, dt);
    const a = this.aimBlend;
    const target = new THREE.Vector3().copy(this.at);
    // kerbs and steps are ridden over, not felt
    if (this.eyeY == null || this.game.cheats.flying || Math.abs(this.at.y - this.eyeY) > 2.5) this.eyeY = this.at.y;
    this.eyeY += (this.at.y - this.eyeY) * damp(12, dt);
    target.y = this.eyeY;
    if (this.drawn) { target.x -= this.drawn.x; target.z -= this.drawn.z; target.y -= this.drawn.y; }
    target.y += car ? 1.5 + Math.max(0, car.height - 1.8) * 0.8 : 1.55;
    target.x += -Math.cos(this.camYaw) * a * 0.62;
    target.z += Math.sin(this.camYaw) * a * 0.62;
    if (!car) target.y += a * 0.06;
    const air = car ? 0 : this.game.cheats.going;
    const dist = (car ? 6.8 + car.speed * 0.045 + car.halfL * 0.4 : 4.0 - a * 2.5 + Math.min(3.5, air * 0.07)) * (a > 0.5 ? 1 : settings.values.camera);
    const flat = Math.cos(this.camPitch);
    const back = new THREE.Vector3(-Math.sin(this.camYaw) * flat, Math.sin(this.camPitch), -Math.cos(this.camYaw) * flat);
    let free = Math.max(0.6, Math.min(dist, world.rayWalls(target, back, dist + 0.3) - 0.3));
    if (this.game.elevated?.inside) free = this.game.elevated.room(target, back, free);
    if (!car && this.game.homes) free = this.game.homes.room(target, back, free);
    // in at once when a wall comes between, out again gently
    this.reach = this.reach == null || free < this.reach ? free : this.reach + (free - this.reach) * damp(5, dt);
    camera.position.copy(target).addScaledVector(back, this.reach);
    camera.position.y = Math.max(camera.position.y, world.floorAt(camera.position.x, camera.position.z, this.at.y + 0.1) + 0.25);
    if (this.seen !== !!car) {
      this.seen = !!car;
      this.swing = { from: this.lastEye?.clone(), t: 0 };
    }
    if (this.swing?.from) {
      this.swing.t += dt / 0.6;
      const w = Math.min(1, this.swing.t);
      camera.position.lerpVectors(this.swing.from, camera.position, w * w * (3 - 2 * w));
      if (w >= 1) this.swing = null;
    }
    (this.lastEye ||= new THREE.Vector3()).copy(camera.position);
    camera.lookAt(target);
    if (this.shake > 0 && settings.values.shake) {
      const s = this.shake * this.shake * 0.06;
      camera.rotation.x += (Math.random() - 0.5) * s;
      camera.rotation.y += (Math.random() - 0.5) * s;
    }
    const wide = settings.values.fov;
    const fov = car ? wide + Math.min(22, Math.max(0, car.speed - 14) * 0.8) : wide + Math.min(16, air * 0.26) - a * (wide - (AIM_FOV[WEAPONS[this.weapon].id] || 48));
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * damp(8, dt);
      camera.updateProjectionMatrix();
    }
  }

  // Q: take aim and hold it, or lower the gun
  sights() {
    if (!isGun(WEAPONS[this.weapon]) || this.car || this.dead) return;
    this.ads = !this.ads;
    this.ads0 = false;
  }

  // the view along the top of the gun, laid over whichever view he had
  #down(dt, camera) {
    const k = this.sightK || 0;
    const near = k > 0.5 ? 0.03 : this.first ? 0.06 : 0.15;
    if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
    if (!this.first) this.person.bones.Head.scale.setScalar(k > 0.5 ? 0.001 : 1);
    // this close, the stale bounds would have him culled out of his own view
    for (const m of this.person.meshes) m.frustumCulled = false;
    if (!k) { this.sightAt = null; return; }
    const w = WEAPONS[this.weapon], s = SIGHTS[w.id];
    if (!s) return;
    const model = this.game.arsenal.models[w.id];
    const flat = Math.cos(this.camPitch);
    const dir = side.set(Math.sin(this.camYaw) * flat, -Math.sin(this.camPitch), Math.cos(this.camYaw) * flat);
    let at;
    if (this.reloading || !model.visible) at = eyeOf(this.person, this.camYaw, tmp);
    else at = model.localToWorld(tmp.set(0, s.high, s.rear)).addScaledVector(dir, -s.relief);
    // eased from where he stands, so the kick shows and walking does not lag
    at.sub(this.pos);
    if (!this.sightAt) this.sightAt = at.clone(); else this.sightAt.lerp(at, damp(26, dt));
    const e = k * k * (3 - 2 * k);
    camera.position.lerp(tmp.copy(this.pos).add(this.sightAt), e);
    const was = camera.quaternion.clone();
    camera.lookAt(tmp.copy(camera.position).add(dir));
    camera.quaternion.slerpQuaternions(was, camera.quaternion.clone(), e);
    const fov = camera.fov + (s.fov - camera.fov) * e;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  #eyes(dt, camera) {
    const car = this.car;
    if (car && this.idleLook > 1.2 && car.speed > 2) this.camYaw += wrap(car.yaw - this.camYaw) * damp(5, dt);
    this.person.root.updateMatrixWorld(true);
    this.person.bones.Head.getWorldPosition(camera.position);
    if (this.game.cheats.flying) this.game.cheats.eyes(camera.position);
    else {
      camera.position.x += Math.sin(this.camYaw) * 0.09;
      camera.position.z += Math.cos(this.camYaw) * 0.09;
      camera.position.y += 0.07;
    }
    const pitch = car ? this.camPitch - 0.14 : this.camPitch, flat = Math.cos(pitch);
    camera.lookAt(camera.position.x + Math.sin(this.camYaw) * flat, camera.position.y - Math.sin(pitch), camera.position.z + Math.cos(this.camYaw) * flat);
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.05;
      camera.rotation.x += (Math.random() - 0.5) * s;
      camera.rotation.y += (Math.random() - 0.5) * s;
    }
    const fov = this.aiming ? 52 : settings.values.fov + 10;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * damp(10, dt);
      camera.updateProjectionMatrix();
    }
  }

  // what a ray from the eye meets first
  trace(origin, dir, max, except = null) {
    const { world, fleet, crowd } = this.game;
    const hit = { t: world.rayWalls(origin, dir, max), type: null, target: null, head: false };
    if (hit.t < max) { hit.type = 'wall'; hit.normal = this.game.bullets?.facing(dir); }
    if (dir.y < -0.001) {
      const t = (origin.y - world.floorAt(this.at.x, this.at.z, this.at.y)) / -dir.y;
      if (t < hit.t) { hit.t = t; hit.type = 'ground'; }
    }
    for (const car of fleet.cars) {
      if (car === this.car && !except) continue;
      const l = car.local(origin.x, origin.z);
      const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
      const o = [l.x, origin.y - car.pos.y, l.z];
      const d = [dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c];
      const lo = [-car.halfW, 0.15, -car.halfL], hi = [car.halfW, car.height, car.halfL];
      let near = 0, far = hit.t;
      for (let k = 0; k < 3 && near <= far; k++) {
        let a = (lo[k] - o[k]) / (d[k] || 1e-9), b = (hi[k] - o[k]) / (d[k] || 1e-9);
        if (a > b) [a, b] = [b, a];
        near = Math.max(near, a);
        far = Math.min(far, b);
      }
      if (near <= far && near > 0 && near < hit.t) Object.assign(hit, { t: near, type: 'car', target: car });
    }
    const bone = new THREE.Vector3();
    for (const ped of crowd.peds) {
      if (ped === except) continue;
      if (ped.ragdoll) {
        // lying down: the body is wherever its bones are
        if (Math.hypot(ped.pos.x - origin.x, ped.pos.z - origin.z) > hit.t + 2) continue;
        for (const [name, radius] of [['Head', 0.13], ['Spine2', 0.2], ['Pelvis', 0.19], ['L_Calf', 0.11], ['R_Calf', 0.11], ['L_Forearm', 0.09], ['R_Forearm', 0.09]]) {
          ped.person.bones[name].getWorldPosition(bone).sub(origin);
          const along = bone.dot(dir), miss = bone.lengthSq() - along * along;
          if (along <= 0 || miss > radius * radius) continue;
          const t = along - Math.sqrt(radius * radius - miss);
          if (t < hit.t) Object.assign(hit, { t, type: 'ped', target: ped, head: name === 'Head' });
        }
        continue;
      }
      const t = rayCapsule(origin, dir, ped.pos.x, ped.pos.z, ped.pos.y, ped.alive ? 1.82 : 0.4, ped.alive ? 0.34 : 0.6);
      if (t < hit.t) Object.assign(hit, { t, type: 'ped', target: ped, head: origin.y + dir.y * t - ped.pos.y > 1.52 });
    }
    return hit;
  }
}

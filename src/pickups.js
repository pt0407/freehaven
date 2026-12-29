// Things lying about to walk over, the counters that sell things, what can be
// taken off someone who is down, and the trouble that breaks out on the streets
// while nothing else is going on.
import * as THREE from 'three';
import { pick } from './util.js';
import { HELMET, ITEMS, VESTS } from './gear.js';

// where the fixed ones sit: a named place and how far along its pavement
const FIXED = [['home', 'health', 3], ['gym', 'health', -4], ['park', 'health', 6], ['movers', 'armor', 5], ['tower', 'armor', -5],
  ['garage', 'ammo', -5], ['pawn', 'ammo', -6], ['square', 'ammo', 4], ['cemetery', 'cash', 2], ['lawyer', 'cash', -3], ['arrive', 'cash', -6]];
const item = (id, cost) => ({ name: ITEMS[id].name, cost, give: (g) => g.player.stock(id) });
const vest = (kind, cost) => ({ name: VESTS[kind].name, cost, give: (g) => {
  const p = g.player;
  if (p.vest?.kind === kind && p.vest.hp >= 100) return false;
  return (p.vest = { kind, hp: 100 });
} });
// where each counter is: a named place and how far along its pavement
const COUNTERS = [
  { name: 'DEE’S COUNTER', place: 'pawn', along: 3, colour: 0x4ade80, letter: '$', stock: [
    { name: 'Pistol rounds ×36', cost: 60, give: (g) => g.player.give(1, 36) },
    { name: 'Rifle rounds ×90', cost: 150, give: (g) => g.player.give(2, 90) },
    { name: 'Shotgun shells ×14', cost: 90, give: (g) => g.player.give(3, 14) },
    vest('soft', 250),
    vest('plate', 700),
    { name: HELMET.name, cost: 400, give: (g) => !(g.player.helmet?.hp >= 100) && (g.player.helmet = { hp: 100 }) },
    { name: 'Throwing axes, full set', cost: 120, give: (g) => g.arsenal.counts < 6 && (g.arsenal.counts = 6) },
  ] },
  { name: 'PHARMACY', place: 'lawyer', along: 6, colour: 0x67e8f9, letter: '+', stock: [item('bandage', 25), item('medkit', 120), item('painkillers', 45)] },
  { name: 'BODEGA', place: 'home', along: -11, colour: 0xfbbf24, letter: 'B', stock: [item('food', 8), item('drink', 5), item('bandage', 30), item('painkillers', 55)] },
  { name: 'HOT DOG CART', place: 'park', along: -7, colour: 0xf97316, letter: 'H', stock: [item('food', 6), item('drink', 4)] },
];
const $ = (id) => document.getElementById(id);

function shape(kind) {
  const group = new THREE.Group();
  const mat = (color, glow = 0.55) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.5 });
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    group.add(b);
  };
  if (kind === 'health') {
    box(0.42, 0.42, 0.16, mat(0xf4f4f4, 0.3));
    box(0.28, 0.09, 0.19, mat(0xe02b2b));
    box(0.09, 0.28, 0.19, mat(0xe02b2b));
  } else if (kind === 'armor') {
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 6).rotateX(Math.PI / 2), mat(0x2f7fe0));
    group.add(shield);
  } else if (kind === 'ammo') {
    box(0.4, 0.24, 0.24, mat(0x55662e, 0.3));
    for (const x of [-0.12, 0, 0.12]) box(0.06, 0.14, 0.06, mat(0xd9a93c), x, 0.18);
  } else {
    box(0.4, 0.06, 0.2, mat(0x45b35a));
    box(0.4, 0.06, 0.2, mat(0x3a9c4d), 0.03, 0.07, 0.02);
  }
  return group;
}

export class Pickups {
  constructor(game, places) {
    this.game = game;
    this.items = [];
    this.clock = 0;
    this.wait = 40;
    this.gang = null;
    this.open = null;
    for (const [place, kind, along] of FIXED) {
      if (!places[place]) continue;
      const at = game.story.spotAt(place, along);
      this.drop(kind, at.x, at.z, 0);
    }
    this.near = null;
    this.counters = [];
    for (const c of COUNTERS) {
      if (!places[c.place]) continue;
      const at = game.story.spotAt(c.place, c.along);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.55, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: c.colour, transparent: true, opacity: 0.85, depthWrite: false }));
      ring.position.set(at.x, game.world.heightAt(at.x, at.z) + 0.07, at.z);
      game.scene.add(ring);
      this.counters.push({ ...c, x: at.x, z: at.z });
    }
  }

  // once: 1 for a thing that is gone when taken, 0 for one that comes back
  drop(kind, x, z, once = 1, worth = 0) {
    const mesh = shape(kind);
    const y = this.game.world.floorAt(x, z);
    mesh.position.set(x, y + 0.55, z);
    this.game.scene.add(mesh);
    this.items.push({ kind, mesh, x, y, z, once, worth, away: 0, age: 0 });
    // too much loot lying about: the oldest goes
    const loose = this.items.filter((i) => i.once);
    if (loose.length > 24) this.#remove(loose[0]);
  }

  #remove(item) {
    item.mesh.removeFromParent();
    item.mesh.traverse((o) => o.geometry?.dispose());
    const i = this.items.indexOf(item);
    if (i >= 0) this.items.splice(i, 1);
  }

  #take(item) {
    const g = this.game, p = g.player;
    if (item.kind === 'health') {
      // used on the spot if badly hurt, otherwise put in the bag
      if (p.health < 60) { p.health = Math.min(100, p.health + 45); p.bleeding = 0; g.hud.toast('First aid'); }
      else if (p.stock('medkit')) g.hud.toast('First aid kit, in the bag');
      else return false;
    } else if (item.kind === 'armor') {
      if (p.armor >= 100) return false;
      p.armor = 100;
      g.hud.toast('Body armour');
    } else if (item.kind === 'ammo') {
      const got = [p.give(1, 24), p.give(2, 45), p.give(3, 7)];
      if (!got.some(Boolean)) return false;
      g.hud.toast('Ammunition');
    } else g.earn(item.worth || 40 + Math.floor(Math.random() * 90), 'Picked up');
    g.sound.tone(880, 0.12, 0.08, 1320);
    return true;
  }

  marks() {
    const list = this.counters.map((c) => ({ x: c.x, z: c.z, colour: c.colour, letter: c.letter, name: c.name }));
    if (this.gang?.foes.some((f) => f.fighting)) list.push({ x: this.gang.x, z: this.gang.z, colour: 0xff4436, letter: '✕', name: 'TROUBLE' });
    return list;
  }

  // a number key while a counter is open
  buy(n) {
    if (!this.open) return false;
    const thing = this.open.stock[n - 1];
    if (!thing) return true;
    const g = this.game;
    if (g.money < thing.cost) g.hud.toast('Not enough money');
    else if (!thing.give(g)) g.hud.toast('You are full up');
    else {
      g.money -= thing.cost;
      g.keep();
      g.sound.cash();
      g.hud.toast(`${thing.name}  −$${thing.cost}`);
    }
    return true;
  }

  #shop() {
    const p = this.game.player;
    const near = (!p.car && !p.dead && this.counters.find((c) => Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 1.8)) || null;
    if (near === this.open) return;
    this.open = near;
    const el = $('shop');
    el.hidden = !near;
    if (!near) return;
    el.textContent = '';
    const title = document.createElement('b');
    title.textContent = near.name;
    el.append(title);
    near.stock.forEach((thing, i) => {
      const row = document.createElement('div');
      row.innerHTML = `<kbd>${i + 1}</kbd><i></i>`;
      row.lastChild.textContent = thing.name;
      const price = document.createElement('span');
      price.textContent = `$${thing.cost}`;
      row.append(price);
      el.append(row);
    });
  }

  // someone who is down has pockets
  #body() {
    const p = this.game.player;
    if (p.car || p.dead) return null;
    return this.game.crowd.peds.find((q) => !q.looted && !q.fighting && !q.rising
      && Math.hypot((q.ragdoll?.at.x ?? q.pos.x) - p.pos.x, (q.ragdoll?.at.z ?? q.pos.z) - p.pos.z) < 1.3) || null;
  }

  // E over a body; false if there is none
  search() {
    const g = this.game, p = g.player, ped = this.near;
    if (!ped || p.using) return false;
    const at = ped.ragdoll ? ped.ragdoll.at.clone() : ped.pos.clone();
    p.yaw = p.camYaw = Math.atan2(at.x - p.pos.x, at.z - p.pos.z);
    p.using = { id: 'search', t: 0, time: 1.8, words: 'Searching', at, done: () => this.#takeFrom(ped) };
    return true;
  }

  #takeFrom(ped) {
    const g = this.game, p = g.player, got = [];
    ped.looted = true;
    const chance = (c) => Math.random() < c;
    const some = (id, c, n = 1) => { if (chance(c) && p.stock(id, n)) got.push(ITEMS[id].name.toLowerCase()); };
    const role = ped.cop ? 'police' : ped.role || (ped.hostile || ped.provoked ? 'gang' : 'civilian');
    if (role === 'police') {
      if (chance(0.85) && p.give(1, 12 + Math.floor(Math.random() * 13))) got.push('pistol rounds');
      some('bandage', 0.5);
      if (chance(0.35) && p.armor < 40) { p.vest = { kind: 'soft', hp: 45 + Math.floor(Math.random() * 40) }; got.push('their vest'); }
      g.police.offence('loot');
    } else if (role === 'medic') {
      some('bandage', 1, 2);
      some('medkit', 0.6);
      some('painkillers', 0.6);
    } else if (role === 'construction' || role === 'fire' || role === 'delivery') {
      some('food', 0.45);
      some('drink', 0.35);
      some('bandage', 0.25);
    } else if (role === 'gang') {
      if (chance(0.5) && p.give(1, 8 + Math.floor(Math.random() * 10))) got.push('pistol rounds');
      some('painkillers', 0.3);
      some('drink', 0.25);
    } else {
      some('food', 0.12);
      some('drink', 0.1);
      some('painkillers', 0.08);
    }
    const cash = chance(0.75) ? Math.round(role === 'gang' ? 40 + Math.random() * 90 : role === 'business' ? 30 + Math.random() * 140 : 5 + Math.random() * 45) : 0;
    const things = got.join(', ');
    if (cash) g.earn(cash, things ? `Found ${things} and` : 'Found');
    else g.hud.toast(things ? `Found ${things}` : 'Nothing on them');
  }

  #prompt() {
    const g = this.game, p = g.player;
    if (!p.using) this.near = this.#body();
    if ((this.looked = (this.looked || 0) + 1) % 20 === 0) this.cab = !p.car && !!g.taxi.passing();
    const words = p.using ? `${p.using.words}…  ${Math.round(p.using.t / p.using.time * 100)}%` : this.near && !g.story.offered ? 'E   Search' : !p.car && !p.deed && !p.dead ? g.routines?.words() || (this.cab ? 'Y   Wave down the cab' : '') : '';
    if (words) g.hud.prompt(words);
    else if (this.prompted) g.hud.prompt('');
    this.prompted = !!words;
  }

  // movers leaning on someone's door: beat them off for what they carry
  #trouble(dt) {
    const g = this.game, p = g.player;
    if (this.gang) {
      const gang = this.gang;
      const d = Math.hypot(p.at.x - gang.x, p.at.z - gang.z);
      // (someone driving by is none of their business, and they would only end up under him)
      if (!gang.hot && d < 20 && !p.dead && !p.car) {
        gang.hot = true;
        gang.foes.forEach((f, i) => { if (f.fighting) g.story.provoke(f, i === 0 && Math.random() < 0.6); });
        g.hud.toast('“Keep walking. This is not your building.”');
      }
      if (gang.foes.every((f) => !f.fighting)) {
        if (gang.hot) { g.earn(150 + gang.foes.length * 30, 'Block held'); g.pickups.drop('ammo', gang.x, gang.z, 1); }
        this.#disband();
      } else if (d > 190 || p.dead || g.story.busy) this.#disband();
      return;
    }
    if (g.story.busy || g.jobs.job || g.police.level) return;
    if ((this.wait -= dt) > 0) return;
    this.wait = 70 + Math.random() * 60;
    const spot = g.crowd.spot(p.at, 30, 62);
    if (!spot) return;
    const foes = [];
    for (let i = 0; i < 3; i++) {
      const f = g.crowd.add(g.cast.make(pick(['male_adult_03', 'male_adult_05', 'male_adult_11']), 'gang'), spot.x + (i - 1) * 1.1, spot.z + (i % 2) * 0.9);
      f.keep = true;
      f.hp = 70;
      f.role = 'gang';
      f.yaw = Math.random() * 7;
      f.brain = g.crossfire.loiter(i === 0 && Math.random() < 0.7);
      foes.push(f);
    }
    this.gang = { x: spot.x, z: spot.z, foes, hot: false };
    g.crossfire.begin(spot.x, spot.z, foes);
    g.hud.toast('Trouble on the block: the red mark on your map');
  }

  #disband() {
    for (const f of this.gang.foes) { f.keep = false; f.brain = null; f.hostile = false; f.after = null; f.prey = null; }
    this.game.crossfire.end();
    this.gang = null;
  }

  update(dt) {
    const p = this.game.player;
    this.clock += dt;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.away > 0) {
        if ((item.away -= dt) <= 0) item.mesh.visible = true;
        continue;
      }
      if (item.once && (item.age += dt) > 60) { this.#remove(item); continue; }
      const dx = p.at.x - item.x, dz = p.at.z - item.z, d = dx * dx + dz * dz;
      item.mesh.visible = d < 6400;
      if (!item.mesh.visible) continue;
      item.mesh.rotation.y += dt * 1.8;
      item.mesh.position.y = item.y + 0.55 + Math.sin(this.clock * 2.6 + i) * 0.08;
      const reach = p.car ? (item.kind === 'cash' ? 2.4 : 0) : 1.1;
      if (p.dead || d > reach * reach || !this.#take(item)) continue;
      if (item.once) this.#remove(item);
      else { item.away = 90; item.mesh.visible = false; }
    }
    this.#shop();
    this.#prompt();
    if (!this.game.story.inPrologue) this.#trouble(dt);
  }
}

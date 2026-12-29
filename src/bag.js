// What he has on him. I opens it: the world slows, the camera comes round to the
// front of him, and everything he carries is laid out beside him, photographed.
import * as THREE from 'three';
import { WEAPONS } from './arsenal.js';
import { ITEMS, VESTS } from './gear.js';
import { settings } from './settings.js';
import { DEGREES } from './town.js';
import { MODELS } from './cargen/models.js';

const eye = new THREE.Vector3(), way = new THREE.Vector3(), to = new THREE.Vector3();
const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const ABOUT = {
  bandage: 'Stops bleeding. Two seconds with both hands.', medkit: 'Sets bones, stops blood, puts back most of your health.', painkillers: 'A bad leg or arm stops slowing you for a minute.',
  food: 'Kraut, mustard, still warm. Eat it a bite at a time.', drink: 'Your wind back at once, and a while of not losing it.',
  pistol: 'Fits under a jacket. Twelve in the magazine.', rifle: 'Carries down a whole street, through a car door, and through a soft vest.', shotgun: 'Settles things at arm’s length. Little use past thirty metres.',
  bat: 'Two hands. Knocks people down rather than out.', crowbar: 'Opens doors and heads.', knife: 'Quiet. From behind it is over at once.', machete: 'Slower than the knife, and it takes things off.', axe: 'Heavy, slow, final.', hatchet: 'Thrown. Walk over them to have them back.',
};
const KIT = {
  spoon: ['Mess hall spoon', 'The mortar round a vent is older than you are.'], cutters: ['Bolt cutters', 'For wire. They will not fit under a shirt: keep out of sight.'], gate: ['Gate keys', 'One of these opens the front gate.'], card: ['Officer’s keycard', 'Opens the staff room and the staff gate.'],
  rope: ['Knotted sheets', 'Long enough for one storey and a bit.'], sack: ['Laundry sack', 'Big enough to lie under in the back of a van.'],
};

export class Bag {
  constructor(game) {
    this.game = game;
    this.open = false;
    this.at = 0;
    this.turn = 0;
    this.el = document.createElement('div');
    this.el.id = 'bagpage';
    this.el.hidden = true;
    document.body.append(this.el);
  }

  toggle() { if (this.open) this.close(); else this.show(); }

  show() {
    const g = this.game;
    if (this.open || g.player.dead || g.hud.big || g.phone.open || g.booking.active || g.capture.active || g.wheel.open) return;
    this.open = true;
    g.keys.clear();
    g.mouse.fire = g.mouse.aim = false;
    document.body.classList.add('bagged');
    this.el.hidden = false;
    this.lines = this.#list();
    this.at = Math.min(this.at, this.lines.length - 1);
    this.#draw();
    document.exitPointerLock?.();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.el.hidden = true;
    document.body.classList.remove('bagged');
    this.game.renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  }

  // everything there is to show: { group, id, pic, name, about, count, act: [words, fn], bar }
  #list() {
    const g = this.game, p = g.player, out = [], job = g.ops.job, jailed = job?.id === 'jail';
    WEAPONS.forEach((w, i) => {
      if (!i || p.locked(i)) return;
      const note = w.mag ? `${p.mags[i]} | ${p.ammo[i]}` : w.kind === 'throw' ? `×${g.arsenal.counts}` : '';
      out.push({ group: 'Weapons', id: w.id, pic: w.id, name: w.name, about: ABOUT[w.id], count: note, held: p.weapon === i, act: p.weapon === i ? ['Put away', () => p.select(0)] : ['Take in hand', () => p.select(i)] });
    });
    for (const [id, n] of Object.entries(p.items)) if (n > 0) out.push({ group: 'Medicine and food', id, pic: id, name: ITEMS[id].name, about: ABOUT[id], count: `×${n}`, act: [id === 'food' ? 'Eat' : id === 'drink' ? 'Drink' : 'Use', () => p.consume(id)], drop: () => { p.items[id]--; } });
    if (p.vest) out.push({ group: 'Worn', id: 'vest', pic: p.vest.kind === 'plate' ? 'platevest' : 'softvest', name: VESTS[p.vest.kind].name, about: p.vest.kind === 'plate' ? 'Stops rifle rounds until the plates go. A little slow in it.' : 'Stops a pistol. Does very little about a rifle.', bar: p.vest.hp });
    if (p.helmet) out.push({ group: 'Worn', id: 'helmet', pic: 'helmet', name: 'Ballistic helmet', about: 'The one place a vest does not cover.', bar: p.helmet.hp });
    out.push({ group: 'Worn', id: 'mask', pic: 'mask', name: g.disguise.masked ? 'Bandana, on' : 'Bandana', about: 'Nobody can say what your face looked like. Everybody remembers the bandana.', held: g.disguise.masked, act: [g.disguise.masked ? 'Take it off' : 'Tie it on', () => g.disguise.toggleMask()] });
    if (job) for (const id of Object.keys(KIT)) if (job.have[id]) out.push({ group: 'For the job', id, pic: id, name: KIT[id][0], about: KIT[id][1] });
    if (job?.have.uniform) out.push({ group: 'For the job', id: 'uniform', pic: 'uniform', name: 'Officer’s uniform', about: 'You are wearing it. Walk, and keep your face turned away.', held: true });
    if (job?.bag > 0) out.push({ group: 'For the job', id: 'haul', pic: /jewel/.test(job.id) ? 'jewels' : /vault|bank/.test(job.id) ? 'gold' : 'cash', name: 'The take', about: 'Yours once you are out of the door.', count: money(job.bag) });
    if (!jailed) {
      const { life } = g.town, ride = MODELS[g.ride.kind];
      out.push({ group: 'Pockets', id: 'wallet', pic: 'wallet', name: 'Wallet', about: g.ops.owed ? `${money(g.money)} on you. ${money(g.ops.owed)} owed to the bondsman.` : `${money(g.money)} on you.`, count: money(g.money) });
      out.push({ group: 'Pockets', id: 'phone', pic: 'phone', name: 'Phone', about: 'Maps, Vrooma, messages.', act: ['Take it out', () => g.phone.toggle()] });
      out.push({ group: 'Pockets', id: 'carkey', pic: 'carkey', name: `Car keys${ride?.name ? `, ${ride.name}` : ''}`, about: 'Have it brought round to the nearest kerb.', act: g.player.car ? null : ['Send for the car', () => g.bringCar()] });
      for (const d of life.degrees) out.push({ group: 'Pockets', id: `degree-${d}`, pic: 'diploma', name: `Degree: ${DEGREES[d].name}`, about: 'Opens the better-paid jobs.' });
    }
    return out;
  }

  #draw() {
    const { lines, el, game } = this;
    el.textContent = '';
    const add = (parent, tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; parent.append(e); return e; };
    const page = add(el, 'section'), top = add(page, 'header');
    add(top, 'h2', '', 'On you');
    add(top, 'span', 'sum', game.ops.job?.id === 'jail' ? 'The rest is in a property box at the gate' : money(game.money));
    const list = add(page, 'div', 'list');
    let group = null, grid = null;
    lines.forEach((q, i) => {
      if (q.group !== group) { group = q.group; add(list, 'h3', '', group); grid = add(list, 'div', 'grid'); }
      const b = add(grid, 'button', i === this.at ? 'on' : '');
      const pic = game.stills.copy(q.pic, () => { if (this.open) this.#fill(q, b); });
      if (pic) b.append(pic);
      if (q.count) add(b, 'em', '', q.count);
      if (q.held) add(b, 'i', 'held');
      if (q.bar != null) { const t = add(b, 'u'); add(t, 's').style.width = `${Math.max(4, Math.min(100, q.bar))}%`; }
      b.title = q.name;
      b.addEventListener('mouseenter', () => { if (this.at !== i) { this.at = i; this.#mark(); } });
      b.addEventListener('click', () => { this.at = i; this.#do(); });
    });
    this.foot = add(page, 'footer');
    this.#mark();
  }

  #fill(q, b) { const pic = this.game.stills.copy(q.pic); if (pic && !b.querySelector('canvas')) b.prepend(pic); }

  #mark() {
    const q = this.lines[this.at], buttons = [...this.el.querySelectorAll('.grid button')];
    buttons.forEach((b, i) => b.classList.toggle('on', i === this.at));
    buttons[this.at]?.scrollIntoView({ block: 'nearest' });
    this.foot.innerHTML = '';
    if (!q) return;
    const words = document.createElement('div');
    words.innerHTML = '<b></b><p></p>';
    words.firstChild.textContent = q.name;
    words.lastChild.textContent = q.about || '';
    const keys = document.createElement('nav');
    for (const [code, text] of [[q.act && 'KeyE', q.act?.[0]], [q.drop && 'KeyX', 'Throw away'], ['KeyI', 'Close']]) {
      if (!code) continue;
      const s = document.createElement('span');
      s.innerHTML = '<kbd></kbd><span></span>';
      s.firstChild.textContent = settings.name(code);
      s.lastChild.textContent = text;
      keys.append(s);
    }
    this.foot.append(words, keys);
  }

  #do() {
    const q = this.lines[this.at];
    if (!q?.act) return;
    const stay = q.group === 'Weapons' || q.id === 'mask';
    if (!stay) this.close();
    q.act[1]();
    this.game.sound.ping?.();
    if (stay) { this.lines = this.#list(); this.#draw(); }
  }

  // up and down go to the nearest card in the next row, whatever group it is in
  #step(dx, dy) {
    const cards = [...this.el.querySelectorAll('.grid button')].map((b) => b.getBoundingClientRect()), me = cards[this.at];
    if (!me) return;
    if (dx) { this.at = (this.at + dx + cards.length) % cards.length; this.#mark(); return; }
    let best = -1, gap = 1e9;
    cards.forEach((c, i) => { const down = (c.top - me.top) * dy; if (down < 8) return; const d = down * 3 + Math.abs(c.left - me.left); if (d < gap) { gap = d; best = i; } });
    if (best >= 0) { this.at = best; this.#mark(); }
  }

  key(code) {
    if (code === 'Escape' || code === 'KeyI' || code === 'Tab') this.close();
    else if (code === 'KeyA' || code === 'ArrowLeft') this.#step(-1, 0);
    else if (code === 'KeyD' || code === 'ArrowRight') this.#step(1, 0);
    else if (code === 'KeyW' || code === 'ArrowUp') this.#step(0, -1);
    else if (code === 'KeyS' || code === 'ArrowDown') this.#step(0, 1);
    else if (code === 'KeyE' || code === 'Enter') this.#do();
    else if (code === 'KeyX') { const q = this.lines[this.at]; if (q?.drop) { q.drop(); this.lines = this.#list(); this.at = Math.min(this.at, this.lines.length - 1); this.#draw(); } }
  }

  // round to the front of him, and he stands to the left of the frame
  frame(camera) {
    // by the clock on the wall: the world has been slowed
    const now = performance.now(), dt = Math.min(0.05, (now - (this.was || now)) / 1000), p = this.game.player, want = this.open && !p.car ? 1 : 0;
    this.was = now;
    this.turn += (want - this.turn) * Math.min(1, dt * 9);
    if (this.turn < 0.02) { this.turn = want ? 0.02 : 0; return; }
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), y = p.pos.y;
    // his right is the left of the picture from in front of him
    way.set(fx * 2.7 - fz * -0.35, 0.36, fz * 2.7 + fx * -0.35);
    eye.set(p.pos.x, y + 1.15, p.pos.z);
    const long = way.length(), clear = this.game.world.rayWalls(eye, to.copy(way).normalize(), long);
    way.setLength(Math.max(0.9, Math.min(long, clear - 0.25)));
    const k = this.turn * this.turn * (3 - 2 * this.turn), side = 0.72 * way.length() / 2.7;
    camera.position.lerp(to.copy(eye).add(way), k);
    // looking past him, to the side the page is on
    const m = this.look ||= new THREE.PerspectiveCamera(), aim = eye.clone().add(new THREE.Vector3(fz * side, -0.12, -fx * side));
    m.position.copy(camera.position); m.lookAt(aim);
    camera.quaternion.slerp(m.quaternion, k);
  }
}

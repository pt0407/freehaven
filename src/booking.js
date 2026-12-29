// Taken in. From the cuffs in the street to the station: his picture against the
// height chart, front and side, then the charge sheet, and there he says what it
// is to be: bail, now, or the time. Nothing of it can be walked out of, and the
// sentence is on the books before he has chosen, so closing the game is no way out.
import * as THREE from 'three';
import { buildMap } from './maps.js';
import { setHand, curl } from './holds.js';
import { down } from './prison/sentence.js';
import { clamp, wrap } from './util.js';

const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const smooth = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const at = new THREE.Vector3(), V = (x, y, z) => new THREE.Vector3(x, y, z);
const FRONT = 3.1, SIDE = 5.1, SHEET = 6;       // when the camera flashes, and when the sheet comes up

// the room, for maps.js: the chart on the far wall, the camera on its stand, a desk
export const ROOM = { size: [7.4, 6.4], seed: 23, build(p) {
  const PAINT = 0xb9beb6, z = 6.2;
  p.shell(PAINT, 'tiles');
  // the chart: a pale board ruled every inch or two, feet marked down both sides
  p.box(1.9, 2.3, 0.03, 0xdfe0da, 0, 0.35, z - 0.02);
  for (let inch = 48; inch <= 84; inch += 2) {
    const y = inch * 0.0254, foot = inch % 12 === 0, half = inch % 6 === 0;
    p.box(foot ? 1.86 : half ? 1.7 : 1.5, foot ? 0.014 : 0.006, 0.006, foot ? 0x1b1d20 : 0x4a4e52, 0, y, z - 0.04);
    if (half) for (const s of [-1, 1]) p.signs.push({ x: s * 0.8, y: y + 0.045, z: z - 0.046, yaw: Math.PI, w: 0.19, h: 0.075, style: 'chart', lines: [`${Math.floor(inch / 12)}'${inch % 12}"`] });
  }
  p.box(1.1, 0.004, 0.42, 0xd1b13a, 0, 0.004, z - 0.72);
  // the camera and its lamp
  for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5; p.rod(0.014, 1.3, 0x1a1b1e, Math.sin(a) * 0.16, 0, 3.05 + Math.cos(a) * 0.16, 'shine', 6); }
  p.box(0.17, 0.13, 0.12, 0x141518, 0, 1.36, 3.05, 0, 'shine'); p.rod(0.045, 0.02, 0x0b0c0e, 0, 1.4, 3.15, 'shine', 18);
  p.box(0.62, 0.42, 0.05, 0xf4f1e6, -1.5, 2.05, 2.5, 0.4, 'glow'); p.box(0.7, 0.5, 0.05, 0x17181b, -1.515, 2.01, 2.46, 0.4); p.rod(0.018, 2, 0x1a1b1e, -1.52, 0, 2.43, 'shine', 8);
  // the desk, and what is on it
  p.model('desk', -2.6, 3.6, Math.PI / 2); p.model('officechair', -3.1, 3.6, Math.PI / 2, { solid: false }); p.model('filing', -3.2, 5.7, Math.PI / 2); p.model('filing', -3.2, 5.2, Math.PI / 2);
  p.model('bench', 3, 4.6, -Math.PI / 2); p.model('watercooler', 3.2, 2.2, -Math.PI / 2); p.model('whiteboard', 3.55, 3.4, -Math.PI / 2, { solid: false });
  p.box(1.8, 0.09, 0.02, 0x22313a, 0, 2.86, z - 0.03);
  p.spawn = [0, z - 0.72, Math.PI];
  p.exit = null;
} };

export class Booking {
  constructor(game) {
    this.game = game;
    this.now = null;
    const el = this.el = document.createElement('div');
    el.id = 'booking';
    el.hidden = true;
    document.body.append(el);
    this.flash = document.createElement('div');
    this.flash.id = 'flashbulb';
    document.body.append(this.flash);
  }

  get active() { return !!this.now; }

  // `stars` as he was taken. The screen is black when this is called
  start(stars) {
    if (this.now) return;
    const g = this.game, s = g.ops.charge(stars), back = g.ops.steps();
    g.police.clear();
    if (!g.story.dark) g.story.cut('TAKEN IN', `${s.south ? 'Fulmont County Sheriff' : 'Harbor County Police'}`);
    const n = this.now = { s, t: -1.2, back, shots: [], pick: 0, no: `${String(g.clock.day).padStart(3, '0')}-${String(s.seed).padStart(6, '0').slice(0, 5)}`, when: g.clock.text() };
    // between two frames: this one is still out in the street, and draws what that needs
    setTimeout(() => this.#enter(n), 60);
  }

  #enter(n) {
    const g = this.game, p = g.player, room = n.room = buildMap('booking', 9000, 9720, ROOM);
    room.run = this;
    g.ops.sentence = n.s;
    g.town.enterMap(room, n.back);
    g.keep();
    n.officer = g.crowd.add(g.cast.make('police_male_04'), room.cx - 1.55, room.cz + 4.7);
    Object.assign(n.officer, { keep: true, yaw: 0.9, brain: (o, dt) => { o.walkTo(o.pos.x, o.pos.z, 0, dt, g.world); o.person.play('waiting', 0.4); } });
    n.board = this.#slate(n);
    p.person.root.parent.add(n.board);
    p.select(0);
    document.body.classList.add('booked');
  }

  // the board he holds: whose he is, the number, the day
  #slate(n) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = 384; c.height = 256;
    g.fillStyle = '#15171a'; g.fillRect(0, 0, 384, 256);
    g.strokeStyle = '#5d6165'; g.lineWidth = 7; g.strokeRect(4, 4, 376, 248);
    g.fillStyle = '#f0eee6'; g.textAlign = 'center';
    [[n.s.south ? 'FULMONT CO. SHERIFF' : 'HARBOR CO. POLICE', 30, 58], [n.no, 62, 132], [`DAY ${this.game.clock.day}   ${n.when}`, 30, 186], [n.s.level, 24, 226]]
      .forEach(([words, size, y]) => { g.font = `700 ${size}px "DIN Condensed", "Arial Narrow", Arial, sans-serif`; g.fillText(words, 192, y, 350); });
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const face = new THREE.MeshStandardMaterial({ map, roughness: 0.6 }), edge = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.012), [edge, edge, edge, edge, face, edge]);
    m.castShadow = true;
    return m;
  }

  // ---- every step ----

  use() { this.key('KeyE'); return true; }
  get busy() { return true; }
  get unarmed() { return true; }
  contain(camera) { camera.position.y = Math.min(camera.position.y, 3.1); }
  crime() {}

  update() {}          // the room itself has nothing to do: see pose()

  // after his own animation has had its say
  pose(dt) {
    const n = this.now;
    if (!n?.room || n.going) return;
    const g = this.game, p = g.player, person = p.person;
    if (n.t < 0 && n.t + dt >= 0) g.story.uncut();
    // in a hurry: the photographs are still taken, only sooner
    n.t += dt * (n.hurry && !n.sheet ? 4 : 1);
    const turned = smooth(n.t, FRONT + 0.5, FRONT + 1.3);
    p.vel.set(0, 0, 0);
    p.pos.set(n.room.cx, 0, n.room.cz + 5.5);
    p.yaw = Math.PI + turned * Math.PI / 2;
    person.root.rotation.y = p.yaw;
    person.root.position.copy(p.pos);
    person.move(0, 0);
    // both hands on the board, held at the chest
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), rx = -fz, rz = fx, y = 1.16;
    person.root.updateWorldMatrix(true, true);
    n.board.position.set(p.pos.x + fx * 0.27, y, p.pos.z + fz * 0.27);
    n.board.rotation.set(0, p.yaw, 0);
    n.board.rotateX(-0.12);
    for (const [side, s] of [['R', 1], ['L', -1]]) {
      at.set(p.pos.x + fx * 0.25 + rx * s * 0.2, y - 0.07, p.pos.z + fz * 0.25 + rz * s * 0.2);
      setHand(person, side, at, V(-rx * s + fx * 0.5, 0.35, -rz * s + fz * 0.5).normalize(), V(-rx * s, 0, -rz * s), V(rx * s, -0.9, rz * s));
      curl(person, side, [0.35, 0.6, 0.75, 0.8, 0.8], 1);
    }
    for (const [when, i] of [[FRONT, 0], [SIDE, 1]]) if (n.t >= when && !n.shots[i]) this.#snap(i);
    if (n.t > SHEET && !n.sheet) this.#sheet();
  }

  // the bulb goes off, and that is his picture taken
  #snap(i) {
    const g = this.game, n = this.now, c = document.createElement('canvas');
    n.shots[i] = c;
    c.width = 300; c.height = 360;
    n.taking = i;
    this.frame(g.camera);
    g.camera.updateMatrixWorld();
    // nothing of the last shot left in it
    g.look.picture.forget();
    for (let k = 0; k < 3; k++) g.draw();
    const from = g.renderer.domElement, h = from.height * 0.92, w = h * c.width / c.height;
    c.getContext('2d').drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, c.width, c.height);
    n.taking = null;
    this.flash.classList.remove('off');
    void this.flash.offsetWidth;
    this.flash.classList.add('off');
    g.sound.burst(0.09, 0.3, 5200, 900, 'highpass');
    g.sound.tone(2300, 0.5, 0.03, 5200, 0.12);
  }

  // where it is watched from
  frame(camera) {
    const n = this.now;
    if (!n?.room || n.going) return;
    const { cx, cz } = n.room, me = cz + 5.5, t = Math.max(0, n.t);
    let from, to, fov;
    if (n.taking != null) [from, to, fov] = [V(cx, 1.5, me - 1.75), V(cx, 1.47, me), 30];
    else if (t < 2.1) { const k = smooth(t, 0, 2.6); [from, to, fov] = [V(cx + 2.5 - k * 0.5, 1.75, me - 3.7 + k * 0.7), V(cx - 0.35, 1.2, me), 42]; }
    else if (t < SHEET - 0.1) { const k = (t - 2.1) * 0.035; [from, to, fov] = [V(cx + 0.02, 1.5, me - 2.25 + k), V(cx, 1.38, me), 36]; }
    else { const k = smooth(t, SHEET - 0.1, SHEET + 1.4), s = Math.sin(t * 0.25) * 0.06; [from, to, fov] = [V(cx - 1.35 + s, 1.55, me - 2.5 - k * 0.25), V(cx - 0.95, 1.25, me), 44]; }
    const shot = n.taking != null ? 'still' : t < 2.1 ? 'wide' : t < SHEET - 0.1 ? 'near' : 'sheet';
    if (n.shot !== shot) { n.shot = shot; this.game.look.picture.forget(); }
    camera.position.copy(from);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.lookAt(to);
  }

  // ---- the charge sheet ----

  #sheet() {
    const g = this.game, n = this.now, { s } = n, full = g.money >= s.bail, some = down(s), can = g.money >= some;
    n.sheet = true;
    n.choices = [
      full ? { id: 'bail', words: 'Post bail', note: `${money(s.bail)}. You walk out now` }
        : { id: 'bail', words: 'Call a bondsman', note: can ? `${money(some)} now, ${money(s.bail - some)} owed, paid off a piece a day` : `Wants ${money(some)} down. You have ${money(g.money)}`, off: !can },
      { id: 'serve', words: 'Serve the sentence', note: `${s.days} day${s.days > 1 ? 's' : ''} in ${s.name}. There may be other ways out` },
    ];
    n.pick = can ? 0 : 1;
    const { el } = this;
    el.innerHTML = `<header><b>${s.south ? 'Fulmont County Sheriff' : 'Harbor County Police'}</b><span>Booking ${n.no}<br>Day ${g.clock.day}, ${n.when}</span></header>
      <figure></figure>
      <h3>Charged with</h3><ul>${s.charges.map(([w, k]) => `<li><span>${w}</span><em>${k > 1 ? `${k} counts` : ''}</em></li>`).join('')}</ul>
      <dl><div><dt>Held at</dt><dd>${s.name}<small>${s.level.toLowerCase()}</small></dd></div><div><dt>Sentence</dt><dd>${s.days} day${s.days > 1 ? 's' : ''}</dd></div><div><dt>Bail set at</dt><dd>${money(s.bail)}</dd></div></dl>
      <nav>${n.choices.map((c, i) => `<button data-i="${i}" ${c.off ? 'disabled' : ''}><kbd>${i + 1}</kbd><b>${c.words}</b><span>${c.note}</span></button>`).join('')}</nav>`;
    el.querySelector('figure').append(...n.shots);
    for (const b of el.querySelectorAll('button')) {
      b.addEventListener('mouseenter', () => { if (!b.disabled) { n.pick = +b.dataset.i; this.#mark(); } });
      b.addEventListener('click', () => this.#choose(+b.dataset.i));
    }
    el.hidden = false;
    document.exitPointerLock?.();
    this.#mark();
  }

  #mark() { [...this.el.querySelectorAll('button')].forEach((b, i) => b.classList.toggle('on', i === this.now.pick)); }

  key(code) {
    const n = this.now;
    if (!n || n.going) return;
    if (!n.sheet) { if (['Enter', 'Space', 'KeyE'].includes(code) && n.t > 0.5) n.hurry = true; return; }
    if (code === 'Digit1' || code === 'Digit2') this.#choose(+code.slice(-1) - 1);
    else if (['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(code)) { const k = 1 - n.pick; if (!n.choices[k].off) { n.pick = k; this.#mark(); } }
    else if (code === 'KeyE' || code === 'Enter') this.#choose(n.pick);
  }

  #choose(i) {
    const n = this.now, g = this.game, c = n?.choices?.[i];
    if (!c || c.off || n.going) return;
    const { s } = n, bail = c.id === 'bail';
    if (bail && !g.ops.bail(s, false)) return;
    n.going = true;
    // this was a key or a click, which is when a page may take the mouse back
    g.renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
    g.sound.ping();
    this.el.hidden = true;
    g.story.cut(bail ? 'RELEASED' : s.name.toUpperCase(), bail ? 'Bail posted' : `${s.days} day${s.days > 1 ? 's' : ''}`);
    setTimeout(() => this.#leave(bail), 1100);
  }

  #leave(bail) {
    const g = this.game, n = this.now, { s } = n;
    this.now = null;
    document.body.classList.remove('booked');
    n.board.removeFromParent(); n.board.geometry.dispose(); n.board.material[4].map.dispose();
    g.crowd.remove(n.officer);
    g.town.leave();
    g.camera.fov = g.player.fov || g.camera.fov;
    if (bail) { g.ops.sentence = null; g.police.clear(); g.hud.banner('RELEASED', g.ops.owed ? `Out on a bond. ${money(g.ops.owed)} still owed` : 'Bail posted', '#8fd19e', 4); }
    else g.ops.arrest(s);
    g.keep();
    // the prison comes up behind the black card
    setTimeout(() => g.story.uncut(), bail ? 500 : 1500);
  }
}

// The things in a flat that work: a fridge that opens on real shelves, a bed to
// sleep in, a shower, a television, a stove, a sofa, a basin and a lavatory.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SKIES } from './weather.js';

const ease = (k) => k * k * (3 - 2 * k);
const clamp01 = (k) => Math.min(1, Math.max(0, k));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const OUTLETS = ['DUNKERS\'', 'TRADER JIM\'S', 'CITY CYCLE', 'VESELA', 'BRAID BOOKS', 'KEY FEAST'];

function box(list, w, h, d, color, x, y, z, geometry = null) {
  const g = (geometry || new THREE.BoxGeometry(w, h, d)).toNonIndexed();
  g.deleteAttribute('uv');
  g.translate(x, y, z);
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  list.push(g);
}
const rod = (list, r, h, color, x, y, z, sides = 10) => box(list, 0, 0, 0, color, x, y, z, new THREE.CylinderGeometry(r, r, h, sides));

export class Home {
  constructor(town) {
    this.town = town;
    this.game = town.game;
    this.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    this.steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.6 });
    this.pane = new THREE.MeshStandardMaterial({ color: 0xbfd9e0, roughness: 0.55, transparent: true, opacity: 0.55, depthWrite: false });
    this.room = null;
    this.tweens = [];
  }

  #mesh(list, material, parent) {
    for (const g of list) {
      g.computeBoundingBox();
      const c = g.attributes.color;
      if (c && material.opacity === 1) this.solids.push([g.boundingBox.clone(), parent, [c.getX(0), c.getY(0), c.getZ(0)]]);
    }
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.castShadow = mesh.receiveShadow = true;
    for (const g of list) g.dispose();
    parent.add(mesh);
    return mesh;
  }

  #tween(seconds, apply, done) { this.tweens.push({ t: 0, seconds, apply, done }); }

  // room coordinates: x across from the middle, z in from the door
  at(x, z, y = 0) { return V(this.room.cx + x, y, this.room.cz + z); }

  furnish(room, mine) {
    this.room = room;
    this.mine = mine;
    this.tweens.length = 0;
    this.solids = [];
    this.open = false;
    this.watching = null;
    this.seated = false;
    const { w, d } = room;
    const g = new THREE.Group();
    g.position.set(room.cx, 0, room.cz);
    room.group.add(g);
    this.group = g;
    const spot = (kind, x, z, label) => room.spots.push({ kind, x: room.cx + x, z: room.cz + z, label });
    this.#fridge(g, w / 2 - 3.35, d - 0.4);
    this.#bathroom(g, w);
    this.#television(g, w / 2 - 3.6, 2.6);
    // the light has to know about these too
    g.updateMatrixWorld(true);
    for (const [box3, parent, c] of this.solids.splice(0)) {
      const { min, max } = box3.applyMatrix4(parent.matrixWorld);
      room.parts.push([min.x, min.y, min.z, max.x, max.y, max.z, ...c, 0]);
    }
    // the picture on the television
    const tx = room.cx + w / 2 - 3.6 + 0.04;
    room.parts.push([tx, 0.6, room.cz + 2.0, tx + 0.01, 1.22, room.cz + 3.2, 0.16, 0.26, 0.5, 1]);
    spot('shower', -w / 2 + 1.1, 1.35, 'Shower');
    spot('toilet', -w / 2 + 1.75, 0.95, 'Toilet');
    spot('sink', -w / 2 + 2.6, 0.85, 'Basin');
    spot('sofa', w / 2 - 0.95, 1.9, 'Sofa');
    spot('stove', w / 2 - 1.15, d - 1.15, 'Stove');
    spot('wardrobe', -w / 2 + 0.75, d - 3.0, 'Wardrobe');
  }

  // ---- what stands in the room ----

  #fridge(parent, x, z) {
    const shell = [], front = z - 0.35;
    const white = 0xf1f3f4, skin = 0xc9ccd1;
    box(shell, 0.04, 1.9, 0.7, skin, x - 0.355, 0.95, z);
    box(shell, 0.04, 1.9, 0.7, skin, x + 0.355, 0.95, z);
    box(shell, 0.75, 0.06, 0.7, skin, x, 1.87, z);
    box(shell, 0.75, 0.12, 0.7, skin, x, 0.06, z);
    box(shell, 0.67, 0.05, 0.66, white, x, 1.36, z);
    box(shell, 0.67, 1.72, 0.03, white, x, 0.98, z + 0.33);
    for (const y of [0.48, 0.78, 1.08]) box(shell, 0.67, 0.018, 0.58, 0xbfd6e2, x, y, z + 0.02);
    box(shell, 0.67, 0.22, 0.5, 0xd5e6ee, x, 0.25, z + 0.04);
    // the freezer's own door stays shut
    box(shell, 0.75, 0.47, 0.05, skin, x, 1.63, front - 0.02);
    box(shell, 0.03, 0.26, 0.04, 0x55585c, x - 0.27, 1.58, front - 0.065);
    this.#mesh(shell, this.steel, parent);

    this.lamp = new THREE.MeshBasicMaterial({ color: 0x222628 });
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.025, 0.05), this.lamp);
    glow.position.set(x, 1.325, z + 0.2);
    parent.add(glow);

    // the door hangs on its right hand edge
    const hinge = new THREE.Group();
    hinge.position.set(x + 0.375, 0, front);
    parent.add(hinge);
    const leaf = [], shelves = [];
    box(leaf, 0.75, 1.27, 0.055, skin, -0.375, 0.74, -0.028);
    box(leaf, 0.03, 0.46, 0.045, 0x55585c, -0.65, 0.98, -0.08);
    this.#mesh(leaf, this.steel, hinge);
    for (const y of [0.42, 0.8, 1.12]) {
      box(shelves, 0.6, 0.02, 0.09, white, -0.375, y, 0.045);
      box(shelves, 0.6, 0.06, 0.012, white, -0.375, y + 0.035, 0.09);
    }
    for (let i = 0; i < 5; i++) rod(shelves, 0.032, 0.2, [0x8a2d1c, 0x2f6b34, 0xe3a233, 0xd9e6ee, 0x3a2418][i], -0.6 + i * 0.11, 0.54, 0.05);
    for (let i = 0; i < 4; i++) rod(shelves, 0.028, 0.11, [0xd9481f, 0xf0c94a, 0x7a3b32, 0xe9e4d8][i], -0.55 + i * 0.12, 0.87, 0.045);
    this.#mesh(shelves, this.paint, hinge);
    this.hinge = hinge;
    this.larder = new THREE.Group();
    this.larder.position.set(x, 0, z);
    parent.add(this.larder);
    this.fridgeAt = { x, z };
    this.stockFridge();
  }

  get meals() { return this.mine ? this.town.life.meals : this.left ?? (this.left = 1 + Math.floor(Math.random() * 4)); }

  // the shelves hold what there really is
  stockFridge() {
    for (const child of this.larder.children) child.geometry.dispose();
    this.larder.clear();
    const list = [], n = this.meals;
    // staples
    box(list, 0.09, 0.24, 0.09, 0xf4f4f0, -0.22, 1.21, 0.05);
    box(list, 0.092, 0.07, 0.092, 0x2a63b8, -0.22, 1.22, 0.05);
    box(list, 0.24, 0.07, 0.12, 0xb9a98a, 0.14, 1.125, 0);
    for (let i = 0; i < Math.min(12, n); i++) {
      const shelf = i % 6 < 3 ? 0.79 : 0.49, x = -0.2 + (i % 3) * 0.2, z = i < 6 ? -0.08 : 0.14, kind = (i * 5) % 4;
      if (kind === 0) box(list, 0.16, 0.08, 0.15, 0xe8e2d4, x, shelf + 0.045, z);
      else if (kind === 1) box(list, 0.15, 0.06, 0.13, 0x3b7d4a, x, shelf + 0.035, z);
      else if (kind === 2) rod(list, 0.065, 0.13, 0xb4472a, x, shelf + 0.07, z);
      else for (let a = 0; a < 3; a++) box(list, 0, 0, 0, a % 2 ? 0x8cba3a : 0xc1301f, x + (a - 1) * 0.055, shelf + 0.045, z, new THREE.SphereGeometry(0.038, 8, 6));
    }
    if (n) for (let a = 0; a < 7; a++) box(list, 0, 0, 0, 0x5c9a3a, -0.2 + a * 0.065, 0.27, -0.08, new THREE.SphereGeometry(0.05, 6, 5));
    this.#mesh(list, this.paint, this.larder);
  }

  #swing(open) {
    if (this.open === open) return;
    this.open = open;
    const from = this.hinge.rotation.y, to = open ? -1.85 : 0;
    if (!open) this.lamp.color.set(0x222628);
    this.#tween(open ? 0.55 : 0.4, (k) => { this.hinge.rotation.y = from + (to - from) * ease(k); }, () => { if (open) this.lamp.color.set(0xfff6e0); });
    this.game.sound.burst(0.18, open ? 0.14 : 0.1, open ? 700 : 260, 90);
    if (open) this.lamp.color.set(0xfff6e0);
  }

  #bathroom(parent, w) {
    const tile = [], metal = [], left = -w / 2;
    // the stall in the corner: tray, two tiled walls, a head on an arm
    box(tile, 1.0, 0.08, 1.05, 0xe8ecee, left + 0.5, 0.04, 0.53);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 9; j++) box(tile, 0.012, 0.23, 0.2, (i + j) % 2 ? 0xdfe8ea : 0xeef3f4, left + 0.007, 0.2 + j * 0.24, 0.11 + i * 0.21);
    rod(metal, 0.014, 2.1, 0xc9ccd1, left + 0.07, 1.05, 0.5);
    box(metal, 0.36, 0.025, 0.025, 0xc9ccd1, left + 0.24, 2.08, 0.5);
    rod(metal, 0.09, 0.03, 0xc9ccd1, left + 0.42, 2.05, 0.5, 14);
    // the lavatory
    rod(tile, 0.19, 0.4, 0xf6f7f8, left + 1.75, 0.2, 0.42, 16);
    rod(tile, 0.22, 0.04, 0xe3e6e8, left + 1.75, 0.42, 0.42, 16);
    box(tile, 0.44, 0.42, 0.18, 0xf6f7f8, left + 1.75, 0.62, 0.11);
    // basin and glass over it
    rod(tile, 0.09, 0.78, 0xf6f7f8, left + 2.6, 0.39, 0.2, 12);
    box(tile, 0.56, 0.14, 0.4, 0xf6f7f8, left + 2.6, 0.85, 0.22);
    box(tile, 0.42, 0.02, 0.26, 0xb9c2c8, left + 2.6, 0.925, 0.24);
    rod(metal, 0.014, 0.16, 0xc9ccd1, left + 2.6, 0.99, 0.08);
    box(metal, 0.6, 0.8, 0.02, 0xaed4e6, left + 2.6, 1.55, 0.015);
    this.#mesh(tile, this.paint, parent);
    this.#mesh(metal, this.steel, parent);
    for (const [bw, bd, x, z] of [[0.02, 1.05, left + 1.01, 0.53], [1.0, 0.02, left + 0.5, 1.06]]) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.95, bd), this.pane);
      glass.position.set(x, 1.05, z);
      parent.add(glass);
    }
    this.room.walls.push(this.room.cx + left, this.room.cz + 1.06, this.room.cx + left + 1.01, this.room.cz + 1.06, 2);
  }

  #television(parent, x, z) {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 216;
    this.canvas = canvas;
    this.picture = new THREE.CanvasTexture(canvas);
    this.picture.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.67), new THREE.MeshBasicMaterial({ map: this.picture, toneMapped: false }));
    screen.position.set(x + 0.032, 0.91, z);
    screen.rotation.y = Math.PI / 2;
    parent.add(screen);
    this.channel = 0;
    this.clockwork = 0;
    this.#broadcast();
  }

  // one channel after another, made from what has really happened
  #broadcast() {
    const g = this.canvas.getContext('2d'), game = this.game;
    const fill = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    const write = (text, x, y, size, color = '#fff', width = 360) => {
      g.fillStyle = color;
      g.font = `700 ${size}px Arial, sans-serif`;
      g.fillText(text, x, y, width);
    };
    const channel = this.channel % 3;
    if (channel === 0) {
      const story = game.police.headlines?.[Math.floor(this.channel / 3) % Math.max(1, game.police.headlines.length)];
      fill('#10233f', 0, 0, 384, 216);
      fill('#c8102e', 0, 150, 384, 40);
      write('CH 4 NEWS', 14, 30, 22, '#ffd24a');
      write(game.clock.text(), 280, 30, 18);
      write(story ? story.words.toUpperCase() : 'QUIET DAY IN THE EAST VILLAGE', 14, 100, 26);
      write(story ? `${story.where}  ·  ${story.at}` : 'Police report nothing unusual', 14, 132, 18, '#b9c8e0');
      write(story?.about ? `POLICE SEEK: ${story.about}` : 'MORE AT ELEVEN', 14, 177, 19);
    } else if (channel === 1) {
      fill('#2f6fb3', 0, 0, 384, 216);
      write('WEATHER  ·  NEW YORK', 14, 32, 22);
      const hour = game.clock.hour, night = hour < 6 || hour > 19;
      const sky = game.weather.kind;
      g.fillStyle = sky === 'clear' ? (night ? '#e8e6d0' : '#ffd24a') : '#c9d3df';
      g.beginPath(); g.arc(80, 110, 34, 0, 7); g.fill();
      write(`${Math.round(44 + 12 * Math.sin((hour - 9) / 24 * 6.283))}°F`, 150, 128, 54);
      const next = game.weather.forecast()[0];
      write(`${SKIES[sky].name} now  ·  ${String(next.hour).padStart(2, '0')}:00 ${next.name.toLowerCase()}`, 14, 190, 22, '#dbeafe');
    } else {
      const name = OUTLETS[Math.floor(this.channel / 3) % OUTLETS.length];
      fill('#1b1b1f', 0, 0, 384, 216);
      fill('#f2c230', 0, 62, 384, 92);
      write(name, 22, 122, 46, '#1b1b1f', 340);
      write('Just around the corner', 22, 188, 20);
    }
    this.picture.needsUpdate = true;
  }

  // ---- using them ----

  // what the menu offers at a spot; null when it simply happens
  use(spot) {
    const { town, game } = this, me = town.life, mine = this.mine;
    switch (spot.kind) {
      case 'fridge': {
        // stood to the side of the door, out of the light of it
        this.#face(this.fridgeAt.x - 0.66, this.fridgeAt.z - 0.56, 0.85);
        this.#swing(true);
        this.stockFridge();
        return { title: mine ? 'Your fridge' : 'Their fridge', options: [
          ['Eat a meal', `${this.meals} left`, () => this.#eat()],
          ['Drink', '', () => this.#gesture('drink', 1.6, 2, () => { me.energy = Math.min(100, me.energy + 6); game.hud.toast('Cold. Better'); })],
          ['Close the door', '', () => { town.close(); }],
        ] };
      }
      case 'bed':
        if (!mine) return null;
        return { title: 'Bed', options: [
          ['Sleep one hour', '', () => this.#sleep(60)],
          ['Sleep four hours', '', () => this.#sleep(240)],
          ['Sleep eight hours', '', () => this.#sleep(480)],
          ['Sleep until 7 AM', '', () => this.#sleep((7 * 60 - game.clock.minutes + 1440) % 1440 || 1440)],
        ] };
      case 'sofa':
        this.#sit();
        return { title: 'Sofa', options: [
          ['Change the channel', '', () => { this.channel++; this.#broadcast(); game.sound.tone(900, 0.05, 0.04); }],
          ['Watch for an hour', '', () => this.#pass(60, 4, () => { me.energy = Math.min(100, me.energy + 8); }, 'Watching TV')],
          ['Stand up', '', () => town.close()],
        ] };
      case 'stove':
        return { title: 'Stove', options: [['Cook a proper meal', mine ? `${me.meals} in the fridge` : '', () => this.#cook()]] };
      case 'shower':
        return { title: 'Shower', options: [['Take a shower', '10 min', () => this.#shower()]] };
      case 'sink':
        return { title: 'Basin', options: [['Wash your hands and face', '', () => this.#gesture('work_mid', 2.4, 3, () => { this.#clean(); game.hud.toast('Washed'); }, () => this.#water(-this.room.w / 2 + 2.6, 0.24, 1.05, 0.02))]] };
      case 'toilet':
        return { title: 'Toilet', options: [['Use and flush', '', () => this.#pass(5, 2.5, () => { game.sound.burst(0.4, 1.8, 900, 120); game.hud.toast('Flushed'); }, 'A moment', 'idle')]] };
      case 'wardrobe':
        return { title: 'Wardrobe', options: [['Change jacket', '', () => game.hud.toast(`${game.disguise.next()} on`)]] };
    }
    return null;
  }

  // the menu has gone: shut what was open, get up from what was sat on
  closed() {
    if (!this.room) return;
    this.#swing(false);
    if (this.seated && (!this.town.busy || this.town.busy === this.sitting)) this.#stand();
  }

  leave() {
    this.room = null;
    this.tweens.length = 0;
    this.seated = false;
    this.#bed(false);
  }

  #person() { return this.game.player.person; }

  // stand where the job is, facing it
  #face(x, z, yaw) {
    const p = this.game.player;
    p.pos.set(this.room.cx + x, 0, this.room.cz + z);
    p.yaw = yaw;
    p.vel.set(0, 0, 0);
    const root = this.#person().root;
    root.position.copy(p.pos);
    root.rotation.set(0, yaw, 0);
  }

  // a few seconds of doing something, the clock moving `minutes` on
  #gesture(clip, seconds, minutes, done, each, camera) {
    const person = this.#person();
    let left = seconds;
    this.town.act({
      camera,
      run: (dt) => {
        person.play(clip, 0.25);
        person.tick(dt);
        this.game.clock.skip(minutes * dt / seconds);
        each?.(dt);
        this.update(dt);
        return (left -= dt) <= 0;
      },
      done,
    });
  }

  #pass(minutes, seconds, done, words, clip = null) {
    this.game.hud.prompt(`${words}…`);
    const seated = this.seated;
    const camera = seated ? this.sitting.camera : undefined;
    this.#gesture(clip || (seated ? 'sit' : 'idle'), seconds, minutes, () => {
      this.game.hud.prompt('');
      done?.();
      if (this.seated) this.#settle();
    }, () => { if (seated && (this.clockwork += 1) % 45 === 0) { this.channel++; this.#broadcast(); } }, camera);
  }

  #eat() {
    const { town, game } = this, me = town.life;
    if (!this.meals) return game.hud.toast(this.mine ? 'The fridge is empty. Buy groceries' : 'Nothing in here');
    if (this.mine) me.meals--;
    else {
      this.left--;
      if (town.owner?.alive) game.police.offence('robbery', { victim: town.owner });
    }
    this.stockFridge();
    this.#gesture('drink', 2.2, 8, () => {
      me.food = Math.min(100, me.food + 55);
      me.energy = Math.min(100, me.energy + 4);
      game.hud.toast('Fed');
      game.keep();
    });
  }

  #cook() {
    const { town, game } = this, me = town.life, { w, d } = this.room;
    if (this.mine && !me.meals) return game.hud.toast('Nothing to cook. Buy groceries');
    town.close();
    this.#face(w / 2 - 1.15, d - 0.95, 0);
    const x = w / 2 - 1.15, z = d - 0.36;
    const flame = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 20).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4f8dff }));
    const pan = new THREE.Group();
    const iron = [];
    rod(iron, 0.13, 0.035, 0x232427, 0, 0, 0, 18);
    box(iron, 0.022, 0.018, 0.2, 0x1a1a1c, 0, 0.012, -0.22);
    rod(iron, 0.09, 0.01, 0xd99a3a, 0, 0.022, 0, 14);
    this.#mesh(iron, this.steel, pan);
    flame.position.set(x, 0.975, z);
    pan.position.set(x, 1.005, z);
    this.group.add(flame, pan);
    let t = 0;
    this.#gesture('work_table', 4, 25, () => {
      flame.removeFromParent();
      pan.removeFromParent();
      if (this.mine) me.meals--;
      this.stockFridge();
      me.food = 100;
      me.energy = Math.min(100, me.energy + 10);
      game.player.health = Math.min(100, game.player.health + 15);
      game.hud.toast('A proper meal');
      game.keep();
    }, (dt) => {
      t += dt;
      pan.rotation.z = Math.sin(t * 7) * 0.05;
      const p = this.at(x, z, 1.06);
      if (Math.random() < dt * 14) game.fx.smoke.emit(p.x, p.y, p.z, { vy: 0.5, life: 1.3, size: 0.09, grow: 0.3, color: 0xdfe3e6, alpha: 0.25 });
      if (Math.random() < dt * 9) game.sound.burst(0.05, 0.12, 5200, 2400, 'bandpass');
    });
  }

  #water(x, z, y, spread) {
    const fx = this.game.fx, p = this.at(x, z, y);
    for (let i = 0; i < 4; i++) {
      fx.smoke.emit(p.x + (Math.random() - 0.5) * spread, p.y, p.z + (Math.random() - 0.5) * spread,
        { vy: -1.5 - Math.random(), life: spread > 0.1 ? 0.75 : 0.12, size: 0.035, color: 0xcfe6f5, alpha: 0.7, gravity: -7 });
    }
    if (Math.random() < 0.12) this.game.sound.burst(0.08, 0.3, 4200, 2600, 'highpass');
  }

  #shower() {
    const { town, game } = this, { w } = this.room;
    town.close();
    const x = -w / 2 + 0.45;
    this.#face(x, 0.52, Math.PI / 4);
    const person = this.#person();
    let t = 0;
    town.act({
      run: (dt) => {
        t += dt;
        person.play('scratch_head', 0.3);
        person.tick(dt * 0.6);
        this.#water(-w / 2 + 0.42, 0.5, 2.02, 0.22);
        const p = this.at(-w / 2 + 0.5, 0.55, 0.3);
        if (Math.random() < dt * 16) game.fx.smoke.emit(p.x, p.y, p.z, { vx: (Math.random() - 0.5) * 0.4, vy: 0.5, vz: (Math.random() - 0.5) * 0.4, life: 2.2, size: 0.3, grow: 0.5, color: 0xf2f5f6, alpha: 0.18 });
        game.clock.skip(10 * dt / 4.5);
        this.update(dt);
        return t > 4.5;
      },
      camera: (camera) => {
        camera.position.copy(this.at(-w / 2 + 2.5, 2.9, 2.35));
        camera.lookAt(this.at(x, 0.5, 1.15));
      },
      done: () => {
        this.#clean();
        this.#face(-w / 2 + 1.1, 1.5, 0);
        town.life.energy = Math.min(100, town.life.energy + 6);
        game.player.stamina = 100;
        game.hud.toast('Clean');
      },
    });
  }

  // blood and grime go down the drain
  #clean() {
    const person = this.#person();
    for (const entry of person.skin?.meshes || []) entry.uniforms.uCount.value = entry.next = 0;
    this.game.player.bleeding = 0;
    this.town.life.dirt = 0;
  }

  #sit() {
    if (this.seated) return;
    this.seated = true;
    const { w } = this.room;
    this.#face(w / 2 - 0.72, 2.3, -Math.PI / 2);
    const person = this.#person();
    person.play('sit', 0);
    person.tick(0.1);
    person.root.updateWorldMatrix(true, true);
    const hips = person.bones.Pelvis.getWorldPosition(new THREE.Vector3()).y - person.root.position.y;
    this.seatY = 0.55 - hips;
    person.root.position.y = this.seatY;
    this.#settle();
  }

  // stays sat, and the camera behind him, until he gets up
  #settle() {
    const { w } = this.room;
    this.sitting = {
      run: (dt) => {
        if (!this.seated) return true;
        const person = this.#person();
        person.play('sit', 0.3);
        person.tick(dt);
        person.root.position.y = this.seatY;
        this.update(dt);
        return false;
      },
      camera: (camera) => {
        camera.position.copy(this.at(w / 2 - 0.25, 4.3, 1.75));
        camera.lookAt(this.at(w / 2 - 3.4, 2.4, 0.8));
      },
    };
    this.town.act(this.sitting);
  }

  #stand() {
    this.seated = false;
    const { w } = this.room;
    this.#face(w / 2 - 1.2, 1.35, -Math.PI / 2);
  }

  // the clock over a black screen while he is under
  #bed(on, words = '') {
    let el = document.getElementById('rest');
    if (!el) {
      el = document.createElement('div');
      el.id = 'rest';
      el.style.cssText = 'position:absolute;inset:0;background:#000;color:#cfd6e6;display:flex;align-items:center;justify-content:center;font:300 44px/1.4 system-ui,sans-serif;text-align:center;white-space:pre;pointer-events:none;opacity:0';
      document.getElementById('fade').after(el);
    }
    el.style.opacity = String(on);
    el.textContent = words;
  }

  #sleep(minutes) {
    const { town, game } = this, { w, d } = this.room, me = town.life;
    town.close();
    const person = this.#person(), root = person.root;
    this.#face(-w / 2 + 2.15, d - 1.55, -Math.PI / 2);
    person.play('idle', 0);
    person.tick(0.1);
    const from = { p: root.position.clone(), q: root.quaternion.clone() };
    const to = {
      p: this.at(-w / 2 + 1.05, d - 2.0, 0.76),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, Math.PI, 0, 'YXZ')),
    };
    const lie = (k) => {
      const e = ease(clamp01(k));
      root.position.lerpVectors(from.p, to.p, e);
      root.position.y += Math.sin(e * Math.PI) * 0.3;
      root.quaternion.slerpQuaternions(from.q, to.q, e);
    };
    const down = 1.5, dark = 3.6, up = 1.4;
    let t = 0, slept = 0;
    town.act({
      run: (dt) => {
        t += dt;
        if (t < down) lie(t / down);
        else if (t < down + dark) {
          lie(1);
          const step = Math.min(minutes - slept, minutes * dt / (dark - 0.8));
          slept += step;
          game.clock.skip(step);
          me.energy = Math.min(100, me.energy + step * 100 / 450);
          me.food = Math.max(8, me.food - step / 60 * 2.5);
          game.player.health = Math.min(100, game.player.health + step * 100 / 360);
          this.#bed(Math.min(1, (t - down) / 0.5, (down + dark - t) / 0.4 + 0.15), `${game.clock.text()}\n${'z'.repeat(1 + Math.floor(t * 2.5) % 3)}`);
        } else {
          this.#bed(Math.max(0, 0.15 - (t - down - dark)));
          lie(1 - (t - down - dark) / up);
        }
        this.update(dt);
        return t >= down + dark + up;
      },
      camera: (camera) => {
        camera.position.copy(this.at(-w / 2 + 3.5, d - 3.7, 2.55));
        camera.lookAt(this.at(-w / 2 + 1.1, d - 1.2, 0.6));
      },
      done: () => {
        this.#bed(false);
        this.#face(-w / 2 + 2.15, d - 1.55, -Math.PI / 2);
        root.rotation.set(0, -Math.PI / 2, 0);
        game.player.bleeding = 0;
        game.player.stamina = 100;
        game.hud.banner(game.clock.text(), minutes >= 240 ? 'Rested. Game saved' : 'A short sleep. Game saved', '#e8e6df', 3);
        game.keep();
      },
    });
  }

  // the camera while something is being looked into
  camera(camera) {
    if (!this.room || !this.open) return;
    camera.position.copy(this.at(this.fridgeAt.x - 0.2, this.fridgeAt.z - 1.8, 1.72));
    camera.lookAt(this.at(this.fridgeAt.x, this.fridgeAt.z - 0.1, 0.85));
  }

  update(dt) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tween = this.tweens[i];
      const k = clamp01((tween.t += dt) / tween.seconds);
      tween.apply(k);
      if (k < 1) continue;
      this.tweens.splice(i, 1);
      tween.done?.();
    }
  }
}

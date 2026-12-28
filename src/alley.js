// Two back alleys. The one off East 7th Street is a real gap in the block,
// where 200 stood, beside Marisol's door: the city's own buildings are its
// sides. The one off East 10th, where the prologue starts, is by the river, on
// open ground, and brings its own two warehouses.
// Its own metres: u across, v from the blind end toward the street.
import * as THREE from 'three';
import { once } from './pace.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Layout, sack, skip } from './maps.js';
import { finishes } from './interiors.js';
import { clamp, rng } from './util.js';

export const LOT = '200 EAST 7 STREET';
// three hundred metres short of the shipyard: the mouth, and the way in from it
export const BACKLOT = { mx: 2392, mz: 1111, nx: -0.779, nz: 0.627, depth: 34, half: 6 };

// old asphalt: patches, cracks and dark wet stains
function paving() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d'), r = rng(5);
  g.fillStyle = '#34363a';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const v = 30 + r() * 60 | 0;
    g.fillStyle = `rgb(${v},${v},${v + 3})`;
    g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2);
  }
  for (let i = 0; i < 22; i++) {
    const x = r() * 512, y = r() * 512, s = 14 + r() * 60, grad = g.createRadialGradient(x, y, 2, x, y, s);
    grad.addColorStop(0, 'rgba(10,11,14,.55)');
    grad.addColorStop(1, 'rgba(10,11,14,0)');
    g.fillStyle = grad;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  g.strokeStyle = 'rgba(8,8,10,.75)';
  g.lineWidth = 1.4;
  for (let i = 0; i < 16; i++) {
    let x = r() * 512, y = r() * 512, a = r() * 7;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 14; k++) { a += r() - 0.5; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); }
    g.stroke();
  }
  const map = once(new THREE.CanvasTexture(c));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// a ragged edged patch, white where there is water
function blot(seed) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), r = rng(seed);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  g.filter = 'blur(3px)';
  g.fillStyle = '#fff';
  for (let i = 0; i < 16; i++) {
    g.beginPath();
    g.ellipse(64 + (r() - 0.5) * 60, 64 + (r() - 0.5) * 50, 8 + r() * 22, 6 + r() * 18, r() * 3, 0, 7);
    g.fill();
  }
  return new THREE.CanvasTexture(c);
}

// spray paint on the brick: made-up names
function tag(words, colour, seed) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const g = c.getContext('2d'), r = rng(seed);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'italic 900 110px "Marker Felt", "Trebuchet MS", sans-serif';
  g.translate(256, 96);
  g.rotate((r() - 0.5) * 0.14);
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(12,12,14,.9)';
  g.lineWidth = 16;
  g.strokeText(words, 0, 0, 470);
  g.fillStyle = colour;
  g.fillText(words, 0, 0, 470);
  g.strokeStyle = 'rgba(255,255,255,.7)';
  g.lineWidth = 2;
  g.strokeText(words, -3, -3, 470);
  g.fillStyle = colour;
  for (let i = 0; i < 9; i++) g.fillRect((r() - 0.5) * 420, 26 + r() * 14, 3, 10 + r() * 46);
  for (let i = 0; i < 900; i++) g.fillRect((r() - 0.5) * 500, (r() - 0.5) * 170, 1, 1);
  const map = once(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// brickwork for the blind end
function brick() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), r = rng(31);
  g.fillStyle = '#3b2a24';
  g.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 32; row++) {
    for (let x = row % 2 ? -12 : 0; x < 256; x += 24) {
      const v = 70 + r() * 45;
      g.fillStyle = `rgb(${v + 22},${v * 0.6},${v * 0.48})`;
      g.fillRect(x + 1, row * 8 + 1, 22, 6);
    }
  }
  const map = once(new THREE.CanvasTexture(c));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export class Alley {
  // `lot`: the footprint of the building that was taken out, already stretched;
  // or `made`: where to stand one that brings its own walls
  constructor(game, lot, made = null) {
    this.game = game;
    this.made = made;
    this.key = made ? 'backlot' : 'alley';
    if (made) {
      const { mx, mz, nx, nz, depth, half } = made;
      this.#site(mx, mz, nx, nz, depth, half);
      return;
    }
    // the side of the lot that is on a street is its mouth
    let front = null;
    lot.polygon.forEach((a, i) => {
      const b = lot.polygon[(i + 1) % lot.polygon.length];
      const wide = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (wide < 6) return;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const gap = game.nav.nearest(mid[0], mid[1], (e) => e.drive).distance;
      if (!front || gap < front.gap) front = { gap, mid, wide, a, b };
    });
    const { a, b, mid, wide } = front;
    let nx = -(b[1] - a[1]) / wide, nz = (b[0] - a[0]) / wide;       // into the lot
    const far = lot.polygon.reduce((best, p) => {
      const d = (p[0] - mid[0]) * nx + (p[1] - mid[1]) * nz;
      return Math.abs(d) > Math.abs(best) ? d : best;
    }, 0);
    if (far < 0) { nx = -nx; nz = -nz; }
    this.#site(mid[0], mid[1], nx, nz, Math.abs(far), wide / 2);
  }

  #site(mx, mz, nx, nz, depth, half) {
    Object.assign(this, { mx, mz, nx, nz, rx: -nz, rz: nx, depth, half });
    this.yaw = Math.atan2(-nx, -nz);                                  // facing the street
    this.staged = false;
    this.story = null;
    this.time = this.puff = 0;
    this.#build();
  }

  at(u, v) {
    const back = this.depth - v;
    return { x: this.mx + this.nx * back + this.rx * u, z: this.mz + this.nz * back + this.rz * u };
  }

  // a world spot in the alley's metres
  local(p) {
    const dx = p.x - this.mx, dz = p.z - this.mz;
    return { u: dx * this.rx + dz * this.rz, v: this.depth - (dx * this.nx + dz * this.nz) };
  }

  // where a car waits for him, against the kerb outside
  kerb(along = 0) {
    // out by the river the streets may not have arrived yet: the site knows where its own kerb is
    if (this.made) {
      const out = this.at(along, this.depth + 5.7);
      return { x: out.x, z: out.z, yaw: Math.atan2(this.nz, -this.nx) };
    }
    const { nav } = this.game;
    const out = this.at(along, this.depth + 8);
    const n = nav.nearest(out.x, out.z, (e) => e.drive);
    const c = nav.point(n.edge, 1, n.s, 0);
    const m = this.at(along, this.depth);
    const dx = m.x - c.x, dz = m.z - c.z, d = Math.hypot(dx, dz) || 1;
    const off = n.edge.width / 2 - 1.2;
    return { x: c.x + dx / d * off, z: c.z + dz / d * off, yaw: Math.atan2(c.fx, c.fz) };
  }

  #build() {
    const { game, depth, half } = this;
    const group = this.group = new THREE.Group();
    const p = new Layout(0, 0, half * 2, depth, 17);
    const side = half - 0.05;

    skip(p, -side + 0.65, 13, 0x274a3b);
    skip(p, side - 0.65, 29, 0x2c3f57);
    for (const [x, z, r] of [[-side + 0.45, 15, 0.34], [-side + 0.3, 15.55, 0.28], [-side + 0.8, 15.35, 0.25], [side - 0.4, 8, 0.32], [side - 0.65, 8.5, 0.26], [side - 0.35, 30.7, 0.33], [-side + 0.35, 27, 0.3], [-side + 0.65, 27.5, 0.27], [1.6, 1, 0.34], [2.2, 0.8, 0.3]]) sack(p, x, z, r);
    for (const [x, z, w, h, turn] of [[side - 0.4, 16, 0.55, 0.42, 0.3], [side - 0.5, 16.55, 0.45, 0.35, -0.5], [-side + 0.35, 21, 0.6, 0.5, 0.15], [-2.6, 0.7, 0.7, 0.55, 0.4]]) p.box(w, h, w * 0.8, 0x6b5236, x, 0, z, turn);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 5; k++) p.box(0.14, 0.03, 1.1, 0x7a6347, -side + 0.18 + k * 0.17, i * 0.13 + 0.09, 23, i * 0.04);
    p.solid(-side + 0.5, 23, 0.9, 1.1, 0.55);
    for (const [x, z] of [[-side, 4], [side, 12], [-side, 19], [side, 25]]) {
      p.rod(0.06, 9, 0x2b2d30, x, 0, z, 'shine', 8);
      for (let y = 1; y < 9; y += 2.2) p.box(0.18, 0.05, 0.18, 0x1a1b1e, x, y, z, 0, 'shine');
    }
    // the back door, with its step and its lamp
    const door = -half + 0.04, dz = 9.5;
    p.box(0.08, 2.25, 1.05, 0x2f231c, door, 0, dz);
    for (const s of [-0.58, 0.58]) p.box(0.1, 2.35, 0.1, 0x4a4038, door, 0, dz + s);
    p.box(0.1, 0.1, 1.26, 0x4a4038, door, 2.25, dz);
    p.ball(0.04, 0xc9a94a, door + 0.07, 1.05, dz + 0.35, 'shine');
    for (const [y, h] of [[0.18, 0.72], [1.2, 0.86]]) for (const s of [-0.24, 0.24]) p.box(0.02, h, 0.34, 0x241a14, door + 0.045, y, dz + s);
    p.box(0.02, 0.05, 0.3, 0xb99b52, door + 0.05, 1.04, dz, 0, 'shine');
    p.box(0.5, 0.12, 1.3, 0x55565a, door + 0.27, 0, dz);
    p.box(0.3, 0.16, 0.5, 0x23252a, door + 0.2, 3.16, dz, 0, 'shine');
    p.box(0.2, 0.55, 0.7, 0x3a3d42, side - 0.1, 0.05, 21, 0, 'shine');
    p.box(0.3, 0.16, 0.5, 0x23252a, side - 0.15, 3.45, 23, 0, 'shine');

    if (this.made) this.#warehouses(p);

    const mats = finishes();
    for (const [finish, list] of Object.entries(p.lists)) {
      if (!list.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[finish]);
      mesh.receiveShadow = mesh.castShadow = finish !== 'glow';
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    const flat = (w, d, material, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const map = paving();
    map.repeat.set(half / 2, depth / 5);
    flat(half * 2, depth, new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.12 }), 0, 0.012, depth / 2);
    for (const [x, z, w, d] of [[-2.4, 9.5, 2.6, 2], [1.6, 16, 3, 3.4], [-1, 24, 2.2, 2.8], [2.6, 33, 1.8, 2.4], [-2.6, depth - 3.5, 3.5, 3], [1, 4, 1.6, 1.4]]) {
      flat(w, d, new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.04, metalness: 0.9, transparent: true, opacity: 0.85, alphaMap: blot(Math.round(x * 31 + z * 7)), depthWrite: false }), x, 0.02, z);
    }
    // the blind end
    const bricks = brick();
    bricks.repeat.set(half, 3);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 6, 0.3), new THREE.MeshStandardMaterial({ map: bricks, roughness: 0.85 }));
    wall.position.set(0, 3, -0.15);
    wall.receiveShadow = true;
    group.add(wall);

    for (const [words, colour, x, z, y, w, turn, seed] of [['HOLDOUTS', '#e8462f', -half + 0.06, 18.5, 1.7, 3.4, Math.PI / 2, 3], ['NOT SOLD', '#e9e3d0', half - 0.06, 11.5, 1.55, 2.8, -Math.PI / 2, 8], ['SABLE OUT', '#38c7b6', half - 0.06, 26, 1.9, 3.2, -Math.PI / 2, 12], ['TEO7', '#f2b134', -1.8, 0.02, 1.5, 2.2, 0, 5]]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.375), new THREE.MeshStandardMaterial({ map: tag(words, colour, seed), transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 }));
      sign.position.set(x, y, z);
      sign.rotation.y = turn;
      group.add(sign);
    }

    // the lamps themselves are always there; their light only while the story is
    this.lights = [];
    const lamp = (colour, power, reach, x, y, z) => {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: colour }));
      bulb.position.set(x, y, z);
      group.add(bulb);
      const c = new THREE.Color(colour), light = { x, y, z, reach, colour: c, intensity: power };
      this.lights.push(light);
      return { light, bulb, power };
    };
    lamp(0xffb266, 17, 13, door + 0.45, 3.1, dz);
    this.tube = lamp(0x9fd8ff, 9, 11, side - 0.45, 3.4, 23);
    lamp(0xffc27a, 60, 20, 0, 5.6, depth - 1.5);
    // a soft light that stands by the camera when someone is talking, so faces read
    this.fill = { x: 0, y: 2, z: 0, reach: 6, colour: new THREE.Color(0xaebfe0), intensity: 0 };
    this.lights.push(this.fill);
    this.vent = { x: side - 0.3, z: 20.8 };

    const origin = this.at(0, 0);
    this.y = 0;
    group.position.set(origin.x, 0, origin.z);
    group.rotation.y = this.yaw;
    game.scene.add(group);

    // nothing to walk through: the props, the blind end and the neighbours' walls
    const walls = [];
    const line = (u0, v0, u1, v1, h) => {
      const a = this.at(u0, v0), b = this.at(u1, v1);
      walls.push(a.x, a.z, b.x, b.z, h);
    };
    for (let i = 0; i < p.walls.length; i += 5) line(p.walls[i], p.walls[i + 1], p.walls[i + 2], p.walls[i + 3], p.walls[i + 4]);
    line(-half, 0, half, 0, 6);
    line(-half, 0, -half, depth - 0.3, 12);
    line(half, 0, half, depth - 0.3, 12);
    if (this.made) {
      // the outsides of the two warehouses, and behind
      for (const s of [-1, 1]) { line(s * (half + 9), 0, s * (half + 9), depth, 12); line(s * half, depth, s * (half + 9), depth, 12); }
      line(-half - 9, -0.3, half + 9, -0.3, 12);
    }
    game.world.addWalls(this.key, walls);
  }

  // a warehouse down each side: brick, barred windows, a few still lit
  #warehouses(p) {
    const { depth, half } = this, r = rng(91);
    for (const s of [-1, 1]) {
      const high = s < 0 ? 12.5 : 10.5, x = s * (half + 4.5);
      p.box(9, high, depth, s < 0 ? 0x6b3a2e : 0x5d4a40, x, 0, depth / 2);
      p.box(9.4, 0.4, depth + 0.4, 0x3a3532, x, high, depth / 2);
      p.box(9.1, 0.9, depth + 0.1, 0x45302a, x, 0, depth / 2);
      // toward the alley, and toward the street
      for (let y = 2.6; y < high - 1.6; y += 3.2) {
        for (let v = 3.5; v < depth - 2; v += 4.4) {
          const lit = r() < 0.18;
          p.box(0.08, 1.7, 1.25, lit ? 0xffd08a : 0x141a22, s * (half - 0.02), y, v, 0, lit ? 'glow' : 'shine');
          p.box(0.14, 0.14, 1.5, 0x8a8178, s * (half - 0.04), y - 0.14, v);
          p.box(0.14, 0.2, 1.5, 0x8a8178, s * (half - 0.04), y + 1.7, v);
          p.box(0.1, 1.7, 0.06, 0x23262b, s * (half - 0.07), y, v);
        }
        for (let u = 1.6; u < 8; u += 2.6) p.box(1.2, 1.7, 0.08, r() < 0.2 ? 0xffd08a : 0x141a22, s * (half + u), y, depth + 0.02, 0, 'shine');
      }
      // a roll-up door on the street, a tank on the roof
      p.box(3.6, 3.1, 0.1, 0x6c737c, s * (half + 4.4), 0, depth + 0.05, 0, 'shine');
      for (let y = 0.3; y < 3; y += 0.3) p.box(3.6, 0.03, 0.12, 0x3f4650, s * (half + 4.4), y, depth + 0.06);
      p.rod(1.3, 2.4, 0x6a4a34, x, high + 1.6, depth * 0.35);
      for (const dx of [-0.8, 0.8]) for (const dz of [-0.8, 0.8]) p.rod(0.08, 1.6, 0x23262b, x + dx, high + 0.4, depth * 0.35 + dz);
    }
  }

  // on open ground the land rolls a little: the alley is laid flat over it, and
  // he walks on what he sees
  #settle() {
    if (!this.made || this.y) return;
    const { world } = this.game;
    let top = 0;
    for (let v = 0; v <= this.depth; v += 4) for (const u of [-this.half + 1, 0, this.half - 1]) {
      const q = this.at(u, v);
      top = Math.max(top, world.floorAt(q.x, q.z));
    }
    if (!top) return;
    this.y = top;
    this.group.position.y = top;
    const end = this.at(0, 0);
    world.ramps.push({ x: end.x, z: end.z, fx: -this.nx, fz: -this.nz, length: this.depth + 1, width: this.half * 2, rise: 0, base: top + 0.012 });
  }

  stage(story) {
    this.#settle();
    if (this.staged) return;
    this.staged = true;
    this.story = story;
  }

  unstage() {
    if (!this.staged) return;
    this.staged = false;
    this.story = null;
  }

  // how far in he is: 0 on the street, 1 well inside
  deep(pos) {
    const { u, v } = this.local(pos);
    return Math.abs(u) < this.half + 0.5 && v > -1 ? clamp((this.depth - v) / 8, 0, 1) : 0;
  }

  update(dt) {
    const at = this.game.player.at, far = Math.hypot(at.x - this.mx, at.z - this.mz);
    this.group.visible = far < 260;
    if (this.staged && far > 90) this.unstage();
    if (far > 60) return;
    this.#settle();               // the ground may arrive after he does
    this.time += dt;
    // the tube stutters
    const on = Math.sin(this.time * 23) + Math.sin(this.time * 7.3) > -1.55 ? 1 : 0.15;
    this.tube.light.intensity = this.tube.power * on;
    this.tube.bulb.visible = on === 1;
    const { story } = this;
    this.fill.intensity = story?.cine ? 4.5 : 0;
    if (story?.cine && story.shot) {
      this.group.updateWorldMatrix(true, false);
      const p = this.group.worldToLocal(story.shot.from.clone());
      Object.assign(this.fill, { x: p.x, y: p.y + 0.25, z: p.z });
    }
    if (this.staged) {
      for (const l of this.lights) {
        if (!l.intensity) continue;
        const p = this.at(l.x, l.z), k = 0.35 + Math.sqrt(l.intensity) * 0.42;
        this.game.lamps?.flash(p.x, this.group.position.y + l.y, p.z, l.reach, l.colour.r * k, l.colour.g * k, l.colour.b * k, l === this.fill ? 0 : 0.45);
      }
    }
    if ((this.puff -= dt) <= 0) {
      this.puff = 0.12;
      const v = this.at(this.vent.x, this.vent.z);
      this.game.fx.smoke.emit(v.x + Math.random() * 0.25, 0.2, v.z + Math.random() * 0.25, { vy: 0.75, life: 2.6, size: 0.35, grow: 0.8, color: 0x8b8f97, alpha: 0.2 });
    }
  }
}

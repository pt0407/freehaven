// What a witness can say about the player, and the ways of changing it: the
// jacket, a bandana over the face, the barber.
import { dress, undress } from './wardrobe.js';
import * as THREE from 'three';
import { frame, hang } from './gear.js';

export const OUTFITS = [
  { id: 'red', name: 'Red blazer', words: 'red jacket', colour: null },
  { id: 'black', name: 'Black jacket', words: 'black jacket', colour: [34, 34, 38] },
  { id: 'navy', name: 'Navy jacket', words: 'navy jacket', colour: [34, 48, 82] },
  { id: 'grey', name: 'Grey jacket', words: 'grey jacket', colour: [112, 114, 118] },
  { id: 'olive', name: 'Olive field jacket', words: 'olive jacket', colour: [84, 88, 52] },
  { id: 'tan', name: 'Tan coat', words: 'tan coat', colour: [164, 128, 86] },
  { id: 'tee', name: 'White tee and jeans', words: 'white T-shirt', wear: 'tee' },
  { id: 'hoodie', name: 'Grey hoodie', words: 'grey hoodie', wear: 'hoodie' },
  { id: 'flannel', name: 'Red flannel', words: 'red flannel shirt', wear: 'flannel' },
  { id: 'leather', name: 'Leather jacket', words: 'black leather jacket', wear: 'leather' },
  { id: 'track', name: 'Navy tracksuit', words: 'navy tracksuit', wear: 'track' },
  { id: 'puffer', name: 'Orange puffer', words: 'orange puffer jacket', wear: 'puffer' },
  { id: 'polo', name: 'Green polo and khakis', words: 'green polo shirt', wear: 'polo' },
  { id: 'jersey', name: 'Peachtree jersey', words: 'red jersey', wear: 'jersey' },
  { id: 'camo', name: 'Camo jacket', words: 'camouflage jacket', wear: 'camo' },
  { id: 'suit', name: 'Pinstripe suit', words: 'dark pinstripe suit', wear: 'suit' },
  { id: 'jail', name: 'Jail orange', words: 'orange jumpsuit', wear: 'inmate', kept: true },
  { id: 'officer', name: 'Officer’s uniform', words: 'corrections uniform', wear: 'officer', kept: true },
];

// the jacket is the only deep red on him: repaint those pixels, keep their shading
function dyed(map, colour) {
  const { width, height } = map.image;
  const canvas = new OffscreenCanvas(width, height);
  const draw = canvas.getContext('2d', { willReadFrequently: true });
  draw.drawImage(map.image, 0, 0);
  const data = draw.getImageData(0, 0, width, height), px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    if (r < 22 || g > r * 0.56 || b > r * 0.62) continue;
    const shade = r / 98;
    px[i] = colour[0] * shade;
    px[i + 1] = colour[1] * shade;
    px[i + 2] = colour[2] * shade;
  }
  draw.putImageData(data, 0, 0);
  const out = map.clone();
  out.source = new THREE.Source(canvas);
  out.needsUpdate = true;
  return out;
}

export class Disguise {
  constructor(game) {
    this.game = game;
    this.outfit = 0;
    this.masked = false;
    this.haircut = 0;          // goes up each time: an old description of the face fits less
    this.maps = new Map();
    this.mask = null;
    this.body = [];
    game.player.person.model.traverse((o) => {
      if (!o.isMesh) return;
      const list = [o.material].flat();
      list.forEach((m, i) => {
        if (!/body$/.test(m.name) || !m.map) return;
        const own = m.clone();
        if (Array.isArray(o.material)) o.material[i] = own;
        else o.material = own;
        this.body.push({ material: own, map: own.map });
      });
    });
  }

  get words() { return OUTFITS[this.outfit].words; }

  wear(index) {
    this.outfit = ((index % OUTFITS.length) + OUTFITS.length) % OUTFITS.length;
    const { colour, id, wear } = OUTFITS[this.outfit], { person } = this.game.player;
    // a whole outfit, or his own jacket in another colour
    if (wear) { dress(person, wear, { all: true }); return; }
    if (person.outfit) undress(person);
    for (const part of this.body) {
      let map = part.map;
      if (colour) {
        if (!this.maps.has(id)) this.maps.set(id, dyed(part.map, colour));
        map = this.maps.get(id);
      }
      part.material.map = map;
      part.material.needsUpdate = true;
    }
  }

  next() {
    let next = (this.outfit + 1) % OUTFITS.length;
    if (OUTFITS[next].kept) next = 0;
    this.wear(next);
    return OUTFITS[this.outfit].name;
  }

  // a cloth tied over the nose and mouth
  toggleMask() {
    this.masked = !this.masked;
    const person = this.game.player.person;
    if (!this.mask) {
      const body = person.meshes.find((m) => m.isSkinnedMesh && [m.material].flat().some((x) => /body$/.test(x.name)));
      if (!body) return this.masked;
      const f = frame(person, body);
      // fitted to his face: nose 14 cm ahead of the head bone and 6 cm above it
      const at = f.at('Head').addScaledVector(f.up, 0.016 * f.unit).addScaledVector(f.forward, 0.026 * f.unit);
      // the front half of a band round the head, drawn down to a point at the chin
      const band = new THREE.CylinderGeometry(1, 0.8, 0.1, 22, 5, true, -Math.PI * 0.56, Math.PI * 1.12);
      const p = band.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), x = p.getX(i), z = p.getZ(i);
        const front = Math.max(0, z), nose = Math.max(0, 1 - Math.abs(x) * 3) * Math.max(0, y / 0.05);
        const fold = 1 + 0.035 * Math.sin(y * 260 + x * 2.5) * Math.abs(x);
        p.setXYZ(i, x * 0.094 * fold, y < 0 ? y * (1 + 0.9 * front ** 3) : y, z * (0.114 + 0.008 * nose) * fold);
      }
      band.computeVertexNormals();
      const cloth = new THREE.MeshStandardMaterial({ color: 0x33181b, roughness: 0.95, side: THREE.DoubleSide });
      this.mask = hang(person, body, f, 'Head', band, cloth, at);
    }
    this.mask.visible = this.masked;
    return this.masked;
  }
}

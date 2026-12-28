// A made model worn by something that moves: a dog, a lorry, a bicycle ridden
// past. It is drawn on its own, coarser from further off, and shows once made.
// Its shapes are kept, and shared by every other wearer.
import * as THREE from 'three';
import { Shelf } from './shelf.js';

const kept = new Map();
export function shapes(game, kind, seed, words = '') {
  const key = Shelf.key(kind, seed, words); let had = kept.get(key);
  if (!had) kept.set(key, had = game.dressing.shelf.fetch(kind, seed, words).then((m) => m && m.out.map(({ solid, leaf }) => [solid && Shelf.geometry(solid), leaf && Shelf.geometry(leaf)])));
  return had;
}

// `far`: from how many metres the coarser two are good enough
export function made(game, kind, seed, words = '', far = [18, 55], shade = true) {
  const lod = new THREE.LOD(), shelf = game.dressing?.shelf;
  if (!shelf) return lod;
  shelf.ready.then(() => shapes(game, kind, seed, words)).then((levels) => levels?.forEach((parts, i) => {
    const g = new THREE.Group();
    parts.forEach((shape, k) => { if (!shape) return; const m = new THREE.Mesh(shape, shelf.loose()[k]); m.castShadow = shade && i < 2; m.receiveShadow = true; if (k) m.customDepthMaterial = shelf.leaf.mesh.customDepthMaterial; g.add(m); });
    lod.addLevel(g, i ? far[i - 1] : 0, 0.06);
  }));
  return lod;
}

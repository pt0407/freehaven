// Where everything in the scene is, brought up to date once a picture. Most of
// what is in it at any moment is hidden (the people behind him, the near shape
// of every far car, rooms he is not in), and three.js works all of that out too:
// some 5,000 of 7,900 things in a busy street. Here a hidden branch is left
// alone until it is shown. Anyone who asks for the place of a hidden thing gets
// it as before, for updateWorldMatrix and the like are not touched.
import { Object3D } from 'three';

const usual = Object3D.prototype.updateMatrixWorld;

function place(o, moved) {
  if (!o.visible) { o.stale = true; return; }
  if (o.stale) { o.stale = false; moved = true; }
  // skins, lights and cameras have more to do than the rest
  if (o.updateMatrixWorld !== usual) { o.updateMatrixWorld(moved); return; }
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || moved) {
    if (o.matrixWorldAutoUpdate) { if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix); }
    o.matrixWorldNeedsUpdate = false;
    moved = true;
  }
  const { children } = o;
  for (let i = 0; i < children.length; i++) place(children[i], moved);
}

export function onlySeen(scene) {
  scene.updateMatrixWorld = function (force) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    const moved = this.matrixWorldNeedsUpdate || !!force;
    if (moved) { this.matrixWorld.copy(this.matrix); this.matrixWorldNeedsUpdate = false; }
    for (let i = 0; i < this.children.length; i++) place(this.children[i], moved);
  };
  return scene;
}

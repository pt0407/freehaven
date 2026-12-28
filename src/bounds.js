// How big a shape is, worked out by going straight through its numbers. three
// reads each corner out into a vector first, which for a bridge or a square of
// the city was the longest single step in putting it up.
import { BufferGeometry, Box3, Sphere } from 'three';

const { computeBoundingBox: usualBox, computeBoundingSphere: usualBall } = BufferGeometry.prototype;

function plain(g) {
  const a = g.attributes.position;
  return a && !a.isInterleavedBufferAttribute && !a.isGLBufferAttribute && a.itemSize === 3 && !a.normalized && a.array instanceof Float32Array
    && a.array.length > 0 && !g.morphAttributes.position ? a.array : null;
}

function box(p, out) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  out.min.set(x0, y0, z0);
  out.max.set(x1, y1, z1);
  return out;
}

const all = new Box3();
BufferGeometry.prototype.computeBoundingBox = function () {
  const p = plain(this);
  if (!p) { usualBox.call(this); return; }
  box(p, this.boundingBox ||= new Box3());
};
BufferGeometry.prototype.computeBoundingSphere = function () {
  const p = plain(this);
  if (!p) { usualBall.call(this); return; }
  const ball = (this.boundingSphere ||= new Sphere()), { x, y, z } = box(p, all).getCenter(ball.center);
  let far = 0;
  for (let i = 0; i < p.length; i += 3) {
    const a = p[i] - x, b = p[i + 1] - y, c = p[i + 2] - z, d = a * a + b * b + c * c;
    if (d > far) far = d;
  }
  ball.radius = Math.sqrt(far);
};

// Our own trees, grown from numbers: trunk, limbs, boughs and thousands of
// painted leaves on cards that are lit as one round crown. No model files.
import * as THREE from 'three';
import { once } from '../pace.js';

export const WIND = { value: 0 };
const rnd = (seed) => { let s = seed * 9301 + 49297 >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5 >>> 0), ((s ^ (s >>> 13)) >>> 0) / 4294967296); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---- pictures ----

// the colour runs on past the edge of each leaf, so no dark rim shows from afar
function picture(w, h, paint, spill) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  paint(g, w, h);
  const d = g.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, a = d[i + 3];
    for (let k = 0; k < 3; k++) out[o + k] = a > 40 ? d[i + k] : spill[k];
    out[o + 3] = a;
  }
  const t = new THREE.DataTexture(out, w, h);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return once(t);
}

// a spray of leaves on their twigs. `tones` dark to light, `long` and `wide` of a leaf in pixels
function spray(seed, { tones, long, wide, many, lobes = 0, fruit = 0 }) {
  return picture(512, 512, (g) => {
    const r = rnd(seed), twigs = [];
    const twig = (x, y, a, l, d) => { const n = 5; let px = x, py = y; for (let i = 1; i <= n; i++) { a += (r() - 0.5) * 0.3; const nx = px + Math.cos(a) * l / n, ny = py + Math.sin(a) * l / n; g.strokeStyle = '#4c3b2a'; g.lineWidth = d === 0 ? 5 - i * 0.6 : 2; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); twigs.push([nx, ny, a]); if (d < 2) twig(nx, ny, a + (i % 2 ? 1 : -1) * (0.6 + r() * 0.5), l * (0.5 - d * 0.1), d + 1); px = nx; py = ny; } };
    for (let k = 0; k < 4; k++) twig(256, 330, -Math.PI / 2 + (k - 1.5) * 0.95 + (r() - 0.5) * 0.3, 190 - Math.abs(k - 1.5) * 20, 0);
    twig(256, 330, 1.2, 110, 1); twig(256, 330, 2.1, 110, 1);
    for (let n = 0; n < many; n++) {
      const [tx, ty, ta] = twigs[Math.floor(r() * twigs.length)], a = ta + (r() - 0.5) * 2.7, f = n / many, L = long * (0.72 + r() * 0.5), W = wide * (0.8 + r() * 0.4) * (0.55 + 0.45 * r()), x = tx + (r() - 0.5) * 26, y = ty + (r() - 0.5) * 26;
      if (Math.hypot(x - 256, y - 256) > 236 - L * 0.6) continue;
      const q = Math.min(0.999, f * 0.75 + r() * 0.3) * (tones.length - 1), i = Math.floor(q), u = q - i, A = tones[i], B = tones[i + 1], col = A.map((v, k) => v + (B[k] - v) * u);
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = `rgb(${col.map((v) => v | 0)})`;
      g.beginPath(); g.moveTo(0, 0);
      if (lobes) for (let s = 0; s <= lobes * 2; s++) { const t = s / (lobes * 2), side = Math.sin(t * Math.PI) * W * (s % 2 ? 1.15 : 0.62); g.lineTo(t * L, -side); } else g.bezierCurveTo(L * 0.25, -W, L * 0.7, -W * 0.8, L, 0);
      if (lobes) for (let s = lobes * 2; s >= 0; s--) { const t = s / (lobes * 2), side = Math.sin(t * Math.PI) * W * (s % 2 ? 1.15 : 0.62); g.lineTo(t * L, side); } else g.bezierCurveTo(L * 0.7, W * 0.8, L * 0.25, W, 0, 0);
      g.fill();
      // one half catches the light, and the rib shows
      g.globalAlpha = 0.16; g.fillStyle = '#fff6c8'; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.25, -W * 0.9, L * 0.7, -W * 0.7, L, 0); g.fill();
      g.globalAlpha = 0.3; g.strokeStyle = '#d3dba0'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.9, 0); g.stroke();
      g.restore();
    }
    for (let n = 0; n < fruit; n++) { const a = r() * 6.283, d = 40 + r() * 165, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, R = 19 + r() * 6; g.fillStyle = '#b8560e'; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.fillStyle = '#e8841a'; g.beginPath(); g.arc(x - R * 0.12, y - R * 0.16, R * 0.84, 0, 7); g.fill(); g.fillStyle = '#f6a63c'; g.beginPath(); g.arc(x - R * 0.28, y - R * 0.34, R * 0.4, 0, 7); g.fill(); }
  }, tones[1]);
}

// a spruce bough seen from above: side shoots, each thick with needles
function bough(seed, tones) {
  return picture(512, 256, (g, w, h) => {
    const r = rnd(seed), shoot = (x, y, a, l, wide, dens) => {
      g.strokeStyle = '#4b3826'; g.lineWidth = Math.max(1.2, wide * 0.13); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      for (let i = 0; i < l * dens; i++) { const t = i / (l * dens), side = i % 2 ? 1 : -1, b = a + side * (0.55 + r() * 0.5), n = wide * (0.7 + r() * 0.5) * (1.05 - t * 0.45), q = Math.min(1.99, r() * 1.4 + t * 0.6), A = tones[Math.floor(q)], B = tones[Math.floor(q) + 1], u = q % 1; g.strokeStyle = `rgb(${A.map((v, k) => (v + (B[k] - v) * u) | 0)})`; g.lineWidth = 1.5; const px = x + Math.cos(a) * l * t, py = y + Math.sin(a) * l * t; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke(); }
    };
    for (let i = 0; i < 26; i++) { const t = 0.04 + i / 26 * 0.92, side = i % 2 ? 1 : -1, l = (h * 0.54) * Math.min(1, t * 5 + 0.35) * (1.04 - t * 0.9), a = side * (0.95 - t * 0.35 + r() * 0.12); shoot(t * w * 0.97, h / 2, a, l, 12, 1.5); if (l > 45) { shoot(t * w * 0.97 + Math.cos(a) * l * 0.45, h / 2 + Math.sin(a) * l * 0.45, a - side * 0.75, l * 0.42, 11, 1.5); shoot(t * w * 0.97 + Math.cos(a) * l * 0.4, h / 2 + Math.sin(a) * l * 0.4, a + side * 0.6, l * 0.36, 11, 1.5); } }
    shoot(0, h / 2, 0, w * 0.97, 13, 1.6);
  }, tones[1]);
}

// a palm's frond lying on its side, stalk to the left. The first strip is plain green, for a smooth shaft
function frond(seed, tones, { many = 230, long = 78, thin = 2.7 } = {}) {
  return picture(1024, 160, (g, w, h) => {
    g.scale(2, 1); w = 512; const r = rnd(seed), tone = (q) => { const i = Math.min(tones.length - 2, Math.floor(q * (tones.length - 1))), u = q * (tones.length - 1) - i; return `rgb(${tones[i].map((v, k) => (v + (tones[i + 1][k] - v) * u) | 0)})`; };
    for (let y = 0; y < h; y += 2) { g.fillStyle = tone(0.45 + 0.35 * r()); g.fillRect(0, y, 30, 2); }
    for (let pass = 0; pass < 2; pass++) for (let n = 0; n < many; n++) {
      const t = (n + r() * 0.8) / many, side = n % 2 ? 1 : -1, x = 36 + t * 456, l = long * Math.min(1, t * 6 + 0.25) * (1 - Math.max(0, t - 0.62) ** 1.4 * 1.9) * (0.86 + r() * 0.2), a = side * (1.22 - t * 0.72 + (r() - 0.5) * 0.24), W = thin * (0.8 + r() * 0.4);
      g.save(); g.translate(x, h / 2); g.rotate(a); g.fillStyle = tone(Math.min(1, 0.12 + pass * 0.4 + r() * 0.45)); g.beginPath(); g.moveTo(0, -W * 0.5); g.quadraticCurveTo(l * 0.5, -W, l, 0); g.quadraticCurveTo(l * 0.5, W, 0, W * 0.5); g.fill(); g.restore();
    }
    g.strokeStyle = tone(0.95); for (let k = 0; k < 16; k++) { g.lineWidth = 8 - k * 0.42; g.beginPath(); g.moveTo(28 + k * 30, h / 2); g.lineTo(60 + k * 30, h / 2); g.stroke(); }
  }, tones[1]);
}
// and a fan, the sabal's: a stalk, then blades that split and hang at their ends
function fan(seed, tones) {
  return picture(512, 512, (g) => {
    const r = rnd(seed), cx = 205, cy = 256; g.strokeStyle = `rgb(${tones[2]})`; g.lineWidth = 11; g.beginPath(); g.moveTo(0, cy); g.lineTo(cx + 40, cy); g.stroke();
    for (let pass = 0; pass < 2; pass++) for (let n = 0; n < 62; n++) {
      const t = n / 61, a = (t - 0.5) * 4.5, l = (180 + 105 * Math.cos(a * 0.55)) * (0.9 + r() * 0.12), W = 11, q = Math.min(1.99, pass * 0.7 + r() * 1.0), A = tones[Math.floor(q)], B = tones[Math.floor(q) + 1], u = q % 1;
      g.save(); g.translate(cx + 40 * Math.cos(a), cy + 10 * Math.sin(a)); g.rotate(a); g.fillStyle = `rgb(${A.map((v, k) => (v + (B[k] - v) * u) | 0)})`; g.beginPath(); g.moveTo(0, -3); g.quadraticCurveTo(l * 0.45, -W, l, -2 + (r() - 0.5) * 16); g.quadraticCurveTo(l * 0.45, W, 0, 3); g.fill(); g.restore();
    }
  }, tones[1]);
}

// a pine's tufts of long needles
function tufts(seed, tones) {
  return picture(512, 512, (g) => {
    const r = rnd(seed), spots = Array.from({ length: 17 }, (_, i) => { const a = i * 2.4, d = 165 * Math.sqrt(i / 17); return [256 + Math.cos(a) * d, 256 + Math.sin(a) * d]; });
    g.strokeStyle = '#5a4230'; for (const [x, y] of spots) { g.lineWidth = 4; g.beginPath(); g.moveTo(256, 300); g.quadraticCurveTo((x + 256) / 2, y + 30, x, y); g.stroke(); }
    for (let k = 0; k < 3; k++) for (const [x, y] of spots) for (let n = 0; n < 85; n++) { const a = r() * 6.283, l = 38 + r() * 40, q = Math.min(1.99, (k + r()) * 0.62), A = tones[Math.floor(q)], B = tones[Math.floor(q) + 1], u = q % 1; g.strokeStyle = `rgb(${A.map((v, i) => (v + (B[i] - v) * u) | 0)})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.6, y + Math.sin(a) * l * 0.6 - 5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  }, tones[1]);
}

// bark, with the light and dark of its ridges and the bumps to match
function bark(kind) {
  const W = 256, H = 256, high = new Float32Array(W * H), hash = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const soft = (x, y, p, q, s) => { const fx = x / W * p, fy = y / H * q, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, at = (a, b) => hash((i + a) % p, (j + b) % q, s), a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v;
    if (kind === 'birch') { v = 0.85 + 0.1 * soft(x, y, 24, 24, 1); if (soft(x, y, 5, 40, 2) > 0.8) v = 0.22; v -= 0.25 * Math.max(0, soft(x, y, 7, 5, 4) - 0.75) * 4; } else if (kind === 'pine') { const c = Math.abs(soft(x, y, 7, 5, 1) - soft(x, y, 9, 4, 2)); v = Math.min(1, c * 5) * 0.65 + 0.35 * soft(x, y, 40, 40, 3); } else if (kind === 'palm') { const q = (y / H * 9 + soft(x, y, 4, 9, 6) * 0.35) % 1; v = 0.62 + 0.3 * soft(x, y, 34, 6, 3) - 0.5 * Math.max(0, 1 - q * 7) - 0.12 * soft(x, y, 5, 5, 7); } else { const w = soft(x, y, 5, 7, 5) * 26, c = Math.abs(soft(x + w, y, 19, 5, 1) - soft(x + w, y, 15, 4, 2)); v = Math.min(1, c * 4.2) * 0.72 + 0.28 * soft(x, y, 60, 30, 3); }
    high[y * W + x] = v;
  }
  const colour = new Uint8Array(W * H * 4), normal = new Uint8Array(W * H * 4), [A, B] = { oak: [[44, 36, 29], [128, 112, 94]], birch: [[52, 46, 42], [214, 210, 200]], pine: [[58, 37, 27], [156, 112, 82]], cypress: [[62, 54, 46], [142, 130, 114]], palm: [[74, 66, 56], [178, 170, 154]] }[kind];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, v = high[y * W + x], moss = kind === 'oak' ? Math.max(0, soft(x, y, 6, 6, 9) - 0.62) * 0.9 : 0;
    for (let k = 0; k < 3; k++) colour[i + k] = (A[k] + (B[k] - A[k]) * v) * (1 - moss) + [96, 104, 70][k] * moss;
    colour[i + 3] = 255;
    const dx = (high[y * W + (x + 1) % W] - high[y * W + (x + W - 1) % W]) * 2.4, dy = (high[((y + 1) % H) * W + x] - high[((y + H - 1) % H) * W + x]) * 2.4, l = Math.hypot(dx, dy, 1);
    normal[i] = 127.5 - dx / l * 127; normal[i + 1] = 127.5 - dy / l * 127; normal[i + 2] = 127.5 + 127 / l; normal[i + 3] = 255;
  }
  const make = (d, srgb) => { const t = new THREE.DataTexture(d, W, H); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return once(t); };
  return new THREE.MeshStandardMaterial({ map: make(colour, true), normalMap: make(normal), normalScale: new THREE.Vector2(1, 1), roughness: 0.95 });
}

function leaves(map, tint = 1, dull = false) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.95 });
  m.envMapIntensity = dull ? 0.55 : 0.75;      // leaves are not wet: the sky does not shine off a crown, least of all off dark ones and moss
  const { width } = map.image;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.wind = WIND;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
{ float w = wind + instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17, up = position.y * 0.012;
transformed.x += (sin(w * 0.9) + 0.45 * sin(w * 2.3 + position.y)) * up + sin(w * 4.7 + position.x * 3.1 + position.z * 2.3) * 0.018;
transformed.z += cos(w * 0.75 + 1.0) * up * 0.7; transformed.y += sin(w * 5.3 + position.z * 3.7) * 0.014; }
#endif`);
    shader.fragmentShader = shader.fragmentShader
      // the holes do not close up with distance, nor the leaves melt away
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec2 q = vMapUv * ${width.toFixed(1)}; float lod = max(0.0, 0.5 * log2(max(dot(dFdx(q), dFdx(q)), dot(dFdy(q), dFdy(q))))); diffuseColor.a *= 1.0 + lod * 0.24; diffuseColor.rgb *= ${tint.toFixed(2)}; }`)
      // lit as part of the crown, whichever way the card happens to face
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;')
      // the sun through the leaves
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{ float through = max(0.0, dot(-normalize(vViewPosition), directionalLights[0].direction)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.0, 0.45) * directionalLights[0].color * (0.03 + 0.12 * through * through); }
#endif
// seen along their edges a flat card shines like glass and the crown goes white: leaves lie every way and do not
reflectedLight.directSpecular *= 0.25; reflectedLight.indirectSpecular *= 0.25;`);
  };
  m.customProgramCacheKey = () => `leaves2${width}${tint}`;
  return m;
}

// ---- shapes ----

class Wood {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; }
  // a limb through some points, thinner toward its end
  limb(points, r0, r1, sides) {
    const base = this.p.length / 3, up = V(0, 1, 0);
    let side = null, along = 0;
    points.forEach((q, k) => {
      const d = (points[k + 1] || q).clone().sub(points[k - 1] || q).normalize();
      side = side ? side.addScaledVector(d, -side.dot(d)).normalize() : V(1, 0, 0).cross(Math.abs(d.x) > 0.9 ? up : d).normalize().cross(d).normalize();
      const other = d.clone().cross(side), r = r0 + (r1 - r0) * (k / (points.length - 1)) ** 0.8;
      if (k) along += q.distanceTo(points[k - 1]);
      for (let s = 0; s <= sides; s++) { const a = s / sides * 6.28318, c = Math.cos(a), t = Math.sin(a), n = side.clone().multiplyScalar(c).addScaledVector(other, t); this.p.push(q.x + n.x * r, q.y + n.y * r, q.z + n.z * r); this.n.push(n.x, n.y, n.z); this.u.push(s / sides * Math.max(1, Math.round(r0 * 7)), along / 1.1); }
    });
    for (let k = 0; k + 1 < points.length; k++) for (let s = 0; s < sides; s++) { const a = base + k * (sides + 1) + s, b = a + sides + 1; this.i.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  done() { return shape(this.p, this.n, this.u, this.i); }
}
function shape(p, n, u, i) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(i); return g; }

// a tree with a crown. `tall` metres; `low` where the crown begins, `wide` its
// half width and `at` its thickest height as shares of the whole
function crowned({ seed, tall, girth, low, wide, at = 0.6, limbs, cards, size, lean = 0.4, fall = 0, props = 0 }) {
  const r = rnd(seed), wood = new Wood(), tips = [], trunk = [];
  let x = 0, z = 0;
  for (let k = 0; k <= 9; k++) { const t = k / 9; trunk.push(V(x, t * tall * 0.86, z)); x += (r() - 0.5) * lean * t; z += (r() - 0.5) * lean * t; }
  wood.limb([V(0, -0.4, 0), V(0, 0.05, 0).multiplyScalar(1), ...trunk.slice(1)], girth, girth * 0.16, 9);
  // the roots spread it at the ground
  for (let k = 0; k < 5; k++) { const a = k * 1.257 + r(); wood.limb([V(Math.cos(a) * girth * 0.35, girth * 1.7, Math.sin(a) * girth * 0.35), V(Math.cos(a) * girth * 0.85, girth * 0.55, Math.sin(a) * girth * 0.85), V(Math.cos(a) * girth * 1.75, -0.12, Math.sin(a) * girth * 1.75)], girth * 0.5, girth * 0.22, 5); }
  // a mangrove stands on its roots, out of the water
  for (let k = 0; k < props; k++) { const a = k * 2.39996 + r() * 0.6, d = wide * tall * (0.3 + 0.62 * r()), h = 0.9 + r() * 1.3, c = Math.cos(a), s = Math.sin(a); wood.limb([V(c * girth * 0.4, h, s * girth * 0.4), V(c * d * 0.5, h * (0.95 + r() * 0.2), s * d * 0.5), V(c * d * 0.88, h * 0.42, s * d * 0.88), V(c * d, -0.7, s * d)], 0.055, 0.036, 5); }
  const reach = (h) => { const t = (h - low) / (1 - low), m = (at - low) / (1 - low); return wide * tall * Math.sqrt(Math.max(0.03, t < m ? 1 - ((m - t) / m) ** 2 * 0.72 : 1 - ((t - m) / (1 - m)) ** 2)); };
  const spot = (h) => { const q = Math.min(8.999, h / 0.86 * 9), i = Math.floor(q); return trunk[i].clone().lerp(trunk[i + 1], q - i); };
  for (let k = 0; k < limbs; k++) {
    const t = (k + 0.3) / limbs, h = Math.min(0.84, low * 0.86 + t * (0.84 - low * 0.86)), a = k * 2.39996 + r() * 0.5, from = spot(h), end = Math.min(0.985, h + 0.1 + (1 - h) * (0.25 + t * 0.4) - fall), out = reach(end) * (0.82 + r() * 0.24), thick = girth * (0.42 - t * 0.24);
    const to = V(from.x + Math.cos(a) * out, end * tall, from.z + Math.sin(a) * out), mid = from.clone().lerp(to, 0.5).add(V((r() - 0.5) * 0.5, (0.1 - fall) * out * 0.5, (r() - 0.5) * 0.5)), path = [from, from.clone().lerp(mid, 0.55), mid, mid.clone().lerp(to, 0.6).add(V((r() - 0.5) * 0.4, 0.1, (r() - 0.5) * 0.4)), to];
    wood.limb(path, thick, thick * 0.16, 6);
    for (let n = 0; n < 5; n++) {
      const s = 0.36 + n * 0.14, q = Math.min(3.999, s * 4), i = Math.floor(q), b = path[i].clone().lerp(path[i + 1], q - i), c = a + (n % 2 ? 1 : -1) * (0.5 + r() * 0.7), l = out * (0.24 + r() * 0.24), e = V(b.x + Math.cos(c) * l, b.y + l * (0.15 + r() * 0.5 - fall * 2), b.z + Math.sin(c) * l);
      wood.limb([b, b.clone().lerp(e, 0.5).add(V(0, 0.08 * l, 0)), e], thick * 0.36, thick * 0.08, 4);
      tips.push(e, b.clone().lerp(e, 0.55));
    }
    tips.push(to, path[3]);
  }
  tips.push(V(trunk[9].x, tall * 0.93, trunk[9].z), trunk[9]);
  // leaves: cards about the ends of the boughs, all lit from the middle of the crown
  const p = [], nn = [], u = [], ix = [], mid = V(0, tall * (low + at) / 2, 0), S = V(0, 0, 0), T = V(0, 0, 0), N = V(0, 0, 0);
  for (let k = 0; k < cards; k++) {
    const tip = tips[k % tips.length], c = tip.clone().add(V((r() - 0.5) * size * 0.95, (r() - 0.35) * size * 0.75, (r() - 0.5) * size * 0.95)), s = size * (0.68 + r() * 0.5), out = c.clone().sub(mid).normalize();
    N.set(r() - 0.5, r() * 0.8 + 0.1, r() - 0.5).normalize().lerp(out, 0.35).normalize();
    S.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(N).normalize(); T.crossVectors(N, S);
    const o = p.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = c.clone().addScaledVector(S, a * s / 2).addScaledVector(T, b * s / 2), l = q.clone().sub(mid); l.y = l.y * 0.8 + tall * 0.12; l.normalize(); p.push(q.x, q.y, q.z); nn.push(l.x, l.y, l.z); u.push((a + 1) / 2, (b + 1) / 2); }
    ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  return [wood.done(), shape(p, nn, u, ix), tips];
}

// a palm: one bare trunk, and fronds that begin upright and end hanging. `bow` how far
// it leans on its way up, `shaft` metres of smooth green under the crown, `wing` half the
// width of a frond as a share of its length
function palm({ seed, tall, girth, many, long, sag, wing, bow = 0, shaft = 0, nuts = 0, parts = 6, fold = 0.5, from = 1.35, to = -0.35 }) {
  const r = rnd(seed), wood = new Wood(), p = [], n = [], u = [], ix = [], trunk = [];
  for (let k = 0; k <= 8; k++) { const t = k / 8; trunk.push(V(bow * t ** 1.7, t * tall + (k ? 0 : -0.4), (r() - 0.5) * 0.12 * t)); }
  wood.limb(trunk, girth, girth * 0.74, 10); wood.limb([V(0, -0.4, 0), V(0, 0.12, 0), V(bow * 0.004, 0.65, 0)], girth * 1.5, girth * 0.97, 10);
  const head = trunk[8].clone(), put = (q, m, a, b) => { p.push(q.x, q.y, q.z); n.push(m.x, m.y, m.z); u.push(a, b); };
  if (shaft) { const o = p.length / 3; for (let j = 0; j <= 3; j++) for (let s = 0; s <= 8; s++) { const a = s / 8 * 6.2832, R = girth * [0.76, 0.98, 0.82, 0.4][j]; put(V(head.x + Math.cos(a) * R, head.y + shaft * j / 3, head.z + Math.sin(a) * R), V(Math.cos(a), 0.15, Math.sin(a)), 0.03, 0.1 + s / 8 * 0.8); } for (let j = 0; j < 3; j++) for (let s = 0; s < 8; s++) { const a = o + j * 9 + s; ix.push(a, a + 9, a + 1, a + 1, a + 9, a + 10); } }
  const top = head.clone().add(V(0, shaft * 0.93, 0));
  for (let k = 0; k < many; k++) {
    const t = (k + 0.5) / many, a = k * 2.39996 + (r() - 0.5) * 0.5, l = long * (0.8 + 0.25 * r()) * (0.78 + 0.3 * Math.sin(t * 3)), half = l * wing, ca = Math.cos(a), sa = Math.sin(a), o = p.length / 3, twist = (r() - 0.5) * 0.7; let e = from + (to - from) * t ** 0.85 + (r() - 0.5) * 0.16, d = 0.06, y = 0;
    for (let i = 0; i <= parts; i++) {
      const s = i / parts, up = V(-Math.sin(e) * ca, Math.cos(e), -Math.sin(e) * sa), side = V(-sa, twist * s, ca), mid = V(top.x + ca * d, top.y + y, top.z + sa * d), light = up.clone().multiplyScalar(0.6).add(V(ca * 0.35, 0.6, sa * 0.35)).normalize();
      for (const b of [-1, 0, 1]) put(mid.clone().addScaledVector(side, b * half * (1 - 0.35 * s)).addScaledVector(up, -Math.abs(b) * half * fold * (0.55 + 0.75 * s)), light.clone().addScaledVector(side, b * 0.3).normalize(), 0.066 + 0.93 * s, (b + 1) / 2);
      d += Math.cos(e) * l / parts; y += Math.sin(e) * l / parts; e -= sag * (0.5 + s) / parts;
    }
    for (let i = 0; i < parts; i++) for (const b of [0, 1]) { const q = o + i * 3 + b; ix.push(q, q + 1, q + 4, q, q + 4, q + 3); }
  }
  for (let k = 0; k < nuts; k++) { const a = k * 2.4 + r(), c = V(top.x + Math.cos(a) * (0.26 + r() * 0.12), top.y - 0.12 - r() * 0.4, top.z + Math.sin(a) * (0.26 + r() * 0.12)), o = p.length / 3; for (let j = 0; j <= 4; j++) for (let s = 0; s <= 6; s++) { const b = j / 4 * Math.PI, g = s / 6 * 6.2832, m = V(Math.sin(b) * Math.cos(g), Math.cos(b), Math.sin(b) * Math.sin(g)); put(c.clone().addScaledVector(m, 0.13), m, 0.03, 0.2 + s * 0.08); } for (let j = 0; j < 4; j++) for (let s = 0; s < 6; s++) { const q = o + j * 7 + s; ix.push(q, q + 1, q + 7, q + 1, q + 8, q + 7); } }
  return [wood.done(), shape(p, n, u, ix), []];
}

// Spanish moss: grey beards that hang from the boughs of what grows by the southern sea
function beards(tips, seed, many, long) {
  const r = rnd(seed), p = [], n = [], u = [], ix = [];
  for (let k = 0; k < many; k++) { const t = tips[Math.floor(r() * tips.length)], l = long * (0.45 + r() * 0.75), w = l * 0.42, a = r() * 3.14, x = t.x + (r() - 0.5) * 1.8, z = t.z + (r() - 0.5) * 1.8, y = t.y + 0.1, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, o = p.length / 3; p.push(x - c, y - l, z - s, x + c, y - l, z + s, x + c, y, z + s, x - c, y, z - s); for (let q = 0; q < 4; q++) n.push(x * 0.06, 0.75, z * 0.06); u.push(0, 0, 1, 0, 1, 1, 0, 1); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  return shape(p, n, u, ix);
}
function moss(seed) {
  return picture(256, 512, (g) => { const r = rnd(seed); for (let k = 0; k < 420; k++) { let x = 128 + (r() - 0.5) * 190, y = r() * 60; const l = 180 + r() * 300 * (1 - Math.abs(x - 128) / 120), v = r(); g.strokeStyle = `rgb(${66 + v * 46 | 0},${72 + v * 44 | 0},${58 + v * 38 | 0})`; g.lineWidth = 1.2 + r() * 1.6; g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 6; q++) { x += (r() - 0.5) * 16; y += l / 6; g.lineTo(x, y); } g.stroke(); } }, [84, 90, 74]);
}

// a spruce: whorls of flat boughs, longest at the foot, that sag and turn up at the tips
function spruce({ seed, tall, wide, low = 0.07 }) {
  const r = rnd(seed), wood = new Wood(), p = [], n = [], u = [], ix = [];
  wood.limb([V(0, -0.4, 0), V(0, tall * 0.3, 0), V(0, tall * 0.7, 0), V(0, tall * 0.98, 0)], tall * 0.019, 0.02, 7);
  const rows = 27;
  for (let k = 0; k < rows; k++) {
    const t = k / (rows - 1), y = tall * (low + (0.985 - low) * (1 - (1 - t) ** 1.15)), each = t > 0.9 ? 4 : t > 0.6 ? 6 : 8, long = (wide * tall * (1 - t) ** 0.86 + 0.22) * (0.9 + r() * 0.2);
    for (let b = 0; b < each; b++) {
      const a = (b + (k % 2) * 0.5 + (r() - 0.5) * 0.35) / each * 6.283, l = long * (0.8 + r() * 0.35), ca = Math.cos(a), sa = Math.sin(a), sag = l * (0.34 - t * 0.5), half = Math.max(0.16, l * 0.31), roll = (r() - 0.5) * 0.5, y0 = y + (r() - 0.5) * tall * 0.02, o = p.length / 3;
      for (let i = 0; i <= 2; i++) { const s = i / 2, d = l * s, dy = y0 - sag * (s === 1 ? 0.86 : s * 1.25) * 1; for (const e of [-1, 1]) { p.push(ca * d - sa * half * e, dy + roll * half * e - Math.abs(e) * half * 0.16, sa * d + ca * half * e); const m = V(ca * (0.35 + s * 0.5) - sa * e * 0.18, 0.72, sa * (0.35 + s * 0.5) + ca * e * 0.18).normalize(); n.push(m.x, m.y, m.z); u.push(s, (e + 1) / 2); } }
      for (let i = 0; i < 2; i++) { const q = o + i * 2; ix.push(q, q + 1, q + 3, q, q + 3, q + 2); }
    }
  }
  return [wood.done(), shape(p, n, u, ix)];
}

// every kind that grows, as [bark, leaves] meshes ready to be drawn many times
export function nursery() {
  let beard = null;
  const oak = bark('oak'), birch = bark('birch'), pine = bark('pine'), grey = bark('cypress'), ringed = bark('palm');
  const kinds = {
    maple: [crowned({ seed: 11, tall: 13, girth: 0.27, low: 0.2, wide: 0.36, at: 0.55, limbs: 13, cards: 430, size: 1.75 }), oak, spray(3, { tones: [[26, 44, 14], [46, 74, 22], [74, 106, 34], [112, 140, 52]], long: 58, wide: 22, many: 620, lobes: 2 })],
    oak: [crowned({ seed: 23, tall: 12, girth: 0.36, low: 0.24, wide: 0.47, at: 0.6, limbs: 14, cards: 480, size: 1.85, lean: 0.7 }), oak, spray(9, { tones: [[24, 36, 16], [42, 60, 24], [64, 86, 34], [96, 114, 50]], long: 46, wide: 15, many: 760 })],
    birch: [crowned({ seed: 31, tall: 13, girth: 0.14, low: 0.3, wide: 0.22, at: 0.58, limbs: 15, cards: 330, size: 1.45, lean: 0.6, fall: 0.04 }), birch, spray(17, { tones: [[46, 66, 20], [78, 104, 32], [112, 138, 48], [150, 166, 70]], long: 34, wide: 14, many: 640 })],
    spruce: [spruce({ seed: 41, tall: 13, wide: 0.23 }), oak, bough(5, [[18, 28, 14], [36, 52, 26], [74, 92, 46]])],
    pine: [crowned({ seed: 53, tall: 17, girth: 0.24, low: 0.52, wide: 0.2, at: 0.74, limbs: 15, cards: 250, size: 1.7, lean: 0.35, fall: 0.03 }), pine, tufts(7, [[26, 44, 18], [52, 78, 32], [96, 120, 54]])],
    // the South's: a live oak wider than it is tall, a loblolly bare for two thirds of the way up, a swamp cypress
    liveoak: [crowned({ seed: 67, tall: 12.5, girth: 0.62, low: 0.13, wide: 0.86, at: 0.46, limbs: 13, cards: 620, size: 2.05, lean: 1.0, fall: 0.07 }), oak, spray(27, { tones: [[20, 31, 15], [34, 49, 22], [50, 68, 30], [74, 89, 45]], long: 30, wide: 11, many: 1050 }), [95, 2.5]],
    loblolly: [crowned({ seed: 71, tall: 23, girth: 0.27, low: 0.6, wide: 0.17, at: 0.8, limbs: 14, cards: 270, size: 2.0, lean: 0.4, fall: 0.02 }), pine, tufts(13, [[30, 48, 20], [62, 86, 34], [112, 130, 62]])],
    cypress: [crowned({ seed: 79, tall: 20, girth: 0.52, low: 0.4, wide: 0.17, at: 0.62, limbs: 15, cards: 300, size: 1.7, lean: 0.3 }), grey, spray(37, { tones: [[32, 48, 19], [52, 72, 28], [74, 95, 39], [101, 117, 56]], long: 20, wide: 4, many: 1500 }), [46, 2.2]],
    // Florida's: the cabbage palm, the royal palm of its avenues, the coconut of its beaches, mangrove, and an orange tree
    sabal: [palm({ seed: 83, tall: 9.4, girth: 0.19, many: 34, long: 2.5, sag: 0.9, wing: 0.5, parts: 3, fold: 0.42, from: 1.45, to: -0.95 }), grey, fan(41, [[34, 50, 26], [62, 84, 40], [104, 122, 62]])],
    royal: [palm({ seed: 89, tall: 14.2, girth: 0.27, many: 20, long: 4.2, sag: 1.9, wing: 0.2, shaft: 1.7, from: 1.42, to: -0.1 }), ringed, frond(43, [[24, 40, 17], [42, 66, 26], [70, 96, 40], [116, 134, 72]], { many: 150, long: 78, thin: 2.6 })],
    coconut: [palm({ seed: 97, tall: 10.6, girth: 0.17, many: 30, long: 4.7, sag: 1.6, wing: 0.2, fold: 0.85, bow: 2.6, nuts: 9, from: 1.4, to: -0.75 }), ringed, frond(47, [[26, 42, 16], [46, 68, 25], [76, 98, 38], [112, 122, 62]], { many: 116, long: 79, thin: 2.5 })],
    mangrove: [crowned({ seed: 101, tall: 6.4, girth: 0.13, low: 0.3, wide: 0.52, at: 0.6, limbs: 12, cards: 360, size: 1.35, lean: 0.7, props: 17 }), grey, spray(53, { tones: [[24, 40, 16], [44, 66, 24], [70, 96, 36], [104, 126, 54]], long: 32, wide: 13, many: 900 })],
    citrus: [crowned({ seed: 103, tall: 4.3, girth: 0.11, low: 0.1, wide: 0.46, at: 0.5, limbs: 11, cards: 330, size: 1.05, lean: 0.2 }), oak, spray(59, { tones: [[18, 36, 14], [32, 56, 20], [52, 80, 30], [86, 112, 48]], long: 40, wide: 15, many: 780, fruit: 13 })],
  };
  return Object.fromEntries(Object.entries(kinds).map(([name, [[wood, crown, tips], rind, map, grey]]) => { const g = new THREE.Group(); g.add(new THREE.Mesh(wood, rind), new THREE.Mesh(crown, leaves(map, name === 'spruce' ? 1.2 : 0.92, ['liveoak', 'loblolly', 'cypress', 'mangrove', 'citrus'].includes(name)))); g.children[1].name = 'leaves'; if (grey) g.add(new THREE.Mesh(beards(tips, 5, ...grey), beard ||= leaves(moss(3), 1, true))); return [name, g]; }));
}

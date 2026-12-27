// The bigger rooms: a two-storey mall, a department store, and the insides of
// the famous places. Same drawing board as interiors.js, with lettering.
import * as THREE from 'three';

const GOODS = [0xc8452f, 0xe3a233, 0x3f7cc0, 0x4f9a53, 0xe9e4d8, 0x8a4f9e, 0xd96c8c, 0x2f8f8a];
const CLOTH = [0x22252c, 0x3b4a63, 0x7a2f35, 0xc9bfa8, 0x55604a, 0x8d8f96, 0xb98a4e, 0xe6e2d8, 0x2f5a5a];
const SKIN = [0xe9e4da, 0xd8d2c6];

export const BIG_SIZES = { mall: [28, 30], store: [24, 24], tech: [14, 18], gems: [10, 11], toys: [14, 16], books: [14, 17], show: [17, 21], deli: [12, 15], pizza: [9, 11], sweets: [9, 10], market: [20, 24] };
export const BIG_HEIGHTS = { mall: 7.4, store: 6.2, tech: 5, books: 5, show: 6, market: 5.4, deli: 4, toys: 4.6, gems: 3.8 };
export const BIG_SHELL = {
  mall: ['tiles', [0xe6e2da]], store: ['tiles', [0xe9e3d6]], tech: ['tiles', [0xe4e6e8]], gems: ['carpet', [0xcfe3e0]], toys: ['boards', [0xd4dcec]],
  books: ['boards', [0xb9a98c]], show: ['carpet', [0x3a1c22]], deli: ['checks', [0xd9caa6]], pizza: ['checks', [0xe2d8c4]], sweets: ['checks', [0xe9d5dc]], market: ['boards', [0x9a5a44]],
};

// ---- things on the floor ----

function mannequin(p, x, z, yaw = 0) {
  const skin = p.pick(SKIN), top = p.pick(CLOTH), legs = p.pick(CLOTH);
  p.rod(0.24, 0.05, 0x2a2a2c, x, 0, z, 'shine', 14);
  for (const s of [-0.09, 0.09]) p.rod(0.075, 0.82, legs, x + Math.cos(yaw) * s, 0.05, z - Math.sin(yaw) * s, 'matte', 8);
  p.add(new THREE.CylinderGeometry(0.2, 0.15, 0.58, 10).scale(1, 1, 0.62), top, x, 1.16, z, yaw);
  for (const s of [-0.24, 0.24]) p.rod(0.05, 0.6, top, x + Math.cos(yaw) * s, 0.84, z - Math.sin(yaw) * s, 'matte', 7);
  p.rod(0.045, 0.12, skin, x, 1.44, z, 'shine', 8);
  p.add(new THREE.SphereGeometry(0.105, 10, 8).scale(0.85, 1.15, 0.95), skin, x, 1.66, z, 0, 'shine');
  p.solid(x, z, 0.45, 0.45, 1.7);
}
// a rail of clothes, `along` x or z
function rail(p, x, z, length, alongZ = false) {
  const put = (w, h, d, c, a, y, b, f) => (alongZ ? p.box(d, h, w, c, x + b, y, z + a, 0, f) : p.box(w, h, d, c, x + a, y, z + b, 0, f));
  put(length, 0.03, 0.03, 0xb9bcc2, 0, 1.42, 0, 'shine');
  for (const e of [-length / 2, length / 2]) { put(0.03, 1.45, 0.03, 0xb9bcc2, e, 0, 0, 'shine'); put(0.05, 0.03, 0.5, 0xb9bcc2, e, 0, 0, 'shine'); }
  const run = p.pick(CLOTH);
  for (let a = -length / 2 + 0.1; a < length / 2 - 0.08; a += 0.085) put(0.05, 0.72 + p.random() * 0.18, 0.42, p.random() < 0.6 ? run : p.pick(CLOTH), a, 0.5, 0);
  if (alongZ) p.solid(x, z, 0.5, length, 1.4); else p.solid(x, z, length, 0.5, 1.4);
}
// a table with folded things in stacks
function stacks(p, x, z, w = 1.5, d = 0.9) {
  p.table(x, z, w, d, 0xb08a5a, 0.78);
  for (let a = -w / 2 + 0.22; a < w / 2 - 0.1; a += 0.34) for (const b of [-d / 4, d / 4]) {
    const c = p.pick(CLOTH), n = 2 + Math.floor(p.random() * 4);
    for (let i = 0; i < n; i++) p.box(0.28, 0.045, 0.32, i % 2 ? c : p.pick(CLOTH), x + a, 0.83 + i * 0.048, z + b);
  }
}
function laptop(p, x, y, z, yaw = 0) {
  p.box(0.32, 0.016, 0.22, 0xb9bdc3, x, y, z, yaw, 'shine');
  p.box(0.27, 0.004, 0.1, 0x22252b, x + Math.sin(yaw) * 0.03, y + 0.016, z + Math.cos(yaw) * 0.03, yaw);
  const s = -0.12;
  p.box(0.32, 0.21, 0.012, 0x9da2a9, x + Math.sin(yaw) * s, y + 0.01, z + Math.cos(yaw) * s, yaw, 'shine');
  p.box(0.29, 0.18, 0.004, p.pick([0x6fb7ff, 0xffa45c, 0x9f8cff, 0x7ee0c0]), x + Math.sin(yaw) * (s + 0.009), y + 0.025, z + Math.cos(yaw) * (s + 0.009), yaw, 'glow');
}
const phone = (p, x, y, z) => { p.box(0.08, 0.1, 0.05, 0xd5d8dd, x, y, z, 0, 'shine'); p.box(0.075, 0.15, 0.01, 0x15171b, x, y + 0.08, z + 0.03, 0, 'shine'); p.box(0.066, 0.135, 0.003, p.pick([0x6fb7ff, 0xffa45c, 0xc58cff]), x, y + 0.087, z + 0.037, 0, 'glow'); };
function pillar(p, x, z, tall, colour, cap = 0xc9a35a) {
  p.box(0.62, tall, 0.62, colour, x, 0, z);
  p.box(0.74, 0.3, 0.74, cap, x, 0, z, 0, 'shine');
  p.box(0.74, 0.2, 0.74, cap, x, tall - 0.55, z, 0, 'shine');
  p.solid(x, z, 0.7, 0.7, tall);
}
function bench(p, x, z, alongZ) {
  const [w, d] = alongZ ? [0.5, 1.7] : [1.7, 0.5];
  p.box(w, 0.07, d, 0x9a6b42, x, 0.42, z);
  for (const e of [-0.65, 0.65]) p.box(alongZ ? 0.4 : 0.08, 0.42, alongZ ? 0.08 : 0.4, 0x2a2b2e, x + (alongZ ? 0 : e), 0, z + (alongZ ? e : 0), 0, 'shine');
  p.solid(x, z, w, d, 0.5);
}
function escalator(p, x, z0, rise, dark = 0x24262b) {
  // goes up away from the door
  const run = rise / Math.tan(0.52), long = Math.hypot(run, rise);
  for (const [w, h, c, dx, dy, f] of [[1.0, 0.3, dark, 0, -0.12, 'matte'], [0.12, 0.7, 0xaeb3ba, -0.56, 0.3, 'shine'], [0.12, 0.7, 0xaeb3ba, 0.56, 0.3, 'shine'], [0.14, 0.07, 0x101114, -0.56, 0.68, 'matte'], [0.14, 0.07, 0x101114, 0.56, 0.68, 'matte']]) {
    const g = new THREE.BoxGeometry(w, h, long).rotateX(-0.52);
    p.add(g, c, x + dx, rise / 2 + dy, z0 + run / 2, 0, f);
  }
  for (let i = 0; i < rise / 0.2; i++) p.box(0.96, 0.03, 0.05, 0xd9b23a, x, i * 0.2 + 0.08, z0 + (i * 0.2) / Math.tan(0.52));
  p.solid(x, z0 + run / 2, 1.3, run, rise);
}

// ---- a shop off the side of a hall ----

// `sx` is which side; `a` runs along the hall and `b` back into the shop
function stall(p, sx, z0, len, deep, { kind, name, colour, spot, label, clerk = null }) {
  const inner = p.w / 2 - deep, mid = z0 + len / 2, face = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
  const X = (b) => sx * (inner + b);
  const B = (along, h, back, c, a, y, b, f) => p.box(back, h, along, c, X(b), y, mid + a, 0, f);
  const solid = (along, back, a, b, top) => p.solid(X(b), mid + a, back, along, top);
  const tone = new THREE.Color(colour).lerp(new THREE.Color(0xf2efe8), 0.72).getHex();
  B(len - 0.16, 0.02, deep, 0xcfc6b6, 0, 0, deep / 2);
  B(len - 0.16, 3.4, 0.06, tone, 0, 0, deep - 0.05);
  for (const e of [-1, 1]) { B(0.16, 3.5, deep, 0xf0ede6, e * len / 2, 0, deep / 2); solid(0.16, deep, e * len / 2, deep / 2, 3.5); }
  B(len, 0.8, 0.2, colour, 0, 2.72, 0.05);
  p.label(name, '#fff8e8', colour, X(-0.07), 3.12, mid, face, Math.min(len - 0.5, 5.2), 0.66);
  B(len - 1, 0.03, 0.24, 0xfff3d8, 0, 3.44, deep * 0.5, 'glow');
  B(len - 1, 0.03, 0.24, 0xfff3d8, 0, 3.44, deep * 0.2, 'glow');
  // the till at the back corner, and who is on it
  const ta = len / 2 - 1.5, tb = deep - 1.5;
  B(1.9, 1.0, 0.6, 0x5b4636, ta, 0, tb);
  B(1.98, 0.05, 0.7, 0xe4e0d6, ta, 1.0, tb, 'shine');
  B(0.32, 0.26, 0.05, 0x1a1c20, ta + 0.4, 1.06, tb, 'shine');
  solid(1.9, 0.6, ta, tb, 1.05);
  p.stand(X(tb + 0.75), mid + ta, face, ['waiting', 'listen', 'look_around', 'work_table'], clerk);
  p.spot(spot || kind, X(tb - 0.9), mid + ta, label || name);

  if (kind === 'clothes') {
    for (const a of [-len / 2 + 1.1, -0.2]) rail(p, X(1.3), mid + a, 1.6, true);
    rail(p, X(deep - 0.6), mid - len / 2 + 1.5, 2.2, true);
    stacks(p, X(deep / 2 + 0.1), mid - 0.8, 0.9, 1.5);
    mannequin(p, X(0.55), mid + len / 2 - 0.8, face);
    mannequin(p, X(0.55), mid + len / 2 - 1.6, face);
  } else if (kind === 'tech') {
    for (const a of [-1.6, 0.5]) {
      p.table(X(1.9), mid + a, 0.8, 1.7, 0xd8c4a2, 0.86);
      for (const k of [-0.5, 0.05, 0.6]) (k > 0.5 ? phone(p, X(1.9), 0.91, mid + a + k) : laptop(p, X(1.9), 0.91, mid + a + k, face));
    }
    for (let a = -len / 2 + 1; a < 0.6; a += 1.5) p.screen(X(deep - 0.12), 1.3, mid + a, 1.3, 0.78, face + Math.PI, p.pick([0x5aa7e0, 0xe07f5a, 0x7ad08a, 0x9b7be0]));
  } else if (kind === 'sport') {
    for (let y = 0.5; y < 2.5; y += 0.42) {
      B(len - 3.4, 0.03, 0.3, 0x3a3c40, -1.2, y, deep - 0.25);
      for (let a = -len / 2 + 0.7; a < len / 2 - 3; a += 0.36) { const c = p.pick(GOODS); B(0.13, 0.08, 0.27, c, a, y + 0.06, deep - 0.26); B(0.13, 0.035, 0.29, 0xf2f2f2, a, y + 0.03, deep - 0.26); }
    }
    rail(p, X(1.4), mid - 1.2, 1.9, true);
    mannequin(p, X(0.6), mid + 1.4, face);
    for (let i = 0; i < 7; i++) p.ball(0.12, p.pick([0xd9742b, 0xf0f0ec, 0x2f7a3a]), X(2.8) + (i % 3) * 0.24, 0.12 + Math.floor(i / 3) * 0.2, mid + 0.6 + (i % 2) * 0.2);
  } else if (kind === 'beauty') {
    for (const a of [-1.8, 0.2]) {
      B(1.5, 0.95, 0.7, 0xf0e8e8, a, 0, 1.6);
      B(1.54, 0.04, 0.74, 0xd9b45a, a, 0.95, 1.6, 'shine');
      solid(1.5, 0.7, a, 1.6, 1);
      for (let i = 0; i < 16; i++) p.rod(0.025 + p.random() * 0.02, 0.08 + p.random() * 0.12, p.pick([0xd96c8c, 0xe9c6a0, 0xb8d8e8, 0xc9a35a, 0x8a4f9e]), X(1.4 + (i % 2) * 0.35), 0.99, mid + a - 0.6 + (i >> 1) * 0.17, 'shine', 7);
    }
    for (let y = 0.6; y < 2.5; y += 0.45) { B(len - 3, 0.03, 0.26, 0xe9d9c0, -1.2, y, deep - 0.22); for (let a = -len / 2 + 0.5; a < len / 2 - 3; a += 0.14) B(0.09, 0.12 + p.random() * 0.16, 0.09, p.pick([0xd96c8c, 0xf0e8e8, 0xb8d8e8, 0xc9a35a]), a, y + 0.03, deep - 0.22, 'shine'); }
  } else if (kind === 'books') {
    for (let y = 0.15; y < 2.5; y += 0.36) { B(len - 0.5, 0.03, 0.28, 0x5b3a26, 0, y, deep - 0.22); for (let a = -len / 2 + 0.35; a < len / 2 - 0.35; a += 0.055) if (p.random() < 0.93) B(0.045, 0.2 + p.random() * 0.1, 0.19, p.pick(GOODS), a, y + 0.03, deep - 0.24); }
    p.table(X(1.7), mid - 1, 0.9, 1.8, 0x6a4a34, 0.76);
    for (let i = 0; i < 14; i++) p.box(0.24, 0.05 + p.random() * 0.12, 0.18, p.pick(GOODS), X(1.5 + (i % 2) * 0.4), 0.81, mid - 1.75 + (i >> 1) * 0.25);
  } else if (kind === 'food') {
    // a counter right along the front, the kitchen behind it, the menu over it
    B(len - 3, 1.05, 0.7, 0xc9ccd1, -1.4, 0, 1.4, 'shine');
    B(len - 2.9, 0.05, 0.8, 0x2a2b2e, -1.4, 1.05, 1.4, 'shine');
    solid(len - 3, 0.7, -1.4, 1.4, 1.1);
    B(len - 3, 0.9, 0.6, 0x9da2a9, -1.4, 0, deep - 0.5, 'shine');
    for (let a = -len / 2 + 0.8; a < len / 2 - 3; a += 0.75) p.rod(0.17, 0.22, 0xd9dbde, X(deep - 0.5), 0.9, mid + a, 'shine', 12);
    B(len - 3.2, 0.7, 0.05, 0x17181c, -1.4, 1.95, deep - 0.12);
    for (let i = 0; i < 9; i++) B(0.9 + p.random() * 0.4, 0.04, 0.01, 0xffe3a0, -len / 2 + 1.2 + (i % 3) * 1.3, 2.06 + Math.floor(i / 3) * 0.18, deep - 0.16, 'glow');
    p.stand(X(2.3), mid - 1.6, face, ['work_table', 'work_mid', 'waiting']);
  } else if (kind === 'produce') {
    for (const [a, c] of [[-len / 2 + 0.9, 0xd9481f], [-len / 2 + 2.1, 0x7cae3a], [-len / 2 + 3.3, 0xf0b31c]]) {
      B(1.05, 0.75, 0.9, 0x7a5230, a, 0, 0.9);
      solid(1.05, 0.9, a, 0.9, 0.9);
      for (let i = 0; i < 40; i++) p.ball(0.07, c, X(0.9 + (p.random() - 0.5) * 0.7), 0.79 + p.random() * 0.08, mid + a + (p.random() - 0.5) * 0.85);
    }
    for (let y = 0.4; y < 2.2; y += 0.45) { B(len - 3, 0.03, 0.34, 0x8a5a34, -1.3, y, deep - 0.3); for (let a = -len / 2 + 0.5; a < len / 2 - 3; a += 0.17) B(0.13, 0.16 + p.random() * 0.12, 0.13, p.pick(GOODS), a, y + 0.03, deep - 0.3); }
  } else if (kind === 'counter') {
    // cheese, fish or bread under glass
    B(len - 3, 0.7, 0.9, 0xe8e6e0, -1.4, 0, 1.3);
    B(len - 3, 0.05, 0.92, 0xf4f8fa, -1.4, 0.7, 1.3, 'glow');
    solid(len - 3, 0.9, -1.4, 1.3, 1.3);
    for (let i = 0; i < 26; i++) B(0.16 + p.random() * 0.16, 0.1 + p.random() * 0.12, 0.2, p.pick(clerk === 'fish' ? [0xd98a72, 0xb9c2c9, 0xe9d9cf] : [0xe3b24a, 0xf0dda0, 0xc98a3a, 0x9a5a2c]), -len / 2 + 0.5 + p.random() * (len - 3.6), 0.75, 1.05 + p.random() * 0.5);
    B(len - 3, 0.42, 0.02, 0xcfe4ee, -1.4, 0.78, 0.86, 'shine');
    for (let a = -len / 2 + 0.6; a < len / 2 - 3; a += 0.5) p.rod(0.07, 0.5, p.pick([0x9a4a2c, 0xc98a3a, 0xb0603a]), X(deep - 0.8), 1.9, mid + a, 'matte', 8);
    p.stand(X(2.3), mid - 1.6, face, ['work_table', 'waiting', 'listen']);
  }
}
const shoppers = (p, list) => { for (const [x, z, yaw] of list) p.stand(x, z, yaw, ['waiting', 'look_around', 'phone', 'listen', 'talk'], 'any'); };

export const BIG_ROOMS = {
  mall(p) {
    const { w, d } = p, deep = 6.5, line = w / 2 - deep, up = 3.66;
    const names = p.pick([
      [['THREADLINE', 0x2b3550], ['VOLT & CO', 0x1d1f24], ['PEAK SPORT', 0xb5331f], ['NOODLE YARD', 0xc9761c], ['ROSEMARY & RYE', 0xa04f6c], ['PAGE ONE BOOKS', 0x2f5a40]],
      [['OLD WHARF CLOTHING', 0x33506b], ['CIRCUIT CITY WEST', 0x9c1f26], ['FULL COURT', 0x26282d], ['BURGER BLOCK', 0xb02a25], ['GLOWHOUSE', 0x8a5a9a], ['CORNER BOOKS', 0x5b3a26]],
    ]);
    const kinds = ['clothes', 'tech', 'sport', 'food', 'beauty', 'books'];
    kinds.forEach((kind, i) => {
      const sx = i < 3 ? -1 : 1, z0 = 4 + (i % 3) * 7.6;
      stall(p, sx, z0, 7.4, deep, { kind, name: names[i][0], colour: names[i][1] });
      // the gallery over it: a floor, a glass rail and the shops upstairs
      const mid = z0 + 3.7;
      p.box(deep + 0.7, 0.2, 7.6, 0xe9e6df, sx * (line + deep / 2 - 0.35), 3.52, mid);
      p.box(0.04, 0.95, 7.5, 0xa9c4cc, sx * (line - 0.62), up, mid, 0, 'shine');
      p.box(0.09, 0.06, 7.6, 0xd9dbde, sx * (line - 0.62), up + 0.95, mid, 0, 'shine');
      p.box(0.1, 2.9, 7.2, 0x3a342e, sx * (line + 2.6), up, mid);
      for (const e of [-1.8, 1.8]) p.box(0.04, 2.0, 2.9, 0xffe6b8, sx * (line + 2.53), up + 0.15, mid + e, 0, 'glow');
      p.label(p.pick(['SHOE LOFT', 'KITCHEN & CO', 'LUMEN', 'MR. BUTTON', 'TOYBOX', 'SILVER THREAD', 'EYES OPEN', 'HOME GOODS']), '#ffffff', p.pick([0x26282d, 0x5a2a33, 0x23423a, 0x33426b]),
        sx * (line + 2.5), up + 2.5, mid, sx > 0 ? -Math.PI / 2 : Math.PI / 2, 3.6, 0.5);
    });
    for (const z of [4, 11.6, 19.2, 26.8]) for (const sx of [-1, 1]) pillar(p, sx * (line - 0.35), z, 7.4, 0xd9d4c9, 0xb9bcc2);
    // a fountain in the middle of it
    p.add(new THREE.CylinderGeometry(2.1, 2.2, 0.5, 20), 0xbdb6a8, 0, 0.25, 9.5);
    p.add(new THREE.CylinderGeometry(1.85, 1.85, 0.04, 20), 0x7ab8cc, 0, 0.5, 9.5, 0, 'shine');
    p.add(new THREE.CylinderGeometry(0.35, 0.5, 1.1, 12), 0xc9c2b4, 0, 0.9, 9.5);
    p.add(new THREE.CylinderGeometry(0.95, 0.3, 0.24, 16), 0xc9c2b4, 0, 1.5, 9.5);
    for (let i = 0; i < 14; i++) p.rod(0.02, 0.95, 0xd8eef5, Math.cos(i / 14 * 6.283) * 0.92, 0.55, 9.5 + Math.sin(i / 14 * 6.283) * 0.92, 'glow', 4);
    p.solid(0, 9.5, 4, 4, 0.6);
    for (const [x, z] of [[-3.4, 6], [3.4, 6], [-3.4, 13.2], [3.4, 13.2]]) { p.block(1.3, 0.6, 1.3, 0x8a8478, x, z); p.plant(x, z, 1.9); }
    bench(p, 0, 6.2); bench(p, 0, 12.8); bench(p, -4.6, 16.4, true); bench(p, 4.6, 16.4, true);
    escalator(p, -1.1, 19.2, up);
    escalator(p, 1.1, 19.2, up);
    p.box(w - deep * 2 + 1.4, 0.2, 4, 0xe9e6df, 0, 3.52, d - 2);
    p.box(w - deep * 2, 2.6, 0.08, 0x2b2f38, 0, up, d - 0.1);
    p.label('DINING  ·  CINEMA  ·  PARKING', '#ffe3a0', 0x2b2f38, 0, up + 1.4, d - 0.2, Math.PI, 8, 0.8);
    // which shop is where
    p.block(1.2, 2.1, 0.3, 0x1d2026, 4.6, 4.2);
    p.label('DIRECTORY', '#9fd4ff', 0x1d2026, 4.6, 1.75, 4.03, Math.PI, 1.0, 0.26);
    for (let i = 0; i < 6; i++) p.box(0.85, 0.05, 0.01, [0x6fb7ff, 0xffffff][i % 2], 4.6, 0.7 + i * 0.14, 4.04, 0, 'glow');
    // tables by the food counter
    for (const [x, z] of [[4.9, 21], [4.9, 23.4], [3.2, 25.6]]) {
      p.add(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 14), 0xe6e0d2, x, 0.74, z);
      p.rod(0.04, 0.74, 0x3a3a3c, x, 0, z, 'shine');
      p.solid(x, z, 0.7, 0.7, 0.75);
      p.chair(x - 0.72, z, Math.PI / 2, 0xc9761c);
      p.chair(x + 0.72, z, -Math.PI / 2, 0xc9761c);
      p.seat(x - 0.72, z, Math.PI / 2, 0.45);
    }
    // daylight down the middle
    for (let z = 5; z < d - 5; z += 4.2) p.box(5.5, 0.05, 3.2, 0xdcecff, 0, 7.3, z, 0, 'glow');
    shoppers(p, [[-2.6, 8.2, 1.2], [2.9, 11, -2], [-3.6, 17.6, 2.4], [2.2, 15.4, 0.4], [-8.6, 9, -1.4], [9.2, 17, 1.6]]);
  },

  store(p) {
    const { w, d } = p, tall = 6.2;
    for (const x of [-6, 6]) for (const z of [5.5, 11.5, 17.5]) pillar(p, x, z, tall, 0xf1ece0);
    // islands of glass counters
    const island = (x, z, goods, name) => {
      p.box(3.2, 0.95, 2, 0xf4f0e6, x, 0, z);
      p.box(3.26, 0.04, 2.06, 0xd9b45a, x, 0.95, z, 0, 'shine');
      p.box(3.1, 0.26, 1.9, 0xdceaf0, x, 0.99, z, 0, 'shine');
      p.solid(x, z, 3.2, 2, 1.3);
      for (let i = 0; i < 26; i++) p.rod(0.03 + p.random() * 0.03, 0.1 + p.random() * 0.14, p.pick(goods), x - 1.4 + (i % 13) * 0.23, 1.25, z - 0.7 + (i > 12 ? 1.4 : 0), 'shine', 7);
      p.box(0.06, 1.2, 0.06, 0xd9b45a, x, 1.25, z, 0, 'shine');
      for (const yaw of [0, Math.PI]) p.label(name, '#2a2418', 0xf4efe2, x, 2.55, z + (yaw ? -0.05 : 0.05), yaw, 1.9, 0.34);
    };
    island(-2.6, 6, [0xd96c8c, 0xe9c6a0, 0xc9a35a, 0xf0e8e8], 'FRAGRANCE');
    island(2.6, 6, [0xc22e4a, 0x8a4f9e, 0xf0c0c8, 0x2a2a2c], 'COSMETICS');
    island(-2.6, 11.4, [0xc9a35a, 0xe8e8ea, 0x7fb8d8], 'WATCHES');
    p.spot('beauty', 0, 6, 'Beauty counter');
    p.stand(0, 7.6, Math.PI, ['waiting', 'listen', 'look_around']);
    // jewellery, under glass and worth breaking
    island(2.6, 11.4, [0xe8f4ff, 0xc9a35a, 0x9adfd0], 'JEWELLERY');
    p.spot('case', 2.6, 9.9, 'Jewellery case');
    p.stand(4.8, 11.4, -Math.PI / 2, ['waiting', 'look_around'], 'security_male_01');
    // clothes down both sides
    for (const sx of [-1, 1]) {
      for (const z of [5, 8.4, 11.8, 15.2]) { rail(p, sx * (w / 2 - 1.2), z, 2.6, true); if (z < 15) stacks(p, sx * (w / 2 - 3.2), z + 0.4, 0.95, 1.5); }
      for (const z of [3.2, 6.8, 13.6]) mannequin(p, sx * (w / 2 - 2.6), z, -sx * Math.PI / 2);
      p.label(sx < 0 ? 'MEN' : 'WOMEN', '#2a2418', 0xf4efe2, sx * (w / 2 - 0.08), 3.3, 10, -sx * Math.PI / 2, 3, 0.7);
      p.box(0.05, 0.5, d - 6, 0xfff1d6, sx * (w / 2 - 0.1), 2.6, d / 2, 0, 'glow');
    }
    p.counter(-w / 2 + 4.6, d - 3.2, 2.4, 0x5b4636);
    p.register(-w / 2 + 4.6, d - 3.2);
    p.stand(-w / 2 + 4.6, d - 2.4, Math.PI, ['waiting', 'listen', 'work_table']);
    p.spot('clothes', -w / 2 + 4.6, d - 4.2, 'Fashion till');
    // the wall of shoes
    for (let y = 0.5; y < 2.4; y += 0.4) { p.box(6, 0.03, 0.3, 0xd9b45a, w / 2 - 4.6, y, d - 0.3, 0, 'shine'); for (let x = 0; x < 15; x++) p.box(0.12, 0.09, 0.27, p.pick(CLOTH), w / 2 - 7.4 + x * 0.4, y + 0.04, d - 0.32); }
    p.label('SHOES', '#2a2418', 0xf4efe2, w / 2 - 4.6, 3, d - 0.12, Math.PI, 2.4, 0.6);
    bench(p, w / 2 - 4.6, d - 2.6);
    escalator(p, -0.8, 14.6, 3.7); escalator(p, 0.8, 14.6, 3.7);
    p.box(7, 0.2, 3, 0xefe9dc, 0, 3.6, d - 1.5);
    p.box(7, 0.9, 0.04, 0xa9c4cc, 0, 3.8, d - 3, 0, 'shine');
    // chandeliers
    for (const z of [6, 11.5]) for (const [r, y] of [[0.9, 4.9], [0.55, 4.55]]) for (let i = 0; i < 14; i++) p.ball(0.07, 0xffe9b8, Math.cos(i / 14 * 6.283) * r, y, z + Math.sin(i / 14 * 6.283) * r, 'glow');
    shoppers(p, [[-0.8, 3.6, 0.6], [-4.8, 8.6, -1.2], [5.6, 14, 2.2], [0.4, 12.8, 3], [-8.2, 13.4, 1]]);
  },

  tech(p) {
    const { w, d } = p;
    for (const x of [-3.2, 3.2]) for (const z of [4.6, 8.2, 11.8]) {
      p.table(x, z, 1.3, 2.7, 0xcfae80, 0.92);
      for (const k of [-0.95, -0.3, 0.35, 1]) { (k + z) % 2 < 1 ? laptop(p, x - 0.3, 0.97, z + k, Math.PI / 2) : phone(p, x - 0.3, 0.97, z + k); phone(p, x + 0.35, 0.97, z + k); }
    }
    for (const sx of [-1, 1]) for (const z of [4, 7.6, 11.2]) p.screen(sx * (w / 2 - 0.06), 1.4, z, 2.8, 1.5, sx * Math.PI / 2, p.pick([0x6fb7ff, 0xff9f6a, 0x9f8cff, 0x7ee0c0]));
    p.counter(0, d - 2.2, 6, 0xcfae80);
    p.register(-1.4, d - 2.2);
    p.stand(-1.4, d - 1.4, Math.PI, ['waiting', 'listen', 'work_table']);
    p.stand(1.6, d - 1.4, Math.PI, ['listen', 'phone', 'waiting']);
    p.spot('tech', -1.4, d - 3.1, 'Counter');
    p.screen(0, 2.1, d - 0.06, 7.4, 1.6, 0, 0xe8f2ff);
    for (let z = 3; z < d - 2; z += 2.2) p.box(w - 2, 0.03, 0.3, 0xffffff, 0, 4.9, z, 0, 'glow');
    p.plant(-w / 2 + 0.7, 1.2, 1.7); p.plant(w / 2 - 0.7, 1.2, 1.7);
    shoppers(p, [[-1.9, 5, -1.5], [1.9, 8.6, 1.5], [-4.6, 11, 1.4], [4.6, 5.4, -1.4]]);
  },

  gems(p) {
    const { w, d } = p;
    for (const [x, z, a, b] of [[-w / 2 + 1, 5, 0.8, 5], [w / 2 - 1, 5, 0.8, 5], [0, d - 2.4, 4.4, 0.8]]) {
      p.box(a, 0.85, b, 0x5b3a26, x, 0, z);
      p.box(a + 0.04, 0.04, b + 0.04, 0xd9b45a, x, 0.85, z, 0, 'shine');
      p.box(a - 0.05, 0.03, b - 0.05, 0x16343a, x, 0.89, z);
      p.box(a, 0.02, b, 0xcfe8ee, x, 1.16, z, 0, 'shine');
      p.solid(x, z, a, b, 1.2);
      for (let i = 0; i < 30; i++) p.ball(0.022 + p.random() * 0.02, p.pick([0xe8f8ff, 0xffe39a, 0x9adfd0, 0xff8aa0]), x + (p.random() - 0.5) * (a - 0.3), 0.96, z + (p.random() - 0.5) * (b - 0.3), 'glow');
    }
    p.stand(0, d - 1.4, Math.PI, ['waiting', 'listen', 'look_around'], 'business_male_01');
    p.stand(1.6, 1.3, 0, ['waiting', 'look_around'], 'security_male_01');
    p.spot('case', -w / 2 + 2, 5, 'The cases');
    p.spot('gems', 0, d - 3.4, 'Counter');
    for (let i = 0; i < 18; i++) p.ball(0.06, 0xffeec8, Math.cos(i / 18 * 6.283) * 0.8, 3, 5 + Math.sin(i / 18 * 6.283) * 0.8, 'glow');
    p.box(3, 0.012, 5, 0x2f6a6a, 0, 0, 5);
    shoppers(p, [[-w / 2 + 2, 3.4, -1.5]]);
  },

  toys(p) {
    const { w, d } = p;
    for (const z of [5, 7.6]) for (const x of [-w / 2 + 2.4, w / 2 - 2.4]) p.shelves(x, z, 3, [0xe5342b, 0xf6c224, 0x2f8fe0, 0x37b24d, 0xff7ab0, 0x8a4fe0], 1.6);
    // a bear as tall as a man, and soldiers either side of the door
    const bear = 0xa9743f;
    for (const [r, x, y, z] of [[0.75, 0, 0.8, d - 2], [0.5, 0, 1.85, d - 2.1], [0.17, -0.4, 2.25, d - 2.05], [0.17, 0.4, 2.25, d - 2.05], [0.3, -0.75, 1.05, d - 2.3], [0.3, 0.75, 1.05, d - 2.3], [0.34, -0.45, 0.3, d - 2.6], [0.34, 0.45, 0.3, d - 2.6]]) p.ball(r, bear, x, y, z);
    p.ball(0.2, 0xd9b48a, 0, 1.76, d - 2.52); p.ball(0.06, 0x1b1410, 0, 1.83, d - 2.7);
    for (const s of [-0.17, 0.17]) p.ball(0.045, 0x120d0a, s, 2, d - 2.53);
    p.box(0.7, 0.16, 0.1, 0xc22e2e, 0, 1.36, d - 2.6);
    p.solid(0, d - 2, 1.8, 1.6, 2.2);
    // the piano on the floor that is played with the feet
    p.box(6, 0.05, 1.7, 0x141418, 0, 0, 10.6);
    for (let i = 0; i < 15; i++) { p.box(0.36, 0.03, 1.5, 0xf6f4ee, -2.73 + i * 0.39, 0.05, 10.6); if (![2, 6, 9, 13].includes(i) && i < 14) p.box(0.2, 0.02, 0.85, 0x18181c, -2.53 + i * 0.39, 0.08, 10.94); }
    p.spot('piano', 0, 10.6, 'Floor piano');
    p.counter(-w / 2 + 2, d - 2.4, 2.4, 0xc22e2e); p.register(-w / 2 + 2, d - 2.4);
    p.stand(-w / 2 + 2, d - 1.6, Math.PI, ['waiting', 'laugh', 'listen']);
    p.spot('toys', -w / 2 + 2, d - 3.4, 'Till');
    for (let i = 0; i < 34; i++) p.ball(0.1 + p.random() * 0.1, p.pick(GOODS), (p.random() - 0.5) * (w - 1), 3.9 + p.random() * 0.5, 2 + p.random() * (d - 3));
    shoppers(p, [[-1.6, 5.6, 1], [2, 8.4, 2.6], [3.2, 12.8, -1.4]]);
  },

  books(p) {
    const { w, d } = p;
    const wall = (x, z, len, alongZ, tall) => {
      for (let y = 0.1; y < tall; y += 0.36) {
        for (let a = -len / 2; a < len / 2; a += 0.058) {
          if (p.random() < 0.05) continue;
          const h = 0.2 + p.random() * 0.1, c = p.pick([...GOODS, 0x5b3a26, 0x2b3550, 0x7a2f35, 0xc9bfa8]);
          alongZ ? p.box(0.2, h, 0.05, c, x, y + 0.03, z + a) : p.box(0.05, h, 0.2, c, x + a, y + 0.03, z);
        }
        alongZ ? p.box(0.34, 0.03, len, 0x5b3a26, x, y, z) : p.box(len, 0.03, 0.34, 0x5b3a26, x, y, z);
      }
      alongZ ? p.solid(x, z, 0.36, len, tall) : p.solid(x, z, len, 0.36, tall);
    };
    wall(-w / 2 + 0.2, d / 2 + 1, d - 4, true, 3.8);
    wall(w / 2 - 0.2, d / 2 + 1, d - 4, true, 3.8);
    for (const z of [9.6, 12]) wall(-2.4, z, 4.4, false, 2.1);
    for (const x of [-2.6, 1.4]) {
      p.table(x, 5.2, 2.2, 1.2, 0x6a4a34, 0.78);
      for (let i = 0; i < 20; i++) p.box(0.17, 0.05 + p.random() * 0.2, 0.24, p.pick(GOODS), x - 0.9 + (i % 10) * 0.2, 0.83, 4.95 + (i > 9 ? 0.5 : 0));
    }
    // the ladder on its rail, and somewhere to sit
    for (const s of [-0.2, 0.2]) p.add(new THREE.BoxGeometry(0.05, 3.6, 0.05).rotateZ(0.2), 0x7a5230, w / 2 - 0.95, 1.8, 9 + s);
    for (let y = 0.4; y < 3.4; y += 0.36) p.box(0.05, 0.04, 0.4, 0x7a5230, w / 2 - 0.6 - y * 0.2, y, 9);
    p.block(0.9, 0.42, 0.9, 0x7a2f35, 3.6, 12.6); p.box(0.9, 0.55, 0.2, 0x7a2f35, 3.6, 0.42, 13); p.seat(3.6, 12.5, Math.PI, 0.44);
    p.spot('read', 4.8, 12, 'Reading chair');
    p.counter(3.4, 2.4, 2.6, 0x5b3a26); p.register(3.4, 2.4);
    p.stand(3.4, 3.2, Math.PI, ['waiting', 'documents', 'listen']);
    p.spot('books', 3.4, 1.4, 'Till');
    p.label('18 MILES OF BOOKS', '#fff5df', 0xb0151c, 0, 4.3, d - 0.08, Math.PI, 5.4, 0.7);
    shoppers(p, [[-4.8, 7.6, -1.5], [-0.4, 4, 0], [0.8, 10.8, -2.6], [4.9, 8, 1.5]]);
  },

  show(p) {
    const { w, d } = p;
    // the stage, its curtain and lights
    p.block(w - 4, 0.7, 4, 0x2a1a12, 0, d - 2.2);
    p.box(w - 3.8, 0.05, 4.1, 0x6a4128, 0, 0.7, d - 2.2);
    for (let x = -w / 2 + 2; x < w / 2 - 1.8; x += 0.3) p.rod(0.16, 4.4, 0x8c1220, x, 0.72, d - 0.4, 'matte', 7);
    for (let x = -w / 2 + 2.2; x < w / 2 - 1.8; x += 0.5) p.box(0.14, 0.06, 0.1, 0xffe0a0, x, 0.68, d - 4.25, 0, 'glow');
    for (const [x, c] of [[-4, 0xff9a5a], [-1.5, 0xffe9c0], [1.5, 0x9fd0ff], [4, 0xff7ab8]]) { p.rod(0.16, 0.34, 0x18181c, x, 5.2, d - 5); p.rod(0.13, 0.02, c, x, 5.17, d - 5, 'glow'); }
    p.rod(0.02, 1.45, 0xb9bcc2, 0, 0.75, d - 2.9, 'shine', 6); p.ball(0.05, 0x1a1a1c, 0, 2.24, d - 2.9, 'shine');
    p.block(1.5, 1.7, 0.7, 0x141418, 4.2, d - 1.6);
    p.decks.push({ x0: p.cx - w / 2 + 2, x1: p.cx + w / 2 - 2, z0: p.cz + d - 4.2, z1: p.cz + d - 0.2, y: 0.75 });
    p.stands.push({ x: p.cx, z: p.cz + d - 2.4, yaw: Math.PI, clips: ['talk_excited', 'explain', 'laugh', 'talk'], who: null });
    // rows of seats
    for (let row = 0; row < 5; row++) for (let x = -5; x <= 3; x += 1) {
      const z = 6 + row * 1.7;
      p.box(0.62, 0.1, 0.55, 0x7a1822, x, 0.4, z); p.box(0.62, 0.62, 0.1, 0x7a1822, x, 0.46, z - 0.28); p.box(0.08, 0.42, 0.5, 0x222226, x - 0.34, 0, z);
      if (p.random() < 0.3 && p.seats.length < 14) p.seat(x, z, 0, 0.46);
    }
    p.spot('show', 4, 4.4, 'Box office');
    p.block(0.7, 1.1, 5, 0x3a2416, w / 2 - 1.8, 8, 'shine');
    p.box(0.8, 0.05, 5.1, 0x9a6b42, w / 2 - 1.8, 1.1, 8, 0, 'shine');
    for (let i = 0; i < 40; i++) p.rod(0.04, 0.26, p.pick([0x2f6b34, 0xc98a3a, 0xe9e4d8, 0x7a2f35]), w / 2 - 0.3, 1.1 + (i % 3) * 0.45, 5.8 + (i / 3 | 0) * 0.33, 'shine', 7);
    p.stand(w / 2 - 1, 8, -Math.PI / 2, ['waiting', 'work_table', 'listen']);
    p.spot('bar', w / 2 - 2.7, 8, 'Bar');
    shoppers(p, [[w / 2 - 2.8, 6.2, Math.PI / 2], [w / 2 - 2.8, 9.8, Math.PI / 2]]);
  },

  deli(p) {
    const { w, d } = p;
    // the long counter, the men carving behind it and the salamis over it
    p.block(0.95, 1.1, d - 4.4, 0xb9bcc2, w / 2 - 2.2, d / 2 + 0.6, 'shine');
    p.box(1.05, 0.05, d - 4.3, 0xe6e0d2, w / 2 - 2.2, 1.1, d / 2 + 0.6, 0, 'shine');
    p.box(0.03, 0.5, d - 4.6, 0xcfe4ee, w / 2 - 2.62, 1.15, d / 2 + 0.6, 0, 'shine');
    for (let z = 3.4; z < d - 1.4; z += 0.42) { p.add(new THREE.SphereGeometry(0.14, 8, 6).scale(1.5, 0.75, 1), p.pick([0x7a2f22, 0x9a4a2c, 0x5b2a1c]), w / 2 - 2.1, 1.25, z); }
    for (let z = 3; z < d - 1.2; z += 0.24) p.rod(0.05, 0.42 + p.random() * 0.2, p.pick([0x7a2f22, 0x8f3a28, 0x5b2a1c]), w / 2 - 1.2, 2.7, z, 'matte', 7);
    p.box(0.04, 0.04, d - 4, 0xb9bcc2, w / 2 - 1.2, 3.3, d / 2 + 0.5, 0, 'shine');
    p.block(0.5, 0.95, d - 5, 0x9da2a9, w / 2 - 0.3, d / 2 + 0.6, 'shine');
    for (const z of [5, 8, 11]) p.stand(w / 2 - 1.1, z, -Math.PI / 2, ['work_table', 'work_mid', 'listen']);
    p.spot('deli', w / 2 - 3.4, 5, 'Cutter’s counter');
    // tables, all of them full of somebody's lunch
    for (const z of [3.6, 6.4, 9.2, 12]) for (const x of [-w / 2 + 1.5, -w / 2 + 4.4]) {
      p.table(x, z, 1.5, 0.8, 0xd9cdb2);
      for (const s of [-1, 1]) for (const k of [-0.4, 0.4]) { p.chair(x + k, z + s * 0.72, s > 0 ? Math.PI : 0, 0x5b3a26); if (p.random() < 0.28 && p.seats.length < 9) p.seat(x + k, z + s * 0.72, s > 0 ? Math.PI : 0, 0.46); }
      p.rod(0.1, 0.02, 0xf2f0ea, x - 0.3, 0.79, z, 'shine'); p.box(0.18, 0.12, 0.12, 0xb9803f, x - 0.3, 0.81, z); p.rod(0.03, 0.14, 0xc8342a, x + 0.1, 0.79, z);
    }
    // a hundred and thirty years of customers, framed
    for (let i = 0; i < 26; i++) p.picture(-w / 2 + 0.03, 1.3 + (i % 3) * 0.55, 2 + (i / 3 | 0) * 1.4, -Math.PI / 2, 0.44, 0.4);
    p.label('CUT TO ORDER  ·  TAKE A TICKET', '#ffe9b0', 0x8e1b1b, 0, 3.2, d - 0.08, Math.PI, 6, 0.56);
    shoppers(p, [[w / 2 - 3.6, 7.6, Math.PI / 2], [w / 2 - 3.6, 9.4, Math.PI / 2]]);
  },

  pizza(p) {
    const { w, d } = p;
    p.block(w - 2.6, 1.1, 0.8, 0xb9bcc2, -0.9, d - 3.2, 'shine');
    p.box(w - 2.6, 0.04, 0.8, 0xfff0d0, -0.9, 1.12, d - 3.2, 0, 'glow');
    p.box(w - 2.6, 0.4, 0.03, 0xcfe4ee, -0.9, 1.16, d - 3.6, 0, 'shine');
    for (let i = 0; i < 5; i++) {
      const x = -w / 2 + 1 + i * 1.15;
      p.add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 18), 0xc98a4a, x, 1.18, d - 3.2);
      p.add(new THREE.CylinderGeometry(0.36, 0.36, 0.032, 18), i % 2 ? 0xe9b84a : 0xd2552c, x, 1.185, d - 3.2);
      for (let k = 0; k < 9; k++) p.rod(0.045, 0.01, 0x9c2a1c, x + (p.random() - 0.5) * 0.5, 1.2, d - 3.2 + (p.random() - 0.5) * 0.5, 'matte', 8);
    }
    // the ovens, glowing
    for (const x of [-2.6, 0]) { p.block(2.2, 1.9, 1, 0x8d9096, x, d - 0.6, 'shine'); for (const y of [0.7, 1.3]) p.box(1.8, 0.3, 0.02, 0xff8a3a, x, y, d - 1.12, 0, 'glow'); }
    p.stand(-0.8, d - 2.2, Math.PI, ['work_table', 'work_mid', 'waiting']);
    p.spot('pizza', -0.8, d - 4.2, 'Counter');
    for (const [x, z] of [[-2.8, 2.6], [2.8, 2.6], [-2.8, 5], [2.8, 5]]) { p.add(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 14), 0xc22e2e, x, 1.06, z); p.rod(0.04, 1.06, 0x3a3a3c, x, 0, z, 'shine'); p.solid(x, z, 0.6, 0.6, 1.1); }
    p.label('CHEESE 3.50   ·   PEPPERONI 4.25   ·   WHITE 4.50', '#ffffff', 0xb02a25, -0.6, 2.75, d - 0.08, Math.PI, 6.4, 0.42);
    shoppers(p, [[-2.1, 2.8, -1.5], [2.1, 5, 1.5], [0.6, 5.6, 0]]);
  },

  sweets(p) {
    const { w, d } = p, sugar = [0xff6fa0, 0x7fd8ff, 0xffe066, 0x9be37a, 0xc58cff, 0xff8a4a, 0xf7f0e8];
    for (const sx of [-1, 1]) for (let y = 0.4; y < 2.4; y += 0.5) {
      p.box(0.4, 0.03, 6, 0xf0e4e8, sx * (w / 2 - 0.25), y, 4.6);
      for (let z = 1.9; z < 7.4; z += 0.34) { p.rod(0.12, 0.3, 0xdfeef4, sx * (w / 2 - 0.26), y + 0.03, z, 'shine', 10); p.rod(0.128, 0.22, p.pick(sugar), sx * (w / 2 - 0.26), y + 0.04, z, 'matte', 10); }
      if (y < 0.5) p.solid(sx * (w / 2 - 0.25), 4.6, 0.45, 6, 2.4);
    }
    p.block(4.4, 0.95, 0.9, 0xf0dfe4, 0, d - 2.6);
    p.box(4.3, 0.03, 0.8, 0xfff6ea, 0, 0.95, d - 2.6, 0, 'glow');
    for (let i = 0; i < 30; i++) { const x = -2 + (i % 10) * 0.44, z = d - 2.85 + (i / 10 | 0) * 0.25; p.rod(0.06, 0.08, 0xc98a5a, x, 0.98, z); p.ball(0.065, p.pick(sugar), x, 1.09, z); }
    p.stand(0, d - 1.5, Math.PI, ['waiting', 'laugh', 'listen']);
    p.spot('sweets', 0, d - 3.6, 'Counter');
    p.label('SWEETS BY THE POUND', '#ffffff', 0xc7446f, 0, 2.7, d - 0.08, Math.PI, 4.6, 0.5);
    p.table(0, 3.2, 1.4, 0.9, 0xffffff);
    for (let i = 0; i < 24; i++) p.box(0.14, 0.18, 0.06, p.pick(sugar), -0.6 + (i % 8) * 0.17, 0.79, 2.95 + (i / 8 | 0) * 0.25);
    shoppers(p, [[-2.6, 3.4, -1.5], [2.6, 5.6, 1.5]]);
  },

  market(p) {
    const { w, d } = p, deep = 5.2, line = w / 2 - deep;
    const list = [['produce', 'GREENS & ROOTS', 0x2f6b34], ['counter', 'CURDS & RIND', 0xb9802c], ['food', 'HOT PLATE', 0xb02a25], ['counter', 'FULTON FISH', 0x23506b], ['counter', 'STONE HEARTH BREAD', 0x7a5230], ['food', 'COFFEE & PASTRY', 0x3a2a20]];
    list.forEach(([kind, name, colour], i) => stall(p, i < 3 ? -1 : 1, 3 + (i % 3) * 6.8, 6.6, deep, { kind, name, colour, spot: kind === 'food' ? 'food' : 'groceries', clerk: name.includes('FISH') ? 'fish' : null }));
    for (const z of [3, 9.8, 16.6]) for (const sx of [-1, 1]) { p.box(0.3, 5.2, 0.3, 0x3a3c40, sx * (line - 0.3), 0, z); p.solid(sx * (line - 0.3), z, 0.3, 0.3, 5); }
    for (let z = 3; z < d; z += 3.4) p.box(w, 0.3, 0.16, 0x3a3c40, 0, 4.9, z);
    for (let z = 3.5; z < d - 2; z += 2.2) for (const x of [-1.6, 1.6]) { p.rod(0.012, 1.4, 0x1a1a1c, x, 3.9, z, 'matte', 4); p.ball(0.12, 0xffd9a0, x, 3.85, z, 'glow'); }
    for (const z of [7, 13.4]) { p.table(0, z, 0.9, 2.6, 0x8a5a34, 0.76); for (const s of [-0.8, 0.8]) for (const k of [-0.7, 0.7]) { p.chair(s, z + k, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0x3a3c40); if (p.random() < 0.6) p.seat(s, z + k, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0.45); } }
    shoppers(p, [[-3.6, 6, -1.5], [3.6, 9.4, 1.5], [-3.4, 15, -1.2], [2.4, 18.4, 0.5]]);
  },
};

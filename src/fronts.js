// The fronts of the famous places. Each kind is built its own way: a limestone
// department store, a glass mall, a black arena wall with its screen, a
// marquee, a white tech shop, and the small tiled and timbered food shops.
// Three draws a front: the body, the lit glass and the lettering.
import * as THREE from 'three';
import { once } from './pace.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit } from './yardkit.js';
import { rng } from './util.js';

// how wide and high, and how far it stands out: past the awnings next door
export const SHAPE = { mall: [20, 9.2], store: [18, 8.8], arena: [22, 9.6], tech: [12, 5.6], grocer: [12, 5.2], show: [9, 6.4], toys: [11, 5.6], luxury: [9, 5.6], books: [9, 5] };
export const SMALL = [7.6, 4.5];
export const OUT = 1.35;

// ---- what is seen through the glass ----

const CELL = [256, 384], KINDS = ['food', 'fashion', 'tech', 'luxury', 'toys', 'books', 'lobby', 'grocer'];
const SEEN = { mall: 'fashion', store: 'fashion', tech: 'tech', luxury: 'luxury', toys: 'toys', books: 'books', show: 'lobby', arena: 'lobby', grocer: 'grocer' };

function room(g, r, wall, floor, light) {
  const [w, h] = CELL;
  g.fillStyle = wall; g.fillRect(0, 0, w, h);
  // the back wall, and the floor and ceiling running up to it
  const back = g.createLinearGradient(0, 70, 0, 290);
  back.addColorStop(0, light); back.addColorStop(1, wall);
  g.fillStyle = back; g.fillRect(40, 74, w - 80, 206);
  g.fillStyle = floor;
  g.beginPath(); g.moveTo(0, h); g.lineTo(40, 280); g.lineTo(w - 40, 280); g.lineTo(w, h); g.fill();
  g.fillStyle = 'rgba(0,0,0,.42)';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(40, 74); g.lineTo(w - 40, 74); g.lineTo(w, 0); g.fill();
  for (let i = 0; i < 3; i++) {
    const y = 16 + i * 21, x = 58 - i * 6;
    g.fillStyle = light;
    for (const s of [x, w / 2, w - x]) { g.beginPath(); g.ellipse(s, y, 13 - i * 3, 5 - i, 0, 0, 7); g.fill(); }
  }
}
function person(g, x, y, s, colour) {
  g.fillStyle = colour;
  g.beginPath(); g.arc(x, y - 62 * s, 8 * s, 0, 7); g.fill();
  g.beginPath(); g.roundRect(x - 14 * s, y - 52 * s, 28 * s, 56 * s, 9 * s); g.fill();
}
const PAINT = {
  food(g, r) {
    room(g, r, '#5a3c28', '#3b2a20', '#ffdf9e');
    g.fillStyle = '#17181b'; g.fillRect(52, 92, 152, 48);
    g.fillStyle = '#f3e3b0';
    for (let i = 0; i < 12; i++) g.fillRect(60 + (i % 3) * 50, 100 + Math.floor(i / 3) * 9, 24 + r() * 14, 3);
    for (const x of [70, 128, 186]) { g.strokeStyle = '#1a1512'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 40); g.lineTo(x, 150); g.stroke(); g.fillStyle = '#ffe7ae'; g.beginPath(); g.arc(x, 156, 9, 0, 7); g.fill(); }
    for (const x of [92, 160]) person(g, x, 238, 1, x === 92 ? '#ece7dc' : '#2b2f3a');
    g.fillStyle = '#d8d2c4'; g.fillRect(20, 232, 216, 16);
    g.fillStyle = '#fff3cf'; g.fillRect(24, 250, 208, 34);
    for (let i = 0; i < 20; i++) { g.fillStyle = ['#a8502c', '#d79b4a', '#7a2f22', '#e6cf8f', '#5d7a37'][i % 5]; g.beginPath(); g.ellipse(34 + i * 10, 272, 7, 7 + r() * 4, 0, 0, 7); g.fill(); }
    g.fillStyle = '#7a4c30'; g.fillRect(20, 286, 216, 70);
    for (const x of [44, 206]) { g.fillStyle = '#c9b48c'; g.fillRect(x - 34, 338, 68, 7); g.fillStyle = '#1e1a18'; g.fillRect(x - 3, 345, 6, 39); person(g, x, 356, 1.25, '#2a2522'); }
  },
  fashion(g, r) {
    const tone = r() < 0.5;
    room(g, r, tone ? '#b9ab95' : '#77818c', tone ? '#8d7f6b' : '#4d5560', '#fff6e2');
    g.fillStyle = tone ? '#8c2230' : '#d9b45a'; g.fillRect(84, 96, 88, 184);
    g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '700 26px Georgia'; g.textAlign = 'center'; g.fillText(tone ? 'NEW' : 'FALL', 128, 134);
    for (const [x, s] of [[72, 1.95], [178, 2.1]]) {
      const top = ['#1d2230', '#a8442f', '#e6dfd0', '#3b5a4a', '#c69a52'][Math.floor(r() * 5)], leg = ['#23262c', '#5b6472', '#c2b59c'][Math.floor(r() * 3)];
      const y = 360;
      g.fillStyle = '#e9e3d8'; g.beginPath(); g.ellipse(x, y - 128 * s, 9 * s, 12 * s, 0, 0, 7); g.fill(); g.fillRect(x - 3 * s, y - 120 * s, 6 * s, 14 * s);
      g.fillStyle = leg; g.fillRect(x - 12 * s, y - 62 * s, 10 * s, 62 * s); g.fillRect(x + 2 * s, y - 62 * s, 10 * s, 62 * s);
      g.fillStyle = top; g.beginPath(); g.moveTo(x - 19 * s, y - 108 * s); g.lineTo(x + 19 * s, y - 108 * s); g.lineTo(x + 15 * s, y - 52 * s); g.lineTo(x - 15 * s, y - 52 * s); g.fill();
      g.fillRect(x - 24 * s, y - 106 * s, 7 * s, 50 * s); g.fillRect(x + 17 * s, y - 106 * s, 7 * s, 50 * s);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x - 17 * s, y - 106 * s, 9 * s, 52 * s);
    }
    g.fillStyle = 'rgba(255,240,205,.25)'; g.fillRect(0, 356, 256, 28);
  },
  tech(g, r) {
    room(g, r, '#dfe3e6', '#b9bcbf', '#ffffff');
    g.fillStyle = '#17191e'; g.fillRect(64, 100, 128, 74);
    const s = g.createLinearGradient(64, 100, 192, 174); s.addColorStop(0, r() < 0.5 ? '#5aa7ff' : '#ff8a5a'); s.addColorStop(1, r() < 0.5 ? '#9b5aff' : '#ffd25a');
    g.fillStyle = s; g.fillRect(68, 104, 120, 66);
    for (const [y, a] of [[262, 0.8], [326, 1.25]]) {
      g.fillStyle = '#c39a63'; g.fillRect(128 - 88 * a, y, 176 * a, 9 * a); g.fillStyle = '#94703f'; g.fillRect(128 - 80 * a, y + 9 * a, 9 * a, 44 * a); g.fillRect(128 + 71 * a, y + 9 * a, 9 * a, 44 * a);
      for (let i = -2; i <= 2; i++) { g.fillStyle = '#30343b'; g.fillRect(128 + i * 32 * a - 9 * a, y - 14 * a, 18 * a, 13 * a); g.fillStyle = '#8fd0ff'; g.fillRect(128 + i * 32 * a - 7 * a, y - 12 * a, 14 * a, 9 * a); }
    }
    person(g, 58, 262, 1.1, '#2d4f8f'); person(g, 206, 268, 1.15, '#3b3e46');
  },
  luxury(g, r) {
    room(g, r, '#122e31', '#0d2022', '#dff7f2');
    g.fillStyle = '#0c191b'; g.fillRect(0, 210, 256, 174);
    g.fillStyle = '#7fcfc6'; g.fillRect(0, 206, 256, 6);
    for (const x of [62, 194]) {
      const glow = g.createRadialGradient(x, 190, 5, x, 190, 110); glow.addColorStop(0, 'rgba(255,248,225,.75)'); glow.addColorStop(1, 'rgba(255,248,225,0)');
      g.fillStyle = glow; g.fillRect(x - 110, 80, 220, 220);
      g.fillStyle = '#e9f2ef'; g.beginPath(); g.moveTo(x - 14, 120); g.lineTo(x + 14, 120); g.lineTo(x + 34, 206); g.lineTo(x - 34, 206); g.fill();
      for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14; g.fillStyle = i % 2 ? '#ffffff' : '#bfe9ff'; g.beginPath(); g.arc(x - Math.cos(a) * 19, 142 + Math.sin(a) * 28, 2.6, 0, 7); g.fill(); }
      g.fillStyle = '#ffd77a'; g.beginPath(); g.arc(x, 174, 5, 0, 7); g.fill();
    }
  },
  toys(g, r) {
    room(g, r, '#c4d3ea', '#a88f6a', '#ffffff');
    for (let y = 90; y < 250; y += 40) { g.fillStyle = '#8a3b2a'; g.fillRect(20, y + 30, 216, 6); for (let x = 24; x < 226; x += 18) { g.fillStyle = ['#e5342b', '#f6c224', '#2f8fe0', '#37b24d', '#ff7ab0', '#8a4fe0'][Math.floor(r() * 6)]; const h = 14 + r() * 14; g.fillRect(x, y + 30 - h, 14, h); } }
    const b = '#a06c38';
    g.fillStyle = b; for (const [x, y, k] of [[128, 316, 50], [128, 238, 36], [98, 208, 13], [158, 208, 13], [80, 300, 20], [176, 300, 20], [98, 362, 24], [158, 362, 24]]) { g.beginPath(); g.arc(x, y, k, 0, 7); g.fill(); }
    g.fillStyle = '#dcb98c'; g.beginPath(); g.arc(128, 250, 15, 0, 7); g.fill(); g.beginPath(); g.arc(128, 322, 28, 0, 7); g.fill();
    g.fillStyle = '#17110d'; for (const [x, y, k] of [[115, 230, 4], [141, 230, 4], [128, 244, 5]]) { g.beginPath(); g.arc(x, y, k, 0, 7); g.fill(); }
    g.fillStyle = '#c0202a'; g.beginPath(); g.moveTo(128, 274); g.lineTo(100, 262); g.lineTo(100, 288); g.fill(); g.beginPath(); g.moveTo(128, 274); g.lineTo(156, 262); g.lineTo(156, 288); g.fill();
  },
  books(g, r) {
    room(g, r, '#5a4330', '#3e2d20', '#ffe6b4');
    for (let y = 60; y < 290; y += 32) { g.fillStyle = '#2f2015'; g.fillRect(12, y + 26, 232, 5); for (let x = 14; x < 240;) { const w = 4 + r() * 6, h = 16 + r() * 9; g.fillStyle = `hsl(${Math.floor(r() * 360)} ${25 + r() * 25}% ${26 + r() * 26}%)`; g.fillRect(x, y + 26 - h, w, h); x += w + 0.6; } }
    person(g, 186, 300, 1.35, '#27313f');
    g.fillStyle = '#6a4a34'; g.fillRect(16, 326, 224, 10);
    for (let i = 0; i < 9; i++) { const h = 10 + r() * 30; for (let k = 0; k < h; k += 7) { g.fillStyle = `hsl(${Math.floor(r() * 360)} 40% 42%)`; g.fillRect(22 + i * 24, 320 - k, 20, 6); } }
  },
  lobby(g, r) {
    room(g, r, '#5b1a22', '#7c1420', '#ffcf86');
    for (const x of [62, 128, 194]) {
      g.fillStyle = '#ffe3a0'; g.fillRect(x - 25, 108, 50, 78);
      const p = g.createLinearGradient(0, 112, 0, 182), h = Math.floor(r() * 360); p.addColorStop(0, `hsl(${h} 55% 24%)`); p.addColorStop(1, `hsl(${(h + 60) % 360} 65% 50%)`);
      g.fillStyle = p; g.fillRect(x - 21, 112, 42, 70);
      g.fillStyle = 'rgba(255,255,255,.88)'; g.beginPath(); g.arc(x, 138, 8, 0, 7); g.fill(); g.fillRect(x - 12, 147, 24, 22); g.fillRect(x - 15, 173, 30, 4);
    }
    g.fillStyle = '#c79a4a'; for (const x of [40, 88, 168, 216]) { g.fillRect(x - 3, 272, 6, 64); g.beginPath(); g.arc(x, 270, 6, 0, 7); g.fill(); }
    g.strokeStyle = '#a01626'; g.lineWidth = 7; for (const [a, b] of [[40, 88], [168, 216]]) { g.beginPath(); g.moveTo(a, 284); g.quadraticCurveTo((a + b) / 2, 316, b, 284); g.stroke(); }
    person(g, 120, 300, 1.25, '#1b1c22'); person(g, 146, 306, 1.3, '#38425a');
  },
  grocer(g, r) {
    room(g, r, '#6f5a42', '#5b4a38', '#ffeec2');
    for (let i = 0; i < 9; i++) { const x = 30 + i * 25; g.fillStyle = ['#7a2f22', '#c98a3a', '#a4552c'][i % 3]; g.beginPath(); g.ellipse(x, 112 + r() * 14, 7, 24, 0, 0, 7); g.fill(); }
    person(g, 74, 256, 1.1, '#e6e2d6'); person(g, 190, 250, 1.05, '#33473c');
    for (const [y, a] of [[262, 0], [312, 1]]) for (let i = 0; i < 4; i++) {
      const x = 8 + i * 61, c = ['#d9481f', '#7cae3a', '#f0b31c', '#b02339', '#e8892a', '#5a8f2c', '#c9d46a', '#8a2f5a'][i + a * 4];
      g.fillStyle = '#7a5433'; g.fillRect(x, y + 14, 57, 30);
      for (let k = 0; k < 24; k++) { g.fillStyle = c; g.globalAlpha = 0.8 + r() * 0.2; g.beginPath(); g.arc(x + 6 + (k % 8) * 6.5, y + 14 - Math.floor(k / 8) * 6 + r() * 3, 5, 0, 7); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = '#f7f2e0'; g.fillRect(x + 16, y + 22, 24, 11);
    }
  },
};

let shared = null;
export function materials() {
  if (shared) return shared;
  const c = document.createElement('canvas'), r = rng(77);
  c.width = CELL[0] * 4; c.height = CELL[1] * 4;
  const g = c.getContext('2d');
  for (let i = 0; i < 16; i++) {
    g.save();
    g.translate((i % 4) * CELL[0], Math.floor(i / 4) * CELL[1]);
    g.beginPath(); g.rect(0, 0, ...CELL); g.clip();
    PAINT[KINDS[i >> 1]](g, r);
    // the street, thrown back by the glass
    const sky = g.createLinearGradient(0, 0, 0, 200); sky.addColorStop(0, 'rgba(170,195,220,.34)'); sky.addColorStop(1, 'rgba(170,195,220,0)');
    g.fillStyle = sky; g.beginPath(); g.moveTo(0, 0); g.lineTo(190, 0); g.lineTo(60, 384); g.lineTo(0, 384); g.fill();
    const low = g.createLinearGradient(0, 250, 0, 384); low.addColorStop(0, 'rgba(0,0,0,0)'); low.addColorStop(1, 'rgba(0,0,0,.4)');
    g.fillStyle = low; g.fillRect(0, 250, 256, 134);
    g.restore();
  }
  const view = once(new THREE.CanvasTexture(c));
  view.colorSpace = THREE.SRGBColorSpace;
  view.anisotropy = 4;
  return (shared = {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 }),
    glass: new THREE.MeshBasicMaterial({ map: view }),
    dim: new THREE.MeshBasicMaterial({ map: view, color: 0x2b2d33 }),
  });
}

// ---- lettering: the board, the blade down the side and the screen, on one sheet ----

const ink = (colour) => (colour.r * 0.3 + colour.g * 0.6 + colour.b * 0.1 > 0.35 ? '#141518' : '#fdf8ea');
const css = (colour) => `#${colour.getHexString()}`;

function lettering(spot) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d'), back = new THREE.Color(spot.colour), serif = ['deli', 'luxury', 'store', 'books', 'toys'].includes(spot.kind);
  const face = serif ? 'Georgia, serif' : '"Arial Narrow", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // the board: the top quarter
  g.fillStyle = css(back); g.fillRect(0, 0, 1024, 132);
  g.strokeStyle = ink(back) === '#141518' ? '#3a3b40' : '#d8b566'; g.lineWidth = 5; g.strokeRect(9, 9, 1006, 114);
  g.fillStyle = ink(back);
  g.font = `800 66px ${face}`; g.fillText(spot.name, 512, 54, 950);
  g.font = '600 24px Arial, sans-serif'; g.fillText(spot.sub, 512, 104, 920);
  // the blade: one letter over another, lying on its side in the sheet
  const word = spot.name.replace(/[^A-Z0-9&]+/g, ' ').trim().split(' ').sort((a, b) => b.length - a.length)[0].slice(0, 9);
  g.fillStyle = css(back); g.fillRect(0, 136, 1024, 120);
  g.strokeStyle = '#ffdf9a'; g.lineWidth = 5; g.strokeRect(7, 143, 1010, 106);
  g.fillStyle = ink(back); g.font = `800 92px ${face}`;
  const step = 960 / word.length;
  [...word].forEach((l, i) => { g.save(); g.translate(32 + step * (i + 0.5), 197); g.rotate(-Math.PI / 2); g.fillText(l, 0, 4, 100); g.restore(); });
  // the screen
  const s = g.createLinearGradient(0, 260, 1024, 512);
  s.addColorStop(0, '#0a1230'); s.addColorStop(0.5, css(back.clone().lerp(new THREE.Color(0x3a7bff), 0.45))); s.addColorStop(1, '#ff7a3a');
  g.fillStyle = s; g.fillRect(0, 260, 1024, 252);
  const r = rng(spot.n * 31 + 5);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.35})`; g.fillRect(r() * 1024, 260 + r() * 252, 2 + r() * 60, 2); }
  g.fillStyle = '#ffffff';
  g.font = '900 96px "Arial Narrow", Arial, sans-serif'; g.fillText(spot.kind === 'arena' ? 'TONIGHT 7:30' : 'SALE  50% OFF', 512, 356, 900);
  g.font = '700 40px Arial, sans-serif'; g.fillText(spot.kind === 'arena' ? 'DOORS AT SIX  ·  SOLD OUT' : 'THIS WEEKEND ONLY', 512, 440, 900);
  const map = once(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
// a plane showing part of a sheet
function part(w, h, x, y, z, [u0, v0, u1, v1], turned = false, yaw = 0) {
  const p = new THREE.PlaneGeometry(w, h), uv = p.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const a = uv.getX(i), b = uv.getY(i);
    const [s, t] = turned ? [1 - b, a] : [a, b];
    uv.setXY(i, u0 + (u1 - u0) * s, 1 - (v0 + (v1 - v0) * (1 - t)));
  }
  if (yaw) p.rotateY(yaw);
  return p.translate(x, y, z);
}
const BOARD = [0, 0, 1, 132 / 512], BLADE = [0, 136 / 512, 1, 256 / 512], SCREEN = [0, 260 / 512, 1, 1];

// ---- the front itself: x across, y up, z out into the street from the wall ----

export function front(spot, deep, w, h) {
  const { kind } = spot, F = OUT;                      // the face stands this far out
  const colour = new THREE.Color(spot.colour).getHex(), r = rng(spot.n * 17 + 3);
  const k = new Kit(), shut = new Kit(), mats = materials(), panes = [], boards = [];
  const cell = KINDS.indexOf(SEEN[kind] || 'food') * 2;
  // glass, cut into sheets a person could carry, each with its own bit of room
  const glaze = (x0, x1, y0, y1, z = F + 0.02, frame = 0x1b1c20, span = 1.75) => {
    const n = Math.max(1, Math.round((x1 - x0) / span)), sw = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const at = cell + ((i + (x0 > 0 ? 1 : 0)) % 2), cx = (at % 4) / 4, cy = Math.floor(at / 4) / 4;
      panes.push(part(sw - 0.05, y1 - y0, x0 + (i + 0.5) * sw, (y0 + y1) / 2, z, [cx + 0.002, cy + 0.002, cx + 0.248, cy + 0.248]));
      if (i) k.box(0.06, y1 - y0, 0.07, frame, x0 + i * sw, (y0 + y1) / 2, z);
    }
    for (const y of [y0, y1]) k.box(x1 - x0 + 0.1, 0.08, 0.1, frame, (x0 + x1) / 2, y, z);
    for (const x of [x0, x1]) k.box(0.08, y1 - y0, 0.1, frame, x, (y0 + y1) / 2, z);
    if (y0 < 1) {
      shut.box(x1 - x0 + 0.1, y1 - y0 + 0.1, 0.05, 0x8c9096, (x0 + x1) / 2, (y0 + y1) / 2, z + 0.09);
      for (let y = y0 + 0.08; y < y1; y += 0.17) shut.box(x1 - x0 + 0.1, 0.035, 0.03, 0x686c72, (x0 + x1) / 2, y, z + 0.125);
    }
  };
  const doors = (wide, high, frame, brass = 0xd9b45a) => {
    k.box(wide + 0.3, high + 0.2, 0.08, frame, 0, high / 2 + 0.1, F + 0.01);
    const n = wide > 2.4 ? 4 : 2, sw = wide / n;
    for (let i = 0; i < n; i++) {
      const x = -wide / 2 + (i + 0.5) * sw, at = cell + (i % 2), cx = (at % 4) / 4, cy = Math.floor(at / 4) / 4;
      panes.push(part(sw - 0.12, high - 0.22, x, high / 2 + 0.06, F + 0.07, [cx + 0.05, cy + 0.02, cx + 0.2, cy + 0.248]));
      k.box(0.05, 0.62, 0.07, brass, x + (i % 2 ? -1 : 1) * (sw / 2 - 0.13), 1.1, F + 0.13);
      k.box(sw - 0.1, 0.16, 0.05, brass, x, 0.14, F + 0.09);
    }
    shut.box(wide + 0.1, high, 0.05, 0x7c8086, 0, high / 2, F + 0.16);
    k.box(wide + 0.8, 0.02, 0.9, 0x2a2b2e, 0, 0.012, F + 0.55);
  };
  // the shell: sides, top and face, with the face left open for glass
  const shell = (c, top = c) => {
    for (const s of [-1, 1]) k.box(0.3, h, F, c, s * (w / 2 - 0.15), h / 2, F / 2);
    k.box(w, 0.3, F + 0.1, top, 0, h - 0.15, F / 2);
    k.box(w - 0.2, h - 0.2, 0.1, 0x15161a, 0, h / 2, F - 0.2);
    if (deep) { for (const s of [-1, 1]) k.box(0.3, h, deep, c, s * (w / 2 - 0.15), h / 2, -deep / 2); k.box(w, 0.25, deep, 0x3a3c40, 0, h - 0.12, -deep / 2); k.box(w, h, 0.25, c, 0, h / 2, -deep); }
  };
  const face = (c, x0, x1, y0, y1, out = 0) => k.box(x1 - x0, y1 - y0, 0.22, c, (x0 + x1) / 2, (y0 + y1) / 2, F - 0.08 + out);
  const flag = (x, y, c) => { k.bar(0.03, 0xc9a24a, [x, y, F], [x, y + 1.1, F + 1.7]); k.box(0.03, 1.15, 1.35, c, x, y + 0.15, F + 1.05, { rx: 0.1 }); };
  const blade = (x, y, tall) => {
    k.box(0.2, tall + 0.24, 1.15, 0x17181c, x, y, F + 0.75);
    for (const s of [-1, 1]) boards.push(part(1.0, tall, x + s * 0.106, y, F + 0.75, BLADE, true, s * Math.PI / 2));
    for (let i = 0; i <= tall / 0.4; i++) k.box(0.24, 0.07, 0.07, 0xffe6a8, x, y - tall / 2 + i * 0.4, F + 1.34);
  };
  const gap = Math.min(3.6, w * 0.26), half = gap / 2 + 0.2;

  if (kind === 'store') {
    const lime = 0xd8cfbc, bronze = 0x4a3826;
    shell(lime);
    face(lime, -w / 2, w / 2, 3.55, 4.75); face(lime, -w / 2, w / 2, h - 1.1, h - 0.2);
    k.box(w + 0.7, 0.28, 0.8, 0xe6dfce, 0, h - 0.05, F); k.box(w + 0.3, 0.16, 0.5, 0xc7bda8, 0, h - 0.34, F);
    for (let x = -w / 2 + 0.4; x < w / 2; x += 0.62) k.box(0.24, 0.24, 0.36, 0xe6dfce, x, h - 0.52, F + 0.18);
    // pilasters with tall bronze windows between them
    const bays = 5, bw = w / bays;
    for (let i = 0; i <= bays; i++) { const x = -w / 2 + i * bw, px = Math.max(-w / 2 + 0.35, Math.min(w / 2 - 0.35, x)); k.box(0.62, h - 0.9, 0.34, 0xe2dac8, px, (h - 0.9) / 2, F + 0.08); k.box(0.8, 0.26, 0.46, 0xeee7d8, px, h - 1.05, F + 0.1); k.box(0.76, 0.5, 0.42, 0x3c3a38, px, 0.25, F + 0.1); }
    for (let i = 0; i < bays; i++) {
      const x0 = -w / 2 + i * bw + 0.42, x1 = x0 + bw - 0.84;
      glaze(x0, x1, 4.85, h - 1.25, F + 0.02, bronze, 1.3);
      if (i !== 2) { glaze(x0, x1, 0.5, 3.4, F + 0.02, bronze, 2.6); k.box(x1 - x0, 0.09, 1.0, colour, (x0 + x1) / 2, 3.5, F + 0.5, { rx: 0.26 }); }
      else doors(x1 - x0, 2.9, bronze);
    }
    k.box(bw + 0.8, 0.26, 2.2, bronze, 0, 3.4, F + 1.05); for (let x = -bw / 2; x <= bw / 2; x += 0.42) k.box(0.13, 0.05, 0.13, 0xfff0c4, x, 3.26, F + 1.9);
    boards.push(part(9.4, 1.0, 0, 4.18, F + 0.28, BOARD));
    for (const [x, c] of [[-w / 2 + bw, colour], [-w / 2 + 2 * bw, 0x26418f], [-w / 2 + 3 * bw, 0xefe9da], [-w / 2 + 4 * bw, colour]]) flag(x, 5.2, c);
  } else if (kind === 'mall') {
    const steel = 0xb4bac1;
    shell(0x9aa1a8);
    face(0x33383f, -w / 2, w / 2, h - 1.75, h - 0.2); face(0x33383f, -w / 2, w / 2, 3.65, 4.1);
    for (let y = 4.15; y < h - 2.2; y += 1.62) { glaze(-w / 2 + 0.4, -half - 0.4, y, Math.min(h - 1.85, y + 1.55), F + 0.02, 0x6f767e, 2); glaze(half + 0.4, w / 2 - 0.4, y, Math.min(h - 1.85, y + 1.55), F + 0.02, 0x6f767e, 2); }
    glaze(-w / 2 + 0.4, -half - 0.4, 0.3, 3.55); glaze(half + 0.4, w / 2 - 0.4, 0.3, 3.55);
    for (let x = -w / 2 + 0.4; x <= w / 2; x += 2.4) if (Math.abs(x) > half) k.box(0.09, h - 2.2, 0.5, steel, x, (h - 2.2) / 2 + 0.3, F + 0.25);
    // the way in, two floors high, with its screen
    for (const s of [-1, 1]) k.box(0.45, h - 1.8, 0.7, steel, s * (half + 0.15), (h - 1.8) / 2, F + 0.2);
    doors(gap, 3, 0x22252a, 0xc9ced4);
    k.box(gap + 0.5, h - 5.9, 0.2, 0x101216, 0, 4.1 + (h - 5.9) / 2, F + 0.02);
    boards.push(part(gap + 0.2, h - 6.2, 0, 4.1 + (h - 5.9) / 2, F + 0.14, [0.12, SCREEN[1], 0.88, 1]));
    k.box(gap + 3, 0.16, 2.3, 0xc9ced4, 0, 3.55, F + 1.1); k.box(gap + 2.6, 0.03, 1.9, 0xfff6e0, 0, 3.46, F + 1.1);
    for (const s of [-1, 1]) k.bar(0.04, steel, [s * (gap / 2 + 1.1), 3.6, F + 2], [s * (gap / 2 + 1.1), 5.6, F]);
    boards.push(part(Math.min(13, w * 0.66), 1.3, 0, h - 0.98, F + 0.06, BOARD));
  } else if (kind === 'arena') {
    const dark = 0x25282e;
    shell(dark);
    face(dark, -w / 2, w / 2, 3.7, h - 0.2);
    // ribs of dark metal, the light between them, and a very large screen
    for (let x = -w / 2 + 0.3; x < w / 2; x += 0.75) k.box(0.2, h - 4, 0.34, 0x3a3f47, x, 3.9 + (h - 4) / 2, F + 0.14);
    for (const y of [3.75, h - 0.35]) k.box(w, 0.14, 0.5, colour === 0x1a1a1c ? 0x46b8ff : 0x6fa8ff, 0, y, F + 0.2);
    k.box(w * 0.62 + 0.5, 3.6, 0.4, 0x0b0c0f, 0, 6.65, F + 0.3);
    boards.push(part(w * 0.62, 3.35, 0, 6.65, F + 0.52, SCREEN));
    k.box(w * 0.72, 1.35, 2.1, 0x101116, 0, 4.12, F + 0.95);
    boards.push(part(w * 0.7, 1.22, 0, 4.12, F + 2.02, BOARD));
    for (let x = -w * 0.35; x <= w * 0.35; x += 0.55) k.box(0.16, 0.05, 0.16, 0xfff0c8, x, 3.42, F + 1.6);
    glaze(-w / 2 + 0.4, -gap / 2 - 0.5, 0.25, 3.3); glaze(gap / 2 + 0.5, w / 2 - 0.4, 0.25, 3.3);
    doors(gap, 3, 0x17181b, 0xc9ced4);
    for (const s of [-1, 1]) { k.bar(0.24, 0x4a4f57, [s * w * 0.33, 0, F + 1.7], [s * w * 0.33, 3.5, F + 1.7], 14); for (let i = 0; i < 5; i++) { k.bar(0.03, 0xc9ced4, [s * (gap / 2 + 0.8 + i * 0.9), 0, F + 1.1], [s * (gap / 2 + 0.8 + i * 0.9), 0.95, F + 1.1]); } k.box(3.6, 0.05, 0.03, 0x8c1a24, s * (gap / 2 + 2.6), 0.88, F + 1.1); }
  } else if (kind === 'show') {
    const brick = 0x5a2f28;
    shell(brick);
    face(brick, -w / 2, w / 2, 4.6, h - 0.2); face(0x1a1b1f, -w / 2, w / 2, 3.1, 4.7);
    k.box(w + 0.3, 0.26, 0.6, 0xc7a35a, 0, h - 0.05, F);
    for (const x of [-w / 2 + 1.5, w / 2 - 1.5]) { k.box(1.3, 1.1, 0.1, 0xc7a35a, x, 5.45, F + 0.06); k.box(1.1, 0.9, 0.12, 0x20242c, x, 5.45, F + 0.08); }
    glaze(-w / 2 + 0.4, -1.5, 0.45, 2.95); glaze(1.5, w / 2 - 0.4, 0.45, 2.95);
    doors(2.4, 2.7, 0x6e1a22);
    // the marquee out over the pavement, bulbs all round and underneath
    const mw = w * 0.86, md = 2.3, my = 3.85;
    k.box(mw, 1.2, md, 0x121317, 0, my, F + md / 2);
    k.box(mw - 0.2, 0.03, md - 0.2, 0xffe9b8, 0, my - 0.62, F + md / 2);
    boards.push(part(mw - 0.4, 0.95, 0, my, F + md + 0.02, BOARD));
    for (const s of [-1, 1]) boards.push(part(md - 0.35, 0.8, s * (mw / 2 + 0.012), my, F + md / 2, [0.25, SCREEN[1], 0.75, 1], false, s * Math.PI / 2));
    for (let x = -mw / 2 + 0.1; x <= mw / 2; x += 0.26) for (const y of [-0.55, 0.55]) k.box(0.09, 0.09, 0.08, 0xffe08a, x, my + y, F + md + 0.04);
    blade(w / 2 - 0.9, 6.4, 3.2);
  } else if (kind === 'tech') {
    const white = 0xe9ecef;
    shell(white);
    face(white, -w / 2, w / 2, 4.2, h - 0.2);
    glaze(-w / 2 + 0.35, -1.35, 0.12, 4.1, F + 0.02, 0xc4c9ce, 2.2); glaze(1.35, w / 2 - 0.35, 0.12, 4.1, F + 0.02, 0xc4c9ce, 2.2);
    doors(2.4, 3.1, 0xc4c9ce, 0x9aa0a6);
    glaze(-1.25, 1.25, 3.35, 4.1, F + 0.02, 0xc4c9ce, 3);
    boards.push(part(w * 0.62, 0.92, 0, 4.82, F + 0.05, BOARD));
    k.box(w - 1, 0.05, 0.12, 0xffffff, 0, 4.24, F + 0.1);
  } else if (kind === 'luxury' || kind === 'toys' || kind === 'books') {
    const stone = kind === 'luxury' ? 0xc2bcae : kind === 'toys' ? 0x7a1a24 : 0x5b1417, trim = kind === 'books' ? 0xe6d3a8 : 0xd2ab52;
    shell(stone);
    face(stone, -w / 2, w / 2, 3.45, h - 0.2);
    for (const x of [-w / 2 + 0.4, -gap / 2 - 0.55, gap / 2 + 0.55, w / 2 - 0.4]) { k.box(0.55, h - 0.5, 0.36, stone, x, (h - 0.5) / 2, F + 0.06); k.box(0.68, 0.16, 0.46, trim, x, 3.42, F + 0.08); k.box(0.68, 0.36, 0.46, 0x26272b, x, 0.18, F + 0.08); }
    const low = kind === 'luxury' ? 0.95 : 0.5;
    face(stone, -w / 2, -gap / 2 - 0.5, 0, low); face(stone, gap / 2 + 0.5, w / 2, 0, low);
    glaze(-w / 2 + 0.75, -gap / 2 - 0.9, low, 3.2, F + 0.03, trim, 1.6); glaze(gap / 2 + 0.9, w / 2 - 0.75, low, 3.2, F + 0.03, trim, 1.6);
    doors(Math.min(gap, 2.3), 2.8, 0x2a2119);
    k.box(w + 0.4, 0.24, 0.7, trim, 0, h - 0.05, F);
    boards.push(part(w * 0.82, w * 0.82 * 0.128, 0, 4.1, F + 0.14, BOARD));
    if (kind === 'luxury') { k.add(new THREE.CylinderGeometry(0.62, 0.62, 0.2, 24).rotateX(Math.PI / 2).translate(0, h - 0.1, F + 0.4), 0xd2ab52); k.add(new THREE.CylinderGeometry(0.52, 0.52, 0.22, 24).rotateX(Math.PI / 2).translate(0, h - 0.1, F + 0.41), 0xf6f1e2); k.box(0.05, 0.38, 0.04, 0x17181c, 0, h + 0.06, F + 0.54); k.box(0.3, 0.05, 0.04, 0x17181c, 0.12, h - 0.1, F + 0.54); }
    else for (const x of [-w / 2 + 0.9, w / 2 - 0.9]) flag(x, 4.3, colour);
    if (kind === 'books') for (const s of [-1, 1]) {
      // the dollar carts out on the pavement
      k.box(1.9, 0.9, 0.55, 0x7a1a1e, s * (w / 2 - 1.8), 0.62, F + 0.75);
      for (let i = 0; i < 40; i++) k.box(0.04 + r() * 0.03, 0.2 + r() * 0.06, 0.18, new THREE.Color().setHSL(r(), 0.35, 0.36).getHex(), s * (w / 2 - 1.8) - 0.86 + (i % 20) * 0.09, 1.17, F + 0.62 + (i > 19 ? 0.26 : 0));
    }
  } else {
    // the small ones: tiled or timbered, an awning, lamps over the board
    const base = { deli: 0x6d3b2c, pizza: 0xe3dccb, diner: 0x9da3aa, sweets: 0xf0dfe4, grocer: 0x3a4a3c }[kind] || 0x6d5b48;
    shell(base);
    face(0x23242a, -w / 2, w / 2, 3.25, h - 0.2);
    const d = Math.min(1.9, gap), low = 0.62;
    for (const s of [-1, 1]) {
      const a = d / 2 + 0.35, b = w / 2 - 0.42;
      const [x0, x1] = s < 0 ? [-b, -a] : [a, b];
      face(base, x0 - 0.1, x1 + 0.1, 0, low);
      // tiles along the bottom
      for (let x = x0 + 0.1; x < x1; x += 0.28) for (const y of [0.16, 0.44]) k.box(0.25, 0.25, 0.03, (Math.round(x / 0.28) + Math.round(y * 3)) % 2 ? base : new THREE.Color(base).lerp(new THREE.Color(0xffffff), 0.35).getHex(), x + 0.05, y, F + 0.05);
      glaze(x0, x1, low, 2.95, F + 0.03, 0x2a2119, 1.45);
      k.box(0.36, h - 0.4, 0.3, base, s * (w / 2 - 0.18), (h - 0.4) / 2, F + 0.06);
    }
    doors(d, 2.6, 0x3a2c22);
    k.box(w + 0.2, 0.22, 0.5, 0x2c2d31, 0, h - 0.05, F);
    boards.push(part(w * 0.93, w * 0.93 * 0.128, 0, 3.86, F + 0.1, BOARD));
    for (let x = -w / 2 + 1; x < w / 2; x += 1.6) { k.bar(0.025, 0x17181c, [x, h - 0.2, F + 0.1], [x, h + 0.05, F + 0.7]); k.add(new THREE.ConeGeometry(0.14, 0.16, 10).translate(x, h - 0.02, F + 0.74), 0x17181c); k.box(0.11, 0.03, 0.11, 0xffe9b4, x, h - 0.12, F + 0.74); }
    const stripes = Math.round((w - 0.4) / 0.42), sw = (w - 0.4) / stripes;
    for (let i = 0; i < stripes; i++) { const x = -(w - 0.4) / 2 + (i + 0.5) * sw, c = i % 2 ? 0xefe9da : colour === 0xe0a100 ? 0xe0a100 : colour; k.box(sw, 0.04, 1.2, c, x, 3.02, F + 0.58, { rx: 0.34 }); k.box(sw - 0.02, 0.2, 0.03, c, x, 2.72, F + 1.14); }
    // the board on the pavement, crates or a bench under the window
    k.box(0.62, 0.95, 0.05, 0x22241f, -w / 2 + 0.7, 0.5, F + 1.0, { rx: -0.12 });
    for (let i = 0; i < 4; i++) k.box(0.42 - (i % 2) * 0.1, 0.035, 0.01, 0xe8e4d2, -w / 2 + 0.7, 0.78 - i * 0.14, F + 1.045 - i * 0.017);
    if (kind === 'grocer') for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const x = s * (d / 2 + 1 + i * 0.85); if (Math.abs(x) > w / 2 - 0.5) continue; k.box(0.78, 0.6, 0.6, 0x7a5433, x, 0.3, F + 0.5); const c = [0xd9481f, 0x7cae3a, 0xf0b31c, 0xb02339, 0xe8892a][i]; for (let q = 0; q < 12; q++) k.add(new THREE.IcosahedronGeometry(0.085, 0).translate(x - 0.28 + (q % 4) * 0.18, 0.64 + r() * 0.04, F + 0.3 + Math.floor(q / 4) * 0.19), c); }
    if (['deli', 'pizza', 'diner'].includes(kind)) blade(w / 2 - 0.35, 5.6, 2.3);
  }

  const group = new THREE.Group();
  const body = new THREE.Mesh(k.done(), mats.solid);
  body.castShadow = body.receiveShadow = true;
  const glass = new THREE.Mesh(mergeGeometries(panes), mats.glass);
  const shutters = new THREE.Mesh(shut.done(), mats.solid);
  const board = new THREE.Mesh(mergeGeometries(boards), new THREE.MeshBasicMaterial({ map: lettering(spot), color: 0xd4d4d4 }));
  for (const p of [...panes, ...boards]) p.dispose();
  group.add(body, glass, shutters, board);
  return { group, shutters, glass, board, w, h };
}

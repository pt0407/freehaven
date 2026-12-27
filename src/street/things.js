// One drawing for each kind of street thing. `m` holds three meshers: paint on
// the ground, solid objects, and the few things that light up. `o` is where it
// goes: x, z, yaw, the ground height y, and a number v to vary it by.
import { tint } from './kit.js';
import { R, SIZE } from './atlas.js';

const ROAD = 0.031, WALK = 0.154;
const along = (o, f, s = 0) => [o.x + Math.sin(o.yaw) * f + Math.cos(o.yaw) * s, o.z + Math.cos(o.yaw) * f - Math.sin(o.yaw) * s];
const at = (o, f, y, s = 0) => { const [x, z] = along(o, f, s); return [x, y, z]; };

// two wheels, a frame, seat and bars
function bicycle(m, o, y, colour) {
  const R = 0.33;
  for (const f of [-0.52, 0.52]) {
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2, b = (i + 1) / 10 * Math.PI * 2;
      m.tube(at(o, f + Math.cos(a) * R, y + R + Math.sin(a) * R), at(o, f + Math.cos(b) * R, y + R + Math.sin(b) * R), 0.022, '#141416', 4);
    }
  }
  const hub = y + R;
  for (const [a, b] of [[[-0.52, hub], [-0.05, hub]], [[-0.05, hub], [-0.2, y + 0.82]], [[-0.52, hub], [-0.2, y + 0.82]],
    [[-0.2, y + 0.82], [0.36, y + 0.8]], [[-0.05, hub], [0.36, y + 0.8]], [[0.52, hub], [0.34, y + 0.96]]]) {
    m.tube(at(o, a[0], a[1]), at(o, b[0], b[1]), 0.022, colour, 5);
  }
  m.box(...at(o, -0.22, y + 0.84), 0.08, 0.05, 0.24, o.yaw, '#101012');
  m.tube(at(o, 0.34, y + 0.96, -0.22), at(o, 0.34, y + 0.96, 0.22), 0.016, '#26272a', 4);
}

function signPole(m, o, height) {
  m.post(o.x, o.y, o.z, height, 0.028, '#6d7378', 5);
}
// a plate with its picture on both sides
function plate(m, o, y, w, h, yaw, region) {
  const fx = Math.sin(yaw) * 0.012, fz = Math.cos(yaw) * 0.012;
  m.panel(o.x + fx, y, o.z + fz, w, h, yaw, region);
  m.panel(o.x - fx, y, o.z - fz, w, h, yaw + Math.PI, region);
}

export const THINGS = {
  // ---- paint and iron in the road ----
  cover(m, o) { m.paint.flat(o.x, ROAD + 0.002, o.z, o.w, o.w, o.yaw, `cover${o.v}`); },
  patch(m, o) { m.paint.flat(o.x, ROAD - 0.003, o.z, o.w, o.l, o.yaw, `patch${o.v}`); },
  tar(m, o) { m.paint.flat(o.x, ROAD - 0.001, o.z, o.l, 0.22, o.yaw, 'tar'); },
  oil(m, o) { m.paint.flat(o.x, ROAD - 0.002, o.z, o.w, o.w * 1.5, o.yaw, 'oil'); },
  lane(m, o) { m.paint.flat(o.x, ROAD - 0.004, o.z, o.w, o.l, o.yaw, o.v); },
  mark(m, o) { m.paint.flat(o.x, ROAD + 0.001, o.z, o.w, o.l, o.yaw, o.v); },
  grime(m, o) {
    // mirrored half the time
    m.paint.flat(o.x, ROAD - 0.0035, o.z, o.w, 0.55, o.yaw, 'grime', undefined, o.v, 1 - o.v);
  },
  litter(m, o) { m.paint.flat(o.x, o.y + 0.006 + o.v * 0.0004, o.z, o.w, o.w, o.yaw, `litter${o.v}`); },
  grate(m, o) {
    m.paint.flat(o.x, ROAD + 0.002, o.z, 0.5, 1.2, o.yaw, 'grate');
    // the slot in the kerb behind it
    m.solid.box(...at(o, 0, 0.03, o.v * 0.265), 0.02, 0.09, 1.0, o.yaw, '#070707');
  },
  pad(m, o) { m.paint.flat(o.x, o.y + 0.004, o.z, o.w, o.l, o.yaw, 'pad'); },
  stack(m, o) {
    for (let i = 0; i < 6; i++) m.solid.tube([o.x, ROAD + i * 0.4, o.z], [o.x, ROAD + (i + 1) * 0.4, o.z], 0.27 - i * 0.012, i % 2 ? '#e8e6df' : '#e2620c', 10, 0.258 - i * 0.012);
    m.solid.post(o.x, ROAD, o.z, 0.07, 0.42, '#2a2a28', 10);
  },
  delineator(m, o) {
    m.solid.post(o.x, ROAD, o.z, 0.06, 0.09, '#1a1a1c', 8);
    m.solid.post(o.x, ROAD + 0.06, o.z, 0.85, 0.035, '#dcdcd4', 6);
    for (const y of [0.62, 0.77]) m.solid.post(o.x, y, o.z, 0.07, 0.04, '#2f7d4f', 6);
  },

  // ---- corners ----
  oneway(m, o) {
    signPole(m.solid, o, 2.75);
    // the plate lies along its street; the arrow on each face points the same way
    for (const side of [1, -1]) {
      const yaw = o.yaw + side * Math.PI / 2;
      m.solid.panel(o.x + Math.sin(yaw) * 0.012, o.y + 2.45, o.z + Math.cos(yaw) * 0.012, 0.9, 0.3, yaw, side > 0 ? 'oneway2' : 'oneway');
    }
  },
  crossing(m, o) {
    signPole(m.solid, o, 2.7);
    const [x, z] = along(o, 0.1);
    m.solid.box(x, o.y + 2.35, z, 0.34, 0.36, 0.16, o.yaw, '#c79a12');
    m.glow.panel(x + Math.sin(o.yaw) * 0.085, o.y + 2.39, z + Math.cos(o.yaw) * 0.085, 0.26, 0.28, o.yaw, o.v ? 'walk' : 'hand');
    m.solid.box(x, o.y + 1.05, z, 0.1, 0.16, 0.07, o.yaw, '#c79a12');
  },
  basket(m, o) {
    const s = m.solid, r0 = 0.22, r1 = 0.3;
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
      s.tube([o.x + c * r0, o.y + 0.04, o.z + n * r0], [o.x + c * r1, o.y + 0.9, o.z + n * r1], 0.008, '#1f4d35', 3);
    }
    for (const [y, r] of [[0.04, r0], [0.46, 0.26], [0.9, r1]]) {
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2;
        s.tube([o.x + Math.cos(a) * r, o.y + y, o.z + Math.sin(a) * r], [o.x + Math.cos(b) * r, o.y + y, o.z + Math.sin(b) * r], 0.016, '#1f4d35', 4);
      }
    }
    if (o.v) s.blob(o.x, o.y + 0.72, o.z, 0.23, 0.2, 0.23, '#15161a', o.x);
    else s.blob(o.x, o.y + 0.5, o.z, 0.2, 0.22, 0.2, '#b9ae98', o.z);
  },
  newsboxes(m, o) {
    const paints = ['#b3261e', '#1d4f9e', '#d9a114', '#23633f', '#dcdcd6'];
    const n = 2 + (o.v % 3);
    for (let i = 0; i < n; i++) {
      const [x, z] = along(o, 0, (i - (n - 1) / 2) * 0.56);
      m.solid.box(x, o.y, z, 0.1, 0.3, 0.1, o.yaw, '#333336');
      const colour = paints[(o.v + i * 2) % paints.length];
      m.solid.box(x, o.y + 0.28, z, 0.48, 0.82, 0.4, o.yaw, colour);
      m.solid.panel(x + Math.sin(o.yaw) * 0.202, o.y + 0.36, z + Math.cos(o.yaw) * 0.202, 0.4, 0.62, o.yaw, 'news');
    }
  },

  // ---- the kerb and the sidewalk ----
  parking(m, o) {
    signPole(m.solid, o, 2.7);
    plate(m.solid, o, o.y + 2.2, 0.34, 0.45, o.yaw, `park${o.v}`);
    if (o.v === 0 || o.v === 2) plate(m.solid, o, o.y + 1.73, 0.34, 0.45, o.yaw, 'park1');
  },
  meter(m, o) {
    m.solid.box(o.x, o.y, o.z, 0.34, 1.25, 0.26, o.yaw, '#40464c');
    m.solid.box(o.x, o.y + 1.25, o.z, 0.38, 0.22, 0.3, o.yaw, '#1b1e22');
    m.solid.box(...at(o, 0.135, o.y + 0.9), 0.2, 0.22, 0.012, o.yaw, '#7fb0c9');
    m.solid.box(...at(o, 0.135, o.y + 0.62), 0.24, 0.16, 0.012, o.yaw, '#1d6b3f');
  },
  bags(m, o) {
    const shades = ['#0c0d0f', '#15161a', '#0f1012', '#3d4a58', '#20242a'];
    for (let i = 0; i < o.v; i++) {
      const k = i * 2.4 + o.x, f = Math.cos(k) * 0.3 * (i % 3), s = Math.sin(k * 1.7) * 0.25 + (i - o.v / 2) * 0.3;
      // (the heap runs along the kerb, not across the sidewalk)
      const [x, z] = along(o, s, f * 0.5);
      const r = 0.23 + Math.abs(Math.sin(k * 3.1)) * 0.11, up = i > 2 && i % 2 ? 0.3 : 0;
      m.solid.sack(x, o.y + up, z, r, shades[i % shades.length], k, k * 2.3);
    }
  },
  // the halal cart at the corner: steel box, menu boards, a striped umbrella
  foodcart(m, o) {
    const s = m.solid;
    s.box(o.x, o.y + 0.32, o.z, 1.9, 0.78, 0.95, o.yaw, '#b8bdc3');
    s.box(o.x, o.y + 1.1, o.z, 2.0, 0.05, 1.05, o.yaw, '#8d9298');
    s.box(...at(o, 0, o.y + 1.15, -0.45), 0.8, 0.45, 0.7, o.yaw, '#a9aeb4');           // the hot case
    for (const side of [-0.66, 0.66]) for (const f of [-0.42, 0.42]) s.tube(at(o, f, o.y + 0.17, side - 0.06), at(o, f, o.y + 0.17, side + 0.06), 0.17, '#17181a', 10, 0.17, true);
    m.glow.box(...at(o, 0.485, o.y + 0.5), 1.7, 0.42, 0.012, o.yaw, o.v % 2 ? '#c8341f' : '#d99a12');
    for (let i = 0; i < 4; i++) m.glow.box(...at(o, 0.495, o.y + 0.56, -0.6 + i * 0.4), 0.3, 0.26, 0.012, o.yaw, ['#f2e6c4', '#7fae45', '#e2702c', '#f2e6c4'][i]);
    for (let i = 0; i < 5; i++) s.post(...at(o, 0.3, o.y + 1.15, 0.2 + i * 0.13), 0.22, 0.032, ['#c92a1e', '#e8b21a', '#f1efe8'][i % 3], 7);
    // the umbrella, eight gores alternating
    const top = at(o, -0.15, o.y + 2.85);
    s.tube(at(o, -0.15, o.y + 1.1), top, 0.022, '#6d7378', 5);
    const colours = [['#1d4f9e', '#f0c31c'], ['#c0261c', '#efeee8'], ['#23633f', '#efeee8']][o.v % 3];
    for (let i = 0; i < 8; i++) {
      const rim = (k) => { const a = k / 8 * Math.PI * 2; return [top[0] + Math.cos(a) * 1.25, o.y + 2.42, top[2] + Math.sin(a) * 1.25]; };
      const a = rim(i), b = rim(i + 1), col = tint(colours[i % 2]);
      s.tri(top, b, a, ...uv3(), col);
      s.tri(top, a, b, ...uv3(), col);                                                   // and from underneath
    }
  },
  // a corner shop's fruit on tilted crates under the window
  fruitstand(m, o) {
    const s = m.solid, fruit = ['#d94a1e', '#e8b31c', '#5f9a2c', '#a81f2c', '#e27a18', '#6b2c57'];
    for (let c = 0; c < 4; c++) {
      const u = (c - 1.5) * 0.62;
      s.box(...at(o, 0, o.y, u), 0.58, 0.5, 0.55, o.yaw, '#6b4a2a');
      s.box(...at(o, 0, o.y + 0.5, u), 0.6, 0.05, 0.6, o.yaw, '#2f6b3a');
      const colour = fruit[(o.v + c) % fruit.length];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const [x, z] = along(o, (i - 1.5) * 0.13, u + (j - 1.5) * 0.13);
        s.blob(x, o.y + 0.6, z, 0.065, 0.062, 0.065, colour, i * 7 + j + c, true);
      }
      s.box(...at(o, 0.3, o.y + 0.42), 0.2, 0.12, 0.012, o.yaw, '#f1eee2');
    }
  },
  flowers(m, o) {
    const s = m.solid, blooms = ['#e0408a', '#f2c21b', '#e8432c', '#f4f1ea', '#8a4fc0', '#f07a1c'];
    for (let i = 0; i < 6; i++) {
      const [x, z] = along(o, (i % 2) * 0.3 - 0.15, (i - 2.5) * 0.26);
      s.tube([x, o.y, z], [x, o.y + 0.42, z], 0.09, '#2b2d30', 9, 0.13);
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4 + i, r = k ? 0.09 : 0;
        s.tube([x, o.y + 0.4, z], [x + Math.cos(a) * r, o.y + 0.66, z + Math.sin(a) * r], 0.008, '#3f7a35', 3);
        s.blob(x + Math.cos(a) * r, o.y + 0.69, z + Math.sin(a) * r, 0.05, 0.04, 0.05, blooms[(i + o.v) % blooms.length], a, true);
      }
    }
  },
  // two bistro tables with chairs outside a cafe
  tables(m, o) {
    const s = m.solid, iron = '#1d2024', seat = ['#8a5a34', '#c9c5bb', '#2f5a46'][o.v % 3];
    for (const u of [-0.85, 0.85]) {
      const [x, z] = along(o, 0, u);
      s.post(x, o.y, z, 0.72, 0.03, iron, 6);
      s.post(x, o.y + 0.72, z, 0.03, 0.34, '#6d7175', 14);
      s.post(x, o.y, z, 0.03, 0.2, iron, 10);
      s.post(x + 0.08, o.y + 0.75, z + 0.05, 0.11, 0.035, '#f1eee6', 8);                 // a cup
      for (const side of [-1, 1]) {
        const chair = (f, y, w = 0) => at(o, f, y, u + side * 0.6 + w);
        for (const f of [-0.17, 0.17]) for (const w of [-0.17, 0.17]) s.post(...chair(f, o.y, w), 0.45, 0.014, iron, 4);
        s.box(...chair(0, o.y + 0.45), 0.4, 0.04, 0.4, o.yaw, seat);
        for (const f of [-0.17, 0.17]) s.tube(chair(f, o.y + 0.45, side * 0.19), chair(f, o.y + 0.9, side * 0.24), 0.014, iron, 4);
        s.box(...chair(0, o.y + 0.72, side * 0.23), 0.04, 0.16, 0.42, o.yaw, seat);
      }
    }
  },
  planter(m, o) {
    const s = m.solid;
    s.box(o.x, o.y, o.z, 1.3, 0.5, 0.5, o.yaw, o.v % 2 ? '#8b8a85' : '#5a3a28');
    for (let i = 0; i < 9; i++) {
      const [x, z] = along(o, Math.sin(i * 2.1) * 0.08, (i - 4) * 0.13);
      s.blob(x, o.y + 0.6 + (i % 3) * 0.03, z, 0.13, 0.16, 0.13, i % 2 ? '#2f5d28' : '#44732f', i * 3, true);
    }
  },
  cellar(m, o) {
    m.solid.box(o.x, o.y - 0.01, o.z, 1.62, 0.04, 1.22, o.yaw, '#44464a');
    m.solid.flat(o.x, o.y + 0.032, o.z, 1.5, 1.1, o.yaw, 'plate');
    for (const s of [-0.12, 0.12]) m.solid.box(...at(o, 0.3, o.y + 0.03, s), 0.05, 0.03, 0.16, o.yaw, '#22242a');
  },
  chalk(m, o) {
    const s = m.solid;
    for (const side of [1, -1]) {
      const yaw = o.yaw + (side > 0 ? 0 : Math.PI);
      const sx = Math.cos(yaw) * 0.28, sz = -Math.sin(yaw) * 0.28, fx = Math.sin(yaw), fz = Math.cos(yaw);
      const low = [o.x + fx * 0.26, o.z + fz * 0.26], top = [o.x + fx * 0.01, o.z + fz * 0.01];
      s.quad([low[0] - sx, o.y + 0.02, low[1] - sz], [low[0] + sx, o.y + 0.02, low[1] + sz], [top[0] + sx, o.y + 0.86, top[1] + sz], [top[0] - sx, o.y + 0.86, top[1] - sz],
        chalkUv());
    }
  },
  standpipe(m, o) {
    const [bx, by, bz] = at(o, 0.02, o.y + 0.7);
    m.solid.box(bx, by - 0.1, bz, 0.44, 0.24, 0.04, o.yaw, '#8c6a2a');
    for (const s of [-0.11, 0.11]) {
      m.solid.tube(at(o, 0.03, o.y + 0.71, s), at(o, 0.18, o.y + 0.68, s), 0.06, '#9b7a36', 8);
      m.solid.tube(at(o, 0.18, o.y + 0.68, s), at(o, 0.22, o.y + 0.67, s), 0.07, '#a8231c', 8, 0.07, true);
    }
  },
  // scaffolding over the pavement, with the green boards everyone walks under
  shed(m, o) {
    const s = m.solid, bays = Math.max(2, Math.round(o.l / 2.4)), step = o.l / bays;
    for (let i = 0; i <= bays; i++) {
      const u = -o.l / 2 + i * step;
      for (const d of [0.35, 2.55]) {
        s.post(...at(o, d, o.y, u), 3.0, 0.05, '#5d6166', 6);
        s.box(...at(o, d, o.y, u), 0.22, 0.03, 0.22, o.yaw, '#4a4d52');
      }
      s.tube(at(o, 2.55, o.y + 2.3, u), at(o, 2.55, o.y + 3.0, u + (i < bays ? step * 0.5 : -step * 0.5)), 0.022, '#5d6166', 4);
      s.tube(at(o, 0.35, o.y + 3.0, u), at(o, 2.55, o.y + 3.0, u), 0.04, '#5d6166', 4);
      if (i < bays && i % 2 === 0) {
        const [x, z] = along(o, 1.45, u + step / 2);
        m.glow.flat(x, o.y + 2.99, z, 0.12, 0.6, o.yaw, 'white', tint('#8a7c52'));
      }
    }
    s.box(...at(o, 1.45, o.y + 3.0), o.l + 0.2, 0.12, 2.5, o.yaw, '#3f4145');
    const panels = Math.max(1, Math.round(o.l / 4)), wide = o.l / panels;
    for (let i = 0; i < panels; i++) {
      const u = -o.l / 2 + (i + 0.5) * wide;
      s.panel(...at(o, 2.7, o.y + 3.0, u), wide, 1.0, o.yaw, 'hoarding');
      s.box(...at(o, 2.66, o.y + 3.0, u), wide, 1.0, 0.05, o.yaw, '#1f5a3c');
    }
  },
  pit(m, o) {
    m.paint.flat(o.x, o.y + 0.003, o.z, 1.25, 2.4, o.yaw, 'soil');
    const s = m.solid, h = 0.3;
    for (const [a, b] of [[[-1.2, -0.63], [1.2, -0.63]], [[1.2, -0.63], [1.2, 0.63]], [[1.2, 0.63], [-1.2, 0.63]], [[-1.2, 0.63], [-1.2, -0.63]]]) {
      s.tube(at(o, a[0], o.y + h, a[1]), at(o, b[0], o.y + h, b[1]), 0.016, '#161719', 4);
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3);
      for (let i = 0; i < n; i++) s.post(...at(o, a[0] + (b[0] - a[0]) * i / n, o.y, a[1] + (b[1] - a[1]) * i / n), h + 0.03, 0.009, '#161719', 3);
    }
  },
  rack(m, o) {
    const s = m.solid, top = o.y + 0.82;
    for (const f of [-0.36, 0.36]) s.tube(at(o, f, o.y), at(o, f, top - 0.14), 0.027, '#84898e', 6);
    for (const [a, b] of [[[-0.36, top - 0.14], [-0.22, top]], [[-0.22, top], [0.22, top]], [[0.22, top], [0.36, top - 0.14]]]) s.tube(at(o, a[0], a[1]), at(o, b[0], b[1]), 0.027, '#84898e', 6);
    if (o.v) {
      const beside = { ...o, x: along(o, 0, 0.16)[0], z: along(o, 0, 0.16)[1] };
      bicycle(s, beside, o.y, ['#9c2a22', '#1f4f8a', '#1b1b1e', '#2d6a4a', '#c8c6bd'][o.v % 5]);
    }
  },
  dock(m, o) {
    const s = m.solid;
    for (let i = 0; i < 7; i++) {
      const [x, z] = along(o, (i - 3) * 0.78, 0);
      const here = { x, z, yaw: o.yaw + Math.PI / 2, y: o.y };
      s.box(x, o.y, z, 0.62, 0.06, 0.62, o.yaw, '#4b5056');
      const [px, pz] = along(here, 0.5);
      s.box(px, o.y, pz, 0.16, 0.74, 0.22, here.yaw, '#2d3036');
      s.box(px, o.y + 0.74, pz, 0.18, 0.07, 0.24, here.yaw, '#1aa3a0');
      if ((i * 5 + o.v) % 7 > 1) {
        const [bx, bz] = along(here, -0.14);
        bicycle(s, { ...here, x: bx, z: bz }, o.y + 0.02, '#16807e');
      }
    }
    const [x, z] = along(o, 3.3);
    s.box(x, o.y, z, 0.5, 1.9, 0.18, o.yaw, '#2d3036');
    m.glow.panel(x + Math.sin(o.yaw) * 0.095, o.y + 0.9, z + Math.cos(o.yaw) * 0.095, 0.42, 0.6, o.yaw, 'screen');
  },
  subway(m, o) {
    const s = m.solid, green = '#14432f';
    m.paint.flat(o.x, o.y + 0.005, o.z, 1.7, 3.8, o.yaw, 'stairs');
    const rail = (a, b) => {
      for (const h of [0.35, 1.02]) s.tube(at(o, a[0], o.y + h, a[1]), at(o, b[0], o.y + h, b[1]), 0.03, green, 6);
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.19);
      for (let i = 0; i <= n; i++) s.post(...at(o, a[0] + (b[0] - a[0]) * i / n, o.y, a[1] + (b[1] - a[1]) * i / n), 1.02, 0.012, green, 4);
    };
    rail([-1.95, -0.95], [1.95, -0.95]); rail([-1.95, 0.95], [1.95, 0.95]); rail([1.95, -0.95], [1.95, 0.95]);
    for (const side of [-0.95, 0.95]) {
      s.post(...at(o, -1.95, o.y, side), 2.35, 0.055, green, 8);
      const [x, y, z] = at(o, -1.95, o.y + 2.5, side);
      m.glow.blob(x, y, z, 0.17, 0.17, 0.17, '#35e07a', 0);
    }
    for (const turn of [0, Math.PI]) {
      const [x, y, z] = at(o, -1.95 - (turn ? -0.02 : 0.02), o.y + 1.85);
      s.panel(x, y, z, 1.8, 0.4, o.yaw + Math.PI + turn, 'subway');
    }
  },
  busstop(m, o) {
    const s = m.solid;
    const pole = { ...o, x: along(o, 2.6)[0], z: along(o, 2.6)[1] };
    signPole(s, pole, 2.9);
    plate(s, pole, o.y + 2.3, 0.4, 0.55, o.yaw, 'busstop');
    if (!o.v) return;
    // the shelter: posts, roof, a glass-framed back and the advertisement
    for (const f of [-1.85, 0, 1.85]) s.post(...at(o, f, o.y, -0.62), 2.45, 0.04, '#3a3f45', 6);
    s.box(...at(o, 0, o.y + 2.45), 1.55, 0.09, 4.1, o.yaw, '#545b63');
    for (const h of [0.35, 1.25, 2.2]) s.tube(at(o, -1.85, o.y + h, -0.62), at(o, 1.85, o.y + h, -0.62), 0.02, '#3a3f45', 4);
    s.box(...at(o, 0, o.y + 0.45, -0.3), 0.34, 0.05, 2.4, o.yaw, '#6b4a2c');
    for (const f of [-0.9, 0.9]) s.post(...at(o, f, o.y, -0.3), 0.46, 0.03, '#3a3f45', 5);
    const [x, z] = along(o, -1.9, -0.1);
    s.box(x, o.y + 0.25, z, 1.1, 1.9, 0.1, o.yaw, '#2a2c30');
    for (const turn of [0, Math.PI]) {
      const yaw = o.yaw + turn;
      m.glow.panel(x + Math.sin(yaw) * 0.056, o.y + 0.3, z + Math.cos(yaw) * 0.056, 1.02, 1.8, yaw, `ad${o.v % 3}`);
    }
  },
  mailbox(m, o) {
    const s = m.solid, blue = '#173a7a';
    for (const [f, side] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]]) s.post(...at(o, f, o.y, side), 0.2, 0.025, blue, 4);
    s.box(o.x, o.y + 0.18, o.z, 0.55, 0.8, 0.62, o.yaw, blue);
    s.tube(at(o, -0.31, o.y + 0.98), at(o, 0.31, o.y + 0.98), 0.27, blue, 12, 0.27, true);
    s.tube(at(o, 0.31, o.y + 0.98), at(o, -0.31, o.y + 0.98), 0.27, blue, 12, 0.27, true);
    s.box(...at(o, 0.33, o.y + 1.0), 0.34, 0.05, 0.02, o.yaw, '#0a0d18');
    s.box(...at(o, 0.33, o.y + 0.6), 0.4, 0.2, 0.012, o.yaw, '#e8e8e2');
  },
  kiosk(m, o) {
    m.solid.box(o.x, o.y, o.z, 0.9, 2.9, 0.26, o.yaw, '#8b9096');
    m.solid.box(o.x, o.y + 2.9, o.z, 0.96, 0.08, 0.32, o.yaw, '#3a3f45');
    for (const turn of [0, Math.PI]) {
      const yaw = o.yaw + turn;
      m.glow.panel(o.x + Math.sin(yaw) * 0.135, o.y + 0.9, o.z + Math.cos(yaw) * 0.135, 0.78, 1.7, yaw, 'screen');
    }
  },
};

const PLAIN3 = [[0, 0], [0, 0], [0, 0]];
function uv3() {
  const u = (R.white[0] + 16) / SIZE, v = 1 - (R.white[1] + 16) / SIZE;
  PLAIN3[0] = PLAIN3[1] = PLAIN3[2] = [u, v];
  return PLAIN3;
}

let chalk = null;
function chalkUv() {
  if (!chalk) {
    const u0 = 513 / 1024, u1 = 607 / 1024, v0 = 1 - 1017 / 1024, v1 = 1 - 891 / 1024;
    chalk = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  }
  return chalk;
}

export { WALK, ROAD };

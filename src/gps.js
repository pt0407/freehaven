// The way there: a line on the maps and what to do next. Anything farther than a
// few blocks is worked out in a map worker over every road in the country
// (giga/gps.js); the last stretch, and places no road list has, by nav.route.
import { settings } from './settings.js';

const $ = (id) => document.getElementById(id);
const CLOSE = 700;                 // nearer than this the streets round him are enough
const LOST = 65, PATIENCE = 2.5;   // metres off the line, and seconds, before it is worked out again
const mile = 1609.34;

const ARROWS = {
  straight: 'M12 21V5M6 10l6-6 6 6',
  left: 'M17 21v-8a4 4 0 0 0-4-4H5M10 4L5 9l5 5',
  right: 'M7 21v-8a4 4 0 0 1 4-4h8M14 4l5 5-5 5',
  'slight left': 'M15 21v-7L7 5M7 11V5h6',
  'slight right': 'M9 21v-7l8-9M17 11V5h-6',
  exit: 'M8 21V4M8 15c0-4 3-5 9-8M12 6l5.4.8L16 12',
  merge: 'M12 21v-6c0-4-6-4-6-10M12 15c0-4 3-4 3-10M11 9l4-4 4 4',
  back: 'M16 21V9a4 4 0 0 0-8 0v7M4 12l4 4 4-4',
  there: 'M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.800 7 11 7 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
};

// "INTERSTATE 95" as a sign has it; the survey's capitals made ordinary
export function road(name = '') {
  return name.replace(/^INTERSTATE\s+/i, 'I-').replace(/^COUNTY ROAD/i, 'County Road').replace(/^(\d+) (ST|AVE|PL|RD)$/, (_, n, k) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'} ${k[0]}${k.slice(1).toLowerCase()}`)
    .replace(/\b(\d+)(ST|ND|RD|TH)\b/g, (_, n, k) => n + k.toLowerCase()).replace(/\s+/g, ' ').replace(/\b[A-Z]{3,}\b/g, (w) => w[0] + w.slice(1).toLowerCase()).replace(/\b(St|Rd|Dr|Ln|Ct|Br|Brg|Ave|Pl)\b/gi, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).trim();
}
export function length(m) {
  if (settings.values.units === 'kmh') return m < 950 ? `${m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(m < 1e4 ? 1 : 0)} km`;
  const ft = m * 3.281; return ft < 1000 ? `${ft < 100 ? Math.max(10, Math.round(ft / 10) * 10) : Math.round(ft / 50) * 50} ft` : `${(m / mile).toFixed(m / mile < 10 ? 1 : 0)} mi`;
}
export const span = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

export class Gps {
  constructor(game) { this.game = game; this.route = null; this.key = null; this.asked = 0; this.off = 0; this.at = -1e9; this.shown = {}; this.failed = null; }

  // from anywhere to anywhere, in the whole country's metres
  async ask(from, to, yaw = null) {
    const r = await this.game.state.ask({ from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, yaw });
    if (!r) return null;
    const { line } = r, run = new Float64Array(line.length / 2);
    for (let i = 1; i < run.length; i++) run[i] = run[i - 1] + Math.hypot(line[i * 2] - line[i * 2 - 2], line[i * 2 + 1] - line[i * 2 - 1]);
    return { ...r, run, i: 0, s: 0, whole: true };
  }

  // a way already worked out, to a spot in the whole country's metres
  take(route, to) { this.route = route; this.goal = { x: to.x, z: to.z }; this.key = `${Math.round(to.x / 8)},${Math.round(to.z / 8)}`; this.off = 0; this.failed = null; this.at = performance.now(); }

  // lead him to a spot, in this map's metres. Called every frame
  follow(to) {
    const { game } = this;
    if (!to) { this.route = this.key = null; return; }
    const at = game.player.at, now = performance.now(), { fx, fz } = game.state, goal = { x: to.x + fx, z: to.z + fz }, key = `${Math.round(goal.x / 8)},${Math.round(goal.z / 8)}`, far = Math.hypot(to.x - at.x, to.z - at.z), fresh = key !== this.key;
    if (fresh) { this.key = key; this.off = 0; if (this.goal && Math.hypot(goal.x - this.goal.x, goal.z - this.goal.z) > 60) this.route = null; }
    this.goal = goal;
    const { player, taxi } = game, yaw = (player.car || (taxi.riding ? taxi.now.car : null))?.yaw ?? null;
    // the last of the way is found from the streets round him, unless he is still on the way he was given
    const kept = this.route?.whole && !fresh && far > 160 && this.off < 1;
    if (kept) { /* carry on */ } else if (far < CLOSE || this.failed === key) { if (fresh || !this.route || this.route.whole || now - this.at > (this.route.run.length < 60 ? 900 : 3000)) { this.at = now; this.#near(at, to, yaw); } } else if (!this.asking && (!this.route || !this.route.whole || (fresh && now - this.at > 4000) || this.off > PATIENCE)) {
      this.asking = true; this.at = now; this.off = 0;
      this.ask({ x: at.x + fx, z: at.z + fz }, goal, yaw).then((r) => { this.asking = false; if (this.key !== key && Math.hypot(goal.x - (this.goal?.x ?? 1e9), goal.z - (this.goal?.z ?? 1e9)) > 60) return; if (r) this.route = r; else this.failed = key; }, () => { this.asking = false; this.failed = key; });
    }
    if (this.route) this.#track(at, now);
  }

  #near(at, to, yaw) {
    const { nav, state: { fx, fz } } = this.game;
    let way;
    // a few steps on foot need no streets
    if (yaw == null && Math.hypot(to.x - at.x, to.z - at.z) < 60) way = [[at.x, at.z], [to.x, to.z]];
    else {
      way = nav.route(at, to, undefined, { legal: true, yaw });
      // somewhere no street leads: better no line than one through the buildings
      if (way.lost) { this.route = null; return; }
      // out to the road first, then along it: not across the rooftops to a corner
      if (way.start) way.unshift(way.start);
      // a step sideways from one road's end to the next one's start is not a corner
      way = way.filter(([x, z], i) => !i || i > way.length - 3 || Math.hypot(way[i + 1][0] - x, way[i + 1][1] - z) > 5);
    }
    const line = new Float64Array(way.length * 2), run = new Float64Array(way.length);
    way.forEach(([x, z], i) => { line[i * 2] = x + fx; line[i * 2 + 1] = z + fz; if (i) run[i] = run[i - 1] + Math.hypot(x - way[i - 1][0], z - way[i - 1][1]); });
    this.route = { line, run, long: run.at(-1) || 0, time: (run.at(-1) || 0) / 10, steps: this.#turns(way, run), i: 0, s: 0, whole: false };
  }

  // the corners of a short way, by which street each stretch is on
  #turns(way, run) {
    const { nav } = this.game, out = [];
    let was = null;
    for (let i = 1; i < way.length - 1; i++) {
      const [ax, az] = way[i - 1], [bx, bz] = way[i], [cx, cz] = way[i + 1], u = Math.atan2(bx - ax, bz - az), v = Math.atan2(cx - bx, cz - bz), turn = -Math.atan2(Math.sin(v - u), Math.cos(v - u)) * 180 / Math.PI;
      if (Math.abs(turn) < 32 || Math.hypot(cx - bx, cz - bz) < 6) continue;
      const k = Math.min(1, 14 / Math.hypot(cx - bx, cz - bz)), e = nav.nearest(bx + (cx - bx) * k, bz + (cz - bz) * k, (q) => q.drive)?.edge, side = turn > 0 ? 'right' : 'left';
      if (was && run[i] - was.s < 18) continue;
      out.push((was = { s: run[i], turn: Math.abs(turn) > 155 ? 'back' : Math.abs(turn) < 50 ? `slight ${side}` : side, road: e?.name || '' }));
    }
    return out;
  }

  // how far along it he is
  #track(at, now) {
    const r = this.route, { line, run } = r, x = at.x + this.game.state.fx, z = at.z + this.game.state.fz, dt = Math.min(0.5, (now - (this.tracked || now)) / 1000);
    this.tracked = now;
    let best = 1e18, i0 = r.i, s0 = r.s;
    const look = (from, to, limit) => { for (let i = Math.max(1, from); i < to; i++) { if (run[i - 1] > limit) break; const ax = line[i * 2 - 2], az = line[i * 2 - 1], dx = line[i * 2] - ax, dz = line[i * 2 + 1] - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best - 0.5) { best = d; i0 = i - 1; s0 = run[i - 1] + Math.sqrt(l2) * t; } } };
    look(r.i - 1, run.length, r.s + 260);
    // he may have cut across to somewhere farther on
    if (best > LOST && now - (this.swept || 0) > 800) { this.swept = now; look(0, run.length, 1e18); }
    if (best < LOST) { r.i = i0; r.s = s0; this.off = 0; } else if (this.game.player.car || !r.whole) this.off += dt; else this.off += dt / 3;
    r.gap = best;
  }

  get left() { return this.route ? this.route.long - this.route.s : 0; }
  get time() { const r = this.route; return r ? r.time * this.left / (r.long || 1) : 0; }
  // what he does next, and how far off it is
  get next() { const r = this.route; if (!r) return null; const n = r.steps.find((q) => q.s > r.s + 4 && !(q.s < 60 && q.turn === 'straight')); return n ? { ...n, in: n.s - r.s } : { turn: 'there', in: this.left, road: '' }; }

  // the line, on a map whose pen is in this map's metres
  draw(g, at, reach, scale, centre, big, route = this.route, colours = [['#3a2c00', big ? 13 : 11], ['#ffd233', big ? 7 : 6]]) {
    if (!route) return;
    const { line, run, i, s } = route, { fx, fz } = this.game.state, n = run.length, coarse = 1.4 / scale, lod = big && route.levels ? [...route.levels].reverse().find((l) => l.off < coarse) : null;
    const x0 = centre.x + fx - reach, x1 = centre.x + fx + reach, z0 = centre.z + fz - reach, z1 = centre.z + fz + reach, path = new Path2D();
    // from where he is on it
    const a = Math.min(i, n - 2), k = n > 1 ? Math.max(0, Math.min(1, (s - run[a]) / (run[a + 1] - run[a] || 1))) : 0;
    let px = line[a * 2] + ((line[a * 2 + 2] ?? line[a * 2]) - line[a * 2]) * k, pz = line[a * 2 + 1] + ((line[a * 2 + 3] ?? line[a * 2 + 1]) - line[a * 2 + 1]) * k, pen = false;
    const to = (x, z) => { if (Math.max(px, x) > x0 && Math.min(px, x) < x1 && Math.max(pz, z) > z0 && Math.min(pz, z) < z1) { if (!pen) path.moveTo(px - fx, pz - fz); path.lineTo(x - fx, z - fz); pen = true; } else pen = false; px = x; pz = z; };
    if (at && route.gap < 60) { path.moveTo(at.x, at.z); path.lineTo(px - fx, pz - fz); pen = true; }
    if (lod) { for (const q of lod.at) if (q > i) to(line[q * 2], line[q * 2 + 1]); } else for (let q = i + 1; q < n && (big || run[q - 1] < s + reach * 4); q++) to(line[q * 2], line[q * 2 + 1]);
    g.lineCap = g.lineJoin = 'round';
    for (const [colour, width] of colours) { g.strokeStyle = colour; g.lineWidth = width / scale; g.stroke(path); }
  }

  // the box over the road: only at the wheel
  show() {
    const g = this.game, box = $('turn'), n = this.route && g.player.car && !g.story.cine && !g.hud.big && !g.trip?.on ? this.next : null;
    if (box.hidden !== !n) box.hidden = !n;
    if (!n) return;
    const set = (id, text) => { if (this.shown[id] !== text) { this.shown[id] = text; $(id).textContent = text; } };
    if (this.shown.arrow !== n.turn) { this.shown.arrow = n.turn; $('turn-arrow').setAttribute('d', ARROWS[n.turn] || ARROWS.straight); }
    const name = this.game.phone.way?.name;
    set('turn-far', length(n.in));
    set('turn-road', n.turn === 'there' ? (name && name !== 'Waypoint' ? name : 'Your destination') : road(n.road) || { left: 'Turn left', right: 'Turn right', back: 'Turn round' }[n.turn] || 'Keep going');
    set('turn-exit', n.exit ? `EXIT ${n.exit}` : ''); $('turn-exit').hidden = !n.exit;
    set('turn-to', n.toward ? `toward ${n.toward}` : n.ramp ? 'take the ramp' : '');
    set('turn-left', this.left > 1200 ? `${length(this.left)}  ·  ${span(this.time)}` : '');
    box.classList.toggle('soon', n.in < Math.max(90, g.player.car.speed * 7));
  }
}

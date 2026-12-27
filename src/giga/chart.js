// The whole country on the big map: a picture of the land, the highways over it,
// and every town by name as there is room. Choosing one
// shows the way there by road, to drive or to skip.
import { SHEET } from './land.js';

const WHOLE = 0.045;                      // pixels to a metre: farther out than this, it is the country
const NYC = ['New York City', 0, 0, 30, 0, 1, 19000];

export class Chart {
  constructor(game) { this.game = game; this.spots = []; this.choice = null; this.buttons = []; }

  static far(scale) { return scale < WHOLE; }

  // fetched the first time the big map is opened
  load() {
    if (this.image || !this.game.state.giga) return;
    this.image = new Image(); this.image.src = '/freehaven/giga/map.jpg';
    const { places, states, interstates } = this.game.state.giga;
    this.places = [NYC, ...[...places].sort((a, b) => b[6] - a[6])];
    this.big = new Path2D();
    for (const [, f] of interstates) for (let i = 0; i < f.length; i += 2) this.big[i ? 'lineTo' : 'moveTo'](f[i] * 1000, f[i + 1] * 1000);
    this.states = states.map((s, i) => { const own = places.filter((p) => p[4] === i); return { ...s, x: own.reduce((a, p) => a + p[1], 0) / own.length, z: own.reduce((a, p) => a + p[2], 0) / own.length }; });
    // New York City's own streets: the whole of it small, and a sheet to each near square
    fetch('/freehaven/giga/city/index.json').then((r) => r.json()).then((c) => { this.city = { ...c, sheets: new Map(), have: new Set(c.have) }; this.city.whole = new Image(); this.city.whole.src = '/freehaven/giga/city/whole.png'; });
    // the lesser roads, by squares of 160 km
    this.small = new Map();
    Promise.all(['/freehaven/giga/giga.json', '/freehaven/giga/links.json'].map((u) => fetch(u).then((r) => r.json()))).then(([{ roads }, links]) => {
      for (const [, kind, f] of links) if (!kind) for (let i = 0; i < f.length; i += 2) this.big[i ? 'lineTo' : 'moveTo'](f[i], f[i + 1]);
      for (const [, kind, f] of [...roads, ...links]) {
        if (!kind) continue;
        const k = `${kind}|${Math.floor(f[0] / 160000)}|${Math.floor(f[1] / 160000)}`;
        if (!this.small.has(k)) this.small.set(k, new Path2D());
        const p = this.small.get(k);
        for (let i = 0; i < f.length; i += 2) p[i ? 'lineTo' : 'moveTo'](f[i], f[i + 1]);
      }
    });
  }

  // the city's streets under what is loaded round him; far out, the small picture of all of it
  streets(g, centre, reach, scale) {
    const c = this.city, { fx, fz } = this.game.state;
    if (!c?.whole.complete || !c.whole.naturalWidth || Math.abs(centre.x + fx) > reach + 80000 || Math.abs(centre.z + fz) > reach + 80000) return;
    g.drawImage(c.whole, c.x0 - fx, c.z0 - fz, c.size, c.size);
    if (scale < 0.03) return;
    const s = c.square, wide = reach * 0.88, tall = reach * 0.5;
    let asked = 0;
    for (let i = Math.floor((centre.x + fx - wide) / s); i <= (centre.x + fx + wide) / s; i++) for (let j = Math.floor((centre.z + fz - tall) / s); j <= (centre.z + fz + tall) / s; j++) {
      const k = `${i}_${j}`;
      if (!c.have.has(k)) continue;
      let img = c.sheets.get(k);
      if (!img) { if (asked++ > 7) continue; img = new Image(); img.src = `/freehaven/giga/city/${k}.png`; }
      c.sheets.delete(k); c.sheets.set(k, img);           // the ones seen last are kept
      if (img.complete && img.naturalWidth) g.drawImage(img, i * s - fx, j * s - fz, s + 0.5 / scale, s + 0.5 / scale);
    }
    for (const k of c.sheets.keys()) { if (c.sheets.size <= 90) break; c.sheets.delete(k); }
  }

  // the map is put away
  close() { this.city?.sheets.clear(); this.choice = null; }

  // whether the survey's own picture covers a spot
  drawn(x, z) { const { fx, fz } = this.game.state, c = this.city; return !!c && c.have.has(`${Math.floor((x + fx) / c.square)}_${Math.floor((z + fz) / c.square)}`); }

  // the picture alone, dimmed, under the streets of the ordinary map
  under(g, dim) {
    const { x0, z0, w, h, cell } = SHEET, { fx, fz } = this.game.state;
    if (!this.image?.complete || !this.image.naturalWidth) return;
    g.drawImage(this.image, x0 * 1000 - fx, z0 * 1000 - fz, w * cell * 1000, h * cell * 1000);
    if (dim) { g.fillStyle = `rgba(24,28,36,${dim})`; g.fillRect(x0 * 1000 - fx, z0 * 1000 - fz, w * cell * 1000, h * cell * 1000); }
  }

  // `g` drawn in the map's metres
  draw(g, centre, reach, scale) {
    g.fillStyle = '#143052';
    g.fillRect(centre.x - reach, centre.z - reach, reach * 2, reach * 2);
    this.under(g, 0);
    this.lines(g, centre, reach, scale);
    if (scale > 0.004) this.streets(g, centre, reach, scale);
  }

  // the highways, thicker for the bigger
  lines(g, centre, reach, scale) {
    const { fx, fz } = this.game.state, thin = 1 / scale;
    g.save();
    g.translate(-fx, -fz);
    g.lineCap = g.lineJoin = 'round';
    for (const [kind, from, colour, wide] of [[2, 0.0042, 'rgba(235,225,200,.55)', 1.3], [1, 0.0011, 'rgba(255,236,190,.75)', 2]]) {
      if (scale < from || !this.small) continue;
      g.strokeStyle = colour; g.lineWidth = wide * thin;
      for (let i = Math.floor((centre.x + fx - reach) / 160000) - 1; i <= (centre.x + fx + reach) / 160000; i++) for (let j = Math.floor((centre.z + fz - reach) / 160000) - 1; j <= (centre.z + fz + reach) / 160000; j++) { const p = this.small.get(`${kind}|${i}|${j}`); if (p) g.stroke(p); }
    }
    g.strokeStyle = '#7a3d00'; g.lineWidth = Math.max(30, 5 * thin); g.stroke(this.big);
    g.strokeStyle = '#ffab2e'; g.lineWidth = Math.max(20, 3 * thin); g.stroke(this.big);
    g.restore();
  }

  // names and dots; `where` turns the map's metres to pixels
  names(g, where, scale, [x0, y0, x1, y1]) {
    const { fx, fz } = this.game.state, taken = [], free = (b) => !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    this.spots = [];
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const say = (text, x, y, size, colour, weight = 700) => { g.font = `${weight} ${size}px Arial`; g.lineWidth = size / 4.5; g.strokeStyle = 'rgba(8,12,20,.85)'; g.strokeText(text, x, y); g.fillStyle = colour; g.fillText(text, x, y); };
    if (scale < 0.0016) for (const s of this.states) {
      const [x, y] = where(s.x * 1000 - fx, s.z * 1000 - fz), main = s.kind === 'main', size = main ? 27 : 17;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      g.font = `800 ${size}px Arial`;
      const half = g.measureText(s.name.toUpperCase()).width / 2 + 5;
      if (!free([x - half, y - size / 2, x + half, y + size / 2])) continue;
      taken.push([x - half, y - size / 2, x + half, y + size / 2]);
      say(s.name.toUpperCase(), x, y, size, main ? '#ffe28a' : '#cdd8e6', 800);
    }
    // the biggest first, till there is no room
    for (const p of this.places) {
      if (!p[5] && scale * p[6] < 0.05) break;
      const [name, kx, kz, r, state, city, pop] = p, [x, y] = where(kx * 1000 - fx, kz * 1000 - fz);
      if (x < x0 + 8 || x > x1 - 8 || y < y0 + 8 || y > y1 - 8) continue;
      const size = p === NYC ? 25 : city ? (pop > 2500 ? 22 : 18) : 15, dot = city ? 6.5 : 3.5;
      g.font = `700 ${size}px Arial`;
      const half = g.measureText(name).width / 2 + 3, box = [x - half, y - dot - 1, x + half, y + dot + size + 4];
      if (!free(box)) continue;
      taken.push(box);
      g.beginPath(); g.arc(x, y, dot, 0, 7); g.fillStyle = city ? '#fff' : '#e6dcc2'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#1a1d24'; g.stroke();
      say(name, x, y + dot + size / 2 + 3, size, p === NYC ? '#ffd0d0' : '#fff');
      this.spots.push({ px: x, py: y, half, low: y + dot + size + 4, name, state: this.game.state.giga.states[state], x: kx * 1000, z: kz * 1000, pop, city });
    }
  }

  // the town under the pointer
  at(px, py) { return this.spots.find((s) => Math.abs(px - s.px) < Math.max(12, s.half) && py > s.py - 13 && py < s.low); }

  // somewhere chosen: a town, or a spot on the land. The way there is worked out for the panel
  choose(s) {
    const g = this.game, from = g.frames.whole(), c = this.choice = { ...s, far: Math.hypot(s.x - from.x, s.z - from.z), route: null, asked: true };
    g.gps.ask(from, c, g.player.car?.yaw ?? null).then((r) => { c.asked = false; c.route = r; }, () => { c.asked = false; });
  }

  // what the panel offers for it: [words, price, what it does]
  offers() {
    const g = this.game, c = this.choice, { gps, phone } = g, out = [], name = c?.name || 'there', sub = c?.name === 'New York City' ? 'New York' : c?.state?.name || '';
    const skip = (to, route, label, sub2) => {
      const far = route ? route.long - route.s : 0, time = route ? route.time * far / (route.long || 1) : 0;
      if (g.player.car) { if (route) { const cost = Math.round(far / 1000 * 0.09); out.push(['Skip the drive', cost, () => g.trip.go({ to, name: label, sub: sub2, route, how: 'drive', time, cost })]); } return; }
      if (route) { const cost = Math.round(9 + far / 1000 * 0.11); out.push(['Take the coach', cost, () => g.trip.go({ to, name: label, sub: sub2, route, how: 'coach', time: time * 1.08 + 1200, cost })]); }
      const from = g.frames.whole(), air = Math.hypot(to.x - from.x, to.z - from.z) / 1000; if (air > 180 && c) { const cost = Math.round(64 + air * 0.085); out.push(['Fly', cost, () => g.trip.go({ to, name: label, sub: sub2, route: null, how: 'fly', time: (1.8 + air / 790) * 3600, cost })]); }
    };
    if (c) {
      if (c.route && !c.set) out.push(['Set route', null, () => { c.set = true; phone.way = { x: c.x - g.state.fx, z: c.z - g.state.fz, name }; gps.take(c.route, c); g.sound.ping(); return false; }]);
      skip({ x: c.x, z: c.z }, c.route, name, sub);
    } else if (phone.way && gps.route?.whole && gps.left > 5000) skip(g.frames.whole(phone.way), gps.route, phone.way.name === 'Waypoint' ? 'Your destination' : phone.way.name, '');
    if (phone.way) out.push(['Clear the route', null, () => { phone.way = null; if (c) c.set = false; return false; }]);
    return out;
  }
}

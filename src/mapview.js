// The city as it is drawn on the map: water and land from the survey, parks and
// blocks, every street the game can drive, one name to a street, and the
// shipyard as it is really laid out.
import { CITY } from './state.js';
import { GROW } from './scale.js';
import { YARD, PIER } from './shipyard.js';
import { pace } from './pace.js';

const WET = [28, 63, 96], DRY = [44, 48, 57];
const css = (c) => `rgb(${c.join()})`;
// the city's survey says "East 7th Street", the state's "E 7 ST": one street
const short = (name) => name.replace(/\bStreet\b/i, 'St').replace(/\bAvenue\b/i, 'Ave').replace(/\bEast\b/i, 'E').replace(/\bWest\b/i, 'W').replace(/\bPlace\b/i, 'Pl');
const same = (name) => short(name).toUpperCase().replace(/(\d+)(ST|ND|RD|TH)\b/g, '$1');
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const tidy = (name) => (name !== name.toUpperCase() ? short(name)
  : short(name).toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b\d+\b(?= (St|Ave|Pl))/g, (n) => nth(+n)).replace(/^(Us|Sr) (?=\d)/, (n) => n.toUpperCase()).replace(/^Interstate /, 'I-').replace(/^Exit (\d+) Ramp$/, 'Exit $1'));
const WIDE_ROAD = 20 * GROW;       // an avenue is wider than this

export class MapView {
  constructor(game, cells) {
    this.game = game;
    this.cells = cells;            // parks and blocks, by square
    this.sheets = new Map();
    this.names = new Map();
    this.changes = 0;              // counts whatever alters the streets
    this.sorted = [];
    this.wide = new Map();         // how wide each name is, in one size of letter
    this.ground = null;            // the small map's own sheet: { canvas, x, z, half, scale, key, place }
  }

  // a survey square as two flat colours
  #shore(tile) {
    if (!tile.plan) {
      const c = document.createElement('canvas');
      c.width = c.height = tile.pixels;
      const x = c.getContext('2d'), img = x.createImageData(tile.pixels, tile.pixels);
      for (let i = 0; i < tile.water.length; i++) {
        const [r, g, b] = tile.water[i] ? WET : DRY;
        img.data[i * 4] = r;
        img.data[i * 4 + 1] = g;
        img.data[i * 4 + 2] = b;
        img.data[i * 4 + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      tile.plan = c;
    }
    return tile.plan;
  }

  // the streets as paths, a sheet to each square of the map. A new square is
  // inked over a few frames, in whatever time they have spare
  #streets() {
    const { nav } = this.game;
    let changed = false;
    for (const tag of this.sheets.keys()) if (tag !== 'city' && !nav.chunks.has(tag)) { this.sheets.delete(tag); changed = true; }
    const missing = [];
    if (!this.sheets.has('city')) missing.push(['city', [...nav.edges].filter((e) => e.fixed)]);
    for (const [tag, edges] of nav.chunks) if (!tag.startsWith('sight:') && this.sheets.get(tag)?.edges !== edges) missing.push([tag, edges]);
    if (missing.length) {
      if (!this.sheets.size) {
        for (const [tag, edges] of missing) for (const _ of this.#ink(tag, edges));
        changed = true;
      } else if (!pace.busy('map')) pace.queue('map', this.#ink(...missing[0]));
    }
    if (changed || this.fresh) this.#index();
  }

  *#ink(tag, edges) {
    const { nav } = this.game;
    const sheet = { edges, ways: new Map(), arrows: [], names: new Map(), x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 };
    let n = 0;
    for (const e of edges) {
      if (++n % 60 === 0) yield;
      const road = e.drive || e.name === 'Shipyard Road';
      const width = road ? Math.round(e.width) : 0;
      let path = sheet.ways.get(width);
      if (!path) sheet.ways.set(width, (path = new Path2D()));
      e.pts.forEach((p, i) => {
        if (i) path.lineTo(p[0], p[1]); else path.moveTo(p[0], p[1]);
        sheet.x0 = Math.min(sheet.x0, p[0]); sheet.x1 = Math.max(sheet.x1, p[0]);
        sheet.z0 = Math.min(sheet.z0, p[1]); sheet.z1 = Math.max(sheet.z1, p[1]);
      });
      // which way a one-way street runs, every so often along it
      if (road && e.oneway && e.len > 25) {
        const count = Math.max(1, Math.round(e.len / 80));
        for (let k = 0; k < count; k++) {
          const q = nav.point(e, 1, e.len * (k + 0.5) / count);
          const l = Math.hypot(q.fx, q.fz) || 1;
          sheet.arrows.push([q.x, q.z, q.fx / l, q.fz / l, e.width]);      // x, z, heading, street width
        }
      }
      if (!e.name || !road || e.name === 'Shipyard Road') continue;
      const id = same(e.name);
      let street = sheet.names.get(id);
      if (!street) sheet.names.set(id, (street = { text: tidy(e.name), list: [] }));
      else if (e.name !== e.name.toUpperCase()) street.text = tidy(e.name);
      // the name goes on the straightest long piece of the block
      let best = 1, long = 0;
      for (let i = 1; i < e.pts.length; i++) {
        const d = Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]);
        if (d > long) { long = d; best = i; }
      }
      const [a, b] = [e.pts[best - 1], e.pts[best]];
      street.list.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[1] - a[1], b[0] - a[0]), e.len]);
    }
    this.sheets.set(tag, sheet);
    this.fresh = true;
  }

  // one name to a street, across the squares it runs through
  #index() {
    this.fresh = false;
    this.names = new Map();
    for (const { names } of this.sheets.values()) {
      for (const [id, { text, list }] of names) {
        const street = this.names.get(id);
        if (!street) this.names.set(id, { text, list: [...list] });
        else { street.list.push(...list); if (text !== text.toUpperCase()) street.text = text; }
      }
    }
    this.sorted = [...this.names.values()].sort((a, b) => b.list.length - a.list.length);
    this.changes++;
  }

  // The small map. Its ground is drawn once, half as wide again as what shows,
  // and slid and turned under him (a third off each redraw where many streets are
  // known); the next sheet is inked a little at a time before he comes to the
  // edge of this one.
  small(g, centre, reach, scale) {
    this.#streets();
    const { state, spans, ops } = this.game, place = `${state.fx},${state.fz}`;
    const key = [this.changes, state.tiles.size, spans?.all.length || 0, !!ops.yard, !!this.game.elevated?.lines].join();
    const now = this.ground, off = now ? Math.max(Math.abs(centre.x - now.x), Math.abs(centre.z - now.z)) : 0;
    const fits = now && now.place === place && off + reach <= now.half;
    if (!pace.busy('ground') && (!fits || now.key !== key || off + reach > now.half * 0.86 || scale < now.scale * 0.72 || scale > now.scale * 1.3)) {
      pace.queue('ground', this.#lay({ x: centre.x, z: centre.z, half: reach * 1.55, scale, key, place }));
    }
    if (!fits) { this.draw(g, centre, reach, scale); return; }
    g.drawImage(now.canvas, now.x - now.half, now.z - now.half, now.half * 2, now.half * 2);
  }

  *#lay(sheet) {
    // two of them, turn and turn about: one shows while the other is inked
    const canvas = (this.other = this.other || document.createElement('canvas')), side = Math.ceil(sheet.half * 2 * sheet.scale * 1.15);
    canvas.width = canvas.height = side;
    const g = canvas.getContext('2d'), k = side / (sheet.half * 2);
    g.setTransform(k, 0, 0, k, side / 2 - sheet.x * k, side / 2 - sheet.z * k);
    yield* this.#steps(g, sheet, sheet.half * Math.SQRT2, k, null);
    this.other = this.ground?.canvas || null;
    this.ground = { ...sheet, canvas };
  }

  // drawn in the world's metres; `scale` is pixels to a metre
  draw(g, centre, reach, scale, chart = null) {
    this.#streets();
    for (const _ of this.#steps(g, centre, reach, scale, chart));
  }

  *#steps(g, centre, reach, scale, chart) {
    const home = this.game.frames?.home ?? true;
    const shown = [...this.sheets.values()].filter((s) => s.x1 > centre.x - reach && s.x0 < centre.x + reach && s.z1 > centre.z - reach && s.z0 < centre.z + reach);
    g.fillStyle = css(DRY);
    g.fillRect(centre.x - reach, centre.z - reach, reach * 2, reach * 2);
    if (chart) { chart.under(g, 0.62); chart.lines(g, centre, reach, scale); chart.streets(g, centre, reach, scale); }
    // coarse squares first, the fine ones over them
    for (const t of [...this.game.state.tiles.values()].sort((a, b) => b.size - a.size)) {
      // the big map has its own pictures, finer than a far square and wider than a near one
      if (chart && (t.level || chart.drawn(t.x0 + t.size / 2, t.z0 + t.size / 2))) continue;
      if (!t.water || t.x0 > centre.x + reach || t.x0 + t.size < centre.x - reach || t.z0 > centre.z + reach || t.z0 + t.size < centre.z - reach) continue;
      if (!t.plan) yield;
      g.drawImage(this.#shore(t), t.x0, t.z0, t.size, t.size);
    }
    if (!home) { yield* this.#ways(g, scale, centre, reach, shown); return; }
    // the hand-made city is all dry land
    g.fillStyle = css(DRY);
    g.fillRect(-CITY.x, -CITY.z, CITY.x * 2, CITY.z * 2);
    const near = [...this.cells.values()].filter((c) => Math.abs(c.x - centre.x) < reach + 200 && Math.abs(c.z - centre.z) < reach + 200);
    g.fillStyle = '#2f5c3c';
    for (const c of near) g.fill(c.parks);
    g.fillStyle = '#484f5c';
    for (const [i, c] of near.entries()) { if (i % 3 === 2) yield; g.fill(c.blocks); }
    yield;
    this.#paths(g, scale, shown);          // under the streets, so they never cross them out
    yield;
    yield* this.#ways(g, scale, centre, reach, shown);
    this.#spans(g, scale);
    this.#railway(g, centre, reach, scale);
    this.#alleys(g, scale);
    this.#yard(g, scale);
  }

  *#ways(g, scale, centre, reach, shown) {
    g.lineCap = g.lineJoin = 'round';
    const thin = 1 / scale;
    // a dark edge under every street first, so junctions join cleanly
    for (const { ways } of shown) {
      for (const [width, path] of ways) {
        if (!width) continue;
        g.strokeStyle = '#0f1115';
        g.lineWidth = Math.max(width * 0.72, 2.5 * thin) + 3 * thin;
        g.stroke(path);
      }
      yield;
    }
    for (const wide of [false, true]) {
      for (const { ways } of shown) {
        for (const [width, path] of ways) {
          if (!width || (width >= WIDE_ROAD) !== wide) continue;
          g.strokeStyle = wide ? '#c3c8d1' : '#8b93a1';
          g.lineWidth = Math.max(width * 0.72, 2.5 * thin);
          g.stroke(path);
        }
        yield;
      }
    }
    this.#arrows(g, centre, reach, scale, shown);
  }

  // the elevated lines in their colours, a white ring at every stop
  #railway(g, centre, reach, scale) {
    const lines = this.game.elevated?.lines;
    if (!lines) return;
    const thin = 1 / scale, off = (p) => Math.abs(p.x - centre.x) > reach + 100 || Math.abs(p.z - centre.z) > reach + 100;
    for (const line of lines) {
      if (line.pieces.every(off)) continue;
      if (!line.path) {
        line.path = new Path2D();
        for (let i = 0; i < line.n; i += 3) line.path[i ? 'lineTo' : 'moveTo'](line.x[i], line.z[i]);
      }
      g.lineJoin = 'round';
      g.strokeStyle = '#0f1115'; g.lineWidth = Math.max(9, 5.5 * thin); g.stroke(line.path);
      g.strokeStyle = line.colour; g.lineWidth = Math.max(6, 3.4 * thin); g.stroke(line.path);
      if (scale < 0.045) continue;
      const r = Math.max(9, 4.6 * thin);
      for (const stop of line.stops) {
        const p = line.point(stop.s);
        if (off(p)) continue;
        g.beginPath(); g.arc(p.x, p.z, r, 0, 7);
        g.fillStyle = '#f4f2ea'; g.fill();
        g.strokeStyle = '#0f1115'; g.lineWidth = r * 0.42; g.stroke();
      }
    }
  }

  // chevrons the way the traffic goes; too small to read when far out
  #arrows(g, centre, reach, scale, shown) {
    if (scale < 0.35) return;
    g.beginPath();
    for (const { arrows } of shown) for (const [x, z, fx, fz, width] of arrows) {
      if (Math.abs(x - centre.x) > reach || Math.abs(z - centre.z) > reach) continue;
      const s = Math.min(width * 0.26, 6.5 / scale);
      g.moveTo(x - fx * s * 0.6 - fz * s, z - fz * s * 0.6 + fx * s);
      g.lineTo(x + fx * s * 0.8, z + fz * s * 0.8);
      g.lineTo(x - fx * s * 0.6 + fz * s, z - fz * s * 0.6 - fx * s);
    }
    g.strokeStyle = '#2b303b';
    g.lineWidth = 2.2 / scale;
    g.stroke();
  }

  // the name of the street he is on, from the streets themselves
  street(at) {
    const n = this.game.nav.nearest(at.x, at.z, (e) => e.name);
    return n && n.distance < n.edge.width / 2 + 14 ? tidy(n.edge.name) : '';
  }

  // footpaths and courts: dashed, being only a way through
  #paths(g, scale, shown) {
    const thin = 1 / scale;
    for (const { ways } of shown) {
      const foot = ways.get(0);
      if (!foot) continue;
      g.lineCap = 'butt';
      g.strokeStyle = '#14161b';
      g.lineWidth = Math.max(3.4, 4.5 * thin);
      g.stroke(foot);
      g.setLineDash([Math.max(3, 5 * thin), Math.max(2, 3 * thin)]);
      g.strokeStyle = '#d9c08a';
      g.lineWidth = Math.max(1.8, 2.4 * thin);
      g.stroke(foot);
      g.setLineDash([]);
      g.lineCap = 'round';
    }
  }

  // the river bridges, which no list of streets has
  #spans(g, scale) {
    const thin = 1 / scale;
    for (const [colour, more] of [['#0f1115', 5], ['#c3c8d1', 0]]) for (const b of this.game.spans?.all || []) { g.strokeStyle = colour; g.lineCap = 'butt'; g.lineWidth = Math.max(b.q * 2 + 13, 3 * thin) + more * thin; g.beginPath(); g.moveTo(...b.a); g.lineTo(...b.b); g.stroke(); }
    g.lineCap = 'round';
  }

  // the alley off East 7th, as the gap it is in the block
  #alleys(g, scale) {
    const thin = 1 / scale;
    const a = this.game.alley;
    if (!a) return;
    // out past its mouth, so that it meets the pavement
    const corners = [a.at(-a.half, 0), a.at(a.half, 0), a.at(a.half, a.depth + 3), a.at(-a.half, a.depth + 3)];
    g.beginPath();
    corners.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
    g.closePath();
    g.fillStyle = '#8f7a52';
    g.fill();
    // walled on three sides, open to the street
    g.beginPath();
    [corners[3], corners[0], corners[1], corners[2]].forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)));
    g.strokeStyle = '#f2d999';
    g.lineWidth = Math.max(0.8, 1.6 * thin);
    g.stroke();
  }

  #yard(g, scale) {
    const room = this.game.ops.yard;
    if (!room?.floor) return;
    const [x, z, w, d] = room.floor;
    g.fillStyle = '#6d6a5e';
    g.fillRect(x, z, room.land || w, d);
    // the pier, out over the water
    g.fillStyle = '#7a6448';
    g.fillRect(x + PIER.x0, YARD.z + PIER.z - PIER.half, PIER.x1 - PIER.x0, PIER.half * 2);
    if (scale > 0.45) {
      g.fillStyle = '#4b505c';
      for (const [x0, z0, x1, z1] of room.roofs || []) g.fillRect(x0, z0, x1 - x0, z1 - z0);
      for (const [sx, sz, sw, sd, turn, colour] of room.shapes || []) {
        g.save();
        g.translate(sx, sz);
        g.rotate(-turn);
        g.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
        g.fillRect(-sw / 2, -sd / 2, sw, sd);
        g.restore();
      }
      g.strokeStyle = '#d7dbe2';
      g.lineWidth = Math.max(0.3, 1 / scale);
      g.beginPath();
      const walls = room.walls;
      for (let k = 0; k < walls.length; k += 5) {
        if (walls[k + 4] < 1.4) continue;
        g.moveTo(walls[k], walls[k + 1]);
        g.lineTo(walls[k + 2], walls[k + 3]);
      }
      g.stroke();
    }
    g.strokeStyle = '#f0b23c';
    g.lineWidth = 2.5 / scale;
    g.strokeRect(x, z, w, d);
  }

  // one name to a street, on the stretch nearest the middle of the view, and a
  // second where it runs a long way across it. `where` takes metres to pixels
  labels(g, where, turn, scale, box, centre, font) {
    this.#streets();
    g.font = `600 ${font}px Arial`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = font / 4.5;
    g.strokeStyle = 'rgba(14,16,20,.9)';
    g.fillStyle = '#f0f2f6';
    const [x0, y0, x1, y1] = box;
    const put = [];
    for (const { text, list } of this.sorted) {
      let half = this.wide.get(text);          // for letters a pixel high
      if (half == null) this.wide.set(text, (half = g.measureText(text).width / 2 / font));
      half *= font;
      const seen = [];
      for (const [mx, mz, angle, long] of list) {
        if (long * scale < 24) continue;
        const [px, py] = where(mx, mz);
        if (px < x0 + half * 0.6 || px > x1 - half * 0.6 || py < y0 + font || py > y1 - font) continue;
        seen.push({ px, py, angle, off: Math.hypot(mx - centre.x, mz - centre.z) - long * 0.5 });
      }
      if (!seen.length) continue;
      seen.sort((a, b) => a.off - b.off);
      let drawn = 0, first = null;
      for (const s of seen) {
        if (first && Math.hypot(s.px - first.px, s.py - first.py) < (x1 - x0) * 0.55) continue;
        if (put.some((q) => Math.hypot(q.px - s.px, q.py - s.py) < Math.max(font * 2.4, (half + q.half) * 0.8))) continue;
        let a = s.angle + turn;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        if (Math.abs(a) > Math.PI / 2) a -= Math.PI * Math.sign(a);
        g.save();
        g.translate(s.px, s.py);
        g.rotate(a);
        g.strokeText(text, 0, 0);
        g.fillText(text, 0, 0);
        g.restore();
        put.push({ px: s.px, py: s.py, half });
        first ||= s;
        if (++drawn > 1) break;
      }
    }
  }

  // the names that are not streets
  places(g, where, scale, box, font) {
    if (!(this.game.frames?.home ?? true)) return;
    const [x0, y0, x1, y1] = box;
    const say = (text, x, z, colour, size = font) => {
      const [px, py] = where(x, z);
      if (px < x0 || px > x1 || py < y0 || py > y1) return;
      g.font = `800 ${size}px Arial`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = size / 4;
      g.strokeStyle = 'rgba(10,12,16,.9)';
      // a name by the edge is pushed in far enough to be read whole
      const half = g.measureText(text).width / 2 + 6;
      const tx = Math.max(x0 + half, Math.min(x1 - half, px));
      g.strokeText(text, tx, py);
      g.fillStyle = colour;
      g.fillText(text, tx, py);
    };
    for (const alley of [this.game.alley, this.game.backlot]) {
      if (alley && scale > 0.7) { const p = alley.at(0, alley.depth * 0.5); say('ALLEY', p.x, p.z, '#ffe3a3', font * 0.72); }
    }
    const room = this.game.ops.yard;
    say('HARBOR POINT SHIPYARD', YARD.x + YARD.length / 2, YARD.z - YARD.half - 16, '#ffc75a');
    if (room && scale > 2.2) for (const m of room.marks) say(m.label, m.x, m.z + (m.kind === 'room' ? m.d / 4 * (m.under ? 1 : -1) : 0), '#ffffff', font * 0.72);
    if (this.park === undefined) {
      // the biggest green in the city is the one with a name people use
      let best = null;
      for (const p of this.game.hud.parks) {
        const xs = p.polygon.map((q) => q[0]), zs = p.polygon.map((q) => q[1]);
        const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs));
        if (!best || area > best.area) best = { area, x: (Math.max(...xs) + Math.min(...xs)) / 2, z: Math.min(...zs) + (Math.max(...zs) - Math.min(...zs)) * 0.2 };
      }
      this.park = best;
    }
    if (this.park) say('TOMPKINS SQUARE PARK', this.park.x, this.park.z, '#a9e0b4', font * 0.8);
    // the river is named in the first open water east of the streets
    if (!this.river && this.game.state.tiles.size) {
      for (let x = CITY.ground + 80; x < 3000 && !this.river; x += 40) {
        if ([-80, 0, 80].every((dx) => this.game.state.water(x + dx, 200))) this.river = { x, z: 200 };
      }
    }
    if (this.river) say('EAST RIVER', this.river.x, this.river.z, '#8cc4f2', font * 1.1);
  }
}

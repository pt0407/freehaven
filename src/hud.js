// Everything drawn over the picture: money, stars, weapon, bars, job line,
// messages, the marks over the world and the map.
import { length, span, road } from './gps.js';
import { Chart } from './giga/chart.js';
import { settings } from './settings.js';
import { WIDE } from './scale.js';
import { MapView } from './mapview.js';
import { SPOTS } from './spots.js';
import { YARD } from './shipyard.js';
import * as THREE from 'three';
import { WEAPONS } from './player.js';

const $ = (id) => document.getElementById(id);
const CELL = 250;                 // metres of map drawn together
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const v = new THREE.Vector3();

const ICONS = { mall: '🛍️', store: '🏬', tech: '💻', luxury: '💎', toys: '🧸', deli: '🥪', diner: '🍽️', pizza: '🍕', sweets: '🧁', grocer: '🧺', books: '📚', show: '🎭', arena: '🏟️' };

// a picture cut down to what is on it, shown as big as fits in `wide` by `high`
function trimmed(pic, wide = 128, high = 46) {
  const { width: w, height: h } = pic, d = pic.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return pic;
  const c = document.createElement('canvas'), a = x1 - x0 + 1, b = y1 - y0 + 1, k = Math.min(wide / a, high / b);
  c.width = a; c.height = b; c.getContext('2d').drawImage(pic, x0, y0, a, b, 0, 0, a, b);
  c.style.width = `${Math.round(a * k)}px`; c.style.height = `${Math.round(b * k)}px`;
  return c;
}

export class Hud {
  constructor(game, data) {
    this.game = game;
    this.map = $('map');
    this.big = false;
    this.timers = {};
    this.shown = {};
    this.#drawBase(data);
    this.marks = new Map();
  }

  set(id, text) {
    if (this.shown[id] === text) return;
    this.shown[id] = text;
    const el = $(id);
    el.textContent = text;
    el.hidden = !text;
  }

  // what can be done here: the key as a key, the words after it, and how far along
  // it is if it is being done
  prompt(text) {
    if (this.shown.prompt === text) return;
    this.shown.prompt = text;
    const el = $('prompt');
    el.hidden = !text;
    if (!text) return;
    el.textContent = '';
    const done = /^(.*?)…\s+(\d+)%$/.exec(text), say = done ? done[1] : settings.hint(text);
    for (const part of say.split(/\s+·\s+/)) {
      const [, key, words] = /^([A-Z]|Tab|Space|Shift|Enter|Click|Hold [A-Z])\s{2,}(.*)$/s.exec(part) || [null, '', part];
      const s = document.createElement('span');
      if (key) { const k = document.createElement('kbd'); k.textContent = key; s.append(k); }
      s.append(words);
      el.append(s);
    }
    el.classList.toggle('busy', !!done);
    if (done) { const i = document.createElement('i'), u = document.createElement('u'); u.style.width = `${done[2]}%`; i.append(u); el.append(i); }
  }

  // what is carried and worn, and what is wrong with them
  #status(p) {
    $('wind').firstElementChild.style.width = `${p.stamina}%`;
    $('wind').hidden = p.stamina >= 99.5;
    const wrong = [];
    if (p.bleeding > 0.05) wrong.push('BLEEDING  (H)');
    if (p.limp > 0.3) wrong.push(p.numb > 0 ? 'LIMPING, DULLED' : 'LIMPING  (H)');
    if (p.armHurt > 0.3) wrong.push(p.numb > 0 ? 'ARM HURT, DULLED' : 'ARM HURT  (H)');
    if (p.winded) wrong.push('WINDED');
    const { life } = this.game.town;
    if (life.food < 20) wrong.push(life.food < 8 ? 'STARVING' : 'HUNGRY');
    if (life.energy < 20) wrong.push(life.energy < 8 ? 'EXHAUSTED' : 'TIRED');
    this.set('status', wrong.join('   ·   '));
  }

  toast(words) {
    const d = document.createElement('div');
    d.textContent = settings.hint(words);
    $('toasts').append(d);
    while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
    setTimeout(() => d.remove(), 3200);
  }

  banner(title, under, colour, seconds) {
    const b = $('banner');
    b.hidden = false;
    b.firstElementChild.textContent = title;
    b.firstElementChild.style.color = colour;
    b.lastElementChild.textContent = under;
    clearTimeout(this.timers.banner);
    this.timers.banner = setTimeout(() => (b.hidden = true), seconds * 1000);
  }

  // an arrow round the middle of the screen, toward who is shooting
  from(at) {
    const p = this.game.player;
    const angle = p.camYaw - Math.atan2(at.x - p.at.x, at.z - p.at.z);
    const el = $('from');
    el.style.transition = 'none';
    el.style.opacity = '1';
    el.style.transform = `rotate(${angle}rad)`;
    clearTimeout(this.timers.from);
    this.timers.from = setTimeout(() => { el.style.transition = 'opacity .5s'; el.style.opacity = '0'; }, 500);
  }

  // blood flung at the lens
  splatter(amount) {
    for (let i = 0; i < Math.min(26, Math.round(amount * 6)); i++) {
      const drop = document.createElement('div');
      const size = 1 + Math.random() ** 2 * 9, x = Math.random() * 100, y = Math.random() * 100;
      drop.style.cssText = `position:absolute;left:${x}%;top:${y}%;width:${size}vmin;height:${size * (0.7 + Math.random() * 0.8)}vmin;pointer-events:none;`
        + `border-radius:${40 + Math.random() * 30}% ${40 + Math.random() * 30}% ${45 + Math.random() * 25}% ${40 + Math.random() * 30}%;`
        + 'background:radial-gradient(circle at 40% 35%,rgba(150,8,8,.85),rgba(85,0,0,.75) 60%,rgba(60,0,0,0) 74%);transition:opacity 2.5s ease-in,transform 4s ease-in';
      $('hurt').parentElement.appendChild(drop);
      // left to run a little before it clears
      setTimeout(() => { drop.style.opacity = '0'; drop.style.transform = 'translateY(5vh) scaleY(1.5)'; }, 600 + Math.random() * 900);
      setTimeout(() => drop.remove(), 5200);
    }
  }

  hurt() {
    const h = $('hurt');
    h.style.transition = 'none';
    h.style.opacity = '0.8';
    requestAnimationFrame(() => { h.style.transition = 'opacity .7s'; h.style.opacity = '0'; });
  }

  // the district's ground plan, kept as shapes so it is sharp at any zoom
  #drawBase({ buildings, streets }) {
    this.cells = new Map();
    const cell = (x, z) => {
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      let c = this.cells.get(key);
      if (!c) this.cells.set(key, (c = { x: (Math.floor(x / CELL) + 0.5) * CELL, z: (Math.floor(z / CELL) + 0.5) * CELL, parks: new Path2D(), blocks: new Path2D(), roads: new Map() }));
      return c;
    };
    const shape = (path, poly) => {
      poly.forEach((p, i) => (i ? path.lineTo(p[0], p[1]) : path.moveTo(p[0], p[1])));
      path.closePath();
    };
    this.parks = buildings.parks;
    this.view = new MapView(this.game, this.cells);
    for (const p of buildings.parks) shape(cell(p.polygon[0][0], p.polygon[0][1]).parks, p.polygon);
    for (const b of buildings.buildings) shape(cell(b.polygon[0][0], b.polygon[0][1]).blocks, b.polygon);
    this.zoom = 1;
    this.chart = new Chart(this.game);
    this.#listen();
  }

  // the big map, to choose a place from: `then` is handed it
  pick(then) {
    if (!this.big) this.toggleMap();
    this.picking = then;
  }

  // what a point on the big map means: a mark, a line of the key, or a spot,
  // brought to the nearest street. Nothing if no street is anywhere near
  #spotAt(px, py) {
    const c = this.map, { nav } = this.game;
    let mark = null, x, z;
    if (px > c.width - 380) {
      mark = this.rows?.find((r) => Math.abs(r.y - py) < r.half)?.m;
      if (!mark) return null;
    } else mark = this.hits?.find((h) => Math.hypot(h.px - px, h.py - py) < 18);
    if (mark) ({ x, z } = mark);
    else {
      x = this.pan.x + (px - this.centreX) / this.bigScale;
      z = this.pan.z + (py - c.height / 2) / this.bigScale;
    }
    const road = nav.nearest(x, z, (e) => e.drive || e.service);
    if (!road || road.distance > 160) return null;
    return { x, z, road: { x: road.x, z: road.z }, name: mark?.name || this.view.street(road) || 'there', mark: !!mark };
  }

  // on the big map: drag to look about, roll to zoom, click to set a waypoint
  #listen() {
    const c = this.map;
    const spot = (e) => {
      const r = c.getBoundingClientRect();
      return [(e.clientX - r.left - c.clientLeft) * c.width / c.clientWidth, (e.clientY - r.top - c.clientTop) * c.height / c.clientHeight];
    };
    let drag = null;
    c.addEventListener('mousedown', (e) => {
      if (!this.big) return;
      e.stopPropagation();
      const [x, y] = spot(e);
      drag = { x, y, moved: false, button: e.button };
    });
    c.addEventListener('mousemove', (e) => {
      if (!this.big) return;
      const [x, y] = spot(e);
      this.pointer = [x, y];
      if (!drag) return;
      if (Math.hypot(x - drag.x, y - drag.y) > 6) drag.moved = true;
      if (!drag.moved) return;
      this.pan.x -= (x - drag.x) / this.bigScale;
      this.pan.z -= (y - drag.y) / this.bigScale;
      drag.x = x;
      drag.y = y;
    });
    c.addEventListener('mouseup', (e) => {
      if (!this.big || !drag) return;
      e.stopPropagation();
      const was = drag;
      drag = null;
      if (was.moved || this.game.town.room || this.game.story.inPrologue) return;
      const { phone } = this.game;
      const [px, py] = spot(e);
      if (Chart.far(this.bigScale) && this.chart.image) {
        // the whole country: choose a town or a spot, then what to do from the panel
        if (this.picking) { this.toast('Zoom in to choose a street'); return; }
        if (px > c.width - 380) { this.chart.buttons.find((b) => py > b.y0 && py < b.y1)?.act(); return; }
        if (was.button === 2) { if (this.chart.choice) this.chart.choice = null; else phone.way = null; return; }
        const { fx, fz } = this.game.state, x = this.pan.x + (px - this.centreX) / this.bigScale + fx, z = this.pan.z + (py - c.height / 2) / this.bigScale + fz;
        this.game.sound.ping();
        this.chart.choose(this.chart.at(px, py) || { x, z, name: 'Waypoint' });
        return;
      }
      const found = was.button === 2 ? null : this.#spotAt(px, py);
      if (this.picking) {
        if (was.button === 2) { this.toggleMap(); return; }
        if (!found) { this.game.hud.toast('No street near there'); return; }
        const then = this.picking;
        this.toggleMap();
        then({ ...found.road, name: found.name });
        return;
      }
      if (was.button === 2) { phone.way = null; return; }
      // a waypoint may be put anywhere, street or no
      if (!found && px > c.width - 380) return;
      const x = found ? found.x : this.pan.x + (px - this.centreX) / this.bigScale;
      const z = found ? found.z : this.pan.z + (py - c.height / 2) / this.bigScale;
      if (phone.way && Math.hypot(phone.way.x - x, phone.way.z - z) * this.bigScale < 18) phone.way = null;
      else phone.way = { x, z, name: found?.mark ? found.name : 'Waypoint' };
      this.game.sound.ping();
    });
    c.addEventListener('wheel', (e) => {
      if (!this.big) return;
      e.stopPropagation();
      e.preventDefault();
      // toward or away from what is under the pointer
      const [x, y] = spot(e), was = this.bigScale, least = this.game.state.giga ? 0.00034 : 0.09, step = was < 0.09 ? 1.24 : 1.15;
      this.bigScale = Math.max(least, Math.min(6, was * (e.deltaY > 0 ? 1 / step : step)));
      const dx = x - this.centreX, dz = y - c.height / 2;
      this.pan.x += dx / was - dx / this.bigScale;
      this.pan.z += dz / was - dz / this.bigScale;
    }, { passive: false });
  }

  #drawMap(marks) {
    const { player, police: law, story, jobs, phone, streets, crowd } = this.game;
    const c = this.map;
    const g = c.getContext('2d');
    const at = player.at;
    const big = this.big;
    const heading = player.car ? player.car.yaw : player.yaw;
    // world heading that should point up
    const turn = big ? 0 : player.camYaw - Math.PI;
    // pulled back as he goes faster, to see what is coming
    const tucked = [this.game.alley, this.game.backlot].some((a) => {
      const here = a.local(at);
      return Math.abs(here.u) < a.half + 1 && here.v > -1 && here.v < a.depth + 2;
    });
    this.zoom += ((tucked ? 2.2 : 1 - Math.min(1, (player.car?.speed || 0) / 32) * 0.42) - this.zoom) * 0.08;
    const scale = big ? this.bigScale : 2.4 / WIDE * this.zoom * settings.values.mapZoom;
    const centre = big ? this.pan : at;
    // the big one keeps a column down the right for what the letters mean
    const panel = big ? 380 : 0;
    const cx = (c.width - panel) / 2, cy = big ? c.height / 2 : c.height * 0.62;
    this.centreX = cx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.translate(cx, cy);
    g.rotate(turn);
    g.scale(scale, scale);
    g.translate(-centre.x, -centre.z);
    const reach = Math.hypot(c.width, c.height) / scale;
    const country = big && !!this.chart.image && Chart.far(scale);
    if (country) this.chart.draw(g, centre, reach, scale); else if (big) this.view.draw(g, centre, reach, scale, this.chart);
    else this.view.small(g, centre, Math.hypot(cx, Math.max(cy, c.height - cy)) / scale, scale);
    if (!country) this.game.sights?.draw(g, centre, reach);
    const view = g.getTransform();
    const where = (x, z) => [view.a * x + view.c * z + view.e, view.b * x + view.d * z + view.f];
    this.where = where;
    g.lineJoin = g.lineCap = 'round';
    const { gps } = this.game;
    if (country && this.chart.choice?.route) gps.draw(g, null, reach, scale, centre, true, this.chart.choice.route, [['#0b2036', 13], ['#6ec1ff', 7]]);
    gps.draw(g, at, reach, scale, centre, big);
    // where they are searching, and the scenes still hot
    const ring = (x, z, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, z, r, 0, 7); g.fill(); };
    for (const area of law.areas) ring(area.x, area.z, area.radius, 'rgba(255,60,50,.22)');
    if (law.state === 'reported' || law.state === 'search') ring(law.known.x, law.known.z, law.radius, 'rgba(80,150,255,.28)');

    g.setTransform(1, 0, 0, 1, 0, 0);
    const box = [0, 0, c.width - panel, c.height - (big ? 44 : 36)];
    if (big ? scale > 0.25 : scale > 0.45) this.view.labels(g, where, turn, scale, box, centre, big ? 22 : 19);
    if (country) this.chart.names(g, where, scale, box); else if (big) { this.view.places(g, where, scale, box, 22); this.game.sights?.names(g, where, scale, box, 20); }
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    this.hits = [];
    const edge = 17, taken = [];
    const right = c.width - panel;
    // `pin` keeps a mark on the rim, pointing the way, when it is off the map
    const dot = (x, z, colour, letter, pin = false, size = letter ? 13 : 7) => {
      let [px, py] = where(x, z);
      const floor = c.height - (big ? 56 : 48);       // above the strip of words
      const inside = px > edge && py > edge && px < right - edge && py < floor - edge;
      if (!inside && !pin) return null;
      let point = null;
      if (!inside) {
        point = Math.atan2(py - cy, px - cx);
        px = Math.max(edge, Math.min(right - edge, px));
        py = Math.max(edge, Math.min(floor - edge, py));
      } else if (letter && letter !== '◆') {
        // two places at one door sit side by side, not on top of each other
        for (let tries = 0; tries < 6; tries++) {
          const other = taken.find((t) => Math.hypot(t[0] - px, t[1] - py) < size * 2);
          if (!other) break;
          px = other[0] + size * 2.1;
          py = other[1];
        }
        taken.push([px, py]);
      }
      g.fillStyle = 'rgba(0,0,0,.85)';
      g.beginPath(); g.arc(px, py, size + 2.5, 0, 7); g.fill();
      g.fillStyle = colour;
      g.beginPath(); g.arc(px, py, size, 0, 7); g.fill();
      if (point != null) {
        g.save();
        g.translate(px, py);
        g.rotate(point);
        g.beginPath(); g.moveTo(size + 10, 0); g.lineTo(size + 1, -7); g.lineTo(size + 1, 7); g.closePath(); g.fill();
        g.restore();
      }
      if (letter) {
        g.fillStyle = '#111';
        g.font = `800 ${Math.round(size * 1.25)}px "Avenir Next Condensed", "Arial Narrow", Arial`;
        g.fillText(letter, px, py + 1);
      }
      return [px, py];
    };
    // what matters goes on last and stays on the rim; shops only when close
    const main = (m) => m.big || m.letter === '!';
    for (const m of [...marks].sort((a, b) => main(a) - main(b))) {
      if (country && m.letter !== '◆' && m.letter !== '!') continue;
      const p = dot(m.x, m.z, hex(m.colour), m.letter, main(m), main(m) ? 14 : big ? 12 : 10);
      if (p) this.hits.push({ px: p[0], py: p[1], x: m.x, z: m.z, name: m.name });
    }
    // the places everyone knows, each with its picture; named once there is room
    if (!country && this.game.frames.home) for (const s of SPOTS) {
      const [px, py] = where(s.x, s.z), size = big ? 15 : 11;
      if (px < size || py < size || px > right - size || py > c.height - (big ? 56 : 48) - size) continue;
      g.fillStyle = 'rgba(0,0,0,.85)';
      g.beginPath(); g.roundRect(px - size - 2, py - size - 2, size * 2 + 4, size * 2 + 4, 8); g.fill();
      g.fillStyle = hex(s.colour);
      g.beginPath(); g.roundRect(px - size, py - size, size * 2, size * 2, 6); g.fill();
      g.fillStyle = '#fff';
      g.font = `${Math.round(size * 1.25)}px "Apple Color Emoji", Arial`;
      g.fillText(ICONS[s.kind] || '★', px, py + 1);
      if (!big) continue;
      this.hits.push({ px, py, x: s.x, z: s.z, name: s.name });
      if (scale < 0.42) continue;
      g.font = '700 17px "Avenir Next Condensed", "Arial Narrow", Arial';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(10,12,16,.9)';
      g.strokeText(s.name, px, py + size + 13);
      g.fillStyle = '#ffe9b0';
      g.fillText(s.name, px, py + size + 13);
    }
    const flash = law.state === 'chase' && performance.now() % 500 < 250;
    for (const car of law.cars) dot(car.pos.x, car.pos.z, flash ? '#ff3b30' : '#4f8dff', null, law.state === 'chase', 8);
    for (const call of law.calls) if (call.ped) dot(call.ped.pos.x, call.ped.pos.z, '#ffd233', '!');
    for (const p of crowd.peds) if (p.alive && (p.hostile || p.cop)) dot(p.pos.x, p.pos.z, p.cop ? '#4f8dff' : '#ff4436', null);
    // the people who are with him
    for (const p of story.people) if (p.alive && !p.hostile && crowd.peds.includes(p)) dot(p.pos.x, p.pos.z, '#38e0d0', null, false, 8);

    const [ax, ay] = where(at.x, at.z);
    g.save();
    g.translate(ax, ay);
    if (big) {
      g.fillStyle = 'rgba(80,190,255,.3)';
      g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill();
    }
    // the arrow: world forward (sin, cos) turned as the map is
    g.rotate(turn + Math.PI - heading);
    g.scale(big ? 1.3 : 1, big ? 1.3 : 1);
    g.fillStyle = '#fff';
    g.strokeStyle = '#000';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -17); g.lineTo(12, 13); g.lineTo(0, 6); g.lineTo(-12, 13); g.closePath();
    g.stroke(); g.fill();
    g.restore();

    // north, on the rim
    const nx = Math.sin(turn), ny = -Math.cos(turn);
    const rim = Math.min((nx > 0 ? right - cx - 20 : cx - 20) / (Math.abs(nx) || 1e-6), (ny > 0 ? c.height - cy - 20 : cy - 20) / (Math.abs(ny) || 1e-6));
    g.fillStyle = 'rgba(0,0,0,.75)';
    g.beginPath(); g.arc(cx + nx * rim, cy + ny * rim, 14, 0, 7); g.fill();
    g.fillStyle = '#fff';
    g.font = '800 18px "Avenir Next Condensed", "Arial Narrow", Arial';
    g.textAlign = 'center';
    g.fillText('N', cx + nx * rim, cy + ny * rim + 1);

    const goal = (this.game.frames.home && (story.destination || jobs.job?.target)) || phone.way;
    if (goal && !big) {
      const far = Math.round(Math.hypot(goal.x - at.x, goal.z - at.z));
      const text = length(this.game.gps.route?.whole ? this.game.gps.left : far);
      g.font = '700 22px "Avenir Next Condensed", "Arial Narrow", Arial';
      const wide = g.measureText(text).width + 22;
      g.fillStyle = 'rgba(0,0,0,.72)';
      g.fillRect(c.width - wide - 8, 8, wide, 32);
      g.fillStyle = '#ffd233';
      g.fillText(text, c.width - wide / 2 - 8, 25);
    }
    if (!big) {
      const yard = this.game.ops.yard?.floor;
      const street = yard && at.x > yard[0] - 6 && at.x < yard[0] + yard[2] && Math.abs(at.z - YARD.z) < yard[3] / 2 ? 'Harbor Point Shipyard' : streets.at(at.x, at.z) || this.view.street(at);
      if (street) this.#strip(g, c, street);
    } else this.#key(g, c, country ? [] : marks, panel, country);
  }

  // the name along the bottom
  #strip(g, c, text) {
    g.fillStyle = 'rgba(0,0,0,.68)';
    g.fillRect(0, c.height - 34, c.width, 34);
    g.fillStyle = '#fff';
    g.font = '600 21px "Avenir Next Condensed", "Arial Narrow", Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height - 16);
  }

  // beside the whole country: where he is, and the town being pointed at
  #abroad(g, c, left, px, py) {
    const { frames, state, player, gps, phone } = this.game, { chart } = this, here = state.town(player.at.x, player.at.z), c2 = chart.choice, over = px < left ? chart.at(px, py) : null, s = c2 || over;
    const line = (text, y, size, colour, weight = 600) => { g.font = `${weight} ${size}px "Avenir Next Condensed", "Arial Narrow", Arial`; g.fillStyle = colour; g.textAlign = 'left'; g.fillText(text, left + 24, y, 332); };
    line('YOU ARE IN', 122, 16, '#8d95a5', 800);
    line(here ? here.name : frames.home ? 'New York City' : 'Open country', 150, 25, '#fff', 800);
    if (here) line(here.state.name, 178, 18, '#c9cfda');
    let y = 246;
    if (s) {
      line(s.name === 'Waypoint' ? 'The spot you marked' : s.name, y, 28, '#ffd233', 800); y += 30;
      if (s.state) { line(s.state.name, y, 19, '#c9cfda'); y += 28; }
      if (s.pop) { line(s.pop >= 1000 ? `${(s.pop / 1000).toFixed(1)} million people` : `${s.pop >= 10 ? Math.round(s.pop) : s.pop.toFixed(1)} thousand people`, y, 18, '#8d95a5'); y += 28; }
      if (!c2) line('Click to see the way there', y + 14, 18, '#ffd233', 700);
      else if (c2.asked) line('Working out the way…', y + 14, 20, '#fff');
      else if (c2.route) { line(`${length(c2.route.long)} by road`, y + 14, 22, '#fff', 700); line(`${span(c2.route.time)} at the wheel`, y + 44, 20, '#fff'); const via = [...new Set(c2.route.steps.map((q) => q.road).filter((n) => /^INTERSTATE/.test(n)))].map(road); if (via.length) line(`by ${via.slice(0, 5).join(', ')}${via.length > 5 ? '…' : ''}`, y + 73, 18, '#8d95a5'); }
      else line('No road goes there', y + 14, 20, '#ff9b8a');
      y += 108;
    } else if (phone.way && gps.route) {
      line('YOUR ROUTE', y, 16, '#8d95a5', 800); line(phone.way.name === 'Waypoint' ? 'The spot you marked' : phone.way.name, y + 28, 25, '#ffd233', 800); line(`${length(gps.left)}  ·  ${span(gps.time)}`, y + 58, 20, '#fff'); y += 96;
    }
    // what can be done about it
    chart.buttons = [];
    for (const [words, cost, act] of c2 || !over ? chart.offers() : []) {
      const box = { y0: y, y1: y + 54, act }, hot = px > left && py > box.y0 && py < box.y1, main = !chart.buttons.length;
      chart.buttons.push(box);
      g.fillStyle = main ? (hot ? '#ffe07a' : '#ffd233') : hot ? '#39404e' : '#262b36'; g.beginPath(); g.roundRect(left + 20, y, 340, 54, 9); g.fill();
      g.fillStyle = main ? '#14161b' : '#fff'; g.font = '800 21px "Avenir Next Condensed", "Arial Narrow", Arial'; g.textAlign = 'left'; g.fillText(words, left + 40, y + 28);
      if (cost != null) { g.textAlign = 'right'; g.fillText(`$${cost}`, left + 340, y + 28); }
      y += 64;
    }
    this.#strip(g, c, 'Click: choose a place   ·   right click: clear   ·   drag: move   ·   scroll: zoom   ·   M: close');
  }

  // the big map: what the letters mean, what is under the pointer, what to do
  #key(g, c, marks, panel, country) {
    const seen = new Map();
    for (const m of marks) if (m.letter && m.name && !seen.has(m.name)) seen.set(m.name, m);
    const rows = [...seen.values()];
    const left = c.width - panel;
    g.fillStyle = '#14161b';
    g.fillRect(left, 0, panel, c.height);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffd233';
    g.font = '800 26px "Avenir Next Condensed", "Arial Narrow", Arial';
    g.fillText(this.picking ? 'WHERE TO?' : country ? 'THE COUNTRY' : (this.game.state.place(this.game.player.at.x, this.game.player.at.z) || (this.game.frames.home ? Math.abs(this.game.player.at.x) < 1340 && Math.abs(this.game.player.at.z) < 1500 ? 'East Village' : 'New York City' : 'Open country')).toUpperCase().slice(0, 22), left + 24, 36);
    g.fillStyle = '#8d95a5';
    g.font = '600 19px "Avenir Next Condensed", "Arial Narrow", Arial';
    g.fillText(this.game.clock.text(), left + 24, 66);
    const step = Math.min(36, (c.height - 150) / Math.max(1, rows.length));
    this.rows = rows.map((m, i) => ({ m, y: 108 + i * step, half: step / 2 }));
    rows.forEach((m, i) => {
      const y = 108 + i * step;
      g.fillStyle = hex(m.colour);
      g.beginPath(); g.arc(left + 36, y, 12, 0, 7); g.fill();
      g.fillStyle = '#111';
      g.font = '800 16px "Avenir Next Condensed", "Arial Narrow", Arial';
      g.textAlign = 'center';
      g.fillText(m.letter, left + 36, y + 1);
      g.textAlign = 'left';
      g.fillStyle = '#e8ebf0';
      g.font = '600 20px "Avenir Next Condensed", "Arial Narrow", Arial';
      g.fillText(m.name.length > 28 ? `${m.name.slice(0, 27)}…` : m.name, left + 60, y);
    });
    const [px, py] = this.pointer || [-99, -99];
    if (country) { this.#abroad(g, c, left, px, py); return; }
    const tag = (text, x, y) => {
      g.font = '700 24px "Avenir Next Condensed", "Arial Narrow", Arial';
      const wide = g.measureText(text).width + 24;
      const at = Math.max(wide / 2 + 6, Math.min(c.width - wide / 2 - 6, x));
      g.fillStyle = 'rgba(0,0,0,.9)';
      g.fillRect(at - wide / 2, y - 56, wide, 36);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.fillText(text, at, y - 37);
    };
    if (this.picking) {
      // where the cab would set him down, and what it would cost
      const spot = this.#spotAt(px, py);
      if (spot) {
        const [sx, sy] = this.where(spot.road.x, spot.road.z);
        if (sx < left) {
          g.strokeStyle = '#ffd233';
          g.lineWidth = 5;
          g.beginPath(); g.arc(sx, sy, 17, 0, 7); g.stroke();
        }
        tag(`${spot.name}  ·  $${this.game.taxi.fare(spot.road)}`, px, py);
      }
      this.#strip(g, c, 'Click where to go   ·   drag: move   ·   scroll: zoom   ·   right click or M: cancel');
      return;
    }
    const hit = this.hits.find((h) => h.name && Math.hypot(h.px - px, h.py - py) < 18);
    if (hit) tag(hit.name, hit.px, hit.py);
    this.#strip(g, c, 'Click: waypoint   ·   right click: clear   ·   drag: move   ·   scroll: zoom   ·   M: close');
  }

  // inside the jail or a heist: the walls, who can see what, and what there is to do
  #drawInside({ job }) {
    if (!job) return;
    const { room } = job, player = this.game.player, at = player.pos;
    const c = this.map, g = c.getContext('2d');
    // the big one shows the whole place, the way in at the bottom
    const [fx, fz, fw, fd] = room.floor || [room.cx - room.w / 2, room.cz, room.w, room.d];
    const turn = this.big ? (room.field ? 0 : Math.PI) : player.camYaw - Math.PI;
    const scale = this.big ? Math.min(c.width / fw, c.height / fd) * 0.88 : room.field ? 7.5 : 13;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // the yard stands on the river
    g.fillStyle = room.field ? '#17304a' : '#2b2e33';
    g.fillRect(0, 0, c.width, c.height);
    g.translate(c.width / 2, this.big ? c.height / 2 : c.height * 0.62);
    g.rotate(turn);
    g.scale(scale, scale);
    g.translate(this.big ? -(fx + fw / 2) : -at.x, this.big ? -(fz + fd / 2) : -at.z);
    const view = g.getTransform();
    if (room.field) {
      // the shore it hangs off, and the road in
      g.fillStyle = '#34392f';
      g.fillRect(fx - 90, fz - 40, 92, fd + 80);
      g.fillStyle = '#4a4e57';
      g.fillRect(fx - 72, fz + fd / 2 - 4.5, 72, 9);
    }
    g.fillStyle = '#3d424a';
    g.fillRect(fx, fz, room.land || fw, fd);
    // what stands where
    const SHAPE = { room: ['#545b68', '#aab3c2'], area: ['rgba(120,135,160,.16)', 'rgba(170,180,200,.4)'], ship: ['#7a3a34', '#e0b7ae'], pier: ['#6e5a44', '#c9ac84'], gate: ['#c9962b', '#ffd76a'], way: ['#3f8f5a', '#8ff0ad'] };
    for (const m of room.marks || []) {
      const [fill, edge] = SHAPE[m.kind] || SHAPE.area;
      g.fillStyle = fill;
      g.strokeStyle = edge;
      g.lineWidth = 0.25;
      g.beginPath();
      if (m.kind === 'ship' && m.w > m.d) {
        // a hull has a bow
        g.moveTo(m.x - m.w / 2, m.z - m.d / 2); g.lineTo(m.x + m.w / 4, m.z - m.d / 2); g.lineTo(m.x + m.w / 2, m.z);
        g.lineTo(m.x + m.w / 4, m.z + m.d / 2); g.lineTo(m.x - m.w / 2, m.z + m.d / 2); g.closePath();
      } else g.rect(m.x - m.w / 2, m.z - m.d / 2, m.w, m.d);
      g.fill();
      g.stroke();
    }
    // metal and gravel: loud to walk on
    g.fillStyle = 'rgba(255,190,60,.22)';
    for (const [x0, z0, x1, z1] of room.loud || []) g.fillRect(x0, z0, x1 - x0, z1 - z0);
    // out in the open, the buildings round about
    g.fillStyle = '#565c68';
    for (const poly of room.blocks || []) {
      g.beginPath();
      poly.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.fill();
    }
    if (job.id === 'jail') {          // out of bounds
      g.fillStyle = 'rgba(255,70,50,.24)';
      for (const [x0, z0, x1, z1] of room.restricted) g.fillRect(x0, z0, x1 - x0, z1 - z0);
    }
    for (const cone of [...job.guards, ...job.cameras].map((w) => w.cone)) {
      if (!cone.visible) continue;
      const p = cone.geometry.attributes.position;
      g.fillStyle = `#${cone.material.color.getHexString()}55`;
      g.beginPath();
      for (let i = 0; i < p.count; i++) g.lineTo(p.getX(i), p.getZ(i));
      g.fill();
    }
    const line = (x0, z0, x1, z1, colour, width) => {
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.stroke();
    };
    g.lineCap = 'round';
    const w = room.walls;
    for (let k = 0; k < w.length; k += 5) {
      const low = w[k + 4] < 1.4;
      line(w[k], w[k + 1], w[k + 2], w[k + 3], low ? '#8b929d' : '#e4e7ec', low ? 0.14 : 0.3);
    }
    for (const door of room.doors) if (room.pieces[door.piece].visible) line(door.walls[0], door.walls[1], door.walls[2], door.walls[3], '#ff9f2e', 0.4);
    for (const l of job.lasers) if (l.mesh.visible) line(l.x0, l.z0, l.x1, l.z1, '#ff2b2b', 0.18);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const where = (x, z) => [view.a * x + view.c * z + view.e, view.b * x + view.d * z + view.f];
    const dot = (x, z, colour, letter) => {
      let [px, py] = where(x, z);
      if (letter) { px = Math.max(14, Math.min(c.width - 14, px)); py = Math.max(14, Math.min(c.height - 14, py)); }
      g.fillStyle = '#000';
      g.beginPath(); g.arc(px, py, letter ? 13 : 9, 0, 7); g.fill();
      g.fillStyle = colour;
      g.beginPath(); g.arc(px, py, letter ? 11 : 6.5, 0, 7); g.fill();
      if (!letter) return;
      g.fillStyle = '#111';
      g.font = '800 15px "Avenir Next Condensed", "Arial Narrow", Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(letter, px, py + 1);
    };
    const MARK = { loot: '$', case: '$', take: 'K', cameras: 'C', fuse: 'F', sleep: 'Z', bail: 'B', laundry: 'L', lift: 'W', escape: 'X' };
    MARK.arm = 'M';
    MARK.board = 'i';
    for (const s of job.spots) if (MARK[s.do]) dot(s.x, s.z, s.do === 'loot' || s.do === 'case' ? '#ffd233' : s.do === 'escape' ? '#4ade80' : '#e8ecf4', MARK[s.do]);
    if (room.exit) dot(room.exit.x, room.exit.z, '#4ade80', 'X');
    for (const gd of job.guards) {
      if (!this.game.crowd.peds.includes(gd.ped)) continue;
      const up = gd.ped.fighting && !gd.ped.ragdoll;
      // the man with the key stands out once he has been heard of
      dot(gd.ped.pos.x, gd.ped.pos.z, up ? (gd.name && (job.knows || job.story) ? '#ffd233' : '#ff4436') : '#6b6f75', up && gd.name && (job.knows || job.story) ? 'K' : undefined);
    }
    // names on the places, upright however the map is turned
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${this.big ? 19 : 15}px "Avenir Next Condensed", "Arial Narrow", Arial`;
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(8,10,14,.85)';
    g.fillStyle = '#eef1f6';
    for (const m of room.marks || []) {
      // a room's name sits clear of what is marked in it, and of its neighbour's name
      const [lx, ly] = where(m.x, m.z + (this.big && m.kind === 'room' ? m.d / 4 * (m.under ? 1 : -1) : 0));
      if (lx < 0 || ly < 0 || lx > c.width || ly > c.height - 40) continue;
      g.strokeText(m.label, lx, ly);
      g.fillText(m.label, lx, ly);
    }
    if (this.big && room.field) {
      const rows = [['#ffd233', 'K  Kessler, the store key'], ['#ffd233', '$  lockbox'], ['#e8ecf4', 'M  something to hit with'], ['#e8ecf4', 'i  duty board    C  camera feed'],
        ['#ff4436', 'guards and what they see'], ['#ffbe3c', 'gravel and steel: loud'], ['#ff9f2e', 'locked']];
      g.fillStyle = 'rgba(0,0,0,.74)';
      g.fillRect(12, 12, 312, rows.length * 28 + 16);
      g.font = '600 18px "Avenir Next Condensed", "Arial Narrow", Arial';
      g.textAlign = 'left';
      rows.forEach(([colour, words], i) => {
        g.fillStyle = colour;
        g.beginPath(); g.arc(30, 34 + i * 28, 7, 0, 7); g.fill();
        g.fillStyle = '#e8ebf0';
        g.fillText(words, 46, 35 + i * 28);
      });
    }
    const { story, crowd } = this.game;
    for (const p of story.people) if (p.alive && !p.hostile && crowd.peds.includes(p)) dot(p.pos.x, p.pos.z, '#38e0d0');
    const [px, py] = where(at.x, at.z);
    g.save();
    g.translate(px, py);
    g.rotate(turn + Math.PI - player.yaw);
    g.fillStyle = '#fff';
    g.strokeStyle = '#000';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -16); g.lineTo(11, 12); g.lineTo(0, 5); g.lineTo(-11, 12); g.closePath();
    g.stroke(); g.fill();
    g.restore();
    this.#strip(g, c, job.name || { jail: this.game.ops.sentence?.name || 'County jail', bank: 'Bank', jeweller: 'Jeweller', museum: 'Museum', shipyard: this.big ? 'Harbor Point Shipyard   ·   M: close' : 'Harbor Point Shipyard' }[job.id] || '');
  }

  toggleMap() {
    this.big = !this.big;
    const c = this.map;
    const canvas = this.game.renderer.domElement;
    if (this.big) {
      const at = this.game.player.at;
      this.chart.load();
      this.chart.choice = null;
      this.pan = { x: at.x, z: at.z };
      // the pointer comes out, to choose with
      document.exitPointerLock?.();
      // the whole screen, drawn sharp
      c.width = Math.round(innerWidth * 0.95 * 1.5); c.height = Math.round(innerHeight * 0.92 * 1.5);
      // a kilometre and a half or two across
      this.bigScale = Math.max(0.55, (c.width - 380) / 2000);
      Object.assign(c.style, { left: '50%', bottom: '50%', width: '95vw', height: '92vh', transform: 'translate(-50%, 50%)', zIndex: 5, pointerEvents: 'auto', cursor: 'crosshair' });
    } else {
      this.picking = this.pointer = null;
      this.chart.close();
      c.width = 580; c.height = 380;
      Object.assign(c.style, { left: '', bottom: '', width: '', height: '', transform: '', zIndex: '', pointerEvents: '', cursor: '' });
      canvas.requestPointerLock?.()?.catch?.(() => {});
    }
  }

  // the stars, what the police have been told, and who is on the phone
  #wanted(police, camera) {
    const { level, state, areas } = police;
    // hollow while they only have a report, solid in a chase, flashing while
    // they search, red while a scene is still hot
    const hot = !level && areas.length ? areas[areas.length - 1] : null;
    const count = level || hot?.level || 0;
    const stars = count ? (state === 'reported' ? '☆' : '★').repeat(count) : '';
    this.set('stars', stars);
    $('stars').className = hot ? 'hot' : state;
    $('stars').style.opacity = hot ? String(0.35 + 0.65 * hot.left / hot.all) : '';
    const clues = police.clues();
    const html = clues.map((c) => `<i class="${c.fits ? 'fits' : ''}">${c.words}</i>`).join('');
    if (this.shown.clues !== html) { this.shown.clues = html; $('clues').innerHTML = html; $('clues').hidden = !html; }
    let note = '';
    const line = police.calls.reduce((a, b) => (!a || b.spoke / b.need > a.spoke / a.need ? b : a), null);
    if (police.notice > 0.05 && state !== 'chase') note = `BEING RECOGNISED  ${'▮'.repeat(Math.ceil(police.notice * 8)).padEnd(8, '▯')}`;
    else if (line) note = line.spoke > 0 ? `WITNESS ON THE PHONE  ${'▮'.repeat(Math.ceil(line.spoke / line.need * 8)).padEnd(8, '▯')}` : 'WITNESS';
    else if (state === 'reported') note = 'POLICE ARE COMING TO LOOK';
    else if (state === 'search') note = 'SEARCHING — get clear, or look different';
    else if (hot) note = 'THIS AREA IS HOT';
    this.set('lawline', note);
    // a handset over each caller's head
    const holder = $('calls');
    const live = police.calls.filter((c) => c.ped);
    while (holder.children.length > live.length) holder.lastChild.remove();
    while (holder.children.length < live.length) holder.append(document.createElement('div'));
    live.forEach((call, i) => {
      const el = holder.children[i];
      v.copy(call.ped.pos).y += 2.15;
      v.project(camera);
      el.hidden = v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1;
      el.textContent = call.spoke > 0 ? '☎' : '!';
      el.style.left = `${(v.x + 1) / 2 * innerWidth}px`;
      el.style.top = `${(1 - v.y) / 2 * innerHeight}px`;
    });
  }

  // a name and a line about them, over somebody's head
  over(ped, words, camera) {
    let el = this.whose;
    if (!ped) { if (el) el.hidden = true; return; }
    if (!el) {
      el = this.whose = document.createElement('div');
      el.style.cssText = 'position:absolute;transform:translate(-50%,-100%);text-align:center;white-space:pre;font:600 13px/1.3 system-ui,sans-serif;color:#e9edf4;text-shadow:0 1px 3px #000,0 0 6px rgba(0,0,0,.7);pointer-events:none';
      $('marks').parentNode.append(el);
    }
    v.set(ped.pos.x, ped.pos.y + 2.02, ped.pos.z).project(camera);
    el.hidden = v.z > 1;
    const text = words.join('\n');
    if (el.textContent !== text) el.textContent = text;
    el.style.left = `${(v.x + 1) / 2 * innerWidth}px`;
    el.style.top = `${(1 - v.y) / 2 * innerHeight}px`;
  }

  // labels and distances pinned over places in the world
  #world(marks, camera) {
    const holder = $('marks');
    const at = this.game.player.at;
    const used = new Set();
    for (const m of marks) {
      const d = Math.hypot(m.x - at.x, m.z - at.z);
      // no label once he is standing at it
      if (d < (m.big ? 4 : 7) || (!m.big && d > 90)) continue;
      v.set(m.x, 3.4, m.z).project(camera);
      let x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
      const behind = v.z > 1;
      if (behind) { x = innerWidth - x; y = innerHeight - 60; }
      if (!m.big && (behind || x < 0 || x > innerWidth)) continue;
      const key = m.name || 'target';
      let el = this.marks.get(key);
      if (!el) { el = document.createElement('div'); holder.append(el); this.marks.set(key, el); }
      used.add(key);
      // words only when they change, and moved without the page being laid out again
      const words = `${m.name ? `${m.name}\n` : '◆ '}${length(d)}`;
      if (el.words !== words) { el.textContent = el.words = words; el.style.whiteSpace = 'pre'; }
      el.style.color = hex(m.colour);
      el.style.translate = `${Math.max(60, Math.min(innerWidth - 60, x)).toFixed(1)}px ${Math.max(90, Math.min(innerHeight - 190, y)).toFixed(1)}px`;
    }
    for (const [key, el] of this.marks) if (!used.has(key)) { el.remove(); this.marks.delete(key); }
  }

  update(camera) {
    const { player, police, jobs } = this.game;
    this.set('money', `$${this.game.money.toLocaleString('en-US')}`);
    this.set('time', this.game.clock.text());
    this.#wanted(police, camera);
    const w = WEAPONS[player.weapon];
    this.set('weapon', player.car ? (settings.values.units === 'kmh' ? `${Math.round(player.car.speed * 3.6)} km/h` : `${Math.round(player.car.speed * 2.237)} mph`) : w.mag ? `${w.name}  ${player.reloading ? 'reloading' : `${player.mags[player.weapon]} / ${player.ammo[player.weapon]}`}`
      : w.kind === 'throw' ? `${w.name}  ${this.game.arsenal.counts}` : w.name);
    if (this.shown.arm !== (player.car ? 'car' : w.id)) {
      const id = player.car ? 'car' : w.id, pic = id === 'car' || id === 'fists' ? null : this.game.stills.copy(id, () => { this.shown.arm = null; });
      this.shown.arm = id;
      $('arm').replaceChildren(...(pic ? [trimmed(pic)] : []));
    }
    $('health').firstElementChild.style.width = `${player.health}%`;
    $('armor').firstElementChild.style.width = `${player.armor}%`;
    this.#status(player);
    $('cross').hidden = !!player.car || !w.mag;
    const at = player.at;
    const out = Math.max(Math.abs(at.x), Math.abs(at.z)) > 700 * WIDE;
    this.set('job', this.game.story.note || jobs.line || (out ? this.game.state.place(at.x, at.z) || '' : ''));
    const c = jobs.combo;
    const combo = $('combo');
    combo.hidden = !c.total;
    if (c.total && this.shown.combo !== `${c.total}|${c.count}`) {
      this.shown.combo = `${c.total}|${c.count}`;
      combo.innerHTML = '';
      const big = document.createElement('b');
      big.textContent = `$${c.total} ×${c.count}`;
      combo.append(big, c.words);
    }
    const { story, pickups } = this.game;
    const { town } = this.game;
    const marks = town.room ? [] : story.inPrologue ? story.marks()
      : [...(story.busy ? [] : jobs.marks()), ...story.marks(), ...pickups.marks(), ...town.marks()];
    const { phone } = this.game;
    if (phone.way && !town.room) marks.push({ x: phone.way.x, z: phone.way.z, colour: 0xffd233, letter: '◆', name: phone.way.name, big: true });
    // what belongs to New York City is not marked where he is not
    const { frames, state } = this.game;
    if (!frames.home) for (let i = marks.length - 1; i >= 0; i--) { const m = marks[i]; if (m.letter === '◆') continue; if (m.here) continue; if (m.big || m.letter === '!') marks[i] = { ...m, x: m.x - state.fx, z: m.z - state.fz }; else marks.splice(i, 1); }
    this.game.gps.follow(frames.home ? story.destination || jobs.job?.target || phone.way : phone.way);
    this.game.gps.show();
    this.#world(marks, camera);
    const run = this.game.run;
    this.map.hidden = !!town.room && !run;
    // thirty redraws a second is plenty for a map
    const now = performance.now();
    if (!this.map.hidden && now - (this.mapAt || 0) > 32) {
      this.mapAt = now;
      if (run) this.#drawInside(run);
      else this.#drawMap(marks);
    }
  }
}

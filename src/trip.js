// The long road made short: the country from above with him moving along his way,
// a minute of road seen from the verge with the day going over it, and there.
// The time it takes passes, the fare is paid, and anything he drives comes too.
import { cruise } from './laststop.js';
import { span, length } from './gps.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ease = (t) => t * t * (3 - 2 * t);
const FAST = 3;                  // how many moments of traffic to a picture, at the roadside

export class Trip {
  constructor(game) {
    this.game = game; this.on = false; this.shot = null; this.hurry = false;
    addEventListener('keydown', (e) => { if (!this.on) return; e.stopImmediatePropagation(); e.preventDefault(); if (['Enter', 'Space', 'Escape', 'Backspace'].includes(e.code)) this.hurry = true; }, true);
  }

  // why not now, or nothing
  refusal(cost = 0) {
    const g = this.game;
    return g.police.level || g.police.state === 'chase' ? 'Not with the police after you' : g.story.busy || g.story.inPrologue || g.town.room || g.ops.field || g.taxi.now || g.player.dead ? 'Finish what you are doing first' : g.money < cost ? 'Not enough money' : this.on || g.frames.busy ? 'One moment' : null;
  }

  // `route` from gps.ask, or null to fly there. `to` is in the whole country's metres
  async go({ to, name, sub = '', route, how, time, cost }) {
    const g = this.game, why = this.refusal(cost);
    if (why) { g.hud.toast(why); return false; }
    this.on = true; this.hurry = false;
    if (g.hud.big) g.hud.toggleMap();
    g.money -= cost; g.sound.cash(); g.keep();
    const from = g.frames.whole(), box = $('trip'), start = g.clock.total, minutes = time / 60;
    g.chart ??= g.hud.chart; g.chart.load();
    const way = route || this.#sky(from, to), card = { route: way, k: 0, how, name, minutes, start, from };
    $('trip-name').textContent = name; $('trip-how').textContent = how === 'fly' ? 'BY AIR' : how === 'coach' ? 'BY COACH' : 'BY ROAD';
    box.hidden = false; box.style.opacity = '0'; await wait(20); box.style.opacity = '1';
    document.body.classList.add('trip');
    const canvas = $('trip-map'), draw = () => this.#map(canvas, card), tick = setInterval(draw, 33);
    const pass = (k) => { const due = minutes * k - (g.clock.total - start); if (due > 0) g.clock.skip(due); };
    // the dot moves from one share of the way to another, and waits there for the place to be ready
    const move = async (a, b, ms, busy) => { const t0 = performance.now(); let ready = false; busy.then(() => { ready = true; }); for (;;) { const t = Math.min(1, (performance.now() - t0) / (this.hurry ? 300 : ms)); card.k = a + (b - a) * ease(t); pass(card.k); if (t >= 1 && ready) return; await wait(30); } };
    try {
      await wait(350);
      const spot = !this.hurry && how !== 'fly' && time > 1500 ? this.#roadside(way) : null;
      if (spot) {
        const go = g.frames.go(spot.x, spot.z, { yaw: spot.yaw, quiet: true });
        await move(0, spot.k, 3200, go);
        if (!this.hurry) { this.#stand(spot); await wait(500); box.style.opacity = '0'; const t0 = performance.now(), k0 = card.k, k1 = Math.min(0.94, card.k + 0.24); while (performance.now() - t0 < 5200 && !this.hurry) { const t = (performance.now() - t0) / 5200; card.k = k0 + (k1 - k0) * t; pass(card.k); $('trip-clock').textContent = g.clock.text(); await wait(30); } box.style.opacity = '1'; await wait(380); this.#leave(); }
        const end = this.#end(way, to);
        await move(card.k, 1, 2600, g.frames.go(end.x, end.z, { land: true, quiet: true }));
      } else { const end = route ? this.#end(way, to) : to; await move(0, 1, Math.min(5200, 2200 + minutes * 6), g.frames.go(end.x, end.z, { land: true, quiet: true })); }
      pass(1);
    } finally {
      this.#leave();
      clearInterval(tick);
      if (g.phone.way) { const w = g.frames.whole(g.phone.way); if (Math.hypot(w.x - to.x, w.z - to.z) < 1500) g.phone.way = null; }
      box.style.opacity = '0'; document.body.classList.remove('trip');
      this.on = false;
      setTimeout(() => { if (!this.on) box.hidden = true; }, 450);
    }
    g.hud.banner(name.toUpperCase(), sub, '#f3ead2', 4);
    return true;
  }

  // a line through the air
  #sky(a, b) {
    const n = 48, line = new Float64Array(n * 2 + 2), run = new Float64Array(n + 1), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
    for (let i = 0; i <= n; i++) { const t = i / n, lift = Math.sin(t * Math.PI) * 0.12 * (dx < 0 ? -1 : 1); line[i * 2] = a.x + dx * t + dz * lift; line[i * 2 + 1] = a.z + dz * t - dx * lift; if (i) run[i] = run[i - 1] + Math.hypot(line[i * 2] - line[i * 2 - 2], line[i * 2 + 1] - line[i * 2 - 1]); }
    return { line, run, long: l, i: 0, s: 0, air: true, steps: [] };
  }

  #at(way, s) { const { run, line } = way; let a = 0, b = run.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (run[m] <= s) a = m; else b = m; } const t = Math.max(0, Math.min(1, (s - run[a]) / (run[b] - run[a] || 1))), dx = line[b * 2] - line[a * 2], dz = line[b * 2 + 1] - line[a * 2 + 1]; return { x: line[a * 2] + dx * t, z: line[a * 2 + 1] + dz * t, yaw: Math.atan2(dx, dz), i: a, s }; }
  #end(way, to) { const n = way.run.length - 1, e = { x: way.line[n * 2], z: way.line[n * 2 + 1] }; return Math.hypot(e.x - to.x, e.z - to.z) < 400 ? to : e; }

  // open road about half way: the middle of a long stretch of it, clear of any exit
  #roadside(way) {
    const s0 = way.s, all = way.long - s0, cuts = [...way.steps.map((q) => ({ s: q.s, road: q.road })), { s: way.long, road: '' }];
    let best = null, score = 0;
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = Math.max(cuts[i].s, s0 + all * 0.2), b = Math.min(cuts[i + 1].s, s0 + all * 0.75), fast = /^INTERSTATE/.test(cuts[i].road), long = (b - a) * (fast ? 3 : /EXPY|PKWY/.test(cuts[i].road) ? 0.2 : 1);
      if (b - a > 4000 && long > score) { score = long; best = { s: (a + b) / 2, fast }; }
    }
    if (!best) return null;
    return { ...this.#at(way, best.s), k: (best.s - s0) / all, fast: best.fast, way };
  }

  // the camera down by the verge, his car coming past, the traffic and the day hurried on
  #stand(spot) {
    const g = this.game, { player: p } = g, { fx, fz } = g.state, w = spot.way, pts = [];
    for (let s = spot.s; s < spot.s + 2600; s += 40) { const q = this.#at(w, s); pts.push([q.x - fx, q.z - fz]); }
    const eye = this.#at(w, spot.s + 210)          // he goes by about half way through, and is never so far off that the place is let go
    const sx = Math.sin(eye.yaw), sz = Math.cos(eye.yaw), side = spot.fast ? 11.6 : 7.4, x = eye.x - fx - sz * side, z = eye.z - fz + sx * side, y = g.world.floorAt(x, z) + 1.45;
    this.shot = { x, y, z, yaw: eye.yaw, t: 0, was: p.car?.type };
    if (p.car) { this.shot.car = p.car; p.car.keep = true; cruise(g, p.car, pts, { top: spot.fast ? 30 : 22, side: 0, mind: false }); p.car.pace = spot.fast ? 28 : 20; }
    for (let i = 0; i < 26; i++) g.fleet.fill(p.at, 45, 6);
  }

  #leave() {
    const s = this.shot; this.shot = null;
    if (!s?.car) return;
    s.car.type = s.was || 'player'; s.car.ai = null; s.car.keep = false; s.car.vel.set(0, 0); s.car.pace = 0;
  }

  // after the player's own camera has had its say
  frame(camera) {
    const s = this.shot;
    if (!s) return;
    s.t += 1 / 60;
    const back = s.yaw + Math.PI - 0.62 + Math.min(1, s.t / 5.5) * 0.14;     // back along the road he comes by, and across it
    camera.position.set(s.x, s.y, s.z);
    camera.lookAt(s.x + Math.sin(back) * 60, s.y + 1.2, s.z + Math.cos(back) * 60);
  }

  // moments of the world to a picture
  get rate() { return this.shot ? FAST : 1; }

  #map(canvas, { route, k, how, minutes, start }) {
    const g = this.game, chart = g.hud.chart, w = Math.round(innerWidth * 1.5), h = Math.round(innerHeight * 1.5), pen = canvas.getContext('2d'), { fx, fz } = g.state;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; this.view = null; }
    const s0 = route.air ? 0 : (route.s0 ??= route.s), here = this.#at(route, s0 + (route.run.at(-1) - s0) * k);
    // the whole way in the picture at first, closing in a little on where he is
    if (this.view?.route !== route) { let x0 = 1e12, x1 = -1e12, z0 = 1e12, z1 = -1e12; const { line } = route; for (let i = 0; i < line.length; i += 2) { x0 = Math.min(x0, line[i]); x1 = Math.max(x1, line[i]); z0 = Math.min(z0, line[i + 1]); z1 = Math.max(z1, line[i + 1]); } this.view = { route, x: (x0 + x1) / 2, z: (z0 + z1) / 2, scale: Math.max(0.0005, Math.min(0.03, w * 0.62 / (x1 - x0 + 1), h * 0.6 / (z1 - z0 + 1))) }; }
    const v = this.view, scale = v.scale * (1.06 + 0.16 * k), x = v.x + (here.x - v.x) * 0.3, z = v.z + (here.z - v.z) * 0.3, centre = { x: x - fx, z: z - fz }, reach = Math.hypot(w, h) / scale / 2;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.translate(w / 2, h / 2); pen.scale(scale, scale); pen.translate(-centre.x, -centre.z);
    chart.draw(pen, centre, reach, scale);
    const T = pen.getTransform(), where = (a, b) => [T.a * a + T.e, T.d * b + T.f];
    g.gps.draw(pen, null, reach, scale, centre, true, { ...route, i: 0, s: s0 }, [['rgba(20,14,0,.75)', 13], ['rgba(255,255,255,.55)', 6]]);
    g.gps.draw(pen, null, reach, scale, centre, true, { ...route, i: here.i, s: here.s }, [['#ffd233', 7]]);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    chart.names(pen, where, scale, [0, 0, w, h - 190]);
    const [px, py] = where(here.x - fx, here.z - fz);
    pen.save(); pen.translate(px, py); pen.beginPath(); pen.arc(0, 0, 25, 0, 7); pen.fillStyle = 'rgba(255,210,51,.25)'; pen.fill(); pen.rotate(Math.PI - here.yaw); pen.beginPath(); pen.moveTo(0, -19); pen.lineTo(13, 14); pen.lineTo(0, 7); pen.lineTo(-13, 14); pen.closePath(); pen.lineWidth = 6; pen.strokeStyle = '#111'; pen.fillStyle = '#fff'; pen.stroke(); pen.fill(); pen.restore();
    const left = (route.long - (route.air ? 0 : s0)) * (1 - k);
    $('trip-clock').textContent = g.clock.text(); $('trip-left').textContent = k > 0.995 ? 'Arriving' : `${length(Math.max(100, left))}  ·  ${span(minutes * 60 * (1 - k))}`; $('trip-bar').style.width = `${k * 100}%`;
    void how; void start;
  }
}

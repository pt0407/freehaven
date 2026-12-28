import { settings } from './settings.js';
import { CITY } from './state.js';
// What a driver does at the lights about them, and what it costs to
// treat East 7th Street like a racetrack.
import { clamp } from './util.js';
import { safe } from './drivers.js';

const LIMIT = 25;                      // mph, as posted all over New York

export class Traffic {
  constructor(game) {
    this.game = game;
    this.ticket = 0;
    this.over = 0;
  }

  // how fast a car may go for the light ahead of it, or nothing if it need not mind
  limit(car, fx, fz) {
    const { edge, dir } = car, { signals } = this.game;
    const left = edge.len - car.s;
    if (left > 80) return null;
    const j = signals.junction(dir > 0 ? edge.b : edge.a);
    if (!j.lit) return null;
    // its nose stops short of the crosswalk
    const line = signals.stopLine(j, fx, fz) + (car.halfL ?? 0.9);
    // over the line already: clear the junction
    if (left > line + 36 || left < line - 3) return null;
    const light = signals.state(signals.axisOf(j, fx, fz));
    if (light === 'green' || (light === 'amber' && left - line < car.pace * 0.8)) return null;
    return left - line < 0.15 ? 0 : safe(left - line, 0, 2.8, 0.5);
  }

  update(dt) {
    this.game.signals.update(dt, this.game.player.at);
    this.#speed(dt);
  }

  #speed(dt) {
    const g = this.game, p = g.player, car = p.car;
    this.ticket -= dt;
    const inTown = car && Math.abs(car.pos.x) < CITY.x && Math.abs(car.pos.z) < CITY.z;
    const mph = inTown ? car.speed * 2.237 : 0;
    // fast is a ticket. It is only a matter for the police when it goes on and on
    // with people about, or there is an officer looking
    const crowd = mph > 60 && g.crowd.peds.some((q) => q.alive && Math.hypot(q.pos.x - car.pos.x, q.pos.z - car.pos.z) < (q.cop ? 45 : 18));
    this.over = crowd && settings.values.cameras ? this.over + dt : this.over < 0 ? Math.min(0, this.over + dt) : Math.max(0, this.over - dt * 0.7);
    if (this.over > 3 && !g.police.level && !g.story.inPrologue && !g.story.run) {
      this.over = -12;
      g.police.alarm('reckless', { delay: 4, words: `${Math.round(mph)} mph in town: someone is calling it in`, seen: { face: null, outfit: null, car: g.police.describe(99).car, weapon: false, cctv: false } });
    }
    // the cameras at the lights
    if (mph < LIMIT + 11 || this.ticket > 0 || g.story.inPrologue || !settings.values.cameras) return;
    for (const { x, z } of g.signals.lit) {
      if (Math.hypot(x - car.pos.x, z - car.pos.z) > 13) continue;
      const fine = mph > 45 ? 150 : 50;
      this.ticket = 20;
      this.flash();
      g.phone.why = 'Speed camera';
      g.money -= Math.min(fine, g.money);
      g.keep();
      g.hud.toast(`SPEED CAMERA  ${Math.round(mph)} mph in a ${LIMIT}  −$${fine}`);
      break;
    }
  }

  flash() {
    const el = document.getElementById('fade');
    el.style.transition = 'none';
    el.style.background = '#fff';
    el.style.opacity = '0.55';
    setTimeout(() => {
      el.style.transition = 'opacity .35s';
      el.style.opacity = '0';
      setTimeout(() => { el.style.background = ''; }, 400);
    }, 60);
  }
}
